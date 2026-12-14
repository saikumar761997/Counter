-- Demo staff in the real company, for showing Counter: D1-D4 (Derry), P1-P4 (Pages),
-- M1-M4 (Heavens gas mamoth), B1-B4 (Heavens bedford), plus an HR login for Imrana.
-- Fills every opening (6a-2p) and closing (2p-10p) slot Kumar isn't already on, with two weeks
-- of hours dated from today, pay rates and check/cash. No closes, bins or packs are touched.
-- Run after migration 0022. Re-run any day to refresh the hours; remove with demo_staff_remove.sql.
-- Logins: hr@counter.demo / 515151 (Imrana, HR). Demo staff: zz.d1@counter.demo ... / 864100.
do $$
declare
  org uuid := '00000000-0000-4000-8000-000000000001';
  st uuid[] := array['00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-0000000005a2',
                     '10899e89-378d-4fb9-9ab7-4b9c9cd5c651', '7d7d18f1-bedd-45b7-8ff2-169b537e193a']::uuid[];
  letters text[] := array['D', 'P', 'M', 'B'];
  owner_id uuid := '00000000-0000-4000-8000-0000000000a1';
  hr_id uuid := '00000000-0000-4000-8000-00000000e0a1';
  today date := (now() at time zone 'America/New_York')::date;
  s int; i int; k int; d date; wd int; v_id uuid; v_shift uuid; v_in timestamptz; v_out timestamptz; r record;
begin
  perform setseed(0.17);

  -- Imrana, HR.
  perform private.demo_user(hr_id, 'hr@counter.demo', '515151');
  insert into public.profiles (id, org_id, full_name, email, role, home_store_id)
  values (hr_id, org, 'Imrana', 'hr@counter.demo', 'hr', st[1])
  on conflict (id) do update set role = 'hr', active = true;

  create temp table demo_staff (id uuid, store int, n int, name text) on commit drop;
  for s in 1..4 loop
    for i in 1..4 loop
      v_id := ('00000000-0000-4000-8000-0000000e' || to_char(s, 'FM0') || to_char(i, 'FM000'))::uuid;
      insert into demo_staff values (v_id, s, i, letters[s] || i);
      perform private.demo_user(v_id, 'zz.' || lower(letters[s]) || i || '@counter.demo', '864100');
      insert into public.profiles (id, org_id, full_name, email, role, home_store_id, contact_phone)
      values (v_id, org, letters[s] || i, 'zz.' || lower(letters[s]) || i || '@counter.demo',
              (case when i = 1 then 'shift_lead' else 'cashier' end)::public.app_role, st[s], '+1603555' || to_char(200 + s * 10 + i, 'FM0000'))
      on conflict (id) do update set active = true, full_name = excluded.full_name;
    end loop;
  end loop;

  -- Refresh: clear the demo staff's activity only.
  delete from public.payouts where user_id in (select id from demo_staff);
  delete from public.time_entries where user_id in (select id from demo_staff);
  delete from public.shift_assignments where user_id in (select id from demo_staff);
  delete from public.shift_changes where user_id in (select id from demo_staff);
  delete from public.staff_leave where user_id in (select id from demo_staff);

  -- Pay: shift leads $17, others $15-16. Leads and closers by check, weekend people in cash.
  insert into public.employee_pay (user_id, org_id, hourly_rate_cents, pay_method, updated_by)
  select id, org, case n when 1 then 1700 when 2 then 1600 else 1500 + (store % 2) * 50 end,
         case when n <= 2 then 'check' else 'cash' end, owner_id
    from demo_staff
  on conflict (user_id) do update set hourly_rate_cents = excluded.hourly_rate_cents, pay_method = excluded.pay_method;

  -- Weekly schedule: X1 opens Mon-Fri, X2 closes Mon-Fri, X3 opens weekends, X4 closes weekends.
  -- Slots Kumar already has stay his.
  for r in
    select ds.id as uid, ds.store, ss.id as shift_id, x as weekday
      from demo_staff ds
      join public.store_shifts ss on ss.store_id = st[ds.store] and ss.active
        and ss.name = case when ds.n in (1, 3) then 'Opening' else 'Closing' end
      cross join lateral unnest(case when ds.n <= 2 then array[0,1,2,3,4] else array[5,6] end) x
  loop
    continue when exists (select 1 from public.shift_assignments a where a.shift_id = r.shift_id and a.weekday = r.weekday);
    insert into public.shift_assignments (org_id, shift_id, user_id, weekday) values (org, r.shift_id, r.uid, r.weekday);
  end loop;

  -- M2 is off today and tomorrow, so tonight's Mammoth close needs someone.
  insert into public.staff_leave (org_id, user_id, first_day, last_day, note, created_by)
  select org, id, today, today + 1, 'Family visit', owner_id from demo_staff where store = 3 and n = 2;

  -- Hours for the last 14 days and today, following the schedule.
  for k in reverse 14..0 loop
    d := today - k;
    wd := (extract(isodow from d)::int + 6) % 7;
    for r in
      select a.user_id, ss.store_id, ss.starts_at, ss.ends_at
        from public.shift_assignments a
        join public.store_shifts ss on ss.id = a.shift_id
        join demo_staff ds on ds.id = a.user_id
       where a.weekday = wd
    loop
      continue when exists (select 1 from public.staff_leave l where l.user_id = r.user_id and d between l.first_day and l.last_day);
      v_in := ((d + r.starts_at) at time zone 'America/New_York') - interval '5 minutes' + make_interval(mins => floor(random() * 9)::int);
      v_out := ((d + r.ends_at) at time zone 'America/New_York') - interval '10 minutes' + make_interval(mins => floor(random() * 12)::int);
      continue when v_in > now();
      if v_out > now() then v_out := null; end if;
      insert into public.time_entries (org_id, user_id, store_id, clock_in, clock_out, business_date)
      values (org, r.user_id, r.store_id, v_in, v_out, d);
    end loop;
  end loop;

  -- D2 forgot to clock in on their last shift and added it themselves: an FYI on Today.
  update public.time_entries
     set added_by_employee = true, edited_at = now() - interval '3 hours', edited_by = user_id, edit_minutes = 480
   where id = (select t.id from public.time_entries t join demo_staff ds on ds.id = t.user_id
                where ds.store = 1 and ds.n = 2 and t.business_date < today and t.clock_out is not null
                order by t.business_date desc limit 1);
end $$;
