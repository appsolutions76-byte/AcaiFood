import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { logAdminAction } from '@/lib/adminAudit';
import { upsertMonthFiscalInvoice, type FiscalInvoiceStatus } from '@/lib/fiscalInvoicesStore';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const body = await request.json();
    const month = String(body?.month || '').trim();
    const taxKey = String(body?.taxKey || '').trim();
    const rawStatus = String(body?.status || 'PENDING').toUpperCase().trim();

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json({ error: 'Mês inválido (use AAAA-MM).' }, { status: 400 });
    }
    if (!taxKey || taxKey.length > 120) {
      return NextResponse.json({ error: 'Identificador fiscal (taxKey) inválido.' }, { status: 400 });
    }
    if (!['PENDING', 'ISSUED', 'EXEMPT'].includes(rawStatus)) {
      return NextResponse.json({ error: 'Status inválido. Use PENDING, ISSUED ou EXEMPT.' }, { status: 400 });
    }

    const status = rawStatus as FiscalInvoiceStatus;
    const nfseNumber = String(body?.nfseNumber || '').trim().slice(0, 60);
    const nfseSeries = String(body?.nfseSeries || '').trim().slice(0, 40);
    const notes = String(body?.notes || '').trim().slice(0, 500);
    const documento = String(body?.documento || '').trim().slice(0, 30);
    const tomadorNome = String(body?.tomadorNome || '').trim().slice(0, 160);
    const partnerIds = Array.isArray(body?.partnerIds)
      ? body.partnerIds.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 50)
      : [];

    let issuedAmount: number | null = null;
    if (body?.issuedAmount !== null && body?.issuedAmount !== undefined && body?.issuedAmount !== '') {
      const parsed = Number(String(body.issuedAmount).replace(',', '.'));
      if (!Number.isFinite(parsed) || parsed < 0) {
        return NextResponse.json({ error: 'Valor emitido inválido.' }, { status: 400 });
      }
      issuedAmount = Math.round((parsed + Number.EPSILON) * 100) / 100;
    }

    let issuedAt: string | null = null;
    if (body?.issuedAt) {
      const d = new Date(String(body.issuedAt));
      if (!isNaN(d.getTime())) issuedAt = d.toISOString();
    } else if (status === 'ISSUED') {
      issuedAt = new Date().toISOString();
    }

    const supabase = getSupabaseAdmin();
    const adminId = auth.user?.id || auth.profile?.id || null;

    const result = await upsertMonthFiscalInvoice(supabase, {
      month,
      taxKey,
      partnerIds,
      documento,
      tomadorNome,
      status,
      nfseNumber,
      nfseSeries,
      issuedAt,
      issuedAmount,
      notes,
      updatedBy: adminId,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error || 'Falha ao salvar registro da NFS-e.' }, { status: 500 });
    }

    try {
      await logAdminAction({
        actorId: adminId,
        action: 'FISCAL_INVOICE_UPDATED',
        targetType: 'fiscal_invoice',
        targetId: `${month}:${taxKey}`,
        afterState: { month, taxKey, status, nfseNumber, issuedAmount, storage: result.storage },
        request,
      });
    } catch (_e) {}

    return NextResponse.json({
      success: true,
      invoice: result.record,
      storage: result.storage,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao salvar controle da NFS-e.' }, { status: 500 });
  }
}
