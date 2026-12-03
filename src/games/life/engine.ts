// 人生模拟主引擎：开局、年度推进、事件抽取、属性结算、死亡与结局判定
// 纯逻辑零 DOM/BOM 依赖

import { DEATH_BASE, ENDINGS, MARKET, MAX_AGE, ORIGINS, stageOf } from './config';
import { CHILD_EVENTS } from './events-child';
import { MILESTONE_EVENTS } from './events-milestone';
import { MID_EVENTS } from './events-mid';
import { OLD_EVENTS } from './events-old';
import { SCHOOL_EVENTS } from './events-school';
import { YOUNG_EVENTS } from './events-young';
import { clamp, houseValue, settleBusiness, stockValue, tickMarket } from './market';
import { nextRandom, randomInt, weightedPick } from './rng';
import type { Choice, Cond, Effect, Ending, LifeEvent, LifeState } from './types';

/** 各阶段事件池 */
const POOLS: Record<string, LifeEvent[]> = {
  child: CHILD_EVENTS,
  school: SCHOOL_EVENTS,
  young: YOUNG_EVENTS,
  mid: MID_EVENTS,
  old: OLD_EVENTS,
};

/** 出身天赋：正向属性成长加成倍率 */
const TALENT_GAIN: Record<string, Partial<Record<'health' | 'smart', number>>> = {
  orphan: { health: 1.3, smart: 1.3 },
  mountain: { smart: 1.5 },
  rural: { health: 1.5 },
};

/** 兜底事件：事件池抽干时的平淡之年 */
const FILLERS: Record<string, LifeEvent> = {
  child: { id: 'fill-child', stage: 'child', text: '这一年风平浪静，你在摇晃的学步车里咿咿呀呀。', choices: [{ text: '健康长大', effect: { health: 2, happy: 1 }, result: '你又长高了些，学会了新词。"！"' }] },
  school: { id: 'fill-school', stage: 'school', text: '平平无奇的一个学年：上课、考试、放暑假。', choices: [{ text: '稳步向前', effect: { smart: 2 }, result: '成绩单不好不坏，像这一年一样平静。' }] },
  young: { id: 'fill-young', stage: 'young', text: '这一年按部就班：上班、下班、偶尔加班。', choices: [{ text: '攒钱养自己', effect: { money: 8, smart: 1 }, result: '工资照发，日子照过。存款又厚了一页。' }] },
  mid: { id: 'fill-mid', stage: 'mid', text: '人到中年，这一年像温吞的白开水。', choices: [{ text: '守住眼前的安稳', effect: { money: 10, health: 1 }, result: '没有什么大事发生——中年人的福气，就叫没大事。' }] },
  old: { id: 'fill-old', stage: 'old', text: '这一年太阳照常升起，你照常遛弯、看报、午睡。', choices: [{ text: '颐养天年', effect: { health: 2, happy: 1 }, result: '岁月静好，大概就是这个意思。' }] },
};

/** 新开一局人生 */
export function startLife(originId: string, seed: number = Date.now() % 2 ** 31): LifeState {
  const origin = ORIGINS.find((o) => o.id === originId);
  if (!origin) throw new Error(`未知出身: ${originId}`);
  const state: LifeState = {
    seed,
    rngPos: 0,
    originId,
    age: 1,
    health: origin.attrs.health,
    smart: origin.attrs.smart,
    charm: origin.attrs.charm,
    happy: origin.attrs.happy,
    money: origin.money,
    holdings: { stockShares: 0, houseCount: 0, business: 0 },
    market: { index: 1000, regime: 'sideways', housePrice: MARKET.houseBasePrice },
    flags: [],
    chronicle: [],
    used: [],
    pending: null,
    lastResult: '',
    alive: true,
    ended: false,
  };
  state.chronicle.push({ age: 1, text: `${origin.label}出生，${origin.talent}` });
  drawEvent(state);
  return state;
}

/** 条件是否满足 */
function condOk(state: LifeState, cond?: Cond): boolean {
  if (!cond) return true;
  if (cond.minAge !== undefined && state.age < cond.minAge) return false;
  if (cond.maxAge !== undefined && state.age > cond.maxAge) return false;
  if (cond.flag && !state.flags.includes(cond.flag)) return false;
  if (cond.noFlag && state.flags.includes(cond.noFlag)) return false;
  if (cond.minMoney !== undefined && state.money < cond.minMoney) return false;
  if (cond.minSmart !== undefined && state.smart < cond.minSmart) return false;
  return true;
}

/** 抽取下一个事件（里程碑优先，其次阶段池，兜底平淡之年），写入 pending */
function drawEvent(state: LifeState): void {
  // 里程碑：按 milestoneAge 精确触发
  const ms = MILESTONE_EVENTS.filter(
    (e) => e.milestoneAge === state.age && !state.used.includes(e.id) && condOk(state, e.cond),
  );
  const msPick = weightedPick(state.seed, state.rngPos, ms, ms.map(() => 1));
  state.rngPos = msPick.pos;
  if (msPick.value) {
    state.pending = msPick.value;
    return;
  }
  // 阶段事件池
  const pool = (POOLS[stageOf(state.age)] ?? []).filter(
    (e) => !state.used.includes(e.id) && condOk(state, e.cond),
  );
  const pick = weightedPick(state.seed, state.rngPos, pool, pool.map(() => 1));
  state.rngPos = pick.pos;
  state.pending = pick.value ?? FILLERS[stageOf(state.age)]!;
}

/** 应用出身天赋加成（仅正向成长） */
function applyTalent(state: LifeState, key: 'health' | 'smart', delta: number): number {
  const mult = TALENT_GAIN[state.originId]?.[key];
  return delta > 0 && mult ? delta * mult : delta;
}

/** 应用事件效果（原地更新） */
function applyEffect(state: LifeState, eff: Effect): void {
  if (eff.health) state.health = clamp(state.health + applyTalent(state, 'health', eff.health));
  if (eff.smart) state.smart = clamp(state.smart + applyTalent(state, 'smart', eff.smart));
  if (eff.charm) state.charm = clamp(state.charm + eff.charm);
  if (eff.happy) state.happy = clamp(state.happy + eff.happy);
  if (eff.money) state.money = Math.max(0, state.money + eff.money);
  // 股票：正数按当年指数折算买入份额
  if (eff.stock && eff.stock > 0) {
    const buy = Math.min(eff.stock, state.money);
    state.money -= buy;
    state.holdings.stockShares += (buy / state.market.index) * 1000;
  }
  if (eff.sellStock) {
    state.money += stockValue(state);
    state.holdings.stockShares = 0;
  }
  // 房产：按现价买卖
  if (eff.house && eff.house > 0) {
    const n = Math.min(eff.house, Math.floor(state.money / state.market.housePrice));
    if (n > 0) {
      state.money -= n * state.market.housePrice;
      state.holdings.houseCount += n;
      if (!state.flags.includes('houseowner')) state.flags.push('houseowner');
    }
  } else if (eff.house && eff.house < 0) {
    const n = Math.min(-eff.house, state.holdings.houseCount);
    state.money += n * state.market.housePrice;
    state.holdings.houseCount -= n;
  }
  // 创业
  if (eff.business === 1 && state.money >= 30) {
    state.money -= 30;
    state.holdings.business = Math.max(state.holdings.business, 1);
    state.flags.push('biz');
  } else if (eff.business === 2 && state.money >= 60) {
    state.money -= 60;
    state.holdings.business = 2;
  } else if (eff.business === -1) {
    state.holdings.business = 0;
  }
  if (eff.flags) {
    for (const f of eff.flags) if (!state.flags.includes(f)) state.flags.push(f);
  }
  if (eff.chronicle) state.chronicle.push({ age: state.age, text: eff.chronicle });
}

/** 按年龄段取年基准死亡率 */
function deathBaseRate(age: number): number {
  let rate = DEATH_BASE[0]!.rate;
  for (const d of DEATH_BASE) {
    if (age >= d.minAge) rate = d.rate;
  }
  return rate;
}

/** 当前总资产（现金+股票+房产，万元） */
export function totalAssets(state: LifeState): number {
  return state.money + stockValue(state) + houseValue(state);
}

/**
 * 玩家做出选择：应用效果 → 年度推进（市场/生意/利息）→ 死亡判定 → 抽取下一事件
 * 返回本条选择的反馈文案
 */
export function choose(state: LifeState, choiceIndex: number): string {
  if (state.ended) throw new Error('人生已结束');
  const event = state.pending;
  if (!event) throw new Error('没有待决策事件');
  const choice = event.choices[choiceIndex];
  if (!choice) throw new Error(`选项越界: ${choiceIndex}`);
  if (!condOk(state, choice.cond)) throw new Error('该选项当前不可选');
  if (!event.id.startsWith('fill-')) state.used.push(event.id);

  state.lastResult = choice.result;
  applyEffect(state, choice.effect);

  // 年度推进
  state.age += 1;
  state.rngPos = tickMarket(state);
  // 存款利息
  state.money += Math.floor(state.money * MARKET.depositRate);
  // 生意结算
  state.rngPos = settleBusiness(state);
  // 岁月催人老：健康自然衰减
  const decay = state.age < 50 ? 0.3 : state.age < 70 ? 1 : 2.2;
  state.health = clamp(state.health - decay);

  // 死亡与结局
  if (state.age >= MAX_AGE) {
    endLife(state);
    state.pending = null;
    return state.lastResult;
  }
  const dr = nextRandom(state.seed, state.rngPos);
  state.rngPos = dr.pos;
  const factor = Math.max(0.3, Math.min(3, 1.5 - state.health / 100));
  const dead = state.health <= 0 || dr.value < deathBaseRate(state.age) * factor;
  if (dead) {
    state.alive = false;
    endLife(state);
    state.pending = null;
    return state.lastResult;
  }
  drawEvent(state);
  return state.lastResult;
}

/** 结算人生：写入 endingId */
export function endLife(state: LifeState): void {
  state.ended = true;
  state.alive = false;
  state.pending = null;
  state.endingId = pickEnding(state).id;
}

/** 结局判定（按优先级） */
function pickEnding(state: LifeState): Ending {
  const assets = totalAssets(state);
  if (state.age >= MAX_AGE) return byId('centenarian');
  if (!state.alive && state.age < 40) return byId('young-death');
  if (state.health <= 0) return byId('exhausted');
  if (assets >= 10000) return byId('tycoon');
  if (assets >= 2000) return byId('free');
  if (state.smart >= 85 && (state.flags.includes('degreeGood') || state.flags.includes('graduate'))) return byId('sage');
  if (state.flags.includes('married') && state.flags.includes('kids') && state.happy >= 65) return byId('family');
  if (state.happy >= 78) return byId('happy');
  if (assets >= 400 && state.age >= 60) return byId('stable');
  if (state.holdings.business > 0) return byId('boss');
  if (assets < 5 && state.holdings.houseCount === 0) return byId('poor');
  return byId('ordinary');
}

function byId(id: string): Ending {
  const e = ENDINGS.find((x) => x.id === id);
  if (!e) throw new Error(`未知结局: ${id}`);
  return e;
}

/** 人生评分（0-100）：资产、属性、经历综合 */
export function lifeScore(state: LifeState): number {
  const assetsPart = Math.min(40, Math.log10(Math.max(10, totalAssets(state))) * 10);
  const attrPart = ((state.health + state.smart + state.charm + state.happy) / 4) * 0.35;
  const expPart = Math.min(20, state.chronicle.length * 2.5);
  return Math.round(Math.min(100, assetsPart + attrPart + expPart));
}

/** 成就徽章 */
export function achievements(state: LifeState): string[] {
  const out: string[] = [];
  if (totalAssets(state) >= 10000) out.push('亿万身家');
  if (stockValue(state) >= 300) out.push('投资高手');
  if (state.flags.includes('degreeGood')) out.push('金榜题名');
  if (state.flags.includes('married') && state.flags.includes('kids')) out.push('儿孙满堂');
  if (state.age >= 90) out.push('高寿星君');
  if (state.holdings.business === 2) out.push('实业有成');
  if (state.chronicle.length >= 8) out.push('阅历丰富');
  if (state.flags.includes('goodwill')) out.push('与人为善');
  return out;
}

/** 可选选项索引列表（过滤条件不满足的选项） */
export function availableChoices(state: LifeState): { index: number; choice: Choice }[] {
  const choices = state.pending?.choices ?? [];
  return choices.map((choice, index) => ({ index, choice })).filter(({ choice }) => condOk(state, choice.cond));
}
