// Chadows 95 kernel. Builds the OS DOM, loads the apps, owns power state, the keyboard and the coupling with the
// 3D room. Contract: docs/OS_API.md.
//
//   import { mount } from './os/kernel.js';   const os = await mount(ctx);   // does not power on
//
// Beyond the contract (handy for app authors):
//   os.toLocal(e | {clientX, clientY}) → { x, y }   pointer position in logical OS pixels (exact under matrix3d)
//   os.localRect(el) → { x, y, w, h }               an element's box in logical OS pixels
//   os.workArea() → { x, y, w, h }                  the desktop minus the taskbar
//   os.assetUrl('assets/img/x.jpg') → absolute URL  resolve a site-relative path (works from /dev/os.html too)
//   os.openProject(id)                              project viewer if installed, else the HUD card
//   os.setResolution(w, h)   os.bsod(message?) → Promise   os.idleMs()   os.shell   os.ui   os.layers   os.screensaver
//   os.on('app:register' | 'power' ...)             extra events
//   ?osapps=core            (URL) load only os-core's own apps and nothing optional — isolates you from missing modules
//   ?osapps=core,terminal   an explicit list: 'core', app ids, 'projectfs', 'filedialogs'
import { createFs } from './fs.js';
import { createWM, createMenus, h } from './wm.js';
import { createIcons, splashArt, logoArt } from './icons.js';
import { createSettings, applyScheme } from './settings.js';
import { createSounds } from './sounds.js';
import { createDialogs } from './dialogs.js';
import { createShell } from './shell-ui.js';

// order matters only for Start-menu ordering
const APP_MODULES = ['explorer', 'notepad', 'project', 'paint', 'browser', 'media', 'imageview', 'find', 'recycle',
  'terminal', 'games', 'calc', 'display', 'sound', 'controlpanel', 'about', 'welcome', 'taskman', 'run'];
const CORE_APPS = ['display', 'sound', 'controlpanel', 'about', 'welcome', 'taskman', 'run'];
const PRE_MODULES = ['projectfs', 'filedialogs'];
const STYLES = {
  'os-apps': ['projectfs', 'filedialogs', 'explorer', 'notepad', 'project', 'paint', 'browser', 'media', 'imageview', 'find', 'recycle'],
  'os-terminal': ['terminal'],
  'os-games': ['games', 'calc'],
};
const RESOLUTIONS = [[640, 480], [800, 600], [1024, 768]];
const ALIASES = { cmd: 'terminal', command: 'terminal', 'command.com': 'terminal', dos: 'terminal', control: 'controlpanel', 'control.exe': 'controlpanel', winver: 'about', sysinfo: 'about', taskmgr: 'taskman', 'desk.cpl': 'display', 'mmsys.cpl': 'sound', sndvol32: 'sound', help: 'welcome', winhelp: 'welcome' };
const ON_STATES = new Set(['post', 'splash', 'desktop', 'shuttingdown']);

async function loadModule(url, label) {
  try { return await import(url); } catch (e) {
    if (/fetch|load|import/i.test(e?.message || '') && !(e instanceof SyntaxError)) console.info(`[os] ${label} is not installed (skipped)`);
    else console.error(`[os] ${label} failed to load`, e);
    return null;
  }
}

export async function mount(ctx = {}) {
  const bus = ctx.bus || null;
  const settings = createSettings();
  const subs = new Map();

  // --- DOM ------------------------------------------------------------------------------------------------------
  const gid = 'os-gamma-' + Math.random().toString(36).slice(2, 8);
  const L = {
    desktop: h('div', { class: 'os-desktop' }), windows: h('div', { class: 'os-windows' }), taskbar: h('div', { class: 'os-taskbar' }),
    menus: h('div', { class: 'os-menus' }), fullscreen: h('div', { class: 'os-fullscreen' }), crt: h('div', { class: 'os-crt' }),
  };
  L.screen = h('div', { class: 'os-screen' }, L.desktop, L.windows, L.taskbar, L.menus, L.fullscreen);
  const gamma = h('div', { class: 'os-gamma', 'aria-hidden': 'true', html:
    `<svg width="0" height="0" focusable="false"><filter id="${gid}" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">`
    + '<feComponentTransfer><feFuncR type="gamma" exponent="1"/><feFuncG type="gamma" exponent="1"/><feFuncB type="gamma" exponent="1"/></feComponentTransfer>'
    + '<feComponentTransfer><feFuncR type="identity"/><feFuncG type="identity"/><feFuncB type="identity"/></feComponentTransfer></filter></svg>' });
  const probes = [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => h('i', { class: 'os-probe', style: { left: x + '%', top: y + '%' } }));
  const root = h('div', { class: 'os-root os-is-off', 'data-ui': true, 'data-state': 'off', 'data-lenis-prevent': true, lang: 'en' }, L.screen, L.crt, gamma, probes);
  if (![...document.styleSheets].some((s) => /win95\.css/.test(s.href || ''))) {
    document.head.append(h('link', { rel: 'stylesheet', href: new URL('../../styles/win95.css', import.meta.url).href }));
  }

  const os = {
    root, width: 800, height: 600, state: 'off', layers: L, version: '4.00.950 C',
    settings, h, apps: new Map(),
    on(evt, fn) { if (!subs.has(evt)) subs.set(evt, new Set()); subs.get(evt).add(fn); return () => subs.get(evt)?.delete(fn); },
    emit(evt, ...a) { for (const fn of [...(subs.get(evt) || [])]) { try { fn(...a); } catch (e) { console.error(`[os] "${evt}" handler threw`, e); } } },
    assetUrl: (rel) => (/^(data:|blob:|https?:)/.test(rel) ? rel : new URL('../../' + String(rel).replace(/^(\.\/|\/)+/, ''), import.meta.url).href),
  };

  // --- coordinates under CSS transforms --------------------------------------------------------------------------
  // Four zero-size probes sit on the root's corners; their client rects are the projected corners whatever the
  // ancestor transforms are (scale on the dev page, matrix3d on the CRT). Invert that homography per pointer event.
  let inv = null, invStamp = -1;
  function inverse() {
    const now = performance.now();
    if (inv && now - invStamp < 4) return inv;
    invStamp = now;
    const q = probes.map((p) => { const r = p.getBoundingClientRect(); return [r.left, r.top]; });
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1;
    let g = 0, k = 0;
    if (Math.abs(den) > 1e-9 && (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9)) { g = (dx3 * dy2 - dx2 * dy3) / den; k = (dx1 * dy3 - dx3 * dy1) / den; }
    const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3, f = y0;
    const m = [e - f * k, c * k - b, b * f - c * e, f * g - d, a - c * g, c * d - a * f, d * k - e * g, b * g - a * k, a * e - b * d];
    inv = Number.isFinite(m[8]) && Math.abs(m[8]) > 1e-9 ? m : null;
    return inv;
  }
  os.toLocal = (e) => {
    const X = e.clientX, Y = e.clientY; const m = inverse();
    if (m) { const wq = m[6] * X + m[7] * Y + m[8]; if (Math.abs(wq) > 1e-9) return { x: ((m[0] * X + m[1] * Y + m[2]) / wq) * os.width, y: ((m[3] * X + m[4] * Y + m[5]) / wq) * os.height }; }
    const r = root.getBoundingClientRect();
    return { x: ((X - r.left) / (r.width || 1)) * os.width, y: ((Y - r.top) / (r.height || 1)) * os.height };
  };
  os.localRect = (el) => {
    const r = el.getBoundingClientRect();
    const a = os.toLocal({ clientX: r.left, clientY: r.top }), b = os.toLocal({ clientX: r.right, clientY: r.bottom });
    return { x: Math.round(a.x), y: Math.round(a.y), w: Math.round(b.x - a.x), h: Math.round(b.y - a.y) };
  };
  os.workArea = () => ({ x: 0, y: 0, w: os.width, h: os.height - (os.shell?.taskbarInset?.() ?? 28) });

  // --- subsystems ----------------------------------------------------------------------------------------------
  const applyRes = (w, hh) => { os.width = w; os.height = hh; root.style.width = w + 'px'; root.style.height = hh + 'px'; };
  { const m = /^(\d+)x(\d+)$/.exec(settings.get('display.resolution') || ''); const ok = m && RESOLUTIONS.some(([a, b]) => a === +m[1] && b === +m[2]); applyRes(ok ? +m[1] : 800, ok ? +m[2] : 600); }
  applyScheme(root, settings.get('display.scheme'));

  os.icons = createIcons();
  os.fs = createFs();
  os.sound = createSounds(os, ctx);
  os.menu = createMenus(os);
  os.wm = createWM(os);
  os.dialog = createDialogs(os);
  let clip = null;
  os.clipboard = {
    /** value: string, or { type: 'files', paths: [...], op: 'copy' | 'cut' } */
    set(value) { clip = typeof value === 'string' ? { type: 'text', text: value } : value || null; if (clip?.type === 'text') { try { navigator.clipboard?.writeText(clip.text)?.catch?.(() => {}); } catch { /* not allowed */ } } os.emit('clipboard', clip); },
    get() { return clip; },
    get text() { return clip?.type === 'text' ? clip.text : ''; },
    clear() { clip = null; os.emit('clipboard', null); },
  };

  // --- display pipeline (brightness / contrast / gamma / palette depth) ------------------------------------------
  const fe = gamma.querySelectorAll('feComponentTransfer');
  function applyDisplay() {
    const b = Number(settings.get('display.brightness')) || 100, c = Number(settings.get('display.contrast')) || 100, g = Number(settings.get('display.gamma')) || 100;
    const depth = settings.get('display.colors');
    const parts = [];
    const table = depth === '16' ? '0 0.5 1' : depth === '256' ? '0 0.2 0.4 0.6 0.8 1' : null;
    if (g !== 100 || table) {
      for (const fn of fe[0].children) fn.setAttribute('exponent', String(+(100 / Math.max(20, g)).toFixed(4)));
      for (const fn of fe[1].children) { if (table) { fn.setAttribute('type', 'discrete'); fn.setAttribute('tableValues', table); } else { fn.setAttribute('type', 'identity'); fn.removeAttribute('tableValues'); } }
      parts.push(`url(#${gid})`);
    }
    if (b !== 100) parts.push(`brightness(${b / 100})`);
    if (c !== 100) parts.push(`contrast(${c / 100})`);
    L.screen.style.filter = parts.join(' ');
  }
  applyDisplay();
  for (const k of ['display.brightness', 'display.contrast', 'display.gamma', 'display.colors']) settings.on(k, applyDisplay);
  settings.on('display.scheme', (name) => { applyScheme(root, name); os.emit('scheme', name); });

  os.setResolution = (w, hh) => {
    if (!RESOLUTIONS.some(([a, b]) => a === w && b === hh) || (w === os.width && hh === os.height)) return false;
    os.menu.close();
    applyRes(w, hh);
    settings.set('display.resolution', `${w}x${hh}`);
    os.wm.reflow(); os.shell?.reflow();
    os.emit('resolution', w, hh);
    bus?.emit('os:resolution', w, hh);
    try { dispatchEvent(new Event('resize')); } catch { /* ignore */ } // lets a non-pinned host (main.js harness, dev page) re-fit
    return true;
  };
  os.resolutions = RESOLUTIONS;

  // --- apps ----------------------------------------------------------------------------------------------------
  const exeMap = new Map(), typeMap = new Map();
  os.registerApp = (def) => {
    if (!def || !def.id || typeof def.launch !== 'function') { console.error('[os] registerApp: need { id, launch }', def); return; }
    os.apps.set(def.id, def);
    if (def.exe) { const x = String(def.exe).toLowerCase(); exeMap.set(x, def.id); exeMap.set(x.replace(/\.[a-z0-9]+$/, ''), def.id); }
    for (const t of def.fileTypes || []) if (!typeMap.has(String(t).toLowerCase())) typeMap.set(String(t).toLowerCase(), def.id);
    os.emit('app:register', def);
  };
  os.launch = (id, args = {}) => {
    const def = os.apps.get(id);
    if (!def) return null;
    if (def.single) { const ex = os.wm.byApp(id).find((w) => !w.parent); if (ex) { ex.focus(); def.onRelaunch?.(args, ex); return ex; } }
    root.classList.add('os-busy'); setTimeout(() => root.classList.remove('os-busy'), 380);
    let win = null;
    try { win = def.launch(args || {}) || null; } catch (e) {
      console.error(`[os] ${id} crashed while launching`, e);
      os.dialog.alert({ title: def.name || id, icon: 'error', text: `${def.name || id} has performed an illegal operation and will be shut down.\n\n${e?.message || e}`, parent: null });
      return null;
    }
    if (win && typeof win === 'object' && 'appId' in win && !win.appId) win.appId = id;
    os.emit('app:launch', id, args, win);
    return win;
  };
  os.openProject = (id) => {
    if (!id) return null;
    if (os.apps.has('project')) return os.launch('project', { id });
    ctx.ui?.showProject?.(id);
    return null;
  };
  const openUrl = (url) => { if (os.apps.has('browser')) return os.launch('browser', { url }) || true; try { window.open(url, '_blank', 'noopener,noreferrer'); } catch { /* blocked */ } return true; };
  os.open = (path) => {
    const fs = os.fs; let st = null;
    try { st = fs.stat(path); } catch { st = null; }
    if (!st) { os.dialog.alert({ title: 'Chadows 95', icon: 'error', text: `Cannot find ${path}.\n\nMaybe it moved. Maybe it never existed. Check the path and try again.` }); return null; }
    if (st.type === 'dir') {
      if (os.apps.has('explorer')) return os.launch('explorer', { path: st.path });
      os.dialog.alert({ title: st.name || st.path, icon: 'info', text: `${st.path}\n\nThe folder is there, but no file manager is installed on this build to show it.` });
      return null;
    }
    const meta = st.meta || {};
    if (meta.run) return os.run(meta.run) || null;
    if (meta.target && fs.exists(meta.target)) return os.open(meta.target);
    if (meta.app && os.apps.has(meta.app)) return os.launch(meta.app, { path: st.path, ...(meta.args || {}) });
    if (st.ext === 'url' && meta.href) return openUrl(meta.href);
    const handler = typeMap.get(st.ext);
    if (handler) return os.launch(handler, { path: st.path });
    if (meta.projectId && (st.ext === 'lnk' || st.ext === 'url' || !os.apps.has('notepad'))) return os.openProject(meta.projectId);
    if (os.apps.has('notepad')) return os.launch('notepad', { path: st.path });
    os.dialog.alert({ title: st.name, icon: 'info', text: `No program is installed that can open "${st.name}".` });
    return null;
  };
  const tokenize = (s) => { const out = []; const re = /"([^"]*)"|(\S+)/g; let m; while ((m = re.exec(s))) out.push(m[1] ?? m[2]); return out; };
  os.findProject = (q) => {
    const s = String(q || '').trim().toLowerCase(); if (!s) return null;
    return (ctx.PROJECTS || []).find((p) => p.id.toLowerCase() === s || p.slug === s || (p.dos || '').toLowerCase() === s || p.name.toLowerCase() === s) || null;
  };
  os.run = (cmdline) => {
    const cmd = String(cmdline ?? '').trim();
    if (!cmd) return false;
    if (/^(https?:\/\/|www\.)/i.test(cmd)) { openUrl(/^www\./i.test(cmd) ? 'https://' + cmd : cmd); return true; }
    const argv = tokenize(cmd); const head = (argv[0] || '').toLowerCase(); const rest = argv.slice(1);
    if (head === 'bsod') { os.bsod(rest.join(' ') || undefined); return true; }   // typed on purpose: the only way to ask for one
    if (head === 'shutdown') { os.shell.shutdownDialog(); return true; }
    if (head === 'restart' || head === 'reboot') { os.restart(); return true; }
    const appId = exeMap.get(head) || (os.apps.has(head) ? head : null) || (os.apps.has(ALIASES[head]) ? ALIASES[head] : null)
      || [...os.apps.values()].find((d) => (d.name || '').toLowerCase() === cmd.toLowerCase())?.id || null;
    if (appId) {
      const args = { argv: rest };
      const tail = cmd.slice(cmd.toLowerCase().indexOf(head) + head.length).trim().replace(/^"|"$/g, '');
      if (tail) { try { if (os.fs.exists(tail)) args.path = os.fs.real(tail); else if (rest[0] && os.fs.exists(rest[0])) args.path = os.fs.real(rest[0]); } catch { /* not a path */ } }
      if (appId === 'project' && rest[0]) args.id = os.findProject(rest.join(' '))?.id || rest[0];
      if (appId === 'browser' && rest[0]) args.url = rest[0];
      if (appId === 'terminal' && rest.length && !args.path) args.command = rest.join(' ');
      if (appId === 'terminal' && args.path) { args.cwd = args.path; }
      os.launch(appId, args);
      return true;
    }
    try { const p = cmd.replace(/^"|"$/g, ''); if (/^[a-z]:|^\\|^\//i.test(p) && os.fs.exists(p)) { os.open(os.fs.real(p)); return true; } } catch { /* not a path */ }
    const proj = os.findProject(cmd);
    if (proj) { os.openProject(proj.id); return true; }
    try { if (os.fs.exists(cmd)) { os.open(os.fs.real(cmd)); return true; } } catch { /* nope */ }
    return false;
  };

  // --- shell (desktop, taskbar, Start menu) ----------------------------------------------------------------------
  os.shell = createShell(os, ctx);
  os.ui = os.shell.ui;

  // --- load optional modules + apps --------------------------------------------------------------------------------
  const filter = /^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(location.hostname) ? new URLSearchParams(location.search).get('osapps') : null;   // a dev switch, ignored on the public site
  let appList = APP_MODULES, pre = PRE_MODULES, styles = Object.keys(STYLES);
  if (filter != null) {
    const want = new Set(filter.split(',').map((t) => t.trim()).filter(Boolean).flatMap((t) => (t === 'core' ? CORE_APPS : [t])));
    appList = APP_MODULES.filter((a) => want.has(a)); pre = PRE_MODULES.filter((a) => want.has(a));
    styles = styles.filter((s) => STYLES[s].some((n) => want.has(n) && !CORE_APPS.includes(n)));
  }
  for (const s of styles) {
    const href = new URL(`../../styles/${s}.css`, import.meta.url).href;
    if ([...document.styleSheets].some((x) => x.href === href)) continue;
    const link = h('link', { rel: 'stylesheet', href }); link.addEventListener('error', () => link.remove()); document.head.append(link);
  }
  const [preMods, appMods] = await Promise.all([
    Promise.all(pre.map((n) => loadModule(`./${n}.js`, `${n}.js`))),
    Promise.all(appList.map((n) => loadModule(`./apps/${n}.js`, `apps/${n}.js`))),
    document.fonts?.load?.('800 40px "Archivo"').catch(() => {}), document.fonts?.load?.('16px "VT323"').catch(() => {}),
    document.fonts?.load?.('11px "W95 Sans"').catch(() => {}), document.fonts?.load?.('700 11px "W95 Sans"').catch(() => {}),
  ]);
  const guard = (label, fn) => { try { return fn(); } catch (e) { console.error(`[os] ${label} failed`, e); return undefined; } };
  pre.forEach((n, i) => { const m = preMods[i]; if (!m) return; if (n === 'projectfs') guard('projectfs.populate', () => m.populate?.(os, ctx)); else guard(`${n}.install`, () => (m.install || m.default)?.(os, ctx)); });
  guard('desktop folder', () => { if (!os.fs.isDir('C:\\Chadows\\Desktop')) os.fs.mount('C:\\Chadows\\Desktop', {}); });
  appList.forEach((n, i) => { const m = appMods[i]; if (m && typeof m.default === 'function') guard(`apps/${n} install`, () => m.default(os, ctx)); });
  guard('fs.restore', () => os.fs.restore());
  os.shell.ready();

  // --- power -----------------------------------------------------------------------------------------------------
  const fsLayer = L.fullscreen;
  let token = 0; const timers = new Set();
  const later = (ms, fn) => { const tk = token; const id = setTimeout(() => { timers.delete(id); if (tk === token) fn(); }, ms); timers.add(id); return id; };
  const clearTimers = () => { for (const id of timers) clearTimeout(id); timers.clear(); };
  const sfx = (n) => ctx.audio?.sfx?.(n);
  const show = (el) => { fsLayer.textContent = ''; if (el) fsLayer.append(el); };
  let pendingProject = null, afterDesktop = null, crash = null;

  function setState(s) {
    if (os.state === s) return;
    os.state = s; root.dataset.state = s; root.classList.toggle('os-is-off', s === 'off');
    if (ctx.state) ctx.state.pcOn = ON_STATES.has(s);
    bus?.emit('os:state', s); os.emit('state', s);
  }

  const offScreen = () => h('div', { class: 'os-off', onclick: () => { if (os.state === 'off') os.power(true); } });
  show(offScreen());

  const splashCache = new Map();
  const splashUrl = (variant) => { const k = `${variant}:${os.width}x${os.height}`; if (!splashCache.has(k)) splashCache.set(k, splashArt(os.width, os.height, variant).toDataURL()); return splashCache.get(k); };

  function runPost() {
    setState('post');
    const total = (ctx.PROJECTS || []).length; const cats = (ctx.CATEGORIES || []).length;
    const out = h('div', {}); const mem = h('b', { text: '    0K' });
    const post = h('div', { class: 'os-post' }, h('img', { class: 'os-post-logo', alt: '', src: logoArt(96).toDataURL() }), out,
      h('div', { class: 'os-post-foot', html: 'Press <b>DEL</b> to enter SETUP. (It won\'t.)\n12/10/95-CK486DX2-4.20-00105' }));
    show(post);
    const line = (html) => out.append(h('div', { html: html || '&nbsp;' }));
    const script = [
      [0, () => { sfx('powerup'); line('<b>ChadBIOS (C) 1995 Chadsoft, Inc.</b>'); line('CK-486 System Board, Rev. 4.20 "It Worked On My Machine" Edition'); line(''); }],
      [320, () => { sfx('beep'); line('Main Processor : <b>GenuineChad 486DX2-66</b> (turbo button: decorative)'); }],
      [520, () => { const l = h('div', {}, 'Memory Testing : ', mem, ' OK'); out.append(l); let n = 0; const tick = () => { n = Math.min(16384, n + 1024); mem.textContent = String(n).padStart(5, ' ') + 'K'; if (n % 4096 === 0) sfx('tick'); if (n < 16384) later(42, tick); }; tick(); }],
      [1320, () => { line(''); sfx('hdd'); line('Detecting Primary Master   ... <b>CHADOWS95  1270MB</b>'); }],
      [1560, () => line('Detecting Primary Slave    ... None'),],
      [1780, () => { sfx('hdd'); line('Detecting Secondary Master ... <b>CD-ROM  CHAD_95  4X</b>'); }],
      [1960, () => line('Detecting Secondary Slave  ... None')],
      [2140, () => { line(''); line('Keyboard ......... <em>present</em>'); }],
      [2260, () => line('Mouse ............ <em>present</em> (ball slightly fuzzy)')],
      [2380, () => line('Desk gnome ....... <em>present, waving</em>')],
      [2520, () => line('Coffee ........... <i>NOT DETECTED</i> - press F1 to ignore, F2 to brew')],
      [2900, () => { line(''); line(`${total || 'Several'} works in ${cats || 'a few'} categories found on drive C:`); }],
      [3250, () => { sfx('hdd'); line(''); out.append(h('div', {}, h('b', { text: 'Starting Chadows 95...' }), ' ', h('span', { class: 'os-cursor' }))); }],
      [3900, runSplash],
    ];
    for (const [ms, fn] of script) later(ms, fn);
  }

  function runSplash() {
    setState('splash');
    show(h('div', { class: 'os-splash', style: { backgroundImage: `url(${splashUrl('boot')})` } }, h('div', { class: 'os-splash-strip' }, h('i'))));
    later(700, () => sfx('hdd')); later(1700, () => sfx('hdd'));
    later(3100, () => showDesktop(false));
  }

  function showDesktop(fast) {
    show(null);
    setState('desktop');
    os._lastInput = performance.now();
    os.shell.onDesktop();
    os.sound.play('startup');
    os.emit('desktop');
    const then = afterDesktop; afterDesktop = null;
    const pid = pendingProject; pendingProject = null;
    if (then) later(350, then);
    if (pid) later(450, () => os.openProject(pid));
    else if (!fast && !then && settings.get('welcome.showOnStartup') && os.apps.has('welcome')) later(900, () => os.launch('welcome'));
  }

  function hardOff() {
    os.menu.close(); os.screensaver?.stop?.(); os.wm.closeAll(); crash = null;
    const wasOn = os.state !== 'off';
    setState('off');
    if (wasOn && os.state === 'off') {
      sfx('powerdown');
      L.screen.classList.add('os-crt-off');
      const tk = token;
      setTimeout(() => { L.screen.classList.remove('os-crt-off'); if (tk === token) show(offScreen()); }, 340);
    } else show(offScreen());
    os.emit('power', false);
  }

  os.power = (on, { fast = false } = {}) => {
    if (on) {
      if (os.state !== 'off' && os.state !== 'safe') return;
      token++; clearTimers();
      os.emit('boot'); os.emit('power', true);
      L.screen.classList.remove('os-crt-off');
      if (fast) { showDesktop(true); return; }
      L.screen.classList.add('os-crt-on'); setTimeout(() => L.screen.classList.remove('os-crt-on'), 320);
      runPost();
    } else {
      if (os.state === 'off') return;
      token++; clearTimers();
      hardOff();
    }
  };

  async function goDown(mode) {
    if (os.state !== 'desktop') return false;
    os.menu.close(); os.screensaver?.stop?.();
    for (const w of [...os.wm.windows].reverse()) { if (w.closed) continue; const ok = await w.close(); if (ok === false) return false; }
    if (os.state !== 'desktop') return false;
    token++; clearTimers();
    os.emit('shutdown', mode);
    setState('shuttingdown');
    show(h('div', { class: 'os-splash', style: { backgroundImage: `url(${splashUrl('shutdown')})` } },
      h('div', { class: 'os-splash-note', text: mode === 'off' ? 'Please wait while your computer shuts down.' : 'Please wait while Chadows restarts.' }), h('div', { class: 'os-splash-strip' }, h('i'))));
    os.sound.play('shutdown'); sfx('hdd');
    later(2400, () => {
      if (mode === 'off') {
        setState('safe');
        show(h('div', { class: 'os-safe', onclick: () => os.power(true) }, h('b', { text: 'It is now safe to turn off your computer.' }), h('span', { text: 'Power button, or click the screen, to start it back up.' })));
        return;
      }
      show(offScreen()); setState('off');
      later(650, () => {
        if (mode === 'dos') { afterDesktop = () => { const w = os.launch('terminal', { dos: true }); w?.maximize?.(); }; os.power(true, { fast: true }); }
        else os.power(true);
      });
    });
    return true;
  }
  os.shutdown = () => goDown('off');
  os.restart = (opts = {}) => goDown(opts.dos && os.apps.has('terminal') ? 'dos' : 'restart');

  /** Full-screen crash easter egg. Only ever shown by an explicit call; any key or click dismisses it. */
  os.bsod = (message) => {
    if (os.state !== 'desktop' || crash) return Promise.resolve(false);
    os.menu.close(); os.screensaver?.stop?.();
    return new Promise((resolve) => {
      const code = (Math.floor(Math.random() * 0xefff) + 0x1000).toString(16).toUpperCase();
      const el = h('div', { class: 'os-bsod' },
        h('h4', { text: ' Chadows ' }),
        h('p', { text: 'Well. That was not supposed to happen.' }),
        h('p', { text: `A fatal exception 0C has occurred at 0420:C0FFEE${code.slice(0, 2)} in module GNOME.VXD(01) + 0000${code}. The current application will be terminated, mostly out of spite.` }),
        h('p', { text: '*  Press any key to pretend this never happened.\n*  Press CTRL+ALT+DEL to do exactly the same thing, but angrier.' }),
        message ? h('p', { text: String(message) }) : null,
        h('p', { class: 'c' }, 'Press any key to continue ', h('span', { class: 'os-cursor' })));
      const done = () => { if (!crash) return; crash = null; if (os.state === 'desktop') show(null); os._lastInput = performance.now(); os.sound.play('restore'); resolve(true); };
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); done(); });
      crash = { done };
      show(el);
      os.sound.play('error');
    });
  };

  // --- input -----------------------------------------------------------------------------------------------------
  os._lastInput = performance.now();
  os.idleMs = () => performance.now() - os._lastInput;
  const note = () => { os._lastInput = performance.now(); };
  for (const ev of ['pointerdown', 'pointermove', 'wheel']) root.addEventListener(ev, note, { passive: true, capture: true });
  root.addEventListener('dragstart', (e) => e.preventDefault());
  root.addEventListener('contextmenu', (e) => { if (!e.target.closest?.('input, textarea, [contenteditable], .w95-selectable')) e.preventDefault(); });
  root.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });

  const isOsActive = () => document.body.classList.contains('os-active');
  const isControl = (t) => !!t && t.nodeType === 1 && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName));
  const SCROLL_KEYS = new Set([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', 'Spacebar']);
  let metaAlone = false;
  addEventListener('keydown', (e) => {
    if (!isOsActive() || ctx.ui?.modalOpen) return;
    const t = e.target; const inOs = t === document.body || t === document.documentElement || root.contains(t);
    if (!inOs && isControl(t)) return; // typing in some HUD field
    if (SCROLL_KEYS.has(e.key) && !isControl(t)) e.preventDefault();
    if (crash) { e.preventDefault(); e.stopPropagation(); crash.done(); return; }
    if (os.screensaver?.active) { e.preventDefault(); e.stopPropagation(); os.screensaver.stop(); note(); return; }
    if (os.state === 'off' || os.state === 'safe') { if (e.key === 'Enter' || e.key === ' ') os.power(true); return; }
    if (os.state !== 'desktop') return;
    note();
    metaAlone = e.key === 'Meta';
    if (e.key === 'Meta') return;
    if (e.key === 'Escape' && e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); os.shell.toggleStart(); return; }
    if ((e.ctrlKey && e.altKey && (e.key === 'Delete' || e.key === 'Backspace')) || (e.ctrlKey && e.shiftKey && e.key === 'Escape')) { e.preventDefault(); if (os.apps.has('taskman')) os.launch('taskman'); return; }
    if (os.menu.isOpen) { if (os.menu.handleKey(e)) { e.preventDefault(); e.stopPropagation(); } return; }
    if (os.wm.handleKey(e)) return;
    if (!os.wm.active && !isControl(t)) os.shell.handleKey(e);
  }, true);
  addEventListener('keyup', (e) => { if (e.key === 'Meta' && metaAlone && isOsActive() && os.state === 'desktop' && !ctx.ui?.modalOpen) { metaAlone = false; os.shell.toggleStart(); } }, true);

  // --- bus coupling with the room ---------------------------------------------------------------------------------
  if (bus) {
    bus.on('pc:power-button', () => {
      if (os.state === 'off' || os.state === 'safe') os.power(true);
      else if (os.state === 'desktop') os.shutdown();
    });
    bus.on('os:open-project', (id) => {
      if (!id) return;
      if (os.state === 'desktop') { os.openProject(id); return; }
      pendingProject = id;
      if (os.state === 'off' || os.state === 'safe') os.power(true);
    });
    bus.on('os:active', (on) => {
      if (on) { note(); return; }
      os.menu.close(); os.shell.closePopups();
      const ae = document.activeElement; if (ae && ae !== document.body && root.contains(ae)) ae.blur();
    });
  }
  if (ctx.state) ctx.state.pcOn = false;

  window.__os = os;
  return os;
}
