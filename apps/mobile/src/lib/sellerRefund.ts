import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getRootCtx, type AsaasCtx } from '@/lib/paymentAccount';
import { getPlatformConfig } from '@/lib/platformConfig';
import { findTransferByExternalRef, describeAsaasError, isTransferDone } from '@/lib/asaasTransferLookup';

/**
 * Estorno de cobrança emitida na subconta da loja (modelo SELLER_SPLIT).
 *
 * Problema (R23): um POST /payments/{id}/refund sem `splitRefunds` cobra o valor TOTAL da
 * subconta da loja. A loja só recebeu (valor − tarifa Pix − comissão do split), então o Asaas
 * respondia "Saldo insuficiente." e o cliente ficava sem o estorno.
 *
 * Correção:
 * 1. `splitRefunds`: a comissão já repassada à conta raiz volta a partir da própria raiz
 *    (o Asaas debita cada participante do split pelo valor indicado; o restante sai da loja).
 * 2. A tarifa Pix não é devolvida pelo Asaas no estorno. Quem paga é configurável no admin
 *    (platform_config.refund_fee_payer: PLATFORM ou SELLER; padrão PLATFORM). Com PLATFORM, se faltar
 *    só essa diferença na loja, a conta raiz cobre (transferência interna, limitada à tarifa Pix do pedido), com
 *    externalReference REFUNDFEE_<pedido> para nunca cobrir duas vezes.
 */

export type RefundFeePayer = 'PLATFORM' | 'SELLER';

/** Quem paga a tarifa Pix perdida no estorno (padrão: plataforma). */
export async function getRefundFeePayer(): Promise<RefundFeePayer> {
  try {
    const cfg = await getPlatformConfig<{ payer?: string }>('refund_fee_payer');
    if (String(cfg?.payer || '').toUpperCase() === 'SELLER') return 'SELLER';
  } catch (_e) {}
  return 'PLATFORM';
}

const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface SellerRefundResult {
  ok: boolean;
  httpStatus: number;
  data: any;
  error?: string;
  refundedValue: number;
  splitRefunded: number;
  feeCovered: number;
  /** Cobertura da tarifa enviada pela plataforma, mas ainda não creditada na loja */
  feePending?: boolean;
}

async function getBalance(ctx: AsaasCtx): Promise<number | null> {
  try {
    const res = await fetch(`${ctx.baseUrl}/finance/balance`, {
      headers: { access_token: ctx.apiKey, 'Content-Type': 'application/json' },
      cache: 'no-store'
    });
    if (!res.ok) return null;
    const data = await res.json();
    const b = Number(data?.balance);
    return Number.isFinite(b) ? b : null;
  } catch (_e) {
    return null;
  }
}

/** Splits já efetivados da cobrança, para devolver a partir de quem os recebeu. */
export function buildSplitRefunds(payObj: any): { splitRefunds: { id: string; value: number }[]; splitSum: number } {
  const list: any[] = Array.isArray(payObj?.split) ? payObj.split : [];
  const splitRefunds = list
    .filter((s) => s?.id && String(s?.status || '').toUpperCase() === 'DONE')
    .map((s) => ({ id: String(s.id), value: round2(Number(s.totalValue ?? s.fixedValue ?? 0)) }))
    .filter((s) => s.value > 0);
  const splitSum = round2(splitRefunds.reduce((acc, s) => acc + s.value, 0));
  return { splitRefunds, splitSum };
}

/**
 * Cancela no Asaas uma transferência interna ainda pendente (evita deixar R$ 0,99
 * órfão na Conta Master quando o estorno falha ou a transferência trava aguardando aprovação).
 */
async function cancelPendingTransfer(rootCtx: AsaasCtx | null, transferId: string | null): Promise<boolean> {
  if (!rootCtx || !transferId) return false;
  try {
    const res = await fetch(`${rootCtx.baseUrl}/transfers/${encodeURIComponent(transferId)}/cancel`, {
      method: 'DELETE',
      headers: { access_token: rootCtx.apiKey, 'Content-Type': 'application/json' },
      cache: 'no-store'
    });
    if (res.ok) {
      console.log(`[SellerRefund] Transferência pendente ${transferId} cancelada automaticamente na Conta Master.`);
      return true;
    }
    const errData = await res.json().catch(() => ({}));
    console.warn(`[SellerRefund] Não foi possível cancelar transferência ${transferId}:`, describeAsaasError(errData, res.status));
  } catch (err) {
    console.warn(`[SellerRefund] Erro de rede ao cancelar transferência ${transferId}:`, err);
  }
  return false;
}

/**
 * Cobre, a partir da conta raiz, a diferença que falta na loja para o estorno — no máximo `feeCap`
 * (a tarifa Pix do pedido). Idempotente por externalReference.
 */
async function coverFeeShortfall(params: {
  orderId: string;
  sellerCtx: AsaasCtx;
  issuerPartnerId: string;
  needFromSeller: number;
  feeCap: number;
}): Promise<{ covered: number; pending: boolean; transferId: string | null; rootCtx: AsaasCtx | null }> {
  const { orderId, sellerCtx, issuerPartnerId, needFromSeller, feeCap } = params;
  const none = { covered: 0, pending: false, transferId: null, rootCtx: null };
  const balance = await getBalance(sellerCtx);
  if (balance === null) return none;
  const shortfall = round2(needFromSeller - balance);
  if (shortfall <= 0) return none;
  if (shortfall > round2(feeCap) + 0.01) {
    console.warn(`[SellerRefund] Loja sem saldo para o estorno do pedido ${orderId}: faltam R$ ${shortfall.toFixed(2)} (acima da tarifa Pix).`);
    return none;
  }

  const root = await getRootCtx();
  if (!root) return none;
  const { data: seller } = await getSupabaseAdmin()
    .from('users')
    .select('asaas_wallet_id')
    .eq('id', issuerPartnerId)
    .maybeSingle();
  const walletId = String(seller?.asaas_wallet_id || '').trim();
  if (!walletId) return none;

  const ref = `REFUNDFEE_${orderId}`;
  const existing = await findTransferByExternalRef(root.baseUrl, root.apiKey, ref);
  if (!existing.ok) {
    console.warn(`[SellerRefund] Falha ao consultar transferência existente ${ref}: ${existing.error}`);
    return none;
  }
  if (existing.transfer) {
    // Já coberto antes; não transferir de novo. Se ainda não caiu na loja, retorna o ID para eventual cancelamento.
    const existingDone = isTransferDone(existing.transfer?.status);
    return {
      covered: 0,
      pending: !existingDone,
      transferId: existingDone ? null : String(existing.transfer?.id || '') || null,
      rootCtx: root
    };
  }

  let createdTransferId: string | null = null;
  try {
    const res = await fetch(`${root.baseUrl}/transfers`, {
      method: 'POST',
      headers: { access_token: root.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        value: shortfall,
        walletId,
        externalReference: ref,
        description: `AçaíFood: cobertura da tarifa Pix para estorno do pedido #${orderId.substring(0, 8)}`
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.errors) {
      console.warn('[SellerRefund] Falha ao cobrir tarifa do estorno:', describeAsaasError(data, res.status));
      return none;
    }
    createdTransferId = data?.id ? String(data.id) : null;
  } catch (err) {
    console.warn('[SellerRefund] Erro de rede ao cobrir tarifa do estorno:', err);
    return none;
  }

  // A transferência interna pode ficar alguns segundos "pendente"; aguarda o saldo aparecer na loja
  let arrived = false;
  for (let i = 0; i < 8; i++) {
    await sleep(1500);
    const b = await getBalance(sellerCtx);
    if (b !== null && b >= needFromSeller - 0.001) { arrived = true; break; }
  }
  return { covered: shortfall, pending: !arrived, transferId: createdTransferId, rootCtx: root };
}

/**
 * Executa o estorno integral de uma cobrança paga emitida na subconta da loja.
 */
export async function refundSellerSplitPayment(params: {
  order: any;
  paymentId: string;
  sellerCtx: AsaasCtx;
  issuerPartnerId: string;
  description: string;
}): Promise<SellerRefundResult> {
  const { order, paymentId, sellerCtx, issuerPartnerId, description } = params;
  const orderId = String(order?.id || '');

  let payObj: any = null;
  try {
    const payRes = await fetch(`${sellerCtx.baseUrl}/payments/${paymentId}`, {
      headers: { access_token: sellerCtx.apiKey, 'Content-Type': 'application/json' },
      cache: 'no-store'
    });
    payObj = await payRes.json().catch(() => null);
  } catch (_e) {}

  const value = round2(Number(payObj?.value || order?.charged_amount || 0));
  const { splitRefunds, splitSum } = buildSplitRefunds(payObj);
  const needFromSeller = round2(value - splitSum);
  const feeCap = Number(order?.pricing_snapshot?.asaasPixFeeFixed ?? 0.99);

  let feeCovered = 0;
  let feePending = false;
  let feeTransferId: string | null = null;
  let feeRootCtx: AsaasCtx | null = null;
  const feePayer = await getRefundFeePayer();
  if (feePayer === 'PLATFORM' && orderId && issuerPartnerId && value > 0) {
    const cov = await coverFeeShortfall({ orderId, sellerCtx, issuerPartnerId, needFromSeller, feeCap });
    feeCovered = cov.covered;
    feePending = cov.pending;
    feeTransferId = cov.transferId;
    feeRootCtx = cov.rootCtx;
  }

  // R75: se a cobertura de R$ 0,99 não entrou na subconta da loja nos 12s (ficou pendente de
  // aprovação na Conta Master), cancela imediatamente no Asaas para não deixar transferência órfã
  // caso o pedido siga em frente e seja entregue.
  if (feePending && feeTransferId) {
    const cancelled = await cancelPendingTransfer(feeRootCtx, feeTransferId);
    if (cancelled) {
      return {
        ok: false,
        httpStatus: 409,
        data: { refundFeeAutoCancelled: true, transferId: feeTransferId },
        error:
          'A cobertura automática da tarifa Pix (R$ 0,99) pela Conta Master ficou pendente de aprovação no Asaas e foi cancelada automaticamente para não reter saldo. Libere transferências internas automáticas no Asaas ou altere o pagador da tarifa de estorno no painel Admin.',
        refundedValue: value,
        splitRefunded: splitSum,
        feeCovered: 0,
        feePending: false
      };
    }
  }

  const body: any = { description };
  if (splitRefunds.length > 0 && value > 0) {
    body.value = value;
    body.splitRefunds = splitRefunds;
  }
  // Sem split efetivado: estorno integral sem "value" (comportamento anterior)

  const res = await fetch(`${sellerCtx.baseUrl}/payments/${paymentId}/refund`, {
    method: 'POST',
    headers: { access_token: sellerCtx.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  const ok = res.ok && !data?.errors;

  // Se o estorno falhou e ainda havia transferência pendente de cobertura, tenta cancelar automaticamente
  if (!ok && feeTransferId) {
    await cancelPendingTransfer(feeRootCtx, feeTransferId);
  }

  return {
    ok,
    httpStatus: res.status,
    data,
    error: ok
      ? undefined
      : feePending
        ? 'A plataforma enviou a tarifa do estorno para a conta da loja, mas o Asaas ainda não creditou. Verifique as aprovações na Conta Master.'
        : describeAsaasError(data, res.status),
    refundedValue: value,
    splitRefunded: splitSum,
    feeCovered,
    feePending
  };
}
