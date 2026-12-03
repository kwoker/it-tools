// 妃子晋升自测：esbuild 打包 TS 逻辑层直接跑 node，不引入测试框架
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'palace-test-'));
const out = join(dir, 'logic.mjs');
await build({ entryPoints: ['src/games/palace/engine.ts'], outfile: out, bundle: true, format: 'esm', platform: 'neutral' });
const logic = await import(pathToFileURL(out).href);

const pOut = join(dir, 'progress.mjs');
await build({ entryPoints: ['src/games/palace/progress.ts'], outfile: pOut, bundle: true, format: 'esm', platform: 'neutral' });
const P = await import(pathToFileURL(pOut).href);

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('  ✗', msg); }
}

const ORIGINS = ['official', 'merchant', 'humble', 'fallen'];

// 开局
console.log('▶ 开局');
for (const o of ORIGINS) {
  const s = logic.startPalace(o, 42);
  assert(s.pending.length === 3, `${o} 开局手牌不为三张`);
  assert(s.rank === 0 && !s.ended, `${o} 开局状态不对`);
  assert([s.beauty, s.cunning, s.favor, s.network, s.prestige, s.emperor, s.dowager].every((v) => v >= 0 && v <= 100), `${o} 初始数值越界`);
}
let threw = false;
try { logic.startPalace('eunuch', 1); } catch { threw = true; }
assert(threw, '未知出身未抛错');

// 手牌去重：三张卡 id 互不相同
console.log('▶ 手牌');
for (let i = 0; i < 50; i++) {
  const s = logic.startPalace('official', i);
  const ids = s.pending.map((e) => e.id);
  assert(new Set(ids).size === 3, `发牌重复: ${JSON.stringify(ids)}`);
}

// 确定性
console.log('▶ 确定性');
function runFixed(origin, seed, pickFn) {
  let s = logic.startPalace(origin, seed);
  let guard = 0;
  while (!s.ended) {
    const cardIdx = pickFn(s);
    logic.pickCard(s, cardIdx, 0);
    if (++guard > 100) { assert(false, '回合数超限未结束'); break; }
  }
  return s;
}
const a = runFixed('humble', 88, () => 0);
const b = runFixed('humble', 88, () => 0);
assert(JSON.stringify(a) === JSON.stringify(b), '同 seed 两次模拟不一致');

// 全程随机模拟：300 局走完，校验不变量与结局分布
console.log('▶ 全程随机模拟（300 局）');
const endings = {};
for (let i = 0; i < 300; i++) {
  const origin = ORIGINS[i % ORIGINS.length];
  let s = logic.startPalace(origin, i * 17 + 3);
  let guard = 0;
  while (!s.ended) {
    logic.pickCard(s, Math.floor(Math.random() * s.pending.length), Math.floor(Math.random() * 2));
    assert([s.beauty, s.cunning, s.favor, s.network, s.prestige, s.emperor, s.dowager, s.downfall].every((v) => v >= 0 && v <= 100), `第 ${i} 局数值越界`);
    assert(s.rank >= 0 && s.rank <= 8, `第 ${i} 局品级越界: ${s.rank}`);
    assert(s.turn <= 60, `第 ${i} 局回合数超限`);
    if (++guard > 100) { assert(false, `第 ${i} 局未结束`); break; }
  }
  assert(s.ended && s.endingId, `第 ${i} 局未出结局`);
  endings[s.endingId] = (endings[s.endingId] ?? 0) + 1;
}
console.log('  结局分布:', endings);
assert(Object.keys(endings).length >= 4, '结局种类过少');

// 晋升考核：满足门槛必须晋位
console.log('▶ 晋升考核');
let s = logic.startPalace('official', 1);
s.pending = [{ id: 'test', tier: 'low', text: '', choices: [{ text: '', effect: { favor: 60, emperor: 60, beauty: 40, network: 40, prestige: 40 }, result: '' }] }];
// 推到考核回合：连打 5 回合加数值
for (let i = 0; i < 5; i++) {
  s.pending = [{ id: `test-${i}`, tier: 'low', text: '', choices: [{ text: '', effect: { favor: 15, emperor: 15, beauty: 5, network: 5, prestige: 5 }, result: '' }] }];
  const r = logic.pickCard(s, 0, 0);
  if (i === 4) assert(r.promotion.includes('晋位答应'), `满数值未晋升: ${r.promotion}`);
}
assert(s.rank === 1, '考核后品级应为答应');

// 跌级：堕落值过高被参降位
console.log('▶ 跌级');
s = logic.startPalace('official', 2);
s.rank = 2;
s.downfall = 90;
s.turn = 4;
s.pending = [{ id: 'test-d', tier: 'low', text: '', choices: [{ text: '', effect: { downfall: 0 }, result: '' }] }];
const r = logic.pickCard(s, 0, 0);
assert(s.rank === 1 && r.promotion.includes('降为'), '堕落值过高未降位');
assert(s.downfall <= 60, '降位后堕落值未缓解');

// 立即结局：自请出宫
console.log('▶ 立即结局');
s = logic.startPalace('fallen', 3);
s.pending = [{ id: 'test-end', tier: 'special', text: '', choices: [{ text: '', effect: { flags: ['ending:leave'] }, result: '' }] }];
logic.pickCard(s, 0, 0);
assert(s.ended && s.endingId === 'leave', '自请出宫未触发结局');

// 太后线：先帝驾崩事件只在高位发牌时出现（发牌后强制高位需重新发牌）
console.log('▶ 太后线门槛');
let seenEmperorDeath = false;
for (let i = 0; i < 300; i++) {
  const st = logic.startPalace('official', 1000 + i);
  st.rank = 7;
  logic.drawCards(st);
  const sp = logic.startPalace('official', 1000 + i);
  sp.rank = 1;
  logic.drawCards(sp);
  if (st.pending.some((e) => e.id === 's-emperor-death')) seenEmperorDeath = true;
  assert(sp.pending.every((e) => e.id !== 's-emperor-death'), '低位手牌出现了先帝驾崩事件');
}
assert(seenEmperorDeath, '300 次高位发牌均未出现先帝驾崩（概率过低）');

// 自请出宫门槛：圣眷尚在且未堕落时不出现出宫事件
console.log('▶ 出宫门槛');
let leaveBlocked = true;
for (let i = 0; i < 200; i++) {
  const st = logic.startPalace('official', 2000 + i);
  st.emperor = 80;
  st.downfall = 10;
  logic.drawCards(st);
  if (st.pending.some((e) => e.id === 's-leave')) { leaveBlocked = false; break; }
}
assert(leaveBlocked, '圣眷在身却出现自请出宫事件');

// 结局判定映射
console.log('▶ 结局判定');
s = logic.startPalace('official', 9);
s.rank = 8; s.downfall = 20;
logic.endPalace(s);
assert(s.endingId === 'empress', '低堕落皇后应判君临后宫');
s = logic.startPalace('official', 10);
s.rank = 8; s.downfall = 70;
logic.endPalace(s);
assert(s.endingId === 'empress-lonely', '高堕落皇后应判孤家寡人');
s = logic.startPalace('official', 11);
s.rank = 3;
logic.endPalace(s);
assert(s.endingId === 'retire-mid', '贵人应判相安无事');
s = logic.startPalace('official', 12);
s.downfall = 100;
logic.endPalace(s);
assert(s.endingId === 'execution', '堕落满值应判赐死');

// 输入校验
console.log('▶ 输入校验');
s = logic.startPalace('town-orig' in {} ? 'official' : 'official', 5);
threw = false;
try { logic.pickCard(s, 9, 0); } catch { threw = true; }
assert(threw, '手牌越界未抛错');
threw = false;
try { logic.pickCard(s, 0, 9); } catch { threw = true; }
assert(threw, '选项越界未抛错');
logic.pickCard(s, 0, 0);
threw = false;
try { logic.pickCard(s, 0, 0); } catch { threw = true; }
assert(!threw, '第二轮合法选择不应抛错');

// 进度存档
console.log('▶ 进度存档');
const memStore = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
let p = P.loadProgress(memStore);
p = P.recordEnding(p, 'empress');
p = P.recordEnding(p, 'empress');
assert(p.endings.length === 1, '重复结局不应重复记录');
P.saveProgress(memStore, p);
assert(JSON.parse(memStore.data['mqdq-palace-progress']).endings[0] === 'empress', '存档未写入');
memStore.data['mqdq-palace-progress'] = 'oops';
assert(P.loadProgress(memStore).endings.length === 0, '损坏存档未安全回退');

rmSync(dir, { recursive: true, force: true });
if (failed) { console.error(`\n✗ ${failed} 项失败`); process.exit(1); }
console.log('\n✓ 全部通过');
