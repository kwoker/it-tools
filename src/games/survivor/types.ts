// 割草幸存者 · 纯逻辑层类型定义（零 DOM/BOM 依赖，网页与小程序共用）
// 实体用可变对象原地推进，避免每帧复制几百个实体造成 GC 压力

import type { Rng } from './rng';

/** KeyValue 存储接口：网页传 localStorage 适配器，小程序传 wx 适配器 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** 技能标识（七轮扩到 12 个：新增激光束、圣光新星、剧毒沼泽、地雷阵） */
export type SkillId = 'blade' | 'orbit' | 'chain' | 'blast' | 'frost' | 'vamp' | 'boomerang' | 'tornado' | 'magnet' | 'laser' | 'nova' | 'poison' | 'mine';

/** 怪物类型 */
export type EnemyType = 'grunt' | 'runner' | 'tank' | 'boss';

/** 障碍物：大地图固定布局，作为走位掩体与方位参照；种类随关卡主题变化 */
export interface Obstacle {
  x: number; y: number;
  radius: number;
  kind: 'rock' | 'crystal' | 'lava' | 'ice' | 'stump' | 'ruin' | 'void'; // 五轮：主题化障碍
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
  skills: Record<SkillId, number>; // 各技能等级，0 表示未拥有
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
  flash: number; // 受击闪白剩余时间，兼作光球命中的独立冷却
  slow: number; // 冰冻减速剩余时间
  attackCd: number; // Boss 环形弹幕冷却
  phase: number; // Boss 阶段（1 / 2）
  orbit: number; // 绕障碍/玩家时的摆动相位（让怪群不重叠成一条线）
  // 八轮：关卡技能分化的行动计时（可选字段，普通怪/手搓实体可缺省）
  dashT?: number; // 冲刺剩余时间（runner 突进特性 / Boss 冲撞共用）
  dashCd?: number; // 下次冲刺倒计时
  chargeT?: number; // Boss 冲撞剩余时间：前段蓄力停顿、后段冲刺
  chargeCd?: number; // Boss 下次冲撞倒计时
  aimCd?: number; // Boss 瞄准弹幕冷却
  summonCd?: number; // Boss 召唤冷却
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
  // 回旋镖专用：飞出后折返，往返都能命中
  returning?: boolean;
  age?: number;
  maxAge?: number;
  angle?: number;
  blastRadius?: number; // 地雷专用：踩中引爆的伤害半径
}

/** 龙卷风：持续吸附并伤害范围内怪群；毒沼（poison）复用同一实体，区别是定点不吸附 */
export interface Tornado {
  x: number; y: number;
  life: number; maxLife: number;
  radius: number;
  damage: number;
  tick: number; // 伤害计时
  angle: number; // 旋转相位（渲染用）
  targetId: number; // 跟随的目标怪 id（0 表示定点不动，毒沼用）
  kind?: 'poison'; // 七轮：毒沼与龙卷风共用实体，渲染/逻辑按此分支
}

/** 经验球：落地永久保留（有全局上限），进入拾取圈后飞向玩家 */
export interface Orb {
  x: number; y: number;
  vx: number; vy: number; // 掉落时向外弹开的初速度
  value: number;
  life: number;
  age: number; // 存在时长：落地动画用
  landed: boolean; // 是否已停止弹开、静止待捡
  pulling: boolean; // 进入拾取圈，正带拖尾飞向玩家（动画状态）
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

/** 升级选项 */
export interface UpgradeOption {
  skill: SkillId;
  name: string;
  icon: string;
  level: number; // 选择后达到的等级
  desc: string;
  color: string;
}

/** 帧事件：逻辑层产出，渲染层消费，用于播放特效与音效 */
export type GameEvent =
  | { type: 'hit'; x: number; y: number; damage: number; color: string }
  | { type: 'kill'; x: number; y: number; enemyType: EnemyType; color: string }
  | { type: 'pickup'; x: number; y: number; value: number }
  | { type: 'levelup'; level: number }
  | { type: 'shoot'; skill: SkillId }
  | { type: 'blast'; x: number; y: number; radius: number; color?: string } // color：毒沼/地雷爆炸自定义圈色，缺省橙
  | { type: 'chain'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'laserBeam'; x1: number; y1: number; x2: number; y2: number; color: string } // 八轮：激光改瞬发光束
  | { type: 'hurt'; x: number; y: number; damage: number }
  | { type: 'bossSpawn'; x: number; y: number }
  | { type: 'bossHit'; x: number; y: number }
  | { type: 'bossSummon'; x: number; y: number; count: number } // 八轮：Boss 召唤（测试断言用，渲染可不消费）
  | { type: 'victory' }
  | { type: 'gameOver' }
  | { type: 'evolve'; skill: SkillId }
  | { type: 'tornado'; x: number; y: number }
  | { type: 'wave'; count: number; progress: number }; // 怪潮：进度条到点突然刷一大波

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
  particles: Particle[];
  texts: FloatText[];
  tornadoes: Tornado[];
  obstacles: Obstacle[];
  events: GameEvent[];
  rng: Rng;
  spawnTimer: number;
  kills: number;
  killTarget: number; // 保留用于结算展示；Boss 改由进度条触发
  duration: number; // 本关进度条总时长（秒），随关卡增长
  progress: number; // 0~1 关卡进度：走满出 Boss
  waveIndex: number; // 已触发的怪潮序号
  combo: number;
  comboTimer: number;
  maxCombo: number;
  bossSpawned: boolean;
  bossDead: boolean;
  victory: boolean;
  gameOver: boolean;
  upgrades: UpgradeOption[]; // 非空时游戏暂停，等待玩家选卡
  pendingLevels: number; // 连升多级时排队等待的升级次数
  cardCd: number; // 六轮：弹卡冷却（战斗时间），连升多级时逐张弹、不连环打断
  nextId: number;
  shake: number; // 屏幕震动强度
  worldW: number;
  worldH: number;
}
