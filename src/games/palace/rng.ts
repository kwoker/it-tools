// 妃子晋升种子随机：mulberry32，同 seed 同 pos 必出同结果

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

/** 从数组带权随机取一 */
export function weightedPick<T>(seed: number, pos: number, items: T[], weights: number[]): { value: T | undefined; pos: number } {
  const total = weights.reduce((s, w) => s + w, 0);
  const r = nextRandom(seed, pos);
  let acc = r.value * total;
  for (let i = 0; i < items.length; i++) {
    acc -= weights[i]!;
    if (acc < 0) return { value: items[i]!, pos: r.pos };
  }
  return { value: undefined, pos: r.pos };
}
