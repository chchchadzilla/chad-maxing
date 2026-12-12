// The TV set: a slim wall-mounted panel on the east wall running FortuiTV (src/tv/fortuitv.js) on a 1280x720
// canvas texture, a standby LED, a power nub under the bezel, and the remote on the coffee table.
//
//   ctx.room.tv = { group, power(on), toggle(), press(key), home(), remote(), state }
//   press keys: left right up down ok back home menu power volup voldown mute
//   bus: 'tv:on' / 'tv:off'      state.tvOn mirrors the power state
//
// Draw-call diet: everything on the set that never moves is baked into ONE vertex-coloured mesh (bracket, hump,
// slab, bezel lips, chin, cord cover); the remote is one mesh; the power pod is one mesh plus its button. Only the
// big silhouettes cast shadows. The spark burst and the wall spill are hidden unless they are showing.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createFortuiTV } from '../tv/fortuitv.js';

const CW = 1280, CH = 720;
const FILM = './assets/video/tuity-film.mp4';
const POSTER = './assets/video/tuity-poster.jpg';
const SFX_NAMES = ['back', 'cable', 'door', 'hit', 'launch', 'miss', 'perfect', 'ping', 'repair', 'select', 'tick', 'tumbler', 'unlock'];
const MUSIC = { highway: './assets/tv/music_highway.ogg', control: './assets/tv/music_control.ogg', uplink: './assets/tv/music_uplink.ogg' };
const MUSIC_VOL = { highway: 0.42, control: 0.36, uplink: 0.4 };
const FILM_GAIN = 0.6;
const FACING_P = 0.5;       // scroll progress from which the camera faces the set (the station starts earlier, at the couch)
const TINTS = [[1, 1, 1], [1.0, 0.93, 0.82], [1.08, 1.05, 1.1]];   // Standard / Warm / Vivid
const KEYMAP = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'ok', Backspace: 'back', Escape: 'back',
  h: 'home', H: 'home', p: 'power', P: 'power', m: 'mute', M: 'mute', l: 'menu', L: 'menu', '+': 'volup', '=': 'volup', '-': 'voldown',
};

export async function build(ctx) {
  const { THREE, T, L, engine, interact, scroll, audio, bus, state, ui, gsap } = ctx;
  const TV = L.TV;
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: './styles/tv.css' }));

  // ---------------------------------------------------------------------------------------------
  // The set. Built in a local frame where the screen faces +z and +x is the viewer's right; the
  // group is then turned to face -x. The wall is at local z = -0.045.
  // ---------------------------------------------------------------------------------------------
  const g = T.group('tv');
  g.position.set(TV.x, TV.y, TV.z);
  g.rotation.y = -Math.PI / 2;
  const WALL_Z = -(L.ROOM.x1 - TV.x) + 0.002;

  const C_BODY = '#1f1c1b', C_BEZEL = '#2b2726';
  const mPaint = T.toon('#ffffff', { vertexColors: true });   // shared by the baked set, the pod and the remote
  const paint = new THREE.Color();
  /**
   * Bake [mesh, colour] parts (positioned in one common frame) into a single vertex-coloured mesh. The source
   * geometries are disposed. Ink lines come from depth/normal discontinuities in screen space, so they survive.
   */
  function bake(parts, name) {
    const geos = [];
    for (const [mesh, colour] of parts) {
      mesh.updateMatrix();
      const src = mesh.geometry;
      const geo = (src.index ? src.toNonIndexed() : src.clone()).applyMatrix4(mesh.matrix);
      paint.set(colour);
      const n = geo.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = paint.r; col[i * 3 + 1] = paint.g; col[i * 3 + 2] = paint.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.clearGroups();
      geos.push(geo);
      src.dispose();
    }
    const merged = mergeGeometries(geos, false);
    for (const geo of geos) geo.dispose();
    const out = new THREE.Mesh(merged, mPaint);
    out.name = name;
    return out;
  }

  const bx = (TV.w - TV.screenW) / 2, by = (TV.h - TV.screenH) / 2, LIP = 0.01, FRONT = 0.018;
  const lipY = by + 0.003, lipX = bx + 0.003, lipZ = FRONT + LIP / 2 - 0.002;
  const CHIN_Y = -TV.h / 2 - 0.016, CHIN_Z = 0.006;
  const cordLen = Math.max(0.1, (TV.y - TV.h / 2) - L.CREDENZA.h - 0.01);
  const body = bake([
    // wall bracket + rear electronics hump (gives the panel a real side silhouette from the doorway)
    [T.at(T.box(0.62, 0.42, 0.012, null), 0, 0.02, WALL_Z + 0.006), T.PAL.steelDark],
    [T.at(T.box(0.05, 0.6, 0.016, null), -0.2, 0.02, WALL_Z + 0.014), T.PAL.steelDark],
    [T.at(T.box(0.05, 0.6, 0.016, null), 0.2, 0.02, WALL_Z + 0.014), T.PAL.steelDark],
    [T.at(T.box(1.46, 0.74, 0.03, null, 0.012), 0, -0.04, -0.02), C_BODY],
    // the slab
    [T.at(T.box(TV.w, TV.h, 0.024, null, 0.009), 0, 0, 0.006), C_BODY],
    // raised bezel lip around the glass: four bars so the ink pass finds a crease at the screen edge
    [T.at(T.box(TV.w, lipY, LIP, null, 0.004), 0, TV.h / 2 - lipY / 2, lipZ), C_BEZEL],
    [T.at(T.box(TV.w, lipY, LIP, null, 0.004), 0, -TV.h / 2 + lipY / 2, lipZ), C_BEZEL],
    [T.at(T.box(lipX, TV.h, LIP, null, 0.004), -TV.w / 2 + lipX / 2, 0, lipZ), C_BEZEL],
    [T.at(T.box(lipX, TV.h, LIP, null, 0.004), TV.w / 2 - lipX / 2, 0, lipZ), C_BEZEL],
    // chin tab (carries the brand print + standby LED)
    [T.at(T.box(0.3, 0.05, 0.022, null, 0.008), 0, CHIN_Y, CHIN_Z), C_BODY],
    // cord cover running down the wall to the credenza, with a grommet
    [T.at(T.box(0.06, cordLen, 0.016, null, 0.006), 0, -TV.h / 2 - cordLen / 2 + 0.02, WALL_Z + 0.008), T.PAL.trim],
    [T.at(T.cyl(0.045, 0.045, 0.012, null, 20), 0, -TV.h / 2 - cordLen + 0.03, WALL_Z + 0.008, Math.PI / 2), T.PAL.trim],
  ], 'tv-body');
  g.add(body);

  const brand = T.plane(0.2, 0.026, T.flat('#ffffff', { map: T.cardTex({ w: 512, h: 64, bg: C_BODY, color: T.PAL.gold, font: 'Archivo', size: 34, text: 'F O R T U I T V', key: 'tv:brand' }) }));
  g.add(T.at(brand, -0.03, CHIN_Y + 0.002, CHIN_Z + 0.0116));
  const ledMat = T.glow('#ff3b30', 2.4);
  const led = T.at(T.cyl(0.0075, 0.0075, 0.006, ledMat, 16), 0.118, CHIN_Y + 0.002, CHIN_Z + 0.012, Math.PI / 2);
  g.add(led);

  // power nub under the right corner
  const pod = T.group('tv-power');
  pod.position.set(TV.w / 2 - 0.2, -TV.h / 2 - 0.022, 0.004);
  const podShell = bake([
    [T.box(0.2, 0.064, 0.024, null, 0.012), C_BODY],
    [T.at(T.box(0.07, 0.008, 0.004, null, 0.002), -0.035, 0.012, 0.013), C_BEZEL],
    [T.at(T.box(0.07, 0.008, 0.004, null, 0.002), -0.035, -0.006, 0.013), C_BEZEL],
  ], 'tv-power-shell');
  pod.add(podShell);
  const btn = T.group('tv-power-btn');
  const btnCap = T.at(T.cyl(0.021, 0.023, 0.012, T.toon('#4a4543'), 24), 0, 0, 0, Math.PI / 2);
  btn.add(btnCap);
  const glyph = T.plane(0.03, 0.03, T.flat('#ffffff', { transparent: true, map: T.canvasTex(96, 96, (c) => {
    c.strokeStyle = '#f6eedc'; c.lineWidth = 9; c.lineCap = 'round';
    c.beginPath(); c.arc(48, 52, 26, -Math.PI / 2 + 0.6, -Math.PI / 2 - 0.6 + Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(48, 16); c.lineTo(48, 46); c.stroke();
  }, { key: 'tv:power-glyph' }) }));
  btn.add(T.at(glyph, 0, 0, 0.0066));
  btn.position.set(0.05, 0, 0.013);
  pod.add(btn);
  g.add(pod);

  // a sticky note hanging off the bottom bezel, because nobody can ever find it
  const note = T.group('tv-note');
  const noteMat = T.toon('#ffffff', { map: T.cardTex({ w: 256, h: 256, bg: T.PAL.sticky, size: 46, lines: ['remote is on', 'the coffee', 'table. — C'], key: 'tv:note' }), side: THREE.DoubleSide });
  const noteGeo = new THREE.PlaneGeometry(0.15, 0.15, 1, 6);
  {
    // the bottom edge curls away from the wall a little
    const pos = noteGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const k = Math.max(0, -pos.getY(i) / 0.075); pos.setZ(i, k * k * 0.022); }
    noteGeo.computeVertexNormals();
  }
  const noteCard = new THREE.Mesh(noteGeo, noteMat);
  noteCard.position.y = -0.075;                      // hinge at the top (the sticky strip)
  note.add(noteCard);
  note.position.set(-0.7, -TV.h / 2 + 0.019, 0.0285);
  note.rotation.z = 0.07;
  g.add(note);

  T.shadows(g);
  // only the big silhouette throws a shadow on the wall; the small parts sit inside it
  for (const m of [brand, led, podShell, btnCap, glyph]) m.castShadow = false;

  // --- the picture ---------------------------------------------------------------------------
  const canvas = document.createElement('canvas');
  canvas.width = CW; canvas.height = CH;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = engine.renderer.capabilities.getMaxAnisotropy();
  const screenMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  screenMat.color.setRGB(0, 0, 0);
  const screen = T.at(T.plane(TV.screenW, TV.screenH, screenMat), 0, 0, FRONT + 0.0012);
  screen.name = 'tv-screen';
  // glass sheen: strong when the set is dark, faint when lit
  const glintMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.95, map: T.canvasTex(512, 288, (c, w, h) => {
    c.fillStyle = '#10141c'; c.fillRect(0, 0, w, h);
    const gr = c.createLinearGradient(0, 0, w * 0.8, h);
    gr.addColorStop(0, 'rgba(170,196,235,0.34)'); gr.addColorStop(0.4, 'rgba(150,176,220,0.08)'); gr.addColorStop(1, 'rgba(150,176,220,0)');
    c.fillStyle = gr; c.fillRect(0, 0, w, h);
    c.save(); c.transform(1, 0, -0.62, 1, 0, 0);
    c.fillStyle = 'rgba(255,255,255,0.13)'; c.fillRect(w * 0.52, 0, 64, h);
    c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(w * 0.52 + 92, 0, 20, h);
    c.restore();
  }, { key: 'tv:glint' }) });
  const glint = T.at(T.plane(TV.screenW, TV.screenH, glintMat), 0, 0, FRONT + 0.0022);
  // light spill on the wall behind the set
  const spillMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0, blending: THREE.AdditiveBlending, map: T.puffTex('rgba(190,208,255,0.9)', { size: 256, key: 'tv:spill' }) });
  const spill = T.at(T.plane(3.5, 2.3, spillMat), 0, 0, WALL_Z + 0.001);
  // storyboard "ta-da" dashes that pop out around the set when it wakes
  const sparks = T.group('tv-sparks');
  const sparkMat = T.flat(T.PAL.ink, { transparent: true, opacity: 0, depthWrite: false });
  const SPARKS = 16;
  for (let i = 0; i < SPARKS; i++) {
    const a = (i / SPARKS) * Math.PI * 2 + 0.2;
    if (Math.abs(Math.sin(a)) > 0.93 && Math.sin(a) < 0) continue;       // leave the cord alone
    const d = T.plane(0.09 + (i % 3) * 0.035, 0.016, sparkMat);
    d.userData.a = a; d.rotation.z = a;
    sparks.add(d);
  }
  sparks.position.z = WALL_Z + 0.002;
  sparks.visible = false; spill.visible = false;
  const fx = T.noOutline(T.group('tv-fx', screen, glint, spill, sparks));
  fx.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
  g.add(fx);
  ctx.scene.add(g);

  // --- the remote, on the coffee table -----------------------------------------------------------
  const RS = 1.3;
  const remote = T.group('tv-remote');
  {
    const KEY = '#5a5552';
    const parts = [
      [T.box(0.056, 0.02, 0.2, null, 0.009), '#2d2a29'],
      [T.at(T.box(0.05, 0.004, 0.19, null, 0.002), 0, 0.0105, 0), '#3a3635'],
      [T.at(T.cyl(0.0215, 0.0215, 0.005, null, 24), 0, 0.0135, -0.034), KEY],             // d-pad ring
      [T.at(T.cyl(0.0105, 0.0115, 0.008, null, 20), 0, 0.016, -0.034), T.PAL.gold],       // OK
      [T.at(T.cyl(0.007, 0.0075, 0.006, null, 16), -0.016, 0.014, -0.078), T.PAL.red],    // power
      [T.at(T.cyl(0.0055, 0.006, 0.005, null, 14), 0.016, 0.014, -0.078), KEY],           // mute
      [T.at(T.box(0.013, 0.006, 0.036, null, 0.003), -0.012, 0.0135, 0.04), KEY],         // volume rocker
      [T.at(T.box(0.013, 0.006, 0.036, null, 0.003), 0.012, 0.0135, 0.04), KEY],          // channel rocker
      [T.at(T.box(0.022, 0.003, 0.008, null, 0.001), 0, 0.0125, 0.082), T.PAL.gold],      // brand chip
      [T.at(T.box(0.03, 0.012, 0.006, null, 0.002), 0, 0.001, -0.1), '#5b1512'],          // IR window
    ];
    for (const x of [-0.015, 0, 0.015]) parts.push([T.at(T.cyl(0.0058, 0.0062, 0.005, null, 14), x, 0.014, 0.004), KEY]);
    remote.add(bake(parts, 'tv-remote-body'));
  }
  const remoteY = L.COFFEE_TABLE.h + 0.0105 * RS;
  remote.scale.setScalar(RS);
  remote.position.set(L.COFFEE_TABLE.x, remoteY, L.COFFEE_TABLE.z);
  remote.rotation.y = -Math.PI / 2 + 0.38;      // nose roughly at the TV, parked a little crooked
  T.shadows(remote);
  ctx.scene.add(remote);

  // ---------------------------------------------------------------------------------------------
  // Film + audio plumbing
  // ---------------------------------------------------------------------------------------------
  const video = document.createElement('video');
  video.loop = true; video.muted = true; video.playsInline = true; video.preload = 'none';
  video.setAttribute('playsinline', '');
  const poster = new Image();
  let srcSet = false, frameReady = false, filmPaused = false, lastVideoT = -1;
  let gain = null, soundOn = false, soundBlocked = false, muteTimer = 0;
  const hasRVFC = typeof video.requestVideoFrameCallback === 'function';
  const onFrame = () => { frameReady = true; video.requestVideoFrameCallback(onFrame); };
  if (hasRVFC) video.requestVideoFrameCallback(onFrame);

  function ensureFilm() {
    if (srcSet) return;
    srcSet = true;
    poster.onload = () => { launcher.dirty = true; };
    poster.src = POSTER;
    video.preload = 'auto';
    video.src = FILM;
  }
  function playFilm() {
    const pr = video.play();
    if (pr && pr.catch) pr.catch(() => {
      // autoplay with sound refused: fall back to the silent film and stop asking until the visitor has made a gesture
      if (!video.muted) { video.muted = true; soundOn = false; soundBlocked = true; const p2 = video.play(); if (p2 && p2.catch) p2.catch(() => {}); }
    });
  }
  /** Without a WebAudio route the film cannot ride the master bus, so mirror the master volume and mute by hand. */
  function plainVolume() { if (!gain) video.volume = audio.muted ? 0 : Math.min(1, FILM_GAIN * audio.volume); }
  bus.on('volume', plainVolume);
  function setFilmSound(v) {
    if (v && soundBlocked) v = false;
    if (v === soundOn) return;
    soundOn = v;
    clearTimeout(muteTimer);
    if (v) {
      if (!gain) gain = audio.attachMedia(video, 0);
      video.muted = false;
      if (gain && audio.ctx) { gain.gain.cancelScheduledValues(audio.ctx.currentTime); gain.gain.setTargetAtTime(FILM_GAIN, audio.ctx.currentTime, 0.12); }
      else plainVolume();
      if (video.paused && !filmPaused) playFilm();
    } else {
      if (gain && audio.ctx) { gain.gain.cancelScheduledValues(audio.ctx.currentTime); gain.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.1); }
      muteTimer = setTimeout(() => { if (!soundOn) video.muted = true; }, gain ? 420 : 0);
    }
  }

  const sfxUrl = {};
  for (const n of SFX_NAMES) sfxUrl[n] = `./assets/tv/sfx_${n}.ogg`;
  let musicWant = null, musicCur = null, musicHandle = null, musicToken = 0, musicT0 = -1, musicC0 = 0, musicLag = 0;
  /**
   * Seconds of the current music loop the visitor has HEARD so far (-1 when silent). Runs on the frame clock so
   * the Highway scrolls smoothly, minus the output latency, and is re-anchored to the audio clock if the two
   * ever drift more than a twentieth of a second apart (a suspended context, a sleeping laptop).
   */
  function musicClock() {
    if (musicT0 < 0) return -1;
    const now = performance.now() / 1000;
    const ac = audio.ctx;
    if (ac) { const err = (now - musicT0) - (ac.currentTime - musicC0); if (err > 0.05 || err < -0.05) musicT0 += err; }
    const tm = now - musicT0 - musicLag;
    return tm > 0 ? tm : 0;
  }
  function stopMusic() {
    const h = musicHandle; musicHandle = null; musicT0 = -1;
    if (!h) return;
    try { h.gain.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.08); } catch { /* context gone */ }
    setTimeout(() => h.stop(), 360);
  }
  function syncMusic() {
    const want = on && state.station === 'tv' ? musicWant : null;
    if (want === musicCur) return;
    musicCur = want;
    const token = ++musicToken;
    stopMusic();
    if (!want) return;
    audio.sample(MUSIC[want], { volume: MUSIC_VOL[want], loop: true }).then((h) => {
      if (!h) { if (token === musicToken) musicCur = null; return; }     // audio still locked: try again later
      if (token !== musicToken) { h.stop(); return; }
      musicHandle = h; musicT0 = performance.now() / 1000;
      const ac = audio.ctx;
      musicC0 = ac ? ac.currentTime : 0;
      musicLag = ac ? Math.min(0.25, Math.max(0, Number(ac.outputLatency) || Number(ac.baseLatency) || 0)) : 0;
    });
  }
  bus.on('audio:unlocked', () => { soundBlocked = false; if (on) syncMusic(); });

  let tint = TINTS[0], brightness = 1;
  const env = {
    canvas, video, poster,
    PROJECTS: ctx.PROJECTS, CATEGORIES: ctx.CATEGORIES, byId: ctx.byId,
    audio,
    sfx(name, vol = 0.7) { const u = sfxUrl[name]; if (u && on) audio.sample(u, { volume: vol }); },
    music(name) { musicWant = name; syncMusic(); },
    musicClock,
    film: {
      get paused() { return filmPaused || video.paused; },
      get time() { return video.currentTime || 0; },
      get duration() { return video.duration || 60; },
      restart() { filmPaused = false; try { video.currentTime = 0; } catch { /* not seekable yet */ } if (video.paused) playFilm(); },
      seek(d) { try { video.currentTime = Math.min(Math.max(0, video.currentTime + d), (video.duration || 60) - 0.5); } catch { /* not seekable yet */ } },
      toggle() { filmPaused = !filmPaused; if (filmPaused) video.pause(); else playFilm(); },
      resume() { filmPaused = false; },
    },
    showProject: (id) => ui.showProject(id),
    goDesk: () => scroll.goTo('desk'),
    power: (v) => power(v, true),
    applyPicture(b, mode) { brightness = b; tint = TINTS[mode] || TINTS[0]; applyLit(); },
    atStation: () => state.station === 'tv',
    pcOn: () => !!state.pcOn,
  };
  const launcher = createFortuiTV(env);

  // ---------------------------------------------------------------------------------------------
  // Power + story
  // ---------------------------------------------------------------------------------------------
  let on = false, lit = 0, intent = null, passUsed = false, ledBlink = 0, sfxWarm = false;
  const sparkAnim = { k: 0 };

  function applyLit() {
    const b = brightness * lit;
    screenMat.color.setRGB(tint[0] * b, tint[1] * b, tint[2] * b);
    glintMat.opacity = 0.95 - lit * 0.83;
    spillMat.opacity = lit * 0.2;
    spill.visible = lit > 0;
  }
  function paintLed() {
    if (on) T.setGlow(ledMat, ledBlink > 0 ? '#ffffff' : '#ffd98a', ledBlink > 0 ? 2.6 : 0.85);
    else T.setGlow(ledMat, '#ff3b30', 2.4);
  }
  function drawSparks() {
    const k = sparkAnim.k;
    sparks.visible = k > 0;
    sparkMat.opacity = k <= 0 ? 0 : Math.min(1, k * 5) * Math.min(1, (1 - k) * 2.2) * 0.9;
    for (const d of sparks.children) {
      const a = d.userData.a, out = 1 - Math.pow(1 - Math.min(1, k * 2.4), 3);
      const rx = TV.w / 2 + 0.1 + out * 0.1, ry = TV.h / 2 + 0.1 + out * 0.1;
      d.position.set(Math.cos(a) * rx * 1.02, Math.sin(a) * ry * 1.06, 0);
      d.scale.x = 0.25 + out * 0.75;
    }
  }
  drawSparks();

  function armPass() {
    if (on && !passUsed && state.station === 'tv') { passUsed = true; launcher.armFilmPass(); }
  }

  /** Power the set. `user` marks an explicit choice by the visitor (it then outranks the scroll story). */
  function power(v, user = false) {
    v = !!v;
    if (user) intent = v ? 'on' : 'off';
    if (v === on) return on;
    on = v; state.tvOn = v;
    handle.spec.label = v ? '' : 'FortuiTV';
    gsap.killTweensOf(g.scale);
    if (v) {
      ensureFilm();
      if (!sfxWarm && audio.unlocked) { sfxWarm = true; for (const n of SFX_NAMES) audio.load(sfxUrl[n]); }
      filmPaused = false;
      try { if (video.readyState > 0) video.currentTime = 0; } catch { /* not seekable yet */ }
      passUsed = false; acc = 1; pending = true; viewT = 0;
      launcher.boot();
      armPass();
      audio.sfx('tvon');
      gsap.fromTo(g.scale, { x: 0.985, y: 0.985 }, { x: 1, y: 1, duration: 0.9, ease: 'elastic.out(1.1, 0.45)' });
      gsap.killTweensOf(sparkAnim);
      gsap.fromTo(sparkAnim, { k: 0 }, { k: 1, duration: 1.5, ease: 'none', onUpdate: drawSparks, onComplete: () => { sparkAnim.k = 0; drawSparks(); } });
    } else {
      launcher.shutdown();
      setFilmSound(false);
      video.pause();
      syncMusic();
      audio.sfx('switch');
      gsap.fromTo(g.scale, { x: 1.008, y: 0.985 }, { x: 1, y: 1, duration: 0.5, ease: 'back.out(3)' });
    }
    paintLed();
    bus.emit(v ? 'tv:on' : 'tv:off');
    return on;
  }

  function walkAway() {
    if (!on) return;
    if (intent === 'on') launcher.screensaver();   // the visitor wants it on: leave the silent film running
    else power(false);
  }
  // Scroll story: the set is "in the story" while TV_ON <= p < TV_OFF. Both beats resolve from where the visitor
  // ended up, not from the direction of travel, so a scrollbar drag, the Home/End keys or a deep link that crosses
  // both beats in one frame cannot leave the set playing to an empty room. A set the visitor switched off by hand
  // stays off; one they switched on by hand keeps the silent film running when they walk away.
  function story() {
    const p = scroll.p;
    if (p >= L.P.TV_ON && p < L.P.TV_OFF) { if (intent !== 'off') power(true); } else walkAway();
  }
  scroll.cross(L.P.TV_ON, story);
  scroll.cross(L.P.TV_OFF, story);
  bus.on('station', (id) => { if (id === 'tv' && on) launcher.wake(); armPass(); syncMusic(); });

  function press(key) {
    if (key === 'power') { pokePower(); power(!on, true); return true; }
    if (!on) return false;
    ledBlink = 0.09; paintLed();
    return launcher.press(key);
  }

  // ---------------------------------------------------------------------------------------------
  // Interaction: screen, power nub, remote prop, keyboard, on-screen remote
  // ---------------------------------------------------------------------------------------------
  let hovering = false, ptrDirty = false;
  const ndc = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const screenX = TV.x - (FRONT + 0.0012);   // world x of the glass
  bus.on('pointer', (x, y) => { ndc.set(x * 2 - 1, -(y * 2 - 1)); ptrDirty = true; });

  const handle = interact.add(screen, {
    id: 'tv-screen', label: 'FortuiTV', hint: 'Click to turn it on', highlight: false,
    onHover(over) { hovering = over; ptrDirty = over; },
    onClick(e) {
      if (!on) { power(true, true); return; }
      ledBlink = 0.09; paintLed();
      if (e.uv) launcher.pointer(e.uv.x * CW, (1 - e.uv.y) * CH, true);
      else launcher.press('ok');
    },
  });

  function pokePower() {
    gsap.killTweensOf(btn.position); gsap.killTweensOf(pod.scale);
    gsap.fromTo(btn.position, { z: 0.007 }, { z: 0.013, duration: 0.45, ease: 'elastic.out(1.2, 0.35)' });
    gsap.fromTo(pod.scale, { x: 1.06, y: 0.88 }, { x: 1, y: 1, duration: 0.5, ease: 'elastic.out(1, 0.4)' });
    audio.sfx('click');
  }
  interact.add(pod, {
    id: 'tv-power', label: 'Power', hint: () => (on ? 'Click to turn the TV off' : 'Click to turn the TV on'),
    onClick() { pokePower(); power(!on, true); },
  });

  let hopTl = null;
  function hopRemote() {
    if (hopTl) hopTl.kill();
    remote.position.y = remoteY; remote.rotation.z = 0; remote.scale.setScalar(RS);
    hopTl = gsap.timeline()
      .to(remote.position, { y: remoteY + 0.2, duration: 0.24, ease: 'power2.out' }, 0)
      .to(remote.rotation, { z: Math.PI * 2, duration: 0.46, ease: 'power1.inOut' }, 0)
      .to(remote.position, { y: remoteY, duration: 0.22, ease: 'power2.in' }, 0.24)
      .to(remote.scale, { x: RS * 1.16, y: RS * 0.62, z: RS * 1.1, duration: 0.06 }, 0.46)
      .to(remote.scale, { x: RS, y: RS, z: RS, duration: 0.55, ease: 'elastic.out(1.1, 0.4)' }, 0.52)
      .call(() => { remote.rotation.z = 0; audio.sfx('thunk'); }, null, 0.46);
    audio.sfx('pop');
  }
  interact.add(remote, {
    id: 'tv-remote', label: 'The remote', hint: 'Click to pick it up',
    onClick() { hopRemote(); openRemote(); },
  });

  let noteTl = null, noteReads = 0;
  const NOTE_LINES = ['“Remote is on the coffee table.” It always is.', 'Still on the coffee table.', 'Yes. The coffee table. Behind you.'];
  interact.add(note, {
    id: 'tv-note', label: 'Sticky note', hint: 'Click to read it',
    onClick() {
      if (noteTl) noteTl.kill();
      note.rotation.x = 0;
      noteTl = gsap.timeline()
        .to(note.rotation, { x: -0.75, duration: 0.14, ease: 'power2.out' })
        .to(note.rotation, { x: 0, duration: 1.1, ease: 'elastic.out(1.2, 0.28)' });
      audio.sfx('paper');
      ui.toast(NOTE_LINES[noteReads++ % NOTE_LINES.length]);
    },
  });

  // on-screen remote
  const h = ui.h;
  let panel = null;
  const chip = h('button', { class: 'chip tv-remote-chip', 'data-ui': true, type: 'button', title: 'Open the TV remote', onclick: (e) => { audio.sfx('pop'); openRemote(); if (e.detail) e.currentTarget.blur(); } }, h('i'), 'Remote');
  // What the launcher is showing, as real text: read out by screen readers everywhere, and shown above the set on
  // narrow screens, where a 1280x720 interface on a 370px-wide TV is a picture of text rather than text.
  const sayKicker = h('b'), sayLine = h('span');
  const readout = h('div', { class: 'tv-readout', role: 'status', 'aria-live': 'polite' }, sayKicker, sayLine);
  document.getElementById('hud')?.append(chip, readout);
  env.readout = (kicker, line, quiet) => {
    readout.setAttribute('aria-live', quiet ? 'off' : 'polite');
    if (sayKicker.textContent !== kicker) sayKicker.textContent = kicker;
    if (sayLine.textContent !== line) sayLine.textContent = line;
    readout.classList.toggle('has-text', !!(kicker || line));
  };
  // Both appear once the camera has turned to the set (the station itself starts while it still faces the couch).
  let chipOn = false, readoutOn = false;
  function syncChip() {
    const facing = state.station === 'tv' && state.p > FACING_P;
    const c = facing && !panel, r = facing && on;
    if (c !== chipOn) { chipOn = c; chip.classList.toggle('on', c); }
    if (r !== readoutOn) { readoutOn = r; readout.classList.toggle('on', r); }
  }
  bus.on('station', syncChip); bus.on('p', syncChip); bus.on('tv:on', syncChip); bus.on('tv:off', syncChip);

  function openRemote() {
    if (panel) {
      panel.el.classList.remove('tv-nudge'); void panel.el.offsetWidth; panel.el.classList.add('tv-nudge');
      return;
    }
    const key = (k, cls, label, aria) => h('button', {
      class: `rm ${cls}`, type: 'button', 'data-key': k, 'aria-label': aria || label,
      onclick: (e) => {
        audio.sfx('click');
        const used = press(k);
        if (!on && k !== 'power') nudgePower();                  // the set is off: point at the one button that helps
        else if (!used && on) launcher.sfx('miss', 0.3);          // nothing in that direction
        if (e.detail) e.currentTarget.blur();
      },
    }, label ? h('span', { text: label }) : h('i'));
    const body = h('div', { class: 'tv-remote' },
      h('div', { class: 'rm-row rm-top' }, key('power', 'rm-power', '', 'Power'), h('em', { class: 'rm-ir' }), key('mute', 'rm-small', 'Mute')),
      h('div', { class: 'rm-pad' },
        key('up', 'rm-dir rm-up', '', 'Up'), key('left', 'rm-dir rm-left', '', 'Left'),
        key('ok', 'rm-ok', 'OK'), key('right', 'rm-dir rm-right', '', 'Right'), key('down', 'rm-dir rm-down', '', 'Down')),
      h('div', { class: 'rm-row' }, key('back', 'rm-small', 'Back'), key('home', 'rm-small', 'Home'), key('menu', 'rm-small', 'Menu')),
      h('div', { class: 'rm-row rm-vol' }, key('voldown', 'rm-small', 'Vol −', 'Volume down'), key('volup', 'rm-small', 'Vol +', 'Volume up')),
      h('p', { class: 'rm-note', text: 'Keys work too: arrows, Enter and Backspace.' }));
    panel = ui.panel({ id: 'remote', title: 'FortuiTV remote', content: body, className: 'tv-remote-panel', station: 'tv', onClose: () => { panel = null; syncChip(); } });
    panel.el.classList.toggle('tv-is-on', on);
    syncChip();
  }
  function nudgePower() {
    const b = panel?.el.querySelector('.rm-power');
    if (!b) return;
    b.classList.remove('rm-poke'); void b.offsetWidth; b.classList.add('rm-poke');
  }
  bus.on('tv:on', () => panel?.el.classList.add('tv-is-on'));
  bus.on('tv:off', () => panel?.el.classList.remove('tv-is-on'));

  // Keyboard. Only at the TV station, never under a dossier or while the OS owns the keys. A key the launcher used
  // is consumed (so the arrows do not also scroll the page); one it has no use for (up / down on the Home dock,
  // any arrow while the set is off) is left alone so a keyboard-only visitor can always walk on.
  const kbFocused = (el) => { try { return el.matches(':focus-visible'); } catch { return true; } };
  addEventListener('keydown', (e) => {
    if (state.station !== 'tv' || ui.modalOpen || document.body.classList.contains('os-active')) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const el = e.target;
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
    const k = KEYMAP[e.key];
    if (!k) return;
    // A button reached with the keyboard keeps Enter for itself. One that merely kept focus after a mouse click
    // (a station dot, the Remote chip) must not swallow the TV's OK.
    if (k === 'ok' && el && /^(BUTTON|A)$/.test(el.tagName) && kbFocused(el)) return;
    const arrow = k === 'left' || k === 'right' || k === 'up' || k === 'down';
    if (e.repeat && !arrow && k !== 'volup' && k !== 'voldown') { if (on) e.preventDefault(); return; }   // a held Enter / P is one press
    if (!on) {
      if (k === 'power' || k === 'ok') { e.preventDefault(); if (k === 'power') pokePower(); power(true, true); }
      return;
    }
    if (press(k)) e.preventDefault();
  });

  // ---------------------------------------------------------------------------------------------
  // Frame loop: nothing while off; redraw only when a video frame lands or the UI animates
  // ---------------------------------------------------------------------------------------------
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4();
  const bounds = new THREE.Box3(
    new THREE.Vector3(TV.x - 0.1, TV.y - TV.h / 2, TV.z - TV.w / 2),
    new THREE.Vector3(TV.x + 0.02, TV.y + TV.h / 2, TV.z + TV.w / 2));
  let inView = true, viewT = 0, acc = 1, pending = true;

  engine.onUpdate((dt) => {
    const target = on ? 1 : 0;
    if (lit !== target) {
      lit = target ? Math.min(1, lit + dt / 0.55) : Math.max(0, lit - dt / 0.28);
      applyLit();
    }
    if (!on) return;
    if (ledBlink > 0) { ledBlink -= dt; if (ledBlink <= 0) paintLed(); }

    viewT -= dt;
    if (viewT <= 0) {
      viewT = 0.25;
      pm.multiplyMatrices(engine.camera.projectionMatrix, engine.camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(pm);
      inView = frustum.intersectsBox(bounds);
    }

    if (hovering && ptrDirty) {
      ptrDirty = false;
      ray.setFromCamera(ndc, engine.camera);
      const o = ray.ray.origin, d = ray.ray.direction;
      if (d.x > 1e-4) {
        const t = (screenX - o.x) / d.x;
        const u = (o.z + d.z * t - (TV.z - TV.screenW / 2)) / TV.screenW, v = (TV.y + TV.screenH / 2 - (o.y + d.y * t)) / TV.screenH;
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1) launcher.pointer(u * CW, v * CH, false);
      }
    }

    const anim = launcher.update(dt);
    if (!on) return;                       // a sleep timer may have just switched it off

    // the film only decodes while a screen that shows it is in view
    const wantFilm = inView && launcher.needsFilm && !filmPaused;
    if (wantFilm && video.paused) playFilm();
    else if (!wantFilm && !video.paused) video.pause();
    setFilmSound(state.station === 'tv' && launcher.wantsFilmSound());

    if (!hasRVFC && !video.paused && video.currentTime !== lastVideoT) { lastVideoT = video.currentTime; frameReady = true; }
    acc += dt;
    if (anim) pending = true;
    if (!inView) return;
    const cap = state.station === 'tv' ? 1 / 30 : 1 / 15;
    if ((pending || (frameReady && launcher.needsFilm)) && acc >= cap - 0.004) {
      acc = 0; frameReady = false; pending = false;
      launcher.draw();
      tex.needsUpdate = true;
    }
  });

  // ---------------------------------------------------------------------------------------------
  // Lean in. The rail parks the camera on the couch 6.3 m from the screen, where a 1280x720 launcher is too
  // small to read. Once the set is on and the visitor has settled, the camera eases forward along the couch->TV
  // line until the screen fills most of the view; turning the set off eases it back, and scrolling on releases it
  // in step with the scroll (so it reverses exactly). The offset is added after core/scroll.js has posed the
  // camera and never touches fov. While leaned it also takes most of the pointer parallax back out of the camera,
  // so the dock does not swim away from a mouse that is trying to click it. `?tvlean=0` (or api.lean = 0)
  // disables all of it.
  // ---------------------------------------------------------------------------------------------
  const lean = { amount: 1, g: 0, settle: 0, engaged: false, k: 0 };
  {
    const qsLean = ctx.qs?.get?.('tvlean');
    if (qsLean != null && qsLean !== '') lean.amount = Math.min(1, Math.max(0, Number(qsLean) || 0));
    if (ctx.qs?.has?.('cam')) lean.amount = 0;
  }
  const st = (L.STATIONS || []).find((s) => s.id === 'tv');
  const RAIL = L.RAIL || [];
  let ia = -1;
  if (st) for (let i = 0; i < RAIL.length; i++) if (RAIL[i].p <= st.p) ia = i;
  const kA = RAIL[ia], kB = RAIL[ia + 1], kPrev = RAIL[ia - 1], kNext = RAIL[ia + 2];
  const leanOK = !!(kA && kB && kA.hold && kB.hold && kA.pos.every((v, i) => Math.abs(v - kB.pos[i]) < 1e-6));
  const seat = new THREE.Vector3(), leanDir = new THREE.Vector3(), leanOff = new THREE.Vector3();
  const steadyE = new THREE.Euler(0, 0, 0, 'YXZ'), steadyQ = new THREE.Quaternion();
  const rig = scroll.rig;
  const STEADY = 0.82;                                  // share of the pointer parallax removed at full lean
  let seatDist = 0;
  if (leanOK) {
    seat.fromArray(kA.pos);
    leanDir.set(screenX, TV.y, TV.z).sub(seat);
    seatDist = leanDir.length(); leanDir.normalize();
  }
  // Share of the viewport width the screen fills when leaned: 64% on a desktop (room for the remote panel beside
  // it), the whole width on a phone or an upright tablet. LEAN_H caps it on short, wide windows.
  const FILL_WIDE = 0.64, FILL_TALL = 0.94, LEAN_H = 0.8, LEAN_UP = 0.035;
  const fillFor = (a) => (a >= 1.3 ? FILL_WIDE : a <= 0.75 ? FILL_TALL : FILL_TALL + (FILL_WIDE - FILL_TALL) * ((a - 0.75) / 0.55));
  let zoomNow = 1;
  function setZoom(z) {
    if (Math.abs(z - zoomNow) < 1e-4) return;
    zoomNow = z; engine.camera.zoom = z; engine.camera.updateProjectionMatrix();
  }
  if (leanOK) engine.onUpdate((dt) => {
    const p = state.p;
    let w = 0;
    if (p >= kA.p && p <= kB.p) w = 1;
    else if (kPrev && p > kPrev.p && p < kA.p) { const t = (p - kPrev.p) / (kA.p - kPrev.p); w = 1 - (1 - t) * (1 - t); }
    else if (kNext && p > kB.p && p < kNext.p) { const t = (p - kB.p) / (kNext.p - kB.p); w = 1 - t * t; }
    if (w === 0 || lean.amount <= 0) { lean.g = 0; lean.k = 0; lean.settle = 0; lean.engaged = false; setZoom(1); return; }
    // engage once the set is on and the visitor has sat still for a beat; let go when it is switched off
    if (on && w === 1) lean.settle += dt; else if (!on) lean.settle = 0;
    if (!lean.engaged && lean.settle > 0.55) lean.engaged = true;
    if (lean.engaged && !on) lean.engaged = false;
    const target = lean.engaged ? 1 : 0;
    if (lean.g !== target) {
      lean.g += (target - lean.g) * (1 - Math.exp(-dt * (state.reducedMotion ? 9 : target ? 2.4 : 3.4)));
      if (Math.abs(lean.g - target) < 0.002) lean.g = target;
    }
    lean.k = lean.g * lean.g * (3 - 2 * lean.g) * w * lean.amount;

    const cam = engine.camera, a = cam.aspect;
    let tanNow = Math.tan((cam.fov * Math.PI) / 360);
    if (a < 1) {
      // Upright screens. From the couch the rail's 33 degree lens is narrower than the set on a phone, so widen
      // the view until the whole bezel fits, and tip it down so the set sits in the upper third with the remote
      // and the readout clear of it. Both follow the scroll (not the power state), so they reverse exactly.
      // The widening is done with camera.zoom: core/scroll.js owns fov and would put it back every frame.
      const wf = w * lean.amount;
      const need = (TV.w * 0.515) / (a * seatDist);
      if (need > tanNow) { const wide = tanNow + (need - tanNow) * wf; setZoom(tanNow / wide); tanNow = wide; } else setZoom(1);
      steadyE.set(-Math.atan(2 * Math.min(0.17, (1 - a) * 0.4) * wf * tanNow), 0, 0);
      cam.quaternion.multiply(steadyQ.setFromEuler(steadyE));
    } else setZoom(1);
    if (lean.k <= 0.0005) { lean.k = 0; return; }
    const want = Math.max((TV.screenW / 2) / (fillFor(a) * tanNow * a), (TV.screenH / 2) / (LEAN_H * tanNow));
    const travel = Math.max(0, seatDist - want);
    leanOff.copy(leanDir).multiplyScalar(travel);
    if (a >= 1) leanOff.y -= LEAN_UP * 2 * want * tanNow;   // drop the eye a touch so the set sits above the hint line
    cam.position.addScaledVector(leanOff, lean.k);
    if (rig && typeof rig.yaw === 'number' && typeof rig.pitch === 'number') {
      steadyE.set(-rig.pitch * STEADY * lean.k, -rig.yaw * STEADY * lean.k, 0);
      cam.quaternion.multiply(steadyQ.setFromEuler(steadyE));
    }
  });

  paintLed();
  applyLit();

  const api = {
    group: g, remoteProp: remote, screen, canvas, launcher,
    /** Turn the set on/off. Counts as the visitor's own choice, so the scroll story will respect it afterwards. */
    power: (v) => power(v, true),
    toggle: () => power(!on, true),
    press,
    home() { if (on) launcher.home(); },
    remote: openRemote,
    /** 0..1 strength of the couch lean-in (see above). */
    get lean() { return lean.amount; },
    set lean(v) { lean.amount = Math.min(1, Math.max(0, Number(v) || 0)); },
    state: {
      get on() { return on; },
      get lean() { return lean.k; },
      get screen() { return launcher.curId; },
      get intent() { return intent; },
      get settings() { return launcher.settings; },
    },
  };
  return api;
}
