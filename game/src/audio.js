// SIGILFALL TACTICS — tiny WebAudio synth. No audio files: every sound is
// an oscillator envelope, created on first user gesture so browsers allow it.

let ctx = null;
let muted = false;

export function setMuted(v) { muted = v; }
export function isMuted() { return muted; }

function ensure() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
  if (muted || !ensure()) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, vol = 0.1, delay = 0) {
  if (muted || !ensure()) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t0);
}

export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.06, 880); },
  move() { tone(220, 0.09, 'sine', 0.05, 330); },
  step() { noise(0.04, 0.03); },
  swing() { noise(0.12, 0.07); tone(520, 0.12, 'sawtooth', 0.03, 180); },
  hit() { noise(0.16, 0.16); tone(140, 0.18, 'square', 0.1, 70); },
  crit() { noise(0.22, 0.2); tone(880, 0.25, 'square', 0.09, 220); tone(1320, 0.2, 'triangle', 0.08, null, 0.05); },
  miss() { noise(0.14, 0.05); tone(900, 0.16, 'sine', 0.04, 1400); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.22, 'sine', 0.07, null, i * 0.07)); },
  buff() { tone(440, 0.18, 'triangle', 0.08, 880); },
  nova() { noise(0.5, 0.24); tone(90, 0.55, 'sawtooth', 0.14, 40); },
  death() { tone(320, 0.4, 'triangle', 0.1, 60); noise(0.3, 0.08, 0.05); },
  turn() { tone(392, 0.1, 'triangle', 0.05); tone(587, 0.12, 'triangle', 0.05, null, 0.08); },
  error() { tone(160, 0.14, 'square', 0.06, 120); },
  victory() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.42, 'triangle', 0.1, null, i * 0.13)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, 'triangle', 0.09, null, i * 0.18)); },
};
