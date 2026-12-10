// 猜词游戏 · 配置集中地：调平衡只动这一个文件
// 相似度→百分比映射参数由构建脚本（scripts/guessword-build.mjs）扫描实际词向量分布后标定

export const CONFIG = {
  /** 每局初始步数 */
  MAX_STEPS: 30,
  /** 「加步数」每次增加的步数（本期点击直接加、无上限；未来接看广告逻辑） */
  ADD_STEPS: 10,
  /** 每局提示次数上限 */
  MAX_HINTS: 3,
  /** 关联度百分比小数位（展示保留） */
  PCT_DECIMALS: 4,

  // —— 相似度 → 百分比映射（分段线性，控制点由构建脚本实测标定）——
  // 64 维投影把 cos 压到窄区间（无关词也 ~0.5，p50≈0.22），线性映射区分度不足。
  // 分段线性贴合实测分布：语义近邻（cos 0.6~0.8）→ 50~80%，中位词（cos ~0.22）→ ~10%，最远词 → 0。
  // 控制点 [cos, pct] 升序排列，两段间线性插值，cos ≤ 首点得 0，≥ 1 得 100。
  PIECEWISE: [
    [0, 0],
    [0.2, 8],
    [0.45, 28],
    [0.6, 55],
    [0.75, 80],
    [1, 100],
  ] as ReadonlyArray<readonly [number, number]>,

  /** 词库里不存在的输入词返回的百分比（显示 0.0000%） */
  UNKNOWN_PCT: 0,

  /** 复盘：猜中/看答案后展示「距离答案最近的 N 个词」 */
  REVIEW_TOP_N: 10,

  /** 温度条：冷→暖色梯度（HSL 色相从冷蓝到暖红），渲染层按 pct 取色 */
  TEMP_HUE_COLD: 210, // 冷（蓝）
  TEMP_HUE_WARM: 0, // 暖（红）

  /** 存档键（localStorage） */
  STATE_KEY: 'it-tools:guessword:state',
  PROGRESS_KEY: 'it-tools:guessword:progress',
} as const;
