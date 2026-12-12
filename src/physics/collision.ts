import type { Aabb, Vec3 } from '@/shared/math';
import { v3 } from '@/shared/math';

export interface CollisionResult {
  pos: Vec3;
  vel: Vec3;
  grounded: boolean;
  hitWall: boolean;
}

const EPS = 0.0015;

export class CharacterCollider {
  constructor(
    private boxes: Aabb[],
    public radius: number,
    public height: number,
    public stepHeight = 0.42,
  ) {}

  setHeight(h: number) {
    this.height = h;
  }

  private overlaps(x: number, y: number, z: number, height = this.height): Aabb | null {
    const minX = x - this.radius;
    const maxX = x + this.radius;
    const minY = y + 0.02;
    const maxY = y + height - 0.02;
    const minZ = z - this.radius;
    const maxZ = z + this.radius;
    for (const b of this.boxes) {
      if (maxX <= b.min.x + EPS || minX >= b.max.x - EPS) continue;
      if (maxZ <= b.min.z + EPS || minZ >= b.max.z - EPS) continue;
      if (maxY <= b.min.y + EPS || minY >= b.max.y - EPS) continue;
      return b;
    }
    return null;
  }

  canStand(x: number, y: number, z: number, height: number): boolean {
    return !this.overlaps(x, y, z, height);
  }

  /** Highest walkable support directly under the capsule footprint. */
  supportAt(x: number, y: number, z: number): number | null {
    let top: number | null = y <= 0.08 ? 0 : null;
    const minX = x - this.radius * 0.85;
    const maxX = x + this.radius * 0.85;
    const minZ = z - this.radius * 0.85;
    const maxZ = z + this.radius * 0.85;
    for (const b of this.boxes) {
      if (maxX <= b.min.x || minX >= b.max.x) continue;
      if (maxZ <= b.min.z || minZ >= b.max.z) continue;
      if (b.max.y <= y + 0.09 && b.max.y >= y - 0.35) {
        if (top === null || b.max.y > top) top = b.max.y;
      }
    }
    return top;
  }

  move(pos: Vec3, vel: Vec3, dt: number): CollisionResult {
    let { x, y, z } = pos;
    let { x: vx, y: vy, z: vz } = vel;
    let grounded = false;
    let hitWall = false;

    // --- horizontal X ---
    if (vx !== 0) {
      const nx = x + vx * dt;
      let blocked = this.overlaps(nx, y, z);
      if (blocked) {
        const top = blocked.max.y;
        if (top - y <= this.stepHeight && this.canStand(nx, top + EPS, z, this.height)) {
          y = top + EPS;
          x = nx;
        } else {
          blocked = null;
          hitWall = true;
          vx = 0;
        }
      } else x = nx;
    }

    // --- horizontal Z ---
    if (vz !== 0) {
      const nz = z + vz * dt;
      let blocked = this.overlaps(x, y, nz);
      if (blocked) {
        const top = blocked.max.y;
        if (top - y <= this.stepHeight && this.canStand(x, top + EPS, nz, this.height)) {
          y = top + EPS;
          z = nz;
        } else {
          blocked = null;
          hitWall = true;
          vz = 0;
        }
      } else z = nz;
    }

    // --- vertical ---
    if (vy !== 0 || y > 0) {
      const ny = y + vy * dt;
      if (vy <= 0) {
        const landed = this.overlaps(x, ny, z);
        if (landed) {
          let top = landed.max.y;
          for (const b of this.boxes) {
            if (
              x + this.radius > b.min.x &&
              x - this.radius < b.max.x &&
              z + this.radius > b.min.z &&
              z - this.radius < b.max.z &&
              b.max.y <= y + 0.06 &&
              b.max.y > top
            ) {
              top = b.max.y;
            }
          }
          y = top + EPS;
          vy = 0;
          grounded = true;
        } else if (ny <= 0) {
          y = 0;
          vy = 0;
          grounded = true;
        } else {
          y = ny;
        }
      } else {
        if (this.overlaps(x, ny, z)) {
          vy = 0;
        } else {
          y = ny;
        }
      }
    }

    if (!grounded && vy <= 0 && y > 0) {
      const support = this.supportAt(x, y, z);
      if (support !== null && Math.abs(y - support) < 0.08) {
        y = support + EPS;
        vy = 0;
        grounded = true;
      }
    }
    if (y < 0) {
      y = 0;
      vy = 0;
      grounded = true;
    }

    return { pos: v3(x, y, z), vel: v3(vx, vy, vz), grounded, hitWall };
  }
}
