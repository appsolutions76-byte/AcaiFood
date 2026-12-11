-- R67 — Hotfix de desempenho do banco (11/12/2026)
-- JÁ APLICADO MANUALMENTE EM PRODUÇÃO via SQL Editor em 11/12/2026 ~17:30 BRT.
-- Contexto: travamento de 12:55–13:35 (instância Nano sem memória + excesso de consultas).
-- Ver docs: Auditoria Supabase — AçaíFood (11/12/2026).

begin;

-- 1. R65 criou orders.order_number sem SELECT para authenticated:
--    toda busca de pedidos do app falhava com 403 e era repetida (≈900 erros/hora).
grant select (order_number) on public.orders to authenticated;

-- 2. Índices duplicados (mesmas colunas e mesmo predicado de outro índice)
drop index if exists public.idx_orders_radar_b2b_col;      -- igual a idx_orders_radar_b2c
drop index if exists public.idx_users_email;               -- igual ao único users_email_key
drop index if exists public.idx_orders_storefront_status;  -- igual a idx_orders_sf_status

-- 3. Advisor "Auth RLS Initialization Plan": auth.uid()/auth.jwt()/auth.role()
--    passam a ser avaliados uma vez por consulta, e não linha a linha.
--    Reescrita equivalente: auth.uid() -> (SELECT auth.uid()). 54 políticas afetadas.
do $$
declare
  p record;
  r text := '(?<!SELECT )auth\.(uid|jwt|role)\(\)';
  q text; c text; cmd text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public' and (qual ~ r or with_check ~ r)
  loop
    q := regexp_replace(p.qual, r, '(SELECT auth.\1())', 'g');
    c := regexp_replace(p.with_check, r, '(SELECT auth.\1())', 'g');
    cmd := format('ALTER POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
    if q is not null then cmd := cmd || ' USING (' || q || ')'; end if;
    if c is not null then cmd := cmd || ' WITH CHECK (' || c || ')'; end if;
    execute cmd;
  end loop;
end $$;

-- 4. support_messages passa a emitir eventos Realtime (o app já escuta essa tabela)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'support_messages'
  ) then
    alter publication supabase_realtime add table public.support_messages;
  end if;
end $$;

commit;

-- REGRA PARA PRÓXIMAS MIGRATIONS: coluna nova em orders/users/storefronts precisa de
-- GRANT SELECT (coluna) TO authenticated quando o app a lê, ou o app recebe 403.
