-- Rollback da migration 20261212010000_r73_radar_origin_coordinates.sql
-- Restaura get_driver_radar() à assinatura R39 anterior.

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
  created_at TIMESTAMPTZ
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
    COALESCE(sf.store_name, u_seller.name, 'Loja / Batedeira')::text AS origin_name,
    COALESCE(u_seller.bairro, 'Centro')::text AS origin_bairro,
    COALESCE(o.delivery_bairro, u_buyer.bairro, 'Destino')::text AS delivery_bairro,
    ROUND(COALESCE(o.delivery_lat, 0)::numeric, 2) AS approx_lat,
    ROUND(COALESCE(o.delivery_lng, 0)::numeric, 2) AS approx_lng,
    o.created_at
  FROM public.orders o
  LEFT JOIN public.storefronts sf ON sf.id = o.seller_storefront_id
  LEFT JOIN public.users u_seller ON u_seller.id = sf.partner_id
  LEFT JOIN public.users u_buyer ON u_buyer.id = o.buyer_id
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
