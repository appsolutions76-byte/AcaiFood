import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await authorizeRequest(request, ['admin']);
    if (!auth.authorized || !auth.profile) {
      return NextResponse.json({ error: auth.error || 'Acesso não autorizado. Apenas administradores podem acessar.' }, { status: 403 });
    }

    const admin = auth.profile;

    const { searchParams } = new URL(request.url);
    const statusFilter = searchParams.get('status') || 'PENDENTE';

    const adminSupabase = getSupabaseAdmin();

    // Auto-reconciliar solicitações abertas/em processamento no Asaas e banco
    try {
      const { reconcilePartnerWithdrawals } = await import('@/lib/partnerBalance');
      await reconcilePartnerWithdrawals();
    } catch (recErr) {
      console.warn("Aviso ao auto-reconciliar no admin:", recErr);
    }

    let query = adminSupabase
      .from('withdrawal_requests')
      .select('*, partner:partner_id(id, name, email, phone, role, pix_key, cpf_cnpj, asaas_wallet_id)')
      .order('created_at', { ascending: false });

    if (statusFilter !== 'all') {
      query = query.eq('status', statusFilter);
    }

    const { data: requests, error } = await query;

    if (error) {
      console.error('Erro ao listar solicitações de saque:', error);
      return NextResponse.json({ error: 'Erro ao buscar solicitações no banco.' }, { status: 500 });
    }

    // Resumo global de todos os status (independe da aba selecionada)
    const { data: allForSummary } = await adminSupabase
      .from('withdrawal_requests')
      .select('status, requested_amount');

    const summary = {
      pendingCount: 0,
      pendingTotal: 0,
      processingCount: 0,
      paidCount: 0,
      rejectedCount: 0,
      failedCount: 0,
      allCount: (allForSummary || []).length
    };
    for (const r of allForSummary || []) {
      const st = String(r.status || '').toUpperCase();
      if (st === 'PENDENTE') {
        summary.pendingCount++;
        summary.pendingTotal += Number(r.requested_amount || 0);
      } else if (st === 'PROCESSING') {
        summary.processingCount++;
      } else if (st === 'PAGO') {
        summary.paidCount++;
      } else if (st === 'REJEITADO') {
        summary.rejectedCount++;
      } else if (st === 'FALHOU') {
        summary.failedCount++;
      }
    }
    summary.pendingTotal = Number(summary.pendingTotal.toFixed(2));

    return NextResponse.json({
      success: true,
      requests: requests || [],
      summary
    });
  } catch (err: any) {
    console.error('[API /api/admin/withdrawals GET] Erro:', err);
    return NextResponse.json({ error: err.message || 'Erro interno ao listar saques.' }, { status: 500 });
  }
}
