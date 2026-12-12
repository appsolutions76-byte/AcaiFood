import { NextResponse } from 'next/server';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

// R69: pedidos pagos sem aceite da loja e corridas prontas sem motoboy (últimas 3 h),
// mais quantos aparelhos têm aviso push ativo por perfil.
const STORE_WAIT_MIN = 3;
const DRIVER_WAIT_MIN = 3;

const DRIVER_ROLES = ['COURIER', 'MOTORISTA', 'MOTOBOY', 'DRIVER', 'CAMINHAO'];
const SELLER_ROLES = ['PARTNER', 'LOJA', 'BATEDEIRA', 'SUPPLIER', 'FORNECEDOR'];

export async function GET(request: Request) {
  const auth = await authorizeRequest(request, ['admin']);
  if (!auth.authorized) return unauthorizedResponse(auth.error);

  const supabase = getSupabaseAdmin();
  const now = Date.now();
  const since = new Date(now - 3 * 3600 * 1000).toISOString();

  const { data: orders, error } = await supabase
    .from('orders')
    .select('id, order_number, status, order_type, total_amount, charged_amount, created_at, paid_at, ready_at, dispatch_called_at, driver_id, self_delivery, delivery_bairro, seller_storefront_id, buyer_id')
    .in('status', ['PAID', 'paid', 'READY', 'ready', 'SEARCHING_OPERATOR'])
    .gte('created_at', since)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) return NextResponse.json({ error: 'Erro ao carregar pedidos' }, { status: 500 });

  const sfIds = Array.from(new Set((orders || []).map((o: any) => o.seller_storefront_id).filter(Boolean)));
  const storeById = new Map<string, any>();
  if (sfIds.length) {
    const { data: sfs } = await supabase
      .from('storefronts')
      .select('id, store_name, partner_id, users:partner_id(name, phone, telefone, cidade, bairro)')
      .in('id', sfIds);
    (sfs || []).forEach((s: any) => storeById.set(s.id, s));
  }

  const items: any[] = [];
  for (const o of orders || []) {
    const status = String(o.status || '').toUpperCase();
    const sf = storeById.get(o.seller_storefront_id) || {};
    const owner = Array.isArray(sf.users) ? sf.users[0] : sf.users;
    const base = {
      id: o.id,
      orderNumber: o.order_number,
      totalAmount: Number(o.total_amount ?? o.charged_amount ?? 0),
      storeName: sf.store_name || owner?.name || 'Loja',
      storePhone: owner?.phone || owner?.telefone || null,
      city: owner?.cidade || null,
      storeBairro: owner?.bairro || null,
      deliveryBairro: o.delivery_bairro || null,
    };
    if (status === 'PAID') {
      const t0 = new Date(o.paid_at || o.created_at).getTime();
      const mins = Math.floor((now - t0) / 60000);
      if (mins >= STORE_WAIT_MIN) items.push({ ...base, kind: 'loja', minutes: mins, since: new Date(t0).toISOString() });
    } else if (!o.driver_id && !o.self_delivery) {
      const t0 = new Date(o.ready_at || o.dispatch_called_at || o.created_at).getTime();
      const mins = Math.floor((now - t0) / 60000);
      if (mins >= DRIVER_WAIT_MIN) items.push({ ...base, kind: 'motoboy', minutes: mins, since: new Date(t0).toISOString() });
    }
  }
  items.sort((a, b) => b.minutes - a.minutes);

  // Cobertura dos avisos push
  let coverage = { lojas: 0, motoboys: 0, admins: 0, aparelhos: 0 };
  try {
    const { data: subs } = await supabase
      .from('push_subscriptions')
      .select('user_id, users:user_id(role, is_admin)')
      .eq('active', true)
      .limit(5000);
    const seen = { loja: new Set<string>(), moto: new Set<string>(), admin: new Set<string>() };
    for (const s of subs || []) {
      const u: any = Array.isArray((s as any).users) ? (s as any).users[0] : (s as any).users;
      const role = String(u?.role || '').toUpperCase();
      if (u?.is_admin || role === 'ADMIN') seen.admin.add(s.user_id);
      else if (DRIVER_ROLES.includes(role)) seen.moto.add(s.user_id);
      else if (SELLER_ROLES.includes(role)) seen.loja.add(s.user_id);
    }
    coverage = { lojas: seen.loja.size, motoboys: seen.moto.size, admins: seen.admin.size, aparelhos: (subs || []).length };
  } catch (_e) {}

  return NextResponse.json({ success: true, items, coverage, checkedAt: new Date(now).toISOString() });
}
