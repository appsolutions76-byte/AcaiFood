import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { onlyDocDigits, isValidCpfCnpj } from '@/lib/document';

export const dynamic = 'force-dynamic';

// R59 — Parceiros (loja, fornecedor, motorista) com CPF/CNPJ vazio ou inválido.
// Sem um documento válido eles não conseguem abrir a conta Asaas.
const maskDoc = (d: string) => {
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  return d ? `${d.length} dígitos` : '';
};

export async function GET(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('users')
    .select('id, name, role, phone, cidade, bairro, cpf_cnpj, asaas_account_id, asaas_account_status, created_at')
    .neq('role', 'CLIENT')
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: 'Erro ao carregar usuários' }, { status: 500 });
  }

  const issues = (data || [])
    .filter((u: any) => !['CLIENT', 'CLIENTE', 'ADMIN'].includes(String(u.role || '').toUpperCase()))
    .map((u: any) => {
      const d = onlyDocDigits(u.cpf_cnpj);
      if (isValidCpfCnpj(d)) return null;
      const reason = !d ? 'EMPTY' : (d.length !== 11 && d.length !== 14) ? 'WRONG_LENGTH' : 'BAD_DIGITS';
      return {
        id: u.id,
        name: u.name,
        role: u.role,
        phone: u.phone,
        cidade: u.cidade,
        bairro: u.bairro,
        docMasked: maskDoc(d),
        reason,
        hasAsaasAccount: !!u.asaas_account_id,
        asaasStatus: u.asaas_account_status || null,
        createdAt: u.created_at,
      };
    })
    .filter(Boolean);

  return NextResponse.json({ success: true, issues });
}
