create or replace function private.booking_host_contact(p_booking_id uuid)
returns table(display_name text, avatar_url text) language sql stable security definer set search_path='' as $$
 select coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name',''),'Anfitrión Oficia'),
 coalesce(nullif(u.raw_user_meta_data->>'avatar_url',''),nullif(u.raw_user_meta_data->>'picture',''))
 from public.bookings b join public.spaces s on s.id=b.space_id join auth.users u on u.id=s.host_id
 where b.id=p_booking_id and b.client_id=(select auth.uid()) and b.status='confirmada' and not s.is_demo;
$$;
revoke all on function private.booking_host_contact(uuid) from public,anon;
grant execute on function private.booking_host_contact(uuid) to authenticated;
create or replace function public.booking_host_contact(p_booking_id uuid)
returns table(display_name text,avatar_url text) language sql stable security invoker set search_path='' as $$
 select * from private.booking_host_contact(p_booking_id);
$$;
revoke all on function public.booking_host_contact(uuid) from public,anon;
grant execute on function public.booking_host_contact(uuid) to authenticated;
