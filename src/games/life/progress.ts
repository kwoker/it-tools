// 人生模拟本地存档：结局图鉴 + 最近一局（localStorage）

const KEY = 'mqdq-life-progress';

export interface LifeProgress {
  /** 已解锁结局 id */
  endings: string[];
  /** 最近一局（可继续） */
  last?: string;
}

export function loadProgress(store: Pick<Storage, 'getItem'>): LifeProgress {
  try {
    const raw = store.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as LifeProgress;
      return { endings: Array.isArray(p.endings) ? p.endings : [], last: p.last };
    }
  } catch {
    // 存档损坏则重新开始
  }
  return { endings: [] };
}

export function saveProgress(store: Pick<Storage, 'setItem'>, progress: LifeProgress): void {
  store.setItem(KEY, JSON.stringify(progress));
}

/** 结局解锁后写入图鉴 */
export function recordEnding(progress: LifeProgress, endingId: string): LifeProgress {
  if (!progress.endings.includes(endingId)) {
    return { ...progress, endings: [...progress.endings, endingId] };
  }
  return progress;
}
