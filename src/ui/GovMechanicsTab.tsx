import { memo, useState } from 'react';
import {
  GOV_FAMILY_META,
  REGIME_TRANSITION_TARGETS,
  getDynamicNickname,
  getGovActionsForFamily,
} from '../data/govMechanics.ts';
import { INTEREST_GROUPS } from '../data/politics.ts';
import { GovActionCode, type GovFamilyId, type GovMechanicsView } from '../types/worldLife.ts';
import {
  pushToast,
  requestGovMechanics,
  sendGovAction,
  setActiveDrawer,
  useStoreSlice,
} from '../store/gameStore.ts';
import { UiIcon } from './icons/index.tsx';

function inferFamilyFromGovLaw(govLaw: number): GovFamilyId {
  if (govLaw === 5) return 'sejm';
  if (govLaw === 6) return 'republic';
  if (govLaw === 3 || govLaw === 4) return 'republic';
  if (govLaw === 7 || govLaw === 8) return 'ideological';
  return 'monarchy';
}

function buildFallbackGovMechanics(
  countryId: number,
  govLaw: number,
  legitimacy: number,
): GovMechanicsView {
  const familyId = inferFamilyFromGovLaw(govLaw);
  const meta = GOV_FAMILY_META[familyId];
  const leg100 = Math.max(
    0,
    Math.min(100, Math.round(legitimacy <= 1.001 ? legitimacy * 100 : legitimacy)),
  );
  return {
    countryId,
    familyId,
    subKind:
      familyId === 'monarchy'
        ? govLaw === 1
          ? 'estate_monarchy'
          : govLaw === 2
            ? 'constitutional'
            : 'absolutist'
        : familyId === 'republic'
          ? govLaw === 6
            ? 'serene_doge'
            : govLaw === 3
              ? 'merchant_oligarchy'
              : 'parliamentary'
          : familyId === 'sejm'
            ? 'noble_sejm'
            : familyId === 'khanate'
              ? 'khanate'
              : familyId === 'landless'
                ? 'camp'
                : govLaw === 7
                  ? 'technocracy'
                  : 'commune',
    meterValue: leg100,
    meterLabel: meta.meterLabel,
    pressureValue: Math.max(5, Math.min(95, 100 - leg100)),
    pressureLabel: meta.pressureLabel,
    activeDecree: -1,
    decreeWeeksLeft: 0,
    cycleWeeksLeft: 26,
    selectedSlot: 0,
    transitionProgress: 0,
    transitionTargetGov: -1,
    crisisActive: false,
    nicknameCode: 0,
    nicknameText: '',
    favoredIgMask: 0,
    actionCooldown: 0,
    lastNote: '',
  };
}

export const GovMechanicsTab = memo(function GovMechanicsTab() {
  const playerCountryId = useStoreSlice((s) => s.playerCountryId);
  const govLaw = useStoreSlice((s) => s.snapshot?.country.laws?.[0] ?? 0);
  const legitimacy = useStoreSlice((s) => s.snapshot?.country.legitimacy ?? 0.65);
  const techLevel = useStoreSlice((s) => s.snapshot?.country.techLevel ?? 0);
  const liveGov = useStoreSlice((s) => s.govMechanics);
  const [targetIgId, setTargetIgId] = useState(0);
  const [subParamChoices, setSubParamChoices] = useState<Record<number, number>>({});
  const [selectedTransitionGov, setSelectedTransitionGov] = useState<number>(govLaw);

  const view = liveGov ?? buildFallbackGovMechanics(playerCountryId, govLaw, legitimacy);
  const familyMeta = GOV_FAMILY_META[view.familyId];
  const nicknameText = view.nicknameText || getDynamicNickname(view.nicknameCode);
  const familyActions = getGovActionsForFamily(view.familyId);

  const cooldown = Math.max(0, Math.round(view.actionCooldown));
  const pressureTone =
    view.pressureValue >= 70 ? 'is-danger' : view.pressureValue >= 45 ? 'is-warn' : 'is-info';

  return (
    <div className="gov-tab-root">
      {/* Glance: Regime Identity, Primary Meter, Pressure Gauge & Active Nickname */}
      <div className="gov-hero">
        <div className="gov-hero-top">
          <div>
            <div className="gov-family-title">{familyMeta.label}</div>
            <div className="gov-action-desc">{familyMeta.tagline}</div>
          </div>
          {nicknameText && (
            <span className="gov-nickname-pill" title="Earned dynamic realm epithet">
              <UiIcon name="star" size={11} />
              <span>{nicknameText}</span>
            </span>
          )}
        </div>

        <div className="gov-meter-grid">
          <div className="gov-meter-card">
            <div className="gov-meter-head">
              <span>{view.meterLabel || familyMeta.meterLabel}</span>
              <span className="num">{Math.round(view.meterValue)}/100</span>
            </div>
            <div className="gov-meter-track">
              <div
                className="gov-meter-fill is-primary"
                style={{ width: `${Math.max(0, Math.min(100, view.meterValue))}%` }}
              />
            </div>
          </div>

          <div className="gov-meter-card">
            <div className="gov-meter-head">
              <span>{view.pressureLabel || familyMeta.pressureLabel}</span>
              <span className="num">{Math.round(view.pressureValue)}/100</span>
            </div>
            <div className="gov-meter-track">
              <div
                className={`gov-meter-fill ${pressureTone}`}
                style={{ width: `${Math.max(0, Math.min(100, view.pressureValue))}%` }}
              />
            </div>
          </div>
        </div>

        <div className="gov-cycle-row">
          <span className="wl-pill is-info">Next Cycle: {view.cycleWeeksLeft} wk</span>
          {view.activeDecree >= 0 && (
            <span className="wl-pill is-effect">
              Decree #{view.activeDecree} · {view.decreeWeeksLeft} wk
            </span>
          )}
          {cooldown > 0 ? (
            <span className="wl-pill is-cost">Cooldown: {cooldown} wk</span>
          ) : (
            <span className="wl-pill is-effect">Ready</span>
          )}
          {view.familyId === 'landless' && (
            <button
              type="button"
              className="wl-btn wl-btn-xs wl-btn-accent"
              onClick={() => setActiveDrawer('camp', true)}
            >
              Open Camp Panel
            </button>
          )}
        </div>

        {view.crisisActive && (
          <div className="gov-crisis-banner" role="alert">
            <UiIcon name="warn" size={14} />
            <span>
              Active Regime Crisis — resolve succession, veto deadlock, or coup pressure immediately!
            </span>
          </div>
        )}

        {view.lastNote && (
          <div className="gov-action-desc">
            <strong>Last decree:</strong> {view.lastNote}
          </div>
        )}
      </div>

      {/* Look: Target Faction Picker & Action Cards with Explicit Cost/Effect Pills */}
      <div className="camp-section-title">
        <span>Court &amp; Regime Actions</span>
        <button
          type="button"
          className="wl-btn wl-btn-xs"
          onClick={() => requestGovMechanics(playerCountryId)}
          title="Refresh government mechanics state"
        >
          Refresh
        </button>
      </div>

      {familyActions.some((a) => a.targetsIg) && (
        <div className="gov-pill-row" aria-label="Target interest group">
          {INTEREST_GROUPS.slice(0, 8).map((ig, idx) => (
            <button
              key={ig.name}
              type="button"
              className={`wl-chip-btn ${targetIgId === idx ? 'is-active' : ''}`}
              onClick={() => setTargetIgId(idx)}
            >
              {ig.name.split(' ')[0]}
            </button>
          ))}
        </div>
      )}

      <div className="gov-action-grid">
        {familyActions.map((act) => {
          const chosenSub = subParamChoices[act.code] ?? act.subParams?.[0]?.param ?? 0;
          const param = act.targetsIg ? targetIgId : act.subParams ? chosenSub : 0;
          return (
            <div key={act.code} className="gov-action-card">
              <div className="gov-action-head">
                <span className="gov-action-title">{act.label}</span>
                <button
                  type="button"
                  className="wl-btn wl-btn-xs wl-btn-accent"
                  disabled={cooldown > 0}
                  onClick={() => {
                    sendGovAction(act.code, param, 0);
                    pushToast(`Enacted: ${act.label}`);
                  }}
                >
                  Enact
                </button>
              </div>
              <div className="gov-action-desc">{act.summary}</div>

              {act.subParams && act.subParams.length > 0 && (
                <div className="gov-pill-row">
                  {act.subParams.map((sp) => (
                    <button
                      key={sp.param}
                      type="button"
                      className={`wl-chip-btn ${chosenSub === sp.param ? 'is-active' : ''}`}
                      onClick={() =>
                        setSubParamChoices((prev) => ({ ...prev, [act.code]: sp.param }))
                      }
                      title={`${sp.summary} (${sp.effectHint})`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="gov-pill-row">
                <span className="wl-pill is-cost">{act.costHint}</span>
                {act.effectPills.map((eff) => (
                  <span key={eff} className="wl-pill is-effect">
                    {eff}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Study: Regime Transition / Coup / Reform Selector */}
      <div className="gov-transition-box">
        <div className="gov-hero-top">
          <div>
            <div className="gov-action-title">Regime Transition &amp; Reform</div>
            <div className="gov-action-desc">
              {view.transitionTargetGov >= 0
                ? `Active transition toward ${REGIME_TRANSITION_TARGETS[view.transitionTargetGov]?.name ?? `Regime #${view.transitionTargetGov}`} (${Math.round(view.transitionProgress)}%)`
                : 'Prepare a constitutional reform, coup, or revolutionary transition.'}
            </div>
          </div>
          <span className="wl-pill is-info num">{Math.round(view.transitionProgress)}%</span>
        </div>

        {view.transitionTargetGov >= 0 && (
          <div className="gov-meter-track">
            <div
              className="gov-meter-fill is-warn"
              style={{ width: `${Math.max(0, Math.min(100, view.transitionProgress))}%` }}
            />
          </div>
        )}

        <div className="gov-transition-grid">
          {REGIME_TRANSITION_TARGETS.map((t) => {
            const locked = t.minTechEra !== undefined && techLevel < t.minTechEra;
            const isActiveTarget =
              view.transitionTargetGov === t.index || selectedTransitionGov === t.index;
            return (
              <button
                key={t.key}
                type="button"
                disabled={locked || t.index === govLaw}
                className={`wl-btn wl-btn-xs ${isActiveTarget ? 'wl-btn-warn' : ''}`}
                title={`${t.summary} · Method: ${t.transitionMethod}${locked ? ` (Requires Tech Era ${t.minTechEra! + 1})` : ''}`}
                onClick={() => {
                  setSelectedTransitionGov(t.index);
                  sendGovAction(GovActionCode.PrepareCoupOrReform, t.index, 0);
                  pushToast(`Preparing transition: ${t.name}`);
                }}
              >
                {t.name}
              </button>
            );
          })}
        </div>

        <div className="gov-pill-row">
          <button
            type="button"
            className="wl-btn wl-btn-xs wl-btn-accent"
            onClick={() => {
              sendGovAction(GovActionCode.TriggerTransitionCrisis, selectedTransitionGov, 0);
              pushToast('Transition crisis triggered!');
            }}
          >
            Trigger Transition
          </button>
          <button
            type="button"
            className="wl-btn wl-btn-xs"
            onClick={() => {
              sendGovAction(GovActionCode.SuppressFaction, targetIgId, 0);
              pushToast('Suppressed rival faction');
            }}
          >
            Suppress Faction
          </button>
        </div>
      </div>
    </div>
  );
});
