/* 起始页数据层：待办 / 便签 / 快捷直达 / 组件布局 / 外观
   全部收在一个 localStorage 键里（v2），首次加载时自动从旧键迁移。
   模块顶层不碰 window，构建期也能安全 import。 */

export type Todo = {
  id: string;
  t: string;
  done: boolean;
  due?: string;      // YYYY-MM-DD
  pri?: number;      // 0 普通 1 重要 2 紧急
  created: number;
  doneAt?: number;
};

export type Quick = { emoji: string; name: string; url: string };

export type WidgetId = 'clock' | 'note' | 'todo' | 'tools' | 'stargaze' | 'fireworks' | 'muyu' | 'connect' | 'survivor';
export type WidgetCfg = { id: WidgetId; on: boolean };

export type Wallpaper = {
  type: 'none' | 'css' | 'image';
  value: string;     // css 背景值 / 图片 URL 或 dataURL
  overlay: number;   // 0 ~ 0.8
};

export type StartData = {
  v: number;
  todos: Todo[];
  note: string;
  quick: Quick[];
  quickCustom: boolean;   // false = 用默认列表
  widgets: WidgetCfg[];
  wallpaper: Wallpaper;
  engine: string;
  updated: number;
};

export const STORE_KEY = 'mqdq-start-v2';

export const WIDGET_META: { id: WidgetId; name: string; icon: string }[] = [
  { id: 'clock', name: '下班倒计时', icon: '⏰' },
  { id: 'note', name: '便签', icon: '📌' },
  { id: 'todo', name: '今日待办', icon: '✅' },
  { id: 'tools', name: '开发小工具', icon: '🧰' },
  { id: 'stargaze', name: '观星台', icon: '🔭' },
  { id: 'fireworks', name: '烟花', icon: '🎆' },
  { id: 'muyu', name: '赛博木鱼', icon: '🪵' },
  { id: 'connect', name: '接水管通电', icon: '⚡' },
  { id: 'survivor', name: '割草幸存者', icon: '⚔️' },
];

export const DEFAULT_QUICK: Quick[] = [
  { emoji: '🐙', name: 'GitHub', url: 'https://github.com/' },
  { emoji: '🤖', name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { emoji: '🐋', name: 'DeepSeek', url: 'https://chat.deepseek.com/' },
  { emoji: '☁️', name: 'Cloudflare', url: 'https://dash.cloudflare.com/' },
  { emoji: '💬', name: 'V2EX', url: 'https://www.v2ex.com/' },
  { emoji: '📺', name: 'B站', url: 'https://www.bilibili.com/' },
  { emoji: '🗣️', name: '贴吧', url: 'https://tieba.baidu.com/' },
  { emoji: '📕', name: '知乎', url: 'https://www.zhihu.com/' },
  { emoji: '🪙', name: '掘金', url: 'https://juejin.cn/' },
  { emoji: '📗', name: 'CSDN', url: 'https://www.csdn.net/' },
  { emoji: '🛍️', name: '淘宝', url: 'https://www.taobao.com/' },
  { emoji: '🛒', name: '京东', url: 'https://www.jd.com/' },
  { emoji: '📣', name: '微博', url: 'https://weibo.com/' },
  { emoji: '🗺️', name: '高德地图', url: 'https://www.amap.com/' },
  { emoji: '🎵', name: '网易云', url: 'https://music.163.com/' },
  { emoji: '✉️', name: 'QQ邮箱', url: 'https://mail.qq.com/' },
  { emoji: '📙', name: 'MDN', url: 'https://developer.mozilla.org/zh-CN/' },
  { emoji: '📚', name: 'StackOverflow', url: 'https://stackoverflow.com/' },
  { emoji: '🎬', name: '豆瓣', url: 'https://www.douban.com/' },
  { emoji: '🧭', name: '少数派', url: 'https://sspai.com/' },
  { emoji: '📓', name: '语雀', url: 'https://www.yuque.com/' },
  { emoji: '🗂️', name: 'Notion', url: 'https://notion.so/' },
  { emoji: '✈️', name: '飞书', url: 'https://www.feishu.cn/' },
  { emoji: '🎧', name: '微信读书', url: 'https://weread.qq.com/' },
];

export function uid(): string {
  try { return crypto.randomUUID(); } catch { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
}

export function defaultWidgets(): WidgetCfg[] {
  return WIDGET_META.map((w) => ({ id: w.id, on: true }));
}

export function defaultData(): StartData {
  return {
    v: 2,
    todos: [],
    note: '',
    quick: DEFAULT_QUICK.map((q) => ({ ...q })),
    quickCustom: false,
    widgets: defaultWidgets(),
    wallpaper: { type: 'none', value: '', overlay: 0.32 },
    engine: 'baidu',
    updated: 0,
  };
}

/* ── 清洗：导入 / 云端数据都过一遍，坏数据不能把页面搞崩 ── */
export function sanitize(raw: any): StartData {
  const d = defaultData();
  if (!raw || typeof raw !== 'object') return d;

  const str = (x: any, max = 500): string => (typeof x === 'string' ? x.slice(0, max) : '');
  const now = Date.now();

  if (Array.isArray(raw.todos)) {
    d.todos = raw.todos
      .filter((x: any) => x && typeof x.t === 'string' && x.t.trim())
      .slice(0, 300)
      .map((x: any) => ({
        id: str(x.id, 60) || uid(),
        t: str(x.t, 200).trim(),
        done: !!x.done,
        due: /^\d{4}-\d{2}-\d{2}$/.test(String(x.due ?? '')) ? String(x.due) : undefined,
        pri: [0, 1, 2].includes(Number(x.pri)) ? Number(x.pri) : 0,
        created: Number.isFinite(Number(x.created)) ? Number(x.created) : now,
        doneAt: Number.isFinite(Number(x.doneAt)) ? Number(x.doneAt) : undefined,
      }));
  }

  d.note = str(raw.note, 20000);

  if (Array.isArray(raw.quick)) {
    d.quick = raw.quick
      .filter((x: any) => x && typeof x.name === 'string' && typeof x.url === 'string' && /^(https?:\/\/|\/)/i.test(x.url.trim()))
      .slice(0, 60)
      .map((x: any) => ({ emoji: str(x.emoji, 8) || '🔗', name: str(x.name, 30).trim(), url: str(x.url, 500).trim() }));
    d.quickCustom = !!raw.quickCustom;
  }

  if (Array.isArray(raw.widgets)) {
    const seen = new Set<WidgetId>();
    const list: WidgetCfg[] = [];
    for (const x of raw.widgets) {
      const id = x?.id as WidgetId;
      if (!WIDGET_META.some((w) => w.id === id) || seen.has(id)) continue;
      seen.add(id);
      list.push({ id, on: x.on !== false });
    }
    // 旧存档里的 weather 组件项在上方已被丢弃；缺失的新组件按默认顺序
    // 插到「它后面第一个仍存在的组件」之前，观星台因此紧贴在烟花前面
    for (const w of WIDGET_META) {
      if (seen.has(w.id)) continue;
      const metaIndex = WIDGET_META.findIndex((m) => m.id === w.id);
      const next = WIDGET_META.slice(metaIndex + 1).find((m) => seen.has(m.id));
      const at = next ? list.findIndex((widget) => widget.id === next.id) : -1;
      if (at < 0) list.push({ id: w.id, on: true });
      else list.splice(at, 0, { id: w.id, on: true });
      seen.add(w.id);
    }
    d.widgets = list;
  }

  if (raw.wallpaper && typeof raw.wallpaper === 'object') {
    const t = raw.wallpaper.type;
    if (t === 'css' || t === 'image') {
      const value = str(raw.wallpaper.value, 2_600_000);
      if (value) {
        d.wallpaper = {
          type: t,
          value,
          overlay: Math.min(0.8, Math.max(0, Number(raw.wallpaper.overlay) || 0)),
        };
      }
    }
  }

  d.engine = str(raw.engine, 20) || 'baidu';
  d.updated = Number(raw.updated) || 0;
  return d;
}

/* 首次运行从旧版散键迁移，迁完删旧键（只读一次，失败就保持原样） */
function migrateLegacy(): StartData | null {
  try {
    const oldTodos = JSON.parse(localStorage.getItem('mqdq-start-todos') ?? 'null');
    const oldNote = localStorage.getItem('mqdq-start-note');
    const oldEngine = localStorage.getItem('mqdq-start-engine');
    if (!Array.isArray(oldTodos) && oldNote == null && oldEngine == null) return null;

    const d = defaultData();
    if (Array.isArray(oldTodos)) {
      d.todos = oldTodos
        .filter((x: any) => x && typeof x.t === 'string')
        .slice(0, 100)
        .map((x: any) => ({
          id: uid(), t: String(x.t).slice(0, 200), done: !!x.done,
          pri: 0, created: Date.now(),
        }));
    }
    if (typeof oldNote === 'string') d.note = oldNote.slice(0, 20000);
    if (typeof oldEngine === 'string' && oldEngine) d.engine = oldEngine;
    d.updated = Date.now();

    for (const k of ['mqdq-start-todos', 'mqdq-start-note', 'mqdq-start-engine']) {
      try { localStorage.removeItem(k); } catch { /* 忽略 */ }
    }
    return d;
  } catch {
    return null;
  }
}

export function loadData(): StartData {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return sanitize(JSON.parse(raw));
  } catch { /* 坏数据当首次 */ }
  const legacy = migrateLegacy();
  if (legacy) {
    saveData(legacy);
    return legacy;
  }
  return defaultData();
}

export function saveData(d: StartData): boolean {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(d));
    return true;
  } catch {
    return false; // 配额满 / 无痕禁存
  }
}

export function touch(d: StartData): void {
  d.updated = Date.now();
}

export function quickOf(d: StartData): Quick[] {
  return d.quickCustom && d.quick.length ? d.quick : DEFAULT_QUICK;
}

/* 导出：不含同步码与任何本机标识 */
export function exportPayload(d: StartData) {
  return {
    app: 'mqdq-start',
    v: 2,
    exportedAt: new Date().toISOString(),
    data: {
      todos: d.todos,
      note: d.note,
      quick: d.quick,
      quickCustom: d.quickCustom,
      widgets: d.widgets,
      wallpaper: d.wallpaper,
      engine: d.engine,
    },
  };
}

export function parseImport(text: string): StartData | null {
  try {
    const raw = JSON.parse(text);
    const data = raw?.app === 'mqdq-start' ? raw.data : raw?.data ?? raw;
    if (!data || typeof data !== 'object') return null;
    const d = sanitize({ ...data, updated: Date.now() });
    return d;
  } catch {
    return null;
  }
}
