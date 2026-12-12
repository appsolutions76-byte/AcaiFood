import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { logAdminAction } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  const adminId: string | null = auth.user?.id || auth.profile?.id || null;

  try {
    const body = await request.json();
    const { orderIds, role, partnerId } = body;

    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return NextResponse.json({ error: 'Lista de orderIds é obrigatória' }, { status: 400 });
    }
    if (role !== 'seller' && role !== 'driver') {
      return NextResponse.json({ error: 'Campo role inválido (use "seller" ou "driver").' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const payoutField = role === 'seller' ? 'payout_seller_done' : 'payout_driver_done';
    const updatePayload = { [payoutField]: true };

    // Estado anterior (para o log de auditoria)
    const { data: ordersBefore } = await supabase
      .from('orders')
      .select(`id, ${payoutField}`)
      .in('id', orderIds);

    const withdrawalsBefore = partnerId
      ? (await supabase
          .from('withdrawal_requests')
          .select('id, status, requested_amount')
          .in('status', ['PENDENTE', 'APROVADO'])
          .eq('partner_id', partnerId)).data || []
      : [];

    const { error: ordErr } = await supabase
      .from('orders')
      .update(updatePayload)
      .in('id', orderIds);

    if (ordErr) {
      return NextResponse.json({ error: ordErr.message }, { status: 500 });
    }

    // Sincronizar linhas pendentes em settlements para não ficarem presas na fila
    const settRole = role === 'seller' ? 'seller' : 'driver';
    const nowIso = new Date().toISOString();
    await supabase
      .from('settlements')
      .update({
        status: 'DONE',
        last_error: 'Quitado manualmente pelo administrador (mark-done)',
        transferred_at: nowIso,
        updated_at: nowIso
      })
      .in('order_id', orderIds)
      .eq('role', settRole)
      .in('status', ['PENDING', 'FAILED', 'WAITING_ACCOUNT', 'REVIEW']);

    if (partnerId) {
      await supabase
        .from('withdrawal_requests')
        .update({
          status: 'PAGO',
          failure_reason: null,
          reviewed_by: adminId,
          reviewed_at: nowIso,
          paid_at: nowIso
        })
        .in('status', ['PENDENTE', 'APROVADO'])
        .eq('partner_id', partnerId);

      // R79 (MD-04): registra débito no partner_ledger e, se houver saque de afiliado, atualiza total_withdrawn
      for (const w of withdrawalsBefore as Array<{ id: string; status: string; requested_amount: number }>) {
        const amt = Number(w.requested_amount || 0);
        if (amt > 0) {
          try {
            await supabase.from('partner_ledger').insert({
              partner_id: partnerId,
              type: 'SAQUE_MANUAL',
              amount: -Math.abs(amt),
              description: `Quitação manual pelo admin (mark-done) #${String(w.id).slice(0, 8)}`,
              created_at: nowIso
            });
          } catch (_ledErr) {}
        }
      }
    }

    await logAdminAction({
      actorId: adminId,
      action: 'PAYOUT_MARK_DONE',
      targetType: partnerId ? 'PARTNER' : 'ORDERS',
      targetId: partnerId ? String(partnerId) : undefined,
      beforeState: {
        field: payoutField,
        orders: ordersBefore || [],
        withdrawals: withdrawalsBefore
      },
      afterState: {
        field: payoutField,
        orderIds,
        value: true,
        withdrawalsMarkedPaid: withdrawalsBefore.map((w: { id: string }) => w.id)
      },
      request
    });

    return NextResponse.json({ success: true, count: orderIds.length });
  } catch (error: any) {
    console.error('Erro na rota /api/admin/payout/mark-done:', error);
    return NextResponse.json({ error: error.message || 'Erro interno' }, { status: 500 });
  }
}
