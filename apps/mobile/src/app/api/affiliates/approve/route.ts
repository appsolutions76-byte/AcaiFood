import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getAsaasApiKey, getAsaasBaseUrl } from '@/lib/asaasConfig';
import { validateCpfCnpjDigits } from '@/lib/pix';
import { logAdminAction } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) {
    return unauthorizedResponse(auth.error);
  }

  try {
    const body = await request.json();
    const {
      affiliate_id,
      action, // 'approve' | 'reject'
      bonus_per_store,
      bonus_per_client,
      commission_pct,
      commission_months,
      withdrawal_mode,
      notes,
    } = body;

    if (!affiliate_id) {
      return NextResponse.json({ error: 'ID do afiliado é obrigatório' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    const { data: affiliate, error: fetchErr } = await supabase
      .from('partner_affiliates')
      .select('*, users!partner_affiliates_user_id_fkey(id, name, email, phone, cpf_cnpj)')
      .eq('id', affiliate_id)
      .maybeSingle();

    if (fetchErr || !affiliate) {
      return NextResponse.json({ error: 'Afiliado não encontrado' }, { status: 404 });
    }

    if (action === 'reject') {
      await supabase
        .from('partner_affiliates')
        .update({
          status: 'revoked',
          notes: notes || 'Recusado pelo administrador',
        })
        .eq('id', affiliate_id);

      await logAdminAction({
        actorId: auth.user?.id || auth.profile?.id || null,
        action: 'AFFILIATE_REJECTED',
        targetType: 'PARTNER_AFFILIATE',
        targetId: String(affiliate_id),
        beforeState: { status: affiliate.status },
        afterState: { status: 'revoked', notes: notes || 'Recusado pelo administrador' },
        request,
      });

      return NextResponse.json({ success: true, message: 'Afiliado recusado com sucesso.' });
    }

    // Ação: Aprovar
    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);

    // R79 (MD-05): valida faixa 0..1 de commission_pct (evita digitar 1.5 achando que é 1,5% e pagar 150%)
    const parsedCommissionPct = Number(commission_pct) || 0;
    if (!Number.isFinite(parsedCommissionPct) || parsedCommissionPct < 0 || parsedCommissionPct > 1) {
      return NextResponse.json(
        { error: 'commission_pct deve estar entre 0 e 1 (ex.: 0.015 para 1,5%).' },
        { status: 400 }
      );
    }

    const updatePayload: any = {
      status: 'active',
      bonus_per_store: Math.max(0, Number(bonus_per_store) || 0),
      bonus_per_client: Math.max(0, Number(bonus_per_client) || 0),
      commission_pct: parsedCommissionPct,
      commission_months: Math.max(1, Number(commission_months) || 6),
      commission_start: today,
      withdrawal_mode: withdrawal_mode === 'auto' ? 'auto' : 'manual',
      activated_at: nowIso,
      notes: notes || affiliate.notes,
    };

    // R75: vincula subconta Asaas existente pelo CPF/CNPJ validado sem inventar e-mail nem abrir subconta
    // fora do fluxo KYC/mandato BaaS (evita custo indevido de R$ 12,90 e perda de apiKey em partner_secrets).
    let asaasSubaccountId = affiliate.asaas_subaccount_id;
    let asaasWalletId = affiliate.asaas_wallet_id;

    const apiKey = await getAsaasApiKey();
    const userObj = affiliate.users;
    const userCpfCnpj = userObj?.cpf_cnpj ? String(userObj.cpf_cnpj).replace(/\D/g, '') : null;

    if (apiKey && !asaasSubaccountId && userCpfCnpj && validateCpfCnpjDigits(userCpfCnpj)) {
      try {
        const asaasUrl = getAsaasBaseUrl(apiKey);
        const searchRes = await fetch(`${asaasUrl}/accounts?cpfCnpj=${encodeURIComponent(userCpfCnpj)}`, {
          headers: { access_token: apiKey, 'Content-Type': 'application/json' },
          cache: 'no-store',
        });
        if (searchRes.ok) {
          const searchData = await searchRes.json().catch(() => ({}));
          const existing = Array.isArray(searchData?.data) && searchData.data.length > 0 ? searchData.data[0] : null;
          if (existing?.id) {
            asaasSubaccountId = existing.id;
            asaasWalletId = existing.walletId || null;
            updatePayload.asaas_subaccount_id = asaasSubaccountId;
            updatePayload.asaas_wallet_id = asaasWalletId;

            if (affiliate.user_id) {
              await supabase.from('users').update({
                asaas_account_id: asaasSubaccountId,
                asaas_wallet_id: asaasWalletId,
              }).eq('id', affiliate.user_id);
            }
          }
        }
      } catch (asaasErr) {
        console.warn('[Affiliate Approve] Falha ao consultar subconta Asaas existente:', asaasErr);
      }
    }

    const { error: updateErr } = await supabase
      .from('partner_affiliates')
      .update(updatePayload)
      .eq('id', affiliate_id);

    if (updateErr) {
      console.error('[Affiliate Approve] Erro no update:', updateErr);
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    await logAdminAction({
      actorId: auth.user?.id || auth.profile?.id || null,
      action: 'AFFILIATE_APPROVED',
      targetType: 'PARTNER_AFFILIATE',
      targetId: String(affiliate_id),
      beforeState: { status: affiliate.status },
      afterState: {
        status: 'active',
        commission_pct: updatePayload.commission_pct,
        commission_months: updatePayload.commission_months,
        bonus_per_store: updatePayload.bonus_per_store,
        bonus_per_client: updatePayload.bonus_per_client,
        withdrawal_mode: updatePayload.withdrawal_mode,
      },
      request,
    });

    return NextResponse.json({
      success: true,
      message: 'Afiliado aprovado e ativado com sucesso!',
      affiliate_id,
      status: 'active',
    });
  } catch (error: any) {
    console.error('[Affiliate Approve] Exceção:', error);
    return NextResponse.json({ error: error.message || 'Erro interno' }, { status: 500 });
  }
}
