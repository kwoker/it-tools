// 打格子 · 程序化音效（Web Audio，零外部音频文件）
// 平台约束：浏览器禁止无手势自动播放，首次用户手势解锁；不进逻辑层自测 bundle
// 高频事件（击碎/弹栏杆）内部限流，球数上百时不爆音

type SfxName = 'launch' | 'paddle' | 'steel' | 'crack' | 'break' | 'catch' | 'fission' | 'clear' | 'lose';

export class BreakoutAudio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private lastBreak = 0;
  private lastPaddle = 0;
  on = true;

  private ensure(): AudioContext {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 1;
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  /** 首次用户手势调用：解锁 AudioContext */
  unlock(): void {
    if (!this.on) return;
    const ctx = this.ensure();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  }

  private note(freq: number, when: number, dur: number, gain: number, type: OscillatorType = 'sine', slide = 0): void {
    const ctx = this.ensure();
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), when + dur);
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(gain, when + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(env); env.connect(this.master ?? ctx.destination);
    osc.start(when); osc.stop(when + dur + 0.02);
  }

  /** 播放音效；击碎/弹栏杆限流避免高频爆音 */
  sfx(name: SfxName): void {
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    if (name === 'launch') {
      this.note(340, t, 0.12, 0.07, 'triangle', 260);
    } else if (name === 'paddle') {
      if (t - this.lastPaddle < 0.05) return; // 百球时代弹栏杆密集，限流
      this.lastPaddle = t;
      this.note(220, t, 0.06, 0.05, 'square', 60);
    } else if (name === 'steel') {
      this.note(1200, t, 0.05, 0.04, 'square', -300);
      this.note(800, t + 0.01, 0.04, 0.02, 'triangle');
    } else if (name === 'crack') {
      this.note(500, t, 0.07, 0.05, 'square', -180);
    } else if (name === 'break') {
      if (t - this.lastBreak < 0.04) return; // 霸屏清图时每秒最多约 25 次
      this.lastBreak = t;
      // 音高随时间微涨，连续击碎听感像「越打越爽」
      const pitch = 320 + Math.min(280, (t % 20) * 14);
      this.note(pitch, t, 0.08, 0.05, 'triangle', 120);
      this.note(pitch * 2, t + 0.02, 0.05, 0.02, 'sine');
    } else if (name === 'catch') {
      this.note(660, t, 0.08, 0.07);
      this.note(990, t + 0.05, 0.12, 0.05);
    } else if (name === 'fission') {
      // 裂变翻倍：上行琶音，滚雪球的标志性声音
      for (let i = 0; i < 4; i++) this.note([523, 659, 784, 1047][i]!, t + i * 0.05, 0.2, 0.08, 'triangle');
    } else if (name === 'clear') {
      for (let i = 0; i < 6; i++) this.note([523, 659, 784, 1047, 1319, 1568][i]!, t + i * 0.08, 0.4, 0.1);
    } else if (name === 'lose') {
      this.note(220, t, 0.3, 0.1, 'sawtooth', -120);
      this.note(110, t + 0.15, 0.4, 0.08, 'sawtooth', -60);
    }
  }
}
