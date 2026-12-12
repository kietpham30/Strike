import * as THREE from 'three';
import type { WeaponId } from '@/shared/weapons';
import { SKINS } from '@/shared/weapons';
import type { MaterialSet } from '@/rendering/materials';
import { makeRadialTexture } from '@/rendering/materials';

function part(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

function cyl(
  r: number,
  len: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  axis: 'x' | 'y' | 'z' = 'z',
  seg = 16,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.set(x, y, z);
  if (axis === 'z') m.rotation.x = Math.PI / 2;
  if (axis === 'x') m.rotation.z = Math.PI / 2;
  return m;
}

export interface WeaponModel {
  group: THREE.Group;
  muzzle: THREE.Object3D;
  flash: THREE.Sprite;
  flashLight: THREE.PointLight;
  magazine?: THREE.Object3D;
  magRest?: THREE.Vector3;
}

const skinGloveMat = new THREE.MeshStandardMaterial({ color: 0x2b2c2a, roughness: 0.85, metalness: 0.05 });
const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x3d4436, roughness: 0.95, metalness: 0 });

function addHands(group: THREE.Group, foregripZ: number, gripZ: number) {
  const right = part(0.055, 0.075, 0.2, skinGloveMat, 0.035, -0.09, gripZ + 0.03, -0.5);
  const left = part(0.055, 0.07, 0.19, skinGloveMat, -0.015, -0.055, foregripZ);
  const rArm = cyl(0.038, 0.26, sleeveMat, 0.075, -0.16, gripZ + 0.12, 'z', 10);
  const lArm = cyl(0.038, 0.26, sleeveMat, -0.06, -0.125, foregripZ + 0.14, 'z', 10);
  rArm.rotation.set(0.35, 0.25, 0);
  lArm.rotation.set(0.15, -0.45, 0);
  group.add(right, left, rArm, lArm);
}

export function buildWeaponModel(
  id: WeaponId,
  materials: MaterialSet,
  skinId = 'standard',
): WeaponModel {
  const skin = SKINS.find((s) => s.id === skinId) ?? SKINS[0];
  const metal = materials.gunMetal;
  const poly = materials.gunPolymer;
  const body = materials.accent(skin.color);
  const accentMat = materials.accent(skin.accent);
  const group = new THREE.Group();
  const muzzle = new THREE.Object3D();
  const magHolder = new THREE.Group();

  const flashTex = makeRadialTexture('rgba(255,245,210,1)', 'rgba(255,140,40,0)');
  const flash = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flashTex,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0,
    }),
  );
  flash.scale.set(0.28, 0.28, 0.28);
  flash.position.set(0, 0, -0.02);
  muzzle.add(flash);
  const flashLight = new THREE.PointLight(0xffb35e, 0, 5, 2);
  muzzle.add(flashLight);
  muzzle.add(flash);

  let restMag: THREE.Vector3 | undefined;

  switch (id) {
    case 'rifle': {
      group.add(part(0.075, 0.085, 0.36, body, 0, 0, -0.12));
      group.add(part(0.072, 0.072, 0.22, poly, 0, 0.004, -0.36));
      group.add(part(0.03, 0.016, 0.3, metal, 0, 0.052, -0.2));
      group.add(cyl(0.014, 0.24, metal, 0, 0.012, -0.55));
      group.add(cyl(0.021, 0.065, metal, 0, 0.012, -0.69));
      group.add(part(0.058, 0.09, 0.16, body, 0, -0.015, 0.08, -0.06));
      group.add(part(0.05, 0.05, 0.1, poly, 0, 0.045, 0.02, 0.2));
      group.add(part(0.045, 0.12, 0.055, poly, 0, -0.1, -0.03, -0.32));
      const mag = part(0.045, 0.16, 0.09, metal, 0, -0.105, -0.17, 0.18);
      restMag = mag.position.clone();
      magHolder.position.set(0, 0, 0);
      magHolder.add(mag);
      group.add(magHolder);
      group.add(part(0.02, 0.025, 0.02, metal, 0, 0.075, -0.47));
      group.add(cyl(0.026, 0.075, metal, 0, 0.09, -0.2));
      group.add(cyl(0.021, 0.004, accentMat, 0, 0.09, -0.24));
      addHands(group, -0.36, -0.03);
      muzzle.position.set(0, 0.012, -0.73);
      break;
    }
    case 'smg': {
      group.add(part(0.072, 0.08, 0.26, body, 0, 0, -0.1));
      group.add(part(0.06, 0.06, 0.14, poly, 0, 0, -0.29));
      group.add(cyl(0.013, 0.13, metal, 0, 0.008, -0.38));
      group.add(part(0.05, 0.13, 0.06, poly, 0, -0.095, 0.0, -0.2));
      const mag = part(0.042, 0.2, 0.075, metal, 0, -0.13, -0.12, 0.06);
      restMag = mag.position.clone();
      magHolder.add(mag);
      group.add(magHolder);
      group.add(part(0.02, 0.02, 0.22, metal, 0, 0.05, -0.15));
      group.add(part(0.03, 0.05, 0.02, metal, 0, 0.07, -0.34));
      group.add(part(0.03, 0.05, 0.02, metal, 0, 0.07, 0.08));
      group.add(part(0.05, 0.06, 0.12, metal, 0, -0.03, 0.13));
      addHands(group, -0.3, -0.02);
      muzzle.position.set(0, 0.008, -0.46);
      break;
    }
    case 'shotgun': {
      group.add(part(0.07, 0.08, 0.3, body, 0, 0, -0.08));
      group.add(cyl(0.02, 0.62, metal, 0, 0.018, -0.5));
      group.add(cyl(0.015, 0.45, metal, 0, -0.012, -0.42));
      group.add(cyl(0.032, 0.16, poly, 0, -0.012, -0.38));
      group.add(part(0.06, 0.09, 0.18, poly, 0, -0.01, 0.14, 0.06));
      group.add(part(0.05, 0.11, 0.06, poly, 0, -0.095, 0.02, -0.3));
      group.add(part(0.018, 0.018, 0.01, metal, 0, 0.045, -0.78));
      addHands(group, -0.38, 0.0);
      group.children.forEach((c) => {
        if (c instanceof THREE.Mesh && c.geometry.type === 'BoxGeometry') c.scale.set(1, 1, 1);
      });
      muzzle.position.set(0, 0.018, -0.82);
      break;
    }
    case 'sniper': {
      group.add(part(0.07, 0.08, 0.4, body, 0, 0, -0.06));
      group.add(cyl(0.016, 0.66, metal, 0, 0.01, -0.55));
      group.add(cyl(0.024, 0.05, metal, 0, 0.01, -0.9));
      group.add(part(0.055, 0.1, 0.22, poly, 0, -0.02, 0.2, 0.04));
      group.add(part(0.045, 0.12, 0.06, poly, 0, -0.1, 0.04, -0.35));
      group.add(cyl(0.032, 0.2, metal, 0, 0.095, -0.12));
      group.add(cyl(0.038, 0.05, metal, 0, 0.095, -0.23));
      group.add(cyl(0.038, 0.05, metal, 0, 0.095, -0.01));
      const lens = cyl(0.031, 0.006, accentMat, 0, 0.095, -0.256);
      group.add(lens);
      const mag = part(0.045, 0.12, 0.08, metal, 0, -0.09, -0.14, 0.1);
      restMag = mag.position.clone();
      magHolder.add(mag);
      group.add(magHolder);
      addHands(group, -0.36, 0.02);
      muzzle.position.set(0, 0.01, -0.94);
      break;
    }
    case 'lmg': {
      group.add(part(0.095, 0.11, 0.42, body, 0, 0, -0.08));
      group.add(part(0.08, 0.08, 0.24, poly, 0, 0, -0.36));
      group.add(cyl(0.02, 0.33, metal, 0, 0.01, -0.58));
      group.add(cyl(0.026, 0.07, metal, 0, 0.01, -0.76));
      const drum = cyl(0.085, 0.07, metal, 0, -0.12, -0.18, 'x', 20);
      restMag = drum.position.clone();
      magHolder.add(drum);
      group.add(magHolder);
      group.add(part(0.06, 0.1, 0.16, body, 0, -0.01, 0.18));
      group.add(part(0.05, 0.12, 0.06, poly, 0, -0.1, 0.02, -0.3));
      group.add(part(0.02, 0.02, 0.3, metal, 0, 0.065, -0.2));
      addHands(group, -0.38, 0.02);
      muzzle.position.set(0, 0.01, -0.8);
      break;
    }
    case 'pistol': {
      group.add(part(0.036, 0.055, 0.24, body, 0, 0.02, -0.1));
      group.add(part(0.035, 0.03, 0.16, metal, 0, -0.005, -0.18));
      group.add(cyl(0.011, 0.03, metal, 0, 0.02, -0.23));
      group.add(part(0.04, 0.11, 0.05, poly, 0, -0.055, 0.0, -0.22));
      group.add(part(0.012, 0.012, 0.012, metal, 0, 0.052, -0.18));
      group.add(part(0.012, 0.012, 0.012, metal, 0, 0.052, -0.03));
      addHands(group, -0.2, 0.02);
      muzzle.position.set(0, 0.02, -0.25);
      break;
    }
    case 'knife': {
      group.add(part(0.012, 0.035, 0.22, metal, 0, 0.02, -0.14));
      group.add(part(0.016, 0.018, 0.1, accentMat, 0, 0.02, 0.01));
      group.add(part(0.03, 0.045, 0.11, poly, 0, 0, 0.1));
      group.add(part(0.05, 0.05, 0.12, skinGloveMat, 0, -0.01, 0.12));
      group.rotation.y = -0.2;
      muzzle.position.set(0, 0.02, -0.26);
      break;
    }
    case 'grenade': {
      group.add(cyl(0.05, 0.09, poly, 0, 0, 0, 'y', 16));
      group.add(cyl(0.052, 0.02, accentMat, 0, 0.045, 0, 'y', 16));
      group.add(part(0.02, 0.03, 0.06, metal, 0.03, 0.06, 0));
      group.add(part(0.05, 0.05, 0.12, skinGloveMat, 0, -0.02, 0.1));
      muzzle.position.set(0, 0.06, 0);
      break;
    }
    case 'smoke': {
      group.add(cyl(0.045, 0.16, body, 0, 0, 0, 'y', 16));
      group.add(cyl(0.048, 0.02, accentMat, 0, 0.085, 0, 'y', 16));
      group.add(part(0.05, 0.05, 0.12, skinGloveMat, 0, -0.02, 0.1));
      muzzle.position.set(0, 0.08, 0);
      break;
    }
  }

  group.add(muzzle);
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = false;
    }
  });
  return { group, muzzle, flash, flashLight, magazine: magHolder.children[0], magRest: restMag };
}
