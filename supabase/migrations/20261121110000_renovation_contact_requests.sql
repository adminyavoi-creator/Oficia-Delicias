create table public.renovation_leads(id uuid primary key default gen_random_uuid(),name text not null,phone text not null,email text not null,city text not null,space_type text not null,note text not null default '',status text not null default 'nuevo' check(status in ('nuevo','contactado','cerrado')),created_at timestamptz not null default now(),consent_at timestamptz not null default now());
alter table public.renovation_leads enable row level security;
revoke all on public.renovation_leads from anon,authenticated;
grant select on public.renovation_leads to authenticated;
grant update(status) on public.renovation_leads to authenticated;
create policy operations_leads_read on public.renovation_leads for select to authenticated using ((select private.is_oficia_operations()));
create policy operations_leads_update on public.renovation_leads for update to authenticated using ((select private.is_oficia_operations())) with check ((select private.is_oficia_operations()));
create function public.request_renovation(p_name text,p_phone text,p_email text,p_city text,p_type text,p_note text,p_consent boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_consent is distinct from true or length(trim(p_name)) not between 2 and 100 or p_phone !~ '^[0-9]{10}$' or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(p_email)>254 or p_city not in ('Delicias','Meoqui','Rosales','Otra') or length(trim(p_type)) not between 2 and 80 or length(p_note)>500 then raise exception 'Revisa los datos y acepta el aviso de privacidad'; end if;
 perform pg_advisory_xact_lock(hashtext(p_phone));
 if exists(select 1 from public.renovation_leads where phone=p_phone and created_at>now()-interval '24 hours') then return; end if;
 insert into public.renovation_leads(name,phone,email,city,space_type,note) values(trim(p_name),p_phone,lower(trim(p_email)),p_city,trim(p_type),trim(p_note));
end; $$;
revoke all on function public.request_renovation(text,text,text,text,text,text,boolean) from public;
grant execute on function public.request_renovation(text,text,text,text,text,text,boolean) to anon,authenticated;
