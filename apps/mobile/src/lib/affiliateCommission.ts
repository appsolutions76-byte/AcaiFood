import { SupabaseClient } from '@supabase/supabase-js';
import { getAsaasApiKey, getAsaasBaseUrl } from '@/lib/asaasConfig';
import { findTransferByExternalRef, isTransferDone } from '@/lib/asaasTransferLookup';

interface ParticipantCandidate {
  role: 'CLIENT' | 'COURIER' | 'SELLER' | 'SUPPLIER';
  userId: string;
  label: string;
}

/**
 * Processa a comissão e bônus do parceiro afiliado quando um pedido é concluído/entregue (RECEIVED).
 * Suporta múltiplos participantes indicados:
 * - Loja / Vendedor (SELLER / SUPPLIER)
 * - Transporte / Entregador (COURIER)
 * - Cliente / Comprador (CLIENT)
 *
 * Cada indicado pode ter sua comissão calculada sobre:
 * - 'platform_revenue': taxa retida pela plataforma (1,5% da taxa do app)
 * - 'net_revenue': valor líquido movimentado pelo indicado (1,5% do repasse da loja, frete ou compra)
 */
export async function creditAffiliateCommission(orderId: string, supabase: SupabaseClient): Promise<void> {
  try {
    // 1. Buscar detalhes completos financeiros do pedido
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select(`
        id,
        order_type,
        buyer_id,
        seller_storefront_id,
        driver_id,
        products_subtotal,
        delivery_fee_amount,
        charged_amount,
        total_delivery_fee,
        total_amount,
        platform_sales_fee_amount,
        platform_delivery_fee_amount,
        total_platform_fee_amount,
        platform_fee_amount,
        seller_amount,
        seller_payout_amount,
        driver_amount,
        driver_payout_amount,
        pricing_snapshot
      `)
      .eq('id', orderId)
      .single();

    if (orderErr || !order) {
      console.warn(`[Affiliate Commission] Pedido ${orderId} não encontrado.`);
      return;
    }

    // 2. Identificar participantes do pedido
    const participants: ParticipantCandidate[] = [];

    // Comprador (CLIENT)
    if (order.buyer_id) {
      participants.push({
        role: 'CLIENT',
        userId: order.buyer_id,
        label: 'Cliente',
      });
    }

    // Entregador (COURIER)
    if (order.driver_id) {
      participants.push({
        role: 'COURIER',
        userId: order.driver_id,
        label: 'Entregador',
      });
    }

    // Vendedor / Loja (SELLER ou SUPPLIER em B2B)
    if (order.seller_storefront_id) {
      const { data: sf } = await supabase
        .from('storefronts')
        .select('partner_id')
        .eq('id', order.seller_storefront_id)
        .maybeSingle();

      if (sf?.partner_id) {
        participants.push({
          role: order.order_type === 'B2B' ? 'SUPPLIER' : 'SELLER',
          userId: sf.partner_id,
          label: order.order_type === 'B2B' ? 'Fornecedor' : 'Loja',
        });
      }
    }

    if (participants.length === 0) return;

    // 3. Buscar configurações e regras de comissão (base da comissão por indicado/perfil)
    const { data: cfgRow } = await supabase
      .from('platform_config')
      .select('value')
      .eq('key', 'affiliate_referral_rules')
      .maybeSingle();

    const rules = cfgRow?.value || { referral_basis: {}, affiliate_defaults: {} };

    // 4. Verificar dados de indicação de cada usuário
    const candidateUserIds = Array.from(new Set(participants.map((p) => p.userId)));
    const { data: usersData } = await supabase
      .from('users')
      .select('id, name, referred_by_affiliate')
      .in('id', candidateUserIds);

    const userMap: Record<string, any> = {};
    (usersData || []).forEach((u: any) => {
      userMap[u.id] = u;
    });

    // 5. Processar comissão para cada participante elegível
    for (const participant of participants) {
      const user = userMap[participant.userId];
      if (!user?.referred_by_affiliate) continue;

      const affiliateId = user.referred_by_affiliate;

      // Idempotência: verificar se este pedido já foi creditado para este indicado específico
      const { data: existingLedger } = await supabase
        .from('affiliate_commission_ledger')
        .select('id')
        .eq('order_id', orderId)
        .eq('affiliate_id', affiliateId)
        .eq('referred_user_id', participant.userId)
        .limit(1);

      if (existingLedger && existingLedger.length > 0) {
        continue; // Já creditado anteriormente
      }

      // Buscar cadastro do afiliado (incluindo user_id para validar status Asaas no modo auto)
      const { data: affiliate } = await supabase
        .from('partner_affiliates')
        .select('id, user_id, status, commission_pct, commission_months, commission_start, asaas_subaccount_id, asaas_wallet_id, withdrawal_mode')
        .eq('id', affiliateId)
        .single();

      if (!affiliate || affiliate.status !== 'active') continue;
      if (!affiliate.commission_pct || affiliate.commission_pct <= 0) continue;

      // Verificar validade da comissão no tempo (ex: 6 meses)
      if (affiliate.commission_start && affiliate.commission_months) {
        const end = new Date(affiliate.commission_start);
        end.setMonth(end.getMonth() + affiliate.commission_months);
        if (new Date() > end) continue;
      }

      // Determinar a base de comissão deste indicado: 'platform_revenue' ou 'net_revenue'
      const basis: 'platform_revenue' | 'net_revenue' =
        rules?.referral_basis?.[participant.userId] ||
        rules?.affiliate_defaults?.[affiliate.id]?.[participant.role] ||
        'platform_revenue';

      // R79 (CR-05): prioriza os valores oficiais gravados em pricing_snapshot (motor de preços)
      // e NUNCA confia nas colunas legadas infladas por trigger antigo (platform_sales_fee_amount / platform_delivery_fee_amount).
      const snap: any = (order as any).pricing_snapshot && typeof (order as any).pricing_snapshot === 'object'
        ? (order as any).pricing_snapshot
        : {};
      const snapSalesFee = snap.platformSalesFee !== undefined && snap.platformSalesFee !== null && Number.isFinite(Number(snap.platformSalesFee))
        ? Number(snap.platformSalesFee)
        : null;
      const snapDeliveryFee = snap.platformDeliveryFee !== undefined && snap.platformDeliveryFee !== null && Number.isFinite(Number(snap.platformDeliveryFee))
        ? Number(snap.platformDeliveryFee)
        : null;

      let calculationBase = 0;

      if (basis === 'net_revenue') {
        // Base: Receita líquida do indicado
        switch (participant.role) {
          case 'SELLER':
          case 'SUPPLIER':
            calculationBase = Number(
              order.seller_payout_amount ?? snap.netSellerPayout ?? order.seller_amount ?? order.products_subtotal ?? 0
            );
            break;
          case 'COURIER':
            calculationBase = Number(
              order.driver_payout_amount ?? snap.netDriverPayout ?? order.driver_amount ?? (order as any).delivery_fee_amount ?? 0
            );
            break;
          case 'CLIENT':
            calculationBase = Number(
              order.products_subtotal ?? (order as any).charged_amount ?? order.total_amount ?? 0
            );
            break;
        }
      } else {
        // Base: Receita REAL da plataforma gerada pelo participante
        switch (participant.role) {
          case 'SELLER':
          case 'SUPPLIER':
            calculationBase = snapSalesFee !== null
              ? snapSalesFee
              : Number(order.platform_fee_amount ?? 0);
            break;
          case 'COURIER':
            calculationBase = snapDeliveryFee !== null
              ? snapDeliveryFee
              : 0;
            break;
          case 'CLIENT':
            calculationBase = (snapSalesFee !== null || snapDeliveryFee !== null)
              ? Number(((snapSalesFee ?? 0) + (snapDeliveryFee ?? 0)).toFixed(2))
              : Number(order.platform_fee_amount ?? 0);
            break;
        }
      }

      calculationBase = Number(calculationBase.toFixed(2));
      if (calculationBase <= 0) continue;

      const affiliateAmount = Number((calculationBase * affiliate.commission_pct).toFixed(2));
      if (affiliateAmount <= 0) continue;

      // R64 (auditoria A2): crédito idempotente garantido pelo banco.
      // Índice único (affiliate_id, order_id, referred_user_id, entry_type): se a liquidação
      // do pedido rodar duas vezes ao mesmo tempo (app após o PIN + cron), só uma grava.
      const { error: ledgerErr } = await supabase.from('affiliate_commission_ledger').insert({
        affiliate_id: affiliate.id,
        order_id: orderId,
        referred_user_id: participant.userId,
        entry_type: 'commission',
        platform_commission: calculationBase,
        affiliate_pct: affiliate.commission_pct,
        affiliate_amount: affiliateAmount,
      });
      if (ledgerErr) {
        if ((ledgerErr as any).code !== '23505') {
          console.warn('[Affiliate Commission] Falha ao gravar comissão:', ledgerErr.message);
        }
        continue; // já creditado por outra execução (ou falhou): não soma saldo
      }

      let bonusAmount = 0;
      // Bônus da primeira indicação: "reserva" atômica (só quem virar bonus_paid=false→true paga)
      const { data: claimedBonus } = await supabase
        .from('affiliate_referrals')
        .update({ bonus_paid: true, activated_at: new Date().toISOString() })
        .eq('affiliate_id', affiliate.id)
        .eq('referred_user_id', participant.userId)
        .eq('bonus_paid', false)
        .gt('bonus_amount', 0)
        .select('id, bonus_amount');
      if (claimedBonus && claimedBonus.length > 0) {
        bonusAmount = Number(claimedBonus[0].bonus_amount || 0);
        const { error: bonusErr } = await supabase.from('affiliate_commission_ledger').insert({
          affiliate_id: affiliate.id,
          order_id: orderId,
          referred_user_id: participant.userId,
          entry_type: 'bonus',
          platform_commission: 0,
          affiliate_pct: 0,
          affiliate_amount: bonusAmount,
        });
        if (bonusErr) {
          console.warn('[Affiliate Commission] Falha ao gravar bônus:', bonusErr.message);
          bonusAmount = 0;
          await supabase.from('affiliate_referrals').update({ bonus_paid: false }).eq('id', claimedBonus[0].id);
        }
      }

      const totalToCredit = Number((affiliateAmount + bonusAmount).toFixed(2));

      // Incrementar saldo do afiliado (UPDATE atômico no banco)
      await supabase.rpc('increment_affiliate_earned', {
        p_affiliate_id: affiliate.id,
        p_amount: totalToCredit,
      });

      console.log(
        `[Affiliate Commission] Creditado R$ ${totalToCredit} para afiliado ${affiliate.id} (Indicado: ${participant.label} ${participant.userId}, Base: ${basis} R$ ${calculationBase}, Pct: ${affiliate.commission_pct})`
      );

      // Se o afiliado configurou modo automático de saque e possui carteira Asaas aprovada
      if (affiliate.withdrawal_mode === 'auto' && (affiliate.asaas_wallet_id || affiliate.asaas_subaccount_id)) {
        try {
          // R75: só transfere automaticamente se a subconta vinculada estiver APPROVED (senão fica no saldo para saque)
          let affiliateApproved = false;
          if (affiliate.user_id) {
            const { data: affUser } = await supabase
              .from('users')
              .select('asaas_account_status')
              .eq('id', affiliate.user_id)
              .maybeSingle();
            affiliateApproved = String(affUser?.asaas_account_status || '').toUpperCase() === 'APPROVED';
          }

          if (!affiliateApproved) {
            console.warn(`[Affiliate Commission] Modo auto adiado para afiliado ${affiliate.id}: subconta ainda não APPROVED.`);
            continue;
          }

          const apiKey = await getAsaasApiKey();
          const rawWallet = affiliate.asaas_wallet_id || affiliate.asaas_subaccount_id;
          if (apiKey && rawWallet && totalToCredit > 0) {
            const baseUrl = getAsaasBaseUrl(apiKey);
            const extRef = `AFF_${orderId}_${affiliate.id}_${participant.userId}`.slice(0, 100);

            // R75: verificação idempotente antes de transferir (evita transferência duplicada em retries)
            const lookup = await findTransferByExternalRef(baseUrl, apiKey, extRef);
            if (!lookup.ok) {
              console.warn(`[Affiliate Commission] Consulta prévia no Asaas falhou (${lookup.error}); abortando envio automático para evitar duplicidade.`);
              continue;
            }

            let transferOk = false;
            if (lookup.transfer) {
              transferOk = isTransferDone(lookup.transfer.status);
            } else {
              const trRes = await fetch(`${baseUrl}/transfers`, {
                method: 'POST',
                headers: {
                  access_token: apiKey,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  value: totalToCredit,
                  walletId: rawWallet,
                  externalReference: extRef,
                  description: `Comissão Automática Afiliado AçaíFood - Pedido #${orderId.slice(0, 8)} (${participant.label})`,
                }),
              });
              if (trRes.ok) {
                const trData = await trRes.json().catch(() => ({}));
                // R79 (AL-08): só marca como pago/debitado quando o Asaas confirmar DONE/COMPLETED/CONFIRMED
                transferOk = isTransferDone(trData?.status);
              }
            }

            if (transferOk) {
              const nowIso = new Date().toISOString();
              await supabase
                .from('affiliate_commission_ledger')
                .update({ paid_out: true, payout_at: nowIso })
                .eq('affiliate_id', affiliate.id)
                .eq('order_id', orderId)
                .eq('referred_user_id', participant.userId);
              await supabase.rpc('increment_affiliate_withdrawn', {
                p_affiliate_id: affiliate.id,
                p_amount: totalToCredit,
              });
            }
          }
        } catch (autoTransferErr) {
          console.warn('[Affiliate Commission] Falha na transferência automática:', autoTransferErr);
        }
      }
    }
  } catch (error) {
    console.error('[Affiliate Commission] Exceção ao creditar comissão:', error);
  }
}
