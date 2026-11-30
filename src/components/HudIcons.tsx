import React from 'react';

/**
 * Bespoke inline SVG Title Crest Emblem for Suncrest Drift.
 * Warm limestone & brushed brass architectural mark over calm sunlit negative space.
 */
export const TitleEmblem: React.FC = () => (
  <svg
    viewBox="0 0 420 132"
    className="w-[248px] max-w-[75vw] sm:w-[400px] h-auto select-none"
    role="img"
    aria-label="Suncrest Drift"
  >
    {/* Sunburst Coastal Arch Crest */}
    <g transform="translate(8, 8)">
      {/* Outer dark silhouette plate for sunlit sky contrast */}
      <path
        d="M12 62 C12 28 38 6 70 6 C102 6 128 28 128 62 L116 62 C116 36 96 18 70 18 C44 18 24 36 24 62 Z"
        fill="#132231"
        stroke="#0B1520"
        strokeWidth="3"
      />
      {/* Sunlit brass arch highlight */}
      <path
        d="M16 60 C16 30 40 10 70 10 C100 10 124 30 124 60 L114 60 C114 36 95 19 70 19 C45 19 26 36 26 60 Z"
        fill="#EAB85C"
      />
      {/* Terracotta rising sun core */}
      <circle cx="70" cy="52" r="21" fill="#D96236" stroke="#132231" strokeWidth="3.5" />
      <path d="M56 44 C62 36 78 36 84 44" fill="none" stroke="#FFE6A8" strokeWidth="3" strokeLinecap="round" />
      {/* Skimmer chevron wing cutting through horizon */}
      <path
        d="M6 68 L70 50 L134 68 L112 76 L70 63 L28 76 Z"
        fill="#FAF4E8"
        stroke="#132231"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <path d="M46 68 L70 61 L94 68" fill="none" stroke="#D96236" strokeWidth="3" strokeLinecap="round" />
    </g>

    {/* Architectural Display Wordmark */}
    <g transform="translate(154, 16)">
      <text
        x="0"
        y="46"
        fontFamily="Oxanium, sans-serif"
        fontWeight="800"
        fontSize="46"
        letterSpacing="2"
        fill="#FAF5EB"
        stroke="#132231"
        strokeWidth="8"
        paintOrder="stroke fill"
      >
        SUNCREST
      </text>
      <text
        x="2"
        y="94"
        fontFamily="Oxanium, sans-serif"
        fontWeight="800"
        fontSize="44"
        letterSpacing="7"
        fill="#F4B950"
        stroke="#132231"
        strokeWidth="8"
        paintOrder="stroke fill"
      >
        DRIFT
      </text>
      {/* Brass architectural underline bar */}
      <rect x="2" y="104" width="234" height="4" rx="2" fill="#D96236" stroke="#132231" strokeWidth="1.5" />
    </g>
  </svg>
);

/**
 * World-matched Hull Shield Socket pip (Full / Empty hollow socket states)
 */
export const ShieldPipIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" aria-hidden="true">
    {/* Dark outer silhouette */}
    <path
      d="M12 2.2 L20.2 5.6 V11.8 C20.2 16.8 16.7 20.6 12 22.2 C7.3 20.6 3.8 16.8 3.8 11.8 V5.6 Z"
      fill={active ? '#132231' : 'rgba(19, 34, 49, 0.72)'}
      stroke="#0C1722"
      strokeWidth="1.6"
    />
    {active ? (
      <>
        <path
          d="M12 4.1 L18.4 6.8 V11.7 C18.4 15.6 15.6 18.7 12 20.1 C8.4 18.7 5.6 15.6 5.6 11.7 V6.8 Z"
          fill="#F4B950"
        />
        <path
          d="M12 5.3 L17.1 7.4 V11.4 C17.1 14.1 15.2 16.5 12 17.8 Z"
          fill="#FFE29A"
          opacity="0.7"
        />
        <path d="M12 7.5 L14.5 12 L12 16.2 L9.5 12 Z" fill="#D96236" />
      </>
    ) : (
      <path
        d="M12 5.2 L17.4 7.4 V11.6 C17.4 14.9 15.1 17.6 12 18.9 C8.9 17.6 6.6 14.9 6.6 11.6 V7.4 Z"
        fill="none"
        stroke="#6B7E91"
        strokeWidth="1.4"
        strokeDasharray="2.5 2"
      />
    )}
  </svg>
);

/**
 * 1-to-1 match with in-world golden Sun Shard pickup
 */
export const ShardIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={`${className} shrink-0`} aria-hidden="true">
    <path
      d="M12 2 L19 12 L12 22 L5 12 Z"
      fill="#F5BE54"
      stroke="#132231"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <path d="M12 4.5 L16.2 12 L12 19.5 Z" fill="#FFE6A3" opacity="0.72" />
    <ellipse cx="12" cy="12" rx="8.5" ry="2.6" fill="none" stroke="#D9A14A" strokeWidth="1.3" />
  </svg>
);

export const SoundIcon: React.FC<{ muted: boolean }> = ({ muted }) => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
    <path
      d="M4 9.5 H8.5 L14 4.8 V19.2 L8.5 14.5 H4 Z"
      fill="#FAF5EB"
      stroke="#132231"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    {muted ? (
      <path d="M17 9 L21.5 15 M21.5 9 L17 15" stroke="#FF6B4A" strokeWidth="2.4" strokeLinecap="round" />
    ) : (
      <>
        <path d="M16.8 9.2 C18.1 10.6 18.1 13.4 16.8 14.8" fill="none" stroke="#F4B950" strokeWidth="2" strokeLinecap="round" />
        <path d="M19.3 6.8 C21.8 9.6 21.8 14.4 19.3 17.2" fill="none" stroke="#FAF5EB" strokeWidth="2" strokeLinecap="round" />
      </>
    )}
  </svg>
);

export const PauseIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
    <rect x="6" y="4.5" width="4.4" height="15" rx="1.4" fill="#FAF5EB" stroke="#132231" strokeWidth="1.4" />
    <rect x="13.6" y="4.5" width="4.4" height="15" rx="1.4" fill="#FAF5EB" stroke="#132231" strokeWidth="1.4" />
  </svg>
);

export const RestartIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
    <path
      d="M19.2 12 A7.2 7.2 0 1 1 16.9 6.7"
      fill="none"
      stroke="#FAF5EB"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    <path d="M17.5 3.5 L18.2 8.2 L13.4 7.7 Z" fill="#F4B950" />
  </svg>
);

export const BoostBoltIcon: React.FC<{ active?: boolean }> = ({ active }) => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path
      d="M13.5 2.5 L5.5 13.2 H11.4 L10.3 21.5 L18.5 10.8 H12.6 Z"
      fill={active ? '#FFF2BE' : '#F4B950'}
      stroke="#132231"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);

export const ChevronIcon: React.FC<{ dir: 'left' | 'right' | 'up' | 'down' }> = ({ dir }) => {
  const rotate =
    dir === 'left' ? 'rotate-180' : dir === 'up' ? '-rotate-90' : dir === 'down' ? 'rotate-90' : '';
  return (
    <svg viewBox="0 0 24 24" className={`w-6 h-6 ${rotate}`} aria-hidden="true">
      <path
        d="M9 5.5 L16 12 L9 18.5"
        fill="none"
        stroke="#FAF5EB"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
