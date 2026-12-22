import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EnemyManager, resolveCircleColliders } from '../../src/fps/enemies';
import {
  ADS_SPREAD_MULT,
  CANISTER_MIN_LEAK_SEC,
  canisterColliders,
  CLINIC_CANISTER_SPECS,
  applyCanisterHit,
  blastCanisters,
  computeAdsInputActive,
  computeAdsViewmodelPose,
  CRIT_HEADSHOT_MULT,
  computeEffectiveSpreadMult,
  computeRadialBlastFalloff,
  computeTargetFov,
  createCanisterRuntimes,
  formatFloatingDamageText,
  pickCanisterTarget,
  resolveHitFeedbackKind,
  respawnCanistersForWave,
  shiftCountsAsAds,
} from '../../src/fps/wave17Combat';

const input = { mouseRight: false, shiftKey: false, touchAds: false, gamepadLt: false, isDowned: false };

describe('ADS input', () => {
  it('is on for any one source and off when downed', () => {
    for (const key of ['mouseRight', 'shiftKey', 'touchAds', 'gamepadLt'] as const) {
      expect(computeAdsInputActive({ ...input, [key]: true })).toBe(true);
      expect(computeAdsInputActive({ ...input, [key]: true, isDowned: true })).toBe(false);
    }
    expect(computeAdsInputActive(input)).toBe(false);
  });

  it('leaves Shift as sprint while moving forward', () => {
    expect(shiftCountsAsAds(true, 0)).toBe(true);
    expect(shiftCountsAsAds(true, -1)).toBe(true);
    expect(shiftCountsAsAds(true, 1)).toBe(false);
    expect(shiftCountsAsAds(false, 0)).toBe(false);
  });

  it('tightens spread to 0.6x and the FOV', () => {
    expect(computeEffectiveSpreadMult(true, false)).toBe(ADS_SPREAD_MULT);
    expect(ADS_SPREAD_MULT).toBe(0.6);
    expect(computeTargetFov(true, false)).toBeLessThan(computeTargetFov(false, false));
  });

  it('centres the viewmodel and calms sway', () => {
    expect(computeAdsViewmodelPose('squirtBottle', 0).x).toBeGreaterThan(0.2);
    const aimed = computeAdsViewmodelPose('squirtBottle', 1);
    expect(aimed.x).toBeCloseTo(0);
    expect(aimed.swayScale).toBeLessThan(0.5);
  });
});

describe('critical hits', () => {
  it('deals 1.5x through the enemy damage path', () => {
    const germ = () => ({ alive: true, hp: 1000, def: {}, stunUntil: 0, breachState: 'window', staggerTimer: 0 });
    const hit = (crit: boolean) =>
      EnemyManager.prototype.damageGerm.call(
        {} as EnemyManager, germ() as never, 100, 'squirtBottle', new THREE.Vector3(), 0, false, 0, crit,
      ).dealt;
    expect(CRIT_HEADSHOT_MULT).toBe(1.5);
    expect(hit(false)).toBe(100);
    expect(hit(true)).toBe(150);
  });

  it('labels crit kills as CRIT', () => {
    expect(resolveHitFeedbackKind(true, true, false)).toEqual({ hitmarker: 'critKill', dmgKind: 'critKill' });
    expect(formatFloatingDamageText(150, 'critKill')).toBe('CRIT 150');
    expect(formatFloatingDamageText(20, 'blocked')).toBe('ARMOR');
  });
});

describe('canister hazards', () => {
  it('puts two in each of the three rooms', () => {
    for (const room of ['waiting', 'lab', 'ambulanceBay']) {
      expect(CLINIC_CANISTER_SPECS.filter((s) => s.roomId === room)).toHaveLength(2);
    }
  });

  it('hisses, then detonates after a short leak, then respawns between waves', () => {
    const list = createCanisterRuntimes();
    expect(applyCanisterHit(list[0])).toBe('hiss');
    expect(applyCanisterHit(list[0])).toBe('ignored');
    list[0].leakElapsed = CANISTER_MIN_LEAK_SEC;
    expect(applyCanisterHit(list[0])).toBe('detonate');
    expect(applyCanisterHit(list[0])).toBe('ignored');
    expect(respawnCanistersForWave(list)).toBe(1);
    expect(list[0].state).toBe('intact');
  });

  it('is picked by the aim ray only when nothing is in front of it', () => {
    const list = createCanisterRuntimes();
    const { x, z, height } = list[0].spec;
    const ray = { ox: x, oy: height / 2, oz: z - 5, dx: 0, dy: 0, dz: 1 };
    expect(pickCanisterTarget(list, ray, 20)?.canister).toBe(list[0]);
    expect(pickCanisterTarget(list, ray, 3)).toBeNull();
    list[0].state = 'detonated';
    expect(pickCanisterTarget(list, ray, 20)).toBeNull();
  });

  it('is hit where it stands on a raised floor', () => {
    const [c] = createCanisterRuntimes(CLINIC_CANISTER_SPECS.slice(0, 1), () => 3);
    const { x, z, height } = c.spec;
    const ray = { ox: x, oy: 3 + height / 2, oz: z - 5, dx: 0, dy: 0, dz: 1 };
    expect(pickCanisterTarget([c], ray, 20)?.canister).toBe(c);
  });

  it('is solid to the player until it detonates', () => {
    const list = createCanisterRuntimes();
    const { x, z } = list[0].spec;
    const push = () => {
      const pos = new THREE.Vector3(x + 0.2, 0, z);
      resolveCircleColliders(pos, 0.44, canisterColliders(list));
      return Math.hypot(pos.x - x, pos.z - z);
    };
    expect(push()).toBeGreaterThanOrEqual(0.6);
    list[0].state = 'detonated';
    expect(push()).toBeCloseTo(0.2);
  });

  it('damages less at the edge of the blast and nothing outside it', () => {
    expect(computeRadialBlastFalloff(0, 4, 200)).toBe(200);
    expect(computeRadialBlastFalloff(3.9, 4, 200)).toBeLessThan(120);
    expect(computeRadialBlastFalloff(4.1, 4, 200)).toBe(0);
  });

  it('sets off neighbours that are inside the blast', () => {
    const near = { ...CLINIC_CANISTER_SPECS[0], id: 'near', x: CLINIC_CANISTER_SPECS[0].x + 2 };
    const list = createCanisterRuntimes([CLINIC_CANISTER_SPECS[0], near, CLINIC_CANISTER_SPECS[5]]);
    list[0].state = 'detonated';
    expect(blastCanisters(list, list[0])).toEqual([list[1]]);
    expect(list[1].state).toBe('leaking');
    expect(list[2].state).toBe('intact');
  });
});
