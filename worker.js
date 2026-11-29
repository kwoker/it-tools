/* 根路径兜底：html_handling 为 none 时 / 不自动映射 index.html，由 Worker 显式服务
   it-tools 为 Astro 目录式输出（/tool/xxx/ → /tool/xxx/index.html），无后缀路径依次回退：
   <path>/index.html → <path>.html（对齐主线路 nginx try_files $uri $uri/） */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // ?_purge=1 清除本节点(POP)的边缘缓存条目（Workers Cache API 按 POP 生效；workers.dev 域名上 Cache API 无效，仅自定义域可用）
    if (url.searchParams.has('_purge')) {
      for (const t of new Set(['/', url.pathname])) {
        await caches.default.delete(new URL(t, url.origin));
      }
      const clean = new URL(url.pathname, url.origin);
      return Response.redirect(clean.toString(), 302);
    }
    let path = url.pathname;
    try { path = decodeURIComponent(path); } catch (e) { /* 保留原样 */ }

    // ── API：中文热榜代理 + 翻译兜底。主线路（阿里云纯静态）没有后端，
    //    前端在同源拿不到时自动回退到本 CF 线（it-cf.kwoker.com / workers.dev）──
    if (path === '/api/hot/juejin') return apiJuejin(url);
    if (path === '/api/hot/ithome') return apiIthome(url);
    if (path === '/api/hot/v2ex') return apiV2ex(url);
    if (path === '/api/hot/github') return apiGithub(url);
    if (path === '/api/t') return apiTranslate(url);
    if (path === '/api/sync') return apiSync(request, env, url);

    /* 重建"干净"请求查资产——严禁把原请求当 init 传给 new Request：
       会继承浏览器导航的 mode/sec-fetch-* 头，ASSETS 层对 navigate 请求一律 404
       （症状：浏览器全站 404 而 curl 正常，money-cf/law-cf 同病，2026-11-28 定位） */
    const fetchAsset = (p) =>
      env.ASSETS.fetch(new Request(new URL(p, url.origin), { method: request.method }));

    // 根路径显式映射 index.html（html_handling: none 不自动映射）
    if (path === '/') {
      return withHtmlCacheControl(await fetchAsset('/index.html'));
    }
    // 带后缀的直接取静态资产（透传原请求已验证安全，ASSETS 层自己处理协商缓存）
    if (/\.[a-zA-Z0-9]+$/.test(path)) {
      return withHtmlCacheControl(await env.ASSETS.fetch(request));
    }
    // 无后缀：目录式 index.html 优先，再退同名 .html
    const bare = path.replace(/\/+$/, '') || '/';
    for (const cand of [bare + '/index.html', bare + '.html']) {
      const r = await fetchAsset(cand);
      if (r.status < 404) return withHtmlCacheControl(r);
    }
    // 未命中走 assets 层（not_found_handling: 404-page 返回 /404.html 带 404 状态）
    return withHtmlCacheControl(await env.ASSETS.fetch(request));
  },
};

/* ── API 公共件：JSON 响应（CORS 全开）+ 边缘缓存（Cache API 仅自定义域生效，
      workers.dev 上 put/match 静默无效，等于每次回源，可接受） ── */
function apiJson(data, ttl) {
  return new Response(JSON.stringify(data), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'cache-control': `public, max-age=${ttl}`,
    },
  });
}

async function edgeCache(keyUrl, produce) {
  const cache = caches.default;
  try {
    const hit = await cache.match(keyUrl);
    if (hit) return hit;
  } catch (e) { /* workers.dev 无 Cache API，直连回源 */ }
  const res = await produce();
  try { await cache.put(keyUrl, res.clone()); } catch (e) { /* 同上 */ }
  return res;
}

/* 掘金热榜：推荐流按热度取前 10（服务端直连，绕过浏览器跨域） */
async function apiJuejin(origin) {
  const key = new URL('/api/hot/juejin', origin);
  return edgeCache(key, async () => {
    try {
      const r = await fetch('https://api.juejin.cn/recommend_api/v1/article/recommend_all_feed', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; madeqing-hot/1.0; +https://it.kwoker.com)' },
        body: JSON.stringify({ id_type: 2, client_type: 2608, cursor: '0', limit: 20, sort_type: 200 }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await r.json();
      const items = (data.data ?? [])
        .filter((x) => x.item_type === 2 && x.item_info?.article_info?.title)
        .slice(0, 10)
        .map((x) => {
          const a = x.item_info.article_info;
          const author = x.item_info.author_user_info?.user_name ?? '';
          return {
            title: String(a.title),
            url: `https://juejin.cn/post/${a.article_id}`,
            meta: `👁${a.view_count ?? 0} · ⭐${a.collect_count ?? 0}${author ? ' · ' + author : ''}`,
          };
        });
      if (!items.length) throw new Error('掘金返回为空');
      return apiJson({ items }, 180);
    } catch (e) {
      return apiJson({ items: [], error: String(e?.message ?? e) }, 30);
    }
  });
}

/* IT之家热点：官方新闻列表接口的 newslist 是最新 25 条，
   按阅读量排一次取前 10（「最新里最热的」，比按时间裸排更贴近「热点」） */
async function apiIthome(origin) {
  const key = new URL('/api/hot/ithome', origin);
  return edgeCache(key, async () => {
    try {
      const r = await fetch('https://api.ithome.com/json/newslist/news?r=0', {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; madeqing-hot/1.0; +https://it.kwoker.com)' },
        signal: AbortSignal.timeout(10000),
      });
      const data = await r.json();
      const items = (data.newslist ?? [])
        .filter((n) => n.title && n.newsid > 0)
        .sort((a, b) => (b.hitcount ?? 0) - (a.hitcount ?? 0))
        .slice(0, 10)
        .map((n) => ({
          title: String(n.title),
          url: String(n.url || '').startsWith('http')
            ? String(n.url)
            : `https://www.ithome.com${String(n.url || `/0/${n.newsid}/${n.newsid}.htm`)}`,
          meta: `💬${n.commentcount ?? 0} · 👁${(n.hitcount ?? 0).toLocaleString('en-US')}`,
        }));
      if (!items.length) throw new Error('IT之家返回为空');
      return apiJson({ items }, 180);
    } catch (e) {
      return apiJson({ items: [], error: String(e?.message ?? e) }, 30);
    }
  });
}

/* V2EX 热帖：官方公开 API，无鉴权；按回复数重排一次 */
async function apiV2ex(origin) {
  const key = new URL('/api/hot/v2ex', origin);
  return edgeCache(key, async () => {
    try {
      const r = await fetch('https://www.v2ex.com/api/topics/hot.json', {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; madeqing-hot/1.0; +https://it.kwoker.com)' },
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw new Error('v2ex ' + r.status);
      const arr = await r.json();
      const items = (Array.isArray(arr) ? arr : [])
        .filter((t) => t && t.title && t.url)
        .sort((a, b) => (b.replies ?? 0) - (a.replies ?? 0))
        .slice(0, 10)
        .map((t) => ({
          title: String(t.title),
          url: String(t.url),
          meta: `💬${t.replies ?? 0} · ${t.node?.title ?? 'V2EX'}`,
        }));
      if (!items.length) throw new Error('V2EX 返回为空');
      return apiJson({ items }, 300);
    } catch (e) {
      return apiJson({ items: [], error: String(e?.message ?? e) }, 30);
    }
  });
}

/* GitHub 热门新仓库：近 7 天创建按 Star 排序。边缘缓存 15 分钟，
   把共享出口 IP 的 10 次/分钟额度压到可忽略 */
async function apiGithub(origin) {
  const key = new URL('/api/hot/github', origin);
  return edgeCache(key, async () => {
    try {
      const since = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
      const r = await fetch(
        `https://api.github.com/search/repositories?q=created:>${since}&sort=stars&order=desc&per_page=10`,
        {
          headers: {
            'user-agent': 'Mozilla/5.0 (compatible; madeqing-hot/1.0; +https://it.kwoker.com)',
            accept: 'application/vnd.github+json',
          },
          signal: AbortSignal.timeout(12000),
        }
      );
      if (!r.ok) throw new Error('github ' + r.status);
      const j = await r.json();
      const items = (j.items ?? []).slice(0, 10).map((x) => ({
        title: String(x.full_name ?? ''),
        url: String(x.html_url ?? ''),
        meta: `⭐${x.stargazers_count ?? 0}${x.language ? ' · ' + x.language : ''}`,
      }));
      if (!items.length) throw new Error('GitHub 返回为空');
      return apiJson({ items }, 900);
    } catch (e) {
      return apiJson({ items: [], error: String(e?.message ?? e) }, 30);
    }
  });
}

/* ── 同步码存储：KV 里只有「码哈希 + 密文」，无明文、无账号 ──
   GET  /api/sync?id=<32hex>  → { updated, enc } / 404
   PUT  /api/sync  { id, enc, updated, baseUpdated }
        记录版本号大于 baseUpdated 时返回 409，避免旧设备覆盖新数据 */
const SYNC_CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,PUT,OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400',
};

function syncResp(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...SYNC_CORS,
    },
  });
}

async function apiSync(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: SYNC_CORS });
  const kv = env.SYNC_KV;
  if (!kv) return syncResp({ error: 'sync-storage-not-configured' }, 503);

  if (request.method === 'GET') {
    const id = String(url.searchParams.get('id') ?? '').toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(id)) return syncResp({ error: 'bad-id' }, 400);
    const rec = await kv.get('s:' + id, 'json');
    if (!rec || !rec.enc) return syncResp({ error: 'not-found' }, 404);
    return syncResp({ updated: Number(rec.updated) || 0, enc: String(rec.enc) });
  }

  if (request.method === 'PUT') {
    const text = await request.text();
    if (text.length > 8_000_000) return syncResp({ error: 'too-large' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return syncResp({ error: 'bad-json' }, 400); }
    const id = String(body?.id ?? '').toLowerCase();
    const enc = String(body?.enc ?? '');
    if (!/^[0-9a-f]{32}$/.test(id)) return syncResp({ error: 'bad-id' }, 400);
    if (!enc || enc.length > 7_000_000) return syncResp({ error: 'bad-payload' }, 400);
    const baseUpdated = Math.max(0, Math.floor(Number(body?.baseUpdated) || 0));
    const asked = Math.max(0, Math.floor(Number(body?.updated) || 0));

    const cur = await kv.get('s:' + id, 'json');
    if (cur && (Number(cur.updated) || 0) > baseUpdated) {
      return syncResp({ error: 'conflict', updated: Number(cur.updated) || 0 }, 409);
    }
    // 版本号只增不减，防止设备时钟偏慢把新数据写成旧版本
    const updated = Math.max(asked, cur ? (Number(cur.updated) || 0) + 1 : 0, 1);
    await kv.put('s:' + id, JSON.stringify({ updated, enc }));
    return syncResp({ ok: true, updated });
  }

  return syncResp({ error: 'method-not-allowed' }, 405);
}

/* 翻译兜底：/api/t?q=…（en→zh-CN）。CF 边缘到 Google 畅通，
   给国内浏览器当代理用（国内直连 gtx 不通）；结果边缘缓存一天 */
async function apiTranslate(url) {
  const q = (url.searchParams.get('q') ?? '').slice(0, 500);
  if (!q) return apiJson({ t: '' }, 60);
  const key = new URL('/api/t?q=' + encodeURIComponent(q), url.origin);
  return edgeCache(key, async () => {
    try {
      const r = await fetch(
        'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=' + encodeURIComponent(q),
        { headers: { 'user-agent': 'Mozilla/5.0 (compatible; madeqing-hot/1.0; +https://it.kwoker.com)' }, signal: AbortSignal.timeout(10000) }
      );
      if (!r.ok) throw new Error('gtx ' + r.status);
      const arr = await r.json();
      const t = (arr?.[0] ?? []).map((s) => s?.[0] ?? '').join('').trim();
      if (!t) throw new Error('gtx 返回为空');
      return apiJson({ t }, 86400);
    } catch (e) {
      return apiJson({ t: '', error: String(e?.message ?? e) }, 60);
    }
  });
}

/* HTML 禁止边缘缓存（部署窗口期瞬时 404 曾被边缘缓存并长期 HIT，用户拿到旧页面） */
function withHtmlCacheControl(res) {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('text/html')) return res;
  const headers = new Headers(res.headers);
  headers.set('cache-control', 'no-store');
  headers.set('x-mqdq-worker', 'it-tools'); // 标记：证明响应出自 worker 而非边缘层缓存
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
