import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// 码得清 · it.kwoker.com
// 纯静态输出，部署到 Cloudflare Pages（构建命令 npm run build，输出目录 dist）
export default defineConfig({
  site: 'https://it.kwoker.com',
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
  integrations: [sitemap()],
});
