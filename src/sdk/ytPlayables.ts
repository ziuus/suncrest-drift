/**
 * YouTube Playables SDK v1 wrapper with safe local fallback outside YouTube.
 * Relies on <script src="https://www.youtube.com/game_api/v1"></script> loaded in index.html.
 */

export interface YTGameSDK {
  IN_PLAYABLES_ENV?: boolean;
  SDK_VERSION?: string;
  ads?: {
    requestInterstitialAd: () => Promise<void>;
    requestRewardedAd: (rewardId: string) => Promise<boolean>;
  };
  engagement?: {
    sendScore: (score: { value: number }) => Promise<void>;
    openYTContent: (content: { id: string; contentType?: string }) => Promise<void>;
    ContentType?: {
      PLAYABLE: string;
      VIDEO: string;
    };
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
    onAudioEnabledChange: (callback: (isAudioEnabled: boolean) => void) => (() => void) | void;
    onPause: (callback: () => void) => (() => void) | void;
    onResume: (callback: () => void) => (() => void) | void;
  };
}

declare global {
  interface Window {
    ytgame?: YTGameSDK;
  }
}

const LOCAL_SAVE_KEY = 'suncrest_drift_save_v1';
const MAX_SAVE_BYTES = 2.5 * 1024 * 1024; // Stay well under YouTube's 3 MiB UTF-16 limit

export interface SystemEventHandlers {
  onAudioChange: (enabled: boolean) => void;
  onPause: () => void;
  onResume: () => void;
}

class YouTubePlayablesBridge {
  private firstFrameSent = false;
  private gameReadySent = false;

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
      // Safe no-op outside Playables container
    }
  }

  public notifyGameReady(): void {
    if (!this.firstFrameSent) {
      this.notifyFirstFrameReady();
    }
    if (this.gameReadySent) return;
    this.gameReadySent = true;
    try {
      this.sdk?.game?.gameReady();
    } catch {
      // Safe no-op outside Playables container
    }
  }

  public isAudioEnabled(): boolean {
    if (!this.isInPlayablesEnv()) {
      return true;
    }
    try {
      if (this.sdk?.system?.isAudioEnabled) {
        return Boolean(this.sdk.system.isAudioEnabled());
      }
    } catch {
      // Default to enabled on SDK error
    }
    return true;
  }

  public subscribeSystemEvents(handlers: SystemEventHandlers): () => void {
    const cleanups: Array<() => void> = [];
    try {
      const unAudio = this.sdk?.system?.onAudioEnabledChange?.((enabled) => {
        if (this.isInPlayablesEnv()) {
          handlers.onAudioChange(Boolean(enabled));
        }
      });
      if (typeof unAudio === 'function') cleanups.push(unAudio);

      const unPause = this.sdk?.system?.onPause?.(() => {
        handlers.onPause();
      });
      if (typeof unPause === 'function') cleanups.push(unPause);

      const unResume = this.sdk?.system?.onResume?.(() => {
        handlers.onResume();
      });
      if (typeof unResume === 'function') cleanups.push(unResume);
    } catch {
      // Ignore if SDK stubs are absent
    }

    return () => {
      for (const fn of cleanups) {
        try {
          fn();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }

  public async loadData(): Promise<string> {
    if (this.isInPlayablesEnv() && this.sdk?.game?.loadData) {
      try {
        const cloudStr = await this.sdk.game.loadData();
        if (typeof cloudStr === 'string' && cloudStr.length > 0) {
          return cloudStr;
        }
      } catch {
        this.logWarning();
      }
    }

    try {
      return window.localStorage.getItem(LOCAL_SAVE_KEY) ?? '';
    } catch {
      return '';
    }
  }

  public async getLanguage(): Promise<string> {
    if (this.isInPlayablesEnv() && this.sdk?.system?.getLanguage) {
      try {
        const tag = await this.sdk.system.getLanguage();
        if (typeof tag === 'string' && tag.trim().length > 0) {
          return tag.trim();
        }
      } catch {
        this.logWarning();
      }
    }
    return 'en-US';
  }

  public async saveData(serialized: string): Promise<void> {
    if (!serialized || serialized.length * 2 > MAX_SAVE_BYTES) {
      return;
    }

    const strWithWellFormed = serialized as string & { isWellFormed?: () => boolean };
    if (typeof strWithWellFormed.isWellFormed === 'function' && !strWithWellFormed.isWellFormed()) {
      this.logWarning();
      return;
    }

    try {
      window.localStorage.setItem(LOCAL_SAVE_KEY, serialized);
    } catch {
      // Ignore storage quota errors in restricted iframes
    }

    if (this.isInPlayablesEnv() && this.sdk?.game?.saveData) {
      try {
        await this.sdk.game.saveData(serialized);
      } catch {
        this.logWarning();
      }
    }
  }

  public async sendScore(score: number): Promise<void> {
    const safeInt = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(score)));
    if (safeInt <= 0) return;

    if (this.sdk?.engagement?.sendScore) {
      try {
        await this.sdk.engagement.sendScore({ value: safeInt });
      } catch {
        // Non-fatal; never interrupt gameplay
      }
    }
  }

  public async requestInterstitialAd(): Promise<boolean> {
    if (this.isInPlayablesEnv() && this.sdk?.ads?.requestInterstitialAd) {
      try {
        await this.sdk.ads.requestInterstitialAd();
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  public async requestRewardedAd(rewardId: string): Promise<boolean> {
    if (this.isInPlayablesEnv() && this.sdk?.ads?.requestRewardedAd) {
      try {
        const earned = await this.sdk.ads.requestRewardedAd(rewardId);
        return Boolean(earned);
      } catch {
        return false;
      }
    }

    // Outside the YouTube Playables host, grant the reward after a short confirmation beat
    await new Promise((resolve) => window.setTimeout(resolve, 450));
    return true;
  }

  public logError(): void {
    try {
      this.sdk?.health?.logError();
    } catch {
      // No-op
    }
  }

  public logWarning(): void {
    try {
      this.sdk?.health?.logWarning();
    } catch {
      // No-op
    }
  }
}

export const ytPlayables = new YouTubePlayablesBridge();
