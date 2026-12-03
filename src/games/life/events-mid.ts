// 中年阶段事件（31-55 岁）：上有老下有小，事业与资产的下半场

import type { LifeEvent } from './types';

export const MID_EVENTS: LifeEvent[] = [
  {
    id: 'm-kids',
    stage: 'mid',
    text: '产房外你来回踱步，听见第一声啼哭。',
    choices: [
      { text: '迎接新生命', effect: { happy: 4, money: -10, health: -2, flags: ['kids'], chronicle: '当了爸爸/妈妈，人生进入新的章节' }, result: '那个皱巴巴的小家伙抓住你手指的瞬间，你忽然懂了什么叫责任。' },
    ],
    cond: { flag: 'married', noFlag: 'kids' },
  },
  {
    id: 'm-promotion',
    stage: 'mid',
    text: '管理岗空出来了：带团队钱更多，但要背整条线的指标。',
    choices: [
      { text: '竞聘上岗', effect: { money: 25, smart: 2, health: -2, happy: -1, chronicle: '升上管理岗，开始为团队失眠' }, result: '你学会了在会议室里说"我兜底"。头发比指标先扛不住。' },
      { text: '留在技术线深耕', effect: { smart: 3, health: 1, money: 5 }, result: '你成了领域里最难替代的那个人。管人不如管事，你选了后者。' },
    ],
  },
  {
    id: 'm-health',
    stage: 'mid',
    text: '体检报告出了：几个箭头，医生盯着你看："再这样熬下去，药就别想停了。"',
    choices: [
      { text: '全面整改：戒熬夜、办健身卡', effect: { health: 5, money: -3, happy: -1 }, result: '半年后箭头下去了两个。身体这台机器，保养要趁早。' },
      { text: '药按时吃，班照样熬', effect: { health: -3, money: 10, happy: -1 }, result: '指标稳住了，靠的是药片。你心知这不是长久之计。' },
    ],
  },
  {
    id: 'm-school',
    stage: 'mid',
    text: '孩子上学了，学区、辅导班、兴趣班，每一样都是钞票粉碎机。',
    choices: [
      { text: '咬牙上最好的资源', effect: { money: -30, happy: 1, smart: 1 }, result: '钱包大出血，孩子的作文里却写着"我的爸爸很忙"。你愣了一下。' },
      { text: '量力而行，多陪少报', effect: { money: -10, happy: 3, health: 1 }, result: '周末的公园里多了你们的身影。陪伴这件小事，回报周期很长但很稳。' },
    ],
    cond: { flag: 'kids' },
  },
  {
    id: 'm-risk',
    stage: 'mid',
    text: '朋友拉你入伙一个实体项目："钱生钱，躺着分红。"',
    choices: [
      { text: '尽调后投一笔', effect: { money: -50, smart: 2 }, result: '项目年化居然真的稳定。你第一次体会到：钱在替你上班。' },
      { text: '全投进去赌大的', effect: { money: -120, smart: 1, happy: -2 }, result: '项目黄了。你把"风险"两个字重新抄了一百遍。' },
      { text: '坚决不碰', effect: { smart: 1, happy: 1 }, result: '朋友的饭店倒是开起来了，只是分红永远在路上。你睡得着，就赢了一半。' },
    ],
    cond: { minMoney: 50 },
  },
  {
    id: 'm-parents',
    stage: 'mid',
    text: '老人住院了，你第一次在缴费单上替他们做主。',
    choices: [
      { text: '请最好的护理，钱不是问题', effect: { money: -20, happy: 1, health: -1 }, result: '老人康复出院那天，攥着你的手不说话。有些支出买不来，但值得。' },
      { text: '自己轮流陪护', effect: { health: -3, happy: 2, money: -5 }, result: '你在病床边睡了半个月。累到虚脱，但心里踏实。' },
    ],
  },
  {
    id: 'm-midlife',
    stage: 'mid',
    text: '四十岁生日那晚，你盯着天花板突然想：我这辈子就这样了吗？',
    choices: [
      { text: '换赛道，重燃一次', effect: { smart: 3, happy: 3, money: -10, health: -1, chronicle: '四十岁那年，你把自己重新推倒重来了一次' }, result: '转型的第一年狼狈又新鲜。你发现自己居然还有心跳加速的能力。' },
      { text: '认了，稳定就是福气', effect: { happy: 1, health: 2 }, result: '你把野心调成了省电模式。日子安安稳稳，偶尔夜深时会想起那个没走的路口。' },
    ],
    cond: { minAge: 38 },
  },
  {
    id: 'm-stock2',
    stage: 'mid',
    text: '牛市来了，周围人都在谈翻倍。你的手指悬在"加仓"上。',
    choices: [
      { text: '纪律加仓，止盈线写死', effect: { stock: 60, smart: 2 }, result: '你设了止盈线并真的执行了。市场教了你十年，你终于学会先听纪律的。' },
      { text: '梭哈，富贵险中求', effect: { stock: 150, happy: 2 }, result: '账户市值一路飘红。你白天谈笑风生，夜里偷偷看了三次睡得着吗。' },
      { text: '落袋为安，不再恋战', effect: { sellStock: true, smart: 1 }, result: '清仓那天大盘还在涨，半年后跌回原点。你请自己喝了顿酒：稳住，就赢了。' },
    ],
  },
  {
    id: 'm-expansion',
    stage: 'mid',
    text: '生意有了口碑，合伙人劝你扩张："再不开分店，市场就是别人的了。"',
    choices: [
      { text: '扩张！把牌子立起来', effect: { business: 2, money: -60, chronicle: '生意扩张，从一家店做成了一个盘子' }, result: '第二家店开业那天，你在门口站了半小时。累，但值。' },
      { text: '守好基本盘，不冒进', effect: { money: 20, smart: 2, happy: 1 }, result: '隔壁家扩张半年就倒了。你摸着稳定的现金流说了句：挺好。' },
    ],
    cond: { flag: 'biz' },
  },
  {
    id: 'm-hobby',
    stage: 'mid',
    text: '你翻出压箱底的爱好：相机、鱼竿，还是那把落灰的吉他？',
    choices: [
      { text: '认真捡起来，报个班', effect: { happy: 4, charm: 2, money: -3, health: 1 }, result: '每周三晚上的两小时，成了你给自己的礼物。中年人的自救，从爱好开始。' },
      { text: '算了吧，哪有那个闲工夫', effect: { happy: -2 }, result: '爱好又躺回了箱子底。你在朋友圈看别人晒作品，默默点了个赞。' },
    ],
  },
  {
    id: 'm-friend',
    stage: 'mid',
    text: '老友聚会，有人已经财务自由，有人正过得很艰难，酒过三巡气氛微妙。',
    choices: [
      { text: '不动声色，能帮的帮一把', effect: { money: -10, charm: 2, happy: 2, flags: ['goodwill'] }, result: '你悄悄给困难的那位结了账、介绍了活。真正的体面是让所有人舒服。' },
      { text: '只叙旧，不谈钱与境遇', effect: { happy: 2, charm: 1 }, result: '你们聊了整晚的青春。四十岁的人聊十七岁的事，眼睛都是亮的。' },
    ],
  },
  {
    id: 'm-checkup2',
    stage: 'mid',
    text: '同事在工位上倒下了，急救车呼啸而出。全公司安静了一整天。',
    choices: [
      { text: '立刻重排作息，健康优先', effect: { health: 4, money: -5, happy: 1 }, result: '你把工位上的咖啡换成了茶，晚上十一点后手机进客厅。命是自己的。' },
      { text: '感慨一番，一切照旧', effect: { health: -2, happy: -1 }, result: '三天后你又在凌晨一点回消息。震惊是三天保质期的。' },
    ],
  },
  {
    id: 'm-give',
    stage: 'mid',
    text: '你收到了家乡小学的捐助倡议书——当年，你也坐在那样的教室里。',
    choices: [
      { text: '捐一笔，匿名', effect: { money: -15, happy: 3, flags: ['goodwill'], chronicle: '给老家的小学捐了一间图书角' }, result: '半年后收到孩子们的照片，图书角前排坐满了人。你把照片设成了屏保。' },
      { text: '暂时力有不逮，先顾好家', effect: { happy: -1, smart: 1 }, result: '你把倡议书夹进了记事本。有些心愿，晚一点实现也是实现。' },
    ],
    cond: { minMoney: 20 },
  },
];
