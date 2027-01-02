import { memo, useEffect } from 'react';
import { EVENT_KIND_ART } from '../data/eventArt.ts';
import { INTEREST_GROUPS, LAW_CATEGORIES } from '../data/politics.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import {
  dismissEventModal,
  resolveEventChoice,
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

function formatEffectLabel(raw: string): string {
  return raw.replace(/£(\d{4,})\b/g, (_m, digits: string) =>
    `£${Number(digits).toLocaleString('en-US')}`,
  );
}

function chipIconForEffect(label: string, tone: TooltipEffectChip['tone']): UiIconName {
  if (/(?:^|\s)-\s*£?\d/.test(label)) return 'arrow-down';
  if (/(?:^|\s)\+\s*£?\d/.test(label)) return 'arrow-up';
  if (label.includes('→')) return 'check';
  if (tone === 'pos') return 'arrow-up';
  if (tone === 'neg') return 'arrow-down';
  return 'warn';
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
  if (
    event.theme === 'court' ||
    event.theme === 'maritime' ||
    event.theme === 'guildhall' ||
    event.theme === 'foundry' ||
    event.theme === 'agrarian' ||
    event.theme === 'military' ||
    event.theme === 'observatory'
  ) {
    return event.theme;
  }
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

const EVENT_BANNER_PATHS: Readonly<Record<EventTheme, string>> = {
  court: 'assets/ui/events/evt_royal_court.webp',
  maritime: 'assets/ui/events/evt_maritime_trade.webp',
  guildhall: 'assets/ui/events/evt_popular_unrest.webp',
  foundry: 'assets/ui/events/evt_industrial_boom.webp',
  agrarian: 'assets/ui/provinces/prov_farmland_plains.webp',
  military: 'assets/ui/events/evt_war_campaign.webp',
  observatory: 'assets/ui/events/evt_academy_science.webp',
};

interface CategoryMeta {
  color: string;
  icon: UiIconName;
}

const EVENT_CATEGORY_META: Readonly<Record<string, CategoryMeta>> = {
  'Press & Media': { color: '#7d346b', icon: 'decree' },
  'Labor & Society': { color: '#9c4324', icon: 'radicals' },
  'Maritime & Trade': { color: '#1f5f7a', icon: 'trade' },
  'Finance & Scandal': { color: '#8a6918', icon: 'treasury' },
  'Military & Defense': { color: '#8c2622', icon: 'war' },
  'Agrarian & Land': { color: '#3b6d34', icon: 'supply' },
  'Industry & Works': { color: '#45546b', icon: 'construction' },
  'Science & Press': { color: '#2b5d82', icon: 'literacy' },
  'Culture & Arts': { color: '#6b3e7c', icon: 'prestige' },
  'Law & Reform': { color: '#2d5c4e', icon: 'legitimacy' },
  Diplomacy: { color: '#2f4d78', icon: 'envoys' },
  'Crown & Court': { color: '#7a2c2f', icon: 'star' },
};

function eraLabelForYear(year: number): string {
  if (year < 1789) return 'Baroque Era';
  if (year < 1850) return 'Steam & Reform';
  if (year < 1895) return 'Rail & Steel';
  return 'Electric Age';
}

function fallbackCategoryForTheme(theme: EventTheme): string {
  switch (theme) {
    case 'maritime': return 'Maritime & Trade';
    case 'guildhall': return 'Labor & Society';
    case 'foundry': return 'Industry & Works';
    case 'agrarian': return 'Agrarian & Land';
    case 'military': return 'Military & Defense';
    case 'observatory': return 'Science & Press';
    default: return 'Crown & Court';
  }
}

/** Style-locked bespoke museum oil-painting banner with distinct per-event framing & category badge. */
function PanoramicVignette({
  eventKind,
  theme,
  variant,
  category,
  serial,
  serialLabel,
  year,
}: {
  eventKind: number;
  theme: EventTheme;
  variant: number;
  category: string;
  serial: number;
  serialLabel: string;
  year: number;
}) {
  const meta = EVENT_CATEGORY_META[category] ?? EVENT_CATEGORY_META['Crown & Court'];
  const varIdx = Math.abs(Math.floor(variant)) % 8;
  const imgPath = EVENT_KIND_ART[eventKind] ?? EVENT_BANNER_PATHS[theme];
  return (
    <>
      <div className="event-banner-stripe" style={{ background: meta.color }} aria-hidden="true" />
      <img
        src={`${import.meta.env.BASE_URL}${imgPath}`}
        alt=""
        aria-hidden="true"
        className={`event-vignette-img var-${varIdx}`}
        decoding="async"
        draggable={false}
      />
      <div className="event-banner-overlay" aria-hidden="true">
        <span className="event-banner-cat-pill" style={{ background: meta.color }}>
          <UiIcon name={meta.icon} size={13} />
          <span>{category}</span>
        </span>
        <span className="event-banner-serial num">
          {serialLabel} № {String(serial).padStart(3, '0')} · {eraLabelForYear(year)}
        </span>
      </div>
    </>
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

  // Era-aware 100-event Rust catalog (kind >= 10): renders real prose, quote & exact effect chips directly from WASM.
  if (event.kind >= 10 && event.prose && event.choices.length > 0) {
    const emblems: PlaqueEmblem[] = ['seal', 'coin', 'scales'];
    return {
      kicker: event.kicker ?? 'Affairs of State',
      title: event.titleKey,
      prose: event.prose,
      plaques: event.choices.map((ch, idx) => {
        const structuredEffects: TooltipEffectChip[] =
          ch.effects && ch.effects.length > 0
            ? ch.effects.map((ef) => ({ label: formatEffectLabel(ef.label), tone: ef.tone }))
            : ch.effectHint
                .split(',')
                .map((part) => part.trim())
                .filter(Boolean)
                .map((lbl) => ({
                  label: formatEffectLabel(lbl),
                  tone: lbl.startsWith('-') ? ('neg' as const) : lbl.startsWith('+') ? ('pos' as const) : ('warn' as const),
                }));
        return {
          id: `cat-${event.eventId}-${idx}`,
          wasmChoiceIndex: ch.choiceIndex,
          label: ch.label,
          quote: ch.quote ?? '“History remembers how a council chooses under pressure.”',
          emblem: emblems[idx % emblems.length],
          effects: structuredEffects,
          tooltipTitle: ch.label,
          tooltipDescription: structuredEffects.map((e) => e.label).join(' · '),
        };
      }),
    };
  }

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
              { label: 'Law Enactment +30%', tone: 'pos' },
              { label: 'Law Pass Chance +12%', tone: 'pos' },
              { label: `${igName} Approval -18`, tone: 'neg' },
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
          { label: 'Law Enactment +30%', tone: 'pos' },
          { label: 'Law Pass Chance +12%', tone: 'pos' },
          { label: `${igName} Approval -18`, tone: 'neg' },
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
          { label: 'Treasury −£3,000', tone: 'warn' },
          { label: 'Law Enactment +15%', tone: 'pos' },
          { label: `${igName} Approval +14`, tone: 'pos' },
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
          { label: `${igName} Approval +25`, tone: 'pos' },
          { label: 'Law Enactment -12%', tone: 'neg' },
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
          { label: `${igName} Approval +25`, tone: 'pos' },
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
            { label: 'Treasury −£4,400', tone: 'warn' },
            { label: 'Provincial Unrest -8%', tone: 'pos' },
            { label: `${igName} Approval +24`, tone: 'pos' },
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
            { label: `${igName} Approval -20`, tone: 'neg' },
            { label: 'Provincial Unrest +5%', tone: 'neg' },
            { label: 'Gov. Legitimacy -5%', tone: 'neg' },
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
            { label: 'Treasury −£4,400', tone: 'warn' },
            { label: 'Provincial Unrest -8%', tone: 'pos' },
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
            { label: 'Military Funding +10%', tone: 'warn' },
            { label: 'Provincial Unrest +5%', tone: 'neg' },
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
            { label: 'Treasury −£4,400', tone: 'warn' },
            { label: 'Provincial Unrest -8%', tone: 'pos' },
            { label: `${igName} Approval +24`, tone: 'pos' },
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
            { label: `${igName} Approval -20`, tone: 'neg' },
            { label: 'Provincial Unrest +5%', tone: 'neg' },
            { label: 'Gov. Legitimacy -5%', tone: 'neg' },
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
            { label: 'Grain Import Tariff → 0%', tone: 'pos' },
            { label: 'Treasury −£4,400', tone: 'warn' },
            { label: 'Provincial Unrest -8%', tone: 'pos' },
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
            { label: 'Investment Pool +£3,600', tone: 'pos' },
            { label: `${igName} Approval +15`, tone: 'pos' },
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
        { label: 'Investment Pool +£3,600', tone: 'pos' },
        { label: `${igName} Approval +15`, tone: 'pos' },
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
        { label: 'Treasury +£3,200', tone: 'pos' },
        { label: `${igName} Approval -8`, tone: 'neg' },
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
        { label: 'Timber Import Tariff → 0%', tone: 'pos' },
        { label: 'Investment Pool +£3,600', tone: 'pos' },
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
        { label: 'Clothes Import Tariff → 25%', tone: 'warn' },
        { label: 'Treasury +£3,200', tone: 'pos' },
        { label: `${igName} Approval -8`, tone: 'neg' },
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
  const categoryLabel = event.category ?? fallbackCategoryForTheme(theme);
  const bannerVariant = event.bannerVariant ?? ((event.kind * 5 + event.eventId) % 8);
  const chronicleSerial =
    event.kind >= 140
      ? event.kind - 139
      : event.kind >= 120
        ? event.kind - 119
        : event.kind >= 10
          ? event.kind - 9
          : (event.kind % 4) + 1;
  const serialPrefix =
    event.kind >= 140
      ? 'Chain III · Climax'
      : event.kind >= 120
        ? 'Chain II'
        : event.kind >= 10
          ? 'Chronicle'
          : 'Decree';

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
              <img
                src={`${import.meta.env.BASE_URL}assets/ui/wax-seal-meridian.webp`}
                alt=""
                className="event-wax-seal-img"
                decoding="async"
                draggable={false}
              />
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
            title="Close — moves event to top alert flags"
            aria-label="Close event and keep in top alert flags"
          >
            <UiIcon name="close" size={16} />
          </button>
        </header>

        {/* Scrollable Illuminated Decree Body */}
        <div className="modal-body event-modal-body">
          {/* Panoramic Period Engraving Vignette with distinct category badge & framing */}
          <div className="event-vignette-frame">
            <PanoramicVignette
              eventKind={event.kind}
              theme={theme}
              variant={bannerVariant}
              category={categoryLabel}
              serial={chronicleSerial}
              serialLabel={serialPrefix}
              year={clock.year}
            />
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
                        const chipIcon = chipIconForEffect(ef.label, tone);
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

        {/* Clean Event Footer — closing via Defer / × / Esc saves the event in the top alert flags */}
        <footer className="lobby-footer event-modal-footer">
          <button
            type="button"
            className="btn btn-xs"
            onClick={dismissEventModal}
            title="Defer this event and keep it in the top alert flags"
          >
            Defer (Esc)
          </button>
          <span className="num event-expires-label">Expires Week {event.expiresWeek}</span>
        </footer>
      </div>
    </div>
  );
});
