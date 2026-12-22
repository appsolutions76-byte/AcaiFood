"use client";

import React, { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { 
  Store, 
  Camera,
  Printer, 
  BookOpen, 
  ShoppingCart, 
  Share2, 
  Search, 
  Plus, 
  Trash2, 
  Edit3, 
  Check, 
  X, 
  Sparkles, 
  CheckCircle2, 
  XCircle, 
  Package,
  Layers,
  ArrowUpDown,
  Truck,
  Tag,
  Percent,
  DollarSign,
  Edit2
} from "lucide-react";
import { useAppStore, haversineKm, getRouteDistanceKm, getEstimatedRouteDistanceSync, getRatesForCity, generateUUID, calculateOrderFreight, isCityFeatureEnabled } from "@/store/useAppStore";
import { getOrderShortCode } from "@/lib/orderCode";
import { OrderRatingCard } from "@/components/ratings/OrderRatingCard";
import { OrderTimelineBadges } from "@/components/OrderTimelineBadges";
import type { MapPoint } from "@/components/MapModal";
import { resolveOrderMapModalData, isValidCoord, isDefaultFallbackCoord } from "@/lib/mapNavigation";
import { PartnerWithdrawalSection } from "@/components/PartnerWithdrawalSection";
import { PartnerDashboardLayout } from "@/components/PartnerDashboardLayout";
import { supabase } from "@/lib/supabase";
import type { PixModalData } from "@/components/PixModal";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PartnerShareModal, StoreShareCard } from "@/components/PartnerShareModal";
import { SupportChatButton } from "@/components/SupportChatButton";
import { LocationAlertModal } from "@/components/LocationAlertModal";
import { StoreGpsConfirmCard } from "@/components/StoreGpsConfirmCard";
import {
  getPrinterConfig,
  savePrinterConfig,
  printOrderTicket,
  printTestTicket,
  autoReconnectBluetoothPrinter,
  DEFAULT_PRINTER_CONFIG,
  PrinterConfig,
} from "@/lib/thermalPrinter";
import PartnerActivationGuard from "@/components/PartnerActivationGuard";
import { AsaasPartnerBadge } from "@/components/AsaasPartnerBadge";
import { AppSolutionsBrandCard } from "@/components/AppSolutionsBrandCard";
import { RefundInfo } from "@/components/RefundInfo";
import dynamic from "next/dynamic";
import { triggerAlert } from "@/lib/appNotify";

// R41 (desempenho): janelas e abas pesadas só são baixadas depois que a tela abriu
const StuckOrderModal = dynamic(() => import("@/components/referrals/StuckOrderModal").then(m => m.StuckOrderModal), { ssr: false });
const MapModal = dynamic(() => import("@/components/MapModal").then(m => m.MapModal), { ssr: false });
const PixModal = dynamic(() => import("@/components/PixModal").then(m => m.PixModal), { ssr: false });
const PartnerManualModal = dynamic(() => import("@/components/PartnerManualModal").then(m => m.PartnerManualModal), { ssr: false });
const OrderChatModal = dynamic(() => import("@/components/OrderChatModal").then(m => m.OrderChatModal), { ssr: false });
const PhotoPickerModal = dynamic(() => import("@/components/PhotoPickerModal").then(m => m.PhotoPickerModal), { ssr: false });
const ThermalPrinterModal = dynamic(() => import("@/components/ThermalPrinterModal").then(m => m.ThermalPrinterModal), { ssr: false });
const PartnerReferralsSection = dynamic(() => import("@/components/referrals/PartnerReferralsSection").then(m => m.PartnerReferralsSection), { ssr: false });
const MyReceivedRatingsSection = dynamic(() => import("@/components/ratings/MyReceivedRatingsSection").then(m => m.MyReceivedRatingsSection), { ssr: false });

const emptySubscribe = () => () => {};

const QUICK_EXTRAS_CATEGORIES = [
  { id: 'acai', label: '🥣 Açaí & Adicionais' },
  { id: 'carnes', label: '🍖 Churrasco & Carnes' },
  { id: 'bebidas', label: '🥤 Bebidas' },
  { id: 'outros', label: '🍟 Porções & Outros' }
] as const;

const QUICK_EXTRAS_PRESETS = [
  // Açaí & Adicionais
  { name: 'Farinha de Tapioca', price: 5, category: 'acai', icon: '🥣', description: 'Farinha de tapioca branca tradicional, flocada, crocante e leve para acompanhar o açaí.' },
  { name: 'Farinha D\'Água', price: 5, category: 'acai', icon: '🌾', description: 'Farinha d\'água de Bragança torrada, crocante e amarelinha, sabor inconfundível.' },
  { name: 'Banana Fatiada', price: 3, category: 'acai', icon: '🍌', description: 'Porção generosa de banana prata fatiada na hora, fresquinha e doce.' },
  { name: 'Granola Crocante', price: 4, category: 'acai', icon: '🥣', description: 'Granola artesanal com cereais nobres, castanhas e uvas passas.' },
  { name: 'Leite em Pó', price: 4, category: 'acai', icon: '🥛', description: 'Porção de leite em pó integral de alta qualidade.' },
  { name: 'Leite Condensado', price: 4, category: 'acai', icon: '🍯', description: 'Leite condensado cremoso e doce para finalizar seu açaí.' },
  { name: 'Paçoca de Amendoim', price: 2.5, category: 'acai', icon: '🥜', description: 'Paçoca de amendoim esfarelada e saborosa.' },
  { name: 'Morango Fresco', price: 6, category: 'acai', icon: '🍓', description: 'Porção de morangos frescos fatiados e selecionados.' },
  { name: 'Mel Puro de Abelha', price: 4, category: 'acai', icon: '🍯', description: 'Mel de abelha puro 100% natural.' },
  { name: 'Calda de Chocolate', price: 3.5, category: 'acai', icon: '🍫', description: 'Calda especial de chocolate meio amargo cremosa.' },

  // Churrasco & Carnes
  { name: 'Churrasco Misto', price: 23, category: 'carnes', icon: '🍖', description: 'Churrasco misto suculento na brasa com carnes selecionadas, acompanha farofa e vinagrete.' },
  { name: 'Maminha na Brasa', price: 28, category: 'carnes', icon: '🥩', description: 'Maminha assada na brasa no ponto certo, macia e saborosa.' },
  { name: 'Sobre Coxa Frango', price: 25, category: 'carnes', icon: '🍗', description: 'Sobrecoxa de frango dourada e suculenta assada no carvão.' },
  { name: 'Picanha na Brasa', price: 35, category: 'carnes', icon: '🥩', description: 'Picanha fatiada premium assada na brasa, maciez incomparável.' },
  { name: 'Espetinho de Carne', price: 12, category: 'carnes', icon: '🍢', description: 'Espeto de alcatra selecionada assada na brasa.' },
  { name: 'Espetinho de Frango c/ Bacon', price: 12, category: 'carnes', icon: '🍢', description: 'Cubos de peito de frango enrolados em fatias de bacon crocante.' },
  { name: 'Espetinho de Calabresa', price: 10, category: 'carnes', icon: '🌭', description: 'Espeto de linguiça calabresa defumada assada na brasa.' },
  { name: 'Peixe Frito (Posta)', price: 25, category: 'carnes', icon: '🐟', description: 'Posta de peixe regional frito crocante e sequinho, tempero paraense autêntico.' },
  { name: 'Camarão Seco Regional', price: 15, category: 'carnes', icon: '🦐', description: 'Porção de camarão seco salgado selecionado, tradição paraense que combina perfeitamente com açaí.' },

  // Bebidas
  { name: 'Água Mineral 500ml', price: 3, category: 'bebidas', icon: '💧', description: 'Garrafa de água mineral natural sem gás 500ml gelada.' },
  { name: 'Água c/ Gás 500ml', price: 4, category: 'bebidas', icon: '🫧', description: 'Garrafa de água mineral com gás 500ml gelada.' },
  { name: 'Refrigerante Lata 350ml', price: 5, category: 'bebidas', icon: '🥤', description: 'Refrigerante em lata 350ml super gelado.' },
  { name: 'Coca-Cola 2L', price: 12, category: 'bebidas', icon: '🍾', description: 'Garrafa Pet de Coca-Cola 2 Litros gelada.' },
  { name: 'Guaraná Antarctica 2L', price: 10, category: 'bebidas', icon: '🍾', description: 'Garrafa Pet de Guaraná Antarctica 2 Litros gelada.' },
  { name: 'Suco Natural Cupuaçu 500ml', price: 8, category: 'bebidas', icon: '🧃', description: 'Suco natural da polpa pura de cupuaçu 500ml refrescante.' },
  { name: 'Suco Natural Graviola 500ml', price: 8, category: 'bebidas', icon: '🧃', description: 'Suco natural de graviola da Amazônia 500ml.' },
  { name: 'Cerveja Lata 350ml', price: 6, category: 'bebidas', icon: '🍺', description: 'Cerveja em lata 350ml estupidamente gelada.' },

  // Porções & Outros
  { name: 'Porção Batata Frita', price: 15, category: 'outros', icon: '🍟', description: 'Porção de batatas fritas crocantes e sequinhas com sal a gosto.' },
  { name: 'Porção Macaxeira Frita', price: 15, category: 'outros', icon: '🥔', description: 'Macaxeira frita macia por dentro e dourada por fora.' },
  { name: 'Caldo de Carne', price: 12, category: 'outros', icon: '🍲', description: 'Caldo quente encorpado de carne com cheiro-verde e torradas.' },
  { name: 'Vatapá Paraense', price: 18, category: 'outros', icon: '🍲', description: 'Vatapá cremoso tradicional paraense com azeite de dendê, camarão e leite de coco.' },
];

// Fornecedor sem conta Asaas aprovada: aparece na lista, mas ainda não recebe pedidos (R51).
const fornAguardandoConta = (u: any): boolean => {
  if (!u) return false;
  const hasWallet = Boolean(String(u.asaasWalletId || u.asaas_wallet_id || '').trim());
  return !(String(u.asaas_account_status || '').toUpperCase() === 'APPROVED' && hasWallet);
};
const fornIndisponivel = (u: any): boolean => !!u && (u.status === 'paused' || fornAguardandoConta(u));
const MSG_FORN_EM_BREVE = (nome?: string) => `🕓 O fornecedor "${nome || 'selecionado'}" está concluindo o cadastro no AçaíFood e ainda não recebe pedidos. Escolha outro fornecedor ou volte em breve.`;

export default function BatedeiraDashboard() {
  const router = useRouter();
  const store = useAppStore();
  const currentUser = store.currentUser;
  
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
  const [pixModalData, setPixModalData] = useState<PixModalData>({ open: false });
  const [chatModalData, setChatModalData] = useState<{ open: boolean; orderId: string; otherName?: string; otherPhone?: string; otherRole?: string; initialMode?: 'chat' | 'report' }>({ open: false, orderId: "" });
  const [subsidyInput, setSubsidyInput] = useState(() => currentUser?.freteSubsidyPct?.toString() || "0");
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [prices, setPrices] = useState(() => currentUser?.priceB2C || { popular: 18, medio: 25, grosso: 33, branco: 38, congelado: 30 });
  const [acaiDescriptions, setAcaiDescriptions] = useState<{ popular?: string; medio?: string; grosso?: string; branco?: string; congelado?: string }>(() => currentUser?.descriptionsB2C || {});
  const [shareLandingModalOpen, setShareLandingModalOpen] = useState(false);
  const [editingInlineType, setEditingInlineType] = useState<'popular' | 'medio' | 'grosso' | 'branco' | 'congelado' | null>(null);
  const [inlinePriceInput, setInlinePriceInput] = useState<string>('');
  const [editingExtraPriceId, setEditingExtraPriceId] = useState<string | null>(null);
  const [inlineExtraPriceInput, setInlineExtraPriceInput] = useState<string>('');
  const [subsidyFeedback, setSubsidyFeedback] = useState<string | null>(null);

  const [photoModalData, setPhotoModalData] = useState<{
    open: boolean;
    title: string;
    category?: 'acai' | 'adicional' | 'b2b';
    currentUrl?: string;
    onSelect: (url?: string) => void;
  }>({ open: false, title: '', onSelect: () => {} });
  const [newProductImage, setNewProductImage] = useState<string | undefined>(undefined);

  // Não sobrescrever o que o lojista está digitando: a lista de usuários é recarregada a cada 4 s
  const subsidyDirtyRef = useRef(false);
  useEffect(() => {
    if (priceModalOpen) return;
    if (currentUser?.priceB2C) {
      setPrices(currentUser.priceB2C);
    }
    if (currentUser?.descriptionsB2C) {
      setAcaiDescriptions(currentUser.descriptionsB2C);
    }
  }, [currentUser?.priceB2C, currentUser?.descriptionsB2C, priceModalOpen]);

  useEffect(() => {
    if (subsidyDirtyRef.current) return;
    if (currentUser?.freteSubsidyPct !== undefined) {
      setSubsidyInput(currentUser.freteSubsidyPct.toString());
    }
  }, [currentUser?.freteSubsidyPct]);
  const [activeTab, setActiveTab] = useState('pedidos');
  const [referralFlowTab, setReferralFlowTab] = useState<'B2C' | 'COLETA'>('B2C');
  const [selfPinInputs, setSelfPinInputs] = useState<Record<string, string>>({});

  const [printerConfig, setPrinterConfig] = useState<PrinterConfig>(getPrinterConfig);
  const [printerModalOpen, setPrinterModalOpen] = useState(false);
  const printedOrdersRef = useRef<Set<string>>(new Set());

  const [newProductName, setNewProductName] = useState('');
  const [newProductPrice, setNewProductPrice] = useState('');
  const [newProductDesc, setNewProductDesc] = useState('');
  const [newProductBrands, setNewProductBrands] = useState('');
  const [quickBrandModalInput, setQuickBrandModalInput] = useState('');
  const [extraSearchQuery, setExtraSearchQuery] = useState('');
  const [extraFilterStatus, setExtraFilterStatus] = useState<'all' | 'available' | 'unavailable'>('all');
  const [extraPresetCategory, setExtraPresetCategory] = useState<'acai' | 'carnes' | 'bebidas' | 'outros'>('acai');
  const [showAddExtraForm, setShowAddExtraForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState<{
    id: string;
    name: string;
    price: number;
    description?: string;
    imageUrl?: string;
    isAvailable?: boolean;
    complements?: {
      id: string;
      title: string;
      required?: boolean;
      maxSelections?: number;
      options: { id: string; name: string; price?: number }[];
    }[];
  } | null>(null);
  const { cart, addToCart, removeFromCart, updateCartQuantity, clearCart } = store;
  const [productSelectModalB2B, setProductSelectModalB2B] = useState<{
    open: boolean;
    fornId: string;
    productId: string;
    name: string;
    price: number;
    imageUrl?: string;
    quantity: number;
  } | null>(null);
  const [b2bCheckoutModalOpen, setB2bCheckoutModalOpen] = useState(false);
  const [cacambaPromptModalOpen, setCacambaPromptModalOpen] = useState(false);
  const lastB2BOrderIdRef = useRef<string | null>(null);

  // R68d: alerta completo (som + vibração + notificação + aviso na tela) para cada pedido NOVO pago.
  // Compara a lista de pedidos, então funciona mesmo se o tempo real cair.
  const newOrdersSeenRef = useRef<Set<string> | null>(null);
  const incomingPaidKey = (store.orders || []).filter((o: any) => {
    if (!o || !currentUser?.id) return false;
    const isMine = o.lojaId === currentUser.id || ((currentUser as any).storefrontId && (o as any).seller_storefront_id === (currentUser as any).storefrontId);
    return isMine && o.type === 'B2C' && o.status === 'pendente';
  }).map((o: any) => String(o.id)).sort().join(',');
  useEffect(() => {
    if (!currentUser?.id) return;
    const ids = new Set(incomingPaidKey ? incomingPaidKey.split(',') : []);
    if (newOrdersSeenRef.current) {
      ids.forEach((id) => {
        if (!newOrdersSeenRef.current!.has(id)) {
          const o: any = (store.orders || []).find((x: any) => String(x.id) === id);
          const num = o?.orderNumber ? `#${String(o.orderNumber).padStart(4, '0')} · ` : '';
          const valor = Number(o?.valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
          triggerAlert('pedido', id, 'Novo pedido no AçaíFood!', `${num}${valor} — pagamento confirmado. Comece o preparo.`);
        }
      });
    }
    newOrdersSeenRef.current = ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingPaidKey, currentUser?.id]);
  const [b2bSearchQuery, setB2bSearchQuery] = useState('');
  const [b2bSortFilter, setB2bSortFilter] = useState<'all' | 'open' | 'lowest_price' | 'nearest' | 'has_stock' | 'subsidy'>('all');
  const [b2bVisibleLimit, setB2bVisibleLimit] = useState(12);
  const [selectedFornecedorId, setSelectedFornecedorId] = useState<string | null>(null);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const [payingOrderId, setPayingOrderId] = useState<string | null>(null);
  const [partnerManualOpen, setPartnerManualOpen] = useState(false);
  const [serverBalance, setServerBalance] = useState<number | null>(null);

  const [realDistColeta, setRealDistColeta] = useState<number | null>(null);
  useEffect(() => {
    if (currentUser?.lat && currentUser?.lng && store.users?.ecoponto?.lat && store.users?.ecoponto?.lng) {
      getRouteDistanceKm(currentUser.lat, currentUser.lng, store.users.ecoponto.lat, store.users.ecoponto.lng).then(km => {
        setRealDistColeta(km);
      });
    }
  }, [currentUser?.lat, currentUser?.lng, store.users?.ecoponto?.lat, store.users?.ecoponto?.lng]);

  const activeB2BTarget = selectedFornecedorId || cart.storeId;
  const [, setB2BDistTick] = useState(0);
  useEffect(() => {
    if (!activeB2BTarget) return;
    const forn = store.users?.[activeB2BTarget];
    if (!forn?.lat || !forn?.lng || !currentUser?.lat || !currentUser?.lng) return;
    getRouteDistanceKm(forn.lat, forn.lng, currentUser.lat, currentUser.lng).then(() => {
      setB2BDistTick(t => t + 1);
    });
  }, [activeB2BTarget, currentUser?.lat, currentUser?.lng]);

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const s = useAppStore.getState();
    // startRealtime já carrega lojas e usuários (R41: sem busca em dobro na abertura)
    if (typeof s.fetchCities === 'function') s.fetchCities();
    if (typeof s.fetchRates === 'function') s.fetchRates(true);
    s.startRealtime();

    // Tenta reconectar automaticamente à impressora térmica Bluetooth salva
    autoReconnectBluetoothPrinter();

    // R41 (desempenho): antes recarregava lojas e usuários a cada 4 s, mesmo com o app em segundo plano.
    // As mudanças chegam pelo Realtime; esta consulta é só uma garantia, a cada 15 s e com o app na tela.
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      s.fetchAllUsers(true);
      s.fetchLojas(true);
    }, 60000); // 11/12: 15 s -> 60 s (sobrecarga do banco); o Realtime traz as mudanças na hora

    const handleFocus = () => {
      s.fetchAllUsers();
      s.fetchLojas();
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return;
    // Initial forced fetch on mount. Subsequent updates come via Supabase Realtime channel.
    store.fetchOrders(currentUser.id, true);
  }, [currentUser?.id]);

  useEffect(() => {
    const activeConfig = getPrinterConfig();
    if (!mounted || !activeConfig.enabled || activeConfig.printMode !== 'auto' || !currentUser) return;

    const mySfIds = ((currentUser as any)?.storefronts || []).map((s: any) => s.id);

    for (const order of store.orders) {
      if (order.type !== 'B2C') continue;
      const isMyStore = order.lojaId === currentUser.id || 
                        order.origemId === currentUser.id || 
                        (order as any).seller_storefront_id === currentUser.id || 
                        (order as any).sellerStorefrontId === currentUser.id || 
                        (mySfIds.length > 0 && (mySfIds.includes(order.lojaId) || mySfIds.includes(order.origemId) || mySfIds.includes((order as any).seller_storefront_id))) ||
                        ((order.lojaNome || '').toLowerCase().trim() === (currentUser.name || '').toLowerCase().trim());

      if (!isMyStore) continue;

      // 1. Impressão Única Oficial de Comanda (ao aceitar o pedido para preparar)
      // Respeita a quantidade de vias configurada pelo parceiro (1 via ou 2 vias)
      if (order.status === 'preparo' && !printedOrdersRef.current.has(`${order.id}-PREPARO`)) {
        printedOrdersRef.current.add(`${order.id}-PREPARO`);
        const allUsersWithCurrent = currentUser ? { ...store.users, [currentUser.id]: currentUser } : store.users;
        printOrderTicket(order, currentUser?.name || order.lojaNome || 'Batedeira/Loja AçaíFood', activeConfig, allUsersWithCurrent, null, 'PREPARO', 'SYSTEM');
      }
    }

  }, [store.orders, currentUser, printerConfig, mounted, store.users]);


  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (currentUser?.id) {
        await Promise.all([
          store.fetchOrders(currentUser.id, true),
          store.fetchAllUsers(true),
          store.fetchLojas(true),
          store.fetchRates(true)
        ]);
      } else {
        await Promise.all([
          store.fetchAllUsers(true),
          store.fetchLojas(true),
          store.fetchRates(true)
        ]);
      }
    } catch (e) {
      console.warn("Erro ao atualizar dados:", e);
    } finally {
      setIsRefreshing(false);
    }
  };

  const isPaused = currentUser?.status === 'paused';
  const isAsaasApproved = String(currentUser?.asaas_account_status || '').toUpperCase() === 'APPROVED';
  const handleToggleStatus = () => {
    if (!currentUser) return;
    if (!isAsaasApproved) {
      alert("Cadastro incompleto: sua conta bancária Asaas precisa estar aprovada para que você possa abrir a loja e receber pedidos. Conclua o envio de documentos no painel.");
      const el = document.getElementById('asaas-account-card');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    store.updateUserStatus(currentUser.id, isPaused ? 'active' : 'paused');
  };

  const handleSavePrices = () => {
    if (!currentUser) return;
    store.updateUserPrice(currentUser.id, prices);
    store.updateAcaiDescriptions(currentUser.id, acaiDescriptions);
    setPriceModalOpen(false);
    alert('Preços e detalhes do açaí atualizados com sucesso!');
  };

  const handleAddProduct = (presetName?: string, presetPrice?: number, presetDesc?: string) => {
    if (!currentUser) return;
    const nameToAdd = (presetName || newProductName).trim();
    const rawPrice = presetPrice !== undefined ? presetPrice : parseFloat(newProductPrice.replace(',', '.'));
    const descToAdd = (presetDesc !== undefined ? presetDesc : newProductDesc).trim();
    if (!nameToAdd || isNaN(rawPrice) || rawPrice < 0) {
      alert("Informe o nome e um preço válido para o produto extra.");
      return;
    }
    const isMeatDish = /churrasco|maminha|picanha|alcatra|frango|carne|peixe/i.test(nameToAdd);
    let defaultComplements = isMeatDish ? [
      {
        id: 'ponto_carne_' + Date.now(),
        title: 'Ponto da Carne',
        required: true,
        maxSelections: 1,
        options: [
          { id: 'p1', name: 'Ao ponto', price: 0 },
          { id: 'p2', name: 'Bem assado', price: 0 },
          { id: 'p3', name: 'Mal passado', price: 0 }
        ]
      },
      {
        id: 'acomp_' + (Date.now() + 1),
        title: 'Acompanhamentos (Escolha até 2)',
        required: false,
        maxSelections: 2,
        options: [
          { id: 'a1', name: 'Arroz branco', price: 0 },
          { id: 'a2', name: 'Baião de dois', price: 0 },
          { id: 'a3', name: 'Salada de maionese', price: 0 },
          { id: 'a4', name: 'Vinagrete da casa', price: 0 },
          { id: 'a5', name: 'Farofa crocante', price: 0 }
        ]
      }
    ] : undefined;

    // Se o lojista cadastrou marcas ou variedades
    const parsedBrands = newProductBrands
      .split(/[,;\n/]+/)
      .map(b => b.trim())
      .filter(Boolean);

    if (parsedBrands.length > 0) {
      const marcasGroup = {
        id: 'marcas_' + Date.now(),
        title: /cerveja/i.test(nameToAdd)
          ? 'Marca da Cerveja'
          : /refrigerante|suco|agua|água/i.test(nameToAdd)
          ? 'Marca / Sabor'
          : 'Escolha a Marca / Variedade',
        required: true,
        maxSelections: 1,
        options: parsedBrands.map((bName, bIdx) => ({
          id: 'm_' + bIdx + '_' + Date.now(),
          name: bName,
          price: 0
        }))
      };
      defaultComplements = defaultComplements ? [...defaultComplements, marcasGroup] : [marcasGroup];
    }

    store.addProduct(currentUser.id, {
      id: generateUUID(),
      name: nameToAdd,
      price: rawPrice,
      description: descToAdd || undefined,
      imageUrl: newProductImage,
      isAvailable: true,
      complements: defaultComplements
    });
    setNewProductName('');
    setNewProductPrice('');
    setNewProductDesc('');
    setNewProductBrands('');
    setNewProductImage(undefined);
  };

  const handleOpenEditProduct = (p: any) => {
    setEditingProduct({
      id: p.id,
      name: p.name,
      price: p.price,
      description: p.description || p.desc || '',
      imageUrl: p.imageUrl,
      isAvailable: p.isAvailable !== false,
      complements: p.complements ? JSON.parse(JSON.stringify(p.complements)) : []
    });
  };

  const handleSaveEditProduct = () => {
    if (!currentUser || !editingProduct) return;
    if (!editingProduct.name.trim() || isNaN(editingProduct.price) || editingProduct.price < 0) {
      alert("Informe um nome válido e um preço maior ou igual a zero.");
      return;
    }
    store.updateProduct(currentUser.id, editingProduct.id, {
      name: editingProduct.name.trim(),
      price: editingProduct.price,
      description: editingProduct.description?.trim() || undefined,
      imageUrl: editingProduct.imageUrl,
      isAvailable: editingProduct.isAvailable !== false,
      complements: editingProduct.complements || []
    });
    alert("✅ Produto e opções salvos com sucesso!");
    setEditingProduct(null);
  };

  const handleBulkToggleExtras = (available: boolean) => {
    if (!currentUser?.products || currentUser.products.length === 0) return;
    const count = currentUser.products.length;
    const actionText = available ? 'marcar como DISPONÍVEIS' : 'marcar como ESGOTADOS / PAUSADOS';
    if (!confirm(`Deseja ${actionText} todos os ${count} produtos extras de uma só vez?`)) return;
    
    currentUser.products.forEach((p: any) => {
      if ((p.isAvailable !== false) !== available) {
        store.updateProduct(currentUser.id, p.id, { isAvailable: available });
      }
    });
  };

  const linkAsaasAccount = store.linkAsaasAccount;

  const handleLinkAsaas = async () => {
    if (!currentUser) return;
    alert('Seu saque é analisado e pago na sua subconta Asaas.\n\nPara liberar, abra sua conta e envie os documentos no cartão "Minha conta Asaas", no topo desta página.');
  };


  const [isUpdatingGPS, setIsUpdatingGPS] = useState(false);

  const handleUpdateGPS = async () => {
    if (isUpdatingGPS) return;
    if (!currentUser) return;
    if (!confirm("Deseja atualizar a localização GPS fixa do seu estabelecimento para a sua posição atual do celular agora?\n\n⚠️ Use esta opção APENAS quando estiver fisicamente dentro da loja.")) return;
    
    setIsUpdatingGPS(true);
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 12000, enableHighAccuracy: true, maximumAge: 0 });
      });
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      const acc = Number.isFinite(position.coords.accuracy) ? Math.round(position.coords.accuracy) : null;
      if (acc && acc > 150) {
        const proceedWeak = confirm(`⚠️ O sinal GPS está com baixa precisão (±${acc}m).\nPara evitar erro no Google Maps, recomendamos ir perto da entrada da loja e usar o cartão "Localização da Loja" no painel.\n\nDeseja salvar mesmo assim?`);
        if (!proceedWeak) return;
      }

      const { getAuthHeaders } = await import('@/lib/supabase');
      const headers = await getAuthHeaders();
      const res = await fetch('/api/user/location', {
        method: 'POST',
        headers,
        body: JSON.stringify({ latitude: lat, longitude: lng })
      });
      if (!res.ok) throw new Error('API error');
      const s = useAppStore.getState();
      // R76: atualiza imediatamente no estado local sem esperar refetch
      s.setLocalUserLocation(currentUser.id, lat, lng);
      alert(`✅ GPS do estabelecimento atualizado com sucesso${acc ? ` (precisão ±${acc}m)` : ''}!`);
      s.fetchAllUsers(true);
    } catch (_err) {
      alert("Não foi possível capturar sua geolocalização. Certifique-se de que o GPS do aparelho está ativado e as permissões foram concedidas.");
    } finally {
      setIsUpdatingGPS(false);
    }
  };

  if (!mounted) {
    return <div className="min-h-screen bg-gray-50 dark:bg-zinc-950 flex items-center justify-center"><p>Carregando...</p></div>;
  }

  const isLoja = currentUser && String(currentUser.role || '').toLowerCase() === 'loja';

  if (!isLoja) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-zinc-950 flex flex-col items-center justify-center p-6 text-center">
        <Store size={48} className="text-purple-600 mb-4" />
        <h2 className="text-2xl font-bold text-zinc-900 dark:text-white mb-2">Acesso Restrito</h2>
        <p className="text-zinc-500 mb-6">Você precisa estar logado como Batedeira/Loja para acessar este painel.</p>
        <button onClick={() => router.push('/login')} className="bg-purple-600 text-white font-bold py-3 px-6 rounded-xl hover:bg-purple-700 transition">
          Fazer Login
        </button>
      </div>
    );
  }

  const rates = getRatesForCity(currentUser?.cidade, store.rates, store.cities) || store.rates;
  const referralsEnabled = isCityFeatureEnabled(currentUser?.cidade, store.cities, 'referrals_enabled');
  const ratingsEnabled = isCityFeatureEnabled(currentUser?.cidade, store.cities, 'ratings_enabled');
  const formatMoney = (val: number) => (val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const mySfIds = ((store.users[currentUser.id] as any)?.storefronts || []).map((s: any) => s.id);
  const meusPedidosAll = (store.orders || []).filter((o: any) => {
    if (!currentUser?.id) return false;
    const targetSfId = (o as any).seller_storefront_id || (o as any).sellerStorefrontId;
    const isMyStore = o.lojaId === currentUser.id || 
                      o.origemId === currentUser.id || 
                      targetSfId === currentUser.id || 
                      (mySfIds.length > 0 && (mySfIds.includes(o.lojaId) || mySfIds.includes(o.origemId) || mySfIds.includes(targetSfId))) ||
                      (o.type === 'B2C' && o.lojaNome && currentUser.name && o.lojaNome.toLowerCase().trim() === currentUser.name.toLowerCase().trim());
    return isMyStore;
  });
  const vendasHoje = serverBalance !== null ? serverBalance : meusPedidosAll.filter((o: any) => (o.status === 'entregue' || o.status === 'arquivado') && o.type === 'B2C' && !o.payoutSellerDone && String(o.pricingSnapshot?.paymentModel || '').toUpperCase() !== 'SELLER_SPLIT').reduce((acc: number, curr: any) => acc + (curr.taxas?.repasse || 0), 0);
  
  const batedeiraActiveOrders = meusPedidosAll.filter((o: any) => 
    o.status !== 'aguardando_pagamento' && 
    o.status !== 'entregue' && 
    o.status !== 'cancelado' && 
    o.status !== 'arquivado'
  );
  const batedeiraHistoryOrders = meusPedidosAll.filter((o: any) => o.status === 'entregue' || o.status === 'cancelado' || o.status === 'arquivado');
  const meusPedidos = [...batedeiraActiveOrders, ...batedeiraHistoryOrders];
  const allFornecedores = Object.values(store.users || {})
    .filter((u: any) => {
      if (u.role !== 'fornecedor' || u.status === 'blocked') return false;
      if (!u.cidade || !currentUser.cidade) return true; // Se alguma das partes estiver sem cidade, mostra mesmo assim para evitar sumiço
      const c1 = u.cidade.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
      const c2 = currentUser.cidade.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
      return c1 === c2;
    });

  const countAllFornecedores = allFornecedores.length;
  const countOpenFornecedores = allFornecedores.filter((u: any) => !fornIndisponivel(u)).length;
  const countSubsidizedFornecedores = allFornecedores.filter((u: any) => (u.freteSubsidyPct || 0) > 0).length;
  const countStockFornecedores = allFornecedores.filter((u: any) => u.availabilityB2B?.lata !== false || (u.products || []).some((p: any) => p.isAvailable !== false)).length;

  const filteredFornecedores = allFornecedores
    .filter((forn: any) => {
      if (!b2bSearchQuery.trim()) return true;
      const q = b2bSearchQuery.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
      const name = (forn.name || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const bairro = (forn.bairro || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const cidade = (forn.cidade || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const productsMatch = (forn.products || []).some((p: any) => (p.name || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(q));
      return name.includes(q) || bairro.includes(q) || cidade.includes(q) || productsMatch;
    })
    .filter((forn: any) => {
      if (b2bSortFilter === 'open') {
        return !fornIndisponivel(forn);
      }
      if (b2bSortFilter === 'has_stock') {
        return forn.availabilityB2B?.lata !== false || (forn.products || []).some((p: any) => p.isAvailable !== false);
      }
      if (b2bSortFilter === 'subsidy') {
        return (forn.freteSubsidyPct || 0) > 0;
      }
      return true;
    })
    .sort((a: any, b: any) => {
      const aOpen = !fornIndisponivel(a) ? 2 : fornAguardandoConta(a) ? 0 : 1;
      const bOpen = !fornIndisponivel(b) ? 2 : fornAguardandoConta(b) ? 0 : 1;
      if (aOpen !== bOpen) return bOpen - aOpen;

      const distA = (a.lat && currentUser.lat) ? haversineKm(a.lat, a.lng!, currentUser.lat, currentUser.lng!) : 999;
      const distB = (b.lat && currentUser.lat) ? haversineKm(b.lat, b.lng!, currentUser.lat, currentUser.lng!) : 999;

      if (b2bSortFilter === 'lowest_price') {
        const priceA = a.priceB2B || 9999;
        const priceB = b.priceB2B || 9999;
        return priceA - priceB;
      }
      if (b2bSortFilter === 'subsidy') {
        return (b.freteSubsidyPct || 0) - (a.freteSubsidyPct || 0);
      }
      return distA - distB;
    });

  const bestMarketPrice = allFornecedores.reduce((min: number, f: any) => {
    const p = f.priceB2B || 0;
    if (p > 0 && (min === 0 || p < min)) return p;
    return min;
  }, 0);

  const displayedFornecedores = filteredFornecedores.slice(0, b2bVisibleLimit);
  
  const distColeta = realDistColeta ?? (
    (currentUser.lat && store.users?.ecoponto?.lat)
      ? getEstimatedRouteDistanceSync(currentUser.lat, currentUser.lng!, store.users.ecoponto.lat!, store.users.ecoponto.lng!)
      : 0
  );
  const freteColeta = (rates.ecopoint_payment_mode === 'MIN_KM')
    ? calculateOrderFreight('COLETA', distColeta, rates)
    : (rates.ecopoint_payment_mode === 'FIXED') 
    ? (rates.ecopoint_fixed_fee ?? rates.col_valor ?? 50) 
    : (distColeta > 0 ? (distColeta * (rates.col_km || 0)) : (rates.ecopoint_fixed_fee ?? rates.col_valor ?? 50));

  const activeColeta = (store.orders || []).find((o: any) => 
    o.type === 'COLETA' && 
    (o.origemId === currentUser.id || o.lojaId === currentUser.id || o.criadoPor === currentUser.id || (o as any).buyerId === currentUser.id || (o as any).seller_storefront_id === currentUser.id || (currentUser as any).storefrontId === (o as any).seller_storefront_id) && 
    o.status !== 'entregue' && o.status !== 'arquivado' && o.status !== 'cancelado'
  );

  const handleChamarCacamba = async () => {
    try {
      const res: any = await store.criarPedido('COLETA');
      if (res && typeof res === 'object') {
        if (res.error) {
           alert(`Não foi possível chamar a caçamba: ${res.error}`);
           return;
        }
        if (res.pixQrCode || res.pixCopiaECola || res.invoiceUrl) {
           setPixModalData({
              open: true,
              qrCode: res.pixQrCode,
              copiaECola: res.pixCopiaECola,
              invoiceUrl: res.invoiceUrl,
              orderId: res.orderId,
              paymentId: res.paymentId,
              isSandbox: res.isSandbox,
              totalValue: res.totalValue || freteColeta
           });
           return;
        }
        alert('✅ Chamada de caçamba registrada com sucesso!');
      } else if (typeof res === 'string' && res.startsWith('http')) {
        window.location.href = res;
      } else {
        alert('✅ Chamada de caçamba registrada com sucesso!');
      }
    } catch (err: any) {
      alert(`Erro ao chamar caçamba: ${err?.message || 'Tente novamente.'}`);
    }
  };

  const renderCacambaCard = (variant: 'geral' | 'abastecimento' = 'geral') => {
    return (
      <div className={`p-4 sm:p-5 rounded-2xl shadow-sm border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all ${
        variant === 'abastecimento'
          ? 'bg-gradient-to-r from-amber-500/10 via-emerald-500/5 to-transparent border-amber-400/40 dark:border-amber-500/30 bg-white dark:bg-zinc-900'
          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
      }`}>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="font-bold text-xs sm:text-sm uppercase text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
              <span>🚚</span> LOGÍSTICA REVERSA (DESCARTE DO CAROÇO DE AÇAÍ)
            </h4>
            {variant === 'abastecimento' && (
              <span className="text-[10px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 px-2 py-0.5 rounded-full font-bold">
                🌱 Descarte Sustentável
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500 mt-0.5">
            Chame a caçamba para recolhimento e descarte sustentável no Ecoponto cadastrado.
          </p>
          {variant === 'abastecimento' && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300/90 font-medium mt-1 flex items-center gap-1">
              <span>💡</span> <span>Assim que solicitar frutos ao fornecedor, peça a caçamba para retirar os caroços da batedeira/loja!</span>
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 self-end sm:self-auto shrink-0 flex-wrap">
          <button 
            type="button"
            onClick={() => {
              const ecopontoUser = store.users['ecoponto'];
              const origOk = isValidCoord(currentUser?.lat, currentUser?.lng) && !isDefaultFallbackCoord(currentUser?.lat, currentUser?.lng);
              const ecoOk = isValidCoord(ecopontoUser?.lat, ecopontoUser?.lng) && !isDefaultFallbackCoord(ecopontoUser?.lat, ecopontoUser?.lng);
              setMapModal({
                open: true,
                orderId: null,
                origem: {
                  lat: origOk ? currentUser!.lat! : 0,
                  lng: origOk ? currentUser!.lng! : 0,
                  name: currentUser?.name || 'Sua Loja',
                  address: currentUser?.endereco,
                  bairro: currentUser?.bairro,
                  cidade: currentUser?.cidade,
                },
                destino: {
                  lat: ecoOk ? ecopontoUser!.lat! : 0,
                  lng: ecoOk ? ecopontoUser!.lng! : 0,
                  name: ecopontoUser?.name || 'Ecoponto Municipal',
                  address: ecopontoUser?.endereco || 'Ecoponto Municipal',
                  bairro: ecopontoUser?.bairro || 'Ecoponto',
                  cidade: ecopontoUser?.cidade || currentUser?.cidade,
                },
                origemUserId: currentUser?.id || null,
                destinoUserId: null,
                motorista: null,
                orderDistanceKm: distColeta,
              });
            }} 
            className="text-xs font-bold text-blue-600 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 flex items-center gap-1 transition cursor-pointer"
          >
            🗺️ {distColeta.toFixed(1)} km
          </button>
          
          {(() => {
            if (activeColeta) {
              const statusText = activeColeta.status === 'aguardando_pagamento' ? 'Aguardando Pagamento Pix' :
                                 (activeColeta.status === 'pendente' || activeColeta.status === 'pronto') ? (activeColeta.motoristaId ? 'Caçamba a Caminho' : 'Aguardando Caçamba Aceitar') :
                                 activeColeta.status === 'em_rota' ? 'Caçamba a Caminho' : 'Em Andamento';
              return (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold bg-amber-100 text-amber-800 px-2.5 py-1.5 rounded-lg border border-amber-200 shadow-xs animate-pulse flex items-center gap-1">
                    🚚 {statusText}
                  </span>
                  {activeColeta.status === 'aguardando_pagamento' && (
                    <button 
                      type="button"
                      onClick={() => {
                        setPixModalData({
                          open: true,
                          qrCode: activeColeta.pixQrCode,
                          copiaECola: activeColeta.pixCopiaECola,
                          invoiceUrl: activeColeta.invoiceUrl,
                          orderId: activeColeta.id,
                          totalValue: freteColeta
                        });
                      }}
                      className="text-[11px] font-bold bg-purple-600 hover:bg-purple-700 text-white px-2.5 py-1.5 rounded-lg shadow-xs flex items-center gap-1 transition cursor-pointer"
                    >
                      ⚡ Pix
                    </button>
                  )}
                  {(activeColeta.deliveryPin || (activeColeta as any).delivery_pin) && (
                    <span className="text-[11px] font-black bg-purple-700 text-white px-2.5 py-1.5 rounded-md border border-purple-500 tracking-wider">
                      PIN: {activeColeta.deliveryPin || (activeColeta as any).delivery_pin}
                    </span>
                  )}
                  <button 
                    type="button"
                    onClick={() => {
                      if (confirm('Deseja realmente cancelar a chamada de caçamba?')) {
                        store.acaoPedido(activeColeta.id, 'cancelar_pedido');
                      }
                    }} 
                    className="text-[11px] text-red-500 hover:text-red-700 font-bold bg-red-50 hover:bg-red-100 px-2.5 py-1.5 rounded-lg border border-red-100 transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              );
            }

            return (
              <button 
                type="button"
                onClick={handleChamarCacamba} 
                className="bg-amber-100 hover:bg-amber-200 active:scale-95 text-amber-900 font-bold py-1.5 px-3.5 rounded-lg border border-amber-300 transition text-xs shadow-xs cursor-pointer flex items-center gap-1"
              >
                🚚 Chamar Caçamba ({formatMoney(freteColeta)})
              </button>
            );
          })()}
        </div>
      </div>
    );
  };

  const calcFreteB2B = (fornId: string) => {
    const forn = store.users?.[fornId];
    if (!forn) return { freteTotal: 0, freteLoja: 0, subsidy: 0, dist: 3.0 };
    const lat1 = Number(forn?.lat || 0);
    const lon1 = Number(forn?.lng || 0);
    const lat2 = Number(currentUser?.lat || 0);
    const lon2 = Number(currentUser?.lng || 0);
    const dist = (lat1 !== 0 && lon1 !== 0 && lat2 !== 0 && lon2 !== 0) ? getEstimatedRouteDistanceSync(lat1, lon1, lat2, lon2) : 3.0;
    const freteTotal = (rates.transporter_payment_mode === 'MIN_KM') ? calculateOrderFreight('B2B', dist, rates) : (rates.transporter_payment_mode === 'FIXED') ? (rates.transporter_fixed_fee ?? 150.00) : dist * rates.b2b_km;
    const subsidy = forn.freteSubsidyPct || 0;
    const freteLoja = freteTotal * (1 - subsidy / 100);
    return { freteTotal, freteLoja, subsidy, dist };
  };

  const cartB2BStore = cart.storeId ? store.users[cart.storeId] : null;
  const isB2BCart = cartB2BStore?.role === 'fornecedor';
  const b2bCartItems = isB2BCart ? cart.items : [];
  const b2bCartItemsTotal = b2bCartItems.reduce((acc: number, item: any) => acc + (item.price * item.quantity), 0);
  const b2bCartTotalQuantity = b2bCartItems.reduce((acc: number, item: any) => acc + item.quantity, 0);
  const b2bCartFreteLoja = (isB2BCart && cart.storeId) ? calcFreteB2B(cart.storeId).freteLoja : 0;
  const b2bFinalCartTotal = b2bCartItemsTotal + b2bCartFreteLoja;

  const handleAddToCartB2B = () => {
    if (!productSelectModalB2B) return;
    const { fornId, productId, name, price, quantity } = productSelectModalB2B;
    const forn = store.users?.[fornId];
    if (!forn) return;

    if (fornIndisponivel(forn)) {
      alert(fornAguardandoConta(forn) ? MSG_FORN_EM_BREVE(forn.name) : `⚠️ O fornecedor "${forn.name}" está fechado/pausado no momento e não está aceitando novos pedidos de abastecimento.`);
      return;
    }

    if (cart.storeId && cart.storeId !== fornId && cart.items.length > 0) {
      const fornAtualNome = store.users?.[cart.storeId]?.name || 'outro fornecedor';
      if (!confirm(`⚠️ Seu carrinho possui itens do fornecedor "${fornAtualNome}". Você só pode comprar de um fornecedor por vez.\n\nDeseja limpar o carrinho anterior e adicionar os itens de "${forn.name}"?`)) {
        return;
      }
      clearCart();
    }

    addToCart(fornId, { id: productId, name, price, quantity });
    setProductSelectModalB2B(null);
  };

  const handleConfirmB2BOrder = async () => {
    if (!cart.storeId || b2bCartItems.length === 0) return;
    const fornId = cart.storeId;
    const forn = store.users?.[fornId];
    if (fornIndisponivel(forn)) {
      alert(fornAguardandoConta(forn) ? MSG_FORN_EM_BREVE(forn?.name) : `⚠️ O fornecedor "${forn.name || 'selecionado'}" está fechado no momento. Não é possível concluir o pedido de abastecimento.`);
      return;
    }
    const res: any = await store.criarPedido('B2B', fornId);
    setB2bCheckoutModalOpen(false);

    if (res && typeof res === 'object') {
      if (res.error) {
         alert(`Não foi possível realizar o pedido B2B: ${res.error}`);
         return;
      }
      lastB2BOrderIdRef.current = res.orderId || res.id || fornId;
      if (res.pixQrCode || res.pixCopiaECola || res.invoiceUrl) {
         setPixModalData({
            open: true,
            qrCode: res.pixQrCode,
            copiaECola: res.pixCopiaECola,
            invoiceUrl: res.invoiceUrl,
            orderId: res.orderId,
            paymentId: res.paymentId,
            isSandbox: res.isSandbox,
            totalValue: res.totalValue || b2bFinalCartTotal
         });
         return;
      }
      alert('✅ Pedido B2B enviado ao fornecedor com sucesso!');
      if (!activeColeta) {
        setTimeout(() => setCacambaPromptModalOpen(true), 350);
      }
    } else if (typeof res === 'string' && res.startsWith('http')) {
      window.location.href = res;
    } else {
      alert('✅ Pedido B2B enviado ao fornecedor com sucesso!');
      if (!activeColeta) {
        setTimeout(() => setCacambaPromptModalOpen(true), 350);
      }
    }
  };

  const renderOrderCard = (o: any) => {
    const isCanceled = o.status === 'cancelado';
    
    let financeText = '';
    if (o.type === 'B2C') financeText = `Bruto: ${formatMoney(o.valor)} | Sub. Frete: ${formatMoney(o.taxas.entregaLoja)} | Líquido: ${formatMoney(o.taxas.repasse)}`;
    else if (o.type === 'B2B') financeText = `Custo Lata Açaí: ${formatMoney(o.valor)} | Frete Pago: ${formatMoney(o.taxas.entregaLoja)} | Gasto Total: ${formatMoney(o.valor + o.taxas.entregaLoja)}`;
    else if (o.type === 'COLETA') {
      const coletaTotal = Math.max(0, Number(o.taxas?.entregaCliente || o.taxas?.entregaLoja || o.valor || 0));
      financeText = `Serviço de Coleta/Caçamba: ${formatMoney(coletaTotal)}`;
    }

    return (
      <div key={o.id} className={`bg-white dark:bg-zinc-900 p-4 rounded-xl shadow-sm border border-l-4 ${isCanceled ? 'border-red-300 opacity-60 border-l-red-400' : (o.type === 'B2C' ? 'border-l-purple-500' : o.type === 'B2B' ? 'border-l-emerald-500' : 'border-l-amber-500')} flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4`}>
          <div className="w-full sm:w-auto">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${o.type === 'B2C' ? 'bg-purple-100 text-purple-700' : o.type === 'B2B' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{o.type}</span>
                  <span className="text-[11px] font-mono font-extrabold px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700">#{getOrderShortCode(o.id, o.orderNumber)}</span>
                  <span className="font-bold text-zinc-800 dark:text-white text-sm">{o.title}</span>
                  {o.createdAt && (
                    <span className="text-xs font-bold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-900/30 px-2 py-0.5 rounded border border-purple-200 dark:border-purple-800">
                       📅 {new Date(o.createdAt).toLocaleDateString('pt-BR')} às {new Date(o.createdAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                    </span>
                  )}
                  {!isCanceled && (
                    <button 
                      onClick={() => {
                        const resolved = resolveOrderMapModalData(o, store.users, currentUser, {
                          isRadar: false,
                          includeCurrentDriver: false,
                          defaultVehicle: o.type === 'B2C' ? 'Moto' : 'Caminhão',
                        });
                        setMapModal({ open: true, ...resolved });
                      }} 
                      className="text-[10px] text-blue-500 hover:underline cursor-pointer"
                    >
                      🗺️ {(o.distancia || 0).toFixed(1)} km
                    </button>
                  )}
              </div>
              {Array.isArray(o.items) && o.items.length > 0 && o.type !== 'COLETA' && (
                <div className="my-1.5 flex flex-wrap gap-1.5">
                  {o.items.map((it: any, idx: number) => (
                    <div
                      key={it.id || idx}
                      className="inline-flex flex-col bg-purple-50/80 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/70 rounded-lg px-2.5 py-1 text-xs"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="font-black text-purple-700 dark:text-purple-300">{Number(it.quantity || 1)}x</span>
                        <span className="font-semibold text-zinc-800 dark:text-zinc-100">{String(it.name || 'Produto').replace(/^\d+x\s*/i, '').trim()}</span>
                        {Number(it.price || 0) > 0 && (
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">({formatMoney(Number(it.price) * Number(it.quantity || 1))})</span>
                        )}
                      </div>
                      {Array.isArray(it.selectedComplements) && it.selectedComplements.length > 0 && (
                        <span className="text-[11px] text-zinc-600 dark:text-zinc-300">+ {it.selectedComplements.join(', ')}</span>
                      )}
                      {it.notes && (
                        <span className="text-[11px] italic text-zinc-500 dark:text-zinc-400">Obs: {it.notes}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <div className="text-xs text-zinc-700 dark:text-zinc-300 mb-1 font-bold flex flex-wrap items-center gap-3">
                  <span>
                    {o.type === 'B2C' ? `👤 Cliente: ${o.clienteNome || store.users[(o as any).buyerId!]?.name || store.users[o.destinoId]?.name || store.users[o.clienteId!]?.name || store.users[o.criadoPor]?.name || 'Cliente'}` :
                     o.type === 'B2B' ? `🏭 Fornecedor: ${store.users[o.origemId]?.name || store.users[(o as any).fornecedorId]?.name || (o as any).fornecedorNome || (o as any).sellerName || 'Fornecedor'}` :
                     `🚛 Caçamba Ecoponto`}
                  </span>
                  <span className="text-zinc-400">|</span>
                  <span>
                    🛵 Entregador: {(() => {
                      const mUser = o.motoristaId ? store.users[o.motoristaId] : null;
                      const dName = o.motoristaNome || mUser?.name;
                      const isFinished = o.status === 'entregue' || o.status === 'cancelado' || o.status === 'arquivado' || !!o.receivedAt || !!o.deliveredAt;
                      return o.self_delivery ? 'Entrega própria pela loja' : (dName || (isFinished ? 'Concluído' : 'Aguardando'));
                    })()}
                  </span>
              </div>
              <p className="text-xs text-zinc-500 mt-1">{financeText}</p>
              {/* R39: Entrega por conta própria — campo para validar PIN de 4 dígitos do cliente */}
              {!isCanceled && o.self_delivery && o.status !== 'entregue' && o.status !== 'arquivado' && (o.type === 'B2C' || !o.type) && (
                 <div className="mt-2 mb-2 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800 p-3 rounded-xl flex flex-col gap-2 shadow-sm">
                   <div className="flex items-center justify-between">
                     <span className="text-xs font-black uppercase flex items-center gap-1">🛵 Entrega por conta própria</span>
                     <span className="text-[10px] font-bold bg-emerald-200/70 dark:bg-emerald-900 px-2 py-0.5 rounded">Confirme com o PIN do cliente</span>
                   </div>
                   <div className="flex gap-2">
                     <input
                       type="text"
                       maxLength={4}
                       placeholder="PIN 4 dígitos"
                       value={selfPinInputs[o.id] || ''}
                       onChange={(e) => setSelfPinInputs(prev => ({ ...prev, [o.id]: e.target.value }))}
                       className="w-28 text-center font-black tracking-widest text-base p-2 rounded-lg border border-emerald-400 dark:border-emerald-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white"
                     />
                     <button
                       type="button"
                       onClick={() => store.acaoPedido(o.id, 'validar_pin', selfPinInputs[o.id])}
                       className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-2 px-3 rounded-lg shadow transition cursor-pointer"
                     >
                       Confirmar Entrega (PIN)
                     </button>
                   </div>
                 </div>
              )}
              {/* PIN de Retirada (Balcão) para B2C */}
              {!isCanceled && !o.self_delivery && o.status !== 'entregue' && o.status !== 'arquivado' && (o.type === 'B2C' || !o.type) && (
                 <div className="mt-2 mb-2 bg-gradient-to-r from-amber-500 to-orange-600 text-white p-2.5 rounded-xl flex items-center justify-between shadow-md border border-amber-400">
                     <div>
                         <p className="text-[10px] font-bold uppercase text-amber-100 flex items-center gap-1">
                           <span>🔑</span> PIN de Retirada (Balcão)
                         </p>
                         <p className="text-[10px] text-amber-50 leading-tight">Informe ao motoboy na saída da sacola</p>
                     </div>
                     <div className="text-xl font-black tracking-widest text-zinc-900 bg-white px-3 py-1 rounded-lg border border-amber-200 shadow-sm">
                       {o.pickupPin || (o as any).pickup_pin || 'Indisponível'}
                     </div>
                 </div>
              )}

              {(o.deliveryPin || (o as any).delivery_pin) && !isCanceled && o.status !== 'entregue' && o.status !== 'arquivado' && o.type !== 'B2C' && (
                 <div className="mt-2 mb-2 bg-purple-900 dark:bg-purple-950 text-white p-3 rounded-lg flex items-center justify-between shadow-md border border-purple-700">
                     <div>
                         <p className="text-[10px] font-bold uppercase text-purple-300">🔑 PIN de Segurança</p>
                         <p className="text-[10px] text-purple-100 leading-tight">Forneça ao motorista na entrega/coleta</p>
                     </div>
                     <div className="text-xl font-black tracking-widest text-white bg-purple-950 px-3 py-1 rounded border border-purple-600">
                       {o.deliveryPin || (o as any).delivery_pin}
                     </div>
                 </div>
              )}
          </div>
          
          <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between sm:justify-end w-full sm:w-auto border-t sm:border-t-0 border-zinc-100 dark:border-zinc-800 pt-3 sm:pt-0 gap-2">
              {o.status === 'aguardando_pagamento' && (
                <div className="flex flex-col items-end gap-1.5 w-full sm:w-auto">
                  <span className="bg-amber-100 text-amber-800 px-2 py-1 rounded text-[10px] font-bold uppercase animate-pulse">⏳ Aguardando Pagamento Pix</span>
                  <div className="flex flex-wrap gap-1.5 justify-end w-full">
                    <button 
                      type="button"
                      onClick={() => {
                        const officialFreight = Number(o.taxas?.entregaLoja || o.taxas?.entregaCliente || 0);
                        const totalToPay = Number(((o.valor || 0) + officialFreight).toFixed(2));

                        setPixModalData({
                          open: true,
                          qrCode: o.pixQrCode,
                          copiaECola: o.pixCopiaECola,
                          invoiceUrl: o.invoiceUrl,
                          orderId: o.id,
                          paymentId: (o as any).asaasPaymentId || (o as any).paymentId || (o as any).asaas_payment_id,
                          totalValue: totalToPay
                        });
                      }}
                      className="text-[10px] bg-purple-600 hover:bg-purple-700 text-white font-bold px-2.5 py-1.5 rounded-lg transition shadow-sm flex items-center gap-1"
                    >
                      ⚡ Pagar via Pix / Ver QR Code
                    </button>
                    <button 
                      onClick={async () => {
                        try {
                          const { getAuthHeaders } = await import('@/lib/supabase');
                          const headers = await getAuthHeaders();
                          const res = await fetch(`/api/asaas/status?orderId=${o.id}`, { headers });
                          if (res.ok) {
                            const data = await res.json();
                            if (data.isPaid) {
                              store.acaoPedido(o.id, 'confirmar_pagamento');
                              alert("✅ Pagamento identificado com sucesso no Asaas! Pedido liberado para preparo.");
                            } else {
                              alert("O pagamento ainda consta como pendente no Asaas.");
                            }
                          } else {
                            const errData = await res.json().catch(() => ({}));
                            alert(errData?.error || "Não foi possível consultar o Pix no Asaas. Tente novamente.");
                          }
                        } catch (_err) {
                          alert("Erro ao consultar status no Asaas.");
                        }
                      }}
                      className="text-[10px] bg-blue-100 hover:bg-blue-200 text-blue-700 font-bold px-2 py-1.5 rounded-lg transition"
                    >
                      🔍 Checar Pix no Asaas
                    </button>
                    <button 
                      type="button"
                      onClick={() => {
                        if (confirm("Deseja realmente cancelar este pedido? Em caso de Pix já pago, o estorno automático será solicitado no Asaas.")) {
                          store.acaoPedido(o.id, 'cancelar_pedido');
                        }
                      }}
                      className="text-[10px] bg-red-100 hover:bg-red-200 text-red-700 font-bold px-2.5 py-1.5 rounded-lg transition shadow-sm"
                    >
                      ❌ Cancelar Pedido
                    </button>
                  </div>
                </div>
              )}
              {o.status === 'pendente' && (
                <div className="flex flex-col items-end gap-1">
                  <span className="bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Pagamento Aprovado</span>
                </div>
              )}
              {o.status === 'preparo' && <span className="bg-blue-100 text-blue-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Em Preparo</span>}
              {o.status === 'pronto' && <span className="bg-amber-100 text-amber-800 px-2 py-1 rounded text-[10px] font-bold uppercase">{o.type === 'B2B' ? '🚛 Aguardando Caminhão' : o.type === 'COLETA' ? '🚚 Aguardando Caçamba' : '🏍️ Aguardando Moto'}</span>}
              {o.status === 'em_rota' && <span className="bg-purple-100 text-purple-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Em Transporte</span>}
              {o.status === 'aguardando_cliente' && o.type === 'B2C' && <span className="bg-teal-100 text-teal-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Aguardando Cliente Confirmar</span>}
              {o.status === 'aguardando_cliente' && o.type === 'B2B' && <span className="bg-teal-100 text-teal-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Caminhão Chegou</span>}
              {o.status === 'aguardando_cliente' && o.type === 'COLETA' && <span className="bg-teal-100 text-teal-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Caçamba Chegou</span>}
              {(o.status === 'entregue' || o.status === 'arquivado') && (
                <div className="flex flex-col items-end gap-1">
                  <span className="bg-green-100 text-green-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Concluído</span>
                  {(o.payoutSellerDone || String((o as any).pricingSnapshot?.paymentModel || '').toUpperCase() === 'SELLER_SPLIT') ? (
                    <span className="text-[10px] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 font-bold px-2 py-1 rounded border border-emerald-200 dark:border-emerald-800/60 shadow-sm flex items-center gap-1">
                      ✅ {String((o as any).pricingSnapshot?.paymentModel || '').toUpperCase() === 'SELLER_SPLIT' ? 'Creditado na Subconta' : 'Repasse Liquidado'} (R$ {o.taxas?.repasse?.toFixed(2)})
                    </span>
                  ) : (
                    <span className="text-[10px] bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-400 font-bold px-2 py-1 rounded border border-purple-200 dark:border-purple-800/60 shadow-sm flex items-center gap-1">
                      ⏳ Saldo p/ Saque Asaas (R$ {o.taxas?.repasse?.toFixed(2)})
                    </span>
                  )}
                </div>
              )}
              {o.status === 'cancelado' && <span className="bg-red-100 text-red-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Cancelado</span>}
              
              {isCanceled && (
                <button onClick={() => { if(confirm('Deseja excluir este pedido permanentemente?')) store.acaoPedido(o.id, 'deletar_pedido') }} className="text-xs bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold px-3 py-2 rounded-lg transition mt-2 sm:mt-0">🗑️ Excluir</button>
              )}

              {/* Interações */}
              <RefundInfo order={o} viewer="loja" />
              {!isCanceled && o.type === 'B2C' && o.status === 'pendente' && (
                <div className="flex gap-2 w-full sm:w-auto mt-2 sm:mt-0">
                    <button onClick={() => {
                      const reason = prompt("Informe o motivo da recusa do pedido:", "Impossibilidade de atendimento");
                      if (reason !== null && reason.trim() !== "") {
                        store.acaoPedido(o.id, 'cancelar_pedido', undefined, reason.trim());
                      }
                    }} className="flex-1 sm:flex-none bg-red-100 hover:bg-red-200 text-red-700 text-xs font-bold px-3 py-2 rounded-lg transition">❌ Recusar</button>
                    <button onClick={() => {
                      store.acaoPedido(o.id, 'aceitar_loja');
                    }} className="flex-1 sm:flex-none bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2 rounded-lg shadow">Aceitar e Preparar</button>
                </div>
              )}

              {!isCanceled && o.type === 'B2C' && o.status === 'preparo' && (
                <div className="flex gap-2 w-full sm:w-auto mt-2 sm:mt-0">
                    <button onClick={() => {
                      const reason = prompt("Informe o motivo do cancelamento do pedido:", "Falta de insumos");
                      if (reason !== null && reason.trim() !== "") {
                        store.acaoPedido(o.id, 'cancelar_pedido', undefined, reason.trim());
                      }
                    }} className="bg-red-100 hover:bg-red-200 text-red-700 text-xs font-bold px-3 py-2 rounded-lg transition">❌ Cancelar</button>
                    <button onClick={() => { if (confirmarFreteLojaAoChamar(o)) store.acaoPedido(o.id, 'chamar_moto'); }} className="bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold px-4 py-2 rounded-lg shadow transition">🏍️ Chamar Moto</button>
                </div>
              )}

              {!isCanceled && o.type === 'B2C' && o.status === 'pronto' && !o.motoristaId && (
                <div className="flex flex-wrap gap-2 w-full sm:w-auto mt-2 sm:mt-0">
                    {referralsEnabled && !o.self_delivery && (o.dispatch_mode === 'REFERRED_ONLY' || o.dispatch_mode_snapshot === 'REFERRED_ONLY') && (!o.radar_open_at || new Date(o.radar_open_at).getTime() > Date.now()) && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirmarFreteLojaAoChamar(o)) return;
                            const { data, error } = await supabase.rpc('dispatch_open_order_to_app', { p_order_id: o.id });
                            if (error || !data?.success) alert(data?.error || error?.message || 'Erro ao abrir pedido');
                            else if (currentUser?.id) store.fetchOrders(currentUser.id, true);
                          }}
                          className="bg-purple-100 hover:bg-purple-200 text-purple-800 text-xs font-bold px-3 py-2 rounded-lg transition shadow-sm"
                        >
                          📡 Abrir para o app
                        </button>
                        {Boolean(o.stuck_alert_sent_at) && (
                          <button
                            type="button"
                            onClick={async () => {
                              const { data, error } = await supabase.rpc('dispatch_set_self_delivery', { p_order_id: o.id });
                              if (error || !data?.success) alert(data?.error || error?.message || 'Erro ao ativar entrega própria');
                              else if (currentUser?.id) store.fetchOrders(currentUser.id, true);
                            }}
                            className="bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-xs font-bold px-3 py-2 rounded-lg transition shadow-sm"
                          >
                            🛵 Entregar por conta própria
                          </button>
                        )}
                      </>
                    )}
                    <button onClick={() => {
                      const reason = prompt("Informe o motivo do cancelamento do pedido:", "Cliente solicitou cancelamento / Motoboy indisponível");
                      if (reason !== null && reason.trim() !== "") {
                        store.acaoPedido(o.id, 'cancelar_pedido', undefined, reason.trim());
                      }
                    }} className="bg-red-100 hover:bg-red-200 text-red-700 text-xs font-bold px-3 py-2 rounded-lg transition shadow-sm">❌ Cancelar Pedido</button>
                </div>
              )}
              
              {!isCanceled && o.type === 'COLETA' && o.status === 'pronto' && !o.motoristaId && referralsEnabled && (o.dispatch_mode === 'REFERRED_ONLY' || o.dispatch_mode_snapshot === 'REFERRED_ONLY') && (!o.radar_open_at || new Date(o.radar_open_at).getTime() > Date.now()) && (
                <button
                  type="button"
                  onClick={async () => {
                    const { data, error } = await supabase.rpc('dispatch_open_order_to_app', { p_order_id: o.id });
                    if (error || !data?.success) alert(data?.error || error?.message || 'Erro ao abrir coleta para o app');
                    else if (currentUser?.id) store.fetchOrders(currentUser.id, true);
                  }}
                  className="bg-purple-100 hover:bg-purple-200 text-purple-800 text-xs font-bold px-3 py-2 rounded-lg transition w-full sm:w-auto mt-2 sm:mt-0"
                >
                  📡 Abrir para o app
                </button>
              )}
              {!isCanceled && (o.type === 'B2B' || o.type === 'COLETA') && (o.status === 'pendente' || (o.type === 'COLETA' && o.status === 'preparo' && !o.motoristaId)) && (
                <button onClick={() => {
                  const reason = prompt("Informe o motivo do cancelamento:", "Cancelamento pela loja");
                  if (reason !== null && reason.trim() !== "") {
                    store.acaoPedido(o.id, 'cancelar_pedido', undefined, reason.trim());
                  }
                }} className="bg-red-100 hover:bg-red-200 text-red-700 text-xs font-bold px-3 py-2 rounded-lg transition w-full sm:w-auto mt-2 sm:mt-0">❌ Cancelar</button>
              )}

              {!isCanceled && (
                <div className="flex flex-wrap gap-1.5 mt-2 sm:mt-0">
                  <button
                    type="button"
                    onClick={() => {
                      const pType = (o.status === 'em_rota' || o.status === 'entregue' || o.status === 'aguardando_cliente') ? 'ENTREGA_ATUALIZADO' : (o.status === 'pronto' ? 'ENTREGA' : 'PREPARO');
                      const allUsersWithCurrent = currentUser ? { ...store.users, [currentUser.id]: currentUser } : store.users;
                      printOrderTicket(o, currentUser?.name || 'Batedeira/Loja AçaíFood', printerConfig, allUsersWithCurrent, null, pType, 'MANUAL');
                    }}
                    className="text-xs bg-purple-100 hover:bg-purple-200 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 font-bold px-3 py-2 rounded-lg border border-purple-300 dark:border-purple-800 transition shadow-sm flex items-center gap-1 shrink-0 active:scale-95"
                    title="Imprimir cupom térmico deste pedido"
                  >
                    🖨️ Imprimir Cupom
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const isB2B = o.type === 'B2B';
                      const clienteUser = o.buyerId ? store.users[o.buyerId] : null;
                      const fornecedorUser = o.fornecedorId ? store.users[o.fornecedorId] : (o.origemId ? store.users[o.origemId] : null);
                      const motoristaUser = o.motoristaId ? store.users[o.motoristaId] : null;

                      const targetOther = motoristaUser || (isB2B ? fornecedorUser : clienteUser);
                      const targetRole = motoristaUser 
                        ? (isB2B ? 'Transporte' : 'Motoboy') 
                        : (isB2B ? 'Fornecedor' : 'Cliente');

                      const isConcluded = o.status === 'entregue' || o.status === 'cancelado' || o.status === 'concluido' || o.status === 'finalizado';

                      setChatModalData({
                        open: true,
                        orderId: o.id,
                        otherName: targetOther?.name || (isB2B ? (o.lojaNome || 'Fornecedor') : (o.clienteNome || 'Cliente')),
                        otherPhone: (targetOther as any)?.phone || targetOther?.telefone || (isB2B ? o.lojaTelefone : o.clienteTelefone) || '',
                        otherRole: targetRole,
                        initialMode: isConcluded ? 'report' : 'chat'
                      });
                    }}
                    className={`text-xs font-bold px-3 py-2 rounded-lg transition shadow-sm flex items-center gap-1 shrink-0 ${
                      (o.status === 'entregue' || isCanceled)
                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                        : 'bg-purple-600 hover:bg-purple-700 text-white'
                    }`}
                  >
                    {(o.status === 'entregue' || isCanceled) ? '⚠️ Reportar Problema' : '💬 Chat & 📞 Voz'}
                  </button>
                </div>
              )}

              {!isCanceled && o.type === 'B2B' && o.status === 'em_rota' && (
                <span className="text-[10px] text-amber-600 font-bold bg-amber-50 px-2 py-1.5 rounded shadow-sm text-center">⏳ Aguardando caminhão</span>
              )}
          </div>
          {ratingsEnabled && currentUser?.id && (
            <OrderRatingCard
              order={o}
              viewerId={currentUser.id}
              viewerRole="loja"
              ratingsEnabled={ratingsEnabled}
            />
          )}
      </div>
    );
  };

  // R51: texto claro sobre quem paga o frete (o funcionamento não muda)
  const lojaFretePct = Math.max(0, Math.min(100, Math.round(Number(subsidyInput) || 0)));
  const exemploFrete3km = calculateOrderFreight('B2C', 3, rates) || 0;
  const exemploFreteLoja = Number((exemploFrete3km * lojaFretePct / 100).toFixed(2));
  const exemploFreteCliente = Number(Math.max(0, exemploFrete3km - exemploFreteLoja).toFixed(2));

  // R51: antes de chamar motoboy, avisa quanto do frete deste pedido sai da venda da loja
  const confirmarFreteLojaAoChamar = (o: any): boolean => {
    const freteLoja = Number(o?.taxas?.entregaLoja || 0);
    if (freteLoja <= 0) return true;
    const freteCliente = Number(o?.taxas?.entregaCliente || 0);
    const linhaCliente = freteCliente > 0
      ? `O cliente pagou ${formatMoney(freteCliente)} de frete.`
      : 'O cliente não pagou frete (frete 100% pago pela loja).';
    return window.confirm(
      `Frete deste pedido\n\n` +
      `A loja paga ${formatMoney(freteLoja)} do frete, descontado da sua venda.\n` +
      `${linhaCliente}\n` +
      `O motoboy recebe o frete normalmente pelo app.\n\n` +
      `Deseja chamar o motoboy?`
    );
  };

  const handleSaveSubsidy = () => {
    if (!currentUser) return;
    subsidyDirtyRef.current = false;
    const val = Math.max(0, Math.min(100, Math.round(parseFloat(subsidyInput) || 0)));
    store.setFreteSubsidy(currentUser.id, val);
    setSubsidyFeedback(`Participação de ${val}% salva com sucesso!`);
    setTimeout(() => setSubsidyFeedback(null), 3500);
  };

  const handleQuickSetSubsidy = (pct: number) => {
    if (!currentUser) return;
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    setSubsidyInput(clamped.toString());
    subsidyDirtyRef.current = false;
    store.setFreteSubsidy(currentUser.id, clamped);
    setSubsidyFeedback(`Participação alterada para ${clamped}%!`);
    setTimeout(() => setSubsidyFeedback(null), 3500);
  };

  const handleStartInlineEdit = (tipo: 'popular' | 'medio' | 'grosso' | 'branco' | 'congelado', currentVal: number) => {
    setEditingInlineType(tipo);
    setInlinePriceInput(currentVal.toString());
  };

  const handleSaveInlinePrice = (tipo: 'popular' | 'medio' | 'grosso' | 'branco' | 'congelado') => {
    if (!currentUser) return;
    const val = parseFloat(inlinePriceInput.replace(',', '.'));
    if (isNaN(val) || val <= 0) {
      alert('Por favor, informe um valor válido para o açaí.');
      return;
    }
    const updated = { ...prices, [tipo]: val };
    setPrices(updated);
    store.updateUserPrice(currentUser.id, updated);
    setEditingInlineType(null);
  };

  const handleStartExtraInlineEdit = (id: string, currentVal: number) => {
    setEditingExtraPriceId(id);
    setInlineExtraPriceInput(currentVal.toString());
  };

  const handleSaveExtraInlinePrice = (id: string) => {
    if (!currentUser) return;
    const val = parseFloat(inlineExtraPriceInput.replace(',', '.'));
    if (isNaN(val) || val < 0) {
      alert('Por favor, informe um valor válido para o produto.');
      return;
    }
    store.updateProduct(currentUser.id, id, { price: val });
    setEditingExtraPriceId(null);
  };


  return (
    <PartnerDashboardLayout
      role="loja"
      title="Painel da Loja"
      roleIcon={<Store size={32} />}
      themeColor="purple"
      partnerId={currentUser.id}
      partnerName={currentUser.name}
      partnerPhoto={currentUser.photo}
      onEditName={(newName) => {
        if (currentUser) store.updateUserName(currentUser.id, newName);
      }}
      onEditPhoto={() => setPhotoModalData({
        open: true,
        title: 'Foto do Anúncio da sua Loja',
        category: 'store' as any,
        currentUrl: currentUser?.photo,
        onSelect: (url) => {
          if (currentUser) store.updateStorePhoto(currentUser.id, url);
        }
      })}
      locationText={currentUser.bairro ? `Bairro: ${currentUser.bairro}` : (currentUser.cidade ? `Cidade: ${currentUser.cidade}` : undefined)}
      pixKeyInfo={currentUser.cpfCnpj || currentUser.pixKey}
      statusLabel={isPaused ? 'Loja Fechada' : 'Loja Aberta'}
      isOnline={!isPaused}
      onToggleStatus={handleToggleStatus}
      isRefreshing={isRefreshing}
      onRefresh={handleRefresh}
      onUpdateGPS={handleUpdateGPS}
      virtualVaultValue={vendasHoje}
      manualRole="batedeira"
      onOpenPrinter={() => setPrinterModalOpen(true)}
      onOpenShare={() => setShareLandingModalOpen(true)}
      shareModal={
        <PartnerShareModal 
          isOpen={shareLandingModalOpen} 
          onClose={() => setShareLandingModalOpen(false)} 
          storeId={currentUser.id} 
          storeName={currentUser.name} 
          role="loja" 
        />
      }
      mobileMenuCard={
        <StoreShareCard 
          storeId={currentUser.id} 
          storeName={currentUser.name} 
          role="loja" 
        />
      }
      navigationBar={
        <div className="bg-zinc-100/90 dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-1.5 shadow-sm flex items-center w-full">
          <div className="flex gap-1.5 overflow-x-auto py-0.5 no-scrollbar w-full">
            <button 
              onClick={() => setActiveTab('geral')} 
              className={`py-2 px-3 sm:px-4 font-bold text-xs sm:text-sm rounded-xl transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeTab === 'geral' 
                  ? 'bg-purple-600 text-white shadow-md' 
                  : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <span>📊 Cardápio & Preços</span>
              <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                Number(subsidyInput) > 0 
                  ? 'bg-emerald-500 text-white shadow-xs' 
                  : activeTab === 'geral' ? 'bg-purple-800 text-purple-200' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
              }`}>
                🚚 Frete pago pela loja: {subsidyInput}%
              </span>
            </button>

            <button 
              onClick={() => setActiveTab('abastecimento')} 
              className={`py-2 px-3 sm:px-4 font-bold text-xs sm:text-sm rounded-xl transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeTab === 'abastecimento' 
                  ? 'bg-purple-600 text-white shadow-md' 
                  : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <span>🛒 Abastecimento</span>
            </button>

            <button 
              onClick={() => setActiveTab('pedidos')} 
              className={`py-2 px-3 sm:px-4 font-bold text-xs sm:text-sm rounded-xl transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeTab === 'pedidos' 
                  ? 'bg-purple-600 text-white shadow-md' 
                  : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <span>📦 Pedidos Ativos</span>
              {batedeiraActiveOrders.length > 0 && (
                <span className="bg-purple-500 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full animate-pulse">
                  {batedeiraActiveOrders.length}
                </span>
              )}
            </button>

            <button 
              onClick={() => setActiveTab('historico')} 
              className={`py-2 px-3 sm:px-4 font-bold text-xs sm:text-sm rounded-xl transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeTab === 'historico' 
                  ? 'bg-purple-600 text-white shadow-md' 
                  : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <span>📋 Histórico</span>
              <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${activeTab === 'historico' ? 'bg-purple-800 text-white' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'}`}>
                {batedeiraHistoryOrders.length}
              </span>
            </button>

            <button 
              onClick={() => setActiveTab('carteira')} 
              className={`py-2 px-3 sm:px-4 font-bold text-xs sm:text-sm rounded-xl transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeTab === 'carteira' 
                  ? 'bg-emerald-600 text-white shadow-md' 
                  : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <span>💳 Carteira Digital</span>
              <span className="text-[10px] bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-black px-1.5 py-0.5 rounded border border-emerald-500/30">
                {formatMoney(vendasHoje)}
              </span>
            </button>

            {referralsEnabled && (
              <button 
                onClick={() => setActiveTab('indicacoes')} 
                className={`py-2 px-3 sm:px-4 font-bold text-xs sm:text-sm rounded-xl transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  activeTab === 'indicacoes' 
                    ? 'bg-purple-600 text-white shadow-md' 
                    : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <span>🤝 Indicações</span>
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-6">

        {!currentUser.asaasLinked && (
          <div className="bg-purple-950/30 border border-purple-800/60 rounded-2xl p-6 text-center shadow-sm">
            <h3 className="text-purple-300 font-bold text-lg mb-2">Atenção: Vendas Bloqueadas!</h3>
            <p className="text-purple-200/80 text-sm mb-4">
              Para receber pelas vendas, abra sua conta Asaas e envie os documentos no cartão "Minha conta Asaas", no topo da página. O saque é analisado e pago na sua subconta Asaas.
            </p>
            <button 
              onClick={handleLinkAsaas}
              className="inline-block bg-purple-600 text-white font-bold py-3 px-6 rounded-xl shadow-md hover:bg-purple-700 transition"
            >
              Como liberar minha conta
            </button>
          </div>
        )}

        {/* R77: Confirmação de localização fixa do estabelecimento (precisão + conferência no Google Maps) */}
        <StoreGpsConfirmCard
          userId={currentUser.id}
          lat={currentUser.lat}
          lng={currentUser.lng}
          bairro={currentUser.bairro}
          cidade={currentUser.cidade}
          themeColor="purple"
          label="estabelecimento"
        />
        
        {/* Card de Divulgação e Cardápio Digital Próprio (Apenas Desktop - no mobile fica no menu do canto) */}
        <div className="hidden md:block">
          <StoreShareCard 
            storeId={currentUser.id} 
            storeName={currentUser.name} 
            role="loja" 
          />
        </div>

        {/* Aviso de Pedidos Ativos quando fora da aba Pedidos */}
        {batedeiraActiveOrders.length > 0 && activeTab !== 'pedidos' && (
          <button 
            onClick={() => setActiveTab('pedidos')}
            className="w-full bg-amber-500 hover:bg-amber-600 text-white font-bold p-3.5 rounded-2xl shadow-md flex items-center justify-between transition cursor-pointer active:scale-98 animate-pulse"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-xl">🚨</span>
              <span className="text-sm">Você tem {batedeiraActiveOrders.length} pedido(s) ativo(s) aguardando atendimento!</span>
            </div>
            <span className="bg-white text-amber-900 text-xs px-3 py-1.5 rounded-xl font-extrabold uppercase shadow-sm">Ver Pedidos →</span>
          </button>
        )}

        {activeTab === 'geral' && (
          <div className="space-y-5 animate-in fade-in zoom-in-95 duration-300">
            {/* 1. BARRA SUPERIOR INTEGRADA: STATUS OPERACIONAL & PARTICIPAÇÃO NO FRETE */}
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              {/* Status Aberta / Fechada */}
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/40 flex items-center justify-center shrink-0">
                  <Store size={18} className="text-purple-600 dark:text-purple-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-white">Status da Loja</h3>
                    <button
                      onClick={handleToggleStatus}
                      className={`px-3 py-1 rounded-full text-xs font-extrabold transition border flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                        !isAsaasApproved
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                          : isPaused
                            ? 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${!isAsaasApproved ? 'bg-amber-500' : (isPaused ? 'bg-red-500' : 'bg-emerald-500')}`} />
                      <span>{!isAsaasApproved ? 'Fechada (Cadastro Incompleto)' : (isPaused ? 'Fechada (Abrir)' : 'Aberta (Recebendo)')}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    {isPaused ? 'Sua loja está oculta para novos pedidos.' : 'Recebendo pedidos normalmente no app.'}
                  </p>
                </div>
              </div>

              {/* Participação no Frete Compacta e Direta */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2.5 pt-3 md:pt-0 border-t md:border-t-0 border-zinc-100 dark:border-zinc-800 w-full md:w-auto">
                <div className="flex items-center gap-1.5 shrink-0">
                  <Truck size={14} className="text-purple-600 dark:text-purple-400 shrink-0" />
                  <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">Frete pago pela loja:</span>
                  {Number(subsidyInput) > 0 ? (
                    <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-md border border-emerald-300/40">
                      {subsidyInput}%
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-md">
                      0%
                    </span>
                  )}
                </div>

                {/* Atalhos Rápidos */}
                <div className="flex items-center gap-1 flex-wrap">
                  {[0, 15, 25, 50, 100].map(pct => {
                    const isActive = Number(subsidyInput) === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => handleQuickSetSubsidy(pct)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-black transition cursor-pointer ${
                          isActive
                            ? 'bg-purple-600 text-white shadow-xs'
                            : 'bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700'
                        }`}
                      >
                        {pct}%
                      </button>
                    );
                  })}
                  <div className="flex items-center gap-1 ml-1">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={subsidyInput}
                      onChange={e => { subsidyDirtyRef.current = true; setSubsidyInput(e.target.value); }}
                      className="w-12 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-lg py-1 text-center font-black text-xs text-zinc-900 dark:text-white outline-none focus:border-purple-500"
                      title="Porcentagem livre de frete"
                    />
                    <span className="text-[11px] font-bold text-zinc-400">%</span>
                    <button
                      type="button"
                      onClick={handleSaveSubsidy}
                      className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold transition shadow-xs cursor-pointer active:scale-95"
                    >
                      Salvar
                    </button>
                  </div>
                </div>

                {subsidyFeedback && (
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                    <Check size={12} /> {subsidyFeedback}
                  </span>
                )}
              </div>
            </div>

            {/* R51: explicação de quem paga o frete */}
            <div className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
              lojaFretePct > 0
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50 text-emerald-900 dark:text-emerald-200'
                : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
            }`}>
              <p className="font-black text-sm mb-1">🚚 Frete pago pela loja: {lojaFretePct}%</p>
              {lojaFretePct >= 100 ? (
                <p>O cliente <strong>não paga frete</strong>. O valor do frete é <strong>descontado da sua venda</strong>, e o motoboy recebe o frete normalmente pelo app.</p>
              ) : lojaFretePct > 0 ? (
                <p>Você paga <strong>{lojaFretePct}% do frete</strong> e o cliente paga o restante (<strong>{100 - lojaFretePct}%</strong>). A sua parte é descontada da sua venda, e o motoboy recebe o frete cheio pelo app.</p>
              ) : (
                <p>O cliente paga <strong>100% do frete</strong>. Você não paga frete, e o motoboy recebe o frete pelo app.</p>
              )}
              {exemploFrete3km > 0 && (
                <p className="mt-1.5 font-bold">
                  Exemplo: entrega de 3 km = {formatMoney(exemploFrete3km)} de frete. Você paga {formatMoney(exemploFreteLoja)} e o cliente paga {formatMoney(exemploFreteCliente)}.
                </p>
              )}
              <p className="mt-1 text-[11px] opacity-75">A porcentagem vale para os próximos pedidos. O valor do frete segue a tabela da sua cidade.</p>
            </div>

            {/* 2. CARDÁPIO BASE DE AÇAÍ (1 LITRO & CONGELADO P/ VIAGEM) */}
            <div className="bg-white dark:bg-zinc-900 p-5 sm:p-6 rounded-2xl shadow-sm border border-zinc-200 dark:border-zinc-800 flex flex-col gap-4">
              <div className="flex justify-between items-center pb-2 border-b border-zinc-100 dark:border-zinc-800">
                <div>
                  <h3 className="font-extrabold text-base sm:text-lg text-zinc-900 dark:text-white tracking-tight">
                    Cardápio Base de Açaí (Fresco & Congelado p/ Viagem)
                  </h3>
                  <p className="text-xs text-zinc-500">Controle preço direto, disponibilidade e foto de cada ponto de açaí.</p>
                </div>
                <span className="text-xs font-bold text-zinc-400">5 tipos oficiais</span>
              </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {(['popular', 'medio', 'grosso', 'branco', 'congelado'] as const).map((tipo) => {
                    const label = tipo === 'popular' ? 'Açaí Popular' : tipo === 'medio' ? 'Açaí Médio' : tipo === 'grosso' ? 'Açaí Grosso' : tipo === 'branco' ? 'Açaí Branco' : 'Açaí Congelado';
                    const subLabel = tipo === 'congelado' ? 'P/ Viagem' : '1 Litro';
                    const price = prices[tipo] || (tipo === 'popular' ? 20 : tipo === 'medio' ? 26 : tipo === 'grosso' ? 35 : tipo === 'branco' ? 38 : 30);
                    const isAvailable = currentUser?.availabilityB2C?.[tipo] !== false;
                    const photo = currentUser?.imagesB2C?.[tipo];
                    const isEditingThis = editingInlineType === tipo;

                    return (
                      <div 
                        key={tipo} 
                        className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between ${
                          isAvailable 
                            ? 'bg-purple-50/50 dark:bg-purple-950/20 border-purple-200 dark:border-purple-800/60' 
                            : 'bg-zinc-100/70 dark:bg-zinc-900/40 border-zinc-200 dark:border-zinc-800 opacity-70'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 mb-2.5">
                          <div 
                            onClick={() => setPhotoModalData({
                              open: true,
                              title: `Foto do ${label}`,
                              category: 'acai',
                              currentUrl: photo,
                              onSelect: (url) => {
                                if (currentUser) store.updateAcaiImage(currentUser.id, tipo, url);
                              }
                            })}
                            className="w-12 h-12 rounded-lg bg-purple-200 dark:bg-purple-900 overflow-hidden shrink-0 cursor-pointer border border-purple-300 dark:border-purple-700 relative group"
                            title="Clique para alterar foto"
                          >
                            {photo ? (
                              <img src={photo} alt={label} className="w-full h-full object-cover group-hover:scale-105 transition" />
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center text-purple-700 dark:text-purple-300 text-xs font-bold">
                                <span>📸</span>
                                <span className="text-[8px]">Foto</span>
                              </div>
                            )}
                            <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white text-[10px] font-bold">
                              ✏️
                            </div>
                          </div>

                          <div className="flex-1 min-w-0">
                            <p className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-white truncate">{label}</p>
                            
                            {/* PREÇO COM EDIÇÃO INLINE OU DISPLAY */}
                            {isEditingThis ? (
                              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                <span className="text-xs font-extrabold text-zinc-500">R$</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  autoFocus
                                  value={inlinePriceInput}
                                  onChange={e => setInlinePriceInput(e.target.value)}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') handleSaveInlinePrice(tipo);
                                    if (e.key === 'Escape') setEditingInlineType(null);
                                  }}
                                  className="w-20 bg-white dark:bg-zinc-900 border-2 border-purple-500 rounded-xl px-2 py-1 text-sm font-black text-zinc-900 dark:text-white outline-none shadow-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveInlinePrice(tipo)}
                                  className="w-8 h-8 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center justify-center font-black shadow-sm cursor-pointer active:scale-95 shrink-0"
                                  title="Confirmar Preço"
                                >
                                  <Check size={16} strokeWidth={3} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingInlineType(null)}
                                  className="w-8 h-8 bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 text-zinc-700 dark:text-zinc-200 rounded-xl flex items-center justify-center font-black cursor-pointer active:scale-95 shrink-0"
                                  title="Cancelar"
                                >
                                  <X size={16} strokeWidth={3} />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 mt-0.5">
                                <span 
                                  onClick={() => handleStartInlineEdit(tipo, price)}
                                  className="text-base sm:text-lg font-black text-zinc-950 dark:text-white tracking-tight cursor-pointer hover:text-purple-600 dark:hover:text-purple-400 transition"
                                  title="Clique para alterar preço"
                                >
                                  R$ {price.toFixed(2)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleStartInlineEdit(tipo, price)}
                                  className="p-1.5 px-2 bg-purple-100 hover:bg-purple-200 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 rounded-lg text-xs font-black transition cursor-pointer active:scale-95 flex items-center gap-1 shadow-2xs"
                                  title="Editar este preço"
                                >
                                  <span>✏️</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Rodapé do Card do Açaí: Apenas Status Limpo (A foto é alterada clicando na foto à esquerda) */}
                        <div className="pt-2 border-t border-purple-100 dark:border-purple-900/40">
                          <button
                            type="button"
                            onClick={() => {
                              if (currentUser) store.toggleAcaiAvailability(currentUser.id, tipo);
                            }}
                            className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border shadow-xs cursor-pointer active:scale-95 ${
                              isAvailable
                                ? 'bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600'
                                : 'bg-red-500 hover:bg-red-600 text-white border-red-600'
                            }`}
                          >
                            {isAvailable ? '🟢 Disponível' : '🔴 Esgotado'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
            </div>

            {/* PRODUTOS EXTRAS & ADICIONAIS - VISÃO TOTALMENTE LARGA E AMPLA */}
            <div className="bg-white dark:bg-zinc-900 p-5 sm:p-6 rounded-2xl shadow-sm border border-zinc-200 dark:border-zinc-800 flex flex-col gap-4">
              {/* Header com Totais e Ações Rápidas */}
              <div className="border-b border-zinc-100 dark:border-zinc-800 pb-3 flex flex-col sm:flex-row justify-between sm:items-center gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">📦</span>
                    <h3 className="font-extrabold text-zinc-900 dark:text-zinc-100 text-base sm:text-lg uppercase tracking-tight">
                      Produtos Extras & Cardápio Completo
                    </h3>
                    <span className="bg-purple-100 dark:bg-purple-900/60 text-purple-700 dark:text-purple-300 font-black text-xs px-2.5 py-0.5 rounded-full">
                      {(currentUser?.products || []).length} { (currentUser?.products || []).length === 1 ? 'item' : 'itens' }
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
                    Farinhas, acompanhamentos, churrasco, carnes, bebidas e porções com controle de estoque e fotos.
                  </p>
                </div>

                {/* Ações e Botão Novo Produto */}
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  {(currentUser?.products?.length || 0) > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleBulkToggleExtras(true)}
                        className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 text-xs font-bold flex items-center gap-1.5 transition shadow-xs active:scale-95"
                        title="Marcar todos os produtos extras como disponíveis"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Todos Disponíveis
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkToggleExtras(false)}
                        className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 hover:bg-red-100 text-xs font-bold flex items-center gap-1.5 transition shadow-xs active:scale-95"
                        title="Pausar todos os extras (ex: ao encerrar estoque)"
                      >
                        <XCircle className="w-4 h-4" />
                        Todos Esgotados
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowAddExtraForm(prev => !prev)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95 ${
                      showAddExtraForm
                        ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-300'
                        : 'bg-purple-600 hover:bg-purple-700 text-white'
                    }`}
                  >
                    {showAddExtraForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    <span>{showAddExtraForm ? 'Fechar Cadastro' : '+ Novo Produto'}</span>
                  </button>
                </div>
              </div>

              {/* Bloco Retrátil: Presets + Formulário de Cadastro */}
              {showAddExtraForm && (
                <div className="space-y-3 animate-in fade-in slide-in-from-top-2 duration-200">
              {/* Sugestões Rápidas de 1 Clique (Preset Chips) */}
              <div className="bg-gradient-to-br from-purple-50/80 via-indigo-50/40 to-pink-50/30 dark:from-purple-950/40 dark:via-zinc-900 dark:to-zinc-950 p-4 rounded-2xl border border-purple-100 dark:border-purple-900/50">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 mb-3">
                  <span className="text-xs font-black text-purple-900 dark:text-purple-300 uppercase flex items-center gap-1.5 tracking-wider shrink-0">
                    <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                    Adicionar Rápido com 1 Clique (Sugestões Regionais)
                  </span>

                  {/* Tabs de Categoria dos Presets */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {QUICK_EXTRAS_CATEGORIES.map(cat => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setExtraPresetCategory(cat.id as any)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer shrink-0 ${
                          extraPresetCategory === cat.id
                            ? 'bg-purple-600 text-white shadow-xs'
                            : 'bg-white/90 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-purple-100 dark:hover:bg-zinc-700 border border-zinc-200/70 dark:border-zinc-700'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Chips de Produtos Pré-definidos */}
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-1">
                  {QUICK_EXTRAS_PRESETS.filter(p => p.category === extraPresetCategory).map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setNewProductName(preset.name);
                        setNewProductPrice(preset.price.toString());
                        setNewProductDesc(preset.description || '');
                      }}
                      className="group flex items-center gap-2 bg-white dark:bg-zinc-800 hover:bg-purple-50 dark:hover:bg-purple-950/60 border border-purple-200/90 dark:border-purple-800/60 hover:border-purple-400 px-3 py-2 rounded-xl text-xs font-bold text-zinc-800 dark:text-zinc-200 transition shadow-xs hover:shadow-sm cursor-pointer active:scale-95"
                      title={`Clique para preencher "${preset.name}" por R$ ${preset.price.toFixed(2)}: ${preset.description || ''}`}
                    >
                      <span className="text-base">{preset.icon}</span>
                      <span>{preset.name}</span>
                      <span className="font-black text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-900/60 px-2 py-0.5 rounded-md text-[11px]">
                        R$ {preset.price.toFixed(2)}
                      </span>
                      <span className="text-purple-600 text-[11px] font-black opacity-60 group-hover:opacity-100">
                        ⚡
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Form de Cadastro Amplo */}
              <form 
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddProduct();
                }}
                className="bg-zinc-50 dark:bg-zinc-950/80 p-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex flex-col gap-2.5"
              >
                <div className="flex flex-col sm:flex-row gap-2.5 items-center w-full">
                  <button
                    type="button"
                    onClick={() => setPhotoModalData({
                      open: true,
                      title: 'Foto do Produto Extra',
                      category: 'adicional',
                      currentUrl: newProductImage,
                      onSelect: (url) => setNewProductImage(url)
                    })}
                    className="w-full sm:w-12 h-12 rounded-xl bg-purple-100 dark:bg-purple-900/60 hover:bg-purple-200 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0 border border-purple-300 dark:border-purple-700 transition"
                    title="Escolher Foto do Produto"
                  >
                    {newProductImage ? (
                      <img src={newProductImage} alt="Foto" className="w-full h-full object-cover rounded-xl" />
                    ) : (
                      <span className="text-lg">📸</span>
                    )}
                  </button>
                  <div className="relative flex-1 w-full">
                    <input 
                      type="text" 
                      placeholder="Nome do produto extra (ex: Churrasco Misto, Farinha de Tapioca...)" 
                      value={newProductName} 
                      onChange={e => setNewProductName(e.target.value)} 
                      className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-xl py-3 px-3.5 text-xs sm:text-sm outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 font-medium" 
                    />
                    {newProductName && (
                      <button
                        type="button"
                        onClick={() => setNewProductName('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 text-xs"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <div className="relative w-full sm:w-36">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 text-xs sm:text-sm font-bold">R$</span>
                    <input 
                      type="number" 
                      step="0.01" 
                      placeholder="0,00" 
                      value={newProductPrice} 
                      onChange={e => setNewProductPrice(e.target.value)} 
                      className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-xl py-3 pl-9 pr-3 text-xs sm:text-sm outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 font-bold" 
                    />
                  </div>
                  <button 
                    type="submit"
                    disabled={!newProductName.trim() || !newProductPrice}
                    className="w-full sm:w-auto bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black px-6 py-3 rounded-xl text-xs sm:text-sm transition shrink-0 shadow-sm flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Cadastrar Produto
                  </button>
                </div>
                <div className="w-full">
                  <input
                    type="text"
                    placeholder="Descrição / Detalhes (ex: Lata 350ml bem gelada, Porção 300g...)"
                    value={newProductDesc}
                    onChange={e => setNewProductDesc(e.target.value)}
                    className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-xl py-2 px-3.5 text-xs outline-none focus:border-purple-500 font-normal text-zinc-700 dark:text-zinc-300"
                  />
                </div>

                {/* Campo de Marcas / Variedades */}
                <div className="w-full bg-white dark:bg-zinc-900 p-3 rounded-xl border border-dashed border-purple-200 dark:border-purple-800/60 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <label className="text-xs font-black text-purple-900 dark:text-purple-300 flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-purple-600" />
                      Variedade de Marcas disponíveis (Opcional):
                    </label>
                    <span className="text-[10px] text-zinc-500 font-medium">
                      O cliente escolherá uma dessas marcas ao pedir
                    </span>
                  </div>

                  <input
                    type="text"
                    placeholder="Digite as marcas separadas por vírgula (ex: Brahma, Skol, Heineken, Amstel)"
                    value={newProductBrands}
                    onChange={e => setNewProductBrands(e.target.value)}
                    className="w-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-950 rounded-lg py-2 px-3 text-xs outline-none focus:border-purple-500 font-medium text-zinc-800 dark:text-zinc-200"
                  />

                  {/* Sugestões Rápidas de Marcas ao digitar nomes de bebidas */}
                  {/cerveja|lata/i.test(newProductName) && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                      <span className="text-[10px] font-bold text-zinc-500 shrink-0">Adicionar marcas de cerveja:</span>
                      {['Brahma', 'Skol', 'Heineken', 'Amstel', 'Budweiser', 'Corona', 'Antarctica', 'Eisenbahn'].map(b => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => {
                            const cur = newProductBrands ? newProductBrands.split(',').map(s => s.trim()).filter(Boolean) : [];
                            if (!cur.includes(b)) {
                              setNewProductBrands([...cur, b].join(', '));
                            }
                          }}
                          className="text-[10px] font-bold bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 px-2 py-0.5 rounded-md cursor-pointer transition active:scale-95"
                        >
                          + {b}
                        </button>
                      ))}
                    </div>
                  )}

                  {/refrigerante|refr|refri/i.test(newProductName) && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                      <span className="text-[10px] font-bold text-zinc-500 shrink-0">Adicionar refrigerantes:</span>
                      {['Coca-Cola', 'Guaraná Antarctica', 'Fanta Laranja', 'Fanta Uva', 'Sprite', 'Pepsi'].map(b => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => {
                            const cur = newProductBrands ? newProductBrands.split(',').map(s => s.trim()).filter(Boolean) : [];
                            if (!cur.includes(b)) {
                              setNewProductBrands([...cur, b].join(', '));
                            }
                          }}
                          className="text-[10px] font-bold bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/50 text-purple-800 dark:text-purple-300 border border-purple-300 dark:border-purple-700 px-2 py-0.5 rounded-md cursor-pointer transition active:scale-95"
                        >
                          + {b}
                        </button>
                      ))}
                    </div>
                  )}

                  {/agua|água/i.test(newProductName) && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                      <span className="text-[10px] font-bold text-zinc-500 shrink-0">Adicionar tipos de água:</span>
                      {['Sem Gás', 'Com Gás', 'Indaiá', 'Crystal', 'Minalba'].map(b => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => {
                            const cur = newProductBrands ? newProductBrands.split(',').map(s => s.trim()).filter(Boolean) : [];
                            if (!cur.includes(b)) {
                              setNewProductBrands([...cur, b].join(', '));
                            }
                          }}
                          className="text-[10px] font-bold bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-950/50 text-cyan-800 dark:text-cyan-300 border border-cyan-300 dark:border-cyan-700 px-2 py-0.5 rounded-md cursor-pointer transition active:scale-95"
                        >
                          + {b}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </form>
                </div>
              )}

              {/* Barra de Busca e Filtros de Status */}
              <div className="flex flex-col sm:flex-row gap-2.5 justify-between items-center bg-zinc-50 dark:bg-zinc-950/40 p-2.5 rounded-2xl border border-zinc-100 dark:border-zinc-800">
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    placeholder="Buscar nos seus produtos extras..."
                    value={extraSearchQuery}
                    onChange={(e) => setExtraSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs sm:text-sm outline-none focus:border-purple-500"
                  />
                  {extraSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setExtraSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 text-xs"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setExtraFilterStatus('all')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      extraFilterStatus === 'all'
                        ? 'bg-zinc-800 text-white dark:bg-zinc-100 dark:text-zinc-900 shadow-xs'
                        : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    Todos ({(currentUser?.products || []).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtraFilterStatus('available')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      extraFilterStatus === 'available'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 border border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    🟢 Disponíveis ({(currentUser?.products || []).filter((p: any) => p.isAvailable !== false).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtraFilterStatus('unavailable')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      extraFilterStatus === 'unavailable'
                        ? 'bg-red-600 text-white shadow-xs'
                        : 'bg-white dark:bg-zinc-900 text-red-700 dark:text-red-400 border border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    🔴 Esgotados ({(currentUser?.products || []).filter((p: any) => p.isAvailable === false).length})
                  </button>
                </div>
              </div>

              {/* Grid de Cards de Produtos Extras (Visão Ampla e Larga) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 max-h-[580px] overflow-y-auto pr-1">
                {[...(currentUser?.products || [])]
                  .filter((p: any) => {
                    if (extraFilterStatus === 'available' && p.isAvailable === false) return false;
                    if (extraFilterStatus === 'unavailable' && p.isAvailable !== false) return false;
                    if (extraSearchQuery.trim()) {
                      const q = extraSearchQuery.toLowerCase().trim();
                      return p.name.toLowerCase().includes(q);
                    }
                    return true;
                  })
                  .sort((a: any, b: any) => ((b.isAvailable !== false ? 1 : 0) - (a.isAvailable !== false ? 1 : 0)))
                  .map((p: any) => {
                    const isAvail = p.isAvailable !== false;
                    const isEditingExtraThis = editingExtraPriceId === p.id;
                    return (
                      <div 
                        key={p.id} 
                        className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                          isAvail
                            ? 'bg-purple-50/50 dark:bg-purple-950/20 border-purple-200 dark:border-purple-800/60'
                            : 'bg-zinc-100/70 dark:bg-zinc-900/40 border-zinc-200 dark:border-zinc-800 opacity-70'
                        }`}
                      >
                        {/* Topo do Card: Foto + Nome + Preço */}
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div 
                            onClick={() => setPhotoModalData({
                              open: true,
                              title: `Foto de ${p.name}`,
                              category: 'adicional',
                              currentUrl: p.imageUrl,
                              onSelect: (url) => {
                                if (currentUser) store.updateProduct(currentUser.id, p.id, { imageUrl: url });
                              }
                            })}
                            className="w-12 h-12 rounded-lg bg-purple-200 dark:bg-purple-900 overflow-hidden shrink-0 border border-purple-300 dark:border-purple-700 cursor-pointer flex items-center justify-center relative group"
                            title="Clique para alterar foto"
                          >
                            {p.imageUrl ? (
                              <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover group-hover:scale-105 transition" />
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center text-purple-700 dark:text-purple-300 text-xs font-bold">
                                <span>📸</span>
                                <span className="text-[8px]">Foto</span>
                              </div>
                            )}
                            <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white text-xs font-bold">
                              ✏️
                            </div>
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className={`font-extrabold text-sm sm:text-base leading-tight line-clamp-2 ${isAvail ? 'text-zinc-900 dark:text-white' : 'text-zinc-400 line-through'}`} title={p.name}>
                              {p.name}
                            </p>

                            {/* PREÇO COM EDIÇÃO INLINE IDÊNTICA AO AÇAÍ */}
                            {isEditingExtraThis ? (
                              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                <span className="text-xs font-extrabold text-zinc-500">R$</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  autoFocus
                                  value={inlineExtraPriceInput}
                                  onChange={e => setInlineExtraPriceInput(e.target.value)}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') handleSaveExtraInlinePrice(p.id);
                                    if (e.key === 'Escape') setEditingExtraPriceId(null);
                                  }}
                                  className="w-20 bg-white dark:bg-zinc-900 border-2 border-purple-500 rounded-xl px-2 py-1 text-sm font-black text-zinc-900 dark:text-white outline-none shadow-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveExtraInlinePrice(p.id)}
                                  className="w-8 h-8 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center justify-center font-black shadow-sm cursor-pointer active:scale-95 shrink-0"
                                  title="Confirmar Preço"
                                >
                                  <Check size={16} strokeWidth={3} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingExtraPriceId(null)}
                                  className="w-8 h-8 bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 text-zinc-700 dark:text-zinc-200 rounded-xl flex items-center justify-center font-black cursor-pointer active:scale-95 shrink-0"
                                  title="Cancelar"
                                >
                                  <X size={16} strokeWidth={3} />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 mt-0.5">
                                <span 
                                  onClick={() => handleStartExtraInlineEdit(p.id, p.price)}
                                  className="text-base sm:text-lg font-black text-zinc-950 dark:text-white tracking-tight cursor-pointer hover:text-purple-600 dark:hover:text-purple-400 transition"
                                  title="Clique para alterar preço"
                                >
                                  R$ {p.price.toFixed(2)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleStartExtraInlineEdit(p.id, p.price)}
                                  className="p-1.5 px-2 bg-purple-100 hover:bg-purple-200 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 rounded-lg text-xs font-black transition cursor-pointer active:scale-95 flex items-center gap-1 shadow-2xs"
                                  title="Editar este preço"
                                >
                                  <span>✏️</span>
                                </button>
                              </div>
                            )}

                            {p.description && (
                              <p className="text-[11px] text-zinc-700 dark:text-zinc-300 line-clamp-1 mt-1 leading-snug" title={p.description}>
                                📝 {p.description}
                              </p>
                            )}
                            {p.complements && p.complements.length > 0 && (
                              <div className="mt-1 flex items-center gap-1">
                                <span className="text-[10px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded-md border border-amber-200 dark:border-amber-800 flex items-center gap-1">
                                  🍽️ {p.complements.length} grupo(s)
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Rodapé do Card: Switch de Disponibilidade + Botões de Ação */}
                        <div className="flex items-center justify-between pt-2 border-t border-purple-100 dark:border-purple-900/40 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (currentUser) store.toggleProductAvailability(currentUser.id, p.id);
                            }}
                            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border shadow-xs cursor-pointer active:scale-95 ${
                              isAvail
                                ? 'bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600'
                                : 'bg-red-500 hover:bg-red-600 text-white border-red-600'
                            }`}
                          >
                            {isAvail ? '🟢 Disponível' : '🔴 Esgotado'}
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button 
                              type="button"
                              onClick={() => handleOpenEditProduct(p)} 
                              className="px-2.5 py-2 bg-purple-100 dark:bg-purple-900/50 text-purple-800 dark:text-white hover:bg-purple-200 dark:hover:bg-purple-800/60 rounded-xl border border-purple-200 dark:border-purple-700/60 text-xs font-bold transition shadow-xs cursor-pointer active:scale-95 flex items-center gap-1" 
                              title="Configurar opções e complementos"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span className="text-[11px]">Opções</span>
                            </button>
                            <button 
                              type="button"
                              onClick={() => { if (confirm(`Deseja excluir "${p.name}"?`)) store.removeProduct(currentUser.id, p.id); }} 
                              className="text-red-600 dark:text-red-300 hover:text-red-700 p-2 bg-red-50 dark:bg-red-900/40 rounded-xl border border-red-200 dark:border-red-800/60 transition shadow-xs cursor-pointer active:scale-95" 
                              title="Excluir produto"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>

              {(!currentUser?.products || currentUser.products.length === 0) && (
                <div className="text-center py-10 text-zinc-400 bg-zinc-50/50 dark:bg-zinc-950/30 rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800">
                  <p className="text-3xl mb-2">🧺</p>
                  <p className="text-sm font-bold text-zinc-600 dark:text-zinc-300">Nenhum produto extra cadastrado ainda.</p>
                  <p className="text-xs text-purple-600 dark:text-purple-400 mt-1 font-semibold">Clique nos botões de 1 clique acima para adicionar rapidamente Farinhas, Churrascos, Bebidas e Porções!</p>
                </div>
              )}
            </div>
          </div>
        )}
          
        {activeTab === 'abastecimento' && (
          <div className="space-y-6 animate-in fade-in zoom-in-95 duration-300">
            {/* Header com Contexto */}
            <div className="bg-gradient-to-r from-emerald-900 via-zinc-900 to-teal-950 rounded-2xl p-5 text-white shadow-lg border border-emerald-500/30 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🌿</span>
                  <h3 className="font-extrabold text-lg text-white">Abastecimento B2B & Fornecedores</h3>
                </div>
                <p className="text-emerald-200 text-xs mt-1">
                  Compre Paneiros/Latas de Frutos In Natura e Insumos direto de portos, cooperativas e produtores cadastrados.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {bestMarketPrice > 0 && (
                  <span className="bg-emerald-400/20 border border-emerald-300/30 text-emerald-200 text-xs px-3 py-1.5 rounded-full font-bold">
                    🔥 Menor cotação: {formatMoney(bestMarketPrice)}/lata
                  </span>
                )}
                <span className="bg-emerald-500/30 border border-emerald-400/30 text-emerald-100 text-xs px-3 py-1.5 rounded-full font-bold self-start sm:self-auto shrink-0">
                  {allFornecedores.length} {allFornecedores.length === 1 ? 'Fornecedor' : 'Fornecedores'}
                </span>
              </div>
            </div>

            {/* Logística Reversa (Descarte do Caroço de Açaí) - Caçamba */}
            {renderCacambaCard('abastecimento')}

            {selectedFornecedorId && store.users?.[selectedFornecedorId] ? (() => {
              const selForn = store.users[selectedFornecedorId];
              const { freteTotal, freteLoja, subsidy, dist } = calcFreteB2B(selForn.id);
              const isCartForn = cart.storeId === selForn.id && b2bCartItems.length > 0;
              const isPaused = fornIndisponivel(selForn);
              const defaultB2BImage = 'https://images.unsplash.com/photo-1628557044797-f21a177c37ec?auto=format&fit=crop&w=400&q=80';

              return (
                <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 shadow-sm border border-emerald-200 dark:border-emerald-900/40 mb-6">
                  {/* Topo do Fornecedor Selecionado */}
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-4 mb-4">
                    <div className="flex items-center gap-3">
                      <span className="text-4xl bg-emerald-50 dark:bg-emerald-950/50 p-2 rounded-2xl border border-emerald-200 dark:border-emerald-800/50">
                        {selForn.icon || '🏭'}
                      </span>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">
                            🏭 Fornecedor Selecionado
                          </span>
                          <span className="text-[10px] bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 border border-teal-200 dark:border-teal-800 px-2 py-0.5 rounded-full font-bold">
                            🌿 Fruto Fresco do Dia
                          </span>
                        </div>
                        <h3 className="text-xl font-extrabold text-zinc-900 dark:text-white leading-tight mt-0.5">
                          {selForn.name}
                        </h3>
                        <p className="text-xs text-zinc-500">
                          📍 Bairro: {selForn.bairro || 'Central'} • {selForn.cidade || currentUser?.cidade || 'Região'} ★ 4.9
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
                      <button 
                        onClick={() => {
                          const fornOk = isValidCoord(selForn?.lat, selForn?.lng) && !isDefaultFallbackCoord(selForn?.lat, selForn?.lng);
                          const lojaOk = isValidCoord(currentUser?.lat, currentUser?.lng) && !isDefaultFallbackCoord(currentUser?.lat, currentUser?.lng);
                          setMapModal({
                            open: true,
                            orderId: null,
                            origem: {
                              lat: fornOk ? selForn.lat! : 0,
                              lng: fornOk ? selForn.lng! : 0,
                              name: selForn.name || 'Fornecedor',
                              address: selForn.endereco,
                              bairro: selForn.bairro,
                              cidade: selForn.cidade,
                            },
                            destino: {
                              lat: lojaOk ? currentUser.lat! : 0,
                              lng: lojaOk ? currentUser.lng! : 0,
                              name: currentUser.name || 'Sua Loja',
                              address: currentUser.endereco,
                              bairro: currentUser.bairro,
                              cidade: currentUser.cidade,
                            },
                            origemUserId: selForn.id,
                            destinoUserId: currentUser.id,
                            motorista: null,
                            orderDistanceKm: dist,
                          });
                        }} 
                        className="text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 px-3 py-2 rounded-xl transition border border-blue-200 dark:border-blue-800 flex items-center gap-1 shadow-xs"
                      >
                        🗺️ Rota: {dist.toFixed(1)} km
                      </button>

                      <button 
                        onClick={() => setSelectedFornecedorId(null)}
                        className="text-xs bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 hover:dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold px-3 py-2 rounded-xl transition cursor-pointer"
                      >
                        ⬅️ Ver Todos os Fornecedores
                      </button>
                    </div>
                  </div>

                  {isPaused && (
                    <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 p-3.5 rounded-xl mb-4 flex items-center gap-2.5 text-red-700 dark:text-red-300 text-xs font-bold shadow-xs">
                      <span className="text-base">⛔</span>
                      {fornAguardandoConta(selForn) ? (<span>Este fornecedor está <strong>concluindo o cadastro</strong> e ainda não recebe pedidos de abastecimento.</span>) : (<span>Este fornecedor está <strong>fechado/pausado no momento</strong> e não está recebendo pedidos de abastecimento.</span>)}
                    </div>
                  )}

                  <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3 rounded-xl mb-4 border border-emerald-100 dark:border-emerald-900/30 flex justify-between items-center text-xs text-emerald-900 dark:text-emerald-300 font-medium">
                    <span>Frete Caminhão/Caçamba: <strong>{formatMoney(freteLoja)}</strong></span>
                    {subsidy > 0 && <span className="bg-orange-100 text-orange-800 font-bold px-2 py-0.5 rounded text-[10px] uppercase">Fornecedor Paga {subsidy}%</span>}
                  </div>

                  {isCartForn && (
                    <div className="bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 p-3 rounded-xl flex items-center justify-between gap-2 text-xs font-bold mb-4">
                      <span className="text-emerald-900 dark:text-emerald-300">
                        🛒 Você tem {b2bCartTotalQuantity} item(ns) no carrinho deste fornecedor ({formatMoney(b2bCartItemsTotal)})
                      </span>
                      <button 
                        onClick={() => setB2bCheckoutModalOpen(true)} 
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold px-3.5 py-1.5 rounded-lg shadow transition shrink-0"
                      >
                        Finalizar Pedido B2B
                      </button>
                    </div>
                  )}

                  <h4 className="font-bold text-sm text-zinc-700 dark:text-zinc-300 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                    📦 Catálogo de Matéria-Prima & Insumos
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                    {(() => {
                      const isLataAvail = selForn.availabilityB2B?.lata !== false;
                      const lataPhoto = selForn.imagesB2B?.lata || defaultB2BImage;
                      const priceLata = selForn.priceB2B || 140;

                      const b2bItems = [
                        {
                          id: 'lata',
                          name: 'Paneiro / Lata de Açaí Fruto',
                          desc: 'Frutos in natura em caroço',
                          price: priceLata,
                          unit: '/ lata',
                          isAvail: isLataAvail,
                          photo: lataPhoto,
                          emoji: '🌴'
                        },
                        ...(selForn.products || []).map((p: any) => ({
                          id: p.id,
                          name: p.name,
                          desc: 'Insumo / Produto B2B',
                          price: p.price,
                          unit: '',
                          isAvail: p.isAvailable !== false,
                          photo: p.imageUrl,
                          emoji: '📦'
                        }))
                      ].sort((a: any, b: any) => (b.isAvail ? 1 : 0) - (a.isAvail ? 1 : 0));

                      return b2bItems.map((item: any) => {
                        const canOrder = item.isAvail && !isPaused;
                        return (
                        <div key={item.id} className={`p-3.5 rounded-2xl border transition-all flex justify-between items-center gap-3 ${
                          canOrder 
                            ? 'bg-white dark:bg-zinc-900 border-emerald-200 dark:border-emerald-800 shadow-sm' 
                            : 'bg-zinc-100/80 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 opacity-60'
                        }`}>
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-14 h-14 rounded-xl bg-emerald-100 dark:bg-emerald-950 overflow-hidden shrink-0 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center">
                              {item.photo ? (
                                <img src={item.photo} alt={item.name} className="w-full h-full object-cover" />
                              ) : (
                                <span className="text-2xl">{item.emoji}</span>
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="font-extrabold text-zinc-950 dark:text-white text-base sm:text-lg leading-tight truncate">{item.name}</p>
                                {!item.isAvail && <span className="text-[9px] bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400 font-extrabold px-1.5 py-0.5 rounded uppercase">Esgotado</span>}
                                {isPaused && <span className="text-[9px] bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400 font-extrabold px-1.5 py-0.5 rounded uppercase">{fornAguardandoConta(selForn) ? 'Em breve' : 'Fechado'}</span>}
                              </div>
                              <p className="text-[11px] text-zinc-500 font-medium">{item.desc}</p>
                              <p className="text-base sm:text-lg font-black text-zinc-950 dark:text-white mt-0.5 tracking-tight">{formatMoney(item.price)} {item.unit && <span className="text-xs font-normal text-zinc-400">{item.unit}</span>}</p>
                            </div>
                          </div>
                          {canOrder ? (
                            <button 
                              onClick={() => {
                                if (cart.storeId && cart.storeId !== selForn.id && cart.items.length > 0) {
                                  const fornAtualNome = store.users?.[cart.storeId]?.name || 'outro fornecedor';
                                  if (!confirm(`⚠️ Seu carrinho possui itens do fornecedor "${fornAtualNome}". Você só pode comprar de um fornecedor por vez.\n\nDeseja limpar o carrinho anterior e adicionar os itens de "${selForn.name}"?`)) {
                                    return;
                                  }
                                  clearCart();
                                }
                                setProductSelectModalB2B({
                                  open: true,
                                  fornId: selForn.id,
                                  productId: item.id,
                                  name: item.name,
                                  price: item.price,
                                  imageUrl: item.photo,
                                  quantity: 1
                                });
                              }}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition shadow shrink-0 active:scale-95 cursor-pointer"
                            >
                              + Adicionar
                            </button>
                          ) : (
                            <span className="text-[10px] font-bold text-zinc-400 bg-zinc-200 dark:bg-zinc-800 px-2.5 py-1.5 rounded-lg shrink-0">
                              {fornAguardandoConta(selForn) ? 'Em breve' : isPaused ? 'Fornecedor Fechado' : 'Esgotado'}
                            </span>
                          )}
                        </div>
                      );
                      });
                    })()}
                  </div>
                </div>
              );
            })() : (
              <>
                {/* Barra de Busca & Filtros Rápidos B2B */}
                <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 shadow-sm space-y-3">
                  <div className="relative flex items-center">
                    <span className="absolute left-3.5 text-zinc-400 text-base">🔍</span>
                    <input
                      type="text"
                      placeholder="Buscar fornecedor por nome, bairro, cidade ou insumos..."
                      value={b2bSearchQuery}
                      onChange={(e) => {
                        setB2bSearchQuery(e.target.value);
                        setB2bVisibleLimit(12);
                      }}
                      className="w-full pl-10 pr-10 py-2.5 bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                    />
                    {b2bSearchQuery && (
                      <button
                        onClick={() => {
                          setB2bSearchQuery('');
                          setB2bVisibleLimit(12);
                        }}
                        className="absolute right-3 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-1 text-xs"
                        title="Limpar busca"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  {/* Chips de Filtragem e Ordenação B2B */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs scrollbar-none">
                    <button
                      onClick={() => { setB2bSortFilter('all'); setB2bVisibleLimit(12); }}
                      className={`px-3 py-1.5 rounded-full font-bold whitespace-nowrap transition-all border ${
                        b2bSortFilter === 'all'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      🏢 Todos ({countAllFornecedores})
                    </button>
                    <button
                      onClick={() => { setB2bSortFilter('open'); setB2bVisibleLimit(12); }}
                      className={`px-3 py-1.5 rounded-full font-bold whitespace-nowrap transition-all border ${
                        b2bSortFilter === 'open'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      🟢 Abertos Agora ({countOpenFornecedores})
                    </button>
                    <button
                      onClick={() => { setB2bSortFilter('lowest_price'); setB2bVisibleLimit(12); }}
                      className={`px-3 py-1.5 rounded-full font-bold whitespace-nowrap transition-all border ${
                        b2bSortFilter === 'lowest_price'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      💲 Menor Preço da Lata
                    </button>
                    <button
                      onClick={() => { setB2bSortFilter('nearest'); setB2bVisibleLimit(12); }}
                      className={`px-3 py-1.5 rounded-full font-bold whitespace-nowrap transition-all border ${
                        b2bSortFilter === 'nearest'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      📍 Mais Próximos
                    </button>
                    <button
                      onClick={() => { setB2bSortFilter('subsidy'); setB2bVisibleLimit(12); }}
                      className={`px-3 py-1.5 rounded-full font-bold whitespace-nowrap transition-all border ${
                        b2bSortFilter === 'subsidy'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      ⚡ Frete Promocional ({countSubsidizedFornecedores})
                    </button>
                    <button
                      onClick={() => { setB2bSortFilter('has_stock'); setB2bVisibleLimit(12); }}
                      className={`px-3 py-1.5 rounded-full font-bold whitespace-nowrap transition-all border ${
                        b2bSortFilter === 'has_stock'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      📦 Com Fruto Disponível ({countStockFornecedores})
                    </button>
                  </div>

                  {(b2bSearchQuery || b2bSortFilter !== 'all') && (
                    <div className="text-xs text-zinc-500 flex items-center justify-between pt-1 border-t border-zinc-100 dark:border-zinc-800">
                      <span>Encontrado(s): <strong>{filteredFornecedores.length}</strong> fornecedor(es)</span>
                      <button
                        onClick={() => {
                          setB2bSearchQuery('');
                          setB2bSortFilter('all');
                          setB2bVisibleLimit(12);
                        }}
                        className="text-emerald-600 hover:underline font-bold"
                      >
                        Limpar filtros
                      </button>
                    </div>
                  )}
                </div>

                {/* Grade de Cards Responsiva dos Fornecedores (4 Colunas) */}
                {filteredFornecedores.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-10 bg-white dark:bg-zinc-900 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 text-center shadow-sm">
                    <span className="text-4xl mb-3 opacity-60">🏭</span>
                    <p className="text-zinc-700 dark:text-zinc-300 font-bold text-base">
                      {b2bSearchQuery ? `Nenhum fornecedor encontrado para "${b2bSearchQuery}"` : 'Nenhum fornecedor ativo na sua região no momento'}
                    </p>
                    <p className="text-zinc-500 text-xs mt-1">
                      {b2bSearchQuery ? 'Tente buscar por outro termo ou limpe os filtros aplicados.' : 'Assim que novos produtores ou entrepostos se cadastrarem na sua cidade, eles aparecerão aqui automaticamente.'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
                    {displayedFornecedores.map((forn: any) => {
                      const { freteTotal, freteLoja, subsidy, dist } = calcFreteB2B(forn.id);
                      const isSelectedForn = cart.storeId === forn.id && b2bCartItems.length > 0;
                      const isFornPaused = fornIndisponivel(forn);
                      const minTime = Math.max(20, Math.min(60, 20 + Math.round(dist * 3)));
                      const maxTime = Math.max(35, Math.min(85, 35 + Math.round(dist * 3)));

                      return (
                        <div 
                          key={forn.id} 
                          className={`group bg-white dark:bg-zinc-900 p-4 sm:p-5 rounded-2xl shadow-xs border transition-all duration-200 hover:shadow-lg flex flex-col justify-between gap-3 relative overflow-hidden ${
                            isSelectedForn 
                              ? 'border-emerald-500 ring-2 ring-emerald-500/30' 
                              : 'border-zinc-200/90 dark:border-zinc-800/90 hover:border-emerald-400 dark:hover:border-emerald-600'
                          } ${isFornPaused ? 'opacity-70 bg-zinc-50/90 dark:bg-zinc-950/70' : ''}`}
                        >
                          {isSelectedForn && (
                            <div className="absolute top-0 right-0 bg-emerald-600 text-white text-[9px] font-extrabold uppercase px-2.5 py-0.5 rounded-bl-lg shadow-xs">
                              No Carrinho ({b2bCartTotalQuantity})
                            </div>
                          )}

                          <div>
                            {/* TOPO DO CARD: ÍCONE, NOME E DISTÂNCIA */}
                            <div className="flex items-start justify-between gap-2.5 mb-2.5">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 shrink-0 border border-emerald-100 dark:border-emerald-900/40 flex items-center justify-center text-2xl shadow-xs group-hover:scale-105 transition">
                                  {forn.icon || '🏭'}
                                </div>
                                <div className="min-w-0">
                                  <h4 className="font-extrabold text-zinc-900 dark:text-white text-sm sm:text-base leading-snug truncate" title={forn.name}>
                                    {forn.name}
                                  </h4>
                                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 mt-0.5">
                                    <span className="truncate">📍 {forn.bairro || 'Centro'}</span>
                                    <span className="text-amber-500 font-bold shrink-0">★ 4.9</span>
                                  </div>
                                </div>
                              </div>

                              <button 
                                onClick={() => {
                                  const fornOk = isValidCoord(forn?.lat, forn?.lng) && !isDefaultFallbackCoord(forn?.lat, forn?.lng);
                                  const lojaOk = isValidCoord(currentUser?.lat, currentUser?.lng) && !isDefaultFallbackCoord(currentUser?.lat, currentUser?.lng);
                                  setMapModal({
                                    open: true,
                                    orderId: null,
                                    origem: {
                                      lat: fornOk ? forn.lat! : 0,
                                      lng: fornOk ? forn.lng! : 0,
                                      name: forn.name || 'Fornecedor',
                                      address: forn.endereco,
                                      bairro: forn.bairro,
                                      cidade: forn.cidade,
                                    },
                                    destino: {
                                      lat: lojaOk ? currentUser.lat! : 0,
                                      lng: lojaOk ? currentUser.lng! : 0,
                                      name: currentUser.name || 'Sua Loja',
                                      address: currentUser.endereco,
                                      bairro: currentUser.bairro,
                                      cidade: currentUser.cidade,
                                    },
                                    origemUserId: forn.id,
                                    destinoUserId: currentUser.id,
                                    motorista: null,
                                    orderDistanceKm: dist,
                                  });
                                }} 
                                className="text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 px-2 py-1 rounded-xl shrink-0 transition flex items-center gap-1 border border-blue-200/80 dark:border-blue-800/80 shadow-xs"
                                title="Ver rota no mapa"
                              >
                                🗺️ {dist.toFixed(1)} km
                              </button>
                            </div>

                            {/* BADGES DE STATUS & SUBSÍDIO */}
                            <div className="flex items-center gap-1.5 flex-wrap mb-2.5">
                              {isFornPaused ? (
                                <span className="text-[10px] font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/40 px-2 py-0.5 rounded-md">{fornAguardandoConta(forn) ? '🕓 Em breve' : '🔴 Fechado'}</span>
                              ) : (
                                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/40 px-2 py-0.5 rounded-md">🟢 Aberto</span>
                              )}
                              {subsidy > 0 && (
                                <span className="text-[10px] font-extrabold text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-900/40 px-2 py-0.5 rounded-md">⚡ Frete -{subsidy}%</span>
                              )}
                              <span className="text-[10px] font-medium text-zinc-600 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-md">⏱️ {minTime}-{maxTime} min</span>
                            </div>

                            {/* BOX DE PREÇOS */}
                            <div className="bg-zinc-100/90 dark:bg-zinc-950 p-3 rounded-xl flex flex-col gap-1.5 mb-2.5 border border-zinc-200/80 dark:border-zinc-800 shadow-2xs">
                              <div className="flex justify-between items-baseline">
                                <span className="text-zinc-600 dark:text-zinc-300 font-bold text-xs sm:text-sm">Lata Açaí:</span>
                                <span className="font-black text-zinc-950 dark:text-white text-base sm:text-lg tracking-tight">
                                  {formatMoney(forn.priceB2B || 140)} <span className="text-xs text-zinc-500 dark:text-zinc-400 font-semibold">/lata</span>
                                </span>
                              </div>
                              <div className="flex justify-between items-center text-xs pt-1 border-t border-zinc-200/60 dark:border-zinc-800/80">
                                <span className="text-zinc-500 dark:text-zinc-400">Frete Caminhão:</span>
                                <span className="font-extrabold text-zinc-900 dark:text-zinc-100 text-xs sm:text-sm">{formatMoney(freteLoja)}</span>
                              </div>
                            </div>

                            {/* TAGS DE PRODUTOS DISPONÍVEIS */}
                            <div className="flex items-center gap-1 flex-wrap">
                              <span className="text-[9px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/40 px-1.5 py-0.5 rounded font-bold">
                                🌴 Lata Fruto
                              </span>
                              {forn.products && forn.products.length > 0 && (
                                <span className="text-[9px] bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300 border border-teal-200/60 dark:border-teal-800/40 px-1.5 py-0.5 rounded font-bold">
                                  📦 +{forn.products.length} Insumo(s)
                                </span>
                              )}
                            </div>
                          </div>

                          {/* BOTÃO DE AÇÃO */}
                          {isFornPaused ? (
                            <button 
                              onClick={() => alert(fornAguardandoConta(forn) ? MSG_FORN_EM_BREVE(forn.name) : `⚠️ O fornecedor "${forn.name}" está fechado no momento e não está aceitando pedidos agora.`)}
                              className="w-full mt-1 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700/60 text-zinc-400 dark:text-zinc-500 font-bold py-2.5 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700/60 transition flex justify-center items-center gap-1.5 text-xs"
                            >
                              {fornAguardandoConta(forn) ? '🕓 Em breve (ainda não recebe pedidos)' : '⛔ Fechado no Momento'}
                            </button>
                          ) : (
                            <button 
                              onClick={() => setSelectedFornecedorId(forn.id)} 
                              className="w-full mt-1 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-extrabold py-2.5 px-3 rounded-xl shadow-sm transition-all duration-150 active:scale-98 flex justify-center items-center gap-1.5 text-xs cursor-pointer"
                            >
                              <ShoppingCart size={14} /> Ver Catálogo & Pedir
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* BOTÃO CARREGAR MAIS (+12) */}
                {filteredFornecedores.length > b2bVisibleLimit && (
                  <div className="flex flex-col items-center justify-center pt-4 pb-2 gap-2">
                    <p className="text-xs text-zinc-500">
                      Exibindo <strong>{displayedFornecedores.length}</strong> de <strong>{filteredFornecedores.length}</strong> fornecedores
                    </p>
                    <button
                      onClick={() => setB2bVisibleLimit(prev => prev + 12)}
                      className="px-6 py-2.5 bg-white dark:bg-zinc-900 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl text-xs font-extrabold transition shadow-sm active:scale-95 cursor-pointer"
                    >
                      ➕ Carregar Mais Fornecedores (+12)
                    </button>
                  </div>
                )}
              </>
            )}

            {/* Lista de Pedidos de Abastecimento B2B */}
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <h3 className="font-bold text-zinc-700 dark:text-zinc-200 text-sm uppercase mb-3 flex items-center gap-2">
                📦 Histórico e Pedidos de Abastecimento (B2B / Coleta)
              </h3>
              <div className="grid grid-cols-1 gap-4">
                {meusPedidos.filter(o => o.type === 'B2B' || o.type === 'COLETA').length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-6 bg-white dark:bg-zinc-900 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-center">
                    <span className="text-3xl mb-2 opacity-50">🚚</span>
                    <p className="text-zinc-500 text-xs font-medium">Nenhum pedido de abastecimento B2B registrado ainda.</p>
                  </div>
                ) : (
                  meusPedidos.filter(o => o.type === 'B2B' || o.type === 'COLETA').map(renderOrderCard)
                )}
              </div>
            </div>
          </div>
        )}

        {/* 3. ABA: PEDIDOS ATIVOS */}
        {activeTab === 'pedidos' && (
          <div className="animate-in fade-in zoom-in-95 duration-300">
            <h3 className="font-bold text-lg text-zinc-700 dark:text-zinc-200 border-b border-zinc-200 dark:border-zinc-800 pb-2 mb-4 flex items-center justify-between">
              <span>📦 Pedidos Ativos em Andamento</span>
              <span className="text-xs text-purple-600 dark:text-purple-400 font-bold">{batedeiraActiveOrders.length} ativo(s)</span>
            </h3>
            
            <div className="grid grid-cols-1 gap-4">
              {batedeiraActiveOrders.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-8 bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-dashed border-zinc-300 dark:border-zinc-700 text-center">
                  <span className="text-4xl mb-3 opacity-50">🛍️</span>
                  <p className="text-zinc-500 font-medium">Nenhum pedido ativo no momento.</p>
                </div>
              ) : (
                batedeiraActiveOrders.map(renderOrderCard)
              )}
            </div>
          </div>
        )}

        {/* 4. ABA: HISTÓRICO */}
        {activeTab === 'historico' && (
          <div className="animate-in fade-in zoom-in-95 duration-300">
            <h3 className="font-bold text-lg text-zinc-700 dark:text-zinc-200 border-b border-zinc-200 dark:border-zinc-800 pb-2 mb-4 flex items-center justify-between">
              <span>📋 Histórico de Pedidos e Vendas</span>
              <span className="text-xs text-zinc-400 font-normal">{batedeiraHistoryOrders.length} pedido(s) finalizado(s)</span>
            </h3>
            
            <div className="grid grid-cols-1 gap-4">
              {batedeiraHistoryOrders.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-8 bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-dashed border-zinc-300 dark:border-zinc-700 text-center">
                  <span className="text-4xl mb-3 opacity-50">📜</span>
                  <p className="text-zinc-500 font-medium">Nenhum pedido finalizado ainda.</p>
                </div>
              ) : (
                batedeiraHistoryOrders.map(renderOrderCard)
              )}
            </div>
            {ratingsEnabled && currentUser?.id && (
              <div className="mt-6">
                <MyReceivedRatingsSection userId={currentUser.id} ratingsEnabled={ratingsEnabled} />
              </div>
            )}
          </div>
        )}

        {/* 5. ABA: CARTEIRA DIGITAL */}
        {activeTab === 'carteira' && (
          <div className="space-y-6 animate-in fade-in zoom-in-95 duration-300">
            <PartnerWithdrawalSection 
              partnerId={currentUser.id} 
              role="loja" 
              onBalanceLoaded={setServerBalance}
            />
          </div>
        )}

        {/* 6. ABA: INDICAÇÕES (R39) */}
        {referralsEnabled && activeTab === 'indicacoes' && (
          <div className="space-y-4 animate-in fade-in zoom-in-95 duration-300">
            <div className="flex items-center gap-2 bg-white dark:bg-zinc-900 p-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 w-fit">
              <button
                type="button"
                onClick={() => setReferralFlowTab('B2C')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  referralFlowTab === 'B2C'
                    ? 'bg-purple-600 text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                🛵 Entregas B2C (Motoboys)
              </button>
              <button
                type="button"
                onClick={() => setReferralFlowTab('COLETA')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  referralFlowTab === 'COLETA'
                    ? 'bg-amber-600 text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                🚛 Coleta de Caroço (Caçambas)
              </button>
            </div>
            <PartnerReferralsSection
              flow={referralFlowTab}
              driverLabel={referralFlowTab === 'COLETA' ? 'caçamba' : 'motoboy'}
              ratingsEnabled={ratingsEnabled}
              minCountDisplay={rates?.rating_min_count_display ?? 5}
            />
          </div>
        )}

      <StuckOrderModal
        orders={batedeiraActiveOrders}
        rates={rates}
        referralsEnabled={referralsEnabled}
      />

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

      {priceModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-[200] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[90vh] border border-zinc-200 dark:border-zinc-800">
            <div className="bg-gradient-to-r from-purple-800 to-indigo-800 text-white p-4 sm:p-5 flex justify-between items-center shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-xl">✏️</span>
                  <h3 className="font-extrabold text-base sm:text-lg">Editar Preços e Detalhes do Açaí</h3>
                </div>
                <button onClick={() => setPriceModalOpen(false)} className="text-white/80 hover:text-white font-bold text-2xl leading-none cursor-pointer">&times;</button>
            </div>
            
            <div className="p-5 space-y-4 overflow-y-auto">
              <p className="text-xs text-zinc-500">
                Personalize os preços e a descrição apresentada aos clientes no cardápio para cada tipo de açaí:
              </p>

              {/* Açaí Popular */}
              <div className="p-3 bg-zinc-50 dark:bg-zinc-950/60 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs uppercase text-purple-700 dark:text-purple-300 font-extrabold flex items-center gap-1">
                    <span>🥣</span> Açaí Popular (1L)
                  </label>
                  <div className="relative w-28">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 font-bold text-xs">R$</span>
                    <input type="number" step="0.1" value={prices.popular} onChange={e => setPrices({...prices, popular: Number(e.target.value)})} className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg py-1.5 pl-8 pr-2 outline-none focus:ring-2 focus:ring-purple-500 font-black text-sm text-right"/>
                  </div>
                </div>
                <input
                  type="text"
                  value={acaiDescriptions.popular || ''}
                  onChange={e => setAcaiDescriptions({...acaiDescriptions, popular: e.target.value})}
                  placeholder="Ex: Açaí tradicional suave e refrescante para consumo diário..."
                  className="w-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:border-purple-500"
                />
              </div>

              {/* Açaí Médio */}
              <div className="p-3 bg-zinc-50 dark:bg-zinc-950/60 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs uppercase text-purple-700 dark:text-purple-300 font-extrabold flex items-center gap-1">
                    <span>🥣</span> Açaí Médio (1L)
                  </label>
                  <div className="relative w-28">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 font-bold text-xs">R$</span>
                    <input type="number" step="0.1" value={prices.medio} onChange={e => setPrices({...prices, medio: Number(e.target.value)})} className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg py-1.5 pl-8 pr-2 outline-none focus:ring-2 focus:ring-purple-500 font-black text-sm text-right"/>
                  </div>
                </div>
                <input
                  type="text"
                  value={acaiDescriptions.medio || ''}
                  onChange={e => setAcaiDescriptions({...acaiDescriptions, medio: e.target.value})}
                  placeholder="Ex: Açaí balanceado de sabor autêntico e encorpado..."
                  className="w-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:border-purple-500"
                />
              </div>

              {/* Açaí Grosso */}
              <div className="p-3 bg-zinc-50 dark:bg-zinc-950/60 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs uppercase text-purple-700 dark:text-purple-300 font-extrabold flex items-center gap-1">
                    <span>🥣</span> Açaí Grosso Especial (1L)
                  </label>
                  <div className="relative w-28">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 font-bold text-xs">R$</span>
                    <input type="number" step="0.1" value={prices.grosso} onChange={e => setPrices({...prices, grosso: Number(e.target.value)})} className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg py-1.5 pl-8 pr-2 outline-none focus:ring-2 focus:ring-purple-500 font-black text-sm text-right"/>
                  </div>
                </div>
                <input
                  type="text"
                  value={acaiDescriptions.grosso || ''}
                  onChange={e => setAcaiDescriptions({...acaiDescriptions, grosso: e.target.value})}
                  placeholder="Ex: Açaí super concentrado, máxima densidade e cremosidade..."
                  className="w-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:border-purple-500"
                />
              </div>

              {/* Açaí Branco */}
              <div className="p-3 bg-zinc-50 dark:bg-zinc-950/60 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs uppercase text-teal-700 dark:text-teal-300 font-extrabold flex items-center gap-1">
                    <span>🥥</span> Açaí Branco Especial (1L)
                  </label>
                  <div className="relative w-28">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 font-bold text-xs">R$</span>
                    <input type="number" step="0.1" value={prices.branco ?? 38} onChange={e => setPrices({...prices, branco: Number(e.target.value)})} className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg py-1.5 pl-8 pr-2 outline-none focus:ring-2 focus:ring-purple-500 font-black text-sm text-right"/>
                  </div>
                </div>
                <input
                  type="text"
                  value={acaiDescriptions.branco || ''}
                  onChange={e => setAcaiDescriptions({...acaiDescriptions, branco: e.target.value})}
                  placeholder="Ex: Açaí raro de polpa clara e suave, iguaria amazônica..."
                  className="w-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:border-purple-500"
                />
              </div>

              {/* Açaí Congelado para Viagem */}
              <div className="p-3 bg-zinc-50 dark:bg-zinc-950/60 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-xs uppercase text-sky-700 dark:text-sky-300 font-extrabold flex items-center gap-1">
                    <span>❄️</span> Açaí Congelado p/ Viagem (1L)
                  </label>
                  <div className="relative w-28">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 font-bold text-xs">R$</span>
                    <input type="number" step="0.1" value={prices.congelado ?? 35} onChange={e => setPrices({...prices, congelado: Number(e.target.value)})} className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg py-1.5 pl-8 pr-2 outline-none focus:ring-2 focus:ring-purple-500 font-black text-sm text-right"/>
                  </div>
                </div>
                <input
                  type="text"
                  value={acaiDescriptions.congelado || ''}
                  onChange={e => setAcaiDescriptions({...acaiDescriptions, congelado: e.target.value})}
                  placeholder="Ex: Açaí puro congelado e lacrado para viagem..."
                  className="w-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:border-purple-500"
                />
              </div>
            </div>

            <div className="p-4 bg-zinc-50 dark:bg-zinc-900/50 flex justify-end gap-2.5 border-t border-zinc-200 dark:border-zinc-800 shrink-0">
                <button onClick={() => setPriceModalOpen(false)} className="px-4 py-2 text-zinc-600 bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 rounded-xl font-bold transition text-xs cursor-pointer">Cancelar</button>
                <button onClick={handleSavePrices} className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold transition text-xs shadow-sm cursor-pointer active:scale-95">Salvar Preços & Detalhes</button>
            </div>
          </div>
        </div>
      )}

      {/* Floating B2B Cart Bar */}
      {isB2BCart && b2bCartItems.length > 0 && !b2bCheckoutModalOpen && (
        <div className="fixed bottom-4 left-4 right-4 z-40 max-w-md mx-auto animate-in slide-in-from-bottom-5">
          <button
            onClick={() => setB2bCheckoutModalOpen(true)}
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white p-4 rounded-2xl shadow-2xl flex items-center justify-between font-bold text-sm transition-all transform active:scale-95 border-2 border-emerald-400/30"
          >
            <div className="flex items-center gap-3">
              <div className="bg-white/20 p-2.5 rounded-xl text-xl">🛒</div>
              <div className="text-left">
                <p className="text-xs text-emerald-100 font-medium">Fornecedor: {cartB2BStore?.name || 'Fornecedor'}</p>
                <p className="text-sm font-extrabold">{b2bCartTotalQuantity} {b2bCartTotalQuantity === 1 ? 'item' : 'itens'} • {formatMoney(b2bCartItemsTotal)}</p>
              </div>
            </div>
            <span className="bg-white text-emerald-700 px-3.5 py-2 rounded-xl text-xs font-black shadow-sm flex items-center gap-1">
              Ver Carrinho ➔
            </span>
          </button>
        </div>
      )}

      {/* Modal Selecionar Quantidade de Item B2B */}
      {productSelectModalB2B && (
        <div className="fixed inset-0 bg-black/70 z-[160] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-in slide-in-from-bottom-full sm:zoom-in-95">
            <div className="bg-gradient-to-r from-emerald-800 to-teal-900 text-white p-4 flex justify-between items-center shadow">
              <div className="flex items-center gap-2">
                <span className="text-xl">📦</span>
                <h3 className="font-extrabold text-base">Adicionar ao Pedido</h3>
              </div>
              <button onClick={() => setProductSelectModalB2B(null)} className="text-white/80 hover:text-white font-bold text-2xl leading-none">&times;</button>
            </div>

            <div className="p-5">
              <div className="flex items-center gap-3 p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-xl border border-zinc-200 dark:border-zinc-700/60 mb-5">
                <div className="w-14 h-14 rounded-lg bg-emerald-100 dark:bg-emerald-950 overflow-hidden shrink-0 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center">
                  {productSelectModalB2B.imageUrl ? (
                    <img src={productSelectModalB2B.imageUrl} alt={productSelectModalB2B.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-2xl">🌿</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-extrabold text-sm text-zinc-900 dark:text-white truncate">{productSelectModalB2B.name}</p>
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-extrabold mt-0.5">{formatMoney(productSelectModalB2B.price)} un.</p>
                </div>
              </div>

              <div className="flex items-center justify-between bg-zinc-50 dark:bg-zinc-800/40 p-3.5 rounded-xl mb-5">
                <span className="text-xs font-bold uppercase text-zinc-600 dark:text-zinc-300">Quantidade:</span>
                <div className="flex items-center gap-3">
                  <button 
                    onClick={() => setProductSelectModalB2B(prev => prev ? { ...prev, quantity: Math.max(1, prev.quantity - 1) } : null)} 
                    className="bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-200 w-9 h-9 rounded-xl font-extrabold text-lg flex items-center justify-center hover:bg-zinc-300 active:scale-95 transition"
                  >
                    -
                  </button>
                  <span className="text-xl font-extrabold text-zinc-900 dark:text-white w-8 text-center">{productSelectModalB2B.quantity}</span>
                  <button 
                    onClick={() => setProductSelectModalB2B(prev => prev ? { ...prev, quantity: prev.quantity + 1 } : null)} 
                    className="bg-emerald-600 text-white w-9 h-9 rounded-xl font-extrabold text-lg flex items-center justify-center hover:bg-emerald-700 active:scale-95 transition shadow"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex justify-between items-center bg-zinc-50 dark:bg-zinc-950/80 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 mb-5 text-sm">
                <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase">Subtotal do Item:</span>
                <span className="font-extrabold text-emerald-600 dark:text-emerald-400 text-base">
                  {formatMoney(productSelectModalB2B.price * productSelectModalB2B.quantity)}
                </span>
              </div>

              <div className="flex gap-2">
                <button 
                  onClick={() => setProductSelectModalB2B(null)} 
                  className="flex-1 px-4 py-3 bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold rounded-xl active:scale-95 transition text-sm"
                >
                  Cancelar
                </button>
                <button 
                  onClick={handleAddToCartB2B} 
                  className="flex-1 px-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg active:scale-95 transition text-sm flex items-center justify-center gap-1.5"
                >
                  <span>Adicionar</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Checkout / Carrinho B2B Multi-item */}
      {b2bCheckoutModalOpen && (
        <div className="fixed inset-0 bg-black/70 z-[150] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-hidden flex flex-col animate-in slide-in-from-bottom-full sm:zoom-in-95">
            <div className="bg-gradient-to-r from-emerald-800 to-teal-900 text-white p-4 sm:p-5 flex justify-between items-center shadow shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-xl">🛒</span>
                <h3 className="font-extrabold text-base sm:text-lg">Carrinho de Abastecimento B2B</h3>
              </div>
              <button onClick={() => setB2bCheckoutModalOpen(false)} className="text-white/80 hover:text-white font-bold text-2xl leading-none">&times;</button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1">
              {(() => {
                if (!cart.storeId || b2bCartItems.length === 0) {
                  return (
                    <div className="text-center py-8">
                      <span className="text-4xl mb-2 block">🛒</span>
                      <p className="text-zinc-500 font-bold text-sm">Seu carrinho de abastecimento está vazio.</p>
                    </div>
                  );
                }

                const forn = store.users?.[cart.storeId];
                if (!forn) return <p className="text-zinc-500 text-sm">Fornecedor não encontrado</p>;

                const { dist, subsidy, freteLoja } = calcFreteB2B(forn.id);

                return (
                  <>
                    {/* Info Fornecedor */}
                    <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
                      <div>
                        <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">Fornecedor Selecionado</p>
                        <h4 className="font-extrabold text-zinc-900 dark:text-white text-base sm:text-lg">{forn.name}</h4>
                      </div>
                      <span className="text-xs font-bold text-blue-600 bg-blue-50 dark:bg-blue-900/30 px-2.5 py-1 rounded-xl">
                        📍 {dist.toFixed(1)} km
                      </span>
                    </div>

                    {/* Lista de Itens do Carrinho */}
                    <div className="space-y-2.5">
                      <p className="text-xs font-bold uppercase text-zinc-500 tracking-wider">Itens do Pedido ({b2bCartTotalQuantity}):</p>
                      {b2bCartItems.map((item: any) => {
                        const isBase = item.id === 'base' || item.id === 'B2B';
                        const itemImg = isBase
                          ? (forn.imagesB2B?.lata || 'https://images.unsplash.com/photo-1628557044797-f21a177c37ec?auto=format&fit=crop&w=400&q=80')
                          : forn.products?.find((p: any) => p.id === item.id)?.imageUrl;

                        return (
                          <div key={item.id} className="flex items-center justify-between p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-xl border border-zinc-200 dark:border-zinc-700/60 gap-2">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <div className="w-11 h-11 rounded-lg bg-emerald-100 dark:bg-emerald-950 overflow-hidden shrink-0 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center">
                                {itemImg ? (
                                  <img src={itemImg} alt={item.name} className="w-full h-full object-cover" />
                                ) : (
                                  <span className="text-lg">🌿</span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="font-extrabold text-xs sm:text-sm text-zinc-900 dark:text-white truncate">{item.name}</p>
                                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-extrabold">{formatMoney(item.price)} un.</p>
                              </div>
                            </div>

                            {/* Controles de Quantidade */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                onClick={() => updateCartQuantity(item.id, Math.max(1, item.quantity - 1))}
                                className="w-7 h-7 bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-200 rounded-lg font-extrabold text-sm flex items-center justify-center hover:bg-zinc-300 active:scale-95 transition"
                              >
                                -
                              </button>
                              <span className="text-sm font-extrabold text-zinc-900 dark:text-white w-6 text-center">{item.quantity}</span>
                              <button
                                onClick={() => updateCartQuantity(item.id, item.quantity + 1)}
                                className="w-7 h-7 bg-emerald-600 text-white rounded-lg font-extrabold text-sm flex items-center justify-center hover:bg-emerald-700 active:scale-95 transition shadow"
                              >
                                +
                              </button>
                              <button
                                onClick={() => removeFromCart(item.id)}
                                className="w-7 h-7 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg flex items-center justify-center transition ml-1"
                                title="Remover item"
                              >
                                🗑️
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Resumo Financeiro */}
                    <div className="space-y-2 text-xs text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-950/80 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800">
                      <div className="flex justify-between border-b border-zinc-200 dark:border-zinc-800 pb-2">
                        <span>Subtotal dos Produtos ({b2bCartTotalQuantity} itens):</span>
                        <span className="font-bold text-zinc-800 dark:text-white">{formatMoney(b2bCartItemsTotal)}</span>
                      </div>
                      <div className="flex justify-between border-b border-zinc-200 dark:border-zinc-800 pb-2">
                        <span className="flex items-center gap-1">
                          Frete Caminhão (Loja):
                          {subsidy > 0 && <span className="text-[9px] bg-orange-100 text-orange-700 px-1 rounded font-bold">-{subsidy}% subsídio</span>}
                        </span>
                        <span className="font-bold text-zinc-800 dark:text-white">{formatMoney(freteLoja)}</span>
                      </div>
                      <div className="flex justify-between pt-1 text-sm">
                        <span className="font-extrabold text-zinc-900 dark:text-white">Total a Pagar (PIX):</span>
                        <span className="font-extrabold text-emerald-600 dark:text-emerald-400 text-base">{formatMoney(b2bFinalCartTotal)}</span>
                      </div>
                    </div>

                    {/* Lembrete de Logística Reversa */}
                    <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-xl flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-300">
                      <span className="text-xl shrink-0">🚛</span>
                      <p>
                        <strong>Logística Reversa:</strong> Assim que chamar o fornecedor, lembre-se de pedir a caçamba para retirar os caroços de açaí e levar ao Ecoponto!
                      </p>
                    </div>

                    {/* Botões de Ação */}
                    <div className="flex gap-2.5 pt-2">
                      <button
                        onClick={() => {
                          if (confirm('Deseja realmente esvaziar o carrinho?')) {
                            clearCart();
                            setB2bCheckoutModalOpen(false);
                          }
                        }}
                        className="px-3 py-3 bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold rounded-xl active:scale-95 transition text-xs"
                      >
                        Limpar
                      </button>
                      <button
                        onClick={() => setB2bCheckoutModalOpen(false)}
                        className="px-4 py-3 bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold rounded-xl active:scale-95 transition text-xs"
                      >
                        + Mais Itens
                      </button>
                      <button
                        onClick={handleConfirmB2BOrder}
                        className="flex-1 px-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg active:scale-95 transition text-sm flex items-center justify-center gap-1.5"
                      >
                        <span>Confirmar e Pagar via PIX</span>
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Configuração de Impressora Térmica & Bluetooth */}
      <ThermalPrinterModal
        isOpen={printerModalOpen}
        onClose={() => setPrinterModalOpen(false)}
        storeName={currentUser?.name || 'Batedeira/Loja AçaíFood'}
      />
      {/* Modal de Edição de Produto Extra */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl w-full max-w-lg shadow-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[88vh]">
            {/* Header Fixo */}
            <div className="p-3.5 sm:p-4 bg-gradient-to-r from-purple-700 to-indigo-700 text-white flex justify-between items-center shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-xl">✏️</span>
                <h3 className="font-extrabold text-base">Editar Produto Extra</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Body com Scroll Suave no Celular */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 overscroll-contain">
              {/* Foto do Produto */}
              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-xl bg-zinc-100 dark:bg-zinc-800 overflow-hidden shrink-0 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center">
                  {editingProduct.imageUrl ? (
                    <img src={editingProduct.imageUrl} alt={editingProduct.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-2xl">📦</span>
                  )}
                </div>
                <div className="flex flex-col gap-1.5 flex-1">
                  <button
                    type="button"
                    onClick={() => setPhotoModalData({
                      open: true,
                      title: `Foto de ${editingProduct.name}`,
                      category: 'adicional',
                      currentUrl: editingProduct.imageUrl,
                      onSelect: (url) => setEditingProduct(prev => prev ? { ...prev, imageUrl: url } : null)
                    })}
                    className="px-3 py-1.5 bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 hover:bg-purple-200 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 border border-purple-200 dark:border-purple-800"
                  >
                    📸 Alterar Foto
                  </button>
                  {editingProduct.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setEditingProduct(prev => prev ? { ...prev, imageUrl: undefined } : null)}
                      className="text-red-500 hover:text-red-700 text-[11px] font-semibold text-left px-1"
                    >
                      Remover foto
                    </button>
                  )}
                </div>
              </div>

              {/* Nome */}
              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 uppercase tracking-wider">
                  Nome do Produto
                </label>
                <input
                  type="text"
                  value={editingProduct.name}
                  onChange={(e) => setEditingProduct(prev => prev ? { ...prev, name: e.target.value } : null)}
                  className="w-full p-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-sm font-semibold outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500"
                  placeholder="Nome do produto"
                />
              </div>

              {/* Descrição / Detalhes */}
              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 uppercase tracking-wider">
                  Descrição & Detalhes (Ingredientes, Porção, Acompanhamentos)
                </label>
                <textarea
                  rows={3}
                  value={editingProduct.description || ''}
                  onChange={(e) => setEditingProduct(prev => prev ? { ...prev, description: e.target.value } : null)}
                  className="w-full p-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-xs sm:text-sm font-medium outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 resize-none leading-relaxed"
                  placeholder="Ex: Porção de 200g de camarão rosa frito no azeite com vinagrete e farofa de açaí..."
                />
                <p className="text-[11px] text-zinc-400 mt-1">
                  Esta descrição aparecerá no botão &quot;Detalhes ▼&quot; para os clientes no cardápio.
                </p>
              </div>

              {/* Preço com Botões de Ajuste Rápido */}
              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 uppercase tracking-wider">
                  Preço de Venda (R$)
                </label>
                <div className="relative mb-2">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 font-bold text-sm">R$</span>
                  <input
                    type="number"
                    step="0.01"
                    value={editingProduct.price}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setEditingProduct(prev => prev ? { ...prev, price: isNaN(val) ? 0 : val } : null);
                    }}
                    className="w-full pl-10 pr-3 py-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-base font-black outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500"
                    placeholder="0.00"
                  />
                </div>

                {/* Ajustes rápidos de preço */}
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-bold text-zinc-400 mr-1">Ajuste rápido:</span>
                  {[-5, -1, 1, 5].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => {
                        setEditingProduct(prev => {
                          if (!prev) return null;
                          const newP = Math.max(0, Number((prev.price + delta).toFixed(2)));
                          return { ...prev, price: newP };
                        });
                      }}
                      className="px-2 py-1 rounded-md bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-bold transition"
                    >
                      {delta > 0 ? `+R$ ${delta}` : `-R$ ${Math.abs(delta)}`}
                    </button>
                  ))}
                </div>
              </div>

              {/* COMPLEMENTOS & OPÇÕES DO PRATO / PRODUTO */}
              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                  <div>
                    <h5 className="text-xs font-extrabold text-zinc-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                      <span>🍽️</span> Complementos & Opções do Prato
                    </h5>
                    <p className="text-[11px] text-zinc-500">
                      Configure escolhas para o cliente (ex: ponto da carne, acompanhamentos, molhos).
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {/* Template Rápido Churrasco */}
                    <button
                      type="button"
                      onClick={() => {
                        const churrascoGroups = [
                          {
                            id: 'ponto_carne_' + Date.now(),
                            title: 'Ponto da Carne',
                            required: true,
                            maxSelections: 1,
                            options: [
                              { id: 'p1', name: 'Ao ponto', price: 0 },
                              { id: 'p2', name: 'Bem assado', price: 0 },
                              { id: 'p3', name: 'Mal passado', price: 0 }
                            ]
                          },
                          {
                            id: 'acomp_' + (Date.now() + 1),
                            title: 'Acompanhamentos (Escolha até 2)',
                            required: false,
                            maxSelections: 2,
                            options: [
                              { id: 'a1', name: 'Arroz branco', price: 0 },
                              { id: 'a2', name: 'Baião de dois', price: 0 },
                              { id: 'a3', name: 'Salada de maionese', price: 0 },
                              { id: 'a4', name: 'Vinagrete da casa', price: 0 },
                              { id: 'a5', name: 'Farofa crocante', price: 0 }
                            ]
                          }
                        ];
                        setEditingProduct(prev => prev ? { ...prev, complements: churrascoGroups } : null);
                      }}
                      className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer active:scale-95"
                      title="Preencher com o modelo completo de churrasco"
                    >
                      <span>⚡</span> Modelo Churrasco
                    </button>

                    {/* Botão Modelo Marcas Rápidas */}
                    <button
                      type="button"
                      onClick={() => {
                        const isCerveja = /cerveja|lata/i.test(editingProduct.name);
                        const marcasOptions = isCerveja
                          ? [
                              { id: 'm1', name: 'Brahma', price: 0 },
                              { id: 'm2', name: 'Skol', price: 0 },
                              { id: 'm3', name: 'Heineken', price: 0 },
                              { id: 'm4', name: 'Amstel', price: 0 },
                              { id: 'm5', name: 'Budweiser', price: 0 },
                              { id: 'm6', name: 'Corona', price: 0 },
                              { id: 'm7', name: 'Antarctica', price: 0 },
                              { id: 'm8', name: 'Eisenbahn', price: 0 }
                            ]
                          : [
                              { id: 'm1', name: 'Coca-Cola', price: 0 },
                              { id: 'm2', name: 'Guaraná Antarctica', price: 0 },
                              { id: 'm3', name: 'Fanta Laranja', price: 0 },
                              { id: 'm4', name: 'Sprite', price: 0 }
                            ];

                        const marcasGroup = {
                          id: 'marcas_' + Date.now(),
                          title: isCerveja ? 'Marca da Cerveja' : 'Escolha a Marca / Sabor',
                          required: true,
                          maxSelections: 1,
                          options: marcasOptions
                        };
                        setEditingProduct(prev => prev ? { ...prev, complements: [...(prev.complements || []), marcasGroup] } : null);
                      }}
                      className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer active:scale-95"
                      title="Adicionar grupo completo de marcas"
                    >
                      <Tag className="w-3.5 h-3.5 text-amber-600" />
                      <span>+ Marcas ({/cerveja|lata/i.test(editingProduct.name) ? 'Cervejas' : 'Bebidas'})</span>
                    </button>

                    {/* Botão Novo Grupo Personalizado */}
                    <button
                      type="button"
                      onClick={() => {
                        const newGroup = {
                          id: 'group_' + Date.now(),
                          title: 'Novo Grupo de Opções',
                          required: false,
                          maxSelections: 1,
                          options: [{ id: 'opt_' + Date.now(), name: 'Opção 1', price: 0 }]
                        };
                        setEditingProduct(prev => prev ? { ...prev, complements: [...(prev.complements || []), newGroup] } : null);
                      }}
                      className="px-2.5 py-1.5 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer active:scale-95"
                    >
                      <Plus className="w-3.5 h-3.5" /> Grupo
                    </button>
                  </div>
                </div>

                {/* Adição rápida de marcas customizadas */}
                <div className="p-2.5 bg-purple-50/70 dark:bg-purple-950/30 rounded-xl border border-purple-200 dark:border-purple-800/60 flex flex-col sm:flex-row items-center gap-2">
                  <div className="flex-1 w-full">
                    <input
                      type="text"
                      placeholder="Adicionar marcas (ex: Brahma, Skol, Heineken, Amstel)"
                      value={quickBrandModalInput}
                      onChange={(e) => setQuickBrandModalInput(e.target.value)}
                      className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-900 dark:text-white outline-none focus:border-purple-500 font-medium"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!quickBrandModalInput.trim()}
                    onClick={() => {
                      const brands = quickBrandModalInput.split(/[,;\n/]+/).map(b => b.trim()).filter(Boolean);
                      if (brands.length === 0) return;
                      const newGroup = {
                        id: 'marcas_' + Date.now(),
                        title: /cerveja|lata/i.test(editingProduct.name) ? 'Marca da Cerveja' : 'Escolha a Marca',
                        required: true,
                        maxSelections: 1,
                        options: brands.map((bName, bIdx) => ({
                          id: 'opt_' + bIdx + '_' + Date.now(),
                          name: bName,
                          price: 0
                        }))
                      };
                      setEditingProduct(prev => prev ? { ...prev, complements: [...(prev.complements || []), newGroup] } : null);
                      setQuickBrandModalInput('');
                    }}
                    className="w-full sm:w-auto px-3 py-1.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Adicionar Marcas
                  </button>
                </div>

                {/* Lista de Grupos de Opções */}
                {(!editingProduct.complements || editingProduct.complements.length === 0) ? (
                  <div className="p-3 bg-zinc-50 dark:bg-zinc-950/50 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 text-center text-xs text-zinc-500">
                    Nenhum complemento cadastrado para este produto. Use o botão <strong>&quot;⚡ Modelo Churrasco&quot;</strong> ou <strong>&quot;+ Grupo&quot;</strong> para adicionar.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                    {editingProduct.complements.map((group, gIdx) => (
                      <div key={group.id} className="p-3 bg-zinc-50 dark:bg-zinc-950 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={group.title}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditingProduct(prev => {
                                if (!prev) return null;
                                const updated = [...(prev.complements || [])];
                                updated[gIdx] = { ...updated[gIdx], title: val };
                                return { ...prev, complements: updated };
                              });
                            }}
                            placeholder="Nome do Grupo (ex: Ponto da Carne)"
                            className="flex-1 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2.5 py-1 text-xs font-extrabold text-zinc-900 dark:text-white outline-none focus:border-purple-500"
                          />

                          <div className="flex items-center gap-2">
                            <label className="flex items-center gap-1 text-[11px] font-bold text-zinc-600 dark:text-zinc-400 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={group.required}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setEditingProduct(prev => {
                                    if (!prev) return null;
                                    const updated = [...(prev.complements || [])];
                                    updated[gIdx] = { ...updated[gIdx], required: checked };
                                    return { ...prev, complements: updated };
                                  });
                                }}
                                className="rounded text-purple-600"
                              />
                              Obrigatório
                            </label>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingProduct(prev => {
                                  if (!prev) return null;
                                  const updated = (prev.complements || []).filter((_, idx) => idx !== gIdx);
                                  return { ...prev, complements: updated };
                                });
                              }}
                              className="text-red-500 hover:text-red-700 text-xs p-1 font-bold"
                              title="Excluir este grupo"
                            >
                              ✕
                            </button>
                          </div>
                        </div>

                        {/* Seletor de Limite de Escolhas pela Loja: 1, 2 ou 3 opções */}
                        <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-zinc-100/90 dark:bg-zinc-900 rounded-lg text-xs border border-zinc-200 dark:border-zinc-800">
                          <span className="text-[11px] font-bold text-zinc-700 dark:text-zinc-300">
                            Cliente pode escolher:
                          </span>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3].map((num) => {
                              const active = (group.maxSelections ?? (group.required ? 1 : 2)) === num;
                              return (
                                <button
                                  key={num}
                                  type="button"
                                  onClick={() => {
                                    setEditingProduct(prev => {
                                      if (!prev) return null;
                                      const updated = [...(prev.complements || [])];
                                      updated[gIdx] = { ...updated[gIdx], maxSelections: num };
                                      return { ...prev, complements: updated };
                                    });
                                  }}
                                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-black transition cursor-pointer active:scale-95 ${
                                    active
                                      ? 'bg-purple-600 text-white shadow-xs'
                                      : 'bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-200'
                                  }`}
                                  title={`Cliente pode marcar até ${num} opção(ões)`}
                                >
                                  {num} {num === 1 ? 'opção' : 'opções'}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProduct(prev => {
                                  if (!prev) return null;
                                  const updated = [...(prev.complements || [])];
                                  updated[gIdx] = { ...updated[gIdx], maxSelections: 0 };
                                  return { ...prev, complements: updated };
                                });
                              }}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition cursor-pointer active:scale-95 ${
                                group.maxSelections === 0
                                  ? 'bg-purple-600 text-white shadow-xs'
                                  : 'bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-200'
                              }`}
                              title="Cliente pode marcar quantas opções quiser"
                            >
                              Todas
                            </button>
                          </div>
                        </div>

                        {/* Opções dentro do Grupo */}
                        <div className="space-y-1.5 pl-2 border-l-2 border-purple-200 dark:border-purple-900">
                          {group.options.map((opt, oIdx) => (
                            <div key={opt.id} className="flex items-center gap-2">
                              <input
                                type="text"
                                value={opt.name}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEditingProduct(prev => {
                                    if (!prev) return null;
                                    const updated = [...(prev.complements || [])];
                                    const opts = [...updated[gIdx].options];
                                    opts[oIdx] = { ...opts[oIdx], name: val };
                                    updated[gIdx] = { ...updated[gIdx], options: opts };
                                    return { ...prev, complements: updated };
                                  });
                                }}
                                placeholder="Nome da opção (ex: Ao ponto)"
                                className="flex-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 text-xs outline-none focus:border-purple-500 font-medium"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingProduct(prev => {
                                    if (!prev) return null;
                                    const updated = [...(prev.complements || [])];
                                    const opts = updated[gIdx].options.filter((_, idx) => idx !== oIdx);
                                    updated[gIdx] = { ...updated[gIdx], options: opts };
                                    return { ...prev, complements: updated };
                                  });
                                }}
                                className="text-zinc-400 hover:text-red-500 text-xs px-1"
                                title="Remover opção"
                              >
                                ✕
                              </button>
                            </div>
                          ))}

                          <button
                            type="button"
                            onClick={() => {
                              setEditingProduct(prev => {
                                if (!prev) return null;
                                const updated = [...(prev.complements || [])];
                                const opts = [...updated[gIdx].options, { id: 'opt_' + Date.now(), name: '', price: 0 }];
                                updated[gIdx] = { ...updated[gIdx], options: opts };
                                return { ...prev, complements: updated };
                              });
                            }}
                            className="text-[11px] font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 pt-1 cursor-pointer"
                          >
                            <Plus size={11} /> Adicionar Opção
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Disponibilidade Switch */}
              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">Status no Cardápio</p>
                  <p className="text-[11px] text-zinc-500">
                    {editingProduct.isAvailable !== false ? 'Disponível para os clientes comprarem' : 'Esgotado temporariamente'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingProduct(prev => prev ? { ...prev, isAvailable: !(prev.isAvailable !== false) } : null)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black border transition ${
                    editingProduct.isAvailable !== false
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:border-emerald-700'
                      : 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100 dark:bg-red-950/40 dark:border-red-700'
                  }`}
                >
                  {editingProduct.isAvailable !== false ? '🟢 Disponível' : '🔴 Esgotado'}
                </button>
              </div>
            </div>

            {/* Footer Fixo Sempre Visível na Tela do Celular */}
            <div className="p-3 sm:p-4 bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 shrink-0 shadow-lg sticky bottom-0 z-10">
              <button
                type="button"
                onClick={() => {
                  if (confirm(`Deseja excluir definitivamente "${editingProduct.name}"?`)) {
                    if (currentUser) store.removeProduct(currentUser.id, editingProduct.id);
                    setEditingProduct(null);
                  }
                }}
                className="px-2.5 sm:px-3 py-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Excluir</span>
              </button>

              <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-3 sm:px-4 py-2.5 bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditProduct}
                  className="px-4 sm:px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs sm:text-sm font-black transition shadow-md cursor-pointer active:scale-95 flex items-center justify-center gap-1.5"
                >
                  <Check size={14} />
                  <span>Salvar Alterações</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Pagamento Pix */}
      <PixModal 
        data={pixModalData} 
        onClose={() => {
          setPixModalData({ open: false });
          if (lastB2BOrderIdRef.current && !activeColeta) {
            lastB2BOrderIdRef.current = null;
            setTimeout(() => setCacambaPromptModalOpen(true), 350);
          }
        }} 
        onPaymentConfirmed={() => {
          if (lastB2BOrderIdRef.current && !activeColeta) {
            lastB2BOrderIdRef.current = null;
            setTimeout(() => setCacambaPromptModalOpen(true), 400);
          }
        }}
      />

      {/* Modal Sugestão de Chamar Caçamba após Chamar Fornecedor */}
      {cacambaPromptModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs z-[250] flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-emerald-500/30 animate-in zoom-in-95">
            {/* Header */}
            <div className="bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-900 text-white p-5 flex justify-between items-center">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl">🚚</span>
                <div>
                  <h3 className="font-extrabold text-base sm:text-lg leading-tight">Descarte do Caroço de Açaí</h3>
                  <p className="text-xs text-emerald-200 font-medium">Logística Reversa Sustentável</p>
                </div>
              </div>
              <button 
                onClick={() => setCacambaPromptModalOpen(false)}
                className="text-white/80 hover:text-white font-bold text-2xl leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-800/60">
                <span className="text-3xl shrink-0">🌱</span>
                <div className="text-xs text-zinc-700 dark:text-zinc-300 space-y-1">
                  <p className="font-bold text-zinc-900 dark:text-white text-sm">
                    Você acabou de pedir açaí com o fornecedor!
                  </p>
                  <p>
                    Para não acumular resíduos na batedeira/loja, solicite agora a <strong>caçamba de recolhimento</strong> para retirar os caroços e destiná-los ao Ecoponto cadastrado.
                  </p>
                </div>
              </div>

              <div className="bg-zinc-50 dark:bg-zinc-950/60 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 flex justify-between items-center text-xs">
                <span className="text-zinc-600 dark:text-zinc-400 font-medium flex items-center gap-1.5">
                  <span>📍</span> Distância até o Ecoponto:
                </span>
                <span className="font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-2.5 py-0.5 rounded-lg border border-blue-200 dark:border-blue-800">
                  {distColeta.toFixed(1)} km
                </span>
              </div>

              <div className="bg-zinc-50 dark:bg-zinc-950/60 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 flex justify-between items-center text-xs">
                <span className="text-zinc-600 dark:text-zinc-400 font-medium">
                  Valor do frete da Caçamba:
                </span>
                <span className="font-extrabold text-sm text-amber-600 dark:text-amber-400">
                  {formatMoney(freteColeta)}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCacambaPromptModalOpen(false)}
                  className="w-full sm:w-auto px-4 py-2.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 hover:dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold rounded-xl text-xs transition cursor-pointer order-2 sm:order-1 text-center"
                >
                  Depois / Agora Não
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setCacambaPromptModalOpen(false);
                    await handleChamarCacamba();
                  }}
                  className="flex-1 px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-extrabold rounded-xl shadow-md transition text-xs flex items-center justify-center gap-1.5 cursor-pointer order-1 sm:order-2"
                >
                  <span>🚚 Pedir Caçamba Agora ({formatMoney(freteColeta)})</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {currentUser && (
        <OrderChatModal
          isOpen={chatModalData.open}
          onClose={() => setChatModalData({ open: false, orderId: "" })}
          orderId={chatModalData.orderId}
          currentUserId={currentUser.id}
          currentUserName={currentUser.name}
          currentUserRole="loja"
          otherParticipantName={chatModalData.otherName}
          otherParticipantPhone={chatModalData.otherPhone}
          otherParticipantRole={chatModalData.otherRole}
          initialMode={chatModalData.initialMode || 'chat'}
        />
      )}

      {/* Modal Seletor de Fotos */}
      <PhotoPickerModal
        isOpen={photoModalData.open}
        onClose={() => setPhotoModalData(prev => ({ ...prev, open: false }))}
        title={photoModalData.title}
        category={photoModalData.category}
        currentImageUrl={photoModalData.currentUrl}
        onSelectPhoto={(url) => {
          photoModalData.onSelect(url);
          setPhotoModalData(prev => ({ ...prev, open: false }));
        }}
      />

      {/* ALERTA UMA VEZ: atualizar GPS estando no estabelecimento */}
      <LocationAlertModal userRole={currentUser?.role} onUpdateGPS={handleUpdateGPS} />

      {/* BOTÃO FLUTUANTE DE ATENDIMENTO / SUPORTE GERAL */}
      <SupportChatButton currentUser={currentUser} />
      
      <div className="mt-12 mb-6 flex flex-col items-center justify-center">
        <AppSolutionsBrandCard />
      </div>
      <AsaasPartnerBadge variant="footer" className="mt-4 mb-4" />
      </div>
    </PartnerDashboardLayout>
  );
}

