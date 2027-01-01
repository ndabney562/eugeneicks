import Phaser from 'phaser';
import { hasNativeHost, postNativeMessage } from './platform';
import { BALANCE } from '../config/balance';
import { ATLAS, ATLAS_UNLOCK_KILLS } from '../data/atlas';
import { CHARACTERS } from '../data/characters';
import { DIFFICULTIES, difficultyById } from '../data/difficulties';
import { GERMS } from '../data/germs';
import { modifierById } from '../data/modifiers';
import { achievementList } from './achievements';
import { applyCloud, localCloud, noteLocalChanges, parseCloud, type CloudSave } from './cloudSave';
import { events, GameEvents, type HealthPayload } from './events';
import { getLeaderboardApiUrl } from './leaderboard';
import { applyVolume } from './music';
import { doctorUnlocked, progress } from './progress';
import { dailyBest, loadSave } from './save';
import { saveSettings, settings, type Settings } from './settings';
import { setSfxMuted } from './sfx';
import { localDate, dailyShift } from './shift';
import { savedShift } from './shiftSave';
import type { AppMode } from './appMode';
import { loadCareerStats } from '../fps/persistence';

/**
 * NATIVE HOST: the iPhone app (ios/) runs this same build inside a WKWebView, opened with `?native`. The game
 * shows its own title screen and menus there, exactly as in a browser. The app adds what the web can't: a
 * SwiftUI Settings sheet (the title's gear asks for it), Game Center (the LEADERBOARD tab asks for it) and
 * haptics, and keeps the saves in iCloud. The game reports back through `webkit.messageHandlers.eugeneicks` (a
 * snapshot of saved progress and a `cloudSave` copy whenever the title shows or progress changes, `ready`, `playing`,
 * `exit`, haptics) and takes settings changes and other devices' saves through `window.eugeneicksNative`. In a
 * browser none of this runs.
 */
export const NATIVE = hasNativeHost();

type NativeMessage = { type: string; [key: string]: unknown };

function post(msg: NativeMessage): void { postNativeMessage(msg); }

/** Settings the app may change from its Settings sheet. */
const SETTABLE: (keyof Settings)[] = ['autoAim', 'twinStick', 'sound', 'music', 'autoRefill', 'reducedMotion', 'character', 'difficulty'];

/**
 * Whichever game is running: the 3D clinic (the app's game) or 2D Classic. The bridge asks it where it is and
 * tells it what the app changed.
 */
export interface GameHost {
  mode: AppMode;
  /** On the title screen, the only time another device's saves are merged in. */
  atTitle(): boolean;
  redrawTitle(): void;
  /** Settings the game keeps itself, reported in place of the shared ones. */
  settings?(): Partial<Settings>;
  settingsChanged?(changes: Partial<Settings>): void;
}

let host: GameHost | undefined;

/** Everything the app reads (Game Center sends new bests and unlocks), read fresh from the saves. */
export function snapshot(): NativeMessage {
  const save = loadSave();
  const prog = progress();
  const date = localDate();
  const best = dailyBest(date);
  const saved = savedShift();
  // Game Center's boards are the 3D clinic's
  const bests = loadCareerStats().byDifficulty ?? {};
  const is3D = host?.mode === '3d';
  return {
    type: 'snapshot',
    version: __APP_VERSION__,
    mode: host?.mode ?? '2d',
    settings: { ...Object.fromEntries(SETTABLE.map((k) => [k, settings[k]])), ...host?.settings?.() },
    pals: CHARACTERS.map((c) => ({ id: c.id, name: c.name, short: c.short, blurb: c.blurb, price: c.price, unlocked: is3D || doctorUnlocked(c.id) })),
    difficulties: DIFFICULTIES.map((d) => ({ id: d.id, name: d.name, blurb: d.blurb, bestScore: 0, bestRound: 0, bestStreak: 0, ...bests[d.id] })),
    totals: { runs: save.runs, totalKills: save.totalKills },
    progress: { credits: prog.credits, nps: prog.nps, bank: prog.bank },
    achievements: achievementList().map(({ def, unlocked }) => ({ id: def.id, name: def.name, how: def.how, unlocked })),
    atlas: ATLAS.map((a) => {
      const germ = GERMS[a.id];
      const kills = prog.kills[a.id] ?? 0;
      const need = germ?.boss ? 1 : ATLAS_UNLOCK_KILLS;
      return { id: a.id, name: germ?.name ?? a.id, note: a.note, kills, need, unlocked: kills >= need };
    }),
    today: {
      date,
      mods: dailyShift(date).mods.map((id) => modifierById(id)).filter((m) => !!m).map((m) => ({ id: m.id, name: m.name, icon: m.icon, blurb: m.blurb })),
      bestScore: best.bestScore, bestRound: best.bestRound, finished: best.finished, firstFinishCme: BALANCE.daily.firstFinishCme,
    },
    savedShift: saved ? { round: saved.round, difficulty: difficultyById(saved.shift.difficulty).name, daily: !!saved.shift.daily, character: saved.character } : null,
  };
}

/**
 * iCloud: the app numbers each copy of the cloud saves it sends (`gen`); every copy the game posts back carries the
 * number of the last one merged in, so the app never uploads saves that haven't taken in what iCloud had.
 */
let cloudGen = 0;
/** A copy from the app waiting for the title screen (merges never happen mid-shift or in another menu). */
let pendingCloud: { copy: CloudSave; gen: number } | undefined;

function sendSnapshot(): void {
  post(snapshot());
  noteLocalChanges();
  post({ type: 'cloudSave', gen: cloudGen, save: localCloud() });
}

/** Merges the waiting copy, if any. True if the saves changed. */
function takePendingCloud(): boolean {
  if (!pendingCloud) return false;
  const { copy, gen } = pendingCloud;
  pendingCloud = undefined;
  cloudGen = Math.max(cloudGen, gen);
  return applyCloud(copy);
}

/** Leaving a shift, the board or the locker: back to the title screen (the app hears `exit` too). */
export function toTitle(scene: Phaser.Scene): void {
  scene.scene.start('Title');
  if (NATIVE) post({ type: 'exit' });
}

/** The title's gear: in the app it opens the SwiftUI Settings sheet. False in a browser (the gear toggles sound there). */
export function openNativeSettings(): boolean {
  if (!NATIVE) return false;
  post({ type: 'openSettings' });
  return true;
}

/**
 * Whether to offer a LEADERBOARD at all: the app has Game Center; a browser needs the online scores server
 * (`?leaderboard=` or `window.__LEADERBOARD_API_URL__`). Until it's deployed, the website hides the tab and button
 * instead of showing a board that's always offline.
 */
export function leaderboardShown(): boolean {
  return NATIVE || !!getLeaderboardApiUrl();
}

/** The LEADERBOARD tab and button: in the app they open Game Center. False in a browser (the web leaderboard shows there). */
export function openNativeGameCenter(): boolean {
  if (!NATIVE) return false;
  post({ type: 'openGameCenter' });
  return true;
}

let lastHp = -1;
let lastHitAt = 0;
const haptic = (kind: string) => post({ type: 'haptic', kind });

/** Game moments the app turns into taps of the Taptic Engine. */
function watchForHaptics(): void {
  events.on(GameEvents.RunStarted, () => { lastHp = -1; post({ type: 'playing' }); });
  events.on(GameEvents.PlayerHealthChanged, ({ hp }: HealthPayload) => {
    const now = performance.now();
    if (lastHp >= 0 && hp < lastHp && now - lastHitAt > 150) {
      lastHitAt = now;
      haptic('hit');
    }
    lastHp = hp;
  });
  events.on(GameEvents.PurgeUsed, () => haptic('purge'));
  events.on(GameEvents.BossSpawned, () => haptic('boss'));
  events.on(GameEvents.BossDefeated, () => haptic('bossDefeated'));
  events.on(GameEvents.RoundCompleted, () => haptic('roundCompleted'));
  events.on(GameEvents.RoomUnlocked, () => haptic('unlock'));
  events.on(GameEvents.ToolUnlocked, () => haptic('pickup'));
  events.on(GameEvents.PowerupPicked, () => haptic('pickup'));
  events.on(GameEvents.AchievementUnlocked, () => haptic('achievement'));
  events.on(GameEvents.PlayerDied, () => {
    haptic('death');
    // The records are written just after; Game Center picks them up
    setTimeout(sendSnapshot, 500);
  });
}

/** What the app can ask for (`window.eugeneicksNative.setSettings({ sound: false })` etc). */
const api = {
  /** Changes settings (unknown keys and wrong types are ignored), applies sound and music, and saves. */
  setSettings(changes: Partial<Settings>): void {
    const target = settings as unknown as Record<string, unknown>;
    const taken: Record<string, unknown> = {};
    for (const key of SETTABLE) {
      const value = (changes as Record<string, unknown>)[key];
      if (value === undefined || typeof value !== typeof target[key]) continue;
      // Only a hired Pal goes on shift (3D has them all), and only a real difficulty
      if (key === 'character' && !(host?.mode === '3d' ? CHARACTERS.some((c) => c.id === value) : doctorUnlocked(String(value)))) continue;
      if (key === 'difficulty' && !DIFFICULTIES.some((d) => d.id === value)) continue;
      taken[key] = value;
      // 3D keeps its own Pal: hiring is a 2D Classic rule
      if (!(key === 'character' && host?.mode === '3d')) target[key] = value;
    }
    saveSettings();
    host?.settingsChanged?.(taken as Partial<Settings>);
    setSfxMuted(!settings.sound);
    applyVolume();
    sendSnapshot();
  },
  /** Sends a fresh snapshot. */
  refresh(): void {
    sendSnapshot();
  },
  /**
   * The saves in iCloud (another device's, merged with this one's last upload), numbered `gen`. On the title screen
   * they're merged now (the title redraws if anything changed); anywhere else, on the next title screen. A copy this
   * build can't read (a newer app's) is ignored, and this device stops uploading until it can.
   */
  applyCloud(value: unknown, gen: number): void {
    const copy = parseCloud(value);
    if (!copy || typeof gen !== 'number' || gen < cloudGen) return;
    pendingCloud = { copy, gen };
    if (!host?.atTitle()) return;
    if (takePendingCloud()) host.redrawTitle();
    else sendSnapshot();
  },
};

function install(next: GameHost): void {
  host = next;
  (window as unknown as { eugeneicksNative: typeof api }).eugeneicksNative = api;
}

/**
 * The 3D clinic's side of the bridge. Returns what to call when its title screen comes up (`titleShown`) and when
 * saved progress changes (`changed`). Does nothing in a browser.
 */
export function installNativeBridge3D(game: Omit<GameHost, 'mode'>): { titleShown(): void; changed(): void } {
  if (!NATIVE) return { titleShown() {}, changed() {} };
  install({ ...game, mode: '3d' });
  events.on(GameEvents.AchievementUnlocked, () => haptic('achievement'));
  return {
    titleShown() {
      if (takePendingCloud()) game.redrawTitle();
      sendSnapshot();
      post({ type: 'ready' });
    },
    changed: sendSnapshot,
  };
}

/**
 * Called once from main.ts. Only does anything inside the app: installs `window.eugeneicksNative`, watches for
 * haptics, and reports in (`snapshot`, then `ready`) every time the title screen comes up.
 */
export function installNativeBridge(game: Phaser.Game): void {
  if (!NATIVE) return;
  install({
    mode: '2d',
    atTitle: () => !!game.scene.isActive('Title'),
    redrawTitle: () => game.scene.getScene('Title').scene.restart(),
  });
  watchForHaptics();
  // The scenes exist once the game is ready; the title screen is created after Boot and after every exit
  game.events.once(Phaser.Core.Events.READY, () => {
    const title = game.scene.getScene('Title');
    // Before the title draws, so it shows the merged saves
    title?.events.on(Phaser.Scenes.Events.START, takePendingCloud);
    title?.events.on(Phaser.Scenes.Events.CREATE, () => {
      sendSnapshot();
      post({ type: 'ready' });
    });
  });
}
