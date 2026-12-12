import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { logAdminAction } from '@/lib/adminAudit';
import type { AppMode } from '@/lib/appVersion';

export const dynamic = 'force-dynamic';

const ACTIVE_ORDER_STATUSES = ['PAID', 'PREPARING', 'READY', 'SEARCHING_OPERATOR', 'IN_TRANSIT', 'DELIVERING', 'DELIVERED'];

export async function GET(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const supabase = getSupabaseAdmin();

    // Busca o estado atual do app_control (compatível mesmo antes da migration R74)
    let appMode: AppMode = 'OPEN';
    let stopMessage: string | null = null;
    let stopUpdatedAt: string | null = null;
    let forceLogoutAt: string | null = null;
    let migrationReady = true;

    const { data: ctrl, error: ctrlErr } = await supabase
      .from('app_control')
      .select('app_mode, stop_message, stop_updated_at, force_logout_at')
      .eq('id', 1)
      .maybeSingle();

    if (ctrlErr) {
      migrationReady = false;
    } else if (ctrl) {
      const raw = String((ctrl as any).app_mode || 'OPEN').toUpperCase();
      appMode = (raw === 'PAUSED_NEW_ORDERS' || raw === 'STOPPED') ? (raw as AppMode) : 'OPEN';
      stopMessage = (ctrl as any).stop_message || null;
      stopUpdatedAt = (ctrl as any).stop_updated_at || null;
      forceLogoutAt = (ctrl as any).force_logout_at || null;
    }

    // Conta pedidos ativos em andamento para ajudar o admin a decidir entre Pausar vs Parar Tudo
    const { count: activeOrdersCount } = await supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .in('status', ACTIVE_ORDER_STATUSES)
      .eq('is_hidden', false);

    return NextResponse.json({
      success: true,
      migrationReady,
      appMode,
      stopMessage,
      stopUpdatedAt,
      forceLogoutAt,
      activeOrdersCount: activeOrdersCount || 0,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao consultar controle do app' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const body = await request.json().catch(() => ({}));
    const mode = String(body?.mode || '').toUpperCase().trim() as AppMode;
    const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 240) : null;
    const confirm = String(body?.confirm || '').toUpperCase().trim();

    if (!['OPEN', 'PAUSED_NEW_ORDERS', 'STOPPED'].includes(mode)) {
      return NextResponse.json({ error: 'Modo inválido. Use OPEN, PAUSED_NEW_ORDERS ou STOPPED.' }, { status: 400 });
    }

    if (mode === 'STOPPED' && confirm !== 'PARAR') {
      return NextResponse.json({ error: 'Confirmação PARAR é obrigatória para parar o app.' }, { status: 400 });
    }
    if (mode === 'PAUSED_NEW_ORDERS' && confirm !== 'PAUSAR') {
      return NextResponse.json({ error: 'Confirmação PAUSAR é obrigatória para pausar novos pedidos.' }, { status: 400 });
    }

    const adminId = auth.user?.id || auth.profile?.id || null;
    const supabase = getSupabaseAdmin();

    const { data: before } = await supabase
      .from('app_control')
      .select('app_mode, stop_message, stop_updated_at')
      .eq('id', 1)
      .maybeSingle();

    const { data, error } = await supabase.rpc('admin_set_app_mode', {
      p_mode: mode,
      p_message: message,
      p_actor: adminId,
    });

    if (error) {
      console.error('[app-control]', error.message);
      return NextResponse.json(
        { error: 'Migration R74 ainda não aplicada no Supabase ou erro ao salvar controle.' },
        { status: 500 }
      );
    }

    await logAdminAction({
      actorId: adminId,
      action: mode === 'OPEN' ? 'APP_MODE_OPEN' : mode === 'PAUSED_NEW_ORDERS' ? 'APP_MODE_PAUSE_ORDERS' : 'APP_MODE_STOP',
      targetType: 'PLATFORM',
      targetId: 'app_control',
      beforeState: before || null,
      afterState: data || { app_mode: mode, stop_message: message },
      request,
    });

    return NextResponse.json({
      success: true,
      appMode: mode,
      stopMessage: mode === 'OPEN' ? null : message,
      stopUpdatedAt: (data as any)?.stop_updated_at || new Date().toISOString(),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar controle do app' }, { status: 500 });
  }
}
