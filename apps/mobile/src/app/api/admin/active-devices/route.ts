import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

// R74: estatísticas agregadas de celulares logados (auth.sessions) e aparelhos com Push ativo.
export async function GET(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc('get_admin_device_stats');

    const serverBuildId =
      process.env.VERCEL_GIT_COMMIT_SHA ||
      process.env.VERCEL_DEPLOYMENT_ID ||
      process.env.NEXT_PUBLIC_APP_BUILD_ID ||
      'dev';

    if (error) {
      return NextResponse.json({
        success: true,
        migrationReady: false,
        serverBuildId,
        shortBuildId: serverBuildId.slice(0, 7),
        sessions: null,
        push: null,
        warning: 'Aplique a migration R74 no Supabase para habilitar a contagem de sessões logadas.',
      });
    }

    return NextResponse.json({
      success: true,
      migrationReady: true,
      serverBuildId,
      shortBuildId: serverBuildId.slice(0, 7),
      ...(data || {}),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao consultar dispositivos ativos' }, { status: 500 });
  }
}
