export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const vadd = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const vsub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const vmul = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const vlen = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
export const vdist = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const vnorm = (a: Vec3): Vec3 => {
  const l = vlen(a) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
export const vdot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const vlerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const deg = (d: number): number => (d * Math.PI) / 180;

export interface Aabb {
  min: Vec3;
  max: Vec3;
}

export function aabbFromCenter(cx: number, cy: number, cz: number, w: number, h: number, d: number): Aabb {
  return {
    min: { x: cx - w / 2, y: cy - h / 2, z: cz - d / 2 },
    max: { x: cx + w / 2, y: cy + h / 2, z: cz + d / 2 },
  };
}

export interface RayHit {
  t: number;
  normal: Vec3;
}

/** Slab-method ray/AABB intersection. Returns distance along ray or null. */
export function rayAabb(origin: Vec3, dir: Vec3, box: Aabb, maxT = Infinity): RayHit | null {
  let tmin = 0;
  let tmax = maxT;
  let normalAxis = -1;
  let normalSign = 1;
  for (const axis of ['x', 'y', 'z'] as const) {
    const o = origin[axis];
    const d = dir[axis];
    const mn = box.min[axis];
    const mx = box.max[axis];
    if (Math.abs(d) < 1e-8) {
      if (o < mn || o > mx) return null;
      continue;
    }
    let t1 = (mn - o) / d;
    let t2 = (mx - o) / d;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      normalAxis = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
      normalSign = sign;
    }
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (normalAxis < 0) return null;
  const n: Vec3 = { x: 0, y: 0, z: 0 };
  const key = normalAxis === 0 ? 'x' : normalAxis === 1 ? 'y' : 'z';
  n[key] = normalSign;
  return { t: tmin, normal: n };
}

/** Ray vs vertical capsule (cylinder + caps approximated as segment distance). */
export function rayCapsule(
  origin: Vec3,
  dir: Vec3,
  base: Vec3,
  height: number,
  radius: number,
  maxT = Infinity,
): number | null {
  // Expand with a few sphere/tube samples for reliable game-feel hit registration.
  const top = { x: base.x, y: base.y + height, z: base.z };
  const pa = { x: base.x, y: base.y + radius, z: base.z };
  const pb = { x: top.x, y: top.y - radius, z: top.z };
  const seg = vsub(pb, pa);
  const segLen2 = vdot(seg, seg) || 1;
  const oc = vsub(origin, pa);
  const b = vdot(oc, dir) - vdot(seg, dir) * (vdot(seg, oc) / segLen2);
  const c =
    vdot(oc, oc) - (vdot(seg, oc) * vdot(seg, oc)) / segLen2 - radius * radius;
  const a = 1 - (vdot(seg, dir) * vdot(seg, dir)) / segLen2;
  if (a < 1e-6) return null;
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0 || t > maxT) return null;
  const point = vadd(origin, vmul(dir, t));
  const y = clamp(point.y, base.y, base.y + height);
  if (vdist(point, { x: base.x, y, z: base.z }) > radius + 0.05) return null;
  return t;
}
