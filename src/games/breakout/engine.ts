// 打格子 · 核心引擎：固定步长物理 + 空间网格索引 + 子步进防穿透
// 纯逻辑零 DOM/BOM；状态原地推进不复制（数百球时无 GC 抖动）；渲染层只消费事件与只读状态
//
// 核心口径（用户拍板）：
// - 栏杆反弹角由命中位置决定：中心垂直向上，最边约 65° 斜射，接球位置是核心操作技巧
// - 最后一颗球落出屏幕即失败（一失即败）；场上还有其他球时个别掉落不惩罚
// - 裂变道具让每颗球额外随机弹 1 颗（球数翻倍，无上限滚雪球）；随机方向取向上锥形，避免朝下发球秒丢

import { BALL, CLEAR, GRID, PADDLE, PHYS, POWERUP, SCORE, AIM, TRAIL_POINTS } from './config';
import { WORLD_OFFSET_X, buildLevel } from './layouts';
import { gameplaySeed } from './rng';
import type { Ball, Brick, GameState, Input, PowerUp, PowerKind } from './types';

/** 世界宽高（ layouts 里砖块坐标依赖同一约定，这里复用常量定义） */
const WORLD_W = 100;
const WORLD_H = 140;

const FLASH_T = 0.09; // 受击闪白一帧的时长（秒）
const SHAKE_T = 0.18; // 受击缩放抖动时长（秒）

/** 玩法随机：mulberry32 内联推进，状态存 GameState 可序列化 */
function gnext(s: GameState): number {
  let t = (s.rngState + 0x6d2b79f5) | 0;
  s.rngState = t;
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
}

/** 本关球速：起始 46，每关 +6.5%，封顶 2.4 倍 */
export function speedOf(levelId: number): number {
  return BALL.baseSpeed * Math.min(BALL.speedCap, 1 + BALL.speedGrowth * (levelId - 1));
}

/** 重建空间网格索引：cellKey = row * cols + col → brick 下标数组（查询 O(1)） */
function rebuildGrid(s: GameState): void {
  s.grid.clear();
  for (let i = 0; i < s.bricks.length; i++) {
    const b = s.bricks[i]!;
    if (b.hp <= 0) continue;
    addBrickToGrid(s, i);
  }
}

function addBrickToGrid(s: GameState, idx: number): void {
  const b = s.bricks[idx]!;
  const c0 = Math.max(0, b.col);
  const c1 = Math.min(s.cols - 1, b.col);
  const r0 = Math.max(0, b.row);
  const r1 = Math.min(s.rows - 1, b.row);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const key = r * s.cols + c;
      let arr = s.grid.get(key);
      if (!arr) { arr = []; s.grid.set(key, arr); }
      arr.push(idx);
    }
  }
}

/** 新关状态装配：build 布局 + 重置球（aim 阶段单球停栏杆）；score/combo 跨关保留 */
function setupLevel(s: GameState, levelId: number): void {
  const data = buildLevel(levelId);
  s.levelId = levelId;
  s.bricks = data.bricks;
  s.rows = data.rows;
  s.speed = speedOf(levelId);
  s.powerups = [];
  s.combo = 0;
  s.levelTime = 0;
  s.clearT = 0;
  s.acc = 0;
  s.phase = 'aim';
  s.aimAngle = 0;
  s.balls = [];
  s.grid.clear();
  rebuildGrid(s);
  spawnStuckBall(s);
}

/** 生成一颗停在栏杆上的待发射球 */
function spawnStuckBall(s: GameState): Ball {
  const b: Ball = {
    id: s.nextId++,
    x: s.paddleX,
    y: s.paddleY - s.paddleH / 2 - BALL.r - 0.2,
    vx: 0,
    vy: 0,
    r: BALL.r,
    trail: [],
    stuck: true,
  };
  s.balls.push(b);
  return b;
}

/** 创建第 levelId 关的全新对局 */
export function createGame(levelId: number): GameState {
  const lv = Math.max(1, Math.floor(levelId) || 1);
  const s: GameState = {
    levelId: lv,
    phase: 'aim',
    worldW: WORLD_W,
    worldH: WORLD_H,
    paddleX: WORLD_W / 2,
    paddleY: PADDLE.y,
    paddleW: PADDLE.w,
    paddleH: PADDLE.h,
    aimAngle: 0,
    balls: [],
    bricks: [],
    powerups: [],
    grid: new Map(),
    cols: GRID.cols,
    rows: 0,
    cellW: GRID.cellW,
    cellH: GRID.cellH,
    gridTop: GRID.top,
    score: 0,
    combo: 0,
    peakBalls: 1,
    levelTime: 0,
    clearT: 0,
    speed: speedOf(lv),
    acc: 0,
    rngState: gameplaySeed(lv),
    events: [],
    nextId: 1,
  };
  setupLevel(s, lv);
  return s;
}

/** 圆与矩形相交测试（矩形中心 b.x/b.y，尺寸 w/h） */
function circleRect(bx: number, by: number, r: number, x: number, y: number, w: number, h: number): boolean {
  const dx = Math.abs(bx - x) - w / 2;
  const dy = Math.abs(by - y) - h / 2;
  if (dx > r || dy > r) return false;
  if (dx <= 0 || dy <= 0) return true;
  return dx * dx + dy * dy < r * r;
}

/** 反射球速度（只在朝向面运动时反射，避免二次翻转） */
function reflect(ball: Ball, nx: number, ny: number): void {
  const d = ball.vx * nx + ball.vy * ny;
  if (d < 0) {
    ball.vx -= 2 * d * nx;
    ball.vy -= 2 * d * ny;
  }
}

/** 可能掉落道具（掉率与种类占比走 config，首版两种、架构留口子） */
function maybeDrop(s: GameState, x: number, y: number): void {
  if (gnext(s) >= POWERUP.dropRate) return;
  const kind: PowerKind = gnext(s) < POWERUP.fissionShare ? 'fission' : 'split';
  const p: PowerUp = { id: s.nextId++, kind, x, y, vy: POWERUP.fallSpeed, r: POWERUP.r };
  s.powerups.push(p);
}

/** 栏杆反弹：命中位置 → 偏角（中心垂直、越边越斜），连击清零 */
function bouncePaddle(s: GameState, ball: Ball): void {
  const t = Math.max(-1, Math.min(1, (ball.x - s.paddleX) / (s.paddleW / 2)));
  const ang = t * PADDLE.maxDeflect;
  ball.vx = Math.sin(ang) * s.speed;
  ball.vy = -Math.cos(ang) * s.speed;
  ball.y = s.paddleY - s.paddleH / 2 - ball.r - 0.01;
  s.combo = 0;
  s.events.push({ type: 'paddle', x: s.paddleX });
}

/** 球-格碰撞（含反弹与伤害），返回是否发生碰撞 */
function collideBrick(s: GameState, ball: Ball, b: Brick): boolean {
  if (b.hp <= 0) return false;
  if (!circleRect(ball.x, ball.y, ball.r, b.x, b.y, b.w, b.h)) return false;

  // 求反射法线：圆心在矩形外的最近点方向；圆心在矩形内取最小穿透轴
  const hw = b.w / 2, hh = b.h / 2;
  const dx = ball.x - b.x, dy = ball.y - b.y;
  let nx: number, ny: number;
  if (Math.abs(dx) > hw || Math.abs(dy) > hh) {
    // 圆心在矩形外：最近点法线
    const cx = Math.max(b.x - hw, Math.min(ball.x, b.x + hw));
    const cy = Math.max(b.y - hh, Math.min(ball.y, b.y + hh));
    let ndx = ball.x - cx, ndy = ball.y - cy;
    const len = Math.hypot(ndx, ndy);
    if (len < 1e-6) { ndx = ball.vx; ndy = ball.vy; }
    const l2 = Math.hypot(ndx, ndy) || 1;
    nx = ndx / l2; ny = ndy / l2;
  } else {
    // 圆心在矩形内：最小穿透轴推出
    const px = hw - Math.abs(dx), py = hh - Math.abs(dy);
    if (px < py) { nx = dx >= 0 ? 1 : -1; ny = 0; } else { nx = 0; ny = dy >= 0 ? 1 : -1; }
  }
  reflect(ball, nx, ny);
  // 位置修正防连帧粘连
  const push = ball.r + 0.02;
  ball.x += nx * push;
  ball.y += ny * push;

  // 伤害结算
  b.flashT = FLASH_T;
  b.shakeT = SHAKE_T;
  if (b.type === 'steel') {
    s.events.push({ type: 'hit', x: b.x, y: b.y, kind: 'steel' });
    return true;
  }
  b.hp--;
  if (b.hp <= 0) {
    // 击碎：计分（连击系数）+ 掉落判定
    const base = b.type === 'hard' ? SCORE.hard : SCORE.normal;
    s.combo++;
    const mul = Math.min(SCORE.comboCap, 1 + s.combo * SCORE.comboStep);
    const points = Math.round(base * mul);
    s.score += points;
    s.events.push({ type: 'break', x: b.x, y: b.y, brick: b.type === 'hard' ? 'hard' : 'normal', points, combo: s.combo });
    maybeDrop(s, b.x, b.y);
  } else {
    // 硬格挨 1 次：裂纹态保持到碎掉（普通格 hp=1 不会走到这）
    b.cracked = true;
    s.events.push({ type: 'crack', x: b.x, y: b.y });
  }
  return true;
}

/** 清空所有可碎格 → 过关：进清屏慢动作，钢格不算 */
function checkClear(s: GameState): void {
  for (const b of s.bricks) {
    if (b.hp > 0 && b.type !== 'steel') return;
  }
  s.phase = 'clearing';
  s.clearT = CLEAR.duration;
  s.powerups = [];
  s.events.push({ type: 'clear', levelId: s.levelId });
}

/** 道具生效：分散 = 栏杆位置扇形 +3 球；裂变 = 每球额外弹 1 颗（数量精确翻倍） */
function applyPowerup(s: GameState, kind: PowerKind): void {
  if (kind === 'split') {
    const ox = s.paddleX;
    const oy = s.paddleY - s.paddleH / 2 - BALL.r - 0.4;
    for (let i = -1; i <= 1; i++) {
      const ang = i * (AIM.fanSpread / 2);
      s.balls.push({
        id: s.nextId++,
        x: ox,
        y: oy,
        vx: Math.sin(ang) * s.speed,
        vy: -Math.cos(ang) * s.speed,
        r: BALL.r,
        trail: [],
      });
    }
    s.events.push({ type: 'split', count: 3 });
  } else {
    // 裂变：对场上每颗球额外随机弹 1 颗（快照遍历，新球不再裂变）
    const snapshot = s.balls.slice();
    for (const b of snapshot) {
      const ang = (gnext(s) * 2 - 1) * AIM.maxAngle;
      s.balls.push({
        id: s.nextId++,
        x: b.x,
        y: b.y,
        vx: Math.sin(ang) * s.speed,
        vy: -Math.cos(ang) * s.speed,
        r: BALL.r,
        trail: [],
      });
    }
    s.events.push({ type: 'fission', count: snapshot.length });
  }
  if (s.balls.length > s.peakBalls) s.peakBalls = s.balls.length;
}

/** 调试/作弊接口：立即生成道具并生效（栏杆位置），无需掉落待接
 *  仅在 play 阶段可触发（aim/clearing/over 阶段调用无效） */
export function spawnPowerupNow(s: GameState, kind: PowerKind): void {
  if (s.phase !== 'play') return;
  s.events.push({ type: 'catch', kind, x: s.paddleX, y: s.paddleY });
  applyPowerup(s, kind);
}

/** 单颗球的一个子步进：移动 + 碰墙/格/栏杆 + 出界判定（返回 true 表示落出屏幕） */
function substepBall(s: GameState, ball: Ball, h: number): boolean {
  ball.x += ball.vx * h;
  ball.y += ball.vy * h;

  // 墙：左右上反弹
  if (ball.x - ball.r < 0) { ball.x = ball.r; ball.vx = Math.abs(ball.vx); }
  else if (ball.x + ball.r > s.worldW) { ball.x = s.worldW - ball.r; ball.vx = -Math.abs(ball.vx); }
  if (ball.y - ball.r < 0) { ball.y = ball.r; ball.vy = Math.abs(ball.vy); }

  // 格子：空间网格查询命中格所在 cell 的 3×3 邻域（球半径小于 cell，保守覆盖）
  const cMin = Math.max(0, Math.floor((ball.x - ball.r - WORLD_OFFSET_X) / s.cellW));
  const cMax = Math.min(s.cols - 1, Math.floor((ball.x + ball.r - WORLD_OFFSET_X) / s.cellW));
  const rMin = Math.max(0, Math.floor((ball.y - ball.r - s.gridTop) / s.cellH));
  const rMax = Math.floor((ball.y + ball.r - s.gridTop) / s.cellH);
  for (let r = rMin; r <= rMax; r++) {
    for (let c = cMin; c <= cMax; c++) {
      const arr = s.grid.get(r * s.cols + c);
      if (!arr) continue;
      for (let i = 0; i < arr.length; i++) {
        const b = s.bricks[arr[i]!]!;
        if (b.hp <= 0) continue;
        collideBrick(s, ball, b);
      }
    }
  }

  // 栏杆：仅下行时反弹（上行穿过会二次触发）
  if (ball.vy > 0 && circleRect(ball.x, ball.y, ball.r, s.paddleX, s.paddleY, s.paddleW, s.paddleH)) {
    bouncePaddle(s, ball);
  }

  // 尾迹：环形记录最近若干点（渲染层画发光拖尾）
  ball.trail.push(ball.x, ball.y);
  if (ball.trail.length > TRAIL_POINTS * 2) ball.trail.splice(0, ball.trail.length - TRAIL_POINTS * 2);

  // 出界：落出屏幕即移除（最后一颗 = 失败，在 step 层判定）
  return ball.y - ball.r > s.worldH + 2;
}
/** 单个固定步长：全部球各推进一个物理步 */
function physicsStep(s: GameState): void {
  const lost: Ball[] = [];
  for (const ball of s.balls) {
    if (ball.stuck) continue;
    // 子步进防穿透：按球实际速度细分，单步位移不超过 maxSubstepDist（高速球/测试注入大速度都防穿）
    const travel = Math.hypot(ball.vx, ball.vy) * PHYS.step;
    const n = Math.max(1, Math.ceil(travel / PHYS.maxSubstepDist));
    const h = PHYS.step / n;
    for (let i = 0; i < n; i++) {
      if (substepBall(s, ball, h)) { lost.push(ball); break; }
    }
  }
  if (lost.length) {
    s.balls = s.balls.filter((b) => !lost.includes(b));
  }

  // 道具下落 + 栏杆接取
  if (s.powerups.length) {
    const kept: PowerUp[] = [];
    for (const p of s.powerups) {
      p.y += p.vy * PHYS.step;
      if (p.y - p.r > s.worldH + 4) continue; // 落出屏幕消失
      if (circleRect(p.x, p.y, p.r, s.paddleX, s.paddleY, s.paddleW, s.paddleH)) {
        s.events.push({ type: 'catch', kind: p.kind, x: p.x, y: p.y });
        applyPowerup(s, p.kind);
        continue;
      }
      kept.push(p);
    }
    s.powerups = kept;
  }

  // 受击反馈计时衰减
  for (const b of s.bricks) {
    if (b.flashT > 0) b.flashT = Math.max(0, b.flashT - PHYS.step);
    if (b.shakeT > 0) b.shakeT = Math.max(0, b.shakeT - PHYS.step);
  }

  if (s.balls.length > s.peakBalls) s.peakBalls = s.balls.length;

  // 清屏判定：可碎格清空即过关（每步末尾统一判定，不依赖单次击打入口）
  if (s.phase === 'play') checkClear(s);
}

/** 推进一帧（帧率无关：内部按固定步长累积；clearing 阶段物理慢动作） */
export function step(s: GameState, input: Input, dt: number): void {
  if (s.phase === 'over') return;

  if (s.phase === 'aim') {
    s.levelTime += dt;
    // 发射前（球停栏杆上）：拖动控制发射角度，不动栏杆（口径修正）
    const b = s.balls[0];
    if (b && b.stuck) {
      // 瞄准：指针相对球的方位角即发射方向（钳制在向上锥角 ±AIM.maxAngle 内，不允许朝下）
      if (input.aimX != null && input.aimY != null) {
        const dx = input.aimX - b.x;
        const dy = input.aimY - b.y;
        if (dx !== 0 || dy < 0) s.aimAngle = clampAim(Math.atan2(dx, -dy));
      }
      // 松手/点击按当前瞄准角度发射
      if (input.launch) {
        b.stuck = false;
        b.vx = Math.sin(s.aimAngle) * s.speed;
        b.vy = -Math.cos(s.aimAngle) * s.speed;
        b.trail.length = 0;
        s.phase = 'play';
        s.events.push({ type: 'launch' });
      }
    }
    return;
  }

  // 发射后（play/clearing）：拖动才移动栏杆
  if (input.x != null) {
    const half = s.paddleW / 2;
    s.paddleX = Math.max(half, Math.min(s.worldW - half, input.x));
  }

  if (s.phase === 'clearing') {
    s.clearT -= dt;
    // 慢动作里球继续弹（无格可碎、不判失败），到点直接进下一关
    const scaled = dt * CLEAR.slowScale;
    s.acc += scaled;
    while (s.acc >= PHYS.step) { s.acc -= PHYS.step; physicsStep(s); }
    if (s.clearT <= 0) setupLevel(s, s.levelId + 1);
    return;
  }

  // play：固定步长推进（帧率无关）；同帧内可能清屏转 clearing，循环随相位终止
  s.levelTime += dt;
  s.acc += dt;
  while (s.acc >= PHYS.step && s.phase === 'play') {
    s.acc -= PHYS.step;
    physicsStep(s);
    if (s.balls.length === 0) {
      // 一失即败：最后一颗球落出屏幕（清屏瞬间球掉光不算失败，clearing 已接管）
      s.phase = 'over';
      s.events.push({ type: 'over', score: s.score, levelId: s.levelId, levelTime: s.levelTime, peakBalls: s.peakBalls });
      break;
    }
  }
}

function clampAim(a: number): number {
  return Math.max(-AIM.maxAngle, Math.min(AIM.maxAngle, a));
}

/** 测试与调试辅助：当前可碎格剩余数（钢格不算） */
export function breakablesLeft(s: GameState): number {
  let n = 0;
  for (const b of s.bricks) if (b.hp > 0 && b.type !== 'steel') n++;
  return n;
}
