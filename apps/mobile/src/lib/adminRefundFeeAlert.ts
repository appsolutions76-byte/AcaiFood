import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getRootCtx } from '@/lib/paymentAccount';
import { isPushConfigured, sendWebPush } from '@/lib/webPush';
import { getOrderShortCode } from '@/lib/orderCode';
import { findTransferByExternalRef, isTransferDone, isTransferFailed } from '@/lib/asaasTransferLookup';

export const ACTION_NOTIFIED = 'REFUNDFEE_AWAITING_AUTH_NOTIFIED';
export const ACTION_REMINDER = 'REFUNDFEE_AWAITING_AUTH_REMINDER';

const REMINDER_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 horas entre lembretes
const DEFAULT_REMINDER_MIN_AGE_HOURS = 3;

export interface NotifyRefundFeeParams {
  order: any;
  feeTransferId?: string | null;
  feeAmount?: number | null;
  isReminder?: boolean;
}

export interface NotifyRefundFeeResult {
  notified: boolean;
  skipped?: boolean;
  reason?: string;
  pushSent: number;
  pushFailed: number;
}

const fmtBRL = (v: number) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

async function resolveOrderNames(order: any): Promise<{ storeName: string; clientName: string }> {
  const supabase = getSupabaseAdmin();
  let storeName = 'Loja parceira';
  let clientName = 'Cliente';

  try {
    if (order?.seller_storefront_id) {
      const { data: sf } = await supabase
        .from('storefronts')
        .select('store_name, partner_id')
        .eq('id', order.seller_storefront_id)
        .maybeSingle();
      if (sf?.store_name) {
        storeName = String(sf.store_name).trim();
      } else if (sf?.partner_id) {
        const { data: sellerUser } = await supabase
          .from('users')
          .select('name')
          .eq('id', sf.partner_id)
          .maybeSingle();
        if (sellerUser?.name) storeName = String(sellerUser.name).trim();
      }
    }
  } catch (_e) {}

  try {
    if (order?.buyer_id) {
      const { data: buyer } = await supabase
        .from('users')
        .select('name')
        .eq('id', order.buyer_id)
        .maybeSingle();
      if (buyer?.name) clientName = String(buyer.name).trim();
    }
  } catch (_e) {}

  return { storeName, clientName };
}

/**
 * Notifica imediatamente os administradores quando um estorno entra em
 * `AWAITING_FEE_AUTHORIZATION` (ou envia lembrete via cron se continuar pendente).
 *
 * Canais utilizados:
 * 1. Registro persistente em `incident_logs` (alimenta o alerta no Painel Admin e garante deduplicação).
 * 2. Web Push imediato para todos os aparelhos ativos de usuários admin (`push_subscriptions`).
 *
 * Deduplicação:
 * - Notificação inicial: nunca duplica para o mesmo `(order_id, transferId)`.
 * - Lembrete: respeita intervalo mínimo de 6 horas por `(order_id, transferId)`.
 */
export async function notifyAdminRefundFeeAuthorization(
  params: NotifyRefundFeeParams
): Promise<NotifyRefundFeeResult> {
  const { order, feeTransferId, isReminder = false } = params;
  const orderId = String(order?.id || '').trim();
  if (!orderId) {
    return { notified: false, skipped: true, reason: 'orderId ausente', pushSent: 0, pushFailed: 0 };
  }

  const supabase = getSupabaseAdmin();
  const transferId = feeTransferId ? String(feeTransferId).trim() : null;
  const feeAmount = Number(
    params.feeAmount ?? order?.pricing_snapshot?.asaasPixFeeFixed ?? order?.asaas_fee_amount ?? 0.99
  );
  const actionType = isReminder ? ACTION_REMINDER : ACTION_NOTIFIED;

  // 1. Deduplicação persistente via incident_logs
  try {
    const { data: existingLogs } = await supabase
      .from('incident_logs')
      .select('id, created_at, metadata, status')
      .eq('order_id', orderId)
      .eq('action_type', actionType)
      .order('created_at', { ascending: false })
      .limit(10);

    const matching = (existingLogs || []).find((row: any) => {
      const metaTid = row?.metadata?.transferId ? String(row.metadata.transferId) : null;
      if (transferId && metaTid) return metaTid === transferId;
      // Sem transferId explícito, evita duplicar dentro de 2h (inicial) ou 6h (lembrete)
      const ageMs = Date.now() - new Date(row.created_at).getTime();
      return ageMs < (isReminder ? REMINDER_COOLDOWN_MS : 2 * 60 * 60 * 1000);
    });

    if (matching) {
      if (!isReminder) {
        return {
          notified: false,
          skipped: true,
          reason: 'Notificação inicial já enviada para esta transferência',
          pushSent: 0,
          pushFailed: 0
        };
      }
      const ageMs = Date.now() - new Date(matching.created_at).getTime();
      if (ageMs < REMINDER_COOLDOWN_MS) {
        return {
          notified: false,
          skipped: true,
          reason: 'Lembrete já enviado recentemente',
          pushSent: 0,
          pushFailed: 0
        };
      }
    }
  } catch (dedupErr) {
    console.warn('[RefundFeeAlert] Aviso ao verificar deduplicação em incident_logs:', dedupErr);
  }

  const { storeName, clientName } = await resolveOrderNames(order);
  const orderCode = `#${getOrderShortCode(orderId, order?.order_number)}`;
  const feeFmt = fmtBRL(feeAmount);
  const transferLabel = transferId || `REFUNDFEE_${orderId.slice(0, 8)}`;

  const title = isReminder
    ? `🔔 Lembrete: autorizar tarifa (${feeFmt}) — Pedido ${orderCode}`
    : `⏳ Autorizar tarifa de estorno (${feeFmt}) — Pedido ${orderCode}`;

  const body = `Pedido ${orderCode} · Loja: ${storeName} · Cliente: ${clientName} · Tarifa: ${feeFmt} · ID: ${transferLabel}. Abra o app/painel do Asaas (Conta Master) e autorize a transferência.`;

  // 2. Registra no banco (notificação visível no Painel Admin + chave de deduplicação)
  try {
    await supabase.from('incident_logs').insert({
      order_id: orderId,
      action_type: actionType,
      category: 'FINANCEIRO',
      title,
      description: body,
      severity: 'HIGH',
      status: 'OPEN',
      metadata: {
        transferId,
        feeAmount,
        orderCode,
        storeName,
        clientName,
        isReminder
      }
    });
  } catch (insErr) {
    console.warn('[RefundFeeAlert] Aviso ao gravar incident_logs:', insErr);
  }

  // 3. Dispara Web Push imediato para todos os aparelhos ativos dos administradores
  let pushSent = 0;
  let pushFailed = 0;

  if (isPushConfigured()) {
    try {
      const { data: admins } = await supabase
        .from('users')
        .select('id')
        .or('role.eq.admin,role.eq.administrador,is_admin.eq.true');

      const adminIds = Array.from(new Set((admins || []).map((u: any) => u.id).filter(Boolean)));
      if (adminIds.length > 0) {
        const { data: subs } = await supabase
          .from('push_subscriptions')
          .select('id, user_id, endpoint, p256dh, auth')
          .in('user_id', adminIds)
          .eq('active', true);

        const nowIso = new Date().toISOString();
        const goneSubIds: string[] = [];
        const okSubIds: string[] = [];
        const tag = `refund-fee-${transferId || orderId}${isReminder ? '-rem' : ''}`.slice(0, 64);

        await Promise.all(
          (subs || []).map(async (s: any) => {
            try {
              const r = await sendWebPush(
                { endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth },
                { title, body, tag, url: '/admin', kind: 'admin', orderId },
                { ttlSeconds: 3600, urgency: 'high', topic: tag }
              );
              if (r.ok) {
                pushSent++;
                okSubIds.push(s.id);
              } else {
                pushFailed++;
                if (r.gone) goneSubIds.push(s.id);
              }
            } catch (_e) {
              pushFailed++;
            }
          })
        );

        if (goneSubIds.length > 0) {
          await supabase
            .from('push_subscriptions')
            .update({ active: false, updated_at: nowIso })
            .in('id', goneSubIds);
        }
        if (okSubIds.length > 0) {
          await supabase
            .from('push_subscriptions')
            .update({ last_success_at: nowIso, failed_count: 0 })
            .in('id', okSubIds);
        }
      }
    } catch (pushErr) {
      console.warn('[RefundFeeAlert] Aviso ao enviar Web Push para admins:', pushErr);
    }
  }

  return { notified: true, pushSent, pushFailed };
}

/**
 * Marca como RESOLVED os alertas de autorização de tarifa pendentes para este pedido
 * (chamado quando o estorno é concluído ou a transferência é cancelada/falha).
 */
export async function resolveRefundFeeAlertLogs(orderId: string, resolutionNotes?: string): Promise<void> {
  if (!orderId) return;
  try {
    await getSupabaseAdmin()
      .from('incident_logs')
      .update({
        status: 'RESOLVED',
        resolved_at: new Date().toISOString(),
        ...(resolutionNotes ? { resolution_notes: resolutionNotes } : {})
      })
      .eq('order_id', orderId)
      .in('action_type', [ACTION_NOTIFIED, ACTION_REMINDER])
      .eq('status', 'OPEN');
  } catch (err) {
    console.warn('[RefundFeeAlert] Aviso ao resolver incident_logs:', err);
  }
}

/**
 * Rotina de lembrete + reconciliação defensiva (chamada pelo cron /api/settlements/process).
 * - Se alguma transferência `REFUNDFEE_` já tiver virado DONE ou FAILED/CANCELLED no Asaas
 *   (ex.: webhook perdido), dispara `onTransferFinalized` para concluir/reverter automaticamente.
 * - Se continuar pendente há mais de `minAgeHours` (padrão 3h), envia lembrete ao admin (máx. 1 a cada 6h).
 */
export async function remindAndReconcilePendingRefundFees(params?: {
  minAgeHours?: number;
  onTransferFinalized?: (args: { orderId: string; transferId: string | null; event: string }) => Promise<any>;
}): Promise<{ checked: number; reminded: number; reconciled: number }> {
  const minAgeHours = params?.minAgeHours ?? DEFAULT_REMINDER_MIN_AGE_HOURS;
  const minAgeMs = minAgeHours * 60 * 60 * 1000;
  const supabase = getSupabaseAdmin();

  const { data: pendingOrders } = await supabase
    .from('orders')
    .select('id, order_number, status, asaas_refund_status, buyer_id, seller_storefront_id, pricing_snapshot, asaas_fee_amount, created_at')
    .eq('asaas_refund_status', 'AWAITING_FEE_AUTHORIZATION')
    .not('status', 'in', '(REFUNDED,RECEIVED,COMPLETED)')
    .limit(50);

  const list = pendingOrders || [];
  if (list.length === 0) return { checked: 0, reminded: 0, reconciled: 0 };

  const root = await getRootCtx();
  let reminded = 0;
  let reconciled = 0;

  for (const order of list) {
    const ref1 = `REFUNDFEE_${order.id}`;
    const ref2 = `REFUNDFEE2_${order.id}`;
    let transferId: string | null = null;
    let feeAmount: number | null = null;

    if (root) {
      const [l1, l2] = await Promise.all([
        findTransferByExternalRef(root.baseUrl, root.apiKey, ref1),
        findTransferByExternalRef(root.baseUrl, root.apiKey, ref2)
      ]);
      // Prioriza complemento REFUNDFEE2_ se existir; senão REFUNDFEE_
      const active = (l2.ok && l2.transfer) ? l2.transfer : (l1.ok && l1.transfer ? l1.transfer : null);
      if (active) {
        transferId = active.id ? String(active.id) : null;
        if (Number.isFinite(Number(active.value))) {
          feeAmount = Number(active.value);
        }
        if (isTransferDone(active.status) && params?.onTransferFinalized) {
          await params.onTransferFinalized({ orderId: order.id, transferId, event: 'TRANSFER_DONE' });
          reconciled++;
          continue;
        }
        if (isTransferFailed(active.status) && params?.onTransferFinalized) {
          await params.onTransferFinalized({ orderId: order.id, transferId, event: 'TRANSFER_CANCELLED' });
          reconciled++;
          continue;
        }
      }
    }

    // Descobre desde quando está aguardando (prioriza incident_logs inicial, fallback created_at)
    const { data: initLog } = await supabase
      .from('incident_logs')
      .select('created_at, metadata')
      .eq('order_id', order.id)
      .eq('action_type', ACTION_NOTIFIED)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!transferId && initLog?.metadata?.transferId) {
      transferId = String(initLog.metadata.transferId);
    }
    if (feeAmount === null && initLog?.metadata?.feeAmount !== undefined) {
      feeAmount = Number(initLog.metadata.feeAmount);
    }

    const sinceIso = initLog?.created_at || order.created_at;
    const ageMs = sinceIso ? Date.now() - new Date(sinceIso).getTime() : 0;
    if (ageMs >= minAgeMs) {
      const r = await notifyAdminRefundFeeAuthorization({
        order,
        feeTransferId: transferId,
        feeAmount,
        isReminder: true
      });
      if (r.notified) reminded++;
    }
  }

  return { checked: list.length, reminded, reconciled };
}
