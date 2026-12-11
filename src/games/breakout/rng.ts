// 打格子 · 确定性伪随机：mulberry32，按 (seed, rngPos) 流式取数
// 布局选择 / 类型填充 / 玩法随机各用独立 rngPos，互不干扰消费顺序，关卡可复现
// 纯逻辑，零 DOM/BOM 依赖

/** 混合 seed 与 rngPos 得到独立随机流种子 */
function mix32(seed: number, pos: number): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = (Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0) ^ Math.imul(pos + 1, 0xc2b2ae35);
  h = (h ^ (h >>> 13)) >>> 0;
  // 避免全零种子让 mulberry32 输出恒 0
  return (h || 0x1f123bb5) >>> 0;
}

export class Rng {
  private s: number;

  constructor(seed: number, pos = 0) {
    this.s = mix32(seed >>> 0, pos);
  }

  /** 返回 [0, 1) 的浮点数 */
  next(): number {
    let t = (this.s + 0x6d2b79f5) | 0;
    this.s = t;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  }

  /** 返回 [0, n) 的整数 */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  /** 范围随机数 [a, b) */
  range(a: number, b: number): number {
    return a + this.next() * (b - a);
  }
}

/** 按用途取一条独立随机流：同 (seed, pos) 恒定 */
export function rngFor(seed: number, pos: number): Rng {
  return new Rng(seed, pos);
}

/** 关卡号 → 固定种子（无限关可复现） */
export function levelSeed(levelId: number): number {
  return Math.imul(levelId, 0x27d4eb2f) ^ 0x165667b1;
}

/** 玩法随机流初始状态（engine 内联 mulberry32 推进，保持状态可 JSON 序列化） */
export function gameplaySeed(levelId: number): number {
  return mix32(levelSeed(levelId), RNG_GAMEPLAY);
}

/** rngPos 约定：1 模板选择 / 2 类型填充 / 3 玩法随机（道具掉落、裂变方向）/ 4 关卡变体（镜像/删改/填充/口袋） */
export const RNG_LAYOUT_SELECT = 1;
export const RNG_LAYOUT_FILL = 2;
export const RNG_GAMEPLAY = 3;
export const RNG_LAYOUT_VARIANT = 4;
