"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, FileText, Wallet, Bike, RotateCcw, Banknote, ShieldCheck, KeyRound, Star, Handshake } from "lucide-react";
import { AsaasPartnerBadge } from "@/components/AsaasPartnerBadge";

// Texto vigente: docs/legal/TERMOS_DE_USO_ACAI_FOOD.md, MANDATO_SUBCONTA_ASAAS.md e
// CONSENTIMENTO_PIX_ALEATORIO.md (versão em lib/legalVersions.ts).
const VERSION_LABEL = "15 de dezembro de 2026";

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-white flex items-center gap-2">{icon} {title}</h2>
      {children}
    </section>
  );
}

export default function TermosDeUsoPage() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans p-4 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <Link href="/" className="flex items-center gap-2 text-purple-400 hover:text-purple-300 font-bold text-sm transition">
            <ArrowLeft size={16} /> Voltar para o AçaíFood
          </Link>
          <Link href="/politica-de-privacidade" className="text-xs text-purple-300 underline">Política de Privacidade</Link>
        </div>

        <div className="bg-purple-900/40 border border-purple-800/60 p-6 sm:p-8 rounded-3xl space-y-3">
          <h1 className="text-2xl sm:text-4xl font-extrabold text-white">Termos de Uso, Mandato e Consentimento Pix</h1>
          <p className="text-sm text-purple-200">
            Versão de {VERSION_LABEL} | Eletromecânica Baia Ltda (CNPJ 42.035.623/0001-40), titular da plataforma AçaíFood
          </p>
        </div>

        <div className="space-y-6 text-sm text-zinc-300 leading-relaxed bg-zinc-900/60 p-6 sm:p-8 rounded-3xl border border-zinc-800">
          <Section icon={<FileText className="text-purple-400" size={18} />} title="1. O que é o AçaíFood">
            <p>O AçaíFood é uma plataforma de tecnologia (marketplace) que conecta clientes, lojas/batedeiras de açaí, fornecedores de frutos, motoboys e caminhoneiros autônomos, parceiros afiliados e pontos de coleta de resíduos.</p>
            <p>A Eletromecânica Baia Ltda (CNPJ 42.035.623/0001-40) desenvolve e opera a plataforma. Ela <strong>não é</strong> restaurante, batedeira, transportadora, banco nem instituição de pagamento, e <strong>não guarda dinheiro de clientes ou parceiros</strong>.</p>
          </Section>

          <hr className="border-zinc-800" />

          <Section icon={<ShieldCheck className="text-purple-400" size={18} />} title="2. Serviços financeiros (Asaas) e Ativação de Parceiros">
            <p>Os serviços financeiros e de pagamentos (contas de pagamento, cobranças Pix, transferências, estornos e saques) são prestados pelo <strong>ASAAS GESTÃO FINANCEIRA INSTITUIÇÃO DE PAGAMENTO S.A.</strong> (CNPJ 19.540.550/0001-21), instituição de pagamento autorizada pelo Banco Central do Brasil. A Eletromecânica Baia atua como integradora tecnológica e distribuidora da experiência do produto. O relacionamento financeiro e a responsabilidade regulatória por esses serviços são do Asaas.</p>
            <p>Cada parceiro operacional (loja/batedeira, fornecedor, motoboy e caminhoneiro) recebe por uma <strong>conta de pagamento Asaas em seu próprio nome</strong> (subconta), aberta pela plataforma com a sua autorização (Mandato, item 10). Sem a subconta com status <strong>Aprovada</strong> pelo Asaas, o parceiro permanece offline e não pode operar nem sacar.</p>
            <p><strong>Vagas Fundador e Taxa de Ativação:</strong> A plataforma pode oferecer cotas de vagas gratuitas (fundadores) definidas independentemente por cidade e por categoria (Lojas/Fornecedores vs. Motoboys/Caminhoneiros). A vaga gratuita é reservada na abertura da subconta e efetivada na aprovação pelo Asaas. Esgotadas as vagas gratuitas da categoria na cidade, a ativação exige pagamento único via Pix pelo uso da plataforma (valor exibido na tela antes do pagamento, cobrado pela Eletromecânica Baia Ltda — não é tarifa do Asaas) antes da criação definitiva da conta ou abertura da subconta.</p>
          </Section>

          <hr className="border-zinc-800" />

          <Section icon={<Wallet className="text-purple-400" size={18} />} title="3. Como funciona o pagamento de um pedido">
            <ol className="list-decimal pl-5 space-y-2">
              <li><strong>O cliente paga a loja.</strong> Nos pedidos de loja (B2C) e de fornecedor (B2B), o cliente paga exclusivamente por Pix diretamente ao vendedor: a cobrança é emitida na conta Asaas dele, e no banco o recebedor aparece com o nome do vendedor (ou do titular do CPF/CNPJ em contas vinculadas).</li>
              <li><strong>Comissão da plataforma.</strong> No mesmo Pix, o Asaas separa automaticamente (split) a comissão do AçaíFood: um percentual sobre a venda e um percentual sobre o frete, definidos por cidade e mostrados aos parceiros. O restante (venda + frete) fica na conta do vendedor.</li>
              <li><strong>Tarifa Pix do Asaas.</strong> É descontada pelo Asaas no recebimento. A plataforma pode dividi-la entre vendedor, entregador e plataforma, conforme a configuração da cidade, sempre pelo valor de custo.</li>
              <li><strong>Frete e entrega.</strong> O vendedor inclui a entrega na venda e pode pagar de 0% a 100% do frete no lugar do cliente (subsídio). Com o pedido pronto, o vendedor chama uma corrida pelo app. Cada corrida aceita é um serviço prestado pelo entregador autônomo ao vendedor, intermediado pela plataforma.</li>
              <li><strong>PIN de Balcão e PIN de Entrega (4 dígitos).</strong> A retirada na loja pode ser validada pelo PIN de Balcão, e a entrega ao destinatário só é concluída quando o entregador digita o <strong>PIN de 4 dígitos</strong> informado presencialmente pelo cliente (ou pela batedeira/ecoponto no B2B e na coleta). Após o PIN de entrega, o app transfere automaticamente o valor líquido da corrida da conta do vendedor para a conta do entregador.</li>
              <li><strong>Valores reservados.</strong> Enquanto um pedido pago não é entregue, o valor recebido fica reservado na conta do vendedor (para eventual estorno). As corridas ainda não pagas também ficam reservadas. O vendedor só saca o saldo livre.</li>
              <li><strong>Pedido mínimo.</strong> O app não aceita pedidos em que o valor do vendedor não cubra a corrida e as taxas.</li>
              <li><strong>Coleta de resíduos (caçamba ESG).</strong> Na coleta, a loja paga o frete à plataforma, que paga o transportador depois da validação do PIN no destino.</li>
            </ol>
          </Section>

          <hr className="border-zinc-800" />

          <Section icon={<RotateCcw className="text-purple-400" size={18} />} title="4. Cancelamento e estorno">
            <ul className="list-disc pl-5 space-y-1">
              <li>Pix não pago em 60 minutos: a cobrança e o pedido são cancelados automaticamente.</li>
              <li>Cliente: pode cancelar até a loja iniciar o preparo. Loja: até o pedido estar pronto, antes da retirada. Em rota ou entregue: apenas via suporte/administração.</li>
              <li>O estorno é feito pelo Asaas para a conta de origem do Pix. No estorno total, o split da comissão da plataforma é desfeito junto. Eventual diferença relativa à tarifa Pix não devolvida pelo Asaas é tratada conforme a regra vigente da plataforma (coberta pela plataforma ou pelo vendedor), garantindo a devolução integral ao cliente. Pix pago depois do cancelamento é estornado automaticamente.</li>
              <li>Corrida interrompida (entregador retirou, mas não conseguiu entregar): o suporte analisa e decide o valor devido ao entregador.</li>
            </ul>
          </Section>

          <hr className="border-zinc-800" />

          <Section icon={<Banknote className="text-purple-400" size={18} />} title="5. Saques e Contas Vinculadas (mesmo CPF/CNPJ)">
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Mesma titularidade (Resoluções BCB nº 1/2020 e nº 80/2021):</strong> cada parceiro saca da própria conta Asaas exclusivamente para uma chave Pix de <strong>CPF ou CNPJ do mesmo titular</strong> cadastrado.</li>
              <li><strong>Valor mínimo, limite e tarifa:</strong> há valor mínimo de saque (padrão R$ 20,00) e limite de um saque em andamento por vez em cada conta de recebimento. Enquanto a subconta estiver dentro da franquia mensal gratuita de transferências Pix do Asaas, a tarifa de saque é R$ 0,00; após excedida a franquia, a tarifa Pix vigente do Asaas é descontada do valor enviado.</li>
              <li><strong>Aprovação e retenção preventiva:</strong> o saque é aprovado pelo administrador (ou automaticamente, se ativado) e só é dado como pago quando o Asaas confirma. Alterações sensíveis de dados bancários, chave Pix ou documento podem acionar suspensão temporária de saques até validação pela equipe de suporte.</li>
              <li><strong>Contas Vinculadas (mesmo CPF/CNPJ):</strong> o Asaas permite apenas uma subconta por CPF/CNPJ. Caso o titular crie mais de uma conta no AçaíFood com e-mails distintos (por exemplo, mais de uma loja, ou loja e motoboy), a conta secundária pode ser vinculada à conta principal mediante aprovação. Contas vinculadas compartilham a mesma conta de recebimento e saldo único, dividem o limite de um saque aberto por vez, exibem o nome do titular do CPF/CNPJ no Pix e só permitem saque pela conta vinculada mediante liberação expressa da conta principal (que pode desvincular quando não houver pedido, corrida ou saque em andamento).</li>
            </ul>
          </Section>

          <hr className="border-zinc-800" />

          <Section icon={<Star className="text-purple-400" size={18} />} title="6. Indicação de Motoristas, Entrega Própria e Avaliações">
            <ul className="list-disc pl-5 space-y-1.5">
              <li><strong>Preferência de chamada (quando ativa na cidade):</strong> lojas e fornecedores podem convidar motoristas autônomos por link e escolher por fluxo (B2C, B2B ou Coleta) entre <em>Aberto a todos do app</em>, <em>Priorizar meus indicados</em> (janela inicial exclusiva configurada na praça) ou <em>Só meus indicados</em>. A indicação é mera preferência operacional de roteamento e <strong>não gera exclusividade, subordinação, horário obrigatório, punição por recusa nem vínculo empregatício</strong>. Qualquer das partes pode encerrar a indicação a qualquer momento, sem multa. No modo <em>Só meus indicados</em>, pode aplicar-se comissão diferenciada sobre o frete conforme a tabela da cidade.</li>
              <li><strong>Entrega por conta própria:</strong> nos fluxos B2C e B2B, se um pedido em <em>Só meus indicados</em> aguardar aceite além do tempo de alerta da cidade, o vendedor pode abri-lo para todos do app, aguardar mais ou assumir a <strong>entrega por conta própria</strong>, responsabilizando-se integralmente pelo transporte e pela coleta do PIN de 4 dígitos junto ao destinatário e mantendo o valor líquido do frete na sua conta.</li>
              <li><strong>Avaliações (1 a 5 estrelas):</strong> após a conclusão do pedido, as partes podem avaliar-se mutuamente com nota de 1 a 5 estrelas e comentário opcional de até 280 caracteres, dentro do prazo configurado (padrão de 7 dias). É proibido publicar telefones, e-mails, CPF/CNPJ, chaves Pix, endereços ou ofensas nos comentários. Avaliações denunciadas podem ser mantidas visíveis ou ocultadas pela administração com registro em auditoria. As avaliações têm caráter informativo e não geram bloqueio automático de contas.</li>
            </ul>
          </Section>

          <hr className="border-zinc-800" />

          <Section icon={<Handshake className="text-purple-400" size={18} />} title="7. Programa de Parceiros Afiliados">
            <p>O ingresso como Parceiro Afiliado ocorre exclusivamente por convite nominal e depende de aceite do <strong>Termo de Ciência e Parceria Comercial</strong> dinâmico, que espelha o percentual, a base de cálculo, eventuais bônus de ativação e a vigência (contada a partir da data de início/ativação da parceria).</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>A parceria é mercantil e autônoma, sem vínculo empregatício. As comissões e bônus saem exclusivamente da receita de intermediação da plataforma, sem descontar de lojas ou entregadores.</li>
              <li>Cadastros inativos não geram crédito: comissões e bônus só são creditados após pedidos pagos e concluídos fisicamente com validação do PIN de 4 dígitos.</li>
              <li>Saques de afiliados respeitam o valor mínimo configurado (padrão R$ 20,00), limite de um saque em andamento por vez e envio exclusivo para a chave Pix cadastrada de mesma titularidade (CPF ou CNPJ). Práticas de SPAM, auto-indicação ou fraude implicam cancelamento da parceria e perda de saldos ilegítimos.</li>
            </ul>
          </Section>

          <hr className="border-zinc-800" />

          <Section icon={<Bike className="text-purple-400" size={18} />} title="8. Responsabilidades, Localização e Operação">
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Lojas, batedeiras e fornecedores:</strong> qualidade, higiene, embalagem e normas sanitárias dos produtos; emissão dos documentos fiscais da venda e do frete; dados verdadeiros no cadastro; confirmação presencial da localização GPS fixa do estabelecimento.</li>
              <li><strong>Entregadores e caminhoneiros:</strong> autônomos, sem vínculo empregatício com o AçaíFood ou com as lojas; responsáveis pelo veículo, pela CNH e pelas leis de trânsito; navegação externa sob sua responsabilidade.</li>
              <li><strong>Clientes:</strong> informar endereço ou ponto de referência corretos e fornecer o PIN de entrega <strong>somente depois de receber o pedido em mãos</strong>.</li>
              <li><strong>AçaíFood:</strong> manter a plataforma, calcular valores, cobrar a comissão e emitir os documentos fiscais da sua comissão. Para manutenção, segurança ou contingência operacional, a plataforma pode pausar temporariamente novos pedidos ou operações, preservando pedidos já em andamento sempre que possível.</li>
            </ul>
            <p>Suporte pelo chat integrado no app ou pelo e-mail <strong className="text-purple-300">appsolutions76@gmail.com</strong>. Reclamações sobre serviços financeiros são encaminhadas ao Asaas. Dados pessoais: ver a <Link href="/politica-de-privacidade" className="underline text-purple-300">Política de Privacidade</Link>. Quando estes termos mudam, o app pede novo aceite. Foro e legislação: leis brasileiras, Marco Civil da Internet e Código de Defesa do Consumidor.</p>
          </Section>

          <hr className="border-zinc-800" />

          <Section icon={<KeyRound className="text-purple-400" size={18} />} title="9. Consentimento para chave Pix aleatória (parceiros)">
            <p>O parceiro autoriza a criação de uma chave Pix aleatória (EVP) na sua conta Asaas, usada para receber os Pix dos clientes nos pedidos em que ele é o vendedor e as transferências automáticas da plataforma (por exemplo, o pagamento das corridas). A chave pode ser excluída a pedido, pelo suporte do AçaíFood ou do Asaas.</p>
          </Section>

          <hr className="border-zinc-800" />

          <Section icon={<ShieldCheck className="text-purple-400" size={18} />} title="10. Mandato de abertura e movimentação da subconta Asaas (parceiros)">
            <p>O parceiro (Outorgante) nomeia a <strong>Eletromecânica Baia Ltda (CNPJ 42.035.623/0001-40)</strong> sua procuradora perante o Asaas, <strong>exclusivamente para as operações do AçaíFood</strong>, com poderes para:</p>
            <ol className="list-decimal pl-5 space-y-1">
              <li>abrir a subconta em nome do Outorgante e enviar os dados e documentos cadastrais (KYC);</li>
              <li>configurar a subconta para receber (chave Pix aleatória e notificações automáticas);</li>
              <li>emitir cobranças Pix em nome do Outorgante (loja, fornecedor ou ponto de coleta) para os pedidos do app, com split automático da comissão da plataforma;</li>
              <li>depois do PIN de entrega, transferir automaticamente da subconta do Outorgante (loja ou fornecedor) para a subconta do entregador que concluiu a entrega o valor líquido da corrida calculado pelo app;</li>
              <li>manter reservados no saldo do Outorgante os valores de pedidos pagos não entregues e de corridas a pagar;</li>
              <li>estornar ao cliente cobranças de pedidos cancelados, conforme estes Termos;</li>
              <li>consultar saldos, extratos e movimentações ligados à plataforma;</li>
              <li>executar os saques solicitados pelo Outorgante (ou automáticos, se ativados) somente para chave Pix ou conta do mesmo CPF/CNPJ;</li>
              <li>vincular contas adicionais no AçaíFood pertencentes ao mesmo CPF/CNPJ do Outorgante à mesma subconta de recebimento, mediante autorização expressa da conta principal.</li>
            </ol>
            <p>A Eletromecânica Baia não pode transferir valores do Outorgante para terceiros fora dessas hipóteses, nem se apropriar de valores. A subconta é do Outorgante. O mandato termina com o encerramento do cadastro e da subconta.</p>
          </Section>
        </div>

        <div className="text-center text-xs text-zinc-300 pb-8 space-y-3 font-medium">
          <p>© 2026 AçaíFood • AppSolutions76 • Eletromecânica Baia Ltda.</p>
          <AsaasPartnerBadge variant="footer" />
        </div>
      </div>
    </div>
  );
}
