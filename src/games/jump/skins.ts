// 跳格子 · 皮肤目录（纯数据零依赖，网页/小程序共用）
// 各皮肤的 3D 建模在渲染层 src/scripts/toys/jump-skins.ts，逻辑层只管 id/名字/解锁线

export interface SkinDef {
  /** 皮肤 id（存档持久化用） */
  id: string;
  /** 展示名 */
  name: string;
  /** 卡片角标 emoji */
  emoji: string;
  /** 解锁所需历史最高分（0 = 默认直接可用） */
  unlock: number;
}

/** 按「越可爱越要练」排的解锁阶梯：先给两只萌系保底动力，再逐步发高颜值款 */
export const SKINS: SkinDef[] = [
  { id: 'coal', name: '小黑炭', emoji: '⚫', unlock: 0 },
  { id: 'pengu', name: '企鹅小小', emoji: '🐧', unlock: 10 },
  { id: 'dango', name: '糯米团', emoji: '🍡', unlock: 20 },
  { id: 'chick', name: '充电小鸡', emoji: '🐥', unlock: 30 },
  { id: 'cat', name: '蓝猫喵喵', emoji: '🐱', unlock: 40 },
  { id: 'frog', name: '青蛙呱呱', emoji: '🐸', unlock: 55 },
  { id: 'bot', name: '铁皮机器人', emoji: '🤖', unlock: 70 },
  { id: 'ghost', name: '小幽灵', emoji: '👻', unlock: 90 },
];

export const defaultSkinId = 'coal';

/** 按 id 取皮肤定义（未知 id 回落默认款，存档脏数据兜底） */
export function skinById(id: string): SkinDef {
  return SKINS.find((s) => s.id === id) ?? SKINS[0]!;
}

/** 历史最高分是否达到解锁线 */
export function skinUnlocked(skin: SkinDef, best: number): boolean {
  return best >= skin.unlock;
}
