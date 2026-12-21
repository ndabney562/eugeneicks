import { describe, expect, it } from 'vitest';
import {
  AUDIO_CUE_SPECS,
  loadAudioCaptionsEnabled,
  pruneExpiredCaptions,
  pushAudioCaption,
  saveAudioCaptionsEnabled,
  type AudioCaption,
} from '../../src/fps/accessibilityAudio';

describe('FPS Wave 19 audio captions accessibility', () => {
  it('persists toggle state safely in storage', () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    };
    expect(loadAudioCaptionsEnabled(mockStorage)).toBe(false);
    saveAudioCaptionsEnabled(true, mockStorage);
    expect(loadAudioCaptionsEnabled(mockStorage)).toBe(true);
    saveAudioCaptionsEnabled(false, mockStorage);
    expect(loadAudioCaptionsEnabled(mockStorage)).toBe(false);
  });

  it('deduplicates same-kind cues and caps active queue at 3', () => {
    let q: AudioCaption[] = [];
    q = pushAudioCaption(q, 'boss', 1000, 1);
    q = pushAudioCaption(q, 'perk', 1100, 2);
    q = pushAudioCaption(q, 'powerup', 1200, 3);
    q = pushAudioCaption(q, 'exfil', 1300, 4);
    expect(q).toHaveLength(3);
    expect(q.map((c) => c.kind)).toEqual(['perk', 'powerup', 'exfil']);

    // Re-triggering an existing kind refreshes it without duplicating
    q = pushAudioCaption(q, 'perk', 1400, 5, '[CHIME] Speed Cola!');
    expect(q).toHaveLength(3);
    expect(q[q.length - 1].text).toBe('[CHIME] Speed Cola!');
  });

  it('prunes expired captions by timestamp', () => {
    let q: AudioCaption[] = [];
    q = pushAudioCaption(q, 'reloadPerfect', 1000, 1);
    const expiry = 1000 + AUDIO_CUE_SPECS.reloadPerfect.durationMs;
    expect(pruneExpiredCaptions(q, expiry - 1)).toHaveLength(1);
    expect(pruneExpiredCaptions(q, expiry)).toHaveLength(0);
  });

  it('wires all 8 AudioCueKind triggers into FpsGame.ts', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const fpsGame = fs.readFileSync(path.resolve(process.cwd(), 'src/fps/FpsGame.ts'), 'utf8');
    for (const kind of Object.keys(AUDIO_CUE_SPECS)) {
      expect(fpsGame).toContain(`pushAudioCue('${kind}'`);
    }
  });
});
