# YouTube Playables SDK v1 Reference & Integration Patterns

Official docs: `https://developers.google.com/youtube/gaming/playables/reference/sdk`

## 1. Global Namespace & Environment Detection

The global `window.ytgame` object is injected by:
```html
<script src="https://www.youtube.com/game_api/v1"></script>
```

Check whether the game is running inside YouTube Playables before branching behavior:
```ts
const inPlayablesEnv =
  typeof window !== 'undefined' &&
  typeof window.ytgame !== 'undefined' &&
  Boolean(window.ytgame.IN_PLAYABLES_ENV);
```

### Critical Standalone Stub Gotcha
When `https://www.youtube.com/game_api/v1` loads on `localhost`, GitHub Pages, or any non-YouTube host, it defines `window.ytgame` as a no-op stub where:
- `ytgame.IN_PLAYABLES_ENV === false`
- `ytgame.system.isAudioEnabled()` returns `false`
- `ytgame.system.onAudioEnabledChange` may fire `false`

**Fix:** Always gate `isAudioEnabled()` and `onAudioEnabledChange` callbacks behind `inPlayablesEnv` so your game does not start muted when played or previewed outside YouTube.

---

## 2. Complete SDK v1 Surface

### `ytgame.game`
- `firstFrameReady(): void` — Call once the first visual frame is rendered (hides YouTube's host spinner). Must fire **before** `gameReady()`.
- `gameReady(): void` — Call once the game is fully loaded and accepts user input. Calling prematurely during asset loading fails certification.
- `loadData(): Promise<string>` — Loads cloud save string (returns `""` if none exists). Always `await` before calling `saveData()`.
- `saveData(data: string): Promise<void>` — Persists well-formed UTF-16 string (`< 3 MiB`; keep under `500 KB` when possible).

### `ytgame.system`
- `isAudioEnabled(): boolean` — Returns YouTube's current audio toggle state.
- `onAudioEnabledChange(cb: (isAudioEnabled: boolean) => void): () => void` — Subscribe to live YouTube mute/unmute toggles; returns an unsubscribe function.
- `onPause(cb: () => void): () => void` — Fired when YouTube backgrounds the game, opens an overlay, or starts an ad. Freeze gameplay loop, suspend audio, and save state.
- `onResume(cb: () => void): () => void` — Fired when gameplay can resume. Restore audio and resume simulation only if paused by the system (not manually paused by the player).
- `getLanguage(): Promise<string>` — Returns the user's current BCP 47 locale tag (e.g., `"en-US"`, `"es-419"`, `"ja"`). Never store this in cloud saves.

### `ytgame.engagement`
- `sendScore(score: { value: number }): Promise<void>` — Reports an integer score (`Math.floor`, `0 <= value <= Number.MAX_SAFE_INTEGER`). Must match the best score persisted in save data.

### `ytgame.ads`
- `requestInterstitialAd(): Promise<void>` — Request an interstitial ad at natural breakpoints (level complete, game over). Always wrap in `try/catch`; never block gameplay on error.
- `requestRewardedAd(rewardId: string): Promise<boolean>` — Request an opt-in rewarded ad. `rewardId` must be a hardcoded string or UUID containing **zero user data / PII**. Never auto-trigger or gate core progression.

### `ytgame.health`
- `logError(): void` — Report a fatal/uncaught runtime error to YouTube diagnostics.
- `logWarning(): void` — Report a non-fatal warning (e.g., transient save/load failure).

### Error Types
- `ytgame.SdkError` and `ytgame.SdkErrorType`: `API_UNAVAILABLE`, `INVALID_PARAMS`, `SIZE_LIMIT_EXCEEDED`, `UNKNOWN`.

---

## 3. Production-Ready TypeScript Wrapper Template

```ts
export interface YTGameSDK {
  IN_PLAYABLES_ENV?: boolean;
  SDK_VERSION?: string;
  ads?: {
    requestInterstitialAd: () => Promise<void>;
    requestRewardedAd: (rewardId: string) => Promise<boolean>;
  };
  engagement?: {
    sendScore: (score: { value: number }) => Promise<void>;
  };
  game?: {
    firstFrameReady: () => void;
    gameReady: () => void;
    loadData: () => Promise<string>;
    saveData: (data: string) => Promise<void>;
  };
  health?: {
    logError: () => void;
    logWarning: () => void;
  };
  system?: {
    getLanguage: () => Promise<string>;
    isAudioEnabled: () => boolean;
    onAudioEnabledChange: (cb: (enabled: boolean) => void) => (() => void) | void;
    onPause: (cb: () => void) => (() => void) | void;
    onResume: (cb: () => void) => (() => void) | void;
  };
}

declare global {
  interface Window {
    ytgame?: YTGameSDK;
  }
}

const LOCAL_SAVE_KEY = 'game_save_v1';
const MAX_SAVE_BYTES = 2.5 * 1024 * 1024; // Safety margin under 3 MiB UTF-16 cap

export class YouTubePlayablesBridge {
  private firstFrameSent = false;
  private gameReadySent = false;
  private hasLoadedCloudData = false;

  private get sdk(): YTGameSDK | undefined {
    return typeof window !== 'undefined' ? window.ytgame : undefined;
  }

  public isInPlayablesEnv(): boolean {
    return Boolean(this.sdk && this.sdk.IN_PLAYABLES_ENV);
  }

  public notifyFirstFrameReady(): void {
    if (this.firstFrameSent) return;
    this.firstFrameSent = true;
    try {
      this.sdk?.game?.firstFrameReady();
    } catch {
      // Safe no-op outside Playables
    }
  }

  public notifyGameReady(): void {
    if (!this.firstFrameSent) this.notifyFirstFrameReady();
    if (this.gameReadySent) return;
    this.gameReadySent = true;
    try {
      this.sdk?.game?.gameReady();
    } catch {
      // Safe no-op outside Playables
    }
  }

  public isAudioEnabled(): boolean {
    if (!this.isInPlayablesEnv()) return true;
    try {
      return Boolean(this.sdk?.system?.isAudioEnabled?.() ?? true);
    } catch {
      return true;
    }
  }

  public subscribeSystemEvents(handlers: {
    onAudioChange: (enabled: boolean) => void;
    onPause: () => void;
    onResume: () => void;
  }): () => void {
    const cleanups: Array<() => void> = [];
    try {
      const u1 = this.sdk?.system?.onAudioEnabledChange?.((enabled) => {
        if (this.isInPlayablesEnv()) handlers.onAudioChange(Boolean(enabled));
      });
      if (typeof u1 === 'function') cleanups.push(u1);

      const u2 = this.sdk?.system?.onPause?.(() => handlers.onPause());
      if (typeof u2 === 'function') cleanups.push(u2);

      const u3 = this.sdk?.system?.onResume?.(() => handlers.onResume());
      if (typeof u3 === 'function') cleanups.push(u3);
    } catch {
      // Ignore missing stubs
    }
    return () => cleanups.forEach((fn) => { try { fn(); } catch {} });
  }

  public async loadData(): Promise<string> {
    try {
      if (this.isInPlayablesEnv() && this.sdk?.game?.loadData) {
        const cloud = await this.sdk.game.loadData();
        this.hasLoadedCloudData = true;
        if (typeof cloud === 'string' && cloud.length > 0) return cloud;
      }
    } catch {
      this.logWarning();
    }
    this.hasLoadedCloudData = true;
    try {
      return window.localStorage.getItem(LOCAL_SAVE_KEY) ?? '';
    } catch {
      return '';
    }
  }

  public async saveData(serialized: string): Promise<void> {
    if (!this.hasLoadedCloudData) return; // Prevent overwriting before loadData completes
    if (!serialized || serialized.length * 2 > MAX_SAVE_BYTES) return;
    const maybeWellFormed = serialized as string & { isWellFormed?: () => boolean };
    if (typeof maybeWellFormed.isWellFormed === 'function' && !maybeWellFormed.isWellFormed()) {
      this.logWarning();
      return;
    }
    try {
      window.localStorage.setItem(LOCAL_SAVE_KEY, serialized);
    } catch {
      // Ignore restricted iframe storage errors
    }
    if (this.isInPlayablesEnv() && this.sdk?.game?.saveData) {
      try {
        await this.sdk.game.saveData(serialized);
      } catch {
        this.logWarning();
      }
    }
  }

  public async getLanguage(): Promise<string> {
    if (this.isInPlayablesEnv() && this.sdk?.system?.getLanguage) {
      try {
        const lang = await this.sdk.system.getLanguage();
        if (typeof lang === 'string' && lang.trim()) return lang.trim();
      } catch {
        this.logWarning();
      }
    }
    return 'en-US';
  }

  public async sendScore(score: number): Promise<void> {
    const value = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(score)));
    if (value <= 0) return;
    try {
      await this.sdk?.engagement?.sendScore?.({ value });
    } catch {
      // Never interrupt gameplay
    }
  }

  public logError(): void {
    try { this.sdk?.health?.logError(); } catch {}
  }

  public logWarning(): void {
    try { this.sdk?.health?.logWarning(); } catch {}
  }
}
```
