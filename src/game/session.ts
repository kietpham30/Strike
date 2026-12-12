import type { GameMode, MatchPhase, Team } from '@/shared/protocol';
import type { WeaponId } from '@/shared/weapons';
import type { Vec3 } from '@/shared/math';
import type { ModeConfig } from '@/shared/match';
import type { InputFrame } from '@/core/input';
import type { LocalPlayer } from '@/gameplay/combatant';
import type { Combatant } from '@/gameplay/combatant';

export interface SessionRow {
  name: string;
  team: Team;
  kills: number;
  deaths: number;
  alive: boolean;
  isLocal: boolean;
  money: number;
}

export interface SessionBuyResult {
  ok: boolean;
  message: string;
}

/**
 * Contract shared by the offline match director and the online server client so
 * the renderer, input loop, HUD and buy panel do not care which one is running.
 */
export interface GameSession {
  readonly mode: GameMode;
  readonly config: ModeConfig;
  readonly player: LocalPlayer;
  readonly phase: MatchPhase;
  readonly weaponsEnabled: boolean;
  readonly canBuyNow: boolean;
  readonly displayTimer: number;
  readonly objectivePrompt: string;
  readonly aliveCounts: { a: number; b: number };
  readonly localRespawnIn: number;
  readonly plant: number;
  readonly defuse: number;
  readonly bombPlanted: boolean;
  readonly round: number;
  readonly scoreA: number;
  readonly scoreB: number;
  readonly scoreRows: SessionRow[];

  update(dt: number, frame: InputFrame, now: number): void;
  resolveShot(shooter: Combatant, origin: Vec3, dir: Vec3, weapon: WeaponId): void;
  throwUtility(kind: 'grenade' | 'smoke', origin: Vec3, dir: Vec3): void;
  requestReload(): void;
  buy(item: WeaponId | 'armor' | 'kit'): SessionBuyResult;
  dispose(): void;
}
