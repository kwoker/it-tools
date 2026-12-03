// 跳格子 · 视觉资产模块：块体造型（含彩蛋柱）、路旁装饰、云与远山氛围
// 只被 src/pages/toys/jump.astro 渲染层引用；几何全部模块级共享（不随块销毁），
// 块体材质逐块新建（随块 dispose），装饰/环境材质全局共享（移除时只摘不 dispose）

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Tile } from '../../games/jump/types';

// ---------- 调色板：固定马卡龙色相取色，比纯随机耐看 ----------
const PALETTE = [0.58, 0.08, 0.13, 0.46, 0.83, 0.02, 0.63, 0.36, 0.92, 0.53, 0.72, 0.3];

function pickHue(hue: number): number {
  return PALETTE[Math.floor(hue * PALETTE.length) % PALETTE.length]!;
}

function stdMat(h: number, s: number, l: number, roughness = 0.85): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(h, s, l), roughness });
}

// ---------- 共享几何 ----------
const roundedBoxGeo = new RoundedBoxGeometry(1, 1, 1, 3, 0.18);
roundedBoxGeo.translate(0, 0.5, 0); // 原点挪到底面：压缩时向地面沉
const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 48); // 半径 0.5：与 1×1 方块同口径
cylGeo.translate(0, 0.5, 0);
const boxGeo = new THREE.BoxGeometry(1, 1, 1); // 居中：丝带/花茎/唱臂等小件定位用
const sphereGeo = new THREE.SphereGeometry(0.5, 16, 12);
const coneGeo = new THREE.ConeGeometry(0.5, 1, 10);
coneGeo.translate(0, 0.5, 0);
const circleGeo = new THREE.CircleGeometry(0.5, 20);
circleGeo.rotateX(-Math.PI / 2);
const rockGeo = new THREE.DodecahedronGeometry(0.5, 0);

/** 给组内所有网格开投影（落地面与装饰件都要接光） */
function withShadows(g: THREE.Object3D): THREE.Group {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

// ---------- 块体 ----------

/** 普通柱：六面/三段材质（顶亮、侧中、底深），hue 走固定调色板 */
export function makeBlockMesh(t: Tile): THREE.Object3D {
  if (t.kind === 'gift') return withShadows(makeGift());
  if (t.kind === 'cake') return withShadows(makeCake());
  if (t.kind === 'vinyl') return withShadows(makeVinyl());
  const h = pickHue(t.hue);
  if (t.shape === 'cyl') {
    return withShadows(new THREE.Mesh(cylGeo, [
      stdMat(h, 0.34, 0.68), // 侧面
      stdMat(h, 0.3, 0.8), // 顶面
      stdMat(h, 0.36, 0.58), // 底面
    ]));
  }
  return withShadows(new THREE.Mesh(roundedBoxGeo, [
    stdMat(h, 0.34, 0.66),
    stdMat(h, 0.34, 0.66),
    stdMat(h, 0.3, 0.79), // +y 顶面
    stdMat(h, 0.36, 0.56), // -y 底面
    stdMat(h, 0.34, 0.66),
    stdMat(h, 0.34, 0.66),
  ]));
}

// ---------- 彩蛋柱（完整柱体当落地面 + 顶部装饰讲故事） ----------

/** 🎁 礼盒柱：粉盒白丝带打蝴蝶结 */
function makeGift(): THREE.Group {
  const g = new THREE.Group();
  const side = stdMat(0.985, 0.52, 0.7);
  const body = new THREE.Mesh(roundedBoxGeo, [
    side, side, stdMat(0.985, 0.48, 0.8), side, side, side,
  ]);
  const rib = stdMat(0.1, 0.3, 0.94, 0.6);
  const ribA = new THREE.Mesh(boxGeo, rib);
  ribA.scale.set(1.05, 0.09, 0.17);
  ribA.position.y = 1.045;
  const ribB = new THREE.Mesh(boxGeo, rib);
  ribB.scale.set(0.17, 0.09, 1.05);
  ribB.position.y = 1.045;
  const bow = stdMat(0.11, 0.8, 0.66, 0.6);
  const knot = new THREE.Mesh(sphereGeo, bow);
  knot.scale.set(0.17, 0.12, 0.17);
  knot.position.y = 1.12;
  const loopL = new THREE.Mesh(sphereGeo, bow);
  loopL.scale.set(0.16, 0.09, 0.09);
  loopL.position.set(-0.11, 1.11, 0);
  loopL.rotation.z = 0.5;
  const loopR = new THREE.Mesh(sphereGeo, bow);
  loopR.scale.set(0.16, 0.09, 0.09);
  loopR.position.set(0.11, 1.11, 0);
  loopR.rotation.z = -0.5;
  g.add(body, ribA, ribB, knot, loopL, loopR);
  return g;
}

/** 🍰 蛋糕柱：奶油胚 + 溢出的糖霜圈 + 顶上樱桃（樱桃就是中心点提示） */
function makeCake(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(cylGeo, stdMat(0.08, 0.45, 0.9));
  const frost = new THREE.Mesh(cylGeo, stdMat(0.93, 0.62, 0.8));
  frost.scale.set(1.06, 0.16, 1.06);
  frost.position.y = 0.88;
  const stem = new THREE.Mesh(boxGeo, stdMat(0.29, 0.45, 0.45));
  stem.scale.set(0.03, 0.1, 0.03);
  stem.position.y = 1.05;
  const cherry = new THREE.Mesh(sphereGeo, stdMat(0.975, 0.62, 0.56));
  cherry.scale.setScalar(0.13);
  cherry.position.y = 1.13;
  g.add(body, frost, stem, cherry);
  return g;
}

/** 🎵 唱片机柱：黑胶盘 + 彩标（彩标就是中心点提示）+ 唱臂 */
function makeVinyl(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(cylGeo, stdMat(0.63, 0.14, 0.3, 0.5));
  const label = new THREE.Mesh(cylGeo, stdMat(0.11, 0.72, 0.62));
  label.scale.set(0.6, 0.04, 0.6);
  label.position.y = 1.0;
  const dot = new THREE.Mesh(cylGeo, stdMat(0, 0, 0.95));
  dot.scale.set(0.08, 0.05, 0.08);
  dot.position.y = 1.02;
  const armMat = stdMat(0.62, 0.12, 0.4, 0.5);
  const arm = new THREE.Mesh(boxGeo, armMat);
  arm.scale.set(0.06, 0.04, 0.42);
  arm.position.set(0.34, 1.04, -0.28);
  arm.rotation.y = -0.5;
  const pivot = new THREE.Mesh(cylGeo, armMat);
  pivot.scale.set(0.1, 0.08, 0.1);
  pivot.position.set(0.42, 1.02, -0.44);
  g.add(body, label, dot, arm, pivot);
  return g;
}

// ---------- 路旁装饰（确定性：块坐标哈希做种子，独立于引擎随机流） ----------

const trunkMat = stdMat(0.07, 0.35, 0.5);
const leafMats = [stdMat(0.36, 0.4, 0.62), stdMat(0.29, 0.42, 0.55), stdMat(0.44, 0.4, 0.66)];
const rockMat = stdMat(0.1, 0.08, 0.72);
const petalPink = stdMat(0.93, 0.55, 0.75);
const petalYellow = stdMat(0.12, 0.7, 0.68);
const patchMat = new THREE.MeshLambertMaterial({ color: 0xe0d8c8 });

/** mulberry32：以块坐标为种子，同一块每次生成的装饰完全一致 */
function tileRng(cx: number, cz: number): () => number {
  let a = (Math.imul(Math.floor(cx * 100) | 0, 0x85ebca6b) ^ Math.imul(Math.floor(cz * 100) | 0, 0xc2b2ae35) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), a | 1);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 0x100000000;
  };
}

/** 在块旁的垂直侧生成一处装饰（约半数留白）；偏移 ≥ 块半径+3，永不压到前后块面 */
export function makeDecor(t: Tile, dirX: number, dirZ: number): THREE.Group | null {
  const rand = tileRng(t.cx, t.cz);
  if (rand() < 0.45) return null;
  const side = rand() < 0.5 ? 1 : -1;
  const off = t.r + 3 + rand() * 5;
  const g = new THREE.Group();
  g.position.set(t.cx - dirZ * side * off, 0, t.cz + dirX * side * off);
  g.rotation.y = rand() * Math.PI * 2;

  // 地面浅色圆斑垫底，长东西的地方多一层土地层次
  const patch = new THREE.Mesh(circleGeo, patchMat);
  patch.scale.setScalar(2.4 + rand() * 2);
  patch.position.y = 0.01;
  patch.receiveShadow = true;
  g.add(patch);

  const leaf = leafMats[Math.floor(rand() * leafMats.length)]!;
  const roll = rand();
  if (roll < 0.42) {
    // 小树：双叠锥叶 + 树干
    const s = 1.1 + rand() * 1.1;
    const trunk = new THREE.Mesh(cylGeo, trunkMat);
    trunk.scale.set(0.22, 0.7 * s, 0.22);
    const l1 = new THREE.Mesh(coneGeo, leaf);
    l1.scale.set(1.3 * s, 1.5 * s, 1.3 * s);
    l1.position.y = 0.55 * s;
    const l2 = new THREE.Mesh(coneGeo, leaf);
    l2.scale.set(0.9 * s, 1.1 * s, 0.9 * s);
    l2.position.y = 1.35 * s;
    trunk.castShadow = l1.castShadow = l2.castShadow = true;
    g.add(trunk, l1, l2);
  } else if (roll < 0.72) {
    // 灌木：两三颗圆球挤在一起
    const n = 2 + Math.floor(rand() * 2);
    for (let i = 0; i <= n; i++) {
      const b = new THREE.Mesh(sphereGeo, leaf);
      b.scale.setScalar(0.9 + rand() * 0.7);
      b.position.set((rand() - 0.5) * 1.4, 0.35 + rand() * 0.3, (rand() - 0.5) * 1.4);
      b.castShadow = true;
      g.add(b);
    }
  } else if (roll < 0.9) {
    // 石头：压扁的多面体
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.scale.set(1 + rand(), 0.55 + rand() * 0.4, 0.8 + rand() * 0.6);
    rock.position.y = 0.18;
    rock.castShadow = true;
    g.add(rock);
  } else {
    // 野花：三两根花茎 + 花头
    const petal = rand() < 0.5 ? petalPink : petalYellow;
    const n = 2 + Math.floor(rand() * 2);
    for (let i = 0; i <= n; i++) {
      const h = 0.5 + rand() * 0.4;
      const x = (rand() - 0.5) * 1.2;
      const z = (rand() - 0.5) * 1.2;
      const stem = new THREE.Mesh(boxGeo, trunkMat);
      stem.scale.set(0.05, h, 0.05);
      stem.position.set(x, h / 2, z);
      const head = new THREE.Mesh(sphereGeo, petal);
      head.scale.setScalar(0.16);
      head.position.set(x, h + 0.05, z);
      g.add(stem, head);
    }
  }
  return g;
}

// ---------- 云与远山：环绕镜头回绕的氛围层，随镜头推进永远有景 ----------

export function makeEnvironment(scene: THREE.Scene): { update: (cx: number, cz: number, dt: number) => void } {
  const wrap = (o: THREE.Object3D, cx: number, cz: number, w: number) => {
    if (o.position.x - cx > w) o.position.x -= w * 2;
    if (o.position.x - cx < -w) o.position.x += w * 2;
    if (o.position.z - cz > w) o.position.z -= w * 2;
    if (o.position.z - cz < -w) o.position.z += w * 2;
  };

  // 远山：半埋的大扁球撑起地平线层次（在画面上缘随路径轮换掠过）
  const hills: THREE.Mesh[] = [];
  const hillColors = [0xdde7d4, 0xe9e4d6, 0xd8e2ea, 0xe6dcd2];
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(sphereGeo, new THREE.MeshLambertMaterial({ color: hillColors[i % hillColors.length]! }));
    const ang = (i / 8) * Math.PI * 2 + i * 0.7;
    const rad = 45 + (i % 3) * 12;
    m.position.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
    const s = 16 + ((i * 7) % 14);
    m.scale.set(s, 6 + ((i * 5) % 6), s * 0.8);
    scene.add(m);
    hills.push(m);
  }

  // 云：扁球组合绕镜头四周分布，缓慢漂移，进出画面制造"活着的天空"
  const clouds: { g: THREE.Group; vx: number }[] = [];
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  for (let i = 0; i < 7; i++) {
    const g = new THREE.Group();
    const n = 3 + (i % 2);
    for (let j = 0; j < n; j++) {
      const m = new THREE.Mesh(sphereGeo, cloudMat);
      m.position.set((j - (n - 1) / 2) * 2.2, (j % 2) * 0.7 - 0.2, (j % 2) * 0.9);
      m.scale.set(4.5 + ((i + j * 3) % 4), 1.8, 3);
      g.add(m);
    }
    const ang = (i / 7) * Math.PI * 2;
    const rad = 20 + ((i * 13) % 40);
    g.position.set(Math.cos(ang) * rad, 24 + (i % 3) * 5, Math.sin(ang) * rad);
    scene.add(g);
    clouds.push({ g, vx: 0.6 + (i % 3) * 0.35 });
  }

  return {
    update(cx: number, cz: number, dt: number) {
      for (const h of hills) wrap(h, cx, cz, 70);
      for (const c of clouds) {
        c.g.position.x += c.vx * dt;
        wrap(c.g, cx, cz, 60);
      }
    },
  };
}
