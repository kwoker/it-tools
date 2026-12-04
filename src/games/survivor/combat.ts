// 割草幸存者 · 战斗与实体更新：伤害结算、击杀掉落、敌人/子弹/经验球/道具/特效逐帧推进
// 纯逻辑，零 DOM/BOM；从 engine.ts 拆出（原文件超 1000 行上限）
// 拆分边界：engine.ts 保留状态机骨架（createGame / step 主循环 / 经验与选卡），本文件负责实体行为

import {
  MAX_ORBS, SKILLS, EVOLVE_DMG_MUL, SOUL_WAVE_EVERY, CRIT_CHANCE, CRIT_MUL,
  BLADE_ELITE_MUL, boomerangReturnMul, POISON_TICK,
  poisonBurstLv, poisonBurstDmg, poisonBurstRadius,
  pickupRadius, PICKUP_PULL_SPEED, ORB_MERGE_DIST, ORB_VALUE_MAX, ORB_BIAS_TO_PLAYER,
  levelConfig, levelDmgMul, wallReduce, ENEMY_BASE,
  MAX_LEVEL, CARD_BUDGET, FIRST_CARD_LEVEL, xpForLevel,
  orbitCount, orbitRadius, orbitDmg, orbitArcMul, orbitArcRange,
  mineChainRadius,
  type LevelConfig,
} from './config';
import type { GameState, Enemy, Player } from './types';
import { dist2, clamp } from './spawner';
import { updateBoss } from './boss';
import { hitstop } from './engine';

const MAX_PARTICLES = 420;
const MAX_TEXTS = 80;
const COMBO_WINDOW = 2.6;
/** 怪减速（毒沼 L2）后的速度比例 */
const SLOW_FACTOR = 0.75;
/** 玩家被冰缓特性命中后的减速比例与时长 */
const PLAYER_SLOW_TIME = 1.5;

function hypot(dx: number, dy: number): number {
  return Math.sqrt(dx * dx + dy * dy);
}

/** 玩家移速：随人物等级线性成长（每级 +0.3%），乘词条系数 */
export function playerSpeed(level: number, moveMul: number): number {
  return 168 * (1 + 0.003 * (level - 1)) * moveMul;
}

/** 经验球被拾取时累加经验；升级回血 8% 最大生命，触发升级事件并入选卡队列 */
function gainXp(s: GameState, amount: number): void {
  const p = s.player;
  const { xpMul, moveMul } = levelConfig(s.levelId);
  p.xp += Math.round(amount * xpMul);
  let leveled = false;
  while (p.xp >= p.xpNext && p.level < MAX_LEVEL) {
    p.xp -= p.xpNext;
    p.level++;
    leveled = true;
    p.maxHp += 5;
    p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.08); // 升级回血 8% 最大生命
    p.speed = playerSpeed(p.level, moveMul); // 移速随等级微成长
    p.xpNext = xpForLevel(p.level);
    s.events.push({ type: 'levelup', level: p.level }); // 每次升级都发（音高随等级爬升）
    // 选卡配额：升到首卡等级（6）起，每升 1 级排一张——真人升级快于机器人，
    // 配额制保证节奏恒定、预算守恒（九轮结论）。末卡锁满级（用户拍板 2026-12-04
    // 「到 100 级点完最后一个技能才是满级」）：前 11 张随升级排入，剩余预算在
    // 升到 100 级那一刻一次排入并清零弹卡冷却，让末卡在满级时即时弹出可选
    const budgetLeft = CARD_BUDGET - s.pendingLevels - s.cardsTaken;
    if (p.level >= MAX_LEVEL && budgetLeft > 0) {
      s.pendingLevels += budgetLeft;
      s.cardCd = 0;
    } else if (p.level >= FIRST_CARD_LEVEL && budgetLeft > 1) {
      s.pendingLevels++; // 留 1 张预算给满级末卡
    }
  }
  if (leveled && p.level >= MAX_LEVEL) { p.xp = 0; p.xpNext = 0; }
}

/** 圆与障碍推出：玩家/怪物移动后调用，保证不能穿墙（玩家侧由 engine 调用） */
export function pushOutObstacles(x: number, y: number, radius: number, obstacles: GameState['obstacles']): { x: number; y: number } {
  for (const o of obstacles) {
    const dx = x - o.x, dy = y - o.y;
    const min = o.radius + radius;
    const d2 = dx * dx + dy * dy;
    if (d2 < min * min) {
      const d = Math.sqrt(d2) || 1;
      x = o.x + (dx / d) * min;
      y = o.y + (dy / d) * min;
    }
  }
  return { x, y };
}

// ---------- 索敌：精英 > 威胁怪（grunt/runner/tank）> 虫群，同级取最近 ----------

function threatRank(e: Enemy): number {
  if (e.type === 'elite') return 0;
  if (e.type === 'swarm') return 2;
  return 1;
}

/** 按威胁优先级取最近敌人；exclude 排除已命中过的 id（闪电链跳转 / 光球电弧） */
export function nearestEnemy(s: GameState, x: number, y: number, maxDist: number, exclude?: Set<number>): Enemy | null {
  let best: Enemy | null = null;
  let bestRank = Infinity;
  let bestD = maxDist * maxDist;
  for (const e of s.enemies) {
    if (e.hp <= 0 || (exclude && exclude.has(e.id))) continue;
    const d = dist2(x, y, e.x, e.y);
    if (d >= bestD && threatRank(e) >= bestRank) continue;
    const rank = threatRank(e);
    if (rank < bestRank || (rank === bestRank && d < bestD)) {
      bestRank = rank; bestD = d; best = e;
    }
  }
  return best;
}

// ---------- 伤害与击杀 ----------

interface DamageOpts {
  noCrit?: boolean;   // 持续伤害类不参与暴击（闪电链/激光/地雷/毒爆）
  knockMul?: number;  // 击退倍率（爆炸光圈 L3 翻倍）
}

export function damageEnemy(s: GameState, e: Enemy, dmg: number, color: string, opts: DamageOpts = {}): void {
  if (e.hp <= 0) return;
  // 护盾特性：周期性免伤（盾圈渲染层可见）
  if (e.shieldT !== undefined && e.shieldT > 0) {
    s.events.push({ type: 'hit', x: e.x, y: e.y, damage: 0, color: '#8ad9ff' });
    return;
  }
  const scaled0 = dmg * levelDmgMul(s.levelId) * (s.evolved ? EVOLVE_DMG_MUL : 1);
  // 暴击：基础 10% ×2，黄色大字（持续伤害类不参与，避免飘字翻倍刷屏）
  const crit = !opts.noCrit && s.rng.next() < CRIT_CHANCE;
  const scaled = crit ? scaled0 * CRIT_MUL : scaled0;
  e.hp -= scaled;
  e.flash = Math.max(e.flash, 0.09);
  if (e.type !== 'boss') {
    const dx = e.x - s.player.x, dy = e.y - s.player.y;
    const d = hypot(dx, dy) || 1;
    const force = (e.type === 'tank' || e.type === 'elite' ? 55 : 105) * (opts.knockMul ?? 1);
    e.knockX += (dx / d) * force;
    e.knockY += (dy / d) * force;
  }
  s.shake = Math.max(s.shake, e.type === 'boss' ? 3 : 1.4);
  s.events.push({ type: 'hit', x: e.x, y: e.y, damage: Math.round(scaled), color, crit });
  // 飘字合并：0.12s 内同一目标的伤害并成一个数字（上限 80 字）
  e.textAcc = (e.textAcc ?? 0) + scaled;
  e.textCrit = (e.textCrit ?? false) || crit;
  e.textColor = color;
  if (!(e.textT > 0)) e.textT = 0.12;
  if (e.hp <= 0) killEnemy(s, e);
}

function killEnemy(s: GameState, e: Enemy): void {
  s.kills++;
  s.combo++;
  s.comboTimer = COMBO_WINDOW;
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  s.events.push({ type: 'kill', x: e.x, y: e.y, enemyType: e.type, color: ENEMY_COLOR[e.type] });

  // 怪海下一死一片，粒子按剩余预算分摊
  const n = e.type === 'boss' ? 80 : e.type === 'tank' || e.type === 'elite' ? 12 : e.type === 'swarm' ? 2 : 5;
  for (let i = 0; i < n && s.particles.length < MAX_PARTICLES; i++) {
    const a = s.rng.range(0, Math.PI * 2);
    const spd = s.rng.range(60, e.type === 'boss' ? 340 : 180);
    const life = s.rng.range(0.3, 0.7);
    s.particles.push({
      x: e.x, y: e.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
      life, maxLife: life, size: s.rng.range(2, e.type === 'boss' ? 8 : 5), color: ENEMY_COLOR[e.type],
    });
  }

  // 剧毒沼泽 L3：池中死亡毒爆（小范围连锁，伤害低链条自然衰减）
  if (poisonBursts(s, e)) return;

  if (e.type === 'boss') {
    // Boss 击杀演出：慢动作 1.2 秒（经验雨与冲击波由渲染层播放），结算延迟到 settle
    s.bossDead = true;
    s.victory = true;
    s.timeScale = 0.15;
    s.endingT = 1.2;
    s.shake = 20;
    hitstopReset(s);
    s.events.push({ type: 'victory' });
    return;
  }
  if (e.type === 'elite') {
    // 精英击杀：顿帧 + 必掉道具（血瓶/磁铁/炸弹三选一）
    hitstop(s);
    dropPickup(s, e.x, e.y);
    return;
  }

  // 八轮特性「裂殖」：肉盾死亡分裂两只小怪
  const cfg = levelConfig(s.levelId);
  if (e.type === 'tank' && cfg.enemyTrait?.id === 'split') {
    const gBase = ENEMY_BASE.grunt;
    for (let k = 0; k < 2 && s.enemies.length < 700; k++) {
      const a = s.rng.range(0, Math.PI * 2);
      const x = clamp(e.x + Math.cos(a) * 24, e.radius, s.worldW - e.radius);
      const y = clamp(e.y + Math.sin(a) * 24, e.radius, s.worldH - e.radius);
      s.enemies.push({
        id: s.nextId++, type: 'grunt',
        x, y, vx: 0, vy: 0, knockX: 0, knockY: 0,
        hp: gBase.hp * cfg.hpMul, maxHp: gBase.hp * cfg.hpMul,
        radius: gBase.radius, speed: gBase.speed * cfg.speedMul,
        damage: gBase.damage * cfg.damageMul, xp: gBase.xp,
        flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1,
        orbit: s.rng.range(0, Math.PI * 2),
      });
    }
  }

  // 掉经验球：落点向玩家偏移（确认 #3），40px 内合并 value 保经验守恒
  const orbCount = e.xp > 1 ? e.xp : 1;
  for (let i = 0; i < orbCount; i++) dropOrb(s, e.x, e.y);
}

/** 击杀点在毒沼 L3 池内：原地毒爆（对半径内怪造成伤害，可小范围连锁） */
function poisonBursts(s: GameState, e: Enemy): boolean {
  const lv = s.player.skills.poison;
  if (lv < poisonBurstLv) return false;
  for (const t of s.tornadoes) {
    if (t.kind !== 'poison') continue;
    if (dist2(e.x, e.y, t.x, t.y) < t.radius * t.radius) {
      s.events.push({ type: 'blast', x: e.x, y: e.y, radius: poisonBurstRadius, color: SKILLS.poison.color });
      const r2 = poisonBurstRadius * poisonBurstRadius;
      for (const o of s.enemies) {
        if (o.hp <= 0 || o === e) continue;
        if (dist2(e.x, e.y, o.x, o.y) < r2) damageEnemy(s, o, poisonBurstDmg, SKILLS.poison.color, { noCrit: true });
      }
      return true;
    }
  }
  return false;
}

/** 击杀 Boss 的时间缩放交由结局演出处理，清掉残留的顿帧状态 */
function hitstopReset(s: GameState): void {
  s.slowT = 0;
  s.timeScale = 0.15;
}

const ENEMY_COLOR: Record<Enemy['type'], string> = {
  swarm: '#8fae6b', grunt: '#ff7b7b', runner: '#ffd166',
  tank: '#b088f9', elite: '#e8b34b', boss: '#ff4d6d',
};

/** 掉一个经验球：落点向玩家偏移 35%（确认 #3），40px 内同类球合并 value（上限 5） */
function dropOrb(s: GameState, x: number, y: number): void {
  // 合并：找最近 40px 内未满值且未在飞的球
  const start = Math.max(0, s.orbs.length - 60);
  for (let k = s.orbs.length - 1; k >= start; k--) {
    const o = s.orbs[k]!;
    if (o.pulling || o.value >= ORB_VALUE_MAX) continue;
    if (dist2(x, y, o.x, o.y) < ORB_MERGE_DIST * ORB_MERGE_DIST) { o.value++; return; }
  }
  // 落点偏向玩家 35%：仍是「主动走过去捡」，只是球更容易落在拾取路径上
  const p = s.player;
  const dx = p.x - x, dy = p.y - y;
  const d = hypot(dx, dy) || 1;
  const bx = x + (dx / d) * ORB_BIAS_TO_PLAYER * Math.min(d, 90);
  const by = y + (dy / d) * ORB_BIAS_TO_PLAYER * Math.min(d, 90);
  const a = s.rng.range(0, Math.PI * 2);
  const spd = s.rng.range(20, 65);
  let carry = 0;
  if (s.orbs.length >= MAX_ORBS) {
    // 上限时淘汰最远、还没飞向玩家的那颗；它的经验并入新球
    let far = -1, farD = -1;
    for (let k = 0; k < s.orbs.length; k++) {
      const o = s.orbs[k]!;
      if (o.pulling) continue;
      const dd = dist2(o.x, o.y, p.x, p.y);
      if (dd > farD) { farD = dd; far = k; }
    }
    if (far < 0) return; // 全屏球都在飞向玩家，不生成新球（不丢已有经验）
    carry = s.orbs[far]!.value - 1;
    s.orbs.splice(far, 1);
  }
  s.orbs.push({
    x: bx, y: by, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
    value: 1 + carry, age: 0, landed: false, pulling: false,
  });
}

/** 精英必掉道具：血瓶（回 30%）/ 磁铁（吸全屏经验 3 秒）/ 炸弹（清屏）三选一 */
function dropPickup(s: GameState, x: number, y: number): void {
  const kinds = ['heal', 'magnet', 'bomb'] as const;
  const kind = kinds[s.rng.int(3)]!;
  s.pickups.push({ id: s.nextId++, kind, x, y, age: 0 });
}

export function hurtPlayer(s: GameState, dmg: number): void {
  if (s.player.invuln > 0) return;
  const p = s.player;
  // 铁壁被动减伤
  const taken = dmg * (1 - wallReduce(p.skills.wall));
  p.hp -= taken;
  p.invuln = 0.8; // 5.7：受伤无敌帧 0.6 → 0.8
  s.shake = Math.max(s.shake, 9);
  // 冰缓特性：命中后短暂减速玩家
  const cfg = levelConfig(s.levelId);
  if (cfg.enemyTrait?.id === 'chill') p.slowT = PLAYER_SLOW_TIME;
  // 受击方向（用于红闪渲染）
  const src = nearestEnemy(s, p.x, p.y, 200);
  const dirX = src ? (src.x - p.x) / (hypot(src.x - p.x, src.y - p.y) || 1) : 0;
  const dirY = src ? (src.y - p.y) / (hypot(src.x - p.x, src.y - p.y) || 1) : 0;
  s.events.push({ type: 'hurt', x: p.x, y: p.y, damage: Math.round(taken), dirX, dirY });
  addText(s, p.x, p.y - 20, `-${Math.round(taken)}`, '#ff5d7a', 19);
}

/** 一次范围爆炸结算：命中 + 冲击（击退倍率 L3 翻倍） */
export function dealBlast(s: GameState, x: number, y: number, radius: number, dmg: number, knockMul: number): void {
  const r2 = radius * radius;
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    if (dist2(x, y, e.x, e.y) < r2) damageEnemy(s, e, dmg, '#ff8a5c', { knockMul });
  }
}

/** 地雷引爆：范围伤害 + 冲击波；L3 连锁引爆范围内的其他地雷 */
export function explodeMine(s: GameState, x: number, y: number, dmg: number, radius: number, depth = 0): void {
  const r2 = radius * radius;
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    if (dist2(x, y, e.x, e.y) < r2) damageEnemy(s, e, dmg, SKILLS.mine.color, { noCrit: true });
  }
  s.events.push({ type: 'blast', x, y, radius, color: SKILLS.mine.color });
  s.shake = Math.max(s.shake, 6);
  // 连锁：引爆炸程内其他静止地雷（限深防爆环）
  if (depth < 4) {
    for (const b of s.bullets) {
      if (b.skill !== 'mine' || b.life <= 0) continue;
      if (dist2(x, y, b.x, b.y) < mineChainRadius * mineChainRadius) {
        b.life = 0;
        explodeMine(s, b.x, b.y, b.damage, b.blastRadius ?? 80, depth + 1);
      }
    }
  }
}

/** 点 (px,py) 到线段 (x1,y1)-(x2,y2) 的距离平方 */
export function pointSegDist2(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
  const cx = x1 + t * dx - px, cy = y1 + t * dy - py;
  return cx * cx + cy * cy;
}

export function addText(s: GameState, x: number, y: number, text: string, color: string, size: number): void {
  if (s.texts.length >= MAX_TEXTS) s.texts.shift();
  s.texts.push({ x, y, text, life: 0.7, maxLife: 0.7, color, size });
}

// ---------- 实体更新 ----------

export function updateEnemies(s: GameState, dt: number, cfg: LevelConfig): void {
  const p = s.player;
  const orbitLv = p.skills.orbit;
  const balls = orbitLv > 0 ? orbitCount(orbitLv) : 0;
  const oRadius = orbitLv > 0 ? orbitRadius(orbitLv) : 0;
  const oDmg = orbitLv > 0 ? orbitDmg(orbitLv) : 0;
  const arcLv = orbitLv >= 3;

  for (let i = s.enemies.length - 1; i >= 0; i--) {
    const e = s.enemies[i]!;
    if (e.hp <= 0) { s.enemies.splice(i, 1); continue; }
    e.flash = Math.max(0, e.flash - dt);
    e.orbitCd = Math.max(0, e.orbitCd - dt);
    e.slow = Math.max(0, e.slow - dt);
    e.stun = Math.max(0, e.stun - dt);
    // 飘字合并窗口到期：把累计伤害发成一个数字
    if (e.textT !== undefined && e.textT > 0) {
      e.textT -= dt;
      if (e.textT <= 0) {
        addText(s, e.x, e.y - e.radius, String(Math.round(e.textAcc ?? 0)), e.textCrit ? '#ffe066' : e.textColor ?? '#ffffff', e.textCrit ? 22 : 15);
        e.textAcc = 0; e.textCrit = false;
      }
    }
    // 特性「再生」：肉盾与精英缓慢回血
    if (cfg.enemyTrait?.id === 'regen' && (e.type === 'tank' || e.type === 'elite') && e.hp < e.maxHp) {
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.008 * dt);
    }
    // 特性「护盾」：周期性免伤
    if (cfg.enemyTrait?.id === 'shield') {
      e.shieldT = Math.max(0, (e.shieldT ?? 0) - dt);
      if (e.shieldT <= 0 && s.rng.next() < dt / 5) e.shieldT = 1.2; // 每 ~5 秒获得 1.2 秒护盾
    }
    // 特性「自爆」：虫群引信到点或贴近玩家即爆
    if (e.boomT !== undefined) {
      e.boomT -= dt;
      if (e.boomT <= 0 || dist2(e.x, e.y, p.x, p.y) < 80 * 80) {
        s.events.push({ type: 'blast', x: e.x, y: e.y, radius: 60, color: '#ff8a5c' });
        if (p.invuln <= 0 && dist2(e.x, e.y, p.x, p.y) < 60 * 60) hurtPlayer(s, e.damage * 2);
        e.hp = 0;
        killEnemy(s, e);
        continue;
      }
    }
    // 特性「远程」：周期向玩家吐弹
    if (e.shootCd !== undefined) {
      e.shootCd -= dt;
      if (e.shootCd <= 0) {
        e.shootCd = s.rng.range(2.5, 4);
        const a = Math.atan2(p.y - e.y, p.x - e.x);
        s.bullets.push({
          id: s.nextId++, x: e.x, y: e.y,
          vx: Math.cos(a) * 240, vy: Math.sin(a) * 240,
          radius: 6, damage: e.damage * 0.8, life: 3, pierce: 0, skill: 'boss', hitIds: [],
        });
      }
    }

    // 移动：朝玩家 + 绕行摆动 + 击退衰减；减速/定身/冲撞分支
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = hypot(dx, dy) || 1;
    e.orbit += dt * 1.6;
    const wobble = Math.sin(e.orbit) * 0.12;
    const ux = dx / d, uy = dy / d;
    let moveFactor = e.slow > 0 ? SLOW_FACTOR : 1;
    if (e.stun > 0) moveFactor = 0;
    // 特性「突进」：快怪周期性冲刺
    if (cfg.enemyTrait?.id === 'dash' && e.type === 'runner') {
      e.dashCd = (e.dashCd ?? 0) - dt;
      if ((e.dashCd ?? 0) <= 0) { e.dashCd = 2.6; e.dashT = 0.45; }
      if ((e.dashT ?? 0) > 0) { e.dashT = (e.dashT ?? 0) - dt; moveFactor *= 3; }
    }
    // Boss 蓄力冲撞：蓄力段停顿（渲染画预警线）、冲刺段高速直冲
    if (e.type === 'boss' && (e.chargeT ?? 0) > 0) {
      e.chargeT = (e.chargeT ?? 0) - dt;
      if ((e.chargeT ?? 0) > 0.5) {
        moveFactor = 0;
        if (s.particles.length < MAX_PARTICLES - 2) {
          s.particles.push({
            x: e.x + s.rng.range(-34, 34), y: e.y + s.rng.range(-34, 34),
            vx: 0, vy: 0, life: 0.25, maxLife: 0.25, size: 5, color: '#ff4d6d', trail: true,
          });
        }
      } else {
        moveFactor = 6;
        if (s.particles.length < MAX_PARTICLES - 2) {
          s.particles.push({
            x: e.x, y: e.y, vx: 0, vy: 0,
            life: 0.3, maxLife: 0.3, size: 6, color: '#ff8a5c', trail: true,
          });
        }
      }
    }
    e.vx = (ux - uy * wobble) * e.speed * moveFactor;
    e.vy = (uy + ux * wobble) * e.speed * moveFactor;
    // Boss 追击移速 = 玩家移速 × 0.6（软狂暴已在 boss.ts 逐层加速）
    if (e.type === 'boss' && (e.chargeT ?? 0) <= 0) {
      e.vx = (ux - uy * wobble) * p.speed * 0.6 * moveFactor;
      e.vy = (uy + ux * wobble) * p.speed * 0.6 * moveFactor;
    }
    const moved = pushOutObstacles(e.x + (e.vx + e.knockX) * dt, e.y + (e.vy + e.knockY) * dt, e.radius, s.obstacles);
    e.x = clamp(moved.x, e.radius, s.worldW - e.radius);
    e.y = clamp(moved.y, e.radius, s.worldH - e.radius);
    e.knockX *= Math.exp(-9 * dt);
    e.knockY *= Math.exp(-9 * dt);

    // 环绕光球：接触伤害，独立命中冷却 orbitCd（修复：不再复用受击闪白字段）
    if (balls > 0 && e.orbitCd <= 0) {
      for (let b = 0; b < balls; b++) {
        const a = p.orbitAngle + (b / balls) * Math.PI * 2;
        const bx = p.x + Math.cos(a) * oRadius, by = p.y + Math.sin(a) * oRadius;
        if (dist2(bx, by, e.x, e.y) < (e.radius + 8) ** 2) {
          damageEnemy(s, e, oDmg, '#b98cff', { noCrit: false });
          e.orbitCd = 0.3;
          // L3 电弧：命中时跳一次闪电到附近另一只怪
          if (arcLv) {
            const near = nearestEnemy(s, e.x, e.y, orbitArcRange, new Set([e.id]));
            if (near) {
              s.events.push({ type: 'chain', x1: e.x, y1: e.y, x2: near.x, y2: near.y });
              damageEnemy(s, near, oDmg * orbitArcMul, '#b98cff', { noCrit: true });
            }
          }
          break;
        }
      }
    }

    // 接触玩家造成伤害（玩家有无敌帧）
    if (p.invuln <= 0 && dist2(p.x, p.y, e.x, e.y) < (p.radius + e.radius) ** 2) {
      hurtPlayer(s, e.damage);
    }

    // Boss：两阶段 + 技能包（boss.ts 负责出手节奏）
    if (e.type === 'boss') {
      if (e.hp <= e.maxHp * 0.5 && e.phase === 1) {
        e.phase = 2;
        s.shake = Math.max(s.shake, 10);
        // 阶段转换演出：0.6 秒时间减速 + 冲击波（5.8），冷却缩短在 updateBoss 内生效
        if (s.slowT <= 0) { s.timeScale = 0.4; s.slowT = 0.6; }
        s.events.push({ type: 'bossHit', x: e.x, y: e.y });
      }
      updateBoss(s, e, cfg, cfg.bossKit, dt);
    }
  }
}

export function updateBullets(s: GameState, dt: number): void {
  for (let i = s.bullets.length - 1; i >= 0; i--) {
    const b = s.bullets[i]!;
    b.age = (b.age ?? 0) + dt;
    // 折返（回旋镖 / 圣光新星 L3）：飞到最远处折返，回到玩家附近消失
    const canReturn = b.skill === 'boomerang' || (b.skill === 'nova' && b.maxAge !== undefined);
    if (canReturn && !b.returning && b.maxAge !== undefined && b.age >= b.maxAge) {
      b.returning = true;
      b.hitIds.length = 0; // 返程可再次命中
      b.pierce = Math.max(b.pierce, 1);
    }
    if (b.returning) {
      const p = s.player;
      const dx = p.x - b.x, dy = p.y - b.y;
      const d = hypot(dx, dy) || 1;
      const speed = hypot(b.vx, b.vy) || 1;
      b.vx = (dx / d) * speed;
      b.vy = (dy / d) * speed;
      if (d < p.radius + 8) { s.bullets.splice(i, 1); continue; }
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    // 玩家子弹与 Boss 弹幕都穿障碍（修复不对称：此前玩家子弹撞墙消失、Boss 弹幕穿墙）
    if (b.life <= 0 || b.x < -20 || b.y < -20 || b.x > s.worldW + 20 || b.y > s.worldH + 20) {
      s.bullets.splice(i, 1);
      continue;
    }
    if (b.skill === 'boss') {
      if (s.player.invuln <= 0 && dist2(b.x, b.y, s.player.x, s.player.y) < (b.radius + s.player.radius) ** 2) {
        hurtPlayer(s, b.damage);
        s.bullets.splice(i, 1);
      }
      continue;
    }
    if (b.skill === 'mine') {
      // 地雷：静止等待，敌人踩中即引爆（范围伤害），不参与穿透
      for (const e of s.enemies) {
        if (e.hp <= 0) continue;
        if (dist2(b.x, b.y, e.x, e.y) < (b.radius + e.radius) ** 2) {
          explodeMine(s, b.x, b.y, b.damage, b.blastRadius ?? 80);
          s.bullets.splice(i, 1);
          break;
        }
      }
    } else {
      const isBlade = b.skill === 'blade';
      const retMul = b.skill === 'boomerang' && b.returning ? boomerangReturnMul : 1;
      for (const e of s.enemies) {
        if (e.hp <= 0 || b.hitIds.includes(e.id)) continue;
        if (dist2(b.x, b.y, e.x, e.y) < (b.radius + e.radius) ** 2) {
          // 飞刀对 Boss 与精英 ×2.5（基础武器补正）
          const mul = isBlade && (e.type === 'boss' || e.type === 'elite') ? BLADE_ELITE_MUL : 1;
          damageEnemy(s, e, b.damage * mul * retMul, SKILLS[b.skill].color, { noCrit: isBlade ? false : true });
          b.hitIds.push(e.id);
          if (b.pierce <= 0 && !canReturn) { s.bullets.splice(i, 1); break; }
          b.pierce--;
        }
      }
    }
  }
}

/** 延迟爆炸队列（爆炸光圈 L2/L3 依次炸） */
export function updateBlastQueue(s: GameState, dt: number): void {
  for (let i = s.blastQueue.length - 1; i >= 0; i--) {
    const q = s.blastQueue[i]!;
    q.delay -= dt;
    if (q.delay <= 0) {
      dealBlast(s, q.x, q.y, q.radius, q.dmg, q.knockMul);
      s.events.push({ type: 'blast', x: q.x, y: q.y, radius: q.radius, color: q.color });
      s.blastQueue.splice(i, 1);
    }
  }
}

export function updateTornadoes(s: GameState, dt: number): void {
  for (let i = s.tornadoes.length - 1; i >= 0; i--) {
    const t = s.tornadoes[i]!;
    const poison = t.kind === 'poison';
    const tintColor = poison ? '#a4f25c' : '#9fe8ff';
    t.life -= dt;
    if (t.life <= 0) { s.tornadoes.splice(i, 1); continue; }
    t.angle += dt * (poison ? 2.2 : 6);
    // 龙卷风跟随目标怪（目标死了就近补）；毒沼定点不动
    if (!poison) {
      let target = s.enemies.find((e) => e.id === t.targetId && e.hp > 0);
      if (!target) {
        target = nearestEnemy(s, t.x, t.y, 600) ?? undefined;
        if (target) t.targetId = target.id;
      }
      if (target) {
        const dx = target.x - t.x, dy = target.y - t.y;
        const d = hypot(dx, dy) || 1;
        t.x += (dx / d) * 90 * dt;
        t.y += (dy / d) * 90 * dt;
      }
      // 吸附周围怪物（L2 起）
      if (t.pull) {
        const r2 = t.radius * t.radius;
        for (const e of s.enemies) {
          if (e.hp <= 0 || e.type === 'boss') continue;
          const d2 = dist2(t.x, t.y, e.x, e.y);
          if (d2 > r2) continue;
          const d = Math.sqrt(d2) || 1;
          const pull = (1 - d / t.radius) * 140;
          e.knockX -= ((e.x - t.x) / d) * pull * dt * 8;
          e.knockY -= ((e.y - t.y) / d) * pull * dt * 8;
        }
      }
    }
    // 周期伤害；毒沼 L2 起附带减速
    const r2 = t.radius * t.radius;
    t.tick -= dt;
    if (t.tick <= 0) {
      t.tick = POISON_TICK;
      for (const e of s.enemies) {
        if (e.hp <= 0) continue;
        if (dist2(t.x, t.y, e.x, e.y) < r2) {
          damageEnemy(s, e, t.damage, tintColor, { noCrit: true });
          if (t.slow > 0) e.slow = Math.max(e.slow, 0.4);
        }
      }
    }
    // 漩涡/毒泡粒子
    if (s.particles.length < MAX_PARTICLES - 8) {
      const a = t.angle;
      const r = t.radius * (0.35 + 0.6 * Math.abs(Math.sin(t.angle * 0.7)));
      s.particles.push({
        x: t.x + Math.cos(a) * r, y: t.y + Math.sin(a) * r,
        vx: poison ? 0 : -Math.sin(a) * 130, vy: poison ? 26 : Math.cos(a) * 130,
        life: 0.45, maxLife: 0.45, size: 4, color: tintColor, trail: true,
      });
    }
  }
}

export function updateOrbs(s: GameState, dt: number, p: Player): void {
  // 拾取圈：基础恒定 60，词条「磁感」乘算；磁铁道具期间全屏吸附
  const { pickupMul } = levelConfig(s.levelId);
  const pickupR = s.magnetT > 0 ? Infinity : pickupRadius(pickupMul);
  const pickup2 = pickupR === Infinity ? Infinity : pickupR * pickupR;
  const eat2 = (p.radius + 6) ** 2;
  for (let i = s.orbs.length - 1; i >= 0; i--) {
    const o = s.orbs[i]!;
    o.age += dt;
    if (!o.landed) {
      o.x += o.vx * dt; o.y += o.vy * dt;
      o.vx *= Math.exp(-5 * dt); o.vy *= Math.exp(-5 * dt);
      if (o.age > 0.4) o.landed = true;
    }
    const d2 = dist2(o.x, o.y, p.x, p.y);
    if (!o.pulling && d2 < pickup2) o.pulling = true;
    if (o.pulling) {
      const d = Math.sqrt(d2) || 1;
      const speed = Math.max(PICKUP_PULL_SPEED, 320 + (60 - Math.min(d, 60)) * 3);
      o.x += ((p.x - o.x) / d) * speed * dt;
      o.y += ((p.y - o.y) / d) * speed * dt;
      if (s.particles.length < MAX_PARTICLES - 4 && s.rng.next() < 0.35) {
        s.particles.push({
          x: o.x, y: o.y, vx: 0, vy: 0,
          life: 0.22, maxLife: 0.22, size: 3, color: '#aaffcc', trail: true,
        });
      }
    }
    if (d2 < eat2) {
      s.events.push({ type: 'pickup', x: o.x, y: o.y, value: o.value, soul: s.evolved });
      // 满构筑后经验球变魂晶：不再升级（已满），每 60 个释放一次全屏冲击波
      if (s.evolved) {
        s.soulCount += o.value;
        while (s.soulCount >= SOUL_WAVE_EVERY) {
          s.soulCount -= SOUL_WAVE_EVERY;
          soulWave(s);
        }
      } else {
        gainXp(s, o.value);
      }
      addText(s, o.x, o.y, `+${o.value}`, s.evolved ? '#d6c4ff' : '#7ee2a8', 12);
      s.orbs.splice(i, 1);
    }
  }
}

/** 魂晶冲击波：屏幕内小怪 35% 最大生命伤害 + 击退，Boss/精英 2%，玩家回血 15%（5.6） */
function soulWave(s: GameState): void {
  s.events.push({ type: 'soulWave' });
  s.shake = Math.max(s.shake, 10);
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    if (e.type === 'boss' || e.type === 'elite') {
      damageEnemy(s, e, e.maxHp * 0.02, '#d6c4ff', { noCrit: true });
    } else {
      damageEnemy(s, e, e.maxHp * 0.35, '#d6c4ff', { noCrit: true, knockMul: 3 });
    }
  }
  const p = s.player;
  p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.15);
}

export function updatePickups(s: GameState, dt: number, p: Player): void {
  for (let i = s.pickups.length - 1; i >= 0; i--) {
    const pk = s.pickups[i]!;
    pk.age += dt;
    if (dist2(pk.x, pk.y, p.x, p.y) < (p.radius + 14) ** 2) {
      s.events.push({ type: 'pickupProp', kind: pk.kind });
      if (pk.kind === 'heal') {
        p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.3);
        addText(s, p.x, p.y - 26, '+30% HP', '#7ee2a8', 16);
      } else if (pk.kind === 'magnet') {
        s.magnetT = 3;
        addText(s, p.x, p.y - 26, '磁铁！', '#c0ff8a', 16);
      } else if (pk.kind === 'bomb') {
        // 炸弹清屏：小怪全灭（正常掉经验），Boss 不受影响
        s.events.push({ type: 'blast', x: p.x, y: p.y, radius: 520, color: '#ffd166' });
        s.shake = Math.max(s.shake, 16);
        for (const e of [...s.enemies]) {
          if (e.hp <= 0 || e.type === 'boss') continue;
          damageEnemy(s, e, 9999, '#ffd166', { noCrit: true });
        }
      }
      s.pickups.splice(i, 1);
    }
  }
}

/** Boss 大招伤害：轰炸圈/落雷按半径命中，激光扫射按光束路径命中 */
export function applyUltDamage(s: GameState, ev: { x: number; y: number; radius: number; kind: 'bomb' | 'bolt' | 'sweep'; damage: number }): void {
  const p = s.player;
  if (ev.kind === 'sweep') {
    const boss = s.enemies.find((e) => e.type === 'boss');
    const x1 = boss?.x ?? ev.x, y1 = boss?.y ?? ev.y;
    s.events.push({ type: 'laserBeam', x1, y1, x2: ev.x, y2: ev.y, color: '#ff4d6d' });
    if (pointSegDist2(p.x, p.y, x1, y1, ev.x, ev.y) < 26 * 26) hurtPlayer(s, ev.damage);
  } else if (dist2(ev.x, ev.y, p.x, p.y) < ev.radius * ev.radius) {
    hurtPlayer(s, ev.damage);
  }
}

// ---------- 特效 ----------

export function updateFx(s: GameState, dt: number): void {
  for (let i = s.particles.length - 1; i >= 0; i--) {
    const q = s.particles[i]!;
    q.life -= dt;
    if (q.life <= 0) { s.particles.splice(i, 1); continue; }
    q.x += q.vx * dt; q.y += q.vy * dt;
    q.vx *= Math.exp(-2.6 * dt); q.vy *= Math.exp(-2.6 * dt);
  }
  for (let i = s.texts.length - 1; i >= 0; i--) {
    const t = s.texts[i]!;
    t.life -= dt;
    if (t.life <= 0) { s.texts.splice(i, 1); continue; }
    t.y -= 34 * dt;
  }
  s.shake *= Math.exp(-8 * dt);
  if (s.shake < 0.2) s.shake = 0;
}