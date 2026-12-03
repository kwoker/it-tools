// 周易卜卦逻辑自测：esbuild 打包 TS 逻辑层直接跑 node，不引入测试框架
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'iching-test-'));
async function bundle(entry, name, platform = 'neutral') {
  const out = join(dir, name);
  await build({ entryPoints: [entry], outfile: out, bundle: true, format: 'esm', platform });
  return import(pathToFileURL(out).href);
}
const Y = await bundle('src/games/iching/yarrow.ts', 'yarrow.mjs');
const H = await bundle('src/games/iching/hexagrams.ts', 'hexagrams.mjs');
const J = await bundle('src/games/iching/judge.ts', 'judge.mjs');

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('  ✗', msg); }
}
function close(actual, expected, tol, msg) {
  if (Math.abs(actual - expected) > tol) { failed++; console.error(`  ✗ ${msg}: 期望≈${expected} 实得 ${actual.toFixed(4)}`); }
}

// 六十四卦数据完整性（hexagrams 模块加载即自检，这里再抽查卦象反查）
console.log('▶ 六十四卦数据');
assert(H.ALL_HEXAGRAMS.length === 64, '卦数不为 64');
assert(H.ALL_HEXAGRAMS.map((h) => h.no).every((n, i) => n === i + 1), '卦序不连续');
assert(H.hexagramByName('乾').no === 1 && H.hexagramByName('未济').no === 64, '乾/未济卦序错');
// 既济：下离(101)上坎(010) → 0b010101=21
assert(H.hexagramByBits([true, false, true, false, true, false]).name === '既济', '既济卦象反查错');
// 泰：下乾上坤 → 0b111000=56
assert(H.hexagramByBits([true, true, true, false, false, false]).name === '泰', '泰卦象反查错');
// 剥：下坤上艮 → 艮之阳在下爻（bit3）
assert(H.hexagramByBits([false, false, false, true, false, false]).name === '剥', '剥卦象反查错');

// 大衍筮法：十八变成卦合法性
console.log('▶ 大衍筮法');
const cast1 = Y.cast('yarrow');
assert(cast1.lines.length === 6, '大衍起卦爻数不为 6');
assert(cast1.lines.every((l) => [6, 7, 8, 9].includes(l.value)), '存在非法爻值');
assert(cast1.lines.every((l) => (l.value === 6 || l.value === 8) === (l.yao === 'yin')), '阴阳与爻值不符');
assert(cast1.lines.every((l) => (l.changing) === (l.value === 6 || l.value === 9)), '变爻判定不符');

// 概率分布：4 万爻样本，对照通行口径 1/16 : 3/16 : 5/16 : 7/16（±0.03 容差）
console.log('▶ 大衍概率分布（40000 爻）');
const N = 40000;
const counts = { 6: 0, 7: 0, 8: 0, 9: 0 };
// 单爻统计：走 cast 后取首爻（与三变独立，分布相同）
for (let i = 0; i < N; i++) counts[Y.cast('yarrow').lines[0].value]++;
const theory = { 6: 1 / 16, 7: 5 / 16, 8: 7 / 16, 9: 3 / 16 };
for (const v of [6, 7, 8, 9]) close(counts[v] / N, theory[v], 0.03, `爻值 ${v} 概率偏离`);
close(counts[9] / N, counts[6] / N * 3, 0.08, '老阳应为老阴三倍');
assert(counts[8] / N > counts[7] / N && counts[7] / N > counts[9] / N && counts[9] / N > counts[6] / N, '概率排序应少阴>少阳>老阳>老阴');

// 金钱课概率：1/8 : 3/8 : 3/8 : 1/8
console.log('▶ 金钱课概率分布（40000 爻）');
const coin = { 6: 0, 7: 0, 8: 0, 9: 0 };
for (let i = 0; i < N; i++) coin[Y.cast('coins').lines[0].value]++;
const coinTheory = { 6: 1 / 8, 7: 3 / 8, 8: 3 / 8, 9: 1 / 8 };
for (const v of [6, 7, 8, 9]) close(coin[v] / N, coinTheory[v], 0.03, `金钱课爻值 ${v} 概率偏离`);

// 变爻占断规则：手工构造各变爻数场景
console.log('▶ 朱熹七条占断规则');
function makeCast(values) {
  const lines = values.map((v) => ({ value: v, yao: v === 7 || v === 9 ? 'yang' : 'yin', changing: v === 6 || v === 9 }));
  const benGua = H.hexagramByBits(lines.map((l) => l.yao === 'yang'));
  const zhiBits = lines.map((l) => (l.changing ? l.yao !== 'yang' : l.yao === 'yang'));
  const zhiGua = lines.some((l) => l.changing) ? H.hexagramByBits(zhiBits) : benGua;
  const changingIdx = lines.map((l, i) => (l.changing ? i : -1)).filter((i) => i >= 0);
  return { mode: 'yarrow', lines, benGua, zhiGua, changingIdx };
}
// 0 变：占本卦卦辞
let c0 = makeCast([7, 7, 8, 8, 7, 7]);
let j = J.judge(c0);
assert(j.rule === '无爻变' && j.main === c0.benGua.judgement, '0 变应占本卦卦辞');
// 1 变：占本卦变爻辞（九五变 → 第 5 位爻辞）
let c = makeCast([7, 7, 7, 7, 9, 8]);
j = J.judge(c);
assert(j.rule === '一爻变' && j.main === c.benGua.lines[4], '1 变应占本卦变爻辞');
assert(j.mainLabel.includes('九五'), '1 变爻位标签应为九五');
// 2 变：以上爻为主（三四两位变：九四老阳、六五老阴 → 大有）
c = makeCast([7, 7, 7, 9, 6, 7]);
j = J.judge(c);
assert(j.rule === '二爻变' && j.main === c.benGua.lines[4], '2 变应以上变爻为主');
assert(j.aux === c.benGua.lines[3], '2 变辅占应为下变爻');
// 3 变：贞悔并占（初九老阳、六二老阴、九四老阳 → 睽之节）
c = makeCast([9, 6, 7, 9, 7, 8]);
j = J.judge(c);
assert(j.rule === '三爻变' && j.main === c.benGua.judgement && j.aux === c.zhiGua.judgement, '3 变应本卦之卦卦辞并占');
// 4 变：占之卦二不变爻，以下爻为主
c = makeCast([9, 9, 7, 9, 9, 7]);
j = J.judge(c);
assert(j.rule === '四爻变' && j.main === c.zhiGua.lines[2], '4 变应占之卦下位不变爻（第三爻）');
assert(j.aux === c.zhiGua.lines[5], '4 变辅占应为之卦上位不变爻（上爻）');
// 5 变：占之卦不变爻（唯一静爻在二位 → 六二）
c = makeCast([9, 8, 9, 9, 9, 6]);
j = J.judge(c);
assert(j.rule === '五爻变' && j.main === c.zhiGua.lines[1], '5 变应占之卦唯一不变爻');
// 6 变乾坤：乾六变占用九
c = makeCast([9, 9, 9, 9, 9, 9]);
j = J.judge(c);
assert(j.rule === '六爻变' && j.main === '见群龙无首，吉。', '乾六变应用九');
// 坤六变占用六
c = makeCast([6, 6, 6, 6, 6, 6]);
j = J.judge(c);
assert(j.rule === '六爻变' && j.main === '利永贞。', '坤六变应用六');
// 非乾坤六变占之卦卦辞（既济六变 → 未济）
c = makeCast([9, 6, 9, 6, 9, 6]);
j = J.judge(c);
assert(j.rule === '六爻变' && j.main === c.zhiGua.judgement, '非乾坤六变应占之卦卦辞');

// 爻位名
console.log('▶ 爻位名');
assert(J.lineLabel(0, 'yang') === '初九' && J.lineLabel(0, 'yin') === '初六', '初爻标签错');
assert(J.lineLabel(1, 'yin') === '六二' && J.lineLabel(4, 'yang') === '九五', '中爻标签错');
assert(J.lineLabel(5, 'yang') === '上九' && J.lineLabel(5, 'yin') === '上六', '上爻标签错');

// 变卦映射：一爻变后之卦必与变爻取反一致（按卦名比较：yarrow 与 hexagrams 是两个独立 bundle，对象引用不同）
console.log('▶ 变卦映射');
for (let t = 0; t < 300; t++) {
  const c = Y.cast('yarrow');
  if (c.changingIdx.length === 0) continue;
  const flipped = c.lines.map((l) => (l.changing ? l.yao !== 'yang' : l.yao === 'yang'));
  assert(c.zhiGua.name === H.hexagramByBits(flipped).name, `变卦与反转变爻不一致: ${c.benGua.name}→${c.zhiGua.name}`);
  break;
}

rmSync(dir, { recursive: true, force: true });
if (failed) { console.error(`\n✗ ${failed} 项失败`); process.exit(1); }
console.log('\n✓ 全部通过');
