import { memo } from 'react';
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
import { NestedTooltip, type TooltipEffectChip } from './NestedTooltip.tsx';

type EventTheme = 'court' | 'maritime' | 'foundry' | 'agrarian' | 'military' | 'observatory';
type PlaqueEmblem = 'seal' | 'coin' | 'scales' | 'sword' | 'anchor' | 'scroll' | 'wheat';

interface ResolvedPlaque {
  id: string;
  wasmChoiceIndex: number;
  label: string;
  quote: string;
  emblem: PlaqueEmblem;
  accent: string;
  effects: TooltipEffectChip[];
  tooltipTitle: string;
  tooltipDescription: string;
  extraCommands?: SimCommand[];
}

function prettifyTitle(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function pickEventTheme(event: EventData): EventTheme {
  const k = event.titleKey.toLowerCase();
  if (event.kind === 2 || /strike|labor|guild|factory/.test(k)) return 'foundry';
  if (event.kind === 1 || /tax|revolt|harvest|bread|agrarian/.test(k)) return 'agrarian';
  if (event.kind === 3 || /merchant|trade|port|charter|maritime/.test(k)) return 'maritime';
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
      style={{ display: 'block', width: '100%', height: 112 }}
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
          {/* Sun glow & billowing trade clouds */}
          <circle cx="388" cy="36" r="22" fill="rgba(255,238,192,0.34)" />
          <path d="M34 32 Q62 18 96 28 Q122 18 152 34 Z" fill="rgba(246,238,220,0.28)" />
          <path d="M250 26 Q284 12 318 24 Q346 14 374 28 Z" fill="rgba(246,238,220,0.22)" />
          {/* Sea horizon & rhythmic engraved waves */}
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
          {/* Harbor stone mole & lighthouse */}
          <path d="M0 84 L96 84 L106 72 L0 72 Z" fill="#4f4335" />
          <rect x="52" y="34" width="14" height="38" fill="#efe6d2" stroke="#2c2017" strokeWidth="1" />
          <rect x="52" y="45" width="14" height="7" fill="#b43e30" />
          <rect x="52" y="59" width="14" height="7" fill="#b43e30" />
          <polygon points="50,34 68,34 59,24" fill="#2c2017" />
          <circle cx="59" cy="30" r="3.4" fill="#ffe999" />
          {/* Grand merchant galleon */}
          <g transform="translate(268, 76)">
            <path d="M-54 0 L52 0 L38 14 L-40 14 Z" fill="#3a2417" stroke="#18100a" strokeWidth="1" />
            <line x1="-16" y1="0" x2="-16" y2="-48" stroke="#24170f" strokeWidth="2.2" />
            <line x1="14" y1="0" x2="14" y2="-56" stroke="#24170f" strokeWidth="2.4" />
            <path d="M-36 -8 Q-14 -24 -16 -42 L4 -36 Q-2 -20 4 -8 Z" fill="#f6ecda" stroke="#5d4b37" strokeWidth="0.9" />
            <path d="M-4 -6 Q20 -26 14 -50 L38 -42 Q30 -20 36 -6 Z" fill="#fbf3e2" stroke="#5d4b37" strokeWidth="0.9" />
            <polygon points="14,-56 32,-52 14,-48" fill="#b83428" />
          </g>
          {/* Distant brig */}
          <g transform="translate(428, 73) scale(0.55)">
            <path d="M-34 0 L34 0 L24 10 L-24 10 Z" fill="#2d1d14" />
            <path d="M-12 -3 L0 -42 L20 -4 Z" fill="#efe4cd" />
          </g>
        </>
      )}

      {theme === 'court' && (
        <>
          {/* Vaulted grand council hall arches */}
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
          {/* Hanging gilded chandelier */}
          <line x1="260" y1="0" x2="260" y2="26" stroke="#e4bc69" strokeWidth="2" />
          <path d="M224 28 Q260 40 296 28" fill="none" stroke="#e4bc69" strokeWidth="2.2" />
          {[226, 243, 260, 277, 294].map((x) => (
            <circle key={x} cx={x} cy="25" r="3" fill="#fff2b5" />
          ))}
          {/* Council table, charter scroll & brass scales */}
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

      {theme === 'foundry' && (
        <>
          {/* Rising steam plumes */}
          <circle cx="118" cy="24" r="14" fill="rgba(232,226,216,0.24)" />
          <circle cx="136" cy="18" r="18" fill="rgba(232,226,216,0.18)" />
          <circle cx="386" cy="22" r="15" fill="rgba(232,226,216,0.24)" />
          <circle cx="408" cy="14" r="20" fill="rgba(232,226,216,0.16)" />
          {/* Brick factory silhouettes & tall chimneys */}
          <rect x="108" y="28" width="12" height="58" fill="#3a2824" />
          <rect x="132" y="42" width="10" height="44" fill="#4b322b" />
          <rect x="378" y="26" width="14" height="60" fill="#3a2824" />
          <polygon points="48,88 48,54 96,42 144,54 144,88" fill="#5e362c" stroke="#231614" strokeWidth="1.1" />
          <polygon points="154,88 154,48 260,34 366,48 366,88" fill="#6b3d30" stroke="#231614" strokeWidth="1.2" />
          <rect x="372" y="54" width="96" height="34" fill="#4d2e26" stroke="#231614" strokeWidth="1" />
          {/* Glowing furnace arches & spoked iron flywheel */}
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
          {/* Rolling farmland hills & golden wheat */}
          <path d="M0 78 Q120 48 250 70 T520 64 L520 112 L0 112 Z" fill="#7c8f53" />
          <path d="M0 90 Q160 66 320 84 T520 76 L520 112 L0 112 Z" fill="#c8a454" />
          {/* Windmill on the crest */}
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
          {/* Stone granary & harvest sheaves */}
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
          {/* Fortress battlements & heraldic standards */}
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
          {/* Crossed ceremonial sabers & pennants */}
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
          {/* Celestial starfield & engraved armillary rings */}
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

      {/* Subtle crosshatch engraving glaze & double gilt frame */}
      <rect width="520" height="112" fill="url(#ev-etch)" />
      <rect x="3" y="3" width="514" height="106" fill="none" stroke="rgba(224,186,108,0.68)" strokeWidth="1.2" />
      <rect x="6" y="6" width="508" height="100" fill="none" stroke="rgba(224,186,108,0.28)" strokeWidth="0.7" />
    </svg>
  );
}

/** Small heraldic emblem icon for each sculpted decision plaque. */
function PlaqueIcon({ emblem, accent }: { emblem: PlaqueEmblem; accent: string }) {
  return (
    <span
      style={{
        width: 30,
        height: 30,
        borderRadius: '50%',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        background: `radial-gradient(circle at 35% 30%, ${accent}33, rgba(28, 20, 14, 0.85))`,
        border: `1.5px solid ${accent}`,
        boxShadow: 'inset 0 1px 2px rgba(255,244,214,0.22)',
      }}
    >
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
        {emblem === 'seal' && (
          <>
            <circle cx="10" cy="10" r="6.5" fill={accent} />
            <circle cx="10" cy="10" r="3.6" fill="none" stroke="#24150d" strokeWidth="1.2" />
          </>
        )}
        {emblem === 'coin' && (
          <>
            <ellipse cx="10" cy="7" rx="5.5" ry="2.4" fill={accent} />
            <path d="M4.5 7 v6 c0 1.4 2.5 2.4 5.5 2.4 s5.5-1 5.5-2.4 V7" fill="none" stroke={accent} strokeWidth="1.6" />
          </>
        )}
        {emblem === 'scales' && (
          <>
            <line x1="10" y1="3.5" x2="10" y2="16" stroke={accent} strokeWidth="1.7" />
            <line x1="4" y1="6.5" x2="16" y2="6.5" stroke={accent} strokeWidth="1.5" />
            <path d="M2.8 11.5 Q5 14 7.2 11.5 Z" fill={accent} />
            <path d="M12.8 11.5 Q15 14 17.2 11.5 Z" fill={accent} />
          </>
        )}
        {emblem === 'sword' && (
          <>
            <line x1="4.5" y1="15.5" x2="15.5" y2="4.5" stroke={accent} strokeWidth="2" strokeLinecap="round" />
            <line x1="6.5" y1="10.5" x2="10.5" y2="14.5" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
          </>
        )}
        {emblem === 'anchor' && (
          <>
            <circle cx="10" cy="5" r="2" fill="none" stroke={accent} strokeWidth="1.5" />
            <line x1="10" y1="7" x2="10" y2="16" stroke={accent} strokeWidth="1.6" />
            <path d="M5 12.5 Q10 17.5 15 12.5" fill="none" stroke={accent} strokeWidth="1.6" strokeLinecap="round" />
          </>
        )}
        {emblem === 'scroll' && (
          <>
            <rect x="5" y="4" width="10" height="12" rx="1.5" fill="none" stroke={accent} strokeWidth="1.5" />
            <line x1="7.5" y1="7.5" x2="12.5" y2="7.5" stroke={accent} strokeWidth="1.2" />
            <line x1="7.5" y1="10.5" x2="12.5" y2="10.5" stroke={accent} strokeWidth="1.2" />
          </>
        )}
        {emblem === 'wheat' && (
          <>
            <line x1="10" y1="4" x2="10" y2="16.5" stroke={accent} strokeWidth="1.5" />
            <path d="M10 7 L6.5 5.5 M10 7 L13.5 5.5 M10 10.5 L6.5 9 M10 10.5 L13.5 9" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}
      </svg>
    </span>
  );
}

/** Builds rich narrative copy & variable 1–4 meaningful choices backed by real WASM opcodes. */
function buildEventFolio(
  event: EventData,
  realmName: string,
  lawCatName: string | undefined,
  targetLawName: string | undefined,
  igName: string,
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

  // Kind 0: Law Debate (variable 1 ceremonial royal assent OR 3–4 heated chamber choices)
  if (event.kind === 0) {
    const billTitle = targetLawName
      ? `The ${targetLawName} Bill`
      : lawCatName
        ? `Deliberations on ${lawCatName}`
        : prettifyTitle(event.titleKey);

    if (event.eventId % 5 === 0) {
      return {
        kicker: 'Solemn Chamber Proclamation',
        title: `${billTitle} — Royal Reading`,
        prose: `Envoys and jurists across ${realmName} have assembled beneath the vaulted gallery as ${igName} registers its formal remonstrance on ${billTitle}. The Chancellor awaits your seal to enter the reading into the realm's statutes.`,
        plaques: [
          {
            id: 'proclaim-sole',
            wasmChoiceIndex: 0,
            label: 'So Be It — Press the Reading Forward',
            quote: '“Let the clerks record our will upon the parchment of state.”',
            emblem: 'seal',
            accent: '#d8aa52',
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
        label: c0?.label || 'Force the Measure Through Chamber',
        quote: '“Authority hesitates only when it doubts its own mandate.”',
        emblem: 'seal',
        accent: '#d4a348',
        effects: [
          { label: '+30% Progress', tone: 'pos' },
          { label: '+12% Pass Odds', tone: 'pos' },
          { label: `${igName} -18%`, tone: 'neg' },
        ],
        tooltipTitle: 'Executive Cloture',
        tooltipDescription:
          'Pushes the active law enactment directly toward completion at the cost of estranging the petitioning interest group.',
      },
      {
        id: 'law-1',
        wasmChoiceIndex: 1,
        label: c1?.label || 'Grant Patronage Concessions',
        quote: '“A purse well placed quiets louder voices than any decree.”',
        emblem: 'coin',
        accent: '#59a67a',
        effects: [
          { label: '-£150 Treasury', tone: 'warn' },
          { label: '+15% Progress', tone: 'pos' },
          { label: `${igName} +14%`, tone: 'pos' },
        ],
        tooltipTitle: 'Treasury Brokerage',
        tooltipDescription:
          'Disburses £150 from the state treasury to secure committee votes, advancing the law while warming relations with the faction.',
      },
      {
        id: 'law-2',
        wasmChoiceIndex: 2,
        label: c2?.label || 'Amend Clauses to Appease Faction',
        quote: '“Patience preserves the coalition when haste would fracture it.”',
        emblem: 'scales',
        accent: '#6395c4',
        effects: [
          { label: `${igName} +25%`, tone: 'pos' },
          { label: '-12% Progress', tone: 'neg' },
        ],
        tooltipTitle: 'Conciliatory Amendment',
        tooltipDescription:
          'Delays enactment progress slightly in exchange for a strong surge in interest-group approval.',
      },
    ];

    if (event.eventId % 2 === 1) {
      plaques.push({
        id: 'law-3-withdraw',
        wasmChoiceIndex: 2,
        label: 'Withdraw the Bill for Domestic Harmony',
        quote: '“Better to shelve a contentious charter than divide the realm.”',
        emblem: 'scroll',
        accent: '#b68952',
        effects: [
          { label: 'Cancels Active Bill', tone: 'warn' },
          { label: `${igName} +25%`, tone: 'pos' },
        ],
        tooltipTitle: 'Formal Withdrawal',
        tooltipDescription:
          'Cancels the active law enactment cleanly and restores goodwill across the objecting estate.',
        extraCommands: [{ op: CommandOpcode.CancelLawEnactment, countryId: cid }],
      });
    }

    return {
      kicker: 'Parliamentary Debate',
      title: billTitle,
      prose: `Spokesmen for ${igName} have risen in the estates of ${realmName} to contest ${billTitle}. Pamphleteers crowd the porticoes outside while ministers urge a decisive ruling before the session stalls.`,
      plaques,
    };
  }

  // Kind 1: Tax Revolt (4 distinct fiscal/statecraft choices!)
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
          accent: '#59a67a',
          effects: [
            { label: '-£220 Treasury', tone: 'warn' },
            { label: '-8% Provincial Unrest', tone: 'pos' },
            { label: `${igName} +24%`, tone: 'pos' },
          ],
          tooltipTitle: 'Treasury Remission',
          tooltipDescription:
            'Pays £220 in direct tax rebates to cool provincial unrest across all owned states and restore faction loyalty.',
        },
        {
          id: 'tax-1',
          wasmChoiceIndex: 1,
          label: c1?.label || 'Enforce Collection by Bailiff & Writ',
          quote: '“The treasury cannot bend to every provincial murmur.”',
          emblem: 'sword',
          accent: '#c44b42',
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
          accent: '#d6a950',
          effects: [
            { label: `Tax Rate → ${Math.round(loweredTax * 100)}%`, tone: 'pos' },
            { label: '-£220 Rebate', tone: 'warn' },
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
          accent: '#8d65a8',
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

  // Kind 2: Labor Strike (3 choices)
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
          accent: '#59a67a',
          effects: [
            { label: '-£220 Treasury', tone: 'warn' },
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
          accent: '#c44b42',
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
          accent: '#d6a950',
          effects: [
            { label: 'Grain Tariff → Free (0%)', tone: 'pos' },
            { label: '-£220 Relief', tone: 'warn' },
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

  // Kind 3+: Merchant Petition (varies organically between 1-choice Royal Charter, 3-choice Trade Council, and 4-choice Grand Customs Debate!)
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
          accent: '#d8aa52',
          effects: [
            { label: '+£180 Investment Pool', tone: 'pos' },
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
      accent: '#59a67a',
      effects: [
        { label: '+£180 Investment Pool', tone: 'pos' },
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
      accent: '#d4a348',
      effects: [
        { label: '+£160 State Treasury', tone: 'pos' },
        { label: `${igName} -8%`, tone: 'neg' },
      ],
      tooltipTitle: 'Direct Customs Windfall',
      tooltipDescription:
        'Collects £160 directly into the national treasury at a modest cost to merchant approval.',
    },
    {
      id: 'merch-2-free',
      wasmChoiceIndex: 0,
      label: 'Open Duty-Free Timber & Textile Quays',
      quote: '“Free wharves draw every cargo ship from Lisbon to Danzig.”',
      emblem: 'scroll',
      accent: '#5c9bc4',
      effects: [
        { label: 'Timber Tariff → Free (0%)', tone: 'pos' },
        { label: '+£180 Investment Pool', tone: 'pos' },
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
      accent: '#b6694a',
      effects: [
        { label: 'Clothes Tariff → Protect (25%)', tone: 'warn' },
        { label: '+£160 Treasury', tone: 'pos' },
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
  const prefs = useStoreSlice((s) => s.prefs);

  if (!event) return null;

  const countries = getBookmarkCountries(bookmark);
  const realmName = countries[playerCountryId]?.name ?? 'the Realm';
  const lawCat = LAW_CATEGORIES[event.lawCategory];
  const targetLaw = lawCat?.options[event.targetLaw];
  const ig = INTEREST_GROUPS[event.igId];
  const theme = pickEventTheme(event);

  const folio = buildEventFolio(
    event,
    realmName,
    lawCat?.name,
    targetLaw?.name,
    ig?.name ?? 'the Estates',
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
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={folio.title}
      style={{ padding: 20 }}
    >
      <div
        className="modal-card"
        style={{
          width: 'min(610px, calc(100vw - 36px))',
          maxWidth: 'none',
          maxHeight: 'calc(100vh - 40px)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 26px 64px rgba(8, 5, 3, 0.78), inset 0 0 0 1px rgba(255, 244, 210, 0.45)',
        }}
      >
        {/* Ornate Illuminated Decree Header with Embossed Wax Seal */}
        <header
          className="modal-header"
          style={{
            padding: '14px 20px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            {/* Embossed Scarlet Wax Seal Medallion */}
            <svg viewBox="0 0 40 40" width="38" height="38" style={{ flexShrink: 0 }} aria-hidden="true">
              <circle cx="20" cy="20" r="18" fill="#8d221c" stroke="#d8ab53" strokeWidth="1.6" />
              <circle cx="20" cy="20" r="13.5" fill="none" stroke="rgba(255,224,158,0.62)" strokeWidth="1" strokeDasharray="2.5 1.8" />
              <polygon
                points="20,9 22.8,16 30,16 24.2,20.4 26.4,27.5 20,23.2 13.6,27.5 15.8,20.4 10,16 17.2,16"
                fill="#f2d282"
              />
            </svg>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 10.5,
                  textTransform: 'uppercase',
                  letterSpacing: '0.11em',
                  color: 'var(--brass-highlight)',
                  lineHeight: 1.15,
                }}
              >
                {folio.kicker} · {dateLabel}
              </div>
              <h2
                className="modal-title"
                style={{
                  margin: '2px 0 0',
                  fontSize: 19,
                  lineHeight: 1.18,
                  color: 'var(--cream)',
                }}
              >
                {folio.title}
              </h2>
            </div>
          </div>

          <button
            className="drawer-close"
            type="button"
            onClick={dismissEventModal}
            title="Defer Decree"
            aria-label="Defer Decree"
            style={{ flexShrink: 0 }}
          >
            ✕
          </button>
        </header>

        {/* Scrollable Illuminated Decree Body */}
        <div
          className="modal-body"
          style={{
            padding: '14px 20px 16px',
            gap: 12,
            overflowY: 'auto',
          }}
        >
          {/* Panoramic Period Engraving Vignette */}
          <div
            style={{
              borderRadius: 'var(--radius-sm)',
              overflow: 'hidden',
              border: '1.5px solid var(--brass-dark)',
              boxShadow: 'inset 0 0 12px rgba(20, 12, 6, 0.35), 0 3px 10px rgba(20, 12, 6, 0.22)',
              flexShrink: 0,
            }}
          >
            <PanoramicVignette theme={theme} />
          </div>

          {/* Illuminated Drop-Cap Narrative Parchment Box */}
          <div
            style={{
              position: 'relative',
              padding: '12px 14px',
              borderRadius: 'var(--radius-sm)',
              background: 'rgba(255, 250, 238, 0.62)',
              border: '1px solid var(--parchment-line)',
              boxShadow: 'inset 0 1px 0 rgba(255, 252, 242, 0.85)',
              fontFamily: '"Crimson Pro", Georgia, serif',
              fontSize: 14.5,
              lineHeight: 1.48,
              color: 'var(--ink)',
            }}
          >
            <span
              style={{
                float: 'left',
                fontFamily: 'var(--font-display)',
                fontSize: 34,
                lineHeight: 0.86,
                fontWeight: 700,
                color: '#7c1f19',
                padding: '4px 9px 4px 7px',
                marginRight: 9,
                marginTop: 2,
                border: '1.5px solid var(--brass)',
                borderRadius: 3,
                background: 'linear-gradient(180deg, rgba(235, 214, 165, 0.6), rgba(204, 173, 108, 0.45))',
                boxShadow: 'inset 0 1px 0 rgba(255, 248, 224, 0.75)',
              }}
            >
              {firstChar}
            </span>
            {restProse}
            <div style={{ clear: 'both' }} />
          </div>

          {/* Variable 1 to 4 Sculpted Antique Decision Plaques */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isFourChoice ? 'repeat(2, minmax(0, 1fr))' : '1fr',
              gap: 9,
            }}
          >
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
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: isSingleChoice ? 'center' : 'flex-start',
                    justifyContent: isSingleChoice ? 'center' : 'flex-start',
                    gap: 11,
                    padding: isSingleChoice ? '12px 18px' : '10px 12px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    borderRadius: 'var(--radius-sm)',
                    border: isSingleChoice
                      ? '1.5px solid var(--brass)'
                      : '1px solid var(--parchment-line)',
                    borderLeft: `4px solid ${plaque.accent}`,
                    background: isSingleChoice
                      ? 'linear-gradient(180deg, rgba(235, 214, 164, 0.48), rgba(208, 182, 126, 0.34))'
                      : 'linear-gradient(180deg, rgba(255, 251, 242, 0.88), rgba(236, 225, 200, 0.78))',
                    boxShadow: '0 2px 6px rgba(32, 22, 12, 0.14), inset 0 1px 0 rgba(255, 252, 244, 0.8)',
                    transition: 'transform 110ms ease, border-color 110ms ease, filter 110ms ease',
                  }}
                >
                  <PlaqueIcon emblem={plaque.emblem} accent={plaque.accent} />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: isSingleChoice ? 14 : 13,
                        fontWeight: 700,
                        color: 'var(--ink)',
                        lineHeight: 1.2,
                      }}
                    >
                      {plaque.label}
                    </div>
                    <div
                      style={{
                        fontFamily: '"Crimson Pro", Georgia, serif',
                        fontStyle: 'italic',
                        fontSize: 12,
                        color: 'var(--ink-muted)',
                        lineHeight: 1.25,
                      }}
                    >
                      {plaque.quote}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 2 }}>
                      {plaque.effects.map((ef, idx) => {
                        const toneStyle =
                          ef.tone === 'pos'
                            ? {
                                background: 'rgba(54, 122, 76, 0.15)',
                                borderColor: 'rgba(54, 122, 76, 0.42)',
                                color: '#215935',
                              }
                            : ef.tone === 'neg'
                              ? {
                                  background: 'rgba(158, 42, 36, 0.14)',
                                  borderColor: 'rgba(158, 42, 36, 0.42)',
                                  color: '#86201a',
                                }
                              : {
                                  background: 'rgba(168, 122, 38, 0.16)',
                                  borderColor: 'rgba(168, 122, 38, 0.44)',
                                  color: '#734f12',
                                };
                        return (
                          <span
                            key={idx}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 10.5,
                              fontWeight: 600,
                              lineHeight: 1,
                              padding: '3px 7px',
                              borderRadius: 3,
                              border: `1px solid ${toneStyle.borderColor}`,
                              background: toneStyle.background,
                              color: toneStyle.color,
                            }}
                          >
                            {ef.label}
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
        <footer
          className="lobby-footer"
          style={{
            padding: '10px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            className="icon-btn"
            onClick={toggleAutoPauseOnEvents}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              height: 28,
              padding: '0 11px',
              lineHeight: 1,
              fontSize: 11,
              borderColor: autoPauseOnEvents ? 'var(--brass-highlight)' : undefined,
            }}
            title="Automatically pause the simulation whenever an historical event opens"
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: autoPauseOnEvents ? '#66c989' : '#8b7d6b',
                display: 'inline-block',
              }}
            />
            Auto-Pause on Events: {autoPauseOnEvents ? 'ON' : 'OFF'}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              className="num"
              style={{ fontSize: 11, color: 'var(--cream-muted)', letterSpacing: '0.02em' }}
            >
              Expires Wk {event.expiresWeek}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={dismissEventModal}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                height: 28,
                padding: '0 11px',
                lineHeight: 1,
                fontSize: 11,
              }}
            >
              Defer
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
});
