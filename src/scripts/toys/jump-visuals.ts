// 跳格子 · 视觉资产模块：块体造型（含彩蛋柱）、路旁装饰（13 种按距离分三带，含土丘/石阵远景）
// 几何与材质全部模块级共享。开局实绘每种资产，运行时继续复用 GPU 缓冲。
// 遮挡口径：一律不用悬浮元素（云/飞鸟等在正交相机下必然横穿柱体），
// 氛围全靠贴地物——贴地物要盖到柱底需 f < −高度×1.19（f=沿视线到构图中心的距离），
// 装饰偏移 ≥ 块半径+3 几何上到不了这个距离，只会形成自然前景视差

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CONFIG } from '../../games/jump/config';
import type { Tile } from '../../games/jump/types';
import { makeSoftShadow, shadowOffsetLocal, SHADOW_LIFT } from './jump-shadow';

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
const torusGeo = new THREE.TorusGeometry(0.22, 0.07, 10, 20); // 咖啡把手：逐柱新建会漏 GPU 缓冲

// ---------- 调色板：固定马卡龙色相取色，比纯随机耐看 ----------
const PALETTE = [0.58, 0.08, 0.13, 0.46, 0.83, 0.02, 0.63, 0.36, 0.92, 0.53, 0.72, 0.3];

function pickHueIdx(hue: number): number {
  return Math.floor(hue * PALETTE.length) % PALETTE.length;
}

// ---------- 块体材质：每个调色板色相三件套，模块级单例 ----------
// 顶面与侧面同一材质（颜色就是柱子本色，明暗交给光照），只有底面压深；
// 饱和度压过 ACES 与素色地面拉开。圆柱与方柱侧面明度差半档，各自成套
const blockMats = PALETTE.map((h) => ({
  cylSide: stdMat(h, 0.46, 0.6),
  boxSide: stdMat(h, 0.46, 0.58),
  bottom: stdMat(h, 0.5, 0.44),
}));

// ---------- 块体 ----------

/** 普通柱 / 彩蛋柱：几何与材质全部模块级共享，只 new 网格节点。
 * 影子由渲染层统一给每块挂柔影贴片（jump-shadow.ts），建模不管投影 */
export function makeBlockMesh(t: Tile): THREE.Object3D {
  if (t.kind === 'gift') return makeGift();
  if (t.kind === 'cake') return makeCake();
  if (t.kind === 'honey') return makeHoney();
  if (t.kind === 'mushroom') return makeMushroom();
  if (t.kind === 'vinyl') return makeVinyl();
  if (t.kind === 'coffee') return makeCoffee();
  const m = blockMats[pickHueIdx(t.hue)]!;
  if (t.shape === 'cyl') {
    return new THREE.Mesh(cylGeo, [m.cylSide, m.cylSide, m.bottom]);
  }
  return new THREE.Mesh(roundedBoxGeo, [
    m.boxSide,
    m.boxSide,
    m.boxSide, // +y 顶面：柱子本色，不另打"提亮层"
    m.bottom, // -y 底面
    m.boxSide,
    m.boxSide,
  ]);
}

// ---------- 彩蛋柱（完整柱体当落地面 + 顶部装饰讲故事）材质单例 ----------

const giftSide = stdMat(0.985, 0.52, 0.7);
const giftBottom = stdMat(0.985, 0.52, 0.5);
const giftRib = stdMat(0.1, 0.3, 0.94, 0.6);
const giftBow = stdMat(0.11, 0.8, 0.66, 0.6);

/** 🎁 礼盒柱：粉盒白丝带打蝴蝶结 */
function makeGift(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(roundedBoxGeo, [
    giftSide, giftSide, giftSide, giftBottom, giftSide, giftSide,
  ]);
  const ribA = new THREE.Mesh(boxGeo, giftRib);
  ribA.scale.set(1.05, 0.09, 0.17);
  ribA.position.y = 1.045;
  const ribB = new THREE.Mesh(boxGeo, giftRib);
  ribB.scale.set(0.17, 0.09, 1.05);
  ribB.position.y = 1.045;
  const knot = new THREE.Mesh(sphereGeo, giftBow);
  knot.scale.set(0.17, 0.12, 0.17);
  knot.position.y = 1.12;
  const loopL = new THREE.Mesh(sphereGeo, giftBow);
  loopL.scale.set(0.16, 0.09, 0.09);
  loopL.position.set(-0.11, 1.11, 0);
  loopL.rotation.z = 0.5;
  const loopR = new THREE.Mesh(sphereGeo, giftBow);
  loopR.scale.set(0.16, 0.09, 0.09);
  loopR.position.set(0.11, 1.11, 0);
  loopR.rotation.z = -0.5;
  g.add(body, ribA, ribB, knot, loopL, loopR);
  return g;
}

const cakeBody = stdMat(0.08, 0.45, 0.9);
const cakeFrost = stdMat(0.93, 0.62, 0.8);
const cakeStem = stdMat(0.29, 0.45, 0.45);
const cakeCherry = stdMat(0.975, 0.62, 0.56);

/** 🍰 蛋糕柱：奶油胚 + 溢出的糖霜圈 + 顶上樱桃（樱桃就是中心点提示） */
function makeCake(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(cylGeo, cakeBody);
  const frost = new THREE.Mesh(cylGeo, cakeFrost);
  frost.scale.set(1.06, 0.16, 1.06);
  frost.position.y = 0.88;
  const stem = new THREE.Mesh(boxGeo, cakeStem);
  stem.scale.set(0.03, 0.1, 0.03);
  stem.position.y = 1.05;
  const cherry = new THREE.Mesh(sphereGeo, cakeCherry);
  cherry.scale.setScalar(0.13);
  cherry.position.y = 1.13;
  g.add(body, frost, stem, cherry);
  return g;
}

const honeyGlass = stdMat(0.11, 0.72, 0.52, 0.35); // 琥珀蜂蜜色，低粗糙度像糖浆
const honeyLid = stdMat(0.12, 0.55, 0.58, 0.3);
const honeyDrip = stdMat(0.11, 0.85, 0.5, 0.3);
const honeyBead = stdMat(0.1, 0.9, 0.56, 0.25);

/** 🍯 蜂蜜罐柱：琥珀罐体 + 金盖 + 沿口溢出的蜜滴 + 顶上蜜珠（蜜珠就是中心点提示） */
function makeHoney(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(cylGeo, honeyGlass);
  // 金属盖
  const lid = new THREE.Mesh(cylGeo, honeyLid);
  lid.scale.set(1.02, 0.12, 1.02);
  lid.position.y = 1.0;
  // 沿口溢出的蜜滴：三颗垂挂的小圆球
  for (const i of [-1, 0, 1]) {
    const drip = new THREE.Mesh(sphereGeo, honeyDrip);
    drip.scale.set(0.1, 0.16 + Math.abs(i) * 0.04, 0.1);
    drip.position.set(i * 0.26, 0.92 - Math.abs(i) * 0.03, 0.48);
    g.add(drip);
  }
  // 顶上蜜珠（中心点提示）
  const bead = new THREE.Mesh(sphereGeo, honeyBead);
  bead.scale.setScalar(0.14);
  bead.position.y = 1.12;
  g.add(body, lid, bead);
  return g;
}

const mushroomStem = stdMat(0.12, 0.18, 0.92, 0.7);
const mushroomCap = stdMat(0.0, 0.78, 0.52, 0.6);
const mushroomDot = stdMat(0.12, 0.15, 0.94, 0.6);

/** 🍄 蘑菇柱：白柄 + 红伞白点（毒蝇伞同款），伞顶圆点是中心点提示
 *  尺寸口径（单位柱渲染时 ×块判定直径）：柄 0.9 ≈ 判定面 90%（站边缘不悬空），伞 1.3 略出块缘才像蘑菇 */
function makeMushroom(): THREE.Group {
  const g = new THREE.Group();
  // 白柄（略上收的柱）
  const stem = new THREE.Mesh(cylGeo, mushroomStem);
  stem.scale.set(0.9, 0.62, 0.9);
  stem.position.y = 0.5;
  // 红伞：压扁半球
  const cap = new THREE.Mesh(sphereGeo, mushroomCap);
  cap.scale.set(1.3, 0.72, 1.3);
  cap.position.y = 0.9;
  // 白点三颗（顶上一颗就是中心点提示）
  const spots = [
    { x: 0, y: 1.16, z: 0, s: 0.15 },
    { x: 0.3, y: 1.0, z: 0.16, s: 0.09 },
    { x: -0.24, y: 1.02, z: -0.22, s: 0.08 },
  ];
  for (const sp of spots) {
    const dot = new THREE.Mesh(sphereGeo, mushroomDot);
    dot.scale.setScalar(sp.s * 2);
    dot.scale.y = sp.s * 1.2;
    dot.position.set(sp.x, sp.y, sp.z);
    g.add(dot);
  }
  g.add(stem, cap);
  return g;
}

const coffeeCup = stdMat(0.1, 0.12, 0.94, 0.35);
const coffeeLiquid = stdMat(0.06, 0.6, 0.3, 0.4);
const coffeeArt = stdMat(0.12, 0.2, 0.95);
const coffeeSaucer = stdMat(0.1, 0.12, 0.9, 0.4);

/** ☕ 咖啡柱：白瓷杯 + 棕咖液面 + 把手 + 顶上拉花圆点（拉花就是中心点提示） */
function makeCoffee(): THREE.Group {
  const g = new THREE.Group();
  // 杯体：白瓷圆柱
  const cup = new THREE.Mesh(cylGeo, coffeeCup);
  // 咖啡液面：棕咖圆片贴顶
  const coffee = new THREE.Mesh(cylGeo, coffeeLiquid);
  coffee.scale.set(0.88, 0.06, 0.88);
  coffee.position.y = 1.0;
  // 拉花心：奶白圆点（中心点提示）
  const art = new THREE.Mesh(cylGeo, coffeeArt);
  art.scale.set(0.2, 0.08, 0.2);
  art.position.y = 1.03;
  // 把手：竖环
  const handle = new THREE.Mesh(torusGeo, coffeeCup);
  handle.position.set(0.56, 0.62, 0);
  handle.rotation.y = Math.PI / 2;
  // 杯托碟
  const saucer = new THREE.Mesh(cylGeo, coffeeSaucer);
  saucer.scale.set(1.15, 0.08, 1.15);
  saucer.position.y = 0.04;
  g.add(cup, coffee, art, handle, saucer);
  return g;
}

const vinylBody = stdMat(0.63, 0.14, 0.3, 0.5);
const vinylLabel = stdMat(0.11, 0.72, 0.62);
const vinylDot = stdMat(0, 0, 0.95);
const vinylArm = stdMat(0.62, 0.12, 0.4, 0.5);

/** 🎵 唱片机柱：黑胶盘 + 彩标（彩标就是中心点提示）+ 唱臂 */
function makeVinyl(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(cylGeo, vinylBody);
  const label = new THREE.Mesh(cylGeo, vinylLabel);
  label.scale.set(0.6, 0.04, 0.6);
  label.position.y = 1.0;
  const dot = new THREE.Mesh(cylGeo, vinylDot);
  dot.scale.set(0.08, 0.05, 0.08);
  dot.position.y = 1.02;
  const arm = new THREE.Mesh(boxGeo, vinylArm);
  arm.scale.set(0.06, 0.04, 0.42);
  arm.position.set(0.34, 1.04, -0.28);
  arm.rotation.y = -0.5;
  const pivot = new THREE.Mesh(cylGeo, vinylArm);
  pivot.scale.set(0.1, 0.08, 0.1);
  pivot.position.set(0.42, 1.02, -0.44);
  g.add(body, label, dot, arm, pivot);
  return g;
}

// ---------- 路旁装饰（确定性：块坐标哈希做种子，独立于引擎随机流） ----------
// 13 种装饰按「离原点距离」分三带轮换权重——越跳越远环境越野：庭园灌木花丛多、
// 林间蘑菇树桩篱笆、荒野石阵枯树路标（玩家能感知环境随进程演变）；全部贴地、材质共享

const trunkMat = stdMat(0.07, 0.35, 0.5);
const leafMats = [stdMat(0.36, 0.45, 0.58), stdMat(0.29, 0.46, 0.52), stdMat(0.44, 0.44, 0.62)];
const pineMat = stdMat(0.38, 0.5, 0.44); // 杉树深绿，比阔叶树更挺拔
const rockMat = stdMat(0.1, 0.08, 0.68);
const petalPink = stdMat(0.93, 0.6, 0.72);
const petalYellow = stdMat(0.12, 0.75, 0.64);
const moundMats = [stdMat(0.36, 0.35, 0.68), stdMat(0.44, 0.32, 0.72)];
const patchMat = new THREE.MeshLambertMaterial({ color: 0xcdc5b4 });
const fenceMat = stdMat(0.08, 0.3, 0.62); // 篱笆/旗杆浅木
const stumpTopMat = stdMat(0.09, 0.24, 0.78); // 树桩切面年轮层
const flagMat = new THREE.MeshStandardMaterial({ // 路标旗亮红，薄锥旗面需要双面可见
  color: new THREE.Color().setHSL(0.985, 0.72, 0.56), roughness: 0.8, side: THREE.DoubleSide,
});
const deadBarkMat = stdMat(0.07, 0.18, 0.3); // 枯树深皮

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

/** 下列 builder 只造主体（地面浅斑垫底由 makeDecor 统一加）；rand 序列传入保证确定性 */
type DecorBuilder = (g: THREE.Group, rand: () => number) => void;

/** 草坡土丘：半埋的柔和扁球撑起地面起伏（远景） */
const addMound: DecorBuilder = (g, rand) => {
  const mound = new THREE.Mesh(sphereGeo, moundMats[Math.floor(rand() * moundMats.length)]!);
  mound.scale.set(3 + rand() * 3, 1 + rand() * 1.2, 2.4 + rand() * 2.4);
  mound.position.y = 0.02;
  g.add(mound);
};

/** 小树：双叠锥叶 + 树干 */
const addTree: DecorBuilder = (g, rand) => {
  const s = 1.1 + rand() * 1.1;
  const leaf = leafMats[Math.floor(rand() * leafMats.length)]!;
  const trunk = new THREE.Mesh(cylGeo, trunkMat);
  trunk.scale.set(0.22, 0.7 * s, 0.22);
  const l1 = new THREE.Mesh(coneGeo, leaf);
  l1.scale.set(1.3 * s, 1.5 * s, 1.3 * s);
  l1.position.y = 0.55 * s;
  const l2 = new THREE.Mesh(coneGeo, leaf);
  l2.scale.set(0.9 * s, 1.1 * s, 0.9 * s);
  l2.position.y = 1.35 * s;
  g.add(trunk, l1, l2);
};

/** 灌木：两三颗圆球挤在一起 */
const addBush: DecorBuilder = (g, rand) => {
  const leaf = leafMats[Math.floor(rand() * leafMats.length)]!;
  const n = 2 + Math.floor(rand() * 2);
  for (let i = 0; i <= n; i++) {
    const b = new THREE.Mesh(sphereGeo, leaf);
    b.scale.setScalar(0.9 + rand() * 0.7);
    b.position.set((rand() - 0.5) * 1.4, 0.35 + rand() * 0.3, (rand() - 0.5) * 1.4);
    g.add(b);
  }
};

/** 石头：压扁的多面体 */
const addRock: DecorBuilder = (g, rand) => {
  const rock = new THREE.Mesh(rockGeo, rockMat);
  rock.scale.set(1 + rand(), 0.55 + rand() * 0.4, 0.8 + rand() * 0.6);
  rock.position.y = 0.18;
  g.add(rock);
};

/** 野花：三两根花茎 + 花头（粉/黄两色） */
const addWildflower: DecorBuilder = (g, rand) => {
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
};

/** 草丛：四五根细锥错落，最便宜的点缀 */
const addGrass: DecorBuilder = (g, rand) => {
  const leaf = leafMats[Math.floor(rand() * leafMats.length)]!;
  const n = 3 + Math.floor(rand() * 2);
  for (let i = 0; i < n; i++) {
    const s = 0.35 + rand() * 0.3;
    const blade = new THREE.Mesh(coneGeo, leaf);
    blade.scale.set(0.16, s, 0.16);
    blade.position.set((rand() - 0.5) * 1.1, s / 2, (rand() - 0.5) * 1.1);
    blade.rotation.z = (rand() - 0.5) * 0.5;
    g.add(blade);
  }
};

/** 蘑菇丛：彩蛋柱同款白柄红伞 ×2~3（视觉呼应彩蛋格） */
const addMushrooms: DecorBuilder = (g, rand) => {
  const n = 2 + Math.floor(rand() * 2);
  for (let i = 0; i < n; i++) {
    const s = 0.3 + rand() * 0.25;
    const x = (rand() - 0.5) * 1.3;
    const z = (rand() - 0.5) * 1.3;
    const stem = new THREE.Mesh(cylGeo, mushroomStem);
    stem.scale.set(0.16, s, 0.16);
    stem.position.set(x, s / 2, z);
    const cap = new THREE.Mesh(sphereGeo, mushroomCap);
    cap.scale.set(s * 1.2, s * 0.62, s * 1.2);
    cap.position.set(x, s, z);
    g.add(stem, cap);
  }
};

/** 树桩：短柱 + 顶面浅色切面 */
const addStump: DecorBuilder = (g, rand) => {
  const s = 0.5 + rand() * 0.35;
  const stump = new THREE.Mesh(cylGeo, trunkMat);
  stump.scale.set(s, 0.5, s);
  const top = new THREE.Mesh(cylGeo, stumpTopMat);
  top.scale.set(s * 0.82, 0.06, s * 0.82);
  top.position.y = 0.5;
  g.add(stump, top);
};

/** 篱笆段：两根立柱 + 一根横杆 */
const addFence: DecorBuilder = (g, rand) => {
  const w = 1.2 + rand() * 0.6;
  for (const px of [-w / 2, w / 2]) {
    const post = new THREE.Mesh(cylGeo, fenceMat);
    post.scale.set(0.12, 0.8, 0.12);
    post.position.set(px, 0.4, 0);
    g.add(post);
  }
  const rail = new THREE.Mesh(boxGeo, fenceMat);
  rail.scale.set(w + 0.2, 0.09, 0.07);
  rail.position.y = 0.62;
  g.add(rail);
};

/** 杉树：三层瘦锥，比阔叶树挺拔 */
const addPine: DecorBuilder = (g, rand) => {
  const s = 1.3 + rand() * 1.2;
  const trunk = new THREE.Mesh(cylGeo, trunkMat);
  trunk.scale.set(0.18, 0.8 * s, 0.18);
  trunk.position.y = 0.1;
  for (let i = 0; i < 3; i++) {
    const tier = new THREE.Mesh(coneGeo, pineMat);
    const w = (1.1 - i * 0.28) * s;
    tier.scale.set(w, 0.8 * s, w);
    tier.position.y = (0.45 + i * 0.5) * s;
    g.add(tier);
  }
  g.add(trunk);
};

/** 岩石群：大小石块挤在一起当石阵（远景） */
const addRocks: DecorBuilder = (g, rand) => {
  const n = 2 + Math.floor(rand() * 2);
  for (let i = 0; i <= n; i++) {
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.scale.set(0.8 + rand() * 0.9, 0.5 + rand() * 0.5, 0.7 + rand() * 0.7);
    rock.position.set((rand() - 0.5) * 2.2, 0.15, (rand() - 0.5) * 2.2);
    rock.rotation.y = rand() * Math.PI;
    g.add(rock);
  }
};

/** 枯树：斜干 + 分叉，无叶荒凉感 */
const addDeadTree: DecorBuilder = (g, rand) => {
  const s = 1.6 + rand() * 1.1;
  const trunk = new THREE.Mesh(cylGeo, deadBarkMat);
  trunk.scale.set(0.16, s, 0.16);
  trunk.position.y = s / 2;
  trunk.rotation.z = (rand() < 0.5 ? 1 : -1) * (0.12 + rand() * 0.18);
  const limb = new THREE.Mesh(cylGeo, deadBarkMat);
  limb.scale.set(0.09, s * 0.42, 0.09);
  limb.position.set(0.08, s * 0.62, 0);
  limb.rotation.z = (rand() < 0.5 ? 1 : -1) * (0.7 + rand() * 0.4);
  g.add(trunk, limb);
};

/** 路标旗：立杆 + 顶上三角小旗（旗面亮色，远处一眼可见） */
const addSignpost: DecorBuilder = (g, rand) => {
  const h = 1.4 + rand() * 0.5;
  const pole = new THREE.Mesh(cylGeo, fenceMat);
  pole.scale.set(0.09, h, 0.09);
  pole.position.y = h / 2;
  const flag = new THREE.Mesh(coneGeo, flagMat);
  flag.scale.set(0.55, 0.34, 0.03); // 压扁的锥 = 三角旗面，锥尖朝水平方向
  flag.position.y = h;
  flag.rotation.z = Math.PI / 2;
  g.add(pole, flag);
};

interface DecorKind {
  to: number; build: DecorBuilder; far?: boolean; // to = roll 累积上限；far = 远景放得更远
  h: number; // 名义高度（柔影偏移量 ∝ 高度）
  shadowR: number; // 柔影贴片半径
  opacity: number; // 柔影浓度（越高越大越淡的口径已在各类初值里体现）
}
/** 三带权重表：at = 进入该带的离原点距离；roll ∈ [0,1) 落进各段（段宽 = 权重） */
/** 柔影标定口径（二十六轮）：shadowR = 各 builder 真实占地半径（含外扩 0.1），
 *  不是统一的「大概一圈」——小草几根细锥占地 ±0.55、影子却拖 1.1 半径的大圆，用户实测否定；
 *  稀疏小件（草/野花/枯树/路标，主体是几根细杆）在占地匹配之上再降一档浓度 */
const DECOR_BANDS: { at: number; table: DecorKind[] }[] = [
  { at: 45, table: [ // 庭园：灌木花丛多
    { to: 0.10, build: addMound, far: true, h: 1.2, shadowR: 2.2, opacity: 0.27 },
    { to: 0.42, build: addTree, h: 2.4, shadowR: 1.4, opacity: 0.35 }, // 冠幅锥 0.5×1.3×s → 占地 ≤1.4
    { to: 0.66, build: addBush, h: 0.8, shadowR: 1.4, opacity: 0.4 }, // 球丛外扩 ±0.7+r0.8
    { to: 0.78, build: addRock, h: 0.5, shadowR: 1.0, opacity: 0.4 }, // 石块半宽 ≤1.0
    { to: 0.90, build: addWildflower, h: 0.7, shadowR: 0.7, opacity: 0.3 }, // 花头散布 ±0.6，稀疏减淡
    { to: 1.0, build: addGrass, h: 0.5, shadowR: 0.6, opacity: 0.32 }, // 草叶散布 ±0.55，稀疏减淡
  ] },
  { at: 130, table: [ // 林间：蘑菇树桩篱笆
    { to: 0.08, build: addMound, far: true, h: 1.2, shadowR: 2.2, opacity: 0.27 },
    { to: 0.34, build: addTree, h: 2.4, shadowR: 1.4, opacity: 0.35 },
    { to: 0.50, build: addPine, h: 3.2, shadowR: 1.4, opacity: 0.34 }, // 底层锥 0.5×1.1×s
    { to: 0.62, build: addBush, h: 0.8, shadowR: 1.4, opacity: 0.4 },
    { to: 0.72, build: addMushrooms, h: 0.7, shadowR: 0.9, opacity: 0.4 }, // 菌丛散布 ±0.65
    { to: 0.80, build: addStump, h: 0.6, shadowR: 0.5, opacity: 0.42 }, // 桩半径 0.5×s ≤0.43
    { to: 0.88, build: addFence, h: 0.8, shadowR: 1.0, opacity: 0.4 }, // 横杆半长 ≤1.0
    { to: 1.0, build: addGrass, h: 0.5, shadowR: 0.6, opacity: 0.32 },
  ] },
  { at: Infinity, table: [ // 荒野：石阵枯树路标
    { to: 0.38, build: addDeadTree, h: 2.4, shadowR: 0.4, opacity: 0.3 }, // 细杆占地 ~0.3，稀疏减淡
    { to: 0.52, build: addRocks, far: true, h: 0.8, shadowR: 1.9, opacity: 0.35 }, // 石群外扩 ±1.1+r0.85
    { to: 0.62, build: addPine, h: 3.2, shadowR: 1.4, opacity: 0.34 },
    { to: 0.72, build: addRock, h: 0.5, shadowR: 1.0, opacity: 0.4 },
    { to: 0.84, build: addGrass, h: 0.5, shadowR: 0.6, opacity: 0.32 },
    { to: 0.92, build: addWildflower, h: 0.7, shadowR: 0.7, opacity: 0.3 },
    { to: 1.0, build: addSignpost, h: 1.8, shadowR: 0.4, opacity: 0.3 }, // 细杆+小旗占地 ~0.35，稀疏减淡
  ] },
];

export interface DecorVis { node: THREE.Group; shadow: THREE.Mesh; shadowMat: THREE.MeshBasicMaterial }

/** 在块旁的垂直侧生成一处装饰（约半数留白）；贴路旁的偏移 ≥ 块半径+3，永不压到前后块面。
 * 装饰种类随离原点距离分带（DECOR_BANDS）——越跳越远环境越野；
 * 自带柔影贴片（jump-shadow.ts）：贴地、随装饰高度定大小浓淡、沿光照方向偏移
 * （世界系偏移转到组本地系——装饰组带随机 rotation.y，装饰静态、创建时算一次） */
export function makeDecor(t: Tile, dirX: number, dirZ: number): DecorVis | null {
  const rand = tileRng(t.cx, t.cz);
  if (rand() < 0.45) return null;
  const dist = Math.hypot(t.cx, t.cz);
  const band = DECOR_BANDS.find((b) => dist < b.at)!;
  const roll = rand();
  const kind = band.table.find((k) => roll < k.to)!;
  const side = rand() < 0.5 ? 1 : -1;
  // 土丘/石阵是远景点缀放得更远（≥ 半径+8），其余贴着路旁
  const off = t.r + (kind.far ? 8 + rand() * 7 : 3 + rand() * 5);
  const g = new THREE.Group();
  g.position.set(t.cx - dirZ * side * off, 0, t.cz + dirX * side * off);
  const rotY = rand() * Math.PI * 2;
  g.rotation.y = rotY;
  // 地面浅色圆斑垫底，长东西的地方多一层土地层次——半径跟装饰真实占地走
  // （此前固定 2.4~4.4 大圆，小草几根也拖一大圈，用户实测否定）；远景地形维持大片
  const patch = new THREE.Mesh(circleGeo, patchMat);
  patch.scale.setScalar(kind.far ? 2.4 + rand() * 2 : Math.max(0.75, kind.shadowR * (0.85 + rand() * 0.4)));
  patch.position.y = 0.01;
  g.add(patch);
  kind.build(g, rand);
  // 柔影贴片：大小/浓淡按装饰类型，沿光照方向偏 ∝ 高度
  const shadow = makeSoftShadow(kind.opacity);
  const shift = shadowOffsetLocal(kind.h, rotY);
  shadow.position.set(shift.x, SHADOW_LIFT, shift.z);
  shadow.scale.setScalar(kind.shadowR);
  g.add(shadow);
  return { node: g, shadow, shadowMat: shadow.material as THREE.MeshBasicMaterial };
}

/** 用真实几何和材质覆盖块体、装饰、柔影和它们的绘制路径。 */
export function createPrewarmGroup(): THREE.Group {
  const group = new THREE.Group();
  const sample: Tile = { cx: 0, cz: 0, r: 1, h: 1, hue: 0, shape: 'cyl', kind: 'normal' };
  group.add(makeBlockMesh(sample), makeBlockMesh({ ...sample, shape: 'box' }));
  for (const kind of Object.keys(CONFIG.bonusOdds) as Tile['kind'][]) {
    group.add(makeBlockMesh({ ...sample, kind }));
  }
  // 柔影贴片样例：材质程序（透明带贴图）与纹理首绘的前移到开局
  group.add(makeSoftShadow(0.4));
  // 三带全部装饰 builder × 三条随机序列（0.2/0.5/0.8）：单序列会漏掉分支里的材质——
  // 例如 () => 0.5 永远只画 leafMats[1]/moundMats[1]/petalYellow，漏网材质的首次实绘
  // 摊销会落到第一次带它的装饰出现的帧（渲染回归实测可致单帧 100ms+ 尖峰）
  for (const band of DECOR_BANDS) {
    for (const kind of band.table) {
      for (const pick of [0.2, 0.5, 0.8]) {
        const g = new THREE.Group();
        const patch = new THREE.Mesh(circleGeo, patchMat);
        patch.scale.setScalar(2.9);
        patch.position.y = 0.01;
        g.add(patch);
        kind.build(g, () => pick);
        group.add(g);
      }
    }
  }
  group.traverse((obj) => { obj.frustumCulled = false; });
  return group;
}
