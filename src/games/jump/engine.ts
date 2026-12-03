// 跳格子 · 核心引擎：状态机 + 物理 + 无尽格子生成 + 落点判定
// 纯逻辑零 DOM/BOM：渲染层只调 startCharge/release/tick 并消费事件
// 判定规则（经典跳一跳口径）：只认"下一块格子"——下降穿过目标格顶平面时，
// 横向落点在格内即落地，否则死亡；跳过头越过目标格不算落点，必死

import { CONFIG as C } from './config';
import type { DeathCause, GameEvent, GameState, Tile } from './types';

// ---------- 工具 ----------

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 分数 → 难度进度 t∈[0,1]：前 60 分把间距拉满、格宽收窄 */
const difficulty = (score: number) => clamp(score / 60, 0, 1);

/** 蓄力秒数 → 蓄力比例 p∈[0,1]，按满封顶 */
export const chargePower = (holdSec: number): number => clamp(holdSec / C.maxCharge, 0, 1);

/** 蓄力比例 → 跳距 */
export const jumpLength = (p: number): number => C.minJump + p * (C.maxJump - C.minJump);

/** 跳距 → 所需蓄力秒数（测试/辅助瞄准用，玩法内不依赖） */
export const chargeForDistance = (d: number): number =>
  clamp((d - C.minJump) / (C.maxJump - C.minJump), 0, 1) * C.maxCharge;

// ---------- 无尽格子生成 ----------

/** 按难度生成下一块格子：间距渐远、宽度渐窄、高度随机步进 */
function nextTile(prev: Tile, score: number, rand: () => number): Tile {
  const t = difficulty(score);
  const w = lerp(C.wide0, C.wide1, t);
  const gap = lerp(C.gap0, C.gap1, t);
  const top = clamp(prev.top + (rand() * 2 - 1) * C.step, 0, C.topMax);
  return { x: prev.x + prev.w + gap, w, top };
}

/** 推进伪随机流并保证前方始终有两块待跳的格子 */
function ensureAhead(s: GameState): void {
  const rand = () => {
    // xorshift32 内联（与 rng.ts 同算法，避免为热路径留对象引用进存档）
    let x = s.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    s.rngState = x >>> 0 || 0x9e3779b9;
    return s.rngState / 0x100000000;
  };
  while (s.tiles.length <= s.idx + 2) {
    s.tiles.push(nextTile(s.tiles[s.tiles.length - 1]!, s.score, rand));
  }
}

/** 裁掉身后多余格子，防止数组无限增长（只在 ready 阶段落地后调） */
function pruneBehind(s: GameState): void {
  if (s.idx < 3) return;
  const cut = s.idx - 1; // 身后只留一块，看得见来路
  s.tiles.splice(0, cut);
  s.idx -= cut;
}

// ---------- 状态生命周期 ----------

/** 开局：返回初始状态；种子相同则格子序列完全相同 */
export function createState(seed: number): GameState {
  const s: GameState = {
    rngState: (seed >>> 0) || 0x9e3779b9,
    tiles: [{ x: 0, w: C.startTileW, top: C.startTileTop }],
    idx: 0,
    phase: 'ready',
    chargeTime: 0,
    px: C.startTileW / 2,
    py: C.startTileTop,
    vx: 0,
    vy: 0,
    target: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    deathCause: null,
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

/** 松手起跳（charging 时有效）：锁定目标格并按抛物线配平初速度 */
export function release(s: GameState): GameEvent[] {
  if (s.phase !== 'charging') return [];
  const p = chargePower(s.chargeTime);
  const len = jumpLength(p);
  const T = C.flightBase + C.flightSpan * p;
  s.target = s.idx + 1;
  const tgt = s.tiles[s.target]!;
  // 让抛物线恰好在 T 秒后到达目标格顶高度：vy*T - g*T²/2 = Δh
  const dh = tgt.top - s.py;
  s.vx = len / T;
  s.vy = dh / T + (C.gravity * T) / 2;
  s.phase = 'flying';
  return ['jump'];
}

/**
 * 推进一帧（秒）。返回本帧产生的事件；死亡为终态，不再推进。
 */
export function tick(s: GameState, dt: number): GameEvent[] {
  if (s.phase === 'charging') {
    s.chargeTime += dt;
    return [];
  }
  if (s.phase !== 'flying') return [];

  const prevX = s.px;
  const prevY = s.py;
  // 半隐式欧拉：先更新速度再更新位置，重力下抛物线不发散
  s.vy -= C.gravity * dt;
  s.px += s.vx * dt;
  s.py += s.vy * dt;

  const tgt = s.tiles[s.target]!;

  // 下降段穿过目标格顶平面：在穿越点做线性插值取横向落点，高速帧也不冤判
  if (s.vy < 0 && prevY > tgt.top && s.py <= tgt.top) {
    const frac = (prevY - tgt.top) / (prevY - s.py);
    const xCross = prevX + (s.px - prevX) * frac;
    if (xCross >= tgt.x && xCross <= tgt.x + tgt.w) {
      return landOn(s, xCross);
    }
    return die(s, xCross < tgt.x ? 'short' : 'overshoot');
  }

  // 掉穿死亡线兜底（理论上穿过格顶平面未命中已死，这里防漏）
  if (s.py < C.deathY) {
    return die(s, s.px < tgt.x ? 'short' : 'overshoot');
  }
  return [];
}

/** 落地：落点吸附、计分（中心连击翻倍）、推进无尽生成 */
function landOn(s: GameState, x: number): GameEvent[] {
  const tgt = s.tiles[s.target]!;
  s.px = x;
  s.py = tgt.top;
  s.idx = s.target;
  s.phase = 'ready';
  s.vx = 0;
  s.vy = 0;

  const center = tgt.x + tgt.w / 2;
  const events: GameEvent[] = [];
  if (Math.abs(x - center) <= C.centerTol) {
    s.combo += 1;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    s.score += 2 ** Math.min(s.combo, C.centerCap);
    events.push('center');
  } else {
    s.combo = 0;
    s.score += 1;
    events.push('land');
  }
  ensureAhead(s);
  pruneBehind(s);
  return events;
}

/** 死亡终态 */
function die(s: GameState, cause: DeathCause): GameEvent[] {
  s.phase = 'dead';
  s.deathCause = cause;
  s.combo = 0;
  return ['death'];
}
