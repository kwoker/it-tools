// 猜词游戏 · 数据管线第一步：下载 fastText 中文词向量高频头部，筛出合格中文词（不进仓库）
// 直链：https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/cc.zh.300.vec.gz（完整 1.36GB）
// 策略：词表按词频降序。目标词（高频常用词）集中前段；成语词频偏低、散落更后，
// 所以 Range 下一个足够大的头部（HEAD_BYTES，默认 100MB ≈ 15 万行），把里面所有
// 「多字纯中文且非不雅」的词全留下（= 候选词库 + 命中的目标词/成语），其余（英文/单字/不雅/数字）跳过。
// 成语覆盖率随头部大小提升，构建脚本会报告实际命中数（不足则调大 HEAD_BYTES 重跑）。
// 用法：node scripts/guessword-download.mjs
// 产物：/tmp/guessword/cc.zh.300.vec.head（首行「词数 维度」，之后每行一个合格词 + 300 维向量）

import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { flattenTargets, IDIOMS, BAD_WORDS } from './guessword-wordlists.mjs';

const URL = 'https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/cc.zh.300.vec.gz';
const DIR = '/tmp/guessword';
const HEAD_BYTES = 100 * 1024 * 1024; // 下载 gzip 前 100MB
const GZ = join(DIR, 'head.gz');
const RAW = join(DIR, 'head.vec.raw');
const OUT = join(DIR, 'cc.zh.300.vec.head');

const badSet = new Set(BAD_WORDS);
const isChinese = (w) => /^[一-龥]+$/.test(w); // 纯中文（含单字——'猫''狗''花'都是合法目标词）
const keep = (w) => isChinese(w) && !badSet.has(w);
const wanted = new Set([...flattenTargets(), ...IDIOMS].filter(keep)); // 指定词，用于报告覆盖率

mkdirSync(DIR, { recursive: true });

/** 已有产物且覆盖够就跳过（按命中的指定词数判断，不是文件大小） */
if (existsSync(OUT)) {
  const lines = readFileSync(OUT, 'utf8').split('\n').slice(1);
  const wordsIn = new Set(lines.map((l) => l.slice(0, l.indexOf(' '))).filter(Boolean));
  const hit = [...wanted].filter((w) => wordsIn.has(w)).length;
  if (lines.length > 50000 && hit >= wanted.size * 0.9) {
    console.log(`词向量头部已存在且覆盖充分：${OUT}（${lines.length} 词，指定词命中 ${hit}/${wanted.size}）`);
    process.exit(0);
  }
  console.log(`已有产物覆盖不足（命中 ${hit}/${wanted.size}），重新下载`);
}

console.log(`下载 gzip 头部 ${HEAD_BYTES / 1024 / 1024}MB：`, URL);
const res = await fetch(URL, { headers: { Range: `bytes=0-${HEAD_BYTES - 1}` } });
if (res.status !== 206 && res.status !== 200) throw new Error(`下载失败 HTTP ${res.status}`);
console.log('HTTP', res.status, '取到', ((Number(res.headers.get('content-length')) || 0) / 1024 / 1024).toFixed(1), 'MB');

// Range 下载 gzip 头部（完整文件是 gzip，截断后 gunzip 仍能解出前段）
const out = createWriteStream(GZ);
await pipeline(Readable.fromWeb(res.body), out);

// 截断 gzip 用系统 gunzip -c 解（Node createGunzip 不接受截断流），末行可能不完整
try {
  execSync(`gunzip -c "${GZ}" > "${RAW}"`, { stdio: 'pipe' });
} catch { /* 截断文件 gunzip 退出码非零但已解压部分完整，忽略 */ }

// 逐行筛：只保留多字纯中文且非不雅的词，写出干净产物
const src = readFileSync(RAW, 'utf8');
const lines = src.split('\n');
const dst = createWriteStream(OUT);
const header = lines[0]; // 首行「词数 维度」
let kept = 0;
const foundWanted = new Set();
const body = [];
for (let i = 1; i < lines.length; i++) {
  const line = lines[i];
  if (!line) continue;
  const sp = line.indexOf(' ');
  if (sp < 0) continue;
  const word = line.slice(0, sp);
  if (!keep(word)) continue;
  const nums = line.slice(sp + 1).trim().split(' ');
  if (nums.length !== 300) continue; // 截断末行跳过
  body.push(line);
  if (wanted.has(word)) foundWanted.add(word);
  kept++;
}
dst.write(`${header}\n`);
for (const l of body) dst.write(l + '\n');
await new Promise((resolve) => dst.end(resolve)); // 等写完再 stat
rmSync(RAW, { force: true });

console.log(`筛出 ${kept} 个合格中文词（原 ${lines.length - 1} 行）`);
console.log(`指定词命中 ${foundWanted.size}/${wanted.size}（目标词 + 成语，覆盖不足则调大 HEAD_BYTES）`);
console.log(`产物：${OUT}（${(statSync(OUT).size / 1024 / 1024).toFixed(1)} MB）`);
