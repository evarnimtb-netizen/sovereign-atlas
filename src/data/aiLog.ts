import { BUILDINGS } from './buildings.ts';
import { GOODS } from './goods.ts';
import { LAW_CATEGORIES } from './politics.ts';
import { TECH_TREE } from './techTree.ts';
import type { AiLogEntryView } from '../types/simV9.ts';

export const AI_DOCTRINE_LABELS: readonly string[] = [
  'Maritime',
  'Industrial',
  'Agrarian',
  'Financial',
  'Militarist',
  'Reformist',
  'Colonial',
  'Crisis',
];

const AI_DOMAIN_LABELS: readonly string[] = [
  'Economy & Construction',
  'Trade & Tariffs',
  'Taxes & Budget',
  'Military',
  'Diplomacy',
  'Research',
  'Politics & Laws',
];

const INST_LABELS: readonly string[] = [
  'Education',
  'Healthcare',
  'Policing & State Guard',
  'Social Welfare',
  'Colonial Admin',
];

const IG_LABELS: readonly string[] = [
  'Landowners',
  'Industrialists',
  'Trade Unions',
  'Intelligentsia',
  'Petite Bourgeoisie',
  'Peasants',
  'Armed Forces',
  'Clergy',
];

const NEG_LABELS: readonly string[] = ['Subsidy', 'Patronage', 'Rally Pressure'];
const POSTURE_LABELS: readonly string[] = ['Hold', 'Advance', 'Raid & Blockade'];
const DIPLO_LABELS: readonly string[] = [
  'Improved Relations',
  'Harmed Relations',
  'Declared Rival',
  'Ended Rivalry',
  'Signed Alliance',
  'Signed Defensive Pact',
  'Guaranteed Independence',
];
const GOAL_LABELS: readonly string[] = [
  'Concession',
  'State Cession',
  'Reparations',
  'Open Market',
  'Customs Union',
];
const ROLE_LABELS: readonly string[] = ['Ruler', 'Chancellor', 'Treasurer', 'Marshal', 'Admiral'];

export function formatAiDomainLabel(domain: number): string {
  return AI_DOMAIN_LABELS[domain] ?? 'Cabinet';
}

export function formatAiLogSummary(
  entry: AiLogEntryView,
  opts?: {
    stateName?: (id: number) => string;
    countryName?: (id: number) => string;
    techName?: (id: number) => string;
  },
): string {
  const sName = (id: number) => opts?.stateName?.(id) ?? `Province #${id}`;
  const cName = (id: number) => opts?.countryName?.(id) ?? `Nation #${id}`;
  const gName = (id: number) => GOODS[id]?.name ?? `Good #${id}`;
  const bName = (id: number) => BUILDINGS[id]?.name ?? `Building #${id}`;
  const tName = (id: number) => opts?.techName?.(id) ?? TECH_TREE[id]?.name ?? `Tech #${id}`;

  switch (entry.code) {
    case 1:
      return `Queued ${bName(entry.argB)} in ${sName(entry.argA)}`;
    case 2:
      return `Upgraded ${bName(entry.argB)} production method in ${sName(entry.argA)}`;
    case 3:
      return `${entry.argB === 1 ? 'Raised' : 'Lowered'} income tax to ${entry.argA}%`;
    case 4:
      return `Opened ${gName(entry.argB)} import route from ${cName(entry.argA)}`;
    case 5: {
      const cat = LAW_CATEGORIES[entry.argA];
      const opt = cat?.options?.[entry.argB]?.name ?? `Option #${entry.argB}`;
      return `Proposed ${cat?.name ?? `Law #${entry.argA}`}: ${opt}`;
    }
    case 6:
      return entry.argB === 1
        ? `Enforced peace terms (War #${entry.argA})`
        : `Accepted white peace (War #${entry.argA})`;
    case 7:
      return `Stepped down ${bName(entry.argB)} PM in ${sName(entry.argA)} (input shortage relief)`;
    case 8:
      return `Closed unprofitable/embargoed ${gName(entry.argB)} route from ${cName(entry.argA)}`;
    case 9:
      return entry.argB < 0
        ? `Subsidized ${gName(entry.argA)} imports (${entry.argB}%)`
        : `Adjusted ${gName(entry.argA)} tariff to ${entry.argB}%`;
    case 10:
      return `Adjusted ${INST_LABELS[entry.argA] ?? `Institution #${entry.argA}`} to Tier ${entry.argB}`;
    case 11:
      return entry.argA === 1 ? 'Mobilized armed forces for war' : 'Demobilized forces for peacetime savings';
    case 12:
      return `Switched Theater #${entry.argA} posture → ${POSTURE_LABELS[entry.argB] ?? 'Hold'}`;
    case 13:
      return `Selected research: ${tName(entry.argA)}`;
    case 14:
      return `Negotiated with ${IG_LABELS[entry.argA] ?? `IG #${entry.argA}`} via ${NEG_LABELS[entry.argB] ?? 'Concession'}`;
    case 15:
      return `Resolved ${entry.argA === 2 ? 'Referendum' : 'Parliamentary Veto'} (option ${entry.argB + 1})`;
    case 16:
      if (entry.argB === 99) return `Backed down from Diplomatic Play #${entry.argA}`;
      return `${DIPLO_LABELS[entry.argB] ?? 'Diplomatic action'} with ${cName(entry.argA)}`;
    case 17:
      return `Launched Diplomatic Play on ${cName(entry.argA)} (${GOAL_LABELS[entry.argB] ?? 'Demand'})`;
    case 18:
      return `Appointed new ${ROLE_LABELS[entry.argA] ?? 'Minister'} (Leader #${entry.argB})`;
    case 19: {
      const act =
        entry.argB === 0
          ? 'Chartered expedition in'
          : entry.argB === 1
            ? 'Funded expansion in'
            : entry.argB === 2
              ? 'Pacified unrest in'
              : 'Switched policy to Protectorate in';
      return `${act} Overseas Frontier #${entry.argA + 1}`;
    }
    default:
      return `Executed cabinet action #${entry.code}`;
  }
}
