// Canvas 2D 渲染层：把游戏状态画到画布上。纯渲染，零游戏逻辑。
// 瞬时特效（闪电/爆炸/升级爆发）从帧事件生成，由调用方每帧消费。

import { ENEMY_BASE, SKILLS, orbitCount, orbitRadius, frostRadius } from './config';
import type { GameState, GameEvent, SkillId } from './types';

const TAU = Math.PI * 2;

export interface Bolt { x1: number; y1: number; x2: number; y2: number; life: number; }
export interface Blast { x: number; y: number; radius: number; life: number; }
export interface Burst { x: number; y: number; life: number; color: string; }
export interface VisualFx {
  bolts: Bolt[];
  blasts: Blast[];
  bursts: Burst[];
}

export function emptyFx(): VisualFx {
  return { bolts: [], blasts: [], bursts: [] };
}

/** 从帧事件生成瞬时视觉特效（音效由调用方另行处理） */
export function consumeEvents(fx: VisualFx, events: GameEvent[]): void {
  for (const ev of events) {
    if (ev.type === 'chain') fx.bolts.push({ ...ev, life: 0.22 });
    else if (ev.type === 'blast') fx.blasts.push({ x: ev.x, y: ev.y, radius: ev.radius, life: 0.4 });
    else if (ev.type === 'levelup' || ev.type === 'evolve') {
      fx.bursts.push({ x: 0, y: 0, life: 0.8, color: ev.type === 'evolve' ? '#ffe066' : '#7ee2ff' });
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
}

/** 主绘制：世界坐标固定 1000×640，调用方已设好缩放变换 */
export function render(
  ctx: CanvasRenderingContext2D, s: GameState, fx: VisualFx, time: number,
): void {
  const W = s.worldW, H = s.worldH;
  drawFloor(ctx, W, H);

  const p = s.player;

  // 冰冻领域范围（淡蓝圈）
  const frostLv = p.skills.frost;
  if (frostLv > 0) {
    const r = frostRadius(frostLv);
    ctx.save();
    ctx.strokeStyle = 'rgba(138,217,255,.28)';
    ctx.fillStyle = 'rgba(138,217,255,.045)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // 经验球：绿色发光菱形，落地后闪烁
  ctx.save();
  for (const o of s.orbs) {
    ctx.shadowBlur = 12; ctx.shadowColor = '#7ee2a8';
    ctx.fillStyle = o.age < 0.25 ? '#e8fff2' : '#aaffcc';
    const r = 4.5 + Math.sin(time * 8 + o.x) * 0.7;
    ctx.beginPath();
    ctx.moveTo(o.x, o.y - r); ctx.lineTo(o.x + r * 0.7, o.y);
    ctx.lineTo(o.x, o.y + r); ctx.lineTo(o.x - r * 0.7, o.y);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();

  // 怪物
  for (const e of s.enemies) {
    const base = ENEMY_BASE[e.type];
    ctx.save();
    if (e.type === 'boss') {
      ctx.shadowBlur = 28; ctx.shadowColor = '#ff4d6d';
      // 尖刺光环
      ctx.strokeStyle = e.phase === 2 ? 'rgba(255,180,80,.85)' : 'rgba(255,77,109,.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let k = 0; k < 12; k++) {
        const a = time * (e.phase === 2 ? 1.4 : 0.7) + (k / 12) * TAU;
        const r1 = e.radius + 4, r2 = e.radius + (e.phase === 2 ? 16 : 10);
        ctx.moveTo(e.x + Math.cos(a) * r1, e.y + Math.sin(a) * r1);
        ctx.lineTo(e.x + Math.cos(a) * r2, e.y + Math.sin(a) * r2);
      }
      ctx.stroke();
    } else if (e.slow > 0) {
      ctx.shadowBlur = 14; ctx.shadowColor = '#8ad9ff';
    }
    ctx.fillStyle = e.flash > 0 ? '#ffffff' : base.color;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.radius, 0, TAU); ctx.fill();
    // 内圈高光，让不同怪有层次
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.beginPath(); ctx.arc(e.x, e.y, e.radius * 0.48, 0, TAU); ctx.fill();
    ctx.restore();
    // 小怪血条（受伤才显示），Boss 血条画在顶部 HUD
    if (e.type !== 'boss' && e.hp < e.maxHp) {
      const w = e.radius * 2.2;
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fillRect(e.x - w / 2, e.y - e.radius - 8, w, 3);
      ctx.fillStyle = '#ff7b7b';
      ctx.fillRect(e.x - w / 2, e.y - e.radius - 8, w * Math.max(0, e.hp / e.maxHp), 3);
    }
  }

  // 环绕光球（在玩家之上、子弹之下）
  const orbitLv = p.skills.orbit;
  const balls = orbitLv > 0 ? orbitCount(orbitLv) : 0;
  if (balls > 0) {
    const r = orbitRadius(orbitLv);
    ctx.save();
    ctx.shadowBlur = 18; ctx.shadowColor = SKILLS.orbit.color;
    ctx.fillStyle = '#d8b4ff';
    for (let b = 0; b < balls; b++) {
      const a = p.orbitAngle + (b / balls) * TAU;
      ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 7, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // 玩家小人：身体 + 头 + 朝向指针，无敌帧闪烁
  ctx.save();
  if (p.invuln > 0 && Math.floor(time * 18) % 2 === 0) ctx.globalAlpha = 0.42;
  ctx.shadowBlur = 18; ctx.shadowColor = '#7ee2ff';
  ctx.fillStyle = '#3fc9e0';
  ctx.beginPath(); ctx.arc(p.x, p.y + 3, p.radius, 0, TAU); ctx.fill();
  ctx.fillStyle = '#e6fbff';
  ctx.beginPath(); ctx.arc(p.x, p.y - 2, p.radius * 0.5, 0, TAU); ctx.fill();
  // 朝向：跟随移动方向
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

  // 子弹：玩家飞刀（旋转菱形）/ Boss 弹幕（发光球）
  ctx.save();
  for (const b of s.bullets) {
    if (b.skill === 'boss') {
      ctx.shadowBlur = 16; ctx.shadowColor = '#ff4d6d';
      ctx.fillStyle = '#ff8fa8';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, TAU); ctx.fill();
    } else {
      ctx.shadowBlur = 14; ctx.shadowColor = SKILLS.blade.color;
      ctx.fillStyle = '#dff6ff';
      ctx.translate(b.x, b.y);
      ctx.rotate(time * 18);
      ctx.beginPath();
      ctx.moveTo(0, -b.radius - 2); ctx.lineTo(b.radius * 0.6, 0);
      ctx.lineTo(0, b.radius + 2); ctx.lineTo(-b.radius * 0.6, 0);
      ctx.closePath(); ctx.fill();
      ctx.rotate(-time * 18);
      ctx.translate(-b.x, -b.y);
    }
  }
  ctx.restore();

  // 爆炸光圈
  for (const bl of fx.blasts) {
    const t = 1 - bl.life / 0.4;
    ctx.save();
    ctx.strokeStyle = `rgba(255,138,92,${(1 - t) * 0.85})`;
    ctx.lineWidth = 6 * (1 - t) + 1;
    ctx.shadowBlur = 18; ctx.shadowColor = '#ff8a5c';
    ctx.beginPath(); ctx.arc(bl.x, bl.y, bl.radius * (0.2 + t * 0.8), 0, TAU); ctx.stroke();
    ctx.restore();
  }

  // 闪电链：抖动的折线 + 辉光
  for (const bo of fx.bolts) {
    const a = bo.life / 0.22;
    ctx.save();
    ctx.strokeStyle = `rgba(255,224,102,${a})`;
    ctx.lineWidth = 3;
    ctx.shadowBlur = 16; ctx.shadowColor = '#ffe066';
    ctx.beginPath(); ctx.moveTo(bo.x1, bo.y1);
    const segs = 4;
    for (let k = 1; k < segs; k++) {
      const t = k / segs;
      const jx = (Math.sin((bo.x1 + bo.y1 + k * 17) * 12.9) * 12) * (1 - Math.abs(t - 0.5) * 2);
      const jy = (Math.cos((bo.x2 + bo.y2 + k * 23) * 7.7) * 12) * (1 - Math.abs(t - 0.5) * 2);
      ctx.lineTo(bo.x1 + (bo.x2 - bo.x1) * t + jx, bo.y1 + (bo.y2 - bo.y1) * t + jy);
    }
    ctx.lineTo(bo.x2, bo.y2); ctx.stroke();
    ctx.restore();
  }

  // 粒子
  ctx.save();
  for (const q of s.particles) {
    ctx.globalAlpha = Math.min(1, q.life / q.maxLife * 1.6);
    ctx.fillStyle = q.color;
    ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
  }
  ctx.restore();

  // 飘字
  ctx.save();
  ctx.textAlign = 'center';
  for (const t of s.texts) {
    ctx.globalAlpha = Math.min(1, t.life / t.maxLife * 1.8);
    ctx.font = `700 ${t.size}px system-ui, sans-serif`;
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.75)';
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
  }
  ctx.restore();

  // 升级 / 进化爆发：全屏白光 + 扩散环
  for (const bu of fx.bursts) {
    const t = 1 - bu.life / 0.8;
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.55;
    ctx.fillStyle = bu.color;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = bu.color; ctx.lineWidth = 8 * (1 - t) + 1;
    ctx.beginPath(); ctx.arc(p.x, p.y, 30 + t * Math.max(W, H), 0, TAU); ctx.stroke();
    ctx.restore();
  }

  // 受击红边
  if (p.hp < p.maxHp * 0.3) {
    const pulse = 0.18 + Math.sin(time * 5) * 0.08;
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
    g.addColorStop(0, 'rgba(255,60,90,0)');
    g.addColorStop(1, `rgba(255,60,90,${pulse})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
}

function drawFloor(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  ctx.fillStyle = '#0a111c';
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, W * 0.65);
  g.addColorStop(0, 'rgba(40,72,105,.38)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(130,180,215,.055)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = 0; y <= H; y += 40) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  // 边界线
  ctx.strokeStyle = 'rgba(126,226,168,.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(3, 3, W - 6, H - 6);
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
