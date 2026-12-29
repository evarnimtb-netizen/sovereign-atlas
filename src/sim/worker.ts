/// <reference lib="webworker" />
import { SimWasmBridge } from './wasmBridge.ts';
import type { MapMode, ParadoxMapMode, SimSpeed } from '../types/sim.ts';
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

function post(msg: WorkerOutboundMessage, transfer: Transferable[] = []): void {
  self.postMessage(msg, transfer);
}

function collectTransfers(bufs: MapModeBuffers): Transferable[] {
  const list: Transferable[] = [
    bufs.stateOwners.buffer,
    bufs.stateMetric.buffer,
    bufs.activeArcs.buffer,
  ];
  if (bufs.railEdges) {
    list.push(bufs.railEdges.buffer);
  }
  if (bufs.stateDevelopment) {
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
  const mapBuffers = bridge.buildMapModeBuffers(currentMode);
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
        break;
      }
      case 'set_envoy_task': {
        if (!bridge) return;
        bridge.setEnvoyTask(msg.countryId, msg.slot, msg.taskMode);
        pushTick(true);
        break;
      }
      case 'set_government_coalition': {
        if (!bridge) return;
        bridge.setGovernmentCoalition(msg.countryId, msg.coalitionMask);
        pushTick(true);
        break;
      }
      case 'set_ig_stance': {
        if (!bridge) return;
        bridge.setIgStance(msg.countryId, msg.igId, msg.stance);
        pushTick(true);
        break;
      }
      case 'set_party_stance': {
        if (!bridge) return;
        bridge.setPartyStance(msg.countryId, msg.partyId, msg.stance);
        pushTick(true);
        break;
      }
      case 'set_activist_stance': {
        if (!bridge) return;
        bridge.setActivistStance(msg.countryId, msg.movementId, msg.stance);
        pushTick(true);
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
        post({ type: 'state_inspector', data: bridge.getStateInspector(msg.stateId) });
        break;
      }
      case 'request_country_profile': {
        if (!bridge) return;
        post({ type: 'country_profile', data: bridge.getCountryProfile(msg.countryId) });
        break;
      }
      case 'request_market': {
        if (!bridge) return;
        post({ type: 'market_view', data: bridge.getMarket(msg.countryId) });
        break;
      }
      case 'request_politics': {
        if (!bridge) return;
        post({ type: 'politics_view', data: bridge.getPolitics(msg.countryId) });
        break;
      }
      case 'request_leaders': {
        if (!bridge) return;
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
        post({ type: 'war_room_view', data: bridge.getWarRoom() });
        break;
      }
      case 'requestTechTree': {
        if (!bridge) return;
        post({ type: 'techTreeView', data: bridge.getTechTree(msg.countryId) });
        break;
      }
      case 'requestJournal': {
        if (!bridge) return;
        post({ type: 'journalView', data: bridge.getJournal(msg.countryId) });
        break;
      }
      case 'requestDiplomacy': {
        if (!bridge) return;
        post({
          type: 'diplomacyView',
          data: bridge.getDiplomacy(msg.actorCountryId, msg.targetCountryId),
        });
        break;
      }
      case 'requestGoodDetail': {
        if (!bridge) return;
        post({
          type: 'goodDetailView',
          data: bridge.getGoodDetail(msg.countryId, msg.goodId),
        });
        break;
      }
      case 'requestLedger': {
        if (!bridge) return;
        post({ type: 'ledgerView', data: bridge.getLedger(bridge.getPlayerCountryId()) });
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
        const snapshot = bridge.getSnapshot(speed, paused);
        const mapBuffers = bridge.buildMapModeBuffers(currentMode);
        post(
          { type: 'loaded', clock: snapshot.clock, snapshot, mapBuffers },
          collectTransfers(mapBuffers),
        );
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
