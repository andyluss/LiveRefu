pub mod command;
pub mod entity;
pub mod event;
pub mod ids;
mod layers;
pub mod nav;
pub mod rng;
pub mod script;
pub mod store;
pub use script::ScriptHost;
pub mod runner;
pub mod trace;
pub mod world;

pub use command::Command;
pub use entity::{Door, Entity, EntityKind, Interactable, ItemStack, Transform};
pub use event::EventEnvelope;
pub use ids::EntityId;
pub use layers::social::SocialSnapshot;
pub use layers::systems::SystemsSnapshot;
pub use rng::Rng;
pub use runner::{
    first_divergence, run_idle, run_trace, run_trace_with_external_host, run_trace_with_host,
    Keyframe, RunResult,
};
pub use trace::{Trace, TraceCommand, TraceStep};
pub use world::{
    apply_plan, plan_command, DomainError, Effect, PatchOp, Plan, PlannedEvent, QuestState,
    Snapshot, StatePatch, StepEnv, World,
};

pub const CORE_VERSION: &str = env!("CARGO_PKG_VERSION");
