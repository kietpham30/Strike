export type Surface =
  | 'concrete'
  | 'metal'
  | 'brick'
  | 'sand'
  | 'wood'
  | 'glass'
  | 'crate'
  | 'container'
  | 'roof'
  | 'tarmac'
  | 'stone';

export interface MapBox {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  mat: Surface;
  solid?: boolean;
  /** skip shadow casting for tiny props */
  light?: boolean;
}

export interface NavNode {
  x: number;
  z: number;
  site?: 'A' | 'B';
  crouch?: boolean;
}

export interface BombSite {
  id: 'A' | 'B';
  x: number;
  z: number;
  radius: number;
}

export interface MapDef {
  id: string;
  name: string;
  blurb: string;
  size: number;
  fog: { color: number; density: number };
  sky: { top: number; bottom: number; sun: number; sunIntensity: number };
  ambient: { hemiSky: number; hemiGround: number; hemiIntensity: number };
  boxes: MapBox[];
  spawns: { attackers: { x: number; z: number }[]; defenders: { x: number; z: number }[] };
  sites: BombSite[];
  nav: NavNode[];
}

export function box(
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  mat: Surface = 'concrete',
  y = 0,
  extra: Partial<MapBox> = {},
): MapBox {
  return { x, y: y + h / 2, z, w, h, d, mat, solid: true, ...extra };
}

/** Wall running along Z at fixed X. */
export function wallX(
  x: number,
  z1: number,
  z2: number,
  h = 4,
  mat: Surface = 'concrete',
  thickness = 0.7,
): MapBox {
  const z = (z1 + z2) / 2;
  return box(x, z, thickness, Math.abs(z2 - z1), h, mat);
}

/** Wall running along X at fixed Z. */
export function wallZ(
  z: number,
  x1: number,
  x2: number,
  h = 4,
  mat: Surface = 'concrete',
  thickness = 0.7,
): MapBox {
  const x = (x1 + x2) / 2;
  return box(x, z, Math.abs(x2 - x1), thickness, h, mat);
}

export function stairs(x: number, z: number, width: number, dir: 'north' | 'south', steps = 4, rise = 0.3): MapBox[] {
  const out: MapBox[] = [];
  for (let i = 0; i < steps; i++) {
    const depth = 0.5;
    const offset = (i + 0.5) * depth;
    const zz = dir === 'south' ? z + offset : z - offset;
    out.push(box(x, zz, width, depth, rise * (i + 1), 'concrete', 0, { light: true }));
  }
  return out;
}
