import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { validateAndFormatPixKey } from '@/lib/asaasTransferHelpers';
import { logAdminAction } from '@/lib/adminAudit';
import { getAsaasApiKey, getAsaasBaseUrl } from '@/lib/asaasConfig';
import { settlePendingOrdersForPartner } from '@/lib/orderSettlements';
import { getPartnerAvailableBalance } from '@/lib/partnerBalance';
import { getAccountGroup } from '@/lib/accountGroup';
import { getPayoutHold, PAYOUT_HOLD_MESSAGE } from '@/lib/payoutHold';
import { ensureSubaccountTransferWebhook } from '@/lib/paymentAccount';
import {
  findTransferByExternalRef,
  getTransferById,
  isTransferDone,
  isTransferFailed,
  describeAsaasError
} from '@/lib/asaasTransferLookup';

export interface ProcessApprovalResult {
  success: boolean;
  status: 'PAGO' | 'PROCESSING' | 'FALHOU' | 'REJEITADO' | 'PENDENTE';
  transferId?: string;
  amount?: number;
  netAmount?: number;
  pixFee?: number;
  pixKeyUsed?: string;
  message?: string;
  error?: string;
}

const DRIVER_ROLES = ['motorista', 'motoboy', 'caminhao', 'courier', 'driver'];
// Saque em PROCESSING sem Pix localizado no Asaas é liberado para nova aprovação depois disso
const STALE_PROCESSING_MS = 30 * 60 * 1000;

/** Referência fixa por solicitação: a mesma em todas as tentativas, para o Asaas nunca receber dois Pix do mesmo saque. */
export function withdrawalExternalRef(requestId: string): string {
  return `WD_${requestId}`;
}

function candidateRefs(row: any): string[] {
  const refs = [withdrawalExternalRef(row.id)];
  // Saques antigos usavam ATTEMPT_<id>_<timestamp>_PIX
  const legacy = String(row.transfer_attempt_id || '');
  if (legacy.startsWith('ATTEMPT_')) refs.push(`${legacy}_PIX`);
  return refs;
}

async function getSubaccountKey(partnerId: string): Promise<string | null> {
  const adminSupabase = getSupabaseAdmin();
  const { data } = await adminSupabase
    .from('partner_secrets')
    .select('asaas_account_api_key')
    .eq('user_id', partnerId)
    .maybeSingle();
  return data?.asaas_account_api_key || null;
}

/**
 * Consulta a tarifa REAL de saque Pix da subconta Asaas no mês corrente.
 * Subcontas Asaas possuem franquia mensal gratuita (ex: 30 transferências Pix/mês sem tarifa).
 * Retorna 0 enquanto estiver dentro da franquia gratuita; após exceder, retorna a tarifa Pix real (ex: R$ 2,00).
 */
export async function getSubaccountPixWithdrawalFee(
  subBaseUrl: string,
  subaccountApiKey: string
): Promise<{ fee: number; freeRemaining: number | null; monthlyLimit: number | null }> {
  try {
    const nowBelem = new Date(Date.now() - 3 * 3600 * 1000);
    const monthStart = `${nowBelem.getUTCFullYear()}-${String(nowBelem.getUTCMonth() + 1).padStart(2, '0')}-01`;

    const [feesRes, trRes] = await Promise.all([
      fetch(`${subBaseUrl}/myAccount/fees`, {
        headers: { access_token: subaccountApiKey },
        cache: 'no-store'
      }),
      fetch(`${subBaseUrl}/transfers?operationType=PIX&dateCreated[ge]=${monthStart}&limit=100`, {
        headers: { access_token: subaccountApiKey },
        cache: 'no-store'
      })
    ]);

    if (!feesRes.ok) {
      return { fee: 0, freeRemaining: null, monthlyLimit: null };
    }
    const feesData = await feesRes.json().catch(() => null);
    const transferFees = feesData?.transfer;
    const monthlyLimit = Number(transferFees?.monthlyTransfersWithoutFee ?? 0);
    const pixFeeValue = Number(transferFees?.pix?.feeValue ?? 0);
    const pixCountedInFree = transferFees?.pix?.consideredInMonthlyTransfersWithoutFee !== false;

    if (!pixFeeValue || pixFeeValue <= 0) {
      return { fee: 0, freeRemaining: monthlyLimit > 0 ? monthlyLimit : null, monthlyLimit: monthlyLimit > 0 ? monthlyLimit : null };
    }

    if (pixCountedInFree && monthlyLimit > 0) {
      let usedCount = 0;
      if (trRes.ok) {
        const trData = await trRes.json().catch(() => null);
        const list = Array.isArray(trData?.data) ? trData.data : [];
        // Conta transferências Pix efetivas (exclui canceladas/falhas que não consomem franquia)
        usedCount = list.filter((t: any) => !['CANCELLED', 'CANCELED', 'FAILED'].includes(String(t?.status || '').toUpperCase())).length;
      }
      const remaining = Math.max(0, monthlyLimit - usedCount);
      return {
        fee: remaining > 0 ? 0 : Number(pixFeeValue.toFixed(2)),
        freeRemaining: remaining,
        monthlyLimit
      };
    }

    return { fee: Number(pixFeeValue.toFixed(2)), freeRemaining: 0, monthlyLimit };
  } catch (err) {
    console.warn('[getSubaccountPixWithdrawalFee] Aviso ao consultar tarifa real de transferência:', err);
    return { fee: 0, freeRemaining: null, monthlyLimit: null };
  }
}

async function failRequest(requestId: string, reason: string, actorId: string | null) {
  const adminSupabase = getSupabaseAdmin();
  await adminSupabase
    .from('withdrawal_requests')
    .update({
      status: 'FALHOU',
      failure_reason: reason,
      reviewed_by: actorId,
      reviewed_at: new Date().toISOString()
    })
    .eq('id', requestId)
    .neq('status', 'PAGO');
}

/**
 * Marca o saque como PAGO uma única vez (update condicional) e só então grava o débito no ledger e o log.
 */
async function finalizeWithdrawalPaid(requestId: string, transfer: any, actorId: string | null): Promise<boolean> {
  const adminSupabase = getSupabaseAdmin();
  const nowIso = new Date().toISOString();
  const { data: updated } = await adminSupabase
    .from('withdrawal_requests')
    .update({
      status: 'PAGO',
      asaas_transfer_id: transfer?.id || null,
      paid_at: nowIso,
      failure_reason: null
    })
    .eq('id', requestId)
    .neq('status', 'PAGO')
    .select('id, partner_id, role, requested_amount, pix_key_used')
    .maybeSingle();

  if (!updated) return false;

  try {
    await adminSupabase.from('partner_ledger').insert({
      partner_id: updated.partner_id,
      type: 'debit',
      amount: Number(updated.requested_amount || 0),
      reason: `Saque #${requestId.substring(0, 8)} pago via Pix da subconta Asaas (ID: ${transfer?.id})`
    });
  } catch (lErr) {
    console.warn('[finalizeWithdrawalPaid] Aviso ao registrar débito em partner_ledger:', lErr);
  }

  // Se for saque de afiliado, atualizar total_withdrawn atomicamente e marcar comissões pagas em FIFO até o valor sacado
  if (String(updated.role || '').toLowerCase() === 'afiliado') {
    try {
      const withdrawnAmt = Number(updated.requested_amount || 0);
      const { data: aff } = await adminSupabase
        .from('partner_affiliates')
        .select('id, total_withdrawn')
        .eq('user_id', updated.partner_id)
        .maybeSingle();
      if (aff?.id) {
        const { error: incErr } = await adminSupabase.rpc('increment_affiliate_withdrawn', {
          p_affiliate_id: aff.id,
          p_amount: withdrawnAmt,
        });
        if (incErr) {
          const nextWithdrawn = Number((Number(aff.total_withdrawn || 0) + withdrawnAmt).toFixed(2));
          await adminSupabase
            .from('partner_affiliates')
            .update({ total_withdrawn: nextWithdrawn })
            .eq('id', aff.id);
        }

        // R75: marca como paid_out=true apenas entradas FIFO até cobrir o valor sacado (preserva saques parciais)
        const { data: unpaidRows } = await adminSupabase
          .from('affiliate_commission_ledger')
          .select('id, affiliate_amount')
          .eq('affiliate_id', aff.id)
          .eq('paid_out', false)
          .order('credited_at', { ascending: true });

        if (unpaidRows && unpaidRows.length > 0) {
          let remaining = withdrawnAmt;
          const idsToMark: string[] = [];
          for (const entry of unpaidRows) {
            const entryAmt = Number(entry.affiliate_amount || 0);
            if (entryAmt <= remaining + 0.005) {
              idsToMark.push(entry.id);
              remaining = Number((remaining - entryAmt).toFixed(2));
              if (remaining <= 0.005) break;
            }
          }
          if (idsToMark.length > 0) {
            await adminSupabase
              .from('affiliate_commission_ledger')
              .update({ paid_out: true, payout_at: nowIso })
              .in('id', idsToMark);
          }
        }
      }
    } catch (affErr) {
      console.warn('[finalizeWithdrawalPaid] Aviso ao atualizar saldo sacado do afiliado:', affErr);
    }
  }

  await logAdminAction({
    actorId,
    action: 'WITHDRAWAL_SUBCONTO_PIX_SUCCESS',
    targetType: 'WITHDRAWAL_REQUEST',
    targetId: requestId,
    beforeState: { status: 'PROCESSING' },
    afterState: {
      status: 'PAGO',
      transferId: transfer?.id,
      value: transfer?.value,
      pixKeyUsed: updated.pix_key_used
    }
  });
  return true;
}

async function applyPixState(row: any, transfer: any, actorId: string | null): Promise<ProcessApprovalResult> {
  const adminSupabase = getSupabaseAdmin();
  const transferId = String(transfer?.id || '');

  if (isTransferDone(transfer?.status)) {
    await finalizeWithdrawalPaid(row.id, transfer, actorId);
    return { success: true, status: 'PAGO', transferId, message: 'Pix confirmado pelo Asaas.' };
  }

  if (isTransferFailed(transfer?.status)) {
    const reason = transfer?.failReason || `Pix ${String(transfer?.status).toLowerCase()} no Asaas`;
    await adminSupabase
      .from('withdrawal_requests')
      .update({ status: 'FALHOU', failure_reason: reason, asaas_transfer_id: transferId || null, reviewed_at: new Date().toISOString() })
      .eq('id', row.id)
      .neq('status', 'PAGO');
    return { success: false, status: 'FALHOU', transferId, error: reason };
  }

  await adminSupabase
    .from('withdrawal_requests')
    .update({ status: 'PROCESSING', asaas_transfer_id: transferId || null, failure_reason: null })
    .eq('id', row.id)
    .neq('status', 'PAGO');
  return {
    success: true,
    status: 'PROCESSING',
    transferId,
    message: 'Pix enviado ao Asaas e aguardando confirmação. O status muda para PAGO quando o Asaas confirmar.'
  };
}

/**
 * Confirma no Asaas um saque em PROCESSING. NUNCA envia um novo Pix.
 */
export async function reconcileWithdrawal(requestId: string): Promise<ProcessApprovalResult> {
  const adminSupabase = getSupabaseAdmin();
  const { data: row } = await adminSupabase.from('withdrawal_requests').select('*').eq('id', requestId).maybeSingle();
  if (!row) return { success: false, status: 'FALHOU', error: 'Solicitação não encontrada' };
  if (row.status !== 'PROCESSING') {
    return { success: row.status === 'PAGO', status: row.status, transferId: row.asaas_transfer_id || undefined };
  }

  const isAffiliateWithdrawal = String(row.role || '').toLowerCase() === 'afiliado';
  const subKey = isAffiliateWithdrawal ? await getAsaasApiKey() : await getSubaccountKey(row.partner_id);
  if (!subKey) {
    return {
      success: false,
      status: 'PROCESSING',
      error: isAffiliateWithdrawal ? 'Chave da conta Master indisponível para confirmar o Pix' : 'Sem chave da subconta para confirmar o Pix'
    };
  }
  const subBaseUrl = getAsaasBaseUrl(subKey);

  if (row.asaas_transfer_id) {
    const res = await getTransferById(subBaseUrl, subKey, row.asaas_transfer_id);
    if (!res.ok || !res.transfer) return { success: false, status: 'PROCESSING', error: res.error };
    return applyPixState(row, res.transfer, row.reviewed_by || null);
  }

  for (const ref of candidateRefs(row)) {
    const lookup = await findTransferByExternalRef(subBaseUrl, subKey, ref, row.created_at);
    if (!lookup.ok) return { success: false, status: 'PROCESSING', error: lookup.error };
    if (lookup.transfer) return applyPixState(row, lookup.transfer, row.reviewed_by || null);
  }

  const lastTouch = new Date(row.reviewed_at || row.created_at || 0).getTime();
  if (Date.now() - lastTouch > STALE_PROCESSING_MS) {
    await adminSupabase
      .from('withdrawal_requests')
      .update({
        status: 'FALHOU',
        failure_reason: 'Nenhum Pix localizado no Asaas para este saque. Pode aprovar novamente com segurança.'
      })
      .eq('id', requestId)
      .eq('status', 'PROCESSING');
    return { success: false, status: 'FALHOU', error: 'Pix não localizado no Asaas' };
  }

  return { success: false, status: 'PROCESSING', message: 'Aguardando confirmação do Asaas.' };
}

/**
 * Aprovação de saque - modelo BaaS de subcontas:
 * 1. O Pix sai DIRETO da subconta Asaas do parceiro (o dinheiro já chegou nela pelos repasses pós-entrega).
 * 2. Destino: chave Pix cadastrada do parceiro.
 * 3. Valor: no máximo o saldo real da subconta; a tarifa Pix do Asaas é descontada do valor enviado.
 * 4. Uma referência fixa por saque (WD_<id>) e consulta prévia no Asaas garantem que não saem dois Pix.
 * 5. O saque só vira PAGO quando o Asaas confirma a transferência.
 */
export async function processWithdrawalApproval(
  requestId: string,
  actorId: string | null
): Promise<ProcessApprovalResult> {
  const adminSupabase = getSupabaseAdmin();
  const externalRef = withdrawalExternalRef(requestId);

  // 0. R34: chave Pix/CPF trocada = nenhum saque sai (nem automático nem manual) até o admin liberar
  {
    const { data: reqOwner } = await adminSupabase
      .from('withdrawal_requests')
      .select('partner_id')
      .eq('id', requestId)
      .maybeSingle();
    if (reqOwner?.partner_id) {
      const hold = await getPayoutHold(reqOwner.partner_id);
      if (hold.hold) {
        await adminSupabase
          .from('withdrawal_requests')
          .update({ failure_reason: 'Suspenso: chave Pix ou CPF/CNPJ alterado. Aguardando liberação do admin.' })
          .eq('id', requestId)
          .eq('status', 'PENDENTE');
        return { success: false, status: 'PENDENTE', error: PAYOUT_HOLD_MESSAGE };
      }
    }
  }

  // 1. Trava atômica: só PENDENTE ou FALHOU entram. PROCESSING nunca é reenviado, só confirmado.
  const { data: lockRow, error: lockErr } = await adminSupabase
    .from('withdrawal_requests')
    .update({
      status: 'PROCESSING',
      transfer_attempt_id: externalRef,
      asaas_transfer_id: null,
      failure_reason: null,
      reviewed_by: actorId,
      reviewed_at: new Date().toISOString(),
      processed_automatically: actorId === null
    })
    .eq('id', requestId)
    .in('status', ['PENDENTE', 'FALHOU'])
    .select('*')
    .maybeSingle();

  if (lockErr) {
    return { success: false, status: 'FALHOU', error: `Erro no banco de dados: ${lockErr.message}` };
  }
  if (!lockRow) {
    const { data: current } = await adminSupabase.from('withdrawal_requests').select('status').eq('id', requestId).maybeSingle();
    if (current?.status === 'PROCESSING') return reconcileWithdrawal(requestId);
    if (!current) return { success: false, status: 'FALHOU', error: 'Solicitação não encontrada.' };
    return { success: current.status === 'PAGO', status: current.status, message: `Solicitação já está ${current.status}.` };
  }

  const requestRow = lockRow;

  // 2. Parceiro
  const { data: partnerUser } = await adminSupabase.from('users').select('*').eq('id', requestRow.partner_id).maybeSingle();
  if (!partnerUser) {
    await failRequest(requestId, 'Usuário parceiro não encontrado no banco de dados.', actorId);
    return { success: false, status: 'FALHOU', error: 'Parceiro não encontrado.' };
  }

  // R79 (AL-09): bloqueia saque se conta foi suspensa/bloqueada após solicitar o saque
  const partnerModStatus = String(partnerUser.status || '').toLowerCase();
  if (['blocked', 'bloqueado', 'suspended', 'suspenso'].includes(partnerModStatus)) {
    const failMsg = 'Conta do parceiro está bloqueada ou suspensa. Saque interrompido.';
    await failRequest(requestId, failMsg, actorId);
    return { success: false, status: 'FALHOU', error: failMsg };
  }

  const isAffiliateRequest = String(requestRow.role || '').toLowerCase() === 'afiliado';

  // R79 (CR-04): Saque de AFILIADO sai da Conta Master usando a chave Pix do afiliado (pix_key_used / partner_affiliates.pix_key),
  // NUNCA da subconta operacional de loja/motoboy!
  if (isAffiliateRequest) {
    const { data: affRow } = await adminSupabase
      .from('partner_affiliates')
      .select('id, status, total_earned, total_withdrawn, pix_key, pix_key_type')
      .eq('user_id', requestRow.partner_id)
      .maybeSingle();

    if (!affRow || affRow.status !== 'active') {
      const failMsg = 'Conta de afiliado não encontrada ou inativa.';
      await failRequest(requestId, failMsg, actorId);
      return { success: false, status: 'FALHOU', error: failMsg };
    }

    const masterApiKey = await getAsaasApiKey();
    if (!masterApiKey) {
      const failMsg = 'ASAAS_API_KEY da Conta Master indisponível para pagar saque de afiliado.';
      await failRequest(requestId, failMsg, actorId);
      return { success: false, status: 'FALHOU', error: failMsg };
    }
    const masterBaseUrl = getAsaasBaseUrl(masterApiKey);

    // Idempotência na Conta Master
    const priorAff = await findTransferByExternalRef(masterBaseUrl, masterApiKey, externalRef, requestRow.created_at);
    if (!priorAff.ok) {
      const failMsg = `Não foi possível verificar Pix anteriores na Conta Master (${priorAff.error}). Tente novamente.`;
      await failRequest(requestId, failMsg, actorId);
      return { success: false, status: 'FALHOU', error: failMsg };
    }
    if (priorAff.transfer) {
      return applyPixState(requestRow, priorAff.transfer, actorId);
    }

    const availableAffiliate = Number(Math.max(0, Number(affRow.total_earned || 0) - Number(affRow.total_withdrawn || 0)).toFixed(2));
    if (availableAffiliate <= 0) {
      const failMsg = 'Afiliado sem saldo pendente de comissões disponível para saque.';
      await failRequest(requestId, failMsg, actorId);
      return { success: false, status: 'FALHOU', error: failMsg };
    }

    let masterBalance: number | null = null;
    try {
      const balRes = await fetch(`${masterBaseUrl}/finance/balance`, {
        headers: { access_token: masterApiKey },
        cache: 'no-store'
      });
      if (balRes.ok) {
        const balData = await balRes.json();
        if (typeof balData?.balance === 'number') masterBalance = Number(balData.balance);
      }
    } catch (_e) {}

    if (masterBalance === null) {
      const failMsg = 'Não foi possível consultar o saldo da Conta Master no Asaas. Tente novamente.';
      await failRequest(requestId, failMsg, actorId);
      return { success: false, status: 'FALHOU', error: failMsg };
    }

    const reqAmt = Number(requestRow.requested_amount || 0);
    const grossAff = Number(Math.min(reqAmt > 0 ? reqAmt : availableAffiliate, availableAffiliate).toFixed(2));
    if (grossAff <= 0 || masterBalance < grossAff) {
      const failMsg = `Saldo da Conta Master (R$ ${masterBalance.toFixed(2)}) insuficiente para pagar comissão do afiliado (R$ ${grossAff.toFixed(2)}).`;
      await failRequest(requestId, failMsg, actorId);
      return { success: false, status: 'FALHOU', error: failMsg };
    }

    const rawAffKey = String(requestRow.pix_key_used || affRow.pix_key || partnerUser.pix_key || partnerUser.cpf_cnpj || '').trim();
    const validatedAff = validateAndFormatPixKey(rawAffKey, affRow.pix_key_type || partnerUser.pix_key_type);
    if (!validatedAff.valid || !validatedAff.formattedKey) {
      const failMsg = `Chave Pix inválida no cadastro do afiliado: ${validatedAff.error || 'Não formatada'}`;
      await failRequest(requestId, failMsg, actorId);
      return { success: false, status: 'FALHOU', error: failMsg };
    }

    const partnerDocAff = String(partnerUser.cpf_cnpj || partnerUser.cpfCnpj || '').replace(/\D/g, '');
    if (validatedAff.type === 'CPF' || validatedAff.type === 'CNPJ') {
      if (partnerDocAff && validatedAff.formattedKey !== partnerDocAff) {
        const failMsg = 'A chave Pix CPF/CNPJ do afiliado diverge do documento cadastrado.';
        await failRequest(requestId, failMsg, actorId);
        return { success: false, status: 'FALHOU', error: failMsg };
      }
    } else if (String(process.env.PIX_ALLOW_NON_DOCUMENT_KEYS || '').toLowerCase() !== 'true') {
      const failMsg = 'O saque de afiliado requer chave Pix CPF/CNPJ de mesma titularidade.';
      await failRequest(requestId, failMsg, actorId);
      return { success: false, status: 'FALHOU', error: failMsg };
    }

    await adminSupabase
      .from('withdrawal_requests')
      .update({ requested_amount: grossAff, pix_key_used: validatedAff.formattedKey })
      .eq('id', requestId);

    let affPixRes: Response;
    let affPixData: any = null;
    try {
      affPixRes = await fetch(`${masterBaseUrl}/transfers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', access_token: masterApiKey },
        body: JSON.stringify({
          value: grossAff,
          operationType: 'PIX',
          pixAddressKey: validatedAff.formattedKey,
          pixAddressKeyType: validatedAff.type,
          description: `Comissão Afiliado AçaíFood #${requestId.substring(0, 8)}`,
          externalReference: externalRef
        })
      });
      affPixData = await affPixRes.json().catch(() => null);
    } catch (netErr: any) {
      const errMsg = netErr?.message || 'Erro de conexão com o Asaas (Conta Master)';
      await adminSupabase
        .from('withdrawal_requests')
        .update({ status: 'PROCESSING', failure_reason: `A confirmar no Asaas: ${errMsg}` })
        .eq('id', requestId);
      return { success: false, status: 'PROCESSING', error: `${errMsg}. O saque fica em processamento até o Asaas confirmar.` };
    }

    if (!affPixRes.ok || !affPixData?.id) {
      const errMsg = describeAsaasError(affPixData, affPixRes.status);
      await failRequest(requestId, `Erro Asaas Master (Afiliado): ${errMsg}`, actorId);
      return { success: false, status: 'FALHOU', error: `Falha na Conta Master Asaas: ${errMsg}` };
    }

    const affState = await applyPixState(requestRow, affPixData, actorId);
    return {
      ...affState,
      amount: grossAff,
      netAmount: grossAff,
      pixFee: 0,
      pixKeyUsed: validatedAff.formattedKey
    };
  }

  // R79 (AL-09): parceiro comum precisa continuar com subconta Asaas APPROVED na hora do pagamento
  if (String(partnerUser.asaas_account_status || '').toUpperCase() !== 'APPROVED') {
    const failMsg = `Subconta Asaas do parceiro não está aprovada (status atual: ${partnerUser.asaas_account_status || 'PENDENTE'}).`;
    await failRequest(requestId, failMsg, actorId);
    return { success: false, status: 'FALHOU', error: failMsg };
  }

  // 2.1 R47: conta vinculada a outra subconta só saca com autorização da conta principal
  const accountGroup = await getAccountGroup(requestRow.partner_id);
  if (accountGroup.isLinked && !accountGroup.canWithdraw) {
    const failMsg = 'Conta vinculada sem autorização de saque da conta principal.';
    await failRequest(requestId, failMsg, actorId);
    return { success: false, status: 'FALHOU', error: failMsg };
  }

  // 3. Chave da subconta
  const subaccountApiKey = await getSubaccountKey(requestRow.partner_id);
  if (!subaccountApiKey) {
    const failMsg = 'Subconta Asaas do parceiro não configurada ou sem chave de API em partner_secrets.';
    await failRequest(requestId, failMsg, actorId);
    return { success: false, status: 'FALHOU', error: failMsg };
  }
  const subBaseUrl = getAsaasBaseUrl(subaccountApiKey);

  // 4. Idempotência ANTES de qualquer coisa: se já existe Pix com essa referência, só acompanha
  const prior = await findTransferByExternalRef(subBaseUrl, subaccountApiKey, externalRef, requestRow.created_at);
  if (!prior.ok) {
    const failMsg = `Não foi possível verificar Pix anteriores no Asaas (${prior.error}). Nada foi enviado; tente aprovar novamente.`;
    await failRequest(requestId, failMsg, actorId);
    return { success: false, status: 'FALHOU', error: failMsg };
  }
  if (prior.transfer) {
    return applyPixState(requestRow, prior.transfer, actorId);
  }

  // 5. Leva para a subconta os pedidos entregues ainda não repassados (Master → subconta)
  const roleStr = String(requestRow.role || partnerUser.role || '').toLowerCase();
  const isDriverRole = DRIVER_ROLES.includes(roleStr);
  await settlePendingOrdersForPartner(requestRow.partner_id, isDriverRole);

  // 6. Saldo REAL da subconta
  let subBalance: number | null = null;
  try {
    const balRes = await fetch(`${subBaseUrl}/finance/balance`, {
      headers: { access_token: subaccountApiKey },
      cache: 'no-store'
    });
    if (balRes.ok) {
      const balData = await balRes.json();
      if (typeof balData?.balance === 'number') subBalance = Number(balData.balance);
    }
  } catch (balErr: any) {
    console.warn('[processWithdrawalApproval] Falha ao consultar saldo da subconta Asaas:', balErr);
  }

  if (subBalance === null) {
    const failMsg = 'Não foi possível consultar o saldo da subconta no Asaas. Nada foi enviado; tente novamente.';
    await failRequest(requestId, failMsg, actorId);
    return { success: false, status: 'FALHOU', error: failMsg };
  }
  if (subBalance <= 0) {
    const failMsg = 'A subconta Asaas do parceiro está com saldo R$ 0,00. Aguarde a confirmação dos repasses.';
    await failRequest(requestId, failMsg, actorId);
    return { success: false, status: 'FALHOU', error: failMsg };
  }

  // 6.1 Reserva da loja no modelo novo (pedidos pagos não entregues e corridas a pagar)
  let reserved = 0;
  try {
    const bal = await getPartnerAvailableBalance(requestRow.partner_id, requestRow.role || partnerUser.role);
    reserved = Number(bal.reservedBalance || 0);
  } catch (_rErr) {}
  const availableBalance = Number(Math.max(0, subBalance - reserved).toFixed(2));
  if (availableBalance <= 0) {
    const failMsg = `Saldo da subconta (R$ ${subBalance.toFixed(2)}) está reservado para pedidos em andamento e corridas a pagar (R$ ${reserved.toFixed(2)}).`;
    await failRequest(requestId, failMsg, actorId);
    return { success: false, status: 'FALHOU', error: failMsg };
  }

  // 7. Valores (consulta a tarifa REAL de transferência Pix da subconta no Asaas)
  const feeInfo = await getSubaccountPixWithdrawalFee(subBaseUrl, subaccountApiKey);
  const pixFeeFixed = feeInfo.fee;
  const requestedAmount = Number(requestRow.requested_amount || 0);
  const grossAmount = Number(Math.min(requestedAmount > 0 ? requestedAmount : availableBalance, availableBalance).toFixed(2));
  const netPixAmount = Number(Math.max(0, grossAmount - pixFeeFixed).toFixed(2));

  if (netPixAmount <= 0) {
    const failMsg = pixFeeFixed > 0
      ? `O saldo disponível (R$ ${grossAmount.toFixed(2)}) é insuficiente para cobrir a tarifa Pix do Asaas (R$ ${pixFeeFixed.toFixed(2)}).`
      : `O saldo disponível (R$ ${grossAmount.toFixed(2)}) é insuficiente para realizar o saque.`;
    await failRequest(requestId, failMsg, actorId);
    return { success: false, status: 'FALHOU', error: failMsg };
  }

  // 8. Chave Pix do parceiro
  const rawKey = String(partnerUser.pix_key || partnerUser.pixKey || partnerUser.cpf_cnpj || partnerUser.cpfCnpj || '').trim();
  const validated = validateAndFormatPixKey(rawKey, partnerUser.pix_key_type || partnerUser.pixKeyType);
  if (!validated.valid || !validated.formattedKey) {
    const failMsg = `Chave Pix inválida no cadastro do parceiro: ${validated.error || 'Não formatada'}`;
    await failRequest(requestId, failMsg, actorId);
    return { success: false, status: 'FALHOU', error: failMsg };
  }

  // 8.1 Mesma titularidade (mandato: só para conta do próprio parceiro)
  const partnerDoc = String(partnerUser.cpf_cnpj || partnerUser.cpfCnpj || '').replace(/\D/g, '');
  if (validated.type === 'CPF' || validated.type === 'CNPJ') {
    if (!partnerDoc || validated.formattedKey !== partnerDoc) {
      const failMsg = 'A chave Pix CPF/CNPJ cadastrada é de outro documento. O saque só vai para chave do próprio parceiro.';
      await failRequest(requestId, failMsg, actorId);
      return { success: false, status: 'FALHOU', error: failMsg };
    }
  } else if (String(process.env.PIX_ALLOW_NON_DOCUMENT_KEYS || '').toLowerCase() !== 'true') {
    // E-mail, telefone ou chave aleatória: ainda não há como confirmar o titular antes do envio
    const failMsg = 'Por enquanto o saque só vai para chave Pix CPF/CNPJ do próprio parceiro. Cadastre essa chave na sua conta.';
    await failRequest(requestId, failMsg, actorId);
    return { success: false, status: 'FALHOU', error: failMsg };
  }

  // Grava valor e chave antes de enviar (auditoria)
  await adminSupabase
    .from('withdrawal_requests')
    .update({ requested_amount: grossAmount, pix_key_used: validated.formattedKey })
    .eq('id', requestId);

  // 9. Garante webhook TRANSFER_* na subconta (ex.: motoboys) e envia Pix direto da subconta
  await ensureSubaccountTransferWebhook(requestRow.partner_id).catch(() => {});

  let pixRes: Response;
  let pixData: any = null;
  try {
    pixRes = await fetch(`${subBaseUrl}/transfers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', access_token: subaccountApiKey },
      body: JSON.stringify({
        value: netPixAmount,
        operationType: 'PIX',
        pixAddressKey: validated.formattedKey,
        pixAddressKeyType: validated.type,
        description: `Saque AçaíFood Pix #${requestId.substring(0, 8)}`,
        externalReference: externalRef
      })
    });
    pixData = await pixRes.json().catch(() => null);
  } catch (netErr: any) {
    // Resposta perdida: o Pix pode ter saído. Fica PROCESSING; a reconciliação confirma pela referência fixa.
    const errMsg = netErr?.message || 'Erro de conexão com o Asaas da subconta';
    await adminSupabase
      .from('withdrawal_requests')
      .update({ status: 'PROCESSING', failure_reason: `A confirmar no Asaas: ${errMsg}` })
      .eq('id', requestId);
    return { success: false, status: 'PROCESSING', error: `${errMsg}. O saque fica em processamento até o Asaas confirmar.` };
  }

  if (!pixRes.ok || !pixData?.id) {
    const errMsg = describeAsaasError(pixData, pixRes.status);
    await failRequest(requestId, `Erro Asaas Subconta: ${errMsg}`, actorId);
    return { success: false, status: 'FALHOU', error: `Falha na subconta Asaas: ${errMsg}` };
  }

  console.log(`[processWithdrawalApproval] Pix criado na subconta: ID ${pixData.id} | Líquido R$ ${netPixAmount} | Status ${pixData.status}`);

  const state = await applyPixState(requestRow, pixData, actorId);
  return {
    ...state,
    amount: grossAmount,
    netAmount: netPixAmount,
    pixFee: pixFeeFixed,
    pixKeyUsed: validated.formattedKey,
    message: state.status === 'PAGO'
      ? `Saque de R$ ${grossAmount.toFixed(2)} pago: R$ ${netPixAmount.toFixed(2)} enviados via Pix da subconta Asaas do parceiro (tarifa Asaas: R$ ${pixFeeFixed.toFixed(2)}).`
      : state.status === 'PROCESSING'
        ? `Pix de R$ ${netPixAmount.toFixed(2)} enviado da subconta do parceiro e aguardando confirmação do Asaas (tarifa: R$ ${pixFeeFixed.toFixed(2)}).`
        : state.message
  };
}

/**
 * Mantida por compatibilidade (webhook e reconciliação). Apenas confirma; nunca envia Pix novo.
 */
export async function executeSubaccountPixPayout(requestId: string): Promise<ProcessApprovalResult> {
  return reconcileWithdrawal(requestId);
}

/** Usado por quem só precisa saber se o papel é de entregador. */
export function isDriverRoleName(role?: string | null): boolean {
  return DRIVER_ROLES.includes(String(role || '').toLowerCase());
}
