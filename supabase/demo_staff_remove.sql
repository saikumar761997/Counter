-- Removes the demo staff (D1-D4, P1-P4, M1-M4, B1-B4) and everything they did. Keeps Imrana's HR login.
do $$
declare ids uuid[];
begin
  select array_agg(id) into ids from public.profiles where email like 'zz.%@counter.demo'
    and org_id = '00000000-0000-4000-8000-000000000001';
  if ids is null then return; end if;
  delete from public.payouts where user_id = any(ids);
  delete from public.time_entries where user_id = any(ids);
  delete from public.shift_assignments where user_id = any(ids);
  delete from public.shift_changes where user_id = any(ids);
  delete from public.staff_leave where user_id = any(ids);
  delete from public.employee_pay where user_id = any(ids);
  delete from public.store_access where user_id = any(ids);
  delete from public.inbox_hidden where user_id = any(ids);
  delete from public.profiles where id = any(ids);
  delete from auth.identities where user_id = any(ids);
  delete from auth.users where id = any(ids);
end $$;
