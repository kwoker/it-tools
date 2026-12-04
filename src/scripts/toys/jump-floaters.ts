// 跳格子 · 主角头顶飘分模块：落地加分在人物头顶升起淡出
// 用 Canvas 画文字 → Sprite（始终面向相机）；对象池复用
// 性能约定（跳中中心卡屏的教训）：**全部纹理在初始化时预生成**——
// 飘分文本集合有限，运行时零画布操作零纹理上传，
// spawn 只做「换指针 + 设位置」，落地帧绝不碰 Canvas / texImage2D / 强制 reflow
// 颜色约定：白字 + 玫瑰粉描边 + 微投影，与左上角果冻粉大分数同色系（不跟柱子/皮肤走）

import * as THREE from 'three';
import { CONFIG as C } from '../../games/jump/config';

const POOL = 12;
const DURATION = 1.1; // 单个飘字从升起到消失的秒数
const RISE = 3.2; // 总上升高度（世界单位）
/** 出生高度（柱顶上方）：小人世界身高最高约 3.6（建模 2.4×缩放 1.5），加 sprite 半高 0.8 取 4.4 才不擦头 */
const SPAWN_UP = 4.4;

/** 预生成纹理覆盖的全部分值：连击分（2^0..2^centerCap）与彩蛋站桩分的**并集**——
 *  彩蛋分自站桩规则起与连击分永不同帧（站满 bonusStand 秒单独发），不再需要求和枚举；
 *  表从 config 程序化生成，改分值配置不会漂移 */
function gainTable(): number[] {
  const comboGains = Array.from({ length: C.centerCap + 1 }, (_, i) => 2 ** i);
  const bonusGains = Object.values(C.bonusScore).filter((v) => v > 0);
  return [...new Set([...comboGains, ...bonusGains])].sort((a, b) => a - b);
}
const GAINS = gainTable();

interface Floater {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  life: number; // 0 → 1 播完
  rise: number; // 总上升高度
}

/** 画一张加分文字：900 圆体大字，白填充 + 深蓝描边 + 微投影，浅天空/深柱子上都清晰 */
function makeTexture(text: string): THREE.CanvasTexture {
  const scale = 2;
  const font = `900 ${62 * scale}px ui-rounded, "SF Pro Rounded", "PingFang SC", system-ui, sans-serif`;
  const cv = document.createElement('canvas');
  const probe = cv.getContext('2d')!;
  probe.font = font;
  const tw = Math.max(probe.measureText(text).width, 10);
  cv.width = Math.ceil(tw + 24 * scale);
  cv.height = 110 * scale;
  const ctx = cv.getContext('2d')!;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // 微投影托底（不是底框），让白字在任何背景上都有边界——暖玫色淡影，不抢画面
  ctx.shadowColor = 'rgba(190, 24, 93, 0.22)';
  ctx.shadowBlur = 5 * scale;
  ctx.shadowOffsetY = 3 * scale;
  ctx.lineWidth = 10 * scale;
  ctx.strokeStyle = '#e2689e'; // 玫瑰粉描边：白字对比够、与果冻粉大分数同一色系，马卡龙画面里不扎眼
  ctx.strokeText(text, cv.width / 2, cv.height / 2);
  ctx.shadowColor = 'transparent'; // 填充不再投影，描边带影即可
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, cv.width / 2, cv.height / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export interface Floaters {
  /** 在 (x, y, z)（主角头顶上方）升起一个加分飘字（gain 必须在预生成分值表内） */
  spawn(x: number, y: number, z: number, gain: number): void;
  /** 每帧推进（秒） */
  update(dt: number): void;
  /** 上传全部分值纹理，返回用于开局实绘的代表飘字。 */
  prewarm(renderer: THREE.WebGLRenderer): THREE.Sprite;
  /** 预热期把每张分值纹理放进真实绘制各采样一遍（见方法注释）。 */
  prewarmSample(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void;
}

export function createFloaters(scene: THREE.Scene): Floaters {
  // 初始化时一次性预生成全部分值纹理：运行时 spawn 零画布操作
  const textures = new Map<number, THREE.CanvasTexture>();
  for (const gain of GAINS) textures.set(gain, makeTexture(`+${gain}`));

  const floaters: Floater[] = [];
  for (let i = 0; i < POOL; i++) {
    const mat = new THREE.SpriteMaterial({ map: textures.get(1)!, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.renderOrder = 20; // 盖在场景与光环之上
    scene.add(sprite);
    floaters.push({ sprite, mat, life: 1, rise: RISE });
  }
  let idx = 0;

  function spawn(x: number, y: number, z: number, gain: number) {
    const tex = textures.get(gain);
    if (!tex) return; // 超出预生成表（不应发生），静默跳过不卡帧
    const f = floaters[idx++ % floaters.length]!;
    f.mat.map = tex;
    f.mat.opacity = 1;
    // 旧字还没升完时新字出生向上错层——快速连跳时避免新字盖住旧字
    let active = 0;
    for (const o of floaters) if (o.life < 1) active++;
    const lift = Math.min(active, 3) * 1.1;
    f.sprite.position.set(x, y + SPAWN_UP + lift, z);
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

  return {
    spawn,
    update,
    prewarm(renderer: THREE.WebGLRenderer) {
      for (const tex of textures.values()) renderer.initTexture(tex);
      return floaters[0]!.sprite;
    },
    /** 预热期逐纹理真实采样：initTexture 只保证 GL 上传（texImage2D+mipmap），移动端 GPU 驱动
     *  仍会把「首次被绘制采样」的摊销成本（tile 提交/纹理初始化）拖到第一次真正画它的那一帧——
     *  实测即第一次连击「+2」飘字帧的卡顿（预热只画过 +1，而 +1 从不 spawn）。
     *  每张纹理各渲染一帧，池中前两个 sprite 轮换（顺带覆盖不同材质实例的首次绘制）；
     *  预热期被调用两次：32×32 微帧一次 + 恢复真实尺寸一次——
     *  驱动按「纹理×缓冲尺寸」摊销首采样，只画小缓冲会漏到首连击帧（二十一轮实证） */
    prewarmSample(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
      const entries = floaters.slice(0, 2);
      const keep = entries.map((f) => ({ visible: f.sprite.visible, culled: f.sprite.frustumCulled }));
      for (const f of entries) {
        f.sprite.visible = true;
        f.sprite.frustumCulled = false;
      }
      let i = 0;
      for (const tex of textures.values()) {
        entries[i++ % entries.length]!.mat.map = tex;
        renderer.render(scene, camera);
      }
      entries.forEach((f, j) => {
        f.sprite.visible = keep[j]!.visible;
        f.sprite.frustumCulled = keep[j]!.culled;
      });
    },
  };
}
