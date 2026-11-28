# 码得清 · it.kwoker.com

「每个工具，选得清。」IT 工具导航与实测站，万域工具矩阵（万域笔记 / 算得清 / 理得清）的 IT 站点。

对标形态：itbanana.com，差异化：
- **每条收录都有「选得清」详情页**（是什么 / 解决什么 / 适合谁 / 同类对比 / 🌶️ 毒舌点评）
- **玩具箱**：玄学命名器、摆烂 commit 生成器、精神状态自测、摸鱼账本、黑话翻译器、Bug 报告翻译器、全屏烟花——程序员梗人格；老板键内建全站：顶栏 🕶️ 或按 B 一键切换正经工作屏
- **实时热点雷达**：掘金 / IT之家（Worker 代理中文直供）+ HN / GitHub 新星（标题简介自动翻译）/ V2EX 直连，五榜一屏，零后端

## 技术栈

- **Astro 5**（纯静态输出，零后端）。主线路部署阿里云（nginx + Traefik，与算得清/理得清同模式）；CF Workers 备份线 `npx wrangler deploy`（it-cf.kwoker.com + workers.dev 双活，海外可达、大陆时好时坏）
- 站内小工具纯浏览器本地计算，无追踪脚本；热榜为浏览器直连官方公开 API

## 本地开发

```bash
npm install --registry=https://registry.npmmirror.com   # 国内官方源会卡死
npm run dev      # http://localhost:4321
npm run build    # 产物在 dist/
npm run preview  # 本地验证构建产物
```

## 目录速览

```
src/
├── data/
│   ├── site.ts          ★ 站点配置（名称/域名/矩阵互推）
│   ├── categories.ts    分类定义
│   ├── tools.ts         ★ 收录数据（每条自动生成 /tool/<slug>/ 详情页，含 roast 毒舌点评）
│   └── model-prices.ts  ★ AI 价格参考表（改价格只动这个文件）
├── content/blog/        博客（Markdown，frontmatter: title/description/pubDate/tags）
├── pages/
│   ├── index.astro      首页：暗色 Hero 终端打字机 + 双栏（主列 + 摸鱼侧栏 widgets）
│   ├── categories/      全部分类
│   ├── category/[slug]/ 分类页（带过滤搜索）
│   ├── tool/[slug]/     收录详情页（长尾 SEO + JSON-LD）
│   ├── toys/            玩具箱（namer/commit/mood/salary/buzzword/bugreport/fireworks）
│   ├── hot.astro        码农热点雷达（掘金/IT之家 Worker 代理 + HN/GitHub 翻译 + V2EX）
│   ├── daily.astro      AI 日报（CI 每天 6 点生成，中文标题）
│   ├── changelog.astro  更新日志（全站功能一览 + 更新记录）
│   ├── tools/ai-price.astro  AI API 价格对比器
│   ├── blog/            博客（阅读时长 + 相关文章）
│   ├── about.astro      关于/收录标准
│   └── feed.xml.js      RSS
├── layouts/Base.astro   全局骨架 + 隐藏彩蛋（↑↑↓↓←→←→BA 撒花）+ 全站老板键（B / 顶栏 🕶️ → 全屏假 IDE）
└── components/          Header（毛玻璃）/ Footer（小剧场随机吐槽）/ ToolCard
```

## 内容维护

- **加一条收录**：`tools.ts` 的 `TOOLS` 数组加对象（含 `what/why/fit/pros/cons/alternatives`，建议加 `roast`），详情页自动生成
- **改 API 价格**：只动 `model-prices.ts`，页面有「更新于」标注
- **写文章**：`src/content/blog/` 加 `.md`
- **改毒鸡汤/小剧场语录**：分别在内嵌于 `index.astro` 和 `Footer.astro` 的数组里

## 部署（阿里云，照 law-tools 模式）

```bash
npm run build
tar -czf /tmp/it-tools-deploy.tar.gz -C dist . -C .. nginx.conf
scp -i ~/.ssh/kwoker_aliyun /tmp/it-tools-deploy.tar.gz root@39.107.221.123:/tmp/
ssh -i ~/.ssh/kwoker_aliyun root@39.107.221.123 'rm -rf /var/www/it-tools && mkdir -p /var/www/it-tools && tar -xzf /tmp/it-tools-deploy.tar.gz -C /var/www/it-tools && chmod -R a+rX /var/www/it-tools && rm /tmp/it-tools-deploy.tar.gz && docker restart it-tools-nginx'
```

- 服务器侧：`it-tools-nginx` 容器（dokploy-network）+ Traefik 动态路由 `deploy/it-tools.yml` + Cloudflare A 记录（DNS only）
- ⚠️ `rm -rf` 重建目录会换 inode，容器 bind mount 仍指向旧目录——所以 ssh 末尾必须 `docker restart it-tools-nginx`，否则线上永远是旧文件（2026-11-28 实踩）
- 细节与坑见 `.agentdocs/index.md`；GitHub push 走 SSH（git@github.com:kwoker/it-tools.git）

## 待办（M3+）

- 本地大模型配置选择器（筹备中，原理文章已发）
- AI 日报（GitHub Actions 定时抓取 → 静态生成，与热点雷达互补）
- 深色模式（Hero 已暗色，全站切换）、PWA
- 收录扩到 100+ 条、更多毒舌点评式长尾内容
