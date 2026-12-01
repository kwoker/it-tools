// 观星台天球渲染器：从地面抬头看天的透视投影 + HDR 辉光后处理。
// 每像素先反投影成天球方向 dir，银河、星云、星点、地平线全部由 dir 算出；
// 因此拖拽（改朝向）与滚轮（改视场）都是连续的真·巡天，而不是贴图平移。
// 星点用三维网格哈希固定在「球面」上，缩放时不会变糊，只会按视角被拉开。

const COMMON = /* glsl */ `
  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  vec3 hash33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash31(i), hash31(i + vec3(1, 0, 0)), f.x), mix(hash31(i + vec3(0, 1, 0)), hash31(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash31(i + vec3(0, 0, 1)), hash31(i + vec3(1, 0, 1)), f.x), mix(hash31(i + vec3(0, 1, 1)), hash31(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 5; i++) {
      sum += amp * noise3(p);
      p = p * 2.03 + 17.1;
      amp *= 0.5;
    }
    return sum;
  }
  mat2 rot(float a) {
    float s = sin(a);
    float c = cos(a);
    return mat2(c, -s, s, c);
  }

  // 恒星色温：从蓝白（OB）连续过渡到白（AF）、淡黄（G）、橙红（KM）。
  // 肉眼可见星以白黄为主，蓝白与橙红都是少数，所以中段拉得最宽。
  vec3 starColor(float t) {
    vec3 blue = vec3(0.66, 0.79, 1.0);
    vec3 white = vec3(1.0, 0.98, 0.94);
    vec3 yellow = vec3(1.0, 0.9, 0.73);
    vec3 orange = vec3(1.0, 0.7, 0.47);
    vec3 c = mix(blue, white, smoothstep(0.0, 0.34, t));
    c = mix(c, yellow, smoothstep(0.5, 0.82, t));
    c = mix(c, orange, smoothstep(0.88, 1.0, t));
    return c;
  }

  // 银河坐标系：法线指向银极，切线沿银道面，供银河、尘埃、星场密度共用
  void galaxyFrame(out vec3 normal, out vec3 tangent) {
    normal = normalize(vec3(0.42, 0.78, -0.46));
    tangent = normalize(cross(normal, vec3(0.0, 0.0, 1.0)));
  }
`;

const VERTEX = /* glsl */ `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

// ── 场景：天球、银河、星云、地平线，全部输出到 HDR 颜色缓冲 ──
const SCENE_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform vec2 u_res;
  uniform float u_time;
  uniform float u_yaw;
  uniform float u_pitch;
  uniform float u_fov;
  uniform float u_zoom;
  varying vec2 v_uv;

  ${COMMON}

  // 相机正交基：yaw 绕竖直轴转方位，pitch 抬头把视线从地平线抬向天顶
  void viewBasis(out vec3 right, out vec3 up, out vec3 forward) {
    float cy = cos(u_yaw), sy = sin(u_yaw);
    float cp = cos(u_pitch), sp = sin(u_pitch);
    right = vec3(cy, 0.0, -sy);
    up = vec3(-sy * sp, cp, -cy * sp);
    forward = vec3(sy * cp, sp, cy * cp);
  }

  // 银河：银纬由天球方向与银河法线的夹角决定，整条带固定在天上，
  // 随 yaw/pitch 自然旋转；detail 随缩放增频，推近时不断涌现新层次。
  vec3 renderGalaxy(vec3 dir, float zoom, out float dustMask) {
    vec3 normal, tangent;
    galaxyFrame(normal, tangent);
    float lat = dot(dir, normal);
    float along = dot(dir, tangent);
    float boost = 1.0 + log2(zoom) * 1.15;
    float dream = smoothstep(1.0, 6.0, zoom);

    // 银道面不是均匀亮带：银心方向厚、反银心方向薄
    float coreSide = smoothstep(0.9, -0.8, along);
    float width = mix(0.075, 0.125, coreSide);
    float band = exp(-lat * lat / (width * width));
    float wide = exp(-lat * lat * 8.0);

    // 星流沿银道面被拉长，横向上保留细密的明暗纤维
    vec3 flow = vec3(lat * 46.0 * boost, along * 3.2 * boost, 0.0);
    float stream = fbm(flow + 3.0);
    float fine = fbm(flow * 3.1 + 21.0);
    float knots = smoothstep(0.46, 0.78, stream) * smoothstep(0.42, 0.76, fine);

    // 暗尘埃：沿银道面蜿蜒的暗带 + 若干团块状暗星云（煤袋），
    // 它们遮住背后的星光，是真实银河里最醒目的结构
    float dustWarp = 0.055 * (fbm(vec3(along * 2.2, 0.0, 2.0)) - 0.5);
    float dustBand = fbm(vec3((lat - dustWarp) * 22.0 * boost, along * 2.6 * boost, 7.0) + 9.0);
    float clump = fbm(vec3(lat * 9.0, along * 5.0, 17.0) + 31.0);
    float dust = smoothstep(0.47, 0.66, dustBand) * band
               + smoothstep(0.58, 0.76, clump) * band * 0.7;
    dustMask = clamp(dust, 0.0, 1.0);

    // 银河本身是无数 unresolved 恒星叠成的雾光：偏冷白，银心偏暖
    vec3 cool = vec3(0.42, 0.56, 0.86);
    vec3 warm = vec3(1.0, 0.82, 0.62);
    vec3 tint = mix(cool, warm, coreSide * 0.8);
    // 放大时雾光不跟着变亮：真实望远镜里银河仍是一片暗星，不是一片灰雾
    float grain = 0.022 + stream * 0.1 + fine * 0.04 + knots * 0.1;
    vec3 color = tint * band * grain * (1.0 - dustMask * 0.96);
    color += cool * wide * 0.012;
    // 银心方向：大范围暖晕 + 中央亮结，但不做成对称的圆形光斑
    float core = exp(-along * along * 3.2) * exp(-lat * lat * 14.0);
    color += warm * core * 0.14;
    color += vec3(1.0, 0.94, 0.84) * exp(-along * along * 30.0) * exp(-lat * lat * 420.0) * 0.24;
    return color;
  }

  // 发射星云：只出现在银道面附近、贴着恒星形成区，颜色克制而非铺满全天
  vec3 renderNebula(vec3 dir, float dustMask, float zoom, float time, out float nebulaMask) {
    vec3 normal, tangent;
    galaxyFrame(normal, tangent);
    float lat = dot(dir, normal);
    float along = dot(dir, tangent);
    float boost = 1.0 + log2(zoom) * 1.15;
    // 云气集中在银道面 ±15° 内
    float confinement = exp(-lat * lat * 26.0);
    vec3 point = dir * 3.8 * boost + vec3(0.0, 0.0, time * 0.006);
    float wisps = fbm(point + 11.0);
    float detail = fbm(point * 2.7 + vec3(4.0, 0.0, time * 0.01));
    float veil = smoothstep(0.5, 0.8, wisps) * confinement;
    float ridge = smoothstep(0.54, 0.8, detail) * veil;
    // 氢发射区的品红与氧的青，按沿带方向分成几片，不做对称色带
    float patch = smoothstep(0.35, 0.75, fbm(vec3(along * 3.0, lat * 4.0, 23.0)));
    vec3 cyan = vec3(0.16, 0.52, 0.92);
    vec3 magenta = vec3(0.72, 0.26, 0.7);
    vec3 tint = mix(magenta, cyan, patch);
    nebulaMask = clamp(veil + ridge, 0.0, 1.0);
    float dream = smoothstep(1.0, 6.0, zoom);
    return tint * (veil * 0.035 + ridge * 0.11) * (1.0 + dream * 0.9) * (1.0 - dustMask * 0.85);
  }

  // 球面星层：三维网格哈希把星点钉在天球方向上，检查最近的 8 个网格。
  // 星芒长度被限制在网格内，避免检查 27 邻域带来的三倍开销。
  // 星等在幂律分布上（暗星远多于亮星），密度随银纬升高而下降，
  // 半径以「屏幕像素对应的角」为单位，缩放时星点永远锐利。
  vec3 starLayer(vec3 dir, float scale, float seed, float density, float gain,
                 vec3 right, vec3 up, float pxAngle, float galacticLat,
                 float airmass, float dustMask, float zoom) {
    vec3 grid = dir * scale;
    vec3 base = floor(grid);
    vec3 fracPart = fract(grid);
    vec3 shift = step(vec3(0.5), fracPart) * 2.0 - 1.0;
    // 银道面附近恒星密度高于银极，但只是一条带，不是铺满全天；
    // 推近时略增密度，让更暗的星随视角浮现（而不是把星点抹掉）
    float galacticBoost = mix(1.0, 1.55, exp(-galacticLat * galacticLat * 30.0));
    float zoomDensity = mix(1.0, 1.35, smoothstep(1.0, 7.0, zoom));
    float localDensity = density * galacticBoost * zoomDensity;
    vec3 total = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      vec3 corner = vec3(mod(float(i), 2.0), mod(floor(float(i) / 2.0), 2.0), mod(floor(float(i) / 4.0), 2.0));
      vec3 id = base + corner * shift;
      vec3 hash = hash33(id + vec3(seed));
      if (hash.x > localDensity) continue;
      vec3 starDir = normalize(id + vec3(0.5) + (hash - vec3(0.5)) * 0.8);
      // 暗尘埃带背后的星被遮掉一部分，银河因此出现真实的暗隙
      if (hash.z < dustMask * 0.72) continue;
      vec3 delta = dir - starDir;
      float dist = length(delta);

      // 星等：均匀随机数取高次幂 → 绝大多数是极暗星，极少数亮到能生星芒
      float magnitude = pow(hash31(id + vec3(seed + 5.0)), 5.0);
      // 暗星一律针尖大小，只有亮星才略微变大，避免满屏同尺寸白点
      float radius = pxAngle * mix(0.42, 1.9, pow(magnitude, 2.4));
      float core = exp(-dist * dist / (radius * radius));
      float halo = exp(-dist * dist / ((radius * 2.2) * (radius * 2.2))) * 0.06 * magnitude;
      // 低仰角的大气湍流让亮星明显眨眼，天顶的星几乎稳定
      float scintillation = (1.0 - airmass) * (0.5 + magnitude * 0.5);
      float twinkle = 1.0 - scintillation * 0.24 * (0.5 + 0.5 * sin(u_time * (1.3 + hash.x * 3.0) + hash.y * 60.0));
      vec3 tint = starColor(hash31(id + vec3(seed + 4.0)));
      // 大气红化：低空的星偏暖且变暗
      tint = mix(tint, vec3(1.0, 0.68, 0.46), (1.0 - airmass) * 0.4);
      float energy = mix(0.012, 6.5, pow(magnitude, 4.0)) * airmass;
      total += tint * (core + halo) * twinkle * energy;

      // 只有最亮的那一小撮星生成衍射星芒
      if (magnitude > 0.975) {
        vec2 local = vec2(dot(delta, right), dot(delta, up)) / pxAngle;
        vec2 r = rot(0.32) * local;
        float spike = exp(-abs(r.y) * 2.6) * exp(-abs(r.x) * 0.12)
                    + exp(-abs(r.x) * 2.6) * exp(-abs(r.y) * 0.12);
        float bloom = exp(-dot(local, local) * 0.06) * 0.9;
        total += tint * (spike * 1.3 + bloom) * (magnitude - 0.975) * 46.0 * airmass;
      }
    }
    return total * gain;
  }

  void main() {
    float shortSide = min(u_res.x, u_res.y);
    vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / shortSide;
    vec3 right, up, forward;
    viewBasis(right, up, forward);
    vec3 dir = normalize(forward + (p.x * right + p.y * up) * u_fov);

    // 天地分界就是一条起伏的山脊线，随方位角变化，不是一条死板直线
    float azimuth = atan(dir.z, dir.x);
    float ridge = -0.055
      + 0.045 * fbm(vec3(azimuth * 2.4, 0.0, 0.0))
      + 0.016 * fbm(vec3(azimuth * 8.5, 0.0, 5.0));
    // 地侧再叠两层更低的山脊，越往下越近、越暗，形成纵深
    float ridgeMid = ridge - 0.028 + 0.014 * fbm(vec3(azimuth * 5.0, 0.0, 17.0));
    float ridgeNear = ridge - 0.058 + 0.01 * fbm(vec3(azimuth * 11.0, 0.0, 29.0));
    float above = smoothstep(ridge - 0.002, ridge + 0.002, dir.y);

    vec3 color = vec3(0.004, 0.007, 0.018);
    if (above > 0.001) {
      // 深空底色：接近黑，只留一点点冷蓝，真实夜空的天极并不发亮
      float depth = fbm(dir * 1.6 + vec3(3.0));
      color += vec3(0.002, 0.003, 0.009) + vec3(0.005, 0.007, 0.018) * depth;

      vec3 normal, tangent;
      galaxyFrame(normal, tangent);
      float galacticLat = dot(dir, normal);

      float dustMask = 0.0;
      color += renderGalaxy(dir, u_zoom, dustMask);
      float nebulaMask = 0.0;
      color += renderNebula(dir, dustMask, u_zoom, u_time, nebulaMask);

      float pxAngle = u_fov / shortSide;
      // 大气质量：天顶几乎无消光，贴近地平线星光被吃掉大半并偏红
      float heightAbove = max(dir.y - ridge, 0.0);
      float airmass = mix(0.28, 1.0, smoothstep(0.0, 0.8, dir.y));
      // 四层星场：远层极密极暗，近层稀疏明亮，整体密度随银纬变化
      color += starLayer(dir, 190.0, 1.0, 0.13, 0.4, right, up, pxAngle, galacticLat, airmass, dustMask, u_zoom);
      color += starLayer(dir, 88.0, 7.0, 0.10, 0.8, right, up, pxAngle, galacticLat, airmass, dustMask, u_zoom);
      color += starLayer(dir, 38.0, 13.0, 0.075, 1.4, right, up, pxAngle, galacticLat, airmass, dustMask, u_zoom);
      color += starLayer(dir, 15.0, 29.0, 0.04, 2.4, right, up, pxAngle, galacticLat, airmass, dustMask, u_zoom);

      // 地平线的大气辉光：落日余温与远处城市光污染
      color += vec3(0.42, 0.2, 0.1) * exp(-heightAbove * 17.0) * 0.13;
      color += vec3(0.1, 0.14, 0.3) * exp(-heightAbove * 6.0) * 0.045;
    }

    // 大地：三层山峦剪影，越远的山越亮（大气散射），近景压到近黑但不留死板色块
    float layerMid = smoothstep(ridgeMid - 0.002, ridgeMid + 0.002, dir.y);
    float layerNear = smoothstep(ridgeNear - 0.002, ridgeNear + 0.002, dir.y);
    float groundNoise = fbm(vec3(dir.x * 7.0, 0.0, dir.z * 7.0));
    vec3 nearColor = vec3(0.007, 0.01, 0.02) + vec3(0.01, 0.012, 0.024) * groundNoise;
    vec3 midColor = vec3(0.018, 0.026, 0.052);
    vec3 farColor = vec3(0.045, 0.056, 0.1);
    vec3 ground = mix(nearColor, midColor, layerNear);
    ground = mix(ground, farColor, layerMid);
    // 贴着地平线的薄雾，把山脊与夜空揉在一起
    ground += vec3(0.07, 0.06, 0.075) * exp(-abs(dir.y - ridge) * 26.0) * 0.55;
    color = mix(ground, color, above);
    // 三条山脊各镀一线冷光，勾出层层远去的轮廓
    float edges = exp(-abs(dir.y - ridge) * 320.0) * 0.36
                + exp(-abs(dir.y - ridgeMid) * 260.0) * 0.16
                + exp(-abs(dir.y - ridgeNear) * 220.0) * 0.08;
    color += vec3(0.2, 0.24, 0.4) * edges;

    gl_FragColor = vec4(color, 1.0);
  }
`;

// ── 提亮：抽出超过阈值的 HDR 能量，作为辉光的种子 ──
const BRIGHT_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D u_tex;
  uniform float u_threshold;
  varying vec2 v_uv;
  void main() {
    vec3 c = texture2D(u_tex, v_uv).rgb;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float contribution = max(lum - u_threshold, 0.0) / max(lum, 0.0001);
    gl_FragColor = vec4(c * contribution, 1.0);
  }
`;

// ── 可分离高斯模糊：横向与纵向各跑一遍 ──
const BLUR_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D u_tex;
  uniform vec2 u_step;
  varying vec2 v_uv;
  void main() {
    vec3 sum = texture2D(u_tex, v_uv).rgb * 0.227027;
    sum += (texture2D(u_tex, v_uv + u_step * 1.3846).rgb + texture2D(u_tex, v_uv - u_step * 1.3846).rgb) * 0.316216;
    sum += (texture2D(u_tex, v_uv + u_step * 3.2308).rgb + texture2D(u_tex, v_uv - u_step * 3.2308).rgb) * 0.070270;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

// ── 合成：场景 + 双尺度辉光，ACES 色调映射后做暗角与抖动 ──
const COMPOSITE_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D u_scene;
  uniform sampler2D u_bloomNear;
  uniform sampler2D u_bloomFar;
  varying vec2 v_uv;

  ${COMMON}

  vec3 aces(vec3 x) {
    const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec3 scene = texture2D(u_scene, v_uv).rgb;
    vec3 near = texture2D(u_bloomNear, v_uv).rgb;
    vec3 far = texture2D(u_bloomFar, v_uv).rgb;
    vec3 hdr = scene + near * 0.8 + far * 0.6;
    vec3 mapped = pow(aces(hdr * 1.15), vec3(0.9));
    vec2 q = v_uv - 0.5;
    mapped *= 1.0 - dot(q, q) * 0.45;
    float dither = (hash31(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 255.0;
    gl_FragColor = vec4(mapped + dither, 1.0);
  }
`;

/** 单帧渲染参数 */
export type SkyFrame = {
  /** 累计秒数，驱动闪烁与云气漂移 */
  time: number;
  /** 方位角，弧度；拖拽水平移动改变 */
  yaw: number;
  /** 仰角，弧度；拖拽垂直移动改变 */
  pitch: number;
  /** 视场系数，等于 BASE_FOV / zoom */
  fov: number;
  /** 缩放倍数，驱动银河细节层级 */
  zoom: number;
};

export type Sky = {
  draw(frame: SkyFrame): void;
  destroy(): void;
};

/** 初始垂直视场系数：约 60°；放大时按 zoom 收窄 */
export const BASE_FOV = 1.15;
const VERTEX_SIZE = 2;
/** 像素比上限：后处理管线开销随像素数线性增长 */
const MAX_DPR = 1.75;
const FALLBACK_DPR = 1.25;

/** 创建天球渲染器；浏览器不支持 WebGL 时返回 undefined，由调用方退回静态背景 */
export function createSky(canvas: HTMLCanvasElement): Sky | undefined {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return undefined;

  const halfFloatExt = gl.getExtension('OES_texture_half_float');
  const floatExt = gl.getExtension('OES_texture_float');
  const halfLinear = gl.getExtension('OES_texture_half_float_linear');
  const floatLinear = gl.getExtension('OES_texture_float_linear');
  gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('WEBGL_color_buffer_float');
  const useHalf = !!halfFloatExt;
  const useFloat = !useHalf && !!floatExt;
  let textureType = useHalf ? halfFloatExt!.HALF_FLOAT_OES : useFloat ? gl.FLOAT : gl.UNSIGNED_BYTE;
  let hdrAvailable = useHalf || useFloat;
  let linearFilter = hdrAvailable ? (useHalf ? !!halfLinear : !!floatLinear) : true;
  const dprCap = hdrAvailable ? MAX_DPR : FALLBACK_DPR;
  const dpr = Math.min(window.devicePixelRatio || 1, dprCap);

  function compile(type: number, source: string) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader compile failed');
    return shader;
  }

  function buildProgram(fragmentSource: string) {
    const program = gl.createProgram()!;
    const vertex = compile(gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Program link failed');
    return program;
  }

  let sceneProgram: WebGLProgram;
  let brightProgram: WebGLProgram;
  let blurProgram: WebGLProgram;
  let compositeProgram: WebGLProgram;
  try {
    sceneProgram = buildProgram(SCENE_FRAGMENT);
    brightProgram = buildProgram(BRIGHT_FRAGMENT);
    blurProgram = buildProgram(BLUR_FRAGMENT);
    compositeProgram = buildProgram(COMPOSITE_FRAGMENT);
  } catch (error) {
    // 着色器编译失败时留一条可诊断的日志，避免整片天空静默变黑
    console.error('[观星台] 天球着色器编译失败', error);
    return undefined;
  }

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  function bindQuad(program: WebGLProgram) {
    const position = gl.getAttribLocation(program, 'a_pos');
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, VERTEX_SIZE, gl.FLOAT, false, 0, 0);
  }

  const uniforms = {
    scene: {
      res: gl.getUniformLocation(sceneProgram, 'u_res'),
      time: gl.getUniformLocation(sceneProgram, 'u_time'),
      yaw: gl.getUniformLocation(sceneProgram, 'u_yaw'),
      pitch: gl.getUniformLocation(sceneProgram, 'u_pitch'),
      fov: gl.getUniformLocation(sceneProgram, 'u_fov'),
      zoom: gl.getUniformLocation(sceneProgram, 'u_zoom'),
    },
    bright: {
      tex: gl.getUniformLocation(brightProgram, 'u_tex'),
      threshold: gl.getUniformLocation(brightProgram, 'u_threshold'),
    },
    blur: {
      tex: gl.getUniformLocation(blurProgram, 'u_tex'),
      step: gl.getUniformLocation(blurProgram, 'u_step'),
    },
    composite: {
      scene: gl.getUniformLocation(compositeProgram, 'u_scene'),
      bloomNear: gl.getUniformLocation(compositeProgram, 'u_bloomNear'),
      bloomFar: gl.getUniformLocation(compositeProgram, 'u_bloomFar'),
    },
  };

  type Target = { framebuffer: WebGLFramebuffer; texture: WebGLTexture; width: number; height: number };

  function createTarget(width: number, height: number): Target | undefined {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, textureType, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linearFilter ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linearFilter ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!complete) {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(framebuffer);
      return undefined;
    }
    return { framebuffer, texture, width, height };
  }

  const targets: Target[] = [];
  let scene: Target | undefined;
  let bright: Target | undefined;
  let blurA: Target | undefined;
  let blurB: Target | undefined;
  let bloomNear: Target | undefined;
  let bloomFar: Target | undefined;
  let initialized = false;

  function disposeTargets() {
    for (const target of targets) {
      gl.deleteTexture(target.texture);
      gl.deleteFramebuffer(target.framebuffer);
    }
    targets.length = 0;
  }

  function resize() {
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width === width && canvas.height === height && initialized) return;
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
    const halfWidth = Math.max(1, Math.round(width / 2));
    const halfHeight = Math.max(1, Math.round(height / 2));
    const sizes: Array<[number, number]> = [
      [width, height],
      [halfWidth, halfHeight], [halfWidth, halfHeight],
      [halfWidth, halfHeight], [halfWidth, halfHeight], [halfWidth, halfHeight],
    ];
    const allocate = () => {
      disposeTargets();
      const list = sizes.map(([w, h]) => createTarget(w, h));
      if (list.some((target) => !target)) {
        disposeTargets();
        return undefined;
      }
      targets.push(...(list as Target[]));
      return list as Target[];
    };
    let list = allocate();
    // 浮点颜色缓冲不可渲染时退回 8 位缓冲：画面略收敛，但绝不留黑屏
    if (!list && hdrAvailable) {
      hdrAvailable = false;
      textureType = gl.UNSIGNED_BYTE;
      linearFilter = true;
      list = allocate();
    }
    if (!list) {
      initialized = false;
      return;
    }
    [scene, bright, blurA, blurB, bloomNear, bloomFar] = list;
    initialized = true;
  }

  function bindTexture(unit: number, texture: WebGLTexture, location: WebGLUniformLocation | null) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(location, unit);
  }

  function drawTo(target: Target | undefined) {
    if (target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.viewport(0, 0, target.width, target.height);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function blurPass(source: WebGLTexture, temp: Target, destination: Target, radius: number) {
    gl.useProgram(blurProgram);
    bindQuad(blurProgram);
    bindTexture(0, source, uniforms.blur.tex);
    gl.uniform2f(uniforms.blur.step, radius / destination.width, 0);
    drawTo(temp);
    bindTexture(0, temp.texture, uniforms.blur.tex);
    gl.uniform2f(uniforms.blur.step, 0, radius / destination.height);
    drawTo(destination);
  }

  window.addEventListener('resize', resize);

  return {
    draw({ time, yaw, pitch, fov, zoom }: SkyFrame) {
      resize();
      if (!initialized || !scene || !bright || !blurA || !blurB || !bloomNear || !bloomFar) return;

      gl.useProgram(sceneProgram);
      bindQuad(sceneProgram);
      gl.uniform2f(uniforms.scene.res, canvas.width, canvas.height);
      gl.uniform1f(uniforms.scene.time, time);
      gl.uniform1f(uniforms.scene.yaw, yaw);
      gl.uniform1f(uniforms.scene.pitch, pitch);
      gl.uniform1f(uniforms.scene.fov, fov);
      gl.uniform1f(uniforms.scene.zoom, zoom);
      drawTo(scene);

      gl.useProgram(brightProgram);
      bindQuad(brightProgram);
      bindTexture(0, scene.texture, uniforms.bright.tex);
      gl.uniform1f(uniforms.bright.threshold, hdrAvailable ? 0.85 : 0.6);
      drawTo(bright);

      blurPass(bright.texture, blurA, bloomNear, 1.2);
      blurPass(bloomNear.texture, blurB, bloomFar, 3.4);

      gl.useProgram(compositeProgram);
      bindQuad(compositeProgram);
      bindTexture(0, scene.texture, uniforms.composite.scene);
      bindTexture(1, bloomNear.texture, uniforms.composite.bloomNear);
      bindTexture(2, bloomFar.texture, uniforms.composite.bloomFar);
      drawTo(undefined);
    },
    destroy() {
      window.removeEventListener('resize', resize);
      disposeTargets();
      gl.deleteBuffer(buffer);
      gl.deleteProgram(sceneProgram);
      gl.deleteProgram(brightProgram);
      gl.deleteProgram(blurProgram);
      gl.deleteProgram(compositeProgram);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
