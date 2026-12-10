// 猜词游戏 · 纯逻辑层类型定义（零 DOM/BOM，网页与小程序共用）

/** 游戏模式：普通（任意目标词）/ 成语（目标限定成语）/ 每日（按日期种子固定） */
export type GameMode = 'normal' | 'idiom' | 'daily';

/** 一条猜测记录 */
export interface GuessRecord {
  /** 猜的词 */
  word: string;
  /** 关联度百分比 [0, 100]，保留 4 位小数（如 68.3828） */
  pct: number;
  /** 第几次猜测（1 起） */
  order: number;
}

/** 提示种类 */
export type HintKind =
  | 'category' // 目标词与你第 N 次猜测属于同类
  | 'initial' // 距离目标最近的未猜词首字是 X
  | 'neighbor'; // 词库里与目标最相近的词是 X（模糊指向）

/** 一条提示 */
export interface Hint {
  kind: HintKind;
  /** 展示给玩家的文本（逻辑层生成，渲染层直接显示） */
  text: string;
}

/** 单局状态：可序列化存 localStorage 续玩 */
export interface GameState {
  /** 伪随机流状态（mulberry32），换词/提示抽签用 */
  rngState: number;
  /** 随机流位置（流式取数：同一状态推进多少次可复现） */
  rngPos: number;
  /** 当前模式 */
  mode: GameMode;
  /** 隐藏目标词 */
  target: string;
  /** 已猜记录（插入序，渲染层按 pct 降序展示） */
  guesses: GuessRecord[];
  /** 剩余步数 */
  steps: number;
  /** 本局是否已结束（猜中 / 看答案 / 步数耗尽） */
  over: boolean;
  /** 结束原因：win 猜中 / reveal 看答案 / exhausted 步数耗尽 */
  endReason: 'win' | 'reveal' | 'exhausted' | '';
  /** 本局已用提示次数 */
  hintsUsed: number;
  /** 每日模式：本局对应的日期（YYYY-MM-DD），非每日模式为空 */
  day: string;
}

/** 跨局进度存档 */
export interface Progress {
  /** 每日战绩：日期 -> { 猜中步数 or -1 未猜中, 是否看答案 } */
  daily: Record<string, { steps: number; revealed: boolean; won: boolean }>;
  /** 每日连胜（连续猜中的天数） */
  dailyStreak: number;
  /** 历史累计猜中局数 */
  totalWins: number;
  /** 历史累计总局数 */
  totalGames: number;
  /** 上次记录每日战绩的日期（防同日重玩重复加连胜） */
  lastRecordDay?: string;
}

/** 平台无关的键值存储适配器（网页 localStorage / 小程序 wx） */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** 词向量数据：逻辑层只算相似度，不关心来源（前端 fetch 后传入） */
export interface VectorData {
  /** 词表（index 即向量矩阵行号） */
  words: string[];
  /** int8 量化向量（Uint8Array，值 = 真实 int8 + 128），words.length × DIM 行主序 */
  data: Uint8Array;
  /** 向量维度 */
  dim: number;
}
