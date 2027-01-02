//! Comprehensive tests for Government Mechanics, Landless Camps, World News Chronicle,
//! opcodes 66..=71, and V9M2/V9L1/V9C2 save trailers + legacy backwards compatibility.

use sim_core::camps;
use sim_core::daughters;
use sim_core::engine::{
    self, apply_command, load_full_bytes, save_full_bytes, step_week, OP_CAMP_ACTION,
    OP_CAMP_FOUND, OP_CAMP_MOVE, OP_CAMP_SETTLE, OP_CAMP_UPGRADE, OP_GOV_ACTION,
    V9M2_TRAILER_MAGIC,
};
use sim_core::gov_mech;
use sim_core::state::{
    SimState, NEWS_CAMP_EXILED, NEWS_DAUGHTER_FOUNDED, NEWS_DAUGHTER_INDEPENDENT,
    NEWS_EXPEDITION_MILESTONE, NEWS_PEACE_SIGNED, NEWS_REALM_ANNEXED, NEWS_REGIME_TRANSITION,
    NEWS_WAR_DECLARED, WORLD_NEWS_CAP,
};
use sim_core::warfare;

fn make_test_world() -> SimState {
    let mut st = SimState::new(10, 6, 1667);
    for s in 0..8 {
        let owner = s % 6;
        st.state_owner[s] = owner as i32;
        st.state_initial_owner[s] = owner as i32;
    }
    // Leave states 8 and 9 unclaimed frontier
    st.state_owner[8] = -1;
    st.state_owner[9] = -1;
    for c in 0..6 {
        st.country_capital_state[c] = c as u16;
        st.country_treasury[c] = 15_000.0;
        st.country_gdp[c] = 1_200.0;
        st.country_legitimacy[c] = 0.72;
        st.country_prestige[c] = 45.0;
    }
    // Country 0: Monarchy (law[0]=0)
    st.country_laws[SimState::law_idx(0, 0)] = 0;
    // Country 1: Republic (law[0]=3)
    st.country_laws[SimState::law_idx(1, 0)] = 3;
    // Country 2: Noble Sejm (law[0]=5)
    st.country_laws[SimState::law_idx(2, 0)] = 5;
    // Country 3: Steppe Khanate (region-neutral terrain == 5, tech 0)
    st.country_laws[SimState::law_idx(3, 0)] = 0;
    st.country_tech_level[3] = 0;
    st.state_terrain[3] = 5;
    // Country 4: Technocracy (law[0]=7)
    st.country_laws[SimState::law_idx(4, 0)] = 7;
    // Country 5: Syndicalist Commune (law[0]=8)
    st.country_laws[SimState::law_idx(5, 0)] = 8;
    // Give Country 0 extra states so it can charter a daughter cleanly
    st.state_owner[6] = 0;
    st.state_owner[7] = 0;
    // Add simple graph edges
    for s in 0..9 {
        st.edges.push(sim_core::state::GraphEdge {
            from: s as u16,
            to: (s + 1) as u16,
            distance_km: 180.0,
            terrain_mult: 1.0,
            kind: sim_core::state::EdgeKind::Land,
        });
    }
    st.rebuild_adjacency();
    st
}

#[test]
fn all_six_gov_families_and_actions_work() {
    let mut st = make_test_world();

    assert_eq!(gov_mech::classify_gov(&st, 0).1, "monarchy");
    assert_eq!(gov_mech::classify_gov(&st, 1).1, "republic");
    assert_eq!(gov_mech::classify_gov(&st, 2).1, "sejm");
    assert_eq!(gov_mech::classify_gov(&st, 3).1, "khanate");
    assert_eq!(gov_mech::classify_gov(&st, 4).1, "ideological");
    assert_eq!(gov_mech::classify_gov(&st, 4).2, "technocracy");
    assert_eq!(gov_mech::classify_gov(&st, 5).1, "ideological");
    assert_eq!(gov_mech::classify_gov(&st, 5).2, "commune");

    // Monarchy action via OP_GOV_ACTION = 66
    let t0 = st.country_treasury[0];
    apply_command(&mut st, OP_GOV_ACTION, 0 | (gov_mech::ACT_GRANT_ESTATE_FAVOR << 16), 0, 0.0);
    assert!(st.country_treasury[0] < t0, "monarchy estate favor spends real treasury");
    assert!(st.gov_mech[0].meter > 55.0);
    assert_eq!(st.gov_mech[0].favored_ig_mask & 1, 1);
    assert!(st.gov_mech[0].action_cooldown > 0);

    // Cooldown prevents instant spam
    let t_after = st.country_treasury[0];
    apply_command(&mut st, OP_GOV_ACTION, 0 | (gov_mech::ACT_ROYAL_PROGRESS << 16), 0, 0.0);
    assert_eq!(st.country_treasury[0], t_after);

    // Republic, Sejm, Khanate, Technocracy, Commune actions
    apply_command(&mut st, OP_GOV_ACTION, 1 | (gov_mech::ACT_CALL_CIVIC_ELECTION << 16), 2, 0.0);
    assert_eq!(st.gov_mech[1].selected_slot, 2);
    apply_command(&mut st, OP_GOV_ACTION, 2 | (gov_mech::ACT_BRIBE_MAGNATE << 16), 0, 0.0);
    assert_eq!(st.gov_mech[2].favored_ig_mask & 1, 1);
    let mp3 = st.country_mil_manpower[3];
    apply_command(&mut st, OP_GOV_ACTION, 3 | (gov_mech::ACT_CALL_KURULTAI << 16), 0, 0.0);
    assert!(st.country_mil_manpower[3] > mp3);
    let pts4 = st.country_tech_pts[4];
    apply_command(&mut st, OP_GOV_ACTION, 4 | (gov_mech::ACT_ACADEMY_DIRECTIVE << 16), 1, 0.0);
    assert!(st.country_tech_pts[4] > pts4);
    apply_command(&mut st, OP_GOV_ACTION, 5 | (gov_mech::ACT_WORKERS_CONGRESS << 16), 0, 0.0);
    assert!(st.gov_mech[5].meter > 55.0);

    // Theocracy detection via law[8] == 0 + high clergy clout
    st.country_laws[SimState::law_idx(0, 0)] = 0;
    st.country_laws[SimState::law_idx(0, 8)] = 0;
    st.ig_clout[SimState::ig_idx(0, 7)] = 0.30;
    assert_eq!(gov_mech::classify_gov(&st, 0).2, "theocracy");
    st.gov_mech[0].action_cooldown = 0;
    apply_command(&mut st, OP_GOV_ACTION, 0 | (gov_mech::ACT_CONVENE_SYNOD << 16), 0, 0.0);
    assert_eq!(st.gov_mech[0].active_decree, 0);

    // JSON view check matches TypeScript contract keys
    let json = gov_mech::write_gov_mechanics_json(&st, 3);
    for key in [
        "\"countryId\":",
        "\"familyId\":\"khanate\"",
        "\"subKind\":\"khanate\"",
        "\"meterValue\":",
        "\"meterLabel\":\"Clan Cohesion\"",
        "\"pressureValue\":",
        "\"pressureLabel\":\"Pasture Strain\"",
        "\"activeDecree\":",
        "\"decreeWeeksLeft\":",
        "\"cycleWeeksLeft\":",
        "\"selectedSlot\":",
        "\"transitionProgress\":",
        "\"transitionTargetGov\":",
        "\"crisisActive\":",
        "\"nicknameCode\":",
        "\"nicknameText\":",
        "\"favoredIgMask\":",
        "\"actionCooldown\":",
        "\"lastNote\":",
    ] {
        assert!(json.contains(key), "missing key {} in {}", key, json);
    }
}

#[test]
fn regime_transition_and_crisis_emit_news() {
    let mut st = make_test_world();
    apply_command(&mut st, OP_GOV_ACTION, 0 | (gov_mech::ACT_PREPARE_COUP_OR_REFORM << 16), 4, 0.0);
    assert_eq!(st.gov_mech[0].transition_target_gov, 4);
    assert!(st.gov_mech[0].transition_progress >= 25.0);

    // Triggering crisis completes transition when progress >= 25
    apply_command(&mut st, OP_GOV_ACTION, 0 | (gov_mech::ACT_TRIGGER_TRANSITION_CRISIS << 16), 4, 0.0);
    assert_eq!(st.country_laws[SimState::law_idx(0, 0)], 4);
    assert_eq!(gov_mech::classify_gov(&st, 0).1, "republic");
    assert!(st.world_news.iter().any(|n| n.kind == NEWS_REGIME_TRANSITION && n.country_a == 0));

    // Suppress faction lowers transition progress
    st.gov_mech[1].action_cooldown = 0;
    apply_command(&mut st, OP_GOV_ACTION, 1 | (gov_mech::ACT_PREPARE_COUP_OR_REFORM << 16), 8, 0.0);
    let p_before = st.gov_mech[1].transition_progress;
    st.gov_mech[1].action_cooldown = 0;
    apply_command(&mut st, OP_GOV_ACTION, 1 | (gov_mech::ACT_SUPPRESS_FACTION << 16), 0, 0.0);
    assert!(st.gov_mech[1].transition_progress < p_before);
}

#[test]
fn camp_lifecycle_and_array_safety() {
    let mut st = make_test_world();
    let old_nc = st.n_countries;

    // Spawn a Nomad Horde camp via OP_CAMP_FOUND = 67
    apply_command(&mut st, OP_CAMP_FOUND, 0 | ((camps::ARCH_NOMAD_HORDE as i32) << 16), 8, 0.0);
    assert_eq!(st.n_countries, old_nc + 1);
    daughters::assert_country_array_lengths(&st);
    let camp_cid = old_nc;
    st.player_country_id = camp_cid as u16;
    assert!(camps::is_camp_country(&st, camp_cid));
    assert_eq!(gov_mech::classify_gov(&st, camp_cid).1, "landless");

    // Weekly ticks with a 0-state camp must not panic or produce NaN
    for _ in 0..8 {
        step_week(&mut st);
    }
    assert!(st.country_treasury[camp_cid].is_finite());
    assert!(st.country_sol[camp_cid].is_finite());

    // Move (graze/trade and raid)
    apply_command(&mut st, OP_CAMP_MOVE, (camp_cid as i32) | (9 << 16), 1, 0.0);
    assert_eq!(st.camps[0].host_state_id, 9);
    assert_eq!(st.camps[0].total_moves, 1);

    // Upgrade module 1 (Forage & Stables)
    st.country_treasury[camp_cid] = 5_000.0;
    let prev_mod = st.camps[0].modules[1];
    apply_command(&mut st, OP_CAMP_UPGRADE, (camp_cid as i32) | (1 << 16), 1, 0.0);
    assert_eq!(st.camps[0].modules[1], prev_mod + 1);

    // Accept and complete mercenary contract
    apply_command(&mut st, OP_CAMP_ACTION, (camp_cid as i32) | (camps::CAMP_ACT_ACCEPT_CONTRACT << 16), 0, 0.0);
    assert_eq!(st.camps[0].contract_employer, 0);
    let cash_before = st.country_treasury[camp_cid];
    apply_command(&mut st, OP_CAMP_ACTION, (camp_cid as i32) | (camps::CAMP_ACT_CLAIM_OR_COMPLETE << 16), 0, 0.0);
    assert!(st.country_treasury[camp_cid] > cash_before);
    assert_eq!(st.camps[0].total_contracts_won, 1);

    // Forage & Trade stop & Raid
    apply_command(&mut st, OP_CAMP_ACTION, (camp_cid as i32) | (camps::CAMP_ACT_FORAGE_PROVISIONS << 16), -1, 0.0);
    apply_command(&mut st, OP_CAMP_ACTION, (camp_cid as i32) | (camps::CAMP_ACT_TRADE_STOP << 16), -1, 0.0);
    apply_command(&mut st, OP_CAMP_ACTION, (camp_cid as i32) | (camps::CAMP_ACT_RAID_FRONTIER << 16), 1, 0.0);
    assert!(st.camps[0].total_raids >= 1);

    // Expedition milestone news
    apply_command(&mut st, OP_CAMP_ACTION, (camp_cid as i32) | (camps::CAMP_ACT_EXPEDITION_SURVEY << 16), -1, 0.0);
    apply_command(&mut st, OP_CAMP_ACTION, (camp_cid as i32) | (camps::CAMP_ACT_EXPEDITION_SURVEY << 16), -1, 0.0);
    apply_command(&mut st, OP_CAMP_ACTION, (camp_cid as i32) | (camps::CAMP_ACT_EXPEDITION_SURVEY << 16), -1, 0.0);
    assert!(st.world_news.iter().any(|n| n.kind == NEWS_EXPEDITION_MILESTONE));

    // Check CampView JSON contract keys
    let json = camps::write_camps_json(&st);
    for key in [
        "\"countryId\":",
        "\"archetype\":",
        "\"hostStateId\":",
        "\"modules\":[",
        "\"provisions\":",
        "\"renown\":",
        "\"morale\":",
        "\"contractEmployer\":",
        "\"expeditionProgress\":",
        "\"totalMoves\":",
        "\"totalRaids\":",
        "\"totalContractsWon\":",
        "\"colorHex\":\"#",
    ] {
        assert!(json.contains(key), "missing key {} in {}", key, json);
    }

    // Settle on unclaimed frontier state 8
    apply_command(&mut st, OP_CAMP_SETTLE, (camp_cid as i32) | (8 << 16), 0, 0.0);
    assert!(!camps::is_camp_country(&st, camp_cid));
    assert_eq!(st.state_owner[8], camp_cid as i32);
}

#[test]
fn exile_survival_on_last_state_loss_and_news_hooks() {
    let mut st = make_test_world();
    // Country 2 owns only state 2. War + peace deal ceding state 2 must turn Country 2 into Exiled Court!
    let wid = warfare::declare_war(&mut st, 1, 2, warfare::GOAL_STATE_CESSION, 2).expect("war created");
    assert!(st.world_news.iter().any(|n| n.kind == NEWS_WAR_DECLARED));
    // Push war support down so peace deal is accepted
    st.wars[0].war_support_b = 0.0;
    st.theaters[0].front_progress = 85.0;
    let ok = warfare::offer_peace_deal(&mut st, wid, 1, 0, &[2]);
    assert!(ok, "peace deal ceding last state should succeed");
    assert_eq!(st.state_owner[2], 1);
    assert!(camps::is_camp_country(&st, 2), "country 2 must survive as an exiled court camp");
    assert_eq!(st.camps[0].archetype, camps::ARCH_EXILED_COURT);
    assert_eq!(st.gov_mech[2].nickname_code, gov_mech::NICK_THE_EXILE);
    assert!(st.world_news.iter().any(|n| n.kind == NEWS_REALM_ANNEXED && n.country_b == 2));
    assert!(st.world_news.iter().any(|n| n.kind == NEWS_PEACE_SIGNED));
    assert!(st.world_news.iter().any(|n| n.kind == NEWS_CAMP_EXILED && n.country_a == 2));

    // Daughter founded & independent news
    let child_id = daughters::spawn_daughter_country(&mut st, 0, &[6, 7], daughters::TIER_COLONY, Some("Test Colony")).unwrap();
    assert!(st.world_news.iter().any(|n| n.kind == NEWS_DAUGHTER_FOUNDED));
    daughters::set_daughter_tier(&mut st, 0, child_id as usize, daughters::TIER_RELEASE_INDEPENDENT).unwrap();
    assert!(st.world_news.iter().any(|n| n.kind == NEWS_DAUGHTER_INDEPENDENT));
}

#[test]
fn world_news_ring_buffer_and_save_roundtrip_plus_legacy() {
    let mut st = make_test_world();
    for i in 0..60 {
        st.total_weeks = i;
        st.push_world_news(14, 0, -1, 0, 0.5, format!("Festival #{}", i), "Crowds gather.".to_string());
    }
    assert_eq!(st.world_news.len(), WORLD_NEWS_CAP);
    let filtered = camps::write_world_news_json(&st, 55);
    assert!(filtered.contains("Festival #59"));
    assert!(!filtered.contains("Festival #50"));

    // Setup gov_mech + camp + save
    apply_command(&mut st, OP_GOV_ACTION, 0 | (gov_mech::ACT_GRANT_ESTATE_FAVOR << 16), 2, 0.0);
    st.gov_mech[0].nickname_code = gov_mech::NICK_THE_GREAT;
    let camp_cid = camps::found_camp(&mut st, 1, camps::ARCH_MERCHANT_CARAVAN, 8, 0).unwrap();
    st.camps[0].renown = 42.5;
    st.camps[0].modules = [2, 3, 1, 0, 4, 1];

    let saved = save_full_bytes(&mut st);

    // Full roundtrip load into fresh state (with smaller initial n_countries to verify auto-grow!)
    let mut loaded = make_test_world();
    load_full_bytes(&mut loaded, &saved).expect("full save/load roundtrip");
    daughters::assert_country_array_lengths(&loaded);
    assert_eq!(loaded.gov_mech[0].nickname_code, gov_mech::NICK_THE_GREAT);
    assert_eq!(loaded.gov_mech[0].favored_ig_mask & (1 << 2), 1 << 2);
    assert_eq!(loaded.camps.len(), 1);
    assert_eq!(loaded.camps[0].country_id, camp_cid);
    assert_eq!(loaded.camps[0].modules, [2, 3, 1, 0, 4, 1]);
    assert!((loaded.camps[0].renown - 42.5).abs() < 0.01);
    assert_eq!(loaded.world_news.len(), WORLD_NEWS_CAP);

    // Legacy pre-V9M2 save compatibility: truncate right at V9M2 magic
    let pos = saved
        .windows(4)
        .position(|w| w == V9M2_TRAILER_MAGIC)
        .expect("V9M2 magic present");
    let legacy = &saved[..pos];
    let mut loaded_legacy = make_test_world();
    load_full_bytes(&mut loaded_legacy, legacy).expect("legacy pre-V9M2 load succeeds");
    assert_eq!(loaded_legacy.gov_mech.len(), loaded_legacy.n_countries);
    assert!(loaded_legacy.camps.is_empty());
    assert!(loaded_legacy.world_news.is_empty());

    // Quick sanity: step 52 weeks cleanly with zero NaN
    let t0 = std::time::Instant::now();
    for _ in 0..52 {
        step_week(&mut loaded);
    }
    let dt_ms = t0.elapsed().as_secs_f64() * 1000.0;
    assert!(dt_ms < 5_000.0);
    for c in 0..loaded.n_countries {
        assert!(loaded.country_treasury[c].is_finite());
        assert!(loaded.gov_mech[c].meter.is_finite());
    }
    let _ = engine::OP_GOV_ACTION;
}
