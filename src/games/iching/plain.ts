// 白话解读聚合：64 卦卦辞白话 + 384 爻辞白话，按卦序取用
// 模块加载即校验完整性，数据错漏立刻暴露

import { PLAIN_UPPER, type HexPlain } from './plain-upper';
import { PLAIN_LOWER } from './plain-lower';

export type { HexPlain };

const BY_NO = new Map<number, HexPlain>();
for (const h of [...PLAIN_UPPER, ...PLAIN_LOWER]) {
  if (BY_NO.has(h.no)) throw new Error(`白话卦序冲突: ${h.no}`);
  BY_NO.set(h.no, h);
}

// 自检：卦 1-64 一卦不缺，每卦卦辞白话非空、六爻白话一条不少
for (let no = 1; no <= 64; no++) {
  const p = BY_NO.get(no);
  if (!p) throw new Error(`缺卦 ${no} 的白话数据`);
  if (!p.judgementPlain) throw new Error(`卦 ${no} 缺卦辞白话`);
  if (p.linesPlain.length !== 6 || p.linesPlain.some((s) => !s)) {
    throw new Error(`卦 ${no} 白话爻辞不足六条`);
  }
}

/** 按卦序取白话解读 */
export function plainByNo(no: number): HexPlain {
  const p = BY_NO.get(no);
  if (!p) throw new Error(`未知卦序: ${no}`);
  return p;
}
