import { resumeAudio } from './core/sfx';
import { registerOffline, watchForUpdates } from './core/updates';
import { NATIVE } from './core/native';

const params = new URLSearchParams(window.location.search);
let savedNativeMode: string | null = null;
try {
  savedNativeMode = window.localStorage.getItem('eugeneicks.mode');
} catch {
  savedNativeMode = null;
}
const wants3D = params.get('mode') === '3d' || (params.get('mode') !== '2d' && NATIVE && savedNativeMode === '3d');
const useClassic2D = !wants3D && (
  params.get('mode') === '2d'
  || NATIVE
  || Boolean((window as unknown as { __FORCE_2D__?: boolean }).__FORCE_2D__)
);

// iOS silences audio after calls, Siri or app switches; any touch brings it back.
document.addEventListener('touchend', resumeAudio, { passive: true });
document.addEventListener('pointerdown', resumeAudio, { passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') resumeAudio();
});

// Stop iOS pinch-zoom and double-tap gestures from hijacking the game.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

if (!NATIVE) {
  registerOffline();
  watchForUpdates();
}

if (useClassic2D) {
  void bootClassic2D();
} else {
  void bootFps3D();
}

async function bootFps3D(): Promise<void> {
  const { FpsGame } = await import('./fps/FpsGame');
  const container = document.getElementById('game')!;
  const fps = new FpsGame(container);
  (window as unknown as { fpsGame: InstanceType<typeof FpsGame> }).fpsGame = fps;
}

async function bootClassic2D(): Promise<void> {
  const [
    { default: Phaser },
    { ProvidersScene },
    { viewportSize },
    { DISPLAY },
    { DEBUG },
    { installNativeBridge },
    { applyOrientation, isPortrait, patchForPortrait },
    { BoardScene },
    { LockerScene },
    { LeaderboardScene },
    { BootScene },
    { GameOverScene },
    { GameScene },
    { HudScene },
    { TitleScene },
  ] = await Promise.all([
    import('phaser'),
    import('./scenes/ProvidersScene'),
    import('./core/viewport'),
    import('./config/display'),
    import('./core/debug'),
    import('./core/native'),
    import('./core/orientation'),
    import('./scenes/BoardScene'),
    import('./scenes/LockerScene'),
    import('./scenes/LeaderboardScene'),
    import('./scenes/BootScene'),
    import('./scenes/GameOverScene'),
    import('./scenes/GameScene'),
    import('./scenes/HudScene'),
    import('./scenes/TitleScene'),
  ]);

  function logicalWidth(): number {
    const { width, height } = viewportSize();
    const long = Math.max(width, height);
    const short = Math.min(width, height);
    const aspect = Phaser.Math.Clamp(isPortrait() ? long / short : width / height, DISPLAY.minAspect, DISPLAY.maxAspect);
    return Math.round(DISPLAY.logicalHeight * aspect);
  }

  applyOrientation();

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: DISPLAY.backgroundColor,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: logicalWidth(),
      height: DISPLAY.logicalHeight,
    },
    ...(DEBUG.fpsLimit ? { fps: { limit: DEBUG.fpsLimit } } : {}),
    physics: { default: 'arcade', arcade: { debug: false } },
    input: { activePointers: 3 },
    render: { antialias: true, powerPreference: 'high-performance' },
    scene: [BootScene, ProvidersScene, TitleScene, GameScene, HudScene, GameOverScene, BoardScene, LockerScene, LeaderboardScene],
  });

  patchForPortrait(game);

  let appliedWidth = 0;
  let appliedHeight = 0;
  const resize = () => {
    const size = viewportSize();
    appliedWidth = size.width;
    appliedHeight = size.height;
    applyOrientation();
    game.scale.setGameSize(logicalWidth(), DISPLAY.logicalHeight);
    game.scale.refresh();
  };
  let resizeFrame = 0;
  const scheduleResize = () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(resize);
  };
  window.addEventListener('resize', scheduleResize);
  window.visualViewport?.addEventListener('resize', scheduleResize);
  game.events.on(Phaser.Core.Events.PRE_STEP, () => {
    const size = viewportSize();
    if (size.width !== appliedWidth || size.height !== appliedHeight) resize();
  });
  resize();
  window.addEventListener('orientationchange', () => setTimeout(resize, 300));

  if (NATIVE) installNativeBridge(game);
  (window as unknown as { game: InstanceType<typeof Phaser.Game> }).game = game;
}
