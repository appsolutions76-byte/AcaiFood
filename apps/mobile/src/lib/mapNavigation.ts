// Utilitários centralizados para resolução de coordenadas, MapModal, Google Maps e Waze.
// Garante consistência entre o mapa interno (Leaflet/OSRM) e a navegação externa (Google Maps / Waze),
// evitando fallback cego para o centro de Belém quando a loja ou cliente está em outro bairro/cidade.

export interface ResolvedMapPoint {
  lat: number;
  lng: number;
  name: string;
  veiculo?: string;
  address?: string;
  bairro?: string;
  isApprox?: boolean;
}

export interface ResolvedOrderMapData {
  origem: ResolvedMapPoint | null;
  destino: ResolvedMapPoint | null;
  motorista: ResolvedMapPoint | null;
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
 * Se for exatamente a coordenada padrão de fallback do Centro de Belém, mas houver
 * um endereço escrito ou bairro fora do centro, preferimos o endereço escrito.
 */
export function shouldUseCoordOverAddress(
  lat?: number | null,
  lng?: number | null,
  address?: string | null,
  bairro?: string | null
): boolean {
  if (!isValidCoord(lat, lng)) return false;
  if (!isDefaultFallbackCoord(lat, lng)) return true;

  const cleanAddress = String(address || '').trim();
  const normBairro = normalizeText(bairro);
  const isGpsPlaceholder = /^localiza[cç][aã]o\s+gps/i.test(cleanAddress);
  const hasRealAddress = Boolean(cleanAddress) && !isGpsPlaceholder;

  if (normBairro && !CENTRAL_BELEM_BAIRROS.has(normBairro) && hasRealAddress) {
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
  bairro?: string | null
): string {
  if (shouldUseCoordOverAddress(lat, lng, address, bairro)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${Number(lat)},${Number(lng)}&travelmode=driving`;
  }
  const cleanAddr = String(address || '').trim();
  if (cleanAddr && !/^localiza[cç][aã]o\s+gps/i.test(cleanAddr)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(cleanAddr)}&travelmode=driving`;
  }
  if (isValidCoord(lat, lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${Number(lat)},${Number(lng)}&travelmode=driving`;
  }
  return '';
}

export function buildWazeUrl(
  lat?: number | null,
  lng?: number | null,
  address?: string | null,
  bairro?: string | null
): string {
  if (shouldUseCoordOverAddress(lat, lng, address, bairro)) {
    return `https://waze.com/ul?ll=${Number(lat)},${Number(lng)}&navigate=yes`;
  }
  const cleanAddr = String(address || '').trim();
  if (cleanAddr && !/^localiza[cç][aã]o\s+gps/i.test(cleanAddr)) {
    return `https://waze.com/ul?q=${encodeURIComponent(cleanAddr)}&navigate=yes`;
  }
  if (isValidCoord(lat, lng)) {
    return `https://waze.com/ul?ll=${Number(lat)},${Number(lng)}&navigate=yes`;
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
  const rawOrigLat = Number(order?.originLat || origemUser?.lat || origemUser?.latitude || 0);
  const rawOrigLng = Number(order?.originLng || origemUser?.lng || origemUser?.longitude || 0);
  const hasValidOrigin = isValidCoord(rawOrigLat, rawOrigLng);

  const origemBairro = origemUser?.bairro || order?.origem_bairro || '';
  const origemAddress =
    joinAddress(origemUser?.endereco || origemUser?.address || order?.lojaEndereco, origemBairro, cityName) ||
    joinAddress(order?.lojaNome || origemUser?.name, origemBairro, cityName);

  const origem: ResolvedMapPoint = {
    lat: hasValidOrigin ? rawOrigLat : 0,
    lng: hasValidOrigin ? rawOrigLng : 0,
    name: order?.lojaNome || origemUser?.name || (isColeta ? 'Loja de Açaí' : 'Retirada'),
    address: origemAddress,
    bairro: origemBairro,
  };

  // --- DESTINO (Entrega) ---
  const rawDestLat = isColeta
    ? Number(destinoUser?.lat || destinoUser?.latitude || order?.deliveryLat || 0)
    : Number(order?.deliveryLat || destinoUser?.lat || destinoUser?.latitude || 0);
  const rawDestLng = isColeta
    ? Number(destinoUser?.lng || destinoUser?.longitude || order?.deliveryLng || 0)
    : Number(order?.deliveryLng || destinoUser?.lng || destinoUser?.longitude || 0);
  const hasValidDest = isValidCoord(rawDestLat, rawDestLng);

  const destBairro = isColeta
    ? (destinoUser?.bairro || 'Ecoponto')
    : (order?.delivery_bairro || destinoUser?.bairro || '');

  const destAddress = isColeta
    ? joinAddress(destinoUser?.endereco || 'Ecoponto Municipal', destinoUser?.bairro, cityName)
    : (isRadar
        ? joinAddress(destBairro, cityName)
        : joinAddress(order?.deliveryAddress, destBairro, destinoUser?.cidade || cityName) ||
          joinAddress(destinoUser?.endereco || destinoUser?.address, destinoUser?.bairro, destinoUser?.cidade || cityName));

  const destName = isColeta
    ? (destinoUser?.name || 'Ecoponto Municipal')
    : (isRadar
        ? `Destino (${destBairro || 'Entrega'})`
        : (order?.clienteNome || destinoUser?.name || 'Entrega'));

  const destino: ResolvedMapPoint = {
    lat: hasValidDest ? rawDestLat : 0,
    lng: hasValidDest ? rawDestLng : 0,
    name: destName,
    address: destAddress,
    bairro: destBairro,
    isApprox: isRadar && !isColeta,
  };

  // --- MOTORISTA (somente quando há GPS real) ---
  let motorista: ResolvedMapPoint | null = null;
  if (options?.includeCurrentDriver && currentUser) {
    const dLat = Number(currentUser.lat || currentUser.latitude || 0);
    const dLng = Number(currentUser.lng || currentUser.longitude || 0);
    if (isValidCoord(dLat, dLng)) {
      motorista = {
        lat: dLat,
        lng: dLng,
        name: currentUser.name || 'Sua Posição',
        veiculo: currentUser.veiculo || options?.defaultVehicle || 'Moto',
      };
    }
  } else if (order?.motoristaId && users?.[order.motoristaId]) {
    const mUser = users[order.motoristaId];
    const mLat = Number(mUser.lat || mUser.latitude || 0);
    const mLng = Number(mUser.lng || mUser.longitude || 0);
    if (isValidCoord(mLat, mLng)) {
      motorista = {
        lat: mLat,
        lng: mLng,
        name: mUser.name || order.motoristaNome || 'Entregador',
        veiculo: mUser.veiculo || options?.defaultVehicle || 'Moto',
      };
    }
  }

  const orderDist = Number(order?.distancia || 0);

  return {
    origem,
    destino,
    motorista,
    orderDistanceKm: Number.isFinite(orderDist) && orderDist > 0 ? orderDist : undefined,
    isRadarPreview: isRadar,
  };
}
