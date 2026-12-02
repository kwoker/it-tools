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
const C = await import(pathToFileURL(join(dir, 'config.mjs')).href).catch(() => null);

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
assert(s0.worldW === 2400 && s0.worldH === 1400, '大地图尺寸应为 2400×1400');
assert(s0.obstacles.length > 10, '大地图应有固定障碍物');
assert(!s0.victory && !s0.gameOver, '开局不应已结束');
assert(JSON.stringify(E.createGame(1).rng) === JSON.stringify(E.createGame(1).rng), '同关卡种子应一致');
assert(JSON.stringify(E.createGame(1).obstacles) === JSON.stringify(E.createGame(1).obstacles), '同关卡障碍应一致');
assert(JSON.stringify(E.createGame(1).rng) !== JSON.stringify(E.createGame(2).rng), '不同关卡种子应不同');

// 大地图边界与障碍：玩家不能穿出边界
console.log('▶ 大地图边界与障碍');
let m = E.createGame(1);
for (let f = 0; f < 60 * 20; f++) {
  E.step(m, { dx: 1, dy: 1 }, STEP);
  m.events.length = 0;
  if (m.upgrades.length) E.applyUpgrade(m, m.upgrades[0].skill);
}
assert(m.player.x <= m.worldW && m.player.y <= m.worldH, '玩家不能走出大地图边界');
assert(m.player.x > 800, '玩家应向边界方向移动了一段距离');
const stuckInObstacle = m.obstacles.some((o) =>
  Math.hypot(m.player.x - o.x, m.player.y - o.y) < o.radius + m.player.radius - 1);
assert(!stuckInObstacle, '玩家不能卡在障碍物内部');

// 经验球落地手动捡：远处球不会被吸走
console.log('▶ 经验手动拾取');
let o = E.createGame(1);
o.orbs.push({ x: o.player.x + 300, y: o.player.y, vx: 0, vy: 0, value: 1, life: Infinity, age: 0, landed: true });
for (let f = 0; f < 60; f++) { E.step(o, { dx: 0, dy: 0 }, STEP); o.events.length = 0; }
assert(o.orbs.length === 1, '远处的经验球不应自动飞向玩家');
assert(o.player.xp === 0, '不靠近不应吃到经验');
// 走近后能吃到（直接把玩家挪到球旁，避免走位被障碍挡住影响测试）
o.player.x = o.orbs[0].x - 8;
E.step(o, { dx: 0, dy: 0 }, STEP);
o.events.length = 0;
assert(o.orbs.length === 0 && o.player.xp > 0, '走近后应能手动捡到经验');
// 永久保留：life 为 Infinity，长时间不捡也不消失
let perm = E.createGame(1);
perm.orbs.push({ x: perm.player.x + 500, y: perm.player.y, vx: 0, vy: 0, value: 1, life: Infinity, age: 0, landed: true });
for (let f = 0; f < 60 * 40; f++) { E.step(perm, { dx: 0, dy: 0 }, STEP); perm.events.length = 0; }
assert(perm.orbs.length >= 1, '经验球应永久保留不消失');

// 怪海：开局后怪物应明显增多
console.log('▶ 怪海密度');
let h = E.createGame(1);
for (let f = 0; f < 60 * 30; f++) {
  E.step(h, { dx: 0, dy: 0 }, STEP);
  h.events.length = 0;
  if (h.upgrades.length) E.applyUpgrade(h, h.upgrades[0].skill);
}
assert(h.enemies.length > 30, `30 秒后应有 30+ 只怪在场，实际 ${h.enemies.length}`);
assert(h.kills > 30, '30 秒击杀应超过 30');
console.log(`  30s: ${h.kills} 杀 / ${h.enemies.length} 怪在场`);

// 挂机推进 60 秒：能刷怪、能升级、能选卡、不能卡死
console.log('▶ 挂机推进 60 秒');
let s = E.createGame(1);
for (let f = 0; f < 60 * 60; f++) {
  E.step(s, { dx: 0, dy: 0 }, STEP);
  s.events.length = 0;
  if (s.upgrades.length) {
    const pick = s.upgrades[(f / 60 | 0) % s.upgrades.length];
    E.applyUpgrade(s, pick.skill);
  }
  if (s.victory || s.gameOver) break;
}
assert(s.kills > 0, '挂机 60 秒应击杀至少一只怪');
assert(s.time > 0, '时间未推进');
assert(s.enemies.length <= 400, '怪物数量超过上限');
assert(s.orbs.length <= 600, '经验球数量超过上限');
console.log(`  60s: ${s.kills} 杀 / ${s.player.level} 级 / ${s.enemies.length} 怪在场 / ${s.orbs.length} 经验球`);

// Boss 触发与胜利（手动吃球保证能升级）
console.log('▶ Boss 触发与胜利');
let b = E.createGame(1);
b.killTarget = 3;
for (let f = 0; f < 60 * 140 && !b.victory && !b.gameOver; f++) {
  E.step(b, { dx: 0, dy: 0 }, STEP);
  b.events.length = 0;
  // 手动捡球：把球挪到玩家脚下（模拟玩家走位拾取）
  for (const orb of b.orbs) { orb.x = b.player.x; orb.y = b.player.y; }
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
u.orbs.push({ x: u.player.x + 3, y: u.player.y + 3, vx: 0, vy: 0, value: 3, life: Infinity, age: 0, landed: true });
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

// 新增技能可正常释放
console.log('▶ 新增技能');
let n = E.createGame(1);
n.player.skills.boomerang = 3;
n.player.skills.tornado = 3;
n.player.skills.magnet = 3;
// 放几只怪在附近
for (let i = 0; i < 8; i++) {
  n.enemies.push({
    id: 100 + i, type: 'grunt', x: n.player.x + 120 + i * 8, y: n.player.y,
    vx: 0, vy: 0, knockX: 0, knockY: 0, hp: 30, maxHp: 30, radius: 11,
    speed: 0, damage: 0, xp: 1, flash: 0, slow: 0, attackCd: 0, phase: 1, orbit: 0,
  });
}
for (let f = 0; f < 60 * 6; f++) {
  E.step(n, { dx: 0, dy: 0 }, STEP);
  n.events.length = 0;
  if (n.upgrades.length) E.applyUpgrade(n, n.upgrades[0].skill);
}
assert(n.kills > 0, '回旋镖/龙卷风应能击杀怪物');
assert(n.player.kills !== undefined || n.kills > 0, '击杀计数正常');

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
