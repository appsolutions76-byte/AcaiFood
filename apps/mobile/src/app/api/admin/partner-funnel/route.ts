import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getFounderQuotaStatus, isStoreRole, isCourierRole } from '@/lib/founderQuota';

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
      .select('id, name, email, phone, telefone, role, cidade, bairro, endereco, cpf_cnpj, status, is_online, asaas_account_id, asaas_wallet_id, asaas_account_status, asaas_account_status_detail, created_at')
      .not('role', 'in', '("CLIENT","client","ADMIN","admin")')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[API /api/admin/partner-funnel] Erro ao buscar usuários:', error);
      return NextResponse.json({ error: 'Erro ao carregar parceiros: ' + error.message }, { status: 500 });
    }

    const partnerList = users || [];

    // 2. Buscar status geral de cotas de fundadores
    const quota = await getFounderQuotaStatus().catch(() => null);
    const activationEnabled = quota?.activationEnabled ?? true;

    // 3. Processar cada parceiro e categorizar no funil
    let countPaidIncomplete = 0;
    let countPendingDocs = 0;
    let countAwaitingApproval = 0;
    let countRejected = 0;
    let countPendingActivation = 0;
    let countApproved = 0;

    const partners: FunnelPartnerItem[] = partnerList.map((u: any) => {
      const rawRole = String(u.role || '').toLowerCase();
      const isStore = rawRole === 'partner' || rawRole === 'loja';
      const isCourier = rawRole === 'courier' || rawRole === 'motorista' || rawRole === 'caminhao';
      const isSupplier = rawRole === 'supplier' || rawRole === 'fornecedor';

      const role = isStore ? 'loja' : (isCourier ? 'motorista' : (isSupplier ? 'fornecedor' : rawRole));
      const roleLabel = 
        isStore ? 'Batedeira / Loja' :
        (rawRole === 'caminhao' ? 'Motorista de Caminhão' :
        (isCourier ? 'Motoboy / Entregador' :
        (isSupplier ? 'Fornecedor de Frutos' : 'Parceiro')));

      const rawPhone = String(u.phone || u.telefone || '').replace(/\D/g, '');
      const rawDoc = String(u.cpf_cnpj || '').replace(/\D/g, '');
      const hasCpfCnpj = rawDoc.length === 11 || rawDoc.length === 14;

      const asaasStatus = String(u.asaas_account_status || (u.asaas_account_id ? 'PENDING_DOCUMENTS' : 'NO_ACCOUNT')).toUpperCase();

      // Ativação: pago direto por Pix, carteira existente, ou enquadrado na cota gratuita de fundador
      let isActivationPaid = false;
      let activationMethod: 'PAID' | 'FOUNDER_FREE' | 'PENDING' = 'PENDING';

      if (!activationEnabled) {
        // Ativação desativada na plataforma = todos são isentos
        isActivationPaid = true;
        activationMethod = 'FOUNDER_FREE';
      } else if (Boolean(u.asaas_wallet_id) || asaasStatus === 'APPROVED') {
        // Já possui carteira Asaas ou conta aprovada
        isActivationPaid = true;
        activationMethod = 'PAID';
      } else {
        // Avaliar se este parceiro foi coberto pela cota gratuita na praça dele
        const cityQuota = quota?.cityBreakdown?.find((c: any) => 
          c.normalizedCity === String(u.cidade || '').toLowerCase().trim()
        );

        if (cityQuota) {
          const storeLimit = cityQuota.storesFreeQuota || 20;
          const courierLimit = cityQuota.couriersFreeQuota || 30;
          if (isStore && (cityQuota.storesSubsidized || 0) <= storeLimit) {
            isActivationPaid = true;
            activationMethod = 'FOUNDER_FREE';
          } else if (isCourier && (cityQuota.couriersSubsidized || 0) <= courierLimit) {
            isActivationPaid = true;
            activationMethod = 'FOUNDER_FREE';
          }
        } else {
          // Se não houver divisão específica de cidade, usa a cota global
          if (quota && quota.subsidizedCount <= quota.freeQuota) {
            isActivationPaid = true;
            activationMethod = 'FOUNDER_FREE';
          }
        }
      }

      // Categorização do Funil
      let funnelCategory: FunnelPartnerItem['funnelCategory'] = 'PENDING_ACTIVATION';
      let categoryLabel = 'Aguardando Pagamento da Ativação';

      if (asaasStatus === 'APPROVED' && isActivationPaid) {
        funnelCategory = 'APPROVED';
        categoryLabel = '100% Aprovado & Liberado';
        countApproved++;
      } else if (asaasStatus === 'REJECTED') {
        funnelCategory = 'REJECTED';
        categoryLabel = 'Documentos Recusados pelo Asaas';
        countRejected++;
        if (isActivationPaid) countPaidIncomplete++;
      } else if (asaasStatus === 'AWAITING_APPROVAL') {
        funnelCategory = 'AWAITING_APPROVAL';
        categoryLabel = 'Em Análise pelo Asaas';
        countAwaitingApproval++;
        if (isActivationPaid) countPaidIncomplete++;
      } else if (isActivationPaid && asaasStatus !== 'APPROVED') {
        // CASO CRÍTICO: O parceiro pagou a taxa (ou ganhou cota), mas não tem subconta ou faltam docs
        funnelCategory = 'PAID_BUT_INCOMPLETE';
        categoryLabel = asaasStatus === 'NO_ACCOUNT' 
          ? '🚨 Pagou Ativação — Falta Abrir Conta Asaas'
          : '🚨 Pagou Ativação — Documentos Pendentes';
        countPaidIncomplete++;
      } else if (!isActivationPaid) {
        funnelCategory = 'PENDING_ACTIVATION';
        categoryLabel = 'Aguardando Pagamento da Ativação';
        countPendingActivation++;
      } else {
        funnelCategory = 'PENDING_DOCUMENTS';
        categoryLabel = 'Documentos Pendentes no Asaas';
        countPendingDocs++;
      }

      return {
        id: u.id,
        name: u.name || 'Parceiro sem nome',
        email: u.email || undefined,
        phone: rawPhone,
        role,
        roleLabel: ROLE_LABELS[role] || 'Parceiro',
        cidade: u.cidade || 'Não informada',
        bairro: u.bairro || undefined,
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
