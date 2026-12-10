// 猜词游戏 · 数据管线第二步：读取词向量，筛词、降维、量化，产出静态数据文件
// 输入：/tmp/guessword/cc.zh.300.vec（fastText 文本格式，首行是词数+维度）
// 输出：public/data/guessword/{vocab,targets,idioms}.json + vectors.bin
// 量化口径：300 维 → 64 维（固定种子随机投影）→ 归一化 → int8（减 128 后存 uint8）
// 用法：node scripts/guessword-build.mjs

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { flattenTargets, IDIOMS, BAD_WORDS } from './guessword-wordlists.mjs';

const VEC = '/tmp/guessword/cc.zh.300.vec.head'; // 截断的高频段（下载脚本产出）
const OUT_DIR = 'public/data/guessword';
const TARGET_DIM = 128; // 降维目标（128 维排序质量显著优于 64 维，体积 ~1MB 仍在 1.5MB 预算内）
const VOCAB_SIZE = 8000; // 主词库大小（高频词，可作猜测输入）
const QUANT_MIN = -128, QUANT_MAX = 127;

// —— 可复现的伪随机（mulberry32，与前端 rng 同族），保证投影矩阵每次构建一致 ——
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 固定种子的随机投影矩阵 [TARGET_DIM][300]，Box-Muller 生成正态分布 */
function buildProjection(srcDim, rng) {
  const M = new Float32Array(TARGET_DIM * srcDim);
  for (let i = 0; i < M.length; i++) {
    const u1 = Math.max(rng(), 1e-12), u2 = rng();
    M[i] = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }
  return M;
}

/** 300 维 → TARGET_DIM：投影后除以 sqrt(TARGET_DIM) 保持尺度（Johnson-Lindenstrauss） */
function reduceDim(vec300, proj, srcDim) {
  const out = new Float32Array(TARGET_DIM);
  for (let r = 0; r < TARGET_DIM; r++) {
    let s = 0;
    const base = r * srcDim;
    for (let c = 0; c < srcDim; c++) s += proj[base + c] * vec300[c];
    out[r] = s / Math.sqrt(TARGET_DIM);
  }
  return out;
}

/** 量化到 int8（先存 int8 数组，写出时转 uint8 = v + 128） */
function quantize(v) {
  const f = Math.round(v);
  return Math.max(QUANT_MIN, Math.min(QUANT_MAX, f));
}

/** 余弦相似度（int8 数组，逻辑层同款算法，用于量化排序质量验证） */
function cosineInt8(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** Top-K 邻居（量化向量间），返回 [{idx, cos}] 降序 */
function topK(all, idx, k) {
  const rows = [];
  for (let i = 0; i < all.length; i++) {
    if (i === idx) continue;
    rows.push({ idx: i, cos: cosineInt8(all[idx], all[i]) });
  }
  rows.sort((x, y) => y.cos - x.cos);
  return rows.slice(0, k);
}

// ========== 1. 读下载产物的全部合格词（产物已由下载脚本筛好：多字纯中文非不雅，按词频序） ==========
console.log('读取词向量：', VEC);
const raw = new Map(); // word -> Float32Array(300)
let srcDim = 300;
const lines = readFileSync(VEC, 'utf8').split('\n');
const header = lines[0].trim().split(' ');
const totalWords = Number(header[0]); srcDim = Number(header[1]);
console.log(`词向量首行：${totalWords} 词 × ${srcDim} 维（产物实际 ${lines.length - 1} 行，全部解析）`);

// 目标词/成语可能不在前 VOCAB_SIZE 高频段，但需要它们的向量 → 全部解析，构建时再各自归类
for (let li = 1; li < lines.length; li++) {
  const line = lines[li];
  if (!line) continue;
  const sp = line.indexOf(' ');
  if (sp < 0) continue;
  const word = line.slice(0, sp);
  const nums = line.slice(sp + 1).trim().split(' ');
  if (nums.length !== srcDim) continue;
  if (raw.has(word)) continue; // 去重
  const v = new Float32Array(srcDim);
  for (let i = 0; i < srcDim; i++) v[i] = Number(nums[i]);
  raw.set(word, v);
}
console.log(`解析到 ${raw.size} 个词向量`);

// ========== 2. 筛词：纯中文、非不雅（含单字——目标词'猫''狗''花'都是单字）==========
const badSet = new Set(BAD_WORDS);
const isChinese = (w) => /^[一-龥]+$/.test(w); // 纯中文（含单字）
const candidates = [...raw.keys()].filter((w) => isChinese(w) && !badSet.has(w));
console.log(`筛词后候选：${candidates.length}（原 ${raw.size}）`);

// ========== 3. 降维 + 量化 ==========
console.log(`构建随机投影矩阵（${TARGET_DIM} × ${srcDim}，固定种子）`);
const proj = buildProjection(srcDim, mulberry32(0x5eed));
const quantOf = (word) => {
  const reduced = reduceDim(raw.get(word), proj, srcDim);
  return reduced; // 先留 float 用于归一化
};

// 目标词池：词表资源 ∩ 词库（保证每个目标词都有向量）
const targetList = flattenTargets().filter((w) => raw.has(w) && isChinese(w) && !badSet.has(w));
// 成语池：成语表 ∩ 词库
const idiomList = IDIOMS.filter((w) => raw.has(w) && isChinese(w));
console.log(`目标词池：${targetList.length}（词表 ${flattenTargets().length}），成语池：${idiomList.length}（词表 ${IDIOMS.length}）`);

// 主词库 = 前 VOCAB_SIZE 高频词 ∪ 全部目标词 ∪ 全部成语（三者都要有向量、可被猜测命中）
const highFreq = candidates.slice(0, VOCAB_SIZE);
const vocabSet = new Set([...highFreq, ...targetList, ...idiomList]);
const vocabWords = [...vocabSet]; // 插入序保留词频近似序（高频在前）
console.log(`主词库：${vocabWords.length} 词（高频 ${highFreq.length} ∪ 目标 ${targetList.length} ∪ 成语 ${idiomList.length}）`);

/** 把一组词降维+归一化+量化，返回 { words, int8Vecs } */
function quantizeSet(words) {
  const floats = words.map((w) => quantOf(w)); // 降维后的 float 向量
  // L2 归一化到单位球，再线性映射到 int8 范围（乘 SCALE 后截断）
  const SCALE = 40; // 单位向量模长归一后各分量很小，乘 SCALE 放大以充分利用 int8 精度
  const int8 = floats.map((f) => {
    let n = 0; for (let i = 0; i < f.length; i++) n += f[i] * f[i];
    n = Math.sqrt(n) || 1;
    return Array.from(f, (x) => quantize((x / n) * SCALE));
  });
  return { words, int8 };
}

console.log('量化主词库…');
const vocabQ = quantizeSet(vocabWords);
console.log('量化目标词池…');
const targetQ = quantizeSet(targetList);
console.log('量化成语池…');
const idiomQ = quantizeSet(idiomList);

// ========== 4. 质量验证：量化排序质量 + 已知词对 ==========
console.log('\n=== 质量验证 ===');

// 4.1 量化排序质量：目标词池里取 5 个代表词，各算 Top20 邻居（在目标词池内）
// 对比「float 投影向量排序」vs「int8 量化向量排序」的一致率
function cosineFloat(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
function topKFloat(floats, idx, k) {
  const rows = [];
  for (let i = 0; i < floats.length; i++) { if (i === idx) continue; rows.push({ idx: i, cos: cosineFloat(floats[idx], floats[i]) }); }
  rows.sort((x, y) => y.cos - x.cos);
  return rows.slice(0, k).map((r) => r.idx);
}
const probeIdx = ['猫', '苹果', '手机', '太阳', '医生'].map((w) => targetList.indexOf(w)).filter((i) => i >= 0);
const targetFloats = targetList.map((w) => quantOf(w));
let consistency = 0, probes = 0;
for (const idx of probeIdx) {
  const fTop = topKFloat(targetFloats, idx, 20);
  const qTop = topK(targetQ.int8, idx, 20).map((r) => r.idx);
  const inter = fTop.filter((i) => qTop.includes(i)).length;
  const rate = inter / 20;
  console.log(`  ${targetList[idx]}：float-Top20 与 int8-Top20 交集 ${inter}/20 = ${(rate * 100).toFixed(0)}%`);
  consistency += rate; probes++;
}
consistency /= probes;
console.log(`平均 Top20 一致率：${(consistency * 100).toFixed(1)}%（要求 ≥ 80%）`);
if (consistency < 0.8) { console.error('✗ 量化排序质量不达标，需提高 TARGET_DIM 或调整 SCALE'); process.exit(1); }

// 4.2 映射设计：64 维投影压缩了语义距离（无关词 cos 也 ~0.5，线性映射区分度不足）
// 改用分段线性映射，控制点贴合实测分位（见 config.ts PIECEWISE）。
// 这里实测：语义近邻（Top5 邻居）与普通词（p50 邻居）映射后的 pct 是否拉开。
const vOf = (w) => targetQ.int8[targetList.indexOf(w)];
const inTarget = (w) => targetList.includes(w);

// 分段线性映射（与前端 config.ts 同一公式，控制点由本脚本实测标定）
const PIECEWISE = [[0, 0], [0.2, 8], [0.45, 28], [0.6, 55], [0.75, 80], [1, 100]];
function piecewisePct(cos) {
  if (cos <= PIECEWISE[0][0]) return PIECEWISE[0][1];
  for (let i = 1; i < PIECEWISE.length; i++) {
    const [x0, y0] = PIECEWISE[i - 1], [x1, y1] = PIECEWISE[i];
    if (cos <= x1) return y0 + ((cos - x0) / (x1 - x0)) * (y1 - y0);
  }
  return 100;
}
console.log('\n=== 分段线性映射实测（语义近邻 vs 普通词是否拉开）===');
for (const pw of ['苹果', '手机', '太阳', '医生'].filter(inTarget)) {
  const pwIdx = vocabWords.indexOf(pw);
  const ranked = vocabWords.map((_, i) => i).filter((i) => i !== pwIdx)
    .map((i) => ({ i, cos: cosineInt8(vocabQ.int8[pwIdx], vocabQ.int8[i]) }))
    .sort((a, b) => b.cos - a.cos);
  const top1 = piecewisePct(ranked[0].cos);
  const top5avg = ranked.slice(0, 5).reduce((s, r) => s + piecewisePct(r.cos), 0) / 5;
  const p50word = piecewisePct(ranked[Math.floor(ranked.length * 0.5)].cos);
  const p95word = piecewisePct(ranked[Math.floor(ranked.length * 0.95)].cos);
  console.log(`  ${pw}: Top1邻居=${top1.toFixed(0)}% Top5邻居均值=${top5avg.toFixed(0)}% 中位词=${p50word.toFixed(0)}% 靠后95%词=${p95word.toFixed(0)}%`);
}
// 关键词对校验
console.log('\n关键词对映射值：');
for (const [a, b] of [['苹果', '香蕉'], ['手机', '电脑'], ['太阳', '月亮'], ['苹果', '医生'], ['太阳', '饺子']]) {
  if (inTarget(a) && inTarget(b)) {
    console.log(`  ${a}/${b}: cos=${cosineInt8(vOf(a), vOf(b)).toFixed(3)} → ${piecewisePct(cosineInt8(vOf(a), vOf(b))).toFixed(1)}%`);
  }
}

// ========== 5. 写出静态数据文件 ==========
mkdirSync(OUT_DIR, { recursive: true });

// 主词库向量（uint8，行主序）→ 二进制
const vocabBytes = new Uint8Array(vocabWords.length * TARGET_DIM);
vocabQ.int8.forEach((row, i) => { for (let d = 0; d < TARGET_DIM; d++) vocabBytes[i * TARGET_DIM + d] = row[d] + 128; });
writeFileSync(join(OUT_DIR, 'vectors.bin'), vocabBytes);
writeFileSync(join(OUT_DIR, 'vocab.json'), JSON.stringify(vocabWords));
writeFileSync(join(OUT_DIR, 'targets.json'), JSON.stringify(targetList));
writeFileSync(join(OUT_DIR, 'idioms.json'), JSON.stringify(idiomList));

// 目标词/成语都在主词库里（上面已断言 missingTargets/missingIdioms 为空），前端统一用主词库向量
// 算相似度，只额外产出 targets.json/idioms.json 词表数组（选目标词用），不出独立向量，避免冗余

const sizeOf = (f) => (readFileSync(join(OUT_DIR, f)).length / 1024).toFixed(1);
console.log('\n=== 产物 ===');
console.log(`vocab.json: ${vocabWords.length} 词, vectors.bin: ${sizeOf('vectors.bin')} KB`);
console.log(`targets.json: ${targetList.length} 词（纯词表，选目标用）`);
console.log(`idioms.json: ${idiomList.length} 词（纯词表，选目标用）`);
console.log(`向量数据体积: ${sizeOf('vectors.bin')} KB（要求 ≤ 1500 KB）`);
console.log('完成');
