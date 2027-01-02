import { BuildingId } from './buildings.ts';
import { IgId, IdeologyId, type LawCategoryId } from './politics.ts';
import { ASIA_POLITIES, buildAsiaCountrySeeds } from './asiaPolities.ts';
import { buildWorldCountrySeeds } from './worldPolities.ts';

export interface BuildingSeed {
  readonly buildingId: BuildingId;
  readonly level: number;
  readonly pm?: 0 | 1 | 2;
}

export interface CabinetSeed {
  readonly name: string;
  readonly role: 'ruler' | 'chancellor' | 'treasurer' | 'marshal' | 'admiral';
  readonly igId: IgId;
  readonly ideologyId: IdeologyId;
  readonly age: number;
  readonly admin: number;
  readonly econ: number;
  readonly diplo: number;
  readonly military: number;
}

export interface CountrySeed {
  readonly id: number;
  readonly key: string;
  readonly name: string;
  readonly shortName: string;
  /** Refined mineral hex color (zero neon, zero bland grey). */
  readonly color: string;
  readonly capitalHubName: string;
  readonly treasury: number;
  readonly techLevel: number;
  /** Base initial literacy seed for ordinary states (0.08..0.60). */
  readonly baseLiteracy: number;
  /** Base initial population scale multiplier for rural states. */
  readonly popScale: number;
  /** [Governance, Voting, EconomicSystem, TradePolicy, Taxation, Bureaucracy, LaborWelfare] */
  readonly laws: readonly [number, number, number, number, number, number, number];
  readonly taxRate: number;
  readonly tariffLevel: number;
  readonly cabinet: readonly CabinetSeed[];
}

export const SCENARIO_1667_YEAR = 1667 as const;
export const SCENARIO_1667_MONTH = 1 as const;
export const SCENARIO_1667_DAY = 1 as const;

/**
 * 398 Global polities in 1667 (28 Europe + 65 Asia + 305 Africa/Americas/Oceania).
 * IMPORTANT: Zero `nationalSpirits`, zero `countryIdeas`, zero country modifiers!
 * Every polity starts rich/poor strictly via physical buildings, ports, banks, literacy,
 * laws, treasury, and starting cabinet leaders.
 */
export const COUNTRIES_1667: readonly CountrySeed[] = [
  {
    id: 0, key: 'venice', name: 'Republic of Venice', shortName: 'Venice',
    color: '#2f6f7e', capitalHubName: 'Venice', treasury: 2800, techLevel: 0,
    baseLiteracy: 0.44, popScale: 1.05,
    laws: [6, 5, 1, 2, 2, 2, 2], taxRate: 0.22, tariffLevel: 0.12,
    cabinet: [
      { name: 'Domenico Contarini', role: 'ruler', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 58, admin: 7, econ: 8, diplo: 7, military: 5 },
      { name: 'Angelo Correr', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Liberal, age: 49, admin: 8, econ: 7, diplo: 8, military: 4 },
      { name: 'Marco Foscarini', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 44, admin: 7, econ: 9, diplo: 6, military: 3 },
      { name: 'Francesco Morosini', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 48, admin: 6, econ: 5, diplo: 6, military: 9 },
      { name: 'Lazzaro Mocenigo', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Mercantile, age: 41, admin: 5, econ: 6, diplo: 6, military: 8 },
    ],
  },
  {
    id: 1, key: 'genoa', name: 'Republic of Genoa', shortName: 'Genoa',
    color: '#a84a3d', capitalHubName: 'Genoa', treasury: 2400, techLevel: 0,
    baseLiteracy: 0.42, popScale: 0.95,
    laws: [3, 2, 1, 3, 2, 2, 1], taxRate: 0.20, tariffLevel: 0.08,
    cabinet: [
      { name: 'Cesare Durazzo', role: 'ruler', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 56, admin: 7, econ: 9, diplo: 7, military: 4 },
      { name: 'Giacomo Spinola', role: 'chancellor', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 50, admin: 7, econ: 8, diplo: 8, military: 4 },
      { name: 'Stefano Balbi', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Industrialist, age: 46, admin: 6, econ: 9, diplo: 6, military: 3 },
      { name: 'Carlo Centurione', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 45, admin: 5, econ: 5, diplo: 5, military: 6 },
      { name: 'Andrea Doria', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Mercantile, age: 42, admin: 6, econ: 6, diplo: 6, military: 7 },
    ],
  },
  {
    id: 2, key: 'dutch', name: 'Dutch Republic', shortName: 'Holland',
    color: '#c47a2c', capitalHubName: 'Holland', treasury: 3600, techLevel: 0,
    baseLiteracy: 0.50, popScale: 1.25,
    laws: [3, 2, 2, 3, 2, 2, 2], taxRate: 0.22, tariffLevel: 0.06,
    cabinet: [
      { name: 'Johan de Witt', role: 'ruler', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Republican, age: 42, admin: 9, econ: 9, diplo: 9, military: 6 },
      { name: 'Cornelis de Graeff', role: 'chancellor', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 52, admin: 8, econ: 8, diplo: 7, military: 4 },
      { name: 'Hieronymus van Beverningk', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 47, admin: 8, econ: 9, diplo: 8, military: 4 },
      { name: 'Maurits van Nassau', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 44, admin: 6, econ: 5, diplo: 5, military: 7 },
      { name: 'Michiel de Ruyter', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Mercantile, age: 59, admin: 6, econ: 6, diplo: 6, military: 10 },
    ],
  },
  {
    id: 3, key: 'france', name: 'Kingdom of France', shortName: 'France',
    color: '#3e5f8a', capitalHubName: 'Île-de-France', treasury: 3200, techLevel: 0,
    baseLiteracy: 0.28, popScale: 1.25,
    laws: [0, 0, 5, 1, 5, 4, 1], taxRate: 0.31, tariffLevel: 0.22,
    cabinet: [
      { name: 'Louis XIV', role: 'ruler', igId: IgId.Landowners, ideologyId: IdeologyId.Statist, age: 29, admin: 8, econ: 6, diplo: 8, military: 7 },
      { name: 'Hugues de Lionne', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Statist, age: 55, admin: 7, econ: 6, diplo: 9, military: 5 },
      { name: 'Jean-Baptiste Colbert', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 48, admin: 9, econ: 10, diplo: 6, military: 5 },
      { name: 'Henri de Turenne', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 56, admin: 6, econ: 4, diplo: 6, military: 10 },
      { name: 'Abraham Duquesne', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 57, admin: 5, econ: 5, diplo: 5, military: 8 },
    ],
  },
  {
    id: 4, key: 'england', name: 'Kingdom of England', shortName: 'England',
    color: '#8f343c', capitalHubName: 'Home Counties', treasury: 2900, techLevel: 0,
    baseLiteracy: 0.36, popScale: 1.15,
    laws: [2, 1, 1, 1, 2, 2, 2], taxRate: 0.23, tariffLevel: 0.18,
    cabinet: [
      { name: 'Charles II', role: 'ruler', igId: IgId.Landowners, ideologyId: IdeologyId.Aristocratic, age: 37, admin: 6, econ: 6, diplo: 8, military: 5 },
      { name: 'Earl of Clarendon', role: 'chancellor', igId: IgId.Traditionalists, ideologyId: IdeologyId.Traditionalist, age: 58, admin: 7, econ: 6, diplo: 7, military: 4 },
      { name: 'Sir George Downing', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 44, admin: 8, econ: 9, diplo: 6, military: 4 },
      { name: 'George Monck', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Statist, age: 59, admin: 7, econ: 5, diplo: 6, military: 8 },
      { name: 'Prince Rupert', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 48, admin: 5, econ: 5, diplo: 5, military: 8 },
    ],
  },
  {
    id: 5, key: 'spain', name: 'Kingdom of Spain', shortName: 'Spain',
    color: '#b8933d', capitalHubName: 'New Castile', treasury: 1900, techLevel: 0,
    baseLiteracy: 0.20, popScale: 1.00,
    laws: [0, 0, 0, 1, 0, 0, 1], taxRate: 0.24, tariffLevel: 0.24,
    cabinet: [
      { name: 'Mariana of Austria', role: 'ruler', igId: IgId.Traditionalists, ideologyId: IdeologyId.Traditionalist, age: 33, admin: 5, econ: 4, diplo: 6, military: 4 },
      { name: 'Luis de Haro', role: 'chancellor', igId: IgId.Landowners, ideologyId: IdeologyId.Aristocratic, age: 49, admin: 6, econ: 5, diplo: 6, military: 4 },
      { name: 'Juan Everardo Nithard', role: 'treasurer', igId: IgId.Traditionalists, ideologyId: IdeologyId.Reactionary, age: 59, admin: 5, econ: 4, diplo: 4, military: 3 },
      { name: 'Juan Jose of Austria', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Aristocratic, age: 38, admin: 6, econ: 5, diplo: 6, military: 7 },
      { name: 'Montes de Oca', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 47, admin: 5, econ: 4, diplo: 4, military: 6 },
    ],
  },
  {
    id: 6, key: 'portugal', name: 'Kingdom of Portugal', shortName: 'Portugal',
    color: '#3e7a5a', capitalHubName: 'Lisbon', treasury: 1600, techLevel: 0,
    baseLiteracy: 0.22, popScale: 0.92,
    laws: [1, 0, 1, 2, 1, 1, 1], taxRate: 0.22, tariffLevel: 0.14,
    cabinet: [
      { name: 'Pedro II', role: 'ruler', igId: IgId.Landowners, ideologyId: IdeologyId.Aristocratic, age: 29, admin: 6, econ: 6, diplo: 7, military: 5 },
      { name: 'Count of Castelo Melhor', role: 'chancellor', igId: IgId.Landowners, ideologyId: IdeologyId.Statist, age: 35, admin: 8, econ: 7, diplo: 7, military: 6 },
      { name: 'Duarte Ribeiro de Macedo', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 49, admin: 7, econ: 8, diplo: 7, military: 3 },
      { name: 'Marques de Marialva', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 52, admin: 6, econ: 4, diplo: 5, military: 8 },
      { name: 'Salvador de Sa', role: 'admiral', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 58, admin: 6, econ: 6, diplo: 6, military: 6 },
    ],
  },
  {
    id: 7, key: 'austria', name: 'Habsburg Monarchy', shortName: 'Austria',
    color: '#c2a96b', capitalHubName: 'Lower Austria', treasury: 2100, techLevel: 0,
    baseLiteracy: 0.24, popScale: 1.05,
    laws: [1, 0, 0, 1, 1, 0, 0], taxRate: 0.24, tariffLevel: 0.20,
    cabinet: [
      { name: 'Leopold I', role: 'ruler', igId: IgId.Traditionalists, ideologyId: IdeologyId.Traditionalist, age: 27, admin: 6, econ: 5, diplo: 7, military: 5 },
      { name: 'Wenzel von Lobkowitz', role: 'chancellor', igId: IgId.Landowners, ideologyId: IdeologyId.Aristocratic, age: 58, admin: 7, econ: 6, diplo: 8, military: 5 },
      { name: 'Georg Ludwig von Sinzendorf', role: 'treasurer', igId: IgId.Landowners, ideologyId: IdeologyId.Mercantile, age: 51, admin: 5, econ: 5, diplo: 5, military: 3 },
      { name: 'Raimondo Montecuccoli', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 58, admin: 7, econ: 5, diplo: 6, military: 9 },
      { name: 'Kaspar von Starhemberg', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 40, admin: 5, econ: 4, diplo: 4, military: 6 },
    ],
  },
  {
    id: 8, key: 'prussia', name: 'Brandenburg-Prussia', shortName: 'Prussia',
    color: '#4a5568', capitalHubName: 'Brandenburg', treasury: 1500, techLevel: 0,
    baseLiteracy: 0.30, popScale: 0.96,
    laws: [0, 0, 1, 1, 2, 3, 0], taxRate: 0.27, tariffLevel: 0.16,
    cabinet: [
      { name: 'Frederick William', role: 'ruler', igId: IgId.ArmedForces, ideologyId: IdeologyId.Statist, age: 47, admin: 9, econ: 8, diplo: 8, military: 8 },
      { name: 'Otto von Schwerin', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Statist, age: 51, admin: 8, econ: 7, diplo: 7, military: 5 },
      { name: 'Dodo von Knyphausen', role: 'treasurer', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 45, admin: 8, econ: 8, diplo: 6, military: 4 },
      { name: 'Georg von Derfflinger', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 61, admin: 6, econ: 4, diplo: 5, military: 9 },
      { name: 'Benjamin Raule', role: 'admiral', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 33, admin: 5, econ: 6, diplo: 5, military: 6 },
    ],
  },
  {
    id: 9, key: 'bavaria', name: 'Electorate of Bavaria', shortName: 'Bavaria',
    color: '#5b84b1', capitalHubName: 'Upper Bavaria', treasury: 1200, techLevel: 0,
    baseLiteracy: 0.28, popScale: 0.95,
    laws: [1, 0, 0, 1, 1, 0, 1], taxRate: 0.22, tariffLevel: 0.18,
    cabinet: [
      { name: 'Ferdinand Maria', role: 'ruler', igId: IgId.Traditionalists, ideologyId: IdeologyId.Traditionalist, age: 31, admin: 6, econ: 6, diplo: 7, military: 4 },
      { name: 'Kaspar von Schmid', role: 'chancellor', igId: IgId.Landowners, ideologyId: IdeologyId.Traditionalist, age: 45, admin: 7, econ: 6, diplo: 7, military: 4 },
      { name: 'Johann Joachim Becher', role: 'treasurer', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Mercantile, age: 32, admin: 6, econ: 8, diplo: 6, military: 3 },
      { name: 'Maximilian von Arco', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 46, admin: 5, econ: 4, diplo: 5, military: 6 },
      { name: 'Franz von Tattenbach', role: 'admiral', igId: IgId.Landowners, ideologyId: IdeologyId.Traditionalist, age: 42, admin: 5, econ: 5, diplo: 4, military: 4 },
    ],
  },
  {
    id: 10, key: 'saxony', name: 'Electorate of Saxony', shortName: 'Saxony',
    color: '#6b7f52', capitalHubName: 'Saxony', treasury: 1300, techLevel: 0,
    baseLiteracy: 0.34, popScale: 1.00,
    laws: [1, 1, 1, 2, 1, 1, 1], taxRate: 0.22, tariffLevel: 0.14,
    cabinet: [
      { name: 'Johann Georg II', role: 'ruler', igId: IgId.Landowners, ideologyId: IdeologyId.Aristocratic, age: 54, admin: 6, econ: 6, diplo: 6, military: 4 },
      { name: 'Heinrich von Friesen', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Reformist, age: 48, admin: 7, econ: 7, diplo: 7, military: 4 },
      { name: 'Wolf von Werthern', role: 'treasurer', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 44, admin: 6, econ: 7, diplo: 6, military: 3 },
      { name: 'Joachim von Goltz', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 50, admin: 5, econ: 4, diplo: 5, military: 7 },
      { name: 'Ehrenfried von Tschirnhaus', role: 'admiral', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Liberal, age: 30, admin: 6, econ: 7, diplo: 5, military: 4 },
    ],
  },
  {
    id: 11, key: 'sweden', name: 'Kingdom of Sweden', shortName: 'Sweden',
    color: '#486b94', capitalHubName: 'Svealand', treasury: 1700, techLevel: 0,
    baseLiteracy: 0.34, popScale: 0.78,
    laws: [1, 1, 1, 1, 2, 3, 1], taxRate: 0.25, tariffLevel: 0.16,
    cabinet: [
      { name: 'Magnus Gabriel De la Gardie', role: 'ruler', igId: IgId.Landowners, ideologyId: IdeologyId.Aristocratic, age: 45, admin: 6, econ: 5, diplo: 7, military: 5 },
      { name: 'Bengt Oxenstierna', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Statist, age: 44, admin: 8, econ: 7, diplo: 8, military: 5 },
      { name: 'Gustaf Bonde', role: 'treasurer', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 47, admin: 7, econ: 8, diplo: 6, military: 4 },
      { name: 'Carl Gustaf Wrangel', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 54, admin: 6, econ: 5, diplo: 5, military: 8 },
      { name: 'Lorentz Creutz', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 52, admin: 5, econ: 5, diplo: 4, military: 6 },
    ],
  },
  {
    id: 12, key: 'denmark', name: 'Denmark-Norway', shortName: 'Denmark',
    color: '#9c4347', capitalHubName: 'Zealand', treasury: 1800, techLevel: 0,
    baseLiteracy: 0.36, popScale: 0.90,
    laws: [0, 0, 1, 2, 2, 2, 1], taxRate: 0.24, tariffLevel: 0.14,
    cabinet: [
      { name: 'Frederick III', role: 'ruler', igId: IgId.Landowners, ideologyId: IdeologyId.Statist, age: 58, admin: 7, econ: 7, diplo: 6, military: 5 },
      { name: 'Peder Schumacher', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Statist, age: 32, admin: 9, econ: 7, diplo: 8, military: 5 },
      { name: 'Christoffer Gabel', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 50, admin: 7, econ: 8, diplo: 6, military: 3 },
      { name: 'Hans Schack', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 57, admin: 6, econ: 5, diplo: 5, military: 7 },
      { name: 'Cort Adeler', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Mercantile, age: 45, admin: 6, econ: 5, diplo: 5, military: 8 },
    ],
  },
  {
    id: 13, key: 'poland', name: 'Polish-Lithuanian Commonwealth', shortName: 'Poland-Lith.',
    color: '#9a4c6e', capitalHubName: 'Mazovia', treasury: 1100, techLevel: 0,
    baseLiteracy: 0.18, popScale: 0.94,
    laws: [5, 1, 0, 2, 0, 0, 0], taxRate: 0.18, tariffLevel: 0.12,
    cabinet: [
      { name: 'John II Casimir', role: 'ruler', igId: IgId.Landowners, ideologyId: IdeologyId.Aristocratic, age: 58, admin: 4, econ: 4, diplo: 6, military: 6 },
      { name: 'Mikolaj Prazmowski', role: 'chancellor', igId: IgId.Traditionalists, ideologyId: IdeologyId.Traditionalist, age: 50, admin: 6, econ: 5, diplo: 6, military: 4 },
      { name: 'Jan Andrzej Morsztyn', role: 'treasurer', igId: IgId.Landowners, ideologyId: IdeologyId.Mercantile, age: 46, admin: 6, econ: 7, diplo: 7, military: 3 },
      { name: 'Jan Sobieski', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 38, admin: 6, econ: 5, diplo: 7, military: 9 },
      { name: 'Krzysztof Arciszewski', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Agrarian, age: 51, admin: 5, econ: 4, diplo: 5, military: 6 },
    ],
  },
  {
    id: 14, key: 'russia', name: 'Tsardom of Russia', shortName: 'Russia',
    color: '#496b4e', capitalHubName: 'Muscovy', treasury: 1400, techLevel: 0,
    baseLiteracy: 0.10, popScale: 1.00,
    laws: [0, 0, 0, 1, 0, 0, 0], taxRate: 0.25, tariffLevel: 0.24,
    cabinet: [
      { name: 'Alexis I', role: 'ruler', igId: IgId.Traditionalists, ideologyId: IdeologyId.Traditionalist, age: 38, admin: 6, econ: 6, diplo: 6, military: 5 },
      { name: 'Afanasy Ordin-Nashchokin', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Reformist, age: 62, admin: 8, econ: 8, diplo: 9, military: 5 },
      { name: 'Artamon Matveyev', role: 'treasurer', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 42, admin: 7, econ: 7, diplo: 7, military: 4 },
      { name: 'Yury Dolgorukov', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Aristocratic, age: 57, admin: 5, econ: 4, diplo: 4, military: 7 },
      { name: 'Grigory Romodanovsky', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Statist, age: 42, admin: 5, econ: 4, diplo: 5, military: 6 },
    ],
  },
  {
    id: 15, key: 'ottoman', name: 'Ottoman Empire', shortName: 'Ottomans',
    color: '#587f68', capitalHubName: 'Thrace', treasury: 2300, techLevel: 0,
    baseLiteracy: 0.16, popScale: 0.96,
    laws: [0, 0, 1, 2, 1, 1, 1], taxRate: 0.24, tariffLevel: 0.14,
    cabinet: [
      { name: 'Mehmed IV', role: 'ruler', igId: IgId.Traditionalists, ideologyId: IdeologyId.Traditionalist, age: 25, admin: 5, econ: 5, diplo: 6, military: 5 },
      { name: 'Fazil Ahmed Koprulu', role: 'chancellor', igId: IgId.ArmedForces, ideologyId: IdeologyId.Statist, age: 32, admin: 9, econ: 8, diplo: 7, military: 8 },
      { name: 'Tarhoncu Ahmed', role: 'treasurer', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 49, admin: 7, econ: 8, diplo: 5, military: 4 },
      { name: 'Kara Mustafa', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 33, admin: 6, econ: 5, diplo: 5, military: 7 },
      { name: 'Mezzomorto Huseyin', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Mercantile, age: 43, admin: 6, econ: 6, diplo: 6, military: 8 },
    ],
  },
  {
    id: 16, key: 'papal', name: 'Papal States', shortName: 'Papal States',
    color: '#8d7c66', capitalHubName: 'Lazio', treasury: 1450, techLevel: 0,
    baseLiteracy: 0.30, popScale: 0.92,
    laws: [0, 0, 0, 1, 1, 1, 2], taxRate: 0.22, tariffLevel: 0.16,
    cabinet: [
      { name: 'Clement IX', role: 'ruler', igId: IgId.Traditionalists, ideologyId: IdeologyId.Traditionalist, age: 67, admin: 6, econ: 6, diplo: 8, military: 3 },
      { name: 'Decio Azzolino', role: 'chancellor', igId: IgId.Traditionalists, ideologyId: IdeologyId.Reformist, age: 44, admin: 7, econ: 6, diplo: 8, military: 3 },
      { name: 'Antonio Barberini', role: 'treasurer', igId: IgId.Landowners, ideologyId: IdeologyId.Mercantile, age: 59, admin: 6, econ: 7, diplo: 6, military: 3 },
      { name: 'Alessandro Farnese', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Aristocratic, age: 32, admin: 5, econ: 4, diplo: 5, military: 6 },
      { name: 'Carlo Conti', role: 'admiral', igId: IgId.Traditionalists, ideologyId: IdeologyId.Traditionalist, age: 48, admin: 5, econ: 5, diplo: 5, military: 5 },
    ],
  },
  {
    id: 17, key: 'savoy', name: 'Duchy of Savoy', shortName: 'Savoy',
    color: '#657d99', capitalHubName: 'Piedmont', treasury: 1050, techLevel: 0,
    baseLiteracy: 0.28, popScale: 0.90,
    laws: [0, 0, 1, 1, 2, 1, 1], taxRate: 0.24, tariffLevel: 0.18,
    cabinet: [
      { name: 'Charles Emmanuel II', role: 'ruler', igId: IgId.Landowners, ideologyId: IdeologyId.Statist, age: 33, admin: 7, econ: 7, diplo: 7, military: 6 },
      { name: 'Marchese di Pianezza', role: 'chancellor', igId: IgId.Landowners, ideologyId: IdeologyId.Aristocratic, age: 54, admin: 7, econ: 6, diplo: 7, military: 5 },
      { name: 'Giovanni Truchi', role: 'treasurer', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 46, admin: 7, econ: 8, diplo: 5, military: 3 },
      { name: 'Count of Tende', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 45, admin: 6, econ: 4, diplo: 5, military: 7 },
      { name: 'Carlo di Villa', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 44, admin: 5, econ: 4, diplo: 5, military: 5 },
    ],
  },
  {
    id: 18, key: 'switzerland', name: 'Swiss Confederacy', shortName: 'Switzerland',
    color: '#8b5a5a', capitalHubName: 'Zürich', treasury: 1650, techLevel: 0,
    baseLiteracy: 0.46, popScale: 1.05,
    laws: [3, 2, 1, 2, 2, 2, 2], taxRate: 0.19, tariffLevel: 0.10,
    cabinet: [
      { name: 'Johann Heinrich Waser', role: 'ruler', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Republican, age: 66, admin: 8, econ: 8, diplo: 8, military: 5 },
      { name: 'Christoph von Graffenried', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Liberal, age: 51, admin: 7, econ: 7, diplo: 8, military: 4 },
      { name: 'Hans Conrad Escher', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 47, admin: 7, econ: 9, diplo: 6, military: 3 },
      { name: 'Sebastian Peregrin Zwyer', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 55, admin: 6, econ: 5, diplo: 6, military: 8 },
      { name: 'Niklaus Dachselhofer', role: 'admiral', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Agrarian, age: 49, admin: 6, econ: 6, diplo: 5, military: 5 },
    ],
  },
  // ---- 6 Sovereign Historic City-States / Republics (v2) ----
  {
    id: 19, key: 'ragusa', name: 'Republic of Ragusa', shortName: 'Ragusa',
    color: '#3f6e6e', capitalHubName: 'Ragusa', treasury: 1350, techLevel: 0,
    baseLiteracy: 0.48, popScale: 0.90,
    laws: [3, 2, 1, 3, 2, 3, 2], taxRate: 0.18, tariffLevel: 0.06,
    cabinet: [
      { name: 'Marin Gundulic', role: 'ruler', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 54, admin: 8, econ: 8, diplo: 9, military: 4 },
      { name: 'Nikola Bunic', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Liberal, age: 47, admin: 8, econ: 7, diplo: 9, military: 3 },
      { name: 'Stjepan Gradic', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 53, admin: 8, econ: 9, diplo: 8, military: 3 },
      { name: 'Divo Palmotica', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 45, admin: 5, econ: 5, diplo: 6, military: 6 },
      { name: 'Vlaho Caboga', role: 'admiral', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 42, admin: 6, econ: 7, diplo: 7, military: 7 },
    ],
  },
  {
    id: 20, key: 'hamburg', name: 'Free City of Hamburg', shortName: 'Hamburg',
    color: '#9c5243', capitalHubName: 'Hamburg', treasury: 2100, techLevel: 0,
    baseLiteracy: 0.56, popScale: 1.25,
    laws: [3, 2, 2, 3, 2, 3, 2], taxRate: 0.19, tariffLevel: 0.05,
    cabinet: [
      { name: 'Peter Lutkens', role: 'ruler', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 52, admin: 8, econ: 9, diplo: 8, military: 4 },
      { name: 'Barthold Moller', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Liberal, age: 48, admin: 8, econ: 8, diplo: 8, military: 3 },
      { name: 'Johann Schulte', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Industrialist, age: 46, admin: 8, econ: 9, diplo: 7, military: 3 },
      { name: 'Dietrich von Horn', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 44, admin: 5, econ: 5, diplo: 5, military: 6 },
      { name: 'Berend Jacobsen Karpfanger', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Mercantile, age: 45, admin: 6, econ: 6, diplo: 6, military: 8 },
    ],
  },
  {
    id: 21, key: 'lubeck', name: 'Free City of Lübeck', shortName: 'Lübeck',
    color: '#a3643d', capitalHubName: 'Lübeck', treasury: 1650, techLevel: 0,
    baseLiteracy: 0.54, popScale: 1.10,
    laws: [3, 2, 1, 2, 2, 3, 2], taxRate: 0.19, tariffLevel: 0.08,
    cabinet: [
      { name: 'David Gloxin', role: 'ruler', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 56, admin: 8, econ: 8, diplo: 8, military: 4 },
      { name: 'Hermann von Dorne', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Reformist, age: 49, admin: 7, econ: 8, diplo: 8, military: 3 },
      { name: 'Heinrich Balemann', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 43, admin: 7, econ: 8, diplo: 6, military: 3 },
      { name: 'Joachim von Brockdorf', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 46, admin: 5, econ: 4, diplo: 5, military: 6 },
      { name: 'Thomas Fredenhagen', role: 'admiral', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 40, admin: 6, econ: 7, diplo: 6, military: 7 },
    ],
  },
  {
    id: 22, key: 'tuscany', name: 'Grand Duchy of Tuscany', shortName: 'Tuscany',
    color: '#b67448', capitalHubName: 'Tuscany', treasury: 2150, techLevel: 0,
    baseLiteracy: 0.46, popScale: 1.12,
    laws: [0, 1, 1, 2, 2, 2, 2], taxRate: 0.21, tariffLevel: 0.10,
    cabinet: [
      { name: 'Ferdinando II de Medici', role: 'ruler', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Reformist, age: 56, admin: 8, econ: 8, diplo: 7, military: 4 },
      { name: 'Vincenzo Viviani', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Liberal, age: 45, admin: 7, econ: 7, diplo: 7, military: 3 },
      { name: 'Francesco Feroni', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 51, admin: 8, econ: 9, diplo: 7, military: 3 },
      { name: 'Mattias de Medici', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Aristocratic, age: 52, admin: 6, econ: 5, diplo: 6, military: 7 },
      { name: 'Jacopo Inghirami', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Mercantile, age: 44, admin: 5, econ: 6, diplo: 6, military: 7 },
    ],
  },
  {
    id: 23, key: 'frankfurt', name: 'Free City of Frankfurt', shortName: 'Frankfurt',
    color: '#8f6c82', capitalHubName: 'Frankfurt', treasury: 1900, techLevel: 0,
    baseLiteracy: 0.54, popScale: 1.15,
    laws: [3, 2, 2, 3, 2, 3, 2], taxRate: 0.18, tariffLevel: 0.06,
    cabinet: [
      { name: 'Johann Philipp Fleischbein', role: 'ruler', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 53, admin: 8, econ: 9, diplo: 8, military: 3 },
      { name: 'Philipp Jacob Spener', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Reformist, age: 32, admin: 8, econ: 7, diplo: 8, military: 3 },
      { name: 'Jacob de Neufville', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Industrialist, age: 46, admin: 7, econ: 9, diplo: 7, military: 2 },
      { name: 'Johann von Glauburg', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 48, admin: 6, econ: 5, diplo: 6, military: 6 },
      { name: 'Heinrich von Holzhausen', role: 'admiral', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 44, admin: 6, econ: 6, diplo: 6, military: 4 },
    ],
  },
  {
    id: 24, key: 'danzig', name: 'Free City of Danzig', shortName: 'Danzig',
    color: '#5f6f7f', capitalHubName: 'Danzig', treasury: 1750, techLevel: 0,
    baseLiteracy: 0.50, popScale: 1.15,
    laws: [3, 2, 1, 3, 2, 3, 2], taxRate: 0.19, tariffLevel: 0.07,
    cabinet: [
      { name: 'Nathanael Schmieden', role: 'ruler', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 51, admin: 8, econ: 9, diplo: 8, military: 4 },
      { name: 'Johannes Hevelius', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Liberal, age: 56, admin: 8, econ: 7, diplo: 7, military: 3 },
      { name: 'Constantin Ferber', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 46, admin: 7, econ: 9, diplo: 7, military: 3 },
      { name: 'Jakob von Bodeck', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 44, admin: 6, econ: 5, diplo: 5, military: 7 },
      { name: 'Arend Dickmann', role: 'admiral', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 45, admin: 6, econ: 6, diplo: 6, military: 7 },
    ],
  },
  // ---- 3 Additional Sovereign Republics / City-States (v3 -> 28 polities) ----
  {
    id: 25, key: 'lucca', name: 'Republic of Lucca', shortName: 'Lucca',
    color: '#9e7c5a', capitalHubName: 'Lucca', treasury: 1450, techLevel: 0,
    baseLiteracy: 0.50, popScale: 1.05,
    laws: [3, 2, 1, 2, 2, 2, 2], taxRate: 0.19, tariffLevel: 0.08,
    cabinet: [
      { name: 'Lorenzo Buonvisi', role: 'ruler', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 52, admin: 8, econ: 8, diplo: 8, military: 4 },
      { name: 'Alessandro Arnolfini', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Liberal, age: 47, admin: 7, econ: 8, diplo: 8, military: 3 },
      { name: 'Niccolo Burlamacchi', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 44, admin: 7, econ: 9, diplo: 7, military: 3 },
      { name: 'Francesco Orsetti', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 46, admin: 5, econ: 5, diplo: 5, military: 6 },
      { name: 'Giulio Santini', role: 'admiral', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 41, admin: 5, econ: 6, diplo: 6, military: 5 },
    ],
  },
  {
    id: 26, key: 'geneva', name: 'Republic of Geneva', shortName: 'Geneva',
    color: '#735a7e', capitalHubName: 'Geneva', treasury: 1850, techLevel: 0,
    baseLiteracy: 0.58, popScale: 1.15,
    laws: [3, 2, 2, 3, 2, 3, 2], taxRate: 0.18, tariffLevel: 0.06,
    cabinet: [
      { name: 'Jean-Robert Chouet', role: 'ruler', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Republican, age: 45, admin: 8, econ: 8, diplo: 9, military: 4 },
      { name: 'Michel Turrettini', role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Liberal, age: 48, admin: 8, econ: 7, diplo: 9, military: 3 },
      { name: 'Ami Lullin', role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 43, admin: 8, econ: 9, diplo: 7, military: 3 },
      { name: 'Jacques Pictet', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 49, admin: 6, econ: 5, diplo: 6, military: 6 },
      { name: 'Louis Tronchin', role: 'admiral', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Reformist, age: 41, admin: 6, econ: 6, diplo: 7, military: 4 },
    ],
  },
  {
    id: 27, key: 'malta', name: 'Knights of Malta', shortName: 'Malta',
    color: '#8e3b3e', capitalHubName: 'Malta', treasury: 1550, techLevel: 0,
    baseLiteracy: 0.44, popScale: 1.00,
    laws: [1, 0, 1, 2, 1, 2, 2], taxRate: 0.20, tariffLevel: 0.10,
    cabinet: [
      { name: 'Nicolas Cotoner', role: 'ruler', igId: IgId.ArmedForces, ideologyId: IdeologyId.Traditionalist, age: 59, admin: 8, econ: 7, diplo: 8, military: 9 },
      { name: 'Gregorio Carafa', role: 'chancellor', igId: IgId.Traditionalists, ideologyId: IdeologyId.Militarist, age: 52, admin: 7, econ: 6, diplo: 8, military: 7 },
      { name: 'Ramon Perellos', role: 'treasurer', igId: IgId.PetiteBourgeoisie, ideologyId: IdeologyId.Mercantile, age: 47, admin: 7, econ: 8, diplo: 7, military: 5 },
      { name: 'Adrien de Wignacourt', role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 49, admin: 6, econ: 5, diplo: 6, military: 8 },
      { name: 'Paul de la Valette', role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 43, admin: 6, econ: 6, diplo: 7, military: 9 },
    ],
  },
  ...buildAsiaCountrySeeds(28, 1667),
  ...buildWorldCountrySeeds(28 + ASIA_POLITIES.length, 1667),
] as const;

export const COUNTRY_BY_KEY: Record<string, CountrySeed> = Object.fromEntries(
  COUNTRIES_1667.map((c) => [c.key, c]),
);

/**
 * Physical 1667 building endowments keyed by exact v2 state hub name.
 * These are the SOLE reason historical trade republics, free cities, & capitals start richer.
 */
export interface StateEndowmentSeed {
  readonly literacy?: number;
  readonly popMult?: number;
  readonly buildings: readonly BuildingSeed[];
}

export const STATE_ENDOWMENTS_1667: Readonly<Record<string, StateEndowmentSeed>> = {
  // ---- Maritime Trade Republics & Sovereign Free Cities ----
  'Venice': {
    literacy: 0.58, popMult: 1.65,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 4 },
      { buildingId: BuildingId.BankExchange, level: 4 },
      { buildingId: BuildingId.TradeCompany, level: 4 },
      { buildingId: BuildingId.UrbanMarket, level: 4 },
      { buildingId: BuildingId.PrecisionGuild, level: 3 },
      { buildingId: BuildingId.TextileMill, level: 2 },
      { buildingId: BuildingId.PaperMill, level: 2 },
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.CanalLock, level: 2 },
      { buildingId: BuildingId.PressHospital, level: 2 },
      { buildingId: BuildingId.RoadDepot, level: 2 },
      { buildingId: BuildingId.Barracks, level: 2 },
    ],
  },
  'Genoa': {
    literacy: 0.56, popMult: 1.50,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 4 },
      { buildingId: BuildingId.BankExchange, level: 4 },
      { buildingId: BuildingId.TradeCompany, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.PrecisionGuild, level: 2 },
      { buildingId: BuildingId.TextileMill, level: 2 },
      { buildingId: BuildingId.PaperMill, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.RoadDepot, level: 2 },
      { buildingId: BuildingId.Barracks, level: 1 },
    ],
  },
  'Ragusa': {
    literacy: 0.56, popMult: 1.35,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.BankExchange, level: 2 },
      { buildingId: BuildingId.TradeCompany, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.PrecisionGuild, level: 2 },
      { buildingId: BuildingId.University, level: 1 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.RoadDepot, level: 1 },
    ],
  },
  'Hamburg': {
    literacy: 0.60, popMult: 1.65,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 4 },
      { buildingId: BuildingId.BankExchange, level: 4 },
      { buildingId: BuildingId.TradeCompany, level: 4 },
      { buildingId: BuildingId.UrbanMarket, level: 4 },
      { buildingId: BuildingId.Sawmill, level: 2 },
      { buildingId: BuildingId.PressHospital, level: 2 },
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.RoadDepot, level: 2 },
    ],
  },
  'Lübeck': {
    literacy: 0.56, popMult: 1.45,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 4 },
      { buildingId: BuildingId.BankExchange, level: 3 },
      { buildingId: BuildingId.TradeCompany, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.PressHospital, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.RoadDepot, level: 2 },
    ],
  },
  'Frankfurt': {
    literacy: 0.56, popMult: 1.50,
    buildings: [
      { buildingId: BuildingId.BankExchange, level: 4 },
      { buildingId: BuildingId.TradeCompany, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.PaperMill, level: 2 },
      { buildingId: BuildingId.PressHospital, level: 2 },
      { buildingId: BuildingId.PrecisionGuild, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.RoadDepot, level: 3 },
    ],
  },
  'Danzig': {
    literacy: 0.54, popMult: 1.45,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 4 },
      { buildingId: BuildingId.BankExchange, level: 2 },
      { buildingId: BuildingId.TradeCompany, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.CanalLock, level: 1 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.RoadDepot, level: 2 },
    ],
  },
  'Holland': {
    literacy: 0.64, popMult: 1.90,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 5 },
      { buildingId: BuildingId.Warehouse, level: 5 },
      { buildingId: BuildingId.BankExchange, level: 4 },
      { buildingId: BuildingId.TradeCompany, level: 4 },
      { buildingId: BuildingId.UrbanMarket, level: 4 },
      { buildingId: BuildingId.CanalLock, level: 3 },
      { buildingId: BuildingId.Sawmill, level: 3 },
      { buildingId: BuildingId.TextileMill, level: 3 },
      { buildingId: BuildingId.PaperMill, level: 3 },
      { buildingId: BuildingId.PrecisionGuild, level: 2 },
      { buildingId: BuildingId.University, level: 3 },
      { buildingId: BuildingId.PressHospital, level: 3 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.RoadDepot, level: 2 },
      { buildingId: BuildingId.Barracks, level: 2 },
    ],
  },
  'Home Counties': {
    literacy: 0.56, popMult: 1.85,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 4 },
      { buildingId: BuildingId.BankExchange, level: 4 },
      { buildingId: BuildingId.TradeCompany, level: 4 },
      { buildingId: BuildingId.UrbanMarket, level: 4 },
      { buildingId: BuildingId.TextileMill, level: 3 },
      { buildingId: BuildingId.ToolWorkshop, level: 2 },
      { buildingId: BuildingId.ArmsFoundry, level: 2 },
      { buildingId: BuildingId.PaperMill, level: 2 },
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.PressHospital, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 3 },
      { buildingId: BuildingId.RoadDepot, level: 3 },
      { buildingId: BuildingId.Barracks, level: 2 },
    ],
  },
  'Provence': {
    literacy: 0.46, popMult: 1.40,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.BankExchange, level: 2 },
      { buildingId: BuildingId.TradeCompany, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.TextileMill, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.CanalLock, level: 1 },
      { buildingId: BuildingId.RoadDepot, level: 2 },
    ],
  },
  'Tuscany': {
    literacy: 0.52, popMult: 1.45,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.BankExchange, level: 3 },
      { buildingId: BuildingId.TradeCompany, level: 2 },
      { buildingId: BuildingId.PrecisionGuild, level: 3 },
      { buildingId: BuildingId.TextileMill, level: 3 },
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.PaperMill, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
    ],
  },
  'Brabant': {
    literacy: 0.52, popMult: 1.55,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.BankExchange, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 4 },
      { buildingId: BuildingId.TextileMill, level: 3 },
      { buildingId: BuildingId.PrecisionGuild, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
    ],
  },
  'Flanders': {
    literacy: 0.48, popMult: 1.45,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 2 },
      { buildingId: BuildingId.Warehouse, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.TextileMill, level: 3 },
    ],
  },
  'Geneva': {
    literacy: 0.60, popMult: 1.35,
    buildings: [
      { buildingId: BuildingId.BankExchange, level: 4 },
      { buildingId: BuildingId.PrecisionGuild, level: 3 },
      { buildingId: BuildingId.University, level: 3 },
      { buildingId: BuildingId.PaperMill, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
    ],
  },
  'Lucca': {
    literacy: 0.52, popMult: 1.25,
    buildings: [
      { buildingId: BuildingId.TextileMill, level: 3 },
      { buildingId: BuildingId.PrecisionGuild, level: 2 },
      { buildingId: BuildingId.BankExchange, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
    ],
  },
  'Malta': {
    literacy: 0.44, popMult: 1.15,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.Barracks, level: 3 },
      { buildingId: BuildingId.ArmsFoundry, level: 1 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
      { buildingId: BuildingId.PressHospital, level: 2 },
    ],
  },
  'Basel & Bern': {
    literacy: 0.54, popMult: 1.25,
    buildings: [
      { buildingId: BuildingId.BankExchange, level: 2 },
      { buildingId: BuildingId.PaperMill, level: 2 },
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
    ],
  },
  'Franconia': {
    literacy: 0.48, popMult: 1.30,
    buildings: [
      { buildingId: BuildingId.ToolWorkshop, level: 3 },
      { buildingId: BuildingId.PrecisionGuild, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.BankExchange, level: 2 },
    ],
  },
  'Swabia': {
    literacy: 0.48, popMult: 1.30,
    buildings: [
      { buildingId: BuildingId.BankExchange, level: 3 },
      { buildingId: BuildingId.TextileMill, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
    ],
  },
  // ---- Major Political & Industrial Capitals ----
  'Île-de-France': {
    literacy: 0.48, popMult: 1.95,
    buildings: [
      { buildingId: BuildingId.UrbanMarket, level: 4 },
      { buildingId: BuildingId.BankExchange, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 6 },
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.PressHospital, level: 2 },
      { buildingId: BuildingId.PrecisionGuild, level: 3 },
      { buildingId: BuildingId.TextileMill, level: 2 },
      { buildingId: BuildingId.PaperMill, level: 2 },
      { buildingId: BuildingId.RoadDepot, level: 3 },
      { buildingId: BuildingId.Barracks, level: 3 },
    ],
  },
  'Lyonnais': {
    literacy: 0.44, popMult: 1.35,
    buildings: [
      { buildingId: BuildingId.TextileMill, level: 3 },
      { buildingId: BuildingId.PrecisionGuild, level: 2 },
      { buildingId: BuildingId.BankExchange, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
    ],
  },
  'Lombardy': {
    literacy: 0.48, popMult: 1.55,
    buildings: [
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.BankExchange, level: 3 },
      { buildingId: BuildingId.TextileMill, level: 3 },
      { buildingId: BuildingId.ArmsFoundry, level: 2 },
      { buildingId: BuildingId.ToolWorkshop, level: 2 },
      { buildingId: BuildingId.CanalLock, level: 2 },
    ],
  },
  'Lazio': {
    literacy: 0.40, popMult: 1.35,
    buildings: [
      { buildingId: BuildingId.AdminCenter, level: 3 },
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
      { buildingId: BuildingId.PressHospital, level: 2 },
    ],
  },
  'Campania': {
    literacy: 0.34, popMult: 1.55,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.TextileMill, level: 2 },
    ],
  },
  'Thrace': {
    literacy: 0.32, popMult: 1.80,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 4 },
      { buildingId: BuildingId.AdminCenter, level: 3 },
      { buildingId: BuildingId.Barracks, level: 3 },
      { buildingId: BuildingId.ArmsFoundry, level: 2 },
      { buildingId: BuildingId.TextileMill, level: 2 },
    ],
  },
  'Lower Austria': {
    literacy: 0.38, popMult: 1.40,
    buildings: [
      { buildingId: BuildingId.AdminCenter, level: 3 },
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.Barracks, level: 3 },
      { buildingId: BuildingId.RoadDepot, level: 2 },
    ],
  },
  'Central Bohemia': {
    literacy: 0.40, popMult: 1.35,
    buildings: [
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.ToolWorkshop, level: 2 },
      { buildingId: BuildingId.TextileMill, level: 2 },
    ],
  },
  'Brandenburg': {
    literacy: 0.40, popMult: 1.25,
    buildings: [
      { buildingId: BuildingId.AdminCenter, level: 3 },
      { buildingId: BuildingId.Barracks, level: 3 },
      { buildingId: BuildingId.ArmsFoundry, level: 2 },
      { buildingId: BuildingId.RoadDepot, level: 2 },
    ],
  },
  'Svealand': {
    literacy: 0.46, popMult: 1.25,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.IronMine, level: 3 },
      { buildingId: BuildingId.SteelFoundry, level: 2 },
      { buildingId: BuildingId.ArmsFoundry, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
    ],
  },
  'Zealand': {
    literacy: 0.46, popMult: 1.30,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
    ],
  },
  'Lisbon': {
    literacy: 0.34, popMult: 1.35,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.TradeCompany, level: 2 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
    ],
  },
  'Western Andalusia': {
    literacy: 0.30, popMult: 1.35,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.TradeCompany, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
    ],
  },
  'New Castile': {
    literacy: 0.28, popMult: 1.35,
    buildings: [
      { buildingId: BuildingId.AdminCenter, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
      { buildingId: BuildingId.Barracks, level: 2 },
      { buildingId: BuildingId.RoadDepot, level: 2 },
    ],
  },
  'Catalonia': {
    literacy: 0.38, popMult: 1.30,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.TextileMill, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
    ],
  },
  'Mazovia': {
    literacy: 0.26, popMult: 1.25,
    buildings: [
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
      { buildingId: BuildingId.Barracks, level: 2 },
    ],
  },
  'Lesser Poland': {
    literacy: 0.34, popMult: 1.25,
    buildings: [
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
      { buildingId: BuildingId.CoalMine, level: 2 },
    ],
  },
  'Muscovy': {
    literacy: 0.18, popMult: 1.50,
    buildings: [
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
      { buildingId: BuildingId.Barracks, level: 3 },
      { buildingId: BuildingId.TimberCamp, level: 2 },
    ],
  },
  'Novgorod': {
    literacy: 0.22, popMult: 1.20,
    buildings: [
      { buildingId: BuildingId.Warehouse, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
      { buildingId: BuildingId.TimberCamp, level: 2 },
    ],
  },
  'Ruthenia': {
    literacy: 0.24, popMult: 1.30,
    buildings: [
      { buildingId: BuildingId.UrbanMarket, level: 2 },
      { buildingId: BuildingId.GrainFarm, level: 3 },
      { buildingId: BuildingId.Barracks, level: 2 },
    ],
  },
  'Saxony': {
    literacy: 0.44, popMult: 1.25,
    buildings: [
      { buildingId: BuildingId.TextileMill, level: 2 },
      { buildingId: BuildingId.ToolWorkshop, level: 2 },
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
    ],
  },
  'Upper Bavaria': {
    literacy: 0.36, popMult: 1.25,
    buildings: [
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
      { buildingId: BuildingId.Barracks, level: 2 },
    ],
  },
  'Piedmont': {
    literacy: 0.36, popMult: 1.25,
    buildings: [
      { buildingId: BuildingId.AdminCenter, level: 2 },
      { buildingId: BuildingId.Barracks, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
    ],
  },
  'Zürich': {
    literacy: 0.54, popMult: 1.25,
    buildings: [
      { buildingId: BuildingId.BankExchange, level: 2 },
      { buildingId: BuildingId.PrecisionGuild, level: 2 },
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
    ],
  },
  'Veneto': {
    literacy: 0.48, popMult: 1.20,
    buildings: [
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.GrainFarm, level: 2 },
    ],
  },
  'Romagna': {
    literacy: 0.46, popMult: 1.20,
    buildings: [
      { buildingId: BuildingId.University, level: 2 },
      { buildingId: BuildingId.TextileMill, level: 2 },
    ],
  },
  // ---- Major Asian Maritime Hubs & Entrepôts (verified against public/maps/asia-graph.json) ----
  'Canton': {
    literacy: 0.34, popMult: 1.55,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.TradeCompany, level: 2 },
      { buildingId: BuildingId.TextileMill, level: 2 },
    ],
  },
  'Tianjin': {
    literacy: 0.32, popMult: 1.35,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.CanalLock, level: 2 },
    ],
  },
  'Shanghai': {
    literacy: 0.36, popMult: 1.55,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.TextileMill, level: 2 },
    ],
  },
  'Ningbo': {
    literacy: 0.34, popMult: 1.35,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
    ],
  },
  'Edo': {
    literacy: 0.48, popMult: 1.65,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 4 },
      { buildingId: BuildingId.AdminCenter, level: 3 },
      { buildingId: BuildingId.PaperMill, level: 2 },
    ],
  },
  'Osaka': {
    literacy: 0.46, popMult: 1.50,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 4 },
      { buildingId: BuildingId.BankExchange, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
    ],
  },
  'Nagasaki': {
    literacy: 0.44, popMult: 1.30,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.TradeCompany, level: 2 },
    ],
  },
  'Surat': {
    literacy: 0.28, popMult: 1.45,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.TextileMill, level: 2 },
    ],
  },
  'Gujarat': {
    literacy: 0.26, popMult: 1.30,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 2 },
      { buildingId: BuildingId.TextileMill, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
    ],
  },
  'Bombay': {
    literacy: 0.28, popMult: 1.40,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.TradeCompany, level: 2 },
    ],
  },
  'Calcutta': {
    literacy: 0.30, popMult: 1.55,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.TextileMill, level: 3 },
    ],
  },
  'Bangkok': {
    literacy: 0.30, popMult: 1.35,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 3 },
      { buildingId: BuildingId.AdminCenter, level: 2 },
    ],
  },
  'Muscat': {
    literacy: 0.26, popMult: 1.25,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.TradeCompany, level: 2 },
    ],
  },
  'Batavia': {
    literacy: 0.28, popMult: 1.40,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 4 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.TradeCompany, level: 3 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
    ],
  },
  'Manila': {
    literacy: 0.30, popMult: 1.35,
    buildings: [
      { buildingId: BuildingId.PortDock, level: 3 },
      { buildingId: BuildingId.Warehouse, level: 3 },
      { buildingId: BuildingId.TradeCompany, level: 2 },
      { buildingId: BuildingId.UrbanMarket, level: 2 },
    ],
  },
};

export type _UnusedLawCategoryRef = LawCategoryId;
