// 割草幸存者 · 程序化音效 + 背景音乐（Web Audio，零外部音频文件）
// 平台约束：浏览器禁止无手势自动播放；首次用户手势解锁，音乐默认开。
// 九轮：新增暴击音效；BGM 分四段（探索/怪潮/满构筑/Boss 战）随战况切换；
//       调度器改 lookahead 式（短周期检查 + 提前排音符，替代整小节 setInterval 的节拍漂移）

type SfxName = 'hit' | 'kill' | 'pickup' | 'levelup' | 'hurt' | 'shoot' | 'boss' | 'victory' | 'select' | 'wave' | 'crit' | 'prop' | 'soul';

/** BGM 段落：旋律 + 配器随战况切换 */
export type MusicSection = 'explore' | 'wave' | 'power' | 'boss';

const STEP = 0.28;

/** 四段旋律：探索轻快、怪潮急促、满构瑰恢弘、Boss 压迫 */
const SECTIONS: Record<MusicSection, { melody: number[]; bass: number[]; gain: number; type: OscillatorType }> = {
  explore: {
    melody: [261.63, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66],
    bass: [130.81, 130.81, 174.61, 174.61, 196.0, 196.0, 130.81, 130.81],
    gain: 0.09, type: 'sine',
  },
  wave: {
    melody: [329.63, 392.0, 440.0, 392.0, 440.0, 523.25, 440.0, 392.0],
    bass: [130.81, 164.81, 196.0, 164.81, 130.81, 164.81, 196.0, 164.81],
    gain: 0.1, type: 'triangle',
  },
  power: {
    melody: [392.0, 440.0, 523.25, 587.33, 659.25, 587.33, 523.25, 440.0],
    bass: [196.0, 196.0, 261.63, 261.63, 246.94, 246.94, 196.0, 196.0],
    gain: 0.11, type: 'triangle',
  },
  boss: {
    melody: [220.0, 261.63, 220.0, 174.61, 220.0, 261.63, 293.66, 261.63],
    bass: [110.0, 110.0, 130.81, 130.81, 98.0, 98.0, 110.0, 110.0],
    gain: 0.12, type: 'sawtooth',
  },
};

export class GameAudio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private musicTimer?: ReturnType<typeof setInterval>;
  /** lookahead 调度：下次排音符的时刻（AudioContext 时钟） */
  private nextNoteTime = 0;
  private noteIdx = 0;
  private lastHit = 0;
  private section: MusicSection = 'explore';
  /** 用户意图：默认有声 */
  on = true;

  private ensure(): AudioContext {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 1;
      this.master.connect(this.ctx.destination);
      this.ctx.onstatechange = () => {
        if (this.ctx!.state === 'running' && this.on && !this.musicTimer) this.startMusic();
      };
    }
    return this.ctx;
  }

  /** 切换 BGM 段落（同段不重置，避免节拍跳动） */
  setSection(section: MusicSection): void {
    if (this.section === section) return;
    this.section = section;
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
    osc.connect(env); env.connect(this.master ?? ctx.destination);
    osc.start(when); osc.stop(when + dur + 0.02);
  }

  /** lookahead 调度：把未来 0.15s 内该排的音符提前排好，30ms 检查一次 */
  private scheduleAhead(): void {
    const ctx = this.ensure();
    const sec = SECTIONS[this.section]!;
    const ahead = 0.15;
    while (this.nextNoteTime < ctx.currentTime + ahead) {
      const i = this.noteIdx % 8;
      this.note(sec.melody[i]!, this.nextNoteTime, STEP * 0.85, sec.gain, sec.type);
      if (i % 2 === 0) this.note(sec.bass[i]!, this.nextNoteTime, STEP * 1.5, sec.gain * 0.6, 'triangle');
      this.noteIdx++;
      this.nextNoteTime += STEP;
    }
  }

  startMusic(): void {
    if (this.musicTimer) return;
    const ctx = this.ensure();
    if (ctx.state !== 'running') { void ctx.resume().catch(() => {}); return; }
    this.nextNoteTime = ctx.currentTime + 0.05;
    this.scheduleAhead();
    this.musicTimer = setInterval(() => this.scheduleAhead(), 30);
  }

  stopMusic(): void {
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = undefined; }
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  /** 暂停 / 选卡时压低音乐（5.9），恢复时拉回 */
  duck(quiet: boolean): void {
    if (!this.ctx || !this.master) return;
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
    this.master.gain.linearRampToValueAtTime(quiet ? 0.3 : 1, this.ctx.currentTime + 0.15);
  }

  setOn(on: boolean): void {
    this.on = on;
    if (on) this.startMusic(); else this.stopMusic();
  }

  /** 升级短音：音高随等级爬升，让每次升级都有反馈（5.5） */
  tick(level: number): void {
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const freq = 500 + Math.min(600, level * 8);
    this.note(freq, t, 0.1, 0.06, 'triangle');
    this.note(freq * 1.5, t + 0.05, 0.12, 0.04, 'triangle');
  }

  /** 播放音效；高频事件内部限流，避免几百个振荡器同时响爆音 */
  sfx(name: SfxName): void {
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    if (name === 'hit') {
      if (t - this.lastHit < 0.045) return; // 每秒最多约 20 次，防止割草时爆音
      this.lastHit = t;
      this.note(180 + Math.random() * 60, t, 0.05, 0.045, 'square');
    } else if (name === 'crit') {
      // 暴击：明亮的双音 + 高频泛音
      this.note(880, t, 0.08, 0.08, 'square');
      this.note(1320, t + 0.03, 0.12, 0.06, 'triangle');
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
    } else if (name === 'prop') {
      // 拾取道具：拾取音 + 泛音
      this.note(660, t, 0.08, 0.07);
      this.note(990, t + 0.05, 0.14, 0.05);
    } else if (name === 'soul') {
      // 魂晶冲击波：低频轰鸣 + 紫色琶音
      this.note(160, t, 0.35, 0.1, 'sawtooth');
      for (let i = 0; i < 4; i++) this.note([523, 622, 784, 1046][i]!, t + i * 0.06, 0.25, 0.05, 'triangle');
    }
  }
}
