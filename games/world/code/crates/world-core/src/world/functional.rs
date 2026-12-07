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
    pub data: Value,
}

#[derive(Clone, Debug)]
pub enum PatchOp {
    SetFlag { flag: String, value: bool },
    AdjustStock { key: String, delta: i64 },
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

/// Read-only planning for a supported command. `None` means "not migrated yet",
/// which lets the imperative shell keep the old path during incremental migration.
pub fn plan_command(world: &World, command: &Command) -> Result<Option<Plan>, DomainError> {
    match command {
        Command::SetFlag { flag, value } => {
            let old = world.narrative.flags.get(flag).copied().unwrap_or(false);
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
                    data: json!({"flag": flag, "value": value}),
                }],
                ..Plan::default()
            }))
        }
        Command::AdjustStock { key, delta } => {
            let current = world.stocks.get(key).copied().unwrap_or(0);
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
        }
    }
    for event in plan.events {
        world.emit(&event.kind, None, event.data);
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
