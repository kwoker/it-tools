// 游戏状态机：旋转、通电判定、提示道具、胜负
// 纯逻辑，零 DOM/BOM；网页与小程序共用

import { N, E, S, W, DIRS, type Level, type GameState } from './types';
import { generateLevel, generateDaily } from './level';

export function newGame(level: Level): GameState {
  return { level, moves: 0, hintsUsed: 0, startedAt: Date.now(), won: false };
}

export function startLevel(id: number): GameState {
  return newGame(generateLevel(id));
}

export function startDaily(dateKey: string): GameState {
  return newGame(generateDaily(dateKey));
}

/** 旋转指定格 90°，返回新状态（不修改原对象） */
export function rotateCell(state: GameState, idx: number): GameState {
  if (state.won || idx < 0 || idx >= state.level.cells.length) return state;
  const cells = state.level.cells.slice();
  const cur = cells[idx]!;
  const mask = ((cur.mask << 1) & 0xf) | (cur.mask >>> 3);
  cells[idx] = { ...cur, mask };
  return { ...state, level: { ...state.level, cells }, moves: state.moves + 1 };
}

/** 从起点 BFS 通电，返回通电格子索引集合；连通只认"双方开口互相对上" */
export function energized(state: GameState): Set<number> {
  const { level } = state;
  const seen = new Set<number>([level.start]);
  const queue = [level.start];
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi]!;
    const r = Math.floor(cur / level.cols);
    const c = cur % level.cols;
    for (const d of DIRS) {
      if ((level.cells[cur]!.mask & d) === 0) continue;
      const nr = r + (d === N ? -1 : d === S ? 1 : 0);
      const nc = c + (d === E ? 1 : d === W ? -1 : 0);
      if (nr < 0 || nr >= level.rows || nc < 0 || nc >= level.cols) continue;
      const nb = nr * level.cols + nc;
      if (seen.has(nb)) continue;
      if ((level.cells[nb]!.mask & oppositeDir(d)) === 0) continue;
      seen.add(nb);
      queue.push(nb);
    }
  }
  return seen;
}

function oppositeDir(d: number): number {
  return d === N ? S : d === S ? N : d === E ? W : E;
}

/** 通关判定：终点通电即胜 */
export function checkWin(state: GameState): GameState {
  if (state.won) return state;
  return energized(state).has(state.level.end) ? { ...state, won: true } : state;
}

/** 提示：摆正参考路径上第一个还没摆对的格子 */
export function useHint(state: GameState): GameState {
  if (state.won) return state;
  const { level } = state;
  for (const idx of level.path) {
    const cell = level.cells[idx]!;
    if (cell.mask !== cell.solution) {
      const cells = level.cells.slice();
      cells[idx] = { ...cell, mask: cell.solution };
      return { ...state, level: { ...level, cells }, hintsUsed: state.hintsUsed + 1 };
    }
  }
  return state;
}

/** 结算：通关后按步数、提示、用时计算星级（1~3 星） */
export function result(state: GameState) {
  const { level, moves, hintsUsed, startedAt } = state;
  const seconds = (Date.now() - startedAt) / 1000;
  // 最优步数 ≈ 需要旋转的格子数；超出越少、用时越短、不用提示 → 星级越高
  let stars = 3;
  if (hintsUsed > 0 || moves > level.path.length * 3 || seconds > 180) stars = 2;
  if (hintsUsed > 1 || moves > level.path.length * 5 || seconds > 360) stars = 1;
  return { stars, seconds: Math.round(seconds), moves, hintsUsed };
}

/** 重新洗牌：回到初始布局但保留关卡（用于"重来"按钮） */
export function restart(state: GameState): GameState {
  return state.level.id > 0
    ? startLevel(state.level.id)
    : startDaily(state.level.dailyKey);
}
