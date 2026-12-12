// Image Viewer — opens anything with a picture behind it (meta.url): the logo.bmp of every work, the storyboard
// panels in My Documents, the wallpapers on the CD, whatever was saved from Chad Paint.
//
//   os.launch('imageview', { path })
//
// Zoom (fit / 1:1 / in / out, mouse wheel), drag to pan, Left / Right walk the other pictures in the same folder,
// Set as Wallpaper, Edit in Chad Paint, and for a work's logo: Open project.
import { fileKit, IMAGE_EXT } from '../filedialogs.js';

const FILTERS = [{ name: 'Pictures', ext: IMAGE_EXT }, { name: 'All Files', ext: ['*'] }];
const STEPS = [0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16];

export default function install(os, ctx = {}) {
  const kit = fileKit(os, ctx);
  const h = os.h, fs = os.fs;
  const lc = (s) => String(s || '').toLowerCase();
  const P = ctx.PROJECTS || [];
  const isPic = (en) => en.type === 'file' && IMAGE_EXT.includes(en.ext) && !!en.meta?.url;

  function launch(args = {}) {
    const st = { path: null, zoom: 1, fit: true, nat: [0, 0], sibs: [], ok: false };
    let win = null;
    const img = h('img', { class: 'iv-img', alt: '', draggable: 'false' });
    const empty = h('div', { class: 'iv-empty' });
    const stage = h('div', { class: 'iv-stage', tabindex: '0' }, h('div', { class: 'iv-pad' }, img), empty);
    const T = {
      prev: kit.tool('tb-back', 'Previous picture in this folder', () => sibling(-1)), next: kit.tool('tb-fwd', 'Next picture in this folder', () => sibling(1)),
      zin: kit.tool('tb-zoomin', 'Zoom in', () => zoomStep(1)), zout: kit.tool('tb-zoomout', 'Zoom out', () => zoomStep(-1)), fit: kit.tool('tb-fit', 'Fit to window', () => setFit(true)),
      one: kit.tool('tb-large', 'Actual size', () => setZoom(1)),
      paint: kit.tool('paint', 'Edit in Chad Paint', () => os.launch('paint', { path: st.path }), { label: 'Edit', id: 'edit' }),
      proj: kit.tool('project', 'Open the work this belongs to', () => { const p = proj(); if (p) os.openProject(p.id); }, { label: 'Open project', id: 'project' }),
    };
    const content = h('div', { class: 'iv-root' }, h('div', { class: 'w95-toolbar' }, T.prev, T.next, kit.sep(), T.zin, T.zout, T.fit, T.one, kit.sep(), T.paint, T.proj), stage);
    const proj = () => (st.path ? os.works?.fromPath?.(st.path) || null : null);
    const entry = () => { try { return st.path ? fs.stat(st.path) : null; } catch { return null; } };

    function layout() {
      if (!st.ok) return;
      const [w, hh] = st.nat; const aw = stage.clientWidth - 16, ah = stage.clientHeight - 16;
      if (st.fit) st.zoom = Math.max(0.05, Math.min(aw / w, ah / hh, w <= 64 ? 8 : 1));
      img.style.width = Math.max(1, Math.round(w * st.zoom)) + 'px'; img.style.height = Math.max(1, Math.round(hh * st.zoom)) + 'px';
      img.classList.toggle('pix', st.zoom >= 2 || w <= 64);
      chrome();
    }
    function chrome() {
      const en = entry(); const i = st.sibs.findIndex((p) => lc(p) === lc(st.path));
      win.setTitle(`${en ? en.name : 'No picture'} - Image Viewer`);
      win.setStatus(st.ok ? [en?.path || '', `${st.nat[0]} x ${st.nat[1]}`, `${Math.round(st.zoom * 100)}%`, st.sibs.length > 1 ? `${i + 1} of ${st.sibs.length}` : ''] : [st.path ? 'Could not show that file' : 'No picture open', '', '', '']);
      T.prev.disabled = T.next.disabled = st.sibs.length < 2; T.zin.disabled = T.zout.disabled = T.fit.disabled = T.one.disabled = !st.ok;
      T.fit.classList.toggle('on', st.ok && st.fit);
      T.paint.disabled = !st.ok || !os.apps.has('paint'); T.paint.hidden = !os.apps.has('paint'); T.proj.hidden = !proj();
    }
    function setZoom(z) { st.fit = false; st.zoom = Math.max(STEPS[0], Math.min(STEPS[STEPS.length - 1], z)); layout(); }
    function setFit(on) { st.fit = on; layout(); }
    function zoomStep(d) { const z = st.zoom; const next = d > 0 ? STEPS.find((s) => s > z * 1.01) : [...STEPS].reverse().find((s) => s < z * 0.99); if (next) setZoom(next); else os.sound.play('ding'); }
    function showEmpty(title, text) {
      st.ok = false; img.hidden = true; empty.hidden = false; empty.textContent = '';
      const sb = 'C:\\My Documents\\Storyboard\\panel1.jpg'; const p = P[Math.floor(Math.random() * P.length)]; const logo = p && os.works?.dirOf(p) ? os.works.dirOf(p) + '\\logo.bmp' : null;
      empty.append(os.icons.img('file-image', 32), h('b', { text: title }), h('span', { text: text }),
        h('div', { class: 'iv-empty-btns' }, os.ui.button('Open...', () => open()),
          fs.isFile(sb) ? os.ui.button('The storyboard', () => load(sb)) : null, logo && fs.isFile(logo) ? os.ui.button(`Logo: ${p.name}`, () => load(logo)) : null));
      chrome();
    }
    function load(path) {
      let en = null; try { en = fs.stat(path); } catch { en = null; }
      if (!en || en.type !== 'file') { st.path = null; st.sibs = []; showEmpty('That file is gone', `${path} is not there any more.`); return; }
      st.path = en.path;
      try { st.sibs = fs.list(fs.dirname(en.path)).filter(isPic).map((e) => e.path); } catch { st.sibs = []; }
      const url = en.meta?.url;
      if (!url) { showEmpty(`${en.name} is not a picture`, 'There is no image data in that file. Pictures on this PC live in My Documents, on the CD, and in every work folder as logo.bmp.'); return; }
      st.ok = false; img.hidden = false; empty.hidden = true; img.style.visibility = 'hidden';
      img.onload = () => { st.ok = true; st.nat = [img.naturalWidth || 1, img.naturalHeight || 1]; st.fit = true; img.style.visibility = ''; layout(); stage.scrollTop = 0; stage.scrollLeft = 0; };
      img.onerror = () => { showEmpty(`${en.name} would not load`, 'The file is there but the picture inside it is not readable.'); };
      img.src = os.assetUrl(url);
      win.setIcon(en.meta?.projectId && proj() ? os.icons.project(proj(), 16) : 'file-image');
      chrome();
    }
    function sibling(d) { if (st.sibs.length < 2) return; const i = st.sibs.findIndex((p) => lc(p) === lc(st.path)); load(st.sibs[(i + d + st.sibs.length) % st.sibs.length]); }
    async function open() { const p = await os.dialog.openFile({ title: 'Open Picture', parent: win, dir: st.path ? fs.dirname(st.path) : 'C:\\My Documents', filters: FILTERS }); if (p) load(p); stage.focus(); }

    const menubar = [
      { label: '&File', items: () => { const en = entry(); return [
        { label: '&Open...', shortcut: 'Ctrl+O', action: open },
        { label: '&Edit in Chad Paint', disabled: !st.ok || !os.apps.has('paint'), action: () => os.launch('paint', { path: st.path }) },
        { label: 'Set as &Wallpaper', disabled: !st.ok, action: () => kit.setWallpaper(en) },
        { label: 'Show in &Folder', disabled: !st.path || !os.apps.has('explorer'), action: () => os.launch('explorer', { path: st.path }) },
        { label: 'P&roperties', disabled: !st.path, action: () => kit.properties(st.path, win) }, { separator: true }, { label: '&Close', action: () => win.close() }]; } },
      { label: '&View', items: () => [
        { label: '&Fit to Window', shortcut: '0', checked: st.fit, disabled: !st.ok, action: () => setFit(true) }, { label: '&Actual Size', shortcut: '1', disabled: !st.ok, action: () => setZoom(1) },
        { label: 'Zoom &In', shortcut: '+', disabled: !st.ok, action: () => zoomStep(1) }, { label: 'Zoom &Out', shortcut: '-', disabled: !st.ok, action: () => zoomStep(-1) }, { separator: true },
        { label: '&Previous Picture', shortcut: 'Left', disabled: st.sibs.length < 2, action: () => sibling(-1) }, { label: '&Next Picture', shortcut: 'Right', disabled: st.sibs.length < 2, action: () => sibling(1) }] },
      { label: '&Help', items: () => { const p = proj(); return [
        p && { label: `Open &Project: ${p.name}`, icon: os.icons.project(p, 16), action: () => os.openProject(p.id) },
        { label: 'Where are the &pictures?', action: () => os.dialog.alert({ title: 'Image Viewer Help', icon: 'info', parent: win, text: `C:\\My Documents\\Storyboard has the drawings this office was built from.\nD:\\Wallpaper has the same ones, bigger, plus the film poster.\nEvery one of the ${P.length} works has a logo.bmp in its folder.\n\nLeft and Right flip through a folder. The mouse wheel zooms.` }) }, { separator: true },
        { label: '&About Image Viewer', action: () => os.dialog.alert({ title: 'About Image Viewer', icon: 'file-image', parent: win, text: 'Image Viewer\nChadows 95\n\nShows pictures. Does not judge them.\n\nIf you want to judge them, File > Edit in Chad Paint.' }) }].filter(Boolean); } },
    ];
    win = os.wm.create({ title: 'Image Viewer', icon: 'file-image', appId: 'imageview', className: 'iv-window', width: 480, height: 400, minWidth: 260, minHeight: 200, menubar, statusbar: ['', '', '', ''], content });
    win.load = load; Object.defineProperty(win, 'path', { get: () => st.path });
    win.on('resize', () => { if (st.fit) layout(); });
    stage.addEventListener('wheel', (e) => { if (!st.ok) return; e.preventDefault(); zoomStep(e.deltaY < 0 ? 1 : -1); }, { passive: false });
    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !st.ok || e.target.closest('button')) return;
      const p0 = os.toLocal(e), s0 = [stage.scrollLeft, stage.scrollTop]; stage.classList.add('grab');
      const move = (ev) => { const p = os.toLocal(ev); stage.scrollLeft = s0[0] - (p.x - p0.x); stage.scrollTop = s0[1] - (p.y - p0.y); };
      const up = () => { stage.classList.remove('grab'); removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); };
      addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
    });
    stage.addEventListener('dblclick', () => { if (st.ok) { if (st.fit) setZoom(1); else setFit(true); } });
    win.on('key', (e) => {
      const k = e.key;
      if (e.ctrlKey && (k === 'o' || k === 'O')) { e.preventDefault(); open(); }
      else if (k === 'ArrowLeft') { e.preventDefault(); sibling(-1); } else if (k === 'ArrowRight') { e.preventDefault(); sibling(1); }
      else if (k === '+' || k === '=') { e.preventDefault(); zoomStep(1); } else if (k === '-') { e.preventDefault(); zoomStep(-1); }
      else if (k === '0') { e.preventDefault(); setFit(true); } else if (k === '1') { e.preventDefault(); setZoom(1); }
    });
    win.on('close', () => { img.onload = img.onerror = null; img.removeAttribute('src'); });
    const path = args.path || (args.argv && args.argv[0]) || null;
    if (path) load(path); else showEmpty('No picture open', 'Pick one. The storyboard is a good place to start.');
    stage.focus({ preventScroll: true });
    return win;
  }

  os.registerApp({ id: 'imageview', name: 'Image Viewer', icon: 'file-image', exe: 'IMGVIEW.EXE', startMenu: 'Programs/Accessories', fileTypes: IMAGE_EXT, launch });
}
