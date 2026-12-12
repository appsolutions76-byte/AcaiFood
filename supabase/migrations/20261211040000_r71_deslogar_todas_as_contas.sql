-- R71 (11/12/2026): botão do admin "Deslogar todas as contas".
-- 1. Grava em app_control.force_logout_at a hora do clique. Todo app aberto antes disso sai da conta
--    e recarrega a página (pega a versão nova). O app confere a cada 60 s por get_app_control().
-- 2. Apaga as sessões de login no servidor (menos a do admin que clicou): quem estava com a versão
--    antiga do app também cai quando o token vencer (até 1 h) e precisa entrar de novo.

create table if not exists public.app_control (
  id int primary key default 1 check (id = 1),
  force_logout_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.app_control(id) values (1) on conflict (id) do nothing;
alter table public.app_control enable row level security;
revoke all on public.app_control from anon, authenticated;

create or replace function public.get_app_control()
returns table(force_logout_at timestamptz, server_now timestamptz)
language sql stable security definer set search_path = public as $$
  select c.force_logout_at, now() from public.app_control c where c.id = 1;
$$;
revoke all on function public.get_app_control() from public;
grant execute on function public.get_app_control() to anon, authenticated, service_role;

create or replace function public.admin_force_logout_all(p_keep_user uuid)
returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare v_n int := 0;
begin
  update public.app_control set force_logout_at = now(), updated_at = now(), updated_by = p_keep_user where id = 1;
  delete from auth.sessions s where p_keep_user is null or s.user_id <> p_keep_user;
  get diagnostics v_n = row_count;
  return jsonb_build_object('success', true, 'sessions_closed', v_n, 'force_logout_at', now());
end $$;
revoke all on function public.admin_force_logout_all(uuid) from public, anon, authenticated;
grant execute on function public.admin_force_logout_all(uuid) to service_role;
