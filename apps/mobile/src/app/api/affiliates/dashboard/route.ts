import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { CURRENT_TERMS_VERSION } from '@/lib/legalVersions';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await authorizeRequest(request, ['afiliado', 'admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const userId = auth.user?.id || auth.profile?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Usuário não identificado' }, { status: 401 });
    }

    const supabase = getSupabaseAdmin();

    // 1. Buscar registro em partner_affiliates
    let query = supabase
      .from('partner_affiliates')
      .select('*');

    // Se for admin consultando a si mesmo ou passando ?affiliate_id=...
    const { searchParams } = new URL(request.url);
    const targetAffiliateId = searchParams.get('affiliate_id');

    const isAdmin = String(auth.profile?.role || '').toLowerCase() === 'admin' || auth.profile?.is_admin === true;
    if (isAdmin && targetAffiliateId) {
      query = query.eq('id', targetAffiliateId);
    } else {
      query = query.eq('user_id', userId);
    }

    const { data: affiliate, error: affErr } = await query.maybeSingle();

    if (affErr || !affiliate) {
      return NextResponse.json(
        { error: 'Cadastro de afiliado não encontrado para este usuário.' },
        { status: 404 }
      );
    }

    if (affiliate.status !== 'active') {
      return NextResponse.json({
        success: true,
        status: affiliate.status,
        message: 'Sua conta de parceiro está em análise ou suspensa.',
        affiliate,
      });
    }

    // 2. Buscar indicações (affiliate_referrals)
    const { data: rawReferrals } = await supabase
      .from('affiliate_referrals')
      .select('id, referred_user_id, referred_role, referred_at, activated_at, bonus_paid, bonus_amount, users!affiliate_referrals_referred_user_id_fkey(name, email)')
      .eq('affiliate_id', affiliate.id)
      .order('referred_at', { ascending: false });

    // Buscar regras de comissão (base da comissão por indicado/perfil)
    const { data: cfgRow } = await supabase
      .from('platform_config')
      .select('value')
      .eq('key', 'affiliate_referral_rules')
      .maybeSingle();

    const maskEmail = (raw?: string | null) => {
      const e = String(raw || '').trim();
      const at = e.indexOf('@');
      if (at <= 1) return e ? '***' : '';
      return `${e.slice(0, 2)}***${e.slice(at)}`;
    };

    const rules = cfgRow?.value || { referral_basis: {}, affiliate_defaults: {} };
    const referrals = (rawReferrals || []).map((r: any) => {
      const basis =
        rules?.referral_basis?.[r.referred_user_id] ||
        rules?.affiliate_defaults?.[affiliate.id]?.[r.referred_role] ||
        'platform_revenue';
      const maskedUsers = r.users
        ? { ...r.users, email: maskEmail(r.users.email) }
        : r.users;
      return {
        ...r,
        users: maskedUsers,
        commission_basis: basis, // 'platform_revenue' | 'net_revenue'
      };
    });

    // 3. Buscar comissões do ledger (últimos 20)
    const { data: ledger } = await supabase
      .from('affiliate_commission_ledger')
      .select('id, order_id, platform_commission, affiliate_pct, affiliate_amount, credited_at, paid_out')
      .eq('affiliate_id', affiliate.id)
      .order('credited_at', { ascending: false })
      .limit(20);

    // 4. Calcular total acumulado no mês atual (fuso Belém UTC-3 — R80 B4)
    const nowBelem = new Date(Date.now() - 3 * 60 * 60 * 1000);
    const firstDayOfMonth = new Date(Date.UTC(nowBelem.getUTCFullYear(), nowBelem.getUTCMonth(), 1, 3, 0, 0)).toISOString();

    const { data: monthLedger } = await supabase
      .from('affiliate_commission_ledger')
      .select('affiliate_amount, platform_commission')
      .eq('affiliate_id', affiliate.id)
      .gte('credited_at', firstDayOfMonth);

    const monthTotal = (monthLedger || []).reduce(
      (sum, row) => sum + Number(row.affiliate_amount || 0),
      0
    );
    const monthBaseVolume = (monthLedger || []).reduce(
      (sum, row) => sum + Number(row.platform_commission || 0),
      0
    );

    // 5. Histórico de solicitações de saque (withdrawal_requests do user_id do afiliado)
    const affiliateUserId = affiliate.user_id || userId;
    const { data: withdrawals } = affiliate.user_id
      ? await supabase
          .from('withdrawal_requests')
          .select('*')
          .eq('partner_id', affiliateUserId)
          .order('created_at', { ascending: false })
      : { data: [] };

    const withdrawnFromRequests = (withdrawals || [])
      .filter((w) => w.status === 'PAGO')
      .reduce((sum, w) => sum + Number(w.requested_amount ?? w.amount ?? 0), 0);

    const totalWithdrawn = Math.max(withdrawnFromRequests, Number(affiliate.total_withdrawn || 0));
    const totalEarned = Number(affiliate.total_earned || 0);
    const availableBalance = Math.max(0, Number((totalEarned - totalWithdrawn).toFixed(2)));

    // 6. Verificar se o parceiro já aceitou a versão vigente do Termo de Parceria e Ciência
    // Checa tanto em terms_acceptances quanto no registro oficial em partner_affiliates.notes
    const { data: termsAcceptance } = affiliate.user_id
      ? await supabase
          .from('terms_acceptances')
          .select('accepted_at, version')
          .eq('user_id', affiliateUserId)
          .eq('document', 'affiliate_partnership_terms')
          .eq('version', CURRENT_TERMS_VERSION)
          .order('accepted_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      : { data: null };

    const notesText = String(affiliate.notes || '');
    const escapedVersion = CURRENT_TERMS_VERSION.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const notesMatch = notesText.match(new RegExp(`Termo v${escapedVersion} aceito em ([^\\s)]+)`));
    const termsAccepted = !!termsAcceptance || !!notesMatch;
    const termsAcceptedAt = termsAcceptance?.accepted_at || (notesMatch ? notesMatch[1] : null);

    // Determinar resumo da base de cálculo configurada para este afiliado
    const affDefaultsObj = rules?.affiliate_defaults?.[affiliate.id] || {};
    const configuredBases = new Set<string>([
      ...Object.values(affDefaultsObj).map(String),
      ...referrals.map((r: any) => String(r.commission_basis || 'platform_revenue')),
    ]);
    const commissionBasisSummary: 'platform_revenue' | 'net_revenue' | 'mixed' =
      configuredBases.size === 0
        ? 'platform_revenue'
        : configuredBases.size === 1
          ? (Array.from(configuredBases)[0] === 'net_revenue' ? 'net_revenue' : 'platform_revenue')
          : 'mixed';

    return NextResponse.json({
      success: true,
      affiliate,
      referral_code: affiliate.referral_code,
      status: affiliate.status,
      terms_accepted: termsAccepted,
      terms_accepted_at: termsAcceptedAt,
      metrics: {
        month_base_volume: Number(monthBaseVolume.toFixed(2)),
        total_earned_month: Number(monthTotal.toFixed(2)),
        total_earned_history: totalEarned,
        total_withdrawn: Number(totalWithdrawn.toFixed(2)),
        available_balance: availableBalance,
        referrals_count: (referrals || []).length,
      },
      referrals: referrals || [],
      ledger: ledger || [],
      withdrawals: withdrawals || [],
      rules: {
        bonus_per_store: Number(affiliate.bonus_per_store || 0),
        bonus_per_courier: Number((affiliate as any).bonus_per_courier ?? affiliate.bonus_per_client ?? 0),
        bonus_per_client: Number(affiliate.bonus_per_client || 0),
        commission_pct: Number(affiliate.commission_pct || 0),
        commission_months: affiliate.commission_months,
        commission_start: affiliate.commission_start,
        withdrawal_mode: affiliate.withdrawal_mode,
        commission_basis: commissionBasisSummary,
      },
    });
  } catch (error: any) {
    console.error('[Affiliate Dashboard] Exceção:', error);
    return NextResponse.json({ error: error.message || 'Erro interno' }, { status: 500 });
  }
}
