-- A bin can hold the game it carries (name + ticket price) before any pack is started,
-- so a store can be set up from a photo of its case. The New pack form starts from it.
alter table public.bins add column game_name text check (game_name is null or length(trim(game_name)) between 1 and 80);
alter table public.bins add column price_cents bigint check (price_cents is null or price_cents between 100 and 10000);
