const OUTCOME_FLAGS = {
  commons: "flag.orbital.outcome.commons",
  irrigate: "flag.orbital.outcome.irrigate",
  compute: "flag.orbital.outcome.compute",
  profit: "flag.orbital.outcome.profit",
  balance: "flag.orbital.outcome.balance"
};

function armFaults(ctx) {
  if (ctx.state.faultsArmed) return [];
  ctx.state.faultsArmed = true;
  const now = Number(ctx.tick) || 0;
  const at = (minutes) => Math.max(1, minutes * 60 - now);
  ctx.after(at(45), [{ op: "emit", event: "orbital.fault.coolant" }]);
  ctx.after(at(90), [{ op: "emit", event: "orbital.fault.relay" }]);
  ctx.after(at(135), [{ op: "emit", event: "orbital.crisis.check" }]);
  return [];
}

function onEvent(ctx) {
  const first = armFaults(ctx);
  if (ctx.event.kind === "orbital.fault.coolant") {
    return [{ op: "set_flag", flag: "flag.orbital.fault.coolant", value: true },
      { op: "toast", text: "警报：冷却回路失压。" }];
  }
  if (ctx.event.kind === "orbital.fault.relay") {
    return [{ op: "set_flag", flag: "flag.orbital.fault.relay", value: true },
      { op: "toast", text: "警报：码头信号继电离线。" }];
  }
  if (ctx.event.kind === "orbital.crisis.check") {
    const unresolved = ctx.flags["flag.orbital.fault.coolant"] || ctx.flags["flag.orbital.fault.relay"];
    if (!unresolved) return [];
    return [{ op: "set_flag", flag: "flag.orbital.crisis", value: true },
      { op: "toast", text: "连锁故障：城市进入降级运行。" }];
  }
  if (ctx.event.kind !== "system_policy_changed") return first;
  const policy = ctx.event.data.policy;
  const chosen = OUTCOME_FLAGS[policy] || OUTCOME_FLAGS.balance;
  const commands = Object.values(OUTCOME_FLAGS).map((flag) => ({ op: "set_flag", flag, value: false }));
  commands.push({ op: "set_flag", flag: chosen, value: true });
  commands.push({ op: "set_flag", flag: "flag.orbital.resolved", value: true });
  commands.push({ op: "toast", text: "公民指令已签署：" + policy });
  return first.concat(commands);
}
