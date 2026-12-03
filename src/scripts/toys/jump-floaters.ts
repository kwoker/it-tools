// 跳格子 · 主角头顶飘分模块：中心落地 / 彩蛋柱加分在人物头顶升起淡出
// 用 Canvas 画文字 → Sprite（始终面向相机）；对象池复用零 GC 抖动
// 颜色约定：飘字颜色 = 小人皮肤主色（提亮一档保证在浅色天空下可读），无底框，
// 由 jump.astro 渲染层调用：落地时 spawn 记录出生点（主角头顶世界坐标），
// 之后每帧 update 让飘字原地上升淡出（不跟随主角，跳一跳同款定格在落点上空）

import * as THREE from 'three';
import type { TileKind } from '../../games/jump/types';

/** 彩蛋柱飘字带 emoji（颜色仍跟皮肤主色），普通分纯数字 */
const KIND_EMOJI: Record<TileKind, string> = {
  normal: '',
  gift: '🎁',
  cake: '🍰',
  honey: '🍯',
  vinyl: '🎵',
};

interface Floater {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  life: number; // 0 → 1 播完
  rise: number; // 总上升高度
}

/** 画一张加分文字纹理：无底框，皮肤主色加粗文字 + 同色系细描边保证可读（2x 画布保清晰） */
function makeTexture(text: string, color: string): THREE.CanvasTexture {
  const scale = 2;
  const font = `900 ${56 * scale}px ui-rounded, "PingFang SC", system-ui, sans-serif`;
  const cv = document.createElement('canvas');
  const probe = cv.getContext('2d')!;
  probe.font = font;
  probe.lineWidth = 7 * scale;
  probe.strokeStyle = color;
  probe.strokeText(text, 0, 0); // 只为测含描边的宽度
  const tw = Math.max(probe.measureText(text).width, 10);
  cv.width = Math.ceil(tw + 20 * scale);
  cv.height = 100 * scale;
  const ctx = cv.getContext('2d')!;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 淡淡的同色投影托底（不是底框，只是让文字在任何背景上都不糊）
  ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
  ctx.shadowBlur = 6 * scale;
  ctx.shadowOffsetY = 2 * scale;
  ctx.lineWidth = 8 * scale;
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.35;
  ctx.strokeText(text, cv.width / 2, cv.height / 2 + 2 * scale); // 同色细描边增厚度
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.fillText(text, cv.width / 2, cv.height / 2 + 2 * scale);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export interface Floaters {
  /** 在 (x, y, z)（主角头顶）升起一个加分飘字；color 为皮肤主色（number 色值） */
  spawn(x: number, y: number, z: number, gain: number, kind: TileKind, color: number): void;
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

  function spawn(x: number, y: number, z: number, gain: number, kind: TileKind, color: number) {
    const f = floaters[idx++ % floaters.length]!;
    const text = `${KIND_EMOJI[kind]}+${gain}`;
    // 皮肤主色提亮一档（L 拉到 ≥0.55）：深色皮肤（小黑炭）的飘字也看得清
    const c = new THREE.Color(color);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    c.setHSL(hsl.h, Math.max(hsl.s, 0.55), Math.max(hsl.l, 0.55));
    f.mat.map?.dispose(); // 释放上一张纹理
    f.mat.map = makeTexture(text, `#${c.getHexString()}`);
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
      f.sprite.scale.set(3.2 * popScale, 1.6 * popScale, 1);
      f.mat.opacity = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
      if (f.life >= 1) f.sprite.visible = false;
    }
  }

  return { spawn, update };
}
