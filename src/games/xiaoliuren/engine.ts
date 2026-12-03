// 小六壬推演引擎：数宫、起卦、综合断语
// 纯逻辑零 DOM/BOM 依赖；农历换算在 lunar.ts 桥接层（小程序复刻时可整层替换）

import { PALACES, TOPICS, TOPIC_READINGS } from './config';
import type { DivineInput, DivineResult, PalaceIndex, PalaceReading, ThreePalaces, TopicKey } from './types';

/** 六宫定义与分宫断语（供页面与测试取用） */
export { PALACES, TOPIC_READINGS };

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

/** 求测分类中文名（与 config.TOPICS 一致） */
const TOPIC_LABEL = Object.fromEntries(TOPICS.map((t) => [t.key, t.label])) as Record<TopicKey, string>;

/** 取某宫在指定求测分类下的断语（未选分类回退基础释义） */
function readingFor(idx: PalaceIndex, topic?: TopicKey): string {
  return topic ? TOPIC_READINGS[topic][idx] : PALACES[idx].meaning;
}

/**
 * 三宫综合断语：全部按所问何事生成
 * 结构：特殊组合/整体格局一条 + 起因（月宫）+ 过程（日宫）+ 结果（时宫）三条
 * 每条都落到具体宫位与该分类的断语上，避免不同问题输出同一套空话
 */
function summarize(p: ThreePalaces, topic?: TopicKey): string[] {
  const out: string[] = [];
  const names = p.map((i) => PALACES[i].name);
  const lucky = p.map(isLucky);
  const has = (name: string) => names.includes(name);
  const ask = topic ? `问${TOPIC_LABEL[topic]}` : '此问';

  // 特殊组合与整体格局（优先级从高到低）
  if (has('空亡') && has('留连')) {
    out.push('留连逢空亡：事已纠缠不清，再等也多半落空，此局主「拖到最后一无所有」，尽早放手另图。');
  } else if (has('赤口') && has('空亡')) {
    out.push('赤口逢空亡：口舌之争、所争之物双双落空，吵到最后一场空，退一步止损最划算。');
  } else if (has('速喜') && has('空亡')) {
    out.push('速喜逢空亡：先热后冷，好消息来得快散得也快，切莫因一时之喜仓促拍板。');
  } else if (lucky[0] && lucky[1] && lucky[2]) {
    out.push(`三宫俱吉：${ask}，起因顺、过程稳、结果佳，可放手去做。`);
  } else if (!lucky[0] && !lucky[1] && !lucky[2]) {
    out.push(`三宫俱凶：${ask}，起头就乱、过程受阻、结果落空，此事宜缓不宜急。`);
  } else {
    const pattern = [
      lucky[0] ? '起因顺' : '起因不利',
      lucky[1] ? '过程稳' : '过程有阻',
      lucky[2] ? '结果有果' : '结果落空',
    ].join('、');
    out.push(`${ask}：三宫吉凶参半——${pattern}。`);
  }

  // 起因 / 过程 / 结果，逐宫落到所问分类的断语
  // 月宫日宫同落一宫时合并成一句，避免同一断语重复出现
  if (names[0] === names[1]) {
    out.push(`起因与过程同落「${names[0]}」：${readingFor(p[0], topic)}`);
  } else {
    out.push(`起因看月宫「${names[0]}」：${readingFor(p[0], topic)}`);
    out.push(`过程看日宫「${names[1]}」：${readingFor(p[1], topic)}`);
  }
  out.push(`结果看时宫「${names[2]}」：${readingFor(p[2], topic)}${PALACES[p[2]].timing}。`);
  return out;
}

/**
 * 大白话总结：按所问何事 + 三宫实际吉凶推导
 * 先交代三宫走势，再说明这件事上具体意味着什么（取结果宫对应分类断语）
 */
function plainSummary(p: ThreePalaces, topic?: TopicKey): string {
  const [m, d, h] = p;
  const names = [PALACES[m].name, PALACES[d].name, PALACES[h].name];
  const lucky = [isLucky(m), isLucky(d), isLucky(h)];
  const ask = topic ? `问${TOPIC_LABEL[topic]}` : '你问的这件事';
  const resultMeaning = readingFor(h, topic).split('，')[0];

  let head: string;
  if (lucky[0] && lucky[1] && lucky[2]) {
    head = `${ask}：起头「${names[0]}」稳、过程「${names[1]}」顺、结果「${names[2]}」吉，三宫全吉——这事整体是成的，按部就班去做就行。`;
  } else if (!lucky[0] && !lucky[1] && !lucky[2]) {
    head = `${ask}：起头「${names[0]}」就不顺，过程「${names[1]}」多波折，最后落「${names[2]}」——三宫全凶，这事十有八九难成，建议缓一缓或换个方向，别硬上。`;
  } else if (lucky[2]) {
    const badRole = !lucky[0] ? '起头' : '过程';
    const badName = !lucky[0] ? names[0] : names[1];
    head = `${ask}：${badRole}「${badName}」有坎，但结果落「${names[2]}」是吉的——熬过这一段就能拿到结果，别在半路放弃。`;
  } else {
    const goodRole = lucky[0] ? '起头' : '过程';
    const goodName = lucky[0] ? names[0] : names[1];
    head = `${ask}：${goodRole}「${goodName}」不错，可惜结果落「${names[2]}」是凶——开头的好别当定心丸，越到收尾越要收着，见好就收。`;
  }
  return `${head}结果这一宫的具体意思是：${resultMeaning}。`;
}

/** 完整占断 */
export function judge(palaces: ThreePalaces, topic?: TopicKey): DivineResult {
  const readings = palaces.map((idx) => {
    const def = PALACES[idx];
    const r: PalaceReading = {
      index: idx,
      name: def.name,
      luck: def.luck,
      meaning: def.meaning,
      direction: def.direction,
      timing: def.timing,
      reading: readingFor(idx, topic),
    };
    return r;
  }) as [PalaceReading, PalaceReading, PalaceReading];

  const summary = summarize(palaces, topic);
  const resultName = PALACES[palaces[2]].name;
  const resultMeaning = readingFor(palaces[2], topic).split('，')[0];
  const verdict = topic
    ? `问${TOPIC_LABEL[topic]}：终落「${resultName}」为${isLucky(palaces[2]) ? '吉' : '凶'}，${resultMeaning}，${isLucky(palaces[2]) ? '所求可期。' : '此事宜缓图。'}`
    : isLucky(palaces[2])
      ? `终落${resultName}，所求之事有果，吉。`
      : `终落${resultName}，所求之事难成，宜缓图。`;

  return { palaces: readings, summary, plain: plainSummary(palaces, topic), verdict };
}
