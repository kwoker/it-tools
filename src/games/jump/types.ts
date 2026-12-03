// 跳格子 · 纯逻辑层类型定义（零 DOM/BOM 依赖，网页与小程序共用）

/** 一块格子：x 为左边缘，w 为宽度，top 为顶面高度（y 轴向上，地面基线 0） */
export interface Tile {
  x: number;
  w: number;
  top: number;
}

/** 游戏阶段状态机：待蓄力 → 蓄力中 → 飞行中；死亡为终态 */
export type Phase = 'ready' | 'charging' | 'flying' | 'dead';

/** 死亡原因，渲染层用它出毒舌文案 */
export type DeathCause = 'short' | 'overshoot' | 'fell';

/** tick 期间产生的事件，渲染层据此播动画/音效，不参与逻辑 */
export type GameEvent =
  | 'jump' // 起跳
  | 'land' // 普通落地（连击清零）
  | 'center' // 中心落地（连击+1）
  | 'death' // 死亡
  | 'newbest'; // 刷新最高分

export interface GameState {
  /** 伪随机流（xorshift32），决定无尽格子的间距/宽窄/高度 */
  rngState: number;
  /** 场上格子，保证 [当前格, 当前格+2] 范围内一定存在（前方始终预生成两块） */
  tiles: Tile[];
  /** 玩家当前所在格子的下标（tiles 内的绝对下标） */
  idx: number;
  phase: Phase;
  /** 蓄力已按住的秒数（phase 为 charging 时增长） */
  chargeTime: number;
  /** 玩家脚底位置（飞行中逐帧推进；ready 时为当前格顶中心） */
  px: number;
  py: number;
  /** 速度（飞行中有效） */
  vx: number;
  vy: number;
  /** 当前飞行目标格下标（release 时锁定为 idx+1） */
  target: number;
  /** 本局得分 */
  score: number;
  /** 连击数（连续中心落地次数） */
  combo: number;
  /** 历史最高连击 */
  maxCombo: number;
  /** 死亡原因（phase 为 dead 时有效） */
  deathCause: DeathCause | null;
}

/** KeyValue 存储接口：网页传 localStorage 适配器，小程序传 wx.setStorageSync 适配器 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}
