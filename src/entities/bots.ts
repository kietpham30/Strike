import * as THREE from 'three';
import type { BombState } from '@/gameplay/bomb';
import { WEAPONS, type WeaponId } from '@/shared/weapons';
import type { Team, Side, MatchPhase } from '@/shared/protocol';
import { v3, vdist, vnorm, clamp, type Vec3 } from '@/shared/math';
import type { World } from '@/world/world';
import { Combatant, type MoveInput } from '@/gameplay/combatant';
import type { MaterialSet } from '@/rendering/materials';
import { CharacterRig } from '@/entities/character';
import type { AudioManager } from '@/audio/audio';
import type { FxManager } from '@/rendering/effects';

export interface BotContext {
  now: number;
  phase: MatchPhase;
  world: World;
  fx: FxManager;
  audio: AudioManager;
  listenerPos: Vec3;
  listenerRight: Vec3;
  enemies: Combatant[];
  allies: Combatant[];
  bomb: BombState;
  round: number;
  onShoot(bot: Combatant, origin: Vec3, dir: Vec3, weapon: WeaponId): void;
}

const BOT_NAMES = [
  'Aegis',
  'Brim',
  'Cass',
  'Drift',
  'Echo',
  'Frost',
  'Grit',
  'Halo',
  'Ion',
  'Jax',
  'Kilo',
  'Lynx',
  'Mace',
  'Nova',
  'Onyx',
  'Pike',
  'Quill',
  'Rune',
  'Sable',
  'Talon',
];

let botCounter = 0;

export class Bot {
  combatant: Combatant;
  rig: CharacterRig;
  intent: 'none' | 'plant' | 'defuse' = 'none';
  siteGoal: 'A' | 'B' = 'A';
  holdPos: Vec3 | null = null;

  private world: World;
  private path: number[] = [];
  private pathIdx = 0;
  private repathTimer = 0;
  private target: Combatant | null = null;
  private seenTimer = 0;
  private reaction = 0;
  private fireTimer = 0;
  private burst = 0;
  private burstPause = 0;
  private reloadTimer = 0;
  private strafe = 1;
  private strafeTimer = 0;
  private stuckTimer = 0;
  private lastPos = v3();
  private wanderGoal: Vec3 | null = null;
  private wishJump = false;
  private debugTimer = 0;
  difficulty: number;

  constructor(
    name: string,
    team: Team,
    side: Side,
    world: World,
    pos: Vec3,
    scene: THREE.Scene,
    materials: MaterialSet,
    difficulty = 1,
  ) {
    this.combatant = new Combatant(`bot-${++botCounter}`, name, team, side, world, pos);
    this.combatant.isBot = true;
    this.world = world;
    this.difficulty = difficulty;
    this.rig = new CharacterRig(team, side, name, materials);
    this.rig.group.position.set(pos.x, pos.y, pos.z);
    scene.add(this.rig.group);
    this.lastPos = { ...pos };
  }

  resetForRound(pos: Vec3, side: Side, buy: boolean, money: number) {
    this.combatant.setSide(side);
    this.rig.setTeam(this.combatant.team, side);
    this.combatant.respawn(pos, true);
    this.combatant.money = money;
    this.intent = 'none';
    this.path = [];
    this.pathIdx = 0;
    this.target = null;
    this.repathTimer = 0;
    if (buy) this.buyWeapons();
    this.rig.group.visible = true;
    this.rig.group.rotation.set(0, 0, 0);
    this.rig.group.position.set(pos.x, pos.y, pos.z);
  }

  buyWeapons() {
    const c = this.combatant;
    const budget = c.money;
    c.loadout = ['pistol', 'knife'];
    c.weapon = 'pistol';
    if (budget >= 2700 && Math.random() > 0.25) {
      c.money -= WEAPONS.rifle.price;
      c.giveWeapon('rifle');
      c.weapon = 'rifle';
    } else if (budget >= 1500) {
      c.money -= WEAPONS.smg.price;
      c.giveWeapon('smg');
      c.weapon = 'smg';
    } else if (budget >= 1100 && Math.random() > 0.5) {
      c.money -= WEAPONS.shotgun.price;
      c.giveWeapon('shotgun');
      c.weapon = 'shotgun';
    } else if (budget >= 4200 && Math.random() > 0.8) {
      c.money -= WEAPONS.sniper.price;
      c.giveWeapon('sniper');
      c.weapon = 'sniper';
    }
    if (c.money >= 650) {
      c.money -= 650;
      c.armor = 100;
    }
    if (c.side === 'defenders' && c.money >= 400) {
      c.money -= 400;
      c.hasKit = true;
    }
    if (c.money >= 300) {
      c.money -= 300;
      c.giveWeapon('grenade');
    }
    c.resetAmmo();
    c.weapon = c.loadout.includes('rifle') ? 'rifle' : c.loadout.includes('smg') ? 'smg' : c.loadout.includes('shotgun') ? 'shotgun' : c.loadout.includes('sniper') ? 'sniper' : 'pistol';
  }

  private hasLOS(a: Vec3, b: Vec3): boolean {
    return this.world.lineOfSight(a, b);
  }

  private eye(): Vec3 {
    return this.combatant.eyePos();
  }

  private findTarget(ctx: BotContext): Combatant | null {
    let best: Combatant | null = null;
    let bestScore = Infinity;
    const eye = this.eye();
    for (const e of ctx.enemies) {
      if (!e.alive) continue;
      const d = vdist(eye, e.eyePos());
      if (d > 90) continue;
      const dir = vnorm({ x: e.eyePos().x - eye.x, y: e.eyePos().y - eye.y, z: e.eyePos().z - eye.z });
      if (this.hasLOS(eye, { x: e.pos.x, y: e.pos.y + e.eyeHeight() * 0.72, z: e.pos.z })) {
        if (ctx.fx.smokeBlocks(eye, { x: e.pos.x, y: e.pos.y + 1.2, z: e.pos.z })) continue;
        void dir;
        const score = d + (e.isLocal ? -2 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = e;
        }
      }
    }
    return best;
  }

  private aimAt(target: Combatant, ctx: BotContext, dt: number): boolean {
    const eye = this.eye();
    const aim = { x: target.pos.x, y: target.pos.y + 1.25, z: target.pos.z };
    const d = vdist(eye, aim);
    const wantedYaw = Math.atan2(-(aim.x - eye.x), -(aim.z - eye.z));
    const flat = Math.hypot(aim.x - eye.x, aim.z - eye.z);
    const wantedPitch = Math.atan2(aim.y - eye.y, flat);
    let dy = wantedYaw - this.combatant.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const turn = (5.2 + this.difficulty * 1.4) * dt;
    this.combatant.yaw += clamp(dy, -turn, turn);
    const dp = wantedPitch - this.combatant.pitch;
    this.combatant.pitch += clamp(dp, -turn, turn);
    return Math.abs(dy) < 0.08 && Math.abs(dp) < 0.12 && d < 90;
  }

  private shoot(target: Combatant, ctx: BotContext, dt: number) {
    const def = WEAPONS[this.combatant.weapon];
    if (!def || this.reloadTimer > 0) return;
    const ammo = this.combatant.ammo.get(this.combatant.weapon);
    if (ammo && ammo.mag <= 0) {
      this.reloadTimer = def.reloadTime;
      ammo.mag = def.magSize;
      return;
    }
    this.fireTimer -= dt;
    if (this.fireTimer > 0) return;
    if (this.burstPause > 0) {
      this.burstPause -= dt;
      return;
    }
    const eye = this.eye();
    const dist = vdist(eye, target.eyePos());
    const moving = Math.hypot(this.combatant.vel.x, this.combatant.vel.z);
    const baseError = (0.035 + moving * 0.004 + dist * 0.00045) / Math.max(0.6, this.difficulty);
    const aimY = target.pos.y + (Math.random() < 0.16 ? 1.55 : 1.15 + Math.random() * 0.35);
    const targetPos = {
      x: target.pos.x + (Math.random() - 0.5) * baseError * dist,
      y: aimY + (Math.random() - 0.5) * baseError * dist,
      z: target.pos.z + (Math.random() - 0.5) * baseError * dist,
    };
    const dir = vnorm({ x: targetPos.x - eye.x, y: targetPos.y - eye.y, z: targetPos.z - eye.z });
    ctx.onShoot(this.combatant, eye, dir, def.id);
    if (ammo && this.combatant.weapon !== 'knife') ammo.mag--;
    this.fireTimer = 60 / def.rpm;
    this.burst += 1;
    if (this.burst > 4 + Math.floor(Math.random() * 4) || def.id === 'sniper') {
      this.burst = 0;
      this.burstPause = def.id === 'sniper' ? 0.9 : 0.25 + Math.random() * 0.35;
    }
  }

  private moveToward(goal: Vec3, dt: number, run = true): void {
    const c = this.combatant;
    this.repathTimer -= dt;
    const direct = vdist(c.pos, goal);
    if (this.repathTimer <= 0) {
      this.repathTimer = 1.6 + Math.random() * 0.8;
      const path = this.world.findPath(c.pos, goal);
      this.path = path;
      this.pathIdx = 0;
    }
    let steer = goal;
    if (direct > 6 && this.path.length > 0) {
      while (this.pathIdx < this.path.length) {
        const node = this.world.nav.nodes[this.path[this.pathIdx]];
        if (Math.hypot(node.x - c.pos.x, node.z - c.pos.z) < 1.4) this.pathIdx++;
        else break;
      }
      if (this.pathIdx < this.path.length) {
        const node = this.world.nav.nodes[this.path[this.pathIdx]];
        steer = { x: node.x, y: 0, z: node.z };
      }
    }
    const dx = steer.x - c.pos.x;
    const dz = steer.z - c.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.4) {
      c.vel.x *= 0.6;
      c.vel.z *= 0.6;
      return;
    }
    if (dist > 2.5) {
      const wantYaw = Math.atan2(-dx, -dz);
      let dy = wantYaw - c.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      c.yaw += clamp(dy, -6 * dt, 6 * dt);
    }
    const fx = -Math.sin(c.yaw);
    const fz = -Math.cos(c.yaw);
    const rx = Math.cos(c.yaw);
    const rz = -Math.sin(c.yaw);
    const nx = dx / (dist || 1);
    const nz = dz / (dist || 1);
    const input: MoveInput = {
      forward: nx * fx + nz * fz,
      strafe: nx * rx + nz * rz,
      wishJump: this.wishJump,
      crouch: false,
      walk: !run,
    };
    this.wishJump = false;
    c.physics(dt, input);

    const moved = vdist(c.pos, this.lastPos);
    if (moved < 0.01 && dist > 1.2) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 0.55) {
        this.wishJump = true;
        this.stuckTimer = 0;
        this.repathTimer = 0;
      }
    } else this.stuckTimer = 0;
    this.lastPos = { ...c.pos };
  }

  private pickGoal(ctx: BotContext): Vec3 {
    const c = this.combatant;
    const sites = ctx.world.map.sites;
    const site = sites.find((s) => s.id === this.siteGoal) ?? sites[0];
    let goal = v3(site.x, 0, site.z);

    if (ctx.bomb.state === 'planted') {
      const bombPos = ctx.bomb.pos ?? goal;
      if (c.side === 'defenders') return { ...bombPos };
      const dir = vnorm({ x: c.pos.x - bombPos.x, y: 0, z: c.pos.z - bombPos.z });
      return { x: bombPos.x + dir.x * 7, y: 0, z: bombPos.z + dir.z * 7 };
    }
    if (c.side === 'defenders') {
      if (this.holdPos) return { ...this.holdPos };
      const node = ctx.world.nav.nodes.find((n) => n.site === this.siteGoal);
      return node ? v3(node.x, 0, node.z) : goal;
    }
    if (c.hasBomb) return goal;
    // escort carrier
    const carrier = ctx.allies.find((a) => a.alive && a.hasBomb);
    if (carrier && vdist(c.pos, carrier.pos) > 6) {
      return { ...carrier.pos };
    }
    if (ctx.bomb.state === 'dropped' && ctx.bomb.pos && c.alive) {
      return { ...ctx.bomb.pos };
    }
    return goal;
  }

  update(dt: number, ctx: BotContext): void {
    const c = this.combatant;
    this.reloadTimer = Math.max(0, this.reloadTimer - dt);
    this.rig.group.position.set(c.pos.x, c.pos.y, c.pos.z);
    this.rig.group.rotation.y = c.yaw;
    this.rig.setWeapon(c.weapon);
    if (!c.alive) {
      this.intent = 'none';
      this.rig.update(dt, { speed: 0, crouch: false, alive: false, firing: false, reloading: false });
      return;
    }
    this.rig.setTagVisible(this.sameSideAsLocal(ctx));

    if (ctx.phase === 'freeze' || ctx.phase === 'roundEnd' || ctx.phase === 'matchEnd') {
      this.combatant.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: true });
      this.rig.update(dt, {
        speed: 0,
        crouch: false,
        alive: true,
        firing: false,
        reloading: false,
      });
      return;
    }

    const enemy = this.findTarget(ctx);
    if (enemy) {
      if (this.seenTimer === 0) this.reaction = 0.22 + Math.random() * 0.28;
      this.seenTimer = 0.8;
      this.target = enemy;
    } else {
      this.seenTimer -= dt;
      if (this.seenTimer <= 0) this.target = null;
    }

    this.reaction = Math.max(0, this.reaction - dt);
    this.fireTimer = Math.max(0, this.fireTimer - dt);

    const phaseActive = ctx.phase === 'live' || ctx.phase === 'waiting';
    this.intent = 'none';

    if (this.target && this.target.alive && this.reaction <= 0 && phaseActive) {
      const t = this.target;
      const aimed = this.aimAt(t, ctx, dt);
      const dist = vdist(c.pos, t.pos);
      if (dist > 2.8 && dist < 45) {
        // strafe while fighting
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) {
          this.strafe = Math.random() < 0.5 ? -1 : 1;
          this.strafeTimer = 0.7 + Math.random() * 0.9;
        }
        const fx = -Math.sin(c.yaw);
        const fz = -Math.cos(c.yaw);
        const rx = Math.cos(c.yaw);
        const rz = -Math.sin(c.yaw);
        c.physics(dt, {
          forward: 0,
          strafe: this.strafe * 0.72,
          wishJump: false,
          crouch: false,
          walk: false,
        });
        void fx;
        void fz;
        void rx;
        void rz;
      } else {
        c.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: false });
      }
      this.lastPos = { ...c.pos };
      if (aimed) this.shoot(t, ctx, dt);
    } else {
      const goal = this.pickGoal(ctx);
      const site = ctx.world.siteAt(c.pos.x, c.pos.z);
      const bomb = ctx.bomb;
      if (
        c.side === 'attackers' &&
        c.hasBomb &&
        site &&
        site === this.siteGoal &&
        bomb.state === 'carried'
      ) {
        c.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: false });
        this.intent = 'plant';
      } else if (
        c.side === 'defenders' &&
        bomb.state === 'planted' &&
        bomb.pos &&
        vdist(c.pos, bomb.pos) < 1.6
      ) {
        c.physics(dt, { forward: 0, strafe: 0, wishJump: false, crouch: false, walk: false });
        this.intent = 'defuse';
      } else {
        const loot = ctx.bomb.state === 'dropped' && ctx.bomb.pos && c.side === 'attackers' ? ctx.bomb.pos : null;
        this.moveToward(loot ?? goal, dt);
      }
    }

    this.rig.update(dt, {
      speed: Math.hypot(c.vel.x, c.vel.z),
      crouch: c.crouching,
      alive: c.alive,
      firing: this.fireTimer > 60 / 600 && this.target != null,
      reloading: this.reloadTimer > 0,
    });
    if (this.debugTimer > 0) this.debugTimer -= dt;
  }

  private sameSideAsLocal(ctx: BotContext): boolean {
    const local = ctx.enemies.find((e) => e.isLocal) ?? ctx.allies.find((a) => a.isLocal);
    return local ? local.side === this.combatant.side : false;
  }

  hit(damage: number, headshot: boolean, attacker: string): boolean {
    const res = this.combatant.takeDamage(damage, headshot, 0.7);
    this.rig.hitFlash();
    return res.died;
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.rig.group);
    this.rig.dispose();
  }
}

export function botName(): string {
  return BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
}
