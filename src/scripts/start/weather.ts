/* 天气：open-meteo 免费接口，无需 key。定位走浏览器（用户点按钮才请求），
   城市搜索走 open-meteo geocoding。结果本地缓存 30 分钟，断网时还能显示上一次。 */

export type Weather = {
  temp: number;
  feels: number;
  humidity: number;
  wind: number;
  code: number;
  todayMin: number;
  todayMax: number;
  todayPop: number;
  tomorrowMin: number;
  tomorrowMax: number;
  tomorrowPop: number;
  tomorrowCode: number;
  at: number;
};

const CACHE_KEY = 'mqdq-start-wx';

type WxInfo = { icon: string; text: string };

const WX: Record<number, WxInfo> = {
  0: { icon: '☀️', text: '晴' },
  1: { icon: '🌤', text: '晴间多云' },
  2: { icon: '⛅', text: '多云' },
  3: { icon: '☁️', text: '阴' },
  45: { icon: '🌫', text: '雾' },
  48: { icon: '🌫', text: '雾凇' },
  51: { icon: '🌦', text: '小毛毛雨' },
  53: { icon: '🌦', text: '毛毛雨' },
  55: { icon: '🌧', text: '大毛毛雨' },
  56: { icon: '🌧', text: '冻毛毛雨' },
  57: { icon: '🌧', text: '冻毛毛雨' },
  61: { icon: '🌦', text: '小雨' },
  63: { icon: '🌧', text: '中雨' },
  65: { icon: '🌧', text: '大雨' },
  66: { icon: '🌧', text: '冻雨' },
  67: { icon: '🌧', text: '冻雨' },
  71: { icon: '🌨', text: '小雪' },
  73: { icon: '🌨', text: '中雪' },
  75: { icon: '❄️', text: '大雪' },
  77: { icon: '🌨', text: '米雪' },
  80: { icon: '🌦', text: '阵雨' },
  81: { icon: '🌧', text: '强阵雨' },
  82: { icon: '⛈', text: '暴雨' },
  85: { icon: '🌨', text: '阵雪' },
  86: { icon: '❄️', text: '强阵雪' },
  95: { icon: '⛈', text: '雷雨' },
  96: { icon: '⛈', text: '雷雨冰雹' },
  99: { icon: '⛈', text: '强雷雨冰雹' },
};

export function wxInfo(code: number): WxInfo {
  return WX[code] ?? { icon: '🌡', text: '未知' };
}

export function weatherTip(w: Weather): string {
  if (w.todayPop >= 60) return '降水概率高，出门带伞，别赌运气。';
  if (w.todayPop >= 35) return '可能有雨，伞塞包里不亏。';
  if (w.todayMax - w.todayMin >= 11) return '昼夜温差大，外套别急着脱。';
  if (w.todayMax >= 33) return '挺热，多喝水，适合摸鱼。';
  if (w.todayMax <= 3) return '冷，裹紧点再出门。';
  if (w.code >= 71 && w.code <= 86) return '有雪，路滑，慢点走。';
  if (w.wind >= 30) return '风有点大，发型自求多福。';
  if (w.code <= 1) return '天气不错，适合把待办清一清。';
  return '平平无奇的一天，认真摸鱼。';
}

export function loadWeatherCache(key: string): Weather | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    if (c && c.key === key && Date.now() - c.data.at < 30 * 60_000) return c.data as Weather;
  } catch { /* 忽略 */ }
  return null;
}

export function loadStaleWeather(key: string): Weather | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    if (c && c.key === key && c.data?.at) return c.data as Weather;
  } catch { /* 忽略 */ }
  return null;
}

export async function fetchWeather(lat: number, lon: number, key: string): Promise<Weather> {
  const q = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',
    timezone: 'auto',
    forecast_days: '2',
  });
  const r = await fetch('https://api.open-meteo.com/v1/forecast?' + q.toString(), {
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error('天气接口 ' + r.status);
  const j = await r.json();
  const cur = j.current ?? {};
  const daily = j.daily ?? {};
  const w: Weather = {
    temp: Math.round(Number(cur.temperature_2m) || 0),
    feels: Math.round(Number(cur.apparent_temperature) || 0),
    humidity: Math.round(Number(cur.relative_humidity_2m) || 0),
    wind: Math.round(Number(cur.wind_speed_10m) || 0),
    code: Number(cur.weather_code) || 0,
    todayMin: Math.round(Number(daily.temperature_2m_min?.[0]) || 0),
    todayMax: Math.round(Number(daily.temperature_2m_max?.[0]) || 0),
    todayPop: Math.round(Number(daily.precipitation_probability_max?.[0]) || 0),
    tomorrowMin: Math.round(Number(daily.temperature_2m_min?.[1]) || 0),
    tomorrowMax: Math.round(Number(daily.temperature_2m_max?.[1]) || 0),
    tomorrowPop: Math.round(Number(daily.precipitation_probability_max?.[1]) || 0),
    tomorrowCode: Number(daily.weather_code?.[1]) || 0,
    at: Date.now(),
  };
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ key, data: w })); } catch { /* 忽略 */ }
  return w;
}

export type CityHit = { name: string; lat: number; lon: number; admin?: string };

export async function searchCity(name: string): Promise<CityHit[]> {
  const q = new URLSearchParams({ name, count: '6', language: 'zh', format: 'json' });
  const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + q.toString(), {
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error('城市搜索失败');
  const j = await r.json();
  return (j.results ?? []).map((x: any) => ({
    name: String(x.name ?? ''),
    lat: Number(x.latitude),
    lon: Number(x.longitude),
    admin: [x.admin1, x.country].filter(Boolean).join(' · '),
  })).filter((x: CityHit) => Number.isFinite(x.lat) && Number.isFinite(x.lon));
}
