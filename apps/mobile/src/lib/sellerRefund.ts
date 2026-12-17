import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getOrderPaymentCtx, getRootCtx, type AsaasCtx } from '@/lib/paymentAccount';
import { getPlatformConfig } from '@/lib/platformConfig';
import { syncOrderRefund } from '@/lib/refundRecord';
import { resolveRefundFeeAlertLogs } from '@/lib/adminRefundFeeAlert';
import {
  findTransferByExternalRef,
  getTransferById,
  describeAsaasError,
  isTransferDone,
  isTransferFailed
} from '@/lib/asaasTransferLookup';

/**
 * Estorno de cobrança emitida na subconta da loja (modelo SELLER_SPLIT).
 *
 * Problema (R23): um POST /payments/{id}/refund sem `splitRefunds` cobra o valor TOTAL da
 * subconta da loja. A loja só recebeu (valor − tarifa Pix − comissão do split), então o Asaas
 * respondia "Saldo insuficiente." e o cliente ficava sem o estorno.
 *
 * Correção (R23 + R85):
 * 1. `splitRefunds`: a comissão já repassada à conta raiz volta a partir da própria raiz
 *    (o Asaas debita cada participante do split pelo valor indicado; o restante sai da loja).
 * 2. A tarifa Pix não é devolvida pelo Asaas no estorno. Quem paga é configurável no admin
 *    (platform_config.refund_fee_payer: PLATFORM ou SELLER; padrão PLATFORM). Com PLATFORM, se faltar
 *    só essa diferença na loja, a conta raiz cria transferência interna limitada à tarifa Pix do pedido
 *    com externalReference `REFUNDFEE_<pedido>` (idempotente).
 * 3. R85: NUNCA cancela automaticamente a transferência `REFUNDFEE_` por tempo. Se ela ficar
 *    pendente aguardando aprovação manual na Conta Master, o pedido recebe
 *    `asaas_refund_status = 'AWAITING_FEE_AUTHORIZATION'` e o estorno é concluído automaticamente
 *    quando o webhook `TRANSFER_DONE` confirmar a liquidação (ou volta para `REFUND_FAILED` se
 *    chegar `TRANSFER_CANCELLED`/`TRANSFER_FAILED`).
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
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// R85: polling curto (4 × 1,5s = 6s) apenas para detectar liquidação imediata (ex.: quando houver
// validação automática). Se continuar pendente, NÃO cancela — aguarda aprovação manual e webhook TRANSFER_DONE.
const FEE_QUICK_POLL_ATTEMPTS = 4;
const FEE_QUICK_POLL_INTERVAL_MS = 1500;
const EXISTING_FEE_POLL_ATTEMPTS = 2;

let cachedMasterWalletId: string | null = null;

/**
 * Obtém o walletId oficial da Conta Master (env ASAAS_MASTER_WALLET_ID ou GET /v3/wallets).
 * Cacheado em memória para evitar chamadas repetidas.
 */
export async function getMasterWalletId(root: AsaasCtx): Promise<string | null> {
  const fromEnv = String(process.env.ASAAS_MASTER_WALLET_ID || '').trim();
  if (fromEnv) return fromEnv;
  if (cachedMasterWalletId) return cachedMasterWalletId;
  try {
    const res = await fetch(`${root.baseUrl}/wallets`, {
      headers: { access_token: root.apiKey, 'Content-Type': 'application/json' },
      cache: 'no-store'
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    const list: any[] = Array.isArray(data?.data) ? data.data : [];
    const id = list[0]?.id ? String(list[0].id).trim() : null;
    if (id) cachedMasterWalletId = id;
    return id;
  } catch (_e) {
    return null;
  }
}

/**
 * Extrai o UUID do pedido a partir de externalReference `REFUNDFEE_<uuid>` ou `REFUNDFEE2_<uuid>` (complemento R85b).
 */
export function extractRefundFeeOrderId(externalRef?: string | null): string | null {
  const s = String(externalRef || '').trim();
  let candidate = '';
  if (s.startsWith('REFUNDFEE_')) candidate = s.slice('REFUNDFEE_'.length);
  else if (s.startsWith('REFUNDFEE2_')) candidate = s.slice('REFUNDFEE2_'.length);
  return UUID_RE.test(candidate) ? candidate : null;
}

/**
 * Extrai o UUID do pedido a partir de externalReference `REFUNDRETURN_<uuid>` (retorno do split adiantado, R85c).
 */
export function extractRefundReturnOrderId(externalRef?: string | null): string | null {
  const s = String(externalRef || '').trim();
  if (!s.startsWith('REFUNDRETURN_')) return null;
  const candidate = s.slice('REFUNDRETURN_'.length);
  return UUID_RE.test(candidate) ? candidate : null;
}

/**
 * Consulta todas as transferências ativas/concluídas de cobertura de estorno na Conta Master
 * (`REFUNDFEE_<orderId>` e complemento `REFUNDFEE2_<orderId>`), garantindo idempotência
 * e controle do teto acumulado (`feeCap + splitSum`).
 */
export async function findRefundFeeTransfers(root: AsaasCtx, orderId: string): Promise<{
  ok: boolean;
  doneTotal: number;
  pending: any | null;
  hasPrimaryRef: boolean;
  hasSecondaryRef: boolean;
  latestTransfer: any | null;
  error?: string;
}> {
  const ref1 = `REFUNDFEE_${orderId}`;
  const ref2 = `REFUNDFEE2_${orderId}`;
  const [r1, r2] = await Promise.all([
    findTransferByExternalRef(root.baseUrl, root.apiKey, ref1),
    findTransferByExternalRef(root.baseUrl, root.apiKey, ref2)
  ]);

  if (!r1.ok || !r2.ok) {
    return {
      ok: false,
      doneTotal: 0,
      pending: null,
      hasPrimaryRef: false,
      hasSecondaryRef: false,
      latestTransfer: null,
      error: r1.error || r2.error
    };
  }

  const list = [r1.transfer, r2.transfer].filter(Boolean);
  let doneTotal = 0;
  let pending: any | null = null;
  for (const tr of list) {
    if (isTransferDone(tr?.status)) {
      doneTotal = round2(doneTotal + Number(tr?.value || 0));
    } else if (!isTransferFailed(tr?.status)) {
      pending = pending || tr;
    }
  }

  return {
    ok: true,
    doneTotal,
    pending,
    hasPrimaryRef: Boolean(r1.transfer),
    hasSecondaryRef: Boolean(r2.transfer),
    latestTransfer: r2.transfer || r1.transfer || null
  };
}

export interface SellerRefundResult {
  ok: boolean;
  httpStatus: number;
  data: any;
  error?: string;
  message?: string;
  refundedValue: number;
  splitRefunded: number;
  feeCovered: number;
  /** Cobertura da tarifa enviada pela plataforma, aguardando aprovação manual no Asaas */
  feePending?: boolean;
  /** R85: transferência REFUNDFEE_ criada/existente pendente no Asaas (não cancelada) */
  awaitingFeeAuthorization?: boolean;
  feeTransferId?: string | null;
  feeAmount?: number;
  /** Cobrança já constava como estornada/em estorno no Asaas */
  alreadyRefunded?: boolean;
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
 * Cobre, a partir da conta raiz, a diferença que falta na subconta da loja para atingir o valor
 * bruto exigido pelo Asaas no estorno — limitada ao teto acumulado `maxCoverTotal` (`feeCap + splitSum`).
 * Idempotente por externalReference (`REFUNDFEE_<orderId>` e complemento `REFUNDFEE2_<orderId>`).
 * R85/R85b: nunca cancela a transferência automaticamente por timeout e nunca duplica se já existir
 * transferência PENDING ou DONE cobrindo o pedido.
 */
async function coverFeeShortfall(params: {
  orderId: string;
  sellerCtx: AsaasCtx;
  issuerPartnerId: string;
  needFromSeller: number;
  maxCoverTotal: number;
}): Promise<{
  covered: number;
  alreadyDoneTotal: number;
  feeAmount: number;
  pending: boolean;
  transferId: string | null;
  cancelledByAsaas?: boolean;
  failReason?: string | null;
}> {
  const { orderId, sellerCtx, issuerPartnerId, needFromSeller, maxCoverTotal } = params;
  const none = { covered: 0, alreadyDoneTotal: 0, feeAmount: 0, pending: false, transferId: null };
  const balance = await getBalance(sellerCtx);
  if (balance === null) return none;

  const root = await getRootCtx();
  if (!root) return none;

  const existing = await findRefundFeeTransfers(root, orderId);
  if (!existing.ok) {
    console.warn(`[SellerRefund] Falha ao consultar transferências existentes para ${orderId}: ${existing.error}`);
    return none;
  }

  const alreadyDoneTotal = existing.doneTotal;
  const shortfall = round2(needFromSeller - balance);

  // Se já existe uma transferência pendente para este pedido, acompanha sem criar nova
  let trackedTransferId: string | null = null;
  let trackedAmount = shortfall > 0 ? shortfall : 0;
  let newlyCovered = 0;
  let pollAttempts = FEE_QUICK_POLL_ATTEMPTS;

  if (existing.pending) {
    trackedTransferId = existing.pending?.id ? String(existing.pending.id) : null;
    if (Number.isFinite(Number(existing.pending?.value)) && Number(existing.pending.value) > 0) {
      trackedAmount = round2(Number(existing.pending.value));
    }
    pollAttempts = EXISTING_FEE_POLL_ATTEMPTS;
  } else {
    if (shortfall <= 0) {
      return { covered: 0, alreadyDoneTotal, feeAmount: 0, pending: false, transferId: null };
    }

    const remainingAllowance = round2(maxCoverTotal - alreadyDoneTotal);
    if (remainingAllowance <= 0.005 || shortfall > remainingAllowance + 0.01) {
      console.warn(
        `[SellerRefund] Loja sem saldo para o estorno do pedido ${orderId}: faltam R$ ${shortfall.toFixed(2)} (limite restante de cobertura: R$ ${Math.max(0, remainingAllowance).toFixed(2)}).`
      );
      return { ...none, alreadyDoneTotal };
    }

    const { data: seller } = await getSupabaseAdmin()
      .from('users')
      .select('asaas_wallet_id')
      .eq('id', issuerPartnerId)
      .maybeSingle();
    const walletId = String(seller?.asaas_wallet_id || '').trim();
    if (!walletId) return { ...none, alreadyDoneTotal };

    // Usa REFUNDFEE_<orderId> na primeira cobertura; se já houver uma DONE parcial (ex.: R$ 0,99)
    // e faltar apenas o complemento (ex.: R$ 0,58), usa REFUNDFEE2_<orderId> uma única vez.
    const ref = !existing.hasPrimaryRef
      ? `REFUNDFEE_${orderId}`
      : !existing.hasSecondaryRef
        ? `REFUNDFEE2_${orderId}`
        : null;
    if (!ref) {
      console.warn(`[SellerRefund] Coberturas REFUNDFEE_ e REFUNDFEE2_ já utilizadas para pedido ${orderId}; não criando nova transferência.`);
      return { ...none, alreadyDoneTotal };
    }

    try {
      const res = await fetch(`${root.baseUrl}/transfers`, {
        method: 'POST',
        headers: { access_token: root.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          value: shortfall,
          walletId,
          externalReference: ref,
          description:
            ref.startsWith('REFUNDFEE2_')
              ? `AçaíFood: complemento de cobertura para estorno do pedido #${orderId.substring(0, 8)}`
              : `AçaíFood: cobertura para estorno integral do pedido #${orderId.substring(0, 8)}`
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.errors) {
        console.warn('[SellerRefund] Falha ao cobrir diferença do estorno:', describeAsaasError(data, res.status));
        return { ...none, alreadyDoneTotal };
      }
      if (isTransferFailed(data?.status)) {
        const failReason = data?.failReason || `Transferência ${String(data?.status).toLowerCase()} no Asaas`;
        return { covered: 0, alreadyDoneTotal, feeAmount: shortfall, pending: false, transferId: null, cancelledByAsaas: true, failReason };
      }
      trackedTransferId = data?.id ? String(data.id) : null;
      trackedAmount = shortfall;
      newlyCovered = shortfall;
      if (isTransferDone(data?.status)) {
        const bNow = await getBalance(sellerCtx);
        if (bNow !== null && bNow >= needFromSeller - 0.001) {
          return { covered: newlyCovered, alreadyDoneTotal, feeAmount: trackedAmount, pending: false, transferId: trackedTransferId };
        }
      }
    } catch (err) {
      console.warn('[SellerRefund] Erro de rede ao cobrir diferença do estorno:', err);
      return { ...none, alreadyDoneTotal };
    }
  }

  // Polling curto: verifica se a transferência liquidou imediatamente.
  // Se continuar PENDING/aguardando aprovação manual, NÃO cancela — retorna pending=true.
  let arrived = false;
  let transferConfirmedDone = false;
  for (let i = 0; i < pollAttempts; i++) {
    await sleep(FEE_QUICK_POLL_INTERVAL_MS);
    const b = await getBalance(sellerCtx);
    if (b !== null && b >= needFromSeller - 0.001) {
      arrived = true;
      break;
    }
    if (trackedTransferId) {
      const tr = await getTransferById(root.baseUrl, root.apiKey, trackedTransferId);
      if (tr.ok && tr.transfer) {
        if (isTransferFailed(tr.transfer.status)) {
          const failReason = tr.transfer.failReason || `Transferência ${String(tr.transfer.status).toLowerCase()} no Asaas`;
          console.warn(`[SellerRefund] Cobertura ${trackedTransferId} falhou/cancelada no Asaas: ${failReason}`);
          return { covered: 0, alreadyDoneTotal, feeAmount: trackedAmount, pending: false, transferId: trackedTransferId, cancelledByAsaas: true, failReason };
        }
        if (isTransferDone(tr.transfer.status)) {
          transferConfirmedDone = true;
          const bAfter = await getBalance(sellerCtx);
          if (bAfter !== null && bAfter >= needFromSeller - 0.001) {
            arrived = true;
            break;
          }
        }
      }
    }
  }

  return {
    covered: newlyCovered,
    alreadyDoneTotal,
    feeAmount: trackedAmount,
    pending: !arrived && !transferConfirmedDone,
    transferId: trackedTransferId
  };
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
  /** Quando true (chamado após webhook TRANSFER_DONE), não cria nova transferência REFUNDFEE_ */
  skipFeeCover?: boolean;
}): Promise<SellerRefundResult> {
  const { order, paymentId, sellerCtx, issuerPartnerId, description, skipFeeCover = false } = params;
  const orderId = String(order?.id || '');

  let payObj: any = null;
  try {
    const payRes = await fetch(`${sellerCtx.baseUrl}/payments/${encodeURIComponent(paymentId)}`, {
      headers: { access_token: sellerCtx.apiKey, 'Content-Type': 'application/json' },
      cache: 'no-store'
    });
    payObj = await payRes.json().catch(() => null);
  } catch (_e) {}

  const value = round2(Number(payObj?.value || order?.charged_amount || 0));
  const { splitRefunds, splitSum } = buildSplitRefunds(payObj);
  const feeCap = round2(Number(order?.pricing_snapshot?.asaasPixFeeFixed ?? 0.99));
  // R85b: o Asaas exige saldo disponível >= valor bruto na subconta emissora antes de estornar Pix,
  // mesmo com split efetivado. Quando PLATFORM arca com a cobertura, cobrimos até (tarifa Pix + split)
  // e enviamos o refund sem splitRefunds para o split na Master compensar exatamente o complemento.
  const needFromSeller = value;
  const maxCoverTotal = round2(feeCap + splitSum);

  // Idempotência: se a cobrança já foi estornada (ou está em estorno) no Asaas, não cria REFUNDFEE_ nem estorna novamente
  const payStatus = String(payObj?.status || '').toUpperCase();
  if (['REFUNDED', 'REFUND_REQUESTED', 'REFUND_IN_PROGRESS'].includes(payStatus)) {
    return {
      ok: true,
      alreadyRefunded: true,
      httpStatus: 200,
      data: payObj,
      message: 'A cobrança Pix já constava como estornada no Asaas.',
      refundedValue: value,
      splitRefunded: splitSum,
      feeCovered: 0,
      feePending: false
    };
  }

  let feeCovered = 0;
  let alreadyDoneTotal = 0;
  let feePending = false;
  let feeTransferId: string | null = null;
  let feeAmount = feeCap;
  const feePayer = await getRefundFeePayer();

  if (!skipFeeCover && feePayer === 'PLATFORM' && orderId && issuerPartnerId && value > 0) {
    const cov = await coverFeeShortfall({ orderId, sellerCtx, issuerPartnerId, needFromSeller, maxCoverTotal });
    if (cov.cancelledByAsaas) {
      return {
        ok: false,
        httpStatus: 409,
        data: { refundFeeCancelledByAsaas: true, transferId: cov.transferId, failReason: cov.failReason || null },
        error:
          `A cobertura para estorno (R$ ${(cov.feeAmount || feeCap).toFixed(2)}) pela Conta Master foi cancelada pelo Asaas (${cov.failReason || 'cancelada na aprovação'}). Tente novamente ou ajuste a cobertura de tarifa no Admin.`,
        refundedValue: value,
        splitRefunded: splitSum,
        feeCovered: 0,
        feePending: false,
        feeTransferId: cov.transferId
      };
    }
    feeCovered = cov.covered;
    alreadyDoneTotal = cov.alreadyDoneTotal;
    feePending = cov.pending;
    feeTransferId = cov.transferId;
    if (cov.feeAmount > 0) feeAmount = cov.feeAmount;
  } else if (skipFeeCover && orderId) {
    // Consulta quanto a Conta Master já transferiu como cobertura (REFUNDFEE_ + REFUNDFEE2_) para decidir splitRefunds
    const root = await getRootCtx();
    if (root) {
      const existing = await findRefundFeeTransfers(root, orderId);
      if (existing.ok) alreadyDoneTotal = existing.doneTotal;
    }
  }

  // R85/R85b: transferência pendente de aprovação manual na Conta Master.
  // NÃO cancela no Asaas e NÃO chama POST /refund com saldo insuficiente.
  // O estorno será concluído automaticamente assim que o webhook TRANSFER_DONE chegar.
  if (feePending && feeTransferId) {
    const pendingMsg =
      `Transferência de cobertura para estorno (R$ ${feeAmount.toFixed(2)}) enviada para aprovação manual no Asaas. Assim que for aprovada na Conta Master, o estorno de R$ ${value.toFixed(2)} será concluído automaticamente.`;
    return {
      ok: false,
      awaitingFeeAuthorization: true,
      feeTransferId,
      feeAmount,
      httpStatus: 202,
      data: { awaitingFeeAuthorization: true, transferId: feeTransferId, feeAmount },
      message: pendingMsg,
      refundedValue: value,
      splitRefunded: splitSum,
      feeCovered,
      feePending: true
    };
  }

  const totalMasterCovered = round2(alreadyDoneTotal + feeCovered);
  // Se a Conta Master já transferiu o complemento do split (acima da tarifa Pix), envia { description, value }
  // SEM splitRefunds para que o split permaneça na Master compensando o valor enviado (saldo final da loja = R$ 0,00).
  const masterCoveredSplit = splitSum > 0 && totalMasterCovered > feeCap + 0.01;

  const body: any = { description };
  if (value > 0) {
    body.value = value;
    if (splitRefunds.length > 0 && !masterCoveredSplit) {
      body.splitRefunds = splitRefunds;
    }
  }

  const res = await fetch(`${sellerCtx.baseUrl}/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: 'POST',
    headers: { access_token: sellerCtx.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  const ok = res.ok && !data?.errors;

  return {
    ok,
    httpStatus: res.status,
    data,
    error: ok ? undefined : describeAsaasError(data, res.status),
    refundedValue: value,
    splitRefunded: masterCoveredSplit ? 0 : splitSum,
    feeCovered,
    feePending: false,
    feeTransferId
  };
}

export interface RefundFeeWebhookResult {
  processed: boolean;
  outcome:
    | 'REFUND_COMPLETED'
    | 'ALREADY_REFUNDED'
    | 'REVERTED_TO_REFUND_FAILED'
    | 'BLOCKED_ALREADY_DELIVERED'
    | 'LOCKED_OR_NOT_ELIGIBLE'
    | 'STILL_PENDING'
    | 'ORDER_NOT_FOUND'
    | 'REFUND_FAILED';
  refundedValue?: number;
  error?: string;
}

/**
 * R85: Processa webhooks TRANSFER_DONE / TRANSFER_FAILED / TRANSFER_CANCELLED da Conta Master
 * referentes a uma cobertura de tarifa de estorno (`externalReference = REFUNDFEE_<orderId>`).
 *
 * - Sempre valida o status real da transferência na API do Asaas (nunca confia só no payload).
 * - Se falhou/cancelou: reverte `asaas_refund_status` para `REFUND_FAILED` (permite nova tentativa sem perder dados).
 * - Se concluiu (DONE): executa o estorno do pedido de forma atômica e idempotente (nunca estorna duas vezes),
 *   respeitando a trava pós-entrega (`RECEIVED`/`COMPLETED`).
 */
export async function completeSellerRefundAfterFeeTransfer(params: {
  orderId: string;
  transferId?: string | null;
  event?: string | null;
}): Promise<RefundFeeWebhookResult> {
  const { orderId, transferId, event } = params;
  const supabase = getSupabaseAdmin();
  const root = await getRootCtx();
  const ref = `REFUNDFEE_${orderId}`;
  const eventUpper = String(event || '').toUpperCase();

  // 1. Confirma o estado real da transferência na Conta Master do Asaas
  let realTransfer: any = null;
  if (root) {
    if (transferId) {
      const tr = await getTransferById(root.baseUrl, root.apiKey, transferId);
      if (tr.ok && tr.transfer) realTransfer = tr.transfer;
    }
    if (!realTransfer) {
      const found = await findRefundFeeTransfers(root, orderId);
      if (found.ok && found.latestTransfer) realTransfer = found.latestTransfer;
    }
  }

  // Confere externalReference (REFUNDFEE_<orderId> ou REFUNDFEE2_<orderId>) se presente na transferência consultada
  if (realTransfer?.externalReference && extractRefundFeeOrderId(realTransfer.externalReference) !== orderId) {
    return { processed: false, outcome: 'LOCKED_OR_NOT_ELIGIBLE' };
  }

  const realStatus = String(realTransfer?.status || '').toUpperCase();
  const transferDone = isTransferDone(realStatus);
  const transferFailed =
    isTransferFailed(realStatus) ||
    (!transferDone && ['TRANSFER_FAILED', 'TRANSFER_CANCELLED', 'TRANSFER_CANCELED'].includes(eventUpper));

  // 2. Busca o pedido
  const { data: order } = await supabase.from('orders').select('*').eq('id', orderId).maybeSingle();
  if (!order) {
    return { processed: false, outcome: 'ORDER_NOT_FOUND' };
  }

  const orderStatus = String(order.status || '').toUpperCase();
  const refundStatus = String(order.asaas_refund_status || '').toUpperCase();

  // 3. Caso a transferência REFUNDFEE_ tenha sido cancelada ou falhado no Asaas
  if (transferFailed) {
    if (orderStatus === 'REFUNDED' || refundStatus === 'REFUNDED') {
      return { processed: false, outcome: 'ALREADY_REFUNDED' };
    }
    if (['AWAITING_FEE_AUTHORIZATION', 'REFUND_IN_PROGRESS'].includes(refundStatus)) {
      await supabase
        .from('orders')
        .update({ asaas_refund_status: 'REFUND_FAILED' })
        .eq('id', orderId)
        .in('asaas_refund_status', ['AWAITING_FEE_AUTHORIZATION', 'REFUND_IN_PROGRESS']);
    }
    await resolveRefundFeeAlertLogs(orderId, `Transferência ${transferId || realTransfer?.id || ref} cancelada/falhou no Asaas.`);
    try {
      await supabase.from('incident_logs').insert({
        order_id: orderId,
        action_type: 'REFUNDFEE_TRANSFER_FAILED',
        category: 'FINANCEIRO',
        title: 'Transferência de tarifa de estorno cancelada/falhou',
        severity: 'MEDIUM',
        status: 'OPEN',
        description: `Transferência ${transferId || realTransfer?.id || ref} (${eventUpper || realStatus}) não foi aprovada na Conta Master. Motivo: ${realTransfer?.failReason || 'cancelada ou falhou no Asaas'}. Pedido liberado para nova tentativa de estorno.`,
        metadata: { transferId: transferId || realTransfer?.id || null, event: eventUpper, status: realStatus }
      });
    } catch (_logErr) {}
    return { processed: true, outcome: 'REVERTED_TO_REFUND_FAILED' };
  }

  // Se ainda não está DONE (ex.: TRANSFER_CREATED / PENDING), não faz nada
  if (!transferDone) {
    return { processed: false, outcome: 'STILL_PENDING' };
  }

  // 4. Transferência REFUNDFEE_ confirmada como DONE!
  if (orderStatus === 'REFUNDED' || refundStatus === 'REFUNDED') {
    return { processed: false, outcome: 'ALREADY_REFUNDED' };
  }

  // Trava pós-entrega: se o pedido acabou sendo entregue enquanto a tarifa aguardava aprovação, nunca estorna automaticamente
  if (['RECEIVED', 'COMPLETED', 'CONCLUIDO'].includes(orderStatus)) {
    if (refundStatus === 'AWAITING_FEE_AUTHORIZATION') {
      await supabase
        .from('orders')
        .update({ asaas_refund_status: 'REFUND_FAILED' })
        .eq('id', orderId)
        .eq('asaas_refund_status', 'AWAITING_FEE_AUTHORIZATION');
    }
    await resolveRefundFeeAlertLogs(orderId, `Pedido já entregue (${orderStatus}); estorno automático bloqueado.`);
    try {
      await supabase.from('incident_logs').insert({
        order_id: orderId,
        action_type: 'REFUNDFEE_DONE_AFTER_DELIVERY',
        category: 'FINANCEIRO',
        title: 'Tarifa de estorno aprovada após entrega do pedido',
        severity: 'HIGH',
        status: 'OPEN',
        description: `Transferência ${transferId || realTransfer?.id || ref} foi concluída, mas o pedido #${orderId.slice(0, 8)} já está em status ${orderStatus}. Estorno automático bloqueado pela trava pós-entrega.`,
        metadata: { transferId: transferId || realTransfer?.id || null, orderStatus }
      });
    } catch (_logErr) {}
    return { processed: true, outcome: 'BLOCKED_ALREADY_DELIVERED' };
  }

  // Só conclui automaticamente se o pedido estava aguardando a tarifa (ou auto-estorno de pedido cancelado)
  const isEligible =
    refundStatus === 'AWAITING_FEE_AUTHORIZATION' ||
    (['CANCELLED', 'CANCELADO'].includes(orderStatus) && ['AWAITING_FEE_AUTHORIZATION', 'REFUND_FAILED', ''].includes(refundStatus));

  if (!isEligible) {
    return { processed: false, outcome: 'LOCKED_OR_NOT_ELIGIBLE' };
  }

  // Trava atômica anti-concorrência (garante idempotência mesmo se o Asaas enviar 2 webhooks juntos)
  const { data: lockRow } = await supabase
    .from('orders')
    .update({ asaas_refund_status: 'REFUND_IN_PROGRESS' })
    .eq('id', orderId)
    .or('asaas_refund_status.in.(AWAITING_FEE_AUTHORIZATION,REFUND_FAILED),asaas_refund_status.is.null')
    .not('status', 'in', '(REFUNDED,RECEIVED,COMPLETED)')
    .select('id');

  if (!lockRow || lockRow.length === 0) {
    return { processed: false, outcome: 'LOCKED_OR_NOT_ELIGIBLE' };
  }

  let lockReleased = false;
  try {
    const paymentId = String(order.asaas_payment_id || '').trim();
    const orderCtx = await getOrderPaymentCtx(order);
    if (!paymentId || !orderCtx || orderCtx.model !== 'SELLER_SPLIT' || !orderCtx.issuerPartnerId) {
      throw new Error('Contexto da subconta ou cobrança Asaas indisponível para concluir estorno automático.');
    }

    const sellerCtx: AsaasCtx = { apiKey: orderCtx.apiKey, baseUrl: orderCtx.baseUrl };
    const cancelReasonText = order.cancellation_reason || 'Estorno concluído automaticamente após aprovação da tarifa Pix no Asaas';

    // Pequena espera para o crédito interno refletir no saldo bruto exigido na subconta (até 3 × 1,5s)
    const payRes = await fetch(`${sellerCtx.baseUrl}/payments/${encodeURIComponent(paymentId)}`, {
      headers: { access_token: sellerCtx.apiKey, 'Content-Type': 'application/json' },
      cache: 'no-store'
    });
    const payObj = payRes.ok ? await payRes.json().catch(() => null) : null;
    if (payObj) {
      const value = round2(Number(payObj?.value || order?.charged_amount || 0));
      for (let i = 0; i < 3; i++) {
        const b = await getBalance(sellerCtx);
        if (b !== null && b >= value - 0.001) break;
        await sleep(1500);
      }
    }

    const r = await refundSellerSplitPayment({
      order,
      paymentId,
      sellerCtx,
      issuerPartnerId: orderCtx.issuerPartnerId,
      description: cancelReasonText,
      skipFeeCover: true
    });

    if (!r.ok) {
      await supabase
        .from('orders')
        .update({ asaas_refund_status: 'REFUND_FAILED' })
        .eq('id', orderId)
        .eq('asaas_refund_status', 'REFUND_IN_PROGRESS');
      lockReleased = true;

      // R85b: fecha o alerta anterior de autorização pendente (a transferência já virou DONE)
      await resolveRefundFeeAlertLogs(
        orderId,
        `Transferência ${transferId || realTransfer?.id || ref} aprovada (DONE), mas o estorno falhou: ${r.error || 'erro desconhecido'}.`
      );

      try {
        await supabase.from('incident_logs').insert({
          order_id: orderId,
          action_type: 'AUTO_REFUND_AFTER_FEE_FAILED',
          category: 'FINANCEIRO',
          title: 'Falha ao concluir estorno após aprovação da tarifa',
          severity: 'HIGH',
          status: 'OPEN',
          description: `Tarifa ${transferId || realTransfer?.id || ref} foi aprovada (DONE), mas o estorno da cobrança ${paymentId} falhou: ${r.error || 'erro desconhecido'}.`,
          metadata: { transferId: transferId || realTransfer?.id || null, paymentId, error: r.error || null }
        });
      } catch (_logErr) {}

      return { processed: true, outcome: 'REFUND_FAILED', error: r.error };
    }

    const finalRefundStatus = r.alreadyRefunded ? 'REFUNDED' : 'REFUND_REQUESTED';
    const nowIso = new Date().toISOString();

    await supabase
      .from('orders')
      .update({
        status: 'REFUNDED',
        cancellation_reason: cancelReasonText,
        asaas_refund_status: finalRefundStatus,
        asaas_charge_status: 'REFUNDED',
        cancelled_at: order.cancelled_at || nowIso
      })
      .eq('id', orderId);
    lockReleased = true;

    try {
      await supabase.from('splits').update({ status: 'REVERSED' }).eq('order_id', orderId);
    } catch (_e) {}

    try {
      await supabase
        .from('settlements')
        .update({ status: 'CANCELLED', last_error: 'Pedido REFUNDED após aprovação da tarifa de estorno' })
        .eq('order_id', orderId)
        .in('status', ['PENDING', 'FAILED', 'WAITING_ACCOUNT']);
    } catch (_e) {}

    // Registra histórico de estorno apenas se ainda não houver linha ativa para esta cobrança
    if (!r.alreadyRefunded) {
      try {
        const { data: existingHist } = await supabase
          .from('refund_history')
          .select('id, status')
          .eq('payment_id', paymentId);
        const hasActiveHist = (existingHist || []).some(
          (h: any) => !['REFUND_FAILED', 'FAILED', 'CANCELLED', 'ERROR'].includes(String(h?.status || '').toUpperCase())
        );
        if (!hasActiveHist) {
          await supabase.from('refund_history').insert({
            order_id: orderId,
            payment_id: paymentId,
            requested_value: r.refundedValue,
            asaas_refund_id: null,
            status: 'REFUND_REQUESTED',
            requested_by: order.cancelled_by || null
          });
        }
      } catch (_hisErr) {}
    }

    try {
      await supabase.from('order_status_history').insert({
        order_id: orderId,
        from_status: order.status || 'PAID',
        to_status: 'REFUNDED',
        actor_id: order.cancelled_by || null,
        actor_role: 'SYSTEM',
        reason: `${cancelReasonText} (concluído automaticamente após TRANSFER_DONE)`
      });
    } catch (_histErr) {}

    await resolveRefundFeeAlertLogs(orderId, `Estorno concluído automaticamente após TRANSFER_DONE (${transferId || ref}).`);

    // Sincroniza comprovante / E2E no pedido
    try {
      await sleep(1500);
      await syncOrderRefund(order, { ctx: sellerCtx, paymentId });
    } catch (_syncErr) {}

    // R85c: se a Conta Master adiantou o valor do split para cumprir a trava de saldo do Asaas,
    // devolve automaticamente o split revertido da subconta da loja para a Conta Master (nunca bloqueia o estorno).
    try {
      await returnAdvancedSplitToMaster({
        orderId,
        order,
        paymentId,
        sellerCtx,
        waitForCredit: true
      });
    } catch (retErr) {
      console.warn(`[SellerRefund] Aviso ao retornar split adiantado do pedido #${orderId.slice(0, 8)}:`, retErr);
    }

    console.log(`✅ [SellerRefund] Estorno do pedido #${orderId.slice(0, 8)} concluído automaticamente após TRANSFER_DONE (${transferId || ref}).`);
    return { processed: true, outcome: 'REFUND_COMPLETED', refundedValue: r.refundedValue };
  } catch (err: any) {
    if (!lockReleased) {
      try {
        await supabase
          .from('orders')
          .update({ asaas_refund_status: 'REFUND_FAILED' })
          .eq('id', orderId)
          .eq('asaas_refund_status', 'REFUND_IN_PROGRESS');
      } catch (_rbErr) {}
    }
    console.error(`[SellerRefund] Erro ao concluir estorno pós-TRANSFER_DONE para #${orderId}:`, err);
    return { processed: true, outcome: 'REFUND_FAILED', error: err?.message || 'Erro interno ao concluir estorno' };
  }
}

export interface RefundSplitReturnResult {
  ok: boolean;
  skipped?: boolean;
  alreadyReturned?: boolean;
  queuedForRetry?: boolean;
  transferId?: string | null;
  amount?: number;
  reason?: string;
  error?: string;
}

async function ensureRefundReturnPendingIncident(orderId: string, amount: number, reason: string, extra?: Record<string, any>) {
  try {
    const supabase = getSupabaseAdmin();
    const { data: openExisting } = await supabase
      .from('incident_logs')
      .select('id')
      .eq('order_id', orderId)
      .eq('action_type', 'REFUNDRETURN_PENDING')
      .eq('status', 'OPEN')
      .limit(1);

    if (openExisting && openExisting.length > 0) {
      await supabase
        .from('incident_logs')
        .update({
          description: `Retorno do split adiantado (R$ ${amount.toFixed(2)}) do pedido #${orderId.slice(0, 8)} pendente de retentativa: ${reason}`,
          metadata: { orderId, amount, lastReason: reason, ...(extra || {}) }
        })
        .eq('id', openExisting[0].id);
      return;
    }

    await supabase.from('incident_logs').insert({
      order_id: orderId,
      action_type: 'REFUNDRETURN_PENDING',
      category: 'FINANCEIRO',
      title: `Retorno de split adiantado pendente (R$ ${amount.toFixed(2)})`,
      severity: 'LOW',
      status: 'OPEN',
      description: `A Conta Master adiantou R$ ${amount.toFixed(2)} do split no estorno do pedido #${orderId.slice(0, 8)}, mas o retorno automático ainda não concluiu (${reason}). Será retentado automaticamente no cron.`,
      metadata: { orderId, amount, lastReason: reason, ...(extra || {}) }
    });
  } catch (err) {
    console.warn('[RefundReturn] Aviso ao gravar REFUNDRETURN_PENDING:', err);
  }
}

async function resolveRefundReturnPendingIncidents(orderId: string, resolutionNotes: string) {
  try {
    await getSupabaseAdmin()
      .from('incident_logs')
      .update({
        status: 'RESOLVED',
        resolved_at: new Date().toISOString(),
        resolution_notes: resolutionNotes
      })
      .eq('order_id', orderId)
      .eq('action_type', 'REFUNDRETURN_PENDING')
      .eq('status', 'OPEN');
  } catch (err) {
    console.warn('[RefundReturn] Aviso ao resolver REFUNDRETURN_PENDING:', err);
  }
}

/**
 * R85c: Retorna automaticamente da subconta da loja para a Conta Master o valor do split
 * adiantado pela Master para viabilizar o estorno integral no Asaas (`REFUNDRETURN_<orderId>`).
 *
 * Garantias:
 * - Só executa quando a cobrança já foi estornada E a Master efetivamente transferiu acima de `feeCap`.
 * - Valor exato = min(split devolvido pelo Asaas, masterDoneTotal - feeCap).
 * - Idempotente por `externalReference = REFUNDRETURN_<orderId>` na subconta da loja (nunca duplica).
 * - Só transfere se houver saldo suficiente na subconta da loja.
 * - Se falhar, NUNCA bloqueia o estorno: registra `REFUNDRETURN_PENDING` em `incident_logs` para o cron retentar.
 */
export async function returnAdvancedSplitToMaster(params: {
  orderId: string;
  order?: any;
  paymentId?: string | null;
  sellerCtx?: AsaasCtx | null;
  waitForCredit?: boolean;
}): Promise<RefundSplitReturnResult> {
  const { orderId, waitForCredit = false } = params;
  if (!orderId || !UUID_RE.test(orderId)) {
    return { ok: false, skipped: true, reason: 'INVALID_ORDER_ID' };
  }

  const supabase = getSupabaseAdmin();
  const order = params.order || (await supabase.from('orders').select('*').eq('id', orderId).maybeSingle()).data;
  if (!order) {
    return { ok: false, skipped: true, reason: 'ORDER_NOT_FOUND' };
  }

  const root = await getRootCtx();
  if (!root) {
    return { ok: false, skipped: true, reason: 'ROOT_CTX_UNAVAILABLE' };
  }

  // 1. Confirma quanto a Conta Master realmente adiantou (DONE) para este pedido
  const masterCovers = await findRefundFeeTransfers(root, orderId);
  if (!masterCovers.ok) {
    return { ok: false, skipped: true, reason: 'MASTER_LOOKUP_FAILED', error: masterCovers.error };
  }

  const feeCap = round2(Number(order?.pricing_snapshot?.asaasPixFeeFixed ?? 0.99));
  const masterExcessOverFee = round2(masterCovers.doneTotal - feeCap);
  if (masterExcessOverFee <= 0.005) {
    // A Master não adiantou valor de split (ou só cobriu a tarifa Pix): nada a retornar
    return { ok: true, skipped: true, reason: 'MASTER_DID_NOT_ADVANCE_SPLIT' };
  }

  // 2. Obtém contexto da subconta da loja e cobrança no Asaas
  const paymentId = String(params.paymentId || order.asaas_payment_id || '').trim();
  let sellerCtx = params.sellerCtx || null;
  if (!sellerCtx) {
    const orderCtx = await getOrderPaymentCtx(order);
    if (orderCtx && orderCtx.model === 'SELLER_SPLIT') {
      sellerCtx = { apiKey: orderCtx.apiKey, baseUrl: orderCtx.baseUrl };
    }
  }
  if (!paymentId || !sellerCtx) {
    await ensureRefundReturnPendingIncident(orderId, masterExcessOverFee, 'Contexto da subconta/cobrança indisponível');
    return { ok: false, queuedForRetry: true, amount: masterExcessOverFee, reason: 'SELLER_CTX_UNAVAILABLE' };
  }

  const masterWalletId = await getMasterWalletId(root);
  if (!masterWalletId) {
    await ensureRefundReturnPendingIncident(orderId, masterExcessOverFee, 'walletId da Conta Master indisponível');
    return { ok: false, queuedForRetry: true, amount: masterExcessOverFee, reason: 'MASTER_WALLET_UNAVAILABLE' };
  }

  // 3. Confirma na subconta que o estorno concluiu e qual valor de split foi devolvido à loja
  let payObj: any = null;
  try {
    const payRes = await fetch(`${sellerCtx.baseUrl}/payments/${encodeURIComponent(paymentId)}`, {
      headers: { access_token: sellerCtx.apiKey, 'Content-Type': 'application/json' },
      cache: 'no-store'
    });
    if (payRes.ok) payObj = await payRes.json().catch(() => null);
  } catch (_e) {}

  const payStatus = String(payObj?.status || '').toUpperCase();
  if (!['REFUNDED', 'REFUND_REQUESTED', 'REFUND_IN_PROGRESS'].includes(payStatus)) {
    return { ok: false, skipped: true, reason: `PAYMENT_NOT_REFUNDED_${payStatus || 'UNKNOWN'}` };
  }

  const splits: any[] = Array.isArray(payObj?.split) ? payObj.split : [];
  const masterSplits = splits.filter((s) => {
    const st = String(s?.status || '').toUpperCase();
    const w = String(s?.walletId || '').trim();
    return (st === 'REFUNDED' || st === 'DONE') && (!w || w === masterWalletId);
  });
  const refundedMasterSplits = masterSplits.filter((s) => String(s?.status || '').toUpperCase() === 'REFUNDED');
  const splitSumSource = refundedMasterSplits.length > 0 ? refundedMasterSplits : masterSplits;
  const splitReturnedSum = round2(
    splitSumSource.reduce((acc, s) => acc + round2(Number(s?.totalValue ?? s?.fixedValue ?? 0)), 0)
  );

  // Só retorna quando o split de fato foi revertido (status REFUNDED) ou, se recém-estornado, aguarda 1 checagem extra
  let confirmedSplitReturned = refundedMasterSplits.length > 0;
  if (!confirmedSplitReturned && waitForCredit) {
    await sleep(2000);
    try {
      const payRes2 = await fetch(`${sellerCtx.baseUrl}/payments/${encodeURIComponent(paymentId)}`, {
        headers: { access_token: sellerCtx.apiKey, 'Content-Type': 'application/json' },
        cache: 'no-store'
      });
      if (payRes2.ok) {
        const payObj2 = await payRes2.json().catch(() => null);
        const sp2: any[] = Array.isArray(payObj2?.split) ? payObj2.split : [];
        confirmedSplitReturned = sp2.some(
          (s) =>
            String(s?.status || '').toUpperCase() === 'REFUNDED' &&
            (!s?.walletId || String(s.walletId).trim() === masterWalletId)
        );
      }
    } catch (_e) {}
  }

  const returnAmount = round2(Math.min(splitReturnedSum, masterExcessOverFee));
  if (returnAmount <= 0.005) {
    return { ok: true, skipped: true, reason: 'NO_SPLIT_AMOUNT_TO_RETURN' };
  }
  if (!confirmedSplitReturned) {
    await ensureRefundReturnPendingIncident(orderId, returnAmount, 'Split ainda não constava como REFUNDED no Asaas');
    return { ok: false, queuedForRetry: true, amount: returnAmount, reason: 'SPLIT_NOT_YET_REFUNDED' };
  }

  // 4. Idempotência estrita na subconta da loja (`REFUNDRETURN_<orderId>`)
  const returnRef = `REFUNDRETURN_${orderId}`;
  const existing = await findTransferByExternalRef(sellerCtx.baseUrl, sellerCtx.apiKey, returnRef);
  if (!existing.ok) {
    await ensureRefundReturnPendingIncident(orderId, returnAmount, `Falha ao verificar idempotência: ${existing.error}`);
    return { ok: false, queuedForRetry: true, amount: returnAmount, error: existing.error };
  }

  if (existing.transfer) {
    const existingId = existing.transfer.id ? String(existing.transfer.id) : null;
    const existingVal = round2(Number(existing.transfer.value || returnAmount));
    await resolveRefundReturnPendingIncidents(
      orderId,
      `Retorno do split já existente no Asaas (${existingId || returnRef}, status=${existing.transfer.status}).`
    );
    return {
      ok: true,
      alreadyReturned: true,
      transferId: existingId,
      amount: existingVal,
      reason: `ALREADY_EXISTS_${String(existing.transfer.status || '').toUpperCase()}`
    };
  }

  // 5. Confere saldo disponível na subconta da loja (aguarda brevemente o crédito do split se recém-estornado)
  let balance: number | null = await getBalance(sellerCtx);
  if (waitForCredit && (balance === null || balance < returnAmount - 0.001)) {
    for (let i = 0; i < 4; i++) {
      await sleep(1500);
      balance = await getBalance(sellerCtx);
      if (balance !== null && balance >= returnAmount - 0.001) break;
    }
  }

  if (balance === null || balance < returnAmount - 0.001) {
    const reason =
      balance === null
        ? 'Não foi possível consultar saldo da subconta da loja'
        : `Saldo da subconta (R$ ${balance.toFixed(2)}) menor que o split a retornar (R$ ${returnAmount.toFixed(2)})`;
    await ensureRefundReturnPendingIncident(orderId, returnAmount, reason, { balance });
    return { ok: false, queuedForRetry: true, amount: returnAmount, reason: 'INSUFFICIENT_BALANCE', error: reason };
  }

  // 6. Dispara a transferência interna da subconta da loja → Conta Master
  try {
    const trRes = await fetch(`${sellerCtx.baseUrl}/transfers`, {
      method: 'POST',
      headers: { access_token: sellerCtx.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        value: returnAmount,
        walletId: masterWalletId,
        externalReference: returnRef,
        description: `AçaíFood: retorno do split adiantado no estorno do pedido #${orderId.substring(0, 8)}`
      })
    });
    const trData = await trRes.json().catch(() => ({}));
    if (!trRes.ok || trData?.errors || isTransferFailed(trData?.status)) {
      const errMsg = isTransferFailed(trData?.status)
        ? trData?.failReason || `Transferência ${String(trData?.status).toLowerCase()} no Asaas`
        : describeAsaasError(trData, trRes.status);
      await ensureRefundReturnPendingIncident(orderId, returnAmount, errMsg, { httpStatus: trRes.status });
      return { ok: false, queuedForRetry: true, amount: returnAmount, error: errMsg };
    }

    const transferId = trData?.id ? String(trData.id) : null;
    await resolveRefundReturnPendingIncidents(
      orderId,
      `Split adiantado (R$ ${returnAmount.toFixed(2)}) devolvido à Conta Master via transferência ${transferId || returnRef}.`
    );

    try {
      await supabase.from('incident_logs').insert({
        order_id: orderId,
        action_type: 'REFUNDRETURN_COMPLETED',
        category: 'FINANCEIRO',
        title: `Split adiantado retornado à Conta Master (R$ ${returnAmount.toFixed(2)})`,
        severity: 'LOW',
        status: 'RESOLVED',
        resolved_at: new Date().toISOString(),
        resolution_notes: `Transferência ${transferId || returnRef} criada com status ${trData?.status || 'PENDING'}.`,
        description: `Subconta da loja devolveu R$ ${returnAmount.toFixed(2)} à Conta Master após estorno integral do pedido #${orderId.slice(0, 8)} (ID: ${transferId || returnRef}).`,
        metadata: {
          orderId,
          paymentId,
          transferId,
          externalReference: returnRef,
          amount: returnAmount,
          status: trData?.status || null,
          masterWalletId
        }
      });
    } catch (_logErr) {}

    console.log(
      `✅ [RefundReturn] Split adiantado de R$ ${returnAmount.toFixed(2)} do pedido #${orderId.slice(0, 8)} retornado à Conta Master (transferId=${transferId || returnRef}).`
    );
    return { ok: true, transferId, amount: returnAmount };
  } catch (err: any) {
    const errMsg = err?.message || 'Erro de rede ao retornar split adiantado';
    await ensureRefundReturnPendingIncident(orderId, returnAmount, errMsg);
    return { ok: false, queuedForRetry: true, amount: returnAmount, error: errMsg };
  }
}

/**
 * R85c: Retenta automaticamente no cron `/api/settlements/process` eventuais retornos
 * de split adiantado marcados como `REFUNDRETURN_PENDING` (`OPEN`) em `incident_logs`.
 */
export async function retryPendingRefundSplitReturns(): Promise<{ checked: number; returned: number; failed: number }> {
  const supabase = getSupabaseAdmin();
  const { data: rows } = await supabase
    .from('incident_logs')
    .select('order_id')
    .eq('action_type', 'REFUNDRETURN_PENDING')
    .eq('status', 'OPEN')
    .not('order_id', 'is', null)
    .order('created_at', { ascending: true })
    .limit(30);

  const orderIds = Array.from(new Set((rows || []).map((r: any) => String(r.order_id || '')).filter((id) => UUID_RE.test(id))));
  if (orderIds.length === 0) return { checked: 0, returned: 0, failed: 0 };

  let returned = 0;
  let failed = 0;
  for (const orderId of orderIds) {
    const res = await returnAdvancedSplitToMaster({ orderId, waitForCredit: false });
    if (res.ok && !res.skipped) returned++;
    else if (!res.ok && !res.skipped) failed++;
  }
  return { checked: orderIds.length, returned, failed };
}
