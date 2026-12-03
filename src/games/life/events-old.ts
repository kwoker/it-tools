// 晚年阶段事件（56 岁以上）：退休、健康与传承

import type { LifeEvent } from './types';

export const OLD_EVENTS: LifeEvent[] = [
  {
    id: 'o-sport',
    stage: 'old',
    text: '清晨的公园里，太极队、健走团、合唱队各占一个角落。',
    choices: [
      { text: '加入健走团，天天打卡', effect: { health: 4, charm: 1, happy: 2 }, result: '一万步、一群人、一嘴的新闻。你的血压和社交双双向好。' },
      { text: '太极队，慢就是快', effect: { health: 3, smart: 1 }, result: '云手三个月，膝盖不响了，觉也沉了。' },
      { text: '在家养花遛鸟', effect: { happy: 2, health: 1 }, result: '阳台上二十盆花，比你的日程表还满。' },
    ],
  },
  {
    id: 'o-grandkid',
    stage: 'old',
    text: '儿女问："要不要来帮我们带孩子？"',
    choices: [
      { text: '去，含饴弄孙', effect: { happy: 3, health: -2, money: -5, flags: ['grandkid'] }, result: '幼儿园门口你又成了"校门口最精神的爷爷/奶奶"。累并甜着。' },
      { text: '保持距离，各自安好', effect: { health: 2, happy: 1 }, result: '视频里孙子喊你的声音很响。距离产生的，原来是想念。' },
    ],
    cond: { flag: 'kids' },
  },
  {
    id: 'o-invest',
    stage: 'old',
    text: '理财经理推荐"高收益养老理财"，数字很诱人。',
    choices: [
      { text: '守住养老钱，只买稳的', effect: { smart: 1, happy: 1 }, result: '收益不高，但本金安稳。你这个年纪，睡得着比收益率重要。' },
      { text: '搏一把高收益', effect: { money: -30, happy: -3, smart: 1 }, result: '产品暴雷了。养老钱缩水，你把"高收益"三个字拉黑了一辈子。' },
    ],
    cond: { minMoney: 30 },
  },
  {
    id: 'o-travel',
    stage: 'old',
    text: '老同事约你去旅居：云南住一个月，看雪山看云海。',
    choices: [
      { text: '说走就走', effect: { happy: 4, health: 1, money: -10, chronicle: '六十多岁还在旅居看云海' }, result: '你在朋友圈发雪山九宫格，获赞无数。儿女评论：妈/爸你比我还会玩。' },
      { text: '腿脚不便，下次再说', effect: { happy: -1 }, result: '"下次"这两个字，在你这个年纪越来越贵。' },
    ],
    cond: { minAge: 60, minMoney: 15 },
  },
  {
    id: 'o-checkup',
    stage: 'old',
    text: '社区免费体检，报告里有个指标偏高，医生建议复查。',
    choices: [
      { text: '立刻预约复查', effect: { health: 3, money: -3 }, result: '虚惊一场，早发现早处理。医生夸你："您这意识，比我很多年轻患者都强。"' },
      { text: '不查了，怕个啥', effect: { health: -4, happy: -1 }, result: '小毛病拖成了大毛病。讳疾忌医这四个字，是用身体交的学费。' },
    ],
  },
  {
    id: 'o-hobby2',
    stage: 'old',
    text: '老年大学招生：书法、摄影、声乐，学费比想象中便宜。',
    choices: [
      { text: '报书法班，练心养性', effect: { smart: 2, happy: 3, charm: 2 }, result: '一年后春节的春联全被亲戚预定完了。你有了新头衔：书法家（小区级）。' },
      { text: '报摄影班，记录生活', effect: { happy: 3, charm: 2, money: -3 }, result: '你拍的晚霞上了社区展览。构图这件事，你比年轻人有耐心。' },
      { text: '不折腾，日子够忙了', effect: { happy: -1, health: 1 }, result: '你在电视前坐了一下午。窗外的热闹，好像与你无关了。' },
    ],
  },
  {
    id: 'o-estate',
    stage: 'old',
    text: '儿女开始旁敲侧击房产和存款的安排。饭桌上的空气微妙起来。',
    choices: [
      { text: '开家庭会议，提前说清楚', effect: { happy: 2, smart: 2, flags: ['estate-ok'] }, result: '你把话摊开讲明白，儿女反而都松了口气。明算账，才是真亲情。' },
      { text: '守口如瓶，钱财自己握着', effect: { smart: 1, happy: -1 }, result: '你谁也没告诉。安全感是有了，但饭桌上的沉默多了几秒。' },
    ],
    cond: { flag: 'houseowner', minAge: 65 },
  },
  {
    id: 'o-volunteer',
    stage: 'old',
    text: '社区招志愿者：给独居老人送餐、帮邻里调纠纷。',
    choices: [
      { text: '报名，老有所为', effect: { happy: 3, charm: 2, health: 1, chronicle: '成了社区里人人称道的热心人' }, result: '你的电话成了楼栋里的"热线"。被需要的感觉，是最好的抗衰老药。' },
      { text: '顾自己都费劲，算了', effect: { happy: -1, health: 1 }, result: '你在家侍弄花草看电视。日子很静，静得有点过。' },
    ],
  },
  {
    id: 'o-reconcile',
    stage: 'old',
    text: '几十年没联系的旧友托人带话：想见一面，聊聊当年。',
    choices: [
      { text: '见面，把话说开', effect: { happy: 3, charm: 1, chronicle: '和旧友重逢，把几十年的疙瘩解开了' }, result: '两杯茶下去，当年的结散了。原来大家都等这一面等了几十年。' },
      { text: '过去就让它过去', effect: { smart: 1, happy: -1 }, result: '你婉拒了。夜里却梦见年轻时的事，醒来想了很久。' },
    ],
    cond: { minAge: 65 },
  },
  {
    id: 'o-death-accept',
    stage: 'old',
    text: '你整理旧物，翻出了六岁那年的照片：那个孩子笑得毫无阴影。',
    choices: [
      { text: '给孙辈讲讲这张照片的故事', effect: { happy: 3, charm: 1 }, result: '你讲了两个小时，孩子听睡了两次又醒了。这份记忆正在续命。' },
      { text: '独自看一会儿，收好', effect: { smart: 1, happy: 1 }, result: '你和那个孩子隔着一辈子对视了一眼。都挺过来了，都很好。' },
    ],
    cond: { minAge: 75 },
  },
  {
    id: 'o-move',
    stage: 'old',
    text: '儿女接你去城里住，还是守着老房子过日子？',
    choices: [
      { text: '进城，一家人互相照应', effect: { happy: 2, health: 1, charm: 1 }, result: '城里高楼住着，楼下花园里你很快交到了牌友。人挪活。' },
      { text: '守着老房子，故土难离', effect: { health: 2, happy: 1 }, result: '老街坊、老墙根、老味道。你的根在这里，挪不动，也不想挪。' },
    ],
    cond: { minAge: 70 },
  },
];
