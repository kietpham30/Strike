import * as THREE from 'three';
import type { Vec3 } from '@/shared/math';
import type { FxManager } from '@/rendering/effects';

export interface BombState {
  state: 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded';
  carrierId: string | null;
  pos: Vec3 | null;
  site: 'A' | 'B' | null;
  timer: number;
  plantProgress: number;
  defuseProgress: number;
  defuserId: string | null;
  defusedByKit: boolean;
}

const caseMat = new THREE.MeshStandardMaterial({ color: 0x1a1b1c, roughness: 0.6, metalness: 0.4 });
const tapeMat = new THREE.MeshStandardMaterial({ color: 0x8f7a2c, roughness: 0.9 });
const wireMat = new THREE.MeshStandardMaterial({ color: 0x6a2020, roughness: 0.7 });
const ledMat = new THREE.MeshStandardMaterial({
  color: 0xff2222,
  emissive: 0xff2020,
  emissiveIntensity: 2.5,
});

export class Bomb {
  state: BombState = {
    state: 'carried',
    carrierId: null,
    pos: null,
    site: null,
    timer: 0,
    plantProgress: 0,
    defuseProgress: 0,
    defuserId: null,
    defusedByKit: false,
  };
  group = new THREE.Group();
  private led: THREE.Mesh;
  private light: THREE.PointLight;
  private blink = 0;

  constructor(scene: THREE.Scene) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.24), caseMat);
    box.castShadow = true;
    box.receiveShadow = true;
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.12), tapeMat);
    tape.position.y = 0.09;
    const wire1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), wireMat);
    wire1.rotation.z = Math.PI / 2;
    wire1.position.set(0, 0.1, 0.05);
    const wire2 = wire1.clone();
    wire2.position.z = -0.05;
    wire2.material = new THREE.MeshStandardMaterial({ color: 0x205a6a, roughness: 0.7 });
    this.led = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), ledMat.clone());
    this.led.position.set(0.1, 0.1, -0.06);
    this.light = new THREE.PointLight(0xff2222, 1.5, 3.5, 2);
    this.light.position.copy(this.led.position);
    this.group.add(box, tape, wire1, wire2, this.led, this.light);
    this.group.visible = false;
    scene.add(this.group);
  }

  reset(attackerId: string) {
    this.state = {
      state: 'carried',
      carrierId: attackerId,
      pos: null,
      site: null,
      timer: 0,
      plantProgress: 0,
      defuseProgress: 0,
      defuserId: null,
      defusedByKit: false,
    };
    this.group.visible = false;
  }

  drop(pos: Vec3) {
    if (this.state.state === 'planted' || this.state.state === 'defused' || this.state.state === 'exploded') return;
    this.state.state = 'dropped';
    this.state.carrierId = null;
    this.state.pos = { ...pos };
    this.state.plantProgress = 0;
    this.group.visible = true;
    this.group.position.set(pos.x, pos.y + 0.1, pos.z);
  }

  pickup(id: string) {
    this.state.state = 'carried';
    this.state.carrierId = id;
    this.state.pos = null;
    this.state.plantProgress = 0;
    this.group.visible = false;
  }

  plant(pos: Vec3, site: 'A' | 'B', fuse: number) {
    this.state.state = 'planted';
    this.state.carrierId = null;
    this.state.pos = { x: pos.x, y: pos.y, z: pos.z };
    this.state.site = site;
    this.state.timer = fuse;
    this.state.plantProgress = 1;
    this.state.defuseProgress = 0;
    this.group.visible = true;
    this.group.position.set(pos.x, pos.y + 0.1, pos.z);
  }

  markDefused(byKit: boolean) {
    this.state.state = 'defused';
    this.state.timer = 0;
    this.state.defusedByKit = byKit;
    this.group.visible = false;
  }

  explosionFx(fx: FxManager): void {
    if (this.state.pos) fx.explosion(this.state.pos);
    this.state.state = 'exploded';
    this.state.timer = 0;
    this.group.visible = false;
  }

  update(dt: number, now: number): void {
    this.blink += dt;
    const planted = this.state.state === 'planted';
    const rate = planted ? Math.max(0.12, (this.state.timer / 40) * 0.9) : 0.9;
    const on = this.blink % (rate * 2) < rate;
    (this.led.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 3 : 0.15;
    this.light.intensity = on ? (planted ? 2.2 : 0.8) : 0.1;
    if (this.state.state === 'carried') this.group.visible = false;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}
