// 猜词游戏 · 页面脚本（渲染层）：加载词向量、绑定 UI、消费逻辑层引擎
// 约定：逻辑在 src/games/guessword/（纯 TS），这里只做 DOM 渲染与事件绑定
// 动态插入的 DOM 样式走 :global()（Astro scoped CSS 对 JS DOM 无效，项目踩过的坑）

import type { GameState, GameMode, VectorData } from '../../games/guessword/types';
import { CONFIG } from '../../games/guessword/config';
import { Rng, beijingDate } from '../../games/guessword/rng';
import { createEngine, newNormalGame, newIdiomGame, newDailyGame, guessWord, addSteps, revealAnswer, getHint, restoreRng, review, sortedGuesses, shareText, syncRng } from '../../games/guessword/engine';
import { fetchVectors } from '../../games/guessword/loader';
import { loadProgress, saveProgress, recordGame } from '../../games/guessword/progress';
import { webStore } from '../../games/guessword/storage';

// —— DOM 引用 ——
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stepsEl = $('gw-steps');
const hintsEl = $('gw-hints');
const streakEl = $('gw-streak');
const streakWrap = $('gw-streak-wrap');
const modeLabel = $('gw-mode-label');
const tipEl = $('gw-tip');
const hintLeftEl = $('gw-hint-left');
const totalWinsEl = $('gw-total-wins');
const totalGamesEl = $('gw-total-games');
const dailyStatusEl = $('gw-daily-status');
const inputEl = $('gw-input') as HTMLInputElement;
const formEl = $('gw-form') as HTMLFormElement;
const resultEl = $('gw-result');
const listEl = $('gw-list');
const hintBtn = $('gw-hint');
const addBtn = $('gw-add');
const newBtn = $('gw-new');
const revealBtn = $('gw-reveal');
const modeBtns: Record<GameMode, HTMLElement> = {
  normal: $('gw-mode-normal'),
  idiom: $('gw-mode-idiom'),
  daily: $('gw-mode-daily'),
};
const modal = $('gw-modal');
const modalTitle = $('gw-modal-title');
const modalBody = $('gw-modal-body');
const modalClose = $('gw-modal-close');

// —— 全局状态 ——
let vectors: VectorData | null = null;
let engine: ReturnType<typeof createEngine> | null = null;
let state: GameState | null = null;
let rng: Rng | null = null;
let progress = loadProgress(webStore);

/** 温度条颜色：pct 冷→暖着色（HSL 色相从冷蓝 210 到暖红 0） */
function tempColor(pct: number): string {
  const t = Math.max(0, Math.min(1, pct / 100));
  const hue = CONFIG.TEMP_HUE_COLD + (CONFIG.TEMP_HUE_WARM - CONFIG.TEMP_HUE_COLD) * t;
  const sat = 30 + 50 * t; // 越暖越饱和
  const light = 55 + 5 * (1 - t); // 冷色略亮
  return `hsl(${hue}, ${sat}%, ${light}%)`;
}

/** 打开弹层 */
function openModal(title: string, html: string): void {
  modalTitle.textContent = title;
  modalBody.innerHTML = html;
  modal.hidden = false;
}

/** 关闭弹层 */
function closeModal(): void {
  modal.hidden = true;
}

/** 渲染猜测列表（按 pct 降序） */
function renderList(): void {
  if (!state) return;
  const sorted = sortedGuesses(state);
  listEl.innerHTML = '';
  for (const g of sorted) {
    const row = document.createElement('div');
    row.className = 'gw-row' + (g.pct >= 100 ? ' hit' : '');
    const color = tempColor(g.pct);
    row.innerHTML = `
      <span class="gw-word">${escapeHtml(g.word)}</span>
      <span class="gw-pct">${g.pct.toFixed(CONFIG.PCT_DECIMALS)}%</span>
      <span class="gw-bar"><span class="gw-bar-fill" style="width:${g.pct}%;background:${color}"></span></span>
    `;
    listEl.appendChild(row);
  }
}

/** HTML 转义（防 XSS，用户输入会插入 DOM） */
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c);
}

/** 同步 HUD 显示 */
function syncHud(): void {
  if (!state) return;
  stepsEl.textContent = String(state.steps);
  const hintsLeft = Math.max(0, CONFIG.MAX_HINTS - state.hintsUsed);
  hintsEl.textContent = String(hintsLeft);
  hintLeftEl.textContent = String(hintsLeft);
  hintBtn.disabled = hintsLeft === 0 || state.over;
  addBtn.disabled = state.over && state.endReason !== 'exhausted';
  revealBtn.disabled = state.over;
  inputEl.disabled = state.over;
  $('gw-guess').disabled = state.over;
  modeLabel.textContent = modeLabelOf(state.mode);
  streakWrap.style.display = state.mode === 'daily' ? '' : 'none';
  streakEl.textContent = String(progress.dailyStreak);
  totalWinsEl.textContent = String(progress.totalWins);
  totalGamesEl.textContent = String(progress.totalGames);
  dailyStatusEl.textContent = dailyStatusText();
}

function modeLabelOf(mode: GameMode): string {
  return mode === 'normal' ? '普通模式' : mode === 'idiom' ? '成语模式' : '每日一词';
}

function dailyStatusText(): string {
  const today = beijingDate();
  const rec = progress.daily[today];
  if (!rec) return '未猜';
  if (rec.won) return `猜中（${rec.steps} 步）`;
  if (rec.revealed) return '看了答案';
  return '未猜中';
}

/** 渲染结果提示（猜测后） */
function showResult(hit: boolean, pct: number, word: string, over: boolean): void {
  if (hit) {
    resultEl.innerHTML = `<span class="good">🎉 猜中了！「${escapeHtml(word)}」就是目标词</span>`;
    return;
  }
  if (over && state?.endReason === 'exhausted') {
    resultEl.innerHTML = `<span class="warn">步数耗尽，本局结束。目标词是「${escapeHtml(state.target)}」。可点「加步数」继续或「换新词」。</span>`;
    return;
  }
  const label = pct === 0 ? '词库里没有这个词（0%）' : `${pct.toFixed(CONFIG.PCT_DECIMALS)}%`;
  resultEl.textContent = `「${word}」关联度：${label}`;
}

/** 开始新局 */
function startGame(mode: GameMode, date = ''): void {
  if (!engine) return;
  rng = new Rng(Date.now() & 0xffffffff); // 玩家侧随机流用当前时间做种子（每日模式选词与它无关）
  if (mode === 'normal') state = newNormalGame(engine, rng);
  else if (mode === 'idiom') state = newIdiomGame(engine, rng);
  else state = newDailyGame(engine, date || beijingDate());
  listEl.innerHTML = '';
  resultEl.textContent = '';
  tipEl.textContent = mode === 'daily'
    ? `每日一词（${state.day}）：全站同题，30 步内猜中。`
    : mode === 'idiom'
      ? '成语模式：目标词是一个四字成语。'
      : '输入一个中文词，看它和隐藏目标词有多相关。数值越大越接近。';
  syncHud();
  saveState();
}

/** 保存当前局状态到 localStorage */
function saveState(): void {
  if (state) webStore.set(CONFIG.STATE_KEY, JSON.stringify(state));
  saveProgress(webStore, progress);
}

/** 从 localStorage 恢复当前局 */
function restoreState(): boolean {
  const raw = webStore.get(CONFIG.STATE_KEY);
  if (!raw) return false;
  try {
    const s = JSON.parse(raw) as GameState;
    if (!s.target || !Array.isArray(s.guesses)) return false;
    state = s;
    rng = restoreRng(state);
    renderList();
    syncHud();
    return true;
  } catch {
    return false;
  }
}

/** 结束本局：记录进度 + 弹复盘 */
function endGame(): void {
  if (!state) return;
  progress = recordGame(progress, state);
  saveProgress(webStore, progress);
  syncHud();
  // 复盘：距离目标最近的 10 个词
  if (vectors && engine) {
    const top = review(vectors, state.target);
    const rows = top.map((r) => `<div class="gw-review-item"><span>${escapeHtml(r.word)}</span><span>${r.pct.toFixed(2)}%</span></div>`).join('');
    const share = shareText(state);
    const showShare = state.mode === 'daily' || state.endReason === 'win';
    openModal(
      state.endReason === 'win' ? '猜中了！' : '本局结束',
      `
        <p>目标词：<b>${escapeHtml(state.target)}</b>${state.endReason === 'win' ? `（用了 ${state.guesses.length} 步）` : ''}</p>
        <h3 style="margin:12px 0 4px;font-size:0.95rem">距离目标最近的 10 个词</h3>
        <div class="gw-review-list">${rows}</div>
        ${showShare ? `<h3 style="margin:12px 0 4px;font-size:0.95rem">战绩图</h3><pre class="gw-share-pre">${escapeHtml(share)}</pre><button class="gw-btn gw-copy-btn" id="gw-copy" type="button">复制战绩图</button>` : ''}
      `,
    );
    if (showShare) {
      const copyBtn = $('gw-copy');
      copyBtn?.addEventListener('click', () => {
        navigator.clipboard.writeText(share).then(() => {
          copyBtn.textContent = '已复制';
          setTimeout(() => { copyBtn.textContent = '复制战绩图'; }, 2000);
        });
      });
    }
  }
  saveState();
}

/** 猜一次 */
function doGuess(): void {
  if (!state || !vectors || !rng || state.over) return;
  const word = inputEl.value.trim();
  if (!word) return;
  const ev = guessWord(state, word, vectors);
  inputEl.value = '';
  inputEl.focus();
  renderList();
  showResult(ev.hit, ev.record.pct, word, ev.over);
  if (ev.over) endGame();
  else saveState();
  syncHud();
}

/** 看提示 */
function doHint(): void {
  if (!state || !vectors || !rng || state.over) return;
  const h = getHint(state, vectors, rng, engine!);
  if (!h) return;
  syncRng(state, rng);
  openModal('提示', `<div class="gw-hint-text">${escapeHtml(h.text)}</div><p class="gw-tip" style="margin-top:8px">剩余提示次数：${CONFIG.MAX_HINTS - state.hintsUsed}</p>`);
  saveState();
  syncHud();
}

/** 加步数（本期直接 +10，未来接看广告逻辑在此处替换） */
function doAddSteps(): void {
  if (!state) return;
  addSteps(state);
  resultEl.innerHTML = `<span class="good">步数 +${CONFIG.ADD_STEPS}，当前 ${state.steps} 步</span>`;
  saveState();
  syncHud();
}

/** 换新词（保持当前模式） */
function doNewGame(): void {
  if (!state) return;
  if (state.mode === 'daily') {
    // 每日模式换新词 = 重新开始今天的每日局（目标词不变，因为按日期种子固定）
    startGame('daily', state.day);
  } else {
    startGame(state.mode);
  }
}

/** 看答案 */
function doReveal(): void {
  if (!state || state.over) return;
  revealAnswer(state);
  renderList();
  endGame();
}

/** 切换模式 */
function switchMode(mode: GameMode): void {
  for (const [m, btn] of Object.entries(modeBtns)) btn.classList.toggle('active', m === mode);
  startGame(mode);
}

// —— 事件绑定 ——
formEl.addEventListener('submit', (e) => { e.preventDefault(); doGuess(); });
hintBtn.addEventListener('click', doHint);
addBtn.addEventListener('click', doAddSteps);
newBtn.addEventListener('click', doNewGame);
revealBtn.addEventListener('click', doReveal);
modalClose.addEventListener('click', closeModal);
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) closeModal(); });
for (const [mode, btn] of Object.entries(modeBtns)) {
  btn.addEventListener('click', () => switchMode(mode as GameMode));
}

// —— 初始化：加载词向量 → 恢复或开新局 ——
async function init(): Promise<void> {
  resultEl.textContent = '正在加载词库…';
  try {
    vectors = await fetchVectors('/data/guessword', 'vocab', 128);
  } catch (err) {
    resultEl.textContent = '词库加载失败，请刷新重试。';
    console.error('词向量加载失败', err);
    return;
  }
  const targets: string[] = await (await fetch('/data/guessword/targets.json')).json();
  const idioms: string[] = await (await fetch('/data/guessword/idioms.json')).json();
  engine = createEngine(targets, idioms);

  // 恢复上局（若同模式且未结束），否则开新局
  if (!restoreState() || state!.over) {
    startGame('normal');
  } else {
    syncHud();
  }
  inputEl.focus();
}

init();
