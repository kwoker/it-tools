// 确定性伪随机：同一关卡号/日期种子永远生成同一关，保证所有人同题、复访稳定
// xorshift32，State 为无符号 32 位整数

export class Rng {
  private s: number;

  constructor(seed: number) {
    // 种子 0 会导致 xorshift 卡死，统一映射到非零值
    this.s = (seed >>> 0) || 0x9e3779b9;
  }

  /** 返回 [0, 1) 的浮点数 */
  next(): number {
    let x = this.s;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.s = x >>> 0;
    return this.s / 0x100000000;
  }

  /** 返回 [0, n) 的整数 */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  /** Fisher-Yates 洗牌，原地打乱 */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [arr[i], arr[j]] = [arr[j]!, arr[i]!];
    }
    return arr;
  }
}

/** 字符串种子哈希，用于日期字符串生成固定种子 */
export function hashSeed(str: string): number {
  let h = 2166136261; // FNV-1a
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 北京时间（UTC+8）日期字符串 YYYY-MM-DD，每日挑战关用它做种子 */
export function beijingDate(d = new Date()): string {
  const bj = new Date(d.getTime() + 8 * 3600 * 1000);
  return `${bj.getUTCFullYear()}-${String(bj.getUTCMonth() + 1).padStart(2, '0')}-${String(bj.getUTCDate()).padStart(2, '0')}`;
}
