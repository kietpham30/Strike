import * as THREE from 'three';
import type { Vec3 } from '@/shared/math';
import { v3 } from '@/shared/math';
import type { Surface } from '@/maps/types';
import type { QualityProfile } from '@/core/settings';
import { makeBulletHoleTexture, makeRadialTexture } from '@/rendering/materials';

interface Particle {
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
}

interface SmokeVolume {
  center: THREE.Vector3;
  radius: number;
  born: number;
  group: THREE.Group;
}

export class FxManager {
  readonly group = new THREE.Group();
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private profile: QualityProfile;
  private sparkTexture: THREE.CanvasTexture;
  private smokeTexture: THREE.CanvasTexture;
  private holeTexture: THREE.CanvasTexture;

  private maxParticles = 900;
  private particleCount = 0;
  private particles: Particle[] = [];
  private positions!: Float32Array;
  private colors!: Float32Array;
  private points!: THREE.Points;

  private decals: THREE.Mesh[] = [];
  private decalIdx = 0;

  private tracers: { mesh: THREE.Line; ttl: number; mat: THREE.LineBasicMaterial }[] = [];
  private smokes: SmokeVolume[] = [];
  private explosions: { mesh: THREE.Mesh; light: THREE.PointLight; ttl: number; max: number }[] = [];
  private muzzleFlashes: { sprite: THREE.Sprite; ttl: number }[] = [];

  shake = 0;
  private time = 0;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, profile: QualityProfile) {
    this.scene = scene;
    this.camera = camera;
    this.profile = profile;
    this.setProfile(profile);
    this.maxParticles = Math.floor(900 * profile.particleScale);
    this.sparkTexture = makeRadialTexture('rgba(255,240,200,1)', 'rgba(255,120,20,0)');
    this.smokeTexture = makeRadialTexture('rgba(210,214,218,0.9)', 'rgba(160,166,172,0)');
    this.holeTexture = makeBulletHoleTexture();

    this.positions = new Float32Array(this.maxParticles * 3);
    this.colors = new Float32Array(this.maxParticles * 3);
    for (let i = 0; i < this.maxParticles; i++) {
      this.positions[i * 3 + 1] = -999;
      this.particles.push({ life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, gravity: 9 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.045,
      map: this.sparkTexture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.group.add(this.points);

    for (let i = 0; i < 64; i++) {
      const dg = new THREE.PlaneGeometry(0.16, 0.16);
      const dm = new THREE.MeshBasicMaterial({
        map: this.holeTexture,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      });
      const d = new THREE.Mesh(dg, dm);
      d.visible = false;
      this.decals.push(d);
      this.group.add(d);
    }

    scene.add(this.group);
  }

  setProfile(p: QualityProfile) {
    this.profile = p;
  }

  private spawnParticles(
    at: Vec3,
    count: number,
    color: THREE.Color,
    speed: number,
    spread = 1,
    gravity = 9,
    upBias = 0.5,
  ) {
    if (!this.points) return;
    const n = Math.max(1, Math.floor(count * this.profile.particleScale));
    for (let i = 0; i < n; i++) {
      const idx = this.particleCount % this.maxParticles;
      this.particleCount++;
      const p = this.particles[idx];
      p.life = 0.35 + Math.random() * 0.5;
      p.maxLife = p.life;
      p.gravity = gravity;
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      p.vx = Math.cos(ang) * r * speed;
      p.vz = Math.sin(ang) * r * speed;
      p.vy = (Math.random() * 0.8 + upBias) * speed * 0.55;
      this.positions[idx * 3] = at.x;
      this.positions[idx * 3 + 1] = at.y;
      this.positions[idx * 3 + 2] = at.z;
      const c = color.clone().multiplyScalar(0.75 + Math.random() * 0.5);
      this.colors[idx * 3] = c.r;
      this.colors[idx * 3 + 1] = c.g;
      this.colors[idx * 3 + 2] = c.b;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  impact(point: Vec3, normal: Vec3, surface: Surface, headshot = false): void {
    const sparks = surface === 'metal' || surface === 'container' ? 18 : 8;
    const col = headshot
      ? new THREE.Color(0xd83a3a)
      : surface === 'metal' || surface === 'container'
        ? new THREE.Color(0xffc46b)
        : new THREE.Color(0xd8c9a8);
    this.spawnParticles(point, sparks, col, 3.2, 1, 10, headshot ? 0.9 : 0.4);
    const decal = this.decals[this.decalIdx % this.decals.length];
    this.decalIdx++;
    if (surface !== 'glass') {
      decal.visible = true;
      decal.position.set(point.x + normal.x * 0.012, point.y + normal.y * 0.012, point.z + normal.z * 0.012);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(normal.x, normal.y, normal.z));
      const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.random() * Math.PI * 2);
      decal.quaternion.copy(q).multiply(spin);
      const s = 0.7 + Math.random() * 0.6;
      decal.scale.setScalar(s);
    }
  }

  tracer(from: Vec3, to: Vec3): void {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(from.x, from.y, from.z),
      new THREE.Vector3(to.x, to.y, to.z),
    ]);
    const mat = new THREE.LineBasicMaterial({
      color: 0xffe9b0,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    this.group.add(line);
    this.tracers.push({ mesh: line, ttl: 0.07, mat });
  }

  muzzle(at: Vec3): void {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.sparkTexture,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0.9,
      }),
    );
    sprite.position.set(at.x, at.y, at.z);
    sprite.scale.setScalar(0.55);
    this.group.add(sprite);
    this.muzzleFlashes.push({ sprite, ttl: 0.055 });
  }

  explosion(at: Vec3): void {
    const geo = new THREE.SphereGeometry(1, 20, 14);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffb35e,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(at.x, at.y + 0.4, at.z);
    const light = new THREE.PointLight(0xffa040, 60, 40, 2);
    light.position.set(at.x, at.y + 1.2, at.z);
    this.group.add(mesh, light);
    this.explosions.push({ mesh, light, ttl: 0.55, max: 0.55 });
    this.spawnParticles(at, 130, new THREE.Color(0xffa24a), 7, 1.4, 14, 0.8);
    this.spawnParticles(at, 60, new THREE.Color(0x555555), 4, 1.6, 4, 0.9);
    this.shake = Math.max(this.shake, 0.55);
  }

  smoke(at: Vec3): void {
    const group = new THREE.Group();
    const n = Math.floor(14 * Math.max(0.4, this.profile.particleScale));
    for (let i = 0; i < n; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.smokeTexture,
          transparent: true,
          depthWrite: false,
          opacity: 0,
        }),
      );
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.7;
      sprite.position.set(Math.cos(ang) * r, 0.6 + Math.random() * 1.6, Math.sin(ang) * r);
      const s = 1.6 + Math.random() * 1.6;
      sprite.scale.setScalar(s);
      group.add(sprite);
    }
    group.position.set(at.x, at.y, at.z);
    this.group.add(group);
    this.smokes.push({ center: new THREE.Vector3(at.x, at.y + 1.1, at.z), radius: 3.4, born: this.time, group });
    this.shake = Math.max(this.shake, 0.03);
  }

  /** True if the segment crosses an active smoke cloud. */
  smokeBlocks(a: Vec3, b: Vec3): boolean {
    for (const s of this.smokes) {
      const age = this.time - s.born;
      if (age < 0.7) continue;
      const ab = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
      const ac = s.center.clone().sub(new THREE.Vector3(a.x, a.y, a.z));
      const t = Math.max(0, Math.min(1, ac.dot(ab) / Math.max(1e-4, ab.lengthSq())));
      const closest = new THREE.Vector3(a.x, a.y, a.z).add(ab.multiplyScalar(t));
      if (closest.distanceTo(s.center) < s.radius * Math.min(1, age / 2)) return true;
    }
    return false;
  }

  update(dt: number): void {
    this.time += dt;
    this.shake *= Math.exp(-6.5 * dt);
    const posAttr = this.points.geometry.attributes.position as THREE.BufferAttribute;
    const colAttr = this.points.geometry.attributes.color as THREE.BufferAttribute;
    let dirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      dirty = true;
      if (p.life <= 0) {
        this.positions[i * 3 + 1] = -999;
        continue;
      }
      p.vy -= p.gravity * dt;
      this.positions[i * 3] += p.vx * dt;
      this.positions[i * 3 + 1] += p.vy * dt;
      this.positions[i * 3 + 2] += p.vz * dt;
      if (this.positions[i * 3 + 1] < 0.02) {
        this.positions[i * 3 + 1] = 0.02;
        p.vy *= -0.24;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      const fade = p.life / p.maxLife;
      colAttr.setXYZ(i, this.colors[i * 3] * fade, this.colors[i * 3 + 1] * fade, this.colors[i * 3 + 2] * fade);
    }
    if (dirty) {
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.ttl -= dt;
      t.mat.opacity = Math.max(0, t.ttl / 0.07) * 0.55;
      if (t.ttl <= 0) {
        this.group.remove(t.mesh);
        t.mesh.geometry.dispose();
        t.mat.dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      const f = this.muzzleFlashes[i];
      f.ttl -= dt;
      (f.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, f.ttl / 0.055);
      if (f.ttl <= 0) {
        this.group.remove(f.sprite);
        (f.sprite.material as THREE.SpriteMaterial).dispose();
        this.muzzleFlashes.splice(i, 1);
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.ttl -= dt;
      const t = 1 - e.ttl / e.max;
      e.mesh.scale.setScalar(0.5 + t * 9);
      (e.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - t));
      e.light.intensity = Math.max(0, 60 * (1 - t));
      if (e.ttl <= 0) {
        this.group.remove(e.mesh, e.light);
        e.mesh.geometry.dispose();
        (e.mesh.material as THREE.MeshBasicMaterial).dispose();
        this.explosions.splice(i, 1);
      }
    }

    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      const age = this.time - s.born;
      const grow = Math.min(1, age / 2.2);
      s.group.children.forEach((c, j) => {
        const sprite = c as THREE.Sprite;
        const mat = sprite.material as THREE.SpriteMaterial;
        mat.opacity = Math.min(0.5, age * 0.8) * Math.max(0, Math.min(1, (16 - age) / 3));
        sprite.position.y += dt * (0.15 + (j % 3) * 0.05);
        sprite.scale.setScalar((1.4 + grow * 2.2) * (0.8 + (j % 5) * 0.12));
      });
      if (age > 16) {
        this.group.remove(s.group);
        s.group.children.forEach((c) => {
          (c as THREE.Sprite).material.dispose();
        });
        this.smokes.splice(i, 1);
      }
    }
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
      if (o instanceof THREE.Sprite) {
        (o.material as THREE.SpriteMaterial).dispose();
      }
    });
    this.sparkTexture.dispose();
    this.smokeTexture.dispose();
    this.holeTexture.dispose();
  }
}
