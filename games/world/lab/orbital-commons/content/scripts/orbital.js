const OUTCOME_FLAGS = {
  commons: "flag.orbital.outcome.commons",
  irrigate: "flag.orbital.outcome.irrigate",
  compute: "flag.orbital.outcome.compute",
  profit: "flag.orbital.outcome.profit",
  balance: "flag.orbital.outcome.balance"
};

function reaction(faction, delta) {
  return { op: "adjust_faction_trust", faction, delta };
}

function armFaults(ctx) {
  if (ctx.state.faultsArmed) return [];
  ctx.state.faultsArmed = true;
  const now = Number(ctx.tick) || 0;
  const at = (minutes) => Math.max(1, minutes * 60 - now);
  const flags = ctx.flags || {};
  if (!flags["flag.orbital.fault.coolant"] && !flags["flag.orbital.fault.coolant_fixed"]) {
    ctx.after(at(45), [{ op: "emit", event: "orbital.fault.coolant" }]);
  }
  if (!flags["flag.orbital.fault.relay"] && !flags["flag.orbital.fault.relay_fixed"]) {
    ctx.after(at(90), [{ op: "emit", event: "orbital.fault.relay" }]);
  }
  if (!flags["flag.orbital.crisis"]) {
    ctx.after(at(135), [{ op: "emit", event: "orbital.crisis.check" }]);
  }
  if (!flags["flag.orbital.assembly"] && !flags["flag.orbital.assembly_convened"]) {
    ctx.after(at(180), [{ op: "emit", event: "orbital.assembly" }]);
  }
  return [];
}

function onEvent(ctx) {
  if (ctx.event.kind === "orbital.resume") {
    // Timers are intentionally not part of the world snapshot; rebuild the
    // remaining deterministic fault schedule after a save/load.
    ctx.state.faultsArmed = false;
    return armFaults(ctx);
  }
  const first = armFaults(ctx);
  if (ctx.event.kind === "orbital.fault.coolant") {
    return [{ op: "set_flag", flag: "flag.orbital.fault.coolant", value: true },
      { op: "toast", text: "警报：冷却回路失压。公共环开始质疑机务维护。" },
      reaction("faction.ringworks", -2), reaction("faction.commons", 1)];
  }
  if (ctx.event.kind === "orbital.fault.relay") {
    return [{ op: "set_flag", flag: "flag.orbital.fault.relay", value: true },
      { op: "toast", text: "警报：码头信号继电离线。码头网络被推到风口。" },
      reaction("faction.dock", -1), reaction("faction.ringworks", -1), reaction("faction.commons", 1)];
  }
  if (ctx.event.kind === "orbital.coolant.fixed") {
    return [reaction("faction.ringworks", 3), reaction("faction.commons", 1),
      { op: "toast", text: "冷却恢复。机务环挽回了部分信任。" }];
  }
  if (ctx.event.kind === "orbital.relay.fixed") {
    return [reaction("faction.dock", 2), reaction("faction.ringworks", 2),
      { op: "toast", text: "继电恢复。码头与机务重新上线。" }];
  }
  if (ctx.event.kind === "schedule_conflict") {
    if (ctx.state.conflictSeen) return [];
    ctx.state.conflictSeen = true;
    return [{ op: "set_flag", flag: "flag.orbital.conflict", value: true },
      { op: "toast", text: "班次冲突：两组人同时占用公共设施。" },
      reaction("faction.commons", -1), reaction("faction.ringworks", -1)];
  }
  if (ctx.event.kind === "orbital.conflict.resolved") {
    return [reaction("faction.commons", 1), reaction("faction.ringworks", 1),
      { op: "toast", text: "班次冲突已调解，议事环恢复秩序。" }];
  }
  if (ctx.event.kind === "orbital.assembly") {
    const calm = ctx.flags["flag.orbital.conflict_resolved"];
    const dispatches = Number(ctx.metrics?.["dispatch.transfers"] ?? 0);
    const repairs = Number(ctx.metrics?.["repair.links"] ?? 0);
    const tier = dispatches >= 5 || repairs >= 3 ? 3 : dispatches >= 2 || repairs >= 1 ? 2 : 1;
    const civic = dispatches > 0 || repairs > 0;
    const delta = calm ? tier : -1;
    const changed = [reaction("faction.commons", delta), reaction("faction.ringworks", delta), reaction("faction.verdant", delta), reaction("faction.dock", delta)];
    const note = calm
      ? (civic ? `派系大会召开。互助等级 ${tier} 被记入城市账本。` : "派系大会召开。城市仍有共识。")
      : "派系大会在争吵中召开，城市裂痕加深。";
    return [{ op: "set_flag", flag: "flag.orbital.assembly", value: true },
      { op: "toast", text: note }].concat(changed);
  }
  if (ctx.event.kind === "resource_transferred") {
    return [{ op: "set_flag", flag: "flag.orbital.dispatch_seen", value: true }];
  }
  if (ctx.event.kind === "grid_link_event" && ctx.event.data?.repaired) {
    return [{ op: "set_flag", flag: "flag.orbital.repair_seen", value: true }];
  }
  if (ctx.event.kind === "orbital.crisis.check") {
    const unresolved = ctx.flags["flag.orbital.fault.coolant"] || ctx.flags["flag.orbital.fault.relay"];
    if (!unresolved) return [];
    return [{ op: "set_flag", flag: "flag.orbital.crisis", value: true },
      { op: "toast", text: "连锁故障：城市进入降级运行，所有派系都失去耐心。" },
      reaction("faction.commons", -2), reaction("faction.ringworks", -2), reaction("faction.verdant", -2)];
  }
  if (ctx.event.kind !== "system_policy_changed") return first;
  const policy = ctx.event.data.policy;
  const chosen = OUTCOME_FLAGS[policy] || OUTCOME_FLAGS.balance;
  const commands = Object.values(OUTCOME_FLAGS).map((flag) => ({ op: "set_flag", flag, value: false }));
  commands.push({ op: "set_flag", flag: chosen, value: true });
  commands.push({ op: "set_flag", flag: "flag.orbital.resolved", value: true });
  commands.push({ op: "toast", text: "公民指令已签署：" + policy });
  const reactions = {
    commons: [["faction.commons", 2], ["faction.ringworks", -1], ["faction.verdant", 1]],
    irrigate: [["faction.verdant", 2], ["faction.commons", -1], ["faction.ringworks", 1]],
    compute: [["faction.ringworks", 2], ["faction.commons", -2], ["faction.verdant", -1]],
    profit: [["faction.dock", 2], ["faction.commons", -2], ["faction.ringworks", 1]],
    balance: [["faction.commons", 1], ["faction.ringworks", 1], ["faction.verdant", 1], ["faction.dock", 1]]
  }[policy] || [];
  for (const [faction, delta] of reactions) commands.push(reaction(faction, delta));
  return first.concat(commands);
}
