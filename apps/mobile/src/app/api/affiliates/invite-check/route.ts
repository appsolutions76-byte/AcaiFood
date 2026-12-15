import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get('token');

    if (!token) {
      return NextResponse.json({ valid: false, error: 'Token ausente' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const nowIso = new Date().toISOString();

    const { data: affiliate, error } = await supabase
      .from('partner_affiliates')
      .select('id, name, contact, referral_code, status, invite_expires_at, commission_pct, commission_months, bonus_per_store, bonus_per_client')
      .eq('invite_token', token.trim())
      .gt('invite_expires_at', nowIso)
      .eq('status', 'pending')
      .maybeSingle();

    if (error || !affiliate) {
      return NextResponse.json({ valid: false, error: 'Convite inválido, já utilizado ou expirado.' }, { status: 200 });
    }

    const { data: cfgRow } = await supabase
      .from('platform_config')
      .select('value')
      .eq('key', 'affiliate_referral_rules')
      .maybeSingle();

    const affDefaultsObj = cfgRow?.value?.affiliate_defaults?.[affiliate.id] || {};
    const configuredBases = new Set<string>(Object.values(affDefaultsObj).map(String));
    const commissionBasis: 'platform_revenue' | 'net_revenue' | 'mixed' =
      configuredBases.size === 0
        ? 'platform_revenue'
        : configuredBases.size === 1
          ? (Array.from(configuredBases)[0] === 'net_revenue' ? 'net_revenue' : 'platform_revenue')
          : 'mixed';

    return NextResponse.json({
      valid: true,
      partner: {
        id: affiliate.id,
        name: affiliate.name,
        contact: affiliate.contact,
        referral_code: affiliate.referral_code,
        commission_pct: Number(affiliate.commission_pct || 0.015),
        commission_months: Number(affiliate.commission_months || 6),
        bonus_per_store: Number(affiliate.bonus_per_store || 0),
        bonus_per_courier: Number(affiliate.bonus_per_client || 0),
        bonus_per_client: Number(affiliate.bonus_per_client || 0),
        commission_basis: commissionBasis,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ valid: false, error: 'Erro ao validar token' }, { status: 500 });
  }
}
