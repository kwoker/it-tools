// 妃子晋升配置：出身、品级、晋升门槛、结局表

import type { Attrs, Ending, Origin } from './types';

/** 品级名（索引即 rank 值） */
export const RANK_NAMES = ['秀女', '答应', '常在', '贵人', '嫔', '妃', '贵妃', '皇贵妃', '皇后'];

/** 晋升考核回合间隔 */
export const PROMOTE_EVERY = 5;
/** 回合上限（到此结算） */
export const MAX_TURNS = 60;
/** 堕落值跌级线与跌级减免 */
export const DOWNFALL_DEMOTE = 85;
export const DOWNFALL_RELIEF = 35;
/** 皇帝好感连续垫底次数 → 冷宫 */
export const LOW_FAVOR_LIMIT = 2;

/** 晋升到下一级的属性门槛（键为当前 rank） */
export const PROMOTE_REQS: Record<number, Partial<Attrs> & { emperor?: number; dowager?: number; flags?: string[] }> = {
  0: { favor: 15, emperor: 20 },
  1: { favor: 25, emperor: 30 },
  2: { favor: 35, emperor: 40, beauty: 30 },
  3: { favor: 45, emperor: 50, prestige: 30, network: 30 },
  4: { favor: 55, emperor: 60, network: 40 },
  5: { favor: 65, emperor: 70, prestige: 50, flags: ['heir'] },
  6: { favor: 75, emperor: 80, prestige: 60 },
  7: { favor: 85, emperor: 90, prestige: 70, dowager: 50 },
};

/** 出身 */
export const ORIGINS: Origin[] = [
  {
    id: 'official',
    label: '官家千金',
    desc: '礼部侍郎府上的嫡女，规矩刻进了骨子里，人脉是父亲的同僚与老师的举荐。',
    attrs: { beauty: 65, cunning: 55, favor: 40, network: 60, prestige: 50 },
    emperor: 35,
    dowager: 40,
    talent: '家世清贵：人脉与威望起步高',
  },
  {
    id: 'merchant',
    label: '商贾之女',
    desc: '皇商之女，银子开路，眼观六路。宫里人嘴上嫌你市侩，手里照收你的礼物。',
    attrs: { beauty: 60, cunning: 70, favor: 45, network: 50, prestige: 30 },
    emperor: 40,
    dowager: 30,
    talent: '财通四海：心机起步高，赏赐格外多',
  },
  {
    id: 'humble',
    label: '寒门秀女',
    desc: '汉军旗小户出身，没靠山没银钱，只有一张脸和不肯认命的心气。',
    attrs: { beauty: 78, cunning: 45, favor: 35, network: 30, prestige: 25 },
    emperor: 50,
    dowager: 30,
    talent: '天生丽质：容貌出众，初得圣宠',
  },
  {
    id: 'fallen',
    label: '罪臣之女',
    desc: '父亲获罪贬谪，你以戴罪之身入宫。全后宫都在看你笑话。',
    attrs: { beauty: 62, cunning: 62, favor: 30, network: 25, prestige: 15 },
    emperor: 25,
    dowager: 20,
    talent: '绝境心性：心机与逆风加成，起点最险',
  },
];

/** 结局表（id 与引擎判定对应） */
export const ENDINGS: Ending[] = [
  { id: 'empress', title: '君临后宫', icon: '👑', text: '册后大典那天，十二对宫灯从午门一路亮到坤宁宫。你站在凤位上俯瞰这座吃人的宫城——它没能吃掉你，是你驯服了它。' },
  { id: 'empress-lonely', title: '孤家寡人的凤座', icon: '🗼', text: '你到底还是戴上了凤冠。只是登位那天，抬头一看：身边空无一人。权力你赢了，别的都输了。' },
  { id: 'dowager', title: '太后临朝', icon: '🏮', text: '先帝驾崩，你的儿子登基。你从凤位走进慈宁宫，从此这座宫城真正的名字，改姓了你的姓。' },
  { id: 'noble-consort', title: '无冕之王', icon: '🌸', text: '皇贵妃摄六宫事，凤印在你手里，离皇后一步之遥却再也不必迈出去——因为整座后宫，实际都是你说了算。' },
  { id: 'retire-high', title: '高位善终', icon: '🍃', text: '宫斗的刀光剑影你一一躲过，高位之上安然岁月。敬你是个人物——在宫里活到善终，是本事。' },
  { id: 'retire-mid', title: '相安无事', icon: '🎋', text: '不算得宠也不算失势，你在自己的宫院里种花养猫，平平稳稳过了一世。宫斗人人喊打，却人人都在斗；你偏不，也活下来了。' },
  { id: 'retire-low', title: '黯然宫墙', icon: '🥀', text: '宫墙内外一个天。你在这个吃人的地方熬白了头发，始终没熬出头。出宫的门一直开着，你却再也不想走了。' },
  { id: 'cold-palace', title: '打入冷宫', icon: '🏚️', text: '圣旨到的那天没人看你。冷宫的门锁咔哒一声——这座宫城把你彻底忘掉了。' },
  { id: 'execution', title: '赐死', icon: '🗡️', text: '鸩酒端上来的时候你笑了一声：算你们狠。作恶太多，报应从不迟到——只可惜你到死都没明白，输的是心。' },
  { id: 'leave', title: '自请出宫', icon: '🌅', text: '你跪在殿前请出宫修行，皇帝沉默良久，准了。走出宫门那刻，你回头看了一眼红墙——这辈子第一次，天空这么蓝。' },
];
