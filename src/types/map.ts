export type TerrainKind =
  | 'plains'
  | 'hills'
  | 'mountains'
  | 'marsh'
  | 'forest'
  | 'steppe';

export type EdgeKind = 'land' | 'river' | 'sea' | 'strait';

export type RiverName =
  | 'Rhine'
  | 'Danube'
  | 'Po'
  | 'Rhone'
  | 'Seine'
  | 'Thames'
  | 'Elbe'
  | 'Vistula'
  | 'Volga';

export interface StateResourceCaps {
  grainCap: number;
  woodCap: number;
  coalCap: number;
  ironCap: number;
  fiberCap: number;
  oilCap: number;
}

export interface StateNode {
  id: number;
  name: string;
  lon: number;
  lat: number;
  centroid3d: [number, number, number];
  areaKm2: number;
  terrain: TerrainKind;
  coastal: boolean;
  harborQuality: number;
  riverId: RiverName | null;
  resources: StateResourceCaps;
  initialCountryId: string;
  isCityState?: boolean;
  /** Tier-1 Location IDs grouped into this Tier-2 economic State. */
  locationIds?: number[];
}

export interface LocationNode {
  id: number;
  name: string;
  stateId: number;
  lon: number;
  lat: number;
  centroid3d: [number, number, number];
  areaKm2: number;
  terrain: TerrainKind;
  coastal: boolean;
  harborQuality: number;
  rgoGoodId: number;
  isCityState: boolean;
}

export interface EuropeLocationsData {
  version: number;
  locations: LocationNode[];
}

export interface GraphEdge {
  from: number;
  to: number;
  distanceKm: number;
  terrainMultiplier: number;
  kind: EdgeKind;
  label?: string;
}

export interface RiverPath {
  id: RiverName;
  coords: Array<[number, number]>;
}

export interface EuropeGraphData {
  version: number;
  states: StateNode[];
  edges: GraphEdge[];
  rivers: RiverPath[];
}
