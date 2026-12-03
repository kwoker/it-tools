// Canvas 2D 渲染层：把游戏状态画到画布上。纯渲染，零游戏逻辑。
// 二轮：大地图摄像机跟随（玩家居中、边界夹紧）、障碍物、怪海、酷炫特效、小地图。
// 五轮：主题化换皮（地板/网格/边界/障碍种类/氛围粒子随关卡主题变化）。

import {
  ENEMY_BASE, SKILLS, orbitCount, orbitRadius, frostRadius, pickupRadius,
  WORLD_W, WORLD_H, themeOf,
} from './config';
import type { Theme } from './config';
import type { GameState, GameEvent, SkillId } from './types';

const TAU = Math.PI * 2;

export interface Bolt { x1: number; y1: number; x2: number; y2: number; life: number; }
/** 冲击波：maxLife 记录初始时长，绘制按各自时长算进度，避免 t 为负导致整图发亮 */
export interface Blast { x: number; y: number; radius: number; life: number; maxLife: number; color: string; }
export interface Burst { x: number; y: number; life: number; color: string; }
/** 八轮：激光光束——外辉光粗线 + 白芯细线，渐隐 */
export interface Beam { x1: number; y1: number; x2: number; y2: number; life: number; maxLife: number; color: string; }
export interface VisualFx {
  bolts: Bolt[];
  blasts: Blast[];
  bursts: Burst[];
  beams: Beam[];
}

export function emptyFx(): VisualFx {
  return { bolts: [], blasts: [], bursts: [], beams: [] };
}

/** 从帧事件生成瞬时视觉特效（音效由调用方另行处理） */
export function consumeEvents(fx: VisualFx, events: GameEvent[]): void {
  for (const ev of events) {
    if (ev.type === 'chain') fx.bolts.push({ ...ev, life: 0.26 });
    else if (ev.type === 'laserBeam') fx.beams.push({ x1: ev.x1, y1: ev.y1, x2: ev.x2, y2: ev.y2, color: ev.color, life: 0.22, maxLife: 0.22 });
    else if (ev.type === 'blast') fx.blasts.push({ x: ev.x, y: ev.y, radius: ev.radius, life: 0.5, maxLife: 0.5, color: ev.color ?? '#ff8a5c' });
    else if (ev.type === 'tornado') fx.blasts.push({ x: ev.x, y: ev.y, radius: 130, life: 0.7, maxLife: 0.7, color: '#9fe8ff' });
    else if (ev.type === 'bossHit') fx.blasts.push({ x: ev.x, y: ev.y, radius: 180, life: 0.7, maxLife: 0.7, color: '#ff4d6d' });
    else if (ev.type === 'levelup' || ev.type === 'evolve') {
      fx.bursts.push({ x: 0, y: 0, life: 0.9, color: ev.type === 'evolve' ? '#ffe066' : '#7ee2ff' });
    }
  }
}

/** 推进瞬时特效的生命周期 */
export function updateFx(fx: VisualFx, dt: number): void {
  for (let i = fx.bolts.length - 1; i >= 0; i--) {
    fx.bolts[i]!.life -= dt;
    if (fx.bolts[i]!.life <= 0) fx.bolts.splice(i, 1);
  }
  for (let i = fx.blasts.length - 1; i >= 0; i--) {
    fx.blasts[i]!.life -= dt;
    if (fx.blasts[i]!.life <= 0) fx.blasts.splice(i, 1);
  }
  for (let i = fx.bursts.length - 1; i >= 0; i--) {
    fx.bursts[i]!.life -= dt;
    if (fx.bursts[i]!.life <= 0) fx.bursts.splice(i, 1);
  }
  for (let i = fx.beams.length - 1; i >= 0; i--) {
    fx.beams[i]!.life -= dt;
    if (fx.beams[i]!.life <= 0) fx.beams.splice(i, 1);
  }
}

/** 计算摄像机偏移：玩家居中、边界夹紧。返回世界坐标的左上角 */
export function cameraOf(s: GameState, viewW: number, viewH: number): { x: number; y: number } {
  const p = s.player;
  return {
    x: clamp(p.x - viewW / 2, 0, Math.max(0, s.worldW - viewW)),
    y: clamp(p.y - viewH / 2, 0, Math.max(0, s.worldH - viewH)),
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** 主绘制。viewW/viewH 为画布实际像素尺寸；摄像机由 cameraOf 计算并整体平移。 */
export function render(
  ctx: CanvasRenderingContext2D, s: GameState, fx: VisualFx, time: number,
  viewW: number, viewH: number,
): void {
  const cam = cameraOf(s, viewW, viewH);
  const theme = themeOf(s.levelId);
  // 视口裁剪：怪海 700 只 + 经验球 800 颗时只画看得见的，省掉大量离屏绘制
  const inView = (x: number, y: number, pad = 40): boolean =>
    x > cam.x - pad && x < cam.x + viewW + pad && y > cam.y - pad && y < cam.y + viewH + pad;
  ctx.save();
  ctx.translate(-cam.x, -cam.y);

  drawFloor(ctx, cam.x, cam.y, viewW, viewH, s.worldW, s.worldH, theme);
  drawAmbient(ctx, time, theme, cam, viewW, viewH);
  drawObstacles(ctx, s.obstacles, time, theme);

  const p = s.player;

  // 冰冻领域范围（淡蓝圈）
  const frostLv = p.skills.frost;
  if (frostLv > 0) {
    const r = frostRadius(frostLv);
    ctx.save();
    ctx.strokeStyle = 'rgba(138,217,255,.28)';
    ctx.fillStyle = 'rgba(138,217,255,.05)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // 经验拾取圈：基础恒定，选磁力核心才会扩大；圈内经验会自动飞向小人
  {
    const r = pickupRadius(p.skills.magnet);
    const pulse = 0.5 + Math.sin(time * 2.4) * 0.5;
    ctx.save();
    ctx.fillStyle = `rgba(192,255,138,${0.025 + pulse * 0.02})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(192,255,138,${0.24 + pulse * 0.16})`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 9]);
    ctx.lineDashOffset = -time * 14;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  // 经验球：绿色发光菱形，落地后闪烁；进圈后拖着光尾飞向小人。
  // 合并球按 value 放大，满屏尸体只留一地大宝石；辉光设置移出循环，离屏球直接跳过。
  ctx.save();
  ctx.shadowBlur = 14; ctx.shadowColor = '#7ee2a8';
  ctx.fillStyle = '#aaffcc';
  for (const o of s.orbs) {
    if (!inView(o.x, o.y, 20)) continue;
    const glow = o.value >= 5;
    const r = 4.5 + Math.sqrt(o.value) * 2.2 + Math.sin(time * 8 + o.x) * 0.7;
    ctx.shadowBlur = glow || o.pulling ? 20 : 12;
    if (o.pulling) {
      ctx.save();
      ctx.strokeStyle = 'rgba(170,255,204,.65)'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(o.x, o.y);
      ctx.lineTo(o.x + (p.x - o.x) * 0.35, o.y + (p.y - o.y) * 0.35);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = o.age < 0.25 || o.pulling ? '#e8fff2' : glow ? '#d6ffe8' : '#aaffcc';
    ctx.beginPath();
    ctx.moveTo(o.x, o.y - r); ctx.lineTo(o.x + r * 0.7, o.y);
    ctx.lineTo(o.x, o.y + r); ctx.lineTo(o.x - r * 0.7, o.y);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();

  // 龙卷风：旋转漩涡 + 多层弧线；毒沼：绿色毒泡池
  for (const t of s.tornadoes) {
    const poison = t.kind === 'poison';
    const tint = poison ? '#a4f25c' : '#9fe8ff';
    ctx.save();
    ctx.translate(t.x, t.y);
    if (poison) {
      // 毒池底色 + 缓慢旋转的毒纹
      ctx.globalAlpha = Math.min(1, t.life / 0.6);
      ctx.fillStyle = 'rgba(164,242,92,.14)';
      ctx.beginPath(); ctx.arc(0, 0, t.radius, 0, TAU); ctx.fill();
    }
    ctx.rotate(t.angle);
    ctx.shadowBlur = 24; ctx.shadowColor = tint;
    for (let k = 0; k < 4; k++) {
      ctx.strokeStyle = hexA(tint, 0.18 + k * 0.14);
      ctx.lineWidth = 3 - k * 0.5;
      ctx.beginPath();
      const r = t.radius * (0.25 + k * 0.2);
      ctx.arc(0, 0, r, k * 1.4, k * 1.4 + Math.PI * 1.4);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 怪物：不同形状区分类型，成群时也能看清；离屏的直接跳过（怪海霸屏时省下大半绘制）
  for (const e of s.enemies) {
    if (!inView(e.x, e.y, e.type === 'boss' ? 120 : 30)) continue;
    const base = ENEMY_BASE[e.type];
    ctx.save();
    if (e.type === 'boss') {
      ctx.shadowBlur = 32; ctx.shadowColor = '#ff4d6d';
      ctx.strokeStyle = e.phase === 2 ? 'rgba(255,180,80,.9)' : 'rgba(255,77,109,.7)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let k = 0; k < 16; k++) {
        const a = time * (e.phase === 2 ? 1.8 : 0.9) + (k / 16) * TAU;
        const r1 = e.radius + 4, r2 = e.radius + (e.phase === 2 ? 22 : 14);
        ctx.moveTo(e.x + Math.cos(a) * r1, e.y + Math.sin(a) * r1);
        ctx.lineTo(e.x + Math.cos(a) * r2, e.y + Math.sin(a) * r2);
      }
      ctx.stroke();
    } else if (e.slow > 0) {
      ctx.shadowBlur = 16; ctx.shadowColor = '#8ad9ff';
    }
    ctx.fillStyle = e.flash > 0 ? '#ffffff' : base.color;
    ctx.beginPath();
    if (e.type === 'runner') {
      // 快怪：菱形
      ctx.moveTo(e.x, e.y - e.radius); ctx.lineTo(e.x + e.radius, e.y);
      ctx.lineTo(e.x, e.y + e.radius); ctx.lineTo(e.x - e.radius, e.y);
      ctx.closePath();
    } else if (e.type === 'tank') {
      // 肉盾：六边形
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + Math.PI / 6;
        const px = e.x + Math.cos(a) * e.radius, py = e.y + Math.sin(a) * e.radius;
        k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else {
      ctx.arc(e.x, e.y, e.radius, 0, TAU);
    }
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.beginPath(); ctx.arc(e.x, e.y, e.radius * 0.45, 0, TAU); ctx.fill();
    ctx.restore();
    if (e.type !== 'boss' && e.hp < e.maxHp) {
      const w = e.radius * 2.2;
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fillRect(e.x - w / 2, e.y - e.radius - 8, w, 3);
      ctx.fillStyle = '#ff7b7b';
      ctx.fillRect(e.x - w / 2, e.y - e.radius - 8, w * Math.max(0, e.hp / e.maxHp), 3);
    }
  }

  // 环绕光球：彗星尾
  const orbitLv = p.skills.orbit;
  const balls = orbitLv > 0 ? orbitCount(orbitLv) : 0;
  if (balls > 0) {
    const r = orbitRadius(orbitLv);
    ctx.save();
    ctx.shadowBlur = 22; ctx.shadowColor = SKILLS.orbit.color;
    ctx.fillStyle = '#d8b4ff';
    for (let b = 0; b < balls; b++) {
      const a = p.orbitAngle + (b / balls) * TAU;
      const bx = p.x + Math.cos(a) * r, by = p.y + Math.sin(a) * r;
      // 尾巴：沿切线方向拖出
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - Math.cos(a - Math.PI / 2) * 16, by - Math.sin(a - Math.PI / 2) * 16);
      ctx.lineWidth = 6; ctx.strokeStyle = SKILLS.orbit.color; ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.arc(bx, by, 7, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // 玩家小人：身体 + 头 + 朝向指针
  ctx.save();
  if (p.invuln > 0 && Math.floor(time * 18) % 2 === 0) ctx.globalAlpha = 0.42;
  ctx.shadowBlur = 20; ctx.shadowColor = '#7ee2ff';
  ctx.fillStyle = '#3fc9e0';
  ctx.beginPath(); ctx.arc(p.x, p.y + 3, p.radius, 0, TAU); ctx.fill();
  ctx.fillStyle = '#e6fbff';
  ctx.beginPath(); ctx.arc(p.x, p.y - 2, p.radius * 0.5, 0, TAU); ctx.fill();
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > 12) {
    const a = Math.atan2(p.vy, p.vx);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(p.x + Math.cos(a) * (p.radius + 9), p.y + Math.sin(a) * (p.radius + 9));
    ctx.lineTo(p.x + Math.cos(a + 2.5) * p.radius, p.y + Math.sin(a + 2.5) * p.radius);
    ctx.lineTo(p.x + Math.cos(a - 2.5) * p.radius, p.y + Math.sin(a - 2.5) * p.radius);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();

  // 子弹：飞刀（旋转菱形）/ 回旋镖（旋转十字）/ Boss 弹幕（发光球）
  ctx.save();
  for (const b of s.bullets) {
    if (!inView(b.x, b.y, 20)) continue;
    if (b.skill === 'boss') {
      ctx.shadowBlur = 18; ctx.shadowColor = '#ff4d6d';
      ctx.fillStyle = '#ff8fa8';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, TAU); ctx.fill();
    } else if (b.skill === 'mine') {
      // 地雷：暗红雷体 + 呼吸引信光环
      const pulse = 0.5 + 0.5 * Math.sin(time * 6 + b.id);
      ctx.shadowBlur = 14; ctx.shadowColor = SKILLS.mine.color;
      ctx.fillStyle = '#5a2a1e';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexA(SKILLS.mine.color, 0.35 + pulse * 0.5);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.radius + 3 + pulse * 2, 0, TAU); ctx.stroke();
    } else if (b.skill === 'boomerang') {
      ctx.shadowBlur = 20; ctx.shadowColor = SKILLS.boomerang.color;
      ctx.strokeStyle = '#ffd9a0'; ctx.lineWidth = 5;
      ctx.translate(b.x, b.y);
      ctx.rotate(time * (b.returning ? -22 : 22));
      ctx.beginPath();
      ctx.moveTo(-11, 0); ctx.lineTo(11, 0);
      ctx.moveTo(0, -11); ctx.lineTo(0, 11);
      ctx.stroke();
      ctx.rotate(-time * (b.returning ? -22 : 22));
      ctx.translate(-b.x, -b.y);
    } else {
      // 飞刀/圣光弹：旋转菱形，颜色随技能（激光已改瞬发光束，不再走这里）
      const tint = SKILLS[b.skill]?.color ?? SKILLS.blade.color;
      ctx.shadowBlur = 16; ctx.shadowColor = tint;
      ctx.fillStyle = '#f4faff';
      ctx.translate(b.x, b.y);
      ctx.rotate(time * 20);
      ctx.beginPath();
      ctx.moveTo(0, -b.radius - 3); ctx.lineTo(b.radius * 0.55, 0);
      ctx.lineTo(0, b.radius + 3); ctx.lineTo(-b.radius * 0.55, 0);
      ctx.closePath(); ctx.fill();
      ctx.rotate(-time * 20);
      ctx.translate(-b.x, -b.y);
    }
  }
  ctx.restore();

  // 爆炸光圈：多层冲击波
  for (const bl of fx.blasts) {
    const t = clamp(1 - bl.life / bl.maxLife, 0, 1);
    ctx.save();
    ctx.strokeStyle = hexA(bl.color, (1 - t) * 0.9);
    ctx.lineWidth = 8 * (1 - t) + 1;
    ctx.shadowBlur = 22; ctx.shadowColor = bl.color;
    ctx.beginPath(); ctx.arc(bl.x, bl.y, bl.radius * (0.15 + t * 0.85), 0, TAU); ctx.stroke();
    ctx.strokeStyle = hexA(bl.color, (1 - t) * 0.45);
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(bl.x, bl.y, bl.radius * (0.35 + t * 0.6), 0, TAU); ctx.stroke();
    ctx.restore();
  }

  // 闪电链：抖动折线 + 粗辉光 + 内芯
  for (const bo of fx.bolts) {
    const a = bo.life / 0.26;
    ctx.save();
    ctx.strokeStyle = `rgba(255,224,102,${a})`;
    ctx.lineWidth = 5;
    ctx.shadowBlur = 22; ctx.shadowColor = '#ffe066';
    ctx.beginPath(); ctx.moveTo(bo.x1, bo.y1);
    const segs = 5;
    for (let k = 1; k < segs; k++) {
      const t = k / segs;
      const jx = (Math.sin((bo.x1 + bo.y1 + k * 17) * 12.9) * 14) * (1 - Math.abs(t - 0.5) * 2);
      const jy = (Math.cos((bo.x2 + bo.y2 + k * 23) * 7.7) * 14) * (1 - Math.abs(t - 0.5) * 2);
      ctx.lineTo(bo.x1 + (bo.x2 - bo.x1) * t + jx, bo.y1 + (bo.y2 - bo.y1) * t + jy);
    }
    ctx.lineTo(bo.x2, bo.y2); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,235,${a})`;
    ctx.lineWidth = 1.5; ctx.shadowBlur = 0; ctx.stroke();
    ctx.restore();
  }

  // 激光光束：外辉光粗线 + 白芯细线，快速渐隐（八轮：激光从飞行弹改瞬发光束）
  for (const be of fx.beams) {
    const a = be.life / be.maxLife;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = hexA(be.color, a * 0.85);
    ctx.lineWidth = 16 * a + 2;
    ctx.shadowBlur = 26; ctx.shadowColor = be.color;
    ctx.beginPath(); ctx.moveTo(be.x1, be.y1); ctx.lineTo(be.x2, be.y2); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${a})`;
    ctx.lineWidth = 4 * a + 1;
    ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.moveTo(be.x1, be.y1); ctx.lineTo(be.x2, be.y2); ctx.stroke();
    ctx.restore();
  }

  // 粒子：拖尾型画成长条
  ctx.save();
  for (const q of s.particles) {
    if (!inView(q.x, q.y, 20)) continue;
    ctx.globalAlpha = Math.min(1, q.life / q.maxLife * 1.6);
    ctx.fillStyle = q.color;
    if (q.trail) {
      ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size * 2.2, q.size);
    } else {
      ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
  }
  ctx.restore();

  // 飘字
  ctx.save();
  ctx.textAlign = 'center';
  for (const t of s.texts) {
    if (!inView(t.x, t.y, 40)) continue;
    ctx.globalAlpha = Math.min(1, t.life / t.maxLife * 1.8);
    ctx.font = `700 ${t.size}px system-ui, sans-serif`;
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.75)';
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
  }
  ctx.restore();

  // 升级 / 进化爆发：全屏白光 + 扩散环
  for (const bu of fx.bursts) {
    const t = clamp(1 - bu.life / 0.9, 0, 1);
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.55;
    ctx.fillStyle = bu.color;
    ctx.fillRect(cam.x, cam.y, viewW, viewH);
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = bu.color; ctx.lineWidth = 10 * (1 - t) + 1;
    ctx.beginPath(); ctx.arc(p.x, p.y, 30 + t * Math.max(s.worldW, s.worldH), 0, TAU); ctx.stroke();
    ctx.restore();
  }

  // 受击红边：按视口画
  if (p.hp < p.maxHp * 0.3) {
    const pulse = 0.18 + Math.sin(time * 5) * 0.08;
    const g = ctx.createRadialGradient(
      cam.x + viewW / 2, cam.y + viewH / 2, viewH * 0.3,
      cam.x + viewW / 2, cam.y + viewH / 2, viewH * 0.75,
    );
    g.addColorStop(0, 'rgba(255,60,90,0)');
    g.addColorStop(1, `rgba(255,60,90,${pulse})`);
    ctx.fillStyle = g; ctx.fillRect(cam.x, cam.y, viewW, viewH);
  }

  ctx.restore();

  // 小地图：画在右上角，显示玩家/怪群/Boss/障碍，方便大地图遛怪辨位
  drawMinimap(ctx, s, viewW, viewH);
}

/** 绘制可见区域的地板网格与边界：配色随关卡主题变化（大地图只画视口附近，省性能） */
function drawFloor(
  ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number,
  worldW: number, worldH: number, theme: Theme,
): void {
  ctx.fillStyle = theme.floor;
  ctx.fillRect(camX, camY, viewW, viewH);
  const g = ctx.createRadialGradient(worldW / 2, worldH / 2, 60, worldW / 2, worldH / 2, worldW * 0.6);
  g.addColorStop(0, theme.glow);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(camX, camY, viewW, viewH);
  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const x0 = Math.floor(camX / 60) * 60, x1 = camX + viewW;
  const y0 = Math.floor(camY / 60) * 60, y1 = camY + viewH;
  for (let x = x0; x <= x1; x += 60) { ctx.moveTo(x, camY); ctx.lineTo(x, camY + viewH); }
  for (let y = y0; y <= y1; y += 60) { ctx.moveTo(camX, y); ctx.lineTo(camX + viewW, y); }
  ctx.stroke();
  // 大地图边界：走到这里就不能再走了
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, worldW - 4, worldH - 4);
}

/** 障碍物：形状 + 配色随主题种类变化，既是掩体也是方位参照 */
function drawObstacles(
  ctx: CanvasRenderingContext2D, obstacles: GameState['obstacles'], time: number, theme: Theme,
): void {
  for (const o of obstacles) {
    ctx.save();
    switch (o.kind) {
      case 'crystal': // 发光水晶：旋转六边形
        ctx.shadowBlur = 18; ctx.shadowColor = theme.accent;
        ctx.fillStyle = hexA(theme.accent, 0.35);
        polyPath(ctx, o.x, o.y, o.radius, 6, time * 0.2, 0.7);
        ctx.fill();
        ctx.strokeStyle = hexA(theme.accent, 0.8); ctx.lineWidth = 2; ctx.stroke();
        break;
      case 'lava': // 熔岩核：暗色岩壳 + 内部脉动岩浆
        ctx.fillStyle = '#1d120e';
        polyPath(ctx, o.x, o.y, o.radius, 7, 0, 0.85);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,138,92,.4)'; ctx.lineWidth = 2; ctx.stroke();
        ctx.shadowBlur = 16; ctx.shadowColor = '#ff6a3c';
        ctx.fillStyle = `rgba(255,106,60,${0.5 + Math.sin(time * 2 + o.x) * 0.2})`;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.radius * 0.5, 0, TAU); ctx.fill();
        break;
      case 'ice': // 冰晶：半透明淡蓝多棱晶体
        ctx.shadowBlur = 12; ctx.shadowColor = '#8ad9ff';
        ctx.fillStyle = 'rgba(160,220,255,.28)';
        polyPath(ctx, o.x, o.y, o.radius, 5, o.x * 0.01, 0.75);
        ctx.fill();
        ctx.strokeStyle = 'rgba(225,245,255,.65)'; ctx.lineWidth = 2; ctx.stroke();
        break;
      case 'stump': // 树桩：深棕多边形 + 年轮
        ctx.fillStyle = '#231a12';
        polyPath(ctx, o.x, o.y, o.radius, 7, 0, 0.9);
        ctx.fill();
        ctx.strokeStyle = 'rgba(160,120,80,.4)'; ctx.lineWidth = 2; ctx.stroke();
        ctx.strokeStyle = 'rgba(160,130,90,.3)';
        ctx.beginPath(); ctx.arc(o.x, o.y, o.radius * 0.55, 0, TAU); ctx.stroke();
        break;
      case 'ruin': // 古遗迹石柱：斜置方柱 + 顶盖
        ctx.fillStyle = '#2a2318';
        ctx.strokeStyle = 'rgba(230,200,140,.4)'; ctx.lineWidth = 2;
        ctx.translate(o.x, o.y); ctx.rotate(Math.PI / 4);
        ctx.fillRect(-o.radius * 0.7, -o.radius * 0.7, o.radius * 1.4, o.radius * 1.4);
        ctx.strokeRect(-o.radius * 0.7, -o.radius * 0.7, o.radius * 1.4, o.radius * 1.4);
        ctx.fillStyle = 'rgba(255,209,102,.18)';
        ctx.fillRect(-o.radius * 0.45, -o.radius * 0.45, o.radius * 0.9, o.radius * 0.9);
        break;
      case 'void': // 虚空晶体：暗核 + 紫色脉动光环
        ctx.fillStyle = '#120e20';
        ctx.beginPath(); ctx.arc(o.x, o.y, o.radius * 0.85, 0, TAU); ctx.fill();
        ctx.shadowBlur = 18; ctx.shadowColor = '#b98cff';
        ctx.strokeStyle = `rgba(185,140,255,${0.4 + Math.sin(time * 1.6 + o.y) * 0.2})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.radius * (0.95 + Math.sin(time * 1.2 + o.x) * 0.06), 0, TAU); ctx.stroke();
        break;
      default: // rock 岩石：暗色不规则多边形
        ctx.fillStyle = '#1c2939';
        ctx.strokeStyle = 'rgba(150,180,210,.35)'; ctx.lineWidth = 2;
        polyPath(ctx, o.x, o.y, o.radius, 7, 0, 0.85, (k) => Math.sin(k * 3.7) * 0.15);
        ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
}

/** 正多边形路径：rotate 为起始角，indent 为内缩系数，wobble 可选每顶点半径扰动 */
function polyPath(
  ctx: CanvasRenderingContext2D, x: number, y: number, r: number, sides: number,
  rotate: number, indent: number, wobble?: (k: number) => number,
): void {
  ctx.beginPath();
  for (let k = 0; k < sides; k++) {
    const a = (k / sides) * TAU + rotate;
    const rr = r * (indent + (wobble ? wobble(k) : 0) + (1 - indent));
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath();
}

// 氛围粒子：主题专属的漂浮点缀（萤火/火星/雪花/孢子/沙尘/星屑），纯视觉不进逻辑层
let ambTheme = '';
let amb: { x: number; y: number; phase: number; speed: number; size: number }[] = [];
function drawAmbient(
  ctx: CanvasRenderingContext2D, time: number, theme: Theme,
  cam: { x: number; y: number }, viewW: number, viewH: number,
): void {
  if (ambTheme !== theme.id) {
    ambTheme = theme.id;
    amb = Array.from({ length: 42 }, () => ({
      x: Math.random() * WORLD_W, y: Math.random() * WORLD_H,
      phase: Math.random() * TAU, speed: 0.3 + Math.random() * 0.7,
      size: 1 + Math.random() * 2,
    }));
  }
  ctx.save();
  ctx.fillStyle = theme.ambientColor;
  for (const a of amb) {
    let x = a.x, y = a.y;
    if (theme.ambient === 'ember') y = WORLD_H - ((a.y + time * 14 * a.speed) % WORLD_H);
    else if (theme.ambient === 'snow') y = (a.y + time * 10 * a.speed) % WORLD_H;
    else if (theme.ambient === 'sand') x = (a.x + time * 30 * a.speed) % WORLD_W;
    x += Math.sin(time * a.speed + a.phase) * 8;
    // 只画视口内的
    if (x < cam.x - 10 || x > cam.x + viewW + 10 || y < cam.y - 10 || y > cam.y + viewH + 10) continue;
    ctx.globalAlpha = 0.2 + 0.4 * (0.5 + 0.5 * Math.sin(time * (1 + a.speed) + a.phase * 3));
    ctx.beginPath(); ctx.arc(x, y, a.size, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

/** 小地图：右上角，显示大地图全貌，配色随主题 */
function drawMinimap(ctx: CanvasRenderingContext2D, s: GameState, viewW: number, viewH: number): void {
  const theme = themeOf(s.levelId);
  const w = 172, h = Math.round(w * s.worldH / s.worldW);
  const x = viewW - w - 16, y = 62;
  const sx = w / s.worldW, sy = h / s.worldH;
  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = 'rgba(6,12,20,.82)';
  ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  ctx.strokeStyle = hexA(theme.accent, 0.45);
  ctx.strokeRect(x - 4, y - 4, w + 8, h + 8);
  // 障碍
  ctx.fillStyle = 'rgba(130,180,215,.3)';
  for (const o of s.obstacles) {
    ctx.beginPath(); ctx.arc(x + o.x * sx, y + o.y * sy, Math.max(1, o.radius * sx), 0, TAU); ctx.fill();
  }
  // 怪群（抽样，避免几百个点画满）
  ctx.fillStyle = '#ff7b7b';
  for (let i = 0; i < s.enemies.length; i += 2) {
    const e = s.enemies[i]!;
    ctx.fillRect(x + e.x * sx, y + e.y * sy, 2, 2);
  }
  // 经验球聚集区域
  ctx.fillStyle = 'rgba(126,226,168,.55)';
  for (let i = 0; i < s.orbs.length; i += 3) {
    const o = s.orbs[i]!;
    ctx.fillRect(x + o.x * sx, y + o.y * sy, 1.5, 1.5);
  }
  // Boss 大红点
  const boss = s.enemies.find((e) => e.type === 'boss');
  if (boss) {
    ctx.fillStyle = '#ff4d6d';
    ctx.beginPath(); ctx.arc(x + boss.x * sx, y + boss.y * sy, 4, 0, TAU); ctx.fill();
  }
  // 玩家白点
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(x + s.player.x * sx, y + s.player.y * sy, 3, 0, TAU); ctx.fill();
  ctx.restore();
  void viewH;
}

function hexA(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

/** 技能图标列表（HUD 展示已拥有的技能等级） */
export function skillBadges(s: GameState): { id: SkillId; level: number; icon: string; color: string }[] {
  const out: { id: SkillId; level: number; icon: string; color: string }[] = [];
  for (const id of Object.keys(SKILLS) as SkillId[]) {
    const lv = s.player.skills[id];
    if (lv > 0) out.push({ id, level: lv, icon: SKILLS[id].icon, color: SKILLS[id].color });
  }
  return out;
}
