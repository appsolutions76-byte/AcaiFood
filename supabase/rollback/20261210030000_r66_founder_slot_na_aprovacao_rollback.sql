-- ==============================================================================
-- AÇAÍFOOD — Rollback da R66
-- Remove a reserva automática e a proteção. As colunas e as vagas já gravadas
-- FICAM (são o registro de quem recebeu a vaga gratuita).
-- ==============================================================================
DROP TRIGGER IF EXISTS trg_protect_founder_slot_fields ON public.users;
DROP FUNCTION IF EXISTS public.protect_founder_slot_fields();
DROP FUNCTION IF EXISTS public.claim_founder_slot(UUID);
DROP FUNCTION IF EXISTS public.founder_quota_for(TEXT, TEXT);
NOTIFY pgrst, 'reload schema';
