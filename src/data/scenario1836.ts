import { BuildingId } from './buildings.ts';
import { IgId, IdeologyId } from './politics.ts';
import {
  COUNTRIES_1667,
  STATE_ENDOWMENTS_1667,
  type CountrySeed,
  type StateEndowmentSeed,
} from './scenario1667.ts';
import type { BookmarkId } from '../types/sim.ts';

export interface BookmarkMeta {
  readonly id: BookmarkId;
  readonly year: number;
  readonly title: string;
  readonly subtitle: string;
  readonly description: string;
}

export const BOOKMARKS: readonly BookmarkMeta[] = [
  {
    id: '1667',
    year: 1667,
    title: '1667 — Mercantile Dawn',
    subtitle: 'Chartered Republics & Baroque Crowns',
    description:
      'Venice, Genoa, Holland, and the Hanseatic free cities thrive on maritime credit while great territorial monarchies consolidate fiscal bureaucracies.',
  },
  {
    id: '1836',
    year: 1836,
    title: '1836 — Age of Steam',
    subtitle: 'Coal, Trunk Railways & Constitutional Reform',
    description:
      'Industrial workshops, deep coal shafts, joint-stock banks, and early trunk railways transform Western Europe while empires grapple with mass politics.',
  },
] as const;

// Helper bitmask for starting unlocked techs in 1836
function techMask(ids: readonly number[]): number {
  let m = 0;
  for (const id of ids) m |= 1 << id;
  return m >>> 0;
}

const ERA0_MASK = techMask([0, 1, 10, 11, 20, 21]);
const ERA1_MASK = techMask([0, 1, 2, 10, 11, 12, 13, 20, 21, 22]);
const ERA2_INDUSTRIAL_MASK = techMask([0, 1, 2, 3, 4, 10, 11, 12, 13, 14, 20, 21, 22, 23]);
const ERA2_LEADING_MASK = techMask([0, 1, 2, 3, 4, 5, 10, 11, 12, 13, 14, 15, 20, 21, 22, 23, 24]);

export interface CountrySeed1836 extends CountrySeed {
  readonly startingTechMask: number;
}

/**
 * 1836 — Age of Steam Bookmark (reuses exact 28 polity IDs 0..27).
 * ZERO hardcoded country modifiers: Britain, Holland, Prussia, France, Lombardy/Piedmont,
 * and free cities lead strictly via physical 1836 buildings, literacy, laws, techs, & leaders.
 */
export const COUNTRIES_1836: readonly CountrySeed1836[] = COUNTRIES_1667.map((base) => {
  switch (base.key) {
    case 'england':
      return {
        ...base,
        name: 'United Kingdom',
        shortName: 'Britain',
        treasury: 6400,
        techLevel: 3,
        baseLiteracy: 0.64,
        popScale: 1.55,
        laws: [2, 2, 3, 3, 3, 3, 2],
        taxRate: 0.22,
        tariffLevel: 0.06,
        startingTechMask: ERA2_LEADING_MASK,
        cabinet: [
          { name: 'William IV', role: 'ruler', igId: IgId.Landowners, ideologyId: IdeologyId.Liberal, age: 70, admin: 6, econ: 6, diplo: 7, military: 6 },
          { name: 'Lord Palmerston', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Liberal, age: 51, admin: 8, econ: 7, diplo: 10, military: 6 },
          { name: 'Sir Robert Peel', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Industrialist, age: 48, admin: 9, econ: 10, diplo: 7, military: 4 },
          { name: 'Duke of Wellington', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Aristocratic, age: 66, admin: 7, econ: 5, diplo: 7, military: 10 },
          { name: 'Sir Edward Codrington', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Liberal, age: 65, admin: 6, econ: 5, diplo: 6, military: 8 },
        ],
      };
    case 'france':
      return {
        ...base,
        name: 'Kingdom of France',
        shortName: 'France',
        treasury: 5200,
        techLevel: 2,
        baseLiteracy: 0.54,
        popScale: 1.48,
        laws: [2, 2, 2, 2, 3, 3, 2],
        taxRate: 0.24,
        tariffLevel: 0.14,
        startingTechMask: ERA2_INDUSTRIAL_MASK,
        cabinet: [
          { name: 'Louis-Philippe I', role: 'ruler', igId: IgId.Industrialists, ideologyId: IdeologyId.Liberal, age: 62, admin: 7, econ: 8, diplo: 8, military: 5 },
          { name: 'Francois Guizot', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Liberal, age: 48, admin: 9, econ: 8, diplo: 8, military: 4 },
          { name: 'Adolphe Thiers', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 38, admin: 8, econ: 9, diplo: 8, military: 5 },
          { name: 'Nicolas Jean-de-Dieu Soult', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Statist, age: 66, admin: 7, econ: 5, diplo: 6, military: 9 },
          { name: 'Guy-Victor Duperre', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 60, admin: 6, econ: 5, diplo: 5, military: 8 },
        ],
      };
    case 'prussia':
      return {
        ...base,
        name: 'Kingdom of Prussia',
        shortName: 'Prussia',
        treasury: 4600,
        techLevel: 2,
        baseLiteracy: 0.68,
        popScale: 1.38,
        laws: [0, 1, 2, 2, 3, 3, 2],
        taxRate: 0.25,
        tariffLevel: 0.10,
        startingTechMask: ERA2_INDUSTRIAL_MASK,
        cabinet: [
          { name: 'Frederick William III', role: 'ruler', igId: IgId.Landowners, ideologyId: IdeologyId.Statist, age: 65, admin: 7, econ: 7, diplo: 7, military: 6 },
          { name: 'Heinrich von Bulow', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Reformist, age: 44, admin: 8, econ: 8, diplo: 8, military: 5 },
          { name: 'Christian Rother', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 57, admin: 9, econ: 9, diplo: 6, military: 4 },
          { name: 'Karl von Grolman', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 58, admin: 7, econ: 5, diplo: 5, military: 9 },
          { name: 'Adalbert of Prussia', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Statist, age: 25, admin: 6, econ: 6, diplo: 6, military: 7 },
        ],
      };
    case 'dutch':
      return {
        ...base,
        name: 'Kingdom of the Netherlands',
        shortName: 'Netherlands',
        treasury: 4800,
        techLevel: 2,
        baseLiteracy: 0.66,
        popScale: 1.42,
        laws: [2, 2, 3, 3, 3, 3, 2],
        taxRate: 0.21,
        tariffLevel: 0.06,
        startingTechMask: ERA2_INDUSTRIAL_MASK,
        cabinet: [
          { name: 'William I', role: 'ruler', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 63, admin: 8, econ: 9, diplo: 7, military: 5 },
          { name: 'Johan Gijsbert Verstolk', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Liberal, age: 60, admin: 8, econ: 7, diplo: 8, military: 4 },
          { name: 'Arnold Willem van Tets', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Industrialist, age: 64, admin: 8, econ: 9, diplo: 6, military: 3 },
          { name: 'David Hendrik Chasse', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 70, admin: 6, econ: 4, diplo: 5, military: 8 },
          { name: 'Jan Carel Rijk', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Mercantile, age: 48, admin: 6, econ: 6, diplo: 6, military: 7 },
        ],
      };
    case 'austria':
      return {
        ...base,
        name: 'Austrian Empire',
        shortName: 'Austria',
        treasury: 3800,
        techLevel: 2,
        baseLiteracy: 0.44,
        popScale: 1.32,
        laws: [0, 0, 1, 1, 2, 2, 1],
        taxRate: 0.24,
        tariffLevel: 0.18,
        startingTechMask: ERA1_MASK,
        cabinet: [
          { name: 'Ferdinand I', role: 'ruler', igId: IgId.Traditionalists, ideologyId: IdeologyId.Traditionalist, age: 42, admin: 4, econ: 5, diplo: 5, military: 4 },
          { name: 'Klemens von Metternich', role: 'chancellor', igId: IgId.Landowners, ideologyId: IdeologyId.Reactionary, age: 62, admin: 9, econ: 7, diplo: 10, military: 5 },
          { name: 'Franz Anton von Kolowrat', role: 'treasurer', igId: IgId.Landowners, ideologyId: IdeologyId.Mercantile, age: 57, admin: 8, econ: 8, diplo: 7, military: 4 },
          { name: 'Joseph Radetzky', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 69, admin: 7, econ: 5, diplo: 6, military: 10 },
          { name: 'Amilcare Paulucci', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Statist, age: 62, admin: 6, econ: 5, diplo: 5, military: 7 },
        ],
      };
    case 'savoy':
      return {
        ...base,
        name: 'Kingdom of Sardinia-Piedmont',
        shortName: 'Piedmont',
        treasury: 2800,
        techLevel: 2,
        baseLiteracy: 0.48,
        popScale: 1.25,
        laws: [2, 1, 2, 2, 2, 3, 2],
        taxRate: 0.22,
        tariffLevel: 0.12,
        startingTechMask: ERA2_INDUSTRIAL_MASK,
        cabinet: [
          { name: 'Charles Albert', role: 'ruler', igId: IgId.Landowners, ideologyId: IdeologyId.Reformist, age: 37, admin: 7, econ: 7, diplo: 7, military: 6 },
          { name: 'Camillo di Cavour', role: 'chancellor', igId: IgId.Industrialists, ideologyId: IdeologyId.Liberal, age: 26, admin: 9, econ: 10, diplo: 10, military: 5 },
          { name: 'Ottavio Thaon di Revel', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 32, admin: 8, econ: 9, diplo: 6, military: 4 },
          { name: 'Eusebio Bava', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 45, admin: 6, econ: 4, diplo: 5, military: 8 },
          { name: 'Giorgio Des Geneys', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Mercantile, age: 68, admin: 6, econ: 6, diplo: 6, military: 7 },
        ],
      };
    case 'russia':
      return {
        ...base,
        name: 'Russian Empire',
        shortName: 'Russia',
        treasury: 3200,
        techLevel: 1,
        baseLiteracy: 0.18,
        popScale: 1.45,
        laws: [0, 0, 0, 1, 1, 1, 0],
        taxRate: 0.25,
        tariffLevel: 0.22,
        startingTechMask: ERA0_MASK,
        cabinet: [
          { name: 'Nicholas I', role: 'ruler', igId: IgId.ArmedForces, ideologyId: IdeologyId.Reactionary, age: 39, admin: 7, econ: 5, diplo: 6, military: 7 },
          { name: 'Karl Nesselrode', role: 'chancellor', igId: IgId.Landowners, ideologyId: IdeologyId.Aristocratic, age: 55, admin: 7, econ: 6, diplo: 8, military: 4 },
          { name: 'Yegor Kankrin', role: 'treasurer', igId: IgId.Landowners, ideologyId: IdeologyId.Statist, age: 61, admin: 8, econ: 8, diplo: 6, military: 4 },
          { name: 'Ivan Paskevich', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 53, admin: 6, econ: 4, diplo: 5, military: 9 },
          { name: 'Mikhail Lazarev', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 47, admin: 6, econ: 5, diplo: 6, military: 8 },
        ],
      };
    case 'ottoman':
      return {
        ...base,
        name: 'Ottoman Empire',
        shortName: 'Ottomans',
        treasury: 2600,
        techLevel: 1,
        baseLiteracy: 0.22,
        popScale: 1.15,
        laws: [0, 0, 1, 2, 1, 1, 1],
        taxRate: 0.24,
        tariffLevel: 0.12,
        startingTechMask: ERA0_MASK,
        cabinet: [
          { name: 'Mahmud II', role: 'ruler', igId: IgId.ArmedForces, ideologyId: IdeologyId.Reformist, age: 50, admin: 8, econ: 7, diplo: 7, military: 7 },
          { name: 'Mustafa Resid Pasha', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Reformist, age: 36, admin: 9, econ: 8, diplo: 9, military: 4 },
          { name: 'Mehmed Rauf Pasha', role: 'treasurer', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 55, admin: 7, econ: 7, diplo: 6, military: 4 },
          { name: 'Omer Latas Pasha', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 30, admin: 6, econ: 5, diplo: 5, military: 8 },
          { name: 'Ahmed Fevzi Pasha', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 51, admin: 5, econ: 5, diplo: 5, military: 6 },
        ],
      };
    case 'spain':
      return {
        ...base,
        name: 'Kingdom of Spain',
        shortName: 'Spain',
        treasury: 2400,
        techLevel: 1,
        baseLiteracy: 0.32,
        popScale: 1.22,
        laws: [2, 1, 1, 1, 1, 1, 1],
        taxRate: 0.23,
        tariffLevel: 0.18,
        startingTechMask: ERA1_MASK,
      };
    case 'sweden':
      return {
        ...base,
        name: 'Union of Sweden & Norway',
        shortName: 'Sweden-Norway',
        treasury: Math.round(base.treasury * 1.65),
        techLevel: 2,
        baseLiteracy: Math.min(0.72, base.baseLiteracy + 0.20),
        popScale: Number((base.popScale * 1.25).toFixed(2)),
        startingTechMask: ERA2_INDUSTRIAL_MASK,
      };
    case 'poland':
      return {
        ...base,
        name: 'Free City of Krakow',
        shortName: 'Krakow',
        treasury: 1500,
        techLevel: 1,
        baseLiteracy: 0.44,
        popScale: 1.18,
        laws: [3, 2, 1, 2, 2, 2, 1],
        taxRate: 0.20,
        tariffLevel: 0.08,
        startingTechMask: ERA1_MASK,
      };
    case 'denmark':
    case 'switzerland':
    case 'saxony':
    case 'bavaria':
    case 'hamburg':
    case 'lubeck':
    case 'frankfurt':
    case 'danzig':
    case 'geneva':
      return {
        ...base,
        treasury: Math.round(base.treasury * 1.65),
        techLevel: 2,
        baseLiteracy: Math.min(0.72, base.baseLiteracy + 0.20),
        popScale: Number((base.popScale * 1.25).toFixed(2)),
        startingTechMask: ERA2_INDUSTRIAL_MASK,
      };
    default:
      return {
        ...base,
        treasury: Math.round(base.treasury * 1.35),
        techLevel: 1,
        baseLiteracy: Math.min(0.62, base.baseLiteracy + 0.14),
        popScale: Number((base.popScale * 1.20).toFixed(2)),
        startingTechMask: ERA1_MASK,
      };
  }
});

/**
 * 1836 Physical Endowments — early Industrial Revolution coal, steel, power looms,
 * steam ports, clearing banks, universities, and pioneer trunk railways.
 */
export const STATE_ENDOWMENTS_1836: Readonly<Record<string, StateEndowmentSeed>> = {
  ...STATE_ENDOWMENTS_1667,
  'London': {
    literacy: 0.72, popMult: 2.35,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 6, pm: 1 },
      { buildingId: BuildingId.Warehouse, level: 5, pm: 1 },
      { buildingId: BuildingId.BankExchange, level: 6, pm: 1 },
      { buildingId: BuildingId.TradeCompany, level: 5, pm: 1 },
      { buildingId: BuildingId.UrbanMarket, level: 5, pm: 1 },
      { buildingId: BuildingId.RailDepot, level: 3, pm: 0 },
      { buildingId: BuildingId.ToolWorkshop, level: 4, pm: 1 },
      { buildingId: BuildingId.SteelFoundry, level: 3, pm: 1 },
      { buildingId: BuildingId.TextileMill, level: 4, pm: 1 },
      { buildingId: BuildingId.University, level: 4, pm: 1 },
      { buildingId: BuildingId.AdminCenter, level: 4, pm: 1 },
      { buildingId: BuildingId.PressHospital, level: 3, pm: 1 },
      { buildingId: BuildingId.Barracks, level: 3, pm: 1 },
    ],
  },
  'Manchester': {
    literacy: 0.64, popMult: 2.00,
    buildings: [
      { buildingId: BuildingId.CoalMine, level: 5, pm: 1 },
      { buildingId: BuildingId.IronMine, level: 3, pm: 1 },
      { buildingId: BuildingId.TextileMill, level: 6, pm: 1 },
      { buildingId: BuildingId.ToolWorkshop, level: 3, pm: 1 },
      { buildingId: BuildingId.SteelFoundry, level: 3, pm: 1 },
      { buildingId: BuildingId.RailDepot, level: 3, pm: 0 },
      { buildingId: BuildingId.CanalLock, level: 2, pm: 1 },
    ],
  },
  'York': {
    literacy: 0.62, popMult: 1.70,
    buildings: [
      { buildingId: BuildingId.CoalMine, level: 4, pm: 1 },
      { buildingId: BuildingId.IronMine, level: 3, pm: 1 },
      { buildingId: BuildingId.SteelFoundry, level: 3, pm: 1 },
      { buildingId: BuildingId.RailDepot, level: 2, pm: 0 },
    ],
  },
  'Paris': {
    literacy: 0.68, popMult: 2.25,
    buildings: [
      { buildingId: BuildingId.UrbanMarket, level: 5, pm: 1 },
      { buildingId: BuildingId.BankExchange, level: 5, pm: 1 },
      { buildingId: BuildingId.AdminCenter, level: 5, pm: 1 },
      { buildingId: BuildingId.University, level: 5, pm: 1 },
      { buildingId: BuildingId.PrecisionGuild, level: 4, pm: 1 },
      { buildingId: BuildingId.TextileMill, level: 3, pm: 1 },
      { buildingId: BuildingId.ToolWorkshop, level: 3, pm: 1 },
      { buildingId: BuildingId.RailDepot, level: 2, pm: 0 },
      { buildingId: BuildingId.RoadDepot, level: 4, pm: 1 },
      { buildingId: BuildingId.PressHospital, level: 3, pm: 1 },
    ],
  },
  'Holland': {
    literacy: 0.74, popMult: 2.05,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 6, pm: 1 },
      { buildingId: BuildingId.Warehouse, level: 5, pm: 1 },
      { buildingId: BuildingId.BankExchange, level: 5, pm: 1 },
      { buildingId: BuildingId.TradeCompany, level: 5, pm: 1 },
      { buildingId: BuildingId.UrbanMarket, level: 5, pm: 1 },
      { buildingId: BuildingId.CanalLock, level: 3, pm: 1 },
      { buildingId: BuildingId.RailDepot, level: 2, pm: 0 },
      { buildingId: BuildingId.University, level: 4, pm: 1 },
      { buildingId: BuildingId.TextileMill, level: 3, pm: 1 },
    ],
  },
  'Cologne': {
    literacy: 0.70, popMult: 1.85,
    buildings: [
      { buildingId: BuildingId.CoalMine, level: 5, pm: 1 },
      { buildingId: BuildingId.IronMine, level: 4, pm: 1 },
      { buildingId: BuildingId.SteelFoundry, level: 4, pm: 1 },
      { buildingId: BuildingId.ToolWorkshop, level: 3, pm: 1 },
      { buildingId: BuildingId.RailDepot, level: 2, pm: 0 },
      { buildingId: BuildingId.BankExchange, level: 3, pm: 1 },
      { buildingId: BuildingId.University, level: 2, pm: 1 },
    ],
  },
  'Berlin': {
    literacy: 0.74, popMult: 1.75,
    buildings: [
      { buildingId: BuildingId.AdminCenter, level: 4, pm: 1 },
      { buildingId: BuildingId.University, level: 4, pm: 1 },
      { buildingId: BuildingId.ToolWorkshop, level: 3, pm: 1 },
      { buildingId: BuildingId.ArmsFoundry, level: 3, pm: 1 },
      { buildingId: BuildingId.RailDepot, level: 2, pm: 0 },
      { buildingId: BuildingId.Barracks, level: 4, pm: 1 },
    ],
  },
  'Milan': {
    literacy: 0.62, popMult: 1.80,
    buildings: [
      { buildingId: BuildingId.BankExchange, level: 4, pm: 1 },
      { buildingId: BuildingId.TextileMill, level: 4, pm: 1 },
      { buildingId: BuildingId.ToolWorkshop, level: 3, pm: 1 },
      { buildingId: BuildingId.RailDepot, level: 1, pm: 0 },
      { buildingId: BuildingId.UrbanMarket, level: 4, pm: 1 },
    ],
  },
  'Turin': {
    literacy: 0.58, popMult: 1.60,
    buildings: [
      { buildingId: BuildingId.AdminCenter, level: 3, pm: 1 },
      { buildingId: BuildingId.ToolWorkshop, level: 3, pm: 1 },
      { buildingId: BuildingId.TextileMill, level: 3, pm: 1 },
      { buildingId: BuildingId.RailDepot, level: 1, pm: 0 },
      { buildingId: BuildingId.University, level: 2, pm: 1 },
    ],
  },
  'Vienna': {
    literacy: 0.56, popMult: 1.70,
    buildings: [
      { buildingId: BuildingId.AdminCenter, level: 4, pm: 1 },
      { buildingId: BuildingId.University, level: 3, pm: 1 },
      { buildingId: BuildingId.UrbanMarket, level: 4, pm: 1 },
      { buildingId: BuildingId.BankExchange, level: 3, pm: 1 },
      { buildingId: BuildingId.RailDepot, level: 1, pm: 0 },
      { buildingId: BuildingId.Barracks, level: 4, pm: 1 },
    ],
  },
  'Prague': {
    literacy: 0.60, popMult: 1.65,
    buildings: [
      { buildingId: BuildingId.CoalMine, level: 3, pm: 1 },
      { buildingId: BuildingId.IronMine, level: 3, pm: 1 },
      { buildingId: BuildingId.ToolWorkshop, level: 3, pm: 1 },
      { buildingId: BuildingId.TextileMill, level: 3, pm: 1 },
      { buildingId: BuildingId.University, level: 3, pm: 1 },
    ],
  },
  'Antwerp': {
    literacy: 0.64, popMult: 1.85,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 5, pm: 1 },
      { buildingId: BuildingId.CoalMine, level: 4, pm: 1 },
      { buildingId: BuildingId.SteelFoundry, level: 3, pm: 1 },
      { buildingId: BuildingId.RailDepot, level: 2, pm: 0 },
      { buildingId: BuildingId.BankExchange, level: 4, pm: 1 },
    ],
  },
  'Hamburg': {
    literacy: 0.72, popMult: 1.85,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 5, pm: 1 },
      { buildingId: BuildingId.Warehouse, level: 5, pm: 1 },
      { buildingId: BuildingId.BankExchange, level: 5, pm: 1 },
      { buildingId: BuildingId.TradeCompany, level: 5, pm: 1 },
      { buildingId: BuildingId.UrbanMarket, level: 4, pm: 1 },
      { buildingId: BuildingId.RailDepot, level: 1, pm: 0 },
    ],
  },
};

/**
 * Real 1836 Post-Congress of Vienna state ownership overrides (keyed by exact state names
 * in `public/maps/europe-graph.json`). Every single one of the 28 playable polities keeps
 * >= 1 state so switching `1667` <-> `1836` reshapes Europe authentically with zero empty realms.
 */
export const STATE_OWNER_OVERRIDES_1836: Readonly<Record<string, string>> = {
  // ---- Austrian Empire: Hungary, Transylvania, Galicia, Lombardy, mainland Venetia, Dalmatia & Tyrol ----
  'Budapest': 'austria',
  'Pecs': 'austria',
  'Debrecen': 'austria',
  'Timisoara': 'austria',
  'Cluj': 'austria',
  'Sibiu': 'austria',
  'Brasov': 'austria',
  'Subotica': 'austria',
  'Rzeszow': 'austria',
  'Lviv': 'austria',
  'Ternopil': 'austria',
  'Milan': 'austria',
  'Mantua': 'austria',
  'Padua': 'austria',
  'Verona': 'austria',
  'Jesolo': 'austria',
  'Bergamo': 'austria',
  'Pola': 'austria',
  'Osijek Vale': 'austria',
  'Cattaro': 'austria',
  'Bolzano Hills': 'austria',
  'Sondrio Hills': 'austria',

  // ---- Kingdom of Prussia: Silesia, West Prussia, Posen, Pomerania, Westphalia & Rhineland ----
  'Breslau': 'prussia',
  'Elbing': 'prussia',
  'Stettin': 'prussia',
  'Kolberg': 'prussia',
  'Oppeln': 'prussia',
  'Poznan': 'prussia',
  'Torun': 'prussia',
  'Allenstein Uplands': 'prussia',
  'Aachen': 'prussia',
  'Trier': 'prussia',
  'Paderborn': 'prussia',
  'Osnabruck': 'prussia',
  'Arlon': 'prussia',
  'Schwerin': 'prussia',

  // ---- Russian Empire: Finland, Baltics, Congress Poland, Lithuania, Belarus, Odessa & Bessarabia ----
  'Riga': 'russia',
  'Daugavpils': 'russia',
  'Rovaniemi': 'russia',
  'Turku': 'russia',
  'Kuopio': 'russia',
  'Tartu': 'russia',
  'Parnu Fells': 'russia',
  'Warsaw': 'russia',
  'Lodz': 'russia',
  'Lublin': 'russia',
  'Bialystok': 'russia',
  'Vilnius': 'russia',
  'Klaipeda': 'russia',
  'Lutsk': 'russia',
  'Minsk': 'russia',
  'Grodno': 'russia',
  'Vitebsk': 'russia',
  'Pinsk': 'russia',
  'Homel': 'russia',
  'Odessa': 'russia',
  'Chisinau': 'russia',

  // ---- Union of Sweden & Norway (Treaty of Kiel 1814) ----
  'Oslo': 'sweden',
  'Tromso': 'sweden',
  'Bergen': 'sweden',
  'Stavanger': 'sweden',
  'Trondheim': 'sweden',
  'Hamar Uplands': 'sweden',

  // ---- Kingdom of France: Corsica (1768) ----
  'Ajaccio': 'france',

  // ---- Low Countries / United Kingdom of the Netherlands (Spain shrinks to Iberia) ----
  'Antwerp': 'dutch',
  'Bruges': 'dutch',
  'Liege': 'dutch',
  'Mons': 'dutch',
  'Luxembourg': 'dutch',

  // ---- Kingdom of Sardinia-Piedmont, Papal States, Switzerland, Britain & Ottoman Crete ----
  'Cagliari': 'savoy',
  'Cuneo': 'savoy',
  'Naples': 'savoy',
  'Palermo': 'savoy',
  'Messina': 'savoy',
  'Potenza': 'savoy',
  'Bari': 'savoy',
  'Ascoli': 'papal',
  'Bellinzona': 'switzerland',
  'Candia & Crete': 'ottoman',
};

export function resolveStateOwnerKey(
  stateName: string,
  baseOwnerKey: string,
  bookmarkId: BookmarkId,
): string {
  if (bookmarkId !== '1836') return baseOwnerKey;
  return STATE_OWNER_OVERRIDES_1836[stateName] ?? baseOwnerKey;
}

export function getBookmarkCountries(bookmarkId: BookmarkId): readonly CountrySeed[] {
  return bookmarkId === '1836' ? COUNTRIES_1836 : COUNTRIES_1667;
}

export function getBookmarkEndowments(bookmarkId: BookmarkId): Readonly<Record<string, StateEndowmentSeed>> {
  return bookmarkId === '1836' ? STATE_ENDOWMENTS_1836 : STATE_ENDOWMENTS_1667;
}

export function getBookmarkStartYear(bookmarkId: BookmarkId): number {
  return bookmarkId === '1836' ? 1836 : 1667;
}
