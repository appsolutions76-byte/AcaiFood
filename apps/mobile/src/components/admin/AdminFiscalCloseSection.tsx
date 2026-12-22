"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  FileText,
  Download,
  Printer,
  RefreshCw,
  Copy,
  Check,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Ban,
  Search,
  Building2,
  Bike,
  Truck,
  Store,
  UserCheck,
  X,
  ChevronLeft,
  ChevronRight,
  Layers,
  MapPin,
  Mail,
  Phone,
  ClipboardCheck,
  Save,
} from "lucide-react";
import { getAuthHeaders } from "@/store/useAppStore";

// R43 + R86 — Central Fiscal Mensal para Contador (NFS-e)

type FiscalInvoiceStatus = "PENDING" | "ISSUED" | "EXEMPT";

type FiscalInvoiceRecord = {
  month: string;
  taxKey: string;
  partnerIds: string[];
  documento: string;
  tomadorNome: string;
  status: FiscalInvoiceStatus;
  nfseNumber: string;
  nfseSeries: string;
  issuedAt: string | null;
  issuedAmount: number | null;
  notes: string;
  updatedBy: string | null;
  updatedAt: string | null;
};

type PartnerFiscalRow = {
  taxKey: string;
  partnerId: string;
  partnerIds: string[];
  papel: "VENDEDOR" | "ENTREGADOR" | "ATIVACAO" | "MISTO";
  tipo: string;
  tiposList: string[];
  titularNome: string;
  nomeFantasia: string;
  nome: string;
  documento: string;
  documentoFormatado: string;
  tipoPessoa: "PF" | "PJ" | "INDEFINIDO";
  regimeJuridico: string;
  email: string;
  telefone: string;
  logradouro: string;
  numero: string;
  bairro: string;
  cep: string;
  cidade: string;
  uf: string;
  enderecoCompleto: string;
  cadastroFiscalCompleto: boolean;
  pendenciasCadastro: string[];
  pedidos: number;
  valorBaseVendas: number;
  valorBaseFretes: number;
  valorBase: number;
  taxaVendas: number;
  taxaTransporte: number;
  taxaAtivacao: number;
  comissao: number;
  tarifaAsaas: number;
  freteSubsidiado: number;
  repasseLiquido: number;
  pedidosEstimados: number;
  discriminacaoSugerida: string;
  invoiceStatus: FiscalInvoiceStatus;
  invoice: FiscalInvoiceRecord | null;
};

type Totals = {
  pedidos: number;
  pedidosEstimados: number;
  produtos: number;
  fretes: number;
  comissaoVendas: number;
  comissaoFrete: number;
  taxaAtivacaoTotal: number;
  comissaoBatedeiras: number;
  comissaoFornecedores: number;
  comissaoMotoboys: number;
  comissaoCaminhoes: number;
  comissaoTotal: number;
  tarifaAsaasTotal: number;
  tarifaAsaasPlataforma: number;
  receitaLiquida: number;
  tomadoresUnificados: number;
  notasEmitidasCount: number;
  notasIsentasCount: number;
  notasPendentesCount: number;
  valorJaEmitido: number;
  valorPendenteEmissao: number;
  pendenciasCadastroCount: number;
};

const formatMoney = (v: number) =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const currentMonthBelem = () =>
  new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 7);

const previousMonth = (m: string) => {
  const [y, mm] = m.split("-").map(Number);
  return mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, "0")}`;
};

const nextMonth = (m: string) => {
  const [y, mm] = m.split("-").map(Number);
  return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
};

const monthLabel = (m: string) => {
  const [y, mm] = m.split("-").map(Number);
  const names = [
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
  ];
  return `${names[(mm || 1) - 1]} de ${y}`;
};

const escapeHtml = (s: string) =>
  String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function buildClipboardBlock(p: PartnerFiscalRow, month: string): string {
  const lines = [
    `=== FICHA FISCAL PARA EMISSÃO DE NFS-e — AÇAÍFOOD (${month}) ===`,
    `Tomador (Titular/Razão Social): ${p.titularNome || p.nome || "NÃO INFORMADO"}`,
    p.nomeFantasia && p.nomeFantasia !== p.titularNome ? `Nome Fantasia / Loja: ${p.nomeFantasia}` : "",
    `CPF/CNPJ: ${p.documentoFormatado || p.documento || "SEM CADASTRO"} (${p.tipoPessoa}${p.regimeJuridico ? ` - ${p.regimeJuridico}` : ""})`,
    `Categoria: ${p.tipo}`,
    `Endereço: ${p.enderecoCompleto || "ENDEREÇO INCOMPLETO"}`,
    `Logradouro: ${p.logradouro || "-"} | Nº: ${p.numero || "-"} | Bairro: ${p.bairro || "-"}`,
    `Cidade/UF: ${p.cidade || "-"}${p.uf ? `/${p.uf}` : ""} | CEP: ${p.cep || "-"}`,
    `E-mail: ${p.email || "-"} | Telefone: ${p.telefone || "-"}`,
    ``,
    `VALOR BRUTO DA NOTA (NFS-e): ${formatMoney(p.comissao)}`,
    p.taxaVendas > 0 ? `  - Comissão Bruta de Vendas: ${formatMoney(p.taxaVendas)} (sobre ${formatMoney(p.valorBaseVendas)})` : "",
    p.taxaTransporte > 0 ? `  - Comissão Bruta de Entregas: ${formatMoney(p.taxaTransporte)} (sobre ${formatMoney(p.valorBaseFretes)})` : "",
    p.taxaAtivacao > 0 ? `  - Taxa de Ativação de Conta: ${formatMoney(p.taxaAtivacao)}` : "",
    `Pedidos concluídos no mês: ${p.pedidos}`,
    ``,
    `DISCRIMINAÇÃO SUGERIDA DO SERVIÇO:`,
    p.discriminacaoSugerida,
  ].filter((l) => l !== "");
  return lines.join("\n");
}

export function AdminFiscalCloseSection() {
  // Nos primeiros 10 dias do mês, abre no mês anterior (época de emissão das notas)
  const initialMonth = useMemo(() => {
    const cur = currentMonthBelem();
    const day = Number(new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(8, 10));
    return day <= 10 ? previousMonth(cur) : cur;
  }, []);

  const [month, setMonth] = useState(initialMonth);
  const [tipo, setTipo] = useState<"all" | "Batedeira" | "Fornecedor" | "Entregador" | "Motoboy" | "Caminhão">("all");
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<"all" | FiscalInvoiceStatus>("all");
  const [search, setSearch] = useState("");
  // Padrão para o contador: unificado por CPF/CNPJ (1 linha = 1 NFS-e) + ocultar R$ 0,00
  const [groupByDoc, setGroupByDoc] = useState(true);
  const [onlyPositive, setOnlyPositive] = useState(true);
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);

  const [loading, setLoading] = useState(false);
  const [exportingCsv, setExportingCsv] = useState<"unified" | "detailed" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detailedPartners, setDetailedPartners] = useState<PartnerFiscalRow[]>([]);
  const [unifiedPartners, setUnifiedPartners] = useState<PartnerFiscalRow[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedPartner, setSelectedPartner] = useState<PartnerFiscalRow | null>(null);

  // Estado do formulário do modal de controle de NFS-e
  const [formStatus, setFormStatus] = useState<FiscalInvoiceStatus>("ISSUED");
  const [formNfseNumber, setFormNfseNumber] = useState("");
  const [formNfseSeries, setFormNfseSeries] = useState("");
  const [formIssuedAmount, setFormIssuedAmount] = useState("");
  const [formIssuedDate, setFormIssuedDate] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [savingInvoice, setSavingInvoice] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/fiscal-close?month=${encodeURIComponent(month)}`, {
        headers: await getAuthHeaders(),
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) throw new Error(json?.error || `Erro ${res.status}`);
      setDetailedPartners(Array.isArray(json.partners) ? json.partners : []);
      setUnifiedPartners(Array.isArray(json.unifiedPartners) ? json.unifiedPartners : []);
      setTotals(json.totals || null);
    } catch (e: any) {
      setError(e?.message || "Falha ao carregar o fechamento fiscal.");
      setDetailedPartners([]);
      setUnifiedPartners([]);
      setTotals(null);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  const baseList = groupByDoc ? unifiedPartners : detailedPartners;

  const visible = useMemo(() => {
    const q = search.toLowerCase().trim();
    return baseList.filter((p) => {
      if (onlyPositive && p.comissao <= 0) return false;
      if (onlyIncomplete && p.cadastroFiscalCompleto) return false;
      if (invoiceStatusFilter !== "all" && p.invoiceStatus !== invoiceStatusFilter) return false;
      if (tipo !== "all") {
        const tipos = p.tiposList && p.tiposList.length > 0 ? p.tiposList : [p.tipo];
        if (tipo === "Caminhão") {
          if (!tipos.some((t) => t === "Caminhão" || t === "Caçamba")) return false;
        } else if (tipo === "Entregador") {
          if (!tipos.some((t) => t === "Motoboy" || t === "Caminhão" || t === "Caçamba")) return false;
        } else if (!tipos.includes(tipo)) {
          return false;
        }
      }
      if (q) {
        const hay = [
          p.titularNome,
          p.nomeFantasia,
          p.nome,
          p.documento,
          p.documentoFormatado,
          p.email,
          p.telefone,
          p.cidade,
          p.bairro,
          p.cep,
          p.enderecoCompleto,
          p.tipo,
          p.invoice?.nfseNumber || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [baseList, onlyPositive, onlyIncomplete, invoiceStatusFilter, tipo, search]);

  const visibleTotals = useMemo(
    () =>
      visible.reduce(
        (a, p) => ({
          pedidos: a.pedidos + p.pedidos,
          valorBase: a.valorBase + p.valorBase,
          taxaVendas: a.taxaVendas + p.taxaVendas,
          taxaTransporte: a.taxaTransporte + p.taxaTransporte,
          taxaAtivacao: a.taxaAtivacao + p.taxaAtivacao,
          comissao: a.comissao + p.comissao,
          tarifaAsaas: a.tarifaAsaas + p.tarifaAsaas,
          repasseLiquido: a.repasseLiquido + p.repasseLiquido,
        }),
        {
          pedidos: 0,
          valorBase: 0,
          taxaVendas: 0,
          taxaTransporte: 0,
          taxaAtivacao: 0,
          comissao: 0,
          tarifaAsaas: 0,
          repasseLiquido: 0,
        }
      ),
    [visible]
  );

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      alert("Não foi possível copiar automaticamente. Selecione e copie o texto manualmente.");
    }
  };

  const openPartnerModal = (p: PartnerFiscalRow) => {
    setSelectedPartner(p);
    setFormStatus(p.invoice?.status || "ISSUED");
    setFormNfseNumber(p.invoice?.nfseNumber || "");
    setFormNfseSeries(p.invoice?.nfseSeries || "");
    setFormIssuedAmount(
      p.invoice?.issuedAmount !== null && p.invoice?.issuedAmount !== undefined
        ? String(p.invoice.issuedAmount.toFixed(2))
        : p.comissao.toFixed(2)
    );
    const dt = p.invoice?.issuedAt
      ? new Date(p.invoice.issuedAt).toISOString().slice(0, 10)
      : new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
    setFormIssuedDate(dt);
    setFormNotes(p.invoice?.notes || "");
    setSaveFeedback(null);
  };

  const handleSaveInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartner) return;
    setSavingInvoice(true);
    setSaveFeedback(null);
    try {
      const res = await fetch("/api/admin/fiscal-close/invoices", {
        method: "POST",
        headers: { ...(await getAuthHeaders()), "Content-Type": "application/json" },
        body: JSON.stringify({
          month,
          taxKey: selectedPartner.taxKey,
          partnerIds: selectedPartner.partnerIds,
          documento: selectedPartner.documentoFormatado || selectedPartner.documento,
          tomadorNome: selectedPartner.titularNome || selectedPartner.nome,
          status: formStatus,
          nfseNumber: formNfseNumber,
          nfseSeries: formNfseSeries,
          issuedAmount: formIssuedAmount ? Number(formIssuedAmount.replace(",", ".")) : selectedPartner.comissao,
          issuedAt: formStatus === "ISSUED" && formIssuedDate ? `${formIssuedDate}T12:00:00.000Z` : null,
          notes: formNotes,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || `Erro ${res.status} ao salvar nota.`);
      }
      setSaveFeedback("Controle de NFS-e salvo com sucesso!");
      await load();
      setSelectedPartner((prev) =>
        prev
          ? {
              ...prev,
              invoiceStatus: json.invoice.status,
              invoice: json.invoice,
            }
          : null
      );
    } catch (err: any) {
      setSaveFeedback(`Erro: ${err?.message || "Falha ao salvar"}`);
    } finally {
      setSavingInvoice(false);
    }
  };

  const downloadCsv = async (unified: boolean) => {
    setExportingCsv(unified ? "unified" : "detailed");
    try {
      const params = new URLSearchParams({
        format: "csv",
        month,
        groupByDoc: unified ? "true" : "false",
        tipo,
        onlyPositive: onlyPositive ? "true" : "false",
        invoiceStatus: invoiceStatusFilter,
      });
      const res = await fetch(`/api/admin/fiscal-close?${params.toString()}`, {
        headers: await getAuthHeaders(),
        cache: "no-store",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err?.error || `Erro ${res.status} ao gerar a planilha CSV.`);
        return;
      }
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = `notas_fiscais_acaifood_${month}_${unified ? "unificado_contador" : "detalhado"}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (e: any) {
      alert("Erro ao baixar CSV: " + (e?.message || "falha de rede"));
    } finally {
      setExportingCsv(null);
    }
  };

  const printFiscalReport = () => {
    const win = window.open("", "_blank", "width=1100,height=800");
    if (!win) {
      alert("Permita pop-ups para imprimir ou salvar o relatório fiscal em PDF.");
      return;
    }

    const rowsHtml = visible
      .map((p) => {
        const statusTxt =
          p.invoiceStatus === "ISSUED"
            ? `EMITIDA${p.invoice?.nfseNumber ? ` #${escapeHtml(p.invoice.nfseNumber)}` : ""}`
            : p.invoiceStatus === "EXEMPT"
            ? "ISENTA"
            : "PENDENTE";
        return `
          <tr>
            <td>
              <strong>${escapeHtml(p.titularNome || p.nome)}</strong>
              ${p.nomeFantasia && p.nomeFantasia !== p.titularNome ? `<br/><span class="muted">Loja: ${escapeHtml(p.nomeFantasia)}</span>` : ""}
              <br/><span class="muted">${escapeHtml(p.tipo)}</span>
            </td>
            <td class="mono">${escapeHtml(p.documentoFormatado || p.documento || "SEM CADASTRO")}<br/><span class="muted">${escapeHtml(p.tipoPessoa)}${p.regimeJuridico ? ` · ${escapeHtml(p.regimeJuridico)}` : ""}</span></td>
            <td>
              ${escapeHtml(p.enderecoCompleto || "Endereço incompleto")}
              <br/><span class="muted">${escapeHtml(p.email || "—")} ${p.telefone ? `· ${escapeHtml(p.telefone)}` : ""}</span>
            </td>
            <td class="num">${p.pedidos}</td>
            <td class="num">${formatMoney(p.taxaVendas)}</td>
            <td class="num">${formatMoney(p.taxaTransporte)}</td>
            <td class="num bold">${formatMoney(p.comissao)}</td>
            <td>${statusTxt}</td>
          </tr>
        `;
      })
      .join("");

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Fechamento Fiscal AçaíFood — ${escapeHtml(month)}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #18181b; margin: 24px; font-size: 11px; }
    h1 { font-size: 18px; margin: 0 0 4px; color: #4c1d95; }
    .sub { color: #52525b; font-size: 11px; margin-bottom: 16px; }
    .cards { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-bottom: 16px; }
    .card { border: 1px solid #d4d4d8; border-radius: 8px; padding: 8px 10px; background: #fafafa; }
    .card.highlight { border-color: #7c3aed; background: #f5f3ff; }
    .card .lbl { font-size: 9px; text-transform: uppercase; color: #52525b; font-weight: bold; }
    .card .val { font-size: 14px; font-weight: bold; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #e4e4e7; padding: 6px 8px; vertical-align: top; text-align: left; }
    th { background: #f4f4f5; font-size: 10px; text-transform: uppercase; }
    tfoot td { background: #f4f4f5; font-weight: bold; }
    .num { text-align: right; white-space: nowrap; }
    .bold { font-weight: bold; color: #4c1d95; }
    .mono { font-family: Consolas, monospace; font-size: 10px; }
    .muted { color: #71717a; font-size: 10px; }
    .foot { margin-top: 16px; font-size: 10px; color: #52525b; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <h1>AçaíFood — Fechamento Fiscal Mensal (Base NFS-e)</h1>
  <div class="sub">
    <strong>Prestador:</strong> Eletromecânica Baia Ltda — CNPJ 42.035.623/0001-40<br/>
    <strong>Competência:</strong> ${escapeHtml(monthLabel(month))} (${escapeHtml(month)}) &nbsp;|&nbsp;
    <strong>Modo:</strong> ${groupByDoc ? "Unificado por CPF/CNPJ (1 nota por tomador)" : "Detalhado por loja/papel"} &nbsp;|&nbsp;
    <strong>Gerado em:</strong> ${new Date().toLocaleString("pt-BR", { timeZone: "America/Belem" })}
  </div>

  ${
    totals
      ? `<div class="cards">
          <div class="card highlight"><div class="lbl">Valor Bruto das Notas</div><div class="val">${formatMoney(totals.comissaoTotal)}</div></div>
          <div class="card"><div class="lbl">Batedeiras/Lojas (Vendas)</div><div class="val">${formatMoney(totals.comissaoBatedeiras)}</div></div>
          <div class="card"><div class="lbl">Fornecedores (B2B)</div><div class="val">${formatMoney(totals.comissaoFornecedores)}</div></div>
          <div class="card"><div class="lbl">Entregadores (Fretes)</div><div class="val">${formatMoney(totals.comissaoMotoboys + totals.comissaoCaminhoes)}</div></div>
          <div class="card"><div class="lbl">Notas Emitidas</div><div class="val">${totals.notasEmitidasCount} / ${totals.tomadoresUnificados}</div></div>
        </div>`
      : ""
  }

  <table>
    <thead>
      <tr>
        <th>Tomador / Parceiro</th>
        <th>CPF / CNPJ</th>
        <th>Endereço Fiscal & Contato</th>
        <th class="num">Pedidos</th>
        <th class="num">Taxa Vendas</th>
        <th class="num">Taxa Entregas</th>
        <th class="num">Valor Bruto Nota</th>
        <th>Status NFS-e</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || `<tr><td colspan="8" style="text-align:center;color:#71717a;">Nenhum registro no filtro atual.</td></tr>`}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="3">TOTAL DO FILTRO (${visible.length} tomador(es))</td>
        <td class="num">${visibleTotals.pedidos}</td>
        <td class="num">${formatMoney(visibleTotals.taxaVendas)}</td>
        <td class="num">${formatMoney(visibleTotals.taxaTransporte)}</td>
        <td class="num bold">${formatMoney(visibleTotals.comissao)}</td>
        <td>—</td>
      </tr>
    </tfoot>
  </table>

  <div class="foot">
    Critério: competência pela data de conclusão do pedido no fuso America/Belem (UTC-3). Somente pedidos concluídos (cancelados e estornados excluídos).
    O "Valor Bruto Nota" corresponde às taxas de intermediação cobradas pela plataforma sem dedução da tarifa bancária Asaas.
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  const progressPct = useMemo(() => {
    if (!totals || totals.tomadoresUnificados <= 0) return 0;
    const done = totals.notasEmitidasCount + totals.notasIsentasCount;
    return Math.min(100, Math.round((done / totals.tomadoresUnificados) * 100));
  }, [totals]);

  const tipos: Array<{ id: typeof tipo; label: string; icon: React.ReactNode }> = [
    { id: "all", label: "Todos", icon: <Layers className="w-3.5 h-3.5" /> },
    { id: "Batedeira", label: "Batedeiras/Lojas", icon: <Store className="w-3.5 h-3.5" /> },
    { id: "Fornecedor", label: "Fornecedores", icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: "Entregador", label: "Todos Entregadores", icon: <Bike className="w-3.5 h-3.5" /> },
    { id: "Motoboy", label: "Motoboys", icon: <Bike className="w-3.5 h-3.5" /> },
    { id: "Caminhão", label: "Caminhões", icon: <Truck className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-5">
      {/* Cabeçalho e Controles */}
      <div className="bg-white dark:bg-zinc-900 p-4 sm:p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-white flex items-center gap-2">
              <FileText className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              Central Fiscal &amp; Notas do Mês (Contador / NFS-e)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-3xl">
              Dados pessoais unificados por CPF/CNPJ + valor bruto das taxas de comissão cobradas de cada Batedeira/Loja, Fornecedor e Entregador.
              Competência pela data de conclusão do pedido (horário de Belém). Pedidos cancelados e estornados ficam fora.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => downloadCsv(true)}
              disabled={loading || exportingCsv !== null || unifiedPartners.length === 0}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-sm"
              title="Baixa planilha pronta para o contador com 1 linha por CPF/CNPJ, endereço completo e valores brutos"
            >
              <Download className="w-3.5 h-3.5" />
              {exportingCsv === "unified" ? "Gerando..." : "CSV Unificado (Contador)"}
            </button>
            <button
              onClick={() => downloadCsv(false)}
              disabled={loading || exportingCsv !== null || detailedPartners.length === 0}
              className="px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 font-bold text-xs border border-zinc-200 dark:border-zinc-700 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              title="Baixa planilha separada por estabelecimento/papel"
            >
              <Download className="w-3.5 h-3.5" />
              {exportingCsv === "detailed" ? "Gerando..." : "CSV Detalhado"}
            </button>
            <button
              onClick={printFiscalReport}
              disabled={loading || visible.length === 0}
              className="px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              title="Abre versão limpa para impressão ou Salvar como PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir / PDF
            </button>
          </div>
        </div>

        {/* Barra de competência */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900/50 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-black text-purple-900 dark:text-purple-200 uppercase">
              Competência: {monthLabel(month)}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setMonth(previousMonth(month))}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-purple-200 dark:border-purple-800 text-xs font-bold text-purple-700 dark:text-purple-300 flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Mês anterior
            </button>
            <input
              type="month"
              value={month}
              max={currentMonthBelem()}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-purple-200 dark:border-purple-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white text-xs font-bold"
            />
            <button
              onClick={() => setMonth(nextMonth(month) <= currentMonthBelem() ? nextMonth(month) : currentMonthBelem())}
              disabled={month >= currentMonthBelem()}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-purple-200 dark:border-purple-800 text-xs font-bold text-purple-700 dark:text-purple-300 flex items-center gap-1 disabled:opacity-40 cursor-pointer"
            >
              Próximo <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={load}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Atualizar
            </button>
          </div>
        </div>

        {/* Busca + Toggles */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar titular, loja, CPF/CNPJ, CEP, cidade, e-mail ou nº NFS-e..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white text-xs sm:text-sm outline-none focus:border-purple-500"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-bold text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-800/70 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={groupByDoc}
              onChange={(e) => setGroupByDoc(e.target.checked)}
              className="accent-purple-600"
            />
            Unificar por CPF/CNPJ (1 nota/pessoa)
          </label>

          <label className="flex items-center gap-2 text-xs font-bold text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-800/70 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyPositive}
              onChange={(e) => setOnlyPositive(e.target.checked)}
              className="accent-purple-600"
            />
            Ocultar taxa R$ 0,00
          </label>

          <label className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800/50 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyIncomplete}
              onChange={(e) => setOnlyIncomplete(e.target.checked)}
              className="accent-amber-600"
            />
            Só cadastro incompleto
          </label>
        </div>

        {/* Filtros de categoria e status da NFS-e */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {tipos.map((t) => (
              <button
                key={t.id}
                onClick={() => setTipo(t.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition ${
                  tipo === t.id
                    ? "bg-purple-600 text-white border-purple-600"
                    : "bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-purple-400"
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "Todas Notas" },
                { id: "PENDING", label: "Pendentes" },
                { id: "ISSUED", label: "Emitidas" },
                { id: "EXEMPT", label: "Isentas" },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                onClick={() => setInvoiceStatusFilter(st.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                  invoiceStatusFilter === st.id
                    ? "bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white"
                    : "bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Alerta de pendências cadastrais para emissão de NFS-e */}
      {totals && totals.pendenciasCadastroCount > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>{totals.pendenciasCadastroCount} tomador(es)</strong> com comissão no mês estão com{" "}
              <strong>dados fiscais incompletos</strong> (CPF/CNPJ, endereço ou CEP ausentes). Complete antes de emitir na prefeitura.
            </span>
          </div>
          <button
            onClick={() => setOnlyIncomplete((v) => !v)}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
          >
            {onlyIncomplete ? "Mostrar todos" : "Ver pendências"}
          </button>
        </div>
      )}

      {/* Cards de Resumo Fiscal Bruto por Categoria + Progresso de Emissão */}
      {totals && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-purple-50 dark:bg-purple-950/30 p-3.5 rounded-xl border border-purple-300 dark:border-purple-800/70 col-span-2 sm:col-span-1">
            <p className="text-[10px] text-purple-800 dark:text-purple-300 uppercase font-extrabold">
              Valor Bruto das Notas
            </p>
            <p className="text-xl font-black text-purple-900 dark:text-purple-200 mt-0.5">
              {formatMoney(totals.comissaoTotal)}
            </p>
            <p className="text-[10px] text-purple-700/80 dark:text-purple-400 mt-0.5">
              {totals.pedidos} pedido(s) · Base NFS-e/DAS
            </p>
          </div>

          <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
            <p className="text-[10px] text-zinc-500 uppercase font-bold flex items-center gap-1">
              <Store className="w-3 h-3 text-purple-500" /> Batedeiras/Lojas (Bruto)
            </p>
            <p className="text-lg font-bold text-zinc-900 dark:text-white mt-0.5">
              {formatMoney(totals.comissaoBatedeiras)}
            </p>
            <p className="text-[10px] text-zinc-400">Taxa vendas B2C</p>
          </div>

          <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
            <p className="text-[10px] text-zinc-500 uppercase font-bold flex items-center gap-1">
              <Building2 className="w-3 h-3 text-indigo-500" /> Fornecedores (Bruto)
            </p>
            <p className="text-lg font-bold text-zinc-900 dark:text-white mt-0.5">
              {formatMoney(totals.comissaoFornecedores)}
            </p>
            <p className="text-[10px] text-zinc-400">Taxa vendas B2B</p>
          </div>

          <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
            <p className="text-[10px] text-zinc-500 uppercase font-bold flex items-center gap-1">
              <Bike className="w-3 h-3 text-amber-500" /> Entregadores (Bruto)
            </p>
            <p className="text-lg font-bold text-zinc-900 dark:text-white mt-0.5">
              {formatMoney(totals.comissaoMotoboys + totals.comissaoCaminhoes)}
            </p>
            <p className="text-[10px] text-zinc-400">
              Moto {formatMoney(totals.comissaoMotoboys)} · Cam. {formatMoney(totals.comissaoCaminhoes)}
            </p>
          </div>

          <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
            <p className="text-[10px] text-zinc-500 uppercase font-bold flex items-center gap-1">
              <ClipboardCheck className="w-3 h-3 text-emerald-600" /> Emissão NFS-e
            </p>
            <p className="text-lg font-bold text-zinc-900 dark:text-white mt-0.5">
              {totals.notasEmitidasCount} / {totals.tomadoresUnificados}
            </p>
            <div className="w-full h-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden mt-1">
              <div className="h-full bg-emerald-600 rounded-full transition-all" style={{ width: `${progressPct}%` }} />
            </div>
            <p className="text-[9px] text-zinc-500 mt-1">
              Falta emitir: <strong>{formatMoney(totals.valorPendenteEmissao)}</strong>
            </p>
          </div>

          <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/50">
            <p className="text-[10px] text-emerald-700 dark:text-emerald-400 uppercase font-bold">
              Líquido na Conta
            </p>
            <p className="text-lg font-bold text-emerald-800 dark:text-emerald-300 mt-0.5">
              {formatMoney(totals.receitaLiquida)}
            </p>
            <p className="text-[9px] text-red-600 dark:text-red-400 mt-0.5">
              Asaas plat.: −{formatMoney(totals.tarifaAsaasPlataforma)}
              {totals.taxaAtivacaoTotal > 0 ? ` · Ativ.: +${formatMoney(totals.taxaAtivacaoTotal)}` : ""}
            </p>
          </div>
        </div>
      )}

      {/* Tabela Fiscal Completa */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[1160px]">
            <thead className="bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 uppercase text-[10px] font-bold">
              <tr>
                <th className="p-3">Tomador (Titular / Loja)</th>
                <th className="p-3">CPF / CNPJ</th>
                <th className="p-3">Endereço Fiscal &amp; Contato</th>
                <th className="p-3 text-right">Pedidos</th>
                <th className="p-3 text-right">Taxa Vendas</th>
                <th className="p-3 text-right">Taxa Entregas</th>
                <th className="p-3 text-right">Valor Bruto Nota</th>
                <th className="p-3 text-center">Status NFS-e</th>
                <th className="p-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {loading ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-zinc-400">
                    Carregando fechamento fiscal de {monthLabel(month)}...
                  </td>
                </tr>
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-zinc-400">
                    Nenhum parceiro encontrado para {monthLabel(month)} com os filtros atuais.
                  </td>
                </tr>
              ) : (
                visible.map((p) => {
                  const rowKey = groupByDoc ? p.taxKey : `${p.papel}:${p.partnerId}`;
                  return (
                    <tr
                      key={rowKey}
                      className="align-top hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors"
                    >
                      {/* Tomador */}
                      <td className="p-3 max-w-[230px]">
                        <div className="font-bold text-zinc-900 dark:text-white leading-snug">
                          {p.titularNome || p.nome || "—"}
                        </div>
                        {p.nomeFantasia && p.nomeFantasia !== p.titularNome && (
                          <div className="text-[11px] text-purple-700 dark:text-purple-300 font-semibold mt-0.5">
                            Loja: {p.nomeFantasia}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                            {p.tipo}
                          </span>
                          {p.pedidosEstimados > 0 && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                              {p.pedidosEstimados} est.
                            </span>
                          )}
                        </div>
                      </td>

                      {/* CPF / CNPJ */}
                      <td className="p-3 whitespace-nowrap">
                        {p.documentoFormatado || p.documento ? (
                          <div>
                            <div className="font-mono font-bold text-zinc-900 dark:text-white">
                              {p.documentoFormatado || p.documento}
                            </div>
                            <div className="text-[10px] text-zinc-500 mt-0.5">
                              {p.tipoPessoa}
                              {p.regimeJuridico ? ` · ${p.regimeJuridico}` : ""}
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600 dark:text-red-400">
                            <AlertTriangle className="w-3 h-3" /> Sem CPF/CNPJ
                          </span>
                        )}
                      </td>

                      {/* Endereço Fiscal & Contato */}
                      <td className="p-3 max-w-[260px]">
                        <div className="text-[11px] text-zinc-700 dark:text-zinc-300 leading-snug">
                          {p.enderecoCompleto || (
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">Endereço não cadastrado</span>
                          )}
                        </div>
                        <div className="text-[10px] text-zinc-500 mt-1 truncate">
                          {p.email || "sem e-mail"}
                          {p.telefone ? ` · ${p.telefone}` : ""}
                        </div>
                        <div className="mt-1">
                          {p.cadastroFiscalCompleto ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                              <UserCheck className="w-3 h-3" /> Cadastro fiscal OK
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-400"
                              title={p.pendenciasCadastro.join(", ")}
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" /> Falta: {p.pendenciasCadastro.join(", ")}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Pedidos */}
                      <td className="p-3 text-right font-semibold text-zinc-700 dark:text-zinc-300">
                        {p.pedidos}
                      </td>

                      {/* Taxa Vendas */}
                      <td className="p-3 text-right">
                        <div className="font-semibold text-indigo-700 dark:text-indigo-300">
                          {p.taxaVendas > 0 ? formatMoney(p.taxaVendas) : "—"}
                        </div>
                        {p.valorBaseVendas > 0 && (
                          <div className="text-[10px] text-zinc-400">Base {formatMoney(p.valorBaseVendas)}</div>
                        )}
                      </td>

                      {/* Taxa Entregas */}
                      <td className="p-3 text-right">
                        <div className="font-semibold text-amber-700 dark:text-amber-300">
                          {p.taxaTransporte > 0 ? formatMoney(p.taxaTransporte) : "—"}
                        </div>
                        {p.valorBaseFretes > 0 && (
                          <div className="text-[10px] text-zinc-400">Base {formatMoney(p.valorBaseFretes)}</div>
                        )}
                      </td>

                      {/* VALOR BRUTO DA NOTA */}
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="text-sm font-black text-purple-700 dark:text-purple-300">
                          {formatMoney(p.comissao)}
                        </div>
                        {p.taxaAtivacao > 0 && (
                          <div className="text-[10px] text-purple-500">Incl. ativação {formatMoney(p.taxaAtivacao)}</div>
                        )}
                        <div className="text-[10px] text-zinc-400">Asaas parc.: {formatMoney(p.tarifaAsaas)}</div>
                      </td>

                      {/* Status NFS-e */}
                      <td className="p-3 text-center whitespace-nowrap">
                        <button
                          onClick={() => openPartnerModal(p)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                            p.invoiceStatus === "ISSUED"
                              ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700"
                              : p.invoiceStatus === "EXEMPT"
                              ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700"
                              : "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700 hover:bg-amber-100"
                          }`}
                          title="Clique para registrar ou editar a emissão da NFS-e"
                        >
                          {p.invoiceStatus === "ISSUED" ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Emitida{p.invoice?.nfseNumber ? ` #${p.invoice.nfseNumber}` : ""}
                            </>
                          ) : p.invoiceStatus === "EXEMPT" ? (
                            <>
                              <Ban className="w-3.5 h-3.5" />
                              Isenta
                            </>
                          ) : (
                            <>
                              <Clock className="w-3.5 h-3.5" />
                              Pendente
                            </>
                          )}
                        </button>
                      </td>

                      {/* Ações */}
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => copyText(buildClipboardBlock(p, month), `row:${rowKey}`)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            title="Copiar ficha fiscal completa pronta para emitir NFS-e"
                          >
                            {copiedKey === `row:${rowKey}` ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" /> Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" /> Copiar
                              </>
                            )}
                          </button>
                          <button
                            onClick={() => openPartnerModal(p)}
                            className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Ficha / Emitir
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {!loading && visible.length > 0 && (
              <tfoot className="bg-zinc-50 dark:bg-zinc-950 font-bold border-t-2 border-zinc-200 dark:border-zinc-800">
                <tr>
                  <td className="p-3" colSpan={3}>
                    Total do filtro ({visible.length} {groupByDoc ? "tomador(es) unificado(s)" : "registro(s)"})
                  </td>
                  <td className="p-3 text-right">{visibleTotals.pedidos}</td>
                  <td className="p-3 text-right text-indigo-700 dark:text-indigo-300">
                    {formatMoney(visibleTotals.taxaVendas)}
                  </td>
                  <td className="p-3 text-right text-amber-700 dark:text-amber-300">
                    {formatMoney(visibleTotals.taxaTransporte)}
                  </td>
                  <td className="p-3 text-right text-sm font-black text-purple-700 dark:text-purple-300">
                    {formatMoney(visibleTotals.comissao)}
                  </td>
                  <td className="p-3 text-center text-zinc-400">—</td>
                  <td className="p-3 text-right text-zinc-400">—</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
        <strong>Nota contábil:</strong> o <em>Valor Bruto da Nota</em> equivale à soma das comissões brutas de intermediação cobradas do parceiro (Vendas + Entregas + Ativação quando houver), sem abater a tarifa Pix do Asaas — padrão de base da NFS-e e do DAS (Simples Nacional).
      </p>

      {/* Modal Ficha Fiscal Completa + Controle de Emissão NFS-e */}
      {selectedPartner && (
        <div className="fixed inset-0 z-[160] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col border border-zinc-200 dark:border-zinc-800">
            {/* Header Modal */}
            <div className="bg-purple-900 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-purple-200 font-bold">
                  Ficha Fiscal para NFS-e · Competência {monthLabel(month)}
                </p>
                <h3 className="font-bold text-base sm:text-lg leading-tight">
                  {selectedPartner.titularNome || selectedPartner.nome}
                </h3>
              </div>
              <button
                onClick={() => setSelectedPartner(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {/* Botão principal de copiar tudo */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/70 rounded-xl p-3.5">
                <div>
                  <p className="text-[10px] font-extrabold uppercase text-purple-700 dark:text-purple-300">
                    Valor Bruto da Nota (NFS-e)
                  </p>
                  <p className="text-2xl font-black text-purple-900 dark:text-purple-200">
                    {formatMoney(selectedPartner.comissao)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(buildClipboardBlock(selectedPartner, month), "modal:all")}
                  className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  {copiedKey === "modal:all" ? (
                    <>
                      <Check className="w-4 h-4" /> Ficha Copiada!
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" /> Copiar Ficha Completa p/ NFS-e
                    </>
                  )}
                </button>
              </div>

              {/* 1. Dados Pessoais & Endereço do Tomador */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold uppercase text-zinc-700 dark:text-zinc-300">
                    1. Dados Cadastrais do Tomador
                  </h4>
                  {selectedPartner.cadastroFiscalCompleto ? (
                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Pronto para NFS-e
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Pendências: {selectedPartner.pendenciasCadastro.join(", ")}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-zinc-400">CPF / CNPJ ({selectedPartner.tipoPessoa})</p>
                      <p className="font-mono font-bold text-zinc-900 dark:text-white mt-0.5">
                        {selectedPartner.documentoFormatado || selectedPartner.documento || "Não informado"}
                      </p>
                      {selectedPartner.regimeJuridico && (
                        <p className="text-[10px] text-zinc-500">Regime: {selectedPartner.regimeJuridico}</p>
                      )}
                    </div>
                    {selectedPartner.documento && (
                      <button
                        type="button"
                        onClick={() => copyText(selectedPartner.documentoFormatado || selectedPartner.documento, "modal:doc")}
                        className="p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 cursor-pointer"
                        title="Copiar CPF/CNPJ"
                      >
                        {copiedKey === "modal:doc" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>

                  <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase text-zinc-400">Nome / Razão Social</p>
                      <p className="font-bold text-zinc-900 dark:text-white mt-0.5 break-words">
                        {selectedPartner.titularNome || selectedPartner.nome || "—"}
                      </p>
                      {selectedPartner.nomeFantasia && selectedPartner.nomeFantasia !== selectedPartner.titularNome && (
                        <p className="text-[10px] text-purple-600 dark:text-purple-400">
                          Fantasia: {selectedPartner.nomeFantasia}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(selectedPartner.titularNome || selectedPartner.nome, "modal:name")}
                      className="p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 cursor-pointer shrink-0"
                      title="Copiar Nome"
                    >
                      {copiedKey === "modal:name" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 sm:col-span-2 flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase text-zinc-400 flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> Endereço Fiscal Completo
                      </p>
                      <p className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {selectedPartner.enderecoCompleto || "Endereço não cadastrado"}
                      </p>
                      <p className="text-[10px] text-zinc-500">
                        Rua: {selectedPartner.logradouro || "—"} · Nº: {selectedPartner.numero || "—"} · Bairro:{" "}
                        {selectedPartner.bairro || "—"} · CEP: {selectedPartner.cep || "—"} · Cidade/UF:{" "}
                        {selectedPartner.cidade || "—"}
                        {selectedPartner.uf ? `/${selectedPartner.uf}` : ""}
                      </p>
                    </div>
                    {selectedPartner.enderecoCompleto && (
                      <button
                        type="button"
                        onClick={() => copyText(selectedPartner.enderecoCompleto, "modal:addr")}
                        className="p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 cursor-pointer shrink-0"
                        title="Copiar Endereço"
                      >
                        {copiedKey === "modal:addr" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>

                  <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase text-zinc-400 flex items-center gap-1">
                        <Mail className="w-3 h-3" /> E-mail (envio da NFS-e)
                      </p>
                      <p className="font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                        {selectedPartner.email || "—"}
                      </p>
                    </div>
                    {selectedPartner.email && (
                      <button
                        type="button"
                        onClick={() => copyText(selectedPartner.email, "modal:email")}
                        className="p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 cursor-pointer shrink-0"
                        title="Copiar E-mail"
                      >
                        {copiedKey === "modal:email" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>

                  <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-zinc-400 flex items-center gap-1">
                        <Phone className="w-3 h-3" /> Telefone / WhatsApp
                      </p>
                      <p className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {selectedPartner.telefone || "—"}
                      </p>
                    </div>
                    {selectedPartner.telefone && (
                      <button
                        type="button"
                        onClick={() => copyText(selectedPartner.telefone, "modal:phone")}
                        className="p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 cursor-pointer shrink-0"
                        title="Copiar Telefone"
                      >
                        {copiedKey === "modal:phone" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 2. Composição Bruta + Discriminação Sugerida */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-extrabold uppercase text-zinc-700 dark:text-zinc-300">
                  2. Composição das Taxas Brutas &amp; Discriminação da Nota
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
                    <p className="text-[10px] text-zinc-400 uppercase font-bold">Taxa Vendas</p>
                    <p className="font-bold text-indigo-700 dark:text-indigo-300">{formatMoney(selectedPartner.taxaVendas)}</p>
                    <p className="text-[10px] text-zinc-400">Base {formatMoney(selectedPartner.valorBaseVendas)}</p>
                  </div>
                  <div className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
                    <p className="text-[10px] text-zinc-400 uppercase font-bold">Taxa Entregas</p>
                    <p className="font-bold text-amber-700 dark:text-amber-300">{formatMoney(selectedPartner.taxaTransporte)}</p>
                    <p className="text-[10px] text-zinc-400">Base {formatMoney(selectedPartner.valorBaseFretes)}</p>
                  </div>
                  <div className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
                    <p className="text-[10px] text-zinc-400 uppercase font-bold">Ativação / Outras</p>
                    <p className="font-bold text-zinc-800 dark:text-white">{formatMoney(selectedPartner.taxaAtivacao)}</p>
                    <p className="text-[10px] text-zinc-400">{selectedPartner.pedidos} pedido(s)</p>
                  </div>
                  <div className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800">
                    <p className="text-[10px] text-zinc-400 uppercase font-bold">Asaas (Info)</p>
                    <p className="font-bold text-red-600 dark:text-red-400">{formatMoney(selectedPartner.tarifaAsaas)}</p>
                    <p className="text-[10px] text-emerald-600">Líq. parc. {formatMoney(selectedPartner.repasseLiquido)}</p>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-zinc-500">
                      Discriminação sugerida (pronta para colar na NFS-e)
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(selectedPartner.discriminacaoSugerida, "modal:disc")}
                      className="text-[11px] font-bold text-purple-600 dark:text-purple-400 flex items-center gap-1 cursor-pointer hover:underline"
                    >
                      {copiedKey === "modal:disc" ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" /> Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> Copiar texto
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-xs text-zinc-700 dark:text-zinc-200 leading-relaxed">
                    {selectedPartner.discriminacaoSugerida}
                  </p>
                </div>
              </div>

              {/* 3. Controle de Emissão da NFS-e */}
              <form onSubmit={handleSaveInvoice} className="space-y-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                <h4 className="text-xs font-extrabold uppercase text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <ClipboardCheck className="w-4 h-4 text-emerald-600" />
                  3. Controle de Emissão da NFS-e ({monthLabel(month)})
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="flex flex-col gap-1 text-[11px] font-bold text-zinc-600 dark:text-zinc-400">
                    Status da Nota
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as FiscalInvoiceStatus)}
                      className="px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white text-xs font-bold"
                    >
                      <option value="PENDING">Pendente</option>
                      <option value="ISSUED">Emitida (NFS-e gerada)</option>
                      <option value="EXEMPT">Isenta / Dispensada</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-[11px] font-bold text-zinc-600 dark:text-zinc-400">
                    Número da NFS-e
                    <input
                      type="text"
                      value={formNfseNumber}
                      onChange={(e) => setFormNfseNumber(e.target.value)}
                      placeholder="Ex: 20260000142"
                      className="px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white text-xs"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[11px] font-bold text-zinc-600 dark:text-zinc-400">
                    Série / Cód. Verificação
                    <input
                      type="text"
                      value={formNfseSeries}
                      onChange={(e) => setFormNfseSeries(e.target.value)}
                      placeholder="Opcional"
                      className="px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white text-xs"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1 text-[11px] font-bold text-zinc-600 dark:text-zinc-400">
                    Valor Emitido na NFS-e (R$)
                    <input
                      type="text"
                      value={formIssuedAmount}
                      onChange={(e) => setFormIssuedAmount(e.target.value)}
                      placeholder={selectedPartner.comissao.toFixed(2)}
                      className="px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white text-xs font-mono"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[11px] font-bold text-zinc-600 dark:text-zinc-400">
                    Data de Emissão
                    <input
                      type="date"
                      value={formIssuedDate}
                      onChange={(e) => setFormIssuedDate(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white text-xs"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1 text-[11px] font-bold text-zinc-600 dark:text-zinc-400">
                  Observação do Contador / Admin
                  <textarea
                    rows={2}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Ex: Emitida no Portal NFS-e Nacional e enviada por e-mail ao parceiro."
                    className="px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white text-xs"
                  />
                </label>

                {saveFeedback && (
                  <p
                    className={`text-xs font-bold px-3 py-2 rounded-lg ${
                      saveFeedback.startsWith("Erro:")
                        ? "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300"
                        : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                    }`}
                  >
                    {saveFeedback}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedPartner(null)}
                    className="px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-xs cursor-pointer"
                  >
                    Fechar
                  </button>
                  <button
                    type="submit"
                    disabled={savingInvoice}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-sm"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingInvoice ? "Salvando..." : "Salvar Controle da NFS-e"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminFiscalCloseSection;
