// 跳格子 · 手感参数集中地：调平衡只动这一个文件
// 单位约定：世界单位（渲染层按视口缩放），y 轴向上，块坐在地面 y=0

export const CONFIG = {
  /** 重力（单位/s²），决定抛物线的"重量感" */
  gravity: 100,

  /** 蓄力到满所需秒数，按住超过即封顶 */
  maxCharge: 1.2,

  /** 蓄力 p∈[0,1] → 跳距 L = minJump + p*(maxJump-minJump)（水平位移） */
  minJump: 10,
  maxJump: 75,

  /** 飞行时间随蓄力增长：T = flightBase + flightSpan*p（大跳滞空更久） */
  flightBase: 0.5,
  flightSpan: 0.25,

  /** 首块：顶面半径与块高 */
  startR: 9,
  startH: 4,

  /** 无尽生成：顶面半径随分数从 r0 收窄到 r1 */
  r0: 9,
  r1: 4.5,

  /** 中心距随分数从 gap0 拉大到 gap1（表面到表面的空隙），单块再乘 [0.85,1.15] 抖动 */
  gap0: 14,
  gap1: 34,

  /** 块高范围与相邻高度步进上限 */
  hMin: 2,
  hMax: 8,
  hStep: 2.5,

  /** 中心落点容差：距块中心 ≤ perfectR 判 PERFECT（连击） */
  perfectR: 1.4,

  /** 每次落地后路径转向 90° 的概率（左右随机） */
  turnChance: 0.18,

  /** 连击得分：2^combo，封顶 2^centerCap */
  centerCap: 5,

  /** 掉出屏幕的死亡线（y 低于此值必死） */
  deathY: -8,

  /** 场上保留的块数量（后方自动裁剪，防止数组无限增长） */
  keepTiles: 8,
} as const;
