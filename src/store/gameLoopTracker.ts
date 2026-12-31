import type {
  BrewingCrisisView,
  ConstructionQueueItemView,
  LedgerView,
  MarketView,
} from '../types/sim.ts';

export type MapVfxKind = 'build' | 'law' | 'tech' | 'milestone' | 'relief' | 'crisis';

export interface MapVfxEvent {
  stateId: number;
  kind: MapVfxKind;
  label: string;
}

export type ChronicleKind = 'milestone' | 'comeback' | 'law' | 'tech' | 'crisis' | 'year' | 'relief';

export interface ChronicleCard {
  id: number;
  kind: ChronicleKind;
  title: string;
  detail: string;
  badge: string;
  year: number;
  week: number;
  targetStateId?: number;
  targetDrawer?: 'market' | 'trade' | 'politics' | 'tech' | 'ledger' | 'journal';
  sfx?: 'build' | 'law' | 'tech' | 'milestone' | 'crisis';
  createdAtMs: number;
}

export interface CampaignMilestoneRecord {
  id: number;
  kind: 'overtake' | 'comeback' | 'law' | 'tech' | 'relief';
  year: number;
  title: string;
  detail: string;
}

export interface TrackerInput {
  nowMs: number;
  playerCountryId: number;
  year: number;
  totalWeeks: number;
  gdp: number;
  prestige: number;
  legitimacy: number;
  techLevel: number;
  laws: readonly number[];
  capitalStateId: number;
  constructionQueue: readonly ConstructionQueueItemView[];
  activeLawEnactment: { categoryId: number; optionId: number } | null;
  marketView: MarketView | null;
  brewingCrises: readonly BrewingCrisisView[];
  ledgerView: LedgerView | null;
  getBuildingName: (buildingId: number) => string;
  getStateName: (stateId: number) => string;
  getGoodName: (goodId: number) => string;
  getCountryName: (countryId: number) => string;
  getLawLabel: (categoryId: number, optionId: number) => string;
}

export interface TrackerOutput {
  vfx: MapVfxEvent[];
  cards: ChronicleCard[];
  milestones: CampaignMilestoneRecord[];
  playBuildSfx: boolean;
  playCrisisSfx: boolean;
}

interface PrevQueueEntry {
  stateId: number;
  buildingId: number;
  fromPrivate: boolean;
  progressPct: number;
}

const BUILD_SFX_COOLDOWN_MS = 1200;
const RELIEF_COOLDOWN_MS = 30000;
const CRISIS_SFX_COOLDOWN_MS = 6000;

export class GameplayLoopTracker {
  private seq = 1;
  private initialized = false;
  private playerCountryId = -1;
  private lastWeek = -1;
  private lastYear = -1;

  private prevQueue = new Map<string, PrevQueueEntry>();
  private prevLaws: number[] = [];
  private prevActiveEnactment: { categoryId: number; optionId: number } | null = null;
  private prevTechLevel = 0;

  private activeShortages = new Set<number>();
  private lastReliefMs = new Map<number, number>();
  private prevCrises = new Map<string, { stage: number; title: string; familyName: string }>();

  private prevGdpRank = -1;
  private prevPrestigeRank = -1;
  private prevMilRank = -1;

  // Annual scorecard accumulators
  private yearStartGdp = 0;
  private yearStartLegitimacy = 0;
  private yearStartGdpRank = -1;
  private yearBuildsDone = 0;
  private yearCrisesDefused = 0;

  // Cooldowns
  private lastBuildSfxMs = -99999;
  private lastCrisisSfxMs = -99999;

  reset(): void {
    this.initialized = false;
    this.playerCountryId = -1;
    this.lastWeek = -1;
    this.lastYear = -1;
    this.prevQueue.clear();
    this.prevLaws = [];
    this.prevActiveEnactment = null;
    this.prevTechLevel = 0;
    this.activeShortages.clear();
    this.lastReliefMs.clear();
    this.prevCrises.clear();
    this.prevGdpRank = -1;
    this.prevPrestigeRank = -1;
    this.prevMilRank = -1;
    this.yearStartGdp = 0;
    this.yearStartLegitimacy = 0;
    this.yearStartGdpRank = -1;
    this.yearBuildsDone = 0;
    this.yearCrisesDefused = 0;
    this.lastBuildSfxMs = -99999;
    this.lastCrisisSfxMs = -99999;
  }

  private nextId(): number {
    return this.seq++;
  }

  private queueKey(q: ConstructionQueueItemView): string {
    return `${q.stateId}:${q.buildingId}:${q.fromPrivate ? 1 : 0}`;
  }

  private syncRanks(ledger: LedgerView | null, playerId: number): {
    gdpRank: number;
    prestigeRank: number;
    milRank: number;
    gdpSorted: LedgerView['countries'] | null;
    prestigeSorted: LedgerView['countries'] | null;
  } {
    if (!ledger || ledger.countries.length < 2) {
      return {
        gdpRank: this.prevGdpRank,
        prestigeRank: this.prevPrestigeRank,
        milRank: this.prevMilRank,
        gdpSorted: null,
        prestigeSorted: null,
      };
    }

    const gdpSorted = ledger.countries.slice().sort((a, b) => b.gdp - a.gdp);
    const prestigeSorted = ledger.countries.slice().sort((a, b) => b.prestige - a.prestige);
    const milSorted = ledger.countries.slice().sort((a, b) => b.militaryPower - a.militaryPower);

    const gIdx = gdpSorted.findIndex((c) => c.countryId === playerId);
    const pIdx = prestigeSorted.findIndex((c) => c.countryId === playerId);
    const mIdx = milSorted.findIndex((c) => c.countryId === playerId);

    const gdpRank = gIdx >= 0 ? gIdx + 1 : -1;
    const prestigeRank = pIdx >= 0 ? pIdx + 1 : -1;
    const milRank = mIdx >= 0 ? mIdx + 1 : -1;

    return {
      gdpRank,
      prestigeRank,
      milRank,
      gdpSorted,
      prestigeSorted,
    };
  }

  update(input: TrackerInput): TrackerOutput {
    const out: TrackerOutput = {
      vfx: [],
      cards: [],
      milestones: [],
      playBuildSfx: false,
      playCrisisSfx: false,
    };

    const deltaWeeks = input.totalWeeks - this.lastWeek;
    const resetNeeded =
      !this.initialized ||
      this.playerCountryId !== input.playerCountryId ||
      deltaWeeks < 0 ||
      deltaWeeks > 12;

    if (resetNeeded) {
      this.reset();
      this.initialized = true;
      this.playerCountryId = input.playerCountryId;
      this.lastWeek = input.totalWeeks;
      this.lastYear = input.year;
      this.prevLaws = input.laws.slice();
      this.prevActiveEnactment = input.activeLawEnactment
        ? { ...input.activeLawEnactment }
        : null;
      this.prevTechLevel = input.techLevel;
      this.yearStartGdp = input.gdp;
      this.yearStartLegitimacy = input.legitimacy;

      for (const q of input.constructionQueue) {
        this.prevQueue.set(this.queueKey(q), {
          stateId: q.stateId,
          buildingId: q.buildingId,
          fromPrivate: q.fromPrivate,
          progressPct: q.progressPct,
        });
      }
      if (input.marketView) {
        for (const g of input.marketView.goods) {
          if (g.basePrice > 0 && (g.price - g.basePrice) / g.basePrice >= 0.35) {
            this.activeShortages.add(g.goodId);
          }
        }
      }
      for (const bc of input.brewingCrises) {
        this.prevCrises.set(`${bc.family}:${bc.kind}`, {
          stage: bc.stage,
          title: bc.title,
          familyName: bc.familyName,
        });
      }
      const ranks = this.syncRanks(input.ledgerView, input.playerCountryId);
      this.prevGdpRank = ranks.gdpRank;
      this.prevPrestigeRank = ranks.prestigeRank;
      this.prevMilRank = ranks.milRank;
      this.yearStartGdpRank = ranks.gdpRank;
      return out;
    }

    if (deltaWeeks === 0) {
      // Still allow ledger ranks to initialize if ledger arrived asynchronously
      if (this.prevGdpRank < 0 && input.ledgerView) {
        const ranks = this.syncRanks(input.ledgerView, input.playerCountryId);
        this.prevGdpRank = ranks.gdpRank;
        this.prevPrestigeRank = ranks.prestigeRank;
        this.prevMilRank = ranks.milRank;
        if (this.yearStartGdpRank < 0) this.yearStartGdpRank = ranks.gdpRank;
      }
      return out;
    }

    // 1. Construction completions (disappeared from queue while near completion)
    const nextQueueMap = new Map<string, PrevQueueEntry>();
    for (const q of input.constructionQueue) {
      nextQueueMap.set(this.queueKey(q), {
        stateId: q.stateId,
        buildingId: q.buildingId,
        fromPrivate: q.fromPrivate,
        progressPct: q.progressPct,
      });
    }

    let completedCount = 0;
    for (const [k, prev] of this.prevQueue) {
      if (!nextQueueMap.has(k) && prev.progressPct >= 0.52) {
        completedCount += 1;
        this.yearBuildsDone += 1;
        if (out.vfx.length < 6) {
          const bName = input.getBuildingName(prev.buildingId);
          out.vfx.push({
            stateId: prev.stateId,
            kind: 'build',
            label: `+1 ${bName}`,
          });
        }
      }
    }
    this.prevQueue = nextQueueMap;
    if (completedCount > 0 && input.nowMs - this.lastBuildSfxMs >= BUILD_SFX_COOLDOWN_MS) {
      out.playBuildSfx = true;
      this.lastBuildSfxMs = input.nowMs;
    }

    // 2. Law enactment completed
    for (let i = 0; i < input.laws.length; i++) {
      const nextOpt = input.laws[i];
      const prevOpt = this.prevLaws[i];
      if (prevOpt !== undefined && nextOpt !== prevOpt) {
        // Only celebrate as enacted law if it matches the active enactment or wasn't a bulk swap
        const isTrackedEnactment =
          this.prevActiveEnactment !== null &&
          this.prevActiveEnactment.categoryId === i &&
          this.prevActiveEnactment.optionId === nextOpt;
        if (isTrackedEnactment) {
          const lawLabel = input.getLawLabel(i, nextOpt);
          out.vfx.push({
            stateId: input.capitalStateId,
            kind: 'law',
            label: `Enacted: ${lawLabel}`,
          });
          out.cards.push({
            id: this.nextId(),
            kind: 'law',
            title: 'Law Enacted',
            detail: `${lawLabel} is now the law of the realm.`,
            badge: 'Reform',
            year: input.year,
            week: input.totalWeeks,
            targetStateId: input.capitalStateId,
            targetDrawer: 'politics',
            sfx: 'law',
            createdAtMs: input.nowMs,
          });
          out.milestones.push({
            id: this.nextId(),
            kind: 'law',
            year: input.year,
            title: `Enacted ${lawLabel}`,
            detail: 'Passed constitutional reform.',
          });
        }
      }
    }
    this.prevLaws = input.laws.slice();
    this.prevActiveEnactment = input.activeLawEnactment
      ? { ...input.activeLawEnactment }
      : null;

    // 3. Tech level unlocked
    if (input.techLevel > this.prevTechLevel) {
      out.vfx.push({
        stateId: input.capitalStateId,
        kind: 'tech',
        label: `Era Tech Lv.${input.techLevel}!`,
      });
      out.cards.push({
        id: this.nextId(),
        kind: 'tech',
        title: `Technology Level ${input.techLevel}`,
        detail: 'New production methods and capabilities are now unlocked.',
        badge: 'Breakthrough',
        year: input.year,
        week: input.totalWeeks,
        targetStateId: input.capitalStateId,
        targetDrawer: 'tech',
        sfx: 'tech',
        createdAtMs: input.nowMs,
      });
      out.milestones.push({
        id: this.nextId(),
        kind: 'tech',
        year: input.year,
        title: `Reached Tech Level ${input.techLevel}`,
        detail: 'Industrial & scientific breakthrough.',
      });
    }
    this.prevTechLevel = input.techLevel;

    // 4. Severe shortage relief (micro-comeback dopamine!)
    if (input.marketView) {
      for (const g of input.marketView.goods) {
        if (g.basePrice <= 0) continue;
        const delta = (g.price - g.basePrice) / g.basePrice;
        if (delta >= 0.35) {
          this.activeShortages.add(g.goodId);
        } else if (delta <= 0.14 && this.activeShortages.has(g.goodId)) {
          this.activeShortages.delete(g.goodId);
          const last = this.lastReliefMs.get(g.goodId) ?? -999999;
          if (input.nowMs - last >= RELIEF_COOLDOWN_MS) {
            this.lastReliefMs.set(g.goodId, input.nowMs);
            const gName = input.getGoodName(g.goodId);
            out.vfx.push({
              stateId: input.capitalStateId,
              kind: 'relief',
              label: `${gName} Stabilized!`,
            });
            out.cards.push({
              id: this.nextId(),
              kind: 'relief',
              title: `${gName} Supply Restored`,
              detail: `Price returned below +15% baseline — your supply chain caught up.`,
              badge: 'Relief',
              year: input.year,
              week: input.totalWeeks,
              targetDrawer: 'market',
              createdAtMs: input.nowMs,
            });
            out.milestones.push({
              id: this.nextId(),
              kind: 'relief',
              year: input.year,
              title: `${gName} Shortage Resolved`,
              detail: 'Domestic supply chain stabilized.',
            });
          }
        }
      }
    }

    // 5. Brewing Crises — Escalation warning & Comeback Momentum!
    const nextCrisesMap = new Map<string, { stage: number; title: string; familyName: string }>();
    for (const bc of input.brewingCrises) {
      const key = `${bc.family}:${bc.kind}`;
      nextCrisesMap.set(key, { stage: bc.stage, title: bc.title, familyName: bc.familyName });
      const prev = this.prevCrises.get(key);
      if (!prev || bc.stage > prev.stage) {
        out.vfx.push({
          stateId: input.capitalStateId,
          kind: 'crisis',
          label: bc.stage >= 3 ? `Climax: ${bc.title}` : `Crisis: ${bc.title}`,
        });
        out.cards.push({
          id: this.nextId(),
          kind: 'crisis',
          title: bc.stage >= 3 ? `Crisis Climax: ${bc.title}` : `Crisis Brewing: ${bc.title}`,
          detail: `${bc.familyName} — ${bc.variantLabel} (${bc.weeksLeft}w window).`,
          badge: `Stage ${bc.stage}`,
          year: input.year,
          week: input.totalWeeks,
          targetDrawer: 'journal',
          sfx: 'crisis',
          createdAtMs: input.nowMs,
        });
        if (input.nowMs - this.lastCrisisSfxMs >= CRISIS_SFX_COOLDOWN_MS) {
          out.playCrisisSfx = true;
          this.lastCrisisSfxMs = input.nowMs;
        }
      }
    }
    for (const [key, prev] of this.prevCrises) {
      if (!nextCrisesMap.has(key)) {
        this.yearCrisesDefused += 1;
        out.vfx.push({
          stateId: input.capitalStateId,
          kind: 'milestone',
          label: 'Crisis Defused!',
        });
        out.cards.push({
          id: this.nextId(),
          kind: 'comeback',
          title: `Comeback: ${prev.title}`,
          detail: `You weathered the ${prev.familyName} threat and regained momentum.`,
          badge: 'Comeback',
          year: input.year,
          week: input.totalWeeks,
          targetDrawer: 'journal',
          sfx: 'milestone',
          createdAtMs: input.nowMs,
        });
        out.milestones.push({
          id: this.nextId(),
          kind: 'comeback',
          year: input.year,
          title: `Overcame ${prev.title}`,
          detail: `${prev.familyName} crisis defused.`,
        });
      }
    }
    this.prevCrises = nextCrisesMap;

    // 6. Rival Overtake Milestones (strict upward rank transition)
    const ranks = this.syncRanks(input.ledgerView, input.playerCountryId);
    if (
      this.prevGdpRank > 1 &&
      ranks.gdpRank > 0 &&
      ranks.gdpRank < this.prevGdpRank &&
      ranks.gdpSorted
    ) {
      const passed = ranks.gdpSorted[ranks.gdpRank]; // immediately below player
      const passedName = passed ? input.getCountryName(passed.countryId) : 'a rival power';
      out.vfx.push({
        stateId: input.capitalStateId,
        kind: 'milestone',
        label: `GDP Rank #${ranks.gdpRank}!`,
      });
      out.cards.push({
        id: this.nextId(),
        kind: 'milestone',
        title: `Overtook ${passedName} in GDP`,
        detail: `Your economy climbed to #${ranks.gdpRank} in the world (was #${this.prevGdpRank}).`,
        badge: `GDP #${ranks.gdpRank}`,
        year: input.year,
        week: input.totalWeeks,
        targetDrawer: 'ledger',
        sfx: 'milestone',
        createdAtMs: input.nowMs,
      });
      out.milestones.push({
        id: this.nextId(),
        kind: 'overtake',
        year: input.year,
        title: `Passed ${passedName} in GDP (#${ranks.gdpRank})`,
        detail: `Climbed from #${this.prevGdpRank} to #${ranks.gdpRank}.`,
      });
    }
    if (
      this.prevPrestigeRank > 1 &&
      ranks.prestigeRank > 0 &&
      ranks.prestigeRank < this.prevPrestigeRank &&
      ranks.prestigeSorted
    ) {
      const passed = ranks.prestigeSorted[ranks.prestigeRank];
      const passedName = passed ? input.getCountryName(passed.countryId) : 'a rival power';
      out.cards.push({
        id: this.nextId(),
        kind: 'milestone',
        title: `Overtook ${passedName} in Prestige`,
        detail: `Your standing rose to #${ranks.prestigeRank} among nations (was #${this.prevPrestigeRank}).`,
        badge: `Prestige #${ranks.prestigeRank}`,
        year: input.year,
        week: input.totalWeeks,
        targetDrawer: 'ledger',
        sfx: 'milestone',
        createdAtMs: input.nowMs,
      });
      out.milestones.push({
        id: this.nextId(),
        kind: 'overtake',
        year: input.year,
        title: `Passed ${passedName} in Prestige (#${ranks.prestigeRank})`,
        detail: `Climbed from #${this.prevPrestigeRank} to #${ranks.prestigeRank}.`,
      });
    }
    if (ranks.gdpRank > 0) this.prevGdpRank = ranks.gdpRank;
    if (ranks.prestigeRank > 0) this.prevPrestigeRank = ranks.prestigeRank;
    if (ranks.milRank > 0) this.prevMilRank = ranks.milRank;

    // 7. Annual Scorecard ("One More Year" pulse)
    if (input.year > this.lastYear) {
      const finishedYear = this.lastYear;
      const gdpPct =
        this.yearStartGdp > 100
          ? ((input.gdp - this.yearStartGdp) / this.yearStartGdp) * 100
          : 0;
      const legitDelta = Math.round(input.legitimacy - this.yearStartLegitimacy);
      const rankDelta =
        this.yearStartGdpRank > 0 && ranks.gdpRank > 0
          ? this.yearStartGdpRank - ranks.gdpRank
          : 0;

      const parts: string[] = [
        `GDP ${gdpPct >= 0 ? '+' : ''}${gdpPct.toFixed(1)}%`,
        `Legit ${legitDelta >= 0 ? '+' : ''}${legitDelta}`,
      ];
      if (this.yearBuildsDone > 0) {
        parts.push(`${this.yearBuildsDone} built`);
      }
      if (this.yearCrisesDefused > 0) {
        parts.push(`${this.yearCrisesDefused} defused`);
      }
      if (rankDelta !== 0) {
        parts.push(`Rank ${rankDelta > 0 ? '↑' : '↓'}${Math.abs(rankDelta)}`);
      }

      out.cards.push({
        id: this.nextId(),
        kind: 'year',
        title: `${finishedYear} Year in Review`,
        detail: parts.join(' · '),
        badge: `${input.year}`,
        year: input.year,
        week: input.totalWeeks,
        targetDrawer: 'ledger',
        createdAtMs: input.nowMs,
      });

      this.yearStartGdp = input.gdp;
      this.yearStartLegitimacy = input.legitimacy;
      this.yearStartGdpRank = ranks.gdpRank;
      this.yearBuildsDone = 0;
      this.yearCrisesDefused = 0;
      this.lastYear = input.year;
    }

    this.lastWeek = input.totalWeeks;
    return out;
  }
}
