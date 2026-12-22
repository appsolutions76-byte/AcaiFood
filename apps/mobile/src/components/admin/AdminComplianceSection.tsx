"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAuthHeaders } from '@/store/useAppStore';

// Conformidade (contrato BaaS Asaas): subcontas, repasses, log de auditoria e SLA mensal.
// Tudo via rotas de servidor com MFA; nenhum valor de dinheiro é enviado daqui.

type SubTab = 'subcontas' | 'repasses' | 'auditoria' | 'sla';

const STATUS_LABEL: Record<string, string> = {
  APPROVED: 'Aprovada',
  PENDING_DOCUMENTS: 'Aguardando documentos',
  AWAITING_APPROVAL: 'Em análise no Asaas',
  PENDING: 'Pendente',
  REJECTED: 'Reprovada',
  NEEDS_ADMIN: 'Precisa do admin',
  PENDING_PAYMENT: 'Aguardando taxa'
};

function statusClass(status: string): string {
  if (status === 'APPROVED') return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300';
  if (status === 'REJECTED' || status === 'NEEDS_ADMIN') return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300';
  return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300';
}

// Tradução do detalhe da subconta (retorno do Asaas) para português
const DETAIL_KEY_PT: Record<string, string> = {
  general: 'Geral', documentation: 'Documentos', commercialInfo: 'Dados comerciais',
  bankAccountInfo: 'Conta bancária', source: 'Origem', updatedAt: 'Atualizado em',
};
const DETAIL_VALUE_PT: Record<string, string> = {
  APPROVED: 'Aprovado', PENDING: 'Pendente', REJECTED: 'Recusado',
  AWAITING_APPROVAL: 'Em análise', AWAITING_ACTION_AUTHORIZATION: 'Aguardando autorização',
};
const DETAIL_SOURCE_PT: Record<string, string> = {
  'admin:reconsultar': 'reconsulta do admin', 'documents:get': 'consulta de documentos',
  'webhook': 'aviso do Asaas', 'status:get': 'consulta de situação',
};
const ROLE_PT: Record<string, string> = {
  PARTNER: 'Batedeira/Loja', LOJA: 'Batedeira/Loja', SELLER: 'Vendedor (Loja)', SUPPLIER: 'Fornecedor', FORNECEDOR: 'Fornecedor',
  COURIER: 'Motoboy', MOTORISTA: 'Motoboy', MOTOBOY: 'Motoboy', DRIVER: 'Entregador', CAMINHAO: 'Caminhão', TRUCK: 'Caminhão',
  ADMIN: 'Admin', CLIENT: 'Cliente',
};

function normalizeText(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeRoleGroup(role?: string | null): string {
  const r = String(role || '').trim().toUpperCase();
  if (r === 'PARTNER' || r === 'LOJA' || r === 'SELLER') return 'LOJA';
  if (r === 'COURIER' || r === 'MOTORISTA' || r === 'MOTOBOY' || r === 'DRIVER') return 'MOTORISTA';
  if (r === 'CAMINHAO' || r === 'TRUCK') return 'CAMINHAO';
  if (r === 'SUPPLIER' || r === 'FORNECEDOR') return 'FORNECEDOR';
  return r || 'OUTRO';
}
function translateDetailValue(k: string, v: any): string {
  if (v === null || v === undefined || v === '') return '—';
  const sv = String(v);
  if (k === 'updatedAt') { const d = new Date(sv); return isNaN(d.getTime()) ? sv : d.toLocaleString('pt-BR'); }
  if (k === 'source') return DETAIL_SOURCE_PT[sv] || sv;
  return DETAIL_VALUE_PT[sv.toUpperCase()] || sv;
}
function formatDetail(detail: any): string {
  if (!detail) return '—';
  if (typeof detail === 'string') return detail;
  return Object.entries(detail).map(([k, v]) => `${DETAIL_KEY_PT[k] || k}: ${translateDetailValue(k, v)}`).join(' · ');
}

function fmtDate(v?: string | null): string {
  if (!v) return '—';
  try { return new Date(v).toLocaleString('pt-BR'); } catch { return String(v); }
}

function fmtMoney(v: any): string {
  const n = Number(v || 0);
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

async function apiGet(url: string): Promise<any> {
  const res = await fetch(url, { headers: await getAuthHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Erro ${res.status}`);
  return data;
}

async function apiPost(url: string, body: any): Promise<any> {
  const res = await fetch(url, { method: 'POST', headers: await getAuthHeaders(), body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Erro ${res.status}`);
  return data;
}

// R50: o painel admin mostra cada bloco na sua subaba (Financeiro, Parceiros, Configurações)
export type ComplianceView = 'conta' | 'pagamentos' | 'subcontas' | 'repasses' | 'auditoria';

export function AdminComplianceSection({ showToast, showLegacy = false, view }: { showToast?: (msg: string) => void; showLegacy?: boolean; view?: ComplianceView }) {
  const [tab, setTab] = useState<SubTab>('subcontas');
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const toast = useCallback((m: string) => { if (showToastRef.current) showToastRef.current(m); }, []);

  if (view) {
    return (
      <div className="space-y-4">
        {view === 'conta' && <RootBalancePanel toast={toast} />}
        {view === 'pagamentos' && (
          <>
            <PaymentModelPanel toast={toast} showLegacy={showLegacy} />
            <RefundFeePayerPanel toast={toast} />
            <TransferValidationPanel toast={toast} />
          </>
        )}
        {view === 'subcontas' && <SubaccountsPanel toast={toast} />}
        {view === 'repasses' && <SettlementsPanel toast={toast} />}
        {view === 'auditoria' && (
          <>
            <AuditLogPanel />
            <SlaPanel toast={toast} />
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {([
          ['subcontas', '🏦 Subcontas Asaas'],
          ['repasses', '💸 Repasses'],
          ['auditoria', '🧾 Log de auditoria'],
          ['sla', '📈 SLA mensal']
        ] as Array<[SubTab, string]>).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-3 py-2 rounded-lg text-xs sm:text-sm font-bold border transition cursor-pointer ${tab === key ? 'bg-purple-600 text-white border-purple-600' : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <RootBalancePanel toast={toast} />
      <PaymentModelPanel toast={toast} showLegacy={showLegacy} />
      <RefundFeePayerPanel toast={toast} />
      <TransferValidationPanel toast={toast} />

      {tab === 'subcontas' && <SubaccountsPanel toast={toast} />}
      {tab === 'repasses' && <SettlementsPanel toast={toast} />}
      {tab === 'auditoria' && <AuditLogPanel />}
      {tab === 'sla' && <SlaPanel toast={toast} />}
    </div>
  );
}

function PaymentModelPanel({ toast, showLegacy = false }: { toast: (m: string) => void; showLegacy?: boolean }) {
  const [model, setModel] = useState<string>('');
  const [walletReady, setWalletReady] = useState<boolean>(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await apiGet('/api/admin/payment-model');
      setModel(d.model || 'ROOT');
      setWalletReady(Boolean(d.rootWalletReady));
    } catch (e: any) {
      toast(e?.message || 'Erro ao carregar o modelo de pagamento');
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const change = async (next: 'ROOT' | 'SELLER_SPLIT') => {
    const msg = next === 'SELLER_SPLIT'
      ? 'Ativar o modelo novo? Os NOVOS pedidos serão cobrados na subconta da loja, com split só da comissão para a plataforma, e a loja paga a corrida da moto após o PIN.'
      : 'Voltar ao modelo antigo? Os NOVOS pedidos serão cobrados na conta raiz.';
    if (!window.confirm(msg)) return;
    setSaving(true);
    try {
      const d = await apiPost('/api/admin/payment-model', { model: next });
      setModel(d.model);
      toast('Modelo de pagamento atualizado.');
    } catch (e: any) {
      toast(e?.message || 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  };

  const isNew = model === 'SELLER_SPLIT';
  return (
    <Panel title="💳 Modelo de pagamento dos novos pedidos">
      <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-3">
        {!model
          ? 'Carregando o modelo ativo...'
          : isNew
          ? 'Ativo: cobrança na subconta da loja. A plataforma recebe só a comissão por split; a loja recebe venda + frete e paga a corrida da moto após o PIN de entrega.'
          : 'Ativo: modelo antigo. A cobrança cai na conta raiz e os repasses saem dela após o PIN.'}
      </p>
      <p className="text-xs text-zinc-500 mb-3">Pedidos já cobrados continuam no modelo em que foram cobrados. Carteira da conta raiz: {walletReady ? 'ok' : 'não encontrada'}.</p>
      <div className="flex gap-2 flex-wrap">
        <button
          disabled={saving || isNew}
          onClick={() => change('SELLER_SPLIT')}
          className="px-3 py-2 rounded-lg text-xs font-bold bg-emerald-600 text-white disabled:opacity-40 cursor-pointer"
        >
          Usar cobrança na loja (novo)
        </button>
        {showLegacy && <button
          disabled={saving || !isNew || !model}
          onClick={() => change('ROOT')}
          className="px-3 py-2 rounded-lg text-xs font-bold bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 disabled:opacity-40 cursor-pointer"
        >
          Voltar ao modelo antigo
        </button>}
      </div>
    </Panel>
  );
}

const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Aviso no topo do admin quando o saldo da conta da plataforma (raiz Asaas) está abaixo do mínimo. */
export function RootBalanceBanner({ onOpen }: { onOpen?: () => void }) {
  const [info, setInfo] = useState<{ balance: number; min: number; negative: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const d = await apiGet('/api/admin/root-balance');
        if (!alive) return;
        if (d?.success && d.below) setInfo({ balance: Number(d.balance), min: Number(d.min), negative: !!d.negative });
        else setInfo(null);
      } catch (_e) {
        if (alive) setInfo(null);
      }
    };
    load();
    const t = setInterval(load, 5 * 60 * 1000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  if (!info) return null;
  return (
    <div className={`rounded-xl border p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${info.negative ? 'bg-red-50 border-red-300 text-red-800 dark:bg-red-950/40 dark:border-red-800 dark:text-red-300' : 'bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300'}`}>
      <p className="text-sm font-bold">
        {info.negative ? '🚨' : '⚠️'} Saldo da conta da plataforma no Asaas: {fmtBRL(info.balance)} (mínimo configurado: {fmtBRL(info.min)}).
        <span className="block text-xs font-medium mt-0.5">Estornos podem falhar sem saldo. Deposite por Pix na conta principal do Asaas.</span>
      </p>
      {onOpen && (
        <button onClick={onOpen} className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold bg-white/80 dark:bg-zinc-900 border border-current cursor-pointer">
          Ver conta da plataforma
        </button>
      )}
    </div>
  );
}

function RootBalancePanel({ toast }: { toast: (m: string) => void }) {
  const [balance, setBalance] = useState<number | null>(null);
  const [min, setMin] = useState<string>('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await apiGet('/api/admin/root-balance');
      setMin(String(d.min ?? ''));
      if (d.success) { setBalance(Number(d.balance)); setError(''); }
      else { setBalance(null); setError(d.error || 'Saldo indisponível'); }
    } catch (e: any) {
      setError(e?.message || 'Erro ao consultar saldo');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const d = await apiPost('/api/admin/root-balance', { min: Number(String(min).replace(',', '.')) });
      setMin(String(d.min));
      toast('Saldo mínimo de alerta atualizado.');
      load();
    } catch (e: any) {
      toast(e?.message || 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  };

  const minNum = Number(String(min).replace(',', '.'));
  const low = balance !== null && Number.isFinite(minNum) && balance < minNum;
  return (
    <Panel title="🏦 Saldo da conta da plataforma (Asaas)" actions={<button onClick={load} className="text-xs font-bold text-purple-600 cursor-pointer">Atualizar</button>}>
      {balance !== null ? (
        <p className={`text-2xl font-black ${balance < 0 ? 'text-red-600' : low ? 'text-amber-600' : 'text-emerald-600'}`}>{fmtBRL(balance)}</p>
      ) : (
        <p className="text-sm text-red-600">{error || 'Carregando...'}</p>
      )}
      <p className="text-xs text-zinc-500 mt-1 mb-3">
        Esta conta recebe as comissões e precisa ter saldo para devolver comissão e tarifa nos estornos e para as taxas do Asaas (ex.: criação de subconta). Abaixo do mínimo, o admin mostra um aviso no topo.
      </p>
      <div className="flex items-center gap-2 flex-wrap">
        <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">Avisar abaixo de R$</label>
        <input value={min} onChange={(e) => setMin(e.target.value)} inputMode="decimal" className="w-24 border border-zinc-300 dark:border-zinc-700 bg-transparent rounded-lg p-1.5 text-sm font-bold text-center" />
        <button disabled={saving} onClick={save} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-600 text-white disabled:opacity-40 cursor-pointer">Salvar</button>
      </div>
    </Panel>
  );
}

function RefundFeePayerPanel({ toast }: { toast: (m: string) => void }) {
  const [payer, setPayer] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await apiGet('/api/admin/refund-fee-payer');
      setPayer(d.payer || 'PLATFORM');
    } catch (e: any) {
      toast(e?.message || 'Erro ao carregar quem paga a tarifa do estorno');
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const isPlatform = payer !== 'SELLER';
  const toggle = async () => {
    const next = isPlatform ? 'SELLER' : 'PLATFORM';
    const msg = next === 'SELLER'
      ? 'A LOJA passará a pagar a tarifa Pix perdida nos estornos. Se a loja não tiver saldo para cobrir, o estorno falha e o pedido continua pago. Confirmar?'
      : 'A PLATAFORMA passará a cobrir a tarifa Pix perdida nos estornos quando faltar na loja (no máximo a tarifa do pedido). Confirmar?';
    if (!window.confirm(msg)) return;
    setSaving(true);
    try {
      const d = await apiPost('/api/admin/refund-fee-payer', { payer: next });
      setPayer(d.payer);
      toast('Responsável pela tarifa do estorno atualizado.');
    } catch (e: any) {
      toast(e?.message || 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title="↩️ Tarifa Pix nos estornos">
      <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-3">
        O Asaas não devolve a tarifa Pix quando um pedido é estornado. A comissão do app sempre volta a partir da conta da plataforma; esta chave decide quem paga a tarifa perdida.
      </p>
      <div className="flex items-center gap-3 flex-wrap">
        <span className={`text-xs font-bold ${!isPlatform ? 'text-purple-600' : 'text-zinc-400'}`}>Loja paga</span>
        <button
          type="button"
          role="switch"
          aria-checked={isPlatform}
          disabled={saving || !payer}
          onClick={toggle}
          className={`relative inline-flex h-7 w-14 items-center rounded-full transition disabled:opacity-40 cursor-pointer ${isPlatform ? 'bg-emerald-600' : 'bg-zinc-400 dark:bg-zinc-600'}`}
          title="Alternar quem paga a tarifa do estorno"
        >
          <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${isPlatform ? 'translate-x-8' : 'translate-x-1'}`} />
        </button>
        <span className={`text-xs font-bold ${isPlatform ? 'text-emerald-600' : 'text-zinc-400'}`}>Plataforma paga</span>
      </div>
      <p className="text-xs text-zinc-500 mt-3">
        {!payer
          ? 'Carregando...'
          : isPlatform
          ? 'Ativo: a plataforma cobre a tarifa (até o valor da tarifa do pedido) quando faltar na conta da loja.'
          : 'Ativo: a loja paga a tarifa. Sem saldo suficiente na loja, o estorno é recusado e o pedido continua pago.'}
      </p>
    </Panel>
  );
}

const KIND_LABEL: Record<string, string> = {
  WITHDRAWAL: 'Saque de parceiro',
  SETTLEMENT: 'Repasse',
  REFUND_FEE: 'Tarifa de estorno',
  PIX_REFUND: 'Estorno Pix',
  PAYMENT_SPLIT: 'Split',
  UNKNOWN: 'Desconhecido',
  AUTH: 'Token inválido',
  ERROR: 'Erro'
};

function TransferValidationPanel({ toast }: { toast: (m: string) => void }) {
  const [cfg, setCfg] = useState<{ mode: string; manualUntil?: string | null } | null>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [tableReady, setTableReady] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await apiGet('/api/admin/transfer-validation');
      setCfg(d.config);
      setLogs(Array.isArray(d.logs) ? d.logs : []);
      setTableReady(d.tableReady !== false);
    } catch (e: any) {
      toast(e?.message || 'Erro ao carregar a validação de saques');
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const save = async (body: any, okMsg: string) => {
    setSaving(true);
    try {
      const d = await apiPost('/api/admin/transfer-validation', body);
      setCfg(d.config);
      toast(okMsg);
    } catch (e: any) {
      toast(e?.message || 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  };

  const enforce = cfg?.mode === 'ENFORCE';
  const manualOpen = !!cfg?.manualUntil && new Date(cfg.manualUntil).getTime() > Date.now();
  const suspicious = logs.filter(l => (l.kind === 'UNKNOWN' || l.kind === 'AUTH' || String(l.reason || '').startsWith('Modo monitor')) && l.operation_type !== 'PIX_REFUND');

  const toggleMode = () => {
    const next = enforce ? 'MONITOR' : 'ENFORCE';
    const msg = next === 'ENFORCE'
      ? 'BLOQUEAR saques que não foram criados pelo app (ex.: feitos direto no painel do Asaas)? Saques, repasses e estornos do app continuam normais. Para um saque manual seu, use "Liberar saque manual".'
      : 'Voltar ao modo MONITOR? Todos os saques serão aprovados e apenas registrados aqui.';
    if (!window.confirm(msg)) return;
    save({ mode: next }, next === 'ENFORCE' ? 'Bloqueio de saques não autorizados ativado.' : 'Modo monitor ativado.');
  };

  return (
    <Panel
      title="🛡️ Validação de saques (anti-fraude)"
      actions={<button onClick={() => { setOpen(o => !o); if (!open) load(); }} className="text-xs font-bold text-purple-600 hover:underline cursor-pointer">{open ? 'Ocultar' : 'Ver detalhes'}</button>}
    >
      <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-3">
        Com o mecanismo ligado no Asaas, cada saque ou transferência da conta da plataforma e das subcontas é conferido aqui antes de sair. O app aprova o que ele mesmo criou (saques de parceiros, repasses e estornos).
      </p>
      <div className="flex items-center gap-3 flex-wrap">
        <span className={`text-xs font-bold ${!enforce ? 'text-amber-600' : 'text-zinc-400'}`}>Monitorar</span>
        <button
          type="button"
          role="switch"
          aria-checked={enforce}
          disabled={saving || !cfg}
          onClick={toggleMode}
          className={`relative inline-flex h-7 w-14 items-center rounded-full transition disabled:opacity-40 cursor-pointer ${enforce ? 'bg-emerald-600' : 'bg-zinc-400 dark:bg-zinc-600'}`}
          title="Alternar entre monitorar e bloquear saques não autorizados"
        >
          <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${enforce ? 'translate-x-8' : 'translate-x-1'}`} />
        </button>
        <span className={`text-xs font-bold ${enforce ? 'text-emerald-600' : 'text-zinc-400'}`}>Bloquear não autorizados</span>
        {enforce && (
          manualOpen ? (
            <button disabled={saving} onClick={() => save({ manualMinutes: 0 }, 'Saque manual fechado.')} className="ml-auto text-xs font-bold px-3 py-1.5 rounded-lg bg-red-600 text-white cursor-pointer">
              Fechar saque manual (aberto até {new Date(cfg!.manualUntil!).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})
            </button>
          ) : (
            <button disabled={saving} onClick={() => { if (window.confirm('Liberar por 15 minutos um saque feito por você direto no painel do Asaas?')) save({ manualMinutes: 15 }, 'Saque manual liberado por 15 minutos.'); }} className="ml-auto text-xs font-bold px-3 py-1.5 rounded-lg bg-amber-500 text-white cursor-pointer">
              Liberar saque manual (15 min)
            </button>
          )
        )}
      </div>
      <p className="text-xs text-zinc-500 mt-3">
        {enforce
          ? 'Ativo: saque que não foi criado pelo app é recusado pelo Asaas, a não ser durante a liberação manual.'
          : 'Ativo: modo monitor. Tudo é aprovado; os saques que seriam recusados aparecem marcados abaixo.'}
      </p>
      {suspicious.length > 0 && (
        <p className="text-xs font-bold text-red-600 mt-2">⚠️ {suspicious.length} saque(s) não criados pelo app nas últimas validações. Confira em &quot;Ver detalhes&quot;.</p>
      )}
      {open && (
        <div className="mt-3 space-y-2">
          <div className="text-xs text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg p-3 leading-relaxed">
            <strong>Como ligar no Asaas:</strong> Menu do usuário → Integrações → Mecanismos de segurança → Validação de saque via webhook.
            URL: <code className="select-all">https://www.acaifood.app.br/api/asaas/transfer-validation</code> · Token: o mesmo token de webhook do app.
            Marque também &quot;estornos Pix&quot; se quiser registrá-los. Deixe em <strong>Monitorar</strong> alguns dias e só depois mude para <strong>Bloquear</strong>.
          </div>
          {!tableReady && <p className="text-xs text-amber-600 font-bold">Tabela de registros ainda não criada (migration R32).</p>}
          {logs.length === 0 ? (
            <p className="text-xs text-zinc-500">Nenhuma validação recebida ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-zinc-500">
                    <th className="py-1 pr-2">Quando</th><th className="py-1 pr-2">Tipo</th><th className="py-1 pr-2">Valor</th><th className="py-1 pr-2">Decisão</th><th className="py-1">Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map(l => (
                    <tr key={l.id} className="border-t border-zinc-100 dark:border-zinc-800">
                      <td className="py-1 pr-2 whitespace-nowrap">{fmtDate(l.created_at)}</td>
                      <td className="py-1 pr-2">{KIND_LABEL[l.kind] || l.kind || l.operation_type}</td>
                      <td className="py-1 pr-2 whitespace-nowrap">{l.value != null ? fmtMoney(l.value) : '—'}</td>
                      <td className={`py-1 pr-2 font-bold ${l.decision === 'REFUSED' ? 'text-red-600' : 'text-emerald-600'}`}>{l.decision === 'REFUSED' ? 'Recusado' : 'Aprovado'}</td>
                      <td className="py-1">{l.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

function Panel({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="font-bold text-zinc-900 dark:text-white">{title}</h3>
        {actions}
      </div>
      {children}
    </div>
  );
}

function SubaccountsPanel({ toast }: { toast: (m: string) => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [keyFilter, setKeyFilter] = useState<'ALL' | 'WITH_KEY' | 'NO_KEY'>('ALL');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await apiGet('/api/admin/subaccounts');
      setRows(data.subaccounts || []);
    } catch (e: any) { setError(e.message); }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const recheck = async (userId: string) => {
    setBusyId(userId);
    try {
      const data = await apiPost('/api/asaas/account-status-sync', { userId });
      if (data?.success === false) throw new Error(data?.error || 'Asaas não respondeu');
      toast(`Situação atualizada: ${STATUS_LABEL[data?.status] || data?.status || 'consultada'}`);
      await load();
    } catch (e: any) { toast(`Erro ao reconsultar: ${e.message}`); }
    setBusyId(null);
  };

  // Subconta antiga sem chave guardada: o app não consegue consultar o Asaas.
  // O admin confere no painel do Asaas (Subcontas) e registra a situação aqui.
  const setManual = async (userId: string, action: 'mark_approved' | 'mark_pending') => {
    const note = window.prompt(action === 'mark_approved'
      ? 'Confirme que a subconta está APROVADA no painel do Asaas. Como você conferiu? (fica no log)'
      : 'Motivo para voltar a subconta para "em análise" (fica no log):');
    if (note === null) return;
    setBusyId(userId);
    try {
      const data = await apiPost('/api/admin/subaccounts', { userId, action, note });
      toast(`Situação registrada: ${STATUS_LABEL[data?.status] || data?.status}`);
      await load();
    } catch (e: any) { toast(`Erro: ${e.message}`); }
    setBusyId(null);
  };

  // Troca para o modelo BaaS: encerra a subconta antiga e o parceiro abre uma nova pelo app.
  const closeOrUnlink = async (r: any, action: 'close_in_asaas' | 'unlink_closed') => {
    const question = action === 'close_in_asaas'
      ? `Encerrar no Asaas a subconta de "${r.name}"? É IRREVERSÍVEL. O parceiro terá de abrir uma nova pelo app.\n\nEscreva o motivo (fica no log):`
      : `Só use se o Asaas JÁ ENCERROU a subconta de "${r.name}" (suporte ou painel).\n\nComo você confirmou o encerramento? (fica no log)`;
    const note = window.prompt(question);
    if (note === null) return;
    setBusyId(r.id);
    try {
      await apiPost('/api/admin/subaccounts', { userId: r.id, action, note });
      toast(action === 'close_in_asaas'
        ? 'Subconta encerrada no Asaas. O parceiro já pode abrir a nova em "Minha conta Asaas".'
        : 'Vínculo removido. O parceiro já pode abrir a nova em "Minha conta Asaas".');
      await load();
    } catch (e: any) { toast(`Erro: ${e.message}`); }
    setBusyId(null);
  };

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of rows) {
      const st = String(r.status || 'PENDING_DOCUMENTS');
      counts[st] = (counts[st] || 0) + 1;
    }
    return counts;
  }, [rows]);

  const statusOptions = useMemo(() => {
    const baseOrder = ['APPROVED', 'PENDING_DOCUMENTS', 'AWAITING_APPROVAL', 'REJECTED', 'NEEDS_ADMIN', 'PENDING', 'PENDING_PAYMENT'];
    const extras = Object.keys(statusCounts).filter(k => !baseOrder.includes(k));
    return [...baseOrder.filter(k => statusCounts[k] > 0 || k === statusFilter), ...extras];
  }, [statusCounts, statusFilter]);

  const hasActiveFilters = onlyAttention || searchQuery.trim().length > 0 || roleFilter !== 'ALL' || statusFilter !== 'ALL' || keyFilter !== 'ALL';

  const clearFilters = () => {
    setOnlyAttention(false);
    setSearchQuery('');
    setRoleFilter('ALL');
    setStatusFilter('ALL');
    setKeyFilter('ALL');
  };

  const visible = useMemo(() => {
    const qNorm = normalizeText(searchQuery);
    const qDigits = searchQuery.replace(/\D/g, '');

    return rows.filter(r => {
      const hasRejectedDoc = String(r.detail?.documentation || '').toUpperCase() === 'REJECTED';
      if (onlyAttention && !(r.status === 'NEEDS_ADMIN' || r.status === 'REJECTED' || hasRejectedDoc || (r.accountId && !r.hasApiKey))) {
        return false;
      }
      if (statusFilter !== 'ALL' && String(r.status || '') !== statusFilter) {
        return false;
      }
      if (roleFilter !== 'ALL' && normalizeRoleGroup(r.role) !== roleFilter) {
        return false;
      }
      if (keyFilter === 'WITH_KEY' && !r.hasApiKey) {
        return false;
      }
      if (keyFilter === 'NO_KEY' && !(r.accountId && !r.hasApiKey)) {
        return false;
      }
      if (qNorm || qDigits) {
        const nameNorm = normalizeText(r.name);
        const roleNorm = normalizeText(ROLE_PT[String(r.role || '').toUpperCase()] || r.role);
        const statusNorm = normalizeText(STATUS_LABEL[r.status] || r.status);
        const detailNorm = normalizeText(formatDetail(r.detail));
        const accountNorm = normalizeText(r.accountId);
        const docRaw = String(r.document || '');
        const docDigits = docRaw.replace(/\D/g, '');

        const matchText = qNorm
          ? (nameNorm.includes(qNorm) || roleNorm.includes(qNorm) || statusNorm.includes(qNorm) || detailNorm.includes(qNorm) || accountNorm.includes(qNorm) || normalizeText(docRaw).includes(qNorm))
          : false;
        const matchDigits = qDigits.length > 0 && docDigits.includes(qDigits);

        if (!matchText && !matchDigits) return false;
      }
      return true;
    });
  }, [rows, onlyAttention, statusFilter, roleFilter, keyFilter, searchQuery]);

  return (
    <Panel
      title={`Subcontas Asaas (${hasActiveFilters ? `${visible.length} de ${rows.length}` : rows.length})`}
      actions={
        <div className="flex items-center gap-2 flex-wrap">
          <label className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={onlyAttention} onChange={e => setOnlyAttention(e.target.checked)} />
            Só com problema
          </label>
          <button onClick={load} className="text-xs px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800">Atualizar</button>
        </div>
      }
    >
      {/* Barra de filtros de Subcontas */}
      <div className="mb-4 space-y-2.5 bg-zinc-50 dark:bg-zinc-950/50 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
        {/* Chips rápidos por situação */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`px-2.5 py-1 rounded-full transition shrink-0 cursor-pointer ${
              statusFilter === 'ALL'
                ? 'bg-purple-600 text-white'
                : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700'
            }`}
          >
            Todas ({rows.length})
          </button>
          {statusOptions.map(st => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(prev => prev === st ? 'ALL' : st)}
              className={`px-2.5 py-1 rounded-full transition shrink-0 cursor-pointer ${
                statusFilter === st
                  ? 'bg-purple-600 text-white'
                  : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700'
              }`}
            >
              {STATUS_LABEL[st] || st} ({statusCounts[st] || 0})
            </button>
          ))}
        </div>

        {/* Busca + selects */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Buscar por nome, CPF/CNPJ ou detalhe..."
              className="w-full px-3 pr-7 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 outline-none focus:ring-2 focus:ring-purple-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-xs font-bold cursor-pointer"
                title="Limpar busca"
              >
                ✕
              </button>
            )}
          </div>

          <select
            value={roleFilter}
            onChange={e => setRoleFilter(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
          >
            <option value="ALL" className="bg-white dark:bg-zinc-900">Todos os perfis</option>
            <option value="LOJA" className="bg-white dark:bg-zinc-900">Batedeira/Loja</option>
            <option value="MOTORISTA" className="bg-white dark:bg-zinc-900">Motoboy / Entregador</option>
            <option value="CAMINHAO" className="bg-white dark:bg-zinc-900">Caminhão</option>
            <option value="FORNECEDOR" className="bg-white dark:bg-zinc-900">Fornecedor</option>
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
          >
            <option value="ALL" className="bg-white dark:bg-zinc-900">Todas as situações</option>
            {statusOptions.map(st => (
              <option key={st} value={st} className="bg-white dark:bg-zinc-900">
                {STATUS_LABEL[st] || st} ({statusCounts[st] || 0})
              </option>
            ))}
          </select>

          <select
            value={keyFilter}
            onChange={e => setKeyFilter(e.target.value as 'ALL' | 'WITH_KEY' | 'NO_KEY')}
            className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
          >
            <option value="ALL" className="bg-white dark:bg-zinc-900">Todas as contas (chave)</option>
            <option value="WITH_KEY" className="bg-white dark:bg-zinc-900">BaaS atual (com chave)</option>
            <option value="NO_KEY" className="bg-white dark:bg-zinc-900">Antiga (sem chave — trocar)</option>
          </select>
        </div>

        {/* Contador + limpar */}
        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span>
            Exibindo <strong className="text-zinc-900 dark:text-white">{visible.length}</strong> de <strong className="text-zinc-900 dark:text-white">{rows.length}</strong> subcontas
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-purple-600 dark:text-purple-400 hover:underline font-bold cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>
      </div>

      {loading && <p className="text-sm text-zinc-500">Carregando...</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!loading && !error && visible.length === 0 && (
        <div className="py-6 text-center space-y-2">
          <p className="text-sm text-zinc-500">
            {hasActiveFilters ? 'Nenhuma subconta encontrada com os filtros selecionados.' : 'Nenhuma subconta.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-xs sm:text-sm">
          <thead>
            <tr className="text-left text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
              <th className="py-2 pr-2">Nome</th>
              <th className="py-2 pr-2">Perfil</th>
              <th className="py-2 pr-2">CPF/CNPJ</th>
              <th className="py-2 pr-2">Situação</th>
              <th className="py-2 pr-2">Detalhe</th>
              <th className="py-2 pr-2">Cadastro</th>
              <th className="py-2"></th>
            </tr>
          </thead>
          <tbody>
            {visible.map(r => (
              <tr key={r.id} className="border-b border-zinc-100 dark:border-zinc-800 align-top">
                <td className="py-2 pr-2 font-semibold text-zinc-900 dark:text-white">{r.name || '—'}</td>
                <td className="py-2 pr-2">{ROLE_PT[String(r.role || '').toUpperCase()] || r.role}</td>
                <td className="py-2 pr-2 font-mono">{r.document || '—'}</td>
                <td className="py-2 pr-2">
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${statusClass(r.status)}`}>
                    {STATUS_LABEL[r.status] || r.status}
                  </span>
                  {!r.accountId && <div className="text-[11px] text-zinc-500 mt-1">Sem subconta criada</div>}
                  {r.accountId && !r.hasApiKey && <div className="text-[11px] text-red-600 mt-1">Subconta antiga (antes do BaaS): trocar</div>}
                </td>
                <td className="py-2 pr-2 text-[11px] text-zinc-600 dark:text-zinc-400 max-w-[220px] break-words">
                  {formatDetail(r.detail)}
                </td>
                <td className="py-2 pr-2">{fmtDate(r.createdAt)}</td>
                <td className="py-2 space-y-1">
                  {r.accountId && r.hasApiKey && (
                    <button
                      disabled={busyId === r.id}
                      onClick={() => recheck(r.id)}
                      className="text-xs px-2 py-1 rounded bg-purple-600 text-white disabled:opacity-50"
                    >
                      {busyId === r.id ? '...' : 'Reconsultar'}
                    </button>
                  )}
                  {r.accountId && !r.hasApiKey && (
                    <div className="flex flex-col gap-1">
                      {r.status !== 'APPROVED' && (
                        <button disabled={busyId === r.id} onClick={() => setManual(r.id, 'mark_approved')} className="text-xs px-2 py-1 rounded bg-emerald-600 text-white disabled:opacity-50 whitespace-nowrap">
                          Aprovada no Asaas
                        </button>
                      )}
                      {r.status === 'APPROVED' && (
                        <button disabled={busyId === r.id} onClick={() => setManual(r.id, 'mark_pending')} className="text-xs px-2 py-1 rounded bg-amber-600 text-white disabled:opacity-50 whitespace-nowrap">
                          Voltar p/ em análise
                        </button>
                      )}
                    </div>
                  )}
                  {r.accountId && (
                    <div className="flex flex-col gap-1 pt-1">
                      <button disabled={busyId === r.id} onClick={() => closeOrUnlink(r, 'close_in_asaas')} className="text-xs px-2 py-1 rounded bg-red-600 text-white disabled:opacity-50 whitespace-nowrap">
                        Encerrar no Asaas
                      </button>
                      <button disabled={busyId === r.id} onClick={() => closeOrUnlink(r, 'unlink_closed')} className="text-xs px-2 py-1 rounded border border-red-400 text-red-600 disabled:opacity-50 whitespace-nowrap">
                        Desvincular (já encerrada no Asaas)
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

const SETTLEMENT_STATUSES = ['', 'PENDING', 'PROCESSING', 'WAITING_ACCOUNT', 'REVIEW', 'DONE', 'FAILED', 'CANCELLED'];
const SETTLEMENT_STATUS_PT: Record<string, string> = {
  DONE: 'Liquidado',
  PENDING: 'Pendente',
  PROCESSING: 'Processando',
  WAITING_ACCOUNT: 'Aguardando subconta',
  REVIEW: 'Em revisão',
  FAILED: 'Falhou',
  CANCELLED: 'Cancelado'
};

function SettlementsPanel({ toast }: { toast: (m: string) => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await apiGet(`/api/admin/settlements${status ? `?status=${status}` : ''}`);
      setRows(data.settlements || []);
    } catch (e: any) { setError(e.message); }
    setLoading(false);
  }, [status]);

  useEffect(() => { load(); }, [load]);

  const act = async (settlementId: string, action: 'approve_review' | 'cancel_settlement') => {
    const reason = window.prompt(action === 'approve_review' ? 'Motivo da aprovação (fica no log):' : 'Motivo do cancelamento (fica no log):');
    if (reason === null) return;
    setBusyId(settlementId);
    try {
      const data = await apiPost('/api/admin/settlements', { settlementId, action, reason });
      toast(action === 'approve_review'
        ? `Repasse aprovado com valor recalculado: ${fmtMoney(data?.amount)}`
        : 'Repasse cancelado');
      await load();
    } catch (e: any) { toast(`Erro: ${e.message}`); }
    setBusyId(null);
  };

  return (
    <Panel
      title={`Repasses dos pedidos (${rows.length})`}
      actions={
        <div className="flex items-center gap-2">
          <select value={status} onChange={e => setStatus(e.target.value)} className="text-xs px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent">
            {SETTLEMENT_STATUSES.map(s => <option key={s} value={s}>{s ? (SETTLEMENT_STATUS_PT[s] || s) : 'Todos'}</option>)}
          </select>
          <button onClick={load} className="text-xs px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 cursor-pointer">Atualizar</button>
        </div>
      }
    >
      <p className="text-xs text-zinc-500 mb-3">
        Histórico oficial de liquidações pós-PIN. No modelo atual (cobrança na subconta da loja), a loja já recebe sua parte automaticamente no pagamento via Split e a transferência pós-PIN envia a corrida do entregador.
      </p>
      {loading && <p className="text-sm text-zinc-500">Carregando...</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!loading && !error && rows.length === 0 && <p className="text-sm text-zinc-500">Nenhum repasse neste status.</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-xs sm:text-sm">
          <thead>
            <tr className="text-left text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
              <th className="py-2 pr-2">Pedido</th>
              <th className="py-2 pr-2">Parceiro</th>
              <th className="py-2 pr-2">Papel</th>
              <th className="py-2 pr-2">Valor</th>
              <th className="py-2 pr-2">Status</th>
              <th className="py-2 pr-2">Observação</th>
              <th className="py-2 pr-2">Criado</th>
              <th className="py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => {
              const isSellerSplit = Boolean(
                r.is_seller_split ||
                (String(r.role || '').toLowerCase() === 'seller' &&
                  Number(r.amount || 0) === 0 &&
                  String(r.last_error || '').toLowerCase().includes('modelo novo'))
              );
              return (
              <tr key={r.id} className="border-b border-zinc-100 dark:border-zinc-800 align-top">
                <td className="py-2 pr-2 font-mono">#{String(r.order_id || '').slice(0, 8)}</td>
                <td className="py-2 pr-2 font-medium text-zinc-900 dark:text-white">{r.partner_name || '—'}</td>
                <td className="py-2 pr-2">{ROLE_PT[String(r.role || '').toUpperCase()] || r.role}</td>
                <td className="py-2 pr-2 font-bold">
                  {isSellerSplit ? (
                    <div className="leading-tight">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {r.seller_split_amount != null ? fmtMoney(r.seller_split_amount) : 'No Split'}
                      </span>
                      <span className="block text-[10px] font-normal text-zinc-500">Recebido no pagamento</span>
                    </div>
                  ) : (
                    fmtMoney(r.amount)
                  )}
                </td>
                <td className="py-2 pr-2">
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${isSellerSplit ? 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300' : r.status === 'DONE' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' : r.status === 'FAILED' || r.status === 'CANCELLED' ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'}`}>
                    {isSellerSplit ? 'Split na hora' : (SETTLEMENT_STATUS_PT[r.status] || r.status)}
                  </span>
                </td>
                <td className="py-2 pr-2 text-[11px] text-zinc-600 dark:text-zinc-400 max-w-[220px] break-words">
                  {isSellerSplit
                    ? 'Recebido direto na subconta da loja no pagamento (sem transferência pós-PIN)'
                    : (r.last_error || (r.asaas_transfer_id ? `Transferência Asaas: ${String(r.asaas_transfer_id).slice(0, 8)}…` : '—'))}
                </td>
                <td className="py-2 pr-2 whitespace-nowrap">{fmtDate(r.created_at)}</td>
                <td className="py-2 space-x-1 whitespace-nowrap">
                  {r.status === 'REVIEW' && (
                    <button disabled={busyId === r.id} onClick={() => act(r.id, 'approve_review')} className="text-xs px-2 py-1 rounded bg-emerald-600 text-white disabled:opacity-50">Aprovar</button>
                  )}
                  {['REVIEW', 'PENDING', 'FAILED'].includes(r.status) && (
                    <button disabled={busyId === r.id} onClick={() => act(r.id, 'cancel_settlement')} className="text-xs px-2 py-1 rounded bg-red-600 text-white disabled:opacity-50">Cancelar</button>
                  )}
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function AuditLogPanel() {
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);
  const [action, setAction] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      if (action.trim()) qs.set('action', action.trim());
      const data = await apiGet(`/api/admin/audit-log?${qs.toString()}`);
      setRows(data.entries || []);
    } catch (e: any) { setError(e.message); }
    setLoading(false);
  }, [from, to, action]);

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Panel title="Log de auditoria (somente leitura)">
      <div className="flex flex-wrap gap-2 items-end mb-3 text-xs">
        <label className="flex flex-col">De<input type="date" value={from} onChange={e => setFrom(e.target.value)} className="px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent" /></label>
        <label className="flex flex-col">Até<input type="date" value={to} onChange={e => setTo(e.target.value)} className="px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent" /></label>
        <label className="flex flex-col">Ação<input value={action} onChange={e => setAction(e.target.value)} placeholder="ex.: WITHDRAWAL" className="px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent" /></label>
        <button onClick={load} className="px-3 py-1.5 rounded bg-purple-600 text-white font-bold">Filtrar</button>
      </div>
      {loading && <p className="text-sm text-zinc-500">Carregando...</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!loading && !error && rows.length === 0 && <p className="text-sm text-zinc-500">Nenhum registro no período.</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-xs sm:text-sm">
          <thead>
            <tr className="text-left text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
              <th className="py-2 pr-2">Data</th>
              <th className="py-2 pr-2">Quem</th>
              <th className="py-2 pr-2">Ação</th>
              <th className="py-2 pr-2">Alvo</th>
              <th className="py-2 pr-2">IP</th>
              <th className="py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <React.Fragment key={r.id}>
                <tr className="border-b border-zinc-100 dark:border-zinc-800">
                  <td className="py-2 pr-2 whitespace-nowrap">{fmtDate(r.created_at)}</td>
                  <td className="py-2 pr-2">{r.actor_name}</td>
                  <td className="py-2 pr-2 font-mono">{r.action}</td>
                  <td className="py-2 pr-2 font-mono">{r.target_type || ''} {r.target_id ? String(r.target_id).slice(0, 12) : ''}</td>
                  <td className="py-2 pr-2">{r.ip_address || ''}</td>
                  <td className="py-2">
                    <button onClick={() => setOpenId(openId === r.id ? null : r.id)} className="text-xs underline text-purple-600">
                      {openId === r.id ? 'Fechar' : 'Detalhes'}
                    </button>
                  </td>
                </tr>
                {openId === r.id && (
                  <tr>
                    <td colSpan={6} className="py-2">
                      <div className="grid sm:grid-cols-2 gap-2">
                        <pre className="text-[11px] bg-zinc-50 dark:bg-zinc-950 p-2 rounded overflow-auto max-h-60">Antes: {JSON.stringify(r.before_state, null, 2)}</pre>
                        <pre className="text-[11px] bg-zinc-50 dark:bg-zinc-950 p-2 rounded overflow-auto max-h-60">Depois: {JSON.stringify(r.after_state, null, 2)}</pre>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function SlaPanel({ toast }: { toast: (m: string) => void }) {
  const lastMonth = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); })();
  const [rows, setRows] = useState<any[]>([]);
  const [month, setMonth] = useState(lastMonth);
  const [uptime, setUptime] = useState('');
  const [source, setSource] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await apiGet('/api/admin/sla');
      setRows(data.rows || []);
    } catch (e: any) { setError(e.message); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      await apiPost('/api/admin/sla', { month, uptimePercent: Number(String(uptime).replace(',', '.')), source });
      toast('Disponibilidade registrada');
      setUptime('');
      await load();
    } catch (e: any) { toast(`Erro: ${e.message}`); }
    setSaving(false);
  };

  return (
    <Panel title="Disponibilidade mensal (SLA)">
      <p className="text-xs text-zinc-500 mb-3">
        Informe a disponibilidade medida por um monitor externo (ex.: UptimeRobot). O relatório mensal mostra "não medido" quando o mês não tem valor.
      </p>
      <div className="flex flex-wrap gap-2 items-end mb-4 text-xs">
        <label className="flex flex-col">Mês<input type="month" value={month} onChange={e => setMonth(e.target.value)} className="px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent" /></label>
        <label className="flex flex-col">Disponibilidade (%)<input value={uptime} onChange={e => setUptime(e.target.value)} placeholder="99,95" className="px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent w-28" /></label>
        <label className="flex flex-col">Fonte<input value={source} onChange={e => setSource(e.target.value)} placeholder="UptimeRobot" className="px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-transparent" /></label>
        <button disabled={saving || !uptime || !source} onClick={save} className="px-3 py-1.5 rounded bg-purple-600 text-white font-bold disabled:opacity-50">Salvar</button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <table className="w-full text-xs sm:text-sm">
        <thead>
          <tr className="text-left text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
            <th className="py-2 pr-2">Mês</th>
            <th className="py-2 pr-2">Disponibilidade</th>
            <th className="py-2 pr-2">Fonte</th>
            <th className="py-2">Registrado em</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r: any) => (
            <tr key={r.month} className="border-b border-zinc-100 dark:border-zinc-800">
              <td className="py-2 pr-2">{r.month}</td>
              <td className="py-2 pr-2">{Number(r.uptime_percent).toLocaleString('pt-BR', { maximumFractionDigits: 3 })}%</td>
              <td className="py-2 pr-2">{r.source}</td>
              <td className="py-2">{fmtDate(r.created_at)}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr><td colSpan={4} className="py-2 text-zinc-500">Nenhum mês registrado.</td></tr>
          )}
        </tbody>
      </table>
    </Panel>
  );
}
