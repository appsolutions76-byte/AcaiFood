-- ==============================================================================
-- ROLLBACK — R65: Numeração sequencial de pedidos por batedeira/loja
-- ==============================================================================

DROP TRIGGER IF EXISTS trg_orders_assign_order_number ON public.orders;
DROP FUNCTION IF EXISTS public.assign_order_number_per_store();
DROP INDEX IF EXISTS public.idx_orders_store_order_number;
DROP TABLE IF EXISTS public.storefront_order_counters;
ALTER TABLE public.orders DROP COLUMN IF EXISTS order_number;
