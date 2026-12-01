import { routeMuyu } from './muyu-counter.js';

export { MuyuCounter } from './muyu-counter.js';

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

    if (path === '/api/sync') return apiSync(request, env, url);
    if (path === '/api/muyu') return routeMuyu(request, env, url);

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

/* HTML 禁止边缘缓存（部署窗口期瞬时 404 曾被边缘缓存并长期 HIT，用户拿到旧页面） */
function withHtmlCacheControl(res) {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('text/html')) return res;
  const headers = new Headers(res.headers);
  headers.set('cache-control', 'no-store');
  headers.set('x-mqdq-worker', 'it-tools'); // 标记：证明响应出自 worker 而非边缘层缓存
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
