// 割草幸存者 · 程序化音效 + 背景音乐（Web Audio，零外部音频文件）
// 平台约束：浏览器禁止无手势自动播放；首次用户手势解锁，音乐默认开。

type SfxName = 'hit' | 'kill' | 'pickup' | 'levelup' | 'hurt' | 'shoot' | 'boss' | 'victory' | 'select' | 'wave';

const MELODY = [261.63, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66];
const BASS = [130.81, 130.81, 174.61, 174.61, 196.0, 196.0, 130.81, 130.81];

export class GameAudio {
  private ctx?: AudioContext;
  private musicTimer?: ReturnType<typeof setInterval>;
  private noteIdx = 0;
  private lastHit = 0;
  /** 用户意图：默认有声 */
  on = true;

  private ensure(): AudioContext {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.ctx.onstatechange = () => {
        if (this.ctx!.state === 'running' && this.on && !this.musicTimer) this.startMusic();
      };
    }
    return this.ctx;
  }

  /** 首次用户手势调用：解锁 AudioContext 并开播 */
  unlock(): void {
    if (!this.on) return;
    const ctx = this.ensure();
    if (ctx.state === 'suspended') void ctx.resume().then(() => { if (this.on && !this.musicTimer) this.startMusic(); });
    else if (!this.musicTimer) this.startMusic();
  }

  private note(freq: number, when: number, dur: number, gain: number, type: OscillatorType = 'sine'): void {
    const ctx = this.ensure();
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(gain, when + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(env); env.connect(ctx.destination);
    osc.start(when); osc.stop(when + dur + 0.02);
  }

  private scheduleBar(): void {
    const ctx = this.ensure();
    const t = ctx.currentTime + 0.05;
    const step = 0.28;
    for (let i = 0; i < 8; i++) {
      this.note(MELODY[this.noteIdx++ % MELODY.length]!, t + i * step, step * 0.85, 0.09);
    }
    for (let i = 0; i < 4; i++) this.note(BASS[i]!, t + i * step * 2, step * 1.5, 0.055, 'triangle');
  }

  startMusic(): void {
    if (this.musicTimer) return;
    const ctx = this.ensure();
    if (ctx.state !== 'running') { void ctx.resume().catch(() => {}); return; }
    this.scheduleBar();
    this.musicTimer = setInterval(() => this.scheduleBar(), 0.28 * 8 * 1000);
  }

  stopMusic(): void {
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = undefined; }
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  setOn(on: boolean): void {
    this.on = on;
    if (on) this.startMusic(); else this.stopMusic();
  }

  /** 播放音效；高频事件内部限流，避免几百个振荡器同时响爆音 */
  sfx(name: SfxName): void {
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    if (name === 'hit') {
      if (t - this.lastHit < 0.045) return; // 每秒最多约 20 次，防止割草时爆音
      this.lastHit = t;
      this.note(180 + Math.random() * 60, t, 0.05, 0.045, 'square');
    } else if (name === 'kill') {
      this.note(320 + Math.random() * 120, t, 0.1, 0.055, 'triangle');
    } else if (name === 'pickup') {
      this.note(880, t, 0.07, 0.05);
      this.note(1320, t + 0.045, 0.09, 0.03);
    } else if (name === 'levelup') {
      for (let i = 0; i < 4; i++) this.note([523, 659, 784, 1047][i]!, t + i * 0.075, 0.28, 0.11);
    } else if (name === 'hurt') {
      this.note(140, t, 0.18, 0.1, 'sawtooth');
    } else if (name === 'shoot') {
      this.note(620, t, 0.04, 0.018, 'triangle');
    } else if (name === 'boss') {
      for (let i = 0; i < 3; i++) this.note(98 + i * 12, t + i * 0.1, 0.5, 0.13, 'sawtooth');
    } else if (name === 'wave') {
      // 怪潮：低频轰鸣 + 上行警报音，提示「一大波来了」
      this.note(110, t, 0.42, 0.11, 'sawtooth');
      for (let i = 0; i < 3; i++) this.note(440 + i * 110, t + i * 0.07, 0.22, 0.06, 'square');
    } else if (name === 'victory') {
      for (let i = 0; i < 6; i++) this.note([523, 659, 784, 1047, 1319, 1568][i]!, t + i * 0.1, 0.45, 0.12);
    } else if (name === 'select') {
      this.note(740, t, 0.08, 0.07);
      this.note(988, t + 0.05, 0.12, 0.05);
    }
  }
}
