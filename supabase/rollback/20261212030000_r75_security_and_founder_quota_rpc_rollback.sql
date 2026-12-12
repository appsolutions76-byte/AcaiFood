-- ==============================================================================
-- AÇAÍFOOD — Rollback R75 (20261212030000_r75_security_and_founder_quota_rpc.sql)
-- ==============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.get_founder_quota_summary(UUID, TEXT);

-- Restaurar push_kick sem dispatch_secret (mantém coluna para evitar perda de config)
CREATE OR REPLACE FUNCTION public.push_kick() RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE v_url TEXT;
BEGIN
  SELECT dispatch_url INTO v_url FROM public.push_config WHERE id = 1 AND enabled;
  IF COALESCE(v_url, '') = '' THEN RETURN; END IF;
  PERFORM net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 15000
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'push_kick: %', SQLERRM;
END;
$$;

-- Reverter policies de incident_logs (somente se a tabela existir)
DO $$
BEGIN
  IF to_regclass('public.incident_logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS "incident_logs_select_scoped" ON public.incident_logs;
    DROP POLICY IF EXISTS "incident_logs_insert_scoped" ON public.incident_logs;
    DROP POLICY IF EXISTS "incident_logs_update_admin_only" ON public.incident_logs;
    DROP POLICY IF EXISTS "incident_logs_delete_admin_only" ON public.incident_logs;

    CREATE POLICY "incident_logs_select_all" ON public.incident_logs
      FOR SELECT TO authenticated USING (true);
    CREATE POLICY "incident_logs_insert_admin" ON public.incident_logs
      FOR INSERT TO authenticated WITH CHECK (true);
    CREATE POLICY "incident_logs_update_admin" ON public.incident_logs
      FOR UPDATE TO authenticated USING (true);
    CREATE POLICY "incident_logs_delete_admin" ON public.incident_logs
      FOR DELETE TO authenticated USING (true);
  END IF;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
