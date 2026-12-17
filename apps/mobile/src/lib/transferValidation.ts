import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getPlatformConfig } from '@/lib/platformConfig';

/**
 * Validação de saques pelo Asaas (R32 — "Mecanismo de validação de saque via webhook").
 *
 * Quando ativado no Asaas (Integrações > Mecanismos de segurança), o Asaas pergunta ao app,
 * antes de executar, se cada saque/transferência da conta raiz e das subcontas pode sair.
 * O app só aprova o que ele mesmo criou:
 *   - WD_<id>        saque do parceiro (withdrawal_requests)
 *   - <id>           repasse Master → subconta (settlements)
 *   - REFUNDFEE_<id> cobertura da tarifa Pix de um estorno (no máximo a tarifa do pedido)
 * Estornos Pix (voltam para quem pagou) e liquidação de split (definida na cobrança) são aprovados.
 * Qualquer outro saque (ex.: feito por alguém no painel do Asaas) é "desconhecido":
 *   - modo MONITOR (padrão): aprova e registra, para o admin conferir;
 *   - modo ENFORCE: recusa, a não ser que o admin tenha liberado saques manuais por alguns minutos.
 */

export type ValidationMode = 'MONITOR' | 'ENFORCE';

export interface TransferValidationConfig {
  mode: ValidationMode;
  manualUntil?: string | null;
}

export interface ValidationDecision {
  status: 'APPROVED' | 'REFUSED';
  refuseReason?: string;
  kind: string; // WITHDRAWAL | SETTLEMENT | REFUND_FEE | PIX_REFUND | PAYMENT_SPLIT | UNKNOWN | ...
  reason: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
const digits = (v: any) => String(v || '').replace(/\D/g, '');

/**
 * Compara a chave Pix / documento vindo do Asaas com a chave registrada no saque.
 * Aceita comparação exata ou documento mascarado pelo Asaas (ex.: "***.408.352-**"),
 * exigindo mesmo comprimento (11 CPF ou 14 CNPJ), pelo menos 4 dígitos visíveis
 * e correspondência posicional exata de cada dígito visível.
 */
function matchesPixKeyOrMaskedDoc(incomingRaw: any, storedRaw: any): boolean {
  const incoming = String(incomingRaw || '').trim();
  const stored = String(storedRaw || '').trim();
  if (!incoming || !stored) return false;

  // Caso 1: valor mascarado com '*' (comum em respostas/webhooks do Asaas para CPF/CNPJ)
  if (incoming.includes('*')) {
    const maskPattern = incoming.replace(/[^0-9*]/g, '');
    const storedDigits = digits(stored);
    if ((storedDigits.length === 11 || storedDigits.length === 14) && maskPattern.length === storedDigits.length) {
      let visibleCount = 0;
      for (let i = 0; i < maskPattern.length; i++) {
        const ch = maskPattern[i];
        if (ch === '*') continue;
        visibleCount++;
        if (ch !== storedDigits[i]) return false;
      }
      return visibleCount >= 4;
    }
    // E-mail mascarado (ex.: "ab***@dominio.com"): confere domínio exato e prefixo visível
    if (incoming.includes('@') && stored.includes('@')) {
      const [inUser, inDom] = incoming.toLowerCase().split('@');
      const [stUser, stDom] = stored.toLowerCase().split('@');
      if (!inDom || inDom !== stDom) return false;
      const prefix = inUser.split('*')[0];
      return prefix.length >= 2 && stUser.startsWith(prefix);
    }
    return false;
  }

  // Caso 2: valor completo sem máscara
  const inDigits = digits(incoming);
  const stDigits = digits(stored);
  if (inDigits && stDigits && !incoming.includes('@') && !stored.includes('@')) {
    return inDigits === stDigits;
  }
  return incoming.toLowerCase() === stored.toLowerCase();
}

export async function getTransferValidationConfig(): Promise<TransferValidationConfig> {
  const cfg = await getPlatformConfig<Partial<TransferValidationConfig>>('transfer_validation');
  const mode: ValidationMode = String(cfg?.mode || '').toUpperCase() === 'ENFORCE' ? 'ENFORCE' : 'MONITOR';
  return { mode, manualUntil: cfg?.manualUntil || null };
}

function manualWindowOpen(cfg: TransferValidationConfig): boolean {
  if (!cfg.manualUntil) return false;
  const t = new Date(cfg.manualUntil).getTime();
  return Number.isFinite(t) && t > Date.now();
}

/** Confere se a transferência foi criada pelo próprio app. Retorna null quando não reconhece. */
async function matchAppTransfer(transfer: any): Promise<{ ok: boolean; kind: string; reason: string } | null> {
  const ext = String(transfer?.externalReference || '').trim();
  const value = round2(Number(transfer?.value || 0));
  const supabase = getSupabaseAdmin();

  // Saque do parceiro ou afiliado
  if (ext.startsWith('WD_') && UUID_RE.test(ext.slice(3))) {
    const { data: row } = await supabase
      .from('withdrawal_requests')
      .select('id, status, requested_amount, pix_key_used')
      .eq('id', ext.slice(3))
      .maybeSingle();
    if (!row) return { ok: false, kind: 'WITHDRAWAL', reason: 'Saque não encontrado no app' };
    // R79 (MD-04): exige PROCESSING estritamente (não aceita PAGO para impedir replay)
    if (String(row.status || '').toUpperCase() !== 'PROCESSING') {
      return { ok: false, kind: 'WITHDRAWAL', reason: `Saque no app está ${row.status}` };
    }
    if (value > round2(Number(row.requested_amount || 0)) + 0.01) {
      return { ok: false, kind: 'WITHDRAWAL', reason: `Valor R$ ${value.toFixed(2)} acima do solicitado` };
    }
    const key =
      transfer?.bankAccount?.pixAddressKey ||
      transfer?.pixAddressKey ||
      transfer?.pixKey ||
      transfer?.bankAccount?.cpfCnpj ||
      transfer?.account?.cpfCnpj;
    if (row.pix_key_used) {
      if (!key) {
        return { ok: false, kind: 'WITHDRAWAL', reason: 'Transferência sem chave Pix informada para validação' };
      }
      if (!matchesPixKeyOrMaskedDoc(key, row.pix_key_used)) {
        return { ok: false, kind: 'WITHDRAWAL', reason: 'Chave Pix diferente da registrada no saque' };
      }
    }
    return { ok: true, kind: 'WITHDRAWAL', reason: 'Saque do parceiro registrado no app' };
  }

  // Cobertura para estorno integral na subconta (tarifa Pix + complemento de split, R85b)
  const refundFeeOrderId = ext.startsWith('REFUNDFEE_')
    ? ext.slice(10)
    : ext.startsWith('REFUNDFEE2_')
      ? ext.slice(11)
      : '';
  if (refundFeeOrderId && UUID_RE.test(refundFeeOrderId)) {
    const { data: order } = await supabase
      .from('orders')
      .select('id, pricing_snapshot, seller_storefront_id')
      .eq('id', refundFeeOrderId)
      .maybeSingle();
    if (!order) return { ok: false, kind: 'REFUND_FEE', reason: 'Pedido do estorno não encontrado' };
    const feeCap = Number(order?.pricing_snapshot?.asaasPixFeeFixed ?? 0.99);
    const splitCap = Number(order?.pricing_snapshot?.platformCommission ?? 0);
    const maxCap = round2(feeCap + Math.max(0, splitCap));
    if (value > maxCap + 0.01) {
      return { ok: false, kind: 'REFUND_FEE', reason: `Valor acima do teto de cobertura do estorno (R$ ${maxCap.toFixed(2)})` };
    }
    // R79 (MD-04): se walletId destino vier no payload, confirma que pertence ao vendedor do pedido
    const destWallet = String(transfer?.walletId || transfer?.account?.walletId || '').trim();
    if (destWallet && order.seller_storefront_id) {
      const { data: sf } = await supabase.from('storefronts').select('partner_id').eq('id', order.seller_storefront_id).maybeSingle();
      if (sf?.partner_id) {
        const { data: seller } = await supabase.from('users').select('asaas_wallet_id').eq('id', sf.partner_id).maybeSingle();
        if (seller?.asaas_wallet_id && String(seller.asaas_wallet_id).trim() !== destWallet) {
          return { ok: false, kind: 'REFUND_FEE', reason: 'Carteira destino não pertence à loja do pedido' };
        }
      }
    }
    return { ok: true, kind: 'REFUND_FEE', reason: 'Cobertura da tarifa do estorno' };
  }

  // R85c: Retorno do split adiantado pela Conta Master (subconta loja → Conta Master)
  if (ext.startsWith('REFUNDRETURN_') && UUID_RE.test(ext.slice(13))) {
    const returnOrderId = ext.slice(13);
    const { data: order } = await supabase
      .from('orders')
      .select('id, pricing_snapshot')
      .eq('id', returnOrderId)
      .maybeSingle();
    if (!order) return { ok: false, kind: 'REFUND_SPLIT_RETURN', reason: 'Pedido do retorno de split não encontrado' };
    const splitCap = round2(Number(order?.pricing_snapshot?.platformCommission ?? 0));
    if (splitCap <= 0 || value > splitCap + 0.01) {
      return {
        ok: false,
        kind: 'REFUND_SPLIT_RETURN',
        reason: `Valor R$ ${value.toFixed(2)} acima do split do pedido (R$ ${splitCap.toFixed(2)})`
      };
    }
    const destWallet = String(transfer?.walletId || transfer?.account?.walletId || '').trim();
    const expectedMasterWallet = String(process.env.ASAAS_MASTER_WALLET_ID || '').trim();
    if (destWallet && expectedMasterWallet && destWallet !== expectedMasterWallet) {
      return { ok: false, kind: 'REFUND_SPLIT_RETURN', reason: 'Carteira destino não corresponde à Conta Master' };
    }
    return { ok: true, kind: 'REFUND_SPLIT_RETURN', reason: 'Retorno do split adiantado pela plataforma no estorno' };
  }

  // R79 (AL-08): Comissão automática de afiliado (AFF_<orderId>_<affId>_<userId>)
  if (ext.startsWith('AFF_')) {
    const parts = ext.slice(4).split('_');
    const orderId = parts[0] || '';
    const affId = parts[1] || '';
    if (UUID_RE.test(orderId) && UUID_RE.test(affId)) {
      const { data: entries } = await supabase
        .from('affiliate_commission_ledger')
        .select('affiliate_amount')
        .eq('order_id', orderId)
        .eq('affiliate_id', affId);
      const expectedTotal = round2((entries || []).reduce((acc: number, e: any) => acc + Number(e.affiliate_amount || 0), 0));
      if (expectedTotal <= 0) {
        return { ok: false, kind: 'AFFILIATE_COMMISSION', reason: 'Comissão de afiliado não encontrada no ledger' };
      }
      if (value > expectedTotal + 0.01) {
        return { ok: false, kind: 'AFFILIATE_COMMISSION', reason: `Valor R$ ${value.toFixed(2)} acima da comissão registrada (R$ ${expectedTotal.toFixed(2)})` };
      }
      const destWallet = String(transfer?.walletId || '').trim();
      if (destWallet) {
        const { data: aff } = await supabase.from('partner_affiliates').select('asaas_wallet_id, asaas_subaccount_id').eq('id', affId).maybeSingle();
        const allowedWallets = [aff?.asaas_wallet_id, aff?.asaas_subaccount_id].filter(Boolean).map((w: any) => String(w).trim());
        if (allowedWallets.length > 0 && !allowedWallets.includes(destWallet)) {
          return { ok: false, kind: 'AFFILIATE_COMMISSION', reason: 'Carteira destino não pertence ao afiliado' };
        }
      }
      return { ok: true, kind: 'AFFILIATE_COMMISSION', reason: 'Comissão automática de afiliado registrada no app' };
    }
  }

  // Repasse Master → subconta (referência = id da linha em settlements)
  if (UUID_RE.test(ext)) {
    const { data: row } = await supabase.from('settlements').select('id, status, amount').eq('id', ext).maybeSingle();
    if (!row) return null;
    // R79 (MD-04): exige PROCESSING estritamente (impede replay de linhas já DONE ou pendentes)
    if (String(row.status || '').toUpperCase() !== 'PROCESSING') {
      return { ok: false, kind: 'SETTLEMENT', reason: `Repasse no app está ${row.status}` };
    }
    if (value > round2(Number(row.amount || 0)) + 0.01) {
      return { ok: false, kind: 'SETTLEMENT', reason: `Valor R$ ${value.toFixed(2)} acima do repasse` };
    }
    return { ok: true, kind: 'SETTLEMENT', reason: 'Repasse registrado no app' };
  }

  return null;
}

export async function decideTransferValidation(body: any, cfg: TransferValidationConfig): Promise<ValidationDecision> {
  const type = String(body?.type || '').toUpperCase();

  // Estorno Pix: o dinheiro volta para quem pagou. Split: definido na própria cobrança.
  if (type === 'PIX_REFUND') return { status: 'APPROVED', kind: 'PIX_REFUND', reason: 'Estorno Pix ao pagador' };
  if (type === 'PAYMENT_SPLIT') return { status: 'APPROVED', kind: 'PAYMENT_SPLIT', reason: 'Liquidação de split da cobrança' };

  let match: { ok: boolean; kind: string; reason: string } | null = null;
  if (type === 'TRANSFER') {
    try {
      match = await matchAppTransfer(body?.transfer || {});
    } catch (e: any) {
      match = null;
      if (cfg.mode === 'MONITOR') {
        return { status: 'APPROVED', kind: 'ERROR', reason: `Erro ao conferir (modo monitor): ${e?.message || e}` };
      }
    }
  }

  if (match?.ok) return { status: 'APPROVED', kind: match.kind, reason: match.reason };

  const kind = match?.kind || (type === 'TRANSFER' ? 'UNKNOWN' : type || 'UNKNOWN');
  const why = match?.reason || 'Saque não criado pelo app';

  if (cfg.mode === 'MONITOR') {
    return { status: 'APPROVED', kind, reason: `Modo monitor (seria recusado): ${why}` };
  }
  if (!match && manualWindowOpen(cfg)) {
    return { status: 'APPROVED', kind, reason: 'Saque manual liberado pelo admin' };
  }
  return { status: 'REFUSED', refuseReason: `AcaiFood: ${why}`.slice(0, 200), kind, reason: why };
}

/** Registro de cada validação (tabela criada pela migration R32; falha aqui nunca bloqueia a resposta). */
export async function logTransferValidation(body: any, decision: ValidationDecision): Promise<void> {
  try {
    const type = String(body?.type || '').toUpperCase();
    const keyMap: Record<string, string> = {
      TRANSFER: 'transfer', BILL: 'bill', PIX_QR_CODE: 'pixQrCode',
      MOBILE_PHONE_RECHARGE: 'mobilePhoneRecharge', PIX_REFUND: 'pixRefund', PAYMENT_SPLIT: 'paymentSplit'
    };
    const obj = body?.[keyMap[type] || ''] || {};
    await getSupabaseAdmin().from('transfer_validation_log').insert({
      operation_type: type || 'DESCONHECIDO',
      operation_id: obj?.id ? String(obj.id) : null,
      value: Number.isFinite(Number(obj?.value)) ? Number(obj.value) : null,
      external_reference: obj?.externalReference ? String(obj.externalReference) : null,
      decision: decision.status,
      kind: decision.kind,
      reason: decision.reason,
      payload: body
    });
  } catch (e) {
    console.warn('[TransferValidation] Falha ao registrar validação:', e);
  }
}
