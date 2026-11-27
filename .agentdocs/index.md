# 码得清 it-tools · 项目备忘（部署事实与坑）

## 部署事实（2026-11-28 发版）

- **GitHub**：kwoker/it-tools（main 分支，push 走 SSH id_ed25519；细粒度 PAT 对新仓库不可见，https push 会 403）
- **阿里云**：/var/www/it-tools（dist + nginx.conf bind mount）+ `it-tools-nginx` 容器（nginx:alpine，dokploy-network，双只读挂载，unless-stopped）
- **Traefik 路由**：/etc/dokploy/traefik/dynamic/it-tools.yml（Host(`it.kwoker.com`) → http://it-tools-nginx:80，letsencrypt certResolver，web 入口 301 到 websecure）
- **DNS**：kwoker.com 托管 Cloudflare（zone_id `ad57cb668bc0af6faf0009a59c045490`），A 记录 it → 39.107.221.123（DNS only 灰云）
- **CF API key 现状**：用户提供的 key 只有 Zone:Read（token verify 通过、列 zone 成功、dns_records 读写均 10000 Authentication error）——**创建 A 记录需要一个 dns_records:edit 权限的 token**，或在 CF 控制台手动添加

## CF Workers 备份线（2026-11-27 部署，与算得清/理得清一致）

- **URL**：https://it-cf.kwoker.com（custom domain，主用）+ https://it-tools.xiangbiaoguo.workers.dev（双活备用）；版本 9c135ae3；橙云边缘，海外可用、大陆时好时坏
- **拓扑决策（用户拍板 2026-11-28）**：补绑了 `it-cf.kwoker.com`（对齐 money-cf/law-cf.kwoker.com 先例）。两站是控制台手工建的「橙云 CNAME + zone 级 Workers Routes」，it-tools 用 wrangler custom_domain 实现（wrangler.jsonc `routes[].custom_domain: true`，CF 自动建橙云 DNS 记录），终态相同且随代码版本化
- **关键配置**：`workers_dev: true` 必须显式写——加了 routes 后 wrangler 默认关 workers.dev（有 WARNING，容易漏）
- **wrangler 部署**：`npx wrangler deploy`（wrangler.jsonc：assets 模式 `html_handling: "none"` + `not_found_handling: "404-page"` + ASSETS binding；worker.js 做目录式路由兜底，对齐主线 nginx try_files）
- **坑 1**：`compatibility_date` 不能超过 CF 的 UTC 当天（本机 11-28 凌晨时 CF 还是 11-27 → error 10021）
- **坑 2**：workers.dev 在大陆被 DNS 污染，本机 curl 000 属预期；`it-cf.kwoker.com` 大陆能通但抖（超时重试即通），验证部署优先 `npx wrangler deployments list` 走 API
- **坑 3**：Workers Cache API 在 workers.dev 域名上无效，仅自定义域可用；worker.js 里 HTML 一律 `no-store`（防止部署窗口期边缘缓存瞬时 404）
- **坑 4**：本机 CF key（Zone:Read）连 dns_records:list 都无权（DNS:Read 才行），查 custom domain 的 DNS 得走 wrangler 或控制台
- **授权**：`wrangler login` 浏览器授权已完成（本机 OAuth token 有效，含 workers domains 权限）

## 发版流程（下次直接用）

```bash
npm run build
tar -czf /tmp/it-tools-deploy.tar.gz -C dist . -C .. nginx.conf
scp -i ~/.ssh/kwoker_aliyun /tmp/it-tools-deploy.tar.gz root@39.107.221.123:/tmp/
ssh -i ~/.ssh/kwoker_aliyun root@39.107.221.123 'rm -rf /var/www/it-tools && mkdir -p /var/www/it-tools && tar -xzf /tmp/it-tools-deploy.tar.gz -C /var/www/it-tools && chmod -R a+rX /var/www/it-tools && rm /tmp/it-tools-deploy.tar.gz'
# 只改了 nginx.conf 时：docker restart it-tools-nginx（单文件 bind mount，inode 坑，同 law-tools）
```

- 静态文件更新**不需要**动容器/traefik；只有 nginx.conf 变化才 restart 容器
- ACME 首签失败（DNS 未生效时加载过路由）→ `docker restart dokploy-traefik` 触发重签

## 技术备忘

- Astro 5 纯静态（trailingSlash: always + directory format），63+ 页，构建 `npm run build`（国内 npm 用 npmmirror，官方源会卡死）
- rollup 原生模块偶发缺失（npm optional deps bug）：`npm i @rollup/rollup-win32-x64-msvc --no-save`
- 暗色主题：`html[data-theme=dark]` + localStorage `mqdq-theme`；body 用 `overflow-x: clip`（hidden 会废掉后代 sticky——已不用 sticky，但坑要记住）
- 动效：body.fx 类由 JS 添加才启用入场动画；prefers-reduced-motion 全量退化；矩阵雨 canvas 用 destination-out 擦除式淡出（普通深色覆盖会盖住 Hero 光晕）
- 收录数据在 src/data/tools.ts（38 条含 roast 毒舌点评）；API 价格在 model-prices.ts（标了"更新于 2026-11"，改动只动这一个文件）
- 站内搜索 /search/：索引构建期内联成 JSON，纯前端过滤，支持 /search?q=
