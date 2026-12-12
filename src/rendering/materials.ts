import * as THREE from 'three';
import type { Surface } from '@/maps/types';
import type { QualityProfile } from '@/core/settings';

type Ctx = CanvasRenderingContext2D;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function fillNoise(ctx: Ctx, size: number, rand: () => number, alpha: number, light = 255, dark = 0) {
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = rand();
    const add = v > 0.5 ? light * alpha * (v - 0.5) * 0.4 : -dark * alpha * (0.5 - v) * 0.4;
    img.data[i] = Math.max(0, Math.min(255, img.data[i] + add));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + add));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + add));
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(ctx: Ctx, size: number, rand: () => number, count: number, color: string, rMin: number, rMax: number) {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = rMin + rand() * (rMax - rMin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function cracks(ctx: Ctx, size: number, rand: () => number, count: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  for (let i = 0; i < count; i++) {
    let x = rand() * size;
    let y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segs = 4 + Math.floor(rand() * 7);
    for (let s = 0; s < segs; s++) {
      x += (rand() - 0.5) * 42;
      y += (rand() - 0.5) * 42;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawBase(surface: Surface, ctx: Ctx, size: number, rand: () => number): { rough: number; normal: number } {
  switch (surface) {
    case 'concrete': {
      ctx.fillStyle = '#8b8e91';
      ctx.fillRect(0, 0, size, size);
      blotches(ctx, size, rand, 26, 'rgba(60,62,64,0.16)', size * 0.04, size * 0.22);
      blotches(ctx, size, rand, 16, 'rgba(210,212,214,0.1)', size * 0.03, size * 0.14);
      fillNoise(ctx, size, rand, 0.55);
      cracks(ctx, size, rand, 5, 'rgba(40,42,44,0.35)');
      ctx.strokeStyle = 'rgba(55,58,60,0.25)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(0, (i + 0.5) * (size / 2));
        ctx.lineTo(size, (i + 0.5) * (size / 2));
        ctx.stroke();
      }
      return { rough: 0.92, normal: 0.9 };
    }
    case 'brick': {
      ctx.fillStyle = '#9d9182';
      ctx.fillRect(0, 0, size, size);
      const rows = 8;
      const cols = 4;
      const bh = size / rows;
      const bw = size / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (bw / 2);
        for (let c = -1; c < cols; c++) {
          const shade = 0.75 + rand() * 0.25;
          const rr = Math.floor(122 * shade);
          const gg = Math.floor(82 * shade);
          const bb = Math.floor(64 * shade);
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          ctx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4);
          if (rand() > 0.85) {
            ctx.fillStyle = 'rgba(30,26,22,0.18)';
            ctx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4);
          }
        }
      }
      fillNoise(ctx, size, rand, 0.4);
      return { rough: 0.95, normal: 2.1 };
    }
    case 'metal': {
      ctx.fillStyle = '#64696f';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      for (let i = 0; i < 220; i++) {
        const y = rand() * size;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
      }
      blotches(ctx, size, rand, 10, 'rgba(112,68,38,0.3)', size * 0.04, size * 0.18);
      ctx.fillStyle = 'rgba(30,32,34,0.35)';
      for (let x = 16; x < size; x += 48) {
        for (let y = 16; y < size; y += 48) {
          ctx.beginPath();
          ctx.arc(x, y, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      fillNoise(ctx, size, rand, 0.35);
      return { rough: 0.48, normal: 0.7 };
    }
    case 'sand':
    case 'stone': {
      const stone = surface === 'stone';
      ctx.fillStyle = stone ? '#b9a27c' : '#c9b28c';
      ctx.fillRect(0, 0, size, size);
      if (stone) {
        ctx.strokeStyle = 'rgba(96,80,56,0.45)';
        ctx.lineWidth = 2;
        const rows = 5;
        const bh = size / rows;
        for (let r = 0; r < rows; r++) {
          ctx.beginPath();
          ctx.moveTo(0, r * bh);
          ctx.lineTo(size, r * bh);
          ctx.stroke();
          const off = (r % 2) * (size / 6);
          for (let c = 0; c < 3; c++) {
            const x = c * (size / 3) + off;
            ctx.beginPath();
            ctx.moveTo(x, r * bh);
            ctx.lineTo(x, r * bh + bh);
            ctx.stroke();
          }
        }
      }
      blotches(ctx, size, rand, 20, 'rgba(120,96,62,0.15)', size * 0.05, size * 0.25);
      blotches(ctx, size, rand, 12, 'rgba(240,226,198,0.12)', size * 0.04, size * 0.16);
      fillNoise(ctx, size, rand, 0.5);
      cracks(ctx, size, rand, stone ? 6 : 3, 'rgba(90,72,48,0.3)');
      return { rough: 0.94, normal: stone ? 1.8 : 1.1 };
    }
    case 'wood': {
      ctx.fillStyle = '#7a5a3c';
      ctx.fillRect(0, 0, size, size);
      for (let p = 0; p < 6; p++) {
        const y = (p * size) / 6;
        const shade = 0.82 + rand() * 0.25;
        ctx.fillStyle = `rgba(${Math.floor(118 * shade)},${Math.floor(88 * shade)},${Math.floor(58 * shade)},1)`;
        ctx.fillRect(0, y + 1, size, size / 6 - 2);
        ctx.strokeStyle = 'rgba(40,26,14,0.5)';
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(60,40,22,0.25)';
      for (let i = 0; i < 40; i++) {
        const y = rand() * size;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(size * 0.3, y + 4, size * 0.6, y - 4, size, y + 2);
        ctx.stroke();
      }
      fillNoise(ctx, size, rand, 0.3);
      return { rough: 0.82, normal: 0.8 };
    }
    case 'crate': {
      ctx.fillStyle = '#8a6a44';
      ctx.fillRect(0, 0, size, size);
      for (let p = 0; p < 5; p++) {
        const y = (p * size) / 5;
        const shade = 0.8 + rand() * 0.3;
        ctx.fillStyle = `rgba(${Math.floor(132 * shade)},${Math.floor(100 * shade)},${Math.floor(64 * shade)},1)`;
        ctx.fillRect(2, y + 2, size - 4, size / 5 - 4);
      }
      ctx.fillStyle = 'rgba(52,44,34,0.9)';
      ctx.fillRect(0, 0, 10, size);
      ctx.fillRect(size - 10, 0, 10, size);
      ctx.fillRect(0, 0, size, 10);
      ctx.fillRect(0, size - 10, size, 10);
      ctx.strokeStyle = 'rgba(38,30,22,0.6)';
      ctx.lineWidth = 3;
      ctx.strokeRect(size * 0.2, size * 0.2, size * 0.6, size * 0.6);
      ctx.fillStyle = 'rgba(236,232,220,0.5)';
      ctx.font = `bold ${Math.floor(size * 0.09)}px monospace`;
      ctx.fillText('BS-07', size * 0.24, size * 0.56);
      fillNoise(ctx, size, rand, 0.35);
      return { rough: 0.8, normal: 1.3 };
    }
    case 'container': {
      ctx.fillStyle = '#5c6657';
      ctx.fillRect(0, 0, size, size);
      for (let x = 0; x < size; x += size / 16) {
        ctx.fillStyle = x % (size / 8) < size / 16 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.14)';
        ctx.fillRect(x, 0, size / 32, size);
      }
      ctx.fillStyle = 'rgba(30,34,28,0.5)';
      ctx.fillRect(0, 0, size, 8);
      ctx.fillRect(0, size - 8, size, 8);
      blotches(ctx, size, rand, 22, 'rgba(122,64,32,0.35)', size * 0.03, size * 0.14);
      fillNoise(ctx, size, rand, 0.45);
      return { rough: 0.58, normal: 1.3 };
    }
    case 'roof': {
      ctx.fillStyle = '#41464a';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(15,17,18,0.6)';
      ctx.lineWidth = 3;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo((i * size) / 4, 0);
        ctx.lineTo((i * size) / 4, size);
        ctx.stroke();
      }
      fillNoise(ctx, size, rand, 0.5);
      blotches(ctx, size, rand, 10, 'rgba(120,120,120,0.08)', size * 0.06, size * 0.2);
      return { rough: 0.9, normal: 0.5 };
    }
    case 'tarmac':
    case 'glass':
    default: {
      ctx.fillStyle = surface === 'tarmac' ? '#3d4043' : '#7f8a90';
      ctx.fillRect(0, 0, size, size);
      fillNoise(ctx, size, rand, surface === 'tarmac' ? 0.85 : 0.3);
      blotches(ctx, size, rand, 14, 'rgba(20,22,24,0.12)', size * 0.05, size * 0.3);
      return { rough: 0.96, normal: surface === 'tarmac' ? 1.4 : 0.2 };
    }
  }
}

function deriveMaps(
  base: HTMLCanvasElement,
  size: number,
  roughBase: number,
  normalStrength: number,
): { normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const src = base.getContext('2d')!.getImageData(0, 0, size, size).data;
  const height = new Float32Array(size * size);
  for (let i = 0, p = 0; i < src.length; i += 4, p++) {
    height[p] = (src[i] * 0.299 + src[i + 1] * 0.587 + src[i + 2] * 0.114) / 255;
  }
  const [nCanvas, nCtx] = makeCanvas(size);
  const [rCanvas, rCtx] = makeCanvas(size);
  const nImg = nCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = (at(x + 1, y) - at(x - 1, y)) * normalStrength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * normalStrength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nImg.data[i] = Math.floor(((nx / l) * 0.5 + 0.5) * 255);
      nImg.data[i + 1] = Math.floor(((ny / l) * 0.5 + 0.5) * 255);
      nImg.data[i + 2] = Math.floor(((nz / l) * 0.5 + 0.5) * 255);
      nImg.data[i + 3] = 255;
      const rough = Math.max(0.18, Math.min(1, roughBase + (at(x, y) - 0.5) * 0.18));
      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = Math.floor(rough * 255);
      rImg.data[i + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normal = new THREE.CanvasTexture(nCanvas);
  normal.colorSpace = THREE.NoColorSpace;
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  const rough = new THREE.CanvasTexture(rCanvas);
  rough.colorSpace = THREE.NoColorSpace;
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
  return { normal, rough };
}

const metalnessBySurface: Record<Surface, number> = {
  concrete: 0.02,
  brick: 0.0,
  metal: 0.72,
  sand: 0.0,
  stone: 0.0,
  wood: 0.0,
  crate: 0.04,
  container: 0.45,
  roof: 0.25,
  tarmac: 0.05,
  glass: 0.15,
};

export interface MaterialSet {
  surfaces: Record<Surface, THREE.Material>;
  gunMetal: THREE.MeshStandardMaterial;
  gunPolymer: THREE.MeshStandardMaterial;
  accent: (color: string) => THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function buildMaterials(profile: QualityProfile): MaterialSet {
  const size = profile.textureSize;
  const surfaces = {} as Record<Surface, THREE.Material>;
  const disposables: { dispose: () => void }[] = [];
  const list: Surface[] = [
    'concrete',
    'brick',
    'metal',
    'sand',
    'stone',
    'wood',
    'crate',
    'container',
    'roof',
    'tarmac',
    'glass',
  ];
  let seed = 1337;
  for (const surface of list) {
    if (surface === 'glass') {
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xa8c3cc,
        metalness: 0.1,
        roughness: 0.12,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        envMapIntensity: 1,
      });
      surfaces[surface] = mat;
      continue;
    }
    const rand = rng(seed++);
    const [canvas, ctx] = makeCanvas(size);
    const { rough, normal } = drawBase(surface, ctx, size, rand);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = profile.anisotropy;
    const derived = deriveMaps(canvas, size, rough, normal);
    derived.normal.anisotropy = profile.anisotropy;
    derived.rough.anisotropy = profile.anisotropy;
    const mat = new THREE.MeshStandardMaterial({
      map,
      normalMap: derived.normal,
      roughnessMap: derived.rough,
      roughness: 1,
      metalness: metalnessBySurface[surface],
      envMapIntensity: 0.7,
    });
    surfaces[surface] = mat;
    disposables.push(map, derived.normal, derived.rough, mat);
  }

  const gunMetal = new THREE.MeshStandardMaterial({ color: 0x2a2d31, metalness: 0.85, roughness: 0.38 });
  const gunPolymer = new THREE.MeshStandardMaterial({ color: 0x35383c, metalness: 0.15, roughness: 0.7 });
  const accentCache = new Map<string, THREE.MeshStandardMaterial>();
  const accent = (color: string) => {
    let m = accentCache.get(color);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, metalness: 0.4, roughness: 0.45 });
      accentCache.set(color, m);
      disposables.push(m);
    }
    return m;
  };
  disposables.push(gunMetal, gunPolymer);

  return {
    surfaces,
    gunMetal,
    gunPolymer,
    accent,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

export function makeRadialTexture(inner: string, outer: string, size = 128): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeBulletHoleTexture(size = 64): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(8,8,8,0.95)');
  g.addColorStop(0.45, 'rgba(18,18,18,0.8)');
  g.addColorStop(0.75, 'rgba(40,38,34,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
