// 打格子 · 数值与手感参数集中地：调平衡只动这个文件
// 纯逻辑，零 DOM/BOM 依赖

import type { PowerKind } from './types';

/** 世界坐标系：固定宽高，渲染层按画布 letterbox 适配 */
export const WORLD = { w: 100, h: 140 };

/** 格子阵：像素马赛克风——格子是比小球大不了多少的小正方形，整块棋盘由大量小格拼出图案
 *  cols×cellW ≈ 91，阵区水平居中（WORLD_OFFSET_X）；cellW=cellH 保证格子是正方形像素
 *  细化一档：26 列 × 3.5 cell，格子/球直径比 ≈1.3（保持马赛克观感），同图案铺得更满 */
export const GRID = {
  cols: 26,
  cellW: 3.5,
  cellH: 3.5,
  gap: 0.2,
  top: 6,
  /** 图案部分的最大行数（不含口袋） */
  maxRows: 26,
  /** 图案 + 口袋的绝对行数上限：底行 y = top + 32×cellH ≈ 118，仍留出与栏杆（y≈131）的缓冲，避免口袋贴到栏杆 */
  maxTotalRows: 32,
};

/** 栏杆（拖拽控制）：y 为中心高度；maxDeflect 是边缘最大偏角（约 65°，用户口径 60~70°） */
export const PADDLE = {
  w: 22,
  h: 2.6,
  y: WORLD.h - 9,
  /** 命中位置 → 偏角：中心 0°，最边一格 maxDeflect（弧度） */
  maxDeflect: (65 * Math.PI) / 180,
};

/** 球：baseSpeed 起始速度（轻快不飘，实测偏慢后上调约 +20%），speedGrowth 每关增速，speedCap 总倍率上限 */
export const BALL = {
  r: 1.35,
  baseSpeed: 55,
  speedGrowth: 0.065,
  speedCap: 2.4,
};

/** 物理固定步长（帧率无关）；球位移超过 maxSubstepDist 时再分子步进防穿透 */
export const PHYS = {
  step: 1 / 120,
  maxSubstepDist: 0.9,
};

/** 道具：dropRate 总掉率（击碎后），fissionShare 中裂变占比，其余为分散
 *  口径：目标每关 2~3 次裂变 → 期望裂变数 = 可碎格数 × dropRate × fissionShare ≈ 2.5
 *  满屏可碎格约 450+，dropRate ≈ 2.5 / 450 / 0.42 ≈ 0.013；自测按结果指标校准 */
export const POWERUP = {
  r: 2.3,
  fallSpeed: 17,
  dropRate: 0.013,
  fissionShare: 0.6,
} satisfies Record<string, number> & { kinds?: readonly PowerKind[] };

/** 关卡种子变体：同模板不同关产生不同观感（无限关循环不重样）
 *  三种独立变体叠加，各由变体随机流（rngPos=4）决定是否生效 */
export const VARIANT = {
  /** 水平镜像概率：非对称图案翻转出新观感 */
  mirrorChance: 0.5,
  /** 局部删改概率：随机删掉少量可碎格制造破损感 */
  chipChance: 0.6,
  chipMinRatio: 0.02,
  chipMaxRatio: 0.06,
  /** 满屏背景填充概率：图案外空白撒可碎格（图案靠密度差仍可辨） */
  fillChance: 0.5,
  fillMinRatio: 0.1,
  fillMaxRatio: 0.22,
};

/** 底部钢格口袋：由代码生成追加在图案行下方，球落入反复弹跳延长霸屏时间
 *  易进难出非永久囚笼：顶部开口恒空（永不封闭），开口比内腔窄（檐挡路），球偶尔对准开口才弹出 */
export const POCKET = {
  /** 口袋出现概率：随关递增，形成节奏变化 */
  chanceBase: 0.35,
  chanceStep: 0.02,
  chanceCap: 0.6,
  /** 内腔结构（cell 单位）：宽 8~12、深 3~4，由种子在范围内取 */
  minInnerW: 8,
  maxInnerW: 12,
  minDepth: 3,
  maxDepth: 4,
  /** 开口宽度（cell）：居中，比内腔窄——檐挡住大部分朝上路径 */
  mouthW: 4,
};

/** 清屏收尾：慢动作倍率与时长（爽感收尾：清屏瞬间慢动作 + 渲染层震屏） */
export const CLEAR = {
  slowScale: 0.3,
  duration: 1.5,
};

/** 烟花时刻阈值：球数 ≥ 此值渲染层进入烟花色调（逻辑层不使用，集中放这便于调） */
export const FIREWORK_BALLS = 60;

/** 关卡难度曲线：硬格/钢格占比随关卡递增 */
export const DIFFICULTY = {
  hardBase: 0.06,
  hardStep: 0.03,
  hardCap: 0.5,
  steelBase: 0.02,
  steelStep: 0.012,
  steelCap: 0.14,
  /** 钢格绝对数量上限（含模板固定钢格之外的点缀） */
  steelMax: 10,
};

/** 瞄准锥角：发射/裂变随机方向的最大自竖直偏角（避免朝下发球秒丢）
 *  发射瞄准口径：上半平面 30°~150°（即自竖直 ±60°），不允许朝下 */
export const AIM = {
  maxAngle: (60 * Math.PI) / 180,
  /** 分散道具扇形展开角（±，弧度） */
  fanSpread: (50 * Math.PI) / 180,
};

/** 球尾迹：每球记录的点数（x,y 扁平），渲染层画尾迹 */
export const TRAIL_POINTS = 10;
