// 音效：WebAudio 现场合成（不用音频文件）
let ctx = null, master = null;
export function unlock() { if (ctx) { ctx.resume?.(); return; } try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination); } catch (e) {} }
function noise(dur, f0, f1, vol, type = 'bandpass') {
  if (!ctx) return; const n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const s = ctx.createBufferSource(); s.buffer = b; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, ctx.currentTime); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), ctx.currentTime + dur);
  const g = ctx.createGain(); g.gain.value = vol; s.connect(f).connect(g).connect(master); s.start();
}
function tone(f0, f1, dur, vol, type = 'square') {
  if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, ctx.currentTime); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), ctx.currentTime + dur);
  g.gain.setValueAtTime(vol, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur); o.connect(g).connect(master); o.start(); o.stop(ctx.currentTime + dur);
}
export const shot = (v = 1) => { noise(0.18, 2400, 300, 0.9 * v); tone(160, 50, 0.12, 0.4 * v, 'sine'); };
export const hit = (head) => tone(head ? 1300 : 900, head ? 1700 : 1100, 0.06, 0.18, 'triangle');
export const down = () => tone(500, 180, 0.25, 0.25, 'triangle');
export const clank = () => tone(700, 400, 0.08, 0.15, 'square');
export const click = () => tone(1800, 1600, 0.03, 0.1);
export const reload = () => { tone(900, 700, 0.05, 0.12); setTimeout(() => tone(600, 900, 0.06, 0.12), 600); };
export const hurt = () => noise(0.15, 500, 200, 0.5, 'lowpass');
export const crash = () => { noise(0.35, 900, 120, 0.9, 'lowpass'); };
export const jump = () => tone(300, 520, 0.08, 0.08, 'sine');
export const cash = () => { tone(900, 900, 0.08, 0.15, 'triangle'); setTimeout(() => tone(1350, 1350, 0.14, 0.15, 'triangle'), 90); };
export const swap = () => { tone(300, 900, 0.35, 0.12, 'sine'); };
// 警笛：一直开着的振荡器，用增益开关
let sir = null;
export function siren(on) {
  if (!ctx) return;
  if (!sir) { const o = ctx.createOscillator(), l = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 760; l.frequency.value = 0.9; lg.gain.value = 220; l.connect(lg).connect(o.frequency);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800; g.gain.value = 0; o.connect(f).connect(g).connect(master); o.start(); l.start(); sir = g; }
  sir.gain.setTargetAtTime(on ? 0.05 : 0, ctx.currentTime, 0.3);
}
