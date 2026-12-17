"use client";

import React, { useState } from "react";
import { X, BookOpen, Settings, Users, DollarSign, ShieldCheck, MapPin, Truck, RefreshCw, ArrowDownToLine, Headphones, Megaphone, CheckCircle2, MessageSquare } from "lucide-react";

interface AdminManualModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Section = 'visao_geral' | 'taxas' | 'funil_cadastro' | 'usuarios' | 'saques' | 'pagamentos' | 'operacao_radar' | 'seguranca' | 'ocorrencias' | 'suporte_anuncios' | 'notas_vinculos' | 'afiliados_socios';

const sections: { key: Section; label: string; icon: React.ReactNode }[] = [
  { key: 'visao_geral',      label: '1. Visão Geral',             icon: <BookOpen size={13} /> },
  { key: 'taxas',            label: '2. Taxas & Cidades',         icon: <Settings size={13} /> },
  { key: 'funil_cadastro',   label: '3. Funil & WhatsApp',        icon: <MessageSquare size={13} /> },
  { key: 'usuarios',         label: '4. Usuários & Repasses',     icon: <Users size={13} /> },
  { key: 'saques',           label: '5. Gestão de Saques',        icon: <ArrowDownToLine size={13} /> },
  { key: 'pagamentos',       label: '6. Pix, Split & Comprovantes', icon: <DollarSign size={13} /> },
  { key: 'operacao_radar',   label: '7. Radar, Mapa & OSRM',      icon: <Truck size={13} /> },
  { key: 'seguranca',        label: '8. Segurança, Reset & PIN',  icon: <ShieldCheck size={13} /> },
  { key: 'ocorrencias',      label: '9. Relatório de Ocorrências', icon: <BookOpen size={13} /> },
  { key: 'suporte_anuncios', label: '10. Suporte & Anúncios',     icon: <Headphones size={13} /> },
  { key: 'notas_vinculos',   label: '11. Notas do mês & Contas vinculadas', icon: <DollarSign size={13} /> },
  { key: 'afiliados_socios', label: '12. Afiliados & Sócios',     icon: <Users size={13} /> },
];

export function AdminManualModal({ isOpen, onClose }: AdminManualModalProps) {
  const [activeSection, setActiveSection] = useState<Section>('visao_geral');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/75 z-[250] flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col border border-zinc-200 dark:border-zinc-800 overflow-hidden">

        {/* Header */}
        <div className="bg-purple-900 text-white p-4 sm:p-5 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-3">
            <div className="bg-purple-800 p-2 rounded-xl">
              <BookOpen className="w-5 h-5 text-purple-200" />
            </div>
            <div>
              <h2 className="font-extrabold text-base sm:text-lg">📖 Manual de Operação do Administrador</h2>
              <p className="text-xs text-purple-300">Controle mestre financeiro, logístico e territorial do AçaíFood</p>
            </div>
          </div>
          <button onClick={onClose} className="text-purple-200 hover:text-white p-1 rounded-lg hover:bg-purple-800 transition">
            <X size={22} />
          </button>
        </div>

        {/* Tab Nav */}
        <div className="bg-purple-950/30 border-b border-zinc-200 dark:border-zinc-800 px-3 flex gap-1.5 overflow-x-auto shrink-0 py-2">
          {sections.map((s) => (
            <button
              key={s.key}
              onClick={() => setActiveSection(s.key)}
              className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition whitespace-nowrap ${
                activeSection === s.key
                  ? 'bg-purple-600 text-white shadow'
                  : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              {s.icon} {s.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed space-y-4">

          {activeSection === 'visao_geral' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">🥑 Visão Geral do Painel Administrativo</h3>
              <p>
                Como <strong>Administrador Master</strong>, você possui controle irrestrito sobre o faturamento global, comissões (split), tarifas de frete municipais, esteira de aprovação de saques, auditoria de pedidos e liquidações aos parceiros.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-purple-50 dark:bg-purple-950/40 p-3 rounded-xl border border-purple-200 dark:border-purple-800">
                  <span className="font-bold text-purple-900 dark:text-purple-300 text-xs block mb-1">🛒 Mercado Varejo (B2C)</span>
                  <p className="text-xs text-purple-700 dark:text-purple-300">Açaí fresco das batedeiras entregue por motoboys diretamente ao cliente com PIN.</p>
                </div>
                <div className="bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800">
                  <span className="font-bold text-emerald-900 dark:text-emerald-300 text-xs block mb-1">🏭 Mercado Atacado (B2B)</span>
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">Lotes de frutos e paneiros dos fornecedores entregues às batedeiras via caminhões.</p>
                </div>
                <div className="bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-200 dark:border-amber-800">
                  <span className="font-bold text-amber-900 dark:text-amber-300 text-xs block mb-1">🚛 Logística Reversa ESG</span>
                  <p className="text-xs text-amber-700 dark:text-amber-300">Coleta e descarte de caroços em caçambas destinadas a Ecopontos credenciados.</p>
                </div>
              </div>
              <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-1.5">
                <p className="font-bold text-zinc-800 dark:text-white mb-2">🖥️ Abas do painel (cada uma com subabas):</p>
                <p>📊 <strong>Visão Geral</strong>: <strong>Resumo</strong> (controle operacional STOP em 2 níveis, contas logadas 7d, Push ativo, botão <em>Atualizar celulares</em> sem deslogar, alerta de pedidos parados, pedidos e receita com <em>taxas de vendas</em> e <em>taxas de transporte</em> separadas, bruta e líquida, faturamento dos parceiros) · <strong>🧭 Estrutura AçaíFood</strong> (mapa visual da arquitetura) · <strong>🗺️ Mapa ao vivo</strong> (batedeiras, fornecedores, motoboys e caminhões com filtro por praça, protegido por LGPD).</p>
                <p>🛒 <strong>Pedidos</strong>: Histórico de pedidos (número 4 dígitos por batedeira, rotas, comprovantes, <strong>Raio-X Asaas somente leitura</strong>, estornos e baixa de contingência) · Ocorrências.</p>
                <p>👥 <strong>Parceiros</strong>: <strong>🚦 Funil de Cadastro & WhatsApp</strong> · Usuários (com geração de senha provisória) · Parceiros Afiliados · Sócios Investidores · Ativações (cotas fundador por cidade e categoria) · Subcontas Asaas, pendências de documentos e contas vinculadas.</p>
                <p>💰 <strong>Financeiro</strong>: Saques · Notas do mês (valor da nota por parceiro) · Repasses dos pedidos · Conta da plataforma (saldo Asaas).</p>
                <p>🎧 <strong>Suporte</strong> e 📢 <strong>Anúncios</strong>: Atendimento em tempo real e publicidade.</p>
                <p>⚙️ <strong>Configurações</strong>: Pagamentos (modelo de cobrança, tarifa nos estornos, validação de saques) · Cidades e taxas · Simulador · Auditoria (log, SLA e requisições ao Asaas).</p>
              </div>
            </div>
          )}

          {activeSection === 'taxas' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">⚙️ Gestão de Taxas e Expansão Territorial</h3>
              <p>Configure a política de monetização da plataforma em escala nacional:</p>

              <div className="space-y-2 text-xs bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800">
                <p className="font-bold text-zinc-900 dark:text-white mb-2">💰 Comissões Retidas pela Plataforma (%):</p>
                <p>• <strong>Comissão B2C (%)</strong>: % retida do subtotal dos produtos vendidos pela batedeira ao consumidor.</p>
                <p>• <strong>Comissão B2B (%)</strong>: % retida do subtotal dos produtos vendidos pelo fornecedor à batedeira.</p>
                <p>• <strong>Comissão de Logística (%)</strong>: % retida sobre o frete de motoboys e caminhoneiros.</p>
              </div>

              <div className="space-y-2 text-xs bg-blue-50 dark:bg-blue-950/40 p-4 rounded-xl border border-blue-200 dark:border-blue-800">
                <p className="font-bold text-blue-900 dark:text-blue-300 mb-2">🚗 Modalidades de Frete (KM vs. Valor Fixo):</p>
                <p>• <strong>KM</strong>: O frete é calculado dinamicamente com base na distância de rota pelas ruas (distância × taxa por km).</p>
                <p>• <strong>FIXED</strong>: Aplica uma taxa fixa pré-definida para todas as entregas na cidade, independente da distância.</p>
                <p className="mt-2 text-blue-700 dark:text-blue-300 italic">Cada cidade cadastrada em <em>⚙️ Configurações → Cidades e taxas</em> pode ter suas próprias taxas locais!</p>
              </div>

              <div className="text-xs bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                <p className="font-bold text-zinc-900 dark:text-white mb-2">🛡️ Vagas Fundador & Taxas Pix de Ativação (👥 Parceiros → Ativações):</p>
                <p>• <strong>Cotas Separadas por Categoria:</strong> As vagas gratuitas subsidiadas e as taxas de ativação Pix são 100% independentes entre <strong>Batedeiras & Lojas</strong> (estabelecimentos) e <strong>Motoboys & Entregadores</strong> (pilotos).</p>
                <p>• <strong>⚙️ Ajuste Independente por Cidade:</strong> Na tabela <em>Ocupação de Vagas por Cidade / Praça</em>, clique em <strong>⚙️ Ajustar</strong> em qualquer linha (ex: Belém, Afuá, Portel) para abrir o modal de personalização da praça. Você pode definir vagas gratuitas e valores de taxa Pix exclusivos para aquele município. Cidades com regras próprias exibem o selo <strong>✨ Personalizada</strong> e podem ter o padrão restaurado com 1 clique.</p>
                <p>• <strong>Filtragem de Vagas:</strong> O seletor no topo da aba permite filtrar os cartões de ocupação por cidade ou visualizar o panorama consolidado de todas as praças.</p>
                <p>• <strong>🔒 Blindagem Anti-Cadastro Fantasma & Proteção de Custo Asaas (R66/R66b):</strong> A subconta Asaas (custo de R$ 12,90 por abertura) só é aberta gratuitamente se houver vaga gratuita reservada na categoria/cidade do parceiro (gravada na aprovação Asaas). Esgotadas as vagas gratuitas, o formulário de cadastro (<code>/cadastro</code>) gera a cobrança Pix Asaas e <strong>somente cria a conta e libera a subconta após a confirmação do Pix</strong>.</p>
                <p>• <strong>Chave Geral:</strong> A opção <em>Status Geral da Cobrança de Ativação</em> permite pausar globalmente a cobrança Pix quando desejar que novos cadastros entrem 100% gratuitos.</p>
              </div>

              <div className="text-xs bg-purple-50 dark:bg-purple-950/40 p-4 rounded-xl border border-purple-200 dark:border-purple-800 space-y-1.5">
                <p className="font-bold text-purple-900 dark:text-purple-300 mb-1">🤝 Indicações de Motoristas & Avaliações por Cidade (R39):</p>
                <p>• Em <em>⚙️ Configurações → Cidades e taxas → ⚙️ Taxas da Cidade</em>, cada município possui duas chaves independentes (desligadas por padrão): <strong>Ativar indicação de motoristas nesta cidade</strong> e <strong>Ativar avaliações nesta cidade</strong>.</p>
                <p>• Configure por fluxo (B2C, B2B e Coleta): <strong>comissão reduzida no frete para motorista indicado (%)</strong> (aplicada somente quando o vendedor opera em <em>&apos;Só indicados&apos;</em>), <strong>janela exclusiva dos indicados</strong> (padrão 180s) e <strong>tempo para alerta de pedido parado</strong> em <em>&apos;Só indicados&apos;</em> (padrão 300s).</p>
                <p>• Na mesma subaba <em>Cidades e taxas</em>, modere avaliações denunciadas (Ocultar ou Manter Visível, com registro em <code>admin_audit_log</code>) e ajuste os parâmetros globais de avaliação.</p>
              </div>
            </div>
          )}

          {activeSection === 'funil_cadastro' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">🚦 Funil de Cadastro & Acompanhamento de Parceiros via WhatsApp</h3>
              <p>
                Em <strong>👥 Parceiros → Funil de Cadastro & WhatsApp</strong>, o administrador acompanha em tempo real cada etapa do credenciamento dos parceiros (batedeiras, motoboys, fornecedores e caminhoneiros), identifica gargalos e aciona os usuários diretamente via WhatsApp em 1 clique.
              </p>

              {/* Os 6 Cartões do Funil */}
              <div className="space-y-2 text-xs bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800">
                <p className="font-bold text-zinc-900 dark:text-white mb-2">📊 Os 6 Estágios Oficiais do Funil:</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/30">
                    <span className="font-bold text-red-900 dark:text-red-300">⚠️ 1. Pagou & Travado (Sem Asaas)</span>
                    <p className="text-zinc-600 dark:text-zinc-400 text-[11px] mt-0.5">Parceiros com ativação confirmada (taxa da praça paga ou cota grátis), mas que ainda não possuem subconta criada no Asaas. Estão com status <strong>Offline (Incompleto)</strong>.</p>
                  </div>

                  <div className="p-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/30">
                    <span className="font-bold text-amber-900 dark:text-amber-300">📄 2. Docs Pendentes</span>
                    <p className="text-zinc-600 dark:text-zinc-400 text-[11px] mt-0.5">Possuem subconta no Asaas, mas ainda falta o parceiro enviar documento com foto (RG/CNH) e selfie no app. Estão <strong>Offline</strong> aguardando envio.</p>
                  </div>

                  <div className="p-2.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/30">
                    <span className="font-bold text-rose-900 dark:text-rose-300">❌ 3. Recusados</span>
                    <p className="text-zinc-600 dark:text-zinc-400 text-[11px] mt-0.5">Documentos enviados foram rejeitados pela mesa de análise do Asaas (ex: foto ilegível, documento vencido ou divergência). O parceiro precisa reenviar.</p>
                  </div>

                  <div className="p-2.5 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30">
                    <span className="font-bold text-blue-900 dark:text-blue-300">⏳ 4. Em Análise</span>
                    <p className="text-zinc-600 dark:text-zinc-400 text-[11px] mt-0.5">Documentos e selfie já foram enviados pelo parceiro e estão na fila de homologação bancária do Asaas (prazo médio de poucas horas).</p>
                  </div>

                  <div className="p-2.5 rounded-lg border border-orange-200 dark:border-orange-900/60 bg-orange-50/50 dark:bg-orange-950/30">
                    <span className="font-bold text-orange-900 dark:text-orange-300">💳 5. Falta Ativação (Pix Pendente)</span>
                    <p className="text-zinc-600 dark:text-zinc-400 text-[11px] mt-0.5">Usuários que tentaram se cadastrar fora da cota grátis e ainda não pagaram o Pix da taxa de ativação da cidade (padrão R$ 15,00). O botão de WhatsApp envia lembrete de ativação.</p>
                  </div>

                  <div className="p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30">
                    <span className="font-bold text-emerald-900 dark:text-emerald-300">✅ 6. Liberados (Online OK)</span>
                    <p className="text-zinc-600 dark:text-zinc-400 text-[11px] mt-0.5">Subconta Asaas 100% aprovada. O sistema separa visualmente quem pagou a taxa (<strong>Taxa Paga</strong>) de quem usou a vaga pioneira (<strong>Cota Grátis</strong>).</p>
                  </div>
                </div>
              </div>

              {/* Disparo WhatsApp sem Acúmulo de Abas */}
              <div className="bg-emerald-50 dark:bg-emerald-950/40 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs space-y-2.5">
                <p className="font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5 text-sm">
                  <MessageSquare size={16} /> Disparo de WhatsApp em 1 Clique (Zero Acúmulo de Abas)
                </p>
                <p className="text-emerald-800 dark:text-emerald-300">
                  O painel conta com uma barra seletora de tecnologia de envio para tornar o contato ágil e organizado:
                </p>
                <div className="space-y-1.5 pl-2 border-l-2 border-emerald-500 text-zinc-700 dark:text-zinc-300">
                  <p>• <strong>📱 App Instalado (Desktop) [Recomendado]:</strong> Abre o WhatsApp Desktop instalado no seu computador via protocolo nativo <code>whatsapp://send/?phone=...</code> com fallback automático. Ao clicar em cada contato, o aplicativo foca na conversa certa sem abrir novas páginas no navegador.</p>
                  <p>• <strong>🌐 WhatsApp Web (Mesma Aba):</strong> Caso utilize o WhatsApp no navegador, essa opção reutiliza sempre a mesma janela/aba (<code>whatsapp_admin_chat</code>), impedindo que o navegador abra dezenas de abas repetidas ao disparar várias mensagens.</p>
                  <p>• <strong>✏️ Botão de Lápis (Editar Mensagem):</strong> Ao lado de cada botão verde de WhatsApp, clique no lápis para pré-visualizar ou personalizar o texto da mensagem antes do envio.</p>
                </div>
              </div>

              {/* Filtros e Busca */}
              <div className="bg-zinc-50 dark:bg-zinc-950 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-1.5">
                <p className="font-bold text-zinc-800 dark:text-white">🔍 Filtros Rápidos & Busca:</p>
                <p className="text-zinc-600 dark:text-zinc-400">
                  Filtre por <strong>Papel</strong> (Batedeira, Motoboy, Fornecedor, Caminhão), por <strong>Cidade</strong> (Belém, Afuá, Portel, etc.) ou digite na barra de busca o nome, telefone ou CPF/CNPJ do parceiro para localizar seu cadastro instantaneamente.
                </p>
              </div>
            </div>
          )}

          {activeSection === 'usuarios' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">👥 Gestão de Parceiros & Liquidação</h3>
              <p>Em <strong>👥 Parceiros → Usuários</strong>, você gerencia cada parceiro e acompanha as pendências financeiras:</p>

              {/* Bloqueio Automático Offline */}
              <div className="bg-amber-50 dark:bg-amber-950/40 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800 text-xs space-y-1.5">
                <p className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                  <ShieldCheck size={15} /> 🚦 Bloqueio Automático Offline para Subcontas Incompletas:
                </p>
                <p className="text-amber-800 dark:text-amber-300">
                  O sistema bloqueia automaticamente a visibilidade e o botão "Online" de parceiros cujas subcontas não estejam no status <code>APPROVED</code> no Asaas. Parceiros com documentos pendentes aparecem como <strong>Offline (Incompleto)</strong> para preservar a conformidade financeira da plataforma.
                </p>
              </div>

              <div className="bg-emerald-50 dark:bg-emerald-950/40 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs space-y-2">
                <p className="font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                  <DollarSign size={15} /> Liquidação no Modelo Padrão vs. Funções Antigas (Legado):
                </p>
                <p className="text-emerald-800 dark:text-emerald-300">
                  • <strong>Padrão atual (<code>SELLER_SPLIT</code>):</strong> cada parceiro já recebe na própria subconta Asaas e solicita resgates pela aba <strong>💰 Financeiro → Saques</strong>.<br/>
                  • <strong>Modo Legado (<code>🗂️ Funções antigas</code> no topo):</strong> os botões de liquidação manual em lote (<em>&quot;💸 Pagar e Zerar&quot;</em> e <em>&quot;⚡ Pagar Todos&quot;</em>) e a aba <em>Conciliação Pix (antigo)</em> ficam ocultos por padrão e existem apenas para encerrar eventuais saldos do modelo <code>ROOT</code> anterior.
                </p>
              </div>

              <div className="text-xs bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-1.5">
                <p className="font-bold text-zinc-900 dark:text-white mb-2">📋 Controles Operacionais de Usuários:</p>
                <p>✅ <strong>Ativar</strong>: Permite operar e receber pedidos normalmente.</p>
                <p>⏸️ <strong>Pausar</strong>: Desativa temporariamente a visibilidade da loja ou entregador.</p>
                <p>🔑 <strong>Senha Provisória</strong>: Gera senha temporária de recuperação com troca obrigatória no próximo login.</p>
                <p>🚫 <strong>Bloquear</strong>: Bloqueia acesso à conta e cancela sessões ativas.</p>
                <p>🗑️ <strong>Excluir Conta</strong>: Remove o usuário do banco e encerra a subconta Asaas vinculada.</p>
              </div>
            </div>
          )}

          {activeSection === 'saques' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">💸 Gestão de Saques (direto da conta Asaas do parceiro)</h3>
              <p>Em <strong>💰 Financeiro → Saques</strong>, a administração aprova os saques que os parceiros pedem. O dinheiro já está na conta Asaas de cada parceiro; o saque só o leva para a chave Pix dele.</p>

              <div className="bg-purple-50 dark:bg-purple-950/40 p-4 rounded-xl border border-purple-200 dark:border-purple-800 text-xs space-y-2.5">
                <p className="font-bold text-purple-900 dark:text-purple-300">🔄 Fluxo do Saque:</p>
                <p>1. <strong>Saldo livre:</strong> O parceiro só saca o saldo livre da sua conta Asaas. Ficam reservados: pedidos pagos ainda não entregues (para estorno) e corridas que a loja ainda deve aos entregadores.</p>
                <p>2. <strong>Aprovação:</strong> Ao clicar em <em>"✅ Aprovar"</em> (ou no modo automático, se ativado), o app pede ao Asaas um <strong>Pix a partir da conta do próprio parceiro</strong> para a chave cadastrada. A chave tem de ser <strong>CPF ou CNPJ do mesmo titular</strong>; outras chaves são bloqueadas.</p>
                <p>3. <strong>Confirmação:</strong> O saque fica <code>Em Processamento</code> até o Asaas confirmar a transferência (webhook). Só então vira <code>PAGO</code>. Se o Asaas recusar, o saque volta como falho e o saldo continua na conta do parceiro.</p>
                <p>4. <strong>Tarifa & Retenção Preventiva (R34):</strong> Dentro da franquia mensal gratuita do Asaas a tarifa Pix de saque é R$ 0,00; após excedida, a tarifa vigente é descontada do valor enviado. Há valor mínimo (padrão R$ 20,00) e um saque em andamento por conta de recebimento. Alterações de chave Pix/CPF acionam trava <code>payoutHold</code> até liberação administrativa.</p>
                <p>5. <strong>⚡ Sincronizar:</strong> Na aba <em>Em Processamento</em>, o botão <em>"⚡ Liquidar Pix / Sincronizar"</em> consulta o Asaas pela referência do saque e atualiza o status, sem criar Pix duplicado.</p>
                <p>6. <strong>📢 Saques de Afiliados (Comissões de Indicação):</strong> As solicitações de saque dos parceiros afiliados entram nesta mesma esteira com papel <code>Afiliado</code>. Por segurança (R64), o servidor usa exclusivamente a chave Pix cadastrada no banco (mesma titularidade CPF/CNPJ). Confira o valor e a chave, realize o Pix e clique em <em>"✅ Aprovar / Pagar"</em> para liquidar.</p>
                <p>7. <strong>Rejeição com Justificativa:</strong> Em caso de inconsistência cadastral ou suspeita de fraude, clique em <em>"❌ Rejeitar"</em> e informe o motivo.</p>
              </div>
            </div>
          )}

          {activeSection === 'pagamentos' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">💳 Fluxo Pix, Split Asaas, Corridas, Estornos & Comprovantes</h3>

              <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
                <p className="font-bold text-zinc-900 dark:text-white">⚡ Ciclo de Vida Financeiro (modelo "Cobrança na Loja"):</p>
                <p>1. <strong>Cobrança na conta da loja</strong>: No checkout, o app emite o Pix <strong>na conta Asaas da loja/fornecedor</strong>, com vencimento de 60 minutos. O cliente vê o nome da loja no banco.</p>
                <p>2. <strong>Split da comissão</strong>: No mesmo Pix, o Asaas envia à conta raiz do AçaíFood apenas a comissão (<code>% venda + % frete − parte da tarifa Pix da plataforma</code>). Venda + frete ficam na conta da loja.</p>
                <p>3. <strong>Confirmação via Webhook</strong>: Ao pagar, o webhook da conta da loja atualiza o pedido para <code>PAID</code> e o app registra os repasses na tabela <code>settlements</code> (fonte da verdade).</p>
                <p>4. <strong>Reserva</strong>: Até a entrega, o valor do pedido fica reservado na conta da loja e não entra no saldo de saque.</p>
                <p>5. <strong>Corrida após o PIN</strong>: Quando o motoboy digita o PIN do cliente, o app transfere o valor da corrida da conta da loja para a conta do motoboy (repasse <code>DRIVER</code>). Sem saldo na loja, o repasse fica pendente e é pago automaticamente na próxima venda ou pelo cron diário.</p>
                <div className="pl-3 space-y-1 text-zinc-600 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-900 p-2.5 rounded-lg">
                  <p>💜 <strong>Plataforma</strong>: Comissão Venda (%) + Comissão Frete (%), via split no Pix.</p>
                  <p>🏪 <strong>Loja</strong>: Venda + Frete − comissão − sua parte da tarifa Pix − corrida paga ao motoboy (o subsídio de frete sai daqui).</p>
                  <p>🛵 <strong>Entregador</strong>: Valor da corrida − comissão sobre o frete − sua parte da tarifa Pix.</p>
                </div>
                <p>6. <strong>📄 Comprovante Oficial Asaas</strong>: Mostra selo Asaas, ID da transação e o favorecido: a <strong>loja vendedora</strong> (na coleta de resíduos, a Eletromecânica Baia Ltda).</p>
                <p>7. <strong>Estorno (Refund & REFUNDFEE — R85)</strong>: Cancelamentos acionam <code>POST /api/asaas/refund</code>, que faz o estorno integral a partir da conta da loja e desfaz o split da comissão. Quem cobre a tarifa Pix não devolvida pelo Asaas é configurável em <em>Pagamentos</em> (<code>PLATFORM</code> padrão ou <code>SELLER</code>); se a transferência interna <code>REFUNDFEE</code> da Conta Master ficar pendente de aprovação manual, ela permanece aberta no Asaas (o pedido fica em <code>AWAITING_FEE_AUTHORIZATION</code>) e o estorno é concluído automaticamente assim que o webhook <code>TRANSFER_DONE</code> confirmar a aprovação — ou volta para nova tentativa em <code>TRANSFER_CANCELLED/FAILED</code>. Pix pago após o cancelamento é estornado automaticamente.</p>
                <p>8. <strong>🔍 Raio-X Asaas na Ficha do Pedido (R63)</strong>: Ao abrir qualquer pedido no Histórico, o painel <em>Raio-X em Tempo Real</em> consulta de forma somente leitura o status real da cobrança, splits, estornos e repasses no Asaas.</p>
                <p>9. <strong>Taxas por cidade</strong>: <em>App na Venda (%)</em>, <em>App no Frete (%)</em>, valor da corrida e divisão da tarifa Pix são definidos por cidade no painel. Cada pedido grava um retrato (snapshot) das taxas, então mudanças valem só para pedidos novos.</p>
                <p>10. <strong>Modelo de pagamento</strong>: Em <em>⚙️ Configurações → Pagamentos</em>, o painel "Modelo de pagamento" alterna entre <code>SELLER_SPLIT</code> (cobrança na loja, padrão) e <code>ROOT</code> (cobrança na conta raiz, só para contingência).</p>
              </div>
            </div>
          )}

          {activeSection === 'operacao_radar' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">📡 Funcionamento do Radar, Mapa ao Vivo e Rotas OSRM</h3>

              {/* Mapa ao Vivo */}
              <div className="bg-blue-50 dark:bg-blue-950/40 p-4 rounded-xl border border-blue-200 dark:border-blue-800 text-xs space-y-2">
                <p className="font-bold text-blue-900 dark:text-blue-300 flex items-center gap-1.5 text-sm">
                  <MapPin size={16} /> 🗺️ Mapa ao Vivo das Batedeiras & Entregas (📊 Visão Geral → Mapa ao Vivo):
                </p>
                <p className="text-blue-800 dark:text-blue-300">
                  O painel exibe a malha territorial interativa completa com todas as <strong>batedeiras cadastradas com coordenadas geográficas reais</strong>, motoboys e rotas ativas:
                </p>
                <ul className="pl-4 space-y-1 list-disc text-zinc-700 dark:text-zinc-300">
                  <li><strong>Localização das Lojas:</strong> Marcadores indicam cada ponto de batedeira por praça (Belém, Afuá, Portel, etc.), permitindo inspecionar bairros atendidos e densidade comercial.</li>
                  <li><strong>Filtro por Praça:</strong> Alterne entre cidades para focar a visão na praça desejada ou ver o mapa regional.</li>
                  <li><strong>Proteção LGPD:</strong> As rotas preservam a privacidade dos clientes finais e exibem o traçado operacional real para auditoria.</li>
                </ul>
              </div>

              <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
                <p className="font-bold text-zinc-900 dark:text-white">🚀 Regra do Radar sob Demanda:</p>
                <p>• <strong>B2C</strong>: O pedido <strong>só entra no radar dos motoboys</strong> quando a batedeira clica em <em>"Chamar Moto"</em> (após embalar o produto), evitando esperas na porta da loja.</p>
                <p>• <strong>B2B</strong>: A carga <strong>só entra no radar dos caminhoneiros</strong> quando o fornecedor clica em <em>"Chamar Caminhão"</em>.</p>
                <p>• <strong>OSRM & Cartografia</strong>: O sistema calcula rotas reais por vias de trânsito em vez de linhas retas, exibindo no mapa o traçado azul (loja ➔ cliente) e o traçado laranja (entregador ➔ loja).</p>
                <p>• <strong>Auditoria de Pedidos</strong>: No histórico administrativo de pedidos, clique em qualquer pedido para inspecionar no mapa a rota executada, dados das partes e valores divididos.</p>
              </div>
            </div>
          )}

          {activeSection === 'seguranca' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">🛡️ Segurança, Reset Total & Validação de PIN</h3>

              <div className="bg-purple-50 dark:bg-purple-950/40 p-4 rounded-xl border border-purple-200 dark:border-purple-800 text-xs space-y-2">
                <p className="font-bold text-purple-900 dark:text-purple-300">🎛️ Controle Operacional, STOP 2 Níveis & Celulares Ativos (R74 / R81 / R82):</p>
                <p className="text-purple-800 dark:text-purple-300">
                  No topo de <strong>📊 Visão Geral → Resumo</strong>, o cartão de Controle Operacional oferece:
                </p>
                <ul className="pl-4 space-y-1 list-disc text-zinc-700 dark:text-zinc-300">
                  <li><strong>Botão STOP em 2 níveis:</strong> <em>Pausar Novos Pedidos</em> (permite concluir os pedidos já pagos) ou <em>Parar Tudo</em> (manutenção/emergência), além de <em>Retomar</em>.</li>
                  <li><strong>Monitor de Celulares & Sessões:</strong> exibe aparelhos em uso agora (Presence), <strong>Contas logadas únicas (7d)</strong> com limpeza segura das sessões extras do Admin, e aparelhos com <strong>Push ativo</strong>.</li>
                  <li><strong>🔄 Atualizar celulares (sem deslogar):</strong> dispara um Broadcast autenticado para que os aparelhos abertos carreguem a versão mais recente do app sem encerrar a sessão dos usuários.</li>
                </ul>
              </div>

              <div className="bg-red-50 dark:bg-red-950/40 p-4 rounded-xl border border-red-200 dark:border-red-800 text-xs space-y-2">
                <p className="font-bold text-red-900 dark:text-red-300">🗑️ Proteção Anti-Destrutiva do Botão "Limpar" (R44):</p>
                <p className="text-red-800 dark:text-red-300">
                  Em produção, o endpoint <code>/api/admin/clear-data</code> é <strong>bloqueado por segurança</strong> para preservar registros fiscais e financeiros. Ele só funciona em ambiente isolado de testes quando configurado explicitamente com <code>ALLOW_DESTRUCTIVE_ADMIN_RESET=true</code> e senha forte no servidor (<code>ADMIN_CLEAR_DATA_PASSWORD</code> com mínimo de 12 caracteres).
                </p>
              </div>

              <div className="bg-blue-50 dark:bg-blue-950/40 p-4 rounded-xl border border-blue-200 dark:border-blue-800 text-xs space-y-2">
                <p className="font-bold text-blue-900 dark:text-blue-300">🔐 PIN de Segurança (Retirada e Entrega):</p>
                <p className="text-blue-800 dark:text-blue-300">
                  O sistema emprega PIN aleatório gerado pelo banco de dados. O entregador precisa digitar o PIN correto para liberar o pedido para <code>RECEIVED</code>. O banco bloqueia automaticamente após 5 tentativas incorretas.
                </p>
              </div>

              <div className="bg-amber-50 dark:bg-amber-950/40 p-4 rounded-xl border border-amber-200 dark:border-amber-800 text-xs space-y-2">
                <p className="font-bold text-amber-900 dark:text-amber-300">⚠️ Contingência de Baixa Manual ("Forçar Baixa"):</p>
                <p className="text-amber-800 dark:text-amber-300">
                  Na aba <em>Histórico de Pedidos</em>, o botão <strong>"Forçar Baixa"</strong> permite homologar a entrega em casos excepcionais auditados.
                </p>
              </div>
            </div>
          )}

          {activeSection === 'ocorrencias' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">📋 Relatório de Ocorrências & Auditoria</h3>
              <p>
                Em <strong>🛒 Pedidos → 📋 Ocorrências</strong>, o painel consolida todos os problemas e eventos críticos ocorridos na plataforma:
              </p>

              <div className="bg-purple-50 dark:bg-purple-950/40 p-4 rounded-xl border border-purple-200 dark:border-purple-800 text-xs space-y-2">
                <p className="font-bold text-purple-900 dark:text-purple-300">🔍 Estrutura Completa de Cada Caso:</p>
                <p>• <strong>Quem</strong>: Nome completo, papel, telefone e e-mail do usuário envolvido.</p>
                <p>• <strong>Quando</strong>: Data (DD/MM/AAAA) e horário exato (HH:MM:SS).</p>
                <p>• <strong>O Quê</strong>: Categoria (Cancelamento, Estorno Pix, Erro de PIN, Disputa, Bloqueio, Reclamação) e descrição.</p>
                <p>• <strong>Gravidade & Status</strong>: Pendente, Em Análise, Resolvido.</p>
              </div>

              <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2">
                <p className="font-bold text-zinc-900 dark:text-white">🖨️ Emissão e Exportação de Relatórios:</p>
                <p>• <strong>Imprimir / Salvar PDF</strong>: Gera instantaneamente documento oficial formatado em A4.</p>
                <p>• <strong>Exportar CSV</strong>: Baixa planilha formatada para Excel e Google Planilhas.</p>
              </div>
            </div>
          )}

          {activeSection === 'suporte_anuncios' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">🎧 Central de Suporte & Gestão de Anúncios</h3>
              
              <div className="bg-purple-50 dark:bg-purple-950/40 p-4 rounded-xl border border-purple-200 dark:border-purple-800 text-xs space-y-2">
                <p className="font-bold text-purple-900 dark:text-purple-300 flex items-center gap-1.5">
                  <Headphones size={15} /> Atendimento ao Vivo em Tempo Real:
                </p>
                <p className="text-purple-800 dark:text-purple-300">
                  Na aba <strong>🎧 Suporte</strong>, a administração recebe mensagens de chat enviadas por qualquer cliente ou parceiro, respondendo em tempo real com indicador sonoro e histórico de atendimento.
                </p>
              </div>

              <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2">
                <p className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                  <Megaphone size={15} /> Banners e Stories Patrocinados:
                </p>
                <p className="text-zinc-600 dark:text-zinc-400">
                  Na aba <strong>📢 Anúncios</strong>, cadastre banners promocionais e stories com fotos de produtos para exibição na vitrine inicial do app, aumentando as vendas de lojas parceiras selecionadas.
                </p>
              </div>
            </div>
          )}

          {activeSection === 'notas_vinculos' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">🧾 Notas do mês & 🔗 Contas vinculadas</h3>

              <div className="bg-purple-50 dark:bg-purple-950/40 p-4 rounded-xl border border-purple-200 dark:border-purple-800 text-xs space-y-2">
                <p className="font-bold text-purple-900 dark:text-purple-300">🧾 Notas do mês (💰 Financeiro → Notas do mês)</p>
                <p>• A receita da plataforma é só a <strong>comissão</strong>: <em>taxa de vendas</em> (sobre os produtos, paga pela loja/fornecedor) e <em>taxa de transporte</em> (sobre o frete, paga pelo motoboy/caminhoneiro). Venda e frete são dos parceiros.</p>
                <p>• A faixa <strong>📅 Competência</strong> mostra o mês. Até o dia 10 a tela abre no mês anterior (época de emitir as notas); use <em>◀ Mês anterior</em> / <em>Mês atual ▶</em>.</p>
                <p>• Para cada parceiro, a coluna <strong>Valor da nota</strong> = taxa vendas + taxa transporte. É o valor da NFS-e (tomador = o parceiro) e entra na base do DAS.</p>
                <p>• A <strong>tarifa Asaas da plataforma</strong> é despesa da empresa: não é descontada da nota. <em>Líquido na conta</em> = valor das notas − tarifa da plataforma.</p>
                <p>• <em>Agrupar por CPF/CNPJ</em> junta numa linha as contas da mesma pessoa (várias lojas, ou loja e motoboy). <em>Exportar CSV</em> gera a planilha para o contador.</p>
                <p>• Empresas do Simples emitem a NFS-e no padrão nacional (Emissor Nacional). Código de serviço, alíquota e forma da nota: confirme com o contador.</p>
              </div>

              <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2">
                <p className="font-bold text-zinc-900 dark:text-white">🔗 Contas vinculadas (👥 Parceiros → Subcontas Asaas e contas vinculadas)</p>
                <p>• O Asaas aceita uma subconta por CPF/CNPJ. Quando a mesma pessoa cria outra conta no app (outro e-mail), o app cria um <strong>pedido de vínculo</strong> para a conta principal.</p>
                <p>• A conta principal aprova no painel dela; o admin também pode <em>Aprovar</em>, <em>Recusar</em>, <em>Liberar/Bloquear saque</em> e <em>Desvincular</em> na tabela.</p>
                <p>• Saldo único por subconta e <strong>um saque aberto por vez</strong> para todas as contas do grupo (trava no banco).</p>
                <p>• Desvincular só é possível sem pedidos, corridas ou saques em andamento.</p>
                <p>• <strong>Para o suporte Asaas:</strong> em ⚙️ Configurações → Auditoria, a lista <em>Requisições enviadas ao Asaas</em> tem o botão <em>Copiar para o suporte</em> (o que o app enviou e o que o Asaas respondeu, sem chaves).</p>
              </div>
            </div>
          )}

          {activeSection === 'afiliados_socios' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <h3 className="text-base font-bold text-zinc-900 dark:text-white">🤝 Parceiros Afiliados & 💼 Sócios Investidores</h3>
              <p>
                Em <strong>👥 Parceiros</strong>, duas novas abas gerenciam os programas de incentivo e participação societária da plataforma:
              </p>

              {/* Afiliados */}
              <div className="bg-purple-50 dark:bg-purple-950/40 p-4 rounded-xl border border-purple-200 dark:border-purple-800 text-xs space-y-2.5">
                <p className="font-bold text-purple-900 dark:text-purple-300 text-sm flex items-center gap-1.5">
                  📢 1. Parceiros Afiliados (👥 Parceiros → Parceiros Afiliados)
                </p>
                <p>• <strong>Geração de Convites:</strong> O cadastro de afiliados é controlado por convite. Clique em <em>"Gerar Convite"</em>, defina o nome do promotor, contato, percentual de comissão recorrente (%), meses de vigência (padrão 6 meses) e, se desejar, bônus opcionais por <strong>Batedeira (R$)</strong> e por <strong>Entregador (R$)</strong>. <em>(Clientes geram exclusivamente comissão recorrente; bônus deixados em R$ 0,00 ficam ocultos automaticamente no painel e no termo do afiliado.)</em></p>
                <p>• <strong>Link de Convite & Aceite no Cadastro:</strong> O app gera o link único <code>/parceiro/convite?token=...</code> com validade de 7 dias, já exibindo as condições definidas pelo Admin e exigindo o aceite do Termo de Ciência antes de concluir o cadastro.</p>
                <p>• <strong>Termo de Ciência Dinâmico Obrigatório:</strong> Ao acessar <code>/parceiro/afiliado</code>, parceiros que ainda não aceitaram a versão vigente visualizam automaticamente o <em>Termo de Ciência e Parceria Comercial</em>, que espelha em tempo real as regras do Admin (%, base de cálculo, vigência a contar da ativação e bônus ativos) junto aos <strong>valores reais</strong> do parceiro. O aceite fica gravado com versão, data/hora e IP.</p>
                <p>• <strong>Rastreamento & Base de Cálculo:</strong> Cada afiliado ganha o código único (ex: <code>PAULOSERGI01</code>) e divulga seu link <code>/r/[codigo]</code> com cookie de 7 dias. No Admin, é possível definir por parceiro ou por indicado se a base da comissão é a <strong>Receita da Plataforma</strong> (<code>platform_revenue</code>) ou a <strong>Receita Líquida do Indicado</strong> (<code>net_revenue</code>). E-mails de indicados são mascarados ao afiliado (LGPD, R80).</p>
                <p>• <strong>Auditoria & Modo Automático (R75/R79):</strong> Visualize o total gerado, indicações ativas (Clientes, Batedeiras e Entregadores), ledger de comissões por pedido e o modo de saque (<code>manual</code> via esteira Pix ou <code>auto</code> via transferência Asaas, que exige subconta <code>APPROVED</code> e verificação idempotente).</p>
                
                <div className="mt-2 pt-2 border-t border-purple-200 dark:border-purple-800/60 space-y-1.5 bg-purple-100/60 dark:bg-purple-950/60 p-2.5 rounded-xl">
                  <p className="font-bold text-purple-900 dark:text-purple-200 text-xs">💸 Como Funciona o Pagamento do Parceiro Afiliado (Passo a Passo):</p>
                  <p>1. <strong>Origem dos Ganhos:</strong> O dinheiro das comissões e bônus sai <strong>exclusivamente da fatia da plataforma</strong> (AçaíFood), nunca descontando das batedeiras ou dos motoboys.</p>
                  <p>2. <strong>Regra de Ouro (Ação Concluída):</strong> O simples cadastro pelo link não gera crédito. As comissões (e eventuais bônus de 1ª venda/entrega de batedeira/entregador) entram no saldo do parceiro em tempo real somente após pedidos <strong>pagos e entregues fisicamente com validação do PIN de 4 dígitos</strong>, dentro da vigência contada a partir da ativação.</p>
                  <p>3. <strong>Solicitação de Saque:</strong> No painel dele (<code>/parceiro/afiliado</code>), ao atingir o mínimo (padrão <strong>R$ 20,00</strong>), o parceiro informa o valor e solicita o saque. Por segurança (R64), a chave Pix não vem do formulário: o sistema usa a chave cadastrada no banco (mesma titularidade CPF/CNPJ).</p>
                  <p>4. <strong>Baixa pelo Administrador:</strong> O pedido aparece na aba <strong>💰 Financeiro → Saques</strong> com papel <code>Afiliado</code>. Você efetua a transferência Pix para a chave cadastrada do parceiro (mesma titularidade — Res. BCB nº 1/2020 e 80/2021) e clica em <em>"✅ Aprovar / Pagar"</em> para liquidar e registrar a saída no sistema.</p>
                </div>
              </div>

              {/* Sócios Investidores */}
              <div className="bg-emerald-50 dark:bg-emerald-950/40 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs space-y-2.5">
                <p className="font-bold text-emerald-900 dark:text-emerald-300 text-sm flex items-center gap-1.5">
                  💼 2. Sócios Investidores (👥 Parceiros → Sócios Investidores)
                </p>
                <p>• <strong>Regra dos 3 Sócios:</strong> O sistema possui trava no banco de dados para no máximo <strong>3 sócios investidores ativos</strong> simultaneamente.</p>
                <p>• <strong>Cadastro do Sócio:</strong> Nome completo, chave Pix com tipo (CPF, CNPJ, Telefone, E-mail, Aleatória), percentual de participação (ex: 5% ou 10%) e data de início.</p>
                <p>• <strong>Cálculo Automático do Repasse Mensal:</strong> O botão <em>"Calcular Mês"</em> apura o faturamento bruto (comissões da plataforma + taxas de ativação), deduz os custos Asaas, custos de comissões de afiliados e outros custos operacionais para chegar ao <strong>Faturamento Líquido Real</strong> e calcular a cota exata de cada sócio.</p>
                <p>• <strong>Baixa de Pagamento com Comprovante:</strong> Após efetuar a transferência Pix para a chave do sócio, clique em <em>"Registrar Pagamento"</em> anexando o comprovante ou notas da transação.</p>
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="p-4 bg-zinc-50 dark:bg-zinc-950 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 shrink-0 flex-wrap">
          <a
            href="/apresentacao"
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 bg-purple-100 hover:bg-purple-200 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 font-bold rounded-xl text-xs transition border border-purple-300 dark:border-purple-800 flex items-center gap-1.5"
          >
            ✨ <span>Ver Apresentação do App</span>
          </a>

          <button
            onClick={onClose}
            className="px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl text-xs transition shadow-md active:scale-95"
          >
            Fechar Manual
          </button>
        </div>

      </div>
    </div>
  );
}
