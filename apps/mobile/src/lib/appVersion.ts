// R74: Constantes e tipos compartilhados para atualização sem logout, presença ao vivo e controle STOP.

export type AppMode = 'OPEN' | 'PAUSED_NEW_ORDERS' | 'STOPPED';

export const APP_BUILD_ID =
  process.env.NEXT_PUBLIC_APP_BUILD_ID || 'dev';

export const APP_SHORT_BUILD_ID = APP_BUILD_ID.slice(0, 7);

export const APP_PRESENCE_CHANNEL = 'acaifood-online-presence-v1';

export type PresenceRoleBucket =
  | 'cliente'
  | 'loja'
  | 'fornecedor'
  | 'motoboy'
  | 'caminhao'
  | 'admin'
  | 'visitante';

export function resolvePresenceRoleBucket(user?: { role?: string; veiculo?: string } | null): PresenceRoleBucket {
  if (!user) return 'visitante';
  const r = String(user.role || '').toLowerCase().trim();
  const v = String(user.veiculo || '').toLowerCase().trim();
  if (r === 'admin' || r === 'administrador') return 'admin';
  if (r === 'loja' || r === 'partner' || r === 'batedeira' || r === 'partner_admin') return 'loja';
  if (r === 'fornecedor' || r === 'supplier') return 'fornecedor';
  if (
    r === 'caminhao' ||
    r === 'caminhoneiro' ||
    v.includes('caminh') ||
    v.includes('truck') ||
    v.includes('caçamb') ||
    v.includes('cacamb')
  ) {
    return 'caminhao';
  }
  if (r === 'motorista' || r === 'motoboy' || r === 'courier' || r === 'driver') return 'motoboy';
  return 'cliente';
}

export const DEFAULT_PAUSED_MESSAGE =
  'Novos pedidos estão temporariamente pausados para uma atualização rápida. Entregas já em andamento continuam normalmente!';

export const DEFAULT_STOPPED_MESSAGE =
  'O AçaíFood está em manutenção rápida para melhorias. Voltamos em instantes — você não precisará fazer login novamente.';
