import { NextResponse } from 'next/server';
import { getVapidPublicKey, isPushConfigured } from '@/lib/webPush';

export const dynamic = 'force-dynamic';

// R69: chave pública VAPID (não é segredo) para o app se inscrever nos avisos push
export async function GET() {
  if (!isPushConfigured()) {
    return NextResponse.json({ error: 'Avisos push ainda não configurados no servidor' }, { status: 503 });
  }
  return NextResponse.json({ publicKey: getVapidPublicKey() });
}
