// 跳格子 · 视觉资产模块：块体造型（含彩蛋柱）、路旁装饰（含土丘远景）
// 只被 src/pages/toys/jump.astro 渲染层引用；几何与材质全部模块级共享（永不 dispose），
// 运行时零新建材质——落地帧只剩 Mesh/Group 节点分配，无材质簿记、无着色器编译（十一轮根因修复）
// 遮挡口径：一律不用悬浮元素（云/飞鸟等在正交相机下必然横穿柱体），
// 氛围全靠贴地物——贴地物要盖到柱底需 f < −高度×1.19（f=沿视线到构图中心的距离），
// 装饰偏移 ≥ 块半径+3 几何上到不了这个距离，只会形成自然前景视差

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Tile } from '../../games/jump/types';

// ---------- 材质注册表：所有共享材质集中登记，供 createPrewarmGroup 全量预编译着色器 ----------
const registeredMats: THREE.Material[] = [];
function reg<T extends THREE.Material>(m: T): T {
  registeredMats.push(m);
  return m;
}

function stdMat(h: number, s: number, l: number, roughness = 0.85): THREE.MeshStandardMaterial {
  return reg(new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(h, s, l), roughness }));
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

/** 给组内所有网格开投影（落地面与装饰件都要接光）；皮肤模块也复用 */
export function withShadows(g: THREE.Object3D): THREE.Group {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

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

/** 普通柱 / 彩蛋柱：几何与材质全部模块级共享，只 new 网格节点 */
export function makeBlockMesh(t: Tile): THREE.Object3D {
  if (t.kind === 'gift') return withShadows(makeGift());
  if (t.kind === 'cake') return withShadows(makeCake());
  if (t.kind === 'honey') return withShadows(makeHoney());
  if (t.kind === 'mushroom') return withShadows(makeMushroom());
  if (t.kind === 'vinyl') return withShadows(makeVinyl());
  if (t.kind === 'coffee') return withShadows(makeCoffee());
  const m = blockMats[pickHueIdx(t.hue)]!;
  if (t.shape === 'cyl') {
    return withShadows(new THREE.Mesh(cylGeo, [m.cylSide, m.cylSide, m.bottom]));
  }
  return withShadows(new THREE.Mesh(roundedBoxGeo, [
    m.boxSide,
    m.boxSide,
    m.boxSide, // +y 顶面：柱子本色，不另打"提亮层"
    m.bottom, // -y 底面
    m.boxSide,
    m.boxSide,
  ]));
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

const trunkMat = stdMat(0.07, 0.35, 0.5);
const leafMats = [stdMat(0.36, 0.45, 0.58), stdMat(0.29, 0.46, 0.52), stdMat(0.44, 0.44, 0.62)];
const rockMat = stdMat(0.1, 0.08, 0.68);
const petalPink = stdMat(0.93, 0.6, 0.72);
const petalYellow = stdMat(0.12, 0.75, 0.64);
const moundMats = [stdMat(0.36, 0.35, 0.68), stdMat(0.44, 0.32, 0.72)];
const patchMat = reg(new THREE.MeshLambertMaterial({ color: 0xcdc5b4 }));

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

/** 在块旁的垂直侧生成一处装饰（约半数留白）；贴路旁的偏移 ≥ 块半径+3，永不压到前后块面 */
export function makeDecor(t: Tile, dirX: number, dirZ: number): THREE.Group | null {
  const rand = tileRng(t.cx, t.cz);
  if (rand() < 0.45) return null;
  const side = rand() < 0.5 ? 1 : -1;
  const roll = rand();
  // 土丘是远景点缀放得更远（≥ 半径+8），其余贴着路旁
  const off = t.r + (roll < 0.12 ? 8 + rand() * 7 : 3 + rand() * 5);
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
  if (roll < 0.12) {
    // 草坡土丘：半埋的柔和扁球撑起地面起伏（贴地元素，不遮挡柱体）
    const mound = new THREE.Mesh(sphereGeo, moundMats[Math.floor(rand() * moundMats.length)]!);
    mound.scale.set(3 + rand() * 3, 1 + rand() * 1.2, 2.4 + rand() * 2.4);
    mound.position.y = 0.02;
    mound.castShadow = true;
    mound.receiveShadow = true;
    g.add(mound);
  } else if (roll < 0.5) {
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
  } else if (roll < 0.78) {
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

// ---------- 着色器预编译载体 ----------
// three 只在材质「首次渲染」时才编译 GL 程序，visible=false 的对象不提前也不豁免。
// 彩蛋/装饰材质开局不在场景里，第一次出现才编译 = 落地帧卡一瞬（手机单次 20~100ms，
// 桌面 ~1ms 测不出）。载体组把每份注册材质挂成隐形网格，页面初始化时 add 进场景跑
// renderer.compile 一次性编完，常驻场景（visible=false 零渲染开销）防材质被 GC 后簿记漂移

export function createPrewarmGroup(): THREE.Group {
  const g = new THREE.Group();
  g.visible = false;
  for (const m of registeredMats) {
    // receiveShadow 参与 GL 程序 key：块体/彩蛋运行时接影、装饰树干不接影——
    // 每份材质挂接影/不接影两个网格，两种运行时用法都命中已编译程序
    const receiving = new THREE.Mesh(boxGeo, m);
    receiving.receiveShadow = true;
    const plain = new THREE.Mesh(boxGeo, m);
    g.add(receiving, plain);
  }
  return g;
}
