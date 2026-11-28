#!/usr/bin/env node
/**
 * AI 日报数据生成：抓取 HN + GitHub + HuggingFace，汇总成当日日报 JSON。
 * 由 GitHub Actions 每天北京时间 6 点（UTC 22 点）运行，结果提交进仓库，
 * Astro 构建时读取 src/data/daily/ 目录静态渲染，零后端。
 *
 * 用法：node scripts/gen-daily.mjs [--local]
 *   --local  本地试跑：不写文件，只打印结果
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LOCAL = process.argv.includes('--local');
const UA = 'Mozilla/5.0 (compatible; madeqing-daily-bot/1.0; +https://it.kwoker.com)';
const BJ = new Date(Date.now() + 8 * 3600 * 1000);
const DAY = BJ.toISOString().slice(0, 10); // 以北京时间为准的「今天」

const log = (...a) => console.log(...a);
const fail = (label, err) => { log(`⚠️ ${label} 抓取失败：${err?.message ?? err}`); return []; };

/* ── 关键词过滤：只留 AI 相关 ── */
const AI_RE = /\b(ai|a\.i\.|llm|gpt|gpt-?[45o]|openai|claude|anthropic|gemini|deepseek|qwen|kimi|glm|llama|mistral|copilot|agent|rag|diffusion|stable.?diffusion|sora|midjourney|flux|whisper|vllm|ollama|embedding|transformer|多模态|大模型|人工智能|智能体|语言模型|文生图|视频生成)\b/i;
const isAI = (t) => AI_RE.test(t);

/* ── 数据源 1：Hacker News（Algolia API，按昨天 24h 点数排序）── */
async function hn() {
  try {
    const from = Math.floor((Date.now() - 36 * 3600 * 1000) / 1000);
    const res = await fetch(`https://hn.algolia.com/api/v1/search?query=AI&tags=story&numericFilters=created_at_i>${from},points>30&hitsPerPage=60`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    const data = await res.json();
    return (data.hits ?? [])
      .filter((h) => h.title && h.url && isAI(h.title))
      .slice(0, 8)
      .map((h) => ({
        title: h.title,
        url: h.url,
        source: 'HN',
        meta: `▲${h.points} · ${h.num_comments}评`,
        summary: h.story_text ? String(h.story_text).replace(/<[^>]+>/g, '').slice(0, 120) : '',
        zh: '', // 中文摘要，抓取后统一翻译
      }));
  } catch (e) { return fail('HN', e); }
}

/* ── 数据源 2：GitHub 近 24h AI 话题新星 ── */
async function github() {
  try {
    const since = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const res = await fetch(`https://api.github.com/search/repositories?q=topic:ai+topic:llm+created:>${since}&sort=stars&order=desc&per_page=30`, {
      headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 403 || res.status === 429) throw new Error(`GitHub API 限流 ${res.status}`);
    const data = await res.json();
    return (data.items ?? [])
      .filter((r) => r.stargazers_count >= 50)
      .slice(0, 6)
      .map((r) => ({
        title: `${r.full_name} ⭐${r.stargazers_count}`,
        url: r.html_url,
        source: 'GitHub',
        meta: `⭐${r.stargazers_count} · ${r.language ?? '多语言'}`,
        summary: (r.description ?? '').slice(0, 120),
      }));
  } catch (e) { return fail('GitHub', e); }
}

/* ── 数据源 3：HuggingFace 今日热门模型 ── */
async function hf() {
  try {
    const res = await fetch('https://huggingface.co/api/models?sort=trendingScore&direction=-1&limit=8', {
      headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000),
    });
    const data = await res.json();
    return (Array.isArray(data) ? data : []).slice(0, 5).map((m) => ({
      title: m.modelId ?? m.id ?? '',
      url: `https://huggingface.co/${m.modelId ?? m.id}`,
      source: 'HF',
      meta: `⬇️${(m.downloads ?? 0).toLocaleString('en-US')} · ❤️${m.likes ?? 0}`,
      summary: (m.pipeline_tag ?? '') + (m.tags?.filter((t) => t.startsWith('base_model:')).map((t) => ` · 基座 ${t.slice(11)}`).join('') ?? ''),
    }));
  } catch (e) { return fail('HuggingFace', e); }
}

/* ── 毒舌结语池：按当日内容特征挑一句 ── */
const QUIPS = [
  '今天的热点看完了吗？看完也不代表你会用，收藏夹吃灰的速度又快了一天。',
  '模型越出越多，显存越来越不够，唯一稳定增值的还是你的头发。',
  '各家都在卷 Agent，你的 Bug 也在卷你。',
  '榜一又是大厂，但开源社区的卷王们也没闲着。',
  'AI 一天，人间一年。摸鱼要趁早，学习要挑着学。',
  '热点会过去，生产力和发际线不会。理性追新，按时下班。',
];

function quip(items) {
  const hasModel = items.some((i) => /HF|GitHub/.test(i.source));
  if (/agent/i.test(items.map((i) => i.title).join(' '))) return QUIPS[2];
  if (hasModel && Math.random() < 0.5) return QUIPS[3];
  return QUIPS[Math.floor(Math.random() * QUIPS.length)];
}

const [hnItems, ghItems, hfItems] = await Promise.all([hn(), github(), hf()]);
const items = [...hnItems, ...ghItems, ...hfItems];
log(`抓取结果：HN ${hnItems.length} · GitHub ${ghItems.length} · HF ${hfItems.length}`);

if (items.length < 3) {
  console.error('❌ 有效条目不足 3 条，疑似接口集体抽风，本次不生成日报');
  process.exit(1);
}

/* ── 中文化：GitHub Description / HF 标题翻译成中文摘要 ──
   三级降级：BigModel glm-4-flash（质量最好，需 GLM_API_KEY）→
   Google 翻译 gtx（免费无 key，CI 美国节点可达）→ 保留原文（页面中英混排可接受）。 */
const zhCache = new Map();
async function zh(text) {
  if (!text) return '';
  if (zhCache.has(text)) return zhCache.get(text);
  let out = '';
  try {
    const key = process.env.GLM_API_KEY;
    if (key) {
      const res = await fetch('https://open.bigmodel.cn/api/paas/v4/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: 'glm-4-flash',
          messages: [
            { role: 'system', content: '你是科技资讯编辑。把英文内容译成一句简体中文摘要（40 字内），保留专有名词，只输出译文。' },
            { role: 'user', content: text.slice(0, 300) },
          ],
          temperature: 0.2,
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        const data = await res.json();
        out = (data.choices?.[0]?.message?.content ?? '').trim();
      }
    }
  } catch (e) {
    log(`⚠️ GLM 翻译失败（走 gtx 兜底）：${e?.message ?? e}`);
  }
  if (!out) {
    // 兜底 1：Google 翻译 gtx 非官方接口——免费、无 key，CI（美国节点）可达
    try {
      const res = await fetch(
        'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=' + encodeURIComponent(text.slice(0, 400)),
        { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) }
      );
      if (res.ok) {
        const arr = await res.json();
        out = (arr?.[0] ?? []).map((s) => s?.[0] ?? '').join('').trim();
      }
    } catch (e) {
      log(`⚠️ gtx 翻译失败（保留原文）：${e?.message ?? e}`);
    }
  }
  if (!out) out = text; // 兜底 2：保留原文
  zhCache.set(text, out);
  return out;
}

/* 中文化：HN 标题 + GitHub 描述 + HF 模型条目全部生成中文行 */
for (const it of items) {
  if (it.source === 'HN') {
    it.zh = await zh(it.title); // 标题中文版放 zh 字段，原英文标题保留
    if (it.summary) it.summary = await zh(it.summary);
  } else if (it.source === 'GitHub' && it.summary) {
    it.summary = await zh(it.summary);
  } else if (it.source === 'HF') {
    const modelName = it.title;
    it.title = await zh(`AI model release: ${modelName} — ${it.summary}`);
    it.meta = `${modelName} · ${it.meta}`; // 原模型名挪到 meta 里保留可搜索性
  }
}

/* 摘要去重（同一 URL 只留一条） */
const seen = new Set();
const dedup = items.filter((i) => (seen.has(i.url) ? false : (seen.add(i.url), true)));

const daily = {
  day: DAY,
  generatedAt: BJ.toISOString(),
  quip: quip(dedup),
  items: dedup,
};

if (LOCAL) {
  log('\n── 本地试跑结果（不写文件）──');
  log(JSON.stringify(daily, null, 2));
} else {
  const dir = fileURLToPath(new URL('../src/data/daily/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const file = `${dir}${DAY}.json`;
  writeFileSync(file, JSON.stringify(daily, null, 2) + '\n', 'utf8');
  log(`✅ 已写入 ${file}`);
  /* 清理 90 天前的旧日报（保持仓库轻量，老内容靠 git 历史考古） */
  const keep = 90;
  const { readdirSync, unlinkSync } = await import('node:fs');
  const old = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  if (old.length > keep) {
    old.slice(0, old.length - keep).forEach((f) => { unlinkSync(`${dir}${f}`); log(`🗑️ 清理 ${f}`); });
  }
}
