// 跳格子 · 粒子特效模块：尘土（落地/起跳/彩蛋）+ 气球爆开（死亡「吧唧」）+ 白闪
// 粒子对象池复用零 GC 抖动；气球色 = 皮肤主色（jump-skins.ts 的 skinColor），橡胶碎屑感

import * as THREE from 'three';

export interface GameFx {
  /** 落地/起跳扬尘 */
  burstDust(x: number, y: number, z: number, n: number): void;
  /** 彻底炸开：大块橡胶 + 碎屑 + 白闪（小人本体已在渲染层隐藏） */
  balloonBurst(x: number, y: number, z: number, color: number): void;
  /** 地面残渍：压扁的皮肤色一滩，慢淡出 */
  splat(x: number, y: number, z: number, color: number): void;
  /** 下压「收集能量」：一圈光点从四周飞向小人身体（吸入感），p 为蓄力比例 */
  chargeEnergy(x: number, y: number, z: number, p: number): void;
  /** 收工/起跳后清空能量粒子（不再飞向已离地的目标点） */
  clearEnergy(): void;
  /** 每帧推进（秒） */
  update(dt: number): void;
}

export function createFx(scene: THREE.Scene): GameFx {
  // ---------- 尘土：白色小球，抛物线飘散 ----------
  const dustGeo = new THREE.SphereGeometry(0.2, 8, 6);
  const dusts: { m: THREE.Mesh; vx: number; vy: number; vz: number; life: number }[] = [];
  for (let i = 0; i < 26; i++) {
    const m = new THREE.Mesh(dustGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true }));
    m.visible = false;
    scene.add(m);
    dusts.push({ m, vx: 0, vy: 0, vz: 0, life: 1 });
  }
  function burstDust(x: number, y: number, z: number, n: number) {
    let used = 0;
    for (const d of dusts) {
      if (d.life < 1) continue;
      d.m.visible = true;
      d.m.position.set(x, y + 0.2, z);
      d.m.scale.setScalar(0.6 + Math.random() * 0.6);
      const a = Math.random() * Math.PI * 2;
      const sp = 2.5 + Math.random() * 3.5;
      d.vx = Math.cos(a) * sp;
      d.vz = Math.sin(a) * sp;
      d.vy = 2 + Math.random() * 3.5;
      d.life = 0;
      if (++used >= n) break;
    }
  }

  // ---------- 下压「收集能量」：光点从四周螺旋飞向小人身体（吸入感） ----------
  // 能量色从青绿渐变到橙金：p 越大越炽热，收集快满时最亮
  const energyGeo = new THREE.OctahedronGeometry(0.16, 0);
  // 目标点由渲染层每次 chargeEnergy 传入最新玩家位置，update 里按螺旋插值飞向它
  const energies: { m: THREE.Mesh; a: number; r0: number; h0: number; life: number; dur: number; spin: number; tx: number; ty: number; tz: number }[] = [];
  for (let i = 0; i < 48; i++) {
    // 不受光材质：能量点保持原色冲击力
    const m = new THREE.Mesh(energyGeo, new THREE.MeshBasicMaterial({ color: 0x7fffd4, transparent: true }));
    m.visible = false;
    scene.add(m);
    energies.push({ m, a: 0, r0: 1, h0: 0, life: 1, dur: 0.5, spin: 0, tx: 0, ty: 0, tz: 0 });
  }
  const energyColorLow = new THREE.Color(0x6ee7d8); // 青绿：刚起步
  const energyColorHigh = new THREE.Color(0xffb347); // 橙金：蓄满炽热

  function chargeEnergy(x: number, y: number, z: number, p: number) {
    const color = energyColorLow.clone().lerp(energyColorHigh, p);
    // 蓄力越深，每帧发射越多、光点越大
    const n = 1 + (p > 0.5 ? 1 : 0) + (p >= 1 ? 1 : 0);
    let used = 0;
    for (const e of energies) {
      if (e.life < 1) continue;
      e.m.visible = true;
      e.a = Math.random() * Math.PI * 2;
      e.r0 = 1.6 + Math.random() * 1.2;
      e.h0 = -0.6 + Math.random() * 1.8; // 从脚底到头顶的随机高度起吸
      e.life = 0;
      e.dur = 0.38 + Math.random() * 0.22;
      e.spin = (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 4);
      (e.m.material as THREE.MeshBasicMaterial).color.copy(color);
      e.m.scale.setScalar(0.7 + p * 0.9);
      e.tx = x;
      e.ty = y;
      e.tz = z;
      if (++used >= n) break;
    }
  }
  function clearEnergy() {
    for (const e of energies) {
      e.life = 1;
      e.m.visible = false;
    }
  }

  // ---------- 彻底炸开：大块橡胶 + 碎屑 + 白闪（死亡「吧唧」） ----------
  const burstGeo = new THREE.SphereGeometry(0.16, 10, 8);
  const bursts: { m: THREE.Mesh; vx: number; vy: number; vz: number; life: number; decay: number }[] = [];
  for (let i = 0; i < 48; i++) {
    // 不受光材质：碎屑颜色保持皮肤原色的冲击力
    const m = new THREE.Mesh(burstGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
    m.visible = false;
    scene.add(m);
    bursts.push({ m, vx: 0, vy: 0, vz: 0, life: 1, decay: 1.7 });
  }
  const flash = new THREE.Mesh(
    new THREE.SphereGeometry(1, 18, 14),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }),
  );
  flash.visible = false;
  scene.add(flash);
  let flashT = 1;

  function balloonBurst(x: number, y: number, z: number, color: number) {
    const base = new THREE.Color(color);
    const dark = base.clone().multiplyScalar(0.55);
    const white = new THREE.Color(0xffffff);
    let used = 0;
    for (const p of bursts) {
      if (p.life < 1) continue;
      const chunk = used < 6; // 前 6 颗是大块「橡胶皮」，小碎屑追在后头
      p.m.visible = true;
      p.m.position.set(x, y + 0.4, z);
      // 六成皮肤主色、三成暗色橡胶、一成白屑，像彩色气球皮炸开
      const roll = Math.random();
      (p.m.material as THREE.MeshBasicMaterial).color.copy(roll < 0.6 ? base : roll < 0.9 ? dark : white);
      p.m.scale.setScalar(chunk ? 1.7 + Math.random() * 0.8 : 0.5 + Math.random() * 0.9);
      const a = Math.random() * Math.PI * 2;
      const up = 0.35 + Math.random() * 0.8; // 偏上抛更有炸开感
      const sp = chunk ? 5 + Math.random() * 6 : 7 + Math.random() * 10;
      p.vx = Math.cos(a) * sp * (1 - up * 0.5);
      p.vz = Math.sin(a) * sp * (1 - up * 0.5);
      p.vy = sp * up;
      p.life = 0;
      p.decay = chunk ? 1.0 : 1.7; // 大块留场更久，看得清是"本体的碎片"
      if (++used >= 34) break;
    }
    flashT = 0;
    flash.visible = true;
    flash.position.set(x, y + 0.5, z);
    flash.scale.setScalar(0.3);
    (flash.material as THREE.MeshBasicMaterial).opacity = 0.9;
  }

  // ---------- 地面残渍：压扁的一滩皮肤色，慢慢淡出 ----------
  const splatGeo = new THREE.SphereGeometry(0.5, 18, 10);
  const splats: { m: THREE.Mesh; life: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(splatGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }));
    m.visible = false;
    scene.add(m);
    splats.push({ m, life: 1 });
  }
  let splatIdx = 0;
  function splat(x: number, y: number, z: number, color: number) {
    const s = splats[splatIdx++ % splats.length]!;
    s.m.visible = true;
    s.m.position.set(x, y + 0.04, z);
    s.m.scale.set(2.2 + Math.random() * 0.8, 0.12, 1.8 + Math.random() * 0.8);
    s.m.rotation.y = Math.random() * Math.PI * 2;
    const mat = s.m.material as THREE.MeshBasicMaterial;
    mat.color.set(color).multiplyScalar(0.75); // 暗一档才像残渍
    mat.opacity = 0.7;
    s.life = 0;
  }

  return {
    burstDust,
    balloonBurst,
    splat,
    chargeEnergy,
    clearEnergy,
    update(dt: number) {
      // 尘土：飘散 + 淡出
      for (const d of dusts) {
        if (d.life >= 1) continue;
        d.life = Math.min(1, d.life + dt * 2.2);
        d.m.position.x += d.vx * dt;
        d.m.position.y += d.vy * dt;
        d.m.position.z += d.vz * dt;
        d.vy -= 14 * dt;
        (d.m.material as THREE.MeshLambertMaterial).opacity = 0.85 * (1 - d.life);
        d.m.scale.multiplyScalar(1 + dt * 1.4);
        if (d.life >= 1) d.m.visible = false;
      }
      // 橡胶碎屑：强重力抛洒 + 淡出缩小（大块 decay 慢、留场久）
      for (const p of bursts) {
        if (p.life >= 1) continue;
        p.life = Math.min(1, p.life + dt * p.decay);
        p.m.position.x += p.vx * dt;
        p.m.position.y += p.vy * dt;
        p.m.position.z += p.vz * dt;
        p.vy -= 17 * dt;
        const drag = 1 - 1.6 * dt;
        p.vx *= drag;
        p.vz *= drag;
        (p.m.material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - p.life);
        p.m.scale.multiplyScalar(Math.max(0.01, 1 - dt * 0.9));
        if (p.life >= 1) p.m.visible = false;
      }
      // 残渍：7 秒慢慢淡出
      for (const s of splats) {
        if (s.life >= 1) continue;
        s.life = Math.min(1, s.life + dt / 7);
        (s.m.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - s.life);
        if (s.life >= 1) s.m.visible = false;
      }
      // 收集能量：光点螺旋飞向身体中心（起始位置存 a/r0/h0，目标 = 玩家位置由外部每帧写入）
      for (const e of energies) {
        if (e.life >= 1) continue;
        e.life = Math.min(1, e.life + dt / e.dur);
        // 位置由渲染层每帧在 chargeEnergy 后写入目标（e.m.userData.tx/ty/tz），
        // 这里按进度插值 + 螺旋收拢
        const t = e.life;
        const ease = t * t; // 越接近身体收得越快
        const r = e.r0 * (1 - ease);
        const ang = e.a + e.spin * t;
        const tx = (e.m.userData.tx as number) ?? 0;
        const ty = (e.m.userData.ty as number) ?? 0;
        const tz = (e.m.userData.tz as number) ?? 0;
        e.m.position.set(tx + Math.cos(ang) * r, ty + e.h0 * (1 - ease), tz + Math.sin(ang) * r);
        (e.m.material as THREE.MeshBasicMaterial).opacity = 1 - t * 0.4; // 吸到身体前基本不淡出
        e.m.scale.multiplyScalar(1 - dt * 0.6); // 越吸越小
        if (e.life >= 1) e.m.visible = false;
      }
      // 爆开白闪：0.22s 扩散消失
      if (flashT < 1) {
        flashT = Math.min(1, flashT + dt * 4.5);
        flash.scale.setScalar(0.3 + flashT * 2.6);
        (flash.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - flashT);
        if (flashT >= 1) flash.visible = false;
      }
    },
  };
}
