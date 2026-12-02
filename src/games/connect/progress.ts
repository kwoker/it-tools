// 进度与留存：关卡进度、段位、连续打卡、道具库存
// 存 JSON 到 KeyValueStore，网页/小程序共用

import type { KeyValueStore } from './types';
import { beijingDate } from './rng';

const KEY = 'it-tools:connect:progress';

export interface Progress {
  /** 已通关的最高关卡号 */
  maxLevel: number;
  /** 累计获得的星星 */
  stars: number;
  /** 最后打卡日期（北京时间 YYYY-MM-DD） */
  lastDay: string;
  /** 连续打卡天数 */
  streak: number;
  /** 每日挑战通关日期列表（只留最近 60 条） */
  dailyDone: string[];
  /** 道具库存：提示次数 */
  hints: number;
}

function fresh(): Progress {
  return { maxLevel: 0, stars: 0, lastDay: '', streak: 0, dailyDone: [], hints: 1 };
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

/** 完成普通关：推进关卡与星星 */
export function completeLevel(p: Progress, levelId: number, stars: number): Progress {
  // touchDay 先展开（它返回的是完整 p），再覆盖本关增量，否则会被旧值冲掉
  return {
    ...touchDay(p),
    maxLevel: Math.max(p.maxLevel, levelId),
    stars: p.stars + stars,
  };
}

/** 完成每日挑战：记打卡（同日只记一次） */
export function completeDaily(p: Progress, dateKey: string, stars: number): Progress {
  const touched = touchDay(p);
  return {
    ...touched,
    stars: touched.stars + stars,
    dailyDone: p.dailyDone.includes(dateKey) ? p.dailyDone : [...p.dailyDone, dateKey].slice(-60),
  };
}

/** 打卡：同一天不重复，断签则重置为 1 */
function touchDay(p: Progress) {
  const today = beijingDate();
  if (p.lastDay === today) return p;
  const yesterday = beijingDate(new Date(Date.now() - 86400000));
  return { ...p, lastDay: today, streak: p.lastDay === yesterday ? p.streak + 1 : 1 };
}

/** 段位：按累计星星升级 */
const RANKS = ['见习水工', '管道学徒', '漏水工匠', '通渠师傅', '水电大师', '接管宗师'];
export function rankOf(stars: number): string {
  const idx = Math.min(RANKS.length - 1, Math.floor(stars / 12));
  return RANKS[idx]!;
}

/** 分享奖励：每次分享加 1 个提示道具 */
export function grantShareReward(p: Progress): Progress {
  return { ...p, hints: p.hints + 1 };
}
