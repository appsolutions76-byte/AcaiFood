-- ==============================================================================
-- AÇAÍFOOD — R64: correções da auditoria de 10/12/2026
-- Timestamp: 20261210010000
-- Reversão: supabase/rollback/20261210010000_r64_auditoria_afiliados_mfa_anuncios_rollback.sql
--
--  1. (C1) Convites de afiliado não ficam mais visíveis sem login.
--  2. (C4) increment_affiliate_earned só pode ser chamada pelo servidor
--          (antes qualquer pessoa podia somar saldo a um afiliado pela API pública).
--  3. (A2) Comissão de afiliado idempotente: coluna entry_type + índice único.
--  4. (A3) Um saque em andamento por pessoa (índice único parcial).
--  5. (M2) Contador de anúncios atômico (increment_ad_counter).
--  6. (A1) is_admin() passa a exigir sessão com segundo fator (aal2).
--  7. (M1) Radar: só motoboy com subconta APROVADA vê dados do cliente antes do aceite.
-- Tudo é idempotente (pode rodar mais de uma vez).
-- ==============================================================================

-- 1. Convites de afiliado ------------------------------------------------------------
DROP POLICY IF EXISTS "public_invite_token" ON public.partner_affiliates;
REVOKE ALL ON public.partner_affiliates FROM anon;
REVOKE ALL ON public.affiliate_referrals FROM anon;
REVOKE ALL ON public.affiliate_commission_ledger FROM anon;
-- O app só grava nessas tabelas pelo servidor (service_role); leitura continua pelas policies
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.partner_affiliates FROM authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.affiliate_referrals FROM authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.affiliate_commission_ledger FROM authenticated;

-- 2. Funções de saldo do afiliado só no servidor ---------------------------------------
CREATE OR REPLACE FUNCTION public.increment_affiliate_earned(p_affiliate_id UUID, p_amount NUMERIC)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.partner_affiliates
  SET total_earned = total_earned + p_amount
  WHERE id = p_affiliate_id;
$$;
REVOKE EXECUTE ON FUNCTION public.increment_affiliate_earned(UUID, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_affiliate_earned(UUID, NUMERIC) TO service_role;

CREATE OR REPLACE FUNCTION public.increment_affiliate_withdrawn(p_affiliate_id UUID, p_amount NUMERIC)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.partner_affiliates
  SET total_withdrawn = total_withdrawn + p_amount
  WHERE id = p_affiliate_id;
$$;
REVOKE EXECUTE ON FUNCTION public.increment_affiliate_withdrawn(UUID, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_affiliate_withdrawn(UUID, NUMERIC) TO service_role;

-- 3. Comissão idempotente --------------------------------------------------------------
ALTER TABLE public.affiliate_commission_ledger
  ADD COLUMN IF NOT EXISTS entry_type TEXT NOT NULL DEFAULT 'commission';

-- Lançamentos antigos de bônus (gravados com percentual 0 e base 0)
UPDATE public.affiliate_commission_ledger
SET entry_type = 'bonus'
WHERE entry_type = 'commission'
  AND COALESCE(affiliate_pct, 0) = 0
  AND COALESCE(platform_commission, 0) = 0;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.affiliate_commission_ledger
    WHERE order_id IS NOT NULL
    GROUP BY affiliate_id, order_id, referred_user_id, entry_type
    HAVING COUNT(*) > 1
  ) THEN
    RAISE NOTICE 'R64: há comissões duplicadas antigas; índice único NÃO criado. Revise affiliate_commission_ledger.';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS uq_affiliate_ledger_order_entry
      ON public.affiliate_commission_ledger (affiliate_id, order_id, referred_user_id, entry_type)
      WHERE order_id IS NOT NULL;
  END IF;
END $$;

-- 4. Um saque em andamento por pessoa ---------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.withdrawal_requests
    WHERE status IN ('PENDENTE', 'APROVADO', 'PROCESSING')
    GROUP BY partner_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE NOTICE 'R64: há saques simultâneos em andamento; índice único NÃO criado. Conclua-os e rode de novo.';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS uq_withdrawal_one_open_per_partner
      ON public.withdrawal_requests (partner_id)
      WHERE status IN ('PENDENTE', 'APROVADO', 'PROCESSING');
  END IF;
END $$;

-- 5. Contador de anúncios atômico -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.increment_ad_counter(p_ad_id TEXT, p_action TEXT)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_field TEXT;
BEGIN
  IF p_action = 'view' THEN
    v_field := 'viewsCount';
  ELSIF p_action = 'click' THEN
    v_field := 'clicksCount';
  ELSE
    RETURN;
  END IF;

  UPDATE public.platform_config pc
  SET value = (
        SELECT jsonb_agg(
                 CASE WHEN t.elem->>'id' = p_ad_id
                      THEN jsonb_set(t.elem, ARRAY[v_field],
                             to_jsonb(COALESCE(NULLIF(t.elem->>v_field, '')::numeric, 0) + 1))
                      ELSE t.elem END
                 ORDER BY t.ord)
        FROM jsonb_array_elements(pc.value) WITH ORDINALITY AS t(elem, ord)
      ),
      updated_at = now()
  WHERE pc.key = 'ads'
    AND jsonb_typeof(pc.value) = 'array'
    AND pc.value @> jsonb_build_array(jsonb_build_object('id', p_ad_id));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.increment_ad_counter(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_ad_counter(TEXT, TEXT) TO service_role;

-- 6. Admin só com segundo fator (aal2) no banco -----------------------------------------
-- As rotas /api já exigiam aal2; agora as escritas diretas do painel também exigem.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
PARALLEL SAFE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(auth.jwt() ->> 'aal', '') = 'aal2'
     AND EXISTS (
       SELECT 1 FROM public.users
       WHERE id = auth.uid()
         AND (role = 'ADMIN' OR role = 'admin' OR role = 'PARTNER_ADMIN')
     );
$$;

-- 7. Radar: dados do cliente só para motoboy aprovado -----------------------------------
CREATE OR REPLACE FUNCTION public.can_view_user(target uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    target = auth.uid()
    OR public.is_admin()
    OR EXISTS (SELECT 1 FROM public.users t WHERE t.id = target
               AND upper(t.role) IN ('PARTNER', 'SUPPLIER', 'LOJA', 'FORNECEDOR'))
    OR (
      EXISTS (SELECT 1 FROM public.users t WHERE t.id = target AND upper(t.role) IN ('COURIER', 'MOTORISTA', 'MOTOBOY'))
      AND EXISTS (SELECT 1 FROM public.users me WHERE me.id = auth.uid() AND upper(me.role) IN ('PARTNER', 'SUPPLIER', 'LOJA', 'FORNECEDOR'))
    )
    OR EXISTS (
      SELECT 1
      FROM public.orders o
      LEFT JOIN public.storefronts sf ON sf.id = o.seller_storefront_id
      WHERE (o.buyer_id = target OR o.driver_id = target OR sf.partner_id = target)
        AND (o.buyer_id = auth.uid() OR o.driver_id = auth.uid() OR sf.partner_id = auth.uid())
    )
    OR (
      EXISTS (SELECT 1 FROM public.users me WHERE me.id = auth.uid()
              AND upper(me.role) IN ('COURIER', 'MOTORISTA', 'MOTOBOY')
              AND me.asaas_account_status = 'APPROVED')
      AND EXISTS (SELECT 1 FROM public.orders o WHERE o.buyer_id = target AND o.driver_id IS NULL
                  AND upper(o.status) IN ('READY', 'PREPARING'))
    );
$$;
REVOKE ALL ON FUNCTION public.can_view_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_user(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
