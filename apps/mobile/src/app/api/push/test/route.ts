import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { isPushConfigured, sendWebPush } from '@/lib/webPush';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const lastTestAt = new Map<string, number>();

// R69: botão "Testar aviso": manda um aviso push para os aparelhos do próprio usuário
export async function POST(request: Request) {
  const auth = await authorizeRequest(request);
  if (!auth.authorized || !auth.user?.id) return unauthorizedResponse(auth.error);
  if (!isPushConfigured()) return NextResponse.json({ error: 'Avisos push ainda não configurados no servidor' }, { status: 503 });

  const userId = auth.user.id as string;
  const now = Date.now();
  if (lastTestAt.size > 200) {
    for (const [k, ts] of lastTestAt) {
      if (now - ts >= 60_000) lastTestAt.delete(k);
    }
  }
  if (now - (lastTestAt.get(userId) || 0) < 15000) {
    return NextResponse.json({ error: 'Aguarde alguns segundos para testar de novo' }, { status: 429 });
  }
  lastTestAt.set(userId, now);

  const body = await request.json().catch(() => ({}));
  const url = typeof body?.url === 'string' && body.url.startsWith('/') && !body.url.startsWith('//') ? body.url.slice(0, 200) : '/';

  // Espera opcional (até 12 s) para dar tempo de fechar o app e ver o aviso chegar com ele fechado
  const delay = Math.max(0, Math.min(12, Number(body?.delaySeconds) || 0));
  if (delay > 0) await new Promise((r) => setTimeout(r, delay * 1000));

  const supabase = getSupabaseAdmin();
  const { data: subs } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, failed_count')
    .eq('user_id', userId)
    .eq('active', true);

  if (!subs || subs.length === 0) {
    return NextResponse.json({ error: 'Nenhum aparelho com aviso ativo nesta conta' }, { status: 404 });
  }

  let sent = 0;
  for (const s of subs) {
    const r = await sendWebPush(
      { endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth },
      {
        title: '✅ Teste de aviso do AçaíFood',
        body: 'Funcionando! Você vai receber os pedidos e corridas assim, mesmo com o app fechado.',
        tag: `teste:${userId}`,
        url,
        kind: 'teste',
      },
      { ttlSeconds: 120, urgency: 'high' }
    );
    if (r.ok) {
      sent++;
      await supabase.from('push_subscriptions').update({ last_success_at: new Date().toISOString(), failed_count: 0 }).eq('id', s.id);
    } else if (r.gone) {
      await supabase.from('push_subscriptions').update({ active: false, updated_at: new Date().toISOString() }).eq('id', s.id);
    } else {
      console.warn('[push/test] falha', r.status, r.error);
    }
  }

  if (sent === 0) return NextResponse.json({ error: 'O serviço de avisos recusou o envio. Desative e ative os avisos de novo.' }, { status: 502 });
  return NextResponse.json({ success: true, sent, devices: subs.length });
}
