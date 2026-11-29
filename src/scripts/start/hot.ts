/* 起始页多源热榜：统一从 CF Worker 取（边缘缓存 3~15 分钟），
   浏览器端再按源缓存 10 分钟；worker 不可用时 V2EX/GitHub 直连兜底。 */

import { apiBase } from './sync';

export type HotSrc = 'juejin' | 'ithome' | 'v2ex' | 'github';
export type HotItem = { title: string; url: string; meta?: string };

export const HOT_SOURCES: { id: HotSrc; name: string; short: string }[] = [
  { id: 'juejin', name: '掘金', short: '掘金' },
  { id: 'ithome', name: 'IT之家', short: 'IT之家' },
  { id: 'v2ex', name: 'V2EX', short: 'V2EX' },
  { id: 'github', name: 'GitHub', short: 'GitHub' },
];

const TTL = 10 * 60_000;

function cacheGet(src: HotSrc): HotItem[] | null {
  try {
    const c = JSON.parse(sessionStorage.getItem('mqdq-hot-' + src) ?? 'null');
    if (c && Date.now() - c.ts < TTL && Array.isArray(c.items) && c.items.length) return c.items;
  } catch { /* 忽略 */ }
  return null;
}

function cacheSet(src: HotSrc, items: HotItem[]): void {
  try { sessionStorage.setItem('mqdq-hot-' + src, JSON.stringify({ ts: Date.now(), items })); } catch { /* 忽略 */ }
}

async function getJson(path: string, fallback?: string): Promise<any> {
  const bases = [apiBase(), 'https://it-cf.kwoker.com'];
  for (const base of new Set(bases)) {
    try {
      const r = await fetch(base + path, { signal: AbortSignal.timeout(9000), cache: 'no-store' });
      if (!r.ok) continue;
      return await r.json();
    } catch { /* 换下一条线 */ }
  }
  if (fallback) {
    const r = await fetch(fallback, { signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error('直连 ' + r.status);
    return await r.json();
  }
  throw new Error('热榜接口不可用');
}

export async function fetchHot(src: HotSrc): Promise<HotItem[]> {
  const hit = cacheGet(src);
  if (hit) return hit;

  let items: HotItem[] = [];
  if (src === 'juejin' || src === 'ithome') {
    const j = await getJson('/api/hot/' + src);
    items = (j.items ?? []).map((x: any) => ({ title: String(x.title ?? ''), url: String(x.url ?? ''), meta: x.meta }));
  } else if (src === 'v2ex') {
    const j = await getJson('/api/hot/v2ex', 'https://www.v2ex.com/api/topics/hot.json');
    const arr = Array.isArray(j) ? j : j.items ?? [];
    items = arr.map((x: any) => ({ title: String(x.title ?? ''), url: String(x.url ?? '') }));
  } else {
    const j = await getJson('/api/hot/github');
    items = (j.items ?? []).map((x: any) => ({ title: String(x.title ?? ''), url: String(x.url ?? ''), meta: x.meta }));
  }

  items = items.filter((x) => x.title && /^https?:\/\//.test(x.url)).slice(0, 8);
  if (items.length) cacheSet(src, items);
  return items;
}

/* 毒舌：按标题关键词挑模板，同一标题永远同一句（用字符串哈希选序号） */
const RULES: { re: RegExp; lines: string[] }[] = [
  { re: /AI|GPT|大模型|模型|OpenAI|Claude|Gemini|智能体/i, lines: [
    '又是 AI。别问，问就是「颠覆行业」。',
    'AI 今天也很忙，忙着被标题党拿来当量词。',
    '看标题像要改变世界，点进去发现是个套壳。',
  ] },
  { re: /裁员|毕业|失业|优化|降本/i, lines: [
    '这条建议收藏，说不定哪天用得上。',
    '别看了，看完更焦虑，工作还得接着干。',
    'HR 的措辞永远比代码更精妙。',
  ] },
  { re: /开源|Star|GitHub|仓库|项目/i, lines: [
    'Star 一时爽，维护火葬场。',
    '收藏夹里又多了一个「以后会看」的项目。',
    'README 写得比代码还长，经典。',
  ] },
  { re: /前端|React|Vue|JavaScript|TypeScript|CSS/i, lines: [
    '前端又出新轮子了，旧的那些还没换完。',
    '学不动了，但还是要装作在学。',
    'CSS 能解决的问题，最后都用 JS 解决了。',
  ] },
  { re: /工资|涨薪|年终奖|绩效|跳槽|面试/i, lines: [
    '看完觉得自己亏了，关掉又觉得还行。',
    '人均涨薪的新闻里，永远没有我。',
    '面试造火箭，入职拧螺丝，老剧本了。',
  ] },
  { re: /苹果|iPhone|华为|小米|手机|发布会/i, lines: [
    '参数拉满，钱包清零。',
    '看完发布会，手里的旧手机突然卡了。',
    '年年「遥遥领先」，年年换不起。',
  ] },
  { re: /996|加班|摸鱼|上班|老板|打工人/i, lines: [
    '这条适合在工位上偷偷看。',
    '摸鱼是门艺术，看热榜只是热身。',
    '老板在身后的话，记得按 B。',
  ] },
  { re: /免费|降价|优惠|白嫖|福利/i, lines: [
    '免费的东西最贵，比如你的时间。',
    '先收藏，再也不用，标准流程。',
  ] },
];

const GENERIC = [
  '热榜第一，说明大家今天都很闲。',
  '点进去之前，先想想今天的活干完了吗。',
  '信息是新的，焦虑是旧的。',
  '这条热度很高，价值未知，谨慎食用。',
  '看完了，然后呢？然后继续上班。',
  '别急着转发，先看看是不是标题党。',
];

function hash(s: string): number {
  let h = 0;
  for (const ch of s) h = (h * 31 + (ch.codePointAt(0) ?? 0)) | 0;
  return Math.abs(h);
}

export function roast(title: string): string {
  for (const r of RULES) {
    if (r.re.test(title)) return r.lines[hash(title) % r.lines.length]!;
  }
  return GENERIC[hash(title) % GENERIC.length]!;
}
