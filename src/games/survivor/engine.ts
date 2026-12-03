// 割草幸存者 · 游戏状态机：tick 推进、碰撞、伤害、经验、升级、Boss 触发
// 纯逻辑，零 DOM/BOM；状态原地推进（几百实体每帧复制会 GC 抖动）
// 帧事件写入 state.events，渲染层消费后清空
// 九轮重构：刷怪拆 spawner.ts、Boss 行为拆 boss.ts；技能 3 级制 + 被动 + 暴击；
//           时间缩放（顿帧/演出不吞时间轴）、魂晶、道具、词条轮换

import {
  MAX_LEVEL, MAX_ORBS, CARD_GAP, SKILLS, POOL_SKILL_IDS, EVOLVE_DMG_MUL, SOUL_WAVE_EVERY,
  UPGRADE_LEVELS, SKILL_MAX_LEVEL, CRIT_CHANCE, CRIT_MUL,
  bladeCd, bladeCount, bladeDmg, BLADE_PIERCE, BLADE_ELITE_MUL, BLADE_RANGE, BLADE_SPEED, BLADE_SPREAD,
  TARGET_RANGE, TARGET_RANGE_BOSS, LASER_RANGE, CROWD_SEARCH_RANGE,
  orbitCount, orbitRadius, orbitDmg, orbitArcMul, orbitArcRange,
  chainCd, chainJumps, chainDmg, chainStun,
  blastCd, blastRadius, blastDmg, blastWaves, blastKnockMul,
  boomerangCd, boomerangCount, boomerangRange, boomerangDmg, boomerangPierce, boomerangReturnMul,
  tornadoCd, tornadoRadius, tornadoDmg, tornadoLife, tornadoPullLv, tornadoCount,
  laserCd, laserDmg, laserPierce, laserFanAngle,
  novaCd, novaCount, novaDmg, novaReturnLv,
  poisonCd, poisonRadius, poisonDmg, poisonLife, poisonSlow, poisonBurstLv, poisonBurstDmg, poisonBurstRadius, POISON_TICK,
  mineCd, mineCount, mineDmg, mineRadius, mineChainLv, mineChainRadius,
  bootsSpeed, wallReduce, focusCd,
  pickupRadius, PICKUP_PULL_SPEED, ORB_MERGE_DIST, ORB_VALUE_MAX, ORB_BIAS_TO_PLAYER,
  levelConfig, levelDmgMul, xpForLevel, WAVE_MARKS, waveSize,
  type LevelConfig,
} from './config';
import { Rng } from './rng';
import type {
  GameState, Player, Enemy, Bullet, Orb, SkillId, Input, UpgradeOption, Tornado,
} from './types';
import {
  makeObstacles, spawnEnemy, spawnBoss, updateSpawning, triggerWave, separateEnemies, EnemyGrid,
  clamp, dist2, estimatePlayerDps,
} from './spawner';
import { updateBoss } from './boss';

const MAX_PARTICLES = 420;
const MAX_TEXTS = 80;
const COMBO_WINDOW = 2.6;
/** 怪减速（毒沼 L2）后的速度比例 */
const SLOW_FACTOR = 0.75;
/** 玩家被冰缓特性命中后的减速比例与时长 */
const PLAYER_SLOW_FACTOR = 0.75;
const PLAYER_SLOW_TIME = 1.5;

function hypot(dx: number, dy: number): number {
  return Math.sqrt(dx * dx + dy * dy);
}

/** 玩家移速：随人物等级线性成长（每级 +0.3%），乘词条系数 */
function playerSpeed(level: number, moveMul: number): number {
  return 168 * (1 + 0.003 * (level - 1)) * moveMul;
}

/** 圆与障碍推出：玩家/怪物移动后调用，保证不能穿墙 */
function pushOutObstacles(x: number, y: number, radius: number, obstacles: GameState['obstacles']): { x: number; y: number } {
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

/** 开新局：关卡号 → 固定种子 → 固定障碍布局；每关等级重置为 1，词条乘区在开局生效 */
export function createGame(levelId: number, seed = levelId * 7919 + 104729): GameState {
  const rng = new Rng(seed);
  const cfg = levelConfig(levelId);
  const player: Player = {
    x: 1200, y: 700,
    vx: 0, vy: 0,
    hp: 100, maxHp: 100,
    level: 1, xp: 0, xpNext: xpForLevel(1),
    radius: 13, speed: playerSpeed(1, cfg.moveMul),
    invuln: 0, slowT: 0,
    // 飞刀是基础武器（按人物等级取数），skills.blade 恒 0 不进卡池/徽章
    skills: { blade: 0, orbit: 0, chain: 0, blast: 0, boomerang: 0, tornado: 0, laser: 0, nova: 0, poison: 0, mine: 0, boots: 0, wall: 0, focus: 0 },
    orbitAngle: 0,
    cooldowns: {},
  };
  return {
    levelId, time: 0, player,
    enemies: [], bullets: [], orbs: [], pickups: [], particles: [], texts: [], tornadoes: [],
    obstacles: makeObstacles(rng, cfg.theme.kinds), events: [], blastQueue: [],
    rng,
    spawnTimer: 0.4,
    kills: 0,
    duration: cfg.duration, progress: 0, waveIndex: 0,
    waveQueue: 0, waveRate: 0, waveDir: 'left', eliteIndex: 0,
    combo: 0, comboTimer: 0, maxCombo: 0,
    bossSpawned: false, bossDead: false, victory: false, gameOver: false,
    upgrades: [], pendingLevels: 0, cardCd: 0,
    cardsTaken: 0, evolved: false, soulCount: 0, magnetT: 0,
    nextId: 1, shake: 0,
    timeScale: 1, slowT: 0, slowCd: 0, endingT: 0,
    worldW: 2400, worldH: 1400,
  };
}

/** 顿帧：timeScale 0.1 持续 0.07 秒，冷却 0.5 秒；只在关键节点触发（5.9） */
function hitstop(s: GameState): void {
  if (s.slowCd > 0 || s.slowT > 0) return;
  s.timeScale = 0.1;
  s.slowT = 0.07;
  s.slowCd = 0.5;
}

/**
 * 推进一帧。dt 由调用方传入（通常 1/60，可变步长），返回后 events 需由渲染层消费并清空。
 * 顿帧/演出用 timeScale 乘在 dt 上，不 return、不吞时间轴（四轮缺陷的根治实现）。
 */
export function step(s: GameState, input: Input, rawDt: number): void {
  // 结局演出：世界冻结、特效继续飘，endingT 用真实时间递减，归零后通知渲染层出结算
  if (s.victory || s.gameOver) {
    if (s.endingT > 0) {
      s.endingT -= rawDt;
      if (s.endingT <= 0) { s.endingT = 0; s.events.push({ type: 'settle' }); }
    }
    updateFx(s, rawDt);
    return;
  }

  // 时间缩放恢复：慢放结束回到 1；顿帧冷却用真实时间
  s.slowCd = Math.max(0, s.slowCd - rawDt);
  if (s.slowT > 0) {
    s.slowT -= rawDt;
    if (s.slowT <= 0) { s.slowT = 0; s.timeScale = 1; }
  }
  const dt = rawDt * s.timeScale;
  s.time += dt;
  const p = s.player;
  const cfg = levelConfig(s.levelId);
  s.magnetT = Math.max(0, s.magnetT - dt);

  // ---- 弹卡节流：排队中有卡且过了弹卡间隔才弹，连升多级逐张弹、不连环打断 ----
  s.cardCd = Math.max(0, s.cardCd - dt);
  if (s.pendingLevels > 0 && s.cardCd <= 0 && s.upgrades.length === 0) {
    const opts = rollUpgrades(s);
    if (opts.length === 1) {
      // 只剩 1 个选项时不弹卡：自动升级，飘字 + 音效提示（确认 #4）
      s.events.push({ type: 'autoUpgrade', skill: opts[0]!.skill });
      applyUpgrade(s, opts[0]!.skill);
    } else {
      s.upgrades = opts;
      s.cardCd = CARD_GAP;
      s.events.push({ type: 'cardOpen' });
    }
  }
  if (s.upgrades.length > 0) return; // 选卡冻结推进

  // ---- 玩家移动：输入归一化 + 速度平滑 + 障碍推出 + 大地图边界夹紧 ----
  let ix = input.dx, iy = input.dy;
  const len = Math.hypot(ix, iy);
  if (len > 1) { ix /= len; iy /= len; }
  p.slowT = Math.max(0, p.slowT - dt);
  const spd = p.speed * (p.slowT > 0 ? PLAYER_SLOW_FACTOR : 1) * (p.skills.boots > 0 ? 1 + bootsSpeed(p.skills.boots) : 1);
  const targetVx = ix * spd, targetVy = iy * spd;
  const smoothing = 1 - Math.exp(-16 * dt);
  p.vx += (targetVx - p.vx) * smoothing;
  p.vy += (targetVy - p.vy) * smoothing;
  const moved = pushOutObstacles(p.x + p.vx * dt, p.y + p.vy * dt, p.radius, s.obstacles);
  p.x = clamp(moved.x, p.radius, s.worldW - p.radius);
  p.y = clamp(moved.y, p.radius, s.worldH - p.radius);
  p.invuln = Math.max(0, p.invuln - dt);
  p.orbitAngle += dt * 2.8;

  // ---- 技能冷却（聚能被动缩短） ----
  const cdMul = cfg.cdMul * (1 - focusCd(p.skills.focus));
  for (const k in p.cooldowns) p.cooldowns[k] = Math.max(0, p.cooldowns[k]! - dt);

  // ---- 自动技能（Boss 在场时优先锁定 Boss） ----
  const boss = s.enemies.find((e) => e.type === 'boss' && e.hp > 0);
  const range = boss ? TARGET_RANGE_BOSS : TARGET_RANGE;
  if (ready(p, 'blade', bladeCd(p.level))) {
    fireBlades(s, p.level, boss, range);
    p.cooldowns.blade = bladeCd(p.level) * cdMul;
  }
  if (p.skills.chain > 0 && ready(p, 'chain', chainCd(p.skills.chain))) {
    fireChain(s, p.skills.chain, boss, range);
    p.cooldowns.chain = chainCd(p.skills.chain) * cdMul;
  }
  if (p.skills.blast > 0 && ready(p, 'blast', blastCd(p.skills.blast))) {
    fireBlast(s, p.skills.blast, boss);
    p.cooldowns.blast = blastCd(p.skills.blast) * cdMul;
  }
  if (p.skills.boomerang > 0 && ready(p, 'boomerang', boomerangCd(p.skills.boomerang))) {
    fireBoomerangs(s, p.skills.boomerang, boss, range);
    p.cooldowns.boomerang = boomerangCd(p.skills.boomerang) * cdMul;
  }
  if (p.skills.tornado > 0 && ready(p, 'tornado', tornadoCd(p.skills.tornado))) {
    spawnTornado(s, p.skills.tornado);
    p.cooldowns.tornado = tornadoCd(p.skills.tornado) * cdMul;
  }
  if (p.skills.laser > 0 && ready(p, 'laser', laserCd(p.skills.laser))) {
    fireLaser(s, p.skills.laser, boss, range);
    p.cooldowns.laser = laserCd(p.skills.laser) * cdMul;
  }
  if (p.skills.nova > 0 && ready(p, 'nova', novaCd(p.skills.nova))) {
    fireNova(s, p.skills.nova);
    p.cooldowns.nova = novaCd(p.skills.nova) * cdMul;
  }
  if (p.skills.poison > 0 && ready(p, 'poison', poisonCd(p.skills.poison))) {
    spawnPoison(s, p.skills.poison);
    p.cooldowns.poison = poisonCd(p.skills.poison) * cdMul;
  }
  if (p.skills.mine > 0 && ready(p, 'mine', mineCd(p.skills.mine))) {
    fireMines(s, p.skills.mine);
    p.cooldowns.mine = mineCd(p.skills.mine) * cdMul;
  }

  // ---- 关卡进度条：时间推进，走满出 Boss ----
  if (!s.bossSpawned) s.progress = Math.min(1, s.time / s.duration);

  // ---- 怪潮：进度条到刻度从一侧楔形队形涌入 ----
  while (s.waveIndex < WAVE_MARKS.length && s.progress >= WAVE_MARKS[s.waveIndex]!) {
    const size = waveSize(s.waveIndex, cfg.waveMul);
    triggerWave(s, cfg, s.waveIndex, size);
    s.waveIndex++;
  }

  // ---- Boss 登场：进度条走满 ----
  if (!s.bossSpawned && s.progress >= 1) spawnBoss(s, cfg);

  // ---- 刷怪调度：开局波 + 动态补怪 + 怪潮分批 + 精英 ----
  updateSpawning(s, cfg, dt);

  // ---- 空间网格与怪间分离：怪海铺屏后怪不再叠成一坨 ----
  grid.rebuild(s.enemies);
  separateEnemies(s, grid, dt);

  // ---- 实体更新 ----
  updateEnemies(s, dt, cfg);
  updateBullets(s, dt);
  updateBlastQueue(s, dt);
  updateTornadoes(s, dt);
  updateOrbs(s, dt, p);
  updatePickups(s, dt, p);
  updateFx(s, dt);

  // ---- Boss 大招结算：预警到期的事件统一在这里结算伤害（渲染层画爆炸/光束） ----
  for (const ev of s.events) {
    if (ev.type === 'ultFire') applyUltDamage(s, ev);
  }

  // ---- 连击窗口 ----
  if (s.combo > 0) {
    s.comboTimer -= dt;
    if (s.comboTimer <= 0) s.combo = 0;
  }

  // ---- 死亡：慢动作演出 0.9 秒后出结算 ----
  if (p.hp <= 0) {
    p.hp = 0;
    s.gameOver = true;
    s.timeScale = 0.3;
    s.endingT = 0.9;
    s.events.push({ type: 'gameOver' });
  }
}

// 怪间分离共用网格（模块级复用，避免每帧分配）
const grid = new EnemyGrid();

function ready(p: Player, key: string, cd: number): boolean {
  return (p.cooldowns[key] ?? 0) <= 0 && cd > 0;
}

// ---------- 索敌：精英 > 威胁怪（grunt/runner/tank）> 虫群，同级取最近 ----------

function threatRank(e: Enemy): number {
  if (e.type === 'elite') return 0;
  if (e.type === 'swarm') return 2;
  return 1;
}

function nearestEnemy(s: GameState, x: number, y: number, maxDist: number, exclude?: Set<number>): Enemy | null {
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

// ---------- 攻击技能（9 个，3 级制） ----------

function fireBlades(s: GameState, lv: number, boss?: Enemy | null, range = TARGET_RANGE): void {
  const p = s.player;
  const target = boss && dist2(p.x, p.y, boss.x, boss.y) < range * range ? boss : nearestEnemy(s, p.x, p.y, range);
  const baseAngle = target ? Math.atan2(target.y - p.y, target.x - p.x) : -Math.PI / 2;
  const count = bladeCount(lv);
  for (let i = 0; i < count; i++) {
    const spread = (i - (count - 1) / 2) * BLADE_SPREAD;
    const a = baseAngle + spread;
    s.bullets.push({
      id: s.nextId++, x: p.x, y: p.y,
      vx: Math.cos(a) * BLADE_SPEED, vy: Math.sin(a) * BLADE_SPEED,
      radius: 6, damage: bladeDmg(lv), life: BLADE_RANGE / BLADE_SPEED,
      pierce: BLADE_PIERCE, skill: 'blade', hitIds: [],
    });
    // 拖尾粒子：飞刀的酷炫残影
    if (s.particles.length < MAX_PARTICLES) {
      s.particles.push({
        x: p.x, y: p.y, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90,
        life: 0.28, maxLife: 0.28, size: 4, color: '#7ee2ff', trail: true,
      });
    }
  }
  s.events.push({ type: 'shoot', skill: 'blade' });
}

function fireChain(s: GameState, lv: number, boss?: Enemy | null, range = TARGET_RANGE): void {
  const p = s.player;
  let cur = boss && dist2(p.x, p.y, boss.x, boss.y) < range * range ? boss : nearestEnemy(s, p.x, p.y, range);
  if (!cur) return;
  const hit = new Set<number>();
  const dmg = chainDmg(lv);
  const stun = lv >= 3 ? chainStun : 0;
  let prevX = p.x, prevY = p.y;
  for (let i = 0; i <= chainJumps(lv) && cur; i++) {
    hit.add(cur.id);
    s.events.push({ type: 'chain', x1: prevX, y1: prevY, x2: cur.x, y2: cur.y });
    prevX = cur.x; prevY = cur.y;
    damageEnemy(s, cur, dmg, '#ffe066', { noCrit: true });
    if (stun > 0) cur.stun = Math.max(cur.stun, stun); // L3 命中定身
    cur = nearestEnemy(s, cur.x, cur.y, 200, hit);
  }
  s.events.push({ type: 'shoot', skill: 'chain' });
}

function fireBlast(s: GameState, lv: number, boss?: Enemy | null): void {
  const p = s.player;
  const radius = blastRadius(lv);
  const waves = blastWaves(lv);
  const knockMul = lv >= 3 ? blastKnockMul : 1;
  // 第一圈立即炸，后续圈进延迟队列依次炸（L2 内外双圈 / L3 三圈）
  const dmg = blastDmg(lv);
  dealBlast(s, p.x, p.y, radius, dmg, knockMul);
  s.events.push({ type: 'blast', x: p.x, y: p.y, radius });
  if (waves > 1) {
    for (let w = 1; w < waves; w++) {
      s.blastQueue.push({ x: p.x, y: p.y, radius, dmg, delay: w * 0.25, knockMul, color: '#ff8a5c' });
    }
  }
  s.shake = Math.max(s.shake, 6);
  void boss;
}

/** 一次范围爆炸结算：命中 + 冲击（击退倍率 L3 翻倍） */
function dealBlast(s: GameState, x: number, y: number, radius: number, dmg: number, knockMul: number): void {
  const r2 = radius * radius;
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    if (dist2(x, y, e.x, e.y) < r2) damageEnemy(s, e, dmg, '#ff8a5c', { knockMul });
  }
}

function fireBoomerangs(s: GameState, lv: number, boss?: Enemy | null, targetRange = TARGET_RANGE): void {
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
      pierce: boomerangPierce, skill: 'boomerang', hitIds: [],
      returning: false, age: 0, maxAge: range / speed, angle: a,
    });
  }
  s.events.push({ type: 'shoot', skill: 'boomerang' });
}

function spawnTornado(s: GameState, lv: number): void {
  const p = s.player;
  const count = tornadoCount(lv);
  for (let k = 0; k < count; k++) {
    // 找玩家附近怪物最密集的方向生成（怪海 700 只时抽样统计，避免 O(n²)）
    const target = crowdiestEnemy(s, p.x, p.y, k * 180);
    if (!target) return;
    const life = tornadoLife(lv);
    s.tornadoes.push({
      x: target.x, y: target.y, life, maxLife: life,
      radius: tornadoRadius(lv), damage: tornadoDmg(lv),
      tick: 0, angle: 0, targetId: target.id,
      pull: lv >= tornadoPullLv, slow: 0,
    });
    s.events.push({ type: 'tornado', x: target.x, y: target.y });
  }
  s.events.push({ type: 'shoot', skill: 'tornado' });
}

/** 玩家附近怪最密集处：抽样 48 候选 + 局部计数（offset 让双龙卷错开目标） */
function crowdiestEnemy(s: GameState, x: number, y: number, offset = 0): Enemy | null {
  let best: Enemy | null = null;
  let bestScore = -1;
  const stride = Math.max(1, Math.floor(s.enemies.length / 48));
  for (let i = offset % Math.max(1, s.enemies.length); i < s.enemies.length; i += stride) {
    const e = s.enemies[i]!;
    if (e.hp <= 0 || e.type === 'boss') continue;
    const d = dist2(x, y, e.x, e.y);
    if (d > CROWD_SEARCH_RANGE * CROWD_SEARCH_RANGE) continue;
    let near = 0;
    for (let k = 0; k < s.enemies.length; k += 2) {
      const o = s.enemies[k]!;
      if (o !== e && dist2(e.x, e.y, o.x, o.y) < 160 * 160) near++;
    }
    const score = near * 1000 - d / 100;
    if (score > bestScore) { bestScore = score; best = e; }
  }
  return best ?? nearestEnemy(s, x, y, CROWD_SEARCH_RANGE);
}

/** 贯穿激光：瞬发光束沿方向命中一条线上的敌人；L3 三向扇形 */
function fireLaser(s: GameState, lv: number, boss?: Enemy | null, range = TARGET_RANGE): void {
  const p = s.player;
  const target = boss && dist2(p.x, p.y, boss.x, boss.y) < range * range ? boss : nearestEnemy(s, p.x, p.y, range);
  const base = target ? Math.atan2(target.y - p.y, target.x - p.x) : -Math.PI / 2;
  const angles = lv >= 3 ? [base, base - laserFanAngle, base + laserFanAngle] : [base];
  const pierce = laserPierce(lv);
  for (const a of angles) {
    const x2 = p.x + Math.cos(a) * LASER_RANGE, y2 = p.y + Math.sin(a) * LASER_RANGE;
    // 光束路径上的敌人：圆心到线段距离小于半径+光束半宽即命中，按距玩家排序取前 N 个
    const hits: Enemy[] = [];
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      if (pointSegDist2(e.x, e.y, p.x, p.y, x2, y2) < (e.radius + 14) ** 2) hits.push(e);
    }
    hits.sort((e1, e2) => dist2(p.x, p.y, e1.x, e1.y) - dist2(p.x, p.y, e2.x, e2.y));
    const n = pierce === Infinity ? hits.length : Math.min(hits.length, pierce);
    for (let i = 0; i < n; i++) damageEnemy(s, hits[i]!, laserDmg(lv), SKILLS.laser.color, { noCrit: true });
    s.events.push({ type: 'laserBeam', x1: p.x, y1: p.y, x2, y2, color: SKILLS.laser.color });
  }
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

/** 圣光新星：向四周迸发一圈圣光弹；L3 去程回程双向 */
function fireNova(s: GameState, lv: number): void {
  const p = s.player;
  const count = novaCount(lv);
  const offset = s.rng.range(0, Math.PI * 2);
  const returning = lv >= novaReturnLv;
  for (let i = 0; i < count; i++) {
    const a = offset + (i / count) * Math.PI * 2;
    const speed = 420;
    s.bullets.push({
      id: s.nextId++, x: p.x, y: p.y,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      radius: 6, damage: novaDmg(lv), life: returning ? 1.7 : 0.85,
      pierce: 1, skill: 'nova', hitIds: [],
      // L3：弹到最远处折返一次，返程可再次命中
      returning: false, age: 0, maxAge: returning ? 0.85 : undefined,
    });
  }
  s.events.push({ type: 'shoot', skill: 'nova' });
}

/** 剧毒沼泽：在怪群密集处定点留毒（复用龙卷风实体，定点不吸附） */
function spawnPoison(s: GameState, lv: number): void {
  const p = s.player;
  const target = crowdiestEnemy(s, p.x, p.y);
  if (!target) return;
  const life = poisonLife(lv);
  s.tornadoes.push({
    x: target.x, y: target.y, life, maxLife: life,
    radius: poisonRadius(lv), damage: poisonDmg(lv),
    tick: 0, angle: 0, targetId: 0, pull: false, kind: 'poison',
    slow: poisonSlow(lv),
  });
  s.events.push({ type: 'blast', x: target.x, y: target.y, radius: poisonRadius(lv), color: SKILLS.poison.color });
  s.events.push({ type: 'shoot', skill: 'poison' });
}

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

/** 地雷引爆：范围伤害 + 冲击波；L3 连锁引爆范围内的其他地雷 */
function explodeMine(s: GameState, x: number, y: number, dmg: number, radius: number, depth = 0): void {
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

// ---------- 伤害与击杀 ----------

interface DamageOpts {
  noCrit?: boolean;   // 持续伤害类不参与暴击（闪电链/激光/地雷/毒爆）
  knockMul?: number;  // 击退倍率（爆炸光圈 L3 翻倍）
}

function damageEnemy(s: GameState, e: Enemy, dmg: number, color: string, opts: DamageOpts = {}): void {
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

function hurtPlayer(s: GameState, dmg: number): void {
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

// ---------- 实体更新 ----------

function updateEnemies(s: GameState, dt: number, cfg: LevelConfig): void {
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

function updateBullets(s: GameState, dt: number): void {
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
function updateBlastQueue(s: GameState, dt: number): void {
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

function updateOrbs(s: GameState, dt: number, p: Player): void {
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

function updatePickups(s: GameState, dt: number, p: Player): void {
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
function applyUltDamage(s: GameState, ev: { x: number; y: number; radius: number; kind: 'bomb' | 'bolt' | 'sweep'; damage: number }): void {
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

// ---------- 经验与选卡 ----------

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
    if (UPGRADE_LEVELS.includes(p.level)) s.pendingLevels++;
  }
  if (leveled && p.level >= MAX_LEVEL) { p.xp = 0; p.xpNext = 0; }
}

/**
 * 选卡池（九轮 3 级制）：总技能点 = UPGRADE_LEVELS.length = 12 次，
 * 恰好练满 4 个 3 级技能。规则：
 *   - 已满级技能不出现；技能位已定满（4 个）时不再给新技能；
 *   - 每次弹卡最多 1 张被动，已选被动后不再出新被动（保证至少 3 个攻击技）；
 *   - 池子不足是后期自然收敛，只剩 1 个选项时由 step 自动升级不弹卡。
 */
function rollUpgrades(s: GameState): UpgradeOption[] {
  const p = s.player;
  const owned = POOL_SKILL_IDS.filter((id) => p.skills[id] > 0);
  const open = owned.filter((id) => p.skills[id] < SKILLS[id].maxLevel);
  const slotsOpen = owned.length < maxMasteredSlots;
  const hasPassive = owned.some((id) => SKILLS[id].passive);
  const fresh = slotsOpen
    ? POOL_SKILL_IDS.filter((id) => p.skills[id] === 0 && !(SKILLS[id].passive && hasPassive))
    : [];
  const pool: SkillId[] = [...open, ...fresh];
  s.rng.shuffle(pool);
  const max = slotsOpen ? 4 : 3;
  const picked: SkillId[] = [];
  let passiveLeft = hasPassive ? 0 : 1; // 本卡还能出的新被动数（至多 1）；已拥有被动的升级不受限
  for (const id of pool) {
    if (picked.length >= max) break;
    if (SKILLS[id].passive && p.skills[id] === 0) {
      if (passiveLeft <= 0) continue;
      passiveLeft--;
    }
    picked.push(id);
  }
  return picked.map((id) => {
    const def = SKILLS[id];
    const lv = p.skills[id] + 1;
    return {
      skill: id, name: def.name, icon: def.icon, level: lv,
      desc: def.desc(lv), delta: def.delta(lv),
      isNew: lv === 1, color: def.color,
    };
  });
}

/** 一局最多练满的技能数（= UPGRADE_LEVELS.length / SKILL_MAX_LEVEL = 4） */
const maxMasteredSlots = UPGRADE_LEVELS.length / SKILL_MAX_LEVEL;

/** 选卡：应用升级；第 12 张选完触发满构筑进化（全技能伤害 ×1.15，经验球变魂晶） */
export function applyUpgrade(s: GameState, skill: SkillId): void {
  if (s.upgrades.length === 0 && s.pendingLevels <= 0) return;
  s.player.skills[skill] = Math.min(SKILLS[skill].maxLevel, s.player.skills[skill] + 1);
  s.upgrades = [];
  s.pendingLevels = Math.max(0, s.pendingLevels - 1);
  s.cardsTaken++;
  if (s.cardsTaken >= UPGRADE_LEVELS.length && !s.evolved) {
    s.evolved = true;
    s.events.push({ type: 'evolve', skill });
    hitstop(s); // 满构筑顿帧
  }
}

// ---------- 特效 ----------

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

/** 测试与标定工具：估算当前玩家对精英的每秒输出（不进游戏逻辑） */
export { estimatePlayerDps };
