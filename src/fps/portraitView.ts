/** How far (as a fraction of screen height) the aim point rises above centre on tall phone screens. */
const MAX_AIM_SHIFT = 0.115;
/** Portrait opens looking slightly down, so the room fills the frame instead of the ceiling. */
const PORTRAIT_START_PITCH = -0.07;
const LANDSCAPE_START_PITCH = -0.02;

/**
 * A portrait phone keeps the full vertical field of view, so a centred horizon spends the top third on
 * ceiling and hides the room behind the thumb buttons. Sliding the lens up fixes both. The camera's own
 * direction (and so where shots land) does not change. Landscape and desktop return 0.
 */
export function portraitAimShift(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 0;
  const aspect = width / height;
  if (aspect >= 1) return 0;
  return Math.min(MAX_AIM_SHIFT, (1 - aspect) * 0.22);
}

export interface HipOffset {
  x: number;
  y: number;
  z: number;
}

/** Where the held weapon moves on a tall screen so all of it shows; full strength from phone width down. */
const PORTRAIT_HIP: HipOffset = { x: -0.097, y: 0.022, z: -0.28 };

/** Hip-fire only: the caller fades it out while aiming, so the sights still line up. */
export function portraitHipOffset(width: number, height: number): HipOffset {
  if (width <= 0 || height <= 0 || width >= height) return { x: 0, y: 0, z: 0 };
  const k = Math.min(1, (1 - width / height) / 0.5);
  return { x: PORTRAIT_HIP.x * k, y: PORTRAIT_HIP.y * k, z: PORTRAIT_HIP.z * k };
}

export function startPitch(width: number, height: number): number {
  return width < height ? PORTRAIT_START_PITCH : LANDSCAPE_START_PITCH;
}
