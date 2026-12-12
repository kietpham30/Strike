import * as THREE from 'three';
import type { WeaponId } from '@/shared/weapons';
import { WEAPONS } from '@/shared/weapons';
import type { Vec3 } from '@/shared/math';
import { clamp } from '@/shared/math';
import type { LocalPlayer } from '../combatant';
import type { MaterialSet } from '@/rendering/materials';
import type { GameSettings } from '@/core/settings';
import { buildWeaponModel, type WeaponModel } from './viewmodel';

export interface WeaponHooks {
  onFire(origin: Vec3, dir: Vec3, id: WeaponId, scoped: boolean): void;
  onMuzzle(worldPos: Vec3, id: WeaponId): void;
  onEmpty(id: WeaponId): void;
  onReloadStart(id: WeaponId): void;
  onReloadEnd(id: WeaponId): void;
  onSwitch(id: WeaponId): void;
  onThrow(id: 'grenade' | 'smoke', origin: Vec3, dir: Vec3): void;
  onInspect(id: WeaponId): void;
}

export interface WeaponControls {
  firing: boolean;
  ads: boolean;
  reload: boolean;
  inspect: boolean;
}

const HIP = new THREE.Vector3(0.17, -0.155, -0.3);
const ADS = new THREE.Vector3(0.001, -0.082, -0.22);

export class WeaponSystem {
  player: LocalPlayer;
  container = new THREE.Group();
  private model: WeaponModel | null = null;
  private materials: MaterialSet;
  private settings: GameSettings;
  private hooks: WeaponHooks;

  private kick = 0;
  private kickRot = 0;
  private fireAnim = 0;
  private flashTimer = 0;
  private reloadT = 0;
  private reloadDuration = 0;
  private inspecting = 0;
  private equipT = 1;
  private sway = new THREE.Vector2();
  private adsBlend = 0;
  private lastWeapon: WeaponId = 'pistol';
  private prevFiring = false;
  private fireHeld = false;
  private switchCooldown = 0;
  private time = 0;

  reloading = false;

  constructor(
    player: LocalPlayer,
    camera: THREE.PerspectiveCamera,
    materials: MaterialSet,
    settings: GameSettings,
    hooks: WeaponHooks,
  ) {
    this.player = player;
    this.materials = materials;
    this.settings = settings;
    this.hooks = hooks;
    camera.add(this.container);
    this.equip(player.weapon);
  }

  get currentId(): WeaponId {
    return this.player.weapon;
  }

  private disposeModel() {
    if (!this.model) return;
    this.container.remove(this.model.group);
    this.model.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
      }
      if (o instanceof THREE.Sprite) {
        (o.material as THREE.SpriteMaterial).map?.dispose();
        (o.material as THREE.SpriteMaterial).dispose();
      }
    });
    this.model = null;
  }

  equip(id: WeaponId, silent = false) {
    if (!this.player.loadout.includes(id)) return false;
    this.disposeModel();
    this.model = buildWeaponModel(id, this.materials, this.settings.skin);
    this.player.weapon = id;
    this.container.add(this.model.group);
    this.equipT = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.inspecting = 0;
    this.prevFiring = true;
    this.switchCooldown = 0.32;
    if (!silent) this.hooks.onSwitch(id);
    return true;
  }

  switchTo(id: WeaponId, now: number): boolean {
    if (id === this.player.weapon) return false;
    if (!this.player.loadout.includes(id)) return false;
    this.lastWeapon = this.player.weapon;
    this.player.nextFireAt = now + 0.32;
    return this.equip(id);
  }

  cycle(now: number, dir: number): void {
    const list = this.player.loadout;
    if (list.length < 2) return;
    const idx = Math.max(0, list.indexOf(this.player.weapon));
    const next = list[(idx + dir + list.length) % list.length];
    if (next && next !== this.player.weapon) this.switchTo(next, now);
  }

  reload(): void {
    const def = WEAPONS[this.player.weapon];
    const ammo = this.player.ammo.get(this.player.weapon);
    if (!def || !ammo || this.player.weapon === 'knife') return;
    if (this.reloading || ammo.mag >= def.magSize || ammo.reserve <= 0) return;
    this.reloading = true;
    this.reloadT = 0;
    this.reloadDuration = def.reloadTime;
    this.inspecting = 0;
    this.hooks.onReloadStart(this.player.weapon);
  }

  private finishReload() {
    this.reloading = false;
    const def = WEAPONS[this.player.weapon];
    const ammo = this.player.ammo.get(this.player.weapon);
    if (def && ammo) {
      const need = def.magSize - ammo.mag;
      const take = Math.min(need, ammo.reserve);
      ammo.mag += take;
      ammo.reserve -= take;
    }
    this.hooks.onReloadEnd(this.player.weapon);
  }

  get reloadProgress(): number {
    if (!this.reloading) return 0;
    return clamp(this.reloadT / this.reloadDuration, 0, 1);
  }

  update(dt: number, now: number, ctrl: WeaponControls): void {
    this.time += dt;
    this.equipT = Math.min(1, this.equipT + dt * 2.6);
    this.switchCooldown = Math.max(0, this.switchCooldown - dt);
    const def = WEAPONS[this.player.weapon];
    const ammo = this.player.ammo.get(this.player.weapon);

    if (this.reloading) {
      this.reloadT += dt;
      if (this.reloadT >= this.reloadDuration) this.finishReload();
    }
    if (this.inspecting > 0) {
      this.inspecting = Math.max(0, this.inspecting - dt);
    }

    const canAds = !!def && def.slot !== 'utility' && this.player.weapon !== 'knife' && this.player.alive;
    this.adsBlend += ((ctrl.ads && canAds ? 1 : 0) - this.adsBlend) * Math.min(1, 14 * dt);
    this.player.rig.adsTarget = ctrl.ads && canAds;
    this.player.rig.scopeTarget = ctrl.ads && this.player.weapon === 'sniper';

    if (ctrl.reload && !this.reloading) this.reload();
    if (ctrl.inspect && this.inspecting <= 0 && !this.reloading) {
      this.inspecting = 1.5;
      this.hooks.onInspect(this.player.weapon);
    }

    if (this.player.weapon === 'grenade' || this.player.weapon === 'smoke') {
      if (ctrl.firing && !this.prevFiring && this.switchCooldown <= 0 && this.player.alive) {
        const origin = this.player.eyePos();
        const dir = this.player.forwardDir();
        this.hooks.onThrow(this.player.weapon, origin, dir);
        this.player.loadout = this.player.loadout.filter((w) => w !== this.player.weapon);
        this.player.ammo.delete(this.player.weapon);
        const candidates: WeaponId[] = [this.lastWeapon, 'rifle', 'smg', 'shotgun', 'lmg', 'pistol', 'knife'];
        const fallback = candidates.find((w) => this.player.loadout.includes(w)) ?? this.player.loadout[0] ?? 'knife';
        this.equip(fallback, true);
      }
      this.prevFiring = ctrl.firing;
      this.animate(dt, def, 0);
      return;
    }

    const canShoot = this.player.alive && !this.reloading && this.inspecting < 1.2;
    if (ctrl.firing && canShoot) {
      const semi = def && !def.automatic;
      const trigger = semi ? !this.prevFiring : true;
      if (trigger && now >= this.player.nextFireAt) {
        if (this.player.weapon === 'knife' || (ammo && ammo.mag > 0)) {
          this.shoot(now, def, ammo?.mag ?? 0);
        } else {
          this.hooks.onEmpty(this.player.weapon);
          this.player.nextFireAt = now + 0.35;
          if (ammo && ammo.reserve > 0) this.reload();
        }
      }
    }
    this.prevFiring = ctrl.firing;

    this.animate(dt, def, Math.hypot(this.player.vel.x, this.player.vel.z));
  }

  private shoot(now: number, def: (typeof WEAPONS)[WeaponId], magLeft: number): void {
    const interval = 60 / Math.max(1, def.rpm);
    this.player.nextFireAt = now + interval;

    const ammo = this.player.ammo.get(this.player.weapon);
    if (ammo && this.player.weapon !== 'knife') ammo.mag = Math.max(0, magLeft - 1);

    const scoped = this.player.scoped;
    const hspeed = Math.hypot(this.player.vel.x, this.player.vel.z);
    const moveFactor = clamp(hspeed / 5.7, 0, 1);
    let spread = def.spread + def.moveSpread * moveFactor;
    if (!this.player.grounded) spread += 0.045;
    if (this.player.crouching) spread *= 0.72;
    if (this.player.rig.ads > 0.5) spread *= def.id === 'sniper' ? 0.02 : 0.4;
    if (def.id === 'sniper' && !this.player.rig.adsTarget) spread *= 4;

    const camera = this.player.rig.camera;
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const right = new THREE.Vector3().crossVectors(camDir, camera.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, camDir).normalize();
    const origin = this.player.eyePos();

    const pellets = def.pellets ?? 1;
    for (let i = 0; i < pellets; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * spread;
      const dir = new THREE.Vector3()
        .copy(camDir)
        .add(right.clone().multiplyScalar(Math.cos(ang) * rad))
        .add(up.clone().multiplyScalar(Math.sin(ang) * rad))
        .normalize();
      this.hooks.onFire(origin, { x: dir.x, y: dir.y, z: dir.z }, def.id, scoped);
    }

    const kickPitch = -def.recoil * (0.012 + Math.random() * 0.005) * (this.player.rig.ads > 0.5 ? 0.7 : 1);
    const kickYaw = (Math.random() - 0.5) * def.recoil * 0.006;
    this.player.addViewKick(kickPitch, kickYaw);
    this.kick = Math.min(0.09, this.kick + 0.02 * def.recoil);
    this.kickRot = Math.min(0.15, this.kickRot + 0.03 * def.recoil);
    this.fireAnim = 1;
    this.flashTimer = 0.045;
    if (this.model) {
      const wp = new THREE.Vector3();
      this.model.muzzle.getWorldPosition(wp);
      this.hooks.onMuzzle({ x: wp.x, y: wp.y, z: wp.z }, def.id);
    }
  }

  private animate(dt: number, def: (typeof WEAPONS)[WeaponId], speed: number): void {
    if (!this.model) return;
    const g = this.model.group;
    this.kick *= Math.exp(-14 * dt);
    this.kickRot *= Math.exp(-12 * dt);
    this.fireAnim = Math.max(0, this.fireAnim - dt * 10);
    this.flashTimer = Math.max(0, this.flashTimer - dt);

    const swayTarget = new THREE.Vector2(
      Math.sin(this.time * 1.3) * 0.0035,
      Math.cos(this.time * 1.7) * 0.003,
    );
    this.sway.lerp(swayTarget, Math.min(1, 4 * dt));

    const ads = this.adsBlend;
    const hipPos = HIP.clone();
    const adsPos = def && (def.id === 'sniper' || def.id === 'lmg') ? ADS.clone().add(new THREE.Vector3(0, -0.012, 0.02)) : ADS.clone();
    const base = hipPos.lerp(adsPos, ads);

    const bobAmp = Math.min(0.014, speed * 0.0022) * (1 - ads * 0.8);
    base.x += Math.sin(this.time * 9) * bobAmp + this.sway.x;
    base.y += Math.abs(Math.cos(this.time * 9)) * bobAmp + this.sway.y;

    let reloadDrop = 0;
    let reloadRot = 0;
    let reloadRoll = 0;
    if (this.reloading) {
      const t = this.reloadProgress;
      const curve = Math.sin(t * Math.PI);
      reloadDrop = -0.16 * curve;
      reloadRot = 0.55 * curve;
      reloadRoll = 0.4 * curve;
    }
    let inspectRotY = 0;
    let inspectRotZ = 0;
    if (this.inspecting > 0) {
      const t = 1 - this.inspecting / 1.5;
      const curve = Math.sin(t * Math.PI);
      inspectRotY = 0.9 * curve;
      inspectRotZ = -0.5 * curve;
      reloadDrop = -0.06 * curve;
    }
    const equipDrop = (1 - this.easeOut(this.equipT)) * -0.28;

    g.position.set(base.x, base.y + reloadDrop + equipDrop, base.z + this.kick * 0.5);
    g.rotation.set(
      -this.kickRot - reloadRot * 0.55 + this.fireAnim * 0.02,
      -0.03 + inspectRotY + reloadRoll * 0.15,
      inspectRotZ + reloadRoll * 0.2,
    );

    if (this.model.flash) {
      const s = this.flashTimer > 0 ? 1 : 0;
      (this.model.flash.material as THREE.SpriteMaterial).opacity = s;
      this.model.flash.scale.setScalar(0.2 + Math.random() * 0.15);
      (this.model.flash.material as THREE.SpriteMaterial).rotation = Math.random() * Math.PI;
    }
    if (this.model.flashLight) this.model.flashLight.intensity = this.flashTimer > 0 ? 12 : 0;

    if (this.model.magazine && this.model.magRest) {
      const t = this.reloading ? Math.sin(this.reloadProgress * Math.PI) : 0;
      this.model.magazine.position.y = this.model.magRest.y - t * 0.16;
      this.model.magazine.position.z = (this.model.magRest.z ?? 0) - t * 0.03;
    }

    this.container.visible = !this.player.scoped && this.player.alive;
  }

  private easeOut(t: number): number {
    return 1 - Math.pow(1 - t, 3);
  }

  dispose() {
    this.disposeModel();
    this.container.removeFromParent();
  }
}
