import type { SupabaseClient } from '@supabase/supabase-js';

export type FiscalInvoiceStatus = 'PENDING' | 'ISSUED' | 'EXEMPT';

export interface FiscalInvoiceRecord {
  month: string;
  taxKey: string;
  partnerIds: string[];
  documento: string;
  tomadorNome: string;
  status: FiscalInvoiceStatus;
  nfseNumber: string;
  nfseSeries: string;
  issuedAt: string | null;
  issuedAmount: number | null;
  notes: string;
  updatedBy: string | null;
  updatedAt: string | null;
}

const isMissingTableError = (err: any): boolean => {
  const msg = String(err?.message || err?.details || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
};

const configKeyForMonth = (month: string) => `fiscal_invoices_${month}`;

/**
 * Carrega os registros de controle de emissão de NFS-e do mês.
 * Usa `public.fiscal_invoices` se a migration já foi aplicada; caso contrário,
 * faz fallback transparente para `platform_config` (`fiscal_invoices_YYYY-MM`).
 */
export async function loadMonthFiscalInvoices(
  supabase: SupabaseClient,
  month: string
): Promise<{ map: Record<string, FiscalInvoiceRecord>; storage: 'table' | 'platform_config' }> {
  const map: Record<string, FiscalInvoiceRecord> = {};

  try {
    const { data, error } = await supabase
      .from('fiscal_invoices')
      .select('month, tax_key, partner_ids, documento, tomador_nome, status, nfse_number, nfse_series, issued_at, issued_amount, notes, updated_by, updated_at')
      .eq('month', month);

    if (!error && Array.isArray(data)) {
      for (const row of data) {
        const key = String(row.tax_key || '');
        if (!key) continue;
        map[key] = {
          month: String(row.month || month),
          taxKey: key,
          partnerIds: Array.isArray(row.partner_ids) ? row.partner_ids.map(String) : [],
          documento: String(row.documento || ''),
          tomadorNome: String(row.tomador_nome || ''),
          status: (['PENDING', 'ISSUED', 'EXEMPT'].includes(String(row.status)) ? row.status : 'PENDING') as FiscalInvoiceStatus,
          nfseNumber: String(row.nfse_number || ''),
          nfseSeries: String(row.nfse_series || ''),
          issuedAt: row.issued_at ? String(row.issued_at) : null,
          issuedAmount: row.issued_amount !== null && row.issued_amount !== undefined ? Number(row.issued_amount) : null,
          notes: String(row.notes || ''),
          updatedBy: row.updated_by ? String(row.updated_by) : null,
          updatedAt: row.updated_at ? String(row.updated_at) : null,
        };
      }
      return { map, storage: 'table' };
    }

    if (error && !isMissingTableError(error)) {
      console.warn('[fiscalInvoicesStore] Erro lendo fiscal_invoices:', error.message);
    }
  } catch (e: any) {
    console.warn('[fiscalInvoicesStore] Exceção lendo fiscal_invoices:', e?.message);
  }

  // Fallback seguro em platform_config
  try {
    const { data: cfg } = await supabase
      .from('platform_config')
      .select('value')
      .eq('key', configKeyForMonth(month))
      .maybeSingle();

    const raw = cfg?.value;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [key, val] of Object.entries(raw as Record<string, any>)) {
        if (!val || typeof val !== 'object') continue;
        map[key] = {
          month,
          taxKey: key,
          partnerIds: Array.isArray(val.partnerIds) ? val.partnerIds.map(String) : [],
          documento: String(val.documento || ''),
          tomadorNome: String(val.tomadorNome || ''),
          status: (['PENDING', 'ISSUED', 'EXEMPT'].includes(String(val.status)) ? val.status : 'PENDING') as FiscalInvoiceStatus,
          nfseNumber: String(val.nfseNumber || ''),
          nfseSeries: String(val.nfseSeries || ''),
          issuedAt: val.issuedAt ? String(val.issuedAt) : null,
          issuedAmount: val.issuedAmount !== null && val.issuedAmount !== undefined ? Number(val.issuedAmount) : null,
          notes: String(val.notes || ''),
          updatedBy: val.updatedBy ? String(val.updatedBy) : null,
          updatedAt: val.updatedAt ? String(val.updatedAt) : null,
        };
      }
    }
  } catch (e: any) {
    console.warn('[fiscalInvoicesStore] Erro no fallback platform_config:', e?.message);
  }

  return { map, storage: 'platform_config' };
}

/**
 * Salva/atualiza o status de emissão de NFS-e de um tomador no mês.
 */
export async function upsertMonthFiscalInvoice(
  supabase: SupabaseClient,
  record: Omit<FiscalInvoiceRecord, 'updatedAt'>
): Promise<{ ok: boolean; record?: FiscalInvoiceRecord; storage?: 'table' | 'platform_config'; error?: string }> {
  const nowIso = new Date().toISOString();
  const normalized: FiscalInvoiceRecord = {
    ...record,
    nfseNumber: String(record.nfseNumber || '').trim(),
    nfseSeries: String(record.nfseSeries || '').trim(),
    notes: String(record.notes || '').trim(),
    issuedAt: record.status === 'ISSUED' ? (record.issuedAt || nowIso) : (record.issuedAt || null),
    updatedAt: nowIso,
  };

  // 1. Tenta tabela dedicada public.fiscal_invoices
  try {
    const { error } = await supabase
      .from('fiscal_invoices')
      .upsert(
        {
          month: normalized.month,
          tax_key: normalized.taxKey,
          partner_ids: normalized.partnerIds,
          documento: normalized.documento || null,
          tomador_nome: normalized.tomadorNome || null,
          status: normalized.status,
          nfse_number: normalized.nfseNumber || null,
          nfse_series: normalized.nfseSeries || null,
          issued_at: normalized.issuedAt,
          issued_amount: normalized.issuedAmount,
          notes: normalized.notes || null,
          updated_by: normalized.updatedBy || null,
          updated_at: nowIso,
        },
        { onConflict: 'month,tax_key' }
      );

    if (!error) {
      return { ok: true, record: normalized, storage: 'table' };
    }
    if (!isMissingTableError(error)) {
      return { ok: false, error: error.message };
    }
  } catch (e: any) {
    if (!isMissingTableError(e)) {
      return { ok: false, error: e?.message || 'Erro ao gravar fiscal_invoices' };
    }
  }

  // 2. Fallback em platform_config
  try {
    const cfgKey = configKeyForMonth(normalized.month);
    const { data: existing } = await supabase
      .from('platform_config')
      .select('value')
      .eq('key', cfgKey)
      .maybeSingle();

    const currentMap: Record<string, any> =
      existing?.value && typeof existing.value === 'object' && !Array.isArray(existing.value)
        ? { ...(existing.value as Record<string, any>) }
        : {};

    currentMap[normalized.taxKey] = normalized;

    const { error: upsertErr } = await supabase
      .from('platform_config')
      .upsert({ key: cfgKey, value: currentMap, updated_at: nowIso }, { onConflict: 'key' });

    if (upsertErr) {
      return { ok: false, error: upsertErr.message };
    }
    return { ok: true, record: normalized, storage: 'platform_config' };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Erro ao gravar controle fiscal em platform_config' };
  }
}
