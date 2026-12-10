// 进度与留存：每日战绩、连胜、累计统计
// 存 JSON 到 KeyValueStore，网页/小程序共用；touchDay 先展开避免 spread 顺序陷阱

import type { Progress, KeyValueStore, GameState } from './types';

/** 从存储读进度（损坏回落初始值） */
export function loadProgress(store: KeyValueStore): Progress {
  try {
    const raw = store.get('it-tools:guessword:progress');
    if (!raw) return fresh();
    return { ...fresh(), ...JSON.parse(raw) };
  } catch {
    return fresh();
  }
}

function fresh(): Progress {
  return { daily: {}, dailyStreak: 0, totalWins: 0, totalGames: 0 };
}

/** 写进度 */
export function saveProgress(store: KeyValueStore, p: Progress): void {
  store.set('it-tools:guessword:progress', JSON.stringify(p));
}

/** 一局结束（win/reveal/exhausted）时记录：更新每日战绩、连胜、累计
 * 连胜口径：按游戏内日期 s.day 判断「连续每天猜中」，与真实今天无关（自测可模拟任意日期） */
export function recordGame(p: Progress, s: GameState): Progress {
  const next = { ...p, daily: { ...p.daily } };
  next.totalGames += 1;
  if (s.endReason === 'win') next.totalWins += 1;

  if (s.mode === 'daily' && s.day) {
    const won = s.endReason === 'win';
    // 同日重玩不重复计入连胜（已记录过这一天且上次是赢，连胜保持）
    const prev = p.daily[s.day];
    const alreadyCounted = prev?.won === true;
    next.daily[s.day] = {
      steps: won ? s.guesses.length : -1,
      revealed: s.endReason === 'reveal',
      won,
    };
    // 连胜只由「连续不同的天都赢」推进：赢且这天还没计入过 → +1；这天没赢 → 清零
    if (won) {
      if (!alreadyCounted) next.dailyStreak = (p.dailyStreak || 0) + 1;
      // alreadyCounted：同日重玩又赢，连胜不变
    } else {
      next.dailyStreak = 0;
    }
    next.lastRecordDay = s.day;
  }
  return next;
}
