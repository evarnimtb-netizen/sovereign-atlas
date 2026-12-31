//! v9.0 Wave 2 integration tests: 16 Law Groups + live Varn Political Engine + V9P1 save/load.

use sim_core::catalog::{LAW_CATEGORY_COUNT, LAW_TO_VARN_AXIS, VARN_AXIS_TO_LAW};
use sim_core::engine::{
    apply_command, load_full_bytes, save_full_bytes, step_week, OP_CALL_EARLY_ASSEMBLY,
    OP_ENFORCE_DISCIPLINE_PURGE, OP_SET_PLAYER_COUNTRY, OP_SPONSOR_PRESS_ON_ISSUE,
    OP_START_LAW_ENACTMENT,
};
use sim_core::state::SimState;
use sim_core::varn::Tier;

#[test]
fn v9_wave2_16_laws_varn_hydration_verbs_and_v9p1_save() {
    assert_eq!(LAW_CATEGORY_COUNT, 16);
    for cat in 0..16 {
        let ax = LAW_TO_VARN_AXIS[cat];
        assert_eq!(VARN_AXIS_TO_LAW[ax], cat, "bijection broken at cat={cat}");
    }

    let mut st = SimState::new(16, 8, 1667);
    for s in 0..16 {
        st.state_owner[s] = (s / 2) as i32;
        st.bld_level[SimState::bld_idx(s, 0)] = 2.0;
        for p in 0..12 {
            st.pop_count[SimState::pop_idx(s, p)] = 2_000.0;
        }
    }

    // Step 12 weeks so Varn runs with live economy
    for _ in 0..12 {
        step_week(&mut st);
    }
    assert_eq!(st.varn.countries[0].tier, Tier::Full);
    assert!(st.varn.countries[0].summary().parties_alive >= 3);

    // Enact one of the new laws (category 12: Education & Schools -> option 2)
    apply_command(&mut st, OP_START_LAW_ENACTMENT, 0, 12 | (2 << 8), 0.0);
    if st.country_votes[0].active {
        let vid = st.country_votes[0].id;
        apply_command(&mut st, sim_core::engine::OP_RESOLVE_LAW_VOTE, 0 | (1 << 16), vid as i32, 0.0);
    }
    assert!(st.country_enactments[0].active);
    assert_eq!(st.country_enactments[0].category, 12);

    // Switch player to country 7 (which starts as Standard) -> hydrates deterministically to Full
    assert_eq!(st.varn.countries[7].tier, Tier::Standard);
    apply_command(&mut st, OP_SET_PLAYER_COUNTRY, 7, 0, 0.0);
    assert_eq!(st.varn.countries[7].tier, Tier::Full);
    assert_eq!(st.varn.countries[7].agent_count(), 320);

    // Exercise player verbs
    apply_command(&mut st, OP_SPONSOR_PRESS_ON_ISSUE, 0, 8, 1.0);
    apply_command(&mut st, OP_CALL_EARLY_ASSEMBLY, 0, 0, 0.0);
    apply_command(&mut st, OP_ENFORCE_DISCIPLINE_PURGE, 0, 0, 0.0);
    step_week(&mut st);

    // V9P1 save/load roundtrip preserves Varn fingerprint + 16 laws
    let fp_before = st.varn.fingerprint();
    let saved = save_full_bytes(&st);
    let mut loaded = SimState::new(16, 8, 999);
    load_full_bytes(&mut loaded, &saved).expect("V9P1 load");
    assert_eq!(loaded.varn.fingerprint(), fp_before);
    assert_eq!(loaded.country_laws.len(), 8 * 16);
}
