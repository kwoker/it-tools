// 割草幸存者 · 游戏状态机：tick 推进、碰撞、伤害、经验、升级、Boss 触发
// 纯逻辑，零 DOM/BOM；状态原地推进（几百实体每帧复制会 GC 抖动）
// 帧事件写入 state.events，渲染层消费后清空

import {
  WORLD_W, WORLD_H, MAX_LEVEL, SKILLS, SKILL_IDS, ENEMY_BASE, levelConfig, xpForLevel,
  bladeCd, bladeCount, bladeDmg, orbitCount, orbitRadius, orbitDmg,
  chainCd, chainJumps, chainDmg, blastCd, blastRadius, blastDmg,
  frostRadius, frostSlow, vampHeal, vampRegen,
  type SkillDef,
} from './config';
import { Rng } from './rng';
import type {
  GameState, Player, Enemy, Bullet, Orb, EnemyType, SkillId, Input, UpgradeOption,
} from './types';

const MAX_ENEMIES = 200;
const MAX_PARTICLES = 320;
const MAX_TEXTS = 40;
const COMBO_WINDOW = 2.4;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx, dy = ay - by;
  return dx * dx + dy * dy;
}

/** 开新局：关卡号 → 固定种子 → 固定波次；每关等级重置为 1 */
export function createGame(levelId: number, seed = levelId * 7919 + 104729): GameState {
  const player: Player = {
    x: WORLD_W / 2, y: WORLD_H / 2,
    vx: 0, vy: 0,
    hp: 100, maxHp: 100,
    level: 1, xp: 0, xpNext: xpForLevel(1),
    radius: 13, speed: 178,
    invuln: 0,
    skills: { blade: 1, orbit: 0, chain: 0, blast: 0, frost: 0, vamp: 0 },
    orbitAngle: 0,
    cooldowns: {},
  };
  const cfg = levelConfig(levelId);
  return {
    levelId, time: 0, player,
    enemies: [], bullets: [], orbs: [], particles: [], texts: [], events: [],
    rng: new Rng(seed),
    spawnTimer: 0.6,
    kills: 0, killTarget: cfg.killTarget,
    combo: 0, comboTimer: 0, maxCombo: 0,
    bossSpawned: false, bossDead: false, victory: false, gameOver: false,
    upgrades: [], pendingLevels: 0,
    nextId: 1, shake: 0, hitstop: 0,
    worldW: WORLD_W, worldH: WORLD_H,
  };
}

/** 推进一帧。dt 固定 1/60，返回后 events 需由渲染层消费并清空 */
export function step(s: GameState, input: Input, dt: number): void {
  if (s.victory || s.gameOver || s.upgrades.length > 0) return;
  if (s.hitstop > 0) { s.hitstop -= dt; return; }

  s.time += dt;
  const p = s.player;
  const cfg = levelConfig(s.levelId);

  // ---- 玩家移动：输入归一化 + 速度平滑，四周边界夹紧 ----
  let ix = input.dx, iy = input.dy;
  const len = Math.hypot(ix, iy);
  if (len > 1) { ix /= len; iy /= len; }
  const targetVx = ix * p.speed, targetVy = iy * p.speed;
  const smoothing = 1 - Math.exp(-18 * dt);
  p.vx += (targetVx - p.vx) * smoothing;
  p.vy += (targetVy - p.vy) * smoothing;
  p.x = clamp(p.x + p.vx * dt, p.radius, s.worldW - p.radius);
  p.y = clamp(p.y + p.vy * dt, p.radius, s.worldH - p.radius);
  p.invuln = Math.max(0, p.invuln - dt);
  p.orbitAngle += dt * 2.6;

  // ---- 技能冷却 ----
  for (const k in p.cooldowns) p.cooldowns[k] = Math.max(0, p.cooldowns[k]! - dt);
  if (p.skills.vamp > 0) p.hp = Math.min(p.maxHp, p.hp + vampRegen(p.skills.vamp) * dt);

  // ---- 自动技能 ----
  if (p.skills.blade > 0 && ready(p, 'blade', bladeCd(p.skills.blade))) {
    fireBlades(s, p.skills.blade);
    p.cooldowns.blade = bladeCd(p.skills.blade);
  }
  if (p.skills.chain > 0 && ready(p, 'chain', chainCd(p.skills.chain))) {
    fireChain(s, p.skills.chain);
    p.cooldowns.chain = chainCd(p.skills.chain);
  }
  if (p.skills.blast > 0 && ready(p, 'blast', blastCd(p.skills.blast))) {
    fireBlast(s, p.skills.blast);
    p.cooldowns.blast = blastCd(p.skills.blast);
  }

  // ---- 刷怪：随时间加密，从玩家四周包抄 ----
  s.spawnTimer -= dt;
  if (s.spawnTimer <= 0 && !s.victory && !s.gameOver) {
    const interval = cfg.spawnInterval * Math.max(0.5, 1 - s.time / 190);
    s.spawnTimer = interval;
    const count = 1 + Math.floor(s.time / 45) + (s.rng.next() < 0.25 ? 1 : 0);
    for (let i = 0; i < count && s.enemies.length < MAX_ENEMIES; i++) spawnEnemy(s, cfg);
  }

  // ---- Boss 登场：击杀达标 ----
  if (!s.bossSpawned && s.kills >= s.killTarget) spawnBoss(s, cfg);

  // ---- 实体更新 ----
  updateEnemies(s, dt, cfg);
  updateBullets(s, dt);
  updateOrbs(s, dt, p);
  updateFx(s, dt);

  // ---- 连击窗口 ----
  if (s.combo > 0) {
    s.comboTimer -= dt;
    if (s.comboTimer <= 0) s.combo = 0;
  }

  // ---- 死亡 ----
  if (p.hp <= 0 && !s.victory) {
    p.hp = 0;
    s.gameOver = true;
    s.events.push({ type: 'gameOver' });
  }
}

function ready(p: Player, key: string, cd: number): boolean {
  return (p.cooldowns[key] ?? 0) <= 0 && cd > 0;
}

function spawnEnemy(s: GameState, cfg: ReturnType<typeof levelConfig>): void {
  // 在玩家周围 340~440 距离随机角度生成，保证"从四面八方来"，且不会贴脸
  const a = s.rng.range(0, Math.PI * 2);
  const d = s.rng.range(340, 440);
  const x = clamp(s.player.x + Math.cos(a) * d, 16, s.worldW - 16);
  const y = clamp(s.player.y + Math.sin(a) * d, 16, s.worldH - 16);
  let type: EnemyType = 'grunt';
  const roll = s.rng.next();
  if (s.time > cfg.unlockTank && roll < 0.16) type = 'tank';
  else if (s.time > cfg.unlockRunner && roll < 0.45) type = 'runner';
  const base = ENEMY_BASE[type];
  s.enemies.push({
    id: s.nextId++, type,
    x, y, vx: 0, vy: 0, knockX: 0, knockY: 0,
    hp: base.hp * cfg.hpMul, maxHp: base.hp * cfg.hpMul,
    radius: base.radius, speed: base.speed * cfg.speedMul,
    damage: base.damage, xp: base.xp,
    flash: 0, slow: 0, attackCd: 0, phase: 1,
  });
}

function spawnBoss(s: GameState, cfg: ReturnType<typeof levelConfig>): void {
  s.bossSpawned = true;
  // 从离玩家最远的一侧登场，给玩家反应时间
  const x = s.player.x < s.worldW / 2 ? s.worldW - 70 : 70;
  const y = clamp(s.player.y, 70, s.worldH - 70);
  const base = ENEMY_BASE.boss;
  s.enemies.push({
    id: s.nextId++, type: 'boss',
    x, y, vx: 0, vy: 0, knockX: 0, knockY: 0,
    hp: cfg.bossHp, maxHp: cfg.bossHp,
    radius: base.radius, speed: base.speed * cfg.speedMul,
    damage: base.damage, xp: base.xp,
    flash: 0, slow: 0, attackCd: 1.8, phase: 1,
  });
  s.shake = 12;
  s.events.push({ type: 'bossSpawn', x, y });
}

function fireBlades(s: GameState, lv: number): void {
  const p = s.player;
  const target = nearestEnemy(s, p.x, p.y, 1000);
  const baseAngle = target ? Math.atan2(target.y - p.y, target.x - p.x) : -Math.PI / 2;
  const count = bladeCount(lv);
  for (let i = 0; i < count; i++) {
    // 多发时扇形展开，等级越高覆盖越宽
    const spread = (i - (count - 1) / 2) * 0.14;
    const a = baseAngle + spread;
    const speed = 430;
    s.bullets.push({
      id: s.nextId++, x: p.x, y: p.y,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      radius: 6, damage: bladeDmg(lv), life: 1.6,
      pierce: lv >= 4 ? 1 : 0, skill: 'blade', hitIds: [],
    });
  }
  s.events.push({ type: 'shoot', skill: 'blade' });
}

function fireChain(s: GameState, lv: number): void {
  const p = s.player;
  let cur = nearestEnemy(s, p.x, p.y, 340);
  if (!cur) return;
  const hit = new Set<number>();
  const dmg = chainDmg(lv);
  let prevX = p.x, prevY = p.y;
  for (let i = 0; i <= chainJumps(lv) && cur; i++) {
    hit.add(cur.id);
    s.events.push({ type: 'chain', x1: prevX, y1: prevY, x2: cur.x, y2: cur.y });
    prevX = cur.x; prevY = cur.y;
    damageEnemy(s, cur, dmg, '#ffe066');
    cur = nearestEnemy(s, cur.x, cur.y, 150, hit);
  }
  s.events.push({ type: 'shoot', skill: 'chain' });
}

function fireBlast(s: GameState, lv: number): void {
  const p = s.player;
  const radius = blastRadius(lv);
  const r2 = radius * radius;
  for (const e of s.enemies) {
    if (dist2(p.x, p.y, e.x, e.y) < r2) damageEnemy(s, e, blastDmg(lv), '#ff8a5c');
  }
  s.events.push({ type: 'blast', x: p.x, y: p.y, radius });
  s.shake = Math.max(s.shake, 5);
}

function nearestEnemy(
  s: GameState, x: number, y: number, maxDist: number, exclude?: Set<number>,
): Enemy | null {
  let best: Enemy | null = null;
  let bestD = maxDist * maxDist;
  for (const e of s.enemies) {
    if (e.hp <= 0 || (exclude && exclude.has(e.id))) continue;
    const d = dist2(x, y, e.x, e.y);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

function updateEnemies(s: GameState, dt: number, cfg: ReturnType<typeof levelConfig>): void {
  const p = s.player;
  const frostLv = p.skills.frost;
  const fRadius = frostLv > 0 ? frostRadius(frostLv) : 0;
  const fSlow = frostLv > 0 ? frostSlow(frostLv) : 0;
  const orbitLv = p.skills.orbit;
  const balls = orbitLv > 0 ? orbitCount(orbitLv) : 0;
  const oRadius = orbitLv > 0 ? orbitRadius(orbitLv) : 0;
  const oDmg = orbitLv > 0 ? orbitDmg(orbitLv) : 0;

  for (let i = s.enemies.length - 1; i >= 0; i--) {
    const e = s.enemies[i]!;
    if (e.hp <= 0) { s.enemies.splice(i, 1); continue; }
    e.flash = Math.max(0, e.flash - dt);
    e.slow = Math.max(0, e.slow - dt);

    // 冰冻领域：进入范围持续刷新减速
    if (fRadius > 0 && dist2(p.x, p.y, e.x, e.y) < fRadius * fRadius) e.slow = 0.15;
    const slowFactor = e.slow > 0 ? 1 - fSlow : 1;

    // 朝玩家移动 + 击退衰减
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    e.vx = (dx / d) * e.speed * slowFactor;
    e.vy = (dy / d) * e.speed * slowFactor;
    e.x = clamp(e.x + (e.vx + e.knockX) * dt, e.radius, s.worldW - e.radius);
    e.y = clamp(e.y + (e.vy + e.knockY) * dt, e.radius, s.worldH - e.radius);
    e.knockX *= Math.exp(-9 * dt);
    e.knockY *= Math.exp(-9 * dt);

    // 环绕光球：接触伤害，靠 flash 做独立命中冷却
    if (balls > 0 && e.flash <= 0) {
      for (let b = 0; b < balls; b++) {
        const a = p.orbitAngle + (b / balls) * Math.PI * 2;
        const bx = p.x + Math.cos(a) * oRadius, by = p.y + Math.sin(a) * oRadius;
        if (dist2(bx, by, e.x, e.y) < (e.radius + 8) ** 2) {
          damageEnemy(s, e, oDmg, '#b98cff');
          e.flash = 0.32;
          break;
        }
      }
    }

    // 接触玩家造成伤害（玩家有无敌帧）
    if (p.invuln <= 0 && dist2(p.x, p.y, e.x, e.y) < (p.radius + e.radius) ** 2) {
      hurtPlayer(s, e.damage);
    }

    // Boss 弹幕：两阶段，血少时更快更密
    if (e.type === 'boss') {
      if (e.hp <= e.maxHp * 0.5 && e.phase === 1) {
        e.phase = 2;
        s.shake = Math.max(s.shake, 9);
        s.events.push({ type: 'bossHit', x: e.x, y: e.y });
      }
      e.attackCd -= dt;
      if (e.attackCd <= 0) {
        e.attackCd = e.phase === 2 ? 0.85 : 1.5;
        const shots = e.phase === 2 ? 8 : 5;
        const offset = s.rng.range(0, Math.PI * 2);
        for (let k = 0; k < shots; k++) {
          const a = offset + (k / shots) * Math.PI * 2;
          const spd = 165;
          s.bullets.push({
            id: s.nextId++, x: e.x, y: e.y,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            radius: 8, damage: 10, life: 4, pierce: 0, skill: 'boss', hitIds: [],
          });
        }
      }
    }
  }
}

function damageEnemy(s: GameState, e: Enemy, dmg: number, color: string): void {
  if (e.hp <= 0) return;
  e.hp -= dmg;
  e.flash = Math.max(e.flash, 0.09);
  // 击退：轻怪退得多，Boss 免疫
  if (e.type !== 'boss') {
    const dx = e.x - s.player.x, dy = e.y - s.player.y;
    const d = Math.hypot(dx, dy) || 1;
    const force = e.type === 'tank' ? 55 : 110;
    e.knockX += (dx / d) * force;
    e.knockY += (dy / d) * force;
  }
  s.hitstop = Math.max(s.hitstop, 0.028);
  s.shake = Math.max(s.shake, e.type === 'boss' ? 3 : 1.6);
  s.events.push({ type: 'hit', x: e.x, y: e.y, damage: Math.round(dmg), color });
  addText(s, e.x, e.y - e.radius, String(Math.round(dmg)), color, 15);
  if (e.hp <= 0) killEnemy(s, e);
}

function killEnemy(s: GameState, e: Enemy): void {
  s.kills++;
  s.combo++;
  s.comboTimer = COMBO_WINDOW;
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  if (s.combo > 0 && s.combo % 10 === 0) s.events.push({ type: 'combo', count: s.combo });
  s.events.push({ type: 'kill', x: e.x, y: e.y, enemyType: e.type, color: ENEMY_BASE[e.type].color });

  // 粒子爆炸
  const color = ENEMY_BASE[e.type].color;
  const n = e.type === 'boss' ? 60 : e.type === 'tank' ? 18 : 10;
  for (let i = 0; i < n && s.particles.length < MAX_PARTICLES; i++) {
    const a = s.rng.range(0, Math.PI * 2);
    const spd = s.rng.range(60, e.type === 'boss' ? 320 : 200);
    const life = s.rng.range(0.3, 0.75);
    s.particles.push({
      x: e.x, y: e.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
      life, maxLife: life, size: s.rng.range(2, e.type === 'boss' ? 8 : 5), color,
    });
  }

  // 吸血光环
  const vampLv = s.player.skills.vamp;
  if (vampLv > 0) s.player.hp = Math.min(s.player.maxHp, s.player.hp + vampHeal(vampLv));

  if (e.type === 'boss') {
    s.bossDead = true;
    s.victory = true;
    s.shake = 18;
    s.events.push({ type: 'victory' });
    return;
  }
  // 掉经验球：先向外弹开，再被磁吸
  const orbCount = e.xp > 1 ? e.xp : 1;
  for (let i = 0; i < orbCount; i++) {
    const a = s.rng.range(0, Math.PI * 2);
    const spd = s.rng.range(25, 70);
    s.orbs.push({
      x: e.x, y: e.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
      value: 1, life: 18, age: 0,
    });
  }
}

function hurtPlayer(s: GameState, dmg: number): void {
  if (s.player.invuln > 0) return;
  s.player.hp -= dmg;
  s.player.invuln = 0.65;
  s.shake = Math.max(s.shake, 8);
  s.events.push({ type: 'hurt', x: s.player.x, y: s.player.y, damage: Math.round(dmg) });
  addText(s, s.player.x, s.player.y - 20, `-${Math.round(dmg)}`, '#ff5d7a', 19);
}

function updateBullets(s: GameState, dt: number): void {
  for (let i = s.bullets.length - 1; i >= 0; i--) {
    const b = s.bullets[i]!;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (b.life <= 0 || b.x < -20 || b.y < -20 || b.x > s.worldW + 20 || b.y > s.worldH + 20) {
      s.bullets.splice(i, 1);
      continue;
    }
    if (b.skill === 'boss') {
      // Boss 弹幕只打玩家
      if (s.player.invuln <= 0 && dist2(b.x, b.y, s.player.x, s.player.y) < (b.radius + s.player.radius) ** 2) {
        hurtPlayer(s, b.damage);
        s.bullets.splice(i, 1);
      }
      continue;
    }
    // 玩家子弹命中怪物
    let removed = false;
    for (const e of s.enemies) {
      if (e.hp <= 0 || b.hitIds.includes(e.id)) continue;
      if (dist2(b.x, b.y, e.x, e.y) < (b.radius + e.radius) ** 2) {
        damageEnemy(s, e, b.damage, SKILLS.blade.color);
        b.hitIds.push(e.id);
        if (b.pierce <= 0) { s.bullets.splice(i, 1); removed = true; break; }
        b.pierce--;
      }
    }
    void removed;
  }
}

function updateOrbs(s: GameState, dt: number, p: Player): void {
  const magnet = Math.min(340, 150 + p.level * 10);
  const magnet2 = magnet * magnet;
  for (let i = s.orbs.length - 1; i >= 0; i--) {
    const o = s.orbs[i]!;
    o.life -= dt; o.age += dt;
    if (o.life <= 0) { s.orbs.splice(i, 1); continue; }
    o.x += o.vx * dt; o.y += o.vy * dt;
    o.vx *= Math.exp(-3.5 * dt); o.vy *= Math.exp(-3.5 * dt);
    const d2 = dist2(o.x, o.y, p.x, p.y);
    // 落地 0.5s 后全屏自动追踪：保证挂机也能吃到经验，这是割草类的爽感基础
    if (d2 < magnet2 || o.age > 0.5) {
      const d = Math.sqrt(d2) || 1;
      const pull = o.age > 0.5 ? 700 : 420 + (magnet - d) * 4;
      o.vx += ((p.x - o.x) / d) * pull * dt * 5;
      o.vy += ((p.y - o.y) / d) * pull * dt * 5;
    }
    if (d2 < (p.radius + 6) ** 2) {
      gainXp(s, o.value);
      s.events.push({ type: 'pickup', x: o.x, y: o.y, value: o.value });
      addText(s, o.x, o.y, `+${o.value}`, '#7ee2a8', 12);
      s.orbs.splice(i, 1);
    }
  }
}

function gainXp(s: GameState, amount: number): void {
  const p = s.player;
  p.xp += amount;
  while (p.xp >= p.xpNext && p.level < MAX_LEVEL) {
    p.xp -= p.xpNext;
    p.level++;
    p.level > 0 && (p.maxHp += 4);
    p.hp = Math.min(p.maxHp, p.hp + 8);
    p.xpNext = xpForLevel(p.level);
    s.pendingLevels++;
    s.events.push({ type: 'levelup', level: p.level });
    if (s.pendingLevels === 1 && s.upgrades.length === 0) {
      s.upgrades = rollUpgrades(s);
    }
  }
  if (p.level >= MAX_LEVEL) { p.xp = 0; p.xpNext = 0; }
}

/** 三选一：约一半概率强化已有技能（滚雪球），其余给新技能 */
function rollUpgrades(s: GameState): UpgradeOption[] {
  const p = s.player;
  const owned = SKILL_IDS.filter((id) => p.skills[id] > 0 && p.skills[id] < SKILLS[id].maxLevel);
  const fresh = SKILL_IDS.filter((id) => p.skills[id] === 0);
  const pool: SkillId[] = [];
  const wantOwned = owned.length > 0 && (fresh.length === 0 || s.rng.next() < 0.55);
  const source = wantOwned ? owned : fresh.length > 0 ? fresh : owned;
  pool.push(...source);
  s.rng.shuffle(pool);
  const picked = pool.slice(0, 3);
  // 不足 3 个时用其它未满级技能补齐
  if (picked.length < 3) {
    const rest = SKILL_IDS.filter((id) => p.skills[id] < SKILLS[id].maxLevel && !picked.includes(id));
    s.rng.shuffle(rest);
    picked.push(...rest.slice(0, 3 - picked.length));
  }
  return picked.map((id) => {
    const def: SkillDef = SKILLS[id];
    const lv = p.skills[id] + 1;
    return {
      skill: id, name: def.name, icon: def.icon, level: lv,
      desc: def.desc(lv), color: def.color,
    };
  });
}

/** 选卡：应用升级并弹出下一次（连升多级时） */
export function applyUpgrade(s: GameState, skill: SkillId): void {
  if (s.upgrades.length === 0) return;
  s.player.skills[skill] = Math.min(SKILLS[skill].maxLevel, s.player.skills[skill] + 1);
  s.upgrades = [];
  s.pendingLevels = Math.max(0, s.pendingLevels - 1);
  if (s.player.level >= MAX_LEVEL && s.pendingLevels === 0) {
    // 满级进化：所有技能再各升一级作为终局爆发
    for (const id of SKILL_IDS) {
      if (s.player.skills[id] > 0) s.player.skills[id] = Math.min(SKILLS[id].maxLevel, s.player.skills[id] + 1);
    }
    s.events.push({ type: 'evolve', skill });
  } else if (s.pendingLevels > 0) {
    s.upgrades = rollUpgrades(s);
  }
}

function addText(s: GameState, x: number, y: number, text: string, color: string, size: number): void {
  if (s.texts.length >= MAX_TEXTS) s.texts.shift();
  s.texts.push({ x, y, text, life: 0.7, maxLife: 0.7, color, size });
}

function updateFx(s: GameState, dt: number): void {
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
