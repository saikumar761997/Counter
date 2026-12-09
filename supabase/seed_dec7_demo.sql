-- Dec 7 demo: puts Derry #43 in the state of the paper sheet, with 10 earlier closes so
-- bin 25 (7 sold, usually ~2) is flagged unusual. Also adds starter checklists.
-- Run after bootstrap_demo*.sql and migrations 0001-0006. Safe to re-run (skips if done).
do $$
declare
  org uuid := '00000000-0000-4000-8000-000000000001';
  derry uuid := '00000000-0000-4000-8000-0000000005a1';
  casey uuid := '00000000-0000-4000-8000-0000000000a2';
  lee uuid := '00000000-0000-4000-8000-0000000000a5';
  -- Next ticket to sell going into the Dec 7 shift (the "last" column of the sheet + filler bins).
  last_map jsonb := '{"1":28,"5":28,"8":42,"9":48,"11":15,"24":56,"25":57,"26":84,"33":107,
                      "10":40,"12":33,"17":60,"18":71,"27":55,"28":62,"29":120,"30":98,"31":77,
                      "36":250,"37":180,"38":210}';
  normal int[] := array[3,2,4,3,3,2,3,4,3,3];
  bin25 int[] := array[2,1,3,2,2,1,2,3,2,2];
  k int; j int; d date; v_close uuid; v_prev timestamptz; v_sub timestamptz; v_who uuid;
  b record; hist int[]; later int; v_now int; v_total bigint;
begin
  if exists (select 1 from public.closes where store_id = derry and status = 'submitted') then
    raise notice 'Derry already has closes; skipping history';
  else
    -- Packs need to have been in their bins before the history starts.
    update public.packs set activated_at = '2026-11-20 12:00-05' where store_id = derry and status = 'active';
    update public.packs p set last_counted_ticket = (last_map ->> bn.bin_no::text)::int
      from public.bins bn
     where bn.id = p.bin_id and p.store_id = derry and p.status = 'active' and last_map ? bn.bin_no::text;

    for k in 1..10 loop
      d := date '2026-11-27' + k;                      -- Nov 28 .. Dec 7 (all before "today")
      v_sub := (d::text || ' 23:15')::timestamp at time zone 'America/New_York';
      v_prev := coalesce(v_prev, (d::text || ' 15:00')::timestamp at time zone 'America/New_York');
      v_who := case when k % 2 = 0 then casey else lee end;
      v_close := gen_random_uuid();
      insert into public.closes (id, org_id, store_id, business_date, shift_started_at, status, current_step,
                                 started_by, note)
      values (v_close, org, derry, d, v_prev, 'draft', 'review', v_who, null);
      v_total := 0;
      for b in
        select bn.id as bin_id, bn.bin_no, p.id as pack_id, p.price_cents, p.last_counted_ticket
          from public.bins bn join public.packs p on p.bin_id = bn.id and p.status = 'active'
         where bn.store_id = derry
      loop
        hist := case when b.bin_no = 25 then bin25 else normal end;
        later := 0;
        for j in k + 1..10 loop later := later + hist[j]; end loop;
        v_now := b.last_counted_ticket + later;
        insert into public.close_bin_counts (close_id, org_id, store_id, bin_id, bin_no, pack_id, price_cents,
                                             last_ticket, now_ticket, sold, amount_cents)
        values (v_close, org, derry, b.bin_id, b.bin_no, b.pack_id, b.price_cents,
                v_now + hist[k], v_now, hist[k], hist[k] * b.price_cents);
        v_total := v_total + hist[k] * b.price_cents;
      end loop;
      insert into public.close_carton_counts (close_id, org_id, brand_id, brand_name, previous_count, remaining, sold)
      select v_close, org, cb.id, cb.name, 1, 1, 0 from public.carton_brands cb where cb.store_id = derry and cb.active;
      insert into public.time_entries (org_id, user_id, store_id, clock_in, clock_out, business_date)
      values (org, v_who, derry, (d::text || ' 15:00')::timestamp at time zone 'America/New_York', v_sub, d);
      update public.closes
         set status = 'submitted', submitted_at = v_sub, submitted_by = v_who,
             counted_scratch_cents = v_total, lottery_over_short_cents = 0, cash_over_short_cents = 0,
             balanced = true,
             result = jsonb_build_object('headline', 'Clean shift ✓', 'balanced', true, 'checks', '[]'::jsonb,
                                         'recheck_bins', '[]'::jsonb, 'expected_drawer_cents', 0,
                                         'counted_scratch_cents', v_total)
       where id = v_close;
      v_prev := v_sub;
    end loop;
  end if;

  if not exists (select 1 from public.checklist_tasks where org_id = org) then
    insert into public.checklist_tasks (org_id, kind, label, sort_order) values
      (org, 'opening', 'Count the till and match the starting balance', 1),
      (org, 'opening', 'Check the coffee station and fill cups/lids', 2),
      (org, 'opening', 'Walk the lot and pick up trash', 3),
      (org, 'closing', 'Lock the back door and check the alarm panel', 1),
      (org, 'closing', 'Empty and rinse coffee pots', 2),
      (org, 'closing', 'Restock cigarette shelf from the back', 3),
      (org, 'closing', 'Take out trash and recycling', 4);
  end if;
end $$;
