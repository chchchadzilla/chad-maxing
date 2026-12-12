// Chad Paint — a small bitmap editor. Pencil, brush, eraser, fill, colour picker, line, rectangle, ellipse, a
// 28-colour palette (left click = foreground, right click = background), undo / redo, zoom.
//
//   os.launch('paint', { path })       opens any file with a picture behind it (meta.url)
//
// Pictures are saved into the filesystem as a data URL in meta.url under a .bmp name, so Image Viewer, Explorer
// thumbnails-by-icon, Set as Wallpaper and this program can all open them again. Pixels are drawn with integer
// algorithms (no anti-aliasing) so fill and the picker behave.
import { fileKit, IMAGE_EXT } from '../filedialogs.js';

const PALETTE = ['#000000', '#404040', '#808080', '#c0c0c0', '#ffffff', '#7a1f1f', '#d43a2f', '#ff8a70', '#8a4a12', '#e8862a', '#ffc27a', '#8a7a10', '#f2d21f', '#fff3a0',
  '#1f6a2a', '#3fb04a', '#a8e89a', '#0f6a6a', '#22b8b0', '#a0ece4', '#1a3a8a', '#3b7de0', '#a8c8ff', '#4a2a8a', '#8a5ae0', '#d0b8ff', '#8a1f6a', '#f070c0'];
const TOOLS = [
  ['pencil', 'Pencil', 'Draws one pixel wide. Right button draws in the background colour.'], ['brush', 'Brush', 'Round brush. Pick a size below.'],
  ['eraser', 'Eraser', 'Paints the background colour in a square.'], ['fill', 'Fill', 'Floods an area with colour.'],
  ['pick', 'Pick Colour', 'Click the picture to take a colour from it.'], ['line', 'Line', 'Drag a straight line. Shift snaps to 45 degrees.'],
  ['rect', 'Rectangle', 'Drag a rectangle. Shift makes a square.'], ['ellipse', 'Ellipse', 'Drag an ellipse. Shift makes a circle.']];
const FILTERS = [{ name: 'Bitmap Files', ext: ['bmp'] }, { name: 'All Pictures', ext: IMAGE_EXT }];
const MAX_W = 640, MAX_H = 480, UNDO = 14;
const hex2 = (n) => n.toString(16).padStart(2, '0');
const rgbOf = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

export default function install(os, ctx = {}) {
  const kit = fileKit(os, ctx);
  const h = os.h, fs = os.fs, ui = os.ui;
  const P = ctx.PROJECTS || [];

  // tool glyphs (original, 16 px)
  const K = '#000000', W = '#ffffff', G = '#808080', Y = '#f2d21f', R_ = '#d43a2f', B_ = '#3b7de0', BR = '#8a4a12', PK = '#ff8a70';
  const glyph = (name, draw) => { if (!os.icons.has?.(name)) os.icons.register(name, (c, size) => { const k = size / 16;
    const R = (x, y, w, hh, col) => { c.fillStyle = col; c.fillRect(Math.round(x * k), Math.round(y * k), Math.max(1, Math.round(w * k)), Math.max(1, Math.round(hh * k))); };
    const L = (x0, y0, x1, y1, col) => { const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy, x = x0, y = y0; for (;;) { R(x, y, 1, 1, col); if (x === x1 && y === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x += sx; } if (e2 <= dx) { e += dx; y += sy; } } };
    draw(R, L); }); };
  glyph('pt-pencil', (R, L) => { for (let i = 0; i < 3; i++) { L(4 + i, 11 - i, 11 + i, 4 - i + 0, Y); } L(3, 10, 10, 3, K); L(6, 13, 13, 6, K); L(10, 3, 13, 6, K); R(11, 3, 1, 1, PK); R(12, 4, 1, 1, PK); L(3, 10, 2, 14, K); L(2, 14, 6, 13, K); R(3, 12, 2, 1, '#e8c890'); R(2, 14, 1, 1, K); });
  glyph('pt-brush', (R, L) => { L(13, 1, 8, 6, BR); L(14, 2, 9, 7, BR); L(12, 1, 7, 6, K); L(14, 3, 9, 8, K); R(6, 7, 3, 2, G); R(5, 8, 3, 2, G); R(3, 9, 4, 4, R_); R(2, 11, 3, 3, R_); R(1, 13, 2, 2, R_); R(5, 12, 1, 1, R_); });
  glyph('pt-eraser', (R, L) => { L(6, 3, 13, 3, K); L(6, 3, 2, 9, K); L(13, 3, 9, 9, K); L(2, 9, 9, 9, K); R(2, 10, 8, 3, PK); R(2, 9, 1, 5, K); R(9, 9, 1, 5, K); R(2, 13, 8, 1, K); L(13, 3, 13, 7, K); L(13, 7, 10, 12, K); for (let i = 0; i < 4; i++) L(6 + i, 4 + 0, 3 + i, 8, PK); R(10, 6, 2, 3, '#e06060'); R(7, 4, 5, 2, PK); });
  glyph('pt-fill', (R, L) => { L(7, 2, 2, 7, K); L(2, 7, 7, 12, K); L(7, 12, 12, 7, K); L(12, 7, 7, 2, K); for (let i = 0; i < 4; i++) R(4 + i, 7 - i + 1, 6 - i, 1, W); R(3, 7, 9, 1, B_); R(4, 8, 7, 1, B_); R(5, 9, 5, 1, B_); R(6, 10, 3, 1, B_); R(7, 11, 1, 1, B_); L(9, 1, 6, 5, K); R(13, 8, 1, 3, B_); R(12, 10, 3, 3, B_); R(13, 13, 1, 1, B_); });
  glyph('pt-pick', (R, L) => { R(10, 1, 4, 4, K); R(11, 2, 2, 2, G); L(9, 4, 12, 7, K); L(10, 5, 4, 11, K); L(11, 6, 5, 12, K); L(10, 6, 5, 11, W); R(3, 11, 2, 2, K); R(2, 13, 2, 2, B_); });
  glyph('pt-line', (R, L) => { L(2, 13, 13, 2, K); L(2, 12, 12, 2, K); });
  glyph('pt-rect', (R) => { R(2, 3, 12, 1, K); R(2, 12, 12, 1, K); R(2, 3, 1, 10, K); R(13, 3, 1, 10, K); });
  glyph('pt-ellipse', (R) => { R(5, 3, 6, 1, K); R(5, 12, 6, 1, K); R(3, 4, 2, 1, K); R(11, 4, 2, 1, K); R(3, 11, 2, 1, K); R(11, 11, 2, 1, K); R(2, 5, 1, 6, K); R(13, 5, 1, 6, K); });

  function launch(args = {}) {
    const st = { path: null, tool: 'pencil', prev: 'pencil', fg: '#000000', bg: '#ffffff', size: 2, filled: false, zoom: 1, dirty: false, undo: [], redo: [], w: 400, h: 280 };
    let win = null;
    const canvas = h('canvas', { class: 'pt-canvas', width: st.w, height: st.h });
    const over = h('canvas', { class: 'pt-over', width: st.w, height: st.h });
    const g = canvas.getContext('2d', { willReadFrequently: true }), og = over.getContext('2d');
    const sheet = h('div', { class: 'pt-sheet' }, canvas, over);
    const area = h('div', { class: 'pt-area' }, sheet);
    const toolBtns = {}; const toolbox = h('div', { class: 'pt-tools' });
    for (const [id, label, tip] of TOOLS) { const b = kit.tool('pt-' + id, `${label}\n${tip}`, () => setTool(id), { id }); toolBtns[id] = b; toolbox.append(b); }
    const sizeBox = h('div', { class: 'pt-sizes w95-inset' }); const sizeBtns = [1, 2, 4, 7].map((n) => { const b = h('button', { class: 'pt-size', type: 'button', 'data-tip': `${n} px`, 'data-size': n }, h('i', { style: { height: n + 'px' } })); b.addEventListener('click', () => { st.size = n; os.sound.play('click'); sync(); }); sizeBox.append(b); return b; });
    const fillChk = ui.check('Solid', false, (v) => { st.filled = v; });
    fillChk.dataset.tip = 'Rectangles and ellipses are drawn filled';
    const fgSw = h('i', { class: 'pt-fg' }), bgSw = h('i', { class: 'pt-bg' });
    const current = h('div', { class: 'pt-current w95-inset', 'data-tip': 'Foreground and background colour. Click to swap.' }, bgSw, fgSw);
    current.addEventListener('click', () => { [st.fg, st.bg] = [st.bg, st.fg]; os.sound.play('click'); sync(); });
    const swatches = h('div', { class: 'pt-palette' }, PALETTE.map((c) => { const b = h('button', { class: 'pt-swatch', type: 'button', style: { background: c }, 'data-color': c, 'data-tip': 'Left click: foreground. Right click: background.' });
      b.addEventListener('pointerdown', (e) => { if (e.button === 2) st.bg = c; else st.fg = c; os.sound.play('click'); sync(); }); return b; }));
    const content = h('div', { class: 'pt-root' }, h('div', { class: 'pt-mid' }, h('div', { class: 'pt-side' }, toolbox, sizeBox, fillChk), area), h('div', { class: 'pt-bottom' }, current, swatches));
    const name = () => (st.path ? fs.basename(st.path) : 'untitled.bmp');

    function sync() {
      for (const [id] of TOOLS) toolBtns[id].classList.toggle('on', st.tool === id);
      sizeBtns.forEach((b) => b.classList.toggle('on', Number(b.dataset.size) === st.size));
      fgSw.style.background = st.fg; bgSw.style.background = st.bg;
      sheet.style.width = st.w * st.zoom + 'px'; sheet.style.height = st.h * st.zoom + 'px';
      win?.setTitle(`${name()} - Chad Paint`);
      status();
    }
    let pos = null;
    function status(msg) {
      if (!win) return;
      const t = TOOLS.find((x) => x[0] === st.tool);
      win.setStatus([msg || t[2], pos ? `${pos[0]}, ${pos[1]}` : '', `${st.w} x ${st.h}`, `${st.zoom * 100}%`]);
    }
    function setTool(id) { if (st.tool !== 'pick') st.prev = st.tool; st.tool = id; sync(); }
    function setZoom(z) { st.zoom = z; sync(); }
    function snapshot() { st.undo.push(g.getImageData(0, 0, st.w, st.h)); if (st.undo.length > UNDO) st.undo.shift(); st.redo.length = 0; st.dirty = true; }
    function restore(from, to) { const img = from.pop(); if (!img) { os.sound.play('ding'); return; } to.push(g.getImageData(0, 0, st.w, st.h)); if (img.width !== st.w || img.height !== st.h) resize(img.width, img.height, false); g.putImageData(img, 0, 0); st.dirty = true; }
    function resize(w, hh, keep = true) {
      const old = keep ? g.getImageData(0, 0, st.w, st.h) : null;
      st.w = Math.max(1, Math.min(MAX_W, Math.round(w))); st.h = Math.max(1, Math.min(MAX_H, Math.round(hh)));
      canvas.width = over.width = st.w; canvas.height = over.height = st.h;
      g.fillStyle = st.bg; g.fillRect(0, 0, st.w, st.h); if (old) g.putImageData(old, 0, 0);
      sync();
    }
    function blank(w = 400, hh = 280) { st.bg = '#ffffff'; st.fg = '#000000'; resize(w, hh, false); g.fillStyle = '#ffffff'; g.fillRect(0, 0, st.w, st.h); st.undo.length = st.redo.length = 0; st.dirty = false; st.path = null; setZoom(1); }

    // ---- pixel work -------------------------------------------------------------------------------------------------
    const dot = (c, x, y, r, col) => { c.fillStyle = col; if (r <= 0) { c.fillRect(x, y, 1, 1); return; } for (let dy = -r; dy <= r; dy++) { const w = Math.floor(Math.sqrt(r * r + r - dy * dy)); c.fillRect(x - w, y + dy, 2 * w + 1, 1); } };
    const block = (c, x, y, s, col) => { c.fillStyle = col; c.fillRect(x - s, y - s, 2 * s + 1, 2 * s + 1); };
    function seg(c, x0, y0, x1, y1, plot) { const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy; for (;;) { plot(c, x0, y0); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } } }
    const radius = () => (st.size <= 1 ? 0 : st.size <= 2 ? 1 : st.size <= 4 ? 2 : 3);
    function shape(c, kind, x0, y0, x1, y1, col) {
      const r = radius(); const pen = (cc, x, y) => dot(cc, x, y, r, col);
      if (kind === 'line') { seg(c, x0, y0, x1, y1, pen); return; }
      const xa = Math.min(x0, x1), xb = Math.max(x0, x1), ya = Math.min(y0, y1), yb = Math.max(y0, y1);
      if (kind === 'rect') {
        if (st.filled) { c.fillStyle = col; c.fillRect(xa, ya, xb - xa + 1, yb - ya + 1); return; }
        seg(c, xa, ya, xb, ya, pen); seg(c, xb, ya, xb, yb, pen); seg(c, xb, yb, xa, yb, pen); seg(c, xa, yb, xa, ya, pen); return;
      }
      const cx = (xa + xb) / 2, cy = (ya + yb) / 2, rx = (xb - xa) / 2, ry = (yb - ya) / 2;
      if (rx < 0.5 || ry < 0.5) { seg(c, xa, ya, xb, yb, pen); return; }
      if (st.filled) { c.fillStyle = col; for (let y = ya; y <= yb; y++) { const t = (y - cy) / ry; const w = rx * Math.sqrt(Math.max(0, 1 - t * t)); c.fillRect(Math.round(cx - w), y, Math.round(cx + w) - Math.round(cx - w) + 1, 1); } return; }
      const n = Math.max(16, Math.ceil((rx + ry) * 3.2)); let px = Math.round(cx + rx), py = Math.round(cy);
      for (let i = 1; i <= n; i++) { const a = (i / n) * Math.PI * 2; const x = Math.round(cx + rx * Math.cos(a)), y = Math.round(cy + ry * Math.sin(a)); seg(c, px, py, x, y, pen); px = x; py = y; }
    }
    function flood(x, y, hex) {
      const img = g.getImageData(0, 0, st.w, st.h), d = img.data, w = st.w, hh = st.h; const i0 = (y * w + x) * 4;
      const tr = d[i0], tg = d[i0 + 1], tb = d[i0 + 2], ta = d[i0 + 3]; const [r, gg, b] = rgbOf(hex);
      if (tr === r && tg === gg && tb === b && ta === 255) return;
      const stack = new Int32Array(w * hh); let sp = 0; stack[sp++] = y * w + x;
      const same = (p) => { const i = p * 4; return d[i] === tr && d[i + 1] === tg && d[i + 2] === tb && d[i + 3] === ta; };
      while (sp) {
        let p = stack[--sp]; if (!same(p)) continue;
        const row = Math.floor(p / w); let l = p, rr = p;
        while (l > row * w && same(l - 1)) l--; while (rr < row * w + w - 1 && same(rr + 1)) rr++;
        for (let q = l; q <= rr; q++) { const i = q * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255; }
        for (const off of [-w, w]) { if ((off < 0 && row === 0) || (off > 0 && row === hh - 1)) continue; let run = false; for (let q = l; q <= rr; q++) { const s = same(q + off); if (s && !run && sp < stack.length) stack[sp++] = q + off; run = s; } }
      }
      g.putImageData(img, 0, 0);
    }
    const at = (e) => { const r = os.localRect(canvas), p = os.toLocal(e); return [Math.floor((p.x - r.x) / st.zoom), Math.floor((p.y - r.y) / st.zoom)]; };
    const inside = ([x, y]) => x >= 0 && y >= 0 && x < st.w && y < st.h;
    const constrain = (kind, x0, y0, x1, y1, shift) => {
      if (!shift) return [x1, y1];
      const dx = x1 - x0, dy = y1 - y0;
      if (kind === 'line') { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(dx, dy); return [Math.round(x0 + Math.cos(a) * len), Math.round(y0 + Math.sin(a) * len)]; }
      const m = Math.max(Math.abs(dx), Math.abs(dy)); return [x0 + Math.sign(dx || 1) * m, y0 + Math.sign(dy || 1) * m];
    };
    area.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      if (!e.target.closest('.pt-sheet')) return;
      e.preventDefault(); area.focus?.();
      const col = e.button === 2 ? st.bg : st.fg, alt = e.button === 2 ? st.fg : st.bg; let [x0, y0] = at(e); const tool = st.tool;
      if (tool === 'pick') { if (inside([x0, y0])) { const d = g.getImageData(x0, y0, 1, 1).data; const c = '#' + hex2(d[0]) + hex2(d[1]) + hex2(d[2]); if (e.button === 2) st.bg = c; else st.fg = c; } st.tool = st.prev || 'pencil'; os.sound.play('click'); sync(); return; }
      if (tool === 'fill') { if (inside([x0, y0])) { snapshot(); flood(x0, y0, col); os.sound.play('click'); } return; }
      snapshot();
      const r = radius();
      const plot = tool === 'pencil' ? (c, x, y) => { c.fillStyle = col; c.fillRect(x, y, 1, 1); } : tool === 'brush' ? (c, x, y) => dot(c, x, y, Math.max(1, r), col) : (c, x, y) => block(c, x, y, r + 2, tool === 'eraser' ? (e.button === 2 ? st.fg : st.bg) : alt);
      const free = tool === 'pencil' || tool === 'brush' || tool === 'eraser';
      if (free) plot(g, x0, y0);
      let lx = x0, ly = y0;
      const move = (ev) => {
        let [x, y] = at(ev); pos = [x, y];
        if (free) { seg(g, lx, ly, x, y, plot); lx = x; ly = y; }
        else { [x, y] = constrain(tool, x0, y0, x, y, ev.shiftKey); og.clearRect(0, 0, st.w, st.h); shape(og, tool, x0, y0, x, y, col); lx = x; ly = y; }
        status(free ? null : `${Math.abs(lx - x0) + 1} x ${Math.abs(ly - y0) + 1}`);
      };
      const up = (ev) => {
        removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
        if (!free) { og.clearRect(0, 0, st.w, st.h); if (ev.type === 'pointerup') shape(g, tool, x0, y0, lx, ly, col); else { const img = st.undo.pop(); if (img) g.putImageData(img, 0, 0); } }
        status();
      };
      addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
    });
    area.addEventListener('pointermove', (e) => { const p = at(e); pos = inside(p) ? p : null; if (!e.buttons) status(); });
    area.addEventListener('pointerleave', () => { pos = null; status(); });

    // ---- files ----------------------------------------------------------------------------------------------------------
    function loadUrl(url, path) {
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const k = Math.min(1, MAX_W / img.naturalWidth, MAX_H / img.naturalHeight); const w = Math.max(1, Math.round(img.naturalWidth * k)), hh = Math.max(1, Math.round(img.naturalHeight * k));
          resize(w, hh, false); g.imageSmoothingEnabled = k < 1; g.drawImage(img, 0, 0, w, hh);
          st.undo.length = st.redo.length = 0; st.dirty = false; st.path = path || null;
          setZoom(w <= 48 ? 8 : w <= 120 ? 4 : w <= 240 ? 2 : 1); status(k < 1 ? `Scaled to ${w} x ${hh} to fit the drawing board.` : null); resolve(true);
        };
        img.onerror = () => { os.dialog.alert({ title: 'Chad Paint', icon: 'warning', parent: win, text: `${path ? fs.basename(path) : 'That picture'} would not open. Chad Paint reads pictures, not whatever that is.` }); resolve(false); };
        img.src = os.assetUrl(url);
      });
    }
    function load(path) {
      let en = null; try { en = fs.stat(path); } catch { en = null; }
      if (!en || en.type !== 'file' || !en.meta?.url) { os.dialog.alert({ title: 'Chad Paint', icon: 'warning', parent: win, text: `${fs.basename(path)}\n\nThere is no picture in that file. Try a logo.bmp from any work folder, or the storyboard in My Documents.` }); return Promise.resolve(false); }
      return loadUrl(en.meta.url, en.path);
    }
    function encode() {
      let url = canvas.toDataURL('image/png'), kind = 'PNG';
      if (url.length > 180000) { url = canvas.toDataURL('image/jpeg', 0.82); kind = 'JPEG'; }
      if (url.length > 330000) { url = canvas.toDataURL('image/jpeg', 0.55); }
      return { url, kind };
    }
    function write(path) {
      try {
        const { url, kind } = encode();
        const keep = fs.exists(path) ? { ...(fs.stat(path).meta || {}) } : {}; delete keep.projectId; delete keep.logo;
        fs.write(path, '', { meta: { ...keep, url, paint: true } });
        st.path = fs.real(path); st.dirty = false; sync(); status(`Saved ${fs.basename(st.path)} (${kit.fmtBytes(Math.round(url.length * 0.74))}, ${kind} inside).`); os.sound.play('click'); return true;
      } catch (e) { os.dialog.alert({ title: 'Chad Paint', icon: 'error', parent: win, text: `Cannot save ${kit.explain(e, path)}${e?.code === 'EACCES' ? '\n\nUse Save As and keep your version in My Documents.' : ''}` }); return false; }
    }
    const writable = () => { try { return !!st.path && /^c:/i.test(st.path) && !fs.stat(st.path)?.attrs?.readonly && /^data:/.test(fs.stat(st.path)?.meta?.url || ''); } catch { return false; } };
    async function saveAs() {
      const base = st.path ? kit.splitName(fs.basename(st.path))[0] : 'untitled';
      const p = await os.dialog.saveFile({ title: 'Save As', parent: win, dir: writable() ? fs.dirname(st.path) : 'C:\\My Documents', name: `${base}.bmp`, filters: FILTERS });
      return p ? write(p) : false;
    }
    const save = () => (writable() ? write(st.path) : saveAs());
    async function settle() {
      if (!st.dirty) return true;
      const r = await os.dialog.confirm({ title: 'Chad Paint', icon: 'warning', parent: win, text: `Save changes to ${name()}?`, buttons: ['Yes', 'No', 'Cancel'] });
      if (r === 'Yes') return save();
      return r === 'No';
    }
    async function open() { if (!(await settle())) return; const p = await os.dialog.openFile({ title: 'Open', parent: win, dir: st.path ? fs.dirname(st.path) : 'C:\\My Documents', filters: [FILTERS[1], FILTERS[0]] }); if (p) await load(p); }
    function transform(fn) { snapshot(); const img = g.getImageData(0, 0, st.w, st.h); fn(img.data, st.w, st.h); g.putImageData(img, 0, 0); }
    const flipH = (d, w, hh) => { for (let y = 0; y < hh; y++) for (let x = 0; x < w >> 1; x++) { const a = (y * w + x) * 4, b = (y * w + (w - 1 - x)) * 4; for (let k = 0; k < 4; k++) { const t = d[a + k]; d[a + k] = d[b + k]; d[b + k] = t; } } };
    const flipV = (d, w, hh) => { for (let y = 0; y < hh >> 1; y++) for (let x = 0; x < w; x++) { const a = (y * w + x) * 4, b = ((hh - 1 - y) * w + x) * 4; for (let k = 0; k < 4; k++) { const t = d[a + k]; d[a + k] = d[b + k]; d[b + k] = t; } } };
    const invert = (d) => { for (let i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; } };
    async function attributes() {
      const v = await os.dialog.prompt({ title: 'Attributes', text: `Width x height in pixels (up to ${MAX_W} x ${MAX_H}):`, value: `${st.w} x ${st.h}`, parent: win });
      const m = /(\d+)\D+(\d+)/.exec(v || ''); if (!m) return;
      snapshot(); resize(Number(m[1]), Number(m[2]), true);
    }

    const menubar = [
      { label: '&File', items: () => [
        { label: '&New', shortcut: 'Ctrl+N', action: async () => { if (await settle()) blank(); } }, { label: '&Open...', shortcut: 'Ctrl+O', action: open },
        { label: '&Save', shortcut: 'Ctrl+S', action: save }, { label: 'Save &As...', action: saveAs }, { separator: true },
        { label: 'Set as &Wallpaper', action: async () => { if ((st.dirty || !st.path) && !(await save())) return; kit.setWallpaper(fs.stat(st.path)); status('It is on the desktop now.'); } },
        { label: 'Show in &Folder', disabled: !st.path || !os.apps.has('explorer'), action: () => os.launch('explorer', { path: st.path }) }, { separator: true }, { label: 'E&xit', action: () => win.close() }] },
      { label: '&Edit', items: () => [
        { label: '&Undo', shortcut: 'Ctrl+Z', disabled: !st.undo.length, action: () => restore(st.undo, st.redo) }, { label: '&Redo', shortcut: 'Ctrl+Y', disabled: !st.redo.length, action: () => restore(st.redo, st.undo) }, { separator: true },
        { label: '&Clear Image', shortcut: 'Ctrl+Del', action: () => { snapshot(); g.fillStyle = st.bg; g.fillRect(0, 0, st.w, st.h); } }] },
      { label: '&View', items: () => [1, 2, 4, 8].map((z) => ({ label: `Zoom &${z}x`, radio: true, checked: st.zoom === z, action: () => setZoom(z) })) },
      { label: '&Image', items: () => [
        { label: 'Flip &Horizontal', action: () => transform(flipH) }, { label: 'Flip &Vertical', action: () => transform(flipV) }, { label: '&Invert Colours', shortcut: 'Ctrl+I', action: () => transform(invert) }, { separator: true },
        { label: '&Attributes...', shortcut: 'Ctrl+E', action: attributes }] },
      { label: '&Help', items: () => { const p = P[Math.floor(Math.random() * P.length)]; const logo = p && os.works?.dirOf(p) ? os.works.dirOf(p) + '\\logo.bmp' : null; return [
        { label: '&How to hold the mouse', action: () => os.dialog.alert({ title: 'Chad Paint Help', icon: 'info', parent: win, text: 'Left button paints in the foreground colour, right button in the background colour. The same goes for the palette.\n\nShift keeps lines straight and shapes square. Ctrl+Z is forgiving, fourteen times.\n\nSave puts a .bmp in My Documents. File > Set as Wallpaper commits to it.' }) },
        logo && fs.isFile(logo) && { label: `&Deface a logo: ${p.name}`, icon: os.icons.project(p, 16), action: async () => { if (await settle()) load(logo); } }, { separator: true },
        { label: '&About Chad Paint', action: () => os.dialog.alert({ title: 'About Chad Paint', icon: 'paint', parent: win, text: `Chad Paint\nChadows 95\n\n28 colours, 8 tools, 0 layers.\n\nEvery work in C:\\Projects has a logo.bmp. They are read-only, but Save As is not, and all ${P.length} of them open here.` }) }].filter(Boolean); } },
    ];
    win = os.wm.create({ title: 'untitled.bmp - Chad Paint', icon: 'paint', appId: 'paint', className: 'pt-window', width: 540, height: 436, minWidth: 360, minHeight: 300, menubar, statusbar: ['', '', '', ''], content, onClose: () => settle() });
    win.canvas = canvas; win.load = load; Object.defineProperty(win, 'path', { get: () => st.path });
    win.on('key', (e) => {
      const t = e.target; if (t && t.tagName === 'INPUT' && t.type === 'text') return;
      const k = e.key.toLowerCase(), ctrl = e.ctrlKey && !e.altKey;
      if (ctrl && k === 'z') { e.preventDefault(); restore(st.undo, st.redo); } else if (ctrl && k === 'y') { e.preventDefault(); restore(st.redo, st.undo); }
      else if (ctrl && k === 's') { e.preventDefault(); save(); } else if (ctrl && k === 'o') { e.preventDefault(); open(); } else if (ctrl && k === 'n') { e.preventDefault(); settle().then((ok) => { if (ok) blank(); }); }
      else if (ctrl && k === 'i') { e.preventDefault(); transform(invert); } else if (ctrl && k === 'e') { e.preventDefault(); attributes(); }
      else if (ctrl && k === 'delete') { e.preventDefault(); snapshot(); g.fillStyle = st.bg; g.fillRect(0, 0, st.w, st.h); }
      else if (!ctrl && !e.altKey && k.length === 1) { const i = 'pbefklro'.indexOf(k); if (i >= 0) { e.preventDefault(); setTool(TOOLS[i][0]); } }
    });
    win.on('close', () => { st.undo.length = st.redo.length = 0; });
    blank();
    const path = args.path || (args.argv && args.argv[0]) || null;
    if (path) load(path);
    return win;
  }

  os.registerApp({ id: 'paint', name: 'Chad Paint', icon: 'paint', exe: 'CHPAINT.EXE', startMenu: 'Programs/Accessories', launch });
}
