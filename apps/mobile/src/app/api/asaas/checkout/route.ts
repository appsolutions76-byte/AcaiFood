import { randomInt } from 'crypto';
import { NextResponse } from 'next/server';
import { getAsaasApiKey } from '@/lib/asaasConfig';
import { authorizeRequest, isAdminAuth, unauthorizedResponse } from '@/lib/apiAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { priceOrderOnServer } from '@/lib/serverOrderPricing';
import {
  PaymentModel,
  getPaymentModel,
  getPartnerCtx,
  getRootWalletId,
  ensureSubaccountReceiving,
  platformCommissionFromPricing,
  sellerNetFromPricing
} from '@/lib/paymentAccount';

export const dynamic = 'force-dynamic';

// Lê o PIN de entrega atual em order_pins (o PIN não fica mais na tabela orders)
async function readDeliveryPin(supabase: any, orderId: string): Promise<string | undefined> {
  try {
    const { data } = await supabase
      .from('order_pins')
      .select('delivery_pin')
      .eq('order_id', orderId)
      .maybeSingle();
    return data?.delivery_pin || undefined;
  } catch {
    return undefined;
  }
}

export async function POST(request: Request) {
  // 1. Identificação e autorização obrigatórias do chamador
  const auth = await authorizeRequest(request, ['admin', 'loja', 'fornecedor', 'motorista', 'cliente']);
  if (!auth.authorized) {
    return unauthorizedResponse(auth.error || 'Acesso negado: faça login para continuar');
  }

  try {
    const body = await request.json();
    const { 
      orderId, 
      orderType = 'B2C',
      targetId,
      customerEmail, 
      customerName, 
      customerPhone,
      customerCpfCnpj,
      productsSubtotal,
      deliveryDistanceKm,
      deliveryInfo,
      items = [],
      taxas
    } = body;

    // Sem chave Asaas válida para este ambiente, não cria pedido nem cobrança
    if (!(await getAsaasApiKey())) {
      return NextResponse.json(
        { error: 'Pagamento Pix temporariamente indisponível. Tente novamente mais tarde.' },
        { status: 503 }
      );
    }

    const supabase = getSupabaseAdmin();

    // R74: trava autoritativa no servidor quando o Admin pausar novos pedidos ou parar o app
    const callerIsAdmin = isAdminAuth(auth);
    if (!callerIsAdmin) {
      try {
        const { data: appCtrl } = await supabase
          .from('app_control')
          .select('app_mode, stop_message')
          .eq('id', 1)
          .maybeSingle();
        const mode = String((appCtrl as any)?.app_mode || 'OPEN').toUpperCase();
        if (mode === 'STOPPED' || mode === 'PAUSED_NEW_ORDERS') {
          const fallbackMsg =
            mode === 'STOPPED'
              ? 'O AçaíFood está em manutenção rápida. Voltamos em instantes!'
              : 'Novos pedidos estão temporariamente pausados para manutenção. Entregas em andamento continuam normalmente.';
          return NextResponse.json(
            {
              error: (appCtrl as any)?.stop_message || fallbackMsg,
              code: mode,
            },
            { status: 503 }
          );
        }
      } catch (_ctrlErr) {
        // Se a coluna ainda não existir antes da migration R74, segue normalmente
      }
    }

    let order: any = null;
    let pricedItemsForSnapshot: any[] = [];

    // 1. Se orderId foi passado e é válido, tentar buscar pedido existente
    if (orderId && typeof orderId === 'string' && orderId.length >= 10 && !orderId.startsWith('PED-')) {
      const resExisting = await supabase
        .from('orders')
        .select('id, status, paid_at, asaas_charge_status, buyer_id, seller_storefront_id, order_type, products_subtotal, delivery_distance_km, asaas_payment_id, delivery_address, delivery_lat, delivery_lng, delivery_reference, delivery_bairro, seller_payout_amount, driver_payout_amount, platform_fee_amount, delivery_fee_amount, asaas_fee_amount, pricing_snapshot')
        .eq('id', orderId)
        .maybeSingle();

      if (resExisting.data) {
        order = resExisting.data;
      } else if (resExisting.error) {
        const resLegacy = await supabase
          .from('orders')
          .select('id, status, buyer_id, seller_storefront_id, order_type, products_subtotal, delivery_distance_km, asaas_payment_id, delivery_address, delivery_lat, delivery_lng, delivery_reference, delivery_bairro')
          .eq('id', orderId)
          .maybeSingle();
        if (resLegacy.data) {
          order = resLegacy.data;
        }
      }
    }

    // 2. Determinar o comprador estritamente a partir do JWT autenticado
    const validBuyerId = auth.source === 'internal_secret'
      ? (body.buyerId || auth.user?.id)
      : auth.user?.id;

    if (!validBuyerId) {
      return NextResponse.json({ error: 'Usuário comprador não identificado na sessão' }, { status: 401 });
    }

    // Garantir que o perfil do comprador autenticado existe na tabela users para integridade de FK
    const { data: existingBuyer } = await supabase.from('users').select('id, cpf_cnpj').eq('id', validBuyerId).maybeSingle();
    if (!existingBuyer) {
      try {
        await supabase.from('users').insert({
          id: validBuyerId,
          name: customerName || auth.user?.user_metadata?.name || 'Cliente AçaíFood',
          email: auth.user?.email || customerEmail || null,
          phone: customerPhone || null,
          cpf_cnpj: customerCpfCnpj || null,
          role: 'cliente'
        });
      } catch (_buyerErr) {
        console.warn("Aviso ao sincronizar perfil do comprador em users:", _buyerErr);
      }
    } else if (customerCpfCnpj && !existingBuyer.cpf_cnpj) {
      // Só completa o CPF/CNPJ se o cadastro ainda não tiver um. Nunca sobrescreve
      // (parceiros com subconta Asaas têm CPF/CNPJ travado — contrato BaaS 8.2.3)
      try {
        await supabase.from('users').update({ cpf_cnpj: customerCpfCnpj }).eq('id', validBuyerId);
      } catch (_updErr) {}
    }

    // Se o pedido não existe no banco, criar com Service Role no servidor
    if (!order) {
      // Resolver seller_storefront_id
      let sellerStorefrontId: string | null = null;
      const storeTargetId = orderType === 'COLETA' ? null : targetId;

      if (storeTargetId) {
        // 1. Verificar se é ID de storefront
        const { data: sfById } = await supabase.from('storefronts').select('id, partner_id').eq('id', storeTargetId).maybeSingle();
        if (sfById) {
          sellerStorefrontId = sfById.id;
        } else {
          // 2. Verificar se é partner_id
          const { data: sfByPartner } = await supabase.from('storefronts').select('id, partner_id').eq('partner_id', storeTargetId).maybeSingle();
          if (sfByPartner) {
            sellerStorefrontId = sfByPartner.id;
          } else {
            // 3. Se o parceiro existe em users mas ainda não tem storefront, auto-criar
            try {
              const { data: partnerUser } = await supabase.from('users').select('id, name, role').eq('id', storeTargetId).maybeSingle();
              // R64: só cria vitrine para conta de loja/fornecedor (nunca para cliente ou motoboy)
              const partnerRole = String(partnerUser?.role || '').toUpperCase();
              if (partnerUser && ['PARTNER', 'SUPPLIER', 'LOJA', 'BATEDEIRA', 'FORNECEDOR'].includes(partnerRole)) {
                const { data: newSf } = await supabase.from('storefronts').insert({
                  partner_id: partnerUser.id,
                  store_name: partnerUser.name || 'Loja AçaíFood'
                }).select('id').maybeSingle();
                if (newSf) sellerStorefrontId = newSf.id;
              }
            } catch (_sfAutoErr) {
              console.warn("Aviso ao auto-criar storefront para parceiro:", _sfAutoErr);
            }
          }
        }
      }

      if (orderType !== 'COLETA' && !sellerStorefrontId) {
        return NextResponse.json({ error: 'Loja ou fornecedor do pedido não encontrado' }, { status: 400 });
      }

      // Preço e distância calculados no servidor (C8): valores do app são ignorados
      const isCustomAddress = Boolean(deliveryInfo?.isCustomAddress);
      const serverPricing = await priceOrderOnServer({
        supabase,
        orderType,
        sellerStorefrontId,
        items,
        deliveryLat: deliveryInfo?.lat ? Number(deliveryInfo.lat) : null,
        deliveryLng: deliveryInfo?.lng ? Number(deliveryInfo.lng) : null,
        isCustomAddress,
        buyerId: validBuyerId,
        clientDistanceKm: Number(deliveryDistanceKm || 0)
      });
      if (!serverPricing.ok) {
        return NextResponse.json({ error: serverPricing.error || 'Não foi possível calcular o valor do pedido' }, { status: 400 });
      }
      if (orderType !== 'COLETA' && Math.abs(Number(productsSubtotal || 0) - serverPricing.productsSubtotal) > 0.01) {
        console.warn(`[Checkout] Subtotal do app diverge do servidor (app=${Number(productsSubtotal || 0).toFixed(2)} servidor=${serverPricing.productsSubtotal.toFixed(2)}). Usando o servidor.`);
      }
      const serverSubtotal = serverPricing.productsSubtotal;
      const serverDistanceKm = serverPricing.distanceKm;
      pricedItemsForSnapshot = serverPricing.items;

      // PIN com gerador criptográfico (o banco move para order_pins e limpa orders)
      const deliveryPin = randomInt(1000, 10000).toString();
      const pickupPin = orderType !== 'COLETA' ? randomInt(1000, 10000).toString() : null;

      // Calcular precificação e regras de frete (Fixo vs KM) antes de persistir no banco
      const { calculateOrderPricing } = await import('@/lib/pricingEngine');
      // R79 (MD-06): para B2C/B2B usa a cidade da LOJA/origem primeiro (consistente com admin/settlements);
      // para COLETA ou sem loja, usa a cidade do comprador.
      let orderCity: string | null = null;
      if (sellerStorefrontId) {
        const { data: sf } = await supabase.from('storefronts').select('partner_id').eq('id', sellerStorefrontId).maybeSingle();
        if (sf?.partner_id) {
          const { data: uPartner } = await supabase.from('users').select('cidade').eq('id', sf.partner_id).maybeSingle();
          if (uPartner?.cidade) orderCity = uPartner.cidade;
        }
      }
      if (!orderCity && validBuyerId) {
        const { data: uBuyer } = await supabase.from('users').select('cidade').eq('id', validBuyerId).maybeSingle();
        if (uBuyer?.cidade) orderCity = uBuyer.cidade;
      }

      const prePricing = await calculateOrderPricing({
        orderType,
        distanceKm: serverDistanceKm,
        cityName: orderCity,
        productsSubtotal: serverSubtotal,
        sellerStorefrontId,
        buyerId: validBuyerId
      }, supabase);

      const isFixedFreight = prePricing.courierPaymentMode === 'FIXED';
      const effectiveDbDistance = isFixedFreight ? 1.0 : serverDistanceKm;
      const distInfoText = `Distância estimada: ${serverDistanceKm} km${isFixedFreight ? ' (Valor Fixo da Moto aplicado)' : ''}`;
      const effectiveReference = deliveryInfo?.reference
        ? `${deliveryInfo.reference} | ${distInfoText}`
        : distInfoText;

      let newOrder: any = null;
      let createOrderErr: any = null;

      const basePayload: any = {
        buyer_id: validBuyerId,
        seller_storefront_id: sellerStorefrontId,
        order_type: orderType,
        status: 'PENDING',
        products_subtotal: serverSubtotal,
        delivery_distance_km: effectiveDbDistance,
        delivery_pin: deliveryPin,
        delivery_address: deliveryInfo?.address || null,
        delivery_lat: serverPricing.resolvedDeliveryLat ?? null,
        delivery_lng: serverPricing.resolvedDeliveryLng ?? null,
        delivery_reference: effectiveReference,
        delivery_bairro: deliveryInfo?.bairro || auth.user?.bairro || null,
        seller_payout_amount: prePricing.netSellerPayout,
        driver_payout_amount: prePricing.netDriverPayout,
        platform_fee_amount: (prePricing.platformSalesFee || 0) + (prePricing.platformDeliveryFee || 0),
        delivery_fee_amount: prePricing.deliveryTotal || prePricing.clientDeliveryFee || 0,
        asaas_fee_amount: prePricing.asaasPixFeeFixed || 0,
        pricing_snapshot: {
          ...prePricing,
          ...(pricedItemsForSnapshot.length > 0 ? { items: pricedItemsForSnapshot } : {}),
        }
      };

      const fullPayload = {
        ...basePayload,
        pickup_pin: pickupPin,
        dispatch_mode: prePricing.dispatchModeSnapshot || 'ALL',
        dispatch_mode_snapshot: prePricing.dispatchModeSnapshot || 'ALL',
        delivery_platform_fee_pct_applied: prePricing.deliveryPlatformFeePctApplied ?? prePricing.platformDeliveryFeePercent
      };
      const ORDER_RETURN_COLS_BASE = 'id, buyer_id, seller_storefront_id, status, order_type, products_subtotal, delivery_distance_km, delivery_address, delivery_lat, delivery_lng, delivery_reference, delivery_bairro, seller_payout_amount, driver_payout_amount, platform_fee_amount, delivery_fee_amount, asaas_fee_amount, pricing_snapshot, created_at';
      const ORDER_RETURN_COLS = `order_number, ${ORDER_RETURN_COLS_BASE}`;
      const ORDER_RETURN_COLS_LEGACY = 'id, buyer_id, seller_storefront_id, status, order_type, products_subtotal, delivery_distance_km, delivery_address, delivery_lat, delivery_lng, delivery_reference, delivery_bairro, created_at';

      // 1. Tentar inserção completa com order_number (R65), snapshot e pickup_pin
      const resFull = await supabase.from('orders').insert(fullPayload).select(ORDER_RETURN_COLS).single();
      if (resFull.data && !resFull.error) {
        newOrder = resFull.data;
      } else {
        // 1b. Se falhou só porque a migration R65 (order_number) ainda não foi rodada, tenta fullPayload sem order_number
        const resFullNoNum = await supabase.from('orders').insert(fullPayload).select(ORDER_RETURN_COLS_BASE).single();
        if (resFullNoNum.data && !resFullNoNum.error) {
          newOrder = resFullNoNum.data;
        } else {
          // 2. Fallback: tentar sem pickup_pin mas com snapshot
          const resBase = await supabase.from('orders').insert(basePayload).select(ORDER_RETURN_COLS_BASE).single();
          if (resBase.data && !resBase.error) {
            newOrder = resBase.data;
          } else {
            // 3. Fallback resiliente: se o banco ainda não tiver as colunas de snapshot (ex: asaas_fee_amount)
            const legacyPayload: any = {
              buyer_id: validBuyerId,
              seller_storefront_id: sellerStorefrontId,
              order_type: orderType,
              status: 'PENDING',
              products_subtotal: serverSubtotal,
              delivery_distance_km: effectiveDbDistance,
              delivery_pin: deliveryPin,
              delivery_address: deliveryInfo?.address || null,
              delivery_lat: deliveryInfo?.lat ? Number(deliveryInfo.lat) : (serverPricing.resolvedDeliveryLat || null),
              delivery_lng: deliveryInfo?.lng ? Number(deliveryInfo.lng) : (serverPricing.resolvedDeliveryLng || null),
              delivery_reference: effectiveReference,
              delivery_bairro: deliveryInfo?.bairro || auth.user?.bairro || null
            };
            const resLegacy = await supabase.from('orders').insert(legacyPayload).select(ORDER_RETURN_COLS_LEGACY).single();
            if (resLegacy.data && !resLegacy.error) {
              newOrder = resLegacy.data;
            } else {
              createOrderErr = resLegacy.error || resBase.error || resFullNoNum.error || resFull.error;
            }
          }
        }
      }

      if (createOrderErr || !newOrder) {
        console.error("Erro fatal ao criar pedido no banco:", createOrderErr);
        return NextResponse.json({ 
          error: `Erro ao registrar pedido no banco: ${createOrderErr?.message || createOrderErr?.details || 'Falha de gravação'}` 
        }, { status: 500 });
      }

      order = newOrder;

      // Inserir itens do pedido
      if (serverPricing.items.length > 0) {
        const itemsPayload = serverPricing.items.map((it) => ({
          order_id: order.id,
          product_id: it.product_id,
          product_name: it.product_name,
          quantity: it.quantity,
          unit_price_cents: Math.round(it.unit_price * 100),
          total_price_cents: Math.round(it.unit_price * it.quantity * 100)
        }));

        try {
          const { error: itErr } = await supabase.from('order_items').insert(itemsPayload);
          if (itErr) {
            console.error("[Checkout] Falha ao salvar order_items:", itErr.message || itErr);
          }
        } catch (_itErr) {
          console.error("[Checkout] Exceção ao salvar order_items:", _itErr);
        }
      }
    }

    // Validação de segurança: garantir que o comprador é quem está fechando o pedido (ou admin/segredo interno)
    const callerId = auth.user?.id || auth.profile?.id;
    const isAdmin = isAdminAuth(auth);
    if (!isAdmin && callerId && order.buyer_id && order.buyer_id !== callerId) {
      return NextResponse.json({ error: 'Você só pode realizar o checkout dos seus próprios pedidos' }, { status: 403 });
    }

    // Verificar se o pedido já está pago
    if (order.paid_at || order.asaas_charge_status === 'RECEIVED' || order.asaas_charge_status === 'CONFIRMED') {
      return NextResponse.json({ error: 'Este pedido já foi pago' }, { status: 409 });
    }
    // R64 (auditoria A4): só gera/recupera Pix de pedido aguardando pagamento.
    // Pedido cancelado, estornado ou já em andamento nunca recebe cobrança nova.
    const orderStatusUpper = String(order.status || '').toUpperCase();
    if (order.status && !['PENDING', 'PENDENTE', 'AGUARDANDO_PAGAMENTO', 'AWAITING_PAYMENT', 'CREATED'].includes(orderStatusUpper)) {
      return NextResponse.json({ error: 'Este pedido não está mais aguardando pagamento.' }, { status: 409 });
    }

    // 3. Recalcular o valor total e o split no SERVIDOR usando o módulo de precificação
    const { calculateOrderPricing } = await import('@/lib/pricingEngine');
    let cityName = (order as any).cidade_origem || (order as any).cidade || (order as any).delivery_city || (order as any).city || null;
    if (!cityName && order.buyer_id) {
      const { data: uBuyer } = await supabase.from('users').select('cidade').eq('id', order.buyer_id).maybeSingle();
      if (uBuyer?.cidade) cityName = uBuyer.cidade;
    }
    if (!cityName && order.seller_storefront_id) {
      const { data: sf } = await supabase.from('storefronts').select('partner_id').eq('id', order.seller_storefront_id).maybeSingle();
      if (sf?.partner_id) {
        const { data: uPartner } = await supabase.from('users').select('cidade').eq('id', sf.partner_id).maybeSingle();
        if (uPartner?.cidade) cityName = uPartner.cidade;
      }
    }

    // Preserva a distância real OSRM gravada em prePricing mesmo quando o frete é FIXED (delivery_distance_km=1.0)
    const effectiveDistanceForPricing = Number(
      (order as any)?.pricing_snapshot?.distanceKm || order.delivery_distance_km || 0
    );
    const pricing = await calculateOrderPricing({
      orderType: order.order_type,
      distanceKm: effectiveDistanceForPricing,
      cityName,
      productsSubtotal: order.products_subtotal,
      sellerStorefrontId: order.seller_storefront_id,
      buyerId: order.buyer_id
    }, supabase);

    const calculatedValue = pricing.buyerTotal > 0 ? pricing.buyerTotal : Number(order.products_subtotal || 0);

    if (calculatedValue <= 0) {
      return NextResponse.json({ error: 'Valor total do pedido inválido para cobrança' }, { status: 400 });
    }

    // Modelo de pagamento do pedido (docs/25):
    // - SELLER_SPLIT: cobrança emitida na subconta da loja, split só da comissão para a conta raiz.
    // - ROOT: modelo antigo (cobrança na conta raiz). Coleta sempre ROOT (não há loja vendedora).
    const { getAsaasBaseUrl } = await import('@/lib/asaasConfig');
    const rootKey = await getAsaasApiKey();
    if (!rootKey) {
      return NextResponse.json({ error: 'ASAAS_API_KEY não configurada no servidor' }, { status: 400 });
    }

    const prevSnap: any = (order as any).pricing_snapshot || {};
    let paymentModel: PaymentModel;
    if (prevSnap.paymentModel) {
      paymentModel = String(prevSnap.paymentModel).toUpperCase() === 'SELLER_SPLIT' ? 'SELLER_SPLIT' : 'ROOT';
    } else if ((order as any).asaas_payment_id) {
      // Pedido que já tinha cobrança no modelo antigo: continua nele (evita duas cobranças)
      paymentModel = 'ROOT';
    } else {
      paymentModel = await getPaymentModel();
    }
    if (String(order.order_type || '').toUpperCase() === 'COLETA' || !order.seller_storefront_id) {
      paymentModel = 'ROOT';
    }

    let ASAAS_API_KEY = rootKey;
    let issuerPartnerId: string | null = null;
    let platformCommission = 0;
    let rootWalletId: string | null = null;

    if (paymentModel === 'SELLER_SPLIT') {
      const { data: sfSeller } = await supabase.from('storefronts').select('partner_id').eq('id', order.seller_storefront_id).maybeSingle();
      issuerPartnerId = sfSeller?.partner_id || null;
      if (!issuerPartnerId) {
        return NextResponse.json({ error: 'Loja do pedido sem responsável cadastrado.' }, { status: 400 });
      }

      const { data: sellerUser } = await supabase
        .from('users')
        .select('asaas_account_status, asaas_wallet_id')
        .eq('id', issuerPartnerId)
        .maybeSingle();
      const sellerCtx = await getPartnerCtx(issuerPartnerId);
      if (sellerUser?.asaas_account_status !== 'APPROVED' || !String(sellerUser?.asaas_wallet_id || '').trim() || !sellerCtx) {
        return NextResponse.json(
          { error: 'Esta loja ainda não está habilitada para receber pagamentos Pix. Tente outra loja ou mais tarde.' },
          { status: 409 }
        );
      }

      // Pedido mínimo: o que a loja recebe precisa cobrir a corrida da moto
      platformCommission = platformCommissionFromPricing(pricing);
      const sellerReceives = sellerNetFromPricing(pricing);
      const driverRide = Number(pricing.netDriverPayout || 0);
      if (sellerReceives - driverRide < 0 || sellerReceives <= 0) {
        return NextResponse.json(
          { error: 'O valor do pedido não cobre a entrega e as taxas. Adicione mais itens para atingir o pedido mínimo desta loja.' },
          { status: 400 }
        );
      }

      if (platformCommission > 0) {
        rootWalletId = await getRootWalletId();
        if (!rootWalletId) {
          return NextResponse.json({ error: 'Pagamento Pix temporariamente indisponível (carteira da plataforma). Tente novamente.' }, { status: 503 });
        }
      }

      await ensureSubaccountReceiving(issuerPartnerId);
      ASAAS_API_KEY = sellerCtx.apiKey;
    }

    const snapshotItems =
      Array.isArray(prevSnap.items) && prevSnap.items.length > 0
        ? prevSnap.items
        : (pricedItemsForSnapshot.length > 0 ? pricedItemsForSnapshot : undefined);

    const ASAAS_URL = getAsaasBaseUrl(ASAAS_API_KEY);
    const pricingSnapshot: any = {
      ...pricing,
      paymentModel,
      issuerPartnerId,
      platformCommission: paymentModel === 'SELLER_SPLIT' ? platformCommission : null,
      sellerSplitNet: paymentModel === 'SELLER_SPLIT' ? sellerNetFromPricing(pricing) : null,
      ...(snapshotItems ? { items: snapshotItems } : {}),
    };

    // Idempotência: verificar se este order.id já possui cobrança gerada no Asaas
    try {
      const existingPayRes = await fetch(`${ASAAS_URL}/payments?externalReference=${encodeURIComponent(order.id)}`, {
        headers: { 'access_token': ASAAS_API_KEY, 'Content-Type': 'application/json' }
      });
      if (existingPayRes.ok) {
        const existingPayData = await existingPayRes.json();
        if (existingPayData && existingPayData.data && existingPayData.data.length > 0) {
          const existingPayment = existingPayData.data.find(
            (p: any) => !['CANCELLED', 'REFUNDED', 'DELETED', 'OVERDUE'].includes(String(p?.status || '').toUpperCase())
          );
          if (existingPayment) {
            // R79 (AL-07): garante persistência de asaas_payment_id e pricing_snapshot (paymentModel/issuerPartnerId)
            // mesmo se a primeira tentativa salvou a cobrança no Asaas mas deu timeout ao gravar no Supabase.
            try {
              await supabase.from('orders').update({
                asaas_payment_id: existingPayment.id,
                asaas_charge_status: existingPayment.status,
                pricing_snapshot: pricingSnapshot
              }).eq('id', order.id);
            } catch (_persistErr) {}

            const qrRes = await fetch(`${ASAAS_URL}/payments/${existingPayment.id}/pixQrCode`, {
              headers: { 'access_token': ASAAS_API_KEY }
            });
            const qrData = qrRes.ok ? await qrRes.json() : null;
            if (!qrData || !qrData.encodedImage || !qrData.payload) {
              const msg = qrData?.errors?.[0]?.description || qrData?.message || 'Falha ao obter QR Code do Asaas';
              return NextResponse.json({ error: `Não foi possível gerar o Pix: ${msg}` }, { status: 502 });
            }

            return NextResponse.json({
              success: true,
              orderId: order.id,
              paymentId: existingPayment.id,
              invoiceUrl: existingPayment.invoiceUrl || existingPayment.bankSlipUrl,
              pixQrCode: qrData.encodedImage,
              pixCopiaECola: qrData.payload,
              status: existingPayment.status,
              totalValue: existingPayment.value || calculatedValue,
              deliveryPin: await readDeliveryPin(supabase, order.id),
              isSandbox: ASAAS_URL.includes('sandbox'),
              isExisting: true
            });
          }
        }
      }
    } catch (checkErr) {
      console.warn("Aviso ao checar idempotência de cobrança no Asaas:", checkErr);
    }

    // Criar ou Buscar Cliente no Asaas
    const { validateCpfCnpjDigits } = await import('@/lib/pix');
    const cleanDigits = (val?: string) => {
      if (!val) return undefined;
      const digits = String(val).replace(/\D/g, '');
      return (digits.length === 11 || digits.length === 14) ? digits : undefined;
    };
    const validCpfCnpj = cleanDigits(customerCpfCnpj);

    if (!validCpfCnpj || !validateCpfCnpjDigits(validCpfCnpj)) {
      return NextResponse.json(
        { error: 'CPF ou CNPJ válido do cliente é obrigatório para emissão do Pix no Banco Central.' },
        { status: 400 }
      );
    }

    let customerId = '';
    // E-mail real do comprador logado (nada de e-mail inventado no cadastro do pagador)
    const emailToSearch: string | undefined = auth.user?.email || customerEmail || undefined;

    const cpfSearchRes = await fetch(`${ASAAS_URL}/customers?cpfCnpj=${encodeURIComponent(validCpfCnpj)}`, {
      headers: { 'access_token': ASAAS_API_KEY, 'Content-Type': 'application/json' }
    });
    if (cpfSearchRes.ok) {
      const cpfSearchData = await cpfSearchRes.json();
      if (cpfSearchData && cpfSearchData.data && cpfSearchData.data.length > 0) {
        customerId = cpfSearchData.data[0].id;
      }
    }

    if (!customerId && emailToSearch) {
      const emailSearchRes = await fetch(`${ASAAS_URL}/customers?email=${encodeURIComponent(emailToSearch)}`, {
        headers: { 'access_token': ASAAS_API_KEY, 'Content-Type': 'application/json' }
      });
      if (emailSearchRes.ok) {
        const emailSearchData = await emailSearchRes.json();
        if (emailSearchData && emailSearchData.data && emailSearchData.data.length > 0) {
          const existingCust = emailSearchData.data[0];
          customerId = existingCust.id;
          if (!existingCust.cpfCnpj || existingCust.cpfCnpj !== validCpfCnpj) {
            try {
              await fetch(`${ASAAS_URL}/customers/${customerId}`, {
                method: 'POST',
                headers: { 'access_token': ASAAS_API_KEY, 'Content-Type': 'application/json' },
                body: JSON.stringify({ cpfCnpj: validCpfCnpj })
              });
            } catch (_e) {}
          }
        }
      }
    }

    if (!customerId) {
      const customerPayload: any = {
        name: customerName || 'Cliente AçaíFood',
        email: emailToSearch,
        cpfCnpj: validCpfCnpj,
        mobilePhone: customerPhone ? String(customerPhone).replace(/\D/g, '') : undefined
      };

      const createRes = await fetch(`${ASAAS_URL}/customers`, {
        method: 'POST',
        headers: {
          'access_token': ASAAS_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(customerPayload)
      });
      const createData = await createRes.json();

      if (createData.id) {
        customerId = createData.id;
      } else {
        const msg = createData.errors
          ? createData.errors.map((e: any) => e.description).join(', ')
          : (createData.message || JSON.stringify(createData));
        return NextResponse.json({ error: `Asaas Cliente: ${msg}` }, { status: 400 });
      }
    }

    // Loja: vence hoje (pedido de entrega imediata). Modelo antigo: mantém 3 dias.
    const dueDateObj = paymentModel === 'SELLER_SPLIT'
      ? new Date(Date.now() - 3 * 60 * 60 * 1000)
      : new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const dueDate = dueDateObj.toISOString().split('T')[0];

    // Criar Cobrança (BillingType PIX) para a plataforma
    const paymentBody: any = {
      customer: customerId,
      billingType: 'PIX',
      value: calculatedValue,
      dueDate: dueDate,
      externalReference: order.id,
      description: `Pedido AçaíFood #${String(order.id).substring(0, 8)}`
    };
    if (paymentModel === 'SELLER_SPLIT' && platformCommission > 0 && rootWalletId) {
      // Só a comissão da plataforma vai para a conta raiz; o resto fica na subconta da loja
      paymentBody.split = [{ walletId: rootWalletId, fixedValue: platformCommission }];
    }

    const payRes = await fetch(`${ASAAS_URL}/payments`, {
      method: 'POST',
      headers: {
        'access_token': ASAAS_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(paymentBody)
    });

    const paymentData = await payRes.json();

    if (!paymentData.id) {
      const msg = paymentData.errors
        ? paymentData.errors.map((e: any) => e.description).join(', ')
        : (paymentData.message || JSON.stringify(paymentData));
      return NextResponse.json({ error: `Asaas Cobrança: ${msg}` }, { status: 400 });
    }

    // Obter QR Code dinâmico oficial do Asaas para a cobrança criada
    const qrRes = await fetch(`${ASAAS_URL}/payments/${paymentData.id}/pixQrCode`, {
      headers: { 'access_token': ASAAS_API_KEY }
    });
    const qrData = qrRes.ok ? await qrRes.json() : null;

    if (!qrData || !qrData.encodedImage || !qrData.payload) {
      const msg = qrData?.errors?.[0]?.description || qrData?.message || 'Falha ao obter QR Code do Asaas';
      console.error("Erro Asaas ao obter pixQrCode:", qrData);
      return NextResponse.json(
        { error: `Não foi possível gerar o Pix oficial da cobrança: ${msg}` },
        { status: 502 }
      );
    }

    // Atualizar order no Supabase com o paymentId, status, charged_amount e snapshot de precificação
    const updPayload: any = {
      asaas_payment_id: paymentData.id,
      asaas_charge_status: paymentData.status,
      charged_amount: calculatedValue,
      seller_payout_amount: pricing.netSellerPayout,
      driver_payout_amount: pricing.netDriverPayout,
      platform_fee_amount: (pricing.platformSalesFee || 0) + (pricing.platformDeliveryFee || 0),
      delivery_fee_amount: pricing.deliveryTotal || pricing.clientDeliveryFee || 0,
      asaas_fee_amount: pricing.asaasPixFeeFixed || 0,
      dispatch_mode: pricing.dispatchModeSnapshot || 'ALL',
      dispatch_mode_snapshot: pricing.dispatchModeSnapshot || 'ALL',
      delivery_platform_fee_pct_applied: pricing.deliveryPlatformFeePctApplied ?? pricing.platformDeliveryFeePercent,
      pricing_snapshot: pricingSnapshot
    };
    const updRes = await supabase.from('orders').update(updPayload).eq('id', order.id);
    if (updRes.error) {
      // Fallback seguro: se falhar por colunas inexistentes, atualizar apenas os dados de pagamento do Asaas
      console.warn("Aviso ao salvar snapshot no update, tentando payload básico de pagamento:", updRes.error.message);
      const safeUpd: any = {
        asaas_payment_id: paymentData.id,
        asaas_charge_status: paymentData.status,
        pricing_snapshot: pricingSnapshot
      };
      await supabase.from('orders').update(safeUpd).eq('id', order.id);
    }

    // PIN de entrega lido de order_pins (fonte única). O PIN de retirada é da loja e não vai ao comprador.
    const finalDeliveryPin = await readDeliveryPin(supabase, order.id);

    return NextResponse.json({
      success: true,
      orderId: order.id,
      orderNumber: order.order_number != null ? Number(order.order_number) : null,
      paymentId: paymentData.id,
      invoiceUrl: paymentData.invoiceUrl || paymentData.bankSlipUrl,
      pixQrCode: qrData.encodedImage,
      pixCopiaECola: qrData.payload,
      status: paymentData.status,
      totalValue: calculatedValue,
      deliveryPin: finalDeliveryPin,
      isSandbox: ASAAS_URL.includes('sandbox')
    });

  } catch (error: any) {
    console.error("Erro na API de Checkout do Asaas:", error);
    return NextResponse.json(
      { error: error.message || 'Erro interno ao processar Asaas' },
      { status: 500 }
    );
  }
}
