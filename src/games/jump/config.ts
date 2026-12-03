// 跳格子 · 手感参数集中地：调平衡只动这一个文件
// 单位约定：世界单位（渲染层按画布高度缩放），y 轴向上，地面基线 0

export const CONFIG = {
  /** 重力（单位/s²），决定抛物线的"重量感" */
  gravity: 100,

  /** 蓄力到满所需秒数，按住超过即封顶 */
  maxCharge: 1.2,

  /** 蓄力 p∈[0,1] → 跳距 L = minJump + p*(maxJump-minJump) */
  minJump: 8,
  maxJump: 110,

  /** 飞行时间随蓄力增长：T = flightBase + flightSpan*p（大跳滞空更久） */
  flightBase: 0.5,
  flightSpan: 0.25,

  /** 首块格子的宽与顶面高度 */
  startTileW: 30,
  startTileTop: 4,

  /** 无尽格子生成：宽随分数从 wide0 收窄到 wide1 */
  wide0: 30,
  wide1: 14,

  /** 间距随分数从 gap0 拉大到 gap1（只算"格右缘到下一格左缘"的空隙） */
  gap0: 18,
  gap1: 46,

  /** 相邻格顶高度随机步进幅度：top += ±step */
  step: 3,
  /** 格顶高度夹在 [0, topMax]，避免无限垒高 */
  topMax: 8,

  /** 中心落点容差：|落点-格中心| <= tol 判中心（连击） */
  centerTol: 2.5,

  /** 连击得分：2^combo，封顶 centerCap */
  centerCap: 5,

  /** 掉出屏幕的死亡线（y 低于此值必死） */
  deathY: -6,

  /** 场上保留的格子数量（后方自动裁剪，防止数组无限增长） */
  keepTiles: 8,
} as const;
