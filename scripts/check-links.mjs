#!/usr/bin/env node
/**
 * 死链巡检：检测 src/data/tools.ts 中全部收录链接的存活状态。
 * - HEAD 优先（省流量），405/403/501 时降级 GET；
 * - 403/429 视为「反爬嫌疑」而非死链（很多站挡自动化请求）；
 * - 结果合并进 src/data/link-status.json（保留上次 ok 的时间戳）。
 * 用法：node scripts/check-links.mjs   （GitHub Actions 每周一自动跑）
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const SRC = new URL('../src/data/tools.ts', import.meta.url);
const OUT = new URL('../src/data/link-status.json', import.meta.url);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
const TIMEOUT = 15000;

const src = readFileSync(SRC, 'utf8');
const urls = [...new Set([...src.matchAll(/url:\s*'([^']+)'/g)].map((m) => m[1]))];
console.log(`共 ${urls.length} 个收录链接待检测\n`);

const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
const now = new Date().toISOString().slice(0, 10);
const result = {};
const dead = [];
const warn = [];

async function probe(url) {
  const attempt = async (method) => {
    const res = await fetch(url, {
      method,
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT),
      headers: { 'User-Agent': UA, Accept: 'text/html,*/*' },
    });
    return res.status;
  };
  let code;
  try {
    code = await attempt('HEAD');
    if ([403, 405, 429, 501].includes(code)) code = await attempt('GET');
  } catch (err) {
    if (prev[url]?.s === 'ok') {
      // 上次还活着：大概率是本次网络抖动，保留旧状态不动
      result[url] = { ...prev[url], note: '本次检测超时，保留上次结果' };
      return;
    }
    result[url] = { s: 'dead', code: 0, at: now };
    dead.push([url, '网络不可达/超时']);
    return;
  }
  if (code < 400) {
    result[url] = { s: 'ok', code, at: now };
  } else if (code === 403 || code === 429) {
    result[url] = { s: 'warn', code, at: now };
    warn.push([url, `HTTP ${code}（疑似反爬，人工复核）`]);
  } else {
    result[url] = { s: 'dead', code, at: now };
    dead.push([url, `HTTP ${code}`]);
  }
}

const CONC = 8;
let i = 0;
await Promise.all(
  Array.from({ length: CONC }, async () => {
    while (i < urls.length) {
      const url = urls[i++];
      process.stdout.write(`检查 ${url} …`);
      await probe(url);
      const st = result[url].s;
      console.log(` ${st === 'ok' ? '✅' : st === 'warn' ? '⚠️ ' : '❌'} ${result[url].code ?? ''}`);
    }
  })
);

writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n', 'utf8');

console.log(`\n结果：${urls.length - dead.length - warn.length} 正常 / ${warn.length} 待人工复核 / ${dead.length} 死链`);
if (dead.length) {
  console.log('\n死链清单：');
  dead.forEach(([u, why]) => console.log(`  ❌ ${u} — ${why}`));
}
if (warn.length) {
  console.log('\n待人工复核：');
  warn.forEach(([u, why]) => console.log(`  ⚠️  ${u} — ${why}`));
}
