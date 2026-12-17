"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, Copy, Check, ExternalLink, RotateCcw } from 'lucide-react';
import { getAuthHeaders } from '@/lib/supabase';
import { triggerAlert } from '@/lib/appNotify';

type PendingRefundFeeItem = {
  orderId: string;
  orderCode: string;
  storeName: string;
  clientName: string;
  chargedAmount: number;
  feeAmount: number;
  transferId: string | null;
  since: string | null;
  reason: string | null;
};

const fmtBRL = (v: number) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const fmtDateTime = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo'
  });
};

export function AdminPendingRefundFeeAlert({
  pendingCountHint = 0,
  onFilterOrders,
  onInspectOrder
}: {
  pendingCountHint?: number;
  onFilterOrders?: () => void;
  onInspectOrder?: (orderId: string) => void;
}) {
  const [items, setItems] = useState<PendingRefundFeeItem[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const seen = useRef<Set<string>>(new Set());
  const firstLoad = useRef(true);

  const load = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return;
      const res = await fetch('/api/admin/refund-fee-pending', { headers, cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json().catch(() => ({}));
      const list: PendingRefundFeeItem[] = Array.isArray(json?.items) ? json.items : [];
      setItems(list);

      for (const it of list) {
        const key = `${it.orderId}:${it.transferId || 'pending'}`;
        if (!seen.current.has(key)) {
          seen.current.add(key);
          if (!firstLoad.current) {
            triggerAlert(
              'pedido',
              `refund-fee-${key}`,
              `⏳ Autorizar tarifa (${fmtBRL(it.feeAmount)}) — Pedido ${it.orderCode}`,
              `Loja: ${it.storeName} · Cliente: ${it.clientName}. Abra o app/painel do Asaas (Conta Master) e autorize a transferência.`
            );
          }
        }
      }
      firstLoad.current = false;
    } catch (_e) {}
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      load();
    }, 30000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [load, pendingCountHint]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(text);
      setTimeout(() => setCopiedId((prev) => (prev === text ? null : prev)), 2000);
    } catch (_e) {}
  };

  if (items.length === 0) return null;

  return (
    <div className="rounded-2xl border-2 border-indigo-400 dark:border-indigo-700 bg-indigo-50/90 dark:bg-indigo-950/40 p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-indigo-600 text-white font-black text-xs shrink-0">
            {items.length}
          </span>
          <div>
            <h3 className="text-xs sm:text-sm font-black text-indigo-950 dark:text-indigo-100 flex items-center gap-1.5">
              <Clock size={15} className="text-indigo-600 dark:text-indigo-400" />
              {items.length === 1
                ? '1 estorno aguardando autorização da tarifa no Asaas'
                : `${items.length} estornos aguardando autorização da tarifa no Asaas`}
            </h3>
            <p className="text-[11px] font-semibold text-indigo-800 dark:text-indigo-300">
              Abra o app/painel do Asaas (Conta Master) e autorize a transferência. Assim que autorizar, o estorno é concluído automaticamente.
            </p>
          </div>
        </div>
        {onFilterOrders && (
          <button
            type="button"
            onClick={onFilterOrders}
            className="text-[11px] font-bold px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
          >
            <RotateCcw size={12} /> Ver na aba Pedidos
          </button>
        )}
      </div>

      <div className="space-y-2">
        {items.map((it) => (
          <div
            key={it.orderId}
            className="rounded-xl bg-white dark:bg-zinc-900 border border-indigo-200 dark:border-indigo-900/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
          >
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-black text-zinc-900 dark:text-white">
                  Pedido {it.orderCode}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300">
                  Tarifa: {fmtBRL(it.feeAmount)}
                </span>
                {it.chargedAmount > 0 && (
                  <span className="text-[10px] font-semibold text-zinc-500">
                    Estorno total: {fmtBRL(it.chargedAmount)}
                  </span>
                )}
                {it.since && (
                  <span className="text-[10px] text-zinc-400">
                    desde {fmtDateTime(it.since)}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-700 dark:text-zinc-300">
                <strong>Loja:</strong> {it.storeName} · <strong>Cliente:</strong> {it.clientName}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                <span>
                  <strong>ID transferência:</strong>{' '}
                  <code className="font-mono text-[10px] bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
                    {it.transferId || `REFUNDFEE_${it.orderId.slice(0, 8)}`}
                  </code>
                </span>
                {it.transferId && (
                  <button
                    type="button"
                    onClick={() => handleCopy(it.transferId!)}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    {copiedId === it.transferId ? <Check size={11} /> : <Copy size={11} />}
                    {copiedId === it.transferId ? 'Copiado' : 'Copiar ID'}
                  </button>
                )}
              </div>
            </div>

            {onInspectOrder && (
              <button
                type="button"
                onClick={() => onInspectOrder(it.orderId)}
                className="text-[11px] font-bold px-3 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                <ExternalLink size={12} /> Ficha
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
