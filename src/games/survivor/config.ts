// 技能表 / 怪物表 / 关卡曲线：数据驱动，调数值只改这里
// 二轮：大地图、怪海、8+1 技能；四轮：怪海霸屏 + 升级预算守恒 + 指数经验曲线

import type { EnemyType, SkillId } from './types';

// 大地图：远大于屏幕，玩家居中、边界夹紧，靠障碍物辨认方位
export const WORLD_W = 2400;
export const WORLD_H = 1400;
export const MAX_LEVEL = 20;
/** 四轮：怪潮叠满时同屏可到 600+，上限同步抬高 */
export const MAX_ENEMIES = 700;
export const MAX_ORBS = 800;
/** 开局 1 点飞刀 + 19 次升级 = 20 点，恰好练满 4 个 5 级技能 */
export const SKILL_MAX_LEVEL = 5;

// ---------- 技能各等级数值 ----------
export const bladeCd = (lv: number) => Math.max(0.18, 0.52 - lv * 0.07);
// 默认 lv1 只发 1 把飞刀，弹道数靠升级增长（成长感）
export const bladeCount = (lv: number) => lv;
export const bladeDmg = (lv: number) => 20 + lv * 10;
// 飞刀随等级穿透成排怪，配合怪海「一死死一片」
export const bladePierce = (lv: number) => Math.max(0, lv - 1);

export const orbitCount = (lv: number) => 3 + lv * 3;
export const orbitRadius = (lv: number) => 62 + lv * 10;
export const orbitDmg = (lv: number) => 12 + lv * 8;

export const chainCd = (lv: number) => Math.max(0.7, 2 - lv * 0.3);
export const chainJumps = (lv: number) => 4 + lv * 4;
export const chainDmg = (lv: number) => 24 + lv * 14;

export const blastCd = (lv: number) => Math.max(0.9, 2.8 - lv * 0.4);
export const blastRadius = (lv: number) => 150 + lv * 38;
export const blastDmg = (lv: number) => 34 + lv * 22;

export const frostRadius = (lv: number) => 95 + lv * 24;
export const frostSlow = (lv: number) => Math.min(0.82, 0.28 + lv * 0.13);

export const vampHeal = (lv: number) => lv + 1; // 每次击杀回血
export const vampRegen = (lv: number) => lv * 0.5; // 每秒固定回血

// 回旋镖：飞出去再回来，往返穿透成排怪
export const boomerangCd = (lv: number) => Math.max(1.1, 2.8 - lv * 0.35);
export const boomerangCount = (lv: number) => 1 + Math.floor(lv / 2);
export const boomerangRange = (lv: number) => 260 + lv * 55;
export const boomerangDmg = (lv: number) => 30 + lv * 16;
export const boomerangPierce = (lv: number) => 8 + lv * 4;

// 龙卷风：在怪群处生成，持续吸附伤害
export const tornadoCd = (lv: number) => Math.max(1.8, 4.8 - lv * 0.6);
export const tornadoRadius = (lv: number) => 150 + lv * 38;
export const tornadoDmg = (lv: number) => 24 + lv * 14;
export const tornadoLife = (lv: number) => 3.5 + lv * 0.7;

// 拾取圈：默认就有可见范围，随玩家等级线性变大，磁力核心大幅加成
// 逻辑层判定与渲染层画圈共用此函数，保证圈内必被吸、圈外不吸
export function pickupRadius(level: number, magnetLv: number): number {
  const base = 42 + level * 3.2;
  const bonus = magnetLv > 0 ? 30 + magnetLv * 34 : 0;
  return base + bonus;
}

export interface SkillDef {
  id: SkillId;
  name: string;
  icon: string;
  color: string;
  maxLevel: number;
  desc: (lv: number) => string;
}

export const SKILLS: Record<SkillId, SkillDef> = {
  blade: {
    id: 'blade', name: '飞刀', icon: '🗡️', color: '#7ee2ff', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${bladeCd(lv).toFixed(2)}s 射出 ${bladeCount(lv)} 把飞刀，每把 ${bladeDmg(lv)} 伤害`,
  },
  orbit: {
    id: 'orbit', name: '环绕光球', icon: '🔮', color: '#b98cff', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `${orbitCount(lv)} 颗光球环绕，接触造成 ${orbitDmg(lv)} 伤害`,
  },
  chain: {
    id: 'chain', name: '闪电链', icon: '⚡', color: '#ffe066', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${chainCd(lv).toFixed(1)}s 放电，弹射 ${chainJumps(lv)} 次，${chainDmg(lv)} 伤害`,
  },
  blast: {
    id: 'blast', name: '爆炸光圈', icon: '💥', color: '#ff8a5c', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${blastCd(lv).toFixed(1)}s 以自身爆炸，半径 ${blastRadius(lv)}，${blastDmg(lv)} 伤害`,
  },
  frost: {
    id: 'frost', name: '冰冻领域', icon: '❄️', color: '#8ad9ff', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `身边 ${frostRadius(lv)} 范围内敌人减速 ${Math.round(frostSlow(lv) * 100)}%`,
  },
  vamp: {
    id: 'vamp', name: '吸血光环', icon: '💚', color: '#7ee2a8', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `击杀回血 ${vampHeal(lv)}，每秒回复 ${vampRegen(lv).toFixed(1)} 生命`,
  },
  boomerang: {
    id: 'boomerang', name: '回旋镖', icon: '🪃', color: '#ffb86b', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `${boomerangCount(lv)} 只回旋镖飞出再返回，穿透 ${boomerangPierce(lv)} 次，每击 ${boomerangDmg(lv)} 伤害`,
  },
  tornado: {
    id: 'tornado', name: '龙卷风', icon: '🌪️', color: '#9fe8ff', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${tornadoCd(lv).toFixed(1)}s 生成龙卷风，半径 ${tornadoRadius(lv)}，持续 ${tornadoLife(lv).toFixed(1)}s`,
  },
  magnet: {
    id: 'magnet', name: '磁力核心', icon: '🧲', color: '#c0ff8a', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `经验拾取圈额外扩大 ${30 + lv * 34}，圈内经验自动飞向你`,
  },
};

export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];

/** 升到下一级所需经验：指数增长，越往后越难升（1 级 5 → 19 级 208，总 1089） */
export function xpForLevel(lv: number): number {
  return Math.round(5 * Math.pow(1.23, lv - 1));
}

/**
 * 升级预算守恒：到 20 级共有 19 次选卡 + 开局飞刀 1 点 = 20 点，
 * 恰好练满 4 个 5 级技能。返回本局最多能练满的技能数，供卡池与文档共用。
 */
export function maxMasteredSkills(): number {
  return (1 + (MAX_LEVEL - 1)) / SKILL_MAX_LEVEL;
}

/** 关卡配置：关卡号 → 固定参数，无限关卡零内容成本 */
export interface LevelConfig {
  hpMul: number;
  speedMul: number;
  damageMul: number; // 怪物伤害随关卡涨，越往后越难
  spawnInterval: number;
  bossHp: number;
  killTarget: number; // 仅结算展示用，Boss 改由进度条触发
  duration: number; // 进度条总时长：关卡越往后越长
  unlockRunner: number; // 从第几秒开始出快怪
  unlockTank: number; // 从第几秒开始出肉盾
}

export function levelConfig(id: number): LevelConfig {
  const n = Math.max(0, id - 1);
  return {
    hpMul: 1 + n * 0.55,
    speedMul: 1 + n * 0.09,
    damageMul: 1 + n * 0.28,
    // 四轮：常规刷怪间隔缩短到原来的 1/3，后期密度随时间再翻倍
    spawnInterval: Math.max(0.08, 0.22 - n * 0.01),
    bossHp: Math.round(900 * (1 + n * 0.85)),
    killTarget: 420 + n * 90,
    duration: 110 + n * 18, // 第 1 关 110 秒，逐关拉长
    unlockRunner: Math.max(5, 12 - n * 1.5),
    unlockTank: Math.max(14, 26 - n * 2),
  };
}

/** 常规每波刷怪数：开局就成群，随时间线性铺满屏幕 */
export function spawnBatchSize(time: number): number {
  return 5 + Math.floor(time / 10);
}

/** 怪潮：进度条走到这些点突然刷一大波怪（爽感爆点） */
export const WAVE_MARKS = [0.18, 0.36, 0.55, 0.74, 0.9] as const;
export function waveSize(index: number, levelId: number): number {
  const n = Math.max(0, levelId - 1);
  return Math.round(80 + index * 30 + n * 18);
}

/** 怪物基础属性：四轮整体上调血量/伤害/速度，怪海霸屏才有压迫感 */
export const ENEMY_BASE: Record<EnemyType, {
  hp: number; speed: number; radius: number; damage: number; xp: number; color: string;
}> = {
  grunt: { hp: 18, speed: 62, radius: 11, damage: 10, xp: 1, color: '#ff7b7b' },
  runner: { hp: 12, speed: 108, radius: 9, damage: 9, xp: 1, color: '#ffd166' },
  tank: { hp: 65, speed: 38, radius: 18, damage: 18, xp: 3, color: '#b088f9' },
  boss: { hp: 760, speed: 38, radius: 44, damage: 24, xp: 0, color: '#ff4d6d' },
};
