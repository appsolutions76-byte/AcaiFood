-- ==============================================================================
-- AÇAÍFOOD — R73: Coordenadas e identificação reais da origem no radar de entregas
-- Timestamp: 20261212010000
--
-- Problema corrigido:
--   get_driver_radar() devolvia apenas origin_name e origin_bairro, sem origin_id,
--   origin_lat, origin_lng, origin_address ou origin_cidade. Ao abrir "Ver Rota"
--   no radar (motoboy/caminhão), o mapa caía no fallback do Centro de Belém
--   (-1.4558, -48.4908), gerando distâncias irreais (ex.: 19,4 km em vez de 3,4 km)
--   e enviando o link "Google Maps (Retirada)" para o centro da cidade.
--
-- Privacidade (LGPD):
--   - Mantém approx_lat / approx_lng arredondados para 2 casas (~1 km) no destino.
--   - Não expõe nome, telefone, CPF ou endereço residencial do cliente.
--   - Expõe apenas dados comerciais da loja/fornecedor de retirada (já públicos
--     para usuários autenticados em public.users via can_view_user).
--
-- Reversão: supabase/rollback/20261212010000_r73_radar_origin_coordinates_rollback.sql
-- ==============================================================================

DROP FUNCTION IF EXISTS public.get_driver_radar();

CREATE FUNCTION public.get_driver_radar()
RETURNS TABLE (
  id UUID,
  order_type TEXT,
  status TEXT,
  delivery_distance_km NUMERIC,
  driver_payout_amount NUMERIC,
  origin_name TEXT,
  origin_bairro TEXT,
  delivery_bairro TEXT,
  approx_lat NUMERIC,
  approx_lng NUMERIC,
  created_at TIMESTAMPTZ,
  origin_id UUID,
  origin_lat NUMERIC,
  origin_lng NUMERIC,
  origin_address TEXT,
  origin_cidade TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_is_service BOOLEAN := (COALESCE(auth.role(), 'anon') = 'service_role');
  v_is_admin BOOLEAN := FALSE;
  v_serve_mode TEXT := 'ALL';
BEGIN
  IF v_caller_id IS NULL AND NOT v_is_service THEN
    RETURN;
  END IF;

  IF v_caller_id IS NOT NULL THEN
    SELECT COALESCE(u.serve_mode, 'ALL'),
           (COALESCE(u.is_admin, false) OR lower(COALESCE(u.role, '')) = 'admin')
      INTO v_serve_mode, v_is_admin
      FROM public.users u
     WHERE u.id = v_caller_id;
  END IF;

  RETURN QUERY
  SELECT
    o.id,
    COALESCE(o.order_type, 'B2C')::text AS order_type,
    o.status::text,
    COALESCE(o.delivery_distance_km, 0)::numeric AS delivery_distance_km,
    COALESCE(o.driver_payout_amount, 0)::numeric AS driver_payout_amount,
    CASE
      WHEN upper(COALESCE(o.order_type, 'B2C')) = 'COLETA'
        THEN COALESCE(NULLIF(btrim(sf_buyer.store_name), ''), u_buyer.name, 'Loja / Batedeira')::text
      ELSE COALESCE(NULLIF(btrim(sf.store_name), ''), u_seller.name, 'Loja / Batedeira')::text
    END AS origin_name,
    CASE
      WHEN upper(COALESCE(o.order_type, 'B2C')) = 'COLETA'
        THEN COALESCE(u_buyer.bairro, 'Centro')::text
      ELSE COALESCE(u_seller.bairro, 'Centro')::text
    END AS origin_bairro,
    COALESCE(o.delivery_bairro, u_buyer.bairro, 'Destino')::text AS delivery_bairro,
    ROUND(COALESCE(o.delivery_lat, u_buyer.latitude, 0)::numeric, 2) AS approx_lat,
    ROUND(COALESCE(o.delivery_lng, u_buyer.longitude, 0)::numeric, 2) AS approx_lng,
    o.created_at,
    CASE
      WHEN upper(COALESCE(o.order_type, 'B2C')) = 'COLETA' THEN u_buyer.id
      ELSE u_seller.id
    END AS origin_id,
    CASE
      WHEN upper(COALESCE(o.order_type, 'B2C')) = 'COLETA' THEN COALESCE(u_buyer.latitude, 0)::numeric
      ELSE COALESCE(u_seller.latitude, 0)::numeric
    END AS origin_lat,
    CASE
      WHEN upper(COALESCE(o.order_type, 'B2C')) = 'COLETA' THEN COALESCE(u_buyer.longitude, 0)::numeric
      ELSE COALESCE(u_seller.longitude, 0)::numeric
    END AS origin_lng,
    CASE
      WHEN upper(COALESCE(o.order_type, 'B2C')) = 'COLETA'
        THEN COALESCE(NULLIF(btrim(u_buyer.endereco), ''), NULLIF(btrim(u_buyer.address), ''), u_buyer.bairro)::text
      ELSE COALESCE(NULLIF(btrim(u_seller.endereco), ''), NULLIF(btrim(u_seller.address), ''), u_seller.bairro)::text
    END AS origin_address,
    CASE
      WHEN upper(COALESCE(o.order_type, 'B2C')) = 'COLETA' THEN COALESCE(u_buyer.cidade, 'Belém')::text
      ELSE COALESCE(u_seller.cidade, 'Belém')::text
    END AS origin_cidade
  FROM public.orders o
  LEFT JOIN public.storefronts sf ON sf.id = o.seller_storefront_id
  LEFT JOIN public.users u_seller ON u_seller.id = sf.partner_id
  LEFT JOIN public.users u_buyer ON u_buyer.id = o.buyer_id
  LEFT JOIN LATERAL (
    SELECT sf2.store_name
      FROM public.storefronts sf2
     WHERE sf2.partner_id = o.buyer_id
     LIMIT 1
  ) sf_buyer ON upper(COALESCE(o.order_type, 'B2C')) = 'COLETA'
  WHERE o.driver_id IS NULL
    AND o.status IN ('READY', 'SEARCHING_OPERATOR', 'ready')
    AND COALESCE(o.is_hidden, false) = false
    AND COALESCE(o.self_delivery, false) = false
    AND (
      v_is_service
      OR v_is_admin
      OR (
        (
          v_serve_mode <> 'SELECTED'
          OR EXISTS (
            SELECT 1
              FROM public.partner_referrals pr
             WHERE pr.partner_id = COALESCE(
                     CASE WHEN upper(COALESCE(o.order_type, 'B2C')) = 'COLETA' THEN o.buyer_id ELSE sf.partner_id END,
                     o.buyer_id
                   )
               AND pr.driver_id = v_caller_id
               AND pr.flow = upper(COALESCE(o.order_type, 'B2C'))
               AND pr.status = 'ACTIVE'
               AND pr.driver_serves = TRUE
          )
        )
        AND (
          (o.radar_open_at IS NOT NULL AND NOW() >= o.radar_open_at)
          OR (COALESCE(o.dispatch_mode, 'ALL') = 'ALL' AND o.radar_open_at IS NULL)
          OR EXISTS (
            SELECT 1
              FROM public.partner_referrals pr
             WHERE pr.partner_id = COALESCE(
                     CASE WHEN upper(COALESCE(o.order_type, 'B2C')) = 'COLETA' THEN o.buyer_id ELSE sf.partner_id END,
                     o.buyer_id
                   )
               AND pr.driver_id = v_caller_id
               AND pr.flow = upper(COALESCE(o.order_type, 'B2C'))
               AND pr.status = 'ACTIVE'
               AND pr.driver_serves = TRUE
          )
        )
      )
    )
  ORDER BY o.created_at DESC
  LIMIT 50;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_driver_radar() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_driver_radar() TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
