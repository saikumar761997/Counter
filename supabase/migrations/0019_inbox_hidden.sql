-- Owner inbox (2026-12-10): swipe a card right to hide it, left to see it again tomorrow.
-- One row per person and card; a card's key includes what it's about (close id, day, ...),
-- so a new problem always shows up even if an older one like it was hidden.
create table if not exists public.inbox_hidden (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  item_key text not null check (length(item_key) <= 200),
  until timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (user_id, item_key)
);
alter table public.inbox_hidden enable row level security;
create policy inbox_hidden_own on public.inbox_hidden
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.inbox_hidden to authenticated;
