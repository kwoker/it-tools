// 猜词游戏 · 逻辑自测（esbuild 打包 TS 逻辑层直接 node 跑，不引入测试框架）
// 两件套（站内游戏自测约定）：全流程随机模拟 + 不变量断言
// 运行前置：先跑 scripts/guessword-build.mjs 产出 public/data/guessword/*（本测试读产物）
// 用法：node scripts/test-guessword.mjs

import { build } from 'esbuild';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { flattenTargets, IDIOMS } from './guessword-wordlists.mjs';

const DATA_DIR = 'public/data/guessword';
if (!existsSync(join(DATA_DIR, 'vocab.json'))) {
  console.error('✗ 未找到数据产物，请先运行 node scripts/guessword-build.mjs');
  process.exit(1);
}

// —— 打包逻辑层到临时目录 ——
const dir = mkdtempSync(join(tmpdir(), 'guessword-test-'));
const entries = ['engine', 'progress', 'vectors', 'loader', 'rng', 'config', 'types'];
const mods = {};
for (const name of entries) {
  const out = join(dir, `${name}.mjs`);
  await build({
    entryPoints: [`src/games/guessword/${name}.ts`],
    outfile: out,
    bundle: true,
    format: 'esm',
    platform: 'neutral',
  });
  mods[name] = await import(pathToFileURL(out).href);
}
rmSync(dir, { recursive: true, force: true });

const { createEngine, newNormalGame, newIdiomGame, newDailyGame, guessWord, addSteps, revealAnswer, getHint, restoreRng, review, sortedGuesses, shareText } = mods.engine;
const { cosToPct, similarityPct, cosine, indexOfWord, topK } = mods.vectors;
const { loadProgress, recordGame, saveProgress } = mods.progress;
const { assembleVectors } = mods.loader;
const { Rng, beijingDate, dateSeed } = mods.rng;
const { CONFIG } = mods.config;

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('  ✗', msg); }
}

// —— 加载数据产物 ——
const DIM = 128;
const vocabVec = (() => {
  const words = JSON.parse(readFileSync(join(DATA_DIR, 'vocab.json'), 'utf8'));
  const bytes = new Uint8Array(readFileSync(join(DATA_DIR, 'vectors.bin')));
  return assembleVectors(words, bytes, DIM);
})();
const targets = JSON.parse(readFileSync(join(DATA_DIR, 'targets.json'), 'utf8'));
const idioms = JSON.parse(readFileSync(join(DATA_DIR, 'idioms.json'), 'utf8'));
// 目标词/成语都在主词库里，统一用主词库向量算相似度（与前端一致）
const targetVec = vocabVec;
const idiomVec = vocabVec;
const engine = createEngine(targets, idioms);

console.log(`词库 ${vocabVec.words.length} 词，目标池 ${targets.length}，成语池 ${idioms.length}`);

// ========== 1. 词库索引一致性 ==========
console.log('\n[1] 词库索引一致性');
assert(vocabVec.data.length === vocabVec.words.length * DIM, '主词库向量体积 = 词数 × 维度');
// 目标词/成语都在主词库里，用主词库向量（targetVec/idiomVec 即 vocabVec），无独立向量文件
assert(new Set(vocabVec.words).size === vocabVec.words.length, '主词库无重复词');
assert(targets.length >= 300, `目标词池 ≥ 300（实际 ${targets.length}）`);
assert(idioms.length >= 100, `成语池 ≥ 100（实际 ${idioms.length}，fastText 语料成语稀疏，100MB 头部命中约 147）`);
// 目标词/成语都必须在主词库里（保证用主词库猜也能算出百分比）
const vocabSet = new Set(vocabVec.words);
const missingTargets = targets.filter((w) => !vocabSet.has(w));
const missingIdioms = idioms.filter((w) => !vocabSet.has(w));
assert(missingTargets.length === 0, `所有目标词都在主词库（缺 ${missingTargets.length}）`);
assert(missingIdioms.length === 0, `所有成语都在主词库（缺 ${missingIdioms.length}）`);

// ========== 2. 相似度映射合法性（已知词对） ==========
console.log('\n[2] 相似度映射合法性');
const selfPct = similarityPct(vocabVec, '猫', '猫');
assert(Math.abs(selfPct - 100) < 0.01, `目标词自身 ≈100%（实际 ${selfPct}）`);
// 相似度对称
assert(Math.abs(similarityPct(targetVec, '猫', '狗') - similarityPct(targetVec, '狗', '猫')) < 1e-9, '相似度对称');
// 百分比范围 [0,100]
for (const w of ['太阳', '汽车', '钢琴', '医生']) {
  const p = similarityPct(vocabVec, '猫', w);
  assert(p >= 0 && p <= 100, `百分比在 [0,100]（猫/${w}=${p}）`);
}
// 词库外 → 0
assert(similarityPct(vocabVec, '不存在的词xyz', '猫') === 0, '词库外词返回 0');
// cosToPct 单调：cos 越大 pct 越大
let last = -1;
for (const c of [-0.5, -0.1, 0, 0.2, 0.5, 0.8, 1]) {
  const p = cosToPct(c);
  assert(p >= last, `cosToPct 单调不减（cos=${c}）`);
  last = p;
}

// ========== 3. 量化排序质量（区分度不变量：Top 邻居显著高于中位词） ==========
console.log('\n[3] 量化排序质量（区分度：语义近邻排到前面）');
// 不绑定具体同类词（fastText 关联强弱与直觉不一定一致，如「柠檬/菠萝」比「香蕉」更近「苹果」），
// 改验证真正的排序质量：探针词的 Top5 邻居 cos 应显著高于对全词库的中位 cos（说明降维量化后仍有区分度）
const probeForQuality = ['苹果', '太阳', '鱼', '手机', '医生'].map((w) => indexOfWord(vocabVec, w)).filter((i) => i >= 0);
for (const i of probeForQuality) {
  const ranked = vocabVec.words.map((_, j) => j).filter((j) => j !== i)
    .map((j) => ({ j, cos: cosine(vocabVec, i, j) }))
    .sort((a, b) => b.cos - a.cos);
  const top1 = ranked[0].cos;
  const top5min = ranked[4].cos;
  const median = ranked[Math.floor(ranked.length * 0.5)].cos;
  // 区分度：Top1 邻居 cos ≥ 中位 + 0.2，且 Top1 是显著的正相关
  assert(top1 >= median + 0.2, `${vocabVec.words[i]} Top1(${top1.toFixed(3)}) 显著高于中位(${median.toFixed(3)})`);
  assert(top1 > 0.4, `${vocabVec.words[i]} 有明显近邻（Top1 cos=${top1.toFixed(3)} > 0.4）`);
  assert(top5min > median, `${vocabVec.words[i]} Top5 都在中位之上`);
}

// ========== 4. 全流程随机模拟（多局/换词/加步/提示/成语/每日） ==========
console.log('\n[4] 全流程随机模拟');
// 内存存储
const mem = {};
const store = { get: (k) => mem[k] ?? null, set: (k, v) => { mem[k] = v; } };

// 4.1 普通模式：猜到猜中或步数耗尽
let rng = new Rng(12345);
let s = newNormalGame(engine, rng);
assert(s.steps === CONFIG.MAX_STEPS, '新局步数 = MAX_STEPS');
assert(!s.over, '新局未结束');
assert(targets.includes(s.target), '普通局目标词在目标池内');

let guard = 0;
while (!s.over && guard++ < 100) {
  // 每次随机从词库挑一个词猜
  const w = vocabVec.words[rng.int(vocabVec.words.length)];
  const ev = guessWord(s, w, vocabVec);
  assert(s.steps >= 0, '步数非负');
  assert(ev.record.pct >= 0 && ev.record.pct <= 100, '猜测百分比合法');
  // 列表降序不变量
  const sorted = sortedGuesses(s);
  for (let i = 1; i < sorted.length; i++) {
    assert(sorted[i - 1].pct >= sorted[i].pct, '猜测列表降序');
  }
}
assert(s.over, '普通局最终结束');
assert(['win', 'exhausted'].includes(s.endReason), `结束原因合法（${s.endReason}）`);

// 4.2 猜目标词必中（pct=100 → win）
s = newNormalGame(engine, new Rng(999));
const hitEv = guessWord(s, s.target, vocabVec);
assert(hitEv.hit && hitEv.over && s.endReason === 'win', '猜中目标词立即结束 win');
assert(hitEv.record.pct === 100, '猜中目标词 pct=100');

// 4.3 词库外词：pct=0 但消耗步数
s = newNormalGame(engine, new Rng(1));
const before = s.steps;
const unk = guessWord(s, '不存在的词xyz', vocabVec);
assert(unk.record.pct === 0, '词库外词 pct=0');
assert(s.steps === before - 1, '词库外词消耗 1 步');
assert(s.guesses.length === 1, '猜测已记录');

// 4.4 加步数：+10，步数耗尽后可复活
s = newNormalGame(engine, new Rng(2));
while (!s.over) guessWord(s, vocabVec.words[new Rng(s.rngPos).int(vocabVec.words.length)], vocabVec);
if (s.endReason === 'exhausted') {
  assert(s.steps === 0, '耗尽时步数 0');
  addSteps(s);
  assert(s.steps === CONFIG.ADD_STEPS, `加步后 = ${CONFIG.ADD_STEPS}`);
  assert(!s.over && s.endReason === '', '加步后复活可继续猜');
  const ev = guessWord(s, vocabVec.words[0], vocabVec);
  assert(!ev.over || s.endReason !== 'exhausted' || s.steps >= 0, '复活后继续猜测正常');
}

// 4.5 提示：3 次上限
s = newNormalGame(engine, new Rng(3));
rng = restoreRng(s);
const hints = [];
for (let i = 0; i < 5; i++) {
  const h = getHint(s, vocabVec, rng, engine);
  hints.push(h);
}
assert(hints[0] && hints[1] && hints[2], '前 3 次提示有内容');
assert(hints[3] === null && hints[4] === null, '超过 3 次提示返回 null');
assert(s.hintsUsed === 3, '提示计数 = 3');
for (const h of hints.slice(0, 3)) {
  assert(typeof h.text === 'string' && h.text.length > 0, `提示文本非空（${h.kind}）`);
}

// 4.6 看答案：揭晓 + 结束 reveal
s = newNormalGame(engine, new Rng(4));
const ans = revealAnswer(s);
assert(ans === s.target, '看答案返回目标词');
assert(s.over && s.endReason === 'reveal', '看答案结束 reveal');
// 结束后再猜无效
const afterReveal = guessWord(s, vocabVec.words[0], vocabVec);
assert(afterReveal.over, '结束后猜测不再推进');

// 4.7 成语模式：目标词限定成语池
for (let i = 0; i < 20; i++) {
  const is = newIdiomGame(engine, new Rng(1000 + i));
  assert(idioms.includes(is.target), `成语局目标词在成语池（${is.target}）`);
  assert(is.mode === 'idiom', '成语局 mode=idiom');
}
// 成语局用成语向量猜
const is2 = newIdiomGame(engine, new Rng(2000));
const iHit = guessWord(is2, is2.target, idiomVec);
assert(iHit.hit && is2.endReason === 'win', '成语局猜中目标成语 win');

// 4.8 每日一词：同日期确定性 + 跨日期不同（大概率）
const d1 = '2026-12-10', d2 = '2026-12-11';
const dayA1 = newDailyGame(engine, d1), dayA2 = newDailyGame(engine, d1);
assert(dayA1.target === dayA2.target, '同日期每日词相同');
assert(dayA1.mode === 'daily' && dayA1.day === d1, '每日局 mode/day 正确');
const dayB = newDailyGame(engine, d2);
// 连续 30 天至少有多个不同词（避免恒定）
const days = Array.from({ length: 30 }, (_, i) => {
  const d = new Date(2026, 11, 1 + i);
  return engine.dailyTarget(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
});
const uniqDays = new Set(days);
assert(uniqDays.size >= 20, `30 天每日词多数不同（${uniqDays.size} 种）`);
// 每日种子确定性：dateSeed 同日期同种子
assert(dateSeed(d1) === dateSeed(d1), '日期种子确定性');

// 4.9 复盘：最近 10 词
s = newNormalGame(engine, new Rng(5));
revealAnswer(s);
const rv = review(vocabVec, s.target);
assert(rv.length === Math.min(CONFIG.REVIEW_TOP_N, vocabVec.words.length - 1), `复盘返回 ${CONFIG.REVIEW_TOP_N} 词`);
for (let i = 1; i < rv.length; i++) assert(rv[i - 1].cos >= rv[i].cos, '复盘按相似度降序');
assert(!rv.some((r) => r.word === s.target), '复盘不含目标词自身');

// 4.10 战绩图文本
const share = shareText(s, d1);
assert(share.includes('我要做高手'), '战绩图含标题');
assert(typeof share === 'string' && share.length > 0, '战绩图文本非空');

// ========== 5. 进度留存（每日战绩/连胜） ==========
console.log('\n[5] 进度留存');
let prog = loadProgress(store);
assert(prog.totalGames === 0 && prog.dailyStreak === 0, '初始进度清零');
// 模拟连续 3 天每日猜中
for (let i = 0; i < 3; i++) {
  const d = `2026-12-0${i + 1}`;
  const ds = newDailyGame(engine, d);
  while (!ds.over) guessWord(ds, ds.target, vocabVec); // 直接猜目标词=赢
  prog = recordGame(prog, ds);
}
assert(prog.totalWins === 3, `累计猜中 3（实际 ${prog.totalWins}）`);
assert(prog.dailyStreak === 3, `连胜 3（实际 ${prog.dailyStreak}）`);
// 同日重玩不重复加连胜
const sameDay = newDailyGame(engine, '2026-12-03');
while (!sameDay.over) guessWord(sameDay, sameDay.target, vocabVec);
prog = recordGame(prog, sameDay);
assert(prog.dailyStreak === 3, `同日重玩连胜不变（${prog.dailyStreak}）`);
// 某天看答案/失败清零连胜
const fail = newDailyGame(engine, '2026-12-04');
revealAnswer(fail);
prog = recordGame(prog, fail);
assert(prog.dailyStreak === 0, '看答案清零连胜');
// 存取对称
saveProgress(store, prog);
assert(JSON.stringify(loadProgress(store)) === JSON.stringify(prog), '进度存取对称');

// ========== 6. 状态可序列化续玩 ==========
console.log('\n[6] 状态可序列化');
s = newNormalGame(engine, new Rng(777));
guessWord(s, vocabVec.words[0], vocabVec);
guessWord(s, vocabVec.words[1], vocabVec);
const snap = JSON.stringify(s);
const restored = JSON.parse(snap);
assert(restored.target === s.target && restored.guesses.length === 2, '状态序列化还原');
// 恢复随机流后继续取数一致
const r1 = restoreRng(JSON.parse(snap));
const r2 = restoreRng(JSON.parse(snap));
assert(r1.next() === r2.next(), '恢复的随机流可复现');

// ========== 汇总 ==========
console.log('\n' + (failed === 0 ? '✓ 全部断言通过' : `✗ ${failed} 项断言失败`));
process.exit(failed === 0 ? 0 : 1);
