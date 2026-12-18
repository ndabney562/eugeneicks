export interface MicrobeMaterialSpec {
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  sheen: number;
  sheenRoughness: number;
  iridescence: number;
  iridescenceIOR: number;
  emissiveIntensity: number;
}

export interface PapCamoSpec {
  emissiveHex: number;
  emissiveIntensity: number;
  clearcoat: number;
  clearcoatRoughness: number;
  iridescence: number;
  iridescenceIOR: number;
  metalnessBoost: number;
  roughnessScale: number;
}

export function getMicrobeMaterialSpec(isBoss: boolean, shape: string): MicrobeMaterialSpec {
  if (shape === 'shell') {
    return {
      roughness: 0.22,
      metalness: 0.56,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      sheen: 0.2,
      sheenRoughness: 0.5,
      iridescence: isBoss ? 0.65 : 0.45,
      iridescenceIOR: 1.42,
      emissiveIntensity: isBoss ? 0.45 : 0.26,
    };
  }

  return {
    roughness: 0.18,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    sheen: 0.55,
    sheenRoughness: 0.35,
    iridescence: isBoss ? 0.85 : 0.55,
    iridescenceIOR: 1.34,
    emissiveIntensity: isBoss ? 0.48 : 0.28,
  };
}

export function getPapCamoSpec(tier: number): PapCamoSpec {
  if (tier <= 0) {
    return {
      emissiveHex: 0x000000,
      emissiveIntensity: 0,
      clearcoat: 0.25,
      clearcoatRoughness: 0.26,
      iridescence: 0,
      iridescenceIOR: 1.3,
      metalnessBoost: 0,
      roughnessScale: 1.0,
    };
  }

  if (tier === 1) {
    return {
      emissiveHex: 0x38bdf8,
      emissiveIntensity: 0.48,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
      iridescence: 0.45,
      iridescenceIOR: 1.38,
      metalnessBoost: 0.18,
      roughnessScale: 0.78,
    };
  }

  return {
    emissiveHex: 0xd946ef,
    emissiveIntensity: 0.95,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    iridescence: 1.0,
    iridescenceIOR: 1.52,
    metalnessBoost: 0.28,
    roughnessScale: 0.65,
  };
}
