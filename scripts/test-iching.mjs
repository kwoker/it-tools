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
const P = await bundle('src/games/iching/plain.ts', 'plain.mjs');
const Q = await bundle('src/games/iching/question.ts', 'question.mjs');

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
// 内容差异性：64 卦卦辞、断语提示不得大面积雷同（防止模板化输出）
assert(new Set(H.ALL_HEXAGRAMS.map((h) => h.judgement)).size === 64, '存在重复卦辞');
assert(H.ALL_HEXAGRAMS.every((h) => h.advice && h.advice.length >= 8), '存在空断语提示');
assert(new Set(H.ALL_HEXAGRAMS.map((h) => h.advice)).size >= 60, '卦象断语提示大量重复');
assert(H.ALL_HEXAGRAMS.every((h) => h.lines.every((l) => l.length >= 2)), '存在空爻辞');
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
console.log('▶ 朱熹七条占断规则');function makeCast(values) {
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

// 罗盘起卦（梅花报数）：先天八卦数取模 + 动爻取模，手工推演核对
console.log('▶ 罗盘起卦');
// 数 1/1/1 → 上乾下乾，动初爻 → 乾之姤
let cc = Y.compassCast(1, 1, 1);
assert(cc.benGua.name === '乾' && cc.zhiGua.name === '姤', '罗盘 1/1/1 应为乾之姤');
assert(cc.changingIdx.length === 1 && cc.changingIdx[0] === 0, '罗盘 1/1/1 动爻应为初爻');
assert(cc.mode === 'compass' && cc.spins[0] === 1 && cc.spins[2] === 1, '罗盘结果应带 spins');
// 数 8/8/8 → 上坤下坤（先天 8=坤），动爻 8 mod 6 = 2 → 第二爻（bit1 阴变阳，下卦坎）→ 坤之师
cc = Y.compassCast(8, 8, 8);
assert(cc.benGua.name === '坤' && cc.zhiGua.name === '师', '罗盘 8/8/8 应为坤之师');
assert(cc.changingIdx[0] === 1, '罗盘 8/8/8 动爻应为第二爻');
// 数 3/7/6 → 上离(3)下艮(7) = 火山旅，动爻 6 → 上爻；离上爻（阳）变阴 → 上卦艮 → 艮上艮下 = 艮为山
cc = Y.compassCast(3, 7, 6);
assert(cc.benGua.name === '旅', '罗盘 3/7/6 本卦应为旅（离上艮下）');
assert(cc.zhiGua.name === '艮', '罗盘 3/7/6 上爻动应之艮');
// 超界等价：13 mod 8 = 5、27 mod 6 = 3
cc = Y.compassCast(9, 13, 27);
assert(cc.benGua.name === Y.compassCast(1, 5, 3).benGua.name, '罗盘数取模应等价');
// 超大数取模正确性：乾1 + 8k
cc = Y.compassCast(81, 64 + 2, 13);
assert(cc.benGua.upper === '乾' && cc.benGua.lower === '兑', '罗盘 81/66 应为上乾下兑');
assert(cc.changingIdx[0] === 0, '罗盘动爻数 13 应落初爻（13 mod 6 = 1）');
// 非法输入必须抛错
for (const bad of [[0, 1, 1], [1, 0, 1], [1, 1, 0], [-1, 1, 1], [1.5, 1, 1]]) {
  let threw = false;
  try { Y.compassCast(...bad); } catch { threw = true; }
  assert(threw, `罗盘非法输入 ${JSON.stringify(bad)} 未抛错`);
}

// 白话数据：64 卦 × (卦辞 + 六爻) 完整，占断各规则白话与主占文本严格对应
console.log('▶ 大白话数据');
for (let no = 1; no <= 64; no++) {
  const p = P.plainByNo(no);
  assert(p.judgementPlain.length >= 8, `卦 ${no} 卦辞白话过短`);
  assert(p.linesPlain.length === 6 && p.linesPlain.every((s) => s.length >= 4), `卦 ${no} 爻辞白话不全`);
}
// 各占断规则白话非空且与出处卦序一致
function assertPlain(j, guaNo, lineIdx, msg) {
  const p = P.plainByNo(guaNo);
  const expect = lineIdx === -1 ? p.judgementPlain : p.linesPlain[lineIdx];
  assert(j.mainPlain === expect, `${msg}：mainPlain 应逐句对应出处`);
}
assertPlain(J.judge(makeCast([7, 7, 8, 8, 7, 7])), c0.benGua.no, -1, '0 变白话');
c = makeCast([7, 7, 7, 7, 9, 8]);
assertPlain(J.judge(c), c.benGua.no, 4, '1 变白话');
c = makeCast([7, 7, 7, 9, 6, 7]);
const j2 = J.judge(c);
assert(j2.mainPlain === P.plainByNo(c.benGua.no).linesPlain[4] && j2.auxPlain === P.plainByNo(c.benGua.no).linesPlain[3], '2 变主辅白话应各对应其爻');
c = makeCast([9, 6, 7, 9, 7, 8]);
const j3 = J.judge(c);
assert(j3.mainPlain === P.plainByNo(c.benGua.no).judgementPlain && j3.auxPlain === P.plainByNo(c.zhiGua.no).judgementPlain, '3 变白话应两卦卦辞各对应');
c = makeCast([9, 9, 7, 9, 9, 7]);
const j4 = J.judge(c);
assert(j4.mainPlain === P.plainByNo(c.zhiGua.no).linesPlain[2] && j4.auxPlain === P.plainByNo(c.zhiGua.no).linesPlain[5], '4 变白话应之卦不变爻对应');
c = makeCast([9, 8, 9, 9, 9, 6]);
assertPlain(J.judge(c), c.zhiGua.no, 1, '5 变白话');
c = makeCast([9, 9, 9, 9, 9, 9]);
assert(J.judge(c).mainPlain.length >= 10, '乾用九白话缺失');
c = makeCast([6, 6, 6, 6, 6, 6]);
assert(J.judge(c).mainPlain.length >= 10, '坤用六白话缺失');
c = makeCast([9, 6, 9, 6, 9, 6]);
assertPlain(J.judge(c), c.zhiGua.no, -1, '非乾坤六变白话');
// 罗盘卦的白话与占断联通
const jc2 = J.judge(Y.compassCast(1, 1, 1));
assert(jc2.mainPlain.length >= 6 && jc2.mainLabel.includes('初九'), '罗盘 1/1/1 占断白话应取乾初九');

// 问事断：按所问出结论（分类识别 + 卦象推导 + 结论差异化）
console.log('▶ 问事断');
assert(Q.classifyQuestion('明天就要去考车本了，不知道能不能过').key === 'exam', '考驾照应识别为考试');
assert(Q.classifyQuestion('这次跳槽该不该去').key === 'career', '跳槽应识别为事业');
assert(Q.classifyQuestion('他喜欢我吗').key === 'love', '感情问题应识别为感情');
assert(Q.classifyQuestion('这笔投资能不能回本').key === 'wealth', '投资应识别为财运');
assert(Q.classifyQuestion('这个官司能赢吗').key === 'lawsuit', '官司应识别为是非官司');
assert(Q.classifyQuestion('丢的钥匙还能找到吗').key === 'lost', '寻物应识别为寻物');
assert(Q.classifyQuestion('明天出差顺利吗').key === 'travel', '出差应识别为出行');
assert(Q.classifyQuestion('明天过生日我会不会喝多闹事').key === 'hazard', '「会不会喝多闹事」应识别为凶事');
assert(Q.classifyQuestion('跟合伙人会不会闹翻').key === 'hazard', '「会不会闹翻」应识别为凶事');
assert(Q.classifyQuestion('会不会被骗').key === 'hazard', '「会不会被骗」应识别为凶事');
assert(Q.classifyQuestion('明天会下雨吗').key === 'general', '无凶事词的是非问不应归凶事');
assert(Q.classifyQuestion('上次生日喝多了睡了一天').key === 'general', '陈述句不含凶事是非问不应归凶事');
assert(Q.classifyQuestion('').key === 'general', '空问题应回退为通用');
assert(
  Q.readQuestion('', makeCast([7, 7, 7, 7, 7, 7]), J.judge(makeCast([7, 7, 7, 7, 7, 7]))) === null,
  '空问题不应出问事断',
);

// 卦爻辞用词计分：正向、负向、复合词
assert(Q.textScore('元亨利贞') > 0, '元亨利贞应为正分');
assert(Q.textScore('终凶') < 0, '终凶应为负分');
assert(Q.textScore('无咎') > 0, '无咎应为正分');
assert(Q.textScore('悔亡') > 0, '悔亡应为正分（不可误判为悔）');

// 乾（卦辞元亨利贞，无变）问考试 → 偏吉以上且直接回答能过
{
  const cq = makeCast([7, 7, 7, 7, 7, 7]);
  const r = Q.readQuestion('明天就要去考车本了，不知道能不能过', cq, J.judge(cq));
  assert(r.topic === 'exam' && r.topicLabel === '考试', '乾卦问考试类型识别错');
  assert(r.level === 'great' || r.level === 'good', `乾卦问考试应偏吉以上，实得 ${r.level}`);
  assert(r.verdict.includes('能过'), '乾卦问考试结论应明确能过');
  assert(r.reasons.length >= 2 && r.reasons.every((s) => s.length > 10), '卦象分析条目缺失');
  assert(r.reasons[0].includes('乾'), '分析首条应落到本卦');
  assert(r.advice.length >= 8, '建议缺失');
}
// 否（天地否，卦辞不利）问考试 → 偏凶以下
{
  const cq = makeCast([8, 8, 8, 7, 7, 7]);
  assert(cq.benGua.name === '否', '构造卦应是否');
  const r = Q.readQuestion('这次考试能过吗', cq, J.judge(cq));
  assert(r.level === 'bad' || r.level === 'worst', `否卦问考试应偏凶以下，实得 ${r.level}`);
  assert(r.verdict.includes('难') || r.verdict.includes('不'), '否卦问考试结论应偏向难过');
}
// 困（泽水困：上兑下坎）问事业 → 偏凶
{
  const cq = makeCast([8, 7, 8, 7, 7, 8]);
  assert(cq.benGua.name === '困', '构造卦应为困');
  const r = Q.readQuestion('这次跳槽能成吗', cq, J.judge(cq));
  assert(r.level === 'bad' || r.level === 'worst', `困卦问事业应偏凶以下，实得 ${r.level}`);
}
// 同一卦不同问题 → 结论措辞必须不同
{
  const cq = makeCast([7, 7, 7, 7, 7, 7]);
  const jj = J.judge(cq);
  const exam = Q.readQuestion('考试能过吗', cq, jj);
  const love = Q.readQuestion('他会喜欢我吗', cq, jj);
  const wealth = Q.readQuestion('这钱能赚吗', cq, jj);
  assert(exam.verdict !== love.verdict && love.verdict !== wealth.verdict, '不同问事结论相同');
  assert(exam.advice !== love.advice, '不同问事建议相同');
  assert(exam.reasons[0] === love.reasons[0], '同一卦的卦象分析本应一致');
}
// 有动爻时应给出走向分析；多爻齐动应提示变数
{
  const cq = makeCast([9, 7, 8, 8, 7, 7]);
  const r = Q.readQuestion('这次能成吗', cq, J.judge(cq));
  assert(r.reasons.some((s) => s.includes('走向')), '有动爻时应给之卦走向分析');
  const cq3 = makeCast([9, 7, 7, 9, 7, 9]);
  const r3 = Q.readQuestion('这次能成吗', cq3, J.judge(cq3));
  assert(Boolean(r3.caution), '三爻变应提示变数大');
}
// 凶事问：卦吉答「不会」、卦凶答「会」，方向与成事问相反
{
  const qy = makeCast([7, 7, 7, 7, 7, 7]);
  const ry = Q.readQuestion('明天过生日我会不会喝多闹事', qy, J.judge(qy));
  assert(ry.topic === 'hazard' && ry.topicLabel === '凶事', '凶事问类型识别错');
  assert(ry.verdict.includes('不会'), `乾卦凶事问应答不会，实得「${ry.verdict}」`);
  const qf = makeCast([8, 8, 8, 7, 7, 7]);
  assert(qf.benGua.name === '否', '构造卦应是否');
  const rf = Q.readQuestion('明天过生日我会不会喝多闹事', qf, J.judge(qf));
  assert(rf.verdict.includes('会'), `否卦凶事问应答有此风险，实得「${rf.verdict}」`);
  // 建议须给防事手段而非泛泛而谈
  assert(['熔断', '管住', '留', '收', '别'].some((k) => rf.advice.includes(k)), '凶事问建议应给防范手段');
}
// 「平」级定向：得分正负必须给出明确答案，不得模棱两可
{
  // 蒙（HEX_LEVEL=0）初爻变，爻辞「发蒙，利用刑人……以往吝」吝(-1)/3 → -0.1 → 平级 pos
  const qm = makeCast([8, 7, 8, 9, 8, 8]);
  assert(qm.benGua.name === '蒙', '构造卦应为蒙');
  const r = Q.readQuestion('过几天要装修了，顺不顺', qm, J.judge(qm));
  assert(r.level === 'even', `蒙卦问事应压到平级，实得 ${r.level}`);
  assert(r.verdict && !/两可|参半|不好说|难料/.test(r.verdict), `平级结论不得模棱两可，实得「${r.verdict}」`);
  assert(r.advice.length >= 8, '平级建议缺失');
  // 同一平级卦，凶事问 pos/neg 措辞与成事问不同：验证 even 定向词对在各类间可区分
  const hz = Q.readQuestion('跟合伙人会不会闹翻', qm, J.judge(qm));
  assert(hz.verdict !== r.verdict, '平级下凶事问与成事问结论应不同');
}

rmSync(dir, { recursive: true, force: true });
if (failed) { console.error(`\n✗ ${failed} 项失败`); process.exit(1); }
console.log('\n✓ 全部通过');
