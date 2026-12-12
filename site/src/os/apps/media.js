// Media Player — video and audio by meta.url, plus the synthesized system sounds in C:\Chadows\Media (meta.sound).
//
//   os.launch('media', { path })          D:\Tuity Film.mp4 is the feature presentation
//
// Transport (play / pause / stop / skip / loop), a seek bar, a time readout and a volume slider. The element is routed
// through ctx.audio.attachMedia so the site's master volume and mute apply; an analyser hangs off that gain node to
// drive the little spectrum display when the thing playing has no picture.
import { fileKit, MEDIA_EXT } from '../filedialogs.js';

const FILTERS = [{ name: 'Media Files', ext: MEDIA_EXT }, { name: 'All Files', ext: ['*'] }];
const VIDEO = ['mp4', 'webm', 'avi', 'mov'];
const FILM = 'D:\\Tuity Film.mp4';
const fmt = (t) => { t = Math.max(0, Math.floor(Number.isFinite(t) ? t : 0)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

export default function install(os, ctx = {}) {
  const kit = fileKit(os, ctx);
  const h = os.h, fs = os.fs, S = os.settings, ui = os.ui;
  const lc = (s) => String(s || '').toLowerCase();
  const P = ctx.PROJECTS || [];
  const playable = (en) => en.type === 'file' && ((MEDIA_EXT.includes(en.ext) && !!en.meta?.url) || !!en.meta?.sound);

  // transport glyphs (original, 16 px)
  const glyph = (name, draw) => { if (!os.icons.has?.(name)) os.icons.register(name, (c, size) => { const k = size / 16; c.fillStyle = '#000'; const R = (x, y, w, hh) => c.fillRect(Math.round(x * k), Math.round(y * k), Math.round(w * k), Math.round(hh * k)); draw(R); }); };
  const tri = (R, x, dir) => { for (let i = 0; i < 5; i++) R(dir > 0 ? x + i : x + 4 - i, 3 + i, 1, 10 - 2 * i); };
  glyph('mp-play', (R) => { for (let i = 0; i < 6; i++) R(5 + i, 2 + i, 1, 12 - 2 * i); });
  glyph('mp-pause', (R) => { R(4, 3, 3, 10); R(9, 3, 3, 10); });
  glyph('mp-stop', (R) => { R(4, 4, 8, 8); });
  glyph('mp-rew', (R) => { tri(R, 2, -1); tri(R, 8, -1); });
  glyph('mp-ff', (R) => { tri(R, 3, 1); tri(R, 9, 1); });
  glyph('mp-prev', (R) => { R(3, 3, 2, 10); tri(R, 6, -1); });
  glyph('mp-next', (R) => { tri(R, 5, 1); R(11, 3, 2, 10); });
  glyph('mp-loop', (R) => { R(3, 4, 9, 1); R(3, 4, 1, 4); R(12, 5, 1, 1); R(4, 11, 9, 1); R(12, 8, 1, 4); R(3, 10, 1, 1); R(10, 2, 1, 5); R(11, 3, 1, 3); R(5, 9, 1, 5); R(4, 10, 1, 3); });

  // One <video> element per media file, kept for the session and handed from window to window. Chrome reports an
  // aborted request every time a source is taken off a media element, so sources are never taken off: closing a
  // window (or switching files) just pauses the element and parks it here.
  const pool = new Map();   // src → idle elements
  function acquire(src, poster) {
    const idle = pool.get(src); let v = idle && idle.pop();
    if (!v) { v = h('video', { class: 'mp-video', playsinline: true, preload: 'auto' }); v.disablePictureInPicture = true; if (poster) v.poster = poster; v.src = src; v._src = src; }
    return v;
  }
  function park(v) {
    if (!v) return;
    v.pause(); v.loop = false; v.remove(); try { v.currentTime = 0; } catch { /* not seekable yet */ }
    if (!pool.has(v._src)) pool.set(v._src, []);
    pool.get(v._src).push(v);
  }

  function launch(args = {}) {
    const st = { path: null, kind: 'none', sibs: [], loop: false, vol: Math.max(0, Math.min(1, Number(S.get('media.volume', 0.8)))), seeking: false, soundName: null, raf: 0, pulse: 0, bars: new Float32Array(24) };
    let win = null, video = null;   // video: the element currently on stage (null for system sounds / nothing loaded)
    const freq = new Uint8Array(32);
    const scope = h('canvas', { class: 'mp-scope', width: 240, height: 96 });
    const card = h('div', { class: 'mp-card' });
    const stage = h('div', { class: 'mp-stage' }, scope, card);
    const seek = ui.slider({ min: 0, max: 1000, step: 1, value: 0, oninput: (v) => { st.seeking = true; if (video?.duration) lcd.textContent = `${fmt((v / 1000) * video.duration)} / ${fmt(video.duration)}`; }, onchange: (v) => { if (video?.duration) video.currentTime = (v / 1000) * video.duration; st.seeking = false; } });
    seek.classList.add('mp-seek');
    const lcd = h('div', { class: 'mp-lcd', text: '00:00 / 00:00' });
    const volume = ui.slider({ min: 0, max: 100, step: 1, value: Math.round(st.vol * 100), oninput: (v) => setVolume(v / 100) }); volume.classList.add('mp-vol'); volume.dataset.tip = 'Volume';
    const B = {
      play: kit.tool('mp-play', 'Play', () => toggle(), { id: 'play' }), stop: kit.tool('mp-stop', 'Stop', () => stop()),
      prev: kit.tool('mp-prev', 'Previous file in this folder', () => sibling(-1)), rew: kit.tool('mp-rew', 'Back 5 seconds', () => skip(-5)), ff: kit.tool('mp-ff', 'Forward 5 seconds', () => skip(5)), next: kit.tool('mp-next', 'Next file in this folder', () => sibling(1)),
      loop: kit.tool('mp-loop', 'Repeat', () => setLoop(!st.loop)),
    };
    const content = h('div', { class: 'mp-root' }, stage, h('div', { class: 'mp-seekrow' }, seek),
      h('div', { class: 'mp-bar' }, B.play, B.stop, kit.sep(), B.prev, B.rew, B.ff, B.next, kit.sep(), B.loop, lcd, h('span', { class: 'w95-grow' }), os.icons.img('sound', 16), volume));
    const entry = () => { try { return st.path ? fs.stat(st.path) : null; } catch { return null; } };
    const hasMedia = () => !!video && (st.kind === 'video' || st.kind === 'audio');

    function route() {   // needs a user gesture to have unlocked audio; harmless to retry
      if (!video || video._gain) return;
      const g = ctx.audio?.attachMedia?.(video, st.vol);
      if (!g) { video.volume = st.vol; return; }
      video._gain = g; video.volume = 1;
      try { const an = g.context.createAnalyser(); an.fftSize = 64; an.smoothingTimeConstant = 0.7; g.connect(an); video._analyser = an; } catch { video._analyser = null; }
    }
    function setVolume(v) { st.vol = Math.max(0, Math.min(1, v)); S.set('media.volume', st.vol); if (!video) return; if (video._gain) video._gain.gain.value = st.vol; else video.volume = st.vol; }
    function setLoop(on) { st.loop = !!on; if (video) video.loop = st.loop; B.loop.classList.toggle('on', st.loop); }
    function chrome() {
      const en = entry(); const playing = hasMedia() && !video.paused && !video.ended;
      win.setTitle(`${en ? en.name : 'Nothing loaded'} - Media Player`);
      B.play.firstChild.src = os.icons.url(playing ? 'mp-pause' : 'mp-play', 16); B.play.dataset.tip = playing ? 'Pause' : 'Play';
      B.play.disabled = st.kind === 'none'; B.stop.disabled = B.rew.disabled = B.ff.disabled = !hasMedia(); seek.disabled = !hasMedia() || !video.duration;
      B.prev.disabled = B.next.disabled = st.sibs.length < 2;
      const i = st.sibs.findIndex((p) => lc(p) === lc(st.path));
      win.setStatus([!hasMedia() ? (st.kind === 'sound' ? 'System sound (synthesized)' : 'Ready') : playing ? 'Playing' : video.ended ? 'Finished' : video.readyState < 1 ? 'Loading...' : video.currentTime > 0 ? 'Paused' : 'Stopped',
        en ? en.path : '', st.sibs.length > 1 ? `${i + 1} of ${st.sibs.length}` : '']);
    }
    function tick() {
      if (hasMedia() && !st.seeking) { const d = video.duration || 0; seek.value = d ? String(Math.round((video.currentTime / d) * 1000)) : '0'; lcd.textContent = `${fmt(video.currentTime)} / ${fmt(d)}`; }
    }
    // spectrum for audio-only files: runs only while something is audibly playing
    const g2 = scope.getContext('2d');
    function drawScope(t) {
      st.raf = 0;
      if (win.closed || st.kind === 'video') return;
      const playing = st.kind === 'audio' && !!video && !video.paused && !video.ended; const n = st.bars.length; let live = false;
      const analyser = playing ? video._analyser : null;
      if (analyser) analyser.getByteFrequencyData(freq);
      g2.fillStyle = '#000'; g2.fillRect(0, 0, 240, 96);
      for (let i = 0; i < n; i++) {
        let target = 0;
        if (playing) target = analyser ? freq[Math.min(freq.length - 1, i + 1)] / 255 : 0.25 + 0.5 * Math.abs(Math.sin(t / 260 + i * 0.9) * Math.sin(t / 410 + i * 0.37));
        else if (st.kind === 'sound' && st.pulse > 0) target = st.pulse * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + t / 90)));
        st.bars[i] += (target - st.bars[i]) * (target > st.bars[i] ? 0.6 : 0.12);
        if (st.bars[i] > 0.01) live = true;
        const hgt = Math.round(st.bars[i] * 14);
        for (let k = 0; k < hgt; k++) { g2.fillStyle = k > 10 ? '#ff4040' : k > 7 ? '#f0d020' : '#30e060'; g2.fillRect(4 + i * 9.7, 88 - k * 6, 7, 4); }
      }
      if (st.pulse > 0) st.pulse = Math.max(0, st.pulse - 0.02);
      if (playing || live || st.pulse > 0) st.raf = requestAnimationFrame(drawScope);
    }
    const kick = () => { if (!st.raf && st.kind !== 'video') st.raf = requestAnimationFrame(drawScope); };

    function play() {
      if (st.kind === 'sound') { os.sound.play(st.soundName); st.pulse = 1; kick(); return; }
      if (!hasMedia()) return;
      route();
      if (video.ended) video.currentTime = 0;
      const p = video.play(); if (p?.catch) p.catch(() => { chrome(); });
    }
    function toggle() { if (st.kind === 'sound') { play(); return; } if (!hasMedia()) return; if (video.paused || video.ended) play(); else video.pause(); }
    function stop() { if (!hasMedia()) return; video.pause(); try { video.currentTime = 0; } catch { /* not seekable yet */ } tick(); chrome(); }
    function skip(d) { if (!hasMedia() || !video.duration) return; video.currentTime = Math.max(0, Math.min(video.duration - 0.05, video.currentTime + d)); tick(); }
    function showCard(icon, title, text, buttons = []) {
      card.textContent = ''; card.hidden = false;
      card.append(os.icons.img(icon, 32), h('b', { text: title }), h('span', { text }));
      if (buttons.length) card.append(h('div', { class: 'mp-card-btns' }, buttons));
    }
    const onMedia = (e) => { if (e.currentTarget !== video) return; chrome(); tick(); if (e.type === 'play') kick(); };
    const onTime = (e) => { if (e.currentTarget === video) tick(); };
    const onError = (e) => { if (e.currentTarget !== video) return; const name = fs.basename(st.path || ''); unload(true); st.kind = 'none'; idle(`${name} would not play. The file is there; the decoder disagrees.`); };
    const onDbl = () => { if (win.state === 'maximized') win.restore(); else win.maximize(); };
    const EVENTS = ['play', 'pause', 'ended', 'loadedmetadata', 'canplay'];
    function adopt(v) {
      video = v; for (const ev of EVENTS) v.addEventListener(ev, onMedia); v.addEventListener('timeupdate', onTime); v.addEventListener('error', onError); v.addEventListener('click', toggle); v.addEventListener('dblclick', onDbl);
      v.loop = st.loop; if (v._gain) v._gain.gain.value = st.vol; else v.volume = st.vol;
      stage.prepend(v);
    }
    function unload(broken = false) {
      const v = video; if (!v) return; video = null;
      for (const ev of EVENTS) v.removeEventListener(ev, onMedia); v.removeEventListener('timeupdate', onTime); v.removeEventListener('error', onError); v.removeEventListener('click', toggle); v.removeEventListener('dblclick', onDbl);
      if (broken) { v.pause(); v.remove(); } else park(v);
    }
    function load(path, autoplay = true) {
      let en = null; try { en = fs.stat(path); } catch { en = null; }
      unload(); seek.value = '0'; lcd.textContent = '00:00 / 00:00'; st.pulse = 0;
      if (!en || en.type !== 'file') { st.path = null; st.kind = 'none'; st.sibs = []; idle(`${fs.basename(path)} is not there any more.`); return; }
      st.path = en.path;
      try { st.sibs = fs.list(fs.dirname(en.path)).filter(playable).map((e) => e.path); } catch { st.sibs = []; }
      const m = en.meta || {};
      scope.hidden = true; card.hidden = true;
      if (m.sound) {
        st.kind = 'sound'; st.soundName = m.sound; scope.hidden = false;
        showCard('file-audio', en.name.replace(/\.[^.]+$/, ''), 'A Chadows system sound, synthesized on the spot. Press Play as many times as you like.', []);
        card.classList.add('over'); win.setIcon('file-audio'); chrome(); if (autoplay) play(); else kick(); return;
      }
      if (!m.url || !MEDIA_EXT.includes(en.ext)) { st.kind = 'none'; idle(`${en.name} has nothing in it that Media Player can play.`); return; }
      st.kind = VIDEO.includes(en.ext) ? 'video' : 'audio';
      card.classList.toggle('over', st.kind === 'audio');
      if (st.kind === 'video') { /* the picture is the stage */ }
      else { scope.hidden = false; showCard('file-audio', en.name.replace(/\.[^.]+$/, ''), /\\chadows\\media\\/i.test(en.path) ? 'Music from FortuiTV, the channel on the television behind you.' : 'Audio file', []); kick(); }
      win.setIcon(st.kind === 'video' ? 'file-video' : 'file-audio');
      adopt(acquire(os.assetUrl(m.url), st.kind === 'video' && m.poster ? os.assetUrl(m.poster) : null));
      video.hidden = st.kind !== 'video';
      chrome(); tick();
      if (autoplay) play();
    }
    function idle(text) {
      scope.hidden = true; card.classList.remove('over');
      const p = P[Math.floor(Math.random() * P.length)];
      showCard('media', 'Nothing loaded', text || 'There is exactly one film on this PC and it is on the CD.', [
        fs.isFile(FILM) ? ui.button('Play the Tuity film', () => load(FILM)) : null, ui.button('Open...', () => open()),
        p ? ui.button(`Or read about ${p.name}`, () => os.openProject(p.id)) : null]);
      win.setIcon('media'); chrome();
    }
    function sibling(d) { if (st.sibs.length < 2) return; const i = st.sibs.findIndex((p) => lc(p) === lc(st.path)); load(st.sibs[(i + d + st.sibs.length) % st.sibs.length]); }
    async function open() { const p = await os.dialog.openFile({ title: 'Open', parent: win, dir: st.path ? fs.dirname(st.path) : 'D:\\', filters: FILTERS }); if (p) load(p); }

    const menubar = [
      { label: '&File', items: () => [
        { label: '&Open...', shortcut: 'Ctrl+O', action: open },
        { label: 'Play the &Tuity Film (D:)', disabled: !fs.isFile(FILM), action: () => load(FILM) },
        { label: 'System &Sounds Folder', disabled: !os.apps.has('explorer') || !fs.isDir('C:\\Chadows\\Media'), action: () => os.launch('explorer', { path: 'C:\\Chadows\\Media' }) }, { separator: true },
        { label: 'Show in &Folder', disabled: !st.path || !os.apps.has('explorer'), action: () => os.launch('explorer', { path: st.path }) },
        { label: 'P&roperties', disabled: !st.path, action: () => kit.properties(st.path, win) }, { separator: true }, { label: '&Close', action: () => win.close() }] },
      { label: '&Play', items: () => [
        { label: hasMedia() && !video.paused ? '&Pause' : '&Play', shortcut: 'Space', disabled: st.kind === 'none', action: toggle }, { label: '&Stop', shortcut: 'S', disabled: !hasMedia(), action: stop }, { separator: true },
        { label: '&Back 5 Seconds', shortcut: 'Left', disabled: !hasMedia(), action: () => skip(-5) }, { label: '&Forward 5 Seconds', shortcut: 'Right', disabled: !hasMedia(), action: () => skip(5) },
        { label: 'Pre&vious File', shortcut: 'PgUp', disabled: st.sibs.length < 2, action: () => sibling(-1) }, { label: '&Next File', shortcut: 'PgDn', disabled: st.sibs.length < 2, action: () => sibling(1) }, { separator: true },
        { label: '&Repeat', checked: st.loop, action: () => setLoop(!st.loop) }] },
      { label: '&Help', items: () => [
        { label: '&What is on this PC?', action: () => os.dialog.alert({ title: 'Media Player Help', icon: 'info', parent: win, text: 'D:\\Tuity Film.mp4 is the film. It stars Tuity, the Fortuity pawn.\nC:\\Chadows\\Media has the FortuiTV music and every system sound.\n\nSpace plays and pauses. Left and Right skip five seconds. The volume slider is yours; the master volume belongs to the room.' }) }, { separator: true },
        { label: '&About Media Player', action: () => os.dialog.alert({ title: 'About Media Player', icon: 'media', parent: win, text: `Media Player\nChadows 95\n\nPlays one film very well.\n\nThe other ${P.length} things Chad made are in C:\\Projects and do not need a codec.` }) }] },
    ];
    win = os.wm.create({ title: 'Media Player', icon: 'media', appId: 'media', className: 'mp-window', width: 452, height: 392, minWidth: 320, minHeight: 230, menubar, statusbar: ['', '', ''], content });
    win.load = load; Object.defineProperty(win, 'video', { get: () => video }); Object.defineProperty(win, 'path', { get: () => st.path });
    win.on('key', (e) => {
      const t = e.target; if (t && t.tagName === 'INPUT' && t.type !== 'range') return;
      const k = e.key;
      if (e.ctrlKey && (k === 'o' || k === 'O')) { e.preventDefault(); open(); }
      else if (k === ' ') { e.preventDefault(); toggle(); } else if (k === 's' || k === 'S') { e.preventDefault(); stop(); }
      else if (k === 'ArrowLeft') { e.preventDefault(); skip(-5); } else if (k === 'ArrowRight') { e.preventDefault(); skip(5); }
      else if (k === 'ArrowUp') { e.preventDefault(); setVolume(st.vol + 0.05); volume.value = String(Math.round(st.vol * 100)); } else if (k === 'ArrowDown') { e.preventDefault(); setVolume(st.vol - 0.05); volume.value = String(Math.round(st.vol * 100)); }
      else if (k === 'PageUp') { e.preventDefault(); sibling(-1); } else if (k === 'PageDown') { e.preventDefault(); sibling(1); }
    });
    win.on('close', () => { cancelAnimationFrame(st.raf); st.raf = 0; unload(); });
    const path = args.path || (args.argv && args.argv[0]) || null;
    if (path) load(path); else idle();
    return win;
  }

  os.registerApp({ id: 'media', name: 'Media Player', icon: 'media', exe: 'MPLAYER.EXE', startMenu: 'Programs/Accessories', fileTypes: MEDIA_EXT, launch });
}
