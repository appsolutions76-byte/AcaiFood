-- Reversão da R59 (validação de CPF/CNPJ no banco)
DROP TRIGGER IF EXISTS trg_validate_users_cpf_cnpj ON public.users;
DROP FUNCTION IF EXISTS public.validate_users_cpf_cnpj();
DROP FUNCTION IF EXISTS public.is_valid_cpf_cnpj(TEXT);
NOTIFY pgrst, 'reload schema';
