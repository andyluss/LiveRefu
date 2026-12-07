use std::path::PathBuf;
use world_core::command::ResourceKind;
use world_core::{run_trace, Command, ScriptHost, World};
use world_pack::Pack;

fn demo_pack() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../data/demo.harbor")
}

fn orbital_pack() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../lab/orbital-commons/content")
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
fn emit_toast_and_zone_are_planned() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let before = world.state_hash();
    let plan = world
        .plan_tick(&[
            Command::Emit {
                event: "test.functional".to_string(),
            },
            Command::Toast {
                actor: None,
                text: "functional toast".to_string(),
            },
        ])
        .unwrap();
    assert_eq!(world.state_hash(), before);
    assert_eq!(plan.events.len(), 2);
    assert!(plan.diagnostics.is_empty());
    world.apply_plan(plan);
    assert!(world.events.iter().any(|e| e.kind == "test.functional"));
}

#[test]
fn plan_tick_validates_dependent_stock_commands_sequentially() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let world = World::from_pack(&pack, hash).unwrap();
    let result = world.plan_tick(&[
        Command::AdjustStock {
            key: "coal".to_string(),
            delta: 3,
        },
        Command::AdjustStock {
            key: "coal".to_string(),
            delta: -4,
        },
    ]);
    assert!(result.is_err(), "projected 3 - 4 must underflow");
}

#[test]
fn plan_tick_covers_all_commands_without_diagnostics() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let world = World::from_pack(&pack, hash).unwrap();
    let player = world.snapshot().player;
    let plan = world
        .plan_tick(&[
            Command::Interact {
                actor: player,
                target: player,
            },
            Command::Talk {
                actor: player,
                target: player,
            },
        ])
        .unwrap();
    assert_eq!(plan.patch.ops.len(), 2);
    assert!(plan.diagnostics.is_empty());
}

#[test]
fn start_quest_is_validated_before_apply() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let before = world
        .snapshot()
        .quests
        .get("quest.coffee_break")
        .map(|q| q.active);
    let plan = world
        .plan_command(&Command::StartQuest {
            quest: "quest.coffee_break".to_string(),
        })
        .unwrap()
        .expect("start quest should be migrated");
    assert_eq!(
        world
            .snapshot()
            .quests
            .get("quest.coffee_break")
            .map(|q| q.active),
        before
    );
    world.apply_plan(plan);
    assert_eq!(
        world
            .snapshot()
            .quests
            .get("quest.coffee_break")
            .map(|q| q.active),
        Some(true)
    );
    let invalid = world.plan_command(&Command::StartQuest {
        quest: "quest.missing".to_string(),
    });
    assert!(invalid.is_err());
}

#[test]
fn give_item_plans_inventory_and_event() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let player = world.snapshot().player;
    let plan = world
        .plan_command(&Command::GiveItem {
            actor: player,
            item: "test.coin".to_string(),
            count: 2,
        })
        .unwrap()
        .expect("give item migrated");
    assert_eq!(plan.events[0].kind, "item_acquired");
    world.apply_plan(plan);
    let snapshot = world.snapshot();
    let found = snapshot
        .entities
        .iter()
        .find(|entity| entity.id == player)
        .and_then(|entity| {
            entity
                .inventory
                .iter()
                .find(|stack| stack.item == "test.coin")
        });
    assert_eq!(found.map(|stack| stack.count), Some(2));
}

#[test]
fn open_door_rejects_non_door_without_mutation() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let player = world.snapshot().player;
    let before = world.state_hash();
    let result = world.plan_command(&Command::OpenDoor { target: player });
    assert!(result.is_err());
    assert_eq!(world.state_hash(), before);
}

#[test]
fn l4_l5_commands_are_planned_and_committed() {
    let pack = Pack::load_dir(orbital_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let social = world.snapshot().social.expect("orbital has social");
    let faction = social
        .factions
        .keys()
        .next()
        .expect("orbital has factions")
        .clone();
    let before = social.factions[&faction].trust;
    let plan = world
        .plan_command(&Command::AdjustFactionTrust {
            faction: faction.clone(),
            delta: 5,
        })
        .unwrap()
        .expect("trust migrated");
    world.apply_plan(plan);
    assert_eq!(
        world.snapshot().social.unwrap().factions[&faction].trust,
        before + 5
    );

    let policy = world
        .plan_command(&Command::SetSystemPolicy {
            policy: "commons".to_string(),
        })
        .unwrap()
        .expect("policy migrated");
    world.apply_plan(policy);
    assert_eq!(world.snapshot().systems.unwrap().policy, "commons");
    assert!(world
        .plan_command(&Command::SetSystemPolicy {
            policy: "bogus".to_string(),
        })
        .is_err());
}

#[test]
fn zone_resources_are_planned_with_bounds() {
    let pack = Pack::load_dir(orbital_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let snapshot = world.snapshot();
    let zone = snapshot
        .zone_grids
        .keys()
        .next()
        .expect("orbital has local grids")
        .clone();
    let plan = world
        .plan_command(&Command::SetZoneResources {
            zone,
            battery_kwh: 3.0,
            water_m3: 4.0,
        })
        .unwrap()
        .expect("resources migrated");
    world.apply_plan(plan);
    let grid = world.snapshot().zone_grids.values().next().unwrap().clone();
    assert!(grid.battery_kwh >= 0.0);
    assert!(grid.water_m3 >= 0.0);
    assert!(world
        .plan_command(&Command::SetZoneResources {
            zone: "zone.missing".to_string(),
            battery_kwh: 1.0,
            water_m3: 1.0,
        })
        .is_err());
}

#[test]
fn move_intent_is_planned_and_normalized() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let player = world.snapshot().player;
    let before = world.state_hash();
    let plan = world
        .plan_command(&Command::Move {
            actor: player,
            x: 2.0,
            z: 0.0,
        })
        .unwrap()
        .expect("move migrated");
    assert_eq!(world.state_hash(), before);
    world.apply_plan(plan);
    let after = world.snapshot();
    assert!((after.move_intent[0] - 1.0).abs() < 1e-5);
    assert!(world
        .plan_command(&Command::Move {
            actor: player,
            x: f32::NAN,
            z: 0.0,
        })
        .is_err());
}

#[test]
fn move_to_plans_path_without_mutation() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let player = world.snapshot().player;
    let before = world.state_hash();
    let plan = world
        .plan_command(&Command::MoveTo {
            actor: player,
            x: 0.0,
            z: 0.0,
        })
        .unwrap()
        .expect("move_to migrated");
    assert_eq!(world.state_hash(), before);
    assert!(!plan.patch.is_empty());
    world.apply_plan(plan);
    assert!(!world.snapshot().path.is_empty());
}

#[test]
fn enter_zone_is_validated_and_committed() {
    let pack = Pack::load_dir(orbital_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let current = world.snapshot().zone_id;
    let target = pack
        .zones
        .keys()
        .find(|zone| **zone != current)
        .expect("orbital has another zone")
        .clone();
    let before = world.state_hash();
    let plan = world
        .plan_command(&Command::EnterZone {
            zone: target.clone(),
            x: 0.0,
            z: 0.0,
        })
        .unwrap()
        .expect("enter zone migrated");
    assert_eq!(world.state_hash(), before);
    world.apply_plan(plan);
    assert_eq!(world.snapshot().zone_id, target);
    assert!(world
        .plan_command(&Command::EnterZone {
            zone: "zone.missing".to_string(),
            x: 0.0,
            z: 0.0,
        })
        .is_err());
}

#[test]
fn move_prop_and_repair_validate_before_apply() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let player = world.snapshot().player;
    let before = world.state_hash();
    assert!(world
        .plan_command(&Command::MoveProp {
            target: player,
            x: 0.0,
            z: 0.0,
        })
        .is_err());
    assert!(world
        .plan_command(&Command::RepairGridLink {
            link: "missing".to_string(),
        })
        .is_err());
    assert_eq!(world.state_hash(), before);
}

#[test]
fn transfer_resource_is_validated_and_committed() {
    let pack = Pack::load_dir(orbital_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let snapshot = world.snapshot();
    let mut zones = snapshot.zone_grids.keys().cloned();
    let from_zone = zones.next().expect("source grid");
    let to_zone = zones.next().expect("target grid");
    let before = snapshot.zone_grids[&from_zone].battery_kwh;
    let plan = world
        .plan_command(&Command::TransferResource {
            from_zone: from_zone.clone(),
            to_zone: to_zone.clone(),
            resource: ResourceKind::Power,
            amount: 0.5,
        })
        .unwrap()
        .expect("transfer migrated");
    world.apply_plan(plan);
    let after = world.snapshot();
    assert!(after.zone_grids[&from_zone].battery_kwh <= before);
    assert!(world
        .plan_command(&Command::TransferResource {
            from_zone: from_zone.clone(),
            to_zone: from_zone,
            resource: ResourceKind::Power,
            amount: 1.0,
        })
        .is_err());
}

#[test]
fn pickup_rejects_non_item_without_mutation() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let player = world.snapshot().player;
    let before = world.state_hash();
    assert!(world
        .plan_command(&Command::Pickup {
            actor: player,
            target: player,
        })
        .is_err());
    assert_eq!(world.state_hash(), before);
}

#[test]
fn dialogue_and_social_planning_rejects_invalid_inputs() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let player = world.snapshot().player;
    let before = world.state_hash();
    assert!(world
        .plan_command(&Command::ChooseDialogue {
            dialogue: "dialogue.missing".to_string(),
            node: "start".to_string(),
            choice: 0,
        })
        .is_err());
    assert!(world
        .plan_command(&Command::SocialAction {
            actor: player,
            target: Some(player),
            action: "bogus".to_string(),
        })
        .is_err());
    assert_eq!(world.state_hash(), before);
}

#[test]
fn dialogue_choice_emits_planned_node() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    let before = world.state_hash();
    let plan = world
        .plan_command(&Command::ChooseDialogue {
            dialogue: "dlg.engineer.intro".to_string(),
            node: "greet".to_string(),
            choice: 0,
        })
        .unwrap()
        .expect("dialogue migrated");
    assert_eq!(world.state_hash(), before);
    world.apply_plan(plan);
    assert!(world
        .events
        .iter()
        .any(|event| event.kind == "dialogue_node"));
}

#[test]
fn external_effect_boundary_accepts_commands() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.tick_once();
    assert!(!world.has_pending_script_invocations());
    assert!(world.take_script_invocations().is_empty());
    world.apply_script_commands(vec![Command::SetFlag {
        flag: "test.external_effect".to_string(),
        value: true,
    }]);
    world.tick_once();
    assert_eq!(world.flags().get("test.external_effect"), Some(&true));
}

struct ExternalHost;

impl ScriptHost for ExternalHost {
    fn on_event(&mut self, _context_json: &str) -> Result<Vec<Command>, String> {
        Ok(vec![Command::SetFlag {
            flag: "test.external_host".to_string(),
            value: true,
        }])
    }
}

#[test]
fn host_can_be_detached_and_driven_externally() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.set_script_host(Box::new(ExternalHost));
    world.emit("test.external_trigger", None, serde_json::json!({}));
    assert!(world.has_pending_script_invocations());
    let mut host = world.detach_script_host().expect("host attached");
    world.run_pending_script_effects_with(&mut *host);
    world.tick_once();
    assert_eq!(world.flags().get("test.external_host"), Some(&true));
}

#[test]
fn no_script_host_does_not_serialize_or_queue_context() {
    let pack = Pack::load_dir(demo_pack()).unwrap();
    let hash = pack.hash().unwrap();
    let mut world = World::from_pack(&pack, hash).unwrap();
    world.emit("test.no_scripts", None, serde_json::json!({}));
    assert!(!world.has_pending_script_invocations());
    assert!(world.take_script_invocations().is_empty());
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
