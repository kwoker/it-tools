// 人生模拟种子随机：mulberry32，同 seed 同 pos 必出同结果（存档可复现）

/** 从 (seed, pos) 取下一个 [0,1) 随机数，并返回新 pos */
export function nextRandom(seed: number, pos: number): { value: number; pos: number } {
  let a = (seed + pos * 0x9e3779b9) >>> 0;
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, pos: pos + 1 };
}

/** [min, max) 区间随机整数 */
export function randomInt(seed: number, pos: number, min: number, max: number): { value: number; pos: number } {
  const r = nextRandom(seed, pos);
  return { value: min + Math.floor(r.value * (max - min)), pos: r.pos };
}

/** 从数组带权随机取一（weights 与 items 等长） */
export function weightedPick<T>(seed: number, pos: number, items: T[], weights: number[]): { value: T; pos: number } {
  const total = weights.reduce((s, w) => s + w, 0);
  let r = nextRandom(seed, pos);
  let acc = r.value * total;
  for (let i = 0; i < items.length; i++) {
    acc -= weights[i]!;
    if (acc < 0) return { value: items[i]!, pos: r.pos };
  }
  return { value: items[items.length - 1]!, pos: r.pos };
}
