-- ==============================================================================
-- AÇAÍFOOD — R59: validação de CPF/CNPJ no banco (defesa extra)
-- Timestamp: 20261129010000
--
-- O app já confere os dígitos (lib/document.ts) e o servidor também
-- (/api/asaas/subaccount). Esta trava garante que um cadastro feito direto pela API
-- pública do Supabase (chave anon/authenticated) não grave um CPF/CNPJ inválido.
--
--  * Só vale para chamadas do navegador (anon/authenticated). service_role e admin
--    passam direto, para não travar rotinas internas (exclusão de conta etc.).
--  * Só confere quando o valor é gravado ou alterado — linhas antigas não são tocadas.
--  * Normaliza para só dígitos; texto vazio vira NULL.
-- Reversão: supabase/rollback/20261129010000_r59_cpf_cnpj_validation_rollback.sql
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.is_valid_cpf_cnpj(p_doc TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  d TEXT := regexp_replace(COALESCE(p_doc, ''), '\D', '', 'g');
  s INT;
  r INT;
  i INT;
  w1 INT[] := ARRAY[5,4,3,2,9,8,7,6,5,4,3,2];
  w2 INT[] := ARRAY[6,5,4,3,2,9,8,7,6,5,4,3,2];
BEGIN
  IF length(d) = 11 THEN
    IF d ~ '^(\d)\1{10}$' THEN RETURN FALSE; END IF;
    s := 0;
    FOR i IN 1..9 LOOP s := s + substr(d, i, 1)::INT * (11 - i); END LOOP;
    r := (s * 10) % 11; IF r = 10 THEN r := 0; END IF;
    IF r <> substr(d, 10, 1)::INT THEN RETURN FALSE; END IF;
    s := 0;
    FOR i IN 1..10 LOOP s := s + substr(d, i, 1)::INT * (12 - i); END LOOP;
    r := (s * 10) % 11; IF r = 10 THEN r := 0; END IF;
    RETURN r = substr(d, 11, 1)::INT;
  ELSIF length(d) = 14 THEN
    IF d ~ '^(\d)\1{13}$' THEN RETURN FALSE; END IF;
    s := 0;
    FOR i IN 1..12 LOOP s := s + substr(d, i, 1)::INT * w1[i]; END LOOP;
    r := s % 11; r := CASE WHEN r < 2 THEN 0 ELSE 11 - r END;
    IF r <> substr(d, 13, 1)::INT THEN RETURN FALSE; END IF;
    s := 0;
    FOR i IN 1..13 LOOP s := s + substr(d, i, 1)::INT * w2[i]; END LOOP;
    r := s % 11; r := CASE WHEN r < 2 THEN 0 ELSE 11 - r END;
    RETURN r = substr(d, 14, 1)::INT;
  END IF;
  RETURN FALSE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_valid_cpf_cnpj(TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validate_users_cpf_cnpj()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), 'anon') = 'service_role' OR COALESCE(public.is_admin(), false) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.cpf_cnpj IS NOT DISTINCT FROM OLD.cpf_cnpj THEN
    RETURN NEW;
  END IF;

  IF NEW.cpf_cnpj IS NOT NULL THEN
    NEW.cpf_cnpj := NULLIF(regexp_replace(NEW.cpf_cnpj, '\D', '', 'g'), '');
  END IF;

  IF NEW.cpf_cnpj IS NOT NULL AND NOT public.is_valid_cpf_cnpj(NEW.cpf_cnpj) THEN
    RAISE EXCEPTION 'CPF/CNPJ inválido' USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_users_cpf_cnpj ON public.users;
CREATE TRIGGER trg_validate_users_cpf_cnpj
BEFORE INSERT OR UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.validate_users_cpf_cnpj();

NOTIFY pgrst, 'reload schema';
