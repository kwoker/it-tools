// 打格子 · 关卡布局：像素马赛克模板 + 关卡生成（选模板 → 填类型 → 钢格围死校验）
// 关卡号 → 固定种子 → 固定布局，无限关可复现；随机一律 mulberry32 按 (seed, rngPos) 流式取数
// 纯逻辑，零 DOM/BOM 依赖

import { GRID, DIFFICULTY } from './config';
import { rngFor, levelSeed, RNG_LAYOUT_SELECT, RNG_LAYOUT_FILL } from './rng';
import { SPRITES } from './sprites';
import type { Brick, BrickType } from './types';

/** 对外暴露模板库（自测消费；行宽可 ≤ GRID.cols，归一化后按 22 列居中） */
export const TEMPLATES = SPRITES;

export interface LevelData {
  bricks: Brick[];
  rows: number;
}

/** 模板行列数补齐后的宽度约定 */
const COLS = GRID.cols;

/** 归一化模板行：按 COLS 水平居中（形状自然宽度写在模板里，这里居中补空） */
function normalize(tpl: string[]): string[] {
  return tpl.map((row) => {
    const pad = Math.max(0, COLS - row.length);
    const left = Math.floor(pad / 2);
    return '.'.repeat(left) + row + '.'.repeat(Math.max(0, COLS - left - row.length));
  });
}

/** 难度参数：硬格占比与钢格点缀概率随关卡递增 */
function hardRatio(levelId: number): number {
  return Math.min(DIFFICULTY.hardCap, DIFFICULTY.hardBase + DIFFICULTY.hardStep * (levelId - 1));
}
function steelChance(levelId: number): number {
  return Math.min(DIFFICULTY.steelCap, DIFFICULTY.steelBase + DIFFICULTY.steelStep * (levelId - 1));
}

/**
 * 围死校验：从阵区下方的开阔区对「非钢格」细胞洪泛（可碎格视作可通行——会被逐个击碎），
 * 每个可碎格必须被洪泛到，否则说明被钢格完全封死 → 修掉相邻一枚钢格重试
 */
function validateAndFix(cells: BrickType[][], steelsFixed: boolean[][]): boolean[][] {
  const rows = cells.length;
  const flood = (): boolean[] => {
    const seen: boolean[] = new Array(rows * COLS).fill(false) as unknown as boolean[];
    const stack: number[] = [];
    // 起点：阵区外下方的整行开阔带（额外虚拟行，全部可达）
    for (let c = 0; c < COLS; c++) stack.push((rows - 1) * COLS + c);
    while (stack.length) {
      const key = stack.pop()!;
      if (seen[key]) continue;
      seen[key] = true;
      const r = Math.floor(key / COLS);
      const c = key % COLS;
      if (cells[r][c] === 'steel') continue; // 钢格不可通行
      const push = (rr: number, cc: number) => {
        if (rr < 0 || rr >= rows || cc < 0 || cc >= COLS) return;
        const k2 = rr * COLS + cc;
        if (!seen[k2] && cells[rr][cc] !== 'steel') stack.push(k2);
      };
      push(r - 1, c); push(r + 1, c); push(r, c - 1); push(r, c + 1);
    }
    return seen;
  };

  for (let attempt = 0; attempt < 8; attempt++) {
    const seen = flood();
    let dead: number | null = null;
    for (let r = 0; r < rows && dead === null; r++) {
      for (let c = 0; c < COLS; c++) {
        if (cells[r][c] === 'steel') continue;
        // 起点是 (rows-1, c)：即使该行是钢格也已标 seen，视为可达
        if (seen[r * COLS + c]) continue;
        dead = r * COLS + c;
        break;
      }
    }
    if (dead === null) return steelsFixed;
    // 修掉该格 8 邻域中的一枚钢格（优先模板点缀钢格，固定钢格最后才动）
    const r = Math.floor(dead / COLS);
    const c = dead % COLS;
    let fixedOne = false;
    const around: Array<[number, number]> = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      around.push([r + dr, c + dc]);
    }
    // 先试探修补缀钢格，再修固定钢格
    for (const pass of [false, true]) {
      for (const [rr, cc] of around) {
        if (rr < 0 || rr >= rows || cc < 0 || cc >= COLS) continue;
        if (cells[rr][cc] !== 'steel') continue;
        if (!pass && steelsFixed[rr][cc]) continue; // 第一轮只修点缀钢格
        cells[rr][cc] = 'normal';
        steelsFixed[rr][cc] = false;
        fixedOne = true;
        break;
      }
      if (fixedOne) break;
    }
    // 理论兜底：邻域没钢格却仍判死（不应发生）→ 退化为普通格继续下一轮
    if (!fixedOne) cells[r][c] = 'normal';
  }
  // 兜底：全清点缀与固定钢格（必然全可达）
  for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) {
    if (cells[r][c] === 'steel') { cells[r][c] = 'normal'; steelsFixed[r][c] = false; }
  }
  return steelsFixed;
}

/** 构建第 levelId 关布局（纯函数，同关恒定） */
export function buildLevel(levelId: number): LevelData {
  const seed = levelSeed(levelId);
  const rSel = rngFor(seed, RNG_LAYOUT_SELECT);
  const tpl = normalize(TEMPLATES[rSel.int(TEMPLATES.length)]!);
  const rows = tpl.length;

  // 类型填充：可碎位按难度抽硬格，再抽钢格点缀
  const rFill = rngFor(seed, RNG_LAYOUT_FILL);
  const cells: BrickType[][] = [];
  const steelsFixed: boolean[][] = [];
  let steelCount = 0;
  const hr = hardRatio(levelId);
  const sc = steelChance(levelId);
  for (let r = 0; r < rows; r++) {
    cells.push(new Array<BrickType>(COLS).fill('normal'));
    steelsFixed.push(new Array<boolean>(COLS).fill(false));
    for (let c = 0; c < COLS; c++) {
      const ch = tpl[r][c];
      if (ch === '.') continue;
      if (ch === '#') {
        cells[r][c] = 'steel';
        steelsFixed[r][c] = true;
        steelCount++;
      } else if (rFill.next() < hr) {
        cells[r][c] = 'hard';
      } else if (steelCount < DIFFICULTY.steelMax && rFill.next() < sc) {
        cells[r][c] = 'steel';
        steelCount++;
      }
    }
  }

  validateAndFix(cells, steelsFixed);

  // 生成砖块实例（坐标：阵区水平居中，从 gridTop 向下排）
  const bricks: Brick[] = [];
  const w = GRID.cellW - GRID.gap;
  const h = GRID.cellH - GRID.gap;
  let crackSeq = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < COLS; c++) {
      const type = cells[r][c];
      if (type === 'normal' && tpl[r][c] === '.') continue;
      bricks.push({
        col: c,
        row: r,
        x: (c + 0.5) * GRID.cellW + (WORLD_OFFSET_X),
        y: GRID.top + (r + 0.5) * GRID.cellH,
        w,
        h,
        type,
        hp: type === 'hard' ? 2 : 1,
        cracked: false,
        flashT: 0,
        shakeT: 0,
        crackSeed: (crackSeq = (crackSeq + 1) | 0) * 2654435761 >>> 0,
      });
    }
  }
  return { bricks, rows };
}

/** 阵区水平偏移：cols×cellW 在世界宽内居中（engine 同步使用） */
export const WORLD_OFFSET_X = (100 - COLS * GRID.cellW) / 2;
