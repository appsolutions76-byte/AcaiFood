"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore, Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { ShoppingCart, BookOpen, MessageSquare, Share2, RefreshCw, Menu, X, Home, Search, ClipboardList, User, ChevronRight, Store, MapPin, Zap, Navigation, Clock, LayoutGrid, List, Star, SlidersHorizontal, ArrowUpDown, Sparkles, Plus, Utensils, UtensilsCrossed, Snowflake, ChevronDown, ChevronUp, ArrowLeft, CheckSquare, Square, Check, FileText, Headphones, Palmtree, Soup, Lock } from "lucide-react";
import { ProductThumbnail } from "@/components/ProductThumbnail";
import { useRouter, useSearchParams } from "next/navigation";
import { useAppStore, haversineKm, getRouteDistanceKm, getEstimatedRouteDistanceSync, getRatesForCity, calculateOrderFreight, isCityFeatureEnabled } from "@/store/useAppStore";
import { OrderRatingCard } from "@/components/ratings/OrderRatingCard";
import type { MapPoint } from "@/components/MapModal";
import { resolveOrderMapModalData, isValidCoord, isDefaultFallbackCoord } from "@/lib/mapNavigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AdBannerCarousel } from "@/components/AdBannerCarousel";
import { AdStoriesRow } from "@/components/AdStoriesRow";
import { SupportChatButton } from "@/components/SupportChatButton";
import { AsaasPartnerBadge } from "@/components/AsaasPartnerBadge";
import { AppSolutionsBrandCard } from "@/components/AppSolutionsBrandCard";
import { validateCpfCnpjDigits } from "@/lib/pix";
import { formatCpfCnpj } from "@/lib/document";
import { getOrderShortCode, matchesOrderCodeQuery } from "@/lib/orderCode";
import { OrderTimelineBadges } from "@/components/OrderTimelineBadges";
import { RefundInfo } from "@/components/RefundInfo";
import dynamic from "next/dynamic";

// R40 (desempenho): janelas (mapa, Pix, chat, manual, recibo, avaliação) só são baixadas depois que a tela abriu
const MapModal = dynamic(() => import("@/components/MapModal").then(m => m.MapModal), { ssr: false });
const PixModal = dynamic(() => import("@/components/PixModal").then(m => m.PixModal), { ssr: false });
const PartnerManualModal = dynamic(() => import("@/components/PartnerManualModal").then(m => m.PartnerManualModal), { ssr: false });
const OrderChatModal = dynamic(() => import("@/components/OrderChatModal").then(m => m.OrderChatModal), { ssr: false });
const ShareLandingModal = dynamic(() => import("@/components/ShareLandingModal").then(m => m.ShareLandingModal), { ssr: false });
const OrderReceiptModal = dynamic(() => import("@/components/OrderReceiptModal").then(m => m.OrderReceiptModal), { ssr: false });
const RateDriverModal = dynamic(() => import("@/components/RateDriverModal").then(m => m.RateDriverModal), { ssr: false });

const emptySubscribe = () => () => {};

function DirectStoreUrlHandler({ onStoreFound }: { onStoreFound: (storeId: string) => void }) {
  const searchParams = useSearchParams();
  const lojaParam = searchParams.get('loja') || searchParams.get('store') || searchParams.get('fornecedor');
  const onStoreFoundRef = useRef(onStoreFound);
  onStoreFoundRef.current = onStoreFound;

  useEffect(() => {
    if (!lojaParam) return;
    onStoreFoundRef.current(lojaParam);
    const { fetchLojas, fetchAllUsers } = useAppStore.getState();
    fetchLojas();
    fetchAllUsers();
  }, [lojaParam]);

  return null;
}

function PaymentHandler() {
  const searchParams = useSearchParams();
  const router = useRouter();
  
  useEffect(() => {
    const paymentStatus = searchParams.get('payment');
    if (paymentStatus === 'success') {
      alert('Pagamento aprovado via Asaas! A loja já está preparando seu pedido.');
      window.history.replaceState(null, '', '/');
    } else if (paymentStatus === 'failure') {
      alert('Houve um problema com o pagamento via Asaas. Tente novamente.');
      window.history.replaceState(null, '', '/');
    } else if (paymentStatus === 'pending') {
      alert('Seu pagamento Asaas está em processamento ou aguardando confirmação do PIX.');
      window.history.replaceState(null, '', '/');
    }
  }, [searchParams, router]);

  return null;
}

// Loja sem conta Asaas aprovada: aparece na vitrine, mas ainda não recebe pedidos (doc 45).
const lojaAguardandoConta = (u: any): boolean => {
  if (!u) return false;
  const hasWallet = Boolean(String(u.asaasWalletId || u.asaas_wallet_id || '').trim());
  return !(String(u.asaas_account_status || '').toUpperCase() === 'APPROVED' && hasWallet);
};
// Fechada (pausada) ou ainda sem conta de pagamento aprovada: não recebe pedidos.
const lojaIndisponivel = (u: any): boolean => !!u && (u.status === 'paused' || lojaAguardandoConta(u));
const MSG_LOJA_EM_BREVE = (nome?: string) => `🕓 "${nome || 'Esta loja'}" está chegando ao AçaíFood e ainda não recebe pedidos. Volte em breve ou escolha outra loja aberta.`;

export default function StorefrontPage() {
  const store = useAppStore();
  const rates = getRatesForCity(store.currentUser?.cidade, store.rates, store.cities) || store.rates;
  const formatMoney = (val: number) => (val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const currentUser = store.currentUser;
  const router = useRouter();
  
  const [mapModal, setMapModal] = useState<{
    open: boolean;
    orderId?: string | null;
    origem: MapPoint | null;
    destino: MapPoint | null;
    motorista?: MapPoint | null;
    origemUserId?: string | null;
    destinoUserId?: string | null;
    motoristaUserId?: string | null;
    orderDistanceKm?: number;
  }>({ open: false, origem: null, destino: null, motorista: null });
  const [productSelectModal, setProductSelectModal] = useState<{
    open: boolean;
    lojaId: string;
    tipo: string;
    quantity: number;
    selectedComplements?: Record<string, string[]>;
    notes?: string;
  }>({ open: false, lojaId: '', tipo: 'medio', quantity: 1, selectedComplements: {}, notes: '' });
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [pixModalData, setPixModalData] = useState<{ open: boolean; qrCode?: string; copiaECola?: string; invoiceUrl?: string; orderId?: string; orderNumber?: number | null; isSandbox?: boolean; paymentId?: string; totalValue?: number }>({ open: false });
  const [cpfModalOpen, setCpfModalOpen] = useState(false);
  const [cpfInputValue, setCpfInputValue] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [chatModalData, setChatModalData] = useState<{ open: boolean; orderId: string; otherName?: string; otherPhone?: string; otherRole?: string; initialMode?: 'chat' | 'report' }>({ open: false, orderId: "" });
  const [orderHistoryModalOpen, setOrderHistoryModalOpen] = useState(false);
  const [ratingModalData, setRatingModalData] = useState<{ open: boolean; order: any | null }>({ open: false, order: null });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [receiptModalOrder, setReceiptModalOrder] = useState<any | null>(null);
  const [historySearchQuery, setHistorySearchQuery] = useState("");
  const [historyFilter, setHistoryFilter] = useState<'all' | 'delivered' | 'canceled'>('all');
  const { cart, addToCart, removeFromCart, updateCartQuantity } = store;

  const [addressMode, setAddressMode] = useState<'profile' | 'gps' | 'custom'>('profile');
  const [customAddress, setCustomAddress] = useState("");
  const [customReference, setCustomReference] = useState("");
  const [gpsLocation, setGpsLocation] = useState<{ lat: number; lng: number; address?: string; accuracy?: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isSavingHomeGps, setIsSavingHomeGps] = useState(false);
  const [updatingOrderGpsId, setUpdatingOrderGpsId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await Promise.all([
        store.fetchLojas(true),
        store.fetchAllUsers(true),
        store.fetchRates(true),
        currentUser?.id ? store.fetchOrders(currentUser.id, true) : Promise.resolve()
      ]);
      showToast("🔄 Catálogo e lojas atualizados com sucesso!");
    } catch (_err) {
      showToast("❌ Erro ao atualizar catálogo.");
    } finally {
      setIsRefreshing(false);
    }
  };

  const [expandedProductDesc, setExpandedProductDesc] = useState<Record<string, boolean>>({});
  const [inlineComplements, setInlineComplements] = useState<Record<string, Record<string, string[]>>>({});
  const [inlineNotes, setInlineNotes] = useState<Record<string, string>>({});
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCategoryChip, setSelectedCategoryChip] = useState<'all' | 'open' | 'free_frete' | 'nearest' | 'grosso' | 'branco' | 'lowest_price'>('all');
  const [selectedBairro, setSelectedBairro] = useState<string>('all');
  const [visibleStoreLimit, setVisibleStoreLimit] = useState<number>(12);
  const [storeViewMode, setStoreViewMode] = useState<'compact' | 'grid'>('compact');
  const [sortOrder, setSortOrder] = useState<'nearest' | 'lowest_price' | 'fastest'>('nearest');

  useEffect(() => {
    if (selectedStoreId && store.users?.[selectedStoreId]) {
      document.title = `${store.users[selectedStoreId].name} - AçaíFood Oficial`;
    } else {
      document.title = 'AçaíFood - O Marketplace Definitivo do Açaí';
    }
  }, [selectedStoreId, store.users]);

  // R68c: com uma loja aberta, atualiza só a vitrine dela a cada 15 s (consulta leve),
  // para o cliente ver na hora quando a loja muda esgotado/disponível ou preço.
  useEffect(() => {
    if (!selectedStoreId) return;
    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      useAppStore.getState().refreshStorefront(selectedStoreId);
    };
    tick();
    const id = setInterval(tick, 15000);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', tick);
    };
  }, [selectedStoreId]);

  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPassword, setGuestPassword] = useState("");
  const [guestCpf, setGuestCpf] = useState("");
  const [isRegisteringGuest, setIsRegisteringGuest] = useState(false);
  const [shareLandingModalOpen, setShareLandingModalOpen] = useState(false);

  const hasConfirmedHomeGps = isValidCoord(currentUser?.lat, currentUser?.lng) && !isDefaultFallbackCoord(currentUser?.lat, currentUser?.lng);

  // Proativamente busca a distância real pelas ruas via OSRM para a loja em foco
  const activeTargetStoreId = selectedStoreId || cart.storeId;
  const [, setRouteDistTick] = useState(0);
  useEffect(() => {
    if (!activeTargetStoreId) return;
    const loja = store.users?.[activeTargetStoreId];
    if (!loja || !isValidCoord(loja.lat, loja.lng) || isDefaultFallbackCoord(loja.lat, loja.lng)) return;
    const useSessionGps = (addressMode === 'gps' || !hasConfirmedHomeGps) && gpsLocation;
    const userLat = (useSessionGps ? gpsLocation?.lat : undefined) ?? (hasConfirmedHomeGps ? currentUser?.lat : undefined);
    const userLng = (useSessionGps ? gpsLocation?.lng : undefined) ?? (hasConfirmedHomeGps ? currentUser?.lng : undefined);
    if (!isValidCoord(userLat, userLng) || isDefaultFallbackCoord(userLat, userLng)) return;
    getRouteDistanceKm(loja.lat!, loja.lng!, userLat!, userLng!).then(() => {
      setRouteDistTick(t => t + 1);
    });
  }, [activeTargetStoreId, addressMode, hasConfirmedHomeGps, currentUser?.lat, currentUser?.lng, gpsLocation?.lat, gpsLocation?.lng]);

  // R77: captura o GPS atual SOMENTE para a sessão/pedido atual ("Onde Estou Agora" — ex.: casa de amigo, trabalho, rua).
  // Nunca sobrescreve o endereço fixo de casa salvo no perfil do cliente (users.latitude/longitude).
  const handleGetGpsLocation = () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      alert("Geolocalização não é suportada pelo seu navegador.");
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : undefined;
        setGpsLocation({
          lat,
          lng,
          accuracy,
          address: `Localização GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`
        });
        setAddressMode('gps');
        setIsLocating(false);
        if (accuracy && accuracy > 80) {
          showToast(`⚠️ GPS capturado (±${accuracy}m — sinal fraco). Confira o pino no Google Maps.`);
        } else {
          showToast(`📍 GPS atual capturado${accuracy ? ` (±${accuracy}m)` : ''}! Válido só para este pedido.`);
        }
      },
      (_err) => {
        setIsLocating(false);
        alert("Não foi possível obter sua localização GPS. Verifique se a permissão de localização do seu navegador está autorizada.");
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  // R77: ação explícita para atualizar o GPS fixo do endereço residencial cadastrado (Casa)
  const handleSaveHomeGps = () => {
    if (!currentUser?.id) return;
    if (typeof window === 'undefined' || !navigator.geolocation) {
      alert("Geolocalização não é suportada pelo seu navegador.");
      return;
    }
    const ok = window.confirm(
      "Deseja salvar sua posição GPS atual como a localização fixa do seu endereço de cadastro (Casa)?\n\nUse esta opção apenas se você estiver fisicamente em casa agora."
    );
    if (!ok) return;

    setIsSavingHomeGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : undefined;
        try {
          const { getAuthHeaders } = await import('@/lib/supabase');
          const headers = await getAuthHeaders();
          const res = await fetch('/api/user/location', {
            method: 'POST',
            headers,
            body: JSON.stringify({ latitude: lat, longitude: lng })
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData?.error || 'Falha ao salvar GPS de casa');
          }
          useAppStore.getState().setLocalUserLocation(currentUser.id, lat, lng);
          setAddressMode('profile');
          showToast(`🏠 GPS do seu endereço de casa salvo${accuracy ? ` (±${accuracy}m)` : ''}!`);
        } catch (err: any) {
          alert(err?.message || "Erro ao salvar GPS do seu endereço de cadastro.");
        } finally {
          setIsSavingHomeGps(false);
        }
      },
      () => {
        setIsSavingHomeGps(false);
        alert("Não foi possível obter sua localização GPS. Verifique se a permissão está ativa.");
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  // R77: atualiza o ponto de entrega APENAS de um pedido ativo específico, sem mexer no endereço de casa
  const handleUpdateOrderGps = (orderId: string) => {
    if (!currentUser?.id) return;
    if (typeof window === 'undefined' || !navigator.geolocation) {
      alert("Geolocalização não é suportada pelo seu navegador.");
      return;
    }
    const ok = window.confirm(
      "Deseja atualizar o ponto de entrega APENAS deste pedido para sua posição GPS atual?\n\nO motorista verá o novo ponto no mapa, e seu endereço fixo de casa continuará intacto."
    );
    if (!ok) return;

    setUpdatingOrderGpsId(orderId);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        try {
          const { getAuthHeaders } = await import('@/lib/supabase');
          const headers = await getAuthHeaders();
          const res = await fetch('/api/user/location', {
            method: 'POST',
            headers,
            body: JSON.stringify({ latitude: lat, longitude: lng, orderId })
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData?.error || 'Falha ao atualizar ponto do pedido');
          }
          await store.fetchOrders(currentUser.id, true);
          showToast("📍 Ponto de entrega deste pedido atualizado para sua posição atual!");
        } catch (err: any) {
          alert(err?.message || "Erro ao atualizar ponto de entrega do pedido.");
        } finally {
          setUpdatingOrderGpsId(null);
        }
      },
      () => {
        setUpdatingOrderGpsId(null);
        alert("Não foi possível capturar o GPS. Verifique se a permissão de localização está ativa.");
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  // R49: a confirmação do Pix é acompanhada só pelo PixModal (antes havia uma segunda consulta em dobro aqui)

  const getCartPrice = (lojaId: string, tipo: string) => {
    const loja = store.users?.[lojaId];
    if (!loja) return 0;
    if (tipo === 'popular' || tipo === 'medio' || tipo === 'grosso') {
        return loja.priceB2C?.[tipo as keyof typeof loja.priceB2C] || (tipo === 'grosso' ? 35 : tipo === 'medio' ? 26 : 20);
    }
    if (tipo === 'branco') {
        return loja.priceB2C?.branco || 38;
    }
    if (tipo === 'lata') {
        return loja.priceB2B ?? 140;
    }
    const customProd = loja.products?.find((p: any) => p.id === tipo);
    return customProd ? customProd.price : 0;
  };

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  useEffect(() => {
    // startRealtime já carrega taxas, lojas e usuários (R41: sem busca em dobro na abertura)
    store.startRealtime();

    // R41 (desempenho): antes recarregava todas as lojas a cada 4 s, mesmo com o app em segundo plano.
    // As mudanças chegam pelo Realtime; esta consulta é só uma garantia, a cada 15 s e com o app na tela.
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      store.fetchLojas(true);
      store.fetchAllUsers(true);
    }, 60000); // 11/12: 15 s -> 60 s (sobrecarga do banco); o Realtime traz as mudanças na hora

    const handleFocus = () => {
      store.fetchLojas();
      store.fetchAllUsers();
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mounted) return;
    
    if (currentUser) {
      const hasStoreQuery = typeof window !== 'undefined' && Boolean(
        window.location.search.includes('loja=') || 
        window.location.search.includes('store=') || 
        window.location.search.includes('fornecedor=') ||
        window.location.search.includes('vitrine=')
      );

      if (!hasStoreQuery && !selectedStoreId) {
        if (currentUser.role === 'admin') router.replace('/admin');
        else if (currentUser.role === 'loja') router.replace('/parceiros/batedeira');
        else if (currentUser.role === 'fornecedor') router.replace('/parceiros/fornecedor');
        else if (currentUser.role === 'motorista' && currentUser.veiculo === 'Moto') router.replace('/parceiros/motoboy');
        else if (currentUser.role === 'motorista' && (currentUser.veiculo === 'Caminhão' || currentUser.veiculo === 'Caçamba')) router.replace('/parceiros/caminhao');
      }
    }
  }, [mounted, currentUser?.id, currentUser?.role, router, selectedStoreId]);

  if (!mounted) {
    return <div className="min-h-screen bg-zinc-950 flex items-center justify-center"><p className="text-white">Carregando...</p></div>;
  }

  let meusPedidos = currentUser ? (store.orders || []).filter((o: any) => o.clienteId === currentUser.id || o.criadoPor === currentUser.id) : [];
  const clientActiveOrders = meusPedidos.filter((o: any) => o.status !== 'aguardando_pagamento' && o.status !== 'entregue' && o.status !== 'cancelado' && o.status !== 'arquivado');
  const clientHistoryOrders = meusPedidos.filter((o: any) => o.status === 'entregue' || o.status === 'cancelado' || o.status === 'arquivado');
  meusPedidos = [...clientActiveOrders, ...clientHistoryOrders];
  const norm = (s?: string | null) => String(s || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const userCityNorm = norm(currentUser?.cidade);

  const batedeirasAll = Object.values(store.users || {})
    .filter((u: any) => u.role === 'loja' && u.status !== 'blocked')
    .filter((u: any) => {
      if (!userCityNorm || !u.cidade) return true;
      return norm(u.cidade) === userCityNorm;
    });

  // Extração de bairros distintos disponíveis
  const bairrosList = Array.from(new Set(batedeirasAll.map((u: any) => u.bairro?.trim()).filter(Boolean) as string[])).sort();

  // Contadores para os Chips Rápidos
  const countTotal = batedeirasAll.length;
  const countOpen = batedeirasAll.filter((u: any) => !lojaIndisponivel(u)).length;
  const countFreeFrete = batedeirasAll.filter((u: any) => (u.freteSubsidyPct || 0) > 0).length;
  const countGrosso = batedeirasAll.filter((u: any) => u.availabilityB2C?.grosso !== false).length;
  const countBranco = batedeirasAll.filter((u: any) => u.availabilityB2C?.branco !== false).length;

  const batedeirasFiltered = batedeirasAll.filter((loja: any) => {
    if (selectedBairro !== 'all') {
      if (!loja.bairro || norm(loja.bairro) !== norm(selectedBairro)) return false;
    }

    if (searchQuery.trim()) {
      const q = norm(searchQuery);
      const nameMatch = norm(loja.name).includes(q);
      const bairroMatch = norm(loja.bairro).includes(q);
      const cidadeMatch = norm(loja.cidade).includes(q);
      const prodMatch = loja.products?.some((p: any) => norm(p.name).includes(q));
      if (!nameMatch && !bairroMatch && !cidadeMatch && !prodMatch) return false;
    }

    if (selectedCategoryChip === 'open' && lojaIndisponivel(loja)) return false;
    if (selectedCategoryChip === 'free_frete' && (!loja.freteSubsidyPct || loja.freteSubsidyPct <= 0)) return false;
    if (selectedCategoryChip === 'grosso' && loja.availabilityB2C?.grosso === false) return false;
    if (selectedCategoryChip === 'branco' && loja.availabilityB2C?.branco === false) return false;

    return true;
  }).sort((a: any, b: any) => {
    // 1. Prioridade Máxima: Lojas Abertas (status !== 'paused') aparecem primeiro
    const aOpen = !lojaIndisponivel(a) ? 2 : lojaAguardandoConta(a) ? 0 : 1;
    const bOpen = !lojaIndisponivel(b) ? 2 : lojaAguardandoConta(b) ? 0 : 1;
    if (aOpen !== bOpen) return bOpen - aOpen;

    // 2. Ordenação secundária por filtro ou seletor
    if (selectedCategoryChip === 'lowest_price' || sortOrder === 'lowest_price') {
      const priceA = a.priceB2C?.medio ?? a.priceB2C?.popular ?? 999;
      const priceB = b.priceB2C?.medio ?? b.priceB2C?.popular ?? 999;
      return priceA - priceB;
    }
    const refLat = gpsLocation?.lat || currentUser?.lat;
    const refLng = gpsLocation?.lng || currentUser?.lng;
    const distA = (a.lat && refLat) ? haversineKm(a.lat, a.lng!, refLat, refLng!) : 999;
    const distB = (b.lat && refLat) ? haversineKm(b.lat, b.lng!, refLat, refLng!) : 999;
    return distA - distB;
  });

  const batedeiras = batedeirasFiltered.slice(0, visibleStoreLimit);

  const calcFreteCliente = (lojaId: string) => {
    const loja = store.users?.[lojaId];
    const isSupplier = loja?.role === 'fornecedor';
    const orderType = isSupplier ? 'B2B' : 'B2C';
    const useSessionGps = (addressMode === 'gps' || !hasConfirmedHomeGps) && gpsLocation;
    const userLat = (useSessionGps ? gpsLocation?.lat : undefined) ?? (hasConfirmedHomeGps ? currentUser?.lat : undefined);
    const userLng = (useSessionGps ? gpsLocation?.lng : undefined) ?? (hasConfirmedHomeGps ? currentUser?.lng : undefined);
    const hasLojaCoord = Boolean(loja && isValidCoord(loja.lat, loja.lng) && !isDefaultFallbackCoord(loja.lat, loja.lng));
    const hasUserCoord = isValidCoord(userLat, userLng) && !isDefaultFallbackCoord(userLat, userLng);
    if (!loja || !hasLojaCoord || !hasUserCoord) {
      const defaultDist = 3.0;
      const freteTotal = calculateOrderFreight(orderType, defaultDist, rates);
      const subsidy = loja?.freteSubsidyPct || 0;
      const freteCliente = freteTotal * (1 - subsidy / 100);
      return { freteCliente, dist: defaultDist, subsidy };
    }
    const dist = getEstimatedRouteDistanceSync(loja.lat!, loja.lng!, userLat!, userLng!);
    const freteTotal = calculateOrderFreight(orderType, dist, rates);
    const subsidy = loja.freteSubsidyPct || 0;
    const freteCliente = freteTotal * (1 - subsidy / 100);
    return { freteCliente, dist, subsidy };
  };

  const handleSelectStore = (lojaId: string) => {
    const loja = store.users?.[lojaId];
    if (lojaIndisponivel(loja)) {
      alert(lojaAguardandoConta(loja) ? MSG_LOJA_EM_BREVE(loja?.name) : `⛔ A batedeira "${loja.name}" está FECHADA no momento e não está aceitando pedidos. Por favor, escolha outra loja aberta.`);
      return;
    }

    if (cart.storeId && cart.storeId !== lojaId && cart.items.length > 0) {
      const lojaAtualNome = store.users?.[cart.storeId]?.name || 'outra loja';
      const novaLojaNome = store.users?.[lojaId]?.name || 'esta loja';
      if (confirm(`⚠️ Seu carrinho possui produtos da loja "${lojaAtualNome}". Você só pode comprar em uma loja por vez.\n\nDeseja limpar o carrinho anterior e entrar na "${novaLojaNome}"?`)) {
        store.clearCart?.();
        setSelectedStoreId(lojaId);
      }
    } else {
      setSelectedStoreId(lojaId);
    }
  };

  const handleAddToCart = () => {
    if (!productSelectModal) return;
    const { lojaId, tipo, quantity } = productSelectModal;
    const loja = store.users?.[lojaId];
    if (!loja) return;

    if (lojaIndisponivel(loja)) {
      alert(lojaAguardandoConta(loja) ? MSG_LOJA_EM_BREVE(loja.name) : `⚠️ "${loja.name}" está fechada no momento e não está aceitando novos pedidos.`);
      setProductSelectModal({ open: false, lojaId: '', tipo: 'medio', quantity: 1 });
      return;
    }

    if (cart.storeId && cart.storeId !== lojaId && cart.items.length > 0) {
      const lojaAtualNome = store.users?.[cart.storeId]?.name || 'outra loja';
      const novaLojaNome = store.users?.[lojaId]?.name || 'esta loja';
      if (!confirm(`⚠️ Seu carrinho possui produtos da loja "${lojaAtualNome}". Você só pode comprar em uma loja por vez.\n\nDeseja limpar o carrinho anterior e adicionar os produtos da "${novaLojaNome}"?`)) {
        return;
      }
      store.clearCart?.();
    }

    let price = 0;
    let name = '';

    let chosenComplementsList: string[] = [];

    if (tipo === 'lata') {
      if (loja.availabilityB2B?.lata === false) {
        alert('Este item está esgotado neste fornecedor.');
        return;
      }
      price = loja.priceB2B ?? 140;
      name = 'Lata de Açaí Fruto';
    } else if (tipo === 'congelado') {
      if (loja.availabilityB2C?.congelado === false) {
        alert('Este item está esgotado nesta loja.');
        return;
      }
      price = (loja.priceB2C as any)?.congelado || 30;
      name = 'Açaí Congelado para Viagem (1L)';
    } else if (['popular', 'medio', 'grosso', 'branco'].includes(tipo)) {
      if (loja.availabilityB2C?.[tipo as keyof typeof loja.availabilityB2C] === false) {
        alert('Este item está esgotado nesta loja.');
        return;
      }
      price = (loja.priceB2C as any)?.[tipo] || (tipo === 'branco' ? 38 : tipo === 'grosso' ? 35 : tipo === 'medio' ? 26 : 20);
      name = tipo === 'branco' ? 'Açaí Branco Especial (1L)' : `Açaí ${tipo.charAt(0).toUpperCase() + tipo.slice(1)} (1L)`;
    } else {
      const customProd = loja.products?.find((p: any) => p.id === tipo);
      if (customProd) {
        if (customProd.isAvailable === false) {
          alert('Este produto está esgotado nesta loja.');
          return;
        }
        price = customProd.price;
        name = customProd.name;

        // Validar e coletar complementos obrigatórios
        if (customProd.complements && customProd.complements.length > 0) {
          for (const grp of customProd.complements) {
            const selectedInGrp = productSelectModal.selectedComplements?.[grp.id] || [];
            if (grp.required && selectedInGrp.length === 0) {
              alert(`Por favor, selecione uma opção em "${grp.title}".`);
              return;
            }
            chosenComplementsList.push(...selectedInGrp);
          }
        }
      }
    }

    if (price > 0) {
      addToCart(lojaId, {
        id: tipo,
        name,
        price,
        quantity,
        selectedComplements: chosenComplementsList,
        notes: productSelectModal.notes?.trim() || undefined
      });
      setProductSelectModal({ open: false, lojaId: '', tipo: 'medio', quantity: 1, selectedComplements: {}, notes: '' });
      setSelectedStoreId(lojaId);
    }
  };

  const handleQuickAddWithComplements = (lojaId: string, item: any) => {
    const loja = store.users?.[lojaId];
    if (!loja) return;
    if (lojaIndisponivel(loja)) {
      alert(lojaAguardandoConta(loja) ? MSG_LOJA_EM_BREVE(loja.name) : `⚠️ "${loja.name}" está fechada no momento.`);
      return;
    }

    let chosenComplementsList: string[] = [];
    if (item.complements && item.complements.length > 0) {
      const itemSelections = inlineComplements[item.key] || {};
      for (const grp of item.complements) {
        const selectedInGrp = itemSelections[grp.id] || [];
        if (grp.required && selectedInGrp.length === 0) {
          setExpandedProductDesc(prev => ({ ...prev, [item.key]: true }));
          alert(`Por favor, marque uma opção obrigatória em "${grp.title}".`);
          return;
        }
        chosenComplementsList.push(...selectedInGrp);
      }
    }

    let price = item.price;
    let name = item.name;
    if (['popular', 'medio', 'grosso', 'branco', 'congelado'].includes(item.key)) {
      price = (loja.priceB2C as any)?.[item.key] || item.price;
      name = item.key === 'branco' ? 'Açaí Branco Especial (1L)' : item.key === 'congelado' ? 'Açaí Congelado para Viagem (1L)' : `Açaí ${item.key.charAt(0).toUpperCase() + item.key.slice(1)} (1L)`;
    }

    addToCart(lojaId, {
      id: item.key,
      name,
      price,
      quantity: 1,
      selectedComplements: chosenComplementsList.length > 0 ? chosenComplementsList : undefined,
      notes: inlineNotes[item.key]?.trim() || undefined
    });
    setSelectedStoreId(lojaId);
  };

  const isValidCpfCnpj = (val?: string | null) => {
    if (!val) return false;
    const digits = val.replace(/\D/g, '');
    return digits.length === 11 || digits.length === 14;
  };

  const handleConfirmOrder = async () => {
    if (!cart.storeId || cart.items.length === 0) return;

    const storeUser = store.users?.[cart.storeId];
    if (lojaIndisponivel(storeUser)) {
      alert(lojaAguardandoConta(storeUser) ? MSG_LOJA_EM_BREVE(storeUser?.name) : `⚠️ A batedeira "${storeUser.name}" está fechada no momento. O pedido não pode ser enviado agora.`);
      return;
    }

    if (!currentUser) {
      if (!guestName.trim()) {
        alert("Por favor, informe seu Nome Completo para a entrega.");
        return;
      }
      const cleanPhone = guestPhone.replace(/\D/g, '');
      if (!cleanPhone || cleanPhone.length < 10) {
        alert("Por favor, informe um WhatsApp / Celular válido com DDD.");
        return;
      }
      if (!guestEmail.trim() || !guestEmail.includes('@')) {
        alert("Por favor, informe um E-mail válido.");
        return;
      }
      if (!guestPassword || guestPassword.length < 6) {
        alert("Por favor, crie uma senha simples de pelo menos 6 dígitos.");
        return;
      }
      if (addressMode === 'custom' && !customAddress.trim()) {
        alert("Por favor, informe seu Endereço de Entrega.");
        return;
      }

      setIsRegisteringGuest(true);
      try {
        const finalAddress = customAddress.trim() || gpsLocation?.address || 'Belém';
        const regRes = await store.registerUser({
          name: guestName.trim(),
          email: guestEmail.trim(),
          telefone: cleanPhone,
          endereco: finalAddress,
          cidade: storeUser?.cidade || 'Belém',
          bairro: storeUser?.bairro || 'Central',
          lat: gpsLocation?.lat,
          lng: gpsLocation?.lng,
          role: 'cliente',
          icon: '👤',
          password: guestPassword,
          cpfCnpj: guestCpf.trim() ? guestCpf.trim().replace(/\D/g, '') : undefined
        });

        if (!regRes) {
          setIsRegisteringGuest(false);
          return;
        }

        await processCheckout();
      } catch (err: any) {
        alert("Erro ao criar conta: " + (err.message || 'Falha de comunicação'));
      } finally {
        setIsRegisteringGuest(false);
      }
      return;
    }

    await processCheckout();
  };

  const processCheckout = async (overrideCpf?: string) => {
    if (!cart.storeId || cart.items.length === 0) return;

    const rawCpf = overrideCpf || cpfInputValue || store.currentUser?.cpfCnpj || (store.currentUser?.id ? store.users[store.currentUser.id]?.cpfCnpj : undefined);
    const cleanedCpf = rawCpf ? String(rawCpf).replace(/\D/g, '') : '';

    if (!cleanedCpf || !validateCpfCnpjDigits(cleanedCpf)) {
      setCpfInputValue(cleanedCpf || '');
      setCpfModalOpen(true);
      return;
    }

    let deliveryInfo: { address?: string; lat?: number; lng?: number; reference?: string; isCustomAddress?: boolean } | undefined = undefined;

    if (addressMode === 'gps') {
      if (!gpsLocation) {
        alert("Clique em 'Obter GPS' para capturar sua posição atual antes de finalizar o pedido.");
        return;
      }
      if (!customReference.trim()) {
        alert("Informe um ponto de referência (ex: Casa do João, nº 42, portão branco) para o entregador encontrar você no GPS atual.");
        return;
      }
      deliveryInfo = {
        address: gpsLocation.address || 'Localização GPS (Onde estou agora)',
        lat: gpsLocation.lat,
        lng: gpsLocation.lng,
        reference: customReference.trim()
      };
    } else if (addressMode === 'custom') {
      if (!customAddress.trim()) {
        alert("Por favor, digite o endereço completo de entrega (Rua, Bairro e Número).");
        return;
      }
      deliveryInfo = {
        address: customAddress.trim(),
        reference: customReference.trim() || undefined,
        isCustomAddress: true
      };
    } else {
      // Modo 1 ('profile'): endereço fixo de casa cadastrado no perfil do cliente
      const latestUser = useAppStore.getState().currentUser || currentUser;
      const latestHasConfirmedHomeGps = isValidCoord(latestUser?.lat, latestUser?.lng) && !isDefaultFallbackCoord(latestUser?.lat, latestUser?.lng);
      deliveryInfo = {
        address: latestUser?.endereco || customAddress.trim() || undefined,
        lat: latestHasConfirmedHomeGps ? latestUser?.lat : undefined,
        lng: latestHasConfirmedHomeGps ? latestUser?.lng : undefined,
        reference: customReference.trim() || undefined
      };
    }

    const isSupplier = store.users?.[cart.storeId]?.role === 'fornecedor';
    const orderType = isSupplier ? 'B2B' : 'B2C';
    const res: any = await store.criarPedido(orderType, cart.storeId, deliveryInfo, cleanedCpf);
    setCheckoutModalOpen(false);
    
    if (res && typeof res === 'object') {
      if (res.error && (res.error.toLowerCase().includes('cpf') || res.error.toLowerCase().includes('cnpj'))) {
        setCpfInputValue(cleanedCpf || '');
        setCpfModalOpen(true);
        return;
      }

      if (res.error) {
        alert(`Não foi possível gerar a cobrança: ${res.error}`);
        return;
      }

      if (res.pixQrCode || res.pixCopiaECola || res.invoiceUrl) {
         setPixModalData({
            open: true,
            qrCode: res.pixQrCode,
            copiaECola: res.pixCopiaECola,
            invoiceUrl: res.invoiceUrl,
            orderId: res.orderId,
            orderNumber: res.orderNumber ?? null,
            paymentId: res.paymentId,
            isSandbox: res.isSandbox,
            totalValue: res.totalValue || finalCartTotal
         });
         return;
      }
    } else if (typeof res === 'string' && res.startsWith('http')) {
      window.location.href = res;
    } else {
      alert('✅ Pedido realizado com sucesso!');
    }
  };

  const handleSaveCpfAndContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cpfInputValue.replace(/\D/g, "");
    if (!validateCpfCnpjDigits(cleaned)) {
      alert("CPF ou CNPJ inválido. Por favor, insira um CPF (11 dígitos) ou CNPJ (14 dígitos) válido com dígitos verificadores corretos.");
      return;
    }
    await store.updateCpfCnpj(cleaned);
    setCpfModalOpen(false);
    await processCheckout(cleaned);
  };

  const cartItemsTotal = cart.items.reduce((acc: number, item: any) => acc + (item.price * item.quantity), 0);
  const cartTotalQuantity = cart.items.reduce((acc: number, item: any) => acc + item.quantity, 0);
  const cartFrete = cart.storeId ? calcFreteCliente(cart.storeId).freteCliente : 0;
  const finalCartTotal = cartItemsTotal + cartFrete;

  const handleClearSelectedStore = () => {
    setSelectedStoreId(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('loja');
      url.searchParams.delete('store');
      url.searchParams.delete('fornecedor');
      const newQuery = url.searchParams.toString();
      window.history.replaceState({}, '', url.pathname + (newQuery ? `?${newQuery}` : ''));
    }
  };

  const loginUrl = selectedStoreId 
    ? `/login?returnUrl=${encodeURIComponent(`/?loja=${selectedStoreId}`)}` 
    : '/login';
  const cadastroUrl = selectedStoreId 
    ? `/cadastro?returnUrl=${encodeURIComponent(`/?loja=${selectedStoreId}`)}` 
    : '/cadastro';

  const getPartnerDashboard = () => {
    if (!currentUser) return null;
    const r = String(currentUser.role || '').toLowerCase();
    const v = String(currentUser.veiculo || '').toLowerCase();
    if (r === 'admin') return { label: '• Admin', href: '/admin' };
    if (r === 'loja') return { label: '• Painel Loja', href: '/parceiros/batedeira' };
    if (r === 'fornecedor') return { label: '• Painel Produtor', href: '/parceiros/fornecedor' };
    if (r === 'caminhao' || (r === 'motorista' && (v.includes('caminh') || v.includes('caçamb')))) return { label: '• Painel Caminhão', href: '/parceiros/caminhao' };
    if (r === 'motoboy' || r === 'motorista') return { label: '• Painel Motoboy', href: '/parceiros/motoboy' };
    return null;
  };
  const partnerDashboard = getPartnerDashboard();

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-zinc-950 pb-44 sm:pb-48 font-sans">
      <Suspense fallback={null}>
        <PaymentHandler />
        <DirectStoreUrlHandler onStoreFound={setSelectedStoreId} />
      </Suspense>
      <header className="bg-zinc-950/90 dark:bg-zinc-900/90 backdrop-blur-md border-b border-zinc-800 p-2.5 sm:p-4 sticky top-0 z-30 shadow-xs">
        {/* DESKTOP HEADER (100% Intacto para telas médias e computadores) */}
        <div className="hidden md:flex justify-between items-center max-w-7xl mx-auto w-full px-2 sm:px-4 flex-wrap gap-2">
          <div className="flex items-center gap-2.5 text-zinc-900 dark:text-white">
            <div className="cursor-pointer" onClick={handleClearSelectedStore} title="Página Inicial do AçaíFood">
              <Image
                src="/logo-header-escuro.svg"
                alt="AçaíFood"
                width={608}
                height={124}
                priority
                unoptimized
                className="h-12 w-auto object-contain hover:opacity-90 transition-opacity"
              />
              {selectedStoreId && store.users?.[selectedStoreId] && (
                <p className="text-[10px] text-purple-400 font-black uppercase tracking-wide mt-0.5">
                  {store.users[selectedStoreId].role === 'fornecedor' ? '• Fornecedor Oficial' : '• Loja Selecionada'} • {store.users[selectedStoreId].name}
                </p>
              )}
            </div>
          </div>
          <div className="flex gap-2 items-center flex-wrap">
             {selectedStoreId && (
               <button
                 onClick={handleClearSelectedStore}
                 className="text-xs bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-extrabold px-3 py-1.5 rounded-xl shadow-xs flex items-center gap-1 transition-all active:scale-95 cursor-pointer shrink-0"
                 title="Ver catálogo e cardápio de todas as batedeiras e lojas cadastradas"
               >
                 • <span className="hidden sm:inline">Ver</span> Todas as Lojas
               </button>
             )}
             <Link
               href="/apresentacao"
               className="text-xs bg-purple-100 hover:bg-purple-200 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1 shadow-2xs border border-purple-300 dark:border-purple-800 transition-all"
               title="Conheça a apresentação do aplicativo AçaíFood"
             >
               ✦ <span className="hidden sm:inline">Apresentação</span>
             </Link>
             <button
               onClick={() => setShareLandingModalOpen(true)}
               className="text-xs bg-pink-50 hover:bg-pink-100 text-pink-700 dark:bg-pink-950/50 dark:text-pink-300 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1 shadow-2xs border border-pink-200 dark:border-pink-800 transition-all"
               title="Compartilhar página de apresentação"
             >
               <Share2 size={13} /> <span className="hidden sm:inline">Divulgar App</span>
             </button>
             <button onClick={() => setManualOpen(true)} className="text-xs bg-amber-50 hover:bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 shadow-2xs border border-amber-200 dark:border-amber-900/50 transition-all">
               <BookOpen size={13} /> <span className="hidden sm:inline">Manual</span>
             </button>
             {!currentUser ? (
                <>
                  <Link href={loginUrl} className="bg-transparent hover:bg-purple-50 dark:hover:bg-purple-950/40 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold border border-purple-300 dark:border-purple-700 text-purple-700 dark:text-purple-300 transition">
                    Entrar
                  </Link>
                  <Link href={cadastroUrl} className="bg-purple-600 hover:bg-purple-700 text-white px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold shadow-sm transition">
                    Criar Conta
                  </Link>
                </>
              ) : (
                <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                  {partnerDashboard && (
                    <Link
                      href={partnerDashboard.href}
                      className="text-xs bg-purple-100 hover:bg-purple-200 text-purple-900 dark:bg-purple-950 dark:text-purple-300 dark:hover:bg-purple-900 px-3 py-1.5 rounded-xl font-black flex items-center gap-1 shadow-2xs border border-purple-300 dark:border-purple-800 transition-all"
                      title="Acessar painel do seu estabelecimento"
                    >
                      {partnerDashboard.label}
                    </Link>
                  )}
                  <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300 hidden sm:inline-block bg-zinc-100 dark:bg-zinc-800 px-3 py-1.5 rounded-xl">
                    Olá, {currentUser.name.split(' ')[0]}
                  </span>
                  {clientHistoryOrders.length > 0 && (
                    <button 
                      onClick={() => setOrderHistoryModalOpen(true)} 
                      className="text-xs bg-purple-50 hover:bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:hover:bg-purple-900/80 dark:text-purple-300 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 shadow-2xs border border-purple-200 dark:border-purple-800/80 transition cursor-pointer"
                      title="Ver histórico de pedidos"
                    >
                      • <span className="hidden sm:inline">Histórico</span> ({clientHistoryOrders.length})
                    </button>
                  )}
                  <button 
                    onClick={handleRefresh} 
                    disabled={isRefreshing}
                    className="text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 shadow-2xs border border-indigo-200 dark:border-indigo-900/50 transition-all cursor-pointer disabled:opacity-50"
                    title="Atualizar catálogo e produtos em tempo real"
                  >
                    <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
                    <span className="hidden sm:inline">{isRefreshing ? 'Atualizando...' : 'Atualizar'}</span>
                  </button>
                  <ThemeToggle />
                  <button onClick={() => store.logout()} className="text-xs font-bold text-red-600 hover:text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 px-2.5 py-1.5 rounded-xl border border-red-200 dark:border-red-900/50 transition cursor-pointer">
                    Sair
                  </button>
                </div>
              )}
          </div>
        </div>
        {/* MOBILE HEADER (Exclusivo para celular: Limpo, rápido e focado no usuário) */}
        <div className="flex md:hidden justify-between items-center w-full px-1">
          <div className="flex flex-col items-start cursor-pointer" onClick={handleClearSelectedStore} title="Página Inicial do AçaíFood">
            <Image
              src="/logo-header-escuro.svg"
              alt="AçaíFood"
              width={608}
              height={124}
              priority
              unoptimized
              className="h-10 w-auto object-contain"
            />
            <div className="flex items-center gap-1 text-[11px] font-semibold text-purple-400 mt-0.5 truncate max-w-[200px]">
              <span className="text-[10px] text-purple-400 font-bold">•</span>
              <span className="truncate">
                {selectedStoreId && store.users?.[selectedStoreId]
                  ? store.users[selectedStoreId].name
                  : (currentUser?.bairro ? `${currentUser.bairro}, ${currentUser.cidade || 'Belém'}` : (currentUser?.cidade || 'Belém - PA'))}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {selectedStoreId && (
              <button
                onClick={handleClearSelectedStore}
                className="text-[11px] bg-purple-100 dark:bg-purple-950/70 text-purple-800 dark:text-purple-300 font-bold px-2.5 py-1.5 rounded-xl border border-purple-200 dark:border-purple-800 active:scale-95 transition"
              >
                • Lojas
              </button>
            )}
            
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-800 dark:text-zinc-200 active:scale-90 transition cursor-pointer"
            >
              <Menu size={18} />
            </button>
          </div>
        </div>
      </header>

      {/* MOBILE DRAWER / MENU LATERAL EXCLUSIVO MOBILE */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden animate-in fade-in duration-200">
          <div 
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)} 
          />

          <div className="fixed inset-y-0 right-0 max-w-[310px] w-full bg-white dark:bg-zinc-900 shadow-2xl p-5 flex flex-col justify-between overflow-y-auto z-10 animate-in slide-in-from-right duration-200 border-l border-zinc-200 dark:border-zinc-800">
            <div className="space-y-4">
              {/* Header do Menu */}
              <div className="flex justify-between items-center pb-3 border-b border-zinc-200 dark:border-zinc-800">
                <div className="flex items-center gap-2">
                  <img
                    src="/logo.png"
                    alt="AçaíFood"
                    className="w-7 h-7 sm:w-8 sm:h-8 object-contain rounded-lg shadow-2xs shrink-0"
                  />
                  <span className="font-black text-lg text-zinc-900 dark:text-white">AçaíFood</span>
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Card do Usuário */}
              {currentUser ? (
                <div className="p-3 bg-purple-50 dark:bg-purple-950/40 rounded-2xl border border-purple-200 dark:border-purple-900/50">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-purple-600 text-white font-black flex items-center justify-center text-sm shadow-xs">
                      {currentUser.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-extrabold text-sm text-zinc-900 dark:text-white truncate">{currentUser.name}</p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">{currentUser.email || currentUser.telefone || 'Cliente'}</p>
                      <p className="text-[10px] text-purple-600 dark:text-purple-400 font-bold mt-0.5 truncate">
                        • {currentUser.bairro || currentUser.cidade || 'Belém'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-700/60 space-y-2">
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 font-medium">Faça login para acompanhar seus pedidos e agilizar seu pedido:</p>
                  <div className="flex gap-2 pt-1">
                    <Link
                      href={loginUrl}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex-1 py-2 text-center text-xs font-bold text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-950/60 border border-purple-300 dark:border-purple-800 rounded-xl"
                    >
                      Entrar
                    </Link>
                    <Link
                      href={cadastroUrl}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex-1 py-2 text-center text-xs font-bold text-white bg-purple-600 rounded-xl shadow-xs"
                    >
                      Criar Conta
                    </Link>
                  </div>
                </div>
              )}

              {/* Botão de Destaque para Parceiro */}
              {partnerDashboard && (
                <Link
                  href={partnerDashboard.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full p-3 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-extrabold text-xs flex items-center justify-between shadow-md active:scale-95 transition"
                >
                  <span className="flex items-center gap-2">
                    {partnerDashboard.label}
                  </span>
                  <ChevronRight size={16} />
                </Link>
              )}

              {/* Links de navegação e utilidades */}
              <div className="space-y-1.5 pt-1">
                {currentUser && (
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setOrderHistoryModalOpen(true);
                    }}
                    className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-zinc-800 dark:text-zinc-200 text-xs font-bold transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="text-sm font-bold text-purple-600">•</span> Meus Pedidos
                    </span>
                    {clientHistoryOrders.length > 0 && (
                      <span className="bg-purple-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                        {clientHistoryOrders.length}
                      </span>
                    )}
                  </button>
                )}

                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleRefresh();
                  }}
                  disabled={isRefreshing}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-zinc-800 dark:text-zinc-200 text-xs font-bold transition disabled:opacity-50 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <RefreshCw size={15} className={isRefreshing ? 'animate-spin' : ''} />
                    <span>{isRefreshing ? 'Atualizando dados...' : 'Atualizar Catálogo'}</span>
                  </span>
                </button>

                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setManualOpen(true);
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-zinc-800 dark:text-zinc-200 text-xs font-bold transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <BookOpen size={15} className="text-amber-500" />
                    <span>Manual de Instruções</span>
                  </span>
                  <ChevronRight size={14} className="opacity-50" />
                </button>

                <Link
                  href="/apresentacao"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-zinc-800 dark:text-zinc-200 text-xs font-bold transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="text-sm font-bold text-amber-500">✦</span>
                    <span>Apresentação do App</span>
                  </span>
                  <ChevronRight size={14} className="opacity-50" />
                </Link>

                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShareLandingModalOpen(true);
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-zinc-800 dark:text-zinc-200 text-xs font-bold transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Share2 size={15} className="text-pink-500" />
                    <span>Compartilhar / Divulgar</span>
                  </span>
                  <ChevronRight size={14} className="opacity-50" />
                </button>

                {/* Tema */}
                <div className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  <span className="flex items-center gap-2">
                    <span>•</span> Aparência
                  </span>
                  <ThemeToggle />
                </div>
              </div>
            </div>

            {/* Rodapé do Menu */}
            {currentUser && (
              <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    store.logout();
                  }}
                  className="w-full py-2.5 px-4 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/60 text-red-600 dark:text-red-400 font-extrabold text-xs rounded-xl border border-red-200 dark:border-red-900/40 transition active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>• Sair da Conta</span>
                </button>
                <a
                  href="/excluir-conta"
                  className="mt-3 block text-center text-[11px] font-semibold text-zinc-500 hover:text-red-500 underline"
                >
                  Excluir minha conta
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      <PartnerManualModal isOpen={manualOpen} onClose={() => setManualOpen(false)} role="login" />
      <ShareLandingModal isOpen={shareLandingModalOpen} onClose={() => setShareLandingModalOpen(false)} />

      <main className="p-3 sm:p-5 max-w-7xl mx-auto space-y-5">
        
        {/* HERO COMPACTO & BARRA DE LOCALIZAÇÃO INTELIGENTE */}
        <div className="bg-gradient-to-r from-purple-900/90 via-zinc-900 to-purple-950 text-white p-4 sm:p-5 rounded-2xl shadow-md border border-purple-500/30 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-black text-white leading-tight flex items-center gap-2">
              <span>•</span>
              {selectedStoreId && store.users?.[selectedStoreId] ? (
                <span>{store.users[selectedStoreId].role === 'fornecedor' ? 'Catálogo de Fornecedor' : 'Cardápio Oficial'}: {store.users[selectedStoreId].name}</span>
              ) : (
                <span>O Verdadeiro Açaí da Amazônia - Pará</span>
              )}
            </h2>
            <p className="text-xs text-purple-200/90 mt-0.5 font-medium">
              {selectedStoreId && store.users?.[selectedStoreId]?.role === 'fornecedor'
                ? 'Compre latas de fruto em caroço e insumos direto do produtor/fornecedor oficial. Faça seu pedido!'
                : 'Faça seu pedido com entregas rápidas de açaí batido na hora com frete justo calculado por GPS.'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0 w-full sm:w-auto">
            {selectedStoreId && (
              <button
                onClick={handleClearSelectedStore}
                className="text-xs bg-white/20 hover:bg-white/30 text-white font-black px-3 py-2 rounded-xl border border-white/30 flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                title="Ver outras lojas e batedeiras cadastradas"
              >
                • Ver Outras Lojas
              </button>
            )}

            {currentUser ? (
              <span className="text-xs bg-black/40 text-purple-200 font-bold px-3 py-2 rounded-xl border border-purple-400/30 flex items-center gap-1.5 backdrop-blur-xs">
                • {currentUser.bairro ? `${currentUser.bairro} (${currentUser.cidade || 'Belém'})` : (currentUser.cidade || 'Belém')}
              </span>
            ) : null}

            <button
              onClick={handleGetGpsLocation}
              disabled={isLocating}
              className="text-xs bg-emerald-500 hover:bg-emerald-600 text-white font-bold px-3.5 py-2 rounded-xl shadow-md flex items-center gap-1.5 transition active:scale-95 cursor-pointer shrink-0"
              title="Calibrar sua localização GPS para ver distâncias exatas"
            >
              {isLocating ? 'Buscando GPS...' : gpsLocation ? `GPS Ativo (${gpsLocation.lat.toFixed(2)}, ${gpsLocation.lng.toFixed(2)})` : 'Localizar Mais Próximas'}
            </button>
          </div>
        </div>

        {/* STORIES COMERCIAIS */}
        {!selectedStoreId && (
          <AdStoriesRow
            city={currentUser?.cidade}
            onSelectStore={(id) => handleSelectStore(id)}
          />
        )}

        {/* CARROSSEL DE BANNERS COMERCIAIS */}
        {!selectedStoreId && (
          <AdBannerCarousel
            city={currentUser?.cidade}
            onSelectStore={(id) => handleSelectStore(id)}
          />
        )}

        <div>
          {selectedStoreId ? (
            store.users?.[selectedStoreId] ? (() => {
              const selLoja = store.users[selectedStoreId];
              const { freteCliente, dist, subsidy } = calcFreteCliente(selLoja.id);
              const isCartStore = cart.storeId === selLoja.id && cart.items.length > 0;

                  return (
                    <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-purple-200 dark:border-purple-900/40 mb-6">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-4 mb-4">
                        <div className="flex items-center gap-3">
                          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-purple-50 dark:bg-purple-950/50 border border-purple-100 dark:border-purple-900/40 flex items-center justify-center shadow-xs overflow-hidden shrink-0">
     {selLoja.photo ? (
       <img src={selLoja.photo} alt={selLoja.name} className="w-full h-full object-cover" />
     ) : (
       <Store className="w-7 h-7 text-purple-700 dark:text-purple-300" />
     )}
   </div>
                          <div>
                            <span className="text-[10px] font-black text-purple-600 dark:text-purple-400 uppercase tracking-wider">
                              {selLoja.role === 'fornecedor' ? 'Fornecedor / Produtor Oficial' : 'Loja Selecionada'}
                            </span>
                            <h3 className="text-xl sm:text-2xl font-black text-zinc-950 dark:text-white leading-tight mt-0.5">{selLoja.name}</h3>
                            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 font-semibold mt-0.5">• Bairro: {selLoja.bairro || 'Central'} • {selLoja.cidade || 'Belém'}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
                          <button 
                            onClick={() => {
                              const origValid = isValidCoord(selLoja?.lat, selLoja?.lng) && !isDefaultFallbackCoord(selLoja?.lat, selLoja?.lng);
                              const useSess = (addressMode === 'gps' || !hasConfirmedHomeGps) && gpsLocation;
                              const destLat = useSess ? gpsLocation!.lat : (hasConfirmedHomeGps ? currentUser!.lat! : 0);
                              const destLng = useSess ? gpsLocation!.lng : (hasConfirmedHomeGps ? currentUser!.lng! : 0);
                              setMapModal({
                                open: true,
                                orderId: null,
                                origem: {
                                  lat: origValid ? selLoja.lat! : 0,
                                  lng: origValid ? selLoja.lng! : 0,
                                  name: selLoja.name || 'Retirada',
                                  address: selLoja.endereco,
                                  bairro: selLoja.bairro,
                                  cidade: selLoja.cidade,
                                },
                                destino: {
                                  lat: destLat,
                                  lng: destLng,
                                  name: useSess ? 'Onde Estou Agora' : (currentUser?.name || 'Entrega'),
                                  address: useSess ? undefined : currentUser?.endereco,
                                  bairro: currentUser?.bairro,
                                  cidade: currentUser?.cidade || selLoja.cidade,
                                },
                                origemUserId: selLoja.id,
                                destinoUserId: useSess ? null : (currentUser?.id || null),
                                motorista: null,
                                orderDistanceKm: dist,
                              });
                            }} 
                            className="text-xs font-bold text-blue-600 bg-blue-50 dark:bg-blue-900/30 px-3 py-2 rounded-xl border border-blue-200 dark:border-blue-800 flex items-center gap-1 shadow-2xs"
                          >
                            • {dist.toFixed(1)} km
                          </button>

                          <button 
                            onClick={handleClearSelectedStore}
                            className="text-xs sm:text-sm bg-gradient-to-r from-purple-600 via-purple-700 to-indigo-700 hover:from-purple-500 hover:to-indigo-600 text-white font-black px-4 py-2.5 rounded-xl transition-all shadow-md hover:shadow-purple-500/30 border border-purple-300/40 flex items-center gap-1.5 cursor-pointer active:scale-95 shrink-0"
                            title="Voltar para a lista com todas as lojas e batedeiras"
                          >
                            ← Ver Outras Lojas
                          </button>
                        </div>
                      </div>

                      {lojaIndisponivel(selLoja) && (
                        <div className="bg-red-600 text-white p-5 rounded-2xl mb-5 shadow-lg border border-red-500 flex flex-col sm:flex-row items-center justify-between gap-4 animate-in fade-in">
                          <div className="flex items-center gap-3">
                            <span className="text-3xl bg-white/20 p-2 rounded-xl">⛔</span>
                            <div>
                              <h4 className="font-black text-base sm:text-lg">{lojaAguardandoConta(selLoja) ? 'Em Breve no AçaíFood' : selLoja.role === 'fornecedor' ? 'Fornecedor Fechado / Pausado' : 'Esta Loja Está Fechada no Momento'}</h4>
                              <p className="text-xs text-red-100 font-medium mt-0.5">{lojaAguardandoConta(selLoja) ? 'Este estabelecimento está concluindo o cadastro e ainda não recebe pedidos. O cardápio está em modo apenas visualização.' : 'O estabelecimento pausou o recebimento de novos pedidos. O cardápio está em modo apenas visualização.'}</p>
                            </div>
                          </div>
                          <button 
                            onClick={handleClearSelectedStore}
                            className="shrink-0 bg-white hover:bg-red-50 text-red-700 font-black px-4 py-2.5 rounded-xl text-xs shadow-md transition active:scale-95 cursor-pointer"
                          >
                            ← Ver Outras Lojas Abertas
                          </button>
                        </div>
                      )}

                      <div className="bg-purple-50 dark:bg-zinc-950 p-3.5 rounded-xl mb-4 border border-purple-200 dark:border-zinc-800 flex justify-between items-center text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 font-medium shadow-2xs">
                        <span>Frete Estimado p/ esta loja: <strong className="text-zinc-950 dark:text-white font-black text-sm sm:text-base ml-1">{formatMoney(freteCliente)}</strong></span>
                        {subsidy > 0 && <span className="bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300 font-black px-2.5 py-1 rounded-md text-[10px] uppercase border border-orange-200 dark:border-orange-800">Loja Paga {subsidy}%</span>}
                      </div>

                      {isCartStore && (
                        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 p-3.5 rounded-xl text-xs sm:text-sm font-bold mb-4 flex justify-between items-center shadow-xs">
                          <span>• Você tem {cartTotalQuantity} item(ns) no carrinho desta loja ({formatMoney(cartItemsTotal)})</span>
                          {lojaIndisponivel(selLoja) ? (
                            <span className="bg-red-600 text-white font-extrabold px-3.5 py-2 rounded-xl text-xs shadow">
                              {lojaAguardandoConta(selLoja) ? 'Em Breve' : 'Loja Fechada'}
                            </span>
                          ) : (
                            <button onClick={() => setCheckoutModalOpen(true)} className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold px-3.5 py-2 rounded-xl shadow transition cursor-pointer">
                              Finalizar Pedido
                            </button>
                          )}
                        </div>
                      )}

                      {selLoja.role === 'fornecedor' ? (() => {
                        const fornItems = [
                          {
                            key: 'lata',
                            name: 'Lata de Açaí Fruto',
                            desc: selLoja.descriptionsB2B?.lata || 'Fruto de açaí em caroço fresco e selecionado para batimento',
                            price: selLoja.priceB2B ?? 140,
                            unit: '/ lata',
                            isAvail: selLoja.availabilityB2B?.lata !== false,
                            photo: selLoja.imagesB2B?.lata || (selLoja as any).b2bImage || selLoja.imagesB2C?.popular,
                            emoji: '🌴'
                          },
                          ...(selLoja.products || []).map((p: any) => ({
                            key: p.id,
                            name: p.name,
                            desc: p.description || (p as any).desc || 'Insumo / Produto B2B com procedência e qualidade garantida.',
                            price: p.price,
                            unit: '',
                            isAvail: p.isAvailable !== false,
                            photo: p.imageUrl,
                            emoji: '📦'
                          }))
                        ].sort((a: any, b: any) => (b.isAvail ? 1 : 0) - (a.isAvail ? 1 : 0));

                        return (
                          <>
                            <h4 className="font-black text-sm sm:text-base text-zinc-900 dark:text-white uppercase tracking-wider mb-3.5 flex items-center gap-2">
                              <Store className="w-4 h-4 text-purple-600 dark:text-purple-400" /> Catálogo de Fruto & Insumos B2B
                            </h4>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                              {fornItems.map(item => {
                                const isExpanded = !!expandedProductDesc[item.key];
                                return (
                                  <div key={item.key} className={`p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-col justify-between gap-2.5 ${
                                    item.isAvail 
                                      ? 'bg-white dark:bg-zinc-950 border-zinc-200/90 dark:border-zinc-800 shadow-xs hover:border-purple-400 dark:hover:border-purple-600' 
                                      : 'bg-zinc-100/80 dark:bg-zinc-950/60 border-zinc-200 dark:border-zinc-850 opacity-60'
                                  }`}>
                                    <div className="flex items-start justify-between gap-3 min-w-0">
                                      <div className="flex items-start gap-3 min-w-0 flex-1">
                                        <ProductThumbnail
                                          photo={item.photo}
                                          name={item.name}
                                        />
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <h5 className="font-extrabold text-zinc-950 dark:text-white text-sm sm:text-base leading-snug break-words">
                                              {item.name}
                                            </h5>
                                            {!item.isAvail && (
                                              <span className="text-[9px] bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0">
                                                Esgotado
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                                            <p className="text-sm sm:text-base font-black text-zinc-950 dark:text-white tracking-tight">
                                              {formatMoney(item.price)} {item.unit && <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{item.unit}</span>}
                                            </p>
                                            {item.desc && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  setExpandedProductDesc(prev => ({ ...prev, [item.key]: !prev[item.key] }));
                                                }}
                                                className="inline-flex items-center gap-0.5 text-[11px] font-bold text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 py-0.5 cursor-pointer select-none"
                                                title={isExpanded ? "Ocultar detalhes" : "Ver detalhes do produto"}
                                              >
                                                <span>Detalhes</span>
                                                <ChevronDown className={`w-3 h-3 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                      <div className="shrink-0 flex items-center pt-0.5">
                                        {item.isAvail && !lojaIndisponivel(selLoja) ? (
                                          <button
                                            onClick={() => setProductSelectModal({ open: true, lojaId: selLoja.id, tipo: item.key, quantity: 1 })}
                                            className="bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white font-black px-3 py-2 sm:px-3.5 sm:py-2 rounded-xl transition shadow-sm shrink-0 active:scale-95 cursor-pointer flex items-center gap-1 text-xs sm:text-sm hover:brightness-110"
                                            title={(item as any).complements?.length > 0 ? "Escolher complementos e adicionar" : "Adicionar ao pedido"}
                                          >
                                            {(item as any).complements?.length > 0 ? (
                                              <>
                                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                                <span className="text-xs font-black leading-none">Escolher</span>
                                              </>
                                            ) : (
                                              <>
                                                <ShoppingCart className="w-3.5 h-3.5" />
                                                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                              </>
                                            )}
                                          </button>
                                        ) : (
                                          <span className="text-[10px] font-bold text-zinc-400 bg-zinc-200 dark:bg-zinc-800 px-2.5 py-1 rounded-lg shrink-0">
                                            {lojaAguardandoConta(selLoja) ? 'Em breve' : lojaIndisponivel(selLoja) ? 'Fechado' : 'Esgotado'}
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    {item.desc && isExpanded && (
                                      <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 text-[11px] sm:text-xs text-zinc-600 dark:text-zinc-400 bg-zinc-50/80 dark:bg-zinc-900/60 p-2.5 rounded-xl animate-in fade-in slide-in-from-top-1 duration-150 space-y-1.5">
                                        <p className="leading-relaxed">{item.desc}</p>
                                        {(item as any).complements?.length > 0 && (
                                          <div className="pt-1.5 border-t border-zinc-200 dark:border-zinc-800 space-y-1">
                                            <p className="font-bold text-[10px] text-amber-700 dark:text-amber-300 uppercase tracking-wider flex items-center gap-1">
                                              <SlidersHorizontal className="w-3 h-3 text-amber-700 dark:text-amber-300 inline" /> Opções & Complementos disponíveis:
                                            </p>
                                            {(item as any).complements.map((grp: any) => (
                                              <p key={grp.id} className="text-[11px] text-zinc-700 dark:text-zinc-300">
                                                <strong>• {grp.title}:</strong> {grp.options?.map((o: any) => o.name + (o.price > 0 ? ` (+R$ ${o.price.toFixed(2)})` : '')).join(', ')}
                                              </p>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            <div className="pt-4 mt-2 border-t border-zinc-200 dark:border-zinc-800 flex justify-center">
                              <button 
                                onClick={handleClearSelectedStore}
                                className="w-full sm:w-auto text-xs sm:text-sm bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white font-extrabold px-6 py-3 rounded-xl transition border border-zinc-300 dark:border-zinc-700 flex items-center justify-center gap-2 cursor-pointer shadow-xs active:scale-95"
                              >
                                <ArrowLeft className="w-4 h-4 inline mr-1" /> Voltar e Ver Outras Lojas / Fornecedores
                              </button>
                            </div>
                          </>
                        );
                      })() : (() => {
                        const storeItems = [
                          { 
                            key: 'popular', 
                            name: 'Açaí Popular (1L)', 
                            desc: selLoja.descriptionsB2C?.popular || 'Açaí tradicional mais suave e refrescante, ideal para o consumo diário (1 Litro)',
                            price: selLoja.priceB2C?.popular ?? 20, 
                            isAvail: selLoja.availabilityB2C?.popular !== false, 
                            photo: selLoja.imagesB2C?.popular, 
                            emoji: '🥣', 
                            isTeal: false 
                          },
                          { 
                            key: 'medio', 
                            name: 'Açaí Médio (1L)', 
                            desc: selLoja.descriptionsB2C?.medio || 'Açaí com densidade média balanceada, sabor autêntico e encorpado (1 Litro)',
                            price: selLoja.priceB2C?.medio ?? 26, 
                            isAvail: selLoja.availabilityB2C?.medio !== false, 
                            photo: selLoja.imagesB2C?.medio, 
                            emoji: '🥣', 
                            isTeal: false 
                          },
                          { 
                            key: 'grosso', 
                            name: 'Açaí Grosso Especial (1L)', 
                            desc: selLoja.descriptionsB2C?.grosso || 'Açaí super concentrado, máxima densidade, rendimento e cremosidade especial (1 Litro)',
                            price: selLoja.priceB2C?.grosso ?? 35, 
                            isAvail: selLoja.availabilityB2C?.grosso !== false, 
                            photo: selLoja.imagesB2C?.grosso, 
                            emoji: '🥣', 
                            isTeal: false 
                          },
                          { 
                            key: 'branco', 
                            name: 'Açaí Branco Especial (1L)', 
                            desc: selLoja.descriptionsB2C?.branco || 'Açaí raro de polpa clara, sabor suave e único, iguaria da Amazônia (1 Litro)',
                            price: selLoja.priceB2C?.branco ?? 38, 
                            isAvail: selLoja.availabilityB2C?.branco !== false, 
                            photo: selLoja.imagesB2C?.branco, 
                            emoji: '🥥', 
                            isTeal: true 
                          },
                          { 
                            key: 'congelado', 
                            name: 'Açaí Congelado para Viagem (1L)', 
                            desc: selLoja.descriptionsB2C?.congelado || 'Açaí batido puro e congelado em embalagem térmica própria para viagens e transporte (1 Litro)',
                            price: selLoja.priceB2C?.congelado ?? 30, 
                            isAvail: selLoja.availabilityB2C?.congelado !== false, 
                            photo: selLoja.imagesB2C?.congelado, 
                            emoji: '❄️', 
                            isTeal: true,
                            isCongelado: true
                          },
                          ...(selLoja.products || []).map((p: any) => ({
                            key: p.id,
                            name: p.name,
                            desc: p.description || (p as any).desc || 'Produto de alta qualidade preparado com ingredientes selecionados pela loja.',
                            price: p.price,
                            isAvail: p.isAvailable !== false,
                            photo: p.imageUrl,
                            emoji: '📦',
                            isTeal: false,
                            complements: Array.isArray(p.complements) ? p.complements : []
                          }))
                        ].sort((a: any, b: any) => (b.isAvail ? 1 : 0) - (a.isAvail ? 1 : 0));

                        return (
                          <>
                            <h4 className="font-black text-sm sm:text-base text-zinc-900 dark:text-white uppercase tracking-wider mb-3.5 flex items-center gap-2">
                              <UtensilsCrossed className="w-4 h-4 text-purple-600 dark:text-purple-400" /> Cardápio & Produtos
                            </h4>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                              {storeItems.map(item => {
                                const isExpanded = !!expandedProductDesc[item.key];
                                return (
                                  <div key={item.key} className={`p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-col justify-between gap-2.5 ${
                                    item.isAvail 
                                      ? 'bg-white dark:bg-zinc-950 border-zinc-200/90 dark:border-zinc-800 shadow-xs hover:border-purple-400 dark:hover:border-purple-600' 
                                      : 'bg-zinc-100/80 dark:bg-zinc-950/60 border-zinc-200 dark:border-zinc-850 opacity-60'
                                  }`}>
                                    <div className="flex items-start justify-between gap-3 min-w-0">
                                      <div 
                                        onClick={() => setExpandedProductDesc(prev => ({ ...prev, [item.key]: !prev[item.key] }))}
                                        className="flex items-start gap-3 min-w-0 flex-1 cursor-pointer select-none group"
                                        title="Clique sobre o produto para ver detalhes e marcar opções"
                                      >
                                        <ProductThumbnail
                                          photo={item.photo}
                                          name={item.name}
                                          isTeal={item.isTeal}
                                          isCongelado={(item as any).isCongelado}
                                        />
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <h5 className="font-extrabold text-zinc-950 dark:text-white text-sm sm:text-base leading-snug break-words">
                                              {item.name}
                                            </h5>
                                            {!item.isAvail && (
                                              <span className="text-[9px] bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400 font-extrabold px-1.5 py-0.5 rounded uppercase shrink-0">
                                                Esgotado
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                                            <p className="text-sm sm:text-base font-black text-zinc-950 dark:text-white tracking-tight">
                                              {formatMoney(item.price)}
                                            </p>
                                             {(item as any).isCongelado && (
                                               <span className="text-[9px] font-black bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300 px-1.5 py-0.5 rounded border border-cyan-200 dark:border-cyan-800 inline-flex items-center gap-1">
                                                 <Snowflake className="w-2.5 h-2.5" />
                                                 <span>P/ Viagem</span>
                                               </span>
                                             )}
                                             {(item as any).complements?.length > 0 && (
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    setExpandedProductDesc(prev => ({ ...prev, [item.key]: !prev[item.key] }));
                                                  }}
                                                  className="text-[9px] font-black bg-amber-50 hover:bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 px-2 py-0.5 rounded border border-amber-300 dark:border-amber-700 flex items-center gap-1 cursor-pointer transition shadow-2xs"
                                                  title="Marcar complementos"
                                                >
                                                  <SlidersHorizontal className="w-2.5 h-2.5" />
                                                  <span>{isExpanded ? 'Ocultar Opções' : ((item as any).complements?.some((g: any) => /marca/i.test(g.title)) ? `${(item as any).complements.find((g: any) => /marca/i.test(g.title))?.options?.length || ''} Marcas Disponíveis` : 'Marcar Opções')}</span>
                                                  <ChevronDown className={`w-2.5 h-2.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                                                </button>
                                              )}
                                             {item.desc && !(item as any).complements?.length && (
                                               <button
                                                 type="button"
                                                 onClick={(e) => {
                                                   e.stopPropagation();
                                                   setExpandedProductDesc(prev => ({ ...prev, [item.key]: !prev[item.key] }));
                                                 }}
                                                 className="inline-flex items-center gap-0.5 text-[11px] font-bold text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 py-0.5 cursor-pointer select-none"
                                                 title={isExpanded ? "Ocultar detalhes" : "Ver detalhes do produto"}
                                               >
                                                 <span>Detalhes</span>
                                                 <span className="text-[8px] leading-none">{isExpanded ? '▲' : '▼'}</span>
                                               </button>
                                             )}
                                           </div>
                                         </div>
                                       </div>
                                       <div className="shrink-0 flex items-center pt-0.5">
                                         {item.isAvail && !lojaIndisponivel(selLoja) ? (
                                           (item as any).complements?.length > 0 ? (
                                             <button
                                               onClick={() => setExpandedProductDesc(prev => ({ ...prev, [item.key]: !prev[item.key] }))}
                                               className="bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white font-black px-3 py-2 sm:px-3.5 sm:py-2 rounded-xl transition shadow-sm shrink-0 active:scale-95 cursor-pointer flex items-center gap-1.5 text-xs sm:text-sm hover:brightness-110"
                                               title="Escolher marca ou opções"
                                             >
                                               <SlidersHorizontal className="w-3.5 h-3.5" />
                                               <span className="text-xs font-black leading-none">{isExpanded ? 'Fechar ▲' : 'Escolher'}</span>
                                             </button>
                                           ) : (
                                             <button
                                               onClick={() => handleQuickAddWithComplements(selLoja.id, item)}
                                               className={`${item.isTeal ? 'bg-teal-600 hover:bg-teal-700 active:bg-teal-800' : 'bg-purple-600 hover:bg-purple-700 active:bg-purple-800'} text-white font-black px-3 py-2 sm:px-3.5 sm:py-2 rounded-xl transition shadow-sm shrink-0 active:scale-95 cursor-pointer flex items-center gap-1.5 text-xs sm:text-sm hover:brightness-110`}
                                               title="Adicionar ao pedido"
                                             >
                                               <ShoppingCart className="w-3.5 h-3.5" />
                                               <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                             </button>
                                           )
                                         ) : (
                                           <span className="text-[10px] font-bold text-zinc-400 bg-zinc-200 dark:bg-zinc-800 px-2.5 py-1 rounded-lg shrink-0">
                                             {lojaAguardandoConta(selLoja) ? 'Em breve' : lojaIndisponivel(selLoja) ? 'Fechado' : 'Esgotado'}
                                           </span>
                                         )}
                                       </div>
                                     </div>

                                     {isExpanded && (
                                       <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 text-[11px] sm:text-xs text-zinc-600 dark:text-zinc-400 bg-zinc-50/80 dark:bg-zinc-900/60 p-3 rounded-xl animate-in fade-in slide-in-from-top-1 duration-150 space-y-2.5">
                                         {item.desc && <p className="leading-relaxed text-zinc-700 dark:text-zinc-300">{item.desc}</p>}
                                         
                                         {(item as any).complements?.length > 0 && (
                                           <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                                             <div className="flex items-center justify-between">
                                               <span className="font-extrabold text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5 uppercase tracking-wide">
                                                 <SlidersHorizontal className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 inline" /> Complementos Disponíveis (Marque o que deseja):
                                               </span>
                                             </div>

                                             {(item as any).complements.map((grp: any) => {
                                               const itemSelections = inlineComplements[item.key] || {};
                                               const currentSelected = itemSelections[grp.id] || [];
                                                const limit = grp.maxSelections !== undefined ? grp.maxSelections : (grp.required ? 1 : 2);
                                                const isSingleChoice = limit === 1;

                                               return (
                                                 <div key={grp.id} className="space-y-1.5 bg-white dark:bg-zinc-950 p-2.5 rounded-lg border border-zinc-200/90 dark:border-zinc-800/80">
                                                   <div className="flex items-center justify-between text-[11px] font-bold text-zinc-800 dark:text-zinc-200">
                                                     <span>{grp.title}</span>
                                                     {grp.required ? (
                                                       <span className="text-[9px] text-red-600 font-black bg-red-50 dark:bg-red-950/50 px-1.5 py-0.5 rounded border border-red-200 dark:border-red-900/40">
                                                          {limit === 1 ? '* Obrigatório (Escolha 1)' : `* Obrigatório (Até ${limit})`}
                                                       </span>
                                                     ) : (
                                                       <span className="text-[9px] text-zinc-500 font-medium">
                                                          {limit === 0 ? 'Opcional (Livre)' : `Escolha até ${limit}`} ({currentSelected.length}/{limit === 0 ? '∞' : limit})
                                                       </span>
                                                     )}
                                                   </div>

                                                   <div className="flex flex-wrap gap-1.5 pt-1">
                                                     {grp.options?.map((opt: any) => {
                                                       const isChecked = currentSelected.includes(opt.name);
                                                       return (
                                                         <button
                                                           key={opt.id}
                                                           type="button"
                                                           onClick={(e) => {
                                                             e.stopPropagation();
                                                             setInlineComplements(prev => {
                                                               const itemMap = { ...(prev[item.key] || {}) };
                                                               let list = [...(itemMap[grp.id] || [])];
                                                               if (isSingleChoice) {
                                                                 list = isChecked ? [] : [opt.name];
                                                               } else {
                                                                 if (isChecked) {
                                                                   list = list.filter(n => n !== opt.name);
                                                                 } else {
                                                                  const max = limit > 0 ? limit : 99;
                                                                   if (list.length < max) {
                                                                     list.push(opt.name);
                                                                   } else {
                                                                     alert(`Você só pode marcar até ${max} opções em "${grp.title}".`);
                                                                   }
                                                                 }
                                                               }
                                                               itemMap[grp.id] = list;
                                                               return { ...prev, [item.key]: itemMap };
                                                             });
                                                           }}
                                                           className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer active:scale-95 border ${
                                                             isChecked
                                                               ? 'bg-purple-600 text-white border-purple-600 shadow-2xs font-extrabold'
                                                               : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-purple-300 hover:bg-purple-50/50'
                                                           }`}
                                                         >
                                                           {isSingleChoice ? (
                                                                <div className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${isChecked ? 'border-white bg-white' : 'border-zinc-400'}`}>
                                                                  {isChecked && <div className="w-1.5 h-1.5 rounded-full bg-purple-600" />}
                                                                </div>
                                                              ) : (
                                                                isChecked ? <CheckSquare className="w-4 h-4 text-white shrink-0" /> : <Square className="w-4 h-4 text-zinc-400 shrink-0" />
                                                              )}
                                                           <span>{opt.name}</span>
                                                           {opt.price > 0 && <span className="opacity-80 text-[10px] font-normal">(+R$ {opt.price.toFixed(2)})</span>}
                                                         </button>
                                                       );
                                                     })}
                                                   </div>
                                                 </div>
                                               );
                                             })}

                                             {/* Campo de Observação opcional */}
                                             <div className="pt-1">
                                               <input
                                                 type="text"
                                                 placeholder="📝 Observação para a cozinha (ex: sem cebola, vinagrete separado)..."
                                                 value={inlineNotes[item.key] || ''}
                                                 onClick={(e) => e.stopPropagation()}
                                                 onChange={(e) => setInlineNotes(prev => ({ ...prev, [item.key]: e.target.value }))}
                                                 className="w-full text-xs bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-1.5 text-zinc-800 dark:text-white outline-none focus:border-purple-500 font-medium"
                                               />
                                             </div>

                                             {/* Botão de Adicionar direto */}
                                             <div className="pt-1 flex justify-end">
                                               <button
                                                 type="button"
                                                 onClick={(e) => {
                                                   e.stopPropagation();
                                                   handleQuickAddWithComplements(selLoja.id, item);
                                                 }}
                                                 className="w-full sm:w-auto px-4 py-2 bg-purple-600 hover:bg-purple-700 active:scale-95 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-sm transition"
                                               >
                                                 <span className="flex items-center justify-center gap-1.5"><ShoppingCart className="w-3.5 h-3.5" /> Adicionar ao Carrinho com Opções Marcadas</span>
                                               </button>
                                             </div>
                                           </div>
                                         )}
                                       </div>
                                      )}
                                  </div>
                                );
                              })}
                            </div>

                            <div className="pt-4 mt-2 border-t border-zinc-200 dark:border-zinc-800 flex justify-center">
                              <button 
                                onClick={handleClearSelectedStore}
                                className="w-full sm:w-auto text-xs sm:text-sm bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white font-extrabold px-6 py-3 rounded-xl transition border border-zinc-300 dark:border-zinc-700 flex items-center justify-center gap-2 cursor-pointer shadow-xs active:scale-95"
                              >
                                ← Voltar e Ver Outras Lojas / Batedeiras
                              </button>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  );
                })() : (
                  <div className="bg-white dark:bg-zinc-900 rounded-2xl p-8 text-center border border-purple-200 dark:border-purple-900/40 mb-6">
                    <div className="w-10 h-10 border-4 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                    <h4 className="text-base font-extrabold text-zinc-900 dark:text-white">Carregando cardápio da loja...</h4>
                    <p className="text-xs text-zinc-500 mt-1">Buscando produtos e valores atualizados em tempo real.</p>
                  </div>
                )
              ) : (
                  <>
                    <div className="space-y-3 mb-6">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                        <div>
                          <h3 className="font-bold text-lg text-zinc-900 dark:text-white flex items-center gap-2">
                            <Store className="w-4 h-4 text-purple-600 dark:text-purple-400 inline" /> Batedeiras de Açaí
                          </h3>
                          <p className="text-xs text-zinc-500">
                            {batedeirasFiltered.length} {batedeirasFiltered.length === 1 ? 'loja encontrada' : 'lojas encontradas'} {userCityNorm ? `em ${currentUser?.cidade}` : ''}
                          </p>
                        </div>
                        
                        <div className="relative w-full sm:w-72">
                          <input 
                            type="text"
                            value={searchQuery}
                            onChange={e => {
                              setSearchQuery(e.target.value);
                              setVisibleStoreLimit(12);
                            }}
                            placeholder="Buscar loja, bairro ou produto..."
                            className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl py-2 pl-9 pr-8 text-xs font-medium text-zinc-800 dark:text-white outline-none focus:border-purple-500 shadow-sm"
                          />
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400"><Search size={14} /></span>
                          {searchQuery && (
                            <button onClick={() => setSearchQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-400 hover:text-zinc-600 bg-zinc-100 dark:bg-zinc-800 rounded-full w-5 h-5 flex items-center justify-center">✕</button>
                          )}
                        </div>
                      </div>

                      {/* CHIPS DE FILTROS RÁPIDOS (SCROLL HORIZONTAL) */}
                      <div className="flex items-center gap-2 overflow-x-auto pb-1.5 scrollbar-none text-xs">
                        {[
                          { id: 'all', label: `Todas (${countTotal})` },
                          { id: 'open', label: `Abertas Agora (${countOpen})`, iconType: 'open' },
                          { id: 'free_frete', label: `Frete Promocional (${countFreeFrete})`, iconType: 'frete' },
                          { id: 'nearest', label: 'Mais Próximas', iconType: 'nearest' },
                          { id: 'grosso', label: `Açaí Grosso (${countGrosso})`, iconType: 'grosso' },
                          { id: 'branco', label: `Açaí Branco (${countBranco})`, iconType: 'branco' },
                          { id: 'lowest_price', label: 'Menor Preço', iconType: 'price' },
                        ].map(chip => (
                          <button
                            key={chip.id}
                            onClick={() => {
                              setSelectedCategoryChip(chip.id as any);
                              setVisibleStoreLimit(12);
                            }}
                            className={`px-3 py-1.5 rounded-full font-bold whitespace-nowrap transition-all flex items-center gap-1.5 shrink-0 border ${
                              selectedCategoryChip === chip.id
                                ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                                : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                            }`}
                          >
                            {(chip as any).iconType === 'open' && <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />}
                            {(chip as any).iconType === 'frete' && <Zap size={12} className="text-amber-500 shrink-0" />}
                            {(chip as any).iconType === 'nearest' && <Navigation size={12} className="text-purple-500 shrink-0" />}
                            {(chip as any).iconType === 'grosso' && <span className="w-1.5 h-1.5 rounded-full bg-purple-600 shrink-0" />}
                            {(chip as any).iconType === 'branco' && <span className="w-1.5 h-1.5 rounded-full bg-teal-500 shrink-0" />}
                            {(chip as any).iconType === 'price' && <span className="text-xs font-black text-emerald-600 shrink-0">$</span>}
                            <span>{chip.label}</span>
                          </button>
                        ))}

                        {bairrosList.length > 1 && (
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-zinc-400 text-xs font-semibold pl-1">Bairro:</span>
                            <select
                              value={selectedBairro}
                              onChange={(e) => {
                                setSelectedBairro(e.target.value);
                                setVisibleStoreLimit(12);
                              }}
                              aria-label="Filtrar por Bairro"
                              className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-full px-3 py-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-300 outline-none focus:border-purple-500 shadow-xs cursor-pointer"
                            >
                              <option value="all">Todos os Bairros</option>
                              {bairrosList.map(b => (
                                <option key={b} value={b}>{b}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* ========================================================= */}
                    {/* PRATELEIRAS INTELIGENTES (ATIVADAS QUANDO HÁ MAIS DE 2 LOJAS) */}
                    {/* ========================================================= */}
                    {!searchQuery.trim() && selectedCategoryChip === 'all' && selectedBairro === 'all' && batedeirasAll.length > 2 && (
                      <div className="space-y-6 mb-7 animate-in fade-in duration-300">
                        {/* 1. PRATELEIRA: MAIS PRÓXIMAS (GPS) */}
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-base">⚡</span>
                              <h4 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-zinc-900 dark:text-white">
                                Mais Próximas de Você
                              </h4>
                              <span className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-black px-2 py-0.5 rounded-full border border-emerald-500/20">
                                GPS
                              </span>
                            </div>
                            <span className="text-xs text-zinc-400 font-bold">Entrega Expressa</span>
                          </div>

                          <div className="flex gap-3 overflow-x-auto pb-2 pt-0.5 no-scrollbar scrollbar-none">
                            {batedeirasAll
                              .filter((l: any) => !lojaIndisponivel(l))
                              .sort((a: any, b: any) => {
                                const refLat = gpsLocation?.lat ?? (hasConfirmedHomeGps ? currentUser?.lat : undefined);
                                const refLng = gpsLocation?.lng ?? (hasConfirmedHomeGps ? currentUser?.lng : undefined);
                                const aOk = isValidCoord(a.lat, a.lng) && !isDefaultFallbackCoord(a.lat, a.lng);
                                const bOk = isValidCoord(b.lat, b.lng) && !isDefaultFallbackCoord(b.lat, b.lng);
                                const distA = (aOk && refLat !== undefined && refLng !== undefined) ? haversineKm(a.lat, a.lng!, refLat, refLng) : 999;
                                const distB = (bOk && refLat !== undefined && refLng !== undefined) ? haversineKm(b.lat, b.lng!, refLat, refLng) : 999;
                                return distA - distB;
                              })
                              .slice(0, 6)
                              .map((loja: any) => {
                                const { freteCliente, dist, subsidy } = calcFreteCliente(loja.id);
                                const minTime = Math.max(15, Math.min(50, 15 + Math.round(dist * 3.5)));
                                const maxTime = Math.max(25, Math.min(65, 25 + Math.round(dist * 3.5)));
                                const pricePopular = loja.priceB2C?.popular || loja.priceB2C?.medio || 0;

                                return (
                                  <div
                                    key={loja.id}
                                    onClick={() => handleSelectStore(loja.id)}
                                    className="w-40 sm:w-44 shrink-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-purple-500 rounded-2xl p-3 flex flex-col justify-between transition cursor-pointer active:scale-95 shadow-xs hover:shadow-md"
                                  >
                                    <div>
                                      <div className="h-20 rounded-xl bg-purple-50 dark:bg-purple-950/60 border border-purple-100 dark:border-purple-900/40 mb-2 overflow-hidden flex items-center justify-center relative">
                                        {loja.photo ? (
                                          <img src={loja.photo} alt={loja.name} className="w-full h-full object-cover" />
                                        ) : (
                                          <Store className="w-6 h-6 text-purple-700 dark:text-purple-300" />
                                        )}
                                        <span className="absolute top-1 right-1 bg-zinc-900/85 text-white text-[9px] font-black px-1.5 py-0.5 rounded-md shadow-2xs">
                                          {dist.toFixed(1)} km
                                        </span>
                                      </div>
                                      <h5 className="font-extrabold text-xs text-zinc-900 dark:text-white truncate" title={loja.name}>
                                        {loja.name}
                                      </h5>
                                      <div className="flex items-center gap-1 text-[10px] text-zinc-500 mt-0.5">
                                        <span className="text-amber-500 font-bold">★ 4.9</span>
                                        <span>•</span>
                                        <span className="truncate">{loja.bairro || 'Centro'}</span>
                                      </div>
                                    </div>
                                    <div className="mt-2.5 pt-1.5 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                                      <span className="text-[10px] text-zinc-400">{minTime}-{maxTime}m</span>
                                      <span className="text-xs font-black text-zinc-900 dark:text-white">
                                        {formatMoney(pricePopular)}<span className="text-[9px] font-normal text-zinc-400">/L</span>
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        </div>

                        {/* 2. PRATELEIRA: FRETE COM DESCONTO / SUBSIDIADO */}
                        {batedeirasAll.some((l: any) => (l.freteSubsidyPct || 0) > 0) && (
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="text-base">🏷️</span>
                                <h4 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-zinc-900 dark:text-white">
                                  Frete com Desconto
                                </h4>
                                <span className="bg-orange-500/15 text-orange-600 dark:text-orange-400 text-[10px] font-black px-2 py-0.5 rounded-full border border-orange-500/20">
                                  Economia
                                </span>
                              </div>
                              <span className="text-xs text-zinc-400 font-bold">Pago pela Loja</span>
                            </div>

                            <div className="flex gap-3 overflow-x-auto pb-2 pt-0.5 no-scrollbar scrollbar-none">
                              {batedeirasAll
                                .filter((l: any) => !lojaIndisponivel(l) && (l.freteSubsidyPct || 0) > 0)
                                .slice(0, 6)
                                .map((loja: any) => {
                                  const { freteCliente, dist, subsidy } = calcFreteCliente(loja.id);
                                  const pricePopular = loja.priceB2C?.popular || loja.priceB2C?.medio || 0;

                                  return (
                                    <div
                                      key={loja.id}
                                      onClick={() => handleSelectStore(loja.id)}
                                      className="w-44 sm:w-48 shrink-0 bg-white dark:bg-zinc-900 border border-orange-200 dark:border-orange-900/40 hover:border-orange-500 rounded-2xl p-3 flex flex-col justify-between transition cursor-pointer active:scale-95 shadow-xs hover:shadow-md"
                                    >
                                      <div>
                                        <div className="flex items-center justify-between mb-1.5">
                                          <span className="bg-orange-500/15 text-orange-600 dark:text-orange-400 text-[9px] font-black px-2 py-0.5 rounded-md border border-orange-500/20">
                                            {subsidy === 100 ? 'FRETE GRÁTIS' : `FRETE -${subsidy}%`}
                                          </span>
                                          <span className="text-[10px] text-zinc-400 font-bold">{dist.toFixed(1)} km</span>
                                        </div>
                                        <h5 className="font-extrabold text-xs text-zinc-900 dark:text-white truncate" title={loja.name}>
                                          {loja.name}
                                        </h5>
                                        <p className="text-[10px] text-zinc-500">{loja.bairro || 'Centro'} • ★ 4.9</p>
                                      </div>
                                      <div className="mt-2.5 pt-1.5 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                                        <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400">
                                          {freteCliente === 0 ? 'Grátis' : formatMoney(freteCliente)}
                                        </span>
                                        <span className="text-xs font-black text-zinc-900 dark:text-white">
                                          {formatMoney(pricePopular)}/L
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* ========================================================= */}
                    {/* FEED PRINCIPAL: CONTROLES DE VISUALIZAÇÃO E ORDENAÇÃO */}
                    {/* ========================================================= */}
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5 pb-3 border-b border-zinc-200 dark:border-zinc-800 mb-4">
                      <div>
                        <h4 className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-white flex items-center gap-1.5">
                          <span>🏪</span> Todas as Batedeiras
                        </h4>
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          Exibindo {Math.min(batedeiras.length, batedeirasFiltered.length)} de {batedeirasFiltered.length} {batedeirasFiltered.length === 1 ? 'loja' : 'lojas'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-auto">
                        {/* Seletor de Ordenação */}
                        <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800/80 px-2 py-1 rounded-xl border border-zinc-200 dark:border-zinc-700">
                          <ArrowUpDown size={12} className="text-zinc-500" />
                          <select
                            value={sortOrder}
                            onChange={(e) => setSortOrder(e.target.value as any)}
                            aria-label="Ordenar Lojas"
                            className="bg-transparent text-zinc-800 dark:text-zinc-200 text-xs font-bold outline-none cursor-pointer"
                          >
                            <option value="nearest">Mais Próximas</option>
                            <option value="lowest_price">Menor Preço /L</option>
                            <option value="fastest">Mais Rápidas</option>
                          </select>
                        </div>

                        {/* Alternar Modo de Visualização: Lista Compacta vs Grade */}
                        <div className="flex items-center bg-zinc-100 dark:bg-zinc-800/80 p-0.5 rounded-xl border border-zinc-200 dark:border-zinc-700">
                          <button
                            type="button"
                            onClick={() => setStoreViewMode('compact')}
                            className={`p-1.5 rounded-lg text-xs font-bold transition ${
                              storeViewMode === 'compact'
                                ? 'bg-purple-600 text-white shadow-xs'
                                : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                            }`}
                            title="Visualização em Lista Compacta (Rápida)"
                          >
                            <List size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setStoreViewMode('grid')}
                            className={`p-1.5 rounded-lg text-xs font-bold transition ${
                              storeViewMode === 'grid'
                                ? 'bg-purple-600 text-white shadow-xs'
                                : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                            }`}
                            title="Visualização em Grade de Cards"
                          >
                            <LayoutGrid size={14} />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* MENSAGEM QUANDO HÁ POUCAS LOJAS CADASTRADAS */}
                    {batedeirasAll.length <= 2 && (
                      <div className="bg-gradient-to-r from-purple-500/10 via-indigo-500/10 to-transparent border border-purple-500/20 rounded-2xl p-3 sm:p-4 mb-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span className="text-xl">📍</span>
                          <div>
                            <p className="text-xs font-bold text-purple-900 dark:text-purple-300">
                              Batedeira Oficial Cadastrada na sua Região
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              Estamos expandindo e credenciando novos pontos de açaí diariamente na rede.
                            </p>
                          </div>
                        </div>
                        <span className="bg-purple-600 text-white text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-wider shrink-0">
                          Oficial
                        </span>
                      </div>
                    )}

                    {/* CONTAINER DE CARDS: COMPACTO (LISTA) OU GRADE */}
                    <div className={storeViewMode === 'compact' ? "space-y-2.5" : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5"}>
                      {batedeirasFiltered.length === 0 ? (
                        <div className="col-span-full p-8 text-center bg-white dark:bg-zinc-900 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 text-zinc-500 text-sm">
                          <p className="text-3xl mb-2">🔍</p>
                          <p className="font-bold text-zinc-700 dark:text-zinc-300">Nenhuma batedeira encontrada</p>
                          <p className="text-xs text-zinc-500 mt-1">Tente remover os filtros ou buscar por outro termo.</p>
                          {(searchQuery || selectedCategoryChip !== 'all' || selectedBairro !== 'all') && (
                            <button
                              onClick={() => {
                                setSearchQuery('');
                                setSelectedCategoryChip('all');
                                setSelectedBairro('all');
                              }}
                              className="mt-3 px-3.5 py-1.5 bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 rounded-lg text-xs font-bold"
                            >
                              Limpar Filtros
                            </button>
                          )}
                        </div>
                      ) : batedeiras.map((loja: any) => {
                        const { freteCliente, dist, subsidy } = calcFreteCliente(loja.id);
                        const isSelectedLoja = cart.storeId === loja.id && cart.items.length > 0;
                        const isLojaPaused = lojaIndisponivel(loja);
                        const isLojaEmBreve = lojaAguardandoConta(loja);
                        const minTime = Math.max(15, Math.min(50, 15 + Math.round(dist * 3.5)));
                        const maxTime = Math.max(25, Math.min(65, 25 + Math.round(dist * 3.5)));
                        const pricePopular = loja.priceB2C?.popular || loja.priceB2C?.medio || 0;

                        if (storeViewMode === 'compact') {
                          return (
                            <div
                              key={loja.id}
                              onClick={() => {
                                if (!isLojaPaused) handleSelectStore(loja.id);
                                else alert(isLojaEmBreve ? MSG_LOJA_EM_BREVE(loja.name) : `⛔ A batedeira "${loja.name}" está FECHADA no momento.`);
                              }}
                              className={`group bg-white dark:bg-zinc-900 border rounded-2xl p-3.5 transition-all duration-150 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs hover:shadow-md cursor-pointer relative overflow-hidden ${
                                isSelectedLoja
                                  ? 'border-purple-500 ring-2 ring-purple-500/30'
                                  : isLojaPaused
                                  ? 'border-zinc-200 dark:border-zinc-800 opacity-60 bg-zinc-50 dark:bg-zinc-950'
                                  : 'border-zinc-200 dark:border-zinc-800 hover:border-purple-400 dark:hover:border-purple-600'
                              }`}
                            >
                              {isSelectedLoja && (
                                <div className="absolute top-0 right-0 bg-purple-600 text-white text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-bl-lg shadow-2xs">
                                  No Carrinho ({cartTotalQuantity})
                                </div>
                              )}

                              {/* Lado Esquerdo: Foto/Logo + Dados */}
                              <div className="flex items-center gap-3 min-w-0 w-full sm:w-auto">
                                <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-purple-50 dark:bg-purple-950/60 border border-purple-100 dark:border-purple-900/40 shrink-0 overflow-hidden flex items-center justify-center relative shadow-2xs group-hover:scale-105 transition">
                                  {loja.photo ? (
                                    <img src={loja.photo} alt={loja.name} className="w-full h-full object-cover" />
                                  ) : (
                                    <Store className="w-6 h-6 text-purple-700 dark:text-purple-300" />
                                  )}
                                  <span className={`absolute bottom-0 inset-x-0 h-1.5 ${isLojaPaused ? 'bg-red-500' : 'bg-emerald-500'}`} />
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h4 className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-white truncate" title={loja.name}>
                                      {loja.name}
                                    </h4>
                                    {currentUser && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const latOrig = loja?.lat || 0;
                                          const lngOrig = loja?.lng || 0;
                                          const latDest = currentUser?.lat || (latOrig ? latOrig + 0.0045 : -1.455);
                                          const lngDest = currentUser?.lng || (lngOrig ? lngOrig + 0.0045 : -48.490);
                                          setMapModal({
                                            open: true,
                                            origem: { lat: latOrig, lng: lngOrig, name: loja.name || 'Retirada' },
                                            destino: { lat: latDest, lng: lngDest, name: currentUser.name || 'Entrega' },
                                            motorista: null
                                          });
                                        }}
                                        className="text-[10px] font-black text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800 px-2 py-0.5 rounded-full shrink-0 flex items-center gap-1 hover:bg-purple-100 cursor-pointer"
                                        title="Ver no mapa"
                                      >
                                        <MapPin size={10} /> {dist.toFixed(1)} km
                                      </button>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-2 text-xs text-zinc-500 mt-1 flex-wrap">
                                    <span className="text-amber-500 font-bold flex items-center gap-0.5">
                                      <Star size={11} className="fill-amber-400 text-amber-400" /> 4.9
                                    </span>
                                    <span>•</span>
                                    <span className="truncate">{loja.bairro || 'Centro'}</span>
                                    <span>•</span>
                                    <span>{minTime}-{maxTime} min</span>
                                  </div>

                                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                    {isLojaPaused ? (
                                      <span className="text-[10px] font-extrabold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/40 px-2 py-0.5 rounded-md">
                                        {isLojaEmBreve ? '• Em breve' : '• Fechada'}
                                      </span>
                                    ) : (
                                      <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/40 px-2 py-0.5 rounded-md">
                                        • Aberta
                                      </span>
                                    )}
                                    {subsidy > 0 && (
                                      <span className="text-[10px] font-extrabold text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-900/40 px-2 py-0.5 rounded-md">
                                        ⚡ Frete -{subsidy}%
                                      </span>
                                    )}
                                    {loja.availabilityB2C?.grosso !== false && (
                                      <span className="text-[9px] font-bold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 px-1.5 py-0.5 rounded">
                                        Grosso
                                      </span>
                                    )}
                                    {loja.availabilityB2C?.branco !== false && (
                                      <span className="text-[9px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 px-1.5 py-0.5 rounded">
                                        Branco
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Lado Direito: Preço & Ação */}
                              <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-zinc-100 dark:border-zinc-800 shrink-0 gap-2">
                                <div className="text-left sm:text-right">
                                  <span className="text-[10px] text-zinc-400 block font-medium">A partir de</span>
                                  <span className="text-base sm:text-lg font-black text-zinc-950 dark:text-white tracking-tight">
                                    {formatMoney(pricePopular)}
                                    <span className="text-xs font-normal text-zinc-400">/L</span>
                                  </span>
                                  <span className="text-[11px] text-zinc-500 block">
                                    Entrega: {freteCliente === 0 ? <strong className="text-emerald-600 dark:text-emerald-400">Grátis</strong> : formatMoney(freteCliente)}
                                  </span>
                                </div>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (isLojaPaused) alert(isLojaEmBreve ? MSG_LOJA_EM_BREVE(loja.name) : `⛔ A batedeira "${loja.name}" está FECHADA no momento.`);
                                    else handleSelectStore(loja.id);
                                  }}
                                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95 ${
                                    isLojaPaused
                                      ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 cursor-not-allowed'
                                      : 'bg-purple-600 hover:bg-purple-700 text-white'
                                  }`}
                                >
                                  <ShoppingCart size={13} />
                                  <span>{isLojaEmBreve ? 'Em breve' : isLojaPaused ? 'Fechada' : 'Ver Cardápio'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        }

                        // Modo Grade Padrão
                        return (
                          <div 
                            key={loja.id} 
                            className={`group bg-white dark:bg-zinc-900 p-4 sm:p-5 rounded-2xl shadow-xs border transition-all duration-200 flex flex-col justify-between gap-3 relative overflow-hidden ${
                              isSelectedLoja 
                                ? 'border-purple-500 ring-2 ring-purple-500/30' 
                                : isLojaPaused
                                ? 'border-red-300 dark:border-red-900/60 bg-red-50/20 dark:bg-zinc-950/90 opacity-80'
                                : 'border-zinc-200/90 dark:border-zinc-800/90 hover:border-purple-400 dark:hover:border-purple-600 hover:shadow-lg'
                            }`}
                          >
                              {isSelectedLoja && (
                                <div className="absolute top-0 right-0 bg-purple-600 text-white text-[9px] font-extrabold uppercase px-2.5 py-0.5 rounded-bl-lg shadow-xs">
                                  No Carrinho ({cartTotalQuantity})
                                </div>
                              )}

                              {isLojaPaused && (
                                <div className="absolute top-0 left-0 right-0 bg-red-600 text-white text-[10px] font-black tracking-wider uppercase py-0.5 text-center shadow-xs">
                                  {isLojaEmBreve ? '• Em Breve — Ainda Não Recebe Pedidos' : '• Fechada no Momento'}
                                </div>
                              )}

                              <div className={isLojaPaused ? 'pt-3' : ''}>
                                {/* TOPO DO CARD: ÍCONE, NOME COMPLETO E DISTÂNCIA */}
                                <div className="flex items-start justify-between gap-2.5 mb-2.5">
                                  <div className="flex items-start gap-2.5 min-w-0">
                                    <div className="w-11 h-11 rounded-2xl bg-purple-50 dark:bg-purple-950/70 shrink-0 border border-purple-100 dark:border-purple-900/40 flex items-center justify-center shadow-xs group-hover:scale-105 transition overflow-hidden">
     {loja.photo ? (
       <img src={loja.photo} alt={loja.name} className="w-full h-full object-cover" />
     ) : (
       <Store className="w-5 h-5 text-purple-700 dark:text-purple-300" />
     )}
   </div>
                                    <div className="min-w-0">
                                      <h4 className="font-extrabold text-zinc-900 dark:text-white text-sm sm:text-base leading-snug truncate" title={loja.name}>
                                        {loja.name}
                                      </h4>
                                      <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 mt-0.5">
                                        <span className="truncate inline-flex items-center gap-1"><MapPin size={11} className="text-zinc-400 shrink-0" /> {loja.bairro || 'Centro'}</span>
                                        <span className="text-amber-500 font-bold shrink-0">★ 4.9</span>
                                      </div>
                                    </div>
                                  </div>

                                  {currentUser && (
                                    <button 
                                      onClick={() => {
                                        const latOrig = loja?.lat || 0;
                                        const lngOrig = loja?.lng || 0;
                                        const latDest = currentUser?.lat || (latOrig ? latOrig + 0.0045 : -1.455);
                                        const lngDest = currentUser?.lng || (lngOrig ? lngOrig + 0.0045 : -48.490);
                                        setMapModal({
                                          open: true,
                                          origem: { lat: latOrig, lng: lngOrig, name: loja.name || 'Retirada' },
                                          destino: { lat: latDest, lng: lngDest, name: currentUser.name || 'Entrega' },
                                          motorista: null
                                        });
                                      }} 
                                      className="text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 px-2 py-1 rounded-xl shrink-0 transition flex items-center gap-1 border border-blue-200/80 dark:border-blue-800/80 shadow-xs"
                                      title="Ver rota no mapa"
                                    >
                                      • {dist.toFixed(1)} km
                                    </button>
                                  )}
                                </div>

                                {/* BADGES DE STATUS & TEMPO */}
                                <div className="flex items-center gap-1.5 flex-wrap mb-2.5">
                                  {isLojaPaused ? (
                                    <span className="text-[10px] font-black text-red-700 dark:text-red-300 bg-red-100 dark:bg-red-950/80 border border-red-300 dark:border-red-800 px-2 py-0.5 rounded-md">{isLojaEmBreve ? '• Em breve' : '• Fechada'}</span>
                                  ) : (
                                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/40 px-2 py-0.5 rounded-md">• Aberta</span>
                                  )}
                                  {subsidy > 0 && (
                                    <span className="text-[10px] font-extrabold text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-900/40 px-2 py-0.5 rounded-md">✦ Frete -{subsidy}%</span>
                                  )}
                                  <span className="text-[10px] font-medium text-zinc-600 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-md">{minTime}-{maxTime} min</span>
                                </div>
                                
                                 <div className="bg-zinc-100/90 dark:bg-zinc-950 p-3 rounded-xl flex flex-col gap-1.5 mb-2.5 border border-zinc-200/80 dark:border-zinc-800 shadow-2xs">
                                     <div className="flex justify-between items-baseline">
                                       <span className="text-zinc-600 dark:text-zinc-300 font-bold text-xs sm:text-sm">A partir de:</span>
                                       <span className="font-black text-zinc-950 dark:text-white text-base sm:text-lg tracking-tight">
                                         {formatMoney(loja.priceB2C?.popular || loja.priceB2C?.medio || 0)} <span className="text-xs text-zinc-500 dark:text-zinc-400 font-semibold">/L</span>
                                       </span>
                                     </div>
                                     <div className="flex justify-between items-center text-xs pt-1 border-t border-zinc-200/60 dark:border-zinc-800/80">
                                       <span className="text-zinc-500 dark:text-zinc-400">Entrega estimada:</span>
                                       <span className="font-extrabold text-zinc-900 dark:text-zinc-100 text-xs sm:text-sm">{formatMoney(freteCliente)}</span>
                                     </div>
                                 </div>

                                {/* TAGS DE TIPOS DE AÇAÍ DISPONÍVEIS */}
                                <div className="flex items-center gap-1 flex-wrap">
                                  {loja.availabilityB2C?.popular !== false && (
                                    <span className="text-[9px] bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 border border-purple-200/60 dark:border-purple-800/40 px-1.5 py-0.5 rounded font-bold">Popular</span>
                                  )}
                                  {loja.availabilityB2C?.medio !== false && (
                                    <span className="text-[9px] bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 border border-purple-200/60 dark:border-purple-800/40 px-1.5 py-0.5 rounded font-bold">Médio</span>
                                  )}
                                  {loja.availabilityB2C?.grosso !== false && (
                                    <span className="text-[9px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/40 px-1.5 py-0.5 rounded font-bold">Grosso</span>
                                  )}
                                  {loja.availabilityB2C?.branco !== false && (
                                    <span className="text-[9px] bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300 border border-teal-200/60 dark:border-teal-800/40 px-1.5 py-0.5 rounded font-bold">Branco</span>
                                  )}
                                </div>
                              </div>
                              
                               {isLojaPaused ? (
                                 <button 
                                   onClick={() => alert(isLojaEmBreve ? MSG_LOJA_EM_BREVE(loja.name) : `⛔ A batedeira "${loja.name}" está FECHADA no momento e não está aceitando pedidos. Por favor, escolha outra loja aberta.`)}
                                   className="w-full mt-1 bg-red-100 hover:bg-red-200 dark:bg-red-950/60 dark:hover:bg-red-900/60 text-red-700 dark:text-red-300 font-extrabold py-2.5 px-3 rounded-xl border border-red-300 dark:border-red-800 transition flex justify-center items-center gap-1.5 text-xs cursor-pointer shadow-2xs active:scale-95"
                                 >
                                   {isLojaEmBreve ? 'Em Breve (Ainda Não Recebe Pedidos)' : 'Loja Fechada (Indisponível)'}
                                 </button>
                               ) : (
                                 <button 
                                   onClick={() => handleSelectStore(loja.id)} 
                                   className="w-full mt-1 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-extrabold py-2.5 px-3 rounded-xl shadow-sm transition-all duration-150 active:scale-98 flex justify-center items-center gap-1.5 text-xs cursor-pointer"
                                 >
                                     <ShoppingCart size={14} /> Ver Cardápio & Pedir
                                 </button>
                               )}
                          </div>
                        );
                      })}
                    </div>

                    {/* BOTÃO CARREGAR MAIS (PAGINAÇÃO EM LOTES) */}
                    {batedeirasFiltered.length > visibleStoreLimit && (
                      <div className="flex flex-col items-center justify-center pt-4 pb-2 gap-2">
                        <p className="text-xs text-zinc-500">
                          Exibindo <strong>{batedeiras.length}</strong> de <strong>{batedeirasFiltered.length}</strong> batedeiras
                        </p>
                        <button
                          onClick={() => setVisibleStoreLimit(prev => prev + 12)}
                          className="px-6 py-2.5 bg-white dark:bg-zinc-900 border border-purple-300 dark:border-purple-700 text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/40 rounded-xl text-xs font-extrabold transition shadow-sm active:scale-95 cursor-pointer"
                        >
                          Carregar Mais Batedeiras (+12)
                        </button>
                      </div>
                    )}
                  </>
                )}
            </div>

        {/* PEDIDOS ATIVOS EM ANDAMENTO NA TELA PRINCIPAL */}
        {currentUser && clientActiveOrders.length > 0 && (
          <div id="pedidos-em-andamento" className="mt-8 scroll-mt-20">
              <div className="flex items-center justify-between mb-4 border-b border-zinc-200 dark:border-zinc-800 pb-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-extrabold text-lg text-zinc-900 dark:text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-purple-600 dark:text-purple-400 inline" /> Pedidos em Andamento ({clientActiveOrders.length})
                  </h3>
                  <span className="text-xs bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-extrabold px-2.5 py-0.5 rounded-full border border-emerald-300 dark:border-emerald-800 animate-pulse">
                    Ao Vivo
                  </span>
                </div>
                {clientHistoryOrders.length > 0 && (
                  <button
                    onClick={() => setOrderHistoryModalOpen(true)}
                    className="px-3.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border border-zinc-200 dark:border-zinc-700 shadow-2xs cursor-pointer"
                  >
                    • Ver Histórico ({clientHistoryOrders.length})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {clientActiveOrders.map((o: any) => {
                  const isCanceled = o.status === 'cancelado';
                  
                  return (
                    <div 
                      key={o.id} 
                      className="bg-white dark:bg-zinc-900 p-4 sm:p-5 rounded-2xl shadow-xs border border-purple-400 dark:border-purple-700 ring-1 ring-purple-400/20 transition-all flex flex-col justify-between gap-3"
                    >
                        <div>
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-extrabold text-zinc-900 dark:text-white text-sm">{o.title} <span className="text-[11px] text-zinc-400 font-normal">(#{getOrderShortCode(o.id, o.orderNumber)})</span></p>
                              <div>
                                {o.status === 'aguardando_pagamento' && <span className="bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase animate-pulse">• Pix Pendente</span>}
                                {o.status === 'pendente' && <span className="bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-300 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase">Aguardando Loja</span>}
                                {o.status === 'preparo' && <span className="bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase">Em Preparo</span>}
                                {o.status === 'pronto' && <span className="bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase">Aguardando Entregador</span>}
                                {o.status === 'em_rota' && <span className="bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase">• Moto em Rota</span>}
                                {o.status === 'aguardando_cliente' && <span className="bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase font-black">• Chegou!</span>}
                              </div>
                            </div>

                             <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-1 font-bold">
                               Motorista: {(() => {
                                 const mUser = o.motoristaId ? store.users[o.motoristaId] : null;
                                 const dName = o.motoristaNome || mUser?.name;
                                 return dName || 'Aguardando Atribuição';
                               })()}
                             </p>
                            {o.deliveryAddress && (
                              <p className="text-xs text-purple-700 dark:text-purple-300 font-bold mt-0.5 truncate">• {o.deliveryAddress}</p>
                            )}
                            {o.deliveryReference && (
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 italic">Ref: {o.deliveryReference}</p>
                            )}
                            <p className="text-xs text-zinc-500 mt-1">Total: <strong className="text-zinc-800 dark:text-zinc-200">{formatMoney(o.valor + o.taxas.entregaCliente)}</strong> (Frete: {formatMoney(o.taxas.entregaCliente)})</p>
                            
                            {/* TIMELINE DE HORÁRIOS DO PEDIDO */}
                            <OrderTimelineBadges order={o} className="flex flex-wrap gap-1.5 mt-2.5 mb-1" />
                            
                            {o.deliveryPin && (
                               <div className="mt-3 bg-zinc-900 dark:bg-zinc-950 text-white p-2.5 rounded-xl flex items-center justify-between shadow-xs border border-zinc-700">
                                   <div>
                                       <p className="text-[9px] font-bold uppercase text-zinc-400">PIN de Entrega</p>
                                       <p className="text-[11px] text-zinc-300 leading-tight">Informe ao entregador</p>
                                   </div>
                                   <div className="text-xl font-black tracking-widest text-emerald-400">{o.deliveryPin}</div>
                               </div>
                            )}

                            <div className="flex flex-wrap gap-2 mt-3">
                              <button 
                                onClick={() => {
                                  const resolved = resolveOrderMapModalData(o, store.users, currentUser, {
                                    isRadar: false,
                                    includeCurrentDriver: false,
                                    defaultVehicle: 'Moto',
                                  });
                                  setMapModal({ open: true, ...resolved });
                                }} 
                                className="text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 border border-blue-200 dark:border-blue-800 cursor-pointer"
                              >
                                Ver Rota ({(o.distancia || 0).toFixed(1)} km)
                              </button>
                              {!['entregue', 'arquivado', 'cancelado'].includes(o.status) && (
                                <button
                                  type="button"
                                  disabled={updatingOrderGpsId === o.id}
                                  onClick={() => handleUpdateOrderGps(o.id)}
                                  className="text-[11px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-900/40 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 border border-teal-200 dark:border-teal-800 transition cursor-pointer disabled:opacity-50"
                                  title="Atualiza o ponto de entrega apenas deste pedido para sua posição GPS atual"
                                >
                                  {updatingOrderGpsId === o.id ? '⏳ Atualizando...' : '📍 Atualizar meu ponto'}
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  const motoristaUser = o.motoristaId ? store.users[o.motoristaId] : null;
                                  const lojaUser = o.origemId ? store.users[o.origemId] : null;
                                  const targetOther = motoristaUser || lojaUser;
                                  setChatModalData({
                                    open: true,
                                    orderId: o.id,
                                    otherName: targetOther?.name || o.lojaNome || 'Atendimento',
                                    otherPhone: (targetOther as any)?.phone || targetOther?.telefone || '',
                                    otherRole: motoristaUser ? 'Motoboy' : 'Batedeira'
                                  });
                                }}
                                className="text-[11px] font-bold text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-900/40 hover:bg-purple-200 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 transition shadow-2xs cursor-pointer"
                              >
                                Chat & Voz
                              </button>
                              <button
                                onClick={() => setReceiptModalOrder(o)}
                                className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 border border-emerald-200 dark:border-emerald-800 transition cursor-pointer shadow-2xs"
                                title="Ver Comprovante Oficial Asaas"
                              >
                                Comprovante Asaas
                              </button>
                              {o.status === 'entregue' && (
                                <button
                                  onClick={() => setRatingModalData({ open: true, order: o })}
                                  className="text-[11px] font-extrabold text-amber-800 dark:text-amber-200 bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/50 dark:hover:bg-amber-900/70 border border-amber-300 dark:border-amber-700 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 transition shadow-2xs cursor-pointer active:scale-95 animate-pulse"
                                  title="Avaliar motoboy de 0 a 5 estrelas"
                                >
                                  <Star size={13} className="text-amber-500 fill-amber-500" />
                                  <span>{o.driverRating !== undefined && o.driverRating !== null ? `Avaliado (${o.driverRating}★)` : 'Avaliar Motoboy'}</span>
                                </button>
                              )}
                            </div>
                        </div>
                        
                        <div className="flex items-center justify-end w-full border-t border-zinc-100 dark:border-zinc-800 pt-2.5 gap-2">
                            {o.status === 'aguardando_pagamento' && (
                              <button 
                                onClick={async () => {
                                  try {
                                    const { getAuthHeaders } = await import('@/lib/supabase');
                                    const res = await fetch(`/api/asaas/status?orderId=${o.id}`, { headers: await getAuthHeaders() });
                                    if (res.ok) {
                                      const data = await res.json();
                                      if (data.isPaid) {
                                        store.acaoPedido(o.id, 'confirmar_pagamento');
                                        alert("✅ Pagamento confirmado no Asaas! Seu pedido foi enviado para a loja.");
                                      } else {
                                        alert("Pagamento ainda em processamento no Asaas. Aguarde alguns instantes.");
                                      }
                                    }
                                  } catch(err) {
                                    alert("Erro ao verificar pagamento no Asaas.");
                                  }
                                }}
                                className="text-xs bg-amber-500 hover:bg-amber-600 text-white font-bold px-3 py-1.5 rounded-lg transition shadow-xs cursor-pointer"
                              >
                                Checar Pix no Asaas
                              </button>
                            )}
  
                            <RefundInfo order={o} viewer="cliente" />

                            {/* Cliente só cancela até a loja iniciar o preparo (regra do /api/asaas/refund) */}
                            {(o.status === 'pendente' || o.status === 'aguardando_pagamento') && (
                              <button 
                                onClick={() => {
                                  const reason = prompt("Informe o motivo do cancelamento para estorno Pix Asaas:", "Desistência");
                                  if (reason !== null && reason.trim() !== "") {
                                    // O resultado (cancelado + estorno, ou erro) é mostrado pelo acaoPedido
                                    store.acaoPedido(o.id, 'cancelar_cliente', undefined, reason.trim());
                                  }
                                }} 
                                className="text-xs bg-red-100 hover:bg-red-200 text-red-700 font-bold px-3 py-1.5 rounded-lg transition cursor-pointer"
                              >
                                Cancelar Pedido
                              </button>
                            )}
                        </div>
                    </div>
                  );
                })}
              </div>
          </div>
        )}

        {/* BANNER DE HISTÓRICO DE PEDIDOS (QUANDO NÃO HÁ PEDIDOS ATIVOS) */}
        {currentUser && clientActiveOrders.length === 0 && clientHistoryOrders.length > 0 && (
          <div className="mt-8 bg-gradient-to-r from-purple-900/15 via-zinc-900/30 to-purple-950/15 p-4 sm:p-5 rounded-2xl border border-purple-500/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 flex items-center justify-center text-xl shrink-0">
                📜
              </div>
              <div>
                <h4 className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-white">
                  Histórico de Pedidos
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Nenhum pedido em andamento no momento. Você possui {clientHistoryOrders.length} pedido(s) anteriores no seu histórico.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
              {clientHistoryOrders[0] && (
                <button
                  onClick={() => setReceiptModalOrder(clientHistoryOrders[0])}
                  className="px-3.5 py-2 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border border-zinc-200 dark:border-zinc-700 shadow-2xs cursor-pointer"
                  title="Ver comprovante do último pedido"
                >
                  📄 Último Comprovante
                </button>
              )}
              {clientHistoryOrders[0] && (clientHistoryOrders[0].status === 'entregue' || clientHistoryOrders[0].status === 'arquivado') && (clientHistoryOrders[0].driverRating === undefined || clientHistoryOrders[0].driverRating === null) && (
                <button
                  onClick={() => setRatingModalData({ open: true, order: clientHistoryOrders[0] })}
                  className="px-3.5 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer animate-pulse"
                  title="Avaliar a entrega do motoboy de 0 a 5 estrelas"
                >
                  <Star size={14} className="fill-white" />
                  <span>Avaliar Motoboy (0 a 5★)</span>
                </button>
              )}
              <button
                onClick={() => setOrderHistoryModalOpen(true)}
                className="px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-extrabold transition shadow-sm cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
              >
                <span>Ver Histórico Completo</span>
                <span>➔</span>
              </button>
            </div>
          </div>
        )}

      </main>

      <footer className="mt-12 py-8 border-t border-zinc-200 dark:border-zinc-800 text-center flex flex-col items-center justify-center">
        <AppSolutionsBrandCard />
      </footer>

      {/* Product Select Modal */}
      {productSelectModal.open && (
        <div className="fixed inset-0 bg-black/70 z-[150] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-t-3xl sm:rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in slide-in-from-bottom-full sm:zoom-in-95">
              <div className="bg-purple-900 text-white p-4 sm:p-5 flex justify-between items-center">
                  <h3 className="font-bold text-lg flex items-center gap-2"><ShoppingCart className="w-5 h-5 text-purple-200" /> Adicionar ao Carrinho</h3>
                  <button onClick={() => setProductSelectModal({ ...productSelectModal, open: false })} className="text-white hover:text-red-300 font-bold text-2xl leading-none">&times;</button>
              </div>
              
              <div className="p-6">
                  <p className="text-xs text-zinc-500 font-bold uppercase mb-1">Loja selecionada</p>
                  <h4 className="font-bold text-zinc-800 dark:text-white text-xl mb-4">{store.users?.[productSelectModal.lojaId]?.name}</h4>
                  
                  <label className="block text-sm font-bold text-zinc-700 dark:text-zinc-300 mb-2">Escolha seu Produto:</label>
                  {(() => {
                      const loja = store.users?.[productSelectModal.lojaId];
                      const isSupplier = loja?.role === 'fornecedor';
                      const pricePopular = loja?.priceB2C?.popular ?? 20;
                      const priceMedio = loja?.priceB2C?.medio ?? 26;
                      const priceGrosso = loja?.priceB2C?.grosso ?? 35;
                      const priceBranco = loja?.priceB2C?.branco ?? 38;
                      const priceLata = loja?.priceB2B ?? 140;
                      const isPopAvail = loja?.availabilityB2C?.popular !== false;
                      const isMedAvail = loja?.availabilityB2C?.medio !== false;
                      const isGroAvail = loja?.availabilityB2C?.grosso !== false;
                      const isBraAvail = loja?.availabilityB2C?.branco !== false;
                      const isLataAvail = loja?.availabilityB2B?.lata !== false;

                      if (isSupplier) {
                        const fornSelectItems = [
                          { key: 'lata', label: `Lata de Açaí Fruto - ${formatMoney(priceLata)}`, isAvail: isLataAvail },
                          ...(loja?.products || []).map((p: any) => ({
                            key: p.id,
                            label: `${p.name} - ${formatMoney(p.price)}`,
                            isAvail: p.isAvailable !== false
                          }))
                        ].sort((a: any, b: any) => (b.isAvail ? 1 : 0) - (a.isAvail ? 1 : 0));

                        return (
                          <select 
                            value={productSelectModal.tipo} 
                            onChange={e => setProductSelectModal({ ...productSelectModal, tipo: e.target.value })}
                            className="w-full border-2 border-purple-100 dark:border-zinc-700 rounded-xl p-3 bg-purple-50 dark:bg-zinc-800 text-purple-900 dark:text-purple-300 font-bold outline-none focus:border-purple-500 transition mb-4 cursor-pointer"
                          >
                            {fornSelectItems.map((item: any) => (
                              <option key={item.key} value={item.key} disabled={!item.isAvail}>
                                {item.label} {!item.isAvail ? '(Esgotado)' : ''}
                              </option>
                            ))}
                          </select>
                        );
                      }

                      const priceCongelado = (loja?.priceB2C as any)?.congelado ?? 30;
                      const isCongAvail = (loja?.availabilityB2C as any)?.congelado !== false;

                      const storeSelectItems = [
                        { key: 'popular', label: `Açaí Popular (1L) - ${formatMoney(pricePopular)}`, isAvail: isPopAvail },
                        { key: 'medio', label: `Açaí Médio (1L) - ${formatMoney(priceMedio)}`, isAvail: isMedAvail },
                        { key: 'grosso', label: `Açaí Grosso Especial (1L) - ${formatMoney(priceGrosso)}`, isAvail: isGroAvail },
                        { key: 'branco', label: `Açaí Branco Especial (1L) - ${formatMoney(priceBranco)}`, isAvail: isBraAvail },
                        { key: 'congelado', label: `Açaí Congelado p/ Viagem (1L) - ${formatMoney(priceCongelado)}`, isAvail: isCongAvail },
                        ...(loja?.products || []).map((p: any) => ({
                          key: p.id,
                          label: `${p.name} - ${formatMoney(p.price)}`,
                          isAvail: p.isAvailable !== false,
                          complements: p.complements || []
                        }))
                      ].sort((a: any, b: any) => (b.isAvail ? 1 : 0) - (a.isAvail ? 1 : 0));

                      return (
                        <select 
                          value={productSelectModal.tipo} 
                          onChange={e => setProductSelectModal({ ...productSelectModal, tipo: e.target.value })}
                          className="w-full border-2 border-purple-100 dark:border-zinc-700 rounded-xl p-3 bg-purple-50 dark:bg-zinc-800 text-purple-900 dark:text-purple-300 font-bold outline-none focus:border-purple-500 transition mb-4 cursor-pointer"
                        >
                          {storeSelectItems.map((item: any) => (
                            <option key={item.key} value={item.key} disabled={!item.isAvail}>
                              {item.label} {!item.isAvail ? '(Esgotado)' : ''}
                            </option>
                          ))}
                        </select>
                      );
                  })()}

                  {/* RENDERIZADOR DE COMPLEMENTOS / OPÇÕES SE O PRODUTO TIVER */}
                  {(() => {
                    const loja = store.users?.[productSelectModal.lojaId];
                    const selectedProd = loja?.products?.find((p: any) => p.id === productSelectModal.tipo);
                    if (!selectedProd || !selectedProd.complements || selectedProd.complements.length === 0) {
                      return null;
                    }

                    return (
                      <div className="space-y-3.5 mb-5 p-3.5 bg-zinc-50 dark:bg-zinc-950 rounded-2xl border border-zinc-200 dark:border-zinc-800">
                        <div className="border-b border-zinc-200/80 dark:border-zinc-800 pb-2">
                          <h5 className="font-extrabold text-xs uppercase tracking-wider text-purple-700 dark:text-purple-300 flex items-center gap-1.5">
                            <Utensils className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 inline" /> Personalize seu Prato
                          </h5>
                          <p className="text-[11px] text-zinc-500">Escolha as opções de preparo e acompanhamentos abaixo.</p>
                        </div>

                        {selectedProd.complements.map((group: any) => {
                          const currentSelected = productSelectModal.selectedComplements?.[group.id] || [];
                          const isSingleChoice = group.required || group.maxSelections === 1;

                          return (
                            <div key={group.id} className="space-y-1.5">
                              <div className="flex items-center justify-between text-xs font-bold text-zinc-800 dark:text-zinc-200">
                                <span>{group.title}</span>
                                {group.required ? (
                                  <span className="text-[10px] text-red-500 font-extrabold bg-red-50 dark:bg-red-950/40 px-1.5 py-0.2 rounded border border-red-200 dark:border-red-900/40">
                                    * Obrigatório
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-zinc-400 font-medium">
                                    {group.maxSelections ? `Escolha até ${group.maxSelections}` : 'Opcional'}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap gap-1.5">
                                {group.options.map((opt: any) => {
                                  const isChecked = currentSelected.includes(opt.name);
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => {
                                        setProductSelectModal(prev => {
                                          const prevComps = { ...(prev.selectedComplements || {}) };
                                          let updatedList = [...(prevComps[group.id] || [])];

                                          if (isSingleChoice) {
                                            updatedList = [opt.name];
                                          } else {
                                            if (isChecked) {
                                              updatedList = updatedList.filter(n => n !== opt.name);
                                            } else {
                                              const max = group.maxSelections || 99;
                                              if (updatedList.length < max) {
                                                updatedList.push(opt.name);
                                              } else {
                                                alert(`Você só pode escolher até ${max} opções em "${group.title}".`);
                                              }
                                            }
                                          }

                                          prevComps[group.id] = updatedList;
                                          return { ...prev, selectedComplements: prevComps };
                                        });
                                      }}
                                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer active:scale-95 border ${
                                        isChecked
                                          ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                                          : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-purple-300'
                                      }`}
                                    >
                                      <span>{isChecked ? '✓' : '○'}</span>
                                      <span>{opt.name}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}

                        {/* Campo de Observação opcional */}
                        <div className="pt-2 border-t border-zinc-200/60 dark:border-zinc-800">
                          <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                            Alguma observação para o preparo? (Opcional)
                          </label>
                          <input
                            type="text"
                            value={productSelectModal.notes || ''}
                            onChange={(e) => setProductSelectModal(prev => ({ ...prev, notes: e.target.value }))}
                            placeholder="Ex: sem cebola, vinagrete à parte..."
                            className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-1.5 text-xs outline-none focus:border-purple-500 font-medium"
                          />
                        </div>
                      </div>
                    );
                  })()}

                  <label className="block text-sm font-bold text-zinc-700 dark:text-zinc-300 mb-2">Quantidade:</label>
                  <div className="flex items-center gap-4 mb-6">
                      <button onClick={() => setProductSelectModal(prev => ({...prev, quantity: Math.max(1, prev.quantity - 1)}))} className="bg-zinc-200 dark:bg-zinc-800 w-10 h-10 rounded-full font-bold text-lg">-</button>
                      <span className="font-bold text-xl">{productSelectModal.quantity}</span>
                      <button onClick={() => setProductSelectModal(prev => ({...prev, quantity: prev.quantity + 1}))} className="bg-zinc-200 dark:bg-zinc-800 w-10 h-10 rounded-full font-bold text-lg">+</button>
                  </div>
                  
                  <div className="space-y-3 mb-6 text-sm text-zinc-600 dark:text-zinc-400">
                      <div className="flex justify-between pt-2 text-lg">
                          <span className="font-bold text-zinc-800 dark:text-white">Subtotal do Item:</span>
                          <span className="font-bold text-purple-600 dark:text-purple-400">{formatMoney(getCartPrice(productSelectModal.lojaId, productSelectModal.tipo) * productSelectModal.quantity)}</span>
                      </div>
                  </div>
                  
                  <div className="flex gap-3">
                      <button onClick={() => setProductSelectModal({ ...productSelectModal, open: false })} className="flex-1 px-4 py-3 bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold rounded-xl active:scale-95 transition">Cancelar</button>
                      <button onClick={handleAddToCart} className="flex-1 px-4 py-3 bg-purple-600 text-white font-bold rounded-xl shadow-lg hover:bg-purple-700 active:scale-95 transition">Adicionar ao Carrinho</button>
                  </div>
              </div>
          </div>
        </div>
      )}

      {/* Cart Checkout Modal */}
      {checkoutModalOpen && cart.storeId && (
        <div className="fixed inset-0 bg-black/70 z-[150] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-t-3xl sm:rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in slide-in-from-bottom-full sm:zoom-in-95 flex flex-col max-h-[90vh]">
              <div className="bg-purple-900 text-white p-4 sm:p-5 flex justify-between items-center shrink-0">
                  <h3 className="font-bold text-lg flex items-center gap-2"><ShoppingCart className="w-5 h-5 text-purple-200" /> Seu Pedido</h3>
                  <button onClick={() => setCheckoutModalOpen(false)} className="text-white hover:text-red-300 font-bold text-2xl leading-none">&times;</button>
              </div>
              
              <div className="p-6 overflow-y-auto flex-1">
                  <p className="text-xs text-zinc-500 font-bold uppercase mb-1">Loja selecionada</p>
                  <h4 className="font-bold text-zinc-800 dark:text-white text-xl mb-4">{store.users?.[cart.storeId]?.name}</h4>
                  
                  <div className="space-y-4 mb-6">
                      {cart.items.map((item: any) => (
                          <div key={item.id} className="flex justify-between items-center border-b border-zinc-100 dark:border-zinc-800 pb-3">
                              <div className="flex-1">
                                   <p className="font-bold text-zinc-800 dark:text-white">{item.name}</p>
                                   {item.selectedComplements && item.selectedComplements.length > 0 && (
                                     <p className="text-[11px] text-purple-700 dark:text-purple-300 font-bold mt-0.5">
                                       • {item.selectedComplements.join(' • ')}
                                     </p>
                                   )}
                                   {item.notes && (
                                     <p className="text-[10px] text-zinc-500 italic mt-0.5">
                                       Obs: {item.notes}
                                     </p>
                                   )}
                                   <p className="text-xs text-zinc-500 mt-0.5">{formatMoney(item.price)} un</p>
                               </div>
                              <div className="flex items-center gap-3">
                                  <div className="flex items-center gap-2 bg-zinc-100 dark:bg-zinc-800 rounded-lg px-2 py-1">
                                      <button onClick={() => updateCartQuantity(item.id, item.quantity - 1)} className="w-6 h-6 rounded-full font-bold bg-white dark:bg-zinc-700 flex items-center justify-center shadow-sm">-</button>
                                      <span className="font-bold text-sm w-4 text-center">{item.quantity}</span>
                                      <button onClick={() => updateCartQuantity(item.id, item.quantity + 1)} className="w-6 h-6 rounded-full font-bold bg-white dark:bg-zinc-700 flex items-center justify-center shadow-sm">+</button>
                                  </div>
                                  <button onClick={() => removeFromCart(item.id)} className="text-red-500 hover:text-red-600 font-bold text-xl ml-2">&times;</button>
                              </div>
                          </div>
                      ))}
                  </div>
                  
                  {!currentUser ? (
                    <div className="bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-xl p-3.5 mb-5 space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="text-lg">✨</span>
                        <div>
                          <p className="text-xs font-bold text-purple-900 dark:text-purple-200">Finalizar Cadastro & Entrega</p>
                          <p className="text-[10px] text-purple-700 dark:text-purple-400">Preencha seus dados para receber o açaí e criar sua conta AçaíFood</p>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-zinc-600 dark:text-zinc-400 uppercase mb-1">Seu Nome Completo *</label>
                        <input
                          type="text"
                          placeholder="Ex: Maria dos Santos"
                          value={guestName}
                          onChange={e => setGuestName(e.target.value)}
                          className="w-full text-xs p-2.5 rounded-lg border border-purple-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 outline-none focus:border-purple-500 font-medium text-zinc-800 dark:text-white"
                          required
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-600 dark:text-zinc-400 uppercase mb-1">WhatsApp / Celular *</label>
                          <input
                            type="tel"
                            placeholder="(91) 99999-9999"
                            value={guestPhone}
                            onChange={e => setGuestPhone(e.target.value)}
                            className="w-full text-xs p-2.5 rounded-lg border border-purple-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 outline-none focus:border-purple-500 font-medium text-zinc-800 dark:text-white"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-600 dark:text-zinc-400 uppercase mb-1">CPF (opcional para Pix)</label>
                          <input
                            type="text"
                            placeholder="000.000.000-00"
                            inputMode="numeric"
                            maxLength={18}
                            value={guestCpf}
                            onChange={e => setGuestCpf(formatCpfCnpj(e.target.value))}
                            className="w-full text-xs p-2.5 rounded-lg border border-purple-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 outline-none focus:border-purple-500 font-medium text-zinc-800 dark:text-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-600 dark:text-zinc-400 uppercase mb-1">E-mail de Acesso *</label>
                          <input
                            type="email"
                            placeholder="seuemail@exemplo.com"
                            value={guestEmail}
                            onChange={e => setGuestEmail(e.target.value)}
                            className="w-full text-xs p-2.5 rounded-lg border border-purple-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 outline-none focus:border-purple-500 font-medium text-zinc-800 dark:text-white"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-600 dark:text-zinc-400 uppercase mb-1">Crie uma Senha *</label>
                          <input
                            type="password"
                            placeholder="Mínimo 6 dígitos"
                            value={guestPassword}
                            onChange={e => setGuestPassword(e.target.value)}
                            className="w-full text-xs p-2.5 rounded-lg border border-purple-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 outline-none focus:border-purple-500 font-medium text-zinc-800 dark:text-white"
                            required
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-zinc-600 dark:text-zinc-400 uppercase mb-1">Endereço de Entrega (Rua, Bairro e Número) *</label>
                        <input
                          type="text"
                          placeholder="Ex: Tv. Quintino Bocaiúva, 1200 - Nazaré"
                          value={customAddress}
                          onChange={e => setCustomAddress(e.target.value)}
                          className="w-full text-xs p-2.5 rounded-lg border border-purple-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 outline-none focus:border-purple-500 font-medium text-zinc-800 dark:text-white"
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-zinc-600 dark:text-zinc-400 uppercase mb-1">Ponto de Referência</label>
                        <input
                          type="text"
                          placeholder="Ex: Próximo à praça, Bloco B Apto 204"
                          value={customReference}
                          onChange={e => setCustomReference(e.target.value)}
                          className="w-full text-xs p-2.5 rounded-lg border border-purple-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 outline-none focus:border-purple-500 font-medium text-zinc-800 dark:text-white"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-xl p-3 mb-5">
                        <label className="block text-xs font-bold uppercase text-purple-900 dark:text-purple-300 mb-2">• Onde deseja receber seu pedido?</label>
                        
                        <div className="space-y-2">
                            <label className="flex items-start gap-2 cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-800 p-2.5 rounded-lg border border-purple-100 dark:border-zinc-700">
                                <input 
                                    type="radio" 
                                    name="addressMode" 
                                    checked={addressMode === 'profile'} 
                                    onChange={() => setAddressMode('profile')}
                                    className="accent-purple-600 mt-0.5"
                                />
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <span>🏠 Meu Endereço de Casa ({currentUser?.bairro || 'Perfil'})</span>
                                        <button
                                            type="button"
                                            disabled={isSavingHomeGps}
                                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleSaveHomeGps(); }}
                                            className="text-[10px] bg-zinc-100 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold px-2 py-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-600 disabled:opacity-50"
                                            title="Salva sua posição atual como o GPS fixo do seu endereço residencial"
                                        >
                                            {isSavingHomeGps ? 'Salvando...' : hasConfirmedHomeGps ? 'Atualizar GPS de casa' : 'Confirmar GPS de casa'}
                                        </button>
                                    </div>
                                    <p className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mt-0.5">
                                        {hasConfirmedHomeGps
                                          ? '✅ GPS de casa salvo no perfil'
                                          : '⚠️ Usando apenas o endereço escrito (confirme quando estiver em casa)'}
                                    </p>
                                </div>
                            </label>

                            <label className="flex items-start gap-2 cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-800 p-2.5 rounded-lg border border-purple-100 dark:border-zinc-700">
                                <input 
                                    type="radio" 
                                    name="addressMode" 
                                    checked={addressMode === 'gps'} 
                                    onChange={() => {
                                        setAddressMode('gps');
                                        if (!gpsLocation) handleGetGpsLocation();
                                    }}
                                    className="accent-purple-600 mt-0.5"
                                />
                                <div className="flex-1 min-w-0">
                                    <div className="flex justify-between items-center gap-2">
                                        <span>📍 Onde Estou Agora (Casa de amigo / Trabalho / Rua)</span>
                                        {isLocating ? (
                                            <span className="text-[10px] text-purple-600 animate-pulse shrink-0">Obtendo GPS...</span>
                                        ) : (
                                            <button 
                                                type="button"
                                                onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleGetGpsLocation(); }}
                                                className="text-[10px] bg-purple-100 dark:bg-purple-900/60 text-purple-700 dark:text-purple-200 font-bold px-2 py-0.5 rounded hover:bg-purple-200 shrink-0"
                                            >
                                                {gpsLocation ? 'Atualizar GPS' : 'Obter GPS'}
                                            </button>
                                        )}
                                    </div>
                                    <p className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mt-0.5">
                                        Válido apenas para este pedido — não altera seu endereço de casa.
                                    </p>
                                </div>
                            </label>
                            {addressMode === 'gps' && gpsLocation && (
                                <div className="ml-2 p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 space-y-1">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                            ✅ Posição capturada: {gpsLocation.lat.toFixed(5)}, {gpsLocation.lng.toFixed(5)}
                                            {gpsLocation.accuracy ? ` (±${gpsLocation.accuracy}m)` : ''}
                                        </span>
                                        <a
                                            href={`https://www.google.com/maps/search/?api=1&query=${gpsLocation.lat.toFixed(6)},${gpsLocation.lng.toFixed(6)}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-[10px] font-extrabold text-blue-600 dark:text-blue-400 underline"
                                        >
                                            🗺️ Conferir no Google Maps
                                        </a>
                                    </div>
                                    {gpsLocation.accuracy && gpsLocation.accuracy > 80 && (
                                        <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                            ⚠️ Sinal GPS com baixa precisão (±{gpsLocation.accuracy}m). Se o pino estiver fora do lugar, chegue perto de uma janela ou área aberta e toque em &quot;Atualizar GPS&quot;.
                                        </p>
                                    )}
                                </div>
                            )}

                            <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-800 p-2.5 rounded-lg border border-purple-100 dark:border-zinc-700">
                                <input 
                                    type="radio" 
                                    name="addressMode" 
                                    checked={addressMode === 'custom'} 
                                    onChange={() => setAddressMode('custom')}
                                    className="accent-purple-600"
                                />
                                <span>✍️ Outro Endereço (para outra pessoa / entrega digitada)</span>
                            </label>

                            {addressMode === 'custom' && (
                                <div className="mt-2 space-y-2 ml-1">
                                    <input 
                                        type="text" 
                                        placeholder="Digite a Rua, Bairro e Número..." 
                                        value={customAddress}
                                        onChange={e => setCustomAddress(e.target.value)}
                                        className="w-full text-xs p-2 rounded-lg border border-purple-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 outline-none focus:border-purple-500 font-medium"
                                    />
                                </div>
                            )}

                            <div className="mt-2 pt-2 border-t border-purple-100 dark:border-purple-900/50">
                                {addressMode === 'gps' && (
                                    <label className="block text-[10px] font-extrabold text-purple-800 dark:text-purple-300 mb-1">
                                        Ponto de referência / Número / Nome do local * (obrigatório para GPS)
                                    </label>
                                )}
                                <input 
                                    type="text" 
                                    placeholder={addressMode === 'gps' ? "Ex: Casa do João, nº 42, portão branco (obrigatório)" : "Ponto de referência (ex: Em frente à farmácia, portão branco)"} 
                                    value={customReference}
                                    onChange={e => setCustomReference(e.target.value)}
                                    className={`w-full text-xs p-2 rounded-lg border bg-white dark:bg-zinc-800 outline-none focus:border-purple-500 font-medium ${addressMode === 'gps' && !customReference.trim() ? 'border-amber-400 dark:border-amber-500' : 'border-purple-200 dark:border-zinc-700'}`}
                                />
                            </div>
                        </div>
                    </div>
                  )}

                  <div className="space-y-3 mb-6 text-sm text-zinc-600 dark:text-zinc-400">
                      <div className="flex justify-between border-b border-zinc-100 dark:border-zinc-800 pb-2">
                          <span>Subtotal ({cartTotalQuantity} itens):</span>
                          <span className="font-bold text-zinc-800 dark:text-white">{formatMoney(cartItemsTotal)}</span>
                      </div>
                      <div className="flex justify-between border-b border-zinc-100 dark:border-zinc-800 pb-2">
                          <span>Frete ({rates.courier_payment_mode === 'FIXED' ? 'Valor Fixo' : rates.courier_payment_mode === 'MIN_KM' ? 'Mínima + km' : 'Estimativa por KM'}):</span>
                          <span className="font-bold text-zinc-800 dark:text-white">{formatMoney(cartFrete)}</span>
                      </div>
                      <div className="flex justify-between pt-2 text-lg">
                          <span className="font-bold text-zinc-800 dark:text-white">Total a Pagar:</span>
                          <span className="font-bold text-purple-600 dark:text-purple-400">{formatMoney(finalCartTotal)}</span>
                      </div>
                  </div>
                  
                  <div className="flex gap-3 mt-4">
                      <button onClick={() => setCheckoutModalOpen(false)} className="flex-1 px-4 py-3 bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold rounded-xl active:scale-95 transition">Continuar Comprando</button>
                      <button 
                        onClick={handleConfirmOrder} 
                        disabled={isRegisteringGuest}
                        className="flex-1 px-4 py-3 bg-purple-600 text-white font-bold rounded-xl shadow-lg hover:bg-purple-700 active:scale-95 transition flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        {isRegisteringGuest ? (
                          <span>⏳ Criando conta & Gerando Pix...</span>
                        ) : !currentUser ? (
                          <><span>✨</span> Criar Conta & Pagar Pix</>
                        ) : (
                          <><ShoppingCart className="w-4 h-4" /> Pagar via Pix</>
                        )}
                      </button>
                  </div>
              </div>
          </div>
        </div>
      )}

      <MapModal 
        isOpen={mapModal.open} 
        onClose={() => setMapModal(prev => ({ ...prev, open: false }))} 
        orderId={mapModal.orderId}
        origem={mapModal.origem} 
        destino={mapModal.destino} 
        motorista={mapModal.motorista}
        origemUserId={mapModal.origemUserId}
        destinoUserId={mapModal.destinoUserId}
        motoristaUserId={mapModal.motoristaUserId}
        orderDistanceKm={mapModal.orderDistanceKm}
      />

      <PixModal 
        data={pixModalData} 
        onClose={() => setPixModalData({ open: false })} 
        onPaymentConfirmed={async () => {
          if (currentUser?.id) {
            await store.fetchOrders(currentUser.id, true);
          }
        }}
      />

      <OrderReceiptModal
        open={!!receiptModalOrder}
        order={receiptModalOrder}
        onClose={() => setReceiptModalOrder(null)}
      />

      {/* Modal para Solicitação de CPF no Checkout */}
      {cpfModalOpen && (
        <div className="fixed inset-0 bg-black/75 z-[210] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-zinc-200 dark:border-zinc-800 animate-in zoom-in-95">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-lg font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                Confirmar CPF / CNPJ
              </h3>
              <button onClick={() => setCpfModalOpen(false)} className="text-zinc-400 hover:text-zinc-600 text-xl font-bold">&times;</button>
            </div>
            
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mb-4">
              Para emitir o Pix registrado no Banco Central (via Asaas), informe seu CPF ou CNPJ:
            </p>

            <form onSubmit={handleSaveCpfAndContinue} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 uppercase">CPF ou CNPJ</label>
                <input 
                  type="text" 
                  required 
                  inputMode="numeric"
                  maxLength={18}
                  value={formatCpfCnpj(cpfInputValue)} 
                  onChange={e => setCpfInputValue(formatCpfCnpj(e.target.value))} 
                  placeholder="000.000.000-00" 
                  className="w-full p-3 bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl outline-none focus:ring-2 focus:ring-purple-500 dark:text-white font-mono text-sm" 
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setCpfModalOpen(false)} className="px-4 py-2 bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 rounded-xl font-bold text-xs">Cancelar</button>
                <button type="submit" className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold text-xs shadow-md transition">Confirmar e Pagar Pix</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CARRINHO UNIFICADO (Mobile & Desktop perfeitamente calibrados sem duplicação) */}
      {!checkoutModalOpen && cart.items.length > 0 && cart.storeId && (
        <>
          {/* Versão Mobile: flutua logo acima da Bottom Navigation Bar (bottom-[62px]) */}
          <div className="fixed bottom-[62px] left-3 right-3 z-30 md:hidden animate-in slide-in-from-bottom-5">
            <button
              onClick={() => setCheckoutModalOpen(true)}
              className="w-full bg-gradient-to-r from-purple-700 via-purple-600 to-indigo-600 text-white p-3 rounded-2xl shadow-xl border border-purple-500/40 flex items-center justify-between backdrop-blur-md active:scale-98 transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center font-bold text-sm relative shrink-0">
                  <ShoppingCart className="w-4 h-4 text-white" />
                  <span className="absolute -top-1 -right-1 bg-white text-purple-700 text-[9px] w-4 h-4 rounded-full flex items-center justify-center font-black shadow-xs">
                    {cartTotalQuantity}
                  </span>
                </div>
                <div className="text-left min-w-0">
                  <p className="text-[10px] text-purple-200 font-bold uppercase tracking-wider truncate">
                    {store.users?.[cart.storeId]?.name || 'Ver Carrinho'}
                  </p>
                  <p className="font-black text-sm text-white">
                    {formatMoney(finalCartTotal)}
                  </p>
                </div>
              </div>
              <span className="bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold text-xs px-3.5 py-1.5 rounded-xl shadow-md shrink-0 flex items-center gap-1">
                Ver Sacola →
              </span>
            </button>
          </div>

          {/* Versão Desktop: intacta, posicionada no padrão clássico para computador */}
          <div className="hidden md:block fixed bottom-6 left-0 right-0 px-6 max-w-3xl mx-auto z-40 animate-in slide-in-from-bottom-10">
            <button 
              onClick={() => setCheckoutModalOpen(true)}
              className="w-full bg-purple-600 hover:bg-purple-700 text-white shadow-2xl rounded-2xl p-4 flex justify-between items-center transition active:scale-95 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="bg-purple-800/50 w-10 h-10 rounded-full flex items-center justify-center font-bold text-lg relative">
                  🛒
                  <span className="absolute -top-1 -right-1 bg-white text-purple-600 text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-black">{cartTotalQuantity}</span>
                </div>
                <div className="text-left">
                  <p className="text-xs text-purple-200 font-medium">Ver Carrinho</p>
                  <p className="font-bold text-sm truncate max-w-[250px]">{store.users?.[cart.storeId]?.name}</p>
                </div>
              </div>
              <div className="font-black text-xl">
                {formatMoney(finalCartTotal)}
              </div>
            </button>
          </div>
        </>
      )}

      {/* BOTTOM NAVIGATION BAR (Exclusiva para dispositivos mobile) */}
      <nav 
        aria-label="Navegação Principal Mobile" 
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800 px-3 py-1.5 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]"
      >
        <div className="max-w-md mx-auto grid grid-cols-4 items-center">
          {/* Início */}
          <button
            onClick={() => {
              if (selectedStoreId) {
                handleClearSelectedStore();
              }
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex flex-col items-center justify-center py-1 text-purple-600 dark:text-purple-400 active:scale-95 transition cursor-pointer"
          >
            <Home size={20} />
            <span className="text-[10px] font-bold mt-0.5">Início</span>
          </button>

          {/* Buscar */}
          <button
            onClick={() => {
              if (selectedStoreId) {
                handleClearSelectedStore();
              }
              setTimeout(() => {
                const searchInput = document.querySelector<HTMLInputElement>('input[placeholder*="Buscar"]');
                if (searchInput) {
                  searchInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  searchInput.focus();
                }
              }, 100);
            }}
            className="flex flex-col items-center justify-center py-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white active:scale-95 transition cursor-pointer"
          >
            <Search size={20} />
            <span className="text-[10px] font-bold mt-0.5">Buscar</span>
          </button>

          {/* Meus Pedidos */}
          <button
            onClick={() => {
              if (!currentUser) {
                window.location.href = loginUrl;
              } else {
                setOrderHistoryModalOpen(true);
              }
            }}
            className="flex flex-col items-center justify-center py-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white active:scale-95 transition cursor-pointer relative"
          >
            <div className="relative">
              <ClipboardList size={20} />
              {clientHistoryOrders.length > 0 && (
                <span className="absolute -top-1 -right-2 bg-purple-600 text-white text-[9px] w-4 h-4 rounded-full flex items-center justify-center font-black animate-pulse">
                  {clientHistoryOrders.length}
                </span>
              )}
            </div>
            <span className="text-[10px] font-bold mt-0.5">Pedidos</span>
          </button>

          {/* Minha Conta / Menu */}
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center py-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white active:scale-95 transition cursor-pointer"
          >
            <User size={20} />
            <span className="text-[10px] font-bold mt-0.5">Conta</span>
          </button>
        </div>
      </nav>

      {currentUser && (
        <OrderChatModal
          isOpen={chatModalData.open}
          onClose={() => setChatModalData({ open: false, orderId: "" })}
          orderId={chatModalData.orderId}
          currentUserId={currentUser.id}
          currentUserName={currentUser.name}
          currentUserRole="cliente"
          otherParticipantName={chatModalData.otherName}
          otherParticipantPhone={chatModalData.otherPhone}
          otherParticipantRole={chatModalData.otherRole}
          initialMode={chatModalData.initialMode || 'chat'}
        />
      )}

      {/* MODAL DE HISTÓRICO DE PEDIDOS DO CLIENTE */}
      {orderHistoryModalOpen && (
        <div className="fixed inset-0 bg-black/80 z-[220] flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in slide-in-from-bottom-full sm:zoom-in-95 flex flex-col max-h-[90vh] border border-zinc-200 dark:border-zinc-800">
            {/* Header do Modal */}
            <div className="bg-gradient-to-r from-purple-900 via-zinc-900 to-purple-950 text-white p-4 sm:p-5 flex justify-between items-center shrink-0 border-b border-purple-500/30">
              <div className="flex items-center gap-2.5">
                <span className="text-xl">📜</span>
                <div>
                  <h3 className="font-extrabold text-base sm:text-lg text-white leading-tight">Histórico de Pedidos</h3>
                  <p className="text-xs text-purple-200/80">Todos os seus pedidos concluídos e anteriores</p>
                </div>
              </div>
              <button 
                onClick={() => setOrderHistoryModalOpen(false)} 
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center font-bold text-xl transition cursor-pointer"
                title="Fechar histórico"
              >
                &times;
              </button>
            </div>

            {/* Barra de Busca e Filtros */}
            <div className="p-3 sm:p-4 bg-zinc-50 dark:bg-zinc-950/60 border-b border-zinc-200 dark:border-zinc-800 space-y-2.5 shrink-0">
              <div className="relative">
                <input 
                  type="text"
                  value={historySearchQuery}
                  onChange={(e) => setHistorySearchQuery(e.target.value)}
                  placeholder="Buscar por loja, código (#) ou endereço..."
                  className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition"
                />
                {historySearchQuery && (
                  <button
                    onClick={() => setHistorySearchQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-xs font-bold"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* Filtros rápidos */}
              <div className="flex items-center gap-2 overflow-x-auto text-xs pb-0.5">
                <button
                  onClick={() => setHistoryFilter('all')}
                  className={`px-3 py-1 rounded-lg font-bold transition whitespace-nowrap cursor-pointer ${
                    historyFilter === 'all'
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-300'
                  }`}
                >
                  Todos ({clientHistoryOrders.length})
                </button>
                <button
                  onClick={() => setHistoryFilter('delivered')}
                  className={`px-3 py-1 rounded-lg font-bold transition whitespace-nowrap cursor-pointer ${
                    historyFilter === 'delivered'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-300'
                  }`}
                >
                  Entregues ({clientHistoryOrders.filter((o: any) => o.status === 'entregue' || o.status === 'arquivado').length})
                </button>
                <button
                  onClick={() => setHistoryFilter('canceled')}
                  className={`px-3 py-1 rounded-lg font-bold transition whitespace-nowrap cursor-pointer ${
                    historyFilter === 'canceled'
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-300'
                  }`}
                >
                  Cancelados ({clientHistoryOrders.filter((o: any) => o.status === 'cancelado').length})
                </button>
              </div>
            </div>

            {/* Lista de Pedidos com Scroll */}
            <div className="p-3 sm:p-5 overflow-y-auto flex-1 space-y-3.5 divide-y divide-zinc-100 dark:divide-zinc-800/60">
              {(() => {
                const filtered = clientHistoryOrders.filter((o: any) => {
                  if (historyFilter === 'delivered' && o.status !== 'entregue' && o.status !== 'arquivado') return false;
                  if (historyFilter === 'canceled' && o.status !== 'cancelado') return false;
                  if (!historySearchQuery.trim()) return true;
                  const q = historySearchQuery.toLowerCase();
                  const titleMatch = (o.title || '').toLowerCase().includes(q);
                  const idMatch = matchesOrderCodeQuery(o.id, q, o.orderNumber);
                  const storeMatch = (o.lojaNome || '').toLowerCase().includes(q);
                  const addressMatch = (o.deliveryAddress || '').toLowerCase().includes(q);
                  return titleMatch || idMatch || storeMatch || addressMatch;
                });

                if (filtered.length === 0) {
                  return (
                    <div className="py-12 text-center text-zinc-500">
                      <p className="text-3xl mb-2">📜</p>
                      <p className="font-bold text-zinc-700 dark:text-zinc-300 text-sm">Nenhum pedido encontrado</p>
                      <p className="text-xs text-zinc-400 mt-0.5">Nenhum registro corresponde aos filtros selecionados.</p>
                    </div>
                  );
                }

                return filtered.map((o: any) => {
                  const isCanceled = o.status === 'cancelado';
                  const isDelivered = o.status === 'entregue' || o.status === 'arquivado';
                  const dateStr = o.createdAt ? new Date(o.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Data não registrada';

                  return (
                    <div key={o.id} className="pt-3.5 first:pt-0">
                      <div className="bg-zinc-50 dark:bg-zinc-950/70 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800/80 shadow-2xs space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-extrabold text-zinc-900 dark:text-white text-sm">
                              {o.title} <span className="text-[11px] text-zinc-400 font-normal">(#{getOrderShortCode(o.id, o.orderNumber)})</span>
                            </p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                              {dateStr} • Loja: <strong>{o.lojaNome || store.users[o.origemId]?.name || 'Batedeira'}</strong>
                            </p>
                          </div>
                          <div>
                            {isDelivered && <span className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase">• Entregue</span>}
                            {isCanceled && <span className="bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300 px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase">• Cancelado</span>}
                          </div>
                        </div>

                        {o.deliveryAddress && (
                          <p className="text-xs text-purple-700 dark:text-purple-300 font-medium">📍 {o.deliveryAddress}</p>
                        )}

                        <div className="flex items-center justify-between text-xs pt-1 border-t border-zinc-200/60 dark:border-zinc-800/80">
                          <span className="text-zinc-500">
                            Total Pago: <strong className="text-zinc-900 dark:text-zinc-100">{formatMoney(o.valor + (o.taxas?.entregaCliente || 0))}</strong> (Frete: {formatMoney(o.taxas?.entregaCliente || 0)})
                          </span>
                        </div>

                        <RefundInfo order={o} viewer="cliente" />

                        {/* TIMELINE DE HORÁRIOS DO PEDIDO */}
                        <OrderTimelineBadges order={o} className="flex flex-wrap gap-1.5 mt-1.5 mb-1" />

                        {/* Ações do Pedido Histórico */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button 
                              onClick={() => {
                                const resolved = resolveOrderMapModalData(o, store.users, currentUser, {
                                  isRadar: false,
                                  includeCurrentDriver: false,
                                  defaultVehicle: 'Moto',
                                });
                                setMapModal({ open: true, ...resolved });
                              }} 
                              className="text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 border border-blue-200 dark:border-blue-800 cursor-pointer hover:bg-blue-100"
                            >
                              Rota
                            </button>

                            <button
                              onClick={() => {
                                const motoristaUser = o.motoristaId ? store.users[o.motoristaId] : null;
                                const lojaUser = o.origemId ? store.users[o.origemId] : null;
                                const targetOther = motoristaUser || lojaUser;
                                setChatModalData({
                                  open: true,
                                  orderId: o.id,
                                  otherName: targetOther?.name || o.lojaNome || 'Atendimento',
                                  otherPhone: (targetOther as any)?.phone || targetOther?.telefone || '',
                                  otherRole: motoristaUser ? 'Motoboy' : 'Batedeira',
                                  initialMode: 'report'
                                });
                              }}
                              className="text-[11px] font-bold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 transition shadow-2xs cursor-pointer"
                            >
                              Reportar Problema
                            </button>

                            <button
                              onClick={() => setReceiptModalOrder(o)}
                              className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 border border-emerald-200 dark:border-emerald-800 transition cursor-pointer shadow-2xs"
                              title="Visualizar Comprovante Asaas"
                            >
                              📄 Comprovante Asaas
                            </button>
                            {(o.status === 'entregue' || o.status === 'arquivado') && Boolean(o.motoristaId) && !(o as any).selfDelivery && !isCityFeatureEnabled(o.cidadeOrigem || currentUser?.cidade, store.cities, 'ratings_enabled') && (
                              o.driverRating !== undefined && o.driverRating !== null ? (
                                <div className="flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 px-2.5 py-1.5 rounded-lg text-xs">
                                  <span className="flex text-amber-500 font-black">
                                    {'★'.repeat(Math.max(0, Math.min(5, Number(o.driverRating))))}{'☆'.repeat(Math.max(0, 5 - Math.max(0, Math.min(5, Number(o.driverRating)))))}
                                  </span>
                                  <span className="font-bold text-amber-900 dark:text-amber-200 text-[11px]">
                                    {o.driverRating}/5
                                  </span>
                                  <button
                                    onClick={() => setRatingModalData({ open: true, order: o })}
                                    className="text-[10px] text-amber-700 dark:text-amber-300 underline font-bold ml-1 cursor-pointer hover:text-amber-900"
                                    title="Editar avaliação do motoboy"
                                  >
                                    Alterar
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => setRatingModalData({ open: true, order: o })}
                                  className="text-[11px] font-extrabold text-amber-800 dark:text-amber-200 bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/50 dark:hover:bg-amber-900/70 border border-amber-300 dark:border-amber-700 px-3 py-1.5 rounded-lg inline-flex items-center gap-1 transition shadow-2xs active:scale-95 cursor-pointer animate-pulse"
                                  title="Avaliar o motoboy de 0 a 5 estrelas"
                                >
                                  <Star size={13} className="text-amber-500 fill-amber-500" />
                                  <span>Avaliar Motoboy (0 a 5★)</span>
                                </button>
                              )
                            )}
                          </div>

                          {isCanceled && (
                            <button 
                              onClick={() => { 
                                if (confirm('Deseja remover permanentemente este pedido cancelado do seu histórico?')) {
                                  store.acaoPedido(o.id, 'deletar_pedido');
                                }
                              }} 
                              className="text-[11px] bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                            >
                              Ocultar
                            </button>
                          )}
                        </div>
                        {currentUser?.id && isCityFeatureEnabled(o.cidadeOrigem || currentUser.cidade, store.cities, 'ratings_enabled') && (
                          <OrderRatingCard
                            order={o}
                            viewerId={currentUser.id}
                            viewerRole="cliente"
                            ratingsEnabled={true}
                          />
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>

            {/* Footer do Modal */}
            <div className="p-3.5 bg-zinc-100 dark:bg-zinc-950 border-t border-zinc-200 dark:border-zinc-800 flex justify-end shrink-0">
              <button
                onClick={() => setOrderHistoryModalOpen(false)}
                className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl text-xs transition shadow-sm cursor-pointer"
              >
                Fechar Histórico
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Avaliação do Motoboy */}
      <RateDriverModal
        isOpen={ratingModalData.open}
        onClose={() => setRatingModalData({ open: false, order: null })}
        order={ratingModalData.order}
        driverName={ratingModalData.order?.motoristaNome || (ratingModalData.order?.motoristaId ? store.users[ratingModalData.order.motoristaId]?.name : undefined)}
        driverPhoto={ratingModalData.order?.motoristaId ? store.users[ratingModalData.order.motoristaId]?.photo : undefined}
        onRate={async (orderId, rating, comment) => {
          await store.rateDriver(orderId, rating, comment);
          showToast(`⭐ Avaliação de ${rating} estrela(s) registrada com sucesso!`);
        }}
      />

      {/* BOTÃO FLUTUANTE DE ATENDIMENTO / SUPORTE GERAL */}
      <SupportChatButton currentUser={currentUser} />

      <footer className="text-center py-6 px-4 text-xs border-t border-zinc-200 dark:border-zinc-800 mt-12 mb-8 space-y-1.5">
        <p className="font-semibold text-purple-700 dark:text-purple-300">AçaíFood © 2026 • Uma tecnologia AppSolutions76 por Eletromecânica Baia Ltda.</p>
        <AsaasPartnerBadge variant="footer" className="my-1" />
        <p className="font-semibold text-purple-700 dark:text-purple-300">Belém - PA • Todos os direitos reservados</p>
      </footer>

      {/* Floating Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 bg-zinc-900 border border-purple-500/50 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom-5">
          <span className="text-xs font-bold">{toastMsg}</span>
          <button onClick={() => setToastMsg(null)} className="text-zinc-400 hover:text-white font-bold text-sm leading-none">&times;</button>
        </div>
      )}
    </div>
  );
}
