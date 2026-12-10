import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';

// R64 (auditoria C3): o vínculo exige login e vale só para a própria conta,
// dentro de um prazo curto após o cadastro (não dá para "adotar" contas antigas).
const ATTACH_WINDOW_MS = 48 * 60 * 60 * 1000;

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await authorizeRequest(request);
    if (!auth.authorized || !auth.user?.id) {
      return unauthorizedResponse(auth.error || 'Faça login para vincular a indicação.');
    }
    const body = await request.json().catch(() => ({}));
    let { referralCode } = body;
    const userId: string = auth.user.id;
    if (body?.userId && body.userId !== userId) {
      return NextResponse.json({ error: 'Só é possível vincular a indicação à sua própria conta.' }, { status: 403 });
    }

    // Se referralCode não veio no body, tenta ler dos cookies da requisição
    if (!referralCode || typeof referralCode !== 'string') {
      const cookieHeader = request.headers.get('cookie') || '';
      const match = cookieHeader.match(/(?:^|;\s*)affiliate_ref=([^;]*)/);
      if (match) {
        referralCode = decodeURIComponent(match[1]);
      }
    }

    if (!referralCode || typeof referralCode !== 'string') {
      return NextResponse.json({ success: false, reason: 'no_referral_code' });
    }

    const cleanCode = referralCode.trim().toUpperCase();
    if (!cleanCode) {
      return NextResponse.json({ success: false, reason: 'empty_referral_code' });
    }

    const supabase = getSupabaseAdmin();

    // 1. Buscar afiliado ativo correspondente
    const { data: affiliate, error: affErr } = await supabase
      .from('partner_affiliates')
      .select('id, user_id, name, referral_code, status, bonus_per_store, bonus_per_client')
      .ilike('referral_code', cleanCode)
      .eq('status', 'active')
      .maybeSingle();

    if (affErr || !affiliate) {
      return NextResponse.json({ success: false, reason: 'affiliate_not_found_or_inactive' });
    }

    // 2. Prevenir auto-indicação
    if (affiliate.user_id && affiliate.user_id === userId) {
      return NextResponse.json({ success: false, reason: 'self_referral_blocked' });
    }

    // 3. Buscar perfil do usuário indicado em users
    const { data: user, error: uErr } = await supabase
      .from('users')
      .select('id, role, referred_by_affiliate, created_at')
      .eq('id', userId)
      .maybeSingle();

    if (uErr || !user) {
      return NextResponse.json({ error: 'Usuário indicado não encontrado' }, { status: 404 });
    }

    // Prazo: só contas criadas recentemente podem receber o vínculo
    const createdAtMs = user.created_at ? new Date(user.created_at).getTime() : 0;
    if (!user.referred_by_affiliate && (!createdAtMs || Date.now() - createdAtMs > ATTACH_WINDOW_MS)) {
      return NextResponse.json({ success: false, reason: 'attach_window_expired' });
    }

    // Se o usuário já possui um afiliado associado, mantém o primeiro
    if (user.referred_by_affiliate && user.referred_by_affiliate !== affiliate.id) {
      return NextResponse.json({
        success: true,
        alreadyLinked: true,
        affiliateId: user.referred_by_affiliate,
        message: 'Usuário já vinculado a outro afiliado anteriormente.'
      });
    }

    // 4. Atualizar users com referred_by_affiliate
    await supabase
      .from('users')
      .update({ referred_by_affiliate: affiliate.id })
      .eq('id', userId)
      .is('referred_by_affiliate', null);

    // 5. Calcular valor do bônus conforme o perfil (somente Batedeiras/Fornecedores e Entregadores)
    // Clientes geram exclusivamente comissão recorrente sobre cada pedido concluído.
    const normalizedRole = String(user.role || '').toUpperCase();
    const isStoreOrSupplier = ['PARTNER', 'SUPPLIER', 'LOJA', 'FORNECEDOR', 'BATEDEIRA'].includes(normalizedRole);
    const isCourier = ['COURIER', 'DRIVER', 'MOTOBOY', 'MOTORISTA', 'CAMINHAO'].includes(normalizedRole);
    const bonusAmount = isStoreOrSupplier
      ? Number(affiliate.bonus_per_store || 0)
      : isCourier
      ? Number(affiliate.bonus_per_client || 0)
      : 0;

    // 6. Inserir ou atualizar na tabela affiliate_referrals
    const { data: existingRef } = await supabase
      .from('affiliate_referrals')
      .select('id')
      .eq('affiliate_id', affiliate.id)
      .eq('referred_user_id', userId)
      .maybeSingle();

    if (!existingRef) {
      const { error: insErr } = await supabase
        .from('affiliate_referrals')
        .insert({
          affiliate_id: affiliate.id,
          referred_user_id: userId,
          referred_role: user.role,
          bonus_amount: bonusAmount,
          bonus_paid: false
        });

      if (insErr) {
        console.error('[Affiliate Attach] Erro ao inserir affiliate_referrals:', insErr);
        return NextResponse.json({ error: 'Não foi possível registrar a indicação.' }, { status: 500 });
      }
    }

    return NextResponse.json({
      success: true,
      affiliateId: affiliate.id,
      affiliateName: affiliate.name,
      referralCode: affiliate.referral_code
    });
  } catch (err: any) {
    console.error('[Affiliate Attach] Exceção:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
