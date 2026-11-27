// AI API 价格参考表（价格单位：元/百万 token）
// ⚠️ 大模型 API 价格变动频繁，此处为编辑时的参考价，使用前请以各官方定价页为准。
// currency: 'cny' | 'usd'；usd 按页面里的汇率输入折算。
export interface ModelPrice {
  id: string;
  name: string;
  vendor: string;
  currency: 'cny' | 'usd';
  input: number;   // 每百万输入 token
  output: number;  // 每百万输出 token
  note?: string;
}

export const MODEL_PRICES: ModelPrice[] = [
  { id: 'deepseek-chat', name: 'DeepSeek Chat', vendor: '深度求索', currency: 'cny', input: 2, output: 8, note: '标准档，缓存命中更低' },
  { id: 'deepseek-reasoner', name: 'DeepSeek 推理', vendor: '深度求索', currency: 'cny', input: 4, output: 16, note: 'R 系列慢思考' },
  { id: 'glm-4.6', name: 'GLM-4.6', vendor: '智谱', currency: 'cny', input: 4, output: 14 },
  { id: 'kimi-k2', name: 'Kimi K2', vendor: '月之暗面', currency: 'cny', input: 4, output: 16 },
  { id: 'qwen-max', name: '通义千问 Max', vendor: '阿里云', currency: 'cny', input: 2.4, output: 9.6 },
  { id: 'doubao-pro', name: '豆包 Pro', vendor: '字节火山引擎', currency: 'cny', input: 0.8, output: 2, note: '轻量档更便宜' },
  { id: 'gpt-flagship', name: 'GPT 旗舰档', vendor: 'OpenAI', currency: 'usd', input: 1.25, output: 10, note: '官方定价页为准' },
  { id: 'claude-sonnet-class', name: 'Claude Sonnet 档', vendor: 'Anthropic', currency: 'usd', input: 3, output: 15 },
  { id: 'gemini-flash-class', name: 'Gemini Flash 档', vendor: 'Google', currency: 'usd', input: 0.3, output: 2.5, note: '速度优先档' },
];
