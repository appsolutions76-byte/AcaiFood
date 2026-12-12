import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { logAdminAction } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const supabase = getSupabaseAdmin();
    const { data: payouts, error } = await supabase
      .from('profit_sharing_payouts')
      .select('*, profit_sharing_partners(id, name, pix_key, pix_key_type, share_pct)')
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, payouts: payouts || [] });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const body = await request.json();
    const {
      partner_id,
      period_start,
      period_end,
      platform_fees,
      activation_fees,
      gross_revenue,
      asaas_fees,
      affiliate_costs,
      other_costs,
      other_costs_note,
      net_revenue,
      share_pct,
      amount,
    } = body;

    if (!partner_id || !period_start || !period_end || amount === undefined) {
      return NextResponse.json({ error: 'Campos obrigatórios ausentes para registrar o repasse' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const adminUserId = auth.profile?.id || auth.user?.id || null;

    // R79 (AL-11): valida sócio ativo, consistência aritmética no servidor e bloqueia período duplicado/sobreposto
    const { data: partnerRow } = await supabase
      .from('profit_sharing_partners')
      .select('id, active, share_pct')
      .eq('id', partner_id)
      .maybeSingle();
    if (!partnerRow || partnerRow.active === false) {
      return NextResponse.json({ error: 'Sócio investidor não encontrado ou inativo.' }, { status: 400 });
    }

    const { data: dupRows } = await supabase
      .from('profit_sharing_payouts')
      .select('id, period_start, period_end, status')
      .eq('partner_id', partner_id)
      .in('status', ['pending', 'paid'])
      .lte('period_start', period_end)
      .gte('period_end', period_start)
      .limit(1);
    if (dupRows && dupRows.length > 0) {
      return NextResponse.json(
        { error: `Já existe um repasse (${dupRows[0].status}) cobrindo o período ${dupRows[0].period_start} a ${dupRows[0].period_end} para este sócio.` },
        { status: 409 }
      );
    }

    const numPlatformFees = Math.max(0, Number(platform_fees) || 0);
    const numActivationFees = Math.max(0, Number(activation_fees) || 0);
    const numGrossRevenue = Number((numPlatformFees + numActivationFees).toFixed(2));
    const numAsaasFees = Math.max(0, Number(asaas_fees) || 0);
    const numAffiliateCosts = Math.max(0, Number(affiliate_costs) || 0);
    const numOtherCosts = Math.max(0, Number(other_costs) || 0);
    const serverNetRevenue = Number((numGrossRevenue - numAsaasFees - numAffiliateCosts - numOtherCosts).toFixed(2));
    const officialSharePct = Number(partnerRow.share_pct || 0);
    const serverAmount = Number(Math.max(0, serverNetRevenue * officialSharePct).toFixed(2));

    if (serverAmount <= 0) {
      return NextResponse.json({ error: 'O valor líquido calculado do repasse é R$ 0,00.' }, { status: 400 });
    }
    void gross_revenue;
    void net_revenue;
    void share_pct;
    void amount;

    const { data: inserted, error: insertErr } = await supabase
      .from('profit_sharing_payouts')
      .insert({
        partner_id,
        period_start,
        period_end,
        platform_fees: numPlatformFees,
        activation_fees: numActivationFees,
        gross_revenue: numGrossRevenue,
        asaas_fees: numAsaasFees,
        affiliate_costs: numAffiliateCosts,
        other_costs: numOtherCosts,
        other_costs_note: other_costs_note ? String(other_costs_note).trim() : null,
        net_revenue: serverNetRevenue,
        share_pct: officialSharePct,
        amount: serverAmount,
        status: 'pending',
        created_by: adminUserId,
      })
      .select('*, profit_sharing_partners(id, name, pix_key, pix_key_type)')
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    await logAdminAction({
      actorId: adminUserId,
      action: 'PROFIT_SHARING_PAYOUT_CREATED',
      targetType: 'PROFIT_SHARING_PAYOUT',
      targetId: String(inserted?.id || ''),
      afterState: { partner_id, period_start, period_end, amount: serverAmount, share_pct: officialSharePct, status: 'pending' },
      request,
    });

    return NextResponse.json({ success: true, payout: inserted });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
