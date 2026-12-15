# AçaíFood — Manuais de Uso Oficiais (Versão Consolidada — 15/12/2026, R82 — Modelo `SELLER_SPLIT`)

> **Documentação oficial de operação para clientes, parceiros, afiliados e administradores da plataforma AçaíFood.**
> **Site oficial:** https://www.acaifood.app.br (espelho: https://acai-food-mobile.vercel.app)
> **Google Play Store:** https://play.google.com/store/apps/details?id=br.app.acaifood
> **Plataforma operada por:** Eletromecânica Baia Ltda (CNPJ 42.035.623/0001-40)
> **Serviços financeiros (Pix, contas de pagamento, transferências):** Asaas Gestão Financeira Instituição de Pagamento S.A. (CNPJ 19.540.550/0001-21)
> **Suporte / DPO:** appsolutions76@gmail.com (e chat de suporte integrado no app)
>
> O AçaíFood é uma plataforma de tecnologia (marketplace). Não é banco nem instituição de pagamento: os serviços financeiros são prestados pelo Asaas.

---

## 0. Para todos os usuários

1. **Cadastro** em `/cadastro`: nome, e-mail, celular com DDD, CPF ou CNPJ, cidade, CEP, rua, número e bairro. Permita o GPS e as **Notificações Push** para alertas mesmo com o app fechado.
2. **Aceite dos termos (versão vigente `2026-12-15`):** você aceita os Termos de Uso (`/termos-de-uso`) e a Política de Privacidade (`/politica-de-privacidade`) do AçaíFood e os documentos do Asaas. Parceiros operacionais aceitam também o Mandato da subconta Asaas e o Consentimento da chave Pix aleatória. Parceiros Afiliados aceitam o Termo de Ciência e Parceria Comercial dinâmico. O app registra data, versão e IP; quando os termos mudam, pede novo aceite no login.
3. **Dados verdadeiros:** os dados são usados pelo Asaas para abrir e verificar contas (KYC). Dados falsos ou de outra pessoa bloqueiam a conta.
4. **Selo "Serviços financeiros Asaas":** aparece nas telas de pagamento e de dinheiro para mostrar quem presta esse serviço.

---

## 1. Cliente (Consumidor Final)

### 1.1 Escolha do açaí, pratos e sacola
1. Selecione a **Batedeira/Loja** de sua preferência no catálogo da sua cidade (com filtros por mais próximas, abertas agora, frete promocional ou consistência).
2. Escolha o litro de açaí entre os **5 padrões oficiais**:
   - **Popular (1L):** Mais fluido, leve e acessível.
   - **Médio (1L):** O padrão clássico do açaí batido no dia.
   - **Grosso (1L):** Polpa densa, encorpada e viscosa.
   - **Branco (1L):** Fruto verde amazônico de sabor nobre e amanteigado.
   - **❄️ Congelado p/ Viagem (1L):** Ultra-congelado e selado para viagens de longa distância.
3. **Refeições, Pratos & Churrasco:** Nos itens com o selo *🍽️ Opções*, personalize na hora:
   - **Ponto da Carne:** Ao ponto, Bem assado ou Mal passado.
   - **Acompanhamentos:** Arroz branco, Baião de dois, Farofa, Maionese, Vinagrete (respeitando o limite configurado pela loja).
   - **Observações da Cozinha:** Instruções pontuais para a comanda (ex.: *"sem cebola"*).
4. **Variedade de Marcas:** Em produtos com múltiplas marcas (cervejas, refrigerantes, águas, farinhas), escolha a sua marca de preferência no card do produto.
5. Adicione complementos e revise a sacola. A sacola aceita itens de **uma loja por vez**.

### 1.2 Endereço e entrega (3 modos — R77)
- Escolha entre **Endereço do perfil**, **GPS atual** ou **Ponto de encontro com referência** (feiras, portos, trapiches, praças e barcos).

### 1.3 Pagamento por Pix
1. Ao finalizar, aparece o **QR Code Pix e o Copia e Cola**, gerados pelo Asaas.
2. O valor cobrado é o total calculado pelo servidor (produtos + frete, já com o eventual subsídio da loja).
3. **Você paga direto à loja:** no seu banco, o recebedor aparece com o **nome do titular da conta Asaas da loja** que vendeu (ou do titular do CPF/CNPJ em contas vinculadas). No mesmo Pix, o Asaas separa automaticamente a comissão do AçaíFood.
4. O Pix vale por **60 minutos**. Sem pagamento nesse prazo, o pedido é cancelado automaticamente.
5. A confirmação é automática em poucos segundos. Cada pedido recebe um **número curto de 4 dígitos** por batedeira.

### 1.4 🔐 Regra de ouro do PIN de entrega (4 dígitos), Push e Avaliações
- Depois do pagamento, um **PIN de 4 dígitos** aparece **só na tela do cliente**.
- **Só diga o PIN ao entregador quando o pedido estiver nas suas mãos.** Nunca informe por WhatsApp ou ligação.
- Ative as **Notificações Push** para acompanhar avisos do pedido mesmo com o app fechado.
- Após concluir a entrega, avalie a loja e o entregador com 1 a 5 estrelas (em até 7 dias, quando ativo na cidade).

### 1.5 Cancelamento e estorno
- **Você** pode cancelar até a loja iniciar o preparo. **A loja** pode recusar ou cancelar até o pedido ficar pronto (antes da retirada). Com o pedido em rota ou entregue, apenas via suporte.
- O estorno é feito pelo Asaas, a partir da conta da loja, para a conta de onde saiu o Pix (estorno integral; o split da comissão volta junto). Pix pago depois do cancelamento é estornado automaticamente.

### 1.6 Seus dados (LGPD)
- No radar público, o entregador vê apenas a loja, o bairro e a distância aproximada. O endereço completo só aparece depois que ele aceita a corrida.
- O mapa operacional do administrador nunca expõe coordenadas residenciais de clientes.

---

## 2. Loja / Batedeira de Açaí (Parceiro B2C)

### 2.1 Cadastro, Vagas Fundador e Aprovação Asaas (R66/R66b)
1. Acesse `/cadastro` e selecione **Batedeira/Loja**. Preencha dados reais (nome/razão social, CPF/CNPJ, data de nascimento ou abertura, renda/faturamento, endereço completo e contato).
2. **Vagas Fundador vs. Taxa de Ativação:** cotas gratuitas são independentes por cidade e por categoria (Lojas/Fornecedores vs. Motoboys/Caminhoneiros). A vaga gratuita é reservada na abertura da subconta Asaas e gravada na aprovação (`APPROVED`). Esgotadas as vagas gratuitas da categoria/cidade, aplica-se a taxa única de ativação via Pix (padrão R$ 15,00, configurável por cidade — paga antes da criação definitiva da conta/subconta).
3. Envie os documentos solicitados (RG/CNH, selfie e documentos PJ quando aplicável) no cartão **"Minha conta Asaas"**. Enquanto não estiver `APPROVED`, a loja permanece **Offline (Incompleto)**.

### 2.2 Localização Fixa Confirmada (R77) & Cardápio
- **Localização Fixa no Mapa:** no cartão de confirmação de GPS do painel, capture e confirme o pino estando **fisicamente no estabelecimento** para garantir distância e roteamento precisos no Google Maps.
- Configure os preços dos **5 tipos de açaí** (Popular, Médio, Grosso, Branco e Congelado), pratos extras com **Modelo Churrasco** ou grupos livres, **Variedade de Marcas** e **Subsídio de frete (0% a 100%)**.

### 2.3 Recebendo, imprimindo e despachando
1. Pedido pago toca alerta sonoro, dispara **notificação Push mesmo com o app fechado** (R69) e exibe **número curto de 4 dígitos** por batedeira (R65).
2. Toque em **"Aceitar e Preparar"**.
3. **Impressão Térmica (58mm e 80mm):** suporte a impressoras **USB/Rede/Windows e Bluetooth ESC/POS (Web Bluetooth)**, em disparo automático ou manual, com Via 1 (Cozinha), Via 2 (Entrega) e **PIN de Retirada (Balcão)**.
4. Com o pedido embalado, toque em **"Chamar Moto"**. Quando o motoboy chegar, valide o **PIN de Balcão**.
5. Quando o cliente informa o PIN de 4 dígitos ao motoboy, o app transfere automaticamente o frete líquido da sua subconta Asaas para a subconta do motoboy.

### 2.4 Abastecimento B2B & Coleta de Caroço (ESG)
- **Abastecimento B2B:** compre latas, paneiros ou sacas de fornecedores na aba B2B via Pix e informe seu PIN de 4 dígitos ao caminhoneiro na descarga.
- **Coleta de caroço (ESG):** solicite caçambas para descarte sustentável em ecopontos/usinas credenciadas (o caroço não retorna ao produtor) e confirme com seu PIN.

### 2.5 Motoristas indicados, entrega própria e avaliações (R39 — quando ativos na cidade)
- Convide entregadores por link (validade de 7 dias) e escolha por fluxo (B2C/Coleta): **Aberto a todos**, **Priorizar meus indicados** ou **Só meus indicados** (sem vínculo empregatício nem exclusividade).
- Se um pedido B2C em **Só meus indicados** aguardar além do tempo de alerta, você pode abrir para todos, aguardar ou assumir a **entrega por conta própria** (coletando o PIN do cliente e mantendo o valor líquido do frete na sua conta).
- Avalie o cliente e o entregador (1 a 5 estrelas) em até 7 dias.

---

## 3. Fornecedor de Frutos (Atacado B2B)

1. **Aprovação Asaas e Localização Fixa (R77):** mantenha sua subconta Asaas aprovada e confirme presencialmente o GPS fixo do seu porto/armazém.
2. **Catálogo:** cadastre lotes (lata, paneiro, saca), tipo do fruto, estoque e preço. O fornecedor atua apenas na venda dos frutos frescos e **não recebe caroços de volta**.
3. **Pedido B2B pago:** receba alerta sonoro + **Push com app fechado**, separe o lote, imprima o romaneio térmico (USB/Rede/Bluetooth) e clique em **"Chamar Caminhão"** (com suporte a **Caminhoneiros indicados** e entrega própria quando ativos na cidade).
4. **Conclusão:** a batedeira informa o PIN de 4 dígitos ao caminhoneiro na descarga; o app transfere o frete pesado automaticamente da sua conta Asaas para a do caminhoneiro.

---

## 4. Motoboy / Entregador (B2C)

1. **Requisitos:** cadastro completo em `/cadastro`, subconta Asaas `APPROVED`, permissão de GPS e **Notificações Push** ativas. Cotas de **Piloto Fundador** e taxa de ativação seguem a configuração por cidade/categoria (padrão R$ 15,00).
2. **Radar sob Demanda:** exibe somente pedidos prontos (após "Chamar Moto"), com valor líquido da corrida, distância real OSRM e mapa. Você é autônomo e sem exclusividade.
3. **Navegação GPS (Google Maps — R76/R77):**
   - Toque em *"Aceitar Corrida & Abrir GPS"* para abrir a rota no **Google Maps** até a batedeira (se o navegador bloquear abertura automática, use o botão roxo no rodapé).
   - Na loja, valide o **PIN de Balcão** para abrir automaticamente a rota no **Google Maps** até o cliente.
   - Os atalhos *"GPS p/ Retirada"* e *"GPS p/ Cliente"* reabrem o Google Maps quando precisar.
4. **PIN do Cliente (4 dígitos):** peça o PIN presencialmente e digite na tela (máximo 5 tentativas; após bloquear, apenas o suporte regenera). **Nunca entregue sem validar o PIN.**
5. **Ganhos, Saque e Indicações:** logo após o PIN, o valor líquido da corrida entra na sua subconta Asaas. Acompanhe *Lojas que me indicam* e avalie cliente e loja (1 a 5 estrelas).

---

## 5. Caminhoneiro / Caçamba (Carga Pesada B2B & ESG)

1. **Radar de Cargas:** fretes B2B (fornecedor → batedeira) e coletas de caroço (batedeira → ecoponto/usina), com avisos sonoros e **Push com app fechado**.
2. **Recebimento:** no frete B2B, pago após o PIN a partir da conta Asaas do fornecedor; na coleta de caroço, pago pela plataforma após o PIN no destino.
3. **GPS (Google Maps):** use *"📍 Google Maps (Retirada)"* e *"📍 Google Maps (Destino)"* no card do frete.
4. **PIN de descarga e Avaliações:** colete o PIN de 4 dígitos no destino e avalie as partes (1 a 5 estrelas).

---

## 6. Parceiro Afiliado (`/parceiro/afiliado`)

1. **Ingresso por Convite:** ativado exclusivamente via link nominal (`/parceiro/convite?token=...`, validade de 7 dias) gerado pelo Administrador, com aceite obrigatório do **Termo de Ciência e Parceria Comercial** dinâmico.
2. **Link Rastreável:** divulgue `https://www.acaifood.app.br/r/SEUCODIGO` (cookie de 7 dias).
3. **Como Você Ganha:**
   - As comissões e bônus saem **exclusivamente da receita da plataforma**, nunca descontando de batedeiras ou motoboys.
   - **Regra de Ouro:** cadastros inativos não geram crédito. Comissões e bônus entram no saldo somente após **pedidos pagos e entregues fisicamente com validação do PIN de 4 dígitos**.
   - **Vigência e Base:** a comissão recorrente vale durante os meses configurados (padrão 6 meses) **a contar da data de início/ativação da parceria** (`commission_start`), calculada sobre a base definida pelo Admin (taxa de intermediação da plataforma ou receita líquida do indicado) e espelhada no Termo de Ciência.
   - **Bônus opcionais (quando > R$ 0,00):** Batedeira (após 1ª venda concluída com PIN) e Entregador (após 1ª entrega concluída com PIN).
4. **Saque Pix (R64):**
   - Valor mínimo configurável (padrão **R$ 20,00**) e limite de um saque em andamento por vez.
   - Por segurança, o formulário pede apenas o **valor**: o Pix é enviado exclusivamente para a **chave Pix cadastrada no seu nome (CPF/CNPJ do titular — mesma titularidade BCB)**, cadastrada/alterada via suporte.
   - Modo `auto` (quando habilitado pelo Admin) exige subconta Asaas `APPROVED` e verificação idempotente.
5. **Privacidade (LGPD — R80):** e-mails de usuários indicados aparecem mascarados no painel do afiliado.

---

## 7. Subconta Asaas, Contas Vinculadas e Saques (Todos os Parceiros)

### 7.1 Abertura da subconta Asaas
1. Aceite os termos vigentes e preencha dados reais no cadastro.
2. Abra o cartão **"Minha conta Asaas"** no painel, envie os documentos (RG/CNH + selfie; PJ quando aplicável) e aguarde `APPROVED`.
3. A abertura gratuita da subconta (custo de R$ 12,90 absorvido pela plataforma para fundadores) requer vaga gratuita reservada na categoria/cidade ou pagamento da taxa de ativação (R66/R66b).

### 7.2 Contas Vinculadas com o mesmo CPF/CNPJ (R47/R51)
O Asaas permite **uma subconta por CPF/CNPJ**. Se o mesmo titular tiver mais de uma conta no app (outro e-mail):
- A primeira conta com subconta Asaas é a **conta principal**; as demais enviam um **pedido de vínculo** aprovado no cartão **"🔗 Contas vinculadas"**.
- Todas compartilham a mesma conta de recebimento, saldo único e limite de **um saque em andamento por vez**.
- Por padrão só a conta principal saca (podendo clicar em *"Liberar saque"* para a vinculada) e pode *Desvincular* quando não houver pedido, corrida ou saque em andamento.
- No banco do cliente, o recebedor aparece com o nome do titular do CPF/CNPJ.

### 7.3 Saques Pix, Franquia Gratuita e Retenção Preventiva
- Solicite saque na aba Financeiro para chave **CPF ou CNPJ do mesmo titular** (Resoluções BCB nº 1/2020 e nº 80/2021).
- Valor mínimo padrão: **R$ 20,00**; limite de um saque em andamento por conta de recebimento.
- **Franquia gratuita Asaas:** enquanto dentro da franquia mensal gratuita de transferências Pix da subconta, a tarifa é **R$ 0,00**; após excedida, a tarifa Pix vigente do Asaas é descontada do valor enviado.
- **Retenção preventiva (R34):** alterações de chave Pix/CPF podem acionar bloqueio temporário (`payoutHold`) até conferência pelo suporte/administração.

---

## 8. Painel Administrativo (`/admin`)

Acesso restrito a administradores verificados (`is_admin = true` e MFA/TOTP obrigatório, fail-closed). Todas as ações sensíveis são auditadas em `admin_audit_log`. O painel organiza-se em **7 grupos com subabas**:

| Grupo | Subabas e Funções Atuais (R82) |
|---|---|
| **📊 Visão Geral** | **Resumo:** Controle Operacional (**Botão STOP 2 níveis**, monitor de celulares online, **Contas logadas únicas 7d**, limpeza segura de sessões extras do Admin, Push ativo e **Atualizar celulares sem deslogar** via Broadcast — R74/R81/R82), Alerta de Pedidos Parados (R69), métricas de pedidos e receita (Taxas de vendas, Taxas de transporte, Receita bruta/líquida e Tarifa Asaas). **🧭 Estrutura AçaíFood:** mapa visual da arquitetura. **🗺️ Mapa ao vivo:** lojas, fornecedores, motoboys e caminhões (sem clientes — LGPD). |
| **🛒 Pedidos** | **Histórico de pedidos:** código 4 dígitos por batedeira (R65), rotas, comprovantes, **Raio-X Asaas somente leitura** (R63), estornos (`REFUNDFEE` com auto-cancel de pendência — R75), novo PIN e baixa forçada auditada. **Ocorrências:** casos com PDF/CSV. |
| **👥 Parceiros** | **🚦 Funil de Cadastro & WhatsApp** (6 estágios + disparo sem acúmulo de abas) · **Usuários** (com Senha Provisória; liquidação manual oculta em `🗂️ Funções antigas`) · **Parceiros Afiliados** · **Sócios Investidores** (limite 3 sócios ativos, apuração líquida mensal) · **Ativações** (vagas fundador e taxas por cidade/categoria + proteção de custo R66b) · **Subcontas Asaas, Pendências de Documentos e Contas Vinculadas**. |
| **💰 Financeiro** | **Saques** (parceiros + afiliados, titularidade, sincronização) · **Notas do mês** (fechamento mensal NFS-e, agrupamento por CPF/CNPJ e CSV) · **Repasses dos pedidos** (`settlements`) · **Conta da plataforma** (saldo raiz Asaas). *(Conciliação Pix antiga oculta em Modo Legado).* |
| **🎧 Suporte** | Atendimento em tempo real e relatório mensal de chamados. |
| **📢 Anúncios** | Banners e stories patrocinados. |
| **⚙️ Configurações** | **Pagamentos** (`SELLER_SPLIT`/`ROOT`, quem paga tarifa nos estornos, validação de saques) · **Cidades e taxas** (frete por km/mínimo/fixo, comissões, tarifa Pix, indicações e avaliações) · **Simulador** · **Auditoria** (`admin_audit_log`, SLA e *Requisições enviadas ao Asaas* com *Copiar para o suporte*). |

> **Proteção Anti-Destrutiva (R44):** Em produção, a rota `/api/admin/clear-data` (botão Limpar) é bloqueada por segurança, funcionando apenas em ambiente isolado de testes com `ALLOW_DESTRUCTIVE_ADMIN_RESET=true` e `ADMIN_CLEAR_DATA_PASSWORD` (mín. 12 caracteres).

---

## 9. Conformidade, Segurança e Suporte

- **Instituição de Pagamento Homologada:** Asaas Gestão Financeira Instituição de Pagamento S.A. (CNPJ 19.540.550/0001-21).
- **Auditoria & LGPD:** Isolamento de PINs (`order_pins`), MFA administrativo, mapa sem coordenadas de clientes, e-mails mascarados para afiliados e exclusão de conta em `/excluir-conta`.
- **Canais de Atendimento:** Chat de suporte integrado no app e e-mail oficial **appsolutions76@gmail.com**.
