//! Functional core façade (Phase 1/2).
//!
//! Planning is read-only and returns a `Plan`; `apply_plan` is the only writer.
//! Host IO, scripts, wall-clock and randomness are deliberately absent here.

use super::*;
use serde_json::{json, Value};

/// Environment for pure planning. The shell provides time/seed; the domain never
/// reads a clock or a global RNG.
#[derive(Clone, Debug)]
pub struct StepEnv {
    pub tick: u64,
    pub seed: u64,
}

/// Domain failures are typed; they must not cross into state mutation.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DomainError {
    StockUnderflow {
        key: String,
        current: i64,
        delta: i64,
    },
    InvalidBudget(String),
}

impl std::fmt::Display for DomainError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::StockUnderflow {
                key,
                current,
                delta,
            } => {
                write!(f, "库存不足: {key} 当前 {current}, 需要调整 {delta}")
            }
            Self::InvalidBudget(message) => write!(f, "预算无效: {message}"),
        }
    }
}

impl std::error::Error for DomainError {}

#[derive(Clone, Debug)]
pub struct PlannedEvent {
    pub kind: String,
    pub source: Option<EntityId>,
    pub data: Value,
}

#[derive(Clone, Debug)]
pub enum PatchOp {
    SetFlag {
        flag: String,
        value: bool,
    },
    AdjustStock {
        key: String,
        delta: i64,
    },
    StartQuest {
        quest: String,
    },
    SetZone {
        zone: String,
    },
    GiveItem {
        actor: EntityId,
        item: String,
        count: u32,
    },
    OpenDoor {
        target: EntityId,
    },
    SetPolicy {
        policy: String,
        emit: bool,
    },
    AdjustFactionTrust {
        faction: String,
        delta: i32,
    },
    SetZoneResources {
        zone: String,
        battery_kwh: f32,
        water_m3: f32,
    },
    MoveIntent {
        intent: [f32; 2],
    },
    SetPath {
        path: Vec<[f32; 2]>,
        path_index: usize,
    },
    EnterZone {
        zone: String,
        x: f32,
        z: f32,
    },
    MoveProp {
        target: EntityId,
        x: f32,
        z: f32,
    },
    RepairGridLink {
        link: String,
    },
    TransferResource {
        from_zone: String,
        to_zone: String,
        resource: ResourceKind,
        amount: f32,
    },
    Pickup {
        actor: EntityId,
        target: EntityId,
    },
    Interact {
        actor: EntityId,
        target: EntityId,
    },
    Talk {
        actor: EntityId,
        target: EntityId,
    },
    ChooseDialogue {
        dialogue: String,
        node: String,
        choice: usize,
    },
    SocialAction {
        actor: EntityId,
        target: Option<EntityId>,
        action: String,
    },
}

#[derive(Clone, Debug, Default)]
pub struct StatePatch {
    pub ops: Vec<PatchOp>,
}

impl StatePatch {
    pub fn is_empty(&self) -> bool {
        self.ops.is_empty()
    }
}

#[derive(Clone, Debug)]
pub enum Effect {
    HostEvent(Value),
    CallScript(Value),
    PersistCheckpoint(String),
}

#[derive(Clone, Debug, Default)]
pub struct Plan {
    pub patch: StatePatch,
    pub events: Vec<PlannedEvent>,
    pub effects: Vec<Effect>,
    pub diagnostics: Vec<String>,
}

impl Plan {
    pub fn is_noop(&self) -> bool {
        self.patch.is_empty() && self.events.is_empty() && self.effects.is_empty()
    }
}

/// Small projection of the mutable state touched by currently migrated commands.
/// It lets `plan_tick` validate dependent commands sequentially without cloning
/// the whole ECS.
#[derive(Clone, Debug)]
struct ProjectedState {
    stocks: BTreeMap<String, i64>,
    flags: BTreeMap<String, bool>,
    zone: String,
    started_quests: std::collections::BTreeSet<String>,
}

impl ProjectedState {
    fn from_world(world: &World) -> Self {
        Self {
            stocks: world.stocks.clone(),
            flags: world.narrative.flags.clone(),
            zone: world.zone_id.clone(),
            started_quests: world
                .narrative
                .quests
                .iter()
                .filter(|(_, state)| state.active)
                .map(|(id, _)| id.clone())
                .collect(),
        }
    }

    fn apply(&mut self, plan: &Plan) {
        for op in &plan.patch.ops {
            match op {
                PatchOp::SetFlag { flag, value } => {
                    self.flags.insert(flag.clone(), *value);
                }
                PatchOp::AdjustStock { key, delta } => {
                    let value = self
                        .stocks
                        .get(key)
                        .copied()
                        .unwrap_or(0)
                        .saturating_add(*delta);
                    self.stocks.insert(key.clone(), value);
                }
                PatchOp::StartQuest { quest } => {
                    self.started_quests.insert(quest.clone());
                }
                PatchOp::SetZone { zone } => {
                    self.zone = zone.clone();
                }
                PatchOp::GiveItem { .. }
                | PatchOp::OpenDoor { .. }
                | PatchOp::SetPolicy { .. }
                | PatchOp::AdjustFactionTrust { .. }
                | PatchOp::SetZoneResources { .. }
                | PatchOp::MoveIntent { .. }
                | PatchOp::SetPath { .. }
                | PatchOp::EnterZone { .. }
                | PatchOp::MoveProp { .. }
                | PatchOp::RepairGridLink { .. }
                | PatchOp::TransferResource { .. }
                | PatchOp::Pickup { .. }
                | PatchOp::Interact { .. }
                | PatchOp::Talk { .. }
                | PatchOp::ChooseDialogue { .. }
                | PatchOp::SocialAction { .. } => {}
            }
        }
    }
}

/// Read-only planning for a supported command. `None` means "not migrated yet",
/// which lets the imperative shell keep the old path during incremental migration.
pub fn plan_command(world: &World, command: &Command) -> Result<Option<Plan>, DomainError> {
    let projected = ProjectedState::from_world(world);
    plan_command_with(world, command, &projected)
}

fn plan_command_with(
    world: &World,
    command: &Command,
    projected: &ProjectedState,
) -> Result<Option<Plan>, DomainError> {
    match command {
        Command::SetFlag { flag, value } => {
            let old = projected.flags.get(flag).copied().unwrap_or(false);
            if old == *value {
                return Ok(Some(Plan::default()));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::SetFlag {
                        flag: flag.clone(),
                        value: *value,
                    }],
                },
                events: vec![PlannedEvent {
                    kind: "flag_changed".to_string(),
                    source: None,
                    data: json!({"flag": flag, "value": value}),
                }],
                ..Plan::default()
            }))
        }
        Command::Emit { event } => Ok(Some(Plan {
            events: vec![PlannedEvent {
                kind: event.clone(),
                source: None,
                data: json!({}),
            }],
            ..Plan::default()
        })),
        Command::Toast { actor, text } => Ok(Some(Plan {
            events: vec![PlannedEvent {
                kind: "toast".to_string(),
                source: *actor,
                data: json!({"text": world.localize(text)}),
            }],
            ..Plan::default()
        })),
        Command::PlaySound { id } => Ok(Some(Plan {
            events: vec![PlannedEvent {
                kind: "sound".to_string(),
                source: None,
                data: json!({"id": id}),
            }],
            ..Plan::default()
        })),
        Command::StartQuest { quest } => {
            if !world.narrative.quest_defs.contains_key(quest) {
                return Err(DomainError::InvalidBudget(format!("任务不存在: {quest}")));
            }
            if projected.started_quests.contains(quest) {
                return Ok(Some(Plan::default()));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::StartQuest {
                        quest: quest.clone(),
                    }],
                },
                ..Plan::default()
            }))
        }
        Command::ActivateZone { zone } => {
            if !world.pack.zones.contains_key(zone) {
                return Err(DomainError::InvalidBudget(format!("区域不存在: {zone}")));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::SetZone { zone: zone.clone() }],
                },
                events: vec![PlannedEvent {
                    kind: "zone_activated".to_string(),
                    source: None,
                    data: json!({"zone": zone}),
                }],
                ..Plan::default()
            }))
        }
        Command::GiveItem { actor, item, count } => {
            if world.entity(*actor).is_none() {
                return Err(DomainError::InvalidBudget(format!("actor 不存在: {actor}")));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::GiveItem {
                        actor: *actor,
                        item: item.clone(),
                        count: *count,
                    }],
                },
                events: vec![PlannedEvent {
                    kind: "item_acquired".to_string(),
                    source: Some(*actor),
                    data: json!({"item": item, "count": count}),
                }],
                ..Plan::default()
            }))
        }
        Command::OpenDoor { target } => {
            let Some(entity) = world.entity(*target) else {
                return Err(DomainError::InvalidBudget(format!(
                    "target 不存在: {target}"
                )));
            };
            if entity.door.is_none() {
                return Err(DomainError::InvalidBudget(format!(
                    "target 不是门: {target}"
                )));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::OpenDoor { target: *target }],
                },
                events: vec![PlannedEvent {
                    kind: "door_opened".to_string(),
                    source: Some(*target),
                    data: json!({"target": target}),
                }],
                ..Plan::default()
            }))
        }
        Command::SetSystemPolicy { policy } => {
            let Some(_) = world.systems else {
                return Err(DomainError::InvalidBudget(
                    "当前内容包未启用 L5 世界系统".to_string(),
                ));
            };
            if !["balance", "irrigate", "compute", "profit", "commons"].contains(&policy.as_str()) {
                return Err(DomainError::InvalidBudget(format!(
                    "未知能源策略: {policy}"
                )));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::SetPolicy {
                        policy: policy.clone(),
                        emit: true,
                    }],
                },
                ..Plan::default()
            }))
        }
        Command::SetInitialPolicy { policy } => {
            let Some(_) = world.systems else {
                return Err(DomainError::InvalidBudget(
                    "当前内容包未启用 L5 世界系统".to_string(),
                ));
            };
            if !["balance", "irrigate", "compute", "profit", "commons"].contains(&policy.as_str()) {
                return Err(DomainError::InvalidBudget(format!(
                    "未知能源策略: {policy}"
                )));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::SetPolicy {
                        policy: policy.clone(),
                        emit: false,
                    }],
                },
                ..Plan::default()
            }))
        }
        Command::AdjustFactionTrust { faction, delta } => {
            let Some(social) = world.social.as_ref() else {
                return Err(DomainError::InvalidBudget(
                    "当前内容包未启用 L4 社会层".to_string(),
                ));
            };
            if !social.snapshot().factions.contains_key(faction) {
                return Err(DomainError::InvalidBudget(format!("派系不存在: {faction}")));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::AdjustFactionTrust {
                        faction: faction.clone(),
                        delta: *delta,
                    }],
                },
                ..Plan::default()
            }))
        }
        Command::SetZoneResources {
            zone,
            battery_kwh,
            water_m3,
        } => {
            if !battery_kwh.is_finite() || !water_m3.is_finite() {
                return Err(DomainError::InvalidBudget(
                    "资源量必须是有限数值".to_string(),
                ));
            }
            if !world.zone_grids.contains_key(zone) {
                return Err(DomainError::InvalidBudget(format!(
                    "Zone 电网尚未初始化: {zone}"
                )));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::SetZoneResources {
                        zone: zone.clone(),
                        battery_kwh: *battery_kwh,
                        water_m3: *water_m3,
                    }],
                },
                ..Plan::default()
            }))
        }
        Command::EnterZone { zone, x, z } => {
            if !x.is_finite() || !z.is_finite() {
                return Err(DomainError::InvalidBudget(
                    "zone 入口坐标必须是有限数值".to_string(),
                ));
            }
            if !world.pack.zones.contains_key(zone) {
                return Err(DomainError::InvalidBudget(format!("区域不存在: {zone}")));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::EnterZone {
                        zone: zone.clone(),
                        x: *x,
                        z: *z,
                    }],
                },
                ..Plan::default()
            }))
        }
        Command::MoveProp { target, x, z } => {
            if !x.is_finite() || !z.is_finite() {
                return Err(DomainError::InvalidBudget(
                    "move_prop 输入必须是有限数值".to_string(),
                ));
            }
            let Some(entity) = world.entity(*target) else {
                return Err(DomainError::InvalidBudget(format!(
                    "target 不存在: {target}"
                )));
            };
            if entity.kind != EntityKind::Prop {
                return Err(DomainError::InvalidBudget(format!(
                    "target 不是 Prop: {target}"
                )));
            }
            if entity.tags.iter().any(|tag| tag == "door") {
                return Err(DomainError::InvalidBudget(
                    "门请使用 open_door，不要用 move_prop".to_string(),
                ));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::MoveProp {
                        target: *target,
                        x: *x,
                        z: *z,
                    }],
                },
                ..Plan::default()
            }))
        }
        Command::TransferResource {
            from_zone,
            to_zone,
            resource,
            amount,
        } => {
            if from_zone == to_zone {
                return Err(DomainError::InvalidBudget(
                    "源 Zone 与目标 Zone 相同".to_string(),
                ));
            }
            if !amount.is_finite() || *amount <= 0.0 {
                return Err(DomainError::InvalidBudget("转移量必须是正数".to_string()));
            }
            let Some(from) = world.zone_grids.get(from_zone) else {
                return Err(DomainError::InvalidBudget(format!(
                    "源 Zone 没有 local_grid: {from_zone}"
                )));
            };
            if !world
                .pack
                .zones
                .get(to_zone)
                .and_then(|z| z.local_grid.as_ref())
                .is_some()
            {
                return Err(DomainError::InvalidBudget(format!(
                    "目标 Zone 没有 local_grid: {to_zone}"
                )));
            }
            let available = match resource {
                ResourceKind::Power => from.battery_kwh,
                ResourceKind::Water => from.water_m3,
            };
            let moved = amount.min(available);
            if moved <= 0.0 {
                return Err(DomainError::InvalidBudget("源 Zone 资源不足".to_string()));
            }
            let link_key = format!("{from_zone}>{to_zone}");
            let (factor, link_offline) = world
                .grid_links
                .get(&link_key)
                .map(|link| {
                    (
                        link.capacity_factor,
                        link.offline && link.until_tick > world.spacetime.tick,
                    )
                })
                .unwrap_or((1.0, false));
            if link_offline {
                return Err(DomainError::InvalidBudget(format!(
                    "联络线故障：{link_key} 暂不可用"
                )));
            }
            let limit = match resource {
                ResourceKind::Power => 10.0,
                ResourceKind::Water => 4.0,
            } * factor;
            let key = World::dispatch_key(from_zone, to_zone, *resource);
            let used = world.dispatch_usage.get(&key).copied().unwrap_or(0.0);
            if used + moved > limit {
                return Err(DomainError::InvalidBudget(format!(
                    "线路容量不足：本窗口已用 {used:.1}/{limit:.1}"
                )));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::TransferResource {
                        from_zone: from_zone.clone(),
                        to_zone: to_zone.clone(),
                        resource: *resource,
                        amount: *amount,
                    }],
                },
                ..Plan::default()
            }))
        }
        Command::RepairGridLink { link } => {
            let Some(state) = world.grid_links.get(link) else {
                return Err(DomainError::InvalidBudget(format!(
                    "联络线不存在或未故障: {link}"
                )));
            };
            if !state.offline || state.until_tick <= world.spacetime.tick {
                return Err(DomainError::InvalidBudget(format!(
                    "联络线未处于故障状态: {link}"
                )));
            }
            let Some(grid) = world.zone_grids.get(&world.zone_id) else {
                return Err(DomainError::InvalidBudget(
                    "当前 Zone 没有 local_grid，无法抢修".to_string(),
                ));
            };
            if grid.battery_kwh < 2.0 {
                return Err(DomainError::InvalidBudget(
                    "抢修需要当前 Zone 至少 2 kWh".to_string(),
                ));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::RepairGridLink { link: link.clone() }],
                },
                ..Plan::default()
            }))
        }
        Command::Interact { actor, target } => {
            world
                .ensure_interaction_range(*actor, *target)
                .map_err(DomainError::InvalidBudget)?;
            let actor_entity = world
                .entity(*actor)
                .map(Entity::from)
                .ok_or_else(|| format!("actor 不存在: {actor}"))
                .map_err(DomainError::InvalidBudget)?;
            let target_entity = world
                .entity(*target)
                .map(Entity::from)
                .ok_or_else(|| format!("target 不存在: {target}"))
                .map_err(DomainError::InvalidBudget)?;
            if let Some(condition) = world.zone_conditions.get(&world.zone_id) {
                if condition.until_tick > world.spacetime.tick && condition.facilities_offline {
                    let blocked = target_entity.kind == EntityKind::Prop
                        && target_entity.tags.iter().any(|tag| tag == "pressure")
                        && !target_entity.tags.iter().any(|tag| tag == "travel");
                    if blocked {
                        return Err(DomainError::InvalidBudget(
                            "区域设施离线：等待压力事件结束".to_string(),
                        ));
                    }
                }
            }
            let _ = actor_entity;
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::Interact {
                        actor: *actor,
                        target: *target,
                    }],
                },
                ..Plan::default()
            }))
        }
        Command::Talk { actor, target } => {
            world
                .ensure_interaction_range(*actor, *target)
                .map_err(DomainError::InvalidBudget)?;
            if world.entity(*actor).is_none() {
                return Err(DomainError::InvalidBudget(format!("actor 不存在: {actor}")));
            }
            if world.entity(*target).is_none() {
                return Err(DomainError::InvalidBudget(format!(
                    "target 不存在: {target}"
                )));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::Talk {
                        actor: *actor,
                        target: *target,
                    }],
                },
                ..Plan::default()
            }))
        }
        Command::ChooseDialogue {
            dialogue,
            node,
            choice,
        } => {
            let Some(dialogue_def) = world.narrative.dialogue(dialogue) else {
                return Err(DomainError::InvalidBudget(format!(
                    "对话不存在: {dialogue}"
                )));
            };
            let Some(node_def) = dialogue_def.nodes.get(node) else {
                return Err(DomainError::InvalidBudget(format!(
                    "对话节点不存在: {node}"
                )));
            };
            if node_def.choices.get(*choice).is_none() {
                return Err(DomainError::InvalidBudget(format!(
                    "对话选项越界: {choice}"
                )));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::ChooseDialogue {
                        dialogue: dialogue.clone(),
                        node: node.clone(),
                        choice: *choice,
                    }],
                },
                ..Plan::default()
            }))
        }
        Command::SocialAction {
            actor,
            target,
            action,
        } => {
            if world.social.is_none() {
                return Err(DomainError::InvalidBudget(
                    "当前内容包未启用 L4 社会层".to_string(),
                ));
            }
            if !["support", "thank", "propose", "mediate", "insult"].contains(&action.as_str()) {
                return Err(DomainError::InvalidBudget(format!(
                    "未知 social action: {action}"
                )));
            }
            if target.is_none() {
                return Err(DomainError::InvalidBudget(
                    "social action 缺少 target".to_string(),
                ));
            }
            if let Some(target) = target {
                world
                    .ensure_interaction_range(*actor, *target)
                    .map_err(DomainError::InvalidBudget)?;
            }
            if world.entity(*actor).is_none() {
                return Err(DomainError::InvalidBudget(format!("actor 不存在: {actor}")));
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::SocialAction {
                        actor: *actor,
                        target: *target,
                        action: action.clone(),
                    }],
                },
                ..Plan::default()
            }))
        }
        Command::Pickup { actor, target } => {
            world
                .ensure_interaction_range(*actor, *target)
                .map_err(DomainError::InvalidBudget)?;
            let target_entity = world
                .entity(*target)
                .map(Entity::from)
                .ok_or_else(|| format!("target 不存在: {target}"))
                .map_err(DomainError::InvalidBudget)?;
            if target_entity.kind != EntityKind::Item {
                return Err(DomainError::InvalidBudget(format!(
                    "target 不是可拾取物品: {target}"
                )));
            }
            let item = target_entity.content_id.clone();
            let pack_id = target.pack();
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::Pickup {
                        actor: *actor,
                        target: *target,
                    }],
                },
                events: vec![
                    PlannedEvent {
                        kind: "item_acquired".to_string(),
                        source: Some(*actor),
                        data: json!({"item": item, "count": 1, "source": target_entity.persistent_id}),
                    },
                    PlannedEvent {
                        kind: "entity_despawned".to_string(),
                        source: None,
                        data: json!({"content_id": target_entity.content_id, "entity": pack_id}),
                    },
                ],
                ..Plan::default()
            }))
        }
        Command::Move { actor, x, z } => {
            if !x.is_finite() || !z.is_finite() {
                return Err(DomainError::InvalidBudget(
                    "move 输入必须是有限数值".to_string(),
                ));
            }
            if world.entity(*actor).is_none() {
                return Err(DomainError::InvalidBudget(format!("actor 不存在: {actor}")));
            }
            let len = (x * x + z * z).sqrt();
            let intent = if len > 1.0 {
                [x / len, z / len]
            } else {
                [*x, *z]
            };
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::MoveIntent { intent }],
                },
                ..Plan::default()
            }))
        }
        Command::MoveTo { actor, x, z } => {
            if !x.is_finite() || !z.is_finite() {
                return Err(DomainError::InvalidBudget(
                    "move_to 输入必须是有限数值".to_string(),
                ));
            }
            let entity = world
                .entity(*actor)
                .ok_or_else(|| format!("actor 不存在: {actor}"))
                .map_err(DomainError::InvalidBudget)?;
            let from = [entity.transform.position[0], entity.transform.position[2]];
            let open_boxes = world.open_door_boxes();
            let path = world
                .spacetime
                .find_path_with_open(from, [*x, *z], &open_boxes)
                .ok_or_else(|| {
                    DomainError::InvalidBudget(format!(
                        "区域 {} 无法从 {from:?} 寻路到 ({x}, {z})",
                        world.zone_id
                    ))
                })?;
            let path_index = if path.len() > 1 { 1 } else { 0 };
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::SetPath { path, path_index }],
                },
                ..Plan::default()
            }))
        }
        Command::AdjustStock { key, delta } => {
            let current = projected.stocks.get(key).copied().unwrap_or(0);
            let next = current.saturating_add(*delta);
            if next < 0 {
                return Err(DomainError::StockUnderflow {
                    key: key.clone(),
                    current,
                    delta: *delta,
                });
            }
            Ok(Some(Plan {
                patch: StatePatch {
                    ops: vec![PatchOp::AdjustStock {
                        key: key.clone(),
                        delta: *delta,
                    }],
                },
                events: vec![PlannedEvent {
                    kind: "stock_changed".to_string(),
                    source: None,
                    data: json!({"key": key, "delta": delta, "value": next}),
                }],
                ..Plan::default()
            }))
        }
        _ => Ok(None),
    }
}

/// Apply a pre-validated plan. This function performs no business decisions and
/// no IO; it only writes the patch and emits already-planned events.
pub fn apply_plan(world: &mut World, plan: Plan) {
    for op in plan.patch.ops {
        match op {
            PatchOp::SetFlag { flag, value } => {
                world.narrative.flags.insert(flag, value);
            }
            PatchOp::AdjustStock { key, delta } => {
                let current = world.stocks.get(&key).copied().unwrap_or(0);
                world.stocks.insert(key, current.saturating_add(delta));
            }
            PatchOp::StartQuest { quest } => {
                if let Err(error) = world.start_quest(&quest) {
                    world.last_error = Some(format!("plan start_quest: {error}"));
                }
            }
            PatchOp::SetZone { zone } => {
                world.zone_id = zone;
            }
            PatchOp::GiveItem { actor, item, count } => {
                if let Some(mut entity) = world.entity_mut(actor) {
                    subject::give_item_mut(&mut entity, &item, count);
                }
            }
            PatchOp::OpenDoor { target } => {
                if let Some(mut entity) = world.entity_mut(target) {
                    if let Some(door) = entity.door.as_mut() {
                        door.open = true;
                    }
                }
            }
            PatchOp::SetPolicy { policy, emit } => {
                if let Some(systems) = world.systems.as_mut() {
                    if let Ok((kind, data)) = systems.set_policy(&policy) {
                        if emit {
                            world.emit(kind, None, data);
                        }
                    }
                }
            }
            PatchOp::AdjustFactionTrust { faction, delta } => {
                if let Some(social) = world.social.as_ref() {
                    if let Ok(step) = social.plan_faction_trust(&faction, delta) {
                        if let Some(social) = world.social.as_mut() {
                            let events = social.apply_step(step);
                            world.apply_social(events);
                        }
                    }
                }
            }
            PatchOp::SetZoneResources {
                zone,
                battery_kwh,
                water_m3,
            } => {
                let _ = world.set_zone_resources(&zone, battery_kwh, water_m3);
            }
            PatchOp::MoveIntent { intent } => {
                world.spacetime.move_intent = intent;
            }
            PatchOp::SetPath { path, path_index } => {
                world.spacetime.path = path;
                world.spacetime.path_index = path_index;
                world.spacetime.move_intent = [0.0, 0.0];
            }
            PatchOp::EnterZone { zone, x, z } => {
                if let Err(error) = world.enter_zone(&zone, x, z) {
                    world.last_error = Some(format!("plan enter_zone: {error}"));
                }
            }
            PatchOp::MoveProp { target, x, z } => {
                if let Err(error) = world.command_move_prop(target, x, z) {
                    world.last_error = Some(format!("plan move_prop: {error}"));
                }
            }
            PatchOp::RepairGridLink { link } => {
                if let Err(error) = world.repair_grid_link(&link) {
                    world.last_error = Some(format!("plan repair_grid_link: {error}"));
                }
            }
            PatchOp::TransferResource {
                from_zone,
                to_zone,
                resource,
                amount,
            } => {
                let _ = world.transfer_resource(&from_zone, &to_zone, resource, amount, false);
            }
            PatchOp::Pickup { actor, target } => {
                if let Some(target_entity) = world.entity(target).map(Entity::from) {
                    if let Some(mut actor_entity) = world.entity_mut(actor) {
                        let _ = subject::pickup_item_mut(&mut actor_entity, &target_entity);
                    }
                    world.despawn(target);
                }
            }
            PatchOp::Interact { actor, target } => {
                let _ = world.command_interact(actor, target);
            }
            PatchOp::Talk { actor, target } => {
                let _ = world.command_talk(actor, target);
            }
            PatchOp::ChooseDialogue {
                dialogue,
                node,
                choice,
            } => {
                let _ = world.command_choose_dialogue(&dialogue, &node, choice);
            }
            PatchOp::SocialAction {
                actor,
                target,
                action,
            } => {
                let _ = world.command_social(actor, target, &action);
            }
        }
    }
    for event in plan.events {
        world.emit(&event.kind, event.source, event.data);
    }
}

impl World {
    /// Preview a supported command without mutating the world.
    pub fn plan_command(&self, command: &Command) -> Result<Option<Plan>, DomainError> {
        plan_command(self, command)
    }

    /// Commit an already-planned patch. The plan must come from `plan_command`.
    pub fn apply_plan(&mut self, plan: Plan) {
        apply_plan(self, plan);
    }

    /// Convenience: plan + apply a supported command. Returns false when the
    /// command is not migrated yet.
    /// Preview a batch of commands. The returned plan is not committed.
    pub fn plan_tick(&self, commands: &[Command]) -> Result<Plan, DomainError> {
        plan_tick(self, commands)
    }

    pub fn run_functional_command(&mut self, command: &Command) -> Result<bool, DomainError> {
        match self.plan_command(command)? {
            Some(plan) => {
                self.apply_plan(plan);
                Ok(true)
            }
            None => Ok(false),
        }
    }
}

/// Plan a batch of commands sequentially against a small projected state.
/// Unsupported commands produce a diagnostic but keep the already-planned prefix;
/// they are not applied by this function.
pub fn plan_tick(world: &World, commands: &[Command]) -> Result<Plan, DomainError> {
    let mut projected = ProjectedState::from_world(world);
    let mut plan = Plan::default();
    for command in commands {
        match plan_command_with(world, command, &projected)? {
            Some(next) => {
                projected.apply(&next);
                plan.patch.ops.extend(next.patch.ops);
                plan.events.extend(next.events);
                plan.effects.extend(next.effects);
                plan.diagnostics.extend(next.diagnostics);
            }
            None => plan
                .diagnostics
                .push(format!("command not migrated: {command:?}")),
        }
    }
    Ok(plan)
}
