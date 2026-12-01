/* 码得清 Service Worker
   策略：HTML 网络优先（保证拿到最新版，离线才回退缓存）；
   /_astro/* 带内容哈希，永久缓存；其余同源资源缓存优先。 */
var CACHE = 'mdqw-v2'; /* v2: 图标补全 + manifest 更新 */
var PRECACHE = ['/', '/manifest.webmanifest'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return c.addAll(PRECACHE).catch(function () {}); /* 预缓存失败不阻断安装 */
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return; /* 跨域（不蒜子/热榜 API）直连不缓存 */
  if (url.pathname === '/api/muyu') return; /* 共享敲击数始终读服务端 */

  /* HTML：网络优先 */
  var isHTML = req.headers.get('accept') && req.headers.get('accept').indexOf('text/html') !== -1;
  if (isHTML) {
    e.respondWith(
      fetch(req)
        .then(function (res) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
          return res;
        })
        .catch(function () {
          return caches.match(req).then(function (hit) { return hit || caches.match('/'); });
        })
    );
    return;
  }

  /* 构建产物（内容哈希文件名）：缓存优先，一次到位 */
  if (url.pathname.indexOf('/_astro/') === 0) {
    e.respondWith(
      caches.match(req).then(function (hit) {
        return hit || fetch(req).then(function (res) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
          return res;
        });
      })
    );
    return;
  }

  /* 其他同源静态资源：缓存优先，后台更新 */
  e.respondWith(
    caches.match(req).then(function (hit) {
      var fetching = fetch(req)
        .then(function (res) {
          if (res && res.status === 200) {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put(req, copy); });
          }
          return res;
        })
        .catch(function () { return hit; });
      return hit || fetching;
    })
  );
});
