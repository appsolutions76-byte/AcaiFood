-- ==============================================================================
-- AÇAÍFOOD — R74: Botão STOP / Parar App (2 níveis) + Contagem de Celulares Logados
-- Timestamp: 20261212020000
--
-- 1. Evolui public.app_control (criada na R71) com controle global em 2 níveis:
--      - 'OPEN'              -> operação normal
--      - 'PAUSED_NEW_ORDERS' -> bloqueia novos pedidos/Pix, mantém entregas ativas
--      - 'STOPPED'           -> tela cheia de manutenção para todos (exceto Admin)
-- 2. Atualiza get_app_control() mantendo force_logout_at e server_now (compatível com R71).
-- 3. Cria admin_set_app_mode() (restrita a service_role).
-- 4. Cria get_admin_device_stats() (restrita a service_role) para contar sessões
--    logadas em auth.sessions e aparelhos com Push ativo em push_subscriptions.
--
-- Reversão: supabase/rollback/20261212020000_r74_app_stop_and_device_stats_rollback.sql
-- ==============================================================================

-- 1. Colunas de controle STOP em public.app_control ------------------------------
CREATE TABLE IF NOT EXISTS public.app_control (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  force_logout_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID
);
INSERT INTO public.app_control(id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.app_control
  ADD COLUMN IF NOT EXISTS app_mode TEXT NOT NULL DEFAULT 'OPEN',
  ADD COLUMN IF NOT EXISTS stop_message TEXT,
  ADD COLUMN IF NOT EXISTS stop_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS stop_updated_by UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.app_control'::regclass
       AND conname = 'app_control_app_mode_check'
  ) THEN
    ALTER TABLE public.app_control
      ADD CONSTRAINT app_control_app_mode_check
      CHECK (app_mode IN ('OPEN', 'PAUSED_NEW_ORDERS', 'STOPPED'));
  END IF;
END $$;

ALTER TABLE public.app_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_control FROM anon, authenticated;

-- 2. Leitura pública de estado operacional (sem dados pessoais) -----------------
DROP FUNCTION IF EXISTS public.get_app_control();

CREATE FUNCTION public.get_app_control()
RETURNS TABLE (
  force_logout_at TIMESTAMPTZ,
  server_now TIMESTAMPTZ,
  app_mode TEXT,
  stop_message TEXT,
  stop_updated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.force_logout_at,
    NOW() AS server_now,
    COALESCE(c.app_mode, 'OPEN')::text AS app_mode,
    c.stop_message,
    c.stop_updated_at
  FROM public.app_control c
  WHERE c.id = 1;
$$;

REVOKE ALL ON FUNCTION public.get_app_control() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_app_control() TO anon, authenticated, service_role;

-- 3. Alteração do modo pelo Admin (via API server / service_role) ---------------
CREATE OR REPLACE FUNCTION public.admin_set_app_mode(
  p_mode TEXT,
  p_message TEXT DEFAULT NULL,
  p_actor UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mode TEXT := upper(btrim(COALESCE(p_mode, 'OPEN')));
  v_msg TEXT := NULLIF(btrim(COALESCE(p_message, '')), '');
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_mode NOT IN ('OPEN', 'PAUSED_NEW_ORDERS', 'STOPPED') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Modo inválido');
  END IF;

  IF v_mode = 'OPEN' THEN
    v_msg := NULL;
  END IF;

  INSERT INTO public.app_control (id, app_mode, stop_message, stop_updated_at, stop_updated_by, updated_at, updated_by)
  VALUES (1, v_mode, v_msg, v_now, p_actor, v_now, p_actor)
  ON CONFLICT (id) DO UPDATE
    SET app_mode = EXCLUDED.app_mode,
        stop_message = EXCLUDED.stop_message,
        stop_updated_at = EXCLUDED.stop_updated_at,
        stop_updated_by = EXCLUDED.stop_updated_by,
        updated_at = EXCLUDED.updated_at,
        updated_by = EXCLUDED.updated_by;

  RETURN jsonb_build_object(
    'success', true,
    'app_mode', v_mode,
    'stop_message', v_msg,
    'stop_updated_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_app_mode(TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_app_mode(TEXT, TEXT, UUID) TO service_role;

-- 4. Estatísticas agregadas de celulares logados e Push (somente Admin) ---------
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

NOTIFY pgrst, 'reload schema';
