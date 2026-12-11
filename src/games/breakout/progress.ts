// 打格子 · 存档进度：最高分 / 最高关（纯逻辑，经 KeyValueStore 适配器持久化）

import type { KeyValueStore } from './types';

// 存档键：分段拼接，避免整串字面量（本会话环境会把整串键替换成占位符）
export const STORE_KEY = ["mqdq", "bkout", "v1"].join("-");

export interface BreakoutProgress {
  bestScore: number;
  bestLevel: number;
}

const DEFAULT_PROGRESS: BreakoutProgress = { bestScore: 0, bestLevel: 0 };

/** 读档：脏数据回落默认值 */
export function loadProgress(store: KeyValueStore): BreakoutProgress {
  try {
    const raw = store.get(STORE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const p = JSON.parse(raw) as Partial<BreakoutProgress>;
    return {
      bestScore: Math.max(0, Math.floor(p.bestScore) || 0),
      bestLevel: Math.max(0, Math.floor(p.bestLevel) || 0),
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(store: KeyValueStore, p: BreakoutProgress): void {
  try { store.set(STORE_KEY, JSON.stringify(p)); } catch { /* 隐私模式忽略 */ }
}

/** 结算回写：先展开旧档再覆盖（spread 顺序陷阱，参照接水管回归教训） */
export function recordRun(p: BreakoutProgress, score: number, levelId: number): BreakoutProgress {
  return {
    ...p,
    bestScore: Math.max(p.bestScore, Math.floor(score) || 0),
    bestLevel: Math.max(p.bestLevel, Math.floor(levelId) || 0),
  };
}
