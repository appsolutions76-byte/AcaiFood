import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { logAdminAction } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';

// R71: "Deslogar todas as contas". Encerra as sessões de todos (menos a do admin que clicou)
// e manda os apps abertos saírem e recarregarem a página com a versão nova.
export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  const body = await request.json().catch(() => ({}));
  if (body?.confirm !== 'DESLOGAR') {
    return NextResponse.json({ error: 'Confirmação ausente' }, { status: 400 });
  }

  const adminId = auth.user?.id || auth.profile?.id || null;
  const { data, error } = await getSupabaseAdmin().rpc('admin_force_logout_all', { p_keep_user: adminId });
  if (error) {
    console.error('[force-logout-all]', error.message);
    return NextResponse.json({ error: 'Não foi possível deslogar as contas' }, { status: 500 });
  }

  await logAdminAction({
    actorId: adminId,
    action: 'FORCE_LOGOUT_ALL',
    targetType: 'PLATFORM',
    targetId: 'all_sessions',
    beforeState: null,
    afterState: data || null,
    request,
  });

  return NextResponse.json({ success: true, ...(data || {}) });
}
