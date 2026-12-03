// 人生模拟类型定义：属性、出身、事件、投资、结局
// 纯逻辑层，零 DOM/BOM 依赖，整目录可拷贝复刻小程序

/** 五维属性（0-100），money 为现金（单位：万元）单独存 */
export interface Attrs {
  health: number;
  smart: number;
  charm: number;
  happy: number;
}

/** 人生阶段 */
export type Stage = 'child' | 'school' | 'young' | 'mid' | 'old';

/** 事件效果：属性增减 / 现金增减 / 投资操作 / 标记 / 大事记 */
export interface Effect {
  health?: number;
  smart?: number;
  charm?: number;
  happy?: number;
  /** 现金变动（万元，正收入负支出） */
  money?: number;
  /** 股票：正数买入金额（万元），按当年指数折算份额 */
  stock?: number;
  /** 卖出全部持仓股票 */
  sellStock?: boolean;
  /** 房产：正买入套数（按现价付款），负卖出套数 */
  house?: number;
  /** 创业：1 启动 2 扩张 -1 退出/破产 */
  business?: number;
  /** 设置标记（married/kids/degree/...） */
  flags?: string[];
  /** 大事记条目（进入人生回忆） */
  chronicle?: string;
}

/** 选项生效条件 */
export interface Cond {
  minAge?: number;
  maxAge?: number;
  /** 需已有标记 */
  flag?: string;
  /** 需无标记 */
  noFlag?: string;
  /** 现金下限（万元） */
  minMoney?: number;
  /** 智力下限（升学等节点用） */
  minSmart?: number;
}

export interface Choice {
  text: string;
  effect: Effect;
  /** 选择的直接反馈文案 */
  result: string;
  cond?: Cond;
}

export interface LifeEvent {
  id: string;
  /** milestone 阶段事件按 milestoneAge 固定触发 */
  stage: Stage | 'milestone';
  /** 触发年龄（仅 milestone 用） */
  milestoneAge?: number;
  text: string;
  choices: Choice[];
  /** 事件级生效条件（不满足则本年跳过） */
  cond?: Cond;
}

/** 投资持仓 */
export interface Holdings {
  /** 股票份额（每 1000 点指数值 1 万元 → 市值 = shares × index / 1000） */
  stockShares: number;
  /** 房产套数 */
  houseCount: number;
  /** 生意规模 0 无 1 小本 2 做大 */
  business: number;
}

export interface ChronicleEntry {
  age: number;
  text: string;
}

/** 一局人生状态（可直接 JSON 序列化存档） */
export interface LifeState {
  seed: number;
  /** 随机数流位置（配合 seed 决定一切随机） */
  rngPos: number;
  originId: string;
  age: number;
  health: number;
  smart: number;
  charm: number;
  happy: number;
  /** 现金（万元） */
  money: number;
  holdings: Holdings;
  /** 经济周期与资产价格 */
  market: {
    /** 股市指数（起点 1000） */
    index: number;
    regime: import('./config').MarketRegime;
    /** 房价（万/套） */
    housePrice: number;
  };
  flags: string[];
  chronicle: ChronicleEntry[];
  /** 已触发事件 id（防重复） */
  used: string[];
  /** 当前待决策事件（null = 等待推进） */
  pending: LifeEvent | null;
  /** 上一条选择的反馈（页面展示用） */
  lastResult: string;
  alive: boolean;
  ended: boolean;
  endingId?: string;
}

/** 结局 */
export interface Ending {
  id: string;
  title: string;
  icon: string;
  text: string;
}

/** 出身 */
export interface Origin {
  id: string;
  label: string;
  desc: string;
  attrs: Attrs;
  money: number;
  /** 天赋说明（并带轻微机制加成） */
  talent: string;
}
