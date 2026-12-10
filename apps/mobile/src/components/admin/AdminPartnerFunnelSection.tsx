"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { 
  Users, 
  AlertTriangle, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  CreditCard, 
  Search, 
  RefreshCw, 
  Send, 
  Copy, 
  Check, 
  X, 
  ExternalLink,
  MessageCircle,
  Filter,
  ShieldAlert,
  ArrowRight,
  Pencil,
  Laptop,
  Globe,
  ShieldCheck
} from 'lucide-react';
import { getAuthHeaders } from '@/store/useAppStore';

interface FunnelPartner {
  id: string;
  name: string;
  email?: string;
  phone: string;
  role: string;
  roleLabel: string;
  cidade: string;
  bairro?: string;
  cpfCnpj?: string;
  status: string;
  isOnline: boolean;
  asaasAccountId?: string;
  asaasAccountStatus: string;
  isActivationPaid: boolean;
  activationMethod: 'PAID' | 'FOUNDER_FREE' | 'PENDING';
  funnelCategory: 'PAID_BUT_INCOMPLETE' | 'PENDING_DOCUMENTS' | 'AWAITING_APPROVAL' | 'REJECTED' | 'PENDING_ACTIVATION' | 'APPROVED';
  categoryLabel: string;
  createdAt: string;
  hasCpfCnpj: boolean;
}

interface FunnelSummary {
  total: number;
  paidIncomplete: number;
  pendingDocs: number;
  awaitingApproval: number;
  rejected: number;
  pendingActivation: number;
  approved: number;
}

// Gerador inteligente de mensagens por situação do parceiro
export function generateWhatsAppMessage(partner: FunnelPartner): string {
  const firstName = (partner.name || '').trim().split(' ')[0] || 'Parceiro';
  const roleText = partner.roleLabel || 'parceiro';

  switch (partner.funnelCategory) {
    case 'PAID_BUT_INCOMPLETE':
      const intro = partner.activationMethod === 'PAID'
        ? `Confirmamos com sucesso o pagamento da sua taxa de ativação Pix de R$ 15,00 como ${roleText}! 🎉\n\n`
        : `Seu cadastro como ${roleText} no AçaíFood foi contemplado na Cota Grátis de Fundador! 🎉\n\n`;

      return (
        `Olá, ${firstName}! Tudo bem? Aqui é da equipe AçaíFood.\n\n` +
        intro +
        `Porém, para que seu perfil seja liberado para ficar Online e receber pedidos/corridas, falta apenas abrir sua conta bancária de recebimento no Asaas.\n\n` +
        `👉 Abra seu aplicativo AçaíFood agora e clique no cartão "Minha conta Asaas" no topo da tela para cadastrar seus dados e enviar sua foto e documento.\n\n` +
        `Qualquer dúvida, é só nos responder por aqui que te ajudamos!`
      );

    case 'REJECTED':
      return (
        `Olá, ${firstName}! Tudo bem? Aqui é da equipe AçaíFood.\n\n` +
        `Notamos que o banco Asaas não conseguiu aprovar o documento enviado para o seu cadastro de ${roleText} (a foto pode ter ficado cortada, com reflexo ou ilegível).\n\n` +
        `👉 Por favor, acesse seu aplicativo AçaíFood e reenvie uma foto bem nítida no cartão "Minha conta Asaas" para liberarmos sua conta para operar online.\n\n` +
        `Estamos à disposição para te orientar caso precise de ajuda!`
      );

    case 'PENDING_DOCUMENTS':
      return (
        `Olá, ${firstName}! Tudo bem? Vimos que seu cadastro como ${roleText} no AçaíFood está quase concluído!\n\n` +
        `Sua subconta no Asaas já foi iniciada, mas ainda falta o envio das fotos dos seus documentos (RG/CNH ou selfie) para validação do banco.\n\n` +
        `👉 Abra seu app AçaíFood e toque no cartão "Minha conta Asaas" no topo da tela para enviar as fotos.\n\n` +
        `É bem rápido e garante que seus repasses caiam direto e com segurança na sua conta. Vamos concluir?`
      );

    case 'AWAITING_APPROVAL':
      return (
        `Olá, ${firstName}! Seus documentos para o AçaíFood foram recebidos com sucesso e já estão em análise pela instituição bancária Asaas (prazo de 24h a 48h úteis).\n\n` +
        `Assim que for aprovado, seu status mudará automaticamente para Liberado no aplicativo. Seja bem-vindo à nossa rede!`
      );

    case 'PENDING_ACTIVATION':
      return (
        `Olá, ${firstName}! Notamos que você iniciou seu cadastro como ${roleText} no AçaíFood em ${partner.cidade}.\n\n` +
        `Para garantir sua vaga e ativar sua conta para começar a receber pedidos e fretes, finalize o pagamento da taxa de ativação Pix de R$ 15,00 no seu aplicativo.\n\n` +
        `👉 Abra seu aplicativo AçaíFood e clique em "Pagar Ativação Pix" para copiar a chave Pix ou escanear o QR Code.\n\n` +
        `Precisa de alguma ajuda para concluir? Estamos por aqui!`
      );

    case 'APPROVED':
      return (
        `Olá, ${firstName}! Passando para avisar que seu cadastro e conta Asaas no AçaíFood estão 100% aprovados e liberados! 🎉\n\n` +
        `Você já pode abrir seu aplicativo e ficar Online para começar a receber pedidos e entregas. Boas vendas!`
      );

    default:
      return (
        `Olá, ${firstName}! Aqui é da equipe AçaíFood. Estamos acompanhando a liberação do seu cadastro de ${roleText}. Como podemos te ajudar a concluir?`
      );
  }
}

function normalizeSearchText(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function AdminPartnerFunnelSection() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [partners, setPartners] = useState<FunnelPartner[]>([]);
  const [summary, setSummary] = useState<FunnelSummary>({
    total: 0,
    paidIncomplete: 0,
    pendingDocs: 0,
    awaitingApproval: 0,
    rejected: 0,
    pendingActivation: 0,
    approved: 0
  });

  // Filtros
  const [selectedFilter, setSelectedFilter] = useState<'ALL' | 'PAID_BUT_INCOMPLETE' | 'PENDING_DOCUMENTS' | 'REJECTED' | 'AWAITING_APPROVAL' | 'PENDING_ACTIVATION' | 'APPROVED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [cityFilter, setCityFilter] = useState('ALL');

  // Modal de Mensagem WhatsApp
  const [modalPartner, setModalPartner] = useState<FunnelPartner | null>(null);
  const [customMessage, setCustomMessage] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Destino do WhatsApp: 'app' (App Desktop / whatsapp://) ou 'web' (WhatsApp Web reutilizando mesma aba)
  const [waMode, setWaMode] = useState<'app' | 'web'>('app');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedMode = localStorage.getItem('acaifood_admin_wa_destination');
      if (savedMode === 'app' || savedMode === 'web') {
        setWaMode(savedMode);
      }
    }
  }, []);

  const handleSetWaMode = (mode: 'app' | 'web') => {
    setWaMode(mode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('acaifood_admin_wa_destination', mode);
    }
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/partner-funnel', { headers, cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setPartners(json.partners || []);
        if (json.summary) setSummary(json.summary);
      } else {
        setError(json.error || 'Erro ao carregar dados do funil.');
      }
    } catch (_err) {
      setError('Falha de conexão ao carregar funil de parceiros.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Lista de cidades disponíveis para o dropdown (deduplicada sem diferenciar acento/caixa)
  const availableCities = useMemo(() => {
    const cityMap = new Map<string, string>();
    partners.forEach(p => {
      const cleanCity = String(p.cidade || '').trim();
      const norm = normalizeSearchText(cleanCity);
      if (cleanCity && norm && norm !== normalizeSearchText('Não informada') && !cityMap.has(norm)) {
        cityMap.set(norm, cleanCity);
      }
    });
    return Array.from(cityMap.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [partners]);

  const hasActiveFilters = selectedFilter !== 'ALL' || roleFilter !== 'ALL' || cityFilter !== 'ALL' || searchQuery.trim().length > 0;

  const clearAllFilters = () => {
    setSelectedFilter('ALL');
    setRoleFilter('ALL');
    setCityFilter('ALL');
    setSearchQuery('');
  };

  // Filtragem dos parceiros
  const filteredPartners = useMemo(() => {
    const qNorm = normalizeSearchText(searchQuery);
    const qDigits = searchQuery.replace(/\D/g, '');

    return partners.filter(p => {
      // 1. Filtro por categoria do funil
      if (selectedFilter !== 'ALL' && p.funnelCategory !== selectedFilter) {
        return false;
      }

      // 2. Filtro por papel
      if (roleFilter !== 'ALL' && String(p.role || '').toLowerCase() !== roleFilter.toLowerCase()) {
        return false;
      }

      // 3. Filtro por cidade
      if (cityFilter !== 'ALL' && normalizeSearchText(p.cidade) !== normalizeSearchText(cityFilter)) {
        return false;
      }

      // 4. Busca por texto (nome, cidade, bairro, email, telefone ou CPF/CNPJ)
      if (qNorm || qDigits) {
        const matchName = qNorm ? normalizeSearchText(p.name).includes(qNorm) : false;
        const matchCity = qNorm ? normalizeSearchText(p.cidade).includes(qNorm) : false;
        const matchBairro = qNorm ? normalizeSearchText(p.bairro).includes(qNorm) : false;
        const matchEmail = qNorm ? normalizeSearchText(p.email).includes(qNorm) : false;
        const matchPhone = qDigits.length > 0 && String(p.phone || '').replace(/\D/g, '').includes(qDigits);
        const matchCpf = qDigits.length > 0 && Boolean(p.cpfCnpj && p.cpfCnpj.replace(/\D/g, '').includes(qDigits));
        if (!matchName && !matchCity && !matchBairro && !matchEmail && !matchPhone && !matchCpf) return false;
      }

      return true;
    });
  }, [partners, selectedFilter, roleFilter, cityFilter, searchQuery]);

  const handleOpenWhatsAppModal = (partner: FunnelPartner) => {
    setModalPartner(partner);
    setCustomMessage(generateWhatsAppMessage(partner));
  };

  const handleSendWhatsApp = (phone: string, text: string, forcedMode?: 'app' | 'web') => {
    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone) {
      alert('Este parceiro não possui telefone cadastrado.');
      return;
    }
    const fullPhone = cleanPhone.length <= 11 ? `55${cleanPhone}` : (cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`);
    const encodedText = encodeURIComponent(text);
    const mode = forcedMode || waMode;

    if (mode === 'app') {
      // 1. Tenta acionar diretamente o aplicativo WhatsApp Desktop instalado via elemento <a> real
      try {
        const link = document.createElement('a');
        link.href = `whatsapp://send/?phone=${fullPhone}&text=${encodedText}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } catch (_e) {}

      // 2. Fallback garantido: caso o navegador bloqueie a abertura direta de protocolos personalizados (comum no Chrome/Edge),
      // abre via link oficial https://wa.me na mesma aba fixa 'whatsapp_admin_chat', acionando o WhatsApp sem acumular abas
      setTimeout(() => {
        if (document.hasFocus()) {
          window.open(`https://wa.me/${fullPhone}?text=${encodedText}`, 'whatsapp_admin_chat');
        }
      }, 350);
    } else {
      // Modo WhatsApp Web reutilizando a mesma aba
      const webUrl = `https://web.whatsapp.com/send?phone=${fullPhone}&text=${encodedText}`;
      window.open(webUrl, 'whatsapp_admin_chat');
    }
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. Header com Título e Ação de Atualizar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-purple-600 text-white rounded-2xl shadow-sm">
              <Users size={20} />
            </div>
            <div>
              <h2 className="text-lg font-black text-zinc-900 dark:text-white">
                Funil de Cadastro & Acompanhamento de Parceiros
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Acompanhe quem pagou, quem está com documentos pendentes e envie mensagens prontas via WhatsApp
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={loadData}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-200 transition cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>{loading ? 'Atualizando...' : 'Atualizar Dados'}</span>
        </button>
      </div>

      {/* 2. Cards de Resumo no Topo */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Card 1: Sem Conta Asaas */}
        <div 
          onClick={() => setSelectedFilter(prev => prev === 'PAID_BUT_INCOMPLETE' ? 'ALL' : 'PAID_BUT_INCOMPLETE')}
          className={`p-3.5 rounded-2xl border transition cursor-pointer relative overflow-hidden ${
            selectedFilter === 'PAID_BUT_INCOMPLETE'
              ? 'bg-red-500/15 border-red-500 shadow-sm ring-2 ring-red-500/20'
              : 'bg-white dark:bg-zinc-900 border-red-300 dark:border-red-900/60 hover:border-red-500'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase text-red-600 dark:text-red-400">🚨 Sem Conta Asaas</span>
            <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
          </div>
          <p className="text-2xl font-black text-red-600 dark:text-red-400 mt-1">
            {summary.paidIncomplete}
          </p>
          <p className="text-[10px] text-zinc-500 leading-tight mt-0.5">Falta abrir subconta no app</p>
        </div>

        {/* Card 2: Docs Pendentes */}
        <div 
          onClick={() => setSelectedFilter(prev => prev === 'PENDING_DOCUMENTS' ? 'ALL' : 'PENDING_DOCUMENTS')}
          className={`p-3.5 rounded-2xl border transition cursor-pointer ${
            selectedFilter === 'PENDING_DOCUMENTS'
              ? 'bg-amber-500/15 border-amber-500 shadow-sm ring-2 ring-amber-500/20'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-amber-400'
          }`}
        >
          <span className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-400">📄 Docs Pendentes</span>
          <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {summary.pendingDocs}
          </p>
          <p className="text-[10px] text-zinc-500 leading-tight mt-0.5">Falta RG/CNH ou selfie</p>
        </div>

        {/* Card 3: Documentos Recusados */}
        <div 
          onClick={() => setSelectedFilter(prev => prev === 'REJECTED' ? 'ALL' : 'REJECTED')}
          className={`p-3.5 rounded-2xl border transition cursor-pointer ${
            selectedFilter === 'REJECTED'
              ? 'bg-rose-500/15 border-rose-500 shadow-sm ring-2 ring-rose-500/20'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-rose-400'
          }`}
        >
          <span className="text-[10px] font-black uppercase text-rose-600 dark:text-rose-400">❌ Recusados</span>
          <p className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1">
            {summary.rejected}
          </p>
          <p className="text-[10px] text-zinc-500 leading-tight mt-0.5">Foto ilegível ou inválida</p>
        </div>

        {/* Card 4: Em Análise */}
        <div 
          onClick={() => setSelectedFilter(prev => prev === 'AWAITING_APPROVAL' ? 'ALL' : 'AWAITING_APPROVAL')}
          className={`p-3.5 rounded-2xl border transition cursor-pointer ${
            selectedFilter === 'AWAITING_APPROVAL'
              ? 'bg-blue-500/15 border-blue-500 shadow-sm ring-2 ring-blue-500/20'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-blue-400'
          }`}
        >
          <span className="text-[10px] font-black uppercase text-blue-600 dark:text-blue-400">⏳ Em Análise</span>
          <p className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">
            {summary.awaitingApproval}
          </p>
          <p className="text-[10px] text-zinc-500 leading-tight mt-0.5">Na fila do banco Asaas</p>
        </div>

        {/* Card 5: Falta Ativação */}
        <div 
          onClick={() => setSelectedFilter(prev => prev === 'PENDING_ACTIVATION' ? 'ALL' : 'PENDING_ACTIVATION')}
          className={`p-3.5 rounded-2xl border transition cursor-pointer ${
            selectedFilter === 'PENDING_ACTIVATION'
              ? 'bg-orange-500/15 border-orange-500 shadow-sm ring-2 ring-orange-500/20'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-orange-400'
          }`}
        >
          <span className="text-[10px] font-black uppercase text-orange-600 dark:text-orange-400">💳 Falta Ativação</span>
          <p className="text-2xl font-black text-orange-600 dark:text-orange-400 mt-1">
            {summary.pendingActivation}
          </p>
          <p className="text-[10px] text-zinc-500 leading-tight mt-0.5">Pix de ativação pendente</p>
        </div>

        {/* Card 6: 100% Liberados */}
        <div 
          onClick={() => setSelectedFilter(prev => prev === 'APPROVED' ? 'ALL' : 'APPROVED')}
          className={`p-3.5 rounded-2xl border transition cursor-pointer ${
            selectedFilter === 'APPROVED'
              ? 'bg-emerald-500/15 border-emerald-500 shadow-sm ring-2 ring-emerald-500/20'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-emerald-400'
          }`}
        >
          <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">✅ Liberados</span>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {summary.approved}
          </p>
          <p className="text-[10px] text-zinc-500 leading-tight mt-0.5">Conta aprovada para online</p>
        </div>
      </div>

      {/* 3. Barra de Filtros e Busca */}
      <div className="bg-white dark:bg-zinc-900 p-4 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-3">
        {/* Chips de Categoria */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs font-bold">
          <button
            onClick={() => setSelectedFilter('ALL')}
            className={`px-3 py-1.5 rounded-full transition shrink-0 cursor-pointer ${
              selectedFilter === 'ALL'
                ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200'
            }`}
          >
            Todos ({summary.total})
          </button>

          <button
            onClick={() => setSelectedFilter('PAID_BUT_INCOMPLETE')}
            className={`px-3 py-1.5 rounded-full transition shrink-0 cursor-pointer flex items-center gap-1.5 ${
              selectedFilter === 'PAID_BUT_INCOMPLETE'
                ? 'bg-red-600 text-white'
                : 'bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20'
            }`}
          >
            <AlertTriangle size={12} />
            <span>🚨 Sem Conta Asaas ({summary.paidIncomplete})</span>
          </button>

          <button
            onClick={() => setSelectedFilter('PENDING_DOCUMENTS')}
            className={`px-3 py-1.5 rounded-full transition shrink-0 cursor-pointer ${
              selectedFilter === 'PENDING_DOCUMENTS'
                ? 'bg-amber-600 text-white'
                : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/20'
            }`}
          >
            Docs Pendentes ({summary.pendingDocs})
          </button>

          <button
            onClick={() => setSelectedFilter('REJECTED')}
            className={`px-3 py-1.5 rounded-full transition shrink-0 cursor-pointer ${
              selectedFilter === 'REJECTED'
                ? 'bg-rose-600 text-white'
                : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
            }`}
          >
            Recusados ({summary.rejected})
          </button>

          <button
            onClick={() => setSelectedFilter('AWAITING_APPROVAL')}
            className={`px-3 py-1.5 rounded-full transition shrink-0 cursor-pointer ${
              selectedFilter === 'AWAITING_APPROVAL'
                ? 'bg-blue-600 text-white'
                : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20'
            }`}
          >
            Em Análise ({summary.awaitingApproval})
          </button>

          <button
            onClick={() => setSelectedFilter('PENDING_ACTIVATION')}
            className={`px-3 py-1.5 rounded-full transition shrink-0 cursor-pointer ${
              selectedFilter === 'PENDING_ACTIVATION'
                ? 'bg-orange-600 text-white'
                : 'bg-orange-500/10 text-orange-600 dark:text-orange-400 hover:bg-orange-500/20'
            }`}
          >
            Falta Ativação ({summary.pendingActivation})
          </button>

          <button
            onClick={() => setSelectedFilter('APPROVED')}
            className={`px-3 py-1.5 rounded-full transition shrink-0 cursor-pointer ${
              selectedFilter === 'APPROVED'
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
            }`}
          >
            Liberados ({summary.approved})
          </button>
        </div>

        {/* Inputs de Busca e Seleção */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 border-t border-zinc-100 dark:border-zinc-800">
          {/* Busca por texto */}
          <div className="relative">
            <Search size={14} className="absolute left-3 top-2.5 text-zinc-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nome, telefone, CPF ou bairro..."
              className="w-full pl-9 pr-8 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 outline-none focus:ring-2 focus:ring-purple-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
                title="Limpar busca"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Filtro por Papel */}
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
          >
            <option value="ALL" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">👥 Todos os Papéis</option>
            <option value="loja" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">🏪 Batedeira / Loja</option>
            <option value="motorista" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">🛵 Motoboy / Entregador</option>
            <option value="caminhao" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">🚛 Caminhão de Frete</option>
            <option value="fornecedor" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">🏭 Fornecedor de Frutos</option>
          </select>

          {/* Filtro por Cidade */}
          <select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
          >
            <option value="ALL" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">📍 Todas as Cidades</option>
            {availableCities.map(c => (
              <option key={c} value={c} className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">{c}</option>
            ))}
          </select>
        </div>

        {/* Resumo do filtro ativo */}
        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span>
            Exibindo <strong className="text-zinc-900 dark:text-white">{filteredPartners.length}</strong> de <strong className="text-zinc-900 dark:text-white">{partners.length}</strong> parceiros
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-purple-600 dark:text-purple-400 hover:underline font-bold cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>

        {/* Seletor de Destino do WhatsApp */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2.5 border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
            <MessageCircle size={14} className="text-emerald-500" />
            <span className="font-extrabold text-[11px] text-zinc-700 dark:text-zinc-200">
              Ao clicar no botão WhatsApp:
            </span>
            <span className="text-[10px] hidden sm:inline text-zinc-400">
              (troca de contato e envia a mensagem sem acumular abas)
            </span>
          </div>

          <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800/90 p-1 rounded-2xl w-fit">
            <button
              type="button"
              onClick={() => handleSetWaMode('app')}
              className={`px-3 py-1.5 rounded-xl font-extrabold text-[11px] transition flex items-center gap-1.5 cursor-pointer ${
                waMode === 'app'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
              title="Troca de usuário instantaneamente no aplicativo WhatsApp Desktop instalado no seu computador"
            >
              <Laptop size={13} />
              <span>App Instalado (Desktop)</span>
              <span className="text-[9px] bg-black/20 dark:bg-white/20 px-1.5 py-0.2 rounded-full font-bold">
                Recomendado
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSetWaMode('web')}
              className={`px-3 py-1.5 rounded-xl font-extrabold text-[11px] transition flex items-center gap-1.5 cursor-pointer ${
                waMode === 'web'
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
              title="Abre no WhatsApp Web reutilizando a mesma aba do navegador para não poluir sua tela"
            >
              <Globe size={13} />
              <span>WhatsApp Web (Mesma aba)</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4. Tabela de Parceiros */}
      {error ? (
        <div className="bg-red-50 dark:bg-red-950/40 p-4 rounded-2xl border border-red-200 dark:border-red-800 text-xs text-red-600 font-bold">
          {error}
        </div>
      ) : filteredPartners.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 p-8 rounded-3xl border border-zinc-200 dark:border-zinc-800 text-center space-y-2">
          <p className="text-base font-bold text-zinc-700 dark:text-zinc-300">Nenhum parceiro encontrado neste filtro.</p>
          <p className="text-xs text-zinc-400">Tente limpar a busca ou selecionar outro status acima.</p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="mt-2 px-4 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition cursor-pointer"
            >
              Limpar todos os filtros
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 font-bold uppercase text-[10px]">
                  <th className="py-3 px-4">Parceiro</th>
                  <th className="py-3 px-4">Papel & Região</th>
                  <th className="py-3 px-4">Taxa de Ativação</th>
                  <th className="py-3 px-4">Subconta Asaas</th>
                  <th className="py-3 px-4">Status Geral</th>
                  <th className="py-3 px-4 text-right">Mensagem WhatsApp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filteredPartners.map((p) => {
                  const isPaidAndStuck = p.activationMethod === 'PAID' && p.asaasAccountStatus === 'NO_ACCOUNT';

                  return (
                    <tr 
                      key={p.id}
                      className={`hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition ${
                        isPaidAndStuck ? 'bg-red-50/30 dark:bg-red-950/10' : ''
                      }`}
                    >
                      {/* Parceiro */}
                      <td className="py-3 px-4">
                        <div>
                          <p className="font-extrabold text-zinc-900 dark:text-white flex items-center gap-1.5">
                            {p.name}
                            {isPaidAndStuck && (
                              <span className="bg-red-500 text-white text-[9px] font-black px-1.5 py-0.2 rounded-full uppercase" title="Pagou a taxa de R$ 15 no Asaas, mas ainda não abriu a subconta">
                                Pagou & Sem Conta
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 mt-0.5">
                            {p.phone || 'Sem telefone'}
                          </p>
                        </div>
                      </td>

                      {/* Papel & Região */}
                      <td className="py-3 px-4">
                        <span className="inline-block bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-bold px-2 py-0.5 rounded-md text-[10px]">
                          {p.roleLabel}
                        </span>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                          📍 {p.cidade}{p.bairro ? ` • ${p.bairro}` : ''}
                        </p>
                      </td>

                      {/* Taxa de Ativação */}
                      <td className="py-3 px-4">
                        {p.activationMethod === 'PAID' ? (
                          <span className="inline-flex items-center gap-1 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 font-bold px-2 py-0.5 rounded-full text-[10px] border border-purple-200 dark:border-purple-800">
                            <CheckCircle2 size={11} className="text-purple-600 dark:text-purple-400" />
                            Taxa Paga (R$ 15)
                          </span>
                        ) : p.activationMethod === 'FOUNDER_FREE' ? (
                          <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold px-2 py-0.5 rounded-full text-[10px] border border-emerald-200 dark:border-emerald-800">
                            <ShieldCheck size={11} className="text-emerald-600 dark:text-emerald-400" />
                            Cota Grátis (Fundador)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 font-bold px-2 py-0.5 rounded-full text-[10px] border border-orange-200 dark:border-orange-800">
                            <CreditCard size={11} className="text-orange-600 dark:text-orange-400" />
                            Falta Pagamento (Pix)
                          </span>
                        )}
                      </td>

                      {/* Subconta Asaas */}
                      <td className="py-3 px-4">
                        {p.asaasAccountStatus === 'APPROVED' ? (
                          <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold px-2 py-0.5 rounded-full text-[10px]">
                            <CheckCircle2 size={11} /> Aprovada
                          </span>
                        ) : p.asaasAccountStatus === 'AWAITING_APPROVAL' ? (
                          <span className="inline-flex items-center gap-1 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-bold px-2 py-0.5 rounded-full text-[10px]">
                            <Clock size={11} /> Em Análise
                          </span>
                        ) : p.asaasAccountStatus === 'REJECTED' ? (
                          <span className="inline-flex items-center gap-1 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold px-2 py-0.5 rounded-full text-[10px]">
                            <XCircle size={11} /> Recusada
                          </span>
                        ) : p.asaasAccountStatus === 'NO_ACCOUNT' ? (
                          <span className="inline-flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 text-zinc-500 font-bold px-2 py-0.5 rounded-full text-[10px]">
                            Não Criada
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-bold px-2 py-0.5 rounded-full text-[10px]">
                            <AlertTriangle size={11} /> Docs Pendentes
                          </span>
                        )}
                      </td>

                      {/* Status Geral */}
                      <td className="py-3 px-4">
                        {p.asaasAccountStatus === 'APPROVED' ? (
                          <span className="font-bold text-emerald-600 dark:text-emerald-400 text-[11px] flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Liberado (Online OK)
                          </span>
                        ) : (
                          <span className="font-bold text-amber-600 dark:text-amber-400 text-[11px] flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            Offline (Incompleto)
                          </span>
                        )}
                      </td>

                      {/* Ações / WhatsApp */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {p.phone ? (
                            <>
                              {/* Botão de Disparo Direto em 1 Clique */}
                              <button
                                onClick={() => handleSendWhatsApp(p.phone, generateWhatsAppMessage(p))}
                                className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-extrabold text-[11px] transition flex items-center gap-1 cursor-pointer shadow-xs"
                                title={
                                  waMode === 'app'
                                    ? "Disparar direto no WhatsApp Desktop já instalado no seu PC (troca de conversa instantaneamente)"
                                    : "Abrir no WhatsApp Web (reutilizando a mesma aba do navegador)"
                                }
                              >
                                <MessageCircle size={13} />
                                <span>WhatsApp</span>
                              </button>

                              {/* Editar / Personalizar texto antes de enviar */}
                              <button
                                onClick={() => handleOpenWhatsAppModal(p)}
                                className="p-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition cursor-pointer"
                                title="Editar mensagem antes de enviar"
                              >
                                <Pencil size={13} />
                              </button>

                              {/* Copiar mensagem pronta */}
                              <button
                                onClick={() => handleCopyText(p.id, generateWhatsAppMessage(p))}
                                className="p-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition cursor-pointer"
                                title="Copiar mensagem pronta"
                              >
                                {copiedId === p.id ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                              </button>
                            </>
                          ) : (
                            <span className="text-[10px] text-zinc-400 italic">Sem WhatsApp</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. Modal de Pré-visualização e Edição da Mensagem WhatsApp */}
      {modalPartner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4 relative">
            <button
              onClick={() => setModalPartner(null)}
              className="absolute top-4 right-4 p-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-3">
              <div className="p-3 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 rounded-2xl">
                <MessageCircle size={24} />
              </div>
              <div>
                <h3 className="font-black text-base text-zinc-900 dark:text-white">
                  Mensagem para {modalPartner.name}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {modalPartner.roleLabel} • WhatsApp: {modalPartner.phone}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                Texto preparado para esta situação (você pode editar antes de enviar):
              </label>
              <textarea
                rows={7}
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                className="w-full p-3 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 resize-none font-sans leading-relaxed"
              />
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => handleCopyText('modal', customMessage)}
                className="px-4 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedId === 'modal' ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                <span>{copiedId === 'modal' ? 'Copiado!' : 'Copiar Texto'}</span>
              </button>

              <div className="flex items-center gap-2">
                {/* Opção secundária para alternar destino se quiser */}
                {waMode === 'app' ? (
                  <button
                    type="button"
                    onClick={() => {
                      handleSendWhatsApp(modalPartner.phone, customMessage, 'web');
                      setModalPartner(null);
                    }}
                    className="px-3 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer"
                    title="Enviar pelo WhatsApp Web reutilizando a mesma aba"
                  >
                    <Globe size={13} />
                    <span>Via Web</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      handleSendWhatsApp(modalPartner.phone, customMessage, 'app');
                      setModalPartner(null);
                    }}
                    className="px-3 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 font-bold text-xs transition flex items-center justify-center gap-1 cursor-pointer"
                    title="Enviar pelo WhatsApp Desktop instalado no PC"
                  >
                    <Laptop size={13} />
                    <span>Via App Desktop</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    handleSendWhatsApp(modalPartner.phone, customMessage);
                    setModalPartner(null);
                  }}
                  className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-extrabold text-xs transition shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {waMode === 'app' ? <Laptop size={14} /> : <Globe size={14} />}
                  <span>{waMode === 'app' ? 'Abrir no App Desktop' : 'Abrir no WhatsApp Web'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminPartnerFunnelSection;
