import * as THREE from 'three';
import type { GameMode, MatchPhase, PlayerSnapshot, ServerMessage, Side, Team } from '@/shared/protocol';
import type { Vec3 } from '@/shared/math';
import { v3 } from '@/shared/math';
import type { WeaponId } from '@/shared/weapons';
import { WEAPONS } from '@/shared/weapons';
import { MODE_CONFIGS, type ModeConfig } from '@/shared/match';
import type { World } from '@/world/world';
import type { MaterialSet } from '@/rendering/materials';
import type { FxManager } from '@/rendering/effects';
import type { AudioManager, SoundKind } from '@/audio/audio';
import type { GameSettings } from '@/core/settings';
import type { InputFrame } from '@/core/input';
import type { Combatant, LocalPlayer } from '@/gameplay/combatant';
import { Bomb } from '@/gameplay/bomb';
import { CharacterRig } from '@/entities/character';
import type { MatchCallbacks } from './localMatch';
import type { GameSession, SessionBuyResult, SessionRow } from './session';

export interface OnlineOptions {
  url: string;
  name: string;
  mapId: string;
  code?: string;
}

interface Remote {
  rig: CharacterRig;
  pos: Vec3;
  target: Vec3;
  yaw: number;
  speed: number;
  team: Team;
}

const IDLE_MOVE = { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: false };

function socketUrl(raw: string): string {
  const url = raw.trim() || 'ws://localhost:8080';
  if (url.startsWith('ws://') || url.startsWith('wss://')) return url;
  if (url.startsWith('http://')) return `ws://${url.slice(7)}`;
  if (url.startsWith('https://')) return `wss://${url.slice(8)}`;
  return `ws://${url}`;
}

export class OnlineSession implements GameSession {
  readonly mode: GameMode = 'defusal';
  readonly config: ModeConfig = MODE_CONFIGS.defusal;
  readonly player: LocalPlayer;

  private world: World;
  private scene: THREE.Scene;
  private materials: MaterialSet;
  private fx: FxManager;
  private audio: AudioManager;
  private callbacks: MatchCallbacks;
  private options: OnlineOptions;
  private socket: WebSocket | null = null;
  private localId = '';
  private latest: MatchSnapshotLike | null = null;
  private roster: PlayerSnapshot[] = [];
  private remotes = new Map<string, Remote>();
  private bomb: Bomb;
  private sendAccum = 0;
  private elapsed = 0;
  private lastPhase: MatchPhase = 'waiting';
  private lastUse = false;
  private lastFireSound = 0;
  private disposed = false;
  private closed = false;

  constructor(opts: {
    online: OnlineOptions;
    world: World;
    scene: THREE.Scene;
    materials: MaterialSet;
    fx: FxManager;
    audio: AudioManager;
    player: LocalPlayer;
    settings: GameSettings;
    callbacks: MatchCallbacks;
  }) {
    this.options = opts.online;
    this.world = opts.world;
    this.scene = opts.scene;
    this.materials = opts.materials;
    this.fx = opts.fx;
    this.audio = opts.audio;
    this.player = opts.player;
    this.callbacks = opts.callbacks;
    this.bomb = new Bomb(opts.scene);
    this.player.team = 'A';
    this.player.setSide('attackers');
    this.audio.startAmbient(0.85);
    this.connect();
  }

  private connect(): void {
    let socket: WebSocket;
    try {
      socket = new WebSocket(socketUrl(this.options.url));
    } catch {
      this.callbacks.onFeed('Invalid game server URL');
      return;
    }
    this.socket = socket;
    const failTimer = window.setTimeout(() => {
      if (!this.localId && !this.disposed) {
        this.closed = true;
        this.callbacks.onFeed('Game server did not respond');
        socket.close();
      }
    }, 6000);

    socket.onopen = () => {
      window.clearTimeout(failTimer);
      const hello = {
        t: 'hello',
        name: this.options.name || 'OPERATIVE',
        mode: 'defusal',
        map: this.options.mapId,
        ...(this.options.code ? { code: this.options.code.toUpperCase(), create: true } : {}),
      };
      socket.send(JSON.stringify(hello));
      this.callbacks.onFeed('Connected · requesting deployment');
    };
    socket.onmessage = (ev) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }
      this.handle(msg);
    };
    socket.onclose = () => {
      window.clearTimeout(failTimer);
      if (this.disposed || this.closed) return;
      this.closed = true;
      this.callbacks.onFeed('Disconnected from game server');
    };
    socket.onerror = () => {
      window.clearTimeout(failTimer);
      if (this.disposed || this.closed) return;
      this.closed = true;
      this.callbacks.onFeed('Game server unreachable');
    };
  }

  private handle(msg: ServerMessage): void {
    if (msg.t === 'welcome') {
      this.localId = msg.playerId;
      this.player.id = msg.playerId;
      this.callbacks.onFeed(`Deployed · room ${msg.snapshot.room.code}`);
      this.applySnapshot(msg.snapshot, msg.players, true);
      return;
    }
    if (msg.t === 'state') {
      this.applySnapshot(msg.snapshot, msg.players, false);
      return;
    }
    if (msg.t === 'hit') {
      if (msg.victim === this.localId) {
        this.callbacks.onDamaged(msg.damage, v3());
        this.audio.play('damage');
        return;
      }
      this.callbacks.onHitmarker(msg.headshot, msg.hp <= 0);
      this.audio.play(msg.headshot ? 'headshot' : 'hit');
      this.remotes.get(msg.victim)?.rig.hitFlash();
      return;
    }
    if (msg.t === 'killed') {
      const killer = this.roster.find((p) => p.id === msg.killer);
      const victim = this.roster.find((p) => p.id === msg.victim);
      const killerIsLocal = msg.killer === this.localId;
      const victimIsLocal = msg.victim === this.localId;
      this.callbacks.onKill({
        killerName: killer?.name ?? 'WORLD',
        victimName: victim?.name ?? 'OPERATIVE',
        weapon: msg.weapon,
        headshot: msg.headshot,
        killerTeam: killer?.team ?? this.player.team,
        victimTeam: victim?.team ?? this.player.team,
        killerIsLocal,
        victimIsLocal,
      });
      if (killerIsLocal) this.audio.play('kill');
      return;
    }
    if (msg.t === 'roundEnd') {
      this.callbacks.onRoundEnd(msg.winner, msg.reason, msg.scoreA, msg.scoreB);
      this.audio.play('roundStart');
      return;
    }
    if (msg.t === 'matchEnd') {
      this.callbacks.onMatchEnd(msg.winner, msg.scoreA, msg.scoreB);
      return;
    }
    if (msg.t === 'event') {
      if (msg.kind === 'exploded' && this.bomb.state.pos) {
        this.fx.explosion(this.bomb.state.pos);
        this.fx.shake = Math.max(this.fx.shake, 0.7);
        this.audio.play('explosion');
      } else if (msg.kind === 'planted') {
        this.audio.play('planted');
      } else if (msg.kind === 'defused') {
        this.audio.play('defused');
      }
      this.callbacks.onBombEvent(msg.kind, msg.site);
      return;
    }
    if (msg.t === 'error') {
      this.callbacks.onFeed(msg.message);
    }
  }

  private applySnapshot(snap: MatchSnapshotLike, players: PlayerSnapshot[], initial: boolean): void {
    this.latest = snap;
    this.roster = players;

    if (snap.phase !== this.lastPhase) {
      this.lastPhase = snap.phase;
      if (!initial) this.callbacks.onPhaseChange(snap.phase);
      if (snap.phase === 'freeze') this.audio.play('roundStart');
    }

    const local = players.find((p) => p.id === this.localId);
    if (local) this.syncLocal(local, snap.phase, initial);

    this.syncRemotes(players);
    this.syncBomb(snap.bomb);
  }

  private syncLocal(local: PlayerSnapshot, phase: MatchPhase, initial: boolean): void {
    const p = this.player;
    const wasAlive = p.alive;
    p.hp = local.hp;
    p.armor = local.armor;
    p.money = local.money;
    p.kills = local.kills;
    p.deaths = local.deaths;
    p.hasBomb = local.hasBomb;
    p.hasKit = local.hasKit;
    p.alive = local.alive;
    if (local.side !== 'none' && p.side !== local.side) p.setSide(local.side as Side);
    p.team = local.team;

    const loadout = local.loadout ?? p.loadout;
    const sameLoadout =
      loadout.length === p.loadout.length && loadout.every((w, i) => p.loadout[i] === w);
    if (!sameLoadout) {
      p.loadout = [...loadout];
      this.callbacks.onLoadoutChanged();
    }
    if (local.weapon && local.weapon !== p.weapon && p.loadout.includes(local.weapon)) {
      p.weapon = local.weapon;
      this.callbacks.onLoadoutChanged();
    }
    if (p.weapon !== 'knife') {
      let ammo = p.ammo.get(p.weapon);
      if (!ammo) {
        ammo = { mag: local.mag ?? 0, reserve: local.reserve ?? 0 };
        p.ammo.set(p.weapon, ammo);
      } else {
        ammo.mag = local.mag ?? ammo.mag;
        ammo.reserve = local.reserve ?? ammo.reserve;
      }
    }

    const respawned = local.alive && !wasAlive;
    const dist = Math.hypot(local.pos.x - p.pos.x, local.pos.z - p.pos.z);
    if (respawned || initial || dist > 3) {
      p.pos = { ...local.pos };
      p.vel = v3();
    }
    void phase;
  }

  private syncRemotes(players: PlayerSnapshot[]): void {
    const seen = new Set<string>();
    for (const s of players) {
      if (s.id === this.localId) continue;
      seen.add(s.id);
      let r = this.remotes.get(s.id);
      if (!r) {
        const rig = new CharacterRig(s.team, s.side === 'none' ? 'defenders' : s.side, s.name, this.materials);
        rig.group.position.set(s.pos.x, s.pos.y, s.pos.z);
        rig.group.rotation.y = s.yaw;
        rig.setWeapon(s.weapon);
        rig.setTagVisible(s.team === this.player.team);
        this.scene.add(rig.group);
        r = { rig, pos: { ...s.pos }, target: { ...s.pos }, yaw: s.yaw, speed: 0, team: s.team };
        this.remotes.set(s.id, r);
      }
      if (r.team !== s.team) {
        r.team = s.team;
        r.rig.setTeam(s.team, s.side === 'none' ? 'defenders' : s.side);
      }
      r.rig.setTagVisible(s.team === this.player.team);
      r.rig.setWeapon(s.weapon);
      if (r.rig.name !== s.name) r.rig.setName(s.name);
      r.target = { ...s.pos };
      r.yaw = s.yaw;
    }
    for (const [id, r] of this.remotes) {
      if (seen.has(id)) continue;
      this.scene.remove(r.rig.group);
      r.rig.dispose();
      this.remotes.delete(id);
    }
  }

  private syncBomb(bomb: MatchSnapshotLike['bomb']): void {
    if (!bomb) return;
    const b = this.bomb;
    b.state.state = bomb.state;
    b.state.pos = bomb.pos ? { ...bomb.pos } : null;
    b.state.site = bomb.site;
    b.state.timer = bomb.timer;
    b.state.plantProgress = bomb.plantProgress;
    b.state.defuseProgress = bomb.defuseProgress;
    if ((bomb.state === 'dropped' || bomb.state === 'planted') && bomb.pos) {
      b.group.visible = true;
      b.group.position.set(bomb.pos.x, bomb.pos.y + 0.1, bomb.pos.z);
    } else {
      b.group.visible = false;
    }
  }

  private sendInput(frame: InputFrame): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    const p = this.player;
    this.socket.send(
      JSON.stringify({
        t: 'input',
        pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z },
        yaw: p.yaw,
        pitch: p.pitch,
        crouch: p.crouching,
        speed: Math.hypot(p.vel.x, p.vel.z),
        weapon: p.weapon,
        firing: frame.firing,
      }),
    );
  }

  private send(msg: Record<string, unknown>): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(msg));
    return true;
  }

  update(dt: number, frame: InputFrame, now: number): void {
    this.elapsed += dt;
    this.bomb.update(dt, now);
    const phase = this.phase;

    if (phase === 'live' && this.player.alive) {
      this.player.physics(dt, {
        forward: frame.forward,
        strafe: frame.strafe,
        wishJump: frame.wishJump,
        crouch: frame.crouch,
        walk: frame.walk,
      });
    } else if (phase === 'freeze') {
      this.player.physics(dt, { ...IDLE_MOVE, crouch: frame.crouch, walk: true });
    } else if (phase !== 'waiting') {
      this.player.physics(dt, IDLE_MOVE);
    }

    this.sendAccum += dt;
    if (this.sendAccum >= 0.05) {
      this.sendAccum = 0;
      this.sendInput(frame);
    }

    if (frame.use !== this.lastUse) {
      const holding = frame.use;
      this.send({ t: 'plant', holding });
      this.send({ t: 'defuse', holding });
      if (frame.use) this.send({ t: 'pickup' });
      this.lastUse = frame.use;
    }

    this.tickRemotes(dt);
  }

  private tickRemotes(dt: number): void {
    const k = Math.min(1, 14 * dt);
    for (const s of this.roster) {
      const r = this.remotes.get(s.id);
      if (!r) continue;
      const prevX = r.pos.x;
      const prevZ = r.pos.z;
      r.pos.x += (r.target.x - r.pos.x) * k;
      r.pos.y += (r.target.y - r.pos.y) * k;
      r.pos.z += (r.target.z - r.pos.z) * k;
      const moved = Math.hypot(r.pos.x - prevX, r.pos.z - prevZ) / Math.max(dt, 1e-3);
      r.speed += (Math.min(8, moved) - r.speed) * Math.min(1, 10 * dt);
      r.rig.group.position.set(r.pos.x, r.pos.y, r.pos.z);
      r.rig.group.rotation.y = r.yaw;
      r.rig.update(dt, {
        speed: r.speed,
        crouch: s.crouch,
        alive: s.alive,
        firing: false,
        reloading: false,
      });
    }
  }

  get phase(): MatchPhase {
    return this.latest?.phase ?? 'waiting';
  }

  get weaponsEnabled(): boolean {
    return this.phase === 'live' && this.player.alive;
  }

  get canBuyNow(): boolean {
    return this.phase === 'freeze' && this.player.alive;
  }

  get displayTimer(): number {
    return Math.max(0, this.latest?.timer ?? 0);
  }

  get objectivePrompt(): string {
    if (this.phase === 'freeze') return 'Buy phase';
    const b = this.latest?.bomb;
    if (b?.state === 'planted') {
      return this.player.side === 'defenders' ? 'Defuse the device' : 'Defend the device';
    }
    if (this.player.hasBomb) return 'Carry the device to A or B';
    return this.player.side === 'attackers' ? 'Eliminate defenders / plant the device' : 'Defend A and B';
  }

  get aliveCounts(): { a: number; b: number } {
    let a = 0;
    let b = 0;
    for (const p of this.roster) {
      if (!p.alive) continue;
      if (p.team === 'A') a++;
      else b++;
    }
    return { a, b };
  }

  get localRespawnIn(): number {
    return 0;
  }

  get plant(): number {
    return this.latest?.bomb?.plantProgress ?? 0;
  }

  get defuse(): number {
    return this.latest?.bomb?.defuseProgress ?? 0;
  }

  get bombPlanted(): boolean {
    return this.latest?.bomb?.state === 'planted';
  }

  get round(): number {
    return this.latest?.round ?? 0;
  }

  get scoreA(): number {
    return this.latest?.scoreA ?? 0;
  }

  get scoreB(): number {
    return this.latest?.scoreB ?? 0;
  }

  get scoreRows(): SessionRow[] {
    return this.roster.map((p) => ({
      name: p.name,
      team: p.team,
      kills: p.kills,
      deaths: p.deaths,
      alive: p.alive,
      isLocal: p.id === this.localId,
      money: p.money,
    }));
  }

  resolveShot(_shooter: Combatant, origin: Vec3, dir: Vec3, weapon: WeaponId): void {
    this.send({ t: 'fire', origin, dir, weapon });
    const def = WEAPONS[weapon];
    const hit = this.world.raycast(origin, dir, def?.range ?? 120);
    if (hit) {
      this.fx.tracer(origin, hit.point);
      this.fx.impact(hit.point, hit.normal, hit.surface);
    } else {
      const far = {
        x: origin.x + dir.x * (def?.range ?? 120),
        y: origin.y + dir.y * (def?.range ?? 120),
        z: origin.z + dir.z * (def?.range ?? 120),
      };
      this.fx.tracer(origin, far);
    }
    if (this.elapsed - this.lastFireSound > 0.045) {
      this.lastFireSound = this.elapsed;
      this.audio.play(weapon as SoundKind);
    }
  }

  throwUtility(): void {
    this.callbacks.onFeed('Utility is disabled in online rooms');
  }

  requestReload(): void {
    this.send({ t: 'reload' });
  }

  buy(item: WeaponId | 'armor' | 'kit'): SessionBuyResult {
    if (!this.canBuyNow) return { ok: false, message: 'Requisition is closed' };
    if (item === 'armor') {
      if (this.player.armor >= 100) return { ok: false, message: 'Kevlar already equipped' };
      this.send({ t: 'buy', item });
      return { ok: true, message: 'Kevlar requisitioned' };
    }
    if (item === 'kit') {
      if (this.player.side !== 'defenders') return { ok: false, message: 'Defuse kits are defender-only' };
      if (this.player.hasKit) return { ok: false, message: 'Kit already equipped' };
      this.send({ t: 'buy', item });
      return { ok: true, message: 'Defuse kit requisitioned' };
    }
    const def = WEAPONS[item];
    if (!def || def.slot === 'melee' || def.slot === 'utility') return { ok: false, message: 'Item unavailable online' };
    if (this.player.loadout.includes(item)) return { ok: false, message: 'Already owned' };
    this.send({ t: 'buy', item });
    return { ok: true, message: `${def.name} requisitioned` };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.closed = true;
    this.socket?.close();
    this.socket = null;
    for (const r of this.remotes.values()) {
      this.scene.remove(r.rig.group);
      r.rig.dispose();
    }
    this.remotes.clear();
    this.bomb.dispose(this.scene);
    this.audio.stopAmbient();
  }
}

interface MatchSnapshotLike {
  phase: MatchPhase;
  timer: number;
  round: number;
  scoreA: number;
  scoreB: number;
  bomb?: {
    state: 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded';
    pos: Vec3 | null;
    site: 'A' | 'B' | null;
    timer: number;
    plantProgress: number;
    defuseProgress: number;
  };
}
