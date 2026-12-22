import { create } from 'zustand';
import { computeFreight, getFreightParams } from '@/lib/freightCalc';
import { persist } from 'zustand/middleware';

import { supabase } from '@/lib/supabase';
import { validateCpfCnpjDigits } from '@/lib/pix';
import { cpfCnpjErrorMessage } from '@/lib/document';
import { initAudioUnlock } from '@/lib/soundAlerts';
import { triggerAlert, setRealtimeStatus } from '@/lib/appNotify';
import { detectSignupOrigin, getStoredAffiliateRef } from '@/lib/signupOrigin';
import { findOriginUserForOrder, isValidCoord } from '@/lib/mapNavigation';
import { APP_BUILD_ID } from '@/lib/appVersion';

// R37 (segurança): chaves/segredos que NUNCA podem ficar no estado do app, no
// localStorage nem ser gravados em cities.rates. A chave do Asaas vive só na
// variável de ambiente ASAAS_API_KEY do servidor.
const SECRET_RATE_KEYS = ['asaas_api_key', 'asaasApiKey', 'api_key', 'apiKey', 'access_token', 'asaas_account_api_key'];
function stripSecretKeys<T>(obj: T): T {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  const clean: any = { ...(obj as any) };
  for (const k of SECRET_RATE_KEYS) delete clean[k];
  return clean as T;
}
function stripSecretsFromCities<T extends { rates?: any }>(list: T[] | null | undefined): T[] {
  return (Array.isArray(list) ? list : []).map(c => (c && c.rates ? { ...c, rates: stripSecretKeys(c.rates) } : c));
}

// --- UTILITÁRIOS: Haversine e Coordenadas de Belém ---
export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

import { haversineKm, getRouteDistanceKm, getEstimatedRouteDistanceSync } from "@/lib/routeDistance";
export { haversineKm, getRouteDistanceKm, getEstimatedRouteDistanceSync };

// R33 (M4): totais do admin somados só pelo gatilho do banco (ver incrementAdminBalances)
const CLIENT_ADMIN_BALANCE_INCREMENT_DISABLED: boolean = true;

export function isValidAsaasWalletId(id?: string): boolean {
  if (!id || typeof id !== 'string') return false;
  const clean = id.trim();
  if (clean.length < 10) return false;
  if (clean.includes('@') || clean === 'loja_parceira' || clean === 'asaas_wallet_' || clean === 'wallet_master') return false;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);
  const isAsaasAcc = /^acc_[a-zA-Z0-9_-]{8,}$/i.test(clean);
  const isAsaasId = clean.length >= 12 && !clean.match(/^\d+$/) && !clean.endsWith('_');
  return isUuid || isAsaasAcc || isAsaasId;
}

export function extractStorefront(sfData: any): any {
  if (!sfData) return null;
  if (Array.isArray(sfData)) {
    return sfData.length > 0 ? sfData[sfData.length - 1] : null;
  }
  if (typeof sfData === 'object') {
    return sfData;
  }
  return null;
}

export function mapDbProducts(rawProducts: any[]): Product[] {
  if (!Array.isArray(rawProducts)) return [];
  return rawProducts.map((p: any) => {
    let comps = p.complements;
    let cleanDesc = p.description || p.desc || undefined;

    if (typeof cleanDesc === 'string' && cleanDesc.includes('<!--COMPS:')) {
      try {
        const parts = cleanDesc.split('<!--COMPS:');
        cleanDesc = parts[0].trim() || undefined;
        const jsonStr = parts[1].split('-->')[0];
        comps = JSON.parse(jsonStr);
      } catch (_) {}
    }

    if (typeof comps === 'string') {
      try { comps = JSON.parse(comps); } catch (_) { comps = undefined; }
    }

    // Se o dono da loja excluiu todos os complementos (array vazio ou indefinido), não exibe nenhum complemento!
    return {
      id: p.id,
      name: p.name,
      price: Number(p.price || 0),
      description: cleanDesc,
      imageUrl: p.image_url || undefined,
      isAvailable: p.is_active !== false,
      complements: Array.isArray(comps) && comps.length > 0 ? comps : undefined
    };
  });
}

export interface StorefrontMeta {
  isOpen?: boolean;
  storePhoto?: string;
  priceB2C?: { popular?: number; medio?: number; grosso?: number; branco?: number; congelado?: number };
  availabilityB2C?: { popular?: boolean; medio?: boolean; grosso?: boolean; branco?: boolean };
  imagesB2C?: { popular?: string; medio?: string; grosso?: string; branco?: string };
  descriptionsB2C?: { popular?: string; medio?: string; grosso?: string; branco?: string; congelado?: string };
  availabilityB2B?: { lata: boolean };
  imagesB2B?: { lata?: string };
  descriptionsB2B?: { lata?: string };
}

export function parseStorefrontMeta(raw?: string | null): StorefrontMeta {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) {
      return parsed;
    }
  } catch (_) {}
  return {};
}

export type Role = 'admin' | 'loja' | 'cliente' | 'motorista' | 'fornecedor' | 'ecoponto';

let lastSweepDate: string = '';

export interface ProductOptionItem {
  id: string;
  name: string;
  price?: number;
}

export interface ProductOptionGroup {
  id: string;
  title: string;
  required?: boolean;
  maxSelections?: number;
  options: ProductOptionItem[];
}

export interface Product {
  id: string;
  name: string;
  price: number;
  description?: string;
  imageUrl?: string;
  isAvailable?: boolean;
  complements?: ProductOptionGroup[];
}

export interface User {
  id: string;
  role: Role;
  name: string;
  telefone?: string;
  endereco?: string;
  cidade?: string;
  bairro?: string;
  icon: string;
  photo?: string;
  lat?: number;
  lng?: number;
  veiculo?: string;
  priceB2C?: { popular: number; medio: number; grosso: number; branco?: number; congelado?: number };
  availabilityB2C?: { popular?: boolean; medio?: boolean; grosso?: boolean; branco?: boolean; congelado?: boolean };
  imagesB2C?: { popular?: string; medio?: string; grosso?: string; branco?: string; congelado?: string };
  descriptionsB2C?: { popular?: string; medio?: string; grosso?: string; branco?: string; congelado?: string };
  priceB2B?: number;
  availabilityB2B?: { lata: boolean };
  imagesB2B?: { lata?: string };
  descriptionsB2B?: { lata?: string };
  freteSubsidyPct?: number;
  asaasWalletId?: string;
  asaasAccountId?: string;
  asaas_account_status?: string; // situação da subconta Asaas vinda do banco (APPROVED, PENDING_DOCUMENTS, ...)
  asaasLinked?: boolean;
  email?: string;
  cpfCnpj?: string;
  /** Ephemeral field: used only during registration (supabase.auth.signUp). Never persisted to localStorage. */
  password?: string;
  /** Ephemeral field: código de indicação de parceiro afiliado usado apenas no cadastro. */
  referralCode?: string;
  status?: 'active' | 'paused' | 'blocked';
  pixKey?: string;
  isFounderSubsidized?: boolean;
  activationPaid?: boolean;
  activationPaymentId?: string;
  products?: Product[];
  storefrontId?: string;
  storefronts?: any[];
  postalCode?: string;
  birthDate?: string;
  monthlyIncome?: number;
  companyType?: string;
  addressNumber?: string;
  // R39: Indicações e despacho
  dispatch_mode?: 'ALL' | 'REFERRED_FIRST' | 'REFERRED_ONLY';
  serve_mode?: 'ALL' | 'SELECTED';
}

export interface Order {
  id: string;
  /** R65: número sequencial por batedeira/loja (exibido com 4 dígitos: 0001–9999) */
  orderNumber?: number | null;
  type: 'B2C' | 'B2B' | 'COLETA';
  title?: string;
  quantity?: number;
  items?: { id: string; name: string; quantity: number; price: number; selectedComplements?: string[]; notes?: string }[];
  status: 'aguardando_pagamento' | 'pendente' | 'preparo' | 'pronto' | 'em_rota' | 'aguardando_cliente' | 'entregue' | 'arquivado' | 'cancelado';
  criadoPor: string;
  origemId: string;
  destinoId: string;
  clienteId?: string;
  lojaId?: string;
  fornecedorId?: string;
  distancia: number;
  confirmacao: { entregador: boolean; recebedor: boolean };
  motoristaId: string | null;
  valor: number;
  /** R42: valores congelados pelo servidor no pagamento (pricing_snapshot) e tarifa Asaas cobrada */
  pricingSnapshot?: any;
  asaasFeeAmount?: number | null;
  taxas: {
    entregaTotal: number;
    entregaMotorista: number;
    entregaCliente: number;
    entregaLoja: number;
    entregaFornecedor: number;
    plataformaVenda: number;
    plataformaEntrega: number;
    plataformaTotal: number;
    repasse: number;
  };
  createdAt?: string;
  paidAt?: string | null;
  pickedUpAt?: string;
  deliveredAt?: string;
  acceptedAt?: string;
  readyAt?: string;
  receivedAt?: string;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  asaasRefundStatus?: string | null;
  refundValue?: number | null;
  refundedAt?: string | null;
  refundReceiptUrl?: string | null;
  refundE2eId?: string | null;
  deliveryPin?: string;
  pickupPin?: string;
  deliveryAddress?: string;
  deliveryLat?: number;
  deliveryLng?: number;
  deliveryReference?: string;
  delivery_bairro?: string;
  origem_bairro?: string;
  originLat?: number;
  originLng?: number;
  isRadarPreview?: boolean;
  lojaEndereco?: string;
  lojaTelefone?: string;
  payoutSellerDone?: boolean;
  payoutDriverDone?: boolean;
  clienteNome?: string;
  clienteTelefone?: string;
  lojaNome?: string;
  motoristaNome?: string;
  pixQrCode?: string | null;
  pixCopiaECola?: string | null;
  invoiceUrl?: string | null;
  totalValue?: number;
  asaasPaymentId?: string | null;
  asaas_payment_id?: string | null;
  paymentId?: string | null;
  asaasChargeStatus?: string | null;
  cidadeOrigem?: string;
  driverRating?: number;
  driverRatingComment?: string;
  driverRatedAt?: string;
  // R39: Indicações, despacho e entrega própria
  dispatch_mode?: 'ALL' | 'REFERRED_FIRST' | 'REFERRED_ONLY';
  dispatch_mode_snapshot?: 'ALL' | 'REFERRED_FIRST' | 'REFERRED_ONLY' | null;
  radar_open_at?: string | null;
  dispatch_called_at?: string | null;
  stuck_alert_sent_at?: string | null;
  self_delivery?: boolean;
  assigned_via_referral?: boolean;
  delivery_platform_fee_pct_applied?: number | null;
}

export interface CityRates {
  b2c_plat?: number; b2c_km?: number; b2c_mot_plat?: number;
  b2b_plat?: number; b2b_km?: number; b2b_mot_plat?: number;
  col_plat?: number; col_km?: number; col_mot_plat?: number; col_valor?: number;
  payout_time?: string;
  auto_payout_enabled?: boolean;
  courier_payment_mode?: 'KM' | 'FIXED' | 'MIN_KM';
  courier_fixed_fee?: number;
  transporter_payment_mode?: 'KM' | 'FIXED' | 'MIN_KM';
  transporter_fixed_fee?: number;
  ecopoint_payment_mode?: 'KM' | 'FIXED' | 'MIN_KM';
  ecopoint_fixed_fee?: number;
  // R36: modalidade "Mínima + km"
  courier_min_fee?: number; courier_min_km?: number; courier_extra_km_fee?: number;
  transporter_min_fee?: number; transporter_min_km?: number; transporter_extra_km_fee?: number;
  ecopoint_min_fee?: number; ecopoint_min_km?: number; ecopoint_extra_km_fee?: number;
  asaas_fee_split_actors?: number;
  asaas_pix_fee_fixed?: number;
  // R39: Indicações e avaliações por cidade
  referrals_enabled?: boolean;
  ratings_enabled?: boolean;
  b2c_mot_plat_referred?: number | null;
  b2b_mot_plat_referred?: number | null;
  col_mot_plat_referred?: number | null;
  b2c_referred_driver_commission_pct?: number | null;
  b2b_referred_driver_commission_pct?: number | null;
  col_referred_driver_commission_pct?: number | null;
  b2c_delivery_platform_fee_pct_referred?: number | null;
  b2b_delivery_platform_fee_pct_referred?: number | null;
  col_delivery_platform_fee_pct_referred?: number | null;
  b2c_referred_exclusive_seconds?: number;
  b2b_referred_exclusive_seconds?: number;
  col_referred_exclusive_seconds?: number;
  b2c_stuck_order_alert_seconds?: number;
  b2b_stuck_order_alert_seconds?: number;
  col_stuck_order_alert_seconds?: number;
  rating_window_days?: number;
  rating_min_count_display?: number;
  rating_comments_enabled?: boolean;
}

export interface City {
  id: string;
  name: string;
  status: 'active' | 'paused';
  rates?: CityRates;
  referrals_enabled?: boolean;
  ratings_enabled?: boolean;
  b2c_delivery_platform_fee_pct_referred?: number | null;
  b2b_delivery_platform_fee_pct_referred?: number | null;
  col_delivery_platform_fee_pct_referred?: number | null;
  b2c_referred_exclusive_seconds?: number;
  b2b_referred_exclusive_seconds?: number;
  col_referred_exclusive_seconds?: number;
  b2c_stuck_order_alert_seconds?: number;
  b2b_stuck_order_alert_seconds?: number;
  col_stuck_order_alert_seconds?: number;
}

export function isCityFeatureEnabled(
  cityName: string | null | undefined,
  cities: City[] | undefined,
  feature: 'referrals_enabled' | 'ratings_enabled'
): boolean {
  if (!cityName || !Array.isArray(cities) || cities.length === 0) return false;
  const norm = (str?: string | null) => String(str || '')
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  const target = norm(cityName);
  const match = cities.find(c => norm(c.name) === target);
  if (!match) return false;
  if (typeof (match as any)[feature] === 'boolean' && (match as any)[feature]) return true;
  if (match.rates && typeof (match.rates as any)[feature] === 'boolean') return Boolean((match.rates as any)[feature]);
  return Boolean((match as any)[feature]);
}

export function getRatesForCity(cityName?: string | null, globalRates?: any, cities?: City[]) {
  if (!cityName || !cities) return globalRates;
  const norm = (str?: string | null) => String(str || '')
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  const target = norm(cityName);
  const match = cities.find(c => norm(c.name) === target);
  if (match) {
    const colOverrides: Record<string, any> = {};
    if (typeof match.referrals_enabled === 'boolean') colOverrides.referrals_enabled = match.referrals_enabled;
    if (typeof match.ratings_enabled === 'boolean') colOverrides.ratings_enabled = match.ratings_enabled;
    if (match.b2c_delivery_platform_fee_pct_referred !== undefined && match.b2c_delivery_platform_fee_pct_referred !== null) {
      colOverrides.b2c_mot_plat_referred = Number(match.b2c_delivery_platform_fee_pct_referred);
      colOverrides.b2c_delivery_platform_fee_pct_referred = Number(match.b2c_delivery_platform_fee_pct_referred);
    }
    if (match.b2b_delivery_platform_fee_pct_referred !== undefined && match.b2b_delivery_platform_fee_pct_referred !== null) {
      colOverrides.b2b_mot_plat_referred = Number(match.b2b_delivery_platform_fee_pct_referred);
      colOverrides.b2b_delivery_platform_fee_pct_referred = Number(match.b2b_delivery_platform_fee_pct_referred);
    }
    if (match.col_delivery_platform_fee_pct_referred !== undefined && match.col_delivery_platform_fee_pct_referred !== null) {
      colOverrides.col_mot_plat_referred = Number(match.col_delivery_platform_fee_pct_referred);
      colOverrides.col_delivery_platform_fee_pct_referred = Number(match.col_delivery_platform_fee_pct_referred);
    }
    if (match.b2c_referred_exclusive_seconds !== undefined && match.b2c_referred_exclusive_seconds !== null) {
      colOverrides.b2c_referred_exclusive_seconds = Number(match.b2c_referred_exclusive_seconds);
    }
    if (match.b2b_referred_exclusive_seconds !== undefined && match.b2b_referred_exclusive_seconds !== null) {
      colOverrides.b2b_referred_exclusive_seconds = Number(match.b2b_referred_exclusive_seconds);
    }
    if (match.col_referred_exclusive_seconds !== undefined && match.col_referred_exclusive_seconds !== null) {
      colOverrides.col_referred_exclusive_seconds = Number(match.col_referred_exclusive_seconds);
    }
    if (match.b2c_stuck_order_alert_seconds !== undefined && match.b2c_stuck_order_alert_seconds !== null) {
      colOverrides.b2c_stuck_order_alert_seconds = Number(match.b2c_stuck_order_alert_seconds);
    }
    if (match.b2b_stuck_order_alert_seconds !== undefined && match.b2b_stuck_order_alert_seconds !== null) {
      colOverrides.b2b_stuck_order_alert_seconds = Number(match.b2b_stuck_order_alert_seconds);
    }
    if (match.col_stuck_order_alert_seconds !== undefined && match.col_stuck_order_alert_seconds !== null) {
      colOverrides.col_stuck_order_alert_seconds = Number(match.col_stuck_order_alert_seconds);
    }
    return { ...globalRates, ...(match.rates || {}), ...colOverrides };
  }
  return globalRates;
}

export function calculateOrderFreight(
  type: 'B2C' | 'B2B' | 'COLETA' | string = 'B2C',
  distanceKm: number = 0,
  rates: any = {}
): number {
  const dist = Math.max(0, distanceKm || 0);
  const oType = String(type || 'B2C').toUpperCase();

  // R36: "Mínima + km" (mesmo cálculo do servidor)
  if (oType === 'B2C' || oType === 'B2B' || oType === 'COLETA') {
    const fp = getFreightParams(oType, rates);
    if (fp.mode === 'MIN_KM') return computeFreight(fp, dist);
  }

  if (oType === 'B2C') {
    const isFixed = String(rates?.courier_payment_mode || 'FIXED').toUpperCase() === 'FIXED';
    if (isFixed) {
      const fixed = rates?.courier_fixed_fee ?? rates?.b2c_km;
      return Number(fixed !== undefined && fixed !== null && Number(fixed) > 0 ? Number(fixed) : 4.00);
    }
    const perKm = Number(rates?.b2c_km ?? 4.00);
    return Number((dist * perKm).toFixed(2));
  }

  if (oType === 'B2B') {
    const isFixed = String(rates?.transporter_payment_mode || 'FIXED').toUpperCase() === 'FIXED';
    if (isFixed) {
      const fixed = rates?.transporter_fixed_fee ?? rates?.b2b_km;
      return Number(fixed !== undefined && fixed !== null && Number(fixed) > 0 ? Number(fixed) : 150.00);
    }
    const perKm = Number(rates?.b2b_km ?? 4.00);
    return Number((dist * perKm).toFixed(2));
  }

  if (oType === 'COLETA') {
    const isFixed = String(rates?.ecopoint_payment_mode || 'FIXED').toUpperCase() === 'FIXED';
    if (isFixed) {
      const fixed = rates?.ecopoint_fixed_fee ?? rates?.col_valor ?? rates?.col_km;
      return Number(fixed !== undefined && fixed !== null && Number(fixed) > 0 ? Number(fixed) : 50.00);
    }
    const perKm = Number(rates?.col_km ?? 8.00);
    return Number((dist * perKm).toFixed(2));
  }

  return 0;
}

export function calculateOrderTaxes(order: Order, rates: any, storeUsers: Record<string, User> = {}) {
  const oType = (order.type || 'B2C').toUpperCase();

  // R42: pedidos pagos têm os valores congelados pelo servidor (pricing_snapshot): é o que de fato
  // foi cobrado e repassado, já com a tarifa Pix do Asaas rateada. Usa esses valores em vez de
  // recalcular com as taxas de hoje.
  const ps: any = (order as any).pricingSnapshot;
  const num = (v: any) => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v);
  if (ps && typeof ps === 'object' && num(ps.netSellerPayout) !== null && num(ps.netDriverPayout) !== null) {
    const produtosS = oType === 'COLETA' ? 0 : (num(ps.productsSubtotal) ?? num(order.valor) ?? 0);
    const entregaTotalS = num(ps.deliveryTotal) ?? num(order.taxas?.entregaTotal) ?? 0;
    const freteSubsidioLojaS = num(ps.storeDeliveryFee) ?? 0;
    const freteClienteS = num(ps.clientDeliveryFee) ?? Math.max(0, Number((entregaTotalS - freteSubsidioLojaS).toFixed(2)));
    const totalClienteS = num(ps.buyerTotal) ?? Number((produtosS + freteClienteS).toFixed(2));
    const platVendaS = num(ps.platformSalesFee) ?? 0;
    const platEntregaS = num(ps.platformDeliveryFee) ?? 0;
    const sellerS = num(order.taxas?.repasse) ?? num(ps.netSellerPayout) ?? 0;
    const driverS = num(order.taxas?.entregaMotorista) ?? num(ps.netDriverPayout) ?? 0;
    const asaasTotalS = num(order.asaasFeeAmount) ?? num(ps.asaasPixFeeFixed) ?? 0;
    const asaasSellerS = num(ps.asaasFeeSeller) ?? 0;
    const asaasDriverS = num(ps.asaasFeeDriver) ?? 0;
    const asaasPlatS = num(ps.asaasFeePlatform) ?? Math.max(0, Number((asaasTotalS - asaasSellerS - asaasDriverS).toFixed(2)));
    const pctVendaS = num(ps.platformSalesFeePercent);
    const pctFreteS = num(ps.deliveryPlatformFeePctApplied) ?? num(ps.platformDeliveryFeePercent);
    return {
      entregaTotal: entregaTotalS,
      freteCliente: freteClienteS,
      repasseLoja: oType === 'B2C' ? sellerS : 0,
      repasseForn: oType === 'B2B' ? sellerS : 0,
      repasseMoto: driverS,
      platVenda: platVendaS,
      platEntrega: platEntregaS,
      pctVenda: pctVendaS,
      pctFrete: pctFreteS,
      asaasTotal: asaasTotalS,
      asaasVendedor: asaasSellerS,
      asaasEntregador: asaasDriverS,
      asaasPlataforma: asaasPlatS,
      platLiquida: Number((platVendaS + platEntregaS - asaasPlatS).toFixed(2)),
      freteSubsidioLoja: freteSubsidioLojaS,
      totalCliente: totalClienteS,
      fromSnapshot: true
    };
  }
  const dist = order.distancia || 0;
  
  const entregaTotal = (order.taxas?.entregaTotal && Number(order.taxas.entregaTotal) > 0)
    ? Number(order.taxas.entregaTotal)
    : calculateOrderFreight(oType, dist, rates);

  let repasseLoja = 0, repasseForn = 0, repasseMoto = 0, platVenda = 0, platEntrega = 0;
  let freteSubsidioLoja = 0;
  let pctVenda: number | null = null;
  let pctFrete: number | null = null;

  if (oType === 'B2C') {
    const loja = order.lojaId ? storeUsers[order.lojaId] : null;
    const subPct = Number(loja?.freteSubsidyPct ?? 0) / 100;
    const freteLoja = Number((entregaTotal * subPct).toFixed(2));
    freteSubsidioLoja = (order.taxas?.entregaLoja && Number(order.taxas.entregaLoja) > 0)
      ? Number(order.taxas.entregaLoja)
      : freteLoja;
    
    pctVenda = Number(rates?.b2c_plat ?? 15);
    pctFrete = Number(rates?.b2c_mot_plat ?? 12);
    platVenda = (order.valor || 0) * (pctVenda / 100);
    platEntrega = entregaTotal * (pctFrete / 100);

    repasseLoja = (order.valor || 0) - platVenda - freteSubsidioLoja;
    const isFixed = String(rates?.courier_payment_mode || 'FIXED').toUpperCase() === 'FIXED';
    repasseMoto = isFixed 
      ? Number((entregaTotal - platEntrega).toFixed(2))
      : ((order as any).driver_amount || Number((entregaTotal - platEntrega).toFixed(2)));
  } else if (oType === 'B2B') {
    const forn = order.fornecedorId ? storeUsers[order.fornecedorId] : null;
    const subPct = Number(forn?.freteSubsidyPct ?? 0) / 100;
    const freteForn = Number((entregaTotal * subPct).toFixed(2));
    freteSubsidioLoja = (order.taxas?.entregaFornecedor && Number(order.taxas.entregaFornecedor) > 0)
      ? Number(order.taxas.entregaFornecedor)
      : freteForn;

    pctVenda = Number(rates?.b2b_plat ?? 15);
    pctFrete = Number(rates?.b2b_mot_plat ?? 12);
    platVenda = (order.valor || 0) * (pctVenda / 100);
    platEntrega = entregaTotal * (pctFrete / 100);

    repasseForn = (order.valor || 0) - platVenda - freteSubsidioLoja;
    const isFixed = String(rates?.transporter_payment_mode || 'FIXED').toUpperCase() === 'FIXED';
    repasseMoto = isFixed
      ? Number((entregaTotal - platEntrega).toFixed(2))
      : ((order as any).driver_amount || Number((entregaTotal - platEntrega).toFixed(2)));
  } else if (oType === 'COLETA') {
    pctVenda = 0;
    pctFrete = Number(rates?.col_mot_plat ?? 12);
    platEntrega = entregaTotal * (pctFrete / 100);
    const isFixed = String(rates?.ecopoint_payment_mode || 'FIXED').toUpperCase() === 'FIXED';
    repasseMoto = isFixed
      ? Number((entregaTotal - platEntrega).toFixed(2))
      : ((order as any).driver_amount || Number((entregaTotal - platEntrega).toFixed(2)));
  }

  const freteCliente = Math.max(0, Number((entregaTotal - freteSubsidioLoja).toFixed(2)));
  const produtosVal = oType === 'COLETA' ? 0 : (order.valor || 0);
  const totalCliente = num(order.totalValue) ?? Number((produtosVal + freteCliente).toFixed(2));

  return {
    entregaTotal,
    freteCliente,
    repasseLoja,
    repasseForn,
    repasseMoto,
    platVenda,
    platEntrega,
    pctVenda,
    pctFrete,
    // Pedidos antigos (sem snapshot): estimativa com as taxas atuais, sem a tarifa Asaas
    asaasTotal: 0,
    asaasVendedor: 0,
    asaasEntregador: 0,
    asaasPlataforma: 0,
    platLiquida: Number((platVenda + platEntrega).toFixed(2)),
    freteSubsidioLoja,
    totalCliente,
    fromSnapshot: false
  };
}

interface AppState {
  cities: City[];
  rates: CityRates;
  users: Record<string, User>;
  orders: Order[];
  orderCounter: number;
  currentUser: User | null;
  clearPassword?: string;
  cart: {
    storeId: string | null;
    items: {
      id: string;
      name: string;
      quantity: number;
      price: number;
      selectedComplements?: string[];
      notes?: string;
    }[];
  };
  
  // Ações
  login: (userId: string) => void;
  loginWithCredentials: (email: string, pass: string) => Promise<boolean>;
  registerUser: (data: Omit<User, 'id'>) => Promise<User | null>;
  fetchLojas: (force?: boolean) => Promise<void>;
  /** R68c: recarrega só a vitrine de uma loja (leve), para o cliente ver esgotado/disponível e preços na hora */
  refreshStorefront: (partnerId: string) => Promise<void>;
  logout: () => void;
  linkAsaasAccount: (userId: string, walletId: string) => Promise<void>;
  fetchRates: (force?: boolean) => Promise<void>;
  saveRates: (newRates: Partial<AppState['rates']>) => Promise<void>;
  criarPedido: (tipo: 'B2C' | 'B2B' | 'COLETA', targetId?: string, deliveryInfo?: { address?: string; lat?: number; lng?: number; reference?: string; isCustomAddress?: boolean }, overrideCpf?: string) => Promise<any>;
  acaoPedido: (orderId: string, action: string, pinStr?: string, reasonStr?: string) => Promise<boolean | void>;
  incrementAdminBalances: (order: Order) => Promise<void>;
  setFreteSubsidy: (userId: string, pct: number) => Promise<void>;
  updateUserStatus: (userId: string, status: 'active' | 'paused' | 'blocked') => Promise<void>;
  updateUserLocation: (userId: string, lat: number, lng: number) => Promise<void>;
  setLocalUserLocation: (userId: string, lat: number, lng: number) => void;
  deleteUser: (userId: string) => Promise<void>;
  changePassword: (userId: string, newPassword: string) => void;
  updateCpfCnpj: (cpfCnpj: string) => Promise<void>;
  updateUserPrice: (userId: string, b2cPrices?: { popular?: number; medio?: number; grosso?: number; branco?: number; congelado?: number }, b2bPrice?: number) => Promise<void>;
  addProduct: (userId: string, product: Product) => Promise<void>;
  updateProduct: (userId: string, productId: string, updatedData: Partial<Product>) => Promise<void>;
  removeProduct: (userId: string, productId: string) => Promise<void>;
  toggleProductAvailability: (userId: string, productId: string) => Promise<void>;
  toggleAcaiAvailability: (userId: string, type: 'popular' | 'medio' | 'grosso' | 'branco' | 'congelado') => Promise<void>;
  updateAcaiImage: (userId: string, type: 'popular' | 'medio' | 'grosso' | 'branco' | 'congelado', imageUrl?: string) => Promise<void>;
  updateStorePhoto: (userId: string, photoUrl?: string) => Promise<void>;
  updateUserPhoto: (userId: string, photoUrl?: string) => Promise<void>;
  updateAcaiDescriptions: (userId: string, descriptions: { popular?: string; medio?: string; grosso?: string; branco?: string; congelado?: string }) => Promise<void>;
  toggleB2BAvailability: (userId: string) => Promise<void>;
  updateB2BImage: (userId: string, imageUrl?: string) => Promise<void>;
  fetchOrders: (userId: string, force?: boolean) => Promise<void>;
  fetchAllUsers: (force?: boolean) => Promise<void>;
  setupRealtime: (userId: string) => void;
  clearData: (password?: string) => Promise<void>;
  updateUserName: (userId: string, name: string) => Promise<void>;
  markPayoutDone: (orderIds: string[], role: 'seller' | 'driver', partnerId?: string) => Promise<void>;
  rateDriver: (orderId: string, rating: number, comment?: string) => Promise<void>;

  // Cidades
  fetchCities: () => Promise<void>;
  addCity: (name: string) => Promise<void>;
  updateCityStatus: (id: string, status: 'active' | 'paused') => Promise<void>;
  saveCityRates: (cityId: string, cityRates: CityRates) => Promise<void>;
  deleteCity: (id: string) => Promise<void>;
  
  // Auto Refresh
  startAutoRefresh: () => void;
  stopAutoRefresh: () => void;
  
  // Carrinho
  addToCart: (storeId: string, item: { id: string; name: string; price: number; quantity?: number; selectedComplements?: string[]; notes?: string }) => void;
  removeFromCart: (itemId: string) => void;
  updateCartQuantity: (itemId: string, quantity: number) => void;
  clearCart: () => void;

  // Realtime
  upsertOrder: (order: Order) => void;
  startRealtime: (opts?: { lite?: boolean }) => void;
}

// Para manter referência ao channel e evitar duplicatas
let autoRefreshInterval: any = null;
// Correção 11/12/2026 (sobrecarga do banco): trava contra ciclos sobrepostos e
// limite na checagem automática de Pix pendente.
let autoRefreshInFlight = false;
let lastPendingPixCheckAt = 0;
const PENDING_PIX_CHECK_INTERVAL_MS = 60_000; // no máximo 1 rodada por minuto
const PENDING_PIX_MAX_AGE_MS = 60 * 60 * 1000; // só pedidos criados há menos de 1 hora
const PENDING_PIX_MAX_PER_CYCLE = 3; // no máximo 3 consultas por rodada
let visibilityRefreshBound = false;
let supabaseChannel: any = null;
// R68 (11/12/2026): canal separado para acompanhar só os usuários que interessam
// (o próprio usuário + motoristas dos pedidos ativos). Evita que cada GPS de motoboy
// seja enviado para todos os aparelhos abertos.
let usersTrackingChannel: any = null;
let usersTrackingKey = '';
// R68d: o tempo real já foi iniciado alguma vez nesta aba (para reiniciar ao trocar de conta)
let realtimeStartedOnce = false;
// R68f: para quem o canal atual foi aberto (evita reabrir à toa e o canal "fantasma")
let realtimeChannelUserKey = '';
let ordersDebounceTimer: any = null;
let lastFetchAllUsersTime = 0;
// R70b: intervalo mínimo entre buscas da lista de usuários/lojas (trava anti-loop)
const USERS_FETCH_MIN_GAP_MS = 4000;
let usersTrailingTimer: ReturnType<typeof setTimeout> | null = null;
let lojasTrailingTimer: ReturnType<typeof setTimeout> | null = null;
let realtimeReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let sleepGraceTimer: ReturnType<typeof setTimeout> | null = null;
let isLoggingOut = false;
// Depois que o parceiro salva preço/descrição/subsídio, a busca periódica (4 s) pode trazer
// o valor antigo do banco e desfazer a edição na tela. Durante esta janela mantemos o valor local.
let priceEditLockUntil = 0;
const markPriceEdit = () => { priceEditLockUntil = Date.now() + 20000; };
const keepLocalPrices = (prev: any, next: any) => (prev && Date.now() < priceEditLockUntil)
  ? { ...next, priceB2C: prev.priceB2C, priceB2B: prev.priceB2B, descriptionsB2C: prev.descriptionsB2C, freteSubsidyPct: prev.freteSubsidyPct,
      // R68b: disponibilidade (esgotado/disponível) e fotos também ficam com o valor local durante a janela
      availabilityB2C: prev.availabilityB2C, imagesB2C: prev.imagesB2C }
  : next;
let lastFetchLojasTime = 0;
let lastFetchRatesTime = 0;
const lastFetchOrdersTime: Record<string, number> = {};

// R40 (desempenho): mudanças em users/storefronts/products chegam em rajada pelo Realtime.
// Em vez de recarregar todos os usuários e lojas a cada evento, agrupa em uma recarga só.
let usersRefetchTimer: any = null;
// Assinatura dos campos (exceto GPS) de cada usuário, para reconhecer quando o evento
// do Realtime foi só uma atualização de posição e evitar recarregar a lista inteira.
const USER_SIG_FIELDS = ['name', 'role', 'phone', 'telefone', 'endereco', 'address', 'cidade', 'bairro', 'vehicle_type', 'is_online', 'status', 'asaas_wallet_id', 'asaas_account_status', 'split_enabled', 'is_admin', 'dispatch_mode', 'serve_mode'];
const userRowSig: Record<string, string> = {};
const buildUserRowSig = (row: any) => USER_SIG_FIELDS.map(k => String(row?.[k] ?? '')).join('|');
// R40: envio do GPS limitado (antes: a cada leitura do celular, gerando recarga em todos os apps)
const lastLocationSent: Record<string, { t: number; lat: number; lng: number }> = {};
const LOCATION_MIN_INTERVAL_MS = 20000;
const LOCATION_MIN_MOVE_M = 15;
const LOCATION_FORCE_MOVE_M = 150;

// R41: modo "leve" (painel do motoboy). Não baixa cardápio, fotos e produtos de todas as lojas;
// só o necessário para as corridas (nome, endereço, GPS, status). Mantém o que já estiver na memória.
let catalogLite = false;
const LITE_PRESERVED_USER_KEYS = ['products', 'photo', 'priceB2B', 'priceB2C', 'availabilityB2C', 'imagesB2C', 'descriptionsB2C', 'availabilityB2B', 'imagesB2B', 'descriptionsB2B', 'storefronts'];

// R41: o que vai para o armazenamento do navegador não leva fotos embutidas (data:...) dos outros
// usuários. Elas voltam do servidor ao abrir; o perfil do próprio usuário é guardado completo.
const isDataUrl = (v: any) => typeof v === 'string' && v.startsWith('data:');
const slimImageMap = (m: any) => (m && typeof m === 'object' && !Array.isArray(m))
  ? Object.fromEntries(Object.entries(m).filter(([, v]) => !isDataUrl(v)))
  : m;
const slimUserForPersist = (u: any) => {
  if (!u || typeof u !== 'object') return u;
  return {
    ...u,
    photo: isDataUrl(u.photo) ? undefined : u.photo,
    imagesB2C: slimImageMap(u.imagesB2C),
    imagesB2B: slimImageMap(u.imagesB2B),
    products: Array.isArray(u.products)
      ? u.products.map((p: any) => (p && (isDataUrl(p.imageUrl) || isDataUrl(p.photo)))
          ? { ...p, imageUrl: isDataUrl(p.imageUrl) ? undefined : p.imageUrl, photo: isDataUrl(p.photo) ? undefined : p.photo }
          : p)
      : u.products,
    storefronts: Array.isArray(u.storefronts)
      ? u.storefronts.map((sf: any) => ({ id: sf?.id, store_name: sf?.store_name, partner_id: sf?.partner_id }))
      : u.storefronts,
  };
};
const distanceMeters = (lat1: number, lng1: number, lat2: number, lng2: number) => {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

// Mescla só os campos definidos (listas públicas não trazem CPF, chave Pix, e-mail etc.;
// não podem apagar esses dados do perfil do próprio usuário logado)
function definedOnly<T extends Record<string, any>>(obj: T): Partial<T> {
  const out: Record<string, any> = {};
  Object.keys(obj).forEach(k => { if (obj[k] !== undefined) out[k] = obj[k]; });
  return out as Partial<T>;
}

// Preserva campos privados do currentUser (email, cpfCnpj, pixKey, asaasAccountId etc.)
// quando alguma action atualiza o usuário a partir de state.users[userId].
function mergeCurrentUserPatch(
  currentUser: User | null,
  dictUser: User | undefined,
  patch: Partial<User>
): User | null {
  if (!currentUser) return null;
  return {
    ...(dictUser ? definedOnly(dictUser) : {}),
    ...currentUser,
    ...patch
  };
}

// Correção 11/12/2026: distingue senha errada de falha de rede/servidor no login
let lastLoginErrorKind: 'invalid' | 'network' | null = null;
export function getLastLoginErrorKind() { return lastLoginErrorKind; }
function classifyLoginError(error: any): 'invalid' | 'network' {
  if (!error) return 'invalid';
  const status = Number(error.status ?? 0);
  const name = String(error.name || '');
  const msg = String(error.message || '');
  if (name === 'AuthRetryableFetchError' || status === 0 || status >= 500 || status === 408 || status === 429 ||
      /fetch|network|timeout|timed out|failed to fetch|load failed/i.test(msg)) {
    return 'network';
  }
  return 'invalid';
}

export async function getAuthHeaders() {
  const { data: { session } } = await supabase.auth.getSession();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  if (session?.access_token) {
    headers['Authorization'] = `Bearer ${session.access_token}`;
  }
  return headers;
}

const DB_DEFAULTS = {
  rates: {
    b2c_plat: 15, b2c_km: 4, b2c_mot_plat: 12,
    b2b_plat: 15, b2b_km: 4, b2b_mot_plat: 12,
    col_plat: 10, col_km: 7.5, col_mot_plat: 12, col_valor: 50,
    payout_time: '22:00',
    courier_payment_mode: 'FIXED' as const,
    courier_fixed_fee: 4,
    transporter_payment_mode: 'FIXED' as const,
    transporter_fixed_fee: 4,
    ecopoint_payment_mode: 'FIXED' as const,
    ecopoint_fixed_fee: 7.5,
    asaas_fee_split_actors: 3,
    asaas_pix_fee_fixed: 0.99
  } as CityRates,
  cities: [] as City[],
  users: {} // Remover usuários fixos para prevenir vazamento de credenciais
};

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      cities: DB_DEFAULTS.cities,
      rates: DB_DEFAULTS.rates,
      users: DB_DEFAULTS.users,
      orders: [],
      orderCounter: 1,
      currentUser: null, // Usuário não logado inicialmente
      cart: { storeId: null, items: [] },
      
      login: (userId) => {
        const user = get().users[userId];
        if (user) {
           set({ currentUser: user });
           get().setupRealtime(userId);
           get().fetchRates();
           get().fetchOrders(userId);
           get().startAutoRefresh();
        }
      },

      loginWithCredentials: async (email, pass) => {
        lastLoginErrorKind = null;
        let authData: any = null;
        let error: any = null;
        try {
          const r = await supabase.auth.signInWithPassword({ email: String(email || '').trim().toLowerCase(), password: pass });
          authData = r.data;
          error = r.error;
        } catch (eNet) {
          console.error("Login Error (rede):", eNet);
          lastLoginErrorKind = 'network';
          return false;
        }
        if (error || !authData?.user) {
          console.error("Login Error:", error);
          lastLoginErrorKind = classifyLoginError(error);
          return false;
        }

        // Perfil completo só do próprio usuário (users tem SELECT por coluna desde a migration 20261006030000)
        const { data: userProfile } = await supabase.rpc('get_my_profile_json');
        if (userProfile) {
          const stLower = String(userProfile.status || '').toLowerCase();
          if (['blocked', 'bloqueado', 'suspended', 'suspenso'].includes(stLower)) {
            supabase.auth.signOut().catch(() => {});
            alert('Conta bloqueada pelo administrador.');
            return false;
          }
          
          const rNorm = String(userProfile.role || '').toUpperCase();
          const appRole = (rNorm === 'PARTNER' || rNorm === 'LOJA' || rNorm === 'BATEDEIRA') ? 'loja' :
                          (rNorm === 'SUPPLIER' || rNorm === 'FORNECEDOR') ? 'fornecedor' :
                          (rNorm === 'COURIER' || rNorm === 'MOTORISTA' || rNorm === 'MOTOBOY' || rNorm === 'CAMINHAO' || rNorm === 'DRIVER') ? 'motorista' :
                          (rNorm === 'ADMIN') ? 'admin' :
                          (userProfile.role ? String(userProfile.role).toLowerCase() : 'cliente');
          
          const sf = extractStorefront(userProfile.storefronts);
          const sfMeta = parseStorefrontMeta(sf?.logo_url);

          // Map DB user to AppUser
          const loggedUser: User = {
            id: userProfile.id,
            role: appRole as Role,
            name: sf?.store_name || userProfile.name,
            telefone: userProfile.phone,
            endereco: userProfile.endereco,
            email: userProfile.email,
            cidade: userProfile.cidade,
            bairro: userProfile.bairro,
            lat: userProfile.latitude || 0,
            lng: userProfile.longitude || 0,
            icon: appRole === 'loja' ? '🏪' : appRole === 'fornecedor' ? '🏭' : appRole === 'motorista' ? '🛵' : '👤',
            photo: sfMeta.storePhoto || (sf?.logo_url && !sf.logo_url.startsWith('{') ? sf.logo_url : undefined),
            veiculo: userProfile.vehicle_type === 'MOTO' ? 'Moto' : userProfile.vehicle_type === 'TRUCK' ? 'Caminhão' : userProfile.vehicle_type === 'DUMP_TRUCK' ? 'Caçamba' : undefined,
            status: userProfile.status as 'active'|'paused'|'blocked',
            asaasLinked: !!(userProfile.asaas_wallet_id || userProfile.pix_key),
            asaasWalletId: isValidAsaasWalletId(userProfile.asaas_wallet_id) ? userProfile.asaas_wallet_id : (isValidAsaasWalletId(userProfile.pix_key) ? userProfile.pix_key : undefined),
            priceB2B: sf?.price_b2b ?? 140,
            priceB2C: sf ? {
                popular: sf.price_b2c_popular ?? 20,
                medio: sf.price_b2c_medio ?? 26,
                grosso: sf.price_b2c_grosso ?? 35,
                branco: sfMeta.priceB2C?.branco ?? 38,
                congelado: sfMeta.priceB2C?.congelado ?? 35
            } : undefined,
            availabilityB2C: sfMeta.availabilityB2C || { popular: true, medio: true, grosso: true, branco: true },
            imagesB2C: sfMeta.imagesB2C || {},
            descriptionsB2C: sfMeta.descriptionsB2C || {},
            availabilityB2B: sfMeta.availabilityB2B || { lata: true },
            imagesB2B: sfMeta.imagesB2B || {},
            descriptionsB2B: sfMeta.descriptionsB2B || {},
            freteSubsidyPct: sf?.frete_subsidy_pct ?? 0,
            pixKey: userProfile.pix_key,
            isFounderSubsidized: userProfile.is_founder_subsidized !== false && (userProfile.is_founder_subsidized === true || !!userProfile.asaas_wallet_id || !!userProfile.pix_key),
            activationPaid: userProfile.activation_paid !== false,
            activationPaymentId: userProfile.activation_payment_id,
            asaasAccountId: userProfile.asaas_account_id,
            asaas_account_status: userProfile.asaas_account_status || undefined,
            products: mapDbProducts(sf?.products),
            cpfCnpj: userProfile.cpf_cnpj,
            dispatch_mode: (userProfile.dispatch_mode as any) || 'ALL',
            serve_mode: (userProfile.serve_mode as any) || 'ALL'
          };
          
          set((state) => ({ currentUser: loggedUser, users: { ...state.users, [loggedUser.id]: loggedUser } }));

          // R32: a subconta Asaas não é mais aberta sozinha no login (o Asaas cobra cada abertura).
          // O parceiro abre em "Minha conta Asaas" quando estiver pronto para enviar documento e selfie.

          get().setupRealtime(loggedUser.id);
          get().fetchRates();
          get().fetchOrders(loggedUser.id);
          get().startAutoRefresh();
          return true;
        }

        return false;
      },

      logout: () => {
         isLoggingOut = true;
         get().stopAutoRefresh();
         if (ordersDebounceTimer) { clearTimeout(ordersDebounceTimer); ordersDebounceTimer = null; }
         if (usersRefetchTimer) { clearTimeout(usersRefetchTimer); usersRefetchTimer = null; }
         if (usersTrailingTimer) { clearTimeout(usersTrailingTimer); usersTrailingTimer = null; }
         if (lojasTrailingTimer) { clearTimeout(lojasTrailingTimer); lojasTrailingTimer = null; }
         if (realtimeReconnectTimer) { clearTimeout(realtimeReconnectTimer); realtimeReconnectTimer = null; }
         if (sleepGraceTimer) { clearTimeout(sleepGraceTimer); sleepGraceTimer = null; }
         if (typeof window !== 'undefined') {
           import('@/lib/pushClient').then(({ disablePush }) => disablePush()).catch(() => {});
         }
         set({ currentUser: null });
         supabaseChannel = null;
         realtimeChannelUserKey = '';
         usersTrackingChannel = null;
         usersTrackingKey = '';
         setRealtimeStatus('off');
         try { supabase.removeAllChannels(); } catch (_e) {}
         setTimeout(() => { isLoggingOut = false; }, 100);
      },

      registerUser: async (data) => {
        // R59: tudo que pode recusar o cadastro é conferido ANTES de criar o login no Supabase Auth.
        // Antes, um CPF inválido era recusado depois do signUp e deixava um login sem perfil.
        const cleanEmail = String(data.email || '').trim().toLowerCase();
        const cleanedCpfCnpj = data.cpfCnpj ? String(data.cpfCnpj).replace(/\D/g, '') : null;
        const isPartnerRole = data.role === 'loja' || data.role === 'fornecedor' || data.role === 'motorista';

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          alert("Informe um e-mail válido (ex.: nome@gmail.com).");
          return null;
        }
        // R59: sem senha padrão — antes, senha vazia virava "123456"
        if (!data.password || String(data.password).length < 6) {
          alert("A senha precisa ter pelo menos 6 caracteres.");
          return null;
        }
        // R58/R59 — Dígitos verificadores pelo validador único (lib/document). Sem checagem de
        // CPF/CNPJ repetido: o navegador não lê cpf_cnpj (R16) e o mesmo documento pode ter
        // várias contas no app (R47).
        if (cleanedCpfCnpj || isPartnerRole) {
          const docError = cpfCnpjErrorMessage(cleanedCpfCnpj);
          if (docError) {
            alert(docError);
            return null;
          }
        }

        await supabase.auth.signOut(); // Wipe any stale sessions from localStorage

        // Resolve código de indicação (campo do formulário, URL, cookie ou localStorage) e origem do cadastro
        const resolvedAffiliateRef =
          String(data.referralCode || '').trim().toUpperCase() ||
          getStoredAffiliateRef() ||
          null;
        const signupOriginMeta = detectSignupOrigin(resolvedAffiliateRef);

        const signUpRes = await supabase.auth.signUp({
          email: cleanEmail,
          password: String(data.password),
          options: {
            data: signupOriginMeta,
          },
        });
        let authData = signUpRes.data;
        const authError = signUpRes.error;

        if (authError) {
          const isAlreadyRegistered = authError.message?.toLowerCase().includes('already registered') || 
                                     authError.message?.toLowerCase().includes('already in use');

          if (isAlreadyRegistered) {
            const { data: signInData } = await supabase.auth.signInWithPassword({
              email: cleanEmail,
              password: String(data.password),
            });

            if (signInData?.user) {
              const { data: existingProfile } = await supabase.from('users').select('id').eq('id', signInData.user.id).maybeSingle();
              if (!existingProfile) {
                authData = signInData;
              } else {
                alert("Este e-mail já está cadastrado no AçaíFood. Por favor, faça login na tela de login.");
                return null;
              }
            } else {
              alert("Este e-mail já está cadastrado. Por favor, faça login ou tente com outro e-mail.");
              return null;
            }
          } else {
            console.error("Auth Signup Error:", authError);
            alert(`Erro ao registrar: ${authError?.message}`);
            return null;
          }
        }

        if (!authData?.user) {
          alert("Não foi possível gerar a conta. Verifique suas credenciais.");
          return null;
        }

        const newUser: User = { ...data, email: cleanEmail, id: authData.user.id };
        
        // Insert into public.users
        const dbRole = newUser.role === 'loja' ? 'PARTNER' : 
                       newUser.role === 'fornecedor' ? 'SUPPLIER' : 
                       newUser.role === 'motorista' ? 'COURIER' : 'CLIENT';
                       
        const vehicleType = newUser.veiculo === 'Moto' ? 'MOTO' : 
                            newUser.veiculo === 'Caminhão' ? 'TRUCK' : 
                            newUser.veiculo === 'Caçamba' ? 'DUMP_TRUCK' : null;


        // Trava de Vagas e Custo: Determina se o parceiro tem vaga gratuita ou taxa comercial
        let isFreePartner = true;

        if (dbRole !== 'CLIENT') {
          try {
            const actRes = await fetch('/api/asaas/activation');
            if (actRes.ok) {
              const actInfo = await actRes.json();
              if (actInfo.activationEnabled && actInfo.freeSlotsRemaining <= 0) {
                isFreePartner = false;
              }
            }
          } catch (_e) {}
        }

        // Verificação de código de indicação de afiliado parceiro (campo, URL, cookie ou localStorage)
        const affiliateRefCode: string | null = resolvedAffiliateRef;

        const insertPayload: any = {
          id: newUser.id,
          role: dbRole,
          name: newUser.name,
          phone: newUser.telefone,
          endereco: newUser.endereco,
          email: newUser.email,
          cidade: newUser.cidade,
          bairro: newUser.bairro,
          latitude: newUser.lat,
          longitude: newUser.lng,
          vehicle_type: vehicleType,
          pix_key: dbRole !== 'CLIENT' ? (cleanedCpfCnpj || newUser.pixKey) : newUser.pixKey,
          cpf_cnpj: cleanedCpfCnpj,
          status: 'active',
          split_enabled: false
        };

        let { error: dbError } = await supabase.from('users').insert(insertPayload);

        if (dbError) {
          console.error("DB Insert Error:", dbError);
          // R58 — Mensagens amigáveis em português
          const msg = dbError.message || '';
          // R59: o mesmo CPF/CNPJ pode ter várias contas (R47) — não culpar o CPF por qualquer erro
          if (msg.includes('CPF/CNPJ inválido')) {
            alert("CPF/CNPJ inválido. Confira os números e tente novamente.");
          } else if ((msg.includes('duplicate') || msg.includes('unique')) && msg.includes('email')) {
            alert("Este e-mail já está cadastrado. Por favor, faça login ou utilize outro e-mail.");
          } else if (msg.includes('duplicate') || msg.includes('unique')) {
            alert("Já existe um cadastro com estes dados. Faça login ou fale com o suporte.");
          } else {
            alert("Não foi possível salvar seu cadastro. Verifique sua conexão e tente novamente. Se o problema persistir, entre em contato com o suporte.");
          }
          return null;
        }

        // Se o usuário possui código de indicação de afiliado parceiro, vincula via endpoint seguro
        if (affiliateRefCode && newUser.id) {
          try {
            // R64: a rota exige login; o vínculo vale só para a própria conta recém-criada
            const attachRes = await fetch('/api/affiliates/attach-referral', {
              method: 'POST',
              headers: await getAuthHeaders(),
              body: JSON.stringify({
                userId: newUser.id,
                referralCode: affiliateRefCode
              })
            });
            const attachData = await attachRes.json().catch(() => ({}));
            if (attachData?.success) {
              if (typeof document !== 'undefined') {
                document.cookie = 'affiliate_ref=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax';
                try {
                  localStorage.removeItem('affiliate_ref');
                } catch (_e) {}
              }
            }
          } catch (attachErr) {
            console.warn('[Affiliate] Erro ao vincular indicação via API:', attachErr);
          }
        }

        // Se for parceiro ou fornecedor, cria vitrine e sub-conta Asaas automaticamente
        if (dbRole === 'PARTNER' || dbRole === 'SUPPLIER') {
            // R60: confere se a vitrine foi criada; tenta de novo uma vez (falha de rede no cadastro)
            const storefrontPayload = {
                partner_id: newUser.id,
                store_name: newUser.name,
                frete_subsidy_pct: newUser.freteSubsidyPct || 0,
                price_b2b: newUser.priceB2B,
                price_b2c_popular: newUser.priceB2C?.popular,
                price_b2c_medio: newUser.priceB2C?.medio,
                price_b2c_grosso: newUser.priceB2C?.grosso
            };
            for (let attempt = 0; attempt < 2; attempt++) {
                const { error: sfErr } = await supabase.from('storefronts').insert(storefrontPayload);
                // Já existe (partner_id é único) = vitrine criada numa tentativa anterior
                if (!sfErr || String(sfErr.code) === '23505') break;
                console.error(`[Cadastro] Falha ao criar a vitrine (tentativa ${attempt + 1}):`, sfErr.message);
                if (attempt === 0) await new Promise(r => setTimeout(r, 800));
            }

            // A subconta Asaas NÃO é criada aqui: o cadastro registra primeiro os aceites
            // (cl. 8.2.4) e só então chama /api/asaas/subaccount com os dados de KYC.
        }

        void isFreePartner;

        newUser.status = 'active';

        const state = get();
        set({ users: { ...state.users, [newUser.id]: newUser }, currentUser: newUser });
        return newUser;
      },
      
      addToCart: (storeId, item) => {
        set(state => {
          const currentStoreId = state.cart.storeId;
          const newItems = currentStoreId === storeId ? [...state.cart.items] : [];
          
          const itemCompKey = (item.selectedComplements || []).slice().sort().join('|');
          const itemNoteKey = (item.notes || '').trim().toLowerCase();
          
          const existingItemIndex = newItems.findIndex(i => {
            const iCompKey = (i.selectedComplements || []).slice().sort().join('|');
            const iNoteKey = (i.notes || '').trim().toLowerCase();
            return i.id === item.id && iCompKey === itemCompKey && iNoteKey === itemNoteKey;
          });

          if (existingItemIndex >= 0) {
            newItems[existingItemIndex].quantity += (item.quantity || 1);
          } else {
            newItems.push({
              id: item.id,
              name: item.name,
              price: item.price,
              quantity: item.quantity || 1,
              selectedComplements: item.selectedComplements || [],
              notes: item.notes || ''
            });
          }
          
          return { cart: { storeId, items: newItems } };
        });
      },
      
      removeFromCart: (itemId) => {
        set(state => ({
          cart: {
            ...state.cart,
            items: state.cart.items.filter(i => i.id !== itemId)
          }
        }));
      },
      
      updateCartQuantity: (itemId, quantity) => {
        set(state => ({
          cart: {
            ...state.cart,
            items: state.cart.items.map(i => i.id === itemId ? { ...i, quantity: Math.max(1, quantity) } : i)
          }
        }));
      },
      
      clearCart: () => {
        set({ cart: { storeId: null, items: [] } });
      },

      upsertOrder: (order) => {
          set(state => {
              const existingIndex = state.orders.findIndex(o => o.id === order.id);
              if (existingIndex >= 0) {
                  const newOrders = [...state.orders];
                  newOrders[existingIndex] = order;
                  return { orders: newOrders };
              } else {
                  return { orders: [order, ...state.orders] };
              }
          });
      },

      startRealtime: (opts?: { lite?: boolean }) => {
          const currentUser = get().currentUser;
          catalogLite = !!opts?.lite;
          
          get().fetchRates();
          if (currentUser) {
              // Usuário logado: fetchAllUsers já traz lojas, produtos e usuários em uma consulta só (sem duplicar com fetchLojas)
              get().fetchAllUsers(true);
              // R68: depois de carregar os pedidos, ajusta quem acompanhar no mapa
              Promise.resolve(get().fetchOrders(currentUser.id)).then(() => syncUsersTracking()).catch(() => {});
          } else if (!catalogLite) {
              get().fetchLojas(true);
          }
          get().startAutoRefresh();

          // R68d: remove o canal antigo de verdade (unsubscribe sozinho deixa o canal no cliente
          // e o próximo supabase.channel() com o mesmo nome podia reaproveitar um canal fechando)
          realtimeStartedOnce = true;
          // R68f: se o canal já está aberto (ou abrindo) para o mesmo login, não reabre.
          // Reabrir em seguida reaproveitava o canal que estava fechando e ele terminava sem assinaturas.
          const rtKeyNow = currentUser?.id || 'anon';
          const chState = String(supabaseChannel?.state || '');
          if (supabaseChannel && realtimeChannelUserKey === rtKeyNow && (chState === 'joined' || chState === 'joining')) {
              return;
          }
          if (usersTrackingChannel) {
              try { supabase.removeChannel(usersTrackingChannel); } catch (_e) {}
              usersTrackingChannel = null;
              usersTrackingKey = '';
          }
          const previousChannel = supabaseChannel;
          supabaseChannel = null;
          realtimeChannelUserKey = rtKeyNow;
          setRealtimeStatus('connecting');

          initAudioUnlock();

          // R40: agrupa recargas de usuários/lojas disparadas pelo Realtime
          // R70: no máximo 1 a cada 15 s (antes 3 s). Com o tempo real funcionando em todos os
          // aparelhos, cada mudança recarregava a lista inteira em todos eles e travava o banco.
          const scheduleUsersRefetch = () => {
              if (usersRefetchTimer) return;
              usersRefetchTimer = setTimeout(() => {
                  usersRefetchTimer = null;
                  if (get().currentUser) get().fetchAllUsers(true);
                  else if (!catalogLite) get().fetchLojas(true);
              }, 15000);
          };

          // R68: perfil de quem está assinando, para filtrar o Realtime no servidor
          const rtUser = get().currentUser;
          const rtRole = String(rtUser?.role || '').toLowerCase();
          const rtIsAdmin = rtRole === 'admin';
          const rtIsDriver = ['motorista', 'motoboy', 'caminhao', 'courier', 'driver'].includes(rtRole);
          const rtStorefrontId = rtUser?.storefrontId || (rtUser ? get().users?.[rtUser.id]?.storefrontId : undefined);

          // Filtros de pedidos por perfil (o RLS já limitava o que cada um recebe;
          // o filtro faz o servidor descartar antes, sem checar RLS para cada aparelho)
          const ordersFilters: (string | undefined)[] = [];
          // R68e: filtros desligados por enquanto. Com eles o canal dizia "conectado", mas o
          // servidor não registrava as assinaturas. Volta ao formato antigo, que funciona.
          const USE_RT_FILTERS = false;
          if (!USE_RT_FILTERS) {
              ordersFilters.push(undefined);
          } else if (rtUser) {
              if (rtIsAdmin) {
                  ordersFilters.push(undefined);
              } else if (rtIsDriver) {
                  ordersFilters.push(`driver_id=eq.${rtUser.id}`);
                  ordersFilters.push('status=in.(READY,SEARCHING_OPERATOR,ready,PAID)');
              } else {
                  ordersFilters.push(`buyer_id=eq.${rtUser.id}`);
                  if (rtStorefrontId) {
                      ordersFilters.push(`seller_storefront_id=eq.${rtStorefrontId}`);
                  } else if (rtRole === 'loja' || rtRole === 'batedeira' || rtRole === 'fornecedor') {
                      // Sem o id da loja ainda: mantém o comportamento antigo (sem filtro)
                      ordersFilters.length = 0;
                      ordersFilters.push(undefined);
                  }
              }
          }

          const ordersHandler = (payload: any) => {
                      const newOrder = payload?.new;
                      const eventType = payload?.eventType;
                      const u = get().currentUser;

                      if (u && newOrder) {
                        const userRole = String(u.role || '').toLowerCase();
                        // 1. Sinal sonoro de Novo Pedido para Lojas / Batedeiras & Fornecedores
                        if (
                          (userRole === 'loja' || userRole === 'batedeira' || userRole === 'fornecedor') &&
                          (
                            newOrder.loja_id === u.id || newOrder.lojaId === u.id || 
                            newOrder.fornecedor_id === u.id || newOrder.fornecedorId === u.id ||
                            newOrder.seller_storefront_id === u.id || (u.storefrontId && newOrder.seller_storefront_id === u.storefrontId)
                          ) &&
                          newOrder.status !== 'aguardando_pagamento' && newOrder.status !== 'PENDING' &&
                          (newOrder.status === 'pendente' || newOrder.status === 'PAID' || newOrder.status === 'preparo' || newOrder.status === 'PREPARING' || newOrder.status === 'aguardando_loja')
                        ) {
                          triggerAlert('pedido', String(newOrder.id), 'Novo pedido no AçaíFood!', 'Um cliente acabou de pagar. Abra o painel para preparar o pedido.');
                        }
                        // 2. Sinal sonoro de Nova Chamada de Frete/Entrega filtrado por modal/veículo (R80 AL-13)
                        else if (
                          (userRole === 'motorista' || userRole === 'motoboy' || userRole === 'caminhao') &&
                          (newOrder.status === 'pronto' || newOrder.status === 'READY' || newOrder.status === 'SEARCHING_OPERATOR' || (newOrder.order_type === 'COLETA' && (newOrder.status === 'READY' || newOrder.status === 'PAID' || newOrder.status === 'pronto'))) &&
                          (!newOrder.driver_id && !newOrder.motorista_id || newOrder.driver_id === u.id || newOrder.motorista_id === u.id)
                        ) {
                          const oType = String(newOrder.order_type || 'B2C').toUpperCase();
                          const uVeh = String(u.veiculo || '').toLowerCase();
                          const isTruckDriver = userRole === 'caminhao' || uVeh.includes('caminh') || uVeh.includes('caçamb') || uVeh.includes('cacamb') || uVeh.includes('truck');
                          const matchesModal = isTruckDriver ? (oType === 'B2B' || oType === 'COLETA') : (oType === 'B2C');
                          if (matchesModal) {
                            triggerAlert('corrida', String(newOrder.id), isTruckDriver ? 'Novo frete disponível!' : 'Nova corrida disponível!', 'Tem pedido pronto no radar. Abra o app para aceitar.');
                          }
                        }
                      }

                      if (ordersDebounceTimer) clearTimeout(ordersDebounceTimer);
                      ordersDebounceTimer = setTimeout(() => {
                          const u = get().currentUser;
                          if (u) {
                              get().fetchOrders(u.id, true).then(() => syncUsersTracking()).catch(() => {});
                          }
                      }, 400);
          };

          const usersHandler = (payload: any) => {
              const row = payload?.new;
              // R40: se só mudou a posição (GPS), atualiza o ponto localmente sem recarregar todos
              if (payload?.eventType === 'UPDATE' && row?.id && userRowSig[row.id] && userRowSig[row.id] === buildUserRowSig(row)) {
                  const lat = Number(row.latitude);
                  const lng = Number(row.longitude);
                  if (Number.isFinite(lat) && Number.isFinite(lng)) {
                      set((state) => {
                          const u = state.users[row.id];
                          if (!u || (u.lat === lat && u.lng === lng)) return state;
                          const updated = { ...u, lat, lng };
                          return {
                              users: { ...state.users, [row.id]: updated },
                              currentUser: (state.currentUser && state.currentUser.id === row.id) ? { ...state.currentUser, lat, lng } : state.currentUser
                          };
                      });
                  }
                  return;
              }
              scheduleUsersRefetch();
          };

          // R68: quem não é admin acompanha só a si mesmo e os motoristas dos seus pedidos ativos
          const syncUsersTracking = () => {
              if (rtIsAdmin || !USE_RT_FILTERS) return;
              const me = get().currentUser;
              if (!me) return;
              const finished = ['entregue', 'arquivado', 'cancelado'];
              const ids = new Set<string>([me.id]);
              for (const o of (get().orders || [])) {
                  if (o.motoristaId && !finished.includes(String(o.status)) &&
                      (o.clienteId === me.id || o.criadoPor === me.id || o.lojaId === me.id || o.fornecedorId === me.id || o.origemId === me.id || o.destinoId === me.id)) {
                      ids.add(o.motoristaId);
                  }
              }
              const list = Array.from(ids).filter(id => /^[0-9a-f-]{36}$/i.test(id)).sort();
              const key = list.join(',');
              if (key === usersTrackingKey && usersTrackingChannel) return;
              usersTrackingKey = key;
              if (usersTrackingChannel) {
                  try { supabase.removeChannel(usersTrackingChannel); } catch (_e) {}
                  usersTrackingChannel = null;
              }
              if (list.length === 0) return;
              usersTrackingChannel = supabase
                  .channel(`users-tracking-${me.id}`)
                  .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'users', filter: `id=in.(${list.join(',')})` }, usersHandler)
                  .subscribe();
          };

          // R68f: nome único por abertura, para nunca reaproveitar um canal que está fechando
          let channel = supabase.channel(`schema-db-changes-${rtKeyNow}-${Date.now()}`);
          for (const f of ordersFilters) {
              channel = channel.on(
                  'postgres_changes',
                  f ? { event: '*', schema: 'public', table: 'orders', filter: f } : { event: '*', schema: 'public', table: 'orders' },
                  ordersHandler
              );
          }

          channel = channel
              .on(
                  'postgres_changes',
                  { event: '*', schema: 'public', table: 'storefronts' },
                  () => scheduleUsersRefetch()
              )
              .on(
                  'postgres_changes',
                  { event: '*', schema: 'public', table: 'products' },
                  () => { if (!catalogLite) scheduleUsersRefetch(); }
              )
              .on(
                  'postgres_changes',
                  { event: '*', schema: 'public', table: 'platform_settings' },
                  () => {
                      get().fetchRates();
                  }
              );

          // R68: só o admin recebe todas as mudanças da tabela users (mapa ao vivo)
          // R70: vale sempre (antes, com os filtros desligados, todo aparelho assinava users e
          // cada GPS de motoboy fazia todos os apps baixarem a lista de usuários de novo)
          if (rtIsAdmin) {
              channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, usersHandler);
          }

          const thisChannel = channel;
          channel = channel.subscribe((status: string, err?: any) => {
              // Ignora eventos tardios (ex.: CLOSED) de um canal antigo já substituído
              if (supabaseChannel !== thisChannel) return;
              if (status === 'SUBSCRIBED') {
                  if (realtimeReconnectTimer) { clearTimeout(realtimeReconnectTimer); realtimeReconnectTimer = null; }
                  setRealtimeStatus('connected');
              } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                  console.warn('[Realtime] canal com problema:', status, err?.message || err || '');
                  setRealtimeStatus('error');
                  if (!isSleeping && !realtimeReconnectTimer && (typeof document === 'undefined' || !document.hidden)) {
                      realtimeReconnectTimer = setTimeout(() => {
                          realtimeReconnectTimer = null;
                          if (!isSleeping && (typeof document === 'undefined' || !document.hidden)) {
                              supabaseChannel = null;
                              realtimeChannelUserKey = '';
                              try { useAppStore.getState().startRealtime({ lite: catalogLite }); } catch (_e) {}
                          }
                      }, 5000);
                  }
              } else if (status === 'CLOSED') {
                  setRealtimeStatus('off');
              }
          });

          supabaseChannel = channel;
          // Só agora remove o canal antigo (o novo já existe, então a conexão não cai)
          if (previousChannel) {
              try { supabase.removeChannel(previousChannel); } catch (_e) {}
          }
          syncUsersTracking();
      },

      fetchLojas: async (force?: boolean) => {
        const now = Date.now();
        if (!force && now - lastFetchLojasTime < 10000 && Object.keys(get().users || {}).length > 0) {
            return;
        }
        // R70b: trava anti-loop (vale também para !force quando state.users ainda está vazio)
        const sinceLastLojas = now - lastFetchLojasTime;
        if (sinceLastLojas < USERS_FETCH_MIN_GAP_MS) {
            if (force && !lojasTrailingTimer) {
                lojasTrailingTimer = setTimeout(() => {
                    lojasTrailingTimer = null;
                    get().fetchLojas(true);
                }, USERS_FETCH_MIN_GAP_MS - sinceLastLojas);
            }
            return;
        }
        lastFetchLojasTime = now;

        // Visitante sem login (anon) não lê users desde a migration 20261006030000:
        // usa a vitrine pública get_public_stores() (sem CPF, e-mail, telefone, endereço).
        const { data: { session: lojasSession } } = await supabase.auth.getSession();
        let dbLojas: any[] | null = null;
        let error: any = null;
        if (lojasSession) {
            const res = await supabase
                .from('users')
                .select('id, name, role, phone, telefone, endereco, address, cidade, bairro, latitude, longitude, vehicle_type, is_online, status, asaas_wallet_id, asaas_account_status, split_enabled, is_admin, dispatch_mode, serve_mode, created_at, storefronts(*, products(*))')
                .or('role.eq.PARTNER,role.eq.loja');
            dbLojas = res.data;
            error = res.error;
            (res.data || []).forEach((row: any) => { if (row?.id) userRowSig[row.id] = buildUserRowSig(row); });
        } else {
            const res = await supabase.rpc('get_public_stores');
            dbLojas = Array.isArray(res.data) ? res.data : null;
            error = res.error;
        }
            
        if (error) {
            console.error("Erro ao buscar lojas reais:", error);
            return;
        }

        if (dbLojas) {
            set((state) => {
                const newUsers = { ...state.users };
                // Remove deleted lojas
                Object.keys(newUsers).forEach(id => {
                    if (newUsers[id].role === 'loja') delete newUsers[id];
                });
                let updatedCurrentUser = state.currentUser;
                dbLojas.forEach(rawUser => {
                    // Columns below are no longer selected (R16 privacy) and arrive as undefined;
                    // typed as optional only so the existing mapping compiles unchanged.
                    const dbUser = rawUser as typeof rawUser & Partial<{
                        email: string;
                        pix_key: string;
                        cpf_cnpj: string;
                        is_founder_subsidized: boolean;
                        activation_paid: boolean;
                        activation_payment_id: string;
                        asaas_account_id: string;
                    }>;
                    const sf = extractStorefront(dbUser.storefronts);
                    const sfMeta = parseStorefrontMeta(sf?.logo_url);
                    const rawStatus = String(dbUser.status || '').toLowerCase().trim();
                    const isBlocked = rawStatus === 'blocked';
                    let isPaused = false;
                    
                    if (typeof dbUser.is_online === 'boolean') {
                      isPaused = !dbUser.is_online;
                    } else if (typeof sfMeta.isOpen === 'boolean') {
                      isPaused = !sfMeta.isOpen;
                    } else if (typeof sf?.is_active === 'boolean') {
                      isPaused = !sf.is_active;
                    } else if (rawStatus === 'paused') {
                      isPaused = true;
                    } else if (rawStatus === 'active') {
                      isPaused = false;
                    }

                    const prevStore = state.users?.[dbUser.id];
                    const storeStatus: 'active' | 'paused' | 'blocked' = isBlocked ? 'blocked' : (isPaused ? 'paused' : 'active');
                    const userObj: User = {
                        id: dbUser.id,
                        role: 'loja',
                        name: sf?.store_name || dbUser.name,
                        email: dbUser.email || prevStore?.email,
                        telefone: (dbUser as any).telefone || (dbUser as any).phone || prevStore?.telefone || '',
                        endereco: (dbUser as any).endereco || (dbUser as any).address || prevStore?.endereco || '',
                        cidade: dbUser.cidade,
                        bairro: dbUser.bairro,
                        lat: dbUser.latitude || 0,
                        lng: dbUser.longitude || 0,
                        icon: '🏪',
                        photo: sfMeta.storePhoto || (sf?.logo_url && !sf.logo_url.startsWith('{') ? sf.logo_url : undefined),
                        status: storeStatus,
                        storefrontId: sf?.id || prevStore?.storefrontId,
                        priceB2B: sf?.price_b2b ?? 140,
                        priceB2C: {
                            popular: sf?.price_b2c_popular ?? 20,
                            medio: sf?.price_b2c_medio ?? 26,
                            grosso: sf?.price_b2c_grosso ?? 35,
                            branco: sfMeta.priceB2C?.branco ?? 38,
                            congelado: sfMeta.priceB2C?.congelado ?? 35
                        },
                        availabilityB2C: sfMeta.availabilityB2C || { popular: true, medio: true, grosso: true, branco: true },
                        imagesB2C: sfMeta.imagesB2C || {},
                        descriptionsB2C: sfMeta.descriptionsB2C || {},
                        freteSubsidyPct: sf?.frete_subsidy_pct ?? 0,
                        asaasLinked: !!(dbUser.asaas_wallet_id || dbUser.pix_key),
                        asaasWalletId: isValidAsaasWalletId(dbUser.asaas_wallet_id) ? dbUser.asaas_wallet_id : (isValidAsaasWalletId(dbUser.pix_key) ? dbUser.pix_key : undefined),
                        pixKey: dbUser.pix_key,
                        isFounderSubsidized: dbUser.is_founder_subsidized !== false && (dbUser.is_founder_subsidized === true || !!dbUser.asaas_wallet_id || !!dbUser.pix_key),
                        activationPaid: dbUser.activation_paid !== false,
                        activationPaymentId: dbUser.activation_payment_id,
                        asaasAccountId: dbUser.asaas_account_id,
                        asaas_account_status: dbUser.asaas_account_status || undefined,
                        products: mapDbProducts(sf?.products),
                        cpfCnpj: dbUser.cpf_cnpj,
                        dispatch_mode: (dbUser.dispatch_mode as any) || 'ALL',
                        serve_mode: (dbUser.serve_mode as any) || 'ALL'
                    };
                    if (state.currentUser && state.currentUser.id === dbUser.id) {
                        const mergedCurrent = keepLocalPrices(state.currentUser, { ...state.currentUser, ...definedOnly(userObj), status: storeStatus });
                        updatedCurrentUser = mergedCurrent;
                        newUsers[dbUser.id] = mergedCurrent;
                    } else {
                        newUsers[dbUser.id] = userObj;
                    }
                });
                return { users: newUsers, currentUser: updatedCurrentUser };
            });
        }
      },

      refreshStorefront: async (partnerId: string) => {
        try {
          if (!partnerId) return;
          const { data: rows, error } = await supabase
            .from('storefronts')
            .select('*, products(*)')
            .eq('partner_id', partnerId)
            .limit(1);
          if (error || !rows || rows.length === 0) return;
          const sf: any = rows[0];
          const sfMeta = parseStorefrontMeta(sf?.logo_url);
          set((state) => {
            const u = state.users[partnerId];
            // Não mexe na própria loja de quem está logado (ela é atualizada pelo painel)
            if (!u || state.currentUser?.id === partnerId) return state;
            const updated: User = {
              ...u,
              name: sf?.store_name || u.name,
              photo: sfMeta.storePhoto || (sf?.logo_url && !String(sf.logo_url).startsWith('{') ? sf.logo_url : u.photo),
              priceB2B: sf?.price_b2b ?? u.priceB2B,
              priceB2C: {
                popular: sf?.price_b2c_popular ?? 20,
                medio: sf?.price_b2c_medio ?? 26,
                grosso: sf?.price_b2c_grosso ?? 35,
                branco: sfMeta.priceB2C?.branco ?? 38,
                congelado: sfMeta.priceB2C?.congelado ?? 35
              },
              availabilityB2C: sfMeta.availabilityB2C || { popular: true, medio: true, grosso: true, branco: true },
              imagesB2C: sfMeta.imagesB2C || {},
              descriptionsB2C: sfMeta.descriptionsB2C || {},
              freteSubsidyPct: sf?.frete_subsidy_pct ?? 0,
              products: mapDbProducts(sf?.products)
            };
            return { users: { ...state.users, [partnerId]: updated } };
          });
        } catch (_e) {
          // silencioso: a recarga geral (60 s) e o Realtime continuam cobrindo
        }
      },

      fetchAllUsers: async (force?: boolean) => {
        const now = Date.now();
        if (!force && now - lastFetchAllUsersTime < 12000 && Object.keys(get().users || {}).length > 0) {
            return;
        }
        // R70b: trava anti-loop. Mesmo "forçada" (ou com state.users vazio), a lista de usuários
        // é buscada no máximo 1 vez a cada 4 s por aparelho; o pedido que chegar antes vira UMA recarga no fim do intervalo.
        const sinceLastUsers = now - lastFetchAllUsersTime;
        if (sinceLastUsers < USERS_FETCH_MIN_GAP_MS) {
            if (force && !usersTrailingTimer) {
                usersTrailingTimer = setTimeout(() => {
                    usersTrailingTimer = null;
                    get().fetchAllUsers(true);
                }, USERS_FETCH_MIN_GAP_MS - sinceLastUsers);
            }
            return;
        }
        lastFetchAllUsersTime = now;

        // Admin lê a lista completa pelo servidor (service_role + MFA); demais perfis só colunas públicas
        const isAdminViewer = String(get().currentUser?.role || '').toLowerCase() === 'admin';
        const liteFetch = catalogLite && !isAdminViewer;
        let dbUsers: any[] | null = null;
        let error: any = null;
        if (isAdminViewer) {
            try {
                const res = await fetch('/api/admin/users', { headers: await getAuthHeaders() });
                const json = await res.json().catch(() => ({}));
                if (res.ok && Array.isArray(json?.users)) dbUsers = json.users;
                else error = json?.error || `HTTP ${res.status}`;
            } catch (e) {
                error = e;
            }
        } else {
            // Sem login não há lista de usuários (anon não lê users); as lojas vêm de fetchLojas
            const { data: { session: usersSession } } = await supabase.auth.getSession();
            if (!usersSession) return;
            // R41: no modo leve (motoboy) não traz cardápio, fotos nem produtos das lojas
            const usersSelect = liteFetch
                ? 'id, name, role, phone, telefone, endereco, address, cidade, bairro, latitude, longitude, vehicle_type, is_online, status, asaas_wallet_id, asaas_account_status, split_enabled, is_admin, dispatch_mode, serve_mode, created_at, storefronts(id, store_name, partner_id, is_active, frete_subsidy_pct)'
                : 'id, name, role, phone, telefone, endereco, address, cidade, bairro, latitude, longitude, vehicle_type, is_online, status, asaas_wallet_id, asaas_account_status, split_enabled, is_admin, dispatch_mode, serve_mode, created_at, storefronts(*, products(*))';
            const res = await supabase
                .from('users')
                .select(usersSelect);
            dbUsers = res.data;
            error = res.error;
        }
            
        if (error) {
            console.error("Erro ao buscar todos os usuários:", error);
            return;
        }

        if (dbUsers) {
            dbUsers.forEach((row: any) => { if (row?.id) userRowSig[row.id] = buildUserRowSig(row); });
            set((state) => {
                const newUsers: Record<string, any> = {};
                let updatedCurrentUser = state.currentUser;
                dbUsers.forEach(dbUser => {
                    const sf = extractStorefront(dbUser.storefronts);
                    const sfMeta = parseStorefrontMeta(sf?.logo_url);
                    const roleStr = String(dbUser.role || '').toUpperCase();
                    const appRole = (roleStr === 'PARTNER' || roleStr === 'LOJA') ? 'loja' :
                                    (roleStr === 'SUPPLIER' || roleStr === 'FORNECEDOR') ? 'fornecedor' :
                                    (roleStr === 'COURIER' || roleStr === 'MOTORISTA' || roleStr === 'MOTOBOY') ? 'motorista' :
                                    (roleStr === 'ADMIN' || roleStr === 'ADMINISTRADOR') ? 'admin' : 'cliente';
                                    
                    const veiculo = dbUser.vehicle_type === 'MOTO' ? 'Moto' : 
                                    dbUser.vehicle_type === 'TRUCK' ? 'Caminhão' : 
                                    dbUser.vehicle_type === 'DUMP_TRUCK' ? 'Caçamba' : undefined;

                    const rawStatus = String(dbUser.status || '').toLowerCase().trim();
                    const isBlocked = rawStatus === 'blocked';
                    let isPaused = false;
                    
                    if (appRole === 'admin') {
                      isPaused = false;
                    } else if (rawStatus === 'paused') {
                      isPaused = true;
                    } else if (rawStatus === 'active') {
                      isPaused = false;
                    } else if (typeof dbUser.is_online === 'boolean' && (appRole === 'loja' || appRole === 'fornecedor' || appRole === 'motorista')) {
                      isPaused = !dbUser.is_online;
                    } else if (typeof sfMeta.isOpen === 'boolean' && appRole === 'loja') {
                      isPaused = !sfMeta.isOpen;
                    } else if (typeof sf?.is_active === 'boolean' && appRole === 'loja') {
                      isPaused = !sf.is_active;
                    }

                    const storeStatus: 'active' | 'paused' | 'blocked' = (appRole === 'admin') 
                      ? (isBlocked ? 'blocked' : 'active')
                      : (isBlocked ? 'blocked' : (isPaused ? 'paused' : 'active'));

                    const userObj: User = {
                        id: dbUser.id,
                        role: appRole as Role,
                        name: sf?.store_name || dbUser.name,
                        email: dbUser.email,
                        telefone: dbUser.telefone || dbUser.phone || '',
                        endereco: dbUser.endereco || dbUser.address || '',
                        cidade: dbUser.cidade,
                        bairro: dbUser.bairro,
                        lat: dbUser.latitude || 0,
                        lng: dbUser.longitude || 0,
                        icon: appRole === 'loja' ? '🏪' : appRole === 'fornecedor' ? '🏭' : appRole === 'motorista' ? '🛵' : '👤',
                        photo: sfMeta.storePhoto || (sf?.logo_url && !sf.logo_url.startsWith('{') ? sf.logo_url : undefined),
                        veiculo,
                        status: storeStatus,
                        priceB2B: sf?.price_b2b ?? 140,
                        priceB2C: {
                            popular: sf?.price_b2c_popular ?? 20,
                            medio: sf?.price_b2c_medio ?? 26,
                            grosso: sf?.price_b2c_grosso ?? 35,
                            branco: sfMeta.priceB2C?.branco ?? 38,
                            congelado: sfMeta.priceB2C?.congelado ?? 35
                        },
                        availabilityB2C: sfMeta.availabilityB2C || { popular: true, medio: true, grosso: true, branco: true },
                        imagesB2C: sfMeta.imagesB2C || {},
                        descriptionsB2C: sfMeta.descriptionsB2C || {},
                        availabilityB2B: sfMeta.availabilityB2B || { lata: true },
                        imagesB2B: sfMeta.imagesB2B || {},
                        descriptionsB2B: sfMeta.descriptionsB2B || {},
                        freteSubsidyPct: sf?.frete_subsidy_pct ?? 0,
                        asaasLinked: !!(dbUser.asaas_wallet_id || dbUser.pix_key),
                        asaasWalletId: isValidAsaasWalletId(dbUser.asaas_wallet_id) ? dbUser.asaas_wallet_id : (isValidAsaasWalletId(dbUser.pix_key) ? dbUser.pix_key : undefined),
                        pixKey: dbUser.pix_key,
                        isFounderSubsidized: dbUser.is_founder_subsidized !== false && (dbUser.is_founder_subsidized === true || !!dbUser.asaas_wallet_id || !!dbUser.pix_key),
                        activationPaid: dbUser.activation_paid !== false,
                        activationPaymentId: dbUser.activation_payment_id,
                        asaasAccountId: dbUser.asaas_account_id,
                        asaas_account_status: dbUser.asaas_account_status || undefined,
                        products: mapDbProducts(sf?.products),
                        cpfCnpj: dbUser.cpf_cnpj,
                        storefrontId: sf?.id,
                        storefronts: sf ? [sf] : [],
                        dispatch_mode: (dbUser.dispatch_mode as any) || 'ALL',
                        serve_mode: (dbUser.serve_mode as any) || 'ALL'
                    };
                    // R41: no modo leve, mantém cardápio/fotos que já estavam na memória
                    if (liteFetch) {
                        const prevU: any = state.users[dbUser.id];
                        if (prevU) {
                            LITE_PRESERVED_USER_KEYS.forEach(k => {
                                if (prevU[k] !== undefined) (userObj as any)[k] = prevU[k];
                            });
                        }
                    }
                    if (state.currentUser && state.currentUser.id === dbUser.id) {
                        const mergedCurrent = keepLocalPrices(state.currentUser, { ...state.currentUser, ...definedOnly(userObj), status: storeStatus });
                        updatedCurrentUser = mergedCurrent;
                        newUsers[dbUser.id] = mergedCurrent;
                    } else {
                        newUsers[dbUser.id] = userObj;
                    }
                });
                return { users: newUsers, currentUser: updatedCurrentUser };
            });
        }
      },

      linkAsaasAccount: async (userId, walletId) => {
        let isRealWallet = isValidAsaasWalletId(walletId);
        let finalWalletId = walletId;
        // Quando a subconta é criada por /api/asaas/subaccount, a própria rota já grava
        // walletId/accountId no banco; link-wallet só é usado para vincular manualmente (admin).
        let walletSavedByServer = false;

        let targetUser = get().users[userId];
        if (!targetUser) {
          const { data: dbU } = (get().currentUser?.id === userId)
            ? await supabase.rpc('get_my_profile_json')
            : await supabase.from('users').select('id, name, role, phone, endereco, bairro, cidade').eq('id', userId).maybeSingle();
          if (dbU) {
            targetUser = {
              id: dbU.id,
              name: dbU.name,
              email: dbU.email,
              cpfCnpj: dbU.cpf_cnpj,
              telefone: dbU.phone,
              endereco: dbU.endereco,
              bairro: dbU.bairro,
              cidade: dbU.cidade,
              role: dbU.role
            } as any;
          }
        }

        // Se a chave informada não for um walletId nativo de subconta do Asaas, gerar subconta oficial no Asaas
        if (!isRealWallet) {
          try {
            const uAny = targetUser as any;
            const cpfCnpjToUse = uAny?.cpfCnpj || uAny?.cpf_cnpj;
            const postalCodeToUse = uAny?.postalCode || uAny?.postal_code || uAny?.cep;
            if (cpfCnpjToUse && postalCodeToUse) {
              const subRes = await fetch('/api/asaas/subaccount', {
                method: 'POST',
                headers: await getAuthHeaders(),
                body: JSON.stringify({
                  userId,
                  name:          uAny?.name,
                  email:         uAny?.email,
                  cpfCnpj:       cpfCnpjToUse,
                  phone:         uAny?.telefone || uAny?.phone,
                  endereco:      uAny?.endereco,
                  addressNumber: uAny?.addressNumber || uAny?.address_number,
                  bairro:        uAny?.bairro,
                  cidade:        uAny?.cidade,
                  postalCode:    postalCodeToUse,
                  birthDate:     uAny?.birthDate || uAny?.birth_date,
                  monthlyIncome: uAny?.monthlyIncome || uAny?.monthly_income,
                  companyType:   uAny?.companyType || uAny?.company_type,
                  role:          uAny?.role,
                  confirmReady:  true
                })
              });
              if (subRes.ok) {
                const subData = await subRes.json();
                if (subData.walletId) {
                  finalWalletId = subData.walletId;
                  isRealWallet = true;
                  walletSavedByServer = true;
                }
              }
            }
          } catch (e) {
            console.warn("Erro ao auto-criar subconta Asaas:", e);
          }
        }

        // asaas_wallet_id e split_enabled não são colunas liberadas para UPDATE direto
        // pelo cliente (migration 20260912000000_fix_users_privilege_escalation.sql) —
        // a gravação precisa passar por uma rota de servidor com Service Role.
        if (isRealWallet && finalWalletId && !walletSavedByServer) {
          try {
            const linkRes = await fetch('/api/asaas/link-wallet', {
              method: 'POST',
              headers: await getAuthHeaders(),
              body: JSON.stringify({ userId, walletId: finalWalletId })
            });
            if (!linkRes.ok) {
              const linkErr = await linkRes.json().catch(() => ({}));
              console.error("Erro ao salvar carteira Asaas no banco:", linkErr.error || linkRes.statusText);
            }
          } catch (e) {
            console.warn("Erro ao atualizar carteira Asaas via API:", e);
          }
        }

        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = state.users[userId] || (isCurrent ? state.currentUser : null);
          if (!user) return state;
          const patch: Partial<User> = {
            asaasWalletId: isRealWallet ? finalWalletId : (user.asaasWalletId || finalWalletId),
            asaasLinked: true,
            pixKey: walletId
          };
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], patch) as User)
            : { ...user, ...patch };
          return {
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });
      },

      fetchRates: async (force?: boolean) => {
         const now = Date.now();
         if (!force && now - lastFetchRatesTime < 30000 && get().rates) {
             return;
         }
         lastFetchRatesTime = now;

         try {
           const { data, error } = await supabase
             .from('platform_settings')
             .select('id, b2c_fee_percentage, motoboy_fee_per_km, motoboy_platform_fee_percentage, b2b_fee_percentage, truck_fee_per_km, truck_platform_fee_percentage, col_fee_percentage, col_fee_per_km, col_platform_fee_percentage, col_fixed_price, payout_time, courier_payment_mode, courier_fixed_fee, transporter_payment_mode, transporter_fixed_fee, ecopoint_payment_mode, ecopoint_fixed_fee, asaas_fee_split_actors, asaas_pix_fee_fixed, courier_min_fee, courier_min_km, courier_extra_km_fee, transporter_min_fee, transporter_min_km, transporter_extra_km_fee, ecopoint_min_fee, ecopoint_min_km, ecopoint_extra_km_fee')
             .not('b2c_fee_percentage', 'is', null)
             .order('created_at', { ascending: true })
             .limit(1)
             .maybeSingle();
           if (data && !error) {
               set((state) => ({ rates: { 
                   ...stripSecretKeys(state.rates),
                   id: data.id,
                   b2c_plat: data.b2c_fee_percentage ?? state.rates.b2c_plat,
                   b2c_km: data.motoboy_fee_per_km ?? state.rates.b2c_km,
                   b2c_mot_plat: data.motoboy_platform_fee_percentage ?? state.rates.b2c_mot_plat,
                   b2b_plat: data.b2b_fee_percentage ?? state.rates.b2b_plat,
                   b2b_km: data.truck_fee_per_km ?? state.rates.b2b_km,
                   b2b_mot_plat: data.truck_platform_fee_percentage ?? state.rates.b2b_mot_plat,
                   col_plat: data.col_fee_percentage ?? state.rates.col_plat,
                   col_km: data.col_fee_per_km ?? state.rates.col_km,
                   col_mot_plat: data.col_platform_fee_percentage ?? state.rates.col_mot_plat,
                   col_valor: data.col_fixed_price ?? state.rates.col_valor,
                   payout_time: data.payout_time || state.rates.payout_time || '22:00',
                   courier_payment_mode: data.courier_payment_mode || state.rates.courier_payment_mode || 'FIXED',
                   courier_fixed_fee: data.courier_fixed_fee ?? state.rates.courier_fixed_fee ?? 4,
                   transporter_payment_mode: data.transporter_payment_mode || state.rates.transporter_payment_mode || 'FIXED',
                   transporter_fixed_fee: data.transporter_fixed_fee ?? state.rates.transporter_fixed_fee ?? 4,
                   ecopoint_payment_mode: data.ecopoint_payment_mode || state.rates.ecopoint_payment_mode || 'FIXED',
                   ecopoint_fixed_fee: data.ecopoint_fixed_fee ?? state.rates.ecopoint_fixed_fee ?? 7.5,
                   asaas_fee_split_actors: Number(data.asaas_fee_split_actors ?? state.rates.asaas_fee_split_actors ?? 3),
                   asaas_pix_fee_fixed: Number(data.asaas_pix_fee_fixed ?? state.rates.asaas_pix_fee_fixed ?? 0.99),
                   courier_min_fee: (data as any).courier_min_fee ?? state.rates.courier_min_fee,
                   courier_min_km: (data as any).courier_min_km ?? state.rates.courier_min_km,
                   courier_extra_km_fee: (data as any).courier_extra_km_fee ?? state.rates.courier_extra_km_fee,
                   transporter_min_fee: (data as any).transporter_min_fee ?? state.rates.transporter_min_fee,
                   transporter_min_km: (data as any).transporter_min_km ?? state.rates.transporter_min_km,
                   transporter_extra_km_fee: (data as any).transporter_extra_km_fee ?? state.rates.transporter_extra_km_fee,
                   ecopoint_min_fee: (data as any).ecopoint_min_fee ?? state.rates.ecopoint_min_fee,
                   ecopoint_min_km: (data as any).ecopoint_min_km ?? state.rates.ecopoint_min_km,
                   ecopoint_extra_km_fee: (data as any).ecopoint_extra_km_fee ?? state.rates.ecopoint_extra_km_fee
               } }));
           }
         } catch (error) {
           console.error("Error fetching rates:", error);
         }
      },

      saveRates: async (newRates) => {
         const currentRates = get().rates;
         const mergedRates = stripSecretKeys({ ...currentRates, ...newRates });
         
         // Se o modo for Fixo, sincroniza o valor fixo também com a coluna legada de valor/km para garantir persistência mesmo em bancos legados
         if (mergedRates.courier_payment_mode === 'FIXED' && mergedRates.courier_fixed_fee !== undefined) {
           mergedRates.b2c_km = mergedRates.courier_fixed_fee;
         }
         if (mergedRates.transporter_payment_mode === 'FIXED' && mergedRates.transporter_fixed_fee !== undefined) {
           mergedRates.b2b_km = mergedRates.transporter_fixed_fee;
         }
         if (mergedRates.ecopoint_payment_mode === 'FIXED' && mergedRates.ecopoint_fixed_fee !== undefined) {
           mergedRates.col_km = mergedRates.ecopoint_fixed_fee;
         }

         set({ rates: mergedRates });
         
         const dbUpdates: any = {
             b2c_fee_percentage: mergedRates.b2c_plat,
             motoboy_fee_per_km: mergedRates.b2c_km,
             motoboy_platform_fee_percentage: mergedRates.b2c_mot_plat,
             b2b_fee_percentage: mergedRates.b2b_plat,
             truck_fee_per_km: mergedRates.b2b_km,
             truck_platform_fee_percentage: mergedRates.b2b_mot_plat,
             col_fee_percentage: mergedRates.col_plat,
             col_fee_per_km: mergedRates.col_km,
             col_platform_fee_percentage: mergedRates.col_mot_plat,
             col_fixed_price: mergedRates.col_valor,
             payout_time: mergedRates.payout_time,
             auto_payout_time: mergedRates.payout_time,
             auto_payout_enabled: mergedRates.auto_payout_enabled,
             courier_payment_mode: mergedRates.courier_payment_mode,
             courier_fixed_fee: mergedRates.courier_fixed_fee,
             transporter_payment_mode: mergedRates.transporter_payment_mode,
             transporter_fixed_fee: mergedRates.transporter_fixed_fee,
             ecopoint_payment_mode: mergedRates.ecopoint_payment_mode,
             ecopoint_fixed_fee: mergedRates.ecopoint_fixed_fee,
             asaas_fee_split_actors: mergedRates.asaas_fee_split_actors,
             asaas_pix_fee_fixed: mergedRates.asaas_pix_fee_fixed,
             courier_min_fee: mergedRates.courier_min_fee,
             courier_min_km: mergedRates.courier_min_km,
             courier_extra_km_fee: mergedRates.courier_extra_km_fee,
             transporter_min_fee: mergedRates.transporter_min_fee,
             transporter_min_km: mergedRates.transporter_min_km,
             transporter_extra_km_fee: mergedRates.transporter_extra_km_fee,
             ecopoint_min_fee: mergedRates.ecopoint_min_fee,
             ecopoint_min_km: mergedRates.ecopoint_min_km,
             ecopoint_extra_km_fee: mergedRates.ecopoint_extra_km_fee
         };
         
         // Remove undefined values
         Object.keys(dbUpdates).forEach(key => { if ((dbUpdates as any)[key] === undefined) delete (dbUpdates as any)[key]; });

         try {
           const { data: firstRow } = await supabase.from('platform_settings').select('id').not('b2c_fee_percentage', 'is', null).order('created_at', { ascending: true }).limit(1).maybeSingle();
           const targetId = firstRow?.id || (get().rates as any).id;
           
           let saveError: any = null;
           if (targetId) {
             const res = await supabase.from('platform_settings').update(dbUpdates).eq('id', targetId);
             saveError = res.error;
           } else {
             const res = await supabase.from('platform_settings').insert(dbUpdates);
             saveError = res.error;
           }

           if (saveError) {
             console.warn("Aviso ao salvar colunas em platform_settings, tentando fallback base:", saveError);
             const baseUpdates = {
               b2c_fee_percentage: mergedRates.b2c_plat,
               motoboy_fee_per_km: mergedRates.b2c_km,
               motoboy_platform_fee_percentage: mergedRates.b2c_mot_plat,
               b2b_fee_percentage: mergedRates.b2b_plat,
               truck_fee_per_km: mergedRates.b2b_km,
               truck_platform_fee_percentage: mergedRates.b2b_mot_plat,
               col_fee_percentage: mergedRates.col_plat,
               col_fee_per_km: mergedRates.col_km,
               col_platform_fee_percentage: mergedRates.col_mot_plat,
               col_fixed_price: mergedRates.col_valor,
               payout_time: mergedRates.payout_time
             };
             if (targetId) {
               await supabase.from('platform_settings').update(baseUpdates).eq('id', targetId);
             } else {
               await supabase.from('platform_settings').insert(baseUpdates);
             }
           }
         } catch (err) {
           console.error("Exceção ao persistir taxas no Supabase:", err);
         }

         await get().fetchRates();
      },
      
      setFreteSubsidy: async (userId, pct) => {
        markPriceEdit();
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = state.users[userId] || (isCurrent ? state.currentUser : null);
          if (!user) return state;
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], { freteSubsidyPct: pct }) as User)
            : { ...user, freteSubsidyPct: pct };
          return { 
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });
        const { data: sf } = await supabase.from('storefronts').select('id').eq('partner_id', userId).limit(1).maybeSingle();
        if (sf) {
          const { error } = await supabase.from('storefronts').update({ frete_subsidy_pct: pct }).eq('id', sf.id);
          if (error) console.error("Error updating subsidy in DB:", error);
        } else {
          const user = get().users[userId];
          await supabase.from('storefronts').insert({ partner_id: userId, store_name: user?.name || 'Loja', frete_subsidy_pct: pct });
        }
        await get().fetchAllUsers();
      },

      updateCpfCnpj: async (cpfCnpj) => {
        const state = get();
        if (!state.currentUser) return;
        const cleaned = cpfCnpj.replace(/\D/g, '');
        const updatedUser = { ...state.currentUser, cpfCnpj: cleaned };
        // R59: só guarda na memória do app. O banco não aceita gravar cpf_cnpj pelo navegador (R12):
        // o CPF/CNPJ do comprador é salvo pelo servidor no checkout (/api/asaas/checkout).
        set({
          users: { ...state.users, [state.currentUser.id]: updatedUser },
          currentUser: updatedUser
        });
      },

      updateUserStatus: async (userId, targetStatus) => {
        const existingUser = get().users[userId] || (get().currentUser?.id === userId ? get().currentUser : null);
        const userRole = String(existingUser?.role || '').toLowerCase();
        const isAdmin = userRole === 'admin';
        const isClient = userRole === 'cliente';
        const isPartner = !isAdmin && !isClient;
        const asaasApproved = String(existingUser?.asaas_account_status || '').toUpperCase() === 'APPROVED';

        // R62: Parceiros sem conta Asaas aprovada não podem ficar online (status = 'active')
        if (isPartner && targetStatus === 'active' && !asaasApproved) {
          alert('Cadastro incompleto: sua conta bancária Asaas precisa estar aprovada (APPROVED) para que você possa ficar online e receber pedidos ou entregas.');
          return;
        }

        const status = isAdmin ? 'active' : targetStatus;

        // 1. Atualização Otimista no Zustand State
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const userInDict = state.users[userId];
          const baseUser = isCurrent
            ? { ...(userInDict || {}), ...(state.currentUser || {}) }
            : (userInDict || state.currentUser || {});

          if (!baseUser.id) return state;

          const updatedUser: User = { ...(baseUser as User), status };
          return { 
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });

        const isOnline = status === 'active';

        // 2. Persistir no Storefronts (logo_url JSON metadata e is_active) - Garante gravação segura no PostgreSQL
        try {
          const { data: sf } = await supabase.from('storefronts').select('id, logo_url').eq('partner_id', userId).maybeSingle();
          const existingMeta = parseStorefrontMeta(sf?.logo_url);
          const metaStr = JSON.stringify({
            ...existingMeta,
            isOpen: isOnline
          });
          if (sf?.id) {
            await supabase.from('storefronts').update({ logo_url: metaStr, is_active: isOnline }).eq('id', sf.id);
          } else {
            const user = get().users[userId] || get().currentUser;
            await supabase.from('storefronts').insert({
              partner_id: userId,
              store_name: user?.name || 'Loja',
              is_active: isOnline,
              logo_url: metaStr
            });
          }
        } catch (_sfE) {
          console.warn("Aviso ao persistir status em storefronts:", _sfE);
        }

        // 3. Persistir na tabela users (is_online e status)
        try {
          await supabase.from('users').update({ status, is_online: isOnline }).eq('id', userId);
        } catch (_uE1) {
          try {
            await supabase.from('users').update({ is_online: isOnline }).eq('id', userId);
          } catch (_uE2) {}
        }

        // 4. Persistir via API Server com token Bearer JWT e Service Role
        try {
          const authHeaders = await getAuthHeaders();
          const res = await fetch('/api/user/status', {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({ userId, status })
          });
          const resJson = await res.json().catch(() => ({}));
          if (!res.ok && resJson.code === 'ASAAS_ACCOUNT_NOT_APPROVED') {
            set((state) => {
              const isCurrent = state.currentUser?.id === userId;
              const baseUser = isCurrent ? state.currentUser : state.users[userId];
              if (!baseUser) return state;
              const reverted: User = { ...(baseUser as User), status: 'paused' };
              return {
                users: { ...state.users, [userId]: reverted },
                currentUser: isCurrent ? reverted : state.currentUser
              };
            });
            alert(resJson.error || 'Cadastro incompleto: conta bancária Asaas não aprovada.');
            return;
          }
        } catch (_apiErr) {}
      },

      deleteUser: async (userId) => {
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(userId)) {
           set((state) => {
             const newUsers = { ...state.users };
             delete newUsers[userId];
             return { users: newUsers };
           });
           alert("Usuário de teste local removido do seu aparelho.");
           return;
        }

        try {
          // 1. Rota de servidor (service_role): encerra a subconta Asaas antes de excluir
          const headers = await getAuthHeaders();
          const apiRes = await fetch('/api/admin/delete-user', {
            method: 'POST',
            headers,
            body: JSON.stringify({ userId })
          });

          const resJson = await apiRes.json().catch(() => ({}));

          if (!apiRes.ok || resJson.error) {
            // Sem atalho pelo navegador: a regra de exclusão (registros financeiros,
            // subconta Asaas) fica só no servidor.
            alert("Não foi possível excluir: " + (resJson.error || `erro ${apiRes.status}`));
            return;
          }

          set((state) => {
            const newUsers = { ...state.users };
            delete newUsers[userId];
            return { users: newUsers };
          });
          
          alert("Usuário excluído do banco de dados com sucesso!");
          await get().fetchAllUsers(true);
        } catch (error: any) {
           console.error("Exceção ao excluir usuário:", error);
           alert(`Erro ao tentar excluir usuário: ${error?.message || 'Falha de conexão'}`);
        }
      },

      changePassword: async (userId, newPassword) => {
        try {
          if (get().currentUser?.id === userId) {
            await supabase.auth.updateUser({ password: newPassword });
          }
        } catch (err) {
          console.warn("Erro ao atualizar senha no Supabase Auth:", err);
        }
      },

      setLocalUserLocation: (userId, lat, lng) => {
        // R76: atualização imediata no estado local (sem throttle) ao clicar em "Atualizar GPS"
        lastLocationSent[userId] = { t: Date.now(), lat, lng };
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = state.users[userId] || (isCurrent ? state.currentUser : null);
          if (!user) return state;
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], { lat, lng }) as User)
            : { ...user, lat, lng };
          return {
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });
      },

      updateUserLocation: async (userId, lat, lng) => {
        // R40: só registra se passou tempo suficiente e houve deslocamento real
        const prevSent = lastLocationSent[userId];
        if (prevSent) {
          const moved = distanceMeters(prevSent.lat, prevSent.lng, lat, lng);
          const elapsed = Date.now() - prevSent.t;
          const shouldSend = moved >= LOCATION_FORCE_MOVE_M || (elapsed >= LOCATION_MIN_INTERVAL_MS && moved >= LOCATION_MIN_MOVE_M);
          if (!shouldSend) return;
        }
        lastLocationSent[userId] = { t: Date.now(), lat, lng };

        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = state.users[userId] || (isCurrent ? state.currentUser : null);
          if (!user) return state;
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], { lat, lng }) as User)
            : { ...user, lat, lng };
          return {
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });

        try {
          const sessionRes = await supabase.auth.getSession();
          const token = sessionRes.data?.session?.access_token;
          if (token) {
            await fetch('/api/user/location', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({ latitude: lat, longitude: lng })
            });
          } else {
            await supabase.from('users').update({ latitude: lat, longitude: lng }).eq('id', userId);
          }
        } catch (err) {
          console.warn("Erro ao atualizar coordenadas no Supabase:", err);
        }
      },

      updateUserPrice: async (userId, b2cPrices, b2bPrice) => {
        markPriceEdit();
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = state.users[userId] || (isCurrent ? state.currentUser : null);
          if (!user) return state;
          const patch: Partial<User> = {};
          if (b2cPrices) patch.priceB2C = { popular: 20, medio: 26, grosso: 35, ...(user.priceB2C || {}), ...b2cPrices };
          if (b2bPrice !== undefined) patch.priceB2B = b2bPrice;
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], patch) as User)
            : { ...user, ...patch };
          return { 
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });

        const updates: any = {};
        if (b2cPrices) {
            if (b2cPrices.popular !== undefined) updates.price_b2c_popular = b2cPrices.popular;
            if (b2cPrices.medio !== undefined) updates.price_b2c_medio = b2cPrices.medio;
            if (b2cPrices.grosso !== undefined) updates.price_b2c_grosso = b2cPrices.grosso;
        }
        if (b2bPrice !== undefined) updates.price_b2b = b2bPrice;

        try {
          const { data: sf } = await supabase.from('storefronts').select('id, logo_url').eq('partner_id', userId).maybeSingle();
          const existingMeta = parseStorefrontMeta(sf?.logo_url);
          const metaStr = JSON.stringify({
            ...existingMeta,
            priceB2C: {
              ...(existingMeta.priceB2C || {}),
              ...(b2cPrices || {})
            }
          });
          updates.logo_url = metaStr;
        } catch (_) {}

        if (Object.keys(updates).length > 0) {
            try {
              const { data: sfList } = await supabase.from('storefronts').select('id').eq('partner_id', userId);
              if (sfList && sfList.length > 0) {
                  const { error } = await supabase.from('storefronts').update(updates).eq('partner_id', userId);
                  if (error) console.error("Erro ao atualizar preços no Supabase:", error);
              } else {
                  const user = get().users[userId] || get().currentUser;
                  const { error } = await supabase.from('storefronts').insert({
                      partner_id: userId,
                      store_name: user?.name || 'Loja',
                      ...updates
                  });
                  if (error) console.error("Erro ao criar vitrine/preços no Supabase:", error);
              }
            } catch (dbErr) {
              console.error("Exceção ao persistir preços no banco:", dbErr);
            }
        }
      },

      addProduct: async (userId, product) => {
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = state.users[userId] || (isCurrent ? state.currentUser : null);
          if (!user) return state;
          const currentProducts = user.products || [];
          const patch: Partial<User> = { products: [...currentProducts, product] };
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], patch) as User)
            : { ...user, ...patch };
          return { 
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });

        // Sync with DB: Buscar ou Criar vitrine
        try {
          let sfId = '';
          const { data: sfList } = await supabase.from('storefronts').select('id').eq('partner_id', userId);
          if (sfList && sfList.length > 0) {
             sfId = sfList[0].id;
          } else {
             const user = get().users[userId] || get().currentUser;
             const { data: newSf, error: sfErr } = await supabase.from('storefronts').insert({
                 partner_id: userId,
                 store_name: user?.name || 'Loja'
             }).select('id').maybeSingle();
             if (newSf) sfId = newSf.id;
             else if (sfErr) console.error("Erro ao criar vitrine para produto:", sfErr);
          }

          if (sfId) {
             const { error: prodErr } = await supabase.from('products').insert({
                id: product.id,
                storefront_id: sfId,
                name: product.name,
                price: product.price,
                description: (() => {
                let baseDesc = product.description || '';
                if (baseDesc.includes('<!--COMPS:')) baseDesc = baseDesc.split('<!--COMPS:')[0].trim();
                const compsTag = product.complements && product.complements.length > 0
                  ? ' <!--COMPS:' + JSON.stringify(product.complements) + '-->'
                  : ' <!--COMPS:[]-->';
                return (baseDesc + compsTag).trim() || null;
             })(),
                image_url: product.imageUrl || null,
                is_active: product.isAvailable !== false
             });
             if (prodErr) console.error("Erro ao inserir produto no Supabase:", prodErr);
          }
        } catch (dbErr) {
          console.error("Exceção ao cadastrar produto no banco:", dbErr);
        }
      },

      removeProduct: async (userId, productId) => {
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = state.users[userId] || (isCurrent ? state.currentUser : null);
          if (!user || !user.products) return state;
          const patch: Partial<User> = { products: user.products.filter(p => p.id !== productId) };
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], patch) as User)
            : { ...user, ...patch };
          return { 
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });

        // Sync with DB
        try {
          const { error } = await supabase.from('products').delete().eq('id', productId);
          if (error) console.error("Erro ao remover produto do Supabase:", error);
        } catch (dbErr) {
          console.error("Exceção ao remover produto no banco:", dbErr);
        }
      },

      updateProduct: async (userId, productId, updatedData) => {
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = state.users[userId] || (isCurrent ? state.currentUser : null);
          if (!user || !user.products) return state;
          const updatedProducts = user.products.map(p => p.id === productId ? { ...p, ...updatedData } : p);
          const patch: Partial<User> = { products: updatedProducts };
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], patch) as User)
            : { ...user, ...patch };
          return { 
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });

        // Sync with DB
        try {
          const updatePayload: any = {};
          if (updatedData.name !== undefined) updatePayload.name = updatedData.name;
          if (updatedData.price !== undefined) updatePayload.price = updatedData.price;
          if (updatedData.description !== undefined || updatedData.complements !== undefined) {
            let baseDesc = updatedData.description !== undefined ? (updatedData.description || '') : '';
            if (baseDesc.includes('<!--COMPS:')) baseDesc = baseDesc.split('<!--COMPS:')[0].trim();
            const compsTag = updatedData.complements && updatedData.complements.length > 0
              ? ' <!--COMPS:' + JSON.stringify(updatedData.complements) + '-->'
              : ' <!--COMPS:[]-->';
            updatePayload.description = (baseDesc + compsTag).trim() || null;
          }
          if (updatedData.imageUrl !== undefined) updatePayload.image_url = updatedData.imageUrl || null;
          if (updatedData.isAvailable !== undefined) updatePayload.is_active = updatedData.isAvailable;

          const { error: prodErr } = await supabase.from('products').update(updatePayload).eq('id', productId);
          if (prodErr) console.error("Erro ao atualizar produto no Supabase:", prodErr);
        } catch (dbErr) {
          console.error("Exceção ao atualizar produto no banco:", dbErr);
        }
      },

      toggleProductAvailability: async (userId, productId) => {
        const user = get().users[userId] || (get().currentUser?.id === userId ? get().currentUser : null);
        const prod = user?.products?.find(p => p.id === productId);
        if (!prod) return;
        const newAvailable = prod.isAvailable === false ? true : false;
        await get().updateProduct(userId, productId, { isAvailable: newAvailable });
      },

      toggleAcaiAvailability: async (userId, type) => {
        let updatedAvail: { popular: boolean; medio: boolean; grosso: boolean; branco?: boolean; congelado?: boolean } = { popular: true, medio: true, grosso: true, branco: true, congelado: true };
        let previousAvail: any = null;
        let updatedImages = {};
        // R68b: impede que uma recarga em andamento traga o valor antigo do banco e desfaça o clique
        markPriceEdit();
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          // R68b: usa o mesmo dado que a tela mostra (currentUser), e não a lista geral de usuários
          const user = (isCurrent ? state.currentUser : null) || state.users[userId];
          if (!user) return state;
          const currentAvail = user.availabilityB2C || { popular: true, medio: true, grosso: true, branco: true, congelado: true };
          previousAvail = currentAvail;
          updatedAvail = {
            popular: currentAvail.popular !== false,
            medio: currentAvail.medio !== false,
            grosso: currentAvail.grosso !== false,
            branco: currentAvail.branco !== false,
            congelado: (currentAvail as any).congelado !== false,
            [type]: (currentAvail as any)[type] === false ? true : false
          };
          updatedImages = user.imagesB2C || {};
          const patch: Partial<User> = { availabilityB2C: updatedAvail };
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], patch) as User)
            : { ...user, ...patch };
          return {
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });

        // Persistir no Supabase (storefronts.logo_url como metadados JSON)
        try {
          const { data: sf } = await supabase.from('storefronts').select('id, logo_url').eq('partner_id', userId).maybeSingle();
          const existingMeta = parseStorefrontMeta(sf?.logo_url);
          const metaStr = JSON.stringify({
            ...existingMeta,
            availabilityB2C: updatedAvail,
            imagesB2C: updatedImages
          });
          let writeError: any = null;
          if (sf?.id) {
            const { data: upd, error } = await supabase.from('storefronts').update({ logo_url: metaStr }).eq('id', sf.id).select('id');
            writeError = error || (!upd || upd.length === 0 ? new Error('Nenhuma linha atualizada') : null);
          } else {
            const user = get().users[userId] || get().currentUser;
            const { error } = await supabase.from('storefronts').insert({
              partner_id: userId,
              store_name: user?.name || 'Loja',
              logo_url: metaStr
            });
            writeError = error;
          }
          if (writeError) throw writeError;
          markPriceEdit();
        } catch (err) {
          console.error("Exceção ao persistir disponibilidade do açaí:", err);
          // R68b: não deixa a tela mostrando um estado que não foi salvo
          if (previousAvail) {
            set((state) => {
              const isCurrent = state.currentUser?.id === userId;
              const user = (isCurrent ? state.currentUser : null) || state.users[userId];
              if (!user) return state;
              const reverted = { ...user, availabilityB2C: previousAvail } as User;
              return {
                users: { ...state.users, [userId]: reverted },
                currentUser: isCurrent ? reverted : state.currentUser
              };
            });
          }
          if (typeof window !== 'undefined') alert('Não foi possível salvar a disponibilidade. Verifique a internet e tente novamente.');
        }
      },

      
      updateStorePhoto: async (userId, photoUrl) => {
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = state.users[userId] || (isCurrent ? state.currentUser : null);
          if (!user) return state;
          const patch: Partial<User> = { photo: photoUrl };
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], patch) as User)
            : { ...user, ...patch };
          return {
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });

        try {
          const { data: sf } = await supabase.from('storefronts').select('id, logo_url').eq('partner_id', userId).maybeSingle();
          const existingMeta = parseStorefrontMeta(sf?.logo_url);
          const metaStr = JSON.stringify({
            ...existingMeta,
            storePhoto: photoUrl
          });
          if (sf?.id) {
            await supabase.from('storefronts').update({ logo_url: metaStr }).eq('id', sf.id);
          } else {
            const user = get().users[userId] || get().currentUser;
            await supabase.from('storefronts').insert({
              partner_id: userId,
              store_name: user?.name || 'Loja',
              logo_url: metaStr
            });
          }
        } catch (err) {
          console.error("Exceção ao persistir foto da loja:", err);
        }
      },
      updateUserPhoto: async (userId, photoUrl) => {
        return get().updateStorePhoto(userId, photoUrl);
      },
      updateAcaiImage: async (userId, type, imageUrl) => {
        let updatedAvail: { popular: boolean; medio: boolean; grosso: boolean; branco?: boolean; congelado?: boolean } = { popular: true, medio: true, grosso: true, branco: true, congelado: true };
        let updatedImages: Record<string, string | undefined> = {};
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = (isCurrent ? state.currentUser : null) || state.users[userId];
          if (!user) return state;
          const currentAvail = user.availabilityB2C || { popular: true, medio: true, grosso: true, branco: true, congelado: true };
          updatedAvail = {
            popular: currentAvail.popular !== false,
            medio: currentAvail.medio !== false,
            grosso: currentAvail.grosso !== false,
            branco: currentAvail.branco !== false,
            congelado: (currentAvail as any).congelado !== false,
          };
          const currentImages = user.imagesB2C || {};
          updatedImages = {
            ...currentImages,
            [type]: imageUrl
          };
          const patch: Partial<User> = { imagesB2C: updatedImages };
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], patch) as User)
            : { ...user, ...patch };
          return {
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });

        // Persistir no Supabase (storefronts.logo_url como metadados JSON)
        try {
          const { data: sf } = await supabase.from('storefronts').select('id, logo_url').eq('partner_id', userId).maybeSingle();
          const existingMeta = parseStorefrontMeta(sf?.logo_url);
          const metaStr = JSON.stringify({
            ...existingMeta,
            availabilityB2C: updatedAvail,
            imagesB2C: updatedImages
          });
          if (sf?.id) {
            await supabase.from('storefronts').update({ logo_url: metaStr }).eq('id', sf.id);
          } else {
            const user = get().users[userId] || get().currentUser;
            await supabase.from('storefronts').insert({
              partner_id: userId,
              store_name: user?.name || 'Loja',
              logo_url: metaStr
            });
          }
        } catch (err) {
          console.error("Exceção ao persistir imagem do açaí:", err);
        }
      },

      updateAcaiDescriptions: async (userId, descriptions) => {
        markPriceEdit();
        let updatedDescs: Record<string, string | undefined> = {};
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = state.users[userId] || (isCurrent ? state.currentUser : null);
          if (!user) return state;
          const currentDescs = user.descriptionsB2C || {};
          updatedDescs = {
            ...currentDescs,
            ...descriptions
          };
          const patch: Partial<User> = { descriptionsB2C: updatedDescs };
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], patch) as User)
            : { ...user, ...patch };
          return {
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });

        // Persistir no Supabase (storefronts.logo_url como metadados JSON)
        try {
          const { data: sf } = await supabase.from('storefronts').select('id, logo_url').eq('partner_id', userId).maybeSingle();
          const existingMeta = parseStorefrontMeta(sf?.logo_url);
          const metaStr = JSON.stringify({
            ...existingMeta,
            descriptionsB2C: {
              ...(existingMeta.descriptionsB2C || {}),
              ...descriptions
            }
          });
          if (sf?.id) {
            await supabase.from('storefronts').update({ logo_url: metaStr }).eq('id', sf.id);
          } else {
            const user = get().users[userId] || get().currentUser;
            await supabase.from('storefronts').insert({
              partner_id: userId,
              store_name: user?.name || 'Loja',
              logo_url: metaStr
            });
          }
        } catch (err) {
          console.error("Exceção ao persistir descrições do açaí:", err);
        }
      },

      toggleB2BAvailability: async (userId) => {
        let updatedAvail = { lata: true };
        let updatedImages = {};
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = state.users[userId] || (isCurrent ? state.currentUser : null);
          if (!user) return state;
          const currentAvail = user.availabilityB2B || { lata: true };
          updatedAvail = {
            ...currentAvail,
            lata: currentAvail.lata === false ? true : false
          };
          updatedImages = user.imagesB2B || {};
          const patch: Partial<User> = { availabilityB2B: updatedAvail };
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], patch) as User)
            : { ...user, ...patch };
          return {
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });

        // Persistir no Supabase (storefronts.logo_url como metadados JSON)
        try {
          const { data: sf } = await supabase.from('storefronts').select('id, logo_url').eq('partner_id', userId).maybeSingle();
          const existingMeta = parseStorefrontMeta(sf?.logo_url);
          const metaStr = JSON.stringify({
            ...existingMeta,
            availabilityB2B: updatedAvail,
            imagesB2B: updatedImages
          });
          if (sf?.id) {
            await supabase.from('storefronts').update({ logo_url: metaStr }).eq('id', sf.id);
          } else {
            const user = get().users[userId] || get().currentUser;
            await supabase.from('storefronts').insert({
              partner_id: userId,
              store_name: user?.name || 'Fornecedor',
              logo_url: metaStr
            });
          }
        } catch (err) {
          console.error("Exceção ao persistir disponibilidade B2B:", err);
        }
      },

      updateB2BImage: async (userId, imageUrl) => {
        let updatedAvail = { lata: true };
        let updatedImages: Record<string, string | undefined> = {};
        set((state) => {
          const isCurrent = state.currentUser?.id === userId;
          const user = state.users[userId] || (isCurrent ? state.currentUser : null);
          if (!user) return state;
          updatedAvail = user.availabilityB2B || { lata: true };
          const currentImages = user.imagesB2B || {};
          updatedImages = {
            ...currentImages,
            lata: imageUrl
          };
          const patch: Partial<User> = { imagesB2B: updatedImages };
          const updatedUser = isCurrent
            ? (mergeCurrentUserPatch(state.currentUser, state.users[userId], patch) as User)
            : { ...user, ...patch };
          return {
            users: { ...state.users, [userId]: updatedUser },
            currentUser: isCurrent ? updatedUser : state.currentUser
          };
        });

        // Persistir no Supabase (storefronts.logo_url como metadados JSON)
        try {
          const { data: sf } = await supabase.from('storefronts').select('id, logo_url').eq('partner_id', userId).maybeSingle();
          const existingMeta = parseStorefrontMeta(sf?.logo_url);
          const metaStr = JSON.stringify({
            ...existingMeta,
            availabilityB2B: updatedAvail,
            imagesB2B: updatedImages
          });
          if (sf?.id) {
            await supabase.from('storefronts').update({ logo_url: metaStr }).eq('id', sf.id);
          } else {
            const user = get().users[userId] || get().currentUser;
            await supabase.from('storefronts').insert({
              partner_id: userId,
              store_name: user?.name || 'Fornecedor',
              logo_url: metaStr
            });
          }
        } catch (err) {
          console.error("Exceção ao persistir imagem B2B:", err);
        }
      },

      criarPedido: async (tipo, targetId, deliveryInfo?: { address?: string; lat?: number; lng?: number; reference?: string; isCustomAddress?: boolean }, overrideCpf?: string) => {
        await get().fetchAllUsers(true);
        const state = get();
        if (!state.currentUser) return;
        const currentUser = state.currentUser;
        
        let originId = currentUser.id;
        let destId = targetId || '';

        if (tipo === 'B2C' || tipo === 'B2B') { originId = targetId || ''; destId = currentUser.id; }
        if (tipo === 'COLETA') { destId = 'ecoponto'; }

        // BLOQUEIO DE PEDIDO SE A LOJA ESTIVER FECHADA/PAUSADA
        if (tipo === 'B2C' && targetId) {
          const targetStore = state.users[targetId];
          if (targetStore?.status === 'paused') {
            alert(`⚠️ A batedeira "${targetStore.name || 'selecionada'}" está fechada no momento e não está aceitando novos pedidos.`);
            return { error: 'Loja fechada no momento.' };
          }
        }

        // REVALIDAÇÃO PRÉ-CHECKOUT DIRETA NO SUPABASE (Regras 11 e 12)
        if ((tipo === 'B2C' || tipo === 'B2B') && targetId && state.cart.items.length > 0) {
          try {
            const { data: sfData } = await supabase
              .from('storefronts')
              .select('id, partner_id, price_b2c_popular, price_b2c_medio, price_b2c_grosso, price_b2b, frete_subsidy_pct, products(id, name, price)') // 11/12: price_b2c_branco não existe no banco (o preço do branco fica no logo_url/meta)
              .or(`id.eq.${targetId},partner_id.eq.${targetId}`)
              .maybeSingle();

            if (sfData) {
              let mismatchFound = false;
              const validatedItems = state.cart.items.map(item => {
                let currentDbPrice = item.price;
                if (item.id === 'popular') currentDbPrice = sfData.price_b2c_popular ?? item.price;
                else if (item.id === 'medio') currentDbPrice = sfData.price_b2c_medio ?? item.price;
                else if (item.id === 'grosso') currentDbPrice = sfData.price_b2c_grosso ?? item.price;
                else if (item.id === 'branco') currentDbPrice = (sfData as any).price_b2c_branco ?? item.price;
                else if (item.id === 'lata') currentDbPrice = (sfData as any).price_b2b ?? item.price;
                else {
                  const dbProd = (sfData.products || []).find((p: any) => p.id === item.id);
                  if (dbProd) currentDbPrice = dbProd.price;
                }

                if (currentDbPrice !== item.price) {
                  mismatchFound = true;
                }
                return { ...item, price: currentDbPrice };
              });

              if (mismatchFound) {
                set({ cart: { storeId: targetId, items: validatedItems } });
                alert("⚠️ Atenção: Os preços ou condições de alguns produtos no seu carrinho foram atualizados pela Loja/Batedeira. Atualizamos seu carrinho com os novos valores mais recentes. Por favor, confira o valor total e clique em Finalizar Pedido novamente.");
                return { error: 'Preços atualizados pela loja. Confira seu carrinho antes de pagar.' };
              }
            }
          } catch (valErr) {
            console.warn("Aviso na revalidação pré-checkout:", valErr);
          }
        }

        const p1 = state.users[originId];
        const p2 = state.users[destId];
        
        // Se o cliente forneceu coordenadas dinamicas (GPS ou outro endereco), usa essas coordenadas
        const destLat = deliveryInfo?.lat ?? p2?.lat;
        const destLng = deliveryInfo?.lng ?? p2?.lng;

        const lat1 = Number(p1?.lat || 0);
        const lon1 = Number(p1?.lng || 0);
        const lat2 = Number(destLat || 0);
        const lon2 = Number(destLng || 0);

        let distKM = 3.0;
        if (lat1 !== 0 && lon1 !== 0 && lat2 !== 0 && lon2 !== 0) {
          distKM = await getRouteDistanceKm(lat1, lon1, lat2, lon2);
        }

        const userCity = currentUser.cidade || 'Belém';
        const cityRates = getRatesForCity(userCity, state.rates, state.cities);

        const calcFrete = (t: string, d: number) => calculateOrderFreight(t, d, cityRates);

        const cartItems = state.cart.items;
        if (cartItems.length === 0 && tipo !== 'COLETA') {
            alert('Seu carrinho está vazio.');
            return;
        }

        const valColeta = calcFrete('COLETA', distKM);
        const finalCartItems = tipo === 'COLETA' 
          ? [{ id: 'COLETA', name: 'Serviço de Coleta (Caçamba)', price: valColeta, quantity: 1 }] 
          : cartItems;

        const itemsTotal = finalCartItems.reduce((acc, item) => acc + (item.price * item.quantity), 0);
        const totalQuantity = finalCartItems.reduce((acc, item) => acc + item.quantity, 0);

        const novoPedido: Order = {
          id: `PED-${String(state.orderCounter).padStart(3, '0')}`,
          type: tipo,
          status: 'aguardando_pagamento',
          criadoPor: currentUser.id,
          origemId: originId,
          destinoId: destId,
          distancia: distKM,
          clienteId: currentUser.id,
          clienteNome: currentUser.name || 'Cliente AçaíFood',
          clienteTelefone: currentUser.telefone || (currentUser as any).phone || currentUser.email || '',
          confirmacao: { entregador: false, recebedor: false },
          motoristaId: null,
          valor: itemsTotal,
          quantity: totalQuantity,
          items: finalCartItems,
          deliveryAddress: deliveryInfo?.address || currentUser.endereco || (currentUser.bairro ? `${currentUser.bairro}, ${currentUser.cidade || 'Belém'}` : ''),
          deliveryLat: deliveryInfo?.lat,
          deliveryLng: deliveryInfo?.lng,
          deliveryReference: deliveryInfo?.reference || (currentUser as any).referencia || '',
          taxas: { entregaTotal: 0, entregaMotorista: 0, entregaCliente: 0, entregaLoja: 0, entregaFornecedor: 0, plataformaVenda: 0, plataformaEntrega: 0, plataformaTotal: 0, repasse: 0 }
        };

        if (tipo === 'B2C' && targetId) {
          const loja = state.users[targetId];
          const titles = cartItems.map(i => `${i.quantity}x ${i.name}`).join(', ');
          
          novoPedido.title = `${titles} (${loja.name})`;
          novoPedido.clienteId = currentUser.id;
          novoPedido.clienteNome = currentUser.name;
          novoPedido.clienteTelefone = currentUser.telefone;
          novoPedido.destinoId = currentUser.id;

          novoPedido.lojaId = targetId;
          novoPedido.taxas.entregaTotal = calcFrete('B2C', distKM);
          novoPedido.taxas.entregaLoja = novoPedido.taxas.entregaTotal * ((loja.freteSubsidyPct || 0) / 100);
          novoPedido.taxas.entregaCliente = novoPedido.taxas.entregaTotal - novoPedido.taxas.entregaLoja;
          novoPedido.taxas.plataformaEntrega = novoPedido.taxas.entregaTotal * (cityRates.b2c_mot_plat / 100);
          novoPedido.taxas.entregaMotorista = novoPedido.taxas.entregaTotal - novoPedido.taxas.plataformaEntrega;
          novoPedido.taxas.plataformaVenda = novoPedido.valor * (cityRates.b2c_plat / 100);
          novoPedido.taxas.plataformaTotal = novoPedido.taxas.plataformaVenda + novoPedido.taxas.plataformaEntrega;
          novoPedido.taxas.repasse = novoPedido.valor - novoPedido.taxas.plataformaVenda - novoPedido.taxas.entregaLoja;
        } 
        
        // Simulação rápida para B2B e Coleta
        if (tipo === 'B2B' && targetId) {
            const forn = state.users[targetId];
            const titles = cartItems.map(i => `${i.quantity}x ${i.name}`).join(', ');

            novoPedido.title = `${titles} (${forn.name})`;
            novoPedido.lojaId = currentUser.id;
            novoPedido.fornecedorId = targetId;
            novoPedido.taxas.entregaTotal = calcFrete('B2B', distKM);
            novoPedido.taxas.entregaFornecedor = novoPedido.taxas.entregaTotal * ((forn.freteSubsidyPct || 0) / 100);
            novoPedido.taxas.entregaLoja = novoPedido.taxas.entregaTotal - novoPedido.taxas.entregaFornecedor;
            novoPedido.taxas.plataformaEntrega = novoPedido.taxas.entregaTotal * (cityRates.b2b_mot_plat / 100);
            novoPedido.taxas.entregaMotorista = novoPedido.taxas.entregaTotal - novoPedido.taxas.plataformaEntrega;
            novoPedido.taxas.plataformaVenda = novoPedido.valor * (cityRates.b2b_plat / 100);
            novoPedido.taxas.plataformaTotal = novoPedido.taxas.plataformaVenda + novoPedido.taxas.plataformaEntrega;
            novoPedido.taxas.repasse = novoPedido.valor - novoPedido.taxas.plataformaVenda - novoPedido.taxas.entregaFornecedor;
        }

        if (tipo === 'COLETA') {
          novoPedido.title = `Coleta de Carroço / Resíduos (Caçamba)`;
          novoPedido.lojaId = currentUser.id;
          novoPedido.taxas.entregaTotal = valColeta;
          novoPedido.taxas.entregaLoja = valColeta;
          novoPedido.taxas.plataformaEntrega = valColeta * (cityRates.col_mot_plat / 100);
          novoPedido.taxas.entregaMotorista = valColeta - novoPedido.taxas.plataformaEntrega;
          novoPedido.taxas.plataformaVenda = 0;
          novoPedido.taxas.plataformaTotal = novoPedido.taxas.plataformaEntrega;
          novoPedido.taxas.repasse = 0;
        }

        // 1. Processar Pagamento e Criação do Pedido via API Segura (/api/asaas/checkout)
        try {
          const totalValue = tipo === 'COLETA' 
            ? Number(valColeta.toFixed(2))
            : (tipo === 'B2C' 
                ? Number((novoPedido.valor + (novoPedido.taxas.entregaCliente || 0)).toFixed(2))
                : Number((novoPedido.valor + (novoPedido.taxas.entregaLoja || 0)).toFixed(2)));

          let userCpfCnpj = overrideCpf ? String(overrideCpf).replace(/\D/g, '') : (currentUser.cpfCnpj || get().users[currentUser.id]?.cpfCnpj);
          if (!userCpfCnpj && currentUser.id) {
            try {
              const { data: dbUser } = await supabase.rpc('get_my_profile_json');
              if (dbUser && dbUser.cpf_cnpj) {
                userCpfCnpj = dbUser.cpf_cnpj;
              }
            } catch (err) {
              console.warn("Erro ao buscar CPF do usuário no banco:", err);
            }
          }

          if (userCpfCnpj && validateCpfCnpjDigits(userCpfCnpj)) {
            const updatedUser = { ...currentUser, cpfCnpj: userCpfCnpj };
            set((state) => ({
              currentUser: updatedUser,
              users: { ...state.users, [currentUser.id]: updatedUser }
            }));
            // R59: o CPF/CNPJ do comprador é salvo pelo servidor em /api/asaas/checkout (o app não grava cpf_cnpj — R12)
          } else {
            return {
              error: 'Por favor, informe seu CPF para gerar o Pix registrado no Banco Central.'
            };
          }

          const subHeaders = await getAuthHeaders();
          let asaasResult: any = null;
          let checkoutErrorMsg = '';

          try {
            const apiRes = await fetch('/api/asaas/checkout', {
              method: 'POST',
              headers: { ...subHeaders, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                orderType: tipo,
                targetId: targetId,
                buyerId: currentUser.id,
                customerEmail: currentUser.email || null,
                customerName: currentUser.name || 'Cliente AçaíFood',
                customerPhone: currentUser.telefone || (currentUser as any).phone || '',
                customerCpfCnpj: userCpfCnpj,
                productsSubtotal: novoPedido.valor,
                deliveryDistanceKm: novoPedido.distancia || 0,
                deliveryInfo: {
                  address: deliveryInfo?.address || currentUser.endereco,
                  lat: deliveryInfo?.isCustomAddress ? (deliveryInfo?.lat ?? null) : (deliveryInfo?.lat || currentUser.lat),
                  lng: deliveryInfo?.isCustomAddress ? (deliveryInfo?.lng ?? null) : (deliveryInfo?.lng || currentUser.lng),
                  reference: deliveryInfo?.reference,
                  isCustomAddress: Boolean(deliveryInfo?.isCustomAddress)
                },
                items: finalCartItems,
                taxas: novoPedido.taxas
              })
            });

            const apiData = await apiRes.json();
            if (apiRes.ok && apiData && (apiData.pixCopiaECola || apiData.pixQrCode || apiData.invoiceUrl)) {
              asaasResult = apiData;
            } else if (apiData && apiData.error) {
              checkoutErrorMsg = apiData.error;
            }
          } catch (err: any) {
            console.warn("Erro ao chamar /api/asaas/checkout:", err);
            checkoutErrorMsg = err.message || 'Erro de conexão ao gerar o Pix';
          }

          if (!asaasResult || (!asaasResult.pixCopiaECola && !asaasResult.pixQrCode && !asaasResult.invoiceUrl)) {
            return {
              error: checkoutErrorMsg || 'Não foi possível gerar o Pix oficial da cobrança no Asaas. Tente novamente.'
            };
          }

          const orderIdToUse = asaasResult.orderId;
          const finalPin = asaasResult.deliveryPin || novoPedido.deliveryPin;
          const finalPickupPin = asaasResult.pickupPin || novoPedido.pickupPin;

          // Salva pedido no estado local com dados do Pix oficial Asaas
          const finalPedido: Order = { 
            ...novoPedido, 
            id: orderIdToUse, 
            orderNumber: asaasResult.orderNumber != null ? Number(asaasResult.orderNumber) : null,
            deliveryPin: finalPin,
            pickupPin: finalPickupPin,
            pixQrCode: asaasResult.pixQrCode || null,
            pixCopiaECola: asaasResult.pixCopiaECola || null,
            invoiceUrl: asaasResult.invoiceUrl || null,
            totalValue: asaasResult.totalValue || totalValue,
            ...(asaasResult.paymentId ? { asaasPaymentId: asaasResult.paymentId, paymentId: asaasResult.paymentId } : {})
          };

          set({ 
             orders: [finalPedido, ...get().orders.filter(o => o.id !== orderIdToUse)], 
             orderCounter: get().orderCounter + 1,
             cart: { storeId: null, items: [] } // Limpa o carrinho somente após sucesso confirmado
          });

          return {
             invoiceUrl: asaasResult.invoiceUrl || null,
             pixQrCode: asaasResult.pixQrCode || null,
             pixCopiaECola: asaasResult.pixCopiaECola || null,
             paymentId: asaasResult.paymentId,
             orderId: orderIdToUse,
             orderNumber: asaasResult.orderNumber != null ? Number(asaasResult.orderNumber) : null,
             isSandbox: Boolean(asaasResult.isSandbox),
             totalValue: asaasResult.totalValue || totalValue
          };
          
        } catch(e: any) {
            console.error("Fatal exception during checkout:", e);
            return {
              error: e.message || 'Erro fatal ao processar o pagamento'
            };
        }

      },

      acaoPedido: async (orderId, action, pinStr?: string, reasonStr?: string) => {
        const state = get();
        const currentUser = state.currentUser;
        if (!currentUser) return false;

        // 0. Validação Segura do PIN de Retirada (Coleta no Balcão / Fornecedor)
        if (action === 'validar_pin_retirada') {
            const cleanPin = (pinStr || '').trim();
            if (!cleanPin || cleanPin.length !== 4) {
              alert("⚠️ Por favor, digite o PIN de Retirada de 4 dígitos informado pelo estabelecimento.");
              return false;
            }

            try {
              const { data: pinRes, error: pinErr } = await supabase.rpc('check_pickup_pin', {
                p_order_id: orderId,
                p_pin: cleanPin,
                p_device_info: typeof navigator !== 'undefined' ? navigator.userAgent : 'App Client'
              });

              if (!pinErr && pinRes?.success) {
                const nowIso = new Date().toISOString();
                set((state) => ({
                  orders: state.orders.map(o => o.id === orderId ? { ...o, pickedUpAt: nowIso, status: 'em_rota' } : o)
                }));
                await get().fetchOrders(currentUser.id, true);
                return true;
              }

              const errMsg = pinRes?.error || pinErr?.message || 'PIN de Retirada inválido.';
              alert(`❌ ${errMsg}`);
              await get().fetchOrders(currentUser.id, true);
              return false;
            } catch (err: any) {
              console.error("Erro ao validar PIN de retirada no servidor:", err);
              alert("Erro ao validar o PIN de retirada. Tente novamente.");
              return false;
            }
        }

        // 1. Validação Segura de PIN via RPC Supabase
        if (action === 'validar_pin') {
            const cleanPin = (pinStr || '').trim();
            if (!cleanPin || cleanPin.length !== 4) {
              alert("⚠️ Por favor, digite o PIN de 4 dígitos informado pelo cliente.");
              return;
            }

            try {
              const { data: pinRes, error: pinErr } = await supabase.rpc('check_delivery_pin', {
                p_order_id: orderId,
                p_pin: cleanPin,
                p_device_info: typeof navigator !== 'undefined' ? navigator.userAgent : 'App Client'
              });

              if (!pinErr && pinRes?.success) {
                const nowIso = new Date().toISOString();
                set((state) => ({
                  orders: state.orders.map(o => o.id === orderId ? { ...o, deliveredAt: nowIso, receivedAt: nowIso, status: 'entregue' } : o)
                }));
                getAuthHeaders().then(headers => {
                  fetch('/api/settlements/process?orderId=' + encodeURIComponent(orderId), { method: 'POST', headers }).catch(e => console.warn('Aviso settlement post-pin:', e));
                }).catch(() => {});
                await get().fetchOrders(currentUser.id, true);
                return;
              }

              const errMsg = pinRes?.error || pinErr?.message || 'PIN de segurança inválido.';
              alert(`❌ ${errMsg}`);
              await get().fetchOrders(currentUser.id, true);
              return;
            } catch (err: any) {
              console.error("Erro ao validar PIN de entrega no servidor:", err);
              alert("Erro ao validar o PIN de entrega. Tente novamente.");
              return;
            }
        }

        // 2. Aceitação Atômica Condicional de Corrida pelo Operador (Regras Parte B Item 2)
        if (action === 'aceitar_motorista') {
            // Corrida só é paga na conta Asaas do entregador: exigir conta aprovada antes de aceitar
            if (currentUser.role !== 'admin') {
              let accStatus = String(currentUser.asaas_account_status || '').toUpperCase();
              if (accStatus !== 'APPROVED') {
                try {
                  const { data: me } = await supabase.from('users').select('asaas_account_status').eq('id', currentUser.id).maybeSingle();
                  accStatus = String(me?.asaas_account_status || '').toUpperCase();
                } catch (_e) { /* mantém o status em cache */ }
              }
              if (accStatus !== 'APPROVED') {
                alert("⚠️ Sua conta Asaas ainda não está aprovada. Abra \"Minha conta Asaas\" no painel e envie os documentos. Só é possível aceitar corridas com a conta aprovada, porque o pagamento cai nela.");
                return false;
              }
            }
            try {
              const { data: acceptRes, error: acceptErr } = await supabase.rpc('accept_order_atomic', {
                p_order_id: orderId
              });

              // Sem gravação direta em orders: só a RPC atômica aceita a corrida
              if (acceptErr || !acceptRes?.success) {
                const errMsg = acceptRes?.error || acceptErr?.message || 'Este pedido não está pronto para despacho ou já foi aceito por outro operador.';
                alert(`⚠️ ${errMsg}`);
                await get().fetchOrders(currentUser.id, true);
                return false;
              }
            } catch (err: any) {
              console.error("Erro ao aceitar corrida via escrita atômica:", err);
              alert("Erro de conexão ao aceitar a corrida.");
              return false;
            }
        }

        if (action === 'pagar_motorista') {
             const motoristaId = orderId;
             try {
               await supabase.rpc('advance_order_status', {
                 p_order_id: orderId,
                 p_action: 'archive_driver',
                 p_reason: 'Arquivamento de entrega pelo operador/admin'
               });
             } catch (err) {
               console.warn("Aviso ao arquivar entregas:", err);
             }
             await get().fetchOrders(currentUser.id, true);
             return;
        }

        if (action === 'deletar_pedido') {
            const { error } = await supabase.from('orders').update({ is_hidden: true }).eq('id', orderId);
            if (!error) {
                set((state) => ({ orders: state.orders.filter(o => o.id !== orderId) }));
            } else {
                console.error("Error hiding order:", error);
                alert("Erro ao remover pedido do histórico.");
            }
            return;
        }

        let newDbStatus = '';
        let driverId = null;

        set((state) => {
          const newOrders = state.orders.map(o => {
            if (o.id !== orderId) return o;
            const newOrder = { ...o };
            const nowIso = new Date().toISOString();
            // Cancelamento: não marca "cancelado" na tela antes do servidor confirmar o estorno.
            // Se o estorno falhar, o pedido continua visível e pago, e pode ser cancelado de novo.
            if (action === 'cancelar_pedido' || action === 'cancelar_cliente' || action === 'recusar_loja' || action === 'recusar_forn' || action === 'recusar_fornecedor' || action === 'cancelar_loja' || action === 'cancelar_fornecedor') { newDbStatus = 'CANCELLED'; }
            if (action === 'confirmar_pagamento' || action === 'pagar') { 
              newOrder.status = o.type === 'COLETA' ? 'pronto' : 'pendente'; 
              newDbStatus = o.type === 'COLETA' ? 'READY' : 'PAID'; 
            }
            if (action === 'aceitar_loja' || action === 'aceitar_forn') { 
              newOrder.status = 'preparo'; 
              newDbStatus = 'PREPARING';
              newOrder.acceptedAt = newOrder.readyAt && new Date(newOrder.readyAt).getTime() < new Date(nowIso).getTime() ? newOrder.readyAt : nowIso;
            }
            if (action === 'chamar_moto' || action === 'chamar_caminhao') { 
              newOrder.status = 'pronto'; 
              newDbStatus = 'READY';
              if (!newOrder.acceptedAt) newOrder.acceptedAt = nowIso;
              newOrder.readyAt = newOrder.pickedUpAt && new Date(newOrder.pickedUpAt).getTime() < new Date(nowIso).getTime() ? newOrder.pickedUpAt : nowIso;
            }
            if (action === 'aceitar_motorista') { 
              newOrder.status = 'em_rota'; 
              newOrder.motoristaId = state.currentUser?.id || null; 
              newDbStatus = 'DELIVERING'; 
              driverId = newOrder.motoristaId; 
            }
            if (action === 'retirar_pedido') {
              if (!newOrder.acceptedAt) newOrder.acceptedAt = nowIso;
              if (!newOrder.readyAt) newOrder.readyAt = nowIso;
              newOrder.pickedUpAt = nowIso;
              newDbStatus = 'DELIVERING';
            }
            if (action === 'conf_motorista') {
              if (!newOrder.acceptedAt) newOrder.acceptedAt = nowIso;
              if (!newOrder.readyAt) newOrder.readyAt = nowIso;
              if (!newOrder.pickedUpAt) newOrder.pickedUpAt = nowIso;
              newOrder.deliveredAt = nowIso;
              newOrder.status = 'aguardando_cliente';
              newDbStatus = 'DELIVERED';
            }
            if (action === 'conf_recebedor' || action === 'validar_pin' || action === 'forcar_baixa') {
              if (action === 'forcar_baixa' && state.currentUser?.role !== 'admin') {
                return o;
              }
              if (!newOrder.acceptedAt) newOrder.acceptedAt = nowIso;
              if (!newOrder.readyAt) newOrder.readyAt = nowIso;
              if (!newOrder.pickedUpAt) newOrder.pickedUpAt = nowIso;
              if (!newOrder.deliveredAt) newOrder.deliveredAt = nowIso;
              newOrder.receivedAt = nowIso;
              newOrder.status = 'entregue';
              newDbStatus = 'RECEIVED';
            }
            return newOrder;
          });
          return { orders: newOrders };
        });

        const updates: any = {};
        if (newDbStatus) updates.status = newDbStatus;
        if (driverId) updates.driver_id = driverId;

        const nowIsoUpdate = new Date().toISOString();
        const nowTimeUpdate = new Date(nowIsoUpdate).getTime();
        const targetCurrentOrder = state.orders.find(o => o.id === orderId);

        if (action === 'aceitar_loja' || action === 'aceitar_forn') {
          let tAccepted = nowIsoUpdate;
          if (targetCurrentOrder?.readyAt && new Date(targetCurrentOrder.readyAt).getTime() < nowTimeUpdate) {
            tAccepted = targetCurrentOrder.readyAt;
          }
          updates.accepted_at = tAccepted;
        }

        if (action === 'chamar_moto' || action === 'chamar_caminhao') {
          let tReady = nowIsoUpdate;
          if (!targetCurrentOrder?.acceptedAt) {
            updates.accepted_at = tReady;
          }
          if (targetCurrentOrder?.pickedUpAt && new Date(targetCurrentOrder.pickedUpAt).getTime() < nowTimeUpdate) {
            tReady = targetCurrentOrder.pickedUpAt;
          }
          updates.ready_at = tReady;
        }

        if (action === 'retirar_pedido') {
          let tPicked = nowIsoUpdate;
          if (!targetCurrentOrder?.acceptedAt) updates.accepted_at = tPicked;
          if (!targetCurrentOrder?.readyAt) updates.ready_at = tPicked;
          if (targetCurrentOrder?.deliveredAt && new Date(targetCurrentOrder.deliveredAt).getTime() < nowTimeUpdate) {
            tPicked = targetCurrentOrder.deliveredAt;
          }
          updates.picked_up_at = tPicked;
        }

        if (action === 'conf_motorista') {
          let tDelivered = nowIsoUpdate;
          if (!targetCurrentOrder?.acceptedAt) updates.accepted_at = tDelivered;
          if (!targetCurrentOrder?.readyAt) updates.ready_at = tDelivered;
          if (!targetCurrentOrder?.pickedUpAt) updates.picked_up_at = tDelivered;
          if (targetCurrentOrder?.receivedAt && new Date(targetCurrentOrder.receivedAt).getTime() < nowTimeUpdate) {
            tDelivered = targetCurrentOrder.receivedAt;
          }
          updates.delivered_at = tDelivered;
        }

        if (action === 'conf_recebedor' || action === 'validar_pin' || action === 'forcar_baixa') {
          let tReceived = nowIsoUpdate;
          if (!targetCurrentOrder?.acceptedAt) updates.accepted_at = tReceived;
          if (!targetCurrentOrder?.readyAt) updates.ready_at = tReceived;
          if (!targetCurrentOrder?.pickedUpAt) updates.picked_up_at = tReceived;
          if (!targetCurrentOrder?.deliveredAt) updates.delivered_at = tReceived;
          updates.received_at = tReceived;
        }

        if (newDbStatus === 'CANCELLED') {
          updates.cancellation_reason = reasonStr || 'Cancelamento solicitado pelo usuário antes da validação por PIN';
          updates.cancelled_at = new Date().toISOString();
          updates.cancelled_by = currentUser.id;
        }

         if (action === 'confirmar_pagamento' || action === 'pagar') {
           // O app nunca grava PAID diretamente; apenas recarrega o estado real confirmado pelo servidor
           await get().fetchOrders(currentUser.id, true);
           return;
         }

         let rpcAction = '';
         if (action === 'aceitar_loja' || action === 'aceitar_forn') rpcAction = 'accept';
         else if (action === 'chamar_moto' || action === 'chamar_caminhao') rpcAction = 'ready';
         else if (action === 'retirar_pedido') rpcAction = 'pickup';
         else if (action === 'conf_motorista') rpcAction = 'delivered_by_driver';
         else if (action === 'forcar_baixa') rpcAction = 'force_receive';
         // Cancelamento (pago ou não) vai direto para /api/asaas/refund, que apaga a cobrança pendente ou estorna a paga.
         // (A RPC cancel_unpaid cancelava antes e o /refund depois recusava o pedido já cancelado.)

         if (rpcAction && action !== 'validar_pin' && action !== 'aceitar_motorista') {
           try {
             const { data: advRes, error: advErr } = await supabase.rpc('advance_order_status', {
               p_order_id: orderId,
               p_action: rpcAction,
               p_reason: reasonStr || 'Transição efetuada pelo app'
             });

             if (advErr || (advRes && !advRes.success)) {
               const msg = advRes?.error || advErr?.message || 'Falha ao atualizar status do pedido.';
               alert(`⚠️ ${msg}`);
             }
           } catch (rpcErr: any) {
             console.warn("RPC advance_order_status notice:", rpcErr);
           }

           await get().fetchOrders(currentUser.id, true);

           if (action === 'forcar_baixa' || action === 'conf_recebedor') {
              const currentOrder = get().orders.find(o => o.id === orderId) || state.orders.find(o => o.id === orderId);
              if (currentOrder) {
                get().incrementAdminBalances(currentOrder);
              }
              getAuthHeaders().then(headers => {
                fetch('/api/settlements/process?orderId=' + encodeURIComponent(orderId), { method: 'POST', headers })
                  .catch(e => console.warn('Aviso settlement post-forcar_baixa:', e));
              }).catch(() => {});
           }
         }

        if (newDbStatus === 'CANCELLED') {
           try {
              const targetOrder = get().orders.find(o => o.id === orderId) || state.orders.find(o => o.id === orderId);
              const paymentIdToUse = (targetOrder as any)?.paymentId || (targetOrder as any)?.asaasPaymentId || (targetOrder as any)?.asaas_payment_id;
              const authHeaders = await getAuthHeaders();
              try {
                const res = await fetch('/api/asaas/refund', {
                  method: 'POST',
                  headers: authHeaders,
                  body: JSON.stringify({ 
                    orderId: orderId,
                    paymentId: paymentIdToUse,
                    value: targetOrder?.totalValue || (targetOrder ? (Number(targetOrder.valor || 0) + Number(targetOrder.taxas?.entregaTotal || 0)) : undefined),
                    reason: reasonStr || 'Cancelamento solicitado pelo usuário antes do PIN'
                  })
                });
                const data = await res.json().catch(() => ({}));
                if (data.awaitingFeeAuthorization || data.pending) {
                  console.log("⏳ Estorno aguardando aprovação da tarifa no Asaas:", data);
                  alert(`⏳ Estorno em andamento.\n${data.message || 'Aguardando aprovação manual da tarifa Pix no Asaas. Assim que aprovado, o estorno será concluído automaticamente.'}`);
                  await get().fetchOrders(currentUser.id, true);
                } else if (data.success) {
                  console.log("✅ Estorno Asaas efetuado com sucesso:", data);
                  alert(`❌ Pedido cancelado.\n${data.message || 'Estorno solicitado ao Asaas.'}`);
                  await get().fetchOrders(currentUser.id, true);
                } else {
                  console.warn("⚠️ Aviso no estorno Asaas:", data.error || data);
                  alert(`⚠️ O pedido NÃO foi cancelado: ${data.error || 'não foi possível processar o estorno agora.'}\nTente novamente ou fale com o suporte.`);
                  await get().fetchOrders(currentUser.id, true);
                }
              } catch (fetchErr) {
                console.warn("Erro ao solicitar estorno Asaas:", fetchErr);
                alert("⚠️ Não foi possível falar com o servidor para cancelar o pedido. Verifique a internet e tente novamente.");
                await get().fetchOrders(currentUser.id, true);
              }
           } catch(e) {
              console.error("Exceção ao solicitar estorno:", e);
           }
         }
         return true;
      },

      incrementAdminBalances: async (order) => {
        // R33 (M4): os totais do painel admin já são somados no banco pelo gatilho
        // trigger_increment_admin_balances quando o pedido é concluído. Somar aqui também
        // contava cada pedido duas vezes, então o app não grava mais nada nesta tabela.
        if (CLIENT_ADMIN_BALANCE_INCREMENT_DISABLED || !order) return;
        const volume = (order.valor || 0) + (order.taxas?.entregaTotal || 0);
        const appRev = order.taxas?.plataformaTotal || 0;

        let fornBruto = 0, fornLiq = 0;
        let batBruto = 0, batLiq = 0;
        let motBruto = 0, motLiq = 0;
        let camBruto = 0, camLiq = 0;

        if (order.type === 'B2B') {
          fornBruto = order.valor || 0;
          fornLiq = order.taxas?.repasse || 0;
          camBruto = order.taxas?.entregaTotal || 0;
          camLiq = order.taxas?.entregaMotorista || 0;
        } else if (order.type === 'B2C') {
          batBruto = order.valor || 0;
          batLiq = order.taxas?.repasse || 0;
          motBruto = order.taxas?.entregaTotal || 0;
          motLiq = order.taxas?.entregaMotorista || 0;
        } else if (order.type === 'COLETA') {
          motBruto = order.taxas?.entregaTotal || 0;
          motLiq = order.taxas?.entregaMotorista || 0;
        }

        const ids = ['historical', 'monthly', 'daily'];

        for (const id of ids) {
          try {
            const { data, error } = await supabase.from('admin_balances').select('*').eq('id', id).maybeSingle();
            
            if (error) {
              console.warn("Aviso ao buscar admin_balances para " + id + ":", error);
            }

            const currentOrders = Number(data?.total_orders || 0);
            const currentVolume = Number(data?.total_volume || 0);
            const currentAppRev = Number(data?.app_revenue || 0);
            const currentFornBruto = Number(data?.fornecedores_bruto || 0);
            const currentFornLiq = Number(data?.fornecedores_liquido || 0);
            const currentBatBruto = Number(data?.batedeiras_bruto || 0);
            const currentBatLiq = Number(data?.batedeiras_liquido || 0);
            const currentMotBruto = Number(data?.motoristas_bruto || 0);
            const currentMotLiq = Number(data?.motoristas_liquido || 0);
            const currentCamBruto = Number(data?.caminhoes_bruto || 0);
            const currentCamLiq = Number(data?.caminhoes_liquido || 0);

            const payload = {
              id,
              total_orders: currentOrders + 1,
              total_volume: currentVolume + volume,
              app_revenue: currentAppRev + appRev,
              fornecedores_bruto: currentFornBruto + fornBruto,
              fornecedores_liquido: currentFornLiq + fornLiq,
              batedeiras_bruto: currentBatBruto + batBruto,
              batedeiras_liquido: currentBatLiq + batLiq,
              motoristas_bruto: currentMotBruto + motBruto,
              motoristas_liquido: currentMotLiq + motLiq,
              caminhoes_bruto: currentCamBruto + camBruto,
              caminhoes_liquido: currentCamLiq + camLiq,
              updated_at: new Date().toISOString()
            };

            if (!data) {
              await supabase.from('admin_balances').upsert(payload);
            } else {
              await supabase.from('admin_balances').update(payload).eq('id', id);
            }
          } catch (err) {
            console.error("Erro ao incrementar admin_balances para " + id + ":", err);
          }
        }
      },

      fetchOrders: async (userId, force?: boolean) => {
         const now = Date.now();
         if (!force && lastFetchOrdersTime[userId] && now - lastFetchOrdersTime[userId] < 3000) {
             return;
         }
         lastFetchOrdersTime[userId] = now;

         const state = get();
         const currentUser = (state.currentUser?.id === userId ? state.currentUser : state.users[userId]) || state.currentUser;
         if (!currentUser) return;

          const roleLower = String(currentUser.role || '').toLowerCase();
          const isDriverRole = roleLower === 'motorista' || roleLower === 'courier' || roleLower === 'caminhao' || roleLower === 'motoboy' || roleLower === 'driver';

          const ORDER_SELECT_FIELDS_NO_NUM = `
             id, order_type, status, products_subtotal, delivery_distance_km, 
             applied_platform_fee_percent, applied_delivery_fee_per_km, applied_delivery_platform_fee_percent,
             buyer_id, seller_storefront_id, driver_id, created_at, picked_up_at, delivered_at,
             accepted_at, ready_at, received_at, asaas_payment_id, asaas_refund_status,
             refund_value, refunded_at, refund_receipt_url, refund_e2e_id, cancellation_reason, cancelled_at,
             payout_seller_done, payout_driver_done,
             seller_payout_amount, driver_payout_amount, platform_fee_amount, delivery_fee_amount, asaas_fee_amount,
             pricing_snapshot, delivery_address, delivery_lat, delivery_lng, delivery_reference, delivery_bairro,
             dispatch_mode, dispatch_mode_snapshot, radar_open_at, dispatch_called_at, stuck_alert_sent_at,
             self_delivery, assigned_via_referral, delivery_platform_fee_pct_applied,
             order_items ( id, product_name, quantity, unit_price_cents, total_price_cents )
          `;
          const ORDER_SELECT_FIELDS = `order_number, ${ORDER_SELECT_FIELDS_NO_NUM}`;

          const buildOrdersQuery = async (selectCols: string) => {
            let q = supabase.from('orders').select(selectCols);
            if (roleLower === 'loja' || roleLower === 'partner' || roleLower === 'batedeira' || roleLower === 'partner_admin') {
               const { data: sfList } = await supabase.from('storefronts').select('id').eq('partner_id', currentUser.id);
               const sfIds = (sfList || []).map((s: any) => s.id);
               sfIds.push(currentUser.id);
               q = q.or(`seller_storefront_id.in.(${sfIds.join(',')}),buyer_id.eq.${currentUser.id}`);
            } else if (roleLower === 'fornecedor' || roleLower === 'supplier') {
               const { data: sfList } = await supabase.from('storefronts').select('id').eq('partner_id', currentUser.id);
               const sfIds = (sfList || []).map((s: any) => s.id);
               sfIds.push(currentUser.id);
               q = q.or(`seller_storefront_id.in.(${sfIds.join(',')}),buyer_id.eq.${currentUser.id}`);
            } else if (isDriverRole) {
               // R35: entregador também pode comprar; vê as corridas dele e os próprios pedidos
               q = q.or(`driver_id.eq.${currentUser.id},buyer_id.eq.${currentUser.id}`);
            } else if (roleLower === 'cliente' || roleLower === 'client') {
               q = q.eq('buyer_id', currentUser.id);
            } else if (roleLower === 'admin') {
               // Admin views all system orders
            } else {
               const { data: sfList } = await supabase.from('storefronts').select('id').eq('partner_id', currentUser.id);
               const sfIds = (sfList || []).map((s: any) => s.id);
               sfIds.push(currentUser.id);
               q = q.or(`seller_storefront_id.in.(${sfIds.join(',')}),buyer_id.eq.${currentUser.id},driver_id.eq.${currentUser.id}`);
            }
            if (roleLower !== 'admin') {
               q = q.eq('is_hidden', false);
            }
            return q.order('created_at', { ascending: false }).limit(200);
          };

          // Fetch orders using primary query (sem colunas de PIN; com order_number R65)
          const firstRes = await buildOrdersQuery(ORDER_SELECT_FIELDS);
          let dbOrders: any[] | null = firstRes.data;
          let error = firstRes.error;

          // Se falhou apenas porque a coluna order_number (R65) ainda não foi criada no banco, mantém todos os outros campos
          if (error || !dbOrders) {
             const noNumRes = await buildOrdersQuery(ORDER_SELECT_FIELDS_NO_NUM);
             if (!noNumRes.error && noNumRes.data) {
               dbOrders = noNumRes.data;
               error = null;
             }
          }

          if (error || !dbOrders) {
             console.warn("Primary fetchOrders query notice (executing safe fallback):", error);
             const ORDER_SELECT_FIELDS_LEGACY = `
                id, order_type, status, products_subtotal, delivery_distance_km, 
                applied_platform_fee_percent, applied_delivery_fee_per_km, applied_delivery_platform_fee_percent,
                buyer_id, seller_storefront_id, driver_id, created_at, picked_up_at, delivered_at,
                accepted_at, ready_at, received_at, asaas_payment_id,
                payout_seller_done, payout_driver_done,
                delivery_address, delivery_lat, delivery_lng, delivery_reference, delivery_bairro,
                order_items ( id, product_name, quantity, unit_price_cents, total_price_cents )
             `;
             let fallbackQuery = supabase.from('orders').select(ORDER_SELECT_FIELDS_LEGACY);
             if (roleLower === 'loja' || roleLower === 'partner' || roleLower === 'batedeira' || roleLower === 'partner_admin') {
                const { data: sfList } = await supabase.from('storefronts').select('id').eq('partner_id', currentUser.id);
                const sfIds = (sfList || []).map((s: any) => s.id);
                sfIds.push(currentUser.id);
                fallbackQuery = fallbackQuery.or(`seller_storefront_id.in.(${sfIds.join(',')}),buyer_id.eq.${currentUser.id}`);
             } else if (isDriverRole) {
                fallbackQuery = fallbackQuery.or(`driver_id.eq.${currentUser.id},buyer_id.eq.${currentUser.id}`);
             } else if (roleLower === 'cliente' || roleLower === 'client') {
                fallbackQuery = fallbackQuery.eq('buyer_id', currentUser.id);
             }
             if (roleLower !== 'admin') {
                fallbackQuery = fallbackQuery.eq('is_hidden', false);
             }
             const fallbackRes = await fallbackQuery.order('created_at', { ascending: false }).limit(200);
             dbOrders = fallbackRes.data;
          }
         
         if (dbOrders) {
            // Carregar PINs protegidos exclusivamente via order_pins com RLS
            const orderPinsMap: Record<string, { deliveryPin?: string; pickupPin?: string }> = {};
            if (dbOrders.length > 0) {
               try {
                 const orderIds = dbOrders.map((o: any) => o.id);
                 // PINs filtrados por papel no servidor: comprador recebe só o PIN de entrega,
                 // loja só o de retirada, motorista nenhum (R13 / auditoria 15, P3)
                 const { data: pinsData } = await supabase
                   .rpc('get_my_order_pins_bulk', { p_order_ids: orderIds });

                 if (pinsData) {
                   pinsData.forEach((p: any) => {
                     orderPinsMap[p.order_id] = {
                       deliveryPin: p.delivery_pin || undefined,
                       pickupPin: p.pickup_pin || undefined
                     };
                   });
                 }
               } catch (_pErr) {
                 console.warn("Aviso ao carregar PINs protegidos:", _pErr);
               }
            }

            const missingUserIds = new Set<string>();
            const storefrontIds = new Set<string>();
            dbOrders.forEach((o: any) => {
               if (o.buyer_id && !state.users[o.buyer_id]?.name) missingUserIds.add(o.buyer_id);
               if (o.driver_id && !state.users[o.driver_id]?.name) missingUserIds.add(o.driver_id);
               if (o.seller_storefront_id) storefrontIds.add(o.seller_storefront_id);
            });

            const storefrontsMap: Record<string, any> = {};
            if (storefrontIds.size > 0) {
               const { data: sfData } = await supabase
                 .from('storefronts')
                 .select('id, store_name, partner_id, frete_subsidy_pct')
                 .in('id', Array.from(storefrontIds));
               if (sfData && sfData.length > 0) {
                  sfData.forEach((sf: any) => {
                     storefrontsMap[sf.id] = sf;
                     if (sf.partner_id && !state.users[sf.partner_id]?.name) {
                        missingUserIds.add(sf.partner_id);
                     }
                  });
               }
            }

            const fetchedUsersMap: Record<string, any> = {};
            if (missingUserIds.size > 0) {
               const { data: uData } = await supabase
                 .from('users')
                 .select('id, name, phone, telefone, endereco, address, bairro, cidade, role, latitude, longitude, vehicle_type')
                 .in('id', Array.from(missingUserIds));
               if (uData && uData.length > 0) {
                  uData.forEach((u: any) => { 
                    const prevU = state.users[u.id] || {};
                    const parsedLat = Number(u.latitude);
                    const parsedLng = Number(u.longitude);
                    const veiculo = u.vehicle_type === 'MOTO' ? 'Moto'
                      : u.vehicle_type === 'TRUCK' ? 'Caminhão'
                      : u.vehicle_type === 'DUMP_TRUCK' ? 'Caçamba'
                      : prevU.veiculo;
                    fetchedUsersMap[u.id] = {
                      ...prevU,
                      ...u,
                      lat: Number.isFinite(parsedLat) && parsedLat !== 0 ? parsedLat : (prevU.lat || 0),
                      lng: Number.isFinite(parsedLng) && parsedLng !== 0 ? parsedLng : (prevU.lng || 0),
                      veiculo,
                      freteSubsidyPct: u.frete_subsidy_pct ?? u.freteSubsidyPct ?? prevU.freteSubsidyPct ?? 0
                    }; 
                  });
                  set(prev => ({ users: { ...prev.users, ...fetchedUsersMap } }));
               }
            }
            const allUsers = { ...state.users, ...fetchedUsersMap };

            // Injeta dados de subsidio dos storefronts nos parceiros
            Object.values(storefrontsMap).forEach((sf: any) => {
              if (sf.partner_id && allUsers[sf.partner_id]) {
                if (sf.frete_subsidy_pct !== null && sf.frete_subsidy_pct !== undefined) {
                  allUsers[sf.partner_id].freteSubsidyPct = Number(sf.frete_subsidy_pct);
                }
                allUsers[sf.partner_id].storefrontId = sf.id;
              }
            });

             let mappedOrders = dbOrders.map((dbOrder: any) => {
                 let appStatus: Order['status'] = 'aguardando_pagamento';
                 if (dbOrder.status === 'PENDING' || dbOrder.status === 'CREATED') appStatus = 'aguardando_pagamento';
                 if (dbOrder.status === 'PAID') appStatus = dbOrder.order_type === 'COLETA' ? 'pronto' : 'pendente';
                 if (dbOrder.status === 'PREPARING') appStatus = 'preparo';
                 if (dbOrder.status === 'READY' || dbOrder.status === 'SEARCHING_OPERATOR') appStatus = 'pronto';
                 if (dbOrder.status === 'IN_TRANSIT' || dbOrder.status === 'DELIVERING') appStatus = 'em_rota';
                 if (dbOrder.status === 'DELIVERED') appStatus = 'aguardando_cliente';
                 if (dbOrder.status === 'RECEIVED') appStatus = 'entregue';
                 if (dbOrder.status === 'COMPLETED') appStatus = 'arquivado';
                 if (dbOrder.status === 'CANCELLED' || dbOrder.status === 'CANCELED' || dbOrder.status === 'REFUND_REQUESTED' || dbOrder.status === 'REFUNDED') appStatus = 'cancelado';

                const sfObj = storefrontsMap[dbOrder.seller_storefront_id] || dbOrder.storefront;
                const sfPartnerId = sfObj?.partner_id || dbOrder.storefront?.partner_id;

                const storeName = sfObj?.store_name || dbOrder.storefront?.store_name || 'Loja';
                const localOrder = state.orders.find(o => o.id === dbOrder.id);
                
                // Preserva o status local se a loja ou usuario ja aceitou/avancou o pedido (evita regressao de status no auto-refresh)
                const statusPriority: Record<string, number> = {
                  'aguardando_pagamento': 1,
                  'pendente': 2,
                  'preparo': 3,
                  'pronto': 4,
                  'em_rota': 5,
                  'aguardando_cliente': 6,
                  'entregue': 7,
                  'arquivado': 8,
                  'cancelado': 9
                };

                let finalStatus = appStatus;
                // "cancelado" só vale quando vem do servidor: um "cancelado" local antigo (de um estorno que
                // falhou, salvo no navegador) não pode esconder um pedido que no banco continua pago.
                if (localOrder?.status && localOrder.status !== 'cancelado' && (statusPriority[localOrder.status] || 0) > (statusPriority[appStatus] || 0)) {
                  finalStatus = localOrder.status;
                }

                const sfUser = (sfPartnerId ? allUsers[sfPartnerId] : null) ||
                               allUsers[dbOrder.seller_storefront_id] ||
                               (currentUser?.id === sfPartnerId ? currentUser : null) ||
                               Object.values(allUsers).find((u: any) => u.storefrontId === dbOrder.seller_storefront_id || (u.storefronts && u.storefronts.some((s: any) => s.id === dbOrder.seller_storefront_id)));
                const resolvedPartnerId = sfPartnerId || sfUser?.id || dbOrder.seller_storefront_id;
                const resolvedStoreName = sfObj?.store_name || dbOrder.storefront?.store_name || sfUser?.name || localOrder?.lojaNome || 'Ponto do açaí';
                const resolvedStoreAddress = sfUser?.endereco || sfUser?.address || localOrder?.lojaEndereco;

                const orderCity = sfUser?.cidade || dbOrder.storefront?.partner?.cidade || dbOrder.buyer?.cidade || 'Belém';
                const orderCityRates = getRatesForCity(orderCity, state.rates, state.cities);

                const deliveryTotal = calculateOrderFreight(
                  dbOrder.order_type,
                  dbOrder.delivery_distance_km || 0,
                  orderCityRates
                );

                const partnerSubsidyPct = Number(
                  sfObj?.frete_subsidy_pct ?? 
                  dbOrder.storefront?.frete_subsidy_pct ?? 
                  sfUser?.freteSubsidyPct ?? 
                  (currentUser?.id === resolvedPartnerId ? currentUser.freteSubsidyPct : 0) ??
                  (allUsers[resolvedPartnerId]?.freteSubsidyPct ?? 0)
                );

                let calculatedEntregaLoja = 0;
                let calculatedEntregaCliente = deliveryTotal;
                let calculatedEntregaForn = 0;

                if (dbOrder.order_type === 'B2C') {
                  if (partnerSubsidyPct > 0) {
                    calculatedEntregaLoja = Number((deliveryTotal * (partnerSubsidyPct / 100)).toFixed(2));
                    calculatedEntregaCliente = Number((deliveryTotal - calculatedEntregaLoja).toFixed(2));
                  }
                } else if (dbOrder.order_type === 'B2B') {
                  if (partnerSubsidyPct > 0) {
                    calculatedEntregaForn = Number((deliveryTotal * (partnerSubsidyPct / 100)).toFixed(2));
                    calculatedEntregaLoja = Number((deliveryTotal - calculatedEntregaForn).toFixed(2));
                  } else {
                    calculatedEntregaLoja = deliveryTotal;
                  }
                }

                const platformDelivery = Number((deliveryTotal * ((dbOrder.applied_delivery_platform_fee_percent || (dbOrder.order_type === 'B2B' ? orderCityRates.b2b_mot_plat : orderCityRates.b2c_mot_plat) || 15) / 100)).toFixed(2));
                const driverAmount = Number((deliveryTotal - platformDelivery).toFixed(2));

                const itemsTotal = Number(dbOrder.products_subtotal || 0);
                const platformSales = Number((itemsTotal * ((dbOrder.applied_platform_fee_percent || (dbOrder.order_type === 'B2B' ? orderCityRates.b2b_plat : orderCityRates.b2c_plat) || 15) / 100)).toFixed(2));
                const sellerAmount = Number((itemsTotal - platformSales).toFixed(2));

                let finalEntregaTotal = deliveryTotal;
                let finalEntregaMotorista = driverAmount;
                let finalPlatVenda = platformSales;
                let finalPlatEntrega = platformDelivery;
                let finalRepasse = dbOrder.order_type === 'B2C' 
                  ? Number((sellerAmount - calculatedEntregaLoja).toFixed(2)) 
                  : (dbOrder.order_type === 'B2B' 
                      ? Number((sellerAmount - calculatedEntregaForn).toFixed(2)) 
                      : 0);

                if (dbOrder.order_type === 'COLETA') {
                    finalEntregaTotal = itemsTotal;
                    finalPlatVenda = 0;
                    finalPlatEntrega = Number((itemsTotal * ((dbOrder.applied_delivery_platform_fee_percent || orderCityRates.col_mot_plat || 15) / 100)).toFixed(2));
                    finalEntregaMotorista = Number((finalEntregaTotal - finalPlatEntrega).toFixed(2));
                    finalRepasse = 0;
                    calculatedEntregaCliente = itemsTotal;
                }

                let platformTotal = Number((finalPlatVenda + finalPlatEntrega).toFixed(2));

                // Valores gravados pelo servidor no pagamento (snapshot) têm prioridade sobre o cálculo local
                const snap = (v: any) => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v);
                const ps: any = (dbOrder.pricing_snapshot && typeof dbOrder.pricing_snapshot === 'object') ? dbOrder.pricing_snapshot : null;
                const snapSeller = snap(dbOrder.seller_payout_amount);
                const snapDriver = snap(dbOrder.driver_payout_amount);
                const snapPlatform = snap(dbOrder.platform_fee_amount);
                const snapDelivery = snap(dbOrder.delivery_fee_amount);
                const snapDeliveryTotal = snap(ps?.deliveryTotal) ?? snapDelivery;
                const snapClientDelivery = snap(ps?.clientDeliveryFee);
                const snapStoreDelivery = snap(ps?.storeDeliveryFee);
                const snapBuyerTotal = snap(ps?.buyerTotal);
                const snapPlatVenda = snap(ps?.platformSalesFee);
                const snapPlatEntrega = snap(ps?.platformDeliveryFee);

                if (snapDriver !== null) finalEntregaMotorista = snapDriver;
                if (snapSeller !== null && dbOrder.order_type !== 'COLETA') finalRepasse = snapSeller;
                if (snapPlatform !== null) platformTotal = snapPlatform;
                if (snapPlatVenda !== null) finalPlatVenda = snapPlatVenda;
                if (snapPlatEntrega !== null) finalPlatEntrega = snapPlatEntrega;

                if (dbOrder.order_type !== 'COLETA') {
                  if (snapDeliveryTotal !== null) {
                    finalEntregaTotal = snapDeliveryTotal;
                  }
                  if (dbOrder.order_type === 'B2C') {
                    if (snapClientDelivery !== null) {
                      calculatedEntregaCliente = snapClientDelivery;
                      calculatedEntregaLoja = snapStoreDelivery !== null
                        ? snapStoreDelivery
                        : Math.max(0, Number((finalEntregaTotal - calculatedEntregaCliente).toFixed(2)));
                    } else if (snapDeliveryTotal !== null) {
                      calculatedEntregaLoja = partnerSubsidyPct > 0
                        ? Number((finalEntregaTotal * (partnerSubsidyPct / 100)).toFixed(2))
                        : 0;
                      calculatedEntregaCliente = Number((finalEntregaTotal - calculatedEntregaLoja).toFixed(2));
                    }
                  } else if (dbOrder.order_type === 'B2B') {
                    if (snapClientDelivery !== null) {
                      calculatedEntregaLoja = snapClientDelivery;
                      calculatedEntregaForn = snapStoreDelivery !== null
                        ? snapStoreDelivery
                        : Math.max(0, Number((finalEntregaTotal - calculatedEntregaLoja).toFixed(2)));
                    } else if (snapDeliveryTotal !== null) {
                      calculatedEntregaForn = partnerSubsidyPct > 0
                        ? Number((finalEntregaTotal * (partnerSubsidyPct / 100)).toFixed(2))
                        : 0;
                      calculatedEntregaLoja = Number((finalEntregaTotal - calculatedEntregaForn).toFixed(2));
                    }
                  }
                } else if (snapBuyerTotal !== null && snapBuyerTotal > 0) {
                  finalEntregaTotal = snapBuyerTotal;
                  calculatedEntregaCliente = snapBuyerTotal;
                }

                const orderTotalValue = (snapBuyerTotal !== null && snapBuyerTotal > 0)
                  ? snapBuyerTotal
                  : (dbOrder.order_type === 'COLETA'
                      ? itemsTotal
                      : (dbOrder.order_type === 'B2C'
                          ? Number((itemsTotal + calculatedEntregaCliente).toFixed(2))
                          : Number((itemsTotal + calculatedEntregaLoja).toFixed(2))));

                // R87: prioridade para order_items; fallback seguro para pricing_snapshot.items (evita perder itens/quantidades)
                const snapshotRawItems: any[] = Array.isArray(ps?.items) ? ps.items : [];
                const dbItems = dbOrder.order_items && dbOrder.order_items.length > 0
                  ? dbOrder.order_items.map((it: any, idx: number) => {
                      const snapMatch = snapshotRawItems[idx];
                      return {
                        id: it.id || String(idx + 1),
                        name: it.product_name || 'Produto',
                        quantity: Number(it.quantity || 1),
                        price: Number((it.unit_price_cents || 0) / 100),
                        ...(Array.isArray(snapMatch?.selectedComplements) && snapMatch.selectedComplements.length > 0
                          ? { selectedComplements: snapMatch.selectedComplements }
                          : {}),
                        ...(snapMatch?.notes ? { notes: snapMatch.notes } : {}),
                      };
                    })
                  : (snapshotRawItems.length > 0
                      ? snapshotRawItems.map((it: any, idx: number) => ({
                          id: it.product_id || it.id || String(idx + 1),
                          name: it.product_name || it.name || 'Produto',
                          quantity: Number(it.quantity || 1),
                          price: it.unit_price !== undefined
                            ? Number(it.unit_price || 0)
                            : Number((it.unit_price_cents || 0) / 100),
                          ...(Array.isArray(it.selectedComplements) && it.selectedComplements.length > 0
                            ? { selectedComplements: it.selectedComplements }
                            : {}),
                          ...(it.notes ? { notes: it.notes } : {}),
                        }))
                      : localOrder?.items);

                const resolvedQuantity = (dbItems && dbItems.length > 0)
                  ? dbItems.reduce((acc: number, i: any) => acc + Math.max(1, Number(i.quantity || 1)), 0)
                  : localOrder?.quantity;

                const resolvedItemsTitle = (dbItems && dbItems.length > 0)
                  ? dbItems.map((i: any) => `${i.quantity}x ${i.name}`).join(', ')
                  : (localOrder?.title || `Pedido de ${resolvedStoreName}`);
                    
                    return {
                       ...(localOrder || {}),
                       id: dbOrder.id,
                       orderNumber: dbOrder.order_number != null ? Number(dbOrder.order_number) : (localOrder?.orderNumber ?? null),
                       type: dbOrder.order_type as 'B2C'|'B2B'|'COLETA',
                       title: resolvedItemsTitle,
                       quantity: resolvedQuantity,
                       items: dbItems || localOrder?.items,
                       status: finalStatus as any,
                       createdAt: dbOrder.created_at,
                       paidAt: dbOrder.paid_at || localOrder?.paidAt || null,
                       pickedUpAt: dbOrder.picked_up_at || localOrder?.pickedUpAt,
                       deliveredAt: dbOrder.delivered_at || localOrder?.deliveredAt,
                       acceptedAt: dbOrder.accepted_at || localOrder?.acceptedAt,
                       readyAt: dbOrder.ready_at || localOrder?.readyAt,
                       receivedAt: dbOrder.received_at || localOrder?.receivedAt,
                       deliveryPin: orderPinsMap[dbOrder.id]?.deliveryPin || localOrder?.deliveryPin || undefined,
                       pickupPin: orderPinsMap[dbOrder.id]?.pickupPin || localOrder?.pickupPin || undefined,
                       deliveryAddress: dbOrder.delivery_address || localOrder?.deliveryAddress || dbOrder.buyer?.endereco || dbOrder.buyer?.address || allUsers[dbOrder.buyer_id]?.endereco,
                       deliveryLat: dbOrder.delivery_lat || localOrder?.deliveryLat,
                       deliveryLng: dbOrder.delivery_lng || localOrder?.deliveryLng,
                       deliveryReference: dbOrder.delivery_reference || localOrder?.deliveryReference,
                       delivery_bairro: dbOrder.delivery_bairro || allUsers[dbOrder.buyer_id]?.bairro || localOrder?.delivery_bairro,
                       origem_bairro: sfUser?.bairro || allUsers[resolvedPartnerId]?.bairro || localOrder?.origem_bairro,
                       originLat: isValidCoord(sfUser?.lat, sfUser?.lng) ? Number(sfUser.lat) : (isValidCoord(allUsers[resolvedPartnerId]?.lat, allUsers[resolvedPartnerId]?.lng) ? Number(allUsers[resolvedPartnerId].lat) : localOrder?.originLat),
                       originLng: isValidCoord(sfUser?.lat, sfUser?.lng) ? Number(sfUser.lng) : (isValidCoord(allUsers[resolvedPartnerId]?.lat, allUsers[resolvedPartnerId]?.lng) ? Number(allUsers[resolvedPartnerId].lng) : localOrder?.originLng),
                       isRadarPreview: false,
                       payoutSellerDone: !!dbOrder.payout_seller_done || !!localOrder?.payoutSellerDone,
                       payoutDriverDone: !!dbOrder.payout_driver_done || !!localOrder?.payoutDriverDone,
                       clienteNome: dbOrder.buyer?.name || allUsers[dbOrder.buyer_id]?.name || localOrder?.clienteNome,
                       clienteTelefone: dbOrder.buyer?.phone || dbOrder.buyer?.telefone || allUsers[dbOrder.buyer_id]?.telefone || localOrder?.clienteTelefone,
                       lojaNome: resolvedStoreName,
                       lojaEndereco: resolvedStoreAddress,
                       lojaTelefone: sfUser?.phone || sfUser?.telefone || localOrder?.lojaTelefone,
                       motoristaNome: dbOrder.driver?.name || allUsers[dbOrder.driver_id]?.name,
                       criadoPor: localOrder?.criadoPor || dbOrder.buyer_id,
                       origemId: (dbOrder.order_type === 'COLETA' ? (dbOrder.buyer_id || sfPartnerId) : resolvedPartnerId) || localOrder?.origemId,
                       destinoId: localOrder?.destinoId || (dbOrder.order_type === 'COLETA' ? 'ecoponto' : dbOrder.buyer_id),
                       cidadeOrigem: dbOrder.storefront?.partner?.cidade || dbOrder.buyer?.cidade || sfUser?.cidade || 'Belém',
                       clienteId: localOrder?.clienteId || (dbOrder.order_type === 'B2C' ? dbOrder.buyer_id : undefined),
                       lojaId: (dbOrder.order_type === 'COLETA' ? (dbOrder.buyer_id || sfPartnerId) : (dbOrder.order_type === 'B2B' ? dbOrder.buyer_id : resolvedPartnerId)) || localOrder?.lojaId,
                       fornecedorId: localOrder?.fornecedorId || (dbOrder.order_type === 'B2B' ? resolvedPartnerId : undefined),
                       seller_storefront_id: dbOrder.seller_storefront_id,
                       sellerStorefrontId: dbOrder.seller_storefront_id,
                       distancia: dbOrder.delivery_distance_km,
                       valor: dbOrder.products_subtotal,
                       totalValue: (localOrder?.totalValue && Math.abs(Number(localOrder.totalValue) - orderTotalValue) < 0.05) ? Number(localOrder.totalValue) : orderTotalValue,
                       motoristaId: dbOrder.driver_id,
                        asaas_payment_id: dbOrder.asaas_payment_id || localOrder?.asaas_payment_id || localOrder?.paymentId || localOrder?.asaasPaymentId,
                        asaasPaymentId: dbOrder.asaas_payment_id || localOrder?.asaasPaymentId || localOrder?.paymentId,
                        paymentId: dbOrder.asaas_payment_id || localOrder?.paymentId || localOrder?.asaasPaymentId,
                        asaasChargeStatus: dbOrder.asaas_charge_status || localOrder?.asaasChargeStatus,
                        asaasRefundStatus: dbOrder.asaas_refund_status || null,
                        refundValue: dbOrder.refund_value ?? null,
                        refundedAt: dbOrder.refunded_at || null,
                        refundReceiptUrl: dbOrder.refund_receipt_url || null,
                        refundE2eId: dbOrder.refund_e2e_id || null,
                        cancellationReason: dbOrder.cancellation_reason || null,
                        cancelledAt: dbOrder.cancelled_at || null,
                        driverRating: dbOrder.pricing_snapshot?.driverRating?.rating !== undefined ? Number(dbOrder.pricing_snapshot.driverRating.rating) : localOrder?.driverRating,
                        driverRatingComment: dbOrder.pricing_snapshot?.driverRating?.comment || localOrder?.driverRatingComment,
                        driverRatedAt: dbOrder.pricing_snapshot?.driverRating?.ratedAt || localOrder?.driverRatedAt,
                        dispatch_mode: (dbOrder.dispatch_mode as any) || (dbOrder.dispatch_mode_snapshot as any) || localOrder?.dispatch_mode || 'ALL',
                        dispatch_mode_snapshot: (dbOrder.dispatch_mode_snapshot as any) || localOrder?.dispatch_mode_snapshot || null,
                        radar_open_at: dbOrder.radar_open_at ?? localOrder?.radar_open_at ?? null,
                        dispatch_called_at: dbOrder.dispatch_called_at ?? localOrder?.dispatch_called_at ?? null,
                        stuck_alert_sent_at: dbOrder.stuck_alert_sent_at ?? localOrder?.stuck_alert_sent_at ?? null,
                        self_delivery: Boolean(dbOrder.self_delivery ?? localOrder?.self_delivery ?? false),
                        assigned_via_referral: Boolean(dbOrder.assigned_via_referral ?? localOrder?.assigned_via_referral ?? false),
                        delivery_platform_fee_pct_applied: dbOrder.delivery_platform_fee_pct_applied !== undefined && dbOrder.delivery_platform_fee_pct_applied !== null
                          ? Number(dbOrder.delivery_platform_fee_pct_applied)
                          : (localOrder?.delivery_platform_fee_pct_applied ?? null),
                       confirmacao: localOrder?.confirmacao || { entregador: !!dbOrder.driver_id, recebedor: appStatus === 'entregue' },
                       pricingSnapshot: dbOrder.pricing_snapshot || localOrder?.pricingSnapshot || null,
                       asaasFeeAmount: snap(dbOrder.asaas_fee_amount) ?? localOrder?.asaasFeeAmount ?? null,
                       taxas: {
                          entregaTotal: finalEntregaTotal,
                          entregaMotorista: finalEntregaMotorista,
                          entregaCliente: calculatedEntregaCliente,
                          entregaLoja: calculatedEntregaLoja,
                          entregaFornecedor: calculatedEntregaForn,
                          plataformaVenda: finalPlatVenda,
                          plataformaEntrega: finalPlatEntrega,
                          plataformaTotal: platformTotal,
                          repasse: finalRepasse
                       }
                    };
             });

             if (isDriverRole) {
               try {
                 const { data: radarData, error: radarErr } = await supabase.rpc('get_driver_radar');
                 let finalRadarList = Array.isArray(radarData) ? radarData : [];

                 if (radarErr) {
                   const { data: directRadar } = await supabase
                     .from('orders')
                     .select('id, order_type, status, delivery_distance_km, driver_payout_amount, delivery_bairro, delivery_lat, delivery_lng, seller_storefront_id, buyer_id, created_at')
                     .is('driver_id', null)
                     .in('status', ['READY', 'SEARCHING_OPERATOR', 'ready'])
                     .eq('is_hidden', false)
                     .order('created_at', { ascending: false })
                     .limit(50);
                   if (Array.isArray(directRadar) && directRadar.length > 0) {
                     finalRadarList = directRadar;
                   }
                 }

                 if (Array.isArray(finalRadarList) && finalRadarList.length > 0) {
                   const radarOrders: any[] = finalRadarList.map((item: any) => {
                     const isReady = item.status === 'READY' || item.status === 'SEARCHING_OPERATOR' || item.status === 'ready';
                     const orderType = item.order_type || 'B2C';

                     // Resolve o estabelecimento de origem: primeiro pelas colunas da RPC (R73),
                     // e com fallback imediato no dicionário `allUsers` por storefront/nome+bairro.
                     const matchedOriginUser =
                       (item.origin_id && allUsers[item.origin_id]) ||
                       findOriginUserForOrder(
                         {
                           type: orderType,
                           origemId: item.origin_id || (orderType === 'COLETA' ? item.buyer_id : undefined),
                           lojaId: item.origin_id,
                           seller_storefront_id: item.seller_storefront_id,
                           lojaNome: item.origin_name,
                           origem_bairro: item.origin_bairro,
                         },
                         allUsers
                       );

                     const resolvedOriginId = item.origin_id || matchedOriginUser?.id || (orderType === 'COLETA' ? item.buyer_id : undefined);
                     const rawOriginLat = Number(item.origin_lat || matchedOriginUser?.lat || 0);
                     const rawOriginLng = Number(item.origin_lng || matchedOriginUser?.lng || 0);
                     const hasOriginCoords = isValidCoord(rawOriginLat, rawOriginLng);

                     const rawDestLat = Number(item.approx_lat ?? item.delivery_lat ?? 0);
                     const rawDestLng = Number(item.approx_lng ?? item.delivery_lng ?? 0);
                     const hasDestCoords = isValidCoord(rawDestLat, rawDestLng);

                     return {
                       id: item.id,
                       title: orderType === 'COLETA' ? 'Coleta de Caçamba' : (orderType === 'B2B' ? 'Carga B2B' : 'Corrida B2C'),
                       type: orderType,
                       status: isReady ? 'pronto' : 'pendente',
                       motoristaId: null,
                       origemId: resolvedOriginId,
                       lojaId: orderType === 'B2B' ? undefined : resolvedOriginId,
                       fornecedorId: orderType === 'B2B' ? resolvedOriginId : undefined,
                       seller_storefront_id: item.seller_storefront_id,
                       distancia: Number(item.delivery_distance_km || 0),
                       valor: Number(item.driver_payout_amount || 0),
                       totalValue: Number(item.driver_payout_amount || 0),
                       driver_amount: Number(item.driver_payout_amount || 0),
                       driver_payout_amount: Number(item.driver_payout_amount || 0),
                       lojaNome: item.origin_name || matchedOriginUser?.name || 'Estabelecimento Parceiro',
                       lojaEndereco: item.origin_address || matchedOriginUser?.endereco || item.origin_bairro || 'Retirada',
                       origem_bairro: item.origin_bairro || matchedOriginUser?.bairro || 'Centro',
                       cidadeOrigem: item.origin_cidade || matchedOriginUser?.cidade || currentUser?.cidade || 'Belém',
                       originLat: hasOriginCoords ? rawOriginLat : undefined,
                       originLng: hasOriginCoords ? rawOriginLng : undefined,
                       delivery_bairro: item.delivery_bairro || 'Destino',
                       deliveryAddress: item.delivery_bairro || 'Bairro de destino',
                       deliveryReference: undefined,
                       deliveryLat: hasDestCoords ? rawDestLat : undefined,
                       deliveryLng: hasDestCoords ? rawDestLng : undefined,
                       isRadarPreview: true,
                       clienteNome: 'Cliente AçaíFood',
                       clienteTelefone: undefined,
                       produtos: [],
                       criadoEm: item.created_at || new Date().toISOString(),
                       confirmacao: { entregador: false, recebedor: false },
                       taxas: {
                         entregaTotal: Number(item.driver_payout_amount || 0),
                         entregaMotorista: Number(item.driver_payout_amount || 0),
                         entregaCliente: 0,
                         entregaLoja: 0,
                         entregaFornecedor: 0,
                         plataformaVenda: 0,
                         plataformaEntrega: 0,
                         plataformaTotal: 0,
                         repasse: Number(item.driver_payout_amount || 0)
                       }
                     };
                   });
                   mappedOrders = [...mappedOrders, ...radarOrders];
                 }
               } catch (rErr) {
                 console.warn("Aviso ao carregar radar do motorista:", rErr);
               }
             }

             set({ orders: mappedOrders });
         }
      },

      setupRealtime: (userId) => {
          get().startRealtime();
      },

      clearData: async (password?: string) => {
         try {
            const headers = await getAuthHeaders();
            const res = await fetch('/api/admin/clear-data', {
               method: 'POST',
               headers,
               // R44: senha conferida no servidor (ADMIN_CLEAR_DATA_PASSWORD)
               body: JSON.stringify({ password: password || '' })
            });
            const data = await res.json();

            if (!res.ok || data.error) {
               throw new Error(data.error || 'Falha ao executar limpeza no servidor');
            }
         } catch(e: any) {
            console.error("Exception clearing orders:", e);
            throw e;
         }

         set(() => ({ 
           orders: [], 
           orderCounter: 1, 
           cart: { storeId: null, items: [] } 
         }));
      },

      setClearPassword: (pwd: string) => set({ clearPassword: pwd }),

      // R59: removido updateUserPixKey (sem uso; gravava pix_key/cpf_cnpj pelo navegador, o que o banco bloqueia — R12)
      updateUserName: async (userId: string, name: string) => {
         const cleanName = name.trim();
         if (!cleanName) return;
         try {
            // 1. Atualizar tabela users
            const { error: userErr } = await supabase.from('users').update({ name: cleanName }).eq('id', userId);
            if (userErr) console.warn("Erro ao atualizar nome na tabela users:", userErr);

            // 2. Atualizar tabela storefronts
            const { error: sfErr } = await supabase.from('storefronts').update({ store_name: cleanName }).eq('partner_id', userId);
            if (sfErr) console.warn("Aviso ao atualizar store_name em storefronts:", sfErr);

            set((state) => {
               const currentUser = state.currentUser;
               const isCurrent = currentUser?.id === userId;
               const user = state.users[userId];
               const updatedCurrentUser = isCurrent && currentUser ? { 
                  ...currentUser, 
                  name: cleanName,
                  storefronts: (currentUser as any).storefronts?.map((sf: any) => ({ ...sf, store_name: cleanName })) || (currentUser as any).storefronts
               } : currentUser;

               const updatedUser = user ? {
                  ...user,
                  name: cleanName,
                  storefronts: (user as any).storefronts?.map((sf: any) => ({ ...sf, store_name: cleanName })) || (user as any).storefronts
               } : undefined;

               return {
                  currentUser: updatedCurrentUser,
                  users: updatedUser ? { ...state.users, [userId]: updatedUser } : state.users
               };
            });
         } catch (e: any) {
            console.error("Erro ao atualizar nome do estabelecimento:", e);
            throw e;
         }
      },

      markPayoutDone: async (orderIds: string[], role: 'seller' | 'driver', partnerId?: string) => {
         if (!orderIds || orderIds.length === 0) return;
         set((state) => ({
            orders: state.orders.map((o) => {
               if (orderIds.includes(o.id)) {
                  return {
                     ...o,
                     payoutSellerDone: role === 'seller' ? true : o.payoutSellerDone,
                     payoutDriverDone: role === 'driver' ? true : o.payoutDriverDone
                  };
               }
               return o;
            })
         }));

         try {
            const authHeaders = await getAuthHeaders();
            await fetch('/api/admin/payout/mark-done', {
              method: 'POST',
              headers: authHeaders,
              body: JSON.stringify({ orderIds, role, partnerId })
            });
         } catch (e) {
            console.warn("Aviso ao atualizar payout_done no servidor:", e);
         }
      },

      rateDriver: async (orderId: string, rating: number, comment?: string) => {
         const cleanRating = Math.max(0, Math.min(5, Math.round(rating)));
         const ratedAt = new Date().toISOString();

         set((state) => ({
            orders: state.orders.map((o) =>
               o.id === orderId
                  ? {
                      ...o,
                      driverRating: cleanRating,
                      driverRatingComment: (comment || '').trim(),
                      driverRatedAt: ratedAt
                    }
                  : o
            )
         }));

         try {
            const headers = await getAuthHeaders();
            await fetch('/api/orders/rate-driver', {
               method: 'POST',
               headers,
               body: JSON.stringify({ orderId, rating: cleanRating, comment: (comment || '').trim() })
            });
         } catch (e) {
            console.warn("Aviso ao salvar avaliação do motorista na API:", e);
         }
      },

      fetchCities: async () => {
         const { data, error } = await supabase.from('cities').select('*').order('name', { ascending: true });
         if (!error && data) {
            set({ cities: stripSecretsFromCities(data) });
         }
      },
      addCity: async (name) => {
         const { data, error } = await supabase.from('cities').insert({ name }).select().single();
         if (!error && data) {
            set((state) => ({ cities: [...state.cities, data] }));
         }
      },
      updateCityStatus: async (id, status) => {
         const { error } = await supabase.from('cities').update({ status }).eq('id', id);
         if (!error) {
            set((state) => ({
               cities: state.cities.map(c => c.id === id ? { ...c, status } : c)
            }));
         }
      },
      saveCityRates: async (cityId, rawCityRates) => {
         const cityRates = stripSecretKeys(rawCityRates);
         const prevCity = get().cities.find(c => c.id === cityId);
         const referralsEnabled = Boolean(cityRates.referrals_enabled ?? prevCity?.referrals_enabled ?? false);
         const ratingsEnabled = Boolean(cityRates.ratings_enabled ?? prevCity?.ratings_enabled ?? false);
         set((state) => ({
            cities: state.cities.map(c => c.id === cityId ? {
               ...c,
               referrals_enabled: referralsEnabled,
               ratings_enabled: ratingsEnabled,
               rates: stripSecretKeys({ ...c.rates, ...cityRates })
            } : c)
         }));
         try {
            const payload: Record<string, any> = {
               rates: cityRates,
               referrals_enabled: referralsEnabled,
               ratings_enabled: ratingsEnabled,
               b2c_referred_driver_commission_pct: cityRates.b2c_referred_driver_commission_pct ?? null,
               b2c_referred_exclusive_seconds: cityRates.b2c_referred_exclusive_seconds ?? 180,
               b2c_stuck_order_alert_seconds: cityRates.b2c_stuck_order_alert_seconds ?? 300,
               b2b_referred_driver_commission_pct: cityRates.b2b_referred_driver_commission_pct ?? null,
               b2b_referred_exclusive_seconds: cityRates.b2b_referred_exclusive_seconds ?? 180,
               b2b_stuck_order_alert_seconds: cityRates.b2b_stuck_order_alert_seconds ?? 300,
               col_referred_driver_commission_pct: cityRates.col_referred_driver_commission_pct ?? null,
               col_referred_exclusive_seconds: cityRates.col_referred_exclusive_seconds ?? 180,
               col_stuck_order_alert_seconds: cityRates.col_stuck_order_alert_seconds ?? 300,
            };
            const { error } = await supabase.from('cities').update(payload).eq('id', cityId);
            if (error) {
               await supabase.from('cities').update({ rates: cityRates }).eq('id', cityId);
            }
            const actorId = get().currentUser?.id || null;
            await supabase.from('admin_audit_log').insert({
               actor_id: actorId,
               action: 'ADMIN_CITY_SETTINGS_UPDATE',
               target_type: 'city',
               target_id: cityId,
               before_state: prevCity ? { name: prevCity.name, referrals_enabled: prevCity.referrals_enabled, ratings_enabled: prevCity.ratings_enabled, rates: prevCity.rates } : null,
               after_state: { name: prevCity?.name, ...payload }
            });
         } catch (e) {
            console.warn("Exceção ao atualizar taxas da cidade no banco:", e);
         }
      },
      deleteCity: async (id) => {
         const { error } = await supabase.from('cities').delete().eq('id', id);
         if (!error) {
            set((state) => ({
               cities: state.cities.filter(c => c.id !== id)
            }));
         }
      },

      startAutoRefresh: () => {
         if (autoRefreshInterval) clearInterval(autoRefreshInterval);

         // R35: ao voltar para a aba do app, recarrega na hora (pedidos e PINs que chegaram enquanto estava oculta)
         if (typeof document !== 'undefined' && !visibilityRefreshBound) {
             visibilityRefreshBound = true;
             document.addEventListener('visibilitychange', () => {
                 if (document.hidden) return;
                 const u = get().currentUser;
                 if (u) get().fetchOrders(u.id, true).catch(() => {});
             });
         }
         
         // Polling inteligente de fallback a cada 15 segundos (Realtime via WebSocket já atualiza instantaneamente)
         autoRefreshInterval = setInterval(async () => {
             if (typeof document !== 'undefined' && document.hidden) return;
             // Evita ciclos sobrepostos quando o banco/rede está lento
             if (autoRefreshInFlight) return;
             const currentUser = get().currentUser;
             if (currentUser) {
               autoRefreshInFlight = true;
               try {
                 try {
                     await get().fetchOrders(currentUser.id, true);
                     
                     // Só pedidos PENDENTES recentes (< 1h), no máximo 3 por rodada e 1 rodada por minuto.
                     // Pedidos antigos são resolvidos pelo webhook do Asaas / PixModal / botão manual.
                     const nowMs = Date.now();
                     const canCheckPix = nowMs - lastPendingPixCheckAt >= PENDING_PIX_CHECK_INTERVAL_MS;
                     const pendingOrders = !canCheckPix ? [] : (get().orders || [])
                       .filter(o => o.status === 'aguardando_pagamento')
                       .filter(o => {
                         const created = o.createdAt ? new Date(o.createdAt).getTime() : NaN;
                         return Number.isFinite(created) && nowMs - created <= PENDING_PIX_MAX_AGE_MS;
                       })
                       .slice(0, PENDING_PIX_MAX_PER_CYCLE);
                     if (pendingOrders.length > 0) {
                         lastPendingPixCheckAt = nowMs;
                         const authHeaders = await getAuthHeaders();
                         for (const pOrder of pendingOrders) {
                             try {
                                 const res = await fetch(`/api/asaas/status?orderId=${encodeURIComponent(pOrder.id)}`, { headers: authHeaders });
                                 if (res.ok) {
                                     const data = await res.json();
                                     if (data.isPaid) {
                                         get().acaoPedido(pOrder.id, 'confirmar_pagamento');
                                     }
                                 }
                             } catch(e) {
                                 console.warn("Erro no autoRefresh ao checar status de pagamento Pix:", e);
                             }
                         }
                     }
                 } catch(eOrders) {
                     console.warn("Erro ao buscar pedidos no auto-refresh:", eOrders);
                 }

                 // Disparo Automático por Horário Programado (payout_time) — apenas para sessão de admin
                 if (String(currentUser.role || '').toLowerCase() === 'admin') {
                   try {
                     const targetPayoutTime = get().rates?.payout_time || '22:00';
                     const now = new Date();
                     const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
                     if (currentHHMM === targetPayoutTime) {
                       const todayStr = now.toISOString().split('T')[0];
                       if (lastSweepDate !== todayStr) {
                         lastSweepDate = todayStr;
                         console.log(`⏰ Horário de varredura programada atingido (${targetPayoutTime})! Executando payout-sweep...`);
                         getAuthHeaders().then(headers => {
                           fetch('/api/asaas/sweep', { method: 'POST', headers })
                             .then(r => r.json())
                             .then(data => console.log("✅ Varredura automática executada:", data))
                             .catch(err => console.warn("Aviso auto-sweep por horário:", err));
                         }).catch(err => console.warn("Exceção de auth no auto-sweep:", err));
                       }
                     }
                   } catch(eSweep) {
                     console.warn("Erro na checagem de horário da varredura:", eSweep);
                   }
                 }
               } finally {
                 autoRefreshInFlight = false;
               }
             }
          }, 15000); // 15s de fallback seguro e econômico (Realtime atualiza instantâneo)
       },
      
      stopAutoRefresh: () => {
         if (autoRefreshInterval) {
             clearInterval(autoRefreshInterval);
             autoRefreshInterval = null;
         }
      }
    }),
    { 
      name: 'acaifood-storage-v4',
      // Exclui campos sensíveis do localStorage (senhas não devem ser persistidas)
      partialize: (state) => {
        const { users, currentUser, clearPassword: _clearPwd, ...rest } = state as any;
        // Strip all sensitive fields from persisted users
        const safeUsers = Object.fromEntries(
          Object.entries(users || {}).map(([k, u]: [string, any]) => {
            const base = { ...u, password: undefined, cpfCnpj: undefined, pixKey: undefined, asaasWalletId: undefined };
            // R41: fotos embutidas não duplicam no navegador (voltam do servidor)
            return [k, slimUserForPersist(base)];
          })
        ) as typeof users;
        const safeCurrentUser = currentUser ? { ...currentUser, password: undefined } : null;
        // Strip sensitive payment/security data from persisted orders (inclui pickupPin e deliveryPin)
        const safeOrders = (rest.orders || []).map((o: any) => ({
          ...o,
          deliveryPin: undefined,
          pickupPin: undefined,
          pixQrCode: undefined,
          pixCopiaECola: undefined,
          invoiceUrl: undefined,
        }));
        return {
          ...rest,
          _buildId: APP_BUILD_ID,
          clearPassword: undefined,
          rates: stripSecretKeys(rest.rates),
          cities: stripSecretsFromCities(rest.cities),
          orders: safeOrders,
          users: safeUsers,
          currentUser: safeCurrentUser,
        };
      },
      onRehydrateStorage: () => (state, error) => {
        if (!error && state) {
          // Garantir que arrays e objetos críticos nunca sejam undefined após reidratação
          if (!Array.isArray(state.orders)) (state as any).orders = [];
          if (!state.users || typeof state.users !== 'object') (state as any).users = {};
          if (!state.rates || typeof state.rates !== 'object') (state as any).rates = DB_DEFAULTS.rates;
          // R37: apaga do navegador qualquer chave antiga que tenha ficado salva no localStorage
          (state as any).rates = stripSecretKeys(state.rates);
          (state as any).cities = stripSecretsFromCities(state.cities);

          // R74: quando o app abre numa versão nova de deploy, descarta cache antigo de
          // orders/users mantendo o usuário 100% logado (sem precisar sair e entrar de novo).
          const savedBuild = (state as any)._buildId;
          const buildChanged = Boolean(savedBuild && savedBuild !== APP_BUILD_ID);
          if (buildChanged) {
            (state as any).orders = [];
            (state as any).users = state.currentUser?.id ? { [state.currentUser.id]: state.currentUser } : {};
            (state as any)._buildId = APP_BUILD_ID;
          }

          if (state.currentUser && state.currentUser.id) {
            setTimeout(async () => {
              try {
                // Valida se a sessão Supabase ainda existe (ex.: após R71 "Deslogar todas as contas" com o app fechado)
                const { data: { session } } = await supabase.auth.getSession();
                if (!session) {
                  useAppStore.getState().logout();
                  try { localStorage.removeItem('acaifood-storage-v4'); } catch (_e) {}
                  return;
                }
              } catch (_e) {}
              if (typeof state.setupRealtime === 'function') state.setupRealtime(state.currentUser!.id);
              if (buildChanged && typeof state.fetchAllUsers === 'function') state.fetchAllUsers(true);
              if (typeof state.fetchOrders === 'function') state.fetchOrders(state.currentUser!.id, buildChanged);
              if (typeof state.startAutoRefresh === 'function') state.startAutoRefresh();
              if (typeof state.fetchCities === 'function') state.fetchCities();
            }, 50);
          }
        }
      }
    }
  )
);

// ==========================================
// MODO DORMIR INTELIGENTE & DESPERTAR (SLEEP / WAKE-UP)
// Economiza 100% de banco e servidor quando o usuário estiver ocioso
// ==========================================
let idleTimer: any = null;
let isSleeping = false;
const IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutos de inatividade

function putAppToSleep() {
  if (isSleeping) return;
  isSleeping = true;
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  if (ordersDebounceTimer) { clearTimeout(ordersDebounceTimer); ordersDebounceTimer = null; }
  if (usersRefetchTimer) { clearTimeout(usersRefetchTimer); usersRefetchTimer = null; }
  if (usersTrailingTimer) { clearTimeout(usersTrailingTimer); usersTrailingTimer = null; }
  if (lojasTrailingTimer) { clearTimeout(lojasTrailingTimer); lojasTrailingTimer = null; }
  if (realtimeReconnectTimer) { clearTimeout(realtimeReconnectTimer); realtimeReconnectTimer = null; }
  const store = useAppStore.getState();
  if (typeof store.stopAutoRefresh === 'function') {
    store.stopAutoRefresh();
  }
  if (supabaseChannel) {
    try {
      supabase.removeChannel(supabaseChannel);
    } catch (_e) {}
    supabaseChannel = null;
  }
  realtimeChannelUserKey = '';
  setRealtimeStatus('off');
  if (usersTrackingChannel) {
    try {
      supabase.removeChannel(usersTrackingChannel);
    } catch (_e) {}
    usersTrackingChannel = null;
    usersTrackingKey = '';
  }
}

// R71: "Deslogar todas as contas" (botão do admin). O admin grava um horário em app_control;
// todo aparelho logado aberto ANTES desse horário sai da conta e recarrega a página, já com a versão nova do app.
// Confere a cada 60 s e ao voltar para o app. O horário do servidor evita erro de relógio do celular.
if (typeof window !== 'undefined') {
  const pageLoadedAt = Date.now();
  let serverOffsetMs: number | null = null;
  let forceLogoutRunning = false;
  const checkForceLogout = async () => {
    if (forceLogoutRunning || isSleeping) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const me = useAppStore.getState().currentUser;
    // Visitante anônimo ou quem está preenchendo /login ou /cadastro não é redirecionado
    if (!me) return;
    if (String(me.role || '').toLowerCase() === 'admin') return; // quem apertou o botão fica
    forceLogoutRunning = true;
    try {
      const { data, error } = await supabase.rpc('get_app_control');
      if (error || !data) return;
      const row: any = Array.isArray(data) ? data[0] : data;
      const serverNow = row?.server_now ? new Date(row.server_now).getTime() : NaN;
      if (serverOffsetMs === null && Number.isFinite(serverNow)) serverOffsetMs = serverNow - Date.now();
      const forceAt = row?.force_logout_at ? new Date(row.force_logout_at).getTime() : NaN;
      if (!Number.isFinite(forceAt)) return;
      const loadedAtServer = pageLoadedAt + (serverOffsetMs || 0);
      if (forceAt <= loadedAtServer) return;
      try { const { disablePush } = await import('@/lib/pushClient'); await disablePush(); } catch (_e) {}
      try { await supabase.auth.signOut({ scope: 'local' }); } catch (_e) {}
      try { useAppStore.getState().logout(); } catch (_e) {}
      try { localStorage.removeItem('acaifood-storage-v4'); } catch (_e) {}
      window.location.replace('/login?atualizado=1');
    } catch (_e) {
      // sem conexão: tenta de novo na próxima rodada
    } finally {
      forceLogoutRunning = false;
    }
  };
  setTimeout(checkForceLogout, 20000);
  setInterval(checkForceLogout, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForceLogout(); });
}

// R68d: ao entrar com outra conta (ou sair), refaz o tempo real com o login novo.
// Sem isso o canal continuava com o login antigo (ou sem login) e não recebia nada.
if (typeof window !== 'undefined') {
  let lastRealtimeUserId: string | null = useAppStore.getState().currentUser?.id || null;
  useAppStore.subscribe((state: any) => {
    const id = state.currentUser?.id || null;
    if (id === lastRealtimeUserId) return;
    lastRealtimeUserId = id;
    if (isLoggingOut || !realtimeStartedOnce || isSleeping) return;
    setTimeout(() => {
      if (isLoggingOut || isSleeping) return;
      try { useAppStore.getState().startRealtime({ lite: catalogLite }); } catch (_e) {}
    }, 0);
  });
}

function wakeUpApp() {
  if (sleepGraceTimer) { clearTimeout(sleepGraceTimer); sleepGraceTimer = null; }
  if (!isSleeping) return;
  isSleeping = false;
  if (!realtimeStartedOnce) return; // não abre Realtime em páginas públicas como /login ou /cadastro
  const store = useAppStore.getState();
  if (typeof store.startRealtime === 'function') {
    store.startRealtime({ lite: catalogLite });
  }
}

let lastIdleResetAt = 0;
function resetIdleTimer() {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (!isSleeping && now - lastIdleResetAt < 2000) return;
  lastIdleResetAt = now;
  if (isSleeping) {
    wakeUpApp();
  }
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    putAppToSleep();
  }, IDLE_TIMEOUT_MS);
}

if (typeof window !== 'undefined') {
  ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'].forEach(evt => {
    window.addEventListener(evt, resetIdleTimer, { passive: true });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // Aguarda 45 s antes de dormir: alternar de aba rapidamente não derruba o Realtime
      if (!sleepGraceTimer) {
        sleepGraceTimer = setTimeout(() => {
          sleepGraceTimer = null;
          if (document.hidden) putAppToSleep();
        }, 45000);
      }
    } else {
      wakeUpApp();
      resetIdleTimer();
    }
  });

  window.addEventListener('online', () => {
    if (realtimeStartedOnce && !isSleeping && String(supabaseChannel?.state || '') !== 'joined') {
      supabaseChannel = null;
      realtimeChannelUserKey = '';
      try { useAppStore.getState().startRealtime({ lite: catalogLite }); } catch (_e) {}
    }
  });

  // R74: quando o Admin ativa o modo STOP (manutenção geral), pausa Realtime e polling
  // para zerar consumo de banco; ao reabrir, retoma tudo sem deslogar o usuário.
  window.addEventListener('acaifood:app-stopped', () => {
    putAppToSleep();
  });
  window.addEventListener('acaifood:app-resumed', () => {
    wakeUpApp();
    resetIdleTimer();
  });

  resetIdleTimer();
}

