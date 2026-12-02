// 割草幸存者逻辑自测：用 esbuild 把 TS 逻辑层打包后直接跑 node，不引入测试框架
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'survivor-test-'));
const out = join(dir, 'engine.mjs');
await build({
  entryPoints: ['src/games/survivor/engine.ts'],
  outfile: out,
  bundle: true,
  format: 'esm',
  platform: 'neutral',
});
const E = await import(pathToFileURL(out).href);

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('  ✗', msg); }
}
const STEP = 1 / 60;

// 开局状态
console.log('▶ 开局状态');
const s0 = E.createGame(1);
assert(s0.player.level === 1 && s0.player.skills.blade === 1, '开局应为 1 级且只有飞刀');
assert(s0.player.hp === 100 && s0.enemies.length === 0, '开局状态异常');
assert(!s0.victory && !s0.gameOver, '开局不应已结束');
// 不同关卡种子不同，同一关卡种子一致
assert(JSON.stringify(E.createGame(1).rng) === JSON.stringify(E.createGame(1).rng), '同关卡种子应一致');
assert(JSON.stringify(E.createGame(1).rng) !== JSON.stringify(E.createGame(2).rng), '不同关卡种子应不同');

// 60 秒挂机（不动）：能刷怪、能升级、能选卡、不能卡死
console.log('▶ 挂机推进 60 秒');
let s = E.createGame(1);
for (let f = 0; f < 60 * 60; f++) {
  E.step(s, { dx: 0, dy: 0 }, STEP);
  s.events.length = 0;
  if (s.upgrades.length) {
    // 轮换选择不同技能，模拟真人配装
    const pick = s.upgrades[(f / 60 | 0) % s.upgrades.length];
    E.applyUpgrade(s, pick.skill);
  }
  if (s.victory || s.gameOver) break;
}
assert(s.kills > 0, '挂机 60 秒应击杀至少一只怪');
assert(s.player.level > 1, `挂机 60 秒应升级，实际 ${s.player.level}`);
assert(s.time > 0, '时间未推进');
assert(s.enemies.length <= 200, '怪物数量超过上限');
console.log(`  60s: ${s.kills} 杀 / ${s.player.level} 级 / ${s.enemies.length} 怪在场`);

// 击杀达标 → Boss 登场
console.log('▶ Boss 触发与胜利');
let b = E.createGame(1);
b.killTarget = 3;
for (let f = 0; f < 60 * 120 && !b.victory && !b.gameOver; f++) {
  E.step(b, { dx: 0, dy: 0 }, STEP);
  b.events.length = 0;
  if (b.upgrades.length) E.applyUpgrade(b, b.upgrades[0].skill);
}
assert(b.bossSpawned, '击杀达标后 Boss 应登场');
assert(b.victory && b.bossDead, `Boss 应可被击败（victory=${b.victory}, gameOver=${b.gameOver}）`);
console.log(`  Boss 战用时 ${b.time.toFixed(1)}s`);

// 升级选卡：重复技能强化、20 级封顶
console.log('▶ 升级与封顶');
let u = E.createGame(1);
u.player.level = 19;
u.player.xpNext = 1;
u.player.xp = 0;
// 放一个经验球在脚下，推进一帧吃掉它触发 19→20 升级
u.orbs.push({ x: u.player.x + 3, y: u.player.y + 3, vx: 0, vy: 0, value: 3, life: 10, age: 0 });
E.step(u, { dx: 0, dy: 0 }, STEP);
assert(u.player.level >= 20, '应升到 20 级');
assert(u.pendingLevels > 0, '应有待选升级');
assert(u.upgrades.length > 0, '升级应弹出三选一卡牌');
while (u.upgrades.length) {
  const choice = u.upgrades[0];
  const before = u.player.skills[choice.skill];
  E.applyUpgrade(u, choice.skill);
  assert(u.player.skills[choice.skill] >= before, '选卡后技能等级不应下降');
}
assert(u.player.level <= 20, '超过 20 级封顶');

// 进度存档
console.log('▶ 进度存档');
const pOut = join(dir, 'progress.mjs');
await build({ entryPoints: ['src/games/survivor/progress.ts'], outfile: pOut, bundle: true, format: 'esm', platform: 'neutral' });
const P = await import(pathToFileURL(pOut).href);
let saved = null;
const memStore = { get: () => null, set: (k, v) => { saved = v; } };
let p = P.loadProgress(memStore);
p = P.completeLevel(p, 3, 120, 25);
assert(p.maxLevel === 3 && p.totalKills === 120 && p.bestCombo === 25, `通关进度未生效: ${JSON.stringify(p)}`);
P.saveProgress(memStore, p);
assert(saved && JSON.parse(saved).maxLevel === 3, '存档未写入 maxLevel');
assert(P.rankOf(6).length > 0, '段位应有值');

rmSync(dir, { recursive: true, force: true });
if (failed) { console.error(`\n✗ ${failed} 项失败`); process.exit(1); }
console.log('\n✓ 全部通过');
