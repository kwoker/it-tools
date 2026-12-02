// 观星台舞台：拖拽巡天、滚轮缩放、流星、点击涟漪、字幕，共用一个动画循环
import { BASE_FOV, createSky } from './sky';

const stage = document.getElementById('sg-stage')!;
const canvas = document.getElementById('sg-sky') as HTMLCanvasElement;
const overlay = document.getElementById('sg-overlay') as HTMLCanvasElement;
const overlayCtx = overlay.getContext('2d')!;
const bigQuoteEl = document.getElementById('sg-bigquote')!;
const quoteEl = document.getElementById('sg-quote')!;
const driftEl = document.getElementById('sg-drift')!;
const resetBtn = document.getElementById('sg-reset') as HTMLButtonElement;
const spinBtn = document.getElementById('sg-spin') as HTMLButtonElement;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// ── 文案池：点星浮现的大字 / 底部轮转短句 ──
const STAR_WORDS = [
  '你的目光刚刚抵达，而它出发时，人类还未学会用火。',
  '我们都是星尘：身体里的每个原子，都曾在一颗恒星的核心燃烧。',
  '仰望星空时，你正在回望宇宙的过去。',
  '星星不是永不熄灭，只是烧得足够久——久过所有文明。',
  '黑夜不是空的，它只是把光藏得很远。',
  '在宇宙尺度上，人的一生短过一颗流星的尾迹。所以，去发光。',
  '你凝视星空时，宇宙也在通过你，凝视自己。',
  '光年是距离，也是时间。',
  '构成你左手的元素，可能来自一颗星；右手的，来自另一颗。',
  '宇宙中最不可思议的事，是它竟然可以被理解。',
  '每一颗星，都是一扇窗；窗外，是两千亿个星系。',
  '恒星死后并不消失——它们化作尘埃与光，参与下一场诞生。',
  '此刻照在你脸上的星光，或许在恐龙抬头时已经上路。',
  '银河不是河，是两千亿颗恒星与你的一次合影。',
  '深空不回答你在哪，只把整个宇宙轻轻铺在你头顶。',
  '不要对着流星许愿，它正忙着烧完自己的一亿年。',
];
const QUOTE_LINES = [
  '宇宙不语，却把答案写在每一颗星上。',
  '静下来，你能听见光的脚步。',
  '此刻，有两千亿个星系与你共享这个夜晚。',
  '抬头，是宇宙给你的免费深度旅行。',
  '所谓永恒，不过是光走了很久，而你恰好抬头。',
  '星光落进眼睛需要几百年，忘掉它只要一秒。慢慢来。',
  '星海无涯，此刻即岸。',
  '你身体里的钙、铁、氧，都是恒星炸开后留下的礼物。',
];
let starWordIdx = 0;
let quoteIdx = 0;

// ── 天球渲染 ──
const sky = createSky(canvas);
// WebGL 不可用：画布保持透明，把静态星野交给 CSS 兜底
if (!sky) {
  canvas.hidden = true;
  overlay.hidden = true;
  resetBtn.disabled = true;
  spinBtn.disabled = true;
}

// ── 观测状态：方位角 yaw、仰角 pitch、缩放 zoom ──
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 14;
const MIN_PITCH = -0.18;
const MAX_PITCH = 1.5;
// 默认多抬头 7°，把银河与月亮一起送进高空，山脊只留作低空参照
const INITIAL = { yaw: 0, pitch: 0.58, zoom: 1 };
const view = {
  yaw: 0, pitch: 0, zoom: 1,
  targetYaw: 0, targetPitch: 0, targetZoom: 1,
};
const hudAz = document.getElementById('sg-az')!;
const hudAlt = document.getElementById('sg-alt')!;
const hudZoom = document.getElementById('sg-zoom')!;
const hudStime = document.getElementById('sg-stime')!;

function setView(yaw: number, pitch: number, zoom: number) {
  view.targetYaw = yaw;
  view.targetPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch));
  view.targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

setView(INITIAL.yaw, INITIAL.pitch, INITIAL.zoom);
view.yaw = view.targetYaw;
view.pitch = view.targetPitch;
view.zoom = view.targetZoom;

// ── 地球自转：天球绕北天极的周日运动 ──
// 真实恒星日 23 小时 56 分 4 秒，角速度约 15°/小时；直接按真实速度看几乎不动，
// 所以这里把时间按倍数快进，让「抬头看的一会儿」也能看见东升西落。
const SIDEREAL_DAY = 86_164;
const REAL_RATE = (Math.PI * 2) / SIDEREAL_DAY;
const SPIN_SPEEDS = [
  { label: '静止', rate: 0 },
  { label: '缓转', rate: REAL_RATE * 60 },
  { label: '常转', rate: REAL_RATE * 180 },
  { label: '快转', rate: REAL_RATE * 600 },
];
let speedIdx = reduceMotion.matches ? 0 : 2;
// 天球已转过的角度（取模避免长时间运行后精度下降），以及快进后的恒星时
let spin = 0;
let skySeconds = 0;

function paintSpinButton() {
  const speed = SPIN_SPEEDS[speedIdx]!;
  spinBtn.textContent = speed.rate === 0
    ? '⏸ 自转静止'
    : `⏱ ${speed.label} ×${Math.round(speed.rate / REAL_RATE)}`;
}
function cycleSpin() {
  speedIdx = (speedIdx + 1) % SPIN_SPEEDS.length;
  paintSpinButton();
}
// 复位视角：连同夜空一起拨回入夜那一刻，恢复月亮、银河与极光的初始构图
function resetView() {
  setView(INITIAL.yaw, INITIAL.pitch, INITIAL.zoom);
  spin = 0;
  skySeconds = 0;
}
paintSpinButton();
spinBtn.addEventListener('click', cycleSpin);

// ── 拖拽巡天：按住左键拖动即转动镜头 ──
let dragging = false;
let dragPointer = 0;
let lastX = 0;
let lastY = 0;
let dragDistance = 0;

stage.addEventListener('pointerdown', (event) => {
  if ((event.target as HTMLElement).closest('button')) return;
  dragging = true;
  dragPointer = event.pointerId;
  lastX = event.clientX;
  lastY = event.clientY;
  dragDistance = 0;
  stage.setPointerCapture(event.pointerId);
  stage.classList.add('is-dragging');
});

stage.addEventListener('pointermove', (event) => {
  if (!dragging || event.pointerId !== dragPointer) return;
  const dx = event.clientX - lastX;
  const dy = event.clientY - lastY;
  lastX = event.clientX;
  lastY = event.clientY;
  dragDistance += Math.abs(dx) + Math.abs(dy);
  // 缩放越大，同样像素位移对应的天球角越小，避免高倍下轻轻一划就飞走
  const sensitivity = (BASE_FOV / view.zoom) / Math.min(innerWidth, innerHeight) * 2.0;
  setView(view.targetYaw - dx * sensitivity, view.targetPitch + dy * sensitivity, view.targetZoom);
});

function endDrag(event: PointerEvent) {
  if (!dragging || event.pointerId !== dragPointer) return;
  dragging = false;
  stage.classList.remove('is-dragging');
  // 只有「几乎没移动」才算点星：拖拽结束时不应弹文案
  if (dragDistance < 6) {
    showBigQuote(STAR_WORDS[starWordIdx++ % STAR_WORDS.length]!);
    spawnRipple(event.clientX, event.clientY);
  }
}
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);

// ── 滚轮缩放：以画面中心为轴心推近 / 拉远 ──
stage.addEventListener('wheel', (event) => {
  event.preventDefault();
  const factor = Math.exp(-event.deltaY * 0.0012);
  setView(view.targetYaw, view.targetPitch, view.targetZoom * factor);
}, { passive: false });

// ── 键盘：方向键巡天、+/- 缩放、空格与 R 复位 ──
addEventListener('keydown', (event) => {
  if (stage.hidden) return;
  if ((event.target as HTMLElement).closest('input, textarea, select')) return;
  const step = (BASE_FOV / view.zoom) * 0.12;
  switch (event.code) {
    case 'ArrowLeft': setView(view.targetYaw + step, view.targetPitch, view.targetZoom); break;
    case 'ArrowRight': setView(view.targetYaw - step, view.targetPitch, view.targetZoom); break;
    case 'ArrowUp': setView(view.targetYaw, view.targetPitch + step, view.targetZoom); break;
    case 'ArrowDown': setView(view.targetYaw, view.targetPitch - step, view.targetZoom); break;
    case 'Equal':
    case 'NumpadAdd': setView(view.targetYaw, view.targetPitch, view.targetZoom * 1.25); break;
    case 'Minus':
    case 'NumpadSubtract': setView(view.targetYaw, view.targetPitch, view.targetZoom / 1.25); break;
    case 'Space':
    case 'KeyR': resetView(); break;
    case 'KeyT': cycleSpin(); break;
    default: return;
  }
  event.preventDefault();
});

resetBtn.addEventListener('click', resetView);

// ── 叠加层：流星与点击涟漪 ──
type Meteor = {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; len: number; hue: number;
};
type Ripple = { x: number; y: number; life: number; maxLife: number };
const meteors: Meteor[] = [];
const ripples: Ripple[] = [];
let nextMeteorAt = 1.2;

function spawnMeteor() {
  const speed = 640 + Math.random() * 620;
  const dir = Math.PI * (.6 + Math.random() * .22);
  meteors.push({
    x: innerWidth * (.2 + Math.random() * .8),
    y: innerHeight * Math.random() * .35,
    vx: -Math.cos(dir) * speed,
    vy: Math.sin(dir) * speed * .6,
    len: 180 + Math.random() * 200,
    life: 0,
    maxLife: .95 + Math.random() * .65,
    hue: Math.random(),
  });
}

function spawnRipple(x: number, y: number) {
  ripples.push({ x, y, life: 0, maxLife: 1.15 });
}

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  overlay.width = Math.round(innerWidth * dpr);
  overlay.height = Math.round(innerHeight * dpr);
  overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawMeteors(dt: number) {
  if (!sky) return;
  overlayCtx.clearRect(0, 0, innerWidth, innerHeight);
  if (!reduceMotion.matches) {
    nextMeteorAt -= dt;
    if (nextMeteorAt <= 0) {
      spawnMeteor();
      nextMeteorAt = 2.4 + Math.random() * 4.2;
    }
  }
  overlayCtx.globalCompositeOperation = 'lighter';
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i]!;
    m.life += dt;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    const fade = 1 - m.life / m.maxLife;
    if (fade <= 0) {
      meteors.splice(i, 1);
      continue;
    }
    const speed = Math.hypot(m.vx, m.vy);
    const tailX = m.x - (m.vx / speed) * m.len;
    const tailY = m.y - (m.vy / speed) * m.len;
    const warm = 255 - Math.round(m.hue * 45);
    const cool = 225 + Math.round(m.hue * 30);
    const trail = overlayCtx.createLinearGradient(m.x, m.y, tailX, tailY);
    trail.addColorStop(0, `rgba(255, 255, 250, ${.95 * fade})`);
    trail.addColorStop(.12, `rgba(${warm}, ${cool}, 255, ${.6 * fade})`);
    trail.addColorStop(1, 'rgba(140, 180, 255, 0)');
    overlayCtx.strokeStyle = trail;
    overlayCtx.lineWidth = 7;
    overlayCtx.globalAlpha = .28;
    overlayCtx.beginPath();
    overlayCtx.moveTo(m.x, m.y);
    overlayCtx.lineTo(tailX, tailY);
    overlayCtx.stroke();
    overlayCtx.lineWidth = 1.8;
    overlayCtx.globalAlpha = 1;
    overlayCtx.stroke();
    overlayCtx.fillStyle = `rgba(255, 255, 250, ${fade})`;
    overlayCtx.beginPath();
    overlayCtx.arc(m.x, m.y, 2.2, 0, Math.PI * 2);
    overlayCtx.fill();
    const glow = overlayCtx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 16);
    glow.addColorStop(0, `rgba(220, 235, 255, ${.55 * fade})`);
    glow.addColorStop(1, 'rgba(220, 235, 255, 0)');
    overlayCtx.fillStyle = glow;
    overlayCtx.beginPath();
    overlayCtx.arc(m.x, m.y, 16, 0, Math.PI * 2);
    overlayCtx.fill();
  }

  for (let i = ripples.length - 1; i >= 0; i--) {
    const ripple = ripples[i]!;
    ripple.life += dt;
    const progress = ripple.life / ripple.maxLife;
    if (progress >= 1) {
      ripples.splice(i, 1);
      continue;
    }
    const fade = (1 - progress) * (1 - progress);
    const radius = 12 + progress * 190;
    overlayCtx.strokeStyle = `rgba(180, 214, 255, ${.5 * fade})`;
    overlayCtx.lineWidth = 1.5 + (1 - progress) * 2;
    overlayCtx.beginPath();
    overlayCtx.arc(ripple.x, ripple.y, radius, 0, Math.PI * 2);
    overlayCtx.stroke();
    overlayCtx.strokeStyle = `rgba(255, 245, 220, ${.3 * fade})`;
    overlayCtx.lineWidth = 1;
    overlayCtx.beginPath();
    overlayCtx.arc(ripple.x, ripple.y, radius * .62, 0, Math.PI * 2);
    overlayCtx.stroke();
    if (progress < .35) {
      const spark = 1 - progress / .35;
      const glow = overlayCtx.createRadialGradient(ripple.x, ripple.y, 0, ripple.x, ripple.y, 34);
      glow.addColorStop(0, `rgba(255, 255, 250, ${.85 * spark})`);
      glow.addColorStop(.25, `rgba(170, 205, 255, ${.4 * spark})`);
      glow.addColorStop(1, 'rgba(170, 205, 255, 0)');
      overlayCtx.fillStyle = glow;
      overlayCtx.beginPath();
      overlayCtx.arc(ripple.x, ripple.y, 34, 0, Math.PI * 2);
      overlayCtx.fill();
    }
  }
  overlayCtx.globalAlpha = 1;
  overlayCtx.globalCompositeOperation = 'source-over';
}

// ── 主循环：插值平滑朝向与缩放 ──
let rafId = 0;
let lastTime = 0;
let elapsed = 0;
let hudTick = 0;

function frame(now: number) {
  const dt = lastTime ? Math.min((now - lastTime) / 1000, .1) : 0;
  lastTime = now;
  elapsed += dt;
  const ease = 1 - Math.pow(0.001, dt);
  view.yaw += (view.targetYaw - view.yaw) * ease;
  view.pitch += (view.targetPitch - view.pitch) * ease;
  view.zoom += (view.targetZoom - view.zoom) * ease;

  // 把真实流逝的每一秒按档位快进成夜空里的时间，天球随之绕极轴转动
  const rate = SPIN_SPEEDS[speedIdx]!.rate;
  const spinStep = rate * dt;
  spin = (spin + spinStep) % (Math.PI * 2);
  skySeconds = (skySeconds + (rate / REAL_RATE) * dt) % SIDEREAL_DAY;

  sky?.draw({ time: elapsed, spin, yaw: view.yaw, pitch: view.pitch, fov: BASE_FOV / view.zoom, zoom: view.zoom });
  drawMeteors(dt);

  hudTick += dt;
  if (hudTick > .1) {
    hudTick = 0;
    // 方位角归一到 0-360°，仰角显示成抬头度数
    const az = ((view.yaw * 180 / Math.PI) % 360 + 360) % 360;
    hudAz.textContent = `${az.toFixed(0).padStart(3, '0')}°`;
    hudAlt.textContent = `${(view.pitch * 180 / Math.PI).toFixed(0).padStart(2, '0')}°`;
    hudZoom.textContent = `${view.zoom.toFixed(1)}×`;
    // 星时钟：把快进后的恒星时显示成 时分秒，转速越快它走得越快
    const hours = Math.floor(skySeconds / 3600);
    const minutes = Math.floor((skySeconds % 3600) / 60);
    const seconds = Math.floor(skySeconds % 60);
    hudStime.textContent = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  rafId = requestAnimationFrame(frame);
}

// ── 字幕 ──
let bigQuoteTimer: number | undefined;
function showBigQuote(message: string) {
  bigQuoteEl.textContent = message;
  bigQuoteEl.animate?.([
    { opacity: 0, transform: 'translate(-50%, -46%) scale(.96)' },
    { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: .16 },
    { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: .74 },
    { opacity: 0, transform: 'translate(-50%, -56%) scale(1.02)' },
  ], { duration: 3_600, easing: 'ease-out' });
  window.clearTimeout(bigQuoteTimer);
  bigQuoteTimer = window.setTimeout(() => { bigQuoteEl.textContent = ''; }, 3_600);
}

const quoteTimer = window.setInterval(() => {
  quoteIdx = (quoteIdx + 1) % QUOTE_LINES.length;
  quoteEl.textContent = QUOTE_LINES[quoteIdx]!;
  quoteEl.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-out' });
}, 9_000);

// ── 飘浮计时 ──
const enteredAt = Date.now();
function paintDrift() {
  const seconds = Math.floor((Date.now() - enteredAt) / 1000);
  const minutes = Math.floor(seconds / 60);
  driftEl.textContent = `已在深空漂浮 ${minutes > 0 ? `${minutes} 分 ` : ''}${seconds % 60} 秒`;
}
paintDrift();
const driftTimer = window.setInterval(paintDrift, 1_000);

// ── 退出：ESC 或按钮回到人间（老板屏开着时 ESC 先归老板屏） ──
function exit() {
  stage.hidden = true;
  sky?.destroy();
  cancelAnimationFrame(rafId);
  window.clearInterval(quoteTimer);
  window.clearInterval(driftTimer);
  window.clearTimeout(bigQuoteTimer);
  scrollTo({ top: 0 });
}
document.getElementById('sg-exit')!.addEventListener('click', exit);
addEventListener('keydown', (event) => {
  if (stage.hidden) return;
  if (event.code === 'Escape' && !document.documentElement.dataset.boss) exit();
});

// ── 页面隐藏时暂停，回来时恢复 ──
let paused = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    paused = true;
    cancelAnimationFrame(rafId);
  } else if (paused && !stage.hidden) {
    paused = false;
    lastTime = 0;
    rafId = requestAnimationFrame(frame);
  }
});

// ── 启动 ──
resize();
addEventListener('resize', resize);
rafId = requestAnimationFrame(frame);
