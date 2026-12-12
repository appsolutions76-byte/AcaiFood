// R69 (11/12/2026): inscrição do aparelho nos avisos push (chegam com o app fechado).
// Usa o service worker /sw.js já existente.

import { getAuthHeaders } from '@/lib/supabase';

export type PushState =
  | 'unsupported'        // navegador sem suporte
  | 'ios-needs-install'  // iPhone/iPad fora da Tela de Início
  | 'denied'             // notificações bloqueadas
  | 'off'                // permitido ou ainda não perguntado, mas sem inscrição
  | 'on';                // inscrito: recebe com o app fechado

const listeners = new Set<() => void>();
let lastState: PushState = 'off';

export function subscribePushState(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
function emit(state: PushState) {
  lastState = state;
  listeners.forEach((cb) => { try { cb(); } catch (_e) {} });
}
export function getLastPushState(): PushState {
  return lastState;
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && (navigator as any).maxTouchPoints > 1);
}
function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
  } catch {
    return false;
  }
}
function supported(): boolean {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
}

function urlB64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  if (x.length !== b.length) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== b[i]) return false;
  return true;
}

async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!supported()) return null;
  try {
    let reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    // espera ficar ativo (no máximo 8 s)
    const ready = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
    ]);
    return (ready as ServiceWorkerRegistration) || reg;
  } catch {
    return null;
  }
}

let cachedKey: Uint8Array | null = null;
async function getServerKey(): Promise<Uint8Array | null> {
  if (cachedKey) return cachedKey;
  try {
    const res = await fetch('/api/push/vapid-key', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.publicKey) return null;
    cachedKey = urlB64ToUint8Array(String(json.publicKey));
    return cachedKey;
  } catch {
    return null;
  }
}

async function saveOnServer(sub: PushSubscription): Promise<boolean> {
  try {
    const headers = await getAuthHeaders();
    if (!headers.Authorization) return false;
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers,
      body: JSON.stringify(sub.toJSON()),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Estado atual, sem pedir nada ao usuário. */
export async function getPushState(): Promise<PushState> {
  if (!supported()) {
    const s: PushState = isIos() && !isStandalone() ? 'ios-needs-install' : 'unsupported';
    emit(s);
    return s;
  }
  if (Notification.permission === 'denied') { emit('denied'); return 'denied'; }
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    const s: PushState = sub && Notification.permission === 'granted' ? 'on' : 'off';
    emit(s);
    return s;
  } catch {
    emit('off');
    return 'off';
  }
}

let enablePushInFlight: Promise<{ ok: boolean; state: PushState; error?: string }> | null = null;

/**
 * Liga os avisos neste aparelho (pede permissão se precisar).
 * `silent`: não pede permissão; só inscreve se ela já foi dada (usado ao abrir o app).
 */
export async function enablePush(opts?: { silent?: boolean }): Promise<{ ok: boolean; state: PushState; error?: string }> {
  if (enablePushInFlight) return enablePushInFlight;
  enablePushInFlight = (async (): Promise<{ ok: boolean; state: PushState; error?: string }> => {
    if (!supported()) {
      const s: PushState = isIos() && !isStandalone() ? 'ios-needs-install' : 'unsupported';
      emit(s);
      return { ok: false, state: s, error: s === 'ios-needs-install' ? 'No iPhone, adicione o AçaíFood à Tela de Início para receber avisos.' : 'Este navegador não recebe avisos push.' };
    }

    let permission = Notification.permission;
    if (permission !== 'granted') {
      if (opts?.silent || permission === 'denied') {
        const s: PushState = permission === 'denied' ? 'denied' : 'off';
        emit(s);
        return { ok: false, state: s };
      }
      try { permission = await Notification.requestPermission(); } catch (_e) {}
      if (permission !== 'granted') {
        const s: PushState = permission === 'denied' ? 'denied' : 'off';
        emit(s);
        return { ok: false, state: s, error: 'Permissão de notificação não concedida.' };
      }
    }

    const reg = await getRegistration();
    if (!reg || !reg.pushManager) { emit('off'); return { ok: false, state: 'off', error: 'Não foi possível preparar o aparelho para avisos.' }; }

    const key = await getServerKey();
    if (!key) { emit('off'); return { ok: false, state: 'off', error: 'Servidor de avisos indisponível. Tente mais tarde.' }; }

    let createdHere = false;
    try {
      let sub = await reg.pushManager.getSubscription();
      if (sub && !sameKey(sub.options?.applicationServerKey as ArrayBuffer | null, key)) {
        await sub.unsubscribe().catch(() => {});
        sub = null;
      }
      if (!sub) {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource });
        createdHere = true;
      }
      const saved = await saveOnServer(sub);
      if (!saved) {
        if (createdHere) await sub.unsubscribe().catch(() => {});
        emit('off');
        return { ok: false, state: 'off', error: 'Não foi possível salvar o aparelho. Verifique a internet.' };
      }
      emit('on');
      return { ok: true, state: 'on' };
    } catch (e: any) {
      emit('off');
      return { ok: false, state: 'off', error: String(e?.message || 'Falha ao ativar os avisos') };
    }
  })().finally(() => {
    enablePushInFlight = null;
  });
  return enablePushInFlight;
}

/** Desliga os avisos neste aparelho. */
export async function disablePush(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      const headers = await getAuthHeaders();
      await fetch('/api/push/subscribe', { method: 'DELETE', headers, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
  } catch (_e) {}
  await getPushState();
}

/** Manda um aviso de teste para os aparelhos desta conta. */
export async function sendTestPush(delaySeconds = 0): Promise<{ ok: boolean; message: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers,
      keepalive: true,
      body: JSON.stringify({ url: typeof window !== 'undefined' ? window.location.pathname : '/', delaySeconds }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, message: json?.error || 'Falha no teste' };
    return { ok: true, message: 'Aviso enviado! Ele deve aparecer em alguns segundos.' };
  } catch {
    return { ok: false, message: 'Sem conexão com o servidor' };
  }
}

/**
 * Escuta os avisos push que chegam com o app aberto (o service worker repassa),
 * para tocar o som e mostrar o aviso na tela também.
 */
export function onPushMessage(cb: (payload: any) => void): () => void {
  if (!supported()) return () => {};
  const handler = (event: MessageEvent) => {
    if (event?.data?.type === 'acaifood-push') cb(event.data.payload || {});
  };
  navigator.serviceWorker.addEventListener('message', handler);
  return () => navigator.serviceWorker.removeEventListener('message', handler);
}
