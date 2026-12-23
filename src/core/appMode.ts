/**
 * Which game the page opens: the 3D clinic (the default, and what the iPhone app is) or 2D Classic.
 * The address wins; the app otherwise remembers the player's last choice.
 */
export type AppMode = '3d' | '2d';

const MODE_KEY = 'eugeneicks.mode';

export function chooseAppMode(opts: { param: string | null; native: boolean; saved: string | null; force2d: boolean }): AppMode {
  if (opts.param === '3d' || opts.param === '2d') return opts.param;
  if (opts.force2d) return '2d';
  return opts.native && opts.saved === '2d' ? '2d' : '3d';
}

/** The page's query with `mode` set, keeping the rest (`?native` above all, which the app needs). */
export function modeSearch(search: string, mode: AppMode): string {
  const rest = search.replace(/^\?/, '').split('&').filter((part) => part && !part.startsWith('mode='));
  return `?${[...rest, `mode=${mode}`].join('&')}`;
}

export function savedAppMode(): string | null {
  try {
    return window.localStorage.getItem(MODE_KEY);
  } catch {
    return null;
  }
}

/** Remembers the choice and reloads into it. */
export function switchAppMode(mode: AppMode): void {
  try {
    window.localStorage.setItem(MODE_KEY, mode);
  } catch { /* private mode: the address still switches */ }
  window.location.search = modeSearch(window.location.search, mode);
}
