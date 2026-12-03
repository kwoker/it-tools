// 割草幸存者 · 游戏状态机：tick 推进、技能释放、经验、升级、Boss 触发
// 纯逻辑，零 DOM/BOM；状态原地推进（几百实体每帧复制会 GC 抖动）
// 帧事件写入 state.events，渲染层消费后清空
// 九轮重构：刷怪拆 spawner.ts、Boss 行为拆 boss.ts、战斗与实体更新拆 combat.ts；
//           技能 3 级制 + 被动 + 暴击；时间缩放（顿帧/演出不吞时间轴）、魂晶、道具、词条轮换

import {
  MAX_LEVEL, CARD_GAP, SKILLS, POOL_SKILL_IDS,
  UPGRADE_LEVELS, SKILL_MAX_LEVEL,
  bladeCd, bladeCount, bladeDmg, BLADE_PIERCE, BLADE_RANGE, BLADE_SPEED, BLADE_SPREAD,
  TARGET_RANGE, TARGET_RANGE_BOSS, LASER_RANGE, CROWD_SEARCH_RANGE,
  chainCd, chainJumps, chainDmg, chainStun,
  blastCd, blastRadius, blastDmg, blastWaves, blastKnockMul,
  boomerangCd, boomerangCount, boomerangRange, boomerangDmg, boomerangPierce,
  tornadoCd, tornadoRadius, tornadoDmg, tornadoLife, tornadoPullLv, tornadoCount,
  laserCd, laserDmg, laserPierce, laserFanAngle,
  novaCd, novaCount, novaDmg, novaReturnLv,
  poisonCd, poisonRadius, poisonDmg, poisonLife, poisonSlow,
  mineCd, mineCount, mineDmg, mineRadius,
  bootsSpeed, focusCd,
  levelConfig, xpForLevel, WAVE_MARKS, waveSize,
} from './config';
import { Rng } from './rng';
import type { GameState, Player, Enemy, SkillId, Input, UpgradeOption } from './types';
import {
  makeObstacles, spawnBoss, updateSpawning, triggerWave, separateEnemies, EnemyGrid,
  clamp, dist2, estimatePlayerDps,
} from './spawner';
import {
  pushOutObstacles, nearestEnemy, damageEnemy, dealBlast, pointSegDist2,
  updateEnemies, updateBullets, updateBlastQueue, updateTornadoes, updateOrbs,
  updatePickups, applyUltDamage, updateFx, playerSpeed,
} from './combat';

// 玩家移速与经验升级逻辑已迁至 combat.ts（与实体更新共享 playerSpeed）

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
    waveQueue: 0, waveRate: 0, waveAcc: 0, waveDir: 'left', eliteIndex: 0,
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
export function hitstop(s: GameState): void {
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

  // ---- 实体更新（伤害结算/掉落/子弹/经验球/道具/特效在 combat.ts） ----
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

/** 玩家被冰缓特性命中后的减速比例（命中时设 slowT，移动时按此减速） */
const PLAYER_SLOW_FACTOR = 0.75;

function ready(p: Player, key: string, cd: number): boolean {
  return (p.cooldowns[key] ?? 0) <= 0 && cd > 0;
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

const MAX_PARTICLES = 420;

// ---------- 经验与选卡（gainXp 已迁至 combat.ts，由 updateOrbs 调用） ----------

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

/** 测试与标定工具：估算当前玩家对精英的每秒输出、直接走伤害入口（不进游戏逻辑） */
export { estimatePlayerDps, damageEnemy };