# Handoff: EUGENEICKS

- **Goal:** Take EUGENEICKS from "works" to an App Store-ready iPhone and iPad game, and keep closing the gaps in
  `docs/COMPETITIVE.md` in order, one PR each. Owner: Noah. Ask him before anything creative, irreversible or
  public-facing. Standing order "always merge": merge green PRs without asking.
- **Done:** 2026-12-20..22: PRs #28–#44 merged on `main` (`d673a55`: Waves 14–18 & 34, visual teardown overhaul, iCloud saves, Game Center, D1 leaderboard). Older history in `docs/HANDOFF-ARCHIVE.md`.
- **In progress:** **EUGENEICKS 3D Waiting Room R4 PASSED 7.0/10** (2026-12-26, branch `antigravity/waiting-room-polish`, local commit; App Store 1.0 (53) history in `docs/HANDOFF-ARCHIVE.md`).
- **Next step (exact):** WR. [2026-12-26, Opus 5.6 pass + R4 blind review -> **7.0/10**]
  - Worktree: `_worktrees/eugeneicks-waiting-room` (`assets-src/` 90 MB untracked, exists only here; never commit it or `node_modules`).
  - Verified (`npm run build && npm run test:unit`): **67/67 files, 346/346 tests passed** (+4 new layout/framing tests); `eugeneicks-shots-r4.mjs` **`SHOTS_DONE ZERO_ERRORS`** (all new WebGL shaders compiled cleanly).
  - **Fresh blind review R4 (11 shots in brain scratch `eugeneicks-shots-r4/`): 7.0/10 overall** (Desktop **7.5**, Phone **6.3** [Land **6.6**, Port **5.9**]; Lighting **7.4**, Materials **7.6**, Props **7.5**, Viewmodel **5.8**, HUD **6.2**). Prior scores: R1 4.8 -> R2 4.6 -> R3 4.8 -> **R4 7.0**.
  - **Remaining items before PR / 9.5 bar:** (1) readable melee wipe prop/arc VFX (`desktop-melee.png` only tilts the bottle ~10°); (2) declutter 8-button mobile cluster & add left-thumb movement cue (`DEC 2` nearly tangent to `PURGE`); (3) portrait viewmodel offset & title framing (emphasize reception over foreground chairs/blurry magazine); (4) remove duplicate `WAITING ROOM & RECEPTION` banner/compass line & show minimap consistently in landscape; (5) upgrade grey trash bin, spray wall splatter, desktop pause controls/toggles, and vent behind `EUGENEICKS` logo. Then rebase onto `origin/main` & PR.
  - **2026-12-26 Noah feedback:** `"I agree that the eugeneicks graphics are not there yet."` Next pass needs a real visual/material/lighting leap alongside fixing the melee swing and mobile HUD.
  - TF. [Assigned: Claude Code; WAITING for Noah's score/merge] TestFlight 3D upload (`testflight-release`, not App Review).
  0. [Assigned: Claude Code] 2026-11-04: still WAITING_FOR_REVIEW (submitted 2026-11-03 22:10 UTC). Check the review: `ASC_KEY=~/Downloads/AuthKey_8N39839RBM.p8 ASC_ISSUER=<Noah's issuer ID>`
  then `appStoreVersions` state (scripts in `~/Desktop/AI.Stuff/Apps.Games/Local.Stuff/eugeneicks/app-store-listing/`).
  If Apple rejects it, read the Resolution Center message (Noah pastes it) and fix.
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
- **Last test result:** `Local (Noah's Mac): typecheck, build, unit 206/206, smoke 207/0, regression 162 passed, \`swift test\` 29/29, \`xcodebui` → result unknown (2026-11-02T09:32:04-0500)
- **Last commit hash:** 2f019ba
- **Model + timestamp:** claude / 2026-12-26T06:48:29-0500
<!-- /hivemind:auto -->
