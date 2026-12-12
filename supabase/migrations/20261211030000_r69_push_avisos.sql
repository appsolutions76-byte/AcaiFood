-- R69 (11/12/2026): avisos push (funcionam com o app fechado) para loja/batedeira, motoboy e admin.
--
-- Como funciona:
--   1. O app guarda o "endereço de push" de cada aparelho em push_subscriptions (pela API /api/push/subscribe).
--   2. Um gatilho em orders coloca avisos na fila notification_queue quando:
--        - o pedido fica PAGO            -> loja dona da vitrine
--        - o pedido fica PRONTO sem motoboy -> motoboys online, aprovados, da mesma cidade e com veículo certo
--          (respeita "Só indicados" / "Indicados primeiro" do despacho R39)
--   3. Logo depois o banco chama /api/push/dispatch (pg_net), que criptografa e envia os avisos.
--   4. A cada minuto (pg_cron) public.push_check_stuck_orders():
--        - pedido pago sem aceite há 3 min  -> lembra a loja
--        - pedido pago sem aceite há 5 min  -> avisa os admins
--        - corrida pronta sem motoboy há 3 min -> lembra TODOS os motoboys aprovados da cidade (mesmo offline)
--        - corrida pronta sem motoboy há 5 min -> avisa os admins
--        - abre a corrida para todos quando o tempo exclusivo dos indicados acaba
--   Cada aviso vai no máximo 1 vez por pessoa (dedupe_key único).
--
-- Liga/desliga: public.push_config.enabled (começa DESLIGADO).
-- Nada aqui altera status de pedido: se o aviso falhar, o pedido segue normal.

-- ============ 1. Aparelhos inscritos ============
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  active boolean not null default true,
  failed_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_success_at timestamptz
);
create index if not exists idx_push_subscriptions_user_active on public.push_subscriptions(user_id) where active;
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

-- ============ 2. Fila de avisos (tabela já existia, sem uso) ============
alter table public.notification_queue
  add column if not exists order_id uuid,
  add column if not exists kind text,
  add column if not exists dedupe_key text,
  add column if not exists attempts int not null default 0,
  add column if not exists sent_at timestamptz,
  add column if not exists last_error text;
create unique index if not exists uq_notification_queue_dedupe
  on public.notification_queue(recipient_id, dedupe_key) where dedupe_key is not null;
create index if not exists idx_notification_queue_pending
  on public.notification_queue(created_at) where status = 'PENDING';
alter table public.notification_queue enable row level security;
revoke all on public.notification_queue from anon, authenticated;

-- ============ 3. Configuração (liga/desliga + endereço do dispatch) ============
create table if not exists public.push_config (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  dispatch_url text,
  updated_at timestamptz not null default now()
);
insert into public.push_config(id) values (1) on conflict (id) do nothing;
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;

-- ============ 4. Funções ============

-- Coloca um aviso na fila para cada usuário da lista que tenha aparelho inscrito
create or replace function public.push_enqueue(
  p_user_ids uuid[], p_order_id uuid, p_kind text, p_dedupe text,
  p_title text, p_body text, p_data jsonb
) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int := 0;
begin
  if p_user_ids is null or cardinality(p_user_ids) = 0 then return 0; end if;
  insert into public.notification_queue (recipient_id, order_id, kind, dedupe_key, title, body, data, status)
  select distinct s.user_id, p_order_id, p_kind, p_dedupe, p_title, p_body, coalesce(p_data, '{}'::jsonb), 'PENDING'
  from public.push_subscriptions s
  where s.active and s.user_id = any(p_user_ids)
  on conflict (recipient_id, dedupe_key) where dedupe_key is not null do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Chama o envio (assíncrono, pg_net). Nunca derruba quem chamou.
-- O /api/push/dispatch só processa a fila deste banco (não recebe dados nem devolve dados),
-- por isso não precisa de segredo: chamar a mais só adianta o envio do que já está na fila.
create or replace function public.push_kick() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_url text;
begin
  select dispatch_url into v_url from public.push_config where id = 1 and enabled;
  if coalesce(v_url, '') = '' then return; end if;
  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 15000
  );
exception when others then
  raise warning 'push_kick: %', sqlerrm;
end $$;

-- Motoboys/caminhões que devem receber a corrida
--   p_scope = 'radar'    : online + aprovados + cidade + veículo + regras do despacho (indicados/radar aberto)
--   p_scope = 'lembrete' : igual, mas inclui quem está offline (corrida parada)
create or replace function public.push_driver_candidates(p_order_id uuid, p_scope text default 'radar')
returns uuid[]
language plpgsql stable security definer set search_path = public as $$
declare
  o record;
  v_type text;
  v_city text;
  v_partner uuid;
  v_general boolean;
begin
  select * into o from public.orders where id = p_order_id;
  if not found then return array[]::uuid[]; end if;
  v_type := upper(coalesce(o.order_type, 'B2C'));
  v_city := public.r39_order_city(o.seller_storefront_id, o.buyer_id);
  v_partner := public.r39_order_partner_id(v_type, o.seller_storefront_id, o.buyer_id);
  v_general := (o.radar_open_at is not null and now() >= o.radar_open_at)
            or (coalesce(o.dispatch_mode, 'ALL') = 'ALL' and o.radar_open_at is null);

  return coalesce(array(
    select u.id
    from public.users u
    where upper(coalesce(u.role, '')) in ('COURIER', 'MOTORISTA', 'MOTOBOY', 'DRIVER', 'CAMINHAO')
      and lower(coalesce(u.status, '')) not in ('blocked', 'bloqueado', 'suspended', 'suspenso')
      and upper(coalesce(u.asaas_account_status, '')) = 'APPROVED'
      and coalesce(btrim(u.asaas_wallet_id), '') <> ''
      and (p_scope = 'lembrete' or coalesce(u.is_online, false))
      and (
        case when v_type = 'B2C' then
          not (lower(coalesce(u.vehicle_type, '')) like '%truck%' or lower(coalesce(u.vehicle_type, '')) like '%caminh%' or upper(u.role) = 'CAMINHAO')
        else
          (lower(coalesce(u.vehicle_type, '')) like '%truck%' or lower(coalesce(u.vehicle_type, '')) like '%caminh%' or upper(u.role) = 'CAMINHAO')
        end
      )
      and (v_city is null or coalesce(btrim(u.cidade), '') = '' or lower(btrim(u.cidade)) = lower(btrim(v_city)))
      and (
        exists (
          select 1 from public.partner_referrals pr
          where pr.partner_id = v_partner and pr.driver_id = u.id and pr.flow = v_type
            and pr.status = 'ACTIVE' and pr.driver_serves = true
        )
        or (v_general and coalesce(u.serve_mode, 'ALL') <> 'SELECTED')
      )
  ), array[]::uuid[]);
end $$;

-- Avisa os motoboys sobre uma corrida (dedupe por pessoa)
create or replace function public.push_notify_drivers(p_order_id uuid, p_scope text default 'radar') returns int
language plpgsql security definer set search_path = public as $$
declare
  o record;
  v_store text;
  v_origin text;
  v_url text;
  v_type text;
  v_title text;
  v_body text;
  v_dedupe text;
  v_pay text;
begin
  select ord.*, sf.store_name, pu.bairro as partner_bairro
    into o
  from public.orders ord
  left join public.storefronts sf on sf.id = ord.seller_storefront_id
  left join public.users pu on pu.id = sf.partner_id
  where ord.id = p_order_id;
  if not found then return 0; end if;
  if o.driver_id is not null or coalesce(o.self_delivery, false)
     or upper(coalesce(o.status, '')) not in ('READY', 'SEARCHING_OPERATOR') then
    return 0;
  end if;

  v_type := upper(coalesce(o.order_type, 'B2C'));
  v_url := case when v_type = 'B2C' then '/parceiros/motoboy' else '/parceiros/caminhao' end;
  v_store := coalesce(nullif(btrim(o.store_name), ''), 'Loja');
  v_origin := v_store || case when coalesce(btrim(o.partner_bairro), '') <> '' then ' (' || btrim(o.partner_bairro) || ')' else '' end;
  v_pay := case when coalesce(o.driver_payout_amount, 0) > 0
                then ' • Você recebe R$ ' || replace(to_char(round(o.driver_payout_amount, 2), 'FM9999990.00'), '.', ',')
                else '' end;

  if p_scope = 'lembrete' then
    v_dedupe := 'corrida_lembrete:' || p_order_id;
    v_title := '⏰ Corrida esperando motoboy!';
    v_body := v_origin || ' → ' || coalesce(nullif(btrim(o.delivery_bairro), ''), 'destino') || v_pay || '. Abra o app e aceite.';
  else
    v_dedupe := 'corrida:' || p_order_id;
    v_title := '🛵 Nova corrida disponível!';
    v_body := v_origin || ' → ' || coalesce(nullif(btrim(o.delivery_bairro), ''), 'destino') || v_pay || '. Toque para aceitar.';
  end if;

  return public.push_enqueue(
    public.push_driver_candidates(p_order_id, p_scope),
    p_order_id, 'corrida', v_dedupe, v_title, v_body,
    jsonb_build_object('url', v_url, 'tag', 'corrida:' || p_order_id, 'kind', 'corrida', 'orderId', p_order_id)
  );
end $$;

-- Avisa a loja sobre pedido pago (ou lembrete)
create or replace function public.push_notify_store(p_order_id uuid, p_lembrete boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare
  o record;
  v_num text;
  v_url text;
  v_mins int;
begin
  select ord.id, ord.order_number, ord.total_amount, ord.status, coalesce(ord.paid_at, ord.created_at) as t0,
         sf.partner_id, pu.role as partner_role
    into o
  from public.orders ord
  left join public.storefronts sf on sf.id = ord.seller_storefront_id
  left join public.users pu on pu.id = sf.partner_id
  where ord.id = p_order_id;
  if not found or o.partner_id is null or upper(coalesce(o.status, '')) <> 'PAID' then return 0; end if;

  v_num := case when o.order_number is not null then ' #' || o.order_number else '' end;
  v_url := case when upper(coalesce(o.partner_role, '')) in ('SUPPLIER', 'FORNECEDOR') then '/parceiros/fornecedor' else '/parceiros/batedeira' end;
  v_mins := greatest(1, floor(extract(epoch from (now() - o.t0)) / 60)::int);

  if p_lembrete then
    return public.push_enqueue(
      array[o.partner_id], p_order_id, 'pedido', 'pedido_lembrete:' || p_order_id,
      '⏰ Pedido' || v_num || ' esperando você!',
      'O cliente pagou há ' || v_mins || ' min. Abra o app e aceite o pedido.',
      jsonb_build_object('url', v_url, 'tag', 'pedido:' || p_order_id, 'kind', 'pedido', 'orderId', p_order_id)
    );
  end if;

  return public.push_enqueue(
    array[o.partner_id], p_order_id, 'pedido', 'pedido:' || p_order_id,
    '🛎️ Novo pedido pago!' || v_num,
    'Valor R$ ' || replace(to_char(round(coalesce(o.total_amount, 0), 2), 'FM9999990.00'), '.', ',') || ' • Toque para abrir e aceitar.',
    jsonb_build_object('url', v_url, 'tag', 'pedido:' || p_order_id, 'kind', 'pedido', 'orderId', p_order_id)
  );
end $$;

-- Gatilho em orders: pedido pago e corrida pronta
create or replace function public.push_on_order_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_enabled boolean;
  v_n int := 0;
begin
  select enabled into v_enabled from public.push_config where id = 1;
  if not coalesce(v_enabled, false) then return null; end if;
  if tg_op = 'UPDATE'
     and new.status is not distinct from old.status
     and new.radar_open_at is not distinct from old.radar_open_at
     and new.driver_id is not distinct from old.driver_id then
    return null;
  end if;

  begin
    if upper(coalesce(new.status, '')) = 'PAID' then
      v_n := v_n + public.push_notify_store(new.id, false);
    elsif upper(coalesce(new.status, '')) in ('READY', 'SEARCHING_OPERATOR')
          and new.driver_id is null and not coalesce(new.self_delivery, false) then
      v_n := v_n + public.push_notify_drivers(new.id, 'radar');
    end if;
    if v_n > 0 then perform public.push_kick(); end if;
  exception when others then
    raise warning 'push_on_order_change(%): %', new.id, sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists trg_r69_push_on_order_change on public.orders;
create trigger trg_r69_push_on_order_change
  after insert or update of status, radar_open_at, driver_id on public.orders
  for each row execute function public.push_on_order_change();

-- Verificação a cada minuto: pedidos e corridas parados
create or replace function public.push_check_stuck_orders() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_enabled boolean;
  v_admins uuid[];
  r record;
  v_n int := 0;
  v_mins int;
  v_num text;
begin
  select enabled into v_enabled from public.push_config where id = 1;
  if not coalesce(v_enabled, false) then return; end if;

  select coalesce(array_agg(id), array[]::uuid[]) into v_admins
  from public.users where coalesce(is_admin, false) or upper(coalesce(role, '')) = 'ADMIN';

  -- 1. Pedido pago e a loja não aceitou
  for r in
    select o.id, o.order_number, coalesce(o.paid_at, o.created_at) as t0, sf.store_name
    from public.orders o
    left join public.storefronts sf on sf.id = o.seller_storefront_id
    where upper(coalesce(o.status, '')) = 'PAID'
      and coalesce(o.paid_at, o.created_at) < now() - interval '3 minutes'
      and coalesce(o.paid_at, o.created_at) > now() - interval '3 hours'
  loop
    v_n := v_n + public.push_notify_store(r.id, true);
    if r.t0 < now() - interval '5 minutes' then
      v_mins := floor(extract(epoch from (now() - r.t0)) / 60)::int;
      v_num := case when r.order_number is not null then ' #' || r.order_number else '' end;
      v_n := v_n + public.push_enqueue(
        v_admins, r.id, 'admin', 'admin_loja_parada:' || r.id,
        '⚠️ Pedido parado' || v_num,
        coalesce(nullif(btrim(r.store_name), ''), 'A loja') || ' não aceitou o pedido pago há ' || v_mins || ' min. Ligue para a loja.',
        jsonb_build_object('url', '/admin', 'tag', 'admin_parado:' || r.id, 'kind', 'admin', 'orderId', r.id)
      );
    end if;
  end loop;

  -- 2. Corrida pronta sem motoboy
  for r in
    select o.id, o.order_number, coalesce(o.ready_at, o.dispatch_called_at, o.created_at) as t0, sf.store_name
    from public.orders o
    left join public.storefronts sf on sf.id = o.seller_storefront_id
    where upper(coalesce(o.status, '')) in ('READY', 'SEARCHING_OPERATOR')
      and o.driver_id is null
      and not coalesce(o.self_delivery, false)
      and coalesce(o.ready_at, o.dispatch_called_at, o.created_at) > now() - interval '3 hours'
  loop
    -- abre para todos quando o tempo exclusivo dos indicados acaba (dedupe evita repetir)
    v_n := v_n + public.push_notify_drivers(r.id, 'radar');
    if r.t0 < now() - interval '3 minutes' then
      v_n := v_n + public.push_notify_drivers(r.id, 'lembrete');
    end if;
    if r.t0 < now() - interval '5 minutes' then
      v_mins := floor(extract(epoch from (now() - r.t0)) / 60)::int;
      v_num := case when r.order_number is not null then ' #' || r.order_number else '' end;
      v_n := v_n + public.push_enqueue(
        v_admins, r.id, 'admin', 'admin_corrida_parada:' || r.id,
        '⚠️ Corrida sem motoboy' || v_num,
        coalesce(nullif(btrim(r.store_name), ''), 'Pedido') || ' está pronto há ' || v_mins || ' min e ninguém aceitou.',
        jsonb_build_object('url', '/admin', 'tag', 'admin_corrida:' || r.id, 'kind', 'admin', 'orderId', r.id)
      );
    end if;
  end loop;

  if v_n > 0 or exists (
    select 1 from public.notification_queue
    where status = 'PENDING' and created_at > now() - interval '15 minutes'
  ) then
    perform public.push_kick();
  end if;
exception when others then
  raise warning 'push_check_stuck_orders: %', sqlerrm;
end $$;

-- O dispatch pega um lote da fila (expira o que ficou velho)
create or replace function public.push_claim_batch(p_limit int default 200)
returns table(id uuid, recipient_id uuid, title text, body text, data jsonb, attempts int)
language plpgsql security definer set search_path = public as $$
begin
  update public.notification_queue
     set status = 'EXPIRED'
   where status in ('PENDING', 'SENDING') and created_at < now() - interval '15 minutes';

  return query
  with c as (
    select q.id from public.notification_queue q
    where q.status = 'PENDING'
    order by q.created_at
    limit greatest(1, least(coalesce(p_limit, 200), 500))
    for update skip locked
  )
  update public.notification_queue q
     set status = 'SENDING', attempts = q.attempts + 1
    from c
   where q.id = c.id
  returning q.id, q.recipient_id, q.title, q.body, q.data, q.attempts;
end $$;

-- Só o servidor (service_role) usa estas funções
revoke all on function public.push_enqueue(uuid[], uuid, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.push_kick() from public, anon, authenticated;
revoke all on function public.push_driver_candidates(uuid, text) from public, anon, authenticated;
revoke all on function public.push_notify_drivers(uuid, text) from public, anon, authenticated;
revoke all on function public.push_notify_store(uuid, boolean) from public, anon, authenticated;
revoke all on function public.push_on_order_change() from public, anon, authenticated;
revoke all on function public.push_check_stuck_orders() from public, anon, authenticated;
revoke all on function public.push_claim_batch(int) from public, anon, authenticated;
grant execute on function public.push_claim_batch(int) to service_role;
grant execute on function public.push_check_stuck_orders() to service_role;

-- ============ 5. Agendamento (a função não faz nada enquanto push_config.enabled = false) ============
select cron.unschedule(jobid) from cron.job where jobname = 'r69-push-pedidos-parados';
select cron.schedule('r69-push-pedidos-parados', '* * * * *', 'select public.push_check_stuck_orders()');

-- ============ 6. Ligar em produção (rodado À PARTE, depois do deploy) ============
-- update public.push_config set dispatch_url = 'https://www.acaifood.app.br/api/push/dispatch', enabled = true, updated_at = now() where id = 1;
-- Desligar: update public.push_config set enabled = false where id = 1;
