// 收录分类：slug 用于 /category/<slug>/ 页面
export interface Category {
  slug: string;
  name: string;
  icon: string;
  desc: string;
}

export const CATEGORIES: Category[] = [
  {
    slug: 'ai',
    name: 'AI 工具',
    icon: '🤖',
    desc: 'AI 对话助手、绘图、配音与搜索，帮你选对最值得用的那一个',
  },
  {
    slug: 'dev',
    name: '编程开发',
    icon: '⌨️',
    desc: '开发者日常离不开的网站、参考手册与效率工具',
  },
  {
    slug: 'online',
    name: '在线工具',
    icon: '🧰',
    desc: '图片压缩、格式转换、PDF 处理，打开浏览器就能用',
  },
  {
    slug: 'system',
    name: '系统工具',
    icon: '🖥️',
    desc: 'Windows / macOS 上的免费效率软件，装机必备清单',
  },
  {
    slug: 'learn',
    name: '学习资源',
    icon: '📚',
    desc: '免费优质的编程与技术学习站点，从入门到进阶',
  },
  {
    slug: 'privacy',
    name: '隐私安全',
    icon: '🔒',
    desc: '密码管理、安全检查与隐私保护工具，数据自己掌握',
  },
];

export function getCategory(slug: string): Category | undefined {
  return CATEGORIES.find((c) => c.slug === slug);
}
