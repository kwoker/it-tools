// 猜词游戏 · 实际可玩性自测（Headless Chrome + CDP，驱动真实页面交互）
// 启动前置：npm run dev（或 astro dev --port 4321）
// 验证：词库加载、输入猜测出百分比、功能按钮、模式切换、弹层
// 用法：node scripts/test-guessword-play.mjs

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

const PAGE = process.env.GW_URL || 'http://localhost:4321/toys/guessword/';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

let failed = 0;
const assert = (cond, msg) => { if (!cond) { failed++; console.error('  ✗', msg); } else console.log('  ✓', msg); };

// —— 启动 Chrome（headless + 远程调试）——
const dir = mkdtempSync(join(tmpdir(), 'gw-chrome-'));
const port = 9333;
const chrome = spawn(CHROME, [
  '--headless=new', '--remote-debugging-port=' + port,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu',
  '--user-data-dir=' + join(dir, 'profile'), 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 等 CDP 就绪并拿 ws url */
async function cdpTarget() {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const tabs = await res.json();
      const page = tabs.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* 未就绪继续等 */ }
    await sleep(200);
  }
  throw new Error('CDP 未就绪');
}

// —— 简易 CDP 客户端 ——
function connect(wsUrl) {
  const ws = new WebSocket(wsUrl, { perMessageDeflate: false });
  let id = 0;
  const pending = new Map();
  ws.on('message', (data) => {
    const msg = JSON.parse(data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  const send = (method, params = {}) => new Promise((resolve) => {
    const mid = ++id;
    pending.set(mid, resolve);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const ready = new Promise((r) => ws.on('open', r));
  return { ready, send, close: () => ws.close() };
}

/** 在页面里求值（async 表达式），返回值或抛异常 */
async function evaluate(client, expr) {
  const res = await client.send('Runtime.evaluate', {
    expression: expr,
    awaitPromise: true,
    returnByValue: true,
  });
  if (res.result?.exceptionDetails) {
    throw new Error('页面求值异常: ' + JSON.stringify(res.result.exceptionDetails.exception?.description || res.result.exceptionDetails.text));
  }
  return res.result?.result?.value;
}

try {
  await chromeReady();
  const wsUrl = await cdpTarget();
  const client = connect(wsUrl);
  await client.ready;
  await client.send('Runtime.enable');
  await client.send('Page.enable');

  console.log('打开页面：', PAGE);
  await client.send('Page.navigate', { url: PAGE });
  // 等词库加载（fetch vectors.bin ~1MB）
  await sleep(4000);

  // 1. 页面结构
  console.log('\n[1] 页面结构');
  const title = await evaluate(client, `document.querySelector('#gw-stage h1')?.textContent`);
  assert(title === '我要做高手', `标题渲染（${title}）`);
  const rows0 = await evaluate(client, `document.querySelectorAll('#gw-list .gw-row').length`);
  assert(rows0 === 0, `初始猜测列表为空（${rows0}）`);

  // 2. 词库加载（input 未 disabled 说明 init 完成）
  console.log('\n[2] 词库加载');
  const loaded = await evaluate(client, `!document.getElementById('gw-input').disabled`);
  assert(loaded, '词库加载完成（输入框可用）');
  const resultText = await evaluate(client, `document.getElementById('gw-result').textContent`);
  assert(!resultText.includes('失败') && !resultText.includes('加载'), `无加载错误（${resultText.slice(0, 30)}）`);

  // 3. 输入猜测出百分比
  console.log('\n[3] 输入猜测');
  const stepsBefore = await evaluate(client, `+document.getElementById('gw-steps').textContent`);
  // 用一个常见词猜（肯定在词库里）
  await evaluate(client, `(() => {
    const inp = document.getElementById('gw-input');
    inp.value = '苹果';
    document.getElementById('gw-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await sleep(600);
  const rows1 = await evaluate(client, `document.querySelectorAll('#gw-list .gw-row').length`);
  assert(rows1 === 1, `猜一次后列表 1 条（${rows1}）`);
  const pctText = await evaluate(client, `document.querySelector('#gw-list .gw-row .gw-pct')?.textContent`);
  const pctVal = parseFloat(pctText);
  assert(!isNaN(pctVal) && pctVal >= 0 && pctVal <= 100, `百分比合法（${pctText}）`);
  const stepsAfter = await evaluate(client, `+document.getElementById('gw-steps').textContent`);
  assert(stepsAfter === stepsBefore - 1, `步数 -1（${stepsBefore}→${stepsAfter}）`);
  // 温度条着色（bar-fill 有内联背景色，浏览器返回 rgb() 形式）
  const barColor = await evaluate(client, `document.querySelector('#gw-list .gw-bar-fill')?.style.background || document.querySelector('#gw-list .gw-bar-fill')?.style.backgroundColor`);
  assert(barColor && (barColor.includes('rgb') || barColor.includes('hsl')), `温度条着色（${barColor}）`);

  // 4. 词库外词 → 0%（列表按 pct 降序，0% 在末尾，按词定位）
  console.log('\n[4] 词库外词');
  await evaluate(client, `(() => {
    const inp = document.getElementById('gw-input');
    inp.value = 'zzz不存在的词qqq';
    document.getElementById('gw-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await sleep(500);
  const unkPct = await evaluate(client, `(() => {
    const rows = [...document.querySelectorAll('#gw-list .gw-row')];
    const r = rows.find((x) => x.querySelector('.gw-word')?.textContent === 'zzz不存在的词qqq');
    return r?.querySelector('.gw-pct')?.textContent;
  })()`);
  assert(unkPct === '0.0000%', `词库外词 0.0000%（${unkPct}）`);

  // 5. 功能按钮：加步数
  console.log('\n[5] 加步数');
  const s1 = await evaluate(client, `+document.getElementById('gw-steps').textContent`);
  await evaluate(client, `document.getElementById('gw-add').click()`);
  await sleep(300);
  const s2 = await evaluate(client, `+document.getElementById('gw-steps').textContent`);
  assert(s2 === s1 + 10, `加步 +10（${s1}→${s2}）`);

  // 6. 提示弹层
  console.log('\n[6] 看提示');
  await evaluate(client, `document.getElementById('gw-hint').click()`);
  await sleep(400);
  const modalOpen = await evaluate(client, `!document.getElementById('gw-modal').hidden`);
  assert(modalOpen, '提示弹层打开');
  const hintText = await evaluate(client, `document.getElementById('gw-modal-body')?.textContent`);
  assert(hintText && hintText.length > 0, `提示有内容（${hintText.slice(0, 30)}）`);
  const hintsLeft = await evaluate(client, `+document.getElementById('gw-hint-left').textContent`);
  assert(hintsLeft === 2, `提示剩余 -1（${hintsLeft}）`);
  await evaluate(client, `document.getElementById('gw-modal-close').click()`);
  await sleep(200);

  // 7. 模式切换（成语）
  console.log('\n[7] 切换成语模式');
  await evaluate(client, `document.getElementById('gw-mode-idiom').click()`);
  await sleep(600);
  const modeLabel = await evaluate(client, `document.getElementById('gw-mode-label').textContent`);
  assert(modeLabel === '成语模式', `模式标签切换（${modeLabel}）`);
  const rowsAfterSwitch = await evaluate(client, `document.querySelectorAll('#gw-list .gw-row').length`);
  assert(rowsAfterSwitch === 0, `切模式后列表清空（${rowsAfterSwitch}）`);

  // 8. 换新词
  console.log('\n[8] 换新词');
  await evaluate(client, `document.getElementById('gw-mode-normal').click()`);
  await sleep(500);
  await evaluate(client, `document.getElementById('gw-guess').disabled = false;`);
  const t1 = await evaluate(client, `document.getElementById('gw-mode-label').textContent`);
  await evaluate(client, `document.getElementById('gw-new').click()`);
  await sleep(400);
  assert(t1 === '普通模式', '回到普通模式');

  // 9. XSS 防护（输入含 HTML 标签的词不被执行）
  console.log('\n[9] XSS 防护');
  await evaluate(client, `(() => {
    const inp = document.getElementById('gw-input');
    inp.value = '<img src=x onerror=window.__xss=1>';
    document.getElementById('gw-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);
  await sleep(500);
  const xss = await evaluate(client, `window.__xss`);
  assert(!xss, 'HTML 标签输入未被执行（转义生效）');

  await client.close();
  console.log('\n' + (failed === 0 ? '✓ 页面可玩性自测全部通过' : `✗ ${failed} 项失败`));
} catch (err) {
  console.error('自测异常：', err.message);
  failed++;
} finally {
  chrome.kill();
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* Chrome 退出慢时目录暂占，忽略 */ }
}
process.exit(failed === 0 ? 0 : 1);

async function chromeReady() { await sleep(800); }
