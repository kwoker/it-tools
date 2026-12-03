// 妃子晋升主引擎：发牌、抉择、晋升考核、跌级危机、结局判定
// 纯逻辑零 DOM/BOM 依赖

import {
  DOWNFALL_DEMOTE,
  DOWNFALL_RELIEF,
  LOW_FAVOR_LIMIT,
  MAX_TURNS,
  ORIGINS,
  PROMOTE_EVERY,
  PROMOTE_REQS,
  RANK_NAMES,
} from './config';
import { HIGH_EVENTS, MID_EVENTS, SPECIAL_EVENTS } from './events-high';
import { LOW_EVENTS } from './events-low';
import { nextRandom, weightedPick } from './rng';
import type { Effect, PalaceEvent, PalaceState } from './types';

const clamp = (n: number): number => Math.max(0, Math.min(100, Math.round(n)));

/** 当前品级对应的事件池 */
function poolFor(rank: number): PalaceEvent[] {
  if (rank <= 2) return LOW_EVENTS;
  if (rank <= 5) return MID_EVENTS;
  return HIGH_EVENTS;
}

/** 特殊线事件出现概率 */
const SPECIAL_CHANCE = 0.22;

/** 抽三张事件卡：普通池为主，概率混入特殊线（太后线/危机/出宫按条件过滤） */
export function drawCards(state: PalaceState): void {
  const cards: PalaceEvent[] = [];
  for (let i = 0; i < 3; i++) {
    const sp = nextRandom(state.seed, state.rngPos);
    state.rngPos = sp.pos;
    const useSpecial = sp.value < SPECIAL_CHANCE;
    let pool = useSpecial ? SPECIAL_EVENTS : poolFor(state.rank);
    if (useSpecial) {
      // 太后线（先帝驾崩）只在高位出现；自请出宫要心灰意冷才触发
      if (state.rank < 6) pool = pool.filter((e) => e.id !== 's-emperor-death');
      if (state.emperor > 30 && state.downfall < 40) pool = pool.filter((e) => e.id !== 's-leave');
    }
    const usable = pool.filter((e) => !state.used.includes(e.id) && !cards.includes(e));
    const fallback = usable.length ? usable : pool.filter((e) => !cards.includes(e));
    const pick = weightedPick(state.seed, state.rngPos, fallback, fallback.map(() => 1));
    state.rngPos = pick.pos;
    if (pick.value) cards.push(pick.value);
  }
  state.pending = cards;
}

/** 新开一局 */
export function startPalace(originId: string, seed: number = Date.now() % 2 ** 31): PalaceState {
  const origin = ORIGINS.find((o) => o.id === originId);
  if (!origin) throw new Error(`未知出身: ${originId}`);
  const state: PalaceState = {
    seed,
    rngPos: 0,
    originId,
    rank: 0,
    beauty: origin.attrs.beauty,
    cunning: origin.attrs.cunning,
    favor: origin.attrs.favor,
    network: origin.attrs.network,
    prestige: origin.attrs.prestige,
    emperor: origin.emperor,
    dowager: origin.dowager,
    downfall: 0,
    turn: 0,
    lowFavorStreak: 0,
    flags: [],
    used: [],
    pending: [],
    lastResult: '',
    chronicle: [],
    ended: false,
  };
  state.chronicle.push({ turn: 0, text: `${origin.label}入宫，为秀女` });
  drawCards(state);
  return state;
}

/** 应用效果（原地更新） */
function applyEffect(state: PalaceState, eff: Effect): void {
  if (eff.beauty) state.beauty = clamp(state.beauty + eff.beauty);
  if (eff.cunning) state.cunning = clamp(state.cunning + eff.cunning);
  if (eff.favor) state.favor = clamp(state.favor + eff.favor);
  if (eff.network) state.network = clamp(state.network + eff.network);
  if (eff.prestige) state.prestige = clamp(state.prestige + eff.prestige);
  if (eff.emperor) state.emperor = clamp(state.emperor + eff.emperor);
  if (eff.dowager) state.dowager = clamp(state.dowager + eff.dowager);
  if (eff.downfall) state.downfall = clamp(state.downfall + eff.downfall);
  if (eff.flags) {
    for (const f of eff.flags) if (!state.flags.includes(f)) state.flags.push(f);
  }
  if (eff.chronicle) state.chronicle.push({ turn: state.turn, text: eff.chronicle });
}

/** 晋升考核：达标则晋位，返回提示文案（空串为未达标） */
export function checkPromotion(state: PalaceState): string {
  const req = PROMOTE_REQS[state.rank];
  if (!req) return '';
  const miss: string[] = [];
  const attrsOf: Record<string, number> = {
    beauty: state.beauty, cunning: state.cunning, favor: state.favor,
    network: state.network, prestige: state.prestige, emperor: state.emperor, dowager: state.dowager,
  };
  for (const [key, need] of Object.entries(req)) {
    if (key === 'flags') continue;
    if (attrsOf[key] < (need as number)) miss.push(key);
  }
  if (req.flags && !req.flags.every((f) => state.flags.includes(f))) miss.push('子嗣');
  if (miss.length) return `晋升考核：尚差 ${miss.join('、')}，暂缓晋位。`;

  state.rank += 1;
  state.favor = clamp(state.favor + 5);
  state.emperor = clamp(state.emperor + 4);
  state.chronicle.push({ turn: state.turn, text: `晋位${RANK_NAMES[state.rank]}` });
  return `册封诏书下——晋位${RANK_NAMES[state.rank]}！`;
}

/** 结局判定与结算 */
export function endPalace(state: PalaceState, endingId?: string): void {
  state.ended = true;
  state.pending = [];
  if (endingId) {
    state.endingId = endingId;
    return;
  }
  if (state.downfall >= 100) {
    state.endingId = 'execution';
    return;
  }
  if (state.rank >= 8) {
    state.endingId = state.downfall >= 50 ? 'empress-lonely' : 'empress';
    return;
  }
  if (state.rank >= 6) {
    state.endingId = 'noble-consort';
    return;
  }
  if (state.rank >= 5) {
    state.endingId = 'retire-high';
    return;
  }
  if (state.rank >= 3) {
    state.endingId = 'retire-mid';
    return;
  }
  state.endingId = 'retire-low';
}

/**
 * 玩家从手牌中选一张并做出选择
 * 返回 { feedback, promotion }：feedback 为选择反馈，promotion 为考核/危机提示
 */
export function pickCard(state: PalaceState, cardIdx: number, choiceIdx: number): { feedback: string; promotion: string } {
  if (state.ended) throw new Error('游戏已结束');
  const card = state.pending[cardIdx];
  if (!card) throw new Error(`手牌越界: ${cardIdx}`);
  const choice = card.choices[choiceIdx];
  if (!choice) throw new Error(`选项越界: ${choiceIdx}`);

  if (!card.id.startsWith('fill-')) state.used.push(card.id);
  state.lastResult = choice.result;
  applyEffect(state, choice.effect);
  state.turn += 1;

  // 立即结局类标记（太后线 / 自请出宫）
  const forceEnd = state.flags.find((f) => f.startsWith('ending:'));
  if (forceEnd) {
    const id = forceEnd.slice('ending:'.length);
    state.flags = state.flags.filter((f) => f !== forceEnd);
    endPalace(state, id);
    return { feedback: choice.result, promotion: '' };
  }

  // 恶行累累 → 赐死
  if (state.downfall >= 100) {
    endPalace(state);
    return { feedback: choice.result, promotion: '恶名昭著，圣意已绝……' };
  }

  // 定期考核：晋升 / 跌级 / 失宠
  let promotion = '';
  if (state.turn % PROMOTE_EVERY === 0) {
    // 堕落值过高先跌级
    if (state.downfall >= DOWNFALL_DEMOTE && state.rank > 0) {
      state.rank -= 1;
      state.downfall = Math.max(0, state.downfall - DOWNFALL_RELIEF);
      state.chronicle.push({ turn: state.turn, text: `行止不端被参，降为${RANK_NAMES[state.rank]}` });
      promotion = `行止不端，降为${RANK_NAMES[state.rank]}。`;
    } else {
      promotion = checkPromotion(state);
      if (state.rank >= 8) {
        endPalace(state);
        return { feedback: choice.result, promotion };
      }
    }
    // 皇帝好感垫底连击 → 冷宫
    if (state.emperor <= 5) {
      state.lowFavorStreak += 1;
      if (state.lowFavorStreak >= LOW_FAVOR_LIMIT) {
        endPalace(state, 'cold-palace');
        return { feedback: choice.result, promotion: `${promotion} 圣眷耗尽，冷宫的门开了。` };
      }
      promotion += ' 皇帝已经很久没有翻过你的牌子了。';
    } else {
      state.lowFavorStreak = 0;
    }
  }

  // 回合上限结算
  if (state.turn >= MAX_TURNS) {
    endPalace(state);
    return { feedback: choice.result, promotion: '岁月至此，尘埃落定。' };
  }

  drawCards(state);
  return { feedback: choice.result, promotion };
}

/** 结局图鉴是否达成太后线（供页面展示提示） */
export function rankName(rank: number): string {
  return RANK_NAMES[rank] ?? RANK_NAMES[RANK_NAMES.length - 1]!;
}
