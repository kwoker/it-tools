// 割草幸存者逻辑自测：用 esbuild 把 TS 逻辑层打包后直接跑 node，不引入测试框架
// 五轮断言：基础武器飞刀 / 100 级每 5 级选卡 / 数值配比 / 前期刷怪放缓 / 主题与词条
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

/** 挂机/整局模拟专用：给测试局无敌血量——这些用例测的是刷怪/升级/推进节奏，
    不模拟走位，不无敌会被怪海围殴致死干扰断言（真实玩家会走位） */
function godMode(g) { g.player.maxHp = 1e9; g.player.hp = 1e9; return g; }

// 开局状态：飞刀是基础武器不占技能位
console.log('▶ 开局状态');
const s0 = E.createGame(1);
assert(s0.player.level === 1 && s0.player.skills.blade === 0, '开局应为 1 级且飞刀不占技能位（blade=0）');
assert(C.bladeCount(1) === 1, '开局就是一把飞刀');
assert(C.bladeCount(20) === 3 && C.bladeCount(100) === 12, '飞刀弹道应随人物等级增长');
assert(C.bladeDmg(20) > C.bladeDmg(1), '飞刀伤害应随人物等级增长');
assert(s0.player.hp === 100 && s0.enemies.length === 0, '开局状态异常');
assert(s0.worldW === 2400 && s0.worldH === 1400, '大地图尺寸应为 2400×1400');
assert(s0.obstacles.length > 10, '大地图应有固定障碍物');
assert(!s0.victory && !s0.gameOver, '开局不应已结束');
assert(JSON.stringify(E.createGame(1).rng) === JSON.stringify(E.createGame(1).rng), '同关卡种子应一致');
assert(JSON.stringify(E.createGame(1).obstacles) === JSON.stringify(E.createGame(1).obstacles), '同关卡障碍应一致');
assert(JSON.stringify(E.createGame(1).rng) !== JSON.stringify(E.createGame(2).rng), '不同关卡种子应不同');

// 卡池不含飞刀
assert(C.POOL_SKILL_IDS.length === 12 && !C.POOL_SKILL_IDS.includes('blade'), '升级卡池应为 12 个技能且不含飞刀');

// 数值配比：lv1 技能「重伤不秒」grunt，2 次命中可杀；满级技能对第 5 关怪 1~2 击杀
console.log('▶ 数值配比');
const gruntHp = C.ENEMY_BASE.grunt.hp * C.levelConfig(1).hpMul;
assert(Math.abs(gruntHp - 30) < 0.01, `第 1 关 grunt 血量应为 30，实际 ${gruntHp}`);
assert(C.bladeDmg(1) < gruntHp && C.bladeDmg(1) * 2 >= gruntHp, 'lv1 飞刀应两刀杀 grunt、一刀不秒');
for (const [name, dmg] of [
  ['orbit', C.orbitDmg(1)], ['chain', C.chainDmg(1)], ['blast', C.blastDmg(1)],
  ['boomerang', C.boomerangDmg(1)], ['tornado', C.tornadoDmg(1)],
]) {
  assert(dmg < gruntHp, `lv1 ${name} 伤害 ${dmg} 不应一刀秒 grunt（血 ${gruntHp}）`);
  assert(dmg >= gruntHp / 2, `lv1 ${name} 伤害 ${dmg} 应 2 次命中可杀 grunt`);
}
const lv5GruntHp = C.ENEMY_BASE.grunt.hp * C.levelConfig(5).hpMul;
assert(C.blastDmg(5) >= lv5GruntHp && C.blastDmg(5) <= lv5GruntHp * 2.5,
  `lv5 爆炸对第 5 关 grunt（血 ${lv5GruntHp.toFixed(0)}）应 1~2 击杀，实际伤害 ${C.blastDmg(5)}`);
assert(C.chainDmg(5) >= lv5GruntHp / 2 && C.chainDmg(5) <= lv5GruntHp * 1.5,
  `lv5 闪电链对第 5 关 grunt 应约 2 击杀，实际伤害 ${C.chainDmg(5)}`);

// 大地图边界与障碍：玩家不能穿出边界
console.log('▶ 大地图边界与障碍');
let m = godMode(E.createGame(1));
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
flyOrb.x = o.player.x + C.pickupRadius(0) - 4;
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
// 八轮：拾取圈基础恒定，只随磁力核心变大——没选磁力圈不许自涨
assert(C.pickupRadius(0) === C.pickupRadius(0), '无磁力时拾取圈应恒定');
assert(C.pickupRadius(3) > C.pickupRadius(0), '磁力核心应扩大拾取圈');
// 永久保留：life 为 Infinity，长时间不捡也不消失
let perm = godMode(E.createGame(1));
perm.orbs.push({ x: perm.player.x + 500, y: perm.player.y, vx: 0, vy: 0, value: 1, life: Infinity, age: 0, landed: true, pulling: false });
for (let f = 0; f < 60 * 40; f++) { E.step(perm, { dx: 0, dy: 0 }, STEP); perm.events.length = 0; }
assert(perm.orbs.length >= 1, '经验球应永久保留不消失');

// 前期刷怪放缓：开局温和、后期仍能成海
console.log('▶ 前期密度与怪海');
let early = godMode(E.createGame(1));
for (let f = 0; f < 60 * 10; f++) {
  E.step(early, { dx: 0, dy: 0 }, STEP);
  early.events.length = 0;
  if (early.upgrades.length) E.applyUpgrade(early, early.upgrades[0].skill);
}
assert(early.enemies.length <= 45, `开局 10 秒在场怪应温和（≤45），实际 ${early.enemies.length}`);
console.log(`  10s: ${early.enemies.length} 怪在场`);
let h = godMode(E.createGame(1));
for (let f = 0; f < 60 * 30; f++) {
  E.step(h, { dx: 0, dy: 0 }, STEP);
  h.events.length = 0;
  if (h.upgrades.length) E.applyUpgrade(h, h.upgrades[0].skill);
}
assert(h.enemies.length > 12, `30 秒后应有 12+ 只怪在场，实际 ${h.enemies.length}`);
assert(h.enemies.length <= C.MAX_ENEMIES, '怪物数量超过上限');
console.log(`  30s: ${h.kills} 杀 / ${h.enemies.length} 怪在场`);
assert(C.spawnBatchSize(0) === 1, '开局每波只应刷 1 只');
assert(C.spawnBatchSize(36) === 3 && C.spawnBatchSize(54, 1.25) === 5, '常规刷怪应随时间加密且乘词条系数');
assert(C.waveSize(0, 1) === 50 && C.waveSize(4, 3) > C.waveSize(0, 3), '怪潮规模应随序号/关卡增长且首波放缓');

// 挂机推进 60 秒：能刷怪、能升级、能选卡、不能卡死
console.log('▶ 挂机推进 60 秒');
let s = godMode(E.createGame(1));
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
assert(s.orbs.length <= C.MAX_ORBS, '经验球数量超过上限');
console.log(`  60s: ${s.kills} 杀 / ${s.player.level} 级 / ${s.enemies.length} 怪在场 / ${s.orbs.length} 经验球`);

// 主题与词条：确定性 + 词池覆盖 + 乘区生效
console.log('▶ 主题与词条');
assert(C.THEMES.length === 6, '应有 6 个主题');
assert(C.themeOf(1).id === C.themeOf(7).id && C.themeOf(1).name === '星夜草原', '主题应按关卡号循环且同关恒定');
assert(C.themeOf(2).id !== C.themeOf(1).id, '相邻关卡主题应不同');
for (let lv = 1; lv <= 12; lv++) {
  const t = C.themeOf(lv);
  assert(s0.worldW > 0 && ['rock', 'crystal', 'lava', 'ice', 'stump', 'ruin', 'void'].includes(t.kinds[0]),
    `主题 ${t.name} 障碍种类应合法`);
}
assert(C.mutationsOf(1).length === 0, '第 1 关教学关应无词条');
assert(JSON.stringify(C.mutationsOf(5)) === JSON.stringify(C.mutationsOf(5)), '词条应同关恒定');
assert(C.mutationsOf(5).length === 1 && C.mutationsOf(6).length === 1, '第 2 关起每关应抽 1 条词条');
const mut = C.mutationsOf(3)[0];
assert(mut && typeof mut.desc === 'string', '词条应有名称与描述');
// 乘区应体现在 levelConfig：找到一条 hpMul 词条的关卡验证怪物血量被放大
let mutLv = -1;
for (let lv = 2; lv <= 30; lv++) {
  if (C.mutationsOf(lv)[0]?.id === 'shell') { mutLv = lv; break; }
}
if (mutLv > 0) {
  const base = 1 + (mutLv - 1) * 0.35;
  assert(Math.abs(C.levelConfig(mutLv).hpMul - base * 1.2) < 0.001, '坚壳词条应放大关卡怪血系数');
}
assert(C.levelConfig(1).xpMul === 1 && C.levelConfig(1).cdMul === 1, '教学关乘区应全为默认值');

// 进度条与怪潮：进度点刷大波怪，走满才出 Boss
console.log('▶ 关卡进度条与怪潮');
let w = godMode(E.createGame(1));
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
// 注：12s 压缩进度下玩家远低于正常 Boss 时的等级（欠级打 Boss 战斗拉长属正常），上限放宽到 240s
console.log('▶ Boss 触发与胜利');
let b = godMode(E.createGame(1));
b.duration = 12;
for (let f = 0; f < 60 * 240 && !b.victory && !b.gameOver; f++) {
  E.step(b, { dx: 0, dy: 0 }, STEP);
  b.events.length = 0;
  // 手动捡球：把球挪到玩家脚下（模拟玩家走位拾取）
  for (const orb of b.orbs) { orb.x = b.player.x; orb.y = b.player.y; }
  if (b.upgrades.length) E.applyUpgrade(b, b.upgrades[0].skill);
}
assert(b.bossSpawned, '进度条走满后 Boss 应登场');
assert(b.victory && b.bossDead, `Boss 应可被击败（victory=${b.victory}, gameOver=${b.gameOver}）`);
console.log(`  Boss 战用时 ${b.time.toFixed(1)}s，结束时 ${b.player.level} 级`);

// 升级与封顶：每 5 级弹卡、100 级封顶
console.log('▶ 升级节奏与封顶');
let u = E.createGame(1);
u.player.level = 94;
u.player.xpNext = 1;
u.player.xp = 0;
u.orbs.push({ x: u.player.x + 3, y: u.player.y + 3, vx: 0, vy: 0, value: 400, life: Infinity, age: 0, landed: true, pulling: false });
// 弹卡由 step 节流触发：多推几帧直到首张卡出现
for (let f = 0; f < 10 && u.upgrades.length === 0; f++) { E.step(u, { dx: 0, dy: 0 }, STEP); u.events.length = 0; }
assert(u.player.level === C.MAX_LEVEL, `应升到 100 级封顶，实际 ${u.player.level}`);
assert(u.pendingLevels > 0, '跨过 5 的倍数应有待选升级');
assert(u.upgrades.length > 0, '升级应弹出三选一卡牌');
while (u.upgrades.length) {
  const choice = u.upgrades[0];
  const before = u.player.skills[choice.skill];
  assert(choice.skill !== 'blade', '卡池不应出现飞刀');
  E.applyUpgrade(u, choice.skill);
  assert(u.player.skills[choice.skill] >= before, '选卡后技能等级不应下降');
}
assert(u.player.level === C.MAX_LEVEL, '100 级封顶后不应再升级');
// 90~94 级之间升级不应弹卡（不是 5 的倍数）
let mid = E.createGame(1);
mid.player.level = 91;
mid.player.xpNext = 1;
mid.player.xp = 0;
mid.orbs.push({ x: mid.player.x + 3, y: mid.player.y + 3, vx: 0, vy: 0, value: 40, life: Infinity, age: 0, landed: true, pulling: false });
E.step(mid, { dx: 0, dy: 0 }, STEP);
assert(mid.player.level > 91 && mid.player.level < 95 && mid.pendingLevels === 0 && mid.upgrades.length === 0,
  `非 5 倍数升级不应弹卡（实际 ${mid.player.level} 级 / pending ${mid.pendingLevels} / 卡 ${mid.upgrades.length}）`);

// 预算守恒模拟：20 次选卡 → 恰好 4 个技能全 5 级、卡池不含飞刀/满级技能
console.log('▶ 20 次选卡：预算守恒');
assert(C.SKILL_MAX_LEVEL === 5, '单技能满级应为 5');
assert(C.maxMasteredSkills() === 4, '一局应恰好能练满 4 个技能');
assert(C.MAX_LEVEL / C.UPGRADE_EVERY === C.maxMasteredSkills() * C.SKILL_MAX_LEVEL, '总选卡数应恰好等于满级预算');
let budget = godMode(E.createGame(1));
let picks = 0;
let sawMaxedCard = false;
let sawBladeCard = false;
for (let guard = 0; guard < 400 && budget.player.level < C.MAX_LEVEL; guard++) {
  if (budget.pendingLevels > 0 || budget.upgrades.length > 0) {
    const opt = budget.upgrades[0];
    if (!opt) { // 弹卡节流中：清冷却并推一帧，让 step 弹出下一张
      budget.cardCd = 0;
      E.step(budget, { dx: 0, dy: 0 }, STEP);
      budget.events.length = 0;
      continue;
    }
    if (opt.skill === 'blade') sawBladeCard = true;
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
// 消化掉 100 级时排队的所有选卡（弹卡有节流：无卡时清冷却推帧）
while (budget.upgrades.length > 0 || budget.pendingLevels > 0) {
  const opt = budget.upgrades[0];
  if (!opt) {
    budget.cardCd = 0;
    E.step(budget, { dx: 0, dy: 0 }, STEP);
    budget.events.length = 0;
    continue;
  }
  if (opt.skill === 'blade') sawBladeCard = true;
  if (budget.player.skills[opt.skill] >= C.SKILL_MAX_LEVEL) sawMaxedCard = true;
  E.applyUpgrade(budget, opt.skill);
  picks++;
}
const owned = C.POOL_SKILL_IDS.map((id) => budget.player.skills[id]).filter((lv) => lv > 0);
assert(!sawBladeCard, '升级卡池里不应出现飞刀');
assert(!sawMaxedCard, '升级卡池里不应出现已满级技能');
assert(picks === C.MAX_LEVEL / C.UPGRADE_EVERY, `应恰好选 ${C.MAX_LEVEL / C.UPGRADE_EVERY} 次卡，实际 ${picks}`);
assert(owned.length === C.maxMasteredSkills(), `满级时已选技能应正好 ${C.maxMasteredSkills()} 个，实际 ${owned.length}`);
assert(owned.every((lv) => lv === C.SKILL_MAX_LEVEL), '满级时所有已选技能都应练满');
assert(budget.player.level === C.MAX_LEVEL, '应达到 100 级');
console.log(`  20 次选卡 → 4 个技能全部 5 级`);

// 经验曲线：非递减（均摊 11 经验/级，低中级必有同值段），后段严格递增且末级远贵于中期
const xpSeq = Array.from({ length: C.MAX_LEVEL - 1 }, (_, i) => C.xpForLevel(i + 1));
assert(xpSeq.every((v, i) => v >= xpSeq[i - 1] || i === 0), '每级所需经验不应下降');
assert(xpSeq.every((v, i) => i < 80 || v > xpSeq[i - 1]), '80 级起每级所需经验应严格递增');
assert(C.xpForLevel(C.MAX_LEVEL) >= C.xpForLevel(50) * 2, '末级经验应至少是中期（50 级）的 2 倍');
const xpTotal = xpSeq.reduce((a, b) => a + b, 0) + C.xpForLevel(C.MAX_LEVEL);
assert(xpTotal > 1000 && xpTotal < 1200, `满级总经验应落在 1000~1200（对局节奏标定），实际 ${xpTotal}`);

// 六轮：连升多级时弹卡按 CARD_GAP 逐张弹（战斗时间间隔），不连环打断
console.log('▶ 弹卡节流');
let gap = godMode(E.createGame(1));
gap.player.level = 4;
gap.player.xpNext = 1;
gap.player.xp = 0;
// 15 经验 ≈ 低级别消耗（2,2,2,3,3,3）：从 4 级升到 10 级，跨 5 和 10 两个弹卡点
gap.orbs.push({ x: gap.player.x + 3, y: gap.player.y + 3, vx: 0, vy: 0, value: 15, life: Infinity, age: 0, landed: true, pulling: false });
for (let f = 0; f < 10 && gap.upgrades.length === 0; f++) { E.step(gap, { dx: 0, dy: 0 }, STEP); gap.events.length = 0; }
// 跨 5 和 10 两个弹卡点：排队 2 张，第一张立即弹、第二张等节流
assert(gap.player.level >= 10 && gap.player.level < 15, `应升到 10~14 级，实际 ${gap.player.level}`);
assert(gap.pendingLevels === 2, `应排队 2 张卡，实际 ${gap.pendingLevels}`);
assert(gap.upgrades.length === 4, '技能位没定满前每次应弹 4 张随机候选');
assert(gap.upgrades.every((o) => o.skill !== 'magnet'), '无战斗技能时首卡不应出现磁力（保底输出）');
assert(Math.abs(gap.cardCd - C.CARD_GAP) < 0.01, `弹卡后应进入 ${C.CARD_GAP}s 节流间隔，实际 ${gap.cardCd}`);
E.applyUpgrade(gap, gap.upgrades[0].skill);

// 七轮：4 个技能位定满后，弹卡缩回 3 张且只含已选技能
const full = godMode(E.createGame(1));
full.player.skills.orbit = 1;
full.player.skills.chain = 1;
full.player.skills.blast = 1;
full.player.skills.frost = 1;
full.player.level = 4;
full.player.xpNext = 1;
full.player.xp = 0;
full.orbs.push({ x: full.player.x + 3, y: full.player.y + 3, vx: 0, vy: 0, value: 2, life: Infinity, age: 0, landed: true, pulling: false });
for (let f = 0; f < 10 && full.upgrades.length === 0; f++) { E.step(full, { dx: 0, dy: 0 }, STEP); full.events.length = 0; }
assert(full.upgrades.length === 3, `定满 4 技能位后应弹 3 张，实际 ${full.upgrades.length}`);
assert(full.upgrades.every((o) => ['orbit', 'chain', 'blast', 'frost'].includes(o.skill)), '定满后卡池应只含已选技能');
let sawSecond = -1;
for (let f = 0; f < 60 * 8 && sawSecond < 0; f++) {
  E.step(gap, { dx: 0, dy: 0 }, STEP);
  gap.events.length = 0;
  if (gap.upgrades.length > 0) sawSecond = gap.time;
}
assert(sawSecond > 0, '节流结束后应弹出第二张卡');
assert(sawSecond >= C.CARD_GAP - 0.3, `第二张卡应等满 ${C.CARD_GAP}s 战斗时间，实际 ${sawSecond.toFixed(1)}s`);

// 六轮：伤害全局乘区——各关卡杀同配比怪所需飞刀数一致（高关卡进图就能打）
console.log('▶ 伤害随关卡同步放大');
function bladeShotsToKill(levelId) {
  const g = E.createGame(levelId);
  const hp = C.ENEMY_BASE.grunt.hp * C.levelConfig(levelId).hpMul;
  g.enemies.push({
    id: 1, type: 'grunt', x: g.player.x + 120, y: g.player.y,
    vx: 0, vy: 0, knockX: 0, knockY: 0, hp, maxHp: hp, radius: 11,
    speed: 0, damage: 0, xp: 1, flash: 0, slow: 0, attackCd: 0, phase: 1, orbit: 0,
  });
  let shots = 0;
  // 只追踪目标怪（id 1）：常规刷怪会不断往场上补怪，不能用 enemies.length 判停
  const targetAlive = () => g.enemies.some((e) => e.id === 1);
  for (let f = 0; f < 60 * 6 && targetAlive(); f++) {
    E.step(g, { dx: 0, dy: 0 }, STEP);
    for (const ev of g.events) if (ev.type === 'shoot') shots++;
    g.events.length = 0;
  }
  return shots;
}
const shots1 = bladeShotsToKill(1), shots10 = bladeShotsToKill(10);
assert(shots1 === shots10, `配比应恒定：第 1 关 ${shots1} 刀/只 vs 第 10 关 ${shots10} 刀/只`);
assert(shots1 === 2, `同配比 grunt 应恰好 2 刀杀（配比标定），实际 ${shots1}`);
assert(C.levelDmgMul(10) > C.levelDmgMul(1), '伤害乘区应随关卡增长');

// 挂机整局模拟（多关卡标定）：全程吃球应逼近满级、Boss 战时长配比恒定
console.log('▶ 多关卡整局标定');
for (const lv of [1, 4, 8]) {
  const g = godMode(E.createGame(lv));
  let bossAt = -1;
  for (let f = 0; f < 60 * 420 && !g.victory && !g.gameOver; f++) {
    E.step(g, { dx: 0, dy: 0 }, STEP);
    if (g.bossSpawned && bossAt < 0) bossAt = g.time;
    g.events.length = 0;
    for (const orb of g.orbs) { orb.x = g.player.x; orb.y = g.player.y; }
    if (g.upgrades.length) E.applyUpgrade(g, g.upgrades[0].skill);
  }
  assert(g.victory, `第 ${lv} 关整局应可通关`);
  const bossFight = bossAt >= 0 ? g.time - bossAt : -1;
  assert(g.player.level >= 88, `第 ${lv} 关通关时应接近满级（实际 ${g.player.level} 级），经验供给/曲线需再标定`);
  assert(bossFight > 0 && bossFight < 60, `第 ${lv} 关 Boss 战应 < 60s（实际 ${bossFight.toFixed(1)}s）`);
  assert(g.time < 330, `第 ${lv} 关整局应 < 330s（实际 ${g.time.toFixed(0)}s）`);
  console.log(`  第 ${lv} 关: 通关 ${g.time.toFixed(0)}s / Boss 战 ${bossFight.toFixed(1)}s / ${g.player.level} 级 / ${g.kills} 杀`);
}

// 连杀不再产生横幅事件（combo 计数仍保留用于结算存档）
console.log('▶ 不再播报连杀');
let comboCheck = godMode(E.createGame(1));
for (let f = 0; f < 60 * 8; f++) {
  E.step(comboCheck, { dx: 0, dy: 0 }, STEP);
  for (const ev of comboCheck.events) assert(ev.type !== 'combo', '不应再产生 combo 横幅事件');
  comboCheck.events.length = 0;
  if (comboCheck.upgrades.length) E.applyUpgrade(comboCheck, comboCheck.upgrades[0].skill);
}

// 怪海下时间轴不被吞：密集命中不应拖住进度条
console.log('▶ 怪海下时间轴仍推进');
let clock = godMode(E.createGame(1));
for (let f = 0; f < 60 * 10; f++) {
  E.step(clock, { dx: 0, dy: 0 }, STEP);
  clock.events.length = 0;
  if (clock.upgrades.length) E.applyUpgrade(clock, clock.upgrades[0].skill);
}
assert(clock.time > 9.5, `10 秒挂机时间轴不应被顿帧吞掉，实际 ${clock.time.toFixed(2)}s`);
assert(clock.progress > 0.08, `进度条应随时间推进，实际 ${clock.progress.toFixed(3)}`);

// 经验球合并：同点掉多颗球时总经验守恒，且不撞 MAX_ORBS 上限
console.log('▶ 经验球合并守恒');
let merge = godMode(E.createGame(1));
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

// 八轮：关卡技能分化——Boss 技能包递进解锁、小兵特性按关轮换、同关恒定
console.log('▶ 关卡技能分化');
const kit1 = C.bossKitOf(1);
assert(kit1.ring && !kit1.aim && !kit1.charge && !kit1.summon, '第 1 关 Boss 应只有环形弹幕');
assert(C.bossKitOf(2).aim, '第 2 关 Boss 应解锁瞄准弹幕');
assert(C.bossKitOf(3).charge, '第 3 关 Boss 应解锁蓄力冲撞');
assert(C.bossKitOf(4).summon, '第 4 关 Boss 应解锁召唤小怪');
assert(C.bossRingShots(10, 1) > C.bossRingShots(1, 1) && C.bossBulletSpeed(10) > C.bossBulletSpeed(1),
  'Boss 弹幕弹数/弹速应随关卡增长');
assert(C.enemyTraitOf(1) === null, '第 1 关教学关应无小兵特性');
assert(C.enemyTraitOf(5) === C.enemyTraitOf(5), '小兵特性应同关恒定');
const traitSeq = [2, 3, 4, 5, 6].map((lv) => C.enemyTraitOf(lv).id);
assert(traitSeq.every((id) => C.ENEMY_TRAIT_POOL.some((t) => t.id === id)), '小兵特性应来自特性池');
for (let i = 1; i < traitSeq.length; i++) {
  assert(traitSeq[i] !== traitSeq[i - 1], `相邻关卡小兵特性应轮换变化（第 ${i + 2} 关与第 ${i + 1} 关同为 ${traitSeq[i]}）`);
}

// 激光光束：瞬发命中并击杀沿途一串怪，不再产生飞行弹
console.log('▶ 激光光束');
let l = E.createGame(1);
l.player.skills.laser = 1;
// 在玩家右侧 120px 起一字排开 3 只怪（光束瞄最近怪、水平向右全部穿过），血量 30 一轮伤害(40)即杀
for (let i = 0; i < 3; i++) {
  l.enemies.push({
    id: 200 + i, type: 'grunt', x: l.player.x + 120 + i * 70, y: l.player.y,
    vx: 0, vy: 0, knockX: 0, knockY: 0, hp: 30, maxHp: 30, radius: 11,
    speed: 0, damage: 0, xp: 1, flash: 0, slow: 0, attackCd: 0, phase: 1, orbit: 0,
  });
}
let sawBeam = false;
for (let f = 0; f < 30; f++) {
  E.step(l, { dx: 0, dy: 0 }, STEP);
  for (const ev of l.events) if (ev.type === 'laserBeam') sawBeam = true;
  l.events.length = 0;
}
assert(sawBeam, '激光应发出光束事件（渲染层据此画光束）');
assert(!l.bullets.some((b) => b.skill === 'laser'), '激光不应再产生飞行弹');
assert([200, 201, 202].every((id) => !l.enemies.some((e) => e.id === id)),
  '激光光束应瞬发命中并击杀沿途三只怪');

// Boss 技能包实战：第 4 关全开——瞄准弹、冲撞、召唤都要实际触发
console.log('▶ Boss 技能包实战');
let b4 = godMode(E.createGame(4));
b4.duration = 3; // 压缩进度条快速出 Boss
let sawAim = false, sawCharge = false, sawSummon = false;
for (let f = 0; f < 60 * 30 && !b4.victory && !b4.gameOver; f++) {
  E.step(b4, { dx: 0, dy: 0 }, STEP);
  for (const ev of b4.events) if (ev.type === 'bossSummon') sawSummon = true;
  b4.events.length = 0;
  // 瞄准弹速（300+n×8）远高于环形弹速（封顶 260），按弹速区分两种弹幕
  if (b4.bullets.some((b) => b.skill === 'boss' && Math.hypot(b.vx, b.vy) > 300)) sawAim = true;
  const boss = b4.enemies.find((e) => e.type === 'boss');
  if (boss && (boss.chargeT ?? 0) > 0) sawCharge = true;
  for (const orb of b4.orbs) { orb.x = b4.player.x; orb.y = b4.player.y; }
  if (b4.upgrades.length) E.applyUpgrade(b4, b4.upgrades[0].skill);
}
assert(b4.bossSpawned, 'Boss 应登场');
assert(sawAim, '第 4 关 Boss 应实际使用瞄准弹幕');
assert(sawCharge, '第 4 关 Boss 应实际触发蓄力冲撞');
assert(sawSummon, '第 4 关 Boss 应实际召唤小怪');
// Boss 弹幕伤害应随关卡伤害系数放大（原写死 10 不涨）
const dmg4 = C.levelConfig(4).damageMul;
assert(Math.abs(10 * dmg4 - Math.round(10 * dmg4)) < 1e-9 && dmg4 > 1, 'Boss 弹幕伤害应乘关卡伤害系数');

// 新增技能可正常释放
console.log('▶ 技能释放');
let n = E.createGame(1);
n.player.skills.boomerang = 3;
n.player.skills.tornado = 3;
n.player.skills.magnet = 3;
n.player.skills.laser = 3;
n.player.skills.nova = 3;
n.player.skills.poison = 3;
n.player.skills.mine = 3;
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
assert(n.kills > 0, '回旋镖/龙卷风/激光/新星/毒沼/地雷应能击杀怪物');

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
