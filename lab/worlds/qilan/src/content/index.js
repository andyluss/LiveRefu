// 内容聚合出口：引擎只从这里取「会改变规则」的数据（世界、事件、学徒、卷）。
// 图志、结局纯文本由界面按需从各自模块导入，避免引擎依赖叙事文本。

export * from './world.js';
export { EVENTS } from './events.js';
export { APPRENTICES } from './apprentices.js';
export { VOLUMES } from './volumes.js';
