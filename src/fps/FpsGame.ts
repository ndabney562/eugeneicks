import * as THREE from 'three';
import { portraitAimShift, portraitHipOffset, startPitch, titleShot } from './portraitView';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { computeDynamicChroma, getGraphicsPreset } from './graphicsPresets';
import { createFlashlightCookieTexture } from './textures';

import {
  buildClinic3D,
  PLAYER_EYE_HEIGHT,
  PX_TO_M,
  type BuiltClinic,
  type Interactable,
  type PerkId,
} from './clinicBuilder';
import { EnemyManager, hasLineOfSightXZ, raycastCollidersXZ, resolveCircleColliders, type Germ3D } from './enemies';
import { FpsParticles, type LobProjectile } from './particles';
import { PowerUpManager, POWERUP_META, type PowerUpKind } from './powerups';
import { CanisterField } from './canisters';
import {
  applyCanisterHit,
  blastCanisters,
  computeAdsInputActive,
  computeEffectiveSpreadMult,
  computeRadialBlastFalloff,
  computeTargetFov,
  createCanisterRuntimes,
  canisterColliders,
  pickCanisterTarget,
  resolveHitFeedbackKind,
  respawnCanistersForWave,
  shiftCountsAsAds,
  type CanisterRuntime,
} from './wave17Combat';
import {
  ARC_CHAIN_DAMAGE_MULT,
  ARC_CHAIN_MAX,
  ARC_CHAIN_PER_KILL,
  ARC_RAILGUN_MAX_PIERCE,
  BOSS_ENTRANCE_SEC,
  BOSS_PLATE_SEC,
  MED_CRATE_ROLL_SEC,
  MED_CRATE_ROUNDS_PER_STAY,
  MED_CRATE_SITES,
  bossEntranceLevel,
  buildClinicStatus,
  getBossPlate,
  pickCrateWeapon,
  pickNextCrateSite,
  rollsBeforeCrateMoves,
  selectArcTargets,
} from './wave18Clinic';
import {
  getEffectiveEquipment,
  getPackAPunchName,
  WeaponViewModel,
  type WeaponState,
} from './weapons';
import { FpsHud, type CompassBlip } from './hud';
import { fpsAudio } from './audio';
import {
  loadCareerStats,
  recordShiftStats,
  purchaseArmoryUpgrade,
  awardCmeCredits,
  loadPrefs,
  savePrefs,
  loadShiftCheckpoint,
  saveShiftCheckpoint,
  clearShiftCheckpoint,
  getTodaysShift,
  type ArmoryUpgradeId,
  type DailyShiftId,
  fpsHaptics,
  type FpsPrefs,
} from './persistence';
import {
  computeShiftCmeCredits,
  EXFIL_DURATION_SEC,
  EXFIL_GERM_POOL,
  isExfilRoundEligible,
  LAST_STAND_BLEEDOUT_SEC,
  MAX_SELF_REVIVES,
  SELF_REVIVE_COST,
  stepLastStand,
} from './wave10Rules';
import { hasNativeHost, postNativeMessage } from '../core/platform';
import { installNativeBridge3D } from '../core/native';
import { unlockAchievement } from '../core/achievements';
import { ShiftAchievements } from './achievements';
import { settings, type Settings } from '../core/settings';
import {
  DIFFICULTY_BALANCE,
  getEarlyRoundDmgMult,
  getStarterWeaponBoost,
  PLAYER_ADS_SPEED,
  PLAYER_HIT_IFRAMES_SEC,
  PLAYER_SPRINT_SPEED,
  PLAYER_WALK_SPEED,
  REGEN_DELAY_BASE,
  REGEN_DELAY_JUG,
  REGEN_RATE_BASE,
  REGEN_RATE_JUG,
  type DifficultyId,
} from './balanceConfig';
import { projectWaypointToScreen, separateOverlappingWaypoints, type ProjectedWaypoint, type WaypointKind } from './waypoints';
import { AMMO_MOD_COST, AMMO_MODS, nextAmmoMod, shouldProcShockChain, type AmmoModId } from './ammoMods';
import { getSpentShellSpec } from './tacticalFx';
import {
  evaluateActiveReloadTap,
  FRESH_BOTTLE_DURATION_SEC,
  getFreshBottleDamageMult,
  isInPerfectPourWindow,
  PERFECT_POUR_WINDOW_END,
  PERFECT_POUR_WINDOW_START,
  SPILLED_PENALTY_SEC,
} from './activeReload';
import { scaleCameraShake, scaleFlashOpacity, scaleFovPunch } from './accessibilityMotion';
import {
  MELEE_COOLDOWN_SEC,
  MELEE_SWING_SEC,
  isMeleeStrikeActive,
  resolveRoundBannerSubtitle,
} from './meleeAndHud';

/** Kill feed names for hits that are not a held weapon. */
const HAZARD_NAMES: Record<string, string> = {
  melee: 'SANITIZING WIPE',
  canister: 'GAS CANISTER',
  purge: 'SINUS PURGE',
  shock: 'BIO-SHOCK',
};

const PAL_NAMES: Record<string, string> = {
  eugene: 'Eugene',
  kaya: 'Derick',
  lucien: 'Julian',
  ken: 'Theo',
};

const PERK_META: Record<PerkId, { title: string; code: string; sub: string; color: string }> = {
  vitaminJug: { title: 'VITAMIN-JUG', code: 'JUG', sub: '+60 MAX HP & FAST REGEN', color: '#f43f5e' },
  speedScrub: { title: 'SPEED-SCRUB', code: 'SPD', sub: '2× REFILL & +18% SPEED', color: '#10b981' },
  doubleDose: { title: 'DOUBLE-DOSE', code: '2×', sub: '+40% FIRE RATE & +35% DMG', color: '#f59e0b' },
  statShot: { title: 'STAT-SHOT', code: 'CRIT', sub: '2× PURGE & +30% CRIT DMG', color: '#a855f7' },
};

const CinemaGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.22 },
    uGrain: { value: 0.011 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uChroma: { value: 0.0014 },
    uCasStrength: { value: 0.24 },
    uDesat: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform vec2 uResolution;
    uniform float uChroma;
    uniform float uCasStrength;
    uniform float uDesat;
    varying vec2 vUv;
    vec3 sampleScene(vec2 uv) {
      return max(texture2D(tDiffuse, clamp(uv, vec2(0.0), vec2(1.0))).rgb, vec3(0.0));
    }
    void main() {
      vec2 dir = vUv - 0.5;
      vec2 chromaOff = dir * uChroma;
      float r = sampleScene(vUv + chromaOff).r;
      vec3 center = sampleScene(vUv);
      float b = sampleScene(vUv - chromaOff).b;
      vec3 col = vec3(r, center.g, b);

      // 4-tap Contrast-Adaptive Sharpening (CAS) in linear HDR space
      vec2 px = 1.0 / max(uResolution, vec2(1.0));
      vec3 n = sampleScene(vUv + vec2(0.0, px.y));
      vec3 s = sampleScene(vUv - vec2(0.0, px.y));
      vec3 e = sampleScene(vUv + vec2(px.x, 0.0));
      vec3 w = sampleScene(vUv - vec2(px.x, 0.0));
      vec3 mn = min(col, min(min(n, s), min(e, w)));
      vec3 mx = max(col, max(max(n, s), max(e, w)));
      vec3 sharp = col + (col - 0.25 * (n + s + e + w)) * uCasStrength;
      col = max(clamp(sharp, mn, mx), vec3(0.0));

      // Subtle anamorphic horizontal lens glare on bright neon/strobes
      vec3 hL = sampleScene(vUv - vec2(px.x * 7.0, 0.0));
      vec3 hR = sampleScene(vUv + vec2(px.x * 7.0, 0.0));
      vec3 streak = max((hL + hR) * 0.5 - vec3(0.95), vec3(0.0));
      col += streak * vec3(0.28, 0.42, 0.55);

      // Subtle filmic S-curve & balanced cool-shadow / warm-highlight split tone (preserve mid-tone architecture)
      vec3 c = clamp(col, 0.0, 1.0);
      vec3 curve = c * c * (3.0 - 2.0 * c) + max(col - 1.0, vec3(0.0));
      col = mix(col, curve, 0.12);
      float luma = dot(c, vec3(0.299, 0.587, 0.114));
      col += mix(vec3(0.004, 0.010, 0.018), vec3(0.015, 0.008, -0.006), smoothstep(0.16, 0.84, luma));

      // Last Stand desaturation pulse
      if (uDesat > 0.001) {
        float gLuma = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(col, vec3(gLuma * 1.08, gLuma * 0.88, gLuma * 0.88), uDesat);
      }

      float d = length(dir) * 1.45;
      float vig = smoothstep(0.42, 1.36, d);
      col *= 1.0 - vig * uVignette;
      float noise = fract(sin(dot(vUv * 420.0 + uTime * 19.3, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      col += noise * uGrain;
      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `,
};

function buildClinicEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1f303e);

  const addPanel = (x: number, y: number, z: number, sx: number, sy: number, sz: number, col: number, mult = 3.8) => {
    const c = new THREE.Color(col).multiplyScalar(mult);
    const mat = new THREE.MeshBasicMaterial({ color: c });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z);
    envScene.add(mesh);
  };
  addPanel(0, 6, 0, 12, 0.3, 3, 0xe0f2fe, 4.4);
  addPanel(0, 6, -6, 10, 0.3, 2, 0xbae6fd, 3.8);
  addPanel(-8, 1.5, 0, 0.3, 2.0, 12, 0x2dd4bf, 2.8);
  addPanel(8, 1.5, 0, 0.3, 2.0, 12, 0x38bdf8, 2.6);
  addPanel(0, -4, 0, 16, 0.3, 16, 0x4b5f6e, 1.5);
  addPanel(0, 2.2, 8, 4, 0.8, 0.3, 0xef4444, 2.6);
  addPanel(-5, 3.0, -8, 3, 0.6, 0.3, 0xf59e0b, 2.4);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

export class FpsGame {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly cinemaPass: ShaderPass;
  private readonly clinic: BuiltClinic;
  private readonly enemies: EnemyManager;
  private readonly particles: FpsParticles;
  private readonly powerups: PowerUpManager;
  private readonly viewModel: WeaponViewModel;
  private readonly hud: FpsHud;
  private readonly dustPoints: THREE.Points;

  private ultraQuality = !('ontouchstart' in window);
  private mouseSensitivity = 1.0;
  private autoFireEnabled = false;
  private aimAssistEnabled = true;
  private adsSnapTimer = 0;
  private readonly ownedPerks = new Set<PerkId>();
  private readonly unlockedRooms = new Set<string>();
  private instaKillTimer = 0;
  private doubleCopaysTimer = 0;
  private footstepTimer = 0;
  private germAudioTimer = 2.0;
  private difficulty: DifficultyId = 'urgent';
  private palId = 'eugene';
  private mode: 'title' | 'playing' | 'paused' | 'gameover' = 'title';

  // Player state
  private readonly playerPos = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();
  private readonly playerVelXZ = new THREE.Vector2();
  private playerYaw = 0;
  private playerPitch = 0;
  private playerVelY = 0;
  private grounded = true;
  private hp = 100;
  private maxHp = 100;
  private timeSinceDamage = 99;
  private copays = 100;
  private roundRepairCopays = 0;
  private score = 0;
  private kills = 0;
  private streak = 0;
  private bestStreak = 0;
  private streakTimer = 0;
  private lastDeathNote = 'Overwhelmed by germs.';

  // Weapons (classic CoD Zombies 2-weapon loadout, start with starter bottle only!)
  private weapons: WeaponState[] = [];
  private activeWeaponIdx = 0;
  private fireCooldown = 0;
  private isReloading = false;
  private reloadElapsed = 0;
  private reloadDuration = 1.1;
  private reloadAttempted = false;
  private reloadSpilled = false;
  private freshBottleTimer = 0;
  private isFiring = false;
  private isAds = false;
  private mouseAds = false;
  private touchAds = false;
  private gamepadAds = false;
  private canisters: CanisterRuntime[] = [];
  private canisterField: CanisterField | null = null;
  private purgeCharge = 1.0;

  // Wave director & crate roulette
  private round = 1;
  private isSwarmRound = false;
  private pendingSpawns: string[] = [];
  private spawnTimer = 0;
  private betweenRoundTimer = 0;
  private crateRoulette: { timer: number; finalWeaponId: string; cratePos: THREE.Vector3 } | null = null;
  private crateRollsLeft = 0;
  private crateArrivedRound = 1;
  private bossEntranceTimer = 0;
  private bossEntranceRound = 0;
  private statusTimer = 0;
  private readonly hemi: THREE.HemisphereLight;
  private readonly hemiBase = new THREE.Color(0xc2dcf4);
  private readonly hemiBoss = new THREE.Color(0xff2036);
  private decoyCount = 2;
  private activeDecoy: { mesh: THREE.Group; pos: THREE.Vector3; vel: THREE.Vector3; landed: boolean; timer: number; pingTimer: number } | null = null;
  private scribeDrone: { mesh: THREE.Group; timer: number; fireCooldown: number; orbitAngle: number } | null = null;
  private eeSwitchesFlipped = 0;
  private eeCompleted = false;
  private meleeCooldown = 0;
  /** Elapsed seconds of the active melee swing, or -1 when idle. */
  private meleeSwingElapsed = -1;
  /** Germs already hit during the current melee swing (at most once per swing). */
  private readonly meleeHitUids = new Set<number>();
  private meleeHitAny = false;
  /** 1 at the start of a wipe, falling to 0: drives a short camera roll and pitch with the swing. */
  private meleeCamKick = 0;
  private recoilPitchKick = 0;
  private fovPunch = 0;
  private isCrouching = false;
  private crouchBlend = 0;
  private slideTimer = 0;
  private slideCooldown = 0;
  private readonly slideDir = new THREE.Vector2();
  private crouchKeyLatch = false;
  private touchCrouching = false;
  private touchSlideQueued = false;
  private slideViewBlend = 0;
  private dailyShiftEnabled = false;
  private readonly todaysShift = getTodaysShift();
  private readonly weaponHitCounts = new Map<string, number>();
  private toxicTickTimer = 0;
  private readonly flashlight: THREE.SpotLight;
  private triageZone: { mesh: THREE.Mesh; pos: THREE.Vector3; holdTime: number; durationLeft: number } | null = null;
  private ownedArmory = new Set<ArmoryUpgradeId>();
  private multiKillCount = 0;
  private multiKillTimer = 0;
  private flashlightOn = true;
  private heartbeatTimer = 0;

  // Wave 10: Last Stand Self-Revive, Ambulance Bay Exfil & Movement Juice
  private selfRevives = 1;
  private isDowned = false;
  private bleedoutTimer = 0;
  private reviveProgress = 0;
  private reviveInvulnTimer = 0;
  private touchReviving = false;
  private exfilActive = false;
  private exfilTimer = 0;
  private exfilTriggeredRound = 0;
  private cameraRoll = 0;
  private wasGrounded = true;
  private landDip = 0;
  private hitInvulnTimer = 0;
  private isMouseDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private shockHitCounter = 0;
  private modAudioCooldown = 0;

  // Input state
  private readonly keys = new Set<string>();
  private touchMove = { x: 0, y: 0, sprinting: false };

  // Visual juice
  private damageFlash = 0;
  private damageAngleRad: number | null = null;
  private mucusFlash = 0;
  private cameraShake = 0;
  private elapsed = 0;
  private lastFrameTime = performance.now();
  private rafId = 0;

  /** The iPhone app, when the game runs inside it. */
  private appBridge?: ReturnType<typeof installNativeBridge3D>;
  private badges = new ShiftAchievements();

  constructor(container: HTMLElement) {
    const savedPrefs = loadPrefs();
    this.ultraQuality = savedPrefs.ultraQuality;
    this.mouseSensitivity = savedPrefs.sensitivity;
    this.autoFireEnabled = savedPrefs.autoFireEnabled;
    this.aimAssistEnabled = savedPrefs.aimAssistEnabled;
    this.difficulty = savedPrefs.difficulty;
    this.palId = savedPrefs.palId;
    fpsAudio.setMuted(savedPrefs.muted);
    fpsHaptics.setEnabled(savedPrefs.hapticsEnabled);

    const preset = getGraphicsPreset(this.ultraQuality);
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = this.ultraQuality;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = preset.exposure;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d1822);
    this.scene.fog = new THREE.FogExp2(0x101e2a, 0.022);

    this.scene.environment = buildClinicEnvironment(this.renderer);
    this.scene.environmentIntensity = preset.envIntensity;

    // Uplifted sky/ground hemisphere fill lights both floor and drop-ceiling tiles cleanly with moody contrast
    this.hemi = new THREE.HemisphereLight(this.hemiBase, 0x4b6070, 0.78);
    this.scene.add(this.hemi);
    // Soft ambient base fill prevents vertical walls outside troffer range from crushing to black
    const ambient = new THREE.AmbientLight(0x8ba7bf, 0.22);
    this.scene.add(ambient);

    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 110);
    this.applyPortraitLens(window.innerWidth, window.innerHeight);
    this.scene.add(this.camera);

    // Camera-mounted Tactical Flashlight with Fresnel gobo cookie positioned strictly AHEAD of the viewmodel
    this.flashlight = new THREE.SpotLight(0xeef6ff, 2.35, 24, Math.PI * 0.25, 0.82, 1.5);
    this.flashlight.map = createFlashlightCookieTexture();
    this.flashlight.position.set(0.1, -0.06, -0.82);
    this.flashlight.target.position.set(0, -0.08, -9);
    this.flashlight.castShadow = this.ultraQuality;
    this.flashlight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    this.flashlight.shadow.bias = -0.0006;
    this.camera.add(this.flashlight);
    this.camera.add(this.flashlight.target);

    // Subtle dedicated key rim light for crisp viewmodel silhouettes in dark corridors
    const vmKey = new THREE.PointLight(0x93c5fd, 0.45, 2.2, 2.0);
    vmKey.position.set(-0.28, 0.22, -0.25);
    this.camera.add(vmKey);

    this.viewModel = new WeaponViewModel();
    this.viewModel.hipOffset = portraitHipOffset(window.innerWidth, window.innerHeight);
    this.camera.add(this.viewModel.root);

    this.composer = new EffectComposer(this.renderer);
    // Drawing into the composer skips the canvas's own antialiasing; dense phone screens do not need it back
    if (this.renderer.getPixelRatio() < 1.5 && this.renderer.capabilities.isWebGL2) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const supported = gl.getInternalformatParameter?.(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
      const maxSamples = supported && typeof (supported as Iterable<number>)[Symbol.iterator] === 'function'
        ? Math.max(0, ...Array.from(supported as Iterable<number>).filter((n) => n <= 4))
        : 0;
      if (maxSamples > 0) {
        this.composer.renderTarget1.samples = maxSamples;
        this.composer.renderTarget2.samples = maxSamples;
      }
    }
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      preset.bloomStrength,
      preset.bloomRadius,
      preset.bloomThreshold,
    );
    this.composer.addPass(this.bloomPass);
    this.cinemaPass = new ShaderPass(CinemaGradeShader);
    const dpr = this.renderer.getPixelRatio();
    this.cinemaPass.uniforms.uResolution.value.set(window.innerWidth * dpr, window.innerHeight * dpr);
    this.cinemaPass.uniforms.uCasStrength.value = preset.casStrength;
    this.cinemaPass.uniforms.uChroma.value = preset.chromaBase;
    this.composer.addPass(this.cinemaPass);
    this.composer.addPass(new OutputPass());

    this.clinic = buildClinic3D(this.scene, this.ultraQuality);
    this.enemies = new EnemyManager(this.scene);
    this.particles = new FpsParticles(this.scene, this.ultraQuality);
    this.powerups = new PowerUpManager(this.scene);
    this.canisters = createCanisterRuntimes(undefined, this.clinic.getFloorHeightAt);
    this.canisterField = new CanisterField(this.scene, this.canisters);
    this.dustPoints = this.createAtmosphericDust();
    this.scene.add(this.dustPoints);
    void this.loadWaitingRoomArt();

    this.hud = new FpsHud(container, {
      onStart: () => this.startNewShift(),
      onResumeSavedShift: () => this.resumeSavedShift(),
      onResume: () => this.resumeShift(),
      onPause: () => this.pauseShift(),
      onRestart: () => this.startNewShift(),
      onQuitToTitle: () => this.quitToTitle(),
      onDifficultyChange: (diff) => {
        this.difficulty = diff;
        this.persistPrefs();
      },
      onDailyShiftToggle: () => {
        this.dailyShiftEnabled = !this.dailyShiftEnabled;
        return this.dailyShiftEnabled;
      },
      onPurchaseArmory: (id) => {
        const res = purchaseArmoryUpgrade(id);
        this.refreshTitleMeta();
        return res;
      },
      onPalChange: (palId) => {
        this.palId = palId;
        this.persistPrefs();
      },
      onQualityChange: (ultra) => {
        this.ultraQuality = ultra;
        const p = getGraphicsPreset(ultra);
        this.renderer.shadowMap.enabled = ultra;
        this.flashlight.castShadow = ultra;
        this.renderer.toneMappingExposure = p.exposure;
        this.scene.environmentIntensity = p.envIntensity;
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, p.maxPixelRatio));
        const dpr = this.renderer.getPixelRatio();
        const rw = Math.max(1, Math.round(window.visualViewport?.width ?? window.innerWidth));
        const rh = Math.max(1, Math.round(window.visualViewport?.height ?? window.innerHeight));
        this.cinemaPass.uniforms.uResolution.value.set(rw * dpr, rh * dpr);
        this.bloomPass.strength = p.bloomStrength;
        this.bloomPass.radius = p.bloomRadius;
        this.bloomPass.threshold = p.bloomThreshold;
        this.cinemaPass.uniforms.uCasStrength.value = p.casStrength;
        this.persistPrefs();
      },
      onSensitivityChange: (sens) => {
        this.mouseSensitivity = sens;
        this.persistPrefs();
      },
      onAutoFireToggle: () => {
        this.autoFireEnabled = !this.autoFireEnabled;
        this.persistPrefs();
        return this.autoFireEnabled;
      },
      onAimAssistToggle: () => {
        this.aimAssistEnabled = !this.aimAssistEnabled;
        this.persistPrefs();
        return this.aimAssistEnabled;
      },
      onHapticsToggle: () => {
        const next = !fpsHaptics.isEnabled();
        fpsHaptics.setEnabled(next);
        if (next) fpsHaptics.light();
        this.persistPrefs();
        return next;
      },
      onMuteToggle: () => {
        const next = !fpsAudio.isMuted();
        fpsAudio.setMuted(next);
        this.persistPrefs();
        return next;
      },
      onSelectWeapon: (idx) => this.swapWeapon(idx),
      onTouchAction: (act) => this.handleTouchAction(act),
      onTouchMove: (dx, dy, sprinting) => {
        this.touchMove.x = dx;
        this.touchMove.y = dy;
        this.touchMove.sprinting = sprinting;
      },
      onTouchLook: (dx, dy) => this.applyLookDelta(dx, dy),
    });

    this.hud.applySavedPrefs(savedPrefs);
    this.hud.setDailyShiftMeta(this.todaysShift, this.dailyShiftEnabled);
    this.refreshTitleMeta();
    this.resetPlayerState();
    this.bindInputs();
    this.hideLoadingSplash();
    if (hasNativeHost()) postNativeMessage({ type: 'ready' });

    this.lastFrameTime = performance.now();
    (window as unknown as { __fpsDebug?: unknown }).__fpsDebug = {
      teleport: (x: number, z: number, yaw?: number, pitch?: number) => {
        const fy = this.clinic.getFloorHeightAt(x, z);
        this.playerPos.set(x, fy + PLAYER_EYE_HEIGHT, z);
        if (typeof yaw === 'number') this.playerYaw = yaw;
        if (typeof pitch === 'number') this.playerPitch = pitch;
      },
      triggerLastStand: () => {
        if (this.mode !== 'playing') return;
        this.selfRevives = Math.max(1, this.selfRevives);
        this.isDowned = false;
        this.reviveInvulnTimer = 0;
        this.hp = 10;
        this.applyPlayerDamage(500, 'Overwhelmed by germs.', false);
      },
      triggerExfil: () => {
        if (this.mode !== 'playing') return;
        this.round = Math.max(5, Math.ceil(this.round / 5) * 5);
        this.exfilTriggeredRound = 0;
        this.exfilActive = false;
        this.activateExfil();
      },
      spawnPowerUp: (kind: PowerUpKind, x: number, z: number) => {
        const fy = this.clinic.getFloorHeightAt(x, z);
        return this.powerups.spawnDrop(kind, new THREE.Vector3(x, fy, z));
      },
      showMedal: (title: string, sub: string, tone: 'gold' | 'mint' | 'crimson' | 'violet' = 'gold') => {
        this.hud.showMedal(title, sub, tone);
      },
      setAmmoMod: (mod: AmmoModId) => {
        const w = this.weapons[this.activeWeaponIdx];
        if (w) {
          w.ammoMod = mod;
          this.viewModel.setAmmoMod(mod);
        }
      },
      giveWeapon: (id: string, tier = 0) => {
        this.weapons[this.activeWeaponIdx] = this.makeWeaponState(id, tier);
        this.syncViewModel();
      },
      addCopays: (amount: number) => {
        this.copays += amount;
      },
      startRound: (n: number) => this.startRound(n),
      spawnGerm: (id: string, x: number, z: number) => {
        this.enemies.spawn(id, new THREE.Vector3(x, this.clinic.getFloorHeightAt(x, z), z), 1);
        this.tryStartBossEntrance(id);
      },
      unlockRoom: (roomId: string) => {
        this.unlockedRooms.add(roomId);
        this.clinic.unlockRoom(roomId);
      },
      moveCrate: () => this.relocateMedCrate(),
      crateState: () => {
        const s = MED_CRATE_SITES[this.clinic.medCrate.siteIndex];
        return {
          site: s.id,
          rolling: this.crateRoulette !== null,
          weapon: this.weapons[this.activeWeaponIdx]?.id,
          copays: this.copays,
          blockedSites: MED_CRATE_SITES.filter((m) => this.clinic.colliders.some((c) => c.id !== 'medcrate' && c.active
            && c.minX < m.x + 0.8 && c.maxX > m.x - 0.8 && c.minZ < m.z + 0.5 && c.maxZ > m.z - 0.5
            && this.clinic.getFloorHeightAt((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2) === m.baseY)).map((m) => m.id),
        };
      },
      getState: () => ({
        mode: this.mode,
        round: this.round,
        hp: this.hp,
        isDowned: this.isDowned,
        selfRevives: this.selfRevives,
        bleedoutTimer: this.bleedoutTimer,
        reviveProgress: this.reviveProgress,
        exfilActive: this.exfilActive,
        exfilTimer: this.exfilTimer,
        playerPos: { x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z },
      }),
    };
    this.loop();
    if (hasNativeHost()) {
      this.appBridge = installNativeBridge3D({
        atTitle: () => this.mode === 'title',
        redrawTitle: () => this.refreshTitleMeta(),
        settings: () => ({
          sound: !fpsAudio.isMuted(), autoAim: this.aimAssistEnabled, reducedMotion: this.hud.isReducedMotion(),
          character: this.palId as Settings['character'], difficulty: this.difficulty,
          ...this.deferredRunSettings, // the app keeps showing what was picked
        }),
        settingsChanged: (changes) => this.applyAppSettings(changes),
      });
      this.appBridge.titleShown();
    }
  }

  private createAtmosphericDust(): THREE.Points {
    const count = this.ultraQuality ? 180 : 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = Math.random() * 34;
      positions[i * 3 + 1] = 0.35 + Math.random() * 2.5;
      positions[i * 3 + 2] = Math.random() * 28;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dustCanvas = document.createElement('canvas');
    dustCanvas.width = 32;
    dustCanvas.height = 32;
    const dCtx = dustCanvas.getContext('2d');
    if (dCtx) {
      const grad = dCtx.createRadialGradient(16, 16, 0, 16, 16, 15);
      grad.addColorStop(0, 'rgba(209, 250, 229, 0.9)');
      grad.addColorStop(0.45, 'rgba(167, 243, 208, 0.35)');
      grad.addColorStop(1, 'rgba(167, 243, 208, 0)');
      dCtx.fillStyle = grad;
      dCtx.fillRect(0, 0, 32, 32);
    }
    const dustTex = new THREE.CanvasTexture(dustCanvas);
    const mat = new THREE.PointsMaterial({
      color: 0xa7f3d0,
      map: dustTex,
      size: 0.038,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return new THREE.Points(geo, mat);
  }

  private hideLoadingSplash(): void {
    const loading = document.getElementById('loading');
    if (loading) loading.hidden = true;
  }

  private award(ids: string[]): void {
    for (const id of ids) {
      const def = unlockAchievement(id);
      if (!def) continue;
      this.hud.showMedal(def.name.toUpperCase(), 'ACHIEVEMENT', 'gold');
      this.hud.pushFeed(`ACHIEVEMENT: ${def.name.toUpperCase()}`, 'gold');
    }
  }

  private resetPlayerState(): void {
    this.badges = new ShiftAchievements();
    this.playerPos.copy(this.clinic.playerSpawn);
    this.playerVelXZ.set(0, 0);
    this.playerYaw = -0.35; // Face toward Reception, Bleacher wall-buy & Hallways Gate
    this.playerPitch = startPitch(window.innerWidth, window.innerHeight);
    this.playerVelY = 0;
    this.grounded = true;
    const stats = loadCareerStats();
    this.ownedArmory = new Set(stats.armoryUpgrades ?? []);
    const baseHp = DIFFICULTY_BALANCE[this.difficulty].baseMaxHp;
    this.maxHp = baseHp + (this.palId === 'lucien' ? 30 : 0) + (this.ownedArmory.has('titaniumScrubs') ? 25 : 0);
    this.hp = this.maxHp;
    this.timeSinceDamage = 99;
    this.copays = this.ownedArmory.has('expressTriage') ? 250 : 100;
    this.roundRepairCopays = 0;
    this.score = 0;
    this.kills = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.streakTimer = 0;
    this.round = 1;
    this.isSwarmRound = false;
    this.crateRoulette = null;
    this.crateRollsLeft = rollsBeforeCrateMoves(Math.random);
    this.crateArrivedRound = 1;
    this.bossEntranceTimer = 0;
    this.bossEntranceRound = 0;
    this.statusTimer = 0;
    this.applyBossLighting(0);
    this.hud.clearWave18();
    this.purgeCharge = 1.0;
    this.damageFlash = 0;
    this.damageAngleRad = null;
    this.mucusFlash = 0;
    this.isReloading = false;
    this.reloadAttempted = false;
    this.reloadSpilled = false;
    this.freshBottleTimer = 0;
    this.isFiring = false;
    this.clearAds();
    this.touchCrouching = false;
    this.touchSlideQueued = false;
    this.adsSnapTimer = 0;
    this.ownedPerks.clear();
    this.unlockedRooms.clear();
    this.instaKillTimer = 0;
    this.doubleCopaysTimer = 0;
    this.footstepTimer = 0;
    this.germAudioTimer = 2.0;
    this.powerups.clearAll();
    this.clinic.resetBarricades();
    this.clinic.resetSystems();
    this.decoyCount = this.ownedArmory.has('bioReserve') ? 3 : 2;
    this.eeSwitchesFlipped = 0;
    this.eeCompleted = false;
    this.clearTriageZone();
    this.multiKillCount = 0;
    this.multiKillTimer = 0;
    this.flashlightOn = true;
    this.flashlight.visible = true;
    this.heartbeatTimer = 0;
    this.selfRevives = 1;
    this.isDowned = false;
    this.bleedoutTimer = 0;
    this.reviveProgress = 0;
    this.reviveInvulnTimer = 0;
    this.touchReviving = false;
    this.exfilActive = false;
    this.exfilTimer = 0;
    this.exfilTriggeredRound = 0;
    this.cameraRoll = 0;
    this.wasGrounded = true;
    this.landDip = 0;
    this.hitInvulnTimer = 0;
    this.isMouseDragging = false;
    this.shockHitCounter = 0;
    this.modAudioCooldown = 0;
    this.meleeCooldown = 0;
    this.meleeSwingElapsed = -1;
    this.meleeHitUids.clear();
    this.meleeHitAny = false;
    this.meleeCamKick = 0;
    this.recoilPitchKick = 0;
    this.fovPunch = 0;
    this.isCrouching = false;
    this.crouchBlend = 0;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.crouchKeyLatch = false;
    this.touchCrouching = false;
    this.touchSlideQueued = false;
    this.slideViewBlend = 0;
    this.weaponHitCounts.clear();
    this.toxicTickTimer = 0;
    this.clearDecoy();
    this.clearScribeDrone();
    for (const inter of this.clinic.interactables) {
      if (inter.kind === 'perk') inter.used = false;
    }

    // Classic CoD Zombies Round 1: start with ONLY the starter bottle!
    this.weapons = [this.makeWeaponState('squirtBottle', 0)];
    this.activeWeaponIdx = 0;
    this.syncViewModel();
  }

  private makeWeaponState(id: string, tier: number): WeaponState {
    const def = getEffectiveEquipment(id, tier);
    return {
      id,
      tier,
      mag: def.capacity,
      reserve: def.reserve,
      maxMag: def.capacity,
      maxReserve: def.reserve,
    };
  }

  private syncViewModel(): void {
    const w = this.weapons[this.activeWeaponIdx];
    if (w) this.viewModel.setWeapon(w.id, w.tier, w.ammoMod);
  }

  private persistPrefs(): void {
    savePrefs(this.currentPrefs());
    this.appBridge?.changed();
  }

  private currentPrefs(): FpsPrefs {
    return {
      palId: this.palId,
      difficulty: this.difficulty,
      ultraQuality: this.ultraQuality,
      sensitivity: this.mouseSensitivity,
      autoFireEnabled: this.autoFireEnabled,
      aimAssistEnabled: this.aimAssistEnabled,
      muted: fpsAudio.isMuted(),
      hapticsEnabled: fpsHaptics.isEnabled(),
    };
  }

  /** The iPhone app's Settings sheet changed something (core/native.ts). */
  /** Difficulty or Pal picked in the app mid-shift: waits for the shift to end, so a run is scored as it was played. */
  private deferredRunSettings: Partial<Settings> = {};

  private applyDeferredRunSettings(): void {
    const changes = this.deferredRunSettings;
    this.deferredRunSettings = {};
    if (Object.keys(changes).length) this.applyAppSettings(changes);
  }

  private applyAppSettings(changes: Partial<Settings>): void {
    if (this.mode === 'playing' || this.mode === 'paused') {
      const { character, difficulty, ...now } = changes;
      if (character !== undefined) this.deferredRunSettings.character = character;
      if (difficulty !== undefined) this.deferredRunSettings.difficulty = difficulty;
      changes = now;
    }
    if (changes.sound !== undefined) fpsAudio.setMuted(!changes.sound);
    if (changes.autoAim !== undefined) this.aimAssistEnabled = changes.autoAim;
    if (changes.character !== undefined) this.palId = changes.character;
    if (changes.difficulty !== undefined) this.difficulty = changes.difficulty as typeof this.difficulty;
    if (changes.reducedMotion !== undefined && changes.reducedMotion !== this.hud.isReducedMotion()) this.hud.toggleReducedMotion();
    this.persistPrefs();
    this.hud.applySavedPrefs(this.currentPrefs());
  }

  private refreshTitleMeta(): void {
    const stats = loadCareerStats();
    const cp = loadShiftCheckpoint();
    this.hud.setTitleMeta(stats, cp ? cp.round : null);
  }

  private saveCurrentCheckpoint(): void {
    saveShiftCheckpoint({
      round: this.round,
      copays: this.copays,
      score: this.score,
      kills: this.kills,
      bestStreak: this.bestStreak,
      hp: Math.max(20, Math.round(this.hp)),
      maxHp: this.maxHp,
      palId: this.palId,
      difficulty: this.difficulty,
      weapons: this.weapons.map((w) => ({ ...w })),
      activeWeaponIdx: this.activeWeaponIdx,
      ownedPerks: Array.from(this.ownedPerks),
      unlockedRooms: Array.from(this.unlockedRooms),
      selfRevives: this.selfRevives,
      savedAt: Date.now(),
    });
  }

  private startNewShift(): void {
    fpsAudio.unlock();
    fpsHaptics.medium();
    clearShiftCheckpoint();
    this.enemies.clearAll();
    this.particles.clearAll();
    this.resetPlayerState();
    this.mode = 'playing';
    this.hud.setMode('playing');
    if (hasNativeHost()) postNativeMessage({ type: 'playing' });
    fpsAudio.setAmbienceActive(true);
    this.requestPointerLockSafe();
    this.startRound(1);
  }

  private resumeSavedShift(): void {
    const cp = loadShiftCheckpoint();
    if (!cp) {
      this.startNewShift();
      return;
    }
    fpsAudio.unlock();
    fpsHaptics.success();
    this.enemies.clearAll();
    this.particles.clearAll();
    this.palId = cp.palId;
    this.difficulty = cp.difficulty;
    this.resetPlayerState();

    this.round = cp.round;
    this.copays = cp.copays;
    this.score = cp.score;
    this.kills = cp.kills;
    this.bestStreak = cp.bestStreak;
    this.maxHp = cp.maxHp;
    this.hp = Math.min(this.maxHp, Math.max(30, cp.hp));
    if (typeof cp.selfRevives === 'number') this.selfRevives = cp.selfRevives;
    this.weapons = cp.weapons.map((w) => ({ ...w }));
    this.activeWeaponIdx = Math.min(this.weapons.length - 1, Math.max(0, cp.activeWeaponIdx));
    for (const perk of cp.ownedPerks) {
      this.ownedPerks.add(perk);
      for (const inter of this.clinic.interactables) {
        if (inter.kind === 'perk' && inter.perkId === perk) inter.used = true;
      }
    }
    for (const roomId of cp.unlockedRooms) {
      this.unlockedRooms.add(roomId);
      this.clinic.unlockRoom(roomId);
    }
    this.syncViewModel();
    this.mode = 'playing';
    this.hud.setMode('playing');
    if (hasNativeHost()) postNativeMessage({ type: 'playing' });
    fpsAudio.setAmbienceActive(true);
    this.requestPointerLockSafe();
    this.hud.pushFeed(`RESUMED SAVED SHIFT — ROUND ${this.round}`, 'gold');
    this.startRound(this.round);
  }

  private resumeShift(): void {
    fpsAudio.unlock();
    this.mode = 'playing';
    this.hud.setMode('playing');
    if (hasNativeHost()) postNativeMessage({ type: 'playing' });
    fpsAudio.setAmbienceActive(true);
    this.requestPointerLockSafe();
  }

  private pauseShift(): void {
    if (this.mode !== 'playing') return;
    this.saveCurrentCheckpoint();
    this.mode = 'paused';
    this.isFiring = false;
    this.clearAds();
    this.touchCrouching = false;
    this.touchSlideQueued = false;
    fpsAudio.setAmbienceActive(false);
    this.hud.setMode('paused');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  private quitToTitle(): void {
    if (document.pointerLockElement) document.exitPointerLock();
    fpsAudio.setAmbienceActive(false);
    this.enemies.clearAll();
    this.particles.clearAll();
    this.resetPlayerState();
    this.refreshTitleMeta();
    this.mode = 'title';
    this.applyDeferredRunSettings();
    this.hud.setMode('title');
    if (hasNativeHost()) postNativeMessage({ type: 'exit' });
    this.appBridge?.titleShown();
  }

  private requestPointerLockSafe(): void {
    if ('ontouchstart' in window) return;
    try {
      const res = this.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (res && typeof res.catch === 'function') res.catch(() => {});
    } catch {
      // Ignore if browser blocks pointer lock
    }
  }

  private startRound(roundNum: number): void {
    this.round = roundNum;
    this.award(this.badges.roundStarted(roundNum, this.difficulty));
    respawnCanistersForWave(this.canisters);
    this.roundRepairCopays = 0;
    if (roundNum >= 2) {
      this.decoyCount = Math.min(3, this.decoyCount + 1);
      this.saveCurrentCheckpoint();
    }
    if (!this.crateRoulette && roundNum - this.crateArrivedRound >= MED_CRATE_ROUNDS_PER_STAY) this.relocateMedCrate();
    const isBoss = roundNum % 5 === 0;
    const isSwarm = roundNum % 4 === 0 && !isBoss;
    this.isSwarmRound = isSwarm;
    if (isSwarm) {
      fpsAudio.playSwarmStart();
      fpsHaptics.heavy();
    } else {
      fpsAudio.playRoundStart(isBoss);
      if (isBoss) fpsHaptics.heavy();
    }

    const queue: string[] = [];
    if (isSwarm) {
      const swarmCount = 5 + roundNum;
      for (let i = 0; i < swarmCount; i++) {
        queue.push(i % 3 === 0 ? 'duo' : 'sprinter');
      }
      this.hud.showBanner('VIRAL SWARM', 'OUTBREAK ALERT — FREE MAX REFILL ON CLEAR', 3.2);
    } else {
      const baseCount = roundNum === 1 ? 6 : 5 + roundNum * 2;
      for (let i = 0; i < baseCount; i++) {
        const r = Math.random();
        if (roundNum === 1) {
          queue.push('basic');
        } else if (roundNum >= 5 && r < 0.14) queue.push('charger');
        else if (roundNum >= 4 && r < 0.28) queue.push('sporePod');
        else if (roundNum >= 3 && r < 0.44) queue.push('sneezer');
        else if (roundNum >= 2 && r < 0.6) queue.push('sprinter');
        else queue.push('basic');
      }
      if (roundNum >= 4 && !isBoss) {
        queue.push('chonk');
      }
      if (isBoss) {
        const bossCycle = Math.floor(roundNum / 5) % 4;
        if (bossCycle === 1) {
          queue.push('diamond');
          this.hud.showBanner(`ROUND ${roundNum}`, 'CRYSTAL THE PRACTICE MANAGER', 3.4);
          this.hud.pushAudioCue('boss', '[BOSS ALERT] Crystal the Practice Manager inbound');
        } else if (bossCycle === 2) {
          queue.push('fluH', 'fluN');
          this.hud.showBanner(`ROUND ${roundNum}`, 'INFLUENZA TWINS — H & N', 3.4);
          this.hud.pushAudioCue('boss', '[BOSS ALERT] Influenza Twins H & N inbound');
        } else if (bossCycle === 3) {
          queue.push('methicillin');
          this.hud.showBanner(`ROUND ${roundNum}`, 'METHICILLIN — GOLDEN MRSA', 3.4);
          this.hud.pushAudioCue('boss', '[BOSS ALERT] Methicillin Golden MRSA inbound');
        } else {
          queue.push('patientZero');
          this.hud.showBanner(`ROUND ${roundNum}`, 'PATIENT ZERO — OUTBREAK PRIME', 3.4);
          this.hud.pushAudioCue('boss', '[BOSS ALERT] Patient Zero inbound');
        }
      } else {
        this.hud.showBanner(`ROUND ${roundNum}`, resolveRoundBannerSubtitle(roundNum), 2.4);
        this.hud.pushAudioCue('round', `[HORN] Round ${roundNum} Starting`);
      }
    }

    this.pendingSpawns = queue;
    this.spawnTimer = roundNum === 1 ? 2.0 : isSwarm ? 0.85 : 1.1;
    this.betweenRoundTimer = 0;
    if (roundNum === 1) {
      const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      this.hud.pushFeed(
        isTouch
          ? 'LEFT STICK MOVE • DRAG SPRAY TO AIM • AUTO-FIRE ON'
          : 'WASD MOVE • MOUSE/ARROWS AIM • CLICK SPRAY • V WIPE • C SLIDE',
        'mint',
      );
    }

    this.clearTriageZone();
    this.multiKillCount = 0;
    this.multiKillTimer = 0;
    this.flashlightOn = true;
    this.flashlight.visible = true;
    this.heartbeatTimer = 0;
    if (roundNum >= 3 && roundNum % 3 === 0 && !isBoss) {
      this.spawnTriageZone();
    }
  }

  /** Raises the horizon and the crosshair together on portrait phones. Shots still follow the camera's direction. */
  private applyPortraitLens(w: number, h: number): void {
    const shift = portraitAimShift(w, h);
    if (shift > 0) this.camera.setViewOffset(w, h, 0, h * shift, w, h);
    else this.camera.clearViewOffset();
    document.documentElement.style.setProperty('--aim-y', `${((0.5 - shift) * 100).toFixed(2)}%`);
  }

  private bindInputs(): void {
    const handleResize = () => {
      const w = Math.max(1, Math.round(window.visualViewport?.width ?? window.innerWidth));
      const h = Math.max(1, Math.round(window.visualViewport?.height ?? window.innerHeight));
      this.camera.aspect = w / h;
      this.applyPortraitLens(w, h);
      this.viewModel.hipOffset = portraitHipOffset(w, h);
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      const dpr = this.renderer.getPixelRatio();
      this.cinemaPass.uniforms.uResolution.value.set(w * dpr, h * dpr);
    };
    window.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', () => setTimeout(handleResize, 180));

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (this.mode === 'playing') this.pauseShift();
        else if (this.mode === 'paused') this.resumeShift();
        return;
      }
      if (this.mode !== 'playing') return;

      this.keys.add(e.code);
      if (e.code === 'KeyR') this.startReload();
      if (e.code === 'KeyE') this.tryInteract();
      if (e.code === 'KeyF') this.trySinusPurge();
      if (e.code === 'KeyG') this.tryThrowDecoy();
      if (e.code === 'KeyV') this.tryMeleeWipe();
      if (e.code === 'KeyI') this.viewModel.triggerInspect();
      if (e.code === 'KeyT') {
        this.flashlightOn = !this.flashlightOn;
        this.flashlight.visible = this.flashlightOn;
        fpsAudio.playFlashlightClick();
        this.hud.pushFeed(this.flashlightOn ? 'FLASHLIGHT ON' : 'FLASHLIGHT OFF', 'mint');
      }
      if (e.code === 'KeyM') this.hud.toggleMinimap();
      if (e.code === 'KeyQ') this.swapWeapon((this.activeWeaponIdx + 1) % this.weapons.length);
      if (e.code.startsWith('Digit')) {
        const idx = parseInt(e.code.slice(5), 10) - 1;
        if (idx >= 0 && idx < this.weapons.length) this.swapWeapon(idx);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    this.renderer.domElement.addEventListener('mousedown', (e) => {
      if (this.mode !== 'playing') return;
      fpsAudio.unlock();
      if (!document.pointerLockElement && !('ontouchstart' in window)) {
        this.requestPointerLockSafe();
      }
      this.isMouseDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      if (e.button === 0) this.isFiring = true;
      if (e.button === 2) this.mouseAds = true;
    });

    window.addEventListener('mouseup', (e) => {
      this.isMouseDragging = false;
      if (e.button === 0) this.isFiring = false;
      if (e.button === 2) this.mouseAds = false;
    });

    this.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (this.mode !== 'playing') return;
      if (document.pointerLockElement === this.renderer.domElement) {
        this.applyLookDelta(e.movementX, e.movementY);
      } else if (this.isMouseDragging) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.applyLookDelta(dx * 1.35, dy * 1.35);
      }
    });

    window.addEventListener('wheel', (e) => {
      if (this.mode !== 'playing' || this.weapons.length < 2) return;
      const dir = e.deltaY > 0 ? 1 : -1;
      const next = (this.activeWeaponIdx + dir + this.weapons.length) % this.weapons.length;
      this.swapWeapon(next);
    }, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && this.mode === 'playing' && !('ontouchstart' in window)) {
        this.pauseShift();
      }
    });
  }

  private handleTouchAction(act: 'fireStart' | 'fireEnd' | 'adsToggle' | 'reload' | 'interact' | 'interactEnd' | 'purge' | 'swap' | 'decoy' | 'melee' | 'crouch'): void {
    fpsAudio.unlock();
    if (act === 'fireStart') this.isFiring = true;
    else if (act === 'fireEnd') this.isFiring = false;
    else if (act === 'adsToggle') {
      if (this.isDowned) return;
      this.touchAds = !this.touchAds;
      this.isAds = this.touchAds;
      if (this.touchAds) this.adsSnapTimer = 0.2;
    } else if (act === 'reload') this.startReload();
    else if (act === 'interact') {
      if (this.isDowned) this.touchReviving = true;
      else this.tryInteract();
    } else if (act === 'interactEnd') {
      this.touchReviving = false;
    }
    else if (act === 'purge') this.trySinusPurge();
    else if (act === 'decoy') this.tryThrowDecoy();
    else if (act === 'melee') { if (!this.isDowned) this.tryMeleeWipe(); }
    else if (act === 'swap') { if (!this.isDowned) this.swapWeapon((this.activeWeaponIdx + 1) % this.weapons.length); }
    else if (act === 'crouch') {
      if (this.isDowned) return;
      if (this.touchMove.sprinting && -this.touchMove.y > 0.2 && this.grounded && this.slideCooldown <= 0 && this.slideTimer <= 0 && !this.isAds) {
        this.touchSlideQueued = true;
        this.touchCrouching = false;
      } else {
        this.touchCrouching = !this.touchCrouching;
      }
    }
  }

  private applyLookDelta(dx: number, dy: number): void {
    const sens = 0.0022 * this.mouseSensitivity * (this.isAds ? 0.65 : 1.0);
    this.playerYaw -= dx * sens;
    this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - dy * sens, -1.25, 1.25);
    this.viewModel.addLookSway(dx, dy);
  }

  private swapWeapon(idx: number): void {
    if (idx === this.activeWeaponIdx || !this.weapons[idx]) return;
    this.activeWeaponIdx = idx;
    this.isReloading = false;
    this.reloadElapsed = 0;
    this.reloadAttempted = false;
    this.reloadSpilled = false;
    this.syncViewModel();
  }

  private startReload(): void {
    const w = this.weapons[this.activeWeaponIdx];
    if (!w) return;
    if (this.isReloading) {
      this.tryActiveReload();
      return;
    }
    const def = getEffectiveEquipment(w.id, w.tier);
    if (def.rechargePerSecond) return;
    if (w.mag >= w.maxMag || w.reserve <= 0) return;

    this.isReloading = true;
    this.reloadElapsed = 0;
    this.reloadAttempted = false;
    this.reloadSpilled = false;
    const palRefillMult = this.palId === 'kaya' ? 0.8 : 1.0;
    const perkRefillMult = this.ownedPerks.has('speedScrub') ? 0.5 : 1.0;
    this.reloadDuration = Math.max(0.32, (def.refillMs / 1000) * palRefillMult * perkRefillMult);
    fpsAudio.playReload();
    fpsHaptics.light();
  }

  private tryActiveReload(): void {
    const w = this.weapons[this.activeWeaponIdx];
    if (!w || !this.isReloading) return;
    const progress = this.reloadDuration > 0 ? Math.min(1, this.reloadElapsed / this.reloadDuration) : 0;
    const outcome = evaluateActiveReloadTap(progress, this.reloadAttempted);
    if (outcome === 'ignored') return;
    this.reloadAttempted = true;
    if (outcome === 'perfect') {
      const needed = w.maxMag - w.mag;
      const taken = Math.min(needed, w.reserve);
      w.mag += taken;
      w.reserve -= taken;
      this.isReloading = false;
      this.reloadElapsed = 0;
      this.reloadSpilled = false;
      this.freshBottleTimer = FRESH_BOTTLE_DURATION_SEC;
      fpsAudio.playPowerUp(false);
      fpsHaptics.success();
      this.fovPunch = Math.min(4.0, this.fovPunch + 1.4);
      this.hud.showMedal('PERFECT POUR!', 'FRESH BOTTLE +25% DMG (5s)', 'mint');
      this.hud.pushFeed('PERFECT POUR! FRESH BOTTLE +25% DMG', 'mint');
      this.award(['perfectPour']);
      this.hud.pushAudioCue('reloadPerfect');
    } else {
      this.reloadSpilled = true;
      this.reloadDuration += SPILLED_PENALTY_SEC;
      this.cameraShake = Math.max(this.cameraShake, 0.08);
      fpsAudio.playReload();
      fpsHaptics.light();
      this.hud.pushFeed('SPILLED! REFILL DELAYED', 'crimson');
      this.hud.pushAudioCue('reloadSpill');
    }
  }

  private isDailyShift(id: DailyShiftId): boolean {
    return this.dailyShiftEnabled && this.todaysShift.id === id;
  }

  private getScoreMult(): number {
    if (this.isDailyShift('fluSeason')) return 1.25;
    if (this.isDailyShift('shortStaffed')) return 1.5;
    return 1.0;
  }

  private tryMeleeWipe(): void {
    if (this.mode !== 'playing' || this.meleeCooldown > 0) return;
    this.meleeCooldown = MELEE_COOLDOWN_SEC;
    this.meleeSwingElapsed = 0;
    this.meleeHitUids.clear();
    this.meleeHitAny = false;
    this.viewModel.triggerMeleeSlash();
    this.meleeCamKick = 1;
    this.cameraShake = Math.max(this.cameraShake, 0.05);
    this.fovPunch = Math.max(this.fovPunch, 1.6);
    fpsAudio.playMeleeWipe(false);
    fpsHaptics.light();
  }

  private updateMeleeSwing(dt: number): void {
    if (this.meleeSwingElapsed < 0) return;
    if (this.mode !== 'playing') {
      this.meleeSwingElapsed = -1;
      return;
    }
    this.meleeSwingElapsed += dt;
    const progress = this.meleeSwingElapsed / MELEE_SWING_SEC;
    if (isMeleeStrikeActive(progress)) {
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).setY(0).normalize();
      const cosCone = Math.cos((55 * Math.PI) / 180);
      const dmg = 65 * (this.isDailyShift('fullMoon') ? 2.0 : 1.0);

      for (let i = this.enemies.enemies.length - 1; i >= 0; i--) {
        const g = this.enemies.enemies[i];
        if (!g.alive || this.meleeHitUids.has(g.uid)) continue;
        const dx = g.position.x - this.playerPos.x;
        const dz = g.position.z - this.playerPos.z;
        const dist = Math.hypot(dx, dz);
        const vertDelta = Math.abs(g.position.y - (this.playerPos.y - PLAYER_EYE_HEIGHT));
        if (dist > 2.45 + g.radius || vertDelta > 1.8) continue;
        const dir = dist > 0.01 ? new THREE.Vector3(dx / dist, 0, dz / dist) : forward.clone();
        if (dist > 0.5 && forward.dot(dir) < cosCone) continue;
        const checkX = g.breachState !== 'chasing' && g.window ? g.window.insidePos.x : g.position.x;
        const checkZ = g.breachState !== 'chasing' && g.window ? g.window.insidePos.z : g.position.z;
        if (!hasLineOfSightXZ(this.playerPos.x, this.playerPos.z, checkX, checkZ, this.clinic.colliders)) continue;

        this.meleeHitUids.add(g.uid);
        if (!this.meleeHitAny) {
          this.meleeHitAny = true;
          fpsAudio.playMeleeWipe(true);
          fpsHaptics.heavy();
        }
        const hitPos = new THREE.Vector3(g.position.x, g.position.y + g.hitHeight * 0.6, g.position.z);
        const res = this.enemies.damageGerm(
          g,
          dmg * this.getBossMult(g),
          'melee',
          dir,
          240,
          true,
          this.elapsed,
          false,
        );
        this.particles.spawnBurst(hitPos, 0x7fffd4, 6, 0.3);
        // A crisp sideways spatter of sanitiser off the swipe, toward the left as the arm sweeps
        const sweep = new THREE.Vector3(-1, 0.25, 0).applyQuaternion(this.camera.quaternion);
        this.particles.spawnMist(hitPos, sweep, 0xe6fffa, 0.9, 1.8);
        this.cameraShake = Math.max(this.cameraShake, 0.11);
        this.onHitFeedback(res.killed, false, hitPos, res.dealt, res.blocked);
        if (res.killed) this.handleGermKilled(g, false, true);
      }
    }
    if (progress >= 1) {
      this.meleeSwingElapsed = -1;
      this.meleeHitUids.clear();
    }
  }

  private trySinusPurge(): void {
    if (this.purgeCharge < 1.0) return;
    this.purgeCharge = 0;
    fpsAudio.playSinusPurge();
    fpsHaptics.heavy();
    this.cameraShake = 0.26;
    this.particles.spawnShockwave(this.playerPos, 0x38bdf8, 8.5, 0.45);

    const nowSec = this.elapsed;
    let affected = 0;
    for (let i = this.enemies.enemies.length - 1; i >= 0; i--) {
      const g = this.enemies.enemies[i];
      if (!g.alive) continue;
      const delta = new THREE.Vector3(g.position.x - this.playerPos.x, 0, g.position.z - this.playerPos.z);
      const dist = delta.length();
      if (dist <= 8.5) {
        affected++;
        const dir = dist > 0.01 ? delta.divideScalar(dist) : new THREE.Vector3(0, 0, 1);
        if (g.def.armor) g.flippedUntil = nowSec + g.def.armor.flipMs / 1000;
        const bossMult = this.palId === 'ken' && g.def.boss ? 1.25 : 1.0;
        const res = this.enemies.damageGerm(g, 38 * bossMult, 'purge', dir, 180, true, nowSec, false);
        if (g.def.id === 'methicillin' && g.adaptedWeaponId) {
          g.adaptedWeaponId = null;
          if (g.mrsaShieldMesh) g.mrsaShieldMesh.visible = false;
        }
        this.spawnDamageNumAt(new THREE.Vector3(g.position.x, g.position.y + g.hitHeight * 0.72, g.position.z), res.dealt, res.killed, false, res.blocked);
        if (res.killed) this.handleGermKilled(g, false);
      }
    }
    this.hud.pushFeed(affected > 0 ? `SINUS PURGE BLASTED ${affected} HOSTILES` : 'SINUS PURGE DEPLOYED', 'mint');
    if (affected >= 5) this.award(['honk']);
  }

  private getNearestInteractable(): Interactable | null {
    if (this.isDowned) return null;
    let best: Interactable | null = null;
    let bestDist = Infinity;
    for (const inter of this.clinic.interactables) {
      if ((inter.kind === 'door' || inter.kind === 'perk' || inter.kind === 'powerSwitch' || inter.kind === 'eeSwitch') && inter.used) continue;
      if (inter.kind === 'perk' && inter.perkId && this.ownedPerks.has(inter.perkId)) continue;
      if (inter.kind === 'barricade' && inter.barricade && inter.barricade.planks >= inter.barricade.maxPlanks) continue;
      if (inter.kind === 'exfilRadio' && (!isExfilRoundEligible(this.round, this.exfilActive) || this.exfilTriggeredRound === this.round)) continue;
      const d = this.playerPos.distanceTo(inter.position);
      if (d <= inter.radius && d < bestDist) {
        best = inter;
        bestDist = d;
      }
    }
    return best;
  }

  private requiresMainPower(kind: Interactable['kind']): boolean {
    return kind === 'perk' || kind === 'compounder' || kind === 'trap' || kind === 'scribeStation' || kind === 'eeSwitch' || kind === 'chemBench';
  }

  private getInteractDisplay(inter: Interactable): { label: string; cost: number } | null {
    if (inter.kind === 'barricade' && inter.barricade) {
      const reward = this.roundRepairCopays < 60 ? ' (+$10)' : '';
      return {
        label: `REBUILD BARRICADE [${inter.barricade.planks}/${inter.barricade.maxPlanks}]${reward}`,
        cost: 0,
      };
    }
    if (this.requiresMainPower(inter.kind) && !this.clinic.isPowerOn()) {
      return { label: 'REQUIRES MAIN POWER (SUPPLY CLOSET)', cost: 0 };
    }
    if (inter.kind === 'trap' && inter.trap) {
      if (inter.trap.activeTimer > 0) return { label: `${inter.trap.label} ACTIVE (${Math.ceil(inter.trap.activeTimer)}s)`, cost: 0 };
      if (inter.trap.cooldownTimer > 0) return { label: `RECHARGING (${Math.ceil(inter.trap.cooldownTimer)}s)`, cost: 0 };
      return { label: inter.label, cost: inter.cost };
    }
    if (inter.kind === 'scribeStation' && this.scribeDrone) {
      return { label: `SCRIBE DRONE ACTIVE (${Math.ceil(this.scribeDrone.timer)}s)`, cost: 0 };
    }
    if (inter.kind === 'exfilRadio') {
      return { label: `CALL AMBULANCE EXFIL (RD ${this.round})`, cost: 0 };
    }
    if (inter.kind === 'epiStation') {
      if (this.selfRevives >= MAX_SELF_REVIVES) {
        return { label: `EPI-REVIVE FULL (${this.selfRevives}/${MAX_SELF_REVIVES})`, cost: 0 };
      }
      return { label: inter.label, cost: SELF_REVIVE_COST };
    }
    if (inter.kind === 'chemBench') {
      const active = this.weapons[this.activeWeaponIdx];
      const nextMod = AMMO_MODS[nextAmmoMod(active?.ammoMod)];
      return { label: `APPLY ${nextMod.label}`, cost: AMMO_MOD_COST };
    }
    if (inter.kind === 'wallBuy' && inter.weaponId) {
      const owned = this.weapons.find((w) => w.id === inter.weaponId);
      if (owned) {
        return { label: `REFILL ${inter.label.replace('BUY ', '')} AMMO`, cost: Math.round(inter.cost * 0.5) };
      }
      return { label: inter.label, cost: inter.cost };
    }
    if (inter.kind === 'compounder') {
      const active = this.weapons[this.activeWeaponIdx];
      if (!active || active.tier >= 2) return null;
      return { label: inter.label, cost: active.tier === 0 ? 500 : 1000 };
    }
    const costMult = this.isDailyShift('shortStaffed') && (inter.kind === 'door' || inter.kind === 'crate') ? 1.4 : 1.0;
    return { label: inter.label, cost: Math.round(inter.cost * costMult) };
  }

  private tryInteract(): void {
    const inter = this.getNearestInteractable();
    if (!inter) return;

    // Free action: Barricade Repair (+$10 Copays per plank up to $60/round!)
    if (inter.kind === 'barricade' && inter.barricade) {
      const win = inter.barricade;
      if (win.planks >= win.maxPlanks) return;
      win.plankMeshes[win.planks].visible = true;
      win.planks++;
      fpsAudio.playBoardRepair();
      fpsHaptics.light();
      if (this.roundRepairCopays < 60) {
        const gain = 10 * (this.doubleCopaysTimer > 0 ? 2 : 1);
        this.roundRepairCopays += 10;
        this.copays += gain;
        this.score += gain;
        this.hud.popCopays(gain);
      }
      return;
    }

    if (inter.kind === 'powerSwitch') {
      this.clinic.setPowerOn(true);
      fpsAudio.playPowerOn();
      fpsHaptics.success();
      this.particles.spawnShockwave(inter.position, 0x38bdf8, 8.0, 0.45);
      this.hud.showBanner('MAIN POWER RESTORED', 'PERKS, COMPOUNDER & CLINIC TRAPS ONLINE', 3.0);
      this.hud.pushFeed('MAIN CLINIC POWER ONLINE!', 'gold');
      return;
    }

    if (this.requiresMainPower(inter.kind) && !this.clinic.isPowerOn()) {
      this.hud.pushFeed('TURN ON MAIN POWER IN SUPPLY CLOSET FIRST', 'crimson');
      return;
    }

    if (inter.kind === 'eeSwitch') {
      inter.used = true;
      const led = inter.mesh.getObjectByName('eeLed') as THREE.Mesh | undefined;
      if (led) {
        const m = led.material as THREE.MeshStandardMaterial;
        m.color.setHex(0x22c55e);
        m.emissive.setHex(0x22c55e);
      }
      this.eeSwitchesFlipped++;
      fpsAudio.playEasterEggSwitch(this.eeSwitchesFlipped);
      fpsHaptics.success();
      if (this.eeSwitchesFlipped >= 3 && !this.eeCompleted) {
        this.eeCompleted = true;
        this.copays += 1000;
        this.score += 2000;
        this.hud.popCopays(1000);
        for (const pid of ['vitaminJug', 'speedScrub', 'doubleDose', 'statShot'] as PerkId[]) {
          if (!this.ownedPerks.has(pid)) {
            this.ownedPerks.add(pid);
            if (pid === 'vitaminJug') { this.maxHp += 60; this.hp = this.maxHp; }
          }
        }
        const ionizer = this.makeWeaponState('ionizer9000', 2);
        const existingIon = this.weapons.findIndex((w) => w.id === 'ionizer9000');
        if (existingIon !== -1) {
          this.weapons[existingIon] = ionizer;
          this.activeWeaponIdx = existingIon;
        } else if (this.weapons.length < 2) {
          this.weapons.push(ionizer);
          this.activeWeaponIdx = this.weapons.length - 1;
        } else {
          this.weapons[this.activeWeaponIdx] = ionizer;
        }
        this.syncViewModel();
        this.particles.spawnShockwave(this.playerPos, 0xe879f9, 14, 0.65);
        this.hud.showBanner('PROTOCOL OMEGA', 'ALL PERKS + IONIZER 9000-X + $1,000 COPAYS!', 4.0);
        this.hud.pushFeed('PROTOCOL OMEGA: IONIZER 9000-X UNLOCKED!', 'gold');
      } else {
        this.hud.showBanner(`LOCKDOWN SWITCH ${this.eeSwitchesFlipped}/3`, 'FIND ALL 3 SWITCHES TO TRIGGER PROTOCOL OMEGA', 2.4);
        this.hud.pushFeed(`LOCKDOWN OVERRIDE ${this.eeSwitchesFlipped}/3`, 'gold');
      }
      return;
    }

    if (inter.kind === 'trap' && inter.trap) {
      if (inter.trap.activeTimer > 0 || inter.trap.cooldownTimer > 0) {
        this.hud.pushFeed('TRAP RECHARGING', 'crimson');
        return;
      }
    }

    if (inter.kind === 'scribeStation' && this.scribeDrone) {
      this.hud.pushFeed('AI SCRIBE DRONE ALREADY ACTIVE', 'mint');
      return;
    }

    if (inter.kind === 'crate' && this.crateRoulette) {
      this.hud.pushFeed('MED-CRATE ROLLING...', 'gold');
      return;
    }

    if (inter.kind === 'exfilRadio') {
      if (!isExfilRoundEligible(this.round, this.exfilActive) || this.exfilTriggeredRound === this.round) return;
      this.activateExfil();
      return;
    }

    if (inter.kind === 'epiStation' && this.selfRevives >= MAX_SELF_REVIVES) {
      this.hud.pushFeed(`EPI-REVIVE FULL (${MAX_SELF_REVIVES}/${MAX_SELF_REVIVES})`, 'mint');
      return;
    }

    const display = this.getInteractDisplay(inter);
    if (!display) {
      this.hud.pushFeed('ALREADY PRESCRIPTION STRENGTH', 'gold');
      return;
    }

    const cost = display.cost;
    if (this.copays < cost) {
      this.hud.pushFeed(`NEED $${cost} COPAYS`, 'crimson');
      return;
    }

    this.copays -= cost;
    this.hud.popCopays(-cost);

    if (inter.kind === 'trap' && inter.trap) {
      this.clinic.activateTrap(inter.id);
      fpsAudio.playTrapActivate();
      fpsHaptics.medium();
      this.hud.showBanner(inter.trap.label, 'STERILIZATION FIELD ACTIVE (10s)', 2.2);
      this.hud.pushFeed(`ACTIVATED ${inter.trap.label}`, 'mint');
      if (inter.id === 'trap_xray') this.award(['radiology']);
      return;
    }

    if (inter.kind === 'scribeStation') {
      this.spawnScribeDrone();
      fpsAudio.playPowerUp(false);
      fpsHaptics.success();
      this.hud.showBanner('AI SCRIBE DRONE', 'AUTO-SANITIZING HOSTILES FOR 45s', 2.4);
      this.hud.pushFeed('DEPLOYED AI SCRIBE DRONE', 'mint');
      return;
    }

    if (inter.kind === 'epiStation') {
      this.selfRevives = Math.min(MAX_SELF_REVIVES, this.selfRevives + 1);
      fpsAudio.playPowerUp(false);
      fpsHaptics.success();
      this.hud.showBanner('EPI-REVIVE ACQUIRED', `SELF-REVIVES: ${this.selfRevives}/${MAX_SELF_REVIVES}`, 2.2);
      this.hud.pushFeed(`EPI-REVIVE +1 (${this.selfRevives}/${MAX_SELF_REVIVES})`, 'mint');
      return;
    }

    if (inter.kind === 'chemBench') {
      const active = this.weapons[this.activeWeaponIdx];
      if (!active) return;
      const nextId = nextAmmoMod(active.ammoMod);
      active.ammoMod = nextId;
      this.viewModel.setAmmoMod(nextId);
      const meta = AMMO_MODS[nextId];
      fpsAudio.playAmmoModProc(nextId);
      fpsHaptics.success();
      this.hud.showBanner(`AMMO MOD: ${meta.label}`, meta.subtitle, 2.5);
      this.hud.pushFeed(`EQUIPPED ${meta.label}`, 'mint');
      return;
    }

    // Wall-Buy Weapon or Half-Price Ammo Refill
    if (inter.kind === 'wallBuy' && inter.weaponId) {
      fpsAudio.playWallBuy();
      fpsHaptics.medium();
      const existingIdx = this.weapons.findIndex((w) => w.id === inter.weaponId);
      if (existingIdx !== -1) {
        const w = this.weapons[existingIdx];
        w.mag = w.maxMag;
        w.reserve = w.maxReserve;
        this.hud.pushFeed('WALL AMMO REFILLED', 'mint');
        return;
      }
      const newW = this.makeWeaponState(inter.weaponId, 0);
      if (this.weapons.length < 2) {
        this.weapons.push(newW);
        this.activeWeaponIdx = this.weapons.length - 1;
      } else {
        this.weapons[this.activeWeaponIdx] = newW;
      }
      this.syncViewModel();
      const def = getEffectiveEquipment(inter.weaponId, 0);
      this.hud.showBanner(def.name.toUpperCase(), 'WALL WEAPON PURCHASED', 2.0);
      return;
    }

    if (inter.kind === 'perk' && inter.perkId) {
      this.ownedPerks.add(inter.perkId);
      this.award(['snackBreak']);
      inter.used = true;
      fpsAudio.playPerkJingle();
      fpsHaptics.success();
      const meta = PERK_META[inter.perkId];
      if (inter.perkId === 'vitaminJug') {
        this.maxHp += 60;
        this.hp = this.maxHp;
      }
      this.hud.showBanner(meta.title, meta.sub, 2.6);
      this.hud.pushFeed(`PERK ACTIVATED: ${meta.title}`, 'gold');
      this.hud.pushAudioCue('perk', `[CHIME] Perk Activated: ${meta.title}`);
      return;
    }

    if (inter.kind === 'crate') {
      const pick = pickCrateWeapon(new Set(this.weapons.map((w) => w.id)), Math.random);
      this.clinic.medCrate.startRoll(pick);
      fpsAudio.playCrateRoll();
      fpsHaptics.medium();
      this.crateRollsLeft--;
      this.crateRoulette = { timer: MED_CRATE_ROLL_SEC, finalWeaponId: pick, cratePos: inter.position.clone() };
      return;
    }

    fpsAudio.playDoorUnlock();
    fpsHaptics.medium();

    if (inter.kind === 'door' && inter.opensRoom) {
      this.unlockedRooms.add(inter.opensRoom);
      if (inter.opensRoom === 'upstairs') this.award(['upstairs']);
      this.clinic.unlockRoom(inter.opensRoom);
      this.hud.showBanner(inter.label.replace('OPEN ', ''), 'WING UNLOCKED', 2.2);
      this.hud.pushFeed(`UNLOCKED ${inter.label.replace('OPEN ', '')}`, 'gold');
      return;
    }

    if (inter.kind === 'supplyCart') {
      for (const w of this.weapons) {
        w.mag = w.maxMag;
        w.reserve = w.maxReserve;
      }
      this.hud.pushFeed('ALL DISINFECTANTS REFILLED', 'mint');
      return;
    }

    const active = this.weapons[this.activeWeaponIdx];
    if (inter.kind === 'compounder' && active) {
      active.tier = Math.min(2, active.tier + 1);
      if (active.tier === 2) this.award(['rxStrength']);
      const upgraded = getEffectiveEquipment(active.id, active.tier);
      active.maxMag = upgraded.capacity;
      active.maxReserve = upgraded.reserve;
      active.mag = upgraded.capacity;
      active.reserve = upgraded.reserve;
      this.syncViewModel();
      const papName = getPackAPunchName(active.id, active.tier);
      this.particles.spawnShockwave(inter.position, 0xe879f9, 5.5, 0.4);
      this.hud.showBanner(papName, 'COMPOUNDING COMPLETE', 2.6);
      this.hud.pushFeed(`COMPOUNDED: ${papName}`, 'gold');
    }
  }

  private applyAmmoModOnHit(mod: AmmoModId | undefined, germ: Germ3D, hitPos: THREE.Vector3): void {
    if (!mod) return;
    if (mod === 'cryo') {
      germ.slowUntil = Math.max(germ.slowUntil, this.elapsed + 2.5);
      germ.slowFactor = Math.min(germ.slowFactor, 0.65);
      germ.cryoUntil = Math.max(germ.cryoUntil, this.elapsed + 2.5);
      this.particles.spawnBurst(hitPos, 0x38bdf8, 6, 0.25);
      if (this.modAudioCooldown <= 0) {
        fpsAudio.playAmmoModProc('cryo');
        this.modAudioCooldown = 0.25;
      }
    } else if (mod === 'burn') {
      germ.burnUntil = Math.max(germ.burnUntil, this.elapsed + 3.0);
      germ.burnDps = 14;
      this.particles.spawnBurst(hitPos, 0xf59e0b, 6, 0.25);
      if (this.modAudioCooldown <= 0) {
        fpsAudio.playAmmoModProc('burn');
        this.modAudioCooldown = 0.25;
      }
    } else if (mod === 'shock') {
      this.shockHitCounter++;
      if (!shouldProcShockChain(this.shockHitCounter)) return;
      fpsAudio.playAmmoModProc('shock');
      const originPt = new THREE.Vector3(germ.position.x, germ.position.y + germ.hitHeight * 0.58, germ.position.z);
      let chained = 0;
      for (let i = this.enemies.enemies.length - 1; i >= 0 && chained < 2; i--) {
        const candidate = this.enemies.enemies[i];
        if (!candidate.alive || candidate.uid === germ.uid) continue;
        if (candidate.position.distanceTo(germ.position) <= 3.5) {
          chained++;
          const cPt = new THREE.Vector3(candidate.position.x, candidate.position.y + candidate.hitHeight * 0.58, candidate.position.z);
          this.particles.spawnBeam(originPt, cPt, 0x22d3ee, 0.032, 0.16);
          candidate.stunUntil = Math.max(candidate.stunUntil, this.elapsed + 0.6);
          const dir = cPt.clone().sub(originPt).setY(0).normalize();
          const res = this.enemies.damageGerm(candidate, 22, 'shock', dir, 60, true, this.elapsed, false);
          this.onHitFeedback(res.killed, false, cPt, res.dealt, res.blocked);
          if (res.killed) this.handleGermKilled(candidate, false);
        }
      }
    }
  }

  private getBossMult(germ: Germ3D, isCrit = false): number {
    if (this.instaKillTimer > 0) return germ.def.boss ? 3.0 : 999;
    const palBoss = this.palId === 'ken' && germ.def.boss ? 1.25 : 1.0;
    const doubleDose = this.ownedPerks.has('doubleDose') ? 1.35 : 1.0;
    const armoryDmg = this.ownedArmory.has('pressurizedNozzle') ? 1.2 : 1.0;
    const statCrit = isCrit && this.ownedPerks.has('statShot') ? 1.3 : 1.0;
    const freshBottle = getFreshBottleDamageMult(this.freshBottleTimer);
    return palBoss * doubleDose * armoryDmg * statCrit * freshBottle;
  }

  private clearAds(): void {
    this.isAds = false;
    this.mouseAds = false;
    this.touchAds = false;
    this.gamepadAds = false;
  }

  /** A shot hits a canister only if no wall or germ is in front of it. */
  private shootCanister(forward: THREE.Vector3, rangeM: number): void {
    const origin = this.camera.position;
    const horizLen = Math.hypot(forward.x, forward.z);
    const wall = horizLen > 1e-4
      ? raycastCollidersXZ(origin.x, origin.z, forward.x, forward.z, rangeM * horizLen, this.clinic.colliders)
      : null;
    const germ = this.findGermsInRay(origin, forward, rangeM, 0.4, 1)[0];
    // Furniture colliders can wrap a canister's edge, so allow one radius past the wall hit.
    const maxDist = Math.min(rangeM, wall ? wall.dist / horizLen + 0.6 : rangeM, germ?.dist ?? rangeM);
    const target = pickCanisterTarget(
      this.canisters,
      { ox: origin.x, oy: origin.y, oz: origin.z, dx: forward.x, dy: forward.y, dz: forward.z },
      maxDist,
    );
    if (target) this.strikeCanister(target.canister);
  }

  private strikeCanister(canister: CanisterRuntime): void {
    const result = applyCanisterHit(canister);
    if (result === 'hiss') {
      fpsAudio.playCanisterHiss();
      this.hud.flashHitmarker('hit');
      this.hud.pushFeed('CANISTER LEAKING - HIT IT AGAIN!', 'gold');
    } else if (result === 'detonate') {
      this.detonateCanister(canister);
    }
  }

  private detonateCanister(source: CanisterRuntime): void {
    const { spec } = source;
    const floorY = spec.y;
    const center = new THREE.Vector3(spec.x, floorY + spec.height * 0.5, spec.z);
    const color = spec.kind === 'cryo' ? 0x7dd3fc : 0xfb923c;
    this.particles.spawnShockwave(center, color, spec.blastRadius, 0.4);
    this.particles.spawnFlashLight(center, color, 9, 12, 0.3);
    this.particles.spawnBurst(center, color, 26, 0.9);
    this.particles.spawnSplatter(new THREE.Vector3(spec.x, floorY, spec.z), 0x1c1917, 1.9);
    fpsAudio.playSpatialExplosion(center, true);
    fpsHaptics.heavy();
    this.cameraShake = Math.max(this.cameraShake, spec.shakeAmount);

    for (let i = this.enemies.enemies.length - 1; i >= 0; i--) {
      const g = this.enemies.enemies[i];
      if (!g.alive) continue;
      const dmg = computeRadialBlastFalloff(Math.hypot(g.position.x - spec.x, g.position.z - spec.z), spec.blastRadius, spec.blastDamage);
      if (dmg <= 0 || Math.abs(g.position.y - floorY) > 2) continue;
      if (spec.cryoSlowDurationSec > 0) {
        g.slowUntil = Math.max(g.slowUntil, this.elapsed + spec.cryoSlowDurationSec);
        g.slowFactor = Math.min(g.slowFactor, spec.cryoSlowFactor);
      }
      const dir = g.position.clone().sub(center).setY(0).normalize();
      const res = this.enemies.damageGerm(g, dmg, 'canister', dir, 30, true, this.elapsed, false);
      const at = new THREE.Vector3(g.position.x, g.position.y + g.hitHeight * 0.6, g.position.z);
      this.spawnDamageNumAt(at, res.dealt, res.killed, false, res.blocked);
      if (res.killed) this.handleGermKilled(g, false);
    }

    for (const other of blastCanisters(this.canisters, source)) {
      if (other.state === 'detonated') this.detonateCanister(other);
    }
  }

  private fireActiveWeapon(): void {
    const w = this.weapons[this.activeWeaponIdx];
    if (!w || this.isReloading) return;
    const def = getEffectiveEquipment(w.id, w.tier);

    if (w.mag < def.costPerShot) {
      if (!def.rechargePerSecond && w.reserve > 0) this.startReload();
      return;
    }

    w.mag = Math.max(0, w.mag - def.costPerShot);
    const rofMult = this.ownedPerks.has('doubleDose') ? 0.72 : 1.0;
    this.fireCooldown = (def.fireIntervalMs / 1000) * rofMult;
    this.viewModel.triggerRecoil(w.id);
    this.cameraShake = Math.max(this.cameraShake, w.id === 'bleachSoaker' ? 0.045 : 0.028);
    this.recoilPitchKick = Math.min(0.055, this.recoilPitchKick + (w.id === 'bleachSoaker' || w.id === 'gelLauncher' ? 0.018 : 0.0085));
    this.fovPunch = Math.min(4.0, this.fovPunch + (w.id === 'arcRailgun' ? 3.0 : w.id === 'bleachSoaker' || w.id === 'ionizer9000' ? 1.8 : 0.9));
    fpsAudio.playWeaponFire(w.id, w.tier);
    fpsHaptics.light(85);

    const muzzle = this.viewModel.getMuzzleWorldPosition();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const shellSpec = getSpentShellSpec(w.id, w.tier);
    if (shellSpec) {
      const rightDir = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
      const ejectOrigin = this.viewModel.getEjectionPortWorldPosition();
      const ejectFloorY = this.clinic.getFloorHeightAt(ejectOrigin.x, ejectOrigin.z);
      this.particles.spawnSpentShell(ejectOrigin, rightDir, forward, shellSpec, ejectFloorY);
    }
    const rangeM = Math.max(10, def.range * PX_TO_M * 2.3);
    // Lobbed gel hits canisters where it lands (handleProjectileImpact), not instantly.
    if (w.id !== 'gelLauncher') this.shootCanister(forward, w.id === 'defib' ? 10 : rangeM);
    const clipRayToWall = (maxR: number, impactCol: number, softImpact = false): THREE.Vector3 => {
      const horizLen = Math.hypot(forward.x, forward.z);
      const hit = horizLen > 1e-4
        ? raycastCollidersXZ(this.camera.position.x, this.camera.position.z, forward.x, forward.z, maxR * horizLen, this.clinic.colliders)
        : null;
      const t3d = hit ? Math.min(maxR, hit.dist / horizLen) : maxR;
      const endPt = this.camera.position.clone().addScaledVector(forward, t3d);
      if (hit && endPt.y >= -0.2 && endPt.y <= 3.3 + this.clinic.getFloorHeightAt(endPt.x, endPt.z)) {
        this.particles.spawnWallImpact(endPt, new THREE.Vector3(hit.nx, 0.15, hit.nz), impactCol, softImpact);
      }
      return endPt;
    };

    if (w.id === 'gelLauncher') {
      const vel = forward.clone().multiplyScalar(17);
      vel.y += 4.2;
      this.particles.spawnProjectile(
        {
          pos: muzzle.clone(),
          vel,
          isFriendly: true,
          damage: def.damage * 1.4,
          blastRadius: 3.4,
          puddleRadius: 2.8,
          puddleMs: 4200,
          puddleDps: 18,
          puddleSlow: 0.42,
          ammoMod: w.ammoMod,
        },
        0x22d3ee,
        0.16,
      );
      return;
    }

    if (w.id === 'defib') {
      const hits = this.findGermsInRay(this.camera.position, forward, 10, 0.85, 1);
      if (hits.length > 0) {
        let prevPos = muzzle.clone();
        const visited = new Set<number>();
        let current: Germ3D | null = hits[0].germ;
        let dmg = def.damage * 1.3;
        for (let jump = 0; jump < 5 && current; jump++) {
          visited.add(current.uid);
          const center = new THREE.Vector3(current.position.x, current.hitHeight * 0.58, current.position.z);
          this.particles.spawnBeam(prevPos, center, 0x38bdf8, 0.045, 0.18);
          this.particles.spawnBurst(center, 0x7dd3fc, 8, 0.35);
          this.applyAmmoModOnHit(w.ammoMod, current, center);
          current.stunUntil = this.elapsed + 0.55;
          const res = this.enemies.damageGerm(
            current,
            dmg * this.getBossMult(current),
            w.id,
            forward,
            def.knockback,
            true,
            this.elapsed,
            false,
          );
          this.onHitFeedback(res.killed, res.crit, center, res.dealt, res.blocked);
          if (res.killed) this.handleGermKilled(current, res.crit);

          prevPos = center;
          dmg *= 0.85;
          let nextBest: Germ3D | null = null;
          let nextDist = 6.5;
          for (const candidate of this.enemies.enemies) {
            if (!candidate.alive || visited.has(candidate.uid)) continue;
            const d = candidate.position.distanceTo(current.position);
            if (d < nextDist) {
              nextDist = d;
              nextBest = candidate;
            }
          }
          current = nextBest;
        }
      } else {
        this.particles.spawnBeam(muzzle, clipRayToWall(6.5, 0x38bdf8), 0x38bdf8, 0.035, 0.14);
      }
      return;
    }

    if (w.id === 'arcRailgun') {
      this.fireArcRailgun(w, def.damage, def.knockback, rangeM, muzzle, forward, clipRayToWall(rangeM, 0xa855f7));
      return;
    }

    if (w.id === 'ionizer9000') {
      const hits = this.findGermsInRay(this.camera.position, forward, rangeM, 0.55, 1);
      const primaryPoint = hits.length > 0
        ? hits[0].point
        : clipRayToWall(rangeM, 0xe879f9);
      this.particles.spawnBeam(muzzle, primaryPoint, 0xe879f9, 0.045, 0.14);
      this.particles.spawnBeam(muzzle, primaryPoint, 0x22d3ee, 0.02, 0.12);

      if (hits.length > 0) {
        const primary = hits[0].germ;
        const arcTargets: Array<{ germ: Germ3D; point: THREE.Vector3; isCrit: boolean }> = [
          { germ: primary, point: hits[0].point, isCrit: hits[0].isCrit },
        ];
        const center = new THREE.Vector3(primary.position.x, primary.position.y + primary.hitHeight * 0.58, primary.position.z);
        for (const candidate of this.enemies.enemies) {
          if (!candidate.alive || candidate.uid === primary.uid || arcTargets.length >= 4) continue;
          if (candidate.position.distanceTo(primary.position) <= 3.8) {
            const cPt = new THREE.Vector3(candidate.position.x, candidate.position.y + candidate.hitHeight * 0.58, candidate.position.z);
            this.particles.spawnBeam(center, cPt, 0x22d3ee, 0.028, 0.15);
            arcTargets.push({ germ: candidate, point: cPt, isCrit: false });
          }
        }
        this.particles.spawnShockwave(primary.position, 0xe879f9, 3.8, 0.25);

        for (const t of arcTargets) {
          if (t.germ.def.id === 'methicillin' && t.germ.adaptedWeaponId) {
            t.germ.adaptedWeaponId = null;
            if (t.germ.mrsaShieldMesh) t.germ.mrsaShieldMesh.visible = false;
          }
          const res = this.enemies.damageGerm(
            t.germ,
            def.damage * 3.2 * this.getBossMult(t.germ, t.isCrit),
            w.id,
            forward,
            def.knockback,
            true,
            this.elapsed,
            t.isCrit,
          );
          this.particles.spawnBurst(t.point, 0xf0abfc, 8, 0.3);
          this.applyAmmoModOnHit(w.ammoMod, t.germ, t.point);
          this.onHitFeedback(res.killed, res.crit, t.point, res.dealt, res.blocked);
          if (res.killed) this.handleGermKilled(t.germ, res.crit);
        }
      }
      return;
    }

    if (w.id === 'uvWand') {
      const maxTargets = (def.pierce ?? 3) + 1;
      const hits = this.findGermsInRay(this.camera.position, forward, rangeM, 0.42, maxTargets);
      const beamEnd = hits.length > 0
        ? hits[hits.length - 1].point
        : clipRayToWall(rangeM, w.tier >= 2 ? 0xf0abfc : 0xa855f7);
      this.particles.spawnBeam(muzzle, beamEnd, w.tier >= 2 ? 0xf0abfc : 0xa855f7, 0.038, 0.11);

      for (const h of hits) {
        const eff = def.effectiveness[h.germ.def.tag] ?? 1;
        const res = this.enemies.damageGerm(
          h.germ,
          def.damage * eff * 1.45 * this.getBossMult(h.germ, h.isCrit),
          w.id,
          forward,
          def.knockback,
          true,
          this.elapsed,
          h.isCrit,
        );
        this.particles.spawnBurst(h.point, 0xc084fc, 6, 0.25);
        this.applyAmmoModOnHit(w.ammoMod, h.germ, h.point);
        this.onHitFeedback(res.killed, res.crit, h.point, res.dealt, res.blocked);
        if (res.killed) this.handleGermKilled(h.germ, res.crit);
      }
      return;
    }

    // Pressurized Sprayers (Squirt Bottle, Bleach Soaker, Lysol Fogger) — punchy visible tracer + mist!
    const spreadRad = ((def.spreadDeg * Math.PI) / 180) * computeEffectiveSpreadMult(this.isAds, this.isCrouching);
    const streamCol = w.tier >= 2 ? 0xe879f9 : w.ammoMod ? AMMO_MODS[w.ammoMod].color : w.tier === 1 ? 0x38bdf8 : def.color;
    // The hand trigger sprayer throws a fine aerosol, not a pressurised stream of glowing puffs
    const handMist = w.id === 'squirtBottle';
    if (!handMist) {
      this.particles.spawnSpray(
        muzzle,
        forward,
        streamCol,
        Math.max(4, Math.min(10, def.mistPuffs)),
        w.id === 'bleachSoaker' ? 24 : w.id === 'lysolFogger' ? 12 : 18,
        spreadRad * 0.5,
        w.id === 'lysolFogger' ? 0.34 : 0.18,
      );
    }

    const coneRadius = w.id === 'lysolFogger' ? 1.45 : w.id === 'bleachSoaker' ? 0.52 : 0.64;
    const maxHits = w.id === 'lysolFogger' ? 5 : (def.pierce ?? 0) + 1;
    const hits = this.findGermsInRay(this.camera.position, forward, rangeM, coneRadius, maxHits);

    const tracerEnd = hits.length > 0
      ? hits[0].point
      : clipRayToWall(Math.min(rangeM, 14), streamCol, handMist);
    if (handMist) {
      // Aim the mist from the nozzle at the point under the crosshair, so it converges where the shot lands
      const aimDir = tracerEnd.clone().sub(muzzle);
      const aimDist = aimDir.length();
      if (aimDist > 0.05) aimDir.divideScalar(aimDist);
      else aimDir.copy(forward);
      this.particles.spawnMist(muzzle, aimDir, streamCol, 1, Math.min(3.6, Math.max(1.6, aimDist * 0.55)));
      this.particles.spawnBeam(muzzle, tracerEnd, streamCol, 0.0045, 0.05, 0.16);
    } else {
      this.particles.spawnBeam(muzzle, tracerEnd, streamCol, w.id === 'bleachSoaker' ? 0.022 : 0.015, 0.055);
    }

    const starterBoost = getStarterWeaponBoost(w.id, this.round);
    for (const h of hits) {
      const eff = def.effectiveness[h.germ.def.tag] ?? 1;
      const pelletMult = Math.max(1, def.dropletsPerShot * 0.72);
      this.trackBossWeaponHit(h.germ, w.id);
      const res = this.enemies.damageGerm(
        h.germ,
        def.damage * pelletMult * eff * starterBoost * this.getBossMult(h.germ, h.isCrit),
        w.id,
        forward,
        def.knockback,
        false,
        this.elapsed,
        h.isCrit,
      );
      if (def.slow && !res.killed) {
        h.germ.slowUntil = Math.max(h.germ.slowUntil, this.elapsed + def.slow.ms / 1000);
        h.germ.slowFactor = Math.min(h.germ.slowFactor, def.slow.factor);
      }
      if (h.germ.def.id === 'diamond' && h.germ.tractorActiveTimer > 0) {
        h.germ.tractorDamageTaken += res.dealt;
        if (h.germ.tractorDamageTaken >= 35) {
          h.germ.tractorActiveTimer = 0;
          this.hud.pushFeed('MANDATORY MEETING INTERRUPTED!', 'mint');
        }
      }
      this.particles.spawnBurst(h.point, res.blocked ? 0xf59e0b : streamCol, res.blocked ? 4 : handMist ? 4 : 8, handMist ? 0.2 : 0.28);
      if (!res.blocked && (w.ammoMod === 'shock' || (!res.killed && h.germ.alive))) {
        this.applyAmmoModOnHit(w.ammoMod, h.germ, h.point);
      }
      this.onHitFeedback(res.killed, res.crit, h.point, res.dealt, res.blocked);
      if (res.killed) this.handleGermKilled(h.germ, res.crit);
    }
  }

  private findGermsInRay(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    extraRadius: number,
    maxTargets: number,
  ): Array<{ germ: Germ3D; dist: number; point: THREE.Vector3; isCrit: boolean }> {
    const results: Array<{ germ: Germ3D; dist: number; point: THREE.Vector3; isCrit: boolean }> = [];
    for (const g of this.enemies.enemies) {
      if (!g.alive) continue;
      // Check against enemy vertical capsule (head at ~0.82*hitHeight, torso at ~0.52*hitHeight)
      const center = new THREE.Vector3(g.position.x, g.position.y + g.hitHeight * 0.62, g.position.z);
      const toCenter = center.clone().sub(origin);
      const proj = toCenter.dot(dir);
      if (proj < 0.2 || proj > maxDist) continue;
      const closest = origin.clone().addScaledVector(dir, proj);
      const horizDist = Math.hypot(closest.x - g.position.x, closest.z - g.position.z);
      const inVert = closest.y >= g.position.y + 0.05 && closest.y <= g.position.y + g.hitHeight + 0.22;
      const hitRad = g.radius + extraRadius;

      if (inVert && horizDist <= hitRad) {
        // Allow shooting germs breaching through a window!
        const checkX = g.breachState !== 'chasing' && g.window ? g.window.insidePos.x : g.position.x;
        const checkZ = g.breachState !== 'chasing' && g.window ? g.window.insidePos.z : g.position.z;
        if (hasLineOfSightXZ(origin.x, origin.z, checkX, checkZ, this.clinic.colliders)) {
          const isCrit = closest.y >= g.position.y + g.hitHeight * 0.72;
          results.push({ germ: g, dist: proj, point: closest, isCrit });
        }
      }
    }
    results.sort((a, b) => a.dist - b.dist);
    return results.slice(0, maxTargets);
  }

  private spawnDamageNumAt(worldPos: THREE.Vector3, amount: number, killed: boolean, crit: boolean, blocked: boolean): void {
    if (amount <= 0 && !blocked) return;
    this.projVec.copy(worldPos).project(this.camera);
    if (this.projVec.z >= 1.0) return;
    const w = window.visualViewport?.width ?? window.innerWidth;
    const h = window.visualViewport?.height ?? window.innerHeight;
    const sx = (this.projVec.x * 0.5 + 0.5) * w;
    const sy = (-this.projVec.y * 0.5 + 0.5) * h;
    this.hud.spawnDamageNumber(sx, sy, amount, resolveHitFeedbackKind(killed, crit, blocked).dmgKind);
  }

  private onHitFeedback(killed: boolean, crit: boolean, hitPos?: THREE.Vector3, dealt = 0, blocked = false): void {
    fpsAudio.playHitmarker(killed, crit);
    if (killed) fpsHaptics.medium();
    this.hud.flashHitmarker(resolveHitFeedbackKind(killed, crit, blocked).hitmarker);
    if (hitPos) this.spawnDamageNumAt(hitPos, dealt, killed, crit, blocked);

    // Classic CoD Zombies +$10 Copays per non-lethal hit!
    if (!killed && !blocked && dealt > 0) {
      const hitGain = 10 * (this.doubleCopaysTimer > 0 ? 2 : 1);
      this.copays += hitGain;
      this.score += hitGain;
      this.hud.popCopays(hitGain);
    }
  }

  /** Moves the Med-Crate to another unlocked room and restarts its stay. */
  private relocateMedCrate(): void {
    this.crateRollsLeft = rollsBeforeCrateMoves(Math.random);
    this.crateArrivedRound = this.round;
    const from = this.clinic.medCrate.siteIndex;
    const next = pickNextCrateSite(from, this.clinic.unlockedRooms, Math.random);
    if (next === from) return;
    const old = MED_CRATE_SITES[from];
    this.particles.spawnShockwave(new THREE.Vector3(old.x, old.baseY + 0.1, old.z), 0xfde047, 3.2, 0.4);
    this.clinic.medCrate.moveTo(next);
    this.statusTimer = 0;
    this.hud.pushFeed(`MED-CRATE MOVED TO ${MED_CRATE_SITES[next].label}`, 'gold');
  }

  private tryStartBossEntrance(germId: string): void {
    const plate = getBossPlate(germId);
    if (!plate || this.bossEntranceRound === this.round) return;
    this.bossEntranceRound = this.round;
    this.bossEntranceTimer = BOSS_PLATE_SEC;
    this.hud.showBossPlate(plate.name, plate.title);
    fpsAudio.playBossAlarm();
    fpsHaptics.heavy();
  }

  private updateBossEntrance(dt: number): void {
    if (this.bossEntranceTimer <= 0) return;
    this.bossEntranceTimer = Math.max(0, this.bossEntranceTimer - dt);
    const elapsed = BOSS_PLATE_SEC - this.bossEntranceTimer;
    this.applyBossLighting(elapsed < BOSS_ENTRANCE_SEC ? bossEntranceLevel(elapsed) : 0);
    if (this.bossEntranceTimer <= 0) this.hud.hideBossPlate();
  }

  private applyBossLighting(level: number): void {
    const eff = scaleFlashOpacity(level, this.hud.isReducedMotion());
    this.hemi.color.lerpColors(this.hemiBase, this.hemiBoss, eff);
    this.renderer.toneMappingExposure = getGraphicsPreset(this.ultraQuality).exposure * (1 - 0.42 * eff);
    this.hud.setBossDip(eff);
  }

  /** Refreshes the Central Hall monitor four times a second. */
  private updateClinicStatus(dt: number, bossAlive: boolean): void {
    this.statusTimer -= dt;
    if (this.statusTimer > 0) return;
    this.statusTimer = 0.25;
    const site = MED_CRATE_SITES[this.clinic.medCrate.siteIndex];
    this.clinic.statusMonitor.render(
      buildClinicStatus({
        crateLabel: site.label,
        crateOpen: this.clinic.unlockedRooms.has(site.roomId),
        powerOn: this.clinic.isPowerOn(),
        traps: this.clinic.traps,
        round: this.round,
        germsLeft: this.enemies.enemies.filter((g) => g.alive).length + this.pendingSpawns.length,
        swarm: this.isSwarmRound,
        bossAlive,
      }),
    );
  }

  /** One violet line through every germ in its path; each vaporized germ arcs to its neighbours. */
  private fireArcRailgun(w: WeaponState, damage: number, knockback: number, rangeM: number, muzzle: THREE.Vector3, forward: THREE.Vector3, wallPoint: THREE.Vector3): void {
    const hits = this.findGermsInRay(this.camera.position, forward, rangeM, 0.4, ARC_RAILGUN_MAX_PIERCE);
    const wallDist = wallPoint.distanceTo(this.camera.position);
    // findGermsInRay already drops germs behind solid walls. A hit past wallPoint is one seen over low cover or through a window.
    const last = hits[hits.length - 1];
    const end = last && last.dist > wallDist ? last.point : wallPoint;
    this.particles.spawnBeam(muzzle, end, 0x8b2cf5, 0.075, 0.5);
    this.particles.spawnBeam(muzzle, end, 0xe9d5ff, 0.028, 0.42);

    const visited = new Set(hits.map((h) => h.germ.uid));
    const strike = (germ: Germ3D, point: THREE.Vector3, amount: number, crit: boolean): boolean => {
      const res = this.enemies.damageGerm(germ, amount * this.getBossMult(germ, crit), w.id, forward, knockback, true, this.elapsed, crit);
      this.applyAmmoModOnHit(w.ammoMod, germ, point);
      this.onHitFeedback(res.killed, res.crit, point, res.dealt, res.blocked);
      if (res.killed) {
        this.particles.spawnBurst(point, 0xc4b5fd, 12, 0.42);
        this.handleGermKilled(germ, res.crit);
      }
      return res.killed;
    };

    const vaporized: THREE.Vector3[] = [];
    for (const h of hits) if (strike(h.germ, h.point, damage, h.isCrit)) vaporized.push(h.point.clone());
    if (vaporized.length > 0) {
      const at = vaporized[0];
      this.particles.spawnShockwave(new THREE.Vector3(at.x, this.clinic.getFloorHeightAt(at.x, at.z) + 0.06, at.z), 0xa855f7, 2.2, 0.3);
    }

    let arcsLeft = ARC_CHAIN_MAX;
    for (const from of vaporized) {
      if (arcsLeft <= 0) break;
      const near = this.enemies.enemies
        .filter((g) => g.alive && hasLineOfSightXZ(from.x, from.z, g.position.x, g.position.z, this.clinic.colliders))
        .map((g) => ({ uid: g.uid, germ: g, x: g.position.x, y: g.position.y + g.hitHeight * 0.58, z: g.position.z }));
      for (const t of selectArcTargets(from, near, visited, Math.min(ARC_CHAIN_PER_KILL, arcsLeft))) {
        visited.add(t.uid);
        arcsLeft--;
        const to = new THREE.Vector3(t.x, t.y, t.z);
        this.particles.spawnBeam(from, to, 0xc084fc, 0.03, 0.24);
        strike(t.germ, to, damage * ARC_CHAIN_DAMAGE_MULT, false);
      }
    }
  }

  private handleGermKilled(germ: Germ3D, wasHeadshot = false, wasMelee = false): void {
    const held = this.weapons.find((w) => w.id === germ.lastHitBy);
    const killer = held ? getPackAPunchName(held.id, held.tier) : HAZARD_NAMES[germ.lastHitBy] ?? 'CLINIC HAZARD';
    this.hud.pushKill(killer, germ.def.name.toUpperCase(), wasHeadshot, this.elapsed);
    this.particles.spawnMicrobeGibs(
      new THREE.Vector3(germ.position.x, germ.position.y + germ.hitHeight * 0.5, germ.position.z),
      germ.def.color,
      wasHeadshot || wasMelee ? 8 : 5,
      germ.position.y,
    );
    this.kills++;
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.award(this.badges.kill({ germId: germ.def.id, boss: Boolean(germ.def.boss), streak: this.streak, palId: this.palId }));
    this.streakTimer = 4.2;
    this.fovPunch = Math.min(4.5, this.fovPunch + (wasMelee ? 2.4 : 1.4));

    this.multiKillCount++;
    this.multiKillTimer = 2.8;
    if (this.multiKillCount >= 2) {
      const medal = this.multiKillCount === 2
        ? { label: 'DOUBLE STERILIZE', bonus: 50 }
        : this.multiKillCount === 3
          ? { label: 'TRIPLE CLEAN', bonus: 100 }
          : this.multiKillCount === 4
            ? { label: 'QUAD QUARANTINE', bonus: 150 }
            : { label: 'CODE BLUE RAMPAGE', bonus: 250 };
      this.score += medal.bonus;
      fpsAudio.playMedalChime(this.multiKillCount);
      this.hud.pushFeed(`${medal.label} +${medal.bonus} PTS`, 'gold');
      this.hud.showMedal(medal.label, `+${medal.bonus} PTS`, 'gold');
    }

    const doubleMult = (this.doubleCopaysTimer > 0 ? 2 : 1) * (this.isDailyShift('fluSeason') ? 1.25 : 1);
    const baseKillCopays = germ.def.boss ? 250 : wasMelee ? 130 : wasHeadshot ? 100 : 60;
    const earnedCopays = Math.round(baseKillCopays * doubleMult);
    this.score += Math.round(earnedCopays * this.getScoreMult());
    this.copays += earnedCopays;
    this.hud.popCopays(earnedCopays);
    const purgeGain = 0.085 * (this.ownedPerks.has('statShot') ? 2.0 : 1.0);
    this.purgeCharge = Math.min(1, this.purgeCharge + purgeGain);

    if (germ.def.boss) {
      this.hud.pushFeed(`ELIMINATED ${germ.def.name.toUpperCase()} +$${earnedCopays}`, 'gold');
      if (this.multiKillCount < 2) this.hud.showMedal('BOSS STERILIZED', germ.def.name.toUpperCase(), 'violet');
    } else if (wasMelee) {
      this.hud.pushFeed(`SANITIZING WIPE KILL +$${earnedCopays}`, 'gold');
      if (this.multiKillCount < 2) this.hud.showMedal('SANITIZING WIPE', `+$${earnedCopays} COPAYS`, 'mint');
    } else if (wasHeadshot) {
      this.hud.pushFeed(`HEADSHOT +$${earnedCopays}`, 'gold');
      if (this.multiKillCount < 2) this.hud.showMedal('CRITICAL HEADSHOT', `+$${earnedCopays} COPAYS`, 'crimson');
    } else if (this.streak === 5 || this.streak === 10 || this.streak % 15 === 0) {
      this.hud.pushFeed(`SANITATION STREAK ×${this.streak}!`, 'gold');
    }

    // Only drop power-ups inside the clinic (not outside windows)
    if (germ.breachState === 'chasing') {
      const dropped = this.powerups.maybeSpawnDrop(germ.position, Boolean(germ.def.boss));
      if (dropped) fpsAudio.playSpatialPowerUpSpawn(dropped.position);
    }

    const center = new THREE.Vector3(germ.position.x, germ.position.y + germ.hitHeight * 0.55, germ.position.z);
    this.particles.spawnBurst(center, germ.def.color, germ.def.boss ? 36 : 16, germ.def.boss ? 1.0 : 0.48);
    if (germ.breachState === 'chasing') {
      this.particles.spawnSplatter(germ.position, germ.def.color, germ.def.boss ? 1.9 : Math.max(0.7, germ.radius * 2.0));
    }

    if (germ.def.splitInto && germ.breachState === 'chasing') {
      const hpScale = (1 + (this.round - 1) * 0.12) * DIFFICULTY_BALANCE[this.difficulty].germHpMult;
      for (let i = 0; i < germ.def.splitInto.count; i++) {
        const ang = (i / germ.def.splitInto.count) * Math.PI * 2;
        const sx = germ.position.x + Math.cos(ang) * 0.8;
        const sz = germ.position.z + Math.sin(ang) * 0.8;
        const spawnPos = new THREE.Vector3(sx, this.clinic.getFloorHeightAt(sx, sz), sz);
        this.enemies.spawn(germ.def.splitInto.id, spawnPos, hpScale, null);
      }
    }

    this.enemies.removeGerm(germ);
  }

  private handleProjectileImpact(proj: LobProjectile): void {
    fpsAudio.playSpatialExplosion(proj.pos, proj.isFriendly);
    if (proj.isFriendly) {
      this.particles.spawnShockwave(proj.pos, 0x22d3ee, proj.blastRadius, 0.32);
      for (const c of this.canisters) {
        if (Math.hypot(c.spec.x - proj.pos.x, c.spec.z - proj.pos.z) <= 1.4 && Math.abs(c.spec.y - proj.pos.y) <= 2) {
          this.strikeCanister(c);
        }
      }
      this.particles.spawnBurst(proj.pos, 0x67e8f9, 16, 0.6);
      this.particles.spawnPuddle(
        proj.pos,
        proj.puddleRadius,
        0x22d3ee,
        proj.puddleMs / 1000,
        true,
        proj.puddleDps,
        proj.puddleSlow,
      );
      for (let i = this.enemies.enemies.length - 1; i >= 0; i--) {
        const g = this.enemies.enemies[i];
        if (!g.alive) continue;
        const d = g.position.distanceTo(new THREE.Vector3(proj.pos.x, 0, proj.pos.z));
        if (d <= proj.blastRadius + g.radius) {
          const dir = g.position.clone().sub(proj.pos).setY(0).normalize();
          const res = this.enemies.damageGerm(
            g,
            proj.damage * this.getBossMult(g),
            'gelLauncher',
            dir,
            80,
            false,
            this.elapsed,
            false,
          );
          const hitPt = new THREE.Vector3(g.position.x, g.position.y + g.hitHeight * 0.65, g.position.z);
          if (!res.blocked && (proj.ammoMod === 'shock' || (!res.killed && g.alive))) {
            this.applyAmmoModOnHit(proj.ammoMod, g, hitPt);
          }
          this.onHitFeedback(res.killed, false, hitPt, res.dealt, res.blocked);
          if (res.killed) this.handleGermKilled(g, false);
        }
      }
    } else {
      this.particles.spawnBurst(proj.pos, 0x84cc16, 12, 0.45);
      this.particles.spawnPuddle(
        proj.pos,
        proj.puddleRadius,
        0x84cc16,
        proj.puddleMs / 1000,
        false,
        0,
        proj.puddleSlow,
      );
      const dx = this.playerPos.x - proj.pos.x;
      const dz = this.playerPos.z - proj.pos.z;
      if (dx * dx + dz * dz <= (proj.blastRadius + 0.6) * (proj.blastRadius + 0.6)) {
        this.applyPlayerDamage(proj.damage, 'Slipped in a Sneezer mucus blast.', true, proj.pos);
      }
    }
  }

  private computeRelativeAngle(worldTarget: THREE.Vector3): number {
    const dx = worldTarget.x - this.playerPos.x;
    const dz = worldTarget.z - this.playerPos.z;
    const fx = -Math.sin(this.playerYaw);
    const fz = -Math.cos(this.playerYaw);
    const rx = Math.cos(this.playerYaw);
    const rz = -Math.sin(this.playerYaw);
    const forwardDot = dx * fx + dz * fz;
    const rightDot = dx * rx + dz * rz;
    return Math.atan2(rightDot, forwardDot);
  }

  private activateExfil(): void {
    this.exfilActive = true;
    this.exfilTimer = EXFIL_DURATION_SEC;
    this.exfilTriggeredRound = this.round;
    if (!this.unlockedRooms.has('ambulanceBay')) {
      this.unlockedRooms.add('ambulanceBay');
      this.clinic.unlockRoom('ambulanceBay');
    }
    this.clinic.setExfilBeaconActive(true);
    const extraCount = 8 + Math.min(8, this.round);
    for (let i = 0; i < extraCount; i++) {
      this.pendingSpawns.push(EXFIL_GERM_POOL[i % EXFIL_GERM_POOL.length]);
    }
    fpsAudio.playExfilRadio();
    fpsHaptics.success();
    this.hud.showBanner('AMBULANCE EXFIL ACTIVE', 'CLEAR HOSTILES & REACH AMBULANCE BAY!', 3.2);
    this.hud.pushAudioCue('exfil');
    this.hud.pushFeed('EMS DISPATCHED — REACH AMBULANCE BAY!', 'gold');
  }

  private finishShift(exfilSuccess: boolean): void {
    this.mode = 'gameover';
    this.isFiring = false;
    this.bossEntranceTimer = 0;
    this.applyBossLighting(0);
    this.hud.clearWave18();
    this.clearAds();
    this.isDowned = false;
    this.touchReviving = false;
    this.exfilActive = false;
    this.clinic.setExfilBeaconActive(false);
    fpsAudio.setAmbienceActive(false);
    fpsAudio.updateMusic(0, 'off');
    clearShiftCheckpoint();
    const cmeEarned = computeShiftCmeCredits(this.round, this.kills, exfilSuccess);
    const rec = recordShiftStats(this.round, this.score, this.kills, this.bestStreak, cmeEarned, exfilSuccess, this.difficulty);
    if (hasNativeHost()) {
      postNativeMessage({
        type: 'fpsGameOver',
        round: this.round,
        score: this.score,
        kills: this.kills,
        cmeEarned,
        totalCme: rec.stats.cmeCredits,
        difficulty: this.difficulty,
      });
    }
    this.award(this.badges.shiftEnded(exfilSuccess, this.dailyShiftEnabled));
    // New bests and unlocks go to Game Center
    this.appBridge?.changed();
    if (document.pointerLockElement) document.exitPointerLock();
    const summaryNote = exfilSuccess
      ? `Cleanly extracted from EugeneLand Urgent Care after Round ${this.round}!`
      : this.lastDeathNote;
    this.hud.showGameOver(summaryNote, this.round, this.kills, this.score, this.bestStreak, {
      isNewBestScore: rec.isNewBestScore,
      isNewBestRound: rec.isNewBestRound,
      bestRound: rec.stats.bestRound,
      bestScore: rec.stats.bestScore,
      cmeEarned,
      totalCme: rec.stats.cmeCredits,
      difficulty: this.difficulty,
      palName: PAL_NAMES[this.palId] ?? 'Eugene',
      mode: this.isDailyShift('fluSeason') ? 'fluSeason' : 'standard',
      exfilSuccess,
    });
    // A difficulty or Pal picked mid-shift takes over now, so a restart uses it
    this.applyDeferredRunSettings();
  }

  private applyPlayerDamage(dmg: number, note: string, isSneeze: boolean, fromPos?: THREE.Vector3): void {
    if (this.mode !== 'playing' || this.reviveInvulnTimer > 0 || this.isDowned) return;
    if (this.hitInvulnTimer > 0 && !isSneeze) return;
    const scaledDmg = dmg * DIFFICULTY_BALANCE[this.difficulty].germDmgMult * getEarlyRoundDmgMult(this.round);
    this.hp = Math.max(0, this.hp - scaledDmg);
    this.badges.hurt();
    this.hitInvulnTimer = PLAYER_HIT_IFRAMES_SEC;
    this.timeSinceDamage = 0;
    this.lastDeathNote = note;
    this.damageFlash = Math.min(1, this.damageFlash + 0.78);
    if (fromPos) this.damageAngleRad = this.computeRelativeAngle(fromPos);
    if (isSneeze) this.mucusFlash = Math.min(1, this.mucusFlash + 0.85);
    this.cameraShake = Math.min(0.3, this.cameraShake + 0.16);
    fpsAudio.playPlayerDamage();
    fpsHaptics.heavy();
    if (this.hp > 0 && this.hp <= this.maxHp * 0.3) {
      this.hud.pushAudioCue('lowHealth');
    }

    if (this.hp <= 0) {
      if (this.selfRevives > 0) {
        this.isDowned = true;
        this.bleedoutTimer = LAST_STAND_BLEEDOUT_SEC;
        this.reviveProgress = 0;
        this.touchReviving = false;
        this.hp = 1;
        this.slideTimer = 0;
        this.isCrouching = false;
        this.clearAds();
        this.isFiring = false;
        if (this.activeWeaponIdx !== 0 && this.weapons.length > 0) {
          this.swapWeapon(0);
        }
        fpsAudio.playDowned();
        this.hud.showBanner('LAST STAND', 'HOLD [E] / REVIVE TO INJECT EPI-PEN!', 3.0);
        this.hud.pushFeed('DOWNED! HOLD [E] FOR EPI-REVIVE!', 'crimson');
        return;
      }
      this.finishShift(false);
    }
  }

  private pollGamepad(dt: number): { moveX: number; moveZ: number; sprint: boolean; crouch: boolean; interactHeld: boolean } {
    const pads = navigator.getGamepads?.();
    const gp = pads?.[0];
    if (!gp) this.gamepadAds = false;
    if (!gp) return { moveX: 0, moveZ: 0, sprint: false, crouch: false, interactHeld: false };

    const dead = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
    const lx = dead(gp.axes[0] ?? 0);
    const ly = dead(gp.axes[1] ?? 0);
    const rx = dead(gp.axes[2] ?? 0);
    const ry = dead(gp.axes[3] ?? 0);

    if (rx !== 0 || ry !== 0) this.applyLookDelta(rx * dt * 850, ry * dt * 650);
    this.isFiring = (gp.buttons[7]?.value ?? 0) > 0.3 || this.isFiring;
    this.gamepadAds = (gp.buttons[6]?.value ?? 0) > 0.3;
    const interactHeld = Boolean(gp.buttons[2]?.pressed);
    if (interactHeld && !this.isDowned) this.tryInteract();
    if (gp.buttons[5]?.pressed) this.trySinusPurge();
    return {
      moveX: lx,
      moveZ: ly,
      sprint: Boolean(gp.buttons[10]?.pressed),
      crouch: Boolean(gp.buttons[1]?.pressed),
      interactHeld,
    };
  }

  private handlePowerUpCollected(kind: PowerUpKind, pos: THREE.Vector3): void {
    const meta = POWERUP_META[kind];
    this.hud.pushAudioCue('powerup', `[DROP] ${meta.label} Collected`);
    fpsAudio.playPowerUp(kind === 'nuke');
    if (kind === 'nuke') fpsHaptics.heavy();
    else fpsHaptics.success();
    this.particles.spawnShockwave(pos, meta.color, kind === 'nuke' ? 22 : 5.5, kind === 'nuke' ? 0.65 : 0.35);
    this.hud.showBanner(meta.label, meta.subtitle, 2.3);
    this.hud.pushFeed(`POWER-UP: ${meta.label}`, 'gold');

    if (kind === 'maxRefill') {
      for (const w of this.weapons) {
        w.mag = w.maxMag;
        w.reserve = w.maxReserve;
      }
      this.isReloading = false;
      this.reloadAttempted = false;
      this.reloadSpilled = false;
    } else if (kind === 'instaKill') {
      this.instaKillTimer = meta.durationSec;
    } else if (kind === 'doubleCopays') {
      this.doubleCopaysTimer = meta.durationSec;
    } else if (kind === 'fullPurge') {
      this.purgeCharge = 1.0;
      this.hp = Math.min(this.maxHp, this.hp + 40);
    } else if (kind === 'carpenter') {
      this.clinic.resetBarricades();
      fpsAudio.playBoardRepair();
      const bonus = 200 * (this.doubleCopaysTimer > 0 ? 2 : 1);
      this.copays += bonus;
      this.score += bonus;
      this.hud.popCopays(bonus);
    } else if (kind === 'nuke') {
      this.cameraShake = 0.32;
      const bonus = 400 * (this.doubleCopaysTimer > 0 ? 2 : 1);
      this.copays += bonus;
      this.score += bonus * 2;
      this.hud.popCopays(bonus);
      for (let i = this.enemies.enemies.length - 1; i >= 0; i--) {
        const g = this.enemies.enemies[i];
        if (!g.alive) continue;
        const dmg = g.def.boss ? 120 : 9999;
        const res = this.enemies.damageGerm(g, dmg, 'purge', new THREE.Vector3(0, 1, 0), 40, true, this.elapsed, false);
        if (res.killed) this.handleGermKilled(g, false);
      }
    }
  }

  private applyAimAssist(dt: number, isTouch: boolean): void {
    if (!this.aimAssistEnabled) return;
    const snapping = this.adsSnapTimer > 0;
    if (!snapping && !isTouch && !this.isFiring) return;

    const maxAngle = snapping ? 0.24 : isTouch ? 0.20 : 0.12;
    const maxDist = 16;
    let bestGerm: Germ3D | null = null;
    let bestAngle = maxAngle;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    for (const g of this.enemies.enemies) {
      if (!g.alive) continue;
      const target = new THREE.Vector3(g.position.x, g.position.y + g.hitHeight * 0.72, g.position.z);
      const toTarget = target.sub(this.camera.position);
      const dist = toTarget.length();
      if (dist < 0.8 || dist > maxDist) continue;
      const angle = forward.angleTo(toTarget.divideScalar(dist));
      const checkX = g.breachState !== 'chasing' && g.window ? g.window.insidePos.x : g.position.x;
      const checkZ = g.breachState !== 'chasing' && g.window ? g.window.insidePos.z : g.position.z;
      if (angle < bestAngle && hasLineOfSightXZ(this.playerPos.x, this.playerPos.z, checkX, checkZ, this.clinic.colliders)) {
        bestAngle = angle;
        bestGerm = g;
      }
    }
    if (!bestGerm) return;

    const dx = bestGerm.position.x - this.camera.position.x;
    const dz = bestGerm.position.z - this.camera.position.z;
    const dy = bestGerm.position.y + bestGerm.hitHeight * 0.72 - this.camera.position.y;
    const horizDist = Math.max(0.01, Math.hypot(dx, dz));
    const desiredYaw = Math.atan2(-dx, -dz);
    const desiredPitch = THREE.MathUtils.clamp(Math.atan2(dy, horizDist), -1.1, 1.1);

    let yawDiff = desiredYaw - this.playerYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

    const pull = Math.min(1, dt * (snapping ? 8.5 : isTouch ? 4.2 : 2.8));
    this.playerYaw += yawDiff * pull;
    this.playerPitch += (desiredPitch - this.playerPitch) * pull * 0.65;
  }

  private buildCompassBlips(): CompassBlip[] {
    const blips: CompassBlip[] = [];
    for (const g of this.enemies.enemies) {
      if (!g.alive) continue;
      if (g.position.distanceToSquared(this.playerPos) > 24 * 24) continue;
      blips.push({
        relAngle: this.computeRelativeAngle(g.position),
        kind: g.def.boss ? 'boss' : 'germ',
      });
    }
    for (const drop of this.powerups.drops) {
      if (drop.position.distanceToSquared(this.playerPos) > 26 * 26) continue;
      blips.push({ relAngle: this.computeRelativeAngle(drop.position), kind: 'powerup' });
    }
    for (const inter of this.clinic.interactables) {
      if ((inter.kind === 'door' || inter.kind === 'perk') && inter.used) continue;
      if (inter.kind === 'supplyCart' || inter.kind === 'barricade') continue;
      if (inter.position.distanceToSquared(this.playerPos) > 20 * 20) continue;
      blips.push({ relAngle: this.computeRelativeAngle(inter.position), kind: inter.kind });
    }
    return blips;
  }

  private buildObjectiveWaypoints(): ProjectedWaypoint[] {
    const w = window.visualViewport?.width ?? window.innerWidth;
    const h = window.visualViewport?.height ?? window.innerHeight;
    const out: ProjectedWaypoint[] = [];
    const pushWp = (id: string, kind: WaypointKind, label: string, pos: { x: number; y: number; z: number }) => {
      if (out.length >= 4) return;
      const proj = projectWaypointToScreen(pos, this.playerPos, this.camera, w, h);
      out.push({ id, kind, label, ...proj });
    };

    if (this.exfilActive) {
      pushWp('wp_exfil', 'exfil', 'EXFIL', {
        x: this.clinic.exfilExtractPos.x,
        y: this.clinic.exfilExtractPos.y + 1.6,
        z: this.clinic.exfilExtractPos.z,
      });
    }
    if (this.triageZone) {
      pushWp('wp_triage', 'triage', 'TRIAGE', {
        x: this.triageZone.pos.x,
        y: this.triageZone.pos.y + 1.3,
        z: this.triageZone.pos.z,
      });
    }
    if (!this.clinic.isPowerOn() && this.round >= 2) {
      const pwr = this.clinic.interactables.find((i) => i.kind === 'powerSwitch');
      if (pwr) pushWp('wp_power', 'power', 'POWER', { x: pwr.position.x, y: pwr.position.y + 0.5, z: pwr.position.z });
    }
    if (isExfilRoundEligible(this.round, this.exfilActive) && this.exfilTriggeredRound !== this.round) {
      const rad = this.clinic.interactables.find((i) => i.kind === 'exfilRadio');
      if (rad) pushWp('wp_radio', 'exfilRadio', 'EXFIL RADIO', { x: rad.position.x, y: rad.position.y + 0.6, z: rad.position.z });
    }
    if (this.clinic.isPowerOn() && this.copays >= 500 && (this.weapons[this.activeWeaponIdx]?.tier ?? 0) === 0) {
      const pap = this.clinic.interactables.find((i) => i.kind === 'compounder');
      if (pap) pushWp('wp_pap', 'compounder', 'UPGRADE', { x: pap.position.x, y: pap.position.y + 0.6, z: pap.position.z });
    }
    separateOverlappingWaypoints(out, h);
    return out;
  }

  private updatePlaying(dt: number): void {
    const gp = this.pollGamepad(dt);
    let forwardIn = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0)
      - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0)
      - this.touchMove.y - gp.moveZ;
    let strafeIn = (this.keys.has('KeyD') ? 1 : 0)
      - (this.keys.has('KeyA') ? 1 : 0)
      + this.touchMove.x + gp.moveX;
    const turnIn = (this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has('ArrowRight') ? 1 : 0);
    if (turnIn !== 0) {
      this.playerYaw += turnIn * 2.1 * dt;
    }

    const inputLen = Math.hypot(forwardIn, strafeIn);
    if (inputLen > 1) {
      forwardIn /= inputLen;
      strafeIn /= inputLen;
    }

    const crouchHeld = !this.isDowned && (this.keys.has('KeyC') || this.keys.has('ControlLeft') || gp.crouch || this.touchCrouching);
    const crouchJustPressed = !this.isDowned && ((crouchHeld && !this.crouchKeyLatch) || this.touchSlideQueued);
    this.crouchKeyLatch = crouchHeld;
    this.touchSlideQueued = false;

    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    this.isAds = computeAdsInputActive({
      mouseRight: this.mouseAds,
      shiftKey: shiftCountsAsAds(shiftHeld, forwardIn),
      touchAds: this.touchAds,
      gamepadLt: this.gamepadAds,
      isDowned: this.isDowned,
    });

    const wantsSprintInput = !this.isDowned
      && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || gp.sprint || this.touchMove.sprinting)
      && forwardIn > 0.2 && !this.isAds;
    const forwardVec = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    const rightVec = new THREE.Vector3(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));

    this.slideCooldown = Math.max(0, this.slideCooldown - dt);
    if (crouchJustPressed && wantsSprintInput && this.grounded && this.slideCooldown <= 0 && this.slideTimer <= 0) {
      const sdx = forwardVec.x * forwardIn + rightVec.x * strafeIn;
      const sdz = forwardVec.z * forwardIn + rightVec.z * strafeIn;
      const sLen = Math.hypot(sdx, sdz) || 1;
      this.slideDir.set(sdx / sLen, sdz / sLen);
      this.slideTimer = 0.58;
      this.slideCooldown = 1.05;
      this.isCrouching = false;
      fpsAudio.playSlide();
      fpsHaptics.light(60);
      this.fovPunch = Math.min(5.0, this.fovPunch + 2.5);
    }
    if (this.slideTimer > 0) {
      this.slideTimer = Math.max(0, this.slideTimer - dt);
    } else {
      this.isCrouching = crouchHeld;
    }

    const isSprinting = wantsSprintInput && !this.isCrouching && this.slideTimer <= 0;

    this.toxicTickTimer = Math.max(0, this.toxicTickTimer - dt);
    let puddleSlow = 1.0;
    for (const pud of this.particles.puddles) {
      if (pud.isFriendly) continue;
      const dx = this.playerPos.x - pud.position.x;
      const dz = this.playerPos.z - pud.position.z;
      const dy = Math.abs(this.playerPos.y - PLAYER_EYE_HEIGHT - pud.position.y);
      if (dy < 1.5 && dx * dx + dz * dz <= pud.radius * pud.radius) {
        puddleSlow = Math.min(puddleSlow, pud.slowFactor);
        this.mucusFlash = Math.max(this.mucusFlash, 0.35);
        if (pud.dps > 0 && this.toxicTickTimer <= 0) {
          this.toxicTickTimer = 0.5;
          this.applyPlayerDamage(pud.dps * 0.5, 'Inhaled Patient Zero toxic cough cloud.', true, pud.position);
        }
      }
    }

    const palSprintMult = this.palId === 'kaya' ? 1.14 : 1.0;
    const perkSpeedMult = this.ownedPerks.has('speedScrub') ? 1.16 : 1.0;
    if (this.isDowned) {
      const crawlSpeed = 1.25 * puddleSlow;
      const targetVelX = (forwardVec.x * forwardIn + rightVec.x * strafeIn) * crawlSpeed;
      const targetVelZ = (forwardVec.z * forwardIn + rightVec.z * strafeIn) * crawlSpeed;
      const blend = 1 - Math.exp(-10.0 * dt);
      this.playerVelXZ.x += (targetVelX - this.playerVelXZ.x) * blend;
      this.playerVelXZ.y += (targetVelZ - this.playerVelXZ.y) * blend;
    } else if (this.slideTimer > 0) {
      const slideProgress = 1 - this.slideTimer / 0.58;
      const slideSpeed = THREE.MathUtils.lerp(8.1, 3.2, slideProgress) * puddleSlow;
      this.playerVelXZ.set(this.slideDir.x * slideSpeed, this.slideDir.y * slideSpeed);
    } else {
      const baseSpeed = (this.isCrouching ? 2.6 : isSprinting ? PLAYER_SPRINT_SPEED * palSprintMult : this.isAds ? PLAYER_ADS_SPEED : PLAYER_WALK_SPEED) * puddleSlow * perkSpeedMult;
      const targetVelX = (forwardVec.x * forwardIn + rightVec.x * strafeIn) * baseSpeed;
      const targetVelZ = (forwardVec.z * forwardIn + rightVec.z * strafeIn) * baseSpeed;
      const accel = inputLen > 0.05 ? 10.5 : 13.0;
      const blend = 1 - Math.exp(-accel * dt);
      this.playerVelXZ.x += (targetVelX - this.playerVelXZ.x) * blend;
      this.playerVelXZ.y += (targetVelZ - this.playerVelXZ.y) * blend;
    }
    this.playerPos.x += this.playerVelXZ.x * dt;
    this.playerPos.z += this.playerVelXZ.y * dt;

    const jumpVel = this.isDailyShift('fullMoon') ? 4.9 * 1.35 : 4.9;
    if (!this.isDowned && this.keys.has('Space') && this.grounded) {
      this.playerVelY = jumpVel;
      this.grounded = false;
      this.slideTimer = 0;
      this.isCrouching = false;
      this.touchCrouching = false;
    }
    const prevVelY = this.playerVelY;
    this.wasGrounded = this.grounded;
    this.playerVelY -= 16.5 * dt;
    this.playerPos.y += this.playerVelY * dt;

    resolveCircleColliders(this.playerPos, 0.44, this.clinic.colliders);
    resolveCircleColliders(this.playerPos, 0.44, canisterColliders(this.canisters));

    const floorY = this.clinic.getFloorHeightAt(this.playerPos.x, this.playerPos.z);
    const eyeFloor = floorY + PLAYER_EYE_HEIGHT;
    if (this.grounded && eyeFloor > this.playerPos.y && eyeFloor - this.playerPos.y < 0.78) {
      this.playerPos.y = eyeFloor;
    }
    if (this.playerPos.y <= eyeFloor) {
      this.playerPos.y = eyeFloor;
      this.playerVelY = 0;
      this.grounded = true;
      if (!this.wasGrounded && prevVelY < -2.2) {
        const intensity = Math.min(1.5, Math.abs(prevVelY) / 7.5);
        this.landDip = Math.min(0.2, Math.abs(prevVelY) * 0.025);
        fpsAudio.playLandThud(intensity);
      }
    }
    this.landDip = Math.max(0, this.landDip - dt * 1.6);

    const targetCrouchDrop = this.isDowned ? 1.05 : this.slideTimer > 0 ? 0.68 : this.isCrouching ? 0.48 : 0;
    this.crouchBlend = THREE.MathUtils.lerp(this.crouchBlend, targetCrouchDrop, Math.min(1, dt * 14));
    this.slideViewBlend = THREE.MathUtils.lerp(this.slideViewBlend, this.slideTimer > 0 ? 1 : 0, Math.min(1, dt * 14));
    const targetRoll = this.isDowned ? 0.18 : this.slideTimer > 0 ? -0.045 : 0;
    this.cameraRoll = THREE.MathUtils.lerp(this.cameraRoll, targetRoll, Math.min(1, dt * 10));

    fpsAudio.updateListener(this.playerPos, this.playerYaw, this.playerPitch);
    const horizSpeed = this.playerVelXZ.length();
    if (this.grounded && horizSpeed > 0.7 && this.slideTimer <= 0) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        fpsAudio.playFootstep(isSprinting);
        this.footstepTimer = isSprinting ? 0.36 : 0.52;
      }
    } else {
      this.footstepTimer = Math.min(this.footstepTimer, 0.14);
    }
    this.germAudioTimer -= dt;
    if (this.germAudioTimer <= 0 && this.enemies.enemies.length > 0) {
      let nearest: Germ3D | null = null;
      let nearestDistSq = 20 * 20;
      for (const g of this.enemies.enemies) {
        if (!g.alive) continue;
        const d2 = g.position.distanceToSquared(this.playerPos);
        if (d2 < nearestDistSq) {
          nearestDistSq = d2;
          nearest = g;
        }
      }
      if (nearest) fpsAudio.playSpatialGermGrowl(nearest.position, Boolean(nearest.def.boss));
      this.germAudioTimer = 2.4 + Math.random() * 1.8;
    }

    this.camera.position.set(this.playerPos.x, this.playerPos.y - this.crouchBlend, this.playerPos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.playerYaw;
    this.camera.rotation.x = this.playerPitch;
    this.camera.updateMatrixWorld();

    this.instaKillTimer = Math.max(0, this.instaKillTimer - dt);
    this.doubleCopaysTimer = Math.max(0, this.doubleCopaysTimer - dt);
    this.freshBottleTimer = Math.max(0, this.freshBottleTimer - dt);
    this.adsSnapTimer = Math.max(0, this.adsSnapTimer - dt);
    const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.applyAimAssist(dt, isTouchDevice);
    this.camera.rotation.y = this.playerYaw;
    this.camera.rotation.x = this.playerPitch;
    this.camera.updateMatrixWorld();

    // True CoD Zombies delayed health regeneration (2.6s delay after hit; 1.9s with Vitamin-Jug)
    this.modAudioCooldown = Math.max(0, this.modAudioCooldown - dt);
    this.hitInvulnTimer = Math.max(0, this.hitInvulnTimer - dt);
    this.reviveInvulnTimer = Math.max(0, this.reviveInvulnTimer - dt);
    this.timeSinceDamage += dt;
    if (this.isDowned) {
      this.damageFlash = Math.max(0.42, this.damageFlash);
      const holdingRevive = this.keys.has('KeyE') || this.touchReviving || gp.interactHeld;
      const step = stepLastStand(
        { bleedoutLeft: this.bleedoutTimer, reviveProgress: this.reviveProgress },
        dt,
        holdingRevive,
      );
      this.bleedoutTimer = step.bleedoutLeft;
      this.reviveProgress = step.reviveProgress;
      if (step.outcome === 'revived') {
        this.selfRevives = Math.max(0, this.selfRevives - 1);
        this.isDowned = false;
        this.touchReviving = false;
        this.hp = Math.round(this.maxHp * 0.65);
        this.reviveInvulnTimer = 3.0;
        this.damageFlash = 0;
        fpsAudio.playSelfRevive();
        fpsHaptics.success();
        this.particles.spawnShockwave(this.playerPos, 0x10b981, 5.0, 0.45);
        for (let i = this.enemies.enemies.length - 1; i >= 0; i--) {
          const g = this.enemies.enemies[i];
          if (!g.alive) continue;
          const dist = g.position.distanceTo(this.playerPos);
          if (dist < 4.5) {
            const away = g.position.clone().sub(this.playerPos).setY(0);
            if (away.lengthSq() > 0.0001) away.normalize();
            else away.set(0, 0, 1);
            const res = this.enemies.damageGerm(g, 85, 'purge', away, 260, true, this.elapsed, false);
            if (res.killed) this.handleGermKilled(g, false);
          }
        }
        this.hud.showBanner('EPI-REVIVE COMPLETE', `${this.selfRevives} SELF-REVIVE(S) LEFT • 3s SHIELD`, 2.4);
        this.hud.pushFeed('EPI-REVIVE SUCCESSFUL!', 'mint');
      } else if (step.outcome === 'bledOut') {
        this.finishShift(false);
        return;
      }
    } else {
      const regenDelay = this.ownedPerks.has('vitaminJug') ? REGEN_DELAY_JUG : REGEN_DELAY_BASE;
      if (this.timeSinceDamage >= regenDelay && this.hp < this.maxHp) {
        const regenRate = this.ownedPerks.has('vitaminJug') ? REGEN_RATE_JUG : REGEN_RATE_BASE;
        this.hp = Math.min(this.maxHp, this.hp + regenRate * dt);
      }
    }

    if (this.streak > 0) {
      this.streakTimer -= dt;
      if (this.streakTimer <= 0) this.streak = 0;
    }
    if (this.multiKillTimer > 0) {
      this.multiKillTimer -= dt;
      if (this.multiKillTimer <= 0) this.multiKillCount = 0;
    }
    if (this.hp > 0 && this.hp < 35) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        fpsAudio.playHeartbeat();
        this.heartbeatTimer = 0.95;
      }
    } else {
      this.heartbeatTimer = 0;
    }

    // Weapon recharge / reload / fire
    const activeW = this.weapons[this.activeWeaponIdx];
    if (activeW) {
      const def = getEffectiveEquipment(activeW.id, activeW.tier);
      if (def.rechargePerSecond && !this.isFiring && activeW.mag < activeW.maxMag) {
        activeW.mag = Math.min(activeW.maxMag, activeW.mag + def.rechargePerSecond * dt);
      }
      if (this.isReloading) {
        this.reloadElapsed += dt;
        if (this.reloadElapsed >= this.reloadDuration) {
          const needed = activeW.maxMag - activeW.mag;
          const taken = Math.min(needed, activeW.reserve);
          activeW.mag += taken;
          activeW.reserve -= taken;
          this.isReloading = false;
          this.reloadAttempted = false;
          this.reloadSpilled = false;
        }
      }
    }

    const forwardAim = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const activeRangeM = activeW ? Math.max(10, getEffectiveEquipment(activeW.id, activeW.tier).range * PX_TO_M * 2.3) : 14;
    const targetLocked = this.findGermsInRay(this.camera.position, forwardAim, activeRangeM, 0.46, 1).length > 0;
    const wantsAutoFire = Boolean(this.autoFireEnabled && activeW && !this.isFiring && !this.isReloading && targetLocked);

    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    this.updateMeleeSwing(dt);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if ((this.isFiring || wantsAutoFire) && this.fireCooldown <= 0) {
      this.fireActiveWeapon();
    }

    // Wave spawning through active Barricaded Windows (biased toward player's current zone!)
    if (this.pendingSpawns.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.enemies.enemies.length < 22) {
        const nextId = this.pendingSpawns.shift()!;
        const activeWins = this.clinic.getActiveWindows();
        if (activeWins.length > 0) {
          // Sort by distance to player and pick randomly among the nearest 3 windows
          const sorted = [...activeWins].sort(
            (a, b) => a.insidePos.distanceToSquared(this.playerPos) - b.insidePos.distanceToSquared(this.playerPos),
          );
          const pool = sorted.slice(0, Math.min(3, sorted.length));
          const chosen = pool[Math.floor(Math.random() * pool.length)];
          const hpScale = (1 + (this.round - 1) * 0.16) * DIFFICULTY_BALANCE[this.difficulty].germHpMult;
          this.enemies.spawn(nextId, chosen.outsidePos, hpScale, chosen);
          this.tryStartBossEntrance(nextId);
        }
        this.spawnTimer = Math.max(0.58, 1.45 - (this.round - 1) * 0.1);
      }
    } else if (!this.exfilActive && this.enemies.enemies.length === 0) {
      if (this.betweenRoundTimer <= 0) {
        this.betweenRoundTimer = 4.0;
        fpsHaptics.success();
        this.award(this.badges.roundCleared());
        if (this.isSwarmRound) {
          this.isSwarmRound = false;
          const dropPos = this.playerPos.clone().addScaledVector(forwardVec, 2.3).setY(0);
          const drop = this.powerups.spawnDrop('maxRefill', dropPos);
          fpsAudio.playSpatialPowerUpSpawn(drop.position);
          this.hud.pushFeed('SWARM CONTAINED — MAX REFILL DROPPED!', 'gold');
        }
        const roundBonus = 100 * (this.doubleCopaysTimer > 0 ? 2 : 1);
        this.copays += roundBonus;
        this.hud.popCopays(roundBonus);
        this.hud.pushFeed(`ROUND ${this.round} CLEARED! +$${roundBonus} COPAYS`, 'gold');
      } else {
        this.betweenRoundTimer -= dt;
        if (this.betweenRoundTimer <= 0) this.startRound(this.round + 1);
      }
    }

    // Mystery Crate roulette animation
    if (this.crateRoulette) {
      this.crateRoulette.timer -= dt;
      if (this.crateRoulette.timer <= 0) {
        const pick = this.crateRoulette.finalWeaponId;
        const ownedIds = new Set(this.weapons.map((w) => w.id));
        const newW = this.makeWeaponState(pick, 0);
        if (this.weapons.length < 2 && !ownedIds.has(pick)) {
          this.weapons.push(newW);
          this.activeWeaponIdx = this.weapons.length - 1;
        } else {
          this.weapons[this.activeWeaponIdx] = newW;
        }
        this.syncViewModel();
        const name = getPackAPunchName(pick, 0);
        this.particles.spawnShockwave(this.crateRoulette.cratePos, 0xfacc15, 4.5, 0.38);
        fpsAudio.playPowerUp(false);
        fpsHaptics.success();
        this.hud.showBanner(name, 'MED-CRATE ACQUIRED', 2.4);
        this.hud.pushFeed(`ACQUIRED ${name}`, 'gold');
        this.crateRoulette = null;
        if (this.crateRollsLeft <= 0) this.relocateMedCrate();
      }
    }

    const activeBoss = this.enemies.enemies.find((e) => e.alive && e.def.boss) ?? null;
    const music = this.exfilActive ? 'exfil' : activeBoss ? 'boss' : this.isSwarmRound ? 'swarm' : 'clinic';
    // The music switch lives in the app's Settings; the web 3D menus have none, so 2D's choice doesn't mute it
    fpsAudio.updateMusic(dt, settings.music || !hasNativeHost() ? music : 'off');
    this.clinic.update(dt, this.elapsed, Boolean(activeBoss), this.isSwarmRound);
    this.clinic.medCrate.facePrizeTo(this.playerPos);
    this.updateBossEntrance(dt);
    this.updateClinicStatus(dt, Boolean(activeBoss));
    this.hud.expireKills(this.elapsed);
    this.powerups.update(dt, this.elapsed, this.playerPos, (kind, pos) => this.handlePowerUpCollected(kind, pos));
    this.particles.update(dt, (p) => this.handleProjectileImpact(p), this.clinic.getFloorHeightAt);
    this.updateDecoy(dt);
    this.updateClinicTraps(dt);
    this.updateScribeDrone(dt);
    this.updateBossMechanics(dt);
    this.updateTriageZone(dt);

    let exfilHud: { timeLeft: number; germsLeft: number; inZone: boolean } | null = null;
    if (this.exfilActive) {
      this.exfilTimer = Math.max(0, this.exfilTimer - dt);
      const germsLeft = this.enemies.enemies.filter((g) => g.alive).length + this.pendingSpawns.length;
      const dxEx = this.playerPos.x - this.clinic.exfilExtractPos.x;
      const dzEx = this.playerPos.z - this.clinic.exfilExtractPos.z;
      const inZone = Math.hypot(dxEx, dzEx) <= 4.2 && this.playerPos.y < 2.2;
      exfilHud = { timeLeft: this.exfilTimer, germsLeft, inZone };
      if (germsLeft === 0 && inZone) {
        fpsAudio.playPowerUp(false);
        fpsHaptics.success();
        this.finishShift(true);
        return;
      }
      if (this.exfilTimer <= 0) {
        this.exfilActive = false;
        this.clinic.setExfilBeaconActive(false);
        this.hud.showBanner('EXFIL MISSED', 'HOLD OUT UNTIL THE NEXT EXFIL WINDOW!', 2.6);
        this.hud.pushFeed('AMBULANCE EXFIL WINDOW CLOSED', 'crimson');
        exfilHud = null;
      }
    }

    this.enemies.update(
      dt,
      this.elapsed,
      this.playerPos,
      this.clinic.colliders,
      this.particles,
      (dmg, fromPos, isSneeze) => this.applyPlayerDamage(dmg, 'Overwhelmed by infected germs.', isSneeze, fromPos),
      (killedGerm) => this.handleGermKilled(killedGerm, false),
      (win) => fpsAudio.playBoardRip(win.breachPos),
      this.activeDecoy?.landed ? this.activeDecoy.pos : null,
      this.clinic.unlockedRooms,
      this.clinic.getFloorHeightAt,
      DIFFICULTY_BALANCE[this.difficulty].germSpeedMult * (this.isDailyShift('fluSeason') ? 1.3 : 1.0),
    );
    this.dustPoints.rotation.y = this.elapsed * 0.015;
    this.canisterField?.update(dt, this.canisters, this.particles);

    const reducedMotion = this.hud.isReducedMotion();
    this.recoilPitchKick = THREE.MathUtils.lerp(this.recoilPitchKick, 0, Math.min(1, dt * 15));
    this.fovPunch = THREE.MathUtils.lerp(this.fovPunch, 0, Math.min(1, dt * 12));
    const effFovPunch = scaleFovPunch(this.fovPunch, reducedMotion);
    const slideFov = this.slideTimer > 0 ? scaleFovPunch(7, reducedMotion) : 0;
    const targetFov = computeTargetFov(this.isAds, isSprinting) + slideFov + effFovPunch;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 12));
      this.camera.updateProjectionMatrix();
    }

    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);
    const effShake = scaleCameraShake(this.cameraShake, reducedMotion);
    const shakeX = (Math.random() - 0.5) * effShake * 0.18;
    const shakeY = (Math.random() - 0.5) * effShake * 0.18;

    this.camera.position.set(this.playerPos.x + shakeX, this.playerPos.y - this.crouchBlend - this.landDip + shakeY, this.playerPos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.playerYaw;
    // The wipe leans the view into the swing: a quick roll right then a sweep left, with a small nod
    this.meleeCamKick = Math.max(0, this.meleeCamKick - dt / 0.46);
    let wipeRoll = 0;
    let wipePitch = 0;
    if (this.meleeCamKick > 0) {
      const p = 1 - this.meleeCamKick;
      const strength = reducedMotion ? 0.3 : 1;
      const windUp = p < 0.18 ? Math.sin((p / 0.18) * Math.PI * 0.5) : Math.max(0, 1 - (p - 0.18) / 0.12);
      const strike = p < 0.18 ? 0 : Math.sin(Math.min(1, (p - 0.18) / 0.5) * Math.PI);
      wipeRoll = (-windUp * 0.02 + strike * 0.05 * (1 - p * 0.5)) * strength;
      wipePitch = -strike * 0.028 * strength;
    }
    this.camera.rotation.x = THREE.MathUtils.clamp(this.playerPitch + this.recoilPitchKick + wipePitch, -1.25, 1.25);
    this.camera.rotation.z = this.cameraRoll + wipeRoll;

    const reloadProg = this.reloadDuration > 0 ? Math.min(1, this.reloadElapsed / this.reloadDuration) : 0;
    this.viewModel.update(dt, inputLen, isSprinting, this.isAds, this.isReloading, reloadProg, this.slideViewBlend);

    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.4);
    if (this.damageFlash <= 0.05) this.damageAngleRad = null;
    this.mucusFlash = Math.max(0, this.mucusFlash - dt * 0.7);

    const room = this.clinic.getRoomAt(this.playerPos.x, this.playerPos.z);
    const nearInter = this.getNearestInteractable();
    let interactPrompt: { label: string; cost: number; canAfford: boolean } | null = null;
    if (nearInter) {
      const disp = this.getInteractDisplay(nearInter);
      if (disp) {
        interactPrompt = {
          label: disp.label,
          cost: disp.cost,
          canAfford: this.copays >= disp.cost,
        };
      }
    }

    const activePerks = Array.from(this.ownedPerks).map((id) => ({
      id,
      code: PERK_META[id].code,
      color: PERK_META[id].color,
    }));
    const activePowerups: Array<{ label: string; remainingSec: number; color: string }> = [];
    if (this.instaKillTimer > 0) {
      activePowerups.push({ label: 'INSTA-STERILIZE', remainingSec: this.instaKillTimer, color: POWERUP_META.instaKill.hex });
    }
    if (this.doubleCopaysTimer > 0) {
      activePowerups.push({ label: '2× COPAYS', remainingSec: this.doubleCopaysTimer, color: POWERUP_META.doubleCopays.hex });
    }
    if (this.scribeDrone) {
      activePowerups.push({ label: 'AI SCRIBE', remainingSec: this.scribeDrone.timer, color: '#2dd4bf' });
    }
    if (this.freshBottleTimer > 0) {
      activePowerups.push({ label: 'FRESH BOTTLE +25%', remainingSec: this.freshBottleTimer, color: '#2dd4bf' });
    }

    this.hud.update(dt, {
      hp: this.hp,
      maxHp: this.maxHp,
      copays: this.copays,
      score: this.score,
      round: this.round,
      germsLeft: this.enemies.enemies.length + this.pendingSpawns.length,
      roomName: room?.name ?? 'EugeneLand Urgent Care',
      weapons: this.weapons,
      activeIndex: this.activeWeaponIdx,
      isReloading: this.isReloading,
      reloadProgress: reloadProg,
      activeReload: this.isReloading
        ? {
            progress: reloadProg,
            windowStart: PERFECT_POUR_WINDOW_START,
            windowEnd: PERFECT_POUR_WINDOW_END,
            inWindow: isInPerfectPourWindow(reloadProg, this.reloadAttempted),
            attempted: this.reloadAttempted,
            spilled: this.reloadSpilled,
          }
        : null,
      purgeCharge: this.purgeCharge,
      interactPrompt,
      boss: activeBoss ? { name: activeBoss.def.bossTitle ?? activeBoss.def.name, hp: activeBoss.hp, maxHp: activeBoss.maxHp } : null,
      damageFlash: this.damageFlash,
      damageAngleRad: this.damageAngleRad,
      mucusFlash: this.mucusFlash,
      crosshairSpread: this.isAds ? 2 : (7 + inputLen * 9 + (this.isFiring || wantsAutoFire ? 6 : 0)) * (this.isCrouching ? 0.72 : 1),
      isAds: this.isAds,
      isSprinting,
      isCrouching: this.isCrouching,
      isSliding: this.slideTimer > 0,
      targetLocked,
      streak: this.streak,
      playerYaw: this.playerYaw,
      compassBlips: this.buildCompassBlips(),
      activePerks,
      activePowerups,
      difficulty: this.difficulty,
      palName: PAL_NAMES[this.palId] ?? 'Eugene',
      decoyCount: this.decoyCount,
      selfRevives: this.selfRevives,
      lastStand: this.isDowned
        ? {
            bleedoutLeft: this.bleedoutTimer,
            bleedoutMax: LAST_STAND_BLEEDOUT_SEC,
            reviveProgress: this.reviveProgress,
          }
        : null,
      exfil: exfilHud,
      waypoints: this.buildObjectiveWaypoints(),
      minimap: {
        playerX: this.playerPos.x,
        playerZ: this.playerPos.z,
        playerYaw: this.playerYaw,
        rooms: this.clinic.rooms.map((r) => ({
          id: r.id,
          x: r.x,
          z: r.z,
          w: r.w,
          h: r.h,
          unlocked: this.clinic.unlockedRooms.has(r.id),
        })),
        germs: this.enemies.enemies
          .filter((g) => g.alive)
          .map((g) => ({ x: g.position.x, z: g.position.z, boss: Boolean(g.def.boss) })),
        pois: [
          ...this.clinic.interactables
            .filter((i) => i.kind === 'crate' || i.kind === 'compounder' || (i.kind === 'powerSwitch' && !this.clinic.isPowerOn()))
            .map((i) => ({ x: i.position.x, z: i.position.z, kind: (i.kind === 'powerSwitch' ? 'crate' : i.kind) as 'crate' | 'compounder' })),
          ...this.powerups.drops.map((d) => ({ x: d.position.x, z: d.position.z, kind: 'powerup' as const })),
        ],
      },
    });
  }

  private tryThrowDecoy(): void {
    if (this.decoyCount <= 0 || this.activeDecoy) return;
    this.decoyCount--;
    const group = new THREE.Group();
    const canister = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.24, 10),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.7, metalness: 0.5, roughness: 0.25 }),
    );
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    beacon.position.y = 0.14;
    group.add(canister, beacon);

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const startPos = this.camera.position.clone().addScaledVector(forward, 0.55);
    group.position.copy(startPos);
    this.scene.add(group);

    const vel = forward.clone().multiplyScalar(11);
    vel.y += 3.5;
    this.activeDecoy = { mesh: group, pos: startPos, vel, landed: false, timer: 4.5, pingTimer: 0.35 };
    fpsAudio.playDecoyChime(startPos, 0);
    fpsHaptics.light();
    this.hud.pushFeed('BIO-DECOY DEPLOYED!', 'gold');
  }

  private clearDecoy(): void {
    if (!this.activeDecoy) return;
    this.scene.remove(this.activeDecoy.mesh);
    this.activeDecoy = null;
  }

  private updateDecoy(dt: number): void {
    const d = this.activeDecoy;
    if (!d) return;
    if (!d.landed) {
      d.vel.y -= 16 * dt;
      d.pos.addScaledVector(d.vel, dt);
      resolveCircleColliders(d.pos, 0.16, this.clinic.colliders);
      if (d.pos.y <= 0.16) {
        d.pos.y = 0.16;
        d.vel.set(0, 0, 0);
        d.landed = true;
        fpsAudio.playDecoyChime(d.pos, 0.15);
      }
      d.mesh.position.copy(d.pos);
      d.mesh.rotation.x += dt * 7;
      d.mesh.rotation.z += dt * 5;
      return;
    }

    d.timer -= dt;
    d.pingTimer -= dt;
    d.mesh.position.set(d.pos.x, 0.16 + Math.abs(Math.sin(this.elapsed * 7)) * 0.08, d.pos.z);
    d.mesh.rotation.set(0, this.elapsed * 5, 0);
    const pulse = 1 + Math.sin(this.elapsed * 16) * 0.14;
    d.mesh.scale.setScalar(pulse);

    if (d.pingTimer <= 0 && d.timer > 0.2) {
      d.pingTimer = Math.max(0.24, 0.7 * (d.timer / 4.5));
      fpsAudio.playDecoyChime(d.pos, (4.5 - d.timer) * 0.18);
      this.particles.spawnShockwave(d.pos, 0x38bdf8, 2.2, 0.22);
    }

    if (d.timer <= 0) {
      const blastPos = d.pos.clone();
      this.clearDecoy();
      fpsAudio.playSpatialExplosion(blastPos, true);
      fpsHaptics.medium();
      this.particles.spawnShockwave(blastPos, 0x38bdf8, 5.2, 0.42);
      this.particles.spawnBurst(blastPos, 0xfacc15, 22, 0.72);
      for (let i = this.enemies.enemies.length - 1; i >= 0; i--) {
        const g = this.enemies.enemies[i];
        if (!g.alive) continue;
        const dist = Math.hypot(g.position.x - blastPos.x, g.position.z - blastPos.z);
        if (dist <= 5.2 + g.radius) {
          const dir = g.position.clone().sub(blastPos).setY(0).normalize();
          const res = this.enemies.damageGerm(
            g,
            125 * this.getBossMult(g),
            'purge',
            dir,
            140,
            true,
            this.elapsed,
            false,
          );
          this.onHitFeedback(res.killed, false, new THREE.Vector3(g.position.x, g.hitHeight * 0.65, g.position.z), res.dealt, res.blocked);
          if (res.killed) this.handleGermKilled(g, false);
        }
      }
    }
  }

  private updateClinicTraps(dt: number): void {
    for (const trap of this.clinic.traps) {
      if (trap.activeTimer <= 0) continue;
      for (let i = this.enemies.enemies.length - 1; i >= 0; i--) {
        const g = this.enemies.enemies[i];
        if (!g.alive || g.breachState !== 'chasing') continue;
        if (
          Math.abs(g.position.x - trap.center.x) <= trap.halfW + g.radius &&
          Math.abs(g.position.z - trap.center.z) <= trap.halfD + g.radius
        ) {
          const res = this.enemies.damageGerm(
            g,
            135 * dt * (g.def.boss ? 0.35 : 1),
            'uvWand',
            new THREE.Vector3(0, 1, 0),
            0,
            true,
            this.elapsed,
            false,
          );
          if (Math.random() < dt * 7) {
            this.particles.spawnBurst(new THREE.Vector3(g.position.x, g.hitHeight * 0.6, g.position.z), trap.color, 3, 0.25);
          }
          if (res.killed) this.handleGermKilled(g, false);
        }
      }
    }
  }

  private spawnScribeDrone(): void {
    this.clearScribeDrone();
    const drone = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.4, roughness: 0.25 }),
    );
    const eyeRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.025, 8, 16),
      new THREE.MeshBasicMaterial({ color: 0x2dd4bf }),
    );
    eyeRing.position.z = -0.18;
    const rotorL = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.02, 0.04),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    rotorL.position.set(-0.24, 0.16, 0);
    rotorL.name = 'rotorL';
    const rotorR = rotorL.clone();
    rotorR.position.x = 0.24;
    rotorR.name = 'rotorR';
    drone.add(body, eyeRing, rotorL, rotorR);
    drone.position.set(this.playerPos.x + 1.2, 2.1, this.playerPos.z);
    this.scene.add(drone);
    this.scribeDrone = { mesh: drone, timer: 45, fireCooldown: 0.3, orbitAngle: 0 };
  }

  private clearScribeDrone(): void {
    if (!this.scribeDrone) return;
    this.scene.remove(this.scribeDrone.mesh);
    this.scribeDrone = null;
  }

  private updateScribeDrone(dt: number): void {
    const drone = this.scribeDrone;
    if (!drone) return;
    drone.timer -= dt;
    if (drone.timer <= 0) {
      this.clearScribeDrone();
      this.hud.pushFeed('AI SCRIBE DRONE BATTERY DEPLETED', 'gold');
      return;
    }

    drone.orbitAngle += dt * 1.6;
    const tx = this.playerPos.x + Math.cos(drone.orbitAngle) * 1.45;
    const tz = this.playerPos.z + Math.sin(drone.orbitAngle) * 1.45;
    const ty = 2.15 + Math.sin(this.elapsed * 3.8) * 0.12;
    drone.mesh.position.lerp(new THREE.Vector3(tx, ty, tz), Math.min(1, dt * 6));
    const rL = drone.mesh.getObjectByName('rotorL');
    const rR = drone.mesh.getObjectByName('rotorR');
    if (rL) rL.rotation.y += dt * 28;
    if (rR) rR.rotation.y -= dt * 28;

    drone.fireCooldown -= dt;
    if (drone.fireCooldown > 0) return;

    let best: Germ3D | null = null;
    let bestDistSq = 12 * 12;
    for (const g of this.enemies.enemies) {
      if (!g.alive) continue;
      const d2 = g.position.distanceToSquared(drone.mesh.position);
      if (d2 < bestDistSq && hasLineOfSightXZ(drone.mesh.position.x, drone.mesh.position.z, g.position.x, g.position.z, this.clinic.colliders)) {
        bestDistSq = d2;
        best = g;
      }
    }
    if (!best) return;

    drone.fireCooldown = 0.45;
    const targetPos = new THREE.Vector3(best.position.x, best.hitHeight * 0.62, best.position.z);
    drone.mesh.lookAt(targetPos);
    this.particles.spawnBeam(drone.mesh.position.clone(), targetPos, 0x2dd4bf, 0.025, 0.11);
    this.particles.spawnBurst(targetPos, 0x5eead4, 5, 0.25);
    fpsAudio.playScribeZap(drone.mesh.position);
    const dir = targetPos.clone().sub(drone.mesh.position).setY(0).normalize();
    const res = this.enemies.damageGerm(
      best,
      26 * this.getBossMult(best),
      'defib',
      dir,
      30,
      true,
      this.elapsed,
      false,
    );
    this.onHitFeedback(res.killed, false, targetPos, res.dealt, res.blocked);
    if (res.killed) this.handleGermKilled(best, false);
  }

  private trackBossWeaponHit(germ: Germ3D, weaponId: string): void {
    if (germ.def.id !== 'methicillin') return;
    if (germ.adaptedWeaponId && weaponId !== germ.adaptedWeaponId) {
      germ.adaptedWeaponId = null;
      if (germ.mrsaShieldMesh) germ.mrsaShieldMesh.visible = false;
      this.hud.pushFeed('MRSA SHIELD BROKEN BY WEAPON SWAP!', 'mint');
      return;
    }
    const prev = this.weaponHitCounts.get(weaponId) ?? 0;
    const next = prev + 1;
    this.weaponHitCounts.set(weaponId, next);
    if (!germ.adaptedWeaponId && next >= 5) {
      germ.adaptedWeaponId = weaponId;
      if (germ.mrsaShieldMesh) germ.mrsaShieldMesh.visible = true;
      fpsAudio.playShieldAdapt();
      this.hud.pushFeed('METHICILLIN ADAPTED — SWAP WEAPON!', 'crimson');
    }
  }

  private updateBossMechanics(dt: number): void {
    let fluH: Germ3D | null = null;
    let fluN: Germ3D | null = null;

    for (const g of this.enemies.enemies) {
      if (!g.alive || !g.def.boss || g.breachState !== 'chasing') continue;

      // Crystal: Mandatory Meeting crimson tractor beam + Write-Up orbs
      if (g.def.id === 'diamond') {
        if (g.tractorActiveTimer > 0) {
          g.tractorActiveTimer -= dt;
          const bossEye = new THREE.Vector3(g.position.x, g.position.y + g.hitHeight * 0.72, g.position.z);
          const playerChest = new THREE.Vector3(this.playerPos.x, this.playerPos.y - 0.35, this.playerPos.z);
          this.particles.spawnBeam(bossEye, playerChest, 0xef4444, 0.04, 0.08);
          const pullDir = bossEye.clone().sub(this.playerPos).setY(0);
          const pullDist = pullDir.length();
          if (pullDist > 1.8) {
            pullDir.divideScalar(pullDist);
            this.playerPos.addScaledVector(pullDir, 2.4 * dt);
            resolveCircleColliders(this.playerPos, 0.44, this.clinic.colliders);
          }
        } else {
          g.bossAbilityTimer -= dt;
          if (g.bossAbilityTimer <= 0 && g.position.distanceTo(this.playerPos) < 16) {
            g.tractorActiveTimer = 2.8;
            g.tractorDamageTaken = 0;
            g.bossAbilityTimer = 9.0;
            fpsAudio.playTractorBeam();
            this.hud.pushFeed('MANDATORY MEETING! SHOOT CRYSTAL TO BREAK!', 'crimson');
          }
        }
        g.bossSecondaryTimer -= dt;
        if (g.bossSecondaryTimer <= 0) {
          g.bossSecondaryTimer = 5.5;
          const origin = new THREE.Vector3(g.position.x, g.position.y + g.hitHeight * 0.7, g.position.z);
          const dir = this.playerPos.clone().sub(origin).normalize();
          for (const spread of [-0.14, 0.14]) {
            const vel = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spread).multiplyScalar(10.5);
            vel.y += 2.2;
            this.particles.spawnProjectile(
              {
                pos: origin.clone(),
                vel,
                isFriendly: false,
                damage: 14,
                blastRadius: 1.0,
                puddleRadius: 1.0,
                puddleMs: 2200,
                puddleDps: 0,
                puddleSlow: 0.7,
              },
              0xf43f5e,
              0.15,
            );
          }
        }
      }

      if (g.def.id === 'fluH') fluH = g;
      if (g.def.id === 'fluN') fluN = g;

      // Patient Zero: Toxic cough clouds + Viral Sprinter summons
      if (g.def.id === 'patientZero') {
        g.bossAbilityTimer -= dt;
        if (g.bossAbilityTimer <= 0) {
          g.bossAbilityTimer = 6.5;
          this.particles.spawnPuddle(g.position, 2.8, 0x84cc16, 6.0, false, 9, 0.65);
          this.particles.spawnShockwave(g.position, 0x84cc16, 3.2, 0.35);
        }
        g.bossSecondaryTimer -= dt;
        if (g.bossSecondaryTimer <= 0 && this.enemies.enemies.length < 22) {
          g.bossSecondaryTimer = 11.0;
          const hpScale = (1 + (this.round - 1) * 0.14) * DIFFICULTY_BALANCE[this.difficulty].germHpMult;
          for (const ang of [-1.2, 1.2]) {
            const sx = g.position.x + Math.cos(ang) * 1.1;
            const sz = g.position.z + Math.sin(ang) * 1.1;
            this.enemies.spawn('sprinter', new THREE.Vector3(sx, this.clinic.getFloorHeightAt(sx, sz), sz), hpScale, null);
          }
          this.hud.pushFeed('PATIENT ZERO SUMMONED VIRAL SPRINTERS!', 'crimson');
        }
      }
    }

    // Influenza Twins: Damaging glowing tether beam when within 14m
    if (fluH && fluN) {
      const distTwins = fluH.position.distanceTo(fluN.position);
      if (distTwins <= 14.0) {
        const a = new THREE.Vector3(fluH.position.x, fluH.position.y + 1.1, fluH.position.z);
        const b = new THREE.Vector3(fluN.position.x, fluN.position.y + 1.1, fluN.position.z);
        this.particles.spawnBeam(a, b, 0x38bdf8, 0.055, 0.08);
        const ab = b.clone().sub(a);
        const abLenSq = ab.lengthSq();
        if (abLenSq > 0.01) {
          const t = THREE.MathUtils.clamp(this.playerPos.clone().sub(a).dot(ab) / abLenSq, 0, 1);
          const closest = a.clone().addScaledVector(ab, t);
          if (closest.distanceTo(this.playerPos) < 1.05 && this.toxicTickTimer <= 0) {
            this.toxicTickTimer = 0.45;
            this.applyPlayerDamage(12, 'Shocked by the Influenza Twins tether beam.', false, closest);
          }
        }
      }
    }
  }

  private spawnTriageZone(): void {
    const candidates = [
      new THREE.Vector3(7.6, 0, 22.8),
      new THREE.Vector3(16.4, 0, 8.2),
      new THREE.Vector3(24.8, 0, 12.4),
    ];
    const pos = candidates[Math.floor(Math.random() * candidates.length)];
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 2.1, 32),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, pos.y + 0.04, pos.z);
    this.scene.add(mesh);
    this.triageZone = { mesh, pos, holdTime: 0, durationLeft: 26 };
    this.hud.pushFeed('CODE-BLUE TRIAGE: HOLD THE CYAN RING (10s) FOR +$300 & +5 CME!', 'gold');
  }

  private clearTriageZone(): void {
    if (!this.triageZone) return;
    this.scene.remove(this.triageZone.mesh);
    this.triageZone.mesh.geometry.dispose();
    (this.triageZone.mesh.material as THREE.Material).dispose();
    this.triageZone = null;
  }

  private updateTriageZone(dt: number): void {
    const tz = this.triageZone;
    if (!tz) return;
    tz.durationLeft -= dt;
    const pulse = 1 + Math.sin(this.elapsed * 6) * 0.05;
    tz.mesh.scale.setScalar(pulse);

    const d = Math.hypot(this.playerPos.x - tz.pos.x, this.playerPos.z - tz.pos.z);
    if (d <= 2.2) {
      tz.holdTime += dt;
      if (tz.holdTime >= 10) {
        this.clearTriageZone();
    this.multiKillCount = 0;
    this.multiKillTimer = 0;
    this.flashlightOn = true;
    this.flashlight.visible = true;
    this.heartbeatTimer = 0;
        this.copays += 300;
        this.score += 500;
        awardCmeCredits(5);
        this.hud.popCopays(300);
        fpsAudio.playPowerUp(false);
        fpsHaptics.success();
        this.hud.showBanner('TRIAGE COMPLETE', '+$300 COPAYS • +5 CME CREDITS', 2.4);
        return;
      }
    }
    if (tz.durationLeft <= 0) {
      this.clearTriageZone();
    this.multiKillCount = 0;
    this.multiKillTimer = 0;
    this.flashlightOn = true;
    this.flashlight.visible = true;
    this.heartbeatTimer = 0;
    }
  }

  private updateTitleCamera(dt: number): void {
    this.clinic.update(dt, this.elapsed, false);
    this.dustPoints.rotation.y = this.elapsed * 0.015;
    this.viewModel.root.visible = false;
    // Landscape orbits in front of the desk; a portrait phone stands back on a wider lens to hold doors and sign
    const shot = titleShot(window.innerWidth, window.innerHeight, this.elapsed);
    if (Math.abs(this.camera.fov - shot.fov) > 0.01) {
      this.camera.fov = shot.fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.set(...shot.position);
    this.camera.lookAt(...shot.target);
  }

  private readonly loop = (): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;
    this.elapsed += dt;

    if (this.mode === 'title') {
      this.updateTitleCamera(dt);
    } else if (this.mode === 'playing') {
      this.viewModel.root.visible = true;
      this.updatePlaying(dt);
    }

    if (this.ultraQuality) {
      const p = getGraphicsPreset(true);
      this.cinemaPass.uniforms.uTime.value = this.elapsed;
      this.cinemaPass.uniforms.uChroma.value = computeDynamicChroma(
        p.chromaBase,
        this.damageFlash,
        this.isDowned,
        this.slideTimer > 0,
      );
      this.cinemaPass.uniforms.uDesat.value = this.isDowned ? 0.55 + Math.sin(this.elapsed * 6) * 0.15 : 0;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private disposed = false;

  /** Swaps in the scanned Waiting Room once its files are here; without them the code-made room stays. */
  private async loadWaitingRoomArt(): Promise<void> {
    try {
      const { installWaitingRoomArt } = await import('./waitingRoomArt');
      const art = await installWaitingRoomArt(this.renderer, this.scene, this.clinic.waitingSlots, [this.camera, this.dustPoints], () => this.disposed);
      if (!art) return;
      this.canisterField?.dress('canister_waiting', (group, kind) => art.dressCanister(group, kind));
      this.viewModel.setSprayerArt(art.sprayer);
    } catch (err) {
      console.warn('Waiting Room art did not load; keeping the built-in room', err);
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    delete (window as unknown as { __fpsDebug?: unknown }).__fpsDebug;
    fpsAudio.dispose();
    this.hud.dispose();
    this.canisterField?.dispose();
    this.renderer.dispose();
  }
}
