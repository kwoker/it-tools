  import * as THREE from 'three';
  import { CONFIG as C } from '../../games/jump/config';
  import { chargePower, createState, release, startCharge, tick } from '../../games/jump/engine';
  import { loadProgress, record, saveSkin } from '../../games/jump/progress';
  import { webStore } from '../../games/jump/storage';
  import { SKINS, skinById } from '../../games/jump/skins';
  import type { CenterEvent, GameState, Tile } from '../../games/jump/types';
  import { makeBlockMesh, makeDecor, createPrewarmGroup, type DecorVis } from '../../scripts/toys/jump-visuals';
  import { buildSkin, skinColor } from '../../scripts/toys/jump-skins';
  import { createFx } from '../../scripts/toys/jump-fx';
  import { createFloaters } from '../../scripts/toys/jump-floaters';
  import { createShadowBlob, makeSoftShadow, placeShadow, shadowOpacity } from '../../scripts/toys/jump-shadow';

  // ---------- DOM ----------
  const $ = (id: string) => document.getElementById(id)!;
  const stage = $('jp-stage');
  const canvas = $('jp-canvas') as HTMLCanvasElement;
  const elScore = $('jp-score');
  const elBigScore = $('jp-big-score');
  const elBest = $('jp-best');
  const elCombo = $('jp-combo');
  const elHint = $('jp-hint');
  const elPower = $('jp-power');
  const elPowerI = $('jp-power-i');
  const elToast = $('jp-toast');
  const elOver = $('jp-over');
  const elOverCause = $('jp-over-cause');
  const elOverScore = $('jp-over-score');
  const elOverBest = $('jp-over-best');
  const rest = $('jp-rest');
  const elSound = $('jp-sound');
  const elSkins = $('jp-skins');
  const elSkinView = $('jp-skin-view') as HTMLCanvasElement;
  const elSkinName = $('jp-skin-name');
  const elSkinTip = $('jp-skin-tip');
  const elSkinGrid = $('jp-skin-grid');
  const elSettings = $('jp-settings');

  const ROAST: Record<string, string> = {
    short: '还没跳到块上就落地了——这次 commit 连编译都没过。',
    overshoot: '用力过猛，直接把下一块踩穿过去了。',
    side: '横向歪出块面，被 Code Review 打回来了。',
    fell: '飞得连 issue 都复现不了，查无此人。',
  };

  // ---------- 进度 ----------
  let progress = loadProgress(webStore);
  elBest.textContent = String(progress.best);

  // ---------- 状态 ----------
  let s: GameState = createState((Math.random() * 0xffffffff) >>> 0);
  let jumpsThisRun = 0;
  let charging = false;
  let hintShown = true;
  let pendingLanding: CenterEvent | 'land' | null = null;
  let pendingBlockSync = false;
  let pendingFloat = 0; // 待飘的总分（延后一帧随反馈出现：落地帧只留物理冲击）
  let flightT = 0; // 本次飞行已历时（驱动空翻动画）
  let fallSpin = 0; // 坠落翻滚累计角度（驱动摔倒姿态）
  const fallAxis = new THREE.Vector3(0, 0, 1); // 坠落翻滚轴（每次 fall 事件按运动方向刷新）
  const spinAxis = new THREE.Vector3(); // 空翻轴复用向量（免每帧 new 产生 GC 抖动）
  const Y_UP = new THREE.Vector3(0, 1, 0); // 本地系变换的旋转基准轴
  let chargeP = 0; // 当前蓄力比例（渲染层缓存）
  let fullPulse = 0; // 满格后能量脉冲抖动（渲染层纯视觉）
  let fullPulsed = false; // 蓄力满格提示只发一次
  let playerYaw = Math.PI / 2; // 小人朝向平滑插值（开局 dir=(1,0) → yaw=π/2）
  let smoothScore = 0; // 地面渐变用的平滑分数（指数逼近 s.score，颜色连续无跳变）
  let bgDrift = 0; // 背景 UV 漂移累计秒（复刻原 CSS 40s 椭圆轨道）

  // ---------- 音效（WebAudio 本地合成，零音频文件） ----------
  let AC: AudioContext | null = null;
  let chargeOsc: OscillatorNode | null = null;
  let chargeGain: GainNode | null = null;
  let muted = false;
  const ensureAC = () => {
    try {
      if (!AC) {
        const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (Ctor) AC = new Ctor();
      }
      if (AC && AC.state === 'suspended') void AC.resume();
    } catch { /* 无音频环境忽略 */ }
  };
  function beep(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    if (!AC || muted) return;
    try {
      const t0 = AC.currentTime + delay;
      const o = AC.createOscillator();
      const g = AC.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t0);
      o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g).connect(AC.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    } catch { /* 忽略 */ }
  }
  function chargeSoundStart() {
    if (!AC || muted) return;
    try {
      chargeOsc = AC.createOscillator();
      chargeGain = AC.createGain();
      chargeOsc.type = 'sine';
      chargeOsc.frequency.value = 180;
      chargeGain.gain.value = 0.045;
      chargeOsc.connect(chargeGain).connect(AC.destination);
      chargeOsc.start();
    } catch { chargeOsc = null; }
  }
  function chargeSoundStop() {
    try { chargeOsc?.stop(); } catch { /* 忽略 */ }
    chargeOsc = null;
    chargeGain = null;
  }
  elSound.addEventListener('click', () => {
    muted = !muted;
    elSound.textContent = muted ? '🔇 音效：关' : '🔊 音效：开';
    if (muted) chargeSoundStop();
  });

  // 触感反馈：Android 走 navigator.vibrate 真震动；iOS 网页无震动 API，靠按压压缩与音效补足手感
  const vibrate = (pattern: number | number[]) => {
    try { navigator.vibrate?.(pattern); } catch { /* 忽略 */ }
  };

  /** 气球「啪」：白噪声急衰减 + 低频闷响，橡胶炸开感（死亡特效音） */
  function popSound() {
    if (!AC || muted) return;
    try {
      const buf = AC.createBuffer(1, Math.floor(AC.sampleRate * 0.14), AC.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        const k = 1 - i / data.length;
        data[i] = (Math.random() * 2 - 1) * k * k;
      }
      const src = AC.createBufferSource();
      src.buffer = buf;
      const g = AC.createGain();
      g.gain.value = 0.3;
      src.connect(g).connect(AC.destination);
      src.start();
      beep('sine', 190, 55, 0.22, 0.22); // 闷响尾音
    } catch { /* 忽略 */ }
  }

  // ---------- three.js 场景 ----------
  // 全场景柔影体系（jump-shadow.ts）：shadowMap 整体关闭，所有物体（柱子/装饰/彩蛋柱/小人）
  // 统一贴柔影圆片——边缘羽化柔和、浓淡大小随高度、方向沿光照偏移；
  // 每帧省掉整个场景的阴影 pass 重绘，柔影只是共享几何/纹理的透明面片（净减少开销）
  // alpha:false（不透明画布）：残余闪屏的结构性根治——alpha 画布每帧与 CSS 背景层做
  // 透明混合，移动端合成器对半透明 WebGL 画布有偶发闪帧问题；背景改为在场景内绘制后
  // 画布变成普通不透明层，彻底脱离 CSS 合成混合
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // 电影级色调映射：高光柔和、颜色过渡不生硬
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();

  // 正交相机 = 跳一跳同款"假 3D 看真 3D"等轴测视角
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600);
  const CAM_PITCH = (40 * Math.PI) / 180; // 俯角 40°：块面与侧面比例最接近原版
  const CAM_DIST = 160;

  // 环境光占比调高、直射光调低：整体更"奶油"。光向 (+40, +70, +26) 同时是柔影偏移的依据
  scene.add(new THREE.HemisphereLight(0xeaf4ff, 0xcabfae, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 1.35);
  sun.position.set(40, 70, 26);
  scene.add(sun, sun.target);

  // 地面：大平面。色相随游戏进程在五个柔和大地色之间循环插值——缓解久玩视觉疲劳；
  // 五档色相均匀分布（档距 0.2 跨全色相）：循环首尾衔接处与段间过渡完全同构，走完一轮
  // 从头再来无接缝感；饱和度 0.30~0.36 仍明显低于柱体 S0.46（ACES 去饱和后更低），
  // 明度档间错开 0.78~0.84——人眼对明度差最敏感，档间差异靠明度而非纯色相（二十轮教训）；
  // 二十六轮整体提亮提鲜（原 S0.22~0.26/L0.70~0.77 偏灰闷，用户实测）
  const GROUND_STOPS = [
    { h: 0.08, s: 0.34, l: 0.84 }, // 暖米黄
    { h: 0.28, s: 0.36, l: 0.79 }, // 淡草绿
    { h: 0.48, s: 0.32, l: 0.82 }, // 淡青碧
    { h: 0.68, s: 0.32, l: 0.78 }, // 淡雾蓝
    { h: 0.88, s: 0.34, l: 0.81 }, // 淡紫粉
  ];
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.MeshStandardMaterial({ color: 0xd8d2c7, roughness: 1 }),
  );
  const groundMat = ground.material as THREE.MeshStandardMaterial; // 地面色每帧插值的写入目标
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  scene.add(ground);

  // ---------- 背景柔渐变（原 CSS #jp-bg 三色块搬进场景） ----------
  // 烘焙复刻原三块 radial-gradient 叠 0.72 不透明度的合成结果；平面挂在相机上，
  // 尺寸随 resize 对齐可视区（纹理构图按视口比例画，任何窗口形状下构图一致）；
  // 纹理 UV 极慢椭圆漂移保留原 40s 轨道动效（RepeatWrapping 边缘全是底色，平移无缝）
  function bakeBackground(): THREE.CanvasTexture {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#dde8f0'; // 兜底底色（原 #jp-stage 纯色）
    ctx.fillRect(0, 0, 512, 512);
    // 位置/半径按原 CSS vmax 构图比例换算：a 左上青蓝 / b 右下暖黄 / c 中下草绿
    const blobs = [
      { x: 0.22, y: 0.2, r: 0.5, color: 'hsl(200 62% 74%)' },
      { x: 0.8, y: 0.76, r: 0.46, color: 'hsl(38 55% 76%)' },
      { x: 0.56, y: 0.6, r: 0.36, color: 'hsl(150 45% 78%)' },
    ];
    ctx.globalAlpha = 0.72;
    for (const b of blobs) {
      const g = ctx.createRadialGradient(b.x * 512, b.y * 512, 0, b.x * 512, b.y * 512, b.r * 512);
      g.addColorStop(0, b.color);
      g.addColorStop(0.7, 'rgba(221, 232, 240, 0)'); // 与原 CSS「transparent 70%」一致；透明段带底色相防灰边
      g.addColorStop(1, 'rgba(221, 232, 240, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; // UV 漂移平移用，边缘底色无缝
    return tex;
  }
  const bgTexture = bakeBackground();
  const bgPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: bgTexture, depthTest: false, depthWrite: false, toneMapped: false }),
  );
  bgPlane.renderOrder = -1; // 最先画，永远垫底
  bgPlane.frustumCulled = false;
  bgPlane.position.z = -500; // 相机本地坐标：贴着远裁剪面之前
  camera.add(bgPlane);
  scene.add(camera); // 相机子物体要参与渲染，相机必须挂进场景

  // ---------- 块网格：以 Tile 对象为键，引擎裁剪数组不影响映射 ----------
  interface BlockVis { mesh: THREE.Object3D; shadow: THREE.Mesh; shadowMat: THREE.MeshBasicMaterial; squash: number; vel: number; born: number; }
  const blockMap = new Map<Tile, BlockVis>();
  const decorMap = new Map<Tile, DecorVis>(); // 路旁装饰与块同生共死（共享材质，只摘不 dispose 柱体件；柔影材质独立 dispose）

  /** 摘掉装饰并释放其柔影材质（柱体/装饰件的材质与几何全共享，不 dispose） */
  function removeDecor(t: Tile) {
    const decor = decorMap.get(t);
    if (!decor) return;
    scene.remove(decor.node);
    decor.shadowMat.dispose(); // 柔影材质逐装饰新建，须释放（同皮肤材质先例）；共享纹理/程序不受影响
    decorMap.delete(t);
  }

  /** 逐网格释放皮肤/预览的独有材质（换皮时 dispose 旧材质）。块体与装饰材质已全部
   *  模块级共享，不走此函数——dispose 共享材质会把编译好的 GL 程序引用一并释放，造成重编译 */
  function disposeMesh(obj: THREE.Object3D) {
    obj.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.dispose();
      }
    });
  }

  /** 装饰落点是否撞到任何在场块（含冠幅外扩 1.8）：
   * 转向 90° 后，前一块的路旁装饰会恰好落在新路径的块位上（用户实测「树长在格子上」），撞上宁可不摆 */
  function decorHitsAnyTile(dx: number, dz: number): boolean {
    for (const t2 of s.tiles) {
      const clearR = t2.r + 1.8;
      if (Math.hypot(dx - t2.cx, dz - t2.cz) < clearR) return true;
    }
    return false;
  }

  function syncBlocks() {
    for (const t of s.tiles) {
      if (blockMap.has(t)) continue;
      const mesh = makeBlockMesh(t);
      mesh.position.set(t.cx, 0, t.cz);
      scene.add(mesh);
      // 块柔影贴片：随块高定浓淡，每帧跟随压缩/回弹动画（块循环里 placeShadow）
      const shadow = makeSoftShadow(shadowOpacity(t.h));
      scene.add(shadow);
      blockMap.set(t, { mesh, shadow, shadowMat: shadow.material as THREE.MeshBasicMaterial, squash: 1, vel: 0, born: performance.now() });
      const decor = makeDecor(t, s.dirX, s.dirZ);
      if (decor && !decorHitsAnyTile(decor.node.position.x, decor.node.position.z)) {
        scene.add(decor.node);
        decorMap.set(t, decor);
      }
      // 反向防穿模：转向后新方向的块是「后来者」，旧装饰创建时它还没生成——
      // 新块撞上已有装饰时直接摘掉旧装饰（块在视野前方弹出的瞬间，摘旁侧装饰无感知）
      for (const [ot] of decorMap) {
        if (ot === t) continue;
        const od = decorMap.get(ot)!;
        if (Math.hypot(od.node.position.x - t.cx, od.node.position.z - t.cz) < t.r + 1.8) {
          removeDecor(ot);
        }
      }
    }
    // 引擎裁掉的块连装饰一起移出场景（柱体/装饰材质几何全部共享，只摘不 dispose，
    // dispose 共享材质会释放 GL 程序引用导致下次落地重新编译着色器；柔影材质除外）
    for (const [t, vis] of blockMap) {
      if (!s.tiles.includes(t)) {
        scene.remove(vis.mesh);
        scene.remove(vis.shadow);
        vis.shadowMat.dispose();
        removeDecor(t);
        blockMap.delete(t);
      }
    }
  }

  // ---------- 玩家：外层位置/压缩、中层腰部空翻轴、内层皮肤网格 ----------
  // 建模约定见 jump-skins.ts 头注释（宽 ≤1.3、脚底 y=0），空翻轴统一在外层处理
  const player = new THREE.Group(); // 外层：位置 + 朝向 + 压缩
  const spinner = new THREE.Group(); // 中层：绕腰部空翻（轴在重心，不甩脚）
  spinner.position.y = 1.1; // 空翻轴 = 腰部
  player.add(spinner);
  const lift = new THREE.Group(); // 内层：把皮肤网格抬回原高度
  lift.position.y = -1.1;
  spinner.add(lift);
  player.scale.setScalar(1.5);
  scene.add(player);
  let playerSquash = 1;
  let playerVel = 0;

  /** 当前皮肤网格（换皮时 dispose 旧材质，几何共享不 dispose） */
  let skinMesh: THREE.Object3D | null = null;
  function setSkin(id: string) {
    if (skinMesh) {
      lift.remove(skinMesh);
      disposeMesh(skinMesh);
    }
    skinMesh = buildSkin(id);
    lift.add(skinMesh);
  }
  setSkin(progress.skin);

  // ---------- 小人柔影（blob：边缘柔和、随高度变大小浓淡、方向沿光照，见 jump-shadow.ts） ----------
  const shadowBlob = createShadowBlob(scene);

  // ---------- 粒子特效（尘土 + 死亡气球爆开 + 白闪，见 jump-fx.ts） ----------
  const fx = createFx(scene);

  // ---------- 主角头顶飘分（center/bonus 加分在人物头顶升起，见 jump-floaters.ts） ----------
  const floaters = createFloaters(scene);

  // ---------- PERFECT 光环（一个复用网格） ----------
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.07, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);
  let ringT = 1;

  function prewarmScene() {
    const t0 = performance.now();
    // 实绘会建立顶点缓冲、绑定状态和阴影程序。使用同一个默认帧缓冲区，
    // 避免离屏 RenderTarget 改变输出色空间或色调映射，从而预热到另一套程序。
    const assets = createPrewarmGroup();
    const fxSamples = [...fx.warmupMeshes, floaters.prewarm(renderer), ring, shadowBlob.mesh];
    scene.add(assets);
    const culling = fxSamples.map((obj) => obj.frustumCulled);
    const showing = fxSamples.map((obj) => obj.visible); // 记录原可见态：柔影等常驻对象预热后要恢复显示
    for (const obj of fxSamples) {
      obj.visible = true;
      obj.frustumCulled = false;
    }
    renderer.setSize(32, 32, false);
    renderer.render(scene, camera);
    // 飘分纹理逐张真实采样：initTexture 只保证 GL 上传，移动端驱动仍会把「首次采样/提交」
    // 的摊销成本拖到第一次真正绘制该纹理的帧（实测 = 第一次连击的 +2 飘字帧卡顿）
    floaters.prewarmSample(renderer, scene, camera);
    // 全尺寸连击帧合成（对照实验落地为修复）：32×32 只覆盖程序/纹理级开销，
    // 环/扬尘/飘字在真实分辨率画布上的「首次绘制」仍落在第一次连击那两帧。
    // 恢复真实尺寸后按真实落地流程把首连击同帧在场的每类对象各实绘两帧，成本整体前移到开局
    resize();
    fx.burstDust(0, 1, 0, 12); // 扬尘首次以 count>1 实绘（同程序，仅实例数不同）
    // 全尺寸下逐纹理再采样：32×32 的采样不覆盖「该纹理×真实分辨率缓冲」的驱动级首采样摊销，
    // 全尺寸帧里 sprite 只停在最后一张纹理上——+2 的首次采样曾漏到首连击飘字帧（渲染回归实测）
    floaters.prewarmSample(renderer, scene, camera);
    renderer.render(scene, camera);
    renderer.render(scene, camera); // 第二帧覆盖重绘路径
    scene.remove(assets);
    fxSamples.forEach((obj, i) => {
      obj.visible = showing[i]!;
      obj.frustumCulled = culling[i]!;
    });
    prewarmInfo.ms = performance.now() - t0; // 真机取证：核对预热耗时与执行时的缓冲尺寸
    prewarmInfo.w = canvas.width;
    prewarmInfo.h = canvas.height;
  }

  // ---------- 镜头：一格一格走（跳一跳原版口径） ----------
  // 蓄力/飞行中镜头纹丝不动；落地后构图目标更新为「当前块与下一块之间」，
  // 镜头指数阻尼滑过去；转向时方位角随构图一起转；死亡时低头看坠落点
  interface CamGoal { x: number; y: number; z: number; yaw: number; }
  const goal: CamGoal = { x: 0, y: 0, z: 0, yaw: 0 }; // 复用对象：computeFraming 原地写字段，免每次落地分配
  let cur: CamGoal = { x: 0, y: 0, z: 0, yaw: 0 };

  function computeFraming() {
    const a = s.tiles[s.idx]!;
    const b = s.tiles[Math.min(s.idx + 1, s.tiles.length - 1)]!;
    const dx = b.cx - a.cx;
    const dz = b.cz - a.cz;
    goal.x = a.cx + dx * 0.45; // 构图中心落在两块之间，当前块偏左下、下一块偏右上
    goal.z = a.cz + dz * 0.45;
    goal.y = Math.min(a.h, b.h) + 1.4;
    goal.yaw = Math.atan2(dx, dz) + Math.PI + Math.PI / 4; // 相机站路径侧后方 45°
  }

  const shortestAngle = (from: number, to: number) => {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  };

  function updateCamera(dt: number) {
    if (s.phase === 'falling' || s.phase === 'dead') {
      // 坠落/死亡：镜头中心跟到坠落点上方，低头看小黑人掉下去（原地改字段，免每帧对象分配）
      goal.x = s.px;
      goal.y = Math.max(2, s.py * 0.6 + 1.5);
      goal.z = s.pz;
    }
    const k = 1 - Math.exp(-dt * 4.2); // 位置阻尼（慢一档更顺滑）
    const ky = 1 - Math.exp(-dt * 3.2); // 转向阻尼更慢，转角从容不甩
    cur.x += (goal.x - cur.x) * k;
    cur.y += (goal.y - cur.y) * k;
    cur.z += (goal.z - cur.z) * k;
    cur.yaw += shortestAngle(cur.yaw, goal.yaw) * ky;

    const off = CAM_DIST * Math.cos(CAM_PITCH);
    camera.position.set(
      cur.x + Math.sin(cur.yaw) * off,
      cur.y + CAM_DIST * Math.sin(CAM_PITCH),
      cur.z + Math.cos(cur.yaw) * off,
    );
    camera.lookAt(cur.x, cur.y, cur.z);
    // 平行光跟构图中心走，阴影罩住可视区
    sun.position.set(cur.x + 40, 70, cur.z + 26);
    sun.target.position.set(cur.x, 0, cur.z);
  }

  // ---------- 尺寸（手机优先：竖屏保证横向装得下两块） ----------
  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    // 缓冲守卫：目标缓冲尺寸已就位就跳过（含预热 32×32 后的恢复路径）——
    // canvas.width 赋值即使同值也会重置绘图缓冲，ResizeObserver 抖动回调会造成闪帧
    if (canvas.width === Math.floor(w * dpr) && canvas.height === Math.floor(h * dpr)) return;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    const aspect = w / h;
    // 竖屏半宽至少 26 世界单位（装下最远两块），横屏半高至少 30（装下跳跃弧线）
    // 镜头推近：竖屏半宽 10 世界单位（主角宽 2 占屏约 20%），横屏保弧线高度
    const halfH = Math.max(11, 10 / aspect);
    camera.left = -halfH * aspect;
    camera.right = halfH * aspect;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.updateProjectionMatrix();
    // 背景平面盖住可视区（留 15% 余量），纹理构图始终铺满视野
    bgPlane.scale.set(halfH * aspect * 2 * 1.15, halfH * 2 * 1.15, 1);
  }
  new ResizeObserver(resize).observe(canvas);

  // ---------- HUD / 结算 ----------
  function syncHud() {
    elScore.textContent = String(s.score); // 大分数数字（左上角果冻块内的 <b id=jp-score>）
    elCombo.textContent = s.combo > 0 ? `×${2 ** Math.min(s.combo, C.centerCap)}` : '0';
  }

  const scoreAnimation = elBigScore.animate(
    [
      { transform: 'scale(1)' },
      { transform: 'scale(1.25)', offset: 0.35 },
      { transform: 'scale(0.94)', offset: 0.65 },
      { transform: 'scale(1)' },
    ],
    { duration: 400, easing: 'cubic-bezier(0.22, 1.6, 0.36, 1)' },
  );
  scoreAnimation.cancel();
  // 提前创建整段提示动画（弹出、停留、淡出），重播时直接操作同一个实例。
  const toastAnimation = elToast.animate(
    [
      { transform: 'translate(-50%, 0) scale(0.6)', opacity: 0 },
      { transform: 'translate(-50%, 0) scale(1.18)', opacity: 1, offset: 0.17 },
      { transform: 'translate(-50%, 0) scale(0.94)', opacity: 1, offset: 0.3 },
      { transform: 'translate(-50%, 0) scale(1)', opacity: 1, offset: 0.43 },
      { transform: 'translate(-50%, 0) scale(1)', opacity: 1, offset: 0.86 },
      { transform: 'translate(-50%, 0) scale(1)', opacity: 0 },
    ],
    { duration: 1050 },
  );
  toastAnimation.cancel();

  function toast(text: string) {
    if (elToast.textContent !== text) elToast.textContent = text;
    toastAnimation.currentTime = 0;
    toastAnimation.play();
  }

  function playLandingFeedback(landing: CenterEvent | 'land') {
    scoreAnimation.currentTime = 0;
    scoreAnimation.play();
    if (landing === 'land') {
      beep('triangle', 150, 90, 0.1, 0.14);
      vibrate(16);
    } else {
      // PERFECT 只留音效与震动：弹窗提示作用不大（用户拍板删除），连击分已有头顶飘字承担
      vibrate(s.combo >= 3 ? 34 : 22);
      beep('sine', 880, 880, 0.14, 0.12);
      beep('sine', 1318, 1318, 0.2, 0.12, 0.07);
    }
    // 彩蛋站桩规则不提前告知（用户拍板去掉提示条）：站桩进度由蓄力条倒计时默默呈现，
    // 站满才弹「彩蛋柱 +N」加分反馈
  }

  function showOver() {
    const { next, newBest } = record(webStore, progress, s.score, jumpsThisRun, s.maxCombo);
    progress = next;
    elBest.textContent = String(progress.best);
    elOverCause.textContent = ROAST[s.deathCause ?? 'fell'] ?? ROAST.fell!;
    elOverScore.textContent = String(s.score);
    elOverBest.textContent = newBest ? '🎉 新纪录！' : `历史最高 ${progress.best} 分`;
    elOver.hidden = false;
  }

  function restart() {
    for (const [, vis] of blockMap) {
      scene.remove(vis.mesh); // 块体材质共享，只摘不 dispose
      scene.remove(vis.shadow);
      vis.shadowMat.dispose(); // 柔影材质逐块新建，须释放
    }
    blockMap.clear();
    for (const t of [...decorMap.keys()]) removeDecor(t);
    decorMap.clear();
    s = createState((Math.random() * 0xffffffff) >>> 0);
    jumpsThisRun = 0;
    pendingLanding = null;
    pendingBlockSync = false;
    toastAnimation.cancel();
    scoreAnimation.cancel();
    flightT = 0;
    fallSpin = 0;
    pendingFloat = 0;
    playerYaw = Math.PI / 2; // 新局方向重置（开局 dir=(1,0)）
    smoothScore = 0; // 地面渐变档位回零
    player.visible = true;
    shadowBlob.setVisible(true); // 影子随小人一起回来
    elOver.hidden = true;
    syncHud();
    syncBlocks();
    computeFraming();
  }

  // ---------- 输入 ----------
  function onDown() {
    ensureAC();
    if (s.phase === 'dead' || !elSkins.hidden || !elSettings.hidden) return; // 面板开着：键盘蓄力也不响应
    if (hintShown) { elHint.classList.add('off'); hintShown = false; }
    if (s.phase !== 'ready' || charging) return;
    charging = true;
    fullPulsed = false;
    vibrate(14); // 按下触感：轻震一下确认"压住了"
    chargeSoundStart();
    startCharge(s);
  }
  function onUp() {
    if (!charging) return;
    charging = false;
    chargeSoundStop();
    fx.clearEnergy(); // 起跳后能量粒子不再吸入（不满格松手时 fullPulse=0 不会触发清空，必须在这里清）
    if (release(s).includes('jump')) {
      flightT = 0;
      fx.burstDust(s.px, s.py, s.pz, 5);
      vibrate(10); // 起跳：短促释放感
    }
  }

  canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); onDown(); });
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
  // 切后台时 keyup/pointerup 会丢：不强制松手的话蓄力状态挂死，回来松手前一直停在 charging
  document.addEventListener('visibilitychange', () => { if (document.hidden) onUp(); });
  addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.repeat) { e.preventDefault(); onDown(); }
  });
  addEventListener('keyup', (e) => { if (e.code === 'Space') { e.preventDefault(); onUp(); } });


  function exitGame() {
    stage.classList.add('hidden');
    elSettings.hidden = true; // 收工顺手收设置层（结算层/皮肤层下一次进游戏重新开始）
    rest.hidden = false;
  }
  function enterGame() {
    stage.classList.remove('hidden');
    rest.hidden = true;
    resize();
  }
  $('jp-exit').addEventListener('click', exitGame);
  $('jp-over-exit').addEventListener('click', exitGame);
  $('jp-enter').addEventListener('click', enterGame);
  $('jp-retry').addEventListener('click', restart);

  // ---------- 皮肤工坊：3D 旋转预览 + 点卡即换 ----------
  let pvRenderer: THREE.WebGLRenderer | null = null;
  let pvScene!: THREE.Scene;
  let pvCamera!: THREE.PerspectiveCamera;
  let pvGroup!: THREE.Group;
  let previewId: string | null = null;

  function ensurePreview() {
    if (pvRenderer) return;
    pvRenderer = new THREE.WebGLRenderer({ canvas: elSkinView, antialias: true, alpha: true });
    pvRenderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    pvRenderer.setSize(elSkinView.clientWidth || 240, 190, false);
    pvScene = new THREE.Scene();
    pvScene.add(new THREE.HemisphereLight(0xffffff, 0xd8d2c7, 1.3));
    const dl = new THREE.DirectionalLight(0xffffff, 1.6);
    dl.position.set(2.5, 5, 4);
    pvScene.add(dl);
    pvCamera = new THREE.PerspectiveCamera(34, 240 / 190, 0.1, 20);
    pvCamera.position.set(0, 1.7, 4.4);
    pvCamera.lookAt(0, 1.05, 0);
    pvGroup = new THREE.Group();
    pvScene.add(pvGroup);
  }

  /** 预览画布实际尺寸与相机投影对齐：面板宽度响应式（min(430px, 94vw)），
   *  写死 240/190 的 aspect 会让投影与缓冲比例不匹配、模型水平压变形（用户实测），每次展示同步 */
  function syncPreviewSize() {
    const r = pvRenderer;
    const cam = pvCamera;
    if (!r || !cam) return;
    const w = elSkinView.clientWidth || 240;
    const h = elSkinView.clientHeight || 190;
    r.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }

  function showPreview(id: string) {
    ensurePreview();
    syncPreviewSize();
    const skin = skinById(id);
    elSkinName.textContent = `${skin.emoji} ${skin.name}`;
    if (previewId === id) return;
    previewId = id;
    for (const child of [...pvGroup.children]) {
      pvGroup.remove(child);
      disposeMesh(child);
    }
    pvGroup.add(buildSkin(id));
  }

  function renderSkinGrid() {
    elSkinGrid.innerHTML = '';
    for (const skin of SKINS) {
      // 解锁限制已移除（用户拍板）：全部直接可用，卡片不再有锁定态
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `jp-skin-card${progress.skin === skin.id ? ' sel' : ''}`;
      card.innerHTML = `<i>${skin.emoji}</i><span>${skin.name}</span>`;
      card.addEventListener('click', () => {
        showPreview(skin.id);
        elSkinTip.textContent = '';
        progress = saveSkin(webStore, progress, skin.id);
        setSkin(skin.id);
        vibrate(14);
        renderSkinGrid(); // 刷新选中态
      });
      elSkinGrid.appendChild(card);
    }
  }
  function openSkins() {
    // 蓄力/飞行中不弹面板防打断；死亡结算挂着时也允许逛（选完再来一局直接用）
    if (s.phase !== 'ready' && s.phase !== 'dead') return;
    renderSkinGrid();
    showPreview(progress.skin);
    elSkinTip.textContent = '';
    elSkins.hidden = false;
  }
  function closeSkins() {
    elSkins.hidden = true;
  }
  $('jp-skins-btn').addEventListener('click', openSkins);
  $('jp-skins-close').addEventListener('click', closeSkins);

  // ---------- 设置弹层：音效开关与收工收进来（皮肤按钮保持在外面，用户拍板） ----------
  function openSettings() {
    if (s.phase !== 'ready' && s.phase !== 'dead') return; // 蓄力/飞行中不弹面板防打断（同皮肤层口径）
    elSettings.hidden = false;
  }
  function closeSettings() {
    elSettings.hidden = true;
  }
  $('jp-settings-btn').addEventListener('click', openSettings);
  $('jp-settings-close').addEventListener('click', closeSettings);

  addEventListener('keydown', (e) => {
    // 老板屏开着时 ESC 先归老板屏（全站约定）；浮层开着先收浮层（设置层在皮肤层之上后开）
    if (e.key !== 'Escape' || document.documentElement.dataset.boss) return;
    if (!elSettings.hidden) closeSettings();
    else if (!elSkins.hidden) closeSkins();
    else exitGame();
  });

  // ---------- 主循环 ----------
  const SPRING_K = 150; // 弹簧稍软：落地冲击的压缩回弹更绵
  const SPRING_C = 13;
  let last = performance.now();

  // ---------- 帧耗时剖析（仅 ?jpdebug 开启才记录）：真机偶发卡顿的归因工具 ----------
  // 分段：pending（新格子同步+落地反馈）/ logic（引擎 tick+事件）/ scene（弹簧+特效+相机）/ render（WebGL 提交）。
  // 环形缓冲最近 300 帧；真机复现卡顿后控制台执行 __jpProfile() 看尖峰落在哪一段
  const profiling = /jpdebug/.test(location.search);
  const profRing: number[][] = []; // 每帧 [dt, pending, logic, scene, render]
  let profMark = 0;
  const prewarmInfo = { ms: 0, w: 0, h: 0 }; // 预热耗时与执行时缓冲尺寸（首连击取证引用）
  let combo1Mark = -1; // 首连击事件帧号（自动取证用，只记第一次进连击）
  let combo1Dumped = false;
  const profSplit = () => { const t = performance.now(); const d = t - profMark; profMark = t; return d; };
  if (profiling) {
    (window as unknown as { __jpProfile: () => void }).__jpProfile = () => {
      const dts = profRing.map((f) => f[0]!);
      if (!dts.length) return console.log('暂无帧数据');
      const pct = (p: number) => [...dts].sort((a, b) => a - b)[Math.floor(p * (dts.length - 1))]!.toFixed(1);
      console.log(`最近 ${dts.length} 帧 dt p50=${pct(0.5)}ms p95=${pct(0.95)}ms`);
      console.log(`预热: ${prewarmInfo.ms.toFixed(0)}ms（缓冲 ${prewarmInfo.w}×${prewarmInfo.h}，当前画布 ${canvas.width}×${canvas.height}）`);
      const spikes = profRing.filter((f) => f[0]! > 30);
      if (!spikes.length) return console.log('无 >30ms 尖峰帧');
      console.log(`>30ms 尖峰 ${spikes.length} 帧：`);
      for (const f of spikes.slice(-12)) {
        console.log(`  dt=${f[0]!.toFixed(1)}ms pending=${f[1]!.toFixed(1)} logic=${f[2]!.toFixed(1)} scene=${f[3]!.toFixed(1)} render=${f[4]!.toFixed(1)}`);
      }
    };
    (window as unknown as { __jpProfRing: number[][] }).__jpProfRing = profRing; // 自动取证/probe 直读环形缓冲
  }

  function loop(now: number) {
    // 帧间隔钳制 [0, 0.05]：上限防切后台回来瞬移；下限防「首帧 rAF 时间戳早于脚本执行」——
    // rAF 时间戳是当前渲染帧的开始时刻，大 bundle 慢加载时脚本在同一帧中途才跑完，
    // 回调时间戳会早于初始化时的 performance.now()，dt 为负 → bgDrift 变负 →
    // 地面渐变取色索引 floor 出 -1 → GROUND_STOPS[-1] undefined 崩帧（真机实证，慢网络必现）
    const dt = Math.min(Math.max((now - last) / 1000, 0), 0.05);
    last = now;
    if (profiling) profMark = performance.now();

    // 紧随撞击帧播放提示与声振，再下一帧补最远格子。当前格和下一跳的目标已在场。
    if (pendingBlockSync) {
      syncBlocks();
      pendingBlockSync = false;
    }
    if (pendingLanding) {
      playLandingFeedback(pendingLanding);
      pendingLanding = null;
      pendingBlockSync = true;
    }
    // 待飘总分在反馈帧 spawn：彩蛋站桩分没有落地事件，靠独立待飘值兜住两条路径
    if (pendingFloat > 0) {
      floaters.spawn(s.px, s.py, s.pz, pendingFloat);
      pendingFloat = 0;
    }
    const pPending = profiling ? profSplit() : 0;

    // 皮肤/设置面板开着：主场景整体冻结（背后保留最后一帧静帧）——省掉整个场景的每帧重绘，
    // 面板的磨砂背景也不再对着变化的画面逐帧重滤波；面板只允许 ready/dead 打开，冻结安全
    if (!elSkins.hidden || !elSettings.hidden) {
      if (pvRenderer) {
        pvGroup.rotation.y += dt * 0.9;
        pvRenderer.render(pvScene, pvCamera);
      }
      requestAnimationFrame(loop);
      return;
    }

    // 逻辑推进
    if (s.phase !== 'dead') {
      let frameGain = 0; // 本帧融合加分（连击分 + 彩蛋分合成一条总分飘字）
      for (const ev of tick(s, dt)) {
        if (ev === 'jump') flightT = 0;
        if (ev === 'land' || ev.type === 'center') {
          jumpsThisRun += 1;
          flightT = 0;
          fx.burstDust(s.px, s.py, s.pz, 12);
          blockMap.get(s.tiles[s.idx]!)!.vel = -5.5; // 落地冲击波：块被压下去再弹起
          playerVel = -7;
          computeFraming(); // 镜头一格一格走：落地才更新构图目标
          if (ev.type === 'center') ringT = 0;
          syncHud();
          pendingLanding = ev;
        }
        // 加分事件只累加待飘总分，spawn 延后一帧随反馈出现（落地帧只留物理冲击）
        if (ev.type === 'center') {
          frameGain += ev.comboGain;
          if (profiling && s.combo === 1 && combo1Mark < 0) combo1Mark = profRing.length; // 第一次进连击：标记取证帧号
        } else if (ev.type === 'bonus') {
          // 彩蛋站桩分到账：彩尘 + 提示弹窗 + 三连音 + 震动 + 分数同步（与落地连击分错开，永不同帧）
          fx.burstDust(s.px, s.py, s.pz, 18);
          frameGain += ev.bonusGain;
          syncHud(); // 站桩发放没有落地事件，分数必须在这里同步（否则大分数滞后到下次落地）
          toast(`${C.bonusName[ev.kind] ?? '彩蛋格'} +${ev.bonusGain}`); // 按彩蛋格种类显示名字（音乐盒 +8 等）
          beep('square', 660, 660, 0.1, 0.1);
          beep('square', 880, 880, 0.12, 0.1, 0.07);
          beep('square', 1174, 1174, 0.16, 0.1, 0.14);
          vibrate(30);
        }
        if (ev === 'fall') {
          charging = false;
          chargeSoundStop();
          beep('sine', 660, 120, 0.7, 0.06); // 下坠滑音：音高一路掉到底
        }
        if (ev === 'death') {
          syncHud();
          vibrate(70); // 摔落：长震一记
          // 摔到地上直接「吧唧」碎掉（用户拍板去掉憋气鼓起）：整只当场炸开消失，1 秒后弹结算横幅
          player.visible = false;
          shadowBlob.setVisible(false); // 小人已炸碎，影子一起消失
          fx.balloonBurst(s.px, s.py + 0.3, s.pz, skinColor(progress.skin));
          fx.splat(s.px, s.py, s.pz, skinColor(progress.skin));
          popSound();
          setTimeout(showOver, 1000);
        }
      }
      // 飘分延后一帧：与音效/震动同帧出现，落地帧只剩物理冲击（十二轮口径的最后一项补完）
      if (frameGain > 0) pendingFloat += frameGain;
    }
    const pLogic = profiling ? profSplit() : 0;

    // 蓄力反馈：下压「收集能量」——块与角色一起被压缩、能量光点从四周螺旋吸入身体，
    // 满格后角色轻微脉冲抖动（憋不住的感觉）；蓄力条与音高同步
    chargeP = s.phase === 'charging' ? chargePower(s.chargeTime) : 0;
    // 蓄力条双语义（scaleX 合成器动画，零 layout/paint）：蓄力显示功率；
    // ready 站在彩蛋格且未领过时显示站桩 bonusStand 秒倒计时——进度默默呈现，站满才加分
    const standOn = s.phase === 'ready' && !s.bonusTaken && C.bonusScore[s.tiles[s.idx]!.kind] > 0;
    elPower.classList.toggle('on', s.phase === 'charging' || standOn);
    if (s.phase === 'charging') elPowerI.style.transform = `scaleX(${chargeP})`;
    else if (standOn) elPowerI.style.transform = `scaleX(${Math.min(1, s.bonusWait / C.bonusStand)})`; // 非蓄力非站桩不写（条已隐藏）
    if (chargeOsc) chargeOsc.frequency.value = 180 + chargeP * 400;
    if (s.phase === 'charging') {
      // 能量光点从当前柱子四周升起、螺旋飞向身体；能量越满，光点越大越炽热
      const cur = s.tiles[s.idx]!;
      fx.chargeEnergy(cur.cx, cur.h, cur.cz, s.px, s.py, s.pz, chargeP);
      // 满格后的脉冲抖动：像蓄满的气球在颤（渲染层纯视觉，p=1 时按 sin 抖一点缩放）
      const pulse = chargeP >= 1 ? Math.sin(now / 1000 * C.energy.fullPulseHz * Math.PI * 2) * C.energy.fullPulse : 0;
      fullPulse = pulse;
    } else if (fullPulse !== 0) {
      fullPulse = 0;
      fx.clearEnergy();
    }
    if (s.phase === 'charging' && chargeP >= 1 && !fullPulsed) {
      fullPulsed = true;
      vibrate(8); // 满格提示：蓄力到顶轻点一下
      beep('sine', 1568, 1568, 0.06, 0.05);
    }

    // 块：新生成时弹跳出场（0.28s），蓄力时当前块下沉（收集能量的承压感），落地冲击回弹
    const nowMs = now;
    for (const [t, vis] of blockMap) {
      const target = t === s.tiles[s.idx] && s.phase === 'charging'
        ? 1 - Math.pow(chargeP, C.energy.curve) * C.energy.blockSquash
        : 1;
      vis.vel += ((target - vis.squash) * SPRING_K - vis.vel * SPRING_C) * dt;
      vis.squash += vis.vel * dt;
      const born = Math.min(1, (nowMs - vis.born) / 280);
      const pop = born < 1 ? 1 - (1 - born) ** 2 : 1; // ease-out 比例
      vis.mesh.scale.set(t.r * 2 * pop, Math.max(0.05, t.h * vis.squash) * pop, t.r * 2 * pop);
      // 块柔影跟随：压扁/回弹/出场动画都改变有效高度——影子同步收缩变浓或展开变淡，
      // 方向沿光照偏移 ∝ 高度（全场景柔影体系，jump-shadow.ts）。半径 1.35×判定半径：
      // 只比块 footprint 略大一圈——高角度太阳的浅投影，大片浓影是错的（用户实测拍板）
      const hEff = Math.max(0.2, t.h * vis.squash) * pop;
      placeShadow(vis.shadow, t.cx, t.cz, 0, hEff, t.r * 1.35, shadowOpacity(hEff) * pop);
    }

    // 角色：蓄力下蹲（收集能量，压缩量随 p 渐强、满格脉冲颤动）→ 起跳伸展 → 空中前空翻
    const pTarget = s.phase === 'charging'
      ? 1 - Math.pow(chargeP, C.energy.curve) * C.energy.playerSquash
      : 1;
    playerVel += ((pTarget - playerSquash) * SPRING_K - playerVel * SPRING_C) * dt;
    playerSquash = Math.max(0.05, playerSquash + playerVel * dt);
    const squashXz = 1 + (1 - playerSquash) * C.energy.spread; // 压扁时横向外扩（收敛约 1.21 倍）
    const pulseK = 1 + fullPulse; // 满格能量在身上颤
    const xz = 1.5 * squashXz * pulseK;
    player.scale.set(xz, 1.5 * playerSquash * (1 - fullPulse * 0.6), xz);
    player.position.set(s.px, s.py, s.pz);
    // 柔影每帧跟随：贴支撑面、随高度变大小浓淡、沿光照方向偏移（死亡已隐藏）
    shadowBlob.follow(s.px, s.py, s.pz, s.tiles, dt);
    // 朝向 = 当前块指向下一块（真正的跳跃目标）的方向，与相机构图同源：
    // 不能读引擎的 dirX/dirZ——转向判定在落地瞬间就改 dir，但下一块还是旧方向预生成的，
    // 跟着 dir 转会「提前一格转身」（用户实测）；用目标方向则跳过拐弯块后才自然转向
    const here = s.tiles[s.idx]!;
    const next = s.tiles[Math.min(s.idx + 1, s.tiles.length - 1)]!;
    playerYaw += shortestAngle(playerYaw, Math.atan2(next.cx - here.cx, next.cz - here.cz)) * (1 - Math.exp(-dt * 9));
    player.rotation.y = playerYaw;

    if (s.phase === 'flying') {
      flightT += dt;
      // 一次完整空翻的周期 = 本次飞行时长（release 时的蓄力决定）
      const T = C.flightBase + C.flightSpan * chargePower(s.chargeTime);
      const prog = Math.min(1, flightT / Math.max(T, 0.01));
      const ease = prog * prog * (3 - 2 * prog); // smoothstep：起跳/落地前转速慢、空中快
      const speed = Math.hypot(s.vx, s.vz) || 1;
      // 前滚翻轴 = 垂直于运动方向的水平轴；spinner 原点已在腰部，绕重心翻。
      // 轴是世界系的，而 spinner 挂在已转 playerYaw 的 player 里——必须先转到本地系，
      // 否则转向后前翻会歪成侧翻（用户实测「左右翻」的真因）；向量复用免每帧 GC
      spinAxis.set(s.vz / speed, 0, -s.vx / speed).normalize().applyAxisAngle(Y_UP, -playerYaw);
      spinner.quaternion.setFromAxisAngle(spinAxis, ease * Math.PI * 2);
    } else if (s.phase === 'falling') {
      // 坠落演出：沿运动方向前扑翻滚，越掉转得越乱（角速度随下坠加快）；轴同空翻转到本地系
      fallSpin += dt * (4 + Math.min(10, -s.vy * 0.35));
      const speed = Math.hypot(s.vx, s.vz) || 1;
      fallAxis.set(s.vz / speed, 0, -s.vx / speed).normalize().applyAxisAngle(Y_UP, -playerYaw);
      spinner.quaternion.setFromAxisAngle(fallAxis, fallSpin);
    } else {
      // 空翻一整圈落地即归位，无跳变（死亡帧小人已炸开隐藏，仅复位姿态供重开）
      spinner.quaternion.identity();
      fallSpin = 0;
    }

    // 粒子特效推进（尘土/橡胶碎屑/白闪/能量吸入）
    fx.update(dt);

    // 头顶飘分推进（center/bonus 加分升起淡出）
    floaters.update(dt);

    // 背景柔渐变在场景内绘制（不透明画布脱离 CSS 合成混合，闪屏结构性根治）：
    // 纹理 UV 极慢椭圆漂移（40s 一圈，复刻原 CSS 轨道）——只改 offset，GPU 重采样零开销
    bgDrift += dt;
    const bgA = (bgDrift / 40) * Math.PI * 2;
    bgTexture.offset.set(Math.sin(bgA) * 0.08, Math.cos(bgA) * 0.05);
    // 地面色随游戏进程循环渐变（用户定义的「背景渐变」= 地图颜色慢慢变）：双驱动——
    // 分数每 40 分推进一档，时间上每 90 秒自动缓推一档（与背景 UV 漂移共时钟）：
    // 停在原地思考时颜色也继续走，「渐变一直循环、永不冻结」；两个连续量相加，颜色始终平滑。
    // 二十六轮节奏放缓（原 20 分/50s 换色太频繁显突兀）：每档停留更久、换色更从容
    {
      smoothScore += (s.score - smoothScore) * (1 - Math.exp(-dt * 2));
      const seg = (Math.max(0, smoothScore) / 40 + bgDrift / 90) % GROUND_STOPS.length;
      const i = Math.floor(seg);
      const t = seg - i;
      const a = GROUND_STOPS[i]!;
      const b = GROUND_STOPS[(i + 1) % GROUND_STOPS.length]!;
      // 三阶缓动（六次型 ease-in-out）：段内大半程几乎停在档位色上，仅末 1/3 缓缓滑向下一档，
      // 比 smoothstep 的「全程在变」更接近「定色停留 → 柔和换色」的体感
      const k = t * t * t * (t * (t * 6 - 15) + 10);
      groundMat.color.setHSL(a.h + (b.h - a.h) * k, a.s + (b.s - a.s) * k, a.l + (b.l - a.l) * k);
    }

    // PERFECT 光环扩散
    if (ringT < 1) {
      ringT = Math.min(1, ringT + dt * 1.8);
      ring.visible = true;
      ring.position.set(s.tiles[s.idx]!.cx, s.tiles[s.idx]!.h + 0.15, s.tiles[s.idx]!.cz);
      const k = 0.3 + ringT * 2.3;
      ring.scale.set(k, k, 1);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - ringT);
    } else {
      ring.visible = false;
    }

    updateCamera(dt);
    const pScene = profiling ? profSplit() : 0;
    renderer.render(scene, camera);
    if (profiling) {
      profRing.push([dt, pPending, pLogic, pScene, profSplit()]);
      if (profRing.length > 300) profRing.shift();
      // 首连击自动取证：第一次进连击后 30 帧自动把前后逐帧分段打到控制台——
      // 真机复现卡顿即出数据（pending/logic/scene/render 归因 + 预热缓冲核对），无需手动 __jpProfile
      if (combo1Mark >= 0 && !combo1Dumped && profRing.length >= combo1Mark + 30) {
        combo1Dumped = true;
        const from = Math.max(0, combo1Mark - 12);
        const rows = profRing.slice(from)
          .map((f, i) => `#${from + i} dt=${f[0]!.toFixed(1)} pending=${f[1]!.toFixed(1)} logic=${f[2]!.toFixed(1)} scene=${f[3]!.toFixed(1)} render=${f[4]!.toFixed(1)}`)
          .join('\n');
        console.info(`[jpdebug] 首连击(#${combo1Mark} 事件帧)前后逐帧分段：\n${rows}\n[jpdebug] 预热耗时 ${prewarmInfo.ms.toFixed(0)}ms（执行时缓冲 ${prewarmInfo.w}×${prewarmInfo.h}，当前画布 ${canvas.width}×${canvas.height}）`);
      }
    }
    requestAnimationFrame(loop);
  }

  resize();
  syncHud();
  syncBlocks();
  computeFraming();
  cur = { ...goal }; // 开局镜头直接就位，不播放入场 swoop
  updateCamera(0);
  prewarmScene();
  last = performance.now();
  requestAnimationFrame(loop);
