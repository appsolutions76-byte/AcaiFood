-- ==============================================================================
-- AÇAÍFOOD — R87: Liberação de leitura (SELECT) de order_items e
-- order_status_history para o parceiro vendedor (loja/batedeira e fornecedor)
-- Timestamp: 20261222010000
--
-- Problema corrigido:
-- A policy "Order Items Select" (criada na migration 20260901000000) permitia
-- SELECT apenas para buyer_id, driver_id e admin, omitindo o vendedor dono da
-- storefront (orders.seller_storefront_id -> storefronts.partner_id = auth.uid()).
-- Como consequência, o painel da loja/fornecedor e a impressora térmica recebiam
-- order_items = [] do Supabase e exibiam o fallback genérico
-- "1x Pedido de <Nome da Loja>" em vez dos itens e quantidades reais (ex: 4x Açaí).
-- ==============================================================================

-- 1. Corrigir policy de SELECT em public.order_items (incluindo loja/fornecedor vendedor)
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Order Items Select" ON public.order_items;
CREATE POLICY "Order Items Select" ON public.order_items
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_items.order_id
      AND (
        o.buyer_id = (SELECT auth.uid())
        OR o.driver_id = (SELECT auth.uid())
        OR o.seller_storefront_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.storefronts sf
          WHERE sf.id = o.seller_storefront_id
            AND sf.partner_id = (SELECT auth.uid())
        )
      )
  )
  OR public.is_admin()
);

-- 2. Corrigir policy de SELECT em public.order_status_history (preservando actor_id e incluindo vendedor)
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "History Granular Select" ON public.order_status_history;
CREATE POLICY "History Granular Select" ON public.order_status_history
FOR SELECT
TO authenticated
USING (
  actor_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_status_history.order_id
      AND (
        o.buyer_id = (SELECT auth.uid())
        OR o.driver_id = (SELECT auth.uid())
        OR o.seller_storefront_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.storefronts sf
          WHERE sf.id = o.seller_storefront_id
            AND sf.partner_id = (SELECT auth.uid())
        )
      )
  )
  OR public.is_admin()
);

NOTIFY pgrst, 'reload schema';
