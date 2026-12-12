// Chadows 95 system sounds — all original, all synthesized through ctx.audio (so the desk speaker knob, the HUD
// mute button and the tray volume control govern the same master gain).
//
//   os.sound.play(name)            startup shutdown ding chord error question notify click menu minimize maximize
//                                  restore recycle tada  (+ open, close, beep)
//   os.sound.volume / .muted       master, 0–100 / boolean (mirrors ctx.audio)
//   os.sound.setVolume(v)  .setMuted(b)  .toggleMuted()
//   os.sound.system / .systemMuted level of the system-sound channel only (0–100)
//   os.sound.setSystem(v)  .setSystemMuted(b)
//   os.sound.schemes  .names       available schemes / event names
//   os.sound.on(fn) → off          fn({ type: 'volume' | 'play', name? }) — for UI that mirrors the mixer

const NOTE = { D3: 146.83, A3: 220, D4: 293.66, E4: 329.63, Fs4: 369.99, G4: 392, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, Fs5: 739.99, G5: 783.99, A5: 880, B5: 987.77, C6: 1046.5, D6: 1174.66, E6: 1318.51 };

export function createSounds(os, ctx) {
  const audio = ctx.audio || null; const S = os.settings; const subs = new Set();
  const fire = (ev) => { for (const fn of [...subs]) { try { fn(ev); } catch (e) { console.error('[os.sound]', e); } } };
  let gain = 1; let wave = null; let durScale = 1;
  const T = (o) => audio?.tone?.({ ...o, type: wave || o.type || 'sine', dur: (o.dur ?? 0.12) * durScale, vol: (o.vol ?? 0.2) * gain * (wave === 'square' ? 0.45 : 1) });
  const N = (o) => audio?.noise?.({ ...o, vol: (o.vol ?? 0.2) * gain });
  const seq = (notes, step, o) => notes.forEach((f, i) => T({ ...o, freq: f, at: (o.at || 0) + i * step }));

  const EVENTS = {
    startup() { // a warm D-add9 swell that opens upward, then two glints
      [NOTE.D3, NOTE.A3, NOTE.D4, NOTE.Fs4, NOTE.A4, NOTE.E5].forEach((f, i) => {
        T({ freq: f, type: 'triangle', dur: 2.3 - i * 0.14, vol: 0.085, at: i * 0.12, attack: 0.07 });
        T({ freq: f * 2, type: 'sine', dur: 1.5 - i * 0.1, vol: 0.03, at: i * 0.12 + 0.03, attack: 0.1 });
      });
      T({ freq: NOTE.A5, dur: 1.1, vol: 0.05, at: 0.86 }); T({ freq: NOTE.D6, dur: 1.4, vol: 0.045, at: 1.04 }); T({ freq: NOTE.Fs5, dur: 1.2, vol: 0.03, at: 1.04 });
    },
    shutdown() { [NOTE.A4, NOTE.Fs4, NOTE.D4, NOTE.A3].forEach((f, i) => { T({ freq: f, type: 'triangle', dur: 0.9 + i * 0.25, vol: 0.09, at: i * 0.17, attack: 0.03 }); T({ freq: f / 2, dur: 1 + i * 0.2, vol: 0.04, at: i * 0.17 }); }); },
    ding() { T({ freq: NOTE.E6, dur: 0.55, vol: 0.13 }); T({ freq: NOTE.E6 * 2.01, dur: 0.25, vol: 0.035 }); T({ freq: NOTE.B5, dur: 0.4, vol: 0.04 }); },
    chord() { [NOTE.C5, NOTE.E5, NOTE.G5].forEach((f) => T({ freq: f, type: 'triangle', dur: 0.5, vol: 0.085, attack: 0.008 })); },
    error() { T({ freq: 196, type: 'square', dur: 0.13, vol: 0.075 }); T({ freq: 147, type: 'square', dur: 0.26, vol: 0.08, at: 0.12 }); N({ dur: 0.05, vol: 0.06, freq: 500 }); },
    question() { T({ freq: NOTE.E5, type: 'triangle', dur: 0.16, vol: 0.1 }); T({ freq: NOTE.A5, type: 'triangle', dur: 0.32, vol: 0.1, at: 0.11 }); },
    notify() { T({ freq: NOTE.A5, dur: 0.12, vol: 0.09 }); T({ freq: NOTE.D6, dur: 0.3, vol: 0.09, at: 0.09 }); },
    click() { N({ dur: 0.02, vol: 0.12, freq: 2800, q: 2 }); T({ freq: 1500, type: 'square', dur: 0.012, vol: 0.025 }); },
    menu() { T({ freq: 2300, type: 'square', dur: 0.012, vol: 0.02 }); },
    open() { T({ freq: 520, dur: 0.07, vol: 0.05, slide: 260 }); },
    close() { T({ freq: 640, dur: 0.07, vol: 0.045, slide: -280 }); },
    minimize() { T({ freq: 620, type: 'triangle', dur: 0.14, vol: 0.08, slide: -330 }); },
    maximize() { T({ freq: 330, type: 'triangle', dur: 0.14, vol: 0.08, slide: 360 }); },
    restore() { T({ freq: 420, type: 'triangle', dur: 0.1, vol: 0.075, slide: 160 }); },
    recycle() { for (let i = 0; i < 5; i++) N({ dur: 0.05, vol: 0.14, freq: 1800 + Math.random() * 2600, q: 0.8, at: i * 0.045 }); T({ freq: 150, dur: 0.12, vol: 0.1, at: 0.24, slide: -60 }); },
    tada() { seq([NOTE.G4, NOTE.C5, NOTE.E5], 0.075, { type: 'triangle', dur: 0.14, vol: 0.09 }); [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f) => T({ freq: f, type: 'triangle', dur: 0.95, vol: 0.075, at: 0.26, attack: 0.01 })); },
    beep() { T({ freq: 880, type: 'square', dur: 0.1, vol: 0.06 }); },
  };
  const SCHEMES = { 'Chadows Default': { wave: null, dur: 1 }, 'Chiptune': { wave: 'square', dur: 0.62 }, 'No Sounds': null };

  let mirror = false; // guard against settings ⇄ audio feedback
  const sound = {
    names: Object.keys(EVENTS), schemes: Object.keys(SCHEMES),
    get volume() { return audio ? Math.round(audio.volume * 100) : S.get('sound.volume'); },
    get muted() { return audio ? audio.muted : !!S.get('sound.muted'); },
    get system() { return S.get('sound.system'); },
    get systemMuted() { return !!S.get('sound.systemMuted'); },
    setVolume(v) { v = Math.max(0, Math.min(100, Math.round(Number(v) || 0))); if (audio) audio.setVolume(v / 100); else { S.set('sound.volume', v); fire({ type: 'volume' }); } },
    setMuted(b) { if (audio) audio.setMuted(!!b); else { S.set('sound.muted', !!b); fire({ type: 'volume' }); } },
    toggleMuted() { sound.setMuted(!sound.muted); return sound.muted; },
    setSystem(v) { S.set('sound.system', Math.max(0, Math.min(100, Math.round(Number(v) || 0)))); fire({ type: 'volume' }); },
    setSystemMuted(b) { S.set('sound.systemMuted', !!b); fire({ type: 'volume' }); },
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    play(name) {
      const fn = EVENTS[name]; const scheme = SCHEMES[S.get('sound.scheme')];
      if (!fn || scheme === null || sound.systemMuted) return false;
      gain = sound.system / 100; if (gain <= 0) return false;
      wave = scheme?.wave || null; durScale = scheme?.dur || 1;
      try { fn(); } catch (e) { console.warn('[os.sound] failed', name, e); }
      fire({ type: 'play', name });
      return true;
    },
  };

  // master volume: ctx.audio is the source of truth; settings mirror it both ways
  const pull = () => { mirror = true; S.set('sound.volume', sound.volume); S.set('sound.muted', sound.muted); mirror = false; fire({ type: 'volume' }); };
  if (audio) {
    pull();
    ctx.bus?.on('volume', pull);
    S.on('sound.volume', (v) => { if (!mirror && Math.round(audio.volume * 100) !== v) audio.setVolume(v / 100); });
    S.on('sound.muted', (m) => { if (!mirror && audio.muted !== !!m) audio.setMuted(!!m); });
  }
  return sound;
}
