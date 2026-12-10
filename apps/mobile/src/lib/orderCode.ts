/**
 * Formata o número público do pedido com exatamente 4 dígitos numéricos (0001–9999),
 * seguindo o padrão de apps de delivery (iFood / Rappi / AiQFome).
 *
 * 1. Modo principal (sequencial por batedeira/loja):
 *    Quando `orderNumber` vem do banco (`orders.order_number`), exibe o contador
 *    sequencial daquela batedeira em ciclo de 0001 a 9999 (9.999 pedidos seguidos
 *    sem repetir, nunca exibindo 0000).
 * 2. Fallback automático (compatibilidade antes da migration ou telas sem o objeto Order):
 *    Gera deterministicamente 4 dígitos (0001–9999) via hash FNV-1a 32-bit do UUID.
 */
export function getOrderShortCode(orderId?: string | null, orderNumber?: number | null): string {
  if (typeof orderNumber === 'number' && Number.isFinite(orderNumber) && orderNumber > 0) {
    const cycle = ((Math.floor(orderNumber) - 1) % 9999) + 1;
    return String(cycle).padStart(4, '0');
  }

  const raw = String(orderId || '').trim().toLowerCase();
  if (!raw) return '0000';

  if (/^\d{4}$/.test(raw)) {
    return raw;
  }

  // FNV-1a 32-bit hash determinístico (faixa 0001–9999)
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const unsigned = hash >>> 0;
  return String((unsigned % 9999) + 1).padStart(4, '0');
}

/**
 * Verifica se a busca do usuário corresponde ao código de 4 dígitos (com ou sem '#'),
 * ao número sequencial completo ou ao UUID original do pedido.
 */
export function matchesOrderCodeQuery(orderId?: string | null, query?: string | null, orderNumber?: number | null): boolean {
  const cleanQuery = String(query || '').trim().toLowerCase().replace(/^#/, '');
  if (!cleanQuery) return true;

  const shortCode = getOrderShortCode(orderId, orderNumber);
  if (shortCode.includes(cleanQuery)) return true;

  if (typeof orderNumber === 'number' && Number.isFinite(orderNumber) && String(orderNumber).includes(cleanQuery)) {
    return true;
  }

  const rawId = String(orderId || '').toLowerCase();
  return rawId.includes(cleanQuery);
}
