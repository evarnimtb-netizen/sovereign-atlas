/// <reference lib="webworker" />
import { SimWasmBridge } from './wasmBridge.ts';
import type { BookmarkId, LensKind, MapMode, ParadoxMapMode, SimSpeed } from '../types/sim.ts';
import type { MapModeBuffers, WorkerInboundMessage, WorkerOutboundMessage } from '../types/worker.ts';

declare const self: DedicatedWorkerGlobalScope;

const SPEED_INTERVAL_MS: Record<SimSpeed, number> = {
  0: Infinity,
  1: 900,
  2: 450,
  3: 240,
  5: 110,
};

let bridge: SimWasmBridge | null = null;
let currentMode: MapMode | ParadoxMapMode = 'political';
let speed: SimSpeed = 1;
let paused = true;
let lastPushTime = 0;
let tickTimer: ReturnType<typeof setTimeout> | null = null;
let rollingMsPerWeek = 0;
let lastInspectedStateId: number | null = null;
let lastInspectedCountryId: number | null = null;
let lastDiplomacyPair: { actor: number; target: number } | null = null;
let lastGoodDetail: { countryId: number; goodId: number } | null = null;
let lastBuildLens: { countryId: number; buildingId: number } | null = null;
let lastTradeLens: { countryId: number; goodId: number } | null = null;
let lastActiveLens: { lensKind: LensKind; buildingId?: number; goodId?: number } | null = null;
let hasRequestedMarket = false;
let hasRequestedPolitics = false;
let hasRequestedLeaders = false;
let hasRequestedWarRoom = false;
let hasRequestedTechTree = false;
let hasRequestedJournal = false;
let hasRequestedLedger = false;
let hasRequestedAutomation = false;
let hasRequestedColonization = false;
let hasRequestedDaughters = false;
let hasRequestedGovMechanics = false;
let hasRequestedCamps = false;
let hasRequestedWorldNews = false;

function resetViewGuards(preserveLens = false): void {
  lastInspectedStateId = null;
  lastInspectedCountryId = null;
  lastDiplomacyPair = null;
  lastGoodDetail = null;
  lastBuildLens = null;
  lastTradeLens = null;
  if (!preserveLens) {
    lastActiveLens = null;
  }
  hasRequestedMarket = false;
  hasRequestedPolitics = false;
  hasRequestedLeaders = false;
  hasRequestedWarRoom = false;
  hasRequestedTechTree = false;
  hasRequestedJournal = false;
  hasRequestedLedger = false;
  hasRequestedAutomation = false;
  hasRequestedColonization = false;
  hasRequestedDaughters = false;
  hasRequestedGovMechanics = false;
  hasRequestedCamps = false;
  hasRequestedWorldNews = false;
}

/** Synchronously refreshes open panel views immediately after a player command so UI updates in <10ms with zero setTimeout. */
function pushActiveViewsAfterCommand(hintStateId?: number): void {
  if (!bridge) return;
  const pc = bridge.getPlayerCountryId();
  const sid = hintStateId ?? lastInspectedStateId;
  if (sid !== null) {
    post({ type: 'state_inspector', data: bridge.getStateInspector(sid) });
  }
  if (hasRequestedPolitics) {
    post({ type: 'politics_view', data: bridge.getPolitics(pc) });
  }
  if (hasRequestedLeaders) {
    const res = bridge.getLeaders(pc);
    post({
      type: 'leaders_view',
      countryId: res.countryId,
      cabinet: res.cabinet,
      pool: res.pool,
    });
  }
  if (hasRequestedMarket) {
    post({ type: 'market_view', data: bridge.getMarket(pc) });
  }
  if (hasRequestedWarRoom) {
    post({ type: 'war_room_view', data: bridge.getWarRoom() });
  }
  if (hasRequestedTechTree) {
    post({ type: 'techTreeView', data: bridge.getTechTree(pc) });
  }
  if (hasRequestedJournal) {
    post({ type: 'journalView', data: bridge.getJournal(pc) });
  }
  if (hasRequestedLedger) {
    post({ type: 'ledgerView', data: bridge.getLedger(pc) });
  }
  if (hasRequestedAutomation) {
    post({ type: 'automationView', data: bridge.getAutomationJson(pc) });
  }
  if (hasRequestedColonization) {
    post({ type: 'colonizationView', data: bridge.getColonizationJson(pc) });
  }
  if (hasRequestedDaughters) {
    post({ type: 'daughtersView', data: bridge.getDaughtersJson(pc) });
  }
  if (hasRequestedGovMechanics) {
    post({ type: 'govMechanicsView', data: bridge.getGovMechanics(pc) });
  }
  if (hasRequestedCamps) {
    post({ type: 'campsView', data: bridge.getCamps() });
  }
  if (hasRequestedWorldNews) {
    post({ type: 'worldNewsView', data: bridge.getWorldNews(0) });
  }
  if (lastDiplomacyPair) {
    post({
      type: 'diplomacyView',
      data: bridge.getDiplomacy(lastDiplomacyPair.actor, lastDiplomacyPair.target),
    });
  }
  if (lastInspectedCountryId !== null) {
    post({ type: 'country_profile', data: bridge.getCountryProfile(lastInspectedCountryId) });
  }
  if (lastGoodDetail) {
    post({
      type: 'goodDetailView',
      data: bridge.getGoodDetail(lastGoodDetail.countryId, lastGoodDetail.goodId),
    });
  }
  if (lastBuildLens) {
    post({
      type: 'buildLensDetailsView',
      data: bridge.getBuildLensDetails(lastBuildLens.countryId, lastBuildLens.buildingId),
    });
  }
  if (lastTradeLens) {
    post({
      type: 'tradeLensDetailsView',
      data: bridge.getTradeLensDetails(lastTradeLens.countryId, lastTradeLens.goodId),
    });
  }
}

function post(msg: WorkerOutboundMessage, transfer: Transferable[] = []): void {
  self.postMessage(msg, transfer);
}

function collectTransfers(bufs: MapModeBuffers): Transferable[] {
  const list: Transferable[] = [];
  if (bufs.stateOwners.byteLength > 0) {
    list.push(bufs.stateOwners.buffer);
  }
  if (bufs.stateMetric.byteLength > 0) {
    list.push(bufs.stateMetric.buffer);
  }
  if (bufs.activeArcs.byteLength > 0) {
    list.push(bufs.activeArcs.buffer);
  }
  if (bufs.railEdges && bufs.railEdges.byteLength > 0) {
    list.push(bufs.railEdges.buffer);
  }
  if (bufs.stateDevelopment && bufs.stateDevelopment.byteLength > 0) {
    list.push(bufs.stateDevelopment.buffer);
  }
  return list;
}

function pushTick(force = false): void {
  if (!bridge) return;
  const now = performance.now();
  if (!force && now - lastPushTime < 100) {
    return;
  }
  lastPushTime = now;
  const snapshot = bridge.getSnapshot(speed, paused);
  const mapBuffers = bridge.buildMapModeBuffers(
    currentMode,
    force ? undefined : { skipUnchanged: true, year: snapshot.clock.year },
  );
  const payload = {
    type: 'tick',
    clock: snapshot.clock,
    snapshot,
    mapBuffers,
    railEdges: mapBuffers.railEdges,
    // Pure bridge.stepWeek() execution time (excludes setTimeout cadence / UI frame wait).
    msPerWeek: rollingMsPerWeek,
  } as WorkerOutboundMessage;
  post(payload, collectTransfers(mapBuffers));
}

function clearLoop(): void {
  if (tickTimer !== null) {
    clearTimeout(tickTimer);
    tickTimer = null;
  }
}

function scheduleNextTick(): void {
  clearLoop();
  if (paused || speed === 0 || !bridge) return;
  const interval = SPEED_INTERVAL_MS[speed] ?? 900;
  tickTimer = setTimeout(() => {
    if (!bridge || paused || speed === 0) return;
    const t0 = performance.now();
    bridge.stepWeek();
    const dt = performance.now() - t0;
    rollingMsPerWeek = rollingMsPerWeek === 0 ? dt : rollingMsPerWeek * 0.8 + dt * 0.2;
    pushTick(false);
    scheduleNextTick();
  }, interval);
}

self.onmessage = async (ev: MessageEvent<WorkerInboundMessage>) => {
  const msg = ev.data;
  try {
    switch (msg.type) {
      case 'init': {
        clearLoop();
        bridge = await SimWasmBridge.loadFromUrl(msg.payload.wasmUrl);
        bridge.initScenario(
          msg.payload.graph,
          msg.payload.playerCountryId,
          msg.payload.seed,
          msg.payload.bookmark ?? '1667',
        );
        paused = true;
        speed = 1;
        rollingMsPerWeek = 0;
        resetViewGuards(false);
        lastPushTime = performance.now();
        const snapshot = bridge.getSnapshot(speed, paused);
        const mapBuffers = bridge.buildMapModeBuffers(currentMode);
        post(
          {
            type: 'ready',
            clock: snapshot.clock,
            nStates: bridge.stateCount,
            nCountries: bridge.countryCount,
            snapshot,
            mapBuffers,
            railEdges: mapBuffers.railEdges,
          },
          collectTransfers(mapBuffers),
        );
        break;
      }
      case 'set_speed': {
        speed = msg.speed;
        paused = msg.paused || msg.speed === 0;
        if (paused) {
          clearLoop();
          pushTick(true);
        } else {
          pushTick(true);
          scheduleNextTick();
        }
        break;
      }
      case 'step_once': {
        if (!bridge) return;
        const t0 = performance.now();
        bridge.stepWeek();
        const dt = performance.now() - t0;
        rollingMsPerWeek = rollingMsPerWeek === 0 ? dt : rollingMsPerWeek * 0.8 + dt * 0.2;
        pushTick(true);
        break;
      }
      case 'command': {
        if (!bridge) return;
        bridge.dispatchCommand(msg.command);
        pushTick(true);
        const hintState =
          'stateId' in msg.command && typeof msg.command.stateId === 'number'
            ? msg.command.stateId
            : undefined;
        pushActiveViewsAfterCommand(hintState);
        break;
      }
      case 'set_envoy_task': {
        if (!bridge) return;
        bridge.setEnvoyTask(msg.countryId, msg.slot, msg.taskMode);
        pushTick(true);
        pushActiveViewsAfterCommand();
        break;
      }
      case 'set_government_coalition': {
        if (!bridge) return;
        bridge.setGovernmentCoalition(msg.countryId, msg.coalitionMask);
        pushTick(true);
        pushActiveViewsAfterCommand();
        break;
      }
      case 'set_ig_stance': {
        if (!bridge) return;
        bridge.setIgStance(msg.countryId, msg.igId, msg.stance);
        pushTick(true);
        pushActiveViewsAfterCommand();
        break;
      }
      case 'set_party_stance': {
        if (!bridge) return;
        bridge.setPartyStance(msg.countryId, msg.partyId, msg.stance);
        pushTick(true);
        pushActiveViewsAfterCommand();
        break;
      }
      case 'set_activist_stance': {
        if (!bridge) return;
        bridge.setActivistStance(msg.countryId, msg.movementId, msg.stance);
        pushTick(true);
        pushActiveViewsAfterCommand();
        break;
      }
      case 'set_state_decree': {
        if (!bridge) return;
        bridge.setStateDecree(msg.countryId, msg.stateId, msg.decreeId);
        pushTick(true);
        pushActiveViewsAfterCommand(msg.stateId);
        break;
      }
      case 'set_free_port': {
        if (!bridge) return;
        bridge.setFreePort(msg.countryId, msg.stateId, msg.enabled);
        pushTick(true);
        pushActiveViewsAfterCommand(msg.stateId);
        break;
      }
      case 'set_institution_level': {
        if (!bridge) return;
        bridge.setInstitutionLevel(msg.countryId, msg.instId, msg.level);
        pushTick(true);
        pushActiveViewsAfterCommand();
        break;
      }
      case 'set_theater_meta': {
        if (!bridge) return;
        bridge.setTheaterMeta(msg.theaterId, msg.priority, msg.generalIdx);
        pushTick(true);
        pushActiveViewsAfterCommand();
        break;
      }
      case 'set_map_mode': {
        currentMode = msg.mode;
        if (!bridge) return;
        pushTick(true);
        break;
      }
      case 'setLens': {
        if (!bridge) return;
        const pc = bridge.getPlayerCountryId();
        lastActiveLens =
          msg.lensKind === 'none'
            ? null
            : { lensKind: msg.lensKind, buildingId: msg.buildingId, goodId: msg.goodId };
        if (msg.lensKind === 'build') {
          const bid = msg.buildingId ?? 0;
          lastBuildLens = { countryId: pc, buildingId: bid };
          lastTradeLens = null;
          post({ type: 'buildLensDetailsView', data: bridge.getBuildLensDetails(pc, bid) });
        } else if (msg.lensKind === 'trade') {
          const gid = msg.goodId ?? -1;
          lastTradeLens = { countryId: pc, goodId: gid };
          lastBuildLens = null;
          hasRequestedMarket = true;
          post({ type: 'market_view', data: bridge.getMarket(pc) });
          post({ type: 'tradeLensDetailsView', data: bridge.getTradeLensDetails(pc, gid) });
        } else {
          lastBuildLens = null;
          lastTradeLens = null;
        }
        const lens = bridge.buildLensData(msg.lensKind, msg.buildingId, msg.goodId);
        post(
          {
            type: 'lensData',
            lensKind: lens.lensKind,
            buildingId: lens.buildingId,
            goodId: lens.goodId,
            scores: lens.scores,
            eligible: lens.eligible,
            min: lens.min,
            max: lens.max,
          },
          [lens.scores.buffer, lens.eligible.buffer],
        );
        break;
      }
      case 'inspect_state': {
        if (!bridge) return;
        lastInspectedStateId = msg.stateId;
        post({ type: 'state_inspector', data: bridge.getStateInspector(msg.stateId) });
        break;
      }
      case 'request_country_profile': {
        if (!bridge) return;
        lastInspectedCountryId = msg.countryId;
        post({ type: 'country_profile', data: bridge.getCountryProfile(msg.countryId) });
        break;
      }
      case 'request_market': {
        if (!bridge) return;
        hasRequestedMarket = true;
        post({ type: 'market_view', data: bridge.getMarket(msg.countryId) });
        break;
      }
      case 'request_politics': {
        if (!bridge) return;
        hasRequestedPolitics = true;
        post({ type: 'politics_view', data: bridge.getPolitics(msg.countryId) });
        break;
      }
      case 'request_leaders': {
        if (!bridge) return;
        if (msg.countryId === bridge.getPlayerCountryId()) {
          hasRequestedLeaders = true;
        }
        const res = bridge.getLeaders(msg.countryId);
        post({
          type: 'leaders_view',
          countryId: res.countryId,
          cabinet: res.cabinet,
          pool: res.pool,
        });
        break;
      }
      case 'request_war_room': {
        if (!bridge) return;
        hasRequestedWarRoom = true;
        post({ type: 'war_room_view', data: bridge.getWarRoom() });
        break;
      }
      case 'offer_peace_deal': {
        if (!bridge) return;
        const ok = bridge.offerPeaceDeal(msg.warId, msg.fromCountryId, msg.termFlags, msg.cededStates);
        if (ok) {
          pushTick(true);
          pushActiveViewsAfterCommand();
        }
        break;
      }
      case 'requestTechTree': {
        if (!bridge) return;
        hasRequestedTechTree = true;
        post({ type: 'techTreeView', data: bridge.getTechTree(msg.countryId) });
        break;
      }
      case 'requestJournal': {
        if (!bridge) return;
        hasRequestedJournal = true;
        post({ type: 'journalView', data: bridge.getJournal(msg.countryId) });
        break;
      }
      case 'requestDiplomacy': {
        if (!bridge) return;
        lastDiplomacyPair = { actor: msg.actorCountryId, target: msg.targetCountryId };
        post({
          type: 'diplomacyView',
          data: bridge.getDiplomacy(msg.actorCountryId, msg.targetCountryId),
        });
        break;
      }
      case 'requestGoodDetail': {
        if (!bridge) return;
        lastGoodDetail = { countryId: msg.countryId, goodId: msg.goodId };
        post({
          type: 'goodDetailView',
          data: bridge.getGoodDetail(msg.countryId, msg.goodId),
        });
        break;
      }
      case 'requestBuildLensDetails': {
        if (!bridge) return;
        lastBuildLens = { countryId: msg.countryId, buildingId: msg.buildingId };
        post({
          type: 'buildLensDetailsView',
          data: bridge.getBuildLensDetails(msg.countryId, msg.buildingId),
        });
        break;
      }
      case 'requestTradeLensDetails': {
        if (!bridge) return;
        lastTradeLens = { countryId: msg.countryId, goodId: msg.goodId };
        post({
          type: 'tradeLensDetailsView',
          data: bridge.getTradeLensDetails(msg.countryId, msg.goodId),
        });
        break;
      }
      case 'requestLedger': {
        if (!bridge) return;
        hasRequestedLedger = true;
        post({ type: 'ledgerView', data: bridge.getLedger(bridge.getPlayerCountryId()) });
        break;
      }
      case 'requestAutomation': {
        if (!bridge) return;
        hasRequestedAutomation = true;
        post({ type: 'automationView', data: bridge.getAutomationJson(bridge.getPlayerCountryId()) });
        break;
      }
      case 'requestColonization': {
        if (!bridge) return;
        hasRequestedColonization = true;
        post({ type: 'colonizationView', data: bridge.getColonizationJson(bridge.getPlayerCountryId()) });
        break;
      }
      case 'requestDaughters': {
        if (!bridge) return;
        hasRequestedDaughters = true;
        post({ type: 'daughtersView', data: bridge.getDaughtersJson(bridge.getPlayerCountryId()) });
        break;
      }
      case 'requestGovMechanics': {
        if (!bridge) return;
        hasRequestedGovMechanics = true;
        post({ type: 'govMechanicsView', data: bridge.getGovMechanics(msg.countryId) });
        break;
      }
      case 'requestCamps': {
        if (!bridge) return;
        hasRequestedCamps = true;
        post({ type: 'campsView', data: bridge.getCamps() });
        break;
      }
      case 'setCampName': {
        if (!bridge) return;
        bridge.setCampName(msg.countryId, msg.name);
        hasRequestedCamps = true;
        post({ type: 'campsView', data: bridge.getCamps() });
        break;
      }
      case 'requestWorldNews': {
        if (!bridge) return;
        hasRequestedWorldNews = true;
        const since = msg.sinceId ?? 0;
        post({ type: 'worldNewsView', data: bridge.getWorldNews(since), append: since > 0 });
        break;
      }
      case 'spawnDaughter': {
        if (!bridge) return;
        const childId = bridge.spawnDaughterCountry(
          msg.parentId,
          msg.tier,
          msg.stateIds,
          msg.customName,
        );
        if (childId < 0) {
          post({ type: 'error', message: 'Unable to charter daughter country with the selected states.' });
          return;
        }
        hasRequestedDaughters = true;
        const snapshot = bridge.getSnapshot(speed, paused);
        const mapBuffers = bridge.buildMapModeBuffers(currentMode);
        post(
          { type: 'tick', clock: snapshot.clock, snapshot, mapBuffers, railEdges: mapBuffers.railEdges },
          collectTransfers(mapBuffers),
        );
        post({ type: 'daughtersView', data: bridge.getDaughtersJson(bridge.getPlayerCountryId()) });
        pushActiveViewsAfterCommand();
        break;
      }
      case 'save': {
        if (!bridge) return;
        const data = bridge.save();
        post({ type: 'saved', data }, [data.buffer]);
        break;
      }
      case 'load': {
        if (!bridge) return;
        const ok = bridge.load(msg.data);
        if (!ok) {
          post({ type: 'error', message: 'Failed to load save buffer.' });
          return;
        }
        const activeLensSnapshot = lastActiveLens;
        resetViewGuards(false);
        const snapshot = bridge.getSnapshot(speed, paused);
        const mapBuffers = bridge.buildMapModeBuffers(currentMode);
        const loadedMsg = {
          type: 'loaded',
          clock: snapshot.clock,
          snapshot,
          mapBuffers,
          bookmark: bridge.getBookmark(),
          railEdges: mapBuffers.railEdges,
        } as WorkerOutboundMessage & { bookmark: BookmarkId; railEdges?: Float32Array };
        post(loadedMsg, collectTransfers(mapBuffers));
        pushActiveViewsAfterCommand();
        if (activeLensSnapshot && activeLensSnapshot.lensKind !== 'none') {
          lastActiveLens = activeLensSnapshot;
          const pc = bridge.getPlayerCountryId();
          if (activeLensSnapshot.lensKind === 'build') {
            const bid = activeLensSnapshot.buildingId ?? 0;
            lastBuildLens = { countryId: pc, buildingId: bid };
            post({ type: 'buildLensDetailsView', data: bridge.getBuildLensDetails(pc, bid) });
          } else if (activeLensSnapshot.lensKind === 'trade') {
            const gid = activeLensSnapshot.goodId ?? -1;
            lastTradeLens = { countryId: pc, goodId: gid };
            hasRequestedMarket = true;
            post({ type: 'market_view', data: bridge.getMarket(pc) });
            post({ type: 'tradeLensDetailsView', data: bridge.getTradeLensDetails(pc, gid) });
          }
          const lens = bridge.buildLensData(
            activeLensSnapshot.lensKind,
            activeLensSnapshot.buildingId,
            activeLensSnapshot.goodId,
          );
          post(
            {
              type: 'lensData',
              lensKind: lens.lensKind,
              buildingId: lens.buildingId,
              goodId: lens.goodId,
              scores: lens.scores,
              eligible: lens.eligible,
              min: lens.min,
              max: lens.max,
            },
            [lens.scores.buffer, lens.eligible.buffer],
          );
        }
        break;
      }
    }
  } catch (err) {
    post({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
