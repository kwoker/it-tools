// 确定性伪随机：mulberry32，按 (seed, rngPos) 流式取数
// 约定：状态里存 rngState（内部状态）与 rngPos（已取数次数），同一起点推进可复现
// 与站内其他玩具不同处：这里用 mulberry32（任务指定），且显式记录 rngPos 便于序列化

export class Rng {
  private s: number;
  /** 已取数次数（流式位置，序列化存档用） */
  pos: number;

  constructor(seed: number, pos = 0) {
    this.s = (seed >>> 0) || 0x9e3779b9;
    this.pos = pos;
    // 推进到指定位置（恢复存档时用）
    for (let i = 0; i < pos; i++) this.step();
  }

  private step(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** 返回 [0, 1) 浮点，并推进流位置 */
  next(): number {
    this.pos++;
    return this.step();
  }

  /** 返回 [0, n) 整数 */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  /** 序列化：返回 [state, pos]，存档续玩用 */
  save(): { state: number; pos: number } {
    return { state: this.s, pos: this.pos };
  }

  /** 从存档恢复 */
  static load(state: number, pos: number): Rng {
    return new Rng(state, pos);
  }
}

/** 北京时间日期串（YYYY-MM-DD）：每日一词的种子来源，与站内其他游戏一致 */
export function beijingDate(d = new Date()): string {
  const utc = d.getTime() + d.getTimezoneOffset() * 60000;
  const bj = new Date(utc + 8 * 3600000);
  const y = bj.getFullYear();
  const m = String(bj.getMonth() + 1).padStart(2, '0');
  const day = String(bj.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 日期串 → 稳定数字种子（逐字符哈希，跨端一致） */
export function dateSeed(date: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < date.length; i++) {
    h ^= date.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
