// 求学阶段事件（7-18 岁）：题海、友谊与青春

import type { LifeEvent } from './types';

export const SCHOOL_EVENTS: LifeEvent[] = [
  {
    id: 's-oly',
    stage: 'school',
    text: '数学老师举着竞赛报名表："这苗子，值得冲一把。"',
    choices: [
      { text: '报名，题海冲刺', effect: { smart: 4, happy: -2, health: -1 }, result: '半年刷了三大本题。奖没拿到最高的，但你的数学从此俯视全班。' },
      { text: '算了，周末要打球', effect: { health: 3, happy: 2 }, result: '球技突飞猛进。数学老师看你的眼神多了点可惜。' },
    ],
  },
  {
    id: 's-friend',
    stage: 'school',
    text: '班里转来个新生，孤零零坐在角落。老师让你带 TA 熟悉环境。',
    choices: [
      { text: '热情招待，掏心掏肺', effect: { charm: 3, happy: 2, chronicle: '交到了一辈子最好的朋友' }, result: '一包辣条开启了十几年的交情。你赚到了。' },
      { text: '公事公办带一圈', effect: { smart: 1 }, result: '带完了，回座位继续写作业。多年后你偶尔会想起这一天。' },
    ],
  },
  {
    id: 's-game',
    stage: 'school',
    text: '同桌神神秘秘掏出手机："就一局。"',
    choices: [
      { text: '来！就一局', effect: { happy: 3, smart: -2, health: -1 }, result: '"就一局"打了整个晚自习。快乐是真的，挨骂也是真的。' },
      { text: '拒绝，继续刷题', effect: { smart: 3, happy: -1 }, result: '月考你进了前十。同桌被没收了手机，看你的眼神很复杂。' },
    ],
  },
  {
    id: 's-crush',
    stage: 'school',
    text: '青春期的第一场心动来得很突然，那个人笑起来真好看。',
    choices: [
      { text: '把心事写进日记，继续埋头学习', effect: { smart: 2, happy: -1 }, result: '日记本锁起来了，成绩单很好看。有些遗憾写下来就算交代了。' },
      { text: '鼓起勇气递了张纸条', effect: { charm: 2, happy: 2, flags: ['crush'] }, result: '纸条的命运未知，但你的心跳了整整三天。青春嘛。' },
    ],
  },
  {
    id: 's-sport',
    stage: 'school',
    text: '运动会报项目了，长跑、跳远，还是后勤组？',
    choices: [
      { text: '报长跑，跑崩也要跑完', effect: { health: 4, happy: 1 }, result: '最后两百米你是在意志力上跑完的。从此你相信身体是练出来的。' },
      { text: '后勤组，给同学递水呐喊', effect: { charm: 2, happy: 1 }, result: '你成了全班的"加油担当"，人缘值悄悄上涨。' },
    ],
  },
  {
    id: 's-pressure',
    stage: 'school',
    text: '考试成绩下滑，家长会上你妈的脸色很难看。',
    choices: [
      { text: '制定计划，收紧玩的时间', effect: { smart: 3, happy: -2 }, result: '作息表贴在了书桌前。三个月后成绩回来了，快乐暂时让了个位。' },
      { text: '跟家里摊牌：压力太大了', effect: { happy: 3, smart: 1, health: 1 }, result: '那晚的谈话比想象中平静。你妈说："分数没有你重要。"你愣了很久。' },
    ],
  },
  {
    id: 's-club',
    stage: 'school',
    text: '社团招新：文学社、编程社、街舞社，海报花花绿绿。',
    choices: [
      { text: '编程社', effect: { smart: 4, chronicle: '写下人生第一行代码，屏幕上跳出 Hello World' }, result: '第一行代码跑通那晚，你兴奋得睡不着。命运的伏笔，此刻埋下。' },
      { text: '街舞社', effect: { health: 3, charm: 3 }, result: '一个月后你能在同学面前来一小段。回头率说明一切。' },
      { text: '文学社', effect: { smart: 2, charm: 2, happy: 1 }, result: '你的随笔被印在了社刊上。你第一次觉得文字有重量。' },
    ],
  },
  {
    id: 's-bully',
    stage: 'school',
    text: '有人总拿你的东西开玩笑，越来越过分。',
    choices: [
      { text: '当众怼回去', effect: { charm: 2, happy: 1, health: -1 }, result: '你嗓门不大，但没人再敢了。有些事就是得当场立规矩。' },
      { text: '报告老师', effect: { smart: 1, happy: -1 }, result: '老师处理了，同学的"玩笑"停了。你学会用规则保护自己。' },
    ],
  },
  {
    id: 's-tutor',
    stage: 'school',
    text: '家里咬牙报了个一对一补习班，学费不便宜。',
    choices: [
      { text: '认真跟完每一节', effect: { smart: 4, money: -5, happy: -1 }, result: '钱包瘪了，短板补上了。你看懂了家里的账本，也更懂了那两个字：值得。' },
      { text: '身在曹营心在汉', effect: { smart: -1, money: -5, happy: 1 }, result: '课时费打了水漂。老师在讲台讲得口干舌燥，你在窗外想入非非。' },
    ],
  },
  {
    id: 's-summer',
    stage: 'school',
    text: '暑假来了：兴趣班、乡下外婆家，还是市区打工体验生活？',
    choices: [
      { text: '去外婆家过夏天', effect: { happy: 3, health: 2 }, result: '蝉鸣、西瓜、井水镇过的桃子。这个夏天你会记一辈子。' },
      { text: '打暑假工体验生活', effect: { smart: 2, charm: 2, money: 2, happy: -1 }, result: '两周站下来，你算明白了：钱不好挣。这堂课比补习班管用。' },
      { text: '兴趣班连轴转', effect: { smart: 3, happy: -2 }, result: '暑假结束你会了一样新东西，但你的快乐已经交了学费。' },
    ],
  },
  {
    id: 's-computer',
    stage: 'school',
    text: '家里那台旧电脑，周末归你怎么用？',
    choices: [
      { text: '捣鼓系统，装了卸卸了装', effect: { smart: 3 }, result: '重装系统十七次后，你成了家里的"电脑专家"。' },
      { text: '看纪录片和公开课', effect: { smart: 3, happy: 1 }, result: '屏幕里的世界比楼道大得多。你悄悄立了几个 flag。' },
      { text: '打游戏打到天亮', effect: { happy: 3, health: -2, smart: -1 }, result: '段位上去了，视力下来了。妈妈掀被子的时候你正在上分。' },
    ],
  },
  {
    id: 's-fight',
    stage: 'school',
    text: '好朋友被人堵在巷子口，你正好路过。',
    choices: [
      { text: '冲上去一起扛', effect: { health: -2, charm: 2, happy: 2, chronicle: '为了朋友硬气了一回' }, result: '挂了彩，但那句"你没跑"对方记了一辈子。' },
      { text: '喊人搬救兵', effect: { smart: 2, happy: -1 }, result: '人齐了，事平了。你临场的反应不丢人，但心里咯噔了一晚。' },
    ],
  },
  {
    id: 's-growth',
    stage: 'school',
    text: '身体像抽条一样往上蹿，镜子里的自己越来越陌生。',
    choices: [
      { text: '开始自律：早睡、锻炼', effect: { health: 3, charm: 2 }, result: '室友还在熬夜，你的轮廓已经清晰起来。自律的红利在悄悄计息。' },
      { text: '放飞自我，该吃吃该睡睡', effect: { happy: 2, health: -1, charm: -1 }, result: '快乐肥仔水是真的快乐。代价推迟到了十年后来收。' },
    ],
  },
];
