// 确定性伪随机：与接水管共用同一套 xorshift32，关卡号 → 固定种子 → 固定波次
// 纯逻辑，零 DOM/BOM 依赖

export class Rng {
  private s: number;

  constructor(seed: number) {
    this.s = (seed >>> 0) || 0x9e3779b9; // 种子 0 会让 xorshift 卡死，映射到非零值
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

  /** 范围随机数 */
  range(a: number, b: number): number {
    return a + this.next() * (b - a);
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
