import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { logAdminAction } from '@/lib/adminAudit';
import { calculateOrderPricing } from '@/lib/pricingEngine';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const supabase = getSupabaseAdmin();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');

    let query = supabase
      .from('settlements')
      .select(`
        id, order_id, partner_id, role, amount, status, wallet_id,
        asaas_transfer_id, last_error, attempts, transferred_at, created_at, updated_at
      `)
      .order('created_at', { ascending: false })
      .limit(100);

    if (status) {
      query = query.eq('status', status.toUpperCase());
    }

    const { data: settlements, error } = await query;
    if (error) throw error;

    const list = settlements || [];
    const partnerIds = Array.from(new Set(list.map((s: any) => s.partner_id).filter(Boolean)));
    const orderIds = Array.from(new Set(list.map((s: any) => s.order_id).filter(Boolean)));
    const namesMap: Record<string, string> = {};
    if (partnerIds.length > 0) {
      const { data: uRows } = await supabase.from('users').select('id, name').in('id', partnerIds);
      (uRows || []).forEach((u: any) => { namesMap[u.id] = u.name || ''; });
    }

    // R75: enriquece linhas SELLER_SPLIT da loja com o valor líquido recebido diretamente no Split
    const ordersMap: Record<string, { paymentModel: string; sellerNet: number | null }> = {};
    if (orderIds.length > 0) {
      const { data: oRows } = await supabase
        .from('orders')
        .select('id, seller_payout_amount, pricing_snapshot')
        .in('id', orderIds);
      (oRows || []).forEach((o: any) => {
        const snap = o.pricing_snapshot && typeof o.pricing_snapshot === 'object' ? o.pricing_snapshot : {};
        const paymentModel = String(snap.paymentModel || 'ROOT').toUpperCase();
        const rawNet = o.seller_payout_amount ?? snap.netSellerPayout ?? null;
        ordersMap[o.id] = {
          paymentModel,
          sellerNet: rawNet !== null && rawNet !== undefined && Number.isFinite(Number(rawNet)) ? Number(rawNet) : null
        };
      });
    }

    return NextResponse.json({
      success: true,
      settlements: list.map((s: any) => {
        const ordInfo = ordersMap[s.order_id];
        const isSellerSplitInfo =
          String(s.role || '').toLowerCase() === 'seller' &&
          Number(s.amount || 0) === 0 &&
          (ordInfo?.paymentModel === 'SELLER_SPLIT' || String(s.last_error || '').toLowerCase().includes('modelo novo'));
        return {
          ...s,
          partner_name: namesMap[s.partner_id] || null,
          is_seller_split: isSellerSplitInfo,
          seller_split_amount: isSellerSplitInfo ? (ordInfo?.sellerNet ?? null) : null
        };
      })
    });
  } catch (error: any) {
    console.error('Erro GET /api/admin/settlements:', error);
    return NextResponse.json({ error: error.message || 'Erro ao carregar repasses' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const body = await request.json();
    const { settlementId, action, reason } = body;
    const adminId = auth.user?.id || auth.profile?.id;

    if (!settlementId || !action) {
      return NextResponse.json({ error: 'settlementId e action são obrigatórios' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    const { data: settlement, error: sErr } = await supabase
      .from('settlements')
      .select('*')
      .eq('id', settlementId)
      .maybeSingle();

    if (sErr || !settlement) {
      return NextResponse.json({ error: 'Repasse não encontrado' }, { status: 404 });
    }

    if (action === 'approve_review') {
      // R79 (MD-04): impede alterar repasse já concluído ou em processamento no Asaas
      if (['DONE', 'PROCESSING'].includes(String(settlement.status || '').toUpperCase())) {
        return NextResponse.json(
          { error: `Repasse já está em ${settlement.status} e não pode ser reaberto pela revisão.` },
          { status: 409 }
        );
      }
      // Buscar pedido para usar snapshot oficial congelado ou recalcular com a cidade real via pricingEngine
      const { data: order } = await supabase
        .from('orders')
        .select('id, order_type, delivery_distance_km, products_subtotal, seller_storefront_id, buyer_id, delivery_address, seller_payout_amount, driver_payout_amount, pricing_snapshot')
        .eq('id', settlement.order_id)
        .maybeSingle();

      let recalculatedAmount = Number(settlement.amount);

      if (order) {
        const snap = (order as any).pricing_snapshot && typeof (order as any).pricing_snapshot === 'object'
          ? (order as any).pricing_snapshot
          : null;
        const fromOrder = settlement.role === 'seller'
          ? (order.seller_payout_amount ?? snap?.netSellerPayout ?? null)
          : (order.driver_payout_amount ?? snap?.netDriverPayout ?? null);

        if (fromOrder !== null && fromOrder !== undefined && Number.isFinite(Number(fromOrder))) {
          recalculatedAmount = Number(fromOrder);
        } else {
          try {
            let orderCity: string | null = snap?.cityName || null;
            if (!orderCity && order.seller_storefront_id) {
              const { data: sf } = await supabase.from('storefronts').select('partner_id').eq('id', order.seller_storefront_id).maybeSingle();
              if (sf?.partner_id) {
                const { data: uSeller } = await supabase.from('users').select('cidade').eq('id', sf.partner_id).maybeSingle();
                orderCity = uSeller?.cidade || null;
              }
            }
            if (!orderCity && order.buyer_id) {
              const { data: uBuyer } = await supabase.from('users').select('cidade').eq('id', order.buyer_id).maybeSingle();
              orderCity = uBuyer?.cidade || null;
            }

            const pricing = await calculateOrderPricing({
              orderType: order.order_type || 'B2C',
              distanceKm: Number(order.delivery_distance_km || 0),
              cityName: orderCity || 'Belém',
              productsSubtotal: Number(order.products_subtotal || 0),
              sellerStorefrontId: order.seller_storefront_id,
              buyerId: order.buyer_id
            }, supabase);

            if (settlement.role === 'seller') {
              recalculatedAmount = pricing.netSellerPayout;
            } else if (settlement.role === 'driver') {
              recalculatedAmount = pricing.netDriverPayout;
            }
          } catch (_pErr) {
            console.warn("Aviso ao recalcular pricing em approve_review:", _pErr);
          }
        }
      }

      // R79 (MD-04): reseta attempts = 0 para que repasses FAILED que bateram MAX_ATTEMPTS voltem a rodar no cron
      const { error: updErr } = await supabase
        .from('settlements')
        .update({
          status: 'PENDING',
          attempts: 0,
          amount: recalculatedAmount,
          last_error: reason ? `Aprovado manualmente pelo admin: ${reason}` : 'Aprovado manualmente da revisão',
          updated_at: new Date().toISOString()
        })
        .eq('id', settlementId)
        .not('status', 'in', '("DONE","PROCESSING")');

      if (updErr) throw updErr;

      await logAdminAction({
        actorId: adminId,
        action: 'SETTLEMENT_APPROVE_REVIEW',
        targetType: 'SETTLEMENT',
        targetId: settlementId,
        beforeState: { status: settlement.status, amount: settlement.amount },
        afterState: { status: 'PENDING', amount: recalculatedAmount, reason },
        request
      });

      return NextResponse.json({
        success: true,
        message: `Repasse #${settlementId.substring(0, 8)} liberado com valor recalculado de R$ ${recalculatedAmount.toFixed(2)}.`,
        amount: recalculatedAmount
      });

    } else if (action === 'cancel_settlement') {
      // R79 (MD-04): impede cancelar repasse já concluído ou em processamento no Asaas
      if (['DONE', 'PROCESSING'].includes(String(settlement.status || '').toUpperCase())) {
        return NextResponse.json(
          { error: `Repasse já está em ${settlement.status} e não pode ser cancelado.` },
          { status: 409 }
        );
      }
      const { error: updErr } = await supabase
        .from('settlements')
        .update({
          status: 'CANCELLED',
          last_error: reason || 'Cancelado pelo administrador',
          updated_at: new Date().toISOString()
        })
        .eq('id', settlementId)
        .not('status', 'in', '("DONE","PROCESSING")');

      if (updErr) throw updErr;

      await logAdminAction({
        actorId: adminId,
        action: 'SETTLEMENT_CANCEL',
        targetType: 'SETTLEMENT',
        targetId: settlementId,
        beforeState: { status: settlement.status, amount: settlement.amount },
        afterState: { status: 'CANCELLED', reason },
        request
      });

      return NextResponse.json({
        success: true,
        message: `Repasse #${settlementId.substring(0, 8)} cancelado com sucesso.`
      });
    } else {
      return NextResponse.json({ error: `Ação desconhecida: ${action}` }, { status: 400 });
    }

  } catch (error: any) {
    console.error('Erro POST /api/admin/settlements:', error);
    return NextResponse.json({ error: error.message || 'Erro ao processar repasse' }, { status: 500 });
  }
}
