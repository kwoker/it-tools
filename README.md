# 码得清 · it.kwoker.com

「每个工具，选得清。」IT 工具导航与实测站，万域工具矩阵（万域笔记 / 算得清 / 理得清）的 IT 站点。

对标形态：itbanana.com（导航 + 博客 + 自研工具），差异化：**每条收录都有「选得清」详情页**（是什么 / 解决什么 / 适合谁 / 同类怎么选）。

## 技术栈

- **Astro 5**（纯静态输出，零后端），部署 Cloudflare Pages：构建命令 `npm run build`，输出目录 `dist`
- 站内小工具纯浏览器本地计算，无追踪脚本

## 本地开发

```bash
npm install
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
│   ├── tools.ts         ★ 收录数据（每条一个 /tool/<slug>/ 详情页）
│   └── model-prices.ts  ★ AI 价格参考表（改价格只动这个文件）
├── content/blog/        博客（Markdown）
├── pages/
│   ├── index.astro      首页
│   ├── categories/      全部分类
│   ├── category/[slug]/ 分类页（带过滤搜索）
│   ├── tool/[slug]/     收录详情页（长尾 SEO）
│   ├── tools/ai-price.astro  自研工具：AI API 价格对比器
│   ├── blog/            博客列表与正文
│   ├── about.astro      关于/收录标准
│   └── feed.xml.js      RSS
```

## 内容维护

- **加一条收录**：在 `src/data/tools.ts` 的 `TOOLS` 数组加一个对象（含 `what/why/fit/pros/cons/alternatives`），详情页自动生成
- **改 API 价格**：只动 `model-prices.ts`，页面有「更新于」标注
- **写文章**：`src/content/blog/` 加 `.md`，frontmatter 含 `title/description/pubDate/tags`

## 待办（M2+）

- 本地大模型配置选择器（筹备中，原理文章已发）
- AI 日报 / 资讯热榜（GitHub Actions 定时抓取 → 静态生成）
- 深色模式、PWA
