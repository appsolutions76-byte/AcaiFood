"use client";

// R68d (11/12/2026): central de alertas do painel do parceiro.
// - Indicador "Tempo real conectado/desconectado"
// - Botão para ativar as notificações do celular/computador
// - Aviso grande na tela quando chega pedido (loja) ou corrida (motoboy)

import React, { useEffect, useState } from 'react';
import { Bell, BellOff, X } from 'lucide-react';
import {
  getCurrentAlert,
  subscribeAlert,
  dismissAlert,
  getRealtimeStatus,
  subscribeRealtimeStatus,
  notificationPermission,
  requestNotificationPermission,
  type AppAlert,
  type RealtimeStatus,
} from '@/lib/appNotify';

const RT_LABEL: Record<RealtimeStatus, { text: string; dot: string; box: string }> = {
  connected: { text: 'Tempo real conectado', dot: 'bg-emerald-500', box: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10' },
  connecting: { text: 'Conectando tempo real…', dot: 'bg-amber-500 animate-pulse', box: 'border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10' },
  error: { text: 'Tempo real desconectado (atualizando a cada 15 s)', dot: 'bg-red-500', box: 'border-red-500/40 text-red-700 dark:text-red-300 bg-red-500/10' },
  off: { text: 'Tempo real pausado', dot: 'bg-zinc-400', box: 'border-zinc-400/40 text-zinc-600 dark:text-zinc-400 bg-zinc-500/10' },
};

export function PartnerAlertCenter() {
  const [alert, setAlert] = useState<AppAlert | null>(null);
  const [rt, setRt] = useState<RealtimeStatus>('off');
  const [perm, setPerm] = useState<string>('unsupported');

  useEffect(() => {
    setAlert(getCurrentAlert());
    setRt(getRealtimeStatus());
    setPerm(notificationPermission());
    const offA = subscribeAlert(() => {
      setAlert(getCurrentAlert());
      setPerm(notificationPermission());
    });
    const offR = subscribeRealtimeStatus(() => setRt(getRealtimeStatus()));
    return () => { offA(); offR(); };
  }, []);

  const rtInfo = RT_LABEL[rt];

  return (
    <>
      <div className="max-w-6xl mx-auto px-3 sm:px-4 pt-2 flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border ${rtInfo.box}`}>
          <span className={`w-2 h-2 rounded-full ${rtInfo.dot}`} />
          {rtInfo.text}
        </span>

        {perm === 'default' && (
          <button
            type="button"
            onClick={async () => { setPerm(await requestNotificationPermission()); }}
            className="inline-flex items-center gap-1.5 text-[11px] font-black px-3 py-1 rounded-full bg-purple-600 hover:bg-purple-700 text-white shadow-sm cursor-pointer active:scale-95"
          >
            <Bell size={13} /> Ativar notificações de pedidos
          </button>
        )}
        {perm === 'granted' && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border border-purple-500/40 text-purple-700 dark:text-purple-300 bg-purple-500/10">
            <Bell size={12} /> Notificações ativas
          </span>
        )}
        {perm === 'denied' && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border border-zinc-400/40 text-zinc-600 dark:text-zinc-400" title="Libere em: cadeado ao lado do endereço → Notificações → Permitir">
            <BellOff size={12} /> Notificações bloqueadas no navegador
          </span>
        )}
      </div>

      {alert && (
        <div className="fixed inset-x-0 top-2 z-[9998] flex justify-center px-3 pointer-events-none">
          <div className={`pointer-events-auto w-full max-w-md rounded-2xl shadow-2xl border-2 p-4 ${alert.kind === 'pedido' ? 'bg-emerald-600 border-emerald-300' : 'bg-orange-600 border-orange-300'} text-white`}>
            <div className="flex items-start gap-3">
              <div className="text-3xl leading-none animate-pulse">{alert.kind === 'pedido' ? '🛎️' : '🛵'}</div>
              <div className="flex-1 min-w-0">
                <p className="font-black text-lg leading-tight">{alert.title}</p>
                <p className="text-sm font-semibold opacity-95 mt-0.5">{alert.body}</p>
              </div>
              <button type="button" onClick={dismissAlert} className="shrink-0 p-1 rounded-lg hover:bg-white/20 cursor-pointer" aria-label="Fechar aviso">
                <X size={20} />
              </button>
            </div>
            <button
              type="button"
              onClick={() => { dismissAlert(); try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_e) {} }}
              className="mt-3 w-full bg-white text-zinc-900 font-black py-2.5 rounded-xl text-sm cursor-pointer active:scale-95"
            >
              {alert.kind === 'pedido' ? 'Ver pedido' : 'Ver corrida'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
