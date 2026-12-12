"use client";

import React, { useState, useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Truck, BookOpen, Share2, Users } from "lucide-react";
import { useAppStore, getRatesForCity, calculateOrderFreight, isCityFeatureEnabled } from "@/store/useAppStore";
import { OrderRatingCard } from "@/components/ratings/OrderRatingCard";
import { OrderTimelineBadges } from "@/components/OrderTimelineBadges";
import type { MapPoint } from "@/components/MapModal";
import {
  buildGoogleMapsUrl,
  findOriginUserForOrder,
  findDestinationUserForOrder,
  isValidCoord,
  joinAddress,
  resolveOrderMapModalData,
} from "@/lib/mapNavigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SupportChatButton } from "@/components/SupportChatButton";
import { supabase } from "@/lib/supabase";
import PartnerActivationGuard from "@/components/PartnerActivationGuard";
import { initAudioUnlock } from "@/lib/soundAlerts";
import { triggerAlert } from "@/lib/appNotify";
import { AsaasPartnerBadge } from "@/components/AsaasPartnerBadge";
import { AppSolutionsBrandCard } from "@/components/AppSolutionsBrandCard";
import { PartnerWithdrawalSection } from "@/components/PartnerWithdrawalSection";
import { PartnerDashboardLayout } from "@/components/PartnerDashboardLayout";
import dynamic from "next/dynamic";

// R41 (desempenho): janelas e abas pesadas só são baixadas depois que a tela abriu
const MapModal = dynamic(() => import("@/components/MapModal").then(m => m.MapModal), { ssr: false });
const PartnerManualModal = dynamic(() => import("@/components/PartnerManualModal").then(m => m.PartnerManualModal), { ssr: false });
const OrderChatModal = dynamic(() => import("@/components/OrderChatModal").then(m => m.OrderChatModal), { ssr: false });
const ShareLandingModal = dynamic(() => import("@/components/ShareLandingModal").then(m => m.ShareLandingModal), { ssr: false });
const PhotoPickerModal = dynamic(() => import("@/components/PhotoPickerModal").then(m => m.PhotoPickerModal), { ssr: false });
const DriverReferralsSection = dynamic(() => import("@/components/referrals/DriverReferralsSection").then(m => m.DriverReferralsSection), { ssr: false });
const MyReceivedRatingsSection = dynamic(() => import("@/components/ratings/MyReceivedRatingsSection").then(m => m.MyReceivedRatingsSection), { ssr: false });

const emptySubscribe = () => () => {};

export default function CaminhaoDashboard() {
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
    isRadarPreview?: boolean;
  }>({ open: false, origem: null, destino: null, motorista: null });
  const [activeTab, setActiveTab] = useState('radar');
  const [gpsSignal, setGpsSignal] = useState<{ state: 'idle' | 'ok' | 'weak' | 'error'; accuracy?: number }>({ state: 'idle' });
  const hasGoodFixRef = React.useRef(false);
  const [pinInputs, setPinInputs] = useState<Record<string, string>>({});
  const [acceptingOrderId, setAcceptingOrderId] = useState<string | null>(null);
  const [partnerManualOpen, setPartnerManualOpen] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const [payingOrderId, setPayingOrderId] = useState<string | null>(null);
  const [chatModalData, setChatModalData] = useState<{ open: boolean; orderId: string; otherName?: string; otherPhone?: string; otherRole?: string; initialMode?: 'chat' | 'report' }>({ open: false, orderId: "" });
  const [shareLandingModalOpen, setShareLandingModalOpen] = useState(false);
  const [photoModalData, setPhotoModalData] = useState<{
    open: boolean;
    title: string;
    category?: 'acai' | 'adicional' | 'b2b' | 'store' | 'transport';
    currentUrl?: string;
    onSelect: (url?: string) => void;
  }>({ open: false, title: '', onSelect: () => {} });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [serverBalance, setServerBalance] = useState<number | null>(null);
  const [indicacoesFlowTab, setIndicacoesFlowTab] = useState<'B2B' | 'COLETA'>('B2B');
  const [myActivePartnerIds, setMyActivePartnerIds] = useState<Set<string>>(new Set());
  const lastAvailableCountRef = React.useRef(0);

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    initAudioUnlock();
    const s = useAppStore.getState();
    if (typeof s.fetchCities === 'function') s.fetchCities();
    // startRealtime já carrega taxas, usuários e pedidos. Modo leve (R41): sem cardápio e fotos das lojas
    s.startRealtime({ lite: true });
  }, []);

  // R80 (AL-13): carregamento inicial do radar; o auto-refresh de 15s e Realtime já rodam no store (evita intervalo duplicado)
  useEffect(() => {
    if (!mounted || !currentUser?.id || currentUser.status === 'paused') return;
    store.fetchOrders(currentUser.id, false);
  }, [mounted, currentUser?.id, currentUser?.status]);

  // Captura contínua do GPS em tempo real quando Online (R77: filtro de precisão <= 100m + refresh ao voltar do Google Maps)
  useEffect(() => {
    if (!mounted || !currentUser || currentUser.status === 'paused' || typeof window === 'undefined' || !navigator.geolocation) {
      setGpsSignal({ state: 'idle' });
      return;
    }

    const handlePos = (pos: GeolocationPosition) => {
      const { latitude, longitude, accuracy } = pos.coords;
      const acc = Math.round(accuracy || 0);
      if (!latitude || !longitude) return;
      if (acc > 100 && hasGoodFixRef.current) {
        setGpsSignal({ state: 'weak', accuracy: acc });
        return;
      }
      if (acc <= 100) hasGoodFixRef.current = true;
      setGpsSignal({ state: acc > 100 ? 'weak' : 'ok', accuracy: acc });
      store.updateUserLocation(currentUser.id, latitude, longitude);
    };

    const handleErr = (err: GeolocationPositionError) => {
      console.warn("Aviso de GPS do Caminhoneiro:", err.message);
      setGpsSignal({ state: 'error' });
    };

    const watchId = navigator.geolocation.watchPosition(handlePos, handleErr, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 10000,
    });

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        navigator.geolocation.getCurrentPosition(handlePos, () => {}, {
          enableHighAccuracy: true,
          timeout: 8000,
          maximumAge: 5000,
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [mounted, currentUser?.id, currentUser?.status]);

  // R76: sincroniza coordenadas mais recentes de origem/destino das corridas ativas
  // para os botões Google Maps espelharem atualizações imediatas.
  const activeParticipantIdsKey = (store.orders || [])
    .filter((o: any) => o && currentUser?.id && o.motoristaId === currentUser.id && !['entregue', 'received', 'delivered', 'completed', 'concluido', 'arquivado', 'cancelado'].includes(String(o.status || '').toLowerCase().trim()))
    .flatMap((o: any) => [o.fornecedorId, o.lojaId, o.origemId, o.clienteId, o.destinoId])
    .filter((id: any): id is string => typeof id === 'string' && id.length > 8)
    .sort()
    .join(',');

  useEffect(() => {
    if (!mounted || activeTab !== 'ativos' || !activeParticipantIdsKey) return;
    const ids = Array.from(new Set(activeParticipantIdsKey.split(',').filter(Boolean)));
    if (ids.length === 0) return;
    let cancelled = false;
    supabase
      .from('users')
      .select('id, latitude, longitude')
      .in('id', ids)
      .then(({ data }) => {
        if (cancelled || !Array.isArray(data)) return;
        const s = useAppStore.getState();
        data.forEach((u: any) => {
          const la = Number(u.latitude || 0);
          const ln = Number(u.longitude || 0);
          if (isValidCoord(la, ln)) s.setLocalUserLocation(String(u.id), la, ln);
        });
      });
    return () => { cancelled = true; };
  }, [mounted, activeTab, activeParticipantIdsKey]);

  const corridasDisponiveis = (store.orders || []).filter((o: any) => {
    if (o.motoristaId) return false;
    if (o.status === 'cancelado' || o.status === 'arquivado' || o.status === 'entregue') return false;
    
    // Coleta (caçamba de caroço) fica disponível assim que o pagamento Pix é confirmado pela loja
    if (o.type === 'COLETA') {
      return o.status === 'pronto' || o.status === 'pendente' || (o.status as string) === 'READY' || (o.status as string) === 'PAID' || (o.status as string) === 'SEARCHING_OPERATOR';
    }
    // Frete B2B fica disponível quando o fornecedor apronta o pedido
    if (o.type === 'B2B') {
      return o.status === 'pronto' || (o.status as string) === 'READY' || (o.status as string) === 'SEARCHING_OPERATOR';
    }
    return false;
  });

  // R68d: alerta completo para cada corrida NOVA (som + vibração + notificação + aviso na tela)
  const corridasIdsKey = corridasDisponiveis.map((o: any) => String(o.id)).sort().join(',');
  const corridasSeenRef = React.useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set(corridasIdsKey ? corridasIdsKey.split(',') : []);
    if (corridasSeenRef.current) {
      ids.forEach((id) => {
        if (!corridasSeenRef.current!.has(id)) {
          triggerAlert('corrida', id, 'Nova corrida disponível!', 'Tem frete ou coleta pronta. Abra o app para aceitar.');
        }
      });
    }
    corridasSeenRef.current = ids;
    lastAvailableCountRef.current = ids.size;
  }, [corridasIdsKey]);

  // R40: hook movido para ANTES dos returns antecipados (React #310 — ordem de hooks)
  const referralsEnabledForEffect = isCityFeatureEnabled(currentUser?.cidade, store.cities, 'referrals_enabled');
  useEffect(() => {
    if (!referralsEnabledForEffect || !currentUser?.id) return;
    supabase.rpc('get_my_referrals', { p_flow: null }).then(({ data }) => {
      const list = Array.isArray(data) ? data : (data?.success && Array.isArray(data.referrals) ? data.referrals : null);
      if (list) {
        const ids = new Set<string>(
          list
            .filter((r: any) => r.status === 'ACTIVE')
            .map((r: any) => String(r.partner_id))
        );
        setMyActivePartnerIds(ids);
      }
    });
  }, [referralsEnabledForEffect, currentUser?.id, activeTab]);

  if (!mounted) {
    return <div className="min-h-screen bg-gray-50 dark:bg-zinc-950 flex items-center justify-center p-6"><p>Carregando...</p></div>;
  }

  const roleStr = String(currentUser?.role || '').toLowerCase();
  const veicStr = String(currentUser?.veiculo || '').toLowerCase();
  const isCaminhaoUser = currentUser && (roleStr === 'caminhao' || (roleStr === 'motorista' && (veicStr.includes('caminh') || veicStr.includes('caçamb'))));

  if (!isCaminhaoUser) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-zinc-950 flex flex-col items-center justify-center p-6 text-center">
        <Truck size={48} className="text-blue-600 mb-4" />
        <h2 className="text-2xl font-bold text-zinc-900 dark:text-white mb-2">Acesso Restrito</h2>
        <p className="text-zinc-500 mb-6">Você precisa estar logado como Caminhoneiro ou Motorista de Caçamba para acessar este painel.</p>
        <button onClick={() => router.push('/login')} className="bg-blue-600 text-white font-bold py-3 px-6 rounded-xl hover:bg-blue-700 transition">
          Fazer Login
        </button>
      </div>
    );
  }

  const rates = getRatesForCity(currentUser?.cidade, store.rates, store.cities) || store.rates || {};
  const referralsEnabled = isCityFeatureEnabled(currentUser?.cidade, store.cities, 'referrals_enabled');
  const ratingsEnabled = isCityFeatureEnabled(currentUser?.cidade, store.cities, 'ratings_enabled');
  const formatMoney = (val: number) => (val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });


  const getDriverFee = (o: any) => {
    if (!o) return 0;
    if (o.taxas?.entregaMotorista && Number(o.taxas.entregaMotorista) > 0) {
      return Number(o.taxas.entregaMotorista);
    }
    const storeUsers = store.users || {};
    const orderCity = o.cidadeOrigem || (o.origemId && storeUsers[o.origemId] ? storeUsers[o.origemId]?.cidade : undefined) || currentUser?.cidade || 'Belém';
    const cityRates = getRatesForCity(orderCity, store.rates, store.cities) || rates || {};
    const dist = Number(o.distancia || 1.0);
    const totalFrete = calculateOrderFreight(o.type || 'B2B', dist, cityRates);
    const platPct = Number(((o.type === 'COLETA' ? cityRates?.col_mot_plat : cityRates?.b2b_mot_plat) ?? 15)) / 100;
    const fee = totalFrete * (1 - platPct);
    return isNaN(fee) ? 0 : fee;
  };

  const isDelivered = (st?: string) => {
    const norm = String(st || '').toLowerCase().trim();
    return ['entregue', 'received', 'delivered', 'completed', 'concluido', 'concluído', 'arquivado'].includes(norm);
  };

  const minhasCorridas = (store.orders || []).filter((o: any) => o.motoristaId === currentUser.id);
  const caminhaoActiveOrders = minhasCorridas.filter((o: any) => !isDelivered(o.status) && o.status !== 'cancelado');
  const caminhaoHistoryOrders = minhasCorridas.filter((o: any) => isDelivered(o.status) || o.status === 'cancelado');
  // Mesmo saldo do servidor usado no saque (igual ao painel do motoboy)
  const ganhosHoje = serverBalance !== null ? serverBalance : minhasCorridas.filter((o: any) => isDelivered(o.status) && !o.payoutDriverDone).reduce((acc: number, curr: any) => acc + getDriverFee(curr), 0);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (currentUser?.id) {
        await Promise.all([
          store.fetchOrders(currentUser.id, true),
          store.fetchAllUsers(true),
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
      console.warn("Erro ao atualizar dados do caminhão:", e);
    } finally {
      setIsRefreshing(false);
    }
  };

  const isPaused = currentUser.status === 'paused';
  const handleToggleStatus = () => {
    const isAsaasApproved = String(currentUser?.asaas_account_status || '').toUpperCase() === 'APPROVED';
    if (!isAsaasApproved) {
      alert("Cadastro incompleto: sua conta bancária Asaas precisa estar aprovada para que você possa ficar online e receber fretes. Conclua o envio de documentos no painel.");
      const el = document.getElementById('asaas-account-card');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    store.updateUserStatus(currentUser.id, isPaused ? 'active' : 'paused');
  };

  const linkAsaasAccount = store.linkAsaasAccount;
  const handleLinkAsaas = async () => {
    if (!currentUser) return;
    alert('Seu saque é analisado e pago na sua subconta Asaas.\n\nPara liberar, abra sua conta e envie os documentos no cartão "Minha conta Asaas", no topo desta página.');
  };

  const renderFreightCard = (o: any) => {
    const isColeta = o.type === 'COLETA';
    const origemUser = findOriginUserForOrder(o, store.users);
    const destinoUser = isColeta
      ? (store.users?.['ecoponto'] || { name: 'Ecoponto Municipal de Caroço', bairro: 'Área de Descarte Ecológico' })
      : findDestinationUserForOrder(o, store.users);

    return (
      <div key={o.id} className={`bg-white dark:bg-zinc-900 p-4 rounded-xl shadow-sm border ${o.status === 'em_rota' ? 'border-amber-400 dark:border-amber-600' : 'border-zinc-200 dark:border-zinc-800'}`}>
        <div className="flex justify-between items-center mb-2">
            <span className="font-extrabold text-zinc-900 dark:text-white text-sm sm:text-base">{o.title}</span>
            <span className="text-base sm:text-lg font-black text-zinc-950 dark:text-white tracking-tight">Líquido: {formatMoney(getDriverFee(o))}</span>
        </div>
        
        <div className="bg-gray-50 dark:bg-zinc-950/50 p-3 rounded-lg text-xs mb-3 flex flex-col gap-1.5 border border-zinc-100 dark:border-zinc-800">
            <div className="flex items-center gap-2">
                <span className="text-sm">📍</span> 
                <div>
                    <span className="text-[10px] font-bold uppercase text-zinc-400 block">{isColeta ? 'Retirar na Loja de Açaí' : 'Retirar no Fornecedor'}</span>
                    <span className="text-zinc-800 dark:text-zinc-200 font-bold">{o.lojaNome || origemUser?.name || 'Loja de Açaí'}</span> 
                    <span className="text-zinc-500 text-[11px]"> ({origemUser?.bairro || o.lojaEndereco || '—'})</span>
                </div>
            </div>
            <div className="flex items-center gap-2 pt-1 border-t border-zinc-200 dark:border-zinc-800">
                <span className="text-sm">🏁</span> 
                <div>
                    <span className="text-[10px] font-bold uppercase text-zinc-400 block">{isColeta ? 'Destino do Caroço' : 'Entregar na Loja'}</span>
                    <span className="text-zinc-800 dark:text-zinc-200 font-bold">{isColeta ? 'Ecoponto Municipal de Caroço' : (o.clienteNome || destinoUser?.name || '—')}</span> 
                    <span className="text-zinc-500 text-[11px]"> ({isColeta ? 'Descarte Ecológico' : (destinoUser?.bairro || '—')})</span>
                </div>
            </div>
            <div className="mt-2 flex flex-col sm:flex-row gap-2 w-full">
              <button 
                  onClick={() => {
                    const resolved = resolveOrderMapModalData(o, store.users, currentUser, {
                      isRadar: false,
                      includeCurrentDriver: true,
                      defaultVehicle: 'Caminhão',
                    });
                    setMapModal({ open: true, ...resolved });
                  }} 
                  className="flex-1 text-blue-600 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/30 p-2.5 rounded-xl font-bold text-center transition border border-blue-200 dark:border-blue-800/80 flex items-center justify-center gap-1.5 text-xs shadow-sm cursor-pointer"
              >
                  🗺️ Ver Mapa ({(o.distancia || 0).toFixed(1)} km)
              </button>
              
              {(() => {
                const origLat = isValidCoord((origemUser as any)?.lat, (origemUser as any)?.lng) ? (origemUser as any).lat : o.originLat;
                const origLng = isValidCoord((origemUser as any)?.lat, (origemUser as any)?.lng) ? (origemUser as any).lng : o.originLng;
                const origBairro = (origemUser as any)?.bairro || o.origem_bairro;
                const origCity = (origemUser as any)?.cidade || o.cidadeOrigem || currentUser?.cidade || 'Belém';
                const origAddress =
                  joinAddress((origemUser as any)?.endereco || o.lojaEndereco, origBairro, origCity) ||
                  joinAddress(o.lojaNome || origemUser?.name, origBairro, origCity);
                const pickupMapsUrl = buildGoogleMapsUrl(origLat, origLng, origAddress, origBairro, origCity);

                const latDest = isColeta
                  ? ((destinoUser as any)?.lat || o.deliveryLat)
                  : (o.deliveryLat || (destinoUser as any)?.lat);
                const lngDest = isColeta
                  ? ((destinoUser as any)?.lng || o.deliveryLng)
                  : (o.deliveryLng || (destinoUser as any)?.lng);

                const hasDistinctDest =
                  isValidCoord(latDest, lngDest) &&
                  (!isValidCoord(origLat, origLng) || Math.abs(Number(latDest) - Number(origLat)) > 0.0001 || Math.abs(Number(lngDest) - Number(origLng)) > 0.0001);
                const destBairro = isColeta ? (destinoUser as any)?.bairro : (o.delivery_bairro || (destinoUser as any)?.bairro);
                const destCity = (destinoUser as any)?.cidade || origCity;
                const destAddress = isColeta
                  ? joinAddress((destinoUser as any)?.endereco || 'Ecoponto Municipal', destBairro, destCity)
                  : (joinAddress(o.deliveryAddress, destBairro, destCity) ||
                     joinAddress((destinoUser as any)?.endereco, (destinoUser as any)?.bairro, destCity) ||
                     joinAddress(o.clienteNome || destinoUser?.name, destCity));

                const mapsUrl = hasDistinctDest
                  ? buildGoogleMapsUrl(latDest, lngDest, destAddress, destBairro, destCity)
                  : buildGoogleMapsUrl(null, null, destAddress, destBairro, destCity);

                return (
                  <>
                    {pickupMapsUrl && (
                      <a 
                        href={pickupMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs transition flex items-center justify-center gap-1.5 shadow-sm text-center"
                      >
                        📍 Google Maps (Retirada)
                      </a>
                    )}
                    {mapsUrl && (
                      <a 
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400 font-bold p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/40 text-xs transition flex items-center justify-center gap-1.5 shadow-sm text-center"
                      >
                        📍 Google Maps (Destino)
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const compradorUser = (o as any).buyerId ? store.users[(o as any).buyerId] : (o.destinoId ? store.users[o.destinoId] : null);
                        const vendedorUser = o.origemId ? store.users[o.origemId] : null;
                        const targetOther = compradorUser || vendedorUser;
                        const isConcluded = o.status === 'entregue' || o.status === 'cancelado' || o.status === 'concluido' || o.status === 'finalizado';

                        setChatModalData({
                          open: true,
                          orderId: o.id,
                          otherName: targetOther?.name || o.clienteNome || 'Comprador/Vendedor',
                          otherPhone: (targetOther as any)?.phone || targetOther?.telefone || '',
                          otherRole: compradorUser ? 'Loja Compradora' : 'Fornecedor',
                          initialMode: isConcluded ? 'report' : 'chat'
                        });
                      }}
                      className={`flex-1 font-bold p-2.5 rounded-xl text-xs transition flex items-center justify-center gap-1.5 shadow-sm text-center ${
                        (o.status === 'entregue' || o.status === 'cancelado')
                          ? 'bg-amber-600 hover:bg-amber-700 text-white'
                          : 'bg-purple-600 hover:bg-purple-700 text-white'
                      }`}
                    >
                      {(o.status === 'entregue' || o.status === 'cancelado') ? '⚠️ Reportar Problema' : '💬 Chat & 📞 Voz'}
                    </button>
                  </>
                );
              })()}
            </div>
        </div>
        <OrderTimelineBadges order={o} className="flex flex-wrap gap-2 mb-3" />
        
        {o.status === 'em_rota' ? (
            <div className="flex flex-col gap-2 w-full">
                {!o.pickedUpAt ? (
                  o.type === 'B2B' ? (
                    <div className="bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 p-4 rounded-xl flex flex-col gap-2.5 shadow-inner">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold flex items-center gap-1">
                          <span>🔑</span> PIN de Retirada (Fornecedor)
                        </p>
                        <span className="text-[10px] bg-amber-200/60 dark:bg-amber-800 text-amber-900 dark:text-amber-100 font-extrabold px-2 py-0.5 rounded">Etapa 1 de 2</span>
                      </div>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                        Peça o PIN impresso na comanda ou na tela do fornecedor para confirmar o carregamento do lote de açaí.
                      </p>
                      <div className="flex gap-2 mt-1">
                        <input 
                          type="text" 
                          maxLength={4} 
                          placeholder="0000" 
                          value={pinInputs[`pickup_${o.id}`] || ''} 
                          onChange={e => setPinInputs(prev => ({ ...prev, [`pickup_${o.id}`]: e.target.value }))}
                          className="w-24 text-center font-black tracking-widest text-xl p-2.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        <button 
                          onClick={() => store.acaoPedido(o.id, 'validar_pin_retirada', pinInputs[`pickup_${o.id}`])} 
                          className="flex-1 bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 px-3 rounded-xl transition shadow-md flex items-center justify-center gap-1.5 text-xs sm:text-sm"
                        >
                          Validar Carregamento
                        </button>
                      </div>
                      <div className="flex justify-end pt-1">
                        <button onClick={() => { if(confirm('Deseja cancelar este transporte?')) store.acaoPedido(o.id, 'cancelar_pedido'); }} className="text-[11px] text-red-600 hover:underline">
                          ❌ Cancelar transporte
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-800 p-4 rounded-xl flex flex-col gap-2.5 shadow-inner">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold flex items-center gap-1">
                          <span>🔑</span> PIN de Confirmação da Coleta (Loja)
                        </p>
                        <span className="text-[10px] bg-orange-200/60 dark:bg-orange-800 text-orange-900 dark:text-orange-100 font-extrabold px-2 py-0.5 rounded">Coleta ESG</span>
                      </div>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                        Ao recolher o caroço na loja, peça o PIN de 4 dígitos que aparece na tela da loja.
                      </p>
                      <div className="flex gap-2 mt-1">
                        <input 
                          type="text" 
                          maxLength={4} 
                          placeholder="0000" 
                          value={pinInputs[o.id] || ''} 
                          onChange={e => setPinInputs(prev => ({ ...prev, [o.id]: e.target.value }))}
                          className="w-24 text-center font-black tracking-widest text-xl p-2.5 rounded-xl border border-orange-300 dark:border-orange-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-orange-500"
                        />
                        <button 
                          onClick={() => store.acaoPedido(o.id, 'validar_pin', pinInputs[o.id])} 
                          className="flex-1 bg-orange-600 hover:bg-orange-700 text-white font-bold py-2.5 px-3 rounded-xl transition shadow-md flex items-center justify-center gap-1.5 text-xs sm:text-sm"
                        >
                          Validar Coleta
                        </button>
                      </div>
                      <div className="flex justify-end pt-1">
                        <button onClick={() => { if(confirm('Deseja cancelar este transporte?')) store.acaoPedido(o.id, 'cancelar_pedido'); }} className="text-[11px] text-red-600 hover:underline">
                          ❌ Cancelar transporte
                        </button>
                      </div>
                    </div>
                  )
                ) : (
                  <div className="flex gap-2 w-full">
                    <button onClick={() => { if(confirm('Deseja cancelar este transporte?')) store.acaoPedido(o.id, 'cancelar_pedido'); }} className="bg-red-100 hover:bg-red-200 text-red-700 text-xs font-bold px-3 py-3 rounded-lg transition">❌ Cancelar</button>
                    <button onClick={() => store.acaoPedido(o.id, 'conf_motorista')} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold py-3 rounded-lg shadow transition flex items-center justify-center gap-1.5">
                      🏁 Cheguei ao Endereço de Destino
                    </button>
                  </div>
                )}
            </div>
        ) : o.status === 'aguardando_cliente' ? (
            <div className="bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-800 p-4 rounded-xl flex flex-col gap-2.5 shadow-inner">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold flex items-center gap-1">
                    <span>🔑</span> {isColeta ? 'PIN de Confirmação da Coleta' : 'PIN de Entrega (Loja Compradora)'}
                  </p>
                  <span className="text-[10px] bg-orange-200/60 dark:bg-orange-800 text-orange-900 dark:text-orange-100 font-extrabold px-2 py-0.5 rounded">{isColeta ? 'Coleta ESG' : 'Etapa 2 de 2'}</span>
                </div>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                  {isColeta 
                    ? 'Peça o PIN de 4 dígitos à loja de açaí para finalizar a coleta de resíduos.' 
                    : 'Peça o PIN de 4 dígitos na tela da loja compradora para finalizar a entrega do açaí.'}
                </p>
                <div className="flex gap-2 mt-1">
                    <input 
                        type="text" 
                        maxLength={4} 
                        placeholder="0000" 
                        value={pinInputs[o.id] || ''} 
                        onChange={e => setPinInputs(prev => ({...prev, [o.id]: e.target.value}))}
                        className="w-24 text-center font-black tracking-widest text-xl p-2.5 rounded-xl border border-orange-300 dark:border-orange-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-orange-500"
                    />
                    <button 
                        onClick={() => store.acaoPedido(o.id, 'validar_pin', pinInputs[o.id])} 
                        className="flex-1 bg-orange-600 hover:bg-orange-700 text-white font-bold py-2.5 px-3 rounded-xl transition shadow-md flex items-center justify-center gap-1.5 text-xs sm:text-sm"
                    >
                        Validar e Finalizar
                    </button>
                </div>
            </div>
        ) : o.status === 'entregue' || o.status === 'arquivado' ? (
            <div className="bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-800 text-xs p-3 rounded-xl flex flex-col gap-2 items-center font-bold">
                <p>✅ Frete Concluído</p>
                {o.payoutDriverDone ? (
                  <span className="text-[10px] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 font-bold px-2 py-1 rounded border border-emerald-200 dark:border-emerald-800/60 shadow-sm flex items-center gap-1">
                    ✅ Repasse Liquidado (R$ {getDriverFee(o).toFixed(2)})
                  </span>
                ) : (
                    <span className="text-[10px] bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 font-bold px-2 py-1 rounded border border-blue-200 dark:border-blue-800/60 shadow-sm flex items-center gap-1">
                      ⏳ Saldo p/ Saque Asaas (R$ {getDriverFee(o).toFixed(2)})
                    </span>
                 )}
                 {ratingsEnabled && currentUser?.id && (
                   <OrderRatingCard
                     order={o}
                     viewerId={currentUser.id}
                     viewerRole="caminhao"
                     ratingsEnabled={ratingsEnabled}
                   />
                 )}
             </div>
         ) : null}
      </div>
    );
  };


  return (
    <PartnerDashboardLayout
      role="caminhao"
      title="Fretes Pesados (B2B / Coleta)"
      roleIcon={<Truck size={24} />}
      themeColor="amber"
      partnerId={currentUser.id}
      partnerName={`${currentUser.name} (${currentUser.veiculo || 'Caminhão'})`}
      partnerPhoto={currentUser.photo}
      onEditPhoto={() => setPhotoModalData({
        open: true,
        title: 'Foto do Caminhão / Motorista',
        category: 'transport',
        currentUrl: currentUser.photo,
        onSelect: (url) => {
          if (currentUser?.id) store.updateStorePhoto(currentUser.id, url);
        }
      })}
      locationText={`${currentUser.bairro ? `Base: ${currentUser.bairro}` : `Cidade: ${currentUser.cidade || 'Belém'}`}${
        !isPaused
          ? gpsSignal.state === 'ok'
            ? ` • 🟢 GPS ativo (±${gpsSignal.accuracy ?? 0}m)`
            : gpsSignal.state === 'weak'
              ? ` • 🟡 GPS fraco (±${gpsSignal.accuracy ?? 0}m)`
              : gpsSignal.state === 'error'
                ? ' • 🔴 GPS sem permissão'
                : ''
          : ''
      }`}
      pixKeyInfo={currentUser.cpfCnpj || currentUser.pixKey}
      statusLabel={isPaused ? 'Offline (Ficar Online)' : 'Online (Recebendo Fretes)'}
      isOnline={!isPaused}
      onToggleStatus={handleToggleStatus}
      isRefreshing={isRefreshing}
      onRefresh={handleRefresh}
      virtualVaultValue={ganhosHoje}
      manualRole="caminhao"
      onOpenShare={() => setShareLandingModalOpen(true)}
      shareModal={<ShareLandingModal isOpen={shareLandingModalOpen} onClose={() => setShareLandingModalOpen(false)} />}
      navigationBar={
        <div className="bg-zinc-100/90 dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-1.5 shadow-sm flex items-center w-full">
          <div className="flex gap-1.5 overflow-x-auto py-0.5 no-scrollbar w-full">
            <button 
              onClick={() => setActiveTab('radar')} 
              className={`py-2 px-3 sm:px-4 font-bold text-xs sm:text-sm rounded-xl transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeTab === 'radar' 
                  ? 'bg-amber-600 text-white shadow-md' 
                  : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <span>📡 Radar de Fretes</span>
              <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${activeTab === 'radar' ? 'bg-amber-800 text-white' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'}`}>
                {corridasDisponiveis.length}
              </span>
            </button>

            <button 
              onClick={() => setActiveTab('ativos')} 
              className={`py-2 px-3 sm:px-4 font-bold text-xs sm:text-sm rounded-xl transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeTab === 'ativos' 
                  ? 'bg-amber-600 text-white shadow-md' 
                  : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <span>📦 Fretes Ativos</span>
              {caminhaoActiveOrders.length > 0 && (
                <span className="bg-amber-500 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full animate-pulse">
                  {caminhaoActiveOrders.length}
                </span>
              )}
            </button>

            <button 
              onClick={() => setActiveTab('historico')} 
              className={`py-2 px-3 sm:px-4 font-bold text-xs sm:text-sm rounded-xl transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                activeTab === 'historico' 
                  ? 'bg-amber-600 text-white shadow-md' 
                  : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <span>📋 Histórico</span>
              <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${activeTab === 'historico' ? 'bg-amber-800 text-white' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'}`}>
                {caminhaoHistoryOrders.length}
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
                {formatMoney(ganhosHoje)}
              </span>
            </button>

            {referralsEnabled && (
              <button 
                onClick={() => setActiveTab('indicacoes')} 
                className={`py-2 px-3 sm:px-4 font-bold text-xs sm:text-sm rounded-xl transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  activeTab === 'indicacoes' 
                    ? 'bg-amber-600 text-white shadow-md' 
                    : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 border border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <Users size={15} />
                <span>🤝 Indicações</span>
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-6">

        {/* 1. ABA: RADAR */}
        {activeTab === 'radar' && (
        <div className="grid grid-cols-1 gap-6 animate-in fade-in zoom-in-95 duration-300">
            <div>
                <h3 className="font-bold text-lg text-zinc-700 dark:text-zinc-200 border-b border-zinc-200 dark:border-zinc-800 pb-2 mb-4">🚨 Radar de Fretes Pesados</h3>
                <div className="space-y-4">
                  {corridasDisponiveis.length === 0 ? (
                    <div className="flex flex-col items-center justify-center p-8 bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-dashed border-zinc-300 dark:border-zinc-700 text-center">
                        <span className="text-4xl mb-3 opacity-50">📡</span>
                        <p className="text-zinc-500 font-medium">Nenhum frete pesado no momento.</p>
                    </div>
                  ) : corridasDisponiveis.map((o: any) => {
                    const isColeta = o.type === 'COLETA';
                    const origem = findOriginUserForOrder(o, store.users) || (o.lojaNome ? { name: o.lojaNome, bairro: o.origem_bairro || o.cidadeOrigem || 'Belém' } : null);
                    const origId = (origem as any)?.id || o.origemId || o.lojaId;
                    const destino = isColeta
                      ? { name: 'Ecoponto Municipal', bairro: 'Área de Descarte Ecológico' }
                      : findDestinationUserForOrder(o, store.users);
                    return (
                      <div key={o.id} className="bg-white dark:bg-zinc-900 p-4 rounded-xl shadow-sm border border-amber-100 dark:border-amber-900/50">
                          <div className="flex justify-between items-center mb-2 flex-wrap gap-1.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-black uppercase text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 px-2 py-1 rounded">
                                  {isColeta ? '🚛 Coleta de Caroço (Caçamba)' : `Nova Rota ${o.type}`}
                                </span>
                                {referralsEnabled && (Boolean(o.is_referred_by_partner) || (origId && myActivePartnerIds.has(origId))) && (
                                  <span className="text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 px-2 py-0.5 rounded-full">
                                    🤝 Te indicou
                                  </span>
                                )}
                              </div>
                              <span className="text-base sm:text-lg font-black text-zinc-950 dark:text-white tracking-tight">Líquido: {formatMoney(getDriverFee(o))}</span>
                          </div>
                          <div className="bg-gray-50 dark:bg-zinc-950/50 p-3 rounded text-sm mb-4 flex flex-col gap-1 border border-zinc-100 dark:border-zinc-800">
                              <div className="flex items-center gap-2">
                                <span className="text-zinc-400 text-xs">📍</span> 
                                <span className="text-zinc-700 dark:text-zinc-300 font-medium">
                                  {isColeta ? `Retirar em: ${o.lojaNome || origem?.name || 'Loja de Açaí'} (${o.origem_bairro || origem?.bairro || 'Belém'})` : (o.origem_bairro || origem?.bairro || '—')}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-zinc-400 text-xs">🏁</span> 
                                <span className="text-zinc-700 dark:text-zinc-300 font-medium">
                                  {isColeta ? 'Descarte: Ecoponto Municipal de Caroço' : (o.delivery_bairro || destino?.bairro || '—')}
                                </span>
                              </div>
                              <button 
                                onClick={() => {
                                  const resolved = resolveOrderMapModalData(o, store.users, currentUser, {
                                    isRadar: true,
                                    includeCurrentDriver: true,
                                    defaultVehicle: 'Caminhão',
                                  });
                                  setMapModal({ open: true, ...resolved });
                                }} 
                                className="mt-2 text-amber-600 bg-amber-100/50 dark:bg-amber-900/20 p-2 rounded-lg font-bold hover:bg-amber-100 dark:hover:bg-amber-900/40 text-center w-full transition border border-amber-200 dark:border-amber-800 text-xs cursor-pointer"
                              >
                                🗺️ Ver Rota de {o.distancia ? o.distancia.toFixed(1) : '0.0'} km
                              </button>
                          </div>
                          <button
                            type="button"
                            disabled={acceptingOrderId === o.id}
                            onClick={async () => {
                              if (acceptingOrderId) return;
                              setAcceptingOrderId(o.id);
                              try {
                                await store.acaoPedido(o.id, 'aceitar_motorista');
                                setActiveTab('ativos');
                              } finally {
                                setAcceptingOrderId(null);
                              }
                            }}
                            className="w-full bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-base font-bold py-3.5 rounded-xl transition shadow-md cursor-pointer"
                          >
                            {acceptingOrderId === o.id ? '⏳ Aceitando...' : (isColeta ? '🚛 Aceitar Coleta' : 'Aceitar Frete')}
                          </button>
                      </div>
                    )
                  })}
                </div>
            </div>
        </div>
        )}

        {/* 2. ABA: FRETES ATIVOS (EM ANDAMENTO) */}
        {activeTab === 'ativos' && (
          <div className="grid grid-cols-1 gap-6 animate-in fade-in zoom-in-95 duration-300">
            <div>
              <h3 className="font-bold text-lg text-zinc-700 dark:text-zinc-200 border-b border-zinc-200 dark:border-zinc-800 pb-2 mb-4 flex items-center justify-between">
                <span>📦 Fretes em Andamento</span>
                <span className="text-xs text-amber-500 font-bold">{caminhaoActiveOrders.length} ativo(s)</span>
              </h3>
              <div className="space-y-4">
                {caminhaoActiveOrders.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-8 bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-dashed border-zinc-300 dark:border-zinc-700 text-center">
                    <span className="text-4xl mb-3 opacity-50">🚚</span>
                    <p className="text-zinc-500 font-medium">Nenhum frete em andamento no momento.</p>
                    <button 
                      onClick={() => setActiveTab('radar')}
                      className="mt-3 text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold py-2 px-4 rounded-xl transition"
                    >
                      Ver Radar de Fretes ({corridasDisponiveis.length})
                    </button>
                  </div>
                ) : (
                  caminhaoActiveOrders.map(o => renderFreightCard(o))
                )}
              </div>
            </div>
          </div>
        )}

        {/* 3. ABA: HISTÓRICO DE FRETES */}
        {activeTab === 'historico' && (
          <div className="grid grid-cols-1 gap-6 animate-in fade-in zoom-in-95 duration-300">
            <div>
              <h3 className="font-bold text-lg text-zinc-700 dark:text-zinc-200 border-b border-zinc-200 dark:border-zinc-800 pb-2 mb-4 flex items-center justify-between">
                <span>📋 Histórico de Fretes</span>
                <span className="text-xs text-zinc-400 font-normal">{caminhaoHistoryOrders.length} frete(s) finalizado(s)</span>
              </h3>
              <div className="space-y-4">
                {caminhaoHistoryOrders.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-8 bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-dashed border-zinc-300 dark:border-zinc-700 text-center">
                    <span className="text-4xl mb-3 opacity-50">📜</span>
                    <p className="text-zinc-500 font-medium">Nenhum frete concluído ainda.</p>
                  </div>
                ) : (
                  caminhaoHistoryOrders.map(o => renderFreightCard(o))
                )}
              </div>
              {ratingsEnabled && currentUser?.id && (
                <div className="mt-6">
                  <MyReceivedRatingsSection userId={currentUser.id} ratingsEnabled={ratingsEnabled} />
                </div>
              )}
            </div>
          </div>
        )}

        {/* 4. ABA: CARTEIRA DIGITAL */}
        {activeTab === 'carteira' && (
          <div className="space-y-6 animate-in fade-in zoom-in-95 duration-300">
            <PartnerWithdrawalSection 
              partnerId={currentUser.id} 
              role="motorista" 
              onBalanceLoaded={setServerBalance}
            />
          </div>
        )}

        {/* 5. ABA: INDICAÇÕES (R39 - B2B e Coleta) */}
        {activeTab === 'indicacoes' && referralsEnabled && (
          <div className="space-y-4 animate-in fade-in zoom-in-95 duration-300">
            <div className="flex gap-2 bg-white dark:bg-zinc-900 p-1.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 w-fit">
              <button
                type="button"
                onClick={() => setIndicacoesFlowTab('B2B')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  indicacoesFlowTab === 'B2B'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                🏭 Cargas B2B (Fornecedores)
              </button>
              <button
                type="button"
                onClick={() => setIndicacoesFlowTab('COLETA')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  indicacoesFlowTab === 'COLETA'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                ♻️ Coleta de Caroço (Lojas)
              </button>
            </div>

            <DriverReferralsSection
              flow={indicacoesFlowTab}
              partnerLabel={indicacoesFlowTab === 'COLETA' ? 'loja' : 'fornecedor'}
              ratingsEnabled={ratingsEnabled}
            />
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
        isRadarPreview={mapModal.isRadarPreview}
      />

      {currentUser && (
        <OrderChatModal
          isOpen={chatModalData.open}
          onClose={() => setChatModalData({ open: false, orderId: "" })}
          orderId={chatModalData.orderId}
          currentUserId={currentUser.id}
          currentUserName={currentUser.name}
          currentUserRole="caminhoneiro"
          otherParticipantName={chatModalData.otherName}
          otherParticipantPhone={chatModalData.otherPhone}
          otherParticipantRole={chatModalData.otherRole}
          initialMode={chatModalData.initialMode || 'chat'}
        />
      )}

      {/* BOTÃO FLUTUANTE DE ATENDIMENTO / SUPORTE GERAL */}
      <SupportChatButton currentUser={currentUser} />

      {/* Modal de Escolha de Foto do Caminhão/Motorista */}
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
      
      <div className="mt-12 mb-6 flex flex-col items-center justify-center">
        <AppSolutionsBrandCard />
      </div>
      <AsaasPartnerBadge variant="footer" className="mt-4 mb-4" />
      </div>
    </PartnerDashboardLayout>
  );
}
