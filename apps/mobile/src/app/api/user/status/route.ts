import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { logAdminAction } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin', 'loja', 'fornecedor', 'motorista', 'cliente']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const body = await request.json();
    const { userId, status } = body;

    if (!userId || !status) {
      return NextResponse.json({ error: 'Parâmetros inválidos: userId e status são obrigatórios.' }, { status: 400 });
    }

    const callerId = auth.user?.id || auth.profile?.id;
    const isAdmin = auth.source === 'internal_secret' || String(auth.profile?.role || '').toLowerCase() === 'admin' || auth.profile?.is_admin === true;

    // Usuário comum só pode alterar o próprio status de disponibilidade
    if (!isAdmin && callerId !== userId) {
      return NextResponse.json({ error: 'Você só pode alterar o status do seu próprio perfil.' }, { status: 403 });
    }

    // Apenas administrador pode definir status 'blocked'
    if (status === 'blocked' && !isAdmin) {
      return NextResponse.json({ error: 'Apenas administradores podem bloquear usuários.' }, { status: 403 });
    }

    const adminSupabase = getSupabaseAdmin();

    // Validação de autodesbloqueio: se o usuário estiver com punição administrativa no banco (bloqueado/suspenso), rejeitar
    if (!isAdmin) {
      const { data: currentDbUser } = await adminSupabase
        .from('users')
        .select('status, role, asaas_account_status')
        .eq('id', userId)
        .maybeSingle();

      const currentStatus = String(currentDbUser?.status || '').toLowerCase();
      if (currentStatus === 'blocked' || currentStatus === 'bloqueado' || currentStatus === 'suspended' || currentStatus === 'suspenso') {
        return NextResponse.json(
          { error: 'Sua conta está suspensa ou bloqueada pela moderação administrativa. Entre em contato com o suporte.' },
          { status: 403 }
        );
      }

      // R62: Parceiros (loja, motorista, fornecedor) não podem ficar online (active) sem conta Asaas aprovada
      const userRole = String(currentDbUser?.role || auth.profile?.role || '').toLowerCase();
      const isPartner = ['loja', 'partner', 'batedeira', 'motorista', 'courier', 'motoboy', 'caminhao', 'driver', 'fornecedor', 'supplier'].includes(userRole);
      const isTryingToGetOnline = status === 'active';

      if (isPartner && isTryingToGetOnline) {
        const asaasStatus = String(currentDbUser?.asaas_account_status || '').toUpperCase();
        if (asaasStatus !== 'APPROVED') {
          return NextResponse.json(
            { 
              error: 'Cadastro incompleto: sua conta bancária Asaas precisa estar aprovada (APPROVED) para que você possa ficar online e receber pedidos ou entregas.',
              code: 'ASAAS_ACCOUNT_NOT_APPROVED',
              asaasStatus: asaasStatus || 'PENDING_DOCUMENTS'
            },
            { status: 422 }
          );
        }
      }
    }

    const adminActingOnOther = isAdmin && callerId !== userId;
    let previousStatus: string | null = null;
    if (adminActingOnOther) {
      const { data: prev } = await adminSupabase.from('users').select('status, role, is_admin').eq('id', userId).maybeSingle();
      previousStatus = prev?.status ?? null;
      const targetRole = String(prev?.role || '').toLowerCase();
      if (status === 'blocked' && (prev?.is_admin === true || targetRole === 'admin' || targetRole === 'administrador')) {
        return NextResponse.json({ error: 'Contas de administrador não podem ser bloqueadas por esta rota.' }, { status: 403 });
      }
    }
    if (status === 'blocked' && callerId === userId) {
      return NextResponse.json({ error: 'Você não pode bloquear a própria conta.' }, { status: 400 });
    }

    const cleanStatus = status === 'blocked' ? 'blocked' : (status === 'paused' ? 'paused' : 'active');
    const isOnline = cleanStatus === 'active';

    // 1. Atualizar com Supabase Admin (Service Role)
    let updated = false;
    try {
      const { data, error } = await adminSupabase
        .from('users')
        .update({ 
          status: cleanStatus,
          is_online: isOnline
        })
        .eq('id', userId)
        .select();

      if (!error && data && data.length > 0) {
        updated = true;
      }
    } catch (_admErr) {}

    // 2. Atualizar storefronts (is_active e metadados logo_url)
    try {
      const { data: sfData } = await adminSupabase
        .from('storefronts')
        .select('id, logo_url')
        .eq('partner_id', userId);

      if (sfData && sfData.length > 0) {
        for (const sf of sfData) {
          let parsedMeta: any = {};
          try {
            if (sf.logo_url && sf.logo_url.startsWith('{')) parsedMeta = JSON.parse(sf.logo_url);
          } catch (_) {}
          const newLogoUrl = JSON.stringify({ ...parsedMeta, isOpen: isOnline });
          await adminSupabase
            .from('storefronts')
            .update({
              is_active: isOnline,
              logo_url: newLogoUrl
            })
            .eq('id', sf.id);
        }
      } else {
        await adminSupabase
          .from('storefronts')
          .update({
            is_active: isOnline
          })
          .eq('partner_id', userId);
      }
    } catch (_sf1) {}

    try {
      await adminSupabase
        .from('storefronts')
        .update({
          is_active: isOnline
        })
        .eq('id', userId);
    } catch (_sf2) {}

    if (adminActingOnOther) {
      await logAdminAction({
        actorId: callerId || null,
        action: cleanStatus === 'blocked' ? 'USER_BLOCKED' : (previousStatus === 'blocked' ? 'USER_UNBLOCKED' : 'USER_STATUS_CHANGED'),
        targetType: 'USER',
        targetId: String(userId),
        beforeState: { status: previousStatus },
        afterState: { status: cleanStatus, updated },
        request
      });
    }

    return NextResponse.json({
      success: true,
      userId,
      status: cleanStatus,
      isOnline,
      updated
    });
  } catch (err: any) {
    console.error('[API /api/user/status] Erro interno:', err);
    return NextResponse.json({ error: err.message || 'Erro interno ao atualizar status.' }, { status: 500 });
  }
}
