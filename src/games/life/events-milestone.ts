// 里程碑事件：固定年龄必触发的人生大节点

import type { LifeEvent } from './types';

export const MILESTONE_EVENTS: LifeEvent[] = [
  {
    id: 'ms-enroll',
    stage: 'milestone',
    milestoneAge: 6,
    text: '开学第一天，你背着比自己还宽的书包进了校门。',
    choices: [
      { text: '坐第一排，认真听讲', effect: { smart: 3, happy: 1, chronicle: '背上书包，开始读书生涯' }, result: '你在第一排坐了整整一年，老师记住了你的名字。' },
      { text: '放学就疯跑，童年要野', effect: { health: 3, happy: 2, smart: -1 }, result: '你成了操场上跑得最快的孩子，作业嘛……明天再说明天再说。' },
    ],
  },
  {
    id: 'ms-zhongkao',
    stage: 'milestone',
    milestoneAge: 15,
    text: '中考出分，志愿表摊在桌上：普高，还是职校学门手艺？',
    choices: [
      { text: '读普高，冲大学', effect: { smart: 3, happy: -1 }, result: '题海三年在你面前展开。你咬了咬牙，签下了自己的名字。' },
      { text: '读职校，早点练手艺', effect: { health: 2, money: 3, flags: ['skill'] }, result: '你选了门吃饭的手艺。教室换成了车间，油污里全是机会。' },
    ],
  },
  {
    id: 'ms-gaokao',
    stage: 'milestone',
    milestoneAge: 18,
    text: '高考成绩公布：分数单薄得像张纸，人生却要压上全部分量。',
    choices: [
      { text: '志愿填到大城市名校去', effect: { smart: 6, happy: 2, money: -5, flags: ['degree', 'degreeGood'], chronicle: '考进名校，人生的天花板被自己顶开了一条缝' }, result: '录取通知到手那天，你家饭桌上多了一桌好菜。' },
      { text: '本地普通大学，稳稳读完', effect: { smart: 3, money: -3, flags: ['degree'] }, result: '离家近，学费省。你在普通班里读出了自己的节奏。' },
      { text: '不读了，提前闯社会', effect: { money: 5, health: 1, charm: 1, flags: ['noDegree'], chronicle: '十八岁进入社会，文凭让位于阅历' }, result: '你把课本换成了工装。世界是一间更大的学校，学费按顿收。' },
    ],
  },
  {
    id: 'ms-graduate',
    stage: 'milestone',
    milestoneAge: 22,
    text: '毕业季：同学各奔东西，你的下一站在哪里？',
    choices: [
      { text: '考研/深造，再读几年', effect: { smart: 5, money: -5, flags: ['graduate'], chronicle: '选择继续深造，把起点再垫高一截' }, result: '自习室的灯又陪你熬了两年。学历这张牌，你打得更厚了。' },
      { text: '进大厂/大企业', effect: { money: 15, smart: 2, charm: 1 }, result: '工牌、工位、早高峰。你成了大城市格子间里的一员。' },
      { text: '考编上岸，安稳落袋', effect: { happy: 2, health: 1, money: 5, flags: ['stable-job'] }, result: '笔试面试一路过关。家里饭桌上的气氛，从来没有这么好过。' },
      { text: '去小公司野蛮生长', effect: { smart: 3, money: 5, health: -1 }, result: '你选了最累的那条路。三年后回头看，全是成长的痕迹。' },
    ],
    cond: { flag: 'degree' },
  },
  {
    id: 'ms-marry',
    stage: 'milestone',
    milestoneAge: 28,
    text: '家里开始明示暗示："差不多了，该成个家了。"',
    choices: [
      { text: '遇到对的人，结婚', effect: { happy: 4, money: -15, flags: ['married'], chronicle: '走进了婚姻，人生多了一个人同行' }, result: '婚礼那天你喝多了，抱着兄弟哭得像个孩子。' },
      { text: '单身自由，不将就', effect: { happy: 2, money: 5, health: 1 }, result: '你把日子过成了自己喜欢的样子。亲戚的催婚，你练出了免疫。' },
      { text: '再等等，缘分未到', effect: { happy: -1, smart: 1 }, result: '你说"急什么"。话是这么说，相亲软件还是悄悄下了。' },
    ],
    cond: { noFlag: 'married' },
  },
  {
    id: 'ms-retire',
    stage: 'milestone',
    milestoneAge: 60,
    text: '退休手续办完，工牌交回的那一瞬间，你有点恍惚。',
    choices: [
      { text: '彻底退休，日子是自己的了', effect: { happy: 3, health: 2, chronicle: '正式退休，人生进入自由支配模式' }, result: '你睡到了自然醒，然后去公园走了一万步。自由的味道，原来是茶味的。' },
      { text: '返聘/顾问，发挥余热', effect: { money: 20, smart: 1, health: -1 }, result: '年轻人喊你"老师"。你骂着"卷什么卷"，还是把手艺倾囊相授了。' },
    ],
  },
  {
    id: 'ms-memoir',
    stage: 'milestone',
    milestoneAge: 80,
    text: '八十岁了。夕阳正好，你想给这一辈子留点痕迹。',
    choices: [
      { text: '写回忆录', effect: { smart: 2, happy: 3, chronicle: '八十岁写完了回忆录，标题就叫《值了》' }, result: '你写了三个月，删了又写。最后扉页上就一句：这一生，值了。' },
      { text: '把故事讲给孩子们听', effect: { happy: 3, charm: 2 }, result: '饭桌上你一开口，孩子们就放下手机围过来。故事比菜先被"吃"完。' },
    ],
    cond: { minAge: 80 },
  },
];
