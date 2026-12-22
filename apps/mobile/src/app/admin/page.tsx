"use client";

import React, { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { MinKmFreightFields } from '@/components/admin/MinKmFreightFields';
import { useRouter } from "next/navigation";
import { 
  Settings, Trash2, Search, BookOpen, Zap, ShieldAlert,
  Download, Printer, Filter, Calendar, MapPin, User as UserIcon,
  Clock, CheckCircle, X, Eye, ArrowUpRight, Check, FileSpreadsheet,
  FileText, Layers, Phone, Navigation, ShieldCheck, DollarSign, Share2,
  Menu, ChevronRight
} from "lucide-react";
import { useAppStore, Order, City, CityRates, getRatesForCity, calculateOrderFreight, calculateOrderTaxes, getAuthHeaders } from "@/store/useAppStore";
import { OrderTimelineBadges } from "@/components/OrderTimelineBadges";
import { supabase } from "@/lib/supabase";
import type { MapPoint } from "@/components/MapModal";
import { resolveOrderMapModalData } from "@/lib/mapNavigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AdminComplianceSection, RootBalanceBanner } from "@/components/admin/AdminComplianceSection";
import { AsaasPartnerBadge } from "@/components/AsaasPartnerBadge";
import { AppSolutionsBrandCard } from "@/components/AppSolutionsBrandCard";

import { AdminMfaGuard } from "@/components/admin/AdminMfaGuard";
import { AdminStuckOrdersAlert } from "@/components/admin/AdminStuckOrdersAlert";
import { AdminPendingRefundFeeAlert } from "@/components/admin/AdminPendingRefundFeeAlert";
import { AdminSystemControlCard } from "@/components/admin/AdminSystemControlCard";
import { RefundInfo } from "@/components/RefundInfo";
import { getOrderShortCode, matchesOrderCodeQuery } from "@/lib/orderCode";
import dynamic from "next/dynamic";
import { StoreIcon } from "@/components/StoreIcon";

// R41 (desempenho): janelas e abas pesadas só são baixadas depois que a tela abriu
const MapModal = dynamic(() => import("@/components/MapModal").then(m => m.MapModal), { ssr: false });
const AdminManualModal = dynamic(() => import("@/components/AdminManualModal").then(m => m.AdminManualModal), { ssr: false });
const IncidentReportSection = dynamic(() => import("@/components/IncidentReportSection").then(m => m.IncidentReportSection), { ssr: false });
const AdminSupportSection = dynamic(() => import("@/components/admin/AdminSupportSection").then(m => m.AdminSupportSection), { ssr: false });
const AdminWithdrawalsSection = dynamic(() => import("@/components/admin/AdminWithdrawalsSection").then(m => m.AdminWithdrawalsSection), { ssr: false });
const AdminReconciliationSection = dynamic(() => import("@/components/admin/AdminReconciliationSection").then(m => m.AdminReconciliationSection), { ssr: false });
const AdminSimulatorTab = dynamic(() => import("@/components/admin/AdminSimulatorTab").then(m => m.AdminSimulatorTab), { ssr: false });
const AdminArchitectureTab = dynamic(() => import("@/components/admin/AdminArchitectureTab").then(m => m.AdminArchitectureTab), { ssr: false });
const ShareLandingModal = dynamic(() => import("@/components/ShareLandingModal").then(m => m.ShareLandingModal), { ssr: false });
const AdminTempPasswordButton = dynamic(() => import("@/components/admin/AdminTempPasswordButton").then(m => m.AdminTempPasswordButton), { ssr: false });
const AdminDocumentIssuesSection = dynamic(() => import("@/components/admin/AdminDocumentIssuesSection").then(m => m.AdminDocumentIssuesSection), { ssr: false });
const AdminAccountLinksSection = dynamic(() => import("@/components/admin/AdminAccountLinksSection").then(m => m.AdminAccountLinksSection), { ssr: false });
const AdminLiveMapSection = dynamic(() => import("@/components/admin/AdminLiveMapSection").then(m => m.AdminLiveMapSection), { ssr: false });
const AdminFiscalCloseSection = dynamic(() => import("@/components/admin/AdminFiscalCloseSection").then(m => m.AdminFiscalCloseSection), { ssr: false });
const AdminRatingsSection = dynamic(() => import("@/components/ratings/AdminRatingsSection").then(m => m.AdminRatingsSection), { ssr: false });
const AdminAffiliatesTab = dynamic(() => import("@/components/admin/AdminAffiliatesTab").then(m => m.AdminAffiliatesTab), { ssr: false });
const AdminProfitSharingTab = dynamic(() => import("@/components/admin/AdminProfitSharingTab").then(m => m.AdminProfitSharingTab), { ssr: false });
const AdminPartnerFunnelSection = dynamic(() => import("@/components/admin/AdminPartnerFunnelSection").then(m => m.AdminPartnerFunnelSection), { ssr: false });
const AdminOrderAsaasXray = dynamic(() => import("@/components/admin/AdminOrderAsaasXray").then(m => m.AdminOrderAsaasXray), { ssr: false });

const emptySubscribe = () => () => {};

class AdminErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: any }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("Admin Dashboard Crash Interceptado:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center p-6 text-center">
          <div className="bg-red-950/80 border border-red-800 rounded-2xl p-8 max-w-lg shadow-2xl">
            <h1 className="text-2xl font-bold text-red-400 mb-3 flex items-center justify-center gap-2">
              <span>⚠️</span> Painel Administrativo Recorreu a Falha Restrita
            </h1>
            <p className="text-zinc-300 text-sm mb-6 leading-relaxed">
              Ocorreu uma exceção não capturada no renderizador do painel. A integridade dos dados permaneceu intacta.
            </p>
            <div className="bg-black/50 p-4 rounded-xl text-left text-xs text-red-300 font-mono mb-6 overflow-x-auto max-h-40 border border-red-900/50">
              {String(this.state.error?.message || this.state.error)}
            </div>
            <button
              onClick={() => window.location.reload()}
              className="w-full bg-red-600 hover:bg-red-500 text-white font-bold py-3 px-6 rounded-xl transition shadow-lg"
            >
              🔄 Recarregar Painel Admin
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function AdminPageWrapper() {
  return (
    <AdminErrorBoundary>
      <AdminMfaGuard>
        <AdminDashboardContent />
      </AdminMfaGuard>
    </AdminErrorBoundary>
  );
}

function AdminDashboardContent() {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const store = useAppStore();

  // 2. TODOS os Hooks de Estado (useState) DEVEM ficar no topo sem retornos antecipados
  const orders = store.orders || [];
  const users = store.users || {};
  const cities = store.cities || [];
  const rates: CityRates = store.rates || {
    b2c_plat: 0, b2c_km: 0, b2c_mot_plat: 0,
    b2b_plat: 0, b2b_km: 0, b2b_mot_plat: 0,
    col_plat: 0, col_km: 0, col_mot_plat: 0, col_valor: 0,
    payout_time: '22:00',
    courier_payment_mode: 'KM',
    courier_fixed_fee: 0,
    transporter_payment_mode: 'KM',
    transporter_fixed_fee: 0,
    ecopoint_payment_mode: 'KM',
    ecopoint_fixed_fee: 0,
    asaas_fee_split_actors: 1,
    asaas_pix_fee_fixed: 0.99
  };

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
  const [ratesModalOpen, setRatesModalOpen] = useState(false);
  const [localRates, setLocalRates] = useState<CityRates>(() => rates);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'estrutura' | 'simulador' | 'usuarios' | 'funil_parceiros' | 'pedidos' | 'cidades' | 'ocorrencias' | 'ativacoes' | 'anuncios' | 'suporte' | 'saques' | 'conciliacao' | 'fiscal' | 'mapa' | 'subcontas' | 'repasses' | 'conta' | 'pagamentos' | 'auditoria' | 'afiliados' | 'socios'>('dashboard');
  const [selectedSupportUserId, setSelectedSupportUserId] = useState<string | null>(null);
  const [auditSearchQuery, setAuditSearchQuery] = useState<string>('');
  const [activationConfig, setActivationConfig] = useState<{
    activationFee: number;
    freeQuota: number;
    activationEnabled: boolean;
    subsidizedCount: number;
    paidCount: number;
    pendingCount: number;
    freeSlotsRemaining: number;
    storeFreeQuota: number;
    storeActivationFee: number;
    courierFreeQuota: number;
    courierActivationFee: number;
    stores?: any;
    couriers?: any;
    cityBreakdown?: any[];
    cityConfigs?: Record<string, any>;
  }>({
    activationFee: 12.90,
    freeQuota: 50,
    activationEnabled: true,
    subsidizedCount: 0,
    paidCount: 0,
    pendingCount: 0,
    freeSlotsRemaining: 50,
    storeFreeQuota: 20,
    storeActivationFee: 12.90,
    courierFreeQuota: 30,
    courierActivationFee: 12.90,
    stores: {
      freeQuota: 20,
      activationFee: 12.90,
      subsidizedCount: 0,
      paidCount: 0,
      pendingCount: 0,
      freeSlotsRemaining: 20
    },
    couriers: {
      freeQuota: 30,
      activationFee: 12.90,
      subsidizedCount: 0,
      paidCount: 0,
      pendingCount: 0,
      freeSlotsRemaining: 30
    },
    cityBreakdown: [],
    cityConfigs: {}
  });
  const [selectedActivationCity, setSelectedActivationCity] = useState<string>('all');
  const [cityModalData, setCityModalData] = useState<{
    open: boolean;
    city: string;
    normalizedCity: string;
    storeFreeQuota: number;
    storeActivationFee: number;
    courierFreeQuota: number;
    courierActivationFee: number;
    isCustom: boolean;
  } | null>(null);
  const [isSavingCityModal, setIsSavingCityModal] = useState(false);
  const [adsList, setAdsList] = useState<any[]>([]);
  const [isLoadingAds, setIsLoadingAds] = useState(false);
  const [isSavingAd, setIsSavingAd] = useState(false);
  const [adModalOpen, setAdModalOpen] = useState(false);
  const [editingAd, setEditingAd] = useState<any | null>(null);
  const [adFormData, setAdFormData] = useState<{
    partnerId: string;
    partnerName: string;
    title: string;
    description: string;
    mediaType: 'image' | 'video';
    mediaUrl: string;
    targetUrl: string;
    placement: 'banner' | 'story' | 'both';
    city: string;
    startDate: string;
    endDate: string;
    pricePaid: number;
    active: boolean;
  }>({
    partnerId: '',
    partnerName: '',
    title: '',
    description: '',
    mediaType: 'image',
    mediaUrl: '',
    targetUrl: '',
    placement: 'both',
    city: 'all',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    pricePaid: 50,
    active: true
  });
  const [uploadedMediaList, setUploadedMediaList] = useState<Array<{
    id: string;
    name: string;
    path: string;
    url: string;
    mediaType: 'image' | 'video';
    size: number;
    createdAt: string;
  }>>([]);
  const [isLoadingMediaList, setIsLoadingMediaList] = useState(false);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [mediaUploadProgressText, setMediaUploadProgressText] = useState<string>('');
  const [convertedMediaResult, setConvertedMediaResult] = useState<{
    url: string;
    fileName: string;
    mediaType: 'image' | 'video';
    size?: number;
  } | null>(null);
  const [isUploadingInModal, setIsUploadingInModal] = useState(false);
  const [copiedUrlState, setCopiedUrlState] = useState<string | null>(null);
  const [isClearingMedia, setIsClearingMedia] = useState(false);
  const [deletingMediaPath, setDeletingMediaPath] = useState<string | null>(null);

  const [isSavingActivationConfig, setIsSavingActivationConfig] = useState(false);
  const [isPayingAll, setIsPayingAll] = useState(false);
  const [payAllProgress, setPayAllProgress] = useState<{ current: number; total: number; name: string } | null>(null);
  const [selectedCityToPay, setSelectedCityToPay] = useState<string>('ALL');
  const [newCityName, setNewCityName] = useState('');
  const [citySearchText, setCitySearchText] = useState<string>('');
  const [userFilterRole, setUserFilterRole] = useState<string>('all');
  // R54: filtro por cidade na aba Parceiros → Usuários ('all' | '__none__' | chave normalizada da cidade)
  const [userFilterCity, setUserFilterCity] = useState<string>('all');
  const [userFilterText, setUserFilterText] = useState<string>('');
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [pwdInputText, setPwdInputText] = useState('');
  const [pwdModalMode, setPwdModalMode] = useState<'create' | 'verify'>('verify');
  // R44: funções do modelo antigo (plataforma recebia e repassava) ficam escondidas; dá para mostrar de novo
  const [showLegacy, setShowLegacy] = useState(false);
  useEffect(() => {
    try { setShowLegacy(localStorage.getItem('acaifood_admin_show_legacy') === '1'); } catch (_e) { /* sem armazenamento */ }
  }, []);
  const toggleLegacy = () => {
    setShowLegacy(prev => {
      const next = !prev;
      try { localStorage.setItem('acaifood_admin_show_legacy', next ? '1' : '0'); } catch (_e) { /* sem armazenamento */ }
      return next;
    });
  };
  const [selectedCityForRates, setSelectedCityForRates] = useState<City | null>(null);
  const [isSavingRates, setIsSavingRates] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [adminManualOpen, setAdminManualOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [shareLandingModalOpen, setShareLandingModalOpen] = useState(false);
  const [payingPartnerId, setPayingPartnerId] = useState<string | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<'historical' | 'monthly' | 'daily'>('historical');
  const [orderSearchQuery, setOrderSearchQuery] = useState<string>('');
  const [orderPeriodFilter, setOrderPeriodFilter] = useState<'all' | 'today' | '7days' | 'month'>('all');
  const [orderTypeFilter, setOrderTypeFilter] = useState<'all' | 'B2C' | 'B2B' | 'COLETA'>('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [selectedAuditOrder, setSelectedAuditOrder] = useState<Order | null>(null);
  const [adminBalances, setAdminBalances] = useState<{
    historical: any;
    monthly: any;
    daily: any;
  } | null>(null);

  const fetchAdminBalances = async () => {
    try {
      const { data, error } = await supabase.from('admin_balances').select('*');
      if (error) throw error;
      if (data && data.length > 0) {
        const hist = data.find(d => d.id === 'historical');
        const month = data.find(d => d.id === 'monthly');
        const day = data.find(d => d.id === 'daily');
        setAdminBalances({
          historical: hist || null,
          monthly: month || null,
          daily: day || null
        });
      }
    } catch (err) {
      console.warn("Tabela admin_balances não encontrada ou erro ao carregar. Usando cálculo dinâmico local de fallback.", err);
    }
  };

  const handleResetBalance = async (balanceId: 'historical' | 'monthly' | 'daily') => {
    const label = balanceId === 'historical' ? 'Acumulado Histórico' : balanceId === 'monthly' ? 'Balanço Mensal' : 'Balanço Diário';
    if (!confirm(`Tem certeza de que deseja ZERAR o ${label} financeiro?\n\n(Esta ação redefinirá os totalizadores na tela e no banco de dados para R$ 0,00)`)) return;

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = { 
        'Content-Type': 'application/json'
      };
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const res = await fetch('/api/admin/reset-balances', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ period: balanceId })
      });
      const data = await res.json();

      if (!res.ok || data.error) {
        alert("Erro ao zerar acumulador no banco de dados: " + (data.error || 'Falha de comunicação'));
        return;
      }

      setAdminBalances(prev => {
        const base = prev || {
          historical: { total_orders: 0, total_volume: 0, app_revenue: 0, fornecedores_bruto: 0, fornecedores_liquido: 0, batedeiras_bruto: 0, batedeiras_liquido: 0, motoristas_bruto: 0, motoristas_liquido: 0, caminhoes_bruto: 0, caminhoes_liquido: 0 },
          monthly: { total_orders: 0, total_volume: 0, app_revenue: 0, fornecedores_bruto: 0, fornecedores_liquido: 0, batedeiras_bruto: 0, batedeiras_liquido: 0, motoristas_bruto: 0, motoristas_liquido: 0, caminhoes_bruto: 0, caminhoes_liquido: 0 },
          daily: { total_orders: 0, total_volume: 0, app_revenue: 0, fornecedores_bruto: 0, fornecedores_liquido: 0, batedeiras_bruto: 0, batedeiras_liquido: 0, motoristas_bruto: 0, motoristas_liquido: 0, caminhoes_bruto: 0, caminhoes_liquido: 0 }
        };
        return {
          ...base,
          [balanceId]: {
            total_orders: 0,
            total_volume: 0,
            app_revenue: 0,
            fornecedores_bruto: 0,
            fornecedores_liquido: 0,
            batedeiras_bruto: 0,
            batedeiras_liquido: 0,
            motoristas_bruto: 0,
            motoristas_liquido: 0,
            caminhoes_bruto: 0,
            caminhoes_liquido: 0,
            updated_at: new Date().toISOString()
          }
        };
      });

      showToast(`✅ ${label} zerado com sucesso!`);
      await fetchAdminBalances();
    } catch (err: any) {
      alert("Erro ao atualizar: " + err.message);
    }
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const normalizePartnerRole = (r?: string): 'motorista' | 'loja' | 'fornecedor' | null => {
    const s = String(r || '').toLowerCase().trim();
    if (['motorista', 'motoboy', 'caminhao', 'courier', 'driver'].includes(s)) return 'motorista';
    if (['loja', 'partner', 'batedeira'].includes(s)) return 'loja';
    if (['fornecedor', 'supplier'].includes(s)) return 'fornecedor';
    return null;
  };

  // Função auxiliar centralizada para calcular pedidos pendentes e saldo devido de qualquer usuário parceiro (estritamente pós-PIN)
  const getPendingOrdersAndOwedForUser = (u: any) => {
    const normRole = normalizePartnerRole(u?.role);
    if (!u || !normRole) {
      return { pendingOrders: [] as Order[], amountOwed: 0 };
    }

    const pendingOrders = orders.filter((o: Order) => {
      if (!o) return false;
      // Saldo de repasse liberado ESTRITAMENTE após entrega concluída validada por PIN (exclui 'delivered' que é pré-PIN)
      const validStatuses = [
        'completed', 'received', 'entregue', 'arquivado', 'concluido', 'concluído'
      ];
      const st = String(o.status || '').toLowerCase().trim();
      const isValidOrder = validStatuses.includes(st);
      if (!isValidOrder) return false;

      const snap = (o as any).pricingSnapshot || (o as any).pricing_snapshot || null;
      const isSellerSplit = String(snap?.paymentModel || '').toUpperCase() === 'SELLER_SPLIT';

      if (normRole === 'motorista') {
        // Entrega própria da loja não gera repasse de motorista
        if ((o as any).self_delivery) return false;
        const isThisDriver = o.motoristaId === u.id || (o as any).driver_id === u.id;
        const isPaid = !!o.payoutDriverDone || !!(o as any).payout_driver_done;
        return isThisDriver && !isPaid;
      } else if (normRole === 'loja') {
        // No modelo SELLER_SPLIT a loja já recebeu diretamente na própria subconta no ato do pagamento
        if (isSellerSplit) return false;
        const isThisStore = o.lojaId === u.id || 
                            (o as any).sellerStorefrontId === u.id || 
                            (o as any).seller_storefront_id === u.id || 
                            o.origemId === u.id ||
                            (u.storefronts && u.storefronts.some((sf: any) => sf.id === (o as any).sellerStorefrontId || sf.id === (o as any).seller_storefront_id || sf.id === o.origemId));
        const isPaid = !!o.payoutSellerDone || !!(o as any).payout_seller_done;
        return isThisStore && !isPaid;
      } else {
        // fornecedor
        if (isSellerSplit) return false;
        const isThisSupplier = o.fornecedorId === u.id || 
                               (o as any).sellerStorefrontId === u.id || 
                               (o as any).seller_storefront_id === u.id || 
                               o.origemId === u.id ||
                               (u.storefronts && u.storefronts.some((sf: any) => sf.id === (o as any).sellerStorefrontId || sf.id === (o as any).seller_storefront_id || sf.id === o.origemId));
        const isPaid = !!o.payoutSellerDone || !!(o as any).payout_seller_done;
        return isThisSupplier && !isPaid;
      }
    });

    const amountOwed = pendingOrders.reduce((acc: number, o: Order) => {
      if (normRole === 'motorista') {
        return acc + (o.taxas?.entregaMotorista || (o as any).driver_payout_amount || (o as any).driver_amount || getDynamicTaxes(o).repasseMoto || 0);
      } else if (normRole === 'loja') {
        return acc + (o.taxas?.repasse || (o as any).seller_payout_amount || (o as any).seller_amount || getDynamicTaxes(o).repasseLoja || 0);
      } else {
        return acc + (o.taxas?.repasse || (o as any).seller_payout_amount || (o as any).seller_amount || getDynamicTaxes(o).repasseForn || 0);
      }
    }, 0);

    return { pendingOrders, amountOwed };
  };


  // Pagamento individual de parceiro: o servidor calcula valor, pedidos e destino (subconta Asaas aprovada)
  const pagarParceiro = async (u: any, pendingOrders: Order[], amountOwed: number) => {
    if (!confirm(`Confirmar repasse para ${u.name}?\n\nValor estimado: ${(amountOwed).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} (${pendingOrders.length} pedido(s)).\nO valor final é calculado no servidor e pago na subconta Asaas do parceiro.`)) return;
    setPayingPartnerId(u.id);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: Record<string, string> = {
        'Content-Type': 'application/json'
      };
      if (session?.access_token) {
        authHeaders['Authorization'] = `Bearer ${session.access_token}`;
      }

      const res = await fetch('/api/admin/payout/pay-partner', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ partnerId: u.id })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showToast(`✅ ${data.message || `Repasse enviado para ${u.name}.`}`);
        if (store.currentUser?.id && typeof store.fetchOrders === 'function') await store.fetchOrders(store.currentUser.id, true);
        if (typeof store.fetchAllUsers === 'function') await store.fetchAllUsers(true);
        await fetchAdminBalances();
      } else if (data.code === 'ASAAS_ACCOUNT_NOT_APPROVED') {
        alert(`⚠️ ${u.name}: conta Asaas não aprovada.\n\n${data.error}`);
        showToast(`⚠️ ${u.name}: conta Asaas não aprovada.`);
      } else if (data.status === 'PROCESSING') {
        alert(`⏳ Repasse para ${u.name} em processamento no Asaas.\n\n${data.error || ''}`);
        showToast(`⏳ Repasse para ${u.name} em processamento.`);
        await fetchAdminBalances();
      } else {
        const errorMsg = data.error || 'Erro desconhecido retornado pelo servidor';
        alert(`❌ Falha no repasse para ${u.name}:\n\n${errorMsg}`);
        showToast(`❌ Falha no repasse: ${errorMsg}`);
      }
    } catch (e: any) {
      alert(`❌ Erro de conexão ao repassar para ${u.name}:\n\n${e.message}`);
      showToast(`❌ Erro ao pagar: ${e.message}`);
    } finally {
      setPayingPartnerId(null);
    }
  };

  // Função de Liquidação em Lote para Todos os Parceiros (Geral ou por Cidade)
  const pagarTodosParceiros = async (
    partnersWithOwed: Array<{ user: any; pendingOrders: Order[]; amountOwed: number }>,
    cidadeNome?: string
  ) => {
    if (partnersWithOwed.length === 0) {
      alert(`Não há parceiros com pagamentos pendentes ${cidadeNome ? `em ${cidadeNome}` : 'no momento'}.`);
      return;
    }

    const totalOwedAll = partnersWithOwed.reduce((acc, p) => acc + p.amountOwed, 0);
    const escopoDesc = cidadeNome ? `da cidade de ${cidadeNome}` : 'de TODAS as cidades (Geral)';
    const confirmMsg = `⚡ CONFIRMAR LIQUIDAÇÃO EM LOTE?\n\n` +
      `Escopo: ${escopoDesc}\n` +
      `Total a Liquidar: ${formatMoney(totalOwedAll)}\n` +
      `Quantidade de Parceiros: ${partnersWithOwed.length}\n\n` +
      `O servidor recalcula o saldo de cada parceiro e paga na subconta Asaas aprovada. Parceiros sem conta aprovada são ignorados. Deseja prosseguir?`;

    if (!confirm(confirmMsg)) return;

    setIsPayingAll(true);
    const { data: { session } } = await supabase.auth.getSession();
    const authHeaders: Record<string, string> = {
      'Content-Type': 'application/json'
    };
    if (session?.access_token) {
      authHeaders['Authorization'] = `Bearer ${session.access_token}`;
    }

    let successCount = 0;
    let processingCount = 0;
    let failCount = 0;
    const failureDetails: string[] = [];

    for (let i = 0; i < partnersWithOwed.length; i++) {
      const p = partnersWithOwed[i];
      const u = p.user;

      setPayAllProgress({ current: i + 1, total: partnersWithOwed.length, name: u.name });

      try {
        const res = await fetch('/api/admin/payout/pay-partner', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ partnerId: u.id })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
          successCount++;
        } else if (data.status === 'PROCESSING') {
          processingCount++;
          failureDetails.push(`${u.name}: em processamento no Asaas`);
        } else if (data.code === 'ASAAS_ACCOUNT_NOT_APPROVED') {
          failCount++;
          failureDetails.push(`${u.name}: conta Asaas não aprovada`);
        } else {
          failCount++;
          failureDetails.push(`${u.name}: ${data.error || 'Recusado pelo servidor'}`);
        }
      } catch (_err: any) {
        failCount++;
        failureDetails.push(`${u.name}: ${_err.message}`);
      }
    }

    setIsPayingAll(false);
    setPayAllProgress(null);

    if (failCount > 0 || processingCount > 0) {
      alert(`Relatório de Liquidação (${cidadeNome || 'Geral'}):\n\n✅ Sucessos: ${successCount}\n⏳ Em processamento: ${processingCount}\n❌ Falhas: ${failCount}\n\nDetalhes:\n${failureDetails.join('\n')}`);
    }

    showToast(`✅ Liquidação concluída (${cidadeNome || 'Geral'}): ${successCount} parceiro(s) pago(s). ${processingCount > 0 ? `(${processingCount} em processamento) ` : ''}${failCount > 0 ? `(${failCount} falha(s))` : ''}`);
    if (store.currentUser?.id && typeof store.fetchOrders === 'function') await store.fetchOrders(store.currentUser.id, true);
    if (typeof store.fetchAllUsers === 'function') await store.fetchAllUsers(true);
    await fetchAdminBalances();
  };

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  // 3. Efeitos (useEffect)
  const isAdmin = !!store.currentUser && (
    store.currentUser.role === 'admin' || 
    (store.currentUser.role as string)?.toLowerCase() === 'admin' ||
    (store.currentUser as any)?.is_admin === true ||
    (store.currentUser.email as string)?.toLowerCase() === 'appsolutions76@gmail.com'
  );

  const fetchActivationConfig = async (cityFilter?: string) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = {};
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const targetCity = cityFilter && cityFilter !== 'all' ? cityFilter : '';
      const url = targetCity 
        ? `/api/admin/activation-config?city=${encodeURIComponent(targetCity)}`
        : '/api/admin/activation-config';

      const res = await fetch(url, { headers: authHeaders });
      const data = await res.json();
      if (data && data.success) {
        setActivationConfig(prev => ({
          ...prev,
          activationFee: Number(data.activationFee ?? 12.90),
          freeQuota: Number(data.freeQuota ?? 50),
          activationEnabled: Boolean(data.activationEnabled !== false),
          subsidizedCount: Number(data.subsidizedCount ?? 0),
          paidCount: Number(data.paidCount ?? 0),
          pendingCount: Number(data.pendingCount ?? 0),
          freeSlotsRemaining: Number(data.freeSlotsRemaining ?? 50),
          storeFreeQuota: Number(data.stores?.freeQuota ?? prev.storeFreeQuota ?? 20),
          storeActivationFee: Number(data.stores?.activationFee ?? prev.storeActivationFee ?? data.activationFee ?? 12.90),
          courierFreeQuota: Number(data.couriers?.freeQuota ?? prev.courierFreeQuota ?? 30),
          courierActivationFee: Number(data.couriers?.activationFee ?? prev.courierActivationFee ?? data.activationFee ?? 12.90),
          stores: data.stores || prev.stores,
          couriers: data.couriers || prev.couriers,
          cityBreakdown: data.cityBreakdown || [],
          cityConfigs: data.cityConfigs || {}
        }));
      } else {
        console.warn("Aviso ao carregar config de ativação:", data?.error || res.statusText);
      }
    } catch (_e) {
      console.warn("Aviso ao carregar config de ativação:", _e);
    }
  };

  const handleSaveActivationConfig = async () => {
    setIsSavingActivationConfig(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = { 'Content-Type': 'application/json' };
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const res = await fetch('/api/admin/activation-config', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          activationFee: activationConfig.activationFee,
          freeQuota: (Number(activationConfig.storeFreeQuota) || 0) + (Number(activationConfig.courierFreeQuota) || 0),
          activationEnabled: activationConfig.activationEnabled,
          storeFreeQuota: Number(activationConfig.storeFreeQuota),
          storeActivationFee: Number(activationConfig.storeActivationFee),
          courierFreeQuota: Number(activationConfig.courierFreeQuota),
          courierActivationFee: Number(activationConfig.courierActivationFee),
          cityConfigs: activationConfig.cityConfigs
        })
      });
      const data = await res.json();
      if (data && data.success) {
        showToast("✅ Configurações de vagas e taxas salvas com sucesso!");
        fetchActivationConfig(selectedActivationCity);
      } else {
        alert("Erro ao salvar: " + (data.error || 'Falha'));
      }
    } catch (err: any) {
      alert("Erro ao salvar: " + err.message);
    } finally {
      setIsSavingActivationConfig(false);
    }
  };

  // R54: chave da cidade sem acento/maiúsculas/espaços extras ("Belém", "belem " e "BELÉM" = mesma cidade)
  const cityKey = (c: any) => String(c || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

  const handleOpenCityModal = (cb: any) => {
    const norm = cityKey(cb.normalizedCity || cb.city);
    const existing = activationConfig.cityConfigs?.[norm];
    const isCustom = Boolean(existing);

    setCityModalData({
      open: true,
      city: cb.city,
      normalizedCity: norm,
      isCustom,
      storeFreeQuota: Number(existing?.storeFreeQuota ?? cb.storesFreeQuota ?? activationConfig.storeFreeQuota ?? 30),
      storeActivationFee: Number(existing?.storeActivationFee ?? cb.storesActivationFee ?? activationConfig.storeActivationFee ?? 15),
      courierFreeQuota: Number(existing?.courierFreeQuota ?? cb.couriersFreeQuota ?? activationConfig.courierFreeQuota ?? 30),
      courierActivationFee: Number(existing?.courierActivationFee ?? cb.couriersActivationFee ?? activationConfig.courierActivationFee ?? 15)
    });
  };

  const handleSaveCityModal = async () => {
    if (!cityModalData) return;
    setIsSavingCityModal(true);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = { 'Content-Type': 'application/json' };
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const updatedCityConfigs = { ...(activationConfig.cityConfigs || {}) };
      const normKey = cityKey(cityModalData.normalizedCity || cityModalData.city);
      const rawLowerKey = cityModalData.city.trim().toLowerCase();
      if (rawLowerKey !== normKey) delete updatedCityConfigs[rawLowerKey];

      if (cityModalData.isCustom) {
        updatedCityConfigs[normKey] = {
          storeFreeQuota: Math.max(0, Number(cityModalData.storeFreeQuota) || 0),
          storeActivationFee: Math.max(0, Number(cityModalData.storeActivationFee) || 0),
          courierFreeQuota: Math.max(0, Number(cityModalData.courierFreeQuota) || 0),
          courierActivationFee: Math.max(0, Number(cityModalData.courierActivationFee) || 0),
        };
      } else {
        delete updatedCityConfigs[normKey];
      }

      const res = await fetch('/api/admin/activation-config', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          activationFee: activationConfig.activationFee,
          freeQuota: (Number(activationConfig.storeFreeQuota) || 0) + (Number(activationConfig.courierFreeQuota) || 0),
          activationEnabled: activationConfig.activationEnabled,
          storeFreeQuota: Number(activationConfig.storeFreeQuota),
          storeActivationFee: Number(activationConfig.storeActivationFee),
          courierFreeQuota: Number(activationConfig.courierFreeQuota),
          courierActivationFee: Number(activationConfig.courierActivationFee),
          cityConfigs: updatedCityConfigs
        })
      });

      const data = await res.json();
      if (data && data.success) {
        showToast(`✅ Regras para ${cityModalData.city} salvas com sucesso!`);
        setCityModalData(null);
        fetchActivationConfig(selectedActivationCity);
      } else {
        alert("Erro ao salvar regras da cidade: " + (data.error || 'Falha'));
      }
    } catch (err: any) {
      alert("Erro ao salvar: " + err.message);
    } finally {
      setIsSavingCityModal(false);
    }
  };

  const handleResetCityModal = async () => {
    if (!cityModalData) return;
    if (!confirm(`Deseja remover as regras personalizadas de ${cityModalData.city} e voltar a usar o padrão da plataforma?`)) return;

    setIsSavingCityModal(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = { 'Content-Type': 'application/json' };
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const updatedCityConfigs = { ...(activationConfig.cityConfigs || {}) };
      const normKey = cityKey(cityModalData.normalizedCity || cityModalData.city);
      delete updatedCityConfigs[normKey];
      delete updatedCityConfigs[cityModalData.normalizedCity];
      delete updatedCityConfigs[cityModalData.city.trim().toLowerCase()];

      const res = await fetch('/api/admin/activation-config', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          activationFee: activationConfig.activationFee,
          freeQuota: (Number(activationConfig.storeFreeQuota) || 0) + (Number(activationConfig.courierFreeQuota) || 0),
          activationEnabled: activationConfig.activationEnabled,
          storeFreeQuota: Number(activationConfig.storeFreeQuota),
          storeActivationFee: Number(activationConfig.storeActivationFee),
          courierFreeQuota: Number(activationConfig.courierFreeQuota),
          courierActivationFee: Number(activationConfig.courierActivationFee),
          cityConfigs: updatedCityConfigs
        })
      });

      const data = await res.json();
      if (data && data.success) {
        showToast(`✅ ${cityModalData.city} restaurada para o padrão geral da plataforma!`);
        setCityModalData(null);
        fetchActivationConfig(selectedActivationCity);
      }
    } catch (err: any) {
      alert("Erro ao restaurar: " + err.message);
    } finally {
      setIsSavingCityModal(false);
    }
  };

  const fetchMediaList = async () => {
    setIsLoadingMediaList(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = {};
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const res = await fetch('/api/admin/media-upload', { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        setUploadedMediaList(data.files || []);
      }
    } catch (e) {
      console.error("Erro ao listar mídias:", e);
    } finally {
      setIsLoadingMediaList(false);
    }
  };

  const handleUploadFile = async (file: File, isFromModal = false) => {
    if (!file) return;

    if (isFromModal) {
      setIsUploadingInModal(true);
    } else {
      setIsUploadingMedia(true);
      setMediaUploadProgressText('Enviando e convertendo arquivo em URL pública...');
    }

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = {};
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/admin/media-upload', {
        method: 'POST',
        headers: authHeaders,
        body: formData
      });
      const data = await res.json();

      if (res.ok && data.success && data.url) {
        showToast("✅ Mídia convertida em URL pública com sucesso!");
        if (isFromModal) {
          setAdFormData(prev => ({
            ...prev,
            mediaUrl: data.url,
            mediaType: data.mediaType || (file.type.startsWith('video/') ? 'video' : 'image'),
            title: prev.title || file.name.replace(/\.[^/.]+$/, '')
          }));
        } else {
          setConvertedMediaResult({
            url: data.url,
            fileName: data.fileName || file.name,
            mediaType: data.mediaType || (file.type.startsWith('video/') ? 'video' : 'image'),
            size: data.size || file.size
          });
          fetchMediaList();
        }
      } else {
        alert("Erro no upload da mídia: " + (data.error || 'Falha ao processar arquivo'));
      }
    } catch (err: any) {
      alert("Erro ao enviar mídia: " + err.message);
    } finally {
      setIsUploadingMedia(false);
      setIsUploadingInModal(false);
      setMediaUploadProgressText('');
    }
  };

  const handleDeleteMediaFile = async (path: string) => {
    if (!confirm("Tem certeza de que deseja excluir este arquivo de mídia do armazenamento?")) return;
    setDeletingMediaPath(path);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = { 'Content-Type': 'application/json' };
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const res = await fetch('/api/admin/media-upload', {
        method: 'DELETE',
        headers: authHeaders,
        body: JSON.stringify({ path })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast("🗑️ Arquivo de mídia removido com sucesso!");
        if (convertedMediaResult?.url?.includes(path)) {
          setConvertedMediaResult(null);
        }
        fetchMediaList();
      } else {
        alert("Erro ao remover: " + (data.error || 'Falha de comunicação'));
      }
    } catch (err: any) {
      alert("Erro ao excluir mídia: " + err.message);
    } finally {
      setDeletingMediaPath(null);
    }
  };

  const handleClearAllMedia = async () => {
    if (uploadedMediaList.length === 0) {
      alert("A galeria de mídias já está vazia.");
      return;
    }
    const confirmMsg = `⚠️ EXCLUIR TODO O HISTÓRICO DE MÍDIAS?\n\n` +
      `Serão apagadas todas as ${uploadedMediaList.length} imagens e vídeos hospedados no storage.\n\n` +
      `Tem certeza de que deseja limpar todo o histórico?`;
    if (!confirm(confirmMsg)) return;

    setIsClearingMedia(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = { 'Content-Type': 'application/json' };
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const res = await fetch('/api/admin/media-upload', {
        method: 'DELETE',
        headers: authHeaders,
        body: JSON.stringify({ clearAll: true })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(`🗑️ ${data.message || 'Histórico de mídias limpo com sucesso!'}`);
        setConvertedMediaResult(null);
        fetchMediaList();
      } else {
        alert("Erro ao limpar histórico: " + (data.error || 'Falha de comunicação'));
      }
    } catch (err: any) {
      alert("Erro ao limpar histórico de mídias: " + err.message);
    } finally {
      setIsClearingMedia(false);
    }
  };

  const handleCopyPublicUrl = (url: string) => {
    if (!url) return;
    navigator.clipboard.writeText(url);
    setCopiedUrlState(url);
    showToast("📋 URL copiada para a área de transferência!");
    setTimeout(() => {
      setCopiedUrlState(null);
    }, 3000);
  };

  const fetchAds = async () => {
    setIsLoadingAds(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = {};
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const res = await fetch('/api/admin/ads', { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        setAdsList(data.ads || []);
      }
    } catch (e) {
      console.error("Erro ao carregar anúncios:", e);
    } finally {
      setIsLoadingAds(false);
    }
  };

  const handleSaveAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adFormData.title.trim() || !adFormData.mediaUrl.trim()) {
      alert("Por favor, preencha o título e a URL da mídia (imagem ou vídeo).");
      return;
    }
    setIsSavingAd(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = { 'Content-Type': 'application/json' };
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const isAct = adFormData.active !== false;
      const targetVal = adFormData.targetUrl.trim();
      const isWa = targetVal.includes('whatsapp') || targetVal.includes('wa.me');
      const isHttp = targetVal.startsWith('http') || targetVal.startsWith('/');
      const targetType = isWa ? 'whatsapp' : isHttp ? 'url' : 'store';

      const payload = {
        action: 'save',
        ad: {
          ...(editingAd ? { id: editingAd.id } : {}),
          ...adFormData,
          advertiserName: adFormData.partnerName || 'AçaíFood Oficial',
          partnerName: adFormData.partnerName || 'AçaíFood Oficial',
          targetValue: targetVal,
          targetUrl: targetVal,
          targetType,
          isActive: isAct,
          active: isAct
        }
      };

      const res = await fetch('/api/admin/ads', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (res.ok && data.success) {
        showToast(editingAd ? "✅ Anúncio atualizado com sucesso!" : "✅ Anúncio comercial criado com sucesso!");
        setAdModalOpen(false);
        setEditingAd(null);
        if (data.ads) {
          setAdsList(data.ads);
        } else {
          fetchAds();
        }
      } else {
        alert("Erro ao salvar anúncio: " + (data.error || 'Falha de autorização ou comunicação'));
      }
    } catch (err: any) {
      alert("Erro ao salvar: " + err.message);
    } finally {
      setIsSavingAd(false);
    }
  };

  const handleToggleAdStatus = async (ad: any) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = { 'Content-Type': 'application/json' };
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const res = await fetch('/api/admin/ads', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          action: 'toggle',
          adId: ad.id
        })
      });
      const data = await res.json();

      if (res.ok && data.success) {
        const currentlyActive = ad.isActive !== false && ad.active !== false;
        showToast(currentlyActive ? "⏸️ Anúncio pausado!" : "▶️ Anúncio ativado!");
        if (data.ads) {
          setAdsList(data.ads);
        } else {
          fetchAds();
        }
      } else {
        alert("Erro ao alterar status: " + (data.error || 'Falha de autorização'));
      }
    } catch (err: any) {
      alert("Erro ao alterar status: " + err.message);
    }
  };

  const handleDeleteAd = async (adId: string) => {
    if (!confirm("Tem certeza que deseja excluir este anúncio comercial?")) return;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = { 'Content-Type': 'application/json' };
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const res = await fetch('/api/admin/ads', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          action: 'delete',
          adId
        })
      });
      const data = await res.json();

      if (res.ok && data.success) {
        showToast("🗑️ Anúncio excluído com sucesso!");
        if (data.ads) {
          setAdsList(data.ads);
        } else {
          fetchAds();
        }
      } else {
        alert("Erro ao excluir: " + (data.error || 'Falha de autorização'));
      }
    } catch (err: any) {
      alert("Erro ao excluir: " + err.message);
    }
  };

  const handleDeleteUser = async (targetUser: any) => {
    if (!targetUser?.id) return;
    const userName = targetUser.name || targetUser.email || 'este usuário';
    if (!confirm(`ATENÇÃO: Tem certeza de que deseja EXCLUIR DEFINITIVAMENTE a conta de "${userName}"?\n\nEsta ação removerá o usuário, seus pedidos e todos os dados vinculados do banco de dados e não pode ser desfeita.`)) {
      return;
    }

    setDeletingUserId(targetUser.id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      // 1. Rota administrativa de exclusão definitiva (encerra a subconta Asaas antes,
      //    e recusa a exclusão se o Asaas não encerrar)
      const res = await fetch('/api/admin/delete-user', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ userId: targetUser.id })
      });

      const data = await res.json();

      if (!res.ok || data.error) {
        throw new Error(data.error || 'Falha na exclusão pelo servidor');
      }

      // 2. Atualizar store Zustand removendo o usuário
      useAppStore.setState((state: any) => {
        const newUsers = { ...state.users };
        delete newUsers[targetUser.id];
        return { users: newUsers };
      });

      showToast(`🗑️ Usuário ${userName} excluído com sucesso!`);
      if (typeof store.fetchAllUsers === 'function') {
        await store.fetchAllUsers(true);
      }
    } catch (err: any) {
      console.error("Erro ao excluir usuário:", err);
      alert(`Erro ao excluir usuário: ${err.message || 'Falha de comunicação com o servidor'}`);
    } finally {
      setDeletingUserId(null);
    }
  };

  const handleGrantFreeActivation = async (targetUserId: string) => {
    if (!confirm("Deseja conceder isenção gratuita e homologar este parceiro manualmente?")) return;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const authHeaders: any = { 'Content-Type': 'application/json' };
      if (session?.access_token) authHeaders['Authorization'] = `Bearer ${session.access_token}`;

      const res = await fetch('/api/asaas/activation', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          userId: targetUserId,
          forceFounder: true
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showToast("✅ Isenção concedida com sucesso ao parceiro!");
        if (typeof store.fetchAllUsers === 'function') store.fetchAllUsers();
        fetchActivationConfig();
      } else {
        alert("Erro ao conceder isenção: " + (data.error || 'Falha de comunicação'));
      }
    } catch (err: any) {
      alert("Erro: " + err.message);
    }
  };

  useEffect(() => {
    if (isAdmin) {
       const s = useAppStore.getState();
       if (typeof s.fetchAllUsers === 'function') s.fetchAllUsers();
       if (typeof s.startRealtime === 'function') s.startRealtime();
       if (typeof s.fetchOrders === 'function' && s.currentUser?.id) s.fetchOrders(s.currentUser.id);
       if (typeof s.fetchCities === 'function') s.fetchCities();
       if (typeof s.fetchRates === 'function') s.fetchRates();
       fetchAdminBalances();
       fetchActivationConfig();
       fetchAds();
    }
  }, [isAdmin]);

  // 4. Funções auxiliares
  const formatMoney = (val?: number | null) => (val ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const safeTime = (dateStr?: string | null) => {
    if (!dateStr) return null;
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return null;
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (_e) {
      return null;
    }
  };

  const isCaminhaoUser = (u: any) => {
    if (!u) return false;
    const roleStr = String(u.role || '').toLowerCase();
    const veicStr = String(u.veiculo || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (roleStr === 'caminhao' || roleStr === 'caminhoneiro') return true;
    if (roleStr === 'motorista') {
      return veicStr.includes('caminh') || veicStr.includes('cacamb') || veicStr.includes('truck') || veicStr.includes('dump');
    }
    return veicStr.includes('caminh') || veicStr.includes('cacamb') || veicStr.includes('truck') || veicStr.includes('dump');
  };

  const isMotoboyUser = (u: any) => {
    if (!u) return false;
    const roleStr = String(u.role || '').toLowerCase();
    if (isCaminhaoUser(u)) return false;
    if (roleStr === 'motoboy') return true;
    if (roleStr === 'motorista') return true;
    const veicStr = String(u.veiculo || '').toLowerCase();
    return veicStr.includes('moto');
  };

  const userCounts = useMemo(() => {
    const all = Object.values(users).filter(Boolean);
    let clientes = 0;
    let lojas = 0;
    let fornecedores = 0;
    let motoboys = 0;
    let caminhoneiros = 0;
    let admins = 0;
    let outros = 0;

    all.forEach((u: any) => {
      const role = (u.role || '').toLowerCase();

      if (role === 'admin') {
        admins++;
      } else if (role === 'loja') {
        lojas++;
      } else if (role === 'fornecedor') {
        fornecedores++;
      } else if (isCaminhaoUser(u)) {
        caminhoneiros++;
      } else if (isMotoboyUser(u)) {
        motoboys++;
      } else if (role === 'cliente' || role === 'customer' || !role) {
        clientes++;
      } else {
        outros++;
      }
    });

    return {
      total: all.length,
      clientes,
      lojas,
      fornecedores,
      motoboys,
      caminhoneiros,
      admins,
      outros
    };
  }, [users]);

  const userCityOptions = (() => {
    const map = new Map<string, { label: string; count: number }>();
    let semCidade = 0;
    Object.values(users).forEach((u: any) => {
      if (!u) return;
      const k = cityKey(u.cidade);
      if (!k) { semCidade++; return; }
      const cur = map.get(k);
      if (cur) cur.count++;
      else map.set(k, { label: String(u.cidade).trim(), count: 1 });
    });
    const list = Array.from(map.entries())
      .map(([key, v]) => ({ key, label: v.label, count: v.count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));
    return { list, semCidade };
  })();

  const filteredUsers = Object.values(users).filter((u: any) => {
    if (!u) return false;

    if (userFilterCity !== 'all') {
      const k = cityKey(u.cidade);
      if (userFilterCity === '__none__') { if (k) return false; }
      else if (k !== userFilterCity) return false;
    }
    
    if (userFilterRole !== 'all') {
      const role = (u.role || '').toLowerCase();

      if (userFilterRole === 'cliente') {
        if (role !== 'cliente' && role !== 'customer' && role !== '') return false;
      } else if (userFilterRole === 'loja') {
        if (role !== 'loja') return false;
      } else if (userFilterRole === 'fornecedor') {
        if (role !== 'fornecedor') return false;
      } else if (userFilterRole === 'motoboy') {
        if (!isMotoboyUser(u)) return false;
      } else if (userFilterRole === 'caminhao') {
        if (!isCaminhaoUser(u)) return false;
      } else if (userFilterRole === 'motorista') {
        if (!isMotoboyUser(u) && !isCaminhaoUser(u)) return false;
      } else if (userFilterRole === 'admin') {
        if (role !== 'admin') return false;
      } else {
        if (role !== userFilterRole) return false;
      }
    }

    const search = userFilterText.toLowerCase();
    if (search) {
       const nameMatch = (u.name || '').toLowerCase().includes(search);
       const emailMatch = (u.email || '').toLowerCase().includes(search);
       const bairroMatch = (u.bairro || '').toLowerCase().includes(search);
       const phoneMatch = ((u.telefone || (u as any).phone || '') as string).toLowerCase().includes(search);
       const cpfMatch = ((u.cpfCnpj || (u as any).cpf_cnpj || '') as string).toLowerCase().includes(search);
       if (!nameMatch && !emailMatch && !bairroMatch && !phoneMatch && !cpfMatch) return false;
    }
    return true;
  });

  const filteredCities = (cities || []).filter((c: City) => {
    if (!c || !c.name) return false;
    if (!citySearchText.trim()) return true;
    return c.name.toLowerCase().includes(citySearchText.toLowerCase().trim());
  });

  const partnerList = useMemo(() => {
    return Object.values(users).filter((u: any) => u && u.role !== 'cliente' && u.role !== 'admin');
  }, [users]);

  const subsidizedPartnersCount = useMemo(() => {
    return Math.min(activationConfig.freeQuota, Math.max(activationConfig.subsidizedCount, 0));
  }, [activationConfig.freeQuota, activationConfig.subsidizedCount]);

  const freeSlotsLeft = useMemo(() => {
    return Math.max(0, activationConfig.freeQuota - subsidizedPartnersCount);
  }, [activationConfig.freeQuota, subsidizedPartnersCount]);



  // 6. Cálculos de Dashboard
  // 6. Cálculos de Dashboard
  const concluidos = orders.filter((o: Order) => o && ['entregue', 'arquivado', 'received', 'completed', 'concluido'].includes(String(o.status || '').toLowerCase().trim()));
  
  const getDynamicTaxes = (o: Order) => {
    if (!o) return { repasseLoja: 0, repasseForn: 0, repasseMoto: 0, platVenda: 0, platEntrega: 0, pctVenda: null as number | null, pctFrete: null as number | null, entregaTotal: 0, freteCliente: 0, asaasTotal: 0, asaasVendedor: 0, asaasEntregador: 0, asaasPlataforma: 0, platLiquida: 0, freteSubsidioLoja: 0, totalCliente: 0, fromSnapshot: false };
    const orderCity = (o as any).cidadeOrigem || (o.lojaId && users[o.lojaId] ? users[o.lojaId]?.cidade : undefined);
    const activeRates = getRatesForCity(orderCity, rates, cities);
    return calculateOrderTaxes(o, activeRates, users);
  };

  const getClientPaymentStatus = (o: Order) => {
    if (o.status === 'aguardando_pagamento' && !o.paidAt) {
      return { shortLabel: 'Cobrado (Não Pago)', fullLabel: 'Valor Cobrado do Cliente (Aguardando Pix)', isPaid: false, tone: 'amber' as const };
    }
    if (o.status === 'cancelado' && !o.paidAt) {
      return { shortLabel: 'Total (Não Pago)', fullLabel: 'Valor do Pedido (Cancelado sem Pagamento)', isPaid: false, tone: 'zinc' as const };
    }
    return { shortLabel: 'Pago pelo Cliente', fullLabel: 'Valor Pago pelo Cliente (Pix)', isPaid: true, tone: 'emerald' as const };
  };

  // R42: só pedidos concluídos (pós-PIN) geram repasse/receita (cancelados, estornados e pré-PIN não entram nos totais)
  const isFinalizedOrder = (o: Order) => ['entregue', 'arquivado', 'received', 'completed', 'concluido'].includes(String(o?.status || '').toLowerCase().trim());

  const isMoto = (motId?: string | null) => { 
    if (!motId || typeof motId !== 'string') return false;
    const m = users[motId];
    if (!m) return false;
    const roleStr = String(m.role || '').toLowerCase();
    const veicStr = String(m.veiculo || '').toLowerCase();
    return roleStr === 'motoboy' || (roleStr === 'motorista' && (!veicStr || veicStr.includes('moto'))) || veicStr.includes('moto'); 
  };

  const isCaminhao = (motId?: string | null) => { 
    if (!motId || typeof motId !== 'string') return false;
    const m = users[motId];
    if (!m) return false;
    const roleStr = String(m.role || '').toLowerCase();
    const veicStr = String(m.veiculo || '').toLowerCase();
    return roleStr === 'caminhao' || (roleStr === 'motorista' && (veicStr.includes('caminh') || veicStr.includes('caçamb'))) || veicStr.includes('caminh') || veicStr.includes('caçamb'); 
  };

  const getFilteredLocalStats = (period: 'historical' | 'monthly' | 'daily') => {
    const now = new Date();
    
    // Filtra os pedidos com base no período selecionado
    const periodOrders = orders.filter((o: Order) => {
      if (!o) return false;
      if (period === 'historical') return true;
      if (!o.createdAt) return false;
      const d = new Date(o.createdAt);
      if (isNaN(d.getTime())) return false;
      if (period === 'daily') {
        return d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      }
      if (period === 'monthly') {
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      }
      return true;
    });

    const concluidosList = periodOrders.filter((o: Order) => ['entregue', 'arquivado', 'received', 'completed', 'concluido'].includes(String(o.status || '').toLowerCase().trim()));
    const aceitosList = periodOrders.filter((o: Order) => ['preparo', 'pronto', 'em_rota', 'aguardando_cliente', 'entregue', 'arquivado', 'received', 'delivered', 'completed', 'concluido'].includes(String(o.status || '').toLowerCase().trim()));
    const canceladosList = periodOrders.filter((o: Order) => o.status === 'cancelado');
    const emRotaList = periodOrders.filter((o: Order) => o.status === 'em_rota' || o.status === 'aguardando_cliente');

    let localVendas = 0, localFretes = 0, localMov = 0, localAsaasPlat = 0;
    let localBatBruto = 0, localBatLiq = 0;
    let localFornBruto = 0, localFornLiq = 0;
    let localMotBruto = 0, localMotLiq = 0;
    let localCamBruto = 0, localCamLiq = 0;

    concluidosList.forEach((o: Order) => {
      const dyn = getDynamicTaxes(o);
      localVendas += dyn.platVenda || 0;
      localFretes += dyn.platEntrega || 0;
      localAsaasPlat += dyn.asaasPlataforma || 0;
      localMov += (o.valor || 0) + (dyn.entregaTotal || 0);

      if (o.type === 'B2C' || !o.type) {
        localBatBruto += o.valor || 0;
        localBatLiq += dyn.repasseLoja || 0;
      } else if (o.type === 'B2B') {
        localFornBruto += o.valor || 0;
        localFornLiq += dyn.repasseForn || 0;
      }

      if (isMoto(o.motoristaId)) {
        localMotBruto += dyn.entregaTotal || 0;
        localMotLiq += dyn.repasseMoto || 0;
      } else if (isCaminhao(o.motoristaId)) {
        localCamBruto += dyn.entregaTotal || 0;
        localCamLiq += dyn.repasseMoto || 0;
      }
    });

    return {
      ordersCount: periodOrders.length,
      aceitos: aceitosList.length,
      cancelados: canceladosList.length,
      emRota: emRotaList.length,
      concluidosCount: concluidosList.length,
      volume: localMov,
      // R42: receita líquida (comissões menos a parte da tarifa Asaas paga pela plataforma)
      appRev: localVendas + localFretes - localAsaasPlat,
      comissaoBruta: localVendas + localFretes,
      comissaoVendas: localVendas,
      comissaoFrete: localFretes,
      tarifaAsaasPlataforma: localAsaasPlat,
      fornBruto: localFornBruto,
      fornLiq: localFornLiq,
      batBruto: localBatBruto,
      batLiq: localBatLiq,
      motBruto: localMotBruto,
      motLiq: localMotLiq,
      camBruto: localCamBruto,
      camLiq: localCamLiq
    };
  };

  const localStatsBrowser = getFilteredLocalStats(selectedPeriod);

  // R44: números da Visão Geral calculados no servidor com todos os pedidos (o navegador só tem os 200 mais recentes)
  const [serverStats, setServerStats] = useState<Record<string, any>>({});
  const [serverStatsTick, setServerStatsTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/admin/dashboard-stats?period=${selectedPeriod}`, { headers: await getAuthHeaders(), cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && json?.success && json.stats) {
          setServerStats(prev => ({ ...prev, [selectedPeriod]: json.stats }));
        }
      } catch (_e) { /* mantém o cálculo local */ }
    })();
    return () => { cancelled = true; };
  }, [selectedPeriod, orders.length, serverStatsTick]);
  const localStats = (serverStats[selectedPeriod] as typeof localStatsBrowser) || localStatsBrowser;

  const currentOrdersCount = localStats.ordersCount;
  const currentConcluidosCount = localStats.concluidosCount;
  const currentAppRevenue = localStats.appRev;
  const currentVolumeTotal = localStats.volume;
  
  const currentFornBruto = localStats.fornBruto;
  const currentFornLiq = localStats.fornLiq;
  
  const currentBatBruto = localStats.batBruto;
  const currentBatLiq = localStats.batLiq;
  
  const currentMotBruto = localStats.motBruto;
  const currentMotLiq = localStats.motLiq;
  
  const currentCamBruto = localStats.camBruto;
  const currentCamLiq = localStats.camLiq;

  const totais = {
      pedidos: localStats.ordersCount,
      aceitos: localStats.aceitos,
      cancelados: localStats.cancelados,
      concluidos: localStats.concluidosCount,
      emRota: localStats.emRota,
      receitaVendas: localStats.appRev,
      receitaBruta: Number((localStats as any).comissaoBruta ?? 0),
      receitaFretes: 0,
      // R50: taxas da plataforma separadas (vendas x transporte) e tarifa Asaas da plataforma
      taxasVendas: Number((localStats as any).comissaoVendas ?? 0),
      taxasTransporte: Number((localStats as any).comissaoFrete ?? 0),
      tarifaPlataforma: Number((localStats as any).tarifaAsaasPlataforma ?? 0)
  };

  const partnersWithPendingPayouts = useMemo(() => {
    const list: Array<{ user: any; pendingOrders: Order[]; amountOwed: number }> = [];
    Object.values(users).forEach((u: any) => {
      if (u && normalizePartnerRole(u.role)) {
        const { pendingOrders, amountOwed } = getPendingOrdersAndOwedForUser(u);
        if (amountOwed > 0) {
          list.push({ user: u, pendingOrders, amountOwed });
        }
      }
    });
    return list;
  }, [users, orders, rates, cities]);

  const totalOwedAllPartners = useMemo(() => {
    return partnersWithPendingPayouts.reduce((acc: number, curr: any) => acc + curr.amountOwed, 0);
  }, [partnersWithPendingPayouts]);

  const pendingPayoutsByCity = useMemo(() => {
    const map: Record<string, { cityName: string; partners: typeof partnersWithPendingPayouts; totalOwed: number }> = {};
    partnersWithPendingPayouts.forEach((item: any) => {
      const rawCity = (item.user.cidade || (item.pendingOrders[0] as any)?.cidade || 'Belém').trim();
      const city = rawCity || 'Belém';
      if (!map[city]) {
        map[city] = { cityName: city, partners: [], totalOwed: 0 };
      }
      map[city].partners.push(item);
      map[city].totalOwed += item.amountOwed;
    });
    return map;
  }, [partnersWithPendingPayouts]);

  const currentActivePartners = useMemo(() => {
    if (selectedCityToPay === 'ALL') {
      return partnersWithPendingPayouts;
    }
    return pendingPayoutsByCity[selectedCityToPay]?.partners || [];
  }, [selectedCityToPay, partnersWithPendingPayouts, pendingPayoutsByCity]);

  const currentActiveOwedTotal = useMemo(() => {
    return currentActivePartners.reduce((acc: number, curr: any) => acc + curr.amountOwed, 0);
  }, [currentActivePartners]);

  const filteredOrdersForReport = useMemo(() => {
    return orders.filter((o: Order) => {
      if (!o) return false;
      
      // Status filter
      if (orderStatusFilter !== 'all') {
        if (orderStatusFilter === 'aguardando_pagamento' && o.status !== 'aguardando_pagamento') return false;
        if (orderStatusFilter === 'concluidos' && !(o.status === 'entregue' || o.status === 'arquivado')) return false;
        if (orderStatusFilter === 'em_rota' && o.status !== 'em_rota') return false;
        if (orderStatusFilter === 'preparo' && !(o.status === 'preparo' || o.status === 'pronto')) return false;
        if (orderStatusFilter === 'pendentes' && o.status !== 'pendente') return false;
        if (orderStatusFilter === 'aguardando_pin' && o.status !== 'aguardando_cliente') return false;
        if (orderStatusFilter === 'bloqueado_pin' && !((o as any).status === 'PIN_LOCKED' || (o as any).status === 'bloqueado_pin')) return false;
        if (orderStatusFilter === 'cancelados' && o.status !== 'cancelado') return false;
        if (orderStatusFilter === 'estornados' && !(o.status === 'cancelado' && (Number((o as any).refundValue || 0) > 0 || !!(o as any).refundReceiptUrl))) return false;
        if (orderStatusFilter === 'aguardando_tarifa_estorno' && String((o as any).asaasRefundStatus || '').toUpperCase() !== 'AWAITING_FEE_AUTHORIZATION') return false;
        if (orderStatusFilter === 'estorno_falhou' && String((o as any).asaasRefundStatus || '').toUpperCase() !== 'REFUND_FAILED') return false;
      }

      // Type filter
      if (orderTypeFilter !== 'all') {
        const oType = o.type || 'B2C';
        if (oType !== orderTypeFilter) return false;
      }

      // Period filter
      if (orderPeriodFilter !== 'all' && o.createdAt) {
        const orderDate = new Date(o.createdAt);
        const now = new Date();
        if (orderPeriodFilter === 'today') {
          const isToday = orderDate.getDate() === now.getDate() &&
                          orderDate.getMonth() === now.getMonth() &&
                          orderDate.getFullYear() === now.getFullYear();
          if (!isToday) return false;
        } else if (orderPeriodFilter === '7days') {
          const diffTime = Math.abs(now.getTime() - orderDate.getTime());
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          if (diffDays > 7) return false;
        } else if (orderPeriodFilter === 'month') {
          const isThisMonth = orderDate.getMonth() === now.getMonth() &&
                              orderDate.getFullYear() === now.getFullYear();
          if (!isThisMonth) return false;
        }
      }

      // Search Query filter
      if (orderSearchQuery.trim()) {
        const q = orderSearchQuery.toLowerCase().trim();
        const idMatch = matchesOrderCodeQuery(o.id, q, o.orderNumber);
        const clientMatch = (o.clienteNome || (o.clienteId && users[o.clienteId]?.name) || '').toLowerCase().includes(q);
        const phoneMatch = (o.clienteTelefone || (o.clienteId && (users[o.clienteId]?.telefone || (users[o.clienteId] as any)?.phone)) || '').toLowerCase().includes(q);
        const storeMatch = (o.lojaNome || (o.lojaId && users[o.lojaId]?.name) || '').toLowerCase().includes(q);
        const driverMatch = (o.motoristaNome || (o.motoristaId && users[o.motoristaId]?.name) || '').toLowerCase().includes(q);
        const addressMatch = (o.deliveryAddress || (o.destinoId && users[o.destinoId]?.endereco) || '').toLowerCase().includes(q);
        const refMatch = (o.deliveryReference || '').toLowerCase().includes(q);
        const pinMatch = (o.deliveryPin || '').toLowerCase().includes(q);
        const asaasMatch = (o.asaasPaymentId || '').toLowerCase().includes(q);

        if (!idMatch && !clientMatch && !phoneMatch && !storeMatch && !driverMatch && !addressMatch && !refMatch && !pinMatch && !asaasMatch) {
          return false;
        }
      }

      return true;
    });
  }, [orders, orderStatusFilter, orderTypeFilter, orderPeriodFilter, orderSearchQuery, users]);

  const reportMetrics = useMemo(() => {
    let totalOrders = filteredOrdersForReport.length;
    let totalProductVolume = 0;
    let totalFreightVolume = 0;
    let totalClientPaid = 0;
    let totalPlatformFee = 0;
    let totalPlatformGross = 0;
    let totalAsaasFee = 0;
    let totalDriverNet = 0;
    let totalSellerNet = 0;

    filteredOrdersForReport.forEach((o: Order) => {
      // R42: valores financeiros somam só pedidos concluídos (cancelado/estornado não tem repasse)
      if (!isFinalizedOrder(o)) return;
      const dyn = getDynamicTaxes(o);
      totalProductVolume += (o.valor || 0);
      totalFreightVolume += (dyn.entregaTotal || 0);
      totalClientPaid += (dyn.totalCliente ?? ((o.valor || 0) + (dyn.freteCliente || 0)));
      totalPlatformFee += (dyn.platLiquida || 0);
      totalPlatformGross += (dyn.platVenda || 0) + (dyn.platEntrega || 0);
      totalAsaasFee += (dyn.asaasTotal || 0);
      totalDriverNet += (dyn.repasseMoto || 0);
      if (o.type === 'B2B') {
        totalSellerNet += (dyn.repasseForn || 0);
      } else {
        totalSellerNet += (dyn.repasseLoja || 0);
      }
    });

    return {
      totalOrders,
      totalProductVolume,
      totalFreightVolume,
      totalGrossVolume: totalProductVolume + totalFreightVolume,
      totalClientPaid,
      totalPlatformFee,
      totalPlatformGross,
      totalAsaasFee,
      totalDriverNet,
      totalSellerNet
    };
  }, [filteredOrdersForReport, rates, cities, users]);

  const handleExportOrdersCSV = () => {
    if (filteredOrdersForReport.length === 0) {
      alert("Nenhum pedido encontrado nos filtros atuais para exportar.");
      return;
    }

    const headers = [
      "ID Pedido",
      "Data / Hora Criacao",
      "Tipo",
      "Status",
      "Cliente (Quem Pediu)",
      "Telefone Cliente",
      "Endereco de Entrega",
      "Bairro / Referencia",
      "Loja / Origem (De Onde Saiu)",
      "Entregador (Quem Levou)",
      "Veiculo",
      "Valor Pago Cliente (R$)",
      "Valor Produtos (R$)",
      "Valor Frete Total (R$)",
      "Frete Pago Cliente (R$)",
      "Subsidio Frete Vendedor (R$)",
      "Comissao App Bruta (R$)",
      "Tarifa Pix Asaas (R$)",
      "Receita App Liquida (R$)",
      "Repasse Vendedor (R$)",
      "Repasse Entregador (R$)",
      "Distancia (km)",
      "PIN Retirada",
      "PIN Entrega",
      "ID Transacao Asaas",
      "Hora Aceite",
      "Hora Pronto",
      "Hora Coletado",
      "Hora Chegada",
      "Hora Finalizado"
    ];

    const rows = filteredOrdersForReport.map((o: Order) => {
      const dyn = getDynamicTaxes(o);
      const uClient = o.clienteId ? users[o.clienteId] : null;
      const uStore = o.lojaId ? users[o.lojaId] : null;
      const uDriver = o.motoristaId ? users[o.motoristaId] : null;

      return [
        `"${o.id}"`,
        `"${o.createdAt ? new Date(o.createdAt).toLocaleString('pt-BR') : ''}"`,
        `"${o.type || 'B2C'}"`,
        `"${o.status}"`,
        `"${(o.clienteNome || uClient?.name || 'Cliente').replace(/"/g, '""')}"`,
        `"${(o.clienteTelefone || uClient?.telefone || (uClient as any)?.phone || '').replace(/"/g, '""')}"`,
        `"${(o.deliveryAddress || uClient?.endereco || '').replace(/"/g, '""')}"`,
        `"${(o.deliveryReference || uClient?.bairro || '').replace(/"/g, '""')}"`,
        `"${(o.lojaNome || uStore?.name || '').replace(/"/g, '""')}"`,
        `"${(o.motoristaNome || uDriver?.name || 'Não atribuído').replace(/"/g, '""')}"`,
        `"${(uDriver?.veiculo || 'moto').replace(/"/g, '""')}"`,
        `"${(dyn.totalCliente ?? ((o.type === 'COLETA' ? 0 : (o.valor || 0)) + (dyn.freteCliente || 0))).toFixed(2).replace('.', ',')}"`,
        `"${(o.valor || 0).toFixed(2).replace('.', ',')}"`,
        `"${(dyn.entregaTotal || 0).toFixed(2).replace('.', ',')}"`,
        `"${(dyn.freteCliente || 0).toFixed(2).replace('.', ',')}"`,
        `"${(dyn.freteSubsidioLoja || 0).toFixed(2).replace('.', ',')}"`,
        `"${((dyn.platVenda || 0) + (dyn.platEntrega || 0)).toFixed(2).replace('.', ',')}"`,
        `"${(dyn.asaasTotal || 0).toFixed(2).replace('.', ',')}"`,
        `"${(dyn.platLiquida || 0).toFixed(2).replace('.', ',')}"`,
        `"${((o.type === 'B2B' ? dyn.repasseForn : dyn.repasseLoja) || 0).toFixed(2).replace('.', ',')}"`,
        `"${(dyn.repasseMoto || 0).toFixed(2).replace('.', ',')}"`,
        `"${(o.distancia || 0).toFixed(1).replace('.', ',')}"`,
        `"${o.pickupPin || (o as any).pickup_pin || ''}"`,
        `"${o.deliveryPin || ''}"`,
        `"${o.asaasPaymentId || ''}"`,
        `"${safeTime(o.acceptedAt) || ''}"`,
        `"${safeTime(o.readyAt) || ''}"`,
        `"${safeTime(o.pickedUpAt) || ''}"`,
        `"${safeTime(o.deliveredAt) || ''}"`,
        `"${safeTime(o.receivedAt) || ''}"`
      ].join(';');
    });

    const csvContent = "\uFEFF" + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Relatorio_Auditoria_Pedidos_AcaiFood_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("📥 Relatório CSV exportado com sucesso!");
  };

  const triggerA4Print = (contentHtml: string) => {
    let container = document.getElementById('admin-report-print-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'admin-report-print-container';
      document.body.appendChild(container);
    }
    container.innerHTML = contentHtml;
    document.body.classList.add('print-a4-mode');

    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.body.classList.remove('print-a4-mode');
        if (container) container.innerHTML = '';
      }, 500);
    }, 150);
  };

  const handlePrintOrdersReport = () => {
    if (filteredOrdersForReport.length === 0) {
      alert("Nenhum pedido selecionado para imprimir no relatório A4.");
      return;
    }

    const reportHtml = `
      <div style="font-family: Arial, Helvetica, sans-serif; color: #111; padding: 20px; font-size: 11px;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #7c3aed; padding-bottom: 12px; margin-bottom: 16px;">
          <div>
            <h1 style="font-size: 18px; font-weight: 800; color: #581c87; margin: 0;">AÇAÍFOOD — RELATÓRIO EXECUTIVO E AUDITORIA DE PEDIDOS</h1>
            <p style="font-size: 10px; color: #666; margin: 4px 0 0 0;">Gestão Operacional, Financeira e Rastreabilidade Completa (Formato A4)</p>
          </div>
          <div style="text-align: right; font-size: 10px; color: #555;">
            <p style="margin: 0;"><strong>Emissão:</strong> ${new Date().toLocaleString('pt-BR')}</p>
            <p style="margin: 2px 0 0 0;"><strong>Total no Filtro:</strong> ${reportMetrics.totalOrders} pedidos</p>
          </div>
        </div>

        <!-- Cards de Resumo Financeiro A4 -->
        <div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-bottom: 18px;">
          <div style="border: 1px solid #ddd; padding: 8px; border-radius: 6px; background: #ecfdf5; border-color: #6ee7b7;">
            <div style="font-size: 9px; color: #065f46; text-transform: uppercase; font-weight: bold;">Pago pelos Clientes</div>
            <div style="font-size: 13px; font-weight: bold; color: #047857; margin-top: 2px;">${formatMoney(reportMetrics.totalClientPaid)}</div>
            <div style="font-size: 8px; color: #555; margin-top: 1px;">Bruto c/ frete: ${formatMoney(reportMetrics.totalGrossVolume)}</div>
          </div>
          <div style="border: 1px solid #ddd; padding: 8px; border-radius: 6px; background: #fafafa;">
            <div style="font-size: 9px; color: #666; text-transform: uppercase; font-weight: bold;">Total Fretes</div>
            <div style="font-size: 13px; font-weight: bold; color: #2563eb; margin-top: 2px;">${formatMoney(reportMetrics.totalFreightVolume)}</div>
          </div>
          <div style="border: 1px solid #ddd; padding: 8px; border-radius: 6px; background: #faf5ff; border-color: #d8b4fe;">
            <div style="font-size: 9px; color: #7e22ce; text-transform: uppercase; font-weight: bold;">Receita App (bruta / líquida)</div>
            <div style="font-size: 13px; font-weight: bold; color: #6b21a8; margin-top: 2px;">${formatMoney(reportMetrics.totalPlatformGross)} / ${formatMoney(reportMetrics.totalPlatformFee)}</div>
          </div>
          <div style="border: 1px solid #ddd; padding: 8px; border-radius: 6px; background: #f0fdf4; border-color: #86efac;">
            <div style="font-size: 9px; color: #15803d; text-transform: uppercase; font-weight: bold;">Repasse Vendas</div>
            <div style="font-size: 13px; font-weight: bold; color: #166534; margin-top: 2px;">${formatMoney(reportMetrics.totalSellerNet)}</div>
          </div>
          <div style="border: 1px solid #ddd; padding: 8px; border-radius: 6px; background: #fffbeb; border-color: #fde68a;">
            <div style="font-size: 9px; color: #b45309; text-transform: uppercase; font-weight: bold;">Repasse Entregadores</div>
            <div style="font-size: 13px; font-weight: bold; color: #92400e; margin-top: 2px;">${formatMoney(reportMetrics.totalDriverNet)}</div>
          </div>
        </div>

        <!-- Tabela Formal A4 -->
        <table style="width: 100%; border-collapse: collapse; font-size: 9.5px; margin-bottom: 20px;">
          <thead>
            <tr style="background: #f3f4f6; border-top: 1px solid #ccc; border-bottom: 1.5px solid #999;">
              <th style="padding: 6px 4px; text-align: left;">ID / Data</th>
              <th style="padding: 6px 4px; text-align: left;">Tipo</th>
              <th style="padding: 6px 4px; text-align: left;">Cliente</th>
              <th style="padding: 6px 4px; text-align: left;">Loja / Origem</th>
              <th style="padding: 6px 4px; text-align: left;">Entregador</th>
              <th style="padding: 6px 4px; text-align: right;">Pago Cliente</th>
              <th style="padding: 6px 4px; text-align: right;">Produtos</th>
              <th style="padding: 6px 4px; text-align: right;">Frete</th>
              <th style="padding: 6px 4px; text-align: right;">Receita App (líq.)</th>
              <th style="padding: 6px 4px; text-align: right;">Repasse Vendedor</th>
              <th style="padding: 6px 4px; text-align: right;">Repasse Motoboy</th>
              <th style="padding: 6px 4px; text-align: center;">Status</th>
              <th style="padding: 6px 4px; text-align: center;">PIN</th>
            </tr>
          </thead>
          <tbody>
            ${filteredOrdersForReport.map((o: Order, idx: number) => {
              const dyn = getDynamicTaxes(o);
              const uClient = o.clienteId ? users[o.clienteId] : null;
              const uStore = o.lojaId ? users[o.lojaId] : null;
              const uDriver = o.motoristaId ? users[o.motoristaId] : null;
              const bg = idx % 2 === 0 ? '#ffffff' : '#f9fafb';

              return `
                <tr style="background: ${bg}; border-bottom: 1px solid #e5e7eb;">
                  <td style="padding: 5px 4px; font-family: monospace; font-weight: bold;">
                    #${getOrderShortCode(o.id, o.orderNumber)}<br/>
                    <span style="font-size: 8px; font-weight: normal; color: #666;">${o.createdAt ? new Date(o.createdAt).toLocaleDateString('pt-BR') : ''}</span>
                  </td>
                  <td style="padding: 5px 4px; font-weight: bold; color: #4b5563;">${o.type || 'B2C'}</td>
                  <td style="padding: 5px 4px;">
                    <strong>${(o.clienteNome || uClient?.name || 'Cliente')}</strong><br/>
                    <span style="font-size: 8px; color: #666;">${(o.deliveryAddress || uClient?.endereco || '').slice(0, 32)}</span>
                  </td>
                  <td style="padding: 5px 4px;">
                    <strong>${(o.lojaNome || uStore?.name || 'Loja')}</strong>
                  </td>
                  <td style="padding: 5px 4px;">
                    ${o.motoristaId ? (o.motoristaNome || uDriver?.name || 'Entregador') : '<span style="color:#999;">---</span>'}
                  </td>
                  <td style="padding: 5px 4px; text-align: right; color: #047857; font-weight: bold;">${formatMoney(dyn.totalCliente ?? ((o.type === 'COLETA' ? 0 : (o.valor || 0)) + (dyn.freteCliente || 0)))}</td>
                  <td style="padding: 5px 4px; text-align: right;">${formatMoney(o.valor)}</td>
                  <td style="padding: 5px 4px; text-align: right;">${formatMoney(dyn.entregaTotal)}${(dyn.freteSubsidioLoja || 0) > 0.005 ? `<br/><span style="font-size: 7.5px; color: #0e7490;">Subs. ${formatMoney(dyn.freteSubsidioLoja)}</span>` : ''}</td>
                  <td style="padding: 5px 4px; text-align: right; color: #7e22ce; font-weight: bold;">${formatMoney(dyn.platLiquida || 0)}</td>
                  <td style="padding: 5px 4px; text-align: right; color: #166534; font-weight: bold;">${formatMoney(o.type === 'B2B' ? dyn.repasseForn : dyn.repasseLoja)}</td>
                  <td style="padding: 5px 4px; text-align: right; color: #92400e; font-weight: bold;">${formatMoney(dyn.repasseMoto)}</td>
                  <td style="padding: 5px 4px; text-align: center; text-transform: uppercase; font-size: 8.5px; font-weight: bold;">${o.status}</td>
                  <td style="padding: 5px 4px; text-align: center; font-family: monospace; font-weight: bold;">${o.deliveryPin || '-'}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <!-- Rodapé do Relatório A4 -->
        <div style="border-top: 1px solid #ccc; padding-top: 8px; font-size: 8.5px; color: #777; display: flex; justify-content: space-between;">
          <span>AçaíFood — Sistema Integrado de Delivery e Logística de Açaí</span>
          <span>Documento Oficial de Prestação de Contas e Auditoria — Folha A4</span>
        </div>
      </div>
    `;

    triggerA4Print(reportHtml);
  };

  const handlePrintAuditOrderA4 = (order: Order) => {
    const dyn = getDynamicTaxes(order);
    const uClient = order.clienteId ? users[order.clienteId] : null;
    const uStore = order.lojaId ? users[order.lojaId] : null;
    const uDriver = order.motoristaId ? users[order.motoristaId] : null;

    const html = `
      <div style="font-family: Arial, Helvetica, sans-serif; color: #111; padding: 25px; font-size: 11px;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #7c3aed; padding-bottom: 12px; margin-bottom: 20px;">
          <div>
            <h1 style="font-size: 20px; font-weight: 800; color: #581c87; margin: 0;">FICHA DE AUDITORIA DE PEDIDO #${getOrderShortCode(order.id, order.orderNumber)}</h1>
            <p style="font-size: 10px; color: #666; margin: 4px 0 0 0;">ID Completo: ${order.id} | AçaíFood</p>
          </div>
          <div style="text-align: right; font-size: 10px;">
            <p style="margin: 0;"><strong>Status:</strong> <span style="text-transform: uppercase; font-weight: bold; color: #7c3aed;">${order.status}</span></p>
            ${(order.pickupPin || (order as any).pickup_pin) ? `
              <p style="margin: 2px 0 0 0;"><strong>PIN Retirada:</strong> <span style="font-family: monospace; font-weight: 900; font-size: 12px; color: #d97706;">${order.pickupPin || (order as any).pickup_pin}</span></p>
            ` : ''}
            <p style="margin: 2px 0 0 0;"><strong>PIN Entrega:</strong> <span style="font-family: monospace; font-weight: 900; font-size: 12px;">${order.deliveryPin || 'Sem PIN'}</span></p>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 20px;">
          <div style="border: 1px solid #ddd; padding: 12px; border-radius: 8px; background: #fafafa;">
            <strong style="color: #1d4ed8; font-size: 11px;">👤 CLIENTE (QUEM PEDIU)</strong>
            <p style="margin: 6px 0 2px 0; font-size: 12px; font-weight: bold;">${order.clienteNome || uClient?.name || 'Cliente Final'}</p>
            <p style="margin: 2px 0; color: #555;">Telefone: ${order.clienteTelefone || uClient?.telefone || (uClient as any)?.phone || 'Não informado'}</p>
            <p style="margin: 2px 0; color: #555;">Entrega: ${order.deliveryAddress || uClient?.endereco || 'Não informado'}</p>
            <p style="margin: 2px 0; color: #555;">Ref: ${order.deliveryReference || uClient?.bairro || 'Sem referência'}</p>
          </div>

          <div style="border: 1px solid #ddd; padding: 12px; border-radius: 8px; background: #fafafa;">
            <strong style="color: #047857; font-size: 11px;">🏪 ORIGEM (LOJA / PRODUTOR)</strong>
            <p style="margin: 6px 0 2px 0; font-size: 12px; font-weight: bold;">${order.lojaNome || uStore?.name || 'Loja Parceira'}</p>
            <p style="margin: 2px 0; color: #555;">Telefone: ${uStore?.telefone || (uStore as any)?.phone || 'Não informado'}</p>
            <p style="margin: 2px 0; color: #555;">Endereço: ${uStore?.endereco || uStore?.bairro || 'Não informado'}</p>
            <p style="margin: 2px 0; color: #555;">Praça: ${uStore?.cidade || (order as any).cidadeOrigem || 'Belém'}</p>
          </div>

          <div style="border: 1px solid #ddd; padding: 12px; border-radius: 8px; background: #fafafa;">
            <strong style="color: #b45309; font-size: 11px;">🛵 ENTREGADOR (QUEM LEVOU)</strong>
            <p style="margin: 6px 0 2px 0; font-size: 12px; font-weight: bold;">${order.motoristaNome || uDriver?.name || 'Não atribuído'}</p>
            <p style="margin: 2px 0; color: #555;">Veículo: ${(uDriver?.veiculo || 'moto').toUpperCase()}</p>
            <p style="margin: 2px 0; color: #555;">Telefone: ${uDriver?.telefone || (uDriver as any)?.phone || 'Não informado'}</p>
            <p style="margin: 2px 0; color: #555;">Distância: ${(order.distancia || 0).toFixed(1)} km</p>
          </div>
        </div>

        <!-- Linha do Tempo -->
        <div style="border: 1px solid #ddd; padding: 12px; border-radius: 8px; margin-bottom: 20px; background: #fdfdfd;">
          <strong style="color: #581c87; font-size: 11px;">🕒 LINHA DO TEMPO E REGISTRO DE HORÁRIOS</strong>
          <div style="display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; margin-top: 8px; text-align: center; font-size: 9.5px;">
            <div style="padding: 6px; background: #f3f4f6; border-radius: 4px;"><strong>Criado:</strong><br/>${safeTime(order.createdAt) || '---'}</div>
            <div style="padding: 6px; background: #f3f4f6; border-radius: 4px;"><strong>Aceito:</strong><br/>${safeTime(order.acceptedAt) || '---'}</div>
            <div style="padding: 6px; background: #f3f4f6; border-radius: 4px;"><strong>Pronto:</strong><br/>${safeTime(order.readyAt) || '---'}</div>
            <div style="padding: 6px; background: #f3f4f6; border-radius: 4px;"><strong>Coletado:</strong><br/>${safeTime(order.pickedUpAt) || '---'}</div>
            <div style="padding: 6px; background: #f3f4f6; border-radius: 4px;"><strong>Chegou:</strong><br/>${safeTime(order.deliveredAt) || '---'}</div>
            <div style="padding: 6px; background: #f3f4f6; border-radius: 4px;"><strong>Concluído:</strong><br/>${safeTime(order.receivedAt) || '---'}</div>
          </div>
        </div>

        <!-- Divisão Financeira -->
        ${(() => {
          const paySt = getClientPaymentStatus(order);
          const totalPaid = dyn.totalCliente ?? ((order.type === 'COLETA' ? 0 : (order.valor || 0)) + (dyn.freteCliente || 0));
          const hasSubsidy = (dyn.freteSubsidioLoja || 0) > 0.005;
          const sellerName = order.type === 'B2B' ? 'Fornecedor' : 'Loja';
          const sellerNet = order.type === 'B2B' ? dyn.repasseForn : order.type === 'COLETA' ? 0 : dyn.repasseLoja;
          const appGross = Number(((dyn.platVenda || 0) + (dyn.platEntrega || 0)).toFixed(2));
          const splitSum = Number(((sellerNet || 0) + (dyn.repasseMoto || 0) + (dyn.platLiquida || 0) + (dyn.asaasTotal || 0)).toFixed(2));
          const isUnpaid = !paySt.isPaid;
          const bannerBg = isUnpaid ? '#fffbeb' : '#ecfdf5';
          const bannerBorder = isUnpaid ? '#fcd34d' : '#6ee7b7';
          const bannerColor = isUnpaid ? '#92400e' : '#065f46';
          return `
            <div style="border: 1px solid #d8b4fe; background: #faf5ff; padding: 12px; border-radius: 8px; margin-bottom: 20px;">
              <strong style="color: #6b21a8; font-size: 11px;">💰 DECOMPOSIÇÃO FINANCEIRA E REPASSES</strong>

              <!-- Destaque: Valor Pago pelo Cliente -->
              <div style="margin-top: 8px; padding: 10px 12px; border-radius: 8px; background: ${bannerBg}; border: 1.5px solid ${bannerBorder}; display: flex; justify-content: space-between; align-items: center; gap: 12px;">
                <div>
                  <div style="font-size: 9.5px; text-transform: uppercase; font-weight: bold; color: ${bannerColor};">${paySt.fullLabel}</div>
                  <div style="font-size: 9.5px; color: #374151; margin-top: 3px;">
                    ${order.type === 'COLETA'
                      ? `Taxa de coleta (frete): <strong>${formatMoney(dyn.freteCliente)}</strong>`
                      : `Produtos: <strong>${formatMoney(order.valor)}</strong> + Frete pago pelo cliente: <strong>${formatMoney(dyn.freteCliente)}</strong> = <strong>${formatMoney(totalPaid)}</strong>`
                    }
                  </div>
                  ${order.type !== 'COLETA' ? `
                    <div style="font-size: 8.5px; color: #555; margin-top: 2px;">
                      ${hasSubsidy
                        ? `Frete total da corrida: ${formatMoney(dyn.entregaTotal)} — cliente pagou ${formatMoney(dyn.freteCliente)} e ${sellerName} subsidiou ${formatMoney(dyn.freteSubsidioLoja)} (descontado do repasse do vendedor).`
                        : `Frete total da corrida: ${formatMoney(dyn.entregaTotal)} (100% pago pelo cliente, sem subsídio da ${sellerName.toLowerCase()}).`
                      }
                    </div>
                  ` : ''}
                </div>
                <div style="font-size: 18px; font-weight: 800; color: ${bannerColor}; white-space: nowrap;">
                  ${formatMoney(totalPaid)}
                </div>
              </div>

              <!-- Destino do Valor (Split) -->
              <div style="font-size: 9px; font-weight: bold; color: #6b21a8; text-transform: uppercase; margin: 10px 0 6px 0;">
                Para onde foi o valor pago pelo cliente (Divisão / Split)
              </div>
              <div style="display: grid; grid-template-columns: repeat(${order.type === 'COLETA' ? 3 : 4}, 1fr); gap: 8px;">
                ${order.type !== 'COLETA' ? `
                  <div style="padding: 8px; background: #fff; border-radius: 6px; border: 1px solid #bbf7d0;">
                    <span style="font-size: 8.5px; color: #15803d; text-transform: uppercase; font-weight: bold;">Repasse ${sellerName}</span><br/>
                    <strong style="font-size: 13px; color: #166534;">${formatMoney(sellerNet)}</strong>
                    <div style="font-size: 8px; color: #555; margin-top: 4px; line-height: 1.35;">
                      Produtos ${formatMoney(order.valor)} − Comissão ${formatMoney(dyn.platVenda)}${hasSubsidy ? ` − Subsídio ${formatMoney(dyn.freteSubsidioLoja)}` : ''}${dyn.asaasVendedor > 0 ? ` − Asaas ${formatMoney(dyn.asaasVendedor)}` : ''}
                    </div>
                  </div>
                ` : ''}
                <div style="padding: 8px; background: #fff; border-radius: 6px; border: 1px solid #fde68a;">
                  <span style="font-size: 8.5px; color: #b45309; text-transform: uppercase; font-weight: bold;">Repasse Entregador</span><br/>
                  <strong style="font-size: 13px; color: #92400e;">${formatMoney(dyn.repasseMoto)}</strong>
                  <div style="font-size: 8px; color: #555; margin-top: 4px; line-height: 1.35;">
                    Frete total ${formatMoney(dyn.entregaTotal)} − Comissão ${formatMoney(dyn.platEntrega)}${dyn.asaasEntregador > 0 ? ` − Asaas ${formatMoney(dyn.asaasEntregador)}` : ''}
                  </div>
                </div>
                <div style="padding: 8px; background: #fff; border-radius: 6px; border: 1px solid #e9d5ff;">
                  <span style="font-size: 8.5px; color: #7e22ce; text-transform: uppercase; font-weight: bold;">Receita Líquida App</span><br/>
                  <strong style="font-size: 13px; color: #6b21a8;">${formatMoney(dyn.platLiquida || 0)}</strong>
                  <div style="font-size: 8px; color: #555; margin-top: 4px; line-height: 1.35;">
                    Comissão bruta ${formatMoney(appGross)} (venda ${formatMoney(dyn.platVenda)} + frete ${formatMoney(dyn.platEntrega)})${dyn.asaasPlataforma > 0 ? ` − Asaas ${formatMoney(dyn.asaasPlataforma)}` : ''}
                  </div>
                </div>
                <div style="padding: 8px; background: #fff; border-radius: 6px; border: 1px solid #fecaca;">
                  <span style="font-size: 8.5px; color: #b91c1c; text-transform: uppercase; font-weight: bold;">Tarifa Pix Asaas</span><br/>
                  <strong style="font-size: 13px; color: #dc2626;">${formatMoney(dyn.asaasTotal || 0)}</strong>
                  <div style="font-size: 8px; color: #555; margin-top: 4px; line-height: 1.35;">
                    ${dyn.asaasTotal > 0
                      ? (dyn.asaasVendedor > 0 || dyn.asaasEntregador > 0
                          ? `Rateio: ${sellerName} ${formatMoney(dyn.asaasVendedor)} • Entreg. ${formatMoney(dyn.asaasEntregador)} • App ${formatMoney(dyn.asaasPlataforma)}`
                          : `Paga integralmente pela plataforma (${formatMoney(dyn.asaasPlataforma)})`)
                      : 'Sem tarifa Asaas registrada'}
                  </div>
                </div>
              </div>

              <!-- Conferência do Fechamento -->
              <div style="margin-top: 8px; padding-top: 6px; border-top: 1px dashed #d8b4fe; font-size: 8.5px; color: #4b5563; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px;">
                <span>
                  <strong>Conferência:</strong>
                  ${order.type !== 'COLETA' ? `${formatMoney(sellerNet)} (${sellerName}) + ` : ''}${formatMoney(dyn.repasseMoto)} (Entregador) + ${formatMoney(dyn.platLiquida)} (Líq. App) + ${formatMoney(dyn.asaasTotal)} (Asaas) = <strong>${formatMoney(splitSum)}</strong>
                </span>
                <span style="color: #6b7280;">
                  ${dyn.fromSnapshot ? 'Valores oficiais gravados no pagamento.' : 'Estimativa pelas taxas atuais (pedido sem snapshot).'}
                </span>
              </div>
            </div>
          `;
        })()}

        ${order.items && order.items.length > 0 ? `
          <div style="border: 1px solid #ddd; padding: 12px; border-radius: 8px; margin-bottom: 20px;">
            <strong style="color: #333; font-size: 11px;">📦 ITENS DO PEDIDO (${order.items.length})</strong>
            <table style="width: 100%; margin-top: 8px; border-collapse: collapse; font-size: 10px;">
              <thead>
                <tr style="border-bottom: 1px solid #ccc; background: #f9fafb;">
                  <th style="padding: 4px; text-align: left;">Item</th>
                  <th style="padding: 4px; text-align: center;">Qtd</th>
                  <th style="padding: 4px; text-align: right;">Unitário</th>
                  <th style="padding: 4px; text-align: right;">Total</th>
                </tr>
              </thead>
              <tbody>
                ${order.items.map((it: any) => `
                  <tr style="border-bottom: 1px solid #eee;">
                    <td style="padding: 4px;">${it.name || it.titulo || 'Item'}</td>
                    <td style="padding: 4px; text-align: center;">${it.quantity || 1}</td>
                    <td style="padding: 4px; text-align: right;">${formatMoney(it.price || it.preco || 0)}</td>
                    <td style="padding: 4px; text-align: right; font-weight: bold;">${formatMoney((it.price || it.preco || 0) * (it.quantity || 1))}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}

        <div style="border-top: 1px solid #ccc; padding-top: 8px; font-size: 8.5px; color: #777; display: flex; justify-content: space-between;">
          <span>Ficha Emitida em: ${new Date().toLocaleString('pt-BR')}</span>
          <span>AçaíFood — Auditoria e Conformidade Fiscal/Operacional</span>
        </div>
      </div>
    `;

    triggerA4Print(html);
  };

  const handleSaveRates = async () => {
    if (isSavingRates) return;
    setIsSavingRates(true);
    try {
      const ratesToSave = { ...localRates };
      if (ratesToSave.courier_payment_mode === 'MIN_KM') {
        if (ratesToSave.courier_min_fee === undefined || ratesToSave.courier_min_fee === null) ratesToSave.courier_min_fee = 6;
        if (ratesToSave.courier_min_km === undefined || ratesToSave.courier_min_km === null) ratesToSave.courier_min_km = 3;
        if (ratesToSave.courier_extra_km_fee === undefined || ratesToSave.courier_extra_km_fee === null) ratesToSave.courier_extra_km_fee = 1.5;
      }
      if (ratesToSave.transporter_payment_mode === 'MIN_KM') {
        if (ratesToSave.transporter_min_fee === undefined || ratesToSave.transporter_min_fee === null) ratesToSave.transporter_min_fee = 150;
        if (ratesToSave.transporter_min_km === undefined || ratesToSave.transporter_min_km === null) ratesToSave.transporter_min_km = 3;
        if (ratesToSave.transporter_extra_km_fee === undefined || ratesToSave.transporter_extra_km_fee === null) ratesToSave.transporter_extra_km_fee = 4;
      }
      if (ratesToSave.ecopoint_payment_mode === 'MIN_KM') {
        if (ratesToSave.ecopoint_min_fee === undefined || ratesToSave.ecopoint_min_fee === null) ratesToSave.ecopoint_min_fee = 50;
        if (ratesToSave.ecopoint_min_km === undefined || ratesToSave.ecopoint_min_km === null) ratesToSave.ecopoint_min_km = 3;
        if (ratesToSave.ecopoint_extra_km_fee === undefined || ratesToSave.ecopoint_extra_km_fee === null) ratesToSave.ecopoint_extra_km_fee = 8;
      }

      if (selectedCityForRates) {
        if (typeof store.saveCityRates === 'function') {
          await store.saveCityRates(selectedCityForRates.id, ratesToSave);
        }
        setRatesModalOpen(false);
        showToast(`✅ Taxas de ${selectedCityForRates.name} salvas com sucesso!`);
      } else {
        if (typeof store.saveRates === 'function') {
          await store.saveRates(ratesToSave);
        }
        setRatesModalOpen(false);
        showToast("✅ Taxas Globais salvas com sucesso!");
      }
    } catch (_e) {
      console.error("Erro ao salvar taxas:", _e);
      showToast("❌ Erro ao salvar taxas.");
    } finally {
      setIsSavingRates(false);
    }
  };

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      if (typeof store.fetchAllUsers === 'function') await store.fetchAllUsers(true);
      if (typeof store.fetchLojas === 'function') await store.fetchLojas(true);
      if (typeof store.fetchOrders === 'function') {
        const uid = store.currentUser?.id || 'admin';
        await store.fetchOrders(uid, true);
      }
      if (typeof store.fetchCities === 'function') await store.fetchCities();
      if (typeof store.fetchRates === 'function') await store.fetchRates(true);
      if (store.rates) setLocalRates(store.rates);
      await fetchAdminBalances();
      setServerStatsTick(t => t + 1);
      showToast("🔄 Painel atualizado com sucesso!");
    } catch (_e) {
      console.error("Erro ao atualizar painel:", _e);
      showToast("❌ Erro ao atualizar painel.");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleClearData = () => {
    setPwdInputText('');
    setPwdModalMode('verify');
    setPwdModalOpen(true);
  };

  const handleConfirmPasswordModal = async () => {
    if (!pwdInputText) {
      alert("Por favor, digite a senha de segurança da limpeza.");
      return;
    }
    // R44: a senha é conferida no SERVIDOR (variável ADMIN_CLEAR_DATA_PASSWORD). Sem senhas fixas no app.
    const entered = pwdInputText;
    setPwdModalOpen(false);
    setPwdInputText('');

    if (confirm("🚨 ATENÇÃO: Tem certeza que deseja apagar DEFINITIVAMENTE todos os pedidos, mensagens, balanços e registros do banco de dados para recomeçar o sistema do zero?")) {
      try {
        if (typeof store.clearData === 'function') {
          await store.clearData(entered);
        }
        setAdminBalances({
          historical: { total_orders: 0, total_volume: 0, app_revenue: 0, fornecedores_bruto: 0, fornecedores_liquido: 0, batedeiras_bruto: 0, batedeiras_liquido: 0, motoristas_bruto: 0, motoristas_liquido: 0, caminhoes_bruto: 0, caminhoes_liquido: 0 },
          monthly: { total_orders: 0, total_volume: 0, app_revenue: 0, fornecedores_bruto: 0, fornecedores_liquido: 0, batedeiras_bruto: 0, batedeiras_liquido: 0, motoristas_bruto: 0, motoristas_liquido: 0, caminhoes_bruto: 0, caminhoes_liquido: 0 },
          daily: { total_orders: 0, total_volume: 0, app_revenue: 0, fornecedores_bruto: 0, fornecedores_liquido: 0, batedeiras_bruto: 0, batedeiras_liquido: 0, motoristas_bruto: 0, motoristas_liquido: 0, caminhoes_bruto: 0, caminhoes_liquido: 0 }
        });
        showToast("✅ Sistema 100% resetado: Todos os pedidos e acumuladores foram zerados!");
        if (store.currentUser?.id && typeof store.fetchOrders === 'function') {
          await store.fetchOrders(store.currentUser.id, true);
        }
        fetchAdminBalances();
      } catch (err: any) {
        alert("❌ Erro ao resetar o sistema: " + (err.message || 'Falha de comunicação com o servidor'));
      }
    }
  };

  // Retornos condicionais ocorrem ESTRITAMENTE após TODOS os Hooks (useState, useEffect, useMemo) declarados
  if (!mounted) {
    return <div className="min-h-screen flex items-center justify-center p-6"><p>Carregando...</p></div>;
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-2xl font-bold mb-4">Acesso Restrito</h1>
        <p className="text-zinc-500 mb-6">Você precisa estar logado como Administrador para acessar esta página.</p>
        <button onClick={() => router.push('/login')} className="bg-purple-600 text-white px-6 py-3 rounded-xl font-bold">Ir para Login</button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-zinc-950 pb-24">
      <AdminManualModal isOpen={adminManualOpen} onClose={() => setAdminManualOpen(false)} />
      <ShareLandingModal isOpen={shareLandingModalOpen} onClose={() => setShareLandingModalOpen(false)} />
      {toastMsg && (
        <div className="fixed top-5 right-5 z-[300] bg-zinc-900 text-white border border-zinc-700 px-4 py-3 rounded-xl shadow-xl font-bold flex items-center gap-3 animate-in fade-in slide-in-from-top-3 duration-200">
          <span className="text-sm">{toastMsg}</span>
          <button onClick={() => setToastMsg(null)} className="text-zinc-400 hover:text-white font-bold text-lg leading-none">&times;</button>
        </div>
      )}
      <header className="bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800 sticky top-0 z-40 shadow-md">
        {/* Linha Superior do Admin: Título, Asaas e Ações Globais */}
        <div className="p-3 sm:p-4 border-b border-zinc-100 dark:border-zinc-800/80">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 max-w-7xl mx-auto w-full">
            <div className="flex items-center gap-3">
              <Settings className="text-purple-600 shrink-0" />
              <div>
                <h1 className="text-xl font-bold text-zinc-900 dark:text-white">Admin: AçaíFood</h1>
                <AsaasPartnerBadge variant="inline" />
              </div>
            </div>
            {/* Ações Desktop (Inalteradas, visíveis a partir de telas médias) */}
            <div className="hidden md:flex flex-wrap gap-2 items-center justify-end">
                <button onClick={() => setAdminManualOpen(true)} className="text-xs bg-amber-100 hover:bg-amber-200 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 shadow-sm transition-all cursor-pointer">
                  <BookOpen size={13} /> Manual
                </button>
                <button disabled={isRefreshing} onClick={handleRefresh} className="text-xs bg-indigo-100 hover:bg-indigo-200 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300 px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 shadow-sm transition-all disabled:opacity-50 cursor-pointer">
                  {isRefreshing ? '🔄 Atualizando...' : '🔄 Atualizar'}
                </button>
                <button 
                  onClick={() => setShareLandingModalOpen(true)}
                  className="text-xs bg-pink-100 hover:bg-pink-200 text-pink-800 dark:bg-pink-900/40 dark:text-pink-300 px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 shadow-sm transition-all border border-pink-200 dark:border-pink-800 cursor-pointer"
                  title="Compartilhar apresentação e vendas do AçaíFood"
                >
                  <Share2 size={13} /> <span>Divulgar App</span>
                </button>
                <ThemeToggle />
                <button onClick={() => setPasswordModalOpen(true)} className="bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 px-3 py-1.5 rounded-xl font-bold flex items-center gap-2 transition text-xs cursor-pointer">
                    🔑 Senha
                </button>
                <button onClick={toggleLegacy} title="Mostrar ou esconder as funções do modelo de pagamento antigo" className="bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 px-3 py-1.5 rounded-lg font-bold text-xs transition flex items-center gap-1 border border-zinc-200 dark:border-zinc-700">
                🗂️ {showLegacy ? 'Ocultar funções antigas' : 'Funções antigas'}
              </button>
              <button onClick={handleClearData} className="bg-red-100 hover:bg-red-200 text-red-700 px-3 py-1.5 rounded-xl font-bold flex items-center gap-2 transition text-xs cursor-pointer">
                    <Trash2 size={14} /> Limpar
                </button>
                <button onClick={() => { if(typeof store.logout === 'function') store.logout(); router.push('/login'); }} className="text-sm font-bold text-red-600 hover:text-red-800 ml-1 underline cursor-pointer">Sair</button>
            </div>

            {/* Botão Menu Mobile (Exclusivo celular) */}
            <div className="flex md:hidden items-center gap-2">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-800 dark:text-zinc-200 active:scale-90 transition cursor-pointer"
                aria-label="Abrir Menu Admin"
              >
                <Menu size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* R50: navegação em 7 grupos com subabas (antes eram 13 abas soltas) */}
        {(() => {
          const activeAdsCount = adsList.filter(a => a.isActive !== false && (a as any).active !== false).length;
          const pendingRefundFeeCount = (orders || []).filter(
            (o: any) =>
              String(o?.asaasRefundStatus || '').toUpperCase() === 'AWAITING_FEE_AUTHORIZATION' &&
              !['cancelado', 'entregue', 'arquivado'].includes(String(o?.status || ''))
          ).length;
          type NavTab = typeof activeTab;
          const groups: Array<{ id: string; label: string; badge?: number; badgeClass?: string; onEnter?: () => void; tabs: Array<[NavTab, string]> }> = [
            { id: 'inicio', label: '📊 Visão Geral', tabs: [['dashboard', '📊 Resumo'], ['estrutura', '🧭 Estrutura AçaíFood'], ['mapa', '🗺️ Mapa ao vivo']] },
            {
              id: 'pedidos', label: '🛒 Pedidos',
              badge: pendingRefundFeeCount, badgeClass: 'bg-indigo-600 text-white',
              tabs: [['pedidos', '🛒 Histórico de pedidos'], ['ocorrencias', '📋 Ocorrências']]
            },
            { id: 'parceiros', label: '👥 Parceiros', tabs: [['funil_parceiros', '🚦 Funil de Cadastro & WhatsApp'], ['usuarios', '👥 Usuários'], ['afiliados', '🤝 Parceiros Afiliados'], ['socios', '💎 Sócios Investidores'], ['ativacoes', `🛡️ Ativações (${subsidizedPartnersCount}/${activationConfig.freeQuota})`], ['subcontas', '🏦 Subcontas Asaas e contas vinculadas']] },
            {
              id: 'financeiro', label: '💰 Financeiro',
              badge: partnersWithPendingPayouts.length, badgeClass: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300',
              tabs: [
                ['saques', '💳 Saques'],
                ['fiscal', '🧾 Notas do mês'],
                ['repasses', '💸 Repasses dos pedidos'],
                ['conta', '🏦 Conta da plataforma'],
                ...(showLegacy ? [['conciliacao', '⚖️ Conciliação Pix (antigo)'] as [NavTab, string]] : []),
              ],
            },
            { id: 'suporte', label: '🎧 Suporte', tabs: [['suporte', '🎧 Atendimento']] },
            { id: 'anuncios', label: '📢 Anúncios', badge: activeAdsCount, badgeClass: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300', onEnter: () => { fetchAds(); }, tabs: [['anuncios', '📢 Comerciais & anúncios']] },
            { id: 'config', label: '⚙️ Configurações', tabs: [['pagamentos', '💳 Pagamentos'], ['cidades', '🌍 Cidades e taxas'], ['simulador', '📊 Simulador'], ['auditoria', '🧾 Auditoria']] },
          ];
          const currentGroup = groups.find(g => g.tabs.some(t => t[0] === activeTab)) || groups[0];
          return (
            <>
              <div className="max-w-7xl mx-auto w-full px-2 sm:px-4 flex overflow-x-auto no-scrollbar gap-1">
                {groups.map(g => (
                  <button
                    key={g.id}
                    onClick={() => { if (g.id !== currentGroup.id) { setActiveTab(g.tabs[0][0]); if (g.onEnter) g.onEnter(); } }}
                    className={`py-3 px-3.5 font-bold text-xs sm:text-sm border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${g.id === currentGroup.id ? 'border-purple-600 text-purple-600' : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'}`}
                  >
                    <span>{g.label}</span>
                    {!!g.badge && g.badge > 0 && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-black ${g.badgeClass || ''}`}>{g.badge}</span>
                    )}
                  </button>
                ))}
              </div>
              {currentGroup.tabs.length > 1 && (
                <div className="max-w-7xl mx-auto w-full px-2 sm:px-4 pb-2 pt-1 flex overflow-x-auto no-scrollbar gap-1.5">
                  {currentGroup.tabs.map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setActiveTab(key)}
                      className={`px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-bold border transition whitespace-nowrap shrink-0 cursor-pointer ${activeTab === key ? 'bg-purple-600 text-white border-purple-600' : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-purple-400'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </>
          );
        })()}
      </header>

      {/* MOBILE DRAWER EXCLUSIVO MOBILE ADMIN */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden animate-in fade-in duration-200">
          <div 
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)} 
          />

          <div className="fixed inset-y-0 right-0 max-w-[300px] w-full bg-white dark:bg-zinc-900 shadow-2xl p-5 flex flex-col justify-between overflow-y-auto z-10 animate-in slide-in-from-right duration-200 border-l border-zinc-200 dark:border-zinc-800">
            <div className="space-y-4">
              <div className="flex justify-between items-center pb-3 border-b border-zinc-200 dark:border-zinc-800">
                <div className="flex items-center gap-2">
                  <Settings className="text-purple-600" size={20} />
                  <span className="font-black text-base text-zinc-900 dark:text-white">Admin AçaíFood</span>
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-2">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleRefresh();
                  }}
                  disabled={isRefreshing}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  <span className="flex items-center gap-2">🔄 Atualizar Painel</span>
                  <ChevronRight size={14} className="opacity-50" />
                </button>

                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAdminManualOpen(true);
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">📖 Manual Admin</span>
                  <ChevronRight size={14} className="opacity-50" />
                </button>

                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShareLandingModalOpen(true);
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">📢 Divulgar App</span>
                  <ChevronRight size={14} className="opacity-50" />
                </button>

                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setPasswordModalOpen(true);
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">🔑 Alterar Senha</span>
                  <ChevronRight size={14} className="opacity-50" />
                </button>

                <div className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 text-xs font-bold">
                  <span>🌓 Aparência</span>
                  <ThemeToggle />
                </div>

                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    toggleLegacy();
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-bold transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">🗂️ {showLegacy ? 'Ocultar funções antigas' : 'Mostrar funções antigas'}</span>
                </button>

                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleClearData();
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 text-xs font-bold transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">🗑️ Limpar Dados</span>
                  <ChevronRight size={14} className="opacity-50" />
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (typeof store.logout === 'function') store.logout();
                  router.push('/login');
                }}
                className="w-full py-2.5 bg-red-600 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer"
              >
                Sair do Admin
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
        <RootBalanceBanner onOpen={() => setActiveTab('conta')} />
        {/* R69: pedidos pagos sem aceite e corridas sem motoboy + avisos push do admin */}
        <AdminStuckOrdersAlert />
        {/* R85: alerta e contador de estornos aguardando autorização manual da tarifa REFUNDFEE_ no Asaas */}
        <AdminPendingRefundFeeAlert
          pendingCountHint={(orders || []).filter(
            (o: any) =>
              String(o?.asaasRefundStatus || '').toUpperCase() === 'AWAITING_FEE_AUTHORIZATION' &&
              !['cancelado', 'entregue', 'arquivado'].includes(String(o?.status || ''))
          ).length}
          onFilterOrders={() => {
            setActiveTab('pedidos');
            setOrderStatusFilter('aguardando_tarifa_estorno');
          }}
          onInspectOrder={(orderId) => {
            const found = (orders || []).find((o: any) => o.id === orderId);
            setActiveTab('pedidos');
            if (found) setSelectedAuditOrder(found);
          }}
        />
        
        {activeTab === 'dashboard' && (
          <div className="space-y-6 animate-in fade-in zoom-in-95 duration-300 font-medium">
            <AdminSystemControlCard />
            {/* Seletor de Períodos e Botão Zerar */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
              <div className="flex flex-col">
                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">🗓️ Balanço do Período</span>
                <div className="flex gap-1.5 bg-zinc-100 dark:bg-zinc-800/60 p-1 rounded-lg mt-1">
                  <button onClick={() => setSelectedPeriod('historical')} className={`py-1.5 px-3 rounded-md text-xs font-bold transition-all ${selectedPeriod === 'historical' ? 'bg-white dark:bg-zinc-900 text-purple-600 shadow-sm' : 'text-zinc-500 hover:text-zinc-700'}`}>Geral Acumulado</button>
                  <button onClick={() => setSelectedPeriod('monthly')} className={`py-1.5 px-3 rounded-md text-xs font-bold transition-all ${selectedPeriod === 'monthly' ? 'bg-white dark:bg-zinc-900 text-purple-600 shadow-sm' : 'text-zinc-500 hover:text-zinc-700'}`}>Mensal Parcial</button>
                  <button onClick={() => setSelectedPeriod('daily')} className={`py-1.5 px-3 rounded-md text-xs font-bold transition-all ${selectedPeriod === 'daily' ? 'bg-white dark:bg-zinc-900 text-purple-600 shadow-sm' : 'text-zinc-500 hover:text-zinc-700'}`}>Diário Parcial</button>
                </div>
              </div>
              {showLegacy && (
              <button 
                onClick={() => handleResetBalance(selectedPeriod)}
                className="bg-red-50 hover:bg-red-100 dark:bg-red-950/20 text-red-600 border border-red-200 dark:border-red-900/50 hover:border-red-300 font-bold px-4 py-2 rounded-xl text-xs transition flex items-center gap-1.5 shadow-sm mt-2 sm:mt-0 active:scale-95"
              >
                🗑️ Zerar {selectedPeriod === 'historical' ? 'Acumulado Histórico' : selectedPeriod === 'monthly' ? 'Balanço Mensal' : 'Balanço Diário'}
              </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl shadow-sm border border-zinc-100 dark:border-zinc-800">
                <p className="text-zinc-500 dark:text-zinc-400 text-[11px] uppercase font-bold">Total de Pedidos</p>
                <p className="text-xl font-bold text-zinc-900 dark:text-white">{totais.pedidos}</p>
            </div>
            <div className="bg-green-50 dark:bg-green-900/10 p-4 rounded-xl shadow-sm border border-green-200 dark:border-green-900/50">
                <p className="text-green-700 dark:text-green-500 text-[11px] uppercase font-bold">Aceitos</p>
                <p className="text-xl font-bold text-green-700 dark:text-green-400">{totais.aceitos}</p>
            </div>
            <div className="bg-red-50 dark:bg-red-900/10 p-4 rounded-xl shadow-sm border border-red-200 dark:border-red-900/50">
                <p className="text-red-700 dark:text-red-500 text-[11px] uppercase font-bold">Cancelados</p>
                <p className="text-xl font-bold text-red-700 dark:text-red-400">{totais.cancelados}</p>
            </div>
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl shadow-sm border border-zinc-100 dark:border-zinc-800">
                <p className="text-zinc-500 dark:text-zinc-400 text-[11px] uppercase font-bold">Em Logística</p>
                <p className="text-xl font-bold text-purple-600 dark:text-purple-400">{totais.emRota}</p>
            </div>
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl shadow-sm border border-zinc-100 dark:border-zinc-800">
                <p className="text-zinc-500 dark:text-zinc-400 text-[11px] uppercase font-bold">Concluídos</p>
                <p className="text-xl font-bold text-zinc-800 dark:text-zinc-200">{totais.concluidos}</p>
            </div>
        </div>

        {/* R50: receita da plataforma com as taxas de vendas e de transporte separadas */}
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl shadow-sm border border-purple-200 dark:border-purple-900/50 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1">
                <h3 className="font-bold text-sm text-zinc-800 dark:text-zinc-100">💜 Receita da AçaíFood (taxas cobradas)</h3>
                <p className="text-[10px] text-zinc-500">Bruta = taxas de vendas + taxas de transporte (valor das notas) · Líquida = bruta − tarifa Asaas da plataforma</p>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-200 dark:border-indigo-900/50">
                    <p className="text-indigo-700 dark:text-indigo-400 text-[10px] uppercase font-bold"><StoreIcon size={12} /> Taxas de vendas</p>
                    <p className="text-lg font-bold text-indigo-900 dark:text-indigo-100">{formatMoney(totais.taxasVendas)}</p>
                    <p className="text-[9px] text-zinc-500">Comissão sobre os produtos</p>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-900/50">
                    <p className="text-amber-700 dark:text-amber-400 text-[10px] uppercase font-bold">🛵 Taxas de transporte</p>
                    <p className="text-lg font-bold text-amber-900 dark:text-amber-100">{formatMoney(totais.taxasTransporte)}</p>
                    <p className="text-[9px] text-zinc-500">Comissão sobre os fretes</p>
                </div>
                <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-900/10 border border-purple-300 dark:border-purple-800">
                    <p className="text-purple-700 dark:text-purple-400 text-[10px] uppercase font-bold">Receita bruta</p>
                    <p className="text-lg font-black text-purple-900 dark:text-purple-200">{formatMoney(totais.receitaBruta)}</p>
                    <p className="text-[9px] text-zinc-500">Valor das notas / base do DAS</p>
                </div>
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-900/50">
                    <p className="text-red-700 dark:text-red-400 text-[10px] uppercase font-bold">Tarifa Asaas</p>
                    <p className="text-lg font-bold text-red-700 dark:text-red-300">− {formatMoney(totais.tarifaPlataforma)}</p>
                    <p className="text-[9px] text-zinc-500">Parte paga pela plataforma</p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-900/50">
                    <p className="text-emerald-700 dark:text-emerald-400 text-[10px] uppercase font-bold">Receita líquida</p>
                    <p className="text-lg font-black text-emerald-800 dark:text-emerald-300">{formatMoney(totais.receitaVendas)}</p>
                    <p className="text-[9px] text-zinc-500">O que fica na conta</p>
                </div>
            </div>
        </div>

        <div className="bg-gradient-to-r from-indigo-900 to-purple-800 text-white p-6 rounded-xl shadow-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
                <h3 className="text-lg font-bold flex items-center gap-2">🌍 Movimentação Total da Cadeia do Açaí</h3>
                <p className="text-purple-200 text-xs mt-1">Volume Financeiro Total (Produto + Frete transacionados com sucesso)</p>
            </div>
            <div className="text-left sm:text-right">
                <p className="text-4xl font-extrabold text-green-400">{formatMoney(currentVolumeTotal)}</p>
            </div>
        </div>

        <h3 className="font-bold text-lg text-zinc-700 dark:text-zinc-200 mt-6 border-b border-zinc-200 dark:border-zinc-800 pb-2">💰 Faturamento dos Parceiros (Bruto x Líquido)</h3>
        
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Fornecedores */}
            <div className="bg-emerald-50 dark:bg-emerald-900/10 p-5 rounded-xl shadow-sm border border-emerald-200 dark:border-emerald-900 flex flex-col justify-center">
                <p className="text-emerald-800 dark:text-emerald-400 text-sm font-bold flex items-center justify-center gap-1 mb-3"><span>👨🌾</span> Fornecedores</p>
                <div className="flex justify-between items-center w-full">
                    <div><p className="text-[10px] text-emerald-600 dark:text-emerald-500 uppercase font-bold">Bruto</p><p className="text-lg font-bold text-emerald-900 dark:text-emerald-100">{formatMoney(currentFornBruto)}</p></div>
                    <div className="text-right"><p className="text-[10px] text-green-600 dark:text-green-500 uppercase font-bold">Líquido</p><p className="text-lg font-bold text-green-700 dark:text-green-400">{formatMoney(currentFornLiq)}</p></div>
                </div>
            </div>
            
            {/* Batedeiras */}
            <div className="bg-indigo-50 dark:bg-indigo-900/10 p-5 rounded-xl shadow-sm border border-indigo-200 dark:border-indigo-900 flex flex-col justify-center">
                <p className="text-indigo-800 dark:text-indigo-400 text-sm font-bold flex items-center justify-center gap-1 mb-3"><span>🏪</span> Batedeiras/Lojas</p>
                <div className="flex justify-between items-center w-full">
                    <div><p className="text-[10px] text-indigo-500 uppercase font-bold">Bruto</p><p className="text-lg font-bold text-indigo-900 dark:text-indigo-100">{formatMoney(currentBatBruto)}</p></div>
                    <div className="text-right"><p className="text-[10px] text-green-600 dark:text-green-500 uppercase font-bold">Líquido</p><p className="text-lg font-bold text-green-700 dark:text-green-400">{formatMoney(currentBatLiq)}</p></div>
                </div>
            </div>
            
            {/* Motoboys */}
            <div className="bg-amber-50 dark:bg-amber-900/10 p-5 rounded-xl shadow-sm border border-amber-200 dark:border-amber-900 flex flex-col justify-center">
                <p className="text-amber-800 dark:text-amber-400 text-sm font-bold flex items-center justify-center gap-1 mb-3"><span>🛵</span> Motociclistas</p>
                <div className="flex justify-between items-center w-full">
                    <div><p className="text-[10px] text-amber-600 dark:text-amber-500 uppercase font-bold">Frete Bruto</p><p className="text-lg font-bold text-amber-900 dark:text-amber-100">{formatMoney(currentMotBruto)}</p></div>
                    <div className="text-right"><p className="text-[10px] text-green-600 dark:text-green-500 uppercase font-bold">Líquido</p><p className="text-lg font-bold text-green-700 dark:text-green-400">{formatMoney(currentMotLiq)}</p></div>
                </div>
            </div>
            
            {/* Caminhões */}
            <div className="bg-blue-50 dark:bg-blue-900/10 p-5 rounded-xl shadow-sm border border-blue-200 dark:border-blue-900 flex flex-col justify-center">
                <p className="text-blue-800 dark:text-blue-400 text-sm font-bold flex items-center justify-center gap-1 mb-3"><span>🚚</span> Caminhões</p>
                <div className="flex justify-between items-center w-full">
                    <div><p className="text-[10px] text-blue-500 uppercase font-bold">Frete Bruto</p><p className="text-lg font-bold text-blue-900 dark:text-blue-100">{formatMoney(currentCamBruto)}</p></div>
                    <div className="text-right"><p className="text-[10px] text-green-600 dark:text-green-500 uppercase font-bold">Líquido</p><p className="text-lg font-bold text-green-700 dark:text-green-400">{formatMoney(currentCamLiq)}</p></div>
                </div>
            </div>
          </div>

          {/* Contador de Usuários por Personagem no Dashboard */}
          <div className="mt-6">
            <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 pb-2 mb-3">
              <h3 className="font-bold text-lg text-zinc-700 dark:text-zinc-200 flex items-center gap-2">
                <span>👥 Cadastros da Plataforma</span>
                <span className="text-xs bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 font-bold px-2 py-0.5 rounded-full">
                  {userCounts.total} Cadastrados
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('usuarios')}
                className="text-xs font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                Gerenciar Usuários →
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm text-center">
                <p className="text-[10px] text-zinc-500 uppercase font-bold">Total Geral</p>
                <p className="text-xl font-black text-purple-600 dark:text-purple-400 mt-1">{userCounts.total}</p>
                <p className="text-[9px] text-zinc-400 mt-0.5">Contas Registradas</p>
              </div>
              <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm text-center">
                <p className="text-[10px] text-zinc-500 uppercase font-bold">👤 Clientes</p>
                <p className="text-xl font-black text-blue-600 dark:text-blue-400 mt-1">{userCounts.clientes}</p>
                <p className="text-[9px] text-zinc-400 mt-0.5">Consumidores B2C</p>
              </div>
              <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm text-center">
                <p className="text-[10px] text-zinc-500 uppercase font-bold"><StoreIcon size={12} /> Batedeiras/Lojas</p>
                <p className="text-xl font-black text-purple-700 dark:text-purple-300 mt-1">{userCounts.lojas}</p>
                <p className="text-[9px] text-zinc-400 mt-0.5">Lojas Açaí</p>
              </div>
              <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm text-center">
                <p className="text-[10px] text-zinc-500 uppercase font-bold">🏭 Fornecedores</p>
                <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{userCounts.fornecedores}</p>
                <p className="text-[9px] text-zinc-400 mt-0.5">Produtores B2B</p>
              </div>
              <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm text-center">
                <p className="text-[10px] text-zinc-500 uppercase font-bold">🏍️ Motoboys</p>
                <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1">{userCounts.motoboys}</p>
                <p className="text-[9px] text-zinc-400 mt-0.5">Entregadores Moto</p>
              </div>
              <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm text-center">
                <p className="text-[10px] text-zinc-500 uppercase font-bold">🚛 Caminhões</p>
                <p className="text-xl font-black text-indigo-600 dark:text-indigo-400 mt-1">{userCounts.caminhoneiros}</p>
                <p className="text-[9px] text-zinc-400 mt-0.5">Frete & Caçamba</p>
              </div>
              <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm text-center">
                <p className="text-[10px] text-zinc-500 uppercase font-bold">🛡️ Admins</p>
                <p className="text-xl font-black text-red-600 dark:text-red-400 mt-1">{userCounts.admins}</p>
                <p className="text-[9px] text-zinc-400 mt-0.5">Gestores do App</p>
              </div>
            </div>
          </div>
          </div>
        )}

        {activeTab === 'estrutura' && (
          <AdminArchitectureTab />
        )}

        {activeTab === 'simulador' && (
          <AdminSimulatorTab />
        )}

        {activeTab === 'mapa' && (
          <AdminLiveMapSection />
        )}

        {activeTab === 'fiscal' && (
          <AdminFiscalCloseSection />
        )}

        {activeTab === 'pedidos' && (
          <div className="space-y-6 animate-in fade-in zoom-in-95 duration-300">
            {/* Cabeçalho do Relatório de Auditoria */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
              <div>
                <div className="flex items-center gap-2">
                  <span className="p-2 bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 rounded-xl">
                    <FileText size={20} />
                  </span>
                  <div>
                    <h3 className="font-bold text-lg text-zinc-900 dark:text-white">
                      Relatório de Histórico e Auditoria Completa de Pedidos
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Rastreabilidade ponta a ponta: quem pediu, de onde saiu, quem entregou, rota, horários de cada etapa e PINs.
                    </p>
                  </div>
                </div>
              </div>

              {/* Botões de Ação Executiva: Exportar CSV e Imprimir */}
              <div className="flex flex-wrap gap-2 w-full lg:w-auto">
                <button
                  onClick={handleExportOrdersCSV}
                  className="flex-1 sm:flex-none bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition active:scale-95"
                >
                  <Download size={14} /> Exportar Planilha (CSV)
                </button>
                <button
                  onClick={handlePrintOrdersReport}
                  className="flex-1 sm:flex-none bg-zinc-800 hover:bg-black text-white dark:bg-zinc-700 dark:hover:bg-zinc-600 px-4 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition active:scale-95"
                >
                  <Printer size={14} /> Imprimir Relatório (PDF A4)
                </button>
              </div>
            </div>

            {/* Barra de Filtros e Busca */}
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Campo de Busca Livre */}
                <div className="relative sm:col-span-2 lg:col-span-1">
                  <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    value={orderSearchQuery}
                    onChange={e => setOrderSearchQuery(e.target.value)}
                    placeholder="Buscar ID, Cliente, Loja, Motoboy, PIN..."
                    className="w-full pl-9 pr-8 py-2.5 text-xs bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 rounded-xl outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  />
                  {orderSearchQuery && (
                    <button
                      onClick={() => setOrderSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 text-xs font-bold"
                    >
                      &times;
                    </button>
                  )}
                </div>

                {/* Filtro de Período */}
                <div>
                  <select
                    value={orderPeriodFilter}
                    onChange={e => setOrderPeriodFilter(e.target.value as any)}
                    className="w-full py-2.5 px-3 text-xs bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 rounded-xl outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  >
                    <option value="all">🗓️ Todo o Período</option>
                    <option value="today">☀️ Hoje</option>
                    <option value="7days">📅 Últimos 7 Dias</option>
                    <option value="month">📆 Este Mês</option>
                  </select>
                </div>

                {/* Filtro de Tipo */}
                <div>
                  <select
                    value={orderTypeFilter}
                    onChange={e => setOrderTypeFilter(e.target.value as any)}
                    className="w-full py-2.5 px-3 text-xs bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 rounded-xl outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  >
                    <option value="all">🏷️ Todos os Tipos</option>
                    <option value="B2C">🛒 B2C (Consumidor Final)</option>
                    <option value="B2B">🚚 B2B (Fruto / Produtor)</option>
                    <option value="COLETA">🌱 Coleta (Ecoponto)</option>
                  </select>
                </div>

                {/* Filtro de Status */}
                <div>
                  <select
                    value={orderStatusFilter}
                    onChange={e => setOrderStatusFilter(e.target.value)}
                    className="w-full py-2.5 px-3 text-xs bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 rounded-xl outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  >
                    <option value="all">🚦 Todos os Status</option>
                    <option value="aguardando_pagamento">💳 Aguardando Pagamento (Não Pagos)</option>
                    <option value="pendentes">✅ Pagos • Aguardando Loja</option>
                    <option value="preparo">👨‍🍳 Em Preparo / Pronto</option>
                    <option value="em_rota">🛵 Em Transporte (Rota)</option>
                    <option value="aguardando_pin">📍 Aguardando PIN</option>
                    <option value="bloqueado_pin">🔒 PIN Bloqueado</option>
                    <option value="concluidos">✅ Concluídos (Entregues)</option>
                    <option value="cancelados">❌ Cancelados</option>
                    <option value="estornados">↩️ Estornados</option>
                    <option value="aguardando_tarifa_estorno">⏳ Estorno aguardando aprovação (Asaas)</option>
                    <option value="estorno_falhou">⚠️ Estorno não concluído</option>
                  </select>
                </div>
              </div>

              {/* Badges de filtros ativos & contador */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs text-zinc-500">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300">
                    {filteredOrdersForReport.length} pedido(s) encontrado(s)
                  </span>
                  {orderStatusFilter === 'estornados' && (
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      Total estornado: {filteredOrdersForReport.reduce((acc: number, o: any) => acc + Number(o?.refundValue || 0), 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </span>
                  )}
                  {(orderSearchQuery || orderPeriodFilter !== 'all' || orderTypeFilter !== 'all' || orderStatusFilter !== 'all') && (
                    <button
                      onClick={() => {
                        setOrderSearchQuery('');
                        setOrderPeriodFilter('all');
                        setOrderTypeFilter('all');
                        setOrderStatusFilter('all');
                      }}
                      className="text-purple-600 dark:text-purple-400 hover:underline font-bold text-[11px]"
                    >
                      Limpar Filtros
                    </button>
                  )}
                </div>
                <div className="text-[11px] text-zinc-400">
                  Valores e taxas calculados conforme regras de cada município
                </div>
              </div>
            </div>

            {/* Cards de Métricas e Totais do Relatório Filtrado */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <p className="text-[10px] text-zinc-500 uppercase font-bold">Qtd Pedidos</p>
                <p className="text-lg font-bold text-zinc-900 dark:text-white mt-0.5">{reportMetrics.totalOrders}</p>
              </div>
              <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <p className="text-[10px] text-zinc-500 uppercase font-bold">Pago pelos Clientes</p>
                <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{formatMoney(reportMetrics.totalClientPaid)}</p>
                <p className="text-[10px] text-zinc-500 mt-0.5">Bruto c/ frete: <span className="font-semibold text-purple-600 dark:text-purple-400">{formatMoney(reportMetrics.totalGrossVolume)}</span></p>
              </div>
              <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <p className="text-[10px] text-zinc-500 uppercase font-bold">Total Fretes</p>
                <p className="text-lg font-bold text-blue-600 dark:text-blue-400 mt-0.5">{formatMoney(reportMetrics.totalFreightVolume)}</p>
              </div>
              <div className="bg-purple-50 dark:bg-purple-950/30 p-3.5 rounded-xl border border-purple-200 dark:border-purple-900/50 shadow-sm">
                <p className="text-[10px] text-purple-700 dark:text-purple-400 uppercase font-bold">Receita App</p>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">Bruta <span className="font-bold text-zinc-800 dark:text-zinc-200">{formatMoney(reportMetrics.totalPlatformGross)}</span></p>
                <p className="text-lg font-bold text-purple-800 dark:text-purple-300">Líq. {formatMoney(reportMetrics.totalPlatformFee)}</p>
              </div>
              <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/50 shadow-sm">
                <p className="text-[10px] text-emerald-700 dark:text-emerald-400 uppercase font-bold">Repasse Lojas/Forn</p>
                <p className="text-lg font-bold text-emerald-800 dark:text-emerald-300 mt-0.5">{formatMoney(reportMetrics.totalSellerNet)}</p>
              </div>
              <div className="bg-amber-50 dark:bg-amber-950/30 p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/50 shadow-sm">
                <p className="text-[10px] text-amber-700 dark:text-amber-400 uppercase font-bold">Repasse Entregadores</p>
                <p className="text-lg font-bold text-amber-800 dark:text-amber-300 mt-0.5">{formatMoney(reportMetrics.totalDriverNet)}</p>
              </div>
            </div>

            {/* Tabela de Rastreabilidade e Auditoria de Pedidos */}
            <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-sm border border-zinc-200 dark:border-zinc-800 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[950px]">
                  <thead className="bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800 font-bold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="p-4">ID / Data & Rota</th>
                      <th className="p-4">Quem Pediu (Cliente)</th>
                      <th className="p-4">Origem (Loja / Produtor)</th>
                      <th className="p-4">Quem Entregou</th>
                      <th className="p-4">Valores & Repasses</th>
                      <th className="p-4">Status & PIN</th>
                      <th className="p-4 text-center">Auditoria</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
                    {filteredOrdersForReport.map((o: Order) => {
                      const dyn = getDynamicTaxes(o);
                      const uClient = o.clienteId ? users[o.clienteId] : null;
                      const uStore = o.lojaId ? users[o.lojaId] : null;
                      const uDriver = o.motoristaId ? users[o.motoristaId] : null;

                      return (
                        <tr key={o.id} className={`hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition ${o.status === 'cancelado' ? 'opacity-60 bg-red-50/20' : ''}`}>
                          {/* Coluna 1: ID, Data, Tipo e Linha do Tempo */}
                          <td className="p-4 align-top">
                            <div className="flex items-center gap-1.5 font-mono font-bold text-zinc-900 dark:text-white">
                              <span title={o.id}>#{getOrderShortCode(o.id, o.orderNumber)}</span>
                              <span className="text-[10px] font-sans font-bold px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                                {o.type || 'B2C'}
                              </span>
                            </div>
                            
                            <div className="text-[11px] text-zinc-500 mt-1 font-medium">
                              {o.createdAt ? new Date(o.createdAt).toLocaleDateString('pt-BR') : ''} às {safeTime(o.createdAt) || '--:--'}
                            </div>

                            {/* Botão de Mapa / Distância */}
                            <button
                              onClick={() => {
                                const resolved = resolveOrderMapModalData(o, store.users, store.currentUser, {
                                  isRadar: false,
                                  includeCurrentDriver: false,
                                  defaultVehicle: o.type === 'B2C' ? 'Moto' : 'Caminhão',
                                });
                                setMapModal({ open: true, ...resolved });
                              }}
                              className="inline-flex items-center gap-1 text-[10px] text-blue-600 dark:text-blue-400 font-bold hover:underline mt-1.5 bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 rounded cursor-pointer"
                            >
                              <Navigation size={10} /> {(o.distancia || 0).toFixed(1)} km (Ver Mapa)
                            </button>

                            {/* Linha do Tempo Compacta */}
                            <OrderTimelineBadges order={o} className="mt-2 flex flex-wrap gap-1 text-[9px]" />
                          </td>

                          {/* Coluna 2: Quem Pediu (Cliente) */}
                          <td className="p-4 align-top space-y-1">
                            <div className="font-bold text-zinc-900 dark:text-white flex items-center gap-1">
                              <UserIcon size={12} className="text-zinc-400" />
                              <span>{o.clienteNome || uClient?.name || 'Cliente'}</span>
                            </div>
                            
                            {(o.clienteTelefone || uClient?.telefone || (uClient as any)?.phone) && (
                              <div className="text-[11px] text-zinc-500 font-mono flex items-center gap-1">
                                <Phone size={10} className="text-emerald-600" />
                                <span>{o.clienteTelefone || uClient?.telefone || (uClient as any)?.phone}</span>
                              </div>
                            )}

                            <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                              <span className="font-medium text-zinc-700 dark:text-zinc-300">Entrega:</span> {o.deliveryAddress || uClient?.endereco || 'Endereço não informado'}
                            </div>

                            {(o.deliveryReference || uClient?.bairro) && (
                              <div className="text-[10px] text-zinc-400">
                                Ref: {o.deliveryReference || uClient?.bairro}
                              </div>
                            )}
                          </td>

                          {/* Coluna 3: Origem (Loja / Produtor) */}
                          <td className="p-4 align-top space-y-1">
                            <div className="font-bold text-zinc-900 dark:text-white">
                              🏪 {o.lojaNome || uStore?.name || 'Loja Parceira'}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {uStore?.endereco || uStore?.bairro || 'Endereço da Loja'}
                            </div>
                            <div className="text-[10px] text-purple-600 dark:text-purple-400 font-medium">
                              Praça: {uStore?.cidade || (o as any).cidadeOrigem || 'Belém'}
                            </div>
                          </td>

                          {/* Coluna 4: Quem Entregou */}
                          <td className="p-4 align-top space-y-1">
                            {o.motoristaId ? (
                              <>
                                <div className="font-bold text-zinc-900 dark:text-white flex items-center gap-1">
                                  <span>{uDriver?.veiculo === 'caminhao' ? '🚚' : '🛵'}</span>
                                  <span>{o.motoristaNome || uDriver?.name || 'Entregador'}</span>
                                </div>
                                <div className="text-[10px] text-zinc-500 uppercase font-medium">
                                  {uDriver?.veiculo || 'Moto'}
                                </div>
                                {(uDriver?.telefone || (uDriver as any)?.phone) && (
                                  <div className="text-[10px] text-zinc-500 font-mono">
                                    {uDriver?.telefone || (uDriver as any)?.phone}
                                  </div>
                                )}
                              </>
                            ) : o.status === 'aguardando_pagamento' ? (
                              <span className="text-amber-600/90 dark:text-amber-400/90 italic text-[11px]">Aguardando pagamento Pix...</span>
                            ) : (
                              <span className="text-zinc-400 italic text-[11px]">Aguardando entregador...</span>
                            )}
                          </td>

                          {/* Coluna 5: Valores & Repasses */}
                          <td className="p-4 align-top text-xs space-y-1 min-w-[195px]">
                            {(() => {
                              const paySt = getClientPaymentStatus(o);
                              const totalPaid = dyn.totalCliente ?? ((o.type === 'COLETA' ? 0 : (o.valor || 0)) + (dyn.freteCliente || 0));
                              const hasSubsidy = (dyn.freteSubsidioLoja || 0) > 0.005;
                              const sellerLabel = o.type === 'B2B' ? 'Forn.' : 'Loja';
                              return (
                                <>
                                  <div
                                    className={`flex justify-between items-center gap-2 px-2 py-1 rounded-md border mb-1.5 ${
                                      paySt.tone === 'emerald'
                                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300'
                                        : paySt.tone === 'amber'
                                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300'
                                          : 'bg-zinc-100 dark:bg-zinc-800/70 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                                    }`}
                                    title={
                                      o.type === 'COLETA'
                                        ? `Total da coleta: ${formatMoney(totalPaid)}`
                                        : `Produtos (${formatMoney(o.valor)}) + Frete pago pelo cliente (${formatMoney(dyn.freteCliente)})${hasSubsidy ? ` • Subsídio ${sellerLabel}: ${formatMoney(dyn.freteSubsidioLoja)}` : ''}`
                                    }
                                  >
                                    <span className="text-[10px] font-bold uppercase tracking-tight">{paySt.shortLabel}:</span>
                                    <span className="font-extrabold text-xs whitespace-nowrap">{formatMoney(totalPaid)}</span>
                                  </div>
                                  {o.type !== 'COLETA' && (
                                    <div className="flex justify-between gap-2">
                                      <span className="text-zinc-500">Produtos:</span>
                                      <span className="font-bold text-zinc-900 dark:text-white whitespace-nowrap">{formatMoney(o.valor)}</span>
                                    </div>
                                  )}
                                  <div className="flex justify-between gap-2">
                                    <span className="text-zinc-500">{hasSubsidy ? 'Frete Total:' : 'Frete (Cliente):'}</span>
                                    <span className="font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">{formatMoney(dyn.entregaTotal)}</span>
                                  </div>
                                  {hasSubsidy && (
                                    <div className="pl-2 border-l-2 border-blue-200 dark:border-blue-900/60 space-y-0.5 text-[10px]">
                                      <div className="flex justify-between gap-2 text-zinc-500 dark:text-zinc-400">
                                        <span>↳ Frete Cliente:</span>
                                        <span className="font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap">{formatMoney(dyn.freteCliente)}</span>
                                      </div>
                                      <div className="flex justify-between gap-2 text-zinc-500 dark:text-zinc-400">
                                        <span>↳ Subsídio {sellerLabel}:</span>
                                        <span className="font-semibold text-cyan-700 dark:text-cyan-400 whitespace-nowrap">{formatMoney(dyn.freteSubsidioLoja)}</span>
                                      </div>
                                    </div>
                                  )}
                                  <div className="flex justify-between gap-2 text-[10px] border-t border-zinc-100 dark:border-zinc-800 pt-1 mt-1">
                                    <span className="text-purple-600 dark:text-purple-400">Taxa App (Bruta):</span>
                                    <span className="font-bold text-purple-700 dark:text-purple-300 whitespace-nowrap">{formatMoney((dyn.platVenda || 0) + (dyn.platEntrega || 0))}</span>
                                  </div>
                                  {dyn.fromSnapshot && (
                                    <div className="flex justify-between gap-2 text-[10px]">
                                      <span className="text-red-600 dark:text-red-400">Tarifa Asaas:</span>
                                      <span className="font-bold text-red-700 dark:text-red-300 whitespace-nowrap">{formatMoney(dyn.asaasTotal)}</span>
                                    </div>
                                  )}
                                  <div className="flex justify-between gap-2 text-[10px]">
                                    <span className="text-purple-600 dark:text-purple-400">Líquido App:</span>
                                    <span className="font-bold text-purple-700 dark:text-purple-300 whitespace-nowrap">{formatMoney(dyn.platLiquida)}</span>
                                  </div>
                                  {o.type !== 'COLETA' && (
                                    <div className="flex justify-between gap-2 text-[10px]">
                                      <span className="text-emerald-600 dark:text-emerald-400">Repasse Venda:</span>
                                      <span className="font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                                        {formatMoney(o.type === 'B2B' ? dyn.repasseForn : dyn.repasseLoja)}
                                      </span>
                                    </div>
                                  )}
                                  <div className="flex justify-between gap-2 text-[10px]">
                                    <span className="text-amber-600 dark:text-amber-400">Repasse Motoboy:</span>
                                    <span className="font-bold text-amber-700 dark:text-amber-300 whitespace-nowrap">{formatMoney(dyn.repasseMoto)}</span>
                                  </div>
                                </>
                              );
                            })()}
                          </td>

                          {/* Coluna 6: Status & PIN */}
                          <td className="p-4 align-top space-y-1.5">
                            {o.status === 'aguardando_pagamento' && (
                              <span className="bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 px-2 py-1 rounded-md text-[10px] font-bold uppercase inline-block">
                                💳 Aguardando Pagamento
                              </span>
                            )}
                            {o.status === 'pendente' && <span className="bg-yellow-100 dark:bg-yellow-950/60 text-yellow-800 dark:text-yellow-300 px-2 py-1 rounded-md text-[10px] font-bold uppercase inline-block">✅ Pago • Aguardando Loja</span>}
                            {o.status === 'preparo' && <span className="bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 px-2 py-1 rounded-md text-[10px] font-bold uppercase inline-block">👨‍🍳 Em Preparo</span>}
                            {o.status === 'pronto' && <span className="bg-orange-100 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300 px-2 py-1 rounded-md text-[10px] font-bold uppercase inline-block">📦 Pronto (Retirada)</span>}
                            {o.status === 'em_rota' && <span className="bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 px-2 py-1 rounded-md text-[10px] font-bold uppercase inline-block">🛵 Em Rota</span>}
                            {o.status === 'aguardando_cliente' && (
                              <div className="flex flex-col gap-1 items-start">
                                <span className="bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 px-2 py-1 rounded-md text-[10px] font-bold uppercase inline-block">📍 Aguardando PIN</span>
                                <button
                                  onClick={() => {
                                    if(confirm('Forçar baixa manual do pedido? (Use apenas se o cliente perdeu o PIN e a entrega foi conferida)')) {
                                      if(typeof store.acaoPedido === 'function') store.acaoPedido(o.id, 'forcar_baixa');
                                    }
                                  }}
                                  className="bg-zinc-800 hover:bg-black text-white px-2 py-1 rounded text-[9px] font-bold transition w-full"
                                >
                                  Forçar Baixa
                                </button>
                              </div>
                            )}
                            {((o as any).status === 'PIN_LOCKED' || (o as any).status === 'bloqueado_pin') && (
                              <div className="flex flex-col gap-1 items-start">
                                <span className="bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300 px-2 py-1 rounded-md text-[10px] font-bold uppercase inline-block">🔒 PIN Bloqueado</span>
                                <button
                                  onClick={async () => {
                                    if (confirm('Gerar um novo PIN para este pedido e destravá-lo? O novo código aparece só no painel do cliente e da loja.')) {
                                      try {
                                        const { data: { session } } = await supabase.auth.getSession();
                                        const res = await fetch('/api/admin/orders/regenerate-pin', {
                                          method: 'POST',
                                          headers: {
                                            'Content-Type': 'application/json',
                                            ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {})
                                          },
                                          body: JSON.stringify({ orderId: o.id, pinType: 'delivery' })
                                        });
                                        const data = await res.json().catch(() => ({}));
                                        if (res.ok && data.success) {
                                          alert(`✅ ${data.message}`);
                                          store.fetchOrders(store.currentUser?.id || 'admin', true);
                                        } else {
                                          alert(`Erro ao resetar PIN: ${data.error || `HTTP ${res.status}`}`);
                                        }
                                      } catch (e: any) {
                                        alert(`Exceção: ${e.message}`);
                                      }
                                    }
                                  }}
                                  className="bg-purple-600 hover:bg-purple-700 text-white px-2 py-1 rounded text-[9px] font-bold transition w-full"
                                >
                                  Resetar PIN
                                </button>
                              </div>
                            )}
                            {(o.status === 'entregue' || o.status === 'arquivado') && (
                              <span className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 px-2 py-1 rounded-md text-[10px] font-bold uppercase inline-block">✅ Concluído</span>
                            )}
                            {o.status === 'cancelado' && (
                              <span className="bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300 px-2 py-1 rounded-md text-[10px] font-bold uppercase inline-block">❌ Cancelado</span>
                            )}
                            <RefundInfo order={o} viewer="admin" compact />

                            {/* PIN de Retirada (oculto na tabela enquanto não pago para evitar confusão visual) */}
                            {o.status !== 'aguardando_pagamento' && (o.pickupPin || (o as any).pickup_pin) && (
                              <div className="text-[10px] bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-1.5 py-0.5 rounded font-mono text-amber-900 dark:text-amber-300 flex items-center justify-between">
                                <span className="text-[9px] text-amber-700 dark:text-amber-400 font-sans font-bold">Retirada:</span>
                                <strong>{o.pickupPin || (o as any).pickup_pin}</strong>
                              </div>
                            )}

                            {/* PIN de Entrega */}
                            {o.status !== 'aguardando_pagamento' && o.deliveryPin && (
                              <div className="text-[10px] bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded font-mono text-zinc-700 dark:text-zinc-300 flex items-center justify-between">
                                <span className="text-[9px] text-zinc-500 font-sans">Entrega:</span>
                                <strong>{o.deliveryPin}</strong>
                              </div>
                            )}
                            {o.status === 'aguardando_pagamento' && (
                              <div className="text-[10px] text-zinc-400 italic">
                                Pix ainda não confirmado
                              </div>
                            )}
                          </td>

                          {/* Coluna 7: Botão Ficha de Auditoria */}
                          <td className="p-4 align-top text-center">
                            <button
                              onClick={() => setSelectedAuditOrder(o)}
                              className="bg-purple-100 hover:bg-purple-200 dark:bg-purple-950/50 dark:hover:bg-purple-900/60 text-purple-700 dark:text-purple-300 p-2 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-95 w-full shadow-sm"
                            >
                              <Eye size={14} /> Ficha
                            </button>
                          </td>
                        </tr>
                      );
                    })}

                    {filteredOrdersForReport.length === 0 && (
                      <tr>
                        <td colSpan={7} className="text-center py-12 text-zinc-500">
                          <div className="flex flex-col items-center justify-center gap-2">
                            <Search size={28} className="text-zinc-300 dark:text-zinc-700" />
                            <p className="font-medium text-sm">Nenhum pedido encontrado para os filtros selecionados.</p>
                            <button
                              onClick={() => {
                                setOrderSearchQuery('');
                                setOrderPeriodFilter('all');
                                setOrderTypeFilter('all');
                                setOrderStatusFilter('all');
                              }}
                              className="text-xs text-purple-600 dark:text-purple-400 font-bold hover:underline"
                            >
                              Limpar todos os filtros
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'funil_parceiros' && (
          <AdminPartnerFunnelSection />
        )}

        {activeTab === 'usuarios' && (
          <div className="space-y-6 animate-in fade-in zoom-in-95 duration-300">
            <h3 className="font-bold text-lg text-zinc-700 dark:text-zinc-200 border-b border-zinc-200 dark:border-zinc-800 pb-2">👥 Gestão de Usuários e Parceiros</h3>
            
            {/* Card de Liquidação Geral em Lote & Por Cidade */}
            {showLegacy && (
            <div className="bg-gradient-to-r from-purple-900/10 via-indigo-900/10 to-purple-900/5 dark:from-purple-950/40 dark:via-indigo-950/40 dark:to-zinc-900 border border-purple-200 dark:border-purple-800/60 p-4 sm:p-5 rounded-2xl flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 shadow-sm">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 bg-purple-100 dark:bg-purple-950/60 px-2 py-0.5 rounded-md">
                    ⚡ Fechamento Financeiro & Liquidação
                  </span>
                  {selectedCityToPay !== 'ALL' && (
                    <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-100 dark:bg-indigo-950/60 px-2 py-0.5 rounded-md">
                      🏙️ Praça: {selectedCityToPay}
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white">
                    {formatMoney(currentActiveOwedTotal)}
                  </span>
                  <span className="text-xs text-zinc-500 font-medium">
                    pendente de repasse ({currentActivePartners.length} parceiro(s){selectedCityToPay !== 'ALL' ? ` em ${selectedCityToPay}` : ' no total'})
                  </span>
                </div>

                <p className="text-[11px] text-zinc-500">
                  Liquide todos os pendentes de <strong>uma cidade específica</strong> ou de <strong>todas as cidades de uma só vez</strong>.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
                {/* Seletor de Cidades com Saldos Pendentes */}
                <select
                  value={selectedCityToPay}
                  onChange={(e) => setSelectedCityToPay(e.target.value)}
                  className="bg-white dark:bg-zinc-900 border border-purple-300 dark:border-purple-700 text-xs font-bold text-zinc-800 dark:text-zinc-200 rounded-xl px-3 py-2.5 shadow-sm focus:outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                >
                  <option value="ALL">🌐 Todas as Cidades ({formatMoney(totalOwedAllPartners)})</option>
                  {Object.values(pendingPayoutsByCity).map(c => (
                    <option key={c.cityName} value={c.cityName}>
                      🏙️ {c.cityName} ({formatMoney(c.totalOwed)} • {c.partners.length} parc.)
                    </option>
                  ))}
                </select>

                {/* Botão de Disparo */}
                {currentActivePartners.length > 0 && (
                  <button
                    disabled={isPayingAll}
                    onClick={() => pagarTodosParceiros(currentActivePartners, selectedCityToPay === 'ALL' ? undefined : selectedCityToPay)}
                    className="bg-purple-600 hover:bg-purple-700 disabled:bg-zinc-400 text-white font-bold text-xs sm:text-sm px-4 py-2.5 rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 whitespace-nowrap active:scale-95"
                  >
                    <Zap size={16} className={isPayingAll ? 'animate-spin' : ''} />
                    {isPayingAll 
                      ? (payAllProgress ? `⏳ Pagando ${payAllProgress.current}/${payAllProgress.total} (${payAllProgress.name})...` : 'Processando...')
                      : (selectedCityToPay === 'ALL' 
                          ? '⚡ Pagar Todos (Geral)' 
                          : `⚡ Pagar Todos de ${selectedCityToPay}`)}
                  </button>
                )}
              </div>
            </div>
            )}

            {/* Grid Interativo de Contadores de Usuários por Personagem */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mt-4">
              <button
                type="button"
                onClick={() => setUserFilterRole('all')}
                className={`p-3 rounded-xl border text-left transition-all shadow-sm cursor-pointer ${
                  userFilterRole === 'all'
                    ? 'bg-purple-600 text-white border-purple-600 ring-2 ring-purple-400 font-bold'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-purple-300'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider opacity-80">
                  <span>Total</span>
                  <span>👥</span>
                </div>
                <div className="text-xl font-black mt-1">{userCounts.total}</div>
                <div className="text-[10px] opacity-75">Cadastrados</div>
              </button>

              <button
                type="button"
                onClick={() => setUserFilterRole('cliente')}
                className={`p-3 rounded-xl border text-left transition-all shadow-sm cursor-pointer ${
                  userFilterRole === 'cliente'
                    ? 'bg-blue-600 text-white border-blue-600 ring-2 ring-blue-400 font-bold'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-blue-300'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider opacity-80">
                  <span>Clientes</span>
                  <span>👤</span>
                </div>
                <div className={`text-xl font-black mt-1 ${userFilterRole === 'cliente' ? 'text-white' : 'text-blue-600 dark:text-blue-400'}`}>{userCounts.clientes}</div>
                <div className="text-[10px] opacity-75">Consumidores</div>
              </button>

              <button
                type="button"
                onClick={() => setUserFilterRole('loja')}
                className={`p-3 rounded-xl border text-left transition-all shadow-sm cursor-pointer ${
                  userFilterRole === 'loja'
                    ? 'bg-purple-600 text-white border-purple-600 ring-2 ring-purple-400 font-bold'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-purple-300'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider opacity-80">
                  <span>Batedeiras/Lojas</span>
                  <StoreIcon size={14} />
                </div>
                <div className={`text-xl font-black mt-1 ${userFilterRole === 'loja' ? 'text-white' : 'text-purple-600 dark:text-purple-400'}`}>{userCounts.lojas}</div>
                <div className="text-[10px] opacity-75">Lojas Açaí</div>
              </button>

              <button
                type="button"
                onClick={() => setUserFilterRole('fornecedor')}
                className={`p-3 rounded-xl border text-left transition-all shadow-sm cursor-pointer ${
                  userFilterRole === 'fornecedor'
                    ? 'bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-400 font-bold'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-emerald-300'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider opacity-80">
                  <span>Fornecedores</span>
                  <span>🏭</span>
                </div>
                <div className={`text-xl font-black mt-1 ${userFilterRole === 'fornecedor' ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`}>{userCounts.fornecedores}</div>
                <div className="text-[10px] opacity-75">Produtores B2B</div>
              </button>

              <button
                type="button"
                onClick={() => setUserFilterRole('motoboy')}
                className={`p-3 rounded-xl border text-left transition-all shadow-sm cursor-pointer ${
                  userFilterRole === 'motoboy'
                    ? 'bg-amber-600 text-white border-amber-600 ring-2 ring-amber-400 font-bold'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-amber-300'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider opacity-80">
                  <span>Motoboys</span>
                  <span>🏍️</span>
                </div>
                <div className={`text-xl font-black mt-1 ${userFilterRole === 'motoboy' ? 'text-white' : 'text-amber-600 dark:text-amber-400'}`}>{userCounts.motoboys}</div>
                <div className="text-[10px] opacity-75">Entregadores</div>
              </button>

              <button
                type="button"
                onClick={() => setUserFilterRole('caminhao')}
                className={`p-3 rounded-xl border text-left transition-all shadow-sm cursor-pointer ${
                  userFilterRole === 'caminhao'
                    ? 'bg-indigo-600 text-white border-indigo-600 ring-2 ring-indigo-400 font-bold'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-indigo-300'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider opacity-80">
                  <span>Caminhões</span>
                  <span>🚛</span>
                </div>
                <div className={`text-xl font-black mt-1 ${userFilterRole === 'caminhao' ? 'text-white' : 'text-indigo-600 dark:text-indigo-400'}`}>{userCounts.caminhoneiros}</div>
                <div className="text-[10px] opacity-75">Frete & Caçamba</div>
              </button>

              <button
                type="button"
                onClick={() => setUserFilterRole('admin')}
                className={`p-3 rounded-xl border text-left transition-all shadow-sm cursor-pointer ${
                  userFilterRole === 'admin'
                    ? 'bg-red-600 text-white border-red-600 ring-2 ring-red-400 font-bold'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-red-300'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider opacity-80">
                  <span>Admins</span>
                  <span>🛡️</span>
                </div>
                <div className={`text-xl font-black mt-1 ${userFilterRole === 'admin' ? 'text-white' : 'text-red-600 dark:text-red-400'}`}>{userCounts.admins}</div>
                <div className="text-[10px] opacity-75">Gestores App</div>
              </button>
            </div>
            
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mt-4">
              <div className="flex-1 flex gap-3">
                <input 
                  type="text" 
                  placeholder="Buscar por Nome, E-mail, Telefone, CPF ou Bairro..." 
                  value={userFilterText} 
                  onChange={e => setUserFilterText(e.target.value)} 
                  className="flex-1 border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-purple-500" 
                />
              </div>

              <div className="flex items-center gap-2">
                <select 
                  value={userFilterRole} 
                  onChange={e => setUserFilterRole(e.target.value)} 
                  className="w-full sm:w-auto border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                >
                  <option value="all">👥 Todos os Tipos ({userCounts.total})</option>
                  <option value="cliente">👤 Clientes ({userCounts.clientes})</option>
                  <option value="loja">🏪 Batedeiras/Lojas ({userCounts.lojas})</option>
                  <option value="fornecedor">🏭 Fornecedores ({userCounts.fornecedores})</option>
                  <option value="motoboy">🏍️ Motoboys / Entregadores ({userCounts.motoboys})</option>
                  <option value="caminhao">🚛 Caminhões / Caçambas ({userCounts.caminhoneiros})</option>
                  <option value="motorista">🚚 Todos os Motoristas ({userCounts.motoboys + userCounts.caminhoneiros})</option>
                  <option value="admin">🛡️ Administradores ({userCounts.admins})</option>
                </select>

                <select
                  value={userFilterCity}
                  onChange={e => setUserFilterCity(e.target.value)}
                  title="Filtrar por cidade"
                  className="w-full sm:w-auto border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                >
                  <option value="all">🏙️ Todas as Cidades</option>
                  {userCityOptions.list.map(c => (
                    <option key={c.key} value={c.key}>{c.label} ({c.count})</option>
                  ))}
                  {userCityOptions.semCidade > 0 && (
                    <option value="__none__">⚠️ Sem cidade ({userCityOptions.semCidade})</option>
                  )}
                </select>

                <span className="text-xs text-zinc-500 font-bold whitespace-nowrap bg-zinc-100 dark:bg-zinc-800 px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700">
                  {filteredUsers.length} exibido(s)
                </span>
              </div>
            </div>

        <div className="bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-zinc-200 dark:border-zinc-800 overflow-x-auto mt-4 mb-10">
            <table className="w-full text-left text-sm min-w-max">
                <thead className="bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800">
                    <tr><th className="p-4">Usuário</th><th className="p-4">Contato / Local</th><th className="p-4">Cidade</th><th className="p-4">Tipo</th><th className="p-4">Status</th><th className="p-4 text-right sticky right-0 z-10 bg-zinc-50 dark:bg-zinc-950 shadow-[-6px_0_8px_-6px_rgba(0,0,0,0.35)]">Ações</th></tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {filteredUsers.map((u: any) => (
                        <tr key={u.id} className="group hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                            <td className="p-4">
                                <div className="flex flex-col gap-1">
                                  <div className="flex items-center gap-2">
                                      <span className="text-xl">{u.icon}</span>
                                      <div>
                                          <p className="font-bold text-zinc-800 dark:text-zinc-200">{u.name}</p>
                                          {/* R59 — telefone clicável logo abaixo do nome */}
                                          {(u.telefone || (u as any).phone) && (() => {
                                            const tel = (u.telefone || (u as any).phone || '').replace(/\D/g, '');
                                            const telFmt = (u.telefone || (u as any).phone);
                                            return (
                                              <a
                                                href={`https://wa.me/${tel.length <= 11 ? `55${tel}` : (tel.startsWith('55') ? tel : `55${tel}`)}`}
                                                target="whatsapp_admin_chat"
                                                rel="noopener noreferrer"
                                                title="Abrir WhatsApp"
                                                className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-400 hover:underline font-mono"
                                              >
                                                📱 {telFmt}
                                              </a>
                                            );
                                          })()}
                                          <p className="text-[10px] text-zinc-500 font-mono">{u.id}</p>
                                      </div>
                                  </div>
                                  {normalizePartnerRole(u.role) && (() => {
                                    const { pendingOrders, amountOwed } = getPendingOrdersAndOwedForUser(u);
                                    const isPaying = payingPartnerId === u.id;
                                    const rawPix = (u.cpfCnpj || (u as any).cpf_cnpj || u.pixKey || (u as any).pix_key || '').trim();
                                    // Se o valor for um UUID de wallet do Asaas, prioriza o CPF/CNPJ limpo
                                    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawPix);
                                    const pixKey = (isUuid && (u.cpfCnpj || (u as any).cpf_cnpj)) ? (u.cpfCnpj || (u as any).cpf_cnpj).trim() : rawPix;

                                    return (
                                      <div className={`mt-2 border p-2 rounded-lg flex items-center justify-between flex-wrap gap-2 ${
                                        amountOwed > 0
                                          ? 'bg-green-50 border-green-200 dark:bg-green-950/30 dark:border-green-800'
                                          : 'bg-zinc-50 border-zinc-200 dark:bg-zinc-800/50 dark:border-zinc-700'
                                      }`}>
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className={`text-xs font-bold ${
                                            amountOwed > 0 ? 'text-green-700 dark:text-green-400' : 'text-zinc-400 dark:text-zinc-500'
                                          }`}>
                                            {amountOwed > 0 ? `A Pagar: ${formatMoney(amountOwed)} (${pendingOrders.length} ped.)` : 'Repasse: R$ 0,00'}
                                          </span>
                                          <span
                                            title="Chave Pix CPF vinculada ao parceiro (edição exclusiva pelo próprio parceiro em seu painel)"
                                            className="text-[10px] text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-950/60 border border-purple-300 dark:border-purple-800 px-2 py-0.5 rounded font-mono flex items-center gap-1"
                                          >
                                            🔑 PIX: {pixKey || 'Não cadastrado'}
                                          </span>
                                        </div>
                                        {showLegacy && amountOwed > 0 && (
                                          <button
                                            disabled={isPaying}
                                            onClick={() => pagarParceiro(u, pendingOrders, amountOwed)}
                                            className="bg-green-600 hover:bg-green-700 disabled:bg-zinc-400 text-white text-[10px] font-bold px-3 py-1 rounded shadow-sm transition flex items-center gap-1"
                                          >
                                            {isPaying ? '⏳ Pagando...' : '💸 Pagar e Zerar'}
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </div>
                            </td>
                            <td className="p-4 text-xs text-zinc-600 dark:text-zinc-400">
                                <div>{u.email || 'Sem e-mail'}</div>
                                <div className="font-bold mt-0.5">{u.bairro || 'Sem bairro'}</div>
                            </td>
                            {/* R53: cidade de cada usuário */}
                            <td className="p-4 text-xs">
                                {String(u.cidade || '').trim()
                                  ? <span className="font-bold text-zinc-800 dark:text-zinc-200">🏙️ {String(u.cidade).trim()}</span>
                                  : <span className="px-2 py-1 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">Sem cidade</span>}
                            </td>
                            <td className="p-4">
                                <span className={`px-2 py-1 rounded text-[10px] font-bold ${
                                  isCaminhaoUser(u)
                                    ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                                    : isMotoboyUser(u)
                                    ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                    : u.role === 'loja'
                                    ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                                    : u.role === 'fornecedor'
                                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                    : u.role === 'admin'
                                    ? 'bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
                                    : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                                }`}>
                                  {isCaminhaoUser(u) ? '🚛 Caminhão / Caçamba' : isMotoboyUser(u) ? '🛵 Motoboy' : u.role === 'loja' ? '🏪 Batedeira/Loja' : u.role === 'fornecedor' ? '🏭 Fornecedor' : u.role === 'admin' ? '🛡️ Admin' : '👤 Cliente'}
                                </span>
                                {u.veiculo && <span className="ml-1 text-[10px] text-zinc-500 font-medium">({u.veiculo})</span>}
                            </td>
                            <td className="p-4">
                                {!u.status || u.status === 'active' ? <span className="bg-green-100 text-green-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Ativo</span> : 
                                 u.status === 'paused' ? <span className="bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Pausado</span> : 
                                 <span className="bg-red-100 text-red-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Bloqueado</span>}
                            </td>
                            {/* R61: coluna de ações fixa à direita (sempre visível) e botões empilhados */}
                            <td className="p-3 text-right align-middle sticky right-0 z-10 bg-white dark:bg-zinc-900 group-hover:bg-zinc-50 dark:group-hover:bg-zinc-800 shadow-[-6px_0_8px_-6px_rgba(0,0,0,0.35)]">
                                <div className="flex flex-col items-stretch gap-1.5 min-w-[112px]">
                                    {u.role === 'admin' && (
                                        <span className="text-[10px] text-zinc-400 text-center">—</span>
                                    )}
                                    {u.role !== 'admin' && (
                                        <AdminTempPasswordButton userId={u.id} userName={u.name} phone={u.telefone || (u as any).phone} />
                                    )}
                                    {u.role !== 'admin' && (
                                        <button onClick={() => { if(typeof store.updateUserStatus === 'function') { store.updateUserStatus(u.id, u.status === 'blocked' ? 'active' : 'blocked'); showToast(u.status === 'blocked' ? `🔓 Usuário ${u.name} desbloqueado` : `🚫 Usuário ${u.name} bloqueado`); } }} className={`px-2 py-1.5 text-[10px] font-bold rounded shadow-sm ${u.status === 'blocked' ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'bg-red-50 text-red-700 hover:bg-red-100 border border-red-200'}`}>
                                            {u.status === 'blocked' ? '🔓 Desbloquear' : '🚫 Bloquear'}
                                        </button>
                                    )}
                                    {u.role !== 'admin' && (
                                        <button 
                                            disabled={deletingUserId === u.id}
                                            onClick={() => handleDeleteUser(u)} 
                                            title="Excluir usuário e dados permanentemente"
                                            className="px-2 py-1.5 text-[10px] font-bold rounded shadow-sm bg-red-600 text-white hover:bg-red-700 disabled:bg-zinc-400 transition flex items-center justify-center gap-1"
                                        >
                                            {deletingUserId === u.id ? '⏳...' : '🗑️ Excluir'}
                                        </button>
                                    )}
                                </div>
                            </td>
                        </tr>
                    ))}
                    {filteredUsers.length === 0 && (
                        <tr><td colSpan={6} className="text-center p-6 text-zinc-500">Nenhum usuário encontrado com estes filtros.</td></tr>
                    )}
                </tbody>
            </table>
        </div>
          </div>
        )}

        {activeTab === 'ocorrencias' && (
          <IncidentReportSection 
            orders={orders} 
            users={users} 
            showToast={showToast} 
            initialSearchTerm={auditSearchQuery}
            onNavigateToSupport={(userId, orderId) => {
              if (userId) setSelectedSupportUserId(userId);
              setActiveTab('suporte');
            }}
          />
        )}

        {activeTab === 'cidades' && (
          <div className="space-y-6 animate-in fade-in zoom-in-95 duration-300">
            <h3 className="font-bold text-lg text-zinc-700 dark:text-zinc-200 border-b border-zinc-200 dark:border-zinc-800 pb-2">🌍 Gestão de Cidades e Expansão</h3>
            
            <div className="bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-zinc-200 dark:border-zinc-800 p-4">
                <h4 className="font-bold mb-3 text-sm">Adicionar Nova Cidade</h4>
                <div className="flex gap-2">
                    <input type="text" value={newCityName} onChange={e => setNewCityName(e.target.value)} placeholder="Ex: Marabá" className="flex-1 border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-purple-500" />
                    <button onClick={() => { if(newCityName) { if(typeof store.addCity === 'function') store.addCity(newCityName); setNewCityName(''); showToast("🌍 Cidade adicionada com sucesso!"); } }} className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-xl font-bold transition">Adicionar</button>
                </div>
            </div>

            <div className="bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-zinc-200 dark:border-zinc-800 p-4 mt-4">
                <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
                    <div className="relative w-full sm:w-80">
                        <Search className="absolute left-3 top-3 h-4 w-4 text-zinc-400" />
                        <input 
                            type="text" 
                            value={citySearchText} 
                            onChange={e => setCitySearchText(e.target.value)} 
                            placeholder="Pesquisar cidade por nome..." 
                            className="w-full pl-9 pr-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-purple-500 font-medium" 
                        />
                    </div>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 font-bold">
                        {filteredCities.length} {filteredCities.length === 1 ? 'cidade cadastrada' : 'cidades encontradas'}
                    </span>
                </div>
            </div>

            <div className="bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-zinc-200 dark:border-zinc-800 overflow-x-auto mt-4 mb-10">
                <table className="w-full text-left text-sm min-w-max">
                    <thead className="bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800">
                        <tr><th className="p-4">Nome da Cidade</th><th className="p-4">Status</th><th className="p-4">Repasses Pendentes</th><th className="p-4 text-right">Ações</th></tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {filteredCities.map((c: City) => {
                            const cityPending = pendingPayoutsByCity[c.name];
                            const cityRatesObj = c.rates || {};
                            const cityPayoutTime = cityRatesObj.payout_time || '22:00';
                            const isAutoPayoutEnabled = cityRatesObj.auto_payout_enabled !== false;

                            return (
                            <tr key={c.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                                <td className="p-4 font-bold text-zinc-800 dark:text-zinc-200">
                                    <div>{c.name}</div>
                                    <div className="text-[10px] font-bold mt-0.5 flex flex-wrap items-center gap-1">
                                        {showLegacy && (<>
                                        <span className="text-purple-600 dark:text-purple-400">⏰ Pix Automático:</span>
                                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${
                                          isAutoPayoutEnabled 
                                            ? 'bg-purple-50 text-purple-700 dark:bg-purple-950/80 dark:text-purple-300 border-purple-200 dark:border-purple-800'
                                            : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700'
                                        }`}>
                                            {cityPayoutTime} ({isAutoPayoutEnabled ? '⚡ Ativo' : '⏸️ Pausado'})
                                        </span>
                                        </>)}
                                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${
                                          cityRatesObj.referrals_enabled
                                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                            : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700'
                                        }`}>
                                            🤝 Indicações: {cityRatesObj.referrals_enabled ? 'Ativas' : 'Desligadas'}
                                        </span>
                                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${
                                          cityRatesObj.ratings_enabled
                                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                            : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700'
                                        }`}>
                                            ⭐ Avaliações: {cityRatesObj.ratings_enabled ? 'Ativas' : 'Desligadas'}
                                        </span>
                                        {activationConfig.cityConfigs?.[cityKey(c.name)] && (
                                          <span className="px-1.5 py-0.5 rounded border text-[9px] font-bold bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800">
                                            ✨ Vagas/Adesão Personalizadas
                                          </span>
                                        )}
                                    </div>
                                </td>
                                <td className="p-4">
                                    {c.status === 'active' ? <span className="bg-green-100 text-green-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Ativa</span> : <span className="bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-[10px] font-bold uppercase">Pausada</span>}
                                </td>
                                <td className="p-4">
                                    {showLegacy && cityPending && cityPending.totalOwed > 0 ? (
                                        <div className="flex items-center gap-2">
                                            <span className="font-bold text-xs text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-950/60 px-2.5 py-1 rounded-lg">
                                                {formatMoney(cityPending.totalOwed)} ({cityPending.partners.length} parc.)
                                            </span>
                                            <button
                                                disabled={isPayingAll}
                                                onClick={() => pagarTodosParceiros(cityPending.partners, c.name)}
                                                className="bg-purple-600 hover:bg-purple-700 disabled:bg-zinc-400 text-white text-[10px] font-bold px-2.5 py-1 rounded-md shadow-sm transition flex items-center gap-1 active:scale-95"
                                                title={`Liquidar todos os parceiros pendentes de ${c.name}`}
                                            >
                                                <Zap size={11} /> Liquidar
                                            </button>
                                        </div>
                                    ) : (
                                        <span className="text-zinc-400 text-xs italic">Sem pendências</span>
                                    )}
                                </td>
                                <td className="p-4 text-right">
                                    <div className="flex items-center justify-end gap-2">
                                        <button 
                                            onClick={() => {
                                                setSelectedCityForRates(c);
                                                setLocalRates(getRatesForCity(c.name, rates, cities));
                                                setRatesModalOpen(true);
                                            }}
                                            className="px-2.5 py-1.5 text-[10px] font-bold rounded shadow-sm bg-purple-600 hover:bg-purple-700 text-white transition flex items-center gap-1 active:scale-95"
                                        >
                                            ⚙️ Taxas da Cidade
                                        </button>
                                        <button 
                                            type="button"
                                            onClick={() => {
                                                const norm = cityKey(c.name);
                                                const existing = activationConfig.cityConfigs?.[norm];
                                                const cb = activationConfig.cityBreakdown?.find((item: any) => item.normalizedCity === norm);
                                                setCityModalData({
                                                    open: true,
                                                    city: c.name,
                                                    normalizedCity: norm,
                                                    isCustom: Boolean(existing),
                                                    storeFreeQuota: Number(existing?.storeFreeQuota ?? cb?.storesFreeQuota ?? activationConfig.storeFreeQuota ?? 30),
                                                    storeActivationFee: Number(existing?.storeActivationFee ?? cb?.storesActivationFee ?? activationConfig.storeActivationFee ?? 15),
                                                    courierFreeQuota: Number(existing?.courierFreeQuota ?? cb?.couriersFreeQuota ?? activationConfig.courierFreeQuota ?? 30),
                                                    courierActivationFee: Number(existing?.courierActivationFee ?? cb?.couriersActivationFee ?? activationConfig.courierActivationFee ?? 15)
                                                });
                                            }}
                                            className="px-2.5 py-1.5 text-[10px] font-bold rounded shadow-sm bg-emerald-600 hover:bg-emerald-700 text-white transition flex items-center gap-1 active:scale-95"
                                            title="Ajustar vagas gratuitas e taxa de adesão desta cidade"
                                        >
                                            🛡️ Vagas & Adesão
                                        </button>
                                        <button onClick={() => { if(typeof store.updateCityStatus === 'function') { store.updateCityStatus(c.id, c.status === 'active' ? 'paused' : 'active'); showToast(`Cidade ${c.name} ${c.status === 'active' ? 'pausada' : 'ativada'}`); } }} className={`px-2 py-1.5 text-[10px] font-bold rounded shadow-sm ${c.status === 'active' ? 'bg-yellow-100 text-yellow-800 hover:bg-yellow-200' : 'bg-green-100 text-green-800 hover:bg-green-200'}`}>
                                            {c.status === 'active' ? 'Pausar' : 'Ativar'}
                                        </button>
                                        <button onClick={() => { if(confirm(`Tem certeza que deseja excluir a cidade ${c.name}?`)) { if(typeof store.deleteCity === 'function') store.deleteCity(c.id); showToast(`Cidade ${c.name} excluída`); } }} className="px-2 py-1.5 text-[10px] font-bold rounded shadow-sm bg-red-600 text-white hover:bg-red-700 transition">
                                            🗑️ Excluir
                                        </button>
                                    </div>
                                </td>
                            </tr>
                            );
                        })}
                        {filteredCities.length === 0 && (
                            <tr><td colSpan={4} className="text-center p-6 text-zinc-500">Nenhuma cidade encontrada com este nome.</td></tr>
                        )}
                    </tbody>
                </table>
            </div>

            {/* R39: Moderação de Avaliações e Denúncias */}
            <div className="pt-2">
              <AdminRatingsSection />
            </div>
          </div>
        )}

        {activeTab === 'ativacoes' && (
          <div className="space-y-6 animate-in fade-in zoom-in-95 duration-300">
            {/* Barra de Filtro de Cidade */}
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xl">🏙️</span>
                <div>
                  <h3 className="font-bold text-sm text-zinc-900 dark:text-white">Filtrar Vagas por Praça / Cidade</h3>
                  <p className="text-[11px] text-zinc-500">Acompanhe cotas e vagas gratuitas separadas por região</p>
                </div>
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <select
                  value={selectedActivationCity}
                  onChange={(e) => {
                    const c = e.target.value;
                    setSelectedActivationCity(c);
                    fetchActivationConfig(c);
                  }}
                  className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-bold rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-purple-500 w-full sm:w-60"
                >
                  <option value="all">🌐 Todas as Cidades (Visão Consolidada)</option>
                  {cities.map((city: any) => (
                    <option key={city.id || city.name} value={city.name}>
                      📍 {city.name} {city.uf ? `(${city.uf})` : ''}
                    </option>
                  ))}
                  {activationConfig.cityBreakdown
                    ?.filter((cb: any) => !cities.some((c: any) => c.name.toLowerCase() === cb.city.toLowerCase()))
                    .map((cb: any) => (
                      <option key={cb.normalizedCity} value={cb.city}>
                        📍 {cb.city}
                      </option>
                    ))}
                </select>
                {selectedActivationCity !== 'all' && (
                  <button
                    onClick={() => {
                      setSelectedActivationCity('all');
                      fetchActivationConfig('all');
                    }}
                    className="text-xs text-purple-600 dark:text-purple-400 hover:underline font-bold whitespace-nowrap px-2"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            {/* Painéis Separados: Lojas/Batedeiras vs Motoboys/Entregadores */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Card Lojas / Batedeiras */}
              <div className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border-2 border-purple-200 dark:border-purple-900/60 shadow-sm relative overflow-hidden">
                <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 rounded-xl text-lg shadow-sm">
                      🏪
                    </div>
                    <div>
                      <h4 className="font-black text-sm text-zinc-900 dark:text-white">Batedeiras/Lojas</h4>
                      <p className="text-[11px] text-zinc-500">Cota exclusiva para estabelecimentos parceiros</p>
                    </div>
                  </div>
                  <span className="bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 text-[10px] font-black uppercase px-2.5 py-1 rounded-full border border-purple-200 dark:border-purple-800">
                    Lojas Fundadoras
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3 my-4">
                  <div className="bg-zinc-50 dark:bg-zinc-800/60 p-3 rounded-xl border border-zinc-100 dark:border-zinc-800">
                    <p className="text-[10px] uppercase font-bold text-zinc-500">Vagas Usadas</p>
                    <p className="text-xl font-black text-purple-600 dark:text-purple-400 mt-0.5">
                      {activationConfig.stores?.subsidizedCount ?? 0}
                      <span className="text-[11px] font-normal text-zinc-400 ml-1">/ {activationConfig.stores?.freeQuota ?? 20}</span>
                    </p>
                  </div>
                  <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3 rounded-xl border border-emerald-100 dark:border-emerald-900/40">
                    <p className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">Restantes</p>
                    <p className="text-xl font-black text-emerald-600 dark:text-emerald-300 mt-0.5">
                      {activationConfig.stores?.freeSlotsRemaining ?? 0}
                    </p>
                  </div>
                  <div className="bg-zinc-50 dark:bg-zinc-800/60 p-3 rounded-xl border border-zinc-100 dark:border-zinc-800">
                    <p className="text-[10px] uppercase font-bold text-zinc-500">Taxa Pós-Cota</p>
                    <p className="text-base font-black text-zinc-900 dark:text-white mt-1">
                      R$ {Number(activationConfig.stores?.activationFee ?? 12.90).toFixed(2)}
                    </p>
                  </div>
                </div>

                {/* Barra de Progresso Lojas */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-bold text-zinc-500">
                    <span>Ocupação das vagas gratuitas</span>
                    <span>
                      {Math.round(((activationConfig.stores?.subsidizedCount ?? 0) / Math.max(1, activationConfig.stores?.freeQuota ?? 20)) * 100)}%
                    </span>
                  </div>
                  <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-2.5 rounded-full overflow-hidden">
                    <div
                      className="bg-purple-600 h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, ((activationConfig.stores?.subsidizedCount ?? 0) / Math.max(1, activationConfig.stores?.freeQuota ?? 20)) * 100)}%`
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Card Motoboys / Entregadores */}
              <div className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border-2 border-emerald-200 dark:border-emerald-900/60 shadow-sm relative overflow-hidden">
                <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 rounded-xl text-lg shadow-sm">
                      🛵
                    </div>
                    <div>
                      <h4 className="font-black text-sm text-zinc-900 dark:text-white">Motoboys & Entregadores</h4>
                      <p className="text-[11px] text-zinc-500">Cota exclusiva para pilotos e motoristas</p>
                    </div>
                  </div>
                  <span className="bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-black uppercase px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
                    Pilotos Fundadores
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3 my-4">
                  <div className="bg-zinc-50 dark:bg-zinc-800/60 p-3 rounded-xl border border-zinc-100 dark:border-zinc-800">
                    <p className="text-[10px] uppercase font-bold text-zinc-500">Vagas Usadas</p>
                    <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {activationConfig.couriers?.subsidizedCount ?? 0}
                      <span className="text-[11px] font-normal text-zinc-400 ml-1">/ {activationConfig.couriers?.freeQuota ?? 30}</span>
                    </p>
                  </div>
                  <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3 rounded-xl border border-emerald-100 dark:border-emerald-900/40">
                    <p className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">Restantes</p>
                    <p className="text-xl font-black text-emerald-600 dark:text-emerald-300 mt-0.5">
                      {activationConfig.couriers?.freeSlotsRemaining ?? 0}
                    </p>
                  </div>
                  <div className="bg-zinc-50 dark:bg-zinc-800/60 p-3 rounded-xl border border-zinc-100 dark:border-zinc-800">
                    <p className="text-[10px] uppercase font-bold text-zinc-500">Taxa Pós-Cota</p>
                    <p className="text-base font-black text-zinc-900 dark:text-white mt-1">
                      R$ {Number(activationConfig.couriers?.activationFee ?? 12.90).toFixed(2)}
                    </p>
                  </div>
                </div>

                {/* Barra de Progresso Motoboys */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-bold text-zinc-500">
                    <span>Ocupação das vagas gratuitas</span>
                    <span>
                      {Math.round(((activationConfig.couriers?.subsidizedCount ?? 0) / Math.max(1, activationConfig.couriers?.freeQuota ?? 30)) * 100)}%
                    </span>
                  </div>
                  <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-2.5 rounded-full overflow-hidden">
                    <div
                      className="bg-emerald-500 h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, ((activationConfig.couriers?.subsidizedCount ?? 0) / Math.max(1, activationConfig.couriers?.freeQuota ?? 30)) * 100)}%`
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Painel de Ajuste de Cotas e Taxas (Lojas vs Motoboys) */}
            <div className="bg-white dark:bg-zinc-900 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-4">
                <div>
                  <h3 className="font-bold text-base text-zinc-900 dark:text-white flex items-center gap-2">
                    <span>⚙️</span> Parâmetros de Vagas Gratuitas e Taxas Pix
                  </h3>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Defina individualmente quantas vagas gratuitas são subsidiadas para batedeiras/lojas e para motoboys.
                  </p>
                </div>
                <button
                  onClick={handleSaveActivationConfig}
                  disabled={isSavingActivationConfig}
                  className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold px-5 py-2.5 rounded-xl text-xs transition shadow flex items-center gap-2"
                >
                  {isSavingActivationConfig ? 'Salvando...' : '💾 Salvar Parâmetros'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Cota Lojas */}
                <div className="p-3.5 bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-900/40 rounded-xl">
                  <label className="text-xs font-bold text-purple-900 dark:text-purple-300 block mb-1">
                    🏪 Vagas Gratuitas: Lojas
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={activationConfig.storeFreeQuota}
                    onChange={e => setActivationConfig(prev => ({ ...prev, storeFreeQuota: Number(e.target.value) }))}
                    className="w-full bg-white dark:bg-zinc-800 border border-purple-300 dark:border-purple-800 rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <span className="text-[10px] text-zinc-500 block mt-1">Primeiras lojas 100% grátis</span>
                </div>

                {/* Taxa Lojas */}
                <div className="p-3.5 bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-900/40 rounded-xl">
                  <label className="text-xs font-bold text-purple-900 dark:text-purple-300 block mb-1">
                    💳 Taxa Pix: Lojas (R$)
                  </label>
                  <input
                    type="number"
                    step="0.10"
                    min="0"
                    value={activationConfig.storeActivationFee}
                    onChange={e => setActivationConfig(prev => ({ ...prev, storeActivationFee: Number(e.target.value) }))}
                    className="w-full bg-white dark:bg-zinc-800 border border-purple-300 dark:border-purple-800 rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <span className="text-[10px] text-zinc-500 block mt-1">Cobrada após esgotar as vagas</span>
                </div>

                {/* Cota Motoboys */}
                <div className="p-3.5 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 rounded-xl">
                  <label className="text-xs font-bold text-emerald-900 dark:text-emerald-300 block mb-1">
                    🛵 Vagas Gratuitas: Motoboys
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={activationConfig.courierFreeQuota}
                    onChange={e => setActivationConfig(prev => ({ ...prev, courierFreeQuota: Number(e.target.value) }))}
                    className="w-full bg-white dark:bg-zinc-800 border border-emerald-300 dark:border-emerald-800 rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className="text-[10px] text-zinc-500 block mt-1">Primeiros pilotos 100% grátis</span>
                </div>

                {/* Taxa Motoboys */}
                <div className="p-3.5 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 rounded-xl">
                  <label className="text-xs font-bold text-emerald-900 dark:text-emerald-300 block mb-1">
                    💳 Taxa Pix: Motoboys (R$)
                  </label>
                  <input
                    type="number"
                    step="0.10"
                    min="0"
                    value={activationConfig.courierActivationFee}
                    onChange={e => setActivationConfig(prev => ({ ...prev, courierActivationFee: Number(e.target.value) }))}
                    className="w-full bg-white dark:bg-zinc-800 border border-emerald-300 dark:border-emerald-800 rounded-xl p-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className="text-[10px] text-zinc-500 block mt-1">Cobrada após esgotar as vagas</span>
                </div>
              </div>

              {/* Status Geral de Cobrança */}
              <div className="pt-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-800/40 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800">
                <div>
                  <p className="text-xs font-bold text-zinc-900 dark:text-white">Status Geral da Cobrança de Ativação</p>
                  <p className="text-[11px] text-zinc-500">Se desativada, todos os novos cadastros entram 100% gratuitos independente da cota.</p>
                </div>
                <select
                  value={activationConfig.activationEnabled ? 'true' : 'false'}
                  onChange={e => setActivationConfig(prev => ({ ...prev, activationEnabled: e.target.value === 'true' }))}
                  className="bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="true">✅ Ativada (Cobra via Pix após cota)</option>
                  <option value="false">⏸️ Desativada (Todas 100% Gratuitas)</option>
                </select>
              </div>
            </div>

            {/* Distribuição de Vagas por Cidades (Breakdown) */}
            {activationConfig.cityBreakdown && activationConfig.cityBreakdown.length > 0 && (
              <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-sm border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <span className="text-base">📍</span>
                    <h3 className="font-bold text-sm text-zinc-900 dark:text-white">
                      Ocupação de Vagas por Cidade / Praça
                    </h3>
                  </div>
                  <span className="text-xs text-zinc-500 font-medium">
                    {activationConfig.cityBreakdown.length} cidades com atividade
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-max">
                    <thead className="bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800">
                      <tr>
                        <th className="p-3.5">Cidade</th>
                        <th className="p-3.5 text-center">🏪 Lojas Fundadoras</th>
                        <th className="p-3.5 text-center">🏪 Lojas Vagas Restantes</th>
                        <th className="p-3.5 text-center">🛵 Motoboys Fundadores</th>
                        <th className="p-3.5 text-center">🛵 Motoboys Vagas Restantes</th>
                        <th className="p-3.5 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {activationConfig.cityBreakdown.map((cb: any) => (
                        <tr key={cb.normalizedCity} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                          <td className="p-3.5 font-bold text-zinc-900 dark:text-white">
                            <div className="flex items-center gap-2">
                              <span>📍 {cb.city}</span>
                              {cb.isCustom && (
                                <span className="bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 text-[10px] font-black uppercase px-2 py-0.5 rounded-full border border-purple-200 dark:border-purple-800">
                                  ✨ Personalizada
                                </span>
                              )}
                            </div>
                            {cb.isCustom && (
                              <p className="text-[10px] text-zinc-500 font-normal mt-0.5">
                                Pix Lojas: R$ {cb.storesActivationFee.toFixed(2)} | Pix Motos: R$ {cb.couriersActivationFee.toFixed(2)}
                              </p>
                            )}
                          </td>
                          <td className="p-3.5 text-center font-bold text-purple-600 dark:text-purple-400">
                            {cb.storesSubsidized} <span className="text-zinc-400 font-normal">/ {cb.storesFreeQuota}</span>
                          </td>
                          <td className="p-3.5 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${cb.storesFreeSlotsRemaining > 0 ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'}`}>
                              {cb.storesFreeSlotsRemaining} vagas
                            </span>
                          </td>
                          <td className="p-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">
                            {cb.couriersSubsidized} <span className="text-zinc-400 font-normal">/ {cb.couriersFreeQuota}</span>
                          </td>
                          <td className="p-3.5 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${cb.couriersFreeSlotsRemaining > 0 ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'}`}>
                              {cb.couriersFreeSlotsRemaining} vagas
                            </span>
                          </td>
                          <td className="p-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleOpenCityModal(cb)}
                                className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-purple-600 hover:bg-purple-700 text-white shadow-sm transition active:scale-95 flex items-center gap-1"
                                title="Ajustar cotas e taxa Pix exclusivas para esta cidade"
                              >
                                <span>⚙️</span>
                                <span>Ajustar</span>
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedActivationCity(cb.city);
                                  fetchActivationConfig(cb.city);
                                }}
                                className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition"
                              >
                                Filtrar
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tabela de Parceiros e Status de Homologação */}
            <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-sm border border-zinc-200 dark:border-zinc-800 overflow-hidden">
              <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex justify-between items-center">
                <h3 className="font-bold text-sm text-zinc-900 dark:text-white">
                  👥 Fila de Homologação e Ativação de Parceiros
                </h3>
                <span className="text-xs text-zinc-500 font-medium">
                  {partnerList.length} parceiros cadastrados
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-max">
                  <thead className="bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800">
                    <tr>
                      <th className="p-3.5">Parceiro</th>
                      <th className="p-3.5">Perfil</th>
                      <th className="p-3.5">Cidade</th>
                      <th className="p-3.5">Status de Ativação</th>
                      <th className="p-3.5">Subconta Asaas</th>
                      <th className="p-3.5 text-right">Ação Admin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {partnerList.map((u: any) => {
                        const isSubsidized = u.isFounderSubsidized !== false || Boolean((u as any).is_founder_subsidized) || Boolean(u.asaasWalletId) || Boolean((u as any).asaas_wallet_id) || Boolean(u.pixKey);
                        const isPaid = u.activationPaid !== false || Boolean((u as any).activation_paid);
                        const asaasLinked = Boolean(u.asaasWalletId || (u as any).asaas_wallet_id || u.asaasLinked);

                        return (
                          <tr key={u.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                            <td className="p-3.5 font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                              <span>{u.icon || '👤'}</span>
                              <div>
                                <p>{u.name}</p>
                                <p className="text-[10px] text-zinc-400 font-mono">{u.email || u.telefone || '---'}</p>
                              </div>
                            </td>
                            <td className="p-3.5 capitalize font-medium text-zinc-700 dark:text-zinc-300">
                              {u.role} {u.veiculo ? `(${u.veiculo})` : ''}
                            </td>
                            <td className="p-3.5 text-zinc-600 dark:text-zinc-400">{String(u.cidade || '').trim() || 'Sem cidade'}</td>
                            <td className="p-3.5">
                              {isSubsidized ? (
                                <span className="bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border border-emerald-300 dark:border-emerald-800">
                                  🎁 Vaga Fundador (Grátis)
                                </span>
                              ) : isPaid ? (
                                <span className="bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border border-indigo-300 dark:border-indigo-800">
                                  💳 Taxa Paga (R$ {activationConfig.activationFee.toFixed(2)})
                                </span>
                              ) : (
                                <span className="bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border border-amber-300 dark:border-amber-800">
                                  ⏳ Pendente Pagamento
                                </span>
                              )}
                            </td>
                            <td className="p-3.5">
                              {asaasLinked ? (
                                <span className="text-emerald-600 font-bold flex items-center gap-1">
                                  <Check size={14} /> Homologada
                                </span>
                              ) : (
                                <span className="text-zinc-400 text-[11px] italic">
                                  Pronta (Criação na 1ª operação)
                                </span>
                              )}
                            </td>
                            <td className="p-3.5 text-right">
                              {!isSubsidized && !isPaid ? (
                                <button
                                  onClick={() => handleGrantFreeActivation(u.id)}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-[10px] transition shadow-sm"
                                >
                                  🎁 Conceder Isenção
                                </button>
                              ) : (
                                <span className="text-zinc-400 text-[10px]">Homologado</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'anuncios' && (
          <div className="space-y-6 animate-in fade-in zoom-in-95 duration-300">
            {/* Header com botão de criar campanha */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
              <div>
                <h3 className="text-xl font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                  <span>📢</span> Gestão de Comerciais & Anúncios Monetizados
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  Crie propagandas de parceiros, veicule vídeos curtos e banners nas cidades, configure preços cobrados e acompanhe métricas reais de visualização e cliques.
                </p>
              </div>
              <button
                onClick={() => {
                  setEditingAd(null);
                  setAdFormData({
                    partnerId: '',
                    partnerName: '',
                    title: '',
                    description: '',
                    mediaType: 'image',
                    mediaUrl: '',
                    targetUrl: '',
                    placement: 'both',
                    city: 'all',
                    startDate: new Date().toISOString().slice(0, 10),
                    endDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
                    pricePaid: 50,
                    active: true
                  });
                  setAdModalOpen(true);
                }}
                className="bg-purple-600 hover:bg-purple-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow-sm transition active:scale-95 shrink-0"
              >
                <span>➕</span> Novo Comercial / Propaganda
              </button>
            </div>

            {/* KPI Cards de Monetização e Performance */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <p className="text-[10px] text-zinc-500 uppercase font-bold">Campanhas Ativas</p>
                <p className="text-2xl font-black text-purple-600 dark:text-purple-400 mt-1">
                  {adsList.filter(a => a.isActive !== false && (a as any).active !== false).length} <span className="text-xs text-zinc-400 font-normal">/ {adsList.length} total</span>
                </p>
              </div>

              <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <p className="text-[10px] text-zinc-500 uppercase font-bold">Total de Impressões</p>
                <p className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">
                  {adsList.reduce((acc, a) => acc + (a.impressionsCount || a.viewsCount || 0), 0).toLocaleString('pt-BR')}
                </p>
              </div>

              <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <p className="text-[10px] text-zinc-500 uppercase font-bold">Total de Cliques</p>
                <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                  {adsList.reduce((acc, a) => acc + (a.clicksCount || 0), 0).toLocaleString('pt-BR')}
                </p>
              </div>

              <div className="bg-emerald-50 dark:bg-emerald-950/30 p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/50 shadow-sm">
                <p className="text-[10px] text-emerald-700 dark:text-emerald-400 uppercase font-bold">Receita de Anúncios</p>
                <p className="text-2xl font-black text-emerald-800 dark:text-emerald-300 mt-1">
                  {formatMoney(adsList.reduce((acc, a) => acc + (Number(a.pricePaid) || 0), 0))}
                </p>
              </div>
            </div>

            {/* NOVO: Espaço de Conversão e Hospedagem de Mídias (Vídeo / Imagem em URL) */}
            <div className="bg-gradient-to-br from-purple-900/10 via-white to-purple-50 dark:from-purple-950/40 dark:via-zinc-900 dark:to-zinc-900 p-5 rounded-2xl border border-purple-200 dark:border-purple-900/50 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-purple-100 dark:border-zinc-800 pb-3">
                <div>
                  <h4 className="font-bold text-sm text-purple-950 dark:text-purple-300 flex items-center gap-2">
                    <span>🪄</span> Conversor & Hospedador de Mídias (Vídeos / Imagens para URL)
                  </h4>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Envie fotos ou vídeos do seu computador ou celular para gerar um link público direto e usar nos anúncios ou stories.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 font-bold px-2.5 py-1 rounded-full border border-purple-200 dark:border-purple-800">
                    MP4 • WebM • PNG • JPG • WebP (Máx 50MB)
                  </span>
                </div>
              </div>

              {/* Upload Zone & Result Card */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                {/* Drag & Drop Upload Area */}
                <div className="md:col-span-6 flex flex-col justify-center">
                  <label
                    onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const f = e.dataTransfer.files?.[0];
                      if (f) handleUploadFile(f);
                    }}
                    className={`border-2 border-dashed rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition relative group ${
                      isUploadingMedia
                        ? 'border-purple-400 bg-purple-50/50 dark:bg-purple-950/30'
                        : 'border-purple-300 dark:border-purple-800/80 hover:border-purple-500 hover:bg-purple-50/30 dark:hover:bg-purple-950/20 bg-white/70 dark:bg-zinc-800/50'
                    }`}
                  >
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                      disabled={isUploadingMedia}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadFile(f);
                        e.target.value = '';
                      }}
                    />
                    {isUploadingMedia ? (
                      <div className="space-y-2 py-4">
                        <div className="w-10 h-10 border-4 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto" />
                        <p className="text-xs font-bold text-purple-700 dark:text-purple-300">
                          {mediaUploadProgressText || 'Enviando e gerando link público...'}
                        </p>
                        <p className="text-[10px] text-zinc-400">Por favor, aguarde a conclusão do upload.</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="w-12 h-12 rounded-2xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center mx-auto group-hover:scale-110 transition">
                          <span className="text-2xl">📤</span>
                        </div>
                        <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                          Arraste o arquivo ou <span className="text-purple-600 dark:text-purple-400 underline">clique para selecionar</span>
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Suporta Vídeos Curtos (MP4) e Imagens de Alta Resolução
                        </p>
                      </div>
                    )}
                  </label>
                </div>

                {/* Converted Result Box */}
                <div className="md:col-span-6 bg-white dark:bg-zinc-800/80 rounded-2xl border border-zinc-200 dark:border-zinc-700 p-4 flex flex-col justify-between">
                  {convertedMediaResult ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                            {convertedMediaResult.mediaType === 'video' ? '🎥 Vídeo Convertido' : '🖼️ Imagem Convertida'}
                          </span>
                          <span className="text-[10px] text-zinc-400 font-mono truncate max-w-[160px]">
                            {convertedMediaResult.fileName}
                          </span>
                        </div>
                        <button
                          onClick={() => setConvertedMediaResult(null)}
                          className="text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                          title="Limpar prévia"
                        >
                          ✕
                        </button>
                      </div>

                      {/* Visual Preview */}
                      <div className="w-full h-36 bg-black rounded-xl overflow-hidden flex items-center justify-center relative border border-zinc-200 dark:border-zinc-700">
                        {convertedMediaResult.mediaType === 'video' ? (
                          <video src={convertedMediaResult.url} controls className="w-full h-full object-contain" />
                        ) : (
                          <img src={convertedMediaResult.url} alt="Preview" className="w-full h-full object-contain" />
                        )}
                      </div>

                      {/* URL Box with 1-Click Copy */}
                      <div className="space-y-1.5">
                        <label className="block text-[10px] uppercase font-bold text-zinc-500 dark:text-zinc-400">
                          URL Pública Gerada
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            readOnly
                            value={convertedMediaResult.url}
                            className="w-full bg-zinc-50 dark:bg-zinc-900 border dark:border-zinc-700 rounded-xl px-2.5 py-1.5 text-[11px] font-mono select-all outline-none"
                          />
                          <button
                            onClick={() => handleCopyPublicUrl(convertedMediaResult.url)}
                            className="bg-purple-100 hover:bg-purple-200 dark:bg-purple-950 dark:hover:bg-purple-900 text-purple-700 dark:text-purple-300 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 shrink-0 transition"
                          >
                            {copiedUrlState === convertedMediaResult.url ? '✅ Copiado' : '📋 Copiar'}
                          </button>
                        </div>
                      </div>

                      {/* Action Button: Create Ad */}
                      <button
                        onClick={() => {
                          setEditingAd(null);
                          setAdFormData({
                            partnerId: '',
                            partnerName: '',
                            title: convertedMediaResult.fileName.replace(/\.[^/.]+$/, ''),
                            description: '',
                            mediaType: convertedMediaResult.mediaType,
                            mediaUrl: convertedMediaResult.url,
                            targetUrl: '',
                            placement: 'both',
                            city: 'all',
                            startDate: new Date().toISOString().slice(0, 10),
                            endDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
                            pricePaid: 50,
                            active: true
                          });
                          setAdModalOpen(true);
                        }}
                        className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-95"
                      >
                        <span>🚀</span> Criar Anúncio com esta Mídia
                      </button>
                    </div>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center p-6 text-zinc-400 space-y-2">
                      <span className="text-3xl">🔗</span>
                      <p className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
                        Nenhuma mídia convertida no momento
                      </p>
                      <p className="text-[11px] text-zinc-400 max-w-xs">
                        Faça o upload do seu arquivo ao lado para receber a URL pública instantaneamente e visualizar a prévia aqui.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Galeria de Mídias Recentes Salvas */}
              {uploadedMediaList.length > 0 && (
                <div className="pt-3 border-t border-purple-100 dark:border-zinc-800/80 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                      <span>📁</span> Mídias Hospedadas ({uploadedMediaList.length})
                    </h5>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={fetchMediaList}
                        disabled={isLoadingMediaList || isClearingMedia}
                        className="text-[11px] bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-purple-600 dark:text-purple-400 font-bold px-2.5 py-1 rounded-lg border border-purple-200 dark:border-zinc-700 transition"
                      >
                        {isLoadingMediaList ? '🔄 Atualizando...' : '🔄 Atualizar'}
                      </button>
                      <button
                        type="button"
                        onClick={handleClearAllMedia}
                        disabled={isClearingMedia || isLoadingMediaList}
                        className="text-[11px] bg-red-50 hover:bg-red-100 dark:bg-red-950/50 dark:hover:bg-red-900/60 text-red-600 dark:text-red-400 font-bold px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900/60 transition flex items-center gap-1 shadow-xs active:scale-95"
                        title="Excluir todas as mídias salvas no histórico"
                      >
                        {isClearingMedia ? '⏳ Limpando...' : '🗑️ Limpar Todo Histórico'}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 max-h-72 overflow-y-auto p-1">
                    {uploadedMediaList.map((m) => {
                      const isDeletingThis = deletingMediaPath === m.path;
                      return (
                        <div
                          key={m.id || m.path}
                          className="group relative bg-white dark:bg-zinc-800/90 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 shadow-xs flex flex-col transition hover:border-purple-300 dark:hover:border-purple-700"
                        >
                          {/* Preview Area */}
                          <div className="relative aspect-video w-full bg-black flex items-center justify-center overflow-hidden">
                            {m.mediaType === 'video' ? (
                              <video src={m.url} className="w-full h-full object-cover" muted />
                            ) : (
                              <img src={m.url} alt={m.name} className="w-full h-full object-cover" />
                            )}

                            {/* Tipo */}
                            <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded text-[8px] font-bold bg-black/75 text-white backdrop-blur-xs z-10">
                              {m.mediaType === 'video' ? '🎥 Vídeo' : '🖼️ Img'}
                            </span>

                            {/* Botão de Excluir Direto no Card (Acesso rápido no Celular e PC) */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteMediaFile(m.path);
                              }}
                              disabled={isDeletingThis}
                              className="absolute top-1 right-1 p-1 rounded-full bg-red-600/90 hover:bg-red-700 text-white shadow-md active:scale-90 transition z-10"
                              title="Excluir esta mídia"
                            >
                              {isDeletingThis ? (
                                <span className="text-[10px] block animate-spin">⏳</span>
                              ) : (
                                <span className="text-[10px] block leading-none">🗑️</span>
                              )}
                            </button>

                            {/* Hover Overlay para Desktop */}
                            <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition hidden sm:flex flex-col items-center justify-center gap-1 p-2 z-20">
                              <button
                                type="button"
                                onClick={() => {
                                  setConvertedMediaResult({
                                    url: m.url,
                                    fileName: m.name,
                                    mediaType: m.mediaType,
                                    size: m.size
                                  });
                                }}
                                className="bg-white/20 hover:bg-white/30 text-white text-[10px] font-bold px-2 py-1 rounded-lg w-full flex items-center justify-center gap-1"
                              >
                                👁️ Visualizar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyPublicUrl(m.url)}
                                className="bg-purple-600 hover:bg-purple-700 text-white text-[10px] font-bold px-2 py-1 rounded-lg w-full flex items-center justify-center gap-1"
                              >
                                {copiedUrlState === m.url ? '✅ Copiado' : '📋 Copiar URL'}
                              </button>
                            </div>
                          </div>

                          {/* Footer Actions (Sempre visível no Mobile e Desktop) */}
                          <div className="p-1.5 bg-zinc-50 dark:bg-zinc-900/60 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => handleCopyPublicUrl(m.url)}
                              className="flex-1 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 font-bold text-[9px] py-1 px-1.5 rounded text-center truncate transition"
                              title={m.name}
                            >
                              {copiedUrlState === m.url ? '✅ Copiado' : '📋 Copiar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConvertedMediaResult({
                                  url: m.url,
                                  fileName: m.name,
                                  mediaType: m.mediaType,
                                  size: m.size
                                });
                              }}
                              className="bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold text-[9px] py-1 px-1.5 rounded transition"
                              title="Visualizar"
                            >
                              👁️
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMediaFile(m.path)}
                              disabled={isDeletingThis}
                              className="bg-red-100 hover:bg-red-200 dark:bg-red-950/60 text-red-600 dark:text-red-300 font-bold text-[9px] py-1 px-1.5 rounded transition"
                              title="Excluir mídia"
                            >
                              🗑️
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

            </div>


            {/* Tabela de Campanhas */}
            <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-sm border border-zinc-200 dark:border-zinc-800 overflow-hidden">
              <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex justify-between items-center">
                <h4 className="font-bold text-sm text-zinc-900 dark:text-white">Campanhas e Propagandas Cadastradas ({adsList.length})</h4>
                <button onClick={fetchAds} disabled={isLoadingAds} className="text-xs text-purple-600 hover:text-purple-700 font-bold flex items-center gap-1">
                  {isLoadingAds ? '🔄 Atualizando...' : '🔄 Recarregar'}
                </button>
              </div>

              {adsList.length === 0 ? (
                <div className="p-12 text-center text-zinc-500">
                  <p className="text-3xl mb-2">📢</p>
                  <p className="font-bold">Nenhum anúncio comercial cadastrado ainda.</p>
                  <p className="text-xs text-zinc-400 mt-1">Clique no botão acima para cadastrar a primeira campanha de propaganda monetizada.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 uppercase font-bold border-b border-zinc-200 dark:border-zinc-800">
                      <tr>
                        <th className="p-3.5">Mídia & Título</th>
                        <th className="p-3.5">Parceiro</th>
                        <th className="p-3.5">Formato</th>
                        <th className="p-3.5">Praça</th>
                        <th className="p-3.5">Vigência</th>
                        <th className="p-3.5">Valor Pago</th>
                        <th className="p-3.5">Performance</th>
                        <th className="p-3.5">Status</th>
                        <th className="p-3.5 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                      {adsList.map(ad => {
                        const isAdActive = ad.isActive !== false && (ad as any).active !== false;
                        const impressions = ad.impressionsCount || ad.viewsCount || 0;
                        const ctr = impressions > 0 ? ((ad.clicksCount || 0) / impressions * 100).toFixed(1) : '0.0';
                        return (
                          <tr key={ad.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30 transition">
                            <td className="p-3.5">
                              <div className="flex items-center gap-3">
                                <div className="w-12 h-12 rounded-xl bg-zinc-100 dark:bg-zinc-800 overflow-hidden shrink-0 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center">
                                  {ad.mediaType === 'video' ? (
                                    <video src={ad.mediaUrl} className="w-full h-full object-contain" muted />
                                  ) : (
                                    <img src={ad.mediaUrl} alt={ad.title} className="w-full h-full object-contain" />
                                  )}
                                </div>
                                <div className="min-w-0 max-w-xs">
                                  <p className="font-bold text-zinc-900 dark:text-white truncate">{ad.title}</p>
                                  {ad.description && <p className="text-[11px] text-zinc-500 truncate">{ad.description}</p>}
                                </div>
                              </div>
                            </td>
                            <td className="p-3.5 font-medium text-zinc-700 dark:text-zinc-300">
                              {ad.partnerName || (ad.partnerId && users[ad.partnerId]?.name) || 'Geral / AçaíFood'}
                            </td>
                            <td className="p-3.5">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                ad.placement === 'story' || ad.placement === 'home_story' ? 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300' :
                                ad.placement === 'banner' || ad.placement === 'home_banner' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300' :
                                'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              }`}>
                                {ad.placement === 'story' || ad.placement === 'home_story' ? '🟣 Stories' : ad.placement === 'banner' || ad.placement === 'home_banner' ? '🔵 Banner' : '🟢 Stories + Banner'}
                              </span>
                            </td>
                            <td className="p-3.5 text-zinc-600 dark:text-zinc-400 font-medium">
                              {ad.city === 'all' || ad.city === 'ALL' || !ad.city ? 'Todas as Cidades' : ad.city}
                            </td>
                            <td className="p-3.5 text-[11px] text-zinc-500 whitespace-nowrap">
                              {ad.startDate ? new Date(ad.startDate).toLocaleDateString('pt-BR') : '---'} até {ad.endDate ? new Date(ad.endDate).toLocaleDateString('pt-BR') : '---'}
                            </td>
                            <td className="p-3.5 font-bold text-emerald-600 dark:text-emerald-400">
                              {formatMoney(ad.pricePaid)}
                            </td>
                            <td className="p-3.5">
                              <div className="space-y-0.5">
                                <p className="text-zinc-700 dark:text-zinc-300 font-bold">👁️ {impressions} views</p>
                                <p className="text-[10px] text-zinc-500">🖱️ {ad.clicksCount || 0} cliques ({ctr}% CTR)</p>
                              </div>
                            </td>
                            <td className="p-3.5">
                              <button
                                onClick={() => handleToggleAdStatus(ad)}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition ${
                                  isAdActive 
                                    ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950 dark:text-emerald-300' 
                                    : 'bg-zinc-200 text-zinc-700 hover:bg-zinc-300 dark:bg-zinc-800 dark:text-zinc-400'
                                }`}
                              >
                                {isAdActive ? '🟢 Ativo' : '⏸️ Pausado'}
                              </button>
                            </td>
                            <td className="p-3.5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => {
                                    setEditingAd(ad);
                                    const plc = ad.placement === 'home_banner' ? 'banner' : ad.placement === 'home_story' ? 'story' : (ad.placement || 'both');
                                    setAdFormData({
                                      partnerId: ad.partnerId || '',
                                      partnerName: ad.partnerName || ad.advertiserName || '',
                                      title: ad.title || '',
                                      description: ad.description || '',
                                      mediaType: ad.mediaType || 'image',
                                      mediaUrl: ad.mediaUrl || '',
                                      targetUrl: ad.targetUrl || ad.targetValue || '',
                                      placement: plc,
                                      city: ad.city || 'all',
                                      startDate: ad.startDate || ad.startsAt || new Date().toISOString().slice(0, 10),
                                      endDate: ad.endDate || ad.endsAt || new Date().toISOString().slice(0, 10),
                                      pricePaid: ad.pricePaid || 0,
                                      active: isAdActive
                                    });
                                    setAdModalOpen(true);
                                  }}
                                  className="p-1.5 text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/50 rounded-lg transition"
                                  title="Editar Anúncio"
                                >
                                  ✏️
                                </button>
                                <button
                                  onClick={() => handleDeleteAd(ad.id)}
                                  className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition"
                                  title="Excluir Anúncio"
                                >
                                  🗑️
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'suporte' && (
          <div className="animate-in fade-in zoom-in-95 duration-200">
            <AdminSupportSection 
              orders={orders}
              users={users}
              initialSelectedUserId={selectedSupportUserId}
              onNavigateToAudit={(orderId, userId) => {
                setAuditSearchQuery(orderId || userId || '');
                setActiveTab('ocorrencias');
              }}
            />
          </div>
        )}

        {activeTab === 'saques' && (
          <div className="animate-in fade-in zoom-in-95 duration-200">
            <AdminWithdrawalsSection 
              showToast={showToast}
              showRevenueCards={false}
              totalOwedAllPartners={totalOwedAllPartners}
              pendingPayoutsByCity={pendingPayoutsByCity}
              partnersWithPendingPayouts={partnersWithPendingPayouts}
              pagarTodosParceiros={showLegacy ? pagarTodosParceiros : undefined}
              isPayingAll={isPayingAll}
              payAllProgress={payAllProgress}
              totalVolume={currentVolumeTotal}
              appRevenue={currentAppRevenue}
              appRevenueGross={Number((localStats as any).comissaoBruta ?? 0)}
              onRefreshAll={async () => {
                fetchAdminBalances();
                if (store.currentUser?.id && typeof store.fetchOrders === 'function') {
                  await store.fetchOrders(store.currentUser.id, true);
                }
                if (typeof store.fetchAllUsers === 'function') {
                  await store.fetchAllUsers(true);
                }
              }}
            />
          </div>
        )}

        {showLegacy && activeTab === 'conciliacao' && (
          <AdminReconciliationSection />
        )}

        {/* R56: Sistemas de Parceiros Afiliados e Sócios Investidores */}
        {activeTab === 'afiliados' && (
          <AdminAffiliatesTab />
        )}

        {activeTab === 'socios' && (
          <AdminProfitSharingTab />
        )}

        {/* R50: blocos da antiga aba Conformidade, cada um na sua subaba */}
        {activeTab === 'subcontas' && (
          <>
            <AdminComplianceSection showToast={showToast} showLegacy={showLegacy} view="subcontas" />
            <AdminDocumentIssuesSection />
            <AdminAccountLinksSection show="links" />
          </>
        )}
        {activeTab === 'repasses' && (
          <AdminComplianceSection showToast={showToast} showLegacy={showLegacy} view="repasses" />
        )}
        {activeTab === 'conta' && (
          <AdminComplianceSection showToast={showToast} showLegacy={showLegacy} view="conta" />
        )}
        {activeTab === 'pagamentos' && (
          <AdminComplianceSection showToast={showToast} showLegacy={showLegacy} view="pagamentos" />
        )}
        {activeTab === 'auditoria' && (
          <>
            <AdminComplianceSection showToast={showToast} showLegacy={showLegacy} view="auditoria" />
            <AdminAccountLinksSection show="logs" />
          </>
        )}

      </main>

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

      {adModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-[200] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-purple-900 text-white p-5 flex justify-between items-center shrink-0">
              <h3 className="font-bold text-lg flex items-center gap-2">
                <span>📢</span> {editingAd ? 'Editar Comercial / Propaganda' : 'Novo Comercial / Propaganda'}
              </h3>
              <button onClick={() => setAdModalOpen(false)} className="text-white hover:text-red-300 font-bold text-2xl leading-none">&times;</button>
            </div>

            <form onSubmit={handleSaveAd} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              <div>
                <label className="block text-zinc-600 dark:text-zinc-400 font-bold uppercase mb-1">Título do Anúncio *</label>
                <input
                  type="text"
                  placeholder="Ex: Super Promoção de Açaí Especial"
                  value={adFormData.title}
                  onChange={e => setAdFormData({...adFormData, title: e.target.value})}
                  className="w-full border dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-2.5 text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  required
                />
              </div>

              <div>
                <label className="block text-zinc-600 dark:text-zinc-400 font-bold uppercase mb-1">Texto de Apoio / Descrição</label>
                <input
                  type="text"
                  placeholder="Ex: Peça 2L e ganhe taxa reduzida hoje!"
                  value={adFormData.description}
                  onChange={e => setAdFormData({...adFormData, description: e.target.value})}
                  className="w-full border dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-2.5 text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-600 dark:text-zinc-400 font-bold uppercase mb-1">Formato</label>
                  <select
                    value={adFormData.placement}
                    onChange={e => setAdFormData({...adFormData, placement: e.target.value as any})}
                    className="w-full border dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-2.5 text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  >
                    <option value="both">🟢 Ambos (Stories + Banner)</option>
                    <option value="story">🟣 Stories no Topo</option>
                    <option value="banner">🔵 Banner Carrossel</option>
                  </select>
                </div>
                <div>
                  <label className="block text-zinc-600 dark:text-zinc-400 font-bold uppercase mb-1">Tipo de Mídia</label>
                  <select
                    value={adFormData.mediaType}
                    onChange={e => setAdFormData({...adFormData, mediaType: e.target.value as any})}
                    className="w-full border dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-2.5 text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  >
                    <option value="image">🖼️ Imagem (PNG/JPG/WebP)</option>
                    <option value="video">🎥 Vídeo Curto (MP4)</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-zinc-600 dark:text-zinc-400 font-bold uppercase">
                    URL da Mídia (Imagem ou Vídeo) *
                  </label>
                  <label className="cursor-pointer text-[11px] font-bold text-purple-600 hover:text-purple-700 dark:text-purple-400 flex items-center gap-1 bg-purple-50 dark:bg-purple-950/60 px-2.5 py-1 rounded-lg border border-purple-200 dark:border-purple-800 transition">
                    {isUploadingInModal ? (
                      <span className="animate-spin">🔄 Enviando...</span>
                    ) : (
                      <>
                        <span>📁</span>
                        <span>Fazer Upload / Converter</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*,video/*"
                      disabled={isUploadingInModal}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadFile(f, true);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                <div className="relative">
                  <input
                    type="url"
                    placeholder="https://... ou faça upload pelo botão acima"
                    value={adFormData.mediaUrl}
                    onChange={e => setAdFormData({...adFormData, mediaUrl: e.target.value})}
                    className="w-full border dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-2.5 text-xs outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                    required
                  />
                  {adFormData.mediaUrl && (
                    <button
                      type="button"
                      onClick={() => handleCopyPublicUrl(adFormData.mediaUrl)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                      title="Copiar URL"
                    >
                      {copiedUrlState === adFormData.mediaUrl ? '✅' : '📋'}
                    </button>
                  )}
                </div>

                {/* Mini Live Preview no Modal */}
                {adFormData.mediaUrl && (
                  <div className="mt-2 p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 flex items-center gap-3">
                    <div className="w-16 h-16 rounded-lg bg-black overflow-hidden shrink-0 flex items-center justify-center">
                      {adFormData.mediaType === 'video' ? (
                        <video src={adFormData.mediaUrl} controls className="w-full h-full object-contain" />
                      ) : (
                        <img src={adFormData.mediaUrl} alt="Preview" className="w-full h-full object-contain" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-zinc-800 dark:text-zinc-200 truncate">Pré-visualização da Mídia</p>
                      <p className="text-[10px] text-zinc-500 font-mono truncate">{adFormData.mediaUrl}</p>
                      <span className="inline-block mt-0.5 px-2 py-0.5 rounded text-[9px] font-bold bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
                        {adFormData.mediaType === 'video' ? '🎥 Formato Vídeo' : '🖼️ Formato Imagem'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-600 dark:text-zinc-400 font-bold uppercase mb-1">Parceiro Anunciante</label>
                  <select
                    value={adFormData.partnerId}
                    onChange={e => {
                      const selId = e.target.value;
                      const partner = users[selId];
                      setAdFormData({
                        ...adFormData,
                        partnerId: selId,
                        partnerName: partner ? partner.name : ''
                      });
                    }}
                    className="w-full border dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-2.5 text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  >
                    <option value="">Anunciante Geral / AçaíFood</option>
                    {partnerList.map((p: any) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.role})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-zinc-600 dark:text-zinc-400 font-bold uppercase mb-1">Praça / Cidade</label>
                  <select
                    value={adFormData.city}
                    onChange={e => setAdFormData({...adFormData, city: e.target.value})}
                    className="w-full border dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-2.5 text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  >
                    <option value="all">Todas as Cidades</option>
                    {cities.map((c: City) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-zinc-600 dark:text-zinc-400 font-bold uppercase mb-1">Link de Destino / Ação</label>
                <input
                  type="text"
                  placeholder="Ex: https://instagram.com/sualoja ou /?loja=ID_DA_LOJA"
                  value={adFormData.targetUrl}
                  onChange={e => setAdFormData({...adFormData, targetUrl: e.target.value})}
                  className="w-full border dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-2.5 text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-zinc-600 dark:text-zinc-400 font-bold uppercase mb-1">Data Início</label>
                  <input
                    type="date"
                    value={adFormData.startDate}
                    onChange={e => setAdFormData({...adFormData, startDate: e.target.value})}
                    className="w-full border dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-2.5 text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-zinc-600 dark:text-zinc-400 font-bold uppercase mb-1">Data Fim</label>
                  <input
                    type="date"
                    value={adFormData.endDate}
                    onChange={e => setAdFormData({...adFormData, endDate: e.target.value})}
                    className="w-full border dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-2.5 text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-zinc-600 dark:text-zinc-400 font-bold uppercase mb-1">Valor Pago (R$)</label>
                  <input
                    type="number"
                    step="1"
                    value={adFormData.pricePaid}
                    onChange={e => setAdFormData({...adFormData, pricePaid: Number(e.target.value)})}
                    className="w-full border dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-2.5 text-xs outline-none focus:ring-2 focus:ring-purple-500 font-medium"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  id="adActiveCheck"
                  checked={adFormData.active}
                  onChange={e => setAdFormData({...adFormData, active: e.target.checked})}
                  className="w-4 h-4 accent-purple-600"
                />
                <label htmlFor="adActiveCheck" className="text-zinc-800 dark:text-zinc-200 font-bold cursor-pointer">
                  Campanha Ativa imediatamente na Plataforma
                </label>
              </div>

              <div className="p-4 bg-zinc-50 dark:bg-zinc-900/50 flex justify-end gap-3 border-t border-zinc-200 dark:border-zinc-800 pt-4 -mx-6 -mb-6">
                <button
                  type="button"
                  onClick={() => setAdModalOpen(false)}
                  className="px-4 py-2.5 text-zinc-600 bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 rounded-xl font-bold transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingAd}
                  className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded-xl font-bold transition shadow-sm flex items-center gap-2"
                >
                  {isSavingAd ? 'Salvando...' : editingAd ? 'Salvar Alterações' : 'Criar Campanha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedAuditOrder && (
        <div className="fixed inset-0 bg-black/70 z-[250] flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col my-auto border border-zinc-200 dark:border-zinc-800">
            {/* Cabeçalho */}
            <div className="bg-zinc-900 text-white p-5 flex justify-between items-center shrink-0 border-b border-zinc-800">
              <div className="flex items-center gap-3">
                <span className="p-2 bg-purple-900/60 text-purple-400 rounded-xl">
                  <ShieldCheck size={22} />
                </span>
                <div>
                  <h3 className="font-bold text-lg text-white flex items-center gap-2">
                    Ficha de Auditoria do Pedido #{getOrderShortCode(selectedAuditOrder.id, selectedAuditOrder.orderNumber)}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    ID Completo: <span className="font-mono">{selectedAuditOrder.id}</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handlePrintAuditOrderA4(selectedAuditOrder)}
                  className="bg-zinc-800 hover:bg-zinc-700 text-white text-xs px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition"
                >
                  <Printer size={14} /> Imprimir Ficha A4
                </button>
                <button
                  onClick={() => setSelectedAuditOrder(null)}
                  className="text-zinc-400 hover:text-white font-bold text-2xl leading-none p-1"
                >
                  &times;
                </button>
              </div>
            </div>

            {/* Conteúdo com Scroll */}
            <div className="p-5 sm:p-6 space-y-6 overflow-y-auto max-h-[80vh] text-xs">
              {/* Badges de Status, Tipo, Horário de Criação e Duplo PIN */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-zinc-50 dark:bg-zinc-800/50 p-4 rounded-xl border border-zinc-100 dark:border-zinc-800">
                <div>
                  <span className="text-[10px] text-zinc-500 font-bold uppercase block">Status Atual</span>
                  <span className="font-bold text-sm text-zinc-900 dark:text-white uppercase">
                    {({
                      aguardando_pagamento: '💳 Aguardando Pagamento',
                      pendente: '✅ Pago • Aguardando Loja',
                      preparo: '👨‍🍳 Em Preparo',
                      pronto: '📦 Pronto (Retirada)',
                      em_rota: '🛵 Em Rota',
                      aguardando_cliente: '📍 Aguardando PIN',
                      entregue: '✅ Entregue',
                      arquivado: '✅ Concluído',
                      cancelado: '❌ Cancelado'
                    } as Record<string, string>)[selectedAuditOrder.status] || selectedAuditOrder.status}
                  </span>
                  {selectedAuditOrder.asaasChargeStatus && (
                    <span className="block text-[10px] text-zinc-500 font-mono mt-0.5">
                      Cobrança DB: {selectedAuditOrder.asaasChargeStatus}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-[10px] text-zinc-500 font-bold uppercase block">Tipo de Pedido</span>
                  <span className="font-bold text-sm text-purple-600 dark:text-purple-400">
                    {selectedAuditOrder.type || 'B2C'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-zinc-500 font-bold uppercase block">Data de Criação</span>
                  <span className="font-bold text-xs text-zinc-800 dark:text-zinc-200">
                    {selectedAuditOrder.createdAt ? new Date(selectedAuditOrder.createdAt).toLocaleDateString('pt-BR') : '---'} às {safeTime(selectedAuditOrder.createdAt) || '--:--'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold uppercase block">PIN Retirada</span>
                  <span className="font-mono font-black text-sm bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded inline-block">
                    {selectedAuditOrder.pickupPin || (selectedAuditOrder as any).pickup_pin || '---'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-purple-600 dark:text-purple-400 font-bold uppercase block">PIN Entrega</span>
                  <span className="font-mono font-black text-sm bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded inline-block">
                    {selectedAuditOrder.deliveryPin || 'Sem PIN'}
                  </span>
                </div>
              </div>

              {/* Grid 3 Atores: QUEM PEDIU, DE ONDE SAIU, QUEM ENTREGOU */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* QUEM PEDIU (Cliente) */}
                <div className="bg-blue-50/50 dark:bg-blue-950/20 p-4 rounded-xl border border-blue-100 dark:border-blue-900/40 space-y-2">
                  <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-400 font-bold text-xs">
                    <UserIcon size={14} /> QUEM PEDIU (Cliente)
                  </div>
                  <p className="font-bold text-sm text-zinc-900 dark:text-white">
                    {selectedAuditOrder.clienteNome || (selectedAuditOrder.clienteId && users[selectedAuditOrder.clienteId]?.name) || 'Cliente Final'}
                  </p>
                  {(selectedAuditOrder.clienteTelefone || (selectedAuditOrder.clienteId && (users[selectedAuditOrder.clienteId]?.telefone || (users[selectedAuditOrder.clienteId] as any)?.phone))) && (
                    <p className="text-zinc-600 dark:text-zinc-400 font-mono">
                      📞 {selectedAuditOrder.clienteTelefone || (selectedAuditOrder.clienteId && (users[selectedAuditOrder.clienteId]?.telefone || (users[selectedAuditOrder.clienteId] as any)?.phone))}
                    </p>
                  )}
                  <p className="text-zinc-600 dark:text-zinc-400">
                    📍 <strong>Entrega:</strong> {selectedAuditOrder.deliveryAddress || (selectedAuditOrder.destinoId && users[selectedAuditOrder.destinoId]?.endereco) || 'Endereço não informado'}
                  </p>
                  {(selectedAuditOrder.deliveryReference || (selectedAuditOrder.destinoId && users[selectedAuditOrder.destinoId]?.bairro)) && (
                    <p className="text-zinc-500 text-[11px]">
                      🏷️ <strong>Ref:</strong> {selectedAuditOrder.deliveryReference || (selectedAuditOrder.destinoId && users[selectedAuditOrder.destinoId]?.bairro)}
                    </p>
                  )}
                  {selectedAuditOrder.deliveryLat && selectedAuditOrder.deliveryLng && (
                    <p className="text-[10px] text-zinc-400 font-mono">
                      GPS: {selectedAuditOrder.deliveryLat.toFixed(5)}, {selectedAuditOrder.deliveryLng.toFixed(5)}
                    </p>
                  )}
                </div>

                {/* DE ONDE SAIU (Origem / Loja) */}
                <div className="bg-emerald-50/50 dark:bg-emerald-950/20 p-4 rounded-xl border border-emerald-100 dark:border-emerald-900/40 space-y-2">
                  <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-bold text-xs">
                    🏪 DE ONDE SAIU (Origem)
                  </div>
                  <p className="font-bold text-sm text-zinc-900 dark:text-white">
                    {selectedAuditOrder.lojaNome || (selectedAuditOrder.lojaId && users[selectedAuditOrder.lojaId]?.name) || 'Batedeira/Loja'}
                  </p>
                  {(selectedAuditOrder.lojaId && (users[selectedAuditOrder.lojaId]?.telefone || (users[selectedAuditOrder.lojaId] as any)?.phone)) && (
                    <p className="text-zinc-600 dark:text-zinc-400 font-mono">
                      📞 {users[selectedAuditOrder.lojaId]?.telefone || (users[selectedAuditOrder.lojaId] as any)?.phone}
                    </p>
                  )}
                  <p className="text-zinc-600 dark:text-zinc-400">
                    📍 <strong>Endereço:</strong> {(selectedAuditOrder.lojaId && users[selectedAuditOrder.lojaId]?.endereco) || 'Endereço da loja'}
                  </p>
                  <p className="text-zinc-500 text-[11px]">
                    🏙️ <strong>Praça:</strong> {(selectedAuditOrder.lojaId && users[selectedAuditOrder.lojaId]?.cidade) || (selectedAuditOrder as any).cidadeOrigem || 'Belém'}
                  </p>
                </div>

                {/* QUEM LEVOU (Entregador / Motorista) */}
                <div className="bg-amber-50/50 dark:bg-amber-950/20 p-4 rounded-xl border border-amber-100 dark:border-amber-900/40 space-y-2">
                  <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-bold text-xs">
                    🛵 QUEM LEVOU (Entregador)
                  </div>
                  {selectedAuditOrder.motoristaId ? (
                    <>
                      <p className="font-bold text-sm text-zinc-900 dark:text-white">
                        {selectedAuditOrder.motoristaNome || (selectedAuditOrder.motoristaId && users[selectedAuditOrder.motoristaId]?.name) || 'Entregador'}
                      </p>
                      <p className="text-zinc-600 dark:text-zinc-400 font-mono">
                        📞 {(selectedAuditOrder.motoristaId && (users[selectedAuditOrder.motoristaId]?.telefone || (users[selectedAuditOrder.motoristaId] as any)?.phone)) || 'Sem telefone'}
                      </p>
                      <p className="text-zinc-600 dark:text-zinc-400">
                        🚗 <strong>Veículo:</strong> {(selectedAuditOrder.motoristaId && users[selectedAuditOrder.motoristaId]?.veiculo) || 'Moto'}
                      </p>
                      {(selectedAuditOrder.motoristaId && users[selectedAuditOrder.motoristaId]?.pixKey) && (
                        <p className="text-zinc-500 text-[11px] font-mono">
                          🔑 <strong>Pix:</strong> {users[selectedAuditOrder.motoristaId]?.pixKey}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-zinc-400 italic py-2">Nenhum entregador assumiu este pedido.</p>
                  )}
                </div>
              </div>

              {/* LINHA DO TEMPO & RASTREABILIDADE */}
              <div className="bg-zinc-50 dark:bg-zinc-800/50 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-3">
                <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                  <Clock size={16} className="text-purple-600" /> Linha do Tempo e Auditoria de Horários
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-center">
                  <div className="p-2.5 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <span className="text-[10px] text-zinc-500 uppercase font-bold block">1. Criado</span>
                    <span className="font-bold text-xs text-zinc-800 dark:text-zinc-200">{safeTime(selectedAuditOrder.createdAt) || '---'}</span>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <span className="text-[10px] text-emerald-600 uppercase font-bold block">2. Pago</span>
                    <span className="font-bold text-xs text-emerald-700 dark:text-emerald-300">
                      {selectedAuditOrder.paidAt ? (safeTime(selectedAuditOrder.paidAt) || 'Sim') : (selectedAuditOrder.status === 'aguardando_pagamento' ? 'Não pago' : '---')}
                    </span>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <span className="text-[10px] text-purple-600 uppercase font-bold block">3. Aceito</span>
                    <span className="font-bold text-xs text-purple-700 dark:text-purple-300">{safeTime(selectedAuditOrder.acceptedAt) || '---'}</span>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <span className="text-[10px] text-orange-600 uppercase font-bold block">4. Pronto</span>
                    <span className="font-bold text-xs text-orange-700 dark:text-orange-300">{safeTime(selectedAuditOrder.readyAt) || '---'}</span>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <span className="text-[10px] text-blue-600 uppercase font-bold block">5. Coletado</span>
                    <span className="font-bold text-xs text-blue-700 dark:text-blue-300">{safeTime(selectedAuditOrder.pickedUpAt) || '---'}</span>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <span className="text-[10px] text-teal-600 uppercase font-bold block">6. Chegou</span>
                    <span className="font-bold text-xs text-teal-700 dark:text-teal-300">{safeTime(selectedAuditOrder.deliveredAt) || '---'}</span>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <span className="text-[10px] text-emerald-600 uppercase font-bold block">7. Concluído</span>
                    <span className="font-bold text-xs text-emerald-700 dark:text-emerald-300">{safeTime(selectedAuditOrder.receivedAt) || '---'}</span>
                  </div>
                </div>
                {(selectedAuditOrder.cancelledAt || selectedAuditOrder.cancellationReason || selectedAuditOrder.asaasRefundStatus || selectedAuditOrder.refundValue) && (
                  <div className="pt-2 border-t border-zinc-200 dark:border-zinc-700 space-y-1.5">
                    {selectedAuditOrder.cancellationReason && (
                      <p className="text-[11px] text-red-700 dark:text-red-300">
                        <strong>Cancelamento:</strong> {selectedAuditOrder.cancellationReason}
                        {selectedAuditOrder.cancelledAt && ` (${new Date(selectedAuditOrder.cancelledAt).toLocaleString('pt-BR')})`}
                      </p>
                    )}
                    <RefundInfo order={selectedAuditOrder} viewer="admin" />
                  </div>
                )}
              </div>

              {/* Itens do Pedido */}
              {selectedAuditOrder.items && selectedAuditOrder.items.length > 0 && (
                <div className="bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                  <h4 className="font-bold text-zinc-900 dark:text-white">
                    📦 Itens do Pedido ({selectedAuditOrder.items.length})
                  </h4>
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {selectedAuditOrder.items.map((item: any, idx: number) => (
                      <div key={idx} className="py-2 flex justify-between items-center">
                        <div>
                          <p className="font-bold text-zinc-800 dark:text-zinc-200">{item.name || item.titulo || 'Item do Pedido'}</p>
                          <p className="text-[11px] text-zinc-500">Qtd: {item.quantity || 1} {item.litros ? `(${item.litros}L)` : ''}</p>
                        </div>
                        <div className="font-bold text-zinc-900 dark:text-white">
                          {formatMoney((item.price || item.preco || 0) * (item.quantity || 1))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Decomposição Financeira do Pedido */}
              {(() => {
                const dyn = getDynamicTaxes(selectedAuditOrder);
                const paySt = getClientPaymentStatus(selectedAuditOrder);
                const isColeta = selectedAuditOrder.type === 'COLETA';
                const totalPaid = dyn.totalCliente ?? ((isColeta ? 0 : (selectedAuditOrder.valor || 0)) + (dyn.freteCliente || 0));
                const hasSubsidy = (dyn.freteSubsidioLoja || 0) > 0.005;
                const sellerName = selectedAuditOrder.type === 'B2B' ? 'Fornecedor' : 'Loja';
                const sellerNet = selectedAuditOrder.type === 'B2B' ? dyn.repasseForn : isColeta ? 0 : dyn.repasseLoja;
                const appGross = Number(((dyn.platVenda || 0) + (dyn.platEntrega || 0)).toFixed(2));
                const splitSum = Number(((sellerNet || 0) + (dyn.repasseMoto || 0) + (dyn.platLiquida || 0) + (dyn.asaasTotal || 0)).toFixed(2));
                const matchesTotal = Math.abs(splitSum - totalPaid) <= 0.02;

                return (
                  <div className="bg-purple-50/50 dark:bg-purple-950/20 p-4 rounded-xl border border-purple-200 dark:border-purple-900/40 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-purple-900 dark:text-purple-300 flex items-center gap-1.5">
                        <DollarSign size={16} /> Decomposição Financeira e Repasses
                      </h4>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        dyn.fromSnapshot
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                      }`}>
                        {dyn.fromSnapshot ? 'Snapshot oficial do pagamento' : 'Estimativa (sem snapshot)'}
                      </span>
                    </div>

                    {/* Bloco 1: O que o Cliente Pagou (Entrada) */}
                    <div className={`p-3.5 rounded-xl border-2 ${
                      paySt.tone === 'emerald'
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-800/70'
                        : paySt.tone === 'amber'
                          ? 'bg-amber-50/80 dark:bg-amber-950/35 border-amber-300 dark:border-amber-800/70'
                          : 'bg-zinc-100/80 dark:bg-zinc-800/60 border-zinc-300 dark:border-zinc-700'
                    }`}>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <span className={`text-[10px] uppercase font-extrabold tracking-wide block ${
                            paySt.tone === 'emerald'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : paySt.tone === 'amber'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-zinc-600 dark:text-zinc-400'
                          }`}>
                            1. {paySt.fullLabel}
                          </span>
                          <p className="text-[11px] text-zinc-700 dark:text-zinc-300">
                            {isColeta ? (
                              <>Taxa de coleta (frete): <strong className="text-zinc-900 dark:text-white">{formatMoney(dyn.freteCliente)}</strong></>
                            ) : (
                              <>
                                Produtos: <strong className="text-zinc-900 dark:text-white">{formatMoney(selectedAuditOrder.valor)}</strong>
                                {' + '}
                                Frete pago pelo cliente: <strong className="text-blue-700 dark:text-blue-300">{formatMoney(dyn.freteCliente)}</strong>
                                {' = '}
                                <strong className="text-zinc-900 dark:text-white">{formatMoney(totalPaid)}</strong>
                              </>
                            )}
                          </p>
                          {!isColeta && (
                            <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                              {hasSubsidy ? (
                                <>
                                  Frete total da corrida: <strong className="text-zinc-700 dark:text-zinc-200">{formatMoney(dyn.entregaTotal)}</strong>
                                  {' — '}cliente pagou <strong className="text-zinc-700 dark:text-zinc-200">{formatMoney(dyn.freteCliente)}</strong>
                                  {' e '}
                                  <strong className="text-cyan-700 dark:text-cyan-400">{sellerName} subsidiou {formatMoney(dyn.freteSubsidioLoja)}</strong>
                                  {' '}(abatido do repasse do vendedor).
                                </>
                              ) : (
                                <>
                                  Frete total da corrida: <strong className="text-zinc-700 dark:text-zinc-200">{formatMoney(dyn.entregaTotal)}</strong> (100% pago pelo cliente, sem subsídio da {sellerName.toLowerCase()}).
                                </>
                              )}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          <span className={`text-xl font-black whitespace-nowrap ${
                            paySt.tone === 'emerald'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : paySt.tone === 'amber'
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-zinc-800 dark:text-zinc-200'
                          }`}>
                            {formatMoney(totalPaid)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Bloco 2: Para onde foi o valor pago (Divisão / Split) */}
                    <div className="space-y-2">
                      <span className="text-[10px] text-purple-800 dark:text-purple-300 uppercase font-extrabold tracking-wide block">
                        2. Para onde foi esse valor (Divisão / Split)
                      </span>
                      <div className={`grid grid-cols-1 ${isColeta ? 'sm:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-4'} gap-2.5`}>
                        {!isColeta && (
                          <div className="p-3 bg-white dark:bg-zinc-900 rounded-lg border border-emerald-200 dark:border-emerald-900/50 space-y-1">
                            <span className="text-[10px] text-emerald-700 dark:text-emerald-400 uppercase font-bold block">
                              Repasse {sellerName}
                            </span>
                            <span className="font-black text-base text-emerald-600 dark:text-emerald-400 block">
                              {formatMoney(sellerNet)}
                            </span>
                            <p className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug pt-1 border-t border-zinc-100 dark:border-zinc-800">
                              Produtos {formatMoney(selectedAuditOrder.valor)}
                              {' − '}Taxa venda{dyn.pctVenda !== null ? ` (${dyn.pctVenda}%)` : ''} {formatMoney(dyn.platVenda)}
                              {hasSubsidy ? ` − Subsídio frete ${formatMoney(dyn.freteSubsidioLoja)}` : ''}
                              {dyn.asaasVendedor > 0 ? ` − Asaas ${formatMoney(dyn.asaasVendedor)}` : ''}
                            </p>
                          </div>
                        )}

                        <div className="p-3 bg-white dark:bg-zinc-900 rounded-lg border border-amber-200 dark:border-amber-900/50 space-y-1">
                          <span className="text-[10px] text-amber-700 dark:text-amber-400 uppercase font-bold block">
                            Repasse Entregador
                          </span>
                          <span className="font-black text-base text-amber-600 dark:text-amber-400 block">
                            {formatMoney(dyn.repasseMoto)}
                          </span>
                          <p className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug pt-1 border-t border-zinc-100 dark:border-zinc-800">
                            Frete total {formatMoney(dyn.entregaTotal)}
                            {' − '}Taxa frete{dyn.pctFrete !== null ? ` (${dyn.pctFrete}%)` : ''} {formatMoney(dyn.platEntrega)}
                            {dyn.asaasEntregador > 0 ? ` − Asaas ${formatMoney(dyn.asaasEntregador)}` : ''}
                          </p>
                        </div>

                        <div className="p-3 bg-white dark:bg-zinc-900 rounded-lg border border-purple-200 dark:border-purple-900/50 space-y-1">
                          <span className="text-[10px] text-purple-700 dark:text-purple-400 uppercase font-bold block">
                            Receita Líquida App
                          </span>
                          <span className="font-black text-base text-purple-700 dark:text-purple-300 block">
                            {formatMoney(dyn.platLiquida)}
                          </span>
                          <p className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug pt-1 border-t border-zinc-100 dark:border-zinc-800">
                            Comissão bruta {formatMoney(appGross)}
                            {!isColeta ? ` (venda ${formatMoney(dyn.platVenda)} + frete ${formatMoney(dyn.platEntrega)})` : ''}
                            {dyn.asaasPlataforma > 0 ? ` − Asaas ${formatMoney(dyn.asaasPlataforma)}` : ''}
                          </p>
                        </div>

                        <div className="p-3 bg-white dark:bg-zinc-900 rounded-lg border border-red-200 dark:border-red-900/50 space-y-1">
                          <span className="text-[10px] text-red-700 dark:text-red-400 uppercase font-bold block">
                            Tarifa Pix Asaas
                          </span>
                          <span className="font-black text-base text-red-600 dark:text-red-400 block">
                            {formatMoney(dyn.asaasTotal)}
                          </span>
                          <p className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug pt-1 border-t border-zinc-100 dark:border-zinc-800">
                            {dyn.asaasTotal > 0 ? (
                              dyn.asaasVendedor > 0 || dyn.asaasEntregador > 0 ? (
                                <>Rateio: {sellerName} {formatMoney(dyn.asaasVendedor)} • Entreg. {formatMoney(dyn.asaasEntregador)} • App {formatMoney(dyn.asaasPlataforma)}</>
                              ) : (
                                <>Paga integralmente pela plataforma ({formatMoney(dyn.asaasPlataforma)})</>
                              )
                            ) : (
                              <>Sem tarifa Asaas registrada neste pedido</>
                            )}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Bloco 3: Conferência / Prova Real da Conta */}
                    <div className="bg-white/80 dark:bg-zinc-900/80 px-3 py-2 rounded-lg border border-purple-200/70 dark:border-purple-900/40 text-[10px] text-zinc-600 dark:text-zinc-300 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <strong className={matchesTotal ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                          {matchesTotal ? '✅ Conta fechada:' : 'ℹ️ Conferência:'}
                        </strong>{' '}
                        {!isColeta && <>{formatMoney(sellerNet)} ({sellerName}) + </>}
                        {formatMoney(dyn.repasseMoto)} (Entregador) + {formatMoney(dyn.platLiquida)} (Líq. App) + {formatMoney(dyn.asaasTotal)} (Asaas)
                        {' = '}
                        <strong className="text-zinc-900 dark:text-white">{formatMoney(splitSum)}</strong>
                      </span>
                      {!dyn.fromSnapshot && (
                        <span className="text-amber-600 dark:text-amber-400">
                          Pedido sem valores gravados no pagamento: estimativa pelas taxas atuais.
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Detalhes de Integração Asaas */}
              {selectedAuditOrder.asaasPaymentId && (
                <div className="text-[11px] bg-zinc-100 dark:bg-zinc-800/60 p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 flex items-center justify-between">
                  <span className="text-zinc-600 dark:text-zinc-400 font-medium">ID da Cobrança / PIX Asaas:</span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-white">{selectedAuditOrder.asaasPaymentId}</span>
                </div>
              )}

              {/* Raio-X em Tempo Real (Asaas + Estornos + Suporte — Somente Leitura) */}
              <AdminOrderAsaasXray
                orderId={selectedAuditOrder.id}
                asaasPaymentId={selectedAuditOrder.asaasPaymentId}
              />
            </div>

            {/* Rodapé com Botões de Ação */}
            <div className="p-4 bg-zinc-50 dark:bg-zinc-900/80 flex flex-wrap justify-between items-center gap-3 border-t border-zinc-200 dark:border-zinc-800">
              <button
                onClick={() => {
                  const o = selectedAuditOrder;
                  const resolved = resolveOrderMapModalData(o, store.users, store.currentUser, {
                    isRadar: false,
                    includeCurrentDriver: false,
                    defaultVehicle: o.type === 'B2C' ? 'Moto' : 'Caminhão',
                  });
                  setMapModal({ open: true, ...resolved });
                }}
                className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <Navigation size={14} /> Ver Rota no Mapa
              </button>

              <button
                onClick={() => setSelectedAuditOrder(null)}
                className="px-5 py-2.5 bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 rounded-xl font-bold text-xs transition"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {ratesModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-[200] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-purple-900 text-white p-5 flex justify-between items-center shrink-0">
                <h3 className="font-bold text-lg flex items-center gap-2">
                    ⚙️ Configuração do Triplo Split {selectedCityForRates ? `— ${selectedCityForRates.name}` : '(Padrão Geral)'}
                </h3>
                <button onClick={() => setRatesModalOpen(false)} className="text-white hover:text-red-300 font-bold text-2xl leading-none">&times;</button>
            </div>
            
            <div className="p-6 space-y-6 overflow-y-auto">
              <div className="border-b border-zinc-200 dark:border-zinc-800 pb-4">
                  <h4 className="font-bold text-zinc-700 dark:text-zinc-200 mb-3 flex items-center gap-2"><span>🛵</span> B2C (Açaí Pronto - Motoboy)</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div><label className="text-[10px] uppercase text-zinc-500 font-bold">App na Venda (%)</label><input type="number" value={localRates?.b2c_plat ?? 10} onChange={e => setLocalRates({...localRates, b2c_plat: Number(e.target.value)})} className="w-full border dark:border-zinc-700 bg-transparent rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"/></div>
                      <div>
                        <label className="text-[10px] uppercase text-zinc-500 font-bold">Modalidade</label>
                        <select value={localRates?.courier_payment_mode || 'KM'} onChange={e => {
                          const mode = e.target.value as 'KM' | 'FIXED' | 'MIN_KM';
                          if (mode === 'MIN_KM') { setLocalRates({...localRates, courier_payment_mode: mode}); return; }
                          const fee = mode === 'FIXED' ? (localRates?.courier_fixed_fee ?? localRates?.b2c_km ?? 8) : (localRates?.b2c_km ?? 2);
                          setLocalRates({...localRates, courier_payment_mode: mode, courier_fixed_fee: fee, b2c_km: fee});
                        }} className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500">
                          <option value="KM" className="bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">Por KM</option>
                          <option value="FIXED" className="bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">Valor Fixo</option>
                          <option value="MIN_KM" className="bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">Mínima + km</option>
                        </select>
                      </div>
                      <div className={localRates?.courier_payment_mode === 'MIN_KM' ? 'hidden' : ''}>
                        <label className="text-[10px] uppercase text-zinc-500 font-bold">{localRates?.courier_payment_mode === 'FIXED' ? 'Frete Fixo (R$)' : 'Valor por KM (R$)'}</label>
                        <input type="number" step="0.1" value={localRates?.courier_payment_mode === 'FIXED' ? (localRates?.courier_fixed_fee ?? 8) : (localRates?.b2c_km ?? 2)} onChange={e => {
                          const val = Number(e.target.value);
                          if (localRates?.courier_payment_mode === 'FIXED') {
                            setLocalRates({...localRates, courier_fixed_fee: val, b2c_km: val});
                          } else {
                            setLocalRates({...localRates, b2c_km: val});
                          }
                        }} className="w-full border dark:border-zinc-700 bg-transparent rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"/>
                      </div>
                      <div><label className="text-[10px] uppercase text-purple-600 font-bold">App no Frete (%)</label><input type="number" value={localRates?.b2c_mot_plat ?? 10} onChange={e => setLocalRates({...localRates, b2c_mot_plat: Number(e.target.value)})} className="w-full border border-purple-300 bg-purple-50 dark:bg-purple-900/20 dark:border-purple-800 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"/></div>
                  </div>
                  {localRates?.courier_payment_mode === 'MIN_KM' && (
                    <MinKmFreightFields prefix="courier" rates={localRates} defaults={{ minFee: 6, minKm: 3, extraKmFee: 1.5 }} onChange={(patch) => setLocalRates({...localRates, ...patch})} />
                  )}
              </div>
              <div className="border-b border-zinc-200 dark:border-zinc-800 pb-4">
                  <h4 className="font-bold text-zinc-700 dark:text-zinc-200 mb-3 flex items-center gap-2"><span>🚚</span> B2B (Fruto - Caminhão)</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div><label className="text-[10px] uppercase text-zinc-500 font-bold">App na Venda (%)</label><input type="number" value={localRates?.b2b_plat ?? 10} onChange={e => setLocalRates({...localRates, b2b_plat: Number(e.target.value)})} className="w-full border dark:border-zinc-700 bg-transparent rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"/></div>
                      <div>
                        <label className="text-[10px] uppercase text-zinc-500 font-bold">Modalidade</label>
                        <select value={localRates?.transporter_payment_mode || 'KM'} onChange={e => {
                          const mode = e.target.value as 'KM' | 'FIXED' | 'MIN_KM';
                          if (mode === 'MIN_KM') { setLocalRates({...localRates, transporter_payment_mode: mode}); return; }
                          const fee = mode === 'FIXED' ? (localRates?.transporter_fixed_fee ?? localRates?.b2b_km ?? 150) : (localRates?.b2b_km ?? 4);
                          setLocalRates({...localRates, transporter_payment_mode: mode, transporter_fixed_fee: fee, b2b_km: fee});
                        }} className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500">
                          <option value="KM" className="bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">Por KM</option>
                          <option value="FIXED" className="bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">Valor Fixo</option>
                          <option value="MIN_KM" className="bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">Mínima + km</option>
                        </select>
                      </div>
                      <div className={localRates?.transporter_payment_mode === 'MIN_KM' ? 'hidden' : ''}>
                        <label className="text-[10px] uppercase text-zinc-500 font-bold">{localRates?.transporter_payment_mode === 'FIXED' ? 'Frete Fixo (R$)' : 'Valor por KM (R$)'}</label>
                        <input type="number" step="0.1" value={localRates?.transporter_payment_mode === 'FIXED' ? (localRates?.transporter_fixed_fee ?? 150) : (localRates?.b2b_km ?? 4)} onChange={e => {
                          const val = Number(e.target.value);
                          if (localRates?.transporter_payment_mode === 'FIXED') {
                            setLocalRates({...localRates, transporter_fixed_fee: val, b2b_km: val});
                          } else {
                            setLocalRates({...localRates, b2b_km: val});
                          }
                        }} className="w-full border dark:border-zinc-700 bg-transparent rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"/>
                      </div>
                      <div><label className="text-[10px] uppercase text-purple-600 font-bold">App no Frete (%)</label><input type="number" value={localRates?.b2b_mot_plat ?? 10} onChange={e => setLocalRates({...localRates, b2b_mot_plat: Number(e.target.value)})} className="w-full border border-purple-300 bg-purple-50 dark:bg-purple-900/20 dark:border-purple-800 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"/></div>
                  </div>
                  {localRates?.transporter_payment_mode === 'MIN_KM' && (
                    <MinKmFreightFields prefix="transporter" rates={localRates} defaults={{ minFee: 150, minKm: 3, extraKmFee: 4 }} onChange={(patch) => setLocalRates({...localRates, ...patch})} />
                  )}
              </div>
              <div className="pb-2">
                  <h4 className="font-bold text-zinc-700 dark:text-zinc-200 mb-3 flex items-center gap-2"><span>🚛</span> Coleta Log. Reversa (Caroço - EcoPoint)</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[10px] uppercase text-zinc-500 font-bold">Modalidade</label>
                        <select value={localRates?.ecopoint_payment_mode || 'KM'} onChange={e => {
                          const mode = e.target.value as 'KM' | 'FIXED' | 'MIN_KM';
                          if (mode === 'MIN_KM') { setLocalRates({...localRates, ecopoint_payment_mode: mode}); return; }
                          const fee = mode === 'FIXED' ? (localRates?.ecopoint_fixed_fee ?? localRates?.col_km ?? 50) : (localRates?.col_km ?? 8);
                          setLocalRates({...localRates, ecopoint_payment_mode: mode, ecopoint_fixed_fee: fee, col_km: fee});
                        }} className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500">
                          <option value="KM" className="bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">Por KM</option>
                          <option value="FIXED" className="bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">Valor Fixo</option>
                          <option value="MIN_KM" className="bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">Mínima + km</option>
                        </select>
                      </div>
                      <div className={localRates?.ecopoint_payment_mode === 'MIN_KM' ? 'hidden' : ''}>
                        <label className="text-[10px] uppercase text-zinc-500 font-bold">{localRates?.ecopoint_payment_mode === 'FIXED' ? 'Coleta Fixa (R$)' : 'Valor por KM (R$)'}</label>
                        <input type="number" step="0.1" value={localRates?.ecopoint_payment_mode === 'FIXED' ? (localRates?.ecopoint_fixed_fee ?? 50) : (localRates?.col_km ?? 8)} onChange={e => {
                          const val = Number(e.target.value);
                          if (localRates?.ecopoint_payment_mode === 'FIXED') {
                            setLocalRates({...localRates, ecopoint_fixed_fee: val, col_km: val});
                          } else {
                            setLocalRates({...localRates, col_km: val});
                          }
                        }} className="w-full border dark:border-zinc-700 bg-transparent rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"/>
                      </div>
                      <div><label className="text-[10px] uppercase text-purple-600 font-bold">App no Frete (%)</label><input type="number" value={localRates?.col_mot_plat ?? 10} onChange={e => setLocalRates({...localRates, col_mot_plat: Number(e.target.value)})} className="w-full border border-purple-300 bg-purple-50 dark:bg-purple-900/20 dark:border-purple-800 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"/></div>
                  </div>
                  {localRates?.ecopoint_payment_mode === 'MIN_KM' && (
                    <MinKmFreightFields prefix="ecopoint" rates={localRates} defaults={{ minFee: 50, minKm: 3, extraKmFee: 8 }} onChange={(patch) => setLocalRates({...localRates, ...patch})} />
                  )}
              </div>
              <div className="pb-2 border-t border-zinc-200 dark:border-zinc-800 pt-4">
                  <h4 className="font-bold text-zinc-700 dark:text-zinc-200 mb-1 flex items-center gap-2"><span>💳</span> Rateio de Custos das Taxas do Asaas (1, 2 ou 3 Atores)</h4>
                  <p className="text-xs text-zinc-500 mb-3">Escolha quantos atores dividem a taxa de intermediação do Asaas (ex: R$ 0,99 por Pix) a cada pedido.</p>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                    <button
                      type="button"
                      onClick={() => setLocalRates({ ...localRates, asaas_fee_split_actors: 1 })}
                      className={`p-3 rounded-xl border text-left flex flex-col justify-between transition ${
                        (localRates?.asaas_fee_split_actors ?? 1) === 1
                          ? 'border-purple-600 bg-purple-50 dark:bg-purple-900/30 text-purple-900 dark:text-purple-100 font-bold ring-2 ring-purple-500 shadow-sm'
                          : 'border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold uppercase">1 Ator</span>
                        <span className="text-lg">🏛️</span>
                      </div>
                      <span className="text-[11px] font-normal leading-tight">100% cobrado da Plataforma AçaíFood</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setLocalRates({ ...localRates, asaas_fee_split_actors: 2 })}
                      className={`p-3 rounded-xl border text-left flex flex-col justify-between transition ${
                        localRates?.asaas_fee_split_actors === 2
                          ? 'border-purple-600 bg-purple-50 dark:bg-purple-900/30 text-purple-900 dark:text-purple-100 font-bold ring-2 ring-purple-500 shadow-sm'
                          : 'border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold uppercase">2 Atores</span>
                        <span className="text-lg">🏪</span>
                      </div>
                      <span className="text-[11px] font-normal leading-tight">50% Plataforma + 50% Loja/Vendedor</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setLocalRates({ ...localRates, asaas_fee_split_actors: 3 })}
                      className={`p-3 rounded-xl border text-left flex flex-col justify-between transition ${
                        localRates?.asaas_fee_split_actors === 3
                          ? 'border-purple-600 bg-purple-50 dark:bg-purple-900/30 text-purple-900 dark:text-purple-100 font-bold ring-2 ring-purple-500 shadow-sm'
                          : 'border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold uppercase">3 Atores</span>
                        <span className="text-lg">🛵</span>
                      </div>
                      <span className="text-[11px] font-normal leading-tight">1/3 Plataforma + 1/3 Loja + 1/3 Motoboy</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] uppercase text-zinc-500 font-bold">Taxa Pix Estimada do Asaas (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={localRates?.asaas_pix_fee_fixed ?? 0.99}
                        onChange={(e) => setLocalRates({ ...localRates, asaas_pix_fee_fixed: Number(e.target.value) })}
                        className="w-full border dark:border-zinc-700 bg-transparent rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                  </div>
              </div>

              {showLegacy && (
              <div className="pb-2 border-t border-zinc-200 dark:border-zinc-800 pt-4">
                  <h4 className="font-bold text-zinc-700 dark:text-zinc-200 mb-1 flex items-center gap-2"><span>⏰</span> Pagamento Automático via Pix (Asaas) nesta Cidade</h4>
                  <p className="text-xs text-zinc-500 mb-3">Configure o status e o horário de varredura diária no Asaas para transferir os saldos pendentes de Lojas, Fornecedores e Motoristas desta região.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      <div>
                        <label className="text-[10px] uppercase text-zinc-500 font-bold">Status do Pix Automático</label>
                        <select 
                          value={localRates?.auto_payout_enabled !== false ? 'true' : 'false'} 
                          onChange={e => setLocalRates({...localRates, auto_payout_enabled: e.target.value === 'true'})} 
                          className="w-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500 font-bold text-zinc-900 dark:text-zinc-100"
                        >
                          <option value="true" className="bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">⚡ Ativado (Envio Diário)</option>
                          <option value="false" className="bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">⏸️ Pausado (Somente Manual)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] uppercase text-zinc-500 font-bold">Horário de Envio (HH:MM)</label>
                        <input 
                          type="time" 
                          value={localRates?.payout_time || '22:00'} 
                          onChange={e => setLocalRates({...localRates, payout_time: e.target.value})} 
                          className="w-full border dark:border-zinc-700 bg-transparent rounded-lg p-2 text-sm outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                        />
                      </div>
                      <div>
                        <button 
                          type="button" 
                          onClick={async () => {
                            if (confirm(`Deseja executar a varredura e envio de Pix pendentes de ${selectedCityForRates?.name || 'todas as cidades'} agora mesmo?`)) {
                              try {
                                const headers = await getAuthHeaders();
                                const res = await fetch('/api/asaas/sweep?force=true', {
                                  method: 'POST',
                                  headers
                                });
                                const data = await res.json();
                                if (!res.ok || data.error) throw new Error(data.error || 'Falha ao executar varredura');
                                alert(`✅ Varredura de Pix concluída com sucesso!\n\nSolicitações Processadas: ${data?.totalPending || 0}\nSucessos (Pix Enviados): ${data?.successCount || 0}\nFalhas: ${data?.failCount || 0}`);
                              } catch (err: any) {
                                alert("Erro ao disparar varredura: " + (err.message || JSON.stringify(err)));
                              }
                            }
                          }}
                          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-2.5 rounded-lg transition shadow flex items-center justify-center gap-2"
                        >
                          🚀 Varredura de Pix Agora
                        </button>
                      </div>
                  </div>
              </div>
              )}

              {selectedCityForRates && (
                <div className="pb-4 border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
                        <span>🛡️</span> Vagas Gratuitas (Fundadores) & Preço de Adesão — {selectedCityForRates.name}
                      </h4>
                      <p className="text-xs text-zinc-500">
                        Configure vagas subsidiadas e o valor da taxa Pix pós-cota desta cidade.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const norm = cityKey(selectedCityForRates.name);
                        const existing = activationConfig.cityConfigs?.[norm];
                        const cb = activationConfig.cityBreakdown?.find((item: any) => item.normalizedCity === norm);
                        setCityModalData({
                          open: true,
                          city: selectedCityForRates.name,
                          normalizedCity: norm,
                          isCustom: Boolean(existing),
                          storeFreeQuota: Number(existing?.storeFreeQuota ?? cb?.storesFreeQuota ?? activationConfig.storeFreeQuota ?? 30),
                          storeActivationFee: Number(existing?.storeActivationFee ?? cb?.storesActivationFee ?? activationConfig.storeActivationFee ?? 15),
                          courierFreeQuota: Number(existing?.courierFreeQuota ?? cb?.couriersFreeQuota ?? activationConfig.courierFreeQuota ?? 30),
                          courierActivationFee: Number(existing?.courierActivationFee ?? cb?.couriersActivationFee ?? activationConfig.courierActivationFee ?? 15)
                        });
                      }}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow-sm transition flex items-center gap-1.5 shrink-0 self-start sm:self-auto active:scale-95"
                    >
                      ⚙️ Ajustar Vagas e Preço de Adesão
                    </button>
                  </div>

                  {(() => {
                    const norm = cityKey(selectedCityForRates.name);
                    const cCfg = activationConfig.cityConfigs?.[norm];
                    const isCustom = Boolean(cCfg);
                    const sQuota = cCfg?.storeFreeQuota ?? activationConfig.storeFreeQuota ?? 30;
                    const sFee = cCfg?.storeActivationFee ?? activationConfig.storeActivationFee ?? 15;
                    const cQuota = cCfg?.courierFreeQuota ?? activationConfig.courierFreeQuota ?? 30;
                    const cFee = cCfg?.courierActivationFee ?? activationConfig.courierActivationFee ?? 15;
                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-zinc-50 dark:bg-zinc-800/40 p-3 rounded-xl border border-zinc-200 dark:border-zinc-700/60">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-purple-600 dark:text-purple-400">🏪 Batedeiras/Lojas</span>
                            {isCustom ? (
                              <span className="text-[10px] bg-purple-500/20 text-purple-300 font-bold px-1.5 py-0.5 rounded">Personalizada</span>
                            ) : (
                              <span className="text-[10px] text-zinc-400">Padrão Geral</span>
                            )}
                          </div>
                          <p className="text-zinc-600 dark:text-zinc-300 font-semibold">{sQuota} vagas grátis • Taxa: R$ {Number(sFee).toFixed(2)}</p>
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">🛵 Motoboys & Entregadores</span>
                            {isCustom ? (
                              <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-bold px-1.5 py-0.5 rounded">Personalizada</span>
                            ) : (
                              <span className="text-[10px] text-zinc-400">Padrão Geral</span>
                            )}
                          </div>
                          <p className="text-zinc-600 dark:text-zinc-300 font-semibold">{cQuota} vagas grátis • Taxa: R$ {Number(cFee).toFixed(2)}</p>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {selectedCityForRates && (
                <div className="pb-4 border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
                        <span>🤝</span> Indicações de Motoristas & Avaliações (R39) nesta Cidade
                      </h4>
                      <p className="text-xs text-zinc-500">
                        Chaves independentes por cidade (desligadas por padrão). Quando desligadas, nada de indicações ou avaliações aparece na cidade.
                      </p>
                    </div>
                  </div>

                  {/* Duas chaves independentes da cidade */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-start gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(localRates?.referrals_enabled)}
                        onChange={(e) => setLocalRates({ ...localRates, referrals_enabled: e.target.checked })}
                        className="mt-0.5 w-4 h-4 accent-purple-600"
                      />
                      <div>
                        <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 block">
                          Ativar indicação de motoristas nesta cidade
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          Libera convites por link/WhatsApp e modos de chamada (Priorizar indicados / Só indicados).
                        </span>
                      </div>
                    </label>

                    <label className="flex items-start gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(localRates?.ratings_enabled)}
                        onChange={(e) => setLocalRates({ ...localRates, ratings_enabled: e.target.checked })}
                        className="mt-0.5 w-4 h-4 accent-purple-600"
                      />
                      <div>
                        <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 block">
                          Ativar avaliações nesta cidade
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          Libera avaliação de 1 a 5 estrelas após pedido concluído em B2C, B2B e Coleta.
                        </span>
                      </div>
                    </label>
                  </div>

                  {/* Parâmetros por fluxo (B2C, B2B e Coleta) */}
                  <div className="space-y-3 bg-purple-50/40 dark:bg-purple-950/20 p-3.5 rounded-xl border border-purple-200/70 dark:border-purple-900/40">
                    <div>
                      <p className="text-xs font-bold text-purple-900 dark:text-purple-200">
                        Parâmetros de Indicação por Fluxo (B2C, B2B e Coleta)
                      </p>
                      <p className="text-[11px] text-purple-700 dark:text-purple-300 font-semibold mt-0.5">
                        ℹ️ Comissão reduzida no frete para motorista indicado (%): Aplicada só quando o vendedor está em &apos;Só indicados&apos;.
                      </p>
                    </div>

                    {/* B2C */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                      <div>
                        <label className="text-[10px] uppercase text-zinc-600 dark:text-zinc-400 font-bold block">
                          🛵 B2C — Comissão Reduzida Frete (%)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          placeholder={`Padrão (${localRates?.b2c_mot_plat ?? 10}%)`}
                          value={localRates?.b2c_referred_driver_commission_pct ?? ''}
                          onChange={(e) =>
                            setLocalRates({
                              ...localRates,
                              b2c_referred_driver_commission_pct: e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          className="w-full border dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <span className="text-[10px] text-zinc-500">Aplicada só quando o vendedor está em &apos;Só indicados&apos;</span>
                      </div>
                      <div>
                        <label className="text-[10px] uppercase text-zinc-600 dark:text-zinc-400 font-bold block">
                          🛵 B2C — Janela Exclusiva (seg)
                        </label>
                        <input
                          type="number"
                          min="30"
                          max="3600"
                          value={localRates?.b2c_referred_exclusive_seconds ?? 180}
                          onChange={(e) =>
                            setLocalRates({
                              ...localRates,
                              b2c_referred_exclusive_seconds: Math.max(30, Number(e.target.value) || 180),
                            })
                          }
                          className="w-full border dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <span className="text-[10px] text-zinc-500">Padrão: 180s (3 min) em Priorizar indicados</span>
                      </div>
                      <div>
                        <label className="text-[10px] uppercase text-zinc-600 dark:text-zinc-400 font-bold block">
                          🛵 B2C — Alerta Pedido Parado (seg)
                        </label>
                        <input
                          type="number"
                          min="60"
                          max="7200"
                          value={localRates?.b2c_stuck_order_alert_seconds ?? 300}
                          onChange={(e) =>
                            setLocalRates({
                              ...localRates,
                              b2c_stuck_order_alert_seconds: Math.max(60, Number(e.target.value) || 300),
                            })
                          }
                          className="w-full border dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <span className="text-[10px] text-zinc-500">Padrão: 300s (5 min) em &apos;Só indicados&apos;</span>
                      </div>
                    </div>

                    {/* B2B */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-purple-200/50 dark:border-purple-900/30">
                      <div>
                        <label className="text-[10px] uppercase text-zinc-600 dark:text-zinc-400 font-bold block">
                          🚚 B2B — Comissão Reduzida Frete (%)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          placeholder={`Padrão (${localRates?.b2b_mot_plat ?? 10}%)`}
                          value={localRates?.b2b_referred_driver_commission_pct ?? ''}
                          onChange={(e) =>
                            setLocalRates({
                              ...localRates,
                              b2b_referred_driver_commission_pct: e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          className="w-full border dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <span className="text-[10px] text-zinc-500">Aplicada só quando o vendedor está em &apos;Só indicados&apos;</span>
                      </div>
                      <div>
                        <label className="text-[10px] uppercase text-zinc-600 dark:text-zinc-400 font-bold block">
                          🚚 B2B — Janela Exclusiva (seg)
                        </label>
                        <input
                          type="number"
                          min="30"
                          max="3600"
                          value={localRates?.b2b_referred_exclusive_seconds ?? 180}
                          onChange={(e) =>
                            setLocalRates({
                              ...localRates,
                              b2b_referred_exclusive_seconds: Math.max(30, Number(e.target.value) || 180),
                            })
                          }
                          className="w-full border dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <span className="text-[10px] text-zinc-500">Padrão: 180s (3 min)</span>
                      </div>
                      <div>
                        <label className="text-[10px] uppercase text-zinc-600 dark:text-zinc-400 font-bold block">
                          🚚 B2B — Alerta Pedido Parado (seg)
                        </label>
                        <input
                          type="number"
                          min="60"
                          max="7200"
                          value={localRates?.b2b_stuck_order_alert_seconds ?? 300}
                          onChange={(e) =>
                            setLocalRates({
                              ...localRates,
                              b2b_stuck_order_alert_seconds: Math.max(60, Number(e.target.value) || 300),
                            })
                          }
                          className="w-full border dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <span className="text-[10px] text-zinc-500">Padrão: 300s (5 min) em &apos;Só indicados&apos;</span>
                      </div>
                    </div>

                    {/* Coleta */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-purple-200/50 dark:border-purple-900/30">
                      <div>
                        <label className="text-[10px] uppercase text-zinc-600 dark:text-zinc-400 font-bold block">
                          🚛 Coleta — Comissão Reduzida Frete (%)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          placeholder={`Padrão (${localRates?.col_mot_plat ?? 10}%)`}
                          value={localRates?.col_referred_driver_commission_pct ?? ''}
                          onChange={(e) =>
                            setLocalRates({
                              ...localRates,
                              col_referred_driver_commission_pct: e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          className="w-full border dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <span className="text-[10px] text-zinc-500">Aplicada só quando o vendedor está em &apos;Só indicados&apos;</span>
                      </div>
                      <div>
                        <label className="text-[10px] uppercase text-zinc-600 dark:text-zinc-400 font-bold block">
                          🚛 Coleta — Janela Exclusiva (seg)
                        </label>
                        <input
                          type="number"
                          min="30"
                          max="3600"
                          value={localRates?.col_referred_exclusive_seconds ?? 180}
                          onChange={(e) =>
                            setLocalRates({
                              ...localRates,
                              col_referred_exclusive_seconds: Math.max(30, Number(e.target.value) || 180),
                            })
                          }
                          className="w-full border dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <span className="text-[10px] text-zinc-500">Padrão: 180s (3 min)</span>
                      </div>
                      <div>
                        <label className="text-[10px] uppercase text-zinc-600 dark:text-zinc-400 font-bold block">
                          🚛 Coleta — Alerta Pedido Parado (seg)
                        </label>
                        <input
                          type="number"
                          min="60"
                          max="7200"
                          value={localRates?.col_stuck_order_alert_seconds ?? 300}
                          onChange={(e) =>
                            setLocalRates({
                              ...localRates,
                              col_stuck_order_alert_seconds: Math.max(60, Number(e.target.value) || 300),
                            })
                          }
                          className="w-full border dark:border-zinc-700 bg-white dark:bg-zinc-900 rounded-lg p-2 text-xs outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <span className="text-[10px] text-zinc-500">Padrão: 300s (5 min) em &apos;Só indicados&apos;</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="pb-2 border-t border-zinc-200 dark:border-zinc-800 pt-4">
                  <h4 className="font-bold text-zinc-700 dark:text-zinc-200 mb-1 flex items-center gap-2"><span>🔒</span> Chave de API Asaas</h4>
                  <p className="text-xs text-zinc-500 mb-2">Por segurança (Auditoria R9), a chave de API oficial ($aact_prod_...) é gerenciada exclusivamente pelas variáveis de ambiente do servidor (<code className="bg-zinc-100 dark:bg-zinc-800 px-1 py-0.5 rounded text-purple-600 dark:text-purple-400">ASAAS_API_KEY</code>).</p>
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
                    <span>🛡️</span> Chave protegida no ambiente seguro do servidor
                  </div>
              </div>
            </div>

            <div className="p-5 bg-zinc-50 dark:bg-zinc-900/50 flex justify-end gap-3 border-t border-zinc-200 dark:border-zinc-800">
                <button onClick={() => setRatesModalOpen(false)} className="px-5 py-2.5 text-zinc-600 bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 rounded-xl font-bold transition">Cancelar</button>
                <button disabled={isSavingRates} onClick={handleSaveRates} className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded-xl font-bold transition flex items-center gap-2">
                  {isSavingRates ? 'Salvando...' : 'Salvar Triplo Split'}
                </button>
            </div>
          </div>
        </div>
      )}
      {passwordModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-[200] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-xl shadow-2xl w-full max-w-sm overflow-hidden flex flex-col">
            <div className="bg-zinc-800 text-white p-5 flex justify-between items-center shrink-0">
                <h3 className="font-bold text-lg">🔑 Alterar Senha Admin</h3>
                <button onClick={() => setPasswordModalOpen(false)} className="text-zinc-400 hover:text-white font-bold text-2xl leading-none">&times;</button>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                <label className="text-xs uppercase text-zinc-500 font-bold mb-1 block">Nova Senha</label>
                <input 
                  type="password" 
                  value={newAdminPassword} 
                  onChange={e => setNewAdminPassword(e.target.value)} 
                  className="w-full border dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-purple-500"
                  placeholder="Digite a nova senha..."
                />
              </div>
            </div>

            <div className="p-5 bg-zinc-50 dark:bg-zinc-900/50 flex justify-end gap-3 border-t border-zinc-200 dark:border-zinc-800">
                <button onClick={() => setPasswordModalOpen(false)} className="px-4 py-2 text-zinc-600 bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 rounded-xl font-bold transition">Cancelar</button>
                <button 
                  onClick={() => {
                    // R44: senha forte para a conta de administrador
                    const pw = newAdminPassword;
                    if (pw.length < 12 || !/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) {
                      return alert('Use pelo menos 12 caracteres, com letra maiúscula, minúscula, número e símbolo.');
                    }
                    supabase.auth.updateUser({ password: pw }).then(({ error }) => {
                      if (error) {
                        alert('Não foi possível alterar a senha: ' + error.message);
                        return;
                      }
                      setPasswordModalOpen(false);
                      setNewAdminPassword('');
                      alert('Senha do administrador alterada com sucesso!');
                    });
                  }} 
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold transition"
                >
                  Salvar
                </button>
            </div>
          </div>
        </div>
      )}

      {pwdModalOpen && (
        <div className="fixed inset-0 bg-black/60 z-[200] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-xl shadow-2xl w-full max-w-sm overflow-hidden flex flex-col animate-in fade-in zoom-in-95">
            <div className="bg-purple-900 text-white p-5 flex justify-between items-center shrink-0">
                <h3 className="font-bold text-lg">🔑 {pwdModalMode === 'create' ? 'Criar Senha de Segurança' : 'Senha de Segurança'}</h3>
                <button onClick={() => setPwdModalOpen(false)} className="text-white hover:text-red-300 font-bold text-2xl leading-none">&times;</button>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                  <label className="text-xs uppercase text-zinc-500 font-bold mb-1 block">
                    {pwdModalMode === 'create' ? 'Crie uma senha para habilitar o botão Limpar:' : 'Digite a senha para limpar o banco:'}
                  </label>
                  <input 
                    type="password" 
                    autoFocus
                    value={pwdInputText} 
                    onChange={e => setPwdInputText(e.target.value)} 
                    onKeyDown={e => { if (e.key === 'Enter') handleConfirmPasswordModal(); }}
                    className="w-full border border-zinc-300 dark:border-zinc-700 bg-transparent rounded-lg p-3 outline-none focus:ring-2 focus:ring-purple-500 font-bold text-lg text-center tracking-widest"
                    placeholder="***"
                  />
              </div>
            </div>

            <div className="p-5 bg-zinc-50 dark:bg-zinc-900/50 flex justify-end gap-3 border-t border-zinc-200 dark:border-zinc-800">
                <button onClick={() => setPwdModalOpen(false)} className="px-4 py-2 text-zinc-600 bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 rounded-xl font-bold transition text-xs">Cancelar</button>
                <button onClick={handleConfirmPasswordModal} className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold transition text-xs shadow-md">
                    {pwdModalMode === 'create' ? 'Criar Senha' : 'Confirmar'}
                </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Global de Ajuste de Cotas e Preços por Cidade */}
      {cityModalData && (
        <div className="fixed inset-0 bg-black/70 z-[300] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col border border-zinc-200 dark:border-zinc-800 animate-in fade-in zoom-in-95 duration-200">
            <div className="bg-gradient-to-r from-purple-700 to-indigo-700 text-white p-5 flex justify-between items-center shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-xl">📍</span>
                <div>
                  <h3 className="font-black text-base leading-tight">Ajustar Regras: {cityModalData.city}</h3>
                  <p className="text-[11px] text-purple-200">Vagas gratuitas e taxa Pix exclusivas para esta praça</p>
                </div>
              </div>
              <button
                onClick={() => setCityModalData(null)}
                className="text-white/80 hover:text-white font-bold text-2xl leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Status de Personalização */}
              <div className="bg-purple-50/60 dark:bg-purple-950/30 p-3.5 rounded-xl border border-purple-200 dark:border-purple-800 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-zinc-900 dark:text-white">Regra Personalizada para {cityModalData.city}</p>
                  <p className="text-[11px] text-zinc-500">Se desmarcado, esta cidade segue o padrão geral da plataforma.</p>
                </div>
                <input
                  type="checkbox"
                  checked={cityModalData.isCustom}
                  onChange={e => setCityModalData(prev => prev ? ({ ...prev, isCustom: e.target.checked }) : null)}
                  className="w-4 h-4 text-purple-600 rounded cursor-pointer"
                />
              </div>

              {cityModalData.isCustom ? (
                <div className="space-y-4 animate-in fade-in duration-200">
                  {/* Batedeiras / Lojas */}
                  <div className="p-4 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-200 dark:border-zinc-700/60 space-y-3">
                    <h5 className="font-bold text-xs text-purple-600 dark:text-purple-400 flex items-center gap-1.5 uppercase tracking-wide">
                      🏪 Batedeiras/Lojas
                    </h5>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300 block mb-1">
                          Vagas Gratuitas
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={cityModalData.storeFreeQuota}
                          onChange={e => setCityModalData(prev => prev ? ({ ...prev, storeFreeQuota: Number(e.target.value) }) : null)}
                          className="w-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-600 rounded-lg p-2 text-sm font-bold outline-none focus:ring-2 focus:ring-purple-500"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300 block mb-1">
                          Taxa Pix (R$)
                        </label>
                        <input
                          type="number"
                          step="0.10"
                          min="0"
                          value={cityModalData.storeActivationFee}
                          onChange={e => setCityModalData(prev => prev ? ({ ...prev, storeActivationFee: Number(e.target.value) }) : null)}
                          className="w-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-600 rounded-lg p-2 text-sm font-bold outline-none focus:ring-2 focus:ring-purple-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Motoboys / Entregadores */}
                  <div className="p-4 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-200 dark:border-zinc-700/60 space-y-3">
                    <h5 className="font-bold text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 uppercase tracking-wide">
                      🛵 Motoboys & Entregadores
                    </h5>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300 block mb-1">
                          Vagas Gratuitas
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={cityModalData.courierFreeQuota}
                          onChange={e => setCityModalData(prev => prev ? ({ ...prev, courierFreeQuota: Number(e.target.value) }) : null)}
                          className="w-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-600 rounded-lg p-2 text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300 block mb-1">
                          Taxa Pix (R$)
                        </label>
                        <input
                          type="number"
                          step="0.10"
                          min="0"
                          value={cityModalData.courierActivationFee}
                          onChange={e => setCityModalData(prev => prev ? ({ ...prev, courierActivationFee: Number(e.target.value) }) : null)}
                          className="w-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-600 rounded-lg p-2 text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-zinc-100 dark:bg-zinc-800/40 rounded-xl text-center text-xs text-zinc-500 space-y-1">
                  <p className="font-bold text-zinc-700 dark:text-zinc-300">Seguindo Regra Geral da Plataforma</p>
                  <p className="text-[11px]">
                    Lojas: {activationConfig.storeFreeQuota} vagas (R$ {Number(activationConfig.storeActivationFee).toFixed(2)}) | Motoboys: {activationConfig.courierFreeQuota} vagas (R$ {Number(activationConfig.courierActivationFee).toFixed(2)})
                  </p>
                </div>
              )}
            </div>

            <div className="p-4 bg-zinc-50 dark:bg-zinc-950 flex items-center justify-between gap-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setCityModalData(null)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition"
              >
                Cancelar
              </button>
              <div className="flex items-center gap-2">
                {cityModalData.isCustom && (
                  <button
                    type="button"
                    onClick={handleResetCityModal}
                    disabled={isSavingCityModal}
                    className="px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl transition"
                  >
                    Restaurar Padrão
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveCityModal}
                  disabled={isSavingCityModal}
                  className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black transition shadow flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSavingCityModal ? 'Salvando...' : '💾 Salvar Cidade'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="mt-12 mb-6 flex flex-col items-center justify-center">
        <AppSolutionsBrandCard />
      </div>
      <AsaasPartnerBadge variant="footer" className="mt-4 mb-4" />
    </div>
  );
}

