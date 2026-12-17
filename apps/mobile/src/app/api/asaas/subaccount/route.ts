import { NextResponse } from 'next/server';
import { authorizeRequest, isAdminAuth, unauthorizedResponse } from '@/lib/apiAuth';
import { getAsaasApiKey, getAsaasBaseUrl } from '@/lib/asaasConfig';
import { CURRENT_TERMS_VERSION, SUBACCOUNT_REQUIRED_DOCS } from '@/lib/legalVersions';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { logAdminAction } from '@/lib/adminAudit';
import { loadSubaccountUser, countOpenWithdrawals, closeSubaccountInAsaas, unlinkSubaccount } from '@/lib/asaasSubaccountClose';
import { logAsaasRequest } from '@/lib/asaasRequestLog';
import { cleanDoc, maskEmail } from '@/lib/accountGroup';
import { cpfCnpjErrorMessage, isValidCpfCnpj, onlyDocDigits } from '@/lib/document';
import { checkSubaccountCostGate, releaseFounderReservation } from '@/lib/subaccountCostGate';
import { normalizeCanonicalAppBaseUrl, SUBACCOUNT_FINANCIAL_WEBHOOK_EVENTS } from '@/lib/paymentAccount';

export const dynamic = 'force-dynamic';

// Eventos de situação da conta (docs.asaas.com → "Eventos para verificar situação da conta")
const ACCOUNT_STATUS_EVENTS = [
  'ACCOUNT_STATUS_BANK_ACCOUNT_INFO_APPROVED',
  'ACCOUNT_STATUS_BANK_ACCOUNT_INFO_AWAITING_APPROVAL',
  'ACCOUNT_STATUS_BANK_ACCOUNT_INFO_PENDING',
  'ACCOUNT_STATUS_BANK_ACCOUNT_INFO_REJECTED',
  'ACCOUNT_STATUS_COMMERCIAL_INFO_APPROVED',
  'ACCOUNT_STATUS_COMMERCIAL_INFO_AWAITING_APPROVAL',
  'ACCOUNT_STATUS_COMMERCIAL_INFO_PENDING',
  'ACCOUNT_STATUS_COMMERCIAL_INFO_REJECTED',
  'ACCOUNT_STATUS_COMMERCIAL_INFO_EXPIRING_SOON',
  'ACCOUNT_STATUS_COMMERCIAL_INFO_EXPIRED',
  'ACCOUNT_STATUS_DOCUMENT_APPROVED',
  'ACCOUNT_STATUS_DOCUMENT_AWAITING_APPROVAL',
  'ACCOUNT_STATUS_DOCUMENT_PENDING',
  'ACCOUNT_STATUS_DOCUMENT_REJECTED',
  'ACCOUNT_STATUS_GENERAL_APPROVAL_APPROVED',
  'ACCOUNT_STATUS_GENERAL_APPROVAL_AWAITING_APPROVAL',
  'ACCOUNT_STATUS_GENERAL_APPROVAL_PENDING',
  'ACCOUNT_STATUS_GENERAL_APPROVAL_REJECTED'
];

function getAppBaseUrl(request: Request): string {
  const fromEnv = normalizeCanonicalAppBaseUrl(process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || '');
  if (fromEnv) return fromEnv;
  return normalizeCanonicalAppBaseUrl(new URL(request.url).origin);
}

export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin', 'loja', 'fornecedor', 'motorista']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const body = await request.json();
    const {
      userId,
      name,
      email,
      cpfCnpj,
      phone,
      endereco,
      addressNumber,
      bairro,
      cidade,
      estado,
      uf,
      cep,
      postalCode,
      birthDate,
      monthlyIncome,
      incomeValue,
      companyType
    } = body;

    const supabase = getSupabaseAdmin();

    const isAdmin = isAdminAuth(auth);
    const callerId = auth.user?.id || auth.profile?.id;
    const effectiveUserId = String(userId || (!isAdmin ? callerId || '' : '')).trim();

    if (!effectiveUserId) {
      return NextResponse.json(
        { error: 'userId é obrigatório' },
        { status: 400 }
      );
    }

    if (!isAdmin && callerId !== effectiveUserId) {
      return NextResponse.json({ error: 'Você só pode vincular uma subconta ao seu próprio perfil de usuário.' }, { status: 403 });
    }

    // Carrega dados autoritativos do cadastro no Supabase para fallback seguro de nome, e-mail e CPF/CNPJ
    // (evita erro quando o estado em memória do cliente perde campos privados após reload/GPS).
    const { data: docRow, error: docReadErr } = await supabase
      .from('users')
      .select('name, email, cpf_cnpj, pix_key, asaas_account_id')
      .eq('id', effectiveUserId)
      .maybeSingle();
    if (docReadErr || !docRow) {
      return NextResponse.json({ error: 'Não foi possível ler o seu cadastro. Tente novamente.' }, { status: 500 });
    }

    const effectiveName = String(name || docRow.name || '').trim();
    const effectiveEmail = String(
      email || docRow.email || (callerId === effectiveUserId ? auth.user?.email || '' : '')
    ).trim().toLowerCase();
    const effectiveCpfCnpjInput = String(cpfCnpj || docRow.cpf_cnpj || '').trim();

    const missingIdentity: string[] = [];
    if (!effectiveName) missingIdentity.push('nome');
    if (!effectiveEmail) missingIdentity.push('e-mail');
    if (!effectiveCpfCnpjInput) missingIdentity.push('CPF/CNPJ');
    if (missingIdentity.length > 0) {
      return NextResponse.json(
        { error: `Dados obrigatórios ausentes no cadastro: ${missingIdentity.join(', ')}.` },
        { status: 400 }
      );
    }

    const cleanCpfCnpj = effectiveCpfCnpjInput.replace(/\D/g, '');
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const isCpf = cleanCpfCnpj.length === 11;
    const isCnpj = cleanCpfCnpj.length === 14;

    if (!isCpf && !isCnpj) {
      return NextResponse.json({ error: 'CPF deve conter 11 dígitos ou CNPJ 14 dígitos válidos' }, { status: 400 });
    }

    // R59: confere os dígitos verificadores antes de chegar ao Asaas
    const docError = cpfCnpjErrorMessage(cleanCpfCnpj);
    if (docError) {
      return NextResponse.json({ error: docError }, { status: 400 });
    }

    // Celular obrigatório no POST /v3/accounts (DDD + número)
    const mobileDigits = cleanPhone.startsWith('55') && cleanPhone.length >= 12 ? cleanPhone.slice(2) : cleanPhone;
    if (mobileDigits.length !== 10 && mobileDigits.length !== 11) {
      return NextResponse.json({ error: 'Celular com DDD é obrigatório para abrir a subconta (ex.: 91 98888-7777)' }, { status: 400 });
    }

    const effectivePostalCode = String(postalCode || cep || '').replace(/\D/g, '');
    if (!effectivePostalCode || effectivePostalCode.length !== 8) {
      return NextResponse.json({ error: 'CEP válido com 8 dígitos é obrigatório para abertura da subconta bancária' }, { status: 400 });
    }

    let effectiveBirthDate: string | undefined = undefined;
    let effectiveIncome: number = Number(incomeValue || monthlyIncome || 0);
    let effectiveCompanyType: string | undefined = undefined;

    if (effectiveIncome <= 0 || isNaN(effectiveIncome)) {
      return NextResponse.json({ error: 'Renda/Faturamento mensal declarado é obrigatório para conformidade bancária (Asaas BaaS)' }, { status: 400 });
    }

    if (isCpf) {
      if (!birthDate || !String(birthDate).match(/^\d{4}-\d{2}-\d{2}$/)) {
        return NextResponse.json({ error: 'Data de nascimento real (AAAA-MM-DD) é obrigatória para cadastro com CPF' }, { status: 400 });
      }
      const bDate = new Date(birthDate);
      const ageYears = (Date.now() - bDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
      if (isNaN(ageYears) || ageYears < 18 || ageYears > 120) {
        return NextResponse.json({ error: 'Titular da subconta deve possuir no mínimo 18 anos completos' }, { status: 400 });
      }
      effectiveBirthDate = birthDate;
    } else {
      const allowedCompanyTypes = ['MEI', 'LIMITED', 'INDIVIDUAL', 'ASSOCIATION'];
      const cType = String(companyType || '').toUpperCase().trim();
      if (!allowedCompanyTypes.includes(cType)) {
        return NextResponse.json({ error: `Tipo societário inválido para CNPJ. Escolha entre: ${allowedCompanyTypes.join(', ')}` }, { status: 400 });
      }
      effectiveCompanyType = cType;
    }

    // Endereço: nada de valores inventados (cl. 8.2.3). O Asaas exige rua, número,
    // bairro e CEP; cidade e UF são deduzidas do CEP pelo próprio Asaas.
    const rawStreet = String(endereco || '').trim();
    const addressMatch = rawStreet.match(/,?\s*(\d+[^\s,]*)/);
    const effectiveAddressNumber = String(addressNumber || (addressMatch ? addressMatch[1] : '') || '').trim();
    const addressStreet = rawStreet.replace(/,?\s*\d+[^\s,]*/, '').trim() || rawStreet;
    const effectiveProvince = String(bairro || '').trim();
    const userState = String(estado || uf || '').trim().toUpperCase();
    const missingAddress: string[] = [];
    if (!addressStreet) missingAddress.push('endereço (rua)');
    if (!effectiveAddressNumber) missingAddress.push('número');
    if (!effectiveProvince) missingAddress.push('bairro');
    if (missingAddress.length > 0) {
      return NextResponse.json({ error: `Dados de endereço obrigatórios para a subconta: ${missingAddress.join(', ')}` }, { status: 400 });
    }
    // R59: o app não grava CPF/CNPJ direto no banco (bloqueado desde a R12). Aqui, com a
    // chave de servidor, o CPF/CNPJ é salvo apenas se o perfil ainda não tem um válido e
    // ainda não existe subconta Asaas. Um CPF/CNPJ válido já cadastrado nunca é trocado.
    {
      const storedDoc = onlyDocDigits(docRow.cpf_cnpj);
      if (isValidCpfCnpj(storedDoc)) {
        if (storedDoc !== cleanCpfCnpj) {
          return NextResponse.json(
            { error: 'O CPF/CNPJ informado é diferente do que está no seu cadastro. Para trocar, fale com o suporte.' },
            { status: 400 }
          );
        }
      } else if (docRow.asaas_account_id && !isAdmin) {
        return NextResponse.json(
          { error: 'Sua conta de pagamento já existe. Para corrigir o CPF/CNPJ, fale com o suporte.' },
          { status: 409 }
        );
      } else {
        const storedPix = onlyDocDigits(docRow.pix_key);
        const docUpdate: Record<string, string> = { cpf_cnpj: cleanCpfCnpj };
        // A chave Pix dos parceiros é o próprio CPF/CNPJ: preenche se estiver vazia ou se era o documento antigo
        if (!storedPix || (storedDoc && storedPix === storedDoc)) docUpdate.pix_key = cleanCpfCnpj;
        const { error: docSaveErr } = await supabase.from('users').update(docUpdate).eq('id', effectiveUserId);
        if (docSaveErr) {
          console.error('[Subaccount] Falha ao salvar CPF/CNPJ:', docSaveErr.message);
          return NextResponse.json({ error: 'Não foi possível salvar o CPF/CNPJ. Tente novamente.' }, { status: 500 });
        }
        await logAsaasRequest({
          userId: effectiveUserId, action: 'CPF_CNPJ_SAVED_BY_SERVER',
          responseBody: { hadPrevious: !!storedDoc, pixKeyUpdated: !!docUpdate.pix_key }
        });
      }
    }

    // R32 (M6): o Asaas cobra a abertura de cada subconta. No cadastro só guardamos os dados;
    // a subconta é aberta quando o parceiro confirma que vai enviar documento e selfie em seguida.
    if (body?.saveOnly === true) {
      const { error: saveErr } = await supabase
        .from('users')
        .update({
          birth_date: effectiveBirthDate || undefined,
          monthly_income: effectiveIncome || undefined,
          company_type: effectiveCompanyType || undefined,
          postal_code: effectivePostalCode || undefined,
          address_number: effectiveAddressNumber || undefined,
          province: effectiveProvince || undefined
        })
        .eq('id', effectiveUserId);
      if (saveErr) {
        return NextResponse.json({ error: 'Não foi possível salvar os dados da conta de pagamento.' }, { status: 500 });
      }
      return NextResponse.json({ success: true, saved: true, created: false });
    }

    if (!isAdmin && body?.confirmReady !== true) {
      return NextResponse.json(
        { error: 'Para abrir a conta de pagamento, confirme que está com documento com foto e celular para a selfie e abra pela área "Minha conta Asaas" do seu painel.' },
        { status: 400 }
      );
    }

    // 1. Aceites obrigatórios na versão vigente (cl. 8.2.4)
    const { data: acceptedTerms } = await supabase
      .from('terms_acceptances')
      .select('document')
      .eq('user_id', effectiveUserId)
      .eq('version', CURRENT_TERMS_VERSION);

    const acceptedDocs = new Set((acceptedTerms || []).map((t: any) => t.document));
    const missingDocs = SUBACCOUNT_REQUIRED_DOCS.filter(d => !acceptedDocs.has(d));

    if (missingDocs.length > 0) {
      return NextResponse.json(
        { 
          error: `Aceites regulatórios Asaas pendentes na versão atual (${missingDocs.join(', ')}). É obrigatório aceitar os Termos do Asaas, o Mandato de Subconta e o Consentimento de Chave Pix para abrir a subconta bancária.` 
        }, 
        { status: 400 }
      );
    }

    const ASAAS_API_KEY = await getAsaasApiKey();
    if (!ASAAS_API_KEY) {
      return NextResponse.json(
        { error: 'ASAAS_API_KEY não configurada no ambiente' },
        { status: 500 }
      );
    }

    const ASAAS_URL = getAsaasBaseUrl(ASAAS_API_KEY);

    // Buscar por subconta existente por CPF/CNPJ
    const accountSearchRes = await fetch(`${ASAAS_URL}/accounts?cpfCnpj=${cleanCpfCnpj}`, {
      headers: { 'access_token': ASAAS_API_KEY, 'Content-Type': 'application/json' }
    });
    const searchData = await accountSearchRes.json();
    await logAsaasRequest({
      userId: effectiveUserId, action: 'SUBACCOUNT_SEARCH_BY_CPF', method: 'GET', endpoint: '/v3/accounts?cpfCnpj=…',
      requestBody: { cpfCnpj: cleanCpfCnpj }, responseStatus: accountSearchRes.status,
      responseBody: { totalCount: searchData?.totalCount, data: (searchData?.data || []).map((a: any) => ({ id: a.id, name: a.name, email: a.email, walletId: a.walletId })) },
    });

    let walletId = '';
    let accountId = '';
    let accountApiKey = '';

    if (searchData && searchData.data && searchData.data.length > 0) {
      // A apiKey da subconta só é devolvida na criação. Subconta já existente:
      // só reaproveita se já for deste usuário e a chave estiver guardada.
      const found = searchData.data[0];
      const { data: currentUser } = await supabase
        .from('users')
        .select('asaas_account_id')
        .eq('id', effectiveUserId)
        .maybeSingle();
      const { data: secretRow } = await supabase
        .from('partner_secrets')
        .select('user_id')
        .eq('user_id', effectiveUserId)
        .maybeSingle();

      if (currentUser?.asaas_account_id === found.id && secretRow) {
        return NextResponse.json({
          success: true,
          walletId: found.walletId,
          accountId: found.id,
          status: 'EXISTING',
          isSandbox: ASAAS_URL.includes('sandbox')
        });
      }

      // R47: a subconta já pertence a outra conta do app com o MESMO CPF/CNPJ → pedido de vínculo
      // para a conta principal aprovar (o dinheiro passa a cair na mesma subconta).
      try {
        const { data: ownerRows } = await supabase
          .from('users')
          .select('id, email, cpf_cnpj')
          .eq('asaas_account_id', found.id)
          .neq('id', effectiveUserId)
          .limit(5);
        const owners = (ownerRows || []).filter((o: any) => cleanDoc(o.cpf_cnpj) === cleanCpfCnpj);
        // A principal é quem tem a chave da subconta guardada e não é, ela mesma, vinculada
        let owner: any = null;
        for (const o of owners) {
          const { data: sec } = await supabase.from('partner_secrets').select('user_id').eq('user_id', o.id).maybeSingle();
          const { data: asLinked } = await supabase.from('payment_account_links').select('id').eq('linked_user_id', o.id).eq('status', 'ACTIVE').maybeSingle();
          if (sec && !asLinked) { owner = o; break; }
        }
        if (owner) {
          const { data: existing } = await supabase
            .from('payment_account_links')
            .select('id, status')
            .eq('linked_user_id', effectiveUserId)
            .in('status', ['PENDING', 'ACTIVE'])
            .maybeSingle();
          if (!existing) {
            const { error: linkErr } = await supabase.from('payment_account_links').insert({
              owner_user_id: owner.id,
              linked_user_id: effectiveUserId,
              cpf_cnpj: cleanCpfCnpj,
              asaas_account_id: found.id,
              status: 'PENDING',
            });
            if (linkErr) throw linkErr;
          }
          await logAsaasRequest({ userId: effectiveUserId, action: 'SUBACCOUNT_LINK_REQUESTED', responseBody: { ownerUserId: owner.id, accountId: found.id } });
          return NextResponse.json({
            error: `Você já tem uma conta de recebimento com este CPF/CNPJ (conta principal: ${maskEmail(owner.email)}). Enviamos um pedido de vínculo: aprove na conta principal, no cartão "Contas vinculadas", e esta conta passa a receber pela mesma subconta.`,
            status: 'LINK_REQUESTED'
          }, { status: 409 });
        }
      } catch (linkFlowErr: any) {
        console.warn('[Subaccount] Pedido de vínculo não registrado:', linkFlowErr?.message || linkFlowErr);
      }

      await supabase
        .from('users')
        .update({ asaas_account_status: 'NEEDS_ADMIN' })
        .eq('id', effectiveUserId);

      return NextResponse.json({
        error: 'Já existe uma subconta Asaas com este CPF/CNPJ. Nossa equipe vai concluir a vinculação; fale com o suporte.',
        status: 'NEEDS_ADMIN'
      }, { status: 409 });
    }

    if (!walletId) {
      const accountPayload: any = {
        name: effectiveName,
        email: effectiveEmail,
        cpfCnpj: cleanCpfCnpj,
        companyType: effectiveCompanyType,
        mobilePhone: mobileDigits,
        address: addressStreet,
        addressNumber: effectiveAddressNumber,
        province: effectiveProvince,
        city: String(cidade || '').trim() || undefined,
        state: userState || undefined,
        postalCode: effectivePostalCode,
        birthDate: effectiveBirthDate,
        incomeValue: effectiveIncome,
      };

      // Webhooks da subconta: situação cadastral (/account-webhook) + cobranças e transferências (/status)
      const webhookToken = (process.env.ASAAS_WEBHOOK_TOKEN || '').trim();
      const webhookEmail = (process.env.ASAAS_WEBHOOK_EMAIL || '').trim();
      if (webhookToken && webhookEmail) {
        const appBase = getAppBaseUrl(request);
        accountPayload.webhooks = [
          {
            name: 'AcaiFood - situacao da conta',
            url: `${appBase}/api/asaas/account-webhook`,
            email: webhookEmail,
            enabled: true,
            interrupted: false,
            apiVersion: 3,
            authToken: webhookToken,
            sendType: 'SEQUENTIALLY',
            events: ACCOUNT_STATUS_EVENTS
          },
          {
            name: 'AcaiFood - cobrancas e transferencias',
            url: `${appBase}/api/asaas/status`,
            email: webhookEmail,
            enabled: true,
            interrupted: false,
            apiVersion: 3,
            authToken: webhookToken,
            sendType: 'SEQUENTIALLY',
            events: [...SUBACCOUNT_FINANCIAL_WEBHOOK_EVENTS]
          }
        ];
      } else {
        console.warn('[Subaccount] ASAAS_WEBHOOK_TOKEN/ASAAS_WEBHOOK_EMAIL ausentes: webhooks da subconta não cadastrados (o cron de reserva sincroniza o status).');
      }

      Object.keys(accountPayload).forEach(k => {
        if (accountPayload[k] === undefined) delete accountPayload[k];
      });

      // R66: proteção do custo de abertura (R$ 12,90 por subconta) — só abre com vaga
      // gratuita reservada ou com a taxa de ativação paga
      const costGate = await checkSubaccountCostGate({
        supabase,
        userId: effectiveUserId,
        isAdminCaller: isAdmin,
        asaasUrl: ASAAS_URL,
        asaasApiKey: ASAAS_API_KEY,
        cleanCpfCnpj,
      });
      if (!costGate.allowed) {
        return NextResponse.json({ error: costGate.message, code: 'ACTIVATION_REQUIRED' }, { status: 402 });
      }

      const createRes = await fetch(`${ASAAS_URL}/accounts`, {
        method: 'POST',
        headers: {
          'access_token': ASAAS_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(accountPayload)
      });

      const accountData = await createRes.json();
      // R47: registro da requisição de criação (sem apiKey nem token de webhook) para o suporte do Asaas
      await logAsaasRequest({
        userId: effectiveUserId, action: 'SUBACCOUNT_CREATE', method: 'POST', endpoint: '/v3/accounts',
        requestBody: accountPayload, responseStatus: createRes.status, responseBody: accountData,
        error: (!accountData?.walletId && !accountData?.id) ? 'Falha na criação' : null,
      });
      if (!accountData.walletId && !accountData.id) {
        const errMsg = accountData.errors
          ? accountData.errors.map((e: any) => e.description).join(', ')
          : (accountData.message || JSON.stringify(accountData));
        if (costGate.reserved) await releaseFounderReservation(supabase, effectiveUserId);
        return NextResponse.json({ error: `Falha Asaas Subconta: ${errMsg}` }, { status: 400 });
      }

      walletId = accountData.walletId;
      accountId = accountData.id;
      accountApiKey = accountData.apiKey || '';
    }

    // Gravação segura no Supabase
    if (effectiveUserId) {
      await supabase
        .from('users')
        .update({
          asaas_wallet_id: walletId,
          asaas_account_id: accountId,
          asaas_account_status: 'PENDING_DOCUMENTS',
          split_enabled: false, // split_enabled nasce FALSE até o status virar APPROVED via Webhook
          birth_date: effectiveBirthDate || undefined,
          monthly_income: effectiveIncome || undefined,
          company_type: effectiveCompanyType || undefined,
          postal_code: effectivePostalCode || undefined,
          address_number: effectiveAddressNumber || undefined,
          province: effectiveProvince || undefined
        })
        .eq('id', effectiveUserId);

      // A chave da subconta só vem nesta resposta: sem ela o app não consegue mostrar
      // os documentos (link do Asaas) nem consultar a aprovação. Falha aqui = admin.
      let keySaved = false;
      if (accountApiKey) {
        const { error: keyErr } = await supabase
          .from('partner_secrets')
          .upsert({
            user_id: effectiveUserId,
            asaas_account_api_key: accountApiKey,
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id' });
        keySaved = !keyErr;
        if (keyErr) console.error('[Subaccount] Falha ao guardar a chave da subconta:', keyErr.message);
      }
      if (!keySaved) {
        await supabase.from('users').update({ asaas_account_status: 'NEEDS_ADMIN' }).eq('id', effectiveUserId);
        try {
          await supabase.from('admin_audit_log').insert({
            action: 'ASAAS_SUBACCOUNT_KEY_MISSING',
            target_type: 'USER',
            target_id: String(effectiveUserId),
            after_state: { accountId, motivo: accountApiKey ? 'erro ao gravar a chave' : 'Asaas não devolveu apiKey' }
          });
        } catch (_e) {}
      }
    }

    return NextResponse.json({
      success: true,
      walletId,
      accountId,
      status: 'PENDING_DOCUMENTS',
      splitEnabled: false,
      isSandbox: ASAAS_URL.includes('sandbox')
    });

  } catch (error: any) {
    console.error("Erro na API /api/asaas/subaccount:", error?.message);
    return NextResponse.json(
      { error: error.message || 'Erro interno ao criar subconta Asaas' },
      { status: 500 }
    );
  }
}

// Encerramento de subconta (admin com MFA). Só remove o vínculo no banco quando o Asaas
// confirma o encerramento. Mesma regra da aba Conformidade (/api/admin/subaccounts).
export async function DELETE(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  const { searchParams } = new URL(request.url);
  const userId = searchParams.get('userId') || '';
  const reason = (searchParams.get('reason') || 'Encerramento solicitado pelo administrador AçaíFood').slice(0, 200);
  if (!userId) {
    return NextResponse.json({ error: 'userId é obrigatório' }, { status: 400 });
  }

  const actorId = auth.user?.id || auth.profile?.id || null;
  const user = await loadSubaccountUser(userId);
  if (!user) return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 });
  if (!user.asaas_account_id) {
    return NextResponse.json({ success: true, message: 'Usuário sem subconta vinculada.' });
  }

  if (await countOpenWithdrawals(userId) > 0) {
    return NextResponse.json({ error: 'Parceiro com saque em aberto. Conclua ou rejeite o saque antes de encerrar a subconta.' }, { status: 409 });
  }

  const before = { accountId: user.asaas_account_id, status: user.asaas_account_status };
  const result = await closeSubaccountInAsaas(user, reason);
  if (!result.ok) {
    await logAdminAction({
      actorId, action: 'ASAAS_SUBACCOUNT_CLOSE_REFUSED', targetType: 'USER', targetId: userId,
      beforeState: before, afterState: { mode: result.mode, error: result.error }, request
    });
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }

  const unlinked = await unlinkSubaccount(user);
  // R66: subconta encerrada devolve a vaga reservada (se ainda não era vaga gravada)
  if (unlinked.ok) await releaseFounderReservation(getSupabaseAdmin(), userId);
  await logAdminAction({
    actorId, action: unlinked.ok ? 'ASAAS_SUBACCOUNT_CLOSED' : 'ASAAS_SUBACCOUNT_UNLINK_FAILED',
    targetType: 'USER', targetId: userId, beforeState: before,
    afterState: { mode: result.mode, unlinked: unlinked.ok, reason }, request
  });
  if (!unlinked.ok) {
    return NextResponse.json({ error: 'O Asaas encerrou a subconta, mas houve erro ao atualizar o banco. Use "Desvincular" em Parceiros → Subcontas Asaas.' }, { status: 500 });
  }
  return NextResponse.json({ success: true, deletedAccountId: result.accountId });
}
