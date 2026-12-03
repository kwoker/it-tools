// 留存统计：最高分/总局数/总跳数/最高连击 + 选中皮肤，存 JSON 到 KeyValueStore
// 网页/小程序共用，小游戏局末调 record()

import { defaultSkinId, SKINS } from './skins';
import type { KeyValueStore } from './types';

const KEY = 'it-tools:jump:progress';

export interface Progress {
  /** 历史最高分 */
  best: number;
  /** 玩过的总局数（死亡一局算一局） */
  games: number;
  /** 累计成功跳上的格子数 */
  jumps: number;
  /** 单局最高连击 */
  bestCombo: number;
  /** 当前选中的皮肤 id */
  skin: string;
}

export const emptyProgress = (): Progress => ({
  best: 0,
  games: 0,
  jumps: 0,
  bestCombo: 0,
  skin: defaultSkinId,
});

/** 读档：损坏/缺失时返回全新进度；皮肤 id 脏数据回落默认款 */
export function loadProgress(store: KeyValueStore): Progress {
  try {
    const raw = store.get(KEY);
    if (!raw) return emptyProgress();
    const p = JSON.parse(raw) as Partial<Progress>;
    const skin = typeof p.skin === 'string' && SKINS.some((s) => s.id === p.skin) ? p.skin : defaultSkinId;
    return {
      best: Number(p.best) || 0,
      games: Number(p.games) || 0,
      jumps: Number(p.jumps) || 0,
      bestCombo: Number(p.bestCombo) || 0,
      skin,
    };
  } catch {
    return emptyProgress();
  }
}

/** 一局死亡后结算：返回是否刷新最高分 */
export function record(
  store: KeyValueStore,
  prev: Progress,
  score: number,
  jumps: number,
  maxCombo: number,
): { next: Progress; newBest: boolean } {
  const newBest = score > prev.best;
  // 先展开 prev 再覆盖：皮肤等字段不能被冲掉（对象 spread 顺序陷阱）
  const next: Progress = newBest
    ? { ...prev, best: score, games: prev.games + 1, jumps: prev.jumps + jumps, bestCombo: Math.max(prev.bestCombo, maxCombo) }
    : { ...prev, games: prev.games + 1, jumps: prev.jumps + jumps, bestCombo: Math.max(prev.bestCombo, maxCombo) };
  try {
    store.set(KEY, JSON.stringify(next));
  } catch { /* 写失败不影响游戏 */
  }
  return { next, newBest };
}

/** 换皮肤：立即持久化（无需等死亡结算） */
export function saveSkin(store: KeyValueStore, prev: Progress, skin: string): Progress {
  const next: Progress = { ...prev, skin };
  try {
    store.set(KEY, JSON.stringify(next));
  } catch { /* 写失败不影响游戏 */
  }
  return next;
}
