-- Pack barcodes (game + pack number) so a scanned ticket finds its own bin,
-- and a way for shift leads to fix a pack's name or price. No drops.

alter table public.packs add column if not exists pack_no text;
create index if not exists packs_code_idx on public.packs (store_id, game_no, pack_no) where status = 'active';

-- Fix a typo in a pack's game name or price. Shift lead and up. The audit trigger logs it.
create or replace function public.fix_pack(p_pack uuid, p_game_name text, p_price_cents bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.packs;
begin
  select * into p from public.packs where id = p_pack;
  if p.id is null or not private.can_access_store(p.store_id)
     or private.auth_role()::text not in ('shift_lead', 'manager', 'owner') then
    raise exception 'Only a shift lead, manager or owner can fix a pack';
  end if;
  if coalesce(trim(p_game_name), '') = '' then raise exception 'Enter the game name'; end if;
  if p_price_cents is null or p_price_cents <= 0 or p_price_cents > 100000 then raise exception 'Pick the ticket price'; end if;
  update public.packs set game_name = trim(p_game_name), price_cents = p_price_cents where id = p_pack;
  -- Open closes copied the price when they started; keep them in step.
  update public.close_bin_counts c set price_cents = p_price_cents
    from public.closes cl
    where c.pack_id = p_pack and cl.id = c.close_id and cl.status = 'draft';
end $$;
revoke all on function public.fix_pack(uuid, text, bigint) from public;
grant execute on function public.fix_pack(uuid, text, bigint) to authenticated;

-- Remember a pack's barcode the first time a ticket from it is scanned in its bin.
-- Returns 'saved', 'same', or 'other_game' (ticket doesn't belong to this pack).
create or replace function public.set_pack_code(p_pack uuid, p_game_no text, p_pack_no text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p public.packs;
begin
  select * into p from public.packs where id = p_pack;
  if p.id is null or not private.can_access_store(p.store_id) then raise exception 'You don''t have access to that store'; end if;
  if p_game_no !~ '^\d{3,5}$' or p_pack_no !~ '^\d{4,8}$' then raise exception 'That barcode isn''t a ticket'; end if;
  if (p.game_no is not null and p.game_no <> p_game_no) or (p.pack_no is not null and p.pack_no <> p_pack_no) then
    return 'other_game';
  end if;
  if p.game_no = p_game_no and p.pack_no = p_pack_no then return 'same'; end if;
  update public.packs set game_no = p_game_no, pack_no = p_pack_no where id = p_pack;
  return 'saved';
end $$;
revoke all on function public.set_pack_code(uuid, text, text) from public;
grant execute on function public.set_pack_code(uuid, text, text) to authenticated;
