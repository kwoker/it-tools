// 小六壬逻辑自测：esbuild 打包 TS 逻辑层直接跑 node，不引入测试框架
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'xlren-test-'));
const out = join(dir, 'logic.mjs');
await build({
  entryPoints: ['src/games/xiaoliuren/engine.ts'],
  outfile: out,
  bundle: true,
  format: 'esm',
  platform: 'neutral',
});
const logic = await import(pathToFileURL(out).href);

// lunar 桥接单独打包（依赖 lunar-typescript，platform node）
const lOut = join(dir, 'lunar.mjs');
await build({
  entryPoints: ['src/games/xiaoliuren/lunar.ts'],
  outfile: lOut,
  bundle: true,
  format: 'esm',
  platform: 'node',
});
const L = await import(pathToFileURL(lOut).href);

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('  ✗', msg); }
}
function eq(a, b, msg) {
  if (JSON.stringify(a) !== JSON.stringify(b)) { failed++; console.error(`  ✗ ${msg}: 期望 ${JSON.stringify(b)} 实得 ${JSON.stringify(a)}`); }
}

// 数宫：从起点起含起点数 n 次
console.log('▶ 数宫基础');
eq(logic.countPalace(0, 1), 0, '从大安数 1 应为大安');
eq(logic.countPalace(0, 2), 1, '从大安数 2 应为留连');
eq(logic.countPalace(0, 7), 0, '从大安数 7 应回大安（六宫循环）');
eq(logic.countPalace(5, 1), 5, '从空亡数 1 应为空亡');
eq(logic.countPalace(5, 2), 0, '从空亡数 2 应回大安');

// 传统法起卦：正月初一子时 → 大安×3
console.log('▶ 传统法起卦');
eq(logic.divineFromLunar(1, 1, 0), [0, 0, 0], '正月初一子时应为大安×3');
// 正月十五：月宫大安，日宫数 15 → (0+14)%6=2 速喜；子时数 1 → 速喜
eq(logic.divineFromLunar(1, 15, 0), [0, 2, 2], '正月十五子时应为大安/速喜/速喜');
// 六月：月宫 (0+5)%6=5 空亡
eq(logic.divineFromLunar(6, 1, 0)[0], 5, '六月月宫应为空亡');
// 十二月初九戌时(10)：月宫 (0+11)%6=5 空亡；日宫 (5+8)%6=1 留连；时宫 (1+11-1)%6=5 空亡
eq(logic.divineFromLunar(12, 9, 10), [5, 1, 5], '十二月初九戌时推演错误');
// 腊月三十亥时(11)：月宫空亡(5)，日宫 (5+29)%6=4 小吉，时宫 (4+12-1)%6=3 赤口
eq(logic.divineFromLunar(12, 30, 11), [5, 4, 3], '腊月三十亥时推演错误');

// 报数法：三个 1 → 大安×3；6/6/6 → 空亡起数：月宫空亡、日宫 (5+5)%6=4 小吉、时宫 (4+5)%6=3 赤口
console.log('▶ 报数法起卦');
eq(logic.divineFromNumbers(1, 1, 1), [0, 0, 0], '报 1/1/1 应为大安×3');
eq(logic.divineFromNumbers(6, 6, 6), [5, 4, 3], '报 6/6/6 推演错误');
eq(logic.divineFromNumbers(13, 27, 8), logic.divineFromNumbers(1, 3, 2), '报数超 6 应按六宫取模等价');

// 越界输入必须抛错
console.log('▶ 输入校验');
for (const bad of [[0, 1, 1], [-1, 1, 1], [1.5, 1, 1], [1, 0, 1]]) {
  let threw = false;
  try { logic.divineFromLunar(...bad); } catch { threw = true; }
  assert(threw, `非法输入 ${JSON.stringify(bad)} 未抛错`);
}
let threw = false;
try { logic.divineFromLunar(1, 1, 12); } catch { threw = true; }
assert(threw, '时辰序号 12 越界未抛错');

// 农历换算精度：已知春节日期必须换算出正月初一
console.log('▶ 农历换算');
for (const s of ['2025-01-29', '2024-02-10', '2026-02-17']) {
  const [y, m, d] = s.split('-').map(Number);
  const info = L.solarToLunar(new Date(y, m - 1, d));
  eq([info.month, info.day], [1, 1], `${s} 未换算出正月初一`);
}
// 2025-08-01 为闰六月初一：闰月按当月论 → month=6
const leapInfo = L.solarToLunar(new Date(2025, 7, 1));
eq(leapInfo.month, 6, '2025 闰六月初一未按当月论取 6');
assert(leapInfo.label.includes('闰'), '闰月 label 未标注闰');

// 时辰换算：子时 23 点与 0 点、午时 12 点
console.log('▶ 时辰换算');
eq(L.hourZhiFromDate(new Date(2025, 0, 1, 23, 30)), 0, '23:30 应为子时');
eq(L.hourZhiFromDate(new Date(2025, 0, 1, 0, 30)), 0, '00:30 应为子时');
eq(L.hourZhiFromDate(new Date(2025, 0, 1, 12, 0)), 6, '12:00 应为午时');
eq(L.hourZhiFromDate(new Date(2025, 0, 1, 15, 0)), 8, '15:00 应为申时');

// 综合断语：全吉/全凶/特殊组合必须覆盖
console.log('▶ 综合断语');
const allLucky = logic.judge([0, 2, 4]);
assert(allLucky.summary.some((s) => s.includes('三宫俱吉')), '全吉组合未命中「三宫俱吉」');
const allBad = logic.judge([1, 1, 3]); // 留连×2+赤口：不含空亡，才能命中「三宫俱凶」通断
assert(allBad.summary.some((s) => s.includes('三宫俱凶')), '全凶组合未命中「三宫俱凶」');
const special = logic.judge([1, 5, 1]);
assert(special.summary.some((s) => s.includes('留连逢空亡')), '留连+空亡组合规则未命中');
assert(allBad.verdict.includes('难成') || allBad.verdict.includes('缓图'), '全凶 verdict 不对');
assert(allLucky.verdict.includes('有果') || allLucky.verdict.includes('吉'), '全吉 verdict 不对');

// 求测分类断语：8 类 × 任意宫都要取到分宫断语
console.log('▶ 求测分类');
const topics = ['career', 'wealth', 'love', 'lost', 'travel', 'health', 'study', 'lawsuit'];
for (const t of topics) {
  const r = logic.judge([0, 3, 4], t);
  assert(r.palaces.every((p) => p.reading && p.reading.length > 5), `分类 ${t} 存在空断语`);
  assert(r.palaces[0].reading !== r.palaces[1].reading, `分类 ${t} 不同宫断语相同`);
}

// 大白话：六宫 plain 全覆盖，综合 plain 与三宫吉凶严格对应
console.log('▶ 大白话');
assert(logic.PALACES.every((p) => p.plain && p.plain.length > 8), '存在空大白话');
const luckyAll = logic.judge([0, 2, 4]);
assert(luckyAll.plain.includes('三宫全吉') && luckyAll.plain.includes('成'), '全吉大白话未对应');
const badAll = logic.judge([1, 1, 3]);
assert(badAll.plain.includes('三宫全凶') && (badAll.plain.includes('难成') || badAll.plain.includes('缓')), '全凶大白话未对应');
const mixedLuckyEnd = logic.judge([1, 0, 2]); // 起头凶、过程吉、结果吉
assert(mixedLuckyEnd.plain.includes('留连') && mixedLuckyEnd.plain.includes('速喜'), '结果吉混合大白话未对应实际宫位');
const mixedBadEnd = logic.judge([0, 2, 5]); // 起过程吉、结果空亡
assert(mixedBadEnd.plain.includes('结果落「空亡」是凶'), '结果凶混合大白话未对应实际宫位');

// 所问何事必须体现在结论里：同一卦，不同分类的综合断/大白话/总评都不能相同
console.log('▶ 按所问分类出结论');
const P_ = [0, 1, 2]; // 大安/留连/速喜：起因吉、过程凶、结果吉
const byCareer = logic.judge(P_, 'career');
const byWealth = logic.judge(P_, 'wealth');
const byLove = logic.judge(P_, 'love');
assert(JSON.stringify(byCareer.summary) !== JSON.stringify(byWealth.summary), '事业与财运综合断相同');
assert(JSON.stringify(byWealth.summary) !== JSON.stringify(byLove.summary), '财运与姻缘综合断相同');
assert(byCareer.plain !== byWealth.plain, '事业与财运大白话相同');
assert(byWealth.plain !== byLove.plain, '财运与姻缘大白话相同');
assert(byCareer.verdict !== byWealth.verdict, '事业与财运总评相同');
// 每条结论都必须带分类名与对应宫位的分类断语
const TOPIC_LABELS = { career: '事业', wealth: '财运', love: '姻缘', lost: '寻物', travel: '出行', health: '健康', study: '学业', lawsuit: '是非' };
for (const [key, label] of Object.entries(TOPIC_LABELS)) {
  const r = logic.judge(P_, key);
  assert(r.plain.includes(`问${label}`), `分类 ${key} 大白话未点明所问何事`);
  assert(r.verdict.includes(`问${label}`), `分类 ${key} 总评未点明所问何事`);
  assert(r.summary.some((s) => s.includes(label)), `分类 ${key} 综合断未带分类语境`);
  // 综合断里的起因/过程/结果三条必须分别包含该宫在本分类下的断语首句
  const expect = [0, 1, 2].map((i) => logic.TOPIC_READINGS[key][i].split('，')[0]);
  ['起因', '过程', '结果'].forEach((role, i) => {
    assert(r.summary.some((s) => s.startsWith(`${role}看`) && s.includes(expect[i])), `分类 ${key} 的${role}断语与分宫断语不一致`);
  });
}
// 未选分类时仍可用基础释义出结论
const noTopic = logic.judge(P_);
assert(noTopic.plain.includes('你问的这件事'), '未选分类时大白话缺少通用引导');
assert(noTopic.summary.some((s) => s.startsWith('起因看月宫「大安」')), '未选分类时起因断语缺失');


// 完整结果结构
console.log('▶ 结果结构');
const full = logic.judge(logic.divineFromNumbers(3, 2, 5), 'wealth');
assert(full.palaces.length === 3, '结果必须含三宫');
assert(full.summary.length >= 2 && full.summary.length <= 4, '综合断语条数应在 2~4');

rmSync(dir, { recursive: true, force: true });
if (failed) { console.error(`\n✗ ${failed} 项失败`); process.exit(1); }
console.log('\n✓ 全部通过');
