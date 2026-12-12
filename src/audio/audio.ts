import type { Vec3 } from '@/shared/math';
import type { GameSettings } from '@/core/settings';

export type SoundKind =
  | 'rifle'
  | 'smg'
  | 'shotgun'
  | 'sniper'
  | 'lmg'
  | 'pistol'
  | 'knife'
  | 'empty'
  | 'reloadStart'
  | 'reloadEnd'
  | 'footstep'
  | 'jump'
  | 'land'
  | 'hit'
  | 'headshot'
  | 'kill'
  | 'damage'
  | 'beep'
  | 'planted'
  | 'defused'
  | 'explosion'
  | 'throw'
  | 'smoke'
  | 'click'
  | 'roundStart'
  | 'roundWin'
  | 'roundLoss'
  | 'matchWin'
  | 'matchLoss'
  | 'buy';

interface SpatialOpts {
  at?: Vec3;
  listenerPos?: Vec3;
  listenerRight?: Vec3;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private ambient: { stop: () => void } | null = null;
  private settings: GameSettings | null = null;

  init(settings: GameSettings): void {
    if (this.ctx) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 22;
    comp.ratio.value = 7;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;
    this.master = this.ctx.createGain();
    this.sfx = this.ctx.createGain();
    this.music = this.ctx.createGain();
    this.sfx.connect(this.master);
    this.music.connect(this.master);
    this.master.connect(comp);
    comp.connect(this.ctx.destination);

    const len = this.ctx.sampleRate * 1.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this.applyVolumes(settings);
    this.settings = settings;
  }

  resume(): void {
    this.ctx?.resume().catch(() => {});
  }

  applyVolumes(s: GameSettings): void {
    this.settings = s;
    if (!this.ctx) return;
    this.master.gain.value = s.masterVolume;
    this.sfx.gain.value = s.sfxVolume;
    this.music.gain.value = s.musicVolume * 0.35;
  }

  get ready(): boolean {
    return !!this.ctx;
  }

  private outputChain(opts?: SpatialOpts): AudioNode {
    const ctx = this.ctx!;
    if (!opts?.at || !opts.listenerPos) return this.sfx;
    const dx = opts.at.x - opts.listenerPos.x;
    const dz = opts.at.z - opts.listenerPos.z;
    const dy = opts.at.y - opts.listenerPos.y;
    const dist = Math.hypot(dx, dy, dz);
    const gain = ctx.createGain();
    gain.gain.value = 1 / (1 + dist * 0.14);
    const pan = ctx.createStereoPanner();
    const right = opts.listenerRight ?? { x: 1, y: 0, z: 0 };
    const inv = dist > 0.001 ? 1 / dist : 0;
    pan.pan.value = Math.max(-0.85, Math.min(0.85, (dx * right.x + dz * right.z) * inv * 0.9));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.max(700, 16000 - dist * 210);
    gain.connect(lp);
    lp.connect(pan);
    pan.connect(this.sfx);
    return gain;
  }

  private noiseSource(dur: number, filter: BiquadFilterType, freq: number, gain: number, decay = 0.9): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur * decay + 0.01);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfx);
    src.start(now, Math.random() * 0.6, dur + 0.1);
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, when = 0, glideTo?: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    const now = ctx.currentTime + when;
    osc.frequency.setValueAtTime(freq, now);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.sfx);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private gun(kind: string, opts?: SpatialOpts): void {
    if (!this.ctx) return;
    const out = this.outputChain(opts);
    const ctx = this.ctx;
    const profiles: Record<string, { dur: number; lp: number; gain: number; thump: number; crack: number }> = {
      rifle: { dur: 0.16, lp: 2400, gain: 0.5, thump: 96, crack: 0.25 },
      smg: { dur: 0.1, lp: 3200, gain: 0.36, thump: 130, crack: 0.2 },
      shotgun: { dur: 0.32, lp: 1400, gain: 0.65, thump: 62, crack: 0.3 },
      sniper: { dur: 0.42, lp: 1800, gain: 0.7, thump: 52, crack: 0.4 },
      lmg: { dur: 0.18, lp: 2000, gain: 0.52, thump: 84, crack: 0.24 },
      pistol: { dur: 0.12, lp: 2800, gain: 0.34, thump: 120, crack: 0.18 },
      knife: { dur: 0.18, lp: 5000, gain: 0.18, thump: 0, crack: 0 },
    };
    const p = profiles[kind] ?? profiles.rifle;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.85 + Math.random() * 0.3;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = p.lp;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(p.gain * (0.85 + Math.random() * 0.3), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(now, Math.random() * 0.5, p.dur + 0.05);
    if (p.thump) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.thump, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, p.thump * 0.55), now + p.dur);
      const og = ctx.createGain();
      og.gain.setValueAtTime(p.gain * 0.9, now);
      og.gain.exponentialRampToValueAtTime(0.0001, now + p.dur * 0.85);
      osc.connect(og);
      og.connect(out);
      osc.start(now);
      osc.stop(now + p.dur + 0.05);
    }
    if (p.crack) this.tone(1800 + Math.random() * 600, 0.03, 'square', p.crack * 0.4);
  }

  play(kind: SoundKind, opts?: SpatialOpts): void {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    switch (kind) {
      case 'rifle':
      case 'smg':
      case 'shotgun':
      case 'sniper':
      case 'lmg':
      case 'pistol':
      case 'knife':
        this.gun(kind, opts);
        break;
      case 'footstep': {
        const out = this.outputChain(opts);
        if (!this.ctx) break;
        const ctx = this.ctx;
        const src = ctx.createBufferSource();
        src.buffer = this.noise;
        src.playbackRate.value = 0.7 + Math.random() * 0.4;
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 420 + Math.random() * 260;
        const g = ctx.createGain();
        const now = ctx.currentTime;
        g.gain.setValueAtTime(0.15 + Math.random() * 0.05, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
        src.connect(f);
        f.connect(g);
        g.connect(out);
        src.start(now, Math.random() * 0.7, 0.12);
        break;
      }
      case 'jump':
        this.tone(180, 0.11, 'sine', 0.08, 0, 260);
        break;
      case 'land':
        this.noiseSource(0.12, 'lowpass', 300, 0.2);
        break;
      case 'hit':
        this.tone(1100, 0.05, 'square', 0.12);
        break;
      case 'headshot':
        this.tone(1700, 0.07, 'triangle', 0.18);
        this.tone(2500, 0.06, 'sine', 0.1, 0.02);
        break;
      case 'kill':
        this.tone(880, 0.07, 'triangle', 0.16);
        this.tone(1320, 0.09, 'triangle', 0.14, 0.06);
        break;
      case 'damage':
        this.tone(110, 0.16, 'sine', 0.22, 0, 70);
        this.noiseSource(0.15, 'lowpass', 500, 0.15);
        break;
      case 'empty':
        this.tone(420, 0.04, 'square', 0.08);
        break;
      case 'reloadStart':
        this.tone(340, 0.05, 'square', 0.1);
        this.tone(260, 0.06, 'square', 0.09, 0.22);
        break;
      case 'reloadEnd':
        this.tone(520, 0.05, 'square', 0.12);
        this.tone(700, 0.05, 'square', 0.1, 0.08);
        break;
      case 'beep':
        this.tone(1500, 0.09, 'sine', 0.16);
        break;
      case 'planted':
        this.tone(500, 0.14, 'sawtooth', 0.14);
        this.tone(700, 0.18, 'sawtooth', 0.12, 0.14);
        break;
      case 'defused':
        this.tone(880, 0.25, 'triangle', 0.14);
        break;
      case 'explosion':
        this.noiseSource(1.1, 'lowpass', 240, 0.9, 1);
        this.tone(46, 0.7, 'sine', 0.5, 0, 26);
        break;
      case 'throw':
        this.noiseSource(0.16, 'highpass', 900, 0.08);
        break;
      case 'smoke':
        this.noiseSource(1.6, 'highpass', 2600, 0.14, 1);
        break;
      case 'click':
        this.tone(620, 0.035, 'square', 0.06);
        break;
      case 'buy':
        this.tone(760, 0.05, 'square', 0.09);
        this.tone(1050, 0.06, 'square', 0.07, 0.06);
        break;
      case 'roundStart':
        this.tone(392, 0.22, 'triangle', 0.12);
        this.tone(523, 0.26, 'triangle', 0.12, 0.2);
        this.tone(659, 0.3, 'triangle', 0.1, 0.4);
        break;
      case 'roundWin':
        this.tone(523, 0.18, 'triangle', 0.14);
        this.tone(659, 0.18, 'triangle', 0.13, 0.15);
        this.tone(784, 0.3, 'triangle', 0.12, 0.3);
        break;
      case 'roundLoss':
        this.tone(392, 0.2, 'triangle', 0.12);
        this.tone(311, 0.24, 'triangle', 0.12, 0.18);
        this.tone(233, 0.35, 'triangle', 0.11, 0.4);
        break;
      case 'matchWin':
        this.tone(523, 0.2, 'triangle', 0.14);
        this.tone(659, 0.2, 'triangle', 0.13, 0.18);
        this.tone(784, 0.2, 'triangle', 0.12, 0.36);
        this.tone(1046, 0.5, 'triangle', 0.12, 0.54);
        break;
      case 'matchLoss':
        this.tone(392, 0.25, 'triangle', 0.12);
        this.tone(294, 0.25, 'triangle', 0.11, 0.22);
        this.tone(196, 0.6, 'triangle', 0.1, 0.46);
        break;
    }
  }

  startAmbient(intensity = 1): void {
    if (!this.ctx || this.ambient) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 320;
    const g = ctx.createGain();
    g.gain.value = 0.028 * intensity;
    src.connect(f);
    f.connect(g);
    g.connect(this.music);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 55;
    const og = ctx.createGain();
    og.gain.value = 0.012 * intensity;
    osc.connect(og);
    og.connect(this.music);
    src.start();
    osc.start();
    this.ambient = {
      stop: () => {
        try {
          src.stop();
          osc.stop();
        } catch {
          /* already stopped */
        }
        src.disconnect();
        osc.disconnect();
      },
    };
  }

  stopAmbient(): void {
    this.ambient?.stop();
    this.ambient = null;
  }

  dispose(): void {
    this.stopAmbient();
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
