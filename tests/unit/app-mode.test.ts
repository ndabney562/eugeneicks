import { describe, expect, it } from 'vitest';
import { chooseAppMode, modeSearch } from '../../src/core/appMode';

const base = { param: null, native: false, saved: null, force2d: false };

describe('chooseAppMode', () => {
  it('opens the 3D clinic in the iPhone app by default', () => {
    expect(chooseAppMode({ ...base, native: true })).toBe('3d');
  });

  it('opens the 3D clinic on the web by default', () => {
    expect(chooseAppMode(base)).toBe('3d');
  });

  it('remembers 2D Classic in the app', () => {
    expect(chooseAppMode({ ...base, native: true, saved: '2d' })).toBe('2d');
  });

  it('lets the address win over what was saved', () => {
    expect(chooseAppMode({ ...base, native: true, saved: '2d', param: '3d' })).toBe('3d');
    expect(chooseAppMode({ ...base, native: true, saved: '3d', param: '2d' })).toBe('2d');
  });

  it('keeps tests that force 2D on 2D', () => {
    expect(chooseAppMode({ ...base, force2d: true })).toBe('2d');
  });
});

describe('modeSearch', () => {
  it('keeps the app flag and the other options when switching', () => {
    expect(modeSearch('?native&god&mode=3d', '2d')).toBe('?native&god&mode=2d');
    expect(modeSearch('', '3d')).toBe('?mode=3d');
  });
});
