// 人生模拟配置：出身、结局表、死亡与市场参数、阶段划分

import type { Ending, Origin, Stage } from './types';

/** 阶段年龄边界（前闭后开，1 岁起算） */
export const STAGES: { stage: Stage; minAge: number; maxAge: number }[] = [
  { stage: 'child', minAge: 1, maxAge: 7 },
  { stage: 'school', minAge: 7, maxAge: 19 },
  { stage: 'young', minAge: 19, maxAge: 31 },
  { stage: 'mid', minAge: 31, maxAge: 56 },
  { stage: 'old', minAge: 56, maxAge: 101 },
];

export function stageOf(age: number): Stage {
  const s = STAGES.find((x) => age >= x.minAge && age < x.maxAge);
  return s!.stage;
}

/** 出身：初始属性即命运起点 */
export const ORIGINS: Origin[] = [
  {
    id: 'wealthy',
    label: '豪门子弟',
    desc: '生在罗马，起跑线在终点后面。钱是够的，问题是怎么不把人生过成废墟。',
    attrs: { health: 70, smart: 70, charm: 75, happy: 62 },
    money: 500,
    talent: '家底厚：初始现金 500 万',
  },
  {
    id: 'middle',
    label: '城市中产',
    desc: '双职工家庭，学区房背了三十年贷款。不缺爱，缺松弛感。',
    attrs: { health: 72, smart: 72, charm: 65, happy: 65 },
    money: 50,
    talent: '教育投入足：智力起步高',
  },
  {
    id: 'town',
    label: '小镇青年',
    desc: '县城做题家的黄金一代。世界很大，票很小。',
    attrs: { health: 75, smart: 68, charm: 60, happy: 60 },
    money: 15,
    talent: '皮实：身体底子好',
  },
  {
    id: 'rural',
    label: '农村家庭',
    desc: '土地养人，也拴人。每一步出村都是跋涉。',
    attrs: { health: 78, smart: 65, charm: 55, happy: 55 },
    money: 5,
    talent: '吃苦耐劳：健康成长加成',
  },
  {
    id: 'mountain',
    label: '山村孩子',
    desc: '山路十八弯，读书是最短的那一条。',
    attrs: { health: 72, smart: 70, charm: 50, happy: 50 },
    money: 2,
    talent: '寒门苦读：智力成长加成',
  },
  {
    id: 'orphan',
    label: '孤儿',
    desc: '没伞的孩子只能拼命跑。命运的下下签，也能打出上上局。',
    attrs: { health: 65, smart: 66, charm: 58, happy: 40 },
    money: 0,
    talent: '自立自强：智力与健康成长双加成',
  },
];

/** 死亡率参数：各年龄段年基准死亡率，健康修正 [0.3, 3] 倍 */
export const DEATH_BASE: { minAge: number; rate: number }[] = [
  { minAge: 0, rate: 0.002 },
  { minAge: 40, rate: 0.008 },
  { minAge: 55, rate: 0.02 },
  { minAge: 70, rate: 0.06 },
  { minAge: 85, rate: 0.15 },
];
export const DEATH_HEALTH_FACTOR_MAX = 3;
/** 活到 100 直接寿终 */
export const MAX_AGE = 100;

/** 市场参数：股市年收益（经济周期）、房价、存款利率 */
export const MARKET = {
  /** 存款年利率 */
  depositRate: 0.02,
  /** 房产：首套基价（万/套）与年化涨幅期望 */
  houseBasePrice: 100,
  houseDrift: 0.04,
  /** 股市三种行情的年收益区间（乘以指数） */
  bull: [0.05, 0.35] as const,
  bear: [-0.25, -0.02] as const,
  sideways: [-0.05, 0.1] as const,
  /** 行情延续概率（马尔可夫） */
  regimeKeep: 0.6,
  /** 创业：小本/做大年利润区间（万元），破产概率 */
  bizProfitSmall: [-8, 35] as const,
  bizProfitBig: [-25, 110] as const,
  bizBankrupt: 0.05,
};

/** 经济周期状态（存档里保存） */
export type MarketRegime = 'bull' | 'bear' | 'sideways';

/** 结局表：按判定优先级从上到下 */
export const ENDINGS: Ending[] = [
  { id: 'tycoon', title: '一代富豪', icon: '💎', text: '身家亿计，钱对你来说只是数字。站在人生终点回望，当年那个又穷又拼的自己，有点可爱。' },
  { id: 'free', title: '财务自由', icon: '🏝️', text: '不用再看老板脸色，不用再算房贷利率。自由不是想做什么就做什么，而是不想做什么就不做什么——你两者都做到了。' },
  { id: 'sage', title: '学界泰斗', icon: '🎓', text: '一辈子和问题死磕，把名字写进了教科书。智商是你唯一的武器，也恰好够用。' },
  { id: 'family', title: '家庭美满', icon: '🏡', text: '事业不算惊天动地，但饭桌永远热闹。人这一辈子，有人等你回家吃饭，就是最大的成功。' },
  { id: 'happy', title: '乐天知命', icon: '🌻', text: '钱不算多，烦恼也不算多。你把日子过成了段子，笑着走完了全程——这种能力，羡慕不来。' },
  { id: 'stable', title: '安稳富足', icon: '🍵', text: '有房有存款有闲心，晚年含饴弄孙。平凡，但是踏实的平凡，比大多数剧本都体面。' },
  { id: 'boss', title: '创业人生', icon: '🚀', text: '从第一间小办公室到整个生意盘，九死一生全趟过。就算最后没做大，你也比谁都活得带劲。' },
  { id: 'poor', title: '潦倒一生', icon: '🍂', text: '钱没攒下，运也没站过来。但你看完了别人没看过的风景，也算另一种收获——安慰的话就说到这。' },
  { id: 'young-death', title: '英年早逝', icon: '🕯️', text: '人生这本书只写了扉页就合上了。下辈子记得少熬夜、多体检。' },
  { id: 'exhausted', title: '积劳成疾', icon: '🏥', text: '身体这台机器运转了几十年，终于在这一年停摆。加班是真的还不回来健康的。' },
  { id: 'centenarian', title: '百岁人瑞', icon: '🎂', text: '活满一百岁，把同龄人全都送走。长寿的秘诀你带到最后一刻都没透露——毕竟说出来就不灵了。' },
  { id: 'ordinary', title: '平凡一生', icon: '🌾', text: '普普通通地来，普普通通地走。但你认真活过每一天，这就够了一般人做不到。' },
];
