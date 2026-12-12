"use client";

// R69 (11/12/2026): alerta do admin para pedidos pagos que a loja não aceitou e corridas
// prontas sem motoboy. Atualiza a cada 30 s, toca o alerta quando aparece um novo pedido parado
// e mostra quantas lojas/motoboys estão com aviso push ativo.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Phone, Bell, BellRing } from 'lucide-react';
import { getAuthHeaders } from '@/lib/supabase';
import { triggerAlert } from '@/lib/appNotify';
import { enablePush, getPushState, getLastPushState, subscribePushState, sendTestPush, type PushState } from '@/lib/pushClient';

type StuckItem = {
  id: string;
  orderNumber: number | null;
  kind: 'loja' | 'motoboy';
  minutes: number;
  totalAmount: number;
  storeName: string;
  storePhone: string | null;
  city: string | null;
  storeBairro: string | null;
  deliveryBairro: string | null;
};
type Coverage = { lojas: number; motoboys: number; admins: number; aparelhos: number };

function onlyDigits(s: string | null) {
  return String(s || '').replace(/\D/g, '');
}
function waLink(phone: string | null, text: string) {
  let d = onlyDigits(phone);
  if (!d) return null;
  if (d.length <= 11) d = `55${d}`;
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}

export function AdminStuckOrdersAlert() {
  const [items, setItems] = useState<StuckItem[]>([]);
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const [push, setPush] = useState<PushState>('off');
  const [msg, setMsg] = useState('');
  const seen = useRef<Set<string>>(new Set());
  const firstLoad = useRef(true);

  const load = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return;
      const res = await fetch('/api/admin/stuck-orders', { headers, cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json();
      const list: StuckItem[] = Array.isArray(json?.items) ? json.items : [];
      setItems(list);
      if (json?.coverage) setCoverage(json.coverage);
      // alerta sonoro só para pedido parado novo (não na primeira carga)
      for (const it of list) {
        const key = `${it.kind}:${it.id}`;
        if (!seen.current.has(key)) {
          seen.current.add(key);
          if (!firstLoad.current) {
            triggerAlert('pedido', `parado-${key}`,
              it.kind === 'loja' ? `⚠️ Pedido parado${it.orderNumber ? ` #${it.orderNumber}` : ''}` : `⚠️ Corrida sem motoboy${it.orderNumber ? ` #${it.orderNumber}` : ''}`,
              it.kind === 'loja' ? `${it.storeName} não aceitou há ${it.minutes} min.` : `${it.storeName}: pronto há ${it.minutes} min e ninguém aceitou.`);
          }
        }
      }
      firstLoad.current = false;
    } catch (_e) {}
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      load();
    }, 30000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    const offP = subscribePushState(() => setPush(getLastPushState()));
    getPushState().then(() => enablePush({ silent: true })).catch(() => {});
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); offP(); };
  }, [load]);

  // R71: desloga todas as contas (menos a deste admin) e força os apps abertos a recarregar
  const [forcing, setForcing] = useState(false);
  const forceLogoutAll = async () => {
    if (forcing) return;
    const ok = window.confirm('Deslogar TODAS as contas (lojas, motoboys e clientes)?\n\nTodos os aparelhos vão sair da conta e recarregar o app com a versão nova. Cada pessoa terá que entrar de novo com e-mail e senha.\n\nSua conta de admin continua logada.');
    if (!ok) return;
    const typed = window.prompt('Para confirmar, digite DESLOGAR');
    if (String(typed || '').trim().toUpperCase() !== 'DESLOGAR') { setMsg('Cancelado.'); return; }
    setForcing(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/force-logout-all', { method: 'POST', headers, body: JSON.stringify({ confirm: 'DESLOGAR' }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setMsg(json?.error || 'Falha ao deslogar as contas');
      else setMsg(`Pronto: ${json?.sessions_closed ?? 0} sessão(ões) encerrada(s). Os apps abertos saem e recarregam em até 1 minuto.`);
    } catch (_e) {
      setMsg('Sem conexão com o servidor');
    } finally {
      setForcing(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Avisos push do admin + cobertura */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        {push === 'on' ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-bold px-2.5 py-1 rounded-full border border-purple-500/40 text-purple-700 dark:text-purple-300 bg-purple-500/10">
              <BellRing size={12} /> Avisos de pedido parado ativos neste aparelho
            </span>
            <button type="button" onClick={async () => setMsg((await sendTestPush()).message)} className="font-bold px-2.5 py-1 rounded-full border border-zinc-300 dark:border-zinc-700 hover:border-purple-400 cursor-pointer">
              Testar aviso
            </button>
          </>
        ) : push === 'off' ? (
          <button type="button" onClick={async () => { const r = await enablePush(); setMsg(r.ok ? 'Avisos ativados neste aparelho.' : (r.error || '')); }} className="inline-flex items-center gap-1.5 font-black px-3 py-1 rounded-full bg-purple-600 hover:bg-purple-700 text-white cursor-pointer">
            <Bell size={13} /> Receber aviso de pedido parado neste aparelho
          </button>
        ) : (
          <span className="font-bold px-2.5 py-1 rounded-full border border-zinc-400/40 text-zinc-600 dark:text-zinc-400">
            {push === 'denied' ? 'Notificações bloqueadas neste navegador' : 'Este navegador não recebe avisos push'}
          </span>
        )}
        {coverage && (
          <span className="font-semibold text-zinc-600 dark:text-zinc-400">
            Com aviso push ativo: <b>{coverage.lojas}</b> loja(s) · <b>{coverage.motoboys}</b> motoboy(s) · <b>{coverage.admins}</b> admin(s)
          </span>
        )}
        <button type="button" disabled={forcing} onClick={forceLogoutAll} className="ml-auto font-black px-3 py-1 rounded-full border-2 border-red-500 text-red-600 dark:text-red-400 hover:bg-red-500 hover:text-white cursor-pointer disabled:opacity-60" title="Todos saem da conta e o app recarrega com a versão nova">
          {forcing ? 'Deslogando…' : 'Deslogar todas as contas'}
        </button>
        {msg && <span className="font-semibold text-purple-600 dark:text-purple-300">{msg}</span>}
      </div>

      {items.length > 0 && (
        <div className="rounded-2xl border-2 border-red-500 bg-red-50 dark:bg-red-950/40 p-4 space-y-3">
          <div className="flex items-center gap-2 text-red-700 dark:text-red-300 font-black">
            <AlertTriangle size={18} className="animate-pulse" />
            {items.length} pedido(s) parado(s): ligue ou chame no WhatsApp
          </div>
          <div className="space-y-2">
            {items.map((it) => {
              const num = it.orderNumber ? `#${it.orderNumber}` : '';
              const text = it.kind === 'loja'
                ? `Olá! Aqui é do AçaíFood. O pedido ${num} já foi pago e está esperando vocês aceitarem no app. Pode abrir o painel, por favor?`
                : `Olá! Aqui é do AçaíFood. O pedido ${num} está pronto e ainda não tem motoboy. Vocês conseguem ajudar a chamar um entregador?`;
              const wa = waLink(it.storePhone, text);
              const tel = onlyDigits(it.storePhone);
              return (
                <div key={`${it.kind}-${it.id}`} className="flex flex-wrap items-center gap-2 bg-white dark:bg-zinc-900 rounded-xl border border-red-200 dark:border-red-900 px-3 py-2">
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${it.kind === 'loja' ? 'bg-amber-500 text-white' : 'bg-orange-600 text-white'}`}>
                    {it.kind === 'loja' ? 'LOJA NÃO ACEITOU' : 'SEM MOTOBOY'}
                  </span>
                  <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100">{it.storeName} {num}</span>
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">
                    há <b className="text-red-600">{it.minutes} min</b> · R$ {it.totalAmount.toFixed(2).replace('.', ',')}
                    {it.city ? ` · ${it.city}` : ''}{it.kind === 'motoboy' && it.deliveryBairro ? ` → ${it.deliveryBairro}` : ''}
                  </span>
                  <span className="flex-1" />
                  {tel && (
                    <a href={`tel:+${tel.length <= 11 ? '55' + tel : tel}`} className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-zinc-900">
                      <Phone size={12} /> Ligar
                    </a>
                  )}
                  {wa && (
                    <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-600 text-white">
                      WhatsApp
                    </a>
                  )}
                  {!tel && <span className="text-[11px] text-zinc-500">loja sem telefone no cadastro</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
