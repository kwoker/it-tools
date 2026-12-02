// 接水管通电 · 纯逻辑层类型定义（零 DOM/BOM 依赖，网页与小程序共用）

// 四个方向的位掩码，用位运算判断管道连通性
export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;
export const DIRS = [N, E, S, W] as const;
export type Direction = (typeof DIRS)[number];

export const opposite = (d: Direction): Direction =>
  d === N ? S : d === S ? N : d === E ? W : E; // N↔S、E↔W

/** 两格之间从 from 指向 to 的方向 */
export function dirBetween(from: number, to: number, cols: number): Direction {
  const dr = Math.floor(to / cols) - Math.floor(from / cols);
  const dc = (to % cols) - (from % cols);
  return dr === -1 ? N : dr === 1 ? S : dc === 1 ? E : W;
}

export interface Point {
  r: number;
  c: number;
}

export interface Cell {
  /** 当前朝向的连通掩码 */
  mask: number;
  /** 生成时的正确朝向，用于提示道具 */
  solution: number;
}

export interface Level {
  /** 关卡编号，从 1 开始；每日挑战关为 0 */
  id: number;
  /** 每日挑战关的日期标记，普通关为空 */
  dailyKey: string;
  rows: number;
  cols: number;
  start: Point;
  end: Point;
  /** 按行优先展开的格子数组 */
  cells: Cell[];
  /** 生成时起点到终点的参考路径，用于提示与调试 */
  path: number[];
}

export interface GameState {
  level: Level;
  /** 已旋转次数（步数） */
  moves: number;
  /** 已用提示次数 */
  hintsUsed: number;
  /** 本次开局时间戳 */
  startedAt: number;
  won: boolean;
}

/** KeyValue 存储接口：网页传 localStorage 适配器，小程序传 wx.setStorageSync 适配器 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}
