use crate::command::{Command, ResourceKind};
use crate::entity::{Collider, Door, Entity, EntityKind, Interactable, ItemStack, Transform};
use crate::event::EventEnvelope;
use crate::ids::EntityId;
use crate::layers::agency::{Agency, BehaviorChange};
use crate::layers::narrative::Narrative;
use crate::layers::social::{event_json, Social, SocialEvent, SocialSnapshot};
use crate::layers::spacetime::{Body, Obstacle, Spacetime};
use crate::layers::subject::{self, DoorInteraction};
use crate::layers::systems::{Systems, SystemsSnapshot};
use crate::rng::Rng;
use crate::script::ScriptHost;
use crate::store::{EntityMut, EntityStore, EntityView};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use world_pack::{
    parse_hhmm, ActionDef, ActorDef, ItemDef, ObjectiveDef, Pack, PropDef, RewardDef,
};

pub use crate::layers::narrative::QuestState;

pub mod functional;
pub use functional::{
    apply_plan, plan_command, DomainError, Effect, PatchOp, Plan, PlannedEvent, StatePatch, StepEnv,
};

/// Deferred script effect. The context is captured at emit time, but execution
/// happens in the L3 phase instead of recursively inside `emit`.
#[derive(Clone, Debug)]
pub struct ScriptInvocation {
    pub event_kind: String,
    pub source: Option<EntityId>,
    pub context: String,
}

/// Per-NPC path state. Keyed by content ID so the snapshot stays JSON-friendly.
/// Old packs have no targets, so this map stays empty and omitted from the hash.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct NpcPath {
    pub path: Vec<[f32; 2]>,
    pub index: usize,
    pub target: [f32; 2],
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct GridFlowSnapshot {
    pub power_kw: f32,
    pub congested: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct GridLinkSnapshot {
    pub offline: bool,
    pub until_tick: u64,
    pub capacity_factor: f32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ZoneGridSnapshot {
    pub battery_kwh: f32,
    pub battery_capacity_kwh: f32,
    pub water_m3: f32,
    pub water_capacity_m3: f32,
    pub solar_kw: f32,
    pub wind_kw: f32,
    pub load_kw: f32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ZoneCondition {
    pub event: String,
    pub behavior: String,
    pub facilities_offline: bool,
    pub until_tick: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct EndingSnapshot {
    pub score_milli: i64,
    pub grade: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Snapshot {
    pub tick: u64,
    pub clock_minutes: u32,
    pub seed: u64,
    pub rng_state: u64,
    pub flags: BTreeMap<String, bool>,
    pub quests: BTreeMap<String, QuestState>,
    pub entities: Vec<Entity>,
    pub player: EntityId,
    pub zone_id: String,
    pub suspended: bool,
    pub timescale_milli: i64,
    #[serde(default)]
    pub move_intent: [f32; 2],
    #[serde(default)]
    pub path: Vec<[f32; 2]>,
    #[serde(default)]
    pub path_index: usize,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub social: Option<SocialSnapshot>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub systems: Option<SystemsSnapshot>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub npc_paths: BTreeMap<String, NpcPath>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub zone_entities: BTreeMap<String, Vec<Entity>>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub zone_pressure: BTreeMap<String, u32>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub zone_conditions: BTreeMap<String, ZoneCondition>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub zone_grids: BTreeMap<String, ZoneGridSnapshot>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub dispatch_usage: BTreeMap<String, f32>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub grid_links: BTreeMap<String, GridLinkSnapshot>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub grid_flows: BTreeMap<String, GridFlowSnapshot>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub metrics: BTreeMap<String, u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ending: Option<EndingSnapshot>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub stocks: BTreeMap<String, i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub script_state: Option<String>,
}

pub struct World {
    pub(crate) spacetime: Spacetime,
    store: EntityStore,
    pub seed: u64,
    pub rng: Rng,
    pub events: Vec<EventEnvelope>,
    pub event_seq: u64,
    pending: Vec<Command>,
    script_enabled: bool,
    script_queue: Vec<ScriptInvocation>,
    pub player: EntityId,
    pub zone_id: String,
    agency: Agency,
    narrative: Narrative,
    social: Option<Social>,
    systems: Option<Systems>,
    loc: BTreeMap<String, String>,
    pack: Pack,
    pub pack_id: String,
    pub pack_version: String,
    pub pack_hash: String,
    pub suspended: bool,
    pub timescale: f64,
    movement_obstacles: Vec<Obstacle>,
    behavior_changes: Vec<BehaviorChange>,
    npc_paths: BTreeMap<String, NpcPath>,
    npc_stuck: BTreeMap<String, u32>,
    zone_entities: BTreeMap<String, Vec<Entity>>,
    zone_pressure: BTreeMap<String, u32>,
    zone_conditions: BTreeMap<String, ZoneCondition>,
    zone_grids: BTreeMap<String, ZoneGridSnapshot>,
    dispatch_usage: BTreeMap<String, f32>,
    grid_links: BTreeMap<String, GridLinkSnapshot>,
    grid_flows: BTreeMap<String, GridFlowSnapshot>,
    metrics: BTreeMap<String, u64>,
    stocks: BTreeMap<String, i64>,
    pending_script_state: Option<String>,
    pub max_catchup: u32,
    pub interaction_range: f32,
    pub overrun_count: u32,
    pub last_error: Option<String>,
}

impl World {
    pub fn from_pack(pack: &Pack, pack_hash: String) -> Result<Self, String> {
        let tick_hz = pack.manifest.tick_hz;
        let start_minutes = parse_hhmm(&pack.world.start_time)
            .ok_or_else(|| "start_time 不是 HH:MM".to_string())?;
        let loc = pack.default_locale().clone();
        let mut world = Self {
            spacetime: Spacetime::new(tick_hz, start_minutes),
            store: EntityStore::default(),
            seed: pack.world.seed,
            rng: Rng::new(pack.world.seed),
            events: Vec::new(),
            event_seq: 0,
            pending: Vec::new(),
            script_enabled: false,
            script_queue: Vec::new(),
            player: EntityId::NONE,
            zone_id: pack.world.start_zone.clone(),
            agency: Agency::new(pack.schedules.clone()),
            narrative: Narrative::new(pack),
            social: pack.world.social.as_ref().map(Social::new),
            systems: pack.world.systems.as_ref().map(Systems::new),
            loc,
            pack: pack.clone(),
            pack_id: pack.manifest.id.clone(),
            pack_version: pack.manifest.version.clone(),
            pack_hash,
            suspended: false,
            timescale: 1.0,
            movement_obstacles: Vec::with_capacity(64),
            behavior_changes: Vec::new(),
            npc_paths: BTreeMap::new(),
            npc_stuck: BTreeMap::new(),
            zone_entities: BTreeMap::new(),
            zone_pressure: BTreeMap::new(),
            zone_conditions: BTreeMap::new(),
            zone_grids: BTreeMap::new(),
            dispatch_usage: BTreeMap::new(),
            grid_links: BTreeMap::new(),
            grid_flows: BTreeMap::new(),
            metrics: BTreeMap::new(),
            stocks: pack.world.stocks.clone(),
            pending_script_state: None,
            max_catchup: 4,
            interaction_range: pack.world.interaction_range.unwrap_or(f32::INFINITY),
            overrun_count: 0,
            last_error: None,
        };

        let player = world.spawn_entity(Entity {
            id: EntityId::NONE,
            content_id: "player".to_string(),
            persistent_id: Some("player".to_string()),
            kind: EntityKind::Player,
            transform: Transform::new(pack.world.player.at, 0.0),
            tags: vec!["player".to_string()],
            health: 100,
            speed: 4.0,
            inventory: pack
                .world
                .player
                .inventory
                .iter()
                .map(|s| ItemStack {
                    item: s.item.clone(),
                    count: s.count,
                })
                .collect(),
            interactable: None,
            door: None,
            schedule: None,
            behavior: None,
            dialogue: None,
            collider: Some(Collider::Circle { radius: 0.35 }),
        });
        world.player = player;

        world.spacetime.tick_hz = tick_hz;
        world.spacetime.start_minutes = start_minutes;
        world.load_zone(pack, &pack.world.start_zone)?;
        if let Some(systems) = world.systems.as_mut() {
            systems.update(0, world.spacetime.clock_minutes);
        }
        world.emit(
            "world_started",
            None,
            json!({"pack_id": world.pack_id, "tick_hz": tick_hz}),
        );
        world.emit(
            "zone_activated",
            None,
            json!({"zone": world.zone_id.clone()}),
        );

        let auto: Vec<String> = world
            .narrative
            .quest_defs
            .iter()
            .filter(|(_, q)| q.auto_start)
            .map(|(id, _)| id.clone())
            .collect();
        for quest in auto {
            world.start_quest(&quest)?;
        }

        Ok(world)
    }

    /// 由宿主在内容包加载后注入脚本运行时；核心不依赖 QuickJS。
    pub fn set_script_host(&mut self, host: Box<dyn ScriptHost>) {
        self.narrative.set_script_host(host);
        self.script_enabled = true;
        if let Some(state) = self.pending_script_state.take() {
            if let Err(error) = self.narrative.restore_script_state(&state) {
                self.last_error = Some(format!("script state restore: {error}"));
            }
        }
    }

    pub fn has_script_host(&self) -> bool {
        self.narrative.has_script_host()
    }

    /// Detach the script host so an external shell can own it.
    pub fn detach_script_host(&mut self) -> Option<Box<dyn ScriptHost>> {
        let host = self.narrative.take_script_host();
        if host.is_some() {
            self.script_enabled = true;
        }
        host
    }

    /// External-shell execution of all deferred script effects and the tick hook.
    pub fn run_pending_script_effects_with(&mut self, host: &mut dyn ScriptHost) {
        let queue = self.take_script_invocations();
        for invocation in queue {
            match host.on_event(&invocation.context) {
                Ok(commands) => self.apply_script_commands(commands),
                Err(error) => {
                    self.last_error = Some(format!("script: {error}"));
                    let seq = self.event_seq;
                    self.event_seq = self.event_seq.saturating_add(1);
                    self.events.push(EventEnvelope {
                        seq,
                        tick: self.spacetime.tick,
                        kind: "script_error".to_string(),
                        source: invocation.source,
                        data: json!({"error": error, "script_event": invocation.event_kind}),
                    });
                }
            }
        }
    }

    /// Tick the world with a detached/external script host. The host executes
    /// deferred event effects and the tick hook after the core tick; commands
    /// produced by the host are queued for the next tick.
    pub fn tick_with_host(&mut self, host: &mut dyn ScriptHost) {
        self.tick_once();
        self.run_pending_script_effects_with(host);
        self.run_script_tick_with(host);
    }

    /// External-shell execution of the deterministic per-tick script hook.
    pub fn run_script_tick_with(&mut self, host: &mut dyn ScriptHost) {
        match host.on_tick(self.spacetime.tick) {
            Ok(commands) => self.apply_script_commands(commands),
            Err(error) => {
                self.last_error = Some(format!("script tick: {error}"));
                self.emit(
                    "script_error",
                    None,
                    json!({"error": error, "script_event": "tick"}),
                );
            }
        }
    }

    /// Hot-reload script sources from a pack while preserving persistent state.
    pub fn reload_scripts(&mut self, pack: &Pack) -> Result<(), String> {
        let Some(host) = self.narrative.script_host_mut() else {
            return Err("当前世界没有 ScriptHost".to_string());
        };
        host.reload(&pack.scripts)
    }

    /// 只把指定 kind 的事件交给脚本；用于高频内部事件（日程/寻路）避免全量上下文成本。
    /// 默认 None = 所有事件都交给脚本。
    pub fn set_script_event_filter<I, S>(&mut self, kinds: I)
    where
        I: IntoIterator<Item = S>,
        S: Into<String>,
    {
        self.narrative.set_script_event_filter(kinds);
    }

    fn load_zone_geometry(&mut self, pack: &Pack, zone_id: &str) -> Result<(), String> {
        let zone = pack
            .zones
            .get(zone_id)
            .ok_or_else(|| format!("区域不存在: {zone_id}"))?;
        self.spacetime.zone_bounds = Some((zone.bounds.min, zone.bounds.max));
        self.spacetime.nav = zone.nav.as_ref().and_then(|id| pack.navs.get(id)).cloned();
        Ok(())
    }

    fn load_zone(&mut self, pack: &Pack, zone_id: &str) -> Result<(), String> {
        self.load_zone_geometry(pack, zone_id)?;
        let zone = pack
            .zones
            .get(zone_id)
            .ok_or_else(|| format!("区域不存在: {zone_id}"))?;
        for p in &zone.placements {
            let transform = Transform::new(p.at, p.yaw);
            let entity = if let Some(id) = &p.actor {
                let def: &ActorDef = pack
                    .actors
                    .get(id)
                    .ok_or_else(|| format!("角色不存在: {id}"))?;
                Entity {
                    id: EntityId::NONE,
                    content_id: def.id.clone(),
                    persistent_id: Some(p.persistent_id.clone()),
                    kind: EntityKind::Actor,
                    transform,
                    tags: def.tags.clone(),
                    health: def.stats.health,
                    speed: def.stats.speed,
                    inventory: def
                        .inventory
                        .as_ref()
                        .map(|inv| {
                            inv.items
                                .iter()
                                .map(|s| ItemStack {
                                    item: s.item.clone(),
                                    count: s.count,
                                })
                                .collect()
                        })
                        .unwrap_or_default(),
                    interactable: Some(Interactable {
                        verbs: vec!["talk".to_string()],
                    }),
                    door: None,
                    schedule: def.brain.as_ref().and_then(|b| b.schedule.clone()),
                    behavior: None,
                    dialogue: def.dialogue.clone(),
                    collider: Some(Collider::Circle {
                        radius: def.body.radius.unwrap_or(0.35),
                    }),
                }
            } else if let Some(id) = &p.prop {
                let def: &PropDef = pack
                    .props
                    .get(id)
                    .ok_or_else(|| format!("道具不存在: {id}"))?;
                Entity {
                    id: EntityId::NONE,
                    content_id: def.id.clone(),
                    persistent_id: Some(p.persistent_id.clone()),
                    kind: EntityKind::Prop,
                    transform,
                    tags: def.tags.clone(),
                    health: 1,
                    speed: 0.0,
                    inventory: Vec::new(),
                    interactable: Some(Interactable {
                        verbs: def.interactable.verbs.clone(),
                    }),
                    door: Some(Door {
                        open: false,
                        locked_by: def.locked_by.clone(),
                    }),
                    schedule: None,
                    behavior: None,
                    dialogue: None,
                    collider: Some(Collider::Aabb {
                        half: [
                            def.body.size.map(|s| s[0]).unwrap_or(1.0) * 0.5,
                            def.body.size.map(|s| s[2]).unwrap_or(1.0) * 0.5,
                        ],
                    }),
                }
            } else if let Some(id) = &p.item {
                let def: &ItemDef = pack
                    .items
                    .get(id)
                    .ok_or_else(|| format!("物品不存在: {id}"))?;
                Entity {
                    id: EntityId::NONE,
                    content_id: def.id.clone(),
                    persistent_id: Some(p.persistent_id.clone()),
                    kind: EntityKind::Item,
                    transform,
                    tags: def.tags.clone(),
                    health: 1,
                    speed: 0.0,
                    inventory: Vec::new(),
                    interactable: Some(Interactable {
                        verbs: vec!["pickup".to_string()],
                    }),
                    door: None,
                    schedule: None,
                    behavior: None,
                    dialogue: None,
                    collider: None,
                }
            } else {
                return Err("placement 未指定 actor/prop/item".to_string());
            };
            self.spawn_entity(entity);
        }
        self.zone_id = zone_id.to_string();
        Ok(())
    }

    fn spawn_entity(&mut self, entity: Entity) -> EntityId {
        self.store.spawn(entity)
    }

    fn despawn(&mut self, id: EntityId) -> Option<Entity> {
        self.store.despawn(id)
    }

    pub fn entity(&self, id: EntityId) -> Option<EntityView<'_>> {
        self.store.get(id)
    }

    pub fn entity_mut(&mut self, id: EntityId) -> Option<EntityMut<'_>> {
        self.store.get_mut(id)
    }

    pub fn entities(&self) -> impl Iterator<Item = EntityView<'_>> + '_ {
        self.store.iter()
    }

    pub fn find_by_content_id(&self, content_id: &str) -> Option<EntityId> {
        self.entities()
            .find(|e| e.content_id == content_id)
            .map(|e| e.id)
    }

    /// Read-only nav snapshot for adapters/debug views. The runtime may mutate it
    /// through `MoveProp`, so this is intentionally a clone.
    pub fn nav_grid(&self) -> Option<world_pack::NavGridDef> {
        self.spacetime.nav.clone()
    }

    pub fn find_by_persistent_id(&self, persistent_id: &str) -> Option<EntityId> {
        self.entities()
            .find(|e| e.persistent_id.as_deref() == Some(persistent_id))
            .map(|e| e.id)
    }

    pub fn localize(&self, text: &str) -> String {
        if let Some(key) = text.strip_prefix("loc:") {
            self.loc
                .get(key)
                .cloned()
                .unwrap_or_else(|| text.to_string())
        } else {
            text.to_string()
        }
    }

    pub fn queue_command(&mut self, command: Command) {
        self.pending.push(command);
    }

    /// Public read-only tick counter; C ABI remains unchanged.
    pub fn tick(&self) -> u64 {
        self.spacetime.tick
    }

    pub fn advance(&mut self, frame_dt_us: u64) -> u32 {
        if self.suspended {
            return 0;
        }
        let (n, exhausted) =
            self.spacetime
                .accumulate(frame_dt_us, self.timescale, self.max_catchup);
        for _ in 0..n {
            self.tick_once();
        }
        if exhausted {
            self.overrun_count += 1;
        }
        n
    }

    /// Advance with an external script host. Mirrors `advance`, but each fixed
    /// tick drains deferred effects through the supplied host.
    pub fn advance_with_host(&mut self, frame_dt_us: u64, host: &mut dyn ScriptHost) -> u32 {
        if self.suspended {
            return 0;
        }
        let (n, exhausted) =
            self.spacetime
                .accumulate(frame_dt_us, self.timescale, self.max_catchup);
        for _ in 0..n {
            self.tick_with_host(host);
        }
        if exhausted {
            self.overrun_count += 1;
        }
        n
    }

    pub fn tick_once(&mut self) {
        self.run_command_phase();
        self.run_l0_phase();
        self.run_l2_phase();
        self.run_l5_phase();
        self.run_l3_phase();
    }

    fn run_command_phase(&mut self) {
        for command in std::mem::take(&mut self.pending) {
            if let Err(error) = self.apply_command(command) {
                self.last_error = Some(error.clone());
                self.emit("command_rejected", None, json!({"error": error}));
            }
        }
    }

    fn run_l0_phase(&mut self) {
        self.apply_movement();
        self.spacetime.advance_tick();
    }

    fn run_l2_phase(&mut self) {
        self.update_schedules();
        self.advance_npc_paths();
    }

    fn run_l5_phase(&mut self) {
        self.update_systems();
        if let Some(grids) = self.plan_zone_grids() {
            self.apply_zone_grids(grids);
        }
        if let Some((key, snapshot)) = self.plan_grid_link() {
            self.apply_grid_link(key, snapshot);
        }
        if let Some(flows) = self.plan_grid_flows() {
            self.apply_grid_flows(flows);
        }
        let reset = self.plan_reset_dispatch_usage();
        self.apply_reset_dispatch_usage(reset);
        let transfers = self.plan_dispatch();
        self.apply_dispatch(transfers);
        let expired = self.plan_expired_zone_conditions();
        self.apply_expired_zone_conditions(expired);
        let expired = self.plan_expired_grid_links();
        self.apply_expired_grid_links(expired);
        if let Some(pressures) = self.plan_zone_pressure() {
            self.apply_zone_pressure(pressures);
        }
        if let Some(zones) = self.plan_inactive_zones() {
            self.apply_inactive_zones(zones);
        }
    }

    fn run_l3_phase(&mut self) {
        self.drain_script_effects();
        self.run_script_tick();
    }

    fn plan_grid_flows(&self) -> Option<BTreeMap<String, GridFlowSnapshot>> {
        if self.spacetime.tick % 60 != 0 {
            return None;
        }
        let mut flows = BTreeMap::new();
        for (key, used) in &self.dispatch_usage {
            let Some(link) = key.strip_suffix(":power") else {
                continue;
            };
            let power_kw = used * 6.0;
            flows.insert(
                link.to_string(),
                GridFlowSnapshot {
                    power_kw,
                    congested: power_kw >= 48.0,
                },
            );
        }
        Some(flows)
    }

    fn apply_grid_flows(&mut self, flows: BTreeMap<String, GridFlowSnapshot>) {
        self.grid_flows = flows;
    }

    fn update_grid_flows(&mut self) {
        if let Some(flows) = self.plan_grid_flows() {
            self.apply_grid_flows(flows);
        }
    }

    fn plan_grid_link(&self) -> Option<(String, GridLinkSnapshot)> {
        if self.spacetime.tick % 1800 != 0 {
            return None;
        }
        let ids: Vec<String> = self.pack.zones.keys().cloned().collect();
        if ids.len() < 2 {
            return None;
        }
        let pair = ((self.spacetime.tick / 1800) as usize + ids.len() - 1) % ids.len();
        let from = &ids[pair];
        let to = &ids[(pair + 1) % ids.len()];
        let key = format!("{from}>{to}");
        let until = self.spacetime.tick.saturating_add(300);
        Some((
            key,
            GridLinkSnapshot {
                offline: true,
                until_tick: until,
                capacity_factor: 0.5,
            },
        ))
    }

    fn apply_grid_link(&mut self, key: String, snapshot: GridLinkSnapshot) {
        let until_tick = snapshot.until_tick;
        let factor = snapshot.capacity_factor;
        self.grid_links.insert(key.clone(), snapshot);
        self.emit(
            "grid_link_event",
            None,
            json!({"link": key, "offline": true, "until_tick": until_tick, "factor": factor}),
        );
    }

    fn update_grid_links(&mut self) {
        if let Some((key, snapshot)) = self.plan_grid_link() {
            self.apply_grid_link(key, snapshot);
        }
    }

    fn plan_expired_grid_links(&self) -> Vec<String> {
        self.grid_links
            .iter()
            .filter(|(_, link)| link.offline && link.until_tick <= self.spacetime.tick)
            .map(|(key, _)| key.clone())
            .collect()
    }

    fn apply_expired_grid_links(&mut self, expired: Vec<String>) {
        for key in expired {
            self.grid_links.remove(&key);
            self.emit(
                "grid_link_event",
                None,
                json!({"link": key, "offline": false}),
            );
        }
    }

    fn expire_grid_links(&mut self) {
        let expired = self.plan_expired_grid_links();
        self.apply_expired_grid_links(expired);
    }

    fn adjust_stock(&mut self, key: &str, delta: i64) -> Result<(), String> {
        let current = self.stocks.get(key).copied().unwrap_or(0);
        let next = current.saturating_add(delta);
        if next < 0 {
            return Err(format!("库存不足: {key} 当前 {current}, 需要调整 {delta}"));
        }
        self.stocks.insert(key.to_string(), next);
        self.emit(
            "stock_changed",
            None,
            json!({"key": key, "delta": delta, "value": next}),
        );
        Ok(())
    }

    fn set_zone_resources(
        &mut self,
        zone: &str,
        battery_kwh: f32,
        water_m3: f32,
    ) -> Result<(), String> {
        if !battery_kwh.is_finite() || !water_m3.is_finite() {
            return Err("资源量必须是有限数值".to_string());
        }
        let Some(def) = self
            .pack
            .zones
            .get(zone)
            .and_then(|z| z.local_grid.as_ref())
        else {
            return Err(format!("Zone 没有 local_grid: {zone}"));
        };
        let Some(grid) = self.zone_grids.get_mut(zone) else {
            return Err(format!("Zone 电网尚未初始化: {zone}"));
        };
        grid.battery_kwh = battery_kwh.clamp(0.0, def.battery_kwh.max(1.0));
        grid.water_m3 = water_m3.clamp(0.0, def.water_m3.max(1.0));
        let battery = grid.battery_kwh;
        let water = grid.water_m3;
        self.emit(
            "zone_resources_set",
            None,
            json!({"zone": zone, "battery_kwh": battery, "water_m3": water}),
        );
        Ok(())
    }

    fn repair_grid_link(&mut self, link: &str) -> Result<(), String> {
        let Some(state) = self.grid_links.get(link) else {
            return Err(format!("联络线不存在或未故障: {link}"));
        };
        if !state.offline || state.until_tick <= self.spacetime.tick {
            return Err(format!("联络线未处于故障状态: {link}"));
        }
        let Some(grid) = self.zone_grids.get_mut(&self.zone_id) else {
            return Err("当前 Zone 没有 local_grid，无法抢修".to_string());
        };
        if grid.battery_kwh < 2.0 {
            return Err("抢修需要当前 Zone 至少 2 kWh".to_string());
        }
        grid.battery_kwh -= 2.0;
        let until = state.until_tick;
        self.grid_links.remove(link);
        if let Some(social) = self.social.as_mut() {
            if let Ok(events) = social.adjust_faction_trust("faction.ringworks", 1) {
                self.apply_social(events);
            }
        }
        *self.metrics.entry("repair.links".to_string()).or_insert(0) += 1;
        self.emit(
            "grid_link_event",
            None,
            json!({"link": link, "offline": false, "repaired": true, "cost_kwh": 2.0, "was_until_tick": until}),
        );
        Ok(())
    }

    fn plan_reset_dispatch_usage(&self) -> bool {
        self.spacetime.tick % 600 == 0
    }

    fn apply_reset_dispatch_usage(&mut self, reset: bool) {
        if reset {
            self.dispatch_usage.clear();
        }
    }

    fn reset_dispatch_usage(&mut self) {
        let reset = self.plan_reset_dispatch_usage();
        self.apply_reset_dispatch_usage(reset);
    }

    fn dispatch_key(from_zone: &str, to_zone: &str, resource: ResourceKind) -> String {
        let kind = match resource {
            ResourceKind::Power => "power",
            ResourceKind::Water => "water",
        };
        format!("{from_zone}>{to_zone}:{kind}")
    }

    fn transfer_resource(
        &mut self,
        from_zone: &str,
        to_zone: &str,
        resource: ResourceKind,
        amount: f32,
        automatic: bool,
    ) -> Result<(), String> {
        if from_zone == to_zone {
            return Err("源 Zone 与目标 Zone 相同".to_string());
        }
        if !amount.is_finite() || amount <= 0.0 {
            return Err("转移量必须是正数".to_string());
        }
        let Some(from) = self.zone_grids.get(from_zone) else {
            return Err(format!("源 Zone 没有 local_grid: {from_zone}"));
        };
        let Some(to_def) = self
            .pack
            .zones
            .get(to_zone)
            .and_then(|z| z.local_grid.as_ref())
        else {
            return Err(format!("目标 Zone 没有 local_grid: {to_zone}"));
        };
        let available = match resource {
            ResourceKind::Power => from.battery_kwh,
            ResourceKind::Water => from.water_m3,
        };
        let moved = amount.min(available);
        if moved <= 0.0 {
            return Err("源 Zone 资源不足".to_string());
        }
        let key = Self::dispatch_key(from_zone, to_zone, resource);
        let link_key = format!("{from_zone}>{to_zone}");
        let (factor, link_offline) = self
            .grid_links
            .get(&link_key)
            .map(|link| {
                (
                    link.capacity_factor,
                    link.offline && link.until_tick > self.spacetime.tick,
                )
            })
            .unwrap_or((1.0, false));
        if link_offline {
            return Err(format!("联络线故障：{link_key} 暂不可用"));
        }
        let limit = match resource {
            ResourceKind::Power => 10.0,
            ResourceKind::Water => 4.0,
        } * factor;
        let used = self.dispatch_usage.get(&key).copied().unwrap_or(0.0);
        if used + moved > limit {
            return Err(format!("线路容量不足：本窗口已用 {used:.1}/{limit:.1}"));
        }
        let congested = used / limit >= 0.8
            || self
                .grid_flows
                .get(&link_key)
                .map(|flow| flow.congested)
                .unwrap_or(false);
        self.dispatch_usage.insert(key, used + moved);
        let loss_rate = if congested { 0.12 } else { 0.05 };
        let loss = moved * loss_rate;
        let delivered = moved - loss;
        if let Some(grid) = self.zone_grids.get_mut(from_zone) {
            match resource {
                ResourceKind::Power => grid.battery_kwh = (grid.battery_kwh - moved).max(0.0),
                ResourceKind::Water => grid.water_m3 = (grid.water_m3 - moved).max(0.0),
            };
        }
        if let Some(grid) = self.zone_grids.get_mut(to_zone) {
            match resource {
                ResourceKind::Power => {
                    grid.battery_kwh =
                        (grid.battery_kwh + delivered).min(to_def.battery_kwh.max(1.0));
                }
                ResourceKind::Water => {
                    grid.water_m3 = (grid.water_m3 + delivered).min(to_def.water_m3.max(1.0));
                }
            };
        }
        let mut faction_changes = Vec::new();
        if automatic {
            let factions: &[&str] = match resource {
                ResourceKind::Power => &["faction.commons", "faction.dock", "faction.ringworks"],
                ResourceKind::Water => &["faction.commons", "faction.verdant", "faction.dock"],
            };
            for faction in factions {
                let events = self
                    .social
                    .as_mut()
                    .and_then(|social| social.adjust_faction_trust(faction, 1).ok());
                if let Some(events) = events {
                    self.apply_social(events);
                    faction_changes.push(json!({"faction": faction, "delta": 1}));
                }
            }
        }
        *self
            .metrics
            .entry("dispatch.transfers".to_string())
            .or_insert(0) += 1;
        *self
            .metrics
            .entry(
                if automatic {
                    "dispatch.automatic"
                } else {
                    "dispatch.manual"
                }
                .to_string(),
            )
            .or_insert(0) += 1;
        *self
            .metrics
            .entry(
                match resource {
                    ResourceKind::Power => "dispatch.power",
                    ResourceKind::Water => "dispatch.water",
                }
                .to_string(),
            )
            .or_insert(0) += 1;
        self.emit(
            "resource_transferred",
            None,
            json!({
                "from": from_zone,
                "to": to_zone,
                "resource": match resource { ResourceKind::Power => "power", ResourceKind::Water => "water" },
                "amount": moved,
                "delivered": delivered,
                "loss": loss,
                "automatic": automatic,
                "factions": faction_changes,
                "capacity": limit,
                "remaining": (limit - (used + moved)).max(0.0),
                "link": link_key,
                "link_factor": factor,
                "congested": congested,
                "loss_rate": loss_rate,
            }),
        );
        Ok(())
    }

    fn plan_dispatch(&self) -> Vec<(String, String, ResourceKind, f32)> {
        if self.spacetime.tick % 600 != 0 {
            return Vec::new();
        }
        let policy = self
            .systems
            .as_ref()
            .map(|systems| systems.snapshot().policy)
            .unwrap_or_else(|| "balance".to_string());
        if policy != "commons" {
            return Vec::new();
        }
        let ids: Vec<String> = self.zone_grids.keys().cloned().collect();
        if ids.len() < 2 {
            return Vec::new();
        }
        let mut transfers = Vec::new();
        for resource in [ResourceKind::Power, ResourceKind::Water] {
            let mut ranked: Vec<(String, f32, f32)> = ids
                .iter()
                .filter_map(|id| {
                    let grid = self.zone_grids.get(id)?;
                    let (level, cap) = match resource {
                        ResourceKind::Power => (grid.battery_kwh, grid.battery_capacity_kwh),
                        ResourceKind::Water => (grid.water_m3, grid.water_capacity_m3),
                    };
                    Some((id.clone(), level / cap.max(1.0) * 100.0, cap))
                })
                .collect();
            ranked.sort_by(|a, b| b.1.total_cmp(&a.1));
            let (Some(high), Some(low)) = (ranked.first(), ranked.last()) else {
                continue;
            };
            if high.1 - low.1 < 5.0 {
                continue;
            }
            let cap: f32 = match resource {
                ResourceKind::Power => 5.0,
                ResourceKind::Water => 2.0,
            };
            let amount = cap.min(low.2 * 0.2);
            transfers.push((high.0.clone(), low.0.clone(), resource, amount));
        }
        transfers
    }

    fn apply_dispatch(&mut self, transfers: Vec<(String, String, ResourceKind, f32)>) {
        for (from, to, resource, amount) in transfers {
            let _ = self.transfer_resource(&from, &to, resource, amount, true);
        }
    }

    fn dispatch_zone_resources(&mut self) {
        let transfers = self.plan_dispatch();
        self.apply_dispatch(transfers);
    }

    fn plan_zone_grids(&self) -> Option<BTreeMap<String, ZoneGridSnapshot>> {
        let zones: Vec<(String, world_pack::ZoneGridDef)> = self
            .pack
            .zones
            .iter()
            .filter_map(|(id, zone)| {
                zone.local_grid
                    .as_ref()
                    .map(|grid| (id.clone(), grid.clone()))
            })
            .collect();
        if zones.is_empty() {
            return None;
        }
        let mut grids = self.zone_grids.clone();
        const DT: f32 = 1.0 / 60.0;
        let snapshot = self.systems.as_ref().map(|systems| systems.snapshot());
        let weather = snapshot
            .as_ref()
            .map(|s| s.weather.as_str())
            .unwrap_or("clear");
        let policy = snapshot
            .as_ref()
            .map(|s| s.policy.as_str())
            .unwrap_or("balance");
        let hour = (self.spacetime.clock_minutes % 1440) as f32 / 60.0;
        let daylight = (((hour - 6.0) / 12.0) * std::f32::consts::PI)
            .clamp(0.0, std::f32::consts::PI)
            .sin()
            .max(0.0);
        let weather_factor = match weather {
            "clear" => 1.0,
            "breezy" => 0.82,
            "cloudy" => 0.48,
            "rain" => 0.22,
            _ => 0.7,
        };
        let wind_factor = match weather {
            "breezy" => 1.0,
            "rain" => 0.85,
            "cloudy" => 0.55,
            "clear" => 0.35,
            _ => 0.5,
        };
        let policy_load = match policy {
            "irrigate" => 8.0,
            "compute" => 12.0,
            "profit" => -6.0,
            "commons" => 9.0,
            _ => 0.0,
        };
        let water_rate = match policy {
            "irrigate" => -0.08,
            "commons" => -0.02,
            "profit" => -0.004,
            "compute" => -0.012,
            _ => -0.006,
        } + if weather == "rain" { 0.06 } else { 0.0 };
        for (zone_id, def) in zones {
            let state = grids.entry(zone_id).or_insert_with(|| ZoneGridSnapshot {
                battery_kwh: def.initial_battery_kwh.unwrap_or(def.battery_kwh),
                battery_capacity_kwh: def.battery_kwh.max(1.0),
                water_m3: def.initial_water_m3.unwrap_or(def.water_m3),
                water_capacity_m3: def.water_m3.max(1.0),
                solar_kw: 0.0,
                wind_kw: 0.0,
                load_kw: def.base_load_kw,
            });
            let solar = def.solar_kw * daylight * weather_factor;
            let wind = def.wind_kw * wind_factor;
            let load = def.base_load_kw + policy_load;
            let net = solar + wind - load;
            state.battery_kwh =
                (state.battery_kwh + net * DT / 3600.0).clamp(0.0, state.battery_capacity_kwh);
            state.water_m3 = (state.water_m3 + water_rate * DT).clamp(0.0, state.water_capacity_m3);
            state.solar_kw = solar;
            state.wind_kw = wind;
            state.load_kw = load;
        }
        Some(grids)
    }

    fn apply_zone_grids(&mut self, grids: BTreeMap<String, ZoneGridSnapshot>) {
        self.zone_grids = grids;
    }

    fn update_zone_grids(&mut self) {
        if let Some(grids) = self.plan_zone_grids() {
            self.apply_zone_grids(grids);
        }
    }

    fn plan_expired_zone_conditions(&self) -> Vec<String> {
        self.zone_conditions
            .iter()
            .filter(|(_, condition)| condition.until_tick <= self.spacetime.tick)
            .map(|(zone, _)| zone.clone())
            .collect()
    }

    fn apply_expired_zone_conditions(&mut self, expired: Vec<String>) {
        for zone in expired {
            self.zone_conditions.remove(&zone);
        }
    }

    fn expire_zone_conditions(&mut self) {
        let expired = self.plan_expired_zone_conditions();
        self.apply_expired_zone_conditions(expired);
    }

    fn plan_zone_condition(&self, zone_id: &str, kind: &str) -> ZoneCondition {
        let (behavior, facilities_offline) = match kind {
            "brownout" => ("shelter", true),
            "vent" => ("evacuate", true),
            "ration" => ("ration", false),
            "repair-drone" => ("repair", false),
            _ => ("shelter", false),
        };
        ZoneCondition {
            event: kind.to_string(),
            behavior: behavior.to_string(),
            facilities_offline,
            until_tick: self.spacetime.tick.saturating_add(300),
        }
    }

    fn apply_zone_condition(&mut self, zone_id: &str, condition: ZoneCondition) {
        let behavior = condition.behavior.clone();
        self.zone_conditions.insert(zone_id.to_string(), condition);
        if zone_id == self.zone_id {
            self.npc_paths.clear();
            let actors: Vec<EntityId> = self
                .store
                .to_entities()
                .iter()
                .filter(|entity| entity.kind == EntityKind::Actor)
                .map(|entity| entity.id)
                .collect();
            for id in actors {
                if let Some(mut entity) = self.entity_mut(id) {
                    *entity.behavior = Some(behavior.clone());
                }
            }
        }
        if let Some(entities) = self.zone_entities.get_mut(zone_id) {
            for entity in entities.iter_mut() {
                if entity.kind == EntityKind::Actor {
                    entity.behavior = Some(behavior.clone());
                }
            }
        }
    }

    /// Zone-level pressure is derived from the global L5 shortfall. It is a
    /// cheap, deterministic signal for inactive zones, not a second resource sim.
    fn plan_zone_pressure(&self) -> Option<BTreeMap<String, u32>> {
        if self.spacetime.tick % 60 != 0 || self.systems.is_none() {
            return None;
        }
        let systems = self.systems.as_ref()?.snapshot();
        let global_battery_pct = if self
            .pack
            .world
            .systems
            .as_ref()
            .map(|d| d.battery_kwh)
            .unwrap_or(0.0)
            > 0.0
        {
            systems.battery_kwh / self.pack.world.systems.as_ref().unwrap().battery_kwh * 100.0
        } else {
            0.0
        };
        let global_water_pct = if self
            .pack
            .world
            .systems
            .as_ref()
            .map(|d| d.water_m3)
            .unwrap_or(0.0)
            > 0.0
        {
            systems.water_m3 / self.pack.world.systems.as_ref().unwrap().water_m3 * 100.0
        } else {
            0.0
        };
        let mut pressures = self.zone_pressure.clone();
        for zone_id in self.pack.zones.keys() {
            let (battery_pct, water_pct) = if let Some(grid) = self.zone_grids.get(zone_id) {
                (
                    grid.battery_kwh / grid.battery_capacity_kwh.max(1.0) * 100.0,
                    grid.water_m3 / grid.water_capacity_m3.max(1.0) * 100.0,
                )
            } else {
                (global_battery_pct, global_water_pct)
            };
            let stress = if battery_pct < 10.0 || water_pct < 10.0 {
                2u32
            } else if battery_pct < 25.0 || water_pct < 25.0 {
                1u32
            } else {
                0u32
            };
            let previous = pressures.get(zone_id).copied().unwrap_or(0);
            let next = if stress > 0 {
                previous.saturating_add(stress)
            } else {
                previous.saturating_sub(1)
            }
            .min(100);
            pressures.insert(zone_id.clone(), next);
        }
        Some(pressures)
    }

    fn apply_zone_pressure(&mut self, pressures: BTreeMap<String, u32>) {
        for (zone_id, next) in &pressures {
            let previous = self.zone_pressure.get(zone_id).copied().unwrap_or(0);
            if previous < 20 && *next >= 20 {
                self.emit(
                    "zone_pressure",
                    None,
                    json!({"zone": zone_id, "pressure": next, "level": 20}),
                );
            }
            if previous < 50 && *next >= 50 {
                self.emit(
                    "zone_pressure",
                    None,
                    json!({"zone": zone_id, "pressure": next, "level": 50}),
                );
            }
            if previous >= 20 && *next < 20 {
                self.emit(
                    "zone_pressure",
                    None,
                    json!({"zone": zone_id, "pressure": next, "level": 0, "resolved": true}),
                );
            }
            if *next > 0 && self.spacetime.tick % 600 == 0 {
                let kinds = ["vent", "ration", "repair-drone", "brownout"];
                let kind =
                    kinds[((self.spacetime.tick / 600) as usize + zone_id.len()) % kinds.len()];
                let condition = self.plan_zone_condition(zone_id, kind);
                self.apply_zone_condition(zone_id, condition);
                self.emit(
                    "zone_event",
                    None,
                    json!({
                        "zone": zone_id,
                        "kind": kind,
                        "pressure": next,
                        "behavior": self.zone_conditions.get(zone_id).map(|c| c.behavior.clone()),
                        "facilities_offline": self.zone_conditions.get(zone_id).map(|c| c.facilities_offline).unwrap_or(false),
                    }),
                );
            }
        }
        self.zone_pressure = pressures;
    }

    fn update_zone_pressure(&mut self) {
        if let Some(pressures) = self.plan_zone_pressure() {
            self.apply_zone_pressure(pressures);
        }
    }

    /// Low-frequency background simulation for parked zones. Actor behavior
    /// and target positions advance every 60 ticks; collision/path following
    /// remains an active-zone concern.
    fn plan_inactive_zones(&self) -> Option<BTreeMap<String, Vec<Entity>>> {
        if self.spacetime.tick % 60 != 0 || self.zone_entities.is_empty() {
            return None;
        }
        let minute = self.spacetime.clock_minutes;
        let mut zones = self.zone_entities.clone();
        for (zone_id, entities) in zones.iter_mut() {
            let Some(zone) = self.pack.zones.get(zone_id) else {
                continue;
            };
            let bounds = &zone.bounds;
            let condition = self.zone_conditions.get(zone_id).cloned();
            for entity in entities.iter_mut() {
                if entity.kind != EntityKind::Actor {
                    continue;
                }
                if let Some(condition) = condition.as_ref() {
                    if condition.until_tick > self.spacetime.tick {
                        entity.behavior = Some(condition.behavior.clone());
                        continue;
                    }
                }
                let Some(schedule) = entity.schedule.as_deref() else {
                    continue;
                };
                let Some(entry) = self.agency.entry_at(schedule, minute) else {
                    continue;
                };
                if entity.behavior.as_deref() != Some(entry.behavior.as_str()) {
                    entity.behavior = Some(entry.behavior.clone());
                }
                let Some(target) = entry.target else {
                    continue;
                };
                let x = entity.transform.position[0];
                let z = entity.transform.position[2];
                let dx = target[0] - x;
                let dz = target[1] - z;
                let distance = (dx * dx + dz * dz).sqrt();
                if distance <= 0.05 {
                    continue;
                }
                let step = (entity.speed.max(0.0) * 1.0).min(distance);
                let radius = 0.4;
                entity.transform.position[0] = (x + dx / distance * step)
                    .clamp(bounds.min[0] + radius, bounds.max[0] - radius);
                entity.transform.position[2] = (z + dz / distance * step)
                    .clamp(bounds.min[2] + radius, bounds.max[2] - radius);
            }
        }
        Some(zones)
    }

    fn apply_inactive_zones(&mut self, zones: BTreeMap<String, Vec<Entity>>) {
        self.zone_entities = zones;
    }

    fn advance_inactive_zones(&mut self) {
        if let Some(zones) = self.plan_inactive_zones() {
            self.apply_inactive_zones(zones);
        }
    }

    fn run_script_tick(&mut self) {
        if !self.has_script_host() {
            return;
        }
        match self.narrative.script_tick(self.spacetime.tick) {
            Ok(commands) => {
                let take = commands.len().min(128);
                self.pending.extend(commands.into_iter().take(take));
            }
            Err(error) => {
                self.last_error = Some(format!("script tick: {error}"));
                self.emit(
                    "script_error",
                    None,
                    json!({"error": error, "script_event": "tick"}),
                );
            }
        }
    }

    /// L0 owns the kinematic step; this method only supplies the body snapshot.
    fn apply_movement(&mut self) {
        let Some(player) = self.entity(self.player) else {
            return;
        };
        let body = Body {
            position: player.transform.position,
            speed: player.speed,
            collider: player.collider.clone(),
        };
        let mut obstacles = std::mem::take(&mut self.movement_obstacles);
        obstacles.clear();
        obstacles.extend(self.collect_obstacles(self.player));
        let step = self.spacetime.plan_movement(&body, &obstacles);
        let moved = self.spacetime.apply_movement_step(step);
        self.movement_obstacles = obstacles;
        if let Some(position) = moved {
            if let Some(player) = self.entity_mut(self.player) {
                player.transform.position = position;
            }
        }
    }

    fn update_systems(&mut self) {
        let Some(systems) = self.systems.as_mut() else {
            return;
        };
        let step = systems.plan_update(self.spacetime.tick, self.spacetime.clock_minutes);
        let events = systems.apply_step(step);
        for (kind, data) in events {
            self.emit(kind, None, data);
        }
    }

    fn apply_social(&mut self, events: Vec<SocialEvent>) {
        for event in events {
            let (kind, data) = event_json(&event);
            self.emit(kind, None, data);
        }
    }

    fn update_schedules(&mut self) {
        let mut changes = self
            .agency
            .plan_changes(self.spacetime.clock_minutes, self.store.schedules());
        if let Some(condition) = self.zone_conditions.get(&self.zone_id) {
            if condition.until_tick > self.spacetime.tick {
                changes.clear();
                self.behavior_changes = changes;
                return;
            }
        }
        for change in &changes {
            if let Some(entity) = self.entity_mut(change.id) {
                *entity.behavior = Some(change.behavior.clone());
            }
            self.emit(
                "schedule_changed",
                Some(change.id),
                json!({"entity": change.content_id, "behavior": change.behavior}),
            );
            match change.target {
                Some(target) => self.set_npc_path(change.id, &change.content_id, target),
                None => {
                    if let Some(key) = self.npc_key(change.id, &change.content_id) {
                        self.npc_paths.remove(&key);
                    }
                }
            }
        }
        // Two actors converging on the same small anchor is a real schedule
        // conflict: expose it as an L2 event instead of silently stacking them.
        for i in 0..changes.len() {
            for j in (i + 1)..changes.len() {
                let (Some(a), Some(b)) = (changes[i].target, changes[j].target) else {
                    continue;
                };
                let dx = a[0] - b[0];
                let dz = a[1] - b[1];
                if dx * dx + dz * dz <= 4.0 {
                    self.emit(
                        "schedule_conflict",
                        None,
                        json!({
                            "a": changes[i].content_id,
                            "b": changes[j].content_id,
                            "behavior_a": changes[i].behavior,
                            "behavior_b": changes[j].behavior,
                            "target": a,
                        }),
                    );
                }
            }
        }
        self.behavior_changes = changes;
    }

    fn open_door_boxes(&self) -> Vec<([f32; 2], [f32; 2])> {
        let mut boxes = Vec::new();
        self.store
            .for_each_obstacle(self.player, |position, collider, open| {
                if !open {
                    return;
                }
                if let Some(Collider::Aabb { half }) = collider {
                    boxes.push(([position[0], position[2]], [half[0], half[1]]));
                }
            });
        boxes
    }

    fn npc_key(&self, id: EntityId, content_id: &str) -> Option<String> {
        self.entity(id).map(|entity| {
            entity
                .persistent_id
                .clone()
                .unwrap_or_else(|| content_id.to_string())
        })
    }

    fn set_npc_path(&mut self, id: EntityId, content_id: &str, target: [f32; 2]) {
        let from = self
            .entity(id)
            .map(|entity| [entity.transform.position[0], entity.transform.position[2]]);
        let Some(from) = from else {
            return;
        };
        let Some(key) = self.npc_key(id, content_id) else {
            return;
        };
        let open_boxes = self.open_door_boxes();
        self.npc_stuck.remove(&key);
        match self
            .spacetime
            .find_path_with_open(from, target, &open_boxes)
        {
            Some(path) if !path.is_empty() => {
                let index = if path.len() > 1 { 1 } else { 0 };
                self.npc_paths.insert(
                    key,
                    NpcPath {
                        path,
                        index,
                        target,
                    },
                );
            }
            _ => {
                self.npc_paths.remove(&key);
            }
        }
    }

    fn advance_npc_paths(&mut self) {
        let keys: Vec<String> = self.npc_paths.keys().cloned().collect();
        for content_id in keys {
            let Some(path_state) = self.npc_paths.get(&content_id).cloned() else {
                continue;
            };
            let Some(id) = self
                .find_by_persistent_id(&content_id)
                .or_else(|| self.find_by_content_id(&content_id))
            else {
                self.npc_paths.remove(&content_id);
                continue;
            };
            let Some(entity) = self.entity(id) else {
                self.npc_paths.remove(&content_id);
                continue;
            };
            let body = Body {
                position: entity.transform.position,
                speed: entity.speed,
                collider: entity.collider.clone(),
            };
            let mut obstacles = Vec::new();
            self.store
                .for_each_obstacle(id, |position, collider, open| {
                    obstacles.push(Obstacle {
                        position,
                        collider,
                        open,
                    });
                });
            let (position, next_index, completed, avoided) =
                self.spacetime
                    .advance_path(&body, &path_state.path, path_state.index, &obstacles);
            if avoided {
                self.emit("npc_avoided", Some(id), json!({"entity": content_id}));
            }
            let before = body.position;
            if let Some(position) = position {
                if let Some(entity) = self.entity_mut(id) {
                    entity.transform.position = position;
                }
            }
            if completed {
                self.npc_paths.remove(&content_id);
                self.npc_stuck.remove(&content_id);
            } else if let Some(state) = self.npc_paths.get_mut(&content_id) {
                state.index = next_index;
                let moved = self
                    .entity(id)
                    .map(|entity| {
                        let x = entity.transform.position[0] - before[0];
                        let z = entity.transform.position[2] - before[2];
                        x * x + z * z > 1e-6
                    })
                    .unwrap_or(false);
                if moved {
                    self.npc_stuck.remove(&content_id);
                } else {
                    let stuck = {
                        let count = self.npc_stuck.entry(content_id.clone()).or_insert(0);
                        *count = count.saturating_add(1);
                        *count
                    };
                    if stuck % 20 == 0 {
                        if stuck >= 60 {
                            self.npc_paths.remove(&content_id);
                            self.npc_stuck.remove(&content_id);
                            self.emit(
                                "npc_stuck",
                                Some(id),
                                json!({"entity": content_id, "target": path_state.target}),
                            );
                        } else {
                            self.set_npc_path(id, &content_id, path_state.target);
                            self.emit(
                                "npc_retry",
                                Some(id),
                                json!({"entity": content_id, "target": path_state.target}),
                            );
                        }
                    }
                }
            }
        }
    }

    /// Single-active-zone travel: park the old zone's entities, restore the
    /// target zone's cached entities (or spawn from content once), and rebuild
    /// bounds/nav. Player, inventory and world state stay continuous.
    pub fn enter_zone(&mut self, zone_id: &str, x: f32, z: f32) -> Result<(), String> {
        if !x.is_finite() || !z.is_finite() {
            return Err("zone 入口坐标必须是有限数值".to_string());
        }
        if !self.pack.zones.contains_key(zone_id) {
            return Err(format!("区域不存在: {zone_id}"));
        }
        if zone_id == self.zone_id {
            if let Some(mut player) = self.entity_mut(self.player) {
                player.transform.position = [x, 0.0, z];
            }
            return Ok(());
        }
        let player_entity = self
            .entity(self.player)
            .map(Entity::from)
            .ok_or_else(|| "进入区域时缺少 player".to_string())?;
        let all = self.store.to_entities();
        let parked: Vec<Entity> = all
            .into_iter()
            .filter(|entity| entity.id != self.player)
            .collect();
        let old_zone = self.zone_id.clone();
        self.zone_entities.insert(old_zone, parked);

        self.zone_id = zone_id.to_string();
        self.spacetime.path.clear();
        self.spacetime.path_index = 0;
        self.spacetime.move_intent = [0.0, 0.0];
        self.npc_paths.clear();
        self.npc_stuck.clear();
        self.behavior_changes.clear();
        let pack = self.pack.clone();
        self.load_zone_geometry(&pack, zone_id)?;

        let cached = self.zone_entities.remove(zone_id);
        if let Some(cached) = cached {
            let mut restored = vec![player_entity];
            restored.extend(cached);
            self.store.from_entities(restored);
        } else {
            self.store.from_entities(vec![player_entity]);
            self.load_zone(&pack, zone_id)?;
        }
        if let Some(mut player) = self.entity_mut(self.player) {
            player.transform.position = [x, 0.0, z];
        }
        self.emit(
            "zone_activated",
            None,
            json!({"zone": zone_id, "x": x, "z": z}),
        );
        Ok(())
    }

    pub fn apply_command(&mut self, command: Command) -> Result<(), String> {
        let plan = self
            .plan_command(&command)
            .map_err(|error| error.to_string())?
            .ok_or_else(|| "命令未迁移到 Plan".to_string())?;
        self.apply_plan(plan);
        Ok(())
    }

    fn command_move_prop(&mut self, target: EntityId, x: f32, z: f32) -> Result<(), String> {
        if !x.is_finite() || !z.is_finite() {
            return Err("move_prop 输入必须是有限数值".to_string());
        }
        let (old_position, old_half, new_half) = {
            let entity = self
                .entity(target)
                .ok_or_else(|| format!("target 不存在: {target}"))?;
            if entity.kind != EntityKind::Prop {
                return Err(format!("target 不是 Prop: {target}"));
            }
            if entity.tags.iter().any(|tag| tag == "door") {
                return Err("门请使用 open_door，不要用 move_prop".to_string());
            }
            let half = entity
                .collider
                .as_ref()
                .map(|collider| match collider {
                    Collider::Aabb { half } => [half[0], half[1]],
                    Collider::Circle { radius } => [*radius, *radius],
                })
                .unwrap_or([0.0, 0.0]);
            (
                [entity.transform.position[0], entity.transform.position[2]],
                half,
                half,
            )
        };
        if let Some(entity) = self.entity_mut(target) {
            entity.transform.position[0] = x;
            entity.transform.position[2] = z;
        }
        let obstacles = self.collect_obstacles(self.player);
        self.spacetime.rebuild_nav_local(
            Some((old_position, old_half)),
            ([x, z], new_half),
            &obstacles,
        );
        self.emit(
            "prop_moved",
            Some(target),
            json!({"target": target, "x": x, "z": z}),
        );
        Ok(())
    }

    fn collect_obstacles(&self, exclude: EntityId) -> Vec<Obstacle> {
        let mut obstacles = Vec::new();
        self.store
            .for_each_obstacle(exclude, |position, collider, open| {
                obstacles.push(Obstacle {
                    position,
                    collider,
                    open,
                });
            });
        obstacles
    }

    /// Debug/test helper for dynamic nav checks.
    pub fn nav_blocked_at(&self, x: f32, z: f32) -> Option<bool> {
        self.spacetime.nav_blocked_at([x, z])
    }

    fn command_social(
        &mut self,
        actor: EntityId,
        target: Option<EntityId>,
        action: &str,
    ) -> Result<(), String> {
        let actor_id = self
            .entity(actor)
            .map(|e| e.content_id.to_string())
            .ok_or_else(|| format!("actor 不存在: {actor}"))?;
        let target_id = match target {
            Some(id) => {
                self.ensure_interaction_range(actor, id)?;
                Some(
                    self.entity(id)
                        .map(|e| e.content_id.to_string())
                        .ok_or_else(|| format!("target 不存在: {id}"))?,
                )
            }
            None => None,
        };
        let Some(social) = self.social.as_ref() else {
            return Err("当前内容包未启用 L4 社会层".to_string());
        };
        let step = social.plan_action(&actor_id, target_id.as_deref(), action)?;
        if let Some(social) = self.social.as_mut() {
            let events = social.apply_step(step);
            self.apply_social(events);
        }
        Ok(())
    }

    fn ensure_interaction_range(&self, actor: EntityId, target: EntityId) -> Result<(), String> {
        if !self.interaction_range.is_finite() {
            return Ok(());
        }
        let from = self
            .entity(actor)
            .map(|entity| entity.transform.position)
            .ok_or_else(|| format!("actor 不存在: {actor}"))?;
        let to = self
            .entity(target)
            .map(|entity| entity.transform.position)
            .ok_or_else(|| format!("target 不存在: {target}"))?;
        let dx = from[0] - to[0];
        let dz = from[2] - to[2];
        let distance = (dx * dx + dz * dz).sqrt();
        if distance > self.interaction_range {
            return Err(format!(
                "交互距离过远：{distance:.2}m > {:.2}m",
                self.interaction_range
            ));
        }
        Ok(())
    }

    fn command_interact(&mut self, actor: EntityId, target: EntityId) -> Result<(), String> {
        self.ensure_interaction_range(actor, target)?;
        if let Some(condition) = self.zone_conditions.get(&self.zone_id) {
            if condition.until_tick > self.spacetime.tick && condition.facilities_offline {
                let blocked = self
                    .entity(target)
                    .map(|entity| {
                        entity.kind == EntityKind::Prop
                            && entity.tags.iter().any(|tag| tag == "pressure")
                            && !entity.tags.iter().any(|tag| tag == "travel")
                    })
                    .unwrap_or(false);
                if blocked {
                    return Err("区域设施离线：等待压力事件结束".to_string());
                }
            }
        }
        let actor_entity = self
            .entity(actor)
            .map(Entity::from)
            .ok_or_else(|| format!("actor 不存在: {actor}"))?;
        let target_entity = self
            .entity(target)
            .map(Entity::from)
            .ok_or_else(|| format!("target 不存在: {target}"))?;

        self.emit(
            "interact",
            Some(actor),
            json!({"actor": actor_entity.content_id, "target": target_entity.content_id}),
        );

        if let Some(actions) = self.plan_rule("interact", &actor_entity, &target_entity) {
            self.apply_rule_actions(&actions, actor_entity.id, target_entity.id);
            return Ok(());
        }

        let outcome = subject::door_outcome(&actor_entity, &target_entity);
        if outcome == DoorInteraction::Opened {
            if let Some(mut entity) = self.entity_mut(target) {
                if let Some(door) = entity.door.as_mut() {
                    door.open = true;
                }
            }
        }
        match outcome {
            DoorInteraction::AlreadyOpen => {
                self.emit(
                    "toast",
                    Some(actor),
                    json!({"text": self.localize("loc:door.already_open")}),
                );
            }
            DoorInteraction::Opened => {
                self.emit(
                    "door_opened",
                    Some(target),
                    json!({"target": target_entity.content_id}),
                );
            }
            DoorInteraction::Locked => {
                let text = self.localize("loc:door.locked");
                self.emit("toast", Some(actor), json!({"text": text}));
            }
            DoorInteraction::NoDoor => {}
        }
        Ok(())
    }

    fn command_talk(&mut self, actor: EntityId, target: EntityId) -> Result<(), String> {
        self.ensure_interaction_range(actor, target)?;
        let actor_entity = self
            .entity(actor)
            .map(Entity::from)
            .ok_or_else(|| format!("actor 不存在: {actor}"))?;
        let target_entity = self
            .entity(target)
            .map(Entity::from)
            .ok_or_else(|| format!("target 不存在: {target}"))?;

        self.emit(
            "talk",
            Some(actor),
            json!({"actor": actor_entity.content_id, "target": target_entity.content_id}),
        );
        if let Some(social) = self.social.as_ref() {
            let step = social.plan_talk(&actor_entity.content_id, &target_entity.content_id);
            if let Some(social) = self.social.as_mut() {
                let events = social.apply_step(step);
                self.apply_social(events);
            }
        }

        if let Some(dialogue_id) = &target_entity.dialogue {
            if let Some(dialogue) = self.narrative.dialogue(dialogue_id) {
                if let Some(node) = dialogue.nodes.get(&dialogue.start) {
                    let text = self.localize(&node.text);
                    self.emit(
                        "dialogue_started",
                        Some(target),
                        json!({
                            "dialogue": dialogue_id,
                            "node": dialogue.start,
                            "speaker": node.speaker,
                            "text": text,
                            "choices": node.choices.iter().map(|c| json!({
                                "text": self.localize(&c.text),
                                "next": c.next
                            })).collect::<Vec<_>>()
                        }),
                    );
                }
            }
        }
        Ok(())
    }

    fn plan_dialogue_step(
        &self,
        dialogue_id: &str,
        node_id: &str,
        choice: usize,
    ) -> Result<Vec<functional::PlannedEvent>, String> {
        let dialogue = self
            .narrative
            .dialogue(dialogue_id)
            .ok_or_else(|| format!("对话不存在: {dialogue_id}"))?;
        let node = dialogue
            .nodes
            .get(node_id)
            .ok_or_else(|| format!("对话节点不存在: {node_id}"))?;
        let next_id = node
            .choices
            .get(choice)
            .map(|choice| choice.next.clone())
            .ok_or_else(|| format!("对话选项越界: {choice}"))?;
        let Some(next) = dialogue.nodes.get(&next_id) else {
            return Ok(vec![functional::PlannedEvent {
                kind: "dialogue_ended".to_string(),
                source: None,
                data: json!({"dialogue": dialogue_id, "node": node_id}),
            }]);
        };
        let text = self.localize(&next.text);
        let mut events = vec![functional::PlannedEvent {
            kind: "dialogue_node".to_string(),
            source: None,
            data: json!({
                "dialogue": dialogue_id,
                "node": next_id,
                "speaker": next.speaker,
                "text": text,
                "choices": next.choices.iter().map(|c| json!({
                    "text": self.localize(&c.text),
                    "next": c.next
                })).collect::<Vec<_>>(),
                "end": next.end.unwrap_or(false)
            }),
        }];
        if next.end.unwrap_or(false) || next.choices.is_empty() {
            events.push(functional::PlannedEvent {
                kind: "dialogue_ended".to_string(),
                source: None,
                data: json!({"dialogue": dialogue_id, "node": next_id}),
            });
        }
        Ok(events)
    }

    fn apply_dialogue_step(&mut self, events: Vec<functional::PlannedEvent>) {
        for event in events {
            self.emit(&event.kind, event.source, event.data);
        }
    }

    fn command_choose_dialogue(
        &mut self,
        dialogue_id: &str,
        node_id: &str,
        choice: usize,
    ) -> Result<(), String> {
        let step = self.plan_dialogue_step(dialogue_id, node_id, choice)?;
        self.apply_dialogue_step(step);
        Ok(())
    }

    fn plan_rule(&self, on: &str, actor: &Entity, target: &Entity) -> Option<Vec<ActionDef>> {
        for rule in &self.narrative.rules {
            if rule.on != on {
                continue;
            }
            if let Some(expected) = &rule.target {
                if expected != &target.content_id {
                    continue;
                }
            }
            let passes = rule
                .when
                .iter()
                .all(|condition| self.narrative.condition_ok(condition, actor));
            let actions = if passes { &rule.then } else { &rule.otherwise };
            if !actions.is_empty() {
                return Some(actions.clone());
            }
        }
        None
    }

    fn apply_rule_actions(&mut self, actions: &[ActionDef], actor: EntityId, target: EntityId) {
        self.run_actions(actions, actor, target);
    }

    fn run_actions(&mut self, actions: &[ActionDef], actor: EntityId, target: EntityId) {
        for action in actions {
            match action {
                ActionDef::SetFlag { flag, value } => self.set_flag(flag, *value),
                ActionDef::Toast { text } => {
                    let text = self.localize(text);
                    self.emit("toast", Some(actor), json!({"text": text}));
                }
                ActionDef::PlaySound { id } => {
                    self.emit("sound", Some(target), json!({"id": id}));
                }
                ActionDef::Emit { event } => {
                    self.emit(event, Some(target), json!({}));
                }
                ActionDef::GiveItem { item, count } => {
                    if let Some(mut entity) = self.entity_mut(actor) {
                        subject::give_item_mut(&mut entity, item, *count);
                    }
                    self.emit(
                        "item_acquired",
                        Some(actor),
                        json!({"item": item, "count": count}),
                    );
                }
                ActionDef::StartQuest { quest } => {
                    let _ = self.start_quest(quest);
                }
                ActionDef::OpenDoor => {
                    let opened = self
                        .entity_mut(target)
                        .map(|mut entity| subject::force_open_door_mut(&mut entity))
                        .unwrap_or(false);
                    if opened {
                        self.emit("door_opened", Some(target), json!({"target": target}));
                    }
                }
                ActionDef::EnterZone { zone, x, z } => {
                    if let Err(error) = self.enter_zone(zone, *x, *z) {
                        self.last_error = Some(format!("进入区域失败: {error}"));
                    }
                }
                ActionDef::AdjustStock { key, delta } => {
                    if let Err(error) = self.adjust_stock(key, *delta) {
                        self.last_error = Some(format!("库存调整失败: {error}"));
                    }
                }
            }
        }
    }

    pub fn set_flag(&mut self, flag: &str, value: bool) {
        if self.narrative.set_flag(flag, value) {
            self.emit("flag_changed", None, json!({"flag": flag, "value": value}));
        }
    }

    pub fn start_quest(&mut self, quest: &str) -> Result<(), String> {
        if self.narrative.start_quest(quest)? {
            self.emit("quest_started", None, json!({"quest": quest}));
        }
        Ok(())
    }

    pub fn flags(&self) -> &BTreeMap<String, bool> {
        &self.narrative.flags
    }

    pub fn quests(&self) -> &BTreeMap<String, QuestState> {
        &self.narrative.quests
    }

    fn plan_quests(&self, event: &EventEnvelope) -> (BTreeMap<String, QuestState>, Vec<String>) {
        let defs = self.narrative.quest_defs.clone();
        let mut quests = self.narrative.quests.clone();
        let mut completed = Vec::new();
        for (id, state) in quests.iter_mut() {
            if !state.active || state.completed {
                continue;
            }
            let Some(def) = defs.get(id) else {
                continue;
            };
            for objective in &def.objectives {
                let key = objective_key(objective);
                if state.progress.get(&key).copied().unwrap_or(0) >= 1 {
                    continue;
                }
                if objective_matches(objective, event) {
                    state.progress.insert(key, 1);
                }
            }
            let done = def
                .objectives
                .iter()
                .all(|o| state.progress.get(&objective_key(o)).copied().unwrap_or(0) >= 1);
            if done {
                state.active = false;
                state.completed = true;
                completed.push(id.clone());
            }
        }
        (quests, completed)
    }

    fn apply_quest_plan(&mut self, quests: BTreeMap<String, QuestState>, completed: Vec<String>) {
        self.narrative.quests = quests;
        let defs = self.narrative.quest_defs.clone();
        for id in completed {
            self.emit("quest_completed", None, json!({"quest": id}));
            if let Some(def) = defs.get(&id).cloned() {
                for reward in &def.rewards {
                    match reward {
                        RewardDef::Flag { flag, value } => self.set_flag(flag, *value),
                        RewardDef::Item { item, count } => {
                            if let Some(mut player) = self.entity_mut(self.player) {
                                subject::give_item_mut(&mut player, item, *count);
                            }
                            self.emit(
                                "item_acquired",
                                Some(self.player),
                                json!({"item": item, "count": count}),
                            );
                        }
                    }
                }
            }
        }
    }

    fn progress_quests(&mut self, event: &EventEnvelope) {
        let (quests, completed) = self.plan_quests(event);
        self.apply_quest_plan(quests, completed);
    }

    pub fn emit(&mut self, kind: &str, source: Option<EntityId>, data: Value) {
        let event = EventEnvelope {
            seq: self.event_seq,
            tick: self.spacetime.tick,
            kind: kind.to_string(),
            source,
            data,
        };
        self.event_seq = self.event_seq.saturating_add(1);
        self.events.push(event.clone());
        self.progress_quests(&event);
        self.enqueue_scripts(&event);
    }

    fn script_context(&self, event: &EventEnvelope) -> Result<String, String> {
        let snapshot = self.snapshot();
        serde_json::to_string(&json!({
            "tick": self.spacetime.tick,
            "event": event,
            "flags": self.narrative.flags,
            "quests": self.narrative.quests,
            "entities": snapshot.entities,
            "player": snapshot.player,
            "zone_id": snapshot.zone_id,
            "metrics": self.metrics,
            "stocks": self.stocks,
            "systems": snapshot.systems,
            "social": snapshot.social,
        }))
        .map_err(|e| format!("脚本上下文序列化失败: {e}"))
    }

    /// External-shell boundary: take deferred script invocations without
    /// executing them. An EffectExecutor can run the host outside the core and
    /// feed commands back through `apply_script_commands`.
    pub fn take_script_invocations(&mut self) -> Vec<ScriptInvocation> {
        std::mem::take(&mut self.script_queue)
    }

    /// External-shell boundary: enqueue commands produced by an effect executor.
    pub fn apply_script_commands(&mut self, commands: Vec<Command>) {
        let take = commands.len().min(128);
        self.pending.extend(commands.into_iter().take(take));
    }

    pub fn has_pending_script_invocations(&self) -> bool {
        !self.script_queue.is_empty()
    }

    fn enqueue_scripts(&mut self, event: &EventEnvelope) {
        if !self.script_enabled || !self.narrative.should_run_script(&event.kind) {
            return;
        }
        match self.script_context(event) {
            Ok(context) => self.script_queue.push(ScriptInvocation {
                event_kind: event.kind.clone(),
                source: event.source,
                context,
            }),
            Err(error) => {
                self.last_error = Some(error);
            }
        }
    }

    /// L3 shell phase: execute deferred script effects, then the tick hook.
    fn drain_script_effects(&mut self) {
        if !self.has_script_host() {
            return;
        }
        let queue = self.take_script_invocations();
        for invocation in queue {
            let Some(host) = self.narrative.script_host_mut() else {
                break;
            };
            match host.on_event(&invocation.context) {
                Ok(commands) => {
                    let take = commands.len().min(128);
                    self.pending.extend(commands.into_iter().take(take));
                }
                Err(error) => {
                    self.last_error = Some(format!("script: {error}"));
                    let seq = self.event_seq;
                    self.event_seq = self.event_seq.saturating_add(1);
                    self.events.push(EventEnvelope {
                        seq,
                        tick: self.spacetime.tick,
                        kind: "script_error".to_string(),
                        source: invocation.source,
                        data: json!({"error": error, "script_event": invocation.event_kind}),
                    });
                }
            }
        }
    }

    pub fn drain_events(&mut self) -> Vec<EventEnvelope> {
        std::mem::take(&mut self.events)
    }

    pub fn events_json_lines(&self) -> String {
        let mut out = String::new();
        for event in &self.events {
            if let Ok(line) = serde_json::to_string(event) {
                out.push_str(&line);
                out.push('\n');
            }
        }
        out
    }

    pub fn ending_snapshot(&self) -> Option<EndingSnapshot> {
        if self.systems.is_none() && self.social.is_none() && self.metrics.is_empty() {
            return None;
        }
        let policy = self
            .systems
            .as_ref()
            .map(|systems| systems.snapshot().policy)
            .unwrap_or_else(|| "balance".to_string());
        let power = self.metrics.get("dispatch.power").copied().unwrap_or(0) as f32;
        let water = self.metrics.get("dispatch.water").copied().unwrap_or(0) as f32;
        let manual = self.metrics.get("dispatch.manual").copied().unwrap_or(0) as f32;
        let repairs = self.metrics.get("repair.links").copied().unwrap_or(0) as f32;
        let ending_cfg = self.pack.world.ending.as_ref();
        let policy_weight = ending_cfg
            .and_then(|ending| ending.policy_weights.get(&policy))
            .map(|weight| {
                power * weight.power
                    + water * weight.water
                    + manual * weight.manual
                    + repairs * weight.repair
            })
            .unwrap_or_else(|| match policy.as_str() {
                "commons" => power * 2.0 + water * 2.0 + repairs * 2.0,
                "irrigate" => water * 3.0 + repairs,
                "compute" => power * 2.0,
                "profit" => manual * 2.0,
                "balance" => power + water,
                _ => 0.0,
            });
        let civic = (power + water + manual) * 2.0 + repairs * 3.0;
        let avg_trust = self
            .social
            .as_ref()
            .map(|social| {
                let trusts: Vec<f32> = social
                    .snapshot()
                    .factions
                    .values()
                    .map(|faction| faction.trust as f32)
                    .collect();
                if trusts.is_empty() {
                    0.0
                } else {
                    trusts.iter().sum::<f32>() / trusts.len() as f32
                }
            })
            .unwrap_or(0.0);
        let pressures: Vec<f32> = self
            .zone_pressure
            .values()
            .map(|value| *value as f32)
            .collect();
        let avg_pressure = if pressures.is_empty() {
            0.0
        } else {
            pressures.iter().sum::<f32>() / pressures.len() as f32
        };
        let crisis = if self
            .narrative
            .flags
            .get("flag.orbital.crisis")
            .copied()
            .unwrap_or(false)
        {
            1.0
        } else {
            0.0
        };
        let fallback_score = policy_weight * 2.0 + civic * 2.0 + avg_trust * 0.5
            - avg_pressure * 0.2
            - crisis * 10.0;
        let score = if let Some(ending) = ending_cfg {
            if ending.formula.is_empty() {
                fallback_score
            } else {
                ending
                    .formula
                    .iter()
                    .map(|term| {
                        let registered = ending.source_registry.get(&term.source).map(|source| {
                            let total: f32 = if source.metrics.is_empty() {
                                source
                                    .metric
                                    .as_ref()
                                    .and_then(|metric| self.metrics.get(metric))
                                    .map(|value| *value as f32)
                                    .unwrap_or(0.0)
                            } else {
                                source
                                    .metrics
                                    .iter()
                                    .map(|part| {
                                        self.metrics
                                            .get(&part.metric)
                                            .map(|value| *value as f32 * part.weight)
                                            .unwrap_or(0.0)
                                    })
                                    .sum()
                            };
                            total * source.scale
                        });
                        let value = if let Some(value) = registered {
                            value
                        } else {
                            match term.source.as_str() {
                                "policy_weight" => policy_weight,
                                "civic" => civic,
                                "avg_trust" => avg_trust,
                                "avg_pressure" => avg_pressure,
                                "crisis" => crisis,
                                "power" => power,
                                "water" => water,
                                "manual" => manual,
                                "repair" => repairs,
                                "metric" => term
                                    .metric
                                    .as_ref()
                                    .and_then(|metric| self.metrics.get(metric))
                                    .map(|value| *value as f32)
                                    .unwrap_or(0.0),
                                _ => 0.0,
                            }
                        };
                        value * term.weight
                    })
                    .sum()
            }
        } else {
            fallback_score
        };
        let grades = ending_cfg.and_then(|ending| ending.grades.as_ref());
        let exemplary = grades.map(|g| g.exemplary).unwrap_or(20.0);
        let stable = grades.map(|g| g.stable).unwrap_or(6.0);
        let maintain = grades.map(|g| g.maintain).unwrap_or(-5.0);
        let grade = if score >= exemplary {
            "典范"
        } else if score >= stable {
            "稳定"
        } else if score >= maintain {
            "维持"
        } else {
            "失衡"
        };
        Some(EndingSnapshot {
            score_milli: (score * 1000.0).round() as i64,
            grade: grade.to_string(),
        })
    }

    pub fn snapshot(&self) -> Snapshot {
        let entities: Vec<Entity> = self.store.to_entities();
        Snapshot {
            tick: self.spacetime.tick,
            clock_minutes: self.spacetime.clock_minutes,
            seed: self.seed,
            rng_state: self.rng.state,
            flags: self.narrative.flags.clone(),
            quests: self.narrative.quests.clone(),
            entities,
            player: self.player,
            zone_id: self.zone_id.clone(),
            suspended: self.suspended,
            timescale_milli: (self.timescale * 1000.0).round() as i64,
            move_intent: self.spacetime.move_intent,
            path: self.spacetime.path.clone(),
            path_index: self.spacetime.path_index,
            social: self.social.as_ref().map(Social::snapshot),
            systems: self.systems.as_ref().map(Systems::snapshot),
            npc_paths: self.npc_paths.clone(),
            zone_entities: self.zone_entities.clone(),
            zone_pressure: self.zone_pressure.clone(),
            zone_conditions: self.zone_conditions.clone(),
            zone_grids: self.zone_grids.clone(),
            dispatch_usage: self.dispatch_usage.clone(),
            grid_links: self.grid_links.clone(),
            grid_flows: self.grid_flows.clone(),
            metrics: self.metrics.clone(),
            ending: self.ending_snapshot(),
            stocks: self.stocks.clone(),
            script_state: self.narrative.script_state(),
        }
    }

    pub fn state_hash(&self) -> u64 {
        let snap = self.snapshot();
        let bytes = serde_json::to_vec(&snap).unwrap_or_default();
        let hash = xxhash_rust::xxh3::xxh3_64(&bytes);
        if hash == 0 {
            1
        } else {
            hash
        }
    }

    fn restore_snapshot(&mut self, snap: Snapshot) -> Result<(), String> {
        self.spacetime.tick = snap.tick;
        self.spacetime.clock_minutes = snap.clock_minutes;
        self.seed = snap.seed;
        self.rng.state = snap.rng_state;
        self.narrative.flags = snap.flags;
        self.narrative.quests = snap.quests;
        self.zone_id = snap.zone_id;
        if let Some(zone) = self.pack.zones.get(&self.zone_id) {
            self.spacetime.zone_bounds = Some((zone.bounds.min, zone.bounds.max));
            self.spacetime.nav = zone
                .nav
                .as_ref()
                .and_then(|id| self.pack.navs.get(id))
                .cloned();
        } else {
            return Err(format!("存档区域不存在: {}", self.zone_id));
        }
        self.suspended = snap.suspended;
        self.timescale = (snap.timescale_milli as f64) / 1000.0;
        self.spacetime.move_intent = snap.move_intent;
        self.spacetime.path = snap.path;
        self.spacetime.path_index = snap.path_index;
        self.npc_paths = snap.npc_paths;
        self.zone_entities = snap.zone_entities;
        self.zone_pressure = snap.zone_pressure;
        self.zone_conditions = snap.zone_conditions;
        self.zone_grids = snap.zone_grids;
        self.dispatch_usage = snap.dispatch_usage;
        self.grid_links = snap.grid_links;
        self.grid_flows = snap.grid_flows;
        self.metrics = snap.metrics;
        self.stocks = snap.stocks;
        self.pending_script_state = snap.script_state;
        self.events.clear();
        self.event_seq = 0;
        self.pending.clear();

        self.store.from_entities(snap.entities);
        self.player = snap.player;
        self.social = snap.social.map(Social::from_snapshot);
        self.systems = snap.systems.and_then(|state| {
            let mut systems = self.systems.take()?;
            systems.restore(state);
            Some(systems)
        });
        if self.entity(self.player).is_none() {
            return Err("存档缺少 player 实体".to_string());
        }
        Ok(())
    }

    pub fn save_bytes(&self) -> Result<Vec<u8>, String> {
        let mut envelope = SaveEnvelope {
            format_version: 1,
            core_version: env!("CARGO_PKG_VERSION").to_string(),
            pack_id: self.pack_id.clone(),
            pack_version: self.pack_version.clone(),
            pack_hash: self.pack_hash.clone(),
            seed: self.seed,
            tick: self.spacetime.tick,
            snapshot: self.snapshot(),
            checksum: 0,
        };
        let bytes = serde_json::to_vec(&envelope).map_err(|e| format!("存档序列化失败: {e}"))?;
        envelope.checksum = xxhash_rust::xxh3::xxh3_64(&bytes);
        serde_json::to_vec_pretty(&envelope).map_err(|e| format!("存档序列化失败: {e}"))
    }

    pub fn load_bytes(pack: &Pack, bytes: &[u8]) -> Result<Self, String> {
        let envelope: SaveEnvelope =
            serde_json::from_slice(bytes).map_err(|e| format!("存档解析失败: {e}"))?;
        if envelope.format_version != 1 {
            return Err(format!("不支持的存档格式版本: {}", envelope.format_version));
        }
        let expected_hash = pack.hash().map_err(|e| e.to_string())?;
        if envelope.pack_id != pack.manifest.id
            || envelope.pack_version != pack.manifest.version
            || envelope.pack_hash != expected_hash
        {
            return Err("存档与内容包不匹配".to_string());
        }
        let checksum = envelope.checksum;
        let mut probe = envelope.clone();
        probe.checksum = 0;
        let probe_bytes = serde_json::to_vec(&probe).map_err(|e| format!("存档校验失败: {e}"))?;
        let actual = xxhash_rust::xxh3::xxh3_64(&probe_bytes);
        if actual != checksum {
            return Err("存档校验和错误（文件损坏或被修改）".to_string());
        }
        let mut world = Self::from_pack(pack, expected_hash)?;
        world.restore_snapshot(envelope.snapshot)?;
        Ok(world)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SaveEnvelope {
    pub format_version: u32,
    pub core_version: String,
    pub pack_id: String,
    pub pack_version: String,
    pub pack_hash: String,
    pub seed: u64,
    pub tick: u64,
    pub snapshot: Snapshot,
    pub checksum: u64,
}

fn objective_key(objective: &ObjectiveDef) -> String {
    match objective {
        ObjectiveDef::Talk { target } => format!("talk:{target}"),
        ObjectiveDef::Flag { flag, .. } => format!("flag:{flag}"),
        ObjectiveDef::Acquire { item } => format!("acquire:{item}"),
    }
}

fn objective_matches(objective: &ObjectiveDef, event: &EventEnvelope) -> bool {
    match objective {
        ObjectiveDef::Talk { target } => {
            event.kind == "talk" && data_str(event, "target").as_deref() == Some(target)
        }
        ObjectiveDef::Flag { flag, value } => {
            event.kind == "flag_changed"
                && data_str(event, "flag").as_deref() == Some(flag)
                && data_bool(event, "value") == Some(*value)
        }
        ObjectiveDef::Acquire { item } => {
            event.kind == "item_acquired" && data_str(event, "item").as_deref() == Some(item)
        }
    }
}

fn data_str(event: &EventEnvelope, key: &str) -> Option<String> {
    event
        .data
        .get(key)
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
}

fn data_bool(event: &EventEnvelope, key: &str) -> Option<bool> {
    event.data.get(key).and_then(|v| v.as_bool())
}
