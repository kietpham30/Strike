import type { WeaponId } from './weapons';
import type { Vec3 } from './math';

export type Team = 'A' | 'B';
export type Side = 'attackers' | 'defenders';
export type GameMode = 'defusal' | 'tdm' | 'ffa' | 'practice' | 'custom';
export type MatchPhase = 'waiting' | 'freeze' | 'live' | 'roundEnd' | 'matchEnd';

export interface PlayerSnapshot {
  id: string;
  name: string;
  team: Team;
  side: Side | 'none';
  pos: Vec3;
  yaw: number;
  pitch: number;
  crouch: boolean;
  hp: number;
  armor: number;
  alive: boolean;
  weapon: WeaponId;
  money: number;
  hasBomb: boolean;
  hasKit: boolean;
  kills: number;
  deaths: number;
  score: number;
  loadout?: WeaponId[];
  mag?: number;
  reserve?: number;
  bot?: boolean;
}

export interface BombSnapshot {
  state: 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded';
  pos: Vec3 | null;
  site: 'A' | 'B' | null;
  timer: number;
  defuseProgress: number;
  plantProgress: number;
}

export interface RoomInfo {
  code: string;
  mode: GameMode;
  map: string;
  hostId: string;
}

export interface MatchSnapshot {
  phase: MatchPhase;
  timer: number;
  round: number;
  scoreA: number;
  scoreB: number;
  maxRounds: number;
  bomb?: BombSnapshot;
  room: RoomInfo;
}

export type ClientMessage =
  | { t: 'hello'; name: string; mode: GameMode; map: string; code?: string; create?: boolean; team?: Team }
  | {
      t: 'input';
      pos: Vec3;
      yaw: number;
      pitch: number;
      crouch: boolean;
      speed: number;
      weapon: WeaponId;
      firing: boolean;
    }
  | { t: 'fire'; origin: Vec3; dir: Vec3; weapon: WeaponId }
  | { t: 'reload' }
  | { t: 'buy'; item: WeaponId | 'armor' | 'kit' }
  | { t: 'plant'; holding: boolean }
  | { t: 'defuse'; holding: boolean }
  | { t: 'pickup' }
  | { t: 'ready' }
  | { t: 'ping'; ts: number };

export type ServerMessage =
  | { t: 'welcome'; playerId: string; snapshot: MatchSnapshot; players: PlayerSnapshot[] }
  | { t: 'state'; snapshot: MatchSnapshot; players: PlayerSnapshot[] }
  | { t: 'hit'; victim: string; damage: number; headshot: boolean; hp: number }
  | { t: 'killed'; killer: string; victim: string; weapon: WeaponId; headshot: boolean }
  | { t: 'roundEnd'; winner: Team | null; reason: string; scoreA: number; scoreB: number }
  | { t: 'matchEnd'; winner: Team | null; scoreA: number; scoreB: number }
  | { t: 'event'; kind: 'planted' | 'defused' | 'exploded' | 'dropped'; site?: 'A' | 'B'; pos?: Vec3 }
  | { t: 'error'; message: string }
  | { t: 'pong'; ts: number };

export const TEAM_OF_SIDE = (side: Side): Team => (side === 'attackers' ? 'A' : 'B');
export const otherTeam = (t: Team): Team => (t === 'A' ? 'B' : 'A');
