"use client";

// R68d (11/12/2026): central de alertas do painel do parceiro.
// - Indicador "Tempo real conectado/desconectado"
// - Botão para ativar as notificações do celular/computador
// - Aviso grande na tela quando chega pedido (loja) ou corrida (motoboy)
// R69: avisos push (chegam com o app fechado), botão de teste e repasse do push para o aviso na tela.

import React, { useEffect, useState } from 'react';
import { Bell, BellOff, BellRing, X } from 'lucide-react';
import {
  getCurrentAlert,
  subscribeAlert,
  dismissAlert,
  getRealtimeStatus,
  subscribeRealtimeStatus,
  triggerAlert,
  type AppAlert,
  type RealtimeStatus,
} from '@/lib/appNotify';
import {
  enablePush,
  getPushState,
  getLastPushState,
  subscribePushState,
  sendTestPush,
  onPushMessage,
  type PushState,
} from '@/lib/pushClient';

const RT_LABEL: Record<RealtimeStatus, { text: string; dot: string; box: string }> = {
  connected: { text: 'Tempo real conectado', dot: 'bg-emerald-500', box: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10' },
  connecting: { text: 'Conectando tempo real…', dot: 'bg-amber-500 animate-pulse', box: 'border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10' },
  error: { text: 'Tempo real desconectado (atualizando a cada 15 s)', dot: 'bg-red-500', box: 'border-red-500/40 text-red-700 dark:text-red-300 bg-red-500/10' },
  off: { text: 'Tempo real pausado', dot: 'bg-zinc-400', box: 'border-zinc-400/40 text-zinc-600 dark:text-zinc-400 bg-zinc-500/10' },
};

export function PartnerAlertCenter() {
  const [alert, setAlert] = useState<AppAlert | null>(null);
  const [rt, setRt] = useState<RealtimeStatus>('off');
  const [push, setPush] = useState<PushState>('off');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setAlert(getCurrentAlert());
    setRt(getRealtimeStatus());
    const offA = subscribeAlert(() => setAlert(getCurrentAlert()));
    const offR = subscribeRealtimeStatus(() => setRt(getRealtimeStatus()));
    const offP = subscribePushState(() => setPush(getLastPushState()));

    // Quem já tinha permitido as notificações é inscrito no push sem precisar tocar em nada
    getPushState().then(() => enablePush({ silent: true })).catch(() => {});

    // Push que chega com o app aberto: toca o som e mostra o aviso na tela
    const offM = onPushMessage((p) => {
      const kind = p?.kind === 'corrida' ? 'corrida' : p?.kind === 'pedido' ? 'pedido' : null;
      if (!kind) return;
      triggerAlert(kind, String(p.orderId || p.tag || Date.now()), String(p.title || ''), String(p.body || ''), { skipSystemNotification: true });
    });
    return () => { offA(); offR(); offP(); offM(); };
  }, []);

  const rtInfo = RT_LABEL[rt];

  const activate = async () => {
    setBusy(true);
    setMsg(null);
    const r = await enablePush();
    setBusy(false);
    if (r.ok) setMsg({ ok: true, text: 'Pronto! Você vai receber pedidos e corridas mesmo com o app fechado.' });
    else if (r.error) setMsg({ ok: false, text: r.error });
  };

  // O servidor espera 10 s antes de mandar: dá tempo de fechar/minimizar o app e ver o aviso chegar
  const test = async () => {
    setBusy(true);
    setMsg({ ok: true, text: 'Agora feche ou minimize o app: o aviso de teste chega em uns 10 segundos.' });
    const r = await sendTestPush(10);
    setBusy(false);
    setMsg({ ok: r.ok, text: r.ok ? 'Aviso de teste enviado.' : r.message });
  };

  return (
    <>
      <div className="max-w-6xl mx-auto px-3 sm:px-4 pt-2 flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border ${rtInfo.box}`}>
          <span className={`w-2 h-2 rounded-full ${rtInfo.dot}`} />
          {rtInfo.text}
        </span>

        {push === 'off' && (
          <button
            type="button"
            disabled={busy}
            onClick={activate}
            className="inline-flex items-center gap-1.5 text-[11px] font-black px-3 py-1 rounded-full bg-purple-600 hover:bg-purple-700 text-white shadow-sm cursor-pointer active:scale-95 disabled:opacity-60 animate-pulse"
          >
            <Bell size={13} /> {busy ? 'Ativando…' : 'Ativar avisos de pedidos (mesmo com app fechado)'}
          </button>
        )}
        {push === 'on' && (
          <>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border border-purple-500/40 text-purple-700 dark:text-purple-300 bg-purple-500/10">
              <BellRing size={12} /> Avisos ativos, até com o app fechado
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={test}
              className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-purple-400 cursor-pointer active:scale-95 disabled:opacity-60"
            >
              {busy ? 'Aguardando 10 s…' : 'Testar aviso (com app fechado)'}
            </button>
          </>
        )}
        {push === 'denied' && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border border-red-400/50 text-red-600 dark:text-red-400" title="Libere em: ícone ao lado do endereço → Notificações → Permitir">
            <BellOff size={12} /> Notificações bloqueadas: libere nas configurações do site e recarregue
          </span>
        )}
        {push === 'ios-needs-install' && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border border-amber-400/50 text-amber-700 dark:text-amber-300 bg-amber-500/10">
            <Bell size={12} /> iPhone: toque em Compartilhar → &quot;Adicionar à Tela de Início&quot; e abra por lá para receber avisos
          </span>
        )}
        {push === 'unsupported' && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border border-zinc-400/40 text-zinc-600 dark:text-zinc-400">
            <BellOff size={12} /> Este navegador não recebe avisos com o app fechado (use o Chrome)
          </span>
        )}
        {msg && (
          <span className={`text-[11px] font-semibold ${msg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
            {msg.text}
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
