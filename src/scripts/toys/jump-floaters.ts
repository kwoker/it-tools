// 跳格子 · 主角头顶飘分模块：中心落地 / 彩蛋柱加分在人物头顶升起淡出
// 用 Canvas 画文字 → Sprite（始终面向相机）；对象池复用，纹理按「文本+颜色」缓存
// （落地瞬间不再逐次创建纹理上传 GPU——这是之前跳中中心时画面卡一下的元凶）
// 颜色约定：飘字颜色 = 柱子本色加深一档（同色相但更明显），无底框无投影，
// 由 jump.astro 渲染层调用：落地时 spawn 记录出生点（主角头顶上方世界坐标），
// 之后每帧 update 让飘字原地上升淡出（不跟随主角，跳一跳同款定格在落点上空）

import * as THREE from 'three';

const POOL = 12;
const DURATION = 1.1; // 单个飘字从升起到消失的秒数
const RISE = 3.2; // 总上升高度（世界单位）
/** 出生高度（柱顶上方）：小人世界身高最高约 3.6（建模 2.4×缩放 1.5），加 sprite 半高 0.8 取 4.4 才不擦头 */
const SPAWN_UP = 4.4;

interface Floater {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  life: number; // 0 → 1 播完
  rise: number; // 总上升高度
}

/** 纹理缓存：飘分文本集合有限（+1/+2/+4…×12 调色板色），命中直接复用零上传 */
const texCache = new Map<string, THREE.CanvasTexture>();

/** 画一张加分文字纹理：无底框无投影，加粗大数字（2x 画布保清晰） */
function makeTexture(text: string, color: string): THREE.CanvasTexture {
  const scale = 2;
  const font = `900 ${60 * scale}px ui-rounded, "PingFang SC", system-ui, sans-serif`;
  const cv = document.createElement('canvas');
  const probe = cv.getContext('2d')!;
  probe.font = font;
  const tw = Math.max(probe.measureText(text).width, 10);
  cv.width = Math.ceil(tw + 16 * scale);
  cv.height = 104 * scale;
  const ctx = cv.getContext('2d')!;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, cv.width / 2, cv.height / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function getTexture(text: string, color: string): THREE.CanvasTexture {
  const key = `${text}|${color}`;
  let tex = texCache.get(key);
  if (!tex) {
    tex = makeTexture(text, color);
    texCache.set(key, tex);
  }
  return tex;
}

export interface Floaters {
  /** 在 (x, y, z)（主角头顶上方）升起一个加分飘字；color 为柱子本色（number 色值），自动加深一档 */
  spawn(x: number, y: number, z: number, gain: number, color: number): void;
  /** 每帧推进（秒） */
  update(dt: number): void;
}

export function createFloaters(scene: THREE.Scene): Floaters {
  const floaters: Floater[] = [];
  for (let i = 0; i < POOL; i++) {
    // 初始给一张 1x1 空纹理占位，spawn 时指向缓存纹理；不 transparent 会显示黑底方块
    const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(document.createElement('canvas')), transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.renderOrder = 20; // 盖在场景与光环之上
    scene.add(sprite);
    floaters.push({ sprite, mat, life: 1, rise: RISE });
  }
  let idx = 0;

  function spawn(x: number, y: number, z: number, gain: number, color: number) {
    const f = floaters[idx++ % floaters.length]!;
    const text = `+${gain}`;
    // 柱子本色加深一档（S 提到 0.75 / L 压到 0.42）：同色相但比柱子明显，浅色天空下也清晰
    const c = new THREE.Color(color);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    c.setHSL(hsl.h, 0.75, 0.42);
    f.mat.map = getTexture(text, `#${c.getHexString()}`);
    f.mat.opacity = 1;
    f.sprite.position.set(x, y + SPAWN_UP, z);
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
