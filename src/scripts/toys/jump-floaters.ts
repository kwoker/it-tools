// 跳格子 · 主角头顶飘分模块：中心落地 / 彩蛋柱加分在人物头顶升起淡出
// 用 Canvas 画文字 → Sprite（始终面向相机）；对象池复用零 GC 抖动
// 由 jump.astro 渲染层调用：落地时 spawnFloat 记录出生点（主角头顶世界坐标），
// 之后每帧 update 让飘字原地上升淡出（不跟随主角，跳一跳同款定格在落点上空）

import * as THREE from 'three';
import type { TileKind } from '../../games/jump/types';

/** 彩蛋柱飘字色（与柱体讲故事的颜色呼应），普通分白底蓝字 */
const KIND_COLORS: Record<TileKind, { fg: string; bg: string }> = {
  normal: { fg: '#0c4a6e', bg: 'rgba(255, 255, 255, 0.94)' },
  gift: { fg: '#be185d', bg: 'rgba(255, 228, 240, 0.96)' },
  cake: { fg: '#9a3412', bg: 'rgba(255, 240, 220, 0.96)' },
  vinyl: { fg: '#4c1d95', bg: 'rgba(230, 220, 255, 0.96)' },
};

interface Floater {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  life: number; // 0 → 1 播完
  rise: number; // 总上升高度
}

/** 画一张加分文字纹理：圆角药丸底 + 加粗数字（高分屏用 2x 画布保清晰） */
function makeTexture(text: string, fg: string, bg: string): THREE.CanvasTexture {
  const scale = 2;
  const pad = 28 * scale;
  const font = `900 ${52 * scale}px ui-rounded, "PingFang SC", system-ui, sans-serif`;
  const cv = document.createElement('canvas');
  const probe = cv.getContext('2d')!;
  probe.font = font;
  const tw = probe.measureText(text).width;
  cv.width = Math.ceil(tw + pad * 2);
  cv.height = 96 * scale;
  const ctx = cv.getContext('2d')!;
  // 药丸底
  ctx.fillStyle = bg;
  const r = cv.height / 2;
  ctx.beginPath();
  ctx.roundRect(0, 0, cv.width, cv.height, r);
  ctx.fill();
  // 文字
  ctx.font = font;
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cv.width / 2, cv.height / 2 + 2 * scale);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export interface Floaters {
  /** 在 (x, y, z)（主角头顶）升起一个加分飘字；normal 显示 +N，彩蛋柱带 emoji */
  spawn(x: number, y: number, z: number, gain: number, kind: TileKind): void;
  /** 每帧推进（秒） */
  update(dt: number): void;
}

export function createFloaters(scene: THREE.Scene): Floaters {
  const POOL = 12;
  const DURATION = 1.1; // 单个飘字从升起到消失的秒数
  const RISE = 3.2; // 总上升高度（世界单位）
  const floaters: Floater[] = [];
  for (let i = 0; i < POOL; i++) {
    // 初始给一张 1x1 空纹理占位，spawn 时替换；不 transparent 会显示黑底方块
    const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(document.createElement('canvas')), transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.renderOrder = 20; // 盖在场景与光环之上
    scene.add(sprite);
    floaters.push({ sprite, mat, life: 1, rise: RISE });
  }
  let idx = 0;

  function spawn(x: number, y: number, z: number, gain: number, kind: TileKind) {
    const f = floaters[idx++ % floaters.length]!;
    const emoji = kind === 'gift' ? '🎁' : kind === 'cake' ? '🍰' : kind === 'vinyl' ? '🎵' : '';
    const text = `${emoji}${gain > 0 ? '+' : ''}${gain}`;
    f.mat.map?.dispose(); // 释放上一张纹理
    f.mat.map = makeTexture(text, KIND_COLORS[kind]!.fg, KIND_COLORS[kind]!.bg);
    f.mat.opacity = 1;
    f.sprite.position.set(x, y + 1.2, z);
    f.sprite.scale.set(3.2, 1.6, 1);
    f.life = 0;
    f.rise = RISE;
    f.sprite.visible = true;
  }

  function update(dt: number) {
    for (const f of floaters) {
      if (f.life >= 1) continue;
      f.life = Math.min(1, f.life + dt / DURATION);
      const t = f.life;
      // ease-out 上升：出生时窜得快，越升越慢
      f.sprite.position.y += f.rise * (1 - t) * dt * 2.4;
      // 先放大弹出（0.18s）再整体淡出
      const pop = Math.min(1, t / 0.18);
      const popScale = 0.6 + 0.4 * (1 - (1 - pop) ** 2);
      const base = 1;
      f.sprite.scale.set(3.2 * base * popScale, 1.6 * base * popScale, 1);
      f.mat.opacity = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
      if (f.life >= 1) f.sprite.visible = false;
    }
  }

  return { spawn, update };
}
