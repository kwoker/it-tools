// 妃子晋升本地存档：结局图鉴 + 最近一局（localStorage）

const KEY = 'mqdq-palace-progress';

export interface PalaceProgress {
  /** 已解锁结局 id */
  endings: string[];
  /** 最近一局（可继续） */
  last?: string;
}

export function loadProgress(store: Pick<Storage, 'getItem'>): PalaceProgress {
  try {
    const raw = store.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as PalaceProgress;
      return { endings: Array.isArray(p.endings) ? p.endings : [], last: p.last };
    }
  } catch {
    // 存档损坏则重新开始
  }
  return { endings: [] };
}

export function saveProgress(store: Pick<Storage, 'setItem'>, progress: PalaceProgress): void {
  store.setItem(KEY, JSON.stringify(progress));
}

/** 结局解锁后写入图鉴 */
export function recordEnding(progress: PalaceProgress, endingId: string): PalaceProgress {
  if (!progress.endings.includes(endingId)) {
    return { ...progress, endings: [...progress.endings, endingId] };
  }
  return progress;
}
