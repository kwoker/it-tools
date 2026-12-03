// 跳格子 · 皮肤建模模块：8 款小人的网格构建（目录数据在 src/games/jump/skins.ts）
// 建模约定（换皮必须遵守）：
// - 脚底原点 y=0、总宽 ≤1.3（×玩家缩放 1.5 后 ≈1.9，与坠落碰撞 fallBodyR=0.95 匹配）
// - 身高 1.7~2.4，空翻轴在外层 spinner（y=1.1）统一处理，建模不用关心
// - 材质逐次新建（换皮会 dispose），几何模块级共享；字段名一律中文注释
// - 造型要「圆润可爱」：多用球体 egg 形，眼距宽、腮红点，避免尖角

import * as THREE from 'three';
import { withShadows } from './jump-visuals';

function stdMat(h: number, s: number, l: number, extra?: Partial<THREE.MeshStandardMaterialParameters>): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(h, s, l), roughness: 0.7, ...extra });
}

// ---------- 共享几何（模块级，永不 dispose） ----------
const sphereGeo = new THREE.SphereGeometry(0.5, 24, 18);
const coneGeo = new THREE.ConeGeometry(0.5, 1, 14);
const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const rBoxGeo = new THREE.BoxGeometry(1, 1, 1); // 机器人棱角感用直角盒
const capsuleGeo = new THREE.CapsuleGeometry(0.62, 0.8, 8, 24);
capsuleGeo.translate(0, 1.02, 0);

/** 眼睛：白眼球 + 黑瞳孔（半径以 scale 控制，贴在面向 +z 的脸上） */
function addEye(g: THREE.Group, x: number, y: number, z: number, s = 1) {
  const white = new THREE.Mesh(sphereGeo, stdMat(0, 0, 0.96, { roughness: 0.35 }));
  white.scale.setScalar(0.12 * s);
  white.position.set(x, y, z);
  const pupil = new THREE.Mesh(sphereGeo, stdMat(0, 0, 0.12, { roughness: 0.3 }));
  pupil.scale.setScalar(0.055 * s);
  pupil.position.set(x, y, z + 0.075 * s);
  g.add(white, pupil);
}

/** 腮红：贴脸的粉色小圆片 */
function addBlush(g: THREE.Group, x: number, y: number, z: number, color = 0xf2a8bc) {
  const blush = new THREE.Mesh(sphereGeo, new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  blush.scale.set(0.09, 0.055, 0.03);
  blush.position.set(x, y, z);
  g.add(blush);
}

// ---------- 各款建模 ----------

/** ⚫ 小黑炭（默认）：胶囊身 + 圆头，憨厚经典款 */
function buildCoal(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.68, 0.1, 0.19, { roughness: 0.45 });
  const body = new THREE.Mesh(capsuleGeo, bodyMat);
  const head = new THREE.Mesh(sphereGeo, bodyMat);
  head.scale.setScalar(0.96);
  head.position.y = 1.92;
  g.add(body, head);
  return g;
}

/** 🐧 企鹅小小：深蓝蛋身 + 白肚皮 + 橙嘴小翅膀 */
function buildPengu(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.6, 0.45, 0.36);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.3, 1.7, 1.3);
  body.position.y = 0.85;
  const belly = new THREE.Mesh(sphereGeo, stdMat(0.12, 0.25, 0.95));
  belly.scale.set(0.92, 1.2, 0.62);
  belly.position.set(0, 0.76, 0.42);
  const beak = new THREE.Mesh(coneGeo, stdMat(0.09, 0.85, 0.62));
  beak.scale.set(0.3, 0.42, 0.3);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 1.26, 0.72);
  const wingMat = stdMat(0.6, 0.5, 0.28);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(sphereGeo, wingMat);
    wing.scale.set(0.18, 0.62, 0.44);
    wing.position.set(side * 0.64, 0.9, 0.1);
    wing.rotation.z = side * 0.45;
    const foot = new THREE.Mesh(sphereGeo, stdMat(0.09, 0.85, 0.6));
    foot.scale.set(0.34, 0.14, 0.5);
    foot.position.set(side * 0.24, 0.05, 0.18);
    g.add(wing, foot);
  }
  addEye(g, -0.24, 1.34, 0.52);
  addEye(g, 0.24, 1.34, 0.52);
  addBlush(g, -0.42, 1.2, 0.46);
  addBlush(g, 0.42, 1.2, 0.46);
  g.add(body, belly, beak);
  return g;
}

/** 🍡 糯米团：粉团子眯眯眼 + 头顶小叶（白团在素色地面会隐身，必须着色） */
function buildDango(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(sphereGeo, stdMat(0.93, 0.6, 0.78, { roughness: 0.55 }));
  body.scale.set(1.28, 1.14, 1.28);
  body.position.y = 0.66;
  const leaf = new THREE.Mesh(coneGeo, stdMat(0.36, 0.5, 0.55));
  leaf.scale.set(0.22, 0.34, 0.22);
  leaf.position.y = 1.28;
  g.add(body, leaf);
  // 眯眯眼：两条弯弯的黑弧（压扁的小黑球），配大腮红
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(sphereGeo, stdMat(0, 0, 0.15));
    eye.scale.set(0.1, 0.028, 0.03);
    eye.position.set(side * 0.24, 0.78, 0.62);
    eye.rotation.z = side * 0.35;
    g.add(eye);
  }
  addBlush(g, -0.42, 0.64, 0.56, 0xf4a7b9);
  addBlush(g, 0.42, 0.64, 0.56, 0xf4a7b9);
  return g;
}

/** 🐥 小红鸡：愤怒的小鸡同款大红团 + 怒眉 + 橙嘴 */
function buildChick(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.98, 0.68, 0.55);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.2, 1.4, 1.2);
  body.position.y = 0.7;
  const tuft = new THREE.Mesh(sphereGeo, stdMat(0.98, 0.68, 0.42));
  tuft.scale.set(0.16, 0.3, 0.14);
  tuft.position.set(0.06, 1.48, 0);
  tuft.rotation.z = -0.4;
  const beak = new THREE.Mesh(coneGeo, stdMat(0.09, 0.9, 0.58));
  beak.scale.set(0.24, 0.3, 0.24);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.92, 0.62);
  const wingMat = stdMat(0.98, 0.68, 0.46);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(sphereGeo, wingMat);
    wing.scale.set(0.14, 0.4, 0.5);
    wing.position.set(side * 0.58, 0.66, 0.08);
    wing.rotation.z = side * 0.5;
    const foot = new THREE.Mesh(sphereGeo, stdMat(0.08, 0.9, 0.56));
    foot.scale.set(0.24, 0.1, 0.36);
    foot.position.set(side * 0.2, 0.04, 0.14);
    g.add(wing, foot);
  }
  g.add(body, tuft, beak);
  addEye(g, -0.2, 1.08, 0.52);
  addEye(g, 0.2, 1.08, 0.52);
  // 怒眉：向内下压的小黑条，愤怒的小鸡同款表情
  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(boxGeo, stdMat(0, 0, 0.12));
    brow.scale.set(0.16, 0.05, 0.04);
    brow.position.set(side * 0.18, 1.24, 0.52);
    brow.rotation.z = side * 0.45;
    g.add(brow);
  }
  return g;
}

/** 🐱 蓝猫喵喵：蓝灰猫 + 尖耳 + 竖尾巴 */
function buildCat(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.6, 0.55, 0.58);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.15, 1.4, 1.15);
  body.position.y = 0.72;
  const head = new THREE.Mesh(sphereGeo, bodyMat);
  head.scale.set(0.86, 0.76, 0.86);
  head.position.y = 1.72;
  const earMat = stdMat(0.6, 0.55, 0.5);
  const tail = new THREE.Mesh(cylGeo, bodyMat);
  tail.scale.set(0.16, 0.9, 0.16);
  tail.position.set(0, 0.95, -0.5);
  tail.rotation.x = 0.5;
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(coneGeo, earMat);
    ear.scale.set(0.3, 0.44, 0.2);
    ear.position.set(side * 0.26, 2.12, 0);
    ear.rotation.z = -side * 0.2;
    g.add(ear);
  }
  const nose = new THREE.Mesh(sphereGeo, stdMat(0.95, 0.55, 0.72));
  nose.scale.setScalar(0.06);
  nose.position.set(0, 1.64, 0.44);
  g.add(body, head, nose, tail);
  addEye(g, -0.19, 1.78, 0.38, 0.9);
  addEye(g, 0.19, 1.78, 0.38, 0.9);
  addBlush(g, -0.34, 1.62, 0.34);
  addBlush(g, 0.34, 1.62, 0.34);
  return g;
}

/** 🐸 青蛙呱呱：绿团 + 顶上鼓眼睛 + 白肚 */
function buildFrog(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.35, 0.6, 0.52);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.28, 1.12, 1.28);
  body.position.y = 0.6;
  const belly = new THREE.Mesh(sphereGeo, stdMat(0.26, 0.45, 0.88));
  belly.scale.set(0.9, 0.72, 0.6);
  belly.position.set(0, 0.5, 0.4);
  for (const side of [-1, 1]) {
    const bulb = new THREE.Mesh(sphereGeo, stdMat(0, 0, 0.96));
    bulb.scale.setScalar(0.3);
    bulb.position.set(side * 0.34, 1.22, 0.12);
    const pupil = new THREE.Mesh(sphereGeo, stdMat(0, 0, 0.12));
    pupil.scale.setScalar(0.14);
    pupil.position.set(side * 0.34, 1.24, 0.38);
    g.add(bulb, pupil);
  }
  const mouth = new THREE.Mesh(sphereGeo, stdMat(0.35, 0.6, 0.24));
  mouth.scale.set(0.34, 0.035, 0.03);
  mouth.position.set(0, 0.78, 0.64);
  g.add(body, belly, mouth);
  addBlush(g, -0.44, 0.7, 0.52, 0xefa0b0);
  addBlush(g, 0.44, 0.7, 0.52, 0xefa0b0);
  return g;
}

/** 🤖 铁皮机器人：金属方身 + 发光目镜 + 天线 */
function buildBot(): THREE.Group {
  const g = new THREE.Group();
  const shell = stdMat(0.58, 0.08, 0.76, { metalness: 0.4, roughness: 0.3 });
  const body = new THREE.Mesh(rBoxGeo, shell);
  body.scale.set(1.15, 1.3, 1.0);
  body.position.y = 0.85;
  const visor = new THREE.Mesh(rBoxGeo, stdMat(0.55, 0.2, 0.16, { roughness: 0.25 }));
  visor.scale.set(0.8, 0.36, 0.16);
  visor.position.set(0, 1.45, 0.48);
  const beam = new THREE.Mesh(boxGeo, stdMat(0.45, 0.75, 0.6, { emissive: 0x5ff2d8, emissiveIntensity: 1.3 }));
  beam.scale.set(0.58, 0.11, 0.05);
  beam.position.set(0, 1.45, 0.58);
  const antenna = new THREE.Mesh(cylGeo, shell);
  antenna.scale.set(0.08, 0.34, 0.08);
  antenna.position.y = 1.95;
  const bulb = new THREE.Mesh(sphereGeo, stdMat(0.98, 0.62, 0.56, { emissive: 0xe85a71, emissiveIntensity: 0.6 }));
  bulb.scale.setScalar(0.16);
  bulb.position.y = 2.16;
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(rBoxGeo, stdMat(0.07, 0.8, 0.58, { roughness: 0.5 }));
    arm.scale.set(0.16, 0.6, 0.16);
    arm.position.set(side * 0.68, 0.85, 0);
    const foot = new THREE.Mesh(rBoxGeo, stdMat(0.07, 0.75, 0.5, { roughness: 0.5 }));
    foot.scale.set(0.3, 0.3, 0.44);
    foot.position.set(side * 0.3, 0.15, 0.05);
    g.add(arm, foot);
  }
  g.add(body, visor, beam, antenna, bulb);
  return g;
}

/** 👻 小幽灵：半透明白团 + 波浪裙边，飘着没有脚 */
function buildGhost(): THREE.Group {
  const g = new THREE.Group();
  const ghostMat = stdMat(0.52, 0.45, 0.8, { transparent: true, opacity: 0.92, roughness: 0.4 });
  const body = new THREE.Mesh(sphereGeo, ghostMat);
  body.scale.set(1.24, 1.4, 1.24);
  body.position.y = 1.02;
  // 裙边：三颗小球弧形排开，盖住球底让下摆呈波浪
  for (let i = -1; i <= 1; i++) {
    const scallop = new THREE.Mesh(sphereGeo, ghostMat);
    scallop.scale.setScalar(0.3);
    scallop.position.set(i * 0.4, 0.34, 0.32 - Math.abs(i) * 0.12);
    g.add(scallop);
  }
  // 幽灵眼：竖椭圆黑豆眼 + o 嘴
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(sphereGeo, stdMat(0.6, 0.1, 0.2));
    eye.scale.set(0.09, 0.17, 0.05);
    eye.position.set(side * 0.22, 1.16, 0.56);
    g.add(eye);
  }
  const mouth = new THREE.Mesh(sphereGeo, stdMat(0.6, 0.1, 0.24));
  mouth.scale.setScalar(0.09);
  mouth.position.set(0, 0.92, 0.6);
  g.add(body, mouth);
  return g;
}

const BUILDERS: Record<string, () => THREE.Group> = {
  coal: buildCoal,
  pengu: buildPengu,
  dango: buildDango,
  chick: buildChick,
  cat: buildCat,
  frog: buildFrog,
  bot: buildBot,
  ghost: buildGhost,
};

/** 各皮肤主色（气球爆开特效用），与建模保持同色系 */
const SKIN_COLORS: Record<string, number> = {
  coal: 0x3a3648,
  pengu: 0x3f5b8f,
  dango: 0xf6a5c0,
  chick: 0xe0393f,
  cat: 0x5a8cf0,
  frog: 0x4fae57,
  bot: 0xc9d3dd,
  ghost: 0x9adfe8,
};

/** 皮肤主色（死亡气球爆开的碎屑色），未知 id 回落默认款 */
export function skinColor(id: string): number {
  return SKIN_COLORS[id] ?? SKIN_COLORS.coal!;
}

/** 构建皮肤网格（脚底 y=0），未知 id 回落默认款 */
export function buildSkin(id: string): THREE.Group {
  const build = BUILDERS[id] ?? BUILDERS.coal!;
  return withShadows(build());
}
