// R68d (11/12/2026): alertas de pedido novo (loja) e corrida nova (motoboy/caminhão)
// além do som: vibração, notificação do sistema (barra do celular/computador),
// título da aba piscando e um aviso grande na tela até a pessoa fechar.
// Também guarda o estado do tempo real (Realtime) para mostrar na tela.

import { playNewOrderChime, playDeliveryAlertTone } from './soundAlerts';

export type AlertKind = 'pedido' | 'corrida';
export type AppAlert = { id: string; kind: AlertKind; title: string; body: string; at: number };
export type RealtimeStatus = 'off' | 'connecting' | 'connected' | 'error';

const ALERT_DEDUPE_MS = 2 * 60 * 1000; // o mesmo pedido não alerta duas vezes em 2 min
const REPEAT_SOUND_MS = [8000, 16000]; // repete o som 2x se ninguém fechar o aviso

const seenKeys = new Map<string, number>();
let currentAlert: AppAlert | null = null;
const alertListeners = new Set<() => void>();
let repeatTimers: ReturnType<typeof setTimeout>[] = [];

let realtimeStatus: RealtimeStatus = 'off';
const realtimeListeners = new Set<() => void>();

let titleTimer: ReturnType<typeof setInterval> | null = null;
let originalTitle = '';

function emitAlert() {
  alertListeners.forEach((cb) => { try { cb(); } catch (_e) {} });
}

function emitRealtime() {
  realtimeListeners.forEach((cb) => { try { cb(); } catch (_e) {} });
}

// ---------- Estado do tempo real ----------
export function setRealtimeStatus(status: RealtimeStatus) {
  if (realtimeStatus === status) return;
  realtimeStatus = status;
  emitRealtime();
}

export function getRealtimeStatus(): RealtimeStatus {
  return realtimeStatus;
}

export function subscribeRealtimeStatus(cb: () => void): () => void {
  realtimeListeners.add(cb);
  return () => { realtimeListeners.delete(cb); };
}

// ---------- Aviso na tela ----------
export function getCurrentAlert(): AppAlert | null {
  return currentAlert;
}

export function subscribeAlert(cb: () => void): () => void {
  alertListeners.add(cb);
  return () => { alertListeners.delete(cb); };
}

export function dismissAlert() {
  currentAlert = null;
  repeatTimers.forEach(clearTimeout);
  repeatTimers = [];
  stopTitleFlash();
  emitAlert();
}

// ---------- Permissão de notificação do sistema ----------
export function notificationPermission(): 'granted' | 'denied' | 'default' | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<string> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    emitAlert(); // atualiza quem mostra o botão de permissão
    return result;
  } catch (_e) {
    return Notification.permission;
  }
}

async function showSystemNotification(title: string, body: string, tag: string) {
  if (notificationPermission() !== 'granted') return;
  const options: any = {
    body,
    tag,
    renotify: true,
    requireInteraction: true,
    icon: '/icon-192x192.png',
    badge: '/icon-192x192.png',
    vibrate: [300, 150, 300, 150, 600],
    data: { url: typeof window !== 'undefined' ? window.location.pathname : '/' },
  };
  // No Android o Chrome só mostra notificação pelo service worker
  try {
    const reg = typeof navigator !== 'undefined' && navigator.serviceWorker
      ? await navigator.serviceWorker.getRegistration()
      : undefined;
    if (reg) {
      await reg.showNotification(title, options);
      return;
    }
  } catch (_e) {}
  try {
    // eslint-disable-next-line no-new
    new Notification(title, options);
  } catch (_e) {}
}

let titleStopTimer: ReturnType<typeof setTimeout> | null = null;

function startTitleFlash(text: string) {
  if (typeof document === 'undefined') return;
  stopTitleFlash();
  originalTitle = document.title;
  let on = false;
  titleTimer = setInterval(() => {
    on = !on;
    document.title = on ? `🔔 ${text}` : originalTitle;
  }, 1000);
  // para sozinho em 60 s
  titleStopTimer = setTimeout(stopTitleFlash, 60000);
}

function stopTitleFlash() {
  if (titleStopTimer) {
    clearTimeout(titleStopTimer);
    titleStopTimer = null;
  }
  if (titleTimer) {
    clearInterval(titleTimer);
    titleTimer = null;
    if (typeof document !== 'undefined' && originalTitle) document.title = originalTitle;
  }
}

/**
 * Dispara o alerta completo (som + vibração + notificação + aviso na tela).
 * `key` identifica o pedido/corrida: o mesmo key não alerta de novo por 2 minutos,
 * então o Realtime e a checagem periódica podem chamar sem duplicar o aviso.
 */
export function triggerAlert(kind: AlertKind, key: string, title: string, body: string, opts?: { skipSystemNotification?: boolean }) {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (seenKeys.size > 100) {
    for (const [k, ts] of seenKeys) {
      if (now - ts >= ALERT_DEDUPE_MS) seenKeys.delete(k);
    }
  }
  const dedupeKey = `${kind}:${key}`;
  const last = seenKeys.get(dedupeKey);
  if (last && now - last < ALERT_DEDUPE_MS) return;
  seenKeys.set(dedupeKey, now);

  const play = () => {
    try {
      if (kind === 'pedido') playNewOrderChime();
      else playDeliveryAlertTone();
    } catch (_e) {}
  };
  play();

  try {
    if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 600]);
  } catch (_e) {}

  currentAlert = { id: dedupeKey, kind, title, body, at: now };
  repeatTimers.forEach(clearTimeout);
  repeatTimers = REPEAT_SOUND_MS.map((ms) => setTimeout(() => {
    if (currentAlert && currentAlert.id === dedupeKey) play();
  }, ms));
  emitAlert();

  // R69: se o aviso veio por push, a notificação do sistema já foi mostrada pelo service worker
  if (!opts?.skipSystemNotification) showSystemNotification(title, body, dedupeKey);
  startTitleFlash(title);
}
