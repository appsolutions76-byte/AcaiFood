"use client";

import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  OctagonX,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Smartphone,
  ShieldCheck,
  BellRing,
  Radio,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/supabase';
import { APP_SHORT_BUILD_ID, type AppMode, type PresenceRoleBucket } from '@/lib/appVersion';
import { getLivePresenceSnapshot, subscribeLivePresence } from '@/lib/livePresenceStore';

type RoleCounts = Partial<Record<PresenceRoleBucket, number>>;

interface DeviceStatsResponse {
  migrationReady?: boolean;
  serverBuildId?: string;
  shortBuildId?: string;
  warning?: string;
  sessions?: {
    stats_version?: number;
    window_days?: number;
    total: number;
    unique_users: number;
    active_24h: number;
    sessions_24h?: number;
    stale_sessions?: number;
    total_all_sessions?: number;
    admin_total_sessions?: number;
    admin_extra_sessions?: number;
    by_role: RoleCounts;
    sessions_by_role?: RoleCounts;
  } | null;
  push?: {
    total: number;
    unique_users: number;
    by_role: RoleCounts;
  } | null;
  generated_at?: string;
}

const ROLE_LABELS: Array<{ key: PresenceRoleBucket; label: string; emoji: string }> = [
  { key: 'cliente', label: 'Clientes', emoji: '🛒' },
  { key: 'loja', label: 'Batedeiras/Lojas', emoji: '🏪' },
  { key: 'motoboy', label: 'Motoboys', emoji: '🛵' },
  { key: 'fornecedor', label: 'Fornecedores', emoji: '🏭' },
  { key: 'caminhao', label: 'Caminhões', emoji: '🚛' },
  { key: 'admin', label: 'Admin', emoji: '🛡️' },
  { key: 'visitante', label: 'Visitantes', emoji: '👀' },
];

function RolePills({
  counts,
  sessionsByRole,
  unitLabel,
}: {
  counts?: RoleCounts | null;
  sessionsByRole?: RoleCounts | null;
  unitLabel?: string;
}) {
  if (!counts) return null;
  const nonZero = ROLE_LABELS.filter((r) => Number(counts[r.key] || 0) > 0);
  if (nonZero.length === 0) {
    return <p className="text-[11px] text-zinc-400">Nenhum aparelho contabilizado</p>;
  }
  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {nonZero.map((r) => {
        const val = Number(counts[r.key] || 0);
        const sessVal = sessionsByRole ? Number(sessionsByRole[r.key] || 0) : 0;
        const tooltip =
          sessVal > val
            ? `${val} ${unitLabel || 'conta(s)'} única(s) · ${sessVal} sessões ativas`
            : undefined;
        return (
          <span
            key={r.key}
            title={tooltip}
            className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700"
          >
            {r.emoji} {r.label}: <strong className="text-zinc-950 dark:text-white">{val}</strong>
          </span>
        );
      })}
    </div>
  );
}

/**
 * R74: Painel de Controle Operacional do Admin (Visão Geral)
 * 1) Botão STOP / Parar App em 2 níveis (Pausar Novos Pedidos | Parar Tudo | Retomar)
 * 2) Contagem de Celulares: Em uso agora (Realtime Presence) + Logados (auth.sessions) + Push ativo
 */
export function AdminSystemControlCard() {
  const livePresence = useSyncExternalStore(
    subscribeLivePresence,
    getLivePresenceSnapshot,
    getLivePresenceSnapshot
  );

  const [appMode, setAppMode] = useState<AppMode>('OPEN');
  const [stopMessage, setStopMessage] = useState('');
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [stopUpdatedAt, setStopUpdatedAt] = useState<string | null>(null);
  const [activeOrdersCount, setActiveOrdersCount] = useState<number>(0);
  const [controlMigrationReady, setControlMigrationReady] = useState<boolean>(true);
  const [savingMode, setSavingMode] = useState<AppMode | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [deviceStats, setDeviceStats] = useState<DeviceStatsResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState<boolean>(false);
  const [cleaningAdminSessions, setCleaningAdminSessions] = useState<boolean>(false);
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null);
  const [broadcastingUpdate, setBroadcastingUpdate] = useState<boolean>(false);
  const [broadcastNotice, setBroadcastNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoadingStats(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return;

      const [ctrlRes, devRes] = await Promise.all([
        fetch('/api/admin/app-control', { headers, cache: 'no-store' }),
        fetch('/api/admin/active-devices', { headers, cache: 'no-store' }),
      ]);

      if (ctrlRes.ok) {
        const ctrlJson = await ctrlRes.json();
        setAppMode((ctrlJson.appMode || 'OPEN') as AppMode);
        setSavedMessage(ctrlJson.stopMessage || null);
        if (ctrlJson.stopMessage) setStopMessage(ctrlJson.stopMessage);
        setStopUpdatedAt(ctrlJson.stopUpdatedAt || null);
        setActiveOrdersCount(Number(ctrlJson.activeOrdersCount || 0));
        setControlMigrationReady(ctrlJson.migrationReady !== false);
      }

      if (devRes.ok) {
        const devJson = await devRes.json();
        setDeviceStats(devJson);
      }
    } catch {
      // mantém estado atual
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSetMode = async (targetMode: AppMode) => {
    if (savingMode) return;

    if (targetMode === 'PAUSED_NEW_ORDERS') {
      const ok = window.confirm(
        `PAUSAR NOVOS PEDIDOS?\n\n` +
          `• Nenhum cliente/loja poderá gerar novos pedidos ou Pix.\n` +
          `• Os ${activeOrdersCount} pedido(s) em andamento continuam funcionando normalmente até a entrega e validação do PIN.\n` +
          `• Ninguém será deslogado.`
      );
      if (!ok) return;
    } else if (targetMode === 'STOPPED') {
      const warnOrders =
        activeOrdersCount > 0
          ? `\n⚠️ ATENÇÃO: existem ${activeOrdersCount} pedido(s) em andamento agora!\nSe quiser deixar terminarem primeiro, use "Pausar Novos Pedidos".\n`
          : '';
      const ok = window.confirm(
        `PARAR TODO O APP (MANUTENÇÃO GERAL)?\n${warnOrders}\n` +
          `• Todos os aparelhos (exceto Admin) verão a tela de manutenção imediatamente.\n` +
          `• Novos pedidos/Pix serão bloqueados no servidor.\n` +
          `• Ninguém será deslogado — quando você clicar em Retomar, todos voltam logados.`
      );
      if (!ok) return;
      const typed = window.prompt('Para confirmar a parada total, digite PARAR');
      if (String(typed || '').trim().toUpperCase() !== 'PARAR') {
        setFeedback('Parada total cancelada.');
        return;
      }
    }

    setSavingMode(targetMode);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const confirmWord =
        targetMode === 'STOPPED' ? 'PARAR' : targetMode === 'PAUSED_NEW_ORDERS' ? 'PAUSAR' : 'RETOMAR';

      const res = await fetch('/api/admin/app-control', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: targetMode,
          message: targetMode === 'OPEN' ? '' : stopMessage.trim(),
          confirm: confirmWord,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setFeedback(`Erro: ${json?.error || 'Falha ao atualizar modo do app'}`);
        return;
      }

      setAppMode(targetMode);
      setSavedMessage(targetMode === 'OPEN' ? null : (json.stopMessage || null));
      setStopUpdatedAt(json.stopUpdatedAt || new Date().toISOString());
      if (targetMode === 'OPEN') setStopMessage('');
      window.dispatchEvent(new Event('acaifood:app-mode-changed'));

      setFeedback(
        targetMode === 'OPEN'
          ? '✅ App REABERTO! Todos os celulares voltam a operar normalmente.'
          : targetMode === 'PAUSED_NEW_ORDERS'
            ? '⏸️ Novos pedidos PAUSADOS. Entregas já ativas continuam normalmente.'
            : '🛑 App PARADO em manutenção geral (Admin continua liberado).'
      );
    } catch {
      setFeedback('Erro de conexão com o servidor.');
    } finally {
      setSavingMode(null);
    }
  };

  const handleCleanupOwnAdminSessions = async () => {
    if (cleaningAdminSessions) return;
    const ok = window.confirm(
      'LIMPAR MINHAS SESSÕES ANTIGAS DE ADMIN?\n\n' +
        '• Encerra apenas os logins antigos/extras da SUA conta de Admin em outras abas ou navegadores.\n' +
        '• Este aparelho atual continua logado normalmente.\n' +
        '• Lojas, fornecedores, motoboys, caminhões e clientes NÃO serão desconectados.'
    );
    if (!ok) return;

    setCleaningAdminSessions(true);
    setCleanupNotice(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/cleanup-admin-sessions', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setCleanupNotice(`⚠️ ${json?.error || 'Falha ao limpar sessões antigas do Admin.'}`);
        return;
      }
      const deleted = Number(json.deleted_sessions || 0);
      setCleanupNotice(
        deleted > 0
          ? `✅ ${deleted} sessão(ões) antiga(s) do Admin encerrada(s). Apenas este aparelho ficou ativo.`
          : '✅ Nenhuma sessão extra do Admin encontrada — apenas este aparelho está conectado.'
      );
      await loadAll();
    } catch {
      setCleanupNotice('⚠️ Erro de conexão ao limpar sessões antigas do Admin.');
    } finally {
      setCleaningAdminSessions(false);
    }
  };

  const currentBuild = deviceStats?.shortBuildId || APP_SHORT_BUILD_ID;
  const onCurrentVersion = livePresence.byBuild[currentBuild] || 0;
  const onOlderVersion = Math.max(0, livePresence.total - onCurrentVersion);

  const handleBroadcastSoftUpdate = async () => {
    if (broadcastingUpdate) return;
    const oldInfo =
      onOlderVersion > 0
        ? `• Há ${onOlderVersion} aparelho(s) aberto(s) em versão antiga agora.\n`
        : '• Todos os aparelhos abertos em versão antiga serão atualizados.\n';
    const ok = window.confirm(
      'ATUALIZAR CELULARES AGORA (SEM DESLOGAR)?\n\n' +
        oldInfo +
        '• Ninguém será deslogado (não pede senha de novo).\n' +
        '• Quem estiver livre na tela recarrega automaticamente na hora.\n' +
        '• Quem estiver no meio de um Pix, checkout ou chat recebe um aviso de 1 toque sem perder o pedido.'
    );
    if (!ok) return;

    setBroadcastingUpdate(true);
    setBroadcastNotice(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/broadcast-update', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setBroadcastNotice(`⚠️ ${json?.error || 'Falha ao disparar atualização para os celulares.'}`);
        return;
      }
      setBroadcastNotice(
        `✅ Sinal enviado (v.${json.shortBuildId || currentBuild})! Celulares em versão antiga estão atualizando sem perder o login.`
      );
    } catch {
      setBroadcastNotice('⚠️ Erro de conexão ao enviar sinal de atualização.');
    } finally {
      setBroadcastingUpdate(false);
    }
  };

  return (
    <div className="space-y-4 mb-6">
      {/* BLOCO 1: CONTROLE STOP / PARAR APP (2 NÍVEIS) */}
      <div
        className={`rounded-2xl border-2 p-4 sm:p-5 shadow-sm transition ${
          appMode === 'STOPPED'
            ? 'border-red-500 bg-red-50/80 dark:bg-red-950/30'
            : appMode === 'PAUSED_NEW_ORDERS'
              ? 'border-amber-500 bg-amber-50/80 dark:bg-amber-950/25'
              : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            {appMode === 'STOPPED' ? (
              <OctagonX className="w-6 h-6 text-red-600 dark:text-red-400 shrink-0" />
            ) : appMode === 'PAUSED_NEW_ORDERS' ? (
              <PauseCircle className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0" />
            ) : (
              <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <div>
              <h3 className="font-black text-sm sm:text-base text-zinc-900 dark:text-white flex items-center gap-2 flex-wrap">
                <span>Controle STOP / Operação do App</span>
                <span
                  className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                    appMode === 'STOPPED'
                      ? 'bg-red-600 text-white'
                      : appMode === 'PAUSED_NEW_ORDERS'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                  }`}
                >
                  {appMode === 'STOPPED'
                    ? '🛑 PARADO (MANUTENÇÃO)'
                    : appMode === 'PAUSED_NEW_ORDERS'
                      ? '⏸️ NOVOS PEDIDOS PAUSADOS'
                      : '🟢 APP ABERTO'}
                </span>
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Pedidos em andamento agora:{' '}
                <strong className={activeOrdersCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                  {activeOrdersCount}
                </strong>
                {' · '}
                Nenhuma opção abaixo desloga os usuários (auto-update silencioso ativo).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadAll}
            disabled={loadingStats}
            className="text-xs font-bold px-3 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>

        {!controlMigrationReady && (
          <div className="mb-3 text-xs font-bold text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-xl px-3 py-2 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Aplique a migration SQL R74 no Supabase para ativar os botões STOP e a contagem de sessões.</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
          <input
            type="text"
            value={stopMessage}
            onChange={(e) => setStopMessage(e.target.value)}
            maxLength={240}
            placeholder="Mensagem opcional aos usuários (ex.: Atualizando sistema, voltamos em 5 min)"
            className="flex-1 text-xs px-3 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500"
          />

          <div className="flex flex-wrap gap-2">
            {appMode !== 'OPEN' && (
              <button
                type="button"
                disabled={Boolean(savingMode)}
                onClick={() => handleSetMode('OPEN')}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <PlayCircle className="w-4 h-4" />
                <span>{savingMode === 'OPEN' ? 'Reabrindo...' : 'Retomar App'}</span>
              </button>
            )}

            {appMode !== 'PAUSED_NEW_ORDERS' && (
              <button
                type="button"
                disabled={Boolean(savingMode)}
                onClick={() => handleSetMode('PAUSED_NEW_ORDERS')}
                className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                title="Bloqueia novos pedidos e Pix, mas deixa entregas já ativas terminarem"
              >
                <PauseCircle className="w-4 h-4" />
                <span>{savingMode === 'PAUSED_NEW_ORDERS' ? 'Pausando...' : 'Pausar Novos Pedidos'}</span>
              </button>
            )}

            {appMode !== 'STOPPED' && (
              <button
                type="button"
                disabled={Boolean(savingMode)}
                onClick={() => handleSetMode('STOPPED')}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                title="Tela cheia de manutenção imediata para todos (exceto Admin)"
              >
                <OctagonX className="w-4 h-4" />
                <span>{savingMode === 'STOPPED' ? 'Parando...' : 'STOP — Parar Tudo'}</span>
              </button>
            )}
          </div>
        </div>

        {(savedMessage || stopUpdatedAt || feedback) && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            {feedback ? (
              <span className="font-bold text-purple-700 dark:text-purple-300">{feedback}</span>
            ) : savedMessage ? (
              <span className="text-zinc-600 dark:text-zinc-300">
                Aviso ativo: <strong>“{savedMessage}”</strong>
              </span>
            ) : (
              <span />
            )}
            {stopUpdatedAt && (
              <span className="text-zinc-400">
                Última alteração: {new Date(stopUpdatedAt).toLocaleString('pt-BR')}
              </span>
            )}
          </div>
        )}
      </div>

      {/* BLOCO 2: CELULARES LOGADOS & EM USO AGORA */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Card 1: Em uso agora (ao vivo - Realtime Presence) */}
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-zinc-900 p-4 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                <Radio className={`w-4 h-4 ${livePresence.connected ? 'text-emerald-500 animate-pulse' : 'text-zinc-400'}`} />
                Em uso agora (ao vivo)
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                v.{currentBuild}
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-3xl font-black text-zinc-950 dark:text-white">{livePresence.total}</span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                aparelho(s) aberto(s) · {livePresence.pwaCount} no app instalado
              </span>
            </div>
            {livePresence.total > 0 && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                Versão atual: <strong className="text-emerald-600 dark:text-emerald-400">{onCurrentVersion}</strong>
                {onOlderVersion > 0 && (
                  <>
                    {' · '}Versão antiga: <strong className="text-amber-600 dark:text-amber-400">{onOlderVersion}</strong>
                  </>
                )}
              </p>
            )}
            <RolePills counts={livePresence.byRole} />
          </div>

          {/* R82: Botão de atualização imediata sem deslogar ninguém */}
          <div className="mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800/80 space-y-1.5">
            <button
              type="button"
              disabled={broadcastingUpdate}
              onClick={handleBroadcastSoftUpdate}
              className={`w-full text-[11px] font-bold px-2.5 py-1.5 rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 border ${
                onOlderVersion > 0
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-500 shadow-sm'
                  : 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/80'
              }`}
              title="Atualiza na hora todos os celulares abertos em versão antiga sem deslogar ninguém e sem interromper Pix/checkout"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${broadcastingUpdate ? 'animate-spin' : ''}`} />
              <span>
                {broadcastingUpdate
                  ? 'Enviando atualização...'
                  : onOlderVersion > 0
                    ? `Atualizar ${onOlderVersion} celular(es) (sem deslogar)`
                    : 'Atualizar celulares (sem deslogar)'}
              </span>
            </button>
            {broadcastNotice && (
              <p className="text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 leading-snug">
                {broadcastNotice}
              </p>
            )}
          </div>
        </div>

        {/* Card 2: Contas logadas (R81: destaque em contas únicas + filtro 7 dias + limpeza de sessões do Admin) */}
        <div className="rounded-2xl border border-purple-200 dark:border-purple-900/60 bg-white dark:bg-zinc-900 p-4 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-purple-500" />
                {deviceStats?.sessions?.stats_version === 2
                  ? `Contas logadas (${deviceStats.sessions.window_days || 7}d)`
                  : 'Contas logadas'}
              </span>
              {deviceStats?.sessions && (
                <span
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 shrink-0"
                  title={
                    deviceStats.sessions.sessions_24h !== undefined
                      ? `${deviceStats.sessions.active_24h} conta(s) única(s) · ${deviceStats.sessions.sessions_24h} sessão(ões) nas últimas 24h`
                      : 'Sessões ativas nas últimas 24h'
                  }
                >
                  24h: {deviceStats.sessions.active_24h}
                </span>
              )}
            </div>
            {deviceStats?.sessions ? (
              <>
                <div className="mt-1.5 flex items-baseline gap-2 flex-wrap">
                  <span className="text-3xl font-black text-zinc-950 dark:text-white">
                    {deviceStats.sessions.unique_users}
                  </span>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    conta(s) única(s) · {deviceStats.sessions.total} sessão(ões)
                  </span>
                </div>
                {deviceStats.sessions.stats_version === 2 ? (
                  Number(deviceStats.sessions.stale_sessions || 0) > 0 && (
                    <p className="text-[10px] text-zinc-400 mt-0.5">
                      +{deviceStats.sessions.stale_sessions} sessão(ões) antiga(s) (&gt;{deviceStats.sessions.window_days || 7}d) ignorada(s)
                    </p>
                  )
                ) : (
                  <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
                    Pílulas ainda exibem sessões brutas — rode a migration SQL R81 para agrupar por conta única.
                  </p>
                )}
                <RolePills
                  counts={deviceStats.sessions.by_role}
                  sessionsByRole={deviceStats.sessions.sessions_by_role}
                  unitLabel="conta(s)"
                />
              </>
            ) : (
              <p className="text-xs text-zinc-400 mt-3">
                {deviceStats?.warning || (loadingStats ? 'Carregando sessões...' : 'Sem dados ainda')}
              </p>
            )}
          </div>

          {/* Botão rápido para encerrar apenas sessões extras antigas do próprio Admin */}
          {deviceStats?.sessions && (
            <div className="mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800/80 space-y-1.5">
              <button
                type="button"
                disabled={cleaningAdminSessions}
                onClick={handleCleanupOwnAdminSessions}
                className="w-full text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/50 dark:hover:bg-purple-900/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/80 flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                title="Encerra apenas suas sessões antigas de Admin, mantendo este aparelho conectado e sem desconectar lojas, motoboys ou clientes"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {cleaningAdminSessions
                    ? 'Limpando sessões do Admin...'
                    : Number(deviceStats.sessions.admin_extra_sessions || 0) > 0
                      ? `Limpar ${deviceStats.sessions.admin_extra_sessions} sessão(ões) antiga(s) do Admin`
                      : 'Limpar minhas outras sessões (Admin)'}
                </span>
              </button>
              {cleanupNotice && (
                <p className="text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 leading-snug">
                  {cleanupNotice}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Card 3: Aparelhos com Push ativo */}
        <div className="rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-white dark:bg-zinc-900 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <BellRing className="w-4 h-4 text-blue-500" />
              Push ativo (app fechado)
            </span>
          </div>
          {deviceStats?.push ? (
            <>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-3xl font-black text-zinc-950 dark:text-white">
                  {deviceStats.push.total}
                </span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  aparelhos ({deviceStats.push.unique_users} contas)
                </span>
              </div>
              <RolePills counts={deviceStats.push.by_role} />
            </>
          ) : (
            <p className="text-xs text-zinc-400 mt-3">
              {deviceStats?.warning || (loadingStats ? 'Carregando Push...' : 'Sem dados ainda')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
