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
    if (path === '/api/t') return apiTranslate(url);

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
