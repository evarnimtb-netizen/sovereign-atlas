import { memo } from 'react';
import { BUILDINGS, type BuildingDef } from '../data/buildings.ts';
import { GOODS } from '../data/goods.ts';
import { LAW_GROUPS_16 } from '../data/laws.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import {
  flyToState,
  fmtCompact,
  openGoodDetail,
  setActiveDrawer,
  setLens,
  setSelectedState,
  toggleOutliner,
  useStoreSlice,
} from '../store/gameStore.ts';
import { BuildingIcon, GoodIcon, UiIcon } from './icons/index.tsx';
import { ThresholdBar } from './primitives/index.ts';

function findProducerBuilding(goodId: number, techLevel: number): BuildingDef | null {
  const direct = BUILDINGS.find(
    (b) => b.pms[0].techReq <= techLevel && b.pms[0].outputs.some((o) => o.goodId === goodId),
  );
  if (direct) return direct;
  return (
    BUILDINGS.find((b) =>
      b.pms.some((pm) => pm.techReq <= techLevel && pm.outputs.some((o) => o.goodId === goodId)),
    ) ?? null
  );
}

export const Outliner = memo(function Outliner() {
  const open = useStoreSlice((s) => s.outlinerOpen);
  if (!open) {
    return (
      <button
        type="button"
        className="outliner-collapsed-btn"
        onClick={toggleOutliner}
        title="Open Empire Outliner"
      >
        <span>Outliner</span>
      </button>
    );
  }
  return <OutlinerBody />;
});

const OutlinerBody = memo(function OutlinerBody() {
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const politics = useStoreSlice((s) => s.politicsView);
  const market = useStoreSlice((s) => s.marketView);
  const warRoom = useStoreSlice((s) => s.warRoomView);
  const journal = useStoreSlice((s) => s.journalView);
  const diplomacy = useStoreSlice((s) => s.diplomacyView);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const graph = useStoreSlice((s) => s.graph);
  const countries = getBookmarkCountries(bookmark);

  const techLevel = country?.techLevel ?? 0;
  const constructionQueue = country?.constructionQueue ?? [];
  const unlockedEnvoys = (country?.envoys ?? []).filter((e) => e.unlocked);
  const totalEnvoys = country?.envoyCount ?? (unlockedEnvoys.length > 0 ? unlockedEnvoys.length : 3);
  const activeEnvoys = unlockedEnvoys.filter((e) => e.taskMode > 0);

  const shortages = market
    ? market.goods
        .filter((g) => {
          const def = GOODS[g.goodId];
          if (def && (def.unlockTech ?? 0) > techLevel) return false;
          return g.basePrice > 0 && g.price > g.basePrice * 1.15;
        })
        .sort((a, b) => (b.price / b.basePrice) - (a.price / a.basePrice))
        .slice(0, 4)
    : [];

  const activeEnact = politics?.activeEnactment ?? country?.activeEnactment ?? null;
  const activeLawName = activeEnact
    ? LAW_GROUPS_16[activeEnact.category]?.options[activeEnact.targetLaw]?.name ?? 'Law'
    : null;

  return (
    <aside className="outliner" aria-label="Empire Outliner">
      <div className="outliner-header">
        <span className="outliner-title">Outliner</span>
        <button
          type="button"
          className="drawer-close outliner-close-btn"
          onClick={toggleOutliner}
          title="Collapse Outliner"
          aria-label="Close Outliner"
        >
          <UiIcon name="close" size={12} />
        </button>
      </div>

      <div className="outliner-body">
        {/* Empire-Wide Construction Queue */}
        <div className="outliner-section">
          <div className="section-label">
            <span className="outliner-sec-title">
              <span className="outliner-sec-icon">
                <UiIcon name="construction" size={14} />
              </span>
              <span>Construction</span>
            </span>
            <span className="num">{fmtCompact(country?.constructionPoints ?? 0)} pts</span>
          </div>
          {constructionQueue.length > 0 ? (
            <>
              {constructionQueue.slice(0, 4).map((item, idx) => {
                const stateLabel =
                  item.stateName ?? graph?.states[item.stateId]?.name ?? `Province #${item.stateId}`;
                const bName = BUILDINGS[item.buildingId]?.name ?? `Building #${item.buildingId}`;
                const pct = Math.max(0, Math.min(100, Math.round(item.progressPct * 100)));
                return (
                  <button
                    key={`${item.stateId}-${item.buildingId}-${idx}`}
                    type="button"
                    className="outliner-queue-item"
                    onClick={() => {
                      flyToState(item.stateId);
                      setSelectedState(item.stateId);
                    }}
                    title={`${bName} in ${stateLabel} (${pct}%) — click to fly to province`}
                  >
                    <div className="outliner-queue-top">
                      <span className="outliner-row-lead">
                        <span className="outliner-icon-frame">
                          <BuildingIcon buildingId={item.buildingId} size={24} />
                        </span>
                        <span className="outliner-truncate">
                          {stateLabel} · {bName}
                          {item.targetLevels > 1 ? ` ×${item.targetLevels}` : ''}
                        </span>
                      </span>
                      <span className="num outliner-action-cta">{pct}%</span>
                    </div>
                    <ThresholdBar
                      value={pct}
                      thresholds={[50]}
                      tone="brass"
                      height={4}
                      ariaLabel={`${bName} construction progress in ${stateLabel}`}
                    />
                  </button>
                );
              })}
              {constructionQueue.length > 4 && (
                <button
                  type="button"
                  className="outliner-row outliner-more-row"
                  onClick={() => setActiveDrawer('market', true)}
                >
                  <span className="outliner-action-cta">
                    +{constructionQueue.length - 4} more in queue
                  </span>
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              className="outliner-row"
              onClick={() => setLens('build', 0)}
              title="Open Build Lens to construct industries on the map"
            >
              <span className="muted">Idle · Open Build Lens</span>
              <span className="num outliner-action-cta">+ Build</span>
            </button>
          )}
        </div>

        {/* Active Diplomatic Envoys */}
        <div className="outliner-section">
          <div className="section-label">
            <span className="outliner-sec-title">
              <span className="outliner-sec-icon">
                <UiIcon name="envoys" size={14} />
              </span>
              <span>Envoys</span>
            </span>
            <span className="num">
              {activeEnvoys.length}/{totalEnvoys}
            </span>
          </div>
          {activeEnvoys.length > 0 ? (
            activeEnvoys.slice(0, 3).map((env) => (
              <button
                key={env.slot}
                type="button"
                className="outliner-row"
                onClick={() => setActiveDrawer('diplomacy', true)}
                title={`Envoy ${env.slot + 1}: ${env.status} — click to manage`}
              >
                <span className="outliner-truncate">
                  {env.targetName || env.status || `Envoy ${env.slot + 1}`}
                </span>
                <span className={`num ${env.monthlyDelta >= 0 ? 'pos' : 'neg'}`}>
                  {env.monthlyDelta >= 0 ? '+' : ''}
                  {env.monthlyDelta.toFixed(1)}/m
                </span>
              </button>
            ))
          ) : (
            <button
              type="button"
              className="outliner-row"
              onClick={() => setActiveDrawer('diplomacy', true)}
              title="Open Diplomatic Chancery to assign envoys"
            >
              <span className="muted">{totalEnvoys} idle envoys</span>
              <span className="num outliner-action-cta">Assign →</span>
            </button>
          )}
        </div>

        {/* Law Enactment */}
        <div className="outliner-section">
          <div className="section-label">
            <span className="outliner-sec-title">
              <span className="outliner-sec-icon">
                <UiIcon name="decree" size={14} />
              </span>
              <span>Law Enactment</span>
            </span>
          </div>
          {activeEnact && activeLawName ? (
            <button
              type="button"
              className="outliner-queue-item"
              onClick={() => setActiveDrawer('politics')}
            >
              <div className="outliner-queue-top">
                <span className="outliner-truncate">{activeLawName}</span>
                <span className="num pos">
                  {Math.min(3, Math.floor(activeEnact.progress * 3) + 1)}/3 ·{' '}
                  {Math.round(activeEnact.chance * 100)}%
                </span>
              </div>
              <ThresholdBar
                value={activeEnact.progress}
                normalized
                thresholds={[33, 66]}
                tone="pos"
                height={4}
                ariaLabel={`${activeLawName} enactment progress`}
              />
            </button>
          ) : (
            <button
              type="button"
              className="outliner-row"
              onClick={() => setActiveDrawer('politics')}
              title="Open Constitutional Laws & Cabinet"
            >
              <span className="muted">No active debate</span>
              <span className="num outliner-brass-cta">Laws →</span>
            </button>
          )}
        </div>

        {/* Critical Market Shortages (with GoodIcon + 1-click Build Producer shortcut) */}
        <div className="outliner-section">
          <div className="section-label">
            <span className="outliner-sec-title">
              <span className="outliner-sec-icon">
                <UiIcon name="trade" size={14} />
              </span>
              <span>Market Shortages</span>
            </span>
          </div>
          {shortages.length > 0 ? (
            shortages.map((g) => {
              const pct = Math.round(((g.price - g.basePrice) / g.basePrice) * 100);
              const goodName = GOODS[g.goodId]?.name ?? `G${g.goodId}`;
              const producer = findProducerBuilding(g.goodId, techLevel);
              return (
                <div key={g.goodId} className="outliner-shortage-wrap">
                  <button
                    type="button"
                    className="outliner-row outliner-shortage-main"
                    onClick={() => openGoodDetail(g.goodId)}
                    title={`Inspect ${goodName} market dossier`}
                  >
                    <span className="outliner-row-lead">
                      <GoodIcon goodId={g.goodId} size={22} />
                      <span className="outliner-truncate">{goodName}</span>
                    </span>
                    <span className={`num ${pct > 30 ? 'neg' : 'warn-txt'}`}>+{pct}%</span>
                  </button>
                  <button
                    type="button"
                    className={`outliner-shortage-cta ${producer ? '' : 'is-trade'}`}
                    onClick={() =>
                      producer ? setLens('build', producer.id) : setActiveDrawer('trade', true)
                    }
                    title={
                      producer
                        ? `1-click Build Lens: ${producer.name}`
                        : `Open Trade Market to import ${goodName}`
                    }
                  >
                    {producer ? 'Build' : 'Trade'}
                  </button>
                </div>
              );
            })
          ) : (
            <div className="pos outliner-status-msg">Markets balanced</div>
          )}
        </div>

        {/* Active Journal Situations */}
        {journal && journal.entries.some((e) => e.active && !e.completed) && (
          <div className="outliner-section">
            <div className="section-label">
              <span className="outliner-sec-title">
                <span className="outliner-sec-icon">
                  <UiIcon name="info" size={14} />
                </span>
                <span>Journal</span>
              </span>
            </div>
            {journal.entries
              .filter((e) => e.active && !e.completed)
              .slice(0, 3)
              .map((entry) => (
                <button
                  key={entry.templateId}
                  type="button"
                  className="outliner-row"
                  onClick={() => setActiveDrawer('journal', true)}
                >
                  <span className="outliner-wrap-title">{entry.title}</span>
                  <span className="num outliner-brass-cta">{Math.round(entry.progress)}%</span>
                </button>
              ))}
          </div>
        )}

        {/* Active Diplomatic Plays */}
        {diplomacy && diplomacy.plays.some((p) => p.active) && (
          <div className="outliner-section">
            <div className="section-label">
              <span className="outliner-sec-title">
                <span className="outliner-sec-icon">
                  <UiIcon name="warn" size={14} />
                </span>
                <span>Diplomatic Plays</span>
              </span>
            </div>
            {diplomacy.plays
              .filter((p) => p.active)
              .slice(0, 3)
              .map((pl) => {
                const a = countries[pl.initiator]?.shortName ?? `C${pl.initiator}`;
                const b = countries[pl.target]?.shortName ?? `C${pl.target}`;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    className="outliner-row"
                    onClick={() => setActiveDrawer('diplomacy', true)}
                  >
                    <span className="outliner-truncate">
                      {a} vs {b}
                    </span>
                    <span className="num neg">{pl.weeksLeft}w</span>
                  </button>
                );
              })}
          </div>
        )}

        {/* Active War Theaters */}
        <div className="outliner-section">
          <div className="section-label">
            <span className="outliner-sec-title">
              <span className="outliner-sec-icon">
                <UiIcon name="war" size={14} />
              </span>
              <span>War Theaters</span>
            </span>
            <span className="num">{warRoom?.theaters.length ?? 0}</span>
          </div>
          {warRoom && warRoom.theaters.length > 0 ? (
            warRoom.theaters.slice(0, 4).map((th) => {
              const focusName = graph?.states[th.focusStateId]?.name ?? `Front #${th.theaterId}`;
              return (
                <button
                  key={th.theaterId}
                  type="button"
                  className="outliner-row"
                  onClick={() => {
                    flyToState(th.focusStateId);
                    setActiveDrawer('war');
                  }}
                >
                  <span className="outliner-truncate">{focusName}</span>
                  <span className="num outliner-front-val">
                    {Math.round(th.frontProgress * 100)}%
                  </span>
                </button>
              );
            })
          ) : (
            <div className="muted outliner-status-msg">Realm at peace</div>
          )}
        </div>
      </div>
    </aside>
  );
});
