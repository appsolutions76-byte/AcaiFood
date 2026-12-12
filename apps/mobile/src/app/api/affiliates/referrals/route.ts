import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { logAdminAction } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await authorizeRequest(request, ['admin', 'afiliado']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const supabase = getSupabaseAdmin();
    const { data: cfgRow } = await supabase
      .from('platform_config')
      .select('value')
      .eq('key', 'affiliate_referral_rules')
      .maybeSingle();

    const fullRules = cfgRow?.value || { referral_basis: {}, affiliate_defaults: {} };
    const isAdmin = auth.source === 'internal_secret' || auth.resolvedRole === 'admin' || auth.profile?.is_admin === true;

    // R80 (MD-01): afiliado comum vê APENAS as regras dos próprios indicados e próprios defaults (sem IDOR cross-affiliate)
    if (!isAdmin) {
      const callerId = auth.user?.id || auth.profile?.id;
      const { data: aff } = await supabase
        .from('partner_affiliates')
        .select('id')
        .eq('user_id', callerId)
        .maybeSingle();
      if (!aff) {
        return NextResponse.json({ success: true, rules: { referral_basis: {}, affiliate_defaults: {} } });
      }
      const { data: myRefs } = await supabase
        .from('affiliate_referrals')
        .select('referred_user_id')
        .eq('affiliate_id', aff.id);
      const myRefIds = new Set((myRefs || []).map((r: any) => String(r.referred_user_id)));
      const filteredBasis: Record<string, string> = {};
      for (const [uid, b] of Object.entries(fullRules.referral_basis || {})) {
        if (myRefIds.has(uid)) filteredBasis[uid] = String(b);
      }
      const filteredDefaults: Record<string, any> = {};
      if (fullRules.affiliate_defaults?.[aff.id]) {
        filteredDefaults[aff.id] = fullRules.affiliate_defaults[aff.id];
      }
      return NextResponse.json({
        success: true,
        rules: { referral_basis: filteredBasis, affiliate_defaults: filteredDefaults },
      });
    }

    return NextResponse.json({
      success: true,
      rules: fullRules,
    });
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
      referred_user_id,
      basis, // 'platform_revenue' | 'net_revenue'
      affiliate_id,
      role_defaults, // { CLIENT?: string, COURIER?: string, SELLER?: string, SUPPLIER?: string }
    } = body;

    const supabase = getSupabaseAdmin();
    const { data: cfgRow } = await supabase
      .from('platform_config')
      .select('value')
      .eq('key', 'affiliate_referral_rules')
      .maybeSingle();

    const currentRules = cfgRow?.value || { referral_basis: {}, affiliate_defaults: {} };
    if (!currentRules.referral_basis) currentRules.referral_basis = {};
    if (!currentRules.affiliate_defaults) currentRules.affiliate_defaults = {};

    // Atualização pontual por indicado
    if (referred_user_id && basis) {
      if (basis === 'platform_revenue' || basis === 'net_revenue') {
        currentRules.referral_basis[referred_user_id] = basis;
      }
    }

    // Atualização padrão por afiliado / perfil
    if (affiliate_id && role_defaults) {
      currentRules.affiliate_defaults[affiliate_id] = {
        ...(currentRules.affiliate_defaults[affiliate_id] || {}),
        ...role_defaults,
      };
    }

    await supabase.from('platform_config').upsert(
      {
        key: 'affiliate_referral_rules',
        value: currentRules,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );

    await logAdminAction({
      actorId: auth.profile?.id || auth.user?.id || null,
      action: 'AFFILIATE_REFERRAL_RULES_UPDATED',
      targetType: 'PLATFORM_CONFIG',
      targetId: String(referred_user_id || affiliate_id || 'affiliate_referral_rules'),
      afterState: { referred_user_id, basis, affiliate_id, role_defaults },
      request,
    });

    return NextResponse.json({
      success: true,
      rules: currentRules,
      message: 'Regra de base de comissão atualizada com sucesso.',
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
