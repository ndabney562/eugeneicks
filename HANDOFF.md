# Handoff: EUGENEICKS

- **Goal:** Take EUGENEICKS from "works" to an App Store-ready iPhone and iPad game, and keep closing the gaps in
  `docs/COMPETITIVE.md` in order, one PR each. Owner: Noah. Ask him before anything creative, irreversible or
  public-facing. Standing order "always merge": merge green PRs without asking.
- **Done:** 2026-12-20, PRs #28–#44 merged on `main` (`d673a55`) + **Wave 17 Active Reload** (`gemini/fps-wave17-perfect-pour`):
  - **2026-12-22 Wave 18 Mystery Med-Crate (`claude/fps-wave18-med-crate`, Claude):** the three $350 crates are now ONE $950 Med-Crate that moves between unlocked rooms (Central Hall, Waiting Room, Exam 5, Breakroom) after 3-5 rolls or 3 rounds, with a beam to a ceiling ring and a rising weapon cycle. New 3D-only Wonder Weapon **UV-C Arc Railgun** (pierces 8, kills arc to 2 neighbours, max 6). Central Hall status monitor (crate room, power, traps, wave threat), bottom-left kill feed, and a 1.5s crimson boss entrance with klaxon and nameplate (respects reduced motion). Rules in `src/fps/wave18Clinic.ts`, meshes in `src/fps/medCrate.ts`, tests `tests/unit/fps-wave18-mystery-box.test.ts`. The railgun stays out of `src/data/equipment.ts` so 2D never sees it.
  - **2026-12-21 Wave 34 Combat Feel (`claude/fps-wave34-combat`, Claude):** ADS from right-click, Shift (when not moving forward; Shift+forward stays sprint), touch ADS button or gamepad LT, with 0.6x spread, tighter FOV, centred viewmodel and brighter laser; 1.5x nucleus crits with `CRIT n` numbers, metallic crunch and double-chevron hitmarker; two destructible O2/Cryo canisters each in Waiting Room, Central Lab and Ambulance Bay (hit one leaks, hit two detonates; respawn each round). Rules in `src/fps/wave17Combat.ts` (named for the executor's step), meshes in `src/fps/canisters.ts`, tests `tests/unit/fps-wave17-combat.test.ts`.
  - **2026-12-20 Wave 17 (`gemini/fps-wave17-perfect-pour`, Gemini App):** Active Reload ("PERFECT POUR") timing bar (`0.45–0.68` sweet spot) on second `[R]`/touch REFILL press (`src/fps/activeReload.ts`, `src/fps/FpsGame.ts`, `src/fps/hud.ts`, `tests/unit/fps-active-reload.test.ts`): sweet-spot hit finishes refill instantly and grants **FRESH BOTTLE (+25% DMG, 5s)** with HUD badge, medal & FOV punch; mistimed press triggers **SPILLED** (`+0.45s` delay + camera shake). Verified `tsc --noEmit && vite build && verify-web-bundle` + 47/47 unit suites (261 tests).
  - **2026-12-20 Visual Overhaul (teardown fixes):** Fixed all 4 pixel-verified defects from `visual_teardown_2026-12-18.md`: lifted crushed-black drywall/ceiling albedos, `HemisphereLight`/`AmbientLight` fill, IBL, fog, troffer range/decay & `CinemaGradeShader` (`src/fps/textures.ts`, `src/fps/FpsGame.ts`, `src/fps/graphicsPresets.ts`, `src/fps/clinicBuilder.ts`); softened ceiling pinhole normal noise & airborne dust motes to soft radial sprites; moved Waiting Room IV stand to `(14.85, 0, 21.65)` clear of `EUGENELAND` & `HALLWAYS` signs; moved `EUGENEICKS` title hero into upper drop-ceiling space & updated title camera framing (+ portrait `@media (max-width: 640px)` pill wrap) so zero overlap occurs with `BLEACH SOAKER` or viewport edges; redesigned `createChalkWallBuyTexture` (512×320 unclipped ellipse, softer `emissiveIntensity`, raised clear of bumper rail) to eliminate the harsh rectangular glow box; rebuilt `addDoor` with two distinct leaves, central astragal seam, framed vision-lite windows, proud stainless panic crash-bars/latch standoffs, push-plates, kick-plates, hydraulic closers, and crisp `HALLWAYS $250 COPAYS` plaque clear of bezel & hardware — batched by material via `mergeGeometries` (51 → 9 meshes/door).
  - **PR #28 (Wave 2):** Main Power Switch, UV-C & X-Ray Clinic Traps, Rotating Bosses, 3-Switch Protocol Omega Easter Egg, Bio-Decoys, AI Scribe Drone, Classic 2D mode preserved via `?mode=2d`.
  - **PR #29 (Wave 3):** Quick Melee / Sanitizing Wipe (`V` + touch `WIPE`, +$130 Copays), camera pitch-kick + FOV punch, 3D microbe HP bars, doorway-aware BFS pathfinding, `$650` Upstairs Wing + 18-step 3D stairwell, **Ionizer 9000** Wonder Weapon, signature boss mechanics, adaptive synth score, UTC Daily Shifts, CME Credits, and online Leaderboard modal/submit.
  - **PR #30 (Wave 4):** 3D Graphics & Lighting Overhaul (Sobel tangent-space `normalMap`s, camera-mounted Tactical Flashlight `SpotLight` with 1024×1024 shadows, ACES Filmic exposure, bloom, 3D door jambs, dispensers & IV stands), `$550` **Ambulance Bay** wing, **CME Armory** meta-progression, **Code-Blue Triage** hold-zone objectives, and Weapon Inspect (`I`).
  - **PR #31 (Wave 5):** Exterior starlit night-sky & volumetric streetlights in the Ambulance Bay, pooled dynamic explosion point-light flashes, distinct 3D boss crowns/halos, and Native iOS 3D mode + `fpsGameOver` Game Center bridge (`BridgeMessage.swift`, `GameStore.swift`).
  - **PR #32 (Wave 6, `cdfbf46`):** Emergency bulkhead strobes, PaP energy camo, upstairs/Ambulance Bay wall-buys, `T` flashlight toggle, multi-kill medals, and low-HP heartbeat.
  - **PR #33 (Wave 7, `17cd007`):** Peroxide Foamer 3D viewmodel, slow FX & crate pool, `tests/unit/fps-persistence.test.ts`.
  - **PR #34 (`9e72561`, AAA Visual & Open-Barricade Overhaul):** Carved real outer-wall window openings (`addOuterWallWithOpenings`) with recessed dark exterior breach alcoves + emerald rim backlights so approaching/tearing microbes are directly visible and shootable through window planks (plus clear view from `front_entrance` to the Ambulance Bay courtyard); eliminated white weapon/glove blowout (forward flashlight mount, dark charcoal clinical jacket, teal scrubs, nitrile gloves); fixed Waiting Room poster/TV/conduit spacing and floating chair legs; upgraded waxed terrazzo specular floors, crooked overhead troffer with volumetric light cones, pulsing crimson beacon cage light, door mullions + `QUARANTINE` caution thresholds, environmental storytelling props (toppled chair, intake sheets, textured magazines + coffee spill, biohazard bin, IV stand); added OLED ECG smartwatch, brass 85 PSI sprayer gauge, braided internal siphon tube, tritium sights, and single-pass `CinemaGradeShader` vignette/contrast pass.
  - **PR #39 (Wave 13, `de6ec44`):** CoD Chemical Ammo Mods (Cryo-Mist, Bio-Shock 3rd-hit 2-target arc, Chlorine Burn 14 DPS DOT) + Central Lab `$400` Chem-Mod Bench + `.hud-mod-pill` + Gel Launcher blast mod support.
  - **Wave 14 (`bbf292d`, PR #41):** CoD × GTA 6 AAA Graphics & Rendering Overhaul (`src/fps/graphicsPresets.ts`, `tests/unit/fps-graphics-preset.test.ts`): custom multi-toned procedural clinic neon IBL (`buildClinicEnvironment`), `MeshPhysicalMaterial` wet clearcoat terrazzo & asphalt floors + 8 reflective wet puddle decals (`createWetPuddleTexture`), `512×512` optical Fresnel tactical flashlight gobo (`createFlashlightCookieTexture`) with `2048×2048` soft shadows, single-pass `CinemaGradeShader` with 4-tap HDR-safe CAS sharpening + dynamic radial chromatic aberration + anamorphic lens streaks + Last Stand desaturation, hospital cove baseboards/steel chair-rails/red sprinkler pipes/ceiling beams, GTA 6–style Ambulance Bay night rain + moonlight + distant neon city skyline + ambulance headlights cutting through rain, drifting floor fog wisps, and `MeshPhysicalMaterial` clearcoat nitrile gloves.
  - **Wave 15 (`542a7c1`, PR #42):** AAA Sculpted Type-III Ambulance (sloped hood, slatted chrome grille, bullbar bumper, tilted windshield + A-pillars, side mirrors, alloy wheel hubs + fenders, amber clearance lights, EMS side cross/stripe, rear chevron tail, and alternating live red/blue lightbar flares + `PointLight`), clinic architectural emergency props (double-sided overhead `EXIT` signs, clearcoat crimson fire extinguishers, glowing `AED` cabinets, brushed-steel doorway corner guards), wet iridescent `MeshPhysicalMaterial` microbe membranes (`src/fps/aaaMaterials.ts`, `src/fps/enemies.ts`), and iridescent Pack-a-Punch mastery camos (`src/fps/weapons.ts`, `tests/unit/fps-aaa-materials.test.ts`).
  - **Wave 16 (`feat/fps-wave16-tactical-optics-storm-bio-pods`):** Tactical rail laser sight module + additive color-reactive beam (emerald default, PaP magenta/gold, Cryo/Bio-Shock/Chlorine Ammo Mod colors) (`src/fps/tacticalFx.ts`, `src/fps/weapons.ts`), pooled right-side ejected spent cartridges/mist capsules + persistent fading wall impact decals (`src/fps/particles.ts`, `src/fps/FpsGame.ts`), rotating industrial ceiling ventilation fans (Waiting Room, Central Lab, Central Hall), Central Lab glowing clearcoat Bio-Containment Specimen Pods, and GTA 6–style deterministic Ambulance Bay night storm double-flash lightning (`src/fps/clinicBuilder.ts`, `tests/unit/fps-tactical-fx.test.ts`).
  - **Earlier (2026-11-04, PR #23 merged, 109ff4d):** the offline PWA sound check (`tests/e2e/pwa.spec.ts`) now waits 30 s on WebKit. CI `build-and-smoke-test` passed on both runs.
  - 2026-11-03: App Store Connect record created (Noah); Claude uploaded Game Center (34 achievements, 3 leaderboards).
  - 2026-11-02: the game moved to a fresh public repo, `ndabney562/eugeneicks`, with one starting commit. Noah wanted
    the game's former name and Eugene's real surname gone everywhere (locally and online). Eugene has no surname in
    the game now (chart and germs say EUGENE), the clinic is EugeneLand Urgent Care, the bundle ID is
    `com.ndabney562.eugeneicks`, the iOS project is `ios/Eugeneicks.xcodeproj` with the `EugeneicksKit` package, and the
    web saves start fresh (no migration, Noah's call). The title poster's bottle labels and name badge were painted
    plain. Earlier history is in `docs/HANDOFF-ARCHIVE.md`.
  - Included in the first commit: game controllers and the competitive scorecard, and iPad support (HUD and Locker
    fit checks at iPad sizes, 13" iPad screenshots).
  - Leaderboard: new D1 database `eugeneicks-leaderboard-db` (empty, created 2026-11-02); `worker/wrangler.toml`
    points at it. The worker `eugeneicks-leaderboard` is deployed (https://eugeneicks-leaderboard.eugeneicks.workers.dev);
    the old repo, worker and database are deleted.
  - 2026-11-02, PR #3: walking feet. Two tinted shoes step out from under Eugene, the Pals and patients
    (`src/entities/Walker.ts`, math in `src/core/walk.ts`, tuning in `DISPLAY.walk`). Tatiana floats, so she has none.
    Every shoe is dark grey (`DISPLAY.walk.shoes`); characters, Pals and patient types take an optional `shoes` colour.
    Noah approved the look.
  - 2026-11-02, PR #4: the title's tab pills are 25% bigger, lower and nearer the middle, and the whole pill takes the
    tap (`DISPLAY.titleTabs`). Noah found them hard to press.
- **In progress:** 2026-12-22: **EUGENEICKS 1.0 (53) is REJECTED** (submission 239aab8e, UNRESOLVED_ISSUES). Not
  resubmitted; resubmitting or replying to Apple needs Noah's yes.
  - 2026-11-04: Guideline 2.1, information needed. Noah replied with a screen recording; resubmitted 2026-11-05.
  - 2026-11-16: **Guideline 4.3(a), Design, Spam** (reviewed on iPad Air 11" M3): binary, metadata and/or concept
    similar to other developers' apps with only minor differences. Apple asks for distinct content and
    functionality, and warns of longer reviews and account removal for repeated non-compliant submissions.
  - What Apple saw: the 2D game. The app still opens `index.html?native`, which boots 2D Classic, and nothing in the
    app switches to 3D (`src/main.ts`). A new build of `main` as it is would ship 2D again.
  - Before 3D can be the app's game: it has no Game Center achievements and no LARGE TEXT, and its settings, haptics
    and iCloud saves need checking on iPhone and iPad against the listing's claims.
  Store page filled through the API (docs/APP-STORE.md "Store page"); Noah did App Privacy, review contact and the
  Submit. Game Center enabled on the version and all 34 achievements + 3 leaderboards attached to the release.
  PR #20 (controller keys, iOS version 1.0) merged on local checks with Noah's OK.
  - 2026-11-03, PR #14 merged (3a97c4f): PA Jin renamed Jaykwellen (Noah's call; id stays `jin` so saves and unlocks keep working;
    short/chart/surname JAYKWELLEN, fits the roster card and health bar). Feet step half as often
    (`DISPLAY.walk.stride` 46 → 92, Noah: "too fast, make 50% the speed").
  - 2026-11-03: Noah approved LARGE TEXT at 1.3× ("it looked good").
  - 2026-11-03, PR #12 merged (5c63ee8): LARGE TEXT switch in the pause menu (`settings.largeText`,
    `DISPLAY.largeTextScale` 1.3, helper `src/ui/textScale.ts`: wrap a label in `scalable()` and it follows the
    switch live). Scaled: HUD small labels, pause tip, toasts, trap signs, scribe markers, elite tags, boss hints. Not
    scaled on purpose: the bottle readout (it ran into REFILL and SPRAY; the canister level shows the same), menus and
    ChoicePanel cards (already 17 px or more, fixed-height cards). Germs winding up a sneeze or charge show a bobbing
    "!" (`Germ.preUpdate`). Tests: `tests/e2e/accessibility.spec.ts`, LARGE TEXT variants in `hud-fit.spec.ts`,
    `tests/unit/text-scale.test.ts`. Web only; the iOS Settings screen has no LARGE TEXT switch yet.
  - 2026-11-03: iOS CI rerun 41680963554 on main was again not acquired (7th run, GitHub macOS arm64 capacity).
  - 2026-11-03: PR #7 merged (title tabs no longer overlap on narrow phones). It fixes the Pages deploy, which had
    failed since #5 on the menu-design e2e test, so the live site was stuck on the build from before #3.
  - 2026-11-03: iCloud saves (PR #6) passed Noah's iPhone test: he deleted the app, Claude reinstalled it, and his
    record and coins came back from iCloud. Not tried on the iPad (none was plugged in). Merged as ee01a00 on
    2026-11-03 with local checks only: the iOS CI job never got a `macos-26` runner (3 of 3 runs, zero steps), and
    Noah chose "merge now, then fix CI".
  - iOS CI has never run in this repo. PR #10 tried `macos-15` and was closed: it wasn't acquired either, and GitHub's
    annotation says macOS arm64 runners are short on capacity. Keep `macos-26`; rerun the iOS job later
    (`gh run list --workflow ios.yml`, then `gh run rerun <id>`) and check it passes on main's ee01a00.
  - iCloud saves design notes (built in #6): draft merge module at
    `~/Desktop/AI.Stuff/Apps.Games/Local.Stuff/eugeneicks/eugeneicks-cloud-save-draft.ts` (merge rule: records/kills/lifetime
    totals take the max, achievements and purchases union, spendable balances from the device that played last). Plan:
    game posts `{type:'cloudSave', gen, blob}` with each snapshot; app keeps it in `NSUbiquitousKeyValueStore`
    (entitlement `com.apple.developer.ubiquity-kvstore-identifier`), sends the cloud copy to the game on `ready` and on
    external change with a `gen` counter, and ignores posts older than the last `gen` it sent. Merge only on the title
    screen, never mid-shift; reload `progress.ts`/`achievements.ts` state after a merge.
- **Next step (exact):** 0. [Assigned: Claude, "Personal — fix the EUGENEICKS App Store rejection — part 2"]
  2026-12-22 Noah: "Yes, build 3D". Built on `claude/3d-iphone-app`: the app opens the 3D clinic (2D Classic stays
  one tap away, both ways), with the native bridge, Settings sheet, haptics, cloud saves and 3D achievements;
  new listing copy (`app-store-listing/listing.json` outside the repo; old copy kept as `listing-2d-rejected.json`)
  and a 3D screenshot script. **Nothing goes to Apple without Noah's yes** (no upload, no resubmit, no reply).
  The HUD button fix (top buttons off the room name) is cherry-picked from `claude/waiting-room-polish`; that
  branch should rebase after PR #67 merges. Passed: web build, 347 unit tests, smoke 207/0, native e2e 6/6,
  `swift test`, `xcodebuild test`. Reviews: Codex and Gemini unavailable, reviewed blind by Claude (fresh
  context, diff only). Store pictures retaken into `output/app-store/` (git-ignored). PR #67 merged 2026-12-23 (`112a240`).
  Nothing uploaded to Apple. Left: retake
  pictures once the waiting-room polish lands; check iCloud and haptics on a real iPhone; ask Noah to resubmit.
  Minor review notes, not fixed: RESTART SHIFT from pause may keep the old difficulty/Pal until the run ends or
  you quit to the title; Game Center bests now come from the 3D clinic only; an armory upgrade bought on the
  older device can merge back without its CME cost.
  Apple could still call the 3D game spam: wave survival with wall purchases is a familiar format.
  - 1. [Done 2026-11-04] Noah tried the feet and tabs on the iPhone: "looks good".
  - 1a. [Assigned: Claude Code] iOS CI never gets a runner: every run since 2026-11-03 (macos-26 on main, macos-15 on
    `ci/ios-macos-15`) sat with no runner and was cancelled. GitHub's annotation: "The job was not acquired by Runner
    of type hosted even after multiple attempts" / "Due to capacity constraints, jobs targeting macOS arm64 runners
    may experience longer queue times". It's GitHub's capacity, not this repo, so switching the macOS label doesn't help.
    Until it clears, local `swift test` and `xcodebuild test` on Noah's Mac are the iOS gate. Don't add a self-hosted
    runner: the repo is public, so outside PRs could run code on the Mac.
  - 2. [Done 2026-11-04] Noah tried the slower feet and the "!" on a Sneezer: "looks good". Optional follow-up: a LARGE
    TEXT switch in the app's native Settings screen (needs `ios/` changes, so iOS CI).
  - 3. [Done 2026-11-03] App Store Connect record EUGENEICKS (app ID 6830328638, SKU `eugeneicks`). Game Center on, 34
    achievements and 3 leaderboards uploaded (re-run dry run: 34 exist, 0 to create). API key: App Manager,
    `~/Downloads/AuthKey_8N39839RBM.p8` (mode 600), issuer ID in Noah's chat; reuse it for TestFlight uploads. The
    script needs `pyjwt cryptography requests` (use a venv).
  - 3a. [Done 2026-11-03] TestFlight 0.35.0 (44) uploaded by Noah from Xcode's Organizer and installed on his iPhone
    as an internal tester. Xcode cloud-signed it, so this Mac still has no distribution certificate: Claude's App
    Manager key can archive but not upload ("Cloud signing permission error"). For later builds, either Noah uploads
    from the Organizer (Claude archives and opens it with `open <xcarchive>`), or Noah makes an Admin API key.
  - 3b. [Done 2026-11-03] Noah played the TestFlight build: Game Center sign-in, achievements and iCloud saves all work.
  - 4. [Done 2026-11-03] Noah: a Bluetooth controller moves Eugene in the app. PR #20 adds `GCSupportsControllerUserInteraction`
    and `GCSupportedGameControllers` (ExtendedGamepad) to `ios/Config/Info.plist`.
  - 5. [Assigned: Noah] Delete the old app from the iPhone (its bundle ID changed, so the new build installs alongside).
- **Blockers:** Cloudflare deploys and GitHub repo deletion are blocked for Claude (auto-mode check, missing `delete_repo` scope); Noah runs those.
  GitHub's macOS runners are short on capacity: iOS CI run 41485107835 was never picked up (no code failure).
- **Last test result:** 2026-12-20, Noah's Mac, `antigravity/visual-overhaul-teardown-fixes` (PR #44, branched from `19dc9d1`):
  - `npm run build && npm run test:unit && npm run smoke` + `npx playwright test tests/e2e/fps3d.spec.ts`: passed (`46/46` unit files, `256/256` tests, `207/0` smoke, `2/2` fps3d); `test-receipt.sh` re-run after P2 door-batching fix (`mergeGeometries`, 51 → 9 meshes/door).
  - Live WebKit screenshot audit (`1280×720` title t=0/t=4, spawn, close-up doors/wall-buy, right flank; `852×393` mobile landscape title/gameplay; `390×844` portrait title): `0` console/page errors; confirmed pixel-identical merged double doors, readable walls/ceiling, zero IV pole/sign/title collisions, zero wall-buy glow box, and clean narrow-phone pill wrapping.
- **Last commit hash:** 277fe8d (base `19dc9d1`; door-batching P2 fix pushed on top to PR #44).
- **Model + timestamp:** antigravity (Gemini 4 Neon), 2026-12-20T10:03:00-0500.

## Read first
- CLAUDE.md, AGENTS.md, PROJECT.md, docs/ROADMAP.md, docs/MY_CONTRIBUTIONS.md, docs/APP-STORE.md.

<!-- hivemind:auto -->
- **Last test result:** `git add HANDOFF.md docs/CHANGELOG.md ios/Eugeneicks/Services/WebGameHost.swift scripts/app-store-screenshots.mjs src/fps` → Tests  11 passed (11) (2026-12-23T02:52:37-0500)
- **Last commit hash:** 1669c0a
- **Model + timestamp:** claude / 2026-12-23T05:04:24-0500
<!-- /hivemind:auto -->
