-- Quote is read-only: it never holds a slot or creates a payment.
create function public.mp_quote(p_space_id text,p_unit text,p_quantity integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.spaces%rowtype; c private.mp_connections%rowtype; cfg private.mp_settings%rowtype;
 v_total integer; v_gross integer; v_base integer; v_fee integer; v_reason text;
begin
 if (select auth.uid()) is null then raise exception 'Inicia sesión para cotizar'; end if;
 if not exists(select 1 from public.oficia_profiles where user_id=(select auth.uid()) and account_type='cliente') then raise exception 'Usa tu perfil de cliente para reservar'; end if;
 select * into s from public.spaces where id=p_space_id and is_published and not is_demo;
 if not found or s.host_id is null then raise exception 'Este espacio no está disponible para reservar'; end if;
 if s.host_id=(select auth.uid()) then raise exception 'Elige el espacio de otro anfitrión'; end if;
 if p_quantity is null or p_quantity<1 or p_quantity>(case p_unit when 'Hora' then 12 when 'Día' then 14 when 'Semana' then 4 else 0 end) then raise exception 'Duración no válida'; end if;
 v_total:=p_quantity*(case p_unit when 'Hora' then s.rate_hour_cents when 'Día' then s.rate_day_cents when 'Semana' then s.rate_week_cents end);
 select * into cfg from private.mp_settings where id;
 select * into c from private.mp_connections where owner_id=s.host_id and active;
 if not coalesce(cfg.enabled and (not cfg.sandbox_only or (select auth.uid())=any(cfg.test_clients)),false) then v_reason:='Los pagos electrónicos están en preparación. No se realizará ningún cargo.';
 elsif c.owner_id is null then v_reason:='El anfitrión aún no habilita sus cobros electrónicos.';
 elsif cfg.sandbox_only and not c.sandbox then v_reason:='Este espacio aún no está habilitado para pagos de prueba.';
 elsif coalesce((c.fee_rule->>'verified')::boolean,false)=false or coalesce((c.fee_rule->>'validUntil')::timestamptz<=now(),true) then v_reason:='El anfitrión aún no tiene una tarifa de cobro verificada.';
 else
  if not (coalesce(c.fee_rule->>'rateBps','')~'^\d+$' and coalesce(c.fee_rule->>'fixedCents','')~'^\d+$' and coalesce(c.fee_rule->>'taxBps','')~'^\d+$')
    or coalesce(c.fee_rule->>'installments','')<>'1' or jsonb_typeof(c.fee_rule->'paymentTypes') is distinct from 'array' then raise exception 'La tarifa de cobro necesita revisión'; end if;
  if jsonb_array_length(c.fee_rule->'paymentTypes')=0 or exists(select 1 from jsonb_array_elements_text(c.fee_rule->'paymentTypes') x where x not in ('credit_card','debit_card','prepaid_card','account_money')) then raise exception 'Medio de pago no autorizado'; end if;
  v_gross:=round(v_total*0.20);v_base:=round(v_total*(c.fee_rule->>'rateBps')::numeric/10000)+(c.fee_rule->>'fixedCents')::integer;
  v_fee:=v_base+round(v_base*(c.fee_rule->>'taxBps')::numeric/10000);
  if v_fee>v_gross then v_reason:='El costo de pago necesita revisión antes de reservar.'; end if;
 end if;
 return jsonb_build_object('ready',v_reason is null,'reason',v_reason,'totalCents',v_total,'currency','MXN','sandbox',c.sandbox,'ownerNetCents',v_total-round(v_total*0.20)::integer);
end $$;
revoke all on function public.mp_quote(text,text,integer) from public,anon;
grant execute on function public.mp_quote(text,text,integer) to authenticated;
