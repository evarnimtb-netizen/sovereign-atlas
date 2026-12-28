// Zero-dependency procedural Web Audio tactile SFX (paper, brass, coin, diplomacy, war horn)

let ctx: AudioContext | null = null;
let muted = false;

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ctx) {
    try {
      ctx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

export function isSfxMuted(): boolean {
  return muted;
}

export function setSfxMuted(next: boolean): void {
  muted = next;
}

export function toggleSfxMuted(): boolean {
  muted = !muted;
  return muted;
}

/** Soft parchment folio turn / drawer open. */
export function playPaperRustle(): void {
  const ac = getCtx();
  if (!ac) return;
  const now = ac.currentTime;
  const len = Math.floor(ac.sampleRate * 0.085);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const env = Math.sin((i / len) * Math.PI);
    data[i] = (Math.random() * 2 - 1) * env * 0.35;
  }
  const src = ac.createBufferSource();
  src.buffer = buf;

  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1600, now);
  filter.Q.setValueAtTime(1.1, now);

  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.06, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

  src.connect(filter).connect(gain).connect(ac.destination);
  src.start(now);
}

/** Crisp antique brass toggle / button click. */
export function playBrassClick(): void {
  const ac = getCtx();
  if (!ac) return;
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(920, now);
  osc.frequency.exponentialRampToValueAtTime(420, now + 0.032);
  gain.gain.setValueAtTime(0.055, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
  osc.connect(gain).connect(ac.destination);
  osc.start(now);
  osc.stop(now + 0.04);
}

/** Metallic bullion coin clink (building queued, trade route, tariff). */
export function playCoinClink(): void {
  const ac = getCtx();
  if (!ac) return;
  const now = ac.currentTime;
  for (const [freq, delay] of [
    [2240, 0],
    [2980, 0.025],
  ] as const) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + delay);
    gain.gain.setValueAtTime(0.045, now + delay);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + delay + 0.14);
    osc.connect(gain).connect(ac.destination);
    osc.start(now + delay);
    osc.stop(now + delay + 0.15);
  }
}

/** Warm chamber chord for diplomatic treaty / tech unlock. */
export function playDiplomaticChime(): void {
  const ac = getCtx();
  if (!ac) return;
  const now = ac.currentTime;
  for (const [freq, delay] of [
    [440, 0],
    [554.37, 0.05],
    [659.25, 0.1],
  ] as const) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + delay);
    gain.gain.setValueAtTime(0.042, now + delay);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + delay + 0.28);
    osc.connect(gain).connect(ac.destination);
    osc.start(now + delay);
    osc.stop(now + delay + 0.3);
  }
}

/** Low brass horn for Diplomatic Play / War declaration. */
export function playWarHorn(): void {
  const ac = getCtx();
  if (!ac) return;
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const filter = ac.createBiquadFilter();
  const gain = ac.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(146.83, now);
  osc.frequency.linearRampToValueAtTime(138.59, now + 0.42);
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(480, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.075, now + 0.06);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.45);
  osc.connect(filter).connect(gain).connect(ac.destination);
  osc.start(now);
  osc.stop(now + 0.48);
}
