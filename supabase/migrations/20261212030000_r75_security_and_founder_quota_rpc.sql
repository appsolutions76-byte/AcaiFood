-- ==============================================================================
-- AÇAÍFOOD — R75: Blindagem P0 (reset_admin_system_data + incident_logs RLS),
--                 RPC agregada de cota de fundadores e suporte a segredo no push_kick
-- Timestamp: 20261212030000
-- Reversão:  supabase/rollback/20261212030000_r75_security_and_founder_quota_rpc_rollback.sql
--
-- Seguro para produção (zero downtime, não destrutivo, idempotente):
--  1. Revoga EXECUTE de reset_admin_system_data() para PUBLIC, anon e authenticated
--     (somente service_role, usado por /api/admin/clear-data com trava de env/senha).
--  2. Substitui as 4 policies USING (true) TO public em incident_logs por policies
--     restritas compatíveis com OrderChatModal, IncidentReportSection e AdminSupportSection.
--  3. Cria RPC agregada get_founder_quota_summary() para eliminar full-table scan
--     em public.users na rota pública /api/asaas/activation.
--  4. Adiciona coluna opcional push_config.dispatch_secret e envia header x-push-secret
--     no push_kick() somente quando preenchida (100% retrocompatível).
-- ==============================================================================

BEGIN;

-- 1. P0: Fechar reset_admin_system_data() apenas para service_role
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'reset_admin_system_data'
  ) THEN
    REVOKE ALL ON FUNCTION public.reset_admin_system_data() FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.reset_admin_system_data() TO service_role;
  END IF;
END $$;

-- 2. P0: Endurecer RLS em public.incident_logs (somente se a tabela existir no banco)
DO $$
BEGIN
  IF to_regclass('public.incident_logs') IS NOT NULL THEN
    ALTER TABLE public.incident_logs ENABLE ROW LEVEL SECURITY;

    REVOKE ALL ON public.incident_logs FROM anon;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.incident_logs TO authenticated;

    DROP POLICY IF EXISTS "incident_logs_select_all" ON public.incident_logs;
    DROP POLICY IF EXISTS "incident_logs_insert_admin" ON public.incident_logs;
    DROP POLICY IF EXISTS "incident_logs_update_admin" ON public.incident_logs;
    DROP POLICY IF EXISTS "incident_logs_delete_admin" ON public.incident_logs;
    DROP POLICY IF EXISTS "incident_logs_select_scoped" ON public.incident_logs;
    DROP POLICY IF EXISTS "incident_logs_insert_scoped" ON public.incident_logs;
    DROP POLICY IF EXISTS "incident_logs_update_admin_only" ON public.incident_logs;
    DROP POLICY IF EXISTS "incident_logs_delete_admin_only" ON public.incident_logs;

    CREATE POLICY "incident_logs_select_scoped" ON public.incident_logs
      FOR SELECT TO authenticated
      USING (
        public.is_admin()
        OR user_id = (SELECT auth.uid())
        OR (
          order_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.orders o
            LEFT JOIN public.storefronts sf ON sf.id = o.seller_storefront_id
            WHERE o.id = incident_logs.order_id
              AND (
                o.buyer_id = (SELECT auth.uid())
                OR o.driver_id = (SELECT auth.uid())
                OR sf.partner_id = (SELECT auth.uid())
              )
          )
        )
      );

    CREATE POLICY "incident_logs_insert_scoped" ON public.incident_logs
      FOR INSERT TO authenticated
      WITH CHECK (
        public.is_admin()
        OR (
          user_id = (SELECT auth.uid())
          AND (
            order_id IS NULL
            OR EXISTS (
              SELECT 1
              FROM public.orders o
              LEFT JOIN public.storefronts sf ON sf.id = o.seller_storefront_id
              WHERE o.id = incident_logs.order_id
                AND (
                  o.buyer_id = (SELECT auth.uid())
                  OR o.driver_id = (SELECT auth.uid())
                  OR sf.partner_id = (SELECT auth.uid())
                )
            )
          )
        )
      );

    CREATE POLICY "incident_logs_update_admin_only" ON public.incident_logs
      FOR UPDATE TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());

    CREATE POLICY "incident_logs_delete_admin_only" ON public.incident_logs
      FOR DELETE TO authenticated
      USING (public.is_admin());
  END IF;
END $$;

-- 3. P1: RPC agregada para cota de fundadores (elimina SELECT * em toda tabela users)
CREATE OR REPLACE FUNCTION public.get_founder_quota_summary(
  p_user_id UUID DEFAULT NULL,
  p_target_city TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user JSONB := NULL;
  v_user_city TEXT := NULL;
  v_norm_city TEXT := '';
  v_totals JSONB;
  v_stores JSONB;
  v_couriers JSONB;
  v_cities JSONB;
BEGIN
  IF p_user_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', u.id,
      'role', u.role,
      'cidade', u.cidade,
      'asaas_account_status', u.asaas_account_status,
      'founder_slot_granted_at', u.founder_slot_granted_at,
      'founder_slot_reserved_at', u.founder_slot_reserved_at
    ), u.cidade
    INTO v_user, v_user_city
    FROM public.users u
    WHERE u.id = p_user_id;
  END IF;

  v_norm_city := public.normalize_city_key(COALESCE(NULLIF(trim(COALESCE(p_target_city, '')), ''), v_user_city, ''));

  WITH base_partners AS (
    SELECT
      u.id,
      u.role,
      public.founder_category_for_role(u.role) AS category,
      COALESCE(NULLIF(trim(COALESCE(u.cidade, '')), ''), 'Sem cidade definida') AS display_city,
      COALESCE(NULLIF(public.normalize_city_key(u.cidade), ''), 'sem-cidade') AS norm_city,
      public.normalize_city_key(COALESCE(NULLIF(trim(COALESCE(u.founder_slot_city, '')), ''), u.cidade)) AS slot_city,
      (u.founder_slot_granted_at IS NOT NULL OR u.founder_slot_reserved_at IS NOT NULL) AS is_granted,
      (u.status = 'active' OR NULLIF(trim(COALESCE(u.asaas_wallet_id, '')), '') IS NOT NULL) AS is_paid,
      COALESCE(NULLIF(regexp_replace(COALESCE(u.cpf_cnpj, ''), '\D', '', 'g'), ''), u.id::text) AS holder_key
    FROM public.users u
    WHERE lower(trim(COALESCE(u.role, ''))) NOT IN ('cliente', 'client', 'customer', 'admin', 'administrador')
  )
  SELECT
    jsonb_build_object(
      'subsidizedCount', COUNT(DISTINCT holder_key) FILTER (WHERE is_granted),
      'paidCount', COUNT(*) FILTER (WHERE is_paid),
      'pendingCount', COUNT(*) FILTER (WHERE NOT is_paid)
    ),
    jsonb_build_object(
      'subsidizedCount', COUNT(DISTINCT holder_key) FILTER (
        WHERE category = 'store' AND is_granted AND (v_norm_city = '' OR slot_city = v_norm_city)
      ),
      'paidCount', COUNT(*) FILTER (
        WHERE category = 'store' AND is_paid AND (v_norm_city = '' OR norm_city = v_norm_city)
      ),
      'pendingCount', COUNT(*) FILTER (
        WHERE category = 'store' AND NOT is_paid AND (v_norm_city = '' OR norm_city = v_norm_city)
      )
    ),
    jsonb_build_object(
      'subsidizedCount', COUNT(DISTINCT holder_key) FILTER (
        WHERE category = 'courier' AND is_granted AND (v_norm_city = '' OR slot_city = v_norm_city)
      ),
      'paidCount', COUNT(*) FILTER (
        WHERE category = 'courier' AND is_paid AND (v_norm_city = '' OR norm_city = v_norm_city)
      ),
      'pendingCount', COUNT(*) FILTER (
        WHERE category = 'courier' AND NOT is_paid AND (v_norm_city = '' OR norm_city = v_norm_city)
      )
    )
  INTO v_totals, v_stores, v_couriers
  FROM base_partners;

  WITH base_partners AS (
    SELECT
      u.id,
      public.founder_category_for_role(u.role) AS category,
      COALESCE(NULLIF(trim(COALESCE(u.cidade, '')), ''), 'Sem cidade definida') AS display_city,
      COALESCE(NULLIF(public.normalize_city_key(u.cidade), ''), 'sem-cidade') AS norm_city,
      (u.founder_slot_granted_at IS NOT NULL OR u.founder_slot_reserved_at IS NOT NULL) AS is_granted,
      (u.status = 'active' OR NULLIF(trim(COALESCE(u.asaas_wallet_id, '')), '') IS NOT NULL) AS is_paid,
      COALESCE(NULLIF(regexp_replace(COALESCE(u.cpf_cnpj, ''), '\D', '', 'g'), ''), u.id::text) AS holder_key
    FROM public.users u
    WHERE lower(trim(COALESCE(u.role, ''))) NOT IN ('cliente', 'client', 'customer', 'admin', 'administrador')
  ),
  grouped AS (
    SELECT
      norm_city,
      MIN(display_city) AS original_city,
      COUNT(DISTINCT holder_key) FILTER (WHERE category = 'store' AND is_granted) AS stores_subsidized,
      COUNT(*) FILTER (WHERE category = 'store' AND is_paid) AS stores_paid,
      COUNT(DISTINCT holder_key) FILTER (WHERE category = 'courier' AND is_granted) AS couriers_subsidized,
      COUNT(*) FILTER (WHERE category = 'courier' AND is_paid) AS couriers_paid
    FROM base_partners
    GROUP BY norm_city
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'normCity', norm_city,
        'originalCity', original_city,
        'storesSubsidized', stores_subsidized,
        'storesPaid', stores_paid,
        'couriersSubsidized', couriers_subsidized,
        'couriersPaid', couriers_paid
      )
      ORDER BY norm_city
    ),
    '[]'::jsonb
  )
  INTO v_cities
  FROM grouped;

  RETURN jsonb_build_object(
    'user', v_user,
    'totals', COALESCE(v_totals, '{"subsidizedCount":0,"paidCount":0,"pendingCount":0}'::jsonb),
    'stores', COALESCE(v_stores, '{"subsidizedCount":0,"paidCount":0,"pendingCount":0}'::jsonb),
    'couriers', COALESCE(v_couriers, '{"subsidizedCount":0,"paidCount":0,"pendingCount":0}'::jsonb),
    'cities', COALESCE(v_cities, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_founder_quota_summary(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_founder_quota_summary(UUID, TEXT) TO service_role;

-- 4. P1: Suporte opcional a segredo compartilhado no push_kick() (zero downtime)
ALTER TABLE public.push_config ADD COLUMN IF NOT EXISTS dispatch_secret TEXT;

CREATE OR REPLACE FUNCTION public.push_kick() RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_url TEXT;
  v_secret TEXT;
  v_headers JSONB;
BEGIN
  SELECT dispatch_url, dispatch_secret
  INTO v_url, v_secret
  FROM public.push_config
  WHERE id = 1 AND enabled;

  IF COALESCE(v_url, '') = '' THEN RETURN; END IF;

  v_headers := jsonb_build_object('Content-Type', 'application/json');
  IF COALESCE(trim(v_secret), '') <> '' THEN
    v_headers := v_headers || jsonb_build_object('x-push-secret', trim(v_secret));
  END IF;

  PERFORM net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := v_headers,
    timeout_milliseconds := 15000
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'push_kick: %', SQLERRM;
END;
$$;

REVOKE ALL ON FUNCTION public.push_kick() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.push_kick() TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
