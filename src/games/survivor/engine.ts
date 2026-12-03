// 割草幸存者 · 游戏状态机：tick 推进、碰撞、伤害、经验、升级、Boss 触发
// 纯逻辑，零 DOM/BOM；状态原地推进（几百实体每帧复制会 GC 抖动）
// 帧事件写入 state.events，渲染层消费后清空
// 五轮：飞刀转基础武器（随人物等级成长、不进卡池）、100 级每 5 级选卡、
//       数值配比重标定、前期刷怪放缓、关卡词条乘区、主题化障碍生成

import {
  WORLD_W, WORLD_H, MAX_LEVEL, MAX_ENEMIES, MAX_ORBS, UPGRADE_EVERY, CARD_GAP, SKILLS, POOL_SKILL_IDS, ENEMY_BASE,
  levelConfig, levelDmgMul, xpForLevel, pickupRadius, WAVE_MARKS, waveSize, spawnBatchSize, maxMasteredSkills,
  bladeCd, bladeCount, bladeDmg, bladePierce, orbitCount, orbitRadius, orbitDmg,
  chainCd, chainJumps, chainDmg, blastCd, blastRadius, blastDmg,
  frostRadius, frostSlow, vampHeal, vampRegen,
  boomerangCd, boomerangCount, boomerangRange, boomerangDmg, boomerangPierce,
  tornadoCd, tornadoRadius, tornadoDmg, tornadoLife,
  laserCd, laserDmg, laserPierce, novaCd, novaCount, novaDmg,
  poisonCd, poisonRadius, poisonDmg, poisonLife, mineCd, mineCount, mineDmg, mineRadius,
  bossRingShots, bossBulletSpeed, bossAimShots,
  type SkillDef, type Obstacle,
} from './config';
import { Rng } from './rng';
import type {
  GameState, Player, Enemy, Bullet, Orb, EnemyType, SkillId, Input, UpgradeOption, Tornado,
} from './types';

const MAX_PARTICLES = 420;
const MAX_TEXTS = 40;
const COMBO_WINDOW = 2.6;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx, dy = ay - by;
  return dx * dx + dy * dy;
}

/** 关卡号 → 固定种子 → 固定障碍布局（无限关卡零内容成本）；障碍种类随主题变化 */
function makeObstacles(rng: Rng, kinds: [Obstacle['kind'], Obstacle['kind']]): Obstacle[] {
  const out: Obstacle[] = [];
  const margin = 180;
  // 核心区留空给开局走位，其余区域随机撒障碍
  for (let i = 0; i < 46; i++) {
    const x = rng.range(margin, WORLD_W - margin);
    const y = rng.range(margin, WORLD_H - margin);
    if (dist2(x, y, WORLD_W / 2, WORLD_H / 2) < 260 * 260) continue;
    if (out.some((o) => dist2(x, y, o.x, o.y) < (o.radius + 55) ** 2)) continue;
    out.push({
      x, y,
      radius: rng.range(22, 46),
      kind: rng.next() < 0.28 ? kinds[1] : kinds[0],
    });
  }
  return out;
}

/** 圆与障碍推出：玩家/怪物移动后调用，保证不能穿墙 */
function pushOutObstacles(x: number, y: number, radius: number, obstacles: Obstacle[]): { x: number; y: number } {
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

function hitsObstacle(x: number, y: number, radius: number, obstacles: Obstacle[]): boolean {
  for (const o of obstacles) {
    if (dist2(x, y, o.x, o.y) < (o.radius + radius) ** 2) return true;
  }
  return false;
}

/** 开新局：关卡号 → 固定种子 → 固定波次；每关等级重置为 1，词条乘区在开局生效 */
export function createGame(levelId: number, seed = levelId * 7919 + 104729): GameState {
  const rng = new Rng(seed);
  const cfg = levelConfig(levelId);
  const player: Player = {
    x: WORLD_W / 2, y: WORLD_H / 2,
    vx: 0, vy: 0,
    hp: 100, maxHp: 100,
    level: 1, xp: 0, xpNext: xpForLevel(1),
    radius: 13, speed: 168 * cfg.moveMul,
    invuln: 0,
    // 飞刀是基础武器（按人物等级取数），skills.blade 恒 0 不进卡池/徽章
    skills: { blade: 0, orbit: 0, chain: 0, blast: 0, frost: 0, vamp: 0, boomerang: 0, tornado: 0, magnet: 0, laser: 0, nova: 0, poison: 0, mine: 0 },
    orbitAngle: 0,
    cooldowns: {},
  };
  return {
    levelId, time: 0, player,
    enemies: [], bullets: [], orbs: [], particles: [], texts: [], tornadoes: [],
    obstacles: makeObstacles(rng, cfg.theme.kinds), events: [],
    rng,
    spawnTimer: 0.4,
    kills: 0, killTarget: cfg.killTarget,
    duration: cfg.duration, progress: 0, waveIndex: 0,
    combo: 0, comboTimer: 0, maxCombo: 0,
    bossSpawned: false, bossDead: false, victory: false, gameOver: false,
    upgrades: [], pendingLevels: 0, cardCd: 0,
    nextId: 1, shake: 0,
    worldW: WORLD_W, worldH: WORLD_H,
  };
}

/** 推进一帧。dt 固定 1/60，返回后 events 需由渲染层消费并清空 */
export function step(s: GameState, input: Input, dt: number): void {
  if (s.victory || s.gameOver || s.upgrades.length > 0) return;
  // 怪海下命中每秒上百次，顿帧整帧 return 会吞掉 time、拖住进度条；命中反馈改用受击闪白 + 震屏
  s.time += dt;
  const p = s.player;
  const cfg = levelConfig(s.levelId);

  // ---- 升级弹卡节流（六轮）：排队中有卡且过了弹卡间隔才弹，连升多级逐张弹、不连环打断 ----
  s.cardCd = Math.max(0, s.cardCd - dt);
  if (s.pendingLevels > 0 && s.cardCd <= 0 && s.upgrades.length === 0) {
    s.upgrades = rollUpgrades(s);
    s.cardCd = CARD_GAP;
  }

  // ---- 玩家移动：输入归一化 + 速度平滑 + 障碍推出 + 大地图边界夹紧 ----
  let ix = input.dx, iy = input.dy;
  const len = Math.hypot(ix, iy);
  if (len > 1) { ix /= len; iy /= len; }
  const targetVx = ix * p.speed, targetVy = iy * p.speed;
  const smoothing = 1 - Math.exp(-16 * dt);
  p.vx += (targetVx - p.vx) * smoothing;
  p.vy += (targetVy - p.vy) * smoothing;
  const moved = pushOutObstacles(
    p.x + p.vx * dt, p.y + p.vy * dt, p.radius, s.obstacles,
  );
  p.x = clamp(moved.x, p.radius, s.worldW - p.radius);
  p.y = clamp(moved.y, p.radius, s.worldH - p.radius);
  p.invuln = Math.max(0, p.invuln - dt);
  p.orbitAngle += dt * 2.8;

  // ---- 技能冷却 ----
  for (const k in p.cooldowns) p.cooldowns[k] = Math.max(0, p.cooldowns[k]! - dt);
  if (p.skills.vamp > 0) p.hp = Math.min(p.maxHp, p.hp + vampRegen(p.skills.vamp) * dt);

  // ---- 自动技能 ----
  // Boss 在场时自动技能优先锁定 Boss，否则怪海里 Boss 永远不掉血
  const boss = s.enemies.find((e) => e.type === 'boss' && e.hp > 0);
  const autoTargetRange = boss ? 1200 : 700;

  // 飞刀是基础武器：按人物等级取数，不占技能卡位
  if (ready(p, 'blade', bladeCd(p.level))) {
    fireBlades(s, p.level, boss, autoTargetRange);
    p.cooldowns.blade = bladeCd(p.level) * cfg.cdMul;
  }
  if (p.skills.chain > 0 && ready(p, 'chain', chainCd(p.skills.chain))) {
    fireChain(s, p.skills.chain, boss, autoTargetRange);
    p.cooldowns.chain = chainCd(p.skills.chain) * cfg.cdMul;
  }
  if (p.skills.blast > 0 && ready(p, 'blast', blastCd(p.skills.blast))) {
    fireBlast(s, p.skills.blast);
    p.cooldowns.blast = blastCd(p.skills.blast) * cfg.cdMul;
  }
  if (p.skills.boomerang > 0 && ready(p, 'boomerang', boomerangCd(p.skills.boomerang))) {
    fireBoomerangs(s, p.skills.boomerang, boss, autoTargetRange);
    p.cooldowns.boomerang = boomerangCd(p.skills.boomerang) * cfg.cdMul;
  }
  if (p.skills.tornado > 0 && ready(p, 'tornado', tornadoCd(p.skills.tornado))) {
    spawnTornado(s, p.skills.tornado);
    p.cooldowns.tornado = tornadoCd(p.skills.tornado) * cfg.cdMul;
  }
  if (p.skills.laser > 0 && ready(p, 'laser', laserCd(p.skills.laser))) {
    fireLaser(s, p.skills.laser, boss, autoTargetRange);
    p.cooldowns.laser = laserCd(p.skills.laser) * cfg.cdMul;
  }
  if (p.skills.nova > 0 && ready(p, 'nova', novaCd(p.skills.nova))) {
    fireNova(s, p.skills.nova);
    p.cooldowns.nova = novaCd(p.skills.nova) * cfg.cdMul;
  }
  if (p.skills.poison > 0 && ready(p, 'poison', poisonCd(p.skills.poison))) {
    spawnPoison(s, p.skills.poison);
    p.cooldowns.poison = poisonCd(p.skills.poison) * cfg.cdMul;
  }
  if (p.skills.mine > 0 && ready(p, 'mine', mineCd(p.skills.mine))) {
    fireMines(s, p.skills.mine);
    p.cooldowns.mine = mineCd(p.skills.mine) * cfg.cdMul;
  }

  // ---- 关卡进度条：时间推进，走满出 Boss ----
  if (!s.bossSpawned) s.progress = Math.min(1, s.time / s.duration);

  // ---- 常规刷怪：开局小群慢刷（五轮放缓），随时间线性加密，词条「密集」再加成 ----
  s.spawnTimer -= dt;
  if (s.spawnTimer <= 0 && !s.victory && !s.gameOver && !s.bossSpawned) {
    const interval = (cfg.spawnInterval / cfg.spawnMul) * Math.max(0.45, 1 - s.time / 240);
    s.spawnTimer = interval;
    const count = spawnBatchSize(s.time, cfg.spawnMul);
    for (let i = 0; i < count && s.enemies.length < MAX_ENEMIES; i++) spawnEnemy(s, cfg);
  }

  // ---- 怪潮：进度条到特定点突然刷一大波怪（爽感爆点），规模乘词条系数 ----
  while (s.waveIndex < WAVE_MARKS.length && s.progress >= WAVE_MARKS[s.waveIndex]!) {
    const size = waveSize(s.waveIndex, s.levelId, cfg.waveMul);
    for (let i = 0; i < size && s.enemies.length < MAX_ENEMIES; i++) spawnEnemy(s, cfg);
    s.shake = Math.max(s.shake, 10);
    s.events.push({ type: 'wave', count: size, progress: WAVE_MARKS[s.waveIndex]! });
    s.waveIndex++;
  }

  // ---- Boss 登场：进度条走满 ----
  if (!s.bossSpawned && s.progress >= 1) spawnBoss(s, cfg);

  // ---- 实体更新 ----
  updateEnemies(s, dt, cfg);
  updateBullets(s, dt);
  updateTornadoes(s, dt);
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
  // 在玩家周围 480~620 距离生成（大于常见屏幕半宽），保证从画面外涌入
  const a = s.rng.range(0, Math.PI * 2);
  const d = s.rng.range(480, 620);
  const x = clamp(s.player.x + Math.cos(a) * d, 16, s.worldW - 16);
  const y = clamp(s.player.y + Math.sin(a) * d, 16, s.worldH - 16);
  // 不在障碍里刷怪
  if (hitsObstacle(x, y, 12, s.obstacles)) return;
  let type: EnemyType = 'grunt';
  const roll = s.rng.next();
  if (s.time > cfg.unlockTank && roll < 0.14) type = 'tank';
  else if (s.time > cfg.unlockRunner && roll < 0.46) type = 'runner';
  const base = ENEMY_BASE[type];
  // 八轮：小兵特性「疾行」——本关小怪移速整体 +25%
  const hasteMul = cfg.enemyTrait?.id === 'haste' && type !== 'tank' ? 1.25 : 1;
  s.enemies.push({
    id: s.nextId++, type,
    x, y, vx: 0, vy: 0, knockX: 0, knockY: 0,
    hp: base.hp * cfg.hpMul, maxHp: base.hp * cfg.hpMul,
    radius: base.radius, speed: base.speed * cfg.speedMul * hasteMul,
    damage: base.damage * cfg.damageMul, xp: base.xp,
    flash: 0, slow: 0, attackCd: 0, phase: 1,
    orbit: s.rng.range(0, Math.PI * 2),
  });
}

function spawnBoss(s: GameState, cfg: ReturnType<typeof levelConfig>): void {
  s.bossSpawned = true;
  // 在玩家附近但屏幕外的位置登场：太远会导致自动技能打不到、Boss 战拖成僵局
  const a = s.rng.range(0, Math.PI * 2);
  const x = clamp(s.player.x + Math.cos(a) * 380, 90, s.worldW - 90);
  const y = clamp(s.player.y + Math.sin(a) * 380, 90, s.worldH - 90);
  const base = ENEMY_BASE.boss;
  s.enemies.push({
    id: s.nextId++, type: 'boss',
    x, y, vx: 0, vy: 0, knockX: 0, knockY: 0,
    hp: cfg.bossHp, maxHp: cfg.bossHp,
    radius: base.radius, speed: base.speed * cfg.speedMul,
    damage: base.damage * cfg.damageMul, xp: base.xp,
    flash: 0, slow: 0, attackCd: 1.6, phase: 1,
    orbit: 0,
    // 八轮：Boss 技能包各技能错开首冷却，登场先环形弹幕，其他手段稍后逐一亮相
    aimCd: 2.2, chargeCd: 3.5, summonCd: 5,
  });
  s.shake = 14;
  s.events.push({ type: 'bossSpawn', x, y });
}

function fireBlades(s: GameState, lv: number, boss?: Enemy | null, range = 700): void {
  const p = s.player;
  // Boss 在场时优先瞄准 Boss，否则怪海里自动技能全打小怪、Boss 不掉血
  const target = boss && dist2(p.x, p.y, boss.x, boss.y) < range * range ? boss : nearestEnemy(s, p.x, p.y, range);
  const baseAngle = target ? Math.atan2(target.y - p.y, target.x - p.x) : -Math.PI / 2;
  const count = bladeCount(lv);
  for (let i = 0; i < count; i++) {
    const spread = (i - (count - 1) / 2) * 0.12;
    const a = baseAngle + spread;
    const speed = 460;
    s.bullets.push({
      id: s.nextId++, x: p.x, y: p.y,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      radius: 6, damage: bladeDmg(lv), life: 1.5,
      pierce: bladePierce(lv), skill: 'blade', hitIds: [],
    });
    // 拖尾粒子：飞刀的酷炫残影
    s.particles.push({
      x: p.x, y: p.y, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90,
      life: 0.28, maxLife: 0.28, size: 4, color: '#7ee2ff', trail: true,
    });
  }
  s.events.push({ type: 'shoot', skill: 'blade' });
}

function fireChain(s: GameState, lv: number, boss?: Enemy | null, range = 460): void {
  const p = s.player;
  let cur = boss && dist2(p.x, p.y, boss.x, boss.y) < range * range ? boss : nearestEnemy(s, p.x, p.y, range);
  if (!cur) return;
  const hit = new Set<number>();
  const dmg = chainDmg(lv);
  let prevX = p.x, prevY = p.y;
  for (let i = 0; i <= chainJumps(lv) && cur; i++) {
    hit.add(cur.id);
    s.events.push({ type: 'chain', x1: prevX, y1: prevY, x2: cur.x, y2: cur.y });
    prevX = cur.x; prevY = cur.y;
    damageEnemy(s, cur, dmg, '#ffe066');
    cur = nearestEnemy(s, cur.x, cur.y, 200, hit);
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
  // 外圈余波：只打 r2 之外的怪（内圈已吃过满额伤害），怪海密集时一次清一片
  const outer2 = (radius + 40) ** 2;
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    const d2 = dist2(p.x, p.y, e.x, e.y);
    if (d2 >= r2 && d2 < outer2) damageEnemy(s, e, blastDmg(lv) * 0.5, '#ff8a5c');
  }
  s.shake = Math.max(s.shake, 6);
}

function fireBoomerangs(s: GameState, lv: number, boss?: Enemy | null, targetRange = 700): void {
  const p = s.player;
  const target = boss && dist2(p.x, p.y, boss.x, boss.y) < targetRange * targetRange ? boss : nearestEnemy(s, p.x, p.y, targetRange);
  const base = target ? Math.atan2(target.y - p.y, target.x - p.x) : s.rng.range(0, Math.PI * 2);
  const count = boomerangCount(lv);
  const range = boomerangRange(lv);
  for (let i = 0; i < count; i++) {
    const a = base + (i - (count - 1) / 2) * 0.4;
    const speed = 520;
    s.bullets.push({
      id: s.nextId++, x: p.x, y: p.y,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      radius: 10, damage: boomerangDmg(lv), life: 4.5,
      pierce: boomerangPierce(lv), skill: 'boomerang', hitIds: [],
      returning: false, age: 0, maxAge: range / speed, angle: a,
    });
  }
  s.events.push({ type: 'shoot', skill: 'boomerang' });
}

function spawnTornado(s: GameState, lv: number): void {
  const p = s.player;
  // 找玩家附近怪物最密集的方向生成，而不是固定在脚下
  // 怪海 700 只时不能对每只都做全量近邻统计（O(n²)）：抽样 48 个候选 + 局部计数
  let best: Enemy | null = null;
  let bestScore = -1;
  const stride = Math.max(1, Math.floor(s.enemies.length / 48));
  for (let i = 0; i < s.enemies.length; i += stride) {
    const e = s.enemies[i]!;
    if (e.hp <= 0) continue;
    const d = dist2(p.x, p.y, e.x, e.y);
    if (d > 520 * 520) continue;
    let near = 0;
    for (let k = 0; k < s.enemies.length; k += 2) {
      const o = s.enemies[k]!;
      if (o !== e && dist2(e.x, e.y, o.x, o.y) < 160 * 160) near++;
    }
    const score = near * 1000 - d / 100;
    if (score > bestScore) { bestScore = score; best = e; }
  }
  if (!best) best = nearestEnemy(s, p.x, p.y, 520);
  if (!best) return;
  const life = tornadoLife(lv);
  const t: Tornado = {
    x: best.x, y: best.y, life, maxLife: life,
    radius: tornadoRadius(lv), damage: tornadoDmg(lv),
    tick: 0, angle: 0, targetId: best.id,
  };
  s.tornadoes.push(t);
  s.events.push({ type: 'tornado', x: t.x, y: t.y });
  s.events.push({ type: 'shoot', skill: 'tornado' });
}

/** 八轮：贯穿激光——瞬发光束而非飞行弹：发射瞬间沿方向命中一条线上的敌人 */
function fireLaser(s: GameState, lv: number, boss?: Enemy | null, range = 700): void {
  const p = s.player;
  const target = boss && dist2(p.x, p.y, boss.x, boss.y) < range * range ? boss : nearestEnemy(s, p.x, p.y, range);
  const a = target ? Math.atan2(target.y - p.y, target.x - p.x) : -Math.PI / 2;
  const len = 720;
  const x2 = p.x + Math.cos(a) * len, y2 = p.y + Math.sin(a) * len;
  // 光束路径上的敌人：圆心到线段距离小于半径+光束半宽即命中，按距玩家排序取前 N 个
  const hits: Enemy[] = [];
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    if (pointSegDist2(e.x, e.y, p.x, p.y, x2, y2) < (e.radius + 14) ** 2) hits.push(e);
  }
  hits.sort((e1, e2) => dist2(p.x, p.y, e1.x, e1.y) - dist2(p.x, p.y, e2.x, e2.y));
  for (const e of hits.slice(0, laserPierce(lv))) damageEnemy(s, e, laserDmg(lv), SKILLS.laser.color);
  s.events.push({ type: 'laserBeam', x1: p.x, y1: p.y, x2, y2, color: SKILLS.laser.color });
  s.events.push({ type: 'shoot', skill: 'laser' });
}

/** 点 (px,py) 到线段 (x1,y1)-(x2,y2) 的距离平方 */
function pointSegDist2(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
  const cx = x1 + t * dx - px, cy = y1 + t * dy - py;
  return cx * cx + cy * cy;
}

/** 七轮：圣光新星——以自身为圆心向四周迸发一圈圣光弹 */
function fireNova(s: GameState, lv: number): void {
  const p = s.player;
  const count = novaCount(lv);
  const offset = s.rng.range(0, Math.PI * 2);
  for (let i = 0; i < count; i++) {
    const a = offset + (i / count) * Math.PI * 2;
    const speed = 420;
    s.bullets.push({
      id: s.nextId++, x: p.x, y: p.y,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      radius: 6, damage: novaDmg(lv), life: 0.85,
      pierce: 1, skill: 'nova', hitIds: [],
    });
  }
  s.events.push({ type: 'shoot', skill: 'nova' });
}

/** 七轮：剧毒沼泽——在怪群密集处定点留毒（复用龙卷风实体，不吸附不跟随） */
function spawnPoison(s: GameState, lv: number): void {
  const p = s.player;
  const target = nearestEnemy(s, p.x, p.y, 520);
  if (!target) return;
  const life = poisonLife(lv);
  const t: Tornado = {
    x: target.x, y: target.y, life, maxLife: life,
    radius: poisonRadius(lv), damage: poisonDmg(lv),
    tick: 0, angle: 0, targetId: 0, kind: 'poison',
  };
  s.tornadoes.push(t);
  s.events.push({ type: 'blast', x: t.x, y: t.y, radius: t.radius, color: SKILLS.poison.color });
  s.events.push({ type: 'shoot', skill: 'poison' });
}

/** 七轮：地雷阵——在脚下布静态雷，敌人踩中引爆范围伤害 */
function fireMines(s: GameState, lv: number): void {
  const p = s.player;
  const count = mineCount(lv);
  for (let i = 0; i < count; i++) {
    const ox = s.rng.range(-26, 26), oy = s.rng.range(-26, 26);
    s.bullets.push({
      id: s.nextId++, x: p.x + ox, y: p.y + oy,
      vx: 0, vy: 0,
      radius: 7, damage: mineDmg(lv), life: 14,
      pierce: 0, skill: 'mine', hitIds: [],
      blastRadius: mineRadius(lv),
    });
  }
  s.events.push({ type: 'shoot', skill: 'mine' });
}

/** 地雷引爆：范围伤害 + 冲击波特效 */
function explodeMine(s: GameState, x: number, y: number, dmg: number, radius: number): void {
  const r2 = radius * radius;
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    if (dist2(x, y, e.x, e.y) < r2) damageEnemy(s, e, dmg, SKILLS.mine.color);
  }
  s.events.push({ type: 'blast', x, y, radius, color: SKILLS.mine.color });
  s.shake = Math.max(s.shake, 6);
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
    // 八轮：小兵特性「再生」——本关肉盾缓慢回血，磨死它得持续输出
    if (cfg.enemyTrait?.id === 'regen' && e.type === 'tank' && e.hp < e.maxHp) {
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.008 * dt);
    }

    // 冰冻领域：进入范围持续刷新减速
    if (fRadius > 0 && dist2(p.x, p.y, e.x, e.y) < fRadius * fRadius) e.slow = 0.15;
    const slowFactor = e.slow > 0 ? 1 - fSlow : 1;

    // 朝玩家移动 + 绕行摆动 + 击退衰减
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    e.orbit += dt * 1.6;
    const wobble = Math.sin(e.orbit) * 0.12;
    const ux = dx / d, uy = dy / d;
    // 八轮：小兵特性「突进」——快怪周期性冲刺；Boss 蓄力冲撞——蓄力段停顿蓄势、冲刺段高速直冲
    let moveFactor = slowFactor;
    if (cfg.enemyTrait?.id === 'dash' && e.type === 'runner') {
      e.dashCd = (e.dashCd ?? 0) - dt;
      if ((e.dashCd ?? 0) <= 0) { e.dashCd = 2.6; e.dashT = 0.45; }
      if ((e.dashT ?? 0) > 0) { e.dashT = (e.dashT ?? 0) - dt; moveFactor *= 3; }
    }
    if (e.type === 'boss' && (e.chargeT ?? 0) > 0) {
      e.chargeT = (e.chargeT ?? 0) - dt;
      if ((e.chargeT ?? 0) > 0.55) {
        moveFactor = 0; // 蓄力段：原地停顿蓄势
        if (s.particles.length < MAX_PARTICLES - 2) {
          s.particles.push({
            x: e.x + s.rng.range(-34, 34), y: e.y + s.rng.range(-34, 34),
            vx: 0, vy: 0, life: 0.25, maxLife: 0.25, size: 5, color: '#ff4d6d', trail: true,
          });
        }
      } else {
        moveFactor = 6; // 冲刺段：朝玩家方向高速冲撞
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
    const moved = pushOutObstacles(
      e.x + (e.vx + e.knockX) * dt, e.y + (e.vy + e.knockY) * dt, e.radius, s.obstacles,
    );
    e.x = clamp(moved.x, e.radius, s.worldW - e.radius);
    e.y = clamp(moved.y, e.radius, s.worldH - e.radius);
    e.knockX *= Math.exp(-9 * dt);
    e.knockY *= Math.exp(-9 * dt);

    // 环绕光球：接触伤害，靠 flash 做独立命中冷却
    if (balls > 0 && e.flash <= 0) {
      for (let b = 0; b < balls; b++) {
        const a = p.orbitAngle + (b / balls) * Math.PI * 2;
        const bx = p.x + Math.cos(a) * oRadius, by = p.y + Math.sin(a) * oRadius;
        if (dist2(bx, by, e.x, e.y) < (e.radius + 8) ** 2) {
          damageEnemy(s, e, oDmg, '#b98cff');
          e.flash = 0.3;
          break;
        }
      }
    }

    // 接触玩家造成伤害（玩家有无敌帧）
    if (p.invuln <= 0 && dist2(p.x, p.y, e.x, e.y) < (p.radius + e.radius) ** 2) {
      hurtPlayer(s, e.damage);
    }

    // Boss：两阶段 + 技能包（八轮：攻击手段随关卡递进解锁，参数随关卡增强）
    if (e.type === 'boss') {
      if (e.hp <= e.maxHp * 0.5 && e.phase === 1) {
        e.phase = 2;
        s.shake = Math.max(s.shake, 10);
        s.events.push({ type: 'bossHit', x: e.x, y: e.y });
      }
      const kit = cfg.bossKit;
      const bn = Math.max(0, s.levelId - 1);
      const bDmg = Math.round(10 * cfg.damageMul); // 弹幕伤害随关卡伤害系数放大（原写死不涨，一并修掉）
      // 环形弹幕（基础技能）：弹数/弹速随关卡增长，血少时更快更密
      e.attackCd -= dt;
      if (e.attackCd <= 0) {
        e.attackCd = e.phase === 2 ? 0.72 : 1.35;
        const shots = bossRingShots(s.levelId, e.phase);
        const spd = bossBulletSpeed(s.levelId);
        const offset = s.rng.range(0, Math.PI * 2);
        for (let k = 0; k < shots; k++) {
          const a = offset + (k / shots) * Math.PI * 2;
          s.bullets.push({
            id: s.nextId++, x: e.x, y: e.y,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            radius: 8, damage: bDmg, life: 5, pierce: 0, skill: 'boss', hitIds: [],
          });
        }
      }
      // 瞄准弹幕（第 2 关起）：朝玩家扇形高速弹，躲弹幕得真走位
      if (kit.aim) {
        e.aimCd = (e.aimCd ?? 2.2) - dt;
        if (e.aimCd <= 0) {
          e.aimCd = Math.max(1.5, 2.8 - bn * 0.08);
          const shots = bossAimShots(s.levelId);
          const base = Math.atan2(p.y - e.y, p.x - e.x);
          const spd = 300 + bn * 8;
          for (let k = 0; k < shots; k++) {
            const a = base + (k - (shots - 1) / 2) * 0.14;
            s.bullets.push({
              id: s.nextId++, x: e.x, y: e.y,
              vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
              radius: 7, damage: bDmg, life: 4, pierce: 0, skill: 'boss', hitIds: [],
            });
          }
        }
      }
      // 蓄力冲撞（第 3 关起）：冷却到了进入蓄力段（移动段处理停顿与冲刺）
      if (kit.charge) {
        e.chargeCd = (e.chargeCd ?? 3.5) - dt;
        if (e.chargeCd <= 0) {
          e.chargeCd = Math.max(4.5, 7.5 - bn * 0.3);
          e.chargeT = 0.9;
        }
      }
      // 召唤小怪（第 4 关起）：在 Boss 周围一圈补兵，逼玩家边清边躲
      if (kit.summon) {
        e.summonCd = (e.summonCd ?? 5) - dt;
        if (e.summonCd <= 0) {
          e.summonCd = Math.max(5, 8 - bn * 0.25);
          const count = Math.min(10, 3 + Math.ceil(bn / 2));
          const gBase = ENEMY_BASE.grunt;
          let spawned = 0;
          for (let k = 0; k < count && s.enemies.length < MAX_ENEMIES; k++) {
            const a = (k / count) * Math.PI * 2 + s.rng.range(0, Math.PI);
            const x = clamp(e.x + Math.cos(a) * 72, 16, s.worldW - 16);
            const y = clamp(e.y + Math.sin(a) * 72, 16, s.worldH - 16);
            s.enemies.push({
              id: s.nextId++, type: 'grunt',
              x, y, vx: 0, vy: 0, knockX: 0, knockY: 0,
              hp: gBase.hp * cfg.hpMul, maxHp: gBase.hp * cfg.hpMul,
              radius: gBase.radius, speed: gBase.speed * cfg.speedMul,
              damage: gBase.damage * cfg.damageMul, xp: gBase.xp,
              flash: 0, slow: 0, attackCd: 0, phase: 1,
              orbit: s.rng.range(0, Math.PI * 2),
            });
            spawned++;
          }
          s.events.push({ type: 'bossSummon', x: e.x, y: e.y, count: spawned });
        }
      }
    }
  }
}

function updateTornadoes(s: GameState, dt: number): void {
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
        const d = Math.hypot(dx, dy) || 1;
        t.x += (dx / d) * 90 * dt;
        t.y += (dy / d) * 90 * dt;
      }
      // 吸附周围怪物（毒沼不吸，靠怪自己走进来）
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
    // 周期伤害
    const r2 = t.radius * t.radius;
    t.tick -= dt;
    if (t.tick <= 0) {
      t.tick = 0.35;
      for (const e of s.enemies) {
        if (e.hp <= 0) continue;
        if (dist2(t.x, t.y, e.x, e.y) < r2) damageEnemy(s, e, t.damage, tintColor);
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

function damageEnemy(s: GameState, e: Enemy, dmg: number, color: string): void {
  if (e.hp <= 0) return;
  // 六轮：伤害全局乘区——玩家输出随关卡与怪血同步放大，游戏内配比与第 1 关恒定
  const scaled = dmg * levelDmgMul(s.levelId);
  e.hp -= scaled;
  e.flash = Math.max(e.flash, 0.09);
  if (e.type !== 'boss') {
    const dx = e.x - s.player.x, dy = e.y - s.player.y;
    const d = Math.hypot(dx, dy) || 1;
    const force = e.type === 'tank' ? 55 : 105;
    e.knockX += (dx / d) * force;
    e.knockY += (dy / d) * force;
  }
  s.shake = Math.max(s.shake, e.type === 'boss' ? 3 : 1.4);
  s.events.push({ type: 'hit', x: e.x, y: e.y, damage: Math.round(scaled), color });
  addText(s, e.x, e.y - e.radius, String(Math.round(scaled)), color, 15);
  if (e.hp <= 0) killEnemy(s, e);
}

function killEnemy(s: GameState, e: Enemy): void {
  s.kills++;
  s.combo++;
  s.comboTimer = COMBO_WINDOW;
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  s.events.push({ type: 'kill', x: e.x, y: e.y, enemyType: e.type, color: ENEMY_BASE[e.type].color });

  const color = ENEMY_BASE[e.type].color;
  // 怪海下一死一片，粒子按剩余预算分摊，避免每只都刷满上限
  const n = e.type === 'boss' ? 80 : e.type === 'tank' ? 10 : 5;
  for (let i = 0; i < n && s.particles.length < MAX_PARTICLES; i++) {
    const a = s.rng.range(0, Math.PI * 2);
    const spd = s.rng.range(60, e.type === 'boss' ? 340 : 180);
    const life = s.rng.range(0.3, 0.7);
    s.particles.push({
      x: e.x, y: e.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
      life, maxLife: life, size: s.rng.range(2, e.type === 'boss' ? 8 : 5), color,
    });
  }

  const vampLv = s.player.skills.vamp;
  if (vampLv > 0) s.player.hp = Math.min(s.player.maxHp, s.player.hp + vampHeal(vampLv));

  // 八轮：小兵特性「裂殖」——肉盾死亡分裂两只小怪（尸体原地裂出，逼玩家补刀）
  if (e.type === 'tank' && levelConfig(s.levelId).enemyTrait?.id === 'split') {
    const cfg = levelConfig(s.levelId);
    const gBase = ENEMY_BASE.grunt;
    for (let k = 0; k < 2 && s.enemies.length < MAX_ENEMIES; k++) {
      const a = s.rng.range(0, Math.PI * 2);
      const x = clamp(e.x + Math.cos(a) * 24, e.radius, s.worldW - e.radius);
      const y = clamp(e.y + Math.sin(a) * 24, e.radius, s.worldH - e.radius);
      s.enemies.push({
        id: s.nextId++, type: 'grunt',
        x, y, vx: 0, vy: 0, knockX: 0, knockY: 0,
        hp: gBase.hp * cfg.hpMul, maxHp: gBase.hp * cfg.hpMul,
        radius: gBase.radius, speed: gBase.speed * cfg.speedMul,
        damage: gBase.damage * cfg.damageMul, xp: gBase.xp,
        flash: 0, slow: 0, attackCd: 0, phase: 1,
        orbit: s.rng.range(0, Math.PI * 2),
      });
    }
  }

  if (e.type === 'boss') {
    s.bossDead = true;
    s.victory = true;
    s.shake = 20;
    s.events.push({ type: 'victory' });
    return;
  }
  // 掉经验球：同一点附近的球合并 value（不丢经验），怪海下一片尸体只留一地大宝石
  const orbCount = e.xp > 1 ? e.xp : 1;
  for (let i = 0; i < orbCount; i++) dropOrb(s, e.x, e.y);
}

/** 掉一个经验球；24px 内有未满值的同类球就累加 value，避免 MAX_ORBS 淘汰导致经验凭空消失 */
function dropOrb(s: GameState, x: number, y: number): void {
  const start = Math.max(0, s.orbs.length - 40);
  for (let k = s.orbs.length - 1; k >= start; k--) {
    const o = s.orbs[k]!;
    if (o.pulling || o.value >= 5) continue;
    if (dist2(x, y, o.x, o.y) < 24 * 24) { o.value++; return; }
  }
  const a = s.rng.range(0, Math.PI * 2);
  const spd = s.rng.range(20, 65);
  let carry = 0;
  if (s.orbs.length >= MAX_ORBS) {
    // 上限时淘汰最远、还没飞向玩家的那颗；它的经验并入新球，避免经验凭空消失
    let far = -1, farD = -1;
    for (let k = 0; k < s.orbs.length; k++) {
      const o = s.orbs[k]!;
      if (o.pulling) continue;
      const d = dist2(o.x, o.y, s.player.x, s.player.y);
      if (d > farD) { farD = d; far = k; }
    }
    if (far < 0) return; // 全屏球都在飞向玩家，直接不生成新球（不丢已有经验）
    carry = s.orbs[far]!.value - 1; // 新球本身自带 1 点，其余继承被淘汰球
    s.orbs.splice(far, 1);
  }
  s.orbs.push({
    x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
    value: 1 + carry, life: Infinity, age: 0, landed: false, pulling: false,
  });
}

function hurtPlayer(s: GameState, dmg: number): void {
  if (s.player.invuln > 0) return;
  s.player.hp -= dmg;
  s.player.invuln = 0.6;
  s.shake = Math.max(s.shake, 9);
  s.events.push({ type: 'hurt', x: s.player.x, y: s.player.y, damage: Math.round(dmg) });
  addText(s, s.player.x, s.player.y - 20, `-${Math.round(dmg)}`, '#ff5d7a', 19);
}

function updateBullets(s: GameState, dt: number): void {
  for (let i = s.bullets.length - 1; i >= 0; i--) {
    const b = s.bullets[i]!;
    b.age = (b.age ?? 0) + dt;
    // 回旋镖：飞到最远处折返，回到玩家附近消失
    if (b.skill === 'boomerang') {
      if (!b.returning && b.age >= (b.maxAge ?? 1)) {
        b.returning = true;
        b.hitIds.length = 0; // 返程可再次命中
      }
      if (b.returning) {
        const p = s.player;
        const dx = p.x - b.x, dy = p.y - b.y;
        const d = Math.hypot(dx, dy) || 1;
        const speed = Math.hypot(b.vx, b.vy);
        b.vx = (dx / d) * speed;
        b.vy = (dy / d) * speed;
        if (d < p.radius + 8) { s.bullets.splice(i, 1); continue; }
      }
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    // 飞刀/回旋镖撞障碍：飞刀消失，回旋镖反弹；地雷落点允许贴近障碍不销毁
    if (b.skill !== 'boss' && b.skill !== 'mine' && hitsObstacle(b.x, b.y, b.radius, s.obstacles)) {
      if (b.skill === 'boomerang' && !b.returning) {
        b.returning = true;
        b.hitIds.length = 0;
      } else {
        s.bullets.splice(i, 1);
        continue;
      }
    }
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
    let removed = false;
    if (b.skill === 'mine') {
      // 地雷：静止等待，敌人踩中即引爆（范围伤害），不参与穿透
      for (const e of s.enemies) {
        if (e.hp <= 0) continue;
        if (dist2(b.x, b.y, e.x, e.y) < (b.radius + e.radius) ** 2) {
          explodeMine(s, b.x, b.y, b.damage, b.blastRadius ?? 80);
          s.bullets.splice(i, 1);
          removed = true;
          break;
        }
      }
    } else {
      for (const e of s.enemies) {
        if (e.hp <= 0 || b.hitIds.includes(e.id)) continue;
        if (dist2(b.x, b.y, e.x, e.y) < (b.radius + e.radius) ** 2) {
          damageEnemy(s, e, b.damage, SKILLS[b.skill].color);
          b.hitIds.push(e.id);
          if (b.pierce <= 0 && b.skill !== 'boomerang') { s.bullets.splice(i, 1); removed = true; break; }
          b.pierce--;
        }
      }
    }
    void removed;
  }
}

function updateOrbs(s: GameState, dt: number, p: Player): void {
  // 拾取圈：基础恒定，只有磁力核心会扩大，词条「磁感」再乘算；与渲染层画圈共用同一函数
  const { pickupMul } = levelConfig(s.levelId);
  const pickupR = pickupRadius(p.skills.magnet, pickupMul);
  const pickup2 = pickupR * pickupR;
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
    // 进入拾取圈：开始带拖尾飞向玩家，飞到贴身才结算（不再瞬移消失）
    if (!o.pulling && d2 < pickup2) o.pulling = true;
    if (o.pulling) {
      const d = Math.sqrt(d2) || 1;
      const speed = Math.max(180, 260 + (pickupR - d) * 3);
      o.x += ((p.x - o.x) / d) * speed * dt;
      o.y += ((p.y - o.y) / d) * speed * dt;
      if (s.particles.length < MAX_PARTICLES - 4 && s.rng.next() < 0.35) {
        s.particles.push({
          x: o.x, y: o.y, vx: 0, vy: 0,
          life: 0.22, maxLife: 0.22, size: 3, color: '#aaffcc', trail: true,
        });
      }
    }
    if (dist2(o.x, o.y, p.x, p.y) < eat2) {
      gainXp(s, o.value);
      s.events.push({ type: 'pickup', x: o.x, y: o.y, value: o.value });
      addText(s, o.x, o.y, `+${o.value}`, '#7ee2a8', 12);
      s.orbs.splice(i, 1);
    }
  }
}

function gainXp(s: GameState, amount: number): void {
  const p = s.player;
  const { xpMul } = levelConfig(s.levelId);
  p.xp += Math.round(amount * xpMul);
  while (p.xp >= p.xpNext && p.level < MAX_LEVEL) {
    p.xp -= p.xpNext;
    p.level++;
    p.maxHp += 5;
    p.hp = Math.min(p.maxHp, p.hp + 10);
    p.xpNext = xpForLevel(p.level);
    // 每 5 级排一次待选卡（levelup 事件只在此时发）；实际弹卡由 step 按 CARD_GAP 节流
    if (p.level % UPGRADE_EVERY === 0) {
      s.pendingLevels++;
      s.events.push({ type: 'levelup', level: p.level });
    }
  }
  if (p.level >= MAX_LEVEL) { p.xp = 0; p.xpNext = 0; }
}

/**
 * 三选一，按「升级预算守恒」生成卡池（五轮）：
 * 总技能点 = MAX_LEVEL / UPGRADE_EVERY = 20 次选卡（飞刀已转基础武器不占点），
 * 恰好练满 4 个 5 级技能。恒等式：剩余选卡数 R = 20 - 已花点数 Σlv；
 * 练满已选技能还差 5k - Σlv 点，R 够用 ⟺ 5k ≤ 20 ⟺ 已选技能数 k ≤ 4。
 * 所以卡池规则只有两条：已满级技能不出现；k 已达 4 时不再给新技能。
 * 池子不足 3 张是后期自然收敛，如实给 1~2 张，不拿废卡凑数。
 */
function rollUpgrades(s: GameState): UpgradeOption[] {
  const p = s.player;
  const owned = POOL_SKILL_IDS.filter((id) => p.skills[id] > 0);
  const open = owned.filter((id) => p.skills[id] < SKILLS[id].maxLevel);
  // 八轮：4 个技能位没全部定满前，每次弹 4 张（5 张手机上挤出屏幕）；定满后弹 3 张只升已选
  const slotsOpen = owned.length < maxMasteredSkills();
  // 保底：手上还没有战斗技能时首卡不出现磁力（纯功能卡），避免开局抽到它导致没输出被打死
  const hasCombat = POOL_SKILL_IDS.some((id) => id !== 'magnet' && p.skills[id] > 0);
  const fresh = slotsOpen
    ? POOL_SKILL_IDS.filter((id) => p.skills[id] === 0 && (hasCombat || id !== 'magnet'))
    : [];
  // 候选 = 可升级的已选技能 + 可新学的技能，整体洗牌后取前 N 张——每次弹出的组合都随机
  const pool: SkillId[] = [...open, ...fresh];
  s.rng.shuffle(pool);
  const picked = pool.slice(0, slotsOpen ? 4 : 3);
  return picked.map((id) => {
    const def: SkillDef = SKILLS[id];
    const lv = p.skills[id] + 1;
    return {
      skill: id, name: def.name, icon: def.icon, level: lv,
      desc: def.desc(lv), color: def.color,
    };
  });
}

/** 选卡：应用升级；下一张卡由 step 按 CARD_GAP 节流后再弹（连升不连环打断） */
export function applyUpgrade(s: GameState, skill: SkillId): void {
  if (s.upgrades.length === 0) return;
  s.player.skills[skill] = Math.min(SKILLS[skill].maxLevel, s.player.skills[skill] + 1);
  s.upgrades = [];
  s.pendingLevels = Math.max(0, s.pendingLevels - 1);
  // 满级只放进化特效：按预算守恒此时已选技能恰好全满，不再额外 +1
  if (s.player.level >= MAX_LEVEL && s.pendingLevels === 0) {
    s.events.push({ type: 'evolve', skill });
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
