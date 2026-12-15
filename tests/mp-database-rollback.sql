-- Run AFTER the migration inside BEGIN ... ROLLBACK, never standalone.
do $$
declare client_id uuid; owner_id uuid;
begin
 select user_id into client_id from public.oficia_profiles where account_type='cliente' limit 1;
 select user_id into owner_id from public.oficia_profiles where account_type='anfitrion' and user_id<>client_id limit 1;
 if client_id is null or owner_id is null then raise exception 'Test requires existing client and host profiles'; end if;
 perform set_config('oficia.test_client',client_id::text,true);
 perform set_config('oficia.test_owner',owner_id::text,true);
 insert into public.spaces(id,host_id,name,area,city,category,capacity,description,privacy,amenities,image_url,gallery_urls,rate_hour_cents,rate_day_cents,rate_week_cents,is_demo,is_published,open_days,opens_at,closes_at)
 values('oficia-mp-rollback-test',owner_id,'Prueba transaccional','Prueba','Delicias','Oficina privada',2,'Prueba de integridad transaccional','Privado','{}','https://example.com/test.jpg','{}',10000,50000,200000,false,true,'{0,1,2,3,4,5,6}','08:00','20:00');
 insert into private.mp_connections(owner_id,collector_id,access_cipher,refresh_cipher,expires_at,sandbox,fee_rule)
 values(owner_id,'000-unit-test','test-only','test-only',now()+interval '1 day',true,'{"verified":true,"rateBps":350,"fixedCents":400,"taxBps":1600,"installments":1,"paymentTypes":["credit_card"],"validUntil":"2030-01-01T00:00:00Z"}');
end $$;
set local role authenticated;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('oficia.test_client'),'role','authenticated')::text,true);
do $$ begin
 if (public.mp_quote('oficia-mp-rollback-test','Hora',1)->>'ready')::boolean then raise exception 'FAILED: quote bypasses disabled gate'; end if;
 if exists(select 1 from public.booking_payments) then raise exception 'FAILED: quote created payment'; end if;
 begin
  perform public.start_mp_booking('oficia-mp-rollback-test',current_date+3,'10:00','Hora',1,gen_random_uuid(),10000);
  raise exception 'FAILED: checkout should be disabled';
 exception when others then if sqlerrm not like '%no están habilitados%' then raise; end if; end;
 if has_function_privilege('authenticated','public.mp_service(text,jsonb)','EXECUTE') then raise exception 'FAILED: token RPC exposed'; end if;
 if has_table_privilege('authenticated','public.booking_payments','INSERT') then raise exception 'FAILED: payments writable'; end if;
end $$;
reset role;
update private.mp_settings set enabled=true,test_clients=array[current_setting('oficia.test_client')::uuid];
set local role authenticated;
do $$
declare p public.booking_payments; again public.booking_payments; request_id uuid:=gen_random_uuid();
begin
 if not (public.mp_quote('oficia-mp-rollback-test','Hora',1)->>'ready')::boolean then raise exception 'FAILED: eligible quote not ready'; end if;
 if (public.mp_quote('oficia-mp-rollback-test','Hora',1)->>'totalCents')::integer<>10000 then raise exception 'FAILED: quote total mismatch'; end if;
 select * into p from public.start_mp_booking('oficia-mp-rollback-test',current_date+3,'10:00','Hora',1,request_id,10000);
 if p.owner_net_cents<>8000 or p.marketplace_cents<>1130 then raise exception 'FAILED: wrong split'; end if;
 select * into again from public.start_mp_booking('oficia-mp-rollback-test',current_date+3,'10:00','Hora',1,request_id,10000);
 if p.id<>again.id then raise exception 'FAILED: duplicate request'; end if;
 perform set_config('oficia.test_order',p.id::text,true);
 begin
  perform public.start_mp_booking('oficia-mp-rollback-test',current_date+3,'10:00','Hora',1,gen_random_uuid(),10000);
  raise exception 'FAILED: duplicate slot accepted';
 exception when others then if sqlerrm not like '%no está disponible%' then raise; end if; end;
 perform set_config('oficia.mp_creation','',true);
 begin
  insert into public.bookings(client_id,space_id,local_date,local_time,unit,quantity) values((select auth.uid()),'oficia-mp-rollback-test',current_date+4,'10:00','Hora',1);
  raise exception 'FAILED: legacy client bypass';
 exception when others then if sqlerrm not like '%Actualiza Oficia%' then raise; end if; end;
 begin
  update public.bookings set status='confirmada' where id=p.booking_id;
  if exists(select 1 from public.bookings where id=p.booking_id and status='confirmada') then raise exception 'FAILED: unpaid booking confirmed'; end if;
 exception when others then if sqlerrm not like '%solo se confirma%' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select public.mp_apply_payment(current_setting('oficia.test_order')::uuid,jsonb_build_object('id','000000001','external_reference',current_setting('oficia.test_order'),'collector_id','000-unit-test','currency_id','MXN','transaction_amount',100,'live_mode',false,'status','approved','payment_type_id','credit_card','installments',1,'fee_details',jsonb_build_array(jsonb_build_object('type','application_fee','amount',11.30)),'transaction_details',jsonb_build_object('net_received_amount',80)));
select public.mp_apply_payment(current_setting('oficia.test_order')::uuid,jsonb_build_object('id','000000001','external_reference',current_setting('oficia.test_order'),'collector_id','000-unit-test','currency_id','MXN','transaction_amount',100,'live_mode',false,'status','approved','payment_type_id','credit_card','installments',1,'fee_details',jsonb_build_array(jsonb_build_object('type','application_fee','amount',11.30)),'transaction_details',jsonb_build_object('net_received_amount',80)));
do $$ begin
 if not exists(select 1 from public.bookings b join public.booking_payments p on p.booking_id=b.id where p.id=current_setting('oficia.test_order')::uuid and b.status='confirmada' and b.payment_status='verificado' and p.status='approved' and b.owner_balance_estimate_cents=8000) then raise exception 'FAILED: paid booking not confirmed'; end if;
end $$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('oficia.test_owner'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare report jsonb; begin
 report:=public.mp_owner_metrics('month');
 if (report->>'netCents')::integer<>8000 or (report->>'count')::integer<>1 then raise exception 'FAILED: owner metrics'; end if;
end $$;
reset role;
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
-- Refunds remove authorization, and a delayed rejected attempt cannot overwrite them.
select public.mp_apply_payment(current_setting('oficia.test_order')::uuid,jsonb_build_object('id','000000001','external_reference',current_setting('oficia.test_order'),'collector_id','000-unit-test','currency_id','MXN','transaction_amount',100,'transaction_amount_refunded',100,'live_mode',false,'status','refunded','payment_type_id','credit_card','installments',1,'transaction_details',jsonb_build_object('net_received_amount',0)));
select public.mp_apply_payment(current_setting('oficia.test_order')::uuid,jsonb_build_object('id','000000001','external_reference',current_setting('oficia.test_order'),'collector_id','000-unit-test','currency_id','MXN','transaction_amount',100,'live_mode',false,'status','rejected','payment_type_id','credit_card','installments',1));
do $$ begin
 if not exists(select 1 from public.booking_payments where id=current_setting('oficia.test_order')::uuid and status='refunded') then raise exception 'FAILED: refund overwritten'; end if;
 if not exists(select 1 from public.bookings b join public.booking_payments p on p.booking_id=b.id where p.id=current_setting('oficia.test_order')::uuid and b.status='cancelada') then raise exception 'FAILED: refund did not cancel booking'; end if;
end $$;
reset role;
select 'Passed: disabled gate, permissions, split, idempotency, overlap, no bypass, verified confirmation, duplicate webhook, owner metrics, refund, out-of-order event' as verification;
