// 技能表 / 怪物表 / 关卡曲线 / 主题与词条：数据驱动，调数值只改这里
// 五轮：飞刀转基础武器（随人物等级成长、不进卡池）、100 级长线成长（每 5 级一次选卡）、
//       技能伤害/怪血配比重标定（lv1 重伤不秒）、前期刷怪放缓、6 主题地图 + 关卡词条
// 八轮：拾取圈只随磁力核心变大、Boss 技能包与小兵特性随关卡分化

import type { EnemyType, SkillId, Obstacle } from './types';

export type ObstacleKind = Obstacle['kind'];

// 大地图：远大于屏幕，玩家居中、边界夹紧，靠障碍物辨认方位
export const WORLD_W = 2400;
export const WORLD_H = 1400;
/** 五轮：满级 100，每 5 级弹一次选卡（5,10,…,100 共 20 次） */
export const MAX_LEVEL = 100;
export const UPGRADE_EVERY = 5;
/** 四轮：怪潮叠满时同屏可到 600+，上限同步抬高 */
export const MAX_ENEMIES = 700;
export const MAX_ORBS = 800;
/** 单技能满级 5 级：20 次选卡 = 4 × 5，满级时恰好练满 4 个技能 */
export const SKILL_MAX_LEVEL = 5;
/** 六轮：两次弹卡的最小间隔（秒，战斗时间）。连升多级时排队逐张弹，不会连环打断 */
export const CARD_GAP = 5;

// ---------- 基础武器：飞刀（不占技能卡位，随人物等级自动成长） ----------
// 传入的是玩家等级 lv=player.level，不是技能等级
export const bladeCd = (lv: number) => Math.max(0.3, 0.62 - lv * 0.0032);
// 开局就是一把飞刀，弹道随人物等级缓慢增多
export const bladeCount = (lv: number) => 1 + Math.floor(lv / 9);
// lv1 伤害 16：对 grunt(30 血) 两刀杀、一刀不秒
export const bladeDmg = (lv: number) => 15 + Math.round(lv * 1.1);
export const bladePierce = (lv: number) => Math.floor(lv / 14);

// ---------- 升级技能（卡池 12 个，各 5 级；一局预算仍只够练满 4 个，复打才有不同流派） ----------
// 配比原则：lv1 伤害约为 grunt 血(30) 的 0.55~0.95（重伤不秒，2 次命中击杀），
// lv5 满级对同级怪 1~2 击杀；怪 HP 随关卡系数同步上涨

export const orbitCount = (lv: number) => 3 + lv * 2;
export const orbitRadius = (lv: number) => 55 + lv * 9;
export const orbitDmg = (lv: number) => 10 + lv * 6;

export const chainCd = (lv: number) => Math.max(0.8, 2.4 - lv * 0.32);
export const chainJumps = (lv: number) => 3 + lv * 3;
export const chainDmg = (lv: number) => 18 + lv * 11;

export const blastCd = (lv: number) => Math.max(1.0, 2.6 - lv * 0.32);
export const blastRadius = (lv: number) => 120 + lv * 30;
export const blastDmg = (lv: number) => 16 + lv * 12;

export const frostRadius = (lv: number) => 95 + lv * 24;
export const frostSlow = (lv: number) => Math.min(0.82, 0.28 + lv * 0.13);

export const vampHeal = (lv: number) => lv + 1; // 每次击杀回血
export const vampRegen = (lv: number) => lv * 0.5; // 每秒固定回血

export const boomerangCd = (lv: number) => Math.max(1.1, 2.8 - lv * 0.35);
export const boomerangCount = (lv: number) => 1 + Math.floor(lv / 2);
export const boomerangRange = (lv: number) => 260 + lv * 55;
export const boomerangDmg = (lv: number) => 18 + lv * 10;
export const boomerangPierce = (lv: number) => 8 + lv * 4;

export const tornadoCd = (lv: number) => Math.max(1.8, 4.8 - lv * 0.6);
export const tornadoRadius = (lv: number) => 130 + lv * 30;
export const tornadoDmg = (lv: number) => 15 + lv * 10;
export const tornadoLife = (lv: number) => 3.5 + lv * 0.7;

// ---------- 七轮新增技能（卡池扩到 12 个，一局仍只练满 4 个） ----------
// 配比原则同上：lv1 单次命中伤害落在 grunt 血(30) 的 0.4~1.2 区间

export const laserCd = (lv: number) => 2.2; // 激光固定周期，强度走伤害与穿透
export const laserDmg = (lv: number) => 28 + lv * 12;
export const laserPierce = (lv: number) => 3 + lv * 2;

export const novaCd = (lv: number) => Math.max(2.0, 3.4 - lv * 0.28);
export const novaCount = (lv: number) => 6 + lv * 2;
export const novaDmg = (lv: number) => 11 + lv * 5;

export const poisonCd = (lv: number) => Math.max(2.6, 5.2 - lv * 0.5);
export const poisonRadius = (lv: number) => 75 + lv * 15;
export const poisonDmg = (lv: number) => 8 + lv * 3; // 每 0.4s 一跳
export const poisonLife = (lv: number) => 4 + lv * 0.5;

export const mineCd = (lv: number) => Math.max(1.8, 3.4 - lv * 0.3);
export const mineCount = (lv: number) => 1 + Math.floor(lv / 3);
export const mineDmg = (lv: number) => 34 + lv * 14; // 踩中引爆的范围伤害
export const mineRadius = (lv: number) => 78 + lv * 8;

// 拾取圈：默认恒定不变，只有磁力核心（和磁感词条）会扩大它——八轮拍板：
// 圈不该随人物等级自涨，否则「没选磁力圈也在变大」看起来像 bug
// 逻辑层判定与渲染层画圈共用此函数，保证圈内必被吸、圈外不吸
export function pickupRadius(magnetLv: number, mul = 1): number {
  const base = 46;
  const bonus = magnetLv > 0 ? 30 + magnetLv * 34 : 0;
  return (base + bonus) * mul;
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
    desc: (lv) => `基础武器 · 随等级自动成长：每 ${bladeCd(lv).toFixed(2)}s 射出 ${bladeCount(lv)} 把飞刀，每把 ${bladeDmg(lv)} 伤害`,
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
  laser: {
    id: 'laser', name: '激光束', icon: '🔆', color: '#ff7ee2', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${laserCd(lv).toFixed(1)}s 发射贯穿光束，命中至多 ${laserPierce(lv)} 名敌人，每名 ${laserDmg(lv)} 伤害`,
  },
  nova: {
    id: 'nova', name: '圣光新星', icon: '🌟', color: '#f2b36d', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${novaCd(lv).toFixed(1)}s 向四周迸发 ${novaCount(lv)} 发圣光弹，每发 ${novaDmg(lv)} 伤害`,
  },
  poison: {
    id: 'poison', name: '剧毒沼泽', icon: '☣️', color: '#a4f25c', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${poisonCd(lv).toFixed(1)}s 在怪群处留下毒沼：半径 ${poisonRadius(lv)}，持续 ${poisonLife(lv).toFixed(1)}s，每 0.4s ${poisonDmg(lv)} 伤害`,
  },
  mine: {
    id: 'mine', name: '地雷阵', icon: '💣', color: '#ff7043', maxLevel: SKILL_MAX_LEVEL,
    desc: (lv) => `每 ${mineCd(lv).toFixed(1)}s 在脚下布置 ${mineCount(lv)} 颗地雷，踩中引爆：半径 ${mineRadius(lv)}，${mineDmg(lv)} 伤害`,
  },
};

export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];
/** 升级卡池：飞刀是基础武器，不进卡池（五轮拍板） */
export const POOL_SKILL_IDS = SKILL_IDS.filter((id) => id !== 'blade');

/**
 * 升到下一级所需经验：指数增长 + 末段陡增，越往后越难升。
 * 注意：100 级若从头严格 +1，仅线性增量就需 4950 经验，一局供给撑不住；
 * 因此低中级别允许同值（非递减），80 级起叠加线性项保证严格递增、通关前明显变贵。
 * 六轮二调（用户手机实测扛不到 10 级就死）：前期再降档——基数 2.2 / 增长率 1.024，
 * LV5 首卡约 10 经验（~10s）、LV10 第二张约 24 经验（~25s）；总消耗约 1010（供给 ~1150 仍可满级）。
 * 坑：前期调便宜的缺口靠增长率在已有曲线斜率上补回，别动尾部线性项（+1/级），动它总量直接翻倍。
 */
export function xpForLevel(lv: number): number {
  return Math.round(2.2 * Math.pow(1.024, lv - 1)) + Math.max(0, lv - 80);
}

/**
 * 六轮：玩家伤害全局乘区，与怪血 hpMul 基础系数一致——第 N 关玩家输出与怪血
 * 同比放大，游戏内相对配比与第 1 关恒定（进图就能打），Boss 战时长也恒定。
 * 只乘基础关卡系数，不含词条（词条本来就是关卡挑战的一部分）。
 */
export function levelDmgMul(levelId: number): number {
  return 1 + Math.max(0, levelId - 1) * 0.35;
}

/**
 * 升级预算守恒：总技能点 = MAX_LEVEL / UPGRADE_EVERY = 20 次选卡，
 * 恰好练满 4 个 5 级技能。返回本局最多能练满的技能数，供卡池与文档共用。
 */
export function maxMasteredSkills(): number {
  return (MAX_LEVEL / UPGRADE_EVERY) / SKILL_MAX_LEVEL;
}

// ---------- 地图主题：关卡号 → 固定主题循环，同关恒定 ----------
// 每主题定义地板/辉光/网格/边界配色、障碍物种类与氛围粒子，渲染层据此换皮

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

// ---------- 关卡词条：第 1 关教学关无词条，之后每关固定抽 1 条纯数据乘区 ----------

export interface Mutation {
  id: string;
  name: string;
  desc: string;
  /** 各乘区默认 1（cdMul 是越低越快） */
  mods?: Partial<{
    speedMul: number; hpMul: number; damageMul: number; xpMul: number;
    spawnMul: number; pickupMul: number; moveMul: number; waveMul: number;
    bossHpMul: number; cdMul: number;
  }>;
}

export const MUTATION_POOL: Mutation[] = [
  { id: 'swift', name: '迅捷', desc: '怪物速度 +12%', mods: { speedMul: 1.12 } },
  { id: 'shell', name: '坚壳', desc: '怪物血量 +20%', mods: { hpMul: 1.2 } },
  { id: 'rage', name: '狂暴', desc: '怪物伤害 +15%', mods: { damageMul: 1.15 } },
  { id: 'bounty', name: '惠泽', desc: '经验获取 +25%', mods: { xpMul: 1.25 } },
  { id: 'swarm', name: '密集', desc: '刷怪密度 +25%', mods: { spawnMul: 1.25 } },
  { id: 'magnetfield', name: '磁感', desc: '经验拾取圈 +35%', mods: { pickupMul: 1.35 } },
  { id: 'agile', name: '轻盈', desc: '你的移速 +10%', mods: { moveMul: 1.1 } },
  { id: 'tide', name: '巨潮', desc: '怪潮规模 +40%', mods: { waveMul: 1.4 } },
  { id: 'tyrant', name: '狂王', desc: 'Boss 血量 +30%', mods: { bossHpMul: 1.3 } },
  { id: 'haste', name: '冷凝', desc: '技能冷却 -12%', mods: { cdMul: 0.88 } },
];

/** 关卡号 → 固定词条（确定性散列，同关恒定） */
export function mutationsOf(levelId: number): Mutation[] {
  if (levelId < 2) return [];
  const h = Math.abs(Math.sin(levelId * 127.1 + 311.7)) * MUTATION_POOL.length;
  return [MUTATION_POOL[Math.floor(h) % MUTATION_POOL.length]!];
}

// ---------- 八轮：Boss 技能包与小兵特性——攻击方式随关卡递进分化，同关恒定 ----------

/** Boss 技能包：逐关解锁新攻击手段，越往后越难缠（同关恒定） */
export interface BossKit {
  ring: boolean;   // 环形弹幕（基础，第 1 关就有）
  aim: boolean;    // 瞄准玩家的扇形高速弹
  charge: boolean; // 蓄力冲撞
  summon: boolean; // 召唤小怪
}

export function bossKitOf(levelId: number): BossKit {
  const n = Math.max(1, levelId);
  return {
    ring: true,
    aim: n >= 2,
    charge: n >= 3,
    summon: n >= 4,
  };
}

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

/** 小兵特性：第 2 关起每关固定 1 条（确定性散列同关恒定），整场小兵行为因此关关不同 */
export interface EnemyTrait {
  id: 'haste' | 'dash' | 'regen' | 'split';
  name: string;
  desc: string;
}

export const ENEMY_TRAIT_POOL: EnemyTrait[] = [
  { id: 'haste', name: '疾行', desc: '小怪移速 +25%' },
  { id: 'dash', name: '突进', desc: '快怪会周期性冲刺' },
  { id: 'regen', name: '再生', desc: '肉盾缓慢回血' },
  { id: 'split', name: '裂殖', desc: '肉盾死亡分裂出两只小怪' },
];

/** 关卡号 → 小兵特性：从第 2 关起按池轮换——相邻关必不同、同关恒定，教学关无特性 */
export function enemyTraitOf(levelId: number): EnemyTrait | null {
  if (levelId < 2) return null;
  return ENEMY_TRAIT_POOL[(levelId - 2) % ENEMY_TRAIT_POOL.length]!;
}

// ---------- 关卡配置：基础数值 + 词条乘区一次性算好，引擎直接用 ----------

export interface LevelConfig {
  hpMul: number;
  speedMul: number;
  damageMul: number;
  spawnInterval: number;
  bossHp: number;
  killTarget: number; // 仅结算展示用，Boss 由进度条触发
  duration: number; // 进度条总时长：关卡越往后越长
  unlockRunner: number; // 从第几秒开始出快怪
  unlockTank: number; // 从第几秒开始出肉盾
  // 词条乘区（默认 1）
  xpMul: number;
  spawnMul: number;
  pickupMul: number;
  moveMul: number;
  waveMul: number;
  cdMul: number;
  // 展示与渲染
  theme: Theme;
  mutations: Mutation[];
  // 八轮：关卡技能分化
  bossKit: BossKit;
  enemyTrait: EnemyTrait | null;
}

export function levelConfig(id: number): LevelConfig {
  const n = Math.max(0, id - 1);
  const mutations = mutationsOf(id);
  const m = mutations.length ? mutations[0]!.mods ?? {} : {};
  return {
    hpMul: (1 + n * 0.35) * (m.hpMul ?? 1),
    speedMul: (1 + n * 0.07) * (m.speedMul ?? 1),
    damageMul: (1 + n * 0.2) * (m.damageMul ?? 1),
    // 五轮：前期刷怪间隔放宽到 0.75s 起步（低于 lv1 飞刀清怪速率），随关卡收紧到 0.12 下限
    spawnInterval: Math.max(0.12, 0.75 - n * 0.02),
    // 六轮：Boss 血与 levelDmgMul 同系数增长（0.35）——玩家输出随关卡放大，Boss 战时长恒定；
    // 基数 32000 按满级玩家输出标定（模拟实测 Boss 战约 25s）
    bossHp: Math.round(32000 * (1 + n * 0.35)),
    killTarget: 420 + n * 90,
    duration: 110 + n * 15, // 第 1 关 110 秒，逐关拉长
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
    enemyTrait: enemyTraitOf(id),
  };
}

/** 常规每波刷怪数：五轮放缓——开局 1 只起，随时间线性加密（乘词条系数），
    前期总量压在 lv1 飞刀清怪速率之下，危机感随等级与怪潮逐渐建立 */
export function spawnBatchSize(time: number, mul = 1): number {
  return Math.round((1 + Math.floor(time / 18)) * mul);
}

/** 怪潮：进度条到这些点突然刷一大波怪（爽感爆点），规模乘词条系数 */
export const WAVE_MARKS = [0.18, 0.36, 0.55, 0.74, 0.9] as const;
export function waveSize(index: number, levelId: number, mul = 1): number {
  const n = Math.max(0, levelId - 1);
  return Math.round((50 + index * 25 + n * 15) * mul);
}

/** 怪物基础属性：五轮配比标定——血量与 lv1 技能伤害对齐（grunt 30 血 ≈ 飞刀两刀） */
export const ENEMY_BASE: Record<EnemyType, {
  hp: number; speed: number; radius: number; damage: number; xp: number; color: string;
}> = {
  grunt: { hp: 30, speed: 60, radius: 11, damage: 9, xp: 1, color: '#ff7b7b' },
  runner: { hp: 22, speed: 105, radius: 9, damage: 8, xp: 1, color: '#ffd166' },
  tank: { hp: 110, speed: 36, radius: 18, damage: 16, xp: 3, color: '#b088f9' },
  boss: { hp: 900, speed: 38, radius: 44, damage: 22, xp: 0, color: '#ff4d6d' },
};
