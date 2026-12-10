// 猜词游戏 · 核心引擎（纯逻辑零 DOM，整目录可拷贝复刻小程序）
// 关键约定：状态原地可变 + 返回事件（渲染层按需播动画）；随机一律走 rng 按 (seed, rngPos) 流式取数

import type { GameState, GameMode, GuessRecord, Hint, HintKind, VectorData } from './types';
import { CONFIG } from './config';
import { Rng, beijingDate, dateSeed } from './rng';
import { similarityPct, topK, indexOfWord } from './vectors';

/** 猜测事件：渲染层播温度条动画 + 插入列表 */
export interface GuessEvent {
  type: 'guess';
  record: GuessRecord;
  /** 本次是否猜中目标词（pct=100） */
  hit: boolean;
  /** 本局是否因此结束 */
  over: boolean;
}

/** 引擎顶层：持有目标词候选池，供换词/每日/成语取词 */
export interface Engine {
  /** 普通模式目标词池 */
  targets: string[];
  /** 成语模式目标词池 */
  idioms: string[];
  /** 每日一词：日期 -> 目标词（按种子确定性映射） */
  dailyTarget(date: string): string;
}

/** 从候选池建引擎（词表资源由页面层传入，与向量数据同源，保证每个候选词都有向量） */
export function createEngine(targets: string[], idioms: string[]): Engine {
  return {
    targets,
    idioms,
    dailyTarget(date: string): string {
      // 按日期种子确定性选词：同一天所有人同词
      const rng = new Rng(dateSeed(date));
      return targets[rng.int(targets.length)];
    },
  };
}

/** 新建一局状态（不自动取词，由 newGame 决定目标词） */
function freshState(mode: GameMode, target: string, rng: Rng, day = ''): GameState {
  const { state, pos } = rng.save();
  return {
    rngState: state,
    rngPos: pos,
    mode,
    target,
    guesses: [],
    steps: CONFIG.MAX_STEPS,
    over: false,
    endReason: '',
    hintsUsed: 0,
    day,
  };
}

/** 开始普通模式新局 */
export function newNormalGame(engine: Engine, rng: Rng): GameState {
  const target = engine.targets[rng.int(engine.targets.length)];
  return freshState('normal', target, rng);
}

/** 开始成语模式新局 */
export function newIdiomGame(engine: Engine, rng: Rng): GameState {
  const target = engine.idioms[rng.int(engine.idioms.length)];
  return freshState('idiom', target, rng);
}

/** 开始每日模式新局（目标词由日期种子固定） */
export function newDailyGame(engine: Engine, date = beijingDate()): GameState {
  const target = engine.dailyTarget(date);
  const rng = new Rng(dateSeed(date + ':play')); // 玩家侧随机流与选词流分离，避免消耗影响选词
  const s = freshState('daily', target, rng, date);
  return s;
}

/** 从存档恢复随机流（续玩用） */
export function restoreRng(s: GameState): Rng {
  return Rng.load(s.rngState, s.rngPos);
}

/** 同步随机流状态回存档（每次消耗随机后调用） */
export function syncRng(s: GameState, rng: Rng): void {
  const { state, pos } = rng.save();
  s.rngState = state;
  s.rngPos = pos;
}

/** 猜一个词：词库外返回 0.0000% 但仍消耗 1 步（与原版一致：不存在=0）
 * 返回猜测事件；步数耗尽自动结束本局 */
export function guessWord(s: GameState, word: string, vectors: VectorData): GuessEvent {
  if (s.over) return { type: 'guess', record: { word, pct: CONFIG.UNKNOWN_PCT, order: s.guesses.length + 1 }, hit: false, over: true };
  if (s.steps <= 0) return { type: 'guess', record: { word, pct: CONFIG.UNKNOWN_PCT, order: s.guesses.length + 1 }, hit: false, over: true };

  const pct = similarityPct(vectors, word, s.target);
  const order = s.guesses.length + 1;
  s.guesses.push({ word, pct, order });
  s.steps -= 1;

  const hit = word === s.target || pct >= 100;
  if (hit) {
    s.over = true;
    s.endReason = 'win';
  } else if (s.steps <= 0) {
    s.over = true;
    s.endReason = 'exhausted';
  }
  return { type: 'guess', record: { word, pct, order }, hit, over: s.over };
}

/** 加步数：本期点击直接 +10 无上限（未来接看广告逻辑在此处留口） */
export function addSteps(s: GameState): void {
  s.steps += CONFIG.ADD_STEPS;
  // 若之前因步数耗尽结束，加步后复活（本期允许；未来广告复活逻辑同此入口）
  if (s.over && s.endReason === 'exhausted') {
    s.over = false;
    s.endReason = '';
  }
}

/** 看答案：揭晓目标词并结束本局（不消耗步数，但记为未猜中） */
export function revealAnswer(s: GameState): string {
  s.over = true;
  s.endReason = 'reveal';
  return s.target;
}

/** 生成提示（每局限 CONFIG.MAX_HINTS 次）。
 * kind 抽签按玩家已猜情况挑最有用的一种，随机性走 rng 流
 * 返回 null 表示提示次数已用尽 */
export function getHint(s: GameState, vectors: VectorData, rng: Rng, engine: Engine): Hint | null {
  if (s.hintsUsed >= CONFIG.MAX_HINTS) return null;
  if (s.over) return null;

  s.hintsUsed += 1;
  const targetIdx = indexOfWord(vectors, s.target);
  const guessedWords = new Set(s.guesses.map((g) => g.word));

  // 候选提示种类，按信息量排序后由 rng 抽一种（已猜 0 次时 category 无从谈起，过滤掉）
  const kinds: HintKind[] = [];
  if (s.guesses.length > 0) kinds.push('category');
  kinds.push('initial');
  kinds.push('neighbor');

  const kind = kinds[rng.int(kinds.length)];
  syncRng(s, rng);

  switch (kind) {
    case 'category': {
      // 取玩家猜过的词里与目标最近的一个，提示「属于同类」
      const near = topK(vectors, targetIdx, 5, new Set())
        .filter((r) => guessedWords.has(r.word));
      if (near.length > 0) {
        const w = near[0].word;
        const ord = s.guesses.find((g) => g.word === w)?.order ?? 1;
        return { kind, text: `目标词与你第 ${ord} 次猜测「${w}」属于同类` };
      }
      return { kind, text: `目标词是一个常见${guessCategory(s.target, engine)}` };
    }
    case 'initial': {
      // 距离目标最近的未猜词的首字（给个模糊方向）
      const near = topK(vectors, targetIdx, 30, new Set())
        .find((r) => !guessedWords.has(r.word));
      if (near) {
        return { kind, text: `距离目标最近的未猜词，首字是「${near.word[0]}」` };
      }
      return { kind: 'neighbor', text: `词库里与目标最相近的词是「${topK(vectors, targetIdx, 1)[0]?.word ?? '无'}」` };
    }
    case 'neighbor': {
      // 与目标最相近的词（模糊指向，玩家可顺藤摸瓜）
      const near = topK(vectors, targetIdx, 1)[0];
      return { kind, text: `词库里与目标很相近的词是「${near?.word ?? '无'}」（它不是答案）` };
    }
  }
}

/** 粗略分类（category 提示的兜底文案，无需精确） */
function guessCategory(target: string, engine: Engine): string {
  // 引擎不带分类信息，这里用一个极简启发：按目标词是否在成语池判断
  if (engine.idioms.includes(target)) return '成语';
  return '常用词';
}

/** 赛后复盘：距离答案最近的 N 个词（猜中/看答案/步数耗尽后调用） */
export function review(vectors: VectorData, target: string, n = CONFIG.REVIEW_TOP_N) {
  const idx = indexOfWord(vectors, target);
  if (idx < 0) return [];
  return topK(vectors, idx, n);
}

/** 按关联度降序的猜测列表（渲染层直接用） */
export function sortedGuesses(s: GameState): GuessRecord[] {
  return [...s.guesses].sort((a, b) => b.pct - a.pct);
}

/** 战绩图文本（emoji 网格风格，类似 Wordle 分享）
 * 每条猜测按 pct 分档：≥80 高温🟥 / ≥50 中温🟧 / ≥20 低温🟨 / <20 冷🟦 / 未猜中目标⬜ */
export function shareText(s: GameState, date = ''): string {
  const head = s.mode === 'daily'
    ? `我要做高手 · 每日一词 ${date || s.day}`
    : `我要做高手 · ${s.mode === 'idiom' ? '成语模式' : '普通模式'}`;
  const result = s.endReason === 'win'
    ? `猜中！用了 ${s.guesses.length} 步`
    : s.endReason === 'reveal'
      ? '看了答案'
      : '步数耗尽';
  const grid = s.guesses.map((g) => {
    if (g.pct >= 80) return '🟥';
    if (g.pct >= 50) return '🟧';
    if (g.pct >= 20) return '🟨';
    return '🟦';
  });
  // 目标词若在网格里标 ⬜ 占位（保持网格整齐），实际猜中即最后一格
  const line = grid.join('');
  return `${head}\n${result}\n${line}\n步骤 ${s.guesses.length}/${CONFIG.MAX_STEPS} + 加步`;
}
