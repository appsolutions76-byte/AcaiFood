import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { logAdminAction } from '@/lib/adminAudit';
import { APP_PRESENCE_CHANNEL } from '@/lib/appVersion';

export const dynamic = 'force-dynamic';

/**
 * R82: Dispara atualização imediata (sem deslogar) para todos os celulares abertos
 * em versão antiga, via Supabase Realtime HTTP Broadcast no canal global de presença.
 * - Ninguém perde o login (preserva tokens sb-*).
 * - Quem já está na versão atual ignora o sinal.
 * - Quem está em Pix/checkout/chat recebe banner de 1 toque sem interromper a ação.
 */
export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: 'Configuração Supabase indisponível no servidor.' }, { status: 500 });
  }

  const serverBuildId =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.VERCEL_DEPLOYMENT_ID ||
    process.env.NEXT_PUBLIC_APP_BUILD_ID ||
    'dev';
  const shortBuildId = serverBuildId.slice(0, 7);
  const triggeredAt = new Date().toISOString();
  const adminId = auth.user?.id || auth.profile?.id || null;

  try {
    const res = await fetch(`${supabaseUrl}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            topic: APP_PRESENCE_CHANNEL,
            event: 'force_refresh',
            payload: {
              targetBuildId: serverBuildId,
              shortBuildId,
              triggeredAt,
            },
          },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('[broadcast-update] Falha no Realtime Broadcast:', res.status, errText);
      return NextResponse.json(
        { error: `Falha ao enviar sinal de atualização (HTTP ${res.status}).` },
        { status: 502 }
      );
    }

    await logAdminAction({
      actorId: adminId,
      action: 'ADMIN_BROADCAST_SOFT_UPDATE',
      targetType: 'PLATFORM',
      targetId: shortBuildId,
      beforeState: null,
      afterState: { targetBuildId: serverBuildId, shortBuildId, triggeredAt },
      request,
    });

    return NextResponse.json({
      success: true,
      targetBuildId: serverBuildId,
      shortBuildId,
      triggeredAt,
    });
  } catch (err: any) {
    console.error('[broadcast-update] Exceção:', err);
    return NextResponse.json({ error: err?.message || 'Erro interno ao enviar sinal de atualização.' }, { status: 500 });
  }
}
