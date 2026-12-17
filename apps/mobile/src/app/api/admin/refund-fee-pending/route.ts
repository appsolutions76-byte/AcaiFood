import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getOrderShortCode } from '@/lib/orderCode';
import { ACTION_NOTIFIED } from '@/lib/adminRefundFeeAlert';

export const dynamic = 'force-dynamic';

/**
 * Lista os pedidos atualmente em `asaas_refund_status = 'AWAITING_FEE_AUTHORIZATION'`,
 * enriquecidos com loja, cliente, valor da tarifa e ID da transferência `REFUNDFEE_`
 * para exibição no alerta do Painel Admin (R85).
 */
export async function GET(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) {
    return unauthorizedResponse(auth.error || 'Acesso restrito ao administrador.');
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: orders, error } = await supabase
      .from('orders')
      .select('id, order_number, status, asaas_refund_status, buyer_id, seller_storefront_id, charged_amount, total_amount, pricing_snapshot, asaas_fee_amount, cancellation_reason, updated_at, created_at')
      .eq('asaas_refund_status', 'AWAITING_FEE_AUTHORIZATION')
      .not('status', 'in', '(REFUNDED,RECEIVED,COMPLETED)')
      .order('updated_at', { ascending: false })
      .limit(50);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const list = orders || [];
    if (list.length === 0) {
      return NextResponse.json({ success: true, count: 0, items: [] });
    }

    const orderIds = list.map((o: any) => o.id);
    const buyerIds = Array.from(new Set(list.map((o: any) => o.buyer_id).filter(Boolean)));
    const sfIds = Array.from(new Set(list.map((o: any) => o.seller_storefront_id).filter(Boolean)));

    const [buyersRes, sfRes, logsRes] = await Promise.all([
      buyerIds.length
        ? supabase.from('users').select('id, name').in('id', buyerIds)
        : Promise.resolve({ data: [] as any[] }),
      sfIds.length
        ? supabase.from('storefronts').select('id, store_name, partner_id').in('id', sfIds)
        : Promise.resolve({ data: [] as any[] }),
      supabase
        .from('incident_logs')
        .select('order_id, created_at, metadata')
        .in('order_id', orderIds)
        .eq('action_type', ACTION_NOTIFIED)
        .order('created_at', { ascending: false })
    ]);

    const buyerMap = new Map<string, string>();
    for (const u of buyersRes.data || []) buyerMap.set(u.id, String(u.name || 'Cliente'));

    const sfMap = new Map<string, { storeName: string; partnerId: string | null }>();
    const missingPartnerIds: string[] = [];
    for (const sf of sfRes.data || []) {
      const name = String(sf.store_name || '').trim();
      sfMap.set(sf.id, { storeName: name, partnerId: sf.partner_id || null });
      if (!name && sf.partner_id) missingPartnerIds.push(sf.partner_id);
    }
    if (missingPartnerIds.length > 0) {
      const { data: partners } = await supabase.from('users').select('id, name').in('id', missingPartnerIds);
      const pMap = new Map<string, string>();
      for (const p of partners || []) pMap.set(p.id, String(p.name || 'Loja parceira'));
      for (const [id, info] of sfMap.entries()) {
        if (!info.storeName && info.partnerId && pMap.has(info.partnerId)) {
          sfMap.set(id, { ...info, storeName: pMap.get(info.partnerId)! });
        }
      }
    }

    const logByOrder = new Map<string, any>();
    for (const row of logsRes.data || []) {
      if (row?.order_id && !logByOrder.has(row.order_id)) {
        logByOrder.set(row.order_id, row);
      }
    }

    const items = list.map((o: any) => {
      const log = logByOrder.get(o.id);
      const meta = log?.metadata || {};
      const sfInfo = o.seller_storefront_id ? sfMap.get(o.seller_storefront_id) : null;
      return {
        orderId: o.id,
        orderCode: `#${getOrderShortCode(o.id, o.order_number)}`,
        storeName: meta.storeName || sfInfo?.storeName || 'Loja parceira',
        clientName: meta.clientName || (o.buyer_id ? buyerMap.get(o.buyer_id) : null) || 'Cliente',
        chargedAmount: Number(o.charged_amount ?? o.total_amount ?? 0),
        feeAmount: Number(meta.feeAmount ?? o.pricing_snapshot?.asaasPixFeeFixed ?? o.asaas_fee_amount ?? 0.99),
        transferId: meta.transferId ? String(meta.transferId) : null,
        since: log?.created_at || o.updated_at || o.created_at,
        reason: o.cancellation_reason || null
      };
    });

    return NextResponse.json({ success: true, count: items.length, items });
  } catch (err: any) {
    console.error('[admin/refund-fee-pending] Erro:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Erro interno' }, { status: 500 });
  }
}
