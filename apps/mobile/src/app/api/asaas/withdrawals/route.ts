import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { getPartnerAvailableBalance, reconcilePartnerWithdrawals } from '@/lib/partnerBalance';
import { authorizeRequest } from '@/lib/apiAuth';
import { settlePendingOrdersForPartner } from '@/lib/orderSettlements';
import { getPayoutHold, isInstantPayoutEnabled, PAYOUT_HOLD_MESSAGE } from '@/lib/payoutHold';
import { processWithdrawalApproval, getSubaccountPixWithdrawalFee } from '@/lib/withdrawalApproval';
import { getAccountGroup } from '@/lib/accountGroup';
import { getPartnerCtx } from '@/lib/paymentAccount';
import { getPlatformConfig } from '@/lib/platformConfig';

const LINKED_NO_WITHDRAW_MSG = 'Esta conta recebe pela conta de recebimento da sua conta principal (mesmo CPF/CNPJ). O saque está liberado na conta principal ou com autorização dela.';

export const dynamic = 'force-dynamic';

function getAppRole(profileRole?: string) {
  const roleStr = String(profileRole || '').toUpperCase();
  if (roleStr === 'PARTNER' || roleStr === 'LOJA' || roleStr === 'BATEDEIRA') return 'loja';
  if (roleStr === 'SUPPLIER' || roleStr === 'FORNECEDOR') return 'fornecedor';
  if (roleStr === 'COURIER' || roleStr === 'MOTORISTA' || roleStr === 'MOTOBOY' || roleStr === 'CAMINHAO' || roleStr === 'DRIVER') return 'motorista';
  if (roleStr === 'ADMIN' || roleStr === 'ADMINISTRADOR') return 'admin';
  if (roleStr === 'AFILIADO' || roleStr === 'AFFILIATE') return 'afiliado';
  return 'cliente';
}

export async function GET(request: Request) {
  try {
    const auth = await authorizeRequest(request, ['loja', 'fornecedor', 'motorista', 'admin', 'afiliado'], { allowBlocked: true });
    if (!auth.authorized || !auth.profile) {
      return NextResponse.json({ error: auth.error || 'Não autorizado. Apenas parceiros podem consultar saques.' }, { status: 401 });
    }

    const user = auth.profile;
    const role = auth.resolvedRole || getAppRole(user.role);
    const adminSupabase = getSupabaseAdmin();

    // R56: Consulta de saque para parceiro afiliado
    if (role === 'afiliado') {
      const { data: aff } = await adminSupabase
        .from('partner_affiliates')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      const earned = Number(aff?.total_earned || 0);
      const withdrawn = Number(aff?.total_withdrawn || 0);
      const available = Math.max(0, Number((earned - withdrawn).toFixed(2)));

      const affCfg = await getPlatformConfig<{ min_withdrawal?: number }>('affiliate_settings');
      const affMinWithdrawal = Number(affCfg?.min_withdrawal ?? 20.00);

      const { data: pendingRows } = await adminSupabase
        .from('withdrawal_requests')
        .select('*')
        .eq('partner_id', user.id)
        .in('status', ['PENDENTE', 'APROVADO', 'PROCESSING'])
        .order('created_at', { ascending: false })
        .limit(1);

      return NextResponse.json({
        success: true,
        totalDisponivel: available,
        totalBloqueado: 0,
        pedidosAguardandoEntrega: 0,
        subcontaAsaas: {
          walletId: aff?.asaas_wallet_id || null,
          status: aff?.status === 'active' ? 'APPROVED' : 'PENDING',
          approved: aff?.status === 'active'
        },
        minWithdrawalValue: affMinWithdrawal,
        withdrawalPixFee: 0,
        pendingRequest: pendingRows && pendingRows.length > 0 ? pendingRows[0] : null,
        payoutHold: false,
        instantPayout: false,
        sharedAccount: { isShared: false, isOwner: true, isLinked: false, canWithdraw: true, members: 1 }
      });
    }

    // 0. Confirma saques em processamento e leva para a subconta as entregas ainda não repassadas
    await reconcilePartnerWithdrawals(user.id, role);
    await settlePendingOrdersForPartner(user.id, role === 'motorista');

    // 1. Obter valor mínimo de saque em platform_settings (linha principal)
    const { data: ps } = await adminSupabase
      .from('platform_settings')
      .select('min_withdrawal_value')
      .is('key', null)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    const minWithdrawalValue = Number(ps?.min_withdrawal_value ?? 20.00);

    // Situação da subconta Asaas (saque só para walletId de subconta APPROVED)
    const { data: acct } = await adminSupabase
      .from('users')
      .select('asaas_account_status, asaas_wallet_id')
      .eq('id', user.id)
      .maybeSingle();
    const accountStatus = String(acct?.asaas_account_status || 'PENDING_DOCUMENTS');
    const accountApproved = accountStatus === 'APPROVED' && Boolean(String(acct?.asaas_wallet_id || '').trim());

    // 2. Obter saldo disponível recalculado
    const balanceInfo = await getPartnerAvailableBalance(user.id, role);
    // R47: contas que usam a mesma subconta (mesmo CPF/CNPJ)
    const group = await getAccountGroup(user.id);

    // 3. Buscar se já existe solicitação PENDENTE ou PROCESSING ativa (em qualquer conta do grupo)
    const { data: pendingRows } = await adminSupabase
      .from('withdrawal_requests')
      .select('*')
      .in('partner_id', group.memberIds)
      .in('status', ['PENDENTE', 'APROVADO', 'PROCESSING'])
      .order('created_at', { ascending: false })
      .limit(1);

    let pendingRequest = pendingRows && pendingRows.length > 0 ? pendingRows[0] : null;

    // 4. Histórico recente das últimas 10 solicitações
    const { data: recentRequests } = await adminSupabase
      .from('withdrawal_requests')
      .select('*')
      .eq('partner_id', user.id)
      .order('created_at', { ascending: false })
      .limit(10);

    const payoutHold = await getPayoutHold(user.id);
    const instantPayout = await isInstantPayoutEnabled();
    const canRequest = accountApproved && group.canWithdraw && !pendingRequest && !payoutHold.hold && balanceInfo.totalDisponivel >= minWithdrawalValue;

    // Tarifa real de saque Pix na subconta Asaas (0 enquanto dentro da franquia mensal gratuita)
    let withdrawalPixFee = 0;
    let freeTransfersRemaining: number | null = null;
    try {
      const subCtx = await getPartnerCtx(user.id);
      if (subCtx) {
        const feeInfo = await getSubaccountPixWithdrawalFee(subCtx.baseUrl, subCtx.apiKey);
        withdrawalPixFee = feeInfo.fee;
        freeTransfersRemaining = feeInfo.freeRemaining;
      }
    } catch (_feeErr) {}

    return NextResponse.json({
      success: true,
      partnerId: user.id,
      totalDisponivel: balanceInfo.totalDisponivel,
      orderIds: balanceInfo.orderIds,
      quantidadePedidos: balanceInfo.quantidadePedidos,
      mirroredFromAsaas: balanceInfo.mirroredFromAsaas ?? false,
      subaccountBalance: balanceInfo.subaccountBalance,
      internalOrderBalance: balanceInfo.internalOrderBalance,
      reservedBalance: balanceInfo.reservedBalance ?? 0,
      minWithdrawalValue,
      withdrawalPixFee,
      freeTransfersRemaining,
      canRequest,
      accountStatus,
      accountApproved,
      pendingRequest,
      recentRequests: recentRequests || [],
      payoutHold: payoutHold.hold,
      payoutHoldMessage: payoutHold.hold ? PAYOUT_HOLD_MESSAGE : null,
      instantPayout,
      sharedAccount: {
        isShared: group.memberIds.length > 1,
        isOwner: group.isOwner,
        isLinked: group.isLinked,
        canWithdraw: group.canWithdraw,
        members: group.memberIds.length,
        message: group.isLinked && !group.canWithdraw ? LINKED_NO_WITHDRAW_MSG : null
      }
    });
  } catch (err: any) {
    console.error('[API /api/asaas/withdrawals GET] Erro:', err);
    return NextResponse.json({ error: err.message || 'Erro interno ao consultar saques.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authorizeRequest(request, ['loja', 'fornecedor', 'motorista', 'admin', 'afiliado'], { allowBlocked: true });
    if (!auth.authorized || !auth.profile) {
      return NextResponse.json({ error: auth.error || 'Não autorizado. Apenas parceiros podem solicitar saques.' }, { status: 401 });
    }

    const user = auth.profile;
    const role = auth.resolvedRole || getAppRole(user.role);
    const adminSupabase = getSupabaseAdmin();
    const body = await request.json().catch(() => ({}));

    // Conta bloqueada/suspensa pela moderação não pode solicitar nem receber saque
    const userStatusAll = String(user.status || '').toLowerCase();
    if (['blocked', 'bloqueado', 'suspended', 'suspenso'].includes(userStatusAll)) {
      return NextResponse.json({ error: 'Sua conta está bloqueada ou suspensa. Fale com o suporte.' }, { status: 403 });
    }

    // R56: Solicitação de saque de parceiro afiliado
    if (role === 'afiliado') {
      const { data: aff } = await adminSupabase
        .from('partner_affiliates')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!aff || aff.status !== 'active') {
        return NextResponse.json({ error: 'Conta de parceiro afiliado não está ativa para saques.' }, { status: 400 });
      }

      // R64 (auditoria A3): conta bloqueada/suspensa não saca comissão
      const userStatus = String(user.status || '').toLowerCase();
      if (['blocked', 'bloqueado', 'suspended', 'suspenso'].includes(userStatus)) {
        return NextResponse.json({ error: 'Sua conta está bloqueada ou suspensa. Fale com o suporte.' }, { status: 403 });
      }

      // R64: saque só para a chave Pix cadastrada do afiliado (nunca uma chave enviada pelo app)
      let affPixKey = String(aff.pix_key || '').trim();
      if (!affPixKey) {
        // Sem chave definida pelo admin: usa o CPF/CNPJ do próprio titular (mesma titularidade)
        const { data: affUser } = await adminSupabase.from('users').select('cpf_cnpj').eq('id', user.id).maybeSingle();
        const doc = String(affUser?.cpf_cnpj || '').replace(/\D/g, '');
        if (doc.length === 11 || doc.length === 14) affPixKey = doc;
      }
      if (!affPixKey) {
        return NextResponse.json({ error: 'Cadastre sua chave Pix (CPF ou CNPJ do titular) com o suporte antes de solicitar saque.' }, { status: 400 });
      }
      const affPayoutHold = await getPayoutHold(user.id);
      if (affPayoutHold.hold) {
        return NextResponse.json({ error: PAYOUT_HOLD_MESSAGE, code: 'PAYOUT_HOLD' }, { status: 403 });
      }

      const { data: existingAffPending } = await adminSupabase
        .from('withdrawal_requests')
        .select('id, status')
        .eq('partner_id', user.id)
        .in('status', ['PENDENTE', 'APROVADO', 'PROCESSING'])
        .limit(1);

      if (existingAffPending && existingAffPending.length > 0) {
        return NextResponse.json({ error: 'Você já possui uma solicitação de saque em andamento. Aguarde a conclusão.' }, { status: 400 });
      }

      const affCfg = await getPlatformConfig<{ min_withdrawal?: number }>('affiliate_settings');
      const available = Math.max(0, Number(aff.total_earned || 0) - Number(aff.total_withdrawn || 0));
      const requested = body?.amount !== undefined ? Number(String(body.amount).replace(',', '.')) : available;
      const minWithdrawal = Number(affCfg?.min_withdrawal ?? 20.00);

      if (!Number.isFinite(requested) || requested < minWithdrawal) {
        return NextResponse.json({ error: `O valor mínimo para saque é R$ ${minWithdrawal.toFixed(2)}.` }, { status: 400 });
      }

      if (requested > available + 0.001) {
        return NextResponse.json({ error: `Saldo insuficiente. Disponível para saque: R$ ${available.toFixed(2)}.` }, { status: 400 });
      }

      const { data: newReq, error: insErr } = await adminSupabase
        .from('withdrawal_requests')
        .insert({
          partner_id: user.id,
          role: 'afiliado',
          requested_amount: Number(requested.toFixed(2)),
          order_ids: [],
          status: 'PENDENTE',
          pix_key_used: affPixKey,
        })
        .select()
        .single();

      if (insErr) {
        if ((insErr as any).code === '23505') {
          return NextResponse.json({ error: 'Você já possui uma solicitação de saque em andamento. Aguarde a conclusão.' }, { status: 400 });
        }
        return NextResponse.json({ error: 'Não foi possível registrar o saque. Tente novamente.' }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        message: 'Solicitação de saque de comissão enviada com sucesso.',
        withdrawalRequest: newReq,
      });
    }

    // 0. R34: chave Pix/CPF trocada = saque suspenso até o admin liberar
    const payoutHold = await getPayoutHold(user.id);
    if (payoutHold.hold) {
      return NextResponse.json({ error: PAYOUT_HOLD_MESSAGE, code: 'PAYOUT_HOLD' }, { status: 403 });
    }

    // 0.1 R47: conta vinculada à subconta de outra conta só saca com autorização da principal
    const group = await getAccountGroup(user.id);
    if (group.isLinked && !group.canWithdraw) {
      return NextResponse.json({ error: LINKED_NO_WITHDRAW_MSG, code: 'LINKED_NO_WITHDRAW' }, { status: 403 });
    }

    // 1. Revalidar se já existe solicitação PENDENTE, APROVADO ou PROCESSING (em qualquer conta do grupo)
    const { data: pendingRows } = await adminSupabase
      .from('withdrawal_requests')
      .select('id, status, requested_amount, created_at')
      .in('partner_id', group.memberIds)
      .in('status', ['PENDENTE', 'APROVADO', 'PROCESSING'])
      .limit(1);

    if (pendingRows && pendingRows.length > 0) {
      return NextResponse.json({
        error: group.memberIds.length > 1
          ? 'Já existe um saque em andamento nesta conta de recebimento (pode ter sido pedido por outra conta sua com o mesmo CPF/CNPJ). Aguarde a conclusão.'
          : 'Você já possui uma solicitação de saque em andamento (Pendente ou Em Processamento). Aguarde a conclusão antes de solicitar novamente.',
        pendingRequest: pendingRows[0]
      }, { status: 400 });
    }

    // 2. Obter valor mínimo de saque (linha principal)
    const { data: ps } = await adminSupabase
      .from('platform_settings')
      .select('min_withdrawal_value')
      .is('key', null)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    const minWithdrawalValue = Number(ps?.min_withdrawal_value ?? 20.00);

    // 3. Leva para a subconta as entregas ainda não repassadas e lê o saldo REAL da subconta
    await settlePendingOrdersForPartner(user.id, role === 'motorista');
    const balanceInfo = await getPartnerAvailableBalance(user.id, role);

    if (!balanceInfo.mirroredFromAsaas) {
      return NextResponse.json({
        error: 'Não foi possível consultar o saldo da sua conta Asaas agora. Tente novamente em alguns minutos.'
      }, { status: 503 });
    }

    if (balanceInfo.totalDisponivel < minWithdrawalValue) {
      return NextResponse.json({
        error: `Saldo insuficiente para saque. O valor mínimo é R$ ${minWithdrawalValue.toFixed(2)}, e seu saldo atual é R$ ${balanceInfo.totalDisponivel.toFixed(2)}.`
      }, { status: 400 });
    }

    // 3.1 R34: valor escolhido pelo parceiro (vazio = todo o saldo livre)
    let requestedAmount = Number(balanceInfo.totalDisponivel.toFixed(2));
    if (body?.amount !== undefined && body?.amount !== null && String(body.amount).trim() !== '') {
      const asked = Number(String(body.amount).replace(',', '.'));
      if (!Number.isFinite(asked) || asked <= 0) {
        return NextResponse.json({ error: 'Valor de saque inválido.' }, { status: 400 });
      }
      const askedR = Number(asked.toFixed(2));
      if (askedR < minWithdrawalValue) {
        return NextResponse.json({ error: `O valor mínimo de saque é R$ ${minWithdrawalValue.toFixed(2)}.` }, { status: 400 });
      }
      if (askedR > requestedAmount + 0.001) {
        return NextResponse.json({ error: `O valor pedido é maior que o saldo livre (R$ ${requestedAmount.toFixed(2)}).` }, { status: 400 });
      }
      requestedAmount = askedR;
    }

    // 4. Saque só para a subconta Asaas aprovada do próprio parceiro (walletId)
    const { data: acct } = await adminSupabase
      .from('users')
      .select('asaas_account_status, asaas_wallet_id')
      .eq('id', user.id)
      .maybeSingle();
    const rawWalletId = String(acct?.asaas_wallet_id || '').trim();
    if (acct?.asaas_account_status !== 'APPROVED' || !rawWalletId) {
      return NextResponse.json({
        error: 'Sua conta Asaas ainda não foi aprovada. Envie os documentos em "Minha conta Asaas" para liberar o saque.',
        code: 'ACCOUNT_NOT_APPROVED'
      }, { status: 400 });
    }

    // 4.5. Fase 1.4: Invalidar solicitações com status FALHOU anteriores do mesmo parceiro
    try {
      await adminSupabase
        .from('withdrawal_requests')
        .update({
          status: 'REJEITADO',
          failure_reason: 'Substituído por nova solicitação de saque'
        })
        .eq('partner_id', user.id)
        .eq('status', 'FALHOU');
    } catch (_updFailErr) {
      console.warn("Aviso ao arquivar saques FALHOU anteriores:", _updFailErr);
    }

    // 5. Inserir a solicitação de saque com status PENDENTE
    // R47: account_group_id + índice único no banco = no máximo UM saque aberto por subconta,
    // mesmo com pedidos simultâneos de contas diferentes do mesmo CPF/CNPJ.
    const baseRow: any = {
      partner_id: user.id,
      role,
      requested_amount: requestedAmount,
      // O saque usa só o saldo da subconta; os pedidos são controlados pelos repasses (settlements)
      order_ids: [],
      status: 'PENDENTE'
    };
    let { data: newRequest, error: insErr } = await adminSupabase
      .from('withdrawal_requests')
      .insert({ ...baseRow, account_group_id: group.ownerId })
      .select()
      .single();
    if (insErr && (insErr as any).code === '23505') {
      return NextResponse.json({
        error: 'Já existe um saque em andamento nesta conta de recebimento. Aguarde a conclusão antes de pedir outro.'
      }, { status: 400 });
    }
    if (insErr && /account_group_id/i.test(insErr.message || '')) {
      // Banco ainda sem a migration R47: grava como antes (só é seguro sem contas vinculadas)
      if (group.memberIds.length > 1) {
        return NextResponse.json({ error: 'Saque temporariamente indisponível para contas vinculadas. Fale com o suporte.' }, { status: 503 });
      }
      ({ data: newRequest, error: insErr } = await adminSupabase
        .from('withdrawal_requests')
        .insert(baseRow)
        .select()
        .single());
    }

    if (insErr || !newRequest) {
      console.error('Erro ao inserir solicitação de saque:', insErr);
      return NextResponse.json({ error: 'Erro ao registrar solicitação de saque no banco de dados.' }, { status: 500 });
    }

    let pixFee = 0;
    try {
      const subCtx = await getPartnerCtx(user.id);
      if (subCtx) {
        const feeInfo = await getSubaccountPixWithdrawalFee(subCtx.baseUrl, subCtx.apiKey);
        pixFee = feeInfo.fee;
      }
    } catch (_fErr) {}
    const netVal = Math.max(0, Number((requestedAmount - pixFee).toFixed(2)));
    const feeLabel = pixFee > 0 ? `tarifa Asaas: R$ ${pixFee.toFixed(2)}` : 'tarifa Asaas: isenta';

    // 6. R34: saque na hora — paga já, com as mesmas conferências da aprovação manual
    if (await isInstantPayoutEnabled()) {
      try {
        const result = await processWithdrawalApproval(newRequest.id, null);
        if (result.success || result.status === 'PROCESSING') {
          return NextResponse.json({
            success: true,
            instant: true,
            message: result.message || `Saque de R$ ${requestedAmount.toFixed(2)} enviado via Pix para a sua chave (${feeLabel}).`,
            request: { ...newRequest, status: result.status }
          });
        }
        if (result.status === 'PENDENTE') {
          return NextResponse.json({
            success: true,
            instant: false,
            message: result.error || 'Solicitação registrada. Aguardando liberação.',
            request: newRequest
          });
        }
        return NextResponse.json({ error: result.error || 'Não foi possível concluir o saque agora.', request: { ...newRequest, status: result.status } }, { status: 400 });
      } catch (instErr: any) {
        console.error('[Saque na hora] Erro:', instErr?.message || instErr);
        return NextResponse.json({
          success: true,
          instant: false,
          message: 'Solicitação registrada. O pagamento será concluído em instantes ou pelo administrador.',
          request: newRequest
        });
      }
    }

    return NextResponse.json({
      success: true,
      message: `Solicitação de saque de R$ ${requestedAmount.toFixed(2)} enviada! Líquido de R$ ${netVal.toFixed(2)} será transferido via Pix após aprovação (${feeLabel}).`,
      request: newRequest
    });
  } catch (err: any) {
    console.error('[API /api/asaas/withdrawals POST] Erro:', err);
    return NextResponse.json({ error: err.message || 'Erro interno ao criar solicitação de saque.' }, { status: 500 });
  }
}
