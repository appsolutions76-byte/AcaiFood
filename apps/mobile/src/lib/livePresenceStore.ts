// R74: Estado leve em memória compartilhado entre AppLifecycleGate (produtor único do canal Presence)
// e AdminSystemControlCard (consumidor no painel Admin). Evita duplicar canais no mesmo navegador.

import type { PresenceRoleBucket } from '@/lib/appVersion';

export interface LivePresenceEntry {
  deviceId: string;
  role: PresenceRoleBucket;
  loggedIn: boolean;
  buildId: string;
  pwa: boolean;
  onlineAt?: string;
}

export interface LivePresenceSnapshot {
  connected: boolean;
  total: number;
  loggedIn: number;
  pwaCount: number;
  byRole: Record<PresenceRoleBucket, number>;
  byBuild: Record<string, number>;
  updatedAt: string | null;
}

const EMPTY_BY_ROLE: Record<PresenceRoleBucket, number> = {
  cliente: 0,
  loja: 0,
  fornecedor: 0,
  motoboy: 0,
  caminhao: 0,
  admin: 0,
  visitante: 0,
};

let currentSnapshot: LivePresenceSnapshot = {
  connected: false,
  total: 0,
  loggedIn: 0,
  pwaCount: 0,
  byRole: { ...EMPTY_BY_ROLE },
  byBuild: {},
  updatedAt: null,
};

const listeners = new Set<() => void>();

export function getLivePresenceSnapshot(): LivePresenceSnapshot {
  return currentSnapshot;
}

export function subscribeLivePresence(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function publishPresenceState(
  rawState: Record<string, Array<Partial<LivePresenceEntry>>>,
  connected: boolean
) {
  const byRole: Record<PresenceRoleBucket, number> = { ...EMPTY_BY_ROLE };
  const byBuild: Record<string, number> = {};
  let total = 0;
  let loggedIn = 0;
  let pwaCount = 0;

  for (const [key, metas] of Object.entries(rawState || {})) {
    const meta = Array.isArray(metas) && metas.length > 0 ? metas[metas.length - 1] : null;
    if (!meta) continue;
    total += 1;
    const role = (meta.role || 'visitante') as PresenceRoleBucket;
    if (role in byRole) byRole[role] += 1;
    else byRole.visitante += 1;

    if (meta.loggedIn) loggedIn += 1;
    if (meta.pwa) pwaCount += 1;

    const build = String(meta.buildId || 'antiga').slice(0, 7);
    byBuild[build] = (byBuild[build] || 0) + 1;
    void key;
  }

  currentSnapshot = {
    connected,
    total,
    loggedIn,
    pwaCount,
    byRole,
    byBuild,
    updatedAt: new Date().toISOString(),
  };

  listeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}

export function clearPresenceSnapshot() {
  currentSnapshot = {
    connected: false,
    total: 0,
    loggedIn: 0,
    pwaCount: 0,
    byRole: { ...EMPTY_BY_ROLE },
    byBuild: {},
    updatedAt: null,
  };
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}
