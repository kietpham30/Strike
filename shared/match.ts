import type { GameMode, MatchPhase, Team } from './protocol';
import type { WeaponId } from './weapons';
import { WEAPONS } from './weapons';

export interface ModeConfig {
  mode: GameMode;
  label: string;
  freezeTime: number;
  roundTime: number;
  bombTime: number;
  defuseTime: number;
  defuseKitTime: number;
  roundsToWin: number;
  scoreLimit: number;
  matchTime: number;
  respawn: boolean;
  buyEnabled: boolean;
  bots: boolean;
}

export const MODE_CONFIGS: Record<string, ModeConfig> = {
  defusal: {
    mode: 'defusal',
    label: 'Bomb Defusal',
    freezeTime: 12,
    roundTime: 100,
    bombTime: 40,
    defuseTime: 10,
    defuseKitTime: 5,
    roundsToWin: 7,
    scoreLimit: 0,
    matchTime: 0,
    respawn: false,
    buyEnabled: true,
    bots: true,
  },
  tdm: {
    mode: 'tdm',
    label: 'Team Deathmatch',
    freezeTime: 3,
    roundTime: 0,
    bombTime: 0,
    defuseTime: 0,
    defuseKitTime: 0,
    roundsToWin: 0,
    scoreLimit: 40,
    matchTime: 300,
    respawn: true,
    buyEnabled: true,
    bots: true,
  },
  ffa: {
    mode: 'ffa',
    label: 'Free For All',
    freezeTime: 3,
    roundTime: 0,
    bombTime: 0,
    defuseTime: 0,
    defuseKitTime: 0,
    roundsToWin: 0,
    scoreLimit: 30,
    matchTime: 300,
    respawn: true,
    buyEnabled: true,
    bots: true,
  },
  practice: {
    mode: 'practice',
    label: 'Practice Range',
    freezeTime: 0,
    roundTime: 0,
    bombTime: 0,
    defuseTime: 10,
    defuseKitTime: 5,
    roundsToWin: 0,
    scoreLimit: 0,
    matchTime: 0,
    respawn: true,
    buyEnabled: true,
    bots: true,
  },
};

export const ECONOMY = {
  startMoney: 800,
  maxMoney: 9000,
  winReward: 3250,
  plantReward: 300,
  defuseReward: 300,
  lossStreakBase: 1400,
  lossStreakStep: 500,
  lossStreakMax: 3400,
  armorPrice: 650,
  kitPrice: 400,
  grenadePrice: 300,
  smokePrice: 300,
};

export function lossReward(streak: number): number {
  return Math.min(ECONOMY.lossStreakMax, ECONOMY.lossStreakBase + streak * ECONOMY.lossStreakStep);
}

export function killMoney(weapon: WeaponId): number {
  return WEAPONS[weapon]?.killReward ?? 300;
}

export interface RoundOutcome {
  winner: Team | null;
  reason: string;
}

export interface ClockEvent {
  type: 'freezeEnd' | 'roundEnd' | 'bombExploded' | 'matchEnd';
  payload?: unknown;
}

/**
 * Deterministic phase clock shared by the local match director and the
 * authoritative server. It owns nothing but time and scores.
 */
export class MatchClock {
  config: ModeConfig;
  phase: MatchPhase = 'waiting';
  timer = 0;
  round = 1;
  scoreA = 0;
  scoreB = 0;
  matchTimer = 0;
  history: { round: number; winner: Team | null; reason: string }[] = [];
  private events: ClockEvent[] = [];

  constructor(config: ModeConfig) {
    this.config = config;
  }

  startMatch() {
    this.round = 1;
    this.scoreA = 0;
    this.scoreB = 0;
    this.history = [];
    this.matchTimer = this.config.matchTime;
    if (this.config.mode === 'defusal') this.startFreeze();
    else {
      this.phase = 'live';
      this.timer = 0;
    }
  }

  startFreeze() {
    this.phase = 'freeze';
    this.timer = this.config.freezeTime;
  }

  startLive() {
    this.phase = 'live';
    this.timer = this.config.mode === 'defusal' ? this.config.roundTime : 0;
  }

  endRound(winner: Team | null, reason: string) {
    if (this.phase === 'roundEnd' || this.phase === 'matchEnd') return;
    this.phase = 'roundEnd';
    this.timer = 5;
    if (winner === 'A') this.scoreA++;
    if (winner === 'B') this.scoreB++;
    this.history.push({ round: this.round, winner, reason });
    this.events.push({ type: 'roundEnd', payload: { winner, reason } });
  }

  endMatch(winner: Team | null) {
    this.phase = 'matchEnd';
    this.timer = 0;
    this.events.push({ type: 'matchEnd', payload: { winner } });
  }

  /** Advances timers. Returns events that happened this tick. */
  tick(dt: number, bomb?: { planted: boolean; exploded: boolean; defused: boolean }): ClockEvent[] {
    this.events.length = 0;
    if (this.phase === 'freeze') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.startLive();
        this.events.push({ type: 'freezeEnd' });
      }
      return this.drain();
    }
    if (this.phase !== 'live') return this.drain();

    if (this.config.mode === 'defusal') {
      if (bomb?.defused) {
        this.endRound('B', 'Bomb defused');
      } else if (bomb?.exploded) {
        this.endRound('A', 'Target destroyed');
      } else if (!bomb?.planted) {
        this.timer -= dt;
        if (this.timer <= 0) this.endRound('B', 'Time expired');
      }
    } else if (this.config.matchTime > 0) {
      this.matchTimer -= dt;
      if (this.matchTimer <= 0) {
        this.matchTimer = 0;
        this.endMatch(null);
      }
    }
    return this.drain();
  }

  nextRound(halftimeSwap: () => void) {
    this.round++;
    if (this.config.mode === 'defusal') {
      if (this.scoreA >= this.config.roundsToWin || this.scoreB >= this.config.roundsToWin) {
        this.endMatch(this.scoreA > this.scoreB ? 'A' : 'B');
        return;
      }
      if (this.round === this.config.roundsToWin) halftimeSwap();
      this.startFreeze();
    }
  }

  private drain(): ClockEvent[] {
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }
}
