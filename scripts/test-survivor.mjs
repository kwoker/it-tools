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
// 配置层单独打包，用于直接断言数值曲线（逻辑层 bundle 不导出 config）
const cfgOut = join(dir, 'config.mjs');
await build({ entryPoints: ['src/games/survivor/config.ts'], outfile: cfgOut, bundle: true, format: 'esm', platform: 'neutral' });
const C = await import(pathToFileURL(cfgOut).href);

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('  ✗', msg); }
}
const STEP = 1 / 60;

// 开局状态
console.log('▶ 开局状态');
const s0 = E.createGame(1);
assert(s0.player.level === 1 && s0.player.skills.blade === 1, '开局应为 1 级且只有飞刀');
assert(C.bladeCount(1) === 1 && C.bladeCount(3) === 3, '默认单弹道，弹道数随等级增长');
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
o.orbs.push({ x: o.player.x + 300, y: o.player.y, vx: 0, vy: 0, value: 1, life: Infinity, age: 0, landed: true, pulling: false });
for (let f = 0; f < 60; f++) { E.step(o, { dx: 0, dy: 0 }, STEP); o.events.length = 0; }
assert(o.orbs.length === 1, '远处的经验球不应自动飞向玩家');
assert(o.player.xp === 0, '不靠近不应吃到经验');
// 走进拾取圈：先进入 pulling 飞入状态，飞到贴身才结算（不瞬间消失）
// 把球挪到玩家拾取圈边缘（直接挪玩家会被障碍物推出，影响断言）
const flyOrb = o.orbs[0];
flyOrb.x = o.player.x + C.pickupRadius(1, 0) - 4;
flyOrb.y = o.player.y;
E.step(o, { dx: 0, dy: 0 }, STEP);
o.events.length = 0;
assert(flyOrb.pulling, '进入拾取圈应开始飞入动画而不是瞬间消失');
// 怪海挂机会持续掉新球，因此判定「这颗球被吃掉」用对象引用 + xp 增量，而非数组长度归零
for (let f = 0; f < 60 && o.orbs.includes(flyOrb); f++) {
  E.step(o, { dx: 0, dy: 0 }, STEP);
  o.events.length = 0;
}
assert(!o.orbs.includes(flyOrb) && o.player.xp > 0, '经验飞到小人身上后应被吃掉');
assert(C.pickupRadius(10, 0) > C.pickupRadius(1, 0), '拾取圈应随等级变大');
assert(C.pickupRadius(1, 3) > C.pickupRadius(1, 0), '磁力核心应扩大拾取圈');
// 永久保留：life 为 Infinity，长时间不捡也不消失
let perm = E.createGame(1);
perm.orbs.push({ x: perm.player.x + 500, y: perm.player.y, vx: 0, vy: 0, value: 1, life: Infinity, age: 0, landed: true, pulling: false });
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
assert(s.enemies.length <= C.MAX_ENEMIES, '怪物数量超过上限');
assert(s.orbs.length <= C.MAX_ORBS, '经验球数量超过上限');
console.log(`  60s: ${s.kills} 杀 / ${s.player.level} 级 / ${s.enemies.length} 怪在场 / ${s.orbs.length} 经验球`);

// 进度条与怪潮：进度点刷大波怪，走满才出 Boss
console.log('▶ 关卡进度条与怪潮');
let w = E.createGame(1);
w.duration = 20;
let waveEvents = 0, bossAtProgress = -1;
for (let f = 0; f < 60 * 25 && !w.victory && !w.gameOver; f++) {
  E.step(w, { dx: 0, dy: 0 }, STEP);
  for (const ev of w.events) if (ev.type === 'wave') waveEvents++;
  if (w.bossSpawned && bossAtProgress < 0) bossAtProgress = w.progress;
  w.events.length = 0;
  for (const orb of w.orbs) { orb.x = w.player.x; orb.y = w.player.y; }
  if (w.upgrades.length) E.applyUpgrade(w, w.upgrades[0].skill);
}
assert(waveEvents === C.WAVE_MARKS.length, `每个进度刻度都应刷一波怪潮，实际 ${waveEvents}`);
assert(bossAtProgress >= 1, `Boss 应在进度条走满后登场，实际 progress=${bossAtProgress}`);
assert(w.bossSpawned, '进度条走满后 Boss 应登场');
// 关卡难度与时长递增
const c1 = C.levelConfig(1), c3 = C.levelConfig(3);
assert(c3.hpMul > c1.hpMul && c3.damageMul > c1.damageMul && c3.bossHp > c1.bossHp, '关卡越往后怪越硬越痛');
assert(c3.duration > c1.duration && c3.spawnInterval < c1.spawnInterval, '关卡越往后时长越长、刷怪越密');

// Boss 触发与胜利（压缩进度条，手动吃球保证能升级）
console.log('▶ Boss 触发与胜利');
let b = E.createGame(1);
b.duration = 12;
for (let f = 0; f < 60 * 90 && !b.victory && !b.gameOver; f++) {
  E.step(b, { dx: 0, dy: 0 }, STEP);
  b.events.length = 0;
  // 手动捡球：把球挪到玩家脚下（模拟玩家走位拾取）
  for (const orb of b.orbs) { orb.x = b.player.x; orb.y = b.player.y; }
  if (b.upgrades.length) E.applyUpgrade(b, b.upgrades[0].skill);
}
assert(b.bossSpawned, '进度条走满后 Boss 应登场');
assert(b.victory && b.bossDead, `Boss 应可被击败（victory=${b.victory}, gameOver=${b.gameOver}）`);
console.log(`  Boss 战用时 ${b.time.toFixed(1)}s`);

// 升级选卡：重复技能强化、20 级封顶
console.log('▶ 升级与封顶');
let u = E.createGame(1);
u.player.level = 19;
u.player.xpNext = 1;
u.player.xp = 0;
u.orbs.push({ x: u.player.x + 3, y: u.player.y + 3, vx: 0, vy: 0, value: 3, life: Infinity, age: 0, landed: true, pulling: false });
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

// 四轮：升级预算守恒（20 级恰好练满 4 个技能）+ 指数经验曲线
console.log('▶ 升级预算守恒与曲线');
assert(C.SKILL_MAX_LEVEL === 5, '单技能满级应为 5');
assert(C.maxMasteredSkills() === 4, '一局应恰好能练满 4 个技能');
assert(1 + (C.MAX_LEVEL - 1) === C.maxMasteredSkills() * C.SKILL_MAX_LEVEL, '总技能点应恰好等于满级预算');
// 经验曲线：严格递增、越往后越贵、总量与注释一致
const xpSeq = Array.from({ length: C.MAX_LEVEL - 1 }, (_, i) => C.xpForLevel(i + 1));
assert(xpSeq.every((v, i) => i === 0 || v > xpSeq[i - 1]), '每级所需经验应严格递增');
assert(xpSeq[xpSeq.length - 1] > xpSeq[0] * 20, '末级所需经验应远大于首级');
assert(xpSeq.reduce((a, b) => a + b, 0) === 1089, `经验总量应为 1089，实际 ${xpSeq.reduce((a, b) => a + b, 0)}`);
// 怪量与强度：随关卡/时间递增，四轮显著强于旧值
assert(C.spawnBatchSize(60) > C.spawnBatchSize(10), '常规刷怪应随时间加密');
assert(C.waveSize(3, 1) > C.waveSize(0, 1) && C.waveSize(0, 3) > C.waveSize(0, 1), '怪潮应随序号/关卡变大');
assert(C.ENEMY_BASE.grunt.hp >= 18 && C.ENEMY_BASE.grunt.damage >= 10 && C.ENEMY_BASE.grunt.speed >= 60, '怪物基础属性应已上调');
assert(C.levelConfig(3).hpMul > C.levelConfig(1).hpMul, '关卡怪血应递增');

// 模拟完整 19 次选卡：不弹已满级技能、最终已选技能全部满级且正好 4 个
console.log('▶ 19 次选卡：预算守恒');
let budget = E.createGame(1);
let picks = 0;
let sawMaxedCard = false;
// 每次给足经验触发升级 → 选第一张卡 → 直到 20 级且无待选
for (let guard = 0; guard < 200 && budget.player.level < C.MAX_LEVEL; guard++) {
  if (budget.pendingLevels > 0 || budget.upgrades.length > 0) {
    const opt = budget.upgrades[0];
    if (!opt) break;
    if (budget.player.skills[opt.skill] >= C.SKILL_MAX_LEVEL) sawMaxedCard = true;
    E.applyUpgrade(budget, opt.skill);
    picks++;
  } else {
    // 直接投放一颗高额经验球在脚下，手动推一帧让它结算并升级
    budget.orbs.push({ x: budget.player.x, y: budget.player.y, vx: 0, vy: 0, value: C.xpForLevel(budget.player.level) + 2, life: Infinity, age: 0, landed: true, pulling: false });
    E.step(budget, { dx: 0, dy: 0 }, STEP);
    budget.events.length = 0;
  }
}
// 消化掉 20 级时排队的所有选卡
while (budget.upgrades.length) {
  const opt = budget.upgrades[0];
  if (budget.player.skills[opt.skill] >= C.SKILL_MAX_LEVEL) sawMaxedCard = true;
  E.applyUpgrade(budget, opt.skill);
  picks++;
}
const owned = Object.values(budget.player.skills).filter((lv) => lv > 0);
assert(!sawMaxedCard, '升级卡池里不应出现已满级技能');
assert(picks === C.MAX_LEVEL - 1, `应恰好选 ${C.MAX_LEVEL - 1} 次卡，实际 ${picks}`);
assert(owned.length === C.maxMasteredSkills(), `满级时已选技能应正好 ${C.maxMasteredSkills()} 个，实际 ${owned.length}`);
assert(owned.every((lv) => lv === C.SKILL_MAX_LEVEL), '满级时所有已选技能都应练满');
assert(budget.player.level === C.MAX_LEVEL, '应达到 20 级');
console.log(`  19 次选卡 → 4 个技能全部 5 级`);

// 连杀不再产生横幅事件（combo 计数仍保留用于结算存档）
console.log('▶ 不再播报连杀');
let comboCheck = E.createGame(1);
for (let f = 0; f < 60 * 8; f++) {
  E.step(comboCheck, { dx: 0, dy: 0 }, STEP);
  for (const ev of comboCheck.events) assert(ev.type !== 'combo', '不应再产生 combo 横幅事件');
  comboCheck.events.length = 0;
  if (comboCheck.upgrades.length) E.applyUpgrade(comboCheck, comboCheck.upgrades[0].skill);
}

// 顿帧冷却：密集命中不应吞掉时间轴（进度条必须持续前进）
console.log('▶ 怪海下时间轴仍推进');
let clock = E.createGame(1);
for (let f = 0; f < 60 * 10; f++) {
  E.step(clock, { dx: 0, dy: 0 }, STEP);
  clock.events.length = 0;
  if (clock.upgrades.length) E.applyUpgrade(clock, clock.upgrades[0].skill);
}
assert(clock.time > 9.5, `10 秒挂机时间轴不应被顿帧吞掉，实际 ${clock.time.toFixed(2)}s`);
assert(clock.progress > 0.08, `进度条应随时间推进，实际 ${clock.progress.toFixed(3)}`);

// 经验球合并：同点掉多颗球时总经验守恒，且不撞 MAX_ORBS 上限
console.log('▶ 经验球合并守恒');
let merge = E.createGame(1);
// 直接制造一批同点怪，反复推进制造大量掉落，检查球体 value 累加且不超上限
for (let i = 0; i < 60; i++) {
  merge.enemies.push({
    id: 9000 + i, type: 'grunt', x: merge.player.x + 90, y: merge.player.y,
    vx: 0, vy: 0, knockX: 0, knockY: 0, hp: 1, maxHp: 1, radius: 11,
    speed: 0, damage: 0, xp: 1, flash: 0, slow: 0, attackCd: 0, phase: 1, orbit: 0,
  });
}
for (let f = 0; f < 60 * 3; f++) { E.step(merge, { dx: 0, dy: 0 }, STEP); merge.events.length = 0; }
assert(merge.orbs.length <= C.MAX_ORBS, '合并后经验球不应超上限');
assert(merge.orbs.some((o) => o.value > 1), '同点附近的经验球应合并成高额大宝石');
// 玩家每级消耗的经验来自 xpForLevel；升过的级消耗之和 + 当前 xp + 地面球 value 之和
// 应 ≥ 击杀掉的经验总量，才能证明「球合并 / 上限淘汰」没有凭空丢经验
const levelsGained = merge.player.level - 1;
const xpSpent = Array.from({ length: levelsGained }, (_, i) => C.xpForLevel(i + 1)).reduce((a, b) => a + b, 0);
const onGround = merge.orbs.reduce((a, o) => a + o.value, 0);
assert(onGround + xpSpent + merge.player.xp >= merge.kills,
  `经验守恒：地面 ${onGround} + 已用 ${xpSpent} + 当前 ${merge.player.xp} 应 ≥ 击杀 ${merge.kills}`);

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
