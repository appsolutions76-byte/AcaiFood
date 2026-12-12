import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getPlatformConfig } from '@/lib/platformConfig';

export interface CategoryQuota {
  freeQuota: number;
  activationFee: number;
  subsidizedCount: number;
  paidCount: number;
  pendingCount: number;
  freeSlotsRemaining: number;
}

export interface CityBreakdownItem {
  city: string;
  normalizedCity: string;
  isCustom: boolean;
  storesSubsidized: number;
  storesPaid: number;
  storesFreeQuota: number;
  storesActivationFee: number;
  storesFreeSlotsRemaining: number;
  couriersSubsidized: number;
  couriersPaid: number;
  couriersFreeQuota: number;
  couriersActivationFee: number;
  couriersFreeSlotsRemaining: number;
}

export interface FounderQuotaStatus {
  // Campos existentes mantidos para compatibilidade retroativa
  activationFee: number;
  freeQuota: number;
  activationEnabled: boolean;
  subsidizedCount: number;
  paidCount: number;
  pendingCount: number;
  freeSlotsRemaining: number;
  isUserAlreadyFounder: boolean;
  isFree: boolean;

  // Novos campos detalhados por papel (Lojas vs Motoboys) e Cidade
  targetRole?: 'store' | 'courier' | 'all';
  targetCity?: string;
  stores: CategoryQuota;
  couriers: CategoryQuota;
  cityBreakdown?: CityBreakdownItem[];
  cityConfigs?: Record<string, {
    storeFreeQuota?: number;
    storeActivationFee?: number;
    courierFreeQuota?: number;
    courierActivationFee?: number;
  }>;
}

export interface FounderQuotaQueryOptions {
  userId?: string;
  role?: string;
  city?: string;
}

export function isStoreRole(role?: string | null): boolean {
  if (!role) return false;
  const r = String(role).toLowerCase().trim();
  return (
    r === 'loja' ||
    r === 'partner' ||
    r === 'batedeira' ||
    r === 'fornecedor' ||
    r === 'supplier'
  );
}

export function isCourierRole(role?: string | null): boolean {
  if (!role) return false;
  const r = String(role).toLowerCase().trim();
  return (
    r === 'motorista' ||
    r === 'courier' ||
    r === 'motoboy' ||
    r === 'caminhao' ||
    r === 'driver'
  );
}

export function normalizeCity(cityName?: string | null): string {
  if (!cityName) return '';
  return String(cityName)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export async function getFounderQuotaStatus(
  userIdOrOptions?: string | FounderQuotaQueryOptions
): Promise<FounderQuotaStatus> {
  const supabase = getSupabaseAdmin();

  // Desestruturar opções mantendo compatibilidade se for passado apenas userId (string)
  let userId: string | undefined;
  let targetRoleStr: string | undefined;
  let targetCityStr: string | undefined;

  if (typeof userIdOrOptions === 'string') {
    userId = userIdOrOptions;
  } else if (userIdOrOptions && typeof userIdOrOptions === 'object') {
    userId = userIdOrOptions.userId;
    targetRoleStr = userIdOrOptions.role;
    targetCityStr = userIdOrOptions.city;
  }

  // Valores padrão globais
  let activationFee = 15.0;
  let freeQuota = 60;
  let activationEnabled = true;

  let storeFreeQuota = 30;
  let storeActivationFee = 15.0;
  let courierFreeQuota = 30;
  let courierActivationFee = 15.0;
  let cityConfigs: Record<string, any> = {};

  try {
    const { data: row } = await supabase
      .from('platform_settings')
      .select('activation_fee_enabled')
      .limit(1)
      .maybeSingle();

    if (row?.activation_fee_enabled !== undefined && row.activation_fee_enabled !== null) {
      activationEnabled = Boolean(row.activation_fee_enabled);
    }

    const cfg: any = await getPlatformConfig('activation');
    if (cfg?.activationFee !== undefined) activationFee = Number(cfg.activationFee);
    if (cfg?.freeQuota !== undefined) freeQuota = Number(cfg.freeQuota);

    // Novos parâmetros específicos de lojas e motoboys
    if (cfg?.storeFreeQuota !== undefined) storeFreeQuota = Number(cfg.storeFreeQuota);
    else storeFreeQuota = Math.round(freeQuota * 0.5);

    if (cfg?.storeActivationFee !== undefined) storeActivationFee = Number(cfg.storeActivationFee);
    else storeActivationFee = activationFee;

    if (cfg?.courierFreeQuota !== undefined) courierFreeQuota = Number(cfg.courierFreeQuota);
    else courierFreeQuota = Math.max(0, freeQuota - storeFreeQuota);

    if (cfg?.courierActivationFee !== undefined) courierActivationFee = Number(cfg.courierActivationFee);
    else courierActivationFee = activationFee;

    if (cfg?.cityConfigs && typeof cfg.cityConfigs === 'object') {
      const normalizedMap: Record<string, any> = {};
      for (const [rawKey, val] of Object.entries(cfg.cityConfigs)) {
        const nk = normalizeCity(rawKey);
        if (nk && val && typeof val === 'object') {
          normalizedMap[nk] = val;
        }
      }
      cityConfigs = normalizedMap;
    }
  } catch (_e) {}

  let subsidizedCount = 0;
  let paidCount = 0;
  let pendingCount = 0;
  let isUserAlreadyFounder = false;
  let isUserReserved = false;

  let storesSubsidizedCount = 0;
  let storesPaidCount = 0;
  let storesPendingCount = 0;

  let couriersSubsidizedCount = 0;
  let couriersPaidCount = 0;
  let couriersPendingCount = 0;

  const cityMap = new Map<string, {
    originalCity: string;
    storesSubsidized: number;
    storesPaid: number;
    couriersSubsidized: number;
    couriersPaid: number;
  }>();

  try {
    // R75: usa RPC agregada no PostgreSQL (evita full-table scan de public.users em rota pública).
    // Se a migration R75 ainda não foi aplicada no banco, cai automaticamente no fallback filtrado.
    let rpcHandled = false;
    try {
      const { data: summary, error: rpcErr } = await supabase.rpc('get_founder_quota_summary', {
        p_user_id: userId || null,
        p_target_city: targetCityStr || null,
      });

      if (!rpcErr && summary && typeof summary === 'object') {
        rpcHandled = true;
        const s: any = summary;
        const me = s.user || null;
        if (me) {
          if (!targetRoleStr && me.role) targetRoleStr = me.role;
          if (!targetCityStr && me.cidade) targetCityStr = me.cidade;
        }

        subsidizedCount = Number(s.totals?.subsidizedCount || 0);
        paidCount = Number(s.totals?.paidCount || 0);
        pendingCount = Number(s.totals?.pendingCount || 0);

        storesSubsidizedCount = Number(s.stores?.subsidizedCount || 0);
        storesPaidCount = Number(s.stores?.paidCount || 0);
        storesPendingCount = Number(s.stores?.pendingCount || 0);

        couriersSubsidizedCount = Number(s.couriers?.subsidizedCount || 0);
        couriersPaidCount = Number(s.couriers?.paidCount || 0);
        couriersPendingCount = Number(s.couriers?.pendingCount || 0);

        if (Array.isArray(s.cities)) {
          for (const c of s.cities) {
            const norm = String(c.normCity || 'sem-cidade');
            cityMap.set(norm, {
              originalCity: String(c.originalCity || 'Sem cidade definida'),
              storesSubsidized: Number(c.storesSubsidized || 0),
              storesPaid: Number(c.storesPaid || 0),
              couriersSubsidized: Number(c.couriersSubsidized || 0),
              couriersPaid: Number(c.couriersPaid || 0),
            });
          }
        }

        if (userId && me) {
          isUserAlreadyFounder = Boolean(me.founder_slot_granted_at);
          isUserReserved = Boolean(me.founder_slot_reserved_at);
          if (!isUserAlreadyFounder && String(me.asaas_account_status || '').toUpperCase() === 'APPROVED') {
            try {
              const { data: claimed } = await supabase.rpc('claim_founder_slot', { p_user_id: userId });
              if (claimed === true) {
                if (!isUserReserved) {
                  if (isStoreRole(targetRoleStr)) storesSubsidizedCount += 1;
                  else if (isCourierRole(targetRoleStr)) couriersSubsidizedCount += 1;
                  subsidizedCount += 1;
                }
                isUserAlreadyFounder = true;
              }
            } catch (_claimErr) {}
          }
        }
      }
    } catch (_rpcEx) {
      // fallback abaixo caso a RPC ainda não exista no ambiente
    }

    if (!rpcHandled) {
      // Fallback retrocompatível: filtra apenas parceiros (exclui clientes e admins do scan)
      const { data: partnerRows } = await supabase
        .from('users')
        .select('id, role, cidade, created_at, asaas_wallet_id, status, cpf_cnpj, asaas_account_status, founder_slot_granted_at, founder_slot_category, founder_slot_city, founder_slot_reserved_at')
        .not('role', 'in', '("cliente","client","customer","admin","ADMIN","CLIENT","administrador")')
        .order('created_at', { ascending: true });

      const partners = Array.isArray(partnerRows) ? partnerRows : [];
      let me: any = userId ? partners.find(u => u.id === userId) : null;
      if (userId && !me) {
        const { data: singleUser } = await supabase
          .from('users')
          .select('id, role, cidade, asaas_account_status, founder_slot_granted_at, founder_slot_reserved_at')
          .eq('id', userId)
          .maybeSingle();
        me = singleUser || null;
      }

      if (me) {
        if (!targetRoleStr && me.role) targetRoleStr = me.role;
        if (!targetCityStr && me.cidade) targetCityStr = me.cidade;
      }

      // R66 (auditoria M3): a vaga gratuita é a que foi GRAVADA na aprovação da subconta Asaas
      // (founder_slot_granted_at), não mais a posição na fila de cadastro.
      // Contas vinculadas (mesmo CPF/CNPJ) contam como uma vaga só.
      // Vaga em uso = gravada (aprovado) ou reservada (subconta aberta de graça, aguardando aprovação)
      const isGranted = (u: any) => Boolean(u.founder_slot_granted_at || u.founder_slot_reserved_at);
      const slotCity = (u: any) => normalizeCity(u.founder_slot_city || u.cidade);
      const distinctHolders = (list: any[]) =>
        new Set(list.map(u => String(u.cpf_cnpj || '').replace(/\D/g, '') || u.id)).size;

      // Mapeamento geral compatível
      const founderPartners = partners.filter(isGranted);
      subsidizedCount = distinctHolders(founderPartners);
      paidCount = partners.filter(u => u.status === 'active' || Boolean(u.asaas_wallet_id)).length;
      pendingCount = partners.filter(u => u.status !== 'active' && !u.asaas_wallet_id).length;

      // Agrupar por papéis: Lojas e Motoboys
      const storePartners = partners.filter(p => isStoreRole(p.role));
      const courierPartners = partners.filter(p => isCourierRole(p.role));

      const targetNormCity = normalizeCity(targetCityStr);

      // Lojas: se houver cidade alvo, calcula dentro da cidade alvo
      const relevantStores = targetNormCity
        ? storePartners.filter(p => normalizeCity(p.cidade) === targetNormCity)
        : storePartners;

      const founderStores = storePartners.filter(p => isGranted(p) && (!targetNormCity || slotCity(p) === targetNormCity));
      storesSubsidizedCount = distinctHolders(founderStores);
      storesPaidCount = relevantStores.filter(u => u.status === 'active' || Boolean(u.asaas_wallet_id)).length;
      storesPendingCount = relevantStores.filter(u => u.status !== 'active' && !u.asaas_wallet_id).length;

      // Motoboys: se houver cidade alvo, calcula dentro da cidade alvo
      const relevantCouriers = targetNormCity
        ? courierPartners.filter(p => normalizeCity(p.cidade) === targetNormCity)
        : courierPartners;

      const founderCouriers = courierPartners.filter(p => isGranted(p) && (!targetNormCity || slotCity(p) === targetNormCity));
      couriersSubsidizedCount = distinctHolders(founderCouriers);
      couriersPaidCount = relevantCouriers.filter(u => u.status === 'active' || Boolean(u.asaas_wallet_id)).length;
      couriersPendingCount = relevantCouriers.filter(u => u.status !== 'active' && !u.asaas_wallet_id).length;

      // Montar quebra por cidades para o Painel do Admin
      partners.forEach(p => {
        const rawCity = String(p.cidade || '').trim();
        const norm = normalizeCity(rawCity) || 'sem-cidade';
        const displayCity = rawCity || 'Sem cidade definida';

        if (!cityMap.has(norm)) {
          cityMap.set(norm, {
            originalCity: displayCity,
            storesSubsidized: 0,
            storesPaid: 0,
            couriersSubsidized: 0,
            couriersPaid: 0
          });
        }

        const entry = cityMap.get(norm)!;
        const isPaid = p.status === 'active' || Boolean(p.asaas_wallet_id);

        if (isStoreRole(p.role)) {
          if (isPaid) entry.storesPaid++;
          if (isGranted(p)) entry.storesSubsidized++;
        } else if (isCourierRole(p.role)) {
          if (isPaid) entry.couriersPaid++;
          if (isGranted(p)) entry.couriersSubsidized++;
        }
      });

      // Avaliação se o usuário já é fundador (vaga gravada)
      if (userId && me) {
        isUserAlreadyFounder = Boolean(me.founder_slot_granted_at);
        isUserReserved = Boolean(me.founder_slot_reserved_at);
        // Aprovado antes desta regra e ainda sem vaga gravada: tenta reservar agora
        if (!isUserAlreadyFounder && String(me.asaas_account_status || '').toUpperCase() === 'APPROVED') {
          try {
            const { data: claimed } = await supabase.rpc('claim_founder_slot', { p_user_id: userId });
            if (claimed === true) {
              if (!isUserReserved) {
                if (isStoreRole(targetRoleStr)) storesSubsidizedCount += 1;
                else if (isCourierRole(targetRoleStr)) couriersSubsidizedCount += 1;
                subsidizedCount += 1;
              }
              isUserAlreadyFounder = true;
            }
          } catch (_claimErr) {}
        }
      }
    }
  } catch (_e) {}

  // Configuração efetiva para o escopo atual
  const targetNormCity = normalizeCity(targetCityStr);
  let effectiveStoreQuota = storeFreeQuota;
  let effectiveStoreFee = storeActivationFee;
  let effectiveCourierQuota = courierFreeQuota;
  let effectiveCourierFee = courierActivationFee;

  if (targetNormCity && cityConfigs[targetNormCity]) {
    const cCfg = cityConfigs[targetNormCity];
    if (cCfg.storeFreeQuota !== undefined) effectiveStoreQuota = Number(cCfg.storeFreeQuota);
    if (cCfg.storeActivationFee !== undefined) effectiveStoreFee = Number(cCfg.storeActivationFee);
    if (cCfg.courierFreeQuota !== undefined) effectiveCourierQuota = Number(cCfg.courierFreeQuota);
    if (cCfg.courierActivationFee !== undefined) effectiveCourierFee = Number(cCfg.courierActivationFee);
  }

  // Cálculo de vagas restantes usando as cotas efetivas
  const storeSlotsLeft = Math.max(0, effectiveStoreQuota - storesSubsidizedCount);
  const courierSlotsLeft = Math.max(0, effectiveCourierQuota - couriersSubsidizedCount);
  const freeSlotsRemaining = Math.max(0, freeQuota - subsidizedCount);

  // Determinar se para o usuário ou target atual é gratuito
  const isTargetStore = isStoreRole(targetRoleStr);
  const isTargetCourier = isCourierRole(targetRoleStr);

  let isFree = !activationEnabled;
  let relevantFee = activationFee;

  if (activationEnabled) {
    if (userId) {
      // Fundador gravado é sempre grátis. Quem ainda não tem a vaga gravada continua sem pagar
      // enquanto sobrar vaga na sua categoria/cidade (a vaga é gravada quando o Asaas aprovar).
      const slotsForTarget = isTargetStore ? storeSlotsLeft : isTargetCourier ? courierSlotsLeft : freeSlotsRemaining;
      isFree = isUserAlreadyFounder || isUserReserved || slotsForTarget > 0;
    } else if (isTargetStore) {
      isFree = storeSlotsLeft > 0;
      relevantFee = effectiveStoreFee;
    } else if (isTargetCourier) {
      isFree = courierSlotsLeft > 0;
      relevantFee = effectiveCourierFee;
    } else {
      isFree = freeSlotsRemaining > 0;
    }
  }

  if (isTargetStore) relevantFee = effectiveStoreFee;
  if (isTargetCourier) relevantFee = effectiveCourierFee;

  // Montar array de cidades para o Admin
  const cityBreakdown: CityBreakdownItem[] = Array.from(cityMap.entries()).map(([norm, val]) => {
    const cCfg = cityConfigs[norm] || {};
    const hasCustom = Boolean(cityConfigs[norm]);
    const cStoreQuota = cCfg.storeFreeQuota !== undefined ? Number(cCfg.storeFreeQuota) : storeFreeQuota;
    const cStoreFee = cCfg.storeActivationFee !== undefined ? Number(cCfg.storeActivationFee) : storeActivationFee;
    const cCourierQuota = cCfg.courierFreeQuota !== undefined ? Number(cCfg.courierFreeQuota) : courierFreeQuota;
    const cCourierFee = cCfg.courierActivationFee !== undefined ? Number(cCfg.courierActivationFee) : courierActivationFee;

    return {
      city: val.originalCity,
      normalizedCity: norm,
      isCustom: hasCustom,
      storesSubsidized: val.storesSubsidized,
      storesPaid: val.storesPaid,
      storesFreeQuota: cStoreQuota,
      storesActivationFee: cStoreFee,
      storesFreeSlotsRemaining: Math.max(0, cStoreQuota - val.storesSubsidized),
      couriersSubsidized: val.couriersSubsidized,
      couriersPaid: val.couriersPaid,
      couriersFreeQuota: cCourierQuota,
      couriersActivationFee: cCourierFee,
      couriersFreeSlotsRemaining: Math.max(0, cCourierQuota - val.couriersSubsidized),
    };
  });

  return {
    activationFee: relevantFee,
    freeQuota,
    activationEnabled,
    subsidizedCount,
    paidCount,
    pendingCount,
    freeSlotsRemaining,
    isUserAlreadyFounder,
    isFree,

    targetRole: isTargetStore ? 'store' : isTargetCourier ? 'courier' : 'all',
    targetCity: targetCityStr,

    stores: {
      freeQuota: effectiveStoreQuota,
      activationFee: effectiveStoreFee,
      subsidizedCount: storesSubsidizedCount,
      paidCount: storesPaidCount,
      pendingCount: storesPendingCount,
      freeSlotsRemaining: storeSlotsLeft
    },

    couriers: {
      freeQuota: effectiveCourierQuota,
      activationFee: effectiveCourierFee,
      subsidizedCount: couriersSubsidizedCount,
      paidCount: couriersPaidCount,
      pendingCount: couriersPendingCount,
      freeSlotsRemaining: courierSlotsLeft
    },

    cityBreakdown,
    cityConfigs
  };
}
