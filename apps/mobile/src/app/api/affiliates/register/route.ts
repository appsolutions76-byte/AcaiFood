import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { CURRENT_TERMS_VERSION } from '@/lib/legalVersions';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { token, name, email, phone, how_will_promote, password, cidade, bairro, endereco, agreed_terms } = body;

    if (!token || typeof token !== 'string') {
      return NextResponse.json({ error: 'Token de convite não informado' }, { status: 400 });
    }

    if (agreed_terms !== true) {
      return NextResponse.json(
        { error: 'É obrigatório ler e concordar com o Termo de Ciência e Parceria Comercial para concluir o cadastro.' },
        { status: 400 }
      );
    }

    if (!email || !password || !name) {
      return NextResponse.json({ error: 'Nome, e-mail e senha são obrigatórios' }, { status: 400 });
    }

    if (typeof password !== 'string' || password.length < 8) {
      return NextResponse.json({ error: 'A senha deve ter no mínimo 8 caracteres' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    // 1. Validar o token no partner_affiliates
    const nowIso = new Date().toISOString();
    const { data: affiliate, error: tokenErr } = await supabase
      .from('partner_affiliates')
      .select('*')
      .eq('invite_token', token.trim())
      .gt('invite_expires_at', nowIso)
      .eq('status', 'pending')
      .maybeSingle();

    if (tokenErr || !affiliate) {
      return NextResponse.json(
        { error: 'Convite inválido ou expirado. Solicite um novo convite ao administrador.' },
        { status: 400 }
      );
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanPhone = String(phone || affiliate.contact || '').trim();

    // 2. Criar ou vincular conta de usuário no Supabase Auth
    let authUserId: string | null = null;
    const { data: authCreated, error: authErr } = await supabase.auth.admin.createUser({
      email: cleanEmail,
      password: String(password),
      email_confirm: true,
      user_metadata: {
        name: name.trim(),
        role: 'afiliado',
      },
    });

    if (authErr) {
      // R64 (auditoria C2): e-mail que já tem conta NUNCA é reaproveitado por este cadastro.
      // Antes a rota pegava a conta existente sem pedir a senha e regravava papel, nome e
      // endereço (podia rebaixar loja ou admin para cliente). Agora recusa e orienta.
      const alreadyExists = authErr.message?.toLowerCase().includes('already') || (authErr as any).code === 'email_exists';
      if (alreadyExists) {
        return NextResponse.json({
          error: 'Este e-mail já tem uma conta no AçaíFood. Use outro e-mail para o cadastro de parceiro afiliado ou fale com o suporte.'
        }, { status: 409 });
      }
      console.error('[Affiliate Register] Auth error:', authErr);
      return NextResponse.json({ error: 'Erro ao criar credenciais de acesso. Tente novamente.' }, { status: 400 });
    } else if (authCreated?.user) {
      authUserId = authCreated.user.id;
    }

    if (!authUserId) {
      return NextResponse.json({ error: 'Não foi possível gerar a identificação do usuário' }, { status: 500 });
    }

    // 3. Upsert em public.users (garante cidade, bairro e endereco não-nulos)
    const effectiveCidade = (cidade && String(cidade).trim()) || 'Belém';
    const effectiveBairro = (bairro && String(bairro).trim()) || 'Centro';
    const effectiveEndereco = (endereco && String(endereco).trim()) || effectiveCidade;

    const userPayload: any = {
      id: authUserId,
      name: name.trim(),
      email: cleanEmail,
      phone: cleanPhone,
      cidade: effectiveCidade,
      bairro: effectiveBairro,
      endereco: effectiveEndereco,
      role: 'CLIENT', // Respeita users_role_check ('CLIENT','PARTNER','COURIER','SUPPLIER','ADMIN')
      status: 'active',
      split_enabled: false,
    };

    // Conta recém-criada acima: insert (nunca sobrescreve um perfil existente)
    let { error: userInsertErr } = await supabase
      .from('users')
      .insert(userPayload);
    // Se um gatilho do banco já criou a linha para ESTE usuário novo, completa os dados
    if (userInsertErr && (userInsertErr as any).code === '23505') {
      const { id: _newId, ...rest } = userPayload;
      const upd = await supabase.from('users').update(rest).eq('id', authUserId);
      userInsertErr = upd.error;
    }

    // Fallback: se houver erro de role check para CLIENT, tenta com 'afiliado'
    if (userInsertErr && userInsertErr.message?.includes('users_role_check')) {
      userPayload.role = 'afiliado';
      const retry = await supabase.from('users').insert(userPayload);
      userInsertErr = retry.error;
    }

    if (userInsertErr) {
      console.error('[Affiliate Register] Erro ao salvar public.users:', userInsertErr);
      return NextResponse.json({ error: `Erro ao salvar perfil: ${userInsertErr.message}` }, { status: 500 });
    }

    // 4. Atualizar partner_affiliates: vincular user_id, zerar invite_token e registrar aceite do termo
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
               request.headers.get('x-real-ip') || null;
    const userAgent = request.headers.get('user-agent') || null;
    const termStamp = `Termo v${CURRENT_TERMS_VERSION} aceito em ${nowIso} (IP: ${ip || 'N/A'})`;
    const existingNotes = String(affiliate.notes || '');
    const updatedNotes = existingNotes ? `${existingNotes} | ${termStamp}` : termStamp;

    // R79 (MD-05): consumo atômico do invite_token com .select('id') para impedir duas contas concorrentes no mesmo convite
    const { data: claimedAff, error: affUpdateErr } = await supabase
      .from('partner_affiliates')
      .update({
        user_id: authUserId,
        name: name.trim(),
        contact: cleanPhone,
        how_will_promote: how_will_promote ? String(how_will_promote).trim() : affiliate.how_will_promote,
        invite_token: null, // Queima o token
        notes: updatedNotes,
      })
      .eq('id', affiliate.id)
      .eq('invite_token', token.trim())
      .select('id');

    if (affUpdateErr || !claimedAff || claimedAff.length === 0) {
      console.error('[Affiliate Register] Erro ou convite já consumido concorrentemente:', affUpdateErr);
      try { await supabase.auth.admin.deleteUser(authUserId); } catch (_cleanupErr) {}
      try { await supabase.from('users').delete().eq('id', authUserId); } catch (_cleanupErr2) {}
      return NextResponse.json(
        { error: affUpdateErr ? `Erro ao vincular parceiro: ${affUpdateErr.message}` : 'Este convite já foi utilizado por outro cadastro.' },
        { status: affUpdateErr ? 500 : 409 }
      );
    }

    // 5. Best-effort em terms_acceptances
    try {
      await supabase.from('terms_acceptances').insert({
        user_id: authUserId,
        document: 'affiliate_partnership_terms',
        version: CURRENT_TERMS_VERSION,
        accepted_at: nowIso,
        ip,
        user_agent: userAgent,
      });
    } catch (termsErr) {
      console.warn('[Affiliate Register] Aviso ao gravar terms_acceptances:', termsErr);
    }

    return NextResponse.json({
      success: true,
      message: 'Cadastro de parceiro afiliado realizado com sucesso! Aguarde a aprovação do administrador para ativação das comissões.',
      userId: authUserId,
      affiliateId: affiliate.id,
      referralCode: affiliate.referral_code,
    });
  } catch (error: any) {
    console.error('[Affiliate Register] Exceção:', error);
    return NextResponse.json({ error: error.message || 'Erro inesperado no cadastro' }, { status: 500 });
  }
}
