import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { isAllowedPushEndpoint } from '@/lib/webPush';

export const dynamic = 'force-dynamic';

const B64URL = /^[A-Za-z0-9_-]+$/;

function readSubscription(body: any) {
  const endpoint = String(body?.endpoint || '').trim();
  const p256dh = String(body?.keys?.p256dh || '').trim();
  const auth = String(body?.keys?.auth || '').trim();
  if (!endpoint || endpoint.length > 1000 || !isAllowedPushEndpoint(endpoint)) return null;
  if (!B64URL.test(p256dh) || p256dh.length < 80 || p256dh.length > 100) return null;
  if (!B64URL.test(auth) || auth.length < 16 || auth.length > 40) return null;
  return { endpoint, p256dh, auth };
}

// R69: guarda (ou passa para o usuário logado) o aparelho que vai receber os avisos push
export async function POST(request: Request) {
  const auth = await authorizeRequest(request);
  if (!auth.authorized || !auth.user?.id) return unauthorizedResponse(auth.error);

  const body = await request.json().catch(() => ({}));
  const sub = readSubscription(body);
  if (!sub) return NextResponse.json({ error: 'Inscrição de aviso inválida' }, { status: 400 });

  const userAgent = String(request.headers.get('user-agent') || '').slice(0, 300);
  const now = new Date().toISOString();
  const { error } = await getSupabaseAdmin()
    .from('push_subscriptions')
    .upsert(
      {
        user_id: auth.user.id,
        endpoint: sub.endpoint,
        p256dh: sub.p256dh,
        auth: sub.auth,
        user_agent: userAgent,
        active: true,
        failed_count: 0,
        updated_at: now,
      },
      { onConflict: 'endpoint' }
    );

  if (error) {
    console.error('[push/subscribe]', error.message);
    return NextResponse.json({ error: 'Não foi possível salvar o aparelho' }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}

// Remove o aparelho (ao sair da conta ou desligar os avisos)
export async function DELETE(request: Request) {
  const auth = await authorizeRequest(request, undefined, { allowBlocked: true });
  if (!auth.authorized || !auth.user?.id) return unauthorizedResponse(auth.error);

  const body = await request.json().catch(() => ({}));
  const endpoint = String(body?.endpoint || '').trim();
  if (!endpoint) return NextResponse.json({ error: 'Aparelho não informado' }, { status: 400 });

  await getSupabaseAdmin()
    .from('push_subscriptions')
    .delete()
    .eq('endpoint', endpoint)
    .eq('user_id', auth.user.id);
  return NextResponse.json({ success: true });
}
