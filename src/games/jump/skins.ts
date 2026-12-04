// 跳格子 · 皮肤目录（纯数据零依赖，网页/小程序共用）
// 各皮肤的 3D 建模在渲染层 src/scripts/toys/jump-skins.ts，逻辑层只管 id/名字
// 解锁限制已整体移除（用户拍板：多少分都可以用）——unlock 字段保留为 0 兜底兼容存档与旧调用

export interface SkinDef {
  /** 皮肤 id（存档持久化用） */
  id: string;
  /** 展示名 */
  name: string;
  /** 卡片角标 emoji */
  emoji: string;
  /** 解锁所需历史最高分（已废弃限制，恒 0；字段保留兜底兼容） */
  unlock: number;
}

/** 二十款分四组（每组五款、组内按可爱度排）：萌兽组 → 果蔬组 → 糖果组 → 幻想组 */
export const SKINS: SkinDef[] = [
  // —— 萌兽组：经典动物系，颜色一眼可辨 ——
  { id: 'coal', name: '小黑炭', emoji: '⚫', unlock: 0 },
  { id: 'pengu', name: '企鹅小小', emoji: '🐧', unlock: 0 },
  { id: 'dango', name: '糯米团', emoji: '🍡', unlock: 0 },
  { id: 'chick', name: '小红鸡', emoji: '🐥', unlock: 0 },
  { id: 'piggy', name: '猪猪粉团', emoji: '🐷', unlock: 0 },
  { id: 'cat', name: '蓝猫喵喵', emoji: '🐱', unlock: 0 },
  { id: 'bunny', name: '玉兔团子', emoji: '🐰', unlock: 0 },
  // —— 果蔬组：食物配色天然鲜艳 ——
  { id: 'frog', name: '青蛙呱呱', emoji: '🐸', unlock: 0 },
  { id: 'pumpkin', name: '南瓜小子', emoji: '🎃', unlock: 0 },
  { id: 'berry', name: '蓝莓宝宝', emoji: '🫐', unlock: 0 },
  { id: 'lemon', name: '柠檬精', emoji: '🍋', unlock: 0 },
  { id: 'bot', name: '铁皮机器人', emoji: '🤖', unlock: 0 },
  { id: 'ghost', name: '小幽灵', emoji: '👻', unlock: 0 },
  // —— 糖果组：甜点/糖果拟人 ——
  { id: 'candy', name: '糖果粒粒', emoji: '🍬', unlock: 0 },
  { id: 'peach', name: '蜜桃团团', emoji: '🍑', unlock: 0 },
  { id: 'melony', name: '西瓜小方', emoji: '🍉', unlock: 0 },
  { id: 'panda', name: '熊猫竹竹', emoji: '🐼', unlock: 0 },
  // —— 幻想组：星空/魔法系收尾 ——
  { id: 'star', name: '星星闪闪', emoji: '⭐', unlock: 0 },
  { id: 'wizard', name: '小魔法师', emoji: '🧙', unlock: 0 },
  { id: 'fox', name: '火焰狐狸', emoji: '🦊', unlock: 0 },
  { id: 'dragon', name: '小龙咩咩', emoji: '🐉', unlock: 0 },
];

export const defaultSkinId = 'coal';

/** 按 id 取皮肤定义（未知 id 回落默认款，存档脏数据兜底） */
export function skinById(id: string): SkinDef {
  return SKINS.find((s) => s.id === id) ?? SKINS[0]!;
}

/** 历史最高分是否达到解锁线（限制已移除，恒可用） */
export function skinUnlocked(skin: SkinDef, best: number): boolean {
  return best >= skin.unlock;
}
