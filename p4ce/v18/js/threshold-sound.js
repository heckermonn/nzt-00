// PR6 / Institute: the threshold's sound. Everything is synthesised (no files): a soft room, a plip per character,
// a hum as the door is built, the iron's rising tone, a thud and sizzle as it brands, air as the door opens.
// It starts on the first keystroke (a gesture) and can be switched off.
let ac = null, out = null, wet = null, on = true;
const noiseBuf = () => { const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
let NB = null;
export function wake() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  ac = new C(); out = ac.createGain(); out.gain.value = on ? 0.55 : 0; out.connect(ac.destination);
  // a room: two seconds of decaying noise as the impulse
  const len = ac.sampleRate * 2.4, ir = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  const cv = ac.createConvolver(); cv.buffer = ir; wet = ac.createGain(); wet.gain.value = 0.35; wet.connect(cv); cv.connect(out);
  NB = noiseBuf();
}
export function setOn(v) { on = v; if (out) out.gain.setTargetAtTime(v ? 0.55 : 0, ac.currentTime, 0.05); }
export const isOn = () => on;
const T = () => ac.currentTime;
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function route(node, dry = 1, rv = 1) { const g = ac.createGain(); g.gain.value = dry; node.connect(g); g.connect(out); const w = ac.createGain(); w.gain.value = rv; node.connect(w); w.connect(wet); }
function tone(type, f0, f1, a, d, peak, rv = 1, t = T()) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
  env(g, t, a, peak, d); o.connect(g); route(g, 1, rv); o.start(t); o.stop(t + a + d + 0.05); return o;
}
function noise(fType, f0, f1, q, a, d, peak, rv = 1, t = T()) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = NB; s.loop = true;
  f.type = fType; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + a + d);
  env(g, t, a, peak, d); s.connect(f); f.connect(g); route(g, 1, rv); s.start(t); s.stop(t + a + d + 0.05);
}
const ok = () => ac && on;
// one character: a drop of liquid, a little higher each time
export function plip(n) { if (!ok()) return; const f = 420 * Math.pow(2, (n % 8) * 2 / 12); tone('sine', f * 1.9, f, 0.004, 0.16, 0.22, 1.2); tone('sine', f * 0.5, f * 0.45, 0.01, 0.3, 0.06, 0.6); }
export function unplip() { if (!ok()) return; tone('sine', 300, 520, 0.004, 0.12, 0.08, 1); }
// the form gathers: a low swell under it
export function swell(sec) { if (!ok()) return; tone('sine', 55, 82, sec * 0.6, sec * 0.6, 0.2, 0.8); tone('triangle', 110, 164, sec * 0.6, sec * 0.5, 0.04, 1.2); }
// magnetic: a fine metallic shimmer
export function shimmer(sec) { if (!ok()) return; noise('bandpass', 5200, 7400, 9, 0.05, sec, 0.06, 1.4); tone('sine', 1760, 1660, 0.02, sec * 0.8, 0.025, 1.6); }
// air, as the opening takes you
export function air(sec) { if (!ok()) return; noise('lowpass', 300, 5200, 0.7, sec * 0.7, sec * 0.5, 0.16, 1.2); }
// the door: condensing out of the white
export function hum(sec) { if (!ok()) return; tone('sine', 73, 98, sec * 0.5, sec * 0.7, 0.16, 1); noise('bandpass', 900, 2600, 3, sec * 0.6, sec * 0.4, 0.03, 1.5); }
// the iron draws and heats: a rising, thin tone
export function heat(sec) { if (!ok()) return; tone('sawtooth', 140, 280, sec * 0.9, 0.2, 0.025, 0.6); noise('highpass', 2000, 6000, 0.7, sec * 0.9, 0.2, 0.03, 0.6); }
// it strikes
export function brand() {
  if (!ok()) return; const t = T();
  tone('sine', 120, 42, 0.002, 0.45, 0.6, 0.7, t); noise('lowpass', 1800, 200, 0.8, 0.002, 0.25, 0.25, 0.8, t);
  noise('highpass', 4200, 2600, 0.5, 0.05, 2.2, 0.09, 0.5, t + 0.02);           // the sizzle
}
// the line of light that builds the door: a rising sweep
export function scan(sec) { if (!ok()) return; noise('bandpass', 380, 3400, 6, sec * 0.8, sec * 0.3, 0.05, 1.3); tone('sine', 196, 392, sec * 0.85, sec * 0.3, 0.05, 1.4); }
// light through the brand: a clear, long chord
export function chime() { if (!ok()) return; for (const [f, g] of [[523.25, 0.06], [783.99, 0.04], [1046.5, 0.025]]) tone('sine', f, f * 0.998, 0.02, 3.2, g, 2); }
