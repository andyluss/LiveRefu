// 目录入口：Node 24 的 `node --test tests/` 会按目录 index 解析（不会自动展开目录里的 *.test.mjs）。
// 这里把 `tests/` 转给真正的测试文件；`node --test tests/sim.test.mjs` 也可直接跑。
import('./sim.test.mjs');
