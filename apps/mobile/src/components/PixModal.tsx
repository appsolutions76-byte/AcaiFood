"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Copy, CheckCircle, ExternalLink, X } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { SeloAsaas } from "@/components/SeloAsaas";
import { getOrderShortCode } from "@/lib/orderCode";

export interface PixModalData {
  open: boolean;
  qrCode?: string | null;
  copiaECola?: string | null;
  invoiceUrl?: string | null;
  orderId?: string;
  orderNumber?: number | null;
  isSandbox?: boolean;
  paymentId?: string;
  totalValue?: number;
}

interface PixModalProps {
  data: PixModalData;
  onClose: () => void;
  onPaymentConfirmed?: () => void;
}

// Status locais do pedido que significam "pago" (o app só chega neles depois do servidor confirmar)
const PAID_LOCAL_STATUSES = ['pendente', 'preparo', 'pronto', 'em_rota', 'aguardando_cliente', 'entregue'];

export function PixModal({ data, onClose, onPaymentConfirmed }: PixModalProps) {
  const [copied, setCopied] = useState(false);
  const [isPaid, setIsPaid] = useState(false);
  const acaoPedido = useAppStore((state: any) => state.acaoPedido);
  // R49: status do pedido já carregado no app (atualizado em tempo real, como no painel da loja)
  const localOrderStatus = useAppStore((state: any) =>
    data.orderId ? (state.orders || []).find((o: any) => o.id === data.orderId)?.status : undefined
  );

  // R49: as funções ficam em refs para a consulta não reiniciar a cada redesenho da página
  const acaoPedidoRef = useRef(acaoPedido);
  const onPaymentConfirmedRef = useRef(onPaymentConfirmed);
  const confirmedOrderRef = useRef<string | null>(null);
  useEffect(() => {
    acaoPedidoRef.current = acaoPedido;
    onPaymentConfirmedRef.current = onPaymentConfirmed;
  });

  // Confirma uma única vez por pedido, venha o aviso de onde vier
  const confirmPaid = useCallback(async (orderId: string) => {
    if (confirmedOrderRef.current === orderId) return;
    confirmedOrderRef.current = orderId;
    setIsPaid(true);
    try {
      await acaoPedidoRef.current?.(orderId, 'confirmar_pagamento');
    } catch (e) {
      console.warn("Erro ao recarregar pedido após confirmação do Pix:", e);
    }
    try {
      onPaymentConfirmedRef.current?.();
    } catch (_e) {}
  }, []);

  useEffect(() => {
    confirmedOrderRef.current = null;
    setIsPaid(false);
  }, [data.open, data.orderId]);

  // 1. Caminho rápido: o pedido já aparece como pago nos dados do app
  useEffect(() => {
    if (!data.open || !data.orderId) return;
    if (localOrderStatus && PAID_LOCAL_STATUSES.includes(String(localOrderStatus))) {
      confirmPaid(data.orderId);
    }
  }, [data.open, data.orderId, localOrderStatus, confirmPaid]);

  useEffect(() => {
    if (!data.open || !data.orderId || isPaid) return;

    const orderId = data.orderId;
    const paymentId = data.paymentId;
    let active = true;
    let inFlight = false;

    const checkStatus = async (fromInterval = false) => {
      if (!active || inFlight) return;
      if (fromInterval && typeof document !== 'undefined' && document.hidden) return;
      inFlight = true;
      try {
        const { getAuthHeaders } = await import('@/lib/supabase');
        const headers = await getAuthHeaders();
        const query = paymentId
          ? `paymentId=${encodeURIComponent(paymentId)}&orderId=${encodeURIComponent(orderId)}`
          : `orderId=${encodeURIComponent(orderId)}`;
        const res = await fetch(`/api/asaas/status?${query}`, { cache: 'no-store', headers });
        if (res.ok) {
          const resData = await res.json();
          if (resData.isPaid && active) {
            await confirmPaid(orderId);
          }
        }
      } catch (e) {
        console.warn("Erro ao checar status do Pix no PixModal:", e);
      } finally {
        inFlight = false;
      }
    };

    // 2. Checagem periódica ativa a cada 2.5s (pausa com aba oculta; onReturn checa na volta)
    checkStatus();
    const interval = setInterval(() => checkStatus(true), 2500);

    // 3. Ao voltar do app do banco, confere na hora (sem esperar o próximo ciclo)
    const onReturn = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      checkStatus();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);

    // 4. Escuta via Supabase Realtime do pedido específico
    let channel: any = null;
    let supabaseClientRef: any = null;
    import('@/lib/supabase').then(({ supabase }) => {
      if (!active) return;
      supabaseClientRef = supabase;
      channel = supabase.channel(`pix-modal-${orderId}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${orderId}` },
          (payload: any) => {
            const st = payload.new?.status;
            if (['PAID', 'PREPARING', 'READY', 'DELIVERING', 'DELIVERED', 'RECEIVED', 'pendente', 'preparo', 'pronto'].includes(st)) {
              if (active) confirmPaid(orderId);
            }
          }
        )
        .subscribe();
    });

    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
      if (channel && supabaseClientRef) {
        try { supabaseClientRef.removeChannel(channel); } catch (_e) {}
      } else if (channel) {
        channel.unsubscribe();
      }
    };
  }, [data.open, data.orderId, data.paymentId, isPaid, confirmPaid]);

  if (!data.open) return null;

  const formatMoney = (val?: number) =>
    (val ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const qrSrc = data.qrCode
    ? (data.qrCode.startsWith('data:') || data.qrCode.startsWith('http')
        ? data.qrCode
        : `data:image/png;base64,${data.qrCode}`)
    : null;

  const handleCopy = () => {
    if (data.copiaECola) {
      navigator.clipboard.writeText(data.copiaECola);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/75 z-[200] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-zinc-200 dark:border-zinc-800 animate-in zoom-in-95 text-center relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-600 dark:hover:text-white p-1 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
        >
          <X size={20} />
        </button>

        {isPaid ? (
          <div className="py-2">
            <div className="bg-emerald-100 dark:bg-emerald-900/40 w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-2 text-emerald-600 dark:text-emerald-400 ring-4 ring-emerald-50 dark:ring-emerald-950">
              <CheckCircle size={36} className="mx-auto" />
            </div>
            <h3 className="text-lg font-extrabold text-zinc-900 dark:text-white mb-1">
              ✅ Pagamento Confirmado!
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-3">
              Seu Pix foi processado com sucesso. O pedido já foi liberado para preparo e entrega!
            </p>

            {/* Cartão Comprovante Asaas */}
            <div className="bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 rounded-xl p-3.5 mb-4 text-left text-xs space-y-1.5 shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-zinc-700 pb-2 mb-2">
                <span className="font-bold text-slate-700 dark:text-zinc-200 text-[11px] uppercase tracking-wider">
                  Comprovante de Pagamento
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  ● Liquidado
                </span>
              </div>

              {data.totalValue !== undefined && (
                <div className="flex justify-between items-center">
                  <span className="text-zinc-500 dark:text-zinc-400">Valor Total Pago:</span>
                  <span className="font-extrabold text-sm text-zinc-900 dark:text-white">
                    {formatMoney(data.totalValue)}
                  </span>
                </div>
              )}

              {data.orderId && (
                <div className="flex justify-between items-center">
                  <span className="text-zinc-500 dark:text-zinc-400">Pedido:</span>
                  <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200">
                    #{getOrderShortCode(data.orderId, data.orderNumber)}
                  </span>
                </div>
              )}

              {data.paymentId && (
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-zinc-500 dark:text-zinc-400">Transação Asaas:</span>
                  <span className="font-mono text-zinc-700 dark:text-zinc-300 select-all">
                    {data.paymentId}
                  </span>
                </div>
              )}

              <div className="pt-2 mt-2 border-t border-slate-200/80 dark:border-zinc-700 flex flex-col items-center justify-center gap-1">
                <div className="text-[10px] text-zinc-500 dark:text-zinc-400 font-medium text-center">
                  Intermediado e Liquidado por:
                </div>
                <SeloAsaas variant="positivo" width={120} height={36} />
                <div className="text-[9px] text-zinc-400 dark:text-zinc-500 text-center">
                  Asaas Gestão Financeira IP S.A.
                </div>
              </div>
            </div>

            <button
              onClick={() => {
                if (onPaymentConfirmed) onPaymentConfirmed();
                onClose();
                if (typeof window !== 'undefined') {
                  setTimeout(() => {
                    const el = document.getElementById('pedidos-em-andamento');
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 250);
                }
              }}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl text-sm transition shadow-lg flex items-center justify-center gap-2 cursor-pointer"
            >
              Concluir e Acompanhar Pedido ➔
            </button>
          </div>
        ) : (
          <div>
            <div className="bg-purple-100 dark:bg-purple-900/40 w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3">
              <span className="text-2xl">⚡</span>
            </div>
            <h3 className="text-xl font-bold text-zinc-900 dark:text-white mb-1">
              Pagamento via Pix
            </h3>
            <p className="text-xs text-zinc-500 mb-3">
              Escaneie o QR Code ou copie o código abaixo para realizar o pagamento.
            </p>

            {data.totalValue !== undefined && (
              <div className="bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-xl p-2.5 mb-3 text-center">
                <span className="text-xs text-purple-900 dark:text-purple-300 font-medium">
                  💰 Valor Total:{" "}
                </span>
                <span className="text-sm font-extrabold text-purple-700 dark:text-purple-300">
                  {formatMoney(data.totalValue)}
                </span>
              </div>
            )}

            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-2.5 mb-4 text-left text-[11px] text-amber-900 dark:text-amber-200">
              <p className="font-bold flex items-center gap-1 text-amber-800 dark:text-amber-300">
                ℹ️ Beneficiário no seu Banco:
              </p>
              <p className="mt-0.5 leading-tight">
                No app do seu banco, o recebedor do Pix aparece com o <strong>nome da loja</strong> do seu pedido (você paga direto à loja, pela conta Asaas dela). Na coleta de resíduos, aparece <strong>Eletromecânica Baia Ltda</strong>, empresa do AçaíFood.
              </p>
            </div>

            {qrSrc && (
              <div className="bg-white p-3 rounded-xl border border-zinc-200 inline-block mb-4 shadow-inner">
                <img
                  src={qrSrc}
                  alt="Pix QR Code"
                  className="w-48 h-48 mx-auto object-contain"
                />
              </div>
            )}

            {data.copiaECola && (
              <div className="mb-4">
                <input
                  type="text"
                  readOnly
                  value={data.copiaECola}
                  className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg p-2.5 text-xs text-zinc-600 dark:text-zinc-300 font-mono mb-2 text-center select-all"
                />
                <button
                  onClick={handleCopy}
                  className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-3 rounded-xl text-sm transition shadow-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <CheckCircle size={18} /> Código Pix Copiado com Sucesso!
                    </>
                  ) : (
                    <>
                      <Copy size={18} /> 📋 Copiar Código Pix Copia e Cola (Valor Automático)
                    </>
                  )}
                </button>
              </div>
            )}

            {data.invoiceUrl && (
              <a
                href={data.invoiceUrl}
                target="_blank"
                rel="noreferrer"
                className="w-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 font-bold py-2.5 rounded-xl text-xs transition mb-3 flex items-center justify-center gap-1.5"
              >
                <ExternalLink size={14} /> Pagar Fatura Direto no Asaas
              </a>
            )}

            <div className="flex flex-col items-center justify-center gap-1.5 text-xs text-purple-700 dark:text-purple-300 font-medium py-3 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-xl mb-3">
              <div className="flex items-center gap-2">
                <span className="animate-spin text-purple-600">⚡</span>
                <span className="font-bold">Aguardando confirmação do Asaas...</span>
              </div>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">O pedido será liberado automaticamente para a loja assim que o Pix for recebido.</span>
              <div className="pt-1">
                <SeloAsaas variant="positivo" width={130} height={39} />
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-full bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 font-bold py-2.5 rounded-xl text-xs transition"
            >
              Fechar Janela
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
