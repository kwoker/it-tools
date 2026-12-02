// 无限关卡生成：关卡号 → 确定性布局，逆向生成保证每关有解
// 算法：随机 DFS 生成覆盖全图的树 → 树上取最长路径作主干 → 填管 → 随机旋转打乱

import { N, E, S, W, DIRS, opposite, dirBetween, type Direction, type Cell, type Level } from './types';
import { Rng, hashSeed } from './rng';

const DELTAS: Record<Direction, [number, number]> = {
  [N]: [-1, 0], [E]: [0, 1], [S]: [1, 0], [W]: [0, -1],
};

/** 难度曲线：网格从 3×3 平滑长到 8×8，每 8 关升一档 */
export function gridSizeForLevel(id: number): number {
  return Math.min(8, 3 + Math.floor((id - 1) / 8));
}

function inBounds(idx: number, dir: Direction, rows: number, cols: number): number {
  const r = Math.floor(idx / cols) + DELTAS[dir][0];
  const c = (idx % cols) + DELTAS[dir][1];
  if (r < 0 || r >= rows || c < 0 || c >= cols) return -1;
  return r * cols + c;
}

/** 随机 DFS 生成覆盖所有格子的生成树，返回每格的连通掩码 */
function spanningTree(rows: number, cols: number, rng: Rng): number[] {
  const total = rows * cols;
  const tree = new Array<number>(total).fill(0);
  const seen = new Array<boolean>(total).fill(false);
  const root = rng.int(total);
  seen[root] = true;
  const stack = [root];

  while (stack.length) {
    const cur = stack[stack.length - 1]!;
    const options: { dir: Direction; idx: number }[] = [];
    for (const d of DIRS) {
      const idx = inBounds(cur, d, rows, cols);
      if (idx >= 0 && !seen[idx]) options.push({ dir: d, idx });
    }
    if (!options.length) { stack.pop(); continue; }
    const pick = options[rng.int(options.length)]!;
    tree[cur] |= pick.dir;
    tree[pick.idx] |= opposite(pick.dir);
    seen[pick.idx] = true;
    stack.push(pick.idx);
  }
  return tree;
}

/** 在树上从 src 出发做 BFS，返回距离与前驱 */
function bfs(tree: number[], src: number, rows: number, cols: number) {
  const total = rows * cols;
  const dist = new Array<number>(total).fill(-1);
  const parent = new Array<number>(total).fill(-1);
  dist[src] = 0;
  const queue = [src];
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi]!;
    for (const d of DIRS) {
      if ((tree[cur]! & d) === 0) continue;
      const nb = inBounds(cur, d, rows, cols);
      if (nb < 0 || dist[nb] !== -1) continue;
      dist[nb] = dist[cur]! + 1;
      parent[nb] = cur;
      queue.push(nb);
    }
  }
  return { dist, parent };
}

/** 求树的直径两端，得到主干路径 */
function treeDiameter(tree: number[], rows: number, cols: number): number[] {
  const total = rows * cols;
  const a = bfs(tree, 0, rows, cols);
  let far = 0;
  for (let i = 1; i < total; i++) if (a.dist[i]! > a.dist[far]!) far = i;
  const b = bfs(tree, far, rows, cols);
  let end = far;
  for (let i = 0; i < total; i++) if (b.dist[i]! > b.dist[end]!) end = i;
  const path: number[] = [];
  for (let cur = end; cur !== -1; cur = b.parent[cur]!) path.push(cur);
  return path.reverse();
}

/** 顺时针旋转掩码 90°（N→E→S→W→N） */
function rotate(mask: number, times: number): number {
  let m = mask;
  for (let t = 0; t < times; t++) m = ((m << 1) & 0xf) | (m >>> 3);
  return m;
}

/** 组装一关：主干保证连通，其余格填干扰管，最后随机旋转打乱 */
function buildLevel(id: number, dailyKey: string, rows: number, cols: number, rng: Rng): Level {
  const total = rows * cols;
  const tree = spanningTree(rows, cols, rng);
  const path = treeDiameter(tree, rows, cols);
  const onPath = new Set(path);

  const solution = new Array<number>(total).fill(0);
  for (let i = 0; i < path.length; i++) {
    const cur = path[i]!;
    let mask = 0;
    // 管道开口要"从当前格指向邻居"，方向恰好与 dirBetween(邻居,当前) 相反
    if (i > 0) mask |= opposite(dirBetween(path[i - 1]!, cur, cols));
    if (i < path.length - 1) mask |= opposite(dirBetween(path[i + 1]!, cur, cols));
    solution[cur] = mask;
  }
  // 非主干格：随机 2~3 个口作干扰
  for (let i = 0; i < total; i++) {
    if (onPath.has(i)) continue;
    const a = DIRS[rng.int(4)]!;
    const b = DIRS[rng.int(4)]!;
    let mask = a | b;
    if (rng.next() < 0.2) mask |= DIRS[rng.int(4)]!;
    solution[i] = mask || N;
  }

  const cells: Cell[] = solution.map((correct, idx) => {
    let turns = rng.int(4);
    // 主干格开局不能已经正确，否则不用玩
    if (onPath.has(idx) && turns === 0) turns = 1 + rng.int(3);
    return { mask: rotate(correct, turns), solution: correct };
  });

  return { id, dailyKey, rows, cols, start: path[0]!, end: path[path.length - 1]!, cells, path };
}

/** 普通关：id 从 1 开始 */
export function generateLevel(id: number): Level {
  const size = gridSizeForLevel(id);
  return buildLevel(id, '', size, size, new Rng(hashSeed(`connect:${id}`)));
}

/** 每日挑战关：北京时间日期做种子，全天同题 */
export function generateDaily(dateKey: string): Level {
  const rng = new Rng(hashSeed(`connect:daily:${dateKey}`));
  const size = 5 + rng.int(2);
  return buildLevel(0, dateKey, size, size, rng);
}
