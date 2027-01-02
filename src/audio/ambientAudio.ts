// Zero-asset procedural Web Audio ambient bed + tactile UI SFX for Meridian 1667.
// Pure Web Audio API (no external audio files), gentle low volume (0.25) by default,
// unlocked strictly on first user pointer/key gesture, and resilient to blocked contexts.

const STORAGE_ENABLED_KEY = 'sa_ambient_audio_enabled_v1';
const STORAGE_VOLUME_KEY = 'sa_ambient_audio_volume_v1';
const DEFAULT_VOLUME = 0.25;

export interface AmbientEnvHint {
  /** Normalized globe zoom: 0 = close surface view, 1 = orbital overview. */
  zoomRatio: number;
  /** Camera center latitude in degrees (-90..90). */
  lat: number;
  /** True when camera center rests primarily over ocean/water. */
  overWater: boolean;
}

interface AmbientGraph {
  ctx: AudioContext;
  masterGain: GainNode;
  ambientGain: GainNode;
  sfxGain: GainNode;
  bedFilter: BiquadFilterNode;
  bedGain: GainNode;
  polarGain: GainNode;
  polarFilter: BiquadFilterNode;
  shimmerOsc: OscillatorNode;
  shimmerGain: GainNode;
  started: boolean;
}

function loadEnabled(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_ENABLED_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

function loadVolume(): number {
  try {
    const raw = localStorage.getItem(STORAGE_VOLUME_KEY);
    if (raw === null) return DEFAULT_VOLUME;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_VOLUME;
    return Math.max(0, Math.min(1, parsed));
  } catch {
    return DEFAULT_VOLUME;
  }
}

function persist(enabled: boolean, volume: number): void {
  try {
    localStorage.setItem(STORAGE_ENABLED_KEY, enabled ? '1' : '0');
    localStorage.setItem(STORAGE_VOLUME_KEY, String(Number(volume.toFixed(3))));
  } catch {
    /* ignore storage quota / privacy errors */
  }
}

class AmbientAudioEngine {
  private enabled: boolean = loadEnabled();
  private volume: number = loadVolume();
  private graph: AmbientGraph | null = null;
  private unlockBound = false;
  private unlocked = false;
  private lastEnv: AmbientEnvHint = { zoomRatio: 0.45, lat: 46, overWater: false };

  constructor() {
    this.bindUnlockListeners();
  }

  private bindUnlockListeners(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const onGesture = (ev: Event) => {
      if (!ev.isTrusted) return;
      if (this.enabled) {
        this.unlock();
      }
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
    window.addEventListener('pointerdown', onGesture, { passive: true, once: true });
    window.addEventListener('keydown', onGesture, { passive: true, once: true });
  }

  private getAudioCtor(): typeof AudioContext | null {
    if (typeof window === 'undefined') return null;
    return (
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
      null
    );
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const out = buf.getChannelData(0);
    // Paul Kellet pink noise approximation blended slightly warm toward brown noise
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }
    return buf;
  }

  private ensureGraph(): AmbientGraph | null {
    if (this.graph) return this.graph;
    const AudioCtx = this.getAudioCtor();
    if (!AudioCtx) return null;
    try {
      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      masterGain.gain.value = this.enabled ? this.volume : 0;
      masterGain.connect(ctx.destination);

      const ambientGain = ctx.createGain();
      ambientGain.gain.value = 0.42;
      ambientGain.connect(masterGain);

      const sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.9;
      sfxGain.connect(masterGain);

      // Primary wind / ocean surf noise bed
      const noiseBuf = this.createPinkNoiseBuffer(ctx, 4.5);
      const bedSrc = ctx.createBufferSource();
      bedSrc.buffer = noiseBuf;
      bedSrc.loop = true;

      const bedFilter = ctx.createBiquadFilter();
      bedFilter.type = 'lowpass';
      bedFilter.frequency.value = 340;
      bedFilter.Q.value = 0.85;

      const bedGain = ctx.createGain();
      bedGain.gain.value = 0.18;

      bedSrc.connect(bedFilter).connect(bedGain).connect(ambientGain);
      bedSrc.start();

      // Gentle slow LFO breathing on the bed filter (ocean swell / steppe gust)
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.11;
      const lfoAmt = ctx.createGain();
      lfoAmt.gain.value = 95;
      lfo.connect(lfoAmt).connect(bedFilter.frequency);
      lfo.start();

      // Secondary high-latitude polar wind + crystalline shimmer
      const polarSrc = ctx.createBufferSource();
      polarSrc.buffer = noiseBuf;
      polarSrc.loop = true;
      const polarFilter = ctx.createBiquadFilter();
      polarFilter.type = 'bandpass';
      polarFilter.frequency.value = 1350;
      polarFilter.Q.value = 2.6;
      const polarGain = ctx.createGain();
      polarGain.gain.value = 0;
      polarSrc.connect(polarFilter).connect(polarGain).connect(ambientGain);
      polarSrc.start();

      const shimmerOsc = ctx.createOscillator();
      shimmerOsc.type = 'sine';
      shimmerOsc.frequency.value = 587.33;
      const shimmerGain = ctx.createGain();
      shimmerGain.gain.value = 0;
      shimmerOsc.connect(shimmerGain).connect(ambientGain);
      shimmerOsc.start();

      this.graph = {
        ctx,
        masterGain,
        ambientGain,
        sfxGain,
        bedFilter,
        bedGain,
        polarGain,
        polarFilter,
        shimmerOsc,
        shimmerGain,
        started: true,
      };
      this.applyEnv(this.lastEnv);
      return this.graph;
    } catch {
      return null;
    }
  }

  private getSfxTarget(): { ctx: AudioContext; out: AudioNode } | null {
    if (!this.unlocked || !this.enabled || this.volume <= 0.001) return null;
    const g = this.ensureGraph();
    if (!g || g.ctx.state !== 'running') return null;
    return { ctx: g.ctx, out: g.sfxGain };
  }

  unlock(): void {
    this.unlocked = true;
    const g = this.ensureGraph();
    if (!g) return;
    if (g.ctx.state === 'suspended') {
      g.ctx.resume().catch(() => {});
    }
    const now = g.ctx.currentTime;
    g.masterGain.gain.cancelScheduledValues(now);
    g.masterGain.gain.setTargetAtTime(this.enabled ? this.volume : 0, now, 0.08);
    this.applyEnv(this.lastEnv);
  }

  getEnabled(): boolean {
    return this.enabled;
  }

  getVolume(): number {
    return this.volume;
  }

  setEnabled(next: boolean): void {
    this.enabled = next;
    persist(this.enabled, this.volume);
    if (next) {
      this.unlock();
    } else if (this.graph) {
      const now = this.graph.ctx.currentTime;
      this.graph.masterGain.gain.cancelScheduledValues(now);
      this.graph.masterGain.gain.setTargetAtTime(0, now, 0.05);
    }
  }

  setVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : DEFAULT_VOLUME));
    this.volume = clamped;
    persist(this.enabled, this.volume);
    if (this.graph) {
      const now = this.graph.ctx.currentTime;
      this.graph.masterGain.gain.cancelScheduledValues(now);
      this.graph.masterGain.gain.setTargetAtTime(this.enabled ? this.volume : 0, now, 0.05);
    }
  }

  private applyEnv(env: AmbientEnvHint): void {
    const g = this.graph;
    if (!g) return;
    const now = g.ctx.currentTime;
    const zoom = Math.max(0, Math.min(1, env.zoomRatio));
    const absLat = Math.min(90, Math.abs(env.lat));
    // Polar factor kicks in gently past 56 deg latitude (stronger in high Arctic / Antarctic)
    const polar = Math.max(0, Math.min(1, (absLat - 56) / 28));
    // High orbit muffles surface surf/wind into softer stratosphere hum
    const closeness = 1 - zoom * 0.65;

    const targetBedFreq = env.overWater
      ? 240 + closeness * 240
      : 360 + closeness * 380;
    const targetBedGain = env.overWater
      ? 0.24 * closeness + 0.05
      : 0.14 * closeness + 0.04;

    g.bedFilter.frequency.setTargetAtTime(targetBedFreq, now, 0.35);
    g.bedGain.gain.setTargetAtTime(targetBedGain, now, 0.35);

    const targetPolar = polar * (0.14 * closeness + 0.03);
    g.polarFilter.frequency.setTargetAtTime(1150 + polar * 550, now, 0.45);
    g.polarGain.gain.setTargetAtTime(targetPolar, now, 0.45);

    const targetShimmer = polar > 0.25 ? (polar - 0.25) * 0.012 * closeness : 0;
    g.shimmerOsc.frequency.setTargetAtTime(env.lat < 0 ? 659.25 : 587.33, now, 0.5);
    g.shimmerGain.gain.setTargetAtTime(targetShimmer, now, 0.5);
  }

  updateEnv(env: AmbientEnvHint): void {
    this.lastEnv = env;
    if (!this.enabled || !this.graph) return;
    this.applyEnv(env);
  }

  /** Crisp muted parchment tap / folio switch. */
  playParchmentClick(): void {
    const t = this.getSfxTarget();
    if (!t) return;
    const { ctx, out } = t;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.055);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      d[i] = (Math.random() * 2 - 1) * env * 0.42;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1850, now);
    filter.Q.setValueAtTime(1.4, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    src.connect(filter).connect(gain).connect(out);
    src.start(now);
  }

  /** Heavy warm wax-seal thump + faint resonant click for decrees, laws, and charters. */
  playWaxSeal(): void {
    const t = this.getSfxTarget();
    if (!t) return;
    const { ctx, out } = t;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.14);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g).connect(out);
    osc.start(now);
    osc.stop(now + 0.17);

    const click = ctx.createOscillator();
    const cg = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(640, now + 0.012);
    click.frequency.exponentialRampToValueAtTime(280, now + 0.06);
    cg.gain.setValueAtTime(0.11, now + 0.012);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    click.connect(cg).connect(out);
    click.start(now + 0.012);
    click.stop(now + 0.08);
  }

  /** Subtle brass escapement tick for time telegraph / speed changes. */
  playTelegraphTick(): void {
    const t = this.getSfxTarget();
    if (!t) return;
    const { ctx, out } = t;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1480, now);
    filter.Q.setValueAtTime(4.0, now);
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.022);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    osc.connect(filter).connect(g).connect(out);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  /** Low warm brass horn swell for war declarations, coups, and crises. */
  playWarHorn(): void {
    const t = this.getSfxTarget();
    if (!t) return;
    const { ctx, out } = t;
    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.linearRampToValueAtTime(620, now + 0.16);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.72);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.09);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
    filter.connect(g).connect(out);

    for (const freq of [130.81, 196.0]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 0.97, now + 0.72);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.78);
    }
  }

  /** Double leather drum cadence for nomadic camp movement, raids, and settlement. */
  playCampDrum(): void {
    const t = this.getSfxTarget();
    if (!t) return;
    const { ctx, out } = t;
    const now = ctx.currentTime;
    const hits: readonly [number, number, number][] = [
      [0, 118, 0.28],
      [0.11, 96, 0.22],
    ];
    for (const [offset, startFreq, amp] of hits) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(48, now + offset + 0.14);
      g.gain.setValueAtTime(amp, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.17);
      osc.connect(g).connect(out);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    }
  }

  /** Crisp bell harmonic chime for new World Chronicle dispatches. */
  playNewsChime(): void {
    const t = this.getSfxTarget();
    if (!t) return;
    const { ctx, out } = t;
    const now = ctx.currentTime;
    for (const [freq, delay, amp] of [
      [523.25, 0, 0.11],
      [783.99, 0.065, 0.09],
      [1046.5, 0.13, 0.06],
    ] as const) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + delay);
      g.gain.setValueAtTime(0.001, now + delay);
      g.gain.linearRampToValueAtTime(amp, now + delay + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, now + delay + 0.36);
      osc.connect(g).connect(out);
      osc.start(now + delay);
      osc.stop(now + delay + 0.38);
    }
  }
}

export const ambientAudio = new AmbientAudioEngine();

export function unlockAmbientAudio(): void {
  ambientAudio.unlock();
}
export function setAmbientAudioEnabled(enabled: boolean): void {
  ambientAudio.setEnabled(enabled);
}
export function setAmbientAudioVolume(volume: number): void {
  ambientAudio.setVolume(volume);
}
export function updateAmbientEnv(env: AmbientEnvHint): void {
  ambientAudio.updateEnv(env);
}
export function playParchmentClick(): void {
  ambientAudio.playParchmentClick();
}
export function playWaxSeal(): void {
  ambientAudio.playWaxSeal();
}
export function playTelegraphTick(): void {
  ambientAudio.playTelegraphTick();
}
export function playAmbientWarHorn(): void {
  ambientAudio.playWarHorn();
}
export function playCampDrum(): void {
  ambientAudio.playCampDrum();
}
export function playNewsChime(): void {
  ambientAudio.playNewsChime();
}
