import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { CURRENT_TERMS_VERSION } from '@/lib/legalVersions';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await authorizeRequest(request);
  if (!auth.authorized) {
    return unauthorizedResponse(auth.error);
  }

  try {
    const userId = auth.user?.id || auth.profile?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Usuário não autenticado' }, { status: 401 });
    }

    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
               request.headers.get('x-real-ip') || null;
    const userAgent = request.headers.get('user-agent') || null;
    const nowIso = new Date().toISOString();

    const supabase = getSupabaseAdmin();

    // 1. Verificar se o parceiro existe
    const { data: affiliate } = await supabase
      .from('partner_affiliates')
      .select('id, user_id, referral_code, name, notes')
      .eq('user_id', userId)
      .maybeSingle();

    // 2. Inserir ou atualizar aceite em terms_acceptances
    const { error: insertError } = await supabase
      .from('terms_acceptances')
      .insert({
        user_id: userId,
        document: 'affiliate_partnership_terms',
        version: CURRENT_TERMS_VERSION,
        accepted_at: nowIso,
        ip,
        user_agent: userAgent,
      });

    if (insertError && !insertError.message?.includes('duplicate')) {
      console.error('[Affiliate Terms Accept] Erro ao gravar terms_acceptances:', insertError);
    }

    // 3. Atualizar notas ou registro de aceite no próprio partner_affiliates se necessário
    if (affiliate) {
      await supabase
        .from('partner_affiliates')
        .update({
          notes: affiliate.notes 
            ? `${affiliate.notes} | Termo v${CURRENT_TERMS_VERSION} aceito em ${nowIso} (IP: ${ip || 'N/A'})`
            : `Termo v${CURRENT_TERMS_VERSION} aceito em ${nowIso} (IP: ${ip || 'N/A'})`
        })
        .eq('id', affiliate.id);
    }

    return NextResponse.json({
      success: true,
      message: 'Termo de Parceria e Ciência aceito com sucesso.',
      accepted_at: nowIso,
    });
  } catch (err: any) {
    console.error('[Affiliate Terms Accept] Exceção:', err);
    return NextResponse.json({ error: err.message || 'Erro ao registrar aceite do termo' }, { status: 500 });
  }
}
