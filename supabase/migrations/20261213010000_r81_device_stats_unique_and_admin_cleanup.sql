-- ==============================================================================
-- AÇAÍFOOD — R81: Contas únicas no painel "Contas logadas", filtro de sessões
--                 antigas (>7 dias) e limpeza segura das sessões extras do Admin
-- Timestamp: 20261213010000
-- Reversão:  supabase/rollback/20261213010000_r81_device_stats_unique_and_admin_cleanup_rollback.sql
--
-- Seguro para produção (zero downtime, não destrutivo, idempotente):
--  1. Atualiza get_admin_device_stats() para contar contas únicas por perfil
--     (COUNT(DISTINCT user_id)), separar sessões ativas (últimos 7 dias) das
--     sessões antigas (>7 dias) e informar quantas sessões extras do Admin existem.
--  2. Cria admin_cleanup_own_sessions(p_admin_id, p_keep_session_id) restrita a
--     service_role para encerrar APENAS as sessões antigas do próprio Admin,
--     preservando o aparelho atual e sem tocar em lojas, motoboys ou clientes.
-- ==============================================================================

BEGIN;

-- 1. Estatísticas agregadas por CONTAS ÚNICAS e filtro de sessões zumbis (> 7 dias)
CREATE OR REPLACE FUNCTION public.get_admin_device_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_window_days CONSTANT INT := 7;
  v_sessions_total INT := 0;
  v_sessions_unique INT := 0;
  v_sessions_24h_users INT := 0;
  v_sessions_24h_total INT := 0;
  v_stale_sessions INT := 0;
  v_total_all_sessions INT := 0;
  v_admin_total_sessions INT := 0;
  v_admin_unique_users INT := 0;
  v_sessions_by_role JSONB := '{}'::jsonb;
  v_sessions_count_by_role JSONB := '{}'::jsonb;
  v_push_total INT := 0;
  v_push_unique INT := 0;
  v_push_by_role JSONB := '{}'::jsonb;
BEGIN
  WITH classified_all AS (
    SELECT
      s.id AS session_id,
      s.user_id,
      COALESCE(s.updated_at, s.created_at) AS last_seen_at,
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
    COUNT(*) FILTER (WHERE last_seen_at >= NOW() - make_interval(days => v_window_days))::int,
    COUNT(DISTINCT user_id) FILTER (WHERE last_seen_at >= NOW() - make_interval(days => v_window_days))::int,
    COUNT(DISTINCT user_id) FILTER (WHERE last_seen_at >= NOW() - INTERVAL '24 hours')::int,
    COUNT(*) FILTER (WHERE last_seen_at >= NOW() - INTERVAL '24 hours')::int,
    COUNT(*) FILTER (WHERE last_seen_at < NOW() - make_interval(days => v_window_days))::int,
    COUNT(*) FILTER (WHERE bucket = 'admin')::int,
    COUNT(DISTINCT user_id) FILTER (WHERE bucket = 'admin')::int
  INTO
    v_total_all_sessions,
    v_sessions_total,
    v_sessions_unique,
    v_sessions_24h_users,
    v_sessions_24h_total,
    v_stale_sessions,
    v_admin_total_sessions,
    v_admin_unique_users
  FROM classified_all;

  -- Quebra por perfil (apenas sessões ativas nos últimos 7 dias):
  -- by_role = CONTAS ÚNICAS por perfil; sessions_by_role = total de sessões por perfil.
  WITH recent_sessions AS (
    SELECT
      s.user_id,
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
    WHERE (s.not_after IS NULL OR s.not_after > NOW())
      AND COALESCE(s.updated_at, s.created_at) >= NOW() - make_interval(days => v_window_days)
  ),
  grouped AS (
    SELECT
      bucket,
      COUNT(DISTINCT user_id)::int AS unique_cnt,
      COUNT(*)::int AS sess_cnt
    FROM recent_sessions
    GROUP BY bucket
  )
  SELECT
    COALESCE(jsonb_object_agg(bucket, unique_cnt), '{}'::jsonb),
    COALESCE(jsonb_object_agg(bucket, sess_cnt), '{}'::jsonb)
  INTO v_sessions_by_role, v_sessions_count_by_role
  FROM grouped;

  -- Push subscriptions (se a tabela R69 existir)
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
    SELECT COALESCE(jsonb_object_agg(bucket, cnt), '{}'::jsonb)
    INTO v_push_by_role
    FROM (SELECT bucket, COUNT(DISTINCT user_id)::int AS cnt FROM classified_push GROUP BY bucket) t;
  END IF;

  RETURN jsonb_build_object(
    'sessions', jsonb_build_object(
      'stats_version', 2,
      'window_days', v_window_days,
      'total', v_sessions_total,
      'unique_users', v_sessions_unique,
      'active_24h', v_sessions_24h_users,
      'sessions_24h', v_sessions_24h_total,
      'stale_sessions', v_stale_sessions,
      'total_all_sessions', v_total_all_sessions,
      'admin_total_sessions', v_admin_total_sessions,
      'admin_extra_sessions', GREATEST(0, v_admin_total_sessions - v_admin_unique_users),
      'by_role', v_sessions_by_role,
      'sessions_by_role', v_sessions_count_by_role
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

-- 2. Encerrar APENAS sessões antigas do próprio Admin (mantém o aparelho atual; não afeta nenhum outro usuário)
CREATE OR REPLACE FUNCTION public.admin_cleanup_own_sessions(
  p_admin_id UUID,
  p_keep_session_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_keep_id UUID;
  v_deleted INT := 0;
  v_remaining INT := 0;
BEGIN
  IF p_admin_id IS NULL THEN
    RAISE EXCEPTION 'p_admin_id é obrigatório';
  END IF;

  -- Preserva a sessão atual do JWT; se não localizada, preserva a sessão mais recente do próprio admin
  v_keep_id := p_keep_session_id;
  IF v_keep_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.sessions s WHERE s.id = v_keep_id AND s.user_id = p_admin_id
  ) THEN
    SELECT s.id
    INTO v_keep_id
    FROM auth.sessions s
    WHERE s.user_id = p_admin_id
    ORDER BY COALESCE(s.updated_at, s.created_at) DESC
    LIMIT 1;
  END IF;

  DELETE FROM auth.sessions s
  WHERE s.user_id = p_admin_id
    AND (v_keep_id IS NULL OR s.id <> v_keep_id);

  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  SELECT COUNT(*)::int
  INTO v_remaining
  FROM auth.sessions s
  WHERE s.user_id = p_admin_id
    AND (s.not_after IS NULL OR s.not_after > NOW());

  RETURN jsonb_build_object(
    'success', true,
    'deleted_sessions', v_deleted,
    'remaining_sessions', v_remaining,
    'kept_session_id', v_keep_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_cleanup_own_sessions(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_cleanup_own_sessions(UUID, UUID) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
