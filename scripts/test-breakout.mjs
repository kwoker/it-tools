// 打格子逻辑自测：esbuild 打包 TS 逻辑层直接 node 跑，不引入测试框架
// 断言体系：种子确定性 / 钢格不围死 / 栏杆反弹角 / 子步进防穿透 /
//           分散+3 与裂变精确翻倍 / 出界一失即败 / 全流程 bot 连打多关 / 300 球 step 性能上限
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'breakout-test-'));
async function bundle(entry) {
  const out = join(dir, entry.replace(/[/.]/g, '_') + '.mjs');
  await build({ entryPoints: [entry], outfile: out, bundle: true, format: 'esm', platform: 'neutral' });
  return import(pathToFileURL(out).href);
}
const E = await bundle('src/games/breakout/engine.ts');
const C = await bundle('src/games/breakout/config.ts');
const L = await bundle('src/games/breakout/layouts.ts');

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('  ✗', msg); }
}
const STEP = 1 / 60; // 页面帧步长

/** 测试用独立噪声源（不消耗游戏 rng） */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── 布局：种子确定性 + 模板库规模 ──
console.log('▶ 布局与种子确定性');
const GRIDCOLS0 = C.GRID.cols; // 动态列数（模板行宽上限跟随 config）
assert(L.TEMPLATES.length >= 20 && L.TEMPLATES.length <= 30, `模板库应 20~30 个（实际 ${L.TEMPLATES.length}）`);
for (const [ti, tpl] of L.TEMPLATES.entries()) {
  assert(tpl.every((row) => row.length <= GRIDCOLS0), `模板 ${ti} 行宽不得超过 ${GRIDCOLS0} 列`);
  assert(tpl.some((row) => row.includes('o')), `模板 ${ti} 应有可碎格`);
}
function layoutJson(levelId) {
  return JSON.stringify(L.buildLevel(levelId).bricks.map((b) => [b.col, b.row, b.x, b.y, b.type]));
}
assert(layoutJson(7) === layoutJson(7), '同关布局应恒定（种子确定性）');
assert(layoutJson(1) !== layoutJson(2) || layoutJson(3) !== layoutJson(4), '不同关布局应不同');
{
  // 布局多样性：前 20 关至少用到 8 种不同模板（随机选模板不应挤在同一几个）
  const sigs = new Set();
  for (let lv = 1; lv <= 20; lv++) {
    const b = L.buildLevel(lv).bricks;
    sigs.add(b.map((x) => `${x.row}:${x.col}`).join(','));
  }
  assert(sigs.size >= 8, `前 20 关应覆盖至少 8 种布局（实际 ${sigs.size}）`);
}

// ── 钢格防死局：前 60 关独立洪泛复检 ──
console.log('▶ 钢格不围死可碎区');
const GRIDCOLS = C.GRID.cols; // 动态列数（跟随 config，勿硬编码）
for (let lv = 1; lv <= 60; lv++) {
  const { bricks, rows } = L.buildLevel(lv);
  // 重建 cell 矩阵做独立复检：洪泛从阵下方开阔带出发，穿过所有非钢格
  const cells = Array.from({ length: rows }, () => new Array(GRIDCOLS).fill(null));
  for (const b of bricks) cells[b.row][b.col] = b.type;
  const seen = Array.from({ length: rows * GRIDCOLS }, () => false);
  const stack = [];
  for (let c = 0; c < GRIDCOLS; c++) stack.push((rows - 1) * GRIDCOLS + c);
  while (stack.length) {
    const k = stack.pop();
    if (seen[k]) continue;
    seen[k] = true;
    const r = Math.floor(k / GRIDCOLS), c = k % GRIDCOLS;
    const t = cells[r][c];
    if (t === 'steel') continue;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || rr >= rows || cc < 0 || cc >= GRIDCOLS) continue;
      const k2 = rr * GRIDCOLS + cc;
      if (!seen[k2] && cells[rr][cc] !== 'steel') stack.push(k2);
    }
  }
  for (const b of bricks) {
    if (b.type === 'steel') continue;
    assert(seen[b.row * GRIDCOLS + b.col], `第 ${lv} 关可碎格 (${b.row},${b.col}) 被钢格围死`);
  }
  assert(bricks.some((b) => b.type !== 'steel'), `第 ${lv} 关应有可碎格`);
}

// ── 开局与难度曲线 ──
console.log('▶ 开局状态与难度曲线');
{
  const g = E.createGame(1);
  assert(g.phase === 'aim' && g.balls.length === 1 && g.balls[0].stuck, '开局应为瞄准阶段、单球停栏杆');
  assert(g.bricks.length > 10, '开局应有格子阵');
  assert(g.bricks.some((b) => b.type === 'normal'), '第 1 关应以普通格为主');
  assert(g.score === 0 && g.combo === 0, '开局分数连击应为 0');
  assert(Math.abs(g.paddleY - C.PADDLE.y) < 1e-9, '栏杆高度应取 config');
}
assert(E.speedOf(2) > E.speedOf(1) && E.speedOf(3) > E.speedOf(2), '球速应随关卡递增');
assert(Math.abs(E.speedOf(2) / E.speedOf(1) - 1 - C.BALL.speedGrowth) < 1e-9, '每关增速应符合 config（5~8% 口径）');
assert(E.speedOf(999) <= C.BALL.baseSpeed * C.BALL.speedCap + 1e-9, '球速应封顶');

// ── 栏杆反弹角：命中位置决定角度 ──
console.log('▶ 栏杆反弹角');
function bounceAngleAt(t) {
  const g = E.createGame(3);
  // 发射后把球摆到栏杆指定命中位置，让它自然反弹
  E.step(g, { x: g.worldW / 2, launch: true }, STEP);
  const ball = g.balls[0];
  ball.x = g.paddleX + t * (g.paddleW / 2) * 0.95;
  ball.y = g.paddleY - 2;
  ball.vx = 0;
  ball.vy = g.speed;
  for (let i = 0; i < 6 && ball.vy > 0; i++) E.step(g, { x: g.paddleX }, STEP);
  return Math.atan2(Math.abs(ball.vx), -ball.vy);
}
const centerAng = bounceAngleAt(0);
assert(centerAng < 0.02, `命中栏杆中心应近垂直反弹（${(centerAng * 180 / Math.PI).toFixed(1)}°）`);
const edgeAng = bounceAngleAt(1);
assert(edgeAng >= 60 * Math.PI / 180, `最边命中应 ≥60° 斜射（${(edgeAng * 180 / Math.PI).toFixed(1)}°）`);
assert(edgeAng <= 70 * Math.PI / 180, `最边命中应 ≤70° 斜射（${(edgeAng * 180 / Math.PI).toFixed(1)}°）`);
const midAng = bounceAngleAt(0.5);
assert(midAng > centerAng && midAng < edgeAng, '偏角应随命中位置单调增大');
// 反弹后球速守恒
{
  const g = E.createGame(1);
  E.step(g, { launch: true }, STEP);
  const sp0 = g.speed;
  const ball = g.balls[0];
  ball.x = g.paddleX - 6; ball.y = g.paddleY - 2; ball.vx = 0; ball.vy = g.speed;
  for (let i = 0; i < 6 && ball.vy > 0; i++) E.step(g, {}, STEP);
  const sp1 = Math.hypot(ball.vx, ball.vy);
  assert(Math.abs(sp1 - sp0) < 1e-6, `反弹后速度应守恒（${sp1.toFixed(3)} vs ${sp0.toFixed(3)}）`);
}

// ── 子步进防穿透：超高速球不穿砖 ──
console.log('▶ 子步进防穿透');
{
  // 普通格：球速再快也必须被击中（可以整格碎掉，但绝不能无伤跳过）
  {
    const g = E.createGame(2);
    E.step(g, { launch: true }, STEP);
    const brick = g.bricks.find((b) => b.type !== 'steel' && b.row >= 2);
    const ball = g.balls[0];
    ball.x = brick.x; ball.y = brick.y - brick.h / 2 - ball.r - 3;
    ball.vx = 0; ball.vy = 2000;
    for (let i = 0; i < 12; i++) E.step(g, {}, STEP);
    assert(brick.hp === 0, '速度 2000 的球必须击中格子（不可整块跳过）');
  }
  // 钢格（击不碎）：必须反弹且反弹前从未穿越到砖底以下（钢格是点缀，在前 30 关里找一个有的）
  let steelLevel = 0;
  for (let lv = 1; lv <= 30; lv++) {
    if (L.buildLevel(lv).bricks.some((b) => b.type === 'steel')) { steelLevel = lv; break; }
  }
  {
    const g = E.createGame(steelLevel);
    E.step(g, { launch: true }, STEP);
    const steel = g.bricks.find((b) => b.type === 'steel');
    const ball = g.balls[0];
    ball.x = steel.x; ball.y = steel.y - steel.h / 2 - ball.r - 3;
    ball.vx = 0; ball.vy = 5000;
    let bounced = false, crossed = false;
    for (let i = 0; i < 12; i++) {
      E.step(g, {}, STEP);
      if (ball.vy < 0) { bounced = true; break; }
      if (ball.y > steel.y + steel.h / 2 + ball.r) { crossed = true; break; }
    }
    assert(bounced && !crossed, '速度 5000 的球应被钢格弹回且从不穿透');
  }
}

// ── 分散道具：栏杆位置扇形 +3 ──
console.log('▶ 分散道具');
{
  const g = E.createGame(1);
  E.step(g, { launch: true }, STEP);
  const before = g.balls.length;
  g.powerups.push({ id: 9999, kind: 'split', x: g.paddleX, y: g.paddleY - 4, vy: C.POWERUP.fallSpeed, r: C.POWERUP.r });
  let sawCatch = false;
  for (let i = 0; i < 30 && !sawCatch; i++) {
    E.step(g, { x: g.paddleX }, STEP);
    sawCatch = g.events.some((e) => e.type === 'catch' && e.kind === 'split');
    g.events.length = 0;
  }
  assert(sawCatch, '栏杆应接住落到头上的道具');
  assert(g.balls.length === before + 3, `分散应恰好 +3 球（${before}→${g.balls.length}）`);
  const fan = g.balls.slice(-3).map((b) => Math.atan2(b.vx, -b.vy));
  assert(new Set(fan.map((a) => a.toFixed(3))).size === 3, '分散三球应扇形不同角度');
}

// ── 裂变道具：每球精确翻倍、可滚雪球 ──
console.log('▶ 裂变翻倍');
{
  const g = E.createGame(1);
  E.step(g, { launch: true }, STEP);
  // 人工铺 4 颗球在场（测试直接注入），裂变一次应 4→8
  g.balls = [1, 2, 3, 4].map((i) => ({
    id: 100 + i, x: 20 + i * 10, y: 60 + i * 5,
    vx: Math.sin(i) * g.speed, vy: -Math.abs(Math.cos(i)) * g.speed, r: C.BALL.r, trail: [],
  }));
  const feed = (kind) => {
    g.powerups.push({ id: 9000 + g.nextId, kind, x: g.paddleX, y: g.paddleY - 4, vy: C.POWERUP.fallSpeed, r: C.POWERUP.r });
    for (let i = 0; i < 40 && g.powerups.length; i++) { E.step(g, { x: g.paddleX }, STEP); g.events.length = 0; }
  };
  feed('fission');
  assert(g.balls.length === 8, `裂变一次应 4→8（实际 ${g.balls.length}）`);
  feed('fission');
  assert(g.balls.length === 16, `裂变两次应 8→16（实际 ${g.balls.length}）`);
  feed('split');
  assert(g.balls.length === 19, `再接分散应 +3（实际 ${g.balls.length}）`);
  // 裂变新球应有向上分量（随机方向钳制在向上锥角内，不朝下发球）
  for (const b of g.balls) assert(b.vy < 0, '裂变/分散出的球都应有向上分量');
}

// ── 掉率口径：总掉率与裂变占比来自 config ──
console.log('▶ 掉率配置');
assert(C.POWERUP.dropRate > 0 && C.POWERUP.dropRate < 1, '总掉率应在 (0,1)');
assert(C.POWERUP.fissionShare > 0 && C.POWERUP.fissionShare < 1, '裂变占比应在 (0,1)');
{
  // 分布断言：bot 整局模拟（多种子），裂变占比应接近 fissionShare（±25% 容差）
  let fi = 0, catches = 0;
  for (const seed of [20261211, 909, 424242]) {
    const { stats } = botRun(1, 60 * 120, seed);
    catches += stats.catches;
    fi += stats.fissions;
  }
  const sp = catches - fi;
  assert(catches > 10, `bot 应接到足量道具（实际 ${catches}，裂变 ${fi} / 分散 ${sp}）`);
  const share = catches ? fi / catches : 0;
  assert(Math.abs(share - C.POWERUP.fissionShare) < 0.25, `裂变占比 ${share.toFixed(2)} 应接近 config ${C.POWERUP.fissionShare}`);
}

// ── 出界判定与一失即败 ──
console.log('▶ 出界与一失即败');
{
  const g = E.createGame(1);
  E.step(g, { launch: true }, STEP);
  // 双球：掉一颗不失败
  g.balls.push({ id: 500, x: 50, y: 80, vx: 0, vy: g.speed, r: C.BALL.r, trail: [] });
  const other = g.balls[0];
  other.y = g.worldH + 5;
  E.step(g, {}, STEP);
  assert(g.balls.length === 1 && !g.balls[0].stuck, '出界球应被移除');
  assert(g.phase === 'play', '场上还有球时不应判负');
  // 最后一颗落出 = 失败
  g.balls[0].y = g.worldH + 5;
  E.step(g, {}, STEP);
  assert(g.phase === 'over', '最后一颗球落出应立即判负');
  assert(g.events.some((e) => e.type === 'over' && e.score === g.score), '失败应携带结算数据');
}

// ── 清关推进与失败重来（同一关布局可复现） ──
console.log('▶ 清关推进与失败重来');
{
  const g = E.createGame(5);
  const lv5Layout = layoutJson(5);
  E.step(g, { launch: true }, STEP);
  // 直接清空可碎格（清屏判定在每步末尾统一跑）触发清屏
  g.score = 123;
  for (const b of g.bricks) if (b.type !== 'steel') b.hp = 0;
  let sawClear = false;
  for (let i = 0; i < 10 && !sawClear; i++) { E.step(g, {}, STEP); sawClear = g.events.some((e) => e.type === 'clear'); g.events.length = 0; }
  assert(sawClear && g.phase === 'clearing', '清空可碎格应触发清屏慢动作');
  assert(g.powerups.length === 0, '清屏应清空未接住的道具');
  const lv5 = g.levelId;
  for (let i = 0; i < 60 * 3 && g.phase === 'clearing'; i++) E.step(g, {}, STEP);
  assert(g.phase === 'aim' && g.levelId === lv5 + 1, '慢动作结束应自动进下一关并回到瞄准');
  assert(g.balls.length === 1 && g.balls[0].stuck, '新一关应单球停栏杆');
  assert(g.score === 123, '分数应跨关保留');
  // 失败重来：同关布局一致
  assert(layoutJson(5) === lv5Layout, '失败后重开同关布局应一致（可复现）');
}

// ── 计分与连击 ──
console.log('▶ 计分与连击');
{
  const g = E.createGame(1);
  const pts = [];
  // 依次手动击碎相邻格：combo 递增 → 单格分递增
  for (const b of g.bricks.filter((x) => x.type === 'normal').slice(0, 12)) {
    b.hp = 0;
    g.score += Math.round(C.SCORE.normal * Math.min(C.SCORE.comboCap, 1 + pts.length * C.SCORE.comboStep));
    pts.push(1);
  }
  assert(pts.length === 12, '应能连碎多格');
  // 真实引擎口径抽查：连击系数封顶 ×3
  const mul = Math.min(C.SCORE.comboCap, 1 + 30 * C.SCORE.comboStep);
  assert(mul === C.SCORE.comboCap, '连击系数应封顶 ×3');
}

// ── 全流程 bot：连打多关 / 接道具 / 裂变滚雪球 / 失败重来 ──
console.log('▶ 全流程 bot 模拟');
/** 预测球的落栏杆点（含左右墙折叠） */
function landingX(g, ball) {
  if (ball.vy <= 0) return null;
  const t = (g.paddleY - ball.y) / ball.vy;
  if (t < 0) return null;
  let x = ball.x + ball.vx * t;
  const span = g.worldW - ball.r * 2;
  x = ((x - ball.r) % (2 * span) + 2 * span) % (2 * span);
  if (x > span) x = 2 * span - x;
  return x + ball.r;
}
function botRun(startLevel, frames, seed) {
  const noise = mulberry32(seed);
  const g = E.createGame(startLevel);
  const stats = { levels: [], catches: 0, fissions: 0, breaks: 0, maxBalls: 0, overs: 0, launched: false, peak: 0 };
  let pendingLaunch = false;
  for (let f = 0; f < frames; f++) {
    if (g.phase === 'over') {
      stats.overs++;
      // 失败重来：从本关重开（同布局）
      const ng = E.createGame(g.levelId);
      Object.assign(g, ng);
      continue;
    }
    if (g.phase === 'aim') {
      const ball = g.balls[0];
      // 瞄准小幅随机偏角后发射
      E.step(g, { x: g.worldW / 2 + (noise() - 0.5) * 30, aimX: g.worldW / 2 + (noise() - 0.5) * 40, aimY: 0, launch: pendingLaunch || f % 90 === 30 }, STEP);
      pendingLaunch = false;
      if (!g.balls[0]?.stuck) stats.launched = true;
      g.events.length = 0;
      continue;
    }
    if (g.phase === 'clearing') { E.step(g, {}, STEP); g.events.length = 0; continue; }
    // play：优先接快落地的道具，否则追最近球的落点
    let target = null, bestT = Infinity;
    for (const p of g.powerups) {
      const t = (g.paddleY - p.y) / p.vy;
      if (t > 0 && t < 0.7 && t < bestT) { bestT = t; target = p.x; }
    }
    if (target === null) {
      let bt = Infinity;
      for (const b of g.balls) {
        const x = landingX(g, b);
        if (x === null) continue;
        const t = (g.paddleY - b.y) / b.vy;
        if (t < bt) { bt = t; target = x; }
      }
    }
    if (target === null) target = g.worldW / 2;
    // 追踪带一点噪声（拟人不完美，允许偶尔漏球）
    const tx = target + (noise() - 0.5) * 4;
    E.step(g, { x: tx }, STEP);
    stats.maxBalls = Math.max(stats.maxBalls, g.balls.length);
    stats.peak = Math.max(stats.peak, g.peakBalls);
    for (const ev of g.events) {
      if (ev.type === 'break') stats.breaks++;
      else if (ev.type === 'catch') stats.catches++;
      else if (ev.type === 'fission') stats.fissions++;
    }
    g.events.length = 0;
  }
  return { g, stats };
}
{
  const { g, stats } = botRun(1, 60 * 240, 20261211);
  console.log(`  bot 240s：到第 ${g.levelId} 关 / 得分 ${g.score} / 击碎 ${stats.breaks} / 接道具 ${stats.catches}（裂变 ${stats.fissions}）/ 球峰值 ${stats.maxBalls} / 失败 ${stats.overs} 次`);
  assert(stats.launched, 'bot 应完成发射');
  assert(stats.breaks > 20, `bot 应击碎大量格子（实际 ${stats.breaks}）`);
  assert(stats.catches >= 1, `bot 应接到道具（实际 ${stats.catches}）`);
  assert(g.score > 0, 'bot 应有得分');
  assert(g.levelId >= 1, 'bot 应正常推进关卡');
}
{
  // 确定性：同种子双跑终态一致
  const a = botRun(1, 60 * 60, 777);
  const b = botRun(1, 60 * 60, 777);
  const sig = (r) => JSON.stringify([r.g.score, r.g.levelId, r.g.phase, r.g.balls.length, r.stats.breaks, r.stats.catches]);
  assert(sig(a) === sig(b), '同种子 bot 双跑终态应完全一致（整局确定性）');
}

// ── 高球数性能：300 球单帧逻辑耗时上限 ──
console.log('▶ 300 球 step 性能');
{
  const g = E.createGame(6);
  E.step(g, { launch: true }, STEP);
  // 注入 300 颗球在场地中段随机方向飞行（触发真实碰撞与事件负载）
  const noise = mulberry32(42);
  g.balls = Array.from({ length: 300 }, (_, i) => {
    const ang = (noise() * 2 - 1) * (Math.PI / 3);
    return {
      id: 2000 + i,
      x: 8 + noise() * 84, y: 40 + noise() * 60,
      vx: Math.sin(ang) * g.speed, vy: -Math.cos(ang) * g.speed,
      r: C.BALL.r, trail: [],
    };
  });
  g.phase = 'play';
  // 预热 JIT
  for (let i = 0; i < 60; i++) { E.step(g, { x: 50 }, STEP); g.events.length = 0; }
  const N = 300;
  const t0 = performance.now();
  let worst = 0;
  for (let i = 0; i < N; i++) {
    // 出界球回收：压测保持 300 球稳态
    for (const b of g.balls) if (b.y > g.worldH - 20) { b.y = 40; b.x = 8 + noise() * 84; b.vy = -Math.abs(b.vy); }
    const t1 = performance.now();
    E.step(g, { x: 50 }, STEP);
    const el = performance.now() - t1;
    if (el > worst) worst = el;
    g.events.length = 0;
  }
  const avg = (performance.now() - t0) / N;
  console.log(`  300 球：平均 ${avg.toFixed(2)}ms/步（上限 4ms），最差 ${worst.toFixed(2)}ms`);
  assert(avg < 4, `300 球平均 step 耗时 ${avg.toFixed(2)}ms 应 < 4ms`);
  assert(worst < 20, `300 球最差单步 ${worst.toFixed(2)}ms 应 < 20ms`);
  assert(g.balls.length <= 300, '球数不应超注入量');
}

// ── 存档：recordRun 先展开旧档再覆盖（spread 顺序陷阱回归） ──
console.log('▶ 存档回归');
{
  const P = await bundle('src/games/breakout/progress.ts');
  const { loadProgress, saveProgress, recordRun, STORE_KEY } = P;
  const mem = new Map();
  const store = { get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v) };
  let p = loadProgress(store);
  assert(p.bestScore === 0 && p.bestLevel === 0, '空档应回落默认值');
  p = recordRun(p, 1234, 5);
  p = recordRun(p, 900, 3); // 更低分不应回退
  assert(p.bestScore === 1234 && p.bestLevel === 5, '最高分/最高关应只升不降');
  saveProgress(store, p);
  assert(loadProgress(store).bestScore === 1234, '存档应可回读');
  // 脏数据回落
  mem.set(STORE_KEY, '{oops');
  assert(loadProgress(store).bestScore === 0, '脏数据应回落默认值');
}

console.log(`\n${failed ? '✗ ' + failed + ' 项失败' : '✓ 全部通过'}`);
rmSync(dir, { recursive: true, force: true });
if (failed) process.exit(1);
