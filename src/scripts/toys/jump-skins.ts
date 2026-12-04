// 跳格子 · 皮肤建模模块：20 款小人的网格构建（目录数据在 src/games/jump/skins.ts）
// 建模约定（换皮必须遵守）：
// - 脚底原点 y=0、总宽 ≤1.3（×玩家缩放 1.5 后 ≈1.9，与坠落碰撞 fallBodyR=0.95 匹配）
// - 身高 1.7~2.4，空翻轴在外层 spinner（y=1.1）统一处理，建模不用关心
// - 材质逐次新建（换皮会 dispose），几何模块级共享；字段名一律中文注释
// - 造型要「圆润可爱」：多用球体 egg 形，眼距宽、腮红点，避免尖角

import * as THREE from 'three';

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
  const bodyMat = stdMat(0.6, 0.62, 0.4);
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
  const wingMat = stdMat(0.6, 0.62, 0.3);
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
  const body = new THREE.Mesh(sphereGeo, stdMat(0.93, 0.72, 0.72, { roughness: 0.55 }));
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
  const bodyMat = stdMat(0.98, 0.8, 0.53);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.2, 1.4, 1.2);
  body.position.y = 0.7;
  const tuft = new THREE.Mesh(sphereGeo, stdMat(0.98, 0.8, 0.42));
  tuft.scale.set(0.16, 0.3, 0.14);
  tuft.position.set(0.06, 1.48, 0);
  tuft.rotation.z = -0.4;
  const beak = new THREE.Mesh(coneGeo, stdMat(0.09, 0.9, 0.58));
  beak.scale.set(0.24, 0.3, 0.24);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.92, 0.62);
  const wingMat = stdMat(0.98, 0.8, 0.44);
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
  const bodyMat = stdMat(0.6, 0.72, 0.56);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.15, 1.4, 1.15);
  body.position.y = 0.72;
  const head = new THREE.Mesh(sphereGeo, bodyMat);
  head.scale.set(0.86, 0.76, 0.86);
  head.position.y = 1.72;
  const earMat = stdMat(0.6, 0.72, 0.5);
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
  const bodyMat = stdMat(0.35, 0.78, 0.5);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.28, 1.12, 1.28);
  body.position.y = 0.6;
  const belly = new THREE.Mesh(sphereGeo, stdMat(0.26, 0.5, 0.88));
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
  const mouth = new THREE.Mesh(sphereGeo, stdMat(0.35, 0.78, 0.26));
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
  const ghostMat = stdMat(0.52, 0.62, 0.78, { transparent: true, opacity: 0.92, roughness: 0.4 });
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

// ---------- 新增 12 款（二十四轮）：与现有 8 款同基调（球体 egg 形/宽眼距/腮红/高饱和），分四组 ----------

/** 🐷 猪猪粉团：粉团身 + 鼻吻 + 垂耳，圆滚滚经典猪 */
function buildPiggy(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.97, 0.72, 0.74);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.26, 1.34, 1.26);
  body.position.y = 0.7;
  // 鼻吻：椭圆粉深一档 + 两个鼻孔
  const snout = new THREE.Mesh(sphereGeo, stdMat(0.97, 0.78, 0.66));
  snout.scale.set(0.34, 0.24, 0.18);
  snout.position.set(0, 0.66, 0.6);
  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(sphereGeo, stdMat(0.97, 0.8, 0.52));
    nostril.scale.set(0.05, 0.08, 0.03);
    nostril.position.set(side * 0.12, 0.66, 0.76);
    g.add(nostril);
  }
  // 垂耳：两片压扁球贴头顶两侧
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(sphereGeo, bodyMat);
    ear.scale.set(0.16, 0.3, 0.08);
    ear.position.set(side * 0.42, 1.32, 0.1);
    ear.rotation.z = side * 0.55;
    g.add(ear);
  }
  g.add(body, snout);
  addEye(g, -0.22, 1.0, 0.58);
  addEye(g, 0.22, 1.0, 0.58);
  addBlush(g, -0.44, 0.82, 0.5);
  addBlush(g, 0.44, 0.82, 0.5);
  return g;
}

/** 🐰 玉兔团子：白团 + 长耳 + 三瓣嘴感（白团着浅紫阴影色防地面隐身） */
function buildBunny(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.9, 0.3, 0.88);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.2, 1.18, 1.2);
  body.position.y = 0.63;
  // 长耳：两根竖椭圆，内耳粉色
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(sphereGeo, bodyMat);
    ear.scale.set(0.18, 0.62, 0.1);
    ear.position.set(side * 0.3, 1.68, 0);
    ear.rotation.z = side * 0.18;
    const inner = new THREE.Mesh(sphereGeo, stdMat(0.95, 0.6, 0.78));
    inner.scale.set(0.1, 0.42, 0.06);
    inner.position.set(side * 0.3, 1.68, 0.06);
    g.add(ear, inner);
  }
  const nose = new THREE.Mesh(sphereGeo, stdMat(0.95, 0.6, 0.72));
  nose.scale.setScalar(0.06);
  nose.position.set(0, 0.58, 0.62);
  g.add(body, nose);
  addEye(g, -0.22, 0.84, 0.56);
  addEye(g, 0.22, 0.84, 0.56);
  addBlush(g, -0.4, 0.66, 0.52, 0xf2b8c6);
  addBlush(g, 0.4, 0.66, 0.52, 0xf2b8c6);
  return g;
}

/** 🎃 南瓜小子：橙扁瓜身 + 瓜棱沟 + 绿瓜蒂，万圣节同款 */
function buildPumpkin(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.07, 0.82, 0.55);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.3, 1.02, 1.3);
  body.position.y = 0.56;
  // 瓜棱：两条环绕的细环（压扁 torus 近似用细柱圈叠在球上不行——用两条竖沟的深色细球贴面表达）
  for (const off of [-0.44, 0.44]) {
    for (let i = -1; i <= 1; i++) {
      const ridge = new THREE.Mesh(sphereGeo, stdMat(0.07, 0.82, 0.42));
      ridge.scale.set(0.05, 0.5, 0.05);
      ridge.position.set(off, 0.6, i * 0.3);
      g.add(ridge);
    }
  }
  const stem = new THREE.Mesh(cylGeo, stdMat(0.3, 0.6, 0.42));
  stem.scale.set(0.14, 0.26, 0.14);
  stem.position.y = 1.16;
  stem.rotation.z = 0.2;
  g.add(body, stem);
  // 三角眼 + 锯齿嘴用黑豆球表达（保持圆润不尖角）
  addEye(g, -0.24, 0.7, 0.56);
  addEye(g, 0.24, 0.7, 0.56);
  const mouth = new THREE.Mesh(sphereGeo, stdMat(0, 0, 0.15));
  mouth.scale.set(0.3, 0.05, 0.03);
  mouth.position.set(0, 0.4, 0.58);
  g.add(mouth);
  return g;
}

/** 🫐 蓝莓宝宝：深蓝圆果 + 顶上果蒂星冠，冷色高辨识 */
function buildBerry(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.66, 0.75, 0.45);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.24, 1.22, 1.24);
  body.position.y = 0.66;
  // 果蒂冠：顶上五角星感的五颗小尖锥围一圈
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const tip = new THREE.Mesh(coneGeo, stdMat(0.66, 0.75, 0.32));
    tip.scale.set(0.1, 0.2, 0.1);
    tip.position.set(Math.cos(a) * 0.16, 1.34, Math.sin(a) * 0.16);
    g.add(tip);
  }
  const calyx = new THREE.Mesh(sphereGeo, stdMat(0.66, 0.75, 0.28));
  calyx.scale.set(0.16, 0.1, 0.16);
  calyx.position.y = 1.32;
  g.add(body, calyx);
  addEye(g, -0.24, 0.86, 0.56);
  addEye(g, 0.24, 0.86, 0.56);
  addBlush(g, -0.42, 0.68, 0.5, 0xd7b8e8);
  addBlush(g, 0.42, 0.68, 0.5, 0xd7b8e8);
  return g;
}

/** 🍋 柠檬精：亮黄椭圆果 + 两端果脐 + 得意眯眼 */
function buildLemon(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.13, 0.9, 0.6);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.05, 1.3, 1.05);
  body.position.y = 0.68;
  // 两端果脐：顶/底小凸点
  for (const y of [1.36, 0.06]) {
    const nub = new THREE.Mesh(sphereGeo, bodyMat);
    nub.scale.set(0.14, 0.1, 0.14);
    nub.position.y = y;
    g.add(nub);
  }
  const leaf = new THREE.Mesh(coneGeo, stdMat(0.29, 0.6, 0.5));
  leaf.scale.set(0.16, 0.3, 0.16);
  leaf.position.set(0.14, 1.44, 0);
  leaf.rotation.z = -0.6;
  g.add(body, leaf);
  // 得意眯眼：弯弯黑弧 + 鼓腮
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(sphereGeo, stdMat(0, 0, 0.15));
    eye.scale.set(0.1, 0.03, 0.03);
    eye.position.set(side * 0.24, 0.88, 0.56);
    eye.rotation.z = side * 0.4;
    g.add(eye);
  }
  const mouth = new THREE.Mesh(sphereGeo, stdMat(0, 0, 0.15));
  mouth.scale.set(0.12, 0.16, 0.04);
  mouth.position.set(0, 0.68, 0.6);
  g.add(mouth);
  addBlush(g, -0.4, 0.7, 0.52, 0xffd9a0);
  addBlush(g, 0.4, 0.7, 0.52, 0xffd9a0);
  return g;
}

/** 🍬 糖果粒粒：裹糖纸的糖果——两头拧起的糖纸耳 + 彩条腰带 */
function buildCandy(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.0, 0.78, 0.62); // 正红糖果
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.1, 1.34, 1.1);
  body.position.y = 0.7;
  // 两头拧起的糖纸耳：左右两束压扁扇（三根细锥并排，微上扬增加高度层次）
  for (const side of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      const fold = new THREE.Mesh(coneGeo, stdMat(0.0, 0.72, 0.52));
      fold.scale.set(0.09, 0.32, 0.09);
      fold.position.set(side * 0.66, 0.72 + i * 0.12, 0);
      fold.rotation.z = side * (Math.PI / 2 + i * 0.3);
      g.add(fold);
    }
  }
  // 彩条腰带：三条黄色细环带（球腰叠片表达条纹）
  for (let i = -1; i <= 1; i++) {
    const stripe = new THREE.Mesh(sphereGeo, stdMat(0.13, 0.85, 0.6));
    stripe.scale.set(0.58, 0.06, 0.58);
    stripe.position.set(0, 0.7 + i * 0.2, 0);
    g.add(stripe);
  }
  g.add(body);
  addEye(g, -0.2, 0.98, 0.56);
  addEye(g, 0.2, 0.98, 0.56);
  addBlush(g, -0.38, 0.8, 0.52);
  addBlush(g, 0.38, 0.8, 0.52);
  return g;
}

/** 🍑 蜜桃团团：粉桃身 + 顶上桃叶 + 渐变腮红超大 */
function buildPeach(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.96, 0.78, 0.72);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.26, 1.18, 1.26);
  body.position.y = 0.64;
  // 桃沟：正面一条浅弧（细长压扁球竖贴）
  const crease = new THREE.Mesh(sphereGeo, stdMat(0.96, 0.8, 0.62));
  crease.scale.set(0.05, 0.5, 0.03);
  crease.position.set(0, 0.7, 0.62);
  crease.rotation.z = 0.12;
  const leafA = new THREE.Mesh(coneGeo, stdMat(0.35, 0.62, 0.5));
  leafA.scale.set(0.2, 0.34, 0.1);
  leafA.position.set(-0.14, 1.28, 0);
  leafA.rotation.z = 0.7;
  const leafB = new THREE.Mesh(coneGeo, stdMat(0.35, 0.62, 0.5));
  leafB.scale.set(0.2, 0.34, 0.1);
  leafB.position.set(0.14, 1.28, 0);
  leafB.rotation.z = -0.7;
  g.add(body, crease, leafA, leafB);
  addEye(g, -0.22, 0.86, 0.58);
  addEye(g, 0.22, 0.86, 0.58);
  addBlush(g, -0.46, 0.66, 0.5, 0xffb1c9);
  addBlush(g, 0.46, 0.66, 0.5, 0xffb1c9);
  return g;
}

/** 🍉 西瓜小方：绿皮红瓤方墩——方块身 + 顶面红瓤 + 黑籽 */
function buildMelony(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(rBoxGeo, stdMat(0.35, 0.75, 0.48));
  body.scale.set(1.1, 1.42, 1.1);
  body.position.y = 0.71;
  // 咬开顶：顶面红瓤片（薄方片盖顶）+ 三颗黑籽
  const flesh = new THREE.Mesh(rBoxGeo, stdMat(0.99, 0.78, 0.6));
  flesh.scale.set(0.94, 0.06, 0.94);
  flesh.position.y = 1.44;
  g.add(body, flesh);
  for (const [sx, sz] of [[-0.2, -0.14], [0.22, 0.1], [0.02, -0.26]]) {
    const seed = new THREE.Mesh(sphereGeo, stdMat(0, 0, 0.12));
    seed.scale.set(0.05, 0.04, 0.05);
    seed.position.set(sx, 1.48, sz);
    g.add(seed);
  }
  addEye(g, -0.2, 0.94, 0.56);
  addEye(g, 0.2, 0.94, 0.56);
  addBlush(g, -0.42, 0.7, 0.52);
  addBlush(g, 0.42, 0.7, 0.52);
  return g;
}

/** 🐼 熊猫竹竹：白团黑耳黑眼圈 + 抱一根竹子 */
function buildPanda(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.12, 0.06, 0.94);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.3, 1.3, 1.3);
  body.position.y = 0.68;
  // 黑耳：两颗黑球贴头顶
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(sphereGeo, stdMat(0.55, 0.06, 0.12));
    ear.scale.setScalar(0.22);
    ear.position.set(side * 0.4, 1.4, 0);
    g.add(ear);
  }
  // 黑眼圈：斜压黑椭圆托白眼球
  for (const side of [-1, 1]) {
    const patch = new THREE.Mesh(sphereGeo, stdMat(0.55, 0.06, 0.12));
    patch.scale.set(0.16, 0.2, 0.06);
    patch.position.set(side * 0.24, 1.0, 0.56);
    patch.rotation.z = side * -0.3;
    g.add(patch);
  }
  // 抱竹：身前一根绿竹 + 竹节
  const bamboo = new THREE.Mesh(cylGeo, stdMat(0.29, 0.62, 0.52));
  bamboo.scale.set(0.12, 1.0, 0.12);
  bamboo.position.set(0, 0.55, 0.6);
  const joint = new THREE.Mesh(cylGeo, stdMat(0.29, 0.62, 0.38));
  joint.scale.set(0.16, 0.05, 0.16);
  joint.position.set(0, 0.82, 0.6);
  g.add(body, bamboo, joint);
  addEye(g, -0.24, 1.0, 0.6, 0.85);
  addEye(g, 0.24, 1.0, 0.6, 0.85);
  addBlush(g, -0.44, 0.82, 0.52, 0xf2c9d4);
  addBlush(g, 0.44, 0.82, 0.52, 0xf2c9d4);
  return g;
}

/** ⭐ 星星闪闪：金黄五角星团（锥齿星芒 + 圆脸心），夜空收尾款 */
function buildStar(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.12, 0.92, 0.62, { emissive: 0xffc94d, emissiveIntensity: 0.25 });
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.2, 1.2, 1.0);
  body.position.y = 0.72;
  // 星芒：五颗尖锥绕头顶一圈 + 顶尖一颗
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const spike = new THREE.Mesh(coneGeo, bodyMat);
    spike.scale.set(0.12, 0.34, 0.12);
    spike.position.set(Math.cos(a) * 0.5, 0.72 + Math.sin(a) * 0.5, -0.1);
    spike.rotation.z = a + Math.PI / 2;
    g.add(spike);
  }
  const top = new THREE.Mesh(coneGeo, bodyMat);
  top.scale.set(0.12, 0.3, 0.12);
  top.position.y = 1.42;
  g.add(body, top);
  addEye(g, -0.2, 0.84, 0.5);
  addEye(g, 0.2, 0.84, 0.5);
  addBlush(g, -0.38, 0.66, 0.48, 0xffb26b);
  addBlush(g, 0.38, 0.66, 0.48, 0xffb26b);
  return g;
}

/** 🧙 小魔法师：紫袍团 + 尖顶帽（帽檐 + 帽尖弯钩）+ 星点 */
function buildWizard(): THREE.Group {
  const g = new THREE.Group();
  const robeMat = stdMat(0.72, 0.62, 0.52);
  const body = new THREE.Mesh(sphereGeo, robeMat);
  body.scale.set(1.16, 1.24, 1.16);
  body.position.y = 0.6;
  // 帽：宽檐薄盘 + 高尖（尖端小弯球）
  const brim = new THREE.Mesh(cylGeo, stdMat(0.72, 0.68, 0.42));
  brim.scale.set(0.62, 0.07, 0.62);
  brim.position.y = 1.24;
  const cone = new THREE.Mesh(coneGeo, stdMat(0.72, 0.68, 0.42));
  cone.scale.set(0.44, 0.62, 0.44);
  cone.position.y = 1.28;
  const tip = new THREE.Mesh(sphereGeo, stdMat(0.72, 0.68, 0.36));
  tip.scale.setScalar(0.12);
  tip.position.set(0.16, 1.96, 0);
  // 帽上星点：两颗小金星
  const starMat = stdMat(0.12, 0.9, 0.66, { emissive: 0xffe08a, emissiveIntensity: 0.5 });
  const dot1 = new THREE.Mesh(sphereGeo, starMat);
  dot1.scale.setScalar(0.06);
  dot1.position.set(-0.14, 1.44, 0.3);
  const dot2 = new THREE.Mesh(sphereGeo, starMat);
  dot2.scale.setScalar(0.05);
  dot2.position.set(0.16, 1.6, 0.24);
  // 腰带：金细环
  const belt = new THREE.Mesh(sphereGeo, stdMat(0.12, 0.8, 0.55));
  belt.scale.set(0.6, 0.05, 0.6);
  belt.position.y = 0.82;
  g.add(body, brim, cone, tip, dot1, dot2, belt);
  addEye(g, -0.2, 0.9, 0.56);
  addEye(g, 0.2, 0.9, 0.56);
  addBlush(g, -0.38, 0.72, 0.5, 0xe8b8f2);
  addBlush(g, 0.38, 0.72, 0.5, 0xe8b8f2);
  return g;
}

/** 🦊 火焰狐狸：橙红团 + 尖耳（内耳深色）+ 大尾巴（白尾尖） */
function buildFox(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.06, 0.85, 0.58);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.16, 1.18, 1.16);
  body.position.y = 0.64;
  const head = new THREE.Mesh(sphereGeo, bodyMat);
  head.scale.set(0.8, 0.72, 0.8);
  head.position.y = 1.52;
  // 尖耳（内耳深）+ 白吻
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(coneGeo, bodyMat);
    ear.scale.set(0.26, 0.42, 0.16);
    ear.position.set(side * 0.24, 2.0, 0);
    ear.rotation.z = -side * 0.22;
    const inner = new THREE.Mesh(coneGeo, stdMat(0.05, 0.7, 0.34));
    inner.scale.set(0.14, 0.26, 0.1);
    inner.position.set(side * 0.24, 2.02, 0.06);
    inner.rotation.z = -side * 0.22;
    g.add(ear, inner);
  }
  const snout = new THREE.Mesh(sphereGeo, stdMat(0.1, 0.35, 0.94));
  snout.scale.set(0.3, 0.2, 0.18);
  snout.position.set(0, 1.42, 0.4);
  const nose = new THREE.Mesh(sphereGeo, stdMat(0.55, 0.06, 0.12));
  nose.scale.setScalar(0.06);
  nose.position.set(0, 1.46, 0.56);
  // 大尾巴：斜后上的橙锥 + 白尾尖球
  const tail = new THREE.Mesh(coneGeo, bodyMat);
  tail.scale.set(0.34, 0.8, 0.34);
  tail.position.set(0, 0.85, -0.55);
  tail.rotation.x = -0.9;
  const tailTip = new THREE.Mesh(sphereGeo, stdMat(0.1, 0.35, 0.94));
  tailTip.scale.setScalar(0.18);
  tailTip.position.set(0, 1.15, -0.82);
  g.add(body, head, snout, nose, tail, tailTip);
  addEye(g, -0.18, 1.6, 0.34, 0.9);
  addEye(g, 0.18, 1.6, 0.34, 0.9);
  addBlush(g, -0.32, 1.44, 0.32, 0xffc4a3);
  addBlush(g, 0.32, 1.44, 0.32, 0xffc4a3);
  return g;
}

/** 🐉 小龙咩咩：青绿龙 + 背鳍三小脊 + 圆角 + 小翼，吉祥物款 */
function buildDragon(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = stdMat(0.45, 0.72, 0.5);
  const body = new THREE.Mesh(sphereGeo, bodyMat);
  body.scale.set(1.2, 1.2, 1.2);
  body.position.y = 0.66;
  // 背鳍：脊背三颗渐小的圆脊
  for (const [y, s] of [[1.3, 0.16], [1.0, 0.13], [0.7, 0.1]]) {
    const fin = new THREE.Mesh(coneGeo, stdMat(0.02, 0.75, 0.55));
    fin.scale.set(0.1, s * 1.6, 0.1);
    fin.position.set(0, y, -0.5);
    g.add(fin);
  }
  // 小角：头顶两支鹿角感的圆头小柱
  for (const side of [-1, 1]) {
    const horn = new THREE.Mesh(cylGeo, stdMat(0.98, 0.55, 0.66));
    horn.scale.set(0.06, 0.28, 0.06);
    horn.position.set(side * 0.2, 1.44, 0.1);
    horn.rotation.z = side * 0.3;
    const knob = new THREE.Mesh(sphereGeo, stdMat(0.98, 0.55, 0.66));
    knob.scale.setScalar(0.07);
    knob.position.set(side * 0.28, 1.6, 0.1);
    g.add(horn, knob);
  }
  // 鼻孔：两颗小深点（龙吻部）
  const snout = new THREE.Mesh(sphereGeo, stdMat(0.45, 0.72, 0.62));
  snout.scale.set(0.3, 0.2, 0.16);
  snout.position.set(0, 0.52, 0.58);
  g.add(body, snout);
  addEye(g, -0.22, 0.9, 0.56);
  addEye(g, 0.22, 0.9, 0.56);
  addBlush(g, -0.42, 0.72, 0.52, 0xb8f2dc);
  addBlush(g, 0.42, 0.72, 0.52, 0xb8f2dc);
  return g;
}

const BUILDERS: Record<string, () => THREE.Group> = {
  coal: buildCoal,
  pengu: buildPengu,
  dango: buildDango,
  chick: buildChick,
  piggy: buildPiggy,
  cat: buildCat,
  bunny: buildBunny,
  frog: buildFrog,
  pumpkin: buildPumpkin,
  berry: buildBerry,
  lemon: buildLemon,
  bot: buildBot,
  ghost: buildGhost,
  candy: buildCandy,
  peach: buildPeach,
  melony: buildMelony,
  panda: buildPanda,
  star: buildStar,
  wizard: buildWizard,
  fox: buildFox,
  dragon: buildDragon,
};

/** 各皮肤主色（气球爆开特效用），与建模保持同色系 */
const SKIN_COLORS: Record<string, number> = {
  coal: 0x3a3648,
  pengu: 0x5a8be0,
  dango: 0xff7eb0,
  chick: 0xff4a52,
  piggy: 0xff9ec4,
  cat: 0x5a9bff,
  bunny: 0xf0e6f7,
  frog: 0x3ddc5e,
  pumpkin: 0xff8c2e,
  berry: 0x5a6fd9,
  lemon: 0xffe14d,
  bot: 0xd9e6f2,
  ghost: 0x7ceaff,
  candy: 0xf2455c,
  peach: 0xffb3c8,
  melony: 0x53c25c,
  panda: 0xf2f2f0,
  star: 0xffd24d,
  wizard: 0xa86ee0,
  fox: 0xf2701e,
  dragon: 0x4ecf8a,
};

/** 皮肤主色（死亡气球爆开的碎屑色），未知 id 回落默认款 */
export function skinColor(id: string): number {
  return SKIN_COLORS[id] ?? SKIN_COLORS.coal!;
}

/** 构建皮肤网格（脚底 y=0），未知 id 回落默认款。影子由柔影模块统一接管（jump-shadow.ts） */
export function buildSkin(id: string): THREE.Group {
  const build = BUILDERS[id] ?? BUILDERS.coal!;
  return build();
}
