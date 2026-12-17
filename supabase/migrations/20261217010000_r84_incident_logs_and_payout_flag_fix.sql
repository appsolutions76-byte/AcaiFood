-- ==============================================================================
-- AÇAÍFOOD — R84: Tabela incident_logs & Correção de flags payout_*_done
-- Timestamp: 20261217010000
--
-- Corrige:
-- 1. Cria a tabela public.incident_logs (referenciada em /api/asaas/status e
--    /api/admin/orders/audit, anteriormente retornando PGRST205).
-- 2. Corrige create_order_settlements_on_receive() para NÃO marcar
--    orders.payout_driver_done = true (nem payout_seller_done = true em ROOT)
--    no momento do INSERT de um settlement ainda PENDING/WAITING_ACCOUNT/REVIEW.
--    (Mantém payout_seller_done = true imediato apenas no ramo SELLER_SPLIT,
--    onde o seller já recebeu no próprio split da cobrança e o settlement nasce DONE.)
-- 3. Cria trigger trg_sync_order_payout_flags_from_settlement em public.settlements
--    para sincronizar automaticamente orders.payout_driver_done / payout_seller_done
--    com o estado real do settlement (true apenas quando status = 'DONE').
-- 4. Backfill idempotente: corrige pedidos cujo flag payout_*_done esteja true
--    apesar de possuírem linha em settlements ainda em aberto.
-- ==============================================================================

-- 1. Tabela public.incident_logs
CREATE TABLE IF NOT EXISTS public.incident_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  action_type TEXT,
  category TEXT NOT NULL DEFAULT 'FINANCEIRO',
  title TEXT,
  description TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'HIGH',
  status TEXT NOT NULL DEFAULT 'OPEN',
  resolution_notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_incident_logs_order_created
  ON public.incident_logs (order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_incident_logs_status_created
  ON public.incident_logs (status, created_at DESC);

ALTER TABLE public.incident_logs ENABLE ROW LEVEL SECURITY;

-- Acesso direto bloqueado para anon/authenticated (leitura/escrita apenas via backend service_role)
REVOKE ALL ON public.incident_logs FROM PUBLIC;
REVOKE ALL ON public.incident_logs FROM anon, authenticated;
GRANT ALL ON public.incident_logs TO service_role;

-- 2. Corrigir create_order_settlements_on_receive(): só marca payout_*_done = true quando DONE
CREATE OR REPLACE FUNCTION public.create_order_settlements_on_receive()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_enabled BOOLEAN := FALSE;
  v_seller UUID;
  v_wallet TEXT;
  v_status TEXT;
  v_is_seller_split BOOLEAN := FALSE;
BEGIN
  IF NOT (NEW.status = 'RECEIVED' AND OLD.status IS DISTINCT FROM 'RECEIVED') THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(settlements_enabled, false)
    INTO v_enabled
    FROM public.platform_settings
   WHERE key IS NULL
   ORDER BY created_at ASC NULLS LAST
   LIMIT 1;

  IF NOT COALESCE(v_enabled, false) THEN
    RETURN NEW;
  END IF;

  v_is_seller_split := UPPER(COALESCE(NEW.pricing_snapshot->>'paymentModel', 'ROOT')) = 'SELLER_SPLIT';

  IF NEW.seller_storefront_id IS NOT NULL THEN
    SELECT partner_id INTO v_seller FROM public.storefronts WHERE id = NEW.seller_storefront_id;
  END IF;

  -- Vendedor: nunca para o próprio comprador (coleta); nunca valor bruto
  IF v_seller IS NOT NULL AND v_seller IS DISTINCT FROM NEW.buyer_id
     AND COALESCE(NEW.payout_seller_done, false) = false THEN
    IF v_is_seller_split THEN
      -- Modelo SELLER_SPLIT: a loja já recebeu venda + frete na própria subconta no pagamento
      INSERT INTO public.settlements (
        order_id, partner_id, role, amount, wallet_id, status, attempt_ref, last_error, transferred_at
      )
      VALUES (
        NEW.id, v_seller, 'seller', 0, NULL, 'DONE', gen_random_uuid()::text,
        'Não aplicável: no modelo novo a loja recebe venda + frete no próprio pagamento',
        NOW()
      )
      ON CONFLICT (order_id, role) DO NOTHING;

      UPDATE public.orders SET payout_seller_done = true WHERE id = NEW.id;
    ELSE
      SELECT asaas_wallet_id, asaas_account_status INTO v_wallet, v_status FROM public.users WHERE id = v_seller;

      INSERT INTO public.settlements (order_id, partner_id, role, amount, wallet_id, status, attempt_ref, last_error)
      VALUES (
        NEW.id, v_seller, 'seller',
        COALESCE(NEW.seller_payout_amount, 0),
        v_wallet,
        CASE
          WHEN NEW.seller_payout_amount IS NULL THEN 'REVIEW'
          WHEN v_wallet IS NOT NULL AND v_status = 'APPROVED' THEN 'PENDING'
          ELSE 'WAITING_ACCOUNT'
        END,
        gen_random_uuid()::text,
        CASE WHEN NEW.seller_payout_amount IS NULL THEN 'Pedido sem snapshot de valores: revisar no admin' ELSE NULL END
      )
      ON CONFLICT (order_id, role) DO NOTHING;
      -- R84: payout_seller_done permanece false até o settlement virar DONE
    END IF;
  END IF;

  -- Motorista (nunca criado se self_delivery = true)
  IF NEW.driver_id IS NOT NULL
     AND COALESCE(NEW.self_delivery, false) = false
     AND COALESCE(NEW.payout_driver_done, false) = false THEN
    SELECT asaas_wallet_id, asaas_account_status INTO v_wallet, v_status FROM public.users WHERE id = NEW.driver_id;

    INSERT INTO public.settlements (order_id, partner_id, role, amount, wallet_id, status, attempt_ref, last_error)
    VALUES (
      NEW.id, NEW.driver_id, 'driver',
      COALESCE(NEW.driver_payout_amount, 0),
      v_wallet,
      CASE
        WHEN NEW.driver_payout_amount IS NULL THEN 'REVIEW'
        WHEN v_wallet IS NOT NULL AND v_status = 'APPROVED' THEN 'PENDING'
        ELSE 'WAITING_ACCOUNT'
      END,
      gen_random_uuid()::text,
      CASE WHEN NEW.driver_payout_amount IS NULL THEN 'Pedido sem snapshot de valores: revisar no admin' ELSE NULL END
    )
    ON CONFLICT (order_id, role) DO NOTHING;
    -- R84: payout_driver_done permanece false até o settlement virar DONE
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_create_order_settlements_on_receive ON public.orders;
CREATE TRIGGER trg_create_order_settlements_on_receive
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.create_order_settlements_on_receive();

-- 3. Trigger de sincronização settlements -> orders.payout_*_done
CREATE OR REPLACE FUNCTION public.sync_order_payout_flags_from_settlement()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.order_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.role = 'driver' THEN
    IF NEW.status = 'DONE' THEN
      UPDATE public.orders SET payout_driver_done = true WHERE id = NEW.order_id AND COALESCE(payout_driver_done, false) = false;
    ELSIF NEW.status IN ('PENDING', 'PROCESSING', 'FAILED', 'WAITING_ACCOUNT', 'REVIEW') THEN
      UPDATE public.orders SET payout_driver_done = false WHERE id = NEW.order_id AND COALESCE(payout_driver_done, false) = true;
    END IF;
  ELSIF NEW.role = 'seller' THEN
    IF NEW.status = 'DONE' THEN
      UPDATE public.orders SET payout_seller_done = true WHERE id = NEW.order_id AND COALESCE(payout_seller_done, false) = false;
    ELSIF NEW.status IN ('PENDING', 'PROCESSING', 'FAILED', 'WAITING_ACCOUNT', 'REVIEW') THEN
      UPDATE public.orders SET payout_seller_done = false WHERE id = NEW.order_id AND COALESCE(payout_seller_done, false) = true;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_order_payout_flags_from_settlement ON public.settlements;
CREATE TRIGGER trg_sync_order_payout_flags_from_settlement
  AFTER INSERT OR UPDATE OF status ON public.settlements
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_order_payout_flags_from_settlement();

-- 4. Backfill idempotente: desmarca payout_*_done onde o settlement ainda está em aberto
UPDATE public.orders o
SET payout_driver_done = false
WHERE COALESCE(o.payout_driver_done, false) = true
  AND EXISTS (
    SELECT 1 FROM public.settlements s
    WHERE s.order_id = o.id
      AND s.role = 'driver'
      AND s.status IN ('PENDING', 'PROCESSING', 'FAILED', 'WAITING_ACCOUNT', 'REVIEW')
  );

UPDATE public.orders o
SET payout_seller_done = false
WHERE COALESCE(o.payout_seller_done, false) = true
  AND EXISTS (
    SELECT 1 FROM public.settlements s
    WHERE s.order_id = o.id
      AND s.role = 'seller'
      AND s.status IN ('PENDING', 'PROCESSING', 'FAILED', 'WAITING_ACCOUNT', 'REVIEW')
  );

NOTIFY pgrst, 'reload schema';
