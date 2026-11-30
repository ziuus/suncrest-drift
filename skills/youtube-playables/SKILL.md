---
name: youtube-playables
description: Build, port, audit, and package HTML5/WebGL/Three.js/Canvas/React web games so they pass YouTube Playables SDK v1 certification, strict Content Security Policy (CSP), bundle size limits, responsive mobile/desktop controls, and the Playables Test Suite. Use whenever creating a new YouTube Playable, converting an existing web game for YouTube Playables, integrating the ytgame SDK, fixing CSP/Test Suite failures, or preparing a Playables ZIP submission.
license: Apache-2.0
compatibility: Works with Vite, Webpack, vanilla HTML5, Three.js, PixiJS, Phaser, React, Unity/Godot web exports. Optional Node.js 18+ to run scripts/verify-playables.mjs.
metadata:
  author: youtube-playables-engineering
  version: "1.0.0"
---

# YouTube Playables Readiness Skill

Use this skill whenever building or preparing a web game for **YouTube Playables** (Desktop Web, Mobile Web, iOS 14+ YouTube app, and Android YouTube app).

For deep API templates, read `references/sdk-v1-reference.md`. For the verbatim YouTube CSP header, exact size limits, and Developer Portal submission steps, read `references/publishing-and-csp.md`.

---

## Mandatory Implementation Workflow

Follow these steps in order whenever creating or retrofitting a game for YouTube Playables:

### 1. Load the Playables SDK First (`index.html`)
Add the official SDK script as the **very first `<script>` tag** in `<head>` — synchronously and strictly before any game module or bundle:

```html
<script src="https://www.youtube.com/game_api/v1"></script>
```

- Never override or shadow `window.ytgame`.
- Never defer (`defer`) or delay-load the SDK script behind your application bundle.
- Configure your bundler for **relative paths** (e.g., `base: './'` in `vite.config.ts`) so assets resolve regardless of YouTube's hosting subpath.

### 2. Implement a Safe `ytgame` Bridge Wrapper
Wrap all `window.ytgame` calls in a dedicated module (see the production TypeScript template in `references/sdk-v1-reference.md`) that satisfies every required hook:

| Category | Required / Recommended API | Non-Negotiable Rule |
| :--- | :--- | :--- |
| **Lifecycle** (Required) | `ytgame.game.firstFrameReady()`, `ytgame.game.gameReady()` | Call `firstFrameReady()` once the first visual frame renders. Call `gameReady()` **after** `firstFrameReady()` and **only** once the game is fully interactive (never during a blocking loader). |
| **Audio** (Required) | `ytgame.system.isAudioEnabled()`, `ytgame.system.onAudioEnabledChange(cb)` | Respect YouTube's mute state immediately on boot and whenever toggled. **Guard both with `ytgame.IN_PLAYABLES_ENV`** because the standalone no-op script outside YouTube returns `false`. |
| **Pause / Resume** (Required) | `ytgame.system.onPause(cb)`, `ytgame.system.onResume(cb)` | On `onPause`: freeze simulation/timers, suspend Web Audio, and save progress. Track system-initiated pause separately from user-initiated pause so `onResume` does not unexpectedly unpause a player's manual pause menu. |
| **Cloud Save** (Required) | `ytgame.game.loadData()`, `ytgame.game.saveData(data)` | Always `await loadData()` **before** calling `saveData()`. Serialize as a compact, well-formed UTF-16 string (`< 3 MiB`, ideally `< 500 KB`). Never store locale in cloud saves. Fall back to `localStorage` (in `try/catch`) when `IN_PLAYABLES_ENV === false`. |
| **Locale** (Recommended) | `ytgame.system.getLanguage()` | Query at startup to set `document.documentElement.lang` and localize UI. Never persist language in `saveData()`. |
| **Score** (Recommended) | `ytgame.engagement.sendScore({ value })` | Pass a non-negative integer (`Math.floor`, `<= Number.MAX_SAFE_INTEGER`) matching the player's saved best score. |
| **Ads** (Optional) | `ytgame.ads.requestInterstitialAd()`, `ytgame.ads.requestRewardedAd(rewardId)` | Wrap in `try/catch` with graceful fallback. Interstitials only at natural breaks (level end / game over). Rewarded ads must be strictly opt-in with a hardcoded non-PII `rewardId` and never block progression. |
| **Health** (Recommended) | `ytgame.health.logError()`, `ytgame.health.logWarning()` | Wire global `window.addEventListener('error', ...)` and `unhandledrejection` handlers to report uncaught runtime failures. |

### 3. Enforce Strict CSP & Zero External Runtime Dependencies
YouTube enforces a strict `Content-Security-Policy` response header (`default-src 'none'`). Before shipping:
- **Bundle everything locally**: No runtime CDNs (`unpkg`, `jsdelivr`, `cdnjs`, `esm.sh`), no external images/audio/3D models, no third-party analytics/telemetry, and no external backend/multiplayer calls.
- **Allowed external origins only**: `https://www.youtube.com/game_api/v1` and Google Fonts (`https://fonts.googleapis.com`, `https://fonts.gstatic.com`).
- **No external navigation**: Never render clickable external `<a href="https://...">` links, social share links, app store badges, or `window.open(...)` calls.
- **No browser dialogs**: Never call `window.alert()`, `window.confirm()`, or `window.prompt()`.
- **No dynamic `<script>` injection without nonce**: Avoid creating `<script>` tags at runtime (YouTube only auto-injects nonces into scripts present in `index.html`).

### 4. Meet Responsive Viewport, Input & Performance Standards
- **Never lock orientation**: Adapt cleanly across portrait (`9:16`), landscape (`16:9`), square (`1:1`), and `4:3` on resize without resetting game state or triggering scrollbars (`overflow: hidden`, `touch-action: none`).
- **Multi-input parity**: Support **touch** (mobile tap/swipe + ergonomic on-screen controls on narrow viewports), **mouse**, and **keyboard** seamlessly. Let `Escape` close/toggle modals without breaking host shortcuts.
- **Fast load & crisp visuals**: Reach `gameReady()` in under 5 seconds; keep initial payload well under `15 MiB` (hard limit `30 MiB`). Use crisp vector/high-DPI canvas scaling (`Math.min(window.devicePixelRatio, 2)`) and avoid heavy fullscreen `backdrop-filter` blur over WebGL canvases.

### 5. Run the Automated Audit & Strict CSP Test Suite
Before packaging a `.zip` or submitting to the YouTube Playables Developer Portal:

1. Build the production bundle (e.g., `npm run build`).
2. Run the bundled static compliance auditor against your output directory:
   ```bash
   node skills/youtube-playables/scripts/verify-playables.mjs dist
   ```
3. Serve `dist/` locally with YouTube's exact CSP header (from `references/publishing-and-csp.md`) and verify zero `securitypolicyviolation` events, zero console/page errors, and proper SDK call order (`firstFrameReady` -> `gameReady`, `onAudioEnabledChange`, `onPause` -> `saveData`, `onResume`).
4. Zip the **contents** of `dist/` so `index.html` sits at the root of the archive, then validate inside the official **YouTube Playables Test Suite** on desktop and mobile before submitting in the Playables Developer Portal.
