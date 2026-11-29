const OUTCOME_FLAGS = {
  commons: "flag.orbital.outcome.commons",
  irrigate: "flag.orbital.outcome.irrigate",
  compute: "flag.orbital.outcome.compute",
  profit: "flag.orbital.outcome.profit",
  balance: "flag.orbital.outcome.balance"
};

function onEvent(ctx) {
  if (ctx.event.kind !== "system_policy_changed") return [];
  const policy = ctx.event.data.policy;
  const chosen = OUTCOME_FLAGS[policy] || OUTCOME_FLAGS.balance;
  const commands = Object.values(OUTCOME_FLAGS).map((flag) => ({
    op: "set_flag", flag, value: false
  }));
  commands.push({ op: "set_flag", flag: chosen, value: true });
  commands.push({ op: "set_flag", flag: "flag.orbital.resolved", value: true });
  commands.push({ op: "toast", text: "公民指令已签署：" + policy });
  return commands;
}
