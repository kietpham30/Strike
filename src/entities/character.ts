import * as THREE from 'three';
import type { WeaponId } from '@/shared/weapons';
import type { Team, Side } from '@/shared/protocol';
import type { MaterialSet } from '@/rendering/materials';

const skinMat = new THREE.MeshStandardMaterial({ color: 0x8d6b52, roughness: 0.8, metalness: 0 });
const bootMat = new THREE.MeshStandardMaterial({ color: 0x1c1d1e, roughness: 0.85 });
const gloveMat = new THREE.MeshStandardMaterial({ color: 0x242526, roughness: 0.8 });
const vestMat = new THREE.MeshStandardMaterial({ color: 0x3c4034, roughness: 0.85, metalness: 0.05 });
const helmetMat = new THREE.MeshStandardMaterial({ color: 0x32362c, roughness: 0.7, metalness: 0.1 });
const gunBodyMat = new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.55, metalness: 0.6 });
const gunPolyMat = new THREE.MeshStandardMaterial({ color: 0x33373b, roughness: 0.7 });
const visorMat = new THREE.MeshStandardMaterial({ color: 0x12303a, roughness: 0.15, metalness: 0.6 });

const TEAM_COLORS: Record<Team, number> = {
  A: 0xff9a3c,
  B: 0x43c7ff,
};

export interface RigState {
  speed: number;
  crouch: boolean;
  alive: boolean;
  firing: boolean;
  reloading: boolean;
}

export class CharacterRig {
  group = new THREE.Group();
  nameTag: THREE.Sprite;
  team: Team;
  side: Side;
  name: string;
  private torso = new THREE.Group();
  private hips = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private head = new THREE.Group();
  private gunHolder = new THREE.Group();
  private gunGroup: THREE.Group | null = null;
  private weapon: WeaponId = 'pistol';
  private vest: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private armbandMat: THREE.MeshStandardMaterial;
  private walkPhase = 0;
  private fireKick = 0;
  private hitTimer = 0;
  private deathT = 0;
  private alive = true;
  private tagCanvas: HTMLCanvasElement;
  private tagTexture: THREE.CanvasTexture;
  private baseVestColor = new THREE.Color(0x3c4034);
  private materials: MaterialSet;

  constructor(team: Team, side: Side, name: string, materials: MaterialSet) {
    this.team = team;
    this.side = side;
    this.name = name;
    this.materials = materials;
    this.vest = vestMat.clone();
    this.accentMat = new THREE.MeshStandardMaterial({
      color: TEAM_COLORS[team],
      roughness: 0.5,
      metalness: 0.3,
      emissive: TEAM_COLORS[team],
      emissiveIntensity: 0.25,
    });
    this.armbandMat = new THREE.MeshStandardMaterial({
      color: TEAM_COLORS[team],
      roughness: 0.7,
      emissive: TEAM_COLORS[team],
      emissiveIntensity: 0.8,
    });

    const make = (
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    // hips & torso
    this.hips.position.y = 0.95;
    this.torso.position.y = 0.35;
    const pelvis = make(0.36, 0.22, 0.24, vestMat, 0, 0.0, 0);
    const chest = make(0.44, 0.5, 0.28, this.vest, 0, 0.38, 0);
    const plate = make(0.34, 0.3, 0.06, this.accentMat, 0, 0.4, -0.16);
    const backpack = make(0.3, 0.34, 0.16, vestMat, 0, 0.38, 0.21);
    const antenna = make(0.012, 0.5, 0.012, gunBodyMat, 0.12, 0.72, 0.22);
    this.torso.add(pelvis, chest, plate, backpack, antenna);

    // head
    this.head.position.y = 0.72;
    const neck = make(0.12, 0.1, 0.12, skinMat, 0, 0.0, 0);
    const face = make(0.19, 0.22, 0.2, skinMat, 0, 0.13, 0);
    const helmet = make(0.24, 0.14, 0.26, helmetMat, 0, 0.24, 0.01);
    const visor = make(0.16, 0.06, 0.02, visorMat, 0, 0.15, -0.105);
    const ear = make(0.05, 0.07, 0.06, helmetMat, 0.1, 0.12, 0.02);
    const ear2 = ear.clone();
    ear2.position.x = -0.1;
    this.head.add(neck, face, helmet, visor, ear, ear2);
    this.torso.add(this.head);

    // arms pivot at shoulders
    this.armL.position.set(-0.29, 0.55, 0);
    this.armR.position.set(0.29, 0.55, 0);
    const upperL = make(0.13, 0.3, 0.15, vestMat, 0, -0.15, 0);
    const lowerL = make(0.11, 0.28, 0.12, gloveMat, 0, -0.4, -0.05);
    const upperR = make(0.13, 0.3, 0.15, vestMat, 0, -0.15, 0);
    const lowerR = make(0.11, 0.28, 0.12, gloveMat, 0, -0.4, -0.08);
    const band = make(0.135, 0.05, 0.155, this.armbandMat, 0, -0.24, 0);
    this.armL.add(upperL, lowerL);
    this.armR.add(upperR, band, lowerR);
    this.torso.add(this.armL, this.armR);

    // gun
    this.gunHolder.position.set(0.16, 0.42, -0.16);
    this.torso.add(this.gunHolder);
    this.setWeapon('pistol');

    // legs pivot at hips
    this.legL.position.set(-0.13, 0, 0);
    this.legR.position.set(0.13, 0, 0);
    const thighL = make(0.17, 0.45, 0.2, vestMat, 0, -0.24, 0);
    const shinL = make(0.14, 0.45, 0.16, vestMat, 0, -0.68, 0);
    const bootL = make(0.15, 0.12, 0.24, bootMat, 0, -0.88, -0.04);
    const kneeL = make(0.15, 0.08, 0.18, this.accentMat, 0, -0.46, -0.02);
    this.legL.add(thighL, shinL, bootL, kneeL);
    const thighR = make(0.17, 0.45, 0.2, vestMat, 0, -0.24, 0);
    const shinR = make(0.14, 0.45, 0.16, vestMat, 0, -0.68, 0);
    const bootR = make(0.15, 0.12, 0.24, bootMat, 0, -0.88, -0.04);
    this.legR.add(thighR, shinR, bootR);

    this.group.add(this.hips, this.legL, this.legR, this.torso);

    // name tag
    this.tagCanvas = document.createElement('canvas');
    this.tagCanvas.width = 256;
    this.tagCanvas.height = 64;
    this.tagTexture = new THREE.CanvasTexture(this.tagCanvas);
    this.tagTexture.colorSpace = THREE.SRGBColorSpace;
    this.nameTag = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.tagTexture, transparent: true, depthWrite: false }),
    );
    this.nameTag.position.y = 2.05;
    this.nameTag.scale.set(1.4, 0.35, 1);
    this.group.add(this.nameTag);
    this.drawNameTag();
  }

  private drawNameTag() {
    const ctx = this.tagCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 64);
    ctx.font = 'bold 30px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const color = this.team === 'A' ? '#ffb46b' : '#7ddcff';
    ctx.fillStyle = 'rgba(8,10,12,0.55)';
    const w = Math.min(240, ctx.measureText(this.name).width + 24);
    ctx.fillRect(128 - w / 2, 10, w, 44);
    ctx.fillStyle = color;
    ctx.fillText(this.name, 128, 34);
    this.tagTexture.needsUpdate = true;
  }

  setName(name: string) {
    this.name = name;
    this.drawNameTag();
  }

  setTeam(team: Team, side: Side) {
    this.team = team;
    this.side = side;
    this.accentMat.color.setHex(TEAM_COLORS[team]);
    this.accentMat.emissive.setHex(TEAM_COLORS[team]);
    this.armbandMat.color.setHex(TEAM_COLORS[team]);
    this.armbandMat.emissive.setHex(TEAM_COLORS[team]);
    this.drawNameTag();
  }

  setWeapon(id: WeaponId) {
    if (this.weapon === id && this.gunGroup) return;
    this.weapon = id;
    if (this.gunGroup) {
      this.gunHolder.remove(this.gunGroup);
      this.gunGroup.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      this.gunGroup = null;
    }
    const g = new THREE.Group();
    const mk = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
      return m;
    };
    switch (id) {
      case 'shotgun':
        mk(0.05, 0.07, 0.5, gunPolyMat, 0, 0, -0.3);
        mk(0.03, 0.03, 0.34, gunBodyMat, 0, 0.045, -0.5);
        break;
      case 'sniper':
      case 'lmg':
        mk(0.06, 0.08, 0.75, gunPolyMat, 0, 0, -0.42);
        mk(0.03, 0.03, 0.28, gunBodyMat, 0, 0.01, -0.75);
        mm(0.035, 0.035, 0.16, 0, 0.09, -0.3);
        break;
      case 'knife':
        mk(0.03, 0.04, 0.16, gunBodyMat, 0, 0, -0.1);
        break;
      case 'grenade':
      case 'smoke':
        mk(0.07, 0.1, 0.07, id === 'grenade' ? gunPolyMat : gunBodyMat, 0, 0, -0.05);
        break;
      case 'pistol':
        mk(0.035, 0.05, 0.17, gunBodyMat, 0, 0.01, -0.12);
        mk(0.03, 0.08, 0.04, gunPolyMat, 0, -0.05, -0.02);
        break;
      default:
        mk(0.05, 0.065, 0.42, gunBodyMat, 0, 0, -0.24);
        mk(0.035, 0.16, 0.08, gunPolyMat, 0, -0.09, -0.1);
        mk(0.045, 0.055, 0.16, gunPolyMat, 0, -0.01, 0.05);
        break;
    }
    function mm(w: number, h: number, d: number, x: number, y: number, z: number) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gunBodyMat);
      m.position.set(x, y, z);
      g.add(m);
    }
    this.gunGroup = g;
    this.gunHolder.add(g);
  }

  update(dt: number, state: RigState) {
    if (state.alive !== this.alive) {
      this.alive = state.alive;
      this.deathT = 0;
      this.group.rotation.z = 0;
      this.group.position.y = 0;
      this.nameTag.visible = state.alive && this.nameTag.userData.visible !== false;
    }
    this.hitTimer = Math.max(0, this.hitTimer - dt);
    this.vest.emissive.setHex(0x000000);
    if (this.hitTimer > 0) this.vest.emissive.setHex(0x882222);

    if (!state.alive) {
      this.deathT = Math.min(1, this.deathT + dt * 3.2);
      const t = this.deathT;
      this.group.rotation.z = -t * 1.45;
      this.group.position.y = -Math.max(0, t - 0.6) * 0.25;
      this.head.rotation.x = 0;
      this.armL.rotation.set(0, 0, 0.6 * t);
      this.armR.rotation.set(0, 0, -0.6 * t);
      this.legL.rotation.set(0, 0, 0.3 * t);
      this.legR.rotation.set(0, 0, -0.2 * t);
      this.torso.rotation.x = 0;
      return;
    }

    const speed = state.speed;
    const run = Math.min(1.4, speed / 5);
    this.walkPhase += dt * (2.2 + run * 6.5) * (speed > 0.4 ? 1 : 0.18);
    const swing = Math.sin(this.walkPhase) * 0.62 * Math.max(0.08, run);
    const bob = Math.abs(Math.cos(this.walkPhase)) * 0.035 * run;

    if (state.crouch) {
      this.torso.position.y = 0.35 - 0.28;
      this.hips.position.y = 0.95 - 0.28;
      this.legL.rotation.x = -0.85;
      this.legR.rotation.x = -0.85;
      this.legL.position.z = 0.12;
      this.legR.position.z = 0.12;
      this.torso.rotation.x = 0.28;
      this.head.rotation.x = -0.22;
    } else {
      this.torso.position.y = 0.35 + bob;
      this.hips.position.y = 0.95;
      this.legL.rotation.x = swing;
      this.legR.rotation.x = -swing;
      this.legL.position.z = 0;
      this.legR.position.z = 0;
      this.torso.rotation.x = 0;
      this.head.rotation.x = 0;
    }

    // arms: right hand on grip, left supporting forearm
    this.armR.rotation.set(0.9 + Math.sin(this.walkPhase) * 0.05 * run, 0, -0.18);
    this.armL.rotation.set(1.15 - Math.sin(this.walkPhase) * 0.06 * run, 0.35, 0.32);
    this.head.rotation.y = Math.sin(this.walkPhase * 0.5) * 0.06 * run;

    this.fireKick = Math.max(0, this.fireKick - dt * 6);
    if (state.firing) this.fireKick = Math.min(1, this.fireKick + dt * 8);
    this.torso.position.z = -this.fireKick * 0.03;

    if (this.gunGroup) this.gunGroup.position.z = -this.fireKick * 0.04;
    if (state.reloading) {
      this.armL.rotation.x = 0.7;
      this.armL.rotation.z = 0.9;
    }
  }

  hitFlash() {
    this.hitTimer = 0.15;
  }

  setTagVisible(v: boolean) {
    this.nameTag.userData.visible = v;
    this.nameTag.visible = v;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.vest.dispose();
    this.accentMat.dispose();
    this.armbandMat.dispose();
    this.tagTexture.dispose();
    (this.nameTag.material as THREE.SpriteMaterial).dispose();
  }
}
