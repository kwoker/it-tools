// 割草幸存者 · 存档：最高关卡、累计击杀、最高连击
// 复用接水管的 KeyValueStore 接口，网页/小程序共用

import type { KeyValueStore } from './types';

const KEY = 'it-tools:survivor:progress';

export interface Progress {
  maxLevel: number; // 已通关的最高关卡号
  totalKills: number;
  bestCombo: number;
  runs: number;
}

function fresh(): Progress {
  return { maxLevel: 0, totalKills: 0, bestCombo: 0, runs: 0 };
}

export function loadProgress(store: KeyValueStore): Progress {
  try {
    const raw = store.get(KEY);
    if (!raw) return fresh();
    return { ...fresh(), ...JSON.parse(raw) };
  } catch { return fresh(); }
}

export function saveProgress(store: KeyValueStore, p: Progress): void {
  store.set(KEY, JSON.stringify(p));
}

/** 通关结算：推进关卡并累计数据 */
export function completeLevel(p: Progress, levelId: number, kills: number, combo: number): Progress {
  return {
    maxLevel: Math.max(p.maxLevel, levelId),
    totalKills: p.totalKills + kills,
    bestCombo: Math.max(p.bestCombo, combo),
    runs: p.runs + 1,
  };
}

/** 失败也记一局（不推进关卡） */
export function recordRun(p: Progress, kills: number, combo: number): Progress {
  return {
    ...p,
    totalKills: p.totalKills + kills,
    bestCombo: Math.max(p.bestCombo, combo),
    runs: p.runs + 1,
  };
}

/** 段位：按最高关卡命名 */
const RANKS = ['初出茅庐', '小试牛刀', '割草新秀', '清场能手', '万人敌', '无双战神'];
export function rankOf(level: number): string {
  return RANKS[Math.min(RANKS.length - 1, Math.floor(level / 2))]!;
}
