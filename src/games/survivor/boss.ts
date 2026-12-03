// 割草幸存者 · Boss 行为：弹幕、蓄力冲撞、召唤、大招、软狂暴、分身、螺旋弹幕、激光扫射
// 九轮拆分自 engine.ts，攻击手段逐关解锁到第 8 关（八轮只到第 4 关）
// 纯逻辑，零 DOM/BOM 依赖

import {
  ENEMY_BASE, MAX_ENEMIES, bossRingShots, bossBulletSpeed, bossAimShots,
  BOSS_ULT_EVERY, BOSS_ULT_WARN, BOSS_RAGE_EVERY, BOSS_RAGE_DMG, BOSS_RAGE_SPEED,
  type BossKit,
} from './config';
import type { GameState, Enemy, LevelConfig } from './types';
import { clamp } from './spawner';

/**
 * 推进一只 Boss 的行为。移动（追击/冲撞）由 engine 的 updateEnemies 统一处理，
 * 这里只负责出手：弹幕、召唤、大招、狂暴计时。
 * 返回值：本帧弹幕伤害（供接触伤害用不到，弹幕直接入 bullets）。
 */
export function updateBoss(s: GameState, e: Enemy, cfg: LevelConfig, kit: BossKit, dt: number): void {
  const p = s.player;
  const bn = Math.max(0, s.levelId - 1);
  // 软狂暴：每 15 秒伤害 +20%、移速 +8%，只加压、不直接结束对局
  e.rageT = (e.rageT ?? 0) + dt;
  if ((e.rageT ?? 0) >= BOSS_RAGE_EVERY) {
    e.rageT = (e.rageT ?? 0) - BOSS_RAGE_EVERY;
    e.rage = (e.rage ?? 0) + 1;
    e.damage = ENEMY_BASE.boss.damage * cfg.damageMul * (1 + (e.rage ?? 0) * BOSS_RAGE_DMG);
    e.speed *= 1 + BOSS_RAGE_SPEED;
  }

  // 弹幕伤害随关卡伤害系数放大，狂暴层数再乘
  const bDmg = Math.round(10 * cfg.damageMul * (1 + (e.rage ?? 0) * BOSS_RAGE_DMG));
  // 阶段 2 技能冷却缩短 20%（5.8）
  const cdFactor = e.phase === 2 ? 0.8 : 1;

  // 环形弹幕（基础技能）：弹数/弹速随关卡增长，血少时更快更密
  e.attackCd -= dt;
  if (e.attackCd <= 0) {
    e.attackCd = (e.phase === 2 ? 0.72 : 1.35) * cdFactor;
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

  // 召唤小怪（第 4 关起）：在 Boss 周围一圈补兵；第 6 关起升级——额外带两只影子精英分身
  if (kit.summon) {
    e.summonCd = (e.summonCd ?? 5) - dt;
    if (e.summonCd <= 0) {
      e.summonCd = Math.max(5, 8 - bn * 0.25) * cdFactor;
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
          flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1,
          orbit: s.rng.range(0, Math.PI * 2),
        });
        spawned++;
      }
      // 分身（第 6 关起）：召唤时额外带两只血量低但难缠的影子精英
      if (kit.clone) {
        const eliteBase = ENEMY_BASE.elite;
        for (let k = 0; k < 2 && s.enemies.length < MAX_ENEMIES; k++) {
          const a = s.rng.range(0, Math.PI * 2);
          const x = clamp(e.x + Math.cos(a) * 90, 16, s.worldW - 16);
          const y = clamp(e.y + Math.sin(a) * 90, 16, s.worldH - 16);
          const hp = Math.round(cfg.bossHp * 0.06);
          s.enemies.push({
            id: s.nextId++, type: 'elite',
            x, y, vx: 0, vy: 0, knockX: 0, knockY: 0,
            hp, maxHp: hp,
            radius: eliteBase.radius, speed: eliteBase.speed * cfg.speedMul,
            damage: eliteBase.damage * cfg.damageMul, xp: 0,
            flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1,
            orbit: s.rng.range(0, Math.PI * 2),
          });
          spawned += 2;
        }
      }
      s.events.push({ type: 'bossSummon', x: e.x, y: e.y, count: spawned });
    }
  }

  // 瞄准弹幕（第 2 关起）朝玩家扇形高速弹；第 7 关起升级为三臂螺旋收拢弹幕（替换原弹幕）
  if (kit.aim) {
    e.aimCd = (e.aimCd ?? 2.2) - dt;
    if (e.aimCd <= 0) {
      e.aimCd = (kit.spiral ? 2.6 : Math.max(1.5, 2.8 - bn * 0.08)) * cdFactor;
      const base = Math.atan2(p.y - e.y, p.x - e.x);
      if (kit.spiral) {
        // 螺旋收拢：三臂匀速旋转的弹幕，走位必须贴着缝隙穿
        const arms = 3;
        const spd = 200 + bn * 4;
        const offset = s.rng.range(0, Math.PI * 2);
        for (let k = 0; k < arms; k++) {
          const a = offset + (k / arms) * Math.PI * 2;
          s.bullets.push({
            id: s.nextId++, x: e.x, y: e.y,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            radius: 7, damage: bDmg, life: 6, pierce: 0, skill: 'boss', hitIds: [],
            angle: a,
          });
        }
      } else {
        const shots = bossAimShots(s.levelId);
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
  }

  // 蓄力冲撞（第 3 关起）：冷却到了进入蓄力段（移动段处理停顿与冲刺，engine 负责）
  if (kit.charge) {
    e.chargeCd = (e.chargeCd ?? 3.5) - dt;
    if (e.chargeCd <= 0 && (e.chargeT ?? 0) <= 0) {
      e.chargeCd = Math.max(4.5, 7.5 - bn * 0.3) * cdFactor;
      e.chargeT = 0.9;
      // 记录冲撞方向：蓄力前 0.4 秒渲染层画预警线
      e.aimDir = Math.atan2(p.y - e.y, p.x - e.x);
    }
  }

  // 召唤小怪（第 4 关起）：在 Boss 周围一圈补兵
  if (kit.summon) {
    e.summonCd = (e.summonCd ?? 5) - dt;
    if (e.summonCd <= 0) {
      e.summonCd = Math.max(5, 8 - bn * 0.25) * cdFactor;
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
          flash: 0, orbitCd: 0, slow: 0, stun: 0, attackCd: 0, phase: 1,
          orbit: s.rng.range(0, Math.PI * 2),
        });
        spawned++;
      }
      s.events.push({ type: 'bossSummon', x: e.x, y: e.y, count: spawned });
    }
  }

  // 大招（第 3 关起）：每 12 秒一次，1 秒预警后生效，必须走位躲开
  updateBossUlt(s, e, dt, bDmg);
}

/** 大招流程：ultT 倒计时 → 预警（锁定落点发 ultWarn）→ 到点发 ultFire 事件。
 * 伤害结算由 engine 统一处理（含玩家与光束路径），boss.ts 只负责节奏与落点。
 */
function updateBossUlt(s: GameState, e: Enemy, dt: number, bDmg: number): void {
  const p = s.player;
  const ultT = e.ultT ?? Infinity;
  if (ultT === Infinity) return;
  e.ultT = ultT - dt;
  if ((e.ultT ?? 0) > BOSS_ULT_WARN) return;
  // 预警期：第一次进入就锁定落点并广播预警
  if (e.ultX === undefined) {
    // 轰炸圈 / 落雷 / 激光扫射都锁定玩家当前位置，逼玩家在 1 秒内离开
    e.ultX = p.x;
    e.ultY = p.y;
    const radius = ultRadius(e.ultKind);
    s.events.push({ type: 'ultWarn', x: e.ultX, y: e.ultY, radius, kind: e.ultKind, delay: BOSS_ULT_WARN });
    return;
  }
  // 预警到期：发事件（engine 结算伤害并画光束），重置下一轮
  if ((e.ultT ?? 0) <= 0) {
    const ux = e.ultX!, uy = e.ultY!;
    const kind = e.ultKind!;
    s.events.push({ type: 'ultFire', x: ux, y: uy, radius: ultRadius(kind), kind, damage: bDmg * 1.8 });
    e.ultT = BOSS_ULT_EVERY;
    e.ultX = undefined; e.ultY = undefined;
  }
}

function ultRadius(kind: 'bomb' | 'bolt' | 'sweep'): number {
  return kind === 'bomb' ? 150 : kind === 'bolt' ? 90 : 120;
}
