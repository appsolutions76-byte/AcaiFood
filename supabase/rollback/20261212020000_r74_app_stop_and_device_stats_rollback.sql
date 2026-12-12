-- Rollback da migration 20261212020000_r74_app_stop_and_device_stats.sql
DROP FUNCTION IF EXISTS public.get_admin_device_stats();
DROP FUNCTION IF EXISTS public.admin_set_app_mode(TEXT, TEXT, UUID);
DROP FUNCTION IF EXISTS public.get_app_control();

CREATE FUNCTION public.get_app_control()
RETURNS TABLE(force_logout_at TIMESTAMPTZ, server_now TIMESTAMPTZ)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.force_logout_at, NOW() FROM public.app_control c WHERE c.id = 1;
$$;

REVOKE ALL ON FUNCTION public.get_app_control() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_app_control() TO anon, authenticated, service_role;

ALTER TABLE public.app_control
  DROP CONSTRAINT IF EXISTS app_control_app_mode_check,
  DROP COLUMN IF EXISTS app_mode,
  DROP COLUMN IF EXISTS stop_message,
  DROP COLUMN IF EXISTS stop_updated_at,
  DROP COLUMN IF EXISTS stop_updated_by;

NOTIFY pgrst, 'reload schema';
