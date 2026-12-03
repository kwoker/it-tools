// 中高位与特殊线事件（贵人~皇后、子嗣/太后/危机/出宫）

import type { PalaceEvent } from './types';

export const MID_EVENTS: PalaceEvent[] = [
  {
    id: 'm-coalition',
    tier: 'mid',
    text: '两位妃嫔暗斗，双方都派人向你递了话：站队的时候到了。',
    choices: [
      { text: '依附强势的一方', effect: { favor: 4, network: 3, cunning: 1, downfall: 3 }, result: '大树底下好乘凉，但你也成了别人棋盘上的一子。' },
      { text: '两头都不得罪，走钢丝', effect: { cunning: 4, network: 2, downfall: -2 }, result: '你周旋得滴水不漏。钢丝走多了，脚下功夫也精进了。' },
      { text: '谁都不靠，自立门户', effect: { prestige: 4, network: -2, cunning: 2 }, result: '宫里人开始用"那位"称呼你。自立门户，风险与体面并存。' },
    ],
  },
  {
    id: 'm-night',
    tier: 'mid',
    text: '侍寝的绿头牌被翻了三次，圣眷正浓，风言风语也随之而来。',
    choices: [
      { text: '恃宠而骄，顺势压人一头', effect: { favor: 5, prestige: 3, network: -3, downfall: 3 }, result: '你是宫里最红的人，也是被背后咬得最狠的人。' },
      { text: '圣眷在身，礼数不减', effect: { favor: 3, prestige: 3, dowager: 2 }, result: '你再得宠，见谁都是规规矩矩的礼数。太后赏了一串东珠："不飘，难得。"' },
    ],
  },
  {
    id: 'm-frame',
    tier: 'mid',
    text: '你的妆匣里被栽进了一枚巫蛊木偶——有人要置你于死地。',
    choices: [
      { text: '反手栽回去，借刀杀人', effect: { cunning: 4, downfall: 8, network: -1 }, result: '巫蛊案发，对家宫里被抄了个干净。你干净吗？只有你知道。' },
      { text: '抢先自首，反守为攻', effect: { prestige: 3, cunning: 3, dowager: 3, downfall: -3 }, result: '你捧着木偶跪到皇后宫前喊冤。查出来果然是栽赃——你的名节，成了刀。' },
      { text: '连夜销毁，装作不知', effect: { cunning: 2, downfall: -1 }, result: '木偶沉进了井里。你暂时安全，但下一样的套，还会再来。' },
    ],
  },
  {
    id: 'm-banquet',
    tier: 'mid',
    text: '中秋宫宴，你有机会献艺——琴、舞，还是献菜？',
    choices: [
      { text: '抚琴一曲，技惊四座', effect: { favor: 4, prestige: 3, emperor: 4, beauty: 1 }, result: '一曲终了满座寂然。皇帝亲自赐酒，你成了当晚的月亮。' },
      { text: '献家传菜式，暖胃又暖心', effect: { favor: 3, emperor: 5, network: 1 }, result: '皇帝连用了两碗。御膳房从此多了一道"娘娘菜"。' },
      { text: '谦退不争，把风头让给皇后', effect: { dowager: 4, prestige: 2, network: 2 }, result: '皇后回头看你的那一眼，值千金。有些风头，让出去就是赚。' },
    ],
  },
  {
    id: 'm-sick',
    tier: 'mid',
    text: '你"病了"。太医来诊，宫里人都盯着你的宫门进不进人。',
    choices: [
      { text: '真病真养，闭门谢客', effect: { favor: -2, cunning: 2, downfall: -2 }, result: '你静养了一个月。热度退了，风头也过了。' },
      { text: '借病设局，钓出背后的人', effect: { cunning: 4, downfall: 3, network: 1 }, result: '你"病重"的消息刚传出去，夜里的脚步声就来了。鱼，上钩了。' },
    ],
  },
  {
    id: 'm-gift',
    tier: 'mid',
    text: '你得了两斛罕见的东珠，用还是送，各有说法。',
    choices: [
      { text: '献给太后', effect: { dowager: 6, prestige: 2 }, result: '太后爱不释手："这孩子，心里有我。"你的靠山厚了一寸。' },
      { text: '打点各宫关系网', effect: { network: 5, cunning: 1 }, result: '珠子拆开送出去，人情收回来一网。这钱花得比军饷还精准。' },
      { text: '自己戴着，招摇过市', effect: { beauty: 2, favor: 2, network: -3, downfall: 2 }, result: '满宫都在议论你的耳坠。美是真的美，酸也是真的酸。' },
    ],
  },
  {
    id: 'm-child-plan',
    tier: 'mid',
    text: '你开始调养身子，盼一个自己的孩子——这在后宫，是根基。',
    choices: [
      { text: '静心调养，求一个安康', effect: { favor: 2, flags: ['heir'], chronicle: '你的孩子出生了，从此宫里有了你的血脉' }, result: '孩子落地那天的哭声，是你在这宫里听过的最动人声音。从此你有了根。' },
      { text: '过继抚养，先掌实权', effect: { prestige: 3, network: 2, flags: ['heir'], cunning: 1 }, result: '你抱养了一位皇嗣，抚育之恩记在了你的名下。根基，稳了。' },
    ],
  },
  {
    id: 'm-reckon',
    tier: 'mid',
    text: '对家的宫女深夜来报：她宫里走水了，请你去"救急"——去了就是同谋。',
    choices: [
      { text: '按兵不动，隔岸观火', effect: { cunning: 3, downfall: -2, prestige: 1 }, result: '你称病闭门。火扑灭了，你的名字干干净净。' },
      { text: '遣人暗助，卖个人情', effect: { network: 3, cunning: 2, downfall: 1 }, result: '你悄悄送了水龙队过去。她不知道，但你的人知道。' },
    ],
  },
  {
    id: 'm-empress',
    tier: 'mid',
    text: '皇后召你到凤仪宫"叙话"，话里话外都在敲打你。',
    choices: [
      { text: '低眉顺目，自请罚抄经', effect: { dowager: 3, prestige: 2, cunning: 2, downfall: -2 }, result: '你抄了一个月的经，字字工整。皇后没了由头，太后多了好感。' },
      { text: '绵里藏针，不卑不亢', effect: { cunning: 3, prestige: 3, favor: 2, downfall: 2 }, result: '你寸土不让又滴水不漏。走出凤仪宫时，你听见自己的心跳：稳的。' },
    ],
  },
  {
    id: 'm-trap-ally',
    tier: 'mid',
    text: '你的盟友被人抓住把柄，她求你出面作保。',
    choices: [
      { text: '出面力保，共渡难关', effect: { network: 4, prestige: 2, downfall: 2 }, result: '你押上了自己的脸面。她安全了——从此她欠你一条命。' },
      { text: '袖手旁观，及时切割', effect: { cunning: 3, network: -4, downfall: -2 }, result: '她倒了，你没沾水。可宫里人看你的眼神，都冷了三分。' },
    ],
  },
];

export const HIGH_EVENTS: PalaceEvent[] = [
  {
    id: 'h-regent',
    tier: 'high',
    text: '皇后凤体违和，命你协理六宫——凤印近在咫尺。',
    choices: [
      { text: '秉公办理，立威立信', effect: { prestige: 5, network: 3, cunning: 2, emperor: 4 }, result: '你断了三件积案，赏罚分明。宫里人这下真服了。' },
      { text: '宽严相济，广结善缘', effect: { network: 5, dowager: 3, prestige: 2 }, result: '你把六宫的人心一点点攥进手里。权不在印上，在人心上。' },
    ],
  },
  {
    id: 'h-rival',
    tier: 'high',
    text: '另一位高位妃嫔与你并立，两虎相争，宫里人人选边。',
    choices: [
      { text: '正面斗，斗个明白', effect: { favor: 4, prestige: 3, downfall: 5, cunning: 2 }, result: '你们斗了整整一年，满盘皆伤。但你站到了最后。' },
      { text: '缓兵之计，暗蓄力量', effect: { cunning: 4, network: 2, downfall: -2 }, result: '你退了半步，把她的锋芒让给岁月去磨。半年后她先倒了。' },
    ],
  },
  {
    id: 'h-purge',
    tier: 'high',
    text: '你终于抓到了死对头的致命把柄——够她万劫不复的那种。',
    choices: [
      { text: '呈上去，斩草除根', effect: { prestige: 4, favor: 3, downfall: 10, cunning: 2 }, result: '圣旨下来那天，宫里安静得可怕。你的手不抖，但你梦见了很多东西。' },
      { text: '留一线，收她为棋', effect: { cunning: 3, network: 3, downfall: -3, chronicle: '你没有赶尽杀绝，而是收了一枚活棋' }, result: '她跪着谢你"不杀之恩"。从此她的命，是你的了。' },
    ],
  },
  {
    id: 'h-family',
    tier: 'high',
    text: '母族上书求庇护：兄长在朝中被御史弹劾。',
    choices: [
      { text: '动用宫内影响力相助', effect: { prestige: 2, emperor: -3, downfall: 3, network: 2 }, result: '你递了话，弹劾压下去了。外戚干政的口舌，也埋下了。' },
      { text: '避嫌不理，家人自求多福', effect: { prestige: 3, dowager: 2, downfall: -2 }, result: '你一句没插手。御史夸你"深明大义"，母族骂你"冷血"。都随他们。' },
    ],
  },
  {
    id: 'h-successor',
    tier: 'high',
    text: '你开始物色自己的"继任者"——低位里那个最像年轻时的你。',
    choices: [
      { text: '悉心栽培，收入麾下', effect: { network: 4, prestige: 3, cunning: 2 }, result: '她聪明、识趣、感恩。十年后她替你守住了你想守住的一切。' },
      { text: '谁也不扶，独善其身', effect: { cunning: 2, downfall: -1, prestige: 1 }, result: '你谁都不挑，也就谁都不欠。孤峰之上，风景独好，风也独大。' },
    ],
  },
  {
    id: 'h-shadow',
    tier: 'high',
    text: '你位分越高，夜里越睡不安稳——每一个派你去死的人，都曾笑得很好看。',
    choices: [
      { text: '添人守夜，加倍防范', effect: { cunning: 3, downfall: 1, network: -1 }, result: '你的宫门三重岗。安全是安全了，你就是这座宫里最孤独的人。' },
      { text: '以静制动，坦荡对之', effect: { prestige: 3, dowager: 2, downfall: -2 }, result: '你撤了暗哨，照旧熄灯入睡。真的坦荡，是最狠的护身符。' },
    ],
  },
  {
    id: 'h-empress-dim',
    tier: 'high',
    text: '皇后病重，凤位悬空，满朝都在看你的进退。',
    choices: [
      { text: '尽心侍疾，贤名满宫', effect: { dowager: 5, prestige: 4, emperor: 4 }, result: '你衣不解带守了一个月。皇帝说了句："有你在，朕安心。"——这一句，抵十年经营。' },
      { text: '经营己方，静候天时', effect: { cunning: 3, network: 3, downfall: 2 }, result: '你不动声色地把该安排的都安排了。天时这东西，也偏爱有准备的人。' },
    ],
  },
  {
    id: 'h-final-push',
    tier: 'high',
    text: '立后的呼声越来越高，御史的奏折、宗亲的态度、太后的意思，都到了关键处。',
    choices: [
      { text: '最后一搏，问鼎凤位', effect: { favor: 5, prestige: 5, emperor: 5, cunning: 2, chronicle: '你向凤位发起了最后的冲刺' }, result: '你把这些年攒的牌一次打完。牌桌上的气氛，安静得像大雪。' },
      { text: '急流勇退，守住现有', effect: { prestige: 2, downfall: -3, dowager: 3 }, result: '你上表谦辞。有人说你傻，有人说你才是看得最清的那个。' },
    ],
  },
];

export const SPECIAL_EVENTS: PalaceEvent[] = [
  {
    id: 's-dowager-sick',
    tier: 'special',
    text: '太后病了，各宫争相侍疾——这是天大的机会，也是天大的坑。',
    choices: [
      { text: '彻夜侍疾，亲尝汤药', effect: { dowager: 8, prestige: 3, favor: -2 }, result: '太后醒来第一眼看见的是你。"好孩子。"——这四个字，后宫多少人求不来。' },
      { text: '按例问安，不去扎堆', effect: { dowager: 1, cunning: 2, downfall: -1 }, result: '你送了方子没去凑热闹。不贪功的人，反而没出错。' },
    ],
  },
  {
    id: 's-leave',
    tier: 'special',
    text: '你忽然很累。宫墙内的每一天，都在磨你想出宫的念头。',
    choices: [
      { text: '长跪殿前，自请出宫', effect: { flags: ['ending:leave'], chronicle: '你放下了所有，走出了宫门' }, result: '你磕了三个头，头也不回地往宫门走。' },
      { text: '收拾心情，继续走下去', effect: { cunning: 2, downfall: -2, prestige: 1 }, result: '你在宫墙上晒了很久的太阳。然后站起来，回宫。' },
    ],
  },
  {
    id: 's-emperor-death',
    tier: 'special',
    text: '先帝驾崩。储位已定——而储君，与你有养育之恩。',
    choices: [
      { text: '临朝听政，垂帘之后', effect: { flags: ['ending:dowager'], chronicle: '新帝登基，你以太后之尊临朝' }, result: '你扶着幼帝走上丹墀。从今天起，玉玺旁多了一把椅子——你的。' },
      { text: '功成身退，只做太后', effect: { dowager: 5, prestige: 3 }, result: '你把帘子让给了别人。慈宁宫的佛经，比奏折安宁。' },
    ],
  },
  {
    id: 's-slap',
    tier: 'special',
    text: '对家当众扇了你的心腹宫女一巴掌，满院子人都看着。',
    choices: [
      { text: '当场发作，以势压人', effect: { prestige: 3, favor: 2, downfall: 4 }, result: '你一句话让她当众失仪。痛快，但账也结下了。' },
      { text: '冷眼旁观，事后细算', effect: { cunning: 3, downfall: 1, network: 1 }, result: '你没吭声。三天后她的管家婆被查出了贪墨——巧了。' },
    ],
  },
  {
    id: 's-frame-crisis',
    tier: 'special',
    text: '有人往你的汤里下了东西——不是要你的命，是要你的"罪名"。',
    choices: [
      { text: '扣下毒证，反设死局', effect: { cunning: 4, downfall: 6, prestige: 2 }, result: '你原封不动"病"倒了，等着人来自首。来的人，果然来了。' },
      { text: '惊驾直诉，求圣裁断', effect: { emperor: 5, prestige: 3, downfall: -2, cunning: -1 }, result: '皇帝震怒彻查。你哭着喊冤的样子，让圣心偏了三分。' },
    ],
  },
  {
    id: 's-confession',
    tier: 'special',
    text: '夜深人静，你问自己：走到今天，手上到底干不干净？',
    choices: [
      { text: '烧掉过去的账，重新做人', effect: { downfall: -15, prestige: 1, cunning: -2 }, result: '你在佛前烧了那页纸。心轻了，路却没轻。' },
      { text: '不悔。宫里没有干净的路', effect: { cunning: 3, downfall: 3 }, result: '你把那页纸锁进了匣子。这不是坦荡，是清醒。' },
    ],
  },
];
