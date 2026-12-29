<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ndabney562/ndabney562/main/assets/banners/eugeneicks-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/ndabney562/ndabney562/main/assets/banners/eugeneicks-light.svg">
  <img alt="EUGENEICKS" src="https://raw.githubusercontent.com/ndabney562/ndabney562/main/assets/banners/eugeneicks-dark.svg" width="100%">
</picture>

<br/>

<p><a href="https://ndabney562.github.io/eugeneicks/"><b>Play Live</b></a> · <code>TypeScript · three.js · SwiftUI · Game Center</code> · <a href="#connected-projects">Connected Projects</a> · <a href="https://github.com/ndabney562">← Noah Dabney</a></p>

</div>

> [!TIP]
> **TL;DR:** A funny first-person 3D game about surviving waves of germs in an urgent-care clinic. The original 2D version is still inside as 2D Classic. Playable in your browser or offline on iPhone/iPad with Game Center.

<br/>

<a href="docs/media/gameplay.mp4"><img src="docs/media/gameplay.gif" width="100%" alt="Gameplay clip"></a>

<p align="center"><i>Real gameplay. Tap the clip for the full video.</i></p>

<table>
<tr>
<td width="33%"><img src="docs/media/shot-1.jpg" width="100%" alt="Two giant germs in the waiting room"></td>
<td width="33%"><img src="docs/media/shot-2.jpg" width="100%" alt="Purple germs charging past the benches"></td>
<td width="33%"><img src="docs/media/shot-3.jpg" width="100%" alt="A germ breaking in through the exit door"></td>
</tr>
</table>

It ships two ways from this one repo:

- **iPhone app (`ios/`):** a SwiftUI shell with the game bundled inside. It works offline and adds haptics, a native Settings sheet, and Game Center.
- **Web:** hosted at [ndabney562.github.io/eugeneicks](https://ndabney562.github.io/eugeneicks/).

<a href="https://ndabney562.github.io/eugeneicks/"><img src="https://raw.githubusercontent.com/ndabney562/ndabney562/main/assets/projects/eugeneicks.jpg" width="100%" alt="First-person view of a clinic lobby, holding a blue sprayer"></a>

## In plain English

You run an urgent-care clinic and spray your way through waves of germs, seen through your own eyes in 3D. Click the picture above to play in your browser. Nothing to install.

## 2D Classic

The game started in 2D, and that version is one click away on the title screen.

| Title Screen | Waiting Room Wave | Boss: Crystal the Practice Manager |
|---|---|---|
| <img src="docs/screenshots/title-hero.jpg" width="280" alt="EUGENEICKS title screen"> | <img src="docs/screenshots/spray-wave.jpg" width="280" alt="Spraying germ waves in the waiting room"> | <img src="docs/screenshots/boss-crystal.jpg" width="280" alt="Boss encounter with Crystal the Practice Manager"> |

- **Twelve playable Pals:** Eugene, Derick, Julian, Theo, Derulo, Priya, Sanjay, Marina, John, Karen, Gloria, and Jaykwellen each bring a passive perk and signature move. You hire them with NPS Scores.
- **Waves of germs** in a clinic you buy open room by room. Includes Sneezers, Spore Pods, Bacillus Bulldozers, and the bosses Crystal the Practice Manager and Patient Zero.
- **Absurd disinfection gear:** Lysol Fogger, Bleach Super Soaker, UV Wand, Gel Launcher, Defib Paddles, and more.
- **Helpers:** Karim, Nate, and Tatiana (scribes), Gerald (X-ray), and Lena and Maria at the front desk.
- **Today's Shift:** a daily challenge with two modifiers, the same for everyone.
- **Between shifts:** the Residency Board, the Equipment Locker, 34 achievements, and the Microbiology Atlas.
- **Save & Quit:** pick a shift back up at the start of its round.

What the iPhone app adds:

- It opens the 3D clinic. 2D Classic is one tap away, and the app remembers which you chose.
- A native Settings sheet (APP SETTINGS in 3D, the gear in 2D Classic), with haptics and the app and game versions.
- Game Center: best scores per difficulty and achievements.
- iCloud saves, and haptics you can turn off.
- Landscape only. The game runs offline from a copy bundled in the app.

## Run the iPhone app

You need:

- A Mac with **Xcode 16** or newer (iOS 17+ SDK).
- **Node.js 22** (`brew install node`). The build bundles the web game into the app.

Steps:

1. Clone the repo, then run `npm ci` in its root.
2. Open `ios/Eugeneicks.xcodeproj` in Xcode.
3. Pick an iPhone simulator and press **Run** (`⌘R`).

The **Bundle the game** build phase runs `scripts/ios-bundle-web.sh`. It verifies the sealed `dist/` artifact, copies the exact files through `ios/build/web` into the app, and rebuilds only if the sources changed. `EUGENEICKS_WEB_BUNDLE=/absolute/path/to/dist` requires an already verified artifact and refuses stale inputs. Both Pages and iOS use relative asset URLs and identical game files.

**To run on your own iPhone:**

1. Select the **Eugeneicks** target, open **Signing & Capabilities**, and pick your **Team**.
2. If Xcode says the bundle ID is taken, change `com.ndabney562.eugeneicks` to one you own.

**Tests:** in Xcode, `⌘U` on the `Eugeneicks` scheme runs the UI tests. For the logic unit tests, pick the `EugeneicksKit` scheme and press `⌘U`. From the command line:

```sh
swift test --package-path ios/EugeneicksKit          # logic unit tests, no simulator needed
xcodebuild test -project ios/Eugeneicks.xcodeproj -scheme Eugeneicks \
  -destination 'platform=iOS Simulator,name=iPhone 16'
```

## Develop the game (web)

```sh
npm install
npm run dev      # local server; open the printed URL (works on a phone on the same Wi-Fi)
npm run build    # type-check and build to dist/
npm run smoke    # phone-sized browser test of the build
```

## Local QA gate

Use Node 22 to match CI. The test tools are free and run locally.

1. Run `npm ci` to install locked dependencies.
2. Run `npx playwright install chromium webkit` to install browser engines. Tests use installed Google Chrome when available; `CHROMIUM_PATH` overrides it.
3. Run `npm run test:baseline` for test typechecking, isolated unit tests, the production build, artifact parity checks, and Chrome/WebKit regressions at `/eugeneicks/`.
4. Run `npm run smoke` for the preserved full gameplay smoke suite, or `npm run test:all` for both gates in sequence.
5. Review `test-results/unit.json`, `test-results/regression.json`, and failure screenshots/traces. Reports are ignored by Git.

`npm run test:watch` watches unit tests. Set `REGRESSION_PORT` or `SMOKE_PORT` if the default local ports (`4174` and `4173`) are occupied. If browser downloads use a custom `PLAYWRIGHT_BROWSERS_PATH`, supply that same variable when running tests.

The suite covers saves/migrations, rewards/purchases, equipment timing, seeded shifts, Pal dialogue selection, bridge commands, real browser transitions, mobile layouts, and controlled offline reload. Native bridge browser tests emulate the host; the simulator suite also boots the real bundled `WKWebView`, starts a shift, and relaunches the app. See [the remaster QA report](docs/archive/REMASTER-v2-QA.md) for measured results and remaining checks.

## How it fits together

```mermaid
flowchart LR
  Web["src/ (three.js 3D, Phaser 3 for 2D Classic)"] -->|"dist/ via ios-bundle-web.sh"| WK["WKWebView (Eugeneicks iOS)"]
  Web -->|"WKScriptMessageHandler (src/core/native.ts)"| Kit["EugeneicksKit (MVVM & Store)"]
  Kit -->|"Settings, Haptics, Game Center"| WK
```

```text
src/                        the game (TypeScript), shared by the web and the app
  fps/                      the 3D game (three.js)
  core/native.ts            the bridge the iPhone app talks to (active with ?native and a callable host)
ios/
  Eugeneicks/               SwiftUI app: App/, DesignSystem/ (Theme.swift), Features/, Services/
  EugeneicksKit/            Swift package: models, the bridge protocol, the store and view models (MVVM), unit tests
  EugeneicksUITests/
scripts/ios-bundle-web.sh   builds the game into the app
```

The app keeps one `WKWebView` running the bundled game, title screen included. The game talks to the app through a `WKScriptMessageHandler`: a snapshot of the saves (Game Center reads it), `ready`, `playing`, `exit`, haptic cues, and "open Settings" or "open Game Center" when the title's gear or `LEADERBOARD` tab is tapped. The Settings sheet changes settings through `window.eugeneicksNative.setSettings`. More detail is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

Docs live in [`docs/`](docs/): design, architecture, assets, backlog, bugs, balance, changelog, contributions. See [CONTRIBUTING.md](CONTRIBUTING.md) to help out.

## Deployment

Pushes and pull requests run unit checks plus a short Chromium mobile smoke lane on Linux. The full gate is available through CI's manual `full` input. Pages runs the complete unit, artifact, Chromium/WebKit, and gameplay smoke checks before uploading the exact tested `dist/` bundle; deployment is restricted to `main`. The macOS/iOS workflow runs automatically on PRs and pushes to `main` that touch iOS or bridge files, and can also be triggered manually.

The game uses no paid hosting or backend. The public link is [EUGENEICKS](https://ndabney562.github.io/eugeneicks/). Local changes appear there only after an approved push and merge to `main`.

## License

The code is under the [MIT License](LICENSE). The poster, app icon, and characters are not covered by it.

<br/>

## Connected Projects

- **World Simulator** — Zoom from the solar system to a street to an atom (Godot and Rust) · [**Live**](https://ndabney562.github.io/world-simulator/) · [Repository](https://github.com/ndabney562/world-simulator)
- **Auto AI Gen** — Multi-model autonomous AI engineering control plane · [Repository](https://github.com/ndabney562/auto-ai-gen)

<br/>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ndabney562/ndabney562/main/assets/dividers/rule-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/ndabney562/ndabney562/main/assets/dividers/rule-light.svg">
  <img alt="" src="https://raw.githubusercontent.com/ndabney562/ndabney562/main/assets/dividers/rule-dark.svg" width="100%">
</picture>

<sub>Part of <a href="https://github.com/ndabney562">Noah Dabney (@ndabney562)</a> · Editorial Engineering Studio</sub>

</div>
