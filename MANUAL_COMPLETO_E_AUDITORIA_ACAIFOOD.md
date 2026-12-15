# 📘 Manual Mestre e Relatório Completo do Ecossistema AçaíFood
**Versão:** 3.0 (R82) • **Atualizado em:** 15 de Dezembro de 2026  
**Plataforma Oficial:** [https://www.acaifood.app.br/](https://www.acaifood.app.br/)  
**Espelho de Produção:** [https://acai-food-mobile.vercel.app/](https://acai-food-mobile.vercel.app/)  
**Google Play Store:** [br.app.acaifood](https://play.google.com/store/apps/details?id=br.app.acaifood)

---

## 📑 Sumário Executivo
1. [Visão Geral da Arquitetura](#1-visão-geral-da-arquitetura)
2. [Matriz de Perfis e Responsabilidades](#2-matriz-de-perfis-e-responsabilidades)
3. [Ciclo de Vida B2C: Consumidor Final & Batedeira](#3-ciclo-de-vida-b2c-consumidor-final--batedeira)
4. [Ciclo de Vida B2B: Batedeira & Fornecedor de Frutos](#4-ciclo-de-vida-b2b-batedeira--fornecedor-de-frutos)
5. [Ciclo de Vida da Logística Urbana (Motoboy)](#5-ciclo-de-vida-da-logística-urbana-motoboy)
6. [Ciclo de Vida do Transporte Pesado (Caminhão / Caçamba)](#6-ciclo-de-vida-do-transporte-pesado-caminhão--caçamba)
7. [Ciclo de Vida da Logística Reversa & EcoPoint (Sustentabilidade)](#7-ciclo-de-vida-da-logística-reversa--ecopoint-sustentabilidade)
8. [Mecanismo Universal de Segurança por PIN (4 Dígitos)](#8-mecanismo-universal-de-segurança-por-pin-4-dígitos)
9. [Sistema Financeiro: Modelo `SELLER_SPLIT`, Subcontas Asaas e Saques Pix](#9-sistema-financeiro-modelo-seller_split-subcontas-asaas-e-saques-pix)
10. [Governança, Painel Administrativo e Controle Operacional (R74–R82)](#10-governança-painel-administrativo-e-controle-operacional-r74r82)
11. [Sistema de Parceiros Afiliados (Termo Dinâmico, Indicações & Comissões)](#11-sistema-de-parceiros-afiliados-termo-dinâmico-indicações--comissões)
12. [Sistema de Sócios Investidores (Profit Sharing)](#12-sistema-de-sócios-investidores-profit-sharing)
13. [Gestão Territorial de Vagas Fundador & Ativação Segura por Cidade (R66/R66b)](#13-gestão-territorial-de-vagas-fundador--ativação-segura-por-cidade-r66r66b)

---

## 1. Visão Geral da Arquitetura

O **AçaíFood** é uma plataforma integrada de tecnologia, logística e economia circular dedicada à cadeia de valor do açaí. A arquitetura une:

- **Frontend & App PWA / Android:** Next.js 16 (App Router, Turbopack, React 19, Tailwind CSS v4, Zustand 5, Lucide Icons, Web Push e Web Bluetooth ESC/POS).
- **Backend & Realtime:** Supabase (PostgreSQL 15+ com RLS, Realtime Subscriptions/Broadcast, RPCs `SECURITY DEFINER` e MFA/TOTP administrativo).
- **Gateway de Pagamento & BaaS:** Asaas API v3 (Modelo `SELLER_SPLIT` — cobrança Pix na subconta do vendedor com split imediato da comissão da plataforma, webhooks e transferências internas pós-PIN).
- **Roteamento & Geoprocessamento:** Leaflet, OpenStreetMap, OSRM Routing, localização por perfil (R77) e espelhamento no Google Maps ao vivo (R76).

> **📌 Nota Importante de Cadeia de Valor:** O **Fornecedor/Produtor** é exclusivamente o vendedor do fruto fresco colhido e **NÃO recebe caroço de volta**. O caroço processado pela batedeira é recolhido por caminhões caçamba e encaminhado diretamente para usinas de biomassa, cerâmicas, adubagem e ecopontos credenciados.

---

## 2. Matriz de Perfis e Responsabilidades

| Perfil | Rota do Painel | Atuação Principal |
| :--- | :--- | :--- |
| **Cliente** | `/` | Escolha dos 5 tipos de açaí e pratos, pagamento via Pix direto à loja, rastreio ao vivo, Push e validação de PIN na entrega. |
| **Batedeira (Loja)** | `/parceiros/batedeira` | Venda B2C, localização GPS fixa confirmada, impressão térmica (USB/Rede/Bluetooth), compra B2B de frutos e coleta de caroços ESG. |
| **Fornecedor** | `/parceiros/fornecedor` | Venda no atacado de sacas/latas/paneiros de frutos frescos para batedeiras com frete pesado via caminhão. |
| **Motoboy** | `/parceiros/motoboy` | Entregas urbanas B2C autônomas com radar de pedidos prontos, navegação no Google Maps em 2 etapas, PIN de balcão e PIN de entrega. |
| **Caminhoneiro** | `/parceiros/caminhao` | Transporte pesado B2B e coletas de resíduos (Caçamba/EcoPoint) com Google Maps e PIN de descarga. |
| **Parceiro Afiliado** | `/parceiro/afiliado` | Divulgação com link rastreável (`/r/[codigo]`, cookie 7 dias), Termo de Ciência dinâmico e comissões custeadas pela fatia da plataforma. |
| **Sócio Investidor** | Admin (`/admin`) | Participação nos lucros líquidos mensais (limite de 3 sócios ativos) com apuração automática e registro de comprovante. |
| **Administrador** | `/admin` | 7 grupos de gestão: Controle Operacional (STOP 2 níveis, Contas logadas 7d, Atualizar celulares), Mapa ao Vivo LGPD, Funil WhatsApp, Saques, Notas do Mês, Raio-X Asaas e Auditoria. |

---

## 3. Ciclo de Vida B2C: Consumidor Final & Batedeira

### 🥣 Os 5 Tipos Oficiais de Açaí
1. **Açaí Popular (1L):** Leve e acessível.
2. **Açaí Médio (1L):** Equilíbrio clássico paraense.
3. **Açaí Grosso (1L):** Polpa concentrada e densa.
4. **Açaí Branco (1L):** Fruto verde amazônico de sabor amanteigado.
5. **Açaí Congelado para Viagem (1L):** Ultra-congelado e selado para transporte de longa distância.

### 🍽️ Pratos Extras, Impressão Térmica e Localização (R65–R77)
- **Complementos & Marcas:** Ponto da Carne, Acompanhamentos com limite configurável, Observações da cozinha e Variedade de Marcas.
- **Código de Pedido 4 Dígitos (R65):** numeração curta por batedeira para conferência rápida no balcão.
- **Localização por Perfil (R77):** lojas confirmam o GPS fixo no estabelecimento (`StoreGpsConfirmCard`); clientes escolhem entre endereço do perfil, GPS atual ou ponto de encontro com referência.
- **Impressão Térmica (58mm/80mm):** suporte a USB/Rede/Windows e **Web Bluetooth ESC/POS**, com Via 1 (Cozinha), Via 2 (Entrega) e PIN de Balcão.
- **Notificações Push (R69):** alertas operacionais mesmo com o app fechado.

---

## 4. Ciclo de Vida B2B: Batedeira & Fornecedor de Frutos

1. A batedeira compra lotes (latas, paneiros ou sacas) na aba B2B e paga via Pix diretamente na subconta Asaas do fornecedor (`SELLER_SPLIT`).
2. O fornecedor recebe alerta sonoro + Push, separa o lote, imprime o romaneio e aciona **"Chamar Caminhão"** (com suporte a caminhoneiros indicados e entrega própria quando ativos na cidade).
3. Na descarga, a batedeira informa seu **PIN de 4 dígitos** ao caminhoneiro, liberando imediatamente o frete pesado da subconta do fornecedor para a subconta do caminhoneiro.

---

## 5. Ciclo de Vida da Logística Urbana (Motoboy)

1. **Radar em Tempo Real:** exibe apenas pedidos prontos ("Chamar Moto") com valor líquido da corrida, distância real OSRM e rota no mapa.
2. **Aceitação Atômica:** RPC `accept_order_atomic` evita aceitação concorrente.
3. **Navegação Google Maps em 2 Etapas (R76/R77):**
   - **Etapa 1 (Retirada):** rota direta no **Google Maps** até a batedeira + validação do **PIN de Balcão** (o Waze foi removido na R76 para padronização e confiabilidade do espelhamento ao vivo).
   - **Etapa 2 (Entrega):** redirecionamento para o **Google Maps** até o cliente.
4. **Validação do PIN de 4 Dígitos:** conclusão obrigatória com bloqueio automático após 5 tentativas inválidas.

---

## 6. Ciclo de Vida do Transporte Pesado (Caminhão / Caçamba)

- **Fretes B2B e Coletas ESG:** tarifação por km (com frete mínimo) ou taxa fixa por cidade.
- **Navegação Google Maps:** atalhos dedicados para retirada e destino + validação de PIN de 4 dígitos na descarga.

---

## 7. Ciclo de Vida da Logística Reversa & EcoPoint (Sustentabilidade)

- A batedeira solicita caçamba no módulo de coleta e paga o frete à plataforma (Eletromecânica Baia Ltda).
- O motorista recolhe o caroço, destina a ecopontos/usinas de biomassa ou adubo e valida o PIN de 4 dígitos para receber o frete em sua subconta Asaas.

---

## 8. Mecanismo Universal de Segurança por PIN (4 Dígitos)

- Os PINs residem isoladamente em `order_pins` (acessíveis apenas via RPC autenticada `get_my_order_pins`).
- **B2C:** PIN de Balcão (retirada na loja) + PIN de Entrega do Cliente (digitado pelo motoboy via `check_delivery_pin`).
- **B2B / EcoPoint:** PIN de 4 dígitos fornecido pelo destinatário/solicitante ao caminhoneiro.
- **Efeito financeiro:** somente após o PIN de entrega validado (`RECEIVED`) o sistema dispara o repasse automático da corrida e libera o saldo livre do vendedor.

---

## 9. Sistema Financeiro: Modelo `SELLER_SPLIT`, Subcontas Asaas e Saques Pix

Em conformidade com o contrato Asaas BaaS e as **Resoluções BCB nº 1/2020 e nº 80/2021**:

1. **Cobrança na Subconta do Vendedor (`SELLER_SPLIT`):** no checkout B2C e B2B, o Pix é emitido diretamente na subconta Asaas da loja/fornecedor (validade de 60 minutos). O recebedor exibido no banco do cliente é o vendedor (ou o titular do CPF/CNPJ em contas vinculadas).
2. **Split Imediato na Origem:** no mesmo Pix, o Asaas retém e envia à conta raiz do AçaíFood apenas a comissão da plataforma (`% venda + % frete`, deduzida a cota da tarifa Pix da plataforma). Os cálculos são consolidados em `apps/mobile/src/lib/orderFinance.ts` e gravados em `pricing_snapshot`.
3. **Reserva de Liquidez:** pedidos pagos ainda não entregues e corridas ainda não liquidadas permanecem reservados no saldo da subconta do vendedor.
4. **Repasse Pós-PIN:** validado o PIN de entrega, o sistema transfere automaticamente o valor líquido da corrida da subconta do vendedor para a subconta do entregador (com registro na tabela `settlements` e fallback por cron/próxima venda).
5. **Estorno (Refund & `REFUNDFEE` — R75):** cancelamentos acionam `/api/asaas/refund`, desfazendo o split da comissão via `splitRefunds`. A diferença de tarifa Pix não devolvida pelo Asaas segue a configuração `refund_fee_payer` (`PLATFORM` padrão ou `SELLER`), com cancelamento automático de transferências `REFUNDFEE` pendentes.
6. **Saques Pix, Franquia Gratuita e Mesma Titularidade:**
   - Saques saem diretamente da subconta Asaas do parceiro exclusivamente para chave Pix **CPF ou CNPJ do mesmo titular**.
   - **Franquia mensal gratuita Asaas:** tarifa R$ 0,00 dentro da franquia mensal de transferências Pix da subconta; após excedida, a tarifa Pix vigente do Asaas é descontada do valor transferido.
   - Limite de **1 saque em andamento por conta de recebimento**; alterações de chave Pix/CPF acionam retenção preventiva (`payoutHold`, R34).
7. **Contas Vinculadas (R47/R51):** contas adicionais com o mesmo CPF/CNPJ compartilham a mesma subconta Asaas e saldo único mediante aprovação da conta principal.

---

## 10. Governança, Painel Administrativo e Controle Operacional (R74–R82)

- **MFA/TOTP obrigatório** (`AdminMfaGuard`, fail-closed) e auditoria imutável em `admin_audit_log`.
- **7 Grupos de Navegação:** Visão Geral (Resumo, Estrutura AçaíFood, Mapa ao Vivo LGPD), Pedidos (Histórico com Raio-X Asaas, Ocorrências), Parceiros (Funil WhatsApp, Usuários, Afiliados, Sócios, Ativações, Subcontas/Vínculos), Financeiro (Saques, Notas do Mês NFS-e, Repasses, Conta da Plataforma), Suporte, Anúncios e Configurações (Pagamentos, Cidades e Taxas, Simulador, Auditoria).
- **Controle Operacional (R74/R81/R82):** Botão **STOP em 2 níveis** (Pausar Novos Pedidos / Parar Tudo / Retomar), monitor de celulares online, **Contas logadas únicas (7d)** com limpeza segura de sessões extras do Admin, Push ativo e **Atualizar celulares (sem deslogar)** via Realtime Broadcast autenticado.
- **Proteção Anti-Destrutiva (R44):** `/api/admin/clear-data` bloqueado em produção por padrão (`ALLOW_DESTRUCTIVE_ADMIN_RESET=true` + senha forte de servidor ≥ 12 caracteres).

---

## 11. Sistema de Parceiros Afiliados (Termo Dinâmico, Indicações & Comissões)

- **Cadastro sob Convite Nominal:** `/parceiro/convite?token=...` (validade 7 dias), com validação obrigatória do aceite do Termo de Ciência no frontend e backend (`/api/affiliates/register`).
- **Termo de Ciência Dinâmico (`AffiliateTermsModal`):** espelha em tempo real percentual, base de cálculo (`platform_revenue` ou `net_revenue`), vigência em meses **a contar da data de início/ativação da parceria (`commission_start`)** e bônus opcionais (Batedeira após 1ª venda concluída; Entregador após 1ª entrega concluída — clientes geram exclusivamente comissão recorrente).
- **Link Rastreável `/r/[codigo]`:** cookie de 7 dias; e-mails de indicados são mascarados no painel do afiliado (LGPD — R80).
- **Crédito Idempotente (`affiliateCommission.ts`):** comissões e bônus creditados apenas após pedido concluído com PIN (`RECEIVED`), custeados 100% pela fatia da plataforma.
- **Saques de Afiliados (R64/R75/R79):** mínimo padrão R$ 20,00, enviados exclusivamente para a chave Pix cadastrada no banco (mesma titularidade CPF/CNPJ). No modo `auto`, exige subconta Asaas `APPROVED` e verificação idempotente.

---

## 12. Sistema de Sócios Investidores (Profit Sharing)

- **Trava de Segurança:** trigger PostgreSQL `trg_max_profit_partners` limita a no máximo **3 sócios investidores ativos** simultaneamente.
- **Apuração Mensal (`/api/profit-sharing/calculate`):** Receita Bruta (comissões + taxas de ativação) menos custos operacionais (tarifas Asaas, comissões de afiliados e demais despesas) = Faturamento Líquido Real distribuído pela cota `share_pct`, com baixa e comprovante.

---

## 13. Gestão Territorial de Vagas Fundador & Ativação Segura por Cidade (R66/R66b)

- **Cotas Separadas por Categoria e Cidade (`cityConfigs`):** Lojas/Fornecedores (`storeFreeQuota` / `storeActivationFee`) e Motoboys/Caminhoneiros (`courierFreeQuota` / `courierActivationFee`) configuráveis globalmente ou por município.
- **Proteção de Custo Asaas (R66/R66b):** a abertura de subconta Asaas (custo de R$ 12,90) só ocorre gratuitamente se houver vaga gratuita reservada (`reserve_founder_slot`) na categoria/cidade do parceiro (gravada na aprovação `APPROVED` no Asaas).
- **Blindagem Anti-Cadastro Fantasma:** esgotadas as vagas gratuitas, o cadastro exige confirmação prévia do Pix da taxa de ativação antes de gravar a conta e abrir a subconta.

---

### 🌐 Canais e Documentos Oficiais
- **Produção Web:** [https://www.acaifood.app.br/](https://www.acaifood.app.br/)
- **Termos de Uso (v2026-12-15):** [https://www.acaifood.app.br/termos-de-uso](https://www.acaifood.app.br/termos-de-uso)
- **Política de Privacidade (v2026-12-15):** [https://www.acaifood.app.br/politica-de-privacidade](https://www.acaifood.app.br/politica-de-privacidade)
- **Exclusão de Conta:** [https://www.acaifood.app.br/excluir-conta](https://www.acaifood.app.br/excluir-conta)
- **Suporte / DPO:** appsolutions76@gmail.com
