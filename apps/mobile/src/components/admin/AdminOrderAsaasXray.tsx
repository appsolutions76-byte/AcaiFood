'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ExternalLink,
  MessageSquare,
  ShieldCheck,
  Wallet,
  RotateCcw,
  FileText
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface AuditResponse {
  success: boolean;
  checkedAt: string;
  warnings: string[];
  verdict: {
    dbStatus: string;
    asaasStatus: string | null;
    isPaidInDb: boolean;
    isPaidInAsaas: boolean;
    isRefundedInAsaas: boolean;
    dbAsaasMismatch: boolean;
    hasCancellationOrRefundRequest: boolean;
    supportMessagesCount: number;
    buyerSupportCount: number;
    sellerSupportCount: number;
  };
  order: {
    id: string;
    orderType: string;
    status: string;
    createdAt: string | null;
    paidAt: string | null;
    acceptedAt: string | null;
    readyAt: string | null;
    pickedUpAt: string | null;
    deliveredAt: string | null;
    receivedAt: string | null;
    cancelledAt: string | null;
    cancelledBy: string | null;
    cancelledByName: string | null;
    cancellationReason: string | null;
    productsSubtotal: number;
    deliveryFeeAmount: number;
    chargedAmount: number;
    asaasPaymentId: string | null;
    asaasChargeStatus: string | null;
    asaasRefundId: string | null;
    asaasRefundStatus: string | null;
    refundValue: number | null;
    refundedAt: string | null;
    refundReceiptUrl: string | null;
    refundE2eId: string | null;
    pixEndToEndId: string | null;
    paymentReconciledManually: boolean;
    reconciledAt: string | null;
    reconciledByName: string | null;
    paymentModel: 'ROOT' | 'SELLER_SPLIT';
    issuerPartnerId: string | null;
    buyer: { id: string; name?: string; phone?: string; email?: string } | null;
    seller: { id: string; name?: string; phone?: string; asaas_account_status?: string; split_enabled?: boolean } | null;
    storefront: { id: string; store_name?: string; is_open?: boolean; is_active?: boolean } | null;
  };
  items: Array<{ id: string; name: string; quantity: number; unitPrice: number; totalPrice: number }>;
  asaas: {
    paymentModel: 'ROOT' | 'SELLER_SPLIT';
    resolvedPaymentId: string | null;
    payment: {
      id: string | null;
      status: string | null;
      billingType: string | null;
      value: number;
      netValue: number | null;
      dateCreated: string | null;
      dueDate: string | null;
      paymentDate: string | null;
      clientPaymentDate: string | null;
      creditDate: string | null;
      invoiceNumber: string | null;
      invoiceUrl: string | null;
      transactionReceiptUrl: string | null;
      deleted: boolean;
      split: Array<{
        id: string | null;
        status: string | null;
        fixedValue: number | null;
        percentualValue: number | null;
        totalValue: number | null;
        cancellationReason: string | null;
      }>;
    } | null;
    refunds: Array<{
      id: string | null;
      status: string | null;
      value: number;
      dateCreated: string | null;
      effectiveDate: string | null;
      endToEndIdentifier: string | null;
      transactionReceiptUrl: string | null;
      description: string | null;
    }>;
    issuerAccount: {
      balance: number | null;
      webhooks: Array<{
        id: string | null;
        name: string | null;
        url: string | null;
        enabled: boolean;
        interrupted: boolean;
        penalizedRequestsCount: number;
        eventsCount: number;
      }>;
    };
    refundFeeTransfer: {
      id: string | null;
      status: string | null;
      value: number;
      dateCreated: string | null;
      effectiveDate: string | null;
      failReason: string | null;
      externalReference: string | null;
    } | null;
  };
  refundSimulation: {
    refundFeePayer: 'PLATFORM' | 'SELLER';
    chargeValue: number;
    splitReturnedByRoot: number;
    neededFromSeller: number;
    sellerBalance: number | null;
    shortfall: number | null;
    pixFeeCap: number;
    platformWouldCoverFee: boolean;
    blockedByInsufficientSellerBalance: boolean;
  };
  refundHistory: Array<{
    id: string;
    requested_value: number;
    status: string;
    created_at: string;
    end_to_end_id: string | null;
    receipt_url: string | null;
    refunded_at: string | null;
  }>;
  support: {
    buyerMessages: Array<{
      id: string;
      created_at: string;
      user_name: string;
      category?: string;
      content: string;
      sender: string;
      status: string;
    }>;
    sellerMessages: Array<{
      id: string;
      created_at: string;
      user_name: string;
      category?: string;
      content: string;
      sender: string;
      status: string;
    }>;
  };
  auditLogs: Array<{
    id: string;
    created_at: string;
    action: string;
    target_type: string;
  }>;
  incidentLogs: Array<{
    id: string;
    created_at: string;
    category: string;
    title: string;
    description: string;
    status: string;
  }>;
}

const brl = (v: number | null | undefined) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const fmtDateTime = (iso?: string | null) => {
  if (!iso) return '---';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR');
};

const ASAAS_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  RECEIVED: { label: 'PAGO (RECEIVED)', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' },
  CONFIRMED: { label: 'CONFIRMADO (CONFIRMED)', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' },
  RECEIVED_IN_CASH: { label: 'RECEBIDO EM DINHEIRO', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' },
  PENDING: { label: 'PENDENTE — NÃO PAGO', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  OVERDUE: { label: 'VENCIDO — NÃO PAGO', cls: 'bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200' },
  REFUNDED: { label: 'ESTORNADO (REFUNDED)', cls: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300' },
  REFUND_REQUESTED: { label: 'ESTORNO SOLICITADO', cls: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300' },
  REFUND_IN_PROGRESS: { label: 'ESTORNO EM ANDAMENTO', cls: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300' },
  AWAITING_FEE_AUTHORIZATION: { label: 'AGUARDANDO APROVAÇÃO DA TARIFA', cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300' },
  DELETED: { label: 'COBRANÇA REMOVIDA', cls: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300' }
};

export function AdminOrderAsaasXray({
  orderId,
  asaasPaymentId
}: {
  orderId: string;
  asaasPaymentId?: string | null;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AuditResponse | null>(null);

  useEffect(() => {
    setData(null);
    setError(null);
    setLoading(false);
  }, [orderId]);

  const runAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const res = await fetch(`/api/admin/orders/audit?orderId=${encodeURIComponent(orderId)}`, {
        method: 'GET',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        cache: 'no-store'
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || `Falha na consulta (HTTP ${res.status})`);
      }
      setData(json as AuditResponse);
    } catch (e: any) {
      setError(e?.message || 'Erro ao consultar auditoria do pedido.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  const asaasBadge = data?.verdict.asaasStatus
    ? ASAAS_STATUS_LABEL[data.verdict.asaasStatus] || {
        label: data.verdict.asaasStatus,
        cls: 'bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200'
      }
    : null;

  const paymentWebhook = data?.asaas.issuerAccount.webhooks.find(w => (w.url || '').includes('/api/asaas/status'));

  return (
    <div className="bg-zinc-50 dark:bg-zinc-900/70 p-4 rounded-xl border border-zinc-200 dark:border-zinc-700 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5 text-xs">
            <ShieldCheck size={15} className="text-purple-600 dark:text-purple-400" />
            Raio-X de Pagamento, Estorno e Suporte (Somente Leitura)
          </h4>
          <p className="text-[10px] text-zinc-500">
            Consulta ao vivo na conta Asaas emissora + histórico de estornos, itens e mensagens de suporte sem alterar nada.
          </p>
        </div>

        <button
          type="button"
          onClick={runAudit}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold text-[11px] flex items-center gap-1.5 transition cursor-pointer shadow-sm"
        >
          {loading ? (
            <>
              <RefreshCw size={12} className="animate-spin" /> Consultando Asaas...
            </>
          ) : data ? (
            <>
              <RefreshCw size={12} /> Atualizar Raio-X
            </>
          ) : (
            <>
              <Search size={12} /> Auditar Pagamento no Asaas
            </>
          )}
        </button>
      </div>

      {!data && !loading && !error && (
        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 bg-white dark:bg-zinc-900/60 px-3 py-2 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700">
          Clique em <strong>Auditar Pagamento no Asaas</strong> para verificar em tempo real se a cobrança{' '}
          <span className="font-mono font-semibold">{asaasPaymentId || '(buscar por referência)'}</span> foi paga, vencida ou estornada, conferir saldo/webhook da loja e checar se houve pedido de cancelamento ou chamado no suporte.
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-[11px] flex items-center gap-2">
          <XCircle size={14} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {data && (
        <div className="space-y-3">
          {/* Avisos parciais */}
          {data.warnings.length > 0 && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[11px] space-y-1">
              {data.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Alerta de divergência Banco x Asaas */}
          {data.verdict.dbAsaasMismatch && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-200 text-[11px] flex items-start gap-2">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <div>
                <strong>Divergência entre Banco e Asaas:</strong> No banco o status é{' '}
                <span className="font-mono font-bold">{data.verdict.dbStatus}</span>, mas no Asaas a cobrança está{' '}
                <span className="font-mono font-bold">{data.verdict.asaasStatus}</span>. Verifique os webhooks da subconta abaixo antes de qualquer ação.
              </div>
            </div>
          )}

          {/* 3 Cards de Veredito Rápido */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {/* 1. Pagamento */}
            <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1">
              <span className="text-[10px] uppercase font-bold text-zinc-500 block">1. Pagamento (Asaas)</span>
              {data.verdict.isRefundedInAsaas ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                  <RotateCcw size={11} /> Estornado no Asaas
                </span>
              ) : data.verdict.isPaidInAsaas ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <CheckCircle2 size={11} /> Pago no Asaas
                </span>
              ) : data.asaas.payment ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  <XCircle size={11} /> Não Pago ({data.verdict.asaasStatus})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  Sem cobrança Asaas
                </span>
              )}
              <p className="text-[10px] text-zinc-500">
                Banco: <strong className="font-mono">{data.verdict.dbStatus}</strong>
                {data.order.paymentReconciledManually && ' (conciliado manual)'}
              </p>
            </div>

            {/* 2. Cancelamento / Estorno */}
            <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1">
              <span className="text-[10px] uppercase font-bold text-zinc-500 block">2. Cancelamento / Estorno</span>
              {data.verdict.hasCancellationOrRefundRequest ? (
                String(data.order.asaasRefundStatus || '').toUpperCase() === 'AWAITING_FEE_AUTHORIZATION' ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                    <RotateCcw size={11} /> Aguardando aprovação da tarifa (Asaas)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300">
                    <RotateCcw size={11} /> Registrado ({data.order.asaasRefundStatus || 'CANCELADO'})
                  </span>
                )
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  Não solicitado
                </span>
              )}
              <p className="text-[10px] text-zinc-500">
                Asaas: <strong>{data.asaas.refunds.length}</strong> estorno(s) • Histórico: <strong>{data.refundHistory.length}</strong>
              </p>
            </div>

            {/* 3. Suporte / Ocorrências */}
            <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1">
              <span className="text-[10px] uppercase font-bold text-zinc-500 block">3. Suporte & Auditoria</span>
              {data.verdict.supportMessagesCount > 0 ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  <MessageSquare size={11} /> {data.verdict.supportMessagesCount} mensagem(ns)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  Sem chamados no suporte
                </span>
              )}
              <p className="text-[10px] text-zinc-500">
                Cliente: <strong>{data.verdict.buyerSupportCount}</strong> • Loja: <strong>{data.verdict.sellerSupportCount}</strong>
              </p>
            </div>
          </div>

          {/* Detalhes da Cobrança no Asaas */}
          <div className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[11px] text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                <FileText size={13} className="text-purple-600" />
                Cobrança no Asaas ({data.asaas.paymentModel === 'SELLER_SPLIT' ? 'Subconta da Loja' : 'Conta Raiz'})
              </span>
              {asaasBadge && (
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${asaasBadge.cls}`}>
                  {asaasBadge.label}
                </span>
              )}
            </div>

            {data.asaas.payment ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div>
                  <span className="text-[10px] text-zinc-500 block">ID / Fatura</span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-white break-all">
                    {data.asaas.payment.id}
                  </span>
                  {data.asaas.payment.invoiceNumber && (
                    <span className="block text-[10px] text-zinc-500">Nº {data.asaas.payment.invoiceNumber}</span>
                  )}
                </div>
                <div>
                  <span className="text-[10px] text-zinc-500 block">Valor / Líquido</span>
                  <span className="font-bold text-zinc-900 dark:text-white">{brl(data.asaas.payment.value)}</span>
                  {data.asaas.payment.netValue !== null && (
                    <span className="block text-[10px] text-zinc-500">Líq.: {brl(data.asaas.payment.netValue)}</span>
                  )}
                </div>
                <div>
                  <span className="text-[10px] text-zinc-500 block">Criada / Vencimento</span>
                  <span className="text-zinc-800 dark:text-zinc-200">
                    {data.asaas.payment.dateCreated || '---'} / {data.asaas.payment.dueDate || '---'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-zinc-500 block">Data Pagamento</span>
                  <span className="font-bold text-zinc-900 dark:text-white">
                    {data.asaas.payment.paymentDate || data.asaas.payment.clientPaymentDate || 'Não pago'}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-zinc-500 italic">Nenhuma cobrança localizada no Asaas para este pedido.</p>
            )}

            {/* Split & Links */}
            {data.asaas.payment && (
              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                <div className="flex flex-wrap items-center gap-2">
                  {data.asaas.payment.split.length > 0 ? (
                    data.asaas.payment.split.map((s, idx) => (
                      <span
                        key={s.id || idx}
                        className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-mono"
                      >
                        Split: {brl(s.totalValue ?? s.fixedValue ?? 0)} ({s.status})
                      </span>
                    ))
                  ) : (
                    <span className="text-zinc-400">Sem split registrado na cobrança</span>
                  )}
                  {data.order.pixEndToEndId && (
                    <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-mono">
                      E2E: {data.order.pixEndToEndId}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {data.asaas.payment.invoiceUrl && (
                    <a
                      href={data.asaas.payment.invoiceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-purple-600 dark:text-purple-400 font-bold inline-flex items-center gap-1 hover:underline"
                    >
                      Ver fatura <ExternalLink size={11} />
                    </a>
                  )}
                  {data.asaas.payment.transactionReceiptUrl && (
                    <a
                      href={data.asaas.payment.transactionReceiptUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-600 dark:text-emerald-400 font-bold inline-flex items-center gap-1 hover:underline"
                    >
                      Comprovante Pix <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Diagnóstico da Subconta & Cobertura de Tarifa em Estorno */}
          <div className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[11px] text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                <Wallet size={13} className="text-emerald-600" />
                Saúde da Conta Emissora & Regra de Estorno
              </span>
              <span className="text-[10px] text-zinc-500">
                Tarifa Pix em estorno:{' '}
                <strong className="text-zinc-800 dark:text-zinc-200">
                  {data.refundSimulation.refundFeePayer === 'PLATFORM' ? 'Plataforma cobre até R$ ' + data.refundSimulation.pixFeeCap.toFixed(2) : 'Loja paga'}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
              <div className="p-2 rounded bg-zinc-50 dark:bg-zinc-800/60">
                <span className="text-[10px] text-zinc-500 block">Saldo atual na conta emissora</span>
                <span className="font-bold text-zinc-900 dark:text-white">
                  {data.asaas.issuerAccount.balance !== null ? brl(data.asaas.issuerAccount.balance) : 'Indisponível'}
                </span>
              </div>
              <div className="p-2 rounded bg-zinc-50 dark:bg-zinc-800/60">
                <span className="text-[10px] text-zinc-500 block">Webhook de cobranças</span>
                {paymentWebhook ? (
                  <span
                    className={`font-bold ${
                      paymentWebhook.enabled && !paymentWebhook.interrupted
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {paymentWebhook.enabled && !paymentWebhook.interrupted ? 'Ativo e saudável' : 'Interrompido / Inativo'}
                    {paymentWebhook.penalizedRequestsCount > 0 ? ` (${paymentWebhook.penalizedRequestsCount} falhas)` : ''}
                  </span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400 font-bold">Não localizado</span>
                )}
              </div>
              <div className="p-2 rounded bg-zinc-50 dark:bg-zinc-800/60">
                <span className="text-[10px] text-zinc-500 block">Cobertura REFUNDFEE (Raiz → Loja)</span>
                {data.asaas.refundFeeTransfer ? (
                  <span className="font-bold text-zinc-900 dark:text-white">
                    {brl(data.asaas.refundFeeTransfer.value)} ({data.asaas.refundFeeTransfer.status})
                  </span>
                ) : (
                  <span className="text-zinc-500">Nenhuma enviada</span>
                )}
              </div>
            </div>

            {/* Simulação se cobrança estiver paga e sem estorno ainda */}
            {data.verdict.isPaidInAsaas && !data.verdict.isRefundedInAsaas && data.asaas.paymentModel === 'SELLER_SPLIT' && (
              <div
                className={`p-2 rounded-lg text-[11px] border ${
                  data.refundSimulation.blockedByInsufficientSellerBalance
                    ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
                    : data.refundSimulation.platformWouldCoverFee
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                }`}
              >
                {data.refundSimulation.blockedByInsufficientSellerBalance ? (
                  <>
                    <strong>Atenção em caso de estorno:</strong> a loja precisa de{' '}
                    <strong>{brl(data.refundSimulation.neededFromSeller)}</strong> (comissão de{' '}
                    {brl(data.refundSimulation.splitReturnedByRoot)} volta da raiz), mas tem apenas{' '}
                    <strong>{brl(data.refundSimulation.sellerBalance)}</strong> (faltam{' '}
                    <strong>{brl(data.refundSimulation.shortfall)}</strong>). Como falta mais que a tarifa Pix (
                    {brl(data.refundSimulation.pixFeeCap)}), a plataforma <strong>NÃO cobre</strong> e o estorno falharia por saldo insuficiente na loja.
                  </>
                ) : data.refundSimulation.platformWouldCoverFee ? (
                  <>
                    <strong>Em caso de estorno:</strong> faltam apenas{' '}
                    <strong>{brl(data.refundSimulation.shortfall)}</strong> na loja (dentro da tarifa Pix de{' '}
                    {brl(data.refundSimulation.pixFeeCap)}). Com a configuração atual, a plataforma cobriria essa diferença automaticamente via transferência interna.
                  </>
                ) : (
                  <>
                    <strong>Em caso de estorno:</strong> a subconta da loja tem saldo suficiente (
                    {brl(data.refundSimulation.sellerBalance)} ≥ {brl(data.refundSimulation.neededFromSeller)}) e a comissão de{' '}
                    {brl(data.refundSimulation.splitReturnedByRoot)} retorna pela conta raiz.
                  </>
                )}
              </div>
            )}
          </div>

          {/* Estornos encontrados (Asaas + refund_history) */}
          {(data.asaas.refunds.length > 0 || data.refundHistory.length > 0 || data.order.cancelledAt || data.order.cancellationReason) && (
            <div className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
              <span className="font-bold text-[11px] text-zinc-800 dark:text-zinc-200 block">
                Histórico de Cancelamento & Estornos
              </span>
              {(data.order.cancelledAt || data.order.cancellationReason) && (
                <div className="text-[11px] bg-red-50/70 dark:bg-red-950/30 p-2 rounded border border-red-100 dark:border-red-900/50 space-y-0.5">
                  <div>
                    <strong>Cancelado em:</strong> {fmtDateTime(data.order.cancelledAt)}{' '}
                    {data.order.cancelledByName && <span>• por <strong>{data.order.cancelledByName}</strong></span>}
                  </div>
                  {data.order.cancellationReason && (
                    <div>
                      <strong>Motivo:</strong> {data.order.cancellationReason}
                    </div>
                  )}
                </div>
              )}
              {data.asaas.refunds.map((r, idx) => (
                <div key={r.id || idx} className="text-[11px] p-2 rounded bg-blue-50/60 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>Asaas Refund:</strong> {brl(r.value)} • <span className="font-mono font-bold">{r.status}</span>
                    <span className="block text-[10px] text-zinc-500">
                      Data: {r.effectiveDate || r.dateCreated || '---'}
                      {r.endToEndIdentifier && ` • E2E: ${r.endToEndIdentifier}`}
                    </span>
                  </div>
                  {r.transactionReceiptUrl && (
                    <a
                      href={r.transactionReceiptUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 dark:text-blue-400 font-bold inline-flex items-center gap-1 hover:underline text-[10px]"
                    >
                      Comprovante <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              ))}
              {data.asaas.refunds.length === 0 && data.refundHistory.map((rh) => (
                <div key={rh.id} className="text-[11px] p-2 rounded bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700">
                  <strong>Histórico DB:</strong> {brl(rh.requested_value)} • <span className="font-mono">{rh.status}</span> • {fmtDateTime(rh.created_at)}
                </div>
              ))}
            </div>
          )}

          {/* Itens reais da tabela order_items (útil quando orders.items está vazio) */}
          {data.items.length > 0 && (
            <div className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
              <span className="font-bold text-[11px] text-zinc-800 dark:text-zinc-200 block">
                Itens registrados no Banco ({data.items.length})
              </span>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {data.items.map(it => (
                  <div key={it.id} className="py-1 flex items-center justify-between text-[11px]">
                    <span className="text-zinc-800 dark:text-zinc-200">
                      <strong>{it.quantity}x</strong> {it.name}
                    </span>
                    <span className="font-bold text-zinc-900 dark:text-white">{brl(it.totalPrice)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Mensagens de Suporte (Cliente ou Loja) */}
          {(data.support.buyerMessages.length > 0 || data.support.sellerMessages.length > 0) && (
            <div className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
              <span className="font-bold text-[11px] text-zinc-800 dark:text-zinc-200 block">
                Mensagens recentes no Suporte (Cliente / Loja)
              </span>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {[...data.support.buyerMessages.map(m => ({ ...m, who: 'Cliente' })), ...data.support.sellerMessages.map(m => ({ ...m, who: 'Loja' }))]
                  .sort((a, b) => b.created_at.localeCompare(a.created_at))
                  .slice(0, 10)
                  .map(m => (
                    <div key={m.id} className="text-[11px] p-2 rounded bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-800">
                      <div className="flex items-center justify-between text-[10px] text-zinc-500">
                        <span>
                          <strong>{m.who}</strong> ({m.sender === 'admin' ? 'Resposta Admin' : m.user_name}) • {m.status}
                        </span>
                        <span>{fmtDateTime(m.created_at)}</span>
                      </div>
                      <p className="text-zinc-800 dark:text-zinc-200 mt-0.5">{m.content}</p>
                    </div>
                  ))}
              </div>
            </div>
          )}

          <p className="text-[10px] text-zinc-400 text-right">
            Consultado em {fmtDateTime(data.checkedAt)} • Modo somente leitura
          </p>
        </div>
      )}
    </div>
  );
}
