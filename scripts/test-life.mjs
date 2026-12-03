// 人生模拟自测：esbuild 打包 TS 逻辑层直接跑 node，不引入测试框架
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'life-test-'));
const out = join(dir, 'logic.mjs');
await build({
  entryPoints: ['src/games/life/engine.ts'],
  outfile: out,
  bundle: true,
  format: 'esm',
  platform: 'neutral',
});
const logic = await import(pathToFileURL(out).href);

const pOut = join(dir, 'progress.mjs');
await build({ entryPoints: ['src/games/life/progress.ts'], outfile: pOut, bundle: true, format: 'esm', platform: 'neutral' });
const P = await import(pathToFileURL(pOut).href);

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('  ✗', msg); }
}

const ORIGINS = ['wealthy', 'middle', 'town', 'rural', 'mountain', 'orphan'];

// 开局：六种出身全部可开局，属性合法，有待决策事件
console.log('▶ 开局');
for (const o of ORIGINS) {
  const s = logic.startLife(o, 42);
  assert(s.pending && s.pending.choices.length >= 1, `${o} 开局无事件`);
  assert(s.age === 1 && s.alive && !s.ended, `${o} 开局状态不对`);
  assert([s.health, s.smart, s.charm, s.happy].every((v) => v >= 0 && v <= 100), `${o} 初始属性越界`);
  assert(s.money >= 0, `${o} 初始现金为负`);
}
let threw = false;
try { logic.startLife('alien', 1); } catch { threw = true; }
assert(threw, '未知出身未抛错');

// 确定性：同 seed 同选择路径 → 完全一致
console.log('▶ 确定性');
function runFixed(origin, seed, pickFirst) {
  let s = logic.startLife(origin, seed);
  while (!s.ended) {
    const choices = logic.availableChoices(s);
    if (!choices.length) { assert(false, '无可用选项却未结束'); break; }
    logic.choose(s, pickFirst ? choices[0].index : choices[choices.length - 1].index);
  }
  return s;
}
const a = runFixed('town', 777, true);
const b = runFixed('town', 777, true);
assert(JSON.stringify(a) === JSON.stringify(b), '同 seed 两次模拟不一致');

// 全生命周期模拟：随机玩完整局，校验不变量
console.log('▶ 全生命周期随机模拟（200 局）');
const endings = {};
const usedMilestones = new Set();
for (let i = 0; i < 200; i++) {
  const origin = ORIGINS[i % ORIGINS.length];
  let s = logic.startLife(origin, i * 13 + 7);
  let steps = 0;
  while (!s.ended) {
    const choices = logic.availableChoices(s);
    assert(choices.length >= 1, `第 ${i} 局无可用选项`);
    const pick = choices[Math.floor(Math.random() * choices.length)];
    logic.choose(s, pick.index);
    // 不变量
    assert(s.money >= 0, `第 ${i} 局现金为负: ${s.money}`);
    assert([s.health, s.smart, s.charm, s.happy].every((v) => v >= 0 && v <= 100), `第 ${i} 局属性越界`);
    assert(s.market.index >= 200 && s.market.housePrice >= 30, `第 ${i} 局资产价格穿底`);
    assert(s.age <= 100, `第 ${i} 局年龄超过上限`);
    if (++steps > 130) { assert(false, `第 ${i} 局 ${steps} 步仍未结束`); break; }
    for (const id of s.used) if (id.startsWith('ms-')) usedMilestones.add(id);
  }
  assert(s.ended && s.endingId, `第 ${i} 局未出结局`);
  endings[s.endingId] = (endings[s.endingId] ?? 0) + 1;
}
console.log('  结局分布:', endings);
assert(Object.keys(endings).length >= 3, '结局种类过少，判定可能有问题');

// 里程碑：随机局里应出现过 6/15/18/22/28/60 六个大节点
console.log('▶ 里程碑覆盖');
for (const id of ['ms-enroll', 'ms-zhongkao', 'ms-gaokao', 'ms-graduate', 'ms-marry', 'ms-retire']) {
  assert(usedMilestones.has(id), `里程碑 ${id} 从未触发`);
}

// 结局判定：手工构造终局状态
console.log('▶ 结局判定');
function forcedState(patch) {
  const base = logic.startLife('middle', 1);
  base.pending = null;
  return Object.assign(base, patch);
}
let s = forcedState({ age: 100, alive: true, health: 50 });
logic.endLife(s);
assert(s.endingId === 'centenarian', '百岁应判百岁人瑞');
s = forcedState({ age: 22, alive: false, health: 50, money: 0 });
logic.endLife(s);
assert(s.endingId === 'young-death', '早逝应判英年早逝');
s = forcedState({ age: 60, alive: true, health: 0, money: 100 });
logic.endLife(s);
assert(s.endingId === 'exhausted', '健康归零应判积劳成疾');
s = forcedState({ age: 60, alive: true, health: 60, money: 20000, holdings: { stockShares: 0, houseCount: 0, business: 0 }, market: { index: 1000, regime: 'sideways', housePrice: 100 } });
logic.endLife(s);
assert(s.endingId === 'tycoon', '两亿现金应判一代富豪');
s = forcedState({ age: 70, alive: true, health: 70, smart: 90, money: 100, flags: ['degreeGood'], holdings: { stockShares: 0, houseCount: 0, business: 0 }, market: { index: 1000, regime: 'sideways', housePrice: 100 } });
logic.endLife(s);
assert(s.endingId === 'sage', '高智力名校应判学界泰斗');
s = forcedState({ age: 65, alive: true, health: 70, happy: 70, money: 50, flags: ['married', 'kids'], holdings: { stockShares: 0, houseCount: 0, business: 0 }, market: { index: 1000, regime: 'sideways', housePrice: 100 } });
logic.endLife(s);
assert(s.endingId === 'family', '已婚已育高快乐应判家庭美满');
s = forcedState({ age: 66, alive: true, health: 60, money: 1, flags: [], holdings: { stockShares: 0, houseCount: 0, business: 0 }, market: { index: 1000, regime: 'sideways', housePrice: 100 } });
logic.endLife(s);
assert(s.endingId === 'poor', '一贫如洗应判潦倒一生');

// 评分与成就
console.log('▶ 评分与成就');
s = forcedState({ age: 75, alive: false, ended: false, health: 70, smart: 80, charm: 60, happy: 70, money: 500, chronicle: Array.from({ length: 10 }, (_, i) => ({ age: i * 7, text: `第${i}件大事` })), flags: ['married', 'kids', 'degreeGood'], holdings: { stockShares: 400, houseCount: 1, business: 2 }, market: { index: 1200, regime: 'sideways', housePrice: 120 } });
const score = logic.lifeScore(s);
assert(score > 50 && score <= 100, `评分异常: ${score}`);
const ach = logic.achievements(s);
assert(ach.includes('儿孙满堂') && ach.includes('实业有成') && ach.includes('金榜题名'), `成就缺失: ${JSON.stringify(ach)}`);
assert(logic.totalAssets(s) > 500, '总资产应大于现金');

// 投资闭环：股票买入按指数折算份额，市值随指数变动
console.log('▶ 投资闭环');
s = logic.startLife('wealthy', 99);
s.market.index = 1000;
const before = s.money;
// 直接走一次带投资效果的年度推进：构造 pending 事件
s.pending = { id: 'test-invest', stage: 'young', text: '', choices: [{ text: '', effect: { stock: 100 }, result: '' }] };
logic.choose(s, 0);
// 买入扣款 100，年度推进还会结算存款利息（2% 取整）
assert(s.money === before - 100 + Math.floor((before - 100) * 0.02), '买入股票扣款/利息结算不对');
assert(s.holdings.stockShares > 0, '买入未形成份额');
const sv1 = logic.totalAssets(s);
// 推进多年看市值随指数变化（份额不变时市值与指数同向）
const shares = s.holdings.stockShares;
s.pending = { id: 'test-wait', stage: 'young', text: '', choices: [{ text: '', effect: {}, result: '' }] };
logic.choose(s, 0);
const expectedDir = s.market.index > 1000 ? 1 : s.market.index < 1000 ? -1 : 0;
const actualDir = Math.sign(s.holdings.stockShares * s.market.index / 1000 - shares);
if (expectedDir !== 0) assert(actualDir === expectedDir, '股市涨跌与市值方向不一致');

// 进度存档
console.log('▶ 进度存档');
const memStore = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
let p = P.loadProgress(memStore);
assert(p.endings.length === 0, '空存档应无结局');
p = P.recordEnding(p, 'tycoon');
p = P.recordEnding(p, 'tycoon');
assert(p.endings.length === 1, '重复结局不应重复记录');
P.saveProgress(memStore, p);
assert(JSON.parse(memStore.data['mqdq-life-progress']).endings[0] === 'tycoon', '存档未写入');
memStore.data['mqdq-life-progress'] = '{broken';
assert(P.loadProgress(memStore).endings.length === 0, '损坏存档未安全回退');

// 非法输入
console.log('▶ 输入校验');
s = logic.startLife('town', 5);
threw = false;
try { logic.choose(s, 99); } catch { threw = true; }
assert(threw, '选项越界未抛错');
threw = false;
try { logic.choose(s, 0); logic.endLife(s); logic.choose(s, 0); } catch { threw = true; }
assert(threw, '结束后再选择未抛错');

rmSync(dir, { recursive: true, force: true });
if (failed) { console.error(`\n✗ ${failed} 项失败`); process.exit(1); }
console.log('\n✓ 全部通过');
