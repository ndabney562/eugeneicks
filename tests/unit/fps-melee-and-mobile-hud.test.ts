import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { FpsHud, type HudCallbacks, type HudSnapshot } from '../../src/fps/hud';

function makeCallbacks(): HudCallbacks {
  return {
    onStart: vi.fn(),
    onResumeSavedShift: vi.fn(),
    onResume: vi.fn(),
    onPause: vi.fn(),
    onRestart: vi.fn(),
    onQuitToTitle: vi.fn(),
    onDifficultyChange: vi.fn(),
    onDailyShiftToggle: vi.fn(() => false),
    onPurchaseArmory: vi.fn(() => ({
      ok: false,
      stats: { bestScore: 0, bestRound: 0, bestStreak: 0, totalKills: 0, totalShifts: 0, cmeCredits: 0, armoryUpgrades: [] },
    })),
    onPalChange: vi.fn(),
    onQualityChange: vi.fn(),
    onSensitivityChange: vi.fn(),
    onAutoFireToggle: vi.fn(() => false),
    onAimAssistToggle: vi.fn(() => true),
    onHapticsToggle: vi.fn(() => true),
    onMuteToggle: vi.fn(() => false),
    onSelectWeapon: vi.fn(),
    onTouchAction: vi.fn(),
    onTouchMove: vi.fn(),
    onTouchLook: vi.fn(),
  };
}

function makeSnapshot(overrides: Partial<HudSnapshot> = {}): HudSnapshot {
  return {
    hp: 100,
    maxHp: 100,
    copays: 100,
    score: 0,
    round: 1,
    germsLeft: 6,
    roomName: 'Waiting Room & Reception',
    weapons: [{ id: 'squirtBottle', tier: 0, mag: 24, reserve: 96, maxMag: 24, maxReserve: 96 }],
    activeIndex: 0,
    isReloading: false,
    reloadProgress: 0,
    purgeCharge: 1,
    interactPrompt: null,
    boss: null,
    damageFlash: 0,
    damageAngleRad: null,
    mucusFlash: 0,
    crosshairSpread: 8,
    isAds: false,
    isSprinting: false,
    targetLocked: false,
    streak: 0,
    playerYaw: 0,
    compassBlips: [],
    activePerks: [],
    activePowerups: [],
    difficulty: 'urgent',
    palName: 'Eugene',
    decoyCount: 2,
    ...overrides,
  };
}

interface CircleSpec {
  id: string;
  right: number;
  bottom: number;
  size: number;
}

const TOUCH_BUTTON_IDS = [
  'fire',
  'purge',
  'reload',
  'ads',
  'swap',
  'decoy',
  'melee',
  'crouch',
  'use',
] as const;

function parseTouchCircles(cssBlock: string, fallback?: Map<string, CircleSpec>): Map<string, CircleSpec> {
  const out = new Map<string, CircleSpec>();
  for (const id of TOUCH_BUTTON_IDS) {
    const base = fallback?.get(id);
    const re = new RegExp(`\\.tc-${id}\\s*\\{([^}]*)\\}`, 'g');
    let body = '';
    let m: RegExpExecArray | null;
    while ((m = re.exec(cssBlock)) !== null) {
      body += `;${m[1]}`;
    }
    const readPx = (prop: string, prev?: number): number => {
      const pm = new RegExp(`${prop}\\s*:\\s*([0-9.]+)(?:px)?\\s*;?`).exec(body);
      if (pm) return parseFloat(pm[1]);
      if (prev !== undefined) return prev;
      throw new Error(`Missing ${prop} for .tc-${id}`);
    };
    const right = readPx('right', base?.right);
    const bottom = readPx('bottom', base?.bottom);
    const size = readPx('width', base?.size);
    out.set(id, { id, right, bottom, size });
  }
  return out;
}

function minEdgeGapPx(circles: Map<string, CircleSpec>): { minGap: number; pair: string } {
  const list = Array.from(circles.values());
  let minGap = Infinity;
  let pair = '';
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const rA = a.size / 2;
      const rB = b.size / 2;
      const cxA = a.right + rA;
      const cyA = a.bottom + rA;
      const cxB = b.right + rB;
      const cyB = b.bottom + rB;
      const gap = Math.hypot(cxA - cxB, cyA - cyB) - (rA + rB);
      if (gap < minGap) {
        minGap = gap;
        pair = `${a.id} vs ${b.id}`;
      }
    }
  }
  return { minGap, pair };
}

describe('Mobile HUD layout & controls (GQ-2026-12-27-22)', () => {
  const mounted: FpsHud[] = [];
  const origInnerHeight = window.innerHeight;
  const hadOntouchstart = 'ontouchstart' in window;

  afterEach(() => {
    while (mounted.length) mounted.pop()?.dispose();
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: origInnerHeight });
    if (!hadOntouchstart) {
      delete (window as unknown as Record<string, unknown>).ontouchstart;
    }
  });

  it('keeps >= 12px edge-to-edge clearance between every touch-arc button in default and landscape layouts', () => {
    const container = document.createElement('div');
    const hud = new FpsHud(container, makeCallbacks());
    mounted.push(hud);

    const styleText = document.head.querySelector('style:last-of-type')?.textContent ?? '';
    const landscapeIdx = styleText.indexOf('@media (max-height: 460px)');
    expect(landscapeIdx).toBeGreaterThan(0);

    const defaultCss = styleText.slice(0, landscapeIdx);
    const landscapeCss = styleText.slice(landscapeIdx);

    const defaultCircles = parseTouchCircles(defaultCss);
    const defMin = minEdgeGapPx(defaultCircles);
    expect(defMin.minGap, `Tight default pair: ${defMin.pair}`).toBeGreaterThanOrEqual(12);

    const landscapeCircles = parseTouchCircles(landscapeCss, defaultCircles);
    const landMin = minEdgeGapPx(landscapeCircles);
    expect(landMin.minGap, `Tight landscape pair: ${landMin.pair}`).toBeGreaterThanOrEqual(12);
  });

  it('shows a visible idle left-thumb movement cue that hides while dragging and returns on release', () => {
    (window as unknown as Record<string, unknown>).ontouchstart = () => {};
    const container = document.createElement('div');
    const hud = new FpsHud(container, makeCallbacks());
    mounted.push(hud);
    hud.setMode('playing');

    const moveZone = container.querySelector('.touch-move-zone') as HTMLDivElement;
    const hint = moveZone.querySelector('.touch-move-hint') as HTMLDivElement | null;
    expect(hint).not.toBeNull();
    expect(hint!.hidden).toBe(false);

    // jsdom lacks setPointerCapture on div unless shimmed
    moveZone.setPointerCapture = vi.fn();
    const down = new Event('pointerdown', { bubbles: true, cancelable: true }) as PointerEvent;
    Object.defineProperties(down, { pointerId: { value: 1 }, clientX: { value: 60 }, clientY: { value: 240 } });
    moveZone.dispatchEvent(down);
    expect(hint!.hidden).toBe(true);

    const up = new Event('pointerup', { bubbles: true }) as PointerEvent;
    Object.defineProperty(up, 'pointerId', { value: 1 });
    moveZone.dispatchEvent(up);
    expect(hint!.hidden).toBe(false);
  });

  it('does not duplicate the current room name in the round banner subtitle', () => {
    const container = document.createElement('div');
    const hud = new FpsHud(container, makeCallbacks());
    mounted.push(hud);
    hud.setMode('playing');

    hud.update(0.016, makeSnapshot({ roomName: 'Waiting Room & Reception' }));
    hud.showBanner('ROUND 1', 'WAITING ROOM & RECEPTION', 2.4);

    const sub = container.querySelector('.hud-banner-sub') as HTMLDivElement;
    expect(sub.hidden || sub.textContent?.trim() !== 'WAITING ROOM & RECEPTION').toBe(true);
  });

  it('keeps the minimap visible by default on iPhone landscape (innerHeight <= 460)', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 390 });
    const container = document.createElement('div');
    const hud = new FpsHud(container, makeCallbacks());
    mounted.push(hud);
    hud.setMode('playing');

    const canvas = container.querySelector('.hud-minimap') as HTMLCanvasElement;
    const mapBtn = container.querySelector('#hud-map-btn') as HTMLButtonElement;
    expect(canvas.hidden).toBe(false);
    expect(mapBtn.classList.contains('active')).toBe(true);
  });
});

describe('Melee swing timing, hit window & arc readability (GQ-2026-12-27-22)', () => {
  it('delays melee hit application until the active strike window instead of dealing instant damage at t=0', async () => {
    const fpsSrc = fs.readFileSync(path.resolve(__dirname, '../../src/fps/FpsGame.ts'), 'utf8');
    // Extract tryMeleeWipe body to ensure it starts a swing without calling damageGerm immediately at t=0
    const startIdx = fpsSrc.indexOf('private tryMeleeWipe(): void');
    expect(startIdx).toBeGreaterThan(0);
    const nextMethodMatch = fpsSrc.slice(startIdx + 1).search(/\n  private /);
    const nextMethodIdx = nextMethodMatch > 0 ? startIdx + 1 + nextMethodMatch : fpsSrc.length;
    const tryMeleeBody = fpsSrc.slice(startIdx, nextMethodIdx);
    expect(tryMeleeBody).not.toContain('this.enemies.damageGerm');

    const updateIdx = fpsSrc.indexOf('private updateMeleeSwing(dt: number): void');
    expect(updateIdx).toBeGreaterThan(0);
    const updateEndMatch = fpsSrc.slice(updateIdx + 1).search(/\n  private /);
    const updateBody = fpsSrc.slice(updateIdx, updateEndMatch > 0 ? updateIdx + 1 + updateEndMatch : fpsSrc.length);
    expect(updateBody).toContain('isMeleeStrikeActive(');
    expect(updateBody).toContain('this.enemies.damageGerm');

    const meleeMod = await import('../../src/fps/meleeAndHud');
    // Wind-up at t=0 must NOT be in the strike window
    expect(meleeMod.isMeleeStrikeActive(0)).toBe(false);
    expect(meleeMod.isMeleeStrikeActive(0.1)).toBe(false);
    // Mid-sweep must be in the strike window
    expect(meleeMod.isMeleeStrikeActive(0.28)).toBe(true);
    expect(meleeMod.isMeleeStrikeActive(0.42)).toBe(true);
    // Late recovery must NOT be in the strike window
    expect(meleeMod.isMeleeStrikeActive(0.75)).toBe(false);
  });

  it('produces a readable melee sweep pose and prominent wipe arc during the strike phase', async () => {
    const meleeMod = await import('../../src/fps/meleeAndHud');
    const strikePose = meleeMod.meleePose(0.42);
    // Horizontal sweep displacement across screen should be clearly readable (|x| >= 0.14)
    expect(Math.abs(strikePose[0])).toBeGreaterThanOrEqual(0.14);
    // Roll angle should be clearly readable (>= 0.45 rad ~26 deg)
    expect(Math.abs(strikePose[5])).toBeGreaterThanOrEqual(0.45);
    // Wipe arc trail should be clearly visible during strike peak (opacity >= 0.55) and wider than 1.0 rad
    expect(meleeMod.WIPE_ARC).toBeGreaterThanOrEqual(1.0);
    expect(meleeMod.computeWipeArcOpacity(0.32)).toBeGreaterThanOrEqual(0.55);
    expect(meleeMod.computeWipeArcOpacity(0)).toBe(0);
    expect(meleeMod.computeWipeArcOpacity(-1)).toBe(0);
  });
});
