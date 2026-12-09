-- Rollback R63 (restaura função do trigger para a versão R39)
-- Nota: não reinsere linha espúria em platform_settings porque isso bloqueia settlements_enabled.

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
BEGIN
  IF NOT (NEW.status = 'RECEIVED' AND OLD.status IS DISTINCT FROM 'RECEIVED') THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(settlements_enabled, false) INTO v_enabled FROM public.platform_settings LIMIT 1;
  IF NOT COALESCE(v_enabled, false) THEN
    RETURN NEW;
  END IF;

  IF NEW.seller_storefront_id IS NOT NULL THEN
    SELECT partner_id INTO v_seller FROM public.storefronts WHERE id = NEW.seller_storefront_id;
  END IF;

  IF v_seller IS NOT NULL AND v_seller IS DISTINCT FROM NEW.buyer_id
     AND COALESCE(NEW.payout_seller_done, false) = false THEN
    SELECT asaas_wallet_id, asaas_account_status INTO v_wallet, v_status FROM public.users WHERE id = v_seller;
    INSERT INTO public.settlements (order_id, partner_id, role, amount, wallet_id, status, attempt_ref, last_error)
    VALUES (
      NEW.id, v_seller, 'seller', COALESCE(NEW.seller_payout_amount, 0), v_wallet,
      CASE WHEN NEW.seller_payout_amount IS NULL THEN 'REVIEW' WHEN v_wallet IS NOT NULL AND v_status = 'APPROVED' THEN 'PENDING' ELSE 'WAITING_ACCOUNT' END,
      gen_random_uuid()::text,
      CASE WHEN NEW.seller_payout_amount IS NULL THEN 'Pedido sem snapshot de valores: revisar no admin' ELSE NULL END
    ) ON CONFLICT (order_id, role) DO NOTHING;
    UPDATE public.orders SET payout_seller_done = true WHERE id = NEW.id;
  END IF;

  IF NEW.driver_id IS NOT NULL AND COALESCE(NEW.self_delivery, false) = false AND COALESCE(NEW.payout_driver_done, false) = false THEN
    SELECT asaas_wallet_id, asaas_account_status INTO v_wallet, v_status FROM public.users WHERE id = NEW.driver_id;
    INSERT INTO public.settlements (order_id, partner_id, role, amount, wallet_id, status, attempt_ref, last_error)
    VALUES (
      NEW.id, NEW.driver_id, 'driver', COALESCE(NEW.driver_payout_amount, 0), v_wallet,
      CASE WHEN NEW.driver_payout_amount IS NULL THEN 'REVIEW' WHEN v_wallet IS NOT NULL AND v_status = 'APPROVED' THEN 'PENDING' ELSE 'WAITING_ACCOUNT' END,
      gen_random_uuid()::text,
      CASE WHEN NEW.driver_payout_amount IS NULL THEN 'Pedido sem snapshot de valores: revisar no admin' ELSE NULL END
    ) ON CONFLICT (order_id, role) DO NOTHING;
    UPDATE public.orders SET payout_driver_done = true WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
