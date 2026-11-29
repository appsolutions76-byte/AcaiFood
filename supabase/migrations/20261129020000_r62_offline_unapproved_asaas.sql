-- ==============================================================================
-- AÇAÍFOOD — R62: Parceiros com conta Asaas não aprovada permanecem Offline
-- Timestamp: 20261129020000
--
-- Regra de Negócio:
-- Usuários parceiros recebedores (loja, batedeira, motorista, motoboy, caminhao, fornecedor, PARTNER)
-- NÃO podem ficar Online (is_online = true ou status = 'active') enquanto a subconta Asaas
-- não estiver com aprovação geral confirmada (asaas_account_status = 'APPROVED').
--
-- 1. Sanitização inicial: desliga parceiros que estejam online sem conta Asaas aprovada.
-- 2. Trigger de proteção em public.users para impedir ligações diretas via cliente sem aprovação.
-- Reversão: supabase/rollback/20261129020000_r62_offline_unapproved_asaas_rollback.sql
-- ==============================================================================

-- 1. Sanitização de registros existentes
UPDATE public.users
SET is_online = false,
    status = CASE WHEN status = 'active' THEN 'paused' ELSE status END
WHERE role IN ('loja', 'motorista', 'fornecedor', 'PARTNER')
  AND COALESCE(UPPER(asaas_account_status), '') != 'APPROVED'
  AND (is_online = true OR status = 'active');

UPDATE public.storefronts s
SET is_active = false
FROM public.users u
WHERE s.partner_id = u.id
  AND u.role IN ('loja', 'motorista', 'fornecedor', 'PARTNER')
  AND COALESCE(UPPER(u.asaas_account_status), '') != 'APPROVED'
  AND s.is_active = true;

-- 2. Função de validação para trigger
CREATE OR REPLACE FUNCTION public.check_partner_asaas_approval_for_online()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT := LOWER(COALESCE(NEW.role, ''));
  v_asaas_status TEXT := UPPER(COALESCE(NEW.asaas_account_status, ''));
  v_is_partner BOOLEAN;
BEGIN
  -- Identifica se o usuário é parceiro recebedor
  v_is_partner := v_role IN ('loja', 'motorista', 'fornecedor', 'partner');

  -- Se for parceiro e estiver tentando ficar ativo/online sem conta Asaas aprovada
  IF v_is_partner AND (NEW.is_online = true OR NEW.status = 'active') THEN
    IF v_asaas_status != 'APPROVED' THEN
      -- Força o usuário a permanecer offline e pausado
      NEW.is_online := false;
      IF NEW.status = 'active' THEN
        NEW.status := 'paused';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 3. Trigger na tabela users
DROP TRIGGER IF EXISTS trg_check_partner_asaas_approval ON public.users;
CREATE TRIGGER trg_check_partner_asaas_approval
BEFORE INSERT OR UPDATE OF is_online, status, asaas_account_status, role
ON public.users
FOR EACH ROW
EXECUTE FUNCTION public.check_partner_asaas_approval_for_online();
