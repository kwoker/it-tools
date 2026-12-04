// 跳格子 · 全场景柔影模块：跳一跳同款 blob 影——贴地径向渐变圆片
// 场景所有物体（柱子/装饰/彩蛋柱/小人）的影子统一用柔影贴片，整体替代 shadowMap：
// - 边缘天然柔和：径向渐变羽化到全透明，无 PCF 硬边
// - 大小与浓淡随高度变化：越高越大越淡（模拟有限光源的半影扩散），压扁变矮则收缩变浓
// - 方向与光照一致：沿平行光的水平投影方向偏移，偏移量 ∝ 高度
// - 每帧渲染开销净减少：shadowMap 整体关闭（省掉每帧全场景的阴影 pass 重绘），
//   柔影只是一批共享几何/纹理的透明面片，每物体 1 个 draw call
// 纹理/几何模块单例；材质按柔影实例独立（浓淡各自可调），同程序缓存零重编译

import * as THREE from 'three';
import type { Tile } from '../../games/jump/types';

// 平行光相对构图中心的偏移 (+40, +70, +26)（jump-page 的 sun）：水平单位向量与
// 「水平距离/高度」正切——影子朝背光侧偏移。太阳仰角高（水平 47.7/垂直 70），
// 全投影长度 = 高度×0.68 太长会推成大片影；取投影足迹的中心偏移 ≈ 0.31×高度，
// 视觉即「影子贴着物体、微微偏向背光一侧」（用户拍板口径）
// 字段名与坐标轴同名（x/z 各对应世界 x/z），placeShadow 读 LIGHT_XZ.z 写 z——
// 上上轮误写 LIGHT_XZ.y 得 undefined → z=NaN 贴片全出无穷远，真机影子整批消失（渲染回归像素实证）
const LIGHT_XZ = { x: 40 / Math.hypot(40, 26), z: 26 / Math.hypot(40, 26) };
const LIGHT_TAN = Math.hypot(40, 26) / 70 * 0.45; // 投影中心系数：0.68（全投影）×0.45 ≈ 0.31×高度

export const SHADOW_LIFT = 0.04; // 贴地高度：避开地面/装饰垫底斑，防 z-fight

/** 径向渐变圆片：中心浅、快速羽化到全透明（128² 一次性烘焙）。
 * 口径 = 高角度太阳的浅投影：只轻微压暗（材质浓度 × 纹理 alpha 后中心有效浓度 ~0.3），
 * 大片浓影是错的（用户实测「太阳打过来一侧微微有一点影子」）——中心深浓 ≥0.9 的口径作废 */
function bakeTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(20, 28, 40, 0.55)');
  g.addColorStop(0.55, 'rgba(20, 28, 40, 0.38)');
  g.addColorStop(0.8, 'rgba(20, 28, 40, 0.15)');
  g.addColorStop(1, 'rgba(20, 28, 40, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let assets: { tex: THREE.CanvasTexture; geo: THREE.CircleGeometry; proto: THREE.MeshBasicMaterial } | null = null;

function getAssets(): NonNullable<typeof assets> {
  if (!assets) {
    const tex = bakeTexture();
    assets = {
      tex,
      geo: new THREE.CircleGeometry(1, 24), // 半径 1：尺寸由 placeShadow 的 size 参数控制
      proto: new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    };
  }
  return assets;
}

/** 新建一个柔影贴片（几何/纹理共享，材质独立以便各自调浓淡；同程序缓存零重编译）。
 * 拆除时 dispose 材质（如 skinMesh 的先例）——共享纹理与程序缓存不受影响 */
export function makeSoftShadow(opacity: number): THREE.Mesh {
  const { geo, proto } = getAssets();
  const mat = proto.clone();
  mat.opacity = opacity;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1; // 地面/垫底斑之上、柱体与飘字之下
  return mesh;
}

/** 摆放柔影：贴地 + 沿光照方向偏移（∝高度）+ 随高度放大。
 * opacity 与 size 由调用方按物体状态计算（块压缩/落地冲击/小人腾空各自驱动） */
export function placeShadow(mesh: THREE.Mesh, x: number, z: number, groundY: number, h: number, size: number, opacity: number) {
  mesh.position.set(x - LIGHT_XZ.x * h * LIGHT_TAN, groundY + SHADOW_LIFT, z - LIGHT_XZ.z * h * LIGHT_TAN);
  mesh.scale.setScalar(size * (1 + h * 0.055));
  (mesh.material as THREE.MeshBasicMaterial).opacity = opacity;
}

/** 世界系柔影偏移量转到带 rotation.y 的父组本地系：装饰柔影作为装饰组子节点时用，
 * 装饰静态、创建时算一次（offset = 背光侧 ∝ 高度） */
export function shadowOffsetLocal(h: number, rotY: number): { x: number; z: number } {
  const wx = -LIGHT_XZ.x * h * LIGHT_TAN;
  const wz = -LIGHT_XZ.z * h * LIGHT_TAN;
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return { x: cos * wx - sin * wz, z: sin * wx + cos * wz };
}

/** 浓淡随高度：越高越淡（卡通口径，配合「越大越偏」共同表达高度感）。
 * 基准 0.55：乘径向渐变自身 alpha 后中心有效浓度 ~0.3——浅影，可辨但不抢画面 */
export const shadowOpacity = (h: number) => Math.max(0.22, 0.55 - h * 0.04);

// ---------- 小人柔影（每帧跟随，支撑面自适应：脚下有块贴块顶、没有贴地面） ----------
export interface ShadowBlob {
  /** 每帧跟随小人：(px, py, pz) = 小人脚底世界坐标，tiles = 在场块（找脚下支撑面） */
  follow(px: number, py: number, pz: number, tiles: readonly Tile[], dt: number): void;
  /** 死亡炸开隐藏、重开恢复 */
  setVisible(v: boolean): void;
  /** 预热期实绘用（把材质与纹理的首绘摊销挪到开局） */
  mesh: THREE.Mesh;
}

export function createShadowBlob(scene: THREE.Scene): ShadowBlob {
  const mesh = makeSoftShadow(0.6);
  const baseSize = 1.25; // 直径 2.5 世界单位 ≈ 肩宽 2.8 的 0.9 倍：贴脚浅影不放大成片
  scene.add(mesh);
  let groundY = 0; // 平滑后的支撑面高度：块间飞行过渡不跳变

  function follow(px: number, py: number, pz: number, tiles: readonly Tile[], dt: number) {
    // 支撑面高度：小人正下方覆盖块取顶面（同半径圆判定），无覆盖则为地面 0
    let sy = 0;
    for (const t of tiles) {
      const dx = px - t.cx;
      const dz = pz - t.cz;
      if (dx * dx + dz * dz <= t.r * t.r && t.h > sy) sy = t.h;
    }
    // 贴合策略：小人贴着支撑面（站立/落地 ±0.25 内）直接吸附——指数爬升期间影子平面
    // 嵌在块体内部，会被块顶深度遮挡一瞬（用户实测「落地影子闪没」， tall 块更久）；
    // 空中过渡保留指数平滑且升快降慢：升快让影子尽早爬上高块顶不被遮挡，
    // 降慢保留坠落时影子拉伸变淡的过渡感
    if (Math.abs(py - sy) < 0.25) {
      groundY = sy;
    } else {
      const rate = sy > groundY ? 45 : 14;
      groundY += (sy - groundY) * (1 - Math.exp(-dt * rate));
    }
    const h = Math.max(0, py - groundY); // 离支撑面高度
    placeShadow(mesh, px, pz, groundY, h, baseSize, Math.max(0.3, 0.6 - h * 0.045));
  }

  return {
    follow,
    setVisible(v: boolean) { mesh.visible = v; },
    mesh,
  };
}
