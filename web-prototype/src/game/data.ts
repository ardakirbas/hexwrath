export type EssenceId =
  | 'light'
  | 'fire'
  | 'stone'
  | 'lightning'
  | 'wind'
  | 'water'
  | 'blood'
  | 'acid'
  | 'bone'
  | 'void'
  | 'frost'
  | 'time';

export type SpellFormId = 'heavyOrb' | 'thinSpear' | 'shockwave' | 'heavyFist';

export type SpellSealId = 'heavyMass' | 'gravityPull' | 'ricochet' | 'echoDelay';

export type ExceptionReactionId =
  | 'none'
  | 'thermalShock'
  | 'eclipse'
  | 'temporalBleed'
  | 'quakeTide'
  | 'soulShock'
  | 'plagueTempest';

export interface EssenceDef {
  id: EssenceId;
  index: number; // 0..11 clock position
  hour: string;
  nameTr: string;
  color: string;
  emissive: number;
  glow: number;
  verticalSlice: boolean;
}

export interface SpellFormDef {
  id: SpellFormId;
  nameTr: string;
  shortTr: string;
  kind: 'ranged' | 'melee' | 'area';
  cooldown: number;
  baseDamage: number;
  baseForce: number;
}

export interface SpellSealDef {
  id: SpellSealId;
  nameTr: string;
  shortTr: string;
}

export interface CraftedSpell {
  essence: EssenceId;
  form: SpellFormId;
  seal: SpellSealId;
}

export interface RunSaveData {
  floor: number;
  room: number;
  loopCount: number;
  hp: number;
  maxHp: number;
  kills: number;
  wheelBroken: boolean;
  leftHand: CraftedSpell;
  rightHand: CraftedSpell;
  savedAt: number;
}

/** 12'li Büyük Öz Dairesi (saat kadranı sırası 0..11 — EssenceWheel.cs ile birebir aynı). */
export const ESSENCES: EssenceDef[] = [
  { id: 'light', index: 0, hour: '12:00', nameTr: 'Işık', color: '#ffd97d', emissive: 0xffc84a, glow: 0xffe8a3, verticalSlice: false },
  { id: 'fire', index: 1, hour: '01:00', nameTr: 'Ateş', color: '#ff6429', emissive: 0xff4500, glow: 0xff9b38, verticalSlice: true },
  { id: 'stone', index: 2, hour: '02:00', nameTr: 'Kaya', color: '#c48f5a', emissive: 0x9c6734, glow: 0xdcb482, verticalSlice: false },
  { id: 'lightning', index: 3, hour: '03:00', nameTr: 'Yıldırım', color: '#78d5ff', emissive: 0x2fb3ff, glow: 0xb7ebff, verticalSlice: false },
  { id: 'wind', index: 4, hour: '04:00', nameTr: 'Rüzgar', color: '#a8f0c6', emissive: 0x4fd18e, glow: 0xc9fae0, verticalSlice: false },
  { id: 'water', index: 5, hour: '05:00', nameTr: 'Su', color: '#3b9eff', emissive: 0x1669d9, glow: 0x7cbfff, verticalSlice: false },
  { id: 'blood', index: 6, hour: '06:00', nameTr: 'Kan', color: '#d92638', emissive: 0x9e0c1d, glow: 0xff5465, verticalSlice: false },
  { id: 'acid', index: 7, hour: '07:00', nameTr: 'Asit', color: '#8ef02c', emissive: 0x5cbf08, glow: 0xc3ff6b, verticalSlice: false },
  { id: 'bone', index: 8, hour: '08:00', nameTr: 'Kemik', color: '#d4ccb8', emissive: 0x968c76, glow: 0xede6d5, verticalSlice: false },
  { id: 'void', index: 9, hour: '09:00', nameTr: 'Boşluk', color: '#a65eff', emissive: 0x6f22d9, glow: 0xd0a3ff, verticalSlice: true },
  { id: 'frost', index: 10, hour: '10:00', nameTr: 'Buz', color: '#5ef2ff', emissive: 0x0eb8d4, glow: 0xb8f9ff, verticalSlice: true },
  { id: 'time', index: 11, hour: '11:00', nameTr: 'Zaman', color: '#e6b8ff', emissive: 0xa25ad9, glow: 0xf4dcff, verticalSlice: false },
];

export const ESSENCE_MAP: Record<EssenceId, EssenceDef> = Object.fromEntries(
  ESSENCES.map((e) => [e.id, e])
) as Record<EssenceId, EssenceDef>;

export const VERTICAL_SLICE_ESSENCES: EssenceId[] = ['fire', 'frost', 'void'];

export const SPELL_FORMS: SpellFormDef[] = [
  { id: 'heavyOrb', nameTr: 'Ağır Gülle', shortTr: 'Gülle', kind: 'ranged', cooldown: 0.62, baseDamage: 34, baseForce: 28 },
  { id: 'thinSpear', nameTr: 'İnce Mızrak', shortTr: 'Mızrak', kind: 'ranged', cooldown: 0.45, baseDamage: 22, baseForce: 15 },
  { id: 'shockwave', nameTr: 'Şok Dalgası', shortTr: 'Dalga', kind: 'area', cooldown: 0.85, baseDamage: 20, baseForce: 34 },
  { id: 'heavyFist', nameTr: 'Ağır Yumruk', shortTr: 'Melee', kind: 'melee', cooldown: 0.36, baseDamage: 40, baseForce: 38 },
];

export const SPELL_FORM_MAP: Record<SpellFormId, SpellFormDef> = Object.fromEntries(
  SPELL_FORMS.map((f) => [f.id, f])
) as Record<SpellFormId, SpellFormDef>;

export const SPELL_SEALS: SpellSealDef[] = [
  { id: 'heavyMass', nameTr: 'Ağır Kütle', shortTr: 'Savurma' },
  { id: 'gravityPull', nameTr: 'Çekim', shortTr: 'Mıknatıs' },
  { id: 'ricochet', nameTr: 'Sekme', shortTr: 'Sekme' },
  { id: 'echoDelay', nameTr: 'Gecikme', shortTr: 'Yankı' },
];

export const SPELL_SEAL_MAP: Record<SpellSealId, SpellSealDef> = Object.fromEntries(
  SPELL_SEALS.map((s) => [s.id, s])
) as Record<SpellSealId, SpellSealDef>;

const EXCEPTION_PAIRS: Array<[EssenceId, EssenceId, ExceptionReactionId, string]> = [
  ['fire', 'frost', 'thermalShock', 'Termal Şok'],
  ['light', 'void', 'eclipse', 'Tutulma'],
  ['blood', 'time', 'temporalBleed', 'Zaman Kanaması'],
  ['stone', 'water', 'quakeTide', 'Deprem Akıntısı'],
  ['lightning', 'bone', 'soulShock', 'Ruh Şoku'],
  ['wind', 'acid', 'plagueTempest', 'Zehir Fırtınası'],
];

export function areNeighbors(a: EssenceId, b: EssenceId): boolean {
  if (a === b) return false;
  const ia = ESSENCE_MAP[a].index;
  const ib = ESSENCE_MAP[b].index;
  const diff = Math.abs(ia - ib);
  return diff === 1 || diff === ESSENCES.length - 1;
}

export function getExceptionPair(a: EssenceId, b: EssenceId): { id: ExceptionReactionId; nameTr: string } | null {
  for (const [x, y, id, nameTr] of EXCEPTION_PAIRS) {
    if ((a === x && b === y) || (a === y && b === x)) {
      return { id, nameTr };
    }
  }
  return null;
}

export function getExceptionPartner(a: EssenceId): { partner: EssenceId; nameTr: string } | null {
  for (const [x, y, , nameTr] of EXCEPTION_PAIRS) {
    if (a === x) return { partner: y, nameTr };
    if (a === y) return { partner: x, nameTr };
  }
  return null;
}

export function canPairEssences(a: EssenceId, b: EssenceId, wheelBroken = false): boolean {
  if (wheelBroken) return true;
  if (a === b) return true;
  if (areNeighbors(a, b)) return true;
  return getExceptionPair(a, b) !== null;
}

export const SAVE_KEY = 'hexwrath_run_save_v1';

export function createDefaultSave(): RunSaveData {
  return {
    floor: 1,
    room: 1,
    loopCount: 0,
    hp: 100,
    maxHp: 100,
    kills: 0,
    wheelBroken: false,
    leftHand: { essence: 'frost', form: 'thinSpear', seal: 'gravityPull' },
    rightHand: { essence: 'fire', form: 'heavyOrb', seal: 'heavyMass' },
    savedAt: Date.now(),
  };
}

export function loadRunSave(): RunSaveData | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RunSaveData;
    if (!parsed || !parsed.leftHand || !parsed.rightHand) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveRunSave(data: RunSaveData): void {
  try {
    data.savedAt = Date.now();
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function clearRunSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
