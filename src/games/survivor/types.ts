// 割草幸存者 · 纯逻辑层类型定义（零 DOM/BOM 依赖，网页与小程序共用）
// 实体用可变对象原地推进，避免每帧复制几百个实体造成 GC 压力
// 九轮重构：3 级制技能（冰冻/吸血/磁力移出，新增 3 被动）、虫群与精英怪、
//           道具与魂晶、时间缩放（顿帧/演出）、词条轮换

import type { Rng } from './rng';

/** KeyValue 存储接口：网页传 localStorage 适配器，小程序传 wx 适配器 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** 技能标识：9 个攻击技 + 3 个被动（九轮 3 级制重构；blade 是基础武器不进卡池） */
export type SkillId =
  | 'blade' | 'orbit' | 'chain' | 'blast' | 'boomerang' | 'tornado'
  | 'laser' | 'nova' | 'poison' | 'mine'
  | 'boots' | 'wall' | 'focus';

/** 被动技能（不主动出手，只改数值） */
export type PassiveSkillId = 'boots' | 'wall' | 'focus';

/** 怪物类型：swarm 虫群（铺屏弱怪）、elite 精英（掉道具）为九轮新增 */
export type EnemyType = 'swarm' | 'grunt' | 'runner' | 'tank' | 'elite' | 'boss';

/** 障碍物：大地图固定布局，作为走位掩体与方位参照；种类随关卡主题变化 */
export interface Obstacle {
  x: number; y: number;
  radius: number;
  kind: 'rock' | 'crystal' | 'lava' | 'ice' | 'stump' | 'ruin' | 'void';
}

/** 玩家 */
export interface Player {
  x: number; y: number;
  vx: number; vy: number;
  hp: number; maxHp: number;
  level: number;
  xp: number;
  xpNext: number;
  radius: number;
  speed: number;
  invuln: number; // 受伤后的无敌时间（秒）
  slowT: number; // 被减速剩余时间（冰缓特性）
  skills: Record<SkillId, number>; // 各技能/被动等级，0 表示未拥有
  orbitAngle: number; // 环绕光球的角度
  cooldowns: Record<string, number>; // 技能冷却计时
}

/** 怪物 */
export interface Enemy {
  id: number;
  type: EnemyType;
  x: number; y: number;
  vx: number; vy: number;
  knockX: number; knockY: number; // 击退速度，逐帧衰减
  hp: number; maxHp: number;
  radius: number;
  speed: number;
  damage: number;
  xp: number;
  flash: number; // 受击闪白剩余时间
  orbitCd: number; // 环绕光球的独立命中冷却（修复：不再复用 flash，避免被其它技能命中挤掉判定）
  slow: number; // 减速剩余时间（毒沼 L2 / 冰缓特性）
  stun: number; // 定身剩余时间（闪电链 L3）
  attackCd: number; // Boss 环形弹幕冷却
  phase: number; // Boss 阶段（1 / 2）
  orbit: number; // 绕行摆动相位（让怪群不重叠成一条线）
  // Boss 与特性的行动计时（可选字段，普通怪可缺省）
  dashT?: number; // 冲刺剩余时间（runner 突进特性 / Boss 冲撞共用）
  dashCd?: number;
  chargeT?: number; // Boss 冲撞剩余时间：前段蓄力停顿、后段冲刺
  chargeCd?: number;
  aimCd?: number; // Boss 瞄准弹幕冷却
  summonCd?: number;
  ultT?: number; // Boss 大招倒计时（第 3 关起）
  ultKind?: 'bomb' | 'bolt' | 'sweep'; // 本局大招种类（随关卡轮换）
  ultX?: number; ultY?: number; // 大招预警落点
  rageT?: number; // Boss 软狂暴计时（每 15 秒加压一层）
  rage?: number; // 软狂暴层数（血条展示）
  shieldT?: number; // 护盾特性：周期性免伤剩余
  boomT?: number; // 自爆特性：引信倒计时
  shootCd?: number; // 远程特性：发射冷却
  aimDir?: number; // 蓄力冲撞方向（预警线渲染用）
  // 飘字合并：0.12s 内同一目标伤害并成一个数字
  textAcc?: number;
  textT?: number;
  textCrit?: boolean; // 合并窗口内出现过暴击
  textColor?: string; // 合并飘字颜色（取最后一击）
}

/** 延迟爆炸队列：爆炸光圈 L2/L3 的多圈依次炸（间隔 0.25s） */
export interface DelayedBlast {
  x: number; y: number;
  radius: number;
  dmg: number;
  delay: number;
  knockMul: number; // 击退倍率（L3 翻倍）
  color: string;
}

/** 子弹：飞刀/回旋镖/Boss 弹幕共用 */
export interface Bullet {
  id: number;
  x: number; y: number;
  vx: number; vy: number;
  radius: number;
  damage: number;
  life: number;
  pierce: number; // 剩余穿透次数
  skill: SkillId | 'boss';
  hitIds: number[]; // 已命中的怪物 id，防穿透子弹重复伤害
  // 回旋镖 / 圣光新星 L3：飞出后折返，往返都能命中
  returning?: boolean;
  age?: number;
  maxAge?: number;
  angle?: number;
  blastRadius?: number; // 地雷专用：踩中引爆的伤害半径
}

/** 经验球：落地永久保留（有全局上限），进入拾取圈后飞向玩家；满构筑后变成魂晶 */
export interface Orb {
  x: number; y: number;
  vx: number; vy: number; // 掉落时向外弹开的初速度
  value: number;
  age: number; // 存在时长：落地动画用
  landed: boolean; // 是否已停止弹开、静止待捡
  pulling: boolean; // 进入拾取圈，正带拖尾飞向玩家（动画状态）
}

/** 关卡道具：精英怪死亡必掉一种，玩家碰触生效 */
export interface Pickup {
  id: number;
  kind: 'heal' | 'magnet' | 'bomb';
  x: number; y: number;
  age: number;
}

/** 龙卷风：跟随怪群伤害并（L2 起）吸附；毒沼（poison）复用同一实体，定点不吸附 */
export interface Tornado {
  x: number; y: number;
  life: number; maxLife: number;
  radius: number;
  damage: number;
  tick: number; // 伤害计时
  angle: number; // 旋转相位（渲染用）
  targetId: number; // 跟随的目标怪 id（0 表示定点不动，毒沼用）
  pull: boolean; // L2 起吸附怪群
  slow: number; // 毒沼 L2 起附带减速（0 表示无）
  kind?: 'poison'; // 毒沼与龙卷风共用实体，渲染/逻辑按此分支
}

/** 粒子：渲染层据此绘制爆炸与火花 */
export interface Particle {
  x: number; y: number;
  vx: number; vy: number;
  life: number; maxLife: number;
  size: number;
  color: string;
  trail?: boolean; // 拖尾粒子（回旋镖/龙卷风用）
}

/** 飘字 */
export interface FloatText {
  x: number; y: number;
  text: string;
  life: number; maxLife: number;
  color: string;
  size: number;
}

/** 升级选项：卡面展示「LV.a → b」与本级增量 delta */
export interface UpgradeOption {
  skill: SkillId;
  name: string;
  icon: string;
  level: number; // 选择后达到的等级
  desc: string;
  delta: string; // 本卡带来的可见变化（如「5 球 → 8 球」）
  isNew: boolean; // 新技能标「新」
  color: string;
}

/** 帧事件：逻辑层产出，渲染层消费，用于播放特效与音效 */
export type GameEvent =
  | { type: 'hit'; x: number; y: number; damage: number; color: string; crit?: boolean }
  | { type: 'kill'; x: number; y: number; enemyType: EnemyType; color: string }
  | { type: 'pickup'; x: number; y: number; value: number; soul?: boolean }
  | { type: 'levelup'; level: number } // 每次升级都发（音高随等级爬升）
  | { type: 'cardOpen' } // 弹卡时刻（与逐级 levelup 解耦）
  | { type: 'autoUpgrade'; skill: SkillId } // 只剩 1 个选项时不弹卡，自动升级
  | { type: 'shoot'; skill: SkillId }
  | { type: 'blast'; x: number; y: number; radius: number; color?: string }
  | { type: 'chain'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'laserBeam'; x1: number; y1: number; x2: number; y2: number; color: string }
  | { type: 'hurt'; x: number; y: number; damage: number; dirX?: number; dirY?: number }
  | { type: 'bossSpawn'; x: number; y: number }
  | { type: 'bossHit'; x: number; y: number }
  | { type: 'bossSummon'; x: number; y: number; count: number }
  | { type: 'ultWarn'; x: number; y: number; radius: number; kind: 'bomb' | 'bolt' | 'sweep'; delay: number }
  | { type: 'ultFire'; x: number; y: number; radius: number; kind: 'bomb' | 'bolt' | 'sweep'; damage: number }
  | { type: 'pickupProp'; kind: 'heal' | 'magnet' | 'bomb' }
  | { type: 'soulWave' } // 魂晶冲击波（满构筑后每拾取 60 个魂晶释放一次）
  | { type: 'victory' }
  | { type: 'gameOver' }
  | { type: 'settle' } // 结算演出结束，渲染层此刻才弹结算层
  | { type: 'evolve'; skill: SkillId }
  | { type: 'tornado'; x: number; y: number }
  | { type: 'wave'; count: number; dir: WaveDir }; // 怪潮：到刻度从一侧涌来一大波

export type WaveDir = 'left' | 'right' | 'top' | 'bottom';

/** 玩家输入 */
export interface Input {
  dx: number; // -1 ~ 1
  dy: number;
}

/** 游戏状态（可变对象，逻辑层原地推进） */
export interface GameState {
  levelId: number;
  time: number;
  player: Player;
  enemies: Enemy[];
  bullets: Bullet[];
  orbs: Orb[];
  pickups: Pickup[];
  particles: Particle[];
  texts: FloatText[];
  tornadoes: Tornado[];
  obstacles: Obstacle[];
  events: GameEvent[];
  blastQueue: DelayedBlast[]; // 依次引爆的延迟爆炸（爆炸光圈 L2/L3）
  rng: Rng;
  spawnTimer: number; // 动态补怪计时（每 0.25s 检查一次目标在场数）
  kills: number;
  duration: number; // 本关进度条总时长（秒），随关卡增长
  progress: number; // 0~1 关卡进度：走满出 Boss
  waveIndex: number; // 已触发的怪潮序号
  waveQueue: number; // 怪潮分批进场：剩余待刷只数
  waveRate: number; // 怪潮进场速率（只/秒）
  waveAcc: number; // 怪潮进场的小数累加器（不足 1 只的余量跨帧保留）
  waveDir: WaveDir; // 当前怪潮来向
  eliteIndex: number; // 已登场的精英序号
  combo: number;
  comboTimer: number;
  maxCombo: number;
  bossSpawned: boolean;
  bossDead: boolean;
  victory: boolean;
  gameOver: boolean;
  upgrades: UpgradeOption[]; // 非空时游戏暂停，等待玩家选卡
  pendingLevels: number; // 连升多级时排队等待的弹卡次数
  cardCd: number; // 两次弹卡的最小间隔（战斗时间）
  cardsTaken: number; // 本局已选卡张数（第 12 张选完触发满构筑进化）
  evolved: boolean; // 满构筑进化：全技能伤害 ×1.15，经验球变魂晶
  soulCount: number; // 魂晶拾取计数（每 60 个释放一次冲击波）
  magnetT: number; // 磁铁道具剩余时间（全屏吸附经验球）
  nextId: number;
  shake: number; // 屏幕震动强度
  // 时间缩放：乘在 dt 上，不 return、不吞时间轴（修复四轮顿帧整帧 return 的缺陷）
  timeScale: number;
  slowT: number; // 慢放剩余时间（顿帧/阶段转换）
  slowCd: number; // 顿帧冷却（避免连续触发）
  endingT: number; // 结局演出剩余时间，归零后发 settle 事件
  worldW: number;
  worldH: number;
}
