import * as THREE from 'three';
import type { Aabb, Vec3 } from '@/shared/math';
import { rayAabb, v3, vdist, vsub } from '@/shared/math';
import type { MapDef, MapBox, Surface } from '@/maps/types';
import type { MaterialSet } from '@/rendering/materials';
import type { QualityProfile } from '@/core/settings';

export interface WorldHit {
  t: number;
  normal: Vec3;
  point: Vec3;
  surface: Surface;
}

export interface NavGraph {
  nodes: { x: number; z: number; site?: 'A' | 'B' }[];
  edges: number[][];
}

function scaleBoxUvs(geo: THREE.BoxGeometry, w: number, h: number, d: number, density = 0.26) {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const scales: [number, number][] = [
    [d * density, h * density],
    [d * density, h * density],
    [w * density, d * density],
    [w * density, d * density],
    [w * density, h * density],
    [w * density, h * density],
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = scales[f];
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
    }
  }
  uv.needsUpdate = true;
}

export class World {
  readonly map: MapDef;
  readonly group = new THREE.Group();
  readonly meshes: THREE.Mesh[] = [];
  readonly boxes: Aabb[] = [];
  readonly boxSurfaces: Surface[] = [];
  readonly nav: NavGraph;
  readonly floor: THREE.Mesh;

  constructor(map: MapDef, materials: MaterialSet, profile: QualityProfile) {
    this.map = map;
    this.group.name = `map:${map.id}`;

    const floorGeo = new THREE.PlaneGeometry(320, 320, 1, 1);
    const floorMat = (materials.surfaces.tarmac as THREE.MeshStandardMaterial).clone();
    if (floorMat.map) {
      floorMat.map = floorMat.map.clone();
      floorMat.map.repeat.set(64, 64);
      floorMat.map.needsUpdate = true;
    }
    floorMat.roughness = 0.95;
    this.floor = new THREE.Mesh(floorGeo, floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = -0.02;
    this.floor.receiveShadow = true;
    this.floor.matrixAutoUpdate = false;
    this.floor.updateMatrix();
    this.group.add(this.floor);

    for (const b of map.boxes) {
      this.addBox(b, materials);
    }

    const detail = Math.max(0.25, 0.35 / Math.max(0.6, profile.particleScale));
    this.nav = this.buildNav(detail);
  }

  private addBox(b: MapBox, materials: MaterialSet) {
    const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
    scaleBoxUvs(geo, b.w, b.h, b.d);
    const mat = materials.surfaces[b.mat];
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(b.x, b.y, b.z);
    mesh.castShadow = b.light ? false : true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    this.meshes.push(mesh);
    if (b.solid !== false) {
      this.boxes.push({
        min: v3(b.x - b.w / 2, b.y - b.h / 2, b.z - b.d / 2),
        max: v3(b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2),
      });
      this.boxSurfaces.push(b.mat);
    }
  }

  private buildNav(minClearance: number): NavGraph {
    const nodes = this.map.nav.map((n) => ({ ...n }));
    const edges: number[][] = nodes.map(() => []);
    // Only boxes tall enough to matter for walking block navigation.
    const blockers = this.boxes.filter((_, i) => this.boxSurfaces[i] !== 'tarmac');
    const clear = (a: { x: number; z: number }, b: { x: number; z: number }) => {
      const o = v3(a.x, 1.25, a.z);
      const t = v3(b.x, 1.25, b.z);
      const dir = vsub(t, o);
      const len = Math.hypot(dir.x, dir.z);
      if (len < 1e-3) return true;
      const d = { x: dir.x / len, y: 0, z: dir.z / len };
      for (const box of blockers) {
        if (box.max.y < minClearance) continue;
        const hit = rayAabb(o, d, box, len - 0.6);
        if (hit) return false;
      }
      return true;
    };
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const dist = Math.hypot(a.x - b.x, a.z - b.z);
        if (dist > 15) continue;
        if (!clear(a, b)) continue;
        edges[i].push(j);
        edges[j].push(i);
      }
    }
    return { nodes, edges };
  }

  /** Raycast gameplay hits against static geometry + ground plane. */
  raycast(origin: Vec3, dir: Vec3, maxDist: number): WorldHit | null {
    let best: WorldHit | null = null;
    for (let i = 0; i < this.boxes.length; i++) {
      const hit = rayAabb(origin, dir, this.boxes[i], maxDist);
      if (hit && hit.t > 0.01 && (!best || hit.t < best.t)) {
        best = {
          t: hit.t,
          normal: hit.normal,
          point: {
            x: origin.x + dir.x * hit.t,
            y: origin.y + dir.y * hit.t,
            z: origin.z + dir.z * hit.t,
          },
          surface: this.boxSurfaces[i],
        };
      }
    }
    if (dir.y < -1e-4) {
      const t = -origin.y / dir.y;
      if (t > 0 && t < maxDist && (!best || t < best.t)) {
        best = {
          t,
          normal: v3(0, 1, 0),
          point: { x: origin.x + dir.x * t, y: 0, z: origin.z + dir.z * t },
          surface: 'tarmac',
        };
      }
    }
    return best;
  }

  lineOfSight(a: Vec3, b: Vec3): boolean {
    const dir = vsub(b, a);
    const len = Math.hypot(dir.x, dir.y, dir.z);
    if (len < 1e-3) return true;
    const d = { x: dir.x / len, y: dir.y / len, z: dir.z / len };
    for (const box of this.boxes) {
      if (rayAabb(a, d, box, len - 0.25)) return false;
    }
    return true;
  }

  highestSupportAt(x: number, z: number, maxY = 8): number {
    let top = 0;
    for (const b of this.boxes) {
      if (x >= b.min.x - 0.25 && x <= b.max.x + 0.25 && z >= b.min.z - 0.25 && z <= b.max.z + 0.25) {
        if (b.max.y <= maxY + 0.1 && b.max.y > top) top = b.max.y;
      }
    }
    return top;
  }

  nearestSpawn(x: number, z: number, side: 'attackers' | 'defenders'): { x: number; z: number } {
    const list = this.map.spawns[side];
    let best = list[0];
    let bd = Infinity;
    for (const s of list) {
      const d = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return { ...best };
  }

  /** Shortest path over the nav graph. Returns node indices, or [] if unreachable. */
  findPath(from: Vec3, to: Vec3, avoid?: Vec3): number[] {
    const nodes = this.nav.nodes;
    const nearest = (x: number, z: number) => {
      let bi = 0;
      let bd = Infinity;
      for (let i = 0; i < nodes.length; i++) {
        const d = (nodes[i].x - x) ** 2 + (nodes[i].z - z) ** 2;
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
      return bi;
    };
    const start = nearest(from.x, from.z);
    const goal = nearest(to.x, to.z);
    if (start === goal) return [goal];
    const prev = new Int32Array(nodes.length).fill(-1);
    const seen = new Uint8Array(nodes.length);
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const cur = queue.shift()!;
      if (cur === goal) break;
      for (const next of this.nav.edges[cur]) {
        if (seen[next]) continue;
        if (avoid) {
          const n = nodes[next];
          if (vdist(v3(n.x, 0, n.z), avoid) < 2.5) continue;
        }
        seen[next] = 1;
        prev[next] = cur;
        queue.push(next);
      }
    }
    if (!seen[goal]) return [];
    const path: number[] = [];
    let cur = goal;
    while (cur !== -1) {
      path.push(cur);
      cur = prev[cur];
    }
    return path.reverse();
  }

  siteAt(x: number, z: number): 'A' | 'B' | null {
    for (const s of this.map.sites) {
      if ((s.x - x) ** 2 + (s.z - z) ** 2 <= s.radius * s.radius) return s.id;
    }
    return null;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
      }
    });
    this.floor.geometry.dispose();
    (this.floor.material as THREE.Material).dispose();
  }
}
