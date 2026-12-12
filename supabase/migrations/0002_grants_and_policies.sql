-- Explicit privileges for the anon/authenticated roles.
--
-- Supabase normally installs default privileges on tables created from the
-- SQL editor. Projects that were provisioned differently can end up with RLS
-- policies but no table grants, which makes every PostgREST call fail with
-- 42501 "permission denied" even for signed-in users.
--
-- Safe to run multiple times. Apply after 0001_init.sql.

grant usage on schema public to anon, authenticated;

-- profiles: public callsign lookup, writes limited to the owner (RLS).
grant select on public.profiles to anon, authenticated;
grant insert, update on public.profiles to authenticated;

-- player_stats: public leaderboard read, owner insert/update.
grant select on public.player_stats to anon, authenticated;
grant insert, update on public.player_stats to authenticated;

-- apply_match_stats() runs as the caller, so the upsert needs an UPDATE
-- policy in addition to the existing INSERT policy.
drop policy if exists "stats update self" on public.player_stats;
create policy "stats update self" on public.player_stats
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- match history: owners only (RLS).
grant select, insert on public.matches to authenticated;

-- inventory / achievements: catalogue is public, ownership tables are private.
grant select on public.inventory_items to anon, authenticated;
grant select, insert on public.player_inventory to authenticated;
grant select on public.achievements to anon, authenticated;
grant select on public.player_achievements to authenticated;

-- preferences and friends: owner-scoped writes.
grant select, insert, update, delete on public.player_preferences to authenticated;
grant select, insert, update on public.friends to authenticated;

-- Public leaderboard is a security_invoker view over profiles + player_stats.
grant select on public.leaderboard to anon, authenticated;
grant execute on function public.apply_match_stats(boolean, integer, integer, integer, integer, integer) to authenticated;

-- service_role keeps full access for server-side tooling and admin scripts.
grant select, insert, update, delete on
  public.profiles,
  public.player_stats,
  public.matches,
  public.inventory_items,
  public.player_inventory,
  public.achievements,
  public.player_achievements,
  public.player_preferences,
  public.friends
to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.apply_match_stats(boolean, integer, integer, integer, integer, integer) to service_role;
