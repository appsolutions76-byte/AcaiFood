-- ==============================================================================
-- AÇAÍFOOD — Rollback da R64
-- Atenção: NÃO reabre os convites ao público nem a função de saldo do afiliado
-- (eram falhas de segurança). Desfaz só o que pode afetar o funcionamento do app.
-- ==============================================================================

-- 6. is_admin() volta a não exigir aal2
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
PARALLEL SAFE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid()
    AND (role = 'ADMIN' OR role = 'admin' OR role = 'PARTNER_ADMIN')
  );
$$;

-- 7. can_view_user volta à versão da R31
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
      EXISTS (SELECT 1 FROM public.users me WHERE me.id = auth.uid() AND upper(me.role) IN ('COURIER', 'MOTORISTA', 'MOTOBOY'))
      AND EXISTS (SELECT 1 FROM public.orders o WHERE o.buyer_id = target AND o.driver_id IS NULL
                  AND upper(o.status) IN ('READY', 'PREPARING'))
    );
$$;

-- 3/4. Índices
DROP INDEX IF EXISTS public.uq_affiliate_ledger_order_entry;
DROP INDEX IF EXISTS public.uq_withdrawal_one_open_per_partner;
-- (a coluna entry_type fica: o código da R64 grava nela)

-- 5. Contador de anúncios
DROP FUNCTION IF EXISTS public.increment_ad_counter(TEXT, TEXT);

NOTIFY pgrst, 'reload schema';
