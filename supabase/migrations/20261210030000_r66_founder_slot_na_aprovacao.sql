-- ==============================================================================
-- AÇAÍFOOD — R66: vaga gratuita (fundador) gravada no momento da aprovação Asaas
-- Timestamp: 20261210030000
-- Reversão: supabase/rollback/20261210030000_r66_founder_slot_na_aprovacao_rollback.sql
--
-- Regra nova (auditoria M3):
--  • A vaga gratuita passa a ser GRAVADA no parceiro quando a subconta Asaas é APROVADA,
--    por categoria (loja/batedeira ou motoboy) e por cidade, até a cota configurada.
--  • Só quem foi aprovado ocupa vaga (contas de teste, abandonadas ou pendentes não contam).
--  • Uma vez gravada, a vaga é para sempre: não muda se outras contas forem excluídas.
--  • Contas vinculadas (mesmo CPF/CNPJ, mesma categoria) usam a mesma vaga.
--  • Enquanto houver vaga sobrando, quem ainda está pendente continua sem pagar taxa.
-- Idempotente (pode rodar mais de uma vez).
-- ==============================================================================

-- 1. Colunas da vaga ---------------------------------------------------------------
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS founder_slot_granted_at TIMESTAMPTZ;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS founder_slot_category TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS founder_slot_city TEXT;

CREATE INDEX IF NOT EXISTS idx_users_founder_slot
  ON public.users (founder_slot_category, founder_slot_city)
  WHERE founder_slot_granted_at IS NOT NULL;

-- 2. Só o servidor (ou admin) altera essas colunas ---------------------------------
CREATE OR REPLACE FUNCTION public.protect_founder_slot_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.founder_slot_granted_at := NULL;
    NEW.founder_slot_category := NULL;
    NEW.founder_slot_city := NULL;
    RETURN NEW;
  END IF;
  BEGIN
    IF public.is_admin() THEN
      RETURN NEW;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  NEW.founder_slot_granted_at := OLD.founder_slot_granted_at;
  NEW.founder_slot_category := OLD.founder_slot_category;
  NEW.founder_slot_city := OLD.founder_slot_city;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_founder_slot_fields ON public.users;
CREATE TRIGGER trg_protect_founder_slot_fields
BEFORE INSERT OR UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.protect_founder_slot_fields();

-- 3. Funções auxiliares -------------------------------------------------------------
-- Mesma normalização do app (sem acento, minúsculo, sem espaços nas pontas)
CREATE OR REPLACE FUNCTION public.normalize_city_key(p_city TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(trim(translate(COALESCE(p_city, ''),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')));
$$;

CREATE OR REPLACE FUNCTION public.founder_category_for_role(p_role TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN lower(trim(COALESCE(p_role, ''))) IN ('loja', 'partner', 'batedeira', 'fornecedor', 'supplier') THEN 'store'
    WHEN lower(trim(COALESCE(p_role, ''))) IN ('motorista', 'courier', 'motoboy', 'caminhao', 'driver') THEN 'courier'
    ELSE NULL
  END;
$$;

-- Cota da categoria na cidade, lida da mesma configuração do painel (platform_config 'activation')
CREATE OR REPLACE FUNCTION public.founder_quota_for(p_category TEXT, p_city_key TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg JSONB;
  v_free INTEGER;
  v_store INTEGER;
  v_courier INTEGER;
  v_city JSONB;
  v_key TEXT;
  v_val JSONB;
BEGIN
  SELECT value INTO v_cfg FROM public.platform_config WHERE key = 'activation';
  v_cfg := COALESCE(v_cfg, '{}'::jsonb);

  v_free := COALESCE(NULLIF(v_cfg->>'freeQuota', '')::numeric, 60)::integer;
  v_store := COALESCE(NULLIF(v_cfg->>'storeFreeQuota', '')::numeric, round(v_free * 0.5))::integer;
  v_courier := COALESCE(NULLIF(v_cfg->>'courierFreeQuota', '')::numeric, GREATEST(0, v_free - v_store))::integer;

  IF jsonb_typeof(v_cfg->'cityConfigs') = 'object' AND COALESCE(p_city_key, '') <> '' THEN
    FOR v_key, v_val IN SELECT * FROM jsonb_each(v_cfg->'cityConfigs') LOOP
      IF public.normalize_city_key(v_key) = p_city_key THEN
        v_city := v_val;
      END IF;
    END LOOP;
    IF v_city IS NOT NULL THEN
      IF NULLIF(v_city->>'storeFreeQuota', '') IS NOT NULL THEN
        v_store := (v_city->>'storeFreeQuota')::numeric::integer;
      END IF;
      IF NULLIF(v_city->>'courierFreeQuota', '') IS NOT NULL THEN
        v_courier := (v_city->>'courierFreeQuota')::numeric::integer;
      END IF;
    END IF;
  END IF;

  RETURN CASE WHEN p_category = 'store' THEN v_store
              WHEN p_category = 'courier' THEN v_courier
              ELSE 0 END;
END;
$$;

-- 4. Reserva atômica da vaga (só para conta APROVADA) ------------------------------
CREATE OR REPLACE FUNCTION public.claim_founder_slot(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user RECORD;
  v_cat TEXT;
  v_city TEXT;
  v_doc TEXT;
  v_used INTEGER;
  v_quota INTEGER;
BEGIN
  SELECT id, role, cidade, cpf_cnpj, asaas_account_status, founder_slot_granted_at
    INTO v_user
  FROM public.users WHERE id = p_user_id;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;
  IF v_user.founder_slot_granted_at IS NOT NULL THEN
    RETURN TRUE;
  END IF;
  IF upper(COALESCE(v_user.asaas_account_status, '')) <> 'APPROVED' THEN
    RETURN FALSE;
  END IF;

  v_cat := public.founder_category_for_role(v_user.role);
  IF v_cat IS NULL THEN
    RETURN FALSE;
  END IF;
  v_city := public.normalize_city_key(v_user.cidade);
  v_doc := regexp_replace(COALESCE(v_user.cpf_cnpj, ''), '\D', '', 'g');

  -- Uma reserva por vez em cada categoria + cidade
  PERFORM pg_advisory_xact_lock(hashtext('founder:' || v_cat || ':' || v_city));

  -- Conta vinculada (mesmo CPF/CNPJ) que já tem a vaga: usa a mesma, sem gastar outra
  IF v_doc <> '' AND EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id <> p_user_id
      AND u.founder_slot_granted_at IS NOT NULL
      AND u.founder_slot_category = v_cat
      AND regexp_replace(COALESCE(u.cpf_cnpj, ''), '\D', '', 'g') = v_doc
  ) THEN
    UPDATE public.users
      SET founder_slot_granted_at = now(), founder_slot_category = v_cat, founder_slot_city = v_city
      WHERE id = p_user_id;
    RETURN TRUE;
  END IF;

  SELECT COUNT(DISTINCT COALESCE(NULLIF(regexp_replace(COALESCE(u.cpf_cnpj, ''), '\D', '', 'g'), ''), u.id::text))
    INTO v_used
  FROM public.users u
  WHERE u.founder_slot_granted_at IS NOT NULL
    AND u.founder_slot_category = v_cat
    AND u.founder_slot_city = v_city;

  v_quota := public.founder_quota_for(v_cat, v_city);

  IF v_used < v_quota THEN
    UPDATE public.users
      SET founder_slot_granted_at = now(), founder_slot_category = v_cat, founder_slot_city = v_city
      WHERE id = p_user_id;
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_founder_slot(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_founder_slot(UUID) TO service_role;
REVOKE EXECUTE ON FUNCTION public.founder_quota_for(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.founder_quota_for(TEXT, TEXT) TO service_role;

-- 5. Parceiros JÁ aprovados recebem a vaga agora, por ordem de cadastro ------------
DO $$
DECLARE
  r RECORD;
  v_granted INTEGER := 0;
BEGIN
  FOR r IN
    SELECT id FROM public.users
    WHERE upper(COALESCE(asaas_account_status, '')) = 'APPROVED'
      AND founder_slot_granted_at IS NULL
      AND public.founder_category_for_role(role) IS NOT NULL
    ORDER BY created_at ASC NULLS LAST, id ASC
  LOOP
    IF public.claim_founder_slot(r.id) THEN
      v_granted := v_granted + 1;
    END IF;
  END LOOP;
  RAISE NOTICE 'R66: % parceiro(s) aprovado(s) receberam a vaga gratuita.', v_granted;
END $$;

NOTIFY pgrst, 'reload schema';
