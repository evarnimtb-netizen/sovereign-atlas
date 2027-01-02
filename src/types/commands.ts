export const enum CommandOpcode {
  Build = 1,
  Demolish = 2,
  SetPM = 3,
  SetTaxRate = 4,
  SetTariff = 5,
  AddTradeRoute = 6,
  CancelTradeRoute = 7,
  StartLawEnactment = 8,
  CancelLawEnactment = 9,
  SetIgGovernment = 10,
  AppointLeader = 11,
  HirePoolLeader = 12,
  ResolveEvent = 13,
  CreateAgreement = 14,
  BreakAgreement = 15,
  DeclareWar = 16,
  OfferPeace = 17,
  SetTheaterPosture = 18,
  SetSubsidy = 19,
  SetBudgetSliders = 20,
  SetPlayerCountry = 21,
  BatchSetBuildingPm = 22,
  SelectTech = 23,
  DiplomaticAction = 24,
  StartDiplomaticPlay = 25,
  BackDownPlay = 26,
  SupportPlaySide = 27,
  TriggerJournalDecision = 28,
  NationalizeBuilding = 29,
  PrivatizeBuilding = 30,
  ForeignInvestBuilding = 31,
  SetConsumptionTax = 32,
  SetBulkTariff = 33,
  DeclareBankruptcy = 34,
  SetMilitaryFactors = 35,
  SetAiAutomation = 36,
  SetBuildingLock = 37,
  SetRouteLock = 38,
  FundRivalWing = 39,
  SponsorPressOnIssue = 40,
  CallEarlyAssembly = 41,
  EnforceDisciplinePurge = 42,
  SetEnvoyTask = 43,
  SetGovernmentCoalition = 44,
  SetIgStance = 45,
  SetPartyStance = 46,
  SetActivistStance = 47,
  SetStateDecree = 48,
  SetFreePort = 49,
  SetInstitutionLevel = 50,
  SetTheaterMeta = 51,
  SetMobilization = 52,
  ResolveLawVote = 53,
  NegotiateLawIg = 54,
  ColonyFound = 55,
  ColonyPolicy = 56,
  ColonyInvest = 57,
  ColonyDispute = 58,
  CongressIntervene = 59,
  SetExportTariff = 60,
  SetBulkExportTariff = 61,
  CancelConstruction = 62,
  CreateDaughter = 63,
  SetDaughterTier = 64,
  AnnexDaughter = 65,
  GovAction = 66,
  CampFound = 67,
  CampMove = 68,
  CampUpgrade = 69,
  CampAction = 70,
  CampSettle = 71,
}

export const enum DiplomaticKind {
  TradePact = 0,
  CustomsUnion = 1,
  Alliance = 2,
  Embargo = 3,
  DefensivePact = 4,
}

export type SimCommand =
  | { op: CommandOpcode.Build; countryId: number; stateId: number; buildingId: number; levels: number }
  | { op: CommandOpcode.Demolish; countryId: number; stateId: number; buildingId: number; levels: number }
  | { op: CommandOpcode.SetPM; countryId: number; stateId: number; buildingId: number; pmIndex: 0 | 1 | 2 }
  | { op: CommandOpcode.SetTaxRate; countryId: number; rate: number }
  | { op: CommandOpcode.SetTariff; countryId: number; goodId: number; level: number }
  | { op: CommandOpcode.AddTradeRoute; fromCountryId: number; toCountryId: number; goodId: number; volume: number }
  | { op: CommandOpcode.CancelTradeRoute; routeId: number }
  | { op: CommandOpcode.StartLawEnactment; countryId: number; category: number; targetLaw: number }
  | { op: CommandOpcode.CancelLawEnactment; countryId: number }
  | { op: CommandOpcode.SetIgGovernment; countryId: number; igId: number; inGovernment: boolean }
  | { op: CommandOpcode.AppointLeader; countryId: number; role: number; leaderId: number }
  | { op: CommandOpcode.HirePoolLeader; countryId: number; leaderId: number }
  | { op: CommandOpcode.ResolveEvent; countryId: number; eventId: number; choiceIndex: number }
  | { op: CommandOpcode.CreateAgreement; countryA: number; countryB: number; kind: DiplomaticKind }
  | { op: CommandOpcode.BreakAgreement; countryA: number; countryB: number; kind: DiplomaticKind }
  | { op: CommandOpcode.DeclareWar; attackerId: number; defenderId: number; goalKind: number; goalStateId: number }
  | { op: CommandOpcode.OfferPeace; warId: number; fromCountryId: number; whitePeace: boolean }
  | { op: CommandOpcode.SetTheaterPosture; theaterId: number; countryId: number; posture: 0 | 1 | 2 }
  | { op: CommandOpcode.SetSubsidy; countryId: number; stateId: number; buildingId: number; enabled: boolean }
  | { op: CommandOpcode.SetBudgetSliders; countryId: number; adminScale: number; militaryScale: number; infraScale: number }
  | { op: CommandOpcode.SetPlayerCountry; countryId: number }
  | { op: CommandOpcode.BatchSetBuildingPm; countryId: number; buildingId: number; pm: 0 | 1 | 2 }
  | { op: CommandOpcode.SelectTech; countryId: number; techId: number }
  | {
      op: CommandOpcode.DiplomaticAction;
      actorCountryId: number;
      targetCountryId: number;
      /** 0=improve, 1=harm, 2=rival, 3=unrival, 4=ally, 5=defensive, 6=guarantee */
      actionKind: 0 | 1 | 2 | 3 | 4 | 5 | 6;
    }
  | { op: CommandOpcode.StartDiplomaticPlay; initiator: number; target: number; goalKind: number; goalStateId: number }
  | { op: CommandOpcode.BackDownPlay; playId: number; countryId: number }
  | { op: CommandOpcode.SupportPlaySide; playId: number; countryId: number; side: 1 | 2 }
  | { op: CommandOpcode.TriggerJournalDecision; countryId: number; templateId: number; choiceIdx: number }
  | { op: CommandOpcode.NationalizeBuilding; countryId: number; stateId: number; buildingId: number }
  | { op: CommandOpcode.PrivatizeBuilding; countryId: number; stateId: number; buildingId: number }
  | { op: CommandOpcode.ForeignInvestBuilding; countryId: number; stateId: number; buildingId: number; levels?: number }
  | { op: CommandOpcode.SetConsumptionTax; countryId: number; goodId: number; rate: number }
  | { op: CommandOpcode.SetBulkTariff; countryId: number; category: number; level: number }
  | { op: CommandOpcode.SetExportTariff; countryId: number; goodId: number; level: number }
  | { op: CommandOpcode.SetBulkExportTariff; countryId: number; category: number; level: number }
  | { op: CommandOpcode.DeclareBankruptcy; countryId: number }
  | { op: CommandOpcode.SetMilitaryFactors; countryId: number; manpower: number; quality: number; supply: number }
  | { op: CommandOpcode.SetAiAutomation; countryId: number; mask: number }
  | { op: CommandOpcode.SetBuildingLock; countryId: number; stateId: number; buildingId: number; locked: boolean }
  | { op: CommandOpcode.SetRouteLock; countryId: number; routeId: number; locked: boolean }
  | { op: CommandOpcode.FundRivalWing; countryId: number; wingId: number; amount: number }
  | { op: CommandOpcode.SponsorPressOnIssue; countryId: number; axis: number; pole: -1 | 1 }
  | { op: CommandOpcode.CallEarlyAssembly; countryId: number; partyId: number }
  | { op: CommandOpcode.EnforceDisciplinePurge; countryId: number; wingId: number }
  | { op: CommandOpcode.SetEnvoyTask; countryId: number; slot: number; taskMode: number }
  | { op: CommandOpcode.SetGovernmentCoalition; countryId: number; coalitionMask: number }
  | { op: CommandOpcode.SetIgStance; countryId: number; igId: number; stance: -1 | 0 | 1 }
  | { op: CommandOpcode.SetPartyStance; countryId: number; partyId: number; stance: -1 | 0 | 1 }
  | { op: CommandOpcode.SetActivistStance; countryId: number; movementId: number; stance: -1 | 0 | 1 }
  | { op: CommandOpcode.SetStateDecree; countryId: number; stateId: number; decreeId: number }
  | { op: CommandOpcode.SetFreePort; countryId: number; stateId: number; enabled: boolean }
  | { op: CommandOpcode.SetInstitutionLevel; countryId: number; instId: number; level: number }
  | { op: CommandOpcode.SetTheaterMeta; theaterId: number; priority: number; generalIdx: number }
  | { op: CommandOpcode.SetMobilization; countryId: number; enabled: boolean }
  | { op: CommandOpcode.ResolveLawVote; countryId: number; voteId: number; choice: number }
  | { op: CommandOpcode.NegotiateLawIg; countryId: number; igId: number; action: 0 | 1 | 2 }
  | { op: CommandOpcode.ColonyFound; countryId: number; frontierId: number; policy: 0 | 1 | 2 }
  | { op: CommandOpcode.ColonyPolicy; countryId: number; colonyId: number; policy: 0 | 1 | 2 | 3 }
  | { op: CommandOpcode.ColonyInvest; countryId: number; colonyId: number; mode: 0 | 1 }
  | { op: CommandOpcode.ColonyDispute; countryId: number; targetCountryId: number; frontierId: number }
  | { op: CommandOpcode.CongressIntervene; countryId: number; playId: number; action: 0 | 1 | 2 | 3 }
  | { op: CommandOpcode.CancelConstruction; countryId: number; stateId: number; buildingId: number; fromPrivate?: boolean }
  | { op: CommandOpcode.CreateDaughter; countryId: number; tier: 0 | 1 | 2 | 3; stateId: number; autoCluster?: boolean }
  | { op: CommandOpcode.SetDaughterTier; countryId: number; childId: number; tier: 0 | 1 | 2 | 3 | 4 }
  | { op: CommandOpcode.AnnexDaughter; countryId: number; childId: number }
  | { op: CommandOpcode.GovAction; countryId: number; actionKind: number; param: number; value?: number }
  | { op: CommandOpcode.CampFound; countryId: number; archetype: number; hostStateId: number; mode?: number }
  | { op: CommandOpcode.CampMove; countryId: number; targetStateId: number; travelMode: number }
  | { op: CommandOpcode.CampUpgrade; countryId: number; moduleId: number; delta?: number }
  | { op: CommandOpcode.CampAction; countryId: number; actionCode: number; targetId: number; extra?: number }
  | { op: CommandOpcode.CampSettle; countryId: number; targetStateId: number; conquest?: boolean };

/** Binary command buffer layout: 16 bytes per command (Int32 + Int32 + Int32 + Float32). */
export const CMD_STRIDE_BYTES = 16 as const;
