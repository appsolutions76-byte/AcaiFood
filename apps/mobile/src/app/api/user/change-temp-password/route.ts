import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

// R60 — Troca obrigatória da senha provisória gerada pelo admin.
// A senha nova e a retirada da marca must_change_password acontecem juntas, no servidor.
export async function POST(request: Request) {
  const auth = await authorizeRequest(request, undefined, { allowBlocked: false });
  if (!auth.authorized || !auth.user?.id) return unauthorizedResponse(auth.error);

  const body = await request.json().catch(() => ({}));
  const newPassword = String(body?.newPassword || '');
  if (newPassword.length < 6) {
    return NextResponse.json({ error: 'A senha precisa ter pelo menos 6 caracteres.' }, { status: 400 });
  }
  if (newPassword.length > 72) {
    return NextResponse.json({ error: 'A senha pode ter no máximo 72 caracteres.' }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: authUser, error: getErr } = await supabase.auth.admin.getUserById(auth.user.id);
  if (getErr || !authUser?.user) {
    return NextResponse.json({ error: 'Não foi possível ler o seu login. Tente novamente.' }, { status: 500 });
  }
  if (authUser.user.app_metadata?.must_change_password !== true) {
    return NextResponse.json({ success: true, unchanged: true, email: authUser.user.email || null });
  }

  const { error: updErr } = await supabase.auth.admin.updateUserById(auth.user.id, {
    password: newPassword,
    app_metadata: { ...(authUser.user.app_metadata || {}), must_change_password: false },
  });
  if (updErr) {
    const msg = String(updErr.message || '').toLowerCase();
    if (msg.includes('weak') || msg.includes('password')) {
      return NextResponse.json({ error: 'Escolha uma senha mais forte (misture letras e números).' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Não foi possível salvar a senha nova. Tente novamente.' }, { status: 500 });
  }

  return NextResponse.json({ success: true, email: authUser.user.email || null });
}
