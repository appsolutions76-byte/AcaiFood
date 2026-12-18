import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { formatCpfCnpj, onlyDocDigits, isValidCpfCnpj } from '@/lib/document';
import { getFounderQuotaStatus } from '@/lib/founderQuota';
import { loadMonthFiscalInvoices, type FiscalInvoiceRecord, type FiscalInvoiceStatus } from '@/lib/fiscalInvoicesStore';

export const dynamic = 'force-dynamic';

/**
 * R43 + R86 — Central Fiscal Mensal para emissão de NFS-e (contador).
 *
 * Reúne em um único lugar, por competência (data de conclusão do pedido em UTC-3 Belém):
 *  - Dados pessoais/cadastrais completos dos tomadores (Titular/Razão Social, Nome Fantasia,
 *    CPF/CNPJ, PF/PJ, Regime, Logradouro, Número, Bairro, CEP, Cidade, UF, E-mail, Telefone);
 *  - Valor BRUTO das taxas de comissão cobradas de cada Batedeira, Fornecedor e Entregador
 *    (vendas + transporte + taxa de ativação paga no mês, quando aplicável);
 *  - Unificação real por CPF/CNPJ (tanto na tela quanto no CSV do contador);
 *  - Controle de emissão de NFS-e (PENDING / ISSUED / EXEMPT + número da nota);
 *  - Diagnóstico de pendências cadastrais para emissão na prefeitura.
 *
 * Só considera pedidos concluídos (RECEIVED / COMPLETED). Cancelados e estornados ficam fora.
 */

export type PartnerFiscalRow = {
  taxKey: string;
  partnerId: string;
  partnerIds: string[];
  papel: 'VENDEDOR' | 'ENTREGADOR' | 'ATIVACAO' | 'MISTO';
  tipo: string;
  tiposList: string[];
  // Identificação fiscal
  titularNome: string;        // Nome completo / Razão Social real do titular do CPF/CNPJ
  nomeFantasia: string;       // Nome da loja/vitrine (quando vendedor)
  nome: string;               // Rótulo principal de exibição
  documento: string;          // Somente dígitos ou valor bruto salvo
  documentoFormatado: string; // CPF/CNPJ formatado
  tipoPessoa: 'PF' | 'PJ' | 'INDEFINIDO';
  regimeJuridico: string;     // MEI, LIMITED, INDIVIDUAL, ASSOCIATION, etc.
  email: string;
  telefone: string;
  // Endereço fiscal completo
  logradouro: string;
  numero: string;
  bairro: string;
  cep: string;
  cidade: string;
  uf: string;
  enderecoCompleto: string;
  cadastroFiscalCompleto: boolean;
  pendenciasCadastro: string[];
  // Métricas e valores brutos (base da NFS-e)
  pedidos: number;
  valorBaseVendas: number;
  valorBaseFretes: number;
  valorBase: number;          // vendas + fretes
  taxaVendas: number;         // comissão bruta sobre vendas (batedeira / fornecedor)
  taxaTransporte: number;     // comissão bruta sobre fretes (motoboy / caminhão / caçamba)
  taxaAtivacao: number;       // taxa de ativação paga fora da cota gratuita no mês
  comissao: number;           // VALOR BRUTO DA NOTA (taxaVendas + taxaTransporte + taxaAtivacao)
  tarifaAsaas: number;        // parte da tarifa Pix Asaas paga pelo parceiro (informativo)
  freteSubsidiado: number;    // frete subsidiado pela loja (informativo)
  repasseLiquido: number;     // valor líquido repassado ao parceiro (informativo)
  pedidosEstimados: number;   // pedidos legados sem pricing_snapshot
  discriminacaoSugerida: string;
  // Controle de emissão de NFS-e
  invoiceStatus: FiscalInvoiceStatus;
  invoice: FiscalInvoiceRecord | null;
};

const DONE_STATUSES = ['RECEIVED', 'COMPLETED'];
const num = (v: any) => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v);
const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

function monthRange(month: string) {
  const [y, m] = month.split('-').map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  // 00:00 em Belém (UTC-3) = 03:00 UTC
  return {
    start: `${y}-${String(m).padStart(2, '0')}-01T03:00:00.000Z`,
    end: `${ny}-${String(nm).padStart(2, '0')}-01T03:00:00.000Z`,
  };
}

function monthPtBr(month: string) {
  const [y, mm] = month.split('-').map(Number);
  const names = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
  return `${names[(mm || 1) - 1]}/${y}`;
}

function roleLabel(role: string, vehicle?: string | null) {
  const r = String(role || '').toUpperCase();
  if (r === 'PARTNER' || r === 'LOJA' || r === 'BATEDEIRA') return 'Batedeira';
  if (r === 'SUPPLIER' || r === 'FORNECEDOR') return 'Fornecedor';
  if (r === 'COURIER' || r === 'MOTORISTA' || r === 'MOTOBOY' || r === 'DRIVER' || r === 'CAMINHAO') {
    const v = String(vehicle || '').toUpperCase();
    if (v === 'TRUCK') return 'Caminhão';
    if (v === 'DUMP_TRUCK') return 'Caçamba';
    return 'Motoboy';
  }
  return 'Outro';
}

function formatCep(raw?: string | null): string {
  const d = String(raw || '').replace(/\D/g, '').slice(0, 8);
  if (d.length !== 8) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

function formatPhone(raw?: string | null): string {
  const d = String(raw || '').replace(/\D/g, '');
  const clean = d.startsWith('55') && d.length >= 12 ? d.slice(2) : d;
  if (clean.length === 11) return `(${clean.slice(0, 2)}) ${clean.slice(2, 7)}-${clean.slice(7)}`;
  if (clean.length === 10) return `(${clean.slice(0, 2)}) ${clean.slice(2, 6)}-${clean.slice(6)}`;
  return String(raw || '').trim();
}

function inferUf(cidade?: string | null, cep?: string | null): string {
  const cepDigits = String(cep || '').replace(/\D/g, '');
  if (cepDigits.length === 8) {
    const prefix2 = Number(cepDigits.slice(0, 2));
    if (prefix2 >= 66 && prefix2 <= 68) {
      const prefix3 = Number(cepDigits.slice(0, 3));
      if (prefix3 === 689) return 'AP';
      return 'PA';
    }
    if (prefix2 === 69) return 'AM';
    if (prefix2 === 65) return 'MA';
    if (prefix2 >= 1 && prefix2 <= 19) return 'SP';
    if (prefix2 >= 20 && prefix2 <= 28) return 'RJ';
    if (prefix2 >= 30 && prefix2 <= 39) return 'MG';
    if (prefix2 >= 40 && prefix2 <= 48) return 'BA';
    if (prefix2 >= 50 && prefix2 <= 56) return 'PE';
    if (prefix2 >= 60 && prefix2 <= 63) return 'CE';
    if (prefix2 === 64) return 'PI';
    if (prefix2 >= 70 && prefix2 <= 73) return 'DF';
    if (prefix2 >= 74 && prefix2 <= 76) return 'GO';
    if (prefix2 === 77) return 'TO';
    if (prefix2 === 78) return 'MT';
    if (prefix2 === 79) return 'MS';
    if (prefix2 >= 80 && prefix2 <= 87) return 'PR';
    if (prefix2 >= 88 && prefix2 <= 89) return 'SC';
    if (prefix2 >= 90 && prefix2 <= 99) return 'RS';
  }
  const c = String(cidade || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/(belem|ananindeua|marituba|benevides|castanhal|abaetetuba|barcarena|santarem|maraba|parauapebas|altamira|braganca|capanema|tucurui|paragominas|cameta|igape|soure|salvaterra|icoaraci|outeiro|mosqueiro)/.test(c)) {
    return 'PA';
  }
  if (/(macapa|santana)/.test(c)) return 'AP';
  if (/(manaus)/.test(c)) return 'AM';
  if (/(sao luis|imperatriz)/.test(c)) return 'MA';
  return '';
}

function parseAddressParts(rawAddr?: string | null, rawNum?: string | null): { logradouro: string; numero: string } {
  const streetFull = String(rawAddr || '').trim();
  let numero = String(rawNum || '').trim();
  let logradouro = streetFull;

  if (!numero && streetFull) {
    const m = streetFull.match(/(?:,\s*|\s+n[º°o.]?\s*|\s+)(\d+[A-Za-z]?)\b/);
    if (m) {
      numero = m[1];
      logradouro = streetFull.replace(m[0], '').replace(/,\s*$/, '').trim() || streetFull;
    }
  } else if (numero && streetFull) {
    const escaped = numero.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    logradouro = streetFull.replace(new RegExp(`(?:,\\s*|\\s+n[º°o.]?\\s*)${escaped}\\b`, 'i'), '').trim() || streetFull;
  }

  return { logradouro, numero };
}

function buildEnderecoCompleto(parts: { logradouro: string; numero: string; bairro: string; cidade: string; uf: string; cep: string }): string {
  const segs: string[] = [];
  if (parts.logradouro) {
    segs.push(parts.numero ? `${parts.logradouro}, nº ${parts.numero}` : parts.logradouro);
  }
  if (parts.bairro) segs.push(parts.bairro);
  if (parts.cidade) segs.push(parts.uf ? `${parts.cidade}/${parts.uf}` : parts.cidade);
  if (parts.cep) segs.push(`CEP ${parts.cep}`);
  return segs.join(' — ');
}

function buildPendencias(row: {
  documento: string;
  titularNome: string;
  logradouro: string;
  bairro: string;
  cep: string;
  cidade: string;
}): string[] {
  const pend: string[] = [];
  const digits = onlyDocDigits(row.documento);
  if (!digits) {
    pend.push('CPF/CNPJ ausente');
  } else if (!isValidCpfCnpj(digits)) {
    pend.push('CPF/CNPJ inválido');
  }
  if (!row.titularNome.trim()) pend.push('Nome/Razão Social ausente');
  if (!row.logradouro.trim()) pend.push('Logradouro ausente');
  if (!row.bairro.trim()) pend.push('Bairro ausente');
  if (String(row.cep || '').replace(/\D/g, '').length !== 8) pend.push('CEP ausente');
  if (!row.cidade.trim()) pend.push('Cidade ausente');
  return pend;
}

function buildDiscriminacao(row: {
  month: string;
  pedidos: number;
  taxaVendas: number;
  taxaTransporte: number;
  taxaAtivacao: number;
  comissao: number;
  nomeFantasia?: string;
}): string {
  const comp = monthPtBr(row.month);
  const fmt = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
  const partes: string[] = [];
  if (row.taxaVendas > 0) partes.push(`Intermediação de vendas (${fmt(row.taxaVendas)})`);
  if (row.taxaTransporte > 0) partes.push(`Intermediação de entregas/frete (${fmt(row.taxaTransporte)})`);
  if (row.taxaAtivacao > 0) partes.push(`Taxa de ativação de conta parceira (${fmt(row.taxaAtivacao)})`);
  const detalhe = partes.length > 0 ? partes.join(' + ') : `Serviços de intermediação tecnológica (${fmt(row.comissao)})`;
  const lojaInfo = row.nomeFantasia ? ` — Estabelecimento: ${row.nomeFantasia}` : '';
  const pedInfo = row.pedidos > 0 ? ` — ${row.pedidos} pedido(s) concluído(s)` : '';
  return `Serviços de intermediação tecnológica via plataforma AçaíFood — Competência ${comp}${pedInfo}${lojaInfo}. Composição bruta: ${detalhe}. Total bruto dos serviços: ${fmt(row.comissao)}.`;
}

function mergePartnersByDoc(rows: PartnerFiscalRow[], month: string, invoiceMap: Record<string, FiscalInvoiceRecord>): PartnerFiscalRow[] {
  const byKey = new Map<string, PartnerFiscalRow>();

  for (const r of rows) {
    const digits = onlyDocDigits(r.documento);
    const key = digits || `partner:${r.partnerId}`;
    const cur = byKey.get(key);
    if (!cur) {
      const inv = invoiceMap[key] || null;
      byKey.set(key, {
        ...r,
        taxKey: key,
        partnerIds: [...r.partnerIds],
        tiposList: [...r.tiposList],
        invoice: inv,
        invoiceStatus: inv?.status || 'PENDING',
      });
      continue;
    }

    const mergedPartnerIds = Array.from(new Set([...cur.partnerIds, ...r.partnerIds]));
    const mergedTipos = Array.from(new Set([...cur.tiposList, ...r.tiposList].filter(Boolean)));
    const mergedFantasia = Array.from(
      new Set([cur.nomeFantasia, r.nomeFantasia].filter(Boolean))
    ).join(' / ');

    // Mantém o cadastro mais completo entre as contas do mesmo CPF/CNPJ
    const bestTitular = cur.titularNome || r.titularNome;
    const bestLogradouro = cur.logradouro || r.logradouro;
    const bestNumero = cur.numero || r.numero;
    const bestBairro = cur.bairro || r.bairro;
    const bestCep = cur.cep || r.cep;
    const bestCidade = cur.cidade || r.cidade;
    const bestUf = cur.uf || r.uf;
    const bestEmail = cur.email || r.email;
    const bestTelefone = cur.telefone || r.telefone;
    const bestRegime = cur.regimeJuridico || r.regimeJuridico;

    const taxaVendas = r2(cur.taxaVendas + r.taxaVendas);
    const taxaTransporte = r2(cur.taxaTransporte + r.taxaTransporte);
    const taxaAtivacao = r2(cur.taxaAtivacao + r.taxaAtivacao);
    const comissao = r2(taxaVendas + taxaTransporte + taxaAtivacao);
    const valorBaseVendas = r2(cur.valorBaseVendas + r.valorBaseVendas);
    const valorBaseFretes = r2(cur.valorBaseFretes + r.valorBaseFretes);
    const valorBase = r2(valorBaseVendas + valorBaseFretes);
    const pedidos = cur.pedidos + r.pedidos;

    const papel: PartnerFiscalRow['papel'] = cur.papel === r.papel ? cur.papel : 'MISTO';
    const enderecoCompleto = buildEnderecoCompleto({
      logradouro: bestLogradouro,
      numero: bestNumero,
      bairro: bestBairro,
      cidade: bestCidade,
      uf: bestUf,
      cep: bestCep,
    });
    const pendenciasCadastro = buildPendencias({
      documento: cur.documento || r.documento,
      titularNome: bestTitular,
      logradouro: bestLogradouro,
      bairro: bestBairro,
      cep: bestCep,
      cidade: bestCidade,
    });

    const inv = invoiceMap[key] || cur.invoice || r.invoice || null;

    byKey.set(key, {
      ...cur,
      taxKey: key,
      partnerIds: mergedPartnerIds,
      papel,
      tiposList: mergedTipos,
      tipo: mergedTipos.join(' + '),
      titularNome: bestTitular,
      nomeFantasia: mergedFantasia,
      nome: bestTitular || mergedFantasia || cur.nome,
      regimeJuridico: bestRegime,
      email: bestEmail,
      telefone: bestTelefone,
      logradouro: bestLogradouro,
      numero: bestNumero,
      bairro: bestBairro,
      cep: bestCep,
      cidade: bestCidade,
      uf: bestUf,
      enderecoCompleto,
      pendenciasCadastro,
      cadastroFiscalCompleto: pendenciasCadastro.length === 0,
      pedidos,
      valorBaseVendas,
      valorBaseFretes,
      valorBase,
      taxaVendas,
      taxaTransporte,
      taxaAtivacao,
      comissao,
      tarifaAsaas: r2(cur.tarifaAsaas + r.tarifaAsaas),
      freteSubsidiado: r2(cur.freteSubsidiado + r.freteSubsidiado),
      repasseLiquido: r2(cur.repasseLiquido + r.repasseLiquido),
      pedidosEstimados: cur.pedidosEstimados + r.pedidosEstimados,
      discriminacaoSugerida: buildDiscriminacao({
        month,
        pedidos,
        taxaVendas,
        taxaTransporte,
        taxaAtivacao,
        comissao,
        nomeFantasia: mergedFantasia,
      }),
      invoice: inv,
      invoiceStatus: inv?.status || 'PENDING',
    });
  }

  return Array.from(byKey.values()).sort((a, b) => b.comissao - a.comissao || a.titularNome.localeCompare(b.titularNome));
}

export async function GET(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format') || 'json';
    const groupByDocParam = searchParams.get('groupByDoc') === 'true' || searchParams.get('groupByDoc') === '1';
    const tipoFilter = searchParams.get('tipo') || 'all';
    const onlyPositive = searchParams.get('onlyPositive') === 'true' || searchParams.get('onlyPositive') === '1';
    const invoiceStatusFilter = (searchParams.get('invoiceStatus') || 'all').toUpperCase();
    const month = searchParams.get('month') || new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 7);

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json({ error: 'Mês no formato AAAA-MM' }, { status: 400 });
    }
    const { start, end } = monthRange(month);
    const supabase = getSupabaseAdmin();

    // 1. Pedidos concluídos na competência (paginado)
    const fields = 'id, order_type, status, created_at, received_at, products_subtotal, delivery_fee_amount, platform_fee_amount, seller_payout_amount, driver_payout_amount, asaas_fee_amount, pricing_snapshot, applied_platform_fee_percent, applied_delivery_platform_fee_percent, seller_storefront_id, buyer_id, driver_id';
    const orders: any[] = [];
    const pageSize = 1000;
    for (let from = 0; from < 50000; from += pageSize) {
      const { data, error } = await supabase
        .from('orders')
        .select(fields)
        .in('status', DONE_STATUSES)
        .or(`and(received_at.gte.${start},received_at.lt.${end}),and(received_at.is.null,created_at.gte.${start},created_at.lt.${end})`)
        .order('created_at', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      orders.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }

    // 2. Dono de cada vitrine (vendedor)
    const sfIds = Array.from(new Set(orders.map(o => o.seller_storefront_id).filter(Boolean)));
    const sfMap: Record<string, { partner_id: string; store_name: string }> = {};
    for (let i = 0; i < sfIds.length; i += 200) {
      const { data } = await supabase.from('storefronts').select('id, partner_id, store_name').in('id', sfIds.slice(i, i + 200));
      (data || []).forEach((sf: any) => { sfMap[sf.id] = { partner_id: sf.partner_id, store_name: sf.store_name }; });
    }

    // 3. Agregação por parceiro/papel
    const acc: Record<string, {
      partnerId: string;
      papel: 'VENDEDOR' | 'ENTREGADOR' | 'ATIVACAO';
      storeNames: Set<string>;
      pedidos: number;
      valorBaseVendas: number;
      valorBaseFretes: number;
      taxaVendas: number;
      taxaTransporte: number;
      taxaAtivacao: number;
      tarifaAsaas: number;
      freteSubsidiado: number;
      repasseLiquido: number;
      pedidosEstimados: number;
    }> = {};

    const ensure = (partnerId: string, papel: 'VENDEDOR' | 'ENTREGADOR' | 'ATIVACAO') => {
      const key = `${papel}:${partnerId}`;
      if (!acc[key]) {
        acc[key] = {
          partnerId,
          papel,
          storeNames: new Set<string>(),
          pedidos: 0,
          valorBaseVendas: 0,
          valorBaseFretes: 0,
          taxaVendas: 0,
          taxaTransporte: 0,
          taxaAtivacao: 0,
          tarifaAsaas: 0,
          freteSubsidiado: 0,
          repasseLiquido: 0,
          pedidosEstimados: 0,
        };
      }
      return acc[key];
    };

    let totalComissaoVendas = 0;
    let totalComissaoFrete = 0;
    let totalTaxaAtivacao = 0;
    let totalAsaas = 0;
    let totalAsaasPlataforma = 0;
    let totalProdutos = 0;
    let totalFretes = 0;
    let pedidosEstimados = 0;

    for (const o of orders) {
      const type = String(o.order_type || 'B2C').toUpperCase();
      const ps = o.pricing_snapshot && typeof o.pricing_snapshot === 'object' ? o.pricing_snapshot : null;
      const hasSnap = !!ps && num(ps.netSellerPayout) !== null && num(ps.netDriverPayout) !== null;

      const produtos = num(o.products_subtotal) ?? 0;
      let frete: number, comVenda: number, comFrete: number, asaasSeller: number, asaasDriver: number, asaasPlat: number, freteLoja: number;
      if (hasSnap) {
        frete = num(ps.deliveryTotal) ?? num(o.delivery_fee_amount) ?? 0;
        comVenda = num(ps.platformSalesFee) ?? 0;
        comFrete = num(ps.platformDeliveryFee) ?? 0;
        asaasSeller = num(ps.asaasFeeSeller) ?? 0;
        asaasDriver = num(ps.asaasFeeDriver) ?? 0;
        asaasPlat = num(ps.asaasFeePlatform) ?? 0;
        freteLoja = num(ps.storeDeliveryFee) ?? 0;
      } else {
        frete = num(o.delivery_fee_amount) ?? 0;
        comVenda = type === 'COLETA' ? 0 : r2(produtos * (num(o.applied_platform_fee_percent) ?? 0) / 100);
        comFrete = r2(frete * (num(o.applied_delivery_platform_fee_percent) ?? 0) / 100);
        asaasSeller = 0; asaasDriver = 0; asaasPlat = 0; freteLoja = 0;
        pedidosEstimados++;
      }
      const asaasTotal = num(o.asaas_fee_amount) ?? (hasSnap ? (num(ps.asaasPixFeeFixed) ?? 0) : 0);

      totalProdutos += type === 'COLETA' ? 0 : produtos;
      totalFretes += frete;
      totalComissaoVendas += comVenda;
      totalComissaoFrete += comFrete;
      totalAsaas += asaasTotal;
      totalAsaasPlataforma += asaasPlat;

      // Vendedor (batedeira B2C ou fornecedor B2B)
      const sellerId = o.seller_storefront_id ? sfMap[o.seller_storefront_id]?.partner_id : null;
      if (sellerId && type !== 'COLETA') {
        const row = ensure(sellerId, 'VENDEDOR');
        row.pedidos++;
        row.valorBaseVendas += produtos;
        row.taxaVendas += comVenda;
        row.tarifaAsaas += asaasSeller;
        row.freteSubsidiado += freteLoja;
        row.repasseLiquido += num(o.seller_payout_amount) ?? (hasSnap ? (num(ps.netSellerPayout) ?? 0) : r2(produtos - comVenda));
        if (!hasSnap) row.pedidosEstimados++;
        const stName = o.seller_storefront_id ? sfMap[o.seller_storefront_id]?.store_name : '';
        if (stName) row.storeNames.add(stName);
      }

      // Entregador (motoboy / caminhão / caçamba)
      if (o.driver_id) {
        const row = ensure(o.driver_id, 'ENTREGADOR');
        row.pedidos++;
        row.valorBaseFretes += frete;
        row.taxaTransporte += comFrete;
        row.tarifaAsaas += asaasDriver;
        row.repasseLiquido += num(o.driver_payout_amount) ?? (hasSnap ? (num(ps.netDriverPayout) ?? 0) : r2(frete - comFrete));
        if (!hasSnap) row.pedidosEstimados++;
      }
    }

    // 4. Outras taxas de parceiros: Taxa de Ativação de conta paga no mês (fora da cota gratuita)
    try {
      const { data: paidActivations } = await supabase
        .from('users')
        .select('id, role, cidade, activation_paid_at, founder_slot_granted_at')
        .gte('activation_paid_at', start)
        .lt('activation_paid_at', end)
        .is('founder_slot_granted_at', null);

      for (const uAct of paidActivations || []) {
        const quota = await getFounderQuotaStatus({ role: uAct.role, city: uAct.cidade });
        const roleUpper = String(uAct.role || '').toUpperCase();
        const isCourier = ['COURIER', 'MOTORISTA', 'MOTOBOY', 'DRIVER', 'CAMINHAO'].includes(roleUpper);
        const feeVal = r2(Number(isCourier ? quota.couriers.activationFee : quota.stores.activationFee) || 0);
        if (feeVal > 0) {
          // Se o parceiro já tiver linha no mês, soma nela; senão cria linha ATIVACAO
          const existingKey = Object.keys(acc).find(k => acc[k].partnerId === uAct.id);
          const row = existingKey ? acc[existingKey] : ensure(uAct.id, 'ATIVACAO');
          row.taxaAtivacao += feeVal;
          totalTaxaAtivacao += feeVal;
        }
      }
    } catch (actErr: any) {
      console.warn('[fiscal-close] Aviso ao ler ativações pagas do mês:', actErr?.message);
    }

    // 5. Dados cadastrais completos dos parceiros (users + storefronts)
    const partnerIds = Array.from(new Set(Object.values(acc).map(r => r.partnerId)));
    const userMap: Record<string, any> = {};
    for (let i = 0; i < partnerIds.length; i += 200) {
      const { data } = await supabase
        .from('users')
        .select('id, name, role, vehicle_type, cpf_cnpj, company_type, email, phone, telefone, endereco, address, address_number, bairro, province, postal_code, cidade')
        .in('id', partnerIds.slice(i, i + 200));
      (data || []).forEach((u: any) => { userMap[u.id] = u; });
    }

    // 6. Controle de emissão de NFS-e salvo no mês
    const { map: invoiceMap, storage: invoiceStorage } = await loadMonthFiscalInvoices(supabase, month);

    // 7. Monta lista detalhada (por parceiro/papel)
    let comissaoBatedeiras = 0;
    let comissaoFornecedores = 0;
    let comissaoMotoboys = 0;
    let comissaoCaminhoes = 0;

    const detailedPartners: PartnerFiscalRow[] = Object.values(acc).map((item) => {
      const u = userMap[item.partnerId] || {};
      const tipo = roleLabel(u.role, u.vehicle_type) || (item.papel === 'VENDEDOR' ? 'Batedeira' : 'Motoboy');
      const titularNome = String(u.name || '').trim();
      const nomeFantasia = Array.from(item.storeNames).join(' / ');
      const docDigits = onlyDocDigits(u.cpf_cnpj);
      const documento = String(u.cpf_cnpj || '').trim();
      const documentoFormatado = docDigits ? formatCpfCnpj(docDigits) : '';
      const tipoPessoa: 'PF' | 'PJ' | 'INDEFINIDO' =
        docDigits.length === 11 ? 'PF' : docDigits.length === 14 ? 'PJ' : 'INDEFINIDO';
      const regimeJuridico = String(u.company_type || '').trim();
      const email = String(u.email || '').trim();
      const telefone = formatPhone(u.telefone || u.phone || '');
      const { logradouro, numero } = parseAddressParts(u.endereco || u.address || '', u.address_number || '');
      const bairro = String(u.bairro || u.province || '').trim();
      const cep = formatCep(u.postal_code || '');
      const cidade = String(u.cidade || '').trim();
      const uf = inferUf(cidade, cep);
      const enderecoCompleto = buildEnderecoCompleto({ logradouro, numero, bairro, cidade, uf, cep });

      const taxaVendas = r2(item.taxaVendas);
      const taxaTransporte = r2(item.taxaTransporte);
      const taxaAtivacao = r2(item.taxaAtivacao);
      const comissao = r2(taxaVendas + taxaTransporte + taxaAtivacao);
      const valorBaseVendas = r2(item.valorBaseVendas);
      const valorBaseFretes = r2(item.valorBaseFretes);
      const valorBase = r2(valorBaseVendas + valorBaseFretes);

      if (tipo === 'Batedeira') comissaoBatedeiras += taxaVendas;
      else if (tipo === 'Fornecedor') comissaoFornecedores += taxaVendas;
      else if (tipo === 'Motoboy') comissaoMotoboys += taxaTransporte;
      else if (tipo === 'Caminhão' || tipo === 'Caçamba') comissaoCaminhoes += taxaTransporte;

      const pendenciasCadastro = buildPendencias({
        documento,
        titularNome,
        logradouro,
        bairro,
        cep,
        cidade,
      });

      const taxKey = docDigits || `partner:${item.partnerId}`;
      const inv = invoiceMap[taxKey] || null;

      return {
        taxKey,
        partnerId: item.partnerId,
        partnerIds: [item.partnerId],
        papel: item.papel,
        tipo,
        tiposList: [tipo],
        titularNome,
        nomeFantasia,
        nome: titularNome || nomeFantasia || 'Sem nome',
        documento,
        documentoFormatado,
        tipoPessoa,
        regimeJuridico,
        email,
        telefone,
        logradouro,
        numero,
        bairro,
        cep,
        cidade,
        uf,
        enderecoCompleto,
        cadastroFiscalCompleto: pendenciasCadastro.length === 0,
        pendenciasCadastro,
        pedidos: item.pedidos,
        valorBaseVendas,
        valorBaseFretes,
        valorBase,
        taxaVendas,
        taxaTransporte,
        taxaAtivacao,
        comissao,
        tarifaAsaas: r2(item.tarifaAsaas),
        freteSubsidiado: r2(item.freteSubsidiado),
        repasseLiquido: r2(item.repasseLiquido),
        pedidosEstimados: item.pedidosEstimados,
        discriminacaoSugerida: buildDiscriminacao({
          month,
          pedidos: item.pedidos,
          taxaVendas,
          taxaTransporte,
          taxaAtivacao,
          comissao,
          nomeFantasia,
        }),
        invoiceStatus: inv?.status || 'PENDING',
        invoice: inv,
      };
    }).sort((a, b) => b.comissao - a.comissao || a.tipo.localeCompare(b.tipo));

    // Lista unificada por CPF/CNPJ (base para métricas de emissão e para exportação unificada)
    const unifiedPartners = mergePartnersByDoc(detailedPartners, month, invoiceMap);

    // Estatísticas de emissão e cadastro sobre os tomadores unificados com comissão > 0
    const billableUnified = unifiedPartners.filter(p => p.comissao > 0);
    const notasEmitidasCount = billableUnified.filter(p => p.invoiceStatus === 'ISSUED').length;
    const notasIsentasCount = billableUnified.filter(p => p.invoiceStatus === 'EXEMPT').length;
    const notasPendentesCount = billableUnified.filter(p => p.invoiceStatus === 'PENDING').length;
    const valorJaEmitido = r2(billableUnified.filter(p => p.invoiceStatus === 'ISSUED').reduce((a, p) => a + (p.invoice?.issuedAmount ?? p.comissao), 0));
    const valorPendenteEmissao = r2(billableUnified.filter(p => p.invoiceStatus === 'PENDING').reduce((a, p) => a + p.comissao, 0));
    const pendenciasCadastroCount = billableUnified.filter(p => !p.cadastroFiscalCompleto).length;

    const comissaoTotal = r2(totalComissaoVendas + totalComissaoFrete + totalTaxaAtivacao);

    const totals = {
      pedidos: orders.length,
      pedidosEstimados,
      produtos: r2(totalProdutos),
      fretes: r2(totalFretes),
      comissaoVendas: r2(totalComissaoVendas),
      comissaoFrete: r2(totalComissaoFrete),
      taxaAtivacaoTotal: r2(totalTaxaAtivacao),
      comissaoBatedeiras: r2(comissaoBatedeiras),
      comissaoFornecedores: r2(comissaoFornecedores),
      comissaoMotoboys: r2(comissaoMotoboys),
      comissaoCaminhoes: r2(comissaoCaminhoes),
      comissaoTotal,
      tarifaAsaasTotal: r2(totalAsaas),
      tarifaAsaasPlataforma: r2(totalAsaasPlataforma),
      receitaLiquida: r2(comissaoTotal - totalAsaasPlataforma),
      tomadoresUnificados: billableUnified.length,
      notasEmitidasCount,
      notasIsentasCount,
      notasPendentesCount,
      valorJaEmitido,
      valorPendenteEmissao,
      pendenciasCadastroCount,
    };

    // Exportação CSV (unificada por CPF/CNPJ ou detalhada, respeitando filtros)
    if (format === 'csv') {
      let rowsForExport = groupByDocParam ? unifiedPartners : detailedPartners;

      if (tipoFilter !== 'all') {
        rowsForExport = rowsForExport.filter(p => {
          if (tipoFilter === 'Caminhão') {
            return p.tiposList.some(t => t === 'Caminhão' || t === 'Caçamba');
          }
          if (tipoFilter === 'Entregador') {
            return p.tiposList.some(t => t === 'Motoboy' || t === 'Caminhão' || t === 'Caçamba');
          }
          return p.tiposList.includes(tipoFilter);
        });
      }
      if (onlyPositive) {
        rowsForExport = rowsForExport.filter(p => p.comissao > 0);
      }
      if (invoiceStatusFilter !== 'ALL' && ['PENDING', 'ISSUED', 'EXEMPT'].includes(invoiceStatusFilter)) {
        rowsForExport = rowsForExport.filter(p => p.invoiceStatus === invoiceStatusFilter);
      }

      const money = (v: number) => v.toFixed(2).replace('.', ',');
      const esc = (s: any) => {
        const raw = String(s ?? '');
        const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
        return `"${safe.replace(/"/g, '""')}"`;
      };
      const statusLabel = (st: FiscalInvoiceStatus) => (st === 'ISSUED' ? 'EMITIDA' : st === 'EXEMPT' ? 'ISENTA' : 'PENDENTE');

      const lines: string[] = [];
      lines.push(`FECHAMENTO MENSAL AÇAÍFOOD — CENTRAL FISCAL PARA EMISSÃO DE NFS-e;${month}`);
      lines.push(`Prestador: Eletromecânica Baia Ltda (CNPJ 42.035.623/0001-40) | Modo: ${groupByDocParam ? 'UNIFICADO POR CPF/CNPJ (1 NOTA POR TOMADOR)' : 'DETALHADO POR PARCEIRO/PAPEL'}`);
      lines.push('Competência: data de conclusão do pedido (horário de Belém UTC-3). Somente pedidos concluídos (cancelados e estornados excluídos). Valores de nota são BRUTOS (sem abater tarifa Asaas).');
      lines.push('');
      lines.push([
        'STATUS_NFSE',
        'NUMERO_NFSE',
        'DATA_EMISSAO_NFSE',
        'TIPO_PESSOA',
        'REGIME_JURIDICO',
        'CPF_CNPJ',
        'NOME_TITULAR_RAZAO_SOCIAL',
        'NOME_FANTASIA_LOJA',
        'CATEGORIA',
        'LOGRADOURO',
        'NUMERO',
        'BAIRRO',
        'CEP',
        'CIDADE',
        'UF',
        'ENDERECO_COMPLETO',
        'EMAIL',
        'TELEFONE',
        'CADASTRO_FISCAL',
        'PENDENCIAS_CADASTRO',
        'PEDIDOS_CONCLUIDOS',
        'BASE_VENDAS_R$',
        'BASE_FRETES_R$',
        'COMISSAO_BRUTA_VENDAS_R$',
        'COMISSAO_BRUTA_ENTREGAS_R$',
        'TAXA_ATIVACAO_R$',
        'VALOR_BRUTO_NOTA_NFSE_R$',
        'TARIFA_ASAAS_PARCEIRO_R$',
        'FRETE_SUBSIDIADO_LOJA_R$',
        'REPASSE_LIQUIDO_PARCEIRO_R$',
        'DISCRIMINACAO_SUGERIDA_NFSE',
        'OBSERVACOES_CONTADOR'
      ].join(';'));

      for (const p of rowsForExport) {
        const issuedDateStr = p.invoice?.issuedAt
          ? new Date(p.invoice.issuedAt).toLocaleDateString('pt-BR', { timeZone: 'America/Belem' })
          : '';
        lines.push([
          esc(statusLabel(p.invoiceStatus)),
          esc(p.invoice?.nfseNumber || ''),
          esc(issuedDateStr),
          esc(p.tipoPessoa),
          esc(p.regimeJuridico || (p.tipoPessoa === 'PF' ? 'PESSOA_FISICA' : '')),
          esc(p.documentoFormatado || p.documento),
          esc(p.titularNome || p.nome),
          esc(p.nomeFantasia),
          esc(p.tipo),
          esc(p.logradouro),
          esc(p.numero),
          esc(p.bairro),
          esc(p.cep),
          esc(p.cidade),
          esc(p.uf),
          esc(p.enderecoCompleto),
          esc(p.email),
          esc(p.telefone),
          esc(p.cadastroFiscalCompleto ? 'COMPLETO' : 'INCOMPLETO'),
          esc(p.pendenciasCadastro.join(', ')),
          String(p.pedidos),
          money(p.valorBaseVendas),
          money(p.valorBaseFretes),
          money(p.taxaVendas),
          money(p.taxaTransporte),
          money(p.taxaAtivacao),
          money(p.comissao),
          money(p.tarifaAsaas),
          money(p.freteSubsidiado),
          money(p.repasseLiquido),
          esc(p.discriminacaoSugerida),
          esc(p.invoice?.notes || '')
        ].join(';'));
      }

      lines.push('');
      lines.push(`RESUMO MENSAL — COMPETÊNCIA ${month}`);
      lines.push(`TOTAL PEDIDOS CONCLUIDOS;${totals.pedidos}`);
      lines.push(`COMISSAO BRUTA BATEDEIRAS (R$);${money(totals.comissaoBatedeiras)}`);
      lines.push(`COMISSAO BRUTA FORNECEDORES (R$);${money(totals.comissaoFornecedores)}`);
      lines.push(`COMISSAO BRUTA MOTOBOYS (R$);${money(totals.comissaoMotoboys)}`);
      lines.push(`COMISSAO BRUTA CAMINHOES/CACAMBAS (R$);${money(totals.comissaoCaminhoes)}`);
      lines.push(`OUTRAS TAXAS - ATIVACAO DE CONTA (R$);${money(totals.taxaAtivacaoTotal)}`);
      lines.push(`VALOR BRUTO TOTAL DAS NOTAS / BASE DAS (R$);${money(totals.comissaoTotal)}`);
      lines.push(`TARIFA ASAAS TOTAL (R$);${money(totals.tarifaAsaasTotal)}`);
      lines.push(`TARIFA ASAAS PAGA PELA PLATAFORMA (R$);${money(totals.tarifaAsaasPlataforma)}`);
      lines.push(`RECEITA LIQUIDA NA CONTA (R$);${money(totals.receitaLiquida)}`);

      const suffix = groupByDocParam ? 'unificado_contador' : 'detalhado';
      return new Response('\uFEFF' + lines.join('\r\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="notas_fiscais_acaifood_${month}_${suffix}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    return NextResponse.json({
      success: true,
      month,
      invoiceStorage,
      partners: detailedPartners,
      unifiedPartners,
      totals,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao gerar o fechamento mensal' }, { status: 500 });
  }
}
