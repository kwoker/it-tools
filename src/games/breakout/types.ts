// 打格子 · 类型定义（纯逻辑零 DOM/BOM，整目录可拷贝复刻小程序）

/** 格子类型：普通（1 次碎）/ 硬格（2 次碎）/ 钢格（击不碎只弹球） */
export type BrickType = 'normal' | 'hard' | 'steel';

/** 道具类型：分散（栏杆位置扇形 +3 球）/ 裂变（每球翻倍） */
export type PowerKind = 'split' | 'fission';

/** 一块格子：x/y 为中心坐标，w/h 为尺寸 */
export interface Brick {
  col: number;
  row: number;
  x: number;
  y: number;
  w: number;
  h: number;
  type: BrickType;
  /** 剩余耐久：普通 1 / 硬格 2 / 钢格 -1（永不耗尽） */
  hp: number;
  /** 硬格裂纹态：挨 1 次后保持到碎掉 */
  cracked: boolean;
  /** 受击闪白剩余时间（秒） */
  flashT: number;
  /** 受击缩放抖动剩余时间（秒） */
  shakeT: number;
  /** 裂纹贴图随机翻转/变体种子（固定图案随机翻转，渲染层消费） */
  crackSeed: number;
}

/** 一颗球：trail 为最近的轨迹点（x,y 扁平数组，渲染尾迹用）；stuck 表示停在栏杆上待发射 */
export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  trail: number[];
  stuck?: boolean;
}

/** 一个下落中的道具 */
export interface PowerUp {
  id: number;
  kind: PowerKind;
  x: number;
  y: number;
  vy: number;
  r: number;
}

/** 游戏阶段：aim 瞄准（球停栏杆上）/ play 进行中 / clearing 清屏慢动作 / over 失败结算 */
export type Phase = 'aim' | 'play' | 'clearing' | 'over';

/** 渲染层消费的事件（逻辑层只发不画） */
export type GameEvent =
  | { type: 'launch' }
  | { type: 'paddle'; x: number }
  | { type: 'hit'; x: number; y: number; kind: 'steel' | 'hard' }
  | { type: 'crack'; x: number; y: number }
  | { type: 'break'; x: number; y: number; brick: 'normal' | 'hard'; points: number; combo: number }
  | { type: 'catch'; kind: PowerKind; x: number; y: number }
  | { type: 'split'; count: number }
  | { type: 'fission'; count: number }
  | { type: 'clear'; levelId: number }
  | { type: 'over'; score: number; levelId: number; levelTime: number; peakBalls: number };

/** 每帧输入：x 为指针世界 x（栏杆跟随），aimX/aimY 为指针世界坐标（瞄准），launch 请求发射 */
export interface Input {
  x?: number | null;
  aimX?: number | null;
  aimY?: number | null;
  launch?: boolean;
}

/** 游戏状态（可 JSON 序列化，原地推进不复制） */
export interface GameState {
  levelId: number;
  phase: Phase;
  worldW: number;
  worldH: number;
  /** 栏杆中心 x 与尺寸 */
  paddleX: number;
  paddleY: number;
  paddleW: number;
  paddleH: number;
  /** 发射角（自竖直方向偏角，弧度，右为正） */
  aimAngle: number;
  balls: Ball[];
  bricks: Brick[];
  powerups: PowerUp[];
  /** 空间网格索引：cellKey -> brick 下标数组（砖 hp<=0 视为空，惰性跳过） */
  grid: Map<number, number[]>;
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  gridTop: number;
  score: number;
  combo: number;
  peakBalls: number;
  /** 本关用时（秒，aim/play 阶段累计） */
  levelTime: number;
  /** 清屏慢动作剩余时间（秒） */
  clearT: number;
  /** 本关球速（世界单位/秒） */
  speed: number;
  /** 固定步长累积器（帧率无关推进） */
  acc: number;
  /** 玩法随机数状态（mulberry32 内联推进：道具掉落、裂变方向），可序列化 */
  rngState: number;
  events: GameEvent[];
  nextId: number;
}

/** 存档适配器接口：网页传 localStorage 适配器，小程序传 wx 适配器 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}
