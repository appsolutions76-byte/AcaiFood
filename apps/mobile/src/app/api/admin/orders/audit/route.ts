import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getOrderPaymentCtx, getRootCtx } from '@/lib/paymentAccount';
import { buildSplitRefunds, getRefundFeePayer } from '@/lib/sellerRefund';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ASAAS_TIMEOUT_MS = 8000;

const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

async function safeAsaasGet(baseUrl: string, apiKey: string, endpoint: string): Promise<{ ok: boolean; status: number; data: any; error?: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ASAAS_TIMEOUT_MS);
    try {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method: 'GET',
        headers: {
          access_token: apiKey,
          'Content-Type': 'application/json'
        },
        cache: 'no-store',
        signal: controller.signal
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const errDesc = Array.isArray(data?.errors)
          ? data.errors.map((e: any) => e?.description || e?.message).filter(Boolean).join('; ')
          : data?.message || `HTTP ${res.status}`;
        return { ok: false, status: res.status, data, error: errDesc };
      }
      return { ok: true, status: res.status, data };
    } finally {
      clearTimeout(timer);
    }
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      data: null,
      error: isAbort ? 'Tempo limite ao consultar Asaas (timeout)' : (err?.message || 'Falha de rede ao consultar Asaas')
    };
  }
}

/**
 * GET /api/admin/orders/audit?orderId=<uuid>
 * Raio-X estritamente SOMENTE LEITURA de um pedido:
 * cruza dados do Supabase (orders, order_items, refund_history, support_messages, admin_audit_log, incident_logs)
 * com consulta ao vivo na conta Asaas emissora da cobrança (SELLER_SPLIT ou ROOT).
 * Nunca modifica estado no banco nem no Asaas e nunca retorna chaves/segredos.
 */
export async function GET(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) {
    return unauthorizedResponse(auth.error || 'Acesso restrito a administradores.');
  }

  try {
    const { searchParams } = new URL(request.url);
    const rawOrderId = String(searchParams.get('orderId') || '').trim();
    if (!rawOrderId || !UUID_REGEX.test(rawOrderId)) {
      return NextResponse.json({ error: 'orderId (UUID válido) é obrigatório.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    // 1. Buscar pedido completo
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('*')
      .eq('id', rawOrderId)
      .maybeSingle();

    if (orderErr) {
      return NextResponse.json({ error: `Erro ao consultar pedido: ${orderErr.message}` }, { status: 500 });
    }
    if (!order) {
      return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
    }

    const snap = order.pricing_snapshot || {};
    const storefrontId = order.seller_storefront_id || null;

    // 2. Consultas paralelas somente leitura no Supabase
    const [
      itemsRes,
      storefrontRes,
      refundHistoryRes,
      auditLogsRes,
      incidentsRes,
      statusHistoryRes,
      refundFeePayer
    ] = await Promise.all([
      supabase.from('order_items').select('id, product_id, product_name, quantity, unit_price_cents, total_price_cents, created_at').eq('order_id', order.id),
      storefrontId
        ? supabase.from('storefronts').select('id, store_name, partner_id, is_open, is_active').eq('id', storefrontId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from('refund_history')
        .select('id, order_id, payment_id, requested_value, asaas_refund_id, status, requested_by, created_at, end_to_end_id, receipt_url, refunded_at')
        .or(`order_id.eq.${order.id}${order.asaas_payment_id ? `,payment_id.eq.${order.asaas_payment_id}` : ''}`)
        .order('created_at', { ascending: false }),
      supabase
        .from('admin_audit_log')
        .select('id, created_at, actor_id, action, target_type, target_id, before_state, after_state')
        .or(`target_id.eq.${order.id}${order.asaas_payment_id ? `,target_id.eq.${order.asaas_payment_id}` : ''}`)
        .order('created_at', { ascending: false })
        .limit(20),
      Promise.resolve(
        supabase
          .from('incident_logs')
          .select('id, created_at, category, title, description, severity, status, resolution_notes')
          .eq('order_id', order.id)
          .order('created_at', { ascending: false })
          .limit(10)
      ).catch(() => ({ data: [], error: null })),
      Promise.resolve(
        supabase
          .from('order_status_history')
          .select('id, created_at, from_status, to_status, actor_id, actor_role, reason')
          .eq('order_id', order.id)
          .order('created_at', { ascending: true })
          .limit(20)
      ).catch(() => ({ data: [], error: null })),
      getRefundFeePayer()
    ]);

    const storefront = storefrontRes.data || null;
    const sellerPartnerId = snap.issuerPartnerId || storefront?.partner_id || null;

    // 3. Buscar atores envolvidos (sem dados sensíveis) e mensagens de suporte
    const userIds = Array.from(
      new Set([order.buyer_id, sellerPartnerId, order.driver_id, order.cancelled_by, order.reconciled_by].filter(Boolean))
    ) as string[];

    const [usersRes, buyerSupportRes, sellerSupportRes] = await Promise.all([
      userIds.length > 0
        ? supabase.from('users').select('id, name, phone, email, role, asaas_account_status, split_enabled').in('id', userIds)
        : Promise.resolve({ data: [], error: null }),
      order.buyer_id
        ? supabase
            .from('support_messages')
            .select('id, created_at, user_id, user_name, user_role, category, content, sender, status, resolved_at, resolution_notes')
            .eq('user_id', order.buyer_id)
            .order('created_at', { ascending: false })
            .limit(15)
        : Promise.resolve({ data: [], error: null }),
      sellerPartnerId
        ? supabase
            .from('support_messages')
            .select('id, created_at, user_id, user_name, user_role, category, content, sender, status, resolved_at, resolution_notes')
            .eq('user_id', sellerPartnerId)
            .order('created_at', { ascending: false })
            .limit(15)
        : Promise.resolve({ data: [], error: null })
    ]);

    const usersById: Record<string, any> = {};
    for (const u of usersRes.data || []) {
      usersById[u.id] = u;
    }

    // 4. Consulta ao vivo (somente leitura) no Asaas na conta emissora certa
    const orderCtx = await getOrderPaymentCtx(order);
    const warnings: string[] = [];

    let asaasPayment: any = null;
    let asaasRefunds: any[] = [];
    let issuerBalance: number | null = null;
    let issuerWebhooks: any[] = [];
    let refundFeeTransfer: any = null;
    let resolvedPaymentId = String(order.asaas_payment_id || '').trim() || null;

    if (!orderCtx) {
      warnings.push('Conta Asaas emissora desta cobrança não encontrada (chave ausente).');
    } else {
      // Se não há asaas_payment_id gravado no pedido, tenta localizar por externalReference (GET)
      if (!resolvedPaymentId) {
        const searchRes = await safeAsaasGet(
          orderCtx.baseUrl,
          orderCtx.apiKey,
          `/payments?externalReference=${encodeURIComponent(order.id)}&limit=5`
        );
        if (searchRes.ok && Array.isArray(searchRes.data?.data) && searchRes.data.data.length > 0) {
          asaasPayment = searchRes.data.data[0];
          resolvedPaymentId = asaasPayment.id || null;
        } else if (!searchRes.ok && searchRes.error) {
          warnings.push(`Busca de cobrança no Asaas: ${searchRes.error}`);
        }
      }

      const parallelAsaasCalls: Promise<any>[] = [
        resolvedPaymentId && !asaasPayment
          ? safeAsaasGet(orderCtx.baseUrl, orderCtx.apiKey, `/payments/${encodeURIComponent(resolvedPaymentId)}`)
          : Promise.resolve(null),
        resolvedPaymentId
          ? safeAsaasGet(orderCtx.baseUrl, orderCtx.apiKey, `/payments/${encodeURIComponent(resolvedPaymentId)}/refunds`)
          : Promise.resolve(null),
        safeAsaasGet(orderCtx.baseUrl, orderCtx.apiKey, `/finance/balance`),
        safeAsaasGet(orderCtx.baseUrl, orderCtx.apiKey, `/webhooks`)
      ];

      const [payRes, refRes, balRes, whRes] = await Promise.all(parallelAsaasCalls);

      if (payRes) {
        if (payRes.ok && payRes.data) {
          asaasPayment = payRes.data;
        } else if (payRes.error) {
          warnings.push(`Consulta da cobrança no Asaas: ${payRes.error}`);
        }
      }

      if (refRes) {
        if (refRes.ok) {
          asaasRefunds = Array.isArray(refRes.data?.data) ? refRes.data.data : [];
        } else if (refRes.error) {
          warnings.push(`Consulta de estornos no Asaas: ${refRes.error}`);
        }
      }

      if (balRes) {
        if (balRes.ok && balRes.data && Number.isFinite(Number(balRes.data.balance))) {
          issuerBalance = round2(Number(balRes.data.balance));
        } else if (balRes.error) {
          warnings.push(`Saldo da conta emissora: ${balRes.error}`);
        }
      }

      if (whRes) {
        if (whRes.ok && Array.isArray(whRes.data?.data)) {
          issuerWebhooks = whRes.data.data.map((w: any) => ({
            id: w.id || null,
            name: w.name || null,
            url: w.url || null,
            enabled: Boolean(w.enabled),
            interrupted: Boolean(w.interrupted),
            penalizedRequestsCount: Number(w.penalizedRequestsCount || 0),
            eventsCount: Array.isArray(w.events) ? w.events.length : 0
          }));
        } else if (whRes.error) {
          warnings.push(`Webhooks da conta emissora: ${whRes.error}`);
        }
      }

      // Verificar se houve transferência de cobertura de tarifa REFUNDFEE_<orderId> na conta raiz
      if (orderCtx.model === 'SELLER_SPLIT') {
        const rootCtx = await getRootCtx();
        if (rootCtx) {
          const expectedRef = `REFUNDFEE_${order.id}`;
          const trRes = await safeAsaasGet(
            rootCtx.baseUrl,
            rootCtx.apiKey,
            `/transfers?externalReference=${encodeURIComponent(expectedRef)}&limit=10`
          );
          if (trRes.ok && Array.isArray(trRes.data?.data)) {
            const match = trRes.data.data.find((t: any) => String(t?.externalReference || '') === expectedRef);
            if (match) {
              refundFeeTransfer = {
                id: match.id || null,
                status: match.status || null,
                value: Number(match.value || 0),
                dateCreated: match.dateCreated || null,
                effectiveDate: match.effectiveDate || null,
                failReason: match.failReason || null,
                externalReference: match.externalReference || null
              };
            }
          }
        }
      }
    }

    // 5. Consolidar veredito e simulação de saldo para estorno
    const dbStatus = String(order.status || '').toUpperCase();
    const asaasStatus = String(asaasPayment?.status || '').toUpperCase() || null;

    const isPaidInAsaas = Boolean(asaasStatus && ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH', 'DUNNING_RECEIVED'].includes(asaasStatus));
    const validAsaasRefunds = asaasRefunds.filter(
      (r: any) => !['CANCELLED', 'CANCELED', 'FAILED'].includes(String(r?.status || '').toUpperCase())
    );
    const isRefundedInAsaas =
      Boolean(asaasStatus && ['REFUNDED', 'REFUND_REQUESTED', 'REFUND_IN_PROGRESS'].includes(asaasStatus)) ||
      validAsaasRefunds.length > 0;
    const isPaidInDb =
      Boolean(order.paid_at) ||
      ['PAID', 'PREPARING', 'READY', 'SEARCHING_OPERATOR', 'IN_TRANSIT', 'DELIVERING', 'DELIVERED', 'RECEIVED', 'COMPLETED'].includes(dbStatus);

    const dbAsaasMismatch = Boolean(
      asaasStatus &&
        ((isPaidInAsaas && ['PENDING', 'CREATED'].includes(dbStatus)) ||
          (isPaidInDb && ['PENDING', 'OVERDUE'].includes(asaasStatus) && !order.payment_reconciled_manually))
    );

    const refundHistory = Array.isArray(refundHistoryRes.data) ? refundHistoryRes.data : [];
    const buyerSupport = Array.isArray(buyerSupportRes.data) ? buyerSupportRes.data : [];
    const sellerSupport = Array.isArray(sellerSupportRes.data) ? sellerSupportRes.data : [];

    const hasCancellationOrRefundRequest = Boolean(
      order.cancelled_at ||
        order.cancellation_reason ||
        order.asaas_refund_status ||
        order.refunded_at ||
        refundHistory.length > 0 ||
        asaasRefunds.length > 0
    );

    // Simulação de cobertura de estorno (somente para modelo SELLER_SPLIT e cobrança paga)
    const chargeValue = round2(Number(asaasPayment?.value || order.charged_amount || order.total_amount || 0));
    const { splitSum } = buildSplitRefunds(asaasPayment);
    const neededFromSeller = round2(Math.max(0, chargeValue - splitSum));
    const pixFeeCap = round2(Number(snap.asaasPixFeeFixed ?? order.asaas_fee_amount ?? 0.99));
    const shortfall = issuerBalance !== null ? round2(Math.max(0, neededFromSeller - issuerBalance)) : null;
    const platformWouldCoverFee = Boolean(
      orderCtx?.model === 'SELLER_SPLIT' &&
        isPaidInAsaas &&
        refundFeePayer === 'PLATFORM' &&
        shortfall !== null &&
        shortfall > 0 &&
        shortfall <= pixFeeCap + 0.01
    );
    const blockedByInsufficientSellerBalance = Boolean(
      orderCtx?.model === 'SELLER_SPLIT' &&
        isPaidInAsaas &&
        shortfall !== null &&
        shortfall > (refundFeePayer === 'PLATFORM' ? pixFeeCap + 0.01 : 0.01)
    );

    return NextResponse.json({
      success: true,
      checkedAt: new Date().toISOString(),
      warnings,
      verdict: {
        dbStatus,
        asaasStatus,
        isPaidInDb,
        isPaidInAsaas,
        isRefundedInAsaas,
        dbAsaasMismatch,
        hasCancellationOrRefundRequest,
        supportMessagesCount: buyerSupport.length + sellerSupport.length,
        buyerSupportCount: buyerSupport.length,
        sellerSupportCount: sellerSupport.length
      },
      order: {
        id: order.id,
        orderType: order.order_type || 'B2C',
        status: order.status,
        createdAt: order.created_at,
        paidAt: order.paid_at,
        acceptedAt: order.accepted_at,
        readyAt: order.ready_at,
        pickedUpAt: order.picked_up_at,
        deliveredAt: order.delivered_at,
        receivedAt: order.received_at,
        cancelledAt: order.cancelled_at,
        cancelledBy: order.cancelled_by,
        cancelledByName: order.cancelled_by ? (usersById[order.cancelled_by]?.name || null) : null,
        cancellationReason: order.cancellation_reason,
        productsSubtotal: Number(order.products_subtotal || 0),
        deliveryFeeAmount: Number(order.delivery_fee_amount ?? order.total_delivery_fee ?? 0),
        chargedAmount: Number(order.charged_amount ?? order.total_amount ?? 0),
        asaasPaymentId: order.asaas_payment_id,
        asaasChargeStatus: order.asaas_charge_status,
        asaasRefundId: order.asaas_refund_id,
        asaasRefundStatus: order.asaas_refund_status,
        refundValue: order.refund_value !== null && order.refund_value !== undefined ? Number(order.refund_value) : null,
        refundedAt: order.refunded_at,
        refundReceiptUrl: order.refund_receipt_url,
        refundE2eId: order.refund_e2e_id,
        pixEndToEndId: order.pix_end_to_end_id,
        paymentReconciledManually: Boolean(order.payment_reconciled_manually),
        reconciledAt: order.reconciled_at,
        reconciledByName: order.reconciled_by ? (usersById[order.reconciled_by]?.name || null) : null,
        paymentModel: orderCtx?.model || (String(snap.paymentModel || '').toUpperCase() === 'SELLER_SPLIT' ? 'SELLER_SPLIT' : 'ROOT'),
        issuerPartnerId: sellerPartnerId,
        buyer: order.buyer_id ? (usersById[order.buyer_id] || null) : null,
        seller: sellerPartnerId ? (usersById[sellerPartnerId] || null) : null,
        storefront
      },
      items: Array.isArray(itemsRes.data)
        ? itemsRes.data.map((it: any) => ({
            id: it.id,
            name: it.product_name || 'Item',
            quantity: Number(it.quantity || 1),
            unitPrice: round2(Number(it.unit_price_cents || 0) / 100),
            totalPrice: round2(Number(it.total_price_cents || 0) / 100)
          }))
        : [],
      asaas: {
        paymentModel: orderCtx?.model || 'ROOT',
        resolvedPaymentId,
        payment: asaasPayment
          ? {
              id: asaasPayment.id || null,
              status: asaasPayment.status || null,
              billingType: asaasPayment.billingType || null,
              value: Number(asaasPayment.value || 0),
              netValue: asaasPayment.netValue !== undefined ? Number(asaasPayment.netValue) : null,
              dateCreated: asaasPayment.dateCreated || null,
              dueDate: asaasPayment.dueDate || null,
              paymentDate: asaasPayment.paymentDate || null,
              clientPaymentDate: asaasPayment.clientPaymentDate || null,
              creditDate: asaasPayment.creditDate || null,
              invoiceNumber: asaasPayment.invoiceNumber || null,
              invoiceUrl: asaasPayment.invoiceUrl || null,
              transactionReceiptUrl: asaasPayment.transactionReceiptUrl || null,
              deleted: Boolean(asaasPayment.deleted),
              split: Array.isArray(asaasPayment.split)
                ? asaasPayment.split.map((s: any) => ({
                    id: s.id || null,
                    status: s.status || null,
                    fixedValue: s.fixedValue ?? null,
                    percentualValue: s.percentualValue ?? null,
                    totalValue: s.totalValue ?? null,
                    cancellationReason: s.cancellationReason || null
                  }))
                : []
            }
          : null,
        refunds: asaasRefunds.map((r: any) => ({
          id: r.id || null,
          status: r.status || null,
          value: Number(r.value || 0),
          dateCreated: r.dateCreated || null,
          effectiveDate: r.effectiveDate || null,
          endToEndIdentifier: r.endToEndIdentifier || null,
          transactionReceiptUrl: r.transactionReceiptUrl || null,
          description: r.description || null
        })),
        issuerAccount: {
          balance: issuerBalance,
          webhooks: issuerWebhooks
        },
        refundFeeTransfer
      },
      refundSimulation: {
        refundFeePayer,
        chargeValue,
        splitReturnedByRoot: splitSum,
        neededFromSeller,
        sellerBalance: issuerBalance,
        shortfall,
        pixFeeCap,
        platformWouldCoverFee,
        blockedByInsufficientSellerBalance
      },
      refundHistory,
      statusHistory: Array.isArray((statusHistoryRes as any)?.data) ? (statusHistoryRes as any).data : [],
      support: {
        buyerMessages: buyerSupport,
        sellerMessages: sellerSupport
      },
      auditLogs: Array.isArray(auditLogsRes.data) ? auditLogsRes.data : [],
      incidentLogs: Array.isArray((incidentsRes as any)?.data) ? (incidentsRes as any).data : []
    });
  } catch (err: any) {
    console.error('[GET /api/admin/orders/audit] Erro inesperado:', err);
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao auditar pedido.' },
      { status: 500 }
    );
  }
}
