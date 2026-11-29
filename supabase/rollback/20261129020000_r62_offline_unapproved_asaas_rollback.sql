-- ==============================================================================
-- AÇAÍFOOD — Rollback R62: remove trigger de bloqueio de parceiros sem Asaas aprovado
-- Timestamp: 20261129020000
-- ==============================================================================

DROP TRIGGER IF EXISTS trg_check_partner_asaas_approval ON public.users;
DROP FUNCTION IF EXISTS public.check_partner_asaas_approval_for_online();
