-- Demo org + test accounts for Step 1. Safe to re-run.
-- Login IDs: owner@counter.demo / 400400, cashier@counter.demo / 100100,
-- phone (603) 555-0101 / 101101 (cashier, logs in by phone).
create or replace function private.demo_user(p_id uuid, p_login_email text, p_pin text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
    p_login_email, extensions.crypt(p_pin, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')
  on conflict (id) do update set encrypted_password = excluded.encrypted_password;

  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (p_id::text, p_id, jsonb_build_object('sub', p_id::text, 'email', p_login_email, 'email_verified', true),
    'email', now(), now(), now())
  on conflict do nothing;
end $$;
revoke all on function private.demo_user from public, authenticated;

insert into public.orgs (id, name) values ('00000000-0000-4000-8000-000000000001', 'Demo Chain NH')
  on conflict (id) do nothing;

select private.demo_user('00000000-0000-4000-8000-0000000000a1', 'owner@counter.demo', '400400');
select private.demo_user('00000000-0000-4000-8000-0000000000a2', 'cashier@counter.demo', '100100');
select private.demo_user('00000000-0000-4000-8000-0000000000a3', '+16035550101@phone.counter.app', '101101');

insert into public.profiles (id, org_id, full_name, email, phone, role) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000001', 'Olivia Owner', 'owner@counter.demo', null, 'owner'),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-000000000001', 'Casey Cashier', 'cashier@counter.demo', null, 'cashier'),
  ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-000000000001', 'Pat Phone', null, '+16035550101', 'cashier')
on conflict (id) do nothing;
