import { NextResponse } from 'next/server';
import { randomInt } from 'crypto';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { logAdminAction } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';

// R60 — Admin gera uma senha provisória para quem esqueceu a senha (atendimento pelo WhatsApp).
// No próximo acesso o app obriga o usuário a criar uma senha nova (app_metadata.must_change_password).
// Contas de administrador não podem ser alteradas por aqui.

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem 0/O, 1/I/L
function makeTempPassword(): string {
  let s = '';
  for (let i = 0; i < 8; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  const body = await request.json().catch(() => ({}));
  const userId = String(body?.userId || '').trim();
  if (!userId) {
    return NextResponse.json({ error: 'userId é obrigatório' }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: target, error: targetErr } = await supabase
    .from('users')
    .select('id, name, role, is_admin, phone')
    .eq('id', userId)
    .maybeSingle();
  if (targetErr || !target) {
    return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 });
  }
  const targetRole = String(target.role || '').toUpperCase();
  if (target.is_admin === true || targetRole === 'ADMIN' || targetRole === 'ADMINISTRADOR') {
    return NextResponse.json({ error: 'Não é permitido gerar senha provisória para conta de administrador.' }, { status: 403 });
  }

  const { data: authUser, error: getErr } = await supabase.auth.admin.getUserById(userId);
  if (getErr || !authUser?.user) {
    return NextResponse.json({ error: 'Login deste usuário não encontrado no Supabase Auth.' }, { status: 404 });
  }

  const tempPassword = makeTempPassword();
  const { error: updErr } = await supabase.auth.admin.updateUserById(userId, {
    password: tempPassword,
    app_metadata: { ...(authUser.user.app_metadata || {}), must_change_password: true },
  });
  if (updErr) {
    console.error('[temp-password] Falha ao definir senha provisória:', updErr.message);
    return NextResponse.json({ error: 'Não foi possível gerar a senha provisória. Tente novamente.' }, { status: 500 });
  }

  await logAdminAction({
    actorId: auth.user?.id || auth.profile?.id || null,
    action: 'TEMP_PASSWORD_GENERATED',
    targetType: 'user',
    targetId: userId,
    afterState: { must_change_password: true },
    request,
  });

  return NextResponse.json({
    success: true,
    tempPassword,
    email: authUser.user.email || null,
    name: target.name || null,
    phone: target.phone || null,
  });
}
