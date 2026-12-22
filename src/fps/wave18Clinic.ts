/**
 * Pure Wave 18 rules: rotating Mystery Med-Crate, UV-C Arc Railgun, clinic status monitor,
 * kill feed stacking and boss entrance timing. Zero Three.js or DOM so Vitest runs it directly.
 */
import type { EquipmentDef } from '../data/equipment';

// ── Mystery Med-Crate ─────────────────────────────────────────────────────────

export const MED_CRATE_COST = 950;
export const MED_CRATE_ROLL_SEC = 2.8;
/** The last stretch of a roll holds on the won weapon, so the reveal reads. */
export const MED_CRATE_REVEAL_SEC = 0.7;
export const MED_CRATE_ROUNDS_PER_STAY = 3;
export const MED_CRATE_WONDER_CHANCE = 0.2;

export const MED_CRATE_WEAPONS = ['bleachSoaker', 'uvWand', 'lysolFogger', 'peroxideFoamer', 'defib', 'gelLauncher'] as const;
export const MED_CRATE_WONDER_WEAPONS = ['ionizer9000', 'arcRailgun'] as const;

export interface MedCrateSite {
  id: string;
  roomId: string;
  label: string;
  x: number;
  z: number;
  baseY: number;
  rotY: number;
}

/** Site 0 is home: the first wing every shift opens, beside the status monitor. */
export const MED_CRATE_SITES: readonly MedCrateSite[] = [
  { id: 'medcrate_halls', roomId: 'halls', label: 'CENTRAL HALL', x: 21.8, z: 16.4, baseY: 0, rotY: 0 },
  { id: 'medcrate_waiting', roomId: 'waiting', label: 'WAITING ROOM', x: 13.2, z: 26.9, baseY: 0, rotY: Math.PI },
  { id: 'medcrate_east', roomId: 'examEast', label: 'EXAM ROOM 5', x: 28.0, z: 2.2, baseY: 0, rotY: 0 },
  { id: 'medcrate_upstairs', roomId: 'upstairs', label: 'BREAKROOM', x: -10.6, z: 18.2, baseY: 3.6, rotY: 0 },
];

/** Next site: another unlocked room, or stay put when none is open. */
export function pickNextCrateSite(current: number, unlocked: ReadonlySet<string>, rng: () => number): number {
  const options = MED_CRATE_SITES.map((_, i) => i).filter((i) => i !== current && unlocked.has(MED_CRATE_SITES[i].roomId));
  return options.length === 0 ? current : options[Math.min(options.length - 1, Math.floor(rng() * options.length))];
}

/** 3 to 5 rolls before the crate moves on. */
export function rollsBeforeCrateMoves(rng: () => number): number {
  return 3 + Math.min(2, Math.floor(rng() * 3));
}

export function pickCrateWeapon(owned: ReadonlySet<string>, rng: () => number): string {
  const wonders = MED_CRATE_WONDER_WEAPONS.filter((id) => !owned.has(id));
  if (wonders.length > 0 && rng() < MED_CRATE_WONDER_CHANCE) return pickFrom(wonders, rng);
  const fresh = MED_CRATE_WEAPONS.filter((id) => !owned.has(id));
  return pickFrom(fresh.length > 0 ? fresh : MED_CRATE_WEAPONS, rng);
}

function pickFrom<T>(list: readonly T[], rng: () => number): T {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

/** Weapon floating over the open crate: fast cycling that slows down, then holds on the prize. */
export function crateCycleWeapon(elapsedSec: number, finalId: string): string {
  const cycleSec = MED_CRATE_ROLL_SEC - MED_CRATE_REVEAL_SEC;
  if (elapsedSec >= cycleSec) return finalId;
  const t = Math.max(0, elapsedSec) / cycleSec;
  const all: readonly string[] = [...MED_CRATE_WEAPONS, ...MED_CRATE_WONDER_WEAPONS];
  return all[Math.floor((1 - (1 - t) ** 2) * 18) % all.length];
}

/** 0..1 height of the prize as it climbs out of the crate. */
export function crateRiseLevel(elapsedSec: number): number {
  const t = Math.min(1, Math.max(0, elapsedSec / (MED_CRATE_ROLL_SEC - MED_CRATE_REVEAL_SEC)));
  return 1 - (1 - t) ** 3;
}

// ── UV-C Arc Railgun ──────────────────────────────────────────────────────────

export const ARC_RAILGUN_MAX_PIERCE = 8;
export const ARC_CHAIN_RADIUS_M = 4.2;
export const ARC_CHAIN_PER_KILL = 2;
export const ARC_CHAIN_MAX = 6;
export const ARC_CHAIN_DAMAGE_MULT = 0.6;

/** 3D-mode-only weapons. Kept out of data/equipment.ts so classic 2D mode never sees them. */
export const FPS_ONLY_EQUIPMENT: Record<string, EquipmentDef> = {
  arcRailgun: {
    id: 'arcRailgun',
    name: 'UV-C Arc Railgun',
    blurb: 'One violet line through the whole hallway. Vaporized germs arc to their neighbours.',
    capacity: 6,
    costPerShot: 1,
    fireIntervalMs: 950,
    dropletsPerShot: 0,
    spreadDeg: 0,
    dropletSpeed: 0,
    range: 620,
    damage: 150,
    effectiveness: {},
    knockback: 70,
    refillMs: 2100,
    reserve: 30,
    color: 0xa855f7,
    unit: 'cells',
    spareName: 'CELLS',
    mistPuffs: 0,
    pierce: ARC_RAILGUN_MAX_PIERCE - 1,
    tiers: [
      { name: 'Overvolt', blurb: 'More cells, harder line', cost: 500, mods: { damage: 230, capacity: 8, reserve: 40 } },
      { name: 'Prescription Strength', blurb: 'Faster vent, deepest burn', cost: 1000, mods: { damage: 340, capacity: 10, reserve: 50, fireIntervalMs: 720 } },
    ],
  },
};

/** Nearest unvisited targets a vaporized germ arcs to. */
export function selectArcTargets<T extends { uid: number; x: number; y: number; z: number }>(
  from: { x: number; y: number; z: number },
  candidates: readonly T[],
  visited: ReadonlySet<number>,
  limit: number,
): T[] {
  return candidates
    .filter((c) => !visited.has(c.uid))
    .map((c) => ({ c, d: Math.hypot(c.x - from.x, c.y - from.y, c.z - from.z) }))
    .filter((e) => e.d <= ARC_CHAIN_RADIUS_M)
    .sort((a, b) => a.d - b.d)
    .slice(0, Math.max(0, limit))
    .map((e) => e.c);
}

// ── Clinic status monitor ─────────────────────────────────────────────────────

export type ThreatLevel = 'CLEAR' | 'ELEVATED' | 'SEVERE' | 'CRITICAL';
export type StatusTone = 'good' | 'warn' | 'bad';

export interface ClinicStatusInput {
  crateLabel: string;
  crateOpen: boolean;
  powerOn: boolean;
  traps: ReadonlyArray<{ activeTimer: number; cooldownTimer: number }>;
  round: number;
  germsLeft: number;
  swarm: boolean;
  bossAlive: boolean;
}

export interface ClinicStatusRow {
  label: string;
  value: string;
  tone: StatusTone;
}

export function computeThreatLevel(germsLeft: number, swarm: boolean, bossAlive: boolean): ThreatLevel {
  if (bossAlive) return 'CRITICAL';
  if (germsLeft <= 0) return 'CLEAR';
  return swarm || germsLeft >= 14 ? 'SEVERE' : 'ELEVATED';
}

export function buildClinicStatus(s: ClinicStatusInput): ClinicStatusRow[] {
  const threat = computeThreatLevel(s.germsLeft, s.swarm, s.bossAlive);
  const active = s.traps.filter((t) => t.activeTimer > 0).length;
  const ready = s.traps.filter((t) => t.activeTimer <= 0 && t.cooldownTimer <= 0).length;
  const traps: Omit<ClinicStatusRow, 'label'> = !s.powerOn
    ? { value: 'NO POWER', tone: 'bad' }
    : active > 0
      ? { value: `${active} FIRING`, tone: 'warn' }
      : { value: `${ready}/${s.traps.length} READY`, tone: ready > 0 ? 'good' : 'warn' };
  return [
    { label: 'MED-CRATE', value: s.crateOpen ? s.crateLabel : `${s.crateLabel} (LOCKED)`, tone: s.crateOpen ? 'good' : 'warn' },
    { label: 'MAIN POWER', value: s.powerOn ? 'ONLINE' : 'OFFLINE', tone: s.powerOn ? 'good' : 'bad' },
    { label: 'TRAPS', ...traps },
    { label: `WAVE ${s.round}`, value: threat, tone: threat === 'CLEAR' ? 'good' : threat === 'ELEVATED' ? 'warn' : 'bad' },
  ];
}

// ── Kill feed ─────────────────────────────────────────────────────────────────

export const KILL_FEED_MAX = 4;
export const KILL_FEED_STACK_SEC = 2.5;

export interface KillFeedEntry {
  key: string;
  weapon: string;
  germ: string;
  crit: boolean;
  count: number;
  at: number;
}

/** Adds a kill, stacking repeats of the same weapon and germ so waves do not flood the feed. */
export function pushKill(feed: readonly KillFeedEntry[], weapon: string, germ: string, crit: boolean, now: number): KillFeedEntry[] {
  const key = `${weapon}|${germ}`;
  const last = feed[feed.length - 1];
  if (last && last.key === key && now - last.at <= KILL_FEED_STACK_SEC) {
    return [...feed.slice(0, -1), { ...last, count: last.count + 1, crit: last.crit || crit, at: now }];
  }
  return [...feed, { key, weapon, germ, crit, count: 1, at: now }].slice(-KILL_FEED_MAX);
}

// ── Boss entrance ─────────────────────────────────────────────────────────────

export const BOSS_ENTRANCE_SEC = 1.5;
export const BOSS_PLATE_SEC = 3.2;

const BOSS_PLATES: Record<string, { name: string; title: string }> = {
  diamond: { name: 'CRYSTAL', title: 'THE PRACTICE MANAGER' },
  fluH: { name: 'H & N', title: 'THE INFLUENZA TWINS' },
  fluN: { name: 'H & N', title: 'THE INFLUENZA TWINS' },
  methicillin: { name: 'METHICILLIN', title: 'GOLDEN MRSA' },
  patientZero: { name: 'PATIENT ZERO', title: 'OUTBREAK PRIME' },
};

export function getBossPlate(germId: string): { name: string; title: string } | null {
  return BOSS_PLATES[germId] ?? null;
}

/** 0..1 crimson dip: quick fall, hold, smooth recovery. One dip only, never a strobe. */
export function bossEntranceLevel(elapsedSec: number): number {
  if (elapsedSec <= 0 || elapsedSec >= BOSS_ENTRANCE_SEC) return 0;
  const smooth = (v: number): number => {
    const t = Math.min(1, Math.max(0, v));
    return t * t * (3 - 2 * t);
  };
  return Math.min(smooth(elapsedSec / 0.25), smooth((BOSS_ENTRANCE_SEC - elapsedSec) / 0.6));
}
