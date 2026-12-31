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

/** Warm hammer-chime double-ping when a provincial building completes. */
export function playBuildComplete(): void {
  const ac = getCtx();
  if (!ac) return;
  const now = ac.currentTime;
  // Crisp soft timber thud
  const thud = ac.createOscillator();
  const thudGain = ac.createGain();
  thud.type = 'triangle';
  thud.frequency.setValueAtTime(190, now);
  thud.frequency.exponentialRampToValueAtTime(88, now + 0.08);
  thudGain.gain.setValueAtTime(0.055, now);
  thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
  thud.connect(thudGain).connect(ac.destination);
  thud.start(now);
  thud.stop(now + 0.1);
  // Bright brass chime confirmation
  for (const [freq, delay, amp] of [
    [587.33, 0.035, 0.04],
    [880.0, 0.095, 0.032],
  ] as const) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + delay);
    gain.gain.setValueAtTime(amp, now + delay);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + delay + 0.28);
    osc.connect(gain).connect(ac.destination);
    osc.start(now + delay);
    osc.stop(now + delay + 0.3);
  }
}

/** Regal ascending cadence when a law passes or referendum succeeds. */
export function playLawPassed(): void {
  const ac = getCtx();
  if (!ac) return;
  const now = ac.currentTime;
  for (const [freq, delay] of [
    [329.63, 0],
    [392.0, 0.06],
    [493.88, 0.12],
    [659.25, 0.19],
  ] as const) {
    const osc = ac.createOscillator();
    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + delay);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now + delay);
    gain.gain.setValueAtTime(0.001, now + delay);
    gain.gain.linearRampToValueAtTime(0.045, now + delay + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + delay + 0.42);
    osc.connect(filter).connect(gain).connect(ac.destination);
    osc.start(now + delay);
    osc.stop(now + delay + 0.45);
  }
}

/** Bright clockwork glass-arpeggio when a technology unlocks. */
export function playTechUnlocked(): void {
  const ac = getCtx();
  if (!ac) return;
  const now = ac.currentTime;
  for (const [freq, delay] of [
    [523.25, 0],
    [659.25, 0.055],
    [783.99, 0.11],
    [1046.5, 0.17],
  ] as const) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + delay);
    gain.gain.setValueAtTime(0.036, now + delay);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + delay + 0.34);
    osc.connect(gain).connect(ac.destination);
    osc.start(now + delay);
    osc.stop(now + delay + 0.36);
  }
}

/** Warm triumphant chord when overtaking a rival power or completing a comeback arc. */
export function playMilestoneFanfare(): void {
  const ac = getCtx();
  if (!ac) return;
  const now = ac.currentTime;
  for (const [freq, delay, dur] of [
    [293.66, 0, 0.55],
    [369.99, 0.04, 0.55],
    [440.0, 0.08, 0.6],
    [587.33, 0.14, 0.68],
  ] as const) {
    const osc = ac.createOscillator();
    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + delay);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1450, now + delay);
    gain.gain.setValueAtTime(0.001, now + delay);
    gain.gain.linearRampToValueAtTime(0.048, now + delay + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + delay + dur);
    osc.connect(filter).connect(gain).connect(ac.destination);
    osc.start(now + delay);
    osc.stop(now + delay + dur + 0.02);
  }
}

/** Taut low cello/brass pulse for escalating crises or severe shortages (never shrill). */
export function playCrisisAlert(): void {
  const ac = getCtx();
  if (!ac) return;
  const now = ac.currentTime;
  for (const [freq, delay] of [
    [130.81, 0],
    [123.47, 0.13],
  ] as const) {
    const osc = ac.createOscillator();
    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now + delay);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, now + delay);
    gain.gain.setValueAtTime(0.001, now + delay);
    gain.gain.linearRampToValueAtTime(0.052, now + delay + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + delay + 0.34);
    osc.connect(filter).connect(gain).connect(ac.destination);
    osc.start(now + delay);
    osc.stop(now + delay + 0.36);
  }
}
