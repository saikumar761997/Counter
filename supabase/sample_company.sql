-- Sample company for demos: "Granite Fuel (sample)", a separate org with 4 stores, 13 staff,
-- two weeks of closes, hours, pay rates, a weekly schedule and open requests. Everything is
-- dated from today, so re-run it on the day of a demo. It never touches any other org.
-- Re-running wipes and rebuilds the sample org's activity (people, stores and logins are kept).
-- Logins: demo@counter.demo / 202612 (owner), demo.cashier@counter.demo / 135790 (Jake, cashier),
--         demo.manager@counter.demo / 246824 (Maria, manager of Hooksett + Concord).
do $$
declare
  org uuid := '00000000-0000-4000-8000-00000000d001';
  st uuid[] := array['00000000-0000-4000-8000-00000000d5a1', '00000000-0000-4000-8000-00000000d5a2',
                     '00000000-0000-4000-8000-00000000d5a3', '00000000-0000-4000-8000-00000000d5a4']::uuid[];
  owner_id uuid := '00000000-0000-4000-8000-00000000d0a1';
  today date := (now() at time zone 'America/New_York')::date;
  d date; s int; b int; k int; n int; wd int;
  v_price int; v_size int; v_bin uuid; v_pack uuid; v_close uuid; v_prev timestamptz; v_sub timestamptz;
  v_who uuid; v_total bigint; v_sold int; v_last int; v_now int; v_tickets int; v_flagbins int[];
  v_in timestamptz; v_out timestamptz; v_shift record; v_drawer bigint; v_drops bigint;
  v_checks jsonb; v_cart record; v_rem int;
  prices int[] := array[30,25,20,20,10,10,10,10,5,5,5,5,5,3,3,2,2,2,1,1,10,5,5,2,1,20,10,5,3,2,1,1];
  names text[];
  bins_per_store int[] := array[32, 24, 24, 28];
begin
  perform setseed(0.42);
  perform set_config('counter.submitting', 'on', true);

  -- Org, logins, people ------------------------------------------------------------------
  insert into public.orgs (id, name, pay_period, pay_period_anchor)
  values (org, 'Granite Fuel (sample)', 'weekly', '2026-12-07')
  on conflict (id) do update set name = excluded.name, pay_period = 'weekly', pay_period_anchor = '2026-12-07';

  insert into public.stores (id, org_id, number, name, address, tolerance_cents, opens_at, open_alert_minutes) values
    (st[1], org, '12', 'Hooksett', '1 Main St, Hooksett, NH', 1000, '06:00', 120),
    (st[2], org, '18', 'Concord', '2 Loudon Rd, Concord, NH', 1000, '06:00', 120),
    (st[3], org, '21', 'Bedford', '3 Route 101, Bedford, NH', 1000, '06:00', 120),
    (st[4], org, '27', 'Manchester', '4 Elm St, Manchester, NH', 1000, '06:00', 120)
  on conflict (id) do nothing;

  create temp table demo_people (key text, id uuid, name text, login text, pin text, role public.app_role,
                                 home int, rate int, phone text, extra int[], manages int[]) on commit drop;
  insert into demo_people values
    ('owner', owner_id, 'Alex Morgan', 'demo@counter.demo', '202612', 'owner', 1, null, '6035550100', '{}', '{}'),
    ('maria', '00000000-0000-4000-8000-00000000d0b1', 'Maria Lopez', 'demo.manager@counter.demo', '246824', 'manager', 1, 1950, '6035550111', '{2}', '{1,2}'),
    ('kevin', '00000000-0000-4000-8000-00000000d0b2', 'Kevin Tran', 'zz.kevin@counter.demo', '864200', 'shift_lead', 2, 1700, '6035550112', '{1}', '{}'),
    ('priya', '00000000-0000-4000-8000-00000000d0b3', 'Priya Patel', 'zz.priya@counter.demo', '864201', 'cashier', 3, 1600, '6035550113', '{}', '{}'),
    ('jake',  '00000000-0000-4000-8000-00000000d0b4', 'Jake Miller', 'demo.cashier@counter.demo', '135790', 'cashier', 1, 1550, '6035550114', '{}', '{}'),
    ('aisha', '00000000-0000-4000-8000-00000000d0b5', 'Aisha Khan', 'zz.aisha@counter.demo', '864202', 'shift_lead', 4, 1750, '6035550115', '{3}', '{}'),
    ('tom',   '00000000-0000-4000-8000-00000000d0b6', 'Tom Brennan', 'zz.tom@counter.demo', '864203', 'cashier', 4, 1500, '6035550116', '{}', '{}'),
    ('sofia', '00000000-0000-4000-8000-00000000d0b7', 'Sofia Reyes', 'zz.sofia@counter.demo', '864204', 'cashier', 2, 1600, '6035550117', '{}', '{}'),
    ('derek', '00000000-0000-4000-8000-00000000d0b8', 'Derek Wong', 'zz.derek@counter.demo', '864205', 'cashier', 3, 1550, '6035550118', '{}', '{}'),
    ('nina',  '00000000-0000-4000-8000-00000000d0b9', 'Nina Shah', 'zz.nina@counter.demo', '864206', 'cashier', 1, 1500, '6035550119', '{2}', '{}'),
    ('luis',  '00000000-0000-4000-8000-00000000d0c1', 'Luis Ortiz', 'zz.luis@counter.demo', '864207', 'cashier', 4, 1550, '6035550120', '{2,3}', '{}'),
    ('emma',  '00000000-0000-4000-8000-00000000d0c2', 'Emma Clarke', 'zz.emma@counter.demo', '864208', 'cashier', 3, 1550, '6035550121', '{}', '{}'),
    ('omar',  '00000000-0000-4000-8000-00000000d0c3', 'Omar Haddad', 'zz.omar@counter.demo', '864209', 'cashier', 4, 1600, '6035550122', '{}', '{}'),
    ('ben',   '00000000-0000-4000-8000-00000000d0c4', 'Ben Carter', 'zz.ben@counter.demo', '864210', 'cashier', 2, 1500, '6035550123', '{}', '{}');

  for v_shift in select * from demo_people loop
    perform private.demo_user(v_shift.id, v_shift.login, v_shift.pin);
    insert into public.profiles (id, org_id, full_name, email, role, home_store_id, contact_phone)
    values (v_shift.id, org, v_shift.name, v_shift.login, v_shift.role, st[v_shift.home], v_shift.phone)
    on conflict (id) do update set full_name = excluded.full_name, role = excluded.role, active = true,
      home_store_id = excluded.home_store_id, contact_phone = excluded.contact_phone;
  end loop;
  -- Nina is the newest hire.
  update public.profiles set created_at = now() - interval '4 days' where id = '00000000-0000-4000-8000-00000000d0b9';

  -- Wipe the sample org's activity (only this org) ------------------------------------------
  delete from public.owner_message_replies where message_id in (select id from public.owner_messages where org_id = org);
  delete from public.owner_messages where org_id = org;
  delete from public.inbox_hidden where user_id in (select id from demo_people);
  delete from public.checklist_ticks where org_id = org;
  delete from public.checklist_tasks where org_id = org;
  delete from public.shift_notes where org_id = org;
  delete from public.flags where org_id = org;
  delete from public.close_participants where org_id = org;
  delete from public.close_photos where org_id = org;
  delete from public.safe_drops where org_id = org;
  delete from public.close_carton_counts where org_id = org;
  delete from public.close_bin_counts where org_id = org;
  delete from public.closes where org_id = org;
  delete from public.punch_fixes where org_id = org;
  delete from public.time_entries where org_id = org;
  delete from public.shift_changes where org_id = org;
  delete from public.shift_assignments where org_id = org;
  delete from public.staff_leave where org_id = org;
  delete from public.store_shifts where org_id = org;
  delete from public.employee_pay where org_id = org;
  delete from public.cover_grants where org_id = org;
  delete from public.packs where org_id = org;
  delete from public.bins where org_id = org;
  delete from public.carton_brands where org_id = org;
  delete from public.store_access where org_id = org;

  insert into public.store_access (org_id, user_id, store_id, kind)
  select org, p.id, st[x], 'allowed'::public.store_access_kind from demo_people p, unnest(p.extra) x
  union all
  select org, p.id, st[x], 'manages'::public.store_access_kind from demo_people p, unnest(p.manages) x;

  insert into public.employee_pay (user_id, org_id, hourly_rate_cents, updated_by)
  select id, org, rate, owner_id from demo_people where rate is not null;

  -- Schedule: opening 6a-2p and closing 2p-10p at every store --------------------------------
  create temp table demo_shifts (store int, kind text, id uuid) on commit drop;
  for s in 1..4 loop
    insert into public.store_shifts (org_id, store_id, name, starts_at, ends_at, needed, sort)
    values (org, st[s], 'Opening', '06:00', '14:00', 1, 0) returning id into v_bin;
    insert into demo_shifts values (s, 'O', v_bin);
    insert into public.store_shifts (org_id, store_id, name, starts_at, ends_at, needed, sort)
    values (org, st[s], 'Closing', '14:00', '22:00', 1, 1) returning id into v_bin;
    insert into demo_shifts values (s, 'C', v_bin);
  end loop;

  -- weekday 0 = Monday. Five days or fewer each; Maria picks up Saturday's close (her overtime).
  create temp table demo_roster (store int, kind text, who text, days int[]) on commit drop;
  insert into demo_roster values
    (1, 'O', 'maria', '{0,1,2,3,4}'), (1, 'O', 'nina', '{5,6}'),
    (1, 'C', 'jake', '{0,1,2,3,6}'), (1, 'C', 'nina', '{4}'), (1, 'C', 'maria', '{5}'),
    (2, 'O', 'kevin', '{0,1,2,3,4}'), (2, 'O', 'luis', '{5,6}'),
    (2, 'C', 'sofia', '{0,1,2,3,4}'), (2, 'C', 'ben', '{5,6}'),
    (3, 'O', 'priya', '{0,1,2,3,4}'), (3, 'O', 'derek', '{5,6}'),
    (3, 'C', 'emma', '{0,1,2,5,6}'), (3, 'C', 'derek', '{3,4}'),
    (4, 'O', 'aisha', '{0,1,2,3,4}'), (4, 'O', 'tom', '{5,6}'),
    (4, 'C', 'omar', '{0,1,2,5,6}'), (4, 'C', 'tom', '{3}'), (4, 'C', 'luis', '{4}');
  insert into public.shift_assignments (org_id, shift_id, user_id, weekday)
  select org, sh.id, p.id, x from demo_roster r
    join demo_shifts sh on sh.store = r.store and sh.kind = r.kind
    join demo_people p on p.key = r.who, unnest(r.days) x;

  -- Sofia is away Mon-Wed this week, so tonight's Concord close has nobody.
  insert into public.staff_leave (org_id, user_id, first_day, last_day, note, created_by)
  values (org, '00000000-0000-4000-8000-00000000d0b7', today, today + 2, 'Family trip', owner_id);

  -- Bins, packs, cartons ------------------------------------------------------------------
  for s in 1..4 loop
    for b in 1..bins_per_store[s] loop
      v_price := prices[b];
      v_size := case v_price when 1 then 300 when 2 then 150 when 3 then 100 when 5 then 100
                             when 10 then 50 when 20 then 50 else 30 end;
      names := case v_price
        when 30 then array['Gold Rush Deluxe'] when 25 then array['Platinum 7s','Mega Money']
        when 20 then array['Cash Blast','Diamond Dazzler'] when 10 then array['Lucky Stars','Winter Wins','Big Bucks','Ruby Red 10s','Cash Vault']
        when 5 then array['Hot Cash','Snowflake Bingo','Lucky Times 10','Wild Cherries','Crossword Gold','Tripler']
        when 3 then array['Crossword','Bingo Night'] when 2 then array['Lucky 7s','Double Doubler','Win It All']
        else array['Quick Cash','Lucky Penny','Ace Up'] end;
      insert into public.bins (org_id, store_id, bin_no, game_name, price_cents)
      values (org, st[s], b, names[1 + (b % array_length(names, 1))], v_price * 100) returning id into v_bin;
      -- Two bins sit empty, waiting for a new pack.
      continue when (s = 1 and b = 30) or (s = 4 and b = 12);
      insert into public.packs (org_id, store_id, bin_id, game_name, game_no, pack_no, price_cents, pack_size,
                                start_ticket, last_counted_ticket, activated_at, activated_by)
      values (org, st[s], v_bin, names[1 + (b % array_length(names, 1))], (100 + b * 7 + s)::text,
              lpad((floor(random() * 900000) + 100000)::text, 7, '0'), v_price * 100, v_size,
              v_size - 1, v_size - 1 - floor(random() * v_size * 0.1)::int, today - 20, owner_id);
    end loop;
    insert into public.carton_brands (org_id, store_id, name, sort_order) values
      (org, st[s], 'Marlboro Red', 1), (org, st[s], 'Marlboro Gold', 2), (org, st[s], 'Newport', 3), (org, st[s], 'Camel', 4);
  end loop;

  insert into public.checklist_tasks (org_id, kind, label, sort_order) values
    (org, 'opening', 'Count the till and match the starting balance', 1),
    (org, 'opening', 'Make coffee and fill cups and lids', 2),
    (org, 'opening', 'Walk the lot and pick up trash', 3),
    (org, 'closing', 'Lock the back door and set the alarm', 1),
    (org, 'closing', 'Empty and rinse coffee pots', 2),
    (org, 'closing', 'Restock the cigarette shelf', 3),
    (org, 'closing', 'Take out trash and recycling', 4);

  -- Hours: two weeks of history plus today's openers (done) and closers (on now) ----------------
  for k in reverse 14..0 loop
    d := today - k;
    wd := (extract(isodow from d)::int + 6) % 7;
    for v_shift in
      select r.store, r.kind, p.id as uid, p.key from demo_roster r join demo_people p on p.key = r.who
       where wd = any(r.days)
    loop
      continue when k = 0 and v_shift.key = 'sofia';             -- on leave today
      continue when k = 0 and v_shift.kind = 'C' and v_shift.store = 2;
      v_in := ((d + (case v_shift.kind when 'O' then time '05:55' else time '13:55' end)) at time zone 'America/New_York')
              + make_interval(mins => floor(random() * 9)::int);
      v_out := ((d + (case v_shift.kind when 'O' then time '13:50' else time '21:50' end)) at time zone 'America/New_York')
              + make_interval(mins => floor(random() * 11)::int);
      if v_out > now() then v_out := null; end if;
      continue when v_in > now();
      insert into public.time_entries (org_id, user_id, store_id, clock_in, clock_out, business_date)
      values (org, v_shift.uid, st[v_shift.store], v_in, v_out, d);
    end loop;
  end loop;
  -- Maria works six days (48h), so she shows overtime on Pay.
  -- Jake forgot to clock in on his last shift and added it himself: an FYI on the owner's Today.
  update public.time_entries
     set added_by_employee = true, edited_at = now() - interval '3 hours', edited_by = user_id, edit_minutes = 480
   where id = (select id from public.time_entries where org_id = org and user_id = '00000000-0000-4000-8000-00000000d0b4'
                 and business_date < today order by business_date desc limit 1);

  -- Closes: one per store per night for the last 14 nights ----------------------------------
  for s in 1..4 loop
    v_prev := ((today - 14) + time '06:00') at time zone 'America/New_York';
    for k in reverse 14..1 loop
      d := today - k;
      wd := (extract(isodow from d)::int + 6) % 7;
      select p.id into v_who from demo_roster r join demo_people p on p.key = r.who
       where r.store = s and r.kind = 'C' and wd = any(r.days) limit 1;
      v_sub := ((d + time '21:38') at time zone 'America/New_York') + make_interval(mins => floor(random() * 10)::int);
      v_close := gen_random_uuid();
      v_drawer := 15000 + floor(random() * 6000)::int;
      v_drops := (2 + floor(random() * 2)::int) * 50000 + floor(random() * 20000)::int;
      insert into public.closes (id, org_id, store_id, business_date, shift_started_at, status, current_step,
                                 started_by, counted_drawer_cents, change_safe_counts)
      values (v_close, org, st[s], d, v_prev, 'draft', 'review', v_who, v_drawer, '{}'::jsonb);
      insert into public.safe_drops (org_id, close_id, drop_time, amount_cents)
      values (org, v_close, time '17:30' + make_interval(mins => floor(random() * 60)::int), v_drops / 2),
             (org, v_close, time '21:15' + make_interval(mins => floor(random() * 30)::int), v_drops - v_drops / 2);

      v_total := 0; v_tickets := 0; v_flagbins := '{}';
      for v_cart in
        select bn.id as bin_id, bn.bin_no, p.id as pack_id, p.price_cents, p.last_counted_ticket
          from public.bins bn join public.packs p on p.bin_id = bn.id and p.status = 'active'
         where bn.store_id = st[s] order by bn.bin_no
      loop
        v_price := v_cart.price_cents / 100;
        v_sold := case v_price when 1 then 3 + floor(random() * 8) when 2 then 2 + floor(random() * 7)
                    when 3 then 1 + floor(random() * 5) when 5 then 1 + floor(random() * 5)
                    when 10 then floor(random() * 4) when 20 then floor(random() * 3) else floor(random() * 2) end;
        v_last := v_cart.last_counted_ticket;
        v_sold := least(v_sold, v_last);
        v_now := v_last - v_sold;
        -- Last night: Bedford bin 7 typed one higher, Hooksett bin 4 sold a lot more than usual.
        if k = 1 and s = 3 and v_cart.bin_no = 7 then v_now := v_last + 1; v_sold := 0; v_flagbins := v_flagbins || 7; end if;
        if k = 1 and s = 1 and v_cart.bin_no = 4 then v_sold := least(9, v_last); v_now := v_last - v_sold; v_flagbins := v_flagbins || 4; end if;
        insert into public.close_bin_counts (close_id, org_id, store_id, bin_id, bin_no, pack_id, price_cents,
                                             last_ticket, now_ticket, sold, amount_cents)
        values (v_close, org, st[s], v_cart.bin_id, v_cart.bin_no, v_cart.pack_id, v_cart.price_cents,
                v_last, v_now, v_sold, v_sold * v_cart.price_cents);
        if v_now <= v_last then update public.packs set last_counted_ticket = v_now where id = v_cart.pack_id; end if;
        v_total := v_total + v_sold * v_cart.price_cents;
        v_tickets := v_tickets + v_sold;
      end loop;

      -- Cartons drift down and get restocked every Monday; Concord runs low on Marlboro Gold.
      for v_cart in select id, name from public.carton_brands where store_id = st[s] order by sort_order loop
        v_rem := case when v_cart.name = 'Marlboro Gold' and s = 2 then greatest(2, 9 - (14 - k))
                      else 6 + ((k * 3 + s + length(v_cart.name)) % 9) end;
        insert into public.close_carton_counts (close_id, org_id, brand_id, brand_name, previous_count, remaining, sold)
        values (v_close, org, v_cart.id, v_cart.name, v_rem + 1, v_rem, 1);
      end loop;

      v_checks := jsonb_build_array(
        jsonb_build_object('key', 'scratch', 'label', 'Scratch tickets', 'status', case when cardinality(v_flagbins) > 0 then 'flag' else 'ok' end,
          'detail', format('%s sold · %s%s', v_tickets, to_char(v_total / 100.0, 'FM$999,990.00'),
                           case when cardinality(v_flagbins) > 0 then ' · check bin ' || array_to_string(v_flagbins, ' and ') else '' end)),
        jsonb_build_object('key', 'cash', 'label', 'Cash in drawer', 'status', 'ok', 'detail', 'Counted ' || to_char(v_drawer / 100.0, 'FM$999,990.00')),
        jsonb_build_object('key', 'safe_drops', 'label', 'Safe drops', 'status', 'ok', 'detail', '2 drops, ' || to_char(v_drops / 100.0, 'FM$999,990.00')),
        jsonb_build_object('key', 'cartons', 'label', 'Cartons', 'status', 'ok', 'detail', 'All counted'));
      update public.closes
         set status = 'submitted', submitted_at = v_sub, submitted_by = v_who,
             counted_scratch_cents = v_total, lottery_over_short_cents = null, cash_over_short_cents = null, balanced = true,
             result = jsonb_build_object('headline', 'Scratch sold ' || to_char(v_total / 100.0, 'FM$999,990.00'), 'balanced', true,
               'checks', v_checks, 'recheck_bins', '[]'::jsonb, 'counted_scratch_cents', v_total, 'expected_drawer_cents', v_drawer,
               'safe_drops_total_cents', v_drops, 'lottery_over_short_cents', null, 'cash_over_short_cents', null)
       where id = v_close;
      insert into public.close_participants (close_id, org_id, user_id, submitted) values (v_close, org, v_who, true);

      if k = 1 and s = 3 then
        insert into public.flags (org_id, store_id, close_id, bin_no, kind, severity, message)
        select org, st[s], v_close, 7, 'bin_went_up', 'alert',
               format('Bin 7: number went up (%s → %s). Recount or activate new pack.', last_ticket, now_ticket)
          from public.close_bin_counts where close_id = v_close and bin_no = 7;
      end if;
      if k = 1 and s = 1 then
        insert into public.flags (org_id, store_id, close_id, bin_no, kind, severity, message)
        values (org, st[s], v_close, 4, 'bin_unusual', 'warning', 'Bin 4: 9 tickets sold, more than 3× its usual (about 1). Recount to be sure.');
      end if;
      if k = 6 and s = 4 then
        insert into public.flags (org_id, store_id, close_id, bin_no, kind, severity, message, status, resolved_by, resolved_at, resolution_note)
        values (org, st[s], v_close, 9, 'bin_went_up', 'alert', 'Bin 9: number went up (41 → 44). Recount or activate new pack.',
                'resolved', '00000000-0000-4000-8000-00000000d0b1', v_sub + interval '11 hours', 'Recounted in the morning, it was 38. Typo.');
      end if;
      v_prev := v_sub;
    end loop;
  end loop;

  -- Requests from the counter ------------------------------------------------------------------
  insert into public.owner_messages (org_id, store_id, author_id, body, tags, created_at, seen_at, seen_by, done_at, done_by) values
    (org, st[2], '00000000-0000-4000-8000-00000000d0b2', 'Out of Marlboro Gold shorts, 2 cartons left', '{stock}', now() - interval '3 hours', null, null, null, null),
    (org, st[4], '00000000-0000-4000-8000-00000000d0b5', 'Coffee machine leaking again, put a towel under it', '{broken}', now() - interval '5 hours', now() - interval '4 hours', owner_id, null, null),
    (org, st[3], '00000000-0000-4000-8000-00000000d0b3', 'Pepsi delivery came 3 cases short, driver signed for it', '{delivery}', now() - interval '26 hours', null, null, null, null),
    (org, st[1], '00000000-0000-4000-8000-00000000d0b4', 'Need more $1 lottery rolls for bin 19', '{stock}', now() - interval '2 days', now() - interval '2 days', owner_id, now() - interval '40 hours', owner_id);

  insert into public.shift_notes (org_id, store_id, author_id, body, created_at) values
    (org, st[1], '00000000-0000-4000-8000-00000000d0b4', 'Ice cream freezer is making a noise, keep an eye on it', now() - interval '20 hours'),
    (org, st[3], '00000000-0000-4000-8000-00000000d0b8', 'New pack of Cash Blast is in the back office', now() - interval '18 hours');

  perform set_config('counter.submitting', 'off', true);
end $$;
