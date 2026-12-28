import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  cycleAtmosphereMode,
  resolveAtmosphere,
  setSpeed,
  stepOnce,
  togglePause,
  useStoreSlice,
} from '../store/gameStore.ts';
import type { SimSpeed } from '../types/sim.ts';
import type { AtlasSkinId } from './skinResolver.ts';

const SPEEDS: readonly SimSpeed[] = [1, 2, 3, 5];
const ROMAN_ERAS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Distinct mechanical detent angles for the pivoting brass telegraph handle. */
function leverAngleFor(paused: boolean, speed: SimSpeed): number {
  if (paused) return -42;
  switch (speed) {
    case 1:
      return -14;
    case 2:
      return 12;
    case 3:
      return 34;
    case 5:
    default:
      return 54;
  }
}

/** Gear rotation period (seconds) scaled smoothly by active speed notch. */
function gearPeriodFor(speed: SimSpeed): number {
  switch (speed) {
    case 1:
      return 16;
    case 2:
      return 10.5;
    case 3:
      return 6.6;
    case 5:
    default:
      return 3.8;
  }
}

interface TimeTelegraphProps {
  dateLabel: string;
  eraLevel: number;
  paused: boolean;
  speed: SimSpeed;
  activeSkin: AtlasSkinId;
}

export const TimeTelegraph = memo(function TimeTelegraph({
  dateLabel,
  eraLevel,
  paused,
  speed,
  activeSkin,
}: TimeTelegraphProps) {
  const speedIdx = Math.max(0, SPEEDS.indexOf(speed));
  const eraRoman = ROMAN_ERAS[Math.max(0, Math.min(ROMAN_ERAS.length - 1, eraLevel))] ?? 'I';
  const leverDeg = leverAngleFor(paused, speed);
  const mainGearSec = gearPeriodFor(speed);
  const pinionGearSec = Number((mainGearSec * (8 / 12)).toFixed(2));
  const atmosphereMode = useStoreSlice((s) => s.atmosphereMode);
  const month = useStoreSlice((s) => s.clock.month);
  const resolvedAtmo = resolveAtmosphere(atmosphereMode, month);
  const isTwilight = resolvedAtmo === 'dusk' || resolvedAtmo === 'night';

  // Trigger a short 0.55s steam-puff + 0.4s mechanical kick ONLY when changing speed or resuming
  const prevRef = useRef<{ paused: boolean; speed: SimSpeed } | null>(null);
  const [burstId, setBurstId] = useState(0);
  const [kicking, setKicking] = useState(false);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = { paused, speed };
    if (!prev) return;
    const speedChanged = prev.speed !== speed;
    const resumed = prev.paused && !paused;
    if (speedChanged || resumed) {
      setBurstId((n) => n + 1);
      setKicking(true);
      const t = window.setTimeout(() => setKicking(false), 420);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [paused, speed]);

  return (
    <div
      className={`time-telegraph ${paused ? 'is-paused' : 'is-running'} ${kicking ? 'is-kicking' : ''}`}
      data-skin={activeSkin}
      style={
        {
          '--tg-gear-dur': `${mainGearSec}s`,
          '--tg-pinion-dur': `${pinionGearSec}s`,
        } as CSSProperties
      }
      aria-label="Chronometer and speed telegraph"
    >
      {/* Sculpted quarter-arc-to-horizontal metallic/wood housing flush to top & right */}
      <svg
        className="telegraph-housing-svg"
        viewBox="0 0 252 58"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="tg-shell-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--tg-body-top)" />
            <stop offset="58%" stopColor="var(--tg-body-mid)" />
            <stop offset="100%" stopColor="var(--tg-body-bot)" />
          </linearGradient>
          <linearGradient id="tg-rim-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--tg-rim-hi)" />
            <stop offset="50%" stopColor="var(--tg-rim-mid)" />
            <stop offset="100%" stopColor="var(--tg-rim-lo)" />
          </linearGradient>
          <linearGradient id="tg-inner-sheen" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(255,250,235,0.22)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.28)" />
          </linearGradient>
        </defs>

        {/* Outer sculptural drop-silhouette: descends from top edge -> 90° quarter-arc -> horizontal to right wall */}
        <path
          d="M 5 0 L 5 24 A 31 31 0 0 0 36 55 L 252 55 L 252 0 Z"
          fill="url(#tg-shell-grad)"
        />

        {/* Subtle beveled surface sheen */}
        <path
          d="M 8 0 L 8 23 A 28 28 0 0 0 36 51 L 252 51 L 252 0 Z"
          fill="url(#tg-inner-sheen)"
          opacity="0.32"
        />

        {/* Miniature brass steam relief nozzle on the upper curved elbow */}
        <path
          d="M 2 9 L 6 9 L 6 15 L 2 15 L 0.5 13.5 L 0.5 10.5 Z"
          fill="var(--tg-rim-mid)"
          stroke="var(--tg-rim-lo)"
          strokeWidth="0.7"
        />

        {/* Outer metallic rim / окантовка molding tracing the curve & horizontal conduit */}
        <path
          d="M 5 0 L 5 24 A 31 31 0 0 0 36 55 L 252 55"
          fill="none"
          stroke="url(#tg-rim-grad)"
          strokeWidth="2.4"
        />

        {/* Inner engraved fillet line */}
        <path
          d="M 9.5 0 L 9.5 23.5 A 26.5 26.5 0 0 0 36 50 L 252 50"
          fill="none"
          stroke="var(--tg-fillet)"
          strokeWidth="0.9"
          opacity="0.72"
        />

        {/* Recessed gear aperture peeking inside the elbow for the secondary meshing pinion */}
        <circle
          cx="51"
          cy="41"
          r="9"
          fill="rgba(8, 5, 3, 0.45)"
          stroke="var(--tg-rim-lo)"
          strokeWidth="0.8"
        />

        {/* Graduated vernier tick marks sweeping along the lower quarter-arc elbow */}
        <g stroke="var(--tg-rim-hi)" strokeWidth="1" opacity="0.65">
          <line x1="8" y1="29" x2="12.5" y2="28" />
          <line x1="11.5" y1="36.5" x2="15.5" y2="34.5" />
          <line x1="16.5" y1="43" x2="20" y2="40" />
          <line x1="23.5" y1="48" x2="26" y2="44.5" />
          <line x1="31" y1="51.2" x2="32.5" y2="47.2" />
        </g>

        {/* Subtle decorative rivets / studs along the horizontal conduit */}
        <g fill="var(--tg-rivet)" stroke="rgba(0,0,0,0.45)" strokeWidth="0.6">
          <circle cx="8" cy="4.5" r="1.4" />
          <circle cx="64" cy="52.5" r="1.5" />
          <circle cx="152" cy="52.5" r="1.5" />
          <circle cx="238" cy="52.5" r="1.5" />
        </g>

        {/* Skin-specific sculptural flourish */}
        {activeSkin === 'victorian-monarchy' && (
          <circle cx="15" cy="45" r="3" fill="#28b8a6" stroke="#f7dfa0" strokeWidth="1" />
        )}
        {activeSkin === 'modern-bakelite' && (
          <g stroke="#d9dfe6" strokeWidth="0.9" opacity="0.7">
            <line x1="72" y1="52.5" x2="132" y2="52.5" />
            <line x1="162" y1="52.5" x2="228" y2="52.5" />
          </g>
        )}
        {activeSkin === 'vanguard-steel' && (
          <rect x="70" y="51.4" width="22" height="2.2" fill="#c43225" />
        )}

        {/* Celestial crescent moon & star decals along the brass arc during Dusk / Night */}
        {isTwilight && (
          <g className="telegraph-celestial-decals" aria-hidden="true">
            <path
              d="M 24 39.5 A 4.2 4.2 0 1 1 20.4 33.8 A 3.2 3.2 0 1 0 24 39.5 Z"
              fill={resolvedAtmo === 'night' ? '#f5dfa2' : '#f2c374'}
              opacity={resolvedAtmo === 'night' ? '0.92' : '0.78'}
            />
            <path
              d="M 13.5 18 L 14.3 20 L 16.3 20.8 L 14.3 21.6 L 13.5 23.6 L 12.7 21.6 L 10.7 20.8 L 12.7 20 Z"
              fill="#f8e8b8"
              opacity={resolvedAtmo === 'night' ? '0.88' : '0.62'}
            />
            <circle cx="19" cy="27.5" r="0.95" fill="#f8e8b8" opacity="0.78" />
            <circle cx="33" cy="46.2" r="0.85" fill="#f8e8b8" opacity="0.68" />
          </g>
        )}
      </svg>

      {/* Brief 0.55s Steam-Puff Burst (3 tiny warm-white puffs; plays ONCE on speed change/resume) */}
      {burstId > 0 && (
        <div key={burstId} className="telegraph-steam-burst" aria-hidden="true">
          <span className="steam-puff steam-puff-1" />
          <span className="steam-puff steam-puff-2" />
          <span className="steam-puff steam-puff-3" />
        </div>
      )}

      {/* Secondary Counter-Rotating Meshing Pinion Gear peeking inside the curved elbow aperture */}
      <svg
        className={`telegraph-pinion-svg ${paused ? '' : 'spinning'}`}
        width={18}
        height={18}
        viewBox="0 0 20 20"
        aria-hidden="true"
      >
        <g fill="var(--tg-rim-mid)" stroke="var(--tg-rim-lo)" strokeWidth="0.6">
          {Array.from({ length: 8 }).map((_, i) => (
            <rect
              key={i}
              x={8.9}
              y={0.8}
              width={2.2}
              height={3.2}
              rx={0.5}
              transform={`rotate(${i * 45} 10 10)`}
            />
          ))}
          <circle cx={10} cy={10} r={6.1} fill="var(--tg-body-mid)" stroke="var(--tg-rim-hi)" strokeWidth="1" />
          <circle cx={10} cy={10} r={2.2} fill="var(--tg-rivet)" />
        </g>
      </svg>

      {/* Circular Play/Pause Medallion Hub + Pivoting Brass Telegraph Lever Handle */}
      <div className="telegraph-hub-wrap">
        {/* Pivoting Brass Lever Arm with Dark Ebony Knob */}
        <div
          className="telegraph-lever-pivot"
          style={{ transform: `rotate(${leverDeg}deg)` }}
          aria-hidden="true"
        >
          <span className="telegraph-lever-stem" />
          <span className="telegraph-lever-knob" />
        </div>

        {/* Main 12-tooth brass/steel clockwork bezel gear */}
        <svg
          className={`telegraph-gear-svg ${paused ? '' : 'spinning'}`}
          width={42}
          height={42}
          viewBox="0 0 42 42"
          aria-hidden="true"
        >
          <g fill="var(--tg-rim-mid)" stroke="var(--tg-rim-lo)" strokeWidth="0.7">
            {Array.from({ length: 12 }).map((_, i) => (
              <rect
                key={i}
                x={19.4}
                y={1.2}
                width={3.2}
                height={4.2}
                rx={0.6}
                transform={`rotate(${i * 30} 21 21)`}
              />
            ))}
          </g>
          <circle
            cx={21}
            cy={21}
            r={16.5}
            fill="none"
            stroke="var(--tg-rim-hi)"
            strokeWidth="1.2"
            strokeDasharray="3 2.2"
            opacity="0.82"
          />
        </svg>

        <button
          type="button"
          className={`telegraph-play-btn ${paused ? 'paused' : 'running'}`}
          onClick={togglePause}
          title="Pause / Resume (Space)"
          aria-label={paused ? 'Resume simulation' : 'Pause simulation'}
        >
          <span className={paused ? 'play-glyph-optical' : 'pause-glyph-optical'}>
            {paused ? '▶' : '❚❚'}
          </span>
        </button>
      </div>

      {/* Horizontal Rightward Conduit: Date Plate (top) + Graduated Speed Throttle & +1w Key (bottom) */}
      <div className="telegraph-conduit">
        <div className="telegraph-date-plate" title="Current Calendar Date & Era">
          <span className="telegraph-date-text">{dateLabel}</span>
          <button
            type="button"
            className="telegraph-atmo-btn"
            onClick={cycleAtmosphereMode}
            title={`Atmosphere: ${atmosphereMode === 'auto' ? `Auto (${resolvedAtmo})` : atmosphereMode} — click to cycle Day / Dusk / Night`}
            aria-label={`Cycle atmosphere lighting (current: ${atmosphereMode})`}
          >
            {resolvedAtmo === 'night' ? (
              <svg width={11} height={11} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <path d="M11.6 10.8A5.4 5.4 0 0 1 5.2 4.4a5.4 5.4 0 0 1 .7-2.6A6 6 0 1 0 14.2 10a5.4 5.4 0 0 1-2.6.8Z" />
              </svg>
            ) : resolvedAtmo === 'dusk' ? (
              <svg width={11} height={11} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
                <path d="M2 11.5h12" />
                <path d="M4.5 11.5a3.5 3.5 0 0 1 7 0" fill="currentColor" />
                <path d="M8 3v2M4 5.2l1.2 1.2M12 5.2l-1.2 1.2" strokeLinecap="round" />
              </svg>
            ) : (
              <svg width={11} height={11} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
                <circle cx={8} cy={8} r={2.8} fill="currentColor" />
                <path d="M8 1.8v1.7M8 12.5v1.7M1.8 8h1.7M12.5 8h1.7M3.6 3.6l1.2 1.2M11.2 11.2l1.2 1.2M12.4 3.6l-1.2 1.2M4.8 11.2l-1.2 1.2" strokeLinecap="round" />
              </svg>
            )}
          </button>
          <span className="telegraph-era-num" aria-label={`Era ${eraLevel}`}>
            {eraRoman}
          </span>
        </div>

        <div className="telegraph-throttle-row">
          <div
            className="telegraph-track"
            style={{ '--speed-idx': speedIdx } as CSSProperties}
            role="group"
            aria-label="Simulation speed throttle"
          >
            {/* GPU-composited sliding brass carriage pointer */}
            <div className="telegraph-carriage" aria-hidden="true">
              <span className="telegraph-needle" />
            </div>

            {SPEEDS.map((sp) => {
              const isSelected = speed === sp;
              const isActive = !paused && isSelected;
              return (
                <button
                  key={sp}
                  type="button"
                  className={`telegraph-notch ${isActive ? 'active' : ''} ${isSelected && paused ? 'parked' : ''}`}
                  onClick={() => setSpeed(sp, false)}
                  title={`Speed ${sp}× (key ${sp})`}
                  aria-pressed={isActive}
                >
                  <span>{sp}×</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="telegraph-step-key"
            onClick={stepOnce}
            title="Advance 1 week"
          >
            +1w
          </button>
        </div>
      </div>
    </div>
  );
});
