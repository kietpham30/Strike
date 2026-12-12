export type WeaponId =
  | 'rifle'
  | 'smg'
  | 'shotgun'
  | 'sniper'
  | 'lmg'
  | 'pistol'
  | 'knife'
  | 'grenade'
  | 'smoke';

export type WeaponSlot = 'primary' | 'secondary' | 'melee' | 'utility';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  short: string;
  slot: WeaponSlot;
  price: number;
  damage: number;
  headMult: number;
  armorPen: number;
  rpm: number;
  magSize: number;
  reloadTime: number;
  spread: number;
  moveSpread: number;
  recoil: number;
  range: number;
  pellets?: number;
  automatic: boolean;
  killReward: number;
  description: string;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  rifle: {
    id: 'rifle',
    name: 'VK-7 Reaver',
    short: 'REAVER',
    slot: 'primary',
    price: 2700,
    damage: 33,
    headMult: 3.2,
    armorPen: 0.72,
    rpm: 600,
    magSize: 30,
    reloadTime: 2.4,
    spread: 0.0038,
    moveSpread: 0.045,
    recoil: 1.0,
    range: 220,
    automatic: true,
    killReward: 300,
    description: 'Standard-issue assault rifle. Reliable three-shot burst at range.',
  },
  smg: {
    id: 'smg',
    name: 'Hornet M9',
    short: 'HORNET',
    slot: 'primary',
    price: 1500,
    damage: 25,
    headMult: 2.6,
    armorPen: 0.6,
    rpm: 820,
    magSize: 25,
    reloadTime: 2.0,
    spread: 0.007,
    moveSpread: 0.035,
    recoil: 0.7,
    range: 120,
    automatic: true,
    killReward: 600,
    description: 'High-rate close-quarters SMG. Rewards aggressive movement.',
  },
  shotgun: {
    id: 'shotgun',
    name: 'Breach-12',
    short: 'BREACH',
    slot: 'primary',
    price: 1100,
    damage: 9,
    headMult: 1.8,
    armorPen: 0.5,
    rpm: 75,
    magSize: 6,
    reloadTime: 3.2,
    spread: 0.055,
    moveSpread: 0.02,
    recoil: 2.4,
    range: 32,
    pellets: 8,
    automatic: false,
    killReward: 900,
    description: 'Pump shotgun. Devastating inside 8 meters, weak beyond.',
  },
  sniper: {
    id: 'sniper',
    name: 'Longshot SR',
    short: 'LONGSHOT',
    slot: 'primary',
    price: 4200,
    damage: 92,
    headMult: 2.2,
    armorPen: 0.95,
    rpm: 45,
    magSize: 5,
    reloadTime: 3.0,
    spread: 0.0008,
    moveSpread: 0.12,
    recoil: 3.2,
    range: 320,
    automatic: false,
    killReward: 100,
    description: 'Bolt-action marksman rifle. One clean shot, zero forgiveness.',
  },
  lmg: {
    id: 'lmg',
    name: 'Bulwark 60',
    short: 'BULWARK',
    slot: 'primary',
    price: 4800,
    damage: 30,
    headMult: 2.4,
    armorPen: 0.85,
    rpm: 680,
    magSize: 60,
    reloadTime: 4.5,
    spread: 0.011,
    moveSpread: 0.07,
    recoil: 1.4,
    range: 180,
    automatic: true,
    killReward: 300,
    description: 'Belt-fed heavy support weapon. Suppression over precision.',
  },
  pistol: {
    id: 'pistol',
    name: 'P9 Sidearm',
    short: 'P9',
    slot: 'secondary',
    price: 0,
    damage: 26,
    headMult: 3.0,
    armorPen: 0.55,
    rpm: 380,
    magSize: 12,
    reloadTime: 1.6,
    spread: 0.009,
    moveSpread: 0.04,
    recoil: 0.9,
    range: 90,
    automatic: false,
    killReward: 300,
    description: 'Service pistol issued to every operative. Always carried.',
  },
  knife: {
    id: 'knife',
    name: 'K-Bar Utility',
    short: 'KNIFE',
    slot: 'melee',
    price: 0,
    damage: 55,
    headMult: 1.5,
    armorPen: 1,
    rpm: 120,
    magSize: 1,
    reloadTime: 0,
    spread: 0,
    moveSpread: 0,
    recoil: 0,
    range: 2.2,
    automatic: false,
    killReward: 1500,
    description: 'Silent, lethal, and free. Ideal for flanking.',
  },
  grenade: {
    id: 'grenade',
    name: 'Frag Charge',
    short: 'FRAG',
    slot: 'utility',
    price: 300,
    damage: 98,
    headMult: 1,
    armorPen: 0.6,
    rpm: 60,
    magSize: 1,
    reloadTime: 0,
    spread: 0,
    moveSpread: 0,
    recoil: 0,
    range: 40,
    automatic: false,
    killReward: 300,
    description: 'Fused fragmentation charge. Cook briefly before release.',
  },
  smoke: {
    id: 'smoke',
    name: 'VEIL Smoke',
    short: 'SMOKE',
    slot: 'utility',
    price: 300,
    damage: 0,
    headMult: 1,
    armorPen: 0,
    rpm: 60,
    magSize: 1,
    reloadTime: 0,
    spread: 0,
    moveSpread: 0,
    recoil: 0,
    range: 30,
    automatic: false,
    killReward: 0,
    description: 'Deployable smoke screen. Blocks vision for 16 seconds.',
  },
};

export const LOADOUT_POOL: WeaponId[] = ['rifle', 'smg', 'shotgun', 'sniper', 'lmg'];
export const UTILITY_POOL: WeaponId[] = ['grenade', 'smoke'];

export interface SkinDef {
  id: string;
  name: string;
  rarity: 'standard' | 'field-tested' | 'restricted' | 'classified' | 'covert';
  color: string;
  accent: string;
}

export const SKINS: SkinDef[] = [
  { id: 'standard', name: 'Standard Issue', rarity: 'standard', color: '#3b4046', accent: '#6b7280' },
  { id: 'sand', name: 'Desert Ash', rarity: 'field-tested', color: '#8a7a5c', accent: '#d8c9a3' },
  { id: 'jungle', name: 'Jungle Dagger', rarity: 'restricted', color: '#3f4f3a', accent: '#9fb37a' },
  { id: 'cobalt', name: 'Cobalt Circuit', rarity: 'classified', color: '#25406b', accent: '#5aa9ff' },
  { id: 'crimson', name: 'Crimson Protocol', rarity: 'covert', color: '#5a1f26', accent: '#ff5a5a' },
];
