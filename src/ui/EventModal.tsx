import { memo, useEffect } from 'react';
import { INTEREST_GROUPS, LAW_CATEGORIES } from '../data/politics.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import {
  dismissEventModal,
  resolveEventChoice,
  toggleAutoPauseOnEvents,
  useStoreSlice,
} from '../store/gameStore.ts';
import { CommandOpcode, type SimCommand } from '../types/commands.ts';
import type { EventData } from '../types/sim.ts';
import { UiIcon, type UiIconName } from './icons/index.tsx';
import { NestedTooltip, type TooltipEffectChip } from './NestedTooltip.tsx';

type EventTheme = 'court' | 'maritime' | 'guildhall' | 'foundry' | 'agrarian' | 'military' | 'observatory';
type PlaqueEmblem = 'seal' | 'coin' | 'scales' | 'sword' | 'anchor' | 'scroll' | 'wheat';

interface ResolvedPlaque {
  id: string;
  wasmChoiceIndex: number;
  label: string;
  quote: string;
  emblem: PlaqueEmblem;
  effects: TooltipEffectChip[];
  tooltipTitle: string;
  tooltipDescription: string;
  extraCommands?: SimCommand[];
}

const PLAQUE_ICON_MAP: Readonly<Record<PlaqueEmblem, UiIconName>> = {
  seal: 'prestige',
  coin: 'treasury',
  scales: 'legitimacy',
  sword: 'war',
  anchor: 'trade',
  scroll: 'decree',
  wheat: 'supply',
};

function prettifyTitle(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function pickEventTheme(event: EventData, year: number): EventTheme {
  const k = event.titleKey.toLowerCase();
  // Explicit event kinds take precedence so a 1667 merchant guild petition renders Maritime, never a 19th-c foundry!
  if (event.kind === 3) return 'maritime';
  if (event.kind === 1) return 'agrarian';
  if (event.kind === 2) return year < 1789 ? 'guildhall' : 'foundry';
  if (/merchant|trade|port|charter|maritime|bourse|exchange/.test(k)) return 'maritime';
  if (/tax|revolt|harvest|bread|agrarian/.test(k)) return 'agrarian';
  if (/strike|labor|guild|factory|workshop/.test(k)) return year < 1789 ? 'guildhall' : 'foundry';
  if (event.lawCategory === 4 || /army|military|garrison|war/.test(k)) return 'military';
  if (event.lawCategory === 5 || /school|university|science|press/.test(k)) return 'observatory';
  return 'court';
}

/** Crisp 520x112 panoramic period engraving vignette tailored to the event's historical category. */
function PanoramicVignette({ theme }: { theme: EventTheme }) {
  return (
    <svg
      viewBox="0 0 520 112"
      width="100%"
      height="112"
      aria-hidden="true"
      className="event-vignette-svg"
    >
      <defs>
        <linearGradient id={`ev-sky-${theme}`} x1="0" y1="0" x2="0" y2="1">
          {theme === 'maritime' && (
            <>
              <stop offset="0%" stopColor="#264760" />
              <stop offset="56%" stopColor="#6c8fa1" />
              <stop offset="100%" stopColor="#dfc79b" />
            </>
          )}
          {theme === 'court' && (
            <>
              <stop offset="0%" stopColor="#3c261d" />
              <stop offset="58%" stopColor="#6c452d" />
              <stop offset="100%" stopColor="#c79e61" />
            </>
          )}
          {theme === 'guildhall' && (
            <>
              <stop offset="0%" stopColor="#2b3648" />
              <stop offset="56%" stopColor="#6f5a4a" />
              <stop offset="100%" stopColor="#d9b474" />
            </>
          )}
          {theme === 'foundry' && (
            <>
              <stop offset="0%" stopColor="#26242a" />
              <stop offset="56%" stopColor="#58423a" />
              <stop offset="100%" stopColor="#d18448" />
            </>
          )}
          {theme === 'agrarian' && (
            <>
              <stop offset="0%" stopColor="#3b4d5a" />
              <stop offset="52%" stopColor="#8c967e" />
              <stop offset="100%" stopColor="#e2c37d" />
            </>
          )}
          {theme === 'military' && (
            <>
              <stop offset="0%" stopColor="#2a1f24" />
              <stop offset="56%" stopColor="#69332d" />
              <stop offset="100%" stopColor="#d29a5e" />
            </>
          )}
          {theme === 'observatory' && (
            <>
              <stop offset="0%" stopColor="#16233a" />
              <stop offset="60%" stopColor="#2c4b6e" />
              <stop offset="100%" stopColor="#b99c6b" />
            </>
          )}
        </linearGradient>
        <pattern id="ev-etch" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 6 L6 0" stroke="rgba(26,18,12,0.09)" strokeWidth="0.6" />
        </pattern>
      </defs>

      <rect width="520" height="112" fill={`url(#ev-sky-${theme})`} />

      {theme === 'maritime' && (
        <>
          <circle cx="388" cy="36" r="22" fill="rgba(255,238,192,0.34)" />
          <path d="M34 32 Q62 18 96 28 Q122 18 152 34 Z" fill="rgba(246,238,220,0.28)" />
          <path d="M250 26 Q284 12 318 24 Q346 14 374 28 Z" fill="rgba(246,238,220,0.22)" />
          <rect x="0" y="72" width="520" height="40" fill="#1d4c63" />
          <path
            d="M0 78 Q30 73 60 78 T120 78 T180 78 T240 78 T300 78 T360 78 T420 78 T480 78 T520 78"
            fill="none"
            stroke="rgba(182,224,234,0.36)"
            strokeWidth="1.4"
          />
          <path
            d="M0 91 Q36 86 72 91 T144 91 T216 91 T288 91 T360 91 T432 91 T520 91"
            fill="none"
            stroke="rgba(182,224,234,0.24)"
            strokeWidth="1.1"
          />
          <path d="M0 84 L96 84 L106 72 L0 72 Z" fill="#4f4335" />
          <rect x="52" y="34" width="14" height="38" fill="#efe6d2" stroke="#2c2017" strokeWidth="1" />
          <rect x="52" y="45" width="14" height="7" fill="#b43e30" />
          <rect x="52" y="59" width="14" height="7" fill="#b43e30" />
          <polygon points="50,34 68,34 59,24" fill="#2c2017" />
          <circle cx="59" cy="30" r="3.4" fill="#ffe999" />
          <g transform="translate(268, 76)">
            <path d="M-54 0 L52 0 L38 14 L-40 14 Z" fill="#3a2417" stroke="#18100a" strokeWidth="1" />
            <line x1="-16" y1="0" x2="-16" y2="-48" stroke="#24170f" strokeWidth="2.2" />
            <line x1="14" y1="0" x2="14" y2="-56" stroke="#24170f" strokeWidth="2.4" />
            <path d="M-36 -8 Q-14 -24 -16 -42 L4 -36 Q-2 -20 4 -8 Z" fill="#f6ecda" stroke="#5d4b37" strokeWidth="0.9" />
            <path d="M-4 -6 Q20 -26 14 -50 L38 -42 Q30 -20 36 -6 Z" fill="#fbf3e2" stroke="#5d4b37" strokeWidth="0.9" />
            <polygon points="14,-56 32,-52 14,-48" fill="#b83428" />
          </g>
          <g transform="translate(428, 73) scale(0.55)">
            <path d="M-34 0 L34 0 L24 10 L-24 10 Z" fill="#2d1d14" />
            <path d="M-12 -3 L0 -42 L20 -4 Z" fill="#efe4cd" />
          </g>
        </>
      )}

      {theme === 'court' && (
        <>
          <rect x="0" y="76" width="520" height="36" fill="#322017" />
          {[50, 155, 260, 365, 470].map((cx) => (
            <g key={cx}>
              <path
                d={`M${cx - 38} 76 L${cx - 38} 34 Q${cx} 6 ${cx + 38} 34 L${cx + 38} 76 Z`}
                fill="rgba(255,228,168,0.12)"
                stroke="#cfa459"
                strokeWidth="1.2"
              />
              <rect x={cx - 46} y="24" width="12" height="52" fill="#493122" stroke="#22140d" strokeWidth="0.9" />
            </g>
          ))}
          <line x1="260" y1="0" x2="260" y2="26" stroke="#e4bc69" strokeWidth="2" />
          <path d="M224 28 Q260 40 296 28" fill="none" stroke="#e4bc69" strokeWidth="2.2" />
          {[226, 243, 260, 277, 294].map((x) => (
            <circle key={x} cx={x} cy="25" r="3" fill="#fff2b5" />
          ))}
          <rect x="130" y="78" width="260" height="16" rx="2" fill="#5b3b25" stroke="#cfa459" strokeWidth="1" />
          <path d="M226 70 L294 70 L298 86 L222 86 Z" fill="#f5ead4" stroke="#7c5d37" strokeWidth="1" />
          <circle cx="282" cy="80" r="5" fill="#a82822" />
          <g transform="translate(182, 66)">
            <line x1="0" y1="12" x2="0" y2="-10" stroke="#e2b963" strokeWidth="1.8" />
            <line x1="-14" y1="-8" x2="14" y2="-8" stroke="#e2b963" strokeWidth="1.6" />
            <path d="M-18 2 Q-14 8 -10 2 Z" fill="#e2b963" />
            <path d="M10 2 Q14 8 18 2 Z" fill="#e2b963" />
          </g>
        </>
      )}

      {theme === 'guildhall' && (
        <>
          {/* Early-modern Baroque belfry & stepped gabled guildhalls (pre-1789 urban workshop square) */}
          <circle cx="408" cy="30" r="18" fill="rgba(255,236,184,0.28)" />
          <g transform="translate(260, 86)">
            <rect x="-18" y="-58" width="36" height="58" fill="#d8c8a8" stroke="#35261b" strokeWidth="1.1" />
            <path d="M-20 -58 Q0 -76 20 -58 Z" fill="#465864" stroke="#221912" strokeWidth="1" />
            <line x1="0" y1="-74" x2="0" y2="-84" stroke="#e4bc69" strokeWidth="1.6" />
            <polygon points="0,-83 9,-80 0,-77" fill="#e4bc69" />
            <circle cx="0" cy="-42" r="8" fill="#f7eed9" stroke="#5b4328" strokeWidth="1.2" />
            <line x1="0" y1="-42" x2="0" y2="-47" stroke="#2a1d13" strokeWidth="1.2" />
            <line x1="0" y1="-42" x2="4" y2="-40" stroke="#2a1d13" strokeWidth="1.1" />
            <path d="M-10 0 L-10 -20 Q0 -29 10 -20 L10 0 Z" fill="#3a271b" stroke="#b99047" strokeWidth="1" />
          </g>
          <path
            d="M42 86 L42 50 L54 50 L54 42 L68 42 L68 34 L94 34 L94 42 L108 42 L108 50 L122 50 L122 86 Z"
            fill="#8b4b38"
            stroke="#2a1a13"
            strokeWidth="1.1"
          />
          <rect x="122" y="48" width="116" height="38" fill="#c9b492" stroke="#35261b" strokeWidth="1" />
          <polygon points="118,48 180,32 242,48" fill="#5e3a2c" stroke="#2a1a13" strokeWidth="1" />
          {[142, 168, 194, 220].map((x) => (
            <path key={x} d={`M${x - 8} 86 L${x - 8} 68 Q${x} 60 ${x + 8} 68 L${x + 8} 86 Z`} fill="#3b281c" />
          ))}
          <rect x="282" y="48" width="114" height="38" fill="#c4ad89" stroke="#35261b" strokeWidth="1" />
          <polygon points="278,48 339,32 400,48" fill="#58372a" stroke="#2a1a13" strokeWidth="1" />
          {[300, 326, 352, 378].map((x) => (
            <path key={x} d={`M${x - 8} 86 L${x - 8} 68 Q${x} 60 ${x + 8} 68 L${x + 8} 86 Z`} fill="#3b281c" />
          ))}
          <path
            d="M396 86 L396 46 L412 46 L412 38 L434 38 L434 46 L450 46 L450 54 L478 54 L478 86 Z"
            fill="#7b4232"
            stroke="#2a1a13"
            strokeWidth="1.1"
          />
          {[76, 180, 339, 434].map((x) => (
            <g key={x}>
              <line x1={x} y1="46" x2={x} y2="62" stroke="#e4bc69" strokeWidth="1.1" />
              <polygon points={`${x - 4},48 ${x + 4},48 ${x + 4},61 ${x},58 ${x - 4},61`} fill="#9e2a22" stroke="#e4bc69" strokeWidth="0.6" />
            </g>
          ))}
          <rect x="0" y="86" width="520" height="26" fill="#46382c" />
          <line x1="0" y1="86" x2="520" y2="86" stroke="#c8a25a" strokeWidth="1" opacity="0.5" />
        </>
      )}

      {theme === 'foundry' && (
        <>
          <circle cx="118" cy="24" r="14" fill="rgba(232,226,216,0.24)" />
          <circle cx="136" cy="18" r="18" fill="rgba(232,226,216,0.18)" />
          <circle cx="386" cy="22" r="15" fill="rgba(232,226,216,0.24)" />
          <circle cx="408" cy="14" r="20" fill="rgba(232,226,216,0.16)" />
          <rect x="108" y="28" width="12" height="58" fill="#3a2824" />
          <rect x="132" y="42" width="10" height="44" fill="#4b322b" />
          <rect x="378" y="26" width="14" height="60" fill="#3a2824" />
          <polygon points="48,88 48,54 96,42 144,54 144,88" fill="#5e362c" stroke="#231614" strokeWidth="1.1" />
          <polygon points="154,88 154,48 260,34 366,48 366,88" fill="#6b3d30" stroke="#231614" strokeWidth="1.2" />
          <rect x="372" y="54" width="96" height="34" fill="#4d2e26" stroke="#231614" strokeWidth="1" />
          {[196, 260, 324].map((x) => (
            <path
              key={x}
              d={`M${x - 12} 88 L${x - 12} 66 Q${x} 55 ${x + 12} 66 L${x + 12} 88 Z`}
              fill="#f3b053"
              stroke="#2a1a14"
              strokeWidth="1.2"
            />
          ))}
          <g transform="translate(260, 74)">
            <circle r="18" fill="none" stroke="#c89e52" strokeWidth="2.6" />
            <circle r="5" fill="#c89e52" />
            <line x1="-17" y1="0" x2="17" y2="0" stroke="#c89e52" strokeWidth="1.6" />
            <line x1="0" y1="-17" x2="0" y2="17" stroke="#c89e52" strokeWidth="1.6" />
          </g>
          <rect x="0" y="88" width="520" height="24" fill="#2b201c" />
        </>
      )}

      {theme === 'agrarian' && (
        <>
          <path d="M0 78 Q120 48 250 70 T520 64 L520 112 L0 112 Z" fill="#7c8f53" />
          <path d="M0 90 Q160 66 320 84 T520 76 L520 112 L0 112 Z" fill="#c8a454" />
          <g transform="translate(132, 62)">
            <polygon points="-10,16 -6,-16 6,-16 10,16" fill="#efe4cd" stroke="#3c2f23" strokeWidth="1.1" />
            <path d="M-7 -16 Q0 -24 7 -16 Z" fill="#8b422d" />
            <g transform="translate(0, -13) rotate(22)">
              <line x1="-22" y1="0" x2="22" y2="0" stroke="#3b2818" strokeWidth="1.6" />
              <line x1="0" y1="-22" x2="0" y2="22" stroke="#3b2818" strokeWidth="1.6" />
              <rect x="3" y="-4" width="18" height="4" fill="rgba(250,244,230,0.85)" />
              <rect x="-21" y="0" width="18" height="4" fill="rgba(250,244,230,0.85)" />
              <rect x="0" y="3" width="4" height="18" fill="rgba(250,244,230,0.85)" />
              <rect x="-4" y="-21" width="4" height="18" fill="rgba(250,244,230,0.85)" />
            </g>
          </g>
          <g transform="translate(362, 76)">
            <rect x="-26" y="-14" width="52" height="22" fill="#e8dcc2" stroke="#3c2d20" strokeWidth="1" />
            <polygon points="-30,-14 0,-30 30,-14" fill="#9a4530" stroke="#3c2d20" strokeWidth="1" />
          </g>
          {[220, 252, 284].map((x) => (
            <path
              key={x}
              d={`M${x} 96 Q${x - 7} 82 ${x - 2} 72 Q${x + 2} 82 ${x + 8} 96 Z`}
              fill="#e7c66d"
              stroke="#7e5f27"
              strokeWidth="0.9"
            />
          ))}
        </>
      )}

      {theme === 'military' && (
        <>
          <path d="M0 82 L520 82 L520 112 L0 112 Z" fill="#342620" />
          <path
            d="M40 82 L40 52 L56 52 L56 60 L72 60 L72 52 L88 52 L88 60 L104 60 L104 52 L120 52 L120 82 Z"
            fill="#66584b"
            stroke="#221914"
            strokeWidth="1"
          />
          <path
            d="M400 82 L400 52 L416 52 L416 60 L432 60 L432 52 L448 52 L448 60 L464 60 L464 52 L480 52 L480 82 Z"
            fill="#66584b"
            stroke="#221914"
            strokeWidth="1"
          />
          <g transform="translate(260, 58)">
            <line x1="-42" y1="24" x2="42" y2="-28" stroke="#e4d6be" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="42" y1="24" x2="-42" y2="-28" stroke="#e4d6be" strokeWidth="3.2" strokeLinecap="round" />
            <circle r="15" fill="#9a2722" stroke="#e0b861" strokeWidth="2.2" />
            <polygon points="0,-9 3,-2 10,-2 4,3 6,10 0,6 -6,10 -4,3 -10,-2 -3,-2" fill="#f3d485" />
          </g>
        </>
      )}

      {theme === 'observatory' && (
        <>
          {[68, 128, 190, 332, 396, 456].map((x, idx) => (
            <circle key={x} cx={x} cy={18 + (idx % 3) * 14} r={idx % 2 === 0 ? 1.8 : 1.2} fill="#f7e6b2" />
          ))}
          <g transform="translate(260, 58)">
            <circle r="34" fill="none" stroke="#dfb766" strokeWidth="1.6" />
            <ellipse rx="34" ry="13" fill="none" stroke="#dfb766" strokeWidth="1.3" transform="rotate(-24)" />
            <ellipse rx="34" ry="13" fill="none" stroke="#dfb766" strokeWidth="1.3" transform="rotate(24)" />
            <circle r="6" fill="#f5d57d" />
            <line x1="0" y1="34" x2="0" y2="52" stroke="#dfb766" strokeWidth="2.4" />
            <line x1="-22" y1="50" x2="22" y2="50" stroke="#dfb766" strokeWidth="2.6" />
          </g>
        </>
      )}

      <rect width="520" height="112" fill="url(#ev-etch)" />
      <rect x="3" y="3" width="514" height="106" fill="none" stroke="rgba(224,186,108,0.68)" strokeWidth="1.2" />
      <rect x="6" y="6" width="508" height="100" fill="none" stroke="rgba(224,186,108,0.28)" strokeWidth="0.7" />
    </svg>
  );
}

const PRE_INDUSTRIAL_IG_NAMES: Readonly<Record<number, string>> = {
  0: 'Landed Nobility',
  1: 'Mercantile Guilds',
  2: 'Journeymen Guilds',
  3: 'Scholars & Jurists',
  4: 'Burghers & Artisans',
  5: 'Peasantry',
  6: 'Royal Officer Corps',
  7: 'Clergy & Prelates',
};

function eraAuthenticIgName(igId: number, year: number): string {
  if (year < 1789 && PRE_INDUSTRIAL_IG_NAMES[igId]) {
    return PRE_INDUSTRIAL_IG_NAMES[igId];
  }
  return INTEREST_GROUPS[igId]?.name ?? 'the Estates';
}

function chamberLabelForGov(govLaw: number, year: number): { kicker: string; venue: string; edictBtn: string } {
  if (govLaw === 5) {
    return {
      kicker: 'Sejm Deliberation',
      venue: 'the noble Sejm',
      edictBtn: 'Press the Measure Through the Sejm',
    };
  }
  if (govLaw === 6) {
    return {
      kicker: 'Council of Ten Deliberation',
      venue: 'the Doge’s Council',
      edictBtn: 'Enforce the Council Decree',
    };
  }
  if (govLaw === 2 || govLaw === 3 || govLaw === 4) {
    return {
      kicker: 'Parliamentary Debate',
      venue: 'the chamber of deputies',
      edictBtn: 'Force the Measure Through Chamber',
    };
  }
  return {
    kicker: year < 1789 ? 'Privy Council & Estates Debate' : 'Crown Council Debate',
    venue: 'the royal estates',
    edictBtn: 'Enforce by Royal Edict',
  };
}

/** Builds rich narrative copy & variable 1–4 meaningful choices backed by real WASM opcodes. */
function buildEventFolio(
  event: EventData,
  realmName: string,
  lawCatName: string | undefined,
  targetLawName: string | undefined,
  igName: string,
  govLaw: number,
  year: number,
  currentTaxRate: number,
  currentBudget: { admin: number; military: number; infra: number },
): {
  kicker: string;
  title: string;
  prose: string;
  plaques: ResolvedPlaque[];
} {
  const c0 = event.choices[0];
  const c1 = event.choices[1];
  const c2 = event.choices[2];
  const cid = event.countryId;
  const chamber = chamberLabelForGov(govLaw, year);

  if (event.kind === 0) {
    const billTitle = targetLawName
      ? `The ${targetLawName} Statute`
      : lawCatName
        ? `Deliberations on ${lawCatName}`
        : prettifyTitle(event.titleKey);

    if (event.eventId % 5 === 0) {
      return {
        kicker: 'Solemn Crown Proclamation',
        title: `${billTitle} — Royal Reading`,
        prose: `Envoys and jurists across ${realmName} have assembled beneath the vaulted gallery as ${igName} registers its formal remonstrance on ${billTitle}. The Chancellor awaits your seal to enter the reading into the realm's statutes.`,
        plaques: [
          {
            id: 'proclaim-sole',
            wasmChoiceIndex: 0,
            label: 'So Be It — Press the Reading Forward',
            quote: '“Let the clerks record our will upon the parchment of state.”',
            emblem: 'seal',
            effects: [
              { label: '+30% Enactment Progress', tone: 'pos' },
              { label: '+12% Passage Chance', tone: 'pos' },
              { label: `${igName} -18% Approval`, tone: 'neg' },
            ],
            tooltipTitle: 'Ceremonial Crown Reading',
            tooltipDescription:
              'Forces the current legislative stage forward decisively, boosting enactment odds while testing the patience of opposing estates.',
          },
        ],
      };
    }

    const plaques: ResolvedPlaque[] = [
      {
        id: 'law-0',
        wasmChoiceIndex: 0,
        label: c0?.label || chamber.edictBtn,
        quote: '“The Crown hesitates only when it doubts its own mandate.”',
        emblem: 'seal',
        effects: [
          { label: '+30% Progress', tone: 'pos' },
          { label: '+12% Pass Odds', tone: 'pos' },
          { label: `${igName} -18%`, tone: 'neg' },
        ],
        tooltipTitle: 'Executive Cloture',
        tooltipDescription:
          'Pushes the active law enactment directly toward completion at the cost of estranging the petitioning estate.',
      },
      {
        id: 'law-1',
        wasmChoiceIndex: 1,
        label: c1?.label || 'Grant Patronage Concessions',
        quote: '“A purse well placed quiets louder voices than any decree.”',
        emblem: 'coin',
        effects: [
          { label: '-£3,000 Treasury', tone: 'warn' },
          { label: '+15% Progress', tone: 'pos' },
          { label: `${igName} +14%`, tone: 'pos' },
        ],
        tooltipTitle: 'Treasury Brokerage',
        tooltipDescription:
          'Disburses £3,000 from the state treasury to secure committee votes, advancing the law while warming relations with the estate.',
      },
      {
        id: 'law-2',
        wasmChoiceIndex: 2,
        label: c2?.label || 'Amend Clauses to Appease Estate',
        quote: '“Patience preserves the coalition when haste would fracture it.”',
        emblem: 'scales',
        effects: [
          { label: `${igName} +25%`, tone: 'pos' },
          { label: '-12% Progress', tone: 'neg' },
        ],
        tooltipTitle: 'Conciliatory Amendment',
        tooltipDescription:
          'Delays enactment progress slightly in exchange for a strong surge in estate approval.',
      },
    ];

    if (event.eventId % 2 === 1) {
      plaques.push({
        id: 'law-3-withdraw',
        wasmChoiceIndex: 2,
        label: 'Withdraw the Statute for Domestic Harmony',
        quote: '“Better to shelve a contentious charter than divide the realm.”',
        emblem: 'scroll',
        effects: [
          { label: 'Cancels Active Statute', tone: 'warn' },
          { label: `${igName} +25%`, tone: 'pos' },
        ],
        tooltipTitle: 'Formal Withdrawal',
        tooltipDescription:
          'Cancels the active law enactment cleanly and restores goodwill across the objecting estate.',
        extraCommands: [{ op: CommandOpcode.CancelLawEnactment, countryId: cid }],
      });
    }

    return {
      kicker: chamber.kicker,
      title: billTitle,
      prose: `Spokesmen for ${igName} have risen in ${chamber.venue} of ${realmName} to contest ${billTitle}. Pamphleteers crowd the porticoes outside while ministers urge a decisive ruling before the session stalls.`,
      plaques,
    };
  }

  if (event.kind === 1) {
    const loweredTax = Math.max(0.08, +(currentTaxRate - 0.03).toFixed(2));
    return {
      kicker: 'Provincial Fiscal Crisis',
      title: 'Remonstrance Against the Crown Tax',
      prose: `Provincial bailiffs report locked granaries and burning assessment rolls across ${realmName}. Delegates sympathetic to ${igName} declare the present levy unbearable and demand relief before unrest spreads to neighboring shires.`,
      plaques: [
        {
          id: 'tax-0',
          wasmChoiceIndex: 0,
          label: c0?.label || 'Issue Emergency Rebate & Remit Arrears',
          quote: '“Spare the provinces today that they may prosper tomorrow.”',
          emblem: 'coin',
          effects: [
            { label: '-£4,400 Treasury', tone: 'warn' },
            { label: '-8% Provincial Unrest', tone: 'pos' },
            { label: `${igName} +24%`, tone: 'pos' },
          ],
          tooltipTitle: 'Treasury Remission',
          tooltipDescription:
            'Pays £4,400 in direct tax rebates to cool provincial unrest across all owned states and restore faction loyalty.',
        },
        {
          id: 'tax-1',
          wasmChoiceIndex: 1,
          label: c1?.label || 'Enforce Collection by Bailiff & Writ',
          quote: '“The treasury cannot bend to every provincial murmur.”',
          emblem: 'sword',
          effects: [
            { label: `${igName} -20%`, tone: 'neg' },
            { label: '+5% Unrest', tone: 'neg' },
            { label: '-5% Legitimacy', tone: 'neg' },
          ],
          tooltipTitle: 'Strict Fiscal Enforcement',
          tooltipDescription:
            'Preserves the treasury intact at the price of sharper unrest and lower government legitimacy.',
        },
        {
          id: 'tax-2-cut',
          wasmChoiceIndex: 0,
          label: `Permanent Tax Relief (→ ${Math.round(loweredTax * 100)}%)`,
          quote: '“Lower the yoke permanently and watch commerce revive.”',
          emblem: 'wheat',
          effects: [
            { label: `Tax Rate → ${Math.round(loweredTax * 100)}%`, tone: 'pos' },
            { label: '-£4,400 Rebate', tone: 'warn' },
            { label: '-8% Unrest', tone: 'pos' },
          ],
          tooltipTitle: 'Permanent Fiscal Reform',
          tooltipDescription:
            'Cuts the national tax rate permanently while issuing emergency relief to calm the provinces and raise Standard of Living.',
          extraCommands: [{ op: CommandOpcode.SetTaxRate, countryId: cid, rate: loweredTax }],
        },
        {
          id: 'tax-3-garrison',
          wasmChoiceIndex: 1,
          label: 'Bolster Garrisons & Hold the Assessments',
          quote: '“Order is the foundation upon which every coin is struck.”',
          emblem: 'scales',
          effects: [
            { label: '+10% Military Funding', tone: 'warn' },
            { label: '+5% Unrest', tone: 'neg' },
            { label: 'Preserves Treasury', tone: 'pos' },
          ],
          tooltipTitle: 'Garrison Pacification',
          tooltipDescription:
            'Raises military readiness funding while refusing tax concessions.',
          extraCommands: [
            {
              op: CommandOpcode.SetBudgetSliders,
              countryId: cid,
              adminScale: currentBudget.admin,
              militaryScale: Math.min(1.5, +(currentBudget.military + 0.1).toFixed(2)),
              infraScale: currentBudget.infra,
            },
          ],
        },
      ],
    };
  }

  if (event.kind === 2) {
    return {
      kicker: 'Urban Guild & Workshop Unrest',
      title: 'Stoppage in the Manufactories',
      prose: `Looms and forges have fallen silent across the workshop quarters of ${realmName}. Artisans and journeymen aligned with ${igName} march beneath guild banners demanding fair wages and cheaper bread.`,
      plaques: [
        {
          id: 'strike-0',
          wasmChoiceIndex: 0,
          label: c0?.label || 'Arbitrate Settlement & Wage Relief',
          quote: '“Keep the workshops humming by honoring the craftsmen’s bread.”',
          emblem: 'scales',
          effects: [
            { label: '-£4,400 Treasury', tone: 'warn' },
            { label: '-8% Unrest', tone: 'pos' },
            { label: `${igName} +24%`, tone: 'pos' },
          ],
          tooltipTitle: 'Crown Arbitration',
          tooltipDescription:
            'Funds a mediated settlement to end the stoppage swiftly and cool radicalism across your states.',
        },
        {
          id: 'strike-1',
          wasmChoiceIndex: 1,
          label: c1?.label || 'Back the Master Guilds & Break the Strike',
          quote: '“Contract and discipline must hold inside every workshop.”',
          emblem: 'sword',
          effects: [
            { label: `${igName} -20%`, tone: 'neg' },
            { label: '+5% Unrest', tone: 'neg' },
            { label: '-5% Legitimacy', tone: 'neg' },
          ],
          tooltipTitle: 'Hardline Dispersal',
          tooltipDescription:
            'Avoids treasury outlays at the expense of rising turmoil and discontent.',
        },
        {
          id: 'strike-2-grain',
          wasmChoiceIndex: 0,
          label: 'Suspend Grain Tariffs to Lower Bread Prices',
          quote: '“An overflowing grain wharf quiets the streets faster than soldiers.”',
          emblem: 'wheat',
          effects: [
            { label: 'Grain Tariff → Free (0%)', tone: 'pos' },
            { label: '-£4,400 Relief', tone: 'warn' },
            { label: '-8% Unrest', tone: 'pos' },
          ],
          tooltipTitle: 'Open Grain Wharves',
          tooltipDescription:
            'Drops Grain import tariffs to 0% immediately to push down staple prices alongside emergency municipal relief.',
          extraCommands: [{ op: CommandOpcode.SetTariff, countryId: cid, goodId: 0, level: 0 }],
        },
      ],
    };
  }

  const variant = event.eventId % 3;
  if (variant === 0) {
    return {
      kicker: 'Royal Commercial Charter',
      title: 'Syndicate of the Bourse Petitions the Crown',
      prose: `Prosperous shipowners and counting-house factors from ${igName} have laid a gilded charter before the treasury of ${realmName}, pledging fresh private capital to expand warehouses, wharves, and trade ventures.`,
      plaques: [
        {
          id: 'merch-sole',
          wasmChoiceIndex: 0,
          label: 'Affix the Great Seal — So Be It',
          quote: '“May the fleets of the realm sail under fair winds and full ledgers.”',
          emblem: 'seal',
          effects: [
            { label: '+£3,600 Investment Pool', tone: 'pos' },
            { label: `${igName} +15% Approval`, tone: 'pos' },
          ],
          tooltipTitle: 'Chartered Investment Surge',
          tooltipDescription:
            'Enters the merchant syndicate’s charter into law, expanding your private investment pool and delighting commercial estates.',
        },
      ],
    };
  }

  const merchPlaques: ResolvedPlaque[] = [
    {
      id: 'merch-0',
      wasmChoiceIndex: 0,
      label: c0?.label || 'Charter the Merchant Consortium',
      quote: '“Empower private capital and the harbors will build themselves.”',
      emblem: 'anchor',
      effects: [
        { label: '+£3,600 Investment Pool', tone: 'pos' },
        { label: `${igName} +15%`, tone: 'pos' },
      ],
      tooltipTitle: 'Investment Charter',
      tooltipDescription:
        'Channels private merchant wealth into your national investment pool to accelerate construction.',
    },
    {
      id: 'merch-1',
      wasmChoiceIndex: 1,
      label: c1?.label || 'Levy Extraordinary Port & Stamp Dues',
      quote: '“Gold in the state vault today outweighs promises tomorrow.”',
      emblem: 'coin',
      effects: [
        { label: '+£3,200 State Treasury', tone: 'pos' },
        { label: `${igName} -8%`, tone: 'neg' },
      ],
      tooltipTitle: 'Direct Customs Windfall',
      tooltipDescription:
        'Collects £3,200 directly into the national treasury at a modest cost to merchant approval.',
    },
    {
      id: 'merch-2-free',
      wasmChoiceIndex: 0,
      label: 'Open Duty-Free Timber & Textile Quays',
      quote: '“Free wharves draw every cargo ship from Lisbon to Danzig.”',
      emblem: 'scroll',
      effects: [
        { label: 'Timber Tariff → Free (0%)', tone: 'pos' },
        { label: '+£3,600 Investment Pool', tone: 'pos' },
      ],
      tooltipTitle: 'Free Trade Concession',
      tooltipDescription:
        'Removes import tariffs on Wood (good #1) to lower construction costs while approving the consortium’s investment pledge.',
      extraCommands: [{ op: CommandOpcode.SetTariff, countryId: cid, goodId: 1, level: 0 }],
    },
  ];

  if (variant === 2) {
    merchPlaques.push({
      id: 'merch-3-protect',
      wasmChoiceIndex: 1,
      label: 'Enact Protective Textile Duties & Collect Dues',
      quote: '“Shield our native weavers while the customs house fills our coffers.”',
      emblem: 'scales',
      effects: [
        { label: 'Clothes Tariff → Protect (25%)', tone: 'warn' },
        { label: '+£3,200 Treasury', tone: 'pos' },
        { label: `${igName} -8%`, tone: 'neg' },
      ],
      tooltipTitle: 'Mercantilist Tariff Shield',
      tooltipDescription:
        'Raises protective tariffs on Clothes (good #10) to shelter domestic workshops while collecting port dues.',
      extraCommands: [{ op: CommandOpcode.SetTariff, countryId: cid, goodId: 10, level: 2 }],
    });
  }

  return {
    kicker: 'Commercial Council & Customs',
    title: 'Petition of the Maritime Exchanges',
    prose: `Envoys from the counting houses of ${realmName} and ${igName} have laid competing ledgers before your council. With cargo vessels riding at anchor, your ruling will shape whether trade flows into private ventures or crown coffers.`,
    plaques: merchPlaques,
  };
}

export const EventModal = memo(function EventModal() {
  const event = useStoreSlice((s) => s.activeEvent);
  const clock = useStoreSlice((s) => s.clock);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const autoPauseOnEvents = useStoreSlice((s) => s.autoPauseOnEvents);
  const taxRate = useStoreSlice((s) => s.snapshot?.country.taxRate ?? 0.2);
  const govLaw = useStoreSlice((s) => s.snapshot?.country.laws?.[0] ?? 0);
  const prefs = useStoreSlice((s) => s.prefs);

  // Capture Escape while EventModal is active so it cleanly defers the decree without closing drawers behind it
  useEffect(() => {
    if (!event) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        dismissEventModal();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [event]);

  if (!event) return null;

  const countries = getBookmarkCountries(bookmark);
  const realmName = countries[playerCountryId]?.name ?? 'the Realm';
  const lawCat = LAW_CATEGORIES[event.lawCategory];
  const targetLaw = lawCat?.options[event.targetLaw];
  const igLabel = eraAuthenticIgName(event.igId, clock.year);
  const theme = pickEventTheme(event, clock.year);

  const folio = buildEventFolio(
    event,
    realmName,
    lawCat?.name,
    targetLaw?.name,
    igLabel,
    govLaw,
    clock.year,
    taxRate,
    {
      admin: prefs.adminScale,
      military: prefs.militaryScale,
      infra: prefs.infraScale,
    },
  );

  const firstChar = folio.prose.charAt(0);
  const restProse = folio.prose.slice(1);
  const isSingleChoice = folio.plaques.length === 1;
  const isFourChoice = folio.plaques.length === 4;

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const dateLabel = `${monthNames[Math.max(0, (clock.month - 1) % 12)]} ${clock.year}`;

  return (
    <div
      className="modal-backdrop event-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={folio.title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismissEventModal();
      }}
    >
      <div className="modal-card event-modal-card">
        {/* Ornate Illuminated Decree Header with Heraldic Wax Seal */}
        <header className="modal-header event-modal-header">
          <div className="event-header-lead">
            <span className="event-wax-medallion" aria-hidden="true">
              <UiIcon name={event.kind === 3 ? 'trade' : event.kind === 1 ? 'treasury' : 'cabinet'} size={22} />
            </span>
            <div className="u-min-w-0">
              <div className="event-header-kicker">
                {folio.kicker} · {dateLabel}
              </div>
              <h2 className="modal-title event-header-title">{folio.title}</h2>
            </div>
          </div>

          <button
            className="drawer-close u-shrink-0"
            type="button"
            onClick={dismissEventModal}
            title="Defer Decree"
            aria-label="Defer Decree"
          >
            <UiIcon name="close" size={16} />
          </button>
        </header>

        {/* Scrollable Illuminated Decree Body */}
        <div className="modal-body event-modal-body">
          {/* Panoramic Period Engraving Vignette */}
          <div className="event-vignette-frame">
            <PanoramicVignette theme={theme} />
          </div>

          {/* Illuminated Drop-Cap Narrative Parchment Box */}
          <div className="event-prose-box">
            <span className="event-dropcap">{firstChar}</span>
            {restProse}
            <div className="event-prose-clear" />
          </div>

          {/* Variable 1 to 4 Sculpted Antique Decision Plaques */}
          <div className={`event-plaques-grid ${isFourChoice ? 'is-four' : ''}`}>
            {folio.plaques.map((plaque) => (
              <NestedTooltip
                key={plaque.id}
                content={{
                  title: plaque.tooltipTitle,
                  category: event.kind === 0 ? 'law' : event.kind === 3 ? 'economy' : 'politics',
                  description: plaque.tooltipDescription,
                  effects: plaque.effects,
                }}
              >
                <button
                  type="button"
                  onClick={() =>
                    resolveEventChoice(event, plaque.wasmChoiceIndex, plaque.extraCommands)
                  }
                  className={`event-plaque-btn tone-${plaque.emblem} ${isSingleChoice ? 'is-sole' : ''}`}
                >
                  <span className="event-plaque-medallion" aria-hidden="true">
                    <UiIcon name={PLAQUE_ICON_MAP[plaque.emblem]} size={26} />
                  </span>
                  <div className="event-plaque-body">
                    <div className="event-plaque-title">{plaque.label}</div>
                    <div className="event-plaque-quote">{plaque.quote}</div>
                    <div className="event-effects-row">
                      {plaque.effects.map((ef, idx) => {
                        const tone = ef.tone ?? 'warn';
                        const chipIcon: UiIconName =
                          tone === 'pos' ? 'arrow-up' : tone === 'neg' ? 'arrow-down' : 'warn';
                        return (
                          <span key={idx} className={`event-effect-chip tone-${tone}`}>
                            <UiIcon name={chipIcon} size={16} />
                            <span>{ef.label}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </button>
              </NestedTooltip>
            ))}
          </div>
        </div>

        {/* Ornate Event Footer with Auto-Pause Toggle Chip */}
        <footer className="lobby-footer event-modal-footer">
          <button
            type="button"
            className={`icon-btn event-footer-btn ${autoPauseOnEvents ? 'is-active' : ''}`}
            onClick={toggleAutoPauseOnEvents}
            title="Automatically pause the simulation whenever an historical event opens"
          >
            <span className={`event-autopause-dot ${autoPauseOnEvents ? 'is-on' : ''}`} />
            <span>Auto-Pause on Events: {autoPauseOnEvents ? 'ON' : 'OFF'}</span>
          </button>

          <div className="u-row u-gap-3">
            <span className="num event-expires-label">Expires Wk {event.expiresWeek}</span>
            <button
              type="button"
              className="icon-btn event-footer-btn"
              onClick={dismissEventModal}
            >
              Defer
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
});
