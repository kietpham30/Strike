import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { GameMode } from '@/shared/protocol';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const supabaseUrl = (env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (env.VITE_SUPABASE_ANON_KEY ?? '').trim();

/** The renderer only ever receives the anon key. Service-role keys stay on the server. */
export const backendEnabled = !!(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = backendEnabled
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true },
    })
  : null;

export interface Profile {
  id: string;
  callsign: string;
  avatarColor: string;
  createdAt: string;
}

export interface CareerStats {
  matches: number;
  wins: number;
  kills: number;
  deaths: number;
  headshots: number;
  roundsWon: number;
  playSeconds: number;
  bestKills: number;
}

export interface MatchSubmission {
  mode: GameMode;
  map: string;
  win: boolean;
  scoreA: number;
  scoreB: number;
  kills: number;
  deaths: number;
  headshots: number;
  durationSeconds: number;
  bestKills: number;
}

export interface LeaderRow {
  callsign: string;
  matches: number;
  wins: number;
  kills: number;
  deaths: number;
  kd: number;
}

export interface AuthResult {
  ok: boolean;
  message: string;
  user?: User;
}

function disabled(): AuthResult {
  return { ok: false, message: 'Backend not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' };
}

export async function currentUser(): Promise<User | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

export async function signInWithEmail(email: string, password: string): Promise<AuthResult> {
  if (!supabase) return disabled();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: 'Signed in', user: data.user ?? undefined };
}

export async function signUpWithEmail(email: string, password: string, callsign: string): Promise<AuthResult> {
  if (!supabase) return disabled();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { callsign } },
  });
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: 'Account created. Check your inbox to confirm the address.', user: data.user ?? undefined };
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, callsign, avatar_color, created_at')
    .eq('id', userId)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as { id: string; callsign: string; avatar_color: string | null; created_at: string };
  return { id: row.id, callsign: row.callsign, avatarColor: row.avatar_color ?? '#7dffb2', createdAt: row.created_at };
}

export async function fetchStats(userId: string): Promise<CareerStats | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('player_stats')
    .select('matches, wins, kills, deaths, headshots, rounds_won, play_seconds, best_kills')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return null;
  const r = data as Record<string, number>;
  return {
    matches: r.matches ?? 0,
    wins: r.wins ?? 0,
    kills: r.kills ?? 0,
    deaths: r.deaths ?? 0,
    headshots: r.headshots ?? 0,
    roundsWon: r.rounds_won ?? 0,
    playSeconds: r.play_seconds ?? 0,
    bestKills: r.best_kills ?? 0,
  };
}

/** Records a finished match for the signed-in player and folds it into career stats. */
export async function submitMatch(result: MatchSubmission): Promise<{ ok: boolean; message: string }> {
  if (!supabase) return disabled();
  const user = await currentUser();
  if (!user) return { ok: false, message: 'Sign in to record online matches' };

  const { error: insertError } = await supabase.from('matches').insert({
    user_id: user.id,
    mode: result.mode,
    map: result.map,
    win: result.win,
    score_a: result.scoreA,
    score_b: result.scoreB,
    kills: result.kills,
    deaths: result.deaths,
    headshots: result.headshots,
    duration_seconds: Math.round(result.durationSeconds),
    best_kills: result.bestKills,
  });
  if (insertError) return { ok: false, message: insertError.message };

  const { error: rpcError } = await supabase.rpc('apply_match_stats', {
    p_win: result.win,
    p_kills: result.kills,
    p_deaths: result.deaths,
    p_headshots: result.headshots,
    p_duration: Math.round(result.durationSeconds),
    p_best_kills: result.bestKills,
  });
  if (rpcError) return { ok: false, message: rpcError.message };
  return { ok: true, message: 'Match synced' };
}

export async function fetchLeaderboard(limit = 25): Promise<LeaderRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('leaderboard')
    .select('callsign, matches, wins, kills, deaths, kd')
    .order('kd', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return (data as unknown as LeaderRow[]).map((r) => ({
    callsign: r.callsign,
    matches: Number(r.matches) || 0,
    wins: Number(r.wins) || 0,
    kills: Number(r.kills) || 0,
    deaths: Number(r.deaths) || 0,
    kd: Number(r.kd) || 0,
  }));
}
