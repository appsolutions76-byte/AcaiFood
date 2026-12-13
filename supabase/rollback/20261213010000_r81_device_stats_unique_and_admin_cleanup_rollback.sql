-- ==============================================================================
-- ROLLBACK — R81: Reverte get_admin_device_stats() para versão R74 e remove
--                 admin_cleanup_own_sessions()
-- ==============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.admin_cleanup_own_sessions(UUID, UUID);

CREATE OR REPLACE FUNCTION public.get_admin_device_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_sessions_total INT := 0;
  v_sessions_unique INT := 0;
  v_sessions_24h INT := 0;
  v_sessions_by_role JSONB := '{}'::jsonb;
  v_push_total INT := 0;
  v_push_unique INT := 0;
  v_push_by_role JSONB := '{}'::jsonb;
BEGIN
  WITH classified_sessions AS (
    SELECT
      s.id AS session_id,
      s.user_id,
      s.updated_at,
      CASE
        WHEN COALESCE(u.is_admin, false) OR upper(COALESCE(u.role, '')) IN ('ADMIN', 'ADMINISTRADOR') THEN 'admin'
        WHEN upper(COALESCE(u.role, '')) IN ('PARTNER', 'LOJA', 'BATEDEIRA', 'PARTNER_ADMIN') THEN 'loja'
        WHEN upper(COALESCE(u.role, '')) IN ('SUPPLIER', 'FORNECEDOR') THEN 'fornecedor'
        WHEN upper(COALESCE(u.role, '')) IN ('CAMINHAO', 'CAMINHONEIRO')
          OR upper(COALESCE(u.vehicle_type, '')) IN ('TRUCK', 'DUMP_TRUCK')
          OR lower(COALESCE(u.vehicle_type, '')) LIKE '%caminh%'
          OR lower(COALESCE(u.vehicle_type, '')) LIKE '%caçamb%'
          OR lower(COALESCE(u.vehicle_type, '')) LIKE '%cacamb%' THEN 'caminhao'
        WHEN upper(COALESCE(u.role, '')) IN ('COURIER', 'MOTORISTA', 'MOTOBOY', 'DRIVER') THEN 'motoboy'
        ELSE 'cliente'
      END AS bucket
    FROM auth.sessions s
    LEFT JOIN public.users u ON u.id = s.user_id
    WHERE s.not_after IS NULL OR s.not_after > NOW()
  )
  SELECT
    COUNT(*)::int,
    COUNT(DISTINCT user_id)::int,
    COUNT(*) FILTER (WHERE updated_at >= NOW() - INTERVAL '24 hours')::int
  INTO v_sessions_total, v_sessions_unique, v_sessions_24h
  FROM classified_sessions;

  WITH classified_sessions AS (
    SELECT
      CASE
        WHEN COALESCE(u.is_admin, false) OR upper(COALESCE(u.role, '')) IN ('ADMIN', 'ADMINISTRADOR') THEN 'admin'
        WHEN upper(COALESCE(u.role, '')) IN ('PARTNER', 'LOJA', 'BATEDEIRA', 'PARTNER_ADMIN') THEN 'loja'
        WHEN upper(COALESCE(u.role, '')) IN ('SUPPLIER', 'FORNECEDOR') THEN 'fornecedor'
        WHEN upper(COALESCE(u.role, '')) IN ('CAMINHAO', 'CAMINHONEIRO')
          OR upper(COALESCE(u.vehicle_type, '')) IN ('TRUCK', 'DUMP_TRUCK')
          OR lower(COALESCE(u.vehicle_type, '')) LIKE '%caminh%'
          OR lower(COALESCE(u.vehicle_type, '')) LIKE '%caçamb%'
          OR lower(COALESCE(u.vehicle_type, '')) LIKE '%cacamb%' THEN 'caminhao'
        WHEN upper(COALESCE(u.role, '')) IN ('COURIER', 'MOTORISTA', 'MOTOBOY', 'DRIVER') THEN 'motoboy'
        ELSE 'cliente'
      END AS bucket
    FROM auth.sessions s
    LEFT JOIN public.users u ON u.id = s.user_id
    WHERE s.not_after IS NULL OR s.not_after > NOW()
  )
  SELECT COALESCE(jsonb_object_agg(bucket, cnt), '{}'::jsonb)
  INTO v_sessions_by_role
  FROM (SELECT bucket, COUNT(*)::int AS cnt FROM classified_sessions GROUP BY bucket) t;

  IF to_regclass('public.push_subscriptions') IS NOT NULL THEN
    WITH classified_push AS (
      SELECT
        p.id,
        p.user_id,
        CASE
          WHEN COALESCE(u.is_admin, false) OR upper(COALESCE(u.role, '')) IN ('ADMIN', 'ADMINISTRADOR') THEN 'admin'
          WHEN upper(COALESCE(u.role, '')) IN ('PARTNER', 'LOJA', 'BATEDEIRA', 'PARTNER_ADMIN') THEN 'loja'
          WHEN upper(COALESCE(u.role, '')) IN ('SUPPLIER', 'FORNECEDOR') THEN 'fornecedor'
          WHEN upper(COALESCE(u.role, '')) IN ('CAMINHAO', 'CAMINHONEIRO')
            OR upper(COALESCE(u.vehicle_type, '')) IN ('TRUCK', 'DUMP_TRUCK')
            OR lower(COALESCE(u.vehicle_type, '')) LIKE '%caminh%'
            OR lower(COALESCE(u.vehicle_type, '')) LIKE '%caçamb%'
            OR lower(COALESCE(u.vehicle_type, '')) LIKE '%cacamb%' THEN 'caminhao'
          WHEN upper(COALESCE(u.role, '')) IN ('COURIER', 'MOTORISTA', 'MOTOBOY', 'DRIVER') THEN 'motoboy'
          ELSE 'cliente'
        END AS bucket
      FROM public.push_subscriptions p
      LEFT JOIN public.users u ON u.id = p.user_id
      WHERE p.active = true
    )
    SELECT COUNT(*)::int, COUNT(DISTINCT user_id)::int
    INTO v_push_total, v_push_unique
    FROM classified_push;

    WITH classified_push AS (
      SELECT
        CASE
          WHEN COALESCE(u.is_admin, false) OR upper(COALESCE(u.role, '')) IN ('ADMIN', 'ADMINISTRADOR') THEN 'admin'
          WHEN upper(COALESCE(u.role, '')) IN ('PARTNER', 'LOJA', 'BATEDEIRA', 'PARTNER_ADMIN') THEN 'loja'
          WHEN upper(COALESCE(u.role, '')) IN ('SUPPLIER', 'FORNECEDOR') THEN 'fornecedor'
          WHEN upper(COALESCE(u.role, '')) IN ('CAMINHAO', 'CAMINHONEIRO')
            OR upper(COALESCE(u.vehicle_type, '')) IN ('TRUCK', 'DUMP_TRUCK')
            OR lower(COALESCE(u.vehicle_type, '')) LIKE '%caminh%'
            OR lower(COALESCE(u.vehicle_type, '')) LIKE '%caçamb%'
            OR lower(COALESCE(u.vehicle_type, '')) LIKE '%cacamb%' THEN 'caminhao'
          WHEN upper(COALESCE(u.role, '')) IN ('COURIER', 'MOTORISTA', 'MOTOBOY', 'DRIVER') THEN 'motoboy'
          ELSE 'cliente'
        END AS bucket
      FROM public.push_subscriptions p
      LEFT JOIN public.users u ON u.id = p.user_id
      WHERE p.active = true
    )
    SELECT COALESCE(jsonb_object_agg(bucket, cnt), '{}'::jsonb)
    INTO v_push_by_role
    FROM (SELECT bucket, COUNT(*)::int AS cnt FROM classified_push GROUP BY bucket) t;
  END IF;

  RETURN jsonb_build_object(
    'sessions', jsonb_build_object(
      'total', v_sessions_total,
      'unique_users', v_sessions_unique,
      'active_24h', v_sessions_24h,
      'by_role', v_sessions_by_role
    ),
    'push', jsonb_build_object(
      'total', v_push_total,
      'unique_users', v_push_unique,
      'by_role', v_push_by_role
    ),
    'generated_at', NOW()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_device_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_device_stats() TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
