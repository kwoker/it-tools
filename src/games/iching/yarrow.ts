// 起卦引擎：大衍筮法（蓍草）、金钱课（铜钱）与罗盘（梅花报数）
// 大衍严格按《系辞》"分二、挂一、揲四、归奇"程序：三变成一爻，十八变成一卦

import { TRIGRAMS, hexagramByBits } from './hexagrams';
import type { CastLine, CastMode, CastResult } from './types';

/** [0, n) 均匀随机整数 */
function randBelow(n: number): number {
  return Math.floor(Math.random() * n);
}

/**
 * 一变：分二 → 挂一 → 揲四 → 归奇
 * 约定：左右两堆揲四之余，零则按四计（归奇于扐）；挂一之策并入归奇
 * 一变之奇非五即九，二三变之奇非四即八（由 49-1 与总策数 mod 4 结构保证）
 */
function bian(stalks: number): number {
  // 分二：左手 L 策，右手 R 策（允许空手，L 均匀取 0..stalks-1 保证右手至少一策可挂）
  const left = randBelow(stalks);
  const right = stalks - left;
  // 挂一：右手取一挂于左小指
  const rRight = right - 1;
  // 揲四归奇：余零按四计
  const remL = left % 4 === 0 ? 4 : left % 4;
  const remR = rRight % 4 === 0 ? 4 : rRight % 4;
  return remL + remR + 1;
}

/** 三变成一爻：49 策起，归奇逐变扣除，余策四等分定爻值 */
function oneLine(): CastLine {
  let stalks = 49;
  for (let i = 0; i < 3; i++) stalks -= bian(stalks);
  const value = stalks / 4;
  if (value !== 6 && value !== 7 && value !== 8 && value !== 9) {
    // 程序保证不可达，防御性兜底
    throw new Error(`非法爻值: ${stalks}`);
  }
  return { value, yao: value === 7 || value === 9 ? 'yang' : 'yin', changing: value === 6 || value === 9 };
}

/** 金钱课一掷：三枚铜钱，背面=3 字面=2，和为 6/7/8/9 */
function coinLine(): CastLine {
  const sum = randBelow(2) + randBelow(2) + randBelow(2) + 6; // 三枚各背(1)/字(0)
  return { value: sum as CastLine['value'], yao: sum === 7 || sum === 9 ? 'yang' : 'yin', changing: sum === 6 || sum === 9 };
}

/** 由六爻组装卦结果：本卦、之卦、变爻索引 */
function buildResult(mode: CastMode, lines: CastLine[]): CastResult {
  const bits = lines.map((l) => l.yao === 'yang');
  const benGua = hexagramByBits(bits);
  const zhiBits = lines.map((l) => (l.changing ? l.yao !== 'yang' : l.yao === 'yang'));
  const zhiGua = lines.some((l) => l.changing) ? hexagramByBits(zhiBits) : benGua;
  const changingIdx = lines.map((l, i) => (l.changing ? i : -1)).filter((i) => i >= 0);
  return { mode, lines, benGua, zhiGua, changingIdx };
}

/** 起一卦：六爻自下而上 */
export function cast(mode: CastMode): CastResult {
  const make = mode === 'yarrow' ? oneLine : coinLine;
  const lines: CastLine[] = [];
  for (let i = 0; i < 6; i++) lines.push(make());
  return buildResult(mode, lines);
}

/** 先天八卦数序：乾1兑2离3震4巽5坎6艮7坤8（梅花易数报数起卦口径） */
const XIANTIAN_ORDER = ['乾', '兑', '离', '震', '巽', '坎', '艮', '坤'];

/**
 * 罗盘起卦（梅花易数报数法）：转盘三次得三数 →
 * 上卦 = 数1 按先天八卦数取模，下卦 = 数2 取模，动爻 = 数3 对 6 取模（0 作 6）
 * 动爻阴阳互变得之卦，其余五爻不变，占断走同一 judge() 管线
 */
export function compassCast(n1: number, n2: number, n3: number): CastResult {
  for (const [label, n] of [['上卦数', n1], ['下卦数', n2], ['动爻数', n3]] as const) {
    if (!Number.isInteger(n) || n < 1) throw new Error(`${label}必须为正整数: ${n}`);
  }
  const upperName = XIANTIAN_ORDER[(n1 - 1) % 8]!;
  const lowerName = XIANTIAN_ORDER[(n2 - 1) % 8]!;
  const lineIdx = (n3 - 1) % 6; // 数 6/12/18… → 上爻，0 已被入参校验挡住
  const upper = TRIGRAMS[upperName]!;
  const lower = TRIGRAMS[lowerName]!;
  // 六爻阴阳（初→上）：下卦占 bit0-2、上卦占 bit3-5
  const yang = [lower & 1, (lower >> 1) & 1, (lower >> 2) & 1, upper & 1, (upper >> 1) & 1, (upper >> 2) & 1];
  const lines: CastLine[] = yang.map((isYang, i) => ({
    value: (isYang ? (i === lineIdx ? 9 : 7) : i === lineIdx ? 6 : 8) as CastLine['value'],
    yao: isYang ? 'yang' : 'yin',
    changing: i === lineIdx,
  }));
  const result = buildResult('compass', lines);
  result.spins = [n1, n2, n3];
  return result;
}
