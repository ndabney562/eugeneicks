import { describe, expect, it } from 'vitest';
import { EQUIPMENT } from '../../src/data/equipment';
import { getSpentShellSpec } from '../../src/fps/tacticalFx';
import { getEffectiveEquipment, getPackAPunchName } from '../../src/fps/weapons';
import {
  ARC_CHAIN_RADIUS_M,
  BOSS_ENTRANCE_SEC,
  KILL_FEED_MAX,
  KILL_FEED_STACK_SEC,
  MED_CRATE_COST,
  MED_CRATE_REVEAL_SEC,
  MED_CRATE_ROLL_SEC,
  MED_CRATE_SITES,
  MED_CRATE_WEAPONS,
  bossEntranceLevel,
  buildClinicStatus,
  computeThreatLevel,
  crateCycleWeapon,
  crateRiseLevel,
  getBossPlate,
  pickCrateWeapon,
  pickNextCrateSite,
  pushKill,
  rollsBeforeCrateMoves,
  selectArcTargets,
  type KillFeedEntry,
} from '../../src/fps/wave18Clinic';

const seq = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};

describe('Mystery Med-Crate', () => {
  it('costs $950 and has one distinct room per site', () => {
    expect(MED_CRATE_COST).toBe(950);
    expect(new Set(MED_CRATE_SITES.map((s) => s.roomId)).size).toBe(MED_CRATE_SITES.length);
  });

  it('only moves to another unlocked room', () => {
    const unlocked = new Set(['waiting', 'halls', 'upstairs']);
    for (const r of [0, 0.3, 0.6, 0.999]) {
      const next = pickNextCrateSite(0, unlocked, () => r);
      expect(next).not.toBe(0);
      expect(unlocked.has(MED_CRATE_SITES[next].roomId)).toBe(true);
    }
  });

  it('stays put when no other site is open', () => {
    expect(pickNextCrateSite(1, new Set(['waiting']), () => 0.5)).toBe(1);
  });

  it('moves after 3 to 5 rolls', () => {
    expect([0, 0.5, 0.999, 1].map((r) => rollsBeforeCrateMoves(() => r))).toEqual([3, 4, 5, 5]);
  });

  it('can award both wonder weapons and never one already owned', () => {
    expect(pickCrateWeapon(new Set(), seq(0, 0))).toBe('ionizer9000');
    expect(pickCrateWeapon(new Set(), seq(0, 0.99))).toBe('arcRailgun');
    expect(pickCrateWeapon(new Set(['ionizer9000']), seq(0, 0))).toBe('arcRailgun');
    expect(MED_CRATE_WEAPONS).toContain(pickCrateWeapon(new Set(['ionizer9000', 'arcRailgun']), seq(0, 0)));
  });

  it('skips owned standard weapons, but still pays out when all are owned', () => {
    expect(pickCrateWeapon(new Set(['bleachSoaker']), seq(0.9, 0))).toBe('uvWand');
    expect(MED_CRATE_WEAPONS).toContain(pickCrateWeapon(new Set(MED_CRATE_WEAPONS), seq(0.9, 0.5)));
  });

  it('cycles several weapons, rises, then holds on the prize', () => {
    const seen = new Set<string>();
    for (let t = 0; t < MED_CRATE_ROLL_SEC - MED_CRATE_REVEAL_SEC; t += 0.05) seen.add(crateCycleWeapon(t, 'arcRailgun'));
    expect(seen.size).toBeGreaterThanOrEqual(6);
    expect(crateCycleWeapon(MED_CRATE_ROLL_SEC - MED_CRATE_REVEAL_SEC, 'defib')).toBe('defib');
    expect(crateRiseLevel(0)).toBe(0);
    expect(crateRiseLevel(1)).toBeGreaterThan(crateRiseLevel(0.3));
    expect(crateRiseLevel(MED_CRATE_ROLL_SEC)).toBe(1);
  });
});

describe('UV-C Arc Railgun', () => {
  it('is a 3D-only weapon, so classic 2D equipment is unchanged', () => {
    expect(EQUIPMENT.arcRailgun).toBeUndefined();
    expect(getEffectiveEquipment('arcRailgun', 0).id).toBe('arcRailgun');
    expect(getPackAPunchName('arcRailgun', 0)).toBe('UV-C ARC RAILGUN');
    expect(getSpentShellSpec('arcRailgun', 0)).toBeNull();
  });

  it('gets stronger with each compounding tier', () => {
    const dmg = [0, 1, 2].map((t) => getEffectiveEquipment('arcRailgun', t).damage);
    expect(dmg[1]).toBeGreaterThan(dmg[0]);
    expect(dmg[2]).toBeGreaterThan(dmg[1]);
  });

  it('arcs to the nearest unvisited germs in range, floors included', () => {
    const at = (uid: number, x: number, y = 0) => ({ uid, x, y, z: 0 });
    const list = [at(1, 3), at(2, 1), at(3, 2), at(4, ARC_CHAIN_RADIUS_M + 0.1), at(5, 1, 5)];
    expect(selectArcTargets(at(0, 0), list, new Set([2]), 2).map((g) => g.uid)).toEqual([3, 1]);
    expect(selectArcTargets(at(0, 0), list, new Set(), 0)).toEqual([]);
  });
});

describe('clinic status monitor', () => {
  const base = {
    crateLabel: 'CENTRAL HALL',
    crateOpen: true,
    powerOn: true,
    traps: [{ activeTimer: 0, cooldownTimer: 0 }, { activeTimer: 0, cooldownTimer: 9 }],
    round: 4,
    germsLeft: 5,
    swarm: false,
    bossAlive: false,
  };
  const values = (over = {}) => buildClinicStatus({ ...base, ...over }).map((r) => r.value);

  it('shows crate room, power, trap readiness and threat', () => {
    expect(values()).toEqual(['CENTRAL HALL', 'ONLINE', '1/2 READY', 'ELEVATED']);
    expect(values({ powerOn: false })).toEqual(['CENTRAL HALL', 'OFFLINE', 'NO POWER', 'ELEVATED']);
    expect(values({ traps: [{ activeTimer: 3, cooldownTimer: 20 }] })[2]).toBe('1 FIRING');
    expect(values({ crateOpen: false })[0]).toBe('CENTRAL HALL (LOCKED)');
  });

  it('ranks threat', () => {
    expect(computeThreatLevel(0, false, false)).toBe('CLEAR');
    expect(computeThreatLevel(5, true, false)).toBe('SEVERE');
    expect(computeThreatLevel(14, false, false)).toBe('SEVERE');
    expect(computeThreatLevel(1, false, true)).toBe('CRITICAL');
  });
});

describe('kill feed', () => {
  it('stacks quick repeats and starts a new row after a pause', () => {
    let feed: KillFeedEntry[] = pushKill([], 'WAND', 'GERM', false, 0);
    feed = pushKill(feed, 'WAND', 'GERM', true, 1);
    expect(feed).toMatchObject([{ count: 2, crit: true }]);
    feed = pushKill(feed, 'WAND', 'GERM', false, 1 + KILL_FEED_STACK_SEC + 0.1);
    expect(feed.map((e) => e.count)).toEqual([2, 1]);
  });

  it('keeps only the newest rows', () => {
    let feed: KillFeedEntry[] = [];
    for (let i = 0; i < KILL_FEED_MAX + 3; i++) feed = pushKill(feed, 'WAND', `G${i}`, false, i);
    expect(feed).toHaveLength(KILL_FEED_MAX);
    expect(feed[KILL_FEED_MAX - 1].germ).toBe(`G${KILL_FEED_MAX + 2}`);
  });
});

describe('boss entrance', () => {
  it('names every boss the round cycle can queue', () => {
    for (const id of ['diamond', 'fluH', 'fluN', 'methicillin', 'patientZero']) expect(getBossPlate(id)).not.toBeNull();
    expect(getBossPlate('basic')).toBeNull();
  });

  it('is one smooth 1.5s dip, not a strobe', () => {
    expect(BOSS_ENTRANCE_SEC).toBe(1.5);
    expect([0, BOSS_ENTRANCE_SEC, 9].map(bossEntranceLevel)).toEqual([0, 0, 0]);
    let turns = 0;
    let rising = true;
    for (let t = 0.02; t < BOSS_ENTRANCE_SEC; t += 0.02) {
      const delta = bossEntranceLevel(t) - bossEntranceLevel(t - 0.02);
      if (Math.abs(delta) > 1e-9 && delta > 0 !== rising) {
        rising = !rising;
        turns++;
      }
    }
    expect(turns).toBe(1);
    expect(bossEntranceLevel(0.6)).toBe(1);
  });
});
