// 技能表 / 怪物表 / 关卡曲线 / 主题与词条：数据驱动，调数值只改这里
// 九轮重构（设计文档 workflow/261203-survivor-round9-design.md）：
//   技能 3 级制（冰冻/吸血/磁力移出卡池，新增 3 被动）、虫群铺屏 + 动态补怪、
//   视野基准 VIEW_W=960、词条轮换制、难度乘区封顶、选卡 12 次前密后疏

import type { EnemyType, SkillId, Obstacle } from './types';

export type ObstacleKind = Obstacle['kind'];

// ---------- 视野基准（修 dpr 缺陷）：世界单位定标 ----------
// 渲染前按 canvas 宽度缩放到 VIEW_W 世界单位；超宽屏视野高不足 360 时改按高定标
export const VIEW_W = 960;
export const VIEW_MIN_H = 360;
export const VIEW_FALLBACK_H = 420;

// 大地图：远大于屏幕，玩家居中、边界夹紧，靠障碍物辨认方位
export const WORLD_W = 2400;
export const WORLD_H = 1400;

/** 满级 100：末卡锁满级——最后一张卡在升到 100 级时才排入（用户拍板 2026-12-04：
 *  「到 100 级点完最后一个技能才是满级」），其余 11 张随升级排卡 */
export const MAX_LEVEL = 100;
export const SKILL_MAX_LEVEL = 3;
/** 首卡解锁等级：升到 6 级起开始排卡 */
export const FIRST_CARD_LEVEL = 6;
/** 一局选卡总预算：12 张 = 4 技能位 × 3 级（预算守恒），末卡锁 100 级 */
export const CARD_BUDGET = 12;
/** 两次弹卡的最小间隔（秒，战斗时间），约束随升级排卡的前 11 张；
 *  末卡在升到 100 级排入时清零冷却即时弹，不受此节流 */
export const CARD_GAP = 7;
/** 四轮：怪潮叠满时同屏可到 600+，上限同步抬高 */
export const MAX_ENEMIES = 700;
export const MAX_ORBS = 800;
/** 满构筑（12 张卡选完）后的全局伤害乘区 */
export const EVOLVE_DMG_MUL = 1.15;
/** 满构筑后每拾取 60 个魂晶释放一次全屏冲击波 */
export const SOUL_WAVE_EVERY = 60;

// ---------- 基础武器：飞刀（不占技能卡位，随人物等级自动成长） ----------
// 九轮重标：弹道上限 4（技能承担主力输出），对 Boss/精英 ×2.5，多弹道散布收紧
// 传入的是玩家等级 lv=player.level，不是技能等级
export const bladeCd = (lv: number) => Math.max(0.36, 0.62 - lv * 0.0026);
export const bladeCount = (lv: number) => Math.min(4, 1 + Math.floor(lv / 25));
// lv1 伤害 16：对 grunt(30 血) 两刀杀、一刀不秒
export const bladeDmg = (lv: number) => 16 + Math.round(lv * 0.9);
/** 对虫群穿透 2 只（穿透数恒定，不再随等级增长） */
export const BLADE_PIERCE = 2;
/** 飞刀对 Boss 与精英的伤害倍率（基础武器补正，精英输出口径用） */
export const BLADE_ELITE_MUL = 2.5;
/** 飞刀最远飞行距离（世界单位）：视野定标后由 690 收到 560 */
export const BLADE_RANGE = 560;
export const BLADE_SPEED = 460;
/** 多弹道瞄准同一目标时的散布（弧度），原 0.12 收紧到 0.03 */
export const BLADE_SPREAD = 0.03;

// ---------- 索敌与射程（视野定标联动重标，世界单位） ----------
/** 自动技能索敌距离：Boss 在场时放宽以锁定 Boss */
export const TARGET_RANGE = 520;
export const TARGET_RANGE_BOSS = 900;
/** 激光长度（八轮魔法数 720 收进 config 并重标） */
export const LASER_RANGE = 620;
/** 刷怪环带：怪必须从屏幕外涌入（视野半宽 480 < 580） */
export const SPAWN_RING: [number, number] = [580, 700];
/** Boss 登场环带（屏幕外冲刺入场） */
export const BOSS_SPAWN_RING: [number, number] = [520, 600];
/** 龙卷风/毒沼的搜索半径 */
export const CROWD_SEARCH_RANGE = 520;

// ---------- 升级技能（9 攻击 + 3 被动，各 3 级；一局预算恰好练满 4 个） ----------
// 平衡口径（5.3）：清屏力与精英输出两项归一化均值偏离中位 ≤25%；
// L1 综合增量 +60%~+100%，L3 +150%~+250%；满构筑技能合计伤害占比 ≥60%

export const orbitCount = (lv: number) => 2 + lv * 2; // 4 / 6 / 8
export const orbitRadius = (lv: number) => 52 + lv * 8;
export const orbitDmg = (lv: number) => 8 + lv * 4;
/** L3 电弧：光球命中时跳一次闪电，伤害为此比例 */
export const orbitArcMul = 0.6;
export const orbitArcRange = 120;

export const chainCd = (lv: number) => 2.2;
export const chainJumps = (lv: number) => [0, 3, 6, 10][lv] ?? 3;
export const chainDmg = (lv: number) => 14 + lv * 6;
/** L3 定身时长 */
export const chainStun = 0.3;

export const blastCd = (lv: number) => Math.max(1.0, 2.6 - lv * 0.2);
export const blastRadius = (lv: number) => 100 + lv * 30;
export const blastDmg = (lv: number) => 8 + lv * 10;
/** 爆炸波数：L1 单圈 / L2 内外双圈 / L3 三圈 */
export const blastWaves = (lv: number) => lv;
/** L3 击退倍率 */
export const blastKnockMul = 2;

export const laserCd = (lv: number) => 2.2;
export const laserDmg = (lv: number) => 18 + lv * 12;
/** L1 细束穿透 4 / L2 粗束全穿透 / L3 三向扇形 */
export const laserPierce = (lv: number) => (lv >= 2 ? Infinity : 4);
/** L3 扇形束夹角（弧度，三向 ±25°） */
export const laserFanAngle = Math.PI * (25 / 180);

export const novaCd = (lv: number) => Math.max(2.0, 3.4 - lv * 0.2);
export const novaCount = (lv: number) => [0, 8, 16, 24][lv] ?? 8;
export const novaDmg = (lv: number) => 10 + lv * 2;
/** L3 去程回程双向（弹到最远处折返） */
export const novaReturnLv = 3;

export const boomerangCd = (lv: number) => Math.max(1.1, 2.8 - lv * 0.2);
export const boomerangCount = (lv: number) => lv;
export const boomerangRange = (lv: number) => 240 + lv * 40;
export const boomerangDmg = (lv: number) => 12 + lv * 8;
export const boomerangPierce = 8;
/** L3 返程带风刃：返程伤害倍率 */
export const boomerangReturnMul = 1.5;

export const tornadoCd = (lv: number) => Math.max(1.8, 4.8 - lv * 0.4);
export const tornadoRadius = (lv: number) => (lv >= 2 ? 165 : 110); // L2 半径 +50%
export const tornadoDmg = (lv: number) => 10 + lv * 4;
export const tornadoLife = (lv: number) => 3 + lv * 0.5;
/** 吸附从 L2 开始（L1 只跟随伤害） */
export const tornadoPullLv = 2;
/** L3 双龙卷 */
export const tornadoCount = (lv: number) => (lv >= 3 ? 2 : 1);

export const poisonCd = (lv: number) => Math.max(2.6, 5.2 - lv * 0.4);
export const poisonRadius = (lv: number) => (lv >= 2 ? 120 : 80);
export const poisonDmg = (lv: number) => 4 + lv * 3; // 每 0.35s 一跳
export const poisonLife = (lv: number) => 3.5 + lv * 0.5;
/** 毒沼减速（L2 起 25%） */
export const poisonSlow = (lv: number) => (lv >= 2 ? 0.25 : 0);
/** L3 池中死亡毒爆 */
export const poisonBurstLv = 3;
export const poisonBurstDmg = 15;
export const poisonBurstRadius = 60;
export const POISON_TICK = 0.35;

export const mineCd = (lv: number) => Math.max(1.8, 3.4 - lv * 0.3);
export const mineCount = (lv: number) => lv;
export const mineDmg = (lv: number) => 28 + lv * 12;
export const mineRadius = (lv: number) => (lv >= 2 ? 90 : 70);
/** L3 连锁引爆范围 */
export const mineChainLv = 3;
export const mineChainRadius = 90;

// ---------- 被动技能（每次弹卡最多 1 张被动，保证至少 3 个攻击技） ----------

export const bootsSpeed = (lv: number) => [0, 0.08, 0.16, 0.25][lv] ?? 0;
export const wallReduce = (lv: number) => [0, 0.12, 0.22, 0.3][lv] ?? 0;
export const focusCd = (lv: number) => [0, 0.07, 0.13, 0.18][lv] ?? 0;

// ---------- 暴击（5.9） ----------
export const CRIT_CHANCE = 0.1;
export const CRIT_MUL = 2;

// ---------- 拾取圈 ----------
// 基础恒定不变（不随人物等级/技能自涨）；磁力已移出卡池（确认 #2），
// 只由词条「磁感」与磁铁道具临时扩大。逻辑判定与渲染画圈共用此函数。
export function pickupRadius(mul = 1): number {
  return 60 * mul;
}
/** 拾取经验球飞入玩家的基础速度 */
export const PICKUP_PULL_SPEED = 260;
/** 掉落/静止经验球的合并距离与价值上限（确认 #3：40px 内自动合并） */
export const ORB_MERGE_DIST = 40;
export const ORB_VALUE_MAX = 5;
/** 经验球落地时向玩家方向偏移的比例（确认 #3：落地偏向玩家 35%） */
export const ORB_BIAS_TO_PLAYER = 0.35;

export interface SkillDef {
  id: SkillId;
  name: string;
  icon: string;
  color: string;
  passive?: boolean;
  maxLevel: number;
  /** 升到 lv 级时的完整效果描述（卡面正文） */
  desc: (lv: number) => string;
  /** 本级带来的可见变化（卡面增量，如「5 球 → 8 球」）；desc 的补充而非重复 */
  delta: (lv: number) => string;
}

export const SKILLS: Record<SkillId, SkillDef> = {
  blade: {
    id: 'blade', name: '飞刀', icon: '🗡️', color: '#7ee2ff', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `基础武器 · 随人物等级自动成长：每 ${bladeCd(lv).toFixed(2)}s 射出 ${bladeCount(lv)} 把飞刀，每把 ${bladeDmg(lv)} 伤害`,
    delta: () => '基础武器，不占技能位',
  },
  orbit: {
    id: 'orbit', name: '环绕光球', icon: '🔮', color: '#b98cff', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `${orbitCount(lv)} 颗光球环绕，接触造成 ${orbitDmg(lv)} 伤害`,
    delta: (lv) => lv === 1 ? `4 颗光球` : lv === 2 ? `4 球 → 6 球` : `6 球 → 8 球 · 新增电弧`,
  },
  chain: {
    id: 'chain', name: '闪电链', icon: '⚡', color: '#ffe066', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${chainCd(lv).toFixed(1)}s 放电，弹射 ${chainJumps(lv)} 次，每次 ${chainDmg(lv)} 伤害`,
    delta: (lv) => lv === 1 ? `弹射 3 次` : lv === 2 ? `3 跳 → 6 跳，闪电变粗` : `6 跳 → 10 跳 · 命中定身`,
  },
  blast: {
    id: 'blast', name: '爆炸光圈', icon: '💥', color: '#ff8a5c', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${blastCd(lv).toFixed(1)}s 以自身为中心炸出 ${blastWaves(lv)} 圈冲击波，半径 ${blastRadius(lv)}，每圈 ${blastDmg(lv)} 伤害`,
    delta: (lv) => lv === 1 ? `单圈冲击波` : lv === 2 ? `单圈 → 内外双圈依次炸` : `双圈 → 三圈 · 击退翻倍`,
  },
  boomerang: {
    id: 'boomerang', name: '回旋镖', icon: '🪃', color: '#ffb86b', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `${boomerangCount(lv)} 只回旋镖飞出再返回，穿透 ${boomerangPierce} 次，每击 ${boomerangDmg(lv)} 伤害`,
    delta: (lv) => lv === 1 ? `1 只回旋镖` : lv === 2 ? `1 只 → 2 只 · 带刀光轨迹` : `2 只 → 3 只 · 返程风刃`,
  },
  tornado: {
    id: 'tornado', name: '龙卷风', icon: '🌪️', color: '#9fe8ff', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${tornadoCd(lv).toFixed(1)}s 生成龙卷风跟随怪群，半径 ${tornadoRadius(lv)}，每 0.35s ${tornadoDmg(lv)} 伤害${lv >= 2 ? '，吸附周围怪物' : ''}，持续 ${tornadoLife(lv).toFixed(1)}s`,
    delta: (lv) => lv === 1 ? `小龙卷跟随怪群` : lv === 2 ? `半径 +50% · 开始吸附` : `双龙卷风`,
  },
  laser: {
    id: 'laser', name: '激光束', icon: '🔆', color: '#ff7ee2', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${laserCd(lv).toFixed(1)}s 发射贯穿光束，每名被命中敌人 ${laserDmg(lv)} 伤害${lv >= 2 ? '，沿途全穿透' : ''}`,
    delta: (lv) => lv === 1 ? `细光束 · 穿透 4 名` : lv === 2 ? `粗光束 · 沿途全穿透` : `三向扇形光束`,
  },
  nova: {
    id: 'nova', name: '圣光新星', icon: '🌟', color: '#f2b36d', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${novaCd(lv).toFixed(1)}s 向四周迸发 ${novaCount(lv)} 发圣光弹，每发 ${novaDmg(lv)} 伤害`,
    delta: (lv) => lv === 1 ? `迸发 8 发` : lv === 2 ? `8 发 → 16 发` : `16 发 → 24 发 · 去程回程`,
  },
  poison: {
    id: 'poison', name: '剧毒沼泽', icon: '☣️', color: '#a4f25c', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${poisonCd(lv).toFixed(1)}s 在怪群处留下毒沼：半径 ${poisonRadius(lv)}，持续 ${poisonLife(lv).toFixed(1)}s，每 0.35s ${poisonDmg(lv)} 伤害${lv >= 2 ? `，减速 ${Math.round(poisonSlow(lv) * 100)}%` : ''}`,
    delta: (lv) => lv === 1 ? `小毒池` : lv === 2 ? `毒池变大 · 附带减速` : `池中死亡毒爆`,
  },
  mine: {
    id: 'mine', name: '地雷阵', icon: '💣', color: '#ff7043', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${mineCd(lv).toFixed(1)}s 布置 ${mineCount(lv)} 颗地雷，踩中引爆：半径 ${mineRadius(lv)}，${mineDmg(lv)} 伤害`,
    delta: (lv) => lv === 1 ? `1 雷小爆炸` : lv === 2 ? `2 雷大爆炸` : `3 雷 · 连锁引爆`,
  },
  boots: {
    id: 'boots', name: '疾行靴', icon: '👟', color: '#8ad9ff', maxLevel: SKILL_MAX_LEVEL, passive: true,
    desc: (lv) => `移动速度 +${Math.round(bootsSpeed(lv) * 100)}%`,
    delta: (lv) => `移速 +${Math.round(bootsSpeed(lv) * 100)}%`,
  },
  wall: {
    id: 'wall', name: '铁壁', icon: '🛡️', color: '#c0c8d8', maxLevel: SKILL_MAX_LEVEL, passive: true,
    desc: (lv) => `受到的伤害降低 ${Math.round(wallReduce(lv) * 100)}%`,
    delta: (lv) => `受伤 −${Math.round(wallReduce(lv) * 100)}%`,
  },
  focus: {
    id: 'focus', name: '聚能', icon: '🌀', color: '#d6c4ff', maxLevel: SKILL_MAX_LEVEL, passive: true,
    desc: (lv) => `技能冷却缩短 ${Math.round(focusCd(lv) * 100)}%`,
    delta: (lv) => `冷却 −${Math.round(focusCd(lv) * 100)}%`,
  },
};

export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];
/** 攻击技能（进卡池的主力） */
export const ATTACK_SKILL_IDS = SKILL_IDS.filter((id) => !SKILLS[id].passive && id !== 'blade');
/** 被动技能：卡池里可见，但每次弹卡最多出 1 张且一局最多练满 1 个 */
export const PASSIVE_SKILL_IDS = SKILL_IDS.filter((id) => SKILLS[id].passive);
/** 升级卡池：飞刀是基础武器，不进卡池 */
export const POOL_SKILL_IDS = SKILL_IDS.filter((id) => id !== 'blade');

/**
 * 升到下一级所需经验：指数增长（底数 1.025 不变，初值三调），前 11 级保底 2。
 * 标定口径（2026-12-04 用户拍板「通关应满级」）：到 100 级累计 ≈ 515，
 * 约为典型通关局经验供给（真人实测通关 92 级 ≈ 576）的 ~89%——满级在
 * Boss 战中段到达，末卡（锁 100 级）有时间弹出可选。以走位机器人复核。
 * 保底 2：1 级不吃单颗经验球就直升（HUD 经验条与前期升级回血节奏的底线）。
 */
export function xpForLevel(lv: number): number {
  return Math.max(2, Math.round(1.2 * Math.pow(1.025, lv - 1)));
}

/**
 * 玩家伤害全局乘区，与怪血 hpMul 基础系数一致——第 N 关玩家输出与怪血
 * 同比放大，游戏内相对配比与第 1 关恒定（进图就能打），Boss 战时长也恒定。
 * 基础关卡系数不含词条（词条不改变小怪血量，见 mutationsOf 轮换制说明）。
 */
export function levelDmgMul(levelId: number): number {
  return 1 + Math.max(0, levelId - 1) * 0.35;
}

/**
 * 升级预算守恒：CARD_BUDGET 共 12 次 = 4 技能位 × 3 级，
 * 满构筑时恰好练满 4 个技能（其中被动至多 1 个）。
 */
export function maxMasteredSkills(): number {
  return CARD_BUDGET / SKILL_MAX_LEVEL;
}

// ---------- 地图主题：关卡号 → 固定主题循环，同关恒定 ----------

export interface Theme {
  id: string;
  name: string;
  floor: string;       // 地板底色
  glow: string;        // 地图中心辉光
  grid: string;        // 网格线颜色
  border: string;      // 大地图边界颜色
  accent: string;      // 主题点缀色（小地图边框/横幅等）
  kinds: [ObstacleKind, ObstacleKind]; // 障碍物主/次种类
  ambient: 'firefly' | 'ember' | 'snow' | 'spore' | 'sand' | 'star'; // 氛围粒子
  ambientColor: string;
}

export const THEMES: Theme[] = [
  {
    id: 'meadow', name: '星夜草原',
    floor: '#0a111c', glow: 'rgba(40,72,105,.32)', grid: 'rgba(130,180,215,.07)',
    border: 'rgba(126,226,168,.35)', accent: '#7ee2a8',
    kinds: ['rock', 'crystal'], ambient: 'firefly', ambientColor: '#aaffcc',
  },
  {
    id: 'volcano', name: '熔岩裂谷',
    floor: '#170c09', glow: 'rgba(120,40,20,.35)', grid: 'rgba(255,140,90,.08)',
    border: 'rgba(255,138,92,.4)', accent: '#ff8a5c',
    kinds: ['lava', 'rock'], ambient: 'ember', ambientColor: '#ff9e5c',
  },
  {
    id: 'glacier', name: '极寒冰原',
    floor: '#0a1420', glow: 'rgba(70,110,160,.3)', grid: 'rgba(170,220,255,.09)',
    border: 'rgba(138,217,255,.4)', accent: '#8ad9ff',
    kinds: ['ice', 'rock'], ambient: 'snow', ambientColor: '#dff2ff',
  },
  {
    id: 'forest', name: '幽暗森林',
    floor: '#0a150f', glow: 'rgba(30,80,50,.3)', grid: 'rgba(140,200,160,.07)',
    border: 'rgba(126,226,138,.3)', accent: '#7ee2a8',
    kinds: ['stump', 'crystal'], ambient: 'spore', ambientColor: '#b9f0c8',
  },
  {
    id: 'desert', name: '遗迹沙漠',
    floor: '#171208', glow: 'rgba(120,95,40,.3)', grid: 'rgba(230,200,140,.08)',
    border: 'rgba(255,209,102,.35)', accent: '#ffd166',
    kinds: ['ruin', 'rock'], ambient: 'sand', ambientColor: '#e8d9a8',
  },
  {
    id: 'void', name: '虚空秘境',
    floor: '#0d0a18', glow: 'rgba(80,50,140,.35)', grid: 'rgba(185,140,255,.08)',
    border: 'rgba(185,140,255,.35)', accent: '#b98cff',
    kinds: ['void', 'crystal'], ambient: 'star', ambientColor: '#d6c4ff',
  },
];

export function themeOf(levelId: number): Theme {
  return THEMES[(Math.max(1, levelId) - 1) % THEMES.length]!;
}

// ---------- 关卡词条：第 1 关教学关无词条，之后按池轮换 ----------
// 轮换制（修复正弦散列分布不均：前 60 关「冷凝」17 次）：相邻关必不同、同关恒定、
// 8 关一循环全池覆盖。「坚壳」不再动小怪血量（改肉盾与精英 +30%），
// 保证「各关 lv1 飞刀击杀 grunt 恒为 2 刀」的配比恒等式成立。

export interface Mutation {
  id: string;
  name: string;
  desc: string;
  /** 各乘区默认 1（cdMul 是越低越快） */
  mods?: Partial<{
    speedMul: number; tankHpMul: number; damageMul: number; xpMul: number;
    spawnMul: number; pickupMul: number; moveMul: number; waveMul: number;
    bossHpMul: number; cdMul: number;
  }>;
}

export const MUTATION_POOL: Mutation[] = [
  { id: 'swift', name: '迅捷', desc: '怪物速度 +12%', mods: { speedMul: 1.12 } },
  { id: 'shell', name: '坚壳', desc: '肉盾与精英血量 +30%', mods: { tankHpMul: 1.3 } },
  { id: 'rage', name: '狂暴', desc: '怪物伤害 +15%', mods: { damageMul: 1.15 } },
  { id: 'bounty', name: '惠泽', desc: '经验获取 +25%', mods: { xpMul: 1.25 } },
  { id: 'swarm', name: '密集', desc: '刷怪密度 +25%', mods: { spawnMul: 1.25 } },
  { id: 'magnetfield', name: '磁感', desc: '经验拾取圈 +35%', mods: { pickupMul: 1.35 } },
  { id: 'agile', name: '轻盈', desc: '你的移速 +10%', mods: { moveMul: 1.1 } },
  { id: 'tide', name: '巨潮', desc: '怪潮规模 +40%', mods: { waveMul: 1.4 } },
  { id: 'tyrant', name: '狂王', desc: 'Boss 血量 +30%', mods: { bossHpMul: 1.3 } },
  { id: 'haste', name: '冷凝', desc: '技能冷却 -12%', mods: { cdMul: 0.88 } },
];

/** 关卡号 → 固定词条：第 2 关起按池轮换（同关恒定、相邻关不同、分布均匀） */
export function mutationsOf(levelId: number): Mutation[] {
  if (levelId < 2) return [];
  return [MUTATION_POOL[(levelId - 2) % MUTATION_POOL.length]!];
}

// ---------- Boss 技能包与小兵特性：攻击方式随关卡递进分化，同关恒定 ----------

/** Boss 技能包：逐关解锁新攻击手段，第 8 关集齐（1 环形弹幕 … 8 激光扫射） */
export interface BossKit {
  ring: boolean;   // 1 环形弹幕（基础，第 1 关就有）
  aim: boolean;    // 2 瞄准玩家的扇形高速弹
  charge: boolean; // 3 蓄力冲撞（带 0.4s 预警线）
  summon: boolean; // 4 召唤小怪
  bolt: boolean;   // 5 落雷（大招生效，随关卡轮换）
  clone: boolean;  // 6 分身
  spiral: boolean; // 7 旋转收拢弹幕
  sweep: boolean;  // 8 激光扫射（大招）
}

export function bossKitOf(levelId: number): BossKit {
  const n = Math.max(1, levelId);
  return {
    ring: true,
    aim: n >= 2,
    charge: n >= 3,
    summon: n >= 4,
    bolt: n >= 5,
    clone: n >= 6,
    spiral: n >= 7,
    sweep: n >= 8,
  };
}

/** Boss 大招种类随关卡轮换（第 3 关起每 12 秒一次，1 秒预警必须躲） */
export function bossUltKind(levelId: number): 'bomb' | 'bolt' | 'sweep' {
  const n = Math.max(3, levelId);
  return (['bomb', 'bolt', 'sweep'] as const)[(n - 3) % 3]!;
}
/** 大招间隔（秒）与预警时长 */
export const BOSS_ULT_EVERY = 12;
export const BOSS_ULT_WARN = 1;
/** 软狂暴：Boss 战每 15 秒伤害 +20%、移速 +8% */
export const BOSS_RAGE_EVERY = 15;
export const BOSS_RAGE_DMG = 0.2;
export const BOSS_RAGE_SPEED = 0.08;
/** Boss 追击移速 = 玩家移速 × 0.6 */
export const BOSS_CHASE_MUL = 0.6;

/** Boss 弹幕参数随关卡增强（ring/aim 共用伤害，已乘关卡伤害系数） */
export function bossRingShots(levelId: number, phase: number): number {
  const base = Math.min(16, 7 + Math.floor(Math.max(0, levelId - 1) * 0.8));
  return phase === 2 ? base + 4 : base;
}
export function bossBulletSpeed(levelId: number): number {
  return Math.min(260, 180 + Math.max(0, levelId - 1) * 6);
}
export function bossAimShots(levelId: number): number {
  return Math.min(8, 4 + Math.floor(Math.max(0, levelId - 1) / 2));
}

/** 小兵特性：第 2 关起每关固定 1 条（按池轮换同关恒定），整场小兵行为关关不同 */
export interface EnemyTrait {
  id: 'haste' | 'dash' | 'regen' | 'split' | 'shield' | 'boom' | 'shoot' | 'chill';
  name: string;
  desc: string;
}

export const ENEMY_TRAIT_POOL: EnemyTrait[] = [
  { id: 'haste', name: '疾行', desc: '小怪移速 +25%' },
  { id: 'dash', name: '突进', desc: '快怪会周期性冲刺' },
  { id: 'regen', name: '再生', desc: '肉盾与精英缓慢回血' },
  { id: 'split', name: '裂殖', desc: '肉盾死亡分裂出两只小怪' },
  { id: 'shield', name: '护盾', desc: '小怪周期性获得免伤护盾' },
  { id: 'boom', name: '自爆', desc: '虫群贴近后自爆' },
  { id: 'shoot', name: '远程', desc: '部分小怪会远程吐弹' },
  { id: 'chill', name: '冰缓', desc: '命中小怪会减速你' },
];

export function enemyTraitOf(levelId: number): EnemyTrait | null {
  if (levelId < 2) return null;
  return ENEMY_TRAIT_POOL[(levelId - 2) % ENEMY_TRAIT_POOL.length]!;
}

// ---------- 刷怪供给（5.2 怪海）：目标在场数驱动，怪必须从屏幕外涌入 ----------

/** 动态补怪：每 0.25 秒检查一次，在场数低于目标就补 */
export const REPLENISH_TICK = 0.25;
/** 补刷速率上限（只/秒），防止瞬间凭空冒出一墙怪 */
export const REPLENISH_CAP = 45;
/** 目标在场数：T(p) = round(60 + 220 × p^0.6)，p 为关卡进度，硬上限 320 */
export function targetEnemyCount(progress: number, spawnMul = 1): number {
  const p = Math.min(1, Math.max(0, progress));
  return Math.min(320, Math.round((60 + 220 * Math.pow(p, 0.6)) * spawnMul));
}
/** Boss 战期间补怪目标降为正常值的 35%：屏幕不至于空掉，也不至于把玩家淹没 */
export const BOSS_SPAWN_TARGET_MUL = 0.35;
/** 开局：左右两侧各涌入一排虫群（前 20 秒只出虫群，压力来自怪弱不靠怪少） */
export const OPENING_SWARM_PER_SIDE = 12;
/** 前 20 秒只出虫群 */
export const SWARM_ONLY_TIME = 20;
/** 怪潮分批进场时长（秒）：3 秒内全部进场 */
export const WAVE_RUSH_TIME = 3;

/** 怪潮：进度条到这些点突然刷一大波怪（爽感爆点），从一侧楔形队形涌入 */
export const WAVE_MARKS = [0.18, 0.36, 0.55, 0.74, 0.9] as const;
export function waveSize(index: number, mul = 1): number {
  return Math.round((40 + index * 20) * mul);
}

/** 精英怪登场进度点（每关 4 只） */
export const ELITE_MARKS = [0.27, 0.46, 0.65, 0.82] as const;
/** 精英目标击杀时长（血量按出现时的预期输出 × 该时长反推） */
export const ELITE_KILL_TIME = 10;
/** 精英体型倍率 */
export const ELITE_SCALE = 1.6;

// ---------- 关卡配置：基础数值 + 词条乘区一次性算好并缓存，引擎直接用 ----------

export interface LevelConfig {
  hpMul: number;       // 小怪血量（不含词条，配比恒等式的另一半）
  tankHpMul: number;   // 肉盾/精英额外血量（坚壳词条作用区）
  speedMul: number;    // 封顶 1.35（第 10 关前 runner 反超玩家是难度断崖成因）
  damageMul: number;   // 封顶 3.0
  bossHp: number;
  duration: number;    // 进度条总时长：110 + 8n，封顶 150
  unlockRunner: number; // 从第几秒开始出快怪
  unlockTank: number;   // 从第几秒开始出肉盾
  xpMul: number;
  spawnMul: number;
  pickupMul: number;
  moveMul: number;
  waveMul: number;
  cdMul: number;
  theme: Theme;
  mutations: Mutation[];
  bossKit: BossKit;
  ultKind: 'bomb' | 'bolt' | 'sweep';
  enemyTrait: EnemyTrait | null;
}

function buildLevelConfig(id: number): LevelConfig {
  const n = Math.max(0, id - 1);
  const mutations = mutationsOf(id);
  const m = mutations.length ? mutations[0]!.mods ?? {} : {};
  return {
    hpMul: 1 + n * 0.35,
    tankHpMul: m.tankHpMul ?? 1,
    // 难度乘区封顶（5.7）：速度封顶防 runner 反超，伤害封顶防开局被摸两下就死
    speedMul: Math.min(1.35, 1 + n * 0.05),
    damageMul: Math.min(3.0, 1 + n * 0.12),
    // Boss 血与 levelDmgMul 同系数增长（0.35）——玩家输出随关卡放大，Boss 战时长恒定；
    // 基数按「普通 bot（输出优先、93 级登场）有效 DPS≈1900」标定，25~35 秒击杀（中位 30 秒）；
    // 理论 estimatePlayerDps(93 级)=3041，bot 走位抖动致飞刀未全中，实际效率约 62%
    bossHp: Math.round(91000 * (1 + n * 0.35)),
    duration: Math.min(150, 110 + n * 8),
    unlockRunner: Math.max(5, 16 - n * 1.5),
    unlockTank: Math.max(16, 30 - n * 2),
    xpMul: m.xpMul ?? 1,
    spawnMul: m.spawnMul ?? 1,
    pickupMul: m.pickupMul ?? 1,
    moveMul: m.moveMul ?? 1,
    waveMul: m.waveMul ?? 1,
    cdMul: m.cdMul ?? 1,
    theme: themeOf(id),
    mutations,
    bossKit: bossKitOf(id),
    ultKind: bossUltKind(id),
    enemyTrait: enemyTraitOf(id),
  };
}

// 每帧多处调用，缓存实例：避免逐帧重建对象，也保证同关配置引用一致
const cfgCache = new Map<number, LevelConfig>();
export function levelConfig(id: number): LevelConfig {
  let cfg = cfgCache.get(id);
  if (!cfg) { cfg = buildLevelConfig(id); cfgCache.set(id, cfg); }
  return cfg;
}

/** 怪物基础属性：血量与 lv1 技能伤害对齐（grunt 30 血 ≈ 飞刀两刀）；
    swarm 虫群专门铺屏：血 8 / 伤害 3 / 经验 1，一刀一只 */
export const ENEMY_BASE: Record<EnemyType, {
  hp: number; speed: number; radius: number; damage: number; xp: number; color: string;
}> = {
  swarm: { hp: 8, speed: 55, radius: 7, damage: 3, xp: 1, color: '#8fae6b' },
  grunt: { hp: 30, speed: 60, radius: 11, damage: 9, xp: 1, color: '#ff7b7b' },
  runner: { hp: 22, speed: 105, radius: 9, damage: 8, xp: 1, color: '#ffd166' },
  tank: { hp: 110, speed: 36, radius: 18, damage: 16, xp: 3, color: '#b088f9' },
  elite: { hp: 260, speed: 42, radius: 18, damage: 18, xp: 6, color: '#e8b34b' },
  boss: { hp: 900, speed: 38, radius: 44, damage: 22, xp: 0, color: '#ff4d6d' },
};
