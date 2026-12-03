// 跳格子 · 核心引擎：状态机 + 3D 抛物线 + 无尽块生成 + 圆形落点判定
// 纯逻辑零 DOM/BOM：渲染层只调 startCharge/release/tick 并消费事件
// 与微信跳一跳一致的判定口径：起跳方向 = 当前块中心指向下一块中心，
// 落点距下一块中心水平距离 ≤ 块半径即落地，≤ perfectR 为 PERFECT 连击

import { CONFIG as C } from './config';
import type { GameEvent, GameState, Tile } from './types';

// ---------- 工具 ----------

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 分数 → 难度进度 t∈[0,1]：前 60 分把间距拉满、块面收窄 */
const difficulty = (score: number) => clamp(score / 60, 0, 1);

/** 蓄力秒数 → 蓄力比例 p∈[0,1]，按满封顶 */
export const chargePower = (holdSec: number): number => clamp(holdSec / C.maxCharge, 0, 1);

/** 蓄力比例 → 跳距（水平位移） */
export const jumpLength = (p: number): number => C.minJump + p * (C.maxJump - C.minJump);

/** 跳距 → 所需蓄力秒数（测试/辅助瞄准用，玩法内不依赖） */
export const chargeForDistance = (d: number): number =>
  clamp((d - C.minJump) / (C.maxJump - C.minJump), 0, 1) * C.maxCharge;

// ---------- 无尽块生成 ----------

/** 推进一步伪随机流并返回 [0,1)，不依赖外部对象（存档只存 rngState 一个数） */
function randOf(s: GameState): number {
  let x = s.rngState;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rngState = x >>> 0 || 0x9e3779b9;
  return s.rngState / 0x100000000;
}

/** 按难度生成下一块：中心距沿当前方向、半径收窄、高度随机步进 */
function nextTile(prev: Tile, score: number, dirX: number, dirZ: number, rand: () => number): Tile {
  const t = difficulty(score);
  const r = lerp(C.r0, C.r1, t);
  const gap = lerp(C.gap0, C.gap1, t) * (0.85 + rand() * 0.3);
  const h = clamp(prev.h + (rand() * 2 - 1) * C.hStep, C.hMin, C.hMax);
  const d = prev.r + gap + r; // 中心距 = 半径 + 空隙 + 半径
  return {
    cx: prev.cx + dirX * d,
    cz: prev.cz + dirZ * d,
    r,
    h,
    hue: rand(),
    shape: rand() < 0.5 ? 'box' : 'cyl',
  };
}

/** 保证前方始终有两块待跳的块 */
function ensureAhead(s: GameState): void {
  while (s.tiles.length <= s.idx + 2) {
    s.tiles.push(nextTile(s.tiles[s.tiles.length - 1]!, s.score, s.dirX, s.dirZ, () => randOf(s)));
  }
}

/** 裁掉身后多余块，防止数组无限增长（只在落地后调） */
function pruneBehind(s: GameState): void {
  if (s.idx < 3) return;
  const cut = s.idx - 1; // 身后只留一块，看得见来路
  s.tiles.splice(0, cut);
  s.idx -= cut;
}

// ---------- 状态生命周期 ----------

/** 开局：返回初始状态；种子相同则块序列完全相同 */
export function createState(seed: number): GameState {
  const s: GameState = {
    rngState: (seed >>> 0) || 0x9e3779b9,
    tiles: [{ cx: 0, cz: 0, r: C.startR, h: C.startH, hue: 0.55, shape: 'cyl' }],
    idx: 0,
    phase: 'ready',
    chargeTime: 0,
    px: 0,
    py: C.startH,
    pz: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    dirX: 1,
    dirZ: 0,
    target: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    deathCause: null,
    pendingCause: null,
  };
  ensureAhead(s);
  return s;
}

/** 开始蓄力（ready 时有效） */
export function startCharge(s: GameState): GameEvent[] {
  if (s.phase !== 'ready') return [];
  s.phase = 'charging';
  s.chargeTime = 0;
  return [];
}

/** 松手起跳（charging 时有效）：锁定目标块，沿"当前块中心→目标块中心"方向配平抛物线 */
export function release(s: GameState): GameEvent[] {
  if (s.phase !== 'charging') return [];
  const p = chargePower(s.chargeTime);
  const len = jumpLength(p);
  const T = C.flightBase + C.flightSpan * p;
  s.target = s.idx + 1;
  const tgt = s.tiles[s.target]!;
  // 起跳方向 = 目标块中心 − 玩家落点（水平归一化；原版口径：人从落点起跳，不回中）
  const dx = tgt.cx - s.px;
  const dz = tgt.cz - s.pz;
  const dist = Math.hypot(dx, dz) || 1;
  s.vx = (dx / dist) * (len / T);
  s.vz = (dz / dist) * (len / T);
  // 让抛物线恰好在 T 秒后到达目标块顶高度：vy*T - g*T²/2 = Δh
  const dh = tgt.h - s.py;
  s.vy = dh / T + (C.gravity * T) / 2;
  s.phase = 'flying';
  return ['jump'];
}

/**
 * 推进一帧（秒）。返回本帧产生的事件；死亡为终态，不再推进。
 * 飞行中脱靶不立即判死：先转 falling 播坠落演出（物理继续），摔到地面定格才终态。
 */
export function tick(s: GameState, dt: number): GameEvent[] {
  if (s.phase === 'charging') {
    s.chargeTime += dt;
    return [];
  }
  if (s.phase === 'falling') {
    // 坠落演出：惯性水平漂移 + 重力加速下掉，与沿途块体做碰撞（顶面可摔上、侧壁贴壁滑落），
    // 摔到地面（y=0）定格判死。碰撞口径 = 胶囊身体（半径 fallBodyR）与块缘圆的水平重叠
    s.vy -= C.gravity * dt;
    s.px += s.vx * dt;
    const prevY = s.py;
    s.py += s.vy * dt;
    s.pz += s.vz * dt;

    const near = [s.tiles[s.idx], s.tiles[s.idx + 1], s.tiles[s.idx + 2]];
    for (const t of near) {
      if (!t) continue;
      // 只碰脚底低于块顶的块体（人还在块体上方时无侧壁可言）
      if (s.py >= t.h) continue;
      const dx = s.px - t.cx;
      const dz = s.pz - t.cz;
      const dist = Math.hypot(dx, dz);
      const overlap = t.r + C.fallBodyR - dist; // >0 = 身体与块缘水平重叠
      if (overlap <= 0) continue;
      if (dist < t.r && prevY >= t.h && s.py <= t.h && s.vy < 0) {
        // 中心在块缘内且本帧下坠穿顶：摔在块顶定格
        s.py = t.h;
        s.vx = 0;
        s.vz = 0;
        s.phase = 'dead';
        s.deathCause = s.pendingCause;
        s.pendingCause = null;
        return ['death'];
      }
      // 侧壁碰撞：身体推到贴壁位置（中心距块心 r + fallBodyR），撞壁失速贴壁直落
      if (dist > 0.001) {
        s.px = t.cx + (dx / dist) * (t.r + C.fallBodyR);
        s.pz = t.cz + (dz / dist) * (t.r + C.fallBodyR);
      } else {
        s.px = t.cx + t.r + C.fallBodyR; // 正中心极罕见，任意方向推出
      }
      s.vx = 0;
      s.vz = 0;
    }
    if (s.py <= 0) {
      s.py = 0; // 落地定格：小黑人摔在地上，不再掉穿消失
      s.phase = 'dead';
      s.deathCause = s.pendingCause;
      s.pendingCause = null;
      return ['death'];
    }
    return [];
  }
  if (s.phase !== 'flying') return [];

  const prevY = s.py;
  const prevX = s.px;
  const prevZ = s.pz;
  // 半隐式欧拉：先更新速度再更新位置，重力下抛物线不发散
  s.vy -= C.gravity * dt;
  s.px += s.vx * dt;
  s.py += s.vy * dt;
  s.pz += s.vz * dt;

  const tgt = s.tiles[s.target]!;

  // 下降段穿过目标块顶面高度：在穿越时刻做线性插值取水平落点，高速帧也不冤判
  if (s.vy < 0 && prevY > tgt.h && s.py <= tgt.h) {
    const frac = (prevY - tgt.h) / (prevY - s.py);
    const lx = prevX + (s.px - prevX) * frac;
    const lz = prevZ + (s.pz - prevZ) * frac;
    // 圆形判定：距块中心水平距离
    const off = Math.hypot(lx - tgt.cx, lz - tgt.cz);
    if (off <= tgt.r) {
      return landOn(s, lx, lz, off);
    }
    // 脱靶：不立即判死，先进入坠落（死因暂存，掉穿死亡线再终态）
    const along = (lx - tgt.cx) * s.vx + (lz - tgt.cz) * s.vz;
    const speed = Math.hypot(s.vx, s.vz) || 1;
    s.phase = 'falling';
    s.pendingCause = along / speed < -tgt.r ? 'short' : along / speed > tgt.r ? 'overshoot' : 'side';
    return ['fall'];
  }

  // 坠落兜底：飞行中 py 已在地面下（几乎不可能，防漏），直接落定判死
  if (s.py < 0) {
    const tgt2 = s.tiles[s.target]!;
    const along = (s.px - tgt2.cx) * s.vx + (s.pz - tgt2.cz) * s.vz;
    const speed = Math.hypot(s.vx, s.vz) || 1;
    s.py = 0;
    s.phase = 'dead';
    s.deathCause = along / speed < 0 ? 'short' : 'overshoot';
    return ['death'];
  }
  return [];
}

/** 落地：吸附落点、计分（中心连击翻倍）、转向、推进无尽生成 */
function landOn(s: GameState, x: number, z: number, off: number): GameEvent[] {
  const tgt = s.tiles[s.target]!;
  s.px = x;
  s.pz = z;
  s.py = tgt.h;
  s.idx = s.target;
  s.phase = 'ready';
  s.vx = 0;
  s.vy = 0;
  s.vz = 0;

  const events: GameEvent[] = [];
  if (off <= C.perfectR) {
    s.combo += 1;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    s.score += 2 ** Math.min(s.combo, C.centerCap);
    events.push('center');
  } else {
    s.combo = 0;
    s.score += 1;
    events.push('land');
  }

  // 路径偶发 90° 转向（左右随机），事件通知渲染层转相机
  if (randOf(s) < C.turnChance) {
    const left = randOf(s) < 0.5;
    // 轴向向量旋转 90°：(x,z) → (z,-x) 右转 / (-z,x) 左转
    const nx = left ? -s.dirZ : s.dirZ;
    const nz = left ? s.dirX : -s.dirX;
    s.dirX = nx;
    s.dirZ = nz;
    events.push('turn');
  }

  ensureAhead(s);
  pruneBehind(s);
  return events;
}
