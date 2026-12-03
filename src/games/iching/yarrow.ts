// 起卦引擎：大衍筮法（蓍草）与金钱课（铜钱）
// 大衍严格按《系辞》"分二、挂一、揲四、归奇"程序：三变成一爻，十八变成一卦

import { hexagramByBits } from './hexagrams';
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

/** 起一卦：六爻自下而上 */
export function cast(mode: CastMode): CastResult {
  const make = mode === 'yarrow' ? oneLine : coinLine;
  const lines: CastLine[] = [];
  for (let i = 0; i < 6; i++) lines.push(make());

  const bits = lines.map((l) => l.yao === 'yang');
  const benGua = hexagramByBits(bits);
  const zhiBits = lines.map((l) => (l.changing ? l.yao !== 'yang' : l.yao === 'yang'));
  const zhiGua = lines.some((l) => l.changing) ? hexagramByBits(zhiBits) : benGua;
  const changingIdx = lines.map((l, i) => (l.changing ? i : -1)).filter((i) => i >= 0);
  return { mode, lines, benGua, zhiGua, changingIdx };
}
