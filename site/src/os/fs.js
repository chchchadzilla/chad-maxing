// Chadows 95 virtual filesystem. In-memory tree, Win95 semantics:
//   - paths are 'C:\\Dir\\File.txt'; forward slashes are accepted; case-insensitive, case-preserving
//   - every entry has a long name and an 8.3 short alias (PROGRA~1); lookups accept either
//   - generated content (the project folders) is mounted at boot; whatever the visitor creates, edits or
//     deletes is journaled to localStorage and replayed on the next visit
//
// API (all synchronous; throws FsError with .code on failure):
//   fs.normalize(path, cwd?)        -> canonical absolute path
//   fs.stat(path)                   -> entry | null     entry = { path, name, short, type:'dir'|'file', ext, size, mtime:Date, attrs, meta }
//   fs.list(path)                   -> entry[]          (directories first, then files, alphabetical)
//   fs.read(path)                   -> string
//   fs.write(path, text, {meta}?)   create or overwrite (parent must exist)
//   fs.append(path, text)
//   fs.mkdir(path, {recursive}?)    fs.rm(path, {recursive}?)    fs.mv(from, to)    fs.cp(from, to)
//   fs.exists(p) fs.isDir(p) fs.isFile(p)
//   fs.mount(path, tree, {readonly}?)   bulk-create generated content (not journaled). tree: { name: string | fileSpec | subtree }
//                                       fileSpec = { file: true, content: string | () => string, meta?, mtime?, size?, attrs? }
//   fs.drives()                     -> [{ letter:'C:', label, type:'hd'|'floppy'|'cd', total, free }]
//   fs.addDrive(letter, { label, type, total })
//   fs.on(fn) -> off                fn({ op, path }) after every change
//   fs.join(a, b) fs.dirname(p) fs.basename(p) fs.extname(p)   (extname returns lowercase without the dot)
//   fs.reset()                      forget the visitor's changes (clears the journal; reload to see pristine state)
//   fs.walk(path, fn)               depth-first over all entries below path; fn(entry) may return false to skip a dir
//   fs.rename(path, newName) -> path  rename in place: a name, not a path. Never moves into a folder, never overwrites.
//                                    Throws EINVAL (bad characters), ENAMETOOLONG, EEXIST. A change of case only is allowed.
//   A write that would not fit in the visitor's saved changes throws ENOSPC before anything is changed.
//
// meta is free-form. Conventions used across the OS:
//   meta.url        real asset URL for binary files (images, video, audio) — read() returns '' for these
//   meta.projectId  'CK-007' on anything generated from a project
//   meta.href       external link target for .url shortcuts
//   meta.app        app id that should open this file (overrides extension association)
//   meta.icon       icon name override

export class FsError extends Error {
  constructor(code, path, msg) { super(msg || `${code}: ${path}`); this.code = code; this.path = path; }
}

const INVALID = /[<>:"/\\|?*\x00-\x1f]/;
const JOURNAL_LIMIT = 2_000_000; // chars of JSON; localStorage holds about 5 million per site

function splitPath(p) { return p.split('\\').filter(Boolean); }

function shortBase(name) {
  const dot = name.lastIndexOf('.');
  const base = (dot > 0 ? name.slice(0, dot) : name).toUpperCase().replace(/[^A-Z0-9_\-~!#$%&'()@^`{}]/g, '');
  const ext = (dot > 0 ? name.slice(dot + 1) : '').toUpperCase().replace(/[^A-Z0-9_\-~]/g, '').slice(0, 3);
  return { base: base || '_', ext };
}

function makeShort(name, siblings) {
  const { base, ext } = shortBase(name);
  const plain = base + (ext ? '.' + ext : '');
  const fits = base.length <= 8 && plain === name.toUpperCase();
  const taken = (s) => siblings.some((c) => c.short === s);
  if (fits && !taken(plain)) return plain;
  for (let i = 1; i < 1000; i++) {
    const tail = '~' + i;
    const s = base.slice(0, 8 - tail.length) + tail + (ext ? '.' + ext : '');
    if (!taken(s)) return s;
  }
  return plain;
}

export function createFs({ persistKey = 'chadows95.fs.v1' } = {}) {
  const drives = new Map(); // 'C:' -> root node
  const driveInfo = new Map();
  const listeners = new Set();
  let journal = [];
  let replaying = false;

  const node = (name, type, parent) => ({ name, short: '', type, parent, children: type === 'dir' ? [] : null, content: '', meta: {}, mtime: new Date(1995, 7, 24, 9, 0, 0), attrs: {}, size: null });

  function addDrive(letter, { label = '', type = 'hd', total = 1.2e9 } = {}) {
    letter = letter.toUpperCase().replace(/\\$/, '');
    if (!drives.has(letter)) { const r = node(letter, 'dir', null); r.short = letter; drives.set(letter, r); }
    driveInfo.set(letter, { letter, label, type, total });
  }

  function normalize(path, cwd = 'C:\\') {
    let p = String(path ?? '').trim().replace(/\//g, '\\').replace(/^"|"$/g, '');
    if (!p) return normalize(cwd);
    let drive;
    const m = /^([a-zA-Z]):/.exec(p);
    if (m) { drive = m[1].toUpperCase() + ':'; p = p.slice(2); if (!p.startsWith('\\')) p = '\\' + p; }
    else if (p.startsWith('\\')) { drive = normalize(cwd).slice(0, 2); }
    else { const c = normalize(cwd); drive = c.slice(0, 2); p = c.slice(2) + '\\' + p; }
    const out = [];
    for (const part of splitPath(p)) {
      if (part === '.') continue;
      if (part === '..') { out.pop(); continue; }
      if (/^\.{3,}$/.test(part)) { for (let i = 1; i < part.length; i++) out.pop(); continue; }
      out.push(part);
    }
    return drive + '\\' + out.join('\\');
  }

  function findChild(dir, name) {
    const u = name.toUpperCase();
    return dir.children.find((c) => c.name.toUpperCase() === u || c.short === u) || null;
  }

  function lookup(path) {
    const p = normalize(path);
    let cur = drives.get(p.slice(0, 2));
    if (!cur) return null;
    for (const part of splitPath(p.slice(2))) {
      if (cur.type !== 'dir') return null;
      cur = findChild(cur, part);
      if (!cur) return null;
    }
    return cur;
  }

  function pathOf(n) {
    const parts = [];
    for (let c = n; c; c = c.parent) parts.unshift(c.name);
    return parts.length === 1 ? parts[0] + '\\' : parts[0] + '\\' + parts.slice(1).join('\\');
  }

  const extname = (p) => { const b = basename(p); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i + 1).toLowerCase() : ''; };
  const basename = (p) => { const parts = splitPath(String(p).replace(/\//g, '\\')); const last = parts[parts.length - 1] || ''; return /^[a-zA-Z]:$/.test(last) ? '' : last; };
  const dirname = (p) => { const n = normalize(p); const parts = splitPath(n.slice(2)); parts.pop(); return n.slice(0, 2) + '\\' + parts.join('\\'); };
  const join = (a, b) => normalize(b, a);

  function contentOf(n) {
    if (typeof n.content === 'function') { try { n.content = String(n.content()); } catch (e) { n.content = `[error generating file: ${e.message}]`; } }
    return n.content ?? '';
  }

  function entry(n) {
    const isFile = n.type === 'file';
    return {
      path: pathOf(n), name: n.name, short: n.short, type: n.type,
      ext: isFile ? extname(n.name) : '',
      size: isFile ? (n.size ?? (typeof n.content === 'string' ? n.content.length : 0)) : 0,
      mtime: n.mtime, attrs: { ...n.attrs }, meta: n.meta,
    };
  }

  function emit(op, path) {
    for (const fn of [...listeners]) { try { fn({ op, path }); } catch (e) { console.error('[fs] listener threw', e); } }
  }

  // The journal is replayed in order on the next visit, so a record can never simply be dropped from the front: a lost
  // mkdir would silently take every later file in that folder with it. Instead it is compacted (a save that a later
  // save or delete of the same file makes pointless goes), and a write that still would not fit is refused up front.
  let journalSize = 2;
  const jkey = (p) => String(p || '').toLowerCase();
  const touches = (r, p) => { const a = jkey(r.path), b = jkey(r.to); return a === p || b === p || p.startsWith(a + '\\') || (!!b && p.startsWith(b + '\\')); };
  function compacted(list) {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (r.op === 'write') {
        const p = jkey(r.path); let next = null;
        for (let j = i + 1; j < list.length; j++) if (touches(list[j], p)) { next = list[j]; break; }
        if (next && jkey(next.path) === p && (next.op === 'rm' || (next.op === 'write' && (!r.meta || next.meta)))) continue;
      }
      out.push(r);
    }
    return out;
  }
  function makeRoom(rec) {            // called before a write is applied; throws when it cannot be kept
    const add = String(rec.text ?? '').length + JSON.stringify(rec.meta || '').length + rec.path.length + 48;
    if (journalSize + add <= JOURNAL_LIMIT) return;
    const tight = compacted([...journal, rec]);
    if (JSON.stringify(tight).length > JOURNAL_LIMIT) throw new FsError('ENOSPC', rec.path, `Insufficient disk space - ${rec.path}`);
  }
  function log(rec) {
    if (replaying) return;
    journal.push(rec);
    try {
      let s = JSON.stringify(journal);
      if (s.length > JOURNAL_LIMIT) { journal = compacted(journal); s = JSON.stringify(journal); }
      journalSize = s.length;
      localStorage.setItem(persistKey, s);
    } catch { /* storage full or unavailable: keep working in memory */ }
  }

  function requireDir(path) {
    const n = lookup(path);
    if (!n) throw new FsError('ENOENT', path, `Path not found - ${path}`);
    if (n.type !== 'dir') throw new FsError('ENOTDIR', path, `Not a directory - ${path}`);
    return n;
  }

  function checkName(name, path) {
    if (!name || INVALID.test(name) || name.length > 255 || /^\.+$/.test(name)) throw new FsError('EINVAL', path, `Invalid file name - ${name}`);
  }

  function guard(n, path) {
    if (n && n.attrs.readonly && !replaying) throw new FsError('EACCES', path, `Access is denied - ${path}`);
  }

  function attach(parent, child) {
    child.parent = parent;
    child.short = makeShort(child.name, parent.children);
    parent.children.push(child);
    return child;
  }

  function mkdir(path, { recursive = false } = {}) {
    const p = normalize(path);
    if (lookup(p)) { if (recursive && lookup(p).type === 'dir') return; throw new FsError('EEXIST', p, `A subdirectory or file ${basename(p)} already exists.`); }
    const parentPath = dirname(p);
    if (!lookup(parentPath)) { if (!recursive) throw new FsError('ENOENT', parentPath, `Path not found - ${parentPath}`); mkdir(parentPath, { recursive: true }); }
    const parent = requireDir(parentPath);
    const name = basename(p);
    checkName(name, p);
    const n = attach(parent, node(name, 'dir'));
    n.mtime = new Date();
    log({ op: 'mkdir', path: p });
    emit('mkdir', p);
  }

  function write(path, text, { meta } = {}) {
    const p = normalize(path);
    let n = lookup(p);
    if (n && n.type === 'dir') throw new FsError('EISDIR', p, `Access is denied - ${p}`);
    guard(n, p);
    if (!n) { requireDir(dirname(p)); checkName(basename(p), p); }
    if (!replaying) makeRoom({ path: p, text, meta });       // before anything changes: a full disk leaves things as they were
    if (!n) n = attach(requireDir(dirname(p)), node(basename(p), 'file'));
    n.content = String(text ?? '');
    n.size = null;
    n.mtime = new Date();
    if (meta) n.meta = { ...n.meta, ...meta };
    log({ op: 'write', path: p, text: n.content, meta: meta || undefined });
    emit('write', p);
  }

  function rm(path, { recursive = false } = {}) {
    const p = normalize(path);
    const n = lookup(p);
    if (!n) throw new FsError('ENOENT', p, `File not found - ${p}`);
    if (!n.parent) throw new FsError('EACCES', p, 'Access is denied');
    guard(n, p);
    if (n.type === 'dir' && n.children.length && !recursive) throw new FsError('ENOTEMPTY', p, `The directory is not empty - ${p}`);
    n.parent.children.splice(n.parent.children.indexOf(n), 1);
    log({ op: 'rm', path: p });
    emit('rm', p);
  }

  function cloneNode(n) {
    const c = node(n.name, n.type);
    c.content = n.type === 'file' ? contentOf(n) : '';
    c.meta = { ...n.meta }; c.size = n.size; c.mtime = new Date(n.mtime); c.attrs = {};
    if (n.type === 'dir') for (const k of n.children) attach(c, cloneNode(k));
    return c;
  }

  function place(src, to, move) {
    let dest = normalize(to);
    const destNode = lookup(dest);
    if (destNode && destNode !== src && destNode.type === 'dir') dest = join(dest, src.name); // into directory
    if (lookup(dest)) {
      const ex = lookup(dest);
      if (ex === src) { if (move) src.name = basename(dest); return dest; }      // same node: at most a change of case
      if (ex.type === 'dir') throw new FsError('EEXIST', dest, `Cannot overwrite directory - ${dest}`);
      guard(ex, dest);
      ex.parent.children.splice(ex.parent.children.indexOf(ex), 1);
    }
    const parent = requireDir(dirname(dest));
    const name = basename(dest);
    checkName(name, dest);
    if (move) {
      for (let a = parent; a; a = a.parent) if (a === src) throw new FsError('EINVAL', dest, 'Cannot move a folder into itself');
      src.parent.children.splice(src.parent.children.indexOf(src), 1);
      src.name = name;
      attach(parent, src);
    } else {
      const c = cloneNode(src); c.name = name; attach(parent, c);
    }
    return dest;
  }

  function rename(from, newName) {
    const f = normalize(from); const n = lookup(f);
    if (!n) throw new FsError('ENOENT', f, `File not found - ${f}`);
    if (!n.parent) throw new FsError('EACCES', f, 'Access is denied');
    guard(n, f);
    const name = String(newName ?? '').trim();
    if (name.length > 255) throw new FsError('ENAMETOOLONG', f, 'The file name is too long');
    checkName(name, f);
    const dest = join(dirname(f), name);
    if (n.parent.children.some((c) => c !== n && c.name.toLowerCase() === name.toLowerCase())) throw new FsError('EEXIST', dest, `A file named ${name} already exists`);
    if (n.name === name) return f;
    n.name = name;
    log({ op: 'mv', path: f, to: dest });
    emit('mv', dest);
    return dest;
  }

  function mv(from, to) {
    const f = normalize(from); const n = lookup(f);
    if (!n) throw new FsError('ENOENT', f, `File not found - ${f}`);
    if (!n.parent) throw new FsError('EACCES', f, 'Access is denied');
    guard(n, f);
    const dest = place(n, to, true);
    log({ op: 'mv', path: f, to: dest });
    emit('mv', dest);
    return dest;
  }

  function cp(from, to) {
    const f = normalize(from); const n = lookup(f);
    if (!n) throw new FsError('ENOENT', f, `File not found - ${f}`);
    const dest = place(n, to, false);
    log({ op: 'cp', path: f, to: dest });
    emit('cp', dest);
    return dest;
  }

  function mount(path, tree, { readonly = false } = {}) {
    const was = replaying; replaying = true; // generated content is never journaled
    try {
      const p = normalize(path);
      if (!lookup(p)) mkdir(p, { recursive: true });
      const build = (dir, t) => {
        for (const [name, spec] of Object.entries(t)) {
          const isFile = typeof spec === 'string' || typeof spec === 'function' || (spec && spec.file === true);
          let n = findChild(dir, name);
          if (!n) n = attach(dir, node(name, isFile ? 'file' : 'dir'));
          if (isFile) {
            const s = typeof spec === 'object' ? spec : { content: spec };
            n.content = s.content ?? '';
            if (s.meta) n.meta = { ...s.meta };
            if (s.mtime) n.mtime = new Date(s.mtime);
            if (s.size != null) n.size = s.size;
            n.attrs = { ...(s.attrs || {}), ...(readonly ? { readonly: true } : {}) };
          } else {
            if (spec && spec.__meta) { n.meta = { ...spec.__meta }; }
            if (spec && spec.__mtime) n.mtime = new Date(spec.__mtime);
            const { __meta, __mtime, ...kids } = spec || {};
            build(n, kids);
          }
        }
      };
      build(lookup(p), tree);
    } finally { replaying = was; }
    emit('mount', normalize(path));
  }

  function walk(path, fn) {
    const start = lookup(path);
    if (!start) return;
    const rec = (n) => {
      for (const c of n.children) {
        const r = fn(entry(c));
        if (c.type === 'dir' && r !== false) rec(c);
      }
    };
    if (start.type === 'dir') rec(start);
  }

  function used(n) {
    if (n.type === 'file') return n.size ?? (typeof n.content === 'string' ? n.content.length : 512);
    return n.children.reduce((s, c) => s + used(c), 0);
  }

  const fs = {
    FsError, normalize, join, dirname, basename, extname,
    stat(path) { const n = lookup(path); return n ? entry(n) : null; },
    /** True-cased canonical path of an existing entry (normalize() keeps whatever case was typed), or null. */
    real(path) { const n = lookup(path); return n ? pathOf(n) : null; },
    exists(path) { return !!lookup(path); },
    isDir(path) { const n = lookup(path); return !!n && n.type === 'dir'; },
    isFile(path) { const n = lookup(path); return !!n && n.type === 'file'; },
    list(path) {
      const n = requireDir(path);
      return n.children.map(entry).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }) : a.type === 'dir' ? -1 : 1));
    },
    read(path) {
      const n = lookup(path);
      if (!n) throw new FsError('ENOENT', path, `File not found - ${normalize(path)}`);
      if (n.type === 'dir') throw new FsError('EISDIR', path, `Access is denied - ${normalize(path)}`);
      return contentOf(n);
    },
    write, mkdir, rm, mv, rename, cp, mount, walk, addDrive,
    append(path, text) { const cur = fs.exists(path) ? fs.read(path) : ''; write(path, cur + text); },
    setAttrs(path, attrs) { const n = lookup(path); if (n) Object.assign(n.attrs, attrs); },
    setMeta(path, meta) { const n = lookup(path); if (n) Object.assign(n.meta, meta); },
    drives() {
      return [...driveInfo.values()].map((d) => { const u = used(drives.get(d.letter)); return { ...d, used: u, free: Math.max(0, d.total - u) }; });
    },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** Replay the visitor's saved changes. Call once, after all mounts. */
    restore() {
      let saved = [];
      try { saved = JSON.parse(localStorage.getItem(persistKey) || '[]'); } catch { saved = []; }
      replaying = true;
      for (const r of saved) {
        try {
          if (r.op === 'mkdir') mkdir(r.path, { recursive: true });
          else if (r.op === 'write') write(r.path, r.text, { meta: r.meta });
          else if (r.op === 'rm') rm(r.path, { recursive: true });
          else if (r.op === 'mv') mv(r.path, r.to);
          else if (r.op === 'cp') cp(r.path, r.to);
        } catch { /* generated content changed between visits; skip what no longer applies */ }
      }
      replaying = false;
      journal = saved;
      journalSize = JSON.stringify(saved).length;
    },
    reset() { journal = []; try { localStorage.removeItem(persistKey); } catch { /* ignore */ } },
  };

  addDrive('C:', { label: 'CHADOWS95', type: 'hd', total: 1.27e9 });
  return fs;
}
