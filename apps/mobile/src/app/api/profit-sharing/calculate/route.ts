import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { ORDER_FINANCE_FIELDS, orderFinance, r2 } from '@/lib/orderFinance';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const body = await request.json();
    const { partner_id, period_start, period_end } = body;

    if (!partner_id || !period_start || !period_end) {
      return NextResponse.json({ error: 'Sócio e período são obrigatórios' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    // 1. Buscar percentual de participação do sócio
    const { data: partner, error: partnerErr } = await supabase
      .from('profit_sharing_partners')
      .select('id, name, share_pct, pix_key, pix_key_type')
      .eq('id', partner_id)
      .single();

    if (partnerErr || !partner) {
      return NextResponse.json({ error: 'Sócio investidor não encontrado' }, { status: 404 });
    }

    const sharePct = Number(partner.share_pct || 0);

    // Ajuste de timestamp no horário de Belém (UTC-3): início 00:00 Belém = 03:00 UTC, fim 23:59:59 Belém = dia seguinte 02:59:59 UTC
    const startIso = `${period_start}T03:00:00.000Z`;
    const endDateObj = new Date(`${period_end}T03:00:00.000Z`);
    endDateObj.setUTCDate(endDateObj.getUTCDate() + 1);
    const endIso = endDateObj.toISOString();

    // 2. Calcular taxas reais da plataforma e tarifa Asaas dos pedidos concluídos no período (fonte oficial: orderFinance)
    const { data: orders, error: ordErr } = await supabase
      .from('orders')
      .select(ORDER_FINANCE_FIELDS)
      .in('status', ['RECEIVED', 'COMPLETED'])
      .or(`and(received_at.gte.${startIso},received_at.lt.${endIso}),and(received_at.is.null,created_at.gte.${startIso},created_at.lt.${endIso})`);

    if (ordErr) {
      return NextResponse.json({ error: `Erro ao consultar pedidos: ${ordErr.message}` }, { status: 500 });
    }

    let rawPlatformFees = 0;
    let rawAsaasFees = 0;
    for (const o of orders || []) {
      const f = orderFinance(o);
      rawPlatformFees += f.comissaoVenda + f.comissaoFrete;
      rawAsaasFees += f.asaasPlataforma;
    }

    const platformFees = r2(rawPlatformFees);
    const activationFees = 0;
    const grossRevenue = r2(platformFees + activationFees);

    // 3. Custos com afiliados no período (affiliate_commission_ledger)
    let affiliateCosts = 0;
    try {
      const { data: ledger } = await supabase
        .from('affiliate_commission_ledger')
        .select('affiliate_amount')
        .gte('credited_at', startIso)
        .lt('credited_at', endIso);

      if (ledger) {
        affiliateCosts = r2(
          ledger.reduce((sum, l: any) => sum + Number(l.affiliate_amount || 0), 0)
        );
      }
    } catch (_e) {
      affiliateCosts = 0;
    }

    // 4. Custos Asaas da plataforma (calculado pelo snapshot, editável pelo admin)
    const asaasFees = r2(rawAsaasFees);
    const otherCosts = 0;

    const netRevenue = r2(grossRevenue - asaasFees - affiliateCosts - otherCosts);
    const amount = r2(netRevenue * sharePct);

    return NextResponse.json({
      success: true,
      partner: {
        id: partner.id,
        name: partner.name,
        share_pct: sharePct,
        pix_key: partner.pix_key,
        pix_key_type: partner.pix_key_type,
      },
      calculation: {
        period_start,
        period_end,
        platform_fees: platformFees,
        activation_fees: activationFees,
        gross_revenue: grossRevenue,
        asaas_fees: asaasFees,
        affiliate_costs: affiliateCosts,
        other_costs: otherCosts,
        other_costs_note: '',
        net_revenue: netRevenue,
        share_pct: sharePct,
        amount: Math.max(0, amount),
      },
    });
  } catch (error: any) {
    console.error('[Profit Sharing Calculate] Exceção:', error);
    return NextResponse.json({ error: error.message || 'Erro ao calcular repasse' }, { status: 500 });
  }
}
