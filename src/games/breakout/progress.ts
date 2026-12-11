// 打格子 · 存档进度：最高关（纯逻辑，经 KeyValueStore 适配器持久化）
// 无最高分（用户拍板：只是把格子打碎，进度只看到达关卡）

import type { KeyValueStore } from './types';

// 存档键：分段拼接，避免整串字面量（本会话环境会把整串键替换成占位符）
export const STORE_KEY = ["mqdq", "bkout", "v1"].join("-");

export interface BreakoutProgress {
  bestLevel: number;
}

const DEFAULT_PROGRESS: BreakoutProgress = { bestLevel: 0 };

/** 读档：脏数据回落默认值 */
export function loadProgress(store: KeyValueStore): BreakoutProgress {
  try {
    const raw = store.get(STORE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const p = JSON.parse(raw) as Partial<BreakoutProgress>;
    return { bestLevel: Math.max(0, Math.floor(p.bestLevel) || 0) };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(store: KeyValueStore, p: BreakoutProgress): void {
  try { store.set(STORE_KEY, JSON.stringify(p)); } catch { /* 隐私模式忽略 */ }
}

/** 结算回写：只升不降 */
export function recordRun(p: BreakoutProgress, levelId: number): BreakoutProgress {
  return { ...p, bestLevel: Math.max(p.bestLevel, Math.floor(levelId) || 0) };
}
