// One WebAudio graph for the whole site. Everything routes through audio.master so the desk speaker knob,
// the OS volume control and the HUD mute button all govern the same gain.
//
//   audio.sfx('click')                      procedural one-shots (see SFX table below)
//   audio.sample(url, { volume, rate })     play a decoded audio file (ogg/mp3/wav), cached
//   audio.attachMedia(videoOrAudioEl, gain) route a media element through the master bus (returns its GainNode)
//   audio.tone({ freq, type, dur, vol, slide, at })  building block for your own sounds
//   audio.noise({ dur, vol, filter, freq, q, at })
//   audio.loop(id, builder) / audio.stopLoop(id)     long-running sound (hum, purr, fire crackle)
//   audio.volume (0..1), audio.muted, audio.setVolume(v), audio.setMuted(b)
//   audio.ctx (may be null until the first user gesture), audio.unlock()
import { bus } from './bus.js';

let ctx = null, master = null, comp = null;
let volume = 0.8, muted = false;
const buffers = new Map();
const loops = new Map();
const media = new WeakMap();

try {
  const v = localStorage.getItem('office.volume'); if (v != null) volume = Math.min(1, Math.max(0, Number(v)));
  muted = localStorage.getItem('office.muted') === '1';
} catch { /* private mode */ }

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.2;
  master = ctx.createGain();
  master.gain.value = muted ? 0 : volume;
  master.connect(comp); comp.connect(ctx.destination);
  return ctx;
}

function applyVolume() {
  if (master) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.03);
  try { localStorage.setItem('office.volume', String(volume)); localStorage.setItem('office.muted', muted ? '1' : '0'); } catch { /* ignore */ }
  bus.emit('volume', volume, muted);
}

function tone({ freq = 440, type = 'sine', dur = 0.12, vol = 0.2, slide = 0, at = 0, attack = 0.004, dest } = {}) {
  if (!ensure() || ctx.state !== 'running') return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest || master); o.start(t); o.stop(t + dur + 0.02);
}

let noiseBuf = null;
function noise({ dur = 0.15, vol = 0.2, filter = 'bandpass', freq = 1200, q = 1, at = 0, slide = 0, dest } = {}) {
  if (!ensure() || ctx.state !== 'running') return;
  if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = filter; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (slide) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(dest || master); s.start(t, Math.random()); s.stop(t + dur + 0.02);
}

// Procedural one-shots. Add your own with audio.define(name, fn).
const SFX = {
  click: () => { noise({ dur: 0.03, vol: 0.25, freq: 2600, q: 2 }); tone({ freq: 1400, type: 'square', dur: 0.02, vol: 0.05 }); },
  tick: () => tone({ freq: 2100, type: 'square', dur: 0.015, vol: 0.05 }),
  key: () => { noise({ dur: 0.035, vol: 0.2, freq: 1800 + Math.random() * 900, q: 1.5 }); tone({ freq: 240, dur: 0.03, vol: 0.06 }); },
  switch: () => { noise({ dur: 0.04, vol: 0.35, freq: 900, q: 1 }); tone({ freq: 180, dur: 0.05, vol: 0.12, type: 'triangle' }); },
  thunk: () => { tone({ freq: 120, dur: 0.14, vol: 0.4, slide: -60 }); noise({ dur: 0.06, vol: 0.2, freq: 400 }); },
  staple: () => { noise({ dur: 0.05, vol: 0.5, freq: 3000, q: 0.8 }); tone({ freq: 160, dur: 0.09, vol: 0.4, slide: -80, type: 'triangle' }); noise({ dur: 0.04, vol: 0.3, freq: 1200, at: 0.07 }); },
  paper: () => noise({ dur: 0.18, vol: 0.14, freq: 4200, q: 0.6, slide: -2000 }),
  pop: () => tone({ freq: 520, dur: 0.09, vol: 0.25, slide: 500 }),
  boing: () => tone({ freq: 180, dur: 0.35, vol: 0.3, slide: 420, type: 'triangle' }),
  whoosh: () => noise({ dur: 0.45, vol: 0.2, freq: 500, q: 0.7, slide: 2400 }),
  creak: () => { for (let i = 0; i < 7; i++) tone({ freq: 190 + Math.random() * 90 + i * 12, type: 'sawtooth', dur: 0.09, vol: 0.05, at: i * 0.085, slide: 30 }); },
  latch: () => { noise({ dur: 0.03, vol: 0.4, freq: 2200, q: 2 }); tone({ freq: 300, dur: 0.06, vol: 0.2, at: 0.03, type: 'triangle' }); },
  shade: () => noise({ dur: 0.7, vol: 0.1, freq: 700, q: 3, slide: 500 }),
  chime: () => [660, 880, 1320].forEach((f, i) => tone({ freq: f, dur: 0.7, vol: 0.12, at: i * 0.09 })),
  ding: () => { tone({ freq: 1568, dur: 0.6, vol: 0.18 }); tone({ freq: 3136, dur: 0.3, vol: 0.05 }); },
  error: () => { tone({ freq: 220, type: 'square', dur: 0.16, vol: 0.12 }); tone({ freq: 165, type: 'square', dur: 0.22, vol: 0.12, at: 0.14 }); },
  beep: () => tone({ freq: 880, type: 'square', dur: 0.12, vol: 0.1 }),
  purr: () => { for (let i = 0; i < 26; i++) tone({ freq: 27 + (i % 2) * 4, type: 'sawtooth', dur: 0.05, vol: 0.22, at: i * 0.045 }); },
  meow: () => { tone({ freq: 620, type: 'sawtooth', dur: 0.42, vol: 0.09, slide: -230 }); tone({ freq: 1240, type: 'sine', dur: 0.36, vol: 0.05, slide: -420 }); },
  spray: () => noise({ dur: 0.6, vol: 0.3, filter: 'highpass', freq: 3200, q: 0.5 }),
  fwoosh: () => { noise({ dur: 0.9, vol: 0.3, filter: 'lowpass', freq: 300, q: 0.5, slide: 1500 }); },
  marker: () => noise({ dur: 0.06, vol: 0.05, freq: 5200, q: 3 }),
  tvon: () => { tone({ freq: 60, dur: 0.5, vol: 0.2, slide: 20 }); tone({ freq: 15000, dur: 0.25, vol: 0.02 }); noise({ dur: 0.12, vol: 0.12, freq: 6000 }); },
  hdd: () => { for (let i = 0; i < 9; i++) noise({ dur: 0.02, vol: 0.12, freq: 2600 + Math.random() * 1600, q: 5, at: i * (0.03 + Math.random() * 0.05) }); },
  powerup: () => { tone({ freq: 55, type: 'sawtooth', dur: 1.4, vol: 0.06, slide: 70 }); noise({ dur: 1.2, vol: 0.06, filter: 'lowpass', freq: 200, slide: 900 }); tone({ freq: 1000, type: 'square', dur: 0.12, vol: 0.08, at: 0.9 }); },
  powerdown: () => { tone({ freq: 140, type: 'sawtooth', dur: 0.9, vol: 0.07, slide: -100 }); noise({ dur: 0.7, vol: 0.05, filter: 'lowpass', freq: 900, slide: -700 }); },
};

export const audio = {
  get ctx() { return ctx; },
  get master() { ensure(); return master; },
  get volume() { return volume; },
  get muted() { return muted; },
  get unlocked() { return !!ctx && ctx.state === 'running'; },

  /** Call from a user gesture. Safe to call repeatedly. */
  async unlock() {
    if (!ensure()) return false;
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* ignore */ } }
    if (ctx.state === 'running') bus.emit('audio:unlocked');
    return ctx.state === 'running';
  },

  setVolume(v) { volume = Math.min(1, Math.max(0, v)); applyVolume(); },
  setMuted(b) { muted = !!b; applyVolume(); },
  toggleMuted() { this.setMuted(!muted); return muted; },

  define(name, fn) { SFX[name] = fn; },
  sfx(name, ...args) { const f = SFX[name]; if (f) { try { f(...args); } catch (e) { console.warn('[audio] sfx failed', name, e); } } },
  tone, noise,

  async load(url) {
    if (buffers.has(url)) return buffers.get(url);
    const p = (async () => {
      if (!ensure()) return null;
      const res = await fetch(url);
      return ctx.decodeAudioData(await res.arrayBuffer());
    })().catch((e) => { console.warn('[audio] load failed', url, e); return null; });
    buffers.set(url, p);
    return p;
  },

  /** Play a sample. Returns { stop() } (or null if audio is locked). opts: { volume=1, rate=1, loop=false } */
  async sample(url, { volume: v = 1, rate = 1, loop = false } = {}) {
    const buf = await this.load(url);
    if (!buf || !ctx || ctx.state !== 'running') return null;
    const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; s.loop = loop;
    const g = ctx.createGain(); g.gain.value = v;
    s.connect(g); g.connect(master); s.start();
    return { source: s, gain: g, stop: () => { try { s.stop(); } catch { /* already stopped */ } } };
  },

  /** Route a <video>/<audio> element through the master bus. Returns its GainNode (set .gain.value). Idempotent. */
  attachMedia(el, gain = 1) {
    if (!ensure()) return null;
    if (media.has(el)) { const g = media.get(el); g.gain.value = gain; return g; }
    try {
      const src = ctx.createMediaElementSource(el);
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(g); g.connect(master);
      media.set(el, g);
      return g;
    } catch (e) { console.warn('[audio] attachMedia failed', e); return null; }
  },

  /**
   * Start a named loop. builder(ctx, out) must create nodes, connect them to `out`, start them, and return a
   * stop function. `out` is a GainNode already connected to master; fade with audio.loopGain(id, v).
   */
  loop(id, builder, vol = 1) {
    if (loops.has(id) || !ensure() || ctx.state !== 'running') return false;
    const out = ctx.createGain(); out.gain.value = 0; out.connect(master);
    out.gain.linearRampToValueAtTime(vol, ctx.currentTime + 0.4);
    let stop = null;
    try { stop = builder(ctx, out); } catch (e) { console.warn('[audio] loop failed', id, e); return false; }
    loops.set(id, { out, stop });
    return true;
  },
  loopGain(id, v, time = 0.3) { const l = loops.get(id); if (l) l.out.gain.setTargetAtTime(v, ctx.currentTime, time / 3); },
  stopLoop(id, fade = 0.3) {
    const l = loops.get(id); if (!l) return;
    loops.delete(id);
    l.out.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
    setTimeout(() => { try { l.stop?.(); l.out.disconnect(); } catch { /* ignore */ } }, fade * 1000 + 100);
  },
  hasLoop(id) { return loops.has(id); },
};

if (typeof window !== 'undefined') {
  // A hidden tab is a silent tab: the fire, the TV and the PC would otherwise keep talking from the background.
  let wasRunning = false;
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) { wasRunning = ctx.state === 'running'; if (wasRunning) ctx.suspend().catch(() => {}); }
    else if (wasRunning) ctx.resume().catch(() => {});
  });
  const kick = () => audio.unlock();
  for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, kick, { passive: true });
  window.__audio = audio;
}
