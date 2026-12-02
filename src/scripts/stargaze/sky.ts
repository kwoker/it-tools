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

  // 北天极：北纬 35° 处，它悬在正北天空约 35° 高，而不是天顶。
  // 地球自西向东自转，天球便绕这根轴自东向西转，星星因此东升西落。
  const vec3 CELESTIAL_POLE = vec3(0.0, 0.5736, 0.8192);

  // 把视线方向反旋回「天球固定坐标」：等价于让整片天球绕极轴正向转过 a。
  // 用 Rodrigues 公式，不必为任意轴另建一组正交基。
  vec3 spinBack(vec3 v, float a) {
    float c = cos(a), s = sin(a);
    return v * c - cross(CELESTIAL_POLE, v) * s
         + CELESTIAL_POLE * dot(CELESTIAL_POLE, v) * (1.0 - c);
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
    // 银道面整体高挂天幕：横跨视野时两端都保持在 23° 以上仰角，
    // 不再像旧版那样右端一路斜落到山脊上
    normal = normalize(vec3(0.30, 1.0, -0.95));
    tangent = normalize(cross(normal, vec3(0.0, 0.0, 1.0)));
  }

  // 山脊用周期性谐波造出明显的主峰与鞍部，再叠一层细碎岩棱。
  // 三层相位与频率都不同，高度略有交叠，天际线因此有真正的远近层次而非平行线。
  float ridgeFar(float azimuth) {
    float peaks = 0.5 + 0.32 * sin(azimuth * 2.0 + 0.7)
                + 0.16 * sin(azimuth * 5.0 + 2.1)
                + 0.08 * sin(azimuth * 11.0 + 4.3);
    return 0.085 + 0.115 * peaks + 0.012 * fbm(vec3(azimuth * 9.0, 0.0, 3.0));
  }
  float ridgeMid(float azimuth) {
    float peaks = 0.5 + 0.34 * sin(azimuth * 3.0 + 2.4)
                + 0.18 * sin(azimuth * 7.0 + 0.6)
                + 0.10 * sin(azimuth * 15.0 + 1.7);
    return 0.030 + 0.105 * peaks + 0.010 * fbm(vec3(azimuth * 13.0, 0.0, 17.0));
  }
  float ridgeNear(float azimuth) {
    float peaks = 0.5 + 0.36 * sin(azimuth * 4.0 + 4.1)
                + 0.20 * sin(azimuth * 9.0 + 3.2)
                + 0.12 * sin(azimuth * 19.0 + 0.9);
    return -0.045 + 0.095 * peaks + 0.008 * fbm(vec3(azimuth * 21.0, 0.0, 29.0));
  }

  // 北极光：真实极光只出现在高纬、贴着北方低空的「极光椭圆」上，
  // 不会升到天顶、更不会横跨银河。这里把帘幕钉在西北低空（az≈-0.7），
  // 底缘贴近山脊、向上抽出竖向光柱并渐隐成绿→青→紫的弧带，
  // 与斜贯天幕的银河分开。
  vec3 renderAurora(vec3 dir, float time) {
    float az = atan(dir.x, dir.z);
    float elevation = dir.y;

    // 横向以西北为中心，两端柔和淡出；纵向取极光椭圆的一段。
    // 弧顶由一道主峰加一道次峰叠出：主峰处帘幕抽得更高，向银河一侧渐低，
    // 因此既不是平顶色带，也不会斜着爬去撞上银河。
    float horizontal = exp(-pow((az + 0.72) / 0.55, 2.0));
    float main = exp(-pow((az + 0.72) / 0.26, 2.0));
    float secondary = 0.55 * exp(-pow((az + 0.28) / 0.22, 2.0));
    float arc = 0.35 + 0.65 * clamp(main + secondary, 0.0, 1.0);
    // 顶缘压在 15° 仰角以内，帘幕只在山脊上方薄薄一层，不铺满半屏
    float top = 0.09 + 0.14 * arc + 0.045 * main * main;
    float vertical = smoothstep(0.02, 0.12, elevation)
                   * (1.0 - smoothstep(top - 0.05, top + 0.10, elevation));
    float window = horizontal * vertical;
    if (window < 0.001) return vec3(0.0);

    // 帘幕底缘随噪声起伏并缓慢摆动，形成自然的波浪弧
    float fold = fbm(vec3(az * 3.0 + time * 0.015, 0.0, 5.0));
    float sway = 0.014 * sin(time * 0.16 + az * 6.0)
               + 0.009 * sin(time * 0.09 - az * 11.0);
    float base = 0.075 + 0.030 * fold + sway;
    float height = elevation - base;
    float localTop = top - base;
    if (height < -0.04 || height > localTop + 0.06) return vec3(0.0);

    // 大尺度明暗：沿弧带分出主亮段与暗隙，连续渐入渐出而不是把帘幕切断
    float segments = 0.45 + 0.55 * noise3(vec3(az * 3.2, 0.0, 7.0));
    segments *= 0.75 + 0.25 * noise3(vec3(az * 9.0 + time * 0.02, 0.0, 3.0));

    // 帘幕竖纹：细密窄纹叠两层噪声漂移，纹路随高度轻微倾斜。
    // 暗隙不全黑，才像连续褶皱的帘幕而非一根根探照灯光柱
    float drift = time * 0.03;
    float lean = az * 52.0 + height * 1.8;
    float n1 = noise3(vec3(lean, height * 0.5, drift));
    float n2 = noise3(vec3(az * 96.0 + height * 1.2, 0.0, drift * 1.4));
    float strand = 0.5 + 0.5 * sin(az * 165.0 + height * 2.0 + 9.0 * n1);
    float strandFine = 0.5 + 0.5 * sin(az * 310.0 - height * 3.0 + 3.0 * n2);
    float columns = 0.32 + 0.68 * pow(clamp(0.58 * strand + 0.42 * n2, 0.0, 1.0), 1.5);
    columns *= 0.82 + 0.18 * strandFine;
    float shimmer = 0.60 + 0.40 * noise3(vec3(az * 8.0, height * 1.6, time * 0.09));

    // 相对高度决定色阶，同时让帘幕向上指数渐隐、顶端不收成尖锥
    float h = clamp(height / max(localTop, 0.06), 0.0, 1.0);
    float falloff = exp(-h * 1.5);
    float envelope = smoothstep(-0.035, 0.008, height);
    float body = envelope * columns * segments * shimmer * falloff * (0.45 + 0.75 * arc);
    // 底缘一条连续的亮线：真实极光最亮的就是 100km 附近的氧绿下边缘
    float rim = exp(-pow((height - 0.004) * 38.0, 2.0))
              * (0.35 + 0.65 * columns) * segments;

    // 炫彩：底缘氧绿主导 → 中段青 → 高处紫；高层氧红线只出现在主峰亮段，
    // 真实极光也是强帘幕顶端才泛玫红，不会整条弧带一起花
    vec3 green = vec3(0.20, 1.0, 0.42);
    vec3 teal = vec3(0.10, 0.85, 0.72);
    vec3 violet = vec3(0.55, 0.30, 0.95);
    vec3 rose = vec3(1.0, 0.32, 0.55);
    vec3 tint = mix(green, teal, smoothstep(0.10, 0.45, h));
    tint = mix(tint, violet, smoothstep(0.38, 0.78, h));
    float redCap = main * smoothstep(0.38, 0.92, h) * 0.85;
    tint = mix(tint, rose, redCap);
    tint *= mix(1.0, 0.85, smoothstep(0.60, 1.0, h));
    float hueDrift = 0.5 + 0.5 * sin(az * 7.0 + time * 0.06);
    tint = mix(tint, mix(teal, rose, 0.55), hueDrift * 0.12);

    // 帘幕外一圈极淡冷辉，让极光与夜空融合而不是硬贴上去
    float glow = exp(-max(height, 0.0) * 9.0) * 0.012;
    return (tint * body * 1.55 + vec3(0.50, 1.0, 0.60) * rim * 0.55
            + vec3(0.14, 0.42, 0.80) * glow) * window;
  }

  // 月亮：钉在天球上的一轮蛾眉残月（约两成受光），高悬东侧约 50° 仰角。
  // 月面用切平面局部坐标
  // 绘制月海与环形山，明暗界线取球面法线与光照方向的零等值线，
  // 因此是弧而不是一条直边；暗面留极淡地照，亮缘仍有环形山亮环。
  const float MOON_RADIUS = 0.050;

  vec3 moonDirection() {
    // 独悬东侧高空（银纬 +0.33，银河带上方），与西北低空的极光对角相望
    return normalize(vec3(0.40, 0.66, 0.64));
  }

  // 撞击坑：坑内压暗、坑缘一圈亮环
  float moonCrater(vec2 uv, vec2 center, float radius) {
    float d = length(uv - center);
    float bowl = 1.0 - smoothstep(radius * 0.55, radius, d);
    float rim = exp(-abs(d - radius) * 90.0);
    return -bowl * 0.20 + rim * 0.10;
  }

  void renderMoon(vec3 dir, out vec3 discColor, out float discMask, out vec3 halo) {
    vec3 moonDir = moonDirection();
    float d = length(dir - moonDir);

    // 月华：只紧贴月缘一小圈，蛾眉月不需要铺天盖地的光晕
    halo = vec3(0.55, 0.62, 0.85) * exp(-d * d / (MOON_RADIUS * MOON_RADIUS * 4.0)) * 0.075
         + vec3(0.30, 0.40, 0.65) * exp(-d * 34.0) * 0.030;

    discMask = 1.0 - smoothstep(MOON_RADIUS - 0.0015, MOON_RADIUS + 0.0015, d);
    if (discMask < 0.001) {
      discColor = vec3(0.0);
      return;
    }

    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), moonDir));
    vec3 north = normalize(cross(moonDir, east));
    vec2 uv = vec2(dot(dir - moonDir, east), dot(dir - moonDir, north)) / MOON_RADIUS;
    float r2 = dot(uv, uv);
    float sphereZ = sqrt(max(0.0, 1.0 - min(r2, 1.0)));

    // 月海：大尺度冷灰暗斑 + 细碎月面纹理，明暗对比拉够才看得清
    float maria = fbm(vec3(uv * 1.9 + vec2(3.0, -1.0), 0.0));
    float darkSea = smoothstep(0.42, 0.68, maria);
    float grain = fbm(vec3(uv * 7.0, 0.0));
    vec3 highland = vec3(0.94, 0.92, 0.86);
    vec3 mare = vec3(0.30, 0.34, 0.43);
    vec3 albedo = mix(highland, mare, darkSea) * (0.86 + 0.18 * grain);

    // 几处亮坑与从主坑向外发散的辐射纹
    float craters = moonCrater(uv, vec2(0.32, 0.30), 0.17)
                  + moonCrater(uv, vec2(-0.22, -0.38), 0.12)
                  + moonCrater(uv, vec2(0.08, 0.58), 0.09)
                  + moonCrater(uv, vec2(-0.52, 0.20), 0.07);
    float rays = pow(abs(sin(atan(uv.y - 0.30, uv.x - 0.32) * 9.0)), 22.0)
               * exp(-length(uv - vec2(0.32, 0.30)) * 2.2);
    albedo += vec3(0.55, 0.55, 0.52) * craters + vec3(0.10, 0.10, 0.09) * rays;

    // 明暗界线：dot(球面法线, 光向) 的零等值线；光向带明显负 z（太阳在月后侧方），
    // 零等值线被推到 uv.x≈0.66 的弧上，只留一道细窄亮弧，才是蛾眉月而非半轮
    float illum = dot(vec3(uv, sphereZ), normalize(vec3(0.90, 0.08, -0.82)));
    float lit = smoothstep(-0.03, 0.05, illum);
    float limb = 0.35 + 0.65 * sphereZ;
    vec3 surface = albedo * (0.08 + 0.92 * lit) * limb;
    // 暗面只留一层极淡的地照，亮缘附近仍看得到环形山的亮环
    surface += vec3(0.035, 0.042, 0.065) * (1.0 - lit) * limb;
    surface += vec3(0.24, 0.24, 0.22) * max(craters, 0.0) * lit * limb;

    // 只略高于 1，避免月面过曝成一片白、月海与明暗界线被冲掉
    discColor = surface * 1.18;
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
  uniform float u_spin;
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
    // 推近时收敛 unresolved 星雾：真实望远镜里银河仍是一片暗星，不是灰雾
    float haze = 1.0 - 0.5 * smoothstep(1.0, 6.0, zoom);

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
    float grain = 0.022 + (stream * 0.1 + fine * 0.04 + knots * 0.1) * haze;
    vec3 color = tint * band * grain * (1.0 - dustMask * 0.96);
    color += cool * wide * 0.012 * haze;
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
    // 把恒星、银河、星云、月亮连同计算它们所需的相机基向量一起反旋回天球固定系，
    // 于是整片天球相对地面绕北天极转了 u_spin；山脊、大地与极光仍用未旋转的 dir。
    vec3 skyDir = spinBack(dir, u_spin);
    vec3 skyRight = spinBack(right, u_spin);
    vec3 skyUp = spinBack(up, u_spin);

    // 三层山峦各自起伏：天际线取最高的峰，近处的山会挡住远山
    float azimuth = atan(dir.z, dir.x);
    float far = ridgeFar(azimuth);
    float mid = ridgeMid(azimuth);
    float near = ridgeNear(azimuth);
    float ridge = max(far, max(mid, near));
    float above = smoothstep(ridge - 0.001, ridge + 0.001, dir.y);

    vec3 color = vec3(0.004, 0.007, 0.018);
    if (above > 0.001) {
      // 深空底色：接近黑，只留一点点冷蓝，真实夜空的天极并不发亮
      float depth = fbm(skyDir * 1.6 + vec3(3.0));
      color += vec3(0.002, 0.003, 0.009) + vec3(0.005, 0.007, 0.018) * depth;

      vec3 normal, tangent;
      galaxyFrame(normal, tangent);
      float galacticLat = dot(skyDir, normal);

      float dustMask = 0.0;
      color += renderGalaxy(skyDir, u_zoom, dustMask);
      float nebulaMask = 0.0;
      color += renderNebula(skyDir, dustMask, u_zoom, u_time, nebulaMask);

      float pxAngle = u_fov / shortSide;
      // 大气质量：天顶几乎无消光，贴近地平线星光被吃掉大半并偏红
      float heightAbove = max(dir.y - ridge, 0.0);
      float airmass = mix(0.28, 1.0, smoothstep(0.0, 0.8, dir.y));
      // 蛾眉月的光很弱，只在月缘一小圈把星光轻轻压淡，不污染整片天幕
      float moonDistance = length(skyDir - moonDirection());
      float moonWash = 1.0 - 0.35 * exp(-moonDistance * 16.0);
      // 四层星场：远层极密极暗，近层稀疏明亮，整体密度随银纬变化
      vec3 stars = starLayer(skyDir, 190.0, 1.0, 0.13, 0.4, skyRight, skyUp, pxAngle, galacticLat, airmass, dustMask, u_zoom);
      stars += starLayer(skyDir, 88.0, 7.0, 0.10, 0.8, skyRight, skyUp, pxAngle, galacticLat, airmass, dustMask, u_zoom);
      stars += starLayer(skyDir, 38.0, 13.0, 0.075, 1.4, skyRight, skyUp, pxAngle, galacticLat, airmass, dustMask, u_zoom);
      stars += starLayer(skyDir, 15.0, 29.0, 0.04, 2.4, skyRight, skyUp, pxAngle, galacticLat, airmass, dustMask, u_zoom);
      color += stars * moonWash;

      // 月华先铺在星场之上，月面最后覆盖，山脊仍会挡住低空的月亮
      vec3 moonDisc = vec3(0.0);
      float moonMask = 0.0;
      vec3 moonHalo = vec3(0.0);
      renderMoon(skyDir, moonDisc, moonMask, moonHalo);
      color += moonHalo;

      // 北极光帘幕：钉在西北低空，星点仍能透过它，随镜头转动自然巡天
      color += renderAurora(dir, u_time);

      // 地平线的大气辉光：落日余温与远处城市光污染
      color += vec3(0.42, 0.2, 0.1) * exp(-heightAbove * 17.0) * 0.10;
      color += vec3(0.10, 0.13, 0.26) * exp(-heightAbove * 6.0) * 0.030;
      color = mix(color, moonDisc, moonMask);
    }

    // 大地：越远的山越亮（大气散射），近景压到近黑；层间用软过渡而非发光描边
    float layerNear = smoothstep(near - 0.0015, near + 0.0015, dir.y);
    float layerMid = smoothstep(mid - 0.0015, mid + 0.0015, dir.y);
    float groundNoise = fbm(vec3(dir.x * 9.0, 0.0, dir.z * 9.0));
    // 地面随方位起伏出山谷与坡面的明暗，避免低头时是一整块死黑
    float terrain = fbm(vec3(dir.x * 2.4, 0.0, dir.z * 2.4));
    float slopes = 0.5 + 0.5 * fbm(vec3(dir.x * 18.0, 0.0, dir.z * 18.0));
    vec3 nearColor = vec3(0.010, 0.014, 0.026)
                   + vec3(0.010, 0.013, 0.026) * groundNoise
                   + vec3(0.004, 0.006, 0.014) * terrain * slopes;
    vec3 midColor = vec3(0.018, 0.026, 0.050) + vec3(0.006, 0.008, 0.016) * terrain;
    vec3 farColor = vec3(0.034, 0.045, 0.082) + vec3(0.012, 0.014, 0.026) * groundNoise;
    vec3 ground = mix(nearColor, midColor, layerNear);
    ground = mix(ground, farColor, layerMid);
    // 贴着天际线的薄雾，把山脊与夜空揉在一起，但不再给每层镀冷光
    ground += vec3(0.05, 0.045, 0.06) * exp(-abs(dir.y - ridge) * 30.0) * 0.4;
    color = mix(ground, color, above);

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
  /** 天球绕北天极转过的角度，弧度；由地球自转驱动 */
  spin: number;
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
      spin: gl.getUniformLocation(sceneProgram, 'u_spin'),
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
    draw({ time, spin, yaw, pitch, fov, zoom }: SkyFrame) {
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
      gl.uniform1f(uniforms.scene.spin, spin);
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
