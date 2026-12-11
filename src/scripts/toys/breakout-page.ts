// 打格子 · 页面渲染与交互层：Canvas 2D 渲染 + 事件消费（粒子/震屏/音效/震动）+ 指针拖拽
// 逻辑全部在 src/games/breakout/（纯 TS 零 DOM），这里只做呈现；世界坐标 100×140 letterbox 适配

import { createGame, step, spawnPowerupNow } from '../../games/breakout/engine';
import { WORLD, FIREWORK_BALLS, AIM } from '../../games/breakout/config';
import { BreakoutAudio } from '../../games/breakout/audio';
import { webStore } from '../../games/breakout/storage';
import { loadProgress, saveProgress, recordRun, type BreakoutProgress } from '../../games/breakout/progress';
import type { GameState, GameEvent, Brick } from '../../games/breakout/types';

const $ = (id: string) => document.getElementById(id)!;
const canvas = $('bk-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const audio = new BreakoutAudio();

let progress: BreakoutProgress = loadProgress(webStore);
let game: GameState = createGame(1);

// ── 视口：画布物理像素 + 世界坐标 letterbox 变换 ──
let viewW = 0, viewH = 0, dpr = 1;
let scale = 1, ox = 0, oy = 0; // 世界 → 画布：screen = world * scale + offset
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(300, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(400, Math.round(canvas.clientHeight * dpr));
  if (canvas.width === w && canvas.height === h) return; // 同值赋值也会重置缓冲
  canvas.width = w;
  canvas.height = h;
  viewW = w; viewH = h;
  scale = Math.min(w / WORLD.w, h / WORLD.h);
  ox = (w - WORLD.w * scale) / 2;
  oy = (h - WORLD.h * scale) / 2;
}
new ResizeObserver(resize).observe(canvas.parentElement ?? canvas);
resize();

/** 屏幕坐标 → 世界坐标 */
function toWorld(clientX: number, clientY: number): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width * viewW - ox) / scale,
    y: ((clientY - rect.top) / rect.height * viewH - oy) / scale,
  };
}

// ── 输入：指针拖拽 + 键盘（方向键 / 空格 / ESC）──
// 口径：发射前（aim）拖动 = 瞄准角度（不动栏杆）；发射后拖动 = 移动栏杆
let paddleTarget: number | null = null; // play 阶段栏杆目标 x
let aimX: number | null = null; // 指针世界坐标（瞄准用，engine 相对球算角）
let aimY: number | null = null;
let launchPending = false;
const keys = new Set<string>();

canvas.addEventListener('pointermove', (e) => {
  const w = toWorld(e.clientX, e.clientY);
  paddleTarget = w.x;
  aimX = w.x; aimY = w.y;
});
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  const w = toWorld(e.clientX, e.clientY);
  paddleTarget = w.x;
  aimX = w.x; aimY = w.y;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointerup', () => {
  // 松手 = 按当前瞄准角度发射（aim 阶段）；play 阶段松手无操作
  if (game.phase === 'aim') launchPending = true;
});

addEventListener('keydown', (e) => {
  if (document.documentElement.dataset.boss) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { toggleSettings(); return; }
  if (uiOpen()) return;
  if (k === 'arrowleft' || k === 'arrowright') { keys.add(k); e.preventDefault(); }
  if (k === ' ') { launchPending = true; e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

// ── 特效状态：粒子 / 震屏 / 白闪 ──
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; }
let particles: Particle[] = [];
let shakeT = 0, shakeAmp = 0;
let flashA = 0; // 清屏白闪

function spawnBurst(x: number, y: number, color: string, n: number, power = 26): void {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = power * (0.3 + Math.random() * 0.9);
    particles.push({
      x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 10,
      life: 0.5 + Math.random() * 0.4, max: 0.9,
      size: 0.5 + Math.random() * 0.9, color,
    });
  }
}

let lastVib = 0;
/** 轻震：iOS 无此 API 自动静默；限流防百球连震 */
function vibrate(ms: number, throttle = 90): void {
  const now = performance.now();
  if (now - lastVib < throttle) return;
  lastVib = now;
  try { navigator.vibrate?.(ms); } catch { /* 不支持忽略 */ }
}

// ── 事件消费：音效 / 震动 / 粒子 / 震屏 ──
const BRICK_COLORS: Record<string, string> = { normal: '#d99a55', hard: '#e5484d', steel: '#9aa5b1' };
function consumeEvents(events: GameEvent[]): void {
  for (const ev of events) {
    if (ev.type === 'launch') {
      audio.sfx('launch');
      vibrate(12);
      $('bk-hint').classList.add('off');
    } else if (ev.type === 'paddle') {
      audio.sfx('paddle');
      vibrate(8, 150);
    } else if (ev.type === 'hit') {
      audio.sfx('steel');
      vibrate(10, 120);
      shakeAmp = Math.max(shakeAmp, 1.2); shakeT = Math.max(shakeT, 0.12);
    } else if (ev.type === 'crack') {
      audio.sfx('crack');
      vibrate(18);
      spawnBurst(ev.x, ev.y, '#e5484d', 5, 18);
    } else if (ev.type === 'break') {
      audio.sfx('break');
      vibrate(14);
      spawnBurst(ev.x, ev.y, BRICK_COLORS[ev.brick] ?? '#fff', ev.brick === 'hard' ? 14 : 9);
      shakeAmp = Math.max(shakeAmp, 1.6); shakeT = Math.max(shakeT, 0.14);
      bumpScore();
    } else if (ev.type === 'catch') {
      audio.sfx(ev.kind === 'fission' ? 'fission' : 'catch');
      vibrate(40, 200);
      spawnBurst(ev.x, ev.y, ev.kind === 'fission' ? '#ff6ec7' : '#ffd166', 16, 34);
    } else if (ev.type === 'clear') {
      audio.sfx('clear');
      vibrate(80, 0);
      shakeAmp = 8; shakeT = 0.5;
      flashA = 0.55;
      // 清屏烟花：全场随机炸点
      for (let i = 0; i < 14; i++) {
        const hue = Math.floor(Math.random() * 360);
        spawnBurst(10 + Math.random() * 80, 10 + Math.random() * 80, `hsl(${hue} 90% 65%)`, 14, 40);
      }
    } else if (ev.type === 'over') {
      audio.sfx('lose');
      vibrate(120, 0);
      shakeAmp = 5; shakeT = 0.4;
      showSettlement(ev);
    }
  }
}

// ── HUD：只在变化时写 DOM（数字列 tabular-nums 防布局位移） ──
const hudCache = { level: -1, score: -1, balls: -1, combo: '', best: -1 };
function updateHud() {
  if (game.levelId !== hudCache.level) { hudCache.level = game.levelId; $('bk-level').textContent = String(game.levelId); }
  if (game.score !== hudCache.score) { hudCache.score = game.score; $('bk-score').textContent = String(game.score); }
  const balls = game.balls.length;
  if (balls !== hudCache.balls) { hudCache.balls = balls; $('bk-balls').textContent = String(balls); }
  const mul = Math.min(3, 1 + game.combo * 0.1);
  const comboText = `×${mul.toFixed(1)}`;
  if (comboText !== hudCache.combo) { hudCache.combo = comboText; $('bk-combo').textContent = comboText; }
  if (progress.bestScore !== hudCache.best) { hudCache.best = progress.bestScore; $('bk-best').textContent = String(progress.bestScore); }
}

/** 得分跳动反馈（WAAPI，不走 class+reflow） */
function bumpScore(): void {
  const el = $('bk-score');
  el.animate(
    [{ transform: 'scale(1.25)', color: '#fff3c4' }, { transform: 'scale(1)', color: '#ffd166' }],
    { duration: 220, easing: 'ease-out' },
  );
}

// ── 关卡横幅：进关仪式感 ──
let lastLevelShown = -1;
let bannerTimer = 0;
function checkLevelBanner() {
  if (game.levelId === lastLevelShown) return;
  lastLevelShown = game.levelId;
  const el = $('bk-banner');
  el.textContent = `第 ${game.levelId} 关`;
  el.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => { el.hidden = true; }, 1500);
}

// ── 结算弹层 ──
function showSettlement(ev: Extract<GameEvent, { type: 'over' }>): void {
  const wasBest = ev.score > progress.bestScore;
  progress = recordRun(progress, ev.score, ev.levelId);
  saveProgress(webStore, progress);
  updateHud();
  $('bk-over-score').textContent = String(ev.score);
  $('bk-over-level').textContent = String(ev.levelId);
  $('bk-over-time').textContent = `${Math.round(ev.levelTime)}s`;
  $('bk-over-peak').textContent = String(ev.peakBalls);
  ($('bk-over-best') as HTMLElement).hidden = !wasBest;
  // 留 0.5s 让失败震屏/粒子先落地，再弹结算
  setTimeout(() => { ($('bk-over') as HTMLElement).hidden = false; }, 500);
}

function retryLevel(): void {
  const lv = game.levelId;
  ($('bk-over') as HTMLElement).hidden = true;
  ($('bk-settings') as HTMLElement).hidden = true;
  startLevel(lv);
}

/** 开关一局（重开/重来统一入口）：重建状态 + 清特效 */
function startLevel(levelId: number): void {
  game = createGame(levelId);
  particles = [];
  shakeT = 0; flashA = 0;
  lastLevelShown = levelId;
  checkLevelBanner();
}

// ── 设置弹层（暂停） ──
let soundOn = true;
function uiOpen(): boolean {
  return !($('bk-settings') as HTMLElement).hidden || !($('bk-over') as HTMLElement).hidden;
}
function toggleSettings(): void {
  const panel = $('bk-settings') as HTMLElement;
  if (!panel.hidden) { panel.hidden = true; return; }
  if (!$('bk-over').hidden) return; // 结算弹层优先
  panel.hidden = false;
}
$('bk-settings-btn').addEventListener('click', toggleSettings);
// 作弊按钮：立即生成道具并生效（play 阶段点一次刷一波，狂点狂刷，无限制；aim/结算层时点无效）
$('bk-cheat-split').addEventListener('click', () => {
  audio.unlock();
  spawnPowerupNow(game, 'split');
});
$('bk-cheat-fission').addEventListener('click', () => {
  audio.unlock();
  spawnPowerupNow(game, 'fission');
});
$('bk-resume').addEventListener('click', () => { ($('bk-settings') as HTMLElement).hidden = true; });
$('bk-restart').addEventListener('click', retryLevel);
$('bk-retry').addEventListener('click', retryLevel);
$('bk-sound').addEventListener('click', () => {
  soundOn = !soundOn;
  audio.on = soundOn;
  $('bk-sound').textContent = soundOn ? '🔊 音效：开' : '🔇 音效：关';
  if (soundOn) audio.unlock();
});
// 切后台自动暂停
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !$('bk-over').hidden) return;
  if (document.hidden) ($('bk-settings') as HTMLElement).hidden = false;
});

// ── 渲染 ──
function rr(x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 单块格子：像素马赛克风——小圆角方块、顶部细高光、格间深缝；三态 + 闪白 + 抖动 + 裂纹
 *  视觉参数相对格子尺寸（dw/dh）计算，格子无论大小观感一致 */
function drawBrick(b: Brick): void {
  const w = b.w * scale, h = b.h * scale;
  let cx = b.x * scale + ox, cy = b.y * scale + oy;
  // 受击微缩放抖动
  let k = 1;
  if (b.shakeT > 0) {
    k = 1 + 0.12 * Math.min(1, b.shakeT / 0.18);
    cx += (Math.random() - 0.5) * 2.0;
    cy += (Math.random() - 0.5) * 2.0;
  }
  const dw = w * k, dh = h * k;
  const dx = cx - dw / 2, dy = cy - dh / 2;
  const r = Math.min(dw, dh) * 0.22; // 小圆角（像素方块观感）
  const lw = Math.max(0.5, 0.22 * scale); // 描边宽

  if (b.type === 'steel') {
    // 钢格：冷灰金属，顶部细高光
    ctx.fillStyle = '#8a95a3';
    rr(dx, dy, dw, dh, r); ctx.fill();
    ctx.fillStyle = 'rgba(215,225,238,.5)';
    ctx.fillRect(dx + dw * 0.14, dy + dh * 0.18, dw * 0.72, Math.max(0.6, dh * 0.16));
    ctx.strokeStyle = 'rgba(52,62,75,.9)';
    ctx.lineWidth = lw;
    rr(dx, dy, dw, dh, r); ctx.stroke();
  } else if (b.type === 'hard') {
    ctx.fillStyle = b.cracked ? '#a02c34' : '#e5484d';
    rr(dx, dy, dw, dh, r); ctx.fill();
    if (!b.cracked) {
      // 完好态：顶部渐变高光
      const g = ctx.createLinearGradient(0, dy, 0, dy + dh);
      g.addColorStop(0, 'rgba(255,150,150,.7)');
      g.addColorStop(0.4, 'rgba(255,110,120,.15)');
      g.addColorStop(1, 'rgba(110,8,16,.3)');
      ctx.fillStyle = g;
      rr(dx, dy, dw, dh, r); ctx.fill();
    } else {
      // 裂纹态：暗红 + 一道简化裂纹（小格子下短促斜线，不用文字/数字）
      ctx.strokeStyle = 'rgba(35,4,8,.85)';
      ctx.lineWidth = Math.max(0.5, 0.3 * scale);
      ctx.beginPath();
      const flip = b.crackSeed & 1 ? -1 : 1;
      const hw = dw / 2, hh = dh / 2;
      ctx.moveTo(dx + hw + flip * dw * 0.1, dy + hh * 0.08);
      ctx.lineTo(dx + hw + flip * -dw * 0.22, dy + hh * 0.92);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(80,6,12,.85)';
    ctx.lineWidth = lw;
    rr(dx, dy, dw, dh, r); ctx.stroke();
  } else {
    // 普通格：低饱和暖色
    ctx.fillStyle = '#e0a463';
    rr(dx, dy, dw, dh, r); ctx.fill();
    ctx.fillStyle = 'rgba(255,238,205,.3)';
    ctx.fillRect(dx + dw * 0.14, dy + dh * 0.16, dw * 0.72, Math.max(0.5, dh * 0.14));
    ctx.strokeStyle = 'rgba(118,70,24,.7)';
    ctx.lineWidth = lw;
    rr(dx, dy, dw, dh, r); ctx.stroke();
  }
  // 受击闪白一帧
  if (b.flashT > 0) {
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.9, b.flashT / 0.09 * 0.85)})`;
    rr(dx, dy, dw, dh, r); ctx.fill();
  }
}

function render(time: number, dt: number): void {
  ctx.clearRect(0, 0, viewW, viewH);

  // 震屏偏移
  let shx = 0, shy = 0;
  if (shakeT > 0) {
    shakeT -= dt;
    const k = Math.max(0, shakeT) * shakeAmp;
    shx = (Math.random() - 0.5) * 2 * k;
    shy = (Math.random() - 0.5) * 2 * k;
  }
  ctx.save();
  ctx.translate(shx, shy);

  // 场地边界
  ctx.strokeStyle = 'rgba(120,150,200,.16)';
  ctx.lineWidth = 2;
  rr(ox, oy, WORLD.w * scale, WORLD.h * scale, 10 * scale);
  ctx.stroke();

  // 格子阵
  for (const b of game.bricks) {
    if (b.hp <= 0) continue;
    drawBrick(b);
  }

  // 瞄准指示（aim 阶段）：沿当前发射角画一串渐隐点，角度随拖动实时变化
  if (game.phase === 'aim' && game.balls[0]) {
    const ball = game.balls[0];
    const a = game.aimAngle;
    ctx.fillStyle = 'rgba(255,224,130,.95)';
    for (let k = 1; k <= 14; k++) {
      const px = ball.x + Math.sin(a) * k * 3.2;
      const py = ball.y - Math.cos(a) * k * 3.2;
      if (py < 1) break;
      ctx.globalAlpha = 0.9 - k * 0.06;
      ctx.beginPath();
      ctx.arc(px * scale + ox, py * scale + oy, Math.max(1.2, 0.5 * scale * (1 - k * 0.05)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 烟花时刻：球数 ≥ 阈值 → 彩虹球 + 加亮尾迹
  const firework = game.balls.length >= FIREWORK_BALLS;

  // 球尾迹 + 球体（批量绘制：先全部尾迹、再全部球体，减少状态切换）
  ctx.lineCap = 'round';
  for (const ball of game.balls) {
    const t = ball.trail;
    if (t.length >= 4) {
      ctx.beginPath();
      ctx.moveTo(t[0]! * scale + ox, t[1]! * scale + oy);
      for (let i = 2; i < t.length; i += 2) ctx.lineTo(t[i]! * scale + ox, t[i + 1]! * scale + oy);
      ctx.strokeStyle = firework
        ? `hsla(${(ball.id * 47 + time * 60) % 360} 95% 70% / .5)`
        : 'rgba(255,236,180,.35)';
      ctx.lineWidth = ball.r * scale * 1.1;
      ctx.stroke();
    }
  }
  for (const ball of game.balls) {
    const px = ball.x * scale + ox, py = ball.y * scale + oy;
    const r = ball.r * scale;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = firework ? `hsl(${(ball.id * 47 + time * 60) % 360} 90% 68%)` : '#ffefd2';
    ctx.fill();
    if (!firework) {
      ctx.beginPath();
      ctx.arc(px - r * 0.3, py - r * 0.35, r * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.fill();
    }
  }

  // 栏杆：亮色圆角条 + 中心标记
  const pw = game.paddleW * scale, ph = game.paddleH * scale;
  const px0 = game.paddleX * scale + ox - pw / 2, py0 = game.paddleY * scale + oy - ph / 2;
  const pg = ctx.createLinearGradient(0, py0, 0, py0 + ph);
  pg.addColorStop(0, '#7ee2ff');
  pg.addColorStop(1, '#3fa9ff');
  ctx.fillStyle = pg;
  rr(px0, py0, pw, ph, ph / 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.fillRect(game.paddleX * scale + ox - 1.2 * scale, py0 + ph * 0.28, 2.4 * scale, ph * 0.44);

  // 道具：下落胶囊（矢量图形，不用 emoji）
  for (const p of game.powerups) {
    const cx = p.x * scale + ox, cy = p.y * scale + oy, r = p.r * scale;
    const color = p.kind === 'fission' ? '#ff6ec7' : '#ffd166';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(12,18,30,.85)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6 * scale;
    ctx.stroke();
    if (p.kind === 'split') {
      // 分散：三点扇形
      ctx.fillStyle = color;
      for (const a of [-0.7, 0, 0.7]) {
        ctx.beginPath();
        ctx.arc(cx + Math.sin(a) * r * 0.5, cy - Math.cos(a) * r * 0.5, r * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // 裂变：一点分裂成两支箭头
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(cx, cy + r * 0.28, r * 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4 * scale;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx, cy + r * 0.1);
        ctx.lineTo(cx + dir * r * 0.55, cy - r * 0.45);
        ctx.lineTo(cx + dir * r * 0.55 - dir * r * 0.22, cy - r * 0.42);
        ctx.moveTo(cx + dir * r * 0.55, cy - r * 0.45);
        ctx.lineTo(cx + dir * r * 0.28, cy - r * 0.52);
        ctx.stroke();
      }
    }
  }

  // 粒子
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x * scale + ox - p.size * scale, p.y * scale + oy - p.size * scale, p.size * 2 * scale, p.size * 2 * scale);
  }
  ctx.globalAlpha = 1;

  // 烟花时刻氛围罩：极淡彩光呼吸
  if (firework) {
    const a = 0.06 + 0.03 * Math.sin(time * 6);
    ctx.fillStyle = `hsla(${(time * 50) % 360} 90% 60% / ${a})`;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  // 清屏白闪
  if (flashA > 0) {
    ctx.fillStyle = `rgba(255,255,255,${flashA})`;
    ctx.fillRect(0, 0, viewW, viewH);
    flashA = Math.max(0, flashA - dt * 1.4);
  }

  ctx.restore();
}

// ── 主循环 ──
let lastTime = performance.now();
function loop(now: number): void {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  // 方向键（桌面）：aim 阶段调瞄准角度，play 阶段移动栏杆
  if (keys.size) {
    if (game.phase === 'aim') {
      const ball = game.balls[0];
      if (ball?.stuck) {
        const v = 1.1 * dt; // 弧度/秒
        const cur = game.aimAngle;
        // 左键 = 往左偏（角减小），右键 = 往右偏；钳在向上锥角内
        const a = keys.has('arrowleft') ? cur - v : keys.has('arrowright') ? cur + v : cur;
        game.aimAngle = Math.max(-AIM.maxAngle, Math.min(AIM.maxAngle, a));
      }
    } else {
      const cur = paddleTarget ?? game.paddleX;
      const v = 70 * dt;
      if (keys.has('arrowleft')) paddleTarget = Math.max(game.paddleW / 2, cur - v);
      if (keys.has('arrowright')) paddleTarget = Math.min(game.worldW - game.paddleW / 2, cur + v);
    }
  }

  const paused = uiOpen();
  if (!paused) {
    step(game, { x: paddleTarget, aimX, aimY, launch: launchPending }, dt);
    launchPending = false;
    if (game.events.length) {
      consumeEvents(game.events);
      game.events.length = 0;
    }
    updateHud();
    checkLevelBanner();
    // 粒子推进（复用对象池语义：死亡粒子换到尾部截断）
    if (particles.length) {
      for (const p of particles) {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vy += 46 * dt;
        p.life -= dt;
      }
      particles = particles.filter((p) => p.life > 0);
    }
  }

  render(now / 1000, paused ? 0 : dt);
}

updateHud();
checkLevelBanner();
requestAnimationFrame(loop);

// 调试钩子（便于自动化实测读取游戏状态；对玩家无影响，game 重新装配后仍指向最新）
Object.defineProperty(globalThis, '__bk', { get: () => game, configurable: true });
