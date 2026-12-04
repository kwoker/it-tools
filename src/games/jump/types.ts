// 跳格子 · 纯逻辑层类型定义（零 DOM/BOM 依赖，网页与小程序共用）
// 3D 版：块中心在 XZ 平面（cx, cz），Y 轴向上，块从地面 y=0 垫到 y=h，顶面即落点平面
// 判定口径与微信跳一跳一致：落点到块中心的水平距离 ≤ 块半径才算落地

/** 柱子种类：normal 普通；gift 礼盒 / cake 蛋糕 / honey 蜂蜜罐 / mushroom 蘑菇 / vinyl 音乐盒 / coffee 咖啡杯为彩蛋格（站 1.5 秒有额外加分） */
export type TileKind = 'normal' | 'gift' | 'cake' | 'honey' | 'mushroom' | 'vinyl' | 'coffee';

/** 一块格子：中心 (cx, cz)，顶面半径 r（圆判定），块高 h（顶面高度），hue 供渲染层取色 */
export interface Tile {
  cx: number;
  cz: number;
  /** 顶面判定半径（世界单位） */
  r: number;
  /** 块高 = 顶面 y 坐标 */
  h: number;
  /** 随机色相 [0,1)，渲染层 setHSL 取色 */
  hue: number;
  /** 块形状：box 方块 / cyl 圆柱 */
  shape: 'box' | 'cyl';
  /** 柱子种类（彩蛋柱抽签结果） */
  kind: TileKind;
}

/** 游戏阶段状态机：待蓄力 → 蓄力中 → 飞行中 → 坠落中（脱靶后播坠落演出）→ 死亡终态 */
export type Phase = 'ready' | 'charging' | 'flying' | 'falling' | 'dead';

/** 死亡原因，渲染层用它出毒舌文案 */
export type DeathCause = 'short' | 'overshoot' | 'fell' | 'side';

/** 简单事件：渲染层只按种类播动画/音效，不携带数据 */
export type SimpleEvent =
  | 'jump' // 起跳
  | 'land' // 普通落地（连击清零）
  | 'turn' // 落地后路径转向 90°（渲染层转相机）
  | 'fall' // 脱靶进入坠落（渲染层跟拍 + 摔落音效）
  | 'death' // 坠落出界，死亡（渲染层延迟弹结算）
  | 'newbest'; // 刷新最高分

/** center/bonus 事件附带的信息：渲染层在主角头顶飘出加分（纯展示，不参与逻辑） */
export interface LandInfo {
  /** 中心落地得到的连击分 */
  comboGain: number;
  /** 彩蛋格站满 bonusStand 秒发放的固定加分（普通柱为 0） */
  bonusGain: number;
  /** 彩蛋柱种类 */
  kind: Tile['kind'];
}

/** 中心落地（连击+1），携带本次连击分 */
export interface CenterEvent extends LandInfo {
  type: 'center';
}

/** 彩蛋格站桩计时到点发放的固定加分（与落地连击分错开，永不同帧） */
export interface BonusEvent extends LandInfo {
  type: 'bonus';
}

/** tick 期间产生的事件，渲染层据此播动画/音效，不参与逻辑 */
export type GameEvent = SimpleEvent | CenterEvent | BonusEvent;

export interface GameState {
  /** 伪随机流状态（xorshift32），决定无尽块的间距/半径/高度/色相/转向 */
  rngState: number;
  /** 场上块，保证 [当前块, 当前块+2] 范围内一定存在（前方始终预生成两块） */
  tiles: Tile[];
  /** 玩家当前所在块的下标（tiles 内的绝对下标） */
  idx: number;
  phase: Phase;
  /** 蓄力已按住的秒数（phase 为 charging 时增长） */
  chargeTime: number;
  /** 玩家脚底位置（飞行中逐帧推进；ready 时为落点） */
  px: number;
  py: number;
  pz: number;
  /** 速度（飞行中有效），水平速度沿起跳方向 */
  vx: number;
  vy: number;
  vz: number;
  /** 当前路径方向（单位向量，轴向 ±X/±Z），起跳方向 = 该向量 */
  dirX: number;
  dirZ: number;
  /** 当前飞行目标块下标（release 时锁定为 idx+1） */
  target: number;
  /** 本局得分 */
  score: number;
  /** 连击数（连续中心落地次数） */
  combo: number;
  /** 单局最高连击 */
  maxCombo: number;
  /** 彩蛋格站桩计时（秒）：站在彩蛋柱上持续累计，站满 config.bonusStand 发彩蛋分 */
  bonusWait: number;
  /** 当前这块的彩蛋分是否已发放（落地重置，保证每块只发一次） */
  bonusTaken: boolean;
  /** 死亡原因（phase 为 dead 时有效） */
  deathCause: DeathCause | null;
  /** 坠落期间暂存的死因（falling → dead 时转正为 deathCause） */
  pendingCause: DeathCause | null;
}

/** KeyValue 存储接口：网页传 localStorage 适配器，小程序传 wx.setStorageSync 适配器 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}
