import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { logAdminAction } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractSessionIdFromRequest(request: Request): string | null {
  try {
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
    const payload = JSON.parse(payloadJson);
    const sid = String(payload?.session_id || '').trim();
    return UUID_RE.test(sid) ? sid : null;
  } catch {
    return null;
  }
}

/**
 * R81: Encerra APENAS as sessões antigas/extras da própria conta de Admin,
 * preservando a sessão atual do aparelho conectado.
 * Lojas, fornecedores, motoboys, caminhões e clientes NÃO são desconectados.
 */
export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  const adminId = auth.user?.id || auth.profile?.id || null;
  if (!adminId || !UUID_RE.test(String(adminId))) {
    return NextResponse.json({ error: 'Conta de administrador não identificada na sessão.' }, { status: 400 });
  }

  const keepSessionId = extractSessionIdFromRequest(request);
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase.rpc('admin_cleanup_own_sessions', {
    p_admin_id: adminId,
    p_keep_session_id: keepSessionId,
  });

  if (error) {
    const msg = String(error.message || '');
    if (error.code === 'PGRST202' || /admin_cleanup_own_sessions/i.test(msg)) {
      return NextResponse.json(
        {
          error: 'Aplique a migration SQL R81 (20261213010000_r81_device_stats_unique_and_admin_cleanup.sql) no Supabase para ativar a limpeza das sessões antigas do Admin.',
          migrationRequired: true,
        },
        { status: 409 }
      );
    }
    console.error('[cleanup-admin-sessions]', msg);
    return NextResponse.json({ error: 'Não foi possível limpar as sessões antigas do Admin.' }, { status: 500 });
  }

  await logAdminAction({
    actorId: adminId,
    action: 'ADMIN_CLEANUP_OWN_SESSIONS',
    targetType: 'AUTH_SESSION',
    targetId: String(adminId),
    beforeState: null,
    afterState: data || null,
    request,
  });

  return NextResponse.json({
    success: true,
    ...(data || {}),
  });
}
