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
    const { data: affiliate, error: affErr } = await supabase
      .from('partner_affiliates')
      .select('id, user_id, referral_code, name, notes')
      .eq('user_id', userId)
      .maybeSingle();

    if (affErr || !affiliate) {
      return NextResponse.json({ error: 'Cadastro de parceiro afiliado não encontrado' }, { status: 404 });
    }

    // 2. Registrar aceite da versão vigente de forma definitiva e auditável em partner_affiliates.notes
    const existingNotes = String(affiliate.notes || '');
    const alreadyInNotes = existingNotes.includes(`Termo v${CURRENT_TERMS_VERSION} aceito em `);
    const stamp = `Termo v${CURRENT_TERMS_VERSION} aceito em ${nowIso} (IP: ${ip || 'N/A'})`;

    if (!alreadyInNotes) {
      const updatedNotes = existingNotes ? `${existingNotes} | ${stamp}` : stamp;
      const { error: updateErr } = await supabase
        .from('partner_affiliates')
        .update({ notes: updatedNotes })
        .eq('id', affiliate.id);

      if (updateErr) {
        console.error('[Affiliate Terms Accept] Erro ao salvar aceite em partner_affiliates:', updateErr);
        return NextResponse.json({ error: 'Falha ao salvar registro de aceite.' }, { status: 500 });
      }
    }

    // 3. Best-effort em terms_acceptances (ignora se a check constraint do banco ainda não listar o novo documento)
    await supabase
      .from('terms_acceptances')
      .insert({
        user_id: userId,
        document: 'affiliate_partnership_terms',
        version: CURRENT_TERMS_VERSION,
        accepted_at: nowIso,
        ip,
        user_agent: userAgent,
      });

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
