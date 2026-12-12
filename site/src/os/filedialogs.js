// Chadows 95 — common file UI. Loaded by the kernel before the apps (install), and imported directly by the
// file-centric apps (fileKit) so Explorer, the Recycle Bin, Find and the Open / Save dialogs share one list component.
//
//   os.dialog.openFile({ title, dir, filters: [{ name: 'Text Documents', ext: ['txt'] }], parent }) → Promise<path | null>
//   os.dialog.saveFile({ title, dir, name, filters, parent })                                      → Promise<path | null>
//
//   const kit = fileKit(os, ctx)        (also os.files)
//   kit.createFileView({ view, columns, multi, onOpen, onSelect, onContext, onRename, onDrop, emptyText })
//       → { el, setItems(items), setView('large' | 'list' | 'details'), view, items, selected(), select(keys, focusKey),
//           selectAll(), focus(), handleKey(e) → bool, startRename(key), sortBy(col, dir?), sort, reveal(key) }
//       item = { key, name, path?, isDir?, icon, icon32, badge?, cells: {colId: text}, sortKeys: {colId: value}, cut?, extra?, tip?, dropPath? }
//   kit.entryItem(fsEntry)              → item for a filesystem entry
//   kit.typeName(entry)  kit.iconFor(entry, size)  kit.sizeOf(entry)  kit.fmtSize(n)  kit.fmtBytes(n)  kit.fmtDate(d)
//   kit.driveName(drive)                → 'Chadows95 (C:)'
//   kit.uniqueName(dir, base, ext)      → a name that does not exist in dir yet
//   kit.explain(error, path)            → a sentence for an FsError
//   kit.recycle(paths, { parent, permanent, ask }) → Promise<bool>     delete to C:\Recycled (or for good)
//   kit.bin.{dir, items(), restore(names), empty(parent), count()}
//   kit.transfer(paths, destDir, 'copy' | 'move', parent)   kit.paste(destDir, parent)   kit.canPaste()
//   kit.properties(pathOrDriveLetter, parent)               the Properties dialog (gains a Project tab for works)
//   kit.tool(icon, tip, onclick, { label, id })             a .w95-tool toolbar button
//   kit.openWith(entry)                 → context-menu items for "Open with"
//
// Toolbar glyphs registered here (16 px, original): tb-up tb-cut tb-copy tb-paste tb-delete tb-props tb-large tb-list
// tb-details tb-tree tb-newfolder tb-back tb-fwd tb-home tb-refresh tb-stop tb-undo tb-zoomin tb-zoomout tb-fit tb-save.

const BIN = 'C:\\Recycled';
const MY_COMPUTER = 'My Computer';
const kits = new WeakMap();

const TYPE_NAMES = {
  txt: 'Text Document', md: 'Markdown Document', log: 'Log File', ini: 'Configuration Settings', inf: 'Setup Information', bat: 'Chad-DOS Batch File',
  sys: 'System File', dll: 'Application Extension', vxd: 'Virtual Device Driver', 386: 'Virtual Device Driver', drv: 'Device Driver', exe: 'Application', com: 'Application',
  bmp: 'Bitmap Image', jpg: 'JPEG Image', jpeg: 'JPEG Image', png: 'PNG Image', gif: 'GIF Image', webp: 'WebP Image', ico: 'Icon',
  url: 'Internet Shortcut', lnk: 'Shortcut', htm: 'Web Page', html: 'Web Page', mp4: 'Video Clip', webm: 'Video Clip', avi: 'Video Clip', mov: 'Video Clip',
  wav: 'Wave Sound', ogg: 'Ogg Sound', mp3: 'MP3 Sound', mid: 'MIDI Sequence', swp: 'Swap File', tmp: 'Temporary File', dat: 'Data File', json: 'JSON File', py: 'Python Script', js: 'JavaScript File', css: 'Style Sheet',
};
const DRIVE_TYPES = { hd: 'Local Disk', cd: 'CD-ROM Disc', floppy: '3½ Inch Floppy Disk' };
const DRIVE_ICONS = { hd: 'drive-hd', cd: 'drive-cd', floppy: 'drive-floppy' };
export const IMAGE_EXT = ['bmp', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'ico'];
export const MEDIA_EXT = ['mp4', 'webm', 'ogg', 'mp3', 'wav', 'mid', 'avi', 'mov'];
export const TEXT_EXT = ['txt', 'ini', 'log', 'bat', 'sys', 'inf', 'cfg', 'nfo', 'diz', 'json', 'js', 'css', 'py', 'dat', 'tmp'];

export function fileKit(os, ctx = {}) {
  if (kits.has(os)) return kits.get(os);
  const h = os.h, fs = os.fs, ui = os.ui, S = os.settings;
  const lc = (s) => String(s || '').toLowerCase();
  const isRoot = (p) => /^[a-z]:\\?$/i.test(String(p || ''));
  const inBin = (p) => lc(p).startsWith(lc(BIN) + '\\');
  const projectOf = (id) => ctx.byId?.[id] || (ctx.PROJECTS || []).find((p) => p.id === id) || null;

  // ---- toolbar glyphs ---------------------------------------------------------------------------------------------
  const K = '#000000', W = '#ffffff', G = '#808080', LG = '#c0c0c0', NV = '#000080', YL = '#f6d466', YD = '#b88c2a', GR = '#008000', LM = '#00c000', RD = '#c00000', BL = '#0000c0', CY = '#00a0a0';
  const glyph = (name, draw) => os.icons.register(name, (c, size) => {
    const k = size / 16;
    const R = (x, y, w, hh, col) => { c.fillStyle = col; c.fillRect(Math.round(x * k), Math.round(y * k), Math.max(1, Math.round(w * k)), Math.max(1, Math.round(hh * k))); };
    const L = (x0, y0, x1, y1, col) => { const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy, x = x0, y = y0; for (;;) { R(x, y, 1, 1, col); if (x === x1 && y === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x += sx; } if (e2 <= dx) { e += dx; y += sy; } } };
    const B = (x, y, w, hh, col, fill) => { if (fill) R(x, y, w, hh, fill); R(x, y, w, 1, col); R(x, y + hh - 1, w, 1, col); R(x, y, 1, hh, col); R(x + w - 1, y, 1, hh, col); };
    draw(R, L, B);
  });
  const folderGlyph = (R, L, B, x = 1, y = 4) => { R(x, y, 6, 2, YD); B(x, y + 1, 13, 9, K, YL); R(x + 1, y + 2, 11, 1, '#fff3b4'); R(x + 1, y, 4, 1, K); R(x, y, 1, 2, K); R(x + 5, y, 1, 1, K); };
  const page = (R, L, B, x, y, w, hh) => { B(x, y, w, hh, K, W); };
  glyph('tb-up', (R, L, B) => { folderGlyph(R, L, B, 1, 5); R(9, 2, 1, 7, GR); L(9, 1, 6, 4, GR); L(9, 1, 12, 4, GR); R(8, 3, 3, 1, LM); R(7, 4, 5, 1, GR); R(9, 2, 1, 6, LM); R(5, 8, 5, 1, GR); });
  glyph('tb-cut', (R, L) => { L(5, 1, 9, 9, K); L(10, 1, 6, 9, K); L(6, 1, 10, 9, G); for (const x of [3, 9]) { R(x + 1, 10, 2, 1, NV); R(x, 11, 1, 3, NV); R(x + 3, 11, 1, 3, NV); R(x + 1, 14, 2, 1, NV); } });
  glyph('tb-copy', (R, L, B) => { page(R, L, B, 1, 1, 8, 10); R(3, 3, 4, 1, G); R(3, 5, 4, 1, G); R(3, 7, 3, 1, G); page(R, L, B, 6, 5, 9, 10); R(8, 7, 5, 1, NV); R(8, 9, 5, 1, NV); R(8, 11, 4, 1, NV); });
  glyph('tb-paste', (R, L, B) => { B(1, 2, 11, 12, K, '#a05a14'); R(4, 1, 5, 3, G); R(5, 0, 3, 1, K); R(4, 3, 5, 1, K); page(R, L, B, 6, 6, 9, 9); R(8, 8, 5, 1, NV); R(8, 10, 5, 1, NV); R(8, 12, 3, 1, NV); });
  glyph('tb-delete', (R, L) => { for (const o of [0, 1]) { L(3 + o, 3, 11 + o, 12, RD); L(11 + o, 3, 3 + o, 12, RD); } L(4, 3, 12, 12, '#ff5050'); });
  glyph('tb-props', (R, L, B) => { page(R, L, B, 2, 1, 11, 14); R(4, 4, 2, 2, RD); R(7, 4, 4, 1, G); R(4, 7, 2, 2, BL); R(7, 8, 4, 1, G); R(4, 10, 2, 2, GR); R(7, 11, 4, 1, G); });
  glyph('tb-large', (R, L, B) => { for (const [x, y] of [[1, 1], [9, 1], [1, 9], [9, 9]]) { B(x, y, 6, 6, K, YL); R(x + 1, y + 1, 4, 1, W); } });
  glyph('tb-list', (R, L, B) => { for (const x of [1, 9]) for (const y of [1, 5, 9, 13]) { R(x, y, 2, 2, NV); R(x + 3, y, 3, 2, K); } });
  glyph('tb-details', (R) => { for (const y of [1, 5, 9, 13]) { R(1, y, 2, 2, NV); R(4, y, 4, 1, K); R(9, y, 3, 1, G); R(13, y, 2, 1, G); } R(0, 3, 16, 1, LG); });
  glyph('tb-tree', (R, L, B) => { B(1, 1, 5, 4, K, YL); R(3, 5, 1, 8, G); R(3, 8, 5, 1, G); R(3, 12, 5, 1, G); B(8, 6, 6, 4, K, YL); B(8, 11, 6, 4, K, W); });
  glyph('tb-newfolder', (R, L, B) => { folderGlyph(R, L, B, 0, 5); R(11, 0, 1, 5, K); R(9, 2, 5, 1, K); L(9, 0, 13, 4, '#e0a000'); L(13, 0, 9, 4, '#e0a000'); R(11, 2, 1, 1, W); });
  const arrow = (R, dir, col, hi) => { const X = (x, w = 1) => (dir > 0 ? x : 16 - x - w); for (let i = 0; i < 6; i++) R(X(8 + i), 2 + i, 1, 12 - 2 * i, col); R(X(2, 6), 6, 6, 4, col); R(X(2, 6), 6, 6, 1, hi); for (let i = 0; i < 6; i++) R(X(8 + i), 2 + i, 1, 1, hi); };
  glyph('tb-back', (R) => arrow(R, -1, GR, LM));
  glyph('tb-fwd', (R) => arrow(R, 1, GR, LM));
  glyph('tb-home', (R, L, B) => { B(3, 7, 10, 8, K, W); for (let i = 0; i < 7; i++) R(8 - i, 1 + i, 2 * i, 1, RD); L(7, 1, 1, 7, K); L(8, 1, 14, 7, K); R(1, 8, 14, 1, K); B(7, 10, 3, 5, K, '#a05a14'); R(11, 2, 2, 4, K); });
  glyph('tb-refresh', (R, L, B) => { page(R, L, B, 3, 1, 10, 14); L(5, 9, 5, 6, GR); L(5, 6, 8, 5, GR); L(8, 5, 10, 6, GR); R(10, 4, 1, 4, GR); R(8, 7, 3, 1, GR); L(10, 9, 10, 11, BL); L(10, 11, 7, 12, BL); L(7, 12, 5, 11, BL); });
  glyph('tb-stop', (R) => { for (let i = 0; i < 4; i++) { R(5 - i, 1 + i, 6 + 2 * i, 1, RD); R(5 - i, 14 - i, 6 + 2 * i, 1, RD); } R(1, 5, 14, 6, RD); R(4, 7, 8, 2, W); });
  glyph('tb-undo', (R, L) => { L(3, 6, 7, 2, NV); L(3, 6, 7, 10, NV); R(3, 6, 8, 1, NV); R(4, 5, 3, 3, NV); L(11, 6, 13, 8, NV); R(13, 8, 1, 3, NV); L(13, 11, 11, 13, NV); R(6, 13, 5, 1, NV); });
  const lens = (R, L, B) => { for (const [x, y, w] of [[4, 1, 5], [2, 2, 9], [1, 4, 11], [2, 9, 9], [4, 10, 5]]) R(x, y, w, 1, K); R(1, 4, 1, 5, K); R(11, 4, 1, 5, K); R(2, 3, 1, 6, K); R(10, 3, 1, 6, K); R(3, 2, 7, 8, '#bfe8ff'); R(2, 4, 9, 4, '#bfe8ff'); for (const o of [0, 1]) L(10 + o, 10, 14, 14 - o, K); L(11, 10, 14, 13, YD); };
  glyph('tb-zoomin', (R, L, B) => { lens(R, L, B); R(4, 5, 5, 1, NV); R(6, 3, 1, 5, NV); });
  glyph('tb-zoomout', (R, L, B) => { lens(R, L, B); R(4, 5, 5, 1, NV); });
  glyph('tb-fit', (R, L, B) => { B(1, 2, 14, 12, K, W); R(3, 4, 10, 8, CY); for (const [x, y, dx, dy] of [[2, 3, 1, 1], [13, 3, -1, 1], [2, 12, 1, -1], [13, 12, -1, -1]]) { R(x, y, 1, 1, K); R(x + dx, y, 1, 1, K); R(x, y + dy, 1, 1, K); } });
  glyph('tb-save', (R, L, B) => { B(1, 1, 14, 14, K, '#2848b8'); R(4, 2, 8, 5, LG); R(9, 3, 2, 3, '#2848b8'); R(3, 9, 10, 5, W); R(5, 11, 6, 1, G); R(14, 1, 1, 1, LG); });

  // ---- formatting ---------------------------------------------------------------------------------------------------
  const nf = (n) => Math.round(n).toLocaleString('en-US');
  const fmtSize = (n) => (n <= 0 ? '0KB' : `${nf(Math.max(1, Math.ceil(n / 1024)))}KB`);
  const fmtBytes = (n) => (n < 1024 ? `${nf(n)} ${Math.round(n) === 1 ? 'byte' : 'bytes'}` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 2 : 1)}KB` : n < 1073741824 ? `${(n / 1048576).toFixed(n < 10485760 ? 2 : 1)}MB` : `${(n / 1073741824).toFixed(2)}GB`);
  const fmtDate = (d) => { try { return `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(2)} ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`; } catch { return ''; } };
  const sizeOf = (en) => { if (!en || en.type !== 'file') return 0; if (!en.size && typeof en.meta?.url === 'string' && en.meta.url.startsWith('data:')) return Math.round(en.meta.url.length * 0.74); return en.size || 0; };
  function typeName(en) {
    if (!en) return '';
    if (en.type === 'dir') return isRoot(en.path) ? 'Drive' : 'File Folder';
    if (en.meta?.shortcut || en.meta?.target || (en.meta?.run && en.ext !== 'exe')) return 'Shortcut';
    return TYPE_NAMES[en.ext] || (en.ext ? `${en.ext.toUpperCase()} File` : 'File');
  }
  function iconFor(en, size = 16) {
    if (!en) return os.icons.url('file', size);
    if (en.meta?.icon) return os.icons.url(en.meta.icon, size);
    if (en.type === 'dir') {
      if (lc(en.path) === lc(BIN)) return os.icons.url(binCount() ? 'recycle-full' : 'recycle-empty', size);
      if (isRoot(en.path)) { const d = fs.drives().find((x) => lc(x.letter) === lc(en.path.slice(0, 2))); return os.icons.url(DRIVE_ICONS[d?.type] || 'drive-hd', size); }
      return os.icons.url('folder', size);
    }
    if (en.meta?.sound) return os.icons.url('file-audio', size);
    return os.icons.url(os.icons.forEntry(en), size);
  }
  const displayName = (en) => (en.ext === 'lnk' ? en.name.replace(/\.lnk$/i, '') : en.name);
  const driveName = (d) => `${d.label ? d.label[0] + d.label.slice(1).toLowerCase().replace(/_(\w)/g, (m, c) => '_' + c.toUpperCase()) : DRIVE_TYPES[d.type] === DRIVE_TYPES.floppy ? '3½ Floppy' : 'Disk'} (${d.letter})`;
  function uniqueName(dir, base, ext = '') {
    let n = base + ext, i = 2;
    while (fs.exists(fs.join(dir, n))) n = `${base} (${i++})${ext}`;
    return n;
  }
  const splitName = (name) => { const i = name.lastIndexOf('.'); return i > 0 ? [name.slice(0, i), name.slice(i)] : [name, '']; };
  function explain(e, path = '') {
    const name = fs.basename(path) || path;
    if (e?.code === 'EACCES') {
      if (/^d:/i.test(path)) return `${name}: the disk is write-protected.\n\nIt is a CD. They were like that. Copy it to C: first.`;
      if (lc(path).startsWith(lc('C:\\Projects'))) return `${name}: access is denied.\n\nThe works are load-bearing. Copy this somewhere else (My Documents is free) and do what you like to the copy.`;
      return `${name}: access is denied.\n\nChadows needs that one where it is.`;
    }
    if (e?.code === 'EEXIST') return `${name}: something with that name is already there.`;
    if (e?.code === 'EINVAL') return `A file name cannot contain any of these characters:\n\n        \\ / : * ? " < > |`;
    if (e?.code === 'ENOENT') return `${name}: it is not there any more.`;
    if (e?.code === 'ENAMETOOLONG') return 'That name is too long. 255 characters is the limit, and nobody will read past 30.';
    if (e?.code === 'ENOSPC') return `${name}: the disk is full.\n\nChadows keeps what you save inside this browser, and that space has run out. Save over an old file instead of making a new one.`;
    return e?.message || String(e);
  }

  // ---- Recycle Bin bookkeeping (where things came from lives in settings, so it survives a reload) ----------------------
  const binIndex = () => ({ ...(S.get('recycle.index', {}) || {}) });
  const binCount = () => { try { return fs.isDir(BIN) ? fs.list(BIN).length : 0; } catch { return 0; } };
  const bin = {
    dir: BIN, count: binCount,
    items() {
      const idx = binIndex(); let list = [];
      try { list = fs.list(BIN); } catch { list = []; }
      return list.map((en) => { const rec = idx[lc(en.name)] || null; return { entry: en, from: rec?.from || `C:\\Chadows\\Desktop\\${en.name}`, when: rec?.when ? new Date(rec.when) : en.mtime }; });
    },
    restore(names) {
      const idx = binIndex(); let n = 0; const errs = [];
      for (const name of names) {
        const src = fs.join(BIN, name); if (!fs.exists(src)) continue;
        const rec = idx[lc(name)]; let dest = rec?.from || `C:\\Chadows\\Desktop\\${name}`;
        try {
          const dir = fs.dirname(dest); if (!fs.isDir(dir)) fs.mkdir(dir, { recursive: true });
          if (fs.exists(dest)) { const [b, x] = splitName(fs.basename(dest)); dest = fs.join(dir, uniqueName(dir, `${b} (restored)`, x)); }
          fs.mv(src, dest); delete idx[lc(name)]; n++;
        } catch (e) { errs.push(explain(e, src)); }
      }
      S.set('recycle.index', idx);
      if (n) os.sound.play('restore');
      if (errs.length) os.dialog.alert({ title: 'Restore', icon: 'error', text: errs.slice(0, 3).join('\n\n') });
      return n;
    },
    async empty(parent = null) {
      const n = binCount();
      if (!n) { os.sound.play('ding'); return false; }
      const r = await os.dialog.confirm({ title: 'Confirm Multiple File Delete', icon: 'recycle-full', parent, text: n === 1 ? 'Are you sure you want to delete the one thing in the Recycle Bin? There is no bin behind the bin.' : `Are you sure you want to delete these ${n} items? There is no bin behind the bin.` });
      if (r !== 'Yes') return false;
      for (const en of fs.list(BIN)) { try { fs.rm(en.path, { recursive: true }); } catch { /* leave it */ } }
      S.set('recycle.index', {});
      os.sound.play('recycle');
      return true;
    },
  };

  async function recycle(paths, { parent = null, permanent = false, ask = true } = {}) {
    paths = [...new Set((paths || []).filter((p) => { try { return fs.exists(p) && !isRoot(p); } catch { return false; } }))];
    if (!paths.length) return false;
    const perm = permanent || !fs.isDir(BIN) || paths.every(inBin) || paths.some((p) => !/^c:/i.test(p));
    if (paths.some((p) => lc(p) === lc(BIN))) { os.dialog.alert({ title: 'Recycle Bin', icon: 'warning', parent, text: 'You cannot throw the bin in the bin. People have tried.' }); return false; }
    if (ask) {
      const one = paths.length === 1 ? fs.stat(paths[0]) : null;
      const what = one ? `'${displayName(one)}'` : `these ${paths.length} items`;
      const title = one ? (one.type === 'dir' ? 'Confirm Folder Delete' : 'Confirm File Delete') : 'Confirm Multiple File Delete';
      const text = perm ? `Are you sure you want to delete ${what}? This one does not go to the Recycle Bin.` : one?.type === 'dir' ? `Are you sure you want to remove the folder ${what} and move all its contents to the Recycle Bin?` : `Are you sure you want to send ${what} to the Recycle Bin?`;
      const r = await os.dialog.confirm({ title, icon: perm ? 'warning' : 'recycle-full', parent, text });
      if (r !== 'Yes') return false;
    }
    const idx = binIndex(); let ok = 0; const errs = [];
    for (const p of paths) {
      try {
        if (perm) { fs.rm(p, { recursive: true }); if (inBin(p)) delete idx[lc(fs.basename(p))]; }
        else { const [b, x] = splitName(fs.basename(p)); const name = uniqueName(BIN, b, x); fs.mv(p, fs.join(BIN, name)); idx[lc(name)] = { from: fs.normalize(p), when: Date.now() }; }
        ok++;
      } catch (e) { errs.push(explain(e, p)); }
    }
    S.set('recycle.index', idx);
    if (ok) os.sound.play('recycle');
    if (errs.length) await os.dialog.alert({ title: 'Error Deleting File', icon: 'error', parent, text: `Cannot delete ${errs.slice(0, 3).join('\n\n')}${errs.length > 3 ? `\n\n…and ${errs.length - 3} more.` : ''}` });
    return ok > 0;
  }

  async function transfer(paths, destDir, op = 'move', parent = null) {
    if (lc(destDir) === lc(BIN)) return recycle(paths, { parent });
    let done = 0; const errs = [];
    for (const p of paths) {
      try {
        if (!fs.exists(p)) continue;
        const name = fs.basename(p); const [b, x] = splitName(name); const sameDir = lc(fs.dirname(p)) === lc(fs.normalize(destDir));
        if (lc(fs.normalize(destDir) + '\\').startsWith(lc(fs.normalize(p)) + '\\')) { errs.push(`${name}: the destination folder is inside the thing you are moving. Even this computer notices that.`); continue; }
        if (op === 'move') {
          if (sameDir) continue;
          let target = fs.join(destDir, name);
          if (fs.exists(target)) {
            const r = await os.dialog.confirm({ title: 'Confirm File Replace', icon: 'warning', parent, text: `This folder already contains '${name}'.\n\nReplace it with the one you are moving?`, buttons: ['Yes', 'No'] });
            if (r !== 'Yes') continue;
            if (fs.isDir(target)) target = fs.join(destDir, uniqueName(destDir, b, x)); else fs.rm(target);
          }
          fs.mv(p, target);
        } else {
          let target = fs.join(destDir, name);
          if (fs.exists(target)) target = fs.join(destDir, uniqueName(destDir, sameDir ? `Copy of ${b}` : b, x));
          fs.cp(p, target);
        }
        done++;
      } catch (e) { errs.push(explain(e, e?.code === 'EACCES' && op !== 'move' ? fs.join(destDir, fs.basename(p)) : p)); }
    }
    if (done) os.sound.play('click');
    if (errs.length) await os.dialog.alert({ title: op === 'move' ? 'Error Moving File' : 'Error Copying File', icon: 'error', parent, text: `Cannot ${op} ${errs.slice(0, 3).join('\n\n')}` });
    return done > 0;
  }
  const canPaste = () => { const c = os.clipboard.get(); return c?.type === 'files' && (c.paths || []).some((p) => fs.exists(p)); };
  async function paste(destDir, parent = null) {
    const c = os.clipboard.get(); if (c?.type !== 'files') return false;
    const ok = await transfer(c.paths, destDir, c.op === 'cut' ? 'move' : 'copy', parent);
    if (c.op === 'cut') os.clipboard.clear();
    return ok;
  }

  // ---- list items -------------------------------------------------------------------------------------------------
  function entryItem(en) {
    const isDir = en.type === 'dir'; const size = sizeOf(en); const proj = isDir && en.meta?.projectId ? projectOf(en.meta.projectId) : null;
    return {
      key: lc(en.path), name: displayName(en), path: en.path, isDir, entry: en,
      icon: iconFor(en, 16), icon32: iconFor(en, 32), badge: proj ? os.icons.project(proj, 16) : (en.ext === 'lnk' || en.ext === 'url' || en.meta?.shortcut) ? os.icons.url('shortcut', 32) : null, badgeKind: proj ? 'tile' : 'link',
      cells: { size: isDir ? '' : fmtSize(size), type: typeName(en), modified: fmtDate(en.mtime) },
      sortKeys: { size, type: (isDir ? ' ' : '') + typeName(en), modified: +en.mtime },
      dropPath: isDir ? en.path : null,
      tip: proj ? `${proj.name}\n${proj.type} · ${proj.status}` : null,
    };
  }
  const FILE_COLUMNS = [{ id: 'name', label: 'Name', width: 180 }, { id: 'size', label: 'Size', width: 54, align: 'right' }, { id: 'type', label: 'Type', width: 122, pad: true }, { id: 'modified', label: 'Modified', width: 106 }];

  // ---- where a dragged file may land ----------------------------------------------------------------------------------
  // Anything carrying data-drop (folders in a list, tree rows, the open folder itself), plus the desktop: its Recycle Bin
  // icon, any folder or folder shortcut sitting on it, and the bare wallpaper (which is C:\Chadows\Desktop).
  const DESK = 'C:\\Chadows\\Desktop';
  function dropTargetAt(ev) {
    const hit = document.elementFromPoint(ev.clientX, ev.clientY); if (!hit || !os.root.contains(hit)) return null;
    const marked = hit.closest('[data-drop]'); if (marked) return marked.dataset.drop ? { el: marked, path: marked.dataset.drop } : null;
    const desk = hit.closest('.os-desktop'); if (!desk) return null;
    const icon = hit.closest('.os-icon');
    if (icon) {
      const label = icon.querySelector('.os-icon-label')?.textContent || '';
      if (os.apps.has('recycle') && label === (os.apps.get('recycle').desktop?.label || 'Recycle Bin') && fs.isDir(BIN)) return { el: icon, path: BIN };
      try { const en = fs.list(DESK).find((x) => (x.meta?.label || displayName(x)) === label); const to = en ? (en.type === 'dir' ? en.path : en.meta?.target) : null; if (to && fs.isDir(to)) return { el: icon, path: fs.real(to) }; } catch { /* no desktop folder */ }
      return null;
    }
    return fs.isDir(DESK) ? { el: desk, path: DESK } : null;
  }

  // ---- the list component --------------------------------------------------------------------------------------------
  function createFileView(o = {}) {
    let view = o.view || 'large', columns = o.columns || FILE_COLUMNS, items = [], order = [];
    const sel = new Set(); let focusKey = null, anchorKey = null, renameT = 0, typed = '', typedT = 0;
    const sort = { col: o.sortCol || 'name', dir: o.sortDir || 1 };
    const els = new Map();
    const head = h('div', { class: 'fv-head' });
    const body = h('div', { class: 'fv-body' });
    const el = h('div', { class: `fv fv-${view}`, tabindex: '0' }, head, body);
    const api = { el, body, sort };
    const byKey = (k) => items.find((i) => i.key === k) || null;
    const fire = () => o.onSelect?.(api.selected());

    function paint() {
      for (const [k, node] of els) { node.classList.toggle('sel', sel.has(k)); node.classList.toggle('focus', k === focusKey); }
    }
    function select(keys, focus = keys[keys.length - 1] ?? null, quiet = false) {
      sel.clear(); for (const k of keys) if (els.has(k)) sel.add(k);
      focusKey = focus && els.has(focus) ? focus : null; if (!anchorKey || !sel.has(anchorKey)) anchorKey = focusKey;
      paint(); if (!quiet) fire();
    }
    function reveal(key) {
      const node = els.get(key); if (!node) return;
      const top = node.offsetTop + body.offsetTop, bottom = top + node.offsetHeight, hh = view === 'details' ? head.offsetHeight : 0;
      if (top - hh < el.scrollTop) el.scrollTop = Math.max(0, top - hh - 2); else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight + 2;
      const left = node.offsetLeft + body.offsetLeft, right = left + node.offsetWidth;
      if (view !== 'details') { if (left < el.scrollLeft) el.scrollLeft = Math.max(0, left - 2); else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth + 2; }
    }
    function sorted() {
      const col = sort.col, dir = sort.dir;
      const val = (it) => (col === 'name' ? null : it.sortKeys?.[col] ?? it.cells?.[col] ?? '');
      return [...items].sort((a, b) => {
        if (!!a.isDir !== !!b.isDir && !o.mixed) return a.isDir ? -1 : 1;
        if (a.rank !== b.rank && (a.rank != null || b.rank != null)) return (a.rank ?? 0) - (b.rank ?? 0);
        let r = 0;
        if (col !== 'name') { const x = val(a), y = val(b); r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { sensitivity: 'base', numeric: true }); }
        if (!r) r = (a.sortName ?? a.name).localeCompare(b.sortName ?? b.name, undefined, { sensitivity: 'base', numeric: true });
        return r * dir;
      });
    }
    function renderHead() {
      head.textContent = ''; head.hidden = view !== 'details';
      if (view !== 'details') return;
      for (const c of columns) {
        const b = h('div', { class: 'fv-col' + (sort.col === c.id ? (sort.dir > 0 ? ' asc' : ' desc') : ''), style: { width: c.width + 'px', textAlign: c.align || 'left' }, 'data-tip': `Sort by ${c.label.toLowerCase()}` }, h('span', { text: c.label }));
        b.addEventListener('pointerdown', (e) => { e.stopPropagation(); b.classList.add('down'); });
        b.addEventListener('pointerup', () => b.classList.remove('down')); b.addEventListener('pointerleave', () => b.classList.remove('down'));
        b.addEventListener('click', () => { os.sound.play('click'); api.sortBy(c.id); });
        head.append(b);
      }
      head.append(h('div', { class: 'fv-col fv-col-rest' }));
    }
    function render() {
      clearTimeout(renameT);
      el.className = `fv fv-${view}` + (el.classList.contains('fv-active') ? ' fv-active' : '');
      renderHead(); body.textContent = ''; els.clear();
      order = sorted();
      const large = view === 'large';
      for (const it of order) {
        const src = large ? (it.icon32 || it.icon) : it.icon;
        const ico = h('span', { class: 'fv-ico' }, h('img', { alt: '', draggable: 'false', src }), it.badge && (large || it.badgeKind !== 'tile') ? h('img', { class: `fv-badge ${it.badgeKind || ''}`, alt: '', draggable: 'false', src: it.badge }) : null);
        ico.style.setProperty('--icon', `url("${src}")`);
        const node = h('div', { class: 'fv-item' + (it.cut ? ' cut' : '') + (it.wide && large ? ' wide' : ''), 'data-key': it.key, 'data-drop': it.dropPath || null, 'data-tip': it.tip || null }, ico, h('span', { class: 'fv-name', text: it.name }));
        if (view === 'details') { node.firstChild.nextSibling.style.width = (columns[0].width - 22) + 'px'; for (const c of columns.slice(1)) node.append(h('span', { class: 'fv-cell', style: { width: c.width + 'px', textAlign: c.align || 'left' }, text: it.cells?.[c.id] ?? '' })); }
        else if (large && it.extra) { const x = it.extra(); if (x) node.append(x); }
        els.set(it.key, node); body.append(node);
      }
      if (!order.length && o.emptyText) body.append(h('div', { class: 'fv-empty', text: typeof o.emptyText === 'function' ? o.emptyText() : o.emptyText }));
      for (const k of [...sel]) if (!els.has(k)) sel.delete(k);
      if (focusKey && !els.has(focusKey)) focusKey = null;
      paint();
    }

    // -- pointer: select, marquee, drag, slow double-click rename --------------------------------------------------------
    const range = (a, b) => { const i = order.findIndex((x) => x.key === a), j = order.findIndex((x) => x.key === b); if (i < 0 || j < 0) return [b]; const [lo, hi] = i < j ? [i, j] : [j, i]; return order.slice(lo, hi + 1).map((x) => x.key); };
    body.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.fv-rename')) return;
      clearTimeout(renameT);
      el.focus({ preventScroll: true });
      const node = e.target.closest('.fv-item'); const it = node ? byKey(node.dataset.key) : null;
      if (e.button === 2) { if (it && !sel.has(it.key)) select([it.key]); else if (!it) select([]); return; }
      if (e.button !== 0) return;
      os.menu.close();
      if (!it) { marquee(e); return; }
      const wasSole = sel.size === 1 && sel.has(it.key) && !!e.target.closest('.fv-name');
      const wasSel = sel.has(it.key);
      if (e.ctrlKey && o.multi !== false) { const keys = new Set(sel); if (keys.has(it.key)) keys.delete(it.key); else keys.add(it.key); select([...keys], it.key); anchorKey = it.key; }
      else if (e.shiftKey && o.multi !== false && anchorKey) { const a = anchorKey; select(range(a, it.key), it.key); anchorKey = a; }
      else if (!wasSel) { select([it.key]); anchorKey = it.key; } else { focusKey = it.key; paint(); }
      const p0 = os.toLocal(e); let ghost = null, drop = null, dropPath = null, moved = false;
      // window-level listeners instead of pointer capture: capture would retarget the click / dblclick to the list body
      const dragging = () => api.selected().filter((x) => x.path);
      const move = (ev) => {
        const p = os.toLocal(ev);
        if (!moved) { if (Math.abs(p.x - p0.x) + Math.abs(p.y - p0.y) < 6 || o.canDrag === false || !dragging().length) return; moved = true; const d = dragging(); ghost = h('div', { class: 'fv-ghost' }, h('img', { alt: '', src: d[0].icon }), h('span', { text: d.length === 1 ? d[0].name : `${d.length} items` })); os.layers.menus.append(ghost); os.root.classList.add('fv-dragging'); }
        ghost.style.left = Math.round(p.x + 10) + 'px'; ghost.style.top = Math.round(p.y + 12) + 'px';
        const t = dropTargetAt(ev);
        const paths = dragging().map((x) => lc(x.path));
        const ok = t && !paths.includes(lc(t.path)) && !paths.every((q) => lc(fs.dirname(q)) === lc(t.path));
        if (drop !== (ok ? t.el : null)) { drop?.classList.remove('fv-drop'); drop = ok ? t.el : null; drop?.classList.add('fv-drop'); }
        dropPath = ok ? t.path : null;
        ghost.classList.toggle('no', !drop);
      };
      const up = (ev) => {
        removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
        ghost?.remove(); os.root.classList.remove('fv-dragging'); drop?.classList.remove('fv-drop');
        if (moved) { if (drop && dropPath && ev.type === 'pointerup') o.onDrop?.(dragging(), dropPath, ev); return; }
        if (!ev.ctrlKey && !ev.shiftKey && sel.size > 1) select([it.key]);
        if (wasSole && o.onRename && it.path && !ev.ctrlKey && !ev.shiftKey) renameT = setTimeout(() => { if (sel.size === 1 && sel.has(it.key) && document.activeElement === el) api.startRename(it.key); }, 560);
      };
      addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
    });
    function marquee(e) {
      const keep = e.ctrlKey ? new Set(sel) : new Set(); if (!e.ctrlKey && sel.size) select([]);
      if (o.multi === false) return;
      const r0 = os.localRect(body), p0 = os.toLocal(e); const x0 = p0.x - r0.x, y0 = p0.y - r0.y; let box = null;
      try { body.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      const move = (ev) => {
        const r = os.localRect(body), p = os.toLocal(ev); const x1 = p.x - r.x, y1 = p.y - r.y;
        const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), hh = Math.abs(y1 - y0);
        if (!box && w + hh < 5) return;
        box ??= body.appendChild(h('div', { class: 'fv-marquee' }));
        Object.assign(box.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px' });
        const hit = [];
        for (const [k, node] of els) { const a = node.offsetLeft, b = node.offsetTop; if (a < x + w && a + node.offsetWidth > x && b < y + hh && b + node.offsetHeight > y) hit.push(k); }
        select([...new Set([...keep, ...hit])], hit[hit.length - 1] ?? null, true);
      };
      const up = () => { body.removeEventListener('pointermove', move); body.removeEventListener('pointerup', up); body.removeEventListener('pointercancel', up); if (box) { box.remove(); fire(); } };
      body.addEventListener('pointermove', move); body.addEventListener('pointerup', up); body.addEventListener('pointercancel', up);
    }
    body.addEventListener('dblclick', (e) => {
      clearTimeout(renameT);
      if (e.target.closest('.fv-rename')) return;
      const node = e.target.closest('.fv-item'); const it = node ? byKey(node.dataset.key) : null;
      if (it) { os.sound.play('open'); o.onOpen?.(it); }
    });
    el.addEventListener('contextmenu', (e) => {
      if (e.target.closest('.fv-rename') || e.target.closest('.fv-head')) return;
      const node = e.target.closest('.fv-item'); const it = node ? byKey(node.dataset.key) : null;
      if (it && !sel.has(it.key)) select([it.key]);
      if (o.onContext) { e.preventDefault(); e.stopPropagation(); o.onContext(e, it); }
    });
    el.addEventListener('focus', () => el.classList.add('fv-active'));
    el.addEventListener('blur', () => { if (!el.querySelector('.fv-rename')) el.classList.remove('fv-active'); });

    // -- keyboard ---------------------------------------------------------------------------------------------------------
    function step(dx, dy) {
      if (!order.length) return null;
      const cur = focusKey ? order.findIndex((x) => x.key === focusKey) : -1;
      if (cur < 0) return order[0].key;
      if (view === 'details') return order[Math.max(0, Math.min(order.length - 1, cur + (dy || dx)))].key;
      const a = els.get(order[cur].key); let best = null, bd = 1e12;
      for (const it of order) {
        const b = els.get(it.key); if (b === a) continue;
        const ex = b.offsetLeft - a.offsetLeft, ey = b.offsetTop - a.offsetTop; const along = ex * dx + ey * dy, across = Math.abs(ex * dy) + Math.abs(ey * dx);
        if (along <= 2) continue; const d = along + across * 3; if (d < bd) { bd = d; best = it.key; }
      }
      return best || order[cur].key;
    }
    api.handleKey = (e) => {
      if (el.querySelector('.fv-rename')) return false;
      const k = e.key; let next = null;
      if (k === 'ArrowDown') next = step(0, 1); else if (k === 'ArrowUp') next = step(0, -1); else if (k === 'ArrowLeft') next = step(-1, 0); else if (k === 'ArrowRight') next = step(1, 0);
      else if (k === 'Home') next = order[0]?.key; else if (k === 'End') next = order[order.length - 1]?.key;
      else if (k === 'PageDown' || k === 'PageUp') { const i = Math.max(0, order.findIndex((x) => x.key === focusKey)); next = order[Math.max(0, Math.min(order.length - 1, i + (k === 'PageDown' ? 8 : -8)))]?.key; }
      if (next != null) {
        e.preventDefault();
        if (e.shiftKey && o.multi !== false && anchorKey) { const a = anchorKey; select(range(a, next), next); anchorKey = a; } else if (e.ctrlKey) { focusKey = next; paint(); } else { select([next]); anchorKey = next; }
        reveal(next); return true;
      }
      if (k === 'Enter') { const s = api.selected(); if (s.length) { e.preventDefault(); os.sound.play('open'); for (const it of s.slice(0, 6)) o.onOpen?.(it); return true; } return false; }
      if (k === ' ' && focusKey) { e.preventDefault(); if (e.ctrlKey) { const keys = new Set(sel); if (keys.has(focusKey)) keys.delete(focusKey); else keys.add(focusKey); select([...keys], focusKey); } else if (!sel.has(focusKey)) select([focusKey]); return true; }
      if ((k === 'a' || k === 'A') && e.ctrlKey && o.multi !== false) { e.preventDefault(); api.selectAll(); return true; }
      if (k === 'F2' && o.onRename && focusKey && sel.size === 1) { e.preventDefault(); api.startRename(focusKey); return true; }
      if (k.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && k !== ' ') {
        clearTimeout(typedT); typed += k.toLowerCase(); typedT = setTimeout(() => { typed = ''; }, 800);
        const start = Math.max(0, order.findIndex((x) => x.key === focusKey)) + (typed.length === 1 ? 1 : 0);
        for (let i = 0; i < order.length; i++) { const it = order[(start + i) % order.length]; if (lc(it.name).startsWith(typed)) { select([it.key]); anchorKey = it.key; reveal(it.key); break; } }
        e.preventDefault(); return true;
      }
      return false;
    };

    api.startRename = (key) => {
      const it = byKey(key), node = els.get(key); if (!it || !node || !o.onRename) return;
      clearTimeout(renameT);
      const label = node.querySelector('.fv-name'); const full = it.entry?.name ?? it.name;
      const input = h('input', { class: 'w95-input fv-rename', type: 'text', value: full, spellcheck: 'false', autocomplete: 'off' });
      label.replaceWith(input); input.focus({ preventScroll: true }); input.setSelectionRange(0, it.isDir ? full.length : (splitName(full)[0].length || full.length));
      let done = false;
      const finish = (commit) => {
        if (done) return; done = true;
        let name = input.value.trim();
        // the box opens with only the base name selected, so typing "notes.txt" over it gives "notes.txt.txt": mean what they meant
        if (!it.isDir) { const x = splitName(full)[1]; if (x && lc(name).endsWith(lc(x + x))) name = name.slice(0, -x.length); }
        input.replaceWith(label);
        if (commit && name && name !== full) o.onRename(it, name);
        if (os.wm.active?.el.contains(el)) el.focus({ preventScroll: true });
      };
      input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
      input.addEventListener('blur', () => finish(true));
      for (const ev of ['pointerdown', 'dblclick', 'contextmenu']) input.addEventListener(ev, (e) => e.stopPropagation());
    };

    Object.assign(api, {
      setItems(list, { keep = true } = {}) { items = list || []; if (!keep) { sel.clear(); focusKey = anchorKey = null; } render(); if (!keep) { el.scrollTop = 0; el.scrollLeft = 0; } },
      setView(v) { if (v === view) return; view = v; render(); if (focusKey) reveal(focusKey); },
      setColumns(c) { columns = c; render(); },
      selected: () => order.filter((x) => sel.has(x.key)),
      select: (keys, f) => { select(keys.map(lc), f ? lc(f) : undefined); const k = focusKey || keys[0]; if (k) reveal(lc(k)); },
      selectAll() { select(order.map((x) => x.key), focusKey || order[0]?.key); },
      focus() { const act = os.wm.active; if (act && !act.el.contains(el)) return; el.focus({ preventScroll: true }); },   // never steal focus from a dialog on top
      sortBy(col, dir) { if (dir == null) dir = sort.col === col ? -sort.dir : 1; sort.col = col; sort.dir = dir; render(); o.onSort?.(sort); },
      reveal, render,
    });
    Object.defineProperties(api, {
      view: { get: () => view }, items: { get: () => order }, columns: { get: () => columns },
      renaming: { get: () => !!el.querySelector('.fv-rename') },
    });
    render();
    return api;
  }

  // ---- small shared widgets -------------------------------------------------------------------------------------------
  function tool(icon, tip, onclick, { label = null, id = null } = {}) {
    const b = h('button', { class: 'w95-tool' + (label ? ' labelled' : ''), type: 'button', tabindex: '-1', 'data-tip': tip, 'data-tool': id || icon }, h('img', { alt: '', draggable: 'false', width: 16, height: 16, src: os.icons.url(icon, 16) }), label ? h('span', { text: label }) : null);
    b.addEventListener('click', () => { if (!b.disabled) { os.sound.play('click'); onclick(b); } });
    return b;
  }
  const sep = () => h('span', { class: 'w95-sep' });

  function openWith(en) {
    const out = []; const has = (id) => os.apps.has(id);
    if (!en || en.type !== 'file') return out;
    if (has('notepad') && !en.meta?.url && !en.meta?.sound) out.push({ label: '&Notepad', icon: 'notepad', action: () => os.launch('notepad', { path: en.path }) });
    if (en.ext === 'md' && has('project')) out.push({ label: '&Works Viewer', icon: 'project', action: () => os.launch('project', { path: en.path }) });
    if (IMAGE_EXT.includes(en.ext) && en.meta?.url) { if (has('imageview')) out.push({ label: '&Image Viewer', icon: 'file-image', action: () => os.launch('imageview', { path: en.path }) }); if (has('paint')) out.push({ label: 'Chad &Paint', icon: 'paint', action: () => os.launch('paint', { path: en.path }) }); }
    if ((MEDIA_EXT.includes(en.ext) && en.meta?.url) || en.meta?.sound) { if (has('media')) out.push({ label: '&Media Player', icon: 'media', action: () => os.launch('media', { path: en.path }) }); }
    if (en.ext === 'url' && has('browser') && en.meta?.href) out.push({ label: '&Web Wanderer', icon: 'browser', action: () => os.launch('browser', { url: en.meta.href }) });
    return out;
  }

  function setWallpaper(en) {
    if (!en?.meta?.url) return;
    S.set('display.wallpaperMode', 'stretch'); S.set('display.wallpaper', 'fs:' + en.path);
    os.sound.play('ding');
  }

  // ---- Properties ----------------------------------------------------------------------------------------------------
  function properties(target, parent = null) {
    const drive = isRoot(target) ? fs.drives().find((d) => lc(d.letter) === lc(String(target).slice(0, 2))) : null;
    let en = null; try { en = fs.stat(target); } catch { en = null; }
    if (!en && !drive) { os.dialog.alert({ title: 'Properties', icon: 'error', parent, text: `${target}\n\nIt is not there any more.` }); return null; }
    const proj = en?.meta?.projectId ? projectOf(en.meta.projectId) : null;
    const row = (k, v) => [h('span', { class: 'pr-k', text: k }), h('span', { class: 'pr-v w95-selectable', text: v })];
    const hr = () => h('hr', { class: 'w95-hr pr-hr' });
    let win = null; const pages = [];

    if (drive) {
      const empty = drive.type === 'floppy' && !os.floppy?.inserted;
      const used = empty ? 0 : drive.used, free = empty ? 0 : drive.free, total = empty ? 0 : drive.total;
      const pie = h('canvas', { class: 'pr-pie', width: 150, height: 86 });
      const c = pie.getContext('2d'); const cx = 75, cy = 36, rx = 62, ry = 26, depth = 12; const frac = total ? used / total : 0;
      const USED = '#0000a0', FREE = '#c000c0';
      const arc = (a0, a1, col, y) => { c.fillStyle = col; c.beginPath(); c.moveTo(cx, y); c.ellipse(cx, y, rx, ry, 0, a0, a1); c.closePath(); c.fill(); };
      if (total) {
        const a = -Math.PI / 2 + frac * Math.PI * 2;
        for (let d = depth; d > 0; d--) { arc(-Math.PI / 2, a, '#000060', cy + d); if (frac < 1) arc(a, Math.PI * 1.5, '#700070', cy + d); }
        arc(-Math.PI / 2, a, USED, cy); if (frac < 1) arc(a, Math.PI * 1.5, FREE, cy);
        c.strokeStyle = '#000'; c.lineWidth = 1; c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); c.stroke();
        c.beginPath(); c.ellipse(cx, cy + depth, rx, ry, 0, 0, Math.PI); c.moveTo(cx - rx, cy); c.lineTo(cx - rx, cy + depth); c.moveTo(cx + rx, cy); c.lineTo(cx + rx, cy + depth); c.stroke();
      } else { c.strokeStyle = '#808080'; c.setLineDash([3, 3]); c.beginPath(); c.ellipse(cx, cy + 6, rx, ry, 0, 0, Math.PI * 2); c.stroke(); }
      const sw = (col) => h('i', { class: 'pr-sw', style: { background: col } });
      pages.push({ label: 'General', content: h('div', { class: 'pr-page' },
        h('div', { class: 'pr-top' }, os.icons.img(DRIVE_ICONS[drive.type] || 'drive-hd', 32), h('div', { class: 'pr-grid' }, row('Label:', drive.label || '(none)'), row('Type:', DRIVE_TYPES[drive.type] || 'Disk'))),
        hr(),
        empty ? h('div', { class: 'pr-note', text: 'There is no disk in the drive. The slot is on the front of the tower, in case that helps.' })
          : h('div', { class: 'pr-grid pr-space' }, sw(USED), h('span', { text: 'Used space:' }), h('span', { class: 'pr-num', text: `${nf(used)} bytes` }), h('span', { class: 'pr-num', text: fmtBytes(used) }),
            sw(FREE), h('span', { text: 'Free space:' }), h('span', { class: 'pr-num', text: `${nf(free)} bytes` }), h('span', { class: 'pr-num', text: fmtBytes(free) })),
        hr(),
        h('div', { class: 'pr-grid pr-space' }, h('i'), h('span', { text: 'Capacity:' }), h('span', { class: 'pr-num', text: `${nf(total)} bytes` }), h('span', { class: 'pr-num', text: fmtBytes(total) })),
        h('div', { class: 'pr-piewrap' }, pie, h('div', { text: `Drive ${drive.letter[0]}` }))) });
    } else {
      const isDir = en.type === 'dir'; let files = 0, folders = 0, bytes = sizeOf(en);
      if (isDir) fs.walk(en.path, (x) => { if (x.type === 'dir') folders++; else { files++; bytes += sizeOf(x); } });
      const attr = (label, on) => { const c = ui.check(label, on); c.input.disabled = true; return c; };
      const href = en.meta?.href || null, tgt = en.meta?.target || (en.meta?.run ? `Runs: ${en.meta.run}` : null);
      pages.push({ label: 'General', content: h('div', { class: 'pr-page' },
        h('div', { class: 'pr-top' }, h('img', { class: 'w95-icon', alt: '', width: 32, height: 32, src: iconFor(en, 32) }), h('input', { class: 'w95-input pr-name', type: 'text', readonly: true, value: displayName(en) })),
        hr(),
        h('div', { class: 'pr-grid' }, row('Type:', typeName(en)), row('Location:', fs.dirname(en.path)), row('Size:', isDir || bytes >= 1024 ? `${fmtBytes(bytes)} (${nf(bytes)} bytes)` : `${nf(bytes)} bytes`),
          isDir ? row('Contains:', `${nf(files)} Files, ${nf(folders)} Folders`) : null, href ? row('Target URL:', href) : null, tgt ? row('Target:', tgt) : null),
        hr(),
        h('div', { class: 'pr-grid' }, row('8.3 name:', en.short || en.name.toUpperCase()), row('Modified:', en.mtime.toLocaleString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }))),
        hr(),
        h('div', { class: 'pr-attrs' }, h('span', { class: 'pr-k', text: 'Attributes:' }), attr('Read-only', !!en.attrs?.readonly), attr('Hidden', !!en.attrs?.hidden), attr('System', !!en.attrs?.system || lc(en.path).startsWith('c:\\chadows\\system')))) });
    }
    if (proj) {
      const kind = os.works?.statusKind?.(proj.status) || 'live';
      const open = ui.button('Open project', () => { win.close(); os.openProject(proj.id); }, { def: false });
      pages.push({ label: 'Project', content: h('div', { class: 'pr-page' },
        h('div', { class: 'pr-top' }, h('img', { class: 'pr-logo', alt: '', src: os.icons.project(proj, 32) }),
          h('div', { class: 'w95-col', style: { gap: '4px' } }, h('b', { class: 'pr-title', text: proj.name }), h('div', { text: `${proj.type} · ${proj.id}` }), h('div', { class: `pv-status ${kind}` }, h('i'), h('span', { text: proj.status })))),
        hr(),
        h('div', { class: 'pr-desc w95-selectable', text: proj.desc }),
        hr(),
        h('div', { class: 'pr-grid' }, row('Category:', proj.category), row('Origin:', proj.origin), row('Stack:', (proj.stack || []).join(', ')), row('Links:', (proj.links || []).length ? proj.links.map((l) => l.label).join(', ') : 'none (internal)')),
        h('div', { class: 'w95-grow' }),
        h('div', { class: 'pr-open' }, h('span', { text: 'The Works Viewer has the full write-up.' }), open)) });
    }
    const title = drive ? `${driveName(drive)} Properties` : `${displayName(en)} Properties`;
    const tabs = ui.tabs(pages, { index: 0, pageStyle: { width: '322px', height: '330px' } });
    win = os.wm.create({
      title, icon: null, className: 'pr-window', resizable: false, minimizable: false, maximizable: false, taskbar: false, escClose: true, center: true, parent: parent && !parent.closed ? parent : null,
      width: 'auto', height: 'auto',
      content: h('div', { class: 'w95-dialog', style: { gap: '8px', padding: '7px 7px 8px' } }, tabs, h('div', { class: 'w95-dialog-buttons right' }, ui.button('OK', () => win.close(), { def: true }), ui.button('Cancel', () => win.close()))),
    });
    win.selectTab = (i) => tabs.select(i);
    return win;
  }

  const kit = {
    BIN, MY_COMPUTER, FILE_COLUMNS, isRoot, inBin, projectOf,
    fmtSize, fmtBytes, fmtDate, sizeOf, typeName, iconFor, displayName, driveName, uniqueName, splitName, explain,
    bin, recycle, transfer, paste, canPaste, entryItem, createFileView, tool, sep, openWith, setWallpaper, properties,
    driveIcon: (d) => DRIVE_ICONS[d?.type] || 'drive-hd', driveType: (d) => DRIVE_TYPES[d?.type] || 'Disk',
    /** "A:\ is not accessible" — true when the path may be browsed. */
    async ready(path, parent = null) {
      if (!/^a:/i.test(String(path)) || os.floppy?.inserted !== false) return true;
      let tries = 0;
      for (;;) {
        ctx.audio?.sfx?.('hdd');
        const lines = ['The device is not ready.', 'The device is still not ready. It is a slot with nothing in it.', 'Still nothing. There is a floppy on the desk, if you can reach it from in here.', 'The drive made the noise again out of politeness. No disk.'];
        const r = await os.dialog.box({ title: 'Chadows Explorer', icon: 'error', parent, text: `A:\\ is not accessible.\n\n${lines[Math.min(tries, lines.length - 1)]}`, buttons: ['Retry', 'Cancel'], cancel: 'Cancel' });
        if (r !== 'Retry') return false;
        if (os.floppy?.inserted) return true;
        tries++;
      }
    },
  };
  kits.set(os, kit);
  return kit;
}

// =====================================================================================================================
// Open / Save dialogs
// =====================================================================================================================
export function install(os, ctx = {}) {
  const kit = fileKit(os, ctx); os.files = kit;
  const h = os.h, fs = os.fs, ui = os.ui, S = os.settings;
  const lc = (s) => String(s || '').toLowerCase();
  const ALL = { name: 'All Files', ext: ['*'] };

  function fileDialog(mode, o = {}) {
    return new Promise((resolve) => {
      const save = mode === 'save';
      const filters = (o.filters && o.filters.length ? o.filters : [ALL]).map((f) => ({ name: f.name, ext: (f.ext || ['*']).map((x) => lc(x).replace(/^\*?\./, '')) }));
      let fi = 0, dir = 'C:\\My Documents', result = null, win = null;
      const start = o.dir || S.get('filedialog.lastDir') || dir;
      try { if (fs.isDir(start)) dir = fs.real(start); else if (!fs.isDir(dir)) dir = 'C:\\'; } catch { dir = 'C:\\'; }

      const nameInput = h('input', { class: 'w95-input fd-name', type: 'text', spellcheck: 'false', autocomplete: 'off', value: o.name || '' });
      const typeSel = ui.select(filters.map((f, i) => ({ value: String(i), label: `${f.name} (${f.ext.map((x) => (x === '*' ? '*.*' : '*.' + x)).join(';')})` })), '0', (v) => { fi = Number(v); refresh(); }, { class: 'w95-select fd-type' });
      const lookSel = ui.select([], '', (v) => go(v), { class: 'w95-select fd-look' });
      let custom = null; // a wildcard typed into the name box
      const match = (en) => { if (en.type === 'dir') return true; if (custom) return custom.test(en.name); const f = filters[fi]; return f.ext.includes('*') || f.ext.includes(en.ext); };

      const view = kit.createFileView({
        view: S.get('filedialog.view', 'list'), multi: false, canDrag: false,
        emptyText: () => (filters[fi].ext.includes('*') ? 'This folder is empty.' : `Nothing of that type in here. Try "Files of type", or look in C:\\Projects.`),
        onOpen: (it) => { if (it.isDir) go(it.path); else { nameInput.value = it.entry.name; accept(); } },
        onSelect: (sel) => { if (sel[0] && !sel[0].isDir) nameInput.value = sel[0].entry.name; },
        onRename: (it, name) => { try { fs.rename(it.path, name); } catch (e) { os.dialog.alert({ title: 'Rename', icon: 'error', parent: win, text: kit.explain(e, it.path) }); } refresh(); },
      });
      function refresh() {
        let list = []; try { list = fs.list(dir).filter((e) => !e.attrs?.hidden && match(e)); } catch { list = []; }
        view.setItems(list.map(kit.entryItem), { keep: false });
        const opts = []; const drives = fs.drives();
        for (const d of drives) {
          opts.push({ value: d.letter + '\\', label: kit.driveName(d) });
          if (lc(d.letter) === lc(dir.slice(0, 2))) { const parts = dir.slice(3).split('\\').filter(Boolean); let p = d.letter; parts.forEach((part, i) => { p += '\\' + part; opts.push({ value: p, label: '\u00a0\u00a0'.repeat(i + 1) + '\u00a0\u00a0' + part }); }); }
        }
        lookSel.textContent = ''; for (const op of opts) lookSel.append(h('option', { value: op.value, text: op.label }));
        lookSel.value = kit.isRoot(dir) ? dir.slice(0, 2) + '\\' : dir;
        upBtn.disabled = kit.isRoot(dir);
      }
      async function go(path) {
        if (!(await kit.ready(path, win))) { refresh(); return; }
        try { if (!fs.isDir(path)) return; dir = fs.real(path); } catch { return; }
        custom = null; refresh(); view.focus();
      }
      async function accept() {
        let name = nameInput.value.trim().replace(/^"|"$/g, '');
        if (!name) { const s = view.selected()[0]; if (s?.isDir) { go(s.path); return; } os.sound.play('ding'); nameInput.focus(); return; }
        if (/[*?]/.test(name)) { custom = new RegExp('^' + name.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i'); refresh(); return; }
        let path; try { path = fs.normalize(name, dir); } catch { path = null; }
        if (!path) return;
        if (fs.isDir(path)) { nameInput.value = ''; go(path); return; }
        if (save) {
          if (!fs.extname(path)) { const x = filters[fi].ext.find((e) => e !== '*') || (o.defaultExt || ''); if (x) path += '.' + x; }
          const parentDir = fs.dirname(path);
          if (!fs.isDir(parentDir)) { os.dialog.alert({ title: o.title || 'Save As', icon: 'warning', parent: win, text: `${parentDir}\n\nThat folder does not exist. Pick one that does, or make it with the New Folder button.` }); return; }
          if (fs.exists(path)) {
            const r = await os.dialog.confirm({ title: o.title || 'Save As', icon: 'warning', parent: win, text: `${fs.real(path)} already exists.\n\nDo you want to replace it?` });
            if (r !== 'Yes') return;
            path = fs.real(path);
          }
        } else {
          if (!fs.isFile(path)) { const alt = filters[fi].ext.filter((e) => e !== '*').map((e) => path + '.' + e).find((p) => fs.isFile(p)); if (alt) path = alt; }
          if (!fs.isFile(path)) { os.dialog.alert({ title: o.title || 'Open', icon: 'warning', parent: win, text: `${name}\n\nFile not found. Check the name, or just double-click something in the list.` }); return; }
          path = fs.real(path);
        }
        result = path; S.set('filedialog.lastDir', fs.dirname(path));
        win.close({ force: true });
      }
      function newFolder() {
        try { const name = kit.uniqueName(dir, 'New Folder'); const p = fs.join(dir, name); fs.mkdir(p); refresh(); view.select([p]); view.startRename(lc(p)); } catch (e) { os.dialog.alert({ title: 'New Folder', icon: 'error', parent: win, text: kit.explain(e, dir) }); }
      }
      const setView = (v) => { view.setView(v); S.set('filedialog.view', v); listBtn.classList.toggle('on', v === 'list'); detBtn.classList.toggle('on', v === 'details'); };
      const upBtn = kit.tool('tb-up', 'Up One Level', () => go(fs.dirname(dir)));
      const nfBtn = kit.tool('tb-newfolder', 'Create New Folder', newFolder);
      const listBtn = kit.tool('tb-list', 'List', () => setView('list')), detBtn = kit.tool('tb-details', 'Details', () => setView('details'));
      const okBtn = ui.button(save ? '&Save'.replace('&', '') : 'Open', accept, { def: true }), cancelBtn = ui.button('Cancel', () => win.close());
      const content = h('div', { class: 'fd-root' },
        h('div', { class: 'fd-bar' }, h('span', { class: 'fd-lab', text: save ? 'Save in:' : 'Look in:' }), lookSel, upBtn, nfBtn, kit.sep(), listBtn, detBtn),
        view.el,
        h('div', { class: 'fd-grid' }, h('span', { class: 'fd-lab', text: 'File name:' }), nameInput, okBtn, h('span', { class: 'fd-lab', text: save ? 'Save as type:' : 'Files of type:' }), typeSel, cancelBtn));
      const owner = o.parent === undefined ? os.wm.active : o.parent;
      win = os.wm.create({
        title: o.title || (save ? 'Save As' : 'Open'), icon: null, className: 'fd-window', modal: !!owner, parent: owner || null, center: true, taskbar: false,
        resizable: false, minimizable: false, maximizable: false, escClose: true, width: 428, height: 292, content,
      });
      view.setView(S.get('filedialog.view', 'list')); listBtn.classList.toggle('on', view.view === 'list'); detBtn.classList.toggle('on', view.view === 'details');
      const offFs = fs.on(({ path }) => { if (lc(fs.dirname(path || '')) === lc(dir) && !view.renaming) refresh(); });
      win.on('close', () => { offFs(); resolve(result); });
      win.on('key', (e) => {
        const t = e.target; const typing = t && (t.tagName === 'INPUT' || t.tagName === 'SELECT');
        if (t?.classList?.contains('fv-rename')) { if (e.key === 'Enter' || e.key === 'Escape') e.preventDefault(); return; }   // the rename box handles its own keys
        if (t === nameInput && e.key === 'Enter') { e.preventDefault(); accept(); return; }
        if (typing) return;
        if (e.key === 'Backspace') { e.preventDefault(); if (!kit.isRoot(dir)) go(fs.dirname(dir)); return; }
        if (e.key === 'Enter') { const s = view.selected()[0]; e.preventDefault(); if (s?.isDir) go(s.path); else accept(); return; }
        if (view.handleKey(e)) e.preventDefault();
      });
      refresh();
      nameInput.focus({ preventScroll: true }); nameInput.select();
      os.sound.play('open');
    });
  }

  os.dialog.openFile = (o = {}) => fileDialog('open', o);
  os.dialog.saveFile = (o = {}) => fileDialog('save', o);
}

export default install;
