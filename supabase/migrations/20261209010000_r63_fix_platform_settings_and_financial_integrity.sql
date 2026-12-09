-- ==============================================================================
-- AÇAÍFOOD — R63: Integridade Financeira (platform_settings & trigger settlements)
-- Timestamp: 20261209010000
--
-- Corrige:
-- 1. Remove linha espúria (key IS NOT NULL) em platform_settings que possuía
--    settlements_enabled = false e bloqueava o trigger e o backend desde 21/11/2026.
--    (Configurações chave/valor como affiliate_settings residem em platform_config.)
-- 2. Remove o trigger duplicado trg_create_order_settlements em public.orders.
-- 3. Atualiza create_order_settlements_on_receive() para:
--    - ler sempre a linha principal de platform_settings (WHERE key IS NULL ORDER BY created_at ASC LIMIT 1);
--    - em pedidos SELLER_SPLIT, marcar o settlement do seller como DONE (R$ 0,00 - loja já recebeu no split)
--      e manter apenas o repasse da corrida do motorista (driver).
-- ==============================================================================

-- 1. Garantir que affiliate_settings esteja preservado em platform_config antes de limpar platform_settings
INSERT INTO public.platform_config (key, value, updated_at)
SELECT ps.key, ps.value, NOW()
FROM public.platform_settings ps
WHERE ps.key IS NOT NULL
  AND ps.value IS NOT NULL
ON CONFLICT (key) DO NOTHING;

-- Remover linhas chave/valor espúrias de platform_settings (mantendo apenas a linha principal de configurações)
DELETE FROM public.platform_settings
WHERE key IS NOT NULL;

-- 2. Remover trigger duplicado antigo (criado na R13 antes da R39 criar trg_create_order_settlements_on_receive)
DROP TRIGGER IF EXISTS trg_create_order_settlements ON public.orders;

-- 3. Atualizar função do trigger de settlements pós-PIN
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

      UPDATE public.orders SET payout_seller_done = true WHERE id = NEW.id;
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

    UPDATE public.orders SET payout_driver_done = true WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_create_order_settlements_on_receive ON public.orders;
CREATE TRIGGER trg_create_order_settlements_on_receive
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.create_order_settlements_on_receive();

NOTIFY pgrst, 'reload schema';
