// 打格子 · 关卡布局：像素马赛克模板 + 种子变体 + 底部钢格口袋 + 关卡生成
// 关卡号 → 固定种子 → 固定布局，无限关可复现；随机一律 mulberry32 按 (seed, rngPos) 流式取数
// 纯逻辑，零 DOM/BOM 依赖
//
// 变体（rngPos=4）：镜像 / 局部删改 / 满屏背景填充——同模板不同关观感不同，循环多关不重样
// 口袋：由代码生成追加在图案行下方的钢格 U 槽，易进难出非永久囚笼（顶部开口恒空，球可弹出）

import { GRID, DIFFICULTY, VARIANT, POCKET } from './config';
import { rngFor, levelSeed, RNG_LAYOUT_SELECT, RNG_LAYOUT_FILL, RNG_LAYOUT_VARIANT } from './rng';
import { SPRITES } from './sprites';
import type { Brick, BrickType } from './types';

/** 对外暴露模板库（自测消费；行宽可 ≤ GRID.cols，归一化后按 cols 居中） */
export const TEMPLATES = SPRITES;

export interface LevelData {
  bricks: Brick[];
  rows: number;
  /** 本关是否带底部钢格口袋（自测消费） */
  hasPocket: boolean;
}

/** 模板行列数补齐后的宽度约定 */
const COLS = GRID.cols;

/** 归一化模板行：按 COLS 水平居中（形状自然宽度写在模板里，这里居中补空） */
function normalize(tpl: string[]): string[][] {
  return tpl.map((row) => {
    const pad = Math.max(0, COLS - row.length);
    const left = Math.floor(pad / 2);
    return ('.'.repeat(left) + row + '.'.repeat(Math.max(0, COLS - left - row.length))).split('');
  });
}

/** 难度参数：硬格占比与钢格点缀概率随关卡递增 */
function hardRatio(levelId: number): number {
  return Math.min(DIFFICULTY.hardCap, DIFFICULTY.hardBase + DIFFICULTY.hardStep * (levelId - 1));
}
function steelChance(levelId: number): number {
  return Math.min(DIFFICULTY.steelCap, DIFFICULTY.steelBase + DIFFICULTY.steelStep * (levelId - 1));
}
/** 口袋出现概率：随关递增，形成节奏变化 */
function pocketChance(levelId: number): number {
  return Math.min(POCKET.chanceCap, POCKET.chanceBase + POCKET.chanceStep * (levelId - 1));
}

/**
 * 围死校验：从阵区最底行对「非钢格」细胞洪泛（可碎格与空格视作可通行——可碎格会被逐个击碎、空格本就无砖），
 * 每个可碎格必须被洪泛到，否则说明被钢格完全封死 → 修掉相邻一枚钢格重试。
 * 底行若被口袋底板（全钢格）占据，洪泛仍可从口袋两侧的空列进入并绕行/穿开口到达上方可碎格。
 */
function validateAndFix(cells: BrickType[][], steelsFixed: boolean[][]): boolean[][] {
  const rows = cells.length;
  const flood = (): boolean[] => {
    const seen: boolean[] = new Array(rows * COLS).fill(false) as unknown as boolean[];
    const stack: number[] = [];
    // 起点：最底行的非钢格细胞（口袋底行全钢格时，两侧空列即入口）
    for (let c = 0; c < COLS; c++) if (cells[rows - 1][c] !== 'steel') stack.push((rows - 1) * COLS + c);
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
        if (seen[r * COLS + c]) continue;
        dead = r * COLS + c;
        break;
      }
    }
    if (dead === null) return steelsFixed;
    // 修掉该格 8 邻域中的一枚钢格（优先模板点缀钢格，口袋/模板固定钢格最后才动）
    const r = Math.floor(dead / COLS);
    const c = dead % COLS;
    let fixedOne = false;
    const around: Array<[number, number]> = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      around.push([r + dr, c + dc]);
    }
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
    if (!fixedOne) cells[r][c] = 'normal';
  }
  // 兜底：全清点缀与固定钢格（必然全可达）
  for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) {
    if (cells[r][c] === 'steel') { cells[r][c] = 'normal'; steelsFixed[r][c] = false; }
  }
  return steelsFixed;
}

/** 生成底部钢格口袋的字符行（追加在图案下方）。返回 cols 宽的字符行数组（'#' 钢格 / '.' 空） */
function buildPocketRows(r: Rng4): string[][] {
  const innerW = POCKET.minInnerW + r.int(POCKET.maxInnerW - POCKET.minInnerW + 1);
  const depth = POCKET.minDepth + r.int(POCKET.maxDepth - POCKET.minDepth + 1);
  const totalW = innerW + 2; // 含左右两壁
  const left = Math.floor((COLS - totalW) / 2);
  // 开口居中、比内腔窄：檐口挡住大部分朝上路径，球偶尔对准开口才弹出
  const mouthL = left + 1 + Math.floor((innerW - POCKET.mouthW) / 2);

  const rowsArr: string[][] = [];
  // 檐口行：除中部开口外全钢格（形成内伸的檐，让球难出）
  const lip = new Array<string>(COLS).fill('.');
  for (let lc = 0; lc < totalW; lc++) {
    const g = left + lc;
    lip[g] = g >= mouthL && g < mouthL + POCKET.mouthW ? '.' : '#';
  }
  rowsArr.push(lip);
  // 内腔行：仅左右壁为钢格，内部为空（球在此反复弹跳）
  for (let d = 0; d < depth; d++) {
    const cav = new Array<string>(COLS).fill('.');
    cav[left] = '#';
    cav[left + totalW - 1] = '#';
    rowsArr.push(cav);
  }
  // 底板行：内腔宽全钢格封底
  const floor = new Array<string>(COLS).fill('.');
  for (let lc = 0; lc < totalW; lc++) floor[left + lc] = '#';
  rowsArr.push(floor);
  return rowsArr;
}

/** 变体随机流的轻量类型（避免在签名里暴露完整 Rng 类） */
interface Rng4 { int(n: number): number; next(): number; }

/** 构建第 levelId 关布局（纯函数，同关恒定） */
export function buildLevel(levelId: number): LevelData {
  const seed = levelSeed(levelId);
  const rSel = rngFor(seed, RNG_LAYOUT_SELECT);
  const rVar = rngFor(seed, RNG_LAYOUT_VARIANT);

  // 选模板 + 居中归一化
  let grid = normalize(TEMPLATES[rSel.int(TEMPLATES.length)]!);

  // 变体①：水平镜像（非对称图案翻转出新观感）
  if (rVar.next() < VARIANT.mirrorChance) grid = grid.map((row) => row.slice().reverse());

  // 变体②：局部删改（随机删掉少量可碎格制造破损感）
  if (rVar.next() < VARIANT.chipChance) {
    const ratio = VARIANT.chipMinRatio + rVar.next() * (VARIANT.chipMaxRatio - VARIANT.chipMinRatio);
    for (const row of grid) {
      for (let c = 0; c < COLS; c++) if (row[c] === 'o' && rVar.next() < ratio) row[c] = '.';
    }
  }

  // 变体③：满屏背景填充（图案外空白撒可碎格，图案靠密度差仍可辨）
  if (rVar.next() < VARIANT.fillChance) {
    const ratio = VARIANT.fillMinRatio + rVar.next() * (VARIANT.fillMaxRatio - VARIANT.fillMinRatio);
    for (const row of grid) {
      for (let c = 0; c < COLS; c++) if (row[c] === '.' && rVar.next() < ratio) row[c] = 'o';
    }
  }

  // 追加底部口袋（由种子决定本关是否带；行数受绝对上限约束）
  const hasPocket = rVar.next() < pocketChance(levelId);
  if (hasPocket) {
    const pr = buildPocketRows(rVar);
    if (grid.length + pr.length <= GRID.maxTotalRows) grid = grid.concat(pr);
  }
  const rows = grid.length;

  // 类型填充：可碎位按难度抽硬格，再抽钢格点缀；'#'（模板固定钢格/口袋）直接固定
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
      const ch = grid[r][c];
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
      if (type === 'normal' && grid[r][c] === '.') continue; // 空位不生成砖（含口袋内腔）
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
  return { bricks, rows, hasPocket };
}

/** 阵区水平偏移：cols×cellW 在世界宽内居中（engine 同步使用） */
export const WORLD_OFFSET_X = (100 - COLS * GRID.cellW) / 2;
