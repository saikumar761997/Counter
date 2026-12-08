-- Demo stores and people for Step 2. Run after 0002. Safe to re-run.
-- New logins: manager@counter.demo / 300300, lead@counter.demo / 200200.
insert into public.stores (id, org_id, number, name, address, tolerance_cents) values
  ('00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-000000000001', '43', 'Derry', 'Derry, NH', 1000),
  ('00000000-0000-4000-8000-0000000005a2', '00000000-0000-4000-8000-000000000001', '51', 'Dunbarton', 'Dunbarton, NH', 1000)
on conflict (id) do nothing;

select private.demo_user('00000000-0000-4000-8000-0000000000a4', 'manager@counter.demo', '300300');
select private.demo_user('00000000-0000-4000-8000-0000000000a5', 'lead@counter.demo', '200200');

insert into public.profiles (id, org_id, full_name, email, role, home_store_id) values
  ('00000000-0000-4000-8000-0000000000a4', '00000000-0000-4000-8000-000000000001', 'Morgan Manager', 'manager@counter.demo', 'manager', '00000000-0000-4000-8000-0000000005a1'),
  ('00000000-0000-4000-8000-0000000000a5', '00000000-0000-4000-8000-000000000001', 'Lee Lead', 'lead@counter.demo', 'shift_lead', '00000000-0000-4000-8000-0000000005a1')
on conflict (id) do nothing;

update public.profiles set home_store_id = '00000000-0000-4000-8000-0000000005a1'
  where id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2');
update public.profiles set home_store_id = '00000000-0000-4000-8000-0000000005a2'
  where id = '00000000-0000-4000-8000-0000000000a3';

insert into public.store_access (org_id, user_id, store_id, kind) values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000a4', '00000000-0000-4000-8000-0000000005a1', 'manages')
on conflict do nothing;
