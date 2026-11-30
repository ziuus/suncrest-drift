import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { HudSnapshot, SuncrestEngine } from './game/engine';
import {
  DEFAULT_SAVE_DATA,
  GamePhase,
  isLiveryUnlocked,
  LiveryId,
  MAX_SHIELD_PIPS,
  mergeRunIntoSave,
  parseSaveData,
  RunStats,
  SaveData,
} from './game/rules';
import { ytPlayables } from './sdk/ytPlayables';

const REWARD_ID_REVIVE = 'suncrest-drift-revive-2shields';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  score: 0,
  distance: 0,
  shards: 0,
  combo: 1,
  maxCombo: 1,
  smashes: 0,
  nearMisses: 0,
  hp: MAX_SHIELD_PIPS,
  maxHp: MAX_SHIELD_PIPS,
  boostCharge: 25,
  overdriveActive: false,
  speedKmh: 97,
  revivedThisRun: false,
  muted: false,
  damageFlash: 0,
  calloutText: null,
  calloutTone: null,
  calloutSeq: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SuncrestEngine | null>(null);
  const saveRef = useRef<SaveData>(DEFAULT_SAVE_DATA);
  const runsSinceAdRef = useRef(0);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [saveData, setSaveData] = useState<SaveData>(DEFAULT_SAVE_DATA);
  const [frozenStats, setFrozenStats] = useState<RunStats | null>(null);
  const [reviveLoading, setReviveLoading] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const persistSave = useCallback((nextSave: SaveData) => {
    saveRef.current = nextSave;
    setSaveData(nextSave);
    void ytPlayables.saveData(JSON.stringify(nextSave));
  }, []);

  // Sync game state machine to document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = hud.phase;
  }, [hud.phase]);

  // Mount Three.js engine once + bind YouTube Playables SDK lifecycle
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let cancelled = false;
    document.body.dataset.state = 'title';

    const params = new URLSearchParams(window.location.search);
    const shouldAutostart = params.get('autostart') === '1';

    let engine: SuncrestEngine;
    try {
      engine = new SuncrestEngine(container, saveRef.current.selectedLivery, {
        onFirstFrame: () => {
          ytPlayables.notifyFirstFrameReady();
          ytPlayables.notifyGameReady();
        },
        onHudUpdate: (snap) => {
          if (!cancelled) {
            setHud(snap);
          }
        },
        onPhaseChange: (phase: GamePhase) => {
          document.body.dataset.state = phase;
        },
        onGameOver: (runStats: RunStats) => {
          if (cancelled) return;
          setFrozenStats(runStats);
          const merged = mergeRunIntoSave(saveRef.current, runStats);
          persistSave(merged);
          void ytPlayables.sendScore(runStats.score);
        },
        onWebGlError: (msg) => {
          if (!cancelled) setWebglError(msg);
        },
      });
    } catch {
      return;
    }

    engineRef.current = engine;

    // Initialize YouTube system audio, locale, health & pause/resume hooks
    engine.setYouTubeAudioEnabled(ytPlayables.isAudioEnabled());
    let pausedBySystem = false;

    const unsubscribeSystem = ytPlayables.subscribeSystemEvents({
      onAudioChange: (enabled) => {
        engine.setYouTubeAudioEnabled(enabled);
      },
      onPause: () => {
        if (document.body.dataset.state === 'playing') {
          pausedBySystem = true;
          engine.pauseGame();
        }
        void ytPlayables.saveData(JSON.stringify(saveRef.current));
      },
      onResume: () => {
        if (pausedBySystem) {
          pausedBySystem = false;
          engine.resumeGame();
        }
      },
    });

    // Apply YouTube locale tag dynamically (never persisted in cloud save)
    void ytPlayables.getLanguage().then((localeTag) => {
      if (!cancelled && localeTag) {
        document.documentElement.lang = localeTag;
      }
    });

    const handleRuntimeError = () => {
      ytPlayables.logError();
    };
    window.addEventListener('error', handleRuntimeError);
    window.addEventListener('unhandledrejection', handleRuntimeError);

    // Hydrate cloud/local save asynchronously
    void ytPlayables.loadData().then((raw) => {
      if (cancelled) return;
      const loaded = parseSaveData(raw);
      saveRef.current = loaded;
      setSaveData(loaded);
      engine.setLivery(loaded.selectedLivery);
    });

    if (shouldAutostart) {
      engine.startRun();
    }

    return () => {
      cancelled = true;
      window.removeEventListener('error', handleRuntimeError);
      window.removeEventListener('unhandledrejection', handleRuntimeError);
      unsubscribeSystem();
      engine.dispose();
      engineRef.current = null;
    };
  }, [persistSave]);

  const handleStart = useCallback(async () => {
    setFrozenStats(null);
    runsSinceAdRef.current += 1;
    // Request non-blocking interstitial ad every 2nd restart after a completed run
    if (hud.phase === 'gameover' && runsSinceAdRef.current % 2 === 0) {
      await ytPlayables.requestInterstitialAd();
    }
    engineRef.current?.startRun();
  }, [hud.phase]);

  const handleRestart = useCallback(() => {
    setFrozenStats(null);
    engineRef.current?.startRun();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseGame();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  const handleReturnTitle = useCallback(() => {
    setFrozenStats(null);
    engineRef.current?.returnToTitle();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleTriggerBoost = useCallback(() => {
    engineRef.current?.triggerBoost();
  }, []);

  const handleSteerLeft = useCallback(() => {
    engineRef.current?.steerLeft();
  }, []);

  const handleSteerRight = useCallback(() => {
    engineRef.current?.steerRight();
  }, []);

  const handleJumpStart = useCallback(() => {
    engineRef.current?.triggerJump();
  }, []);

  const handleJumpEnd = useCallback(() => {
    engineRef.current?.releaseJump();
  }, []);

  const handleSlam = useCallback(() => {
    engineRef.current?.triggerSlam();
  }, []);

  const handleSelectLivery = useCallback(
    (id: LiveryId) => {
      if (!isLiveryUnlocked(id, saveRef.current.totalShards)) return;
      const next: SaveData = { ...saveRef.current, selectedLivery: id };
      persistSave(next);
      engineRef.current?.setLivery(id);
    },
    [persistSave]
  );

  const handleRequestRevive = useCallback(async () => {
    if (reviveLoading) return;
    setReviveLoading(true);
    try {
      const earned = await ytPlayables.requestRewardedAd(REWARD_ID_REVIVE);
      if (earned) {
        setFrozenStats(null);
        engineRef.current?.reviveRun();
      }
    } finally {
      setReviveLoading(false);
    }
  }, [reviveLoading]);

  return (
    <main className="relative h-full w-full overflow-hidden bg-[#88C7E4]">
      {/* Dedicated isolated WebGL canvas container (never re-rendered by HUD state) */}
      <div ref={mountRef} className="fixed inset-0 h-full w-full" />

      {webglError ? (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#132231] p-6 text-center text-[#FAF5EB]">
          <div className="max-w-md rounded-2xl border border-[#EAB85C]/40 bg-[#1A2E42] p-6">
            <h1 className="font-display text-2xl font-bold">Graphics Unavailable</h1>
            <p className="mt-2 text-sm text-[#C6D4E1]">{webglError}</p>
          </div>
        </div>
      ) : (
        <GameHud
          hud={hud}
          saveData={saveData}
          frozenStats={frozenStats}
          reviveLoading={reviveLoading}
          onStart={handleStart}
          onPause={handlePause}
          onResume={handleResume}
          onRestart={handleRestart}
          onReturnTitle={handleReturnTitle}
          onToggleMute={handleToggleMute}
          onTriggerBoost={handleTriggerBoost}
          onSteerLeft={handleSteerLeft}
          onSteerRight={handleSteerRight}
          onJumpStart={handleJumpStart}
          onJumpEnd={handleJumpEnd}
          onSlam={handleSlam}
          onSelectLivery={handleSelectLivery}
          onRequestRevive={handleRequestRevive}
        />
      )}
    </main>
  );
}
