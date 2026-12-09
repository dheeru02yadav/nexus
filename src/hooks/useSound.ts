import { getState, setState, type SceneId } from './useWorldState';

/**
 * Every sound is synthesised with the Web Audio API — no audio files, nothing
 * copyrighted. The AudioContext is only created after the user turns sound on.
 */
class SoundEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  fxBus!: GainNode;
  reverb!: ConvolverNode;
  private droneOsc: OscillatorNode[] = [];
  private droneFilter!: BiquadFilterNode;
  private windGain!: GainNode;
  private noiseBuf!: AudioBuffer;
  private shimmerTimer = 0;
  private started = false;

  private init() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);

    // generated reverb impulse response
    this.reverb = ctx.createConvolver();
    const len = ctx.sampleRate * 4;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    this.reverb.buffer = ir;
    const revGain = ctx.createGain();
    revGain.gain.value = 0.55;
    this.reverb.connect(revGain).connect(this.master);

    this.fxBus = ctx.createGain();
    this.fxBus.gain.value = 0.9;
    this.fxBus.connect(this.master);
    this.fxBus.connect(this.reverb);

    // pink-ish noise buffer
    const nlen = ctx.sampleRate * 3;
    this.noiseBuf = ctx.createBuffer(1, nlen, ctx.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < nlen; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      nd[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    }
  }

  private startAmbient() {
    if (this.started || !this.ctx) return;
    this.started = true;
    const ctx = this.ctx;
    // deep drone
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 320;
    this.droneFilter.Q.value = 2;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.16;
    this.droneFilter.connect(droneGain).connect(this.master);
    droneGain.connect(this.reverb);
    const freqs = [55, 55.4, 82.4, 110.2];
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i % 2 ? 'sawtooth' : 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = i < 2 ? 0.5 : 0.18;
      o.connect(g).connect(this.droneFilter);
      o.start();
      this.droneOsc.push(o);
    });
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain).connect(this.droneFilter.frequency);
    lfo.start();

    // airy wind
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuf;
    wind.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 600;
    bp.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.22;
    const wl = ctx.createOscillator();
    wl.frequency.value = 0.08;
    const wlg = ctx.createGain();
    wlg.gain.value = 300;
    wl.connect(wlg).connect(bp.frequency);
    wl.start();
    wind.connect(bp).connect(this.windGain).connect(this.master);
    wind.start();

    // slow shimmering tones
    const scale = [261.6, 293.7, 349.2, 392.0, 440.0, 523.3, 587.3];
    const shimmer = () => {
      if (!this.ctx) return;
      const f = scale[Math.floor(Math.random() * scale.length)] * (Math.random() < 0.5 ? 1 : 2);
      this.tone(f, 4.5, 0.035, 'sine', true);
      this.shimmerTimer = window.setTimeout(shimmer, 2600 + Math.random() * 4200);
    };
    this.shimmerTimer = window.setTimeout(shimmer, 1500);
  }

  async enable(volume: number) {
    this.init();
    if (!this.ctx) return;
    await this.ctx.resume();
    this.startAmbient();
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(volume, t + 1.5);
  }

  disable() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(0, t + 0.4);
    window.setTimeout(() => {
      if (!getState().soundOn) this.ctx?.suspend();
    }, 500);
  }

  setVolume(v: number) {
    if (!this.ctx || !getState().soundOn) return;
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  /** Each realm tunes the drone to its own mood. */
  setScene(scene: SceneId) {
    if (!this.ctx || !this.started) return;
    const base: Record<SceneId, number> = { main: 55, gravity: 41.2, neon: 65.4, particle: 73.4, void: 36.7 };
    const cut: Record<SceneId, number> = { main: 320, gravity: 240, neon: 520, particle: 420, void: 180 };
    const t = this.ctx.currentTime;
    const f = base[scene];
    [f, f * 1.007, f * 1.498, f * 2.004].forEach((fr, i) => this.droneOsc[i]?.frequency.setTargetAtTime(fr, t, 1.5));
    this.droneFilter.frequency.setTargetAtTime(cut[scene], t, 1.5);
  }

  private get ok() {
    return !!this.ctx && getState().soundOn && this.ctx.state === 'running';
  }

  tone(freq: number, dur: number, vol: number, type: OscillatorType = 'sine', soft = false) {
    if (!this.ok || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + (soft ? dur * 0.4 : 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.fxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noiseBurst(dur: number, from: number, to: number, vol: number, q = 1) {
    if (!this.ok || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.fxBus);
    src.start(t);
    src.stop(t + dur + 0.1);
  }

  click() {
    this.tone(1320, 0.12, 0.05, 'sine');
  }
  hover() {
    this.tone(880, 0.18, 0.025, 'sine');
  }
  portal() {
    if (!this.ok || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(880, t + 1.4);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(3000, t + 1.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    o.connect(f).connect(g).connect(this.fxBus);
    o.start(t);
    o.stop(t + 1.9);
    this.tone(659.3, 2.2, 0.05, 'sine', true);
    this.tone(987.8, 2.6, 0.035, 'sine', true);
  }
  whoosh() {
    this.noiseBurst(1.8, 200, 4000, 0.5, 0.8);
  }
  pulse() {
    if (!this.ok || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(this.fxBus);
    o.start(t);
    o.stop(t + 1);
    this.noiseBurst(0.6, 2000, 200, 0.18, 0.6);
  }
  boom() {
    this.pulse();
    this.noiseBurst(3, 3000, 80, 0.4, 0.5);
    this.tone(55, 3.5, 0.2, 'triangle', false);
  }
  riser(dur = 2.5) {
    if (!this.ok || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(60, t);
    o.frequency.exponentialRampToValueAtTime(420, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(200, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + dur * 0.9);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.1);
    o.connect(f).connect(g).connect(this.fxBus);
    o.start(t);
    o.stop(t + dur + 0.2);
    this.noiseBurst(dur, 300, 6000, 0.25, 1.2);
  }
  chime() {
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => window.setTimeout(() => this.tone(f, 2.4, 0.04, 'sine'), i * 90));
  }

  dispose() {
    window.clearTimeout(this.shimmerTimer);
  }
}

export const sound = new SoundEngine();

export async function toggleSound(on?: boolean) {
  const next = on ?? !getState().soundOn;
  setState({ soundOn: next });
  if (next) {
    await sound.enable(getState().volume);
    sound.setScene(getState().scene);
    sound.chime();
  } else sound.disable();
}

export function setVolume(v: number) {
  setState({ volume: v });
  sound.setVolume(v);
}

export function useSound() {
  return sound;
}
