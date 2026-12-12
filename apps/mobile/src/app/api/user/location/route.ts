import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { authorizeRequest, unauthorizedResponse } from '@/lib/apiAuth';

export async function POST(request: Request) {
  const auth = await authorizeRequest(request, ['admin', 'loja', 'fornecedor', 'motorista', 'cliente']);
  if (!auth.authorized || !auth.user?.id) return unauthorizedResponse(auth.error);

  try {
    const body = await request.json();
    const { latitude, longitude, lat, lng, syncActiveOrders } = body;

    const finalLat = Number(latitude ?? lat);
    const finalLng = Number(longitude ?? lng);

    if (
      !Number.isFinite(finalLat) ||
      !Number.isFinite(finalLng) ||
      finalLat === 0 ||
      finalLng === 0 ||
      Math.abs(finalLat) > 90 ||
      Math.abs(finalLng) > 180
    ) {
      return NextResponse.json({ error: 'Latitude e Longitude válidas são obrigatórias' }, { status: 400 });
    }

    const userId = auth.user.id;
    const supabaseAdmin = getSupabaseAdmin();

    // R45: grava também a hora da posição (mapa ao vivo do admin). Se a coluna ainda não existir
    // no banco, grava só a posição, como antes.
    let { error } = await supabaseAdmin
      .from('users')
      .update({ latitude: finalLat, longitude: finalLng, location_updated_at: new Date().toISOString() })
      .eq('id', userId);
    if (error && /location_updated_at/i.test(error.message || '')) {
      ({ error } = await supabaseAdmin
        .from('users')
        .update({ latitude: finalLat, longitude: finalLng })
        .eq('id', userId));
    }

    if (error) {
      console.error("Erro ao atualizar localização GPS via Service Role:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // R76: quando o cliente atualiza o GPS manualmente, espelha nos pedidos ativos dele que já usavam GPS/perfil
    // (não altera pedidos que estavam sem coordenada por terem "Outro Endereço" digitado)
    if (syncActiveOrders === true) {
      try {
        await supabaseAdmin
          .from('orders')
          .update({ delivery_lat: finalLat, delivery_lng: finalLng })
          .eq('buyer_id', userId)
          .in('status', ['PENDING', 'AWAITING_PAYMENT', 'PAID', 'PREPARING', 'READY', 'SEARCHING_OPERATOR', 'DELIVERING'])
          .not('delivery_lat', 'is', null)
          .not('delivery_lng', 'is', null);
      } catch (_syncErr) {}
    }

    return NextResponse.json({
      success: true,
      latitude: finalLat,
      longitude: finalLng
    });
  } catch (err: any) {
    console.error("Exceção na API /api/user/location:", err);
    return NextResponse.json({ error: err.message || 'Erro interno ao atualizar localização' }, { status: 500 });
  }
}
