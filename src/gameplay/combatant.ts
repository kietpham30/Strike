import * as THREE from 'three';
import type { Team, Side } from '@/shared/protocol';
import type { Vec3 } from '@/shared/math';
import { clamp, v3 } from '@/shared/math';
import type { WeaponId } from '@/shared/weapons';
import { WEAPONS } from '@/shared/weapons';
import type { World } from '@/world/world';
import { CharacterCollider } from '@/physics/collision';

export interface MoveInput {
  forward: number;
  strafe: number;
  wishJump: boolean;
  crouch: boolean;
  walk: boolean;
}

export interface Ammo {
  mag: number;
  reserve: number;
}

export const STAND_HEIGHT = 1.72;
export const CROUCH_HEIGHT = 1.16;
export const EYE_STAND = 1.6;
export const EYE_CROUCH = 1.05;

export class Combatant {
  id: string;
  name: string;
  team: Team;
  side: Side;
  isBot = false;
  isLocal = false;

  pos: Vec3;
  vel: Vec3 = v3();
  yaw = 0;
  pitch = 0;
  height = STAND_HEIGHT;
  crouching = false;
  grounded = false;
  alive = true;
  hp = 100;
  armor = 0;
  money = 800;
  kills = 0;
  deaths = 0;
  score = 0;
  hasBomb = false;
  hasKit = false;
  protectedUntil = 0;

  weapon: WeaponId = 'pistol';
  loadout: WeaponId[] = ['pistol'];
  ammo = new Map<WeaponId, Ammo>();
  reloadEnd = 0;
  nextFireAt = 0;

  collider: CharacterCollider;
  world: World;
  private footstepTimer = 0;
  onFootstep?: (surface: string) => void;
  onLand?: (speed: number) => void;

  constructor(id: string, name: string, team: Team, side: Side, world: World, pos: Vec3) {
    this.id = id;
    this.name = name;
    this.team = team;
    this.side = side;
    this.world = world;
    this.pos = { ...pos };
    this.collider = new CharacterCollider(world.boxes, 0.38, STAND_HEIGHT);
    this.resetAmmo();
  }

  resetAmmo() {
    this.ammo.clear();
    for (const id of this.loadout) {
      const def = WEAPONS[id];
      if (!def) continue;
      if (id === 'knife') continue;
      this.ammo.set(id, { mag: def.magSize, reserve: def.magSize * (id === 'pistol' ? 4 : 3) });
    }
    const cur = this.ammo.get(this.weapon);
    if (!cur && this.weapon !== 'knife') this.weapon = this.loadout.find((w) => w !== 'knife') ?? 'knife';
  }

  giveWeapon(id: WeaponId) {
    if (id === 'knife' || id === 'grenade' || id === 'smoke') {
      if (!this.loadout.includes(id)) this.loadout.push(id);
      const def = WEAPONS[id];
      if (id !== 'knife') this.ammo.set(id, { mag: 1, reserve: 0 });
      return;
    }
    if (!this.loadout.includes(id)) this.loadout.push(id);
    const def = WEAPONS[id];
    this.ammo.set(id, { mag: def.magSize, reserve: def.magSize * 3 });
  }

  equip(id: WeaponId) {
    if (!this.loadout.includes(id)) return false;
    if (this.reloadEnd > performance.now()) return false;
    this.weapon = id;
    return true;
  }

  setSide(side: Side) {
    this.side = side;
  }

  get ammoState(): Ammo {
    return (
      this.ammo.get(this.weapon) ??
      this.ammo.get(this.loadout.find((w) => w !== 'knife' && this.ammo.has(w)) ?? 'pistol') ?? {
        mag: 0,
        reserve: 0,
      }
    );
  }

  eyeHeight(): number {
    return this.crouching ? EYE_CROUCH : EYE_STAND;
  }

  eyePos(): Vec3 {
    return v3(this.pos.x, this.pos.y + this.eyeHeight(), this.pos.z);
  }

  forwardDir(): Vec3 {
    const cp = Math.cos(this.pitch);
    return v3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  physics(dt: number, input: MoveInput): void {
    const cp = Math.cos(this.yaw);
    const sp = Math.sin(this.yaw);
    const cpS = cp;
    const spS = sp;
    // forward = (-sin yaw, -cos yaw); right = (cos yaw, -sin yaw)
    const fx = -spS;
    const fz = -cpS;
    const rx = cpS;
    const rz = -spS;
    let wish = v3(fx * input.forward + rx * input.strafe, 0, fz * input.forward + rz * input.strafe);
    const wl = Math.hypot(wish.x, wish.z);
    if (wl > 1e-4) {
      wish.x /= wl;
      wish.z /= wl;
    }

    const wantCrouch = input.crouch && this.alive;
    if (wantCrouch !== this.crouching) {
      if (!wantCrouch) {
        if (this.collider.canStand(this.pos.x, this.pos.y, this.pos.z, STAND_HEIGHT)) {
          this.crouching = false;
          this.height = STAND_HEIGHT;
          this.collider.setHeight(STAND_HEIGHT);
        }
      } else {
        this.crouching = true;
        this.height = CROUCH_HEIGHT;
        this.collider.setHeight(CROUCH_HEIGHT);
      }
    }

    const def = WEAPONS[this.weapon];
    let speed = input.walk ? 3.1 : 5.7;
    if (this.crouching) speed = 2.0;
    if (def && (def.id === 'sniper' || def.id === 'lmg')) speed *= 0.9;
    if (!this.alive) speed = 0;

    const accel = this.grounded ? (wl > 0.05 ? 13 : 11) : 2.4;
    const k = Math.min(1, accel * dt);
    this.vel.x += (wish.x * speed - this.vel.x) * k;
    this.vel.z += (wish.z * speed - this.vel.z) * k;

    if (input.wishJump && this.grounded && this.alive) {
      this.vel.y = 5.15;
      this.grounded = false;
    }
    this.vel.y -= 17.5 * dt;
    if (this.vel.y < -55) this.vel.y = -55;

    const wasAir = !this.grounded;
    const fallSpeed = this.vel.y;
    const res = this.collider.move(this.pos, this.vel, dt);
    this.pos = res.pos;
    this.vel = res.vel;
    this.grounded = res.grounded;

    if (wasAir && res.grounded && fallSpeed < -4) {
      this.onLand?.(Math.abs(fallSpeed));
    }

    const hspeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && hspeed > 1.2) {
      this.footstepTimer -= dt * (hspeed / 5.7);
      if (this.footstepTimer <= 0) {
        this.footstepTimer = this.crouching || input.walk ? 0.62 : 0.42;
        const ground = this.world.raycast(v3(this.pos.x, this.pos.y + 0.6, this.pos.z), v3(0, -1, 0), 2);
        this.onFootstep?.(ground?.surface ?? 'concrete');
      }
    } else {
      this.footstepTimer = 0;
    }
  }

  takeDamage(raw: number, headshot: boolean, armorPen: number): { hpLost: number; died: boolean } {
    if (!this.alive) return { hpLost: 0, died: false };
    let dmg = raw;
    if (this.armor > 0) {
      const absorbed = dmg * 0.5 * (1 - armorPen * 0.6);
      this.armor = Math.max(0, this.armor - dmg * 0.45);
      dmg -= absorbed;
    }
    const before = this.hp;
    this.hp = clamp(this.hp - dmg, 0, 100);
    const died = this.hp <= 0;
    if (died) this.alive = false;
    return { hpLost: before - this.hp, died };
  }

  respawn(pos: Vec3, full: boolean): void {
    this.pos = { ...pos };
    this.vel = v3();
    this.alive = true;
    this.hp = 100;
    if (full) {
      this.loadout = ['pistol'];
      this.weapon = 'pistol';
      this.armor = 0;
      this.hasBomb = false;
      this.hasKit = false;
    }
    this.crouching = false;
    this.height = STAND_HEIGHT;
    this.collider.setHeight(STAND_HEIGHT);
    this.reloadEnd = 0;
    this.resetAmmo();
  }
}

export interface CameraRig {
  camera: THREE.PerspectiveCamera;
  recoilPitch: number;
  recoilYaw: number;
  bobTime: number;
  landDip: number;
  ads: number;
  adsTarget: boolean;
  scopeTarget: boolean;
  scoped: boolean;
  baseFov: number;
}

export class LocalPlayer extends Combatant {
  rig: CameraRig;

  constructor(id: string, name: string, side: Side, world: World, pos: Vec3, camera: THREE.PerspectiveCamera, fov: number) {
    super(id, name, side === 'attackers' ? 'A' : 'B', side, world, pos);
    this.isLocal = true;
    this.rig = {
      camera,
      recoilPitch: 0,
      recoilYaw: 0,
      bobTime: 0,
      landDip: 0,
      ads: 0,
      adsTarget: false,
      scopeTarget: false,
      scoped: false,
      baseFov: fov,
    };
    this.onLand = (speed) => {
      this.rig.landDip = Math.min(0.09, speed * 0.012);
    };
  }

  setSide(side: Side) {
    this.side = side;
  }

  look(dx: number, dy: number, sensitivity: number, invertY: boolean) {
    const scale = this.rig.ads > 0.5 ? sensitivity * 0.62 : sensitivity;
    this.yaw -= dx * scale;
    this.pitch -= dy * scale * (invertY ? -1 : 1);
    this.pitch = clamp(this.pitch, -1.52, 1.52);
  }

  addViewKick(pitchKick: number, yawKick: number) {
    this.rig.recoilPitch += pitchKick;
    this.rig.recoilYaw += yawKick;
  }

  updateCamera(dt: number, fov: number): void {
    const rig = this.rig;
    rig.recoilPitch *= Math.exp(-9 * dt);
    rig.recoilYaw *= Math.exp(-9 * dt);
    rig.landDip *= Math.exp(-7 * dt);
    rig.bobTime += dt;

    const adsSpeed = 12;
    const targetAds = rig.adsTarget ? 1 : 0;
    rig.ads += (targetAds - rig.ads) * Math.min(1, adsSpeed * dt);
    rig.scoped = rig.scopeTarget && rig.ads > 0.8;

    const hspeed = Math.hypot(this.vel.x, this.vel.z);
    const bobAmp = this.grounded ? Math.min(0.045, hspeed * 0.006) * (1 - rig.ads * 0.7) : 0;
    const bobY = Math.sin(rig.bobTime * Math.PI * 2 * 1.7) * bobAmp;
    const bobX = Math.cos(rig.bobTime * Math.PI * 2 * 0.85) * bobAmp * 0.6;

    const eye = this.eyeHeight() - (this.crouching ? 0.02 : 0) - rig.ads * 0.04;
    const cam = rig.camera;
    cam.position.set(this.pos.x + bobX, this.pos.y + eye + bobY - rig.landDip, this.pos.z);
    cam.rotation.set(this.pitch + rig.recoilPitch, this.yaw + rig.recoilYaw, 0, 'YXZ');

    const targetFov = rig.scoped ? 32 : fov * (1 - 0.2 * rig.ads);
    cam.fov += (targetFov - cam.fov) * Math.min(1, 14 * dt);
    cam.updateProjectionMatrix();
  }

  get scoped(): boolean {
    return this.rig.scoped;
  }

  canFire(now: number): boolean {
    return this.alive && now >= this.nextFireAt && now >= this.reloadEnd;
  }
}
