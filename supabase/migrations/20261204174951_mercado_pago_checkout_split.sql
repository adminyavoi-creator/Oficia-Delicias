-- Preserve original 15% historical statements; electronic bookings use an inclusive 20%.
alter table public.bookings add column payment_provider text not null default 'legacy' check(payment_provider in ('legacy','mercado_pago'));
alter table public.bookings alter column operations_fee_cents set expression as (round(total_cents::numeric * case when payment_provider='mercado_pago' then 0.20 else 0.15 end)::integer);
alter table public.bookings alter column operations_fee_vat_estimate_cents set expression as (case when payment_provider='mercado_pago' then 0 else round(round(total_cents::numeric*0.15)*0.16)::integer end);
alter table public.bookings alter column owner_balance_estimate_cents set expression as (case when payment_provider='mercado_pago' then total_cents-round(total_cents::numeric*0.20)::integer else total_cents-round(total_cents::numeric*0.15)::integer-round(round(total_cents::numeric*0.15)*0.16)::integer end);
-- Additive migration. Electronic checkout remains OFF until provider validation.
create table private.mp_settings (id boolean primary key default true check(id), enabled boolean not null default false, sandbox_only boolean not null default true, test_clients uuid[] not null default '{}');
insert into private.mp_settings(id,enabled) values(true,false);
create table private.mp_connections (
 owner_id uuid primary key references auth.users(id), collector_id text not null unique,
 access_cipher text not null, refresh_cipher text not null, expires_at timestamptz not null,
 sandbox boolean not null, active boolean not null default true, fee_rule jsonb,
 refresh_lock_until timestamptz, updated_at timestamptz not null default now()
);
create table private.mp_oauth_states (
 state_hash text primary key, owner_id uuid not null references auth.users(id), verifier_cipher text not null,
 sandbox boolean not null, expires_at timestamptz not null default now()+interval '10 minutes', used_at timestamptz
);
create table public.booking_payments (
 id uuid primary key default gen_random_uuid(), booking_id uuid not null unique references public.bookings(id),
 client_id uuid not null references auth.users(id), owner_id uuid not null references auth.users(id),
 request_key uuid not null, collector_id text not null, sandbox boolean not null,
 total_cents integer not null check(total_cents>0), administration_cents integer not null,
 processing_cents integer not null, marketplace_cents integer not null, owner_net_cents integer not null,
 payment_types text[] not null, checkout_lock_until timestamptz, preference_id text unique, checkout_url text, payment_id text unique,
 status text not null default 'creating' check(status in ('creating','pending','approved','rejected','cancelled','expired','review','refunded','charged_back')),
 provider_status text, review_reason text, actual_net_cents integer, net_difference_cents integer, refunded_cents integer not null default 0,
 expires_at timestamptz not null default now()+interval '30 minutes', paid_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(client_id,request_key), check(owner_net_cents=total_cents-administration_cents),
 check(marketplace_cents=administration_cents-processing_cents), check(marketplace_cents>=0)
);
create index on public.booking_payments(owner_id,paid_at);
alter table public.booking_payments enable row level security;
revoke all on public.booking_payments from public,anon,authenticated;
grant select on public.booking_payments to authenticated;
grant all on public.booking_payments to service_role;
create policy mp_payment_participants on public.booking_payments for select to authenticated using (
 client_id=(select auth.uid()) or owner_id=(select auth.uid()) or (select private.is_oficia_operations())
);
-- Tokens are never exposed to the Data API or to clients.
alter table private.mp_settings enable row level security;
alter table private.mp_connections enable row level security;
alter table private.mp_oauth_states enable row level security;
revoke all on private.mp_connections,private.mp_oauth_states,private.mp_settings from public,anon,authenticated;

create function public.mp_account_status() returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('connected',coalesce(c.active,false),'collectorId',c.collector_id,'sandbox',c.sandbox,
 'enabled',(select enabled from private.mp_settings where id),'feeVerified',coalesce((c.fee_rule->>'verified')::boolean,false),
 'commissionPercent',20,'ownerPercent',80) from (select (select auth.uid()) as uid) u
 left join private.mp_connections c on c.owner_id=u.uid where u.uid is not null;
$$;
revoke all on function public.mp_account_status() from public,anon;
grant execute on function public.mp_account_status() to authenticated;

-- Service-only gateway for encrypted credentials. No caller can choose another owner's account.
create function public.mp_service(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.mp_connections%rowtype; s private.mp_oauth_states%rowtype;
begin
 if (select auth.role())<>'service_role' then raise exception 'Acceso restringido'; end if;
 if p_action='get_connection' then
  select * into c from private.mp_connections where owner_id=(p_data->>'owner_id')::uuid and active;
  return to_jsonb(c);
 elsif p_action='lock_refresh' then
  update private.mp_connections set refresh_lock_until=now()+interval '45 seconds' where owner_id=(p_data->>'owner_id')::uuid and active and (refresh_lock_until is null or refresh_lock_until<now()) returning * into c;
  return to_jsonb(c);
 elsif p_action='save_connection' then
  insert into private.mp_connections(owner_id,collector_id,access_cipher,refresh_cipher,expires_at,sandbox)
  values((p_data->>'owner_id')::uuid,p_data->>'collector_id',p_data->>'access_cipher',p_data->>'refresh_cipher',(p_data->>'expires_at')::timestamptz,(p_data->>'sandbox')::boolean)
  on conflict(owner_id) do update set collector_id=excluded.collector_id,access_cipher=excluded.access_cipher,refresh_cipher=excluded.refresh_cipher,
   expires_at=excluded.expires_at,sandbox=excluded.sandbox,active=true,refresh_lock_until=null,updated_at=now(),
   fee_rule=case when private.mp_connections.collector_id=excluded.collector_id and private.mp_connections.sandbox=excluded.sandbox then private.mp_connections.fee_rule else null end;
  return '{"ok":true}'::jsonb;
 elsif p_action='save_state' then
  if not exists(select 1 from public.oficia_profiles where user_id=(p_data->>'owner_id')::uuid and account_type='anfitrion') then raise exception 'Se requiere perfil de dueño'; end if;
  insert into private.mp_oauth_states(state_hash,owner_id,verifier_cipher,sandbox) values(p_data->>'state_hash',(p_data->>'owner_id')::uuid,p_data->>'verifier_cipher',(p_data->>'sandbox')::boolean);
  return '{"ok":true}'::jsonb;
 elsif p_action='consume_state' then
  update private.mp_oauth_states set used_at=now() where state_hash=p_data->>'state_hash' and used_at is null and expires_at>now() returning * into s;
  return to_jsonb(s);
 else raise exception 'Acción no válida'; end if;
end $$;
revoke all on function public.mp_service(text,jsonb) from public,anon,authenticated;
grant execute on function public.mp_service(text,jsonb) to service_role;

create function public.start_mp_booking(p_space_id text,p_local_date date,p_local_time time,p_unit text,p_quantity integer,p_request_key uuid,p_expected_total_cents integer) returns public.booking_payments language plpgsql security definer set search_path='' as $$
declare b public.bookings%rowtype; p public.booking_payments%rowtype; c private.mp_connections%rowtype; v_owner uuid; v_rule jsonb; fee integer; gross integer; base integer;
begin
 if (select auth.uid()) is null then raise exception 'Inicia sesión para reservar'; end if;
 if not (select enabled and (not sandbox_only or (select auth.uid())=any(test_clients)) from private.mp_settings where id) then raise exception 'Los pagos electrónicos aún no están habilitados'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended((select auth.uid())::text||p_request_key::text,1));
 select * into p from public.booking_payments where client_id=(select auth.uid()) and request_key=p_request_key;
 if found then return p; end if;
 if p_quantity<1 or p_quantity>(case when p_unit='Hora' then 12 when p_unit='Día' then 14 when p_unit='Semana' then 4 else 0 end) then raise exception 'Duración no válida'; end if;
 select host_id into v_owner from public.spaces where id=p_space_id and is_published and not is_demo;
 if v_owner is null or v_owner=(select auth.uid()) then raise exception 'Elige un espacio de otro anfitrión'; end if;
 select * into c from private.mp_connections where owner_id=v_owner and active;
 if (select sandbox_only from private.mp_settings where id) and not c.sandbox then raise exception 'Solo se permiten cuentas de prueba en esta etapa'; end if;
 v_rule:=c.fee_rule;
 if c.owner_id is null or coalesce((v_rule->>'verified')::boolean,false)=false or (v_rule->>'validUntil')::timestamptz<=now() then raise exception 'Este anfitrión aún no tiene habilitados sus cobros electrónicos'; end if;
 perform pg_catalog.set_config('oficia.mp_creation','yes',true);
 insert into public.bookings(client_id,space_id,local_date,local_time,unit,quantity,payment_provider) values((select auth.uid()),p_space_id,p_local_date,p_local_time,p_unit,p_quantity,'mercado_pago') returning * into b;
 if p_expected_total_cents is null or b.total_cents<>p_expected_total_cents then raise exception 'La tarifa cambió. Vuelve al espacio y confirma el nuevo importe'; end if;
 gross:=round(b.total_cents*0.20); base:=round(b.total_cents*(v_rule->>'rateBps')::numeric/10000)+(v_rule->>'fixedCents')::integer;
 fee:=base+round(base*(v_rule->>'taxBps')::numeric/10000);
 if fee is null or fee<0 or fee>gross or coalesce((v_rule->>'installments')::integer,0)<>1 or jsonb_typeof(v_rule->'paymentTypes')<>'array' or jsonb_array_length(v_rule->'paymentTypes')=0 or exists(select 1 from jsonb_array_elements_text(v_rule->'paymentTypes') t where t not in ('credit_card','debit_card','prepaid_card','account_money')) then raise exception 'La tarifa de procesamiento no es válida'; end if;
 insert into public.booking_payments(booking_id,client_id,owner_id,request_key,collector_id,sandbox,total_cents,administration_cents,processing_cents,marketplace_cents,owner_net_cents,payment_types)
 values(b.id,b.client_id,v_owner,p_request_key,c.collector_id,c.sandbox,b.total_cents,gross,fee,gross-fee,b.total_cents-gross,array(select jsonb_array_elements_text(v_rule->'paymentTypes'))) returning * into p;
 -- The original insert validates schedule, price and profile. Shorten only this new electronic hold.
 update public.bookings set intent_expires_at=p.expires_at where id=b.id;
 return p;
end $$;
revoke all on function public.start_mp_booking(text,date,time,text,integer,uuid,integer) from public,anon;
grant execute on function public.start_mp_booking(text,date,time,text,integer,uuid,integer) to authenticated;

-- Add an early gateway branch to the existing guards; retain their legacy body verbatim.
-- The RPC creates a payment row before shortening the hold, as postgres with a real auth.uid.
do $migration$
declare fn text; def text; injection text;
begin
 foreach fn in array array['guard_booking_updates','review_booking'] loop
  def:=pg_get_functiondef(('public.'||fn||'()')::regprocedure);
  injection:=$code$begin
  if exists(select 1 from public.booking_payments p where p.booking_id=old.id) then
    if (select auth.role())='service_role' then return new; end if;
    if current_user='postgres' and (select auth.uid()) is null and new.status='cancelada' and old.intent_expires_at<=now() then return new; end if;
    if current_user='postgres' and new.status=old.status and new.payment_status=old.payment_status
       and new.intent_expires_at is distinct from old.intent_expires_at then return new; end if;
    if row(new.status,new.payment_status,new.total_cents,new.starts_at,new.ends_at,new.intent_expires_at,
       new.payment_provider,new.agreement_closed_at,new.payer_reference)
       is distinct from row(old.status,old.payment_status,old.total_cents,old.starts_at,old.ends_at,old.intent_expires_at,
       old.payment_provider,old.agreement_closed_at,old.payer_reference)
    then raise exception 'El pago electrónico solo se confirma con Mercado Pago'; end if;
  end if;
$code$;
  def:=regexp_replace(def,'\mbegin\M',injection,'i'); execute def;
 end loop;
end $migration$;

-- All financial state changes are atomic, service-only, and follow a provider GET.
create function public.mp_apply_payment(p_order_id uuid,p_payment jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.booking_payments%rowtype; b public.bookings%rowtype; v_status text; v_net integer; v_refund integer;
begin
 if (select auth.role())<>'service_role' then raise exception 'Acceso restringido'; end if;
 select * into p from public.booking_payments where id=p_order_id for update;
 if not found then raise exception 'Pago no encontrado'; end if;
 select * into b from public.bookings where id=p.booking_id for update;
 if p_payment->>'external_reference' is distinct from p.id::text or p_payment->>'collector_id' is distinct from p.collector_id
 or p_payment->>'currency_id' is distinct from 'MXN' or (p_payment->>'transaction_amount') is null or round((p_payment->>'transaction_amount')::numeric*100)<>p.total_cents
 or (p_payment->>'live_mode') is null or (p_payment->>'live_mode')::boolean=p.sandbox then raise exception 'El pago no corresponde a esta reserva'; end if;
 if p.payment_id is not null and p.payment_id<>p_payment->>'id' and p.status in ('approved','review','refunded','charged_back') then
  if p_payment->>'status' in ('pending','in_process','rejected','cancelled') then return '{"ok":true}'::jsonb; end if;
  update public.booking_payments set status='review',review_reason='duplicate_payment',updated_at=now() where id=p.id;
  return '{"review":true,"reason":"duplicate_payment"}'::jsonb;
 end if;
 if not (p_payment->>'payment_type_id'=any(p.payment_types)) or coalesce((p_payment->>'installments')::integer,1)<>1 then raise exception 'Medio de pago no autorizado'; end if;
 if p_payment->>'status'='approved' and (select coalesce(sum(round((f->>'amount')::numeric*100)),0) from jsonb_array_elements(coalesce(p_payment->'fee_details','[]'::jsonb)) f where f->>'type'='application_fee')<>p.marketplace_cents then raise exception 'La comisión no coincide'; end if;
 v_status:=p_payment->>'status'; v_net:=round((p_payment->'transaction_details'->>'net_received_amount')::numeric*100);
 v_refund:=coalesce(round((p_payment->>'transaction_amount_refunded')::numeric*100),0);
 -- Provider is canonical; a delayed pending notification must not undo approval.
 if v_status in ('refunded','charged_back') or v_refund>0 then
  update public.booking_payments set status=case when v_status='charged_back' then 'charged_back' when v_refund>=total_cents then 'refunded' else 'review' end,
   refunded_cents=v_refund,provider_status=v_status,actual_net_cents=v_net,updated_at=now() where id=p.id;
  if v_refund>=p.total_cents or v_status='charged_back' then update public.bookings set status='cancelada',payment_status='rechazado',rejection_reason='Pago reembolsado o contracargo. Contacta a Oficia.' where id=b.id; end if;
 elsif v_status='approved' then
  if v_net is null or v_net<>p.owner_net_cents or v_refund<>0 then
   update public.booking_payments set status='review',review_reason='net_mismatch',payment_id=p_payment->>'id',provider_status=v_status,actual_net_cents=v_net,net_difference_cents=v_net-owner_net_cents,updated_at=now() where id=p.id;
   return '{"review":true,"reason":"net_mismatch"}'::jsonb;
  end if;
  if p.status='approved' then return '{"ok":true}'::jsonb; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(b.space_id,0));
  if p.expires_at<=now() or b.status not in ('pendiente','aceptada_anfitrion') then
   update public.booking_payments set status='review',review_reason='late_payment',payment_id=p_payment->>'id',provider_status=v_status,updated_at=now() where id=p.id;
   return '{"review":true,"reason":"late_payment"}'::jsonb;
  end if;
  begin
   perform private.assert_booking_availability(b.space_id,b.local_date,b.local_time,b.starts_at,b.ends_at,b.unit,b.id);
  exception when raise_exception then
   update public.booking_payments set status='review',review_reason='availability_changed',payment_id=p_payment->>'id',provider_status=v_status,updated_at=now() where id=p.id;
   return '{"review":true,"reason":"availability_changed"}'::jsonb;
  end;
  update public.bookings set status='confirmada',payment_status='verificado',payer_reference=p_payment->>'id',
   intent_expires_at=null,agreement_closed_at=now(),payment_reviewed_at=now() where id=b.id;
  update public.booking_payments set status='approved',payment_id=p_payment->>'id',provider_status=v_status,actual_net_cents=v_net,
   net_difference_cents=0,paid_at=now(),updated_at=now() where id=p.id;
 elsif p.status in ('creating','pending','rejected','cancelled','expired') then
  update public.booking_payments set status=case when v_status='rejected' then 'rejected' when v_status='cancelled' then 'cancelled' else 'pending' end,
   payment_id=p_payment->>'id',provider_status=v_status,updated_at=now() where id=p.id;
 end if;
 return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.mp_apply_payment(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.mp_apply_payment(uuid,jsonb) to service_role;

-- Old app versions cannot silently create bank-transfer reservations after cutover.
create function private.require_mp_checkout() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if ((select enabled and (not sandbox_only or (select auth.uid())=any(test_clients)) from private.mp_settings where id) or new.payment_provider='mercado_pago') and coalesce(current_setting('oficia.mp_creation',true),'')<>'yes' then
  raise exception 'Actualiza Oficia para reservar con Mercado Pago';
 end if;
 return new;
end $$;
create trigger aa_require_mp_checkout before insert on public.bookings for each row execute function private.require_mp_checkout();

-- The original push worker/outbox is reused. Notifications contain no bank or card data.
create function private.notify_mp_payment() returns trigger language plpgsql security definer set search_path='' as $$
declare ops uuid;
begin
 if new.status is distinct from old.status then
  if new.status='pending' then
   perform public.enqueue_oficia_push('mp:'||new.id||':pending',new.client_id,'booking_updates','Completa tu reserva','Tu horario se confirma cuando Mercado Pago acredita el pago.',jsonb_build_object('screen','reservations','bookingId',new.booking_id));
  elsif new.status in ('rejected','review','refunded','charged_back') then
   perform public.enqueue_oficia_push('mp:'||new.id||':'||new.status,new.client_id,'booking_updates','Actualización de tu pago','Revisa los detalles de tu reserva en Oficia.',jsonb_build_object('screen','reservations','bookingId',new.booking_id));
   if new.status in ('review','refunded','charged_back') then
    for ops in select user_id from private.operations_users loop
     perform public.enqueue_oficia_push('mp:'||new.id||':'||new.status||':'||ops,ops,'booking_updates','Pago requiere seguimiento','Consulta la referencia y el estado en Operaciones.',jsonb_build_object('screen','operations','bookingId',new.booking_id));
    end loop;
   end if;
  end if;
 end if;
 return new;
end $$;
create trigger notify_mp_payment after update of status on public.booking_payments for each row execute function private.notify_mp_payment();
-- Realtime is used by client, owner and Operations to show canonical payment state.
alter publication supabase_realtime add table public.booking_payments;

revoke all on function private.require_mp_checkout(),private.notify_mp_payment() from public,anon,authenticated;

create function private.guard_mp_provider() returns trigger language plpgsql set search_path='' as $$
begin
 if new.payment_provider is distinct from old.payment_provider then raise exception 'El proveedor de pago de una reserva es inmutable'; end if;
 return new;
end $$;
revoke all on function private.guard_mp_provider() from public,anon,authenticated;
create trigger aa_guard_mp_provider before update on public.bookings for each row execute function private.guard_mp_provider();

do $notify$
declare def text;
begin
 def:=pg_get_functiondef('public.notify_booking_oficia()'::regprocedure);
 def:=replace(def, 'Operaciones autorizó la renta de ', 'Se confirmó la renta de ');
 def:=replace(def, 'La solicitud de ', 'La reserva de ');
 def:=replace(def, ' venció porque no se recibió el comprobante.', ' venció o su pago fue actualizado. Consulta los detalles.');
 execute def;
end $notify$;

-- Manual bookkeeping must never duplicate a provider-settled transaction.
do $manual$
declare def text;
begin
 def:=pg_get_functiondef('public.operations_record_external_payment(uuid,text,integer,text,text,date,text)'::regprocedure);
 def:=regexp_replace(def,'\mbegin\M',$guard$begin
 if exists(select 1 from public.bookings where id=p_booking_id and payment_provider='mercado_pago') then
  raise exception 'Esta reserva usa Mercado Pago; no admite movimientos externos manuales';
 end if;
$guard$,'i');
 execute def;
end $manual$;

create function public.mp_owner_metrics(p_period text) returns jsonb language sql stable security invoker set search_path='' as $$
 with bounds as (
  select (case p_period when 'day' then date_trunc('day',now() at time zone 'America/Chihuahua') when 'week' then date_trunc('week',now() at time zone 'America/Chihuahua') else date_trunc('month',now() at time zone 'America/Chihuahua') end) at time zone 'America/Chihuahua' as since
 ), settled as (
  select p.*,b.space_id,s.name from public.booking_payments p join public.bookings b on b.id=p.booking_id join public.spaces s on s.id=b.space_id
  where p.owner_id=(select auth.uid()) and p.status='approved' and p.refunded_cents=0 and p.actual_net_cents=p.owner_net_cents and p.paid_at>=(select since from bounds) and p.paid_at<=now()
 ) select jsonb_build_object('grossCents',coalesce(sum(total_cents),0),'feeCents',coalesce(sum(administration_cents),0),'netCents',coalesce(sum(owner_net_cents),0),'count',count(*),
 'bySpace',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (select space_id,name,sum(owner_net_cents) as net_cents,count(*) as count from settled group by space_id,name) x),
 'daily',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (select (paid_at at time zone 'America/Chihuahua')::date as day,sum(owner_net_cents) as net_cents from settled group by 1 order by 1) x)) from settled;
$$;
revoke all on function public.mp_owner_metrics(text) from public,anon;
grant execute on function public.mp_owner_metrics(text) to authenticated;

do $push$
declare fn text; def text;
begin
 foreach fn in array array['notify_booking_oficia','notify_booking_payment_progress_oficia'] loop
  def:=pg_get_functiondef(('public.'||fn||'()')::regprocedure);
  if fn='notify_booking_oficia' then
   def:=regexp_replace(def,'\mbegin\M',$branch$begin
   if tg_op='INSERT' and new.payment_provider='mercado_pago' then return new; end if;
$branch$,'i');
  else
   def:=regexp_replace(def,'\mbegin\M',$branch$begin
   if new.payment_provider='mercado_pago' then return new; end if;
$branch$,'i');
  end if;
  execute def;
 end loop;
end $push$;
