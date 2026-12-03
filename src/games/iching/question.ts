// 问事断：把卦象与占断结论落到用户所问的具体事情上
// 纯规则推导：卦运等级 + 所占卦爻辞用词 + 之卦走向，全部可解释，不凭空编造

import type { CastResult, Hexagram, Judgment } from './types';

/** 问事类型 */
export type AskTopic =
  | 'exam'
  | 'career'
  | 'love'
  | 'wealth'
  | 'health'
  | 'travel'
  | 'lost'
  | 'lawsuit'
  | 'decision'
  | 'hazard'
  | 'general';

/** 吉凶等级 */
export type Level = 'great' | 'good' | 'even' | 'bad' | 'worst';

export interface AskReading {
  /** 识别出的问事类型 */
  topic: AskTopic;
  /** 类型中文名，如「考试」 */
  topicLabel: string;
  /** 用户原问题 */
  question: string;
  /** 吉凶等级 */
  level: Level;
  /** 等级中文名：大吉/偏吉/平/偏凶/大凶 */
  levelLabel: string;
  /** 针对该问题的明确结论（「平」级也按卦象得分正负定向作答），如「能过，而且把握不小」 */
  verdict: string;
  /** 卦象分析条目（结论依据） */
  reasons: string[];
  /** 针对该问题的建议 */
  advice: string;
  /** 多爻齐动等额外提示（可选） */
  caution?: string;
}

const LEVEL_LABEL: Record<Level, string> = {
  great: '大吉',
  good: '偏吉',
  even: '平',
  bad: '偏凶',
  worst: '大凶',
};

/** 通行卦运参考等级（-2 凶 ~ 2 吉），用于给卦象定基调 */
const HEX_LEVEL: Record<string, number> = {
  乾: 2, 坤: 1, 屯: -1, 蒙: 0, 需: 1, 讼: -1, 师: 1, 比: 1,
  小畜: 0, 履: 0, 泰: 2, 否: -2, 同人: 1, 大有: 2, 谦: 2, 豫: 1,
  随: 1, 蛊: 0, 临: 1, 观: 0, 噬嗑: 0, 贲: 0, 剥: -2, 复: 2,
  无妄: 1, 大畜: 1, 颐: 1, 大过: -1, 坎: -2, 离: 1, 咸: 1, 恒: 1,
  遯: 0, 大壮: 0, 晋: 1, 明夷: -2, 家人: 1, 睽: -1, 蹇: -2, 解: 1,
  损: 0, 益: 2, 夬: 0, 姤: -1, 萃: 1, 升: 2, 困: -2, 井: 1,
  革: 2, 鼎: 2, 震: 1, 艮: 0, 渐: 1, 归妹: -1, 丰: 1, 旅: -1,
  巽: 0, 兑: 1, 涣: 1, 节: 1, 中孚: 1, 小过: 0, 既济: 1, 未济: 0,
};

/** 八经卦象意 */
const TRIGRAM_IMAGE: Record<string, string> = {
  乾: '天、刚健',
  兑: '泽、喜悦',
  离: '火、光明',
  震: '雷、震动',
  巽: '风、顺入',
  坎: '水、险陷',
  艮: '山、静止',
  坤: '地、柔顺',
};

/** 平局定向措辞：「平」级按得分正负二选一，问必有答 */
type EvenSplit = { pos: string; neg: string };

interface TopicDef {
  key: AskTopic;
  label: string;
  match: RegExp;
  /** 附加条件：match 命中后还须命中此正则才归类（凶事需要「是非问 + 凶事词」双条件） */
  and?: RegExp;
  /** 各等级下对所问的直接回答；「平」级传 EvenSplit 按得分正负定向，不给模棱两可的答案 */
  verdict: { [L in Level]: string | EvenSplit };
  /** 各等级下的行动建议 */
  advice: { [L in Level]: string | EvenSplit };
}

/** 问事类型定义：按匹配优先级排列，先匹配者优先（如「考驾照」先归考试） */
const TOPIC_DEFS: TopicDef[] = [
  {
    key: 'exam',
    label: '考试',
    match: /考|试|证|驾照|车本|面试|笔试|答辩|升学|考研|公考|高考|期末|入学/,
    verdict: {
      great: '能过，而且把握不小',
      good: '能过，正常发挥就行',
      even: { pos: '能过，但分数不会宽裕', neg: '悬，多半差一口气——临场发挥定生死' },
      bad: '不太乐观，有明显短板要补',
      worst: '恐怕难过，做好再考一次的准备',
    },
    advice: {
      great: '按现在的准备状态去考，别临时改方法、换资料，稳住就是赢。',
      good: '基本功够了，别紧张，把会做的分拿稳，细节别丢。',
      even: '别赌运气：今晚把最薄弱的环节再过一遍，考场上先保过线。',
      bad: '先抓最容易丢分的地方补救，流程、细节、心态三样都过一遍。',
      worst: '认清形势，这次输在准备不足；考完立刻复盘，下次按计划来。',
    },
  },
  {
    key: 'lawsuit',
    label: '是非官司',
    match: /官司|诉讼|仲裁|起诉|纠纷|被告|原告|打官司|律师|立案/,
    verdict: {
      great: '占理在我，结果对你有利',
      good: '总体有利，稳扎稳打即可',
      even: { pos: '略有胜算，把证据做实', neg: '略处下风，胜负在证据与程序' },
      bad: '形势不利，硬打容易吃亏',
      worst: '多半败诉，继续纠缠损失更大',
    },
    advice: {
      great: '据理推进，该提交的证据及时提交，不必过度退让。',
      good: '证据链补齐，程序别出错，能调解就留一条退路。',
      even: '别情绪化，先把证据和时效理清楚，再决定进退。',
      bad: '优先考虑调解止损，别把精力全押在硬碰硬上。',
      worst: '尽早止损、寻求和解，保存实力比争一口气重要。',
    },
  },
  {
    key: 'lost',
    label: '寻物',
    match: /丢|找不|寻物|失物|掉在|落在哪|不见了|找不到/,
    verdict: {
      great: '东西还在，能找到',
      good: '大概率能找回',
      even: { pos: '有机会找到，别乱翻按动线找', neg: '悬，找得回找不回五五开' },
      bad: '找回的希望不大',
      worst: '多半找不回来了',
    },
    advice: {
      great: '别乱翻，回到最后用过它的地方按原路找一遍。',
      good: '从最近一次使用的地点往回推，问问身边人。',
      even: '先回忆完整动线，再去可能遗失的地点逐个确认。',
      bad: '别把时间全耗在找上，先处理补办、挂失等后手。',
      worst: '接受现实，尽快补办或止损，别为旧物耽误正事。',
    },
  },
  {
    key: 'health',
    label: '健康',
    match: /病|健康|手术|身体|医院|体检|治疗|康复|疼|不适/,
    verdict: {
      great: '身体底子好，问题不大',
      good: '总体向好，按医嘱即可',
      even: { pos: '问题可控，但必须管', neg: '偏不容乐观，别拖' },
      bad: '有问题，需要认真对待',
      worst: '不可轻视，尽快就医排查',
    },
    advice: {
      great: '保持节奏，别自己吓自己，定期复查即可。',
      good: '按医嘱调理，作息规律，别硬扛。',
      even: '别拖：把该做的检查做了，早发现早处理。',
      bad: '尽快去正规医院系统检查，不要依赖偏方。',
      worst: '立即就医、做全面检查，把专业判断交给医生。',
    },
  },
  {
    key: 'travel',
    label: '出行',
    match: /出行|旅行|旅游|出差|搬家|远行|回老家|航班|机票|火车|自驾|出发/,
    verdict: {
      great: '行程顺利，放心出发',
      good: '整体顺，注意细节即可',
      even: { pos: '能走成，路上有小波折', neg: '波折不小，多半要折腾一下' },
      bad: '路上容易出岔子',
      worst: '建议改期或取消',
    },
    advice: {
      great: '按计划走，证件行李提前一晚备好。',
      good: '时间留点余量，别卡点赶车赶机。',
      even: '把改签、延误的预案想好，重要物品随身。',
      bad: '非必要不赶时间点，行程尽量留缓冲。',
      worst: '能改期就改期，实在要走就买好保险、留足备用时间。',
    },
  },
  {
    key: 'love',
    label: '感情',
    match: /感情|喜欢|表白|复合|结婚|婚|恋爱|对象|分手|相亲|追求|暧昧/,
    verdict: {
      great: '感情走向很好，值得推进',
      good: '有戏，主动一点更好',
      even: { pos: '有戏，但得主动推进', neg: '淡得很，缘分未到火候' },
      bad: '阻力不小，别急着下结论',
      worst: '此路多半不通，早做打算',
    },
    advice: {
      great: '真诚表达，别端着，机会在眼前。',
      good: '主动创造相处机会，把话说开。',
      even: '先观察对方的真实态度，别把猜测当结论。',
      bad: '放慢节奏，先解决现实问题再谈感情。',
      worst: '别在无望的关系里消耗自己，体面退出。',
    },
  },
  {
    key: 'wealth',
    label: '财运',
    match: /钱|财|投资|股票|基金|生意|买卖|回本|赚|亏|贷款|理财|收入/,
    verdict: {
      great: '财路通，收益可期',
      good: '求财有望，落袋为安',
      even: { pos: '能小赚，别贪大', neg: '保本为主，赚头有限' },
    },
    advice: {
      great: '按既定方案执行，见好就收，别加杠杆。',
      good: '小步推进、及时锁定收益，别恋战。',
      even: { pos: '可以进，但只投看得懂的部分，见利就收。', neg: '这钱先别动，守住本金，等卦象转好。' },
      bad: '暂缓投入，先保住现金流。',
      worst: '立即止损，别再追加，别用借贷去赌。',
    },
  },
  {
    key: 'career',
    label: '事业',
    match: /工作|求职|跳槽|升职|加薪|录用|入职|事业|裁员|offer|老板|同事|项目/,
    verdict: {
      great: '事业顺遂，可大胆推进',
      good: '总体向好，稳步推进',
      even: { pos: '有机会成，把握在你手上', neg: '变数不小，多半难如预期' },
      bad: '阻力不小，宜守不宜攻',
      worst: '此路不通，建议转方向',
    },
    advice: {
      great: '抓住窗口期，主动争取，别错过时机。',
      good: '把手头的事做扎实，机会自然来找你。',
      even: '多做预案，别把宝全押在一个选项上。',
      bad: '先稳住基本盘，别裸辞、别硬顶。',
      worst: '及时调整方向，换赛道比硬撑更划算。',
    },
  },
  {
    key: 'hazard',
    label: '凶事',
    // 需「是非问式」+「凶事词」双条件命中才归类：单说「生日喝多了」陈述句不算
    match: /会不会|能否|是否会|会不会突然|可别|会不会真的/,
    and: /闹事|出事|吵架|打架|冲突|喝多|喝醉|酗酒|酒驾|车祸|翻车|受骗|被骗|上当|亏空|破产|被裁|裁员|离婚|出轨|被抓|坐牢|牢狱|复发|恶化|传染|走丢|迷路|失联|出岔子|出乱子|闹掰|闹翻|翻脸|失控|发酒疯|误事|耽误|迟到|违约|毁约|跳票|鸽了|黄了|吹了/,
    verdict: {
      great: '不会——卦象安稳，此事多半不至发生',
      good: '基本不会——虽有小波动，但不至于闹到那一步',
      even: { pos: '不会闹——卦象尚稳，守住底线就没事', neg: '会闹——按卦象看，放任下去多半要出事' },
      bad: '有此风险——按卦象看，放任下去多半会闹出来',
      worst: '按卦象看多半会——此事发生的倾向相当明显',
    },
    advice: {
      great: '放心去，但顺境更要守住底线（别超量、别逞强），吉才立得住。',
      good: '可以尽情，但给自己留一道闸：定好收场的点，到点就收。',
      even: '吉凶悬于一线：提前设好「熔断」——量到多少停、谁来拉你走，先说定。',
      bad: '得管住自己：限量、留个清醒的人盯着、坏苗头一冒头就撤。',
      worst: '别赌运气：要么别沾那口，要么干脆改约，事后再补情谊。',
    },
  },
  {
    key: 'decision',
    label: '抉择',
    match: /要不要|该不该|能否|能不能|是否|可不可以|行不行|好不好|值不值|合不合适|做不做/,
    verdict: {
      great: '可以做，值得一试',
      good: '可做，稳妥推进',
      even: { pos: '可以做，问题不大', neg: '不看好，勉强去做容易吃亏' },
      bad: '不建议贸然去做',
      worst: '不要做，风险大于收益',
    },
    advice: {
      great: '下定决心去做，别犹豫错过时机。',
      good: '可以做，但把最坏情况想清楚再动手。',
      even: '先小范围试水，用结果说话，再决定加码。',
      bad: '暂缓决定，先补足信息和资源。',
      worst: '放弃这个选项，换一条更稳的路。',
    },
  },
];

/** 兜底类型：未识别出具体事项时按整体吉凶给通用回答 */
const GENERAL_DEF: TopicDef = {
  key: 'general',
  label: '问事',
  match: /.*/,
  verdict: {
    great: '整体可行，值得去做',
    good: '整体可成，稳步推进',
    even: { pos: '偏顺，可以去做', neg: '偏阻，这件事不顺利' },
    bad: '阻力不小，宜缓不宜急',
    worst: '多半难成，建议另图',
  },
  advice: {
    great: '顺势而为，别患得患失。',
    good: '按计划推进，关键节点再复盘。',
    even: { pos: '可以推进，但走两步回头看一次。', neg: '先别动，缓一缓把条件理顺。' },
    bad: '缓一缓，先把条件补齐。',
    worst: '收手止损，换个方向重新评估。',
  },
};

/** 识别问事类型 */
export function classifyQuestion(question: string): TopicDef {
  const q = question.trim();
  if (!q) return GENERAL_DEF;
  return TOPIC_DEFS.find((d) => d.match.test(q) && (!d.and || d.and.test(q))) ?? GENERAL_DEF;
}

/** 卦爻辞用词计分：直接取原文的吉凶用词，可解释、不臆断 */
const TOKEN_RE = /(悔亡|无咎|不利|大吉|元亨|吉|凶|厉|吝|悔|亨|利|亡)/g;
const TOKEN_VAL: Record<string, number> = {
  悔亡: 1, 无咎: 1, 不利: -2, 大吉: 2, 元亨: 2,
  吉: 2, 凶: -3, 厉: -1, 吝: -1, 悔: -1, 亨: 1, 利: 1, 亡: -2,
};

/** 统计一段卦爻辞的吉凶得分 */
export function textScore(text: string): number {
  let score = 0;
  for (const m of text.matchAll(TOKEN_RE)) score += TOKEN_VAL[m[1]!]!;
  return score;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** 综合：本卦卦运 50% + 之卦走向 20% + 所占文本用词 30%，得分归一到 -2..2 */
function combinedScore(cast: CastResult, judgment: Judgment): number {
  const ben = HEX_LEVEL[cast.benGua.name] ?? 0;
  const changing = cast.changingIdx.length > 0;
  const zhi = changing ? (HEX_LEVEL[cast.zhiGua.name] ?? ben) : ben;
  const text = clamp(textScore(judgment.main) / 3, -2, 2);
  return ben * 0.5 + zhi * 0.2 + text * 0.3;
}

/** 得分 → 吉凶等级 */
function toLevel(score: number): Level {
  if (score >= 1.2) return 'great';
  if (score >= 0.4) return 'good';
  if (score > -0.4) return 'even';
  if (score > -1.2) return 'bad';
  return 'worst';
}

/** 上下卦象意描述 */
function trigramPhrase(gua: Hexagram): string {
  const upper = TRIGRAM_IMAGE[gua.upper] ?? '';
  const lower = TRIGRAM_IMAGE[gua.lower] ?? '';
  return `上卦${gua.upper}（${upper}）、下卦${gua.lower}（${lower}）`;
}

/**
 * 问事断入口：问题为空返回 null
 * 结论由「卦运 + 所占卦爻辞 + 之卦走向」推出，每条分析都落到具体卦象与原文
 * 「平」级也按综合得分正负定向作答，保证对所问给出明确的是/否
 */
export function readQuestion(question: string, cast: CastResult, judgment: Judgment): AskReading | null {
  const q = question.trim();
  if (!q) return null;

  const topic = classifyQuestion(q);
  const score = combinedScore(cast, judgment);
  const level = toLevel(score);
  const pos = score >= 0; // 「平」级定向：得分正负即倾向
  const ben = cast.benGua;
  const changing = cast.changingIdx.length > 0;

  const reasons: string[] = [];
  reasons.push(
    `本卦《${ben.name}》属${LEVEL_LABEL[toLevel(HEX_LEVEL[ben.name] ?? 0)]}之卦：${trigramPhrase(ben)}；卦意——${ben.advice}`,
  );
  reasons.push(
    `按占断规则「${judgment.rule}」，取 ${judgment.mainLabel}：「${judgment.main}」——白话：${judgment.mainPlain}`,
  );
  if (changing && cast.zhiGua.name !== ben.name) {
    const zhi = cast.zhiGua;
    reasons.push(
      `动爻使卦走向《${zhi.name}》（${LEVEL_LABEL[toLevel(HEX_LEVEL[zhi.name] ?? 0)]}）：${trigramPhrase(zhi)}；这意味着事情会朝「${zhi.advice}」的方向发展。`,
    );
  }

  const caution =
    cast.changingIdx.length >= 3
      ? '此卦多爻齐动，变数较大，结论看趋势即可，别当定论。'
      : undefined;

  return {
    topic: topic.key,
    topicLabel: topic.label,
    question: q,
    level,
    levelLabel: LEVEL_LABEL[level],
    verdict: pickVerdict(topic.verdict[level], pos),
    reasons,
    advice: pickVerdict(topic.advice[level], pos),
    caution,
  };
}

/** 「平」级按得分正负取 pos/neg 定向措辞，其余等级为普通字符串直接返回 */
function pickVerdict(text: string | EvenSplit, pos: boolean): string {
  return typeof text === 'string' ? text : pos ? text.pos : text.neg;
}
