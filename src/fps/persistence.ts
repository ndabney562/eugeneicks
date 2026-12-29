import type { PerkId } from './clinicBuilder';
import type { WeaponState } from './weapons';
import { hasNativeHost, postNativeMessage } from '../core/platform';

const STATS_KEY = 'eugeneicks_fps_stats_v1';
const PREFS_KEY = 'eugeneicks_fps_prefs_v1';
const CHECKPOINT_KEY = 'eugeneicks_fps_checkpoint_v1';

export type FpsDifficulty = 'walkIn' | 'urgent' | 'trauma';
export type DailyShiftId = 'fluSeason' | 'shortStaffed' | 'fullMoon';
export type ArmoryUpgradeId = 'titaniumScrubs' | 'pressurizedNozzle' | 'expressTriage' | 'bioReserve';

export interface ArmoryUpgradeDef {
  id: ArmoryUpgradeId;
  name: string;
  desc: string;
  cost: number;
}

export const ARMORY_UPGRADES: ArmoryUpgradeDef[] = [
  { id: 'titaniumScrubs', name: 'TITANIUM SCRUBS', desc: '+25 Max HP every shift', cost: 30 },
  { id: 'pressurizedNozzle', name: 'PRESSURIZED NOZZLE', desc: '+20% Base Weapon Damage', cost: 40 },
  { id: 'expressTriage', name: 'EXPRESS TRIAGE', desc: 'Start with $250 Copays', cost: 35 },
  { id: 'bioReserve', name: 'BIO-RESERVE', desc: '+1 Starting Bio-Decoy', cost: 30 },
];

export interface DailyShiftMeta {
  id: DailyShiftId;
  label: string;
  shortDesc: string;
}

const DAILY_SHIFTS: DailyShiftMeta[] = [
  { id: 'fluSeason', label: 'FLU SEASON', shortDesc: '+30% Germ Speed • +25% Copays & Score' },
  { id: 'shortStaffed', label: 'SHORT-STAFFED', shortDesc: '1.4× Door/Crate Cost • 1.5× Score' },
  { id: 'fullMoon', label: 'FULL MOON', shortDesc: '1.35× Low-Grav Jumps • 2× Wipe Dmg' },
];

export function getTodaysShift(nowMs = Date.now()): DailyShiftMeta {
  const dayIndex = Math.floor(nowMs / 86_400_000) % DAILY_SHIFTS.length;
  return DAILY_SHIFTS[(dayIndex + DAILY_SHIFTS.length) % DAILY_SHIFTS.length];
}

export interface FpsCareerStats {
  bestScore: number;
  bestRound: number;
  bestStreak: number;
  totalKills: number;
  totalShifts: number;
  cmeCredits: number;
  armoryUpgrades: ArmoryUpgradeId[];
  exfilsCompleted?: number;
  /** Bests on each difficulty: Game Center has a board per difficulty. */
  byDifficulty?: Partial<Record<FpsDifficulty, DifficultyBest>>;
}

export interface DifficultyBest {
  bestScore: number;
  bestRound: number;
  bestStreak: number;
}

export interface FpsPrefs {
  palId: string;
  difficulty: FpsDifficulty;
  ultraQuality: boolean;
  sensitivity: number;
  autoFireEnabled: boolean;
  aimAssistEnabled: boolean;
  muted: boolean;
  hapticsEnabled: boolean;
}

export interface FpsShiftCheckpoint {
  round: number;
  copays: number;
  score: number;
  kills: number;
  bestStreak: number;
  hp: number;
  maxHp: number;
  palId: string;
  difficulty: FpsDifficulty;
  weapons: WeaponState[];
  activeWeaponIdx: number;
  ownedPerks: PerkId[];
  unlockedRooms: string[];
  selfRevives?: number;
  savedAt: number;
}

const DEFAULT_STATS: FpsCareerStats = {
  bestScore: 0,
  bestRound: 0,
  bestStreak: 0,
  totalKills: 0,
  totalShifts: 0,
  cmeCredits: 0,
  armoryUpgrades: [],
  exfilsCompleted: 0,
};

function defaultPrefs(): FpsPrefs {
  const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  return {
    palId: 'eugene',
    difficulty: 'urgent',
    ultraQuality: !isTouch,
    sensitivity: 1.0,
    autoFireEnabled: isTouch,
    aimAssistEnabled: true,
    muted: false,
    hapticsEnabled: true,
  };
}

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private browsing errors
  }
}

export function loadCareerStats(): FpsCareerStats {
  const saved = readJson<Partial<FpsCareerStats>>(STATS_KEY);
  return { ...DEFAULT_STATS, ...(saved ?? {}) };
}

export function recordShiftStats(
  round: number,
  score: number,
  kills: number,
  bestStreak: number,
  cmeEarned = 0,
  exfilSuccess = false,
  difficulty?: FpsDifficulty,
): { stats: FpsCareerStats; isNewBestScore: boolean; isNewBestRound: boolean; cmeEarned: number } {
  const prev = loadCareerStats();
  const isNewBestScore = score > 0 && score > prev.bestScore;
  const isNewBestRound = round > prev.bestRound;
  const next: FpsCareerStats = {
    bestScore: Math.max(prev.bestScore, score),
    bestRound: Math.max(prev.bestRound, round),
    bestStreak: Math.max(prev.bestStreak, bestStreak),
    totalKills: prev.totalKills + kills,
    totalShifts: prev.totalShifts + 1,
    cmeCredits: (prev.cmeCredits ?? 0) + cmeEarned,
    armoryUpgrades: prev.armoryUpgrades ?? [],
    exfilsCompleted: (prev.exfilsCompleted ?? 0) + (exfilSuccess ? 1 : 0),
    byDifficulty: prev.byDifficulty,
  };
  if (difficulty) {
    const was = prev.byDifficulty?.[difficulty];
    next.byDifficulty = {
      ...prev.byDifficulty,
      [difficulty]: {
        bestScore: Math.max(was?.bestScore ?? 0, score),
        bestRound: Math.max(was?.bestRound ?? 0, round),
        bestStreak: Math.max(was?.bestStreak ?? 0, bestStreak),
      },
    };
  }
  writeJson(STATS_KEY, next);
  return { stats: next, isNewBestScore, isNewBestRound, cmeEarned };
}

export function awardCmeCredits(amount: number): FpsCareerStats {
  const prev = loadCareerStats();
  const next: FpsCareerStats = { ...prev, cmeCredits: (prev.cmeCredits ?? 0) + amount };
  writeJson(STATS_KEY, next);
  return next;
}

export function purchaseArmoryUpgrade(id: ArmoryUpgradeId): { ok: boolean; stats: FpsCareerStats } {
  const prev = loadCareerStats();
  const owned = new Set(prev.armoryUpgrades ?? []);
  const def = ARMORY_UPGRADES.find((u) => u.id === id);
  if (!def || owned.has(id) || (prev.cmeCredits ?? 0) < def.cost) {
    return { ok: false, stats: prev };
  }
  owned.add(id);
  const next: FpsCareerStats = {
    ...prev,
    cmeCredits: (prev.cmeCredits ?? 0) - def.cost,
    armoryUpgrades: Array.from(owned),
  };
  writeJson(STATS_KEY, next);
  return { ok: true, stats: next };
}

export function loadPrefs(): FpsPrefs {
  const saved = readJson<Partial<FpsPrefs>>(PREFS_KEY);
  return { ...defaultPrefs(), ...(saved ?? {}) };
}

export function savePrefs(prefs: FpsPrefs): void {
  writeJson(PREFS_KEY, prefs);
}

export function loadShiftCheckpoint(): FpsShiftCheckpoint | null {
  const cp = readJson<FpsShiftCheckpoint>(CHECKPOINT_KEY);
  if (!cp || typeof cp.round !== 'number' || cp.round < 1 || !Array.isArray(cp.weapons) || cp.weapons.length === 0) {
    return null;
  }
  return cp;
}

export function saveShiftCheckpoint(cp: FpsShiftCheckpoint): void {
  writeJson(CHECKPOINT_KEY, cp);
}

export function clearShiftCheckpoint(): void {
  try {
    window.localStorage.removeItem(CHECKPOINT_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Tactile haptics engine for iPhone / Capacitor native & mobile Web.
 * Silently no-ops on desktop or when disabled in Settings.
 */
interface CapacitorHapticsLike {
  impact?: (opts: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
  notification?: (opts: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void>;
}

class FpsHaptics {
  private enabled = true;
  private lastFireMs = 0;

  public setEnabled(on: boolean): void {
    this.enabled = on;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private getNativePlugin(): CapacitorHapticsLike | null {
    const win = window as unknown as { Capacitor?: { Plugins?: { Haptics?: CapacitorHapticsLike } } };
    return win.Capacitor?.Plugins?.Haptics ?? null;
  }

  private vibrate(pattern: number | number[]): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore unsupported browsers
    }
  }

  /** Inside the iPhone app the Taptic Engine does it (WKWebView has no vibration). */
  private toApp(kind: 'pickup' | 'hit' | 'purge' | 'roundCompleted'): boolean {
    if (!hasNativeHost()) return false;
    postNativeMessage({ type: 'haptic', kind });
    return true;
  }

  public light(throttleMs = 0): void {
    if (!this.enabled) return;
    if (throttleMs > 0) {
      const now = performance.now();
      if (now - this.lastFireMs < throttleMs) return;
      this.lastFireMs = now;
    }
    if (this.toApp('pickup')) return;
    const native = this.getNativePlugin();
    if (native?.impact) {
      void native.impact({ style: 'LIGHT' }).catch(() => {});
      return;
    }
    this.vibrate(10);
  }

  public medium(): void {
    if (!this.enabled || this.toApp('hit')) return;
    const native = this.getNativePlugin();
    if (native?.impact) {
      void native.impact({ style: 'MEDIUM' }).catch(() => {});
      return;
    }
    this.vibrate(22);
  }

  public heavy(): void {
    if (!this.enabled || this.toApp('purge')) return;
    const native = this.getNativePlugin();
    if (native?.impact) {
      void native.impact({ style: 'HEAVY' }).catch(() => {});
      return;
    }
    this.vibrate([32, 18, 42]);
  }

  public success(): void {
    if (!this.enabled || this.toApp('roundCompleted')) return;
    const native = this.getNativePlugin();
    if (native?.notification) {
      void native.notification({ type: 'SUCCESS' }).catch(() => {});
      return;
    }
    this.vibrate([16, 28, 24]);
  }
}

export const fpsHaptics = new FpsHaptics();
