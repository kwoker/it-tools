// 八经卦与六十四卦定位：二进制卦象 ↔ 通行本卦序

import type { Hexagram } from './types';
import { HEXAGRAMS_UPPER } from './text-upper';
import { HEXAGRAMS_LOWER } from './text-lower';

/** 八经卦：名 → 爻位掩码（经卦初爻为 bit0，阳爻记 1）
 *  乾☰111 兑☱110(自下而上阳阳阴→0b011) 离☲101 震☳100
 *  巽☴011(阴阳阳→0b110) 坎☵010 艮☶001 坤☷000 */
export const TRIGRAMS: Record<string, number> = {
  乾: 0b111,
  兑: 0b011,
  离: 0b101,
  震: 0b100,
  巽: 0b110,
  坎: 0b010,
  艮: 0b001,
  坤: 0b000,
};

/** 三爻掩码 → 经卦名 */
export function trigramName(mask: number): string {
  for (const [name, m] of Object.entries(TRIGRAMS)) {
    if (m === mask) return name;
  }
  throw new Error(`非法经卦掩码: ${mask}`);
}

/** 六爻（初→上，1=阳）→ 卦象二进制（初爻为 bit0） */
export function linesToBinary(bits: number[]): number {
  if (bits.length !== 6) throw new Error('卦象必须六爻');
  return bits.reduce((acc, b, i) => acc | (b << i), 0);
}

/** 卦象二进制 → 上下经卦名 */
export function binaryToTrigrams(bin: number): { upper: string; lower: string } {
  return {
    lower: trigramName(bin & 0b111),
    upper: trigramName((bin >> 3) & 0b111),
  };
}

/** 全部六十四卦（上下经合并，按通行本卦序） */
export const ALL_HEXAGRAMS: Hexagram[] = [...HEXAGRAMS_UPPER, ...HEXAGRAMS_LOWER];

/** 卦象二进制 → 卦 */
const BY_BINARY = new Map<number, Hexagram>();
for (const h of ALL_HEXAGRAMS) {
  const { upper, lower } = { upper: TRIGRAMS[h.upper], lower: TRIGRAMS[h.lower] };
  const bin = (upper << 3) | lower;
  if (BY_BINARY.has(bin)) throw new Error(`卦象二进制冲突: ${bin} ${h.name}`);
  BY_BINARY.set(bin, h);
}

/** 卦名 → 卦 */
const BY_NAME = new Map(ALL_HEXAGRAMS.map((h) => [h.name, h]));

/** 按六爻阴阳（初→上，true=阳）取卦 */
export function hexagramByBits(bits: boolean[]): Hexagram {
  if (bits.length !== 6) throw new Error('卦象必须六爻');
  const bin = bits.reduce((acc, b, i) => acc | ((b ? 1 : 0) << i), 0);
  const h = BY_BINARY.get(bin);
  if (!h) throw new Error(`未知卦象: ${bin}`);
  return h;
}

/** 按卦名取卦 */
export function hexagramByName(name: string): Hexagram {
  const h = BY_NAME.get(name);
  if (!h) throw new Error(`未知卦名: ${name}`);
  return h;
}

/** 卦数据完整性自检：六爻辞一条不少（模块加载即校验，数据错漏立刻暴露） */
for (const h of ALL_HEXAGRAMS) {
  if (h.lines.length !== 6) throw new Error(`${h.name}卦爻辞不足六条`);
  if (h.no === 1 && !h.yong) throw new Error('乾卦缺用九');
  if (h.no === 2 && !h.yong) throw new Error('坤卦缺用六');
}
