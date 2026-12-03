// 小六壬类型定义：输入、三宫推演结果、综合断语
// 纯逻辑层，零 DOM/BOM 依赖，整目录可拷贝复刻小程序

/** 六宫索引：0大安 1留连 2速喜 3赤口 4小吉 5空亡 */
export type PalaceIndex = 0 | 1 | 2 | 3 | 4 | 5;

/** 求测分类 key，与 config.TOPICS 对应 */
export type TopicKey = 'career' | 'love' | 'wealth' | 'lost' | 'travel' | 'health' | 'study' | 'lawsuit';

/** 月/日/时三宫（月宫看起因、日宫看过程、时宫看结果） */
export type ThreePalaces = [PalaceIndex, PalaceIndex, PalaceIndex];

/** 占卜输入：农历模式（已换算的农历月日+时辰序号）或报数模式 */
export interface DivineInput {
  mode: 'lunar' | 'numbers';
  /** 农历月（1-12，闰月已在桥接层取绝对值）、日（1-30）、时辰序号（0=子） */
  lunar?: { month: number; day: number; hourZhi: number };
  /** 报数模式的三个数字（正整数） */
  numbers?: [number, number, number];
  /** 求测分类（可选） */
  topic?: TopicKey;
}

/** 单宫结果 */
export interface PalaceReading {
  /** 六宫索引 */
  index: PalaceIndex;
  /** 宫名 */
  name: string;
  /** 吉凶 */
  luck: '吉' | '凶';
  /** 基础释义 */
  meaning: string;
  /** 方位 */
  direction: string;
  /** 应期 */
  timing: string;
  /** 分宫断语（按求测分类，未选分类时为基础断语） */
  reading: string;
}

/** 综合结果 */
export interface DivineResult {
  /** 三宫：月宫（起因）、日宫（过程）、时宫（结果） */
  palaces: [PalaceReading, PalaceReading, PalaceReading];
  /** 综合断语列表（2~4 条） */
  summary: string[];
  /** 大白话总结：由三宫组合推导的口语版解读（与三宫吉凶严格对应） */
  plain: string;
  /** 总评一句话 */
  verdict: string;
}
