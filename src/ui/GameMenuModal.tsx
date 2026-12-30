import { memo, useMemo, useRef, useState } from 'react';
import { getBookmarkCountries } from '../data/scenario1836.ts';
import {
  flyToState,
  loadGame,
  loadGameFromFile,
  returnToLobby,
  saveGame,
  setAtmosphereMode,
  setGraphicsQuality,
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
  GRAPHICS_QUALITY_META,
  GRAPHICS_QUALITY_ORDER,
  type GraphicsQuality,
} from '../map/graphicsQuality.ts';
import { UiIcon, type UiIconName } from './icons/index.tsx';
import {
  setHoverTooltipsEnabled,
  useHoverTooltipsEnabled,
} from './NestedTooltip.tsx';
import { realmTitleFor } from './realmTitle.ts';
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

type ConfirmAction =
  | null
  | { type: 'quickload' }
  | { type: 'lobby' }
  | { type: 'switch'; id: number; name: string };

const GameMenuModalContent = memo(function GameMenuModalContent({
  onClose,
  activeSkin,
}: Omit<GameMenuModalProps, 'open'>) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [realmQuery, setRealmQuery] = useState('');
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);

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
  const graphicsQuality = useStoreSlice((s) => s.graphicsQuality);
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
            <div className="u-min-w-0">
              <div className="modal-kicker">
                Campaign Menu · {dateLabel} · {clock.paused ? 'Paused' : `${clock.speed}×`}
              </div>
              <h2 className="modal-title game-menu-title-lg">{realmTitle.fullTitle}</h2>
            </div>
          </div>
          <button
            type="button"
            className="drawer-close"
            onClick={onClose}
            title="Resume Campaign (Esc / Tab)"
            aria-label="Close pause menu"
          >
            <UiIcon name="close" size={14} />
          </button>
        </header>

        <div className="modal-body game-menu-body">
          {/* Primary Resume Action */}
          <button
            type="button"
            className="lobby-start-btn game-menu-resume-btn u-row u-gap-2"
            onClick={onClose}
          >
            <UiIcon name="play" size={20} />
            <span>Resume Campaign</span>
          </button>

          {/* Save / Load / Import Campaign Ledger */}
          <section className="game-menu-section">
            <div className="game-menu-section-title u-row u-gap-1">
              <UiIcon name="decree" size={18} />
              <span>Campaign Ledger</span>
            </div>
            <div className="game-menu-btn-row">
              <button
                type="button"
                className="btn btn-primary u-flex-1"
                onClick={() => {
                  saveGame();
                  onClose();
                }}
              >
                Save Campaign
              </button>
              <button
                type="button"
                className="btn u-flex-1"
                onClick={() => setConfirmAction({ type: 'quickload' })}
              >
                Quick Load
              </button>
              <button
                type="button"
                className="btn u-flex-1"
                onClick={() => fileRef.current?.click()}
              >
                Import .sav
              </button>
            </div>
            {confirmAction?.type === 'quickload' && (
              <div className="game-menu-confirm-bar" role="alert">
                <span>Load last saved campaign? Unsaved progress will be lost.</span>
                <div className="u-row u-gap-1">
                  <button
                    type="button"
                    className="btn btn-xs btn-danger"
                    onClick={() => {
                      setConfirmAction(null);
                      loadGame();
                      onClose();
                    }}
                  >
                    Confirm Load
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => setConfirmAction(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".sav,application/octet-stream"
              className="game-menu-hidden-input"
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
            <div className="game-menu-section-title u-row u-gap-1">
              <UiIcon name="menu" size={18} />
              <span>Quick Settings</span>
            </div>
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
              className="game-menu-skin-grid game-menu-atmo-row"
              role="group"
              aria-label="Atmosphere Lighting"
            >
              {(
                [
                  { id: 'auto', label: 'Auto Cycle', icon: 'reset' as UiIconName },
                  { id: 'day', label: 'Always Day', icon: 'sun' as UiIconName },
                  { id: 'dusk', label: 'Golden Dusk', icon: 'dusk' as UiIconName },
                  { id: 'night', label: 'Moonlit Night', icon: 'moon' as UiIconName },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`btn btn-xs u-row u-gap-1 ${atmosphereMode === opt.id ? 'btn-active' : ''}`}
                  onClick={() => setAtmosphereMode(opt.id as AtmosphereMode)}
                >
                  <UiIcon name={opt.icon} size={16} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>

            <div
              className="game-menu-skin-grid game-menu-atmo-row"
              role="group"
              aria-label="Graphics Quality"
            >
              {GRAPHICS_QUALITY_ORDER.map((q) => (
                <button
                  key={q}
                  type="button"
                  className={`btn btn-xs ${graphicsQuality === q ? 'btn-active' : ''}`}
                  onClick={() => setGraphicsQuality(q as GraphicsQuality)}
                  title={GRAPHICS_QUALITY_META[q].hint}
                >
                  {GRAPHICS_QUALITY_META[q].label}
                </button>
              ))}
            </div>
          </section>

          {/* Switch Realm across all European powers */}
          <section className="game-menu-section">
            <div className="row-between">
              <div className="game-menu-section-title game-menu-section-title-inline u-row u-gap-1">
                <UiIcon name="europe" size={18} />
                <span>Switch Realm</span>
              </div>
              <span className="badge num">{filteredRealms.length} / {countries.length}</span>
            </div>
            <input
              type="text"
              className="game-menu-search"
              value={realmQuery}
              onChange={(e) => setRealmQuery(e.target.value)}
              placeholder="Filter European powers or capitals…"
              aria-label="Filter realms to switch to"
            />
            {confirmAction?.type === 'switch' && (
              <div className="game-menu-confirm-bar" role="alert">
                <span>Take command of <strong>{confirmAction.name}</strong>?</span>
                <div className="u-row u-gap-1">
                  <button
                    type="button"
                    className="btn btn-xs btn-primary"
                    onClick={() => {
                      const targetId = confirmAction.id;
                      setConfirmAction(null);
                      handleTagSwitch(targetId);
                    }}
                  >
                    Confirm Switch
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => setConfirmAction(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            <div className="game-menu-realm-list">
              {filteredRealms.map((c) => {
                const isCurrent = c.id === playerCountryId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`game-menu-realm-row ${isCurrent ? 'active' : ''}`}
                    onClick={() => {
                      if (isCurrent) {
                        onClose();
                      } else {
                        setConfirmAction({ type: 'switch', id: c.id, name: c.name });
                      }
                    }}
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
            {confirmAction?.type === 'lobby' ? (
              <div className="game-menu-confirm-bar u-full-w" role="alert">
                <span>Return to Pre-Game Lobby? Unsaved progress will be lost.</span>
                <div className="u-row u-gap-1">
                  <button
                    type="button"
                    className="btn btn-xs btn-danger"
                    onClick={() => {
                      setConfirmAction(null);
                      onClose();
                      returnToLobby();
                    }}
                  >
                    Confirm Return
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => setConfirmAction(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-danger u-full-w"
                onClick={() => setConfirmAction({ type: 'lobby' })}
              >
                Return to Pre-Game Lobby
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
