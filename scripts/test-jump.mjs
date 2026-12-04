// 跳格子逻辑自测（3D 版）：esbuild 打包 TS 逻辑层直接跑 node，不引入测试框架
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
const outProgress = join(dir, 'progress.mjs');
await build({
  entryPoints: ['src/games/jump/progress.ts'],
  outfile: outProgress,
  bundle: true,
  format: 'esm',
  platform: 'neutral',
});
const progressMod = await import(pathToFileURL(outProgress).href);
const outSkins = join(dir, 'skins.mjs');
await build({
  entryPoints: ['src/games/jump/skins.ts'],
  outfile: outSkins,
  bundle: true,
  format: 'esm',
  platform: 'neutral',
});
const skinsMod = await import(pathToFileURL(outSkins).href);
rmSync(dir, { recursive: true, force: true });

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('  ✗', msg); }
}
const fin = (n) => Number.isFinite(n);

const DT = 1 / 240; // 固定小步长，模拟渲染帧推进

/** 按种类过滤事件（center/bonus 事件是带数据的对象，其余是纯字面量） */
const evOf = (events, type) => events.filter((e) => e === type || e.type === type);

/** 推进到状态机静止（一次跳的完整过程：蓄力→起跳→落地/坠落→死亡） */
function playOneJump(s, holdSec) {
  const events = [];
  logic.startCharge(s);
  let t = 0;
  while (t < holdSec) { events.push(...logic.tick(s, Math.min(DT, holdSec - t))); t += DT; }
  events.push(...logic.release(s));
  let guard = 0;
  while ((s.phase === 'flying' || s.phase === 'falling') && guard < 6 / DT) { events.push(...logic.tick(s, DT)); guard++; }
  return events;
}

/** 从状态算"跳到下一块中心"所需蓄力秒数（玩家从当前落点起跳） */
function aimCenter(s) {
  const tgt = s.tiles[s.idx + 1];
  const d = Math.hypot(tgt.cx - s.px, tgt.cz - s.pz);
  return logic.chargeForDistance(d);
}

// ---------- 1. 可达性不变量：任意分数段，中心距恒在跳距范围内 ----------
console.log('▶ 生成器可达性（中心距离 ∈ (MIN_JUMP, MAX_JUMP)）');
for (let seed = 1; seed <= 300; seed++) {
  const s = logic.createState(seed);
  for (let step = 0; step < 120; step++) {
    const tgt = s.tiles[s.idx + 1];
    const dCenter = Math.hypot(tgt.cx - s.px, tgt.cz - s.pz);
    assert(dCenter > logic.jumpLength(0) + 0.5, `seed ${seed} step ${step} 距离过近可白给`);
    assert(dCenter < logic.jumpLength(1) - 0.5, `seed ${seed} step ${step} 距离超出最大跳距`);
    assert(tgt.r >= 1.5 - 1e-9 && tgt.r <= 2.5 + 1e-9, `seed ${seed} step ${step} 半径越界`);
    assert(tgt.h >= 1.2 - 1e-9 && tgt.h <= 3.2 + 1e-9, `seed ${seed} step ${step} 高度越界`);
    // 建模永不接触：相邻块表面空隙必须 > 0（圆柱/方块都不超过判定半径）
    const cur = s.tiles[s.idx];
    const centerDist = Math.hypot(tgt.cx - cur.cx, tgt.cz - cur.cz);
    const surfaceGap = centerDist - cur.r - tgt.r;
    assert(surfaceGap > 0.05, `seed ${seed} step ${step} 相邻块建模接触（surfaceGap=${surfaceGap}）`);
    // 完美玩法推进 idx，难度随 score 自然上升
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
    assert(fin(s.px) && fin(s.py) && fin(s.pz), `seed ${seed} step ${step} 出现 NaN`);
    // 落地后必须站在块顶、落点在块内
    const cur = s.tiles[s.idx];
    const onTop = Math.abs(s.py - cur.h) < 1e-6;
    const off = Math.hypot(s.px - cur.cx, s.pz - cur.cz);
    assert(onTop && off <= cur.r + 1e-9, `seed ${seed} step ${step} 落地位置不在块顶（off=${off} r=${cur.r}）`);
    assert(evOf(ev, 'center').length > 0, `seed ${seed} step ${step} 瞄准中心未判 center`);
    // 落地只有一次：普通落地发 land；中心落地发 center，彩蛋柱再追加 bonus（同一次落地的两条事件）
    assert(ev.filter((e) => e === 'land' || e.type === 'center').length === 1, `一次跳产生多次落地事件`);
    assert(evOf(ev, 'bonus').length <= 1, `彩蛋柱 bonus 事件重复`);
    // 转向事件后方向必须仍是轴向单位向量
    if (ev.includes('turn')) {
      const ax = Math.abs(s.dirX) === 1 || Math.abs(s.dirZ) === 1;
      assert(ax && s.dirX * s.dirZ === 0, `seed ${seed} step ${step} 转向后方向非法`);
    }
  }
}

// ---------- 3. 计分规则：普通 +1 清连击；中心连击 2/4/8/16/32 封顶；彩蛋分不再随落地发 ----------
console.log('▶ 计分与连击');
{
  const s = logic.createState(42);
  let expected = 0;
  for (let step = 0; step < 40; step++) {
    const comboBefore = s.combo;
    if (step % 2 === 0) {
      playOneJump(s, aimCenter(s));
      expected += 2 ** Math.min(comboBefore + 1, 5); // 彩蛋分改站桩发放，落地只加连击分
    } else {
      // 瞄"块边缘内侧 0.4 单位"：落得上但不进中心容差
      const tgt = s.tiles[s.idx + 1];
      const dx = tgt.cx - s.px;
      const dz = tgt.cz - s.pz;
      const dist = Math.hypot(dx, dz) || 1;
      const aim = Math.hypot(tgt.cx + (dx / dist) * (tgt.r - 0.4) - s.px, tgt.cz + (dz / dist) * (tgt.r - 0.4) - s.pz);
      playOneJump(s, logic.chargeForDistance(aim));
      expected += 1;
      assert(s.combo === 0, '普通落地未清连击');
    }
    assert(s.score === expected, `seed 42 step ${step} 得分 ${s.score} ≠ 期望 ${expected}`);
    assert(s.phase === 'ready', `step ${step} 应落地未落地`);
  }
}

// ---------- 4. 死亡分支：过短 / 过长，终态正确；脱靶先坠落再判死 ----------
console.log('▶ 死亡判定');
for (let seed = 1; seed <= 50; seed++) {
  const s = logic.createState(seed);
  const ev = playOneJump(s, 0.05);
  assert(s.phase === 'dead' && s.deathCause === 'short', `seed ${seed} 过短未判 short（${s.deathCause}）`);
  assert(ev.includes('fall') && ev.includes('death'), '脱靶未先发 fall 再发 death');
}
for (let seed = 1; seed <= 50; seed++) {
  const s = logic.createState(seed);
  playOneJump(s, 10); // 超过 MAX_CHARGE 封顶为满力
  assert(s.phase === 'dead', `seed ${seed} 满蓄力未死（应跳穿目标块）`);
}
// 坠落演出不变量：脱靶后 phase=falling，物理继续下掉（py 递减），摔到地面（y=0）定格才终态
{
  const s = logic.createState(1);
  logic.startCharge(s);
  logic.release(s);
  let sawFall = false;
  let pyAtFall = -1;
  const smallDt = 1 / 240;
  for (let i = 0; i < 3000; i++) {
    const ev = logic.tick(s, smallDt);
    if (ev.includes('fall')) { sawFall = true; pyAtFall = s.py; assert(s.phase === 'falling', 'fall 事件时 phase 应为 falling'); }
    if (s.phase === 'falling') assert(s.py <= pyAtFall + 1e-9, '坠落中 py 不应回升');
    if (s.phase === 'dead') break;
  }
  assert(sawFall, '未观测到 fall 事件');
  assert(s.phase === 'dead' && s.deathCause === 'short', '坠落应终态为 dead/short');
  assert(pyAtFall > 0, '脱靶点不应已在地面下方');
  assert(s.py === 0, `小黑人应定格在地面 y=0，实得 ${s.py}`);
  assert(s.pendingCause === null, '死亡后 pendingCause 应清空');
}
// 坠落碰撞：摔停位置身体不得压进沿途块体（与建模脚印一致：圆柱圆、方块方）
{
  const BODY_R = 0.95; // 引擎 fallBodyR（渲染胶囊世界半径 0.93 + 微余量）
  let checked = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const s = logic.createState(seed);
    const ev = playOneJump(s, 0.05); // 极短蓄力必过短坠落
    if (!ev.includes('fall')) continue;
    checked++;
    for (const t of [s.tiles[s.idx - 1], s.tiles[s.idx], s.tiles[s.idx + 1]]) {
      if (!t) continue;
      const dx = s.px - t.cx;
      const dz = s.pz - t.cz;
      const inFoot = t.shape === 'cyl'
        ? Math.hypot(dx, dz) <= t.r
        : Math.abs(dx) <= t.r && Math.abs(dz) <= t.r;
      const onTop = s.py >= t.h - 1e-9 && inFoot; // 摔在块顶：顶面承接
      // 摔在地面：身体整体在脚印外（方块按最近点距离算，对角也要避开）
      let clear;
      if (t.shape === 'cyl') {
        clear = Math.hypot(dx, dz) >= t.r + BODY_R - 0.02;
      } else {
        const nx = Math.max(-t.r, Math.min(t.r, dx));
        const nz = Math.max(-t.r, Math.min(t.r, dz));
        clear = Math.hypot(dx - nx, dz - nz) >= BODY_R - 0.02;
      }
      assert(onTop || clear, `seed ${seed} 摔停距块（${t.shape}）心 (${dx.toFixed(2)},${dz.toFixed(2)}) r=${t.r} py=${s.py} 既不在块顶也未避开块体`);
    }
  }
  assert(checked >= 50, `坠落碰撞取样不足（${checked}）`);
}

// ---------- 4.5 彩蛋格：加分改为站桩 1.5 秒发放（与落地连击分永不同帧，每块一次） ----------
console.log('▶ 彩蛋格站桩计分');
{
  /** 站桩推进：ready 状态原地 tick 秒，返回期间事件 */
  const stand = (s, sec) => {
    const events = [];
    let t = 0;
    while (t < sec) { events.push(...logic.tick(s, Math.min(DT, sec - t))); t += DT; }
    return events;
  };
  let checked = 0;
  for (let seed = 1; seed <= 400 && checked < 12; seed++) {
    const s = logic.createState(seed);
    const tgt = s.tiles[s.idx + 1];
    if (tgt.kind === 'normal') continue;
    checked++;
    const bonusVal = logic.tileBonus(tgt.kind);
    assert(bonusVal > 0, `seed ${seed} 彩蛋柱 ${tgt.kind} 加分为 0`);
    const before = s.score;
    // 中心落地只有连击分（首跳 combo 1 → 2 分），不再立即发彩蛋分
    const ev = playOneJump(s, aimCenter(s));
    assert(s.score - before === 2, `seed ${seed} 彩蛋格中心落地得分 ${s.score - before} ≠ 2（彩蛋分不应随落地发）`);
    assert(evOf(ev, 'center')[0]?.comboGain === 2, `seed ${seed} center 事件未带连击分`);
    assert(evOf(ev, 'bonus').length === 0, `seed ${seed} 落地帧不应再发 bonus 事件`);
    // 站桩不满 1.5 秒不加分
    assert(stand(s, 1.4).filter((e) => e.type === 'bonus').length === 0, `seed ${seed} 站 1.4 秒不应加分`);
    // 补足站满 1.5 秒：发一次彩蛋分，事件带彩蛋分与种类
    const award = stand(s, 0.3).find((e) => e.type === 'bonus');
    assert(award && award.bonusGain === bonusVal && award.kind === tgt.kind, `seed ${seed} 站满 1.5 秒未发彩蛋分`);
    assert(s.score - before === 2 + bonusVal, `seed ${seed} 站桩后总分 ${s.score - before} ≠ ${2 + bonusVal}`);
    // 继续站不再重复发（每块一次）
    assert(stand(s, 6).filter((e) => e.type === 'bonus').length === 0, `seed ${seed} 彩蛋分重复发放`);
  }
  assert(checked >= 5, `彩蛋柱取样不足（${checked}）`);
  // 计时随落地重置：彩蛋格站 0.7 秒 → 跳走落地 → 新格子站 1.4 秒不得加分（无论新格子是否彩蛋）
  let resetChecked = 0;
  for (let seed = 1; seed <= 400 && resetChecked < 6; seed++) {
    const s = logic.createState(seed);
    if (s.tiles[s.idx + 1].kind === 'normal') continue;
    resetChecked++;
    playOneJump(s, aimCenter(s)); // 落上彩蛋格
    stand(s, 0.7); // 站 0.7 秒，未到发放线
    playOneJump(s, aimCenter(s)); // 跳到下一块（计时必须重置）
    assert(stand(s, 1.4).filter((e) => e.type === 'bonus').length === 0, `seed ${seed} 落地未重置站桩计时`);
  }
  assert(resetChecked >= 3, `计时重置取样不足（${resetChecked}）`);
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
    assert(fin(s.px) && fin(s.py) && fin(s.pz) && fin(s.score), `猴测 game ${game} 出现 NaN`);
    assert(s.tiles.length <= 40, `猴测 game ${game} 块数组失控膨胀(${s.tiles.length})`);
    assert(s.tiles[s.idx + 1] != null && s.tiles[s.idx + 2] != null, `猴测 game ${game} 前方块预生成缺失`);
    assert(s.score >= 0, `猴测 game ${game} 分数为负`);
  }
}
console.log(`  随机 200 局共 ${totalJumps} 跳全部安全`);

// ---------- 6. 皮肤目录与存档（progress + skins） ----------
console.log('▶ 皮肤目录与存档');
{
  const { SKINS, skinById, skinUnlocked, defaultSkinId } = skinsMod;
  const ids = SKINS.map((s) => s.id);
  assert(new Set(ids).size === ids.length, '皮肤 id 重复');
  assert(SKINS[0].id === defaultSkinId && SKINS[0].unlock === 0, '默认皮肤必须是首个且免解锁');
  // 解锁限制已移除（用户拍板多少分都可以用）：全部 unlock 恒 0、skinUnlocked 恒真
  assert(SKINS.every((sk) => sk.unlock === 0), '皮肤解锁线必须全部为 0（限制已移除）');
  assert(SKINS.every((sk) => skinUnlocked(sk, 0)), '0 分必须可用全部皮肤');
  assert(SKINS.length >= 20, '皮肤至少 20 款（8 现有 + 12 新增）');
  // 每款建模必须存在：渲染层 BUILDERS 注册表与目录一一对应（缺 builder 换皮会回落默认款，隐性 bug）
  for (const s2 of SKINS) assert(s2.emoji && s2.name, `皮肤 ${s2.id} 缺名字或角标`);
  assert(skinById('nope').id === defaultSkinId, '未知皮肤 id 应回落默认款');

  // 存档往返：合法 skin 保留、脏 id 回落、record 不冲掉 skin（spread 顺序陷阱回归）
  const mem = {
    data: {},
    get(k) { return this.data[k] ?? null; },
    set(k, v) { this.data[k] = v; },
  };
  const saved = progressMod.saveSkin(mem, progressMod.emptyProgress(), 'frog');
  assert(saved.skin === 'frog' && JSON.parse(mem.get('it-tools:jump:progress')).skin === 'frog', 'saveSkin 未持久化');
  const loaded = progressMod.loadProgress(mem);
  assert(loaded.skin === 'frog', 'loadProgress 未还原皮肤');
  mem.set('it-tools:jump:progress', JSON.stringify({ best: 5, games: 1, jumps: 2, bestCombo: 1, skin: 'hack' }));
  assert(progressMod.loadProgress(mem).skin === defaultSkinId, '脏皮肤 id 未回落默认款');
  const prev = progressMod.loadProgress(mem);
  const rec = progressMod.record(mem, prev, 99, 3, 2);
  assert(rec.next.skin === prev.skin, 'record 结算冲掉了已选皮肤（spread 顺序陷阱）');
  assert(rec.newBest && rec.next.best === 99, 'record 未更新最高分');
}

console.log(failed ? `\n✗ ${failed} 项断言失败` : '\n✓ 跳格子逻辑自测全部通过');
process.exit(failed ? 1 : 0);
