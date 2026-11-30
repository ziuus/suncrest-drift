# YouTube Playables Publishing, CSP & Certification Reference

## 1. Strict Content Security Policy (CSP)

YouTube serves Playables with a strict `Content-Security-Policy` response header. Test your production `dist/` bundle locally under this exact header before submitting:

```http
Content-Security-Policy: default-src 'none'; script-src 'report-sample' 'self' 'unsafe-eval' 'unsafe-inline' blob: https://www.youtube.com/game_api/v0 https://www.youtube.com/game_api/v0/ https://www.youtube.com/game_api/v1 https://www.youtube.com/game_api/v1/; object-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' data: https://fonts.googleapis.com https://fonts.gstatic.com; connect-src 'self' blob: data:; sandbox allow-pointer-lock allow-same-origin allow-scripts; base-uri 'self'; manifest-src 'self'; worker-src 'self' blob:
```

### What Fails CSP Certification
- Fetching scripts, CSS, JSON, textures, audio, or WASM from any third-party CDN (`unpkg`, `jsdelivr`, `cdnjs`, `esm.sh`, S3, Firebase, etc.).
- Calling external REST/WebSocket/analytics/telemetry endpoints (`connect-src` only allows `'self'`, `blob:`, `data:`).
- Injecting dynamic `<script>` elements at runtime without copying the page's CSP nonce.
- Loading assets via root-relative `/assets/...` paths when hosted under a subpath — always configure relative paths (`base: './'` in Vite).

---

## 2. Hard Size & Performance Budgets

| Metric | Hard Limit (Certification) | Recommended Target |
| :--- | :--- | :--- |
| **Initial Bundle** (downloaded before `gameReady()`) | `< 30 MiB` (compressed) | `< 15 MiB` (load & interactive `< 5s`) |
| **Total Package Size** (all hosted files in ZIP) | `< 250 MiB` | `< 15–50 MiB` |
| **Single File Size** | `< 30 MiB` | `< 512 KB` |
| **Cloud Save (`saveData`)** | `< 3 MiB` (UTF-16) | `< 500 KB` |

---

## 3. Prohibited Patterns & Common Rejection Reasons

1. **External links**: No clickable URLs (`<a href="https://...">`), `window.open()`, social media buttons, store badges, or cross-promotion links to external games/sites.
2. **Orientation locking**: Never call `screen.orientation.lock()` or display a "Please rotate your device" blocker screen. Adapt gracefully to portrait (`9:16`), landscape (`16:9`), square (`1:1`), and `4:3` (centered letterboxing/pillarboxing is allowed if dynamic fill isn't possible).
3. **Scrollbars / Overscroll**: Set `html, body, #root { width: 100%; height: 100%; margin: 0; overflow: hidden; touch-action: none; }`.
4. **Audio leaks**: Audio playing when `ytgame.system.isAudioEnabled()` is `false`, or continuing after `onPause()` fires. Always call `audioContext.suspend()` on pause and `resume()` on user gesture / resume.
5. **Premature `gameReady()`**: Calling `gameReady()` before assets finish loading or before `firstFrameReady()`.
6. **Save clobbering**: Calling `saveData()` before `await loadData()` has resolved, or storing `getLanguage()` in save data.
7. **Unresponsive controls**: Failing to support both touch and mouse/keyboard, or letting `Escape` swallow host behavior improperly.
8. **Platform compatibility**: Must run cleanly on YouTube iOS (`iOS 14+`, `WKWebView`), YouTube Android, and Desktop Chrome/Safari/Firefox without reproducible crashes or peak heap blowups.

---

## 4. Packaging & Submission Checklist

1. **Clean production build**: Run `npm run build` and remove any dev-only, source-map, or unused attachment folders inside `dist/`.
2. **ZIP root structure**: Zip the **contents** of `dist/` so `index.html` is at the top level of the `.zip`:
   ```text
   my-game-playables.zip
   ├── index.html          <-- MUST be at archive root
   └── assets/
       ├── index-xxxx.js
       └── index-xxxx.css
   ```
   *(Do NOT zip the `dist/` folder itself so that `dist/index.html` ends up nested one level down.)*
3. **Run local audit**:
   ```bash
   node skills/youtube-playables/scripts/verify-playables.mjs dist
   ```
4. **Validate in the official YouTube Playables Test Suite**: Test lifecycle hooks, audio toggle, pause/resume, cloud save round-trip, resize/orientation changes, and zero CSP errors on both desktop and mobile.
5. **Publish via Playables Developer Portal**: Upload the verified `.zip`, provide metadata/artwork/age rating, and submit for certification.
