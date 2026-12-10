// 词向量 · 相似度计算（纯函数，零 DOM）
// 逻辑层不关心向量来源：前端 fetch 二进制后构造 VectorData 传入，小程序同理
// int8 量化向量以 Uint8Array 存储（真实值 = 字节 - 128），点积前转回有符号

import type { VectorData } from './types';
import { CONFIG } from './config';

/** 词在词表里的下标（不存在返回 -1）。线性查找够用（8000 词）；构建期已去重 */
export function indexOfWord(v: VectorData, word: string): number {
  return v.words.indexOf(word);
}

/** 两条量化向量的余弦相似度（int8 域） */
export function cosine(v: VectorData, i: number, j: number): number {
  const base1 = i * v.dim, base2 = j * v.dim;
  let dot = 0, na = 0, nb = 0;
  for (let d = 0; d < v.dim; d++) {
    const a = v.data[base1 + d] - 128;
    const b = v.data[base2 + d] - 128;
    dot += a * b; na += a * a; nb += b * b;
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** 余弦 → 关联度百分比 [0,100]，保留 CONFIG.PCT_DECIMALS 位
 * 映射：分段线性（CONFIG.PIECEWISE 控制点，由构建脚本实测标定）
 * 目标词自身 cos=1 → 100%；语义近邻（cos 0.6~0.8）→ 50~80%；中位词 → ~10%；最远词 → 0 */
export function cosToPct(cos: number): number {
  const pts = CONFIG.PIECEWISE;
  let pct: number;
  if (cos <= pts[0][0]) pct = pts[0][1];
  else {
    pct = pts[pts.length - 1][1];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      if (cos <= x1) { pct = y0 + ((cos - x0) / (x1 - x0)) * (y1 - y0); break; }
    }
  }
  const f = Math.pow(10, CONFIG.PCT_DECIMALS);
  return Math.round(pct * f) / f;
}

/** 词对关联度百分比（任一词不在词表 → CONFIG.UNKNOWN_PCT） */
export function similarityPct(v: VectorData, word: string, target: string): number {
  const i = indexOfWord(v, word);
  const j = indexOfWord(v, target);
  if (i < 0 || j < 0) return CONFIG.UNKNOWN_PCT;
  return cosToPct(cosine(v, i, j));
}

/** Top-K：与下标 idx 最相近的 K 个词（排除已排除集合），返回 [{index, word, cos, pct}] 降序 */
export function topK(
  v: VectorData,
  idx: number,
  k: number,
  exclude: Set<number> = new Set(),
): Array<{ index: number; word: string; cos: number; pct: number }> {
  const rows: Array<{ index: number; cos: number }> = [];
  for (let i = 0; i < v.words.length; i++) {
    if (i === idx || exclude.has(i)) continue;
    rows.push({ index: i, cos: cosine(v, i, idx) });
  }
  rows.sort((a, b) => b.cos - a.cos);
  return rows.slice(0, k).map((r) => ({
    index: r.index,
    word: v.words[r.index],
    cos: r.cos,
    pct: cosToPct(r.cos),
  }));
}
