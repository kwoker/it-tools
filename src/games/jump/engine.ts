// 跳格子 · 核心引擎：状态机 + 3D 抛物线 + 无尽块生成 + 圆形落点判定
// 纯逻辑零 DOM/BOM：渲染层只调 startCharge/release/tick 并消费事件
// 与微信跳一跳一致的判定口径：起跳方向 = 当前块中心指向下一块中心，
// 落点距下一块中心水平距离 ≤ 块半径即落地，≤ perfectR 为 PERFECT 连击

import { CONFIG as C } from './config';
import type { GameEvent, GameState, LandInfo, Tile } from './types';

// ---------- 工具 ----------

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 共享只读事件（调用方只遍历不写入）：高频路径免数组分配，少一类 GC 抖动源 */
const NO_EVENTS: GameEvent[] = [];
const JUMP_EVENT: GameEvent[] = ['jump'];

/** 蓄力秒数 → 蓄力比例 p∈[0,1]，按满封顶 */
export const chargePower = (holdSec: number): number => clamp(holdSec / C.maxCharge, 0, 1);

/** 蓄力比例 → 跳距（水平位移） */
export const jumpLength = (p: number): number => C.minJump + p * (C.maxJump - C.minJump);

/** 跳距 → 所需蓄力秒数（测试/辅助瞄准用，玩法内不依赖） */
export const chargeForDistance = (d: number): number =>
  clamp((d - C.minJump) / (C.maxJump - C.minJump), 0, 1) * C.maxCharge;

/** 彩蛋格站桩加分（普通柱为 0） */
export const tileBonus = (kind: Tile['kind']): number => C.bonusScore[kind];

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

/** 生成下一块：半径与间距**全程均匀随机**（不随分数变难变远，用户拍板「远近大小彻底随机」），
 * 中心距沿当前方向；高度随机步进。
 * 上限让「当前块半径 + 间距 + 新块半径 = 中心距」恒 < maxJump − 安全余量，蓄满力必够得着；
 * 下限 gapMin 保证最小空隙容得下摔落摊开的身体（不楔在两块之间） */
function nextTile(prev: Tile, dirX: number, dirZ: number, rand: () => number): Tile {
  const r = C.rMin + rand() * (C.rMax - C.rMin);
  const gapRaw = C.gapMin + rand() * (C.gapMax - C.gapMin);
  // 中心距 = prev.r + gap + r，上限 jumpLength(1)−3.5：即使玩家从当前块边缘(perfectR)起跳也够得着下一块中心
  const gap = Math.min(gapRaw, jumpLength(1) - 3.5 - prev.r - r);
  const h = clamp(prev.h + (rand() * 2 - 1) * C.hStep, C.hMin, C.hMax);
  const d = prev.r + gap + r; // 中心距 = 半径 + 空隙 + 半径
  // 彩蛋柱抽签：礼盒 / 蛋糕 / 蜂蜜罐 / 蘑菇 / 唱片机 / 咖啡，其余普通（概率在 config.bonusOdds）
  const roll = rand();
  const odds = C.bonusOdds;
  const acc = odds.gift + odds.cake + odds.honey;
  const kind = roll < odds.gift
    ? 'gift'
    : roll < odds.gift + odds.cake
      ? 'cake'
      : roll < acc
        ? 'honey'
        : roll < acc + odds.mushroom
          ? 'mushroom'
          : roll < acc + odds.mushroom + odds.vinyl
            ? 'vinyl'
            : roll < acc + odds.mushroom + odds.vinyl + odds.coffee
              ? 'coffee'
              : 'normal';
  return {
    cx: prev.cx + dirX * d,
    cz: prev.cz + dirZ * d,
    r,
    h,
    hue: rand(),
    shape: rand() < 0.5 ? 'box' : 'cyl',
    kind,
  };
}

/** 保证前方始终有两块待跳的块 */
function ensureAhead(s: GameState): void {
  while (s.tiles.length <= s.idx + 2) {
    s.tiles.push(nextTile(s.tiles[s.tiles.length - 1]!, s.dirX, s.dirZ, () => randOf(s)));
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
    tiles: [{ cx: 0, cz: 0, r: C.startR, h: C.startH, hue: 0.55, shape: 'cyl', kind: 'normal' }],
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
    bonusWait: 0,
    bonusTaken: false,
    deathCause: null,
    pendingCause: null,
  };
  ensureAhead(s);
  return s;
}

/** 开始蓄力（ready 时有效） */
export function startCharge(s: GameState): GameEvent[] {
  if (s.phase !== 'ready') return NO_EVENTS;
  s.phase = 'charging';
  s.chargeTime = 0;
  return NO_EVENTS;
}

/** 松手起跳（charging 时有效）：锁定目标块，沿"当前块中心→目标块中心"方向配平抛物线 */
export function release(s: GameState): GameEvent[] {
  if (s.phase !== 'charging') return NO_EVENTS;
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
  return JUMP_EVENT;
}

// ---------- 坠落碰撞：胶囊身体 vs 块脚印（与建模一致：圆柱圆、方块方） ----------

/** 身体（半径 bodyR）与块脚印是否水平重叠：圆柱圆对圆；方块圆对方（最近点法） */
function bodyHitsTile(t: Tile, px: number, pz: number, bodyR: number): boolean {
  const dx = px - t.cx;
  const dz = pz - t.cz;
  if (t.shape === 'cyl') return Math.hypot(dx, dz) < t.r + bodyR;
  const nx = clamp(dx, -t.r, t.r);
  const nz = clamp(dz, -t.r, t.r);
  return Math.hypot(dx - nx, dz - nz) < bodyR;
}

/** 把身体重心推出块脚印（原地改 s.px/s.pz）：方块内沿穿透最浅的轴出，块缘外沿最近点法线出 */
function pushOut(s: GameState, t: Tile, bodyR: number): void {
  const dx = s.px - t.cx;
  const dz = s.pz - t.cz;
  if (t.shape === 'cyl') {
    const dist = Math.hypot(dx, dz);
    if (dist > 0.001) {
      s.px = t.cx + (dx / dist) * (t.r + bodyR);
      s.pz = t.cz + (dz / dist) * (t.r + bodyR);
    } else {
      s.px = t.cx + t.r + bodyR; // 正中心极罕见，任意方向推出
    }
    return;
  }
  if (Math.abs(dx) < t.r && Math.abs(dz) < t.r) {
    // 身心在方块脚印内：沿穿透最浅的轴推到界外
    if (t.r - Math.abs(dx) <= t.r - Math.abs(dz)) s.px = t.cx + Math.sign(dx || 1) * (t.r + bodyR);
    else s.pz = t.cz + Math.sign(dz || 1) * (t.r + bodyR);
    return;
  }
  // 身心在方块外但身体圆扫到方缘：沿最近点法线推到贴壁（对角也能正确避开）
  const nx = clamp(dx, -t.r, t.r);
  const nz = clamp(dz, -t.r, t.r);
  const ox = dx - nx;
  const oz = dz - nz;
  const d = Math.hypot(ox, oz);
  if (d > 0.001) {
    s.px = t.cx + nx + (ox / d) * bodyR;
    s.pz = t.cz + nz + (oz / d) * bodyR;
  }
}

/** 坠落死亡终态：死因转正，定格 */
function dieOn(s: GameState): GameEvent[] {
  s.phase = 'dead';
  s.deathCause = s.pendingCause;
  s.pendingCause = null;
  return ['death'];
}

/**
 * 推进一帧（秒）。返回本帧产生的事件；死亡为终态，不再推进。
 * 飞行中脱靶不立即判死：先转 falling 播坠落演出（物理继续），摔到地面定格才终态。
 */
export function tick(s: GameState, dt: number): GameEvent[] {
  // 待蓄力/蓄力中：人还站在当前块上——推进蓄力与彩蛋格站桩计时
  if (s.phase === 'ready' || s.phase === 'charging') {
    if (s.phase === 'charging') s.chargeTime += dt;
    if (!s.bonusTaken) {
      const bonus = tileBonus(s.tiles[s.idx]!.kind);
      if (bonus > 0) {
        s.bonusWait += dt;
        if (s.bonusWait >= C.bonusStand) {
          s.bonusTaken = true;
          s.score += bonus;
          // 站满发放：此时人已在彩蛋格上站了 bonusStand 秒，与落地连击分错开、永不同帧
          return [{ type: 'bonus', comboGain: 0, bonusGain: bonus, kind: s.tiles[s.idx]!.kind }];
        }
      }
    }
    return NO_EVENTS;
  }
  if (s.phase === 'falling') {
    // 坠落演出：惯性水平漂移 + 重力加速下掉，与沿途块体做碰撞（顶面可摔上、侧壁贴壁滑落），
    // 摔到地面（y=0）定格判死。碰撞口径 = 胶囊身体（fallBodyR）与块脚印（圆柱圆/方块方）
    s.vy -= C.gravity * dt;
    s.px += s.vx * dt;
    const prevY = s.py;
    s.py += s.vy * dt;
    s.pz += s.vz * dt;

    const near = [s.tiles[s.idx - 1], s.tiles[s.idx], s.tiles[s.idx + 1], s.tiles[s.idx + 2]];
    for (const t of near) {
      if (!t || s.py >= t.h) continue; // 脚底不低于块顶：还谈不上撞这个块体
      const dx = s.px - t.cx;
      const dz = s.pz - t.cz;
      // 本帧下坠穿顶且身心已进入脚印：摔在块顶定格
      const inFoot = t.shape === 'cyl'
        ? Math.hypot(dx, dz) < t.r
        : Math.abs(dx) < t.r && Math.abs(dz) < t.r;
      if (inFoot && prevY >= t.h && s.py <= t.h && s.vy < 0) {
        s.py = t.h;
        s.vx = 0;
        s.vz = 0;
        return dieOn(s);
      }
      // 侧壁碰撞：推出贴壁并失速，直落到地面
      if (bodyHitsTile(t, s.px, s.pz, C.fallBodyR)) {
        pushOut(s, t, C.fallBodyR);
        s.vx = 0;
        s.vz = 0;
      }
    }
    if (s.py <= 0) {
      s.py = 0; // 落地定格：小黑人摔在地上，不再掉穿消失
      // 摔地一瞬用「死亡摊开半径」再推一轮：压扁摊开的身体也不嵌进块体
      for (const t of near) {
        if (t && bodyHitsTile(t, s.px, s.pz, C.fallDeathR)) pushOut(s, t, C.fallDeathR);
      }
      s.vx = 0;
      s.vz = 0;
      return dieOn(s);
    }
    return NO_EVENTS;
  }
  if (s.phase !== 'flying') return NO_EVENTS;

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
    // 落点判定与建模脚印一致：圆柱用圆、方块用方（对角也算块面，不再看着踩角却判死）
    const hit = tgt.shape === 'cyl'
      ? Math.hypot(lx - tgt.cx, lz - tgt.cz) <= tgt.r
      : Math.abs(lx - tgt.cx) <= tgt.r && Math.abs(lz - tgt.cz) <= tgt.r;
    if (hit) {
      return landOn(s, lx, lz, Math.hypot(lx - tgt.cx, lz - tgt.cz));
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
  return NO_EVENTS;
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
    const comboGain = 2 ** Math.min(s.combo, C.centerCap);
    s.score += comboGain;
    // 中心落地只发连击分；彩蛋分改为站桩计时发放（tick 内），两条加分永不同帧
    events.push({ type: 'center', comboGain, bonusGain: 0, kind: tgt.kind });
  } else {
    s.combo = 0;
    s.score += 1;
    events.push('land');
  }
  // 彩蛋格站桩计时随落地重置：每块从 0 计，站满才发（每块一次）
  s.bonusWait = 0;
  s.bonusTaken = false;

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
