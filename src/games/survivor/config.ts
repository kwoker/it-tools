// 技能表 / 怪物表 / 关卡曲线：数据驱动，调数值只改这里

import type { EnemyType, SkillId } from './types';

export const WORLD_W = 1000;
export const WORLD_H = 640;
export const MAX_LEVEL = 20;

// ---------- 技能各等级数值 ----------
export const bladeCd = (lv: number) => Math.max(0.2, 0.55 - lv * 0.07);
export const bladeCount = (lv: number) => 2 + Math.floor(lv / 2);
export const bladeDmg = (lv: number) => 16 + lv * 8;

export const orbitCount = (lv: number) => 1 + lv;
export const orbitRadius = (lv: number) => 58 + lv * 9;
export const orbitDmg = (lv: number) => 6 + lv * 4;

export const chainCd = (lv: number) => Math.max(0.9, 2.4 - lv * 0.3);
export const chainJumps = (lv: number) => 1 + lv;
export const chainDmg = (lv: number) => 14 + lv * 9;

export const blastCd = (lv: number) => Math.max(1.2, 3.6 - lv * 0.4);
export const blastRadius = (lv: number) => 95 + lv * 22;
export const blastDmg = (lv: number) => 18 + lv * 12;

export const frostRadius = (lv: number) => 85 + lv * 20;
export const frostSlow = (lv: number) => Math.min(0.8, 0.25 + lv * 0.12);

export const vampHeal = (lv: number) => lv; // 每次击杀回血
export const vampRegen = (lv: number) => lv * 0.35; // 每秒固定回血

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
    id: 'blade', name: '飞刀', icon: '🗡️', color: '#7ee2ff', maxLevel: 5,
    desc: (lv) => `每 ${bladeCd(lv).toFixed(2)}s 射出 ${bladeCount(lv)} 把飞刀，每把 ${bladeDmg(lv)} 伤害`,
  },
  orbit: {
    id: 'orbit', name: '环绕光球', icon: '🔮', color: '#b98cff', maxLevel: 5,
    desc: (lv) => `${orbitCount(lv)} 颗光球环绕，接触造成 ${orbitDmg(lv)} 伤害`,
  },
  chain: {
    id: 'chain', name: '闪电链', icon: '⚡', color: '#ffe066', maxLevel: 5,
    desc: (lv) => `每 ${chainCd(lv).toFixed(1)}s 放电，弹射 ${chainJumps(lv)} 次，${chainDmg(lv)} 伤害`,
  },
  blast: {
    id: 'blast', name: '爆炸光圈', icon: '💥', color: '#ff8a5c', maxLevel: 5,
    desc: (lv) => `每 ${blastCd(lv).toFixed(1)}s 以自身爆炸，半径 ${blastRadius(lv)}，${blastDmg(lv)} 伤害`,
  },
  frost: {
    id: 'frost', name: '冰冻领域', icon: '❄️', color: '#8ad9ff', maxLevel: 5,
    desc: (lv) => `身边 ${frostRadius(lv)} 范围内敌人减速 ${Math.round(frostSlow(lv) * 100)}%`,
  },
  vamp: {
    id: 'vamp', name: '吸血光环', icon: '💚', color: '#7ee2a8', maxLevel: 5,
    desc: (lv) => `击杀回血 ${vampHeal(lv)}，每秒回复 ${vampRegen(lv).toFixed(1)} 生命`,
  },
};

export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];

/** 升到下一级所需经验 */
export function xpForLevel(lv: number): number {
  // 1→2 需 3 个经验球，之后平滑上升，约 85~95 秒升到 20 级
  return Math.round(3 + lv * 1.6 + lv * lv * 0.16);
}

/** 关卡配置：关卡号 → 固定参数，无限关卡零内容成本 */
export interface LevelConfig {
  hpMul: number;
  speedMul: number;
  spawnInterval: number;
  bossHp: number;
  killTarget: number;
  unlockRunner: number; // 从第几秒开始出快怪
  unlockTank: number; // 从第几秒开始出肉盾
}

export function levelConfig(id: number): LevelConfig {
  const n = Math.max(0, id - 1);
  return {
    hpMul: 1 + n * 0.3,
    speedMul: 1 + n * 0.06,
    spawnInterval: Math.max(0.5, 1.25 - n * 0.05),
    bossHp: Math.round(520 * (1 + n * 0.45)),
    killTarget: 200 + n * 45,
    unlockRunner: Math.max(12, 28 - n * 2),
    unlockTank: Math.max(35, 65 - n * 3),
  };
}

/** 怪物基础属性 */
export const ENEMY_BASE: Record<EnemyType, {
  hp: number; speed: number; radius: number; damage: number; xp: number; color: string;
}> = {
  grunt: { hp: 12, speed: 46, radius: 11, damage: 8, xp: 1, color: '#ff7b7b' },
  runner: { hp: 8, speed: 82, radius: 9, damage: 6, xp: 1, color: '#ffd166' },
  tank: { hp: 46, speed: 28, radius: 18, damage: 14, xp: 3, color: '#b088f9' },
  boss: { hp: 900, speed: 34, radius: 42, damage: 22, xp: 0, color: '#ff4d6d' },
};
