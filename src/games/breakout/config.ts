// 打格子 · 数值与手感参数集中地：调平衡只动这个文件
// 纯逻辑，零 DOM/BOM 依赖

import type { PowerKind } from './types';

/** 世界坐标系：固定宽高，渲染层按画布 letterbox 适配 */
export const WORLD = { w: 100, h: 140 };

/** 格子阵：像素马赛克风——格子是比小球大不了多少的小正方形，整块棋盘由大量小格拼出图案
 *  cols×cellW ≈ 81，阵区水平居中（WORLD_OFFSET_X）；cellW=cellH 保证格子是正方形像素 */
export const GRID = {
  cols: 22,
  cellW: 3.7,
  cellH: 3.7,
  gap: 0.3,
  top: 6,
  maxRows: 20,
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

/** 道具：dropRate 总掉率（击碎后），fissionShare 中裂变占比，其余为分散 */
export const POWERUP = {
  r: 2.3,
  fallSpeed: 17,
  dropRate: 0.15,
  fissionShare: 0.42,
} satisfies Record<string, number> & { kinds?: readonly PowerKind[] };

/** 计分：击碎基础分 × 连击系数；连击每层 +10%，触栏杆清零，封顶 ×3 */
export const SCORE = {
  normal: 10,
  hard: 20,
  crack: 5,
  comboStep: 0.1,
  comboCap: 3,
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
