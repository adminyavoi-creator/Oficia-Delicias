-- Sandbox catalog fixtures are never visible to anonymous visitors or ordinary customers.
alter table public.spaces add column is_payment_test boolean not null default false;
create function private.can_view_mp_test_space(p_owner uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null and ((select auth.uid())=p_owner or exists(
 select 1 from private.mp_settings where id and sandbox_only and (select auth.uid())=any(test_clients)));
$$;
revoke all on function private.can_view_mp_test_space(uuid) from public;
grant execute on function private.can_view_mp_test_space(uuid) to anon,authenticated;
create policy mp_test_catalog_scope on public.spaces as restrictive for select to anon,authenticated
using(not is_payment_test or (select private.can_view_mp_test_space(host_id)));
-- SECURITY DEFINER booking/quote RPCs must apply the same restriction as catalog RLS.
do $$
declare fn text; definition text;
begin
 foreach fn in array array['public.mp_quote(text,text,integer)','public.start_mp_booking(text,date,time,text,integer,uuid,integer)'] loop
  definition:=pg_get_functiondef(fn::regprocedure);
  definition:=replace(definition,'and not is_demo','and not is_demo and (not is_payment_test or private.can_view_mp_test_space(host_id))');
  execute definition;
 end loop;
end $$;
