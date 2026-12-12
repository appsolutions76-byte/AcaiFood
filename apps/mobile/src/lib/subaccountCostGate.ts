// R66 — Proteção do custo de abertura de subconta Asaas (R$ 12,90 por subconta).
// A subconta só é aberta de graça se houver vaga gratuita na categoria/cidade do parceiro:
// a vaga fica RESERVADA nessa hora (reserve_founder_slot). Esgotadas as vagas, a subconta
// só é aberta depois que a taxa de ativação for paga.

export interface SubaccountCostGateResult {
  allowed: boolean;
  reserved: boolean;
  reason: 'fee_disabled' | 'admin' | 'free_slot' | 'activation_paid' | 'no_slot_unpaid' | 'gate_unavailable';
  message?: string;
}

async function isActivationPaidInAsaas(asaasUrl: string, apiKey: string, refs: string[]): Promise<boolean> {
  for (const ref of refs) {
    try {
      const res = await fetch(`${asaasUrl}/payments?externalReference=${encodeURIComponent(ref)}`, {
        headers: { 'access_token': apiKey, 'Content-Type': 'application/json' }
      });
      if (!res.ok) continue;
      const json = await res.json();
      const list = Array.isArray(json?.data) ? json.data : [];
      if (list.some((p: any) => p && (p.status === 'RECEIVED' || p.status === 'CONFIRMED'))) return true;
    } catch (_e) {}
  }
  return false;
}

export async function checkSubaccountCostGate(params: {
  supabase: any;
  userId: string;
  isAdminCaller: boolean;
  asaasUrl: string;
  asaasApiKey: string;
  cleanCpfCnpj: string;
}): Promise<SubaccountCostGateResult> {
  const { supabase, userId, isAdminCaller, asaasUrl, asaasApiKey, cleanCpfCnpj } = params;

  // Taxa de ativação desligada pelo admin = todos grátis (decisão da plataforma)
  try {
    const { data: row } = await supabase
      .from('platform_settings')
      .select('activation_fee_enabled')
      .limit(1)
      .maybeSingle();
    if (row && row.activation_fee_enabled === false) {
      return { allowed: true, reserved: false, reason: 'fee_disabled' };
    }
  } catch (_e) {}

  // 1. Tenta reservar uma vaga gratuita (atômico no banco)
  const { data: reservedOk, error: reserveErr } = await supabase.rpc('reserve_founder_slot', { p_user_id: userId });
  if (reserveErr) {
    // R79 (MD-06): fail-closed em caso de erro da RPC para evitar abertura gratuita indevida (R$ 12,90)
    console.error('[SubaccountCostGate] Falha em reserve_founder_slot:', reserveErr.message);
    if (!isAdminCaller) {
      return {
        allowed: false,
        reserved: false,
        reason: 'gate_unavailable',
        message: 'Não foi possível validar sua cota de ativação agora. Tente novamente em instantes.'
      };
    }
  }
  if (reservedOk === true) {
    return { allowed: true, reserved: true, reason: 'free_slot' };
  }

  // 2. Admin abrindo a subconta manualmente: decisão do admin
  if (isAdminCaller) {
    return { allowed: true, reserved: false, reason: 'admin' };
  }

  // 3. Sem vaga: só abre se a taxa de ativação já foi paga
  const { data: u } = await supabase
    .from('users')
    .select('activation_paid_at')
    .eq('id', userId)
    .maybeSingle();
  if (u?.activation_paid_at) {
    return { allowed: true, reserved: false, reason: 'activation_paid' };
  }

  const refs = [`ACTIVATE_${userId}`];
  if (cleanCpfCnpj) refs.push(`ACTIVATE_CPF_${cleanCpfCnpj}`);
  if (await isActivationPaidInAsaas(asaasUrl, asaasApiKey, refs)) {
    await supabase.from('users').update({ activation_paid_at: new Date().toISOString() }).eq('id', userId);
    return { allowed: true, reserved: false, reason: 'activation_paid' };
  }

  return {
    allowed: false,
    reserved: false,
    reason: 'no_slot_unpaid',
    message: 'As vagas gratuitas da sua categoria nesta cidade já foram preenchidas. Pague a taxa de ativação no app para abrir sua conta de recebimento.'
  };
}

export async function releaseFounderReservation(supabase: any, userId: string): Promise<void> {
  try {
    await supabase.rpc('release_founder_reservation', { p_user_id: userId });
  } catch (_e) {}
}
