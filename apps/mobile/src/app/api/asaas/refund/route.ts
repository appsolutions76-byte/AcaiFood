import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getAsaasApiKey, getAsaasBaseUrl } from '@/lib/asaasConfig';
import { getOrderPaymentCtx } from '@/lib/paymentAccount';
import { refundSellerSplitPayment, returnAdvancedSplitToMaster } from '@/lib/sellerRefund';
import { notifyAdminRefundFeeAuthorization } from '@/lib/adminRefundFeeAlert';
import { syncOrderRefund } from '@/lib/refundRecord';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { logAdminAction } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';
// R84: garante margem para cobertura de tarifa Pix (até 30s) + estorno + sync do comprovante
export const maxDuration = 60;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ASAAS_PAY_ID_RE = /^[a-zA-Z0-9_-]{6,80}$/;

export async function POST(request: Request) {
  let refundLockOrderId: string | null = null;
  let refundLockCleared = false;
  let refundLockRestoreStatus: string = 'REFUND_FAILED';
  try {
    const auth = await authorizeRequest(request, ['admin', 'loja', 'cliente', 'fornecedor', 'motorista']);
    if (!auth.authorized) {
      return unauthorizedResponse(auth.error || 'Acesso negado: faça login para solicitar estorno ou cancelamento.');
    }

    const body = await request.json().catch(() => ({}));
    const { orderId, paymentId, description, reason } = body; // valor nunca vem do navegador

    if (!orderId && !paymentId) {
      return NextResponse.json(
        { error: 'ID do pedido (UUID) ou ID da cobrança Asaas é obrigatório para estorno' },
        { status: 400 }
      );
    }

    const ASAAS_API_KEY = await getAsaasApiKey();
    if (!ASAAS_API_KEY) {
      return NextResponse.json(
        { error: 'ASAAS_API_KEY não configurada no servidor' },
        { status: 400 }
      );
    }

    let ASAAS_URL = getAsaasBaseUrl(ASAAS_API_KEY);
    const supabase = getSupabaseAdmin();
    let REQ_KEY = ASAAS_API_KEY;
    let isSellerSplit = false;
    let sellerIssuerId: string | null = null;

    const callerId = auth.user?.id || auth.profile?.id;
    const userRole = String(auth.profile?.role || '').toLowerCase();
    const isAdmin = auth.source === 'internal_secret' || userRole === 'admin' || auth.profile?.is_admin === true;

    let asaasPaymentId = paymentId ? String(paymentId).trim() : '';
    if (asaasPaymentId && !ASAAS_PAY_ID_RE.test(asaasPaymentId)) {
      return NextResponse.json({ error: 'ID de cobrança Asaas inválido.' }, { status: 400 });
    }
    let targetOrder: any = null;
    const cleanOrderId = orderId ? String(orderId).trim() : '';
    const isUUID = cleanOrderId ? UUID_REGEX.test(cleanOrderId) : false;

    // 1. Buscar o pedido no banco de dados Supabase por UUID completo
    if (cleanOrderId && isUUID) {
      try {
        const { data: orderData } = await supabase
          .from('orders')
          .select('*')
          .eq('id', cleanOrderId)
          .maybeSingle();

        targetOrder = orderData;
      } catch (err) {
        console.warn("Aviso ao buscar pedido por UUID:", err);
      }
    }

    // Se o cleanOrderId for na verdade um paymentId do Asaas (começa com pay_ ou cbr_)
    if (!asaasPaymentId && (cleanOrderId.startsWith('pay_') || cleanOrderId.startsWith('cbr_')) && ASAAS_PAY_ID_RE.test(cleanOrderId)) {
      asaasPaymentId = cleanOrderId;
    }

    // 2. Se não encontrou por ID direto mas tem asaasPaymentId, buscar na tabela por asaas_payment_id
    if (!targetOrder && asaasPaymentId) {
      try {
        const { data: orderDataByPay } = await supabase
          .from('orders')
          .select('*')
          .eq('asaas_payment_id', asaasPaymentId)
          .maybeSingle();

        if (orderDataByPay) {
          targetOrder = orderDataByPay;
        }
      } catch (err) {
        console.warn("Aviso ao buscar pedido por asaas_payment_id:", err);
      }
    }

    // Usuário não-admin nunca pode injetar paymentId diferente do vinculado ao pedido
    if (targetOrder) {
      if (targetOrder.asaas_payment_id) {
        asaasPaymentId = targetOrder.asaas_payment_id;
      } else if (!isAdmin) {
        asaasPaymentId = '';
      }
    }

    // Cobrança emitida na subconta da loja (modelo novo): consulta e estorno com a chave dela
    if (targetOrder) {
      const orderCtx = await getOrderPaymentCtx(targetOrder);
      if (orderCtx?.model === 'SELLER_SPLIT') {
        REQ_KEY = orderCtx.apiKey;
        ASAAS_URL = orderCtx.baseUrl;
        isSellerSplit = true;
        sellerIssuerId = orderCtx.issuerPartnerId;
      }
    }

    // 3. Se ainda não tem asaasPaymentId e é um UUID válido, buscar por externalReference no Asaas
    const referenceToSearch = targetOrder?.id || (isUUID ? cleanOrderId : null);
    if (!asaasPaymentId && referenceToSearch) {
      try {
        const searchRes = await fetch(`${ASAAS_URL}/payments?externalReference=${encodeURIComponent(referenceToSearch)}`, {
          headers: { 'access_token': REQ_KEY, 'Content-Type': 'application/json' }
        });
        if (searchRes.ok) {
          const searchData = await searchRes.json();
          if (searchData?.data && searchData.data.length > 0) {
            asaasPaymentId = searchData.data[0].id;
            if (targetOrder?.id) {
              await supabase.from('orders').update({ asaas_payment_id: asaasPaymentId }).eq('id', targetOrder.id);
            }
          }
        }
      } catch (e) {
        console.warn("Aviso ao buscar cobrança no Asaas por externalReference:", e);
      }
    }

    // 4. Validação de segurança e permissão de cancelamento por papel e fase (Fase 1.1 e 1.2)

    // 1.1 Se nenhum pedido for encontrado por UUID nem paymentId, apenas Administrador tem permissão
    if (!targetOrder && !isAdmin) {
      return NextResponse.json(
        { error: 'Apenas administradores podem estornar cobranças avulsas sem pedido associado.' },
        { status: 403 }
      );
    }

    // Se a cobrança for taxa de ativação (ACTIVATE_), apenas admin pode estornar e desativa a subconta
    if (referenceToSearch && referenceToSearch.startsWith('ACTIVATE_')) {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Apenas administradores podem estornar taxa de ativação.' }, { status: 403 });
      }
      const targetUserId = referenceToSearch.replace('ACTIVATE_', '');
      try {
        await supabase.from('users').update({ 
          asaas_account_status: 'PENDING_PAYMENT',
          split_enabled: false 
        }).eq('id', targetUserId);
      } catch (_actErr) {
        console.warn("Aviso ao desativar parceiro após estorno de ativação:", _actErr);
      }
    }

    if (targetOrder && !isAdmin) {
      let isStoreOwner = false;
      if (targetOrder.seller_storefront_id && callerId) {
        const { data: sf } = await supabase.from('storefronts').select('partner_id').eq('id', targetOrder.seller_storefront_id).maybeSingle();
        if (sf?.partner_id === callerId) {
          isStoreOwner = true;
        }
      }

      const isBuyer = targetOrder.buyer_id === callerId;
      const currentStatus = String(targetOrder.status || '').toUpperCase();

      if (!isBuyer && !isStoreOwner) {
        return NextResponse.json({ error: 'Você não tem permissão para estornar ou cancelar este pedido.' }, { status: 403 });
      }

      // 1.2 Regras de momento do cancelamento:
      // Comprador: só em PENDING ou PAID (antes de a loja iniciar o preparo),
      // ou em COLETA no status READY enquanto nenhum caminhoneiro tiver aceitado ainda.
      const isColetaReadyUnassigned =
        String(targetOrder.order_type || '').toUpperCase() === 'COLETA' &&
        currentStatus === 'READY' &&
        !targetOrder.driver_id;
      if (isBuyer && !isColetaReadyUnassigned && !['PENDING', 'PENDENTE', 'AGUARDANDO_PAGAMENTO', 'AWAITING_PAYMENT', 'PAID'].includes(currentStatus)) {
        return NextResponse.json(
          { error: 'O pedido já está em preparação ou rota. O cancelamento pelo cliente não é mais permitido diretamente. Contate a loja ou o suporte.' },
          { status: 400 }
        );
      }

      // Loja: pode cancelar até READY (antes do motorista retirar em rota)
      if (isStoreOwner && !['PENDING', 'PAID', 'PREPARING', 'PREPARO', 'READY', 'PRONTO'].includes(currentStatus)) {
        return NextResponse.json(
          { error: 'O pedido já saiu para entrega. O cancelamento pela loja requer intermediação do suporte administrativo.' },
          { status: 400 }
        );
      }

      // Em rota ou entregue: apenas Administrador
      if (['DELIVERING', 'EM_ROTA', 'DELIVERED', 'ENTREGUE', 'RECEIVED', 'COMPLETED', 'CONCLUIDO'].includes(currentStatus)) {
        return NextResponse.json(
          { error: 'Pedidos em rota de entrega ou finalizados só podem ser cancelados/estornados pelo administrador.' },
          { status: 403 }
        );
      }
    }

    const cancelReasonText = reason || description || 'Cancelamento solicitado pelo usuário antes do PIN';
    const actorId = auth.user?.id || auth.profile?.id || targetOrder?.cancelled_by || targetOrder?.buyer_id || null;

    let refundId: string | null = null;
    let refundStatus = 'REFUND_REQUESTED';
    let refundMessage = '';

    // 6. Se localizamos a cobrança no Asaas, verificar seu status atual antes de estornar
    if (asaasPaymentId && ASAAS_PAY_ID_RE.test(asaasPaymentId)) {
      const encodedPayId = encodeURIComponent(asaasPaymentId);
      const payRes = await fetch(`${ASAAS_URL}/payments/${encodedPayId}`, {
        headers: { 'access_token': REQ_KEY, 'Content-Type': 'application/json' }
      });

      if (!payRes.ok) {
        const payErr = await payRes.json().catch(() => ({}));
        console.error('[Asaas Refund] Falha ao consultar cobrança no Asaas (abortando para evitar estorno fantasma):', payRes.status, payErr);
        return NextResponse.json(
          {
            success: false,
            error: 'Não foi possível consultar o status da cobrança no Asaas no momento. Nenhuma alteração foi feita no pedido — tente novamente em instantes.',
            asaasStatus: payRes.status,
          },
          { status: 502 }
        );
      } else {
        const payObj = await payRes.json();
        if (targetOrder && !isAdmin && payObj?.externalReference && String(payObj.externalReference) !== String(targetOrder.id)) {
          return NextResponse.json({ error: 'A cobrança informada não corresponde a este pedido.' }, { status: 403 });
        }
        const asaasChargeStatus = String(payObj?.status || '').toUpperCase();
        const origValue = Number(payObj?.value || targetOrder?.charged_amount || targetOrder?.total_amount || 0);

        // CASO A: Cobrança Paga / Recebida -> Executar Estorno Pix
        if (['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH', 'DUNNING_RECEIVED'].includes(asaasChargeStatus)) {
          // Idempotência: se o pedido já consta como estornado no banco, não dispara novo estorno
          if (
            targetOrder?.id &&
            (String(targetOrder.status || '').toUpperCase() === 'REFUNDED' ||
              String(targetOrder.asaas_refund_status || '').toUpperCase() === 'REFUNDED')
          ) {
            return NextResponse.json({
              success: true,
              alreadyRefunded: true,
              status: 'REFUNDED',
              message: 'Este pedido já foi estornado anteriormente.'
            });
          }

          // R78/R85: trava atômica anti-concorrência para impedir dois estornos simultâneos (e duplo REFUNDFEE_)
          if (targetOrder?.id) {
            const prevRefundStatus = String(targetOrder.asaas_refund_status || '').toUpperCase();
            refundLockRestoreStatus = prevRefundStatus === 'AWAITING_FEE_AUTHORIZATION' ? 'AWAITING_FEE_AUTHORIZATION' : 'REFUND_FAILED';
            const { data: lockRow } = await supabase
              .from('orders')
              .update({ asaas_refund_status: 'REFUND_IN_PROGRESS' })
              .eq('id', targetOrder.id)
              .or('asaas_refund_status.is.null,and(asaas_refund_status.neq.REFUND_IN_PROGRESS,asaas_refund_status.neq.REFUNDED)')
              .select('id');
            if (!lockRow || lockRow.length === 0) {
              return NextResponse.json(
                { success: false, error: 'Já existe um estorno em andamento ou concluído para este pedido. Aguarde alguns segundos e verifique novamente.' },
                { status: 409 }
              );
            }
            refundLockOrderId = targetOrder.id;
          }

          // Checar histórico de estornos anteriores da mesma cobrança (R78 CR-02: ignora tentativas falhas REFUND_FAILED)
          let totalRefundedSoFar = 0;
          try {
            const { data: existingRefunds } = await supabase
              .from('refund_history')
              .select('requested_value, status')
              .eq('payment_id', asaasPaymentId);

            totalRefundedSoFar = (existingRefunds || [])
              .filter((r: any) => !['REFUND_FAILED', 'FAILED', 'CANCELLED', 'ERROR'].includes(String(r.status || '').toUpperCase()))
              .reduce((acc: number, r: any) => acc + Number(r.requested_value || 0), 0);
          } catch (chkErr) {
            console.warn("Aviso ao checar limite em refund_history:", chkErr);
          }

          // Se já houve estorno parcial anterior, estornar apenas o saldo restante
          const remainingToRefund = Math.max(0, origValue - totalRefundedSoFar);
          
          if (origValue > 0 && totalRefundedSoFar >= origValue - 0.01) {
            if (targetOrder?.id) {
              try {
                await supabase.from('orders').update({ asaas_refund_status: 'REFUNDED' }).eq('id', targetOrder.id);
                refundLockCleared = true;
              } catch (_e) {}
            }
            return NextResponse.json({
              success: true,
              message: `Esta cobrança já foi integralmente estornada no Asaas (Total: R$ ${totalRefundedSoFar.toFixed(2)}).`,
              status: 'REFUNDED'
            });
          }

          // O valor de estorno é SEMPRE o valor total cobrado no Asaas (produtos + frete) ou o saldo restante
          let refundValue = origValue > 0 ? (totalRefundedSoFar > 0 ? remainingToRefund : origValue) : 0; // 0 = estorno total pelo Asaas

          if (origValue > 0 && (totalRefundedSoFar + refundValue > origValue + 0.05)) {
            refundValue = remainingToRefund;
          }

          console.log(`[Asaas Refund] Executando estorno Pix para ${asaasPaymentId} (R$ ${refundValue})...`);

          const refundBodyPayload: any = { description: cancelReasonText };
          // Modelo novo: estorno integral sem "value" para o Asaas desfazer o split (a comissão volta junto)
          const integralSellerRefund = isSellerSplit && totalRefundedSoFar <= 0;
          if (refundValue > 0 && !integralSellerRefund) {
            refundBodyPayload.value = Number(refundValue.toFixed(2));
          }

          let refundOk = false;
          let refundAlreadyDone = false;
          let refundData: any = {};
          let sellerErrMsg: string | null = null;
          if (integralSellerRefund && sellerIssuerId) {
            // R23/R85: devolve a comissão a partir da conta raiz (splitRefunds) e cobre a tarifa Pix,
            // mantendo a transferência REFUNDFEE_ pendente até aprovação manual (sem auto-cancel por tempo).
            const r = await refundSellerSplitPayment({
              order: targetOrder,
              paymentId: asaasPaymentId,
              sellerCtx: { apiKey: REQ_KEY, baseUrl: ASAAS_URL },
              issuerPartnerId: sellerIssuerId,
              description: cancelReasonText
            });

            if (r.awaitingFeeAuthorization) {
              if (targetOrder?.id) {
                try {
                  await supabase
                    .from('orders')
                    .update({
                      asaas_refund_status: 'AWAITING_FEE_AUTHORIZATION',
                      cancellation_reason: cancelReasonText,
                      cancelled_by: actorId
                    })
                    .eq('id', targetOrder.id);
                  refundLockCleared = true;
                } catch (updErr) {
                  console.warn('[Asaas Refund] Aviso ao marcar AWAITING_FEE_AUTHORIZATION:', updErr);
                }

                // R85: notifica imediatamente o admin (Web Push + alerta persistente no painel), com deduplicação por transferId
                try {
                  await notifyAdminRefundFeeAuthorization({
                    order: targetOrder,
                    feeTransferId: r.feeTransferId || null,
                    feeAmount: r.feeAmount ?? null
                  });
                } catch (notifyErr) {
                  console.warn('[Asaas Refund] Aviso ao notificar admin sobre REFUNDFEE_ pendente:', notifyErr);
                }
              }

              if (isAdmin && auth.source !== 'cron_secret' && auth.source !== 'internal_secret') {
                await logAdminAction({
                  actorId: callerId || null,
                  action: 'REFUND_AWAITING_FEE_AUTHORIZATION',
                  targetType: targetOrder?.id ? 'ORDER' : 'PAYMENT',
                  targetId: String(targetOrder?.id || asaasPaymentId || ''),
                  beforeState: { status: targetOrder?.status || null, asaas_refund_status: targetOrder?.asaas_refund_status || null },
                  afterState: {
                    asaas_refund_status: 'AWAITING_FEE_AUTHORIZATION',
                    fee_transfer_id: r.feeTransferId || null,
                    fee_amount: r.feeAmount ?? null,
                    reason: cancelReasonText
                  },
                  request
                });
              }

              console.log(
                `[Asaas Refund] SELLER_SPLIT pedido ${targetOrder?.id}: aguardando aprovação manual da tarifa Pix (transferId=${r.feeTransferId || 'N/A'})`
              );

              return NextResponse.json(
                {
                  success: true,
                  pending: true,
                  awaitingFeeAuthorization: true,
                  status: 'AWAITING_FEE_AUTHORIZATION',
                  feeTransferId: r.feeTransferId || null,
                  feeAmount: r.feeAmount ?? null,
                  paymentId: asaasPaymentId,
                  message:
                    r.message ||
                    'Transferência da tarifa Pix enviada para aprovação manual no Asaas. Assim que for aprovada na Conta Master, o estorno será concluído automaticamente.'
                },
                { status: 202 }
              );
            }

            refundOk = r.ok;
            refundAlreadyDone = Boolean(r.alreadyRefunded);
            refundData = r.data || {};
            sellerErrMsg = r.ok ? null : (r.error || null);
            if (r.ok) refundValue = r.refundedValue;
            console.log(`[Asaas Refund] SELLER_SPLIT pedido ${targetOrder?.id}: ok=${r.ok} alreadyRefunded=${refundAlreadyDone} comissão devolvida=${r.splitRefunded} tarifa coberta=${r.feeCovered}${r.error ? ' erro=' + r.error : ''}`);
          } else {
            const refundRes = await fetch(`${ASAAS_URL}/payments/${encodedPayId}/refund`, {
              method: 'POST',
              headers: {
                'access_token': REQ_KEY,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify(refundBodyPayload)
            });
            refundData = await refundRes.json().catch(() => ({}));
            refundOk = refundRes.ok && !refundData.errors;
          }

          if (refundOk) {
            // A resposta do POST /refund é a cobrança (id pay_..., status da cobrança), não o estorno.
            // O código Pix e o comprovante do estorno são gravados por syncOrderRefund logo abaixo.
            refundId = null;
            refundStatus = refundAlreadyDone ? 'REFUNDED' : 'REFUND_REQUESTED';
            refundMessage = refundAlreadyDone
              ? 'A cobrança Pix já constava como estornada no Asaas.'
              : `Estorno de R$ ${refundValue.toFixed(2)} solicitado ao Asaas via Pix.`;

            // Registrar no histórico de estornos apenas se ainda não estava estornado
            if (!refundAlreadyDone) {
              try {
                await supabase.from('refund_history').insert({
                  order_id: targetOrder?.id || (isUUID ? cleanOrderId : null),
                  payment_id: asaasPaymentId,
                  requested_value: refundValue,
                  asaas_refund_id: null,
                  status: 'REFUND_REQUESTED',
                  requested_by: actorId
                });
              } catch (hisErr) {
                console.warn("Aviso ao inserir refund_history:", hisErr);
              }
            }
          } else {
            const msg = sellerErrMsg || (Array.isArray(refundData.errors)
              ? refundData.errors.map((e: any) => e.description || e.message).join(', ')
              : (refundData.message || JSON.stringify(refundData)));
            console.error("[Asaas Refund Error]:", msg);
            refundMessage = `Asaas Estorno: ${msg}`;
            refundStatus = 'REFUND_FAILED';

            // Registra a tentativa sem cancelar o pedido (continua pago; pode tentar de novo)
            if (targetOrder?.id) {
              try {
                await supabase.from('orders').update({ asaas_refund_status: 'REFUND_FAILED' }).eq('id', targetOrder.id);
                refundLockCleared = true;
              } catch (_e) {}
            }

            // Retornar erro explicativo para o usuário
            return NextResponse.json({
              success: false,
              error: `Não foi possível estornar no Asaas: ${msg}`,
              status: refundStatus,
              paymentId: asaasPaymentId
            }, { status: 400 });
          }
        } 
        // CASO B: Cobrança Pendente (Ainda não paga pelo cliente) -> Cancelar cobrança no Asaas
        else if (['PENDING', 'AWAITING_PAYMENT', 'AWAITING_RISK_ANALYSIS'].includes(asaasChargeStatus)) {
          try {
            await fetch(`${ASAAS_URL}/payments/${encodedPayId}`, {
              method: 'DELETE',
              headers: { 'access_token': REQ_KEY }
            });
          } catch (delErr) {
            console.warn("Aviso ao deletar cobrança pendente Asaas:", delErr);
          }
          refundStatus = 'CANCELLED_UNPAID';
          refundMessage = 'Pedido cancelado. A cobrança Pix pendente foi cancelada no Asaas (nenhum valor foi debitado).';
        }
        // CASO C: Cobrança Já Estornada
        else if (['REFUNDED', 'REFUND_REQUESTED', 'REFUND_IN_PROGRESS'].includes(asaasChargeStatus)) {
          refundStatus = 'REFUNDED';
          refundMessage = 'A cobrança Pix já constava como estornada no Asaas.';
        }
        else {
          refundStatus = 'CANCELLED';
          refundMessage = `Pedido cancelado (status Asaas: ${asaasChargeStatus}).`;
        }
      }
    } else {
      refundStatus = 'NO_PAYMENT_FOUND_CANCELLED';
      refundMessage = 'Pedido cancelado no sistema (nenhuma cobrança Pix vinculada).';
    }

    // 7. Atualizar status do pedido no Supabase
    const effectiveOrderId = targetOrder?.id || (isUUID ? cleanOrderId : null);
    if (effectiveOrderId) {
      try {
        const finalDbStatus = (refundStatus === 'REFUNDED' || refundStatus === 'REFUND_REQUESTED' || refundStatus === 'REFUND_IN_PROGRESS') ? 'REFUNDED' : 'CANCELLED';

        await supabase.from('orders').update({
          status: finalDbStatus,
          cancellation_reason: cancelReasonText,
          asaas_refund_id: refundId,
          asaas_refund_status: refundStatus,
          asaas_charge_status: finalDbStatus,
          cancelled_at: new Date().toISOString(),
          cancelled_by: actorId
        }).eq('id', effectiveOrderId);
        refundLockCleared = true;

        // Reverter splits associados e cancelar repasses pendentes em settlements (R78 AL-05)
        if (finalDbStatus === 'REFUNDED') {
          await supabase.from('splits').update({ status: 'REVERSED' }).eq('order_id', effectiveOrderId);
        }
        await supabase
          .from('settlements')
          .update({ status: 'CANCELLED', last_error: `Pedido ${finalDbStatus} antes do repasse` })
          .eq('order_id', effectiveOrderId)
          .in('status', ['PENDING', 'FAILED', 'WAITING_ACCOUNT']);

        // Registrar auditoria
        await supabase.from('order_status_history').insert({
          order_id: effectiveOrderId,
          from_status: targetOrder?.status || 'PAID',
          to_status: finalDbStatus,
          actor_id: actorId,
          actor_role: auth.profile?.role || 'USER',
          reason: cancelReasonText
        });
      } catch (dbErr) {
        console.warn("Erro ao atualizar status do pedido no Supabase:", dbErr);
      }
    }

    // 8. Registrar valor, data, código Pix e comprovante do estorno (R28)
    if (targetOrder?.id && asaasPaymentId && (refundStatus === 'REFUND_REQUESTED' || refundStatus === 'REFUNDED')) {
      try {
        await new Promise((r) => setTimeout(r, 1500));
        const sync = await syncOrderRefund(targetOrder, { ctx: { apiKey: REQ_KEY, baseUrl: ASAAS_URL }, paymentId: asaasPaymentId });
        if (sync.state === 'DONE') {
          refundMessage = `Estorno de R$ ${sync.refundedValue.toFixed(2)} concluído pelo Asaas via Pix. O comprovante está no pedido.`;
        } else if (sync.state === 'IN_PROGRESS') {
          refundMessage = `Estorno de R$ ${sync.refundedValue.toFixed(2)} em processamento no Asaas. O comprovante aparece no pedido assim que for concluído.`;
        }
      } catch (syncErr) {
        console.warn('[Asaas Refund] Aviso ao registrar comprovante do estorno:', syncErr);
      }

      // R85c: se a Conta Master adiantou o split neste estorno SELLER_SPLIT, retorna o split revertido
      // automaticamente da subconta da loja para a Conta Master (nunca bloqueia o estorno).
      if (isSellerSplit) {
        try {
          await returnAdvancedSplitToMaster({
            orderId: targetOrder.id,
            order: targetOrder,
            paymentId: asaasPaymentId,
            sellerCtx: { apiKey: REQ_KEY, baseUrl: ASAAS_URL },
            waitForCredit: true
          });
        } catch (retErr) {
          console.warn('[Asaas Refund] Aviso ao retornar split adiantado à Conta Master:', retErr);
        }
      }
    }

    if (isAdmin && auth.source !== 'cron_secret' && auth.source !== 'internal_secret') {
      await logAdminAction({
        actorId: callerId || null,
        action: 'REFUND_BY_ADMIN',
        targetType: effectiveOrderId ? 'ORDER' : 'PAYMENT',
        targetId: String(effectiveOrderId || asaasPaymentId || ''),
        beforeState: { status: targetOrder?.status || null, charged_amount: targetOrder?.charged_amount ?? null },
        afterState: { refund_status: refundStatus, refund_id: refundId || null, reason: cancelReasonText },
        request
      });
    }

    return NextResponse.json({
      success: true,
      refundId: refundId,
      status: refundStatus,
      message: refundMessage || 'Operação de cancelamento/estorno concluída com sucesso.'
    });

  } catch (error: any) {
    // R84/R85: rollback seguro da trava REFUND_IN_PROGRESS em caso de exceção inesperada (evita 409 eterno)
    if (refundLockOrderId && !refundLockCleared) {
      try {
        await getSupabaseAdmin()
          .from('orders')
          .update({ asaas_refund_status: refundLockRestoreStatus })
          .eq('id', refundLockOrderId)
          .eq('asaas_refund_status', 'REFUND_IN_PROGRESS');
      } catch (rbErr) {
        console.warn('[Asaas Refund] Aviso ao reverter trava REFUND_IN_PROGRESS:', rbErr);
      }
    }
    console.error("Erro interno na API de estorno:", error);
    return NextResponse.json(
      { error: error.message || 'Erro interno ao processar estorno' },
      { status: 500 }
    );
  }
}
