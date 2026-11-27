# 码得清 it-tools · 项目备忘（部署事实与坑）

## 部署事实（2026-11-28 发版）

- **GitHub**：kwoker/it-tools（main 分支，push 走 SSH id_ed25519；细粒度 PAT 对新仓库不可见，https push 会 403）
- **阿里云**：/var/www/it-tools（dist + nginx.conf bind mount）+ `it-tools-nginx` 容器（nginx:alpine，dokploy-network，双只读挂载，unless-stopped）
- **Traefik 路由**：/etc/dokploy/traefik/dynamic/it-tools.yml（Host(`it.kwoker.com`) → http://it-tools-nginx:80，letsencrypt certResolver，web 入口 301 到 websecure）
- **DNS**：kwoker.com 托管 Cloudflare（zone_id `ad57cb668bc0af6faf0009a59c045490`），A 记录 it → 39.107.221.123（DNS only 灰云）
- **CF API key 现状**：用户提供的 key 只有 Zone:Read（token verify 通过、列 zone 成功、dns_records 读写均 10000 Authentication error）——**创建 A 记录需要一个 dns_records:edit 权限的 token**，或在 CF 控制台手动添加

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
