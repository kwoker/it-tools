// 经济与资产模拟：股市指数随机游走（牛熊震荡马尔可夫）、房价缓涨、生意盈亏

import { MARKET } from './config';
import { nextRandom, randomInt } from './rng';
import type { LifeState } from './types';

/** 推进一年经济周期与资产价格（原地更新 market，返回新 rngPos） */
export function tickMarket(state: LifeState): number {
  const m = state.market;
  let pos = state.rngPos;
  // 行情马尔可夫转移：以 regimeKeep 概率延续，否则切换
  const r = nextRandom(state.seed, pos);
  pos = r.pos;
  if (r.value > MARKET.regimeKeep) {
    const sw = nextRandom(state.seed, pos);
    pos = sw.pos;
    m.regime = sw.value < 0.45 ? 'bull' : sw.value < 0.8 ? 'sideways' : 'bear';
  }
  // 指数按区间随机收益浮动
  const [lo, hi] = m.regime === 'bull' ? MARKET.bull : m.regime === 'bear' ? MARKET.bear : MARKET.sideways;
  const ret = nextRandom(state.seed, pos);
  pos = ret.pos;
  m.index = Math.max(200, Math.round(m.index * (1 + lo + ret.value * (hi - lo))));
  // 房价缓涨（含小幅波动）
  const hr = nextRandom(state.seed, pos);
  pos = hr.pos;
  m.housePrice = Math.max(30, Math.round(m.housePrice * (1 + MARKET.houseDrift + (hr.value - 0.5) * 0.06)));
  return pos;
}

/** 股票市值（万元） */
export function stockValue(state: LifeState): number {
  return (state.holdings.stockShares * state.market.index) / 1000;
}

/** 房产市值（万元） */
export function houseValue(state: LifeState): number {
  return state.holdings.houseCount * state.market.housePrice;
}

/** 生意年度结算：按规模取利润区间随机，小概率破产（原地更新，返回新 rngPos） */
export function settleBusiness(state: LifeState): number {
  let pos = state.rngPos;
  const biz = state.holdings.business;
  if (biz <= 0) return pos;
  const [lo, hi] = biz === 1 ? MARKET.bizProfitSmall : MARKET.bizProfitBig;
  const p = randomInt(state.seed, pos, lo, hi + 1);
  pos = p.pos;
  state.money += p.value;
  if (p.value < 0) state.happy = clamp(state.happy - 2);
  const bust = nextRandom(state.seed, pos);
  pos = bust.pos;
  if (bust.value < MARKET.bizBankrupt) {
    state.holdings.business = 0;
    state.money = Math.max(0, state.money - 20);
    state.happy = clamp(state.happy - 8);
    state.chronicle.push({ age: state.age, text: '生意破产，从头再来' });
  }
  return pos;
}

/** 属性收敛到 [0, 100] */
export function clamp(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}
