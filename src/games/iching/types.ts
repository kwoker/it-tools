// 周易卜卦类型定义
// 纯逻辑层，零 DOM/BOM 依赖，整目录可拷贝复刻小程序

/** 一爻的值：6 老阴 7 少阳 8 少阴 9 老阳 */
export type LineValue = 6 | 7 | 8 | 9;

/** 阴阳 */
export type Yao = 'yang' | 'yin';

/** 单爻：阴阳 + 是否变爻（6/9 为变爻） */
export interface CastLine {
  value: LineValue;
  yao: Yao;
  changing: boolean;
}

/** 卦数据（数据文件结构） */
export interface Hexagram {
  /** 京房/通行本卦序 1-64 */
  no: number;
  /** 卦名 */
  name: string;
  /** 上卦名 */
  upper: string;
  /** 下卦名 */
  lower: string;
  /** 卦辞 */
  judgement: string;
  /** 大象传一句 */
  image: string;
  /** 白话简释 */
  advice: string;
  /** 六爻辞，初→上（不含"初九"等爻位名，渲染时按阴阳生成） */
  lines: string[];
  /** 用九/用六（仅乾坤有） */
  yong?: string;
}

/** 起卦模式 */
export type CastMode = 'yarrow' | 'coins' | 'compass';

/** 一次起卦结果 */
export interface CastResult {
  mode: CastMode;
  /** 六爻，初→上 */
  lines: CastLine[];
  /** 本卦（按爻值阴阳定） */
  benGua: Hexagram;
  /** 之卦（无变爻时与本卦相同） */
  zhiGua: Hexagram;
  /** 变爻位置（0=初，自下而上） */
  changingIdx: number[];
  /** 罗盘模式的三次落数（上卦数/下卦数/动爻数），其余模式无 */
  spins?: [number, number, number];
}

/** 占断结果（朱熹《易学启蒙》七条规则） */
export interface Judgment {
  /** 规则条目名，如「一爻变」「六爻变」 */
  rule: string;
  /** 占断依据说明 */
  basis: string;
  /** 主占文本（卦辞/爻辞/用辞） */
  main: string;
  /** 主占文本出处标签，如「乾卦卦辞」「乾卦九五爻辞」 */
  mainLabel: string;
  /** 主占文本白话（与 main 逐句对应，不瞎编） */
  mainPlain: string;
  /** 辅占文本（如有） */
  aux?: string;
  /** 辅占出处（如有） */
  auxLabel?: string;
  /** 辅占白话（如有） */
  auxPlain?: string;
  /** 白话提示 */
  advice: string;
}
