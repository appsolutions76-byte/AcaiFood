-- ==============================================================================
-- AÇAÍFOOD — Rollback da R66
-- Remove a reserva/gravação automática e a proteção. As colunas e as vagas já
-- gravadas/reservadas FICAM (são o registro de quem recebeu a vaga gratuita).
-- Atenção: sem a R66 a abertura de subconta volta a não ter limite de custo.
-- ==============================================================================
DROP TRIGGER IF EXISTS trg_protect_founder_slot_fields ON public.users;
DROP FUNCTION IF EXISTS public.protect_founder_slot_fields();
DROP FUNCTION IF EXISTS public.claim_founder_slot(UUID);
DROP FUNCTION IF EXISTS public.reserve_founder_slot(UUID);
DROP FUNCTION IF EXISTS public.release_founder_reservation(UUID);
DROP FUNCTION IF EXISTS public.founder_slots_in_use(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.founder_quota_for(TEXT, TEXT);
NOTIFY pgrst, 'reload schema';
