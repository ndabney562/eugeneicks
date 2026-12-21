/**
 * Wave 19: Closed-Caption & Visual Audio-Cue Accessibility System.
 * Surfaces key non-visual combat and objective sound cues as compact,
 * timestamped HUD captions with priority sorting, TTL expiry, and
 * localStorage toggle persistence.
 */

export type AudioCueKind =
  | 'boss'
  | 'reloadPerfect'
  | 'reloadSpill'
  | 'lowHealth'
  | 'exfil'
  | 'perk'
  | 'powerup'
  | 'round';

export type CaptionPriority = 'normal' | 'high' | 'critical';

export interface AudioCaption {
  id: number;
  kind: AudioCueKind;
  text: string;
  priority: CaptionPriority;
  expiresAtMs: number;
}

export interface AudioCueSpec {
  kind: AudioCueKind;
  text: string;
  priority: CaptionPriority;
  durationMs: number;
}

export const AUDIO_CUE_SPECS: Record<AudioCueKind, AudioCueSpec> = {
  boss: { kind: 'boss', text: '[BOSS ALERT] Practice Manager inbound', priority: 'critical', durationMs: 3600 },
  reloadPerfect: { kind: 'reloadPerfect', text: '[SFX] Perfect Pour — +25% DMG', priority: 'normal', durationMs: 2200 },
  reloadSpill: { kind: 'reloadSpill', text: '[SFX] Bottle Spill — Slow Refill', priority: 'high', durationMs: 2400 },
  lowHealth: { kind: 'lowHealth', text: '[HEARTBEAT] Critical Health!', priority: 'critical', durationMs: 2600 },
  exfil: { kind: 'exfil', text: '[RADIO] Exfil Siren Active', priority: 'critical', durationMs: 3400 },
  perk: { kind: 'perk', text: '[CHIME] Perk-a-Cola Activated', priority: 'normal', durationMs: 2200 },
  powerup: { kind: 'powerup', text: '[DROP] Power-Up Collected', priority: 'normal', durationMs: 2200 },
  round: { kind: 'round', text: '[HORN] New Shift Wave Starting', priority: 'high', durationMs: 2800 },
};

const STORAGE_KEY = 'eugeneicks.fps.audioCaptions';
const MAX_ACTIVE_CAPTIONS = 3;

export function loadAudioCaptionsEnabled(storage?: Pick<Storage, 'getItem'> | null): boolean {
  try {
    return storage?.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveAudioCaptionsEnabled(enabled: boolean, storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    storage?.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage failures in private/headless environments
  }
}

export function pushAudioCaption(
  queue: readonly AudioCaption[],
  kind: AudioCueKind,
  nowMs: number,
  nextId: number,
  customText?: string,
): AudioCaption[] {
  const spec = AUDIO_CUE_SPECS[kind];
  const alive = pruneExpiredCaptions(queue, nowMs).filter((c) => c.kind !== kind);
  const entry: AudioCaption = {
    id: nextId,
    kind,
    text: customText ?? spec.text,
    priority: spec.priority,
    expiresAtMs: nowMs + spec.durationMs,
  };
  const merged = [...alive, entry];
  return merged.slice(-MAX_ACTIVE_CAPTIONS);
}

export function pruneExpiredCaptions(queue: readonly AudioCaption[], nowMs: number): AudioCaption[] {
  return queue.filter((c) => c.expiresAtMs > nowMs);
}
