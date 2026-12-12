export interface LocalStats {
  matches: number;
  wins: number;
  kills: number;
  deaths: number;
  headshots: number;
  roundsWon: number;
  playSeconds: number;
  bestKills: number;
}

const KEY = 'blacksite.stats.v1';

const EMPTY: LocalStats = {
  matches: 0,
  wins: 0,
  kills: 0,
  deaths: 0,
  headshots: 0,
  roundsWon: 0,
  playSeconds: 0,
  bestKills: 0,
};

export function loadStats(): LocalStats {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY };
    return { ...EMPTY, ...(JSON.parse(raw) as Partial<LocalStats>) };
  } catch {
    return { ...EMPTY };
  }
}

export function saveStats(s: LocalStats): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore quota/private mode */
  }
}

export function recordKill(headshot: boolean): void {
  const s = loadStats();
  s.kills++;
  if (headshot) s.headshots++;
  saveStats(s);
}

export function recordDeath(): void {
  const s = loadStats();
  s.deaths++;
  saveStats(s);
}

export function recordRoundWin(won: boolean): void {
  if (!won) return;
  const s = loadStats();
  s.roundsWon++;
  saveStats(s);
}

export function recordMatchEnd(won: boolean, kills: number, seconds: number): void {
  const s = loadStats();
  s.matches++;
  if (won) s.wins++;
  s.bestKills = Math.max(s.bestKills, kills);
  s.playSeconds += Math.max(0, Math.round(seconds));
  saveStats(s);
}

export function resetStats(): void {
  saveStats({ ...EMPTY });
}
