import { DurableObject } from 'cloudflare:workers';

const ORIGINS = new Set([
  'https://it.kwoker.com',
  'https://it-cf.kwoker.com',
  'https://it-tools.xiangbiaoguo.workers.dev',
]);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

export async function routeMuyu(request, env, url) {
  const origin = request.headers.get('Origin');
  const localOrigin = origin && LOCAL_HOSTS.has(url.hostname)
    && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin);
  const allowedOrigin = ORIGINS.has(origin) || localOrigin;
  const upgrade = request.headers.get('Upgrade')?.toLowerCase() === 'websocket';
  const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
  if (allowedOrigin) headers.set('Access-Control-Allow-Origin', origin);

  if ((origin && !allowedOrigin) || ((upgrade || request.method === 'POST') && !allowedOrigin)) {
    return Response.json({ error: 'origin-not-allowed' }, { status: 403, headers });
  }
  if (request.method === 'OPTIONS') {
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== 'GET' && request.method !== 'POST') {
    headers.set('Allow', 'GET, POST, OPTIONS');
    return Response.json({ error: 'method-not-allowed' }, { status: 405, headers });
  }
  if (upgrade || request.method === 'POST') {
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
    const { success } = await env.MUYU_RATE.limit({ key: `${upgrade ? 'connect' : 'tap'}:${ip}` });
    if (!success) return Response.json({ error: 'rate-limited' }, { status: 429, headers });
  }

  const counter = env.MUYU_COUNTER.getByName('site-wide');
  if (upgrade) return counter.fetch(request);
  const total = request.method === 'POST' ? await counter.tap() : await counter.getTotal();
  return Response.json({ total }, { headers });
}

export class MuyuCounter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS counter (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      total INTEGER NOT NULL
    )`);
  }

  getTotal() {
    return this.sql.exec('SELECT total FROM counter WHERE id = 1').toArray()[0]?.total ?? 0;
  }

  tap() {
    const { total } = this.sql.exec(`INSERT INTO counter (id, total) VALUES (1, 1)
      ON CONFLICT (id) DO UPDATE SET total = total + 1 RETURNING total`).one();
    // 先持久化再通知在线页面。并发通知的先后由客户端按递增值处理。
    const sockets = this.ctx.getWebSockets();
    if (sockets.length) {
      this.ctx.waitUntil(this.ctx.storage.sync().then(() => {
        const message = JSON.stringify({ total });
        for (const socket of sockets) {
          try { socket.send(message); } catch { /* 客户端刚断开 */ }
        }
      }));
    }
    return total;
  }

  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({ total: this.getTotal() }));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket) {
    socket.close(1008, 'Read-only stream');
  }
}
