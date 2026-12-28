import { memo, useMemo, useRef, useState } from 'react';
import { realmTitleFor } from './realmTitle.ts';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import {
  flyToState,
  loadGame,
  loadGameFromFile,
  returnToLobby,
  saveGame,
  setAtmosphereMode,
  setSelectedState,
  setSkinOverride,
  switchPlayerCountry,
  toggleAutoPauseOnEvents,
  toggleDebugOverlay,
  toggleMute,
  useStoreSlice,
  type AtmosphereMode,
} from '../store/gameStore.ts';
import { CountryFlag } from './CountryFlag.tsx';
import {
  setHoverTooltipsEnabled,
  useHoverTooltipsEnabled,
} from './NestedTooltip.tsx';
import {
  ATLAS_SKIN_META,
  ATLAS_SKIN_ORDER,
  type AtlasSkinId,
  type AtlasSkinPreference,
} from './skinResolver.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface GameMenuModalProps {
  open: boolean;
  onClose: () => void;
  activeSkin: AtlasSkinId;
}

export const GameMenuModal = memo(function GameMenuModal({
  open,
  onClose,
  activeSkin,
}: GameMenuModalProps) {
  if (!open) return null;
  return <GameMenuModalContent onClose={onClose} activeSkin={activeSkin} />;
});

const GameMenuModalContent = memo(function GameMenuModalContent({
  onClose,
  activeSkin,
}: Omit<GameMenuModalProps, 'open'>) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [realmQuery, setRealmQuery] = useState('');

  const clock = useStoreSlice((s) => s.clock);
  const bookmark = useStoreSlice((s) => s.bookmark);
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const country = useStoreSlice((s) => s.snapshot?.country ?? null);
  const graph = useStoreSlice((s) => s.graph);
  const sfxMuted = useStoreSlice((s) => s.sfxMuted);
  const autoPauseOnEvents = useStoreSlice((s) => s.autoPauseOnEvents);
  const debugOpen = useStoreSlice((s) => s.debugOpen);
  const skinOverride = useStoreSlice((s) => s.skinOverride);
  const atmosphereMode = useStoreSlice((s) => s.atmosphereMode);
  const hoverTooltipsEnabled = useHoverTooltipsEnabled();

  const countries = useMemo(() => getBookmarkCountries(bookmark), [bookmark]);
  const seed = countries[playerCountryId] ?? countries[0];
  const govLaw = country?.laws[0] ?? seed.laws[0];
  const econLaw = country?.laws[2] ?? seed.laws[2];
  const realmTitle = realmTitleFor(
    seed.name,
    govLaw,
    false,
    govLaw === 3,
    econLaw === 4,
  );

  const filteredRealms = useMemo(() => {
    const q = realmQuery.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.shortName.toLowerCase().includes(q) ||
        c.capitalHubName.toLowerCase().includes(q),
    );
  }, [countries, realmQuery]);

  const dateLabel = `${String(clock.day).padStart(2, '0')} ${MONTHS[(clock.month - 1) % 12] ?? 'Jan'} ${clock.year}`;

  const handleTagSwitch = (id: number) => {
    switchPlayerCountry(id);
    const nextSeed = countries[id];
    const cap = graph?.states.find((st) => st.name === nextSeed?.capitalHubName);
    if (cap) {
      flyToState(cap.id);
      setSelectedState(cap.id);
    }
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Campaign Pause Menu"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card game-menu-card">
        <header className="modal-header game-menu-header">
          <div className="game-menu-hero">
            <CountryFlag
              countryId={seed.id}
              bookmark={bookmark}
              skin={activeSkin}
              flagForm="flag"
              governanceLaw={govLaw}
              econLaw={econLaw}
              isRepublic={govLaw >= 3}
              size="topbar"
              title={realmTitle.fullTitle}
            />
            <div style={{ minWidth: 0 }}>
              <div className="modal-kicker">
                Campaign Menu · {dateLabel} · {clock.paused ? 'Paused' : `${clock.speed}×`}
              </div>
              <h2 className="modal-title" style={{ fontSize: 20, lineHeight: 1.12 }}>
                {realmTitle.fullTitle}
              </h2>
            </div>
          </div>
          <button
            type="button"
            className="drawer-close"
            onClick={onClose}
            title="Resume Campaign (Esc / Tab)"
            aria-label="Close pause menu"
          >
            ×
          </button>
        </header>

        <div className="modal-body game-menu-body">
          {/* Primary Resume Action */}
          <button
            type="button"
            className="lobby-start-btn game-menu-resume-btn"
            onClick={onClose}
          >
            Resume Campaign
          </button>

          {/* Save / Load / Import Campaign Ledger */}
          <section className="game-menu-section">
            <div className="game-menu-section-title">Campaign Ledger</div>
            <div className="game-menu-btn-row">
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => {
                  saveGame();
                  onClose();
                }}
              >
                Save Campaign
              </button>
              <button
                type="button"
                className="btn"
                style={{ flex: 1 }}
                onClick={() => {
                  loadGame();
                  onClose();
                }}
              >
                Quick Load
              </button>
              <button
                type="button"
                className="btn"
                style={{ flex: 1 }}
                onClick={() => fileRef.current?.click()}
              >
                Import .sav
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".sav,application/octet-stream"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  loadGameFromFile(f);
                  onClose();
                }
                e.target.value = '';
              }}
            />
          </section>

          {/* Quick Settings: Sound, Debug Telemetry, Era Craft Skin */}
          <section className="game-menu-section">
            <div className="game-menu-section-title">Quick Settings</div>
            <div className="game-menu-settings-grid">
              <button
                type="button"
                className={`btn ${!sfxMuted ? 'btn-active' : ''}`}
                onClick={toggleMute}
              >
                {sfxMuted ? 'Sound: Muted' : 'Sound: On'}
              </button>
              <button
                type="button"
                className={`btn ${autoPauseOnEvents ? 'btn-active' : ''}`}
                onClick={toggleAutoPauseOnEvents}
              >
                {autoPauseOnEvents ? 'Event Pause: On' : 'Event Pause: Off'}
              </button>
              <button
                type="button"
                className={`btn ${hoverTooltipsEnabled ? 'btn-active' : ''}`}
                onClick={() => setHoverTooltipsEnabled(!hoverTooltipsEnabled)}
                title="When Off, tooltips open ONLY on Middle-Click or Two-Finger Tap"
              >
                {hoverTooltipsEnabled ? 'Hover Tooltips: On' : 'Hover Tooltips: Off'}
              </button>
              <button
                type="button"
                className={`btn ${debugOpen ? 'btn-active' : ''}`}
                onClick={toggleDebugOverlay}
              >
                {debugOpen ? 'Telemetry: On' : 'Telemetry (Shift+D)'}
              </button>
            </div>

            <div className="game-menu-skin-grid" role="group" aria-label="UI Era Craft Skin">
              <button
                type="button"
                className={`btn btn-xs ${skinOverride === 'auto' ? 'btn-active' : ''}`}
                onClick={() => setSkinOverride('auto')}
              >
                Auto ({ATLAS_SKIN_META[activeSkin].short})
              </button>
              {ATLAS_SKIN_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`btn btn-xs ${skinOverride === id ? 'btn-active' : ''}`}
                  onClick={() => setSkinOverride(id as AtlasSkinPreference)}
                >
                  {ATLAS_SKIN_META[id].short}
                </button>
              ))}
            </div>

            <div
              className="game-menu-skin-grid"
              style={{ marginTop: 6 }}
              role="group"
              aria-label="Atmosphere Lighting"
            >
              {(
                [
                  { id: 'auto', label: 'Auto Cycle' },
                  { id: 'day', label: 'Always Day' },
                  { id: 'dusk', label: 'Golden Dusk' },
                  { id: 'night', label: 'Moonlit Night' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`btn btn-xs ${atmosphereMode === opt.id ? 'btn-active' : ''}`}
                  onClick={() => setAtmosphereMode(opt.id as AtmosphereMode)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          {/* Switch Realm (Tag Switch across all 28 European powers) */}
          <section className="game-menu-section">
            <div className="row-between">
              <div className="game-menu-section-title" style={{ margin: 0 }}>
                Switch Realm (Tag Switch)
              </div>
              <span className="badge">{filteredRealms.length} / {countries.length}</span>
            </div>
            <input
              type="text"
              className="game-menu-search"
              value={realmQuery}
              onChange={(e) => setRealmQuery(e.target.value)}
              placeholder="Filter European powers or capitals…"
              aria-label="Filter realms to switch to"
            />
            <div className="game-menu-realm-list">
              {filteredRealms.map((c) => {
                const isCurrent = c.id === playerCountryId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`game-menu-realm-row ${isCurrent ? 'active' : ''}`}
                    onClick={() => handleTagSwitch(c.id)}
                  >
                    <span className="game-menu-realm-swatch" style={{ background: c.color }} />
                    <span className="game-menu-realm-name">{c.name}</span>
                    <span className="game-menu-realm-cap">{c.capitalHubName}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Footer: Return to Pre-Game Lobby */}
          <div className="game-menu-footer">
            <button
              type="button"
              className="btn btn-danger"
              style={{ width: '100%' }}
              onClick={() => {
                onClose();
                returnToLobby();
              }}
            >
              Return to Pre-Game Lobby
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
