-- Demo bins, packs and carton brands. Run after 0003. Safe to re-run.
-- Derry #43: 40 bins ($30x1, $25x2, $20x4, $10x9, $5x9, $3x3, $2x7, $1x5).
-- The Dec 7 bins (1, 5, 8, 9, 11, 24, 25, 26, 33) start at the "last" numbers from the spec.
do $$
declare
  org uuid := '00000000-0000-4000-8000-000000000001';
  derry uuid := '00000000-0000-4000-8000-0000000005a1';
  dunb uuid := '00000000-0000-4000-8000-0000000005a2';
  b int; price int; size int; last int; bin_id uuid;
begin
  if exists (select 1 from public.bins where store_id = derry) then return; end if;

  for b in 1..40 loop
    price := case when b = 1 then 30 when b <= 3 then 25 when b <= 7 then 20 when b <= 16 then 10
                  when b <= 25 then 5 when b <= 28 then 3 when b <= 35 then 2 else 1 end;
    size := case price when 30 then 30 when 25 then 30 when 20 then 50 when 10 then 50
                       when 5 then 100 when 3 then 100 when 2 then 150 else 300 end;
    last := case b when 1 then 28 when 5 then 28 when 8 then 42 when 9 then 48 when 11 then 15
                   when 24 then 56 when 25 then 57 when 26 then 84 when 33 then 107
                   else greatest(5, size - 3 - (b * 7) % (size - 8)) end;
    insert into public.bins (org_id, store_id, bin_no) values (org, derry, b) returning id into bin_id;
    insert into public.packs (org_id, store_id, bin_id, game_name, price_cents, pack_size, start_ticket, last_counted_ticket)
    values (org, derry, bin_id, format('$%s Game %s', price, b), price * 100, size, size, last);
  end loop;

  for b in 1..20 loop
    price := case when b <= 2 then 20 when b <= 7 then 10 when b <= 12 then 5 when b <= 15 then 3 when b <= 18 then 2 else 1 end;
    size := case price when 20 then 50 when 10 then 50 when 5 then 100 when 3 then 100 when 2 then 150 else 300 end;
    insert into public.bins (org_id, store_id, bin_no) values (org, dunb, b) returning id into bin_id;
    insert into public.packs (org_id, store_id, bin_id, game_name, price_cents, pack_size, start_ticket, last_counted_ticket)
    values (org, dunb, bin_id, format('$%s Game %s', price, b), price * 100, size, size, greatest(5, size - 2 - (b * 11) % (size - 8)));
  end loop;

  insert into public.carton_brands (org_id, store_id, name, sort_order) values
    (org, derry, 'Marlboro', 1), (org, derry, 'Camel', 2),
    (org, dunb, 'Marlboro', 1), (org, dunb, 'Newport', 2);
end $$;
