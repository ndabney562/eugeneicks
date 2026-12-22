/**
 * EUGENEICKS 3D — Wave 35+ Director, ADS Crit Calculator & Gas Canister Chain Guard.
 * Pure ES module (zero DOM/WebGL dependencies; runs in Vitest, Node, or browser).
 */

export const MAX_CHAIN_DEPTH = 4;
export const MAX_HAZARDS_PER_WAVE = 12;

export function buildWavePlan(waveNumber) {
  const wave = Math.max(1, Math.floor(Number(waveNumber) || 1));
  const isBossWave = wave % 5 === 0;
  const baseEnemies = 6 + Math.floor(wave * 1.6);
  const enemyCount = Math.min(60, isBossWave ? baseEnemies + 4 : baseEnemies);
  const hazardCount = Math.min(MAX_HAZARDS_PER_WAVE, 2 + Math.floor(wave / 3));
  const hpMultiplier = Number((1 + (wave - 1) * 0.08).toFixed(3));
  return {
    wave,
    isBossWave,
    enemyCount,
    hazardCount,
    hpMultiplier,
  };
}

export function computeShotDamage({ baseDamage, isAds = false, isCrit = false, distanceMeters = 10 }) {
  const dmg = Math.max(0, Number(baseDamage) || 0);
  const dist = Math.max(0, Number(distanceMeters) || 0);
  const adsBonus = isAds ? 1.15 : 1.0;
  const critMult = isCrit ? 2.0 : 1.0;
  const falloff = dist <= 15 ? 1.0 : Math.max(0.4, 1.0 - (dist - 15) * 0.015);
  const finalDamage = Math.round(dmg * adsBonus * critMult * falloff);
  return {
    finalDamage,
    isCrit: Boolean(isCrit),
    isAds: Boolean(isAds),
    falloff: Number(falloff.toFixed(3)),
    feedbackTier: isCrit ? "crit" : isAds ? "ads_hit" : "normal",
  };
}

export function resolveCanisterChain(canisters, startId, blastRadius = 6.0) {
  const byId = new Map(canisters.map((c) => [c.id, c]));
  if (!byId.has(startId)) {
    return { detonatedIds: [], maxDepthReached: 0 };
  }
  const visited = new Set([startId]);
  const detonatedIds = [startId];
  let frontier = [{ id: startId, depth: 0 }];
  let maxDepthReached = 0;

  while (frontier.length > 0) {
    const nextFrontier = [];
    for (const node of frontier) {
      if (node.depth >= MAX_CHAIN_DEPTH) continue;
      const src = byId.get(node.id);
      for (const candidate of canisters) {
        if (visited.has(candidate.id)) continue;
        const dx = candidate.x - src.x;
        const dz = candidate.z - src.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= blastRadius) {
          visited.add(candidate.id);
          detonatedIds.push(candidate.id);
          const nextDepth = node.depth + 1;
          maxDepthReached = Math.max(maxDepthReached, nextDepth);
          nextFrontier.push({ id: candidate.id, depth: nextDepth });
        }
      }
    }
    frontier = nextFrontier;
  }

  return { detonatedIds, maxDepthReached };
}
