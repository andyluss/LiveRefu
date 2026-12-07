use std::path::PathBuf;
use world_core::{run_trace, Command, World};
use world_pack::Pack;

fn demo_pack() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../data/demo.harbor")
}

#[test]
fn plan_is_pure_and_apply_commits() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let before = world.state_hash();
    let plan = world
        .plan_command(&Command::AdjustStock {
            key: "coal".to_string(),
            delta: 3,
        })
        .unwrap()
        .expect("stock command should be migrated");
    assert_eq!(world.state_hash(), before, "planning must not mutate state");
    assert_eq!(plan.events.len(), 1);
    world.apply_plan(plan);
    let after = world.snapshot();
    assert_eq!(after.stocks.get("coal"), Some(&3));
    assert_ne!(world.state_hash(), before);
}

#[test]
fn underflow_is_rejected_without_mutation() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let before = world.state_hash();
    let result = world.plan_command(&Command::AdjustStock {
        key: "coal".to_string(),
        delta: -1,
    });
    assert!(result.is_err());
    assert_eq!(world.state_hash(), before);
}

#[test]
fn flag_plan_matches_old_event_behavior() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let plan = world
        .plan_command(&Command::SetFlag {
            flag: "test.functional".to_string(),
            value: true,
        })
        .unwrap()
        .unwrap();
    assert_eq!(plan.events[0].kind, "flag_changed");
    world.apply_plan(plan);
    assert_eq!(world.flags().get("test.functional"), Some(&true));
}

#[test]
fn known_trace_stays_deterministic() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let text = std::fs::read_to_string(demo_pack().join("tests/m0.trace.json")).unwrap();
    let trace = serde_json::from_str(&text).unwrap();
    let a = run_trace(&pack, &trace, 60).unwrap();
    let b = run_trace(&pack, &trace, 60).unwrap();
    assert_eq!(a.final_hash, b.final_hash);
}
