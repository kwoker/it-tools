// 割草幸存者 · 刷怪系统：障碍布局、刷怪点采样、虫群铺屏、动态补怪、方向性怪潮、精英与 Boss 登场
// 九轮拆分自 engine.ts；空间网格哈希同时供怪间分离与范围伤害查询
// 纯逻辑，零 DOM/BOM 依赖

import {
  WORLD_W, WORLD_H, MAX_ENEMIES, ENEMY_BASE, SPAWN_RING, BOSS_SPAWN_RING, ELITE_MARKS,
  OPENING_SWARM_PER_SIDE, SWARM_ONLY_TIME, WAVE_RUSH_TIME, REPLENISH_CAP,
  targetEnemyCount, BOSS_SPAWN_TARGET_MUL, ELITE_SCALE, ELITE_KILL_TIME,
  levelDmgMul, type ObstacleKind, type LevelConfig,
} from './config';
import type { GameState, Enemy, EnemyType, Obstacle, WaveDir } from './types';
import type { Rng } from './rng';

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx, dy = ay - by;
  return dx * dx + dy * dy;
}

/** 关卡号 → 固定种子 → 固定障碍布局（无限关卡零内容成本）；障碍种类随主题变化 */
export function makeObstacles(rng: Rng, kinds: [ObstacleKind, ObstacleKind]): Obstacle[] {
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

export function hitsObstacle(x: number, y: number, radius: number, obstacles: Obstacle[]): boolean {
  for (const o of obstacles) {
    if (dist2(x, y, o.x, o.y) < (o.radius + radius) ** 2) return true;
  }
  return false;
}

/**
 * 在玩家周围环带 [minD, maxD] 采样一个屏幕外的刷怪点。
 * 越界或落在障碍内就重抽角度（≤8 次）；仍失败则取朝地图中心方向环带上的点
 * （角落站位时该方向 580~700 必然在地图内），保证「任意站位下刷出距离 ≥ 480」。
 */
export function sampleSpawnPoint(
  s: GameState, minD: number, maxD: number, radius: number,
): { x: number; y: number; d: number } {
  const p = s.player;
  for (let i = 0; i < 8; i++) {
    const a = s.rng.range(0, Math.PI * 2);
    const d = s.rng.range(minD, maxD);
    const x = p.x + Math.cos(a) * d;
    const y = p.y + Math.sin(a) * d;
    if (x < 16 || y < 16 || x > s.worldW - 16 || y > s.worldH - 16) continue;
    if (hitsObstacle(x, y, radius, s.obstacles)) continue;
    return { x, y, d };
  }
  // 兜底：朝地图中心方向——从任何角落出发，环带上的这个点都在地图内
  const a = Math.atan2(s.worldH / 2 - p.y, s.worldW / 2 - p.x);
  const d = minD;
  return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, d };
}

/** 怪物间的分离网格：120px 单元哈希，供分离力与范围伤害查询 */
export class EnemyGrid {
  readonly cell = 120;
  private map = new Map<number, Enemy[]>();

  /** 每帧重建：几百个实体插入 O(n)，比逐对 O(n²) 近邻便宜得多 */
  rebuild(enemies: Enemy[]): void {
    this.map.clear();
    for (const e of enemies) {
      if (e.hp <= 0) continue;
      const key = this.key(e.x, e.y);
      let arr = this.map.get(key);
      if (!arr) { arr = []; this.map.set(key, arr); }
      arr.push(e);
    }
  }

  private key(x: number, y: number): number {
    const cx = Math.floor(x / this.cell) + 4096;
    const cy = Math.floor(y / this.cell) + 4096;
    return cx * 8192 + cy;
  }

  /** 取 (x,y) 半径 r 覆盖的单元里的怪（不含自身） */
  query(x: number, y: number, r: number, out: Enemy[]): Enemy[] {
    out.length = 0;
    const span = Math.ceil(r / this.cell);
    const cx = Math.floor(x / this.cell);
    const cy = Math.floor(y / this.cell);
    for (let ix = cx - span; ix <= cx + span; ix++) {
      for (let iy = cy - span; iy <= cy + span; iy++) {
        const arr = this.map.get((ix + 4096) * 8192 + (iy + 4096));
        if (arr) for (const e of arr) if (e.x !== x || e.y !== y) out.push(e);
      }
    }
    return out;
  }
}

/**
 * 怪间分离：24px 内的邻居互推（虫海铺屏后怪不再叠成一坨）。
 * 对称推力直接改 knock 速度，与击退共用衰减通道。
 */
export function separateEnemies(s: GameState, grid: EnemyGrid, dt: number): void {
  const near: Enemy[] = [];
  for (const e of s.enemies) {
    if (e.hp <= 0 || e.type === 'boss') continue;
    grid.query(e.x, e.y, 24, near);
    for (const o of near) {
      const dx = e.x - o.x, dy = e.y - o.y;
      const d2 = dx * dx + dy * dy;
      const min = e.radius + o.radius;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = (1 - d / min) * 60 * dt;
      e.knockX += (dx / d) * push;
      e.knockY += (dy / d) * push;
    }
  }
}

/** 玩家当前对精英/Boss 的每秒输出估算（精英血量按「预期输出 × 10 秒」反推用） */
export function estimatePlayerDps(s: GameState, cfg: LevelConfig): number {
  const p = s.player;
  const lv = p.level;
  // 飞刀：主输出。count×dmg/cd，对精英 ×2.5 倍率；多弹道同目标近似全中
  const blade = 16 + Math.round(lv * 0.9);
  const count = Math.min(4, 1 + Math.floor(lv / 25));
  const cd = Math.max(0.36, 0.62 - lv * 0.0026);
  let dps = (blade * count / cd) * 2.5;
  // 技能贡献：按已选技能粗估（满级单技约与飞刀同量级的 60%）
  for (const id of ['orbit', 'chain', 'blast', 'boomerang', 'tornado', 'laser', 'nova', 'poison', 'mine'] as const) {
    const slv = p.skills[id];
    if (slv > 0) dps += 25 + slv * 30;
  }
  if (s.evolved) dps *= 1.15;
  return dps * levelDmgMul(s.levelId) * cfg.cdMul;
}

/** 常规刷怪：在环带内采样屏幕外位置，按阵容比例选类型 */
export function spawnEnemy(s: GameState, cfg: LevelConfig, forceType?: EnemyType, pos?: { x: number; y: number }): void {
  let type: EnemyType = 'swarm';
  if (forceType) {
    type = forceType;
  } else {
    // 前 20 秒只出虫群（确认 #1）：前期友好靠「怪弱」，不靠「怪少」
    if (s.time > SWARM_ONLY_TIME) {
      const roll = s.rng.next();
      if (s.time > cfg.unlockTank && roll < 0.05) type = 'tank';
      else if (s.time > cfg.unlockRunner && roll < 0.1) type = 'runner';
      else if (roll < 0.3) type = 'grunt';
    }
  }
  const base = ENEMY_BASE[type];
  const spot = pos ?? sampleSpawnPoint(s, SPAWN_RING[0], SPAWN_RING[1], base.radius);
  // 八轮特性「疾行」——本关小怪移速整体 +25%（虫群不加速，保持铺屏节奏）
  const hasteMul = cfg.enemyTrait?.id === 'haste' && type !== 'tank' && type !== 'swarm' ? 1.25 : 1;
  // runner 速度上限 = 玩家移速 × 0.9（防止后期反超玩家造成必然挨打）
  let speed = base.speed * cfg.speedMul * hasteMul;
  if (type === 'runner') speed = Math.min(speed, s.player.speed * 0.9);
  // tankHpMul：坚壳词条只放大肉盾与精英血量，小怪血量恒定（配比恒等式）
  const hpMul = type === 'tank' || type === 'elite' ? cfg.hpMul * cfg.tankHpMul : cfg.hpMul;
  s.enemies.push({
    id: s.nextId++, type,
    x: spot.x, y: spot.y, vx: 0, vy: 0, knockX: 0, knockY: 0,
    hp: base.hp * hpMul, maxHp: base.hp * hpMul,
    radius: base.radius, speed,
    damage: base.damage * cfg.damageMul, xp: base.xp,
    flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1,
    orbit: s.rng.range(0, Math.PI * 2),
    // 自爆/远程特性计时
    boomT: cfg.enemyTrait?.id === 'boom' && type === 'swarm' ? s.rng.range(0.6, 1.2) : undefined,
    shootCd: cfg.enemyTrait?.id === 'shoot' && (type === 'grunt' || type === 'swarm') ? s.rng.range(2, 4) : undefined,
  });
}

/** 精英怪：金圈大体型，血量按「出现时的预期输出 × 10 秒」反推（目标击杀 8~12 秒） */
export function spawnElite(s: GameState, cfg: LevelConfig): void {
  const spot = sampleSpawnPoint(s, SPAWN_RING[0], SPAWN_RING[1], 24);
  const base = ENEMY_BASE.elite;
  const hp = Math.round(estimatePlayerDps(s, cfg) * ELITE_KILL_TIME);
  s.enemies.push({
    id: s.nextId++, type: 'elite',
    x: spot.x, y: spot.y, vx: 0, vy: 0, knockX: 0, knockY: 0,
    hp, maxHp: hp,
    radius: base.radius * ELITE_SCALE, speed: base.speed * cfg.speedMul,
    damage: base.damage * cfg.damageMul, xp: base.xp,
    flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1,
    orbit: s.rng.range(0, Math.PI * 2),
  });
}

/** Boss 登场：屏幕内小怪清退（不计经验不掉球）、从屏幕外冲刺入场 */
export function spawnBoss(s: GameState, cfg: LevelConfig): void {
  s.bossSpawned = true;
  // 清退屏幕内小怪：视野世界单位约 960×405，以玩家为中心 520 半径内的小怪直接离场
  for (let i = s.enemies.length - 1; i >= 0; i--) {
    const e = s.enemies[i]!;
    if (e.type !== 'boss' && dist2(e.x, e.y, s.player.x, s.player.y) < 520 * 520) {
      s.enemies.splice(i, 1);
    }
  }
  const spot = sampleSpawnPoint(s, BOSS_SPAWN_RING[0], BOSS_SPAWN_RING[1], 44);
  const base = ENEMY_BASE.boss;
  s.enemies.push({
    id: s.nextId++, type: 'boss',
    x: spot.x, y: spot.y, vx: 0, vy: 0, knockX: 0, knockY: 0,
    hp: cfg.bossHp, maxHp: cfg.bossHp,
    radius: base.radius, speed: base.speed * cfg.speedMul,
    damage: base.damage * cfg.damageMul, xp: base.xp,
    flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 1.6, phase: 1,
    orbit: 0,
    // 技能包各手段错开首冷却：登场先环形弹幕，其他逐一亮相
    aimCd: 2.2, chargeCd: 3.5, summonCd: 5,
    ultT: cfg.bossKit.charge ? 4 : Infinity, // 第 3 关起有大招
    ultKind: cfg.ultKind,
    rageT: 0, rage: 0,
  });
  s.shake = 14;
  s.events.push({ type: 'bossSpawn', x: spot.x, y: spot.y });
}

/**
 * 每帧刷怪调度：开局波 → 动态补怪 → 怪潮分批进场 → 精英按进度点登场。
 * 目标在场数 T(p) = 60 + 220×p^0.6（Boss 战降为 35%），补刷上限 45 只/秒。
 */
export function updateSpawning(s: GameState, cfg: LevelConfig, dt: number): void {
  // 开局：t=0 从左右两侧各刷一排虫群（一次性）
  if (s.time < dt * 1.5 && s.waveIndex === 0 && s.progress < 0.01) {
    for (const dir of ['left', 'right'] as const) {
      const sign = dir === 'left' ? -1 : 1;
      for (let i = 0; i < OPENING_SWARM_PER_SIDE; i++) {
        const d = SPAWN_RING[0] + s.rng.range(0, 60);
        let x = s.player.x + sign * d;
        // 贴边站位该侧在地图外：镜像到另一侧同距离处，保证屏幕外刷出
        if (x < 16 || x > s.worldW - 16) x = s.player.x - sign * d;
        const y = clamp(s.player.y + (i - (OPENING_SWARM_PER_SIDE - 1) / 2) * 34, 16, s.worldH - 16);
        spawnEnemy(s, cfg, 'swarm', { x, y });
      }
    }
  }

  // 怪潮分批进场：剩余队列按速率逐帧刷出（3 秒内全部进场）
  // 用累加器保留不足 1 只的小数余量，确保精确按 waveRate（只/秒）进场，而非每帧误刷 1 只
  if (s.waveQueue > 0) {
    s.waveAcc += s.waveRate * dt;
    let n = Math.floor(s.waveAcc);
    s.waveAcc -= n;
    let budget = Math.min(n, s.waveQueue);
    s.waveQueue -= budget;
    while (budget > 0 && s.enemies.length < MAX_ENEMIES) {
      spawnWaveOne(s, cfg);
      budget -= 1;
    }
    if (s.waveQueue <= 0) s.waveQueue = 0;
  }

  // 动态补怪：每 0.25 秒检查，在场数低于目标就补
  s.spawnTimer -= dt;
  if (s.spawnTimer <= 0) {
    s.spawnTimer = 0.25;
    if (!s.bossSpawned) {
      const target = targetEnemyCount(s.progress, cfg.spawnMul);
      const deficit = target - s.enemies.length;
      if (deficit > 0) {
        // 补刷上限 45 只/秒 → 每 0.25s 最多 11 只
        const count = Math.min(Math.ceil(REPLENISH_CAP * 0.25), deficit);
        for (let i = 0; i < count; i++) spawnEnemy(s, cfg);
      }
    } else {
      // Boss 战期间：目标降为 35%，屏幕不至于空掉
      const target = Math.round(targetEnemyCount(s.progress, cfg.spawnMul) * BOSS_SPAWN_TARGET_MUL);
      const deficit = target - s.enemies.filter((e) => e.type !== 'boss').length;
      if (deficit > 0) {
        const count = Math.min(Math.ceil(REPLENISH_CAP * 0.25), deficit);
        for (let i = 0; i < count; i++) spawnEnemy(s, cfg);
      }
    }
  }

  // 精英：按进度点登场（每关 4 只）
  while (s.eliteIndex < ELITE_MARKS.length && s.progress >= ELITE_MARKS[s.eliteIndex]! && !s.bossSpawned) {
    spawnElite(s, cfg);
    s.eliteIndex++;
  }
}

const WAVE_DIRS: WaveDir[] = ['left', 'right', 'top', 'bottom'];
const WAVE_DIR_ANGLE: Record<WaveDir, number> = {
  left: Math.PI, right: 0, top: -Math.PI / 2, bottom: Math.PI / 2,
};

/** 触发怪潮：从一侧以楔形队形分批刷出（3 秒内进场），方向轮换 */
export function triggerWave(s: GameState, cfg: LevelConfig, index: number, size: number): void {
  const dir = WAVE_DIRS[index % WAVE_DIRS.length]!;
  s.waveDir = dir;
  s.waveQueue = size;
  s.waveRate = size / WAVE_RUSH_TIME;
  s.shake = Math.max(s.shake, 10);
  s.events.push({ type: 'wave', count: size, dir });
}

/** 刷一只怪潮成员：沿来向的楔形（扇形展开 ±40°）落在环带附近 */
function spawnWaveOne(s: GameState, cfg: LevelConfig): void {
  const baseA = WAVE_DIR_ANGLE[s.waveDir];
  const p = s.player;
  const type: EnemyType = s.rng.next() < 0.72 ? 'swarm' : 'grunt';
  // 楔形：越靠前越窄，扇形展开制造「一浪压过来」的队形；
  // 落点越界（贴角站位时大部分角度出图）就重抽，兜底朝地图中心方向——任何站位下都屏幕外
  for (let i = 0; i < 8; i++) {
    const spread = (s.rng.next() - 0.5) * (Math.PI / 2.2);
    const a = baseA + spread;
    const d = SPAWN_RING[0] + s.rng.range(0, SPAWN_RING[1] - SPAWN_RING[0]);
    const x = p.x + Math.cos(a) * d;
    const y = p.y + Math.sin(a) * d;
    if (x < 16 || y < 16 || x > s.worldW - 16 || y > s.worldH - 16) continue;
    spawnEnemy(s, cfg, type, { x, y });
    return;
  }
  const a = Math.atan2(s.worldH / 2 - p.y, s.worldW / 2 - p.x) + (s.rng.next() - 0.5) * (Math.PI / 2.2);
  const d = SPAWN_RING[0] + s.rng.range(0, 60);
  spawnEnemy(s, cfg, type, { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d });
}
