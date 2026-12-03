// 低位事件（秀女~常在）：初入宫的立足期

import type { PalaceEvent } from './types';

export const LOW_EVENTS: PalaceEvent[] = [
  {
    id: 'l-audience',
    tier: 'low',
    text: '初入选秀，内务府按例引新入宫的秀女给皇后请安。',
    choices: [
      { text: '规规矩矩，一丝不差', effect: { prestige: 3, dowager: 3 }, result: '皇后颔首："是个懂规矩的。"第一印象稳了。' },
      { text: '言语间露一点俏皮', effect: { favor: 3, cunning: 1, prestige: -1 }, result: '皇后嘴角微动，分不清是笑意还是不满——但你被记住了。' },
    ],
  },
  {
    id: 'l-room',
    tier: 'low',
    text: '分宫安置，内务府把你分到偏僻的小院，屋里的炭火都有点潮。',
    choices: [
      { text: '打点管事嬷嬷，换个好院子', effect: { cunning: 2, network: 2, favor: 1 }, result: '一匣子银镯子递过去，三天后你住进了向阳的厢房。规矩是死的，人是活的。' },
      { text: '将就住下，不争一时', effect: { cunning: 1, dowager: 2 }, result: '你安静得像一滴墨。没人注意到你，正好。' },
    ],
  },
  {
    id: 'l-sister',
    tier: 'low',
    text: '同期入宫的秀女主动示好："咱们同屋，互相有个照应。"',
    choices: [
      { text: '结为姐妹，互为耳目', effect: { network: 4, flags: ['allies'] }, result: '从此宫里有个人替你留意风吹草动。耳目，就是低位者的命。' },
      { text: '客气疏离，保持距离', effect: { cunning: 2, network: -1 }, result: '你不欠谁的人情，也少了一双眼睛。' },
    ],
  },
  {
    id: 'l-encounter',
    tier: 'low',
    text: '御花园里你"恰好"遇见圣驾——这相遇的时机，妙得像剧本。',
    choices: [
      { text: '从容行礼，留三分惊艳', effect: { favor: 4, emperor: 6, beauty: 1, cunning: 1 }, result: '皇帝多看了你两眼："抬起头来。"这一抬，抬出了你的第一次机遇。' },
      { text: '低头避让，退入小径', effect: { cunning: 2, dowager: 1 }, result: '你退得干脆。有人把这份"守礼"记在心里。' },
    ],
  },
  {
    id: 'l-poison-rumor',
    tier: 'low',
    text: '有宫女嚼舌：说你在背地里编排受宠的答应。',
    choices: [
      { text: '抓住造谣者当面对质', effect: { cunning: 3, downfall: 2, network: 1 }, result: '你三句话问得宫女跪地求饶。狠，但有效——谣言当天就死了。' },
      { text: '不辩解，让时间澄清', effect: { prestige: 2, dowager: 2, downfall: -2 }, result: '半个月后谣言不攻自破。皇后提了一句："那位妹妹沉得住气。"' },
    ],
  },
  {
    id: 'l-tea',
    tier: 'low',
    text: '太后寿辰将至，各宫都在备礼，你的份例银子却少得可怜。',
    choices: [
      { text: '亲手绣一幅寿字图', effect: { favor: 3, dowager: 5, beauty: -1 }, result: '针脚里全是心血。太后摸着绣面说了句"有心"，你的名字进了太后的耳朵。' },
      { text: '借钱置办贵重摆件', effect: { favor: 2, dowager: 2, cunning: 1 }, result: '礼是体面的，可借钱的事也传开了。面子与里子，你先顾了面子。' },
    ],
  },
  {
    id: 'l-bully',
    tier: 'low',
    text: '得宠的答应克扣了你的份例，还放话让你"认清身份"。',
    choices: [
      { text: '忍下，搜集她的把柄', effect: { cunning: 4, downfall: 1, network: 1 }, result: '你记下了她私授宫女财物的一切。把柄这东西，攒着总有用。' },
      { text: '直接告到掌事姑姑处', effect: { prestige: 2, network: 1, cunning: -1, downfall: -2 }, result: '份例补回来了。有人夸你胆正，也有人说你不识趣。' },
    ],
  },
  {
    id: 'l-learn',
    tier: 'low',
    text: '夜里长街寂静，你有个难得的空闲：练字、学琴，还是打听各宫消息？',
    choices: [
      { text: '苦练琴艺，一技傍身', effect: { beauty: 2, favor: 2 }, result: '三个月后你的琴声能让回廊里的猫都停下。技多不压身。' },
      { text: '收买小太监，织一张信息网', effect: { cunning: 3, network: 3, downfall: 1 }, result: '几吊银子换来一张嘴。后宫的消息，比圣旨跑得还快。' },
      { text: '读书养性，静待时机', effect: { cunning: 2, prestige: 2 }, result: '你把《女诫》读出了兵法的味道。静，也是一种攻。' },
    ],
  },
  {
    id: 'l-snow',
    tier: 'low',
    text: '初雪那天，皇帝在梅林里驻足，随行的只有贴身太监。',
    choices: [
      { text: '踏雪寻梅，不请自来', effect: { favor: 3, emperor: 5, cunning: 1, downfall: 1 }, result: '你"偶遇"得恰到好处，吟了一句应景的诗。皇帝笑了——宫里的雪，今晚格外白。' },
      { text: '远远避开圣驾', effect: { dowager: 2, prestige: 1 }, result: '你转身走了另一条路。有些相遇，时机未到。' },
    ],
  },
  {
    id: 'l-maid',
    tier: 'low',
    text: '分到你名下的小宫女笨手笨脚，人人说她没用。',
    choices: [
      { text: '耐心调教，收其忠心', effect: { network: 3, cunning: 1 }, result: '半年后她成了你最贴心的耳目。忠心比聪明难得。' },
      { text: '换掉，要个利落的', effect: { cunning: 1, network: -1 }, result: '新人确实利落，只是眼睛滴溜溜转——她是别宫放进来的。' },
    ],
  },
  {
    id: 'l-invite',
    tier: 'low',
    text: '受宠的贵人邀你去她宫里"喝茶叙话"，去或不去，都是学问。',
    choices: [
      { text: '赴宴，谨言慎行', effect: { network: 3, cunning: 2 }, result: '茶喝了三巡，你一个字都没多讲。回来路上你想：这茶不白喝。' },
      { text: '称病不去', effect: { cunning: 2, prestige: -1, downfall: -1 }, result: '病的消息传出去了。有人说你清高，也有人说你识趣。' },
    ],
  },
];
