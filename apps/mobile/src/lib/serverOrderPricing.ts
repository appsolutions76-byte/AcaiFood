// Preço e distância do pedido calculados no SERVIDOR (C8). Os valores enviados pelo
// app (productsSubtotal, deliveryDistanceKm, items[].price, taxas) são ignorados.

export interface PricedItem {
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  selectedComplements?: string[];
  notes?: string;
}

export interface ServerPricingResult {
  ok: boolean;
  error?: string;
  productsSubtotal: number;
  distanceKm: number;
  items: PricedItem[];
  resolvedDeliveryLat?: number | null;
  resolvedDeliveryLng?: number | null;
}

const B2C_DEFAULTS: Record<string, number> = { popular: 20, medio: 26, grosso: 35, branco: 38, congelado: 35 };
const B2C_NAMES: Record<string, string> = {
  popular: 'Açaí Popular (1L)',
  medio: 'Açaí Medio (1L)',
  grosso: 'Açaí Grosso (1L)',
  branco: 'Açaí Branco Especial (1L)',
  congelado: 'Açaí Congelado para Viagem (1L)'
};

import { haversineKm, getRouteDistanceKm } from "@/lib/routeDistance";
import { isValidCoord, isDefaultFallbackCoord } from "@/lib/mapNavigation";

function parseMeta(raw: any): any {
  if (!raw || typeof raw !== 'string') return {};
  try { const p = JSON.parse(raw); return p && typeof p === 'object' ? p : {}; } catch { return {}; }
}

export async function priceOrderOnServer(params: {
  supabase: any;
  orderType: string;
  sellerStorefrontId: string | null;
  items: any[];
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  isCustomAddress?: boolean;
  buyerId: string;
  clientDistanceKm?: number;
}): Promise<ServerPricingResult> {
  const { supabase, orderType, sellerStorefrontId, items, buyerId, isCustomAddress } = params;
  const type = String(orderType || 'B2C').toUpperCase();

  // Distância: coordenadas da origem (loja/fornecedor) até o destino da entrega
  let originLat = 0, originLng = 0;
  let sf: any = null;
  if (sellerStorefrontId) {
    const { data } = await supabase
      .from('storefronts')
      .select('id, partner_id, price_b2b, price_b2c_popular, price_b2c_medio, price_b2c_grosso, logo_url')
      .eq('id', sellerStorefrontId)
      .maybeSingle();
    sf = data;
    if (sf?.partner_id) {
      const { data: partner } = await supabase.from('users').select('latitude, longitude').eq('id', sf.partner_id).maybeSingle();
      originLat = Number(partner?.latitude || 0);
      originLng = Number(partner?.longitude || 0);
    }
  }

  let destLat = Number(params.deliveryLat || 0);
  let destLng = Number(params.deliveryLng || 0);
  // R76: se o cliente digitou "Outro Endereço" (isCustomAddress) sem GPS explícito,
  // NÃO substitui pelo GPS residencial antigo do perfil — deixa null para o Google Maps usar o endereço digitado.
  if ((!destLat || !destLng) && !isCustomAddress) {
    const { data: buyer } = await supabase.from('users').select('latitude, longitude').eq('id', buyerId).maybeSingle();
    destLat = Number(buyer?.latitude || 0);
    destLng = Number(buyer?.longitude || 0);
  }

  // R76: ignora coordenadas fallback do Centro de Belém no cálculo OSRM para não gerar distâncias falsas
  const validOrigin = isValidCoord(originLat, originLng) && !isDefaultFallbackCoord(originLat, originLng);
  const validDest = isValidCoord(destLat, destLng) && !isDefaultFallbackCoord(destLat, destLng);

  // Distância real calculada pelas ruas (OSRM / OpenStreetMap)
  let distanceKm = 3.0;
  if (validOrigin && validDest) {
    distanceKm = await getRouteDistanceKm(originLat, originLng, destLat, destLng);
  }

  if (type === 'COLETA') {
    // Coleta: serviço de frete (sem produto). Sem loja de origem no pedido, a distância
    // informada pelo app é aceita dentro de limites; o valor sai do pricingEngine.
    const d = Number(params.clientDistanceKm || 0);
    const coletaKm = Number.isFinite(d) && d > 0 ? Math.min(Math.max(d, 0.5), 100) : 3.0;
    return {
      ok: true,
      productsSubtotal: 0,
      distanceKm: Number(coletaKm.toFixed(2)),
      items: [],
      resolvedDeliveryLat: destLat || null,
      resolvedDeliveryLng: destLng || null,
    };
  }

  if (!sf) {
    return { ok: false, error: 'Loja ou fornecedor do pedido não encontrado', productsSubtotal: 0, distanceKm, items: [] };
  }
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, error: 'Carrinho vazio', productsSubtotal: 0, distanceKm, items: [] };
  }

  const meta = parseMeta(sf.logo_url);
  const customIds = items
    .map((it: any) => String(it?.id || it?.product_id || ''))
    .filter(id => id && !['popular', 'medio', 'grosso', 'branco', 'congelado', 'lata', 'base'].includes(id));

  let customProducts: Record<string, any> = {};
  if (customIds.length > 0) {
    const { data: prods } = await supabase
      .from('products')
      .select('id, name, price, storefront_id')
      .in('id', customIds)
      .eq('storefront_id', sf.id);
    (prods || []).forEach((p: any) => { customProducts[p.id] = p; });
  }

  const priced: PricedItem[] = [];
  for (const it of items) {
    const id = String(it?.id || it?.product_id || '');
    const qty = Math.floor(Number(it?.quantity || 0));
    if (!id || !Number.isFinite(qty) || qty <= 0 || qty > 999) {
      return { ok: false, error: 'Quantidade inválida no carrinho', productsSubtotal: 0, distanceKm, items: [] };
    }

    let unit = 0;
    let name = '';
    if (type === 'B2C' && B2C_DEFAULTS[id] !== undefined) {
      if (meta?.availabilityB2C && meta.availabilityB2C[id] === false) {
        return { ok: false, error: 'Um item do carrinho está esgotado nesta loja', productsSubtotal: 0, distanceKm, items: [] };
      }
      const isMetaOnly = id === 'branco' || id === 'congelado';
      const col = isMetaOnly ? null : sf[`price_b2c_${id}`];
      unit = Number(col ?? (isMetaOnly ? meta?.priceB2C?.[id] : null) ?? B2C_DEFAULTS[id]);
      name = B2C_NAMES[id];
    } else if (type === 'B2B' && (id === 'lata' || id === 'base')) {
      if (meta?.availabilityB2B && meta.availabilityB2B.lata === false) {
        return { ok: false, error: 'Item esgotado neste fornecedor', productsSubtotal: 0, distanceKm, items: [] };
      }
      unit = Number(sf.price_b2b ?? 140);
      name = 'Lata de Açaí Fruto';
    } else if (customProducts[id]) {
      unit = Number(customProducts[id].price);
      name = String(customProducts[id].name || 'Produto');
    } else {
      return { ok: false, error: 'Produto inexistente ou de outra loja no carrinho', productsSubtotal: 0, distanceKm, items: [] };
    }

    if (!Number.isFinite(unit) || unit <= 0) {
      return { ok: false, error: 'Produto sem preço válido', productsSubtotal: 0, distanceKm, items: [] };
    }
    const cleanComplements = Array.isArray(it?.selectedComplements)
      ? it.selectedComplements
          .map((c: unknown) => String(c || '').trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 20)
      : [];
    const cleanNotes = typeof it?.notes === 'string' && it.notes.trim()
      ? it.notes.trim().slice(0, 240)
      : undefined;
    priced.push({
      product_id: B2C_DEFAULTS[id] !== undefined || id === 'lata' || id === 'base' ? null : id,
      product_name: name,
      quantity: qty,
      unit_price: unit,
      ...(cleanComplements.length > 0 ? { selectedComplements: cleanComplements } : {}),
      ...(cleanNotes ? { notes: cleanNotes } : {}),
    });
  }

  const productsSubtotal = Number(priced.reduce((acc, p) => acc + p.unit_price * p.quantity, 0).toFixed(2));
  return {
    ok: true,
    productsSubtotal,
    distanceKm,
    items: priced,
    resolvedDeliveryLat: validDest ? destLat : null,
    resolvedDeliveryLng: validDest ? destLng : null,
  };
}
