"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { RefreshCw, PauseCircle, ShieldAlert, Sparkles, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAppStore } from '@/store/useAppStore';
import {
  APP_BUILD_ID,
  APP_PRESENCE_CHANNEL,
  APP_SHORT_BUILD_ID,
  DEFAULT_PAUSED_MESSAGE,
  DEFAULT_STOPPED_MESSAGE,
  resolvePresenceRoleBucket,
  type AppMode,
} from '@/lib/appVersion';
import { publishPresenceState, clearPresenceSnapshot } from '@/lib/livePresenceStore';

const RELOAD_GUARD_KEY = 'acaifood_auto_reloaded_build';
const DEVICE_ID_KEY = 'acaifood_device_session_id';

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    const existing = window.sessionStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const next =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(DEVICE_ID_KEY, next);
    return next;
  } catch {
    return `dev-${Date.now()}`;
  }
}

function isRunningAsPwa(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true ||
      document.referrer.includes('android-app://')
    );
  } catch {
    return false;
  }
}

/**
 * Limpa apenas o cache volátil de pedidos/usuários no localStorage,
 * preservando 100% a sessão do Supabase (sb-*) e o login do usuário.
 */
function clearVolatileAppCacheOnly() {
  try {
    const raw = window.localStorage.getItem('acaifood-storage-v4');
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.state) {
      const me = parsed.state.currentUser;
      parsed.state.orders = [];
      parsed.state.users = me?.id ? { [me.id]: me } : {};
      delete parsed.state._buildId;
      window.localStorage.setItem('acaifood-storage-v4', JSON.stringify(parsed));
    }
  } catch {
    // Nunca apaga tokens sb-* do Supabase
  }
}

function isUserBusyInteracting(pathname: string): boolean {
  if (typeof document === 'undefined') return true;
  if (
    pathname.startsWith('/login') ||
    pathname.startsWith('/cadastro') ||
    pathname.startsWith('/redefinir-senha') ||
    pathname.startsWith('/admin')
  ) {
    return true;
  }
  const active = document.activeElement;
  if (active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) {
    return true;
  }
  // Evita interromper modais abertos (Pix, checkout, chat, mapa)
  if (document.querySelector('.fixed.inset-0')) {
    return true;
  }
  return false;
}

/**
 * R74: Componente global montado no RootLayout responsável por:
 * 1. Controle STOP / Parar App em 2 níveis (PAUSED_NEW_ORDERS e STOPPED) sem deslogar ninguém.
 * 2. Atualização silenciosa de versão após deploy na Vercel sem deslogar o usuário.
 * 3. Presença ao vivo via Supabase Realtime Presence (0 escritas no banco) para contagem no Admin.
 */
export function AppLifecycleGate() {
  const pathname = usePathname() || '/';
  const currentUser = useAppStore((s) => s.currentUser);
  const isAdminUser = String(currentUser?.role || '').toLowerCase() === 'admin';
  const isAdminRoute = pathname.startsWith('/admin');
  const isAuthRoute =
    pathname.startsWith('/login') ||
    pathname.startsWith('/redefinir-senha');

  const [appMode, setAppMode] = useState<AppMode>('OPEN');
  const [stopMessage, setStopMessage] = useState<string | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);

  const [updateAvailable, setUpdateAvailable] = useState<string | null>(null);
  const [dismissedUpdate, setDismissedUpdate] = useState(false);
  const [reloading, setReloading] = useState(false);

  const prevModeRef = useRef<AppMode>('OPEN');
  const lastVersionCheckRef = useRef<number>(0);

  // =========================================================================
  // 1. CONTROLE STOP / MANUTENÇÃO (get_app_control)
  // =========================================================================
  const checkAppControl = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('get_app_control');
      if (error || !data) return;
      const row: any = Array.isArray(data) ? data[0] : data;
      const rawMode = String(row?.app_mode || 'OPEN').toUpperCase();
      const nextMode: AppMode =
        rawMode === 'STOPPED' || rawMode === 'PAUSED_NEW_ORDERS' ? (rawMode as AppMode) : 'OPEN';
      const nextMsg = typeof row?.stop_message === 'string' && row.stop_message.trim()
        ? row.stop_message.trim()
        : null;

      setAppMode(nextMode);
      setStopMessage(nextMsg);

      const prev = prevModeRef.current;
      prevModeRef.current = nextMode;

      // Pausa/retoma Realtime automaticamente quando entrar/sair do modo STOPPED (exceto admin)
      if (!isAdminUser && !isAdminRoute) {
        if (nextMode === 'STOPPED' && prev !== 'STOPPED') {
          window.dispatchEvent(new Event('acaifood:app-stopped'));
        } else if (nextMode !== 'STOPPED' && prev === 'STOPPED') {
          window.dispatchEvent(new Event('acaifood:app-resumed'));
        }
      }
    } catch {
      // Sem internet: mantém estado atual
    }
  }, [isAdminUser, isAdminRoute]);

  useEffect(() => {
    checkAppControl();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      checkAppControl();
    }, 25000);

    const onVisibility = () => {
      if (!document.hidden) checkAppControl();
    };
    const onManualSync = () => checkAppControl();

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('acaifood:app-mode-changed', onManualSync);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('acaifood:app-mode-changed', onManualSync);
    };
  }, [checkAppControl]);

  // =========================================================================
  // 2. ATUALIZAÇÃO AUTOMÁTICA SEM DESLOGAR (/api/app-version)
  // =========================================================================
  const applyCleanUpdate = useCallback(async (targetBuildId?: string | null) => {
    if (reloading) return;
    setReloading(true);
    try {
      if (targetBuildId) {
        window.sessionStorage.setItem(RELOAD_GUARD_KEY, targetBuildId);
      }
      clearVolatileAppCacheOnly();
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) await reg.update().catch(() => {});
      }
    } catch {
      // segue para reload
    }
    window.location.reload();
  }, [reloading]);

  const checkNewBuild = useCallback(
    async (reason: 'init' | 'visibility' | 'interval' | 'broadcast', _hintedBuildId?: string | null) => {
      if (typeof window === 'undefined') return;
      // Em ambiente local de desenvolvimento não dispara auto-reload
      if (!APP_BUILD_ID || APP_BUILD_ID === 'dev' || APP_BUILD_ID.startsWith('local-')) return;

      const now = Date.now();
      // Em 'broadcast' (disparado pelo Admin) ou 'init', ignora o cooldown de 2 min
      if (reason !== 'init' && reason !== 'broadcast' && now - lastVersionCheckRef.current < 120000) return;
      lastVersionCheckRef.current = now;

      try {
        const res = await fetch('/api/app-version', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        const serverBuild = String(json?.buildId || '').trim();
        if (!serverBuild || serverBuild === 'dev' || serverBuild.startsWith('local-')) return;
        if (serverBuild === APP_BUILD_ID) return;

        // Já recarregou para esse build nesta sessão: não entra em loop
        const alreadyReloaded = window.sessionStorage.getItem(RELOAD_GUARD_KEY);
        if (alreadyReloaded === serverBuild) return;

        // Atualiza SW em segundo plano
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
        }

        // Ao voltar do segundo plano OU ao receber sinal imediato do Admin (R82) sem interação ativa:
        // atualiza silenciosamente na hora SEM deslogar o usuário
        if ((reason === 'visibility' || reason === 'broadcast') && !isUserBusyInteracting(pathname)) {
          await applyCleanUpdate(serverBuild);
          return;
        }

        // Caso contrário (ex.: modal Pix, checkout ou formulário aberto), exibe banner de 1 toque (sem perder login)
        setUpdateAvailable(serverBuild);
        setDismissedUpdate(false);
      } catch {
        // Sem internet
      }
    },
    [pathname, applyCleanUpdate]
  );

  const checkNewBuildRef = useRef(checkNewBuild);
  useEffect(() => {
    checkNewBuildRef.current = checkNewBuild;
  }, [checkNewBuild]);

  useEffect(() => {
    const tInit = setTimeout(() => checkNewBuild('init'), 15000);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      checkNewBuild('interval');
    }, 5 * 60 * 1000);

    const onVisibility = () => {
      if (!document.hidden) checkNewBuild('visibility');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(tInit);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [checkNewBuild]);

  // =========================================================================
  // 3. PRESENÇA AO VIVO (Realtime Presence — 0 escritas no PostgreSQL)
  // =========================================================================
  const presenceChannelRef = useRef<any>(null);
  const presenceHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const presenceRole = resolvePresenceRoleBucket(currentUser);
  const presenceUserId = currentUser?.id || null;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const deviceId = getOrCreateDeviceId();
    const pwa = isRunningAsPwa();

    const leavePresence = () => {
      if (presenceChannelRef.current) {
        try {
          presenceChannelRef.current.untrack();
          supabase.removeChannel(presenceChannelRef.current);
        } catch {}
        presenceChannelRef.current = null;
      }
      clearPresenceSnapshot();
    };

    const joinPresence = () => {
      if (presenceHideTimerRef.current) {
        clearTimeout(presenceHideTimerRef.current);
        presenceHideTimerRef.current = null;
      }
      const payload = {
        deviceId,
        role: presenceRole,
        loggedIn: Boolean(presenceUserId),
        buildId: APP_SHORT_BUILD_ID,
        pwa,
        onlineAt: new Date().toISOString(),
      };

      if (presenceChannelRef.current) {
        presenceChannelRef.current.track(payload).catch(() => {});
        return;
      }

      const ch = supabase.channel(APP_PRESENCE_CHANNEL, {
        config: { presence: { key: deviceId } },
      });
      ch.on('presence', { event: 'sync' }, () => {
        try {
          publishPresenceState(ch.presenceState() as any, true);
        } catch {}
      });
      // R82: escuta comando "Atualizar celulares (sem deslogar)" enviado pelo Admin
      ch.on('broadcast', { event: 'force_refresh' }, (msg: any) => {
        const hinted = typeof msg?.payload?.targetBuildId === 'string' ? msg.payload.targetBuildId : null;
        checkNewBuildRef.current('broadcast', hinted);
      });
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          ch.track(payload).catch(() => {});
          try {
            publishPresenceState(ch.presenceState() as any, true);
          } catch {}
        }
      });
      presenceChannelRef.current = ch;
    };

    if (!document.hidden) {
      joinPresence();
    }

    const onVisibility = () => {
      if (document.hidden) {
        if (!presenceHideTimerRef.current) {
          presenceHideTimerRef.current = setTimeout(() => {
            presenceHideTimerRef.current = null;
            if (document.hidden) leavePresence();
          }, 30000);
        }
      } else {
        joinPresence();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', leavePresence);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', leavePresence);
      if (presenceHideTimerRef.current) clearTimeout(presenceHideTimerRef.current);
      leavePresence();
    };
  }, [presenceRole, presenceUserId]);

  // =========================================================================
  // RENDERIZAÇÃO: TELA CHEIA (STOPPED), BANNER PAUSA E BANNER DE ATUALIZAÇÃO
  // =========================================================================

  // 1) Modo STOPPED (Parar tudo) — bloqueia todos exceto Admin e /login
  if (appMode === 'STOPPED' && !isAdminUser && !isAdminRoute && !isAuthRoute) {
    return (
      <div className="fixed inset-0 z-[9999] bg-zinc-950/98 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center text-white">
        <div className="max-w-md w-full bg-zinc-900 border border-purple-500/40 rounded-3xl p-7 shadow-2xl space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-red-500/15 border border-red-500/40 flex items-center justify-center">
            <ShieldAlert className="w-9 h-9 text-red-400" />
          </div>
          <div className="space-y-2">
            <span className="inline-block text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-red-500/20 text-red-300 border border-red-500/30">
              Manutenção Temporária
            </span>
            <h1 className="text-2xl font-black tracking-tight text-white">
              AçaíFood pausado no momento
            </h1>
            <p className="text-sm text-zinc-300 leading-relaxed">
              {stopMessage || DEFAULT_STOPPED_MESSAGE}
            </p>
          </div>
          <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-3 text-xs text-zinc-400">
            Sua conta continua conectada — assim que o app voltar, você entra direto sem precisar digitar senha novamente.
          </div>
          <button
            type="button"
            disabled={checkingStatus}
            onClick={async () => {
              setCheckingStatus(true);
              await checkAppControl();
              setCheckingStatus(false);
            }}
            className="w-full py-3.5 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${checkingStatus ? 'animate-spin' : ''}`} />
            <span>{checkingStatus ? 'Verificando...' : 'Verificar se já voltou'}</span>
          </button>
          <div className="pt-1">
            <a
              href="/login"
              className="text-[11px] text-zinc-500 hover:text-zinc-300 underline"
            >
              Acesso administrativo
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* 2) Banner de Pausa de Novos Pedidos (Nível 1) */}
      {appMode === 'PAUSED_NEW_ORDERS' && !isAdminRoute && !isAuthRoute && (
        <div className="fixed top-0 inset-x-0 z-[9990] bg-amber-500 text-zinc-950 px-3 py-2 shadow-lg border-b border-amber-600">
          <div className="max-w-4xl mx-auto flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold text-center">
            <PauseCircle className="w-4 h-4 shrink-0" />
            <span>{stopMessage || DEFAULT_PAUSED_MESSAGE}</span>
          </div>
        </div>
      )}

      {/* 3) Banner discreto para o Admin lembrar que o app está pausado/parado quando navegar fora do /admin */}
      {appMode !== 'OPEN' && isAdminUser && !isAdminRoute && (
        <div className="fixed bottom-4 left-4 z-[9990] bg-red-600 text-white px-3.5 py-2 rounded-full shadow-xl border border-red-400 text-xs font-black flex items-center gap-2">
          <ShieldAlert className="w-4 h-4" />
          <span>
            App em modo: {appMode === 'STOPPED' ? 'PARADO (Manutenção)' : 'NOVOS PEDIDOS PAUSADOS'}
          </span>
          <a href="/admin" className="underline ml-1">
            Painel
          </a>
        </div>
      )}

      {/* 4) Banner de Nova Versão Disponível (atualiza SEM deslogar) */}
      {updateAvailable && !dismissedUpdate && (
        <div
          className={`fixed inset-x-0 z-[9980] px-3 flex justify-center pointer-events-none ${
            appMode === 'PAUSED_NEW_ORDERS' && !isAdminRoute ? 'top-12' : 'top-3'
          }`}
        >
          <div className="pointer-events-auto max-w-md w-full bg-zinc-900/95 backdrop-blur-md text-white border border-purple-500/60 rounded-2xl px-3.5 py-2.5 shadow-2xl flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-purple-400 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-extrabold leading-tight">Nova versão do AçaíFood pronta!</p>
              <p className="text-[10px] text-zinc-400 leading-tight">Atualize em 1 segundo sem sair da sua conta.</p>
            </div>
            <button
              type="button"
              disabled={reloading}
              onClick={() => applyCleanUpdate(updateAvailable)}
              className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-extrabold text-xs shrink-0 cursor-pointer disabled:opacity-60 flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
              <span>{reloading ? 'Atualizando...' : 'Atualizar'}</span>
            </button>
            <button
              type="button"
              onClick={() => setDismissedUpdate(true)}
              aria-label="Fechar aviso"
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
