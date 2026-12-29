# EUGENEICKS Open Graph & App Store Listing Count Audit

- **Date:** 2026-12-28
- **Queue ID:** `GQ-2026-12-26-88`
- **Scope:** Align `index.html` `og:description` with live playable roster count and audit `app-store-listing/listing.json` counts against `src/data/characters.ts`, `src/data/scribes.ts`, and `src/data/achievements.ts` (no publishing or App Store uploads).

## Code Change Applied

- **`index.html` (line 18):** Updated `og:description` from `"Four Pals. One chaotic clinic. Clock in for a free, touch-first survival game."` to `"12 playable Pals. One chaotic clinic. Clock in for a free, touch-first survival game."`

## `app-store-listing/listing.json` Count Audit

| Category | Live Code Source & Count | `app-store-listing/listing.json` Copy | Status & Recommended Update |
|---|---|---|---|
| **Playable Pals** | `src/data/characters.ts` — **12 playable Pals** (`CHARACTERS` array: 12 entries) | `"• Play as Eugene, Derick, Julian or Theo, each with a different edge"` | **MISMATCH:** Lists only 4 Pals instead of 12. Update bullet before next App Store submission to reflect all 12 playable Pals (e.g., *"Play as 12 unlockable Pals—including Eugene, Derick, Julian, and Theo—each with a different edge"*). |
| **Helpers / Scribes** | `src/data/scribes.ts` — **6 helpers** (`omar`, `alan`, `donald`, `selina`, `elaine`, `alexandra` / Tatiana) | `"• Turn the clinic on them: fire the X-ray pulse gate, shoot an oxygen tank, call your scribes"` | **OK (no numeric mismatch):** Copy does not state a specific count, so it is not factually wrong; optionally mention all 6 clinic helpers when refreshing copy. |
| **Achievements** | `src/data/achievements.ts` — **34 achievements** (`firstKill` through `shiftComplete`) | `"• Game Center leaderboards and achievements, iCloud saves across iPhone and iPad"` | **OK (no numeric mismatch):** Copy does not state a specific count, so no outdated `"27"` figure appears in `listing.json`. |
