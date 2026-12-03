// 确定性伪随机：同一种子生成同一串格子，保证复现与测试
// xorshift32（与 connect/survivor 同实现，目录自包含便于小程序整目录拷贝）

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

  /** 返回 [min, max) 的浮点数 */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** 序列化/反序列化，存档续玩用 */
  save(): number {
    return this.s;
  }

  load(s: number): void {
    this.s = (s >>> 0) || 0x9e3779b9;
  }
}

/** 字符串种子哈希（FNV-1a） */
export function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
