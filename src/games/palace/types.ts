// 妃子晋升类型定义：属性、品级、事件卡、结局
// 纯逻辑层，零 DOM/BOM 依赖，整目录可拷贝复刻小程序

/** 五维属性（0-100） */
export interface Attrs {
  /** 容貌 */
  beauty: number;
  /** 心机 */
  cunning: number;
  /** 圣宠 */
  favor: number;
  /** 人脉 */
  network: number;
  /** 威望 */
  prestige: number;
}

/** 事件效果 */
export interface Effect {
  beauty?: number;
  cunning?: number;
  favor?: number;
  network?: number;
  prestige?: number;
  /** 皇帝好感（隐藏，0-100） */
  emperor?: number;
  /** 太后好感（隐藏，0-100） */
  dowager?: number;
  /** 堕落值（0-100，越高越危险） */
  downfall?: number;
  /** 设置标记（heir=有子嗣、allies=结盟、ending:xxx=立即进入指定结局） */
  flags?: string[];
  /** 大事记 */
  chronicle?: string;
}

export interface Choice {
  text: string;
  effect: Effect;
  /** 选择的反馈文案 */
  result: string;
}

export interface PalaceEvent {
  id: string;
  /** low=秀女~常在 mid=贵人~妃 high=贵妃以上 special=特殊线（子嗣/太后/危机/出宫） */
  tier: 'low' | 'mid' | 'high' | 'special';
  text: string;
  choices: Choice[];
}

export interface PalaceState {
  seed: number;
  rngPos: number;
  originId: string;
  /** 品级 0-8：秀女/答应/常在/贵人/嫔/妃/贵妃/皇贵妃/皇后 */
  rank: number;
  beauty: number;
  cunning: number;
  favor: number;
  network: number;
  prestige: number;
  emperor: number;
  dowager: number;
  downfall: number;
  /** 回合数（一段时日） */
  turn: number;
  /** 皇帝好感连续垫底的考核次数（两次即冷宫） */
  lowFavorStreak: number;
  flags: string[];
  used: string[];
  /** 当前手牌：三选一 */
  pending: PalaceEvent[];
  lastResult: string;
  /** 大事记 */
  chronicle: { turn: number; text: string }[];
  ended: boolean;
  endingId?: string;
}

export interface Ending {
  id: string;
  title: string;
  icon: string;
  text: string;
}

export interface Origin {
  id: string;
  label: string;
  desc: string;
  attrs: Attrs;
  emperor: number;
  dowager: number;
  talent: string;
}
