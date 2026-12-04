// 跳格子 · 手感参数集中地：调平衡只动这一个文件
// 单位约定：世界单位（渲染层按视口缩放），y 轴向上，块坐在地面 y=0
// 尺寸基准（用户拍板）：主角宽约 2；最小块刚容身留一点余量，最大块不比主角大很多

export const CONFIG = {
  /** 重力（单位/s²）：低重力 + 短滞空 = 原版般干脆利落的抛物线 */
  gravity: 70,

  /** 蓄力到满所需秒数，按住超过即封顶 */
  maxCharge: 1.2,

  /** 蓄力 p∈[0,1] → 跳距 L = minJump + p*(maxJump-minJump)（水平位移）
   * 下限 3.4：远低于最近块距，轻点必死（原版同款）；
   * 上限 17：恒大于「最远块距 + 块半径」，满蓄力必跳穿 */
  minJump: 3.4,
  maxJump: 17,

  /** 飞行时间随蓄力增长：T = flightBase + flightSpan*p（大跳滞空更久） */
  flightBase: 0.42,
  flightSpan: 0.2,

  /** 首块：顶面半径与块高 */
  startR: 2.5,
  startH: 1.6,

  /** 无尽生成：顶面半径全程在 [rMin, rMax] 均匀随机（直径 3~5，主角宽 2）——远近大小彻底随机，不随分数变化 */
  rMin: 1.6,
  rMax: 2.5,

  /** 表面空隙全程在 [gapMin, gapMax] 均匀随机（忽近忽远，节奏不可预测）
   * gapMin 保证相邻两块建模永不接触，且摔落摊开的身体（直径 2×fallDeathR）容得下不楔住 */
  gapMin: 2.5,
  gapMax: 8,

  /** 块高范围与相邻高度步进上限 */
  hMin: 1.2,
  hMax: 3.2,
  hStep: 0.8,

  /** 中心落点容差：距块中心 ≤ perfectR 判 PERFECT（连击） */
  perfectR: 0.5,

  /** 每次落地后路径转向 90° 的概率（左右随机） */
  turnChance: 0.18,

  /** 连击得分：2^combo，封顶 2^centerCap */
  centerCap: 5,

  /** 坠落演出用角色碰撞半径（渲染胶囊世界半径 0.62×1.5=0.93，取 0.95 贴合体型不穿模） */
  fallBodyR: 0.95,

  /** 摔地定格一瞬的再推半径：死亡压扁会横向摊开（最大约 1.13），保证摊开的身体也不嵌进块体 */
  fallDeathR: 1.13,

  /** 彩蛋柱出现概率（按 gift→cake→honey→mushroom→vinyl→coffee 顺序累计抽取，总和即出现率，约五分之一块是彩蛋） */
  bonusOdds: { gift: 0.05, cake: 0.04, honey: 0.04, mushroom: 0.03, vinyl: 0.02, coffee: 0.02 },

  /** 彩蛋格站满 bonusStand 秒发放的固定加分（与落地连击分错开，永不同帧） */
  bonusScore: { gift: 5, cake: 6, honey: 7, mushroom: 6, vinyl: 8, coffee: 9, normal: 0 },

  /** 彩蛋格名字（加分提示按种类显示「名字 +N」）：礼物盒/蛋糕/蜂蜜罐/蘑菇/音乐盒/咖啡杯 */
  bonusName: { gift: '礼物盒', cake: '蛋糕', honey: '蜂蜜罐', mushroom: '蘑菇', vinyl: '音乐盒', coffee: '咖啡杯', normal: '' },

  /** 彩蛋格站桩计分所需秒数：站满即发彩蛋分（每块一次，落地重置计时） */
  bonusStand: 1.5,

  /** 下压「收集能量」手感：能量随 p 收集，到顶后脉冲抖动（渲染层读，纯视觉零逻辑） */
  energy: {
    /** 玩家纵向压缩系数（p=1 时压到 1-0.62）：下压感要明显（十七轮后加深） */
    playerSquash: 0.62,
    /** 当前块纵向压缩系数（p=1 时压到 1-0.52，近半高，用户实测加深） */
    blockSquash: 0.52,
    /** 压扁时横向外扩比例 */
    spread: 0.26,
    /** 压缩曲线指数（>1 前段缓后段陡，收集感渐强） */
    curve: 1.6,
    /** 能量满格后的脉冲抖动幅度（缩放比例） */
    fullPulse: 0.05,
    /** 能量满格脉冲频率（Hz） */
    fullPulseHz: 7,
  },
} as const;
