import * as THREE from 'three';
import type { GameMode, MatchPhase, Team, Side } from '@/shared/protocol';
import { otherTeam } from '@/shared/protocol';
import type { Vec3 } from '@/shared/math';
import { rayCapsule, v3, vadd, vdist, vmul, vnorm, vsub, clamp } from '@/shared/math';
import type { WeaponId } from '@/shared/weapons';
import { WEAPONS } from '@/shared/weapons';
import { ECONOMY, MODE_CONFIGS, MatchClock, killMoney, lossReward, type ModeConfig } from '@/shared/match';
import type { World } from '@/world/world';
import type { MaterialSet } from '@/rendering/materials';
import type { FxManager } from '@/rendering/effects';
import type { AudioManager, SoundKind } from '@/audio/audio';
import type { GameSettings } from '@/core/settings';
import type { InputFrame } from '@/core/input';
import { Combatant, LocalPlayer } from '@/gameplay/combatant';
import { Bomb } from '@/gameplay/bomb';
import { Bot, botName } from '@/entities/bots';
import type { GameSession, SessionRow } from './session';

export interface KillFeedEntry {
  killerName: string;
  victimName: string;
  weapon: WeaponId;
  headshot: boolean;
  killerTeam: Team;
  victimTeam: Team;
  killerIsLocal: boolean;
  victimIsLocal: boolean;
}

export interface MatchCallbacks {
  onKill(entry: KillFeedEntry): void;
  onHitmarker(headshot: boolean, killed: boolean): void;
  onDamaged(amount: number, from: Vec3): void;
  onRoundEnd(winner: Team | null, reason: string, scoreA: number, scoreB: number): void;
  onMatchEnd(winner: Team | null, scoreA: number, scoreB: number): void;
  onFeed(text: string): void;
  onBombEvent(kind: 'planted' | 'defused' | 'exploded' | 'dropped', site?: 'A' | 'B'): void;
  onPhaseChange(phase: MatchPhase): void;
  onLoadoutChanged(): void;
  onBeep(urgent: boolean): void;
}

interface Thrown {
  kind: 'grenade' | 'smoke';
  mesh: THREE.Mesh;
  pos: Vec3;
  vel: Vec3;
  fuse: number;
  resting: boolean;
}

interface RespawnTicket {
  combatant: Combatant;
  at: number;
  full: boolean;
}

export interface BuyItemResult {
  ok: boolean;
  message: string;
}

export class LocalMatch implements GameSession {
  readonly mode: GameMode;
  readonly config: ModeConfig;
  readonly clock: MatchClock;
  readonly bomb: Bomb;
  readonly player: LocalPlayer;
  readonly combatants: Combatant[] = [];
  readonly bots: Bot[] = [];

  attackTeam: Team = 'A';
  defendTeam: Team = 'B';

  private world: World;
  private scene: THREE.Scene;
  private fx: FxManager;
  private audio: AudioManager;
  private callbacks: MatchCallbacks;
  private settings: GameSettings;
  private materials: MaterialSet;

  private thrown: Thrown[] = [];
  private respawns: RespawnTicket[] = [];
  private lossStreak: Record<Team, number> = { A: 0, B: 0 };
  private notifiedRound = -1;
  private notifiedMatch = false;
  private beepTimer = 0;
  private plantProgress = 0;
  private defuseProgress = 0;
  private plantSource: string | null = null;
  private defuseSource: string | null = null;
  private lastPhase: MatchPhase = 'waiting';
  private practiceBuy = false;
  private timeSec = 0;
  private lastGunSound = 0;

  constructor(opts: {
    mode: GameMode;
    world: World;
    scene: THREE.Scene;
    materials: MaterialSet;
    fx: FxManager;
    audio: AudioManager;
    player: LocalPlayer;
    settings: GameSettings;
    callbacks: MatchCallbacks;
  }) {
    this.mode = opts.mode;
    this.config = { ...MODE_CONFIGS[opts.mode === 'custom' ? 'defusal' : opts.mode] };
    this.world = opts.world;
    this.scene = opts.scene;
    this.fx = opts.fx;
    this.audio = opts.audio;
    this.player = opts.player;
    this.settings = opts.settings;
    this.callbacks = opts.callbacks;
    this.materials = opts.materials;
    this.clock = new MatchClock(this.config);
    this.bomb = new Bomb(opts.scene);

    this.player.id = 'local';
    this.player.isLocal = true;
    this.player.team = 'A';
    this.player.setSide('attackers');
    this.combatants.push(this.player);

    this.spawnBots();
    this.clock.startMatch();
    this.beginRound(true);
    this.lastPhase = this.clock.phase;
    this.audio.startAmbient(0.9);
  }

  private spawnBots() {
    const m = this.mode;
    const counts =
      m === 'defusal' ? { allies: 4, enemies: 5 } : m === 'tdm' ? { allies: 3, enemies: 4 } : m === 'ffa' ? { allies: 0, enemies: 7 } : { allies: 0, enemies: 6 };
    const spawns = this.world.map.spawns;
    const make = (team: Team, side: Side, index: number, spawnPool: { x: number; z: number }[], practice = false) => {
      let pos = spawnPool[index % spawnPool.length] ?? spawnPool[0];
      if (practice) {
        const node = this.world.map.nav[Math.floor(Math.random() * this.world.map.nav.length)];
        pos = { x: node.x, z: node.z };
      }
      const name = botName();
      const bot = new Bot(name, team, side, this.world, v3(pos.x, 0.1, pos.z), this.scene, this.materials, m === 'practice' ? 0.85 : 1.15);
      bot.combatant.money = m === 'defusal' ? ECONOMY.startMoney : 16000;
      bot.rig.setTagVisible(false);
      this.bots.push(bot);
      this.combatants.push(bot.combatant);
      return bot;
    };
    for (let i = 0; i < counts.allies; i++) {
      make('A', 'attackers', i + 1, spawns.attackers, m === 'practice');
    }
    for (let i = 0; i < counts.enemies; i++) {
      const team: Team = m === 'ffa' ? (i % 2 === 0 ? 'B' : 'A') : 'B';
      const side: Side = m === 'ffa' ? (i % 2 === 0 ? 'defenders' : 'attackers') : m === 'practice' ? 'defenders' : 'defenders';
      make(team, side, i + 1, m === 'practice' ? spawns.attackers : spawns.defenders, m === 'practice');
    }
  }

  private teamSide(team: Team): Side {
    return team === this.attackTeam ? 'attackers' : 'defenders';
  }

  private spawnFor(team: Team, index: number): Vec3 {
    const side = this.teamSide(team);
    const pool = this.world.map.spawns[side];
    const p = pool[index % pool.length] ?? pool[0];
    return v3(p.x, 0.1, p.z);
  }

  private get isDefusal(): boolean {
    return this.mode === 'defusal' || this.mode === 'custom';
  }

  private get isRespawnMode(): boolean {
    return this.mode === 'tdm' || this.mode === 'ffa' || this.mode === 'practice';
  }

  beginRound(first = false) {
    if (this.clock.phase === 'matchEnd') return;
    this.plantProgress = 0;
    this.defuseProgress = 0;
    this.plantSource = null;
    this.defuseSource = null;
    this.practiceBuy = false;

    const survivedLocal = !first && this.isDefusal && this.player.alive;
    const localSide = this.teamSide(this.player.team);
    this.player.setSide(localSide);
    const localSpawn = this.spawnFor(this.player.team, 0);
    this.player.respawn(localSpawn, !survivedLocal);
    this.player.resetAmmo();
    if (this.isDefusal) {
      if (survivedLocal) this.player.weapon = this.player.loadout.find((w) => WEAPONS[w]?.slot === 'primary') ?? 'pistol';
      else this.player.weapon = 'pistol';
      if (this.player.money <= 0 && first) this.player.money = ECONOMY.startMoney;
    } else {
      this.player.money = 16000;
      if (!this.player.loadout.includes('rifle')) this.player.giveWeapon('rifle');
      this.player.weapon = 'rifle';
      this.player.armor = 100;
    }

    let allyIdx = 1;
    let enemyIdx = 1;
    for (const bot of this.bots) {
      const side = this.teamSide(bot.combatant.team);
      bot.combatant.setSide(side);
      bot.rig.setTeam(bot.combatant.team, side);
      const idx = side === 'attackers' ? allyIdx++ : enemyIdx++;
      const spawn = this.mode === 'practice' ? this.randomNav() : this.spawnFor(bot.combatant.team, idx);
      if (this.isDefusal) {
        bot.resetForRound(spawn, side, true, bot.combatant.money);
      } else {
        bot.combatant.respawn(spawn, true);
        bot.combatant.money = 16000;
        bot.buyWeapons();
      }
      this.assignBotGoals(bot);
      bot.rig.group.visible = true;
    }

    if (this.isDefusal) {
      this.assignBombCarrier();
    } else {
      this.bomb.state.state = 'carried';
      this.bomb.state.carrierId = null;
    }

    this.callbacks.onLoadoutChanged();
    this.callbacks.onPhaseChange(this.clock.phase);
    if (this.clock.phase === 'freeze' || this.mode !== 'defusal') {
      this.audio.play('roundStart');
    }
  }

  private randomNav(): Vec3 {
    const n = this.world.map.nav[Math.floor(Math.random() * this.world.map.nav.length)];
    return v3(n.x, 0.1, n.z);
  }

  private assignBotGoals(bot: Bot) {
    if (bot.combatant.side === 'attackers') {
      bot.siteGoal = Math.random() < 0.5 ? 'A' : 'B';
      bot.holdPos = null;
    } else {
      bot.siteGoal = Math.random() < 0.5 ? 'A' : 'B';
      const nodes = this.world.map.nav.filter((n) => n.site === bot.siteGoal);
      const node = nodes[Math.floor(Math.random() * Math.max(1, nodes.length))];
      bot.holdPos = node ? v3(node.x, 0, node.z) : null;
    }
  }

  private assignBombCarrier() {
    const attackers = this.combatants.filter((c) => c.side === 'attackers');
    for (const c of this.combatants) c.hasBomb = false;
    if (!attackers.length) return;
    const candidates = attackers.filter((c) => c.alive);
    if (!candidates.length) return;
    const carrier = candidates[Math.floor(Math.random() * candidates.length)];
    carrier.hasBomb = true;
    this.bomb.reset(carrier.id);
  }

  private swapSides() {
    const t = this.attackTeam;
    this.attackTeam = this.defendTeam;
    this.defendTeam = t;
    this.lossStreak = { A: 0, B: 0 };
    this.player.setSide(this.teamSide(this.player.team));
    for (const bot of this.bots) {
      const side = this.teamSide(bot.combatant.team);
      bot.combatant.setSide(side);
      bot.rig.setTeam(bot.combatant.team, side);
    }
    this.callbacks.onFeed('Halftime — teams have switched sides');
  }

  update(dt: number, frame: InputFrame, now: number): void {
    this.timeSec += dt;
    this.bomb.update(dt, now);
    const before = this.clock.phase;
    const events = this.clock.tick(dt, {
      planted: this.bomb.state.state === 'planted',
      exploded: false,
      defused: false,
    });
    for (const ev of events) {
      if (ev.type === 'freezeEnd') {
        this.audio.play('roundStart');
        this.callbacks.onFeed('Round live — go');
      }
      if (ev.type === 'matchEnd') {
        this.emitMatchEnd();
      }
    }
    if (before !== this.clock.phase) {
      this.lastPhase = before;
      this.callbacks.onPhaseChange(this.clock.phase);
      if (this.clock.phase === 'roundEnd' && this.notifiedRound !== this.clock.round) {
        const last = this.clock.history[this.clock.history.length - 1];
        if (last && last.round === this.clock.round) this.notifyRoundEnd(last.winner, last.reason);
      }
    }

    if (this.clock.phase === 'roundEnd') {
      this.clock.timer -= dt;
      this.updateBots(dt, now);
      this.player.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: false });
      if (this.clock.timer <= 0) this.advanceRound();
      return;
    }
    if (this.clock.phase === 'matchEnd') {
      this.player.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: false });
      return;
    }
    if (this.clock.phase === 'freeze') {
      this.player.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: frame.crouch, walk: true });
      this.updateBots(dt, now);
      return;
    }

    // live gameplay
    const moveInput = {
      forward: this.player.alive ? frame.forward : 0,
      strafe: this.player.alive ? frame.strafe : 0,
      wishJump: this.player.alive && frame.wishJump,
      crouch: this.player.alive && frame.crouch,
      walk: frame.walk,
    };
    this.player.physics(dt, moveInput);
    this.updateBots(dt, now);
    this.updateThrown(dt);
    this.updateObjective(dt, frame);
    this.updateRespawns(dt, now);

    if (this.isDefusal) this.checkRoundEnd();
    else this.checkDeathmatch();
  }

  private updateBots(dt: number, now: number) {
    const cameraRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.player.rig.camera.quaternion);
    for (const bot of this.bots) {
      const allies: Combatant[] = [];
      const enemies: Combatant[] = [];
      for (const c of this.combatants) {
        if (c === bot.combatant) continue;
        if (this.mode === 'ffa') enemies.push(c);
        else if (c.team === bot.combatant.team) allies.push(c);
        else enemies.push(c);
      }
      bot.update(dt, {
        now,
        phase: this.clock.phase,
        world: this.world,
        fx: this.fx,
        audio: this.audio,
        listenerPos: this.player.eyePos(),
        listenerRight: v3(cameraRight.x, cameraRight.y, cameraRight.z),
        enemies,
        allies,
        bomb: this.bomb.state,
        round: this.clock.round,
        onShoot: (shooter, origin, dir, weapon) => this.resolveShot(shooter, origin, dir, weapon),
      });
    }
  }

  private updateObjective(dt: number, frame: InputFrame) {
    if (!this.isDefusal || this.clock.phase !== 'live') return;
    // --- planting ---
    if (this.bomb.state.state === 'carried') {
      let planter: Combatant | null = null;
      if (
        this.player.alive &&
        this.player.hasBomb &&
        this.player.side === 'attackers' &&
        frame.use &&
        this.world.siteAt(this.player.pos.x, this.player.pos.z)
      ) {
        planter = this.player;
      } else {
        const bot = this.bots.find(
          (b) => b.intent === 'plant' && b.combatant.alive && b.combatant.hasBomb,
        );
        if (bot) planter = bot.combatant;
      }
      if (planter) {
        this.plantProgress = Math.min(1, this.plantProgress + dt / 3.2);
        this.plantSource = planter.id;
        if (this.plantProgress >= 1) {
          const site = this.world.siteAt(planter.pos.x, planter.pos.z) ?? 'A';
          this.plantBomb(planter, site);
        }
      } else {
        this.plantProgress = Math.max(0, this.plantProgress - dt * 2);
        this.plantSource = null;
      }
    }

    // --- picking up dropped bomb ---
    if (this.bomb.state.state === 'dropped' && this.bomb.state.pos) {
      const pos = this.bomb.state.pos;
      for (const c of this.combatants) {
        if (!c.alive || c.side !== 'attackers') continue;
        if (vdist(c.pos, pos) < 1.8) {
          c.hasBomb = true;
          this.bomb.pickup(c.id);
          this.callbacks.onFeed(`${c.name} picked up the device`);
          break;
        }
      }
    }

    // --- defusing ---
    if (this.bomb.state.state === 'planted' && this.bomb.state.pos) {
      let defuser: Combatant | null = null;
      if (
        this.player.alive &&
        this.player.side === 'defenders' &&
        frame.use &&
        vdist(this.player.pos, this.bomb.state.pos) < 2.2
      ) {
        defuser = this.player;
      } else {
        const bot = this.bots.find((b) => b.intent === 'defuse' && b.combatant.alive);
        if (bot) defuser = bot.combatant;
      }
      const rate = defuser ? 1 / (defuser.hasKit ? this.config.defuseKitTime : this.config.defuseTime) : 0;
      if (defuser) {
        if (this.defuseSource !== defuser.id) {
          this.defuseProgress = 0;
          this.defuseSource = defuser.id;
        }
        this.defuseProgress = Math.min(1, this.defuseProgress + dt * rate);
        if (this.defuseProgress >= 1) {
          this.bomb.markDefused(defuser.hasKit);
          this.audio.play('defused');
          defuser.money += ECONOMY.defuseReward;
          this.callbacks.onBombEvent('defused');
          this.callbacks.onFeed(`${defuser.name} defused the device`);
          const winner = this.defendTeam;
          this.finishRound(winner, 'Bomb defused');
        }
      } else {
        this.defuseProgress = Math.max(0, this.defuseProgress - dt * 1.6);
        this.defuseSource = null;
      }

      // bomb countdown
      this.bomb.state.timer -= dt;
      const timer = Math.max(0, this.bomb.state.timer);
      const interval = clamp((timer / this.config.bombTime) * 1.2, 0.12, 1.2);
      this.beepTimer -= dt;
      if (this.beepTimer <= 0) {
        this.beepTimer = interval;
        this.audio.play('beep');
        this.callbacks.onBeep(interval < 0.3);
      }
      if (timer <= 0) {
        this.bomb.explosionFx(this.fx);
        this.audio.play('explosion');
        this.callbacks.onBombEvent('exploded');
        this.applyExplosion(this.bomb.state.pos!, 20, 128);
        this.finishRound(this.attackTeam, 'Target destroyed');
      }
    }
  }

  private plantBomb(source: Combatant, site: 'A' | 'B') {
    const pos = { x: source.pos.x, y: source.pos.y, z: source.pos.z };
    source.hasBomb = false;
    this.bomb.plant(pos, site, this.config.bombTime);
    source.money += ECONOMY.plantReward;
    this.plantProgress = 1;
    this.audio.play('planted');
    this.callbacks.onBombEvent('planted', site);
    this.callbacks.onFeed(`${source.name} planted the device at ${site}`);
    this.beepTimer = 0;
  }

  private applyExplosion(at: Vec3, radius: number, maxDamage: number) {
    for (const c of this.combatants) {
      if (!c.alive) continue;
      const d = vdist(c.pos, at);
      if (d > radius) continue;
      const eye = c.eyePos();
      if (!this.world.lineOfSight(at, eye)) continue;
      const dmg = maxDamage * Math.pow(1 - d / radius, 1.6);
      const res = c.takeDamage(dmg, false, 0.6);
      if (c.isLocal) {
        this.callbacks.onDamaged(res.hpLost, at);
        this.audio.play('damage');
      }
      if (res.died) {
        this.registerKill(null, c, 'grenade', false);
      } else if (c.isBot) {
        this.bots.find((b) => b.combatant === c)?.rig.hitFlash();
      }
    }
    this.callbacks.onFeed('Explosion');
  }

  private updateThrown(dt: number) {
    for (let i = this.thrown.length - 1; i >= 0; i--) {
      const t = this.thrown[i];
      t.fuse -= dt;
      if (!t.resting) {
        t.vel.y -= 15 * dt;
        const next = vadd(t.pos, vmul(t.vel, dt));
        const step = vsub(next, t.pos);
        const len = Math.hypot(step.x, step.y, step.z);
        if (len > 0.001) {
          const dir = vmul(step, 1 / len);
          const hit = this.world.raycast(t.pos, dir, len + 0.15);
          if (hit) {
            t.pos = vadd(hit.point, vmul(hit.normal, 0.1));
            t.vel = vnorm({ x: hit.normal.x * 3, y: Math.abs(t.vel.y) * 0.28, z: hit.normal.z * 3 });
            if (t.kind === 'smoke') t.vel.y = Math.max(t.vel.y, 0.4);
          } else {
            t.pos = next;
          }
        }
        if (t.pos.y <= 0.12) {
          t.pos.y = 0.12;
          t.vel.y = Math.abs(t.vel.y) * 0.3;
          t.vel.x *= 0.6;
          t.vel.z *= 0.6;
          if (Math.hypot(t.vel.x, t.vel.z) < 0.4) t.resting = true;
        }
      }
      t.mesh.position.set(t.pos.x, t.pos.y, t.pos.z);
      if (t.fuse <= 0) {
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        (t.mesh.material as THREE.Material).dispose();
        if (t.kind === 'grenade') {
          this.fx.explosion(t.pos);
          const rightV = new THREE.Vector3(1, 0, 0).applyQuaternion(this.player.rig.camera.quaternion);
          this.audio.play('explosion', {
            at: t.pos,
            listenerPos: this.player.eyePos(),
            listenerRight: v3(rightV.x, rightV.y, rightV.z),
          });
          this.applyExplosion(t.pos, 9, 98);
        } else {
          this.fx.smoke(t.pos);
          this.audio.play('smoke');
        }
        this.thrown.splice(i, 1);
      }
    }
  }

  throwUtility(kind: 'grenade' | 'smoke', origin: Vec3, dir: Vec3) {
    if (this.clock.phase !== 'live' && this.mode === 'defusal') return;
    const geo = new THREE.SphereGeometry(kind === 'grenade' ? 0.075 : 0.085, 10, 8);
    const mat = new THREE.MeshStandardMaterial({
      color: kind === 'grenade' ? 0x2c3326 : 0x39434a,
      roughness: 0.6,
      metalness: 0.4,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    this.scene.add(mesh);
    const pos = vadd(origin, vmul(dir, 0.5));
    mesh.position.set(pos.x, pos.y, pos.z);
    this.thrown.push({
      kind,
      mesh,
      pos,
      vel: { x: dir.x * 15 + this.player.vel.x * 0.3, y: dir.y * 15 + 2.2, z: dir.z * 15 + this.player.vel.z * 0.3 },
      fuse: kind === 'grenade' ? 2.1 : 1.6,
      resting: false,
    });
    this.audio.play('throw');
  }

  private updateRespawns(dt: number, now: number) {
    if (!this.isRespawnMode) return;
    for (let i = this.respawns.length - 1; i >= 0; i--) {
      const ticket = this.respawns[i];
      if (now >= ticket.at) {
        const side = this.teamSide(ticket.combatant.team);
        const spawn = this.mode === 'practice' ? this.randomNav() : this.spawnFor(ticket.combatant.team, Math.floor(Math.random() * 5));
        ticket.combatant.respawn(spawn, ticket.full);
        if (this.mode === 'practice' || this.mode === 'tdm' || this.mode === 'ffa') {
          if (!ticket.combatant.loadout.includes('rifle')) ticket.combatant.giveWeapon('rifle');
          ticket.combatant.resetAmmo();
          ticket.combatant.armor = 100;
        }
        ticket.combatant.setSide(side);
        if (ticket.combatant.isLocal) {
          this.callbacks.onLoadoutChanged();
        } else {
          const bot = this.bots.find((b) => b.combatant === ticket.combatant);
          if (bot) {
            bot.combatant.yaw = Math.random() * Math.PI * 2;
            bot.rig.group.rotation.set(0, bot.combatant.yaw, 0);
          }
        }
        this.respawns.splice(i, 1);
      }
    }
  }

  private scheduleRespawn(c: Combatant) {
    if (!this.isRespawnMode) return;
    const delay = this.mode === 'practice' ? (c.isLocal ? 1.2 : 2.4) : 3;
    this.respawns.push({ combatant: c, at: this.timeSec + delay, full: false });
  }

  resolveShot(shooter: Combatant, origin: Vec3, dir: Vec3, weaponId: WeaponId): void {
    if (this.clock.phase !== 'live' && this.mode === 'defusal') return;
    const def = WEAPONS[weaponId];
    if (!def) return;
    const listenerPos = this.player.eyePos();
    const rightV = new THREE.Vector3(1, 0, 0).applyQuaternion(this.player.rig.camera.quaternion);
    const listenerRight = v3(rightV.x, rightV.y, rightV.z);
    const playSound = !shooter.isLocal || this.timeSec - this.lastGunSound > 0.05;
    if (playSound) {
      const sound: SoundKind = weaponId === 'knife' ? 'knife' : weaponId === 'grenade' ? 'explosion' : weaponId === 'smoke' ? 'click' : weaponId;
      this.audio.play(sound, shooter.isLocal ? undefined : { at: origin, listenerPos, listenerRight });
      if (shooter.isLocal) this.lastGunSound = this.timeSec;
    }
    if (!shooter.isLocal) this.fx.muzzle({ x: origin.x + dir.x * 0.5, y: origin.y, z: origin.z + dir.z * 0.5 });

    const maxDist = def.range;
    const worldHit = this.world.raycast(origin, dir, maxDist);
    let bestT = worldHit ? worldHit.t : Infinity;
    let victim: Combatant | null = null;
    let headshot = false;
    for (const c of this.combatants) {
      if (c === shooter || !c.alive) continue;
      if (this.mode !== 'ffa' && c.team === shooter.team) continue;
      const height = c.crouching ? 1.16 : 1.72;
      const bodyT = rayCapsule(origin, dir, c.pos, height, 0.42, bestT);
      const headY = c.pos.y + (c.crouching ? 0.98 : 1.57);
      const headT = rayCapsule(origin, dir, { x: c.pos.x, y: headY - 0.2, z: c.pos.z }, 0.4, 0.16, bestT);
      const t = Math.min(bodyT ?? Infinity, headT ?? Infinity);
      if (t < bestT) {
        bestT = t;
        victim = c;
        headshot = headT !== null && headT === t;
      }
    }

    const endPoint = { x: origin.x + dir.x * Math.min(bestT, maxDist), y: origin.y + dir.y * Math.min(bestT, maxDist), z: origin.z + dir.z * Math.min(bestT, maxDist) };
    this.fx.tracer(origin, endPoint);
    if (bestT === Infinity) return;

    if (victim) {
      const dmg = def.damage * (headshot ? def.headMult : 1);
      const eye = victim.eyePos();
      this.fx.impact(endPoint, v3(0, 1, 0), 'sand', headshot);
      if (this.mode !== 'ffa' && !this.world.lineOfSight(origin, eye)) {
        // player fired into geometry right in front of the target; still register
      }
      const res = victim.takeDamage(dmg, headshot, def.armorPen);
      if (victim.isBot) {
        const bot = this.bots.find((b) => b.combatant === victim);
        bot?.rig.hitFlash();
        this.fx.impact({ x: victim.pos.x, y: victim.pos.y + 1.2, z: victim.pos.z }, v3(0, 1, 0), 'sand', headshot);
      } else if (victim.isLocal) {
        this.callbacks.onDamaged(res.hpLost, origin);
        this.audio.play('damage');
      }
      if (shooter.isLocal) {
        this.callbacks.onHitmarker(headshot, res.died);
        this.audio.play(headshot ? 'headshot' : 'hit');
      }
      if (res.died) this.registerKill(shooter, victim, weaponId, headshot);
      else if (shooter.isLocal) void 0;
    } else if (worldHit) {
      this.fx.impact(worldHit.point, worldHit.normal, worldHit.surface);
    }
  }

  private registerKill(killer: Combatant | null, victim: Combatant, weapon: WeaponId, headshot: boolean) {
    victim.deaths++;
    if (victim.hasBomb) {
      victim.hasBomb = false;
      this.bomb.drop({ x: victim.pos.x, y: victim.pos.y, z: victim.pos.z });
      this.callbacks.onBombEvent('dropped');
      this.callbacks.onFeed('The device was dropped');
    }
    if (killer) {
      killer.kills++;
      killer.score++;
      if (this.isDefusal) killer.money = Math.min(ECONOMY.maxMoney, killer.money + killMoney(weapon));
      else killer.money = 16000;
      if (killer.isLocal) this.audio.play('kill');
    }
    if (victim.isLocal) {
      this.callbacks.onFeed(`You were eliminated by ${killer?.name ?? 'the blast'}`);
    } else if (killer?.isLocal) {
      this.callbacks.onFeed(`You eliminated ${victim.name}${headshot ? ' — headshot' : ''}`);
    }
    this.callbacks.onKill({
      killerName: killer?.name ?? 'World',
      victimName: victim.name,
      weapon,
      headshot,
      killerTeam: killer?.team ?? 'A',
      victimTeam: victim.team,
      killerIsLocal: !!killer?.isLocal,
      victimIsLocal: victim.isLocal,
    });
    if (this.mode === 'tdm') {
      if (killer?.team === 'A') this.clock.scoreA++;
      else if (killer?.team === 'B') this.clock.scoreB++;
    }
    if (victim.isLocal) this.callbacks.onLoadoutChanged();
    this.scheduleRespawn(victim);
    if (victim.isBot) {
      const bot = this.bots.find((b) => b.combatant === victim);
      if (bot && !this.isRespawnMode) bot.rig.group.visible = true;
    }
  }

  private checkRoundEnd() {
    if (this.clock.phase !== 'live' || this.mode !== 'defusal') return;
    const attackersAlive = this.combatants.filter((c) => c.side === 'attackers' && c.alive).length;
    const defendersAlive = this.combatants.filter((c) => c.side === 'defenders' && c.alive).length;
    if (this.bomb.state.state === 'planted') {
      if (defendersAlive === 0) this.finishRound(this.attackTeam, 'Defenders eliminated');
    } else {
      if (attackersAlive === 0) this.finishRound(this.defendTeam, 'Attackers eliminated');
      else if (defendersAlive === 0) this.finishRound(this.attackTeam, 'Defenders eliminated');
    }
    // clock may have ended the round on time; the update loop reports it via phase transition
  }

  private finishRound(winner: Team | null, reason: string) {
    if (this.clock.phase !== 'live') return;
    this.clock.endRound(winner, reason);
    this.notifyRoundEnd(winner, reason);
  }

  private notifyRoundEnd(winner: Team | null, reason: string) {
    if (this.notifiedRound === this.clock.round) return;
    this.notifiedRound = this.clock.round;
    const losing = winner ? otherTeam(winner) : null;
    for (const c of this.combatants) {
      if (winner && c.team === winner) {
        c.money = Math.min(ECONOMY.maxMoney, c.money + ECONOMY.winReward);
      } else if (losing && c.team === losing) {
        c.money = Math.min(ECONOMY.maxMoney, c.money + lossReward(this.lossStreak[c.team]));
      }
    }
    if (winner) this.lossStreak[otherTeam(winner)]++;
    if (losing && winner) this.lossStreak[winner] = 0;
    const localWon = winner === this.player.team;
    this.audio.play(localWon ? 'roundWin' : 'roundLoss');
    this.callbacks.onFeed(`${winner === this.attackTeam ? 'Attackers' : 'Defenders'} win — ${reason}`);
    this.callbacks.onRoundEnd(winner, reason, this.clock.scoreA, this.clock.scoreB);
    void this.clock.history;
  }

  private advanceRound() {
    this.clock.nextRound(() => this.swapSides());
    if (this.clock.phase === 'matchEnd') {
      this.emitMatchEnd();
      return;
    }
    this.bomb.state.state = 'carried';
    this.beginRound(false);
  }

  private emitMatchEnd() {
    if (this.notifiedMatch) return;
    this.notifiedMatch = true;
    let winner: Team | null;
    let scoreA = this.clock.scoreA;
    let scoreB = this.clock.scoreB;
    if (this.mode === 'ffa') {
      const leader = [...this.combatants].sort((a, b) => b.kills - a.kills)[0];
      winner = leader ? (leader.isLocal ? this.player.team : otherTeam(this.player.team)) : null;
      scoreA = leader?.kills ?? 0;
      scoreB = 0;
    } else {
      winner = scoreA === scoreB ? null : scoreA > scoreB ? 'A' : 'B';
    }
    this.audio.play(winner === this.player.team ? 'matchWin' : 'matchLoss');
    this.callbacks.onMatchEnd(winner, scoreA, scoreB);
    this.callbacks.onPhaseChange('matchEnd');
  }

  private checkDeathmatch() {
    if (this.mode === 'practice') return;
    if (this.clock.phase !== 'live') return;
    if (this.mode === 'tdm') {
      if (this.clock.scoreA >= this.config.scoreLimit || this.clock.scoreB >= this.config.scoreLimit) {
        this.clock.endMatch(this.clock.scoreA >= this.config.scoreLimit ? 'A' : 'B');
        this.emitMatchEnd();
      }
    } else if (this.mode === 'ffa') {
      const leader = [...this.combatants].sort((a, b) => b.kills - a.kills)[0];
      if (leader && leader.kills >= this.config.scoreLimit) {
        this.clock.endMatch(leader.team);
      }
    }
  }

  // ---------- public helpers for HUD / Game ----------

  get phase(): MatchPhase {
    return this.clock.phase;
  }

  get displayTimer(): number {
    if (this.isDefusal) {
      if (this.bomb.state.state === 'planted') return Math.max(0, this.bomb.state.timer);
      return Math.max(0, this.clock.timer);
    }
    return Math.max(0, this.clock.matchTimer);
  }

  get weaponsEnabled(): boolean {
    if (this.clock.phase === 'live' || this.mode === 'practice') return true;
    return false;
  }

  get movementEnabled(): boolean {
    return this.clock.phase === 'live' || this.mode === 'practice';
  }

  get plant(): number {
    return this.plantProgress;
  }

  get defuse(): number {
    return this.defuseProgress;
  }

  get bombPlanted(): boolean {
    return this.bomb.state.state === 'planted';
  }

  get round(): number {
    return this.clock.round;
  }

  get scoreA(): number {
    return this.clock.scoreA;
  }

  get scoreB(): number {
    return this.clock.scoreB;
  }

  get scoreRows(): SessionRow[] {
    return this.combatants.map((c) => ({
      name: c.name,
      team: c.team,
      kills: c.kills,
      deaths: c.deaths,
      alive: c.alive,
      isLocal: c.isLocal,
      money: c.money,
    }));
  }

  requestReload(): void {
    /* weapon system owns offline reload timing; the server owns it online */
  }

  get defuseNeedsKit(): boolean {
    return this.mode === 'defusal' && !this.player.hasKit && this.bomb.state.state === 'planted';
  }

  get localRespawnIn(): number {
    const t = this.respawns.find((r) => r.combatant === this.player);
    return t ? Math.max(0, t.at - this.timeSec) : 0;
  }

  get aliveCounts(): { a: number; b: number } {
    let a = 0;
    let b = 0;
    for (const c of this.combatants) {
      if (!c.alive) continue;
      if (c.team === 'A') a++;
      else b++;
    }
    return { a, b };
  }

  get objectivePrompt(): string {
    if (!this.isDefusal) return '';
    if (this.clock.phase === 'freeze') return 'Buy phase';
    if (this.bomb.state.state === 'planted') {
      return this.player.side === 'defenders' ? 'Defuse the device' : 'Defend the device';
    }
    if (this.player.hasBomb) return 'Carry the device to A or B';
    return this.player.side === 'attackers' ? 'Eliminate defenders / plant the device' : 'Defend A and B';
  }

  get canBuyNow(): boolean {
    if (this.mode === 'practice') return this.player.alive;
    if (!this.player.alive) return false;
    if (this.isDefusal) return this.clock.phase === 'freeze';
    return true;
  }

  buy(item: WeaponId | 'armor' | 'kit'): BuyItemResult {
    if (!this.canBuyNow) return { ok: false, message: 'Cannot buy right now' };
    const p = this.player;
    if (this.mode === 'practice') {
      if (item === 'armor') {
        p.armor = 100;
        return { ok: true, message: 'Kevlar equipped' };
      }
      if (item === 'kit') {
        p.hasKit = true;
        return { ok: true, message: 'Defuse kit equipped' };
      }
      const def = WEAPONS[item];
      if (!def || def.slot === 'melee') return { ok: false, message: 'Invalid item' };
      p.giveWeapon(item);
      p.weapon = item;
      p.resetAmmo();
      this.audio.play('buy');
      this.callbacks.onLoadoutChanged();
      return { ok: true, message: `${def.name} equipped` };
    }
    if (item === 'armor') {
      if (p.armor >= 100) return { ok: false, message: 'Kevlar already equipped' };
      if (p.money < 650) return { ok: false, message: 'Not enough funds' };
      p.money -= 650;
      p.armor = 100;
      this.audio.play('buy');
      return { ok: true, message: 'Kevlar equipped' };
    }
    if (item === 'kit') {
      if (p.side !== 'defenders') return { ok: false, message: 'Defuse kits are defender-only' };
      if (p.hasKit) return { ok: false, message: 'Kit already equipped' };
      if (p.money < 400) return { ok: false, message: 'Not enough funds' };
      p.money -= 400;
      p.hasKit = true;
      this.audio.play('buy');
      return { ok: true, message: 'Defuse kit equipped' };
    }
    const def = WEAPONS[item];
    if (!def || def.slot === 'melee') return { ok: false, message: 'Invalid item' };
    if (p.loadout.includes(item)) return { ok: false, message: 'Already owned' };
    if (p.money < def.price) return { ok: false, message: 'Not enough funds' };
    p.money -= def.price;
    p.giveWeapon(item);
    p.weapon = item;
    p.resetAmmo();
    this.audio.play('buy');
    this.callbacks.onLoadoutChanged();
    return { ok: true, message: `${def.name} acquired` };
  }

  alliesOfLocal(): Combatant[] {
    if (this.mode === 'ffa' || this.mode === 'practice') return [this.player];
    return this.combatants.filter((c) => c.team === this.player.team);
  }

  isAlly(c: Combatant): boolean {
    return this.mode !== 'ffa' && c.team === this.player.team;
  }

  scoreboard(): Combatant[] {
    return [...this.combatants].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  }

  dispose() {
    this.bomb.dispose(this.scene);
    for (const bot of this.bots) bot.dispose(this.scene);
    for (const t of this.thrown) {
      this.scene.remove(t.mesh);
      t.mesh.geometry.dispose();
      (t.mesh.material as THREE.Material).dispose();
    }
    this.thrown = [];
    this.audio.stopAmbient();
  }
}
