import { memo, useState } from 'react';
import {
  CAMP_ACTIONS,
  CAMP_ARCHETYPES,
  CAMP_MODULES,
  campModuleUpgradeCost,
} from '../data/campCatalog.ts';
import { CampActionCode, type CampView } from '../types/worldLife.ts';
import {
  flyToState,
  foundCamp,
  moveCamp,
  performCampAction,
  pushToast,
  settleCamp,
  upgradeCamp,
  useStoreSlice,
} from '../store/gameStore.ts';
import { UiIcon } from './icons/index.tsx';

export const CampPanel = memo(function CampPanel() {
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const camps = useStoreSlice((s) => s.camps);
  const selectedStateId = useStoreSlice((s) => s.selectedStateId);
  const graph = useStoreSlice((s) => s.graph);
  const [travelMode, setTravelMode] = useState<number>(0);

  const playerCamp: CampView | null =
    camps.find((c) => c.countryId === playerCountryId) ?? null;

  const selectedStateName =
    selectedStateId !== null
      ? (graph?.states[selectedStateId]?.name ?? `Province #${selectedStateId}`)
      : null;

  // Settled realm view: Sponsor a new expedition / mercenary camp cleanly!
  if (!playerCamp) {
    const sponsorTargetState = selectedStateId ?? 0;
    return (
      <div className="camp-root">
        <div className="camp-hero">
          <div className="camp-name">Landless Camps &amp; Expeditions</div>
          <div className="gov-action-desc">
            You currently govern a settled realm. Sponsor a mobile expedition, caravan, or free company
            operating out of <strong>{selectedStateName ?? 'your capital'}</strong> — or begin a Landless Camp
            campaign directly from the lobby.
          </div>
          {camps.length > 0 && (
            <div className="gov-pill-row">
              <span className="wl-pill is-info">
                {camps.length} active {camps.length === 1 ? 'camp' : 'camps'} roaming the globe
              </span>
            </div>
          )}
        </div>

        <div className="camp-section-title">
          <span>Sponsor a Camp</span>
        </div>

        <div className="camp-sponsor-grid">
          {CAMP_ARCHETYPES.map((arch) => (
            <div key={arch.id} className="gov-action-card">
              <div className="gov-action-head">
                <span className="gov-action-title">{arch.shortName}</span>
                <button
                  type="button"
                  className="wl-btn wl-btn-xs wl-btn-accent"
                  onClick={() => {
                    foundCamp(arch.id, sponsorTargetState, 1);
                    pushToast(`Sponsored ${arch.shortName}`);
                  }}
                >
                  Sponsor
                </button>
              </div>
              <div className="gov-action-desc">{arch.tagline}</div>
              <div className="gov-pill-row">
                <span className="wl-pill is-effect">{arch.startBonus}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const hostStateName =
    graph?.states[playerCamp.hostStateId]?.name ?? `Province #${playerCamp.hostStateId}`;
  const archMeta = CAMP_ARCHETYPES[playerCamp.archetype] ?? CAMP_ARCHETYPES[0];
  const canMoveToSelected =
    selectedStateId !== null && selectedStateId !== playerCamp.hostStateId;

  return (
    <div className="camp-root">
      {/* Glance: Identity, Location & 3 Core Meters */}
      <div className="camp-hero">
        <div className="camp-hero-head">
          <div>
            <div className="camp-name">{playerCamp.name}</div>
            <div className="gov-action-desc">
              Encamped at <strong>{hostStateName}</strong>
            </div>
          </div>
          <span
            className="camp-archetype-tag"
            style={{ borderColor: playerCamp.colorHex || archMeta.defaultColorHex }}
          >
            <UiIcon name="globe" size={12} />
            <span>{archMeta.shortName}</span>
          </span>
        </div>

        <div className="camp-meters-3">
          <div className="gov-meter-card">
            <div className="gov-meter-head">
              <span>Supply</span>
              <span className="num">{Math.round(playerCamp.provisions)}</span>
            </div>
            <div className="gov-meter-track">
              <div
                className={`gov-meter-fill ${playerCamp.provisions < 30 ? 'is-danger' : 'is-primary'}`}
                style={{ width: `${Math.max(0, Math.min(100, playerCamp.provisions))}%` }}
              />
            </div>
          </div>

          <div className="gov-meter-card">
            <div className="gov-meter-head">
              <span>Renown</span>
              <span className="num">{Math.round(playerCamp.renown)}</span>
            </div>
            <div className="gov-meter-track">
              <div
                className="gov-meter-fill is-warn"
                style={{ width: `${Math.max(0, Math.min(100, playerCamp.renown))}%` }}
              />
            </div>
          </div>

          <div className="gov-meter-card">
            <div className="gov-meter-head">
              <span>Morale</span>
              <span className="num">{Math.round(playerCamp.morale)}</span>
            </div>
            <div className="gov-meter-track">
              <div
                className={`gov-meter-fill ${playerCamp.morale < 35 ? 'is-danger' : 'is-info'}`}
                style={{ width: `${Math.max(0, Math.min(100, playerCamp.morale))}%` }}
              />
            </div>
          </div>
        </div>

        <div className="gov-pill-row">
          <button
            type="button"
            className="wl-btn wl-btn-xs"
            onClick={() => flyToState(playerCamp.hostStateId, 2.2)}
          >
            <UiIcon name="pin" size={12} />
            <span>Locate Camp</span>
          </button>
          <span className="wl-pill is-info">Moves: {playerCamp.totalMoves}</span>
          <span className="wl-pill is-cost">Contracts: {playerCamp.totalContractsWon}</span>
          {playerCamp.expeditionProgress > 0 && (
            <span className="wl-pill is-effect">
              Charted: {Math.round(playerCamp.expeditionProgress)}%
            </span>
          )}
        </div>

        {playerCamp.contractEmployer >= 0 && (
          <div className="gov-pill-row">
            <span className="wl-pill is-cost">
              Active Contract · £{Math.round(playerCamp.contractReward)} · {playerCamp.contractWeeksLeft} wk left
            </span>
          </div>
        )}
      </div>

      {/* Move Camp & Settle Down */}
      <div className="camp-move-box">
        <div className="gov-hero-top">
          <span className="camp-action-title">Relocate Camp</span>
          <div className="gov-pill-row">
            {([
              [0, 'March'],
              [1, 'Forced'],
              [2, 'Sea'],
            ] as const).map(([mode, lbl]) => (
              <button
                key={mode}
                type="button"
                className={`wl-chip-btn ${travelMode === mode ? 'is-active' : ''}`}
                onClick={() => setTravelMode(mode)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <div className="gov-action-desc">
          {selectedStateName
            ? `Selected destination: ${selectedStateName}`
            : 'Click any province on the 3D globe to choose a destination.'}
        </div>
        <div className="gov-pill-row">
          <button
            type="button"
            className="wl-btn wl-btn-xs wl-btn-accent"
            disabled={!canMoveToSelected}
            onClick={() => {
              if (selectedStateId === null) return;
              moveCamp(selectedStateId, travelMode);
              pushToast(`Camp marching toward ${selectedStateName}`);
            }}
          >
            Move Camp
          </button>
          <button
            type="button"
            className="wl-btn wl-btn-xs wl-btn-good"
            disabled={selectedStateId === null}
            onClick={() => {
              const target = selectedStateId ?? playerCamp.hostStateId;
              settleCamp(target, false);
              pushToast(`Settling realm at ${selectedStateName ?? hostStateName}`);
            }}
          >
            Settle Down
          </button>
          <button
            type="button"
            className="wl-btn wl-btn-xs wl-btn-warn"
            disabled={selectedStateId === null}
            onClick={() => {
              const target = selectedStateId ?? playerCamp.hostStateId;
              settleCamp(target, true);
              pushToast(`Claiming ${selectedStateName ?? hostStateName} by conquest!`);
            }}
          >
            Seize by Force
          </button>
        </div>
      </div>

      {/* Look: 6 Upgradeable Modules */}
      <div className="camp-section-title">
        <span>Camp Modules (0–5)</span>
      </div>
      <div className="camp-modules-grid">
        {CAMP_MODULES.map((mod) => {
          const level = playerCamp.modules[mod.id] ?? 0;
          const maxed = level >= mod.maxLevel;
          const nextCost = campModuleUpgradeCost(mod.id, level);
          const nextHint = maxed ? mod.levelEffects[4] : mod.levelEffects[Math.min(4, level)];
          return (
            <div key={mod.id} className="camp-module-card" title={nextHint}>
              <div className="gov-hero-top">
                <span className="camp-module-name">{mod.shortName}</span>
                <span className="num" style={{ fontSize: 11, fontWeight: 700 }}>
                  {level}/{mod.maxLevel}
                </span>
              </div>
              <div className="camp-pips" aria-label={`Level ${level} of ${mod.maxLevel}`}>
                {[0, 1, 2, 3, 4].map((p) => (
                  <span key={p} className={`camp-pip ${p < level ? 'is-filled' : ''}`} />
                ))}
              </div>
              <div className="camp-action-desc">{mod.summary}</div>
              <button
                type="button"
                className="wl-btn wl-btn-xs"
                disabled={maxed}
                onClick={() => {
                  upgradeCamp(mod.id, 1);
                  pushToast(`Upgraded ${mod.name} to Lv.${level + 1}`);
                }}
              >
                {maxed ? 'Maxed' : `Upgrade · £${nextCost}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Study: Camp Actions */}
      <div className="camp-section-title">
        <span>Camp Actions</span>
      </div>
      <div className="camp-actions-list">
        {CAMP_ACTIONS.map((act) => {
          if (act.code === CampActionCode.ClaimThroneRestore && playerCamp.archetype !== 2) {
            return null;
          }
          const isFavored = act.favoredArchetypes?.includes(playerCamp.archetype) ?? false;
          const target = selectedStateId ?? playerCamp.hostStateId;
          return (
            <div key={act.code} className="camp-action-row">
              <div className="camp-action-meta">
                <span className="camp-action-title">
                  {act.label}
                  {isFavored ? (
                    <span className="wl-pill is-effect" style={{ marginLeft: 6 }}>
                      Favored
                    </span>
                  ) : null}
                </span>
                <span className="camp-action-desc">{act.summary}</span>
                <div className="gov-pill-row" style={{ marginTop: 3 }}>
                  <span className="wl-pill is-cost">{act.costHint}</span>
                  {act.effectPills.slice(0, 2).map((eff) => (
                    <span key={eff} className="wl-pill is-effect">
                      {eff}
                    </span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className="wl-btn wl-btn-xs wl-btn-accent"
                onClick={() => {
                  performCampAction(act.code, target, 0);
                  pushToast(`${act.label} ordered`);
                }}
              >
                Go
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
});
