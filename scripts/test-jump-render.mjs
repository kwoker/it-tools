// 用跳格子页面的实际渲染循环做 WebGL 回归。设置 CHROME_BIN 可指定 Chromium。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'jump-render-'));
try {
  const page = resolve('src/scripts/toys/jump-page.ts');
  const astro = readFileSync('src/pages/toys/jump.astro', 'utf8');
  const markup = astro.slice(astro.indexOf('  <div id="jp-stage"'), astro.indexOf('</Base>'));
  const css = astro.match(/<style>([\s\S]*?)<\/style>/)[1];
  const { outputFiles: [bundle] } = await build({
    stdin: {
      // 固定关卡种子，避免对象构建和粒子随机数影响路线。
      contents: `${readFileSync(page, 'utf8').replaceAll('(Math.random() * 0xffffffff) >>> 0', '0x5eed1707')}\n${probe.toString()}\nprobe();`,
      resolveDir: dirname(page),
      loader: 'ts',
    },
    bundle: true,
    write: false,
  });
  const file = join(dir, 'jump.html');
  writeFileSync(file, `<!doctype html><meta charset="utf-8">
    <style>${css} #jp-stage { width: 390px; height: 740px; }</style>${markup}<pre id="result"></pre><script>
    window.onerror = (m,src,line,col,e) => { document.getElementById('result').textContent = 'PAGE_ERR: ' + ((e && e.stack) || m); };
    setTimeout(() => { const r = document.getElementById('result'); if (r && r.textContent.startsWith('PAGE_ERR')) { document.title = r.textContent.slice(0, 400); } }, 0);
    ${setup.toString()}
    setup();
    ${bundle.text.replaceAll('</script', '<\\/script')}
  </script>`);
  const chrome = process.env.CHROME_BIN || (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'chromium');
  const html = execFileSync(chrome, [
    '--headless', '--disable-background-networking', '--no-first-run', '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader', '--user-data-dir=' + join(dir, 'profile'), '--dump-dom', pathToFileURL(file).href + '?jpdebug',
  ], { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 16 * 1024 * 1024 });
  const raw = html.match(/<pre id="result">([^<]+)<\/pre>/)?.[1];
  assert.ok(raw, '页面没有返回 WebGL 统计');
  const { jumps, resources, errors, glErrors, stand, firstCombo, timings, shadowCheck } = JSON.parse(raw);
  assert.deepEqual(errors, [], '渲染时报错');
  assert.equal(glErrors, 0, 'WebGL 调用出错');
  assert.deepEqual(resources, { compileShader: 0, linkProgram: 0, bufferData: 0, texStorage2D: 0, texImage2D: 0, texSubImage2D: 0, generateMipmap: 0 },
    '开局实绘之后不应再编译着色器或分配/上传 GPU 资源');
  assert.equal(jumps.length, 24, '应连续完成 24 跳');
  // 全新上下文首次进入连击：飘分纹理的上传与首采样必须全部留在预热期
  const ZERO_RES = { compileShader: 0, linkProgram: 0, bufferData: 0, texStorage2D: 0, texImage2D: 0, texSubImage2D: 0, generateMipmap: 0 };
  assert.ok(firstCombo.landed, '首跳应中心落地（首次进连击）');
  assert.deepEqual(firstCombo.landRes, ZERO_RES, '首连击落地帧零 GPU 资源创建/着色器编译');
  assert.deepEqual(firstCombo.floatRes, ZERO_RES, '首连击飘字帧零 GPU 资源创建（+2 纹理上传与首采样必须在预热期完成）');
  assert.deepEqual(firstCombo.afterRes, ZERO_RES, '首连击飘字后帧零 GPU 资源创建');
  assert.ok(stand.kind, '站桩端到端应能落上彩蛋格');
  assert.ok(!stand.earlyAward, '站满 3 秒前不得弹彩蛋加分');
  assert.equal(stand.awardFrames, 1, '彩蛋分恰在站满时发一次');
  assert.equal(stand.awardVibrations, 1, '站桩发放只震一次');
  assert.equal(stand.scoreAtAward, stand.expectedScore, '加分瞬间大分数必须同步（syncHud 回归）');
  assert.ok(jumps.some(j => j.combo === 0), '应覆盖普通落地');
  assert.ok(jumps.some(j => j.combo > 0 && j.kind === 'normal'), '应覆盖 PERFECT');
  assert.ok(jumps.some(j => j.combo > 0 && j.kind !== 'normal'), '应覆盖彩蛋柱中心落地');
  // 布局零位移：连击文本变化（0→×2）前后 HUD 全元素 rect 不变——文本变宽挤压 flex 行
  // 回流曾是 layout shift 卡顿真根因（用户实测），任何元素被挤压/推动即失败
  assert.ok(firstCombo.comboBefore !== firstCombo.comboAfter, `连击文本应发生变化（实际 ${firstCombo.comboBefore}→${firstCombo.comboAfter}）`);
  assert.ok(firstCombo.layoutStable, '连击文本变化前后 HUD 布局必须零位移');
  // 柔影必须贡献可见像素：渲染链路自校验（selfCheckDiff 非零）通过的前提下，
  // 正常柔影的像素贡献不得为 0——上一轮贴片太小太淡真机隐形即此（用户实测影子丢失）
  // NaN 防线：上一轮 LIGHT_XZ.y 笔误 → 贴片 z=NaN 全部出无穷远、真机影子整批消失（像素差=0 实证）
  assert.ok(shadowCheck.allFinite, '柔影贴片坐标出现 NaN/Infinity——光照偏移取错字段或高度计算污染');
  assert.ok(shadowCheck.selfCheckDiff !== 0, '柔影渲染链路自校验失败（贴片放大未影响画面）');
  // 影子是压暗半透明贴片：像素亮度总和必须显著下降（=0 即贴片没画出来——NaN 坐标出无穷远
  // 或被剔除；绝对值过小即贴片太小太淡真机不可辨）。上一轮两个真根因（z=NaN / 太小太淡）都落在这条断言上
  assert.ok(Math.abs(shadowCheck.pixelDiff) > Math.abs(shadowCheck.withoutSum) * 0.002, `柔影像素贡献必须显著非零（实际 ${shadowCheck.pixelDiff}）——贴片隐形或坐标 NaN`);
  assert.ok(shadowCheck.pixelDiff < 0, `柔影应压暗地面（实际 ${shadowCheck.pixelDiff} > 0，影子反而变亮了？）`);
  for (const [i, jump] of jumps.entries()) {
    const label = `第 ${i + 1} 跳`;
    assert.equal(jump.land.dustDraws, 1, `${label}扬尘只提交一次实例绘制`);
    assert.equal(jump.land.toastPlays + jump.land.vibrations, 0, `${label}落地帧不能播放提示和震动`);
    assert.equal(jump.feedback.toastPlays, 0,
      `${label}落地反馈帧不再弹任何提示条（站桩规则不提前告知，站满才弹加分弹窗）`);
    assert.equal(jump.feedback.vibrations, 1, `${label}下一帧应保留震动反馈`);
    assert.equal(jump.land.toastQueries + jump.feedback.toastQueries, 0, `${label}不能扫描提示动画`);
    assert.ok(jump.hudMatches && jump.messageMatches, `${label}应更新分数和提示文案`);
    assert.deepEqual(jump.tileReady, [true, false, false, true], `${label}最远格子延后两帧加入，紧邻目标始终在场`);
  }
  console.log(`✓ ${jumps.length} 次落地通过，落地帧最多增加 ${Math.max(...jumps.map(j => j.land.draws - j.beforeLandDraws))} 次绘制`);
  console.log(`布局零位移（连击 ${firstCombo.comboBefore}→${firstCombo.comboAfter}）: ${firstCombo.layoutStable ? '无位移' : '有位移!'}`);
  console.log(`柔影像素贡献 A/B 帧差: ${shadowCheck.pixelDiff}（${shadowCheck.meshes} 张贴片，渲染链路自校验差=${shadowCheck.selfCheckDiff}）`);
  // 首连击序列逐帧耗时取证：SwiftShader 软件渲染放大 GL 成本的相对差异，只看相对量级不看绝对值
  console.log('首连击序列逐帧耗时(ms)：');
  for (const t of timings) {
    const seg = t.seg ? `  pending=${t.seg[1].toFixed(1)} logic=${t.seg[2].toFixed(1)} scene=${t.seg[3].toFixed(1)} render=${t.seg[4].toFixed(1)}` : '';
    console.log(`  ${t.label.padEnd(16)} dt=${t.dt}${seg}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

function setup() {
  // texImage2D/texSubImage2D/generateMipmap 一并计数：纹理上传与 mipmap 生成也属于 GPU 资源创建，
  // 只数 texStorage2D 会漏掉「预热期未上传、首次使用才上传」这类惰性初始化
  const resources = { compileShader: 0, linkProgram: 0, bufferData: 0, texStorage2D: 0, texImage2D: 0, texSubImage2D: 0, generateMipmap: 0 };
  const effects = { draws: 0, dustDraws: 0, toastQueries: 0, toastPlays: 0, vibrations: 0 };
  const proto = WebGL2RenderingContext.prototype;
  for (const name of Object.keys(resources)) {
    const method = proto[name];
    proto[name] = function (...args) {
      resources[name]++;
      return method.apply(this, args);
    };
  }
  for (const name of ['drawArrays', 'drawElements', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const method = proto[name];
    proto[name] = function (...args) {
      effects.draws++;
      if (name.endsWith('Instanced')) effects.dustDraws++;
      return method.apply(this, args);
    };
  }
  const getAnimations = Element.prototype.getAnimations;
  Element.prototype.getAnimations = function (...args) {
    if (this.id === 'jp-toast') effects.toastQueries++;
    return getAnimations.apply(this, args);
  };
  const play = Animation.prototype.play;
  Animation.prototype.play = function (...args) {
    if (this.effect?.target?.id === 'jp-toast') effects.toastPlays++;
    return play.apply(this, args);
  };
  Object.defineProperty(navigator, 'vibrate', { value: () => ++effects.vibrations });
  const errors = [];
  console.error = (...args) => errors.push(args.map(String).join(' '));
  Object.assign(window, { resources, effects, errors, requestAnimationFrame: () => 1 });
}

function probe() {
  let now = last;
  let beforeLandDraws = 0;
  const timings = []; // 首连击序列逐帧耗时（SwiftShader 只看相对量级）
  const ZERO_RES = { compileShader: 0, linkProgram: 0, bufferData: 0, texStorage2D: 0, texImage2D: 0, texSubImage2D: 0, generateMipmap: 0 };
  function frame() {
    for (const key of Object.keys(effects)) effects[key] = 0;
    const resBefore = { ...resources };
    const t0 = performance.now();
    loop(now += 1000 / 60);
    const dt = performance.now() - t0;
    const res = { ...ZERO_RES };
    for (const key of Object.keys(res)) res[key] = resources[key] - resBefore[key];
    const seg = window.__jpProfRing?.at(-1); // 本帧 pending/logic/scene/render 分段
    return { ...effects, res, dt, seg };
  }

  // 软件 WebGL 用小画布，断言提交量与执行顺序，不拿它的耗时代表真机。
  renderer.setPixelRatio(0.25);
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  muted = true;
  for (const key of Object.keys(resources)) resources[key] = 0;
  frame();
  // ---------- 布局零位移取证：连击文本变化前后 HUD 全元素 rect 对比 ----------
  const layoutRects = () => [...document.querySelectorAll('.jp-hud, .jp-hud *')].map((e) => {
    const r = e.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100);
  });
  const rectsBefore = layoutRects();
  const comboBefore = elCombo.textContent;
  // ---------- 全新上下文首次进入连击：首条 +N 飘字相关帧零 GPU 资源创建/着色器编译 ----------
  // 首跳即瞄中心（chargeForDistance 配平必中心落地）→ 第一次连击 → 第一次 spawn 飘字。
  // 飘分纹理必须在预热期完成上传+真实采样（initTexture + prewarmSample），
  // 任何一张纹理把上传/首采样拖到此刻即失败
  onDown();
  {
    const tgt = s.tiles[s.idx + 1];
    const dist = Math.hypot(tgt.cx - s.px, tgt.cz - s.pz);
    s.chargeTime = C.maxCharge * (dist - C.minJump) / (C.maxJump - C.minJump);
  }
  frame();
  onUp();
  let firstLand = null;
  for (let step = 0; step < 60 && s.phase === 'flying'; step++) {
    const work = frame();
    // frame 后 phase 变 ready 即落地帧（label 单列便于和飞行帧对比）
    timings.push({ label: s.phase === 'ready' ? 'land(center)' : `fly#${step}`, dt: work.dt.toFixed(1), seg: work.seg });
    if (s.phase === 'ready') firstLand = work;
  }
  const firstFloat = frame(); // 反馈+飘字 spawn 帧：「+2」纹理首次真实采样
  timings.push({ label: 'float-spawn(+2)', dt: firstFloat.dt.toFixed(1), seg: firstFloat.seg });
  const afterFloat = frame();
  timings.push({ label: 'after-float', dt: afterFloat.dt.toFixed(1), seg: afterFloat.seg });
  const rectsAfter = layoutRects();
  const firstCombo = {
    landed: !!firstLand && s.combo > 0,
    landRes: firstLand ? firstLand.res : null,
    floatRes: firstFloat.res,
    afterRes: afterFloat.res,
    comboBefore,
    comboAfter: elCombo.textContent,
    layoutStable: JSON.stringify(rectsBefore) === JSON.stringify(rectsAfter),
  };
  const jumps = [];
  for (let i = 0; i < 24; i++) {
    onDown();
    const target = s.tiles[s.idx + 1];
    const aimOffset = i % 3 === 0 ? -0.65 : 0.2;
    const dist = Math.hypot(target.cx - s.px, target.cz - s.pz) + aimOffset;
    s.chargeTime = C.maxCharge * (dist - C.minJump) / (C.maxJump - C.minJump);
    frame();
    onUp();
    let land;
    for (let step = 0; step < 60 && s.phase === 'flying'; step++) {
      const work = frame();
      if (s.phase === 'ready') {
        land = work;
        timings.push({ label: `jump${i}-land`, dt: work.dt.toFixed(1), seg: work.seg }); // 基线对照帧
      } else beforeLandDraws = work.draws;
    }
    if (!land) break;
    const hudMatches = elScore.textContent === String(s.score);
    const nextTile = s.tiles[s.idx + 1];
    const farTile = s.tiles[s.idx + 2];
    const tileReady = [blockMap.has(nextTile), blockMap.has(farTile)];
    const feedback = frame();
    tileReady.push(blockMap.has(farTile));
    frame();
    tileReady.push(blockMap.has(farTile));
    const messageMatches = elToast.textContent === ''; // 落地不再弹任何提示条（站桩规则不提前告知，用户拍板）
    jumps.push({ combo: s.combo, kind: target.kind, beforeLandDraws, land, feedback, tileReady, hudMatches, messageMatches });
  }

  // ---------- 柔影可见性取证：隐藏全部柔影贴片前后帧缓冲像素 A/B 差 ----------
  // readPixels 紧跟 render 同步执行有效；贴片全藏后重渲染一帧对比亮度总和——
  // 差值为 0 = 柔影零像素贡献（结构性丢失），差值小 = 渲染了但太淡（对比度问题）
  function frameLumaSum() {
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    const buf = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i += 4) sum += buf[i] + buf[i + 1] + buf[i + 2];
    return sum;
  }
  // ---------- 皮肤建模健全性：20 款逐一构建，几何有限、口径合规（宽 ≤1.3×1.5 / 高 1.7~2.4×1.5） ----------
  const dimReport = [];
  for (const skin of SKINS) {
    const g = buildSkin(skin.id);
    g.updateMatrixWorld(true);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, meshes = 0;
    g.traverse((o) => {
      if (!o.isMesh) return; // three 的 Mesh 都带 isMesh 标记（不依赖导入命名空间）
      meshes++;
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox;
      // 局部几何框的 8 个角全经 matrixWorld 变换（matrix 含 scale/rotation，只变 min/max 两点会漏缩放）
      for (const xi of [b.min.x, b.max.x]) for (const yi of [b.min.y, b.max.y]) for (const zi of [b.min.z, b.max.z]) {
        const v = { x: xi, y: yi, z: zi };
        const e = o.matrixWorld.elements;
        const wx = e[0] * v.x + e[4] * v.y + e[8] * v.z + e[12];
        const wy = e[1] * v.x + e[5] * v.y + e[9] * v.z + e[13];
        const wz = e[2] * v.x + e[6] * v.y + e[10] * v.z + e[14];
        minX = Math.min(minX, wx); maxX = Math.max(maxX, wx);
        minY = Math.min(minY, wy); maxY = Math.max(maxY, wy);
      }
    });
    const bad = meshes < 1 ? '没有任何网格'
      : ![minX, maxX, minY, maxY].every(Number.isFinite) ? '包围盒含 NaN/Infinity（建模坐标污染）'
      : !(maxY <= 2.6 && maxY >= 1.3) ? `身高越界 maxY=${maxY.toFixed(2)}（局部 1.3~2.6，过矮=残缺/过高=撑爆视口）`
      : !(maxX - minX <= 1.75) ? `总宽越界 ${(maxX - minX).toFixed(2)}（×1.5 后须 ≤2.63 与坠落碰撞口径兼容）`
      : minY < -0.05 ? `脚底沉入地下 minY=${minY.toFixed(2)}`
      : '';
    dimReport.push(`${skin.id}:w${(maxX - minX).toFixed(2)}/h${maxY.toFixed(2)}`);
    if (bad) throw new Error(`皮肤建模健全性：${skin.id} ${bad}；全部尺寸 ${dimReport.join(' ')}`);
  }
  const shadowMeshes = [];
  for (const [, v] of blockMap) shadowMeshes.push(v.shadow);
  for (const [, d] of decorMap) shadowMeshes.push(d.shadow);
  shadowMeshes.push(shadowBlob.mesh);
  const withShadowsSum = frameLumaSum();
  const visKeep = shadowMeshes.map((m) => m.visible);
  for (const m of shadowMeshes) m.visible = false;
  const withoutShadowsSum = frameLumaSum();
  shadowMeshes.forEach((m, i) => { m.visible = visKeep[i]; });
  // 渲染链路自校验：放大 10 倍保留贴图再渲染——差非零证明贴片渲染路径有效（排除材质/排序失效），
  // 正常尺寸的像素差才能据此解读为「贡献小」而不是「没画」
  const scaleKeep = shadowMeshes.map((m) => m.scale.x);
  for (const m of shadowMeshes) m.scale.setScalar(m.scale.x * 10);
  const bigSum = frameLumaSum();
  for (const [i, m] of shadowMeshes.entries()) m.scale.setScalar(scaleKeep[i]);
  const allFinite = shadowMeshes.every((m) => [m.position.x, m.position.y, m.position.z].every(Number.isFinite));
  const shadowCheck = {
    allFinite, // 贴片坐标全部有限（上一轮 LIGHT_XZ.y 笔误 → z=NaN 贴片全出无穷远、影子整批消失即此防线）
    pixelDiff: withShadowsSum - withoutShadowsSum, // 影子压暗地面：显著为负=生效；=0=没画（NaN/剔除/太淡）
    selfCheckDiff: bigSum - withoutShadowsSum, // 自校验差（必非零）
    meshes: shadowMeshes.length,
    withSum: withShadowsSum,
    withoutSum: withoutShadowsSum,
  };

  // ---------- 站桩计分端到端：彩蛋格站满 1.5 秒才发一次彩蛋分（真页面循环逐帧取证） ----------
  // 固定种子下连跳直到落上彩蛋格（普通跳不死，几跳内必遇），然后原地站 5.3 秒
  let standKind = '';
  for (let i = 0; i < 14 && !standKind; i++) {
    onDown();
    const tgt = s.tiles[s.idx + 1];
    const dist = Math.hypot(tgt.cx - s.px, tgt.cz - s.pz);
    s.chargeTime = C.maxCharge * (dist - C.minJump) / (C.maxJump - C.minJump);
    frame();
    onUp();
    for (let step = 0; step < 60 && (s.phase === 'flying' || s.phase === 'falling'); step++) frame();
    if (s.phase !== 'dead' && s.tiles[s.idx].kind !== 'normal') standKind = s.tiles[s.idx].kind;
  }
  const stand = { kind: standKind, earlyAward: false, awardFrames: 0, awardVibrations: 0, scoreAtAward: '', expectedScore: '' };
  if (standKind) {
    const scoreBefore = s.score;
    stand.expectedScore = String(scoreBefore + C.bonusScore[standKind]);
    for (let i = 0; i < 110; i++) { // 每帧 ≈16.7ms，110 帧 ≈ 1.8s；站满 1.5 秒在第 ~90 帧发放
      const work = frame(); // 站桩窗口首帧是上一跳的落地反馈帧（含震动），故只统计发放帧自身的震动
      if (work.toastPlays > 0) {
        if (elToast.textContent === `${C.bonusName[standKind]} +${C.bonusScore[standKind]}`) {
          stand.awardFrames++;
          stand.scoreAtAward = elScore.textContent;
          stand.awardVibrations += work.vibrations;
        }
        if (i < 84 && elToast.textContent.endsWith(`+${C.bonusScore[standKind]}`)) stand.earlyAward = true; // 1.4s 前不得发
      }
    }
  }

  document.getElementById('result').textContent = JSON.stringify({ jumps, resources, errors, glErrors: renderer.getContext().getError(), stand, firstCombo, timings, shadowCheck });
}
