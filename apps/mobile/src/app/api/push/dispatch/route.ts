import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { isPushConfigured, sendWebPush } from '@/lib/webPush';
import { isAuthorizedRequest, safeEqual } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// R69: envia os avisos da fila (notification_queue). Chamado pelo banco (pg_net) logo após
// um pedido ser pago / ficar pronto, e a cada minuto pela verificação de pedidos parados.
// Não recebe nem devolve dados: só processa a fila que o próprio banco montou. Chamar a mais
// apenas adianta o envio; por isso não exige segredo (só um limite simples de frequência).

let lastRunAt = 0;
let running = false;

type QueueRow = { id: string; recipient_id: string; title: string; body: string; data: any; attempts: number };

export async function POST(request: Request) {
  // R75: se PUSH_DISPATCH_SECRET estiver configurado no ambiente, exige header x-push-secret
  // (enviado por push_kick() quando push_config.dispatch_secret estiver preenchido) ou token interno/cron.
  // Sem a variável configurada, mantém retrocompatibilidade total com o pg_net atual.
  const dispatchSecret = process.env.PUSH_DISPATCH_SECRET || '';
  if (dispatchSecret) {
    const headerSecret = request.headers.get('x-push-secret') || '';
    const allowed = safeEqual(headerSecret.trim(), dispatchSecret.trim()) || isAuthorizedRequest(request);
    if (!allowed) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }
  }

  if (!isPushConfigured()) return NextResponse.json({ error: 'VAPID não configurado' }, { status: 503 });
  const nowMs = Date.now();
  if (running || nowMs - lastRunAt < 1000) return NextResponse.json({ success: true, skipped: true });
  lastRunAt = nowMs;
  running = true;
  try {
    return await processQueue();
  } finally {
    running = false;
  }
}

async function processQueue() {

  const supabase = getSupabaseAdmin();
  const started = Date.now();
  let totalSent = 0;
  let totalFailed = 0;
  let rounds = 0;

  while (Date.now() - started < 20000 && rounds < 6) {
    rounds++;
    const { data: batch, error } = await supabase.rpc('push_claim_batch', { p_limit: 200 });
    if (error) {
      console.error('[push/dispatch] claim', error.message);
      return NextResponse.json({ error: 'Falha ao ler a fila' }, { status: 500 });
    }
    const rows = (batch || []) as QueueRow[];
    if (rows.length === 0) break;

    const userIds = Array.from(new Set(rows.map((r) => r.recipient_id).filter(Boolean)));
    const { data: subs } = await supabase
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth, failed_count')
      .in('user_id', userIds)
      .eq('active', true);
    const subsByUser = new Map<string, any[]>();
    for (const s of subs || []) {
      const list = subsByUser.get(s.user_id) || [];
      list.push(s);
      subsByUser.set(s.user_id, list);
    }

    const sentIds: string[] = [];
    const retryIds: string[] = [];
    const failedIds: string[] = [];
    const goneSubIds = new Set<string>();
    const okSubIds = new Set<string>();
    const errorByRow = new Map<string, string>();

    // envia em grupos de 10 para não estourar o tempo
    const jobs: Array<() => Promise<void>> = rows.map((row) => async () => {
      const targets = subsByUser.get(row.recipient_id) || [];
      if (targets.length === 0) { failedIds.push(row.id); errorByRow.set(row.id, 'sem aparelho ativo'); return; }
      const d = row.data || {};
      const kind = String(d.kind || 'aviso');
      let anyOk = false;
      let lastErr = '';
      for (const s of targets) {
        const r = await sendWebPush(
          { endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth },
          { title: row.title, body: row.body, tag: d.tag, url: d.url || '/', kind, orderId: d.orderId },
          { ttlSeconds: kind === 'admin' ? 1800 : 600, urgency: 'high', topic: d.tag }
        );
        if (r.ok) { anyOk = true; okSubIds.add(s.id); }
        else {
          if (r.gone) goneSubIds.add(s.id);
          lastErr = `${r.status} ${r.error || ''}`.trim();
        }
      }
      if (anyOk) sentIds.push(row.id);
      else {
        errorByRow.set(row.id, lastErr.slice(0, 300));
        if ((row.attempts || 1) >= 3 || targets.every((s) => goneSubIds.has(s.id))) failedIds.push(row.id);
        else retryIds.push(row.id);
      }
    });
    for (let i = 0; i < jobs.length; i += 10) {
      await Promise.all(jobs.slice(i, i + 10).map((j) => j().catch(() => {})));
    }

    const nowIso = new Date().toISOString();
    if (sentIds.length) await supabase.from('notification_queue').update({ status: 'SENT', sent_at: nowIso, last_error: null }).in('id', sentIds);
    if (retryIds.length) await supabase.from('notification_queue').update({ status: 'PENDING' }).in('id', retryIds);
    for (const id of failedIds) {
      await supabase.from('notification_queue').update({ status: 'FAILED', last_error: errorByRow.get(id) || null }).eq('id', id);
    }
    for (const id of retryIds) {
      if (errorByRow.get(id)) await supabase.from('notification_queue').update({ last_error: errorByRow.get(id) }).eq('id', id);
    }
    if (goneSubIds.size) await supabase.from('push_subscriptions').update({ active: false, updated_at: nowIso }).in('id', Array.from(goneSubIds));
    if (okSubIds.size) await supabase.from('push_subscriptions').update({ last_success_at: nowIso, failed_count: 0 }).in('id', Array.from(okSubIds));

    totalSent += sentIds.length;
    totalFailed += failedIds.length;
  }

  return NextResponse.json({ success: true, sent: totalSent, failed: totalFailed, rounds });
}

// GET só informa se está configurado (sem dados)
export async function GET() {
  return NextResponse.json({ configured: isPushConfigured() });
}
