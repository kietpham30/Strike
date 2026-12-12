-- Blacksite backend schema (Supabase / Postgres 15+).
-- Apply with: supabase db push   (or run in the SQL editor once)
-- The renderer uses only the anon key; RLS below is the security boundary.

create extension if not exists pgcrypto;

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  callsign text not null check (char_length(callsign) between 2 and 16),
  avatar_color text not null default '#7dffb2',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists profiles_callsign_key on public.profiles (lower(callsign));

alter table public.profiles enable row level security;
drop policy if exists "profiles are public" on public.profiles;
create policy "profiles are public" on public.profiles for select using (true);
drop policy if exists "profiles insert self" on public.profiles;
create policy "profiles insert self" on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "profiles update self" on public.profiles;
create policy "profiles update self" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- ---------- career stats ----------
create table if not exists public.player_stats (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  matches integer not null default 0,
  wins integer not null default 0,
  kills integer not null default 0,
  deaths integer not null default 0,
  headshots integer not null default 0,
  rounds_won integer not null default 0,
  play_seconds integer not null default 0,
  best_kills integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.player_stats enable row level security;
drop policy if exists "stats are public" on public.player_stats;
create policy "stats are public" on public.player_stats for select using (true);
drop policy if exists "stats insert self" on public.player_stats;
create policy "stats insert self" on public.player_stats for insert with check (auth.uid() = user_id);

-- ---------- match history ----------
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null check (mode in ('defusal', 'tdm', 'ffa', 'practice', 'custom')),
  map text not null,
  win boolean not null default false,
  score_a integer not null default 0,
  score_b integer not null default 0,
  kills integer not null default 0,
  deaths integer not null default 0,
  headshots integer not null default 0,
  duration_seconds integer not null default 0,
  best_kills integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists matches_user_created_idx on public.matches (user_id, created_at desc);

alter table public.matches enable row level security;
drop policy if exists "matches read own" on public.matches;
create policy "matches read own" on public.matches for select using (auth.uid() = user_id);
drop policy if exists "matches insert own" on public.matches;
create policy "matches insert own" on public.matches for insert with check (auth.uid() = user_id);

-- ---------- inventory ----------
create table if not exists public.inventory_items (
  id text primary key,
  name text not null,
  rarity text not null check (rarity in ('standard', 'field-tested', 'restricted', 'classified', 'covert')),
  color text not null,
  accent text not null
);

alter table public.inventory_items enable row level security;
drop policy if exists "items are public" on public.inventory_items;
create policy "items are public" on public.inventory_items for select using (true);

insert into public.inventory_items (id, name, rarity, color, accent) values
  ('standard', 'Standard Issue', 'standard', '#3b4046', '#6b7280'),
  ('sand', 'Desert Ash', 'field-tested', '#8a7a5c', '#d8c9a3'),
  ('jungle', 'Jungle Dagger', 'restricted', '#3f4f3a', '#9fb37a'),
  ('cobalt', 'Cobalt Circuit', 'classified', '#25406b', '#5aa9ff'),
  ('crimson', 'Crimson Protocol', 'covert', '#5a1f26', '#ff5a5a')
on conflict (id) do nothing;

create table if not exists public.player_inventory (
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_id text not null references public.inventory_items(id) on delete cascade,
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

alter table public.player_inventory enable row level security;
drop policy if exists "inventory read own" on public.player_inventory;
create policy "inventory read own" on public.player_inventory for select using (auth.uid() = user_id);
drop policy if exists "inventory insert own" on public.player_inventory;
create policy "inventory insert own" on public.player_inventory for insert with check (auth.uid() = user_id);

-- ---------- achievements ----------
create table if not exists public.achievements (
  id text primary key,
  name text not null,
  description text not null,
  secret boolean not null default false
);

alter table public.achievements enable row level security;
drop policy if exists "achievements are public" on public.achievements;
create policy "achievements are public" on public.achievements for select using (true);

insert into public.achievements (id, name, description) values
  ('first-blood', 'First Blood', 'Record your first elimination.'),
  ('headhunter', 'Headhunter', 'Reach 100 headshot eliminations.'),
  ('ace', 'Ace', 'Eliminate all five opponents in one round.'),
  ('defuser', 'Ordinary Disposal', 'Defuse a planted device.'),
  ('veteran', 'Veteran', 'Play 50 matches.')
on conflict (id) do nothing;

create table if not exists public.player_achievements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  achievement_id text not null references public.achievements(id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

alter table public.player_achievements enable row level security;
drop policy if exists "achievements read own" on public.player_achievements;
create policy "achievements read own" on public.player_achievements for select using (auth.uid() = user_id);

-- ---------- preferences ----------
create table if not exists public.player_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.player_preferences enable row level security;
drop policy if exists "preferences all own" on public.player_preferences;
create policy "preferences all own" on public.player_preferences for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------- friends ----------
create table if not exists public.friends (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'blocked')),
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

alter table public.friends enable row level security;
drop policy if exists "friends read own" on public.friends;
create policy "friends read own" on public.friends for select using (auth.uid() = user_id or auth.uid() = friend_id);
drop policy if exists "friends write own" on public.friends;
create policy "friends write own" on public.friends for insert with check (auth.uid() = user_id);
drop policy if exists "friends update own" on public.friends;
create policy "friends update own" on public.friends for update using (auth.uid() = friend_id or auth.uid() = user_id);

-- ---------- profile bootstrap on signup ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  desired text;
begin
  desired := coalesce(nullif(trim(new.raw_user_meta_data->>'callsign'), ''), 'OPERATIVE-' || substr(new.id::text, 1, 6));
  if exists (select 1 from public.profiles p where lower(p.callsign) = lower(desired)) then
    desired := desired || '-' || substr(new.id::text, 1, 4);
  end if;
  insert into public.profiles (id, callsign) values (new.id, left(desired, 16))
  on conflict (id) do nothing;
  insert into public.player_stats (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------- match stat folding ----------
create or replace function public.apply_match_stats(
  p_win boolean,
  p_kills integer,
  p_deaths integer,
  p_headshots integer,
  p_duration integer,
  p_best_kills integer
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  insert into public.player_stats (user_id, matches, wins, kills, deaths, headshots, play_seconds, best_kills, updated_at)
  values (auth.uid(), 1, case when p_win then 1 else 0 end, greatest(p_kills, 0), greatest(p_deaths, 0), greatest(p_headshots, 0), greatest(p_duration, 0), greatest(p_best_kills, 0), now())
  on conflict (user_id) do update set
    matches = public.player_stats.matches + 1,
    wins = public.player_stats.wins + case when p_win then 1 else 0 end,
    kills = public.player_stats.kills + greatest(p_kills, 0),
    deaths = public.player_stats.deaths + greatest(p_deaths, 0),
    headshots = public.player_stats.headshots + greatest(p_headshots, 0),
    play_seconds = public.player_stats.play_seconds + greatest(p_duration, 0),
    best_kills = greatest(public.player_stats.best_kills, greatest(p_best_kills, 0)),
    updated_at = now();
end;
$$;

-- ---------- leaderboard view ----------
create or replace view public.leaderboard
with (security_invoker = true)
as
select
  p.callsign,
  s.matches,
  s.wins,
  s.kills,
  s.deaths,
  round((s.kills::numeric / greatest(s.deaths, 1)), 2) as kd
from public.player_stats s
join public.profiles p on p.id = s.user_id
where s.matches > 0;

grant select on public.leaderboard to anon, authenticated;
grant execute on function public.apply_match_stats(boolean, integer, integer, integer, integer, integer) to authenticated;
