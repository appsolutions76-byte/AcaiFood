import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// R74: endpoint ultraleve (0 consultas ao banco) para os celulares detectarem
// novos deploys na Vercel e atualizarem automaticamente sem deslogar.
export async function GET() {
  const buildId =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.VERCEL_DEPLOYMENT_ID ||
    process.env.NEXT_PUBLIC_APP_BUILD_ID ||
    'dev';

  return NextResponse.json(
    {
      buildId,
      shortBuildId: buildId.slice(0, 7),
      serverTime: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      },
    }
  );
}
