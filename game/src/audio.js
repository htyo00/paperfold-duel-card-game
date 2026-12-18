// audio.js — procedural WebAudio paper sounds; no audio files, no network.
let audioContext = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensureContext() {
  if (!audioContext) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (Ctor) audioContext = new Ctor();
  }
  if (audioContext && audioContext.state === 'suspended') audioContext.resume();
  return audioContext;
}

function tone(freq, start, dur, type = 'sine', gain = 0.12, slideTo = null) {
  const ctx = ensureContext();
  if (!ctx || muted) return;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  const t0 = ctx.currentTime + start;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function paperNoise(start, dur, gain = 0.06) {
  const ctx = ensureContext();
  if (!ctx || muted) return;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = 2400;
  const amp = ctx.createGain(); amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ctx.destination);
  src.start(ctx.currentTime + start);
}

export const playSelectSound = () => { paperNoise(0, 0.09); tone(660, 0, 0.07, 'triangle', 0.05); };
export const playDealSound = () => { paperNoise(0, 0.14, 0.05); paperNoise(0.09, 0.14, 0.04); };
export const playClashSound = () => { tone(180, 0, 0.28, 'square', 0.08, 70); paperNoise(0, 0.3, 0.1); tone(880, 0.05, 0.18, 'triangle', 0.08); };
export const playHurtSound = () => tone(220, 0, 0.3, 'sawtooth', 0.07, 90);
export const playWinSound = () => [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.13, 0.32, 'triangle', 0.11));
export const playLoseSound = () => [392, 330, 262, 196].forEach((f, i) => tone(f, i * 0.16, 0.36, 'triangle', 0.1));
export const playBoonSound = () => [784, 988, 1175].forEach((f, i) => tone(f, i * 0.09, 0.25, 'sine', 0.1));
