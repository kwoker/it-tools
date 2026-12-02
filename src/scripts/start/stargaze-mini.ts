/* 起始页「观星台」迷你星空：一小块会缓慢呼吸的深空切片。
   纯 canvas 绘制，零图片零请求；星点按固定伪随机分布，整体极缓慢横移，
   银河雾带斜贯、右下角一轮蛾眉月。组件被隐藏时暂停动画，不空耗 CPU。 */

type Star = { x: number; y: number; r: number; a: number; warm: number; phase: number };

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function setupStargazeMini(canvas: HTMLCanvasElement): (on: boolean) => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stars: Star[] = [];
  for (let i = 0; i < 220; i++) {
    const h1 = hash(i + 1), h2 = hash(i + 91), h3 = hash(i + 271), h4 = hash(i + 517), h5 = hash(i + 809);
    const x = h1;
    const y = h2;
    // 银河带沿 y ≈ 0.30 + 0.42x 斜贯，带内星点更密更亮
    const band = Math.exp(-Math.pow((y - (0.30 + 0.42 * x)) / 0.20, 2));
    const dense = h3 < 0.30 + band * 0.55;
    if (!dense) continue;
    stars.push({
      x, y,
      r: 0.35 + Math.pow(h4, 6) * 1.65,
      a: 0.28 + h5 * 0.72,
      warm: h2,
      phase: h1 * Math.PI * 2,
    });
  }

  let width = 0, height = 0, raf = 0, visible = true, start = performance.now();

  function size() {
    const dpr = Math.min(1.75, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    width = Math.max(100, rect.width);
    height = Math.max(60, rect.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame(now: number) {
    raf = 0;
    if (!visible || width <= 0) return;
    const t = reduced ? 0 : (now - start) / 1000;
    const drift = reduced ? 0 : t * 0.0022;

    // 深空底色：近黑冷蓝，底部略泛大气辉光
    const bg = ctx!.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#05070f');
    bg.addColorStop(0.62, '#080b16');
    bg.addColorStop(1, '#131a28');
    ctx!.fillStyle = bg;
    ctx!.fillRect(0, 0, width, height);

    // 斜贯的银河雾带：沿带方向的冷暖渐变，外圈冷白、中心偏暖
    ctx!.save();
    ctx!.globalCompositeOperation = 'screen';
    const glow = ctx!.createLinearGradient(0, height * 0.14, width, height * 0.88);
    glow.addColorStop(0, 'rgba(110,140,210,0.00)');
    glow.addColorStop(0.42, 'rgba(150,170,220,0.055)');
    glow.addColorStop(0.58, 'rgba(240,220,190,0.085)');
    glow.addColorStop(1, 'rgba(110,140,210,0.00)');
    ctx!.fillStyle = glow;
    ctx!.beginPath();
    ctx!.moveTo(0, height * 0.12);
    ctx!.lineTo(width, height * 0.54);
    ctx!.lineTo(width, height * 0.90);
    ctx!.lineTo(0, height * 0.48);
    ctx!.closePath();
    ctx!.fill();
    ctx!.restore();

    // 星点：极缓慢横移，越出右边界就从左边界绕回，形成连续巡天感
    for (const s of stars) {
      const x = ((s.x + drift) % 1) * width;
      const y = s.y * height;
      const twinkle = reduced ? 1 : 0.78 + 0.22 * Math.sin(t * 1.3 + s.phase);
      const alpha = s.a * twinkle;
      const r = s.r * (s.warm > 0.93 ? 1.25 : 1);
      const warm = s.warm > 0.86;
      ctx!.fillStyle = warm
        ? `rgba(255, 226, 186, ${alpha})`
        : s.warm < 0.12
          ? `rgba(186, 214, 255, ${alpha})`
          : `rgba(238, 242, 255, ${alpha})`;
      ctx!.beginPath();
      ctx!.arc(x, y, r, 0, Math.PI * 2);
      ctx!.fill();
      if (r > 1.4) {
        ctx!.strokeStyle = `rgba(255,255,255,${alpha * 0.35})`;
        ctx!.lineWidth = 0.6;
        ctx!.beginPath();
        ctx!.moveTo(x - r * 2.4, y); ctx!.lineTo(x + r * 2.4, y);
        ctx!.moveTo(x, y - r * 2.4); ctx!.lineTo(x, y + r * 2.4);
        ctx!.stroke();
      }
    }

    // 蛾眉月：右上一轮暗月盘，只留一道细窄亮弧
    const mx = width * 0.80, my = height * 0.26, mr = Math.min(width, height) * 0.115;
    ctx!.save();
    ctx!.fillStyle = 'rgba(126, 140, 170, 0.30)';
    ctx!.beginPath(); ctx!.arc(mx, my, mr, 0, Math.PI * 2); ctx!.fill();
    ctx!.beginPath();
    ctx!.arc(mx, my, mr, -Math.PI * 0.42, Math.PI * 0.42);
    ctx!.arc(mx - mr * 0.52, my, mr * 0.94, Math.PI * 0.36, -Math.PI * 0.36, true);
    ctx!.closePath();
    ctx!.fillStyle = 'rgba(244, 240, 228, 0.92)';
    ctx!.fill();
    ctx!.restore();
    // 极淡月华
    const halo = ctx!.createRadialGradient(mx, my, mr * 0.7, mx, my, mr * 3);
    halo.addColorStop(0, 'rgba(190, 205, 240, 0.10)');
    halo.addColorStop(1, 'rgba(190, 205, 240, 0)');
    ctx!.fillStyle = halo;
    ctx!.beginPath(); ctx!.arc(mx, my, mr * 3, 0, Math.PI * 2); ctx!.fill();

    // 底缘山脊剪影，呼应全屏观星台
    ctx!.fillStyle = 'rgba(8, 12, 24, 0.92)';
    ctx!.beginPath();
    ctx!.moveTo(0, height);
    for (let x = 0; x <= width; x += Math.max(8, width / 24)) {
      const k = x / width;
      const ridge = height * (0.90 - 0.035 * Math.sin(k * 7.0 + 1.1) - 0.02 * Math.sin(k * 15.0));
      ctx!.lineTo(x, ridge);
    }
    ctx!.lineTo(width, height);
    ctx!.closePath();
    ctx!.fill();

    if (!reduced && !document.hidden) raf = requestAnimationFrame(frame);
  }

  function play() {
    if (raf || !visible || reduced) { if (reduced) frame(performance.now()); return; }
    raf = requestAnimationFrame(frame);
  }

  size();
  addEventListener('resize', () => { size(); if (!raf) play(); });
  addEventListener('start:layout', () => { size(); if (!raf) play(); });
  if ('ResizeObserver' in window) new ResizeObserver(() => { size(); if (!raf) play(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && raf) { cancelAnimationFrame(raf); raf = 0; }
    else play();
  });
  frame(performance.now());

  return (on: boolean) => {
    visible = on;
    if (on) play();
    else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  };
}
