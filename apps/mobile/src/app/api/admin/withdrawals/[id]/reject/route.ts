import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest } from '@/lib/apiAuth';
import { logAdminAction } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authorizeRequest(request, ['admin']);
    if (!auth.authorized || !auth.profile) {
      return NextResponse.json({ error: auth.error || 'Acesso não autorizado. Apenas administradores.' }, { status: 403 });
    }

    const admin = auth.profile;

    const { id } = await params;
    const body = await request.json();
    const { reason } = body;

    if (!id || !reason || typeof reason !== 'string' || !reason.trim()) {
      return NextResponse.json({ error: 'O motivo da rejeição é obrigatório.' }, { status: 400 });
    }

    const adminSupabase = getSupabaseAdmin();

    const { data: reqRow } = await adminSupabase
      .from('withdrawal_requests')
      .select('id, status, requested_amount, partner_id')
      .eq('id', id)
      .single();

    if (!reqRow) {
      return NextResponse.json({ error: 'Solicitação de saque não encontrada.' }, { status: 404 });
    }

    if (!['PENDENTE', 'FALHOU', 'APROVADO'].includes(reqRow.status)) {
      return NextResponse.json({ error: `Solicitações com status ${reqRow.status} não podem ser rejeitadas.` }, { status: 400 });
    }

    const nowIso = new Date().toISOString();

    // R79 (MD-04): guarda atômica no UPDATE para impedir TOCTOU com approve/sweep (nunca sobrescreve PROCESSING/PAGO)
    const { data: updatedRows, error: updErr } = await adminSupabase
      .from('withdrawal_requests')
      .update({
        status: 'REJEITADO',
        rejection_reason: reason.trim(),
        reviewed_by: admin.id,
        reviewed_at: nowIso
      })
      .eq('id', id)
      .in('status', ['PENDENTE', 'FALHOU', 'APROVADO'])
      .select('id');

    if (updErr) {
      console.error('Erro ao rejeitar solicitação:', updErr);
      return NextResponse.json({ error: 'Erro ao atualizar o banco de dados.' }, { status: 500 });
    }
    if (!updatedRows || updatedRows.length === 0) {
      return NextResponse.json(
        { error: 'O saque mudou de status (ex.: já está em PROCESSING ou PAGO) e não pode mais ser rejeitado.' },
        { status: 409 }
      );
    }

    await logAdminAction({
      actorId: admin.id,
      action: 'WITHDRAWAL_REJECT',
      targetType: 'WITHDRAWAL_REQUEST',
      targetId: id,
      beforeState: { status: reqRow.status, requested_amount: reqRow.requested_amount, partner_id: reqRow.partner_id },
      afterState: { status: 'REJEITADO', rejection_reason: reason.trim(), reviewed_at: nowIso },
      request
    });

    return NextResponse.json({
      success: true,
      message: 'Solicitação de saque rejeitada com sucesso.'
    });
  } catch (err: any) {
    console.error('[API /api/admin/withdrawals/[id]/reject POST] Erro:', err);
    return NextResponse.json({ error: err.message || 'Erro interno ao rejeitar saque.' }, { status: 500 });
  }
}
