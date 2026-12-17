import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getAsaasApiKey, getAsaasBaseUrl } from '@/lib/asaasConfig';
import {
  findTransferByExternalRef,
  getTransferById,
  isTransferDone,
  isTransferFailed,
  describeAsaasError
} from '@/lib/asaasTransferLookup';
import { snapshotModel, getPartnerCtx } from '@/lib/paymentAccount';
import { creditAffiliateCommission } from '@/lib/affiliateCommission';

/**
 * Repasses pós-entrega (modelo BaaS):
 * - O cliente paga 100% na conta Master.
 * - Com o PIN de entrega validado (pedido RECEIVED), a parte da loja e a parte da moto
 *   saem da Master para a subconta de cada um por transferência interna (POST /transfers + walletId).
 * - Cada repasse é uma linha em `settlements` (única por pedido + papel). O id dessa linha é a
 *   externalReference da transferência no Asaas, o que impede enviar o mesmo repasse duas vezes.
 * - `orders.payout_seller_done` / `payout_driver_done` só viram true quando o Asaas confirma o repasse.
 */

export const DELIVERED_STATUSES = ['RECEIVED', 'received', 'entregue', 'concluido', 'CONCLUIDO', 'ARQUIVADO', 'arquivado', 'COMPLETED', 'completed'];
const MAX_ATTEMPTS = 5;
// Repasse "PROCESSING" sem id do Asaas e sem transferência localizada volta para a fila depois disso
const STALE_PROCESSING_MS = 15 * 60 * 1000;

type Role = 'seller' | 'driver';

export interface SettleOrderResult {
  orderId: string;
  sellerTransferred?: boolean;
  sellerAmount?: number;
  sellerTransferId?: string;
  sellerError?: string;
  driverTransferred?: boolean;
  driverAmount?: number;
  driverTransferId?: string;
  driverError?: string;
}

export interface SettlementExecResult {
  settlementId: string;
  status: 'DONE' | 'PROCESSING' | 'PENDING' | 'FAILED' | 'WAITING_ACCOUNT' | 'SKIPPED';
  transferId?: string;
  error?: string;
}

interface AsaasCtx {
  apiKey: string;
  baseUrl: string;
}

/**
 * Conta de onde sai o repasse do pedido:
 * - modelo antigo (ROOT): conta raiz;
 * - modelo novo (SELLER_SPLIT): subconta da loja, que recebeu venda + frete e paga a corrida da moto.
 */
async function resolveSourceCtx(orderId: string, fallback?: AsaasCtx | null): Promise<AsaasCtx | null> {
  const supabase = getSupabaseAdmin();
  const { data: order } = await supabase.from('orders').select('id, pricing_snapshot').eq('id', orderId).maybeSingle();
  const { model, issuerPartnerId } = snapshotModel(order);
  if (model === 'SELLER_SPLIT' && issuerPartnerId) {
    return getPartnerCtx(issuerPartnerId);
  }
  return fallback || (await getMasterCtx());
}

async function isSellerSplitOrder(orderId: string): Promise<boolean> {
  const { data: order } = await getSupabaseAdmin().from('orders').select('id, pricing_snapshot').eq('id', orderId).maybeSingle();
  return snapshotModel(order).model === 'SELLER_SPLIT';
}

async function closeSellerNotApplicable(settlementId: string, orderId: string) {
  const nowIso = new Date().toISOString();
  await getSupabaseAdmin().from('settlements').update({
    status: 'DONE',
    amount: 0,
    last_error: 'Não aplicável: no modelo novo a loja recebe venda + frete no próprio pagamento',
    transferred_at: nowIso,
    updated_at: nowIso
  }).eq('id', settlementId);
  await markOrderRoleDone(orderId, 'seller');
}

async function getMasterCtx(): Promise<AsaasCtx | null> {
  const apiKey = await getAsaasApiKey();
  if (!apiKey) return null;
  return { apiKey, baseUrl: getAsaasBaseUrl(apiKey) };
}

export async function isSettlementsEnabled(): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from('platform_settings')
    .select('settlements_enabled')
    .is('key', null)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  return data?.settlements_enabled !== false;
}

function roleFlag(role: Role) {
  return role === 'driver' ? 'payout_driver_done' : 'payout_seller_done';
}

async function markOrderRoleDone(orderId: string, role: Role) {
  const supabase = getSupabaseAdmin();
  await supabase.from('orders').update({ [roleFlag(role)]: true }).eq('id', orderId);
}

async function markOrderRolePending(orderId: string, role: Role) {
  const supabase = getSupabaseAdmin();
  await supabase.from('orders').update({ [roleFlag(role)]: false }).eq('id', orderId);
}

async function loadPartnerAccount(partnerId: string) {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from('users')
    .select('id, asaas_wallet_id, asaas_account_status')
    .eq('id', partnerId)
    .maybeSingle();
  const walletId = String(data?.asaas_wallet_id || '').trim();
  const approved = data?.asaas_account_status === 'APPROVED';
  return { walletId, approved };
}

/**
 * Executa (ou confirma) a transferência de UMA linha de settlements.
 * Nunca envia sem antes travar a linha e procurar no Asaas uma transferência com a mesma referência.
 */
export async function executeSettlementTransfer(settlementId: string, ctxIn?: AsaasCtx | null): Promise<SettlementExecResult> {
  const supabase = getSupabaseAdmin();

  // 1. Trava atômica: só uma execução por vez pega a linha
  const { data: row, error: lockErr } = await supabase
    .from('settlements')
    .update({ status: 'PROCESSING', updated_at: new Date().toISOString() })
    .eq('id', settlementId)
    .in('status', ['PENDING', 'FAILED', 'WAITING_ACCOUNT'])
    .lt('attempts', MAX_ATTEMPTS)
    .select('id, order_id, partner_id, role, amount, attempts, created_at')
    .maybeSingle();

  if (lockErr || !row) {
    const { data: current } = await supabase.from('settlements').select('status, asaas_transfer_id').eq('id', settlementId).maybeSingle();
    return {
      settlementId,
      status: (current?.status as any) || 'SKIPPED',
      transferId: current?.asaas_transfer_id || undefined,
      error: lockErr?.message
    };
  }

  const role = row.role as Role;
  const amount = Number(row.amount || 0);
  const attempts = Number(row.attempts || 0);

  // R79 (AL-05 & AL-06): nunca transferir para pedido cancelado/estornado ou conciliado manualmente fora do Asaas
  const { data: orderGuard } = await supabase
    .from('orders')
    .select('status, payment_reconciled_manually')
    .eq('id', row.order_id)
    .maybeSingle();

  const orderStatusUpper = String(orderGuard?.status || '').toUpperCase();
  if (['CANCELLED', 'CANCELADO', 'REFUNDED'].includes(orderStatusUpper)) {
    await supabase
      .from('settlements')
      .update({ status: 'CANCELLED', last_error: `Pedido ${orderStatusUpper} — repasse cancelado`, updated_at: new Date().toISOString() })
      .eq('id', settlementId);
    return { settlementId, status: 'SKIPPED', error: `Pedido ${orderStatusUpper}` };
  }
  if (orderGuard?.payment_reconciled_manually === true) {
    await supabase
      .from('settlements')
      .update({ status: 'CANCELLED', last_error: 'Pagamento conciliado manualmente fora do Asaas — repasse deve ser manual', updated_at: new Date().toISOString() })
      .eq('id', settlementId);
    return { settlementId, status: 'SKIPPED', error: 'Pedido conciliado manualmente fora do Asaas' };
  }

  // Modelo novo: a loja recebeu venda + frete no próprio pagamento. A linha "seller" criada pelo
  // gatilho do banco não é um repasse: fecha sem transferir (evita transferência da loja para ela mesma).
  if (role === 'seller' && (await isSellerSplitOrder(row.order_id))) {
    await closeSellerNotApplicable(settlementId, row.order_id);
    return { settlementId, status: 'DONE', error: 'Não aplicável: loja recebeu no pagamento' };
  }

  const ctx = await resolveSourceCtx(row.order_id, ctxIn);
  if (!ctx) {
    await supabase.from('settlements').update({ status: 'PENDING', last_error: 'Chave Asaas da conta de origem indisponível', updated_at: new Date().toISOString() }).eq('id', settlementId);
    return { settlementId, status: 'PENDING', error: 'Chave Asaas da conta de origem indisponível' };
  }

  if (!(amount > 0)) {
    await supabase.from('settlements').update({ status: 'DONE', last_error: 'Valor zero dispensado', updated_at: new Date().toISOString() }).eq('id', settlementId);
    await markOrderRoleDone(row.order_id, role);
    return { settlementId, status: 'DONE' };
  }

  // 2. Conta do parceiro precisa estar aprovada no Asaas
  const acct = await loadPartnerAccount(row.partner_id);
  if (!acct.walletId || !acct.approved) {
    const reason = !acct.walletId ? 'Parceiro sem subconta Asaas vinculada' : 'Subconta Asaas aguardando aprovação (status deve ser APPROVED)';
    await supabase.from('settlements').update({ status: 'WAITING_ACCOUNT', last_error: reason, updated_at: new Date().toISOString() }).eq('id', settlementId);
    return { settlementId, status: 'WAITING_ACCOUNT', error: reason };
  }

  // 3. Idempotência: a referência é o id da linha
  const lookup = await findTransferByExternalRef(ctx.baseUrl, ctx.apiKey, settlementId, row.created_at);
  if (!lookup.ok) {
    // Não dá para garantir que não houve envio anterior: devolve para a fila sem gastar tentativa
    await supabase.from('settlements').update({ status: 'PENDING', last_error: `Verificação no Asaas indisponível: ${lookup.error}`, updated_at: new Date().toISOString() }).eq('id', settlementId);
    return { settlementId, status: 'PENDING', error: lookup.error };
  }

  let transfer = lookup.transfer;

  // 4. Enviar somente se não existir transferência ativa com essa referência
  if (!transfer) {
    let res: Response;
    let data: any = null;
    try {
      res = await fetch(`${ctx.baseUrl}/transfers`, {
        method: 'POST',
        headers: { access_token: ctx.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          value: amount,
          walletId: acct.walletId,
          externalReference: settlementId,
          description: `Repasse AçaíFood Pedido #${String(row.order_id).substring(0, 8)} (${role === 'driver' ? 'Moto' : 'Loja'})`
        })
      });
      data = await res.json().catch(() => null);
    } catch (netErr: any) {
      // Resposta perdida: o Asaas pode ter aceitado. Fica PROCESSING e a reconciliação confirma pela referência.
      await supabase.from('settlements').update({
        status: 'PROCESSING',
        wallet_id: acct.walletId,
        last_error: `A confirmar no Asaas: ${netErr?.message || 'falha de rede'}`,
        updated_at: new Date().toISOString()
      }).eq('id', settlementId);
      return { settlementId, status: 'PROCESSING', error: netErr?.message };
    }

    if (!res.ok || !data?.id) {
      const errMsg = describeAsaasError(data, res.status);
      if (/saldo/i.test(errMsg) && /(insuficiente|dispon)/i.test(errMsg)) {
        // Conta de origem sem saldo (ex.: loja sacou antes): fica na fila sem gastar tentativa
        await supabase.from('settlements').update({
          status: 'PENDING',
          last_error: `Aguardando saldo na conta de origem: ${errMsg}`,
          updated_at: new Date().toISOString()
        }).eq('id', settlementId);
        return { settlementId, status: 'PENDING', error: errMsg };
      }
      const next = attempts + 1;
      const nextStatus = next >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING';
      await supabase.from('settlements').update({
        status: nextStatus,
        attempts: next,
        last_error: errMsg,
        updated_at: new Date().toISOString()
      }).eq('id', settlementId);
      return { settlementId, status: nextStatus, error: errMsg };
    }
    transfer = data;
  }

  return applyTransferState(settlementId, row.order_id, role, transfer, acct.walletId);
}

async function applyTransferState(
  settlementId: string,
  orderId: string,
  role: Role,
  transfer: any,
  walletId?: string
): Promise<SettlementExecResult> {
  const supabase = getSupabaseAdmin();
  const nowIso = new Date().toISOString();
  const transferId = String(transfer?.id || '');

  if (isTransferDone(transfer?.status)) {
    await supabase.from('settlements').update({
      status: 'DONE',
      asaas_transfer_id: transferId,
      ...(walletId ? { wallet_id: walletId } : {}),
      transferred_at: nowIso,
      last_error: null,
      updated_at: nowIso
    }).eq('id', settlementId);
    await markOrderRoleDone(orderId, role);
    return { settlementId, status: 'DONE', transferId };
  }

  if (isTransferFailed(transfer?.status)) {
    const { data: cur } = await supabase.from('settlements').select('attempts').eq('id', settlementId).maybeSingle();
    const next = Number(cur?.attempts || 0) + 1;
    const nextStatus = next >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING';
    const reason = transfer?.failReason || `Transferência ${String(transfer?.status).toLowerCase()} no Asaas`;
    await supabase.from('settlements').update({
      status: nextStatus,
      attempts: next,
      asaas_transfer_id: null,
      last_error: reason,
      updated_at: nowIso
    }).eq('id', settlementId);
    // R84: garante que payout_*_done reflita o estado real (não pago) quando a transferência falha/cancela
    await markOrderRolePending(orderId, role);
    return { settlementId, status: nextStatus, error: reason };
  }

  // Aceita pelo Asaas mas ainda não concluída
  await supabase.from('settlements').update({
    status: 'PROCESSING',
    asaas_transfer_id: transferId || null,
    ...(walletId ? { wallet_id: walletId } : {}),
    last_error: null,
    updated_at: nowIso
  }).eq('id', settlementId);
  return { settlementId, status: 'PROCESSING', transferId };
}

/**
 * Confirma no Asaas um repasse que está em PROCESSING.
 */
export async function reconcileSettlement(settlementId: string, ctxIn?: AsaasCtx | null): Promise<SettlementExecResult> {
  const supabase = getSupabaseAdmin();

  const { data: row } = await supabase
    .from('settlements')
    .select('id, order_id, role, status, asaas_transfer_id, created_at, updated_at')
    .eq('id', settlementId)
    .maybeSingle();
  if (!row) return { settlementId, status: 'SKIPPED', error: 'Repasse não encontrado' };
  if (row.status !== 'PROCESSING') return { settlementId, status: row.status as any, transferId: row.asaas_transfer_id || undefined };

  const role = row.role as Role;
  const ctx = await resolveSourceCtx(row.order_id, ctxIn);
  if (!ctx) return { settlementId, status: 'PROCESSING', error: 'Chave Asaas da conta de origem indisponível' };

  if (row.asaas_transfer_id) {
    const res = await getTransferById(ctx.baseUrl, ctx.apiKey, row.asaas_transfer_id);
    if (!res.ok || !res.transfer) return { settlementId, status: 'PROCESSING', error: res.error };
    return applyTransferState(settlementId, row.order_id, role, res.transfer);
  }

  const lookup = await findTransferByExternalRef(ctx.baseUrl, ctx.apiKey, settlementId, row.created_at);
  if (!lookup.ok) return { settlementId, status: 'PROCESSING', error: lookup.error };
  if (lookup.transfer) return applyTransferState(settlementId, row.order_id, role, lookup.transfer);

  // Nenhuma transferência com essa referência: só devolve para a fila depois de um tempo,
  // para não competir com uma execução que ainda esteja em andamento.
  const updatedAt = new Date(row.updated_at || row.created_at || 0).getTime();
  if (Date.now() - updatedAt > STALE_PROCESSING_MS) {
    await supabase.from('settlements').update({
      status: 'PENDING',
      last_error: 'Transferência não localizada no Asaas; reenfileirado',
      updated_at: new Date().toISOString()
    }).eq('id', settlementId).eq('status', 'PROCESSING');
    return { settlementId, status: 'PENDING' };
  }
  return { settlementId, status: 'PROCESSING' };
}

/**
 * Valor líquido do papel no pedido. Nunca usa o subtotal bruto como fallback
 * (isso pagaria a taxa da plataforma ao parceiro).
 */
function resolveRoleAmount(order: any, role: Role): number | null {
  const direct = role === 'driver' ? order.driver_payout_amount : order.seller_payout_amount;
  if (direct !== null && direct !== undefined && !isNaN(Number(direct))) return Number(direct);
  const snap = order.pricing_snapshot || {};
  const fromSnap = role === 'driver' ? snap.netDriverPayout : snap.netSellerPayout;
  if (fromSnap !== null && fromSnap !== undefined && !isNaN(Number(fromSnap))) return Number(fromSnap);
  return null;
}

async function ensureSettlementRow(orderId: string, partnerId: string, role: Role, amount: number) {
  const supabase = getSupabaseAdmin();
  const { data: existing } = await supabase
    .from('settlements')
    .select('id, status, asaas_transfer_id')
    .eq('order_id', orderId)
    .eq('role', role)
    .maybeSingle();
  if (existing) return existing;

  const { data: created } = await supabase
    .from('settlements')
    .insert({ order_id: orderId, partner_id: partnerId, role, amount, status: 'PENDING' })
    .select('id, status, asaas_transfer_id')
    .maybeSingle();
  if (created) return created;

  // Outra execução criou a linha ao mesmo tempo (UNIQUE order_id + role)
  const { data: again } = await supabase
    .from('settlements')
    .select('id, status, asaas_transfer_id')
    .eq('order_id', orderId)
    .eq('role', role)
    .maybeSingle();
  return again || null;
}

async function findSettlementRow(orderId: string, role: Role) {
  const { data } = await getSupabaseAdmin()
    .from('settlements')
    .select('id, status, asaas_transfer_id, amount')
    .eq('order_id', orderId)
    .eq('role', role)
    .maybeSingle();
  return data || null;
}

/**
 * A fonte da verdade do repasse é a linha em settlements (não a flag payout_*_done:
 * o gatilho do banco marca a flag quando CRIA a linha, antes de qualquer transferência).
 */
async function settleRole(order: any, role: Role, partnerId: string, ctx: AsaasCtx): Promise<{ done: boolean; amount?: number; transferId?: string; error?: string }> {
  const flagDone = role === 'driver' ? !!order.payout_driver_done : !!order.payout_seller_done;
  let row: any = await findSettlementRow(order.id, role);

  if (!row) {
    // Sem linha e com flag marcada: pedido antigo já pago pelo fluxo anterior
    if (flagDone) return { done: true };
    const amount = resolveRoleAmount(order, role);
    if (amount === null) return { done: false, error: 'Pedido sem valor de repasse calculado' };
    if (amount <= 0) {
      await markOrderRoleDone(order.id, role);
      return { done: true, amount: 0 };
    }
    row = await ensureSettlementRow(order.id, partnerId, role, amount);
    if (!row) return { done: false, error: 'Não foi possível registrar o repasse' };
  }

  if (row.status === 'DONE') {
    await markOrderRoleDone(order.id, role);
    return { done: true, amount: Number(row.amount || 0), transferId: row.asaas_transfer_id || undefined };
  }

  const res = row.status === 'PROCESSING'
    ? await reconcileSettlement(row.id, ctx)
    : await executeSettlementTransfer(row.id, ctx);

  return {
    done: res.status === 'DONE',
    amount: Number(row.amount || 0),
    transferId: res.transferId,
    error: res.status === 'DONE' ? undefined : (res.error || `Repasse em ${res.status}`)
  };
}

/**
 * Liquida a parte da loja e da moto de um pedido entregue.
 */
export async function settleOrderPayouts(orderId: string): Promise<SettleOrderResult> {
  const supabase = getSupabaseAdmin();
  const result: SettleOrderResult = { orderId };

  try {
    const ctx = await getMasterCtx();
    if (!ctx) return { orderId, sellerError: 'ASAAS_API_KEY não configurada' };

    const { data: order, error: oErr } = await supabase
      .from('orders')
      .select('id, status, payment_reconciled_manually, seller_storefront_id, driver_id, self_delivery, seller_payout_amount, driver_payout_amount, pricing_snapshot, payout_seller_done, payout_driver_done')
      .eq('id', orderId)
      .maybeSingle();

    if (oErr || !order) return { orderId, sellerError: 'Pedido não encontrado' };

    if (!DELIVERED_STATUSES.includes(String(order.status || '').trim())) {
      return result; // Ainda não entregue: repasse só após o PIN de entrega
    }

    // R79 (AL-06): pagamento conciliado manualmente fora do Asaas não gera transferência automática no Asaas
    if ((order as any).payment_reconciled_manually === true) {
      return result;
    }

    // Modelo novo: a loja já recebeu venda + frete na própria subconta no pagamento.
    // Não há repasse para ela; só a corrida da moto sai da subconta da loja.
    const isSellerSplit = snapshotModel(order).model === 'SELLER_SPLIT';
    if (isSellerSplit) {
      const sellerRow = await findSettlementRow(order.id, 'seller');
      if (sellerRow && sellerRow.status !== 'DONE') {
        await closeSellerNotApplicable(sellerRow.id, order.id);
      } else if (!order.payout_seller_done) {
        await markOrderRoleDone(order.id, 'seller');
      }
      result.sellerTransferred = true;
      result.sellerAmount = 0;
    }

    // Loja / Batedeira / Fornecedor (modelo antigo)
    if (!isSellerSplit && order.seller_storefront_id) {
      const { data: sf } = await supabase.from('storefronts').select('partner_id').eq('id', order.seller_storefront_id).maybeSingle();
      const sellerId = sf?.partner_id || null;
      if (sellerId) {
        const r = await settleRole(order, 'seller', sellerId, ctx);
        result.sellerTransferred = r.done;
        result.sellerAmount = r.amount;
        result.sellerTransferId = r.transferId;
        result.sellerError = r.error;
      } else {
        result.sellerError = 'Loja do pedido sem parceiro vinculado';
      }
    }

    // Moto / Motorista (modelo novo: sai da subconta da loja; antigo: da conta raiz)
    // R39 (4.3): em self_delivery = true não há repasse de motorista
    if (order.driver_id && !(order as any).self_delivery) {
      const r = await settleRole(order, 'driver', order.driver_id, ctx);
      result.driverTransferred = r.done;
      result.driverAmount = r.amount;
      result.driverTransferId = r.transferId;
      result.driverError = r.error;
    }

    // R56: Crédito de comissão para parceiro afiliado (se houver indicação do comprador)
    try {
      await creditAffiliateCommission(orderId, supabase);
    } catch (affErr) {
      console.warn(`[orderSettlements] Falha ao creditar comissão de afiliado para pedido ${orderId}:`, affErr);
    }

    return result;
  } catch (error: any) {
    console.error(`[orderSettlements] Exceção ao liquidar pedido ${orderId}:`, error);
    return { orderId, sellerError: error?.message || 'Erro interno' };
  }
}

/**
 * Antes de um saque: empurra para a subconta os pedidos entregues deste parceiro que ainda não foram repassados.
 */
export async function settlePendingOrdersForPartner(partnerId: string, isDriver: boolean): Promise<SettleOrderResult[]> {
  const supabase = getSupabaseAdmin();
  const results: SettleOrderResult[] = [];
  try {
    if (!(await isSettlementsEnabled())) return results;

    let orderIds: string[] = [];
    if (isDriver) {
      const { data } = await supabase
        .from('orders')
        .select('id')
        .eq('driver_id', partnerId)
        .in('status', DELIVERED_STATUSES)
        .or('payout_driver_done.eq.false,payout_driver_done.is.null')
        .limit(30);
      orderIds = (data || []).map((o: any) => o.id);
    } else {
      const { data: sfs } = await supabase.from('storefronts').select('id').eq('partner_id', partnerId);
      const sfIds = (sfs || []).map((s: any) => s.id);
      if (sfIds.length > 0) {
        const { data } = await supabase
          .from('orders')
          .select('id')
          .in('seller_storefront_id', sfIds)
          .in('status', DELIVERED_STATUSES)
          .or('payout_seller_done.eq.false,payout_seller_done.is.null')
          .limit(30);
        orderIds = (data || []).map((o: any) => o.id);
      }
    }

    // Repasses na fila (linhas criadas pelo gatilho do banco no PIN, com a flag já marcada)
    const queueStatuses = ['PENDING', 'FAILED', 'WAITING_ACCOUNT', 'PROCESSING'];
    const { data: ownRows } = await supabase
      .from('settlements')
      .select('order_id')
      .eq('partner_id', partnerId)
      .in('status', queueStatuses)
      .limit(50);
    for (const r of ownRows || []) orderIds.push(r.order_id);

    if (!isDriver) {
      // Loja no modelo novo: corridas que ela ainda deve às motos saem antes de qualquer saque dela
      const { data: sfs2 } = await supabase.from('storefronts').select('id').eq('partner_id', partnerId);
      const sfIds2 = (sfs2 || []).map((x: any) => x.id);
      if (sfIds2.length > 0) {
        const { data: splitOrders } = await supabase
          .from('orders')
          .select('id')
          .in('seller_storefront_id', sfIds2)
          .in('status', DELIVERED_STATUSES)
          .eq('pricing_snapshot->>paymentModel', 'SELLER_SPLIT')
          .order('created_at', { ascending: false })
          .limit(50);
        const splitIds = (splitOrders || []).map((o: any) => o.id);
        if (splitIds.length > 0) {
          const { data: rideRows } = await supabase
            .from('settlements')
            .select('order_id')
            .in('order_id', splitIds)
            .eq('role', 'driver')
            .in('status', queueStatuses);
          for (const r of rideRows || []) orderIds.push(r.order_id);
        }
      }
    }

    for (const id of Array.from(new Set(orderIds))) {
      results.push(await settleOrderPayouts(id));
    }
  } catch (err) {
    console.warn('[orderSettlements] Aviso ao liquidar pendências do parceiro:', err);
  }
  return results;
}

/**
 * Rotina completa (cron / admin):
 * 1. pedidos entregues sem repasse → cria/executa repasses
 * 2. repasses na fila (PENDING / FAILED com tentativas / WAITING_ACCOUNT) → executa
 * 3. repasses PROCESSING → confirma no Asaas
 */
export async function syncAndProcessPendingSettlements(): Promise<{ processed: number; results: any[] }> {
  const supabase = getSupabaseAdmin();
  const results: any[] = [];
  const ctx = await getMasterCtx();
  if (!ctx) return { processed: 0, results: [{ error: 'ASAAS_API_KEY não configurada' }] };

  const { data: pendingOrders } = await supabase
    .from('orders')
    .select('id')
    .in('status', DELIVERED_STATUSES)
    .or('payout_seller_done.eq.false,payout_seller_done.is.null,payout_driver_done.eq.false,payout_driver_done.is.null')
    .order('created_at', { ascending: false })
    .limit(30);

  for (const o of pendingOrders || []) {
    results.push(await settleOrderPayouts(o.id));
  }

  const { data: queued } = await supabase
    .from('settlements')
    .select('id, order_id')
    .in('status', ['PENDING', 'FAILED', 'WAITING_ACCOUNT'])
    .lt('attempts', MAX_ATTEMPTS)
    .order('created_at', { ascending: true })
    .limit(50);

  const cronSettledOrderIds = new Set<string>();
  for (const s of queued || []) {
    const r = await executeSettlementTransfer(s.id, ctx);
    results.push(r);
    if (r.status === 'DONE' && s.order_id) cronSettledOrderIds.add(String(s.order_id));
  }

  // R79 (AL-08): garante crédito de comissão de afiliados (idempotente) também para pedidos liquidados pelo cron
  for (const oid of cronSettledOrderIds) {
    try {
      await creditAffiliateCommission(oid, supabase);
    } catch (_affErr) {}
  }

  const { data: processing } = await supabase
    .from('settlements')
    .select('id')
    .eq('status', 'PROCESSING')
    .order('updated_at', { ascending: true })
    .limit(50);

  for (const s of processing || []) {
    results.push(await reconcileSettlement(s.id, ctx));
  }

  return { processed: results.length, results };
}

/**
 * Modelo novo: cobrança Pix da loja que não foi paga em 60 minutos é apagada no Asaas
 * (o QR Code dinâmico continuaria pagável por meses) e o pedido é cancelado.
 * Se o cliente pagar mesmo assim, o webhook estorna automaticamente (pedido cancelado).
 */
export async function expireStaleSellerCharges(maxAgeMinutes = 60): Promise<{ expired: number }> {
  const supabase = getSupabaseAdmin();
  const cutoff = new Date(Date.now() - maxAgeMinutes * 60 * 1000).toISOString();
  const { data: stale } = await supabase
    .from('orders')
    .select('id, status, asaas_payment_id, pricing_snapshot')
    .in('status', ['PENDING', 'pendente', 'aguardando_pagamento', 'AWAITING_PAYMENT'])
    .eq('pricing_snapshot->>paymentModel', 'SELLER_SPLIT')
    .lt('created_at', cutoff)
    .limit(50);

  let expired = 0;
  for (const o of stale || []) {
    const { issuerPartnerId } = snapshotModel(o);
    const ctx = issuerPartnerId ? await getPartnerCtx(issuerPartnerId) : null;
    if (!ctx) continue;
    try {
      if (o.asaas_payment_id) {
        const res = await fetch(`${ctx.baseUrl}/payments/${o.asaas_payment_id}`, {
          headers: { access_token: ctx.apiKey },
          cache: 'no-store'
        });
        if (!res.ok) continue;
        const pay = await res.json();
        const st = String(pay?.status || '').toUpperCase();
        if (['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(st)) continue; // pago: o webhook/consulta cuida
        if (st === 'PENDING' || st === 'OVERDUE') {
          await fetch(`${ctx.baseUrl}/payments/${o.asaas_payment_id}`, {
            method: 'DELETE',
            headers: { access_token: ctx.apiKey }
          });
        }
      }
      const { data: upd } = await supabase
        .from('orders')
        .update({
          status: 'CANCELLED',
          cancellation_reason: 'Pix não pago no prazo',
          asaas_charge_status: 'DELETED',
          cancelled_at: new Date().toISOString()
        })
        .eq('id', o.id)
        .in('status', ['PENDING', 'pendente', 'aguardando_pagamento', 'AWAITING_PAYMENT'])
        .select('id');
      if (upd && upd.length > 0) expired++;
    } catch (e: any) {
      console.warn(`[orderSettlements] Aviso ao expirar cobrança do pedido ${o.id}:`, e?.message);
    }
  }
  return { expired };
}
