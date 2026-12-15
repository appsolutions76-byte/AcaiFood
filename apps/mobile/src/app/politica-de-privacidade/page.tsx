"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ShieldCheck, ArrowLeft, Lock, FileText, Smartphone, Users, Bell, Cookie } from "lucide-react";
import { AsaasPartnerBadge } from "@/components/AsaasPartnerBadge";

export default function PoliticaPrivacidadePage() {
  const currentDate = "15 de Dezembro de 2026";

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans p-4 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-8">

        {/* Header Navigation */}
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <Link href="/" className="flex items-center gap-2 text-purple-400 hover:text-purple-300 font-bold text-sm transition">
            <ArrowLeft size={16} /> Voltar para o AçaíFood
          </Link>
          <Link href="/" className="flex items-center" title="Página Inicial do AçaíFood">
            <Image
              src="/logo-header-escuro.svg"
              alt="AçaíFood"
              width={608}
              height={124}
              priority
              unoptimized
              className="h-8 sm:h-10 w-auto object-contain hover:opacity-90 transition-opacity"
            />
          </Link>
        </div>

        {/* Title Banner */}
        <div className="bg-purple-900/40 border border-purple-800/60 p-6 sm:p-8 rounded-3xl space-y-3">
          <div className="inline-flex items-center gap-2 bg-purple-800/60 text-purple-200 px-3 py-1 rounded-full text-xs font-bold">
            <ShieldCheck size={14} /> Conformidade com LGPD e Google Play Store
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-white">Política de Privacidade</h1>
          <p className="text-sm text-purple-200">
            Última atualização: {currentDate} | Eletromecânica Baia Ltda (CNPJ 42.035.623/0001-40), titular da marca AçaíFood
          </p>
        </div>

        {/* Main Content */}
        <div className="space-y-6 text-sm text-zinc-300 leading-relaxed bg-zinc-900/60 p-6 sm:p-8 rounded-3xl border border-zinc-800">

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <FileText className="text-purple-400" size={18} /> 1. Introdução
            </h2>
            <p>
              A presente Política de Privacidade descreve como a plataforma <strong>AçaíFood</strong> (disponível via web, PWA e aplicativo móvel Android) coleta, utiliza, armazena e protege os dados pessoais dos seus usuários (Consumidores, Batedeiras/Lojas, Fornecedores, Motoboys, Caminhoneiros e Parceiros Afiliados), em estrita observância à Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 - LGPD) e às diretrizes de segurança da Google Play Store.
            </p>
          </section>

          <hr className="border-zinc-800" />

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Users className="text-purple-400" size={18} /> 2. Dados Pessoais Coletados
            </h2>
            <p>Para viabilizar as operações da plataforma, coletamos as seguintes categorias de dados:</p>
            <ul className="list-disc pl-5 space-y-1.5 text-zinc-300">
              <li><strong>Dados de Cadastro:</strong> Nome completo ou razão social, e-mail, senha criptografada, telefone/WhatsApp, CPF ou CNPJ. Para parceiros comerciais e entregadores, também coletamos data de nascimento ou abertura, renda/faturamento declarado, tipo societário e documentos de verificação (KYC) exigidos pelo Asaas e pelo Banco Central.</li>
              <li><strong>Dados de Endereço e Geolocalização (GPS):</strong> Endereço completo, ponto de referência e coordenadas GPS (latitude e longitude), tratados de acordo com o perfil:
                <ul className="list-disc pl-5 mt-1 space-y-0.5 text-zinc-400">
                  <li><em>Clientes:</em> escolhem entre endereço do perfil, GPS atual no momento do pedido ou ponto de encontro com referência.</li>
                  <li><em>Lojas e Fornecedores:</em> coordenadas fixas do estabelecimento, confirmadas presencialmente no painel.</li>
                  <li><em>Motoboys e Caminhoneiros:</em> GPS atualizado enquanto estão online ou em rota ativa, para exibição no radar e acompanhamento do pedido.</li>
                </ul>
              </li>
              <li><strong>Dados Financeiros e de Pagamento:</strong> Chave Pix (mesma titularidade CPF/CNPJ), identificador de subconta Asaas e histórico de cobranças, repasses e saques, processados via <strong>Asaas Gestão Financeira Instituição de Pagamento S.A.</strong> (CNPJ 19.540.550/0001-21).</li>
              <li><strong>Comunicações, Avaliações e Auditoria:</strong> Mensagens no chat do pedido e no suporte, avaliações (1 a 5 estrelas e comentários), registros de aceite de termos (data, versão, IP e navegador) e dados técnicos do dispositivo/sessão.</li>
            </ul>
          </section>

          <hr className="border-zinc-800" />

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Bell className="text-purple-400" size={18} /> 3. Notificações Push e Cookies de Indicação
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-zinc-300">
              <li><strong>Notificações Push (Web Push):</strong> Mediante sua permissão expressa, armazenamos a assinatura/token Push do dispositivo para enviar alertas operacionais críticos mesmo com o aplicativo fechado (novos pedidos, corridas disponíveis, status da entrega e mensagens). Você pode revogar essa permissão a qualquer momento nas configurações do navegador ou celular.</li>
              <li><strong>Cookies e Armazenamento Local:</strong> Utilizamos cookies e armazenamento local essenciais para manter sua sessão autenticada, preferências de tema/cidade e o <strong>rastreamento de links de indicação de afiliados</strong> (<code>/r/[codigo]</code>, com validade de 7 dias) para atribuição correta de comissões.</li>
            </ul>
          </section>

          <hr className="border-zinc-800" />

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Smartphone className="text-purple-400" size={18} /> 4. Finalidade do Uso dos Dados
            </h2>
            <p>Os dados coletados são utilizados estritamente para os seguintes propósitos:</p>
            <ol className="list-decimal pl-5 space-y-1 text-zinc-300">
              <li>Processar e gerenciar pedidos de açaí e refeições (B2C), abastecimento atacadista (B2B) e coleta sustentável de resíduos (ESG).</li>
              <li>Calcular a distância real pelas ruas e o frete entre o estabelecimento e o destino.</li>
              <li>Transmitir a localização do entregador no mapa durante corridas ativas e disponibilizar rotas no Google Maps.</li>
              <li>Emitir cobranças Pix em nome do vendedor, separar a comissão da plataforma (split), pagar corridas após o PIN de 4 dígitos, apurar comissões de afiliados e processar saques de mesma titularidade.</li>
              <li>Prevenir fraudes, garantir segurança de sessões e cumprir obrigações legais, fiscais e regulatórias (LGPD, Banco Central e PLD/CFT).</li>
            </ol>
          </section>

          <hr className="border-zinc-800" />

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Lock className="text-purple-400" size={18} /> 5. Compartilhamento Seguro e Proteção LGPD
            </h2>
            <p>
              O AçaíFood <strong>não vende nem comercializa dados pessoais</strong>. O compartilhamento ocorre estritamente quando necessário para a execução do serviço:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-zinc-300">
              <li><strong>Com os Parceiros da Transação:</strong> No radar público de corridas, o entregador vê apenas a loja, o bairro e a distância aproximada. O endereço completo e o telefone do cliente só são exibidos ao entregador depois que ele aceita a corrida.</li>
              <li><strong>Mapa Operacional Administrativo:</strong> O mapa ao vivo do painel administrativo nunca expõe coordenadas residenciais de clientes finais.</li>
              <li><strong>Painel de Parceiros Afiliados:</strong> E-mails de usuários indicados são exibidos de forma mascarada ao afiliado, preservando a privacidade dos titulares.</li>
              <li><strong>Instituição de Pagamento (Asaas Gestão Financeira Instituição de Pagamento S.A., CNPJ 19.540.550/0001-21):</strong> Dados cadastrais, KYC e da cobrança para abertura/movimentação de subcontas e liquidação bancária via Pix.</li>
              <li><strong>Autoridades Judiciais ou Regulatórias:</strong> Mediante ordem judicial ou obrigação legal.</li>
            </ul>
          </section>

          <hr className="border-zinc-800" />

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <ShieldCheck className="text-purple-400" size={18} /> 6. Direitos do Titular e Exclusão de Conta (LGPD)
            </h2>
            <p>Nos termos do Artigo 18 da LGPD, os usuários têm o direito de:</p>
            <ul className="list-disc pl-5 space-y-1 text-zinc-300">
              <li>Confirmar a existência de tratamento e acessar seus dados pessoais.</li>
              <li>Corrigir dados incompletos, inexatos ou desatualizados.</li>
              <li>Solicitar a exclusão definitiva da sua conta e dos dados pessoais armazenados (ressalvados os registros de pedidos pagos, Pix, repasses, saques e notas fiscais mantidos pelo prazo legal para obrigações fiscais, contábeis e de prevenção à lavagem de dinheiro).</li>
              <li>Revogar consentimentos (como GPS e Notificações Push) a qualquer momento.</li>
            </ul>
            <p className="mt-2 text-zinc-400">
              Para exercer seus direitos ou falar com o encarregado de dados (DPO), entre em contato pelo e-mail: <strong className="text-purple-300">appsolutions76@gmail.com</strong>. Para excluir a sua conta, siga as instruções da página <Link href="/excluir-conta" className="underline font-bold text-purple-300">Excluir minha conta</Link>.
            </p>
          </section>

          <hr className="border-zinc-800" />

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Cookie className="text-purple-400" size={18} /> 7. Empresa Controladora e Processamento Financeiro
            </h2>
            <p>
              A marca e plataforma <strong>AçaíFood</strong> é desenvolvida e mantida pela <strong>AppSolutions76</strong>, divisão de tecnologia pertencente à <strong>Eletromecânica Baia Ltda</strong> (CNPJ 42.035.623/0001-40 — Controladora oficial).
            </p>
            <p className="bg-purple-950/40 border border-purple-800/60 p-4 rounded-2xl text-purple-200">
              ℹ️ <strong>Identificação Bancária e Pix:</strong> Nos pedidos de loja e de fornecedor, o Pix é pago diretamente à conta Asaas do vendedor, e o nome dele (ou do titular do CPF/CNPJ em contas vinculadas) aparece como recebedor no seu banco. A comissão do AçaíFood é separada automaticamente pelo Asaas. Nas taxas da plataforma (como ativação) e na coleta de resíduos, o recebedor é a <strong>Eletromecânica Baia Ltda</strong>. Os serviços financeiros são prestados pelo <strong>Asaas Gestão Financeira Instituição de Pagamento S.A., CNPJ 19.540.550/0001-21</strong>. Veja os <Link href="/termos-de-uso" className="underline font-bold">Termos de Uso</Link>.
            </p>
          </section>

        </div>

        {/* Footer */}
        <div className="text-center text-xs text-zinc-700 dark:text-zinc-300 pb-8 space-y-3 font-medium">
          <p>© 2026 AçaíFood • AppSolutions76 • Eletromecânica Baia Ltda. Todos os direitos reservados.</p>
          <AsaasPartnerBadge variant="footer" />
        </div>

      </div>
    </div>
  );
}
