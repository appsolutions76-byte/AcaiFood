-- Reversão de 20261222010000_r87_order_items_seller_rls.sql
DROP POLICY IF EXISTS "Order Items Select" ON public.order_items;
CREATE POLICY "Order Items Select" ON public.order_items
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_items.order_id
      AND (o.buyer_id = (SELECT auth.uid()) OR o.driver_id = (SELECT auth.uid()))
  )
  OR public.is_admin()
);

DROP POLICY IF EXISTS "History Granular Select" ON public.order_status_history;
CREATE POLICY "History Granular Select" ON public.order_status_history
FOR SELECT
TO authenticated
USING (
  actor_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_status_history.order_id
      AND (o.buyer_id = (SELECT auth.uid()) OR o.driver_id = (SELECT auth.uid()))
  )
  OR public.is_admin()
);

NOTIFY pgrst, 'reload schema';
