-- Messages from the counter to the owner: "out of Marlboro Smooth", "ATM not working",
-- "Coke came", photos of business cards / job applications / invoices.
-- The cashier just types and sends. Tags are worked out by the app, for the owner only.

create table public.owner_messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id),
  store_id uuid not null references public.stores (id),
  author_id uuid not null references public.profiles (id),
  body text not null default '' check (length(body) <= 1000),
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 6),
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  seen_by uuid references public.profiles (id),
  check (length(trim(body)) > 0 or cardinality(photo_paths) > 0)
);
create index owner_messages_store_idx on public.owner_messages (store_id, created_at desc);
create index owner_messages_unseen_idx on public.owner_messages (org_id, created_at desc) where seen_at is null;
create index owner_messages_author_idx on public.owner_messages (author_id, created_at desc);

alter table public.owner_messages enable row level security;

-- Cashiers see only their own messages; owners/managers see their stores'.
create policy owner_messages_select on public.owner_messages for select to authenticated
  using (private.auth_active() and (author_id = auth.uid() or private.can_manage_store(store_id)));

-- Anyone working a store can send. Photos must live in that store's folder.
create policy owner_messages_insert on public.owner_messages for insert to authenticated
  with check (
    org_id = private.auth_org() and author_id = auth.uid() and private.can_access_store(store_id)
    and seen_at is null and seen_by is null
    and not exists (
      select 1 from unnest(photo_paths) p
      where split_part(p, '/', 1) <> org_id::text or split_part(p, '/', 2) <> store_id::text
    )
  );

revoke all on public.owner_messages from anon;

-- "Got it": owner/manager marks a message seen; the cashier sees a check.
create or replace function public.mark_message_seen(p_message uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_store uuid;
begin
  select store_id into v_store from public.owner_messages where id = p_message;
  if v_store is null or not private.can_manage_store(v_store) then
    raise exception 'Message not found';
  end if;
  update public.owner_messages
     set seen_at = coalesce(seen_at, now()), seen_by = coalesce(seen_by, auth.uid())
   where id = p_message;
end $$;
revoke all on function public.mark_message_seen(uuid) from public, anon;
grant execute on function public.mark_message_seen(uuid) to authenticated;

-- Photo storage: private bucket, path org/store/file.jpg -------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-photos', 'message-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy message_photos_read on storage.objects for select to authenticated
  using (
    bucket_id = 'message-photos'
    and (owner_id = auth.uid()::text or private.can_manage_store(((storage.foldername(name))[2])::uuid))
  );
create policy message_photos_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'message-photos'
    and (storage.foldername(name))[1] = private.auth_org()::text
    and private.can_access_store(((storage.foldername(name))[2])::uuid)
  );
