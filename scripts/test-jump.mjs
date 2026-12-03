// 跳格子逻辑自测：esbuild 打包 TS 逻辑层直接跑 node，不引入测试框架
// 两件套（站内游戏自测约定）：全流程随机模拟 + 不变量断言
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'jump-test-'));
const out = join(dir, 'logic.mjs');
await build({
  entryPoints: ['src/games/jump/engine.ts'],
  outfile: out,
  bundle: true,
  format: 'esm',
  platform: 'neutral',
});
const logic = await import(pathToFileURL(out).href);
rmSync(dir, { recursive: true, force: true });

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('  ✗', msg); }
}
const fin = (n) => Number.isFinite(n);

const DT = 1 / 240; // 固定小步长，模拟渲染帧推进

/** 推进到状态机静止（一次跳的完整过程：蓄力→起跳→落地/死亡） */
function playOneJump(s, holdSec) {
  const events = [];
  logic.startCharge(s);
  // 分步蓄到 holdSec
  let t = 0;
  while (t < holdSec) { events.push(...logic.tick(s, Math.min(DT, holdSec - t))); t += DT; }
  events.push(...logic.release(s));
  // 推进到非 flying（上限 3 秒防死循环）
  let guard = 0;
  while (s.phase === 'flying' && guard < 3 / DT) { events.push(...logic.tick(s, DT)); guard++; }
  return events;
}

/** 从状态算"跳到下一格中心"所需蓄力秒数 */
function aimCenter(s) {
  const tgt = s.tiles[s.idx + 1];
  const d = tgt.x + tgt.w / 2 - s.px;
  return logic.chargeForDistance(d);
}

// ---------- 1. 可达性不变量：任意分数段，中心点距离恒在跳距范围内 ----------
console.log('▶ 生成器可达性（中心距离 ∈ (MIN_JUMP, MAX_JUMP)）');
for (let seed = 1; seed <= 300; seed++) {
  const s = logic.createState(seed);
  for (let step = 0; step < 120; step++) {
    const tgt = s.tiles[s.idx + 1];
    const dCenter = tgt.x + tgt.w / 2 - s.px;
    assert(dCenter > logic.jumpLength(0) + 0.5, `seed ${seed} step ${step} 距离过近可白给`);
    assert(dCenter < logic.jumpLength(1) - 0.5, `seed ${seed} step ${step} 距离超出最大跳距`);
    s.score += 2; // 只推进难度曲线，不真跳
    // 手动触发生成：用一次完美跳推进 idx
    playOneJump(s, aimCenter(s));
    if (s.phase === 'dead') break;
  }
}

// ---------- 2. 完美玩法不死：瞄准中心必须永远活着（引擎物理自洽性） ----------
console.log('▶ 完美玩法不死（50 局 × 150 跳）');
for (let seed = 1; seed <= 50; seed++) {
  const s = logic.createState(seed * 7919);
  for (let step = 0; step < 150; step++) {
    const ev = playOneJump(s, aimCenter(s));
    assert(s.phase !== 'dead', `seed ${seed} step ${step} 瞄准中心却死了`);
    assert(fin(s.px) && fin(s.py), `seed ${seed} step ${step} 出现 NaN`);
    // 落地后必须站在格子顶中心附近
    const cur = s.tiles[s.idx];
    const onTop = Math.abs(s.py - cur.top) < 1e-6;
    const inTile = s.px >= cur.x && s.px <= cur.x + cur.w;
    assert(onTop && inTile, `seed ${seed} step ${step} 落地位置不在格顶`);
    assert(ev.includes('center'), `seed ${seed} step ${step} 瞄准中心未判 center`);
    assert(ev.filter((e) => e === 'center' || e === 'land').length === 1, `一次跳产生多次落地事件`);
  }
}

// ---------- 3. 计分规则：普通 +1 清连击；中心连击 2/4/8/16/32 封顶 ----------
console.log('▶ 计分与连击');
{
  const s = logic.createState(42);
  let expected = 0;
  for (let step = 0; step < 40; step++) {
    const before = s.score;
    const comboBefore = s.combo;
    // 交替：瞄准中心（连击）/ 瞄格边（普通落点）
    if (step % 2 === 0) {
      playOneJump(s, aimCenter(s));
      expected += 2 ** Math.min(comboBefore + 1, 5);
    } else {
      const tgt = s.tiles[s.idx + 1];
      // 瞄格子前缘内侧 0.5 单位（保证落格但不进中心容差）
      const d = tgt.x + 0.5 - s.px;
      playOneJump(s, logic.chargeForDistance(d));
      expected += 1;
      assert(s.combo === 0, '普通落地未清连击');
    }
    assert(s.score === expected, `seed 42 step ${step} 得分 ${s.score} ≠ 期望 ${expected}`);
    assert(s.phase === 'ready', `step ${step} 应落地未落地`);
  }
}

// ---------- 4. 死亡三分支：过短 / 过长 / 掉落，终态正确 ----------
console.log('▶ 死亡判定');
for (let seed = 1; seed <= 50; seed++) {
  const s = logic.createState(seed);
  // 过短：跳距只到当前格中心（远不够下一格）
  const ev = playOneJump(s, 0.05);
  assert(s.phase === 'dead' && s.deathCause === 'short', `seed ${seed} 过短未判 short（${s.deathCause}）`);
  assert(ev.includes('death'), '死亡未发 death 事件');
}
for (let seed = 1; seed <= 50; seed++) {
  const s = logic.createState(seed);
  // 过长：满蓄力跳穿下一格
  playOneJump(s, 10); // 超过 MAX_CHARGE 也应封顶为满力
  assert(s.phase === 'dead', `seed ${seed} 满蓄力未死（该跳穿则死或恰好落上——检查生成器难度上限）`);
}

// ---------- 5. 随机猴测：乱按蓄力时长，引擎不崩、不变量成立 ----------
console.log('▶ 随机猴测（200 局，乱按蓄力）');
let randState = 12345;
const rand = () => { randState = (randState * 1103515245 + 12345) & 0x7fffffff; return randState / 0x7fffffff; };
let totalJumps = 0;
for (let game = 0; game < 200; game++) {
  const s = logic.createState((rand() * 0xffffffff) | 0);
  let steps = 0;
  while (s.phase !== 'dead' && steps < 300) {
    playOneJump(s, rand() * 2);
    steps++;
    totalJumps++;
    assert(fin(s.px) && fin(s.py) && fin(s.score), `猴测 game ${game} 出现 NaN`);
    assert(s.tiles.length <= 40, `猴测 game ${game} 格子数组失控膨胀(${s.tiles.length})`);
    assert(s.tiles[s.idx + 1] != null && s.tiles[s.idx + 2] != null, `猴测 game ${game} 前方格子预生成缺失`);
    assert(s.score >= 0, `猴测 game ${game} 分数为负`);
  }
}
console.log(`  随机 200 局共 ${totalJumps} 跳全部安全`);

console.log(failed ? `\n✗ ${failed} 项断言失败` : '\n✓ 跳格子逻辑自测全部通过');
process.exit(failed ? 1 : 0);
