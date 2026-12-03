// 幼年阶段事件（0-6 岁）：人生的出厂设置期

import type { LifeEvent } from './types';

export const CHILD_EVENTS: LifeEvent[] = [
  {
    id: 'c-walk',
    stage: 'child',
    text: '你扶着桌角颤颤巍巍站起来，全家人的手机都对准了你。',
    choices: [
      { text: '勇敢迈出第一步', effect: { health: 3, happy: 3, chronicle: '学会走路，人生第一次自主移动' }, result: '扑通摔了，但笑得很响。走路这件事你算是拿下了。' },
      { text: '继续赖在怀里当婴儿', effect: { happy: 2, health: -1 }, result: '多赖了一个月。抱你的那个人胳膊都快断了。' },
    ],
  },
  {
    id: 'c-talk',
    stage: 'child',
    text: '你嘴里蹦出了第一个完整的词，不是"爸爸"也不是"妈妈"——是"不要"。',
    choices: [
      { text: '天天说"不要"，越禁止越来劲', effect: { smart: 2, charm: 1, happy: 2 }, result: '全家进入了与你斗智斗勇的时代。' },
      { text: '乖巧复述大人教的词', effect: { smart: 3, charm: 2 }, result: '亲戚直夸你嘴甜。你已经学会了社会第一步：说别人想听的话。' },
    ],
  },
  {
    id: 'c-blocks',
    stage: 'child',
    text: '玩具堆里，积木、涂鸦书和一个会说话的发声玩具等你翻牌。',
    choices: [
      { text: '搭积木，搭倒重来', effect: { smart: 3 }, result: '第三十七次倒塌后你搭出了"歪歪扭扭塔"。空间感初具雏形。' },
      { text: '满地涂鸦，画得满墙都是', effect: { charm: 3, happy: 2, money: -2 }, result: '墙上多了幅《全家福（抽象版）》，你妈嘴上骂着眼睛在笑。' },
      { text: '跟发声玩具学舌', effect: { smart: 2, charm: 1 }, result: '你会背第一首诗了，虽然只有你奶奶能听懂。' },
    ],
  },
  {
    id: 'c-fever',
    stage: 'child',
    text: '深夜发烧 39 度，你爸披着外套往医院跑。',
    choices: [
      { text: '及时就医', effect: { money: -1, health: 2 }, result: '第二天退烧了。医疗费不贵，但你爸的白头发好像多了两根。' },
      { text: '物理降温硬扛', effect: { health: -3, happy: -1 }, result: '烧退得慢，你难受了好几天。家长群流传的偏方害人。' },
    ],
  },
  {
    id: 'c-share',
    stage: 'child',
    text: '幼儿园里，你手里只有一块饼干，旁边小朋友眼巴巴看着。',
    choices: [
      { text: '分他一半', effect: { charm: 3, happy: 2 }, result: '第二天他带了两个橘子塞给你。友谊的第一课，你满分通过。' },
      { text: '背过身自己吃完', effect: { smart: 1, charm: -1 }, result: '饼干更脆了，但小朋友从此绕着你走。' },
    ],
  },
  {
    id: 'c-cartoon',
    stage: 'child',
    text: '动画片正到关键剧情，你妈喊你关电视睡觉。',
    choices: [
      { text: '乖乖关电视', effect: { health: 2, smart: 1 }, result: '你学会了"明天再看"——人生最伟大的延迟满足，虽然现在还体会不到。' },
      { text: '偷眯到结尾', effect: { happy: 2, health: -1 }, result: '结局看到了，第二天上课差点睡着。值不值，你说了算。' },
    ],
  },
  {
    id: 'c-ride',
    stage: 'child',
    text: '你的第一辆四轮自行车到货了，辅助轮闪闪发光。',
    choices: [
      { text: '死磕拆掉辅助轮', effect: { health: 3, happy: 2, chronicle: '学会了骑自行车' }, result: '摔了五次之后，风终于从你耳边呼呼吹过。自由的感觉。' },
      { text: '稳稳当当先骑着', effect: { health: 1 }, result: '辅助轮陪你又骑了一阵，稳是稳，就是拐弯有点尴尬。' },
    ],
  },
  {
    id: 'c-older',
    stage: 'child',
    text: '大孩子抢了你的玩具，扬长而去。',
    choices: [
      { text: '哭着找大人', effect: { happy: -1, smart: 1 }, result: '玩具回来了，但你明白了一个道理：会哭的孩子有糖吃，也得有人撑腰。' },
      { text: '自己要去（讨不回来也试了）', effect: { health: -1, charm: 1, happy: 1 }, result: '没要回来，但你敢开口了。这份胆子以后值钱。' },
    ],
  },
  {
    id: 'c-book',
    stage: 'child',
    text: '睡前读物时间：绘本、拼音卡片、还是再讲一遍那个老掉牙的故事？',
    choices: [
      { text: '缠着大人读绘本', effect: { smart: 3, happy: 1 }, result: '你认识的第一百个字，是从绘本标题开始的。' },
      { text: '自己翻卡片认字', effect: { smart: 2, health: 1 }, result: '独自认字的你，比想象中安静和专注。' },
    ],
  },
  {
    id: 'c-relocate',
    stage: 'child',
    text: '家里在商量要不要搬家——新地方更大，但你要换个环境。',
    choices: [
      { text: '盼着搬新家', effect: { happy: 2, charm: 1 }, result: '新家有更大的阳台。适应力是你这一年的最大收获。' },
      { text: '不想离开熟悉的一切', effect: { happy: -1, smart: 2 }, result: '最后没搬成。你学会了察言观色，大人的事比动画片复杂多了。' },
    ],
  },
  {
    id: 'c-pet',
    stage: 'child',
    text: '你在路边捡到一只瘦得只剩骨头的小猫。',
    choices: [
      { text: '抱回家求收养', effect: { charm: 2, happy: 3, money: -1, chronicle: '捡回一只小猫，从此有了第一个"家人"' }, result: '全家开会三次后，它有了名字和一只专用碗。' },
      { text: '给它留点吃的送它走', effect: { happy: -1, charm: 1 }, result: '它没跟来，但以后每次路过那个路口你都会看一眼。' },
    ],
  },
  {
    id: 'c-stubborn',
    stage: 'child',
    text: '大人说这孩子"犟得像头驴"——你认定的事，八头牛都拉不回来。',
    choices: [
      { text: '犟到底，撞了南墙再说', effect: { smart: 1, happy: 1, health: -1 }, result: '南墙撞了，疼是真疼，但你记住了墙在哪。' },
      { text: '学着听劝', effect: { smart: 2, happy: -1 }, result: '你第一次绕过了南墙。但心里总有点不甘心。' },
    ],
  },
];
