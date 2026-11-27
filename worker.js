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

/* HTML 禁止边缘缓存（部署窗口期瞬时 404 曾被边缘缓存并长期 HIT，用户拿到旧页面） */
function withHtmlCacheControl(res) {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('text/html')) return res;
  const headers = new Headers(res.headers);
  headers.set('cache-control', 'no-store');
  headers.set('x-mqdq-worker', 'it-tools'); // 标记：证明响应出自 worker 而非边缘层缓存
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
