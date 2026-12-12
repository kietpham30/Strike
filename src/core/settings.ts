export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';

export interface GameSettings {
  playerName: string;
  quality: QualityPreset;
  fov: number;
  sensitivity: number;
  adsSensitivity: number;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  crosshairColor: string;
  crosshairSize: number;
  showFps: boolean;
  skin: string;
  serverUrl: string;
  invertY: boolean;
}

const STORAGE_KEY = 'blacksite.settings.v1';

export const DEFAULT_SETTINGS: GameSettings = {
  playerName: '',
  quality: 'high',
  fov: 90,
  sensitivity: 0.0022,
  adsSensitivity: 0.0012,
  masterVolume: 0.8,
  sfxVolume: 0.9,
  musicVolume: 0.45,
  crosshairColor: '#7dffb2',
  crosshairSize: 1,
  showFps: true,
  skin: 'standard',
  serverUrl:
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_GAME_SERVER_URL ??
    'ws://localhost:8080',
  invertY: false,
};

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<GameSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* storage may be unavailable in private mode */
  }
}

export interface QualityProfile {
  label: string;
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  bloom: boolean;
  bloomStrength: number;
  anisotropy: number;
  textureSize: number;
  fogScale: number;
  particleScale: number;
  decals: number;
}

export const QUALITY_PROFILES: Record<QualityPreset, QualityProfile> = {
  low: {
    label: 'Low',
    pixelRatio: 0.75,
    shadows: false,
    shadowMapSize: 512,
    bloom: false,
    bloomStrength: 0,
    anisotropy: 2,
    textureSize: 256,
    fogScale: 1.35,
    particleScale: 0.45,
    decals: 12,
  },
  medium: {
    label: 'Medium',
    pixelRatio: 1,
    shadows: true,
    shadowMapSize: 1024,
    bloom: true,
    bloomStrength: 0.25,
    anisotropy: 4,
    textureSize: 256,
    fogScale: 1.1,
    particleScale: 0.7,
    decals: 24,
  },
  high: {
    label: 'High',
    pixelRatio: 1,
    shadows: true,
    shadowMapSize: 2048,
    bloom: true,
    bloomStrength: 0.32,
    anisotropy: 8,
    textureSize: 512,
    fogScale: 1,
    particleScale: 1,
    decals: 40,
  },
  ultra: {
    label: 'Ultra',
    pixelRatio: 1.35,
    shadows: true,
    shadowMapSize: 4096,
    bloom: true,
    bloomStrength: 0.38,
    anisotropy: 16,
    textureSize: 512,
    fogScale: 0.9,
    particleScale: 1.25,
    decals: 56,
  },
};

/** Best-effort hardware hint. Users can always override in settings. */
export function recommendQuality(): QualityPreset {
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 4;
  const dpr = window.devicePixelRatio || 1;
  if (cores >= 10 && mem >= 8) return 'high';
  if (cores >= 6) return 'medium';
  if (dpr > 1.5 || cores >= 4) return 'medium';
  return 'low';
}

export function loadInitialSettings(): GameSettings {
  const s = loadSettings();
  try {
    if (!localStorage.getItem(STORAGE_KEY)) s.quality = recommendQuality();
  } catch {
    /* storage can be blocked (private mode); fall back to a hardware hint */
    s.quality = recommendQuality();
  }
  return s;
}
