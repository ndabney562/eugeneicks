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

/**
 * Where the held weapon moves on a tall screen so all of it shows; full strength from phone width down. Far enough
 * in and down-range that the wrist and sleeve run off the bottom-right corner instead of being cut by the right edge.
 */
const PORTRAIT_HIP: HipOffset = { x: -0.118, y: 0.03, z: -0.3 };

/** Hip-fire only: the caller fades it out while aiming, so the sights still line up. */
export function portraitHipOffset(width: number, height: number): HipOffset {
  if (width <= 0 || height <= 0 || width >= height) return { x: 0, y: 0, z: 0 };
  const k = Math.min(1, (1 - width / height) / 0.5);
  return { x: PORTRAIT_HIP.x * k, y: PORTRAIT_HIP.y * k, z: PORTRAIT_HIP.z * k };
}

export function startPitch(width: number, height: number): number {
  return width < height ? PORTRAIT_START_PITCH : LANDSCAPE_START_PITCH;
}

export interface TitleShot {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

/** Landscape and desktop title: the slow orbit in front of the reception desk, at the game's own lens. */
const LANDSCAPE_FOV = 74;
/**
 * Portrait title: a phone is too narrow for the orbit to hold both the hallway doors (x 6.4 to 9.6) and the
 * Eugeneland sign (x 13.6 to 16.6) on the north wall. The camera stands in the seating area at standing height,
 * looking north-east past the near chairs, so furniture fills the lower half instead of bare floor.
 */
const PORTRAIT_FOV = 80;
const PORTRAIT_AT: [number, number, number] = [2.6, 1.7, 23.4];
const PORTRAIT_LOOK: [number, number, number] = [9.2, 1.2, 17.64];

export function titleShot(width: number, height: number, elapsed: number): TitleShot {
  if (width > 0 && height > 0 && width < height) {
    const drift = Math.sin(elapsed * 0.18);
    return {
      position: [PORTRAIT_AT[0] + drift * 0.08, PORTRAIT_AT[1] + Math.sin(elapsed * 0.35) * 0.04, PORTRAIT_AT[2] - Math.abs(drift) * 0.05],
      target: [PORTRAIT_LOOK[0] + drift * 0.1, PORTRAIT_LOOK[1], PORTRAIT_LOOK[2]],
      fov: PORTRAIT_FOV,
    };
  }
  const angle = elapsed * 0.12;
  // Frame the Waiting Room hero shot cleanly below the upper EUGENEICKS wordmark with no prop/sign overlap
  return {
    position: [6.8 + Math.cos(angle) * 1.6, 2.02 + Math.sin(elapsed * 0.35) * 0.08, 24.9 + Math.sin(angle) * 0.9],
    target: [11.3, 1.88, 18.4],
    fov: LANDSCAPE_FOV,
  };
}
