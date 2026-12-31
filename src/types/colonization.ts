export interface ColonialGoodYield {
  goodId: number;
  baseYield: number;
  priceRatio: number;
}

export interface ColonyStakeView {
  id: number;
  countryId: number;
  isMine: boolean;
  tier: number;
  tierName: string;
  share: number;
  policy: number;
  policyName: string;
  progress: number;
  resistance: number;
  autonomy: number;
  investBoost: number;
  deliveryEff: number;
  foundedWeek: number;
}

export interface ColonialFrontierView {
  id: number;
  key: string;
  name: string;
  zone: number;
  capacity: number;
  usedShare: number;
  tensionPct: number;
  climateSeverity: number;
  baseDistance: number;
  baseResistance: number;
  foundCost: number;
  canFound: boolean;
  blockReason: string;
  goods: ColonialGoodYield[];
  stakes: ColonyStakeView[];
}

export interface ColonizationView {
  countryId: number;
  isCoastal: boolean;
  hasCoastalPact: boolean;
  portLevels: number;
  tradeCoLevels: number;
  accessEff: number;
  blockadePenalty: number;
  colonialLaw: number;
  instLevel: number;
  softCap: number;
  hardCap: number;
  activeCount: number;
  weeklyUpkeep: number;
  treasury: number;
  techFlags: {
    chem: boolean;
    steam: boolean;
    telegraph: boolean;
    bureau: boolean;
  };
  frontiers: ColonialFrontierView[];
}
