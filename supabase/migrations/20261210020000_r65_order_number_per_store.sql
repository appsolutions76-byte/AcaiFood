-- ==============================================================================
-- AÇAÍFOOD — R65: Numeração sequencial de pedidos de 4 dígitos por batedeira/loja
-- Timestamp: 20261210020000
-- Reversão: supabase/rollback/20261210020000_r65_order_number_per_store_rollback.sql
--
-- Padrão adotado pelos grandes apps de delivery (iFood / Rappi / AiQFome):
--   • Cada batedeira/loja (seller_storefront_id) possui seu próprio contador
--     sequencial atômico (1, 2, 3, ..., 9999, 10000...).
--   • Na interface, o número é exibido com 4 dígitos de 0001 até 9999
--     (ciclo garantido de 9.999 pedidos seguidos sem repetir na mesma loja).
--   • Tabela auxiliar storefront_order_counters garante atomicidade via
--     INSERT ... ON CONFLICT DO UPDATE (row-level lock só naquela loja, sem
--     race condition em pedidos simultâneos).
--   • Tudo é 100% idempotente (pode rodar mais de uma vez com segurança).
-- ==============================================================================

-- 1. Coluna order_number na tabela orders -------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS order_number INTEGER;

-- 2. Tabela de contadores atômicos por batedeira/loja -------------------------
CREATE TABLE IF NOT EXISTS public.storefront_order_counters (
  storefront_id UUID PRIMARY KEY,
  last_order_number INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.storefront_order_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_order_counters FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.storefront_order_counters TO service_role;

-- 3. Backfill idempotente para pedidos já existentes --------------------------
DO $$
DECLARE
  v_fallback_store UUID := '00000000-0000-0000-0000-000000000000'::uuid;
BEGIN
  WITH existing_max AS (
    SELECT
      COALESCE(seller_storefront_id, v_fallback_store) AS store_key,
      COALESCE(MAX(order_number), 0) AS max_num
    FROM public.orders
    GROUP BY COALESCE(seller_storefront_id, v_fallback_store)
  ),
  numbered AS (
    SELECT
      o.id,
      COALESCE(em.max_num, 0) + ROW_NUMBER() OVER (
        PARTITION BY COALESCE(o.seller_storefront_id, v_fallback_store)
        ORDER BY o.created_at ASC NULLS LAST, o.id ASC
      ) AS seq_num
    FROM public.orders o
    LEFT JOIN existing_max em
      ON em.store_key = COALESCE(o.seller_storefront_id, v_fallback_store)
    WHERE o.order_number IS NULL
  )
  UPDATE public.orders o
  SET order_number = n.seq_num
  FROM numbered n
  WHERE o.id = n.id;

  -- Sincronizar contadores com o maior número de cada batedeira
  INSERT INTO public.storefront_order_counters (storefront_id, last_order_number, updated_at)
  SELECT
    COALESCE(seller_storefront_id, v_fallback_store) AS storefront_id,
    COALESCE(MAX(order_number), 0) AS last_order_number,
    NOW()
  FROM public.orders
  GROUP BY COALESCE(seller_storefront_id, v_fallback_store)
  ON CONFLICT (storefront_id) DO UPDATE
    SET last_order_number = GREATEST(
          public.storefront_order_counters.last_order_number,
          EXCLUDED.last_order_number
        ),
        updated_at = NOW();
END $$;

-- 4. Função + Trigger BEFORE INSERT para atribuir order_number atomicamente ---
CREATE OR REPLACE FUNCTION public.assign_order_number_per_store()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_store_key UUID;
  v_next INTEGER;
BEGIN
  IF NEW.order_number IS NULL THEN
    v_store_key := COALESCE(NEW.seller_storefront_id, '00000000-0000-0000-0000-000000000000'::uuid);

    INSERT INTO public.storefront_order_counters (storefront_id, last_order_number, updated_at)
    VALUES (v_store_key, 1, NOW())
    ON CONFLICT (storefront_id) DO UPDATE
      SET last_order_number = public.storefront_order_counters.last_order_number + 1,
          updated_at = NOW()
    RETURNING last_order_number INTO v_next;

    NEW.order_number := v_next;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_order_number_per_store() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_orders_assign_order_number ON public.orders;
CREATE TRIGGER trg_orders_assign_order_number
  BEFORE INSERT ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_order_number_per_store();

-- 5. Índice para consulta/busca rápida por loja e número do pedido ------------
CREATE INDEX IF NOT EXISTS idx_orders_store_order_number
  ON public.orders (seller_storefront_id, order_number);
