/* 同步码方案：码只在浏览器里，服务器只存「码的哈希」和密文。
   - id = SHA-256(规范化码) 前 32 位十六进制，用来定位 KV 记录
   - 密钥 = PBKDF2(码, salt="mqdq-sync-v1:"+id)，AES-GCM 加密整份数据
   - 服务器拿到的只是随机串，看不到待办、便签和壁纸 */

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford Base32，去掉 I L O U
const SYNC_KEY = 'mqdq-start-sync';

export type SyncMeta = { code: string; baseUpdated: number };
export type RemoteRec = { updated: number; enc: string };

export function normalizeCode(input: string): string {
  return String(input ?? '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/I/g, '1')
    .replace(/L/g, '1')
    .replace(/O/g, '0');
}

export function formatCode(code: string): string {
  return (code.match(/.{1,4}/g) ?? []).join('-');
}

export function newCode(): string {
  const buf = new Uint8Array(16);
  crypto.getRandomValues(buf);
  let out = '';
  for (const b of buf) out += ALPHABET[b % 32];
  return out;
}

export function loadSyncMeta(): SyncMeta | null {
  try {
    const raw = JSON.parse(localStorage.getItem(SYNC_KEY) ?? 'null');
    const code = normalizeCode(raw?.code);
    if (code.length !== 16) return null;
    return { code, baseUpdated: Number(raw.baseUpdated) || 0 };
  } catch {
    return null;
  }
}

export function saveSyncMeta(meta: SyncMeta | null): void {
  try {
    if (meta) localStorage.setItem(SYNC_KEY, JSON.stringify(meta));
    else localStorage.removeItem(SYNC_KEY);
  } catch { /* 忽略 */ }
}

/* 本机测试：astro dev 在 :4321，wrangler dev 在 :8787；也可用 localStorage 覆盖 */
export function apiBase(): string {
  try {
    const override = localStorage.getItem('mqdq-sync-api');
    if (override) return override.replace(/\/+$/, '');
  } catch { /* 忽略 */ }
  const h = location.hostname;
  if (h === 'localhost' || h === '127.0.0.1') return 'http://localhost:8787';
  if (h === 'it-cf.kwoker.com' || h.endsWith('.workers.dev')) return '';
  return 'https://it-cf.kwoker.com';
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromB64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function deriveId(code: string): Promise<string> {
  return (await sha256Hex(normalizeCode(code))).slice(0, 32);
}

async function deriveKey(code: string, id: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(normalizeCode(code)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode('mqdq-sync-v1:' + id), iterations: 150000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptPayload(code: string, payload: unknown): Promise<{ id: string; enc: string }> {
  const id = await deriveId(code);
  const key = await deriveKey(code, id);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(payload)));
  return { id, enc: b64(iv) + '.' + b64(ct) };
}

export async function decryptPayload(code: string, id: string, packed: string): Promise<any> {
  const [ivB64, ctB64] = String(packed ?? '').split('.');
  if (!ivB64 || !ctB64) throw new Error('数据格式不对');
  const key = await deriveKey(code, id);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(ivB64) }, key, fromB64(ctB64));
    return JSON.parse(dec.decode(plain));
  } catch {
    throw new Error('同步码不对，或云端数据已损坏');
  }
}

export async function getRemote(id: string): Promise<RemoteRec | null> {
  const r = await fetch(`${apiBase()}/api/sync?id=${encodeURIComponent(id)}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('云端读取失败（' + r.status + '）');
  return await r.json();
}

export type PutResult = { ok: true; updated: number } | { ok: false; conflict: true; updated: number };

export async function putRemote(id: string, encStr: string, updated: number, baseUpdated: number): Promise<PutResult> {
  const r = await fetch(`${apiBase()}/api/sync`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id, enc: encStr, updated, baseUpdated }),
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 409) {
    const j = await r.json().catch(() => ({}));
    return { ok: false, conflict: true, updated: Number(j.updated) || 0 };
  }
  if (!r.ok) throw new Error('云端保存失败（' + r.status + '）');
  const j = await r.json();
  return { ok: true, updated: Number(j.updated) || updated };
}
