// 接水管逻辑自测：用 esbuild 把 TS 逻辑层打包后直接跑 node，不引入测试框架
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'connect-test-'));
const out = join(dir, 'logic.mjs');
await build({
  entryPoints: ['src/games/connect/engine.ts'],
  outfile: out,
  bundle: true,
  format: 'esm',
  platform: 'neutral',
});
const logic = await import(pathToFileURL(out).href);

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('  ✗', msg); }
}

// 生成器：1~200 关 + 10 个日期，每关把主干全部摆正后必须通关
console.log('▶ 生成器有解性（1~200 关 + 10 个每日关）');
for (let id = 1; id <= 200; id++) {
  let state = logic.startLevel(id);
  for (const idx of state.level.path) {
    if (state.level.cells[idx].mask !== state.level.cells[idx].solution) {
      state = logic.rotateCell(state, idx);
      // 一个格子最多转 4 次回到原位，这里最多转 3 次足够
      for (let t = 0; t < 3 && state.level.cells[idx].mask !== state.level.cells[idx].solution; t++) {
        state = logic.rotateCell(state, idx);
      }
    }
  }
  state = logic.checkWin(state);
  assert(state.won, `第 ${id} 关摆正后不通关`);
}
for (const d of ['2026-12-02', '2026-12-03', '2027-01-01', '2025-06-15', '2024-02-29', '2026-01-01', '2026-07-07', '2026-10-31', '2026-11-11', '2026-12-31']) {
  let state = logic.startDaily(d);
  for (const idx of state.level.path) {
    for (let t = 0; t < 4 && state.level.cells[idx].mask !== state.level.cells[idx].solution; t++) {
      state = logic.rotateCell(state, idx);
    }
  }
  state = logic.checkWin(state);
  assert(state.won, `每日关 ${d} 摆正后不通关`);
}

// 确定性：同一关两次生成必须完全一致
console.log('▶ 确定性');
const a = logic.startLevel(42).level;
const b = logic.startLevel(42).level;
assert(JSON.stringify(a) === JSON.stringify(b), '第 42 关两次生成不一致');
assert(JSON.stringify(logic.startDaily('2026-12-02').level) === JSON.stringify(logic.startDaily('2026-12-02').level), '每日关两次生成不一致');

// 开局不能已经通关
console.log('▶ 开局状态');
for (let id = 1; id <= 100; id++) {
  const s = logic.checkWin(logic.startLevel(id));
  assert(!s.won, `第 ${id} 关开局已通关`);
}

// 旋转与提示
console.log('▶ 旋转与提示');
let s = logic.startLevel(7);
const first = s.level.cells[0].mask;
s = logic.rotateCell(s, 0);
assert(s.level.cells[0].mask !== first, '旋转没有改变掩码');
assert(s.moves === 1, '旋转没有增加步数');
const before = s.hintsUsed;
s = logic.useHint(s);
assert(s.hintsUsed === before + 1, '提示没有增加计数');

// 进度：存档写入必须真的生效（回归：spread 顺序 bug 导致 stars/maxLevel 恒为 0）
console.log('▶ 进度存档');
const { build: build2 } = await import('esbuild');
const pOut = join(dir, 'progress.mjs');
await build2({ entryPoints: ['src/games/connect/progress.ts'], outfile: pOut, bundle: true, format: 'esm', platform: 'neutral' });
const P = await import(pathToFileURL(pOut).href);
let saved = null;
const memStore = { get: () => null, set: (k, v) => { saved = v; } };
let p = P.loadProgress(memStore);
p = P.completeLevel(p, 3, 2);
assert(p.maxLevel === 3 && p.stars === 2, `通关进度未生效: ${JSON.stringify(p)}`);
P.saveProgress(memStore, p);
assert(saved && JSON.parse(saved).stars === 2, '存档未写入 stars');

// 结算星级
console.log('▶ 结算');
const done = logic.checkWin(s);
const r = logic.result(done);
assert(r.stars >= 1 && r.stars <= 3, '星级超出范围');

rmSync(dir, { recursive: true, force: true });
if (failed) { console.error(`\n✗ ${failed} 项失败`); process.exit(1); }
console.log('\n✓ 全部通过');
