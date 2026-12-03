// 青年阶段事件（19-30 岁）：事业起步、恋爱、第一桶金

import type { LifeEvent } from './types';

export const YOUNG_EVENTS: LifeEvent[] = [
  {
    id: 'y-roommate',
    stage: 'young',
    text: '宿舍四个人作息完全对不上：有人通宵游戏，有人早上六点背单词。',
    choices: [
      { text: '申请调换宿舍', effect: { happy: 1, smart: 1, charm: -1 }, result: '新宿舍安静了，但旧圈子也淡了。取舍从此开始。' },
      { text: '随遇而安，练出屏蔽力', effect: { smart: 2, charm: 2, health: -1 }, result: '你在喧闹里戴上了耳塞，也练出了在哪都能睡着的本事。' },
    ],
  },
  {
    id: 'y-intern',
    stage: 'young',
    text: '实习机会来了：一家小公司给得多能学到东西，一家大厂光环足但打杂。',
    choices: [
      { text: '去小公司真刀真枪', effect: { smart: 4, money: 8, chronicle: '在小公司实习，一个人顶一个部门' }, result: '三个月干了五个岗位的活。简历薄，但手上有真功夫。' },
      { text: '去大厂镀金', effect: { charm: 3, smart: 2, money: 5 }, result: '工牌很闪，会议很多。你在茶水间听懂了什么叫"向上管理"。' },
    ],
  },
  {
    id: 'y-love1',
    stage: 'young',
    text: '有人对你有好感，消息回得又快又暖，周末约你看展。',
    choices: [
      { text: '赴约，认真开始一段感情', effect: { charm: 2, happy: 4, money: -2, flags: ['dating'], chronicle: '开始了人生第一段认真的感情' }, result: '那个秋天你笑得比谁都多。恋爱的甜，是柴米油盐也换不来的。' },
      { text: '先忙事业，感情随缘', effect: { smart: 2, money: 3, happy: -1 }, result: '你把日子排得满满当当。深夜改简历时也会想：要是有个人一起就好了。' },
    ],
  },
  {
    id: 'y-invest1',
    stage: 'young',
    text: '同事天天晒基金收益，红彤彤一片："这波行情，闭眼买都赚。"',
    choices: [
      { text: '拿出一半积蓄入场', effect: { stock: 20, happy: 1 }, result: '买完当天就涨了。你开始每天刷新三次行情软件。' },
      { text: '小额试水先学规矩', effect: { stock: 5, smart: 2 }, result: '一万块买了教训也买了经验：市场先生情绪比你想象的还飘。' },
      { text: '不碰，存着踏实', effect: { smart: 1, happy: -1 }, result: '存款数字稳稳当当。看着别人晒收益，你嘴里酸酸的但睡得香。' },
    ],
  },
  {
    id: 'y-996',
    stage: 'young',
    text: '公司进入项目冲刺期，"自愿"加班成了默认选项。',
    choices: [
      { text: '拼了，冲个绩效', effect: { money: 15, smart: 2, health: -4, happy: -2 }, result: '季度评优你拿了 A。体检报告也悄悄多了两个箭头。' },
      { text: '到点就走，身体第一', effect: { health: 3, happy: 2, money: -5 }, result: '绩效 B，但你的头发保住了。领导谈话时你说了句"长期主义"。' },
    ],
  },
  {
    id: 'y-rent',
    stage: 'young',
    text: '租房到期：换离公司近的单间贵两千，住远点合租能省一半。',
    choices: [
      { text: '租近的，时间贵过钱', effect: { money: -6, happy: 2, smart: 2 }, result: '每天多睡一小时、多读半小时书。通勤的命，你不想认。' },
      { text: '合租省钱，攒下第一桶金', effect: { money: 6, happy: -1, charm: 1 }, result: '舍友的炒菜味、抢厕所大战，你都忍了。存款数字很争气。' },
    ],
  },
  {
    id: 'y-side',
    stage: 'young',
    text: '你下班捣鼓的副业有了起色：有人愿意付费了。',
    choices: [
      { text: '加大投入认真做', effect: { money: 10, smart: 3, health: -2, chronicle: '副业第一笔收入到账' }, result: '副业月入超过工资那天，你把截图设成了手机壁纸。' },
      { text: '小打小闹图个乐', effect: { money: 3, happy: 2 }, result: '赚得不多，但"睡后收入"这四个字让你笑出了声。' },
    ],
  },
  {
    id: 'y-breakup',
    stage: 'young',
    text: '这段感情走到十字路口：两个人想去的方向，越来越远。',
    choices: [
      { text: '认真谈一次，好聚好散', effect: { happy: -3, smart: 2, charm: 1, chronicle: '体面地结束了一段感情' }, result: '谈完那天你走了很远很远的路。有些成长，就是疼出来的。' },
      { text: '再撑一撑，也许会好', effect: { happy: -2, health: -1, flags: ['dating'] }, result: '又撑了半年。该来的还是来了，但你不后悔再试一次。' },
    ],
  },
  {
    id: 'y-stock-crash',
    stage: 'young',
    text: '市场大跌，你账户里的绿字刺眼，群里哀嚎一片。',
    choices: [
      { text: '越跌越买，逆向加仓', effect: { stock: 15, smart: 2 }, result: '你把闲钱打了进去。三个月后回头看，这是你做过最酷的决定。' },
      { text: '割肉离场，眼不见为净', effect: { sellStock: true, happy: 1 }, result: '落袋虽然缩水，但睡了个好觉。你发誓下次要做足功课再进场。' },
      { text: '装死不动，关掉软件', effect: { smart: 1, happy: -1 }, result: '你选择了鸵鸟策略。市场先生用时间教育了你。' },
    ],
  },
  {
    id: 'y-offer',
    stage: 'young',
    text: '两个 offer：一个钱多事少没成长，一个钱少事多学得多。',
    choices: [
      { text: '选钱少的成长型', effect: { smart: 4, money: 5, happy: 1, chronicle: '选择了成长快的岗位，工资暂时让位' }, result: '头两年很苦，第三年你的身价翻了一倍。时间站了你这边。' },
      { text: '选钱多的安稳型', effect: { money: 15, happy: 2, smart: -1 }, result: '薪水爽了两年，你开始担心原地踏步这个词。' },
    ],
  },
  {
    id: 'y-marathon',
    stage: 'young',
    text: '公司团建报了个半程马拉松，没人报名，HR 眼神扫过你。',
    choices: [
      { text: '报！练三个月冲一场', effect: { health: 4, happy: 2, chronicle: '完成了人生第一个半马' }, result: '冲过终点那刻，你哭着笑。原来身体的极限是心里画出来的。' },
      { text: '装没看见', effect: { health: -1, happy: 0 }, result: '你在工位上装死成功了。跑步机在角落积了灰。' },
    ],
  },
  {
    id: 'y-scam',
    stage: 'young',
    text: '"内部消息""稳赚不赔"——老同学的"项目"向你敞开大门。',
    choices: [
      { text: '天上不会掉馅饼，拒绝', effect: { smart: 2, happy: 1 }, result: '半年后那位同学的公司上了新闻。你请自己吃了顿好的庆祝清醒。' },
      { text: '投点钱试试水', effect: { money: -25, happy: -3, smart: 2 }, result: '钱没回来，同学也不回消息了。这学费交得心疼但管用。' },
    ],
  },
  {
    id: 'y-house1',
    stage: 'young',
    text: '家里催着看房："早点上车，不然永远追不上。"',
    choices: [
      { text: '掏空六个钱包上车', effect: { house: 1, money: -60, happy: 1, flags: ['houseowner'], chronicle: '签下人生第一套房贷合同' }, result: '房产证到手，存款见底。深夜你会看着还款计划表发呆，但那扇窗是你的了。' },
      { text: '再等等，房价没准会跌', effect: { smart: 1, happy: -1 }, result: '你赌对了三年后的回调，也赌输了这三年的从容。市场从不给标准答案。' },
    ],
    cond: { minMoney: 60 },
  },
  {
    id: 'y-startup1',
    stage: 'young',
    text: '老同事拉你创业："产品我都有了，就缺你这样的人。"',
    choices: [
      { text: '辞职入伙，搏一把', effect: { business: 1, money: -30, happy: 2, chronicle: '辞职创业，工位换成了出租屋客厅' }, result: '第一间"办公室"是你家客厅。累到极致也爽到极致。' },
      { text: '婉拒，安稳要紧', effect: { happy: -1, smart: 1 }, result: '两年后他们拿了融资，庆功宴没叫你。你盯着天花板想了很久。' },
    ],
    cond: { minMoney: 30 },
  },
];
