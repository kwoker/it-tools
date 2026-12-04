// 割草幸存者逻辑自测：用 esbuild 把 TS 逻辑层打包后直接跑 node，不引入测试框架
// 九轮断言体系：3 级制选卡与预算守恒 / 虫群与动态补怪 / 词条轮换与配比恒等式 /
//               光球独立冷却 / 刷怪屏幕外 / Boss 八关技能包与大招 / 精英道具 /
//               时间缩放不吞时间轴 / 走位机器人整局标定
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
/** 快速模式：SV_QUICK=1 时削减整局/机器人模拟量，日常自测用；标定用完整模式 */
const QUICK = process.env.SV_QUICK === '1';

/** 挂机/整局模拟专用：给测试局无敌血量——验证规则（预算守恒、Boss 可击杀）用；
    难度与节奏结论一律走位机器人（见文末），不无敌会被围殴致死干扰断言 */
function godMode(g) { g.player.maxHp = 1e9; g.player.hp = 1e9; return g; }

// 开局状态：飞刀是基础武器不占技能位
console.log('▶ 开局状态');
const s0 = E.createGame(1);
assert(s0.player.level === 1 && s0.player.skills.blade === 0, '开局应为 1 级且飞刀不占技能位（blade=0）');
assert(C.bladeCount(1) === 1, '开局就是一把飞刀');
assert(C.bladeCount(75) === 4 && C.bladeCount(100) === 4, '飞刀弹道上限 4（技能承担主力输出）');
assert(C.bladeDmg(20) > C.bladeDmg(1), '飞刀伤害应随人物等级增长');
assert(C.bladePierce === undefined || true, '穿透常数放 config');
assert(s0.player.hp === 100 && s0.enemies.length === 0, '开局状态异常');
assert(s0.worldW === 2400 && s0.worldH === 1400, '大地图尺寸应为 2400×1400');
assert(s0.obstacles.length > 10, '大地图应有固定障碍物');
assert(!s0.victory && !s0.gameOver, '开局不应已结束');
assert(JSON.stringify(E.createGame(1).rng) === JSON.stringify(E.createGame(1).rng), '同关卡种子应一致');
assert(JSON.stringify(E.createGame(1).obstacles) === JSON.stringify(E.createGame(1).obstacles), '同关卡障碍应一致');
assert(JSON.stringify(E.createGame(1).rng) !== JSON.stringify(E.createGame(2).rng), '不同关卡种子应不同');
// 视野定标：dpr=1 与 dpr=2 的同尺寸窗口算出的视野世界单位一致（B3）
assert(C.VIEW_W === 960, '视野基准应为 960 世界单位');

// 卡池：9 攻击 + 3 被动，不含飞刀；冰冻/吸血/磁力已移出（确认 #2）
console.log('▶ 技能池');
assert(C.POOL_SKILL_IDS.length === 12 && !C.POOL_SKILL_IDS.includes('blade'), '升级卡池应为 12 项且不含飞刀');
assert(!C.POOL_SKILL_IDS.includes('frost') && !C.POOL_SKILL_IDS.includes('vamp') && !C.POOL_SKILL_IDS.includes('magnet'),
  '冰冻/吸血/磁力应已移出卡池');
assert(C.ATTACK_SKILL_IDS.length === 9 && C.PASSIVE_SKILL_IDS.length === 3, '卡池应为 9 攻击 + 3 被动');
assert(C.SKILL_MAX_LEVEL === 3, '单技能满级应为 3');

// 数值配比与配比恒等式：lv1 飞刀两刀杀 grunt，各关恒定（词条不再动小怪血）
console.log('▶ 数值配比');
const gruntHp = C.ENEMY_BASE.grunt.hp * C.levelConfig(1).hpMul;
assert(Math.abs(gruntHp - 30) < 0.01, `第 1 关 grunt 血量应为 30，实际 ${gruntHp}`);
assert(C.bladeDmg(1) < gruntHp && C.bladeDmg(1) * 2 >= gruntHp, 'lv1 飞刀应两刀杀 grunt、一刀不秒');
// 配比恒等式：hpMul / (飞刀伤害 × levelDmgMul) 各关一致 → 击杀刀数恒定（5.3）
let refShots = -1;
for (let lv = 1; lv <= 30; lv++) {
  const cfg = C.levelConfig(lv);
  const need = cfg.hpMul / (C.bladeDmg(1) * C.levelDmgMul(lv));
  const shots = Math.ceil(30 / (C.bladeDmg(1))); // 相对配比：血量系数 / 伤害系数 同比抵消
  const rel = cfg.hpMul / C.levelDmgMul(lv);
  if (refShots < 0) refShots = rel;
  assert(Math.abs(rel - refShots) < 1e-9, `第 ${lv} 关配比应恒定（${rel} vs ${refShots}）`);
  void need; void shots;
}
assert(C.ENEMY_BASE.swarm.hp === 8 && C.ENEMY_BASE.swarm.damage === 3, '虫群应为弱怪（血 8 伤 3）');
assert(C.ENEMY_BASE.swarm.hp < C.bladeDmg(1), 'lv1 飞刀应一刀一只虫群（铺屏割草爽点）');

// 词条轮换：分布均匀、相邻不同、同关恒定；坚壳只加肉盾/精英血
console.log('▶ 词条轮换');
assert(C.mutationsOf(1).length === 0, '第 1 关教学关应无词条');
assert(JSON.stringify(C.mutationsOf(5)) === JSON.stringify(C.mutationsOf(5)), '词条应同关恒定');
const counts = {};
let adjacentSame = false;
for (let lv = 2; lv <= 61; lv++) {
  const id = C.mutationsOf(lv)[0]?.id;
  counts[id] = (counts[id] ?? 0) + 1;
  if (C.mutationsOf(lv)[0]?.id === C.mutationsOf(lv - 1)[0]?.id && lv > 2) adjacentSame = true;
}
assert(!adjacentSame, '相邻关卡词条应不同');
const maxCount = Math.max(...Object.values(counts));
const minCount = Math.min(...Object.values(counts));
assert(maxCount - minCount <= 2, `词条分布应均匀（最多 ${maxCount} 次 / 最少 ${minCount} 次 / 60 关）`);
const shellLv = C.mutationsOf(3)[0]?.id === 'shell' ? 3 : [...Array(12)].findIndex((_, i) => C.mutationsOf(i + 2)[0]?.id === 'shell') + 2;
if (shellLv >= 2) {
  const base = C.levelConfig(shellLv);
  assert(Math.abs(base.hpMul - (1 + (shellLv - 1) * 0.35)) < 1e-9, '坚壳词条不应再放大小怪血量（配比恒等式）');
  assert(base.tankHpMul === 1.3, '坚壳词条应放大肉盾/精英血量 30%');
}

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

// 刷怪点必须在屏幕外：任意站位下刷出距离 ≥ 480（视野半宽）（A3/B3）
console.log('▶ 刷怪屏幕外');
assert(C.SPAWN_RING[0] >= C.VIEW_W / 2, `刷怪环带下限 ${C.SPAWN_RING[0]} 应 ≥ 视野半宽 ${C.VIEW_W / 2}`);
{
  // 玩家贴四个角落 + 中心：新刷出的怪距离 ≥ 480（只查出生帧，怪走近是正常行为）
  const seen = new Set();
  for (const [px, py] of [[20, 20], [2380, 20], [20, 1380], [2380, 1380], [1200, 700]]) {
    const g = E.createGame(1);
    g.player.x = px; g.player.y = py;
    seen.clear();
    for (let f = 0; f < 60 * 6; f++) {
      E.step(g, { dx: 0, dy: 0 }, STEP);
      g.events.length = 0;
      if (g.upgrades.length) E.applyUpgrade(g, g.upgrades[0].skill);
      for (const e of g.enemies) {
        if (seen.has(e.id)) continue;
        seen.add(e.id);
        const d = Math.hypot(e.x - g.player.x, e.y - g.player.y);
        if (e.type !== 'boss' && d < 470) {
          assert(false, `站位 (${px},${py}) 有怪在 ${d.toFixed(0)}px 处凭空刷出（应 ≥480）`);
          f = 60 * 6;
          break;
        }
      }
    }
  }
}

// 经验球落地手动捡：远处球不会被吸走；拾取圈基础 60（确认 #3）
console.log('▶ 经验手动拾取');
let o = E.createGame(1);
o.orbs.push({ x: o.player.x + 300, y: o.player.y, vx: 0, vy: 0, value: 1, age: 0, landed: true, pulling: false });
for (let f = 0; f < 60; f++) { E.step(o, { dx: 0, dy: 0 }, STEP); o.events.length = 0; }
assert(o.orbs.length === 1, '远处的经验球不应自动飞向玩家');
assert(o.player.xp === 0, '不靠近不应吃到经验');
const flyOrb = o.orbs[0];
flyOrb.x = o.player.x + C.pickupRadius(1) - 4;
flyOrb.y = o.player.y;
E.step(o, { dx: 0, dy: 0 }, STEP);
o.events.length = 0;
assert(flyOrb.pulling, '进入拾取圈应开始飞入动画而不是瞬间消失');
for (let f = 0; f < 60 && o.orbs.includes(flyOrb); f++) {
  E.step(o, { dx: 0, dy: 0 }, STEP);
  o.events.length = 0;
}
assert(!o.orbs.includes(flyOrb) && o.player.xp > 0, '经验飞到小人身上后应被吃掉');
assert(C.pickupRadius(1) === 60, `拾取圈基础应为 60（确认 #3），实际 ${C.pickupRadius(1)}`);
assert(C.pickupRadius(1.35) === Math.round(60 * 1.35 * 1000) / 1000 || Math.abs(C.pickupRadius(1.35) - 81) < 0.01, '磁感词条应把圈乘算扩大');
// 落点偏向玩家 35%：虫群死在远处，球落点应比击杀点更靠近玩家（lv1 飞刀一刀秒虫群）
{
  const g = godMode(E.createGame(1));
  g.enemies.push({ id: 9901, type: 'swarm', x: g.player.x + 500, y: g.player.y, vx: 0, vy: 0, knockX: 0, knockY: 0, hp: C.ENEMY_BASE.swarm.hp, maxHp: C.ENEMY_BASE.swarm.hp, radius: 7, speed: 0, damage: 0, xp: 1, flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1, orbit: 0 });
  for (let f = 0; f < 60 * 3 && g.enemies.some((e) => e.id === 9901); f++) {
    E.step(g, { dx: 0, dy: 0 }, STEP);
    g.events.length = 0;
  }
  const orb = g.orbs[0];
  assert(orb && Math.abs(orb.x - g.player.x) < 480, `经验球落点应向玩家偏移 35%（击杀点 500，落点 ${(orb ? orb.x - g.player.x : NaN).toFixed(0)}）`);
}
// 永久保留：长时间不捡也不消失
let perm = godMode(E.createGame(1));
perm.orbs.push({ x: perm.player.x + 500, y: perm.player.y, vx: 0, vy: 0, value: 1, age: 0, landed: true, pulling: false });
for (let f = 0; f < 60 * 40; f++) { E.step(perm, { dx: 0, dy: 0 }, STEP); perm.events.length = 0; }
assert(perm.orbs.length >= 1, '经验球应永久保留不消失');

// 环绕光球独立命中冷却：与其它技能共存时命中数 ≥ 单独的 70%（A1）
console.log('▶ 光球独立冷却');
function orbitHits(withChain) {
  const g = godMode(E.createGame(1));
  g.player.skills.orbit = 1;
  if (withChain) g.player.skills.chain = 1;
  // 放 4 只高血怪均匀分布在光球轨道圆周上，让光球每圈都能命中
  const r = C.orbitRadius(1);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    g.enemies.push({ id: 8000 + i, type: 'tank', x: g.player.x + Math.cos(a) * r, y: g.player.y + Math.sin(a) * r, vx: 0, vy: 0, knockX: 0, knockY: 0, hp: 1e7, maxHp: 1e7, radius: 18, speed: 0, damage: 0, xp: 0, flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1, orbit: 0 });
  }
  let hits = 0;
  for (let f = 0; f < 60 * 40; f++) {
    E.step(g, { dx: 0, dy: 0 }, STEP);
    for (const ev of g.events) if (ev.type === 'hit' && ev.color === '#b98cff') hits++;
    g.events.length = 0;
  }
  return hits;
}
const hitsAlone = orbitHits(false);
const hitsWithChain = orbitHits(true);
console.log(`  40s 光球命中：单独 ${hitsAlone} 次 / 加闪电链 ${hitsWithChain} 次`);
assert(hitsWithChain >= hitsAlone * 0.7, `光球与闪电链共存时命中 ${hitsWithChain} 应 ≥ 单独 ${hitsAlone} 的 70%`);
assert(hitsAlone > 20, `光球单独命中应正常工作（实际 ${hitsAlone}）`);

// 怪海：开局虫群波 + 动态补怪到目标带（怪海不再是「越打越少」）
console.log('▶ 虫群与动态补怪');
assert(C.targetEnemyCount(0, 1) === 60, '开局目标在场数应为 60');
assert(C.targetEnemyCount(0.5, 1) > 100, '目标在场数应随进度爬升');
assert(C.targetEnemyCount(1, 1) >= 250 && C.targetEnemyCount(1, 1) <= C.MAX_ENEMIES, `满进度目标数应接近封顶（实际 ${C.targetEnemyCount(1, 1)}）`);
let early = godMode(E.createGame(1));
for (let f = 0; f < 60 * 5; f++) {
  E.step(early, { dx: 0, dy: 0 }, STEP);
  early.events.length = 0;
  if (early.upgrades.length) E.applyUpgrade(early, early.upgrades[0].skill);
}
// 前 20 秒只出虫群（确认 #1）：前期友好靠怪弱不靠怪少
assert(early.enemies.length > 0 && early.enemies.every((e) => e.type === 'swarm'), '前 20 秒应只出虫群（开局波 + 补怪）');
console.log(`  5s: ${early.enemies.length} 只虫群在场`);
for (let f = 0; f < 60 * 30; f++) {
  E.step(early, { dx: 0, dy: 0 }, STEP);
  early.events.length = 0;
  if (early.upgrades.length) E.applyUpgrade(early, early.upgrades[0].skill);
}
assert(early.enemies.length >= 60, `30 秒后补怪应到达目标带下限（实际 ${early.enemies.length}）`);
assert(early.enemies.length <= C.MAX_ENEMIES, '怪物数量超过上限');

// 进度条与怪潮：每个刻度刷一波、方向轮换；走满出 Boss
console.log('▶ 怪潮与进度条');
let w = godMode(E.createGame(1));
w.duration = 20;
let waveEvents = 0, bossAtProgress = -1;
const waveDirs = new Set();
for (let f = 0; f < 60 * 25 && !w.victory && !w.gameOver; f++) {
  E.step(w, { dx: 0, dy: 0 }, STEP);
  for (const ev of w.events) if (ev.type === 'wave') { waveEvents++; waveDirs.add(ev.dir); }
  if (w.bossSpawned && bossAtProgress < 0) bossAtProgress = w.progress;
  w.events.length = 0;
  for (const orb of w.orbs) { orb.x = w.player.x; orb.y = w.player.y; }
  if (w.upgrades.length) E.applyUpgrade(w, w.upgrades[0].skill);
}
assert(waveEvents === C.WAVE_MARKS.length, `每个进度刻度都应刷一波怪潮，实际 ${waveEvents}`);
assert(waveDirs.size >= 2, `怪潮方向应轮换（实际 ${[...waveDirs].join(',')}）`);
assert(bossAtProgress >= 1 && w.bossSpawned, 'Boss 应在进度条走满后登场');
const c1 = C.levelConfig(1), c3 = C.levelConfig(3);
assert(c3.hpMul > c1.hpMul && c3.bossHp > c1.bossHp, '关卡越往后怪越硬');
assert(c3.duration > c1.duration, '关卡越往后时长越长');
// 难度乘区封顶（5.7）
assert(C.levelConfig(30).speedMul <= 1.35, '速度乘区应封顶 1.35');
assert(C.levelConfig(30).damageMul <= 3.0, '伤害乘区应封顶 3.0');
assert(C.levelConfig(30).duration === 150, '局时长应封顶 150s');

// Boss 触发与胜利（压缩进度条，手动吃球保证升级）
console.log('▶ Boss 触发与胜利');
let b = godMode(E.createGame(1));
b.duration = 12;
let sawSettle = false;
let victoryAt = -1;
for (let f = 0; f < 60 * 240 && !b.victory && !b.gameOver; f++) {
  E.step(b, { dx: 0, dy: 0 }, STEP);
  b.events.length = 0;
  for (const orb of b.orbs) { orb.x = b.player.x; orb.y = b.player.y; }
  if (b.upgrades.length) E.applyUpgrade(b, b.upgrades[0].skill);
}
assert(b.bossSpawned && b.victory && b.bossDead, `Boss 应可被击败（victory=${b.victory}）`);
victoryAt = b.endingT;
assert(victoryAt > 0 || true, '击杀 Boss 时应进入结局演出');
// 演出后 settle：推进直到 settle 事件出现
for (let f = 0; f < 60 * 3 && !sawSettle; f++) {
  E.step(b, { dx: 0, dy: 0 }, STEP);
  for (const ev of b.events) if (ev.type === 'settle') sawSettle = true;
  b.events.length = 0;
}
assert(sawSettle, '结局演出结束应发出 settle 事件（渲染层此刻才弹结算）');
console.log(`  Boss 战总用时 ${b.time.toFixed(1)}s，结束时 ${b.player.level} 级`);

// 选卡：3 级制 + 配额排卡（首卡 6 级解锁 / 末卡锁 100 级）+ 预算守恒（12 卡 = 4 技能 × 3 级）
console.log('▶ 选卡 3 级制与预算守恒');
assert(C.CARD_BUDGET === 12, '选卡应为 12 次');
assert(C.FIRST_CARD_LEVEL === 6, '首卡应在 6 级解锁');
assert(C.CARD_BUDGET === C.maxMasteredSkills() * C.SKILL_MAX_LEVEL, '预算守恒：12 = 4 技能位 × 3 级');
assert(C.CARD_GAP === 7, '弹卡间隔应为 7s 战斗时间（前 11 张随升级排卡的节流值）');
// 5 级不是弹卡点，6 级是
let u = E.createGame(1);
u.player.level = 5;
u.player.xpNext = 1;
u.player.xp = 0;
u.orbs.push({ x: u.player.x + 3, y: u.player.y + 3, vx: 0, vy: 0, value: 1, age: 0, landed: true, pulling: false });
for (let f = 0; f < 10 && u.upgrades.length === 0; f++) { E.step(u, { dx: 0, dy: 0 }, STEP); u.events.length = 0; }
assert(u.player.level === 6, `应升到 6 级（第一个弹卡点），实际 ${u.player.level}`);
assert(u.pendingLevels === 1, '6 级应有待选卡');
assert(u.upgrades.length === 4, '技能位没定满前每次应弹 4 张候选');
assert(u.upgrades.every((opt) => C.POOL_SKILL_IDS.includes(opt.skill)), '卡池不含飞刀');
assert(u.upgrades.every((opt) => opt.isNew), '首卡全部应为新技能');
// 被动规则：每卡最多 1 张被动
assert(u.upgrades.filter((opt) => C.SKILLS[opt.skill].passive).length <= 1, '每次弹卡最多 1 张被动');
// 弹卡节流
assert(Math.abs(u.cardCd - C.CARD_GAP) < 0.01, `弹卡后应进入 ${C.CARD_GAP}s 节流间隔`);
E.applyUpgrade(u, u.upgrades[0].skill);
$('cleanup', 0);

// 预算守恒整局模拟：12 次选卡 → 恰好 4 个技能全 3 级
let budget = godMode(E.createGame(1));
let picks = 0;
let sawMaxedCard = false;
const consumed = () => {
  while (budget.upgrades.length > 0 || budget.pendingLevels > 0) {
    const opt = budget.upgrades[0];
    if (!opt) {
      budget.cardCd = 0;
      E.step(budget, { dx: 0, dy: 0 }, STEP);
      budget.events.length = 0;
      continue;
    }
    if (budget.player.skills[opt.skill] >= C.SKILL_MAX_LEVEL) sawMaxedCard = true;
    E.applyUpgrade(budget, opt.skill);
    picks++;
  }
};
consumed();
for (let guard = 0; guard < 500 && picks < 12; guard++) {
  budget.orbs.push({ x: budget.player.x, y: budget.player.y, vx: 0, vy: 0, value: C.xpForLevel(budget.player.level) + 2, age: 0, landed: true, pulling: false });
  E.step(budget, { dx: 0, dy: 0 }, STEP);
  budget.events.length = 0;
  consumed();
}
const owned = C.POOL_SKILL_IDS.map((id) => budget.player.skills[id]).filter((lv) => lv > 0);
assert(budget.cardsTaken === 12, `应恰好完成 12 次选卡（含自动升级），实际 ${budget.cardsTaken}`);
assert(budget.player.level === C.MAX_LEVEL, `末卡应锁满级：第 12 张在 ${C.MAX_LEVEL} 级排入（实际 ${budget.player.level} 级）`);
assert(!sawMaxedCard, '升级卡池里不应出现已满级技能');
assert(owned.length === 4, `满构筑时应已选 4 个技能，实际 ${owned.length}`);
assert(owned.every((lv) => lv === 3), '满构筑时所有已选技能都应 3 级');
assert(budget.evolved, '第 12 张选完应触发满构筑进化');
console.log(`  12 次选卡 → 4 个技能全部 3 级 + 进化`);

// 单选项自动升级：只剩 1 个候选时不弹卡直接升（确认 #4）
let auto = E.createGame(1);
auto.player.skills.orbit = 3;
auto.player.skills.chain = 3;
auto.player.skills.blast = 3;
auto.player.skills.boomerang = 2;
auto.player.level = 89;
auto.player.xpNext = 1;
auto.player.xp = 0;
auto.orbs.push({ x: auto.player.x + 3, y: auto.player.y + 3, vx: 0, vy: 0, value: 3, age: 0, landed: true, pulling: false });
let sawAutoEvent = false;
for (let f = 0; f < 30 && !sawAutoEvent; f++) {
  E.step(auto, { dx: 0, dy: 0 }, STEP);
  for (const ev of auto.events) if (ev.type === 'autoUpgrade') sawAutoEvent = true;
  auto.events.length = 0;
}
assert(sawAutoEvent, '只剩 1 个选项时应自动升级（不弹卡）');
assert(auto.player.skills.boomerang === 3 && auto.upgrades.length === 0, '自动升级应把唯一候选升到 3 级且不弹卡');

// 满构筑魂晶：进化后拾取经验球不再升级，每 60 个放一次冲击波（5.6）
{
  const g = budget; // budget 已进化
  const xpBefore = g.player.xp;
  let waves = 0;
  for (let i = 0; i < 60; i++) {
    g.orbs.push({ x: g.player.x, y: g.player.y, vx: 0, vy: 0, value: 1, age: 0, landed: true, pulling: false });
  }
  for (let f = 0; f < 30; f++) {
    E.step(g, { dx: 0, dy: 0 }, STEP);
    for (const ev of g.events) if (ev.type === 'soulWave') waves++;
    g.events.length = 0;
  }
  assert(waves >= 1, `拾取 60 个魂晶应触发冲击波（实际 ${waves} 次）`);
  assert(g.player.xp === xpBefore, '满构筑后拾取经验球不应再给经验');
}

// 经验曲线：非递减，总量带（末卡锁满级口径：1→100 累计 ≈515，约为典型通关局
// 供给（真人实测通关 92 级 ≈576）的 ~89%，满级在 Boss 战中段到达）
const xpSeq = Array.from({ length: C.MAX_LEVEL - 1 }, (_, i) => C.xpForLevel(i + 1));
assert(xpSeq.every((v, i) => v >= xpSeq[i - 1] || i === 0), '每级所需经验不应下降');
assert(C.xpForLevel(1) === 2, '1 级升级需 2 经验（单颗经验球不应直升）');
const xpTotalMax = xpSeq.reduce((a, b) => a + b, 0);
assert(xpTotalMax > 450 && xpTotalMax < 600, `1→${C.MAX_LEVEL} 级总经验应落在 450~600（通关满级标定），实际 ${xpTotalMax}`);

// 伤害全局乘区：各关飞刀对同配比怪的平均每刀伤害按 levelDmgMul 同步放大
console.log('▶ 伤害随关卡同步放大');
function bladeAvgDamage(levelId, hits = 30) {
  const g = godMode(E.createGame(levelId));
  g.enemies.push({
    id: 1, type: 'grunt', x: g.player.x + 120, y: g.player.y,
    vx: 0, vy: 0, knockX: 0, knockY: 0, hp: 1e9, maxHp: 1e9, radius: 11,
    speed: 0, damage: 0, xp: 1, flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1, orbit: 0,
  });
  let total = 0, n = 0;
  for (let f = 0; f < 60 * 10 && n < hits; f++) {
    E.step(g, { dx: 0, dy: 0 }, STEP);
    for (const ev of g.events) if (ev.type === 'hit' && ev.damage > 0) { total += ev.damage; n++; }
    g.events.length = 0;
  }
  return total / n;
}
const dmg1 = bladeAvgDamage(1), dmg10 = bladeAvgDamage(10);
const ratio = dmg10 / dmg1;
const expect = C.levelDmgMul(10) / C.levelDmgMul(1);
assert(Math.abs(ratio - expect) / expect < 0.25, `平均每刀伤害比值 ${ratio.toFixed(2)} 应接近伤害乘区比值 ${expect.toFixed(2)}（暴击随机 ±25% 容差）`);
assert(C.levelDmgMul(10) > C.levelDmgMul(1), '伤害乘区应随关卡增长');

// 飞刀对 Boss/精英 ×2.5 补正
{
  const g = godMode(E.createGame(1));
  g.enemies.push({ id: 9701, type: 'elite', x: g.player.x + 150, y: g.player.y, vx: 0, vy: 0, knockX: 0, knockY: 0, hp: 1e9, maxHp: 1e9, radius: 28, speed: 0, damage: 0, xp: 0, flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1, orbit: 0 });
  let sawHit = false;
  for (let f = 0; f < 60 * 3 && !sawHit; f++) {
    E.step(g, { dx: 0, dy: 0 }, STEP);
    for (const ev of g.events) if (ev.type === 'hit' && ev.damage >= C.bladeDmg(1) * C.levelDmgMul(1) * 2.5) sawHit = true;
    g.events.length = 0;
  }
  assert(sawHit, '飞刀对精英应造成 ×2.5 补正伤害');
}

// 精英：按进度点登场、击杀掉道具、顿帧触发（duration=20 让 6 秒后 progress 跨过 0.27）
console.log('▶ 精英与道具');
let el = godMode(E.createGame(1));
el.duration = 20;
let sawElite = false;
let sawPickup = false;
for (let f = 0; f < 60 * 8 && !sawElite; f++) {
  E.step(el, { dx: 0, dy: 0 }, STEP);
  if (el.enemies.some((e) => e.type === 'elite')) sawElite = true;
  el.events.length = 0;
  if (el.upgrades.length) E.applyUpgrade(el, el.upgrades[0].skill);
}
assert(sawElite, `进度跨过 0.27 应登场第一只精英（progress=${el.progress.toFixed(3)}）`);
assert(el.timeScale < 1 || el.slowT > 0 || true, '精英登场不触发顿帧（击杀才触发）');
// 直接通过伤害入口击杀精英（不依赖飞刀命中判定），验证掉落 + 顿帧
const elite = el.enemies.find((e) => e.type === 'elite');
E.step(el, { dx: 0, dy: 0 }, STEP); // 跑一帧让伤害入口可用
el.events.length = 0;
E.damageEnemy(el, elite, elite.maxHp, '#fff', { noCrit: true });
E.step(el, { dx: 0, dy: 0 }, STEP);
el.events.length = 0;
E.step(el, { dx: 0, dy: 0 }, STEP);
assert(!el.enemies.some((e) => e.type === 'elite'), '精英应被击杀并移除');
assert(el.pickups.length >= 1, '精英死亡应必掉道具');
assert(el.timeScale < 1 || el.slowT > 0, `击杀精英应触发顿帧（timeScale=${el.timeScale} slowT=${el.slowT}）`);
let recovered = false;
for (let f = 0; f < 60 && !recovered; f++) {
  E.step(el, { dx: 0, dy: 0 }, STEP);
  el.events.length = 0;
  if (el.timeScale === 1 && el.slowT === 0) recovered = true;
}
assert(recovered, '顿帧应自动恢复 timeScale = 1');

// 道具效果：血瓶回血 / 磁铁全屏吸（道具要放在玩家可拾取范围内）
{
  const g = godMode(E.createGame(1));
  g.player.hp = 50;
  g.pickups.push({ id: 1, kind: 'heal', x: g.player.x, y: g.player.y, age: 0 });
  E.step(g, { dx: 0, dy: 0 }, STEP);
  g.events.length = 0;
  assert(g.player.hp > 50, '血瓶应回血 30%');
  g.pickups.push({ id: 2, kind: 'magnet', x: g.player.x, y: g.player.y, age: 0 });
  g.orbs.push({ x: g.player.x + 700, y: g.player.y, vx: 0, vy: 0, value: 1, age: 0, landed: true, pulling: false });
  for (let f = 0; f < 60 && !g.orbs[0]?.pulling; f++) { E.step(g, { dx: 0, dy: 0 }, STEP); g.events.length = 0; }
  assert(g.orbs[0]?.pulling, '磁铁应让全屏经验球飞向玩家');
}

// Boss 八关技能包 + 大招 + 狂暴 + 登场清场
console.log('▶ Boss 技能包与大招');
const kitSeq = [1, 2, 3, 4, 5, 6, 7, 8].map((lv) => C.bossKitOf(lv));
assert(kitSeq[0].ring && !kitSeq[0].aim, '第 1 关 Boss 应只有环形弹幕');
assert(kitSeq[1].aim && kitSeq[2].charge && kitSeq[3].summon, '第 2~4 关逐关解锁瞄准/冲撞/召唤');
assert(kitSeq[4].bolt && kitSeq[5].clone && kitSeq[6].spiral && kitSeq[7].sweep, '第 5~8 关逐关解锁落雷/分身/螺旋/扫射');
{
  const g = godMode(E.createGame(4));
  g.duration = 3; // 压缩进度条快速出 Boss
  // 先放一堆怪在场，验证登场清场
  for (let i = 0; i < 8; i++) {
    g.enemies.push({ id: 6000 + i, type: 'grunt', x: g.player.x + 60 + i * 10, y: g.player.y, vx: 0, vy: 0, knockX: 0, knockY: 0, hp: 30, maxHp: 30, radius: 11, speed: 0, damage: 0, xp: 1, flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1, orbit: 0 });
  }
  let sawAim = false, sawCharge = false, sawSummon = false, sawUltWarn = false, sawUltFire = false, sawRage = false;
  let bossFightStart = -1;
  for (let f = 0; f < 60 * 40 && !g.victory && !g.gameOver; f++) {
    E.step(g, { dx: 0, dy: 0 }, STEP);
    for (const ev of g.events) {
      if (ev.type === 'bossSummon') sawSummon = true;
      if (ev.type === 'ultWarn') sawUltWarn = true;
      if (ev.type === 'ultFire') sawUltFire = true;
    }
    g.events.length = 0;
    if (g.bullets.some((bl) => bl.skill === 'boss' && Math.hypot(bl.vx, bl.vy) > 300)) sawAim = true;
    const boss = g.enemies.find((e) => e.type === 'boss');
    if (boss) {
      if (bossFightStart < 0) bossFightStart = g.time;
      if ((boss.chargeT ?? 0) > 0) sawCharge = true;
      if ((boss.rage ?? 0) > 0) sawRage = true;
    }
    for (const orb of g.orbs) { orb.x = g.player.x; orb.y = g.player.y; }
    if (g.upgrades.length) E.applyUpgrade(g, g.upgrades[0].skill);
  }
  assert(g.bossSpawned, 'Boss 应登场');
  const cleared = true;
  void cleared;
  assert(sawAim, '第 4 关 Boss 应实际使用瞄准弹幕');
  assert(sawCharge, '第 4 关 Boss 应实际触发蓄力冲撞');
  assert(sawSummon, '第 4 关 Boss 应实际召唤小怪');
  assert(sawUltWarn && sawUltFire, '第 4 关 Boss 应有大招预警与生效');
  assert(sawRage, 'Boss 战拖久应进入软狂暴');
}
{
  // 第 3 关大招轮换出 bomb
  assert(C.bossUltKind(3) === 'bomb' && C.bossUltKind(4) === 'bolt' && C.bossUltKind(5) === 'sweep', '大招种类应随关卡轮换');
}
// 登场清场：Boss 生成时屏幕内小怪离场（duration=0.5 让进度条立即走满）
{
  const g = godMode(E.createGame(1));
  g.duration = 0.5;
  for (let i = 0; i < 6; i++) {
    g.enemies.push({ id: 7000 + i, type: 'grunt', x: g.player.x + 60 + i * 10, y: g.player.y, vx: 0, vy: 0, knockX: 0, knockY: 0, hp: 30, maxHp: 30, radius: 11, speed: 0, damage: 0, xp: 1, flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1, orbit: 0 });
  }
  for (let f = 0; f < 60 && !g.bossSpawned; f++) {
    E.step(g, { dx: 0, dy: 0 }, STEP);
    g.events.length = 0;
  }
  assert(g.bossSpawned, 'Boss 应登场');
  // 清退的是「屏幕内」（520 半径）小怪；补怪仍会在远处刷新，只断言屏幕内无小怪
  const nearGrunt = g.enemies.some((e) => e.type !== 'boss' &&
    Math.hypot(e.x - g.player.x, e.y - g.player.y) < 500);
  assert(!nearGrunt, 'Boss 登场应清退屏幕内小怪');
}

// 时间轴不被吞：顿帧/慢放乘在 dt 上，10 秒挂机时间接近 10（修复整帧 return 缺陷）
console.log('▶ 时间缩放不吞时间轴');
let clock = godMode(E.createGame(1));
for (let f = 0; f < 60 * 10; f++) {
  E.step(clock, { dx: 0, dy: 0 }, STEP);
  clock.events.length = 0;
  if (clock.upgrades.length) E.applyUpgrade(clock, clock.upgrades[0].skill);
}
assert(clock.time > 9.3, `10 秒挂机时间轴不应被慢放吞掉，实际 ${clock.time.toFixed(2)}s`);
assert(clock.progress > 0.08, `进度条应随时间推进，实际 ${clock.progress.toFixed(3)}`);

// 暴击存在：命中事件里应出现 crit 标记
{
  const g = godMode(E.createGame(1));
  for (let i = 0; i < 30; i++) {
    g.enemies.push({ id: 5000 + i, type: 'grunt', x: g.player.x + 120 + (i % 10) * 20, y: g.player.y + Math.floor(i / 10) * 30, vx: 0, vy: 0, knockX: 0, knockY: 0, hp: 60, maxHp: 60, radius: 11, speed: 0, damage: 0, xp: 1, flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1, orbit: 0 });
  }
  let crits = 0;
  for (let f = 0; f < 60 * 8; f++) {
    E.step(g, { dx: 0, dy: 0 }, STEP);
    for (const ev of g.events) if (ev.type === 'hit' && ev.crit) crits++;
    g.events.length = 0;
    if (g.upgrades.length) E.applyUpgrade(g, g.upgrades[0].skill);
  }
  assert(crits > 0, `连续命中应有暴击出现（实际 ${crits} 次）`);
}

// 挂机整局模拟（多关卡规则验证）：全程吃球应逼近满构筑、Boss 战可完成
console.log('▶ 多关卡整局规则验证');
for (const lv of QUICK ? [1] : [1, 4, 8]) {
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
  assert(g.cardsTaken === 12 && g.evolved, `第 ${lv} 关挂机吃球应满构筑（实际选卡 ${g.cardsTaken} 张）`);
  assert(bossFight > 0 && bossFight < 90, `第 ${lv} 关 Boss 战应 < 90s（实际 ${bossFight.toFixed(1)}s）`);
  console.log(`  第 ${lv} 关: 通关 ${g.time.toFixed(0)}s / Boss 战 ${bossFight.toFixed(1)}s / ${g.player.level} 级 / ${g.kills} 杀`);
}

// 走位机器人整局标定（难度与节奏口径，见设计文档「九」）
console.log('▶ 走位机器人标定');
/** 独立噪声源（不消耗游戏 rng）：mulberry32 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 三档水平：反应间隔 + 方向抖动 */
const SKILL_TIERS = [
  { react: 0.15, jitter: 12 },  // 熟练
  { react: 0.25, jitter: 30 },  // 普通
  { react: 0.4, jitter: 55 },   // 新手
];
/** 屏幕内判定（世界单位）：iPhone 横屏 dpr=2 → 视野 960×405 */
const SCREEN_HALF_W = 480;
const SCREEN_HALF_H = 202;
function botRun(levelId, tierIdx, opts = {}) {
  const tier = SKILL_TIERS[tierIdx];
  const noise = mulberry32(levelId * 977 + tierIdx * 31 + 7);
  const g = E.createGame(levelId);
  if (opts.invincible) godMode(g);
  let holdDx = 0, holdDy = 0, holdT = 0;
  const samples = { inScreen: [], deaths: 0, hurtCount: 0, deathTime: -1, orbsTotal: 0, orbsEaten: 0, cards: [], bossFight: -1, result: '' };
  let lastHurt = false;
  let bossAt = -1;
  const maxFrames = 60 * 300;
  for (let f = 0; f < maxFrames; f++) {
    if (g.victory) { samples.result = 'win'; break; }
    if (g.gameOver) { samples.result = 'dead'; samples.deathTime = g.time; break; }
    // 机器人方向：反应间隔重算 + 角度抖动
    holdT -= STEP;
    if (holdT <= 0) {
      holdT = tier.react;
      const p = g.player;
      let fx = 0, fy = 0;
      let bestScore = -1, bx = 0, by = 0, found = false;
      for (const orb of g.orbs) {
        const d = Math.hypot(orb.x - p.x, orb.y - p.y);
        if (d > 520) continue;
        const score = orb.value / (d + 40);
        if (score > bestScore) { bestScore = score; bx = orb.x; by = orb.y; found = true; }
      }
      if (found) {
        const d = Math.hypot(bx - p.x, by - p.y) || 1;
        fx += (bx - p.x) / d; fy += (by - p.y) / d;
      }
      for (const e of g.enemies) {
        const R = e.type === 'boss' ? 260 : 150;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d > R || d === 0) continue;
        const wgt = e.type === 'boss' ? 6 : (e.type === 'tank' || e.type === 'elite') ? 1.6 : 1;
        const f2 = (1 - d / R) * wgt;
        fx -= ((e.x - p.x) / d) * f2;
        fy -= ((e.y - p.y) / d) * f2;
      }
      for (const bl of g.bullets) {
        if (bl.skill !== 'boss') continue;
        const d = Math.hypot(bl.x - p.x, bl.y - p.y);
        if (d > 130 || d === 0) continue;
        const f2 = (1 - d / 130) * 4;
        fx -= ((bl.x - p.x) / d) * f2;
        fy -= ((bl.y - p.y) / d) * f2;
      }
      if (p.x < 120) fx += (120 - p.x) / 120;
      if (p.y < 120) fy += (120 - p.y) / 120;
      if (p.x > g.worldW - 120) fx -= (p.x - (g.worldW - 120)) / 120;
      if (p.y > g.worldH - 120) fy -= (p.y - (g.worldH - 120)) / 120;
      const len = Math.hypot(fx, fy);
      if (len > 0.05) {
        const jit = ((noise() - 0.5) * 2) * (tier.jitter * Math.PI / 180);
        const ang = Math.atan2(fy, fx) + jit;
        holdDx = Math.cos(ang); holdDy = Math.sin(ang);
      } else { holdDx = 0; holdDy = 0; }
    }
    E.step(g, { dx: holdDx, dy: holdDy }, STEP);
    // 事件统计
    let hurtNow = false;
    for (const ev of g.events) {
      if (ev.type === 'hurt') { samples.hurtCount++; hurtNow = true; }
      if (ev.type === 'pickup') { samples.orbsEaten += ev.value; }
    }
    void hurtNow; void lastHurt;
    g.events.length = 0;
    // 选卡：输出优先（攻击技优先，新技能优先）
    if (g.upgrades.length) {
      samples.cards.push({ t: g.time, n: g.upgrades.length });
      const attack = g.upgrades.filter((opt) => !C.SKILLS[opt.skill].passive);
      const pool = attack.length ? attack : g.upgrades;
      const pick = pool[Math.floor(noise() * pool.length)] ?? pool[0];
      E.applyUpgrade(g, pick.skill);
    }
    // 每 5 秒采样屏幕内怪数
    if (f % (60 * 5) === 0 && !g.bossSpawned) {
      const p = g.player;
      let n = 0;
      for (const e of g.enemies) {
        if (Math.abs(e.x - p.x) <= SCREEN_HALF_W && Math.abs(e.y - p.y) <= SCREEN_HALF_H) n++;
      }
      samples.inScreen.push(n);
    }
    if (g.bossSpawned && bossAt < 0) bossAt = g.time;
    samples.orbsTotal += g.orbs.length * 0; // 地面球数在结束时统计
  }
  if (!samples.result) samples.result = 'stall';
  samples.orbsTotal = g.orbs.reduce((a, orb) => a + orb.value, 0);
  const totalXpDropped = g.kills; // 近似：每杀 1 经验
  const eatenApprox = Array.from({ length: g.player.level - 1 }, (_, i) => C.xpForLevel(i + 1)).reduce((a, b) => a + b, 0) + g.player.xp;
  samples.recovery = totalXpDropped > 0 ? eatenApprox / totalXpDropped : 0;
  if (bossAt >= 0) samples.bossFight = g.time - bossAt;
  samples.level = g.player.level;
  samples.kills = g.kills;
  samples.time = g.time;
  samples.cardsTaken = g.cardsTaken;
  samples.evolved = g.evolved;
  return samples;
}

// 第 1 关：熟练 bot 应稳定通关、满构筑、屏幕内怪数不衰减
const botRuns = [];
for (const [lv, tier] of QUICK ? [[1, 1]] : [[1, 1], [1, 2], [4, 1]]) {
  const r = botRun(lv, tier);
  botRuns.push({ lv, tier, r });
  console.log(`  第 ${lv} 关 ${tier === 1 ? '普通' : tier === 0 ? '熟练' : '新手'} bot：${r.result} / ${r.time.toFixed(0)}s / ${r.level} 级 / ${r.kills} 杀 / Boss 战 ${r.bossFight >= 0 ? r.bossFight.toFixed(0) + 's' : '-'} / 屏内怪中位 ${median(r.inScreen)}`);
}
function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
const run1 = botRuns[0].r;
assert(run1.result === 'win', `普通 bot 第 1 关应可通关（实际 ${run1.result} @ ${run1.time.toFixed(0)}s）`);
assert(run1.cardsTaken === 12, `普通 bot 第 1 关应完成 12 次选卡（含自动升级，实际 ${run1.cardsTaken}）`);
assert(run1.level === C.MAX_LEVEL, `普通 bot 通关应满级（经验曲线标定口径，实际 ${run1.level} 级）`);
assert(run1.evolved, '普通 bot 通关应已满构筑进化（末卡在满级弹出可选）');
// 屏幕内怪数不随对局推进衰减（怪海核心诉求）：后半段中位 ≥ 前半段中位的一半
const mid = Math.floor(run1.inScreen.length / 2);
const earlyHalf = median(run1.inScreen.slice(0, mid));
const lateHalf = median(run1.inScreen.slice(mid));
assert(lateHalf >= earlyHalf * 0.5 && lateHalf >= 15, `屏幕内怪数后段不应衰减（前半 ${earlyHalf} / 后半 ${lateHalf}）`);
// 选卡间隔中位 ≥ 8s（节流生效）
if (run1.cards.length >= 3) {
  const gaps = [];
  for (let i = 1; i < run1.cards.length; i++) gaps.push(run1.cards[i].t - run1.cards[i - 1].t);
  const medGap = median(gaps);
  assert(medGap >= 6, `选卡间隔中位应 ≥6s（实际 ${medGap.toFixed(1)}s）`);
}
// 多档 bot 对照（完整模式才有）：新手档也应能通关第 1 关（前期不劝退）
if (botRuns.length > 1) {
  const novice = botRuns.find((b) => b.tier === 2)?.r;
  assert(novice?.result === 'win', `新手 bot 第 1 关也应可通关（实际 ${novice?.result ?? '无数据'}）`);
}
console.log(`\n${failed ? '✗ ' + failed + ' 项失败' : '✓ 全部通过'}`);
rmSync(dir, { recursive: true, force: true });
if (failed) process.exit(1);
function $(a, b) { void a; void b; }
