// Utilitários centralizados para resolução de coordenadas, MapModal e Google Maps.
// Garante consistência entre o mapa interno (Leaflet/OSRM) e a navegação externa (Google Maps),
// evitando fallback cego para o centro de Belém quando a loja ou cliente está em outro bairro/cidade.

export interface ResolvedMapPoint {
  lat: number;
  lng: number;
  name: string;
  veiculo?: string;
  address?: string;
  bairro?: string;
  cidade?: string;
  isApprox?: boolean;
}

export interface ResolvedOrderMapData {
  orderId?: string | null;
  origem: ResolvedMapPoint | null;
  destino: ResolvedMapPoint | null;
  motorista: ResolvedMapPoint | null;
  origemUserId?: string | null;
  destinoUserId?: string | null;
  motoristaUserId?: string | null;
  orderDistanceKm?: number;
  isRadarPreview?: boolean;
}

const DEFAULT_FALLBACK_COORDS: Array<[number, number]> = [
  [-1.45575, -48.49018], // cadastro/page.tsx fallback
  [-1.4558, -48.4908],   // motoboy/caminhao/admin fallback
  [-1.455, -48.490],     // page/batedeira/fornecedor fallback
  [-1.4552, -48.4902],   // destino fallback legado
];

const CENTRAL_BELEM_BAIRROS = new Set([
  'centro',
  'nazare',
  'umarizal',
  'reduto',
  'campina',
  'batista campos',
  'cidade velha',
  'sao bras',
]);

export function normalizeText(val?: string | null): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isValidCoord(lat?: number | null, lng?: number | null): boolean {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return false;
  if (la === 0 || ln === 0) return false;
  if (Math.abs(la) > 90 || Math.abs(ln) > 180) return false;
  return true;
}

/**
 * Detecta se a coordenada coincide exatamente (margem ~5 m) com as constantes
 * de fallback do Centro de Belém gravadas quando o GPS falhou no cadastro.
 */
export function isDefaultFallbackCoord(lat?: number | null, lng?: number | null): boolean {
  if (!isValidCoord(lat, lng)) return false;
  const la = Number(lat);
  const ln = Number(lng);
  return DEFAULT_FALLBACK_COORDS.some(
    ([fLat, fLng]) => Math.abs(la - fLat) < 0.00005 && Math.abs(ln - fLng) < 0.00005
  );
}

/**
 * Indica se a coordenada pode ser confiada para roteamento/Google Maps.
 * Se for exatamente a coordenada padrão de fallback do Centro de Belém:
 * - em qualquer cidade diferente de Belém (ex.: Afuá, Portel, Nova Timboteua), NUNCA confia;
 * - em Belém fora dos bairros centrais (ou com endereço escrito real), prefere o endereço escrito.
 */
export function shouldUseCoordOverAddress(
  lat?: number | null,
  lng?: number | null,
  address?: string | null,
  bairro?: string | null,
  cidade?: string | null
): boolean {
  if (!isValidCoord(lat, lng)) return false;
  if (!isDefaultFallbackCoord(lat, lng)) return true;

  const cleanAddress = String(address || '').trim();
  const normBairro = normalizeText(bairro);
  const normCidade = normalizeText(cidade);
  const isGpsPlaceholder = /^localiza[cç][aã]o\s+gps/i.test(cleanAddress);
  const hasRealAddress = Boolean(cleanAddress) && !isGpsPlaceholder;

  // Coordenada fallback é do Centro de Belém: em outra cidade, nunca usar essa coordenada
  if (normCidade && normCidade !== 'belem') {
    return false;
  }

  if (normBairro && !CENTRAL_BELEM_BAIRROS.has(normBairro) && hasRealAddress) {
    return false;
  }

  // Sem bairro central explícito, se existe endereço escrito real, prefere o endereço ao fallback
  if (!normBairro && hasRealAddress) {
    return false;
  }
  return true;
}

export function joinAddress(...parts: Array<string | undefined | null>): string {
  const result: string[] = [];
  const seenNormalized: string[] = [];

  for (const raw of parts) {
    const clean = String(raw || '').trim();
    if (!clean || clean === '—' || clean === '-') continue;
    if (/^localiza[cç][aã]o\s+gps/i.test(clean)) continue;

    const norm = normalizeText(clean);
    if (!norm) continue;
    if (seenNormalized.some(prev => prev === norm || prev.includes(norm))) continue;

    seenNormalized.push(norm);
    result.push(clean);
  }
  return result.join(', ');
}

export function buildGoogleMapsUrl(
  lat?: number | null,
  lng?: number | null,
  address?: string | null,
  bairro?: string | null,
  cidade?: string | null
): string {
  if (shouldUseCoordOverAddress(lat, lng, address, bairro, cidade)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}&travelmode=driving`;
  }
  const cleanAddr = String(address || '').trim();
  const fullAddr = joinAddress(
    cleanAddr && !/^localiza[cç][aã]o\s+gps/i.test(cleanAddr) ? cleanAddr : '',
    bairro,
    cidade,
    'PA',
    'Brasil'
  );
  if (fullAddr && normalizeText(fullAddr) !== 'pa brasil') {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(fullAddr)}&travelmode=driving`;
  }
  if (isValidCoord(lat, lng) && (!cidade || normalizeText(cidade) === 'belem')) {
    return `https://www.google.com/maps/dir/?api=1&destination=${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}&travelmode=driving`;
  }
  return '';
}

/**
 * Encontra o usuário/estabelecimento de origem (retirada) de um pedido no dicionário `users`.
 * Funciona para B2C (batedeira), B2B (fornecedor), COLETA (batedeira solicitante) e Radar.
 */
export function findOriginUserForOrder(order: any, users?: Record<string, any> | null): any | null {
  if (!order || !users) return null;
  const type = String(order.type || order.order_type || 'B2C').toUpperCase();

  // 1. Tentativa direta por IDs conhecidos na ordem correta para cada tipo
  const candidateIds =
    type === 'B2B'
      ? [order.fornecedorId, order.origemId]
      : type === 'COLETA'
        ? [order.origemId, order.lojaId, order.criadoPor, order.clienteId]
        : [order.lojaId, order.origemId];

  for (const id of candidateIds) {
    if (id && users[id]) return users[id];
  }

  // 2. Tentativa por storefrontId (quando origemId veio como seller_storefront_id)
  const sfId = order.seller_storefront_id || order.sellerStorefrontId || order.origemId;
  if (sfId) {
    const bySf = Object.values(users).find(
      (u: any) =>
        u &&
        (u.storefrontId === sfId ||
          (Array.isArray(u.storefronts) && u.storefronts.some((s: any) => s?.id === sfId)))
    );
    if (bySf) return bySf;
  }

  // 3. Fallback por nome + bairro (cobre pedidos do Radar mesmo antes da migration SQL de origin_id/origin_lat)
  const targetName = normalizeText(order.lojaNome || order.origin_name);
  const targetBairro = normalizeText(order.origem_bairro || order.origin_bairro);
  if (targetName && targetName !== 'estabelecimento parceiro' && targetName !== 'loja batedeira' && targetName !== 'ponto do acai') {
    const partnerUsers = Object.values(users).filter((u: any) => {
      if (!u) return false;
      const r = String(u.role || '').toLowerCase();
      return r === 'loja' || r === 'fornecedor' || r === 'partner' || r === 'supplier' || r === 'batedeira';
    });

    // Prioriza match exato de nome + bairro
    if (targetBairro) {
      const exactWithBairro = partnerUsers.find(
        (u: any) => normalizeText(u.name) === targetName && normalizeText(u.bairro) === targetBairro
      );
      if (exactWithBairro) return exactWithBairro;
    }

    // Depois match exato de nome
    const exactName = partnerUsers.find((u: any) => normalizeText(u.name) === targetName);
    if (exactName) return exactName;

    // Por fim match parcial de nome + bairro
    if (targetBairro) {
      const partialWithBairro = partnerUsers.find((u: any) => {
        const un = normalizeText(u.name);
        return un && (un.includes(targetName) || targetName.includes(un)) && normalizeText(u.bairro) === targetBairro;
      });
      if (partialWithBairro) return partialWithBairro;
    }
  }

  return null;
}

/**
 * Encontra o usuário de destino (entrega) de um pedido no dicionário `users`.
 */
export function findDestinationUserForOrder(order: any, users?: Record<string, any> | null): any | null {
  if (!order || !users) return null;
  const type = String(order.type || order.order_type || 'B2C').toUpperCase();

  if (type === 'COLETA') {
    return users['ecoponto'] || null;
  }

  const candidateIds =
    type === 'B2B'
      ? [order.destinoId, order.lojaId, order.criadoPor, order.buyerId]
      : [order.clienteId, order.buyerId, order.destinoId, order.criadoPor];

  for (const id of candidateIds) {
    if (id && users[id]) return users[id];
  }
  return null;
}

/**
 * Monta os pontos reais de Origem, Destino e Motorista para o MapModal,
 * evitando coordenadas falsas do centro de Belém.
 */
export function resolveOrderMapModalData(
  order: any,
  users?: Record<string, any> | null,
  currentUser?: any | null,
  options?: {
    isRadar?: boolean;
    includeCurrentDriver?: boolean;
    defaultVehicle?: string;
  }
): ResolvedOrderMapData {
  const isRadar = Boolean(options?.isRadar ?? order?.isRadarPreview);
  const type = String(order?.type || order?.order_type || 'B2C').toUpperCase();
  const isColeta = type === 'COLETA';

  const origemUser = findOriginUserForOrder(order, users);
  const destinoUser = findDestinationUserForOrder(order, users);

  const cityName = origemUser?.cidade || destinoUser?.cidade || order?.cidadeOrigem || currentUser?.cidade || 'Belém';

  // --- ORIGEM (Retirada) ---
  // R76: prioriza o GPS mais recente do cadastro da loja (origemUser) sobre o snapshot do radar (order.originLat),
  // garantindo que o MapModal e os botões Google Maps espelhem imediatamente atualizações de GPS da loja.
  const origemBairro = origemUser?.bairro || order?.origem_bairro || '';
  const origemCidade = origemUser?.cidade || order?.cidadeOrigem || cityName;
  const origemAddress =
    joinAddress(origemUser?.endereco || origemUser?.address || order?.lojaEndereco, origemBairro, origemCidade) ||
    joinAddress(order?.lojaNome || origemUser?.name, origemBairro, origemCidade);

  const userOrigLat = Number(origemUser?.lat || origemUser?.latitude || 0);
  const userOrigLng = Number(origemUser?.lng || origemUser?.longitude || 0);
  const snapOrigLat = Number(order?.originLat || 0);
  const snapOrigLng = Number(order?.originLng || 0);

  let rawOrigLat = 0;
  let rawOrigLng = 0;
  if (shouldUseCoordOverAddress(userOrigLat, userOrigLng, origemAddress, origemBairro, origemCidade)) {
    rawOrigLat = userOrigLat;
    rawOrigLng = userOrigLng;
  } else if (shouldUseCoordOverAddress(snapOrigLat, snapOrigLng, origemAddress, origemBairro, origemCidade)) {
    rawOrigLat = snapOrigLat;
    rawOrigLng = snapOrigLng;
  }
  const hasValidOrigin = isValidCoord(rawOrigLat, rawOrigLng);

  const origem: ResolvedMapPoint = {
    lat: hasValidOrigin ? rawOrigLat : 0,
    lng: hasValidOrigin ? rawOrigLng : 0,
    name: order?.lojaNome || origemUser?.name || (isColeta ? 'Loja de Açaí' : 'Retirada'),
    address: origemAddress,
    bairro: origemBairro,
    cidade: origemCidade,
  };

  // --- DESTINO (Entrega) ---
  const destBairro = isColeta
    ? (destinoUser?.bairro || 'Ecoponto')
    : (order?.delivery_bairro || destinoUser?.bairro || '');
  const destCidade = destinoUser?.cidade || cityName;

  const destAddress = isColeta
    ? joinAddress(destinoUser?.endereco || 'Ecoponto Municipal', destinoUser?.bairro, destCidade)
    : (isRadar
        ? joinAddress(destBairro, destCidade)
        : joinAddress(order?.deliveryAddress, destBairro, destCidade) ||
          joinAddress(destinoUser?.endereco || destinoUser?.address, destinoUser?.bairro, destCidade));

  const candDestLat = isColeta
    ? Number(destinoUser?.lat || destinoUser?.latitude || order?.deliveryLat || 0)
    : Number(order?.deliveryLat || destinoUser?.lat || destinoUser?.latitude || 0);
  const candDestLng = isColeta
    ? Number(destinoUser?.lng || destinoUser?.longitude || order?.deliveryLng || 0)
    : Number(order?.deliveryLng || destinoUser?.lng || destinoUser?.longitude || 0);

  const destCoordReliable = isRadar
    ? isValidCoord(candDestLat, candDestLng)
    : shouldUseCoordOverAddress(candDestLat, candDestLng, destAddress, destBairro, destCidade);
  const hasValidDest = destCoordReliable;

  const destName = isColeta
    ? (destinoUser?.name || 'Ecoponto Municipal')
    : (isRadar
        ? `Destino (${destBairro || 'Entrega'})`
        : (order?.clienteNome || destinoUser?.name || 'Entrega'));

  const destino: ResolvedMapPoint = {
    lat: hasValidDest ? candDestLat : 0,
    lng: hasValidDest ? candDestLng : 0,
    name: destName,
    address: destAddress,
    bairro: destBairro,
    cidade: destCidade,
    isApprox: isRadar && !isColeta,
  };

  // --- MOTORISTA (somente quando há GPS real) ---
  let motorista: ResolvedMapPoint | null = null;
  let motoristaUserId: string | null = null;
  if (options?.includeCurrentDriver && currentUser) {
    motoristaUserId = currentUser.id || null;
    const dLat = Number(currentUser.lat || currentUser.latitude || 0);
    const dLng = Number(currentUser.lng || currentUser.longitude || 0);
    if (isValidCoord(dLat, dLng) && !isDefaultFallbackCoord(dLat, dLng)) {
      motorista = {
        lat: dLat,
        lng: dLng,
        name: currentUser.name || 'Sua Posição',
        veiculo: currentUser.veiculo || options?.defaultVehicle || 'Moto',
      };
    }
  } else if (order?.motoristaId) {
    motoristaUserId = String(order.motoristaId);
    const mUser = users?.[order.motoristaId];
    const mLat = Number(mUser?.lat || mUser?.latitude || 0);
    const mLng = Number(mUser?.lng || mUser?.longitude || 0);
    if (isValidCoord(mLat, mLng) && !isDefaultFallbackCoord(mLat, mLng)) {
      motorista = {
        lat: mLat,
        lng: mLng,
        name: mUser?.name || order.motoristaNome || 'Entregador',
        veiculo: mUser?.veiculo || options?.defaultVehicle || 'Moto',
      };
    }
  }

  const orderDist = Number(order?.distancia || 0);
  const origemUserId = origemUser?.id || (isColeta ? (order?.origemId || order?.clienteId || null) : (order?.lojaId || order?.fornecedorId || order?.origemId || null));
  const destinoUserId = isColeta ? null : (isRadar ? null : (destinoUser?.id || order?.clienteId || order?.buyerId || order?.destinoId || null));

  return {
    orderId: order?.id ? String(order.id) : null,
    origem,
    destino,
    motorista,
    origemUserId: origemUserId ? String(origemUserId) : null,
    destinoUserId: destinoUserId ? String(destinoUserId) : null,
    motoristaUserId,
    orderDistanceKm: Number.isFinite(orderDist) && orderDist > 0 ? orderDist : undefined,
    isRadarPreview: isRadar,
  };
}
