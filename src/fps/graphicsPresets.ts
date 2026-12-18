export interface GraphicsPreset {
  shadowMapSize: number;
  maxPixelRatio: number;
  exposure: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  casStrength: number;
  chromaBase: number;
  rainDrops: number;
  fogWisps: number;
  clearcoatFloors: boolean;
  envIntensity: number;
}

/** Returns calibrated AAA graphics settings for Ultra desktop vs 60fps mobile. */
export function getGraphicsPreset(ultra: boolean): GraphicsPreset {
  if (ultra) {
    return {
      shadowMapSize: 2048,
      maxPixelRatio: 2,
      exposure: 1.04,
      bloomStrength: 0.32,
      bloomRadius: 0.45,
      bloomThreshold: 0.72,
      casStrength: 0.24,
      chromaBase: 0.0014,
      rainDrops: 420,
      fogWisps: 22,
      clearcoatFloors: true,
      envIntensity: 0.72,
    };
  }
  return {
    shadowMapSize: 1024,
    maxPixelRatio: 1.5,
    exposure: 1.0,
    bloomStrength: 0.16,
    bloomRadius: 0.35,
    bloomThreshold: 0.82,
    casStrength: 0.14,
    chromaBase: 0.0008,
    rainDrops: 140,
    fogWisps: 10,
    clearcoatFloors: true,
    envIntensity: 0.56,
  };
}

/** Computes dynamic radial chromatic aberration intensity across combat states. */
export function computeDynamicChroma(
  base: number,
  damageFlash: number,
  isDowned: boolean,
  isSliding: boolean,
): number {
  const boost = Math.max(0, damageFlash) * 0.0055 + (isDowned ? 0.0025 : 0) + (isSliding ? 0.0018 : 0);
  return Math.max(0, Math.min(0.012, base + boost));
}
