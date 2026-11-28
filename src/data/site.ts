// 全站配置：改站点信息只动这个文件
export const SITE = {
  name: '码得清',
  fullName: '码得清 · IT 工具导航与实测',
  domain: 'https://it.kwoker.com',
  slogan: '每个工具，选得清',
  description:
    '码得清：精选 AI 工具、开发工具、在线工具与效率软件。每条收录都写清「是什么、解决什么、适不适合你、和同类比怎么选」，帮你选对工具不踩坑。',
  author: 'kwoker',
  // 联系方式：全站唯一来源，contact 页与页脚都从这里读
  // TODO: email 是占位符，微信二维码图放到 public/wechat-qrcode.png 即自动显示
  contact: {
    email: 'hi@kwoker.com',
    wechatQr: '/wechat-qrcode.png',
    github: 'https://github.com/kwoker',
  },
  // 万域工具矩阵（页脚互推）
  matrix: [
    { name: '万域笔记', url: 'https://kwoker.com/', desc: '主站 · 笔记与方法' },
    { name: '算得清', url: 'https://tools.kwoker.com/', desc: '民生算钱工具' },
    { name: '理得清', url: 'https://law.kwoker.com/', desc: '法律计算与查询' },
  ],
} as const;
