import assert from "node:assert/strict";
import {
  MAX_CHAIN_DEPTH,
  MAX_HAZARDS_PER_WAVE,
  buildWavePlan,
  computeShotDamage,
  resolveCanisterChain,
} from "../src/game/wave35Director.mjs";
import { FocusTrapController } from "../src/ui/focusTrapController.mjs";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

test("Wave 35 boss plan respects hazard and enemy caps", () => {
  const w35 = buildWavePlan(35);
  assert.equal(w35.wave, 35);
  assert.equal(w35.isBossWave, true);
  assert.ok(w35.enemyCount <= 60);
  assert.ok(w35.hazardCount <= MAX_HAZARDS_PER_WAVE);
  assert.ok(w35.hpMultiplier > 3.5);
});

test("ADS + crit shot damage applies bonus and distance falloff without NaN", () => {
  const critAds = computeShotDamage({ baseDamage: 30, isAds: true, isCrit: true, distanceMeters: 10 });
  assert.equal(critAds.finalDamage, 69);
  assert.equal(critAds.feedbackTier, "crit");

  const farShot = computeShotDamage({ baseDamage: 30, isAds: false, isCrit: false, distanceMeters: 100 });
  assert.equal(farShot.falloff, 0.4);
  assert.equal(farShot.finalDamage, 12);
});

test("Gas canister chain detonation caps at MAX_CHAIN_DEPTH", () => {
  const line = Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, x: i * 5.0, z: 0 }));
  const res = resolveCanisterChain(line, "c0", 6.0);
  assert.equal(res.maxDepthReached, MAX_CHAIN_DEPTH);
  assert.equal(res.detonatedIds.length, MAX_CHAIN_DEPTH + 1);
});

test("FocusTrapController wraps Tab / Shift+Tab and restores focus on Escape", () => {
  const trap = new FocusTrapController();
  const controls = ["btn-audio", "btn-sensitivity", "btn-close"];
  const init = trap.activate(controls, "btn-open-settings");
  assert.equal(init.focused, "btn-audio");

  assert.equal(trap.handleKeyDown("Tab", false).focused, "btn-sensitivity");
  assert.equal(trap.handleKeyDown("Tab", false).focused, "btn-close");
  assert.equal(trap.handleKeyDown("Tab", false).focused, "btn-audio");
  assert.equal(trap.handleKeyDown("Tab", true).focused, "btn-close");

  const esc = trap.handleKeyDown("Escape");
  assert.equal(esc.closed, true);
  assert.equal(esc.focused, "btn-open-settings");
  assert.equal(trap.active, false);
});

test("FocusTrapController handles empty modal safely", () => {
  const trap = new FocusTrapController();
  const res = trap.activate([], "trigger");
  assert.equal(res.focused, null);
  assert.equal(trap.handleKeyDown("Tab").handled, false);
  assert.equal(trap.handleKeyDown("Escape").focused, "trigger");
});

console.log(
  "PASS: verify_wave35_pack",
  JSON.stringify({ tests_passed: passed, max_chain_depth: MAX_CHAIN_DEPTH, max_hazards: MAX_HAZARDS_PER_WAVE })
);
