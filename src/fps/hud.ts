import type { WeaponState } from './weapons';
import { switchAppMode } from '../core/appMode';
import { getEffectiveEquipment, getPackAPunchName, getTierLabel } from './weapons';
import {
  ARMORY_UPGRADES,
  loadCareerStats,
  type ArmoryUpgradeId,
  type DailyShiftMeta,
  type FpsCareerStats,
  type FpsPrefs,
} from './persistence';
import {
  fetchOnlineLeaderboard,
  getSavedPlayerName,
  savePlayerName,
  submitOnlineScore,
} from '../core/leaderboard';
import { hasNativeHost, postNativeMessage } from '../core/platform';
import type { ProjectedWaypoint } from './waypoints';
import { AMMO_MODS } from './ammoMods';
import { formatFloatingDamageText, type DamageNumberKind, type HitmarkerKind } from './wave17Combat';
import { pushKill, type KillFeedEntry } from './wave18Clinic';
import {
  applyPaletteCssVars,
  loadColorblindMode,
  nextColorblindMode,
  saveColorblindMode,
  type ColorblindMode,
} from './accessibilityPalette';
import {
  loadAudioCaptionsEnabled,
  pruneExpiredCaptions,
  pushAudioCaption,
  saveAudioCaptionsEnabled,
  type AudioCaption,
  type AudioCueKind,
} from './accessibilityAudio';
import {
  loadReducedMotionEnabled,
  saveReducedMotionEnabled,
  scaleFlashOpacity,
} from './accessibilityMotion';
import {
  getHudTextScaleFactor,
  loadHighContrastReticle,
  loadHudTextScale,
  nextHudTextScale,
  saveHighContrastReticle,
  saveHudTextScale,
  type HudTextScale,
} from './accessibilityHudScale';
import {
  getReticleColorHex,
  loadReticleColorPreset,
  nextReticleColorPreset,
  saveReticleColorPreset,
  type ReticleColorPreset,
} from './accessibilityReticleColor';
import {
  formatAccessibilityResetFeedback,
  isQuickMuteShortcut,
  resetAllAccessibilityPreferences,
} from './accessibilityReset';
import { formatAccessibilitySummary } from './accessibilitySummary';
import {
  exportAccessibilityProfile,
  formatAccessibilityImportFeedback,
  importAccessibilityProfile,
} from './accessibilityProfile';
import {
  applyAccessibilityPreset,
  detectActiveAccessibilityPreset,
  type AccessibilityPresetId,
} from './accessibilityPresets';
import { resolveAccessibilityHotkey } from './accessibilityHotkeys';

export interface CompassBlip {
  /** Angle relative to player facing in radians (-PI..PI, 0 = straight ahead). */
  relAngle: number;
  kind: 'germ' | 'boss' | 'crate' | 'door' | 'compounder' | 'perk' | 'powerup' | 'wallBuy' | 'barricade' | 'powerSwitch' | 'trap' | 'eeSwitch' | 'scribeStation' | 'exfilRadio' | 'epiStation' | 'chemBench';
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  copays: number;
  score: number;
  round: number;
  germsLeft: number;
  roomName: string;
  weapons: WeaponState[];
  activeIndex: number;
  isReloading: boolean;
  reloadProgress: number;
  activeReload?: {
    progress: number;
    windowStart: number;
    windowEnd: number;
    inWindow: boolean;
    attempted: boolean;
    spilled: boolean;
  } | null;
  purgeCharge: number; // 0..1
  interactPrompt: { label: string; cost: number; canAfford: boolean } | null;
  boss: { name: string; hp: number; maxHp: number } | null;
  damageFlash: number; // 0..1
  damageAngleRad: number | null; // relative angle to attacker for CoD directional arc
  mucusFlash: number; // 0..1
  crosshairSpread: number; // px
  isAds: boolean;
  isSprinting: boolean;
  targetLocked: boolean;
  streak: number;
  playerYaw: number;
  compassBlips: CompassBlip[];
  activePerks: Array<{ id: string; code: string; color: string }>;
  activePowerups: Array<{ label: string; remainingSec: number; color: string }>;
  difficulty: 'walkIn' | 'urgent' | 'trauma';
  palName: string;
  decoyCount: number;
  isCrouching?: boolean;
  isSliding?: boolean;
  selfRevives?: number;
  lastStand?: { bleedoutLeft: number; bleedoutMax: number; reviveProgress: number } | null;
  exfil?: { timeLeft: number; germsLeft: number; inZone: boolean } | null;
  waypoints?: ProjectedWaypoint[];
  minimap?: {
    playerX: number;
    playerZ: number;
    playerYaw: number;
    rooms: Array<{ id: string; x: number; z: number; w: number; h: number; unlocked: boolean }>;
    germs: Array<{ x: number; z: number; boss: boolean }>;
    pois: Array<{ x: number; z: number; kind: 'crate' | 'compounder' | 'powerup' }>;
  };
}

export interface HudCallbacks {
  onStart: () => void;
  onResumeSavedShift: () => void;
  onResume: () => void;
  onPause: () => void;
  onRestart: () => void;
  onQuitToTitle: () => void;
  onDifficultyChange: (diff: 'walkIn' | 'urgent' | 'trauma') => void;
  onDailyShiftToggle: () => boolean;
  onPurchaseArmory: (id: ArmoryUpgradeId) => { ok: boolean; stats: FpsCareerStats };
  onPalChange: (palId: string) => void;
  onQualityChange: (ultra: boolean) => void;
  onSensitivityChange: (sens: number) => void;
  onAutoFireToggle: () => boolean;
  onAimAssistToggle: () => boolean;
  onHapticsToggle: () => boolean;
  onMuteToggle: () => boolean;
  onSelectWeapon: (idx: number) => void;
  onTouchAction: (action: 'fireStart' | 'fireEnd' | 'adsToggle' | 'reload' | 'interact' | 'interactEnd' | 'purge' | 'swap' | 'decoy' | 'melee' | 'crouch') => void;
  onTouchMove: (dx: number, dy: number, sprinting: boolean) => void;
  onTouchLook: (dx: number, dy: number) => void;
}

const PALS = [
  { id: 'eugene', name: 'Dr. Eugene', badge: 'EU', perk: 'Balanced • Sinus Purge' },
  { id: 'kaya', name: 'Dr. Derick', badge: 'DR', perk: '+15% Sprint • Fast Refill' },
  { id: 'lucien', name: 'PA Julian', badge: 'JU', perk: '130 Max HP • Tank' },
  { id: 'ken', name: 'Dr. Theo', badge: 'TH', perk: '+25% Boss Damage' },
];

/** Seconds a kill row stays on screen. */
const KILL_ROW_SEC = 4.5;

export class FpsHud {
  private readonly root: HTMLDivElement;
  private readonly styleEl: HTMLStyleElement;
  private readonly callbacks: HudCallbacks;

  private readonly titleOverlay: HTMLDivElement;
  private readonly settingsDrawer: HTMLDivElement;
  private readonly pauseOverlay: HTMLDivElement;
  private readonly gameOverOverlay: HTMLDivElement;
  private readonly hudLayer: HTMLDivElement;
  private readonly touchLayer: HTMLDivElement;

  private readonly roundTallyEl: HTMLDivElement;
  private readonly roundNumEl: HTMLDivElement;
  private readonly compassTape: HTMLDivElement;
  private readonly compassBlipsEl: HTMLDivElement;
  private readonly roomLabel: HTMLDivElement;
  private readonly germsLabel: HTMLDivElement;
  private readonly streakPill: HTMLDivElement;

  private readonly hpFill: HTMLDivElement;
  private readonly hpText: HTMLSpanElement;
  private readonly palTagEl: HTMLSpanElement;
  private readonly copaysEl: HTMLSpanElement;
  private readonly copayPopLayer: HTMLDivElement;
  private readonly scoreEl: HTMLSpanElement;
  private readonly purgeFill: HTMLDivElement;
  private readonly purgeLabel: HTMLSpanElement;

  private readonly weaponNameEl: HTMLDivElement;
  private readonly weaponTierEl: HTMLDivElement;
  private readonly weaponModEl: HTMLSpanElement;
  private readonly ammoMagEl: HTMLSpanElement;
  private readonly ammoReserveEl: HTMLSpanElement;
  private readonly bottleFillEl: HTMLDivElement;
  private readonly weaponSlotsEl: HTMLDivElement;
  private readonly reloadHintEl: HTMLDivElement;
  private readonly activeReloadWrap: HTMLDivElement;
  private readonly activeReloadSweetEl: HTMLDivElement;
  private readonly activeReloadNeedleEl: HTMLDivElement;
  private readonly touchReloadBtn: HTMLButtonElement | null;

  private readonly interactEl: HTMLDivElement;
  private readonly bannerEl: HTMLDivElement;
  private readonly bannerSubEl: HTMLDivElement;
  private readonly bannerWrap: HTMLDivElement;
  private readonly killFeedEl: HTMLDivElement;
  private readonly killsEl: HTMLDivElement;
  private readonly bossDipEl: HTMLDivElement;
  private readonly bossPlateEl: HTMLDivElement;
  private kills: KillFeedEntry[] = [];
  private readonly bossBarWrap: HTMLDivElement;
  private readonly bossNameEl: HTMLDivElement;
  private readonly bossFillEl: HTMLDivElement;

  private readonly damageVignette: HTMLDivElement;
  private readonly damageArc: HTMLDivElement;
  private readonly mucusVignette: HTMLDivElement;
  private readonly crosshair: HTMLDivElement;
  private readonly hitmarker: HTMLDivElement;
  private readonly dmgLayer: HTMLDivElement;
  private readonly dmgPool: HTMLSpanElement[] = [];
  private dmgCursor = 0;
  private readonly wpLayer: HTMLDivElement;
  private readonly wpPool: Array<{ root: HTMLDivElement; label: HTMLSpanElement; dist: HTMLSpanElement }> = [];
  private readonly medalWrap: HTMLDivElement;
  private readonly medalTitleEl: HTMLDivElement;
  private readonly medalSubEl: HTMLDivElement;
  private medalTimer = 0;
  private readonly touchUseBtn: HTMLButtonElement;
  private readonly touchPurgeBtn: HTMLButtonElement;
  private readonly touchDecoyBtn: HTMLButtonElement;
  private readonly touchCrouchBtn: HTMLButtonElement;

  private readonly perksRowEl: HTMLDivElement;
  private readonly powerupsRowEl: HTMLDivElement;
  private readonly titleBestBadgeEl: HTMLDivElement;
  private readonly resumeSavedBtn: HTMLButtonElement;
  private readonly dailyShiftBtn: HTMLButtonElement;
  private readonly leaderboardBackdrop: HTMLDivElement;
  private readonly leaderboardListEl: HTMLDivElement;
  private readonly armoryBackdrop: HTMLDivElement;
  private readonly armoryCmeEl: HTMLDivElement;
  private readonly armoryListEl: HTMLDivElement;
  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D;
  private readonly mapBtn: HTMLButtonElement;
  private readonly cbBtn: HTMLButtonElement;
  private colorblindMode: ColorblindMode = 'default';
  private readonly ccBtn: HTMLButtonElement;
  private readonly captionsEl: HTMLDivElement;
  private captionsEnabled = false;
  private activeCaptions: AudioCaption[] = [];
  private captionSeq = 1;
  private readonly rmBtn: HTMLButtonElement;
  private reducedMotion = false;
  private readonly scaleBtn: HTMLButtonElement;
  private hudTextScale: HudTextScale = 'normal';
  private readonly hcBtn: HTMLButtonElement;
  private highContrastReticle = false;
  private readonly retBtn: HTMLButtonElement;
  private reticleColor: ReticleColorPreset = 'mint';
  private readonly a11ySummaryEl: HTMLDivElement;
  private minimapVisible = true;

  private readonly goRecordBadgeEl: HTMLDivElement;
  private readonly goTitleEl: HTMLDivElement;
  private readonly goSummaryEl: HTMLDivElement;
  private readonly lastStandWrap: HTMLDivElement;
  private readonly bleedFillEl: HTMLDivElement;
  private readonly reviveFillEl: HTMLDivElement;
  private readonly lastStandTextEl: HTMLDivElement;
  private readonly exfilPillEl: HTMLDivElement;
  private readonly epiBadgeEl: HTMLSpanElement;
  private readonly goStatsEl: HTMLDivElement;
  private readonly goBestFooterEl: HTMLDivElement;
  private readonly goNameInput: HTMLInputElement;
  private readonly goSubmitBtn: HTMLButtonElement;
  private readonly goSubmitStatus: HTMLDivElement;
  private lastRunSubmit: {
    round: number;
    score: number;
    kills: number;
    bestStreak: number;
    difficulty: 'walkIn' | 'urgent' | 'trauma';
    palName: string;
    mode: 'standard' | 'fluSeason';
  } | null = null;
  private dailyShiftMeta: DailyShiftMeta | null = null;

  private hitmarkerTimer = 0;
  private bannerTimer = 0;
  private selectedPalIdx = 0;
  private selectedDifficulty: 'walkIn' | 'urgent' | 'trauma' = 'urgent';
  private ultraQuality = !('ontouchstart' in window);
  private sensitivity = 1.0;
  private autoFireOn = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  private aimAssistOn = true;
  private hapticsOn = true;
  private muted = false;
  private lastSlotsHtml = '';
  private lastPerksHtml = '';
  private lastRoundRendered = -1;
  private lastBlipsHtml = '';
  private lastPowerupsHtml = '';
  private lastRoomText = '';
  private lastGermsText = '';

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.callbacks = callbacks;

    this.styleEl = document.createElement('style');
    this.styleEl.textContent = HUD_CSS;
    document.head.appendChild(this.styleEl);

    this.root = document.createElement('div');
    this.root.id = 'fps-ui';
    this.root.innerHTML = `
      <div class="fx-dmg"></div>
      <div class="fx-mucus"></div>
      <div class="fx-dmg-arc"></div>

      <!-- IN-GAME HUD -->
      <div class="hud-layer" hidden>
        <!-- Top-Left: CoD Zombies Blood-Chalk Round Counter -->
        <div class="hud-round-wrap">
          <div class="hud-round-label">ROUND</div>
          <div class="hud-round-tally" aria-label="Round"></div>
          <div class="hud-round-num" hidden>6</div>
        </div>

        <!-- Top-Center: Tactical Compass + Room + Boss -->
        <div class="hud-top-center">
          <div class="hud-compass">
            <div class="compass-tape"></div>
            <div class="compass-blips"></div>
            <div class="compass-caret"></div>
          </div>
          <div class="hud-room-strip">
            <span class="hud-room-name">WAITING ROOM</span>
            <span class="hud-dot">•</span>
            <span class="hud-germs-left">6 HOSTILES</span>
          </div>
          <div class="hud-boss" hidden>
            <div class="hud-boss-name">CRYSTAL THE PRACTICE MANAGER</div>
            <div class="hud-boss-track"><div class="hud-boss-fill"></div></div>
          </div>
          <div class="hud-exfil" hidden>EXFIL 0:60 • 0 HOSTILES</div>
        </div>

        <!-- Top-Right: Streak + Map + Pause -->
        <div class="hud-top-right">
          <div class="hud-streak" hidden>STREAK ×2</div>
          <button class="hud-map-btn" id="hud-map-btn" aria-label="Toggle Clinic Map">MAP</button>
          <button class="hud-pause-btn" id="hud-pause-btn" aria-label="Pause">
            <span></span><span></span>
          </button>
        </div>
        <canvas class="hud-minimap" width="116" height="96"></canvas>

        <!-- Center Dramatic Round Banner -->
        <div class="hud-banner-wrap" hidden>
          <div class="hud-banner-title">ROUND 1</div>
          <div class="hud-banner-sub">WAITING ROOM</div>
        </div>

        <!-- CoD Animated Combat Medal Popup -->
        <div class="hud-medal" hidden>
          <div class="medal-badge">★</div>
          <div class="medal-title">DOUBLE STERILIZE</div>
          <div class="medal-sub">+50 PTS</div>
        </div>

        <!-- 3D Projected Objective Waypoints -->
        <div class="hud-waypoints"></div>

        <!-- Boss Entrance: crimson dip + nameplate -->
        <div class="hud-boss-dip"></div>
        <div class="hud-boss-plate" role="status" hidden>
          <div class="hud-plate-warn">BIOHAZARD ALERT</div>
          <div class="hud-plate-name"></div>
          <div class="hud-plate-title"></div>
        </div>

        <!-- Kill Feed / Toasts -->
        <div class="hud-killfeed"></div>

        <!-- Dynamic Crosshair + CoD Hitmarker -->
        <div class="hud-crosshair">
          <span class="ch-t"></span><span class="ch-b"></span>
          <span class="ch-l"></span><span class="ch-r"></span>
          <span class="ch-dot"></span>
        </div>
        <div class="hud-hitmarker"><i></i><i></i></div>
        <div class="hud-dmg-nums"></div>

        <!-- Last Stand Bleed-Out & Epi-Revive Bar -->
        <div class="hud-laststand" hidden>
          <div class="ls-title">LAST STAND — HOLD [E] TO EPI-REVIVE</div>
          <div class="ls-track ls-bleed"><div class="ls-fill ls-bleed-fill"></div></div>
          <div class="ls-track ls-revive"><div class="ls-fill ls-revive-fill"></div></div>
        </div>

        <!-- Diegetic World Interact Prompt -->
        <div class="hud-interact" hidden></div>

        <!-- Accessible Audio Captions Tray -->
        <div class="hud-captions" aria-live="polite" hidden></div>

        <!-- Active CoD Zombies Power-Up Countdown Pills (Bottom-Center) -->
        <div class="hud-powerups-row"></div>

        <!-- Bottom-Left: Diegetic Status (No Boxy Card) -->
        <div class="hud-bottom-left">
          <div class="hud-kills" aria-hidden="true"></div>
          <div class="hud-perks-row"></div>
          <div class="hud-copays-row">
            <span class="hud-copays">$150</span>
            <span class="hud-score">0 PTS</span>
            <div class="hud-copay-pops"></div>
          </div>
          <div class="hud-vital-row">
            <span class="hud-pal-tag">EUGENE</span>
            <span class="hud-epi-badge">+1 EPI</span>
            <div class="hud-hp-track">
              <div class="hud-hp-fill"></div>
              <span class="hud-hp-text">100</span>
            </div>
          </div>
          <div class="hud-purge-track">
            <div class="hud-purge-fill"></div>
            <span class="hud-purge-label">[F] SINUS PURGE READY</span>
          </div>
        </div>

        <!-- Bottom-Right: CoD Weapon + Liquid Meter -->
        <div class="hud-bottom-right">
          <div class="hud-active-reload" hidden>
            <div class="ar-track">
              <div class="ar-sweet"></div>
              <div class="ar-needle"></div>
            </div>
          </div>
          <div class="hud-reload-hint" hidden>[R] REFILL</div>
          <div class="hud-weapon-meta">
            <span class="hud-tier-pill" data-tier="0">GENERIC</span>
            <span class="hud-mod-pill" hidden>CRYO</span>
            <span class="hud-weapon-name">ISOPROPYL SQUIRT BOTTLE</span>
          </div>
          <div class="hud-ammo-cluster">
            <div class="hud-bottle-meter"><div class="hud-bottle-fill"></div></div>
            <div class="hud-ammo-nums">
              <span class="hud-ammo-mag">120</span>
              <span class="hud-ammo-sep">/</span>
              <span class="hud-ammo-res">480 mL</span>
            </div>
          </div>
          <div class="hud-slots"></div>
        </div>
      </div>

      <!-- ERGONOMIC COD-MOBILE TOUCH CONTROLS -->
      <div class="touch-layer" hidden>
        <div class="touch-move-zone">
          <div class="touch-move-hint" aria-hidden="true"><div class="touch-move-hint-knob"></div><span>MOVE</span></div>
          <div class="touch-stick-base" hidden><div class="touch-stick-knob"></div></div>
        </div>
        <div class="touch-look-zone"></div>
        <div class="touch-arc">
          <button class="tc-btn tc-use" data-act="interact" hidden>USE</button>
          <button class="tc-btn tc-ads" data-act="ads">ADS</button>
          <button class="tc-btn tc-reload" data-act="reload">REFILL</button>
          <button class="tc-btn tc-purge" data-act="purge">PURGE</button>
          <button class="tc-btn tc-swap" data-act="swap">SWAP</button>
          <button class="tc-btn tc-decoy" data-act="decoy">DEC 2</button>
          <button class="tc-btn tc-melee" data-act="melee">WIPE</button>
          <button class="tc-btn tc-crouch" data-act="crouch">SLIDE</button>
          <button class="tc-btn tc-fire" data-act="fire">SPRAY</button>
        </div>
      </div>

      <!-- CINEMATIC LOBBY TITLE OVERLAY (No Center Web Form!) -->
      <div class="title-overlay">
        <div class="title-topbar">
          <button class="pill-btn pal-pill" id="title-pal-btn">
            <span class="pal-avatar" id="title-pal-avatar">EU</span>
            <span class="pal-info">
              <strong id="title-pal-name">Dr. Eugene</strong>
              <small id="title-pal-perk">Balanced • Sinus Purge</small>
            </span>
          </button>

          <div class="title-right-pills">
            <a href="?mode=2d" id="title-2d-link" class="pill-btn icon-pill">2D CLASSIC</a>
            <button class="pill-btn icon-pill" id="title-armory-btn">ARMORY</button>
            <button class="pill-btn icon-pill" id="title-ranks-btn">RANKS</button>
            <button class="pill-btn icon-pill" id="title-mute-btn">SFX ON</button>
            <button class="pill-btn icon-pill" id="title-settings-btn">SETTINGS</button>
          </div>
        </div>

        <div class="title-hero">
          <div class="title-kicker">EUGENELAND URGENT CARE <span class="kicker-tail">// FIRST-PERSON SHIFT</span></div>
          <h1 class="title-logo">EUGENEICKS</h1>
          <div class="title-best-badge" hidden></div>
        </div>

        <div class="title-bottombar">
          <div class="title-cta-row">
            <button class="start-cta" id="fps-start-btn">START SHIFT →</button>
            <button class="resume-cta" id="fps-resume-saved-btn" hidden>RESUME ROUND 2 →</button>
          </div>
          <div class="title-mode-pills">
            <button class="mode-pill" data-diff="walkIn">WALK-IN</button>
            <button class="mode-pill active" data-diff="urgent">URGENT</button>
            <button class="mode-pill" data-diff="trauma">TRAUMA CENTER</button>
            <button class="mode-pill shift-pill" id="title-shift-btn">TODAY'S SHIFT: FLU SEASON</button>
          </div>
        </div>
      </div>

      <!-- SLIDE-IN SETTINGS DRAWER -->
      <div class="settings-backdrop" role="dialog" aria-modal="true" aria-label="Settings" hidden>
        <div class="pause-panel">
          <div class="pause-header">SETTINGS</div>
          <button class="p-row p-primary" id="set-close-btn">DONE</button>
          <div class="p-split">
            <button class="p-row" id="set-sfx-btn">SOUND: ON</button>
            <button class="p-row" id="set-haptics-btn">HAPTICS: ON</button>
          </div>
          <div class="p-split">
            <button class="p-row" id="set-autofire-btn">AUTO-FIRE: ON</button>
            <button class="p-row" id="set-aimassist-btn">AIM ASSIST: ON</button>
          </div>
          <div class="p-split">
            <button class="p-row" id="set-qual-btn">GRAPHICS: ULTRA</button>
            <button class="p-row" id="set-sens-up">AIM SENS: 1.0×</button>
          </div>
          <button class="p-row" id="set-sens-down">LOWER AIM SENSITIVITY −</button>
          <div class="p-split">
            <button class="p-row" id="hud-cb-btn" aria-label="Cycle Colorblind Palette"></button>
            <button class="p-row" id="hud-cc-btn" aria-label="Toggle Audio Captions"></button>
          </div>
          <div class="p-split">
            <button class="p-row" id="hud-rm-btn" aria-label="Toggle Reduced Motion"></button>
            <button class="p-row" id="hud-scale-btn" aria-label="Cycle HUD Text Scale"></button>
          </div>
          <div class="p-split">
            <button class="p-row" id="hud-hc-btn" aria-label="Toggle High-Contrast Reticle"></button>
            <button class="p-row" id="hud-ret-btn" aria-label="Cycle Reticle Color"></button>
          </div>
          <div class="p-split">
            <button class="p-row" id="set-preset-lowvision">LOW-VISION (Alt+1)</button>
            <button class="p-row" id="set-preset-motionsafe">MOTION-SAFE (Alt+2)</button>
            <button class="p-row" id="set-preset-captions">CAPTIONS (Alt+3)</button>
          </div>
          <div class="p-row" id="set-a11y-summary" style="font-size:11px;opacity:0.85;cursor:default;">A11Y (0 active)</div>
          <button class="p-row" id="set-a11y-export-btn">COPY A11Y PROFILE JSON</button>
          <div class="p-split">
            <input class="p-row" id="set-a11y-import-input" type="text" placeholder="Paste A11Y JSON…" aria-label="Accessibility profile JSON" style="text-transform:none;font-size:11px;" />
            <button class="p-row" id="set-a11y-import-btn">IMPORT A11Y JSON</button>
          </div>
          <div class="p-row" id="set-a11y-import-status" aria-live="polite" style="font-size:11px;opacity:0.85;cursor:default;display:none;"></div>
          <button class="p-row" id="set-a11y-reset-btn">RESET A11Y TO DEFAULTS</button>
          <button class="p-row" id="set-app-btn" hidden>APP SETTINGS · PRIVACY</button>
          <a href="?mode=2d" class="p-row p-link">2D CLASSIC</a>
        </div>
      </div>

      <!-- EUGENEICKS-STYLE PAUSE MENU -->
      <div class="pause-overlay" hidden>
        <div class="pause-panel">
          <div class="pause-header">PAUSED</div>
          <div class="pause-tip">Shift auto-saved! Grab Perk-a-Cola machines, power-up drops, and Lab Compounding.</div>
          <button class="p-row p-primary" id="fps-resume-btn">RESUME</button>
          <div class="p-split">
            <button class="p-row" id="pause-sfx-btn">SOUND: ON</button>
            <button class="p-row" id="pause-haptics-btn">HAPTICS: ON</button>
          </div>
          <div class="p-split">
            <button class="p-row" id="pause-autofire-btn">AUTO-FIRE: ON</button>
            <button class="p-row" id="pause-aimassist-btn">AIM ASSIST: ON</button>
          </div>
          <button class="p-row" id="pause-qual-btn">GRAPHICS: ULTRA</button>
          <button class="p-row" id="pause-settings-btn">SETTINGS</button>
          <div class="p-split">
            <button class="p-row" id="fps-restart-btn">RESTART SHIFT</button>
            <button class="p-row p-danger" id="fps-quit-btn">QUIT TO TITLE</button>
          </div>
          <a href="?mode=2d" class="p-row p-link">2D CLASSIC</a>
        </div>
      </div>

      <!-- DISCHARGE SUMMARY (GAME OVER) -->
      <div class="gameover-overlay" hidden>
        <div class="pause-panel go-panel">
          <div class="go-kicker">EUGENELAND URGENT CARE // DISCHARGE SUMMARY</div>
          <div class="go-record-badge" hidden>NEW RECORD!</div>
          <div class="pause-header go-title">SHIFT TERMINATED</div>
          <div class="go-note">Overwhelmed by germs.</div>
          <div class="go-stats"></div>
          <div class="go-best-footer" hidden></div>
          <div class="go-submit-row">
            <input type="text" class="go-name-input" id="go-name-input" maxlength="18" placeholder="Provider Name" />
            <button class="p-row go-submit-btn" id="go-submit-btn">SUBMIT SCORE</button>
          </div>
          <div class="go-submit-status" hidden></div>
          <button class="p-row p-primary" id="fps-retry-btn">CLOCK BACK IN →</button>
          <button class="p-row" id="fps-go-title-btn">RETURN TO LOBBY</button>
        </div>
      </div>

      <!-- ONLINE LEADERBOARD MODAL -->
      <div class="leaderboard-backdrop" hidden>
        <div class="pause-panel lb-panel">
          <div class="pause-header">CLINIC LEADERBOARD</div>
          <div class="lb-list">Loading scores...</div>
          <button class="p-row p-primary" id="lb-close-btn">CLOSE</button>
        </div>
      </div>

      <!-- CME ARMORY MODAL -->
      <div class="armory-backdrop" hidden>
        <div class="pause-panel armory-panel">
          <div class="pause-header">CME ARMORY</div>
          <div class="armory-cme">0 CME CREDITS</div>
          <div class="armory-list"></div>
          <button class="p-row p-primary" id="armory-close-btn">DONE</button>
        </div>
      </div>
    `;
    container.appendChild(this.root);

    this.titleOverlay = this.root.querySelector('.title-overlay')!;
    this.settingsDrawer = this.root.querySelector('.settings-backdrop')!;
    this.pauseOverlay = this.root.querySelector('.pause-overlay')!;
    this.gameOverOverlay = this.root.querySelector('.gameover-overlay')!;
    this.hudLayer = this.root.querySelector('.hud-layer')!;
    this.touchLayer = this.root.querySelector('.touch-layer')!;

    this.roundTallyEl = this.root.querySelector('.hud-round-tally')!;
    this.roundNumEl = this.root.querySelector('.hud-round-num')!;
    this.compassTape = this.root.querySelector('.compass-tape')!;
    this.compassBlipsEl = this.root.querySelector('.compass-blips')!;
    this.roomLabel = this.root.querySelector('.hud-room-name')!;
    this.germsLabel = this.root.querySelector('.hud-germs-left')!;
    this.streakPill = this.root.querySelector('.hud-streak')!;

    this.hpFill = this.root.querySelector('.hud-hp-fill')!;
    this.hpText = this.root.querySelector('.hud-hp-text')!;
    this.palTagEl = this.root.querySelector('.hud-pal-tag')!;
    this.copaysEl = this.root.querySelector('.hud-copays')!;
    this.copayPopLayer = this.root.querySelector('.hud-copay-pops')!;
    this.scoreEl = this.root.querySelector('.hud-score')!;
    this.purgeFill = this.root.querySelector('.hud-purge-fill')!;
    this.purgeLabel = this.root.querySelector('.hud-purge-label')!;

    this.weaponNameEl = this.root.querySelector('.hud-weapon-name')!;
    this.weaponTierEl = this.root.querySelector('.hud-tier-pill')!;
    this.weaponModEl = this.root.querySelector('.hud-mod-pill')!;
    this.ammoMagEl = this.root.querySelector('.hud-ammo-mag')!;
    this.ammoReserveEl = this.root.querySelector('.hud-ammo-res')!;
    this.bottleFillEl = this.root.querySelector('.hud-bottle-fill')!;
    this.weaponSlotsEl = this.root.querySelector('.hud-slots')!;
    this.reloadHintEl = this.root.querySelector('.hud-reload-hint')!;
    this.activeReloadWrap = this.root.querySelector('.hud-active-reload')!;
    this.activeReloadSweetEl = this.root.querySelector('.ar-sweet')!;
    this.activeReloadNeedleEl = this.root.querySelector('.ar-needle')!;
    this.touchReloadBtn = this.root.querySelector('.tc-reload');

    this.interactEl = this.root.querySelector('.hud-interact')!;
    this.bannerWrap = this.root.querySelector('.hud-banner-wrap')!;
    this.bannerEl = this.root.querySelector('.hud-banner-title')!;
    this.bannerSubEl = this.root.querySelector('.hud-banner-sub')!;
    this.killFeedEl = this.root.querySelector('.hud-killfeed')!;
    this.killsEl = this.root.querySelector('.hud-kills')!;
    this.bossDipEl = this.root.querySelector('.hud-boss-dip')!;
    this.bossPlateEl = this.root.querySelector('.hud-boss-plate')!;
    this.bossBarWrap = this.root.querySelector('.hud-boss')!;
    this.bossNameEl = this.root.querySelector('.hud-boss-name')!;
    this.bossFillEl = this.root.querySelector('.hud-boss-fill')!;

    this.damageVignette = this.root.querySelector('.fx-dmg')!;
    this.damageArc = this.root.querySelector('.fx-dmg-arc')!;
    this.mucusVignette = this.root.querySelector('.fx-mucus')!;
    this.crosshair = this.root.querySelector('.hud-crosshair')!;
    this.hitmarker = this.root.querySelector('.hud-hitmarker')!;
    this.dmgLayer = this.root.querySelector('.hud-dmg-nums')!;
    for (let i = 0; i < 14; i++) {
      const span = document.createElement('span');
      span.className = 'dmg-num';
      this.dmgLayer.appendChild(span);
      this.dmgPool.push(span);
    }
    this.wpLayer = this.root.querySelector('.hud-waypoints')!;
    for (let i = 0; i < 4; i++) {
      const el = document.createElement('div');
      el.className = 'hud-wp';
      el.hidden = true;
      const diamond = document.createElement('span');
      diamond.className = 'wp-diamond';
      const label = document.createElement('span');
      label.className = 'wp-label';
      const dist = document.createElement('span');
      dist.className = 'wp-dist';
      el.append(diamond, label, dist);
      this.wpLayer.appendChild(el);
      this.wpPool.push({ root: el, label, dist });
    }
    this.medalWrap = this.root.querySelector('.hud-medal')!;
    this.medalTitleEl = this.root.querySelector('.medal-title')!;
    this.medalSubEl = this.root.querySelector('.medal-sub')!;
    const pauseTipEl = this.root.querySelector('.pause-tip');
    if (pauseTipEl) {
      const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      pauseTipEl.textContent = isTouch
        ? 'Controls: Left\u00a0Stick Move • Drag\u00a0Spray to\u00a0Aim • Tap\u00a0USE/REVIVE • Auto-Fire\u00a0&\u00a0Aim\u00a0Assist below'
        : 'Controls: WASD\u00a0Move • Mouse/Arrows\u00a0Aim • V\u00a0Wipe • C\u00a0Slide • F\u00a0Purge • G\u00a0Decoy • E\u00a0Use/Revive';
    }
    this.touchUseBtn = this.root.querySelector('.tc-use')!;
    this.touchPurgeBtn = this.root.querySelector('.tc-purge')!;
    this.touchDecoyBtn = this.root.querySelector('.tc-decoy')!;
    this.touchCrouchBtn = this.root.querySelector('.tc-crouch')!;
    this.perksRowEl = this.root.querySelector('.hud-perks-row')!;
    this.powerupsRowEl = this.root.querySelector('.hud-powerups-row')!;
    this.titleBestBadgeEl = this.root.querySelector('.title-best-badge')!;
    this.resumeSavedBtn = this.root.querySelector('#fps-resume-saved-btn')!;
    this.dailyShiftBtn = this.root.querySelector('#title-shift-btn')!;
    this.leaderboardBackdrop = this.root.querySelector('.leaderboard-backdrop')!;
    this.leaderboardListEl = this.root.querySelector('.lb-list')!;
    this.armoryBackdrop = this.root.querySelector('.armory-backdrop')!;
    this.armoryCmeEl = this.root.querySelector('.armory-cme')!;
    this.armoryListEl = this.root.querySelector('.armory-list')!;
    this.minimapCanvas = this.root.querySelector('.hud-minimap')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.mapBtn = this.root.querySelector('#hud-map-btn')!;
    this.cbBtn = this.root.querySelector('#hud-cb-btn')!;
    this.minimapCanvas.hidden = !this.minimapVisible;
    this.mapBtn.classList.toggle('active', this.minimapVisible);
    this.colorblindMode = loadColorblindMode(window.localStorage);
    this.applyColorblindMode(this.colorblindMode);
    this.ccBtn = this.root.querySelector('#hud-cc-btn')!;
    this.captionsEl = this.root.querySelector('.hud-captions')!;
    this.captionsEnabled = loadAudioCaptionsEnabled(window.localStorage);
    this.syncAudioCaptionsUi();
    this.rmBtn = this.root.querySelector('#hud-rm-btn')!;
    const prefersReduced = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;
    this.reducedMotion = loadReducedMotionEnabled(window.localStorage, prefersReduced);
    this.syncReducedMotionUi();
    this.scaleBtn = this.root.querySelector('#hud-scale-btn')!;
    this.hudTextScale = loadHudTextScale(window.localStorage);
    this.syncHudTextScaleUi();
    this.hcBtn = this.root.querySelector('#hud-hc-btn')!;
    this.highContrastReticle = loadHighContrastReticle(window.localStorage);
    this.syncHighContrastReticleUi();
    this.retBtn = this.root.querySelector('#hud-ret-btn')!;
    this.reticleColor = loadReticleColorPreset(window.localStorage);
    this.syncReticleColorUi();
    this.a11ySummaryEl = this.root.querySelector('#set-a11y-summary')!;
    this.syncAccessibilitySummaryUi();
    this.root.querySelector('#set-preset-lowvision')?.addEventListener('click', () => this.applyPreset('lowVision'));
    this.root.querySelector('#set-preset-motionsafe')?.addEventListener('click', () => this.applyPreset('motionSafe'));
    this.root.querySelector('#set-preset-captions')?.addEventListener('click', () => this.applyPreset('silentCaptioned'));
    const exportBtn = this.root.querySelector('#set-a11y-export-btn') as HTMLButtonElement | null;
    exportBtn?.addEventListener('click', () => {
      const json = this.exportAccessibilityProfileJson();
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(json);
      }
      exportBtn.textContent = 'A11Y PROFILE COPIED ✓';
      setTimeout(() => {
        exportBtn.textContent = 'COPY A11Y PROFILE JSON';
      }, 1600);
    });
    const importInput = this.root.querySelector('#set-a11y-import-input') as HTMLInputElement | null;
    const importBtn = this.root.querySelector('#set-a11y-import-btn') as HTMLButtonElement | null;
    const importStatus = this.root.querySelector('#set-a11y-import-status') as HTMLElement | null;
    const handleProfileImport = () => {
      const raw = importInput?.value ?? '';
      const trimmed = raw.trim();
      const res = trimmed.length > 0 ? importAccessibilityProfile(trimmed, window.localStorage) : null;
      if (res?.ok && res.profile) {
        this.importAccessibilityProfileJson(trimmed);
        if (importInput) importInput.value = '';
      }
      const fb = formatAccessibilityImportFeedback(raw, res);
      if (importStatus) {
        importStatus.textContent = fb.message;
        importStatus.style.display = 'block';
        importStatus.style.color = fb.ok ? '#8ef5b1' : '#ff9b9b';
      }
    };
    importBtn?.addEventListener('click', handleProfileImport);
    importInput?.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        handleProfileImport();
      }
    });
    const setResetBtn = this.root.querySelector('#set-a11y-reset-btn') as HTMLButtonElement | null;
    setResetBtn?.addEventListener('click', () => {
      this.resetAccessibilityPreferences();
      if (importStatus) {
        importStatus.textContent = formatAccessibilityResetFeedback();
        importStatus.style.display = 'block';
        importStatus.style.color = '#8ef5b1';
      }
    });

    this.goRecordBadgeEl = this.root.querySelector('.go-record-badge')!;
    this.goTitleEl = this.root.querySelector('.go-title')!;
    this.goSummaryEl = this.root.querySelector('.go-note')!;
    this.lastStandWrap = this.root.querySelector('.hud-laststand')!;
    this.bleedFillEl = this.root.querySelector('.ls-bleed-fill')!;
    this.reviveFillEl = this.root.querySelector('.ls-revive-fill')!;
    this.lastStandTextEl = this.root.querySelector('.ls-title')!;
    this.exfilPillEl = this.root.querySelector('.hud-exfil')!;
    this.epiBadgeEl = this.root.querySelector('.hud-epi-badge')!;
    this.goStatsEl = this.root.querySelector('.go-stats')!;
    this.goBestFooterEl = this.root.querySelector('.go-best-footer')!;
    this.goNameInput = this.root.querySelector('#go-name-input')!;
    this.goSubmitBtn = this.root.querySelector('#go-submit-btn')!;
    this.goSubmitStatus = this.root.querySelector('.go-submit-status')!;
    this.goNameInput.value = getSavedPlayerName();

    this.buildCompassTape();
    this.bindEvents();
    this.syncSettingsLabels();
  }

  private buildCompassTape(): void {
    // 720 degrees of cardinal ticks so sliding smoothly wraps seamlessly
    const marks = ['N', '·', 'NE', '·', 'E', '·', 'SE', '·', 'S', '·', 'SW', '·', 'W', '·', 'NW', '·'];
    const repeated = [...marks, ...marks, ...marks];
    this.compassTape.innerHTML = repeated
      .map((m) => `<span class="${m.length === 1 && m !== '·' ? 'c-major' : ''}">${m}</span>`)
      .join('');
  }

  private bindEvents(): void {
    this.root.querySelector('#fps-start-btn')!.addEventListener('click', () => this.callbacks.onStart());
    this.resumeSavedBtn.addEventListener('click', () => this.callbacks.onResumeSavedShift());
    this.root.querySelector('#fps-resume-btn')!.addEventListener('click', () => this.callbacks.onResume());
    this.root.querySelector('#hud-pause-btn')!.addEventListener('click', () => this.callbacks.onPause());
    this.mapBtn.addEventListener('click', () => this.toggleMinimap());
    this.cbBtn.addEventListener('click', () => this.cycleColorblindMode());
    this.ccBtn.addEventListener('click', () => this.toggleAudioCaptions());
    this.rmBtn.addEventListener('click', () => this.toggleReducedMotion());
    this.scaleBtn.addEventListener('click', () => this.cycleHudTextScale());
    this.hcBtn.addEventListener('click', () => this.toggleHighContrastReticle());
    this.retBtn.addEventListener('click', () => this.cycleReticleColor());
    this.root.querySelector('#fps-restart-btn')!.addEventListener('click', () => this.callbacks.onRestart());
    this.root.querySelector('#fps-retry-btn')!.addEventListener('click', () => this.callbacks.onRestart());
    this.root.querySelector('#fps-quit-btn')!.addEventListener('click', () => this.callbacks.onQuitToTitle());
    this.root.querySelector('#fps-go-title-btn')!.addEventListener('click', () => this.callbacks.onQuitToTitle());

    // Pal switcher pill on title
    this.root.querySelector('#title-pal-btn')!.addEventListener('click', () => {
      this.selectedPalIdx = (this.selectedPalIdx + 1) % PALS.length;
      const p = PALS[this.selectedPalIdx];
      this.root.querySelector('#title-pal-avatar')!.textContent = p.badge;
      this.root.querySelector('#title-pal-name')!.textContent = p.name;
      this.root.querySelector('#title-pal-perk')!.textContent = p.perk;
      this.callbacks.onPalChange(p.id);
    });

    // Difficulty pills
    this.root.querySelectorAll('.mode-pill[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const diff = (btn as HTMLElement).dataset.diff as 'walkIn' | 'urgent' | 'trauma';
        this.selectedDifficulty = diff;
        this.root.querySelectorAll('.mode-pill[data-diff]').forEach((b) => b.classList.toggle('active', b === btn));
        this.callbacks.onDifficultyChange(diff);
      });
    });

    this.dailyShiftBtn.addEventListener('click', () => {
      const enabled = this.callbacks.onDailyShiftToggle();
      if (this.dailyShiftMeta) this.setDailyShiftMeta(this.dailyShiftMeta, enabled);
    });

    // All three 2D Classic links; an href alone would drop `?native` in the app
    this.root.querySelectorAll('a[href="?mode=2d"]').forEach((link) => link.addEventListener('click', (e) => {
      e.preventDefault();
      switchAppMode('2d');
    }));
    this.root.querySelector('#title-ranks-btn')!.addEventListener('click', () => {
      if (hasNativeHost()) {
        postNativeMessage({ type: 'openGameCenter' });
        return;
      }
      void this.openLeaderboard();
    });
    this.root.querySelector('#lb-close-btn')!.addEventListener('click', () => {
      this.leaderboardBackdrop.hidden = true;
    });
    this.root.querySelector('#title-armory-btn')!.addEventListener('click', () => {
      this.renderArmoryModal(loadCareerStats());
      this.armoryBackdrop.hidden = false;
    });
    this.root.querySelector('#armory-close-btn')!.addEventListener('click', () => {
      this.armoryBackdrop.hidden = true;
    });
    this.armoryListEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-armory-id]') as HTMLElement | null;
      if (!btn) return;
      const id = btn.dataset.armoryId as ArmoryUpgradeId;
      const res = this.callbacks.onPurchaseArmory(id);
      this.renderArmoryModal(res.stats);
    });

    this.goSubmitBtn.addEventListener('click', () => {
      void this.handleSubmitScore();
    });
    // In the app scores go to Game Center, so nothing is posted to the web board
    this.root.querySelector<HTMLElement>('.go-submit-row')!.hidden = hasNativeHost();

    // The app's own sheet: haptics, music, privacy policy
    const appBtn = this.root.querySelector('#set-app-btn') as HTMLButtonElement;
    appBtn.hidden = !hasNativeHost();
    appBtn.addEventListener('click', () => postNativeMessage({ type: 'openSettings' }));

    // Settings drawer
    const titleSettingsBtn = this.root.querySelector('#title-settings-btn') as HTMLButtonElement;
    const pauseSettingsBtn = this.root.querySelector('#pause-settings-btn') as HTMLButtonElement;
    const setCloseBtn = this.root.querySelector('#set-close-btn') as HTMLButtonElement;
    let settingsOpener = titleSettingsBtn;
    for (const opener of [titleSettingsBtn, pauseSettingsBtn]) {
      opener.addEventListener('click', () => {
        settingsOpener = opener;
        this.settingsDrawer.hidden = false;
        setCloseBtn.focus();
      });
    }
    setCloseBtn.addEventListener('click', () => {
      this.settingsDrawer.hidden = true;
      settingsOpener.focus();
    });

    const toggleMute = () => {
      this.muted = this.callbacks.onMuteToggle();
      this.syncSettingsLabels();
    };
    this.root.querySelector('#title-mute-btn')!.addEventListener('click', toggleMute);
    this.root.querySelector('#set-sfx-btn')!.addEventListener('click', toggleMute);
    this.root.querySelector('#pause-sfx-btn')!.addEventListener('click', toggleMute);
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Tab' && !this.settingsDrawer.hidden) {
        const focusables = Array.from(
          this.settingsDrawer.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => !el.closest('[hidden]'));
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (!active || !this.settingsDrawer.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (e.key === 'Escape' && !this.settingsDrawer.hidden) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.settingsDrawer.hidden = true;
        settingsOpener.focus();
        return;
      }
      if (isQuickMuteShortcut(e)) {
        e.preventDefault();
        toggleMute();
        return;
      }
      const a11yAction = resolveAccessibilityHotkey(e);
      if (a11yAction === 'reset') {
        e.preventDefault();
        this.resetAccessibilityPreferences();
      } else if (a11yAction) {
        e.preventDefault();
        this.applyPreset(a11yAction);
      }
    });

    const toggleQual = () => {
      this.ultraQuality = !this.ultraQuality;
      this.callbacks.onQualityChange(this.ultraQuality);
      this.syncSettingsLabels();
    };
    this.root.querySelector('#set-qual-btn')!.addEventListener('click', toggleQual);
    this.root.querySelector('#pause-qual-btn')!.addEventListener('click', toggleQual);

    const toggleAutoFire = () => {
      this.autoFireOn = this.callbacks.onAutoFireToggle();
      this.syncSettingsLabels();
    };
    this.root.querySelector('#set-autofire-btn')!.addEventListener('click', toggleAutoFire);
    this.root.querySelector('#pause-autofire-btn')!.addEventListener('click', toggleAutoFire);

    const toggleAimAssist = () => {
      this.aimAssistOn = this.callbacks.onAimAssistToggle();
      this.syncSettingsLabels();
    };
    this.root.querySelector('#set-aimassist-btn')!.addEventListener('click', toggleAimAssist);
    this.root.querySelector('#pause-aimassist-btn')!.addEventListener('click', toggleAimAssist);

    const toggleHaptics = () => {
      this.hapticsOn = this.callbacks.onHapticsToggle();
      this.syncSettingsLabels();
    };
    this.root.querySelector('#set-haptics-btn')!.addEventListener('click', toggleHaptics);
    this.root.querySelector('#pause-haptics-btn')!.addEventListener('click', toggleHaptics);

    this.root.querySelector('#set-sens-down')!.addEventListener('click', () => {
      this.sensitivity = Math.max(0.4, Math.round((this.sensitivity - 0.2) * 10) / 10);
      this.callbacks.onSensitivityChange(this.sensitivity);
      this.syncSettingsLabels();
    });
    this.root.querySelector('#set-sens-up')!.addEventListener('click', () => {
      this.sensitivity = Math.min(2.4, Math.round((this.sensitivity + 0.2) * 10) / 10);
      this.callbacks.onSensitivityChange(this.sensitivity);
      this.syncSettingsLabels();
    });

    // Tappable weapon slots
    this.weaponSlotsEl.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest('[data-slot]') as HTMLElement | null;
      if (target) {
        const idx = parseInt(target.dataset.slot!, 10);
        if (!Number.isNaN(idx)) this.callbacks.onSelectWeapon(idx);
      }
    });

    // Touch controls
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    if (isTouch) {
      this.setupTouchControls();
    }
  }

  public applySavedPrefs(prefs: FpsPrefs): void {
    this.muted = prefs.muted;
    this.ultraQuality = prefs.ultraQuality;
    this.sensitivity = prefs.sensitivity;
    this.autoFireOn = prefs.autoFireEnabled;
    this.aimAssistOn = prefs.aimAssistEnabled;
    this.hapticsOn = prefs.hapticsEnabled;
    this.selectedDifficulty = prefs.difficulty;

    const palIdx = PALS.findIndex((p) => p.id === prefs.palId);
    if (palIdx >= 0) {
      this.selectedPalIdx = palIdx;
      const p = PALS[palIdx];
      this.root.querySelector('#title-pal-avatar')!.textContent = p.badge;
      this.root.querySelector('#title-pal-name')!.textContent = p.name;
      this.root.querySelector('#title-pal-perk')!.textContent = p.perk;
    }
    this.root.querySelectorAll('.mode-pill').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.diff === prefs.difficulty);
    });
    this.syncSettingsLabels();
  }

  public setDailyShiftMeta(meta: DailyShiftMeta, enabled: boolean): void {
    this.dailyShiftMeta = meta;
    this.dailyShiftBtn.classList.toggle('active', enabled);
    this.dailyShiftBtn.textContent = enabled
      ? `TODAY'S SHIFT: ${meta.label} ✓`
      : `TODAY'S SHIFT: ${meta.label}`;
    this.dailyShiftBtn.title = meta.shortDesc;
  }

  public setTitleMeta(stats: FpsCareerStats, checkpointRound: number | null): void {
    const cme = stats.cmeCredits ?? 0;
    if (stats.bestRound > 0 || stats.bestScore > 0 || cme > 0) {
      this.titleBestBadgeEl.hidden = false;
      this.titleBestBadgeEl.textContent = `BEST: ROUND ${stats.bestRound} • ${stats.bestScore.toLocaleString()} PTS • ${cme} CME`;
    } else {
      this.titleBestBadgeEl.hidden = true;
    }
    if (checkpointRound && checkpointRound >= 1) {
      this.resumeSavedBtn.hidden = false;
      this.resumeSavedBtn.textContent = `RESUME ROUND ${checkpointRound} →`;
    } else {
      this.resumeSavedBtn.hidden = true;
    }
  }

  private async openLeaderboard(): Promise<void> {
    this.leaderboardBackdrop.hidden = false;
    this.leaderboardListEl.innerHTML = '<div class="lb-empty">Fetching clinic records...</div>';
    const res = await fetchOnlineLeaderboard({ limit: 10 });
    if (!res.ok) {
      this.leaderboardListEl.innerHTML = `<div class="lb-empty">${res.error ?? 'Leaderboard unavailable offline'}</div>`;
      return;
    }
    if (res.scores.length === 0) {
      this.leaderboardListEl.innerHTML = '<div class="lb-empty">No scores recorded yet. Be the first!</div>';
      return;
    }
    this.leaderboardListEl.innerHTML = res.scores
      .map(
        (s, idx) =>
          `<div class="lb-row"><span>#${idx + 1} ${s.name}</span><b>R${s.round} • ${s.score.toLocaleString()}</b></div>`,
      )
      .join('');
  }

  private renderArmoryModal(stats: FpsCareerStats): void {
    const cme = stats.cmeCredits ?? 0;
    const owned = new Set(stats.armoryUpgrades ?? []);
    this.armoryCmeEl.textContent = `${cme} CME CREDITS AVAILABLE`;
    this.armoryListEl.innerHTML = ARMORY_UPGRADES.map((u) => {
      const isOwned = owned.has(u.id);
      const canBuy = !isOwned && cme >= u.cost;
      return `<div class="armory-row">
        <div class="armory-info"><strong>${u.name}</strong><small>${u.desc}</small></div>
        <button class="armory-buy ${isOwned ? 'owned' : ''}" data-armory-id="${u.id}" ${!canBuy ? 'disabled' : ''}>
          ${isOwned ? 'OWNED' : `${u.cost} CME`}
        </button>
      </div>`;
    }).join('');
  }

  private async handleSubmitScore(): Promise<void> {
    if (!this.lastRunSubmit) return;
    const rawName = this.goNameInput.value.trim() || 'Dr. Eugene';
    savePlayerName(rawName);
    this.goSubmitBtn.disabled = true;
    this.goSubmitStatus.hidden = false;
    this.goSubmitStatus.textContent = 'Submitting...';
    const res = await submitOnlineScore({
      name: rawName,
      score: this.lastRunSubmit.score,
      round: this.lastRunSubmit.round,
      mode: this.lastRunSubmit.mode,
      difficulty: this.lastRunSubmit.difficulty,
      provider: this.lastRunSubmit.palName,
      streak: this.lastRunSubmit.bestStreak,
      kills: this.lastRunSubmit.kills,
    });
    if (res.ok) {
      this.goSubmitStatus.textContent = 'Score posted to Clinic Leaderboard!';
    } else {
      this.goSubmitStatus.textContent = res.error ?? 'Submit failed';
      this.goSubmitBtn.disabled = false;
    }
  }

  private syncSettingsLabels(): void {
    const sfxText = this.muted ? 'SOUND: OFF' : 'SOUND: ON';
    this.root.querySelector('#title-mute-btn')!.textContent = this.muted ? 'SFX OFF' : 'SFX ON';
    this.root.querySelector('#set-sfx-btn')!.textContent = sfxText;
    this.root.querySelector('#pause-sfx-btn')!.textContent = sfxText;

    const qText = this.ultraQuality ? 'GRAPHICS: ULTRA' : 'GRAPHICS: HIGH 60FPS';
    this.root.querySelector('#set-qual-btn')!.textContent = qText;
    this.root.querySelector('#pause-qual-btn')!.textContent = qText;

    const afText = this.autoFireOn ? 'ON' : 'OFF';
    this.root.querySelector('#set-autofire-btn')!.textContent = `AUTO-FIRE: ${afText}`;
    this.root.querySelector('#pause-autofire-btn')!.textContent = `AUTO-FIRE: ${afText}`;

    const aaText = this.aimAssistOn ? 'ON' : 'OFF';
    this.root.querySelector('#set-aimassist-btn')!.textContent = `AIM ASSIST: ${aaText}`;
    this.root.querySelector('#pause-aimassist-btn')!.textContent = `AIM ASSIST: ${aaText}`;

    const hapText = this.hapticsOn ? 'ON' : 'OFF';
    this.root.querySelector('#set-haptics-btn')!.textContent = `HAPTICS: ${hapText}`;
    this.root.querySelector('#pause-haptics-btn')!.textContent = `HAPTICS: ${hapText}`;

    this.root.querySelector('#set-sens-up')!.textContent = `AIM SENS: ${this.sensitivity.toFixed(1)}×`;
    void this.selectedDifficulty;
  }

  private setupTouchControls(): void {
    // Floating dynamic left thumbstick (CoD Mobile style!) with idle movement cue
    const moveZone = this.root.querySelector('.touch-move-zone') as HTMLDivElement;
    const hint = this.root.querySelector('.touch-move-hint') as HTMLDivElement | null;
    const base = this.root.querySelector('.touch-stick-base') as HTMLDivElement;
    const knob = this.root.querySelector('.touch-stick-knob') as HTMLDivElement;
    let stickId: number | null = null;
    let origin = { x: 0, y: 0 };

    moveZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (stickId !== null) return;
      stickId = e.pointerId;
      origin = { x: e.clientX, y: e.clientY };
      base.style.left = `${e.clientX - 54}px`;
      base.style.top = `${e.clientY - 54}px`;
      base.hidden = false;
      if (hint) hint.hidden = true;
      knob.style.transform = 'translate(0,0)';
      moveZone.setPointerCapture(e.pointerId);
    });
    moveZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== stickId) return;
      let dx = e.clientX - origin.x;
      let dy = e.clientY - origin.y;
      const dist = Math.hypot(dx, dy);
      const maxR = 46;
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const sprinting = dy < -maxR * 0.82;
      this.callbacks.onTouchMove(dx / maxR, dy / maxR, sprinting);
    });
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== stickId) return;
      stickId = null;
      base.hidden = true;
      if (hint) hint.hidden = false;
      knob.style.transform = 'translate(0,0)';
      this.callbacks.onTouchMove(0, 0, false);
    };
    moveZone.addEventListener('pointerup', endStick);
    moveZone.addEventListener('pointercancel', endStick);
    moveZone.addEventListener('lostpointercapture', endStick);

    // Right-half smooth drag-to-aim (clamped delta prevents multi-touch camera jumps)
    const lookZone = this.root.querySelector('.touch-look-zone') as HTMLDivElement;
    let lookId: number | null = null;
    let lastLook = { x: 0, y: 0 };
    lookZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (lookId !== null) return;
      lookId = e.pointerId;
      lastLook = { x: e.clientX, y: e.clientY };
      try { lookZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId) return;
      const rawDx = e.clientX - lastLook.x;
      const rawDy = e.clientY - lastLook.y;
      lastLook = { x: e.clientX, y: e.clientY };
      const dx = Math.max(-75, Math.min(75, rawDx));
      const dy = Math.max(-75, Math.min(75, rawDy));
      this.callbacks.onTouchLook(dx * 1.25, dy * 1.0);
    });
    const endLook = (e: PointerEvent) => {
      if (e.pointerId === lookId) lookId = null;
    };
    lookZone.addEventListener('pointerup', endLook);
    lookZone.addEventListener('pointercancel', endLook);
    lookZone.addEventListener('lostpointercapture', endLook);

    // Ergonomic circular buttons (stopPropagation + capture prevents bleeding into lookZone)
    this.root.querySelectorAll('.tc-btn').forEach((btn) => {
      const el = btn as HTMLElement;
      const act = el.dataset.act!;
      if (act === 'fire') {
        let fireId: number | null = null;
        let lastFirePos = { x: 0, y: 0 };
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          fireId = e.pointerId;
          lastFirePos = { x: e.clientX, y: e.clientY };
          try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          el.classList.add('pressed');
          this.callbacks.onTouchAction('fireStart');
        });
        el.addEventListener('pointermove', (e) => {
          if (e.pointerId !== fireId) return;
          const rawDx = e.clientX - lastFirePos.x;
          const rawDy = e.clientY - lastFirePos.y;
          lastFirePos = { x: e.clientX, y: e.clientY };
          const dx = Math.max(-75, Math.min(75, rawDx));
          const dy = Math.max(-75, Math.min(75, rawDy));
          this.callbacks.onTouchLook(dx * 1.25, dy * 1.0);
        });
        const endFire = (e: PointerEvent) => {
          if (fireId !== null && e.pointerId !== fireId) return;
          fireId = null;
          el.classList.remove('pressed');
          this.callbacks.onTouchAction('fireEnd');
        };
        el.addEventListener('pointerup', endFire);
        el.addEventListener('pointercancel', endFire);
        el.addEventListener('lostpointercapture', endFire);
      } else {
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (act === 'ads') this.callbacks.onTouchAction('adsToggle');
          else if (act === 'reload') this.callbacks.onTouchAction('reload');
          else if (act === 'purge') this.callbacks.onTouchAction('purge');
          else if (act === 'swap') this.callbacks.onTouchAction('swap');
          else if (act === 'interact') this.callbacks.onTouchAction('interact');
          else if (act === 'decoy') this.callbacks.onTouchAction('decoy');
          else if (act === 'melee') this.callbacks.onTouchAction('melee');
          else if (act === 'crouch') this.callbacks.onTouchAction('crouch');
        });
        if (act === 'interact') {
          const endInteract = () => this.callbacks.onTouchAction('interactEnd');
          el.addEventListener('pointerup', endInteract);
          el.addEventListener('pointercancel', endInteract);
        }
      }
    });
  }

  public setMode(mode: 'title' | 'playing' | 'paused' | 'gameover'): void {
    this.titleOverlay.hidden = mode !== 'title';
    this.settingsDrawer.hidden = true;
    this.pauseOverlay.hidden = mode !== 'paused';
    this.gameOverOverlay.hidden = mode !== 'gameover';
    this.hudLayer.hidden = mode === 'title';

    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.touchLayer.hidden = !(mode === 'playing' && isTouch);
  }

  public showGameOver(
    deathNote: string,
    round: number,
    kills: number,
    score: number,
    bestStreak: number,
    record?: {
      isNewBestScore: boolean;
      isNewBestRound: boolean;
      bestRound: number;
      bestScore: number;
      cmeEarned?: number;
      totalCme?: number;
      difficulty?: 'walkIn' | 'urgent' | 'trauma';
      palName?: string;
      mode?: 'standard' | 'fluSeason';
      exfilSuccess?: boolean;
    },
  ): void {
    const isVictory = Boolean(record?.exfilSuccess);
    this.goTitleEl.textContent = isVictory ? 'EXFIL SUCCESSFUL' : 'SHIFT TERMINATED';
    this.goTitleEl.classList.toggle('victory', isVictory);
    this.goSummaryEl.textContent = deathNote;
    const cmeEarned = record?.cmeEarned ?? 0;
    this.goStatsEl.innerHTML = `
      <div><span>ROUND</span><strong>${round}</strong></div>
      <div><span>CLEANED</span><strong>${kills}</strong></div>
      <div><span>STREAK</span><strong>${bestStreak}×</strong></div>
      <div><span>SCORE</span><strong>${score.toLocaleString()}</strong></div>
      <div><span>CME EARNED</span><strong>+${cmeEarned}</strong></div>
      <div><span>TOTAL CME</span><strong>${record?.totalCme ?? cmeEarned}</strong></div>
    `;
    this.lastRunSubmit = {
      round,
      score,
      kills,
      bestStreak,
      difficulty: record?.difficulty ?? this.selectedDifficulty,
      palName: record?.palName ?? 'Eugene',
      mode: record?.mode ?? 'standard',
    };
    this.goSubmitBtn.disabled = false;
    this.goSubmitStatus.hidden = true;
    this.goNameInput.value = getSavedPlayerName();
    if (record && (record.isNewBestScore || record.isNewBestRound)) {
      this.goRecordBadgeEl.hidden = false;
      this.goRecordBadgeEl.textContent = record.isNewBestRound && record.isNewBestScore
        ? 'NEW BEST ROUND & HIGH SCORE!'
        : record.isNewBestRound ? 'NEW BEST ROUND!' : 'NEW HIGH SCORE!';
    } else {
      this.goRecordBadgeEl.hidden = true;
    }
    if (record && record.bestRound > 0) {
      this.goBestFooterEl.hidden = false;
      this.goBestFooterEl.textContent = `ALL-TIME BEST: ROUND ${record.bestRound} • ${record.bestScore.toLocaleString()} PTS`;
    } else {
      this.goBestFooterEl.hidden = true;
    }
    this.setMode('gameover');
  }

  public showMedal(title: string, sub: string, tone: 'gold' | 'mint' | 'crimson' | 'violet' = 'gold'): void {
    if (this.bannerTimer > 0) return;
    this.medalTitleEl.textContent = title;
    this.medalSubEl.textContent = sub;
    this.medalWrap.dataset.tone = tone;
    this.medalWrap.hidden = false;
    this.medalWrap.classList.remove('pop');
    void this.medalWrap.offsetWidth;
    this.medalWrap.classList.add('pop');
    this.medalTimer = 1.75;
  }

  public flashHitmarker(kind: HitmarkerKind): void {
    this.hitmarkerTimer = kind === 'kill' || kind === 'critKill' ? 0.22 : 0.12;
    this.hitmarker.className = `hud-hitmarker active ${kind}`;
  }

  /** Zero-allocation pooled floating damage / CRIT number projected from a 3D hit. */
  public spawnDamageNumber(xPx: number, yPx: number, amount: number, kind: DamageNumberKind): void {
    const el = this.dmgPool[this.dmgCursor];
    this.dmgCursor = (this.dmgCursor + 1) % this.dmgPool.length;
    const jx = (Math.random() - 0.5) * 26;
    const jy = (Math.random() - 0.5) * 14;
    el.style.left = `${(xPx + jx).toFixed(0)}px`;
    el.style.top = `${(yPx + jy).toFixed(0)}px`;
    el.textContent = formatFloatingDamageText(amount, kind);
    el.className = 'dmg-num';
    void el.offsetWidth;
    el.className = `dmg-num active d-${kind}`;
  }

  /** Floating CoD Zombies yellow +$10 point popup next to Copays. */
  public popCopays(amount: number): void {
    const el = document.createElement('span');
    el.className = 'copay-pop';
    el.textContent = amount > 0 ? `+$${amount}` : `-$${Math.abs(amount)}`;
    if (amount < 0) el.classList.add('spend');
    this.copayPopLayer.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  /** Bottom-left "weapon > germ" rows; quick repeats stack as x2, x3. */
  public pushKill(weapon: string, germ: string, crit: boolean, now: number): void {
    this.kills = pushKill(this.kills, weapon, germ, crit, now);
    this.renderKills();
  }

  public expireKills(now: number): void {
    const live = this.kills.filter((k) => now - k.at < KILL_ROW_SEC);
    if (live.length === this.kills.length) return;
    this.kills = live;
    this.renderKills();
  }

  public clearWave18(): void {
    this.kills = [];
    this.renderKills();
    this.setBossDip(0);
    this.bossPlateEl.hidden = true;
  }

  private renderKills(): void {
    this.killsEl.replaceChildren(
      ...this.kills.map((k) => {
        const row = document.createElement('div');
        row.className = k.crit ? 'kill-row crit' : 'kill-row';
        const weapon = document.createElement('b');
        weapon.textContent = k.weapon;
        const germ = document.createElement('span');
        germ.textContent = k.count > 1 ? `${k.germ} ×${k.count}` : k.germ;
        row.append(weapon, germ);
        return row;
      }),
    );
  }

  public setBossDip(level: number): void {
    this.bossDipEl.style.opacity = level.toFixed(3);
  }

  public showBossPlate(name: string, title: string): void {
    this.bossPlateEl.querySelector('.hud-plate-name')!.textContent = name;
    this.bossPlateEl.querySelector('.hud-plate-title')!.textContent = title;
    this.bossPlateEl.hidden = false;
  }

  public hideBossPlate(): void {
    this.bossPlateEl.hidden = true;
  }

  /** Crisp CoD kill-feed / event toast. */
  public pushFeed(text: string, accent: 'mint' | 'gold' | 'crimson' = 'mint'): void {
    const item = document.createElement('div');
    item.className = `kf-item kf-${accent}`;
    item.textContent = text;
    this.killFeedEl.prepend(item);
    while (this.killFeedEl.children.length > 3) {
      this.killFeedEl.lastElementChild?.remove();
    }
    setTimeout(() => item.classList.add('fade'), 2000);
    setTimeout(() => item.remove(), 2450);
  }

  public showBanner(title: string, subtitle = '', durationSec = 2.6): void {
    const cleanSub = this.lastRoomText && subtitle.trim().toUpperCase() === this.lastRoomText ? '' : subtitle;
    this.bannerEl.textContent = title;
    this.bannerSubEl.textContent = cleanSub;
    this.bannerSubEl.hidden = !cleanSub;
    this.bannerWrap.hidden = false;
    this.bannerWrap.classList.remove('pop');
    void this.bannerWrap.offsetWidth;
    this.bannerWrap.classList.add('pop');
    this.bannerTimer = durationSec;
    this.medalWrap.hidden = true;
    this.medalTimer = 0;
  }

  private renderRoundTally(round: number): void {
    if (round <= 5) {
      this.roundTallyEl.hidden = false;
      this.roundNumEl.hidden = true;
      let html = '';
      for (let i = 1; i <= Math.min(round, 4); i++) {
        html += `<i class="tally-mark m${i}"></i>`;
      }
      if (round === 5) {
        html += `<i class="tally-cross"></i>`;
      }
      this.roundTallyEl.innerHTML = html;
    } else {
      this.roundTallyEl.hidden = true;
      this.roundNumEl.hidden = false;
      this.roundNumEl.textContent = String(round);
    }
  }

  public update(dt: number, snap: HudSnapshot): void {
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) this.hitmarker.className = 'hud-hitmarker';
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerWrap.hidden = true;
    }
    if (this.medalTimer > 0) {
      this.medalTimer -= dt;
      if (this.medalTimer <= 0) this.medalWrap.hidden = true;
    }
    if (this.captionsEnabled && this.activeCaptions.length > 0) {
      const pruned = pruneExpiredCaptions(this.activeCaptions, performance.now());
      if (pruned.length !== this.activeCaptions.length) {
        this.activeCaptions = pruned;
        this.renderCaptions();
      }
    }

    // 1. CoD Zombies Round Tally (only rebuild DOM when round/text changes)
    if (snap.round !== this.lastRoundRendered) {
      this.renderRoundTally(snap.round);
      this.lastRoundRendered = snap.round;
    }
    const roomText = snap.roomName.toUpperCase();
    if (roomText !== this.lastRoomText) {
      this.roomLabel.textContent = roomText;
      this.lastRoomText = roomText;
    }
    const germsText = `${snap.germsLeft} HOSTILES`;
    if (germsText !== this.lastGermsText) {
      this.germsLabel.textContent = germsText;
      this.lastGermsText = germsText;
    }

    // 2. Tactical Compass sliding tape + blips (quantized to 0.5% to avoid 60fps innerHTML thrashing)
    const normYaw = (((-snap.playerYaw) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const pxPerCircle = 16 * 32; // 16 marks * 32px each
    const offset = (normYaw / (Math.PI * 2)) * pxPerCircle;
    this.compassTape.style.transform = `translateX(${(-offset - pxPerCircle + 130).toFixed(1)}px)`;

    let blipHtml = '';
    for (const b of snap.compassBlips) {
      if (Math.abs(b.relAngle) > 1.25) continue;
      const pct = Math.round((50 + (b.relAngle / 1.25) * 48) * 2) / 2;
      blipHtml += `<span class="c-blip b-${b.kind}" style="left:${pct}%"></span>`;
    }
    if (blipHtml !== this.lastBlipsHtml) {
      this.compassBlipsEl.innerHTML = blipHtml;
      this.lastBlipsHtml = blipHtml;
    }

    // 3. Sanitation Streak
    if (snap.streak >= 3) {
      this.streakPill.hidden = false;
      this.streakPill.textContent = `STREAK ${snap.streak}×`;
    } else {
      this.streakPill.hidden = true;
    }

    // 4. Health, Pal, Copays, Purge
    const hpPct = Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100));
    this.hpFill.style.width = `${hpPct}%`;
    this.hpFill.classList.toggle('low', hpPct < 35);
    this.hpText.textContent = String(Math.ceil(snap.hp));
    this.palTagEl.textContent = snap.palName.toUpperCase();
    const epiCount = snap.selfRevives ?? 0;
    this.epiBadgeEl.hidden = epiCount <= 0;
    if (epiCount > 0) this.epiBadgeEl.textContent = `+${epiCount} EPI`;
    this.copaysEl.textContent = `$${snap.copays}`;
    this.scoreEl.textContent = `${snap.score.toLocaleString()} PTS`;

    this.purgeFill.style.width = `${Math.round(snap.purgeCharge * 100)}%`;
    const purgeReady = snap.purgeCharge >= 1;
    this.purgeFill.classList.toggle('ready', purgeReady);
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const isCompactHud = isTouch || window.innerWidth <= 900 || window.innerHeight <= 460;
    const decoyTag = snap.decoyCount > 0
      ? (isCompactHud ? ` • DECOY ×${snap.decoyCount}` : ` • [G] DECOY ×${snap.decoyCount}`)
      : '';
    this.purgeLabel.textContent = purgeReady
      ? (isCompactHud ? `PURGE READY${decoyTag}` : `[F] PURGE READY${decoyTag}`)
      : `PURGE ${Math.round(snap.purgeCharge * 100)}%${decoyTag}`;
    this.touchPurgeBtn.classList.toggle('ready', purgeReady);
    this.touchDecoyBtn.textContent = `DEC ${snap.decoyCount}`;
    this.touchDecoyBtn.classList.toggle('empty', snap.decoyCount <= 0);
    this.touchCrouchBtn.classList.toggle('active', Boolean(snap.isCrouching || snap.isSliding));

    // 5. Weapon & Bottle Meter (custom Pack-a-Punch names on Tier 1/2)
    const active = snap.weapons[snap.activeIndex];
    if (active) {
      const def = getEffectiveEquipment(active.id, active.tier);
      this.weaponNameEl.textContent = getPackAPunchName(active.id, active.tier);
      this.weaponTierEl.textContent = getTierLabel(active.tier);
      this.weaponTierEl.dataset.tier = String(active.tier);
      if (active.ammoMod) {
        const modMeta = AMMO_MODS[active.ammoMod];
        this.weaponModEl.hidden = false;
        this.weaponModEl.textContent = modMeta.shortLabel;
        this.weaponModEl.style.color = modMeta.hex;
        this.weaponModEl.style.borderColor = modMeta.hex;
      } else {
        this.weaponModEl.hidden = true;
      }
      this.ammoMagEl.textContent = String(Math.ceil(active.mag));
      this.ammoReserveEl.textContent = def.rechargePerSecond
        ? '∞ CHARGE'
        : `${Math.ceil(active.reserve)} ${def.unit}`;

      const magPct = Math.max(0, Math.min(100, (active.mag / Math.max(1, active.maxMag)) * 100));
      this.bottleFillEl.style.height = `${magPct}%`;
      this.bottleFillEl.style.background = active.tier >= 2
        ? 'linear-gradient(180deg,#f0abfc,#c026d3)'
        : magPct < 25
          ? 'linear-gradient(180deg,#f87171,#dc2626)'
          : 'linear-gradient(180deg,#7fffd4,#0ea5e9)';

      const ar = snap.activeReload ?? null;
      if (snap.isReloading) {
        this.reloadHintEl.hidden = false;
        if (ar) {
          this.activeReloadWrap.hidden = false;
          this.activeReloadSweetEl.style.left = `${ar.windowStart * 100}%`;
          this.activeReloadSweetEl.style.width = `${(ar.windowEnd - ar.windowStart) * 100}%`;
          this.activeReloadNeedleEl.style.left = `${Math.max(0, Math.min(100, ar.progress * 100))}%`;
          this.activeReloadWrap.classList.toggle('in-window', ar.inWindow);
          this.activeReloadWrap.classList.toggle('spilled', ar.spilled);
          this.activeReloadWrap.classList.toggle('attempted', ar.attempted);
          this.touchReloadBtn?.classList.toggle('sweet', ar.inWindow);
          const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
          if (ar.spilled) {
            this.reloadHintEl.textContent = 'SPILLED! REFILLING...';
          } else if (ar.inWindow) {
            this.reloadHintEl.textContent = isTouch ? 'TAP REFILL — PERFECT POUR!' : 'PRESS [R] — PERFECT POUR!';
          } else {
            this.reloadHintEl.textContent = `REFILLING ${Math.round(snap.reloadProgress * 100)}%`;
          }
        } else {
          this.activeReloadWrap.hidden = true;
          this.touchReloadBtn?.classList.remove('sweet');
          this.reloadHintEl.textContent = `REFILLING ${Math.round(snap.reloadProgress * 100)}%`;
        }
      } else if (!def.rechargePerSecond && active.mag <= active.maxMag * 0.25 && active.reserve > 0) {
        this.activeReloadWrap.hidden = true;
        this.touchReloadBtn?.classList.remove('sweet');
        this.reloadHintEl.hidden = false;
        this.reloadHintEl.textContent = '[R] REFILL BOTTLE';
      } else {
        this.activeReloadWrap.hidden = true;
        this.touchReloadBtn?.classList.remove('sweet');
        this.reloadHintEl.hidden = true;
      }

      const slotsHtml = snap.weapons
        .map((w, idx) => {
          const wDef = getEffectiveEquipment(w.id, w.tier);
          const short = wDef.name.split(' ')[0].toUpperCase();
          return `<button class="slot-chip ${idx === snap.activeIndex ? 'active' : ''}" data-slot="${idx}"><b>${idx + 1}</b> ${short}</button>`;
        })
        .join('');
      if (slotsHtml !== this.lastSlotsHtml) {
        this.weaponSlotsEl.innerHTML = slotsHtml;
        this.lastSlotsHtml = slotsHtml;
      }
    }

    // 6. Diegetic Interact Prompt + Contextual Touch USE + Last Stand Revive + Exfil Pill
    if (snap.lastStand) {
      this.lastStandWrap.hidden = false;
      const pctBleed = Math.max(0, Math.min(100, (snap.lastStand.bleedoutLeft / Math.max(1, snap.lastStand.bleedoutMax)) * 100));
      const pctRevive = Math.max(0, Math.min(100, snap.lastStand.reviveProgress * 100));
      this.bleedFillEl.style.width = `${pctBleed}%`;
      this.reviveFillEl.style.width = `${pctRevive}%`;
      this.lastStandTextEl.textContent = pctRevive > 2
        ? `INJECTING EPI-REVIVE ${Math.round(pctRevive)}%`
        : isTouch
          ? `LAST STAND (${snap.lastStand.bleedoutLeft.toFixed(1)}s) — HOLD REVIVE`
          : `LAST STAND (${snap.lastStand.bleedoutLeft.toFixed(1)}s) — HOLD [E]`;
      this.interactEl.hidden = true;
      this.touchUseBtn.hidden = false;
      this.touchUseBtn.classList.add('revive');
      this.touchUseBtn.textContent = 'REVIVE';
    } else {
      this.lastStandWrap.hidden = true;
      this.touchUseBtn.classList.remove('revive');
      if (snap.interactPrompt) {
        this.interactEl.hidden = false;
        this.interactEl.className = `hud-interact ${snap.interactPrompt.canAfford ? 'ok' : 'no'}`;
        const costHtml = snap.interactPrompt.cost > 0 ? ` <strong>$${snap.interactPrompt.cost}</strong>` : '';
        this.interactEl.innerHTML = `<span class="ik-key">E</span> ${snap.interactPrompt.label}${costHtml}`;
        this.touchUseBtn.hidden = false;
        this.touchUseBtn.textContent = snap.interactPrompt.cost > 0 ? `$${snap.interactPrompt.cost}` : 'USE';
      } else {
        this.interactEl.hidden = true;
        this.touchUseBtn.hidden = true;
      }
    }

    if (snap.exfil) {
      this.exfilPillEl.hidden = false;
      const secs = Math.ceil(snap.exfil.timeLeft);
      const mins = Math.floor(secs / 60);
      const rem = String(secs % 60).padStart(2, '0');
      this.exfilPillEl.textContent = snap.exfil.germsLeft === 0
        ? (snap.exfil.inZone ? 'BOARDING AMBULANCE...' : `EXFIL CLEAR (${mins}:${rem}) — REACH AMBULANCE BAY!`)
        : `EXFIL ${mins}:${rem} • ${snap.exfil.germsLeft} HOSTILES`;
      this.exfilPillEl.classList.toggle('ready', snap.exfil.germsLeft === 0);
    } else {
      this.exfilPillEl.hidden = true;
    }

    // 6b. 3D Projected Objective Waypoints (zero-allocation pool)
    const wps = snap.waypoints ?? [];
    for (let i = 0; i < this.wpPool.length; i++) {
      const slot = this.wpPool[i];
      const wp = wps[i];
      if (!wp) {
        slot.root.hidden = true;
        continue;
      }
      slot.root.hidden = false;
      slot.root.className = `hud-wp wp-${wp.kind}${wp.clamped ? ' clamped' : ''}`;
      slot.root.style.transform = `translate3d(${wp.xPx.toFixed(1)}px, ${wp.yPx.toFixed(1)}px, 0) translate(-50%, -50%)`;
      slot.label.textContent = wp.label;
      slot.dist.textContent = `${wp.distanceM}m`;
    }

    // 7. Boss Bar
    if (snap.boss) {
      this.bossBarWrap.hidden = false;
      this.bossNameEl.textContent = snap.boss.name.toUpperCase();
      this.bossFillEl.style.width = `${Math.max(0, (snap.boss.hp / snap.boss.maxHp) * 100)}%`;
    } else {
      this.bossBarWrap.hidden = true;
    }

    // 8. Vignettes, Directional Damage Arc & Crosshair
    const dmgOpacity = scaleFlashOpacity(snap.damageFlash, this.reducedMotion);
    const mucusOpacity = scaleFlashOpacity(snap.mucusFlash, this.reducedMotion);
    this.damageVignette.style.opacity = String(dmgOpacity.toFixed(3));
    this.mucusVignette.style.opacity = String(mucusOpacity.toFixed(3));
    if (snap.damageFlash > 0.08 && snap.damageAngleRad !== null) {
      this.damageArc.style.opacity = String(scaleFlashOpacity(Math.min(1, snap.damageFlash * 1.4), this.reducedMotion).toFixed(3));
      const deg = (snap.damageAngleRad * 180) / Math.PI;
      this.damageArc.style.transform = `translate(-50%,-50%) rotate(${deg.toFixed(1)}deg)`;
    } else {
      this.damageArc.style.opacity = '0';
    }

    this.crosshair.classList.toggle('ads', snap.isAds);
    this.crosshair.classList.toggle('sprint', snap.isSprinting);
    this.crosshair.classList.toggle('locked', snap.targetLocked);
    this.crosshair.style.setProperty('--spread', `${snap.crosshairSpread.toFixed(1)}px`);

    // 9. Perk-a-Cola Badges & Active Power-Up Countdown Pills
    const perksHtml = snap.activePerks
      .map((p) => `<span class="perk-badge" style="--pcol:${p.color}">${p.code}</span>`)
      .join('');
    if (perksHtml !== this.lastPerksHtml) {
      this.perksRowEl.innerHTML = perksHtml;
      this.lastPerksHtml = perksHtml;
    }
    const powerupsHtml = snap.activePowerups
      .map(
        (pw) =>
          `<div class="pw-pill" style="--pwcol:${pw.color}"><span>${pw.label}</span><b>${Math.ceil(pw.remainingSec)}s</b></div>`,
      )
      .join('');
    if (powerupsHtml !== this.lastPowerupsHtml) {
      this.powerupsRowEl.innerHTML = powerupsHtml;
      this.lastPowerupsHtml = powerupsHtml;
    }

    // 10. Toggleable Clinic Floorplan Minimap
    if (this.minimapVisible && snap.minimap) {
      this.renderMinimap(snap.minimap);
    }
  }

  public toggleMinimap(): void {
    this.minimapVisible = !this.minimapVisible;
    this.minimapCanvas.hidden = !this.minimapVisible;
    this.mapBtn.classList.toggle('active', this.minimapVisible);
  }

  public cycleColorblindMode(): void {
    this.colorblindMode = nextColorblindMode(this.colorblindMode);
    saveColorblindMode(this.colorblindMode, window.localStorage);
    this.applyColorblindMode(this.colorblindMode);
  }

  private applyColorblindMode(mode: ColorblindMode): void {
    const p = applyPaletteCssVars(this.root, mode);
    this.cbBtn.textContent = `COLORS: ${mode === 'default' ? 'DEFAULT' : p.label.toUpperCase()}`;
    this.cbBtn.title = `Palette: ${p.label}`;
    this.cbBtn.classList.toggle('active', mode !== 'default');
  }

  public toggleAudioCaptions(): void {
    this.captionsEnabled = !this.captionsEnabled;
    saveAudioCaptionsEnabled(this.captionsEnabled, window.localStorage);
    if (!this.captionsEnabled) {
      this.activeCaptions = [];
    }
    this.syncAudioCaptionsUi();
  }

  public pushAudioCue(kind: AudioCueKind, customText?: string): void {
    if (!this.captionsEnabled) return;
    this.activeCaptions = pushAudioCaption(
      this.activeCaptions,
      kind,
      performance.now(),
      this.captionSeq++,
      customText,
    );
    this.renderCaptions();
  }

  private syncAudioCaptionsUi(): void {
    this.ccBtn.textContent = this.captionsEnabled ? 'CAPTIONS: ON' : 'CAPTIONS: OFF';
    this.ccBtn.title = this.captionsEnabled ? 'Audio Captions: ON' : 'Audio Captions: OFF';
    this.ccBtn.classList.toggle('active', this.captionsEnabled);
    this.ccBtn.setAttribute('aria-pressed', String(this.captionsEnabled));
    this.renderCaptions();
  }

  public isReducedMotion(): boolean {
    return this.reducedMotion;
  }

  public toggleReducedMotion(): void {
    this.reducedMotion = !this.reducedMotion;
    saveReducedMotionEnabled(this.reducedMotion, window.localStorage);
    this.syncReducedMotionUi();
  }

  private syncReducedMotionUi(): void {
    this.rmBtn.textContent = this.reducedMotion ? 'LESS MOTION: ON' : 'LESS MOTION: OFF';
    this.rmBtn.title = this.reducedMotion ? 'Reduced Motion: ON' : 'Reduced Motion: OFF';
    this.rmBtn.classList.toggle('active', this.reducedMotion);
    this.rmBtn.setAttribute('aria-pressed', String(this.reducedMotion));
    this.root.classList.toggle('reduced-motion', this.reducedMotion);
  }

  public getHudTextScale(): HudTextScale {
    return this.hudTextScale;
  }

  public cycleHudTextScale(): void {
    this.hudTextScale = nextHudTextScale(this.hudTextScale);
    saveHudTextScale(this.hudTextScale, window.localStorage);
    this.syncHudTextScaleUi();
  }

  private syncHudTextScaleUi(): void {
    const factor = getHudTextScaleFactor(this.hudTextScale);
    this.scaleBtn.textContent = `TEXT SIZE: ${Math.round(factor * 100)}%`;
    this.scaleBtn.title = `HUD Text Scale: ${Math.round(factor * 100)}%`;
    this.scaleBtn.classList.toggle('active', this.hudTextScale !== 'normal');
    this.scaleBtn.setAttribute('aria-pressed', String(this.hudTextScale !== 'normal'));
    this.root.style.setProperty('--hud-scale', String(factor));
    this.root.dataset.hudScale = this.hudTextScale;
  }

  public isHighContrastReticle(): boolean {
    return this.highContrastReticle;
  }

  public toggleHighContrastReticle(): void {
    this.highContrastReticle = !this.highContrastReticle;
    saveHighContrastReticle(this.highContrastReticle, window.localStorage);
    this.syncHighContrastReticleUi();
  }

  private syncHighContrastReticleUi(): void {
    this.hcBtn.textContent = this.highContrastReticle ? 'BOLD AIM DOT: ON' : 'BOLD AIM DOT: OFF';
    this.hcBtn.title = this.highContrastReticle ? 'High-Contrast Reticle: ON' : 'High-Contrast Reticle: OFF';
    this.hcBtn.classList.toggle('active', this.highContrastReticle);
    this.hcBtn.setAttribute('aria-pressed', String(this.highContrastReticle));
    this.root.classList.toggle('high-contrast-reticle', this.highContrastReticle);
    this.crosshair.classList.toggle('high-contrast', this.highContrastReticle);
  }

  public getReticleColor(): ReticleColorPreset {
    return this.reticleColor;
  }

  public cycleReticleColor(): void {
    this.reticleColor = nextReticleColorPreset(this.reticleColor);
    saveReticleColorPreset(this.reticleColor, window.localStorage);
    this.syncReticleColorUi();
  }

  private syncReticleColorUi(): void {
    const hex = getReticleColorHex(this.reticleColor);
    this.retBtn.textContent = `AIM COLOR: ${this.reticleColor.toUpperCase()}`;
    this.retBtn.title = `Reticle Color: ${this.reticleColor}`;
    this.retBtn.classList.toggle('active', this.reticleColor !== 'mint');
    this.retBtn.setAttribute('aria-pressed', String(this.reticleColor !== 'mint'));
    this.crosshair.style.setProperty('--cb-reticle', hex);
  }

  public resetAccessibilityPreferences(): void {
    const defs = resetAllAccessibilityPreferences(window.localStorage);
    this.colorblindMode = defs.colorblindMode;
    this.applyColorblindMode(this.colorblindMode);
    this.captionsEnabled = defs.audioCaptions;
    this.syncAudioCaptionsUi();
    this.reducedMotion = defs.reducedMotion;
    this.syncReducedMotionUi();
    this.hudTextScale = defs.hudTextScale;
    this.syncHudTextScaleUi();
    this.highContrastReticle = defs.highContrastReticle;
    this.syncHighContrastReticleUi();
    this.reticleColor = defs.reticleColor;
    this.syncReticleColorUi();
    this.syncAccessibilitySummaryUi();
  }

  public getAccessibilitySummary(): string {
    return formatAccessibilitySummary({
      colorblindMode: this.colorblindMode,
      audioCaptions: this.captionsEnabled,
      reducedMotion: this.reducedMotion,
      hudTextScale: this.hudTextScale,
      highContrastReticle: this.highContrastReticle,
      reticleColor: this.reticleColor,
    });
  }

  private syncAccessibilitySummaryUi(): void {
    if (!this.a11ySummaryEl) return;
    this.a11ySummaryEl.textContent = this.getAccessibilitySummary();
    const activePreset = detectActiveAccessibilityPreset({
      colorblindMode: this.colorblindMode,
      audioCaptions: this.captionsEnabled,
      reducedMotion: this.reducedMotion,
      hudTextScale: this.hudTextScale,
      highContrastReticle: this.highContrastReticle,
      reticleColor: this.reticleColor,
    });
    this.root.querySelector('#set-preset-lowvision')?.classList.toggle('active', activePreset === 'lowVision');
    this.root.querySelector('#set-preset-motionsafe')?.classList.toggle('active', activePreset === 'motionSafe');
    this.root.querySelector('#set-preset-captions')?.classList.toggle('active', activePreset === 'silentCaptioned');
  }

  public exportAccessibilityProfileJson(): string {
    return exportAccessibilityProfile({
      colorblindMode: this.colorblindMode,
      audioCaptions: this.captionsEnabled,
      reducedMotion: this.reducedMotion,
      hudTextScale: this.hudTextScale,
      highContrastReticle: this.highContrastReticle,
      reticleColor: this.reticleColor,
    });
  }

  public importAccessibilityProfileJson(rawJson: string): boolean {
    const res = importAccessibilityProfile(rawJson, window.localStorage);
    if (!res.ok || !res.profile) return false;
    this.colorblindMode = res.profile.colorblindMode;
    this.applyColorblindMode(this.colorblindMode);
    this.captionsEnabled = res.profile.audioCaptions;
    this.syncAudioCaptionsUi();
    this.reducedMotion = res.profile.reducedMotion;
    this.syncReducedMotionUi();
    this.hudTextScale = res.profile.hudTextScale;
    this.syncHudTextScaleUi();
    this.highContrastReticle = res.profile.highContrastReticle;
    this.syncHighContrastReticleUi();
    this.reticleColor = res.profile.reticleColor;
    this.syncReticleColorUi();
    this.syncAccessibilitySummaryUi();
    return true;
  }

  public applyPreset(presetId: AccessibilityPresetId): void {
    const settings = applyAccessibilityPreset(presetId, window.localStorage);
    this.colorblindMode = settings.colorblindMode;
    this.applyColorblindMode(this.colorblindMode);
    this.captionsEnabled = settings.audioCaptions;
    this.syncAudioCaptionsUi();
    this.reducedMotion = settings.reducedMotion;
    this.syncReducedMotionUi();
    this.hudTextScale = settings.hudTextScale;
    this.syncHudTextScaleUi();
    this.highContrastReticle = settings.highContrastReticle;
    this.syncHighContrastReticleUi();
    this.reticleColor = settings.reticleColor;
    this.syncReticleColorUi();
    this.syncAccessibilitySummaryUi();
  }

  private renderCaptions(): void {
    if (!this.captionsEnabled || this.activeCaptions.length === 0) {
      this.captionsEl.hidden = true;
      this.captionsEl.replaceChildren();
      return;
    }
    this.captionsEl.hidden = false;
    const nodes = this.activeCaptions.map((c) => {
      const row = document.createElement('div');
      row.className = `hud-caption prio-${c.priority}`;
      row.textContent = c.text;
      return row;
    });
    this.captionsEl.replaceChildren(...nodes);
  }

  private renderMinimap(mm: NonNullable<HudSnapshot['minimap']>): void {
    const ctx = this.minimapCtx;
    const cw = this.minimapCanvas.width;
    const ch = this.minimapCanvas.height;
    const pad = 5;
    const minWorldX = -13.0;
    const spanWorldX = 47.5;
    const mapX = (wx: number) => pad + ((wx - minWorldX) / spanWorldX) * (cw - pad * 2);
    const sx = (cw - pad * 2) / spanWorldX;
    const sz = (ch - pad * 2) / 36.0;

    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = 'rgba(7, 19, 25, 0.86)';
    ctx.fillRect(0, 0, cw, ch);

    for (const r of mm.rooms) {
      const rx = mapX(r.x);
      const rz = pad + r.z * sz;
      const rw = r.w * sx;
      const rh = r.h * sz;
      ctx.fillStyle = r.unlocked ? 'rgba(45, 212, 191, 0.2)' : 'rgba(51, 65, 85, 0.32)';
      ctx.fillRect(rx, rz, rw, rh);
      ctx.strokeStyle = r.unlocked ? 'rgba(127, 255, 212, 0.55)' : 'rgba(100, 116, 139, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(rx + 0.5, rz + 0.5, rw - 1, rh - 1);
    }

    // Stairwell connector
    const upstairsOpen = mm.rooms.some((r) => r.id === 'upstairs' && r.unlocked);
    ctx.fillStyle = upstairsOpen ? 'rgba(250, 204, 21, 0.28)' : 'rgba(100, 116, 139, 0.25)';
    ctx.fillRect(mapX(-6.4), pad + 21.4 * sz, 6.4 * sx, 2.8 * sz);

    for (const p of mm.pois) {
      const px = mapX(p.x);
      const pz = pad + p.z * sz;
      ctx.fillStyle = p.kind === 'powerup' ? '#22d3ee' : p.kind === 'compounder' ? '#e879f9' : '#facc15';
      ctx.beginPath();
      ctx.arc(px, pz, p.kind === 'powerup' ? 2.6 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const g of mm.germs) {
      const gx = mapX(g.x);
      const gz = pad + g.z * sz;
      ctx.fillStyle = g.boss ? '#ff0055' : '#ef4444';
      ctx.beginPath();
      ctx.arc(gx, gz, g.boss ? 3.4 : 2.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player directional triangle
    const ux = mapX(mm.playerX);
    const uz = pad + mm.playerZ * sz;
    ctx.save();
    ctx.translate(ux, uz);
    ctx.rotate(-mm.playerYaw);
    ctx.fillStyle = '#7fffd4';
    ctx.beginPath();
    ctx.moveTo(0, -4.5);
    ctx.lineTo(3.4, 3.6);
    ctx.lineTo(0, 1.8);
    ctx.lineTo(-3.4, 3.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  public dispose(): void {
    this.root.remove();
    this.styleEl.remove();
  }
}

const HUD_CSS = `
#fps-ui {
  position: fixed; inset: 0; pointer-events: none; z-index: 20;
  touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
  color: #f0fdfa;
  --safe-t: max(12px, env(safe-area-inset-top));
  --safe-r: max(14px, env(safe-area-inset-right));
  --safe-b: max(12px, env(safe-area-inset-bottom));
  --safe-l: max(14px, env(safe-area-inset-left));
}

/* Screen FX */
.fx-dmg, .fx-mucus { position: fixed; inset: 0; pointer-events: none; opacity: 0; }
.fx-dmg { background: radial-gradient(circle at center, transparent 46%, rgba(220, 38, 38, 0.78) 100%); }
.fx-mucus { background: radial-gradient(circle at center, transparent 50%, rgba(132, 204, 22, 0.52) 100%); }
.fx-dmg-arc {
  position: fixed; top: var(--aim-y, 50%); left: 50%; width: 150px; height: 150px;
  border-radius: 50%; pointer-events: none; opacity: 0;
  border-top: 6px solid rgba(239, 68, 68, 0.95);
  border-right: 6px solid transparent; border-bottom: 6px solid transparent; border-left: 6px solid transparent;
  filter: drop-shadow(0 0 10px rgba(239, 68, 68, 0.9));
}

/* CoD Zombies Blood-Chalk Round Tally (Top-Left) */
.hud-round-wrap {
  position: fixed; top: var(--safe-t); left: var(--safe-l);
  display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
  padding: 5px 10px 6px; border-radius: 10px;
  background: rgba(7, 19, 24, 0.72); border: 1px solid rgba(239, 68, 68, 0.35);
  backdrop-filter: blur(6px);
}
.hud-round-label {
  font-size: 9px; font-weight: 900; letter-spacing: 1.6px; color: #fca5a5; line-height: 1;
  text-shadow: 0 1px 4px #000;
}
.hud-round-tally { position: relative; width: 64px; height: 32px; }
.tally-mark {
  position: absolute; top: 2px; width: 5px; height: 28px; border-radius: 3px;
  background: linear-gradient(180deg, #fca5a5, #dc2626 55%, #7f1d1d);
  box-shadow: 0 0 10px rgba(220, 38, 38, 0.8), 0 2px 4px rgba(0,0,0,0.8);
  transform: rotate(-7deg);
}
.tally-mark.m1 { left: 6px; }
.tally-mark.m2 { left: 19px; transform: rotate(-4deg); }
.tally-mark.m3 { left: 32px; transform: rotate(-8deg); }
.tally-mark.m4 { left: 45px; transform: rotate(-5deg); }
.tally-cross {
  position: absolute; top: 14px; left: 0; width: 58px; height: 6px; border-radius: 3px;
  background: linear-gradient(90deg, #ef4444, #fecaca, #b91c1c);
  transform: rotate(-28deg);
  box-shadow: 0 0 12px rgba(239, 68, 68, 0.9);
}
.hud-round-num {
  font-size: 30px; font-weight: 950; line-height: 1; color: #ef4444;
  text-shadow: 0 0 14px rgba(220, 38, 38, 0.9), 0 2px 6px #000;
}

/* Top-Center Tactical Compass + Room + Boss */
.hud-top-center {
  position: fixed; top: var(--safe-t); left: 50%; transform: translateX(-50%);
  display: flex; flex-direction: column; align-items: center; gap: 4px;
}
.hud-compass {
  position: relative; width: 260px; height: 30px; overflow: hidden;
  border-radius: 6px;
  background: linear-gradient(90deg, transparent, rgba(7, 19, 24, 0.82) 16%, rgba(7, 19, 24, 0.82) 84%, transparent);
  mask-image: linear-gradient(90deg, transparent, black 12%, black 88%, transparent);
  -webkit-mask-image: linear-gradient(90deg, transparent, black 12%, black 88%, transparent);
}
.compass-tape {
  position: absolute; top: 2px; left: 0; display: flex; white-space: nowrap;
  font-size: 10px; font-weight: 900; color: rgba(241, 245, 249, 0.92);
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95);
}
.compass-tape span { width: 32px; text-align: center; }
.compass-tape span.c-major { color: #7fffd4; font-size: 11px; }
.compass-blips { position: absolute; left: 0; right: 0; bottom: 0; height: 11px; }
.c-blip {
  position: absolute; bottom: 3px; width: 6px; height: 6px; border-radius: 50%;
  transform: translateX(-50%);
}
.c-blip.b-germ { background: #ef4444; box-shadow: 0 0 6px #ef4444; }
.c-blip.b-boss { width: 9px; height: 9px; background: #ff0055; box-shadow: 0 0 10px #ff0055; }
.c-blip.b-crate { background: #22d3ee; box-shadow: 0 0 6px #22d3ee; }
.c-blip.b-door { background: #fde047; }
.c-blip.b-compounder { background: #e879f9; }
.c-blip.b-perk { background: #10b981; box-shadow: 0 0 6px #10b981; }
.c-blip.b-powerup { width: 8px; height: 8px; background: #fde047; box-shadow: 0 0 8px #facc15; }
.compass-caret {
  position: absolute; top: 0; left: 50%; transform: translateX(-50%);
  width: 2px; height: 6px; background: #7fffd4;
}
.hud-room-strip {
  display: flex; align-items: center; gap: 8px;
  padding: 2px 10px; border-radius: 99px;
  background: rgba(7, 19, 24, 0.72); border: 1px solid rgba(127, 255, 212, 0.22);
  font-size: 11px; font-weight: 800; letter-spacing: 1.4px;
  text-shadow: 0 1px 4px rgba(0,0,0,0.95);
}
.hud-room-name { color: #7fffd4; }
.hud-dot { color: #64748b; }
.hud-germs-left { color: #e2e8f0; }

.hud-boss { width: min(360px, 60vw); margin-top: 2px; text-align: center; }
.hud-boss-name { font-size: 11px; font-weight: 900; letter-spacing: 1.8px; color: #fda4af; text-shadow: 0 2px 6px #000; }
.hud-boss-track { height: 8px; margin-top: 3px; background: rgba(15,23,42,0.85); border: 1px solid #f43f5e; border-radius: 99px; overflow: hidden; }
.hud-boss-fill { height: 100%; background: linear-gradient(90deg,#be123c,#fb7185); transition: width 80ms linear; }

/* Top-Right Streak + Map + Pause */
.hud-top-right {
  position: fixed; top: var(--safe-t); right: var(--safe-r);
  display: flex; align-items: center; gap: 8px;
}
.hud-streak {
  padding: 5px 11px; border-radius: 99px;
  background: rgba(250, 204, 21, 0.18); border: 1px solid rgba(250, 204, 21, 0.7);
  font-size: 11px; font-weight: 900; letter-spacing: 1px; color: #fde047;
  text-shadow: 0 1px 4px #000;
}
.hud-map-btn {
  pointer-events: auto; cursor: pointer;
  height: 36px; padding: 0 11px; border-radius: 99px;
  background: rgba(11, 31, 36, 0.72); border: 1.5px solid rgba(127, 255, 212, 0.35);
  color: #cbd5e1; font-size: 10px; font-weight: 900; letter-spacing: 1.1px;
  backdrop-filter: blur(6px);
}
.hud-map-btn.active { border-color: #7fffd4; color: #7fffd4; background: rgba(20, 184, 166, 0.22); }
.hud-map-btn:focus-visible { outline: 2px solid #7fffd4; outline-offset: 2px; }
.hud-minimap {
  position: fixed; top: calc(var(--safe-t) + 46px); right: var(--safe-r);
  border-radius: 10px; border: 1.5px solid rgba(127, 255, 212, 0.42);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.55); pointer-events: none;
}
.hud-minimap[hidden] { display: none; }
.hud-pause-btn {
  pointer-events: auto; cursor: pointer;
  width: 40px; height: 40px; border-radius: 50%;
  background: rgba(11, 31, 36, 0.72); border: 1.5px solid rgba(127, 255, 212, 0.45);
  display: flex; justify-content: center; align-items: center; gap: 5px;
  backdrop-filter: blur(6px);
}
.hud-pause-btn span { width: 3.5px; height: 14px; border-radius: 2px; background: #e2e8f0; }

/* Dramatic Center Round Banner (clears Main Hallways & EXIT door signage) */
.hud-banner-wrap {
  position: fixed; top: calc(var(--safe-t) + 60px); left: 50%; transform: translateX(-50%);
  padding: 5px 18px 6px; border-radius: 12px;
  background: rgba(6, 17, 22, 0.66); border: 1px solid rgba(250, 204, 21, 0.35);
  backdrop-filter: blur(5px);
  text-align: center; pointer-events: none; white-space: nowrap;
}
.hud-banner-wrap.pop { animation: bannerPop 0.4s cubic-bezier(.2,.85,.3,1); }
@keyframes bannerPop { from { opacity: 0; transform: translateX(-50%) scale(1.16); } to { opacity: 1; transform: translateX(-50%) scale(1); } }
.hud-banner-title {
  font-size: clamp(20px, 3vw, 32px); font-weight: 950; letter-spacing: 3.5px; line-height: 1.05;
  color: #fef08a; text-shadow: 0 3px 16px rgba(0,0,0,0.95), 0 0 14px rgba(250, 204, 21, 0.45);
}
.hud-banner-sub {
  margin-top: 1px; font-size: 11px; font-weight: 800; letter-spacing: 2.5px; color: #7fffd4;
  text-shadow: 0 2px 8px #000;
}

/* Kill Feed */
.hud-killfeed {
  position: fixed; left: var(--safe-l); top: 82px;
  display: flex; flex-direction: column; gap: 4px;
}
.kf-item {
  font-size: 11px; font-weight: 800; letter-spacing: 0.7px;
  text-shadow: 0 1px 6px #000; transition: opacity 0.4s ease;
}
.kf-item.fade { opacity: 0; }
.kf-mint { color: #7fffd4; }
.kf-gold { color: #fde047; }
.kf-crimson { color: #fda4af; }

/* Crosshair & CoD Hitmarker */
.hud-crosshair {
  --spread: 8px;
  position: fixed; top: var(--aim-y, 50%); left: 50%; transform: translate(-50%, -50%);
  width: 4px; height: 4px; transition: opacity 120ms ease;
}
.hud-crosshair.ads { opacity: 0.55; }
.hud-crosshair.sprint { opacity: 0.35; }
.hud-crosshair span { position: absolute; background: rgba(255,255,255,0.92); box-shadow: 0 0 3px #000; }
.hud-crosshair .ch-dot { width: 3px; height: 3px; border-radius: 50%; top: 0.5px; left: 0.5px; background: var(--cb-reticle, #7fffd4); }
.hud-crosshair.locked span { background: #fb7185; box-shadow: 0 0 6px rgba(244, 63, 94, 0.9); }
.hud-crosshair.locked .ch-dot { background: #fde047; }
.hud-crosshair .ch-t { width: 2px; height: 8px; left: 1px; bottom: calc(4px + var(--spread)); }
.hud-crosshair .ch-b { width: 2px; height: 8px; left: 1px; top: calc(4px + var(--spread)); }
.hud-crosshair .ch-l { height: 2px; width: 8px; top: 1px; right: calc(4px + var(--spread)); }
.hud-crosshair .ch-r { height: 2px; width: 8px; top: 1px; left: calc(4px + var(--spread)); }
.hud-crosshair.high-contrast span { background: #facc15; box-shadow: 0 0 0 2px #000, 0 0 6px #000; }
.hud-crosshair.high-contrast .ch-dot { width: 5px; height: 5px; top: -0.5px; left: -0.5px; background: #22d3ee; box-shadow: 0 0 0 2px #000; }
.hud-crosshair.high-contrast .ch-t, .hud-crosshair.high-contrast .ch-b { width: 3px; height: 11px; left: 0.5px; }
.hud-crosshair.high-contrast .ch-l, .hud-crosshair.high-contrast .ch-r { height: 3px; width: 11px; top: 0.5px; }
.fps-hud[data-hud-scale='large'] .hud-play { font-size: 115%; }
.fps-hud[data-hud-scale='xlarge'] .hud-play { font-size: 130%; }

.hud-hitmarker {
  position: fixed; top: var(--aim-y, 50%); left: 50%; width: 22px; height: 22px;
  transform: translate(-50%, -50%) scale(0.72); opacity: 0;
  transition: opacity 55ms ease, transform 55ms ease;
}
.hud-hitmarker::before, .hud-hitmarker::after {
  content: ''; position: absolute; inset: 0; margin: auto; width: 22px; height: 2px; background: #fff;
}
.hud-hitmarker::before { transform: rotate(45deg); }
.hud-hitmarker::after { transform: rotate(-45deg); }
.hud-hitmarker.active { opacity: 1; transform: translate(-50%, -50%) scale(1.1); }
.hud-hitmarker.crit::before, .hud-hitmarker.crit::after { background: #fde047; }
.hud-hitmarker.kill::before, .hud-hitmarker.kill::after { background: #ef4444; height: 3px; width: 26px; }
.hud-hitmarker.critKill::before, .hud-hitmarker.critKill::after { background: #fb923c; height: 3px; width: 28px; }
/* Double chevron flash on critical hits */
.hud-hitmarker.crit, .hud-hitmarker.critKill { filter: drop-shadow(0 0 4px #fde047); }
.dmg-num.d-critKill { font-size: 19px; color: #fb923c; text-shadow: 0 2px 8px rgba(0,0,0,0.95), 0 0 9px rgba(251,146,60,0.7); }

.hud-hitmarker.crit i, .hud-hitmarker.critKill i { display: block; }
.hud-hitmarker i {
  display: none; position: absolute; left: 50%; width: 9px; height: 9px; margin-left: -4.5px;
  border-left: 2px solid #fde047; border-top: 2px solid #fde047; transform: rotate(45deg);
}
.hud-hitmarker i:first-child { top: -13px; }
.hud-hitmarker i:last-child { top: -7px; }

/* Pooled Floating Damage & CRIT Numbers */
.hud-dmg-nums { position: fixed; inset: 0; pointer-events: none; overflow: hidden; }
.dmg-num {
  position: fixed; transform: translate(-50%, -50%); opacity: 0; pointer-events: none;
  font-size: 13px; font-weight: 900; letter-spacing: 0.4px; color: #f8fafc;
  text-shadow: 0 2px 6px rgba(0,0,0,0.92), 0 0 4px rgba(0,0,0,0.85);
  will-change: transform, opacity;
}
.dmg-num.active { animation: dmgFloat 0.62s cubic-bezier(.16,.84,.36,1) forwards; }
.dmg-num.d-crit { font-size: 15px; color: #fde047; text-shadow: 0 2px 8px rgba(0,0,0,0.95), 0 0 8px rgba(250,204,21,0.55); }
.dmg-num.d-kill { font-size: 16px; color: #fb7185; text-shadow: 0 2px 8px rgba(0,0,0,0.95), 0 0 8px rgba(244,63,94,0.65); }
.dmg-num.d-blocked { font-size: 11px; color: #94a3b8; letter-spacing: 1px; }
@keyframes dmgFloat {
  0% { opacity: 0; transform: translate(-50%, -40%) scale(0.78); }
  18% { opacity: 1; transform: translate(-50%, -70%) scale(1.08); }
  100% { opacity: 0; transform: translate(-50%, -175%) scale(0.92); }
}

/* World Interact Prompt */
.hud-interact {
  position: fixed; bottom: 26%; left: 50%; transform: translateX(-50%);
  padding: 7px 16px; border-radius: 99px;
  background: rgba(9, 22, 28, 0.85); border: 1.5px solid #2dd4bf;
  font-size: 13px; font-weight: 800; letter-spacing: 0.6px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.55); white-space: nowrap;
}
.hud-interact.no { border-color: #ef4444; color: #fecaca; }
.hud-interact strong { color: #fde047; margin-left: 4px; }
.ik-key {
  display: inline-block; padding: 1px 7px; margin-right: 6px; border-radius: 5px;
  background: #f8fafc; color: #0f172a; font-weight: 900;
}

/* Perk-a-Cola Badges & Active Power-Up Countdown Pills */
.hud-perks-row { display: flex; gap: 5px; min-height: 22px; margin-bottom: 2px; }
.perk-badge {
  display: inline-grid; place-items: center;
  padding: 2px 7px; border-radius: 5px;
  background: rgba(10, 22, 28, 0.85);
  border: 1.5px solid var(--pcol, #7fffd4);
  color: var(--pcol, #7fffd4);
  font-size: 9px; font-weight: 950; letter-spacing: 0.9px;
  box-shadow: 0 0 10px color-mix(in srgb, var(--pcol, #7fffd4) 50%, transparent);
}
.hud-captions {
  position: fixed; bottom: calc(var(--safe-b) + 54px); left: 50%; transform: translateX(-50%);
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  max-width: min(420px, 84vw); pointer-events: none; z-index: 21;
}
.hud-captions[hidden] { display: none; }
.hud-caption {
  padding: 4px 12px; border-radius: 7px;
  background: rgba(6, 16, 22, 0.88); border: 1px solid rgba(148, 163, 184, 0.45);
  color: #f8fafc; font-size: 11px; font-weight: 800; letter-spacing: 0.6px;
  text-shadow: 0 1px 4px #000; text-align: center;
}
.hud-caption.prio-high { border-color: #facc15; color: #fef08a; }
.hud-caption.prio-critical { border-color: #f43f5e; color: #fecdd3; background: rgba(45, 10, 18, 0.92); }
.hud-powerups-row {
  position: fixed; bottom: calc(var(--safe-b) + 12px); left: 50%; transform: translateX(-50%);
  display: flex; gap: 8px; pointer-events: none;
}
.pw-pill {
  display: flex; align-items: center; gap: 6px;
  padding: 4px 10px; border-radius: 99px;
  background: rgba(8, 18, 24, 0.84);
  border: 1.5px solid var(--pwcol, #facc15);
  color: #fff; font-size: 10px; font-weight: 900; letter-spacing: 0.9px;
  box-shadow: 0 0 14px color-mix(in srgb, var(--pwcol, #facc15) 55%, transparent);
}
.pw-pill b { color: var(--pwcol, #facc15); font-size: 11px; }

/* Boss entrance */
.hud-boss-dip {
  position: fixed; inset: 0; opacity: 0; pointer-events: none;
  background: radial-gradient(ellipse at center, rgba(127, 15, 30, 0.16) 30%, rgba(110, 6, 20, 0.74) 100%);
}
.hud-boss-plate {
  position: fixed; top: 25%; left: 50%; transform: translateX(-50%); z-index: 3;
  min-width: min(420px, 80vw); padding: 9px 26px 11px; text-align: center; pointer-events: none;
  background: linear-gradient(90deg, rgba(60, 4, 14, 0), rgba(60, 4, 14, 0.86) 18%, rgba(60, 4, 14, 0.86) 82%, rgba(60, 4, 14, 0));
  border-top: 1px solid rgba(251, 113, 133, 0.65); border-bottom: 1px solid rgba(251, 113, 133, 0.65);
}
.hud-boss-plate[hidden] { display: none; }
.hud-plate-warn { font-size: 11px; font-weight: 800; letter-spacing: 3px; color: #fda4af; }
.hud-plate-name { font-size: clamp(26px, 4.6vw, 48px); font-weight: 950; letter-spacing: 3px; line-height: 1.08; color: #fff1f2; text-shadow: 0 3px 20px #000; }
.hud-plate-title { font-size: 13px; font-weight: 800; letter-spacing: 2.4px; color: #fecdd3; }

/* Kill rows above the status block */
.hud-kills { display: flex; flex-direction: column; gap: 2px; margin-bottom: 4px; }
.kill-row { display: flex; gap: 7px; white-space: nowrap; font-size: 11px; font-weight: 800; letter-spacing: 0.4px; text-shadow: 0 1px 5px #000; }
.kill-row b { color: #7fffd4; font-weight: 800; }
.kill-row span { color: #e2e8f0; }
.kill-row.crit span { color: #fde047; }

/* Bottom-Left: Clean Frameless Tactical Status */
.hud-bottom-left {
  position: fixed; bottom: var(--safe-b); left: var(--safe-l);
  width: 225px; display: flex; flex-direction: column; gap: 5px;
}
.hud-copays-row { position: relative; display: flex; align-items: baseline; gap: 10px; }
.hud-copays {
  font-size: 24px; font-weight: 950; color: #fde047; letter-spacing: 0.5px;
  text-shadow: 0 2px 10px rgba(0,0,0,0.95);
}
.hud-score { font-size: 11px; font-weight: 800; color: #cbd5e1; text-shadow: 0 1px 6px #000; }
.hud-copay-pops { position: absolute; left: 86px; top: -6px; pointer-events: none; }
.copay-pop {
  position: absolute; font-size: 14px; font-weight: 900; color: #fde047;
  text-shadow: 0 2px 6px #000; animation: popUp 0.9s ease-out forwards;
}
.copay-pop.spend { color: #f87171; }
@keyframes popUp { from { opacity: 1; transform: translateY(0); } to { opacity: 0; transform: translateY(-24px); } }

.hud-vital-row { display: flex; align-items: center; gap: 8px; }
.hud-pal-tag {
  font-size: 10px; font-weight: 900; letter-spacing: 1px; padding: 3px 7px; border-radius: 5px;
  background: rgba(15, 38, 44, 0.85); border: 1px solid rgba(127, 255, 212, 0.4); color: #7fffd4;
}
.hud-hp-track {
  position: relative; flex: 1; height: 14px; border-radius: 4px; overflow: hidden;
  background: rgba(9, 18, 24, 0.78); border: 1px solid rgba(255,255,255,0.2);
}
.hud-hp-fill {
  height: 100%; width: 100%;
  background: linear-gradient(90deg, #10b981, #5eead4);
  transition: width 80ms linear;
}
.hud-hp-fill.low { background: linear-gradient(90deg, #dc2626, #f87171); }
.hud-hp-text {
  position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
  font-size: 10px; font-weight: 900; text-shadow: 0 1px 3px #000;
}
.hud-purge-track {
  position: relative; height: 15px; border-radius: 5px; overflow: hidden;
  background: rgba(6, 16, 22, 0.88); border: 1px solid rgba(127, 255, 212, 0.48);
}
.hud-purge-fill { height: 100%; width: 100%; background: linear-gradient(90deg, #0369a1, #0284c7); transition: width 120ms linear; }
.hud-purge-fill.ready { background: linear-gradient(90deg, #0f766e, #0d9488); }
.hud-purge-label {
  position: absolute; inset: 0; display: grid; place-items: center; color: #f8fafc;
  font-size: 9px; font-weight: 900; letter-spacing: 0.7px; text-shadow: 0 1px 4px rgba(0,0,0,0.98);
  white-space: nowrap;
}

/* Bottom-Right: Frameless Weapon + Bottle Meter (subtle scrim over bright VCT floor) */
.hud-bottom-right {
  position: fixed; bottom: var(--safe-b); right: var(--safe-r);
  padding: 8px 12px 7px 16px; border-radius: 12px;
  background: linear-gradient(135deg, rgba(6, 18, 24, 0.36) 0%, rgba(6, 18, 24, 0.78) 65%);
  border: 1px solid rgba(148, 163, 184, 0.22); backdrop-filter: blur(4px);
  text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 4px;
}
.hud-reload-hint {
  font-size: 11px; font-weight: 900; letter-spacing: 1.4px; color: #fde047;
  text-shadow: 0 2px 6px #000;
}
.hud-active-reload {
  width: 170px; padding: 4px 6px; border-radius: 6px;
  background: rgba(7, 13, 24, 0.82); border: 1px solid rgba(148, 163, 184, 0.35);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
}
.hud-active-reload[hidden] { display: none; }
.hud-active-reload.in-window { border-color: var(--cb-sweet, #2dd4bf); box-shadow: 0 0 14px rgba(45, 212, 191, 0.55); }
.hud-active-reload.spilled { border-color: var(--cb-spilled, #ef4444); box-shadow: 0 0 12px rgba(239, 68, 68, 0.5); }
.ar-track {
  position: relative; height: 8px; border-radius: 4px;
  background: rgba(255, 255, 255, 0.14); overflow: hidden;
}
.ar-sweet {
  position: absolute; top: 0; bottom: 0;
  background: color-mix(in srgb, var(--cb-sweet, #2dd4bf) 52%, transparent); border-left: 1px solid var(--cb-sweet, #5eead4); border-right: 1px solid var(--cb-sweet, #5eead4);
}
.hud-active-reload.in-window .ar-sweet { background: var(--cb-sweet, #2dd4bf); }
.hud-active-reload.spilled .ar-sweet { background: color-mix(in srgb, var(--cb-spilled, #ef4444) 45%, transparent); border-color: var(--cb-spilled, #f87171); }
.ar-needle {
  position: absolute; top: -1px; bottom: -1px; width: 3px; margin-left: -1.5px;
  background: #fef08a; box-shadow: 0 0 6px #fef08a;
}
.tc-reload.sweet {
  border-color: var(--cb-sweet, #2dd4bf) !important; box-shadow: 0 0 14px rgba(45, 212, 191, 0.75) !important;
}
.hud-weapon-meta { display: flex; align-items: center; gap: 7px; }
.hud-tier-pill {
  font-size: 9px; font-weight: 900; letter-spacing: 1.2px; padding: 2px 6px; border-radius: 4px;
  background: rgba(56, 189, 248, 0.25); color: #7dd3fc; border: 1px solid rgba(56, 189, 248, 0.45);
}
.hud-tier-pill[data-tier="2"] { background: rgba(217, 70, 239, 0.35); color: #f5d0fe; border-color: #e879f9; }
.hud-mod-pill {
  font-size: 9px; font-weight: 900; letter-spacing: 1px; padding: 2px 6px; border-radius: 4px;
  background: rgba(8, 20, 28, 0.85); border: 1px solid #38bdf8; color: #38bdf8;
}
.hud-mod-pill[hidden] { display: none; }
.hud-weapon-name { font-size: 12px; font-weight: 900; letter-spacing: 0.7px; text-shadow: 0 2px 6px #000; }
.hud-ammo-cluster { display: flex; align-items: flex-end; gap: 10px; }
.hud-bottle-meter {
  width: 14px; height: 34px; border-radius: 4px; overflow: hidden;
  background: rgba(15, 23, 42, 0.8); border: 1.5px solid rgba(255,255,255,0.4);
  display: flex; align-items: flex-end;
}
.hud-bottle-fill { width: 100%; height: 100%; transition: height 80ms linear; }
.hud-ammo-nums { display: flex; align-items: baseline; gap: 5px; text-shadow: 0 3px 10px #000; }
.hud-ammo-mag { font-size: 38px; font-weight: 950; line-height: 0.95; color: #ffffff; }
.hud-ammo-sep { font-size: 18px; color: #94a3b8; }
.hud-ammo-res { font-size: 14px; font-weight: 800; color: #cbd5e1; }
.hud-slots { display: flex; gap: 5px; pointer-events: auto; }
.slot-chip {
  cursor: pointer; border: 1px solid rgba(148, 163, 184, 0.35); border-radius: 6px;
  padding: 3px 7px; font-size: 10px; font-weight: 800;
  background: rgba(11, 27, 34, 0.72); color: #cbd5e1;
}
.slot-chip.active { background: #5eead4; color: #042f2e; border-color: #99f6e4; font-weight: 900; }

/* CINEMATIC TITLE LOBBY (Mirrors 2D Eugeneicks Elegance!) */
.title-overlay {
  position: fixed; inset: 0; pointer-events: auto;
  display: flex; flex-direction: column; justify-content: space-between;
  padding: var(--safe-t) var(--safe-r) var(--safe-b) var(--safe-l);
  background: linear-gradient(180deg, rgba(6, 20, 24, 0.65) 0%, rgba(6, 20, 24, 0.08) 38%, rgba(6, 20, 24, 0.14) 68%, rgba(6, 20, 24, 0.82) 100%);
}
.title-overlay[hidden] { display: none; }
.title-topbar { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.title-right-pills { display: flex; gap: 8px; }
.pill-btn {
  cursor: pointer; display: flex; align-items: center; gap: 9px;
  padding: 7px 13px; border-radius: 99px; text-decoration: none;
  background: rgba(11, 31, 36, 0.82); backdrop-filter: blur(10px);
  border: 1.5px solid rgba(127, 255, 212, 0.35); color: #f0fdfa;
  font-size: 12px; font-weight: 800; letter-spacing: 0.6px;
  box-shadow: 0 6px 20px rgba(0,0,0,0.45);
}
.pal-avatar {
  width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center;
  background: linear-gradient(135deg, #14b8a6, #0ea5e9); color: #042f2e; font-weight: 950; font-size: 11px;
}
.pal-info { display: flex; flex-direction: column; text-align: left; line-height: 1.15; }
.pal-info strong { font-size: 12px; color: #fff; }
.pal-info small { font-size: 10px; color: #7fffd4; font-weight: 700; }

.title-hero {
  text-align: center;
  margin: clamp(10px, 2.5vh, 26px) auto auto;
  padding: 6px 20px 10px;
  pointer-events: none;
  background: radial-gradient(ellipse at center, rgba(10, 20, 28, 0.42) 0%, rgba(10, 20, 28, 0) 72%);
}
.title-kicker {
  font-size: 11px; font-weight: 900; letter-spacing: 2.8px; color: #7fffd4;
  text-shadow: 0 2px 10px #000;
}
.title-logo {
  margin: 2px 0 0; font-size: clamp(36px, 6.8vw, 68px); font-weight: 950; letter-spacing: 4px;
  background: linear-gradient(180deg, #ffffff 10%, #7fffd4 65%, #22c55e 100%);
  -webkit-background-clip: text; -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 6px 18px rgba(0, 0, 0, 0.85));
}

.title-best-badge {
  display: inline-block; margin-top: 6px; padding: 4px 12px; border-radius: 99px;
  background: rgba(11, 31, 36, 0.78); border: 1px solid rgba(250, 204, 21, 0.55);
  color: #fde047; font-size: 11px; font-weight: 900; letter-spacing: 1.4px;
  text-shadow: 0 1px 4px #000;
}
.title-best-badge[hidden] { display: none; }
.title-bottombar { display: flex; flex-direction: column; align-items: center; gap: 10px; padding-bottom: 6px; }
.title-cta-row { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; }
.start-cta {
  cursor: pointer; border: 2px solid #99f6e4; border-radius: 99px;
  padding: 13px 38px; min-width: 224px;
  background: linear-gradient(180deg, #5eead4 0%, #14b8a6 100%);
  color: #042f2e; font-size: 17px; font-weight: 950; letter-spacing: 1.6px;
  box-shadow: 0 8px 28px rgba(20, 184, 166, 0.5), 0 4px 12px rgba(0,0,0,0.6);
  transition: transform 100ms ease, filter 100ms ease;
}
.start-cta:active { transform: scale(0.97); }
.resume-cta {
  cursor: pointer; border: 2px solid #fef08a; border-radius: 99px;
  padding: 13px 26px;
  background: linear-gradient(180deg, #fde047 0%, #eab308 100%);
  color: #422006; font-size: 15px; font-weight: 950; letter-spacing: 1.3px;
  box-shadow: 0 8px 24px rgba(234, 179, 8, 0.42), 0 4px 12px rgba(0,0,0,0.6);
}
.resume-cta[hidden] { display: none; }
.resume-cta:active { transform: scale(0.97); }
.title-mode-pills { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
.mode-pill {
  cursor: pointer; padding: 6px 14px; border-radius: 99px;
  background: rgba(11, 31, 36, 0.78); border: 1.5px solid rgba(148, 163, 184, 0.3);
  color: #cbd5e1; font-size: 11px; font-weight: 800; letter-spacing: 1px;
}
.mode-pill.active {
  background: rgba(20, 184, 166, 0.25); border-color: #7fffd4; color: #7fffd4;
}

/* EUGENEICKS-STYLE PAUSE & SETTINGS PANELS */
.settings-backdrop, .pause-overlay, .gameover-overlay, .leaderboard-backdrop, .armory-backdrop {
  position: fixed; inset: 0; pointer-events: auto; z-index: 30;
  display: grid; place-items: center; padding: 14px;
  background: rgba(6, 17, 21, 0.74); backdrop-filter: blur(8px);
}
.settings-backdrop { z-index: 31; }
.settings-backdrop[hidden], .pause-overlay[hidden], .gameover-overlay[hidden], .leaderboard-backdrop[hidden], .armory-backdrop[hidden] { display: none; }
.armory-cme { font-size: 12px; font-weight: 900; color: #fde047; letter-spacing: 1px; }
.armory-list { display: flex; flex-direction: column; gap: 6px; text-align: left; }
.armory-row {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
  padding: 8px 10px; border-radius: 8px; background: #14333b; border: 1px solid #224b55;
}
.armory-info { display: flex; flex-direction: column; }
.armory-info strong { font-size: 11px; color: #fff; }
.armory-info small { font-size: 10px; color: #94a3b8; }
.armory-buy {
  cursor: pointer; padding: 6px 10px; border-radius: 7px; border: 1px solid #38bdf8;
  background: #0ea5e9; color: #042f2e; font-size: 10px; font-weight: 950; white-space: nowrap;
}
.armory-buy:disabled { opacity: 0.45; cursor: default; }
.armory-buy.owned { background: #10b981; border-color: #6ee7b7; color: #042f2e; opacity: 1; }
.shift-pill {
  margin-left: 8px; border-style: dashed; border-color: rgba(250, 204, 21, 0.55);
  color: #fef08a; background: rgba(40, 28, 6, 0.72);
}
.shift-pill.active { background: rgba(250, 204, 21, 0.22); border-style: solid; border-color: #facc15; color: #fde047; }
.go-submit-row { display: grid; grid-template-columns: 1fr auto; gap: 6px; margin-bottom: 4px; }
.go-name-input {
  padding: 9px 10px; border-radius: 8px; border: 1px solid #224b55;
  background: #08181d; color: #f0fdfa; font-size: 12px; font-weight: 700; min-width: 0;
}
.go-submit-btn { width: auto; padding: 9px 12px; white-space: nowrap; background: #1e3a4c; border-color: #38bdf8; color: #e0f2fe; }
.go-submit-status { font-size: 11px; color: #7fffd4; font-weight: 800; }
.go-submit-status[hidden] { display: none; }
.go-submit-row[hidden], .p-row[hidden] { display: none; }
.lb-list { display: flex; flex-direction: column; gap: 5px; max-height: 46vh; overflow-y: auto; text-align: left; }
.lb-row {
  display: flex; justify-content: space-between; align-items: center;
  padding: 7px 10px; border-radius: 7px; background: #14333b; border: 1px solid #224b55;
  font-size: 12px; font-weight: 800; color: #e6fffb;
}
.lb-row b { color: #fde047; }
.lb-empty { font-size: 12px; color: #94a3b8; text-align: center; padding: 14px 6px; }
.pause-panel {
  box-sizing: border-box; width: min(392px, 100%); max-height: 92vh; max-height: calc(100dvh - 28px); overflow-y: auto;
  touch-action: pan-y; overscroll-behavior: contain;
  padding: 16px; border-radius: 16px;
  background: #0d2329; border: 2px solid #264d56;
  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.7);
  display: flex; flex-direction: column; gap: 8px; text-align: center;
}
.pause-header { font-size: 26px; font-weight: 950; letter-spacing: 2px; color: #fff; margin-bottom: 2px; }
.pause-tip { font-size: 11px; color: #7fffd4; line-height: 1.35; margin-bottom: 4px; }
.p-row {
  cursor: pointer; width: 100%; padding: 11px 12px; border-radius: 8px;
  background: #14333b; border: 1px solid #224b55; color: #e6fffb;
  font-size: 12px; font-weight: 900; letter-spacing: 1px; text-decoration: none;
  display: block; box-sizing: border-box;
}
.p-row.p-primary { background: #5eead4; border-color: #99f6e4; color: #042f2e; font-size: 14px; }
.p-row.p-danger { background: #3b141a; border-color: #7f1d1d; color: #fca5a5; }
.p-row.p-link { background: transparent; border-color: rgba(148,163,184,0.28); color: #94a3b8; font-size: 11px; }
.p-row:focus-visible { outline: 2px solid #7fffd4; outline-offset: 2px; }
.p-split { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

.go-kicker { font-size: 10px; font-weight: 800; letter-spacing: 1.8px; color: #7fffd4; }
.go-record-badge {
  display: inline-block; align-self: center; padding: 3px 12px; border-radius: 99px;
  background: rgba(250, 204, 21, 0.2); border: 1.5px solid #facc15;
  color: #fde047; font-size: 10px; font-weight: 950; letter-spacing: 1.4px;
}
.go-record-badge[hidden] { display: none; }
.go-title { color: #f87171; }
.go-title.victory { color: #34d399; }
.hud-epi-badge {
  padding: 2px 6px; border-radius: 5px; font-size: 9px; font-weight: 900; letter-spacing: 0.6px;
  background: rgba(6, 52, 42, 0.9); border: 1px solid rgba(110, 231, 183, 0.85); color: #ecfdf5;
  text-shadow: 0 1px 3px #000;
}
.hud-epi-badge[hidden] { display: none; }
.hud-exfil {
  margin-top: 4px; padding: 3px 10px; border-radius: 999px;
  background: rgba(6, 40, 30, 0.85); border: 1px solid #10b981;
  color: #6ee7b7; font-size: 10px; font-weight: 900; letter-spacing: 1px;
  text-shadow: 0 1px 4px #000;
}
.hud-exfil.ready { background: rgba(16, 185, 129, 0.34); border-color: #a7f3d0; color: #fff; }
.hud-exfil[hidden] { display: none; }
.hud-laststand {
  position: fixed; left: 50%; bottom: 122px; transform: translateX(-50%);
  width: 240px; padding: 7px 10px; border-radius: 10px;
  background: rgba(15, 12, 18, 0.86); border: 1.5px solid #ef4444;
  display: flex; flex-direction: column; gap: 4px; pointer-events: none; z-index: 21;
}
.hud-laststand[hidden] { display: none; }
.ls-title { font-size: 10px; font-weight: 900; letter-spacing: 0.8px; color: #fecaca; text-align: center; }
.ls-track { height: 6px; border-radius: 4px; background: rgba(255,255,255,0.12); overflow: hidden; }
.ls-fill { height: 100%; width: 0%; transition: width 0.08s linear; }
.ls-bleed-fill { background: linear-gradient(90deg, #dc2626, #f87171); }
.ls-revive-fill { background: linear-gradient(90deg, #059669, #34d399); }
.tc-use.revive { background: rgba(16, 185, 129, 0.92); border-color: #a7f3d0; color: #022c22; font-size: 8.5px; letter-spacing: 0.2px; }
.hud-waypoints { position: fixed; inset: 0; pointer-events: none; z-index: 16; }
.hud-wp {
  position: fixed; left: 0; top: 0; display: flex; flex-direction: column; align-items: center; gap: 2px;
  pointer-events: none; will-change: transform;
}
.hud-wp[hidden] { display: none; }
.wp-diamond {
  width: 12px; height: 12px; transform: rotate(45deg); border-radius: 2px;
  border: 2px solid #fff; box-shadow: 0 0 10px currentColor;
}
.wp-label {
  padding: 1px 6px; border-radius: 4px; background: rgba(4, 15, 22, 0.84);
  font-size: 9px; font-weight: 900; letter-spacing: 0.8px; color: #f8fafc; white-space: nowrap;
}
.wp-dist { font-size: 9px; font-weight: 800; color: #cbd5e1; text-shadow: 0 1px 3px #000; }
.wp-power { color: #f59e0b; } .wp-power .wp-diamond { background: rgba(245, 158, 11, 0.85); }
.wp-exfil, .wp-exfilRadio { color: #10b981; } .wp-exfil .wp-diamond, .wp-exfilRadio .wp-diamond { background: rgba(16, 185, 129, 0.85); }
.wp-triage { color: #22d3ee; } .wp-triage .wp-diamond { background: rgba(34, 211, 238, 0.85); }
.wp-compounder { color: #c084fc; } .wp-compounder .wp-diamond { background: rgba(192, 132, 252, 0.85); }
.hud-wp.clamped { opacity: 0.86; }
.hud-medal {
  position: fixed; left: 50%; top: 94px; transform: translateX(-50%);
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  pointer-events: none; z-index: 20; text-align: center;
}
.hud-medal[hidden] { display: none; }
.hud-medal.pop { animation: medalPop 0.35s cubic-bezier(.2,.9,.3,1); }
@keyframes medalPop {
  0% { transform: translateX(-50%) scale(0.55); opacity: 0; }
  70% { transform: translateX(-50%) scale(1.1); opacity: 1; }
  100% { transform: translateX(-50%) scale(1); opacity: 1; }
}
.medal-badge {
  width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center;
  font-size: 16px; font-weight: 950; border: 2px solid #fde047;
  background: radial-gradient(circle, rgba(250, 204, 21, 0.35), rgba(15, 23, 42, 0.9));
  color: #fef08a; box-shadow: 0 0 16px rgba(250, 204, 21, 0.5);
}
.hud-medal[data-tone="mint"] .medal-badge { border-color: #34d399; color: #6ee7b7; box-shadow: 0 0 16px rgba(16, 185, 129, 0.55); }
.hud-medal[data-tone="crimson"] .medal-badge { border-color: #fb7185; color: #fecdd3; box-shadow: 0 0 16px rgba(244, 63, 94, 0.55); }
.hud-medal[data-tone="violet"] .medal-badge { border-color: #c084fc; color: #f3e8ff; box-shadow: 0 0 16px rgba(192, 132, 252, 0.55); }
.medal-title {
  padding: 2px 10px; border-radius: 6px; background: rgba(6, 18, 26, 0.85);
  font-size: 12px; font-weight: 950; letter-spacing: 1.4px; color: #f8fafc; text-shadow: 0 1px 4px #000;
}
.medal-sub { font-size: 10px; font-weight: 800; letter-spacing: 1px; color: #fde047; text-shadow: 0 1px 4px #000; }
.go-note { font-size: 13px; color: #cbd5e1; margin-bottom: 4px; }
.go-best-footer { font-size: 10px; font-weight: 800; letter-spacing: 1.2px; color: #fde047; margin-bottom: 4px; }
.go-best-footer[hidden] { display: none; }
.go-stats { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 6px; }
.go-stats div { background: #14333b; border-radius: 8px; padding: 8px; border: 1px solid #224b55; }
.go-stats span { display: block; font-size: 9px; font-weight: 800; letter-spacing: 1px; color: #94a3b8; }
.go-stats strong { font-size: 19px; font-weight: 950; color: #7fffd4; }

/* ERGONOMIC COD-MOBILE TOUCH CONTROLS */
.touch-layer { position: fixed; inset: 0; pointer-events: none; z-index: 22; }
.touch-layer[hidden] { display: none; }
.touch-move-zone { position: fixed; left: 0; top: 68px; width: 44vw; bottom: 72px; pointer-events: auto; touch-action: none; }
.touch-move-hint {
  position: absolute; left: calc(var(--safe-l) + 18px); bottom: 26px;
  width: 84px; height: 84px; border-radius: 50%;
  background: rgba(12, 30, 36, 0.28); border: 1.5px dashed rgba(127, 255, 212, 0.42);
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
  pointer-events: none; color: rgba(204, 251, 241, 0.72);
  font-size: 8.5px; font-weight: 900; letter-spacing: 1.2px; text-shadow: 0 1px 4px #000;
}
.touch-move-hint[hidden] { display: none; }
.touch-move-hint-knob {
  width: 26px; height: 26px; border-radius: 50%;
  background: rgba(127, 255, 212, 0.34); border: 1.5px solid rgba(127, 255, 212, 0.6);
}
.touch-stick-base {
  position: fixed; width: 108px; height: 108px; border-radius: 50%;
  background: rgba(15, 36, 42, 0.42); border: 2px solid rgba(127, 255, 212, 0.5);
  display: grid; place-items: center; pointer-events: none;
}
.touch-stick-base[hidden] { display: none; }
.touch-stick-knob {
  width: 44px; height: 44px; border-radius: 50%;
  background: rgba(127, 255, 212, 0.78); box-shadow: 0 0 12px rgba(127,255,212,0.5);
}
.touch-look-zone { position: fixed; right: 0; top: 56px; width: 56vw; bottom: 0; pointer-events: auto; touch-action: none; }

.touch-arc { position: fixed; right: var(--safe-r); bottom: calc(var(--safe-b) + 84px); width: 204px; height: 204px; pointer-events: none; }
.tc-btn {
  position: absolute; pointer-events: auto; cursor: pointer; border-radius: 50%; touch-action: none;
  display: grid; place-items: center;
  background: rgba(8, 20, 26, 0.56); border: 1.25px solid rgba(148, 216, 208, 0.38);
  color: #e2f5f2; font-size: 9px; font-weight: 800; letter-spacing: 0.6px;
  backdrop-filter: blur(6px);
}
.tc-fire {
  right: 0; bottom: 0; width: 68px; height: 68px; font-size: 11px; font-weight: 900;
  background: radial-gradient(circle at 35% 30%, rgba(94, 234, 212, 0.92), rgba(15, 118, 110, 0.88));
  border: 1.5px solid rgba(153, 246, 228, 0.85); color: #042f2e;
  box-shadow: 0 4px 16px rgba(15, 118, 110, 0.35);
}
.tc-fire.pressed { transform: scale(0.93); }
.tc-purge { right: 84px; bottom: 6px; width: 46px; height: 46px; border-color: rgba(56, 189, 248, 0.5); color: #7dd3fc; }
.tc-purge.ready { background: rgba(14, 165, 233, 0.34); box-shadow: 0 0 12px rgba(56, 189, 248, 0.6); color: #fff; }
.tc-reload { right: 78px; bottom: 68px; width: 44px; height: 44px; font-size: 8.5px; }
.tc-ads { right: 10px; bottom: 84px; width: 46px; height: 46px; }
.tc-swap { right: 142px; bottom: 60px; width: 40px; height: 40px; font-size: 8.5px; }
.tc-decoy { right: 146px; bottom: 4px; width: 40px; height: 40px; font-size: 8px; border-color: rgba(250, 204, 21, 0.55); color: #fde047; }
.tc-decoy.empty { opacity: 0.35; }
.tc-melee { right: 76px; bottom: 128px; width: 42px; height: 42px; font-size: 8.5px; border-color: rgba(127, 255, 212, 0.55); color: #7fffd4; }
.tc-crouch { right: 12px; bottom: 146px; width: 42px; height: 42px; font-size: 8.5px; border-color: rgba(56, 189, 248, 0.52); color: #bae6fd; }
.tc-crouch.active { background: rgba(14, 165, 233, 0.36); box-shadow: 0 0 12px rgba(56, 189, 248, 0.65); color: #fff; }
.tc-use {
  right: 138px; bottom: 118px; width: 48px; height: 48px;
  background: rgba(250, 204, 21, 0.9); border-color: #fef08a; color: #422006; font-size: 10px;
}
.tc-use[hidden] { display: none; }

/* Minimal Zero-Overlap iPhone Landscape Tuning (height <= 460px) */
@media (max-height: 460px) {
  .hud-round-wrap { padding: 3px 8px 4px; }
  .hud-round-tally { transform: scale(0.78); transform-origin: top left; width: 52px; height: 26px; }
  .hud-compass { width: 196px; height: 28px; }
  .hud-room-strip { font-size: 10px; letter-spacing: 1.1px; }
  .hud-bottom-left { width: 186px; gap: 3px; }
  .kill-row { font-size: 9px; gap: 5px; }
  .kill-row:nth-last-child(n + 3) { display: none; }
  .hud-boss-plate { top: 24%; padding: 4px 20px 5px; }
  .hud-copays { font-size: 18px; }
  .hud-score { font-size: 10px; }
  .hud-hp-track { height: 11px; }
  .hud-purge-track { height: 13px; }
  .hud-purge-label { font-size: 8px; }
  /* Weapon readout sits bottom-centre, left of the held bottle, so the corner belongs to the thumb buttons alone */
  .hud-bottom-right { left: 50%; right: auto; transform: translateX(-54%); align-items: center; gap: 2px; padding: 4px 12px; border-radius: 10px; }
  .hud-bottom-right .hud-tier-pill, .hud-bottom-right .hud-slots { display: none; }
  .hud-powerups-row, .hud-captions { bottom: calc(var(--safe-b) + 58px); }
  .hud-tier-pill { font-size: 7.5px; padding: 1px 4px; }
  .hud-weapon-name { font-size: 9.5px; letter-spacing: 0.7px; color: #f1f5f9; }
  .hud-ammo-mag { font-size: 24px; }
  .hud-ammo-sep { font-size: 14px; }
  .hud-ammo-res { font-size: 11px; }
  .hud-bottle-meter { height: 20px; width: 9px; }
  .slot-chip { padding: 2px 5px; font-size: 8.5px; }
  .hud-banner-wrap { top: calc(var(--safe-t) + 52px); padding: 3px 12px; }
  .hud-banner-title { font-size: 18px; letter-spacing: 2.5px; }
  .hud-banner-sub { font-size: 9px; letter-spacing: 1.8px; }
  .hud-minimap { top: calc(var(--safe-t) + 42px); width: 92px; height: 76px; }
  .touch-move-hint { left: calc(var(--safe-l) + 12px); bottom: 18px; width: 74px; height: 74px; }
  /* Two rings around SPRAY with >= 14px edge-to-edge clearance between every button */
  .touch-arc { bottom: var(--safe-b); width: 196px; height: 196px; }
  .tc-fire { right: 0; bottom: 0; width: 66px; height: 66px; }
  .tc-purge { right: 80px; bottom: 4px; width: 42px; height: 42px; font-size: 8px; }
  .tc-reload { right: 68px; bottom: 62px; width: 40px; height: 40px; font-size: 8px; }
  .tc-ads { right: 6px; bottom: 80px; width: 42px; height: 42px; }
  .tc-decoy { right: 138px; bottom: 4px; width: 38px; height: 38px; font-size: 7.5px; }
  .tc-swap { right: 126px; bottom: 58px; width: 38px; height: 38px; font-size: 8px; }
  .tc-melee { right: 108px; bottom: 112px; width: 38px; height: 38px; font-size: 7.5px; }
  .tc-crouch { right: 54px; bottom: 118px; width: 38px; height: 38px; font-size: 7.5px; }
  .tc-use { right: 0; bottom: 138px; width: 44px; height: 44px; }
  .hud-laststand { bottom: 92px; width: 216px; padding: 5px 8px; }
  .hud-exfil { font-size: 9px; padding: 2px 8px; }
  .hud-medal { top: 76px; transform-origin: top center; transform: translateX(-50%) scale(0.84); }
  .title-logo { font-size: 44px; }
  .start-cta { padding: 10px 32px; font-size: 15px; }
}
/* Portrait phone: one column per corner, nothing printed twice, messages clear of the thumb buttons */
@media (max-width: 640px) and (orientation: portrait) {
  .hud-top-center { left: calc(var(--safe-l) + 86px); right: calc(var(--safe-r) + 106px); transform: none; }
  .hud-compass { width: 100%; height: 28px; }
  .hud-room-strip { flex-direction: column; gap: 1px; padding: 2px 8px; font-size: 8.5px; letter-spacing: 0.4px; white-space: nowrap; }
  .hud-room-strip .hud-dot { display: none; }
  .hud-banner-wrap {
    top: calc(var(--safe-t) + 74px); left: calc(50% - 28px);
    max-width: calc(100vw - var(--safe-l) - var(--safe-r) - 68px);
    padding: 4px 10px; white-space: normal;
  }
  .hud-banner-title { font-size: 18px; }
  .hud-banner-sub { font-size: 9.5px; }
  .hud-boss { width: 100%; }
  .hud-killfeed { top: calc(var(--safe-t) + 82px); max-width: calc(100vw - 160px); }
  .hud-kills { position: fixed; top: calc(var(--safe-t) + 128px); left: var(--safe-l); }
  .kill-row b { display: none; }
  .hud-medal { top: calc(var(--safe-t) + 158px); }
  .hud-streak { position: fixed; top: calc(var(--safe-t) + 154px); right: var(--safe-r); }
  .hud-minimap { top: calc(var(--safe-t) + 68px); width: 92px; height: 76px; }
  .hud-bottom-left { width: 172px; }
  /* Health gets a line of its own under the name tags */
  .hud-vital-row { flex-wrap: wrap; gap: 5px 8px; }
  .hud-hp-track { flex: 1 0 100%; }
  .hud-purge-label { font-size: 7.5px; letter-spacing: 0.3px; }
  .hud-tier-pill, .hud-slots { display: none; }
  .hud-weapon-name { font-size: 8.5px; letter-spacing: 0.3px; }
  .hud-ammo-mag { font-size: 26px; }
  .hud-ammo-res { font-size: 10.5px; white-space: nowrap; }
  .hud-ammo-cluster { gap: 6px; }
  .hud-bottle-meter { height: 22px; width: 10px; }
  .hud-bottom-right { max-width: 160px; padding: 5px 8px 5px 10px; }
  .touch-arc { bottom: calc(var(--safe-b) + 106px); transform: scale(0.92); transform-origin: bottom right; }
  .hud-interact { bottom: calc(var(--safe-b) + 282px); max-width: 92vw; font-size: 12px; }
  .hud-laststand { bottom: calc(var(--safe-b) + 324px); }
  .hud-powerups-row { bottom: calc(var(--safe-b) + 324px); }
  .hud-captions { bottom: calc(var(--safe-b) + 366px); }
}
@media (max-width: 640px) {
  .title-topbar { flex-direction: column; flex-wrap: nowrap; gap: 6px; align-items: stretch; }
  .title-topbar .pal-pill { align-self: flex-start; }
  .title-right-pills { flex-wrap: nowrap; justify-content: space-between; gap: 4px; width: 100%; }
  .title-right-pills .pill-btn { flex: 1 1 auto; justify-content: center; padding: 5px 5px; font-size: 8.5px; letter-spacing: 0.2px; gap: 3px; white-space: nowrap; }
  .shift-pill { margin-left: 0; }
  .pill-btn { padding: 5px 9px; font-size: 10px; gap: 6px; white-space: nowrap; }
  .pal-avatar { width: 22px; height: 22px; font-size: 9px; }
  .pal-info strong { font-size: 10px; }
  .pal-info small { font-size: 8.5px; }
  .title-logo { font-size: clamp(32px, 10vw, 52px); letter-spacing: 2.5px; }
  .title-kicker { font-size: 9px; letter-spacing: 1.4px; }
  .kicker-tail { white-space: nowrap; }
}
`;
