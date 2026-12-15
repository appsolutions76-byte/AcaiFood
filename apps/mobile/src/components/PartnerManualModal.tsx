"use client";

import React, { useState } from "react";
import { X, BookOpen, ShoppingBag, Store, Factory, Bike, Truck, ShieldCheck, MapPin, QrCode, MessageSquare, Printer, DollarSign, FileText, Headphones, Users, Share2, Sparkles, TrendingUp } from "lucide-react";

export type PartnerRole = 'batedeira' | 'fornecedor' | 'motoboy' | 'caminhao' | 'afiliado' | 'login';

interface PartnerManualModalProps {
  isOpen: boolean;
  onClose: () => void;
  role: PartnerRole;
}

// ===================== CLIENTE (CONSUMIDOR) =====================
function ManualCliente() {
  const [tab, setTab] = useState<'comprar' | 'complementos' | 'endereco' | 'pix' | 'rastreio_pin' | 'comprovante'>('comprar');

  return (
    <div className="space-y-4 text-sm">
      <div className="flex gap-2 flex-wrap">
        {[
          ['comprar', '🛒 Como Comprar'],
          ['complementos', '🍽️ Açaí & Complementos'],
          ['endereco', '📍 Endereço & GPS'],
          ['pix', '💳 Pix & Estorno'],
          ['rastreio_pin', '🔐 Rastreio, Chat & PIN'],
          ['comprovante', '📄 Comprovante & Suporte']
        ].map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k as any)}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs transition ${
              tab === k
                ? 'bg-purple-600 text-white'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-purple-100'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === 'comprar' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <ShoppingBag size={16} className="text-purple-600" /> Passo a Passo de Compra no Marketplace
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
            <p>1. 🏙️ <strong>Seleção de Cidade</strong>: O app exibe as batedeiras e lojas da sua cidade. Certifique-se de que sua praça/município está correto no topo da tela.</p>
            <p>2. 📍 <strong>Localização & Raio de Atendimento</strong>: O app calcula a distância exata em km entre você e cada batedeira por GPS pelas ruas da cidade. Peça de lojas próximas para receber seu açaí mais rápido e com menor taxa de frete!</p>
            <p>3. 🔍 <strong>Busca & Filtros Inteligentes</strong>: Mesmo com centenas de lojas cadastradas, encontre rapidamente o que procura:</p>
            <ul className="pl-4 space-y-1 list-disc text-zinc-600 dark:text-zinc-400">
              <li><strong>📍 Mais Próximas</strong>: Ordena as batedeiras por proximidade GPS do seu local.</li>
              <li><strong>🟢 Abertas Agora</strong>: Mostra apenas estabelecimentos disponíveis no momento.</li>
              <li><strong>⚡ Frete Promocional</strong>: Lojas com taxa de entrega reduzida ou subsidiada pela casa.</li>
              <li><strong>🥣 Açaí Grosso / Branco / Menor Preço</strong>: Filtra na hora pelo padrão de polpa ou melhor valor.</li>
              <li><strong>🔎 Barra de Busca</strong>: Digite o nome da loja, bairro ou produto desejado.</li>
            </ul>
            <p>4. 🏪 <strong>Escolha a Loja</strong>: Toque em <em>"Ver Cardápio & Pedir"</em> para abrir a vitrine oficial do estabelecimento.</p>
            <p>5. 🛍️ <strong>Monte seu Pedido</strong>: Escolha seu açaí favorito, refeições, bebidas e adicionais.</p>
          </div>
          <div className="bg-purple-50 dark:bg-purple-950/40 p-3 rounded-xl border border-purple-200 dark:border-purple-800 text-xs">
            <p className="font-bold text-purple-900 dark:text-purple-300">💡 Dica de Economia:</p>
            <p className="text-purple-800 dark:text-purple-300 mt-1">Lojas com <strong>Frete Promocional / Subsidiado</strong> assumem parte ou 100% da taxa de entrega para você economizar no pedido!</p>
          </div>
        </div>
      )}

      {tab === 'complementos' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <ShoppingBag size={16} className="text-purple-600" /> Os 5 Tipos de Açaí & Complementos de Pratos
          </h4>

          {/* 5 Tipos de Açaí */}
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2">
            <p className="font-bold text-purple-900 dark:text-purple-300 text-sm">🥣 Os 5 Tipos Oficiais de Açaí:</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
              <div className="p-2.5 rounded-lg border border-purple-200 dark:border-purple-900/60 bg-purple-50/50 dark:bg-purple-950/30">
                <span className="font-bold text-purple-900 dark:text-purple-300">🍇 Açaí Popular (1L)</span>
                <p className="text-zinc-600 dark:text-zinc-400 text-[11px] mt-0.5">Leve, refrescante e acessível para o dia a dia.</p>
              </div>
              <div className="p-2.5 rounded-lg border border-purple-200 dark:border-purple-900/60 bg-purple-50/50 dark:bg-purple-950/30">
                <span className="font-bold text-purple-900 dark:text-purple-300">🍇 Açaí Médio (1L)</span>
                <p className="text-zinc-600 dark:text-zinc-400 text-[11px] mt-0.5">O clássico equilíbrio paraense. Textura padrão de alta aceitação.</p>
              </div>
              <div className="p-2.5 rounded-lg border border-purple-200 dark:border-purple-900/60 bg-purple-50/50 dark:bg-purple-950/30">
                <span className="font-bold text-purple-900 dark:text-purple-300">🍇 Açaí Grosso (1L)</span>
                <p className="text-zinc-600 dark:text-zinc-400 text-[11px] mt-0.5">Polpa densa, encorpada e super concentrada para quem ama açaí raiz.</p>
              </div>
              <div className="p-2.5 rounded-lg border border-purple-200 dark:border-purple-900/60 bg-purple-50/50 dark:bg-purple-950/30">
                <span className="font-bold text-purple-900 dark:text-purple-300">🥥 Açaí Branco (1L)</span>
                <p className="text-zinc-600 dark:text-zinc-400 text-[11px] mt-0.5">Raridade amazônica. Frutos verdes com sabor suave, fino e amanteigado.</p>
              </div>
              <div className="sm:col-span-2 p-2.5 rounded-lg border border-teal-200 dark:border-teal-900/60 bg-teal-50/60 dark:bg-teal-950/30">
                <span className="font-bold text-teal-800 dark:text-teal-300 flex items-center gap-1">❄️ Açaí Congelado para Viagem (1L)</span>
                <p className="text-zinc-600 dark:text-zinc-400 text-[11px] mt-0.5">
                  Especial para transporte e viagens de longa distância. Já embalado e ultra-congelado para chegar intacto e gelado ao seu destino final, sem necessitar de personalização.
                </p>
              </div>
            </div>
          </div>

          {/* Complementos e Pratos */}
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
            <p className="font-bold text-zinc-900 dark:text-white text-sm">🍽️ Como Escolher Opções e Acompanhamentos de Pratos:</p>
            <p>Em pratos executivos, churrascos e refeições, os produtos exibem o selo <strong>🍽️ Opções</strong>. Ao clicar em <strong>🛒 + (Adicionar)</strong>, abre a janela <em>"Personalize seu Prato"</em>:</p>
            <div className="space-y-2 pl-2 border-l-2 border-purple-500">
              <p>🥩 <strong>1. Ponto da Carne</strong>: Selecione seu ponto preferido (<em>Ao ponto</em>, <em>Bem assado</em> ou <em>Mal passado</em>).</p>
              <p>🍚 <strong>2. Acompanhamentos</strong>: Marque os itens desejados respeitando o limite máximo configurado pela loja (ex: até 2 entre <em>Arroz branco</em>, <em>Baião de dois</em>, <em>Salada de maionese</em>, <em>Farofa crocante</em> ou <em>Vinagrete</em>).</p>
              <p>✍️ <strong>3. Observações Especiais</strong>: Escreva instruções pontuais para a cozinha (ex: <em>"sem cebola"</em>, <em>"vinagrete em potinho separado"</em>).</p>
              <p>🏷️ <strong>4. Variedades & Marcas</strong>: Em produtos com diferentes opções de marca (como cervejas, refrigerantes ou farinhas), você escolhe a marca desejada no mesmo momento.</p>
            </div>
            <p className="text-zinc-600 dark:text-zinc-400 mt-1">
              Todas as escolhas aparecem detalhadas na sua sacola, no comprovante e saem impressas diretamente na comanda da cozinha do restaurante!
            </p>
          </div>
        </div>
      )}

      {tab === 'endereco' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <MapPin size={16} className="text-purple-600" /> 3 Opções Flexíveis de Entrega
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
            <p>No momento de fechar o pedido, escolha o modo mais conveniente para sua localização:</p>
            <div className="space-y-2 pl-1">
              <p>🏠 <strong>1. Endereço do Perfil</strong>: Utiliza o endereço cadastrado na sua conta com rua, número e bairro.</p>
              <p>🛰️ <strong>2. GPS ao Vivo (Localização Atual)</strong>: Captura suas coordenadas geográficas exatas com precisão métrica. Ideal para quando você estiver na casa de amigos ou na rua.</p>
              <p>📍 <strong>3. Ponto de Encontro com Referência</strong>: Ideal para entregas em portos, trapiches, praças ou feiras. Digite um ponto de referência claro (ex: <em>"Porto do Açaí, portão 2, perto do quiosque azul"</em>) para que o motoboy o encontre rapidamente.</p>
            </div>
          </div>
        </div>
      )}

      {tab === 'pix' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <QrCode size={16} className="text-purple-600" /> Pagamento Pix Instantâneo & Estorno
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
            <p>1. ⚡ <strong>Aprovação Automática</strong>: Ao finalizar, o app gera o <strong>QR Code Pix</strong> e a chave <strong>Pix Copia e Cola</strong> oficial do Asaas.</p>
            <p>2. 📱 <strong>Pague no seu Banco</strong>: Abra o aplicativo do seu banco, escolha Pix Copia e Cola, cole o código e confirme. O recebedor que aparece no banco é <strong>a própria loja</strong> que vendeu (conta Asaas da loja — ou o titular do CPF/CNPJ em contas vinculadas). A comissão do AçaíFood é separada automaticamente pelo Asaas no mesmo Pix.</p>
            <p>⏳ <strong>Validade</strong>: O Pix vale por 60 minutos. Se não for pago nesse prazo, o pedido é cancelado sozinho.</p>
            <p>3. ⏱️ <strong>Confirmação em Segundos</strong>: A validação ocorre em tempo real via Webhook Asaas e Supabase Realtime.</p>
            <p>4. ↩️ <strong>Garantia de Estorno Pix Automático (Refund)</strong>: Se a batedeira não puder atender ou se você cancelar antes do preparo, <strong>100% do valor é estornado pelo Asaas para a conta de onde saiu o Pix</strong>. Você pode cancelar até a loja iniciar o preparo; depois disso, fale com o suporte.</p>
          </div>
        </div>
      )}

      {tab === 'rastreio_pin' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <ShieldCheck size={16} className="text-purple-600" /> Rastreamento, Chat e PIN de Segurança
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
            <p>🗺️ <strong>Rastreamento em Tempo Real</strong>: Acompanhe no mapa interativo o trajeto real pelas ruas da cidade (linhas coloridas OSRM) e o motoboy em deslocamento ao vivo. Cada pedido exibe também um <strong>número curto de 4 dígitos</strong> por loja para facilitar a conferência.</p>
            <p>🔔 <strong>Avisos Push (App Fechado)</strong>: Ative as notificações do aparelho para ser avisado quando o pedido sair para entrega ou chegar, mesmo com o aplicativo fechado.</p>
            <p>💬 <strong>Chat Integrado no Pedido</strong>: Converse diretamente com a batedeira ou com o motoboy. Há também atalho direto para discar ou abrir WhatsApp. Após concluir, avalie a loja e o entregador com 1 a 5 estrelas (quando ativo na cidade).</p>
            <p className="font-bold text-purple-900 dark:text-purple-300">🔐 Regra de Ouro do PIN de 4 Dígitos:</p>
            <div className="bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 space-y-1.5">
              <p>• O <strong>PIN de 4 dígitos</strong> aparece em destaque no card do seu pedido.</p>
              <p>• <strong>IMPORTANTE:</strong> Somente dite o código PIN para o motoboy <strong>após receber o seu pedido em mãos</strong>.</p>
              <p>• <strong>NUNCA passe o PIN por WhatsApp ou ligação:</strong> A digitação desse PIN pelo motoboy no aplicativo dele é a comprovação legal de que a entrega foi concluída fisicamente e dispara o pagamento da corrida. Se ditar antes de receber, você confirma uma entrega que ainda não aconteceu.</p>
            </div>
          </div>
        </div>
      )}

      {tab === 'comprovante' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <FileText size={16} className="text-purple-600" /> Comprovante Oficial Asaas & Suporte ao Vivo
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
            <p>📄 <strong>Comprovante com Logomarca Asaas</strong>: Em qualquer pedido pago ou histórico, clique no botão <strong>"📄 Comprovante Asaas"</strong> para abrir o documento oficial contendo:</p>
            <ul className="pl-4 space-y-1 list-disc text-zinc-600 dark:text-zinc-400">
              <li>Selo e logomarca oficial do <strong>Asaas Gestão Financeira Instituição de Pagamento S.A.</strong></li>
              <li>ID da transação e o favorecido: a loja vendedora (conta Asaas da loja)</li>
              <li>Detalhamento de produtos, frete, estabelecimento e data/hora</li>
              <li>Botão para <strong>Imprimir / Salvar em PDF</strong> ou cupom térmico</li>
            </ul>
            <p>🎧 <strong>Suporte em Tempo Real</strong>: Toque no botão flutuante de atendimento para abrir o <strong>Chat de Suporte ao Vivo</strong> com analistas e administradores da plataforma.</p>
          </div>
        </div>
      )}
    </div>
  );
}

// ===================== BATEDEIRA =====================
function ManualBatedeira() {
  const [tab, setTab] = useState<'operacao' | 'cardapio' | 'impressao' | 'b2b' | 'financeiro'>('operacao');
  return (
    <div className="space-y-4 text-sm">
      <div className="flex gap-2 flex-wrap">
        {[
          ['operacao','📦 Operação B2C & Radar'],
          ['cardapio','🍽️ Cardápio & Opções de Pratos'],
          ['impressao','🖨️ Impressão Térmica & PIN Balcão'],
          ['b2b','🏭 Abastecimento B2B & Coleta'],
          ['financeiro','💰 Financeiro, Saques & Asaas']
        ].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k as any)}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs transition ${tab === k ? 'bg-purple-600 text-white' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-purple-100'}`}
          >{l}</button>
        ))}
      </div>

      {tab === 'operacao' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <Store size={16} className="text-purple-600" /> Operação de Vendas B2C & Fluxo do Radar
          </h4>

          {/* ALERTA DE STATUS ONLINE & ASAAS */}
          <div className="bg-amber-50 dark:bg-amber-950/40 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800 text-xs space-y-1.5">
            <p className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5 text-sm">
              <ShieldCheck size={16} className="text-amber-600" /> 🚦 Regra Obrigatória para Ficar Online: Aprovação Asaas
            </p>
            <p className="text-amber-800 dark:text-amber-300">
              Para ligar a chave <strong>"Loja Aberta (Online)"</strong> e receber pedidos dos clientes, sua subconta bancária no <strong>Asaas</strong> precisa estar com status <strong>Aprovada</strong>.
            </p>
            <p className="text-zinc-600 dark:text-zinc-400">
              Se o seu cadastro estiver com documentos pendentes (RG/CNH ou selfie) ou em análise pelo banco, o sistema manterá o estabelecimento em <strong>Offline (Incompleto)</strong> para segurança jurídica e financeira da sua empresa. Acompanhe pelo cartão <em>"Minha conta Asaas"</em> no topo do seu painel e envie as fotos solicitadas.
            </p>
          </div>

          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
            <p>1. 🔔 <strong>Chegada de Pedido & Avisos Push</strong>: O pedido chega com <strong>código de 4 dígitos por batedeira</strong>, status <strong>Pagamento Confirmado (Pix Pago)</strong>, alerta sonoro e <strong>notificação Push mesmo com o app fechado</strong> (ative as notificações no navegador/celular).</p>
            <p>2. 👨‍🍳 <strong>Aceitar e Preparar</strong>: Clique em <em>Aceitar e Preparar</em>. O pedido passa para o status <code>preparo</code>.</p>
            <p>3. 🔑 <strong>PIN de Balcão (Retirada Segura)</strong>: A comanda e o app geram o PIN de Balcão da loja. Ao entregar o pacote ao motoboy, confirme este código.</p>
            <p>4. 🏍️ <strong>Acionamento sob Demanda (Chamar Moto)</strong>: Quando o açaí e os pratos estiverem embalados e prontos, clique em <strong>"Chamar Moto"</strong>. O pedido entra no radar dos entregadores disponíveis da praça.</p>
            <p>5. 📍 <strong>Localização Fixa Confirmada no Mapa</strong>: No cartão de confirmação de GPS do seu painel, capture e confirme o pino estando <strong>fisicamente no estabelecimento</strong>. Essa posição fixa é usada para calcular distâncias reais dos clientes e traçar a rota do motoboy no Google Maps.</p>
            <p>6. 💬 <strong>Chat Integrado & Suporte</strong>: Comunique-se com o cliente/motoboy pelo chat do pedido ou acione o suporte central.</p>
            <p>7. ↩️ <strong>Cancelamento com Estorno</strong>: Você pode recusar ou cancelar até o pedido ficar pronto (antes da retirada). O Asaas devolve 100% ao cliente a partir da sua conta, e o split da comissão do app volta junto.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="bg-purple-50 dark:bg-purple-950/40 p-3 rounded-xl border border-purple-200 dark:border-purple-800">
              <p className="font-bold text-purple-900 dark:text-purple-300">💡 Gestão de Frete Promocional:</p>
              <p className="text-purple-800 dark:text-purple-300 mt-1">Na aba <em>Cardápio & Preços</em>, configure o <strong>Subsídio de Frete</strong> (de 0% a 100%): a parte subsidiada sai do seu valor de venda para atrair mais clientes na sua região.</p>
            </div>
            <div className="bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800">
              <p className="font-bold text-emerald-900 dark:text-emerald-300">✨ Cota Grátis vs Taxa de Ativação:</p>
              <p className="text-emerald-800 dark:text-emerald-300 mt-1">Lojas dentro da <strong>Cota Grátis de Fundadores</strong> da sua cidade têm ativação 100% isenta (vaga reservada na abertura da subconta e gravada na aprovação Asaas). Esgotadas as vagas da categoria/cidade, aplica-se taxa única via Pix (padrão R$ 15,00, configurável por cidade).</p>
            </div>
          </div>
        </div>
      )}

      {tab === 'cardapio' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <Store size={16} className="text-purple-600" /> Cardápio dos 5 Açaís & Personalização de Pratos
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-3">
            <div>
              <p className="font-bold text-purple-900 dark:text-purple-300 text-sm">🥣 1. Tabela dos 5 Tipos Oficiais de Açaí (Por Litro):</p>
              <p className="text-zinc-600 dark:text-zinc-400 mt-1">
                Na aba <em>Cardápio & Preços</em>, você ativa/desativa com 1 clique e define o preço por litro (R$/L) dos 5 padrões:
              </p>
              <ul className="pl-4 mt-1.5 space-y-1 list-disc text-zinc-600 dark:text-zinc-400">
                <li><strong>Popular</strong>: Opção mais econômica e fluida.</li>
                <li><strong>Médio</strong>: O equilíbrio clássico do açaí paraense batido no dia.</li>
                <li><strong>Grosso</strong>: Polpa concentrada e de alta viscosidade.</li>
                <li><strong>Branco</strong>: Fruto verde especial de sabor amanteigado.</li>
                <li><strong>❄️ Congelado (P/ Viagem)</strong>: Tipo especial pronto e ultra-congelado para transporte de longa distância, sem necessidade de complementos.</li>
              </ul>
            </div>

            <div className="border-t border-zinc-200 dark:border-zinc-800 pt-3">
              <p className="font-bold text-purple-900 dark:text-purple-300 text-sm">🍽️ 2. Pratos Extras & Complementos (Churrasco, Carnes, Peixes):</p>
              <p className="text-zinc-600 dark:text-zinc-400 mt-1">
                Na seção <em>"📦 PRODUTOS EXTRAS & CARDÁPIO COMPLETO"</em>, cadastre suas refeições com complementos:
              </p>
              <div className="space-y-2 mt-2 pl-2 border-l-2 border-purple-500">
                <p>⚡ <strong>Atalho Modelo Churrasco</strong>: Ao clicar em <em>"⚡ Modelo Churrasco"</em> no modal de edição, o app já cria automaticamente:</p>
                <ul className="pl-4 space-y-0.5 list-disc text-zinc-500 dark:text-zinc-400">
                  <li><strong>Ponto da Carne</strong> (Obrigatório, Escolha 1): <em>Ao ponto, Bem assado, Mal passado</em>.</li>
                  <li><strong>Acompanhamentos</strong> (Opcional, Até 2 escolhas): <em>Arroz branco, Baião de dois, Salada de maionese, Vinagrete, Farofa crocante</em>.</li>
                </ul>
                <p>➕ <strong>Criação de Grupos Livres</strong>: Use o botão <em>"+ Grupo"</em> para criar opções exclusivas do seu restaurante, definindo:</p>
                <ul className="pl-4 space-y-0.5 list-disc text-zinc-500 dark:text-zinc-400">
                  <li>Se a seleção é obrigatória ou opcional.</li>
                  <li>Limite máximo de itens que o cliente pode marcar.</li>
                  <li>Preço adicional para cada opção (ex: + R$ 3,00) ou sem custo extra (+ R$ 0,00).</li>
                </ul>
                <p>🤖 <strong>Anexo Inteligente</strong>: Ao cadastrar um produto novo com nomes como "churrasco", "maminha" ou "picanha", o sistema já anexa o modelo de acompanhamentos para você economizar tempo!</p>
                <p>🏷️ <strong>Variedade de Marcas</strong>: Para produtos com diversas marcas (ex: cerveja lata, refrigerantes, águas, farinhas), crie um grupo de opções de marcas para que o cliente selecione a de sua preferência na hora da compra.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'impressao' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <Printer size={16} className="text-purple-600" /> Impressão Térmica de Comandas & PIN
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2">
            <p>1. 🖨️ <strong>Conexão da Impressora</strong>: Suporte automático a impressoras térmicas padrão de <strong>58mm e 80mm</strong> (USB/Rede/Windows e <strong>Bluetooth ESC/POS via Web Bluetooth</strong> no Chrome/Android).</p>
            <p>2. 🔄 <strong>Modo de Disparo</strong>: Escolha entre <em>Impressão Automática</em> (ao aceitar o pedido) ou <em>Impressão Manual</em> pelo botão do card.</p>
            <p>3. 📄 <strong>Vias de Comanda</strong>: Imprima a <em>VIA 1 (Cozinha/Preparo)</em> e a <em>VIA 2 (Entrega/Motoboy)</em>.</p>
            <p>4. 📋 <strong>Elementos Oficiais no Cupom</strong>:</p>
            <ul className="pl-4 space-y-1 list-disc text-zinc-600 dark:text-zinc-400">
              <li>Nome do Cliente, Telefone e Endereço com Ponto de Referência</li>
              <li>Itens detalhados com <strong>Ponto da Carne, Acompanhamentos e Observações da Cozinha</strong> com recuo especial</li>
              <li>Valor total pago via Pix dinâmico Asaas</li>
              <li><strong>🔑 PIN DE RETIRADA (BALCÃO)</strong> em destaque no cupom</li>
              <li>Identificação oficial: <strong>[ PAGAMENTO PROCESSADO VIA ASAAS ]</strong></li>
            </ul>
          </div>
        </div>
      )}

      {tab === 'b2b' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <Factory size={16} className="text-purple-600" /> Abastecimento B2B e Coleta de Caroço
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2">
            <p>1. Na aba <strong>🛒 Abastecimento B2B</strong>, visualize produtores e fornecedores da sua região.</p>
            <p>2. Escolha o lote (latas, sacas, paneiros de frutos) e pague com Pix dinâmico Asaas.</p>
            <p>3. O fornecedor prepara a carga e despacha um Caminhão para entrega.</p>
            <p>4. 🔑 <strong>PIN B2B</strong>: Na entrega das latas, confira o produto e forneça o seu <strong>PIN de 4 dígitos</strong> ao caminhoneiro para concluir o recebimento.</p>
          </div>
          <div className="bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-200 dark:border-amber-800 text-xs space-y-1">
            <p className="font-bold text-amber-900 dark:text-amber-300">🚛 Solicitação de Caçamba (Coleta de Caroço ESG):</p>
            <p className="text-amber-700 dark:text-amber-300">Solicite caçambas para descarte sustentável de caroços até os Ecopontos e Usinas credenciadas da cidade. O caroço vai para usinas de biomassa/adubo e <strong>não retorna ao produtor</strong>.</p>
          </div>
        </div>
      )}

      {tab === 'financeiro' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <DollarSign size={16} className="text-purple-600" /> Recebimento Líquido, Subcontas Asaas & Saques Pix
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
            <p>• <strong>Você recebe na hora do Pix</strong>: O cliente paga direto na <strong>sua conta Asaas</strong>. No mesmo Pix, o Asaas separa a comissão do AçaíFood (percentual sobre a venda e sobre o frete, definidos por cidade). Venda + frete ficam com você.</p>
            <p>• <strong>Valor reservado</strong>: Enquanto o pedido não é entregue, o valor fica <strong>reservado</strong> na sua conta (para um eventual estorno). Depois da entrega ele vira saldo livre.</p>
            <p>• <strong>Pagamento da corrida (automático)</strong>: Quando o motoboy digita o PIN do cliente, o app transfere o valor da corrida da sua conta para a conta dele. Você não precisa fazer nada. Corridas ainda não pagas também ficam reservadas.</p>
            <div className="bg-purple-50 dark:bg-purple-950/40 p-3 rounded-xl border border-purple-200 dark:border-purple-800 space-y-1.5">
              <p><strong>Exemplo:</strong> pedido de R$ 42,00 (venda R$ 36,00 + frete R$ 6,00). O Asaas separa a comissão do app, desconta a parte da tarifa Pix e o restante fica na sua conta. Após o PIN, a corrida vai para o motoboy. O que sobra é seu saldo livre para saque. Os valores de cada pedido aparecem no seu Financeiro.</p>
            </div>
            <p>• <strong>Saque & Franquia Asaas</strong>: Peça o saque na aba Financeiro. Ele sai da sua conta Asaas por Pix para uma chave <strong>CPF ou CNPJ do mesmo titular</strong>. O administrador aprova (ou é automático, se ativado), e o saque só aparece como pago quando o Asaas confirma. Dentro da franquia mensal gratuita de Pix da subconta Asaas a tarifa é <strong>R$ 0,00</strong>; após excedida, a tarifa vigente do Asaas é descontada do valor enviado. Limite de um saque em andamento por conta de recebimento. Alterações de dados bancários/chave Pix podem ativar bloqueio preventivo temporário até conferência do suporte.</p>
            <p>• <strong>Valor Mínimo de Saque</strong>: O valor mínimo configurado na plataforma é de R$ 20,00.</p>
          </div>
          <div className="bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs space-y-1.5">
            <p className="font-bold text-emerald-900 dark:text-emerald-300">🤝 Motoristas Indicados, Entrega Própria & Avaliações (quando ativos na sua cidade):</p>
            <p className="text-emerald-800 dark:text-emerald-300">
              • <strong>Convite por link:</strong> Na aba <em>Motoristas indicados</em>, gere links de convite para entregadores de sua confiança (B2C) ou operadores de caçamba (Coleta) e escolha como chamar (<em>Aberto a todos</em>, <em>Priorizar meus indicados</em> por alguns minutos ou <em>Só meus indicados</em>). A indicação é uma preferência de chamada e não gera exclusividade nem vínculo.<br/>
              • <strong>Entrega por conta própria:</strong> Se um pedido em <em>Só meus indicados</em> ficar aguardando motorista além do tempo da praça, você pode abrir o pedido para todos do app, aguardar mais ou assumir a <strong>entrega por conta própria</strong> (validando o PIN de 4 dígitos do cliente na entrega e mantendo o valor líquido do frete na sua conta).<br/>
              • <strong>Avaliações (1 a 5 estrelas):</strong> Após a conclusão do pedido, avalie o cliente e o entregador (e no B2B/Coleta, o fornecedor e o motorista) em até 7 dias.
            </p>
          </div>
          <div className="bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-200 dark:border-amber-800 text-xs space-y-1.5">
            <p className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
              🛡️ Mesma Titularidade Obrigatória (Resoluções BCB / Asaas):
            </p>
            <p className="text-amber-800 dark:text-amber-300">
              Conforme as <strong>Resoluções BCB nº 1/2020 e nº 80/2021 do Banco Central do Brasil</strong> e as normas de segurança do Asaas, todo saque é processado <strong>exclusivamente para a conta bancária do mesmo titular (mesmo CPF ou CNPJ)</strong> cadastrado na plataforma, impedindo qualquer desvio de valores.
            </p>
          </div>
          <ContasVinculadasInfo />
        </div>
      )}
    </div>
  );
}

// ===================== FORNECEDOR =====================
function ManualFornecedor() {
  const [tab, setTab] = useState<'catalogo' | 'despacho' | 'impressao' | 'financeiro'>('catalogo');

  return (
    <div className="space-y-4 text-sm">
      <div className="flex gap-2 flex-wrap">
        {[
          ['catalogo', '📦 Sacas & Catálogo B2B'],
          ['despacho', '🚛 Despacho & Chamar Caminhão'],
          ['impressao', '🖨️ Romaneio & Impressão'],
          ['financeiro', '💰 Split Asaas & Saques Pix']
        ].map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k as any)}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs transition ${
              tab === k
                ? 'bg-emerald-600 text-white'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-emerald-100 dark:hover:bg-zinc-700'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === 'catalogo' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <Factory size={16} className="text-emerald-600" /> Catálogo Atacadista de Sacas & Frutos
          </h4>

          {/* ALERTA DE SUBCONTA ASAAS */}
          <div className="bg-amber-50 dark:bg-amber-950/40 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800 text-xs space-y-1.5">
            <p className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5 text-sm">
              <ShieldCheck size={16} className="text-amber-600" /> 🚦 Aprovação Asaas Obrigatória para Vender no B2B
            </p>
            <p className="text-amber-800 dark:text-amber-300">
              Para que seus lotes de frutos apareçam disponíveis para compra pelas batedeiras, sua subconta bancária Asaas precisa estar <strong>Aprovada</strong>. Certifique-se de ter enviado os documentos solicitados no cartão <em>"Minha conta Asaas"</em>.
            </p>
          </div>

          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
            <p>1. 📦 <strong>Tabela de Sacas e Lotes</strong>: Na aba <em>Catálogo & Preços</em>, configure os tipos de frutos colhidos (Padrão, Chumbinho, BRS Pará, etc.), definindo:</p>
            <ul className="pl-4 space-y-1 list-disc text-zinc-600 dark:text-zinc-400">
              <li>Preço por saca (60kg) ou por lata/paneiro.</li>
              <li>Quantidade em estoque disponível para venda imediata.</li>
              <li>Status de disponibilidade ativa ou pausada.</li>
            </ul>
            <p>2. 🌿 <strong>Produtos & Insumos Extras</strong>: Você também pode cadastrar sacarias extras, gelo, aditivos autorizados e embalagens para as batedeiras.</p>
          </div>
          <div className="bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs space-y-1">
            <p className="font-bold text-emerald-900 dark:text-emerald-300">📌 Escopo do Fornecedor:</p>
            <p className="text-emerald-700 dark:text-emerald-300">O fornecedor atua exclusivamente na colheita e venda dos frutos frescos e <strong>não recebe caroços de volta</strong>. O caroço é recolhido por caçambas da batedeira para destinação ecológica.</p>
          </div>
        </div>
      )}

      {tab === 'despacho' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <Truck size={16} className="text-emerald-600" /> Pedidos B2B & Acionamento de Caminhão
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
            <p>1. 🔔 <strong>Alerta de Ordem de Compra & Push</strong>: Quando uma batedeira realiza o pagamento via Pix Asaas, seu painel avisa com sinal sonoro e <strong>notificação Push mesmo com o app fechado</strong>, e a ordem entra com status <code>pago</code>.</p>
            <p>2. 📍 <strong>Localização Fixa de Expedição</strong>: Confirme no cartão de GPS do painel a posição física do seu porto, feira ou armazém para cálculo exato do frete pesado e roteamento no Google Maps.</p>
            <p>3. 📦 <strong>Separar o Lote</strong>: Faça a pesagem e amarração das sacas no armazém ou porto.</p>
            <p>4. 🚛 <strong>Chamar Caminhão</strong>: Clique em <strong>"Chamar Caminhão"</strong> para lançar o chamado no radar dos caminhoneiros pesados disponíveis na sua praça.</p>
            <p>5. 💬 <strong>Comunicação em Tempo Real</strong>: Use o chat integrado para alinhar portão de embarque e doca com o caminhoneiro.</p>
            <p>6. 🔑 <strong>Entrega Concluída com PIN</strong>: A batedeira confere as sacas na descarga e informa seu PIN de 4 dígitos ao caminhoneiro. A entrega fecha no ato.</p>
          </div>
        </div>
      )}

      {tab === 'impressao' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <Printer size={16} className="text-emerald-600" /> Romaneio de Carga & Comanda Térmica
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2">
            <p>1. 📄 <strong>Romaneio de Expedição</strong>: Imprima o cupom térmico (58mm/80mm) para entregar ao caminhoneiro no momento do carregamento.</p>
            <p>2. 📋 <strong>Dados Inclusos no Documento</strong>:</p>
            <ul className="pl-4 space-y-1 list-disc text-zinc-600 dark:text-zinc-400">
              <li>Dados do Fornecedor e da Batedeira Compradora (Endereço, Contato e Responsável).</li>
              <li>Quantidade exata de sacas, peso estimado e valor total pago via Pix.</li>
              <li>Instruções de rota e identificação oficial do processamento Asaas.</li>
            </ul>
          </div>
        </div>
      )}

      {tab === 'financeiro' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <DollarSign size={16} className="text-emerald-600" /> Split Asaas, PIN B2B & Saques Pix
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
            <p>• <strong>Pix Direto na Conta</strong>: A batedeira compradora paga o Pix direto para a sua conta Asaas. A comissão da plataforma AçaíFood é retida no mesmo split automático.</p>
            <p>• <strong>Valor Reservado</strong>: O saldo fica reservado durante o transporte e se torna livre no momento em que a batedeira valida o PIN do caminhoneiro.</p>
            <p>• <strong>Pagamento do Frete Pesado</strong>: Logo após o PIN, o app transfere automaticamente o valor do frete para o caminhoneiro a partir da sua conta Asaas.</p>
            <p>• <strong>Saques por Pix</strong>: Solicite saques a qualquer momento para sua chave Pix (mesmo CPF ou CNPJ de cadastro, conforme normas do Banco Central). Dentro da franquia mensal gratuita do Asaas a tarifa de saque é R$ 0,00; após excedida, aplica-se a tarifa Pix vigente do Asaas.</p>
          </div>
          <div className="bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs space-y-1.5">
            <p className="font-bold text-emerald-900 dark:text-emerald-300">🤝 Caminhoneiros Indicados, Entrega Própria & Avaliações (quando ativos na sua cidade):</p>
            <p className="text-emerald-800 dark:text-emerald-300">
              • Na aba <em>Caminhoneiros indicados</em>, convide transportadores B2B por link/WhatsApp e escolha entre <em>Aberto a todos</em>, <em>Priorizar meus indicados</em> ou <em>Só meus indicados</em>.<br/>
              • Caso uma carga em <em>Só meus indicados</em> aguarde além do tempo da praça, você pode abrir o chamado para todos do app ou assumir a <strong>entrega por conta própria</strong>, validando o PIN de 4 dígitos da loja compradora na descarga.<br/>
              • Após a entrega concluída, avalie a loja compradora e o caminhoneiro com 1 a 5 estrelas.
            </p>
          </div>
          <ContasVinculadasInfo />
        </div>
      )}
    </div>
  );
}

// R51: mesma pessoa (mesmo CPF/CNPJ) com mais de uma conta no app
function ContasVinculadasInfo() {
  return (
    <div className="bg-purple-50 dark:bg-purple-950/40 p-3 rounded-xl border border-purple-200 dark:border-purple-800 text-xs space-y-1.5">
      <p className="font-bold text-purple-900 dark:text-purple-300">🔗 Várias contas com o mesmo CPF/CNPJ (contas vinculadas):</p>
      <p className="text-purple-800 dark:text-purple-300">
        • O Asaas permite <strong>uma conta de recebimento por CPF/CNPJ</strong>. Se você tem mais de uma conta no app com outro e-mail (por exemplo, duas lojas, ou loja e motoboy), a primeira que abriu a conta Asaas é a <strong>conta principal</strong>.<br/>
        • Ao abrir a conta de recebimento na segunda conta, o app envia um <strong>pedido de vínculo</strong>. Aprove na conta principal, no cartão <em>&quot;🔗 Contas vinculadas&quot;</em> do painel.<br/>
        • Depois de aprovada, a conta vinculada recebe vendas e corridas <strong>na mesma conta de recebimento</strong>. O saldo é um só para todas.<br/>
        • <strong>Saque:</strong> por padrão só a conta principal saca. A principal pode tocar em <em>&quot;Liberar saque&quot;</em> para a vinculada. Só um saque por vez em cada conta de recebimento.<br/>
        • A conta principal pode <em>Desvincular</em> quando quiser, desde que não haja pedido, corrida ou saque em andamento.<br/>
        • No banco do cliente, o recebedor do Pix aparece com o nome do titular do CPF/CNPJ.
      </p>
    </div>
  );
}

// ===================== MOTOBOY =====================
function ManualMotoboy() {
  return (
    <div className="space-y-3 text-sm animate-in fade-in duration-150">
      <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
        <Bike size={16} className="text-purple-600" /> Operação do Motoboy Urbano (B2C)
      </h4>

      {/* ALERTA DE STATUS ONLINE & APROVAÇÃO ASAAS */}
      <div className="bg-amber-50 dark:bg-amber-950/40 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800 text-xs space-y-1.5">
        <p className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5 text-sm">
          <ShieldCheck size={16} className="text-amber-600" /> 🚦 Regra Obrigatória para Ficar Online: Aprovação Asaas
        </p>
        <p className="text-amber-800 dark:text-amber-300">
          Para ativar o botão <strong>"Online"</strong> e receber corridas no Radar, sua subconta bancária no <strong>Asaas</strong> precisa estar com status <strong>Aprovada</strong>.
        </p>
        <p className="text-zinc-600 dark:text-zinc-400">
          Se você ainda não enviou as fotos do seu documento (RG ou CNH) e sua selfie, ou se os dados estiverem em análise pelo banco, seu status permanecerá como <strong>Offline (Incompleto)</strong>. Essa validação protege você e garante que o dinheiro de cada corrida caia direto na sua conta bancária imediatamente após o PIN.
        </p>
      </div>

      <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
        <p>1. 📡 <strong>Status Online, GPS & Avisos Push</strong>: Estando com subconta Asaas aprovada, marque como <em>Online</em> para transmitir seu GPS filtrado em tempo real e receber chamados da sua praça. Ative as <strong>notificações Push</strong> para receber avisos de novas corridas mesmo com o app fechado.</p>
        <p>2. 🏍️ <strong>Radar de Prontos</strong>: Você só recebe chamados de pedidos que a batedeira já preparou e acionou <em>"Chamar Moto"</em>, eliminando tempo de espera na loja.</p>
        <p>3. 👁️ <strong>Transparência de Ganhos</strong>: Veja o valor líquido do frete, a distância em km e o mapa da rota antes de aceitar.</p>
        <p>4. 🧭 <strong>Navegação GPS Automatizada & Chegada</strong>:</p>
        <ul className="pl-4 space-y-1 list-disc text-zinc-600 dark:text-zinc-400">
          <li><strong>🚀 Rota até a loja:</strong> Ao tocar em <em>&quot;Aceitar Corrida &amp; Abrir GPS&quot;</em>, o app abre o Google Maps com a rota até a batedeira.</li>
          <li><strong>📲 Se o mapa não abrir sozinho</strong> (alguns celulares bloqueiam): aparece um <strong>botão roxo grande</strong> no rodapé, <em>&quot;Abrir GPS até a batedeira&quot;</em>. Toque nele.</li>
          <li>Ao chegar, retire o pedido, digite o PIN de balcão da loja e toque em <em>&quot;Validar e Abrir GPS do Cliente&quot;</em>: o app abre a rota até o cliente (ou o botão <em>&quot;Abrir GPS até o cliente&quot;</em>).</li>
          <li>Os botões <em>&quot;GPS p/ Retirada&quot;</em> e <em>&quot;GPS p/ Cliente&quot;</em> no card da corrida reabrem a rota no Google Maps quando você quiser.</li>
          <li>Sem endereço cadastrado, o app avisa: use o <strong>Chat &amp; Voz</strong> da corrida para combinar o local.</li>
          <li>Ao chegar ao cliente, toque em <em>&quot;🏁 Cheguei ao Endereço do Cliente&quot;</em>.</li>
        </ul>
        <p>5. 🔐 <strong>Validação Obrigatória do PIN de 4 Dígitos</strong>: Peça o PIN ao cliente, digite na tela e confirme. Sem o PIN correto, a entrega não fecha e a corrida não é paga.</p>
      </div>
      <div className="bg-zinc-50 dark:bg-zinc-950 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2">
        <p className="font-bold text-purple-900 dark:text-purple-300">💸 Como você recebe a corrida:</p>
        <p className="text-zinc-600 dark:text-zinc-400">
          • <strong>Autônomo:</strong> Você atende qualquer loja da sua cidade, sem contrato com a loja. Para aceitar corridas, sua conta Asaas precisa estar aprovada.
        </p>
        <p className="text-zinc-600 dark:text-zinc-400">
          • <strong>Pago após o PIN:</strong> Logo depois que você digita o PIN do cliente, o app transfere o valor da corrida <strong>da conta da loja para a sua conta Asaas</strong>. Se houver troca de motoboy antes da entrega, só quem finaliza recebe. O valor mostrado no radar já é o líquido (descontada a comissão do app sobre o frete e a sua parte da tarifa Pix, quando houver).
        </p>
        <p className="text-zinc-600 dark:text-zinc-400">
          • <strong>Saque:</strong> Peça na aba Financeiro. Sai da sua conta Asaas por Pix para chave CPF/CNPJ do próprio titular. Dentro da franquia mensal gratuita da subconta Asaas a tarifa de saque é R$ 0,00; após excedida, a tarifa Pix vigente do Asaas é descontada do valor enviado.
        </p>
        <p className="text-zinc-600 dark:text-zinc-400">
          • <strong>Lojas que me indicam & Avaliações:</strong> Quando ativo na sua cidade, aceite ou encerre convites de lojas quando quiser, veja o selo <em>&quot;🤝 Te indicou&quot;</em> no radar e avalie clientes e lojas com 1 a 5 estrelas após concluir a entrega.
        </p>
      </div>
      <div className="bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs space-y-1">
        <p className="font-bold text-emerald-900 dark:text-emerald-300">✨ Piloto Fundador (Cota Grátis) vs Taxa de Ativação:</p>
        <p className="text-emerald-800 dark:text-emerald-300">
          Entregadores que se cadastram dentro da cota de vagas gratuitas da sua cidade ganham o status de <strong>Piloto Fundador</strong> com isenção total da taxa de ativação (vaga reservada na abertura da subconta e gravada na aprovação Asaas). Após o esgotamento das vagas gratuitas na cidade, aplica-se o pagamento único via Pix (padrão R$ 15,00, configurável por cidade).
        </p>
      </div>
      <ContasVinculadasInfo />
    </div>
  );
}

// ===================== CAMINHAO =====================
function ManualCaminhao() {
  return (
    <div className="space-y-3 text-sm animate-in fade-in duration-150">
      <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
        <Truck size={16} className="text-blue-600" /> Operação do Caminhoneiro (B2B & Coleta ESG)
      </h4>

      {/* ALERTA DE STATUS ONLINE & APROVAÇÃO ASAAS */}
      <div className="bg-amber-50 dark:bg-amber-950/40 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800 text-xs space-y-1.5">
        <p className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5 text-sm">
          <ShieldCheck size={16} className="text-amber-600" /> 🚦 Aprovação Asaas Obrigatória para Ficar Online
        </p>
        <p className="text-amber-800 dark:text-amber-300">
          Para aceitar fretes atacadistas B2B ou coletas de caçamba no Radar, sua subconta bancária no <strong>Asaas</strong> precisa estar aprovada com envio de documento com foto e selfie no cartão <em>"Minha conta Asaas"</em>.
        </p>
      </div>

      <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
        <p>1. 📡 <strong>Ficar Online & Push</strong>: Com a subconta Asaas aprovada, ative seu GPS e as <strong>notificações Push</strong> para receber avisos de fretes pesados na sua região mesmo com o app fechado.</p>
        <p>2. 🚛 <strong>2 Modalidades no Radar</strong>:</p>
        <ul className="pl-4 space-y-1 list-disc text-zinc-600 dark:text-zinc-400">
          <li><strong>Frete B2B</strong>: Transporte de sacas, latas e paneiros do Fornecedor para a Batedeira (acionado via <em>Chamar Caminhão</em>).</li>
          <li><strong>Coleta de Resíduos (Caçamba)</strong>: Remoção de caroços da Batedeira para Ecopontos e Usinas.</li>
        </ul>
        <p>3. 🗺️ <strong>Rotas & Navegação</strong>: Visualize origem, destino, traçado pelas vias principais e valor líquido do frete.</p>
        <p>4. 🧭 <strong>Botões de GPS</strong>: Use <em>&quot;📍 Google Maps (Retirada)&quot;</em> e <em>&quot;📍 Google Maps (Destino)&quot;</em> no card do frete para abrir a rota no Google Maps.</p>
        <p>5. 🔐 <strong>PIN de Conclusão</strong>: Ao descarregar, solicite o PIN de 4 dígitos ao responsável no destino (loja ou ecoponto) e valide na tela.</p>
      </div>
      <div className="bg-blue-50 dark:bg-blue-950/40 p-3 rounded-xl border border-blue-200 dark:border-blue-800 text-xs space-y-2">
        <p className="font-bold text-blue-900 dark:text-blue-300">💰 Como você recebe o frete:</p>
        <p className="text-blue-700 dark:text-blue-300">
          • <strong>Frete B2B:</strong> após o PIN no destino, o app transfere o frete da conta Asaas do fornecedor para a sua conta Asaas.
        </p>
        <p className="text-blue-700 dark:text-blue-300">
          • <strong>Coleta (caçamba):</strong> a loja paga o frete à plataforma; após o PIN no destino, a plataforma transfere o valor para a sua conta Asaas.
        </p>
        <p className="text-blue-700 dark:text-blue-300">
          • <strong>Saque:</strong> sai da sua conta Asaas por Pix para chave CPF/CNPJ do mesmo titular (tarifa R$ 0,00 dentro da franquia mensal gratuita do Asaas; após excedida, desconta a tarifa Pix vigente).
        </p>
        <p className="text-blue-700 dark:text-blue-300">
          • <strong>Quem me indica & Avaliações:</strong> Quando ativo na sua cidade, gerencie convites separados de Fornecedores (B2B) e Lojas (Coleta) e avalie as partes com 1 a 5 estrelas após a conclusão.
        </p>
      </div>
      <ContasVinculadasInfo />
    </div>
  );
}

// ===================== PARCEIRO AFILIADO =====================
function ManualAfiliado() {
  const [tab, setTab] = useState<'como_ganha' | 'saque_pix' | 'links' | 'regras' | 'faq'>('como_ganha');

  return (
    <div className="space-y-4 text-sm animate-in fade-in duration-150">
      {/* Abas */}
      <div className="flex gap-2 flex-wrap">
        {[
          ['como_ganha', '🥣 Como Você Ganha'],
          ['saque_pix', '💸 Como Sacar via Pix'],
          ['links', '🔗 Link & Onde Divulgar'],
          ['regras', '🛡️ Regras & Titularidade'],
          ['faq', '❓ Dúvidas Frequentes']
        ].map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k as any)}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs transition ${
              tab === k
                ? 'bg-purple-600 text-white shadow-md'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-purple-100 dark:hover:bg-zinc-700'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {/* 1. COMO VOCÊ GANHA */}
      {tab === 'como_ganha' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <Sparkles size={16} className="text-purple-600" /> Como Você Ganha no AçaíFood
          </h4>
          
          <div className="bg-purple-50 dark:bg-purple-950/40 p-4 rounded-xl border border-purple-200 dark:border-purple-800 text-xs">
            <p className="font-bold text-purple-900 dark:text-purple-300">💡 De onde vem o seu pagamento?</p>
            <p className="text-purple-800 dark:text-purple-300 mt-1">
              O seu dinheiro sai <strong>100% da receita de intermediação da plataforma AçaíFood</strong>! Ou seja, <strong>não desconta nada da batedeira</strong> e <strong>nem do motoboy</strong>. Você pode divulgar com total tranquilidade sabendo que está ajudando o comércio local da sua cidade.
            </p>
          </div>

          <div className="bg-amber-50 dark:bg-amber-950/40 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800 text-xs">
            <p className="font-bold text-amber-900 dark:text-amber-300">⚡ Regra de Ouro — Somente em Ação Concluída:</p>
            <p className="text-amber-800 dark:text-amber-200 mt-1">
              O simples cadastro de um usuário pelo seu link <strong>não gera crédito financeiro</strong>. As comissões (e eventuais bônus habilitados para batedeiras ou entregadores) só são creditadas após <strong>pedidos pagos e entregues fisicamente com validação do PIN de 4 dígitos</strong>.
            </p>
          </div>

          <div className="space-y-2.5">
            {/* Ganho 1: Comissão Recorrente */}
            <div className="bg-zinc-50 dark:bg-zinc-950 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-black text-emerald-900 dark:text-emerald-300 text-xs flex items-center gap-1.5">
                  📈 1. Comissão Recorrente sobre Pedidos Concluídos
                </span>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-bold px-2 py-0.5 rounded">Renda Contínua</span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Durante todo o período de vigência da parceria definido pela administração (padrão de 6 meses a contar da data de início/ativação), <strong>cada pedido pago e entregue com PIN</strong> envolvendo os <strong>Clientes, Batedeiras ou Entregadores</strong> que você indicou gera comissão automática no seu extrato em tempo real, calculada sobre a base definida no seu Termo de Ciência.
              </p>
            </div>

            {/* Ganho 2: Batedeira */}
            <div className="bg-zinc-50 dark:bg-zinc-950 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-black text-purple-900 dark:text-purple-300 text-xs flex items-center gap-1.5">
                  🏪 2. Bônus por Batedeira Ativada (Opcional)
                </span>
                <span className="text-[10px] bg-purple-500/20 text-purple-300 font-bold px-2 py-0.5 rounded">Conforme Contrato</span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Quando habilitado pela administração nas regras da sua conta, você recebe um bônus de ativação assim que a batedeira/loja indicada concluir sua <strong>1ª venda real</strong> entregue com PIN na plataforma.
              </p>
            </div>

            {/* Ganho 3: Entregador */}
            <div className="bg-zinc-50 dark:bg-zinc-950 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-black text-pink-900 dark:text-pink-300 text-xs flex items-center gap-1.5">
                  🛵 3. Bônus por Entregador Ativado (Opcional)
                </span>
                <span className="text-[10px] bg-pink-500/20 text-pink-300 font-bold px-2 py-0.5 rounded">Conforme Contrato</span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Quando habilitado pela administração nas regras da sua conta, você recebe um bônus extra assim que o entregador indicado concluir sua <strong>primeira corrida entregue</strong> com validação do PIN de 4 dígitos.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 2. COMO SACAR VIA PIX */}
      {tab === 'saque_pix' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <DollarSign size={16} className="text-emerald-600" /> Passo a Passo de Como Sacar via Pix
          </h4>

          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-3">
            <div className="flex items-start gap-2.5">
              <div className="w-6 h-6 rounded-full bg-purple-600 text-white font-black text-xs flex items-center justify-center shrink-0">1</div>
              <div>
                <p className="font-bold text-zinc-900 dark:text-white">Confira seu Saldo Disponível:</p>
                <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">
                  O valor mínimo para realizar o resgate é de <strong>R$ 20,00</strong>. No topo do seu painel, você vê o cartão azul <em>"Saldo Disponível"</em>.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <div className="w-6 h-6 rounded-full bg-purple-600 text-white font-black text-xs flex items-center justify-center shrink-0">2</div>
              <div>
                <p className="font-bold text-zinc-900 dark:text-white">Informe o Valor do Saque:</p>
                <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">
                  No formulário <em>"Solicitar Saque via Pix"</em>, digite o valor que deseja retirar (ex: R$ 50,00). Por segurança (R64), a chave Pix não é digitada no formulário: o envio vai automaticamente para a <strong>chave Pix cadastrada no seu nome (CPF/CNPJ do titular)</strong>. Para cadastrar ou alterar sua chave, fale com o suporte.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <div className="w-6 h-6 rounded-full bg-purple-600 text-white font-black text-xs flex items-center justify-center shrink-0">3</div>
              <div>
                <p className="font-bold text-zinc-900 dark:text-white">Clique em "Solicitar Saque":</p>
                <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">
                  O sistema abate o valor do saldo disponível e registra o pedido como <code>PENDENTE</code> na esteira administrativa.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <div className="w-6 h-6 rounded-full bg-emerald-600 text-white font-black text-xs flex items-center justify-center shrink-0">4</div>
              <div>
                <p className="font-bold text-emerald-900 dark:text-emerald-300">Receba o Pix na sua Conta:</p>
                <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">
                  A administração do AçaíFood confere a chave, efetua a transferência Pix e confirma o pagamento. O status muda para <code>PAGO</code> e o dinheiro cai imediatamente no seu banco.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-200 dark:border-amber-800 text-xs">
            <p className="font-bold text-amber-900 dark:text-amber-300">🛡️ Regra da Mesma Titularidade (Banco Central):</p>
            <p className="text-amber-800 dark:text-amber-300 mt-1">
              A chave Pix de destino <strong>deve pertencer ao mesmo titular (mesmo CPF ou CNPJ)</strong> cadastrado na plataforma AçaíFood. Não são permitidos saques para contas de parentes ou amigos.
            </p>
          </div>
        </div>
      )}

      {/* 3. LINKS & DIVULGAÇÃO */}
      {tab === 'links' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <Share2 size={16} className="text-purple-600" /> Seu Link Rastreável & Onde Divulgar
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2.5">
            <p>1. 🌐 <strong>Formato do Link:</strong> <code>https://www.acaifood.app.br/r/SEUCODIGO</code></p>
            <p>2. 🍪 <strong>Cookie Inteligente de 7 Dias:</strong> Quando alguém clica no seu link, o navegador memoriza a indicação por 7 dias. Mesmo se a pessoa não comprar na hora, quando ela voltar e fizer o pedido, o crédito vai para você!</p>
            <p>3. 📲 <strong>Melhores Lugares para Divulgar:</strong></p>
            <ul className="pl-4 space-y-1 list-disc text-zinc-600 dark:text-zinc-400">
              <li><strong>Bio do Instagram & TikTok:</strong> Coloque seu link no perfil das suas redes sociais.</li>
              <li><strong>Grupos de Família e WhatsApp:</strong> Use o botão "WhatsApp" no painel para mandar o convite pronto.</li>
              <li><strong>Batedeiras do Bairro:</strong> Visite pontos de açaí locais e mostre que o AçaíFood tem impressão térmica automática e atrai novos clientes.</li>
              <li><strong>Entregadores & Motoboys:</strong> Convide motociclistas parceiros para aumentarem seus ganhos com entregas locais e frete justo por GPS.</li>
            </ul>
          </div>
        </div>
      )}

      {/* 4. REGRAS & BOAS PRÁTICAS */}
      {tab === 'regras' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <ShieldCheck size={16} className="text-purple-600" /> Diretrizes, Termo de Ciência e Boas Práticas
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2">
            <p>📄 <strong>Termo de Ciência Dinâmico:</strong> Clique no botão <em>"Termo"</em> no topo do seu painel sempre que quiser consultar seu contrato vigente, com o percentual, prazo em meses e seus valores reais acumulados espelhados diretamente da administração.</p>
            <p>✅ <strong>Incentivado:</strong> Apresentar o aplicativo com transparência, demonstrar como pedir açaí fresquinho com frete justo por GPS e incentivar comércios e entregadores a operarem no app.</p>
            <p>❌ <strong>Proibido:</strong> Práticas de SPAM massivo em grupos desconhecidos, criar contas falsas para benefício próprio (auto-indicação) ou prometer promoções inexistentes. Contas com práticas abusivas podem ter saques bloqueados.</p>
          </div>
        </div>
      )}

      {/* 5. FAQ (DÚVIDAS FREQUENTES) */}
      {tab === 'faq' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <Users size={16} className="text-purple-600" /> Perguntas Frequentes do Afiliado
          </h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-3">
            <div>
              <p className="font-bold text-purple-900 dark:text-purple-300">Quanto tempo dura o meu comissionamento?</p>
              <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">O prazo e o percentual espelham exatamente o que estiver definido pela administração no seu <strong>Termo de Ciência</strong> e no card <strong>Minhas Regras e Comissões</strong> (padrão de <strong>6 meses a contar da data de início/ativação da parceria</strong>).</p>
            </div>
            <div className="border-t border-zinc-200 dark:border-zinc-800 pt-2">
              <p className="font-bold text-purple-900 dark:text-purple-300">Quantos saques posso pedir?</p>
              <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">Sempre que tiver R$ 20,00 ou mais de saldo disponível, você pode solicitar um novo saque via Pix para conta de mesma titularidade (mesmo CPF/CNPJ).</p>
            </div>
            <div className="border-t border-zinc-200 dark:border-zinc-800 pt-2">
              <p className="font-bold text-purple-900 dark:text-purple-300">Onde vejo quem se cadastrou e quem gerou comissão?</p>
              <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">No final do seu painel você acompanha a lista de <strong>Pessoas Indicadas</strong> (clientes, batedeiras e entregadores) e a tabela <strong>Histórico de Comissões por Pedido</strong> com data, código do pedido e valor creditado em tempo real.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ===================== TELA DE LOGIN / CADASTRO / GERAL =====================
function ManualLogin() {
  const [tab, setTab] = useState<'cliente' | 'como_funciona' | 'afiliado' | 'cadastro' | 'login'>('cliente');
  return (
    <div className="space-y-4 text-sm">
      <div className="flex gap-2 flex-wrap">
        {[
          ['cliente', '🛒 Sou Cliente (Como Comprar)'],
          ['como_funciona', '🥑 Visão do Ecossistema'],
          ['afiliado', '🤝 Parceiro Afiliado'],
          ['cadastro', '📝 Cadastro & Perfis'],
          ['login', '🔑 Como Entrar']
        ].map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k as any)}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs transition ${
              tab === k
                ? 'bg-purple-600 text-white'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-purple-100 dark:hover:bg-zinc-700'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === 'cliente' && <ManualCliente />}

      {tab === 'afiliado' && <ManualAfiliado />}

      {tab === 'como_funciona' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white">🥑 O que é a Rede AçaíFood?</h4>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Plataforma multisserviço integrada que conecta o consumidor, as batedeiras de açaí, os produtores atacadistas, a logística urbana/pesada, parceiros afiliados e a sustentabilidade ecológica no Brasil.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="bg-purple-50 dark:bg-purple-950/30 p-3 rounded-xl border border-purple-200 dark:border-purple-800">
              <span className="font-bold block mb-1">🛒 1. Varejo B2C Completo</span>
              <p className="text-zinc-600 dark:text-zinc-400">Clientes compram os 5 tipos de açaí (incluindo Congelado para Viagem), refeições com complementos (churrascos ao ponto, acompanhamentos) e recebem com motoboy via GPS e validação de PIN.</p>
            </div>
            <div className="bg-emerald-50 dark:bg-emerald-950/30 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800">
              <span className="font-bold block mb-1">🏭 2. Atacado B2B</span>
              <p className="text-zinc-600 dark:text-zinc-400">Batedeiras compram paneiros e sacas de frutos direto dos Fornecedores com frete pesado via Caminhão.</p>
            </div>
            <div className="bg-amber-50 dark:bg-amber-950/30 p-3 rounded-xl border border-amber-200 dark:border-amber-800">
              <span className="font-bold block mb-1">🚛 3. Logística Reversa ESG</span>
              <p className="text-zinc-600 dark:text-zinc-400">Coleta e descarte sustentável de caroços transportados por caçambas até os Ecopontos credenciados.</p>
            </div>
            <div className="bg-blue-50 dark:bg-blue-950/30 p-3 rounded-xl border border-blue-200 dark:border-blue-800">
              <span className="font-bold block mb-1">💳 4. Motor Financeiro Asaas</span>
              <p className="text-zinc-600 dark:text-zinc-400">O cliente paga o Pix direto à loja, o Asaas separa a comissão do app (split), a corrida é paga ao entregador após o PIN e cada parceiro saca da própria conta Asaas.</p>
            </div>
          </div>
        </div>
      )}

      {tab === 'cadastro' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white">📝 Como se Cadastrar</h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2">
            <p>1. Acesse <strong>/cadastro</strong> ou clique em <em>"Crie sua conta gratuitamente"</em>.</p>
            <p>2. Preencha seu <strong>Nome, E-mail, Senha e Telefone com DDD</strong>.</p>
            <p>3. Selecione o seu <strong>Perfil de Atuação</strong>:
              <br />• 👤 <strong>Cliente</strong>: Para pedir açaí.
              <br />• 🏪 <strong>Batedeira</strong>: Para vender açaí e comprar insumos.
              <br />• 🏭 <strong>Fornecedor</strong>: Para vender açaí em grande escala no atacado.
              <br />• 🛵 <strong>Motoboy</strong>: Para fazer entregas urbanas B2C.
              <br />• 🚛 <strong>Caminhoneiro / Caçamba</strong>: Para fretes B2B e coleta de resíduos.
              <br />• 🤝 <strong>Afiliado</strong>: Ativado via link exclusivo de convite do parceiro.
            </p>
            <p>4. Informe seu <strong>CPF ou CNPJ do Titular (Chave Pix Obrigatória)</strong>.</p>
            <div className="bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 space-y-1">
              <p className="font-bold flex items-center gap-1">🛡️ Regra de Segurança do Banco Central (Resolução BCB):</p>
              <p className="text-[11px] leading-relaxed">
                Por determinação legal do <strong>Banco Central do Brasil</strong> e conformidade com o <strong>Asaas</strong>, a conta bancária para recebimento e o cadastro no aplicativo <strong>devem pertencer obrigatoriamente à mesma titularidade (mesmo CPF ou CNPJ)</strong>.
              </p>
            </div>
            <p>5. Complete o endereço com <strong>Cidade, Bairro e Endereço</strong> para cálculo territorial correto e roteamento por GPS.</p>
            <div className="bg-purple-50 dark:bg-purple-950/40 p-3.5 rounded-xl border border-purple-200 dark:border-purple-800 text-purple-900 dark:text-purple-300 mt-2 space-y-2">
              <p className="font-bold flex items-center gap-1.5 text-sm">✨ Vagas Fundador Gratuitas, Taxa Pix & Homologação Asaas:</p>
              <p>• <strong>Cota Grátis de Fundador:</strong> Ao escolher o perfil de parceiro e selecionar sua Cidade, o formulário verifica a cota de fundadores da categoria naquela praça. Se houver vaga livre, o seu cadastro é <strong>100% gratuito</strong> (vaga reservada na abertura da subconta e gravada na aprovação Asaas)!</p>
              <p>• <strong>Taxa de Ativação Única pós-cota:</strong> Se as vagas gratuitas da sua categoria na sua praça já estiverem esgotadas, o sistema gera o QR Code e chave Pix Copia e Cola da taxa configurada para a cidade (padrão R$ 15,00). Assim que você paga no seu banco, o sistema reconhece o Pix em segundos via Asaas e conclui a criação da sua conta imediatamente.</p>
              <p>• <strong>Envio de Documentos no Asaas:</strong> Após entrar no app, acesse o cartão <em>"Minha conta Asaas"</em> no topo do seu painel e envie as fotos do documento (RG ou CNH) e sua selfie.</p>
              <p>• <strong>Liberação do Botão Online:</strong> Enquanto os documentos estiverem em análise, seu perfil permanece em <em>Offline (Incompleto)</em>. Assim que o Asaas aprova a subconta, o status passa para <strong>Liberado (Online OK)</strong> e você já pode abrir a loja ou aceitar corridas!</p>
            </div>
          </div>
        </div>
      )}

      {tab === 'login' && (
        <div className="space-y-3 animate-in fade-in duration-150">
          <h4 className="font-bold text-zinc-900 dark:text-white">🔑 Como Fazer Login</h4>
          <div className="bg-zinc-50 dark:bg-zinc-950 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs space-y-2">
            <p>1. Digite o <strong>E-mail</strong> cadastrado.</p>
            <p>2. Digite sua <strong>Senha</strong> secreta.</p>
            <p>3. Clique em <strong>Entrar na Plataforma</strong>.</p>
            <p>4. O sistema reconhece seu perfil e direciona automaticamente para o seu painel de operação.</p>
          </div>
        </div>
      )}
    </div>
  );
}

// ===================== CONFIGURAÇÃO DOS MODAIS =====================
const config: Record<PartnerRole, { title: string; subtitle: string; color: string; Content: React.FC }> = {
  batedeira:   { title: '📖 Manual da Batedeira (Loja)', subtitle: 'Operação de vendas B2C, acionamento de motoboy e financeiro', color: 'bg-purple-900', Content: ManualBatedeira },
  fornecedor:  { title: '📖 Manual do Fornecedor (B2B)', subtitle: 'Vendas atacadistas, despacho de caminhões e repasses', color: 'bg-emerald-900', Content: ManualFornecedor },
  motoboy:     { title: '📖 Manual do Motoboy Urbano', subtitle: 'Radar de corridas sob demanda, rotas OSRM e PIN de entrega', color: 'bg-zinc-800', Content: ManualMotoboy },
  caminhao:    { title: '📖 Manual do Caminhoneiro', subtitle: 'Fretes atacadistas B2B, caçambas de resíduos e saque Pix', color: 'bg-blue-900', Content: ManualCaminhao },
  afiliado:    { title: '📖 Manual do Parceiro Afiliado', subtitle: 'Comissões recorrentes, termo de ciência dinâmico e saque Pix', color: 'bg-gradient-to-r from-purple-900 to-pink-900', Content: ManualAfiliado },
  login:       { title: '📖 Guia do Usuário & Manual AçaíFood', subtitle: 'Guia completo para clientes, lojas, fornecedores e transportadores', color: 'bg-zinc-900', Content: ManualLogin },
};

export function PartnerManualModal({ isOpen, onClose, role }: PartnerManualModalProps) {
  if (!isOpen) return null;
  const cfg = config[role] || config.login;
  const { Content } = cfg;

  return (
    <div className="fixed inset-0 bg-black/75 z-[250] flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col border border-zinc-200 dark:border-zinc-800 overflow-hidden">

        {/* Header */}
        <div className={`${cfg.color} text-white p-4 sm:p-5 flex justify-between items-center shrink-0`}>
          <div className="flex items-center gap-3">
            <div className="bg-white/10 p-2 rounded-xl">
              <BookOpen className="w-5 h-5 text-white/90" />
            </div>
            <div>
              <h2 className="font-extrabold text-base sm:text-lg">{cfg.title}</h2>
              <p className="text-xs text-white/70">{cfg.subtitle}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white p-1 rounded-lg hover:bg-white/10 transition">
            <X size={22} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto text-zinc-700 dark:text-zinc-300">
          <Content />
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
            className="px-6 py-2.5 bg-zinc-800 hover:bg-black dark:bg-zinc-700 dark:hover:bg-zinc-600 text-white font-bold rounded-xl text-xs transition shadow-md active:scale-95"
          >
            Fechar Manual
          </button>
        </div>

      </div>
    </div>
  );
}
