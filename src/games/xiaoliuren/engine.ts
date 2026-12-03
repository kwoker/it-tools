// 小六壬推演引擎：数宫、起卦、综合断语
// 纯逻辑零 DOM/BOM 依赖；农历换算在 lunar.ts 桥接层（小程序复刻时可整层替换）

import { PALACES, TOPIC_READINGS } from './config';
import type { DivineInput, DivineResult, PalaceIndex, PalaceReading, ThreePalaces } from './types';

/** 六宫定义（供页面与测试取用） */
export { PALACES };

/**
 * 从 start 宫起（含起点）顺数 count 次所得宫位
 * 约定：正月/初一/子时数 1，落在起点宫本身（"正月上大安、初一再上大安"）
 */
export function countPalace(start: PalaceIndex, count: number): PalaceIndex {
  return ((start + count - 1) % 6) as PalaceIndex;
}

/** 农历模式起卦：月→日→时三步递进 */
export function divineFromLunar(month: number, day: number, hourZhi: number): ThreePalaces {
  assertPositive('月', month);
  assertPositive('日', day);
  if (hourZhi < 0 || hourZhi > 11) throw new Error(`时辰序号越界: ${hourZhi}`);
  const m = countPalace(0, month); // 正月从大安起
  const d = countPalace(m, day); // 日从月宫起初一
  const h = countPalace(d, hourZhi + 1); // 时从日宫起子时
  return [m, d, h];
}

/** 报数模式起卦：三个数字依次起大安/月宫/日宫顺数 */
export function divineFromNumbers(a: number, b: number, c: number): ThreePalaces {
  assertPositive('第一数', a);
  assertPositive('第二数', b);
  assertPositive('第三数', c);
  const m = countPalace(0, a);
  const d = countPalace(m, b);
  const h = countPalace(d, c);
  return [m, d, h];
}

/** 起卦入口 */
export function divine(input: DivineInput): ThreePalaces {
  if (input.mode === 'lunar') {
    if (!input.lunar) throw new Error('农历模式缺少 lunar 输入');
    return divineFromLunar(input.lunar.month, input.lunar.day, input.lunar.hourZhi);
  }
  if (!input.numbers) throw new Error('报数模式缺少 numbers 输入');
  return divineFromNumbers(...input.numbers);
}

function assertPositive(label: string, n: number): void {
  if (!Number.isInteger(n) || n < 1) throw new Error(`${label}必须为正整数: ${n}`);
}

/** 判吉凶 */
function isLucky(p: PalaceIndex): boolean {
  return PALACES[p].luck === '吉';
}

/**
 * 三宫综合断语：月宫看起因、日宫看过程、时宫看结果（以时宫为重）
 * 组合规则生成式覆盖（六宫两两组合 216 全表不现实，规则取通行断法）
 */
function summarize(p: ThreePalaces, topicReading: boolean): string[] {
  const out: string[] = [];
  const names = p.map((i) => PALACES[i].name);
  const lucky = p.map(isLucky);
  const resultLucky = lucky[2];

  // 特殊组合规则（优先级从高到低）
  const has = (name: string) => names.includes(name);
  if (has('空亡') && has('留连')) {
    out.push('留连逢空亡：事已纠缠不清，再等也多半落空，此局主「拖到最后一无所有」，尽早放手另图。');
  } else if (has('赤口') && has('空亡')) {
    out.push('赤口逢空亡：口舌之争、所争之物双双落空，吵到最后一场空，退一步止损最划算。');
  } else if (has('速喜') && has('空亡')) {
    out.push('速喜逢空亡：先热后冷，好消息来得快散得也快，切莫因一时之喜仓促拍板。');
  } else if (lucky[0] && lucky[1] && lucky[2]) {
    out.push('三宫俱吉：起因顺、过程稳、结果佳，全盘顺遂，可放心行事。');
  } else if (!lucky[0] && !lucky[1] && !lucky[2]) {
    out.push('三宫俱凶：起因乱、过程阻、结果空，全盘不利，此事暂缓为上，宜静不宜动。');
  }

  // 结果主导的通断（时宫最重）
  if (resultLucky) {
    out.push(`时宫落「${names[2]}」为吉：所求之事终有结果，${PALACES[p[2]].timing}可见分晓。`);
  } else {
    out.push(`时宫落「${names[2]}」为凶：所求之事结果不妙，${PALACES[p[2]].meaning.split('。')[0]}。`);
  }

  // 过程与起因补充
  if (lucky[0] && !lucky[1]) {
    out.push(`起于「${names[0]}」而过程逢「${names[1]}」：开局虽好，中途生变，注意过程里的纠缠反复。`);
  } else if (!lucky[0] && lucky[1]) {
    out.push(`起于「${names[0]}」而过程得「${names[1]}」：开局不利，好在中途转顺，坚持即可翻盘。`);
  }
  if (has('赤口') && topicReading) {
    out.push('局中带赤口：全程留意口舌是非，少与人争执签字画押，能私了不公论。');
  }
  return out.slice(0, 4);
}

/**
 * 大白话综合总结：直接由三宫的宫名与吉凶推导，逐句对应实际卦象，不输出模板空话
 */
function plainSummary(p: ThreePalaces): string {
  const [m, d, h] = p;
  const names = [PALACES[m].name, PALACES[d].name, PALACES[h].name];
  const lucky = [isLucky(m), isLucky(d), isLucky(h)];
  if (lucky[0] && lucky[1] && lucky[2]) {
    return `起头稳（${names[0]}）、过程顺（${names[1]}）、结果吉（${names[2]}）——三宫全吉，这事整体是成的，放心做，按${PALACES[h].name === '速喜' ? '快节奏' : '平常心'}推进就好。`;
  }
  if (!lucky[0] && !lucky[1] && !lucky[2]) {
    return `起头就不顺（${names[0]}），过程也多波折（${names[1]}），最后落${names[2]}——三宫全凶，这事十有八九难成，建议缓一缓或者换个方向，别硬上。`;
  }
  if (lucky[2]) {
    const bad = !lucky[0] ? '起头' : '过程';
    const badName = !lucky[0] ? names[0] : names[1];
    return `前半程有坎（${bad}落${badName}，${PALACES[!lucky[0] ? m : d].plain.split('。')[1] ?? '多波折'}），但结果落在${names[2]}是吉的——熬过去这段就能拿到结果，别在半路放弃。`;
  }
  const good = lucky[0] ? '起头' : '过程';
  const goodName = lucky[0] ? names[0] : names[1];
  return `${good}不错（${goodName}），可惜结果落在${names[2]}是凶——${PALACES[h].plain.split('。')[1] ?? '结果不妙'}。开头的好别当定心丸，越到后面越要收着，见好就收。`;
}

/** 完整占断 */
export function judge(palaces: ThreePalaces, topic?: import('./types').TopicKey): DivineResult {
  const readings = palaces.map((idx) => {
    const def = PALACES[idx];
    const reading = topic ? TOPIC_READINGS[topic][idx] : def.meaning;
    const r: PalaceReading = {
      index: idx,
      name: def.name,
      luck: def.luck,
      meaning: def.meaning,
      direction: def.direction,
      timing: def.timing,
      reading,
    };
    return r;
  }) as [PalaceReading, PalaceReading, PalaceReading];

  const summary = summarize(palaces, Boolean(topic));
  const verdict = isLucky(palaces[2])
    ? `终落${PALACES[palaces[2]].name}，所求之事有果，吉。`
    : `终落${PALACES[palaces[2]].name}，所求之事难成，宜缓图。`;
  return { palaces: readings, summary, plain: plainSummary(palaces), verdict };
}
