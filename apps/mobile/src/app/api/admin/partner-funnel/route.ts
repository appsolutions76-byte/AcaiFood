import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getFounderQuotaStatus, isStoreRole, isCourierRole } from '@/lib/founderQuota';
import { getAsaasApiKey, getAsaasBaseUrl } from '@/lib/asaasConfig';

export const dynamic = 'force-dynamic';

export interface FunnelPartnerItem {
  id: string;
  name: string;
  email?: string;
  phone: string;
  role: string;
  roleLabel: string;
  cidade: string;
  bairro?: string;
  cpfCnpj?: string;
  status: string;
  isOnline: boolean;
  asaasAccountId?: string;
  asaasAccountStatus: string;
  isActivationPaid: boolean;
  activationMethod: 'PAID' | 'FOUNDER_FREE' | 'PENDING';
  funnelCategory: 'PAID_BUT_INCOMPLETE' | 'PENDING_DOCUMENTS' | 'AWAITING_APPROVAL' | 'REJECTED' | 'PENDING_ACTIVATION' | 'APPROVED';
  categoryLabel: string;
  createdAt: string;
  hasCpfCnpj: boolean;
}

const ROLE_LABELS: Record<string, string> = {
  loja: 'Batedeira / Loja',
  partner: 'Batedeira / Loja',
  motorista: 'Motoboy / Entregador',
  caminhao: 'Motorista de Caminhão',
  fornecedor: 'Fornecedor de Frutos'
};

export async function GET(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  try {
    const supabase = getSupabaseAdmin();

    // 1. Buscar todos os parceiros cadastrados (excluindo clientes e administradores)
    const { data: users, error } = await supabase
      .from('users')
      .select('id, name, email, phone, telefone, role, cidade, bairro, endereco, cpf_cnpj, status, is_online, asaas_account_id, asaas_wallet_id, asaas_account_status, asaas_account_status_detail, activation_paid_at, activation_payment_id, created_at')
      .not('role', 'in', '("CLIENT","client","ADMIN","admin")')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[API /api/admin/partner-funnel] Erro ao buscar usuários:', error);
      return NextResponse.json({ error: 'Erro ao carregar parceiros: ' + error.message }, { status: 500 });
    }

    const partnerList = users || [];

    // 2. Consultar cobranças reais de ativação no Asaas (ACTIVATE_...)
    const apiKey = await getAsaasApiKey();
    const baseUrl = getAsaasBaseUrl(apiKey);

    const paidUserIds = new Set<string>();
    const pendingUserIds = new Set<string>();
    const paidCpfs = new Set<string>();
    const pendingCpfs = new Set<string>();

    if (apiKey) {
      try {
        // R75: paginação real no Asaas (até 10 páginas x 100 = 1.000 cobranças) para não perder ativações antigas
        const PAGE_LIMIT = 100;
        const MAX_PAGES = 10;
        for (let page = 0; page < MAX_PAGES; page++) {
          const offset = page * PAGE_LIMIT;
          const asaasRes = await fetch(`${baseUrl}/payments?limit=${PAGE_LIMIT}&offset=${offset}`, {
            headers: { 'access_token': apiKey },
            cache: 'no-store'
          });
          if (!asaasRes.ok) break;
          const asaasData = await asaasRes.json();
          const payments = Array.isArray(asaasData?.data) ? asaasData.data : [];
          for (const p of payments) {
            const ref = String(p.externalReference || '');
            const isReceived = p.status === 'RECEIVED' || p.status === 'CONFIRMED';
            const isPending = p.status === 'PENDING';

            if (ref.startsWith('ACTIVATE_CPF_')) {
              const cleanCpf = ref.replace('ACTIVATE_CPF_', '').replace(/\D/g, '');
              if (isReceived) paidCpfs.add(cleanCpf);
              else if (isPending) pendingCpfs.add(cleanCpf);
            } else if (ref.startsWith('ACTIVATE_')) {
              const uid = ref.replace('ACTIVATE_', '').trim();
              if (isReceived) paidUserIds.add(uid);
              else if (isPending) pendingUserIds.add(uid);
            }
          }
          if (!asaasData?.hasMore || payments.length < PAGE_LIMIT) break;
        }
      } catch (err) {
        console.warn('[API /api/admin/partner-funnel] Erro ao consultar pagamentos Asaas:', err);
      }
    }

    // 3. Processar cada parceiro e categorizar no funil com exatidão matemática
    let countPaidIncomplete = 0;
    let countPendingDocs = 0;
    let countAwaitingApproval = 0;
    let countRejected = 0;
    let countPendingActivation = 0;
    let countApproved = 0;

    const partners: FunnelPartnerItem[] = partnerList.map((u: any) => {
      const rawRole = String(u.role || '').trim().toLowerCase();
      const isStore = rawRole === 'partner' || rawRole === 'loja' || rawRole === 'seller';
      const isTruck = rawRole === 'caminhao' || rawRole === 'truck';
      const isCourier = rawRole === 'courier' || rawRole === 'motorista' || rawRole === 'driver' || rawRole === 'motoboy';
      const isSupplier = rawRole === 'supplier' || rawRole === 'fornecedor';

      const role = isStore
        ? 'loja'
        : isTruck
        ? 'caminhao'
        : isCourier
        ? 'motorista'
        : isSupplier
        ? 'fornecedor'
        : rawRole;
      const roleLabel = ROLE_LABELS[role] || 'Parceiro';

      const rawPhone = String(u.phone || u.telefone || '').replace(/\D/g, '');
      const rawDoc = String(u.cpf_cnpj || '').replace(/\D/g, '');
      const hasCpfCnpj = rawDoc.length === 11 || rawDoc.length === 14;

      const asaasStatus = String(u.asaas_account_status || (u.asaas_account_id ? 'PENDING_DOCUMENTS' : 'NO_ACCOUNT')).toUpperCase();

      // Ativação: apuração REAL baseada no banco (activation_paid_at) + cobranças Asaas paginadas
      const hasPaidPix = Boolean(u.activation_paid_at) || paidUserIds.has(u.id) || (hasCpfCnpj && paidCpfs.has(rawDoc));
      const hasPendingPix = !hasPaidPix && (pendingUserIds.has(u.id) || (hasCpfCnpj && pendingCpfs.has(rawDoc)));

      let isActivationPaid = false;
      let activationMethod: 'PAID' | 'FOUNDER_FREE' | 'PENDING' = 'PENDING';

      if (hasPaidPix) {
        // Pagou comprovadamente a taxa de R$ 15 via Pix no Asaas
        isActivationPaid = true;
        activationMethod = 'PAID';
      } else if (hasPendingPix) {
        // Cobrança Pix de R$ 15 foi gerada e está pendente
        isActivationPaid = false;
        activationMethod = 'PENDING';
      } else {
        // Não possui cobrança gerada: entrou pela Cota Grátis de Fundador
        isActivationPaid = true;
        activationMethod = 'FOUNDER_FREE';
      }

      // Categorização estrita do Funil (sem engolir categorias)
      let funnelCategory: FunnelPartnerItem['funnelCategory'] = 'PENDING_ACTIVATION';
      let categoryLabel = 'Aguardando Pagamento da Ativação';

      if (asaasStatus === 'APPROVED') {
        // 1. Liberado para ficar Online
        funnelCategory = 'APPROVED';
        categoryLabel = '100% Aprovado & Liberado';
        countApproved++;
      } else if (asaasStatus === 'REJECTED') {
        // 2. Documentos Recusados pelo banco Asaas
        funnelCategory = 'REJECTED';
        categoryLabel = 'Documentos Recusados pelo Asaas';
        countRejected++;
      } else if (asaasStatus === 'AWAITING_APPROVAL') {
        // 3. Documentos em Análise pelo Asaas
        funnelCategory = 'AWAITING_APPROVAL';
        categoryLabel = 'Em Análise pelo Asaas';
        countAwaitingApproval++;
      } else if (asaasStatus === 'PENDING_DOCUMENTS') {
        // 4. Subconta Asaas criada, mas faltam enviar documentos (RG/CNH ou selfie)
        funnelCategory = 'PENDING_DOCUMENTS';
        categoryLabel = 'Documentos Pendentes no Asaas';
        countPendingDocs++;
      } else if (!isActivationPaid) {
        // 5. Falta pagamento da ativação (Pix pendente)
        funnelCategory = 'PENDING_ACTIVATION';
        categoryLabel = 'Pix de Ativação Pendente (R$ 15)';
        countPendingActivation++;
      } else {
        // 6. Subconta Asaas ainda não criada (asaasStatus === 'NO_ACCOUNT')
        funnelCategory = 'PAID_BUT_INCOMPLETE';
        categoryLabel = activationMethod === 'PAID'
          ? '🚨 Pagou R$ 15 — Falta Abrir Conta Asaas'
          : 'Cota Grátis — Falta Abrir Conta Asaas';
        countPaidIncomplete++;
      }

      return {
        id: u.id,
        name: u.name || 'Parceiro sem nome',
        email: u.email || undefined,
        phone: rawPhone,
        role,
        roleLabel,
        cidade: String(u.cidade || '').trim() || 'Não informada',
        bairro: String(u.bairro || '').trim() || undefined,
        cpfCnpj: u.cpf_cnpj || undefined,
        status: u.status || 'paused',
        isOnline: Boolean(u.is_online),
        asaasAccountId: u.asaas_account_id || undefined,
        asaasAccountStatus: asaasStatus,
        isActivationPaid,
        activationMethod,
        funnelCategory,
        categoryLabel,
        createdAt: u.created_at || new Date().toISOString(),
        hasCpfCnpj
      };
    });

    return NextResponse.json({
      success: true,
      summary: {
        total: partners.length,
        paidIncomplete: countPaidIncomplete,
        pendingDocs: countPendingDocs,
        awaitingApproval: countAwaitingApproval,
        rejected: countRejected,
        pendingActivation: countPendingActivation,
        approved: countApproved
      },
      partners
    });
  } catch (err: any) {
    console.error('[API /api/admin/partner-funnel] Erro interno:', err);
    return NextResponse.json({ error: err.message || 'Erro interno ao consultar funil.' }, { status: 500 });
  }
}
