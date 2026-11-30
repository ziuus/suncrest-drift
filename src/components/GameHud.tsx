import React from 'react';
import { HudSnapshot } from '../game/engine';
import {
  isLiveryUnlocked,
  LIVERIES,
  LiveryId,
  OVERDRIVE_MIN_CHARGE,
  RunStats,
  SaveData,
} from '../game/rules';
import {
  BoostBoltIcon,
  ChevronIcon,
  PauseIcon,
  RestartIcon,
  ShardIcon,
  ShieldPipIcon,
  SoundIcon,
  TitleEmblem,
} from './HudIcons';

interface GameHudProps {
  hud: HudSnapshot;
  saveData: SaveData;
  frozenStats: RunStats | null;
  reviveLoading: boolean;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onToggleMute: () => void;
  onTriggerBoost: () => void;
  onSteerLeft: () => void;
  onSteerRight: () => void;
  onJumpStart: () => void;
  onJumpEnd: () => void;
  onSlam: () => void;
  onSelectLivery: (id: LiveryId) => void;
  onRequestRevive: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  saveData,
  frozenStats,
  reviveLoading,
  onStart,
  onPause,
  onResume,
  onRestart,
  onReturnTitle,
  onToggleMute,
  onTriggerBoost,
  onSteerLeft,
  onSteerRight,
  onJumpStart,
  onJumpEnd,
  onSlam,
  onSelectLivery,
  onRequestRevive,
}) => {
  const boostReady = hud.boostCharge >= OVERDRIVE_MIN_CHARGE;
  const lowShieldWarning = hud.phase === 'playing' && hud.hp === 1;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Subtle peripheral crimson vignette on hull impact or critical 1-pip shield */}
      {(hud.damageFlash > 0.02 || lowShieldWarning) && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 transition-opacity duration-150"
          style={{
            boxShadow: `inset 0 0 110px rgba(217, 68, 42, ${Math.min(
              0.72,
              hud.damageFlash * 0.65 + (lowShieldWarning ? 0.28 : 0)
            )})`,
          }}
        />
      )}

      {/* ==================== TITLE SCREEN ==================== */}
      {hud.phase === 'title' && (
        <div className="pointer-events-none relative flex h-full w-full flex-col justify-between p-4 sm:p-10">
          {/* Independent top-right mute button so it never squeezes TitleEmblem on 390px phones */}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            className="pointer-events-auto absolute top-4 right-4 sm:top-8 sm:right-8 flex h-11 w-11 items-center justify-center rounded-lg border border-[#EAB85C]/45 bg-[#132231]/88 shadow-md transition-transform duration-150 hover:scale-105 active:scale-95"
          >
            <SoundIcon muted={hud.muted} />
          </button>

          <div className="pointer-events-auto flex max-w-md flex-col items-start gap-3.5 sm:gap-5 pt-1 sm:pt-4">
            <TitleEmblem />

            {/* Clean unboxed career metadata (zero-pill discipline) */}
            <div className="flex items-center gap-3 pl-1 sm:pl-2 text-xs sm:text-sm font-semibold text-[#132231]">
              <span className="font-mono-num">
                Best {saveData.bestScore.toLocaleString()}
              </span>
              <span aria-hidden="true" className="opacity-50">
                ·
              </span>
              <span className="flex items-center gap-1.5 font-mono-num">
                <ShardIcon className="w-4 h-4" />
                {saveData.totalShards.toLocaleString()} Shards
              </span>
            </div>

            {/* Skimmer Livery Finish Selector */}
            <div className="flex flex-col gap-1.5 sm:gap-2 pl-1 sm:pl-2">
              <span className="text-[11px] sm:text-xs font-bold tracking-wider uppercase text-[#1B3145]/85">
                Skimmer Finish
              </span>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2" role="group" aria-label="Skimmer Finish">
                {LIVERIES.map((liv) => {
                  const unlocked = isLiveryUnlocked(liv.id, saveData.totalShards);
                  const selected = saveData.selectedLivery === liv.id;
                  return (
                    <button
                      key={liv.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectLivery(liv.id);
                      }}
                      aria-pressed={selected}
                      aria-label={
                        unlocked
                          ? `Select ${liv.name} livery`
                          : `${liv.name} locked, requires ${liv.unlockShards} shards`
                      }
                      className={`flex min-h-[38px] items-center gap-1.5 sm:gap-2 rounded-lg px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-bold whitespace-nowrap transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#132231] ${
                        selected
                          ? 'bg-[#132231] text-[#FAF5EB] ring-2 ring-[#F4B950] shadow-md'
                          : unlocked
                            ? 'bg-[#132231]/80 text-[#E7DFD2] hover:bg-[#132231] hover:-translate-y-0.5'
                            : 'cursor-not-allowed bg-[#132231]/52 text-[#FAF5EB]/60'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-sm border border-white/40 shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${liv.swatchHex} 55%, ${liv.trimHex} 55%)`,
                        }}
                      />
                      <span>{liv.name}</span>
                      {!unlocked && (
                        <span className="font-mono-num text-[11px] text-[#F4B950]">
                          ({liv.unlockShards})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary Start CTA */}
            <div className="pl-1 sm:pl-2 pt-1 sm:pt-2">
              <button
                type="button"
                data-start="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onStart();
                }}
                className="font-display inline-flex min-h-[50px] items-center justify-center rounded-xl border-2 border-[#132231] bg-[#D96236] px-8 sm:px-10 py-3 text-lg sm:text-xl font-extrabold tracking-wider text-[#FAF5EB] uppercase shadow-[0_5px_0_#132231] transition-transform duration-150 hover:-translate-y-0.5 hover:bg-[#E46E42] active:translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FAF5EB] whitespace-nowrap"
              >
                Play Now
              </button>
            </div>
          </div>

          {/* Flat responsive bottom control hint with high-contrast scrim */}
          <div className="flex justify-center pb-1">
            <p className="hidden sm:block rounded-lg bg-[#132231]/78 px-4 py-1.5 text-center text-xs sm:text-sm font-semibold tracking-wide text-[#FAF5EB]">
              A / D or ← / → Steer &nbsp;·&nbsp; Space / ↑ Jump &nbsp;·&nbsp; S / ↓ Slam &nbsp;·&nbsp; Shift Overdrive &nbsp;·&nbsp; P Pause
            </p>
            <p className="sm:hidden rounded-lg bg-[#132231]/78 px-3 py-1.5 text-center text-xs font-semibold tracking-wide text-[#FAF5EB]">
              Swipe or Tap Controls &nbsp;·&nbsp; Tap Overdrive When Ready
            </p>
          </div>
        </div>
      )}

      {/* ==================== PLAYING HUD ==================== */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none flex h-full w-full flex-col justify-between p-4 sm:p-6">
          {/* Top perimeter row */}
          <div className="flex items-start justify-between gap-4">
            {/* Top-left Score, Distance, Combo & Hull Shields */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline gap-3">
                <span
                  data-testid="hud-score"
                  className="font-display font-mono-num hud-stroke text-4xl sm:text-5xl font-extrabold leading-none text-[#FAF5EB]"
                >
                  {hud.score.toLocaleString()}
                </span>
                {hud.combo > 1 && (
                  <span
                    data-testid="hud-combo"
                    className="font-display hud-stroke text-xl sm:text-2xl font-extrabold text-[#F4B950]"
                  >
                    x{hud.combo}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs sm:text-sm font-bold text-[#FAF5EB] hud-stroke">
                <span className="font-mono-num">{hud.distance} m</span>
                <span aria-hidden="true" className="opacity-60">
                  ·
                </span>
                <span className="font-mono-num">{hud.speedKmh} km/h</span>
                <span aria-hidden="true" className="opacity-60">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 font-mono-num text-[#FFE29A]">
                  <ShardIcon className="w-4 h-4" />
                  {hud.shards}
                </span>
              </div>

              {/* 3 Hull Shield Pips */}
              <div
                className="flex items-center gap-1.5 pt-0.5"
                aria-label={`Hull Shields ${hud.hp} of ${hud.maxHp}`}
              >
                {Array.from({ length: hud.maxHp }).map((_, idx) => (
                  <ShieldPipIcon key={idx} active={idx < hud.hp} />
                ))}
              </div>
            </div>

            {/* Top-right compact utility icon buttons */}
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                title="Mute (M)"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#EAB85C]/40 bg-[#132231]/86 shadow-md transition-transform duration-150 hover:scale-105 active:scale-95"
              >
                <SoundIcon muted={hud.muted} />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRestart();
                }}
                aria-label="Restart run"
                title="Restart (R)"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#EAB85C]/40 bg-[#132231]/86 shadow-md transition-transform duration-150 hover:scale-105 active:scale-95"
              >
                <RestartIcon />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onPause();
                }}
                aria-label="Pause game"
                title="Pause (P)"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#EAB85C]/40 bg-[#132231]/86 shadow-md transition-transform duration-150 hover:scale-105 active:scale-95"
              >
                <PauseIcon />
              </button>
            </div>
          </div>

          {/* Upper-center transient event callout (stays well above central horizon playfield) */}
          <div className="pointer-events-none fixed left-1/2 top-20 -translate-x-1/2">
            {hud.calloutText && (
              <div
                key={hud.calloutSeq}
                className={`font-display hud-stroke text-lg sm:text-2xl font-extrabold tracking-wider uppercase whitespace-nowrap ${
                  hud.calloutTone === 'coral'
                    ? 'text-[#FF7B5C]'
                    : hud.calloutTone === 'teal'
                      ? 'text-[#6BF4E2]'
                      : 'text-[#FFD770]'
                }`}
              >
                {hud.calloutText}
              </div>
            )}
          </div>

          {/* Bottom perimeter: Solar Overdrive bar + mobile touch thumb pads */}
          <div className="flex flex-col items-center gap-2.5 pb-1">
            <button
              type="button"
              tabIndex={-1}
              disabled={!boostReady && !hud.overdriveActive}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerBoost();
              }}
              aria-label={
                hud.overdriveActive
                  ? 'Solar Overdrive active'
                  : boostReady
                    ? 'Activate Solar Overdrive'
                    : `Solar Overdrive charging ${hud.boostCharge} percent`
              }
              className={`pointer-events-auto flex w-56 sm:w-72 flex-col gap-1.5 rounded-xl border px-3.5 py-2 transition-transform duration-150 ${
                hud.overdriveActive
                  ? 'border-[#FFD770] bg-[#2D200E]/92 shadow-[0_0_24px_rgba(244,185,80,0.45)]'
                  : boostReady
                    ? 'border-[#F4B950] bg-[#132231]/90 hover:-translate-y-0.5 cursor-pointer'
                    : 'border-[#FAF5EB]/20 bg-[#132231]/80 cursor-default'
              }`}
            >
              <div className="flex w-full items-center justify-between text-[11px] font-bold tracking-wider uppercase">
                <span className="inline-flex items-center gap-1.5 text-[#FAF5EB] whitespace-nowrap">
                  <BoostBoltIcon active={hud.overdriveActive} />
                  {hud.overdriveActive
                    ? 'Overdrive Active'
                    : boostReady
                      ? 'Overdrive Ready'
                      : 'Solar Overdrive'}
                </span>
                <span className="font-mono-num text-[#F4B950]">{hud.boostCharge}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#0A131C]">
                <div
                  className="h-full rounded-full transition-all duration-100"
                  style={{
                    width: `${hud.boostCharge}%`,
                    backgroundColor: hud.overdriveActive
                      ? '#FFE28A'
                      : boostReady
                        ? '#F4B950'
                        : '#3AC8BE',
                  }}
                />
              </div>
            </button>

            {/* Ergonomic mobile/tablet touch thumb controls (compact, >=48px targets, zero central occlusion) */}
            <div className="pointer-events-none flex w-full items-center justify-between md:hidden">
              <div className="pointer-events-auto flex items-center gap-2.5">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Steer left"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.currentTarget.blur();
                    onSteerLeft();
                  }}
                  className="flex h-13 w-13 items-center justify-center rounded-xl border border-[#EAB85C]/50 bg-[#132231]/82 active:scale-95 active:bg-[#D96236]"
                >
                  <ChevronIcon dir="left" />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Steer right"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.currentTarget.blur();
                    onSteerRight();
                  }}
                  className="flex h-13 w-13 items-center justify-center rounded-xl border border-[#EAB85C]/50 bg-[#132231]/82 active:scale-95 active:bg-[#D96236]"
                >
                  <ChevronIcon dir="right" />
                </button>
              </div>

              <div className="pointer-events-auto flex items-center gap-2.5">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Slam or duck"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.currentTarget.blur();
                    onSlam();
                  }}
                  className="flex h-13 w-13 items-center justify-center rounded-xl border border-[#EAB85C]/50 bg-[#132231]/82 active:scale-95 active:bg-[#D96236]"
                >
                  <ChevronIcon dir="down" />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Jump"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.currentTarget.blur();
                    onJumpStart();
                  }}
                  onPointerUp={() => onJumpEnd()}
                  onPointerCancel={() => onJumpEnd()}
                  className="flex h-13 w-13 items-center justify-center rounded-xl border border-[#F4B950]/70 bg-[#D96236]/88 active:scale-95 active:bg-[#E46E42]"
                >
                  <ChevronIcon dir="up" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PAUSE MODAL ==================== */}
      {hud.phase === 'paused' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-title"
          className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-[#0C1722]/65 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#EAB85C]/45 bg-[#132231]/96 p-7 text-[#FAF5EB] shadow-2xl">
            <h2
              id="pause-title"
              className="font-display text-center text-3xl font-extrabold tracking-wide uppercase"
            >
              Paused
            </h2>

            <div className="mt-5 grid grid-cols-2 gap-3 border-y border-[#FAF5EB]/12 py-4 text-center">
              <div>
                <div className="text-[11px] font-bold tracking-wider uppercase text-[#B5C4D4]">
                  Score
                </div>
                <div className="font-display font-mono-num mt-0.5 text-2xl font-bold text-[#F4B950]">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold tracking-wider uppercase text-[#B5C4D4]">
                  Distance
                </div>
                <div className="font-display font-mono-num mt-0.5 text-2xl font-bold text-[#FAF5EB]">
                  {hud.distance} m
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onResume();
                }}
                className="font-display w-full rounded-xl bg-[#D96236] py-3 text-base font-extrabold tracking-wider text-[#FAF5EB] uppercase transition-colors hover:bg-[#E46E42] whitespace-nowrap"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRestart();
                }}
                className="w-full rounded-xl border border-[#FAF5EB]/22 bg-[#1D3247] py-2.5 text-sm font-bold text-[#FAF5EB] transition-colors hover:bg-[#26415B] whitespace-nowrap"
              >
                Restart Run
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onReturnTitle();
                }}
                className="w-full rounded-xl py-2.5 text-sm font-semibold text-[#B5C4D4] transition-colors hover:text-[#FAF5EB] whitespace-nowrap"
              >
                Back to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== GAME OVER MODAL ==================== */}
      {hud.phase === 'gameover' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameover-title"
          className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-[#0C1722]/72 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#EAB85C]/45 bg-[#132231]/96 p-7 text-[#FAF5EB] shadow-2xl">
            <div className="text-center">
              <h2
                id="gameover-title"
                className="font-display text-3xl font-extrabold tracking-wide uppercase text-[#FAF5EB]"
              >
                Run Complete
              </h2>
              {frozenStats && frozenStats.score >= saveData.bestScore && frozenStats.score > 0 && (
                <p className="mt-1 text-xs font-bold tracking-wider uppercase text-[#F4B950]">
                  New Personal Best
                </p>
              )}
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3 border-y border-[#FAF5EB]/12 py-4 text-center">
              <div>
                <div className="text-[11px] font-bold tracking-wider uppercase text-[#B5C4D4]">
                  Score
                </div>
                <div
                  data-testid="gameover-score"
                  className="font-display font-mono-num mt-0.5 text-2xl font-bold text-[#F4B950]"
                >
                  {(frozenStats?.score ?? hud.score).toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold tracking-wider uppercase text-[#B5C4D4]">
                  Best
                </div>
                <div className="font-display font-mono-num mt-0.5 text-2xl font-bold text-[#FAF5EB]">
                  {saveData.bestScore.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold tracking-wider uppercase text-[#B5C4D4]">
                  Distance
                </div>
                <div className="font-display font-mono-num mt-0.5 text-2xl font-bold text-[#FAF5EB]">
                  {Math.floor(frozenStats?.distance ?? hud.distance)} m
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-center gap-3 text-xs font-semibold text-[#C6D4E1]">
              <span className="inline-flex items-center gap-1 font-mono-num text-[#FFE29A]">
                <ShardIcon className="w-3.5 h-3.5" />+{frozenStats?.shards ?? hud.shards} Shards
              </span>
              <span aria-hidden="true" className="opacity-45">
                ·
              </span>
              <span className="font-mono-num">
                Max Combo x{frozenStats?.maxCombo ?? hud.maxCombo}
              </span>
              <span aria-hidden="true" className="opacity-45">
                ·
              </span>
              <span className="font-mono-num">
                {frozenStats?.nearMisses ?? hud.nearMisses} Near Misses
              </span>
            </div>

            <div className="mt-6 flex flex-col gap-3">
              {/* YouTube Playables Rewarded Ad Second Wind Revive (once per run) */}
              {!(frozenStats?.revivedThisRun ?? hud.revivedThisRun) && (
                <button
                  type="button"
                  disabled={reviveLoading}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onRequestRevive();
                  }}
                  className="font-display flex w-full items-center justify-center gap-2 rounded-xl border border-[#3EE8D2]/60 bg-[#144B52] py-3 text-sm font-extrabold tracking-wider text-[#E9FFF9] uppercase transition-colors hover:bg-[#195E66] disabled:opacity-60 whitespace-nowrap"
                >
                  {reviveLoading ? 'Loading Reward...' : 'Revive (+2 Shields)'}
                </button>
              )}

              <button
                type="button"
                data-start="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onStart();
                }}
                className="font-display w-full rounded-xl bg-[#D96236] py-3.5 text-base font-extrabold tracking-wider text-[#FAF5EB] uppercase transition-colors hover:bg-[#E46E42] whitespace-nowrap"
              >
                Play Again
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onReturnTitle();
                }}
                className="w-full rounded-xl py-2.5 text-sm font-semibold text-[#B5C4D4] transition-colors hover:text-[#FAF5EB] whitespace-nowrap"
              >
                Back to Title
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
