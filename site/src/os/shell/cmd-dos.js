// Chad-DOS built-in commands: the real ones, working against os.fs. Plus the Unix and PowerShell spellings people
// type out of habit. Registered with installDos(sh). Admin jokes and easter eggs are in cmd-admin.js.
import { C, stripAnsi } from './console.js';
import { fmtNum, wildcard, hasWild, tokenize, quoteArg } from './parse.js';
import { pad2, dosDate, dosTime, DAYS, VERSION, SERIAL } from './shell.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const denied = () => Object.assign(new Error('Access is denied'), { code: 'EACCES' });

/** Print text a screenful at a time when writing to the screen. */
export async function page(io, text) {
  const lines = String(text).replace(/\n$/, '').split('\n');
  if (!io.tty) { io.out(lines.join('\n') + '\n'); return true; }
  const per = Math.max(4, io.rows - 1); let used = 0;
  for (let i = 0; i < lines.length; i++) {
    const hgt = Math.max(1, Math.ceil(stripAnsi(lines[i]).length / io.cols));
    if (used > 0 && used + hgt > per) {
      io.out(C.inv('-- More --'));
      const k = await io.readKey();
      io.out('\x1b[K');
      if (k === 'q' || k === 'Q' || k === 'Escape') return false;
      used = k === 'Enter' ? per - 1 : 0;
    }
    io.out(lines[i] + '\n'); used += hgt;
  }
  return true;
}

export const shortParts = (e) => { const s = String(e.short || e.name).toUpperCase(); const i = s.lastIndexOf('.'); return i > 0 ? [s.slice(0, i), s.slice(i + 1)] : [s, '']; };
const volLines = (sh, drive) => { const d = sh.driveInfo(drive); return [` Volume in drive ${drive[0]} ${d && d.label ? 'is ' + d.label : 'has no label'}`, ` Volume Serial Number is ${drive[0] === 'C' ? SERIAL : drive[0] === 'D' ? '1996-0229' : '0000-0001'}`]; };
const notReady = (c, drive) => { c.err(`\nNot ready reading drive ${drive[0]}\nAbort, Retry, Fail? ` + C.dim('F')); return 1; };
const isBinary = (e, text) => !text && (e.size > 0);

export function installDos(sh) {
  const { os, fs, reg, con } = sh;
  const confirm = async (io, q) => { if (!io.tty) return true; io.out(q); const a = await io.readLine({}); return a != null && /^y/i.test(a.trim()); };
  const readText = (path) => { const st = fs.stat(path); const t = fs.read(path); return { st, text: t, binary: isBinary(st, t) }; };

  // ----------------------------------------------------------------------------------------------------------
  // DIR
  // ----------------------------------------------------------------------------------------------------------
  function listFor(dir, re, attr, order) {
    let list = fs.list(dir);
    if (re) list = list.filter((e) => re.test(e.name) || re.test(e.short));
    if (attr == null) list = list.filter((e) => !sh.isHidden(e));
    else for (const m of String(attr === true ? '' : attr).match(/-?[a-z]/g) || []) {
      const neg = m[0] === '-'; const k = m[m.length - 1];
      const test = (e) => (k === 'd' ? e.type === 'dir' : k === 'h' ? sh.isHidden(e) : k === 'r' ? !!e.attrs?.readonly : k === 's' ? !!e.attrs?.system : k === 'a' ? e.type === 'file' : true);
      list = list.filter((e) => test(e) !== neg);
    }
    const keys = String(order === true ? 'gn' : order || 'gn').match(/-?[a-z]/g) || [];
    const cmp = (a, b) => {
      for (const m of keys) {
        const neg = m[0] === '-' ? -1 : 1; const k = m[m.length - 1]; let d = 0;
        if (k === 'g') d = (a.type === 'dir' ? 0 : 1) - (b.type === 'dir' ? 0 : 1);
        else if (k === 'n') d = a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
        else if (k === 'e') d = (a.ext || '').localeCompare(b.ext || '');
        else if (k === 's') d = (a.size || 0) - (b.size || 0);
        else if (k === 'd') d = a.mtime - b.mtime;
        if (d) return d * neg;
      }
      return 0;
    };
    return list.sort(cmp);
  }

  function dirLine(e, lower) {
    const [n, x] = shortParts(e); const d = e.mtime instanceof Date ? e.mtime : new Date(e.mtime || 0);
    const mid = e.type === 'dir' ? '  <DIR>       ' : fmtNum(e.size || 0).padStart(14);
    const long = lower ? e.name.toLowerCase() : e.name;
    return `${n.padEnd(8)} ${x.padEnd(3)}${mid}  ${dosDate(d)}  ${dosTime(d)} ${long}`;
  }

  reg('dir', {
    group: 'files', help: 'Displays a list of files and subdirectories in a directory.',
    usage: 'DIR [drive:][path][filename] [/P] [/W] [/B] [/S] [/A[:attribs]] [/O[:order]] [/L]\n\n  /P   Pauses after each screenful.\n  /W   Wide list format.\n  /B   Bare format (names only).\n  /S   Includes every subdirectory.\n  /A   Shows hidden files too.  /A:D directories only, /A:-D files only.\n  /O   Sort order: N name, E extension, S size, D date, G directories first. Prefix - to reverse.\n  /L   Lowercase.',
    async run(c) {
      const { sw } = c; const bare = sw.has('b'), wide = sw.has('w'), rec = sw.has('s'), lower = sw.has('l');
      const attr = sw.has('a') ? sw.get('a') : null; const order = sw.has('o') ? sw.get('o') : 'gn';
      const specs = c.pos.length ? c.pos : ['.'];
      const out = []; let code = 0;
      for (const spec of specs) {
        let abs; try { abs = sh.resolve(spec); } catch { c.err('Invalid directory'); return 1; }
        const drive = abs.slice(0, 2).toUpperCase();
        if (!sh.driveInfo(drive)) { c.err('Invalid drive specification'); return 1; }
        if (!sh.driveReady(drive)) return notReady(c, drive);
        let dir, re = null;
        if (!hasWild(spec) && fs.isDir(abs)) dir = fs.real(abs);
        else { dir = fs.dirname(abs); re = wildcard(fs.basename(abs)); if (!fs.isDir(dir)) { c.err('Path not found'); return 1; } dir = fs.real(dir); }
        if (!bare) out.push('', ...volLines(sh, drive));
        let tf = 0, td = 0, tb = 0, sections = 0;
        const section = (d) => {
          c.io.check();
          const list = listFor(d, re, attr, order);
          if (list.length || !rec) {
            if (!bare) out.push(` Directory of ${d}`, '');
            if (!list.length) { if (!bare) out.push('File not found', ''); else out.push('File not found'); code = 1; }
            else {
              sections++;
              const rows = []; const isRoot = /^[A-Z]:\\$/i.test(d);
              if (!bare && !re && !isRoot && attr !== '-d') { const st = fs.stat(d); for (const dot of ['.', '..']) rows.push({ ...st, type: 'dir', name: dot, short: dot, dot: true }); }
              rows.push(...list);
              if (bare) for (const e of list) out.push(rec ? e.path : lower ? e.name.toLowerCase() : e.name);
              else if (wide) {
                let ln = '';
                rows.forEach((e, i) => { const s = String(e.short || e.name).toUpperCase(); ln += (e.type === 'dir' ? `[${s}]` : s).padEnd(16); if (i % 5 === 4) { out.push(ln.trimEnd()); ln = ''; } });
                if (ln) out.push(ln.trimEnd());
              } else for (const e of rows) out.push(e.dot ? `${e.name.padEnd(12)}  <DIR>         ${dosDate(e.mtime)}  ${dosTime(e.mtime)} ${e.name}` : dirLine(e, lower));
              const files = list.filter((e) => e.type === 'file'); const bytes = files.reduce((s, e) => s + (e.size || 0), 0);
              const nd = rows.length - files.length; tf += files.length; td += nd; tb += bytes;
              if (!bare) { out.push(`${String(files.length).padStart(10)} file(s)${fmtNum(bytes).padStart(15)} bytes`); if (rec) out.push(''); }
            }
          }
          if (rec) for (const e of fs.list(d)) if (e.type === 'dir' && (attr != null || !sh.isHidden(e))) section(e.path);
        };
        section(dir);
        if (rec && !sections && code === 0) { out.push('File not found'); code = 1; }
        if (!bare) {
          const free = sh.driveInfo(drive)?.free ?? 0;
          if (rec && sections) out.push('Total files listed:', `${String(tf).padStart(10)} file(s)${fmtNum(tb).padStart(15)} bytes`);
          out.push(`${String(td).padStart(10)} dir(s) ${fmtNum(free).padStart(15)} bytes free`);
        }
      }
      const text = out.join('\n') + '\n';
      if (sw.has('p')) await page(c.io, text); else c.out(text);
      return code;
    },
  });

  // ----------------------------------------------------------------------------------------------------------
  // CD / drives / directories
  // ----------------------------------------------------------------------------------------------------------
  function chdir(c, target) {
    if (target === '-' && sh.prevCwd) target = sh.prevCwd;
    let abs; try { abs = sh.resolve(target); } catch { c.err('Invalid directory'); return 1; }
    const drive = abs.slice(0, 2).toUpperCase();
    if (!sh.driveInfo(drive)) { c.err('Invalid drive specification'); return 1; }
    if (!sh.driveReady(drive)) return notReady(c, drive);
    if (!fs.isDir(abs)) { c.err(fs.isFile(abs) ? 'Invalid directory' : 'Invalid directory'); return 1; }
    sh.prevCwd = sh.cwd; sh.cwd = abs;
    return 0;
  }
  reg('cd chdir', {
    group: 'files', help: 'Displays the name of or changes the current directory.',
    usage: 'CD [drive:][path]\nCD ..\n\n  ..   Changes to the parent directory.\n  \\    Changes to the root.\n\nType CD with no parameters to display the current drive and directory.\nTab completes folder names. Quotes are optional around names with spaces.',
    run(c) {
      const t = (c.pos.length ? c.rest.replace(/^\/d\s+/i, '') : '').trim().replace(/^"(.*)"$/, '$1');
      if (!t) { c.line(sh.display(sh.cwd)); return 0; }
      return chdir(c, t);
    },
  });
  reg('pushd', { group: 'files', help: 'Saves the current directory, then changes to a new one.', usage: 'PUSHD [path]', run(c) { const t = c.pos[0]; if (!t) { sh.dirStack.forEach((d) => c.line(d)); return 0; } const was = sh.cwd; const r = chdir(c, t); if (r === 0) sh.dirStack.push(was); return r; } });
  reg('popd', { group: 'files', help: 'Returns to the directory saved by PUSHD.', usage: 'POPD', run() { const d = sh.dirStack.pop(); if (d && fs.isDir(d)) sh.cwd = d; return 0; } });

  reg('md mkdir', {
    group: 'files', help: 'Creates a directory.', usage: 'MD [drive:]path',
    run(c) {
      const names = c.args.filter((a) => a !== '-p'); const deep = c.args.includes('-p');
      if (!names.length) { c.err('Required parameter missing'); return 1; }
      let code = 0;
      for (const n of names) {
        const abs = sh.resolve(n);
        if (fs.exists(abs)) { if (!deep) { c.err(`Directory already exists - ${n}`); code = 1; } continue; }
        if (sh.sealed(fs.dirname(abs))) { c.err('Access is denied'); code = 1; continue; }
        try { fs.mkdir(abs, { recursive: deep }); } catch (e) { c.err(e.code === 'EINVAL' ? 'Invalid directory name' : 'Unable to create directory'); code = 1; }
      }
      return code;
    },
  });

  function removeDir(c, abs, shown, { recursive }) {
    if (!fs.isDir(abs)) { c.err('Invalid path, not directory,\nor directory not empty'); return 1; }
    const real = fs.real(abs);
    if (sh.isProtected(real) || sh.sealed(real) || fs.stat(real).attrs?.readonly) { c.err(`Access is denied - ${shown}`); return 1; }
    if ((sh.cwd + '\\').toLowerCase().startsWith((real + '\\').toLowerCase())) { c.err(`Attempt to remove current directory - ${shown}`); return 1; }
    try { fs.rm(real, { recursive }); return 0; } catch (e) { c.err(e.code === 'ENOTEMPTY' ? 'Invalid path, not directory,\nor directory not empty' : sh.fsMessage(e)); return 1; }
  }
  reg('rd rmdir', {
    group: 'files', help: 'Removes (deletes) a directory.', usage: 'RD [/S] [/Q] [drive:]path\n\n  /S   Removes the directory and everything in it. Asks first.\n  /Q   Does not ask.',
    async run(c) {
      if (!c.pos.length) { c.err('Required parameter missing'); return 1; }
      let code = 0;
      for (const n of c.pos) {
        const abs = sh.resolve(n); const rec = c.sw.has('s');
        if (rec && fs.isDir(abs) && !c.sw.has('q') && fs.list(abs).length && !(await confirm(c.io, `${n}, Are you sure (Y/N)? `))) continue;
        code = removeDir(c, abs, n, { recursive: rec }) || code;
      }
      return code;
    },
  });

  // ----------------------------------------------------------------------------------------------------------
  // DEL / COPY / MOVE / REN
  // ----------------------------------------------------------------------------------------------------------
  const filesFor = (spec) => {
    const abs = sh.resolve(spec);
    if (!hasWild(spec) && fs.isDir(abs)) return { dir: fs.real(abs), files: fs.list(abs).filter((e) => e.type === 'file' && !sh.isHidden(e)), all: true };
    const g = sh.glob(spec); if (!g) return null;
    return { dir: g.dir, files: g.entries.filter((e) => e.type === 'file'), all: /^\*(\.\*)?$/.test(g.pattern || '') };
  };
  reg('del erase', {
    group: 'files', help: 'Deletes one or more files. There is no undo at the DOS prompt.', usage: 'DEL [drive:][path]filename [/P]\n\n  /P   Prompts for confirmation before deleting each file.\n\nWildcards work. DEL *.* asks first, because it has met people.',
    async run(c) {
      if (!c.pos.length) { c.err('Required parameter missing'); return 1; }
      let code = 0;
      for (const spec of c.pos) {
        const f = filesFor(spec);
        if (!f || !f.files.length) { c.err('File not found'); code = 1; continue; }
        if (f.all && !c.sw.has('q') && !(await confirm(c.io, 'All files in directory will be deleted!\nAre you sure (Y/N)? '))) continue;
        for (const e of f.files) {
          if (c.sw.has('p') && !(await confirm(c.io, `${e.path},    Delete (Y/N)? `))) continue;
          if (e.attrs?.readonly || sh.sealed(e.path)) { c.err(`Access is denied - ${e.name}`); code = 1; continue; }
          fs.rm(e.path);
        }
      }
      return code;
    },
  });

  async function readCon(c) {
    const lines = [];
    for (;;) { const l = await c.io.readLine({ tab: '\t' }); if (l == null) break; const z = l.indexOf('\x1a'); if (z >= 0) { if (z > 0) lines.push(l.slice(0, z)); break; } lines.push(l); }
    return lines.length ? lines.join('\r\n') + '\r\n' : '';
  }
  reg('copy', {
    group: 'files', help: 'Copies one or more files to another location.', usage: 'COPY source [destination] [/Y]\nCOPY CON filename        type a file by hand; finish with Ctrl+Z, Enter\n\n  /Y   Overwrites without asking.',
    async run(c) {
      // COPY a + b dest, COPY a+b dest, COPY a +b dest: fold the plus signs back into one source list
      const folded = []; let glue = false;
      for (const t of c.pos) {
        if (/^\++$/.test(t)) { glue = true; continue; }
        const core = t.replace(/^\++|\++$/g, '');
        if ((glue || t.startsWith('+')) && folded.length) folded[folded.length - 1] += '+' + core; else folded.push(core);
        glue = t.endsWith('+');
      }
      const [src, dst] = folded;
      if (!src) { c.err('Required parameter missing'); return 1; }
      if (/^con:?$/i.test(src)) {
        if (!dst) { c.err('Required parameter missing'); return 1; }
        const target = sh.resolve(dst); if (sh.sealed(fs.dirname(target))) { c.err('Access is denied'); return 1; }
        const text = c.io.tty ? await readCon(c) : (c.io.stdin || '');
        sh.guardWrite(target); fs.write(target, text); c.line('        1 file(s) copied'); return 0;
      }
      const parts = src.split('+').filter(Boolean);
      if (parts.length > 1) { // a+b c
        if (!dst) { c.err('Required parameter missing'); return 1; }
        let text = ''; for (const p of parts) { const a = sh.resolve(p); if (!fs.isFile(a)) { c.err(`File not found - ${p}`); c.line('        0 file(s) copied'); return 1; } text += fs.read(a); c.line(fs.stat(a).name); }
        const target = sh.resolve(dst); sh.guardWrite(target); fs.write(target, text); c.line('        1 file(s) copied'); return 0;
      }
      const f = filesFor(src);
      if (!f || !f.files.length) { c.err(`File not found - ${src}`); c.line('        0 file(s) copied'); return 1; }
      const dest = sh.resolve(dst || '.'); const toDir = fs.isDir(dest);
      if (!toDir && f.files.length > 1) { c.err('Cannot copy several files onto one. Name a directory.'); c.line('        0 file(s) copied'); return 1; }
      if (sh.sealed(toDir ? dest : fs.dirname(dest))) { c.err('Access is denied'); c.line('        0 file(s) copied'); return 1; }
      let n = 0, all = c.sw.has('y') || !c.io.tty || !!sh.batch;
      for (const e of f.files) {
        const target = toDir ? fs.join(dest, e.name) : dest;
        if (fs.real(target) === e.path) { c.err('File cannot be copied onto itself'); continue; }
        if (f.files.length > 1) c.line(e.name);
        if (fs.exists(target) && !all) {
          c.out(`Overwrite ${fs.real(target)} (Yes/No/All)? `); const a = ((await c.io.readLine({})) || '').trim().toLowerCase();
          if (a.startsWith('a')) all = true; else if (!a.startsWith('y')) continue;
        }
        try { if (fs.exists(target) && fs.stat(target).attrs?.readonly) throw denied(); fs.cp(e.path, target); n++; } catch (er) { c.err(sh.fsMessage(er)); }
      }
      c.line(`${String(n).padStart(9)} file(s) copied`);
      return n ? 0 : 1;
    },
  });
  reg('xcopy', {
    group: 'files', help: 'Copies files and directory trees.', usage: 'XCOPY source destination [/S] [/E]',
    run(c) {
      const [src, dst] = c.pos; if (!src || !dst) { c.err('Invalid number of parameters'); return 1; }
      const a = sh.resolve(src), b = sh.resolve(dst);
      if (!fs.exists(a)) { c.err(`File not found - ${src}`); c.line('0 File(s) copied'); return 1; }
      if (sh.sealed(fs.isDir(b) ? b : fs.dirname(b))) { c.err('Access is denied'); return 1; }
      let n = 0; fs.walk(a, (e) => { if (e.type === 'file') n++; });
      if (fs.isFile(a)) n = 1;
      fs.cp(a, b); c.line(`${n} File(s) copied`); return 0;
    },
  });
  reg('move', {
    group: 'files', help: 'Moves files and renames files and directories.', usage: 'MOVE source destination',
    run(c) {
      const [src, dst] = c.pos; if (!src || !dst) { c.err('Required parameter missing'); return 1; }
      const g = hasWild(src) ? sh.glob(src) : { entries: fs.exists(sh.resolve(src)) ? [fs.stat(sh.resolve(src))] : [] };
      if (!g || !g.entries.length) { c.err(`Cannot move ${src} - No such file or directory`); return 1; }
      const dest = sh.resolve(dst); let code = 0;
      if (g.entries.length > 1 && !fs.isDir(dest)) { c.err('Cannot move multiple files to a single file'); return 1; }
      for (const e of g.entries) {
        const target = fs.isDir(dest) ? fs.join(dest, e.name) : dest;
        if (e.attrs?.readonly || sh.isProtected(e.path) || sh.sealed(e.path) || sh.sealed(fs.dirname(target))) { c.line(`${e.path} => ${target} [Access is denied]`); code = 1; continue; }
        try { const to = fs.mv(e.path, dest); c.line(`${e.path} => ${to} [ok]`); } catch (er) { c.line(`${e.path} => ${target} [${sh.fsMessage(er)}]`); code = 1; }
      }
      return code;
    },
  });
  reg('ren rename', {
    group: 'files', help: 'Renames a file or directory.', usage: 'REN [drive:][path]filename1 filename2\n\nYou cannot give filename2 a new drive or path. Use MOVE for that.',
    run(c) {
      const [src, dst] = c.pos; if (!src || !dst) { c.err('Required parameter missing'); return 1; }
      if (/[\\/:]/.test(dst)) { c.err('Invalid parameter'); return 1; }
      const g = hasWild(src) ? sh.glob(src) : { entries: fs.exists(sh.resolve(src)) ? [fs.stat(sh.resolve(src))] : [] };
      if (!g || !g.entries.length) { c.err('Duplicate file name or file not found'); return 1; }
      let code = 0;
      for (const e of g.entries) {
        let name = dst;
        if (hasWild(dst)) { const i = e.name.lastIndexOf('.'); const base = i > 0 ? e.name.slice(0, i) : e.name; const ext = i > 0 ? e.name.slice(i + 1) : ''; const j = dst.lastIndexOf('.'); const nb = j >= 0 ? dst.slice(0, j) : dst; const nx = j >= 0 ? dst.slice(j + 1) : ''; name = (nb === '*' ? base : nb) + (j >= 0 ? '.' + (nx === '*' ? ext : nx) : ''); }
        const target = fs.join(fs.dirname(e.path), name);
        if (fs.exists(target) && fs.real(target) !== e.path) { c.err('Duplicate file name or file not found'); code = 1; continue; }
        if (e.attrs?.readonly || sh.isProtected(e.path) || sh.sealed(e.path)) { c.err('Access is denied'); code = 1; continue; }
        fs.mv(e.path, target);
      }
      return code;
    },
  });

  // ----------------------------------------------------------------------------------------------------------
  // TYPE / MORE / FIND / SORT
  // ----------------------------------------------------------------------------------------------------------
  const binaryNote = (e) => `${e.ext === 'bmp' ? 'BM' : e.ext === 'exe' || e.ext === 'dll' ? 'MZ' : ''}${C.dim(`  [${fmtNum(e.size)} bytes of not-text. TYPE is for text; try  START ${quoteArg(e.name)}]`)}\n`;
  function gather(c, specs, { title = false } = {}) {
    let text = ''; let code = 0;
    for (const spec of specs) {
      const abs = sh.resolve(spec);
      if (fs.isDir(abs) && !hasWild(spec)) { c.err('Access is denied'); code = 1; continue; }
      const g = sh.glob(spec); const files = g ? g.entries.filter((e) => e.type === 'file') : [];
      if (!files.length) { c.err(`File not found - ${spec}`); code = 1; continue; }
      for (const e of files) {
        const r = readText(e.path);
        if (title || files.length > 1 || specs.length > 1) text += `\n---------- ${String(e.short || e.name).toUpperCase() === e.name.toUpperCase() ? e.name.toUpperCase() : e.name}\n`;
        text += r.binary ? binaryNote(e) : r.text.replace(/\r\n/g, '\n');
        if (text && !text.endsWith('\n')) text += '\n';
      }
    }
    return { text, code };
  }
  reg('type', {
    group: 'files', help: 'Displays the contents of a text file.', usage: 'TYPE [drive:][path]filename\n\nLong file?  TYPE README.md | MORE',
    run(c) { if (!c.pos.length) { c.err('Required parameter missing'); return 1; } const { text, code } = gather(c, c.pos); if (text) c.out(text); return code; },
  });
  reg('more less', {
    group: 'files', help: 'Displays output one screen at a time.', usage: 'MORE filename\ncommand | MORE\n\nSpace: next page.  Enter: next line.  Q: quit.',
    async run(c) {
      let text = c.io.stdin;
      if (c.pos.length) { const g = gather(c, c.pos); if (g.code && !g.text) return g.code; text = g.text; }
      if (text == null) { c.err('Required parameter missing'); return 1; }
      await page(c.io, text); return 0;
    },
  });

  function findUnix(c) { // find <dir> [-name pattern] [-type d|f]
    const a = c.args; const root = sh.resolve(a[0] && !a[0].startsWith('-') ? a[0] : '.');
    if (!fs.isDir(root)) { c.err(`find: '${a[0]}': No such file or directory`); return 1; }
    const ni = a.findIndex((x) => x === '-name' || x === '-iname'); const re = ni >= 0 && a[ni + 1] ? wildcard(a[ni + 1]) : null;
    const ti = a.indexOf('-type'); const type = ti >= 0 ? a[ti + 1] : null;
    const out = []; fs.walk(root, (e) => { if (sh.isHidden(e)) return; if (re && !re.test(e.name)) return; if (type && (type === 'd') !== (e.type === 'dir')) return; out.push(e.path); });
    c.out(out.join('\n') + (out.length ? '\n' : '')); return out.length ? 0 : 1;
  }
  reg('find', {
    group: 'files', help: 'Searches for a text string in a file or files.', usage: 'FIND [/V] [/C] [/N] [/I] "string" [[drive:][path]filename[ ...]]\n\n  /V   Displays all lines NOT containing the string.\n  /C   Displays only the count of matching lines.\n  /N   Displays line numbers.\n  /I   Ignores case.\n\nAlso works at the end of a pipe:  DIR /S /B | FIND "README"',
    run(c) {
      const qi = c.toks.findIndex((t) => t.quoted);
      if (qi < 0) { if (c.args.length && (c.args.some((x) => /^-(name|iname|type)$/.test(x)) || c.args[0] === '.' || fs.isDir(sh.resolve(c.args[0])))) return findUnix(c); c.err('FIND: Parameter format not correct'); return 2; }
      const needle = c.toks[qi].text; const { sw } = c; const ic = sw.has('i'); const want = ic ? needle.toLowerCase() : needle;
      const files = c.toks.slice(qi + 1).filter((t) => !/^\/[a-z]$/i.test(t.text)).map((t) => t.text);
      const scan = (text, label) => {
        const lines = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n'); const hits = [];
        lines.forEach((l, i) => { const has = (ic ? l.toLowerCase() : l).includes(want); if (has !== sw.has('v')) hits.push(sw.has('n') ? `[${i + 1}]${l}` : l); });
        if (label != null) c.out(`\n---------- ${label}${sw.has('c') ? ': ' + hits.length + '\n' : '\n'}`); else if (sw.has('c')) c.line(String(hits.length));
        if (!sw.has('c') && hits.length) c.out(hits.join('\n') + '\n');
        return hits.length;
      };
      let found = 0;
      if (!files.length) { if (c.io.stdin == null) { c.err('FIND: Parameter format not correct'); return 2; } found = scan(c.io.stdin, null); }
      else for (const spec of files) {
        const g = sh.glob(spec); const list = g ? g.entries.filter((e) => e.type === 'file') : [];
        if (!list.length) { c.err(`File not found - ${spec.toUpperCase()}`); continue; }
        for (const e of list) found += scan(fs.read(e.path), e.name.toUpperCase());
      }
      return found ? 0 : 1;
    },
  });
  reg('sort', {
    group: 'files', help: 'Sorts input and writes the result to the screen, a file or another device.', usage: 'SORT [/R] [filename]\ncommand | SORT\n\n  /R   Reverses the sort order.',
    run(c) {
      let text = c.io.stdin; if (c.pos.length) { const g = gather(c, c.pos); if (g.code) return g.code; text = g.text; }
      if (text == null) { c.err('Required parameter missing'); return 1; }
      const lines = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
      if (c.sw.has('r') || c.args.includes('-r')) lines.reverse();
      c.out(lines.join('\n') + '\n'); return 0;
    },
  });

  // ----------------------------------------------------------------------------------------------------------
  // screen, environment, session
  // ----------------------------------------------------------------------------------------------------------
  reg('echo', {
    raw: true, group: 'batch', help: 'Displays messages, or turns command echoing on or off.', usage: 'ECHO [ON | OFF]\nECHO [message]\nECHO.          a blank line',
    run(c) {
      const t = c.rest;
      if (c.glued) { c.line(t); return 0; }
      if (t === '/?') { sh.showHelp(c.cmd, c.io); return 0; }
      if (!t.trim()) { c.line(`ECHO is ${sh.echo ? 'on' : 'off'}`); return 0; }
      if (/^on$/i.test(t.trim())) { sh.echo = true; return 0; }
      if (/^off$/i.test(t.trim())) { sh.echo = false; return 0; }
      c.line(t); return 0;
    },
  });
  reg('cls clear clear-host', { group: 'screen', help: 'Clears the screen.', usage: 'CLS', run(c) { if (c.io.tty) con.clear(); return 0; } });
  reg('ver', { group: 'system', help: 'Displays the Chadows version.', usage: 'VER', run(c) { c.out(`\n${VERSION}\n\n`); return 0; } });
  reg('vol', { group: 'system', help: 'Displays the disk volume label and serial number.', usage: 'VOL [drive:]', run(c) { const d = (c.pos[0] || sh.drive).slice(0, 2).toUpperCase(); if (!sh.driveInfo(d)) { c.err('Invalid drive specification'); return 1; } if (!sh.driveReady(d)) return notReady(c, d); c.out('\n' + volLines(sh, d).join('\n') + '\n\n'); return 0; } });
  reg('date', {
    group: 'system', help: 'Displays the date. Setting it is not allowed; it has been 1995 in here for a while.', usage: 'DATE [/T]',
    async run(c) {
      const d = new Date(); const s = `${DAYS[d.getDay()]} ${dosDate(d)}`;
      if (c.sw.has('t') || !c.io.tty || sh.batch || c.args.length) { c.line(c.sw.has('t') ? s : `Current date is ${s}`); return 0; }
      c.out(`Current date is ${s}\nEnter new date (mm-dd-yy): `); const a = await c.io.readLine({});
      if (a && a.trim()) c.line('Nice try. The date is load-bearing.'); return 0;
    },
  });
  reg('time', {
    group: 'system', help: 'Displays the system time.', usage: 'TIME [/T]',
    async run(c) {
      const d = new Date(); const h = d.getHours(); const s = `${String(h % 12 || 12).padStart(2)}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${pad2(Math.floor(d.getMilliseconds() / 10))}${h < 12 ? 'a' : 'p'}`;
      if (c.sw.has('t') || !c.io.tty || sh.batch || c.args.length) { c.line(c.sw.has('t') ? s.trim() : `Current time is ${s}`); return 0; }
      c.out(`Current time is ${s}\nEnter new time: `); const a = await c.io.readLine({});
      if (a && a.trim()) c.line('Time is the one thing on this machine you cannot edit.'); return 0;
    },
  });
  reg('set', {
    raw: true, group: 'batch', help: 'Displays, sets, or removes environment variables.', usage: 'SET [variable=[string]]\n\nSET alone lists everything. %VARIABLE% expands on any command line.',
    run(c) {
      const t = c.rest.trim();
      if (t === '/?') { sh.showHelp(c.cmd, c.io); return 0; }
      if (!t) { for (const k of [...sh.env.keys()].sort()) c.line(`${k}=${sh.env.get(k)}`); return 0; }
      const eq = t.indexOf('=');
      if (eq < 0) { const hits = [...sh.env.keys()].filter((k) => k.startsWith(t.toUpperCase())).sort(); if (!hits.length) { c.err(`Environment variable ${t} not defined`); return 1; } hits.forEach((k) => c.line(`${k}=${sh.env.get(k)}`)); return 0; }
      const k = t.slice(0, eq).trim().toUpperCase(); const v = t.slice(eq + 1);
      if (!k) { c.err('Syntax error'); return 1; }
      if (v === '') sh.env.delete(k); else sh.env.set(k, v);
      return 0;
    },
  });
  reg('path', { raw: true, group: 'batch', help: 'Displays or sets the search path for programs.', usage: 'PATH [[drive:]path[;...]]\nPATH ;     clears it', run(c) { const t = c.rest.trim(); if (t === '/?') { sh.showHelp(c.cmd, c.io); return 0; } if (!t) c.line(sh.env.get('PATH') ? `PATH=${sh.env.get('PATH')}` : 'No Path'); else if (t === ';') sh.env.delete('PATH'); else sh.env.set('PATH', t.replace(/^=/, '').toUpperCase()); return 0; } });
  reg('prompt', {
    raw: true, group: 'screen', help: 'Changes the command prompt.',
    usage: 'PROMPT [text]\n\n  $P  current drive and path     $G  >      $N  drive      $D  date     $T  time\n  $V  version                    $L  <      $_  new line   $$  $        $Q  =\n\nPROMPT alone puts it back to $P$G. Try:  PROMPT $T $P$G',
    run(c) { const t = c.rest; if (t.trim() === '/?') { sh.showHelp(c.cmd, c.io); return 0; } if (!t.trim()) sh.env.set('PROMPT', '$P$G'); else sh.env.set('PROMPT', t); return 0; },
  });
  reg('title', { raw: true, group: 'screen', help: 'Sets the window title.', usage: 'TITLE [string]', run(c) { const t = c.rest.trim(); if (t === '/?') { sh.showHelp(c.cmd, c.io); return 0; } sh.title = t || null; sh.onTitle?.(); return 0; } });
  reg('color', {
    group: 'screen', help: 'Sets the console foreground and background colours.',
    usage: 'COLOR [bf]\n\n  b = background, f = foreground, each one hex digit:\n\n    0 Black    4 Red       8 Gray           C Light Red\n    1 Blue     5 Purple    9 Light Blue     D Light Purple\n    2 Green    6 Yellow    A Light Green    E Light Yellow\n    3 Aqua     7 White     B Light Aqua     F Bright White\n\nCOLOR alone restores the default. COLOR 0A is the one you want.',
    run(c) {
      const a = (c.pos[0] || '').trim();
      if (!a) { con.setColor(7, 0); sh.saveLook?.(); return 0; }
      if (!/^[0-9a-f]{1,2}$/i.test(a)) { sh.showHelp(c.cmd, c.io); return 1; }
      const bg = a.length === 2 ? parseInt(a[0], 16) : 0; const fg = parseInt(a[a.length - 1], 16);
      if (bg === fg) { c.err('Foreground and background are the same colour. That is called a blank screen.'); return 1; }
      con.setColor(fg, bg); sh.saveLook?.(); return 0;
    },
  });
  reg('doskey', {
    raw: true, group: 'system', help: 'Recalls commands and creates macros.', usage: 'DOSKEY /HISTORY          shows every command typed here\nDOSKEY /MACROS           lists macros\nDOSKEY name=text         defines a macro ($* = its arguments)\n\nUp/Down recall commands. F7 shows the list. F3 repeats the last line. Tab completes.',
    run(c) {
      const t = c.rest.trim();
      if (t === '/?') { sh.showHelp(c.cmd, c.io); return 0; }
      if (/^\/h(istory)?$/i.test(t)) { sh.history.forEach((l) => c.line(l)); return 0; }
      if (/^\/m(acros)?$/i.test(t)) { for (const [k, v] of sh.macros) c.line(`${k}=${v}`); return 0; }
      const eq = t.indexOf('='); if (eq > 0) { const k = t.slice(0, eq).trim().toLowerCase(); const v = t.slice(eq + 1); if (v) sh.macros.set(k, v); else sh.macros.delete(k); return 0; }
      c.line('DOSKey installed.'); return 0;
    },
  });
  reg('history', { group: 'unix', help: 'Lists the commands typed in this window.', usage: 'history', run(c) { sh.history.forEach((l, i) => c.line(`${String(i + 1).padStart(5)}  ${l}`)); return 0; } });
  reg('exit quit logout', { group: 'system', help: 'Closes the Chad-DOS prompt.', usage: 'EXIT', run() { sh.exited = true; if (sh.batch) sh.batch.exit = true; return 0; } });

  // ----------------------------------------------------------------------------------------------------------
  // batch language
  // ----------------------------------------------------------------------------------------------------------
  reg('rem', { raw: true, group: 'batch', help: 'Records comments in a batch file.', usage: 'REM [comment]', run() { return sh.errorlevel; } });
  reg('pause', { group: 'batch', help: 'Suspends a batch file and waits for a key.', usage: 'PAUSE', async run(c) { if (!c.io.tty) return 0; c.out('Press any key to continue . . . '); await c.io.readKey(); c.out('\n'); return sh.errorlevel; } });
  reg('goto', { raw: true, group: 'batch', help: 'Jumps to a labelled line in a batch file.', usage: 'GOTO label\n\nA label is a line that starts with a colon, like  :again', run(c) { const l = c.rest.trim().replace(/^:/, '').split(/\s+/)[0].toLowerCase(); if (!l) { c.err('Label not found'); return 1; } if (sh.batch) sh.batch.goto = l; return sh.errorlevel; } });
  reg('call', { raw: true, group: 'batch', help: 'Calls one batch file from another.', usage: 'CALL [drive:][path]filename [parameters]', run(c) { return c.rest.trim() ? sh.runCommand(c.rest, c.io) : 0; } });
  reg('shift', { group: 'batch', help: 'Shifts the batch parameters %1, %2... one place left.', usage: 'SHIFT', run() { if (sh.batch) sh.batch.args.splice(1, 1); return sh.errorlevel; } });
  reg('if', {
    raw: true, group: 'batch', help: 'Runs a command only if a condition is true.', usage: 'IF [NOT] EXIST filename command\nIF [NOT] ERRORLEVEL number command\nIF [NOT] string1==string2 command',
    async run(c) {
      let t = c.rest.trim(); if (t === '/?') { sh.showHelp(c.cmd, c.io); return 0; }
      let ic = false; if (/^\/i\s+/i.test(t)) { ic = true; t = t.replace(/^\/i\s+/i, ''); }
      let not = false; if (/^not\s+/i.test(t)) { not = true; t = t.replace(/^not\s+/i, ''); }
      let ok, cmd;
      let m = /^exist\s+("[^"]*"|\S+)\s*(.*)$/i.exec(t);
      if (m) { const p = m[1].replace(/"/g, ''); const g = hasWild(p) ? sh.glob(p) : null; ok = g ? g.entries.length > 0 : fs.exists(sh.resolve(p)); cmd = m[2]; }
      else if ((m = /^errorlevel\s+(-?\d+)\s*(.*)$/i.exec(t))) { ok = sh.errorlevel >= Number(m[1]); cmd = m[2]; }
      else if ((m = /^("[^"]*"|[^\s=]*)\s*==\s*("[^"]*"|\S*)\s*(.*)$/.exec(t))) { ok = ic ? m[1].toLowerCase() === m[2].toLowerCase() : m[1] === m[2]; cmd = m[3]; }
      else { c.err('Syntax error'); return 1; }
      if (ok !== not && cmd.trim()) return sh.runLine(cmd, c.io, { expanded: true });
      return sh.errorlevel;
    },
  });
  reg('for', {
    raw: true, group: 'batch', help: 'Runs a command for each item in a set.', usage: 'FOR %variable IN (set) DO command\n\nUse %%variable inside a batch file. Wildcards in the set match file names.\n\n  FOR %f IN (*.txt) DO TYPE %f',
    async run(c) {
      const m = /^%{1,2}([A-Za-z])\s+in\s+\((.*?)\)\s+do\s+(.+)$/i.exec(c.rest.trim());
      if (!m) { if (c.rest.trim() === '/?') { sh.showHelp(c.cmd, c.io); return 0; } c.err('Syntax error'); return 1; }
      const items = [];
      for (const t of tokenize(m[2].replace(/,/g, ' '))) { if (hasWild(t.text) && !t.quoted) { const g = sh.glob(t.text); for (const e of g?.entries || []) items.push(e.name); } else items.push(t.text); }
      const re = new RegExp('%{1,2}' + m[1], 'g'); let code = 0, n = 0;
      for (const it of items) { c.io.check(); if (++n > 500) break; code = await sh.runLine(m[3].replace(re, () => quoteArg(it)), c.io, { expanded: true }); if (sh.exited || sh.batch?.goto) break; }
      return code;
    },
  });
  for (const n of ['lh', 'loadhigh', 'mode', 'break', 'verify', 'smartdrv', 'mscdex', 'keyb', 'lock', 'unlock', 'chcp', 'setlocal', 'endlocal']) {
    reg(n, { raw: true, hidden: true, help: 'Accepted for old times\' sake. Does nothing, quickly.', run() { return 0; } });
  }

  // ----------------------------------------------------------------------------------------------------------
  // programs
  // ----------------------------------------------------------------------------------------------------------
  reg('edit', {
    group: 'system', help: 'Opens a file in Notepad.', usage: 'EDIT [drive:][path]filename\n\nIf the file does not exist yet, EDIT creates it.',
    run(c) {
      if (!os.apps.has('notepad')) { c.err('EDIT needs Notepad, and Notepad is not on this machine.'); return 1; }
      const name = c.pos[0]; if (!name) { os.launch('notepad', {}); return 0; }
      const abs = sh.resolve(name);
      if (fs.isDir(abs)) { c.err('Access is denied'); return 1; }
      if (!fs.exists(abs)) { if (sh.sealed(fs.dirname(abs))) { c.err('Access is denied'); return 1; } if (!fs.isDir(fs.dirname(abs))) { c.err('Path not found'); return 1; } fs.write(abs, ''); }
      os.launch('notepad', { path: fs.real(abs) }); return 0;
    },
  });
  reg('start', {
    raw: true, group: 'system', help: 'Opens a program, a file, a folder, or one of the works.',
    usage: 'START [program | file | folder | work]\n\n  START .                 opens the current folder in Explorer\n  START README.md         opens a file with whatever opens that kind of file\n  START CK-007            opens a work by id, name or slug\n  START                   opens another Chad-DOS prompt',
    complete(i, text) { return [...os.apps.values()].filter((d) => d.exe).map((d) => d.exe.replace(/\.[a-z0-9]+$/i, '').toLowerCase()); },
    run(c) {
      const t = c.rest.trim().replace(/^"[^"]*"\s+(?=\S)/, ''); // START "title" thing
      if (t === '/?') { sh.showHelp(c.cmd, c.io); return 0; }
      if (!t) { os.launch('terminal', { cwd: sh.cwd }); return 0; }
      const first = tokenize(t)[0]?.text || t; let abs = null; try { abs = sh.resolve(first); } catch { abs = null; }
      const drive = abs ? abs.slice(0, 2).toUpperCase() : '';
      if (abs && sh.driveInfo(drive) && !sh.driveReady(drive)) return notReady(c, drive);
      try {
        if (abs && fs.exists(abs)) { os.open(fs.real(abs)); return 0; }
        if (os.run(t)) return 0;
      } catch (e) { c.err(sh.fsMessage(e)); return 1; }
      c.err('Bad command or file name'); return 1;
    },
  });

  // ----------------------------------------------------------------------------------------------------------
  // TREE / ATTRIB
  // ----------------------------------------------------------------------------------------------------------
  reg('tree', {
    group: 'files', help: 'Graphically displays the directory structure of a drive or path.', usage: 'TREE [drive:][path] [/F]\n\n  /F   Displays the names of the files in each directory.',
    async run(c) {
      const root = sh.resolve(c.pos[0] || '.'); const drive = root.slice(0, 2).toUpperCase();
      if (sh.driveInfo(drive) && !sh.driveReady(drive)) return notReady(c, drive);
      if (!fs.isDir(root)) { c.err('Invalid path'); return 1; }
      const files = c.sw.has('f'); const out = [`Directory PATH listing for volume ${sh.driveInfo(drive)?.label || '(none)'}`, `Volume serial number is ${SERIAL}`, fs.real(root).toUpperCase()]; let dirs = 0;
      const walk = (dir, prefix) => {
        c.io.check();
        const list = fs.list(dir).filter((e) => !sh.isHidden(e)); const ds = list.filter((e) => e.type === 'dir'); const fl = files ? list.filter((e) => e.type === 'file') : [];
        for (const f of fl) out.push(prefix + (ds.length ? '|   ' : '    ') + f.name);
        if (fl.length) out.push(prefix + (ds.length ? '|' : ''));
        ds.forEach((d, i) => { const last = i === ds.length - 1; dirs++; out.push(prefix + (last ? '\\---' : '+---') + d.name); walk(d.path, prefix + (last ? '    ' : '|   ')); });
      };
      walk(fs.real(root), '');
      if (!dirs) out.push('No subfolders exist');
      const text = out.join('\n') + '\n';
      if (out.length > c.io.rows * 2 && c.io.tty) await page(c.io, text); else c.out(text);
      return 0;
    },
  });
  reg('attrib', {
    group: 'files', help: 'Displays or changes file attributes.', usage: 'ATTRIB [+R | -R] [+H | -H] [+S | -S] [[drive:][path]filename]\n\n  +   Sets an attribute.      R  Read-only\n  -   Clears an attribute.    H  Hidden      S  System',
    run(c) {
      const ops = c.args.filter((a) => /^[+-][rhsa]$/i.test(a)); const specs = c.args.filter((a) => !/^[+-][rhsa]$/i.test(a));
      const spec = specs[0] || '*.*'; const abs = sh.resolve(spec);
      const g = !hasWild(spec) && fs.exists(abs) ? { entries: [fs.stat(abs)] } : sh.glob(spec, { hidden: true });
      if (!g || !g.entries.length) { c.err(`File not found - ${spec}`); return 1; }
      let code = 0;
      for (const e of g.entries) {
        if (ops.length) {
          if (sh.sealed(e.path) || sh.isProtected(e.path)) { c.err(`Access is denied - ${e.path}`); code = 1; continue; }
          const a = {}; for (const o of ops) { const k = { r: 'readonly', h: 'hidden', s: 'system', a: 'archive' }[o[1].toLowerCase()]; a[k] = o[0] === '+'; }
          fs.setAttrs(e.path, a);
        } else {
          const at = e.attrs || {};
          c.line(`  ${e.type === 'file' ? 'A' : ' '}  ${at.system ? 'S' : ' '}${at.hidden ? 'H' : ' '}${at.readonly ? 'R' : ' '}     ${String(e.short || e.name).toUpperCase().padEnd(13)} ${e.path}`);
        }
      }
      return code;
    },
  });

  // ----------------------------------------------------------------------------------------------------------
  // Unix spellings
  // ----------------------------------------------------------------------------------------------------------
  const flags = (args) => { const f = new Set(); const rest = []; for (const a of args) { if (/^-[a-zA-Z]+$/.test(a)) for (const ch of a.slice(1)) f.add(ch); else if (/^--[a-z-]+$/.test(a)) f.add(a.slice(2)); else rest.push(a); } return { f, rest }; };
  const lsDate = (d) => `${MONTHS[d.getMonth()]} ${String(d.getDate()).padStart(2)} ${Date.now() - d > 15552000000 ? ' ' + d.getFullYear() : pad2(d.getHours()) + ':' + pad2(d.getMinutes())}`;
  reg('ls', {
    raw: true, group: 'unix', help: 'Lists a directory, for people whose fingers refuse to type DIR.', usage: 'ls [-l] [-a] [path]',
    run(c) {
      const { f, rest } = flags(c.args); const spec = rest[0] || '.'; const abs = sh.resolve(spec);
      let list;
      if (fs.isDir(abs) && !hasWild(spec)) list = fs.list(abs); else { const g = sh.glob(spec, { hidden: true }); list = g ? g.entries : []; if (!list.length) { c.err(`ls: cannot access '${spec}': No such file or directory`); return 2; } }
      if (!f.has('a')) list = list.filter((e) => !sh.isHidden(e));
      list.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
      const paint = (e, s = e.name) => (!c.io.tty ? s : e.type === 'dir' ? C.blue(s) : /^(exe|com|bat|cmd|py)$/.test(e.ext) ? C.green(s) : e.ext === 'url' || e.ext === 'lnk' ? C.cyan(s) : s);
      if (f.has('l')) {
        c.line(`total ${list.length}`);
        for (const e of list) c.line(`${e.type === 'dir' ? 'd' : '-'}rw${e.attrs?.readonly ? '-' : 'x'}r-xr-x  1 ${e.attrs?.readonly ? 'chad   ' : 'visitor'}  ${fmtNum(e.size || 0).padStart(11)}  ${lsDate(e.mtime)}  ${paint(e)}${e.type === 'dir' ? '/' : ''}`);
        return 0;
      }
      if (!c.io.tty || f.has('1')) { c.out(list.map((e) => e.name).join('\n') + (list.length ? '\n' : '')); return 0; }
      const names = list.map((e) => e.name + (e.type === 'dir' ? '/' : '')); const w = Math.min(78, Math.max(...names.map((n) => n.length), 1) + 2); const per = Math.max(1, Math.floor(c.io.cols / w));
      const rows = Math.ceil(names.length / per);
      for (let r = 0; r < rows; r++) { let ln = ''; for (let k = 0; k < per; k++) { const i = k * rows + r; if (i >= names.length) continue; ln += paint(list[i], names[i]) + ' '.repeat(Math.max(1, w - names[i].length)); } c.line(ln.trimEnd()); }
      return 0;
    },
  });
  reg('cat', {
    raw: true, group: 'unix', help: 'Prints files. TYPE with a better name.', usage: 'cat [-n] file...',
    async run(c) {
      const { f, rest } = flags(c.args);
      let text;
      if (!rest.length) { if (c.io.stdin != null) text = c.io.stdin; else if (c.io.tty) { for (;;) { const l = await c.io.readLine({}); if (l == null) break; c.line(l); } return 0; } else text = ''; }
      else { const g = gather(c, rest); text = g.text.replace(/^\n---------- .*\n/gm, ''); if (g.code && !text) return 1; }
      if (f.has('n')) text = text.replace(/\n$/, '').split('\n').map((l, i) => `${String(i + 1).padStart(6)}  ${l}`).join('\n') + '\n';
      c.out(text); return 0;
    },
  });
  reg('pwd get-location gl', { group: 'unix', help: 'Prints the current directory.', usage: 'pwd', run(c) { if (/^g/i.test(c.name)) c.out(`\nPath\n----\n${sh.display(sh.cwd)}\n\n`); else c.line(sh.display(sh.cwd)); return 0; } });
  reg('rm', {
    raw: true, group: 'unix', help: 'Removes files. -r for folders. There is no trash can down here.', usage: 'rm [-r] [-f] file...',
    run(c) {
      const { f, rest } = flags(c.args); const rec = f.has('r') || f.has('R');
      if (!rest.length) { c.err('rm: missing operand'); return 1; }
      let code = 0;
      for (const spec of rest) {
        if (/^(\/|[a-z]:[\\/]?|\\|~|\*)$/i.test(spec) && rec) { c.err(`rm: refusing to operate recursively on '${spec}'. There are ${(sh.ctx.PROJECTS || []).length} works on this disk and I like all of them.`); return 1; }
        const abs = sh.resolve(spec); const g = hasWild(spec) ? sh.glob(spec) : { entries: fs.exists(abs) ? [fs.stat(abs)] : [] };
        if (!g || !g.entries.length) { if (!f.has('f')) { c.err(`rm: cannot remove '${spec}': No such file or directory`); code = 1; } continue; }
        for (const e of g.entries) {
          if (e.type === 'dir' && !rec) { c.err(`rm: cannot remove '${e.name}': Is a directory`); code = 1; continue; }
          if (e.attrs?.readonly || sh.sealed(e.path) || sh.isProtected(e.path)) { c.err(`rm: cannot remove '${e.name}': Permission denied`); code = 1; continue; }
          if (e.type === 'dir' && (sh.cwd + '\\').toLowerCase().startsWith((e.path + '\\').toLowerCase())) { c.err(`rm: cannot remove '${e.name}': you are standing in it`); code = 1; continue; }
          fs.rm(e.path, { recursive: rec });
        }
      }
      return code;
    },
  });
  reg('cp', {
    raw: true, group: 'unix', help: 'Copies files (and folders with -r).', usage: 'cp [-r] source dest',
    run(c) {
      const { f, rest } = flags(c.args); if (rest.length < 2) { c.err('cp: missing file operand'); return 1; }
      const dest = sh.resolve(rest[rest.length - 1]); let code = 0;
      if (sh.sealed(fs.isDir(dest) ? dest : fs.dirname(dest))) { c.err(`cp: cannot create '${rest[rest.length - 1]}': Permission denied`); return 1; }
      for (const spec of rest.slice(0, -1)) {
        const abs = sh.resolve(spec); const g = hasWild(spec) ? sh.glob(spec) : { entries: fs.exists(abs) ? [fs.stat(abs)] : [] };
        if (!g || !g.entries.length) { c.err(`cp: cannot stat '${spec}': No such file or directory`); code = 1; continue; }
        for (const e of g.entries) { if (e.type === 'dir' && !f.has('r') && !f.has('R')) { c.err(`cp: -r not specified; omitting directory '${e.name}'`); code = 1; continue; } try { fs.cp(e.path, dest); } catch (er) { c.err(`cp: ${sh.fsMessage(er)}`); code = 1; } }
      }
      return code;
    },
  });
  reg('mv', {
    raw: true, group: 'unix', help: 'Moves or renames.', usage: 'mv source dest',
    run(c) {
      const { rest } = flags(c.args); if (rest.length < 2) { c.err('mv: missing file operand'); return 1; }
      const dest = sh.resolve(rest[rest.length - 1]); let code = 0;
      for (const spec of rest.slice(0, -1)) {
        const abs = sh.resolve(spec); const g = hasWild(spec) ? sh.glob(spec) : { entries: fs.exists(abs) ? [fs.stat(abs)] : [] };
        if (!g || !g.entries.length) { c.err(`mv: cannot stat '${spec}': No such file or directory`); code = 1; continue; }
        for (const e of g.entries) {
          if (e.attrs?.readonly || sh.sealed(e.path) || sh.isProtected(e.path) || sh.sealed(fs.isDir(dest) ? dest : fs.dirname(dest))) { c.err(`mv: cannot move '${e.name}': Permission denied`); code = 1; continue; }
          try { fs.mv(e.path, dest); } catch (er) { c.err(`mv: ${sh.fsMessage(er)}`); code = 1; }
        }
      }
      return code;
    },
  });
  reg('touch', {
    raw: true, group: 'unix', help: 'Creates an empty file, or updates the timestamp of an existing one.', usage: 'touch file...',
    run(c) {
      const { rest } = flags(c.args); if (!rest.length) { c.err('touch: missing file operand'); return 1; }
      let code = 0;
      for (const n of rest) {
        const abs = sh.resolve(n);
        try { if (fs.isDir(abs)) continue; sh.guardWrite(abs); fs.write(abs, fs.exists(abs) ? fs.read(abs) : ''); } catch (e) { c.err(`touch: cannot touch '${n}': ${e.code === 'EACCES' ? 'Permission denied' : e.code === 'ENOENT' ? 'No such file or directory' : sh.fsMessage(e)}`); code = 1; }
      }
      return code;
    },
  });
  reg('grep select-string sls findstr', {
    raw: true, group: 'unix', help: 'Finds lines that match a pattern.', usage: 'grep [-i] [-n] [-v] [-c] [-r] pattern [file...]\ncommand | grep pattern',
    run(c) {
      const { f, rest } = flags(c.args.map((a) => (/^\/[inrcv]$/i.test(a) ? '-' + a[1].toLowerCase() : a)));
      if (!rest.length) { c.err('usage: grep [-invcr] pattern [file...]'); return 2; }
      const pat = rest[0]; let re; try { re = new RegExp(pat, f.has('i') ? 'gi' : 'g'); } catch { re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), f.has('i') ? 'gi' : 'g'); }
      const sources = [];
      const addFile = (e) => { if (e.type === 'file') sources.push({ label: e.name, path: e.path }); };
      if (rest.length === 1 && !f.has('r')) { if (c.io.stdin == null) { c.err('grep: no input. Name a file or pipe something in.'); return 2; } sources.push({ label: null, text: c.io.stdin }); }
      else for (const spec of rest.length > 1 ? rest.slice(1) : ['.']) {
        const abs = sh.resolve(spec);
        if (fs.isDir(abs) && !hasWild(spec)) { if (!f.has('r')) { c.err(`grep: ${spec}: Is a directory`); continue; } fs.walk(abs, (e) => { if (e.type === 'file' && !sh.isHidden(e) && e.size < 200000) sources.push({ label: e.path.slice(fs.real(abs).length + 1), path: e.path }); }); }
        else { const g = sh.glob(spec); if (!g || !g.entries.length) c.err(`grep: ${spec}: No such file or directory`); else g.entries.forEach(addFile); }
      }
      let total = 0; const many = sources.length > 1; let budget = 400;
      for (const s of sources) {
        c.io.check();
        let text; try { text = s.text ?? fs.read(s.path); } catch { continue; }
        const lines = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n'); let n = 0;
        lines.forEach((l, i) => {
          re.lastIndex = 0; const hit = re.test(l); if (hit === f.has('v')) return; n++;
          if (f.has('c') || budget-- <= 0) return;
          const shown = c.io.tty && !f.has('v') ? l.replace(re, (m) => (m ? C.red(m) : m)) : l;
          c.line(`${many && s.label ? (c.io.tty ? C.purple(s.label) : s.label) + ':' : ''}${f.has('n') ? i + 1 + ':' : ''}${shown}`);
        });
        if (f.has('c')) c.line(`${many && s.label ? s.label + ':' : ''}${n}`);
        total += n;
      }
      if (budget < 0) c.line(C.dim(`... ${-budget} more matching lines. Narrow it down.`));
      return total ? 0 : 1;
    },
  });
  const headTail = (tail) => (c) => {
    const a = c.args.slice(); let n = 10; const i = a.findIndex((x) => /^-n?\d*$/.test(x) && x !== '-');
    if (i >= 0) { const m = /^-n?(\d+)$/.exec(a[i]); if (m) { n = Number(m[1]); a.splice(i, 1); } else { n = Number(a[i + 1]) || 10; a.splice(i, 2); } }
    let text = c.io.stdin; if (a.length) { const g = gather(c, a); if (g.code && !g.text) return 1; text = g.text; }
    if (text == null) { c.err(`${c.name}: no input`); return 1; }
    const lines = text.replace(/\n$/, '').split('\n'); c.out((tail ? lines.slice(-n) : lines.slice(0, n)).join('\n') + '\n'); return 0;
  };
  reg('head', { raw: true, group: 'unix', help: 'Prints the first lines of a file.', usage: 'head [-n N] file', run: headTail(false) });
  reg('tail', { raw: true, group: 'unix', help: 'Prints the last lines of a file.', usage: 'tail [-n N] file', run: headTail(true) });
  reg('wc', {
    raw: true, group: 'unix', help: 'Counts lines, words and characters.', usage: 'wc [-l] [file...]',
    run(c) {
      const { f, rest } = flags(c.args); const rows = [];
      const count = (text, label) => { const l = (text.match(/\n/g) || []).length; rows.push(f.has('l') ? `${String(l).padStart(7)} ${label}` : `${String(l).padStart(7)} ${String((text.match(/\S+/g) || []).length).padStart(7)} ${String(text.length).padStart(7)} ${label}`); };
      if (!rest.length) { if (c.io.stdin == null) { c.err('wc: no input'); return 1; } count(c.io.stdin, ''); }
      else for (const spec of rest) { const g = sh.glob(spec); const list = g ? g.entries.filter((e) => e.type === 'file') : []; if (!list.length) { c.err(`wc: ${spec}: No such file or directory`); continue; } for (const e of list) count(fs.read(e.path).replace(/\r\n/g, '\n'), e.name); }
      rows.forEach((r) => c.line(r.trimEnd())); return rows.length ? 0 : 1;
    },
  });
  reg('which where get-command gcm', {
    raw: true, group: 'unix', help: 'Says where a command lives.', usage: 'which command',
    complete() { return [...sh.commands.keys()]; }, completeOnly: true,
    run(c) {
      const n = c.args[0]; if (!n) { c.err('usage: which command'); return 1; }
      const cmd = sh.find(n);
      if (cmd && !(cmd.when && !cmd.when(sh))) { c.line(cmd.where ? cmd.where : `${n}: Chad-DOS internal command (COMMAND.COM)`); return 0; }
      for (const d of os.apps.values()) { const x = String(d.exe || ''); if (d.id === n.toLowerCase() || x.toLowerCase() === n.toLowerCase() || x.toLowerCase().replace(/\.[a-z0-9]+$/, '') === n.toLowerCase()) { c.line(`C:\\Program Files\\${String(d.name || d.id).replace(/[<>:"\\|?*]/g, '')}\\${x || d.id.toUpperCase() + '.EXE'}`); return 0; } }
      const g = sh.glob(n); if (g && g.entries.length) { c.line(g.entries[0].path); return 0; }
      c.err(`which: no ${n} in (${sh.env.get('PATH') || ''})`); return 1;
    },
  });
  reg('uname', { raw: true, group: 'unix', help: 'Prints system information.', usage: 'uname [-a]', run(c) { c.line(c.args.includes('-a') ? 'Chad-DOS CHADOWS95 4.00.950 #1 Thu Aug 24 09:00:00 1995 i486 Chadows' : 'Chad-DOS'); return 0; } });
  reg('df', { raw: true, group: 'unix', help: 'Shows free disk space.', usage: 'df', run(c) { c.line('Filesystem      1K-blocks       Used  Available Use% Mounted on'); for (const d of fs.drives()) { if (!sh.driveReady(d.letter)) continue; const k = (n) => fmtNum(Math.round(n / 1024)).padStart(10); c.line(`${(d.label || 'NO NAME').padEnd(14)} ${k(d.total)} ${k(d.used)} ${k(d.free)} ${String(Math.round((d.used / Math.max(1, d.total)) * 100)).padStart(3)}% ${d.letter}\\`); } return 0; } });

  // ----------------------------------------------------------------------------------------------------------
  // PowerShell spellings
  // ----------------------------------------------------------------------------------------------------------
  reg('get-childitem gci', {
    raw: true, group: 'powershell', help: 'Lists a directory, verbosely, with a hyphen in the middle.', usage: 'Get-ChildItem [path] [-Force] [-Name]',
    run(c) {
      const rest = c.args.filter((a) => !/^-/.test(a)); const force = c.args.some((a) => /^-force$/i.test(a)); const spec = rest[0] || '.'; const abs = sh.resolve(spec);
      let list; if (fs.isDir(abs) && !hasWild(spec)) list = fs.list(abs); else { const g = sh.glob(spec, { hidden: true }); list = g ? g.entries : []; }
      if (!fs.exists(abs) && !list.length) { c.err(C.red(`Get-ChildItem : Cannot find path '${abs}' because it does not exist.`)); return 1; }
      if (!force) list = list.filter((e) => !sh.isHidden(e));
      list.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) : a.type === 'dir' ? -1 : 1));
      if (c.args.some((a) => /^-name$/i.test(a))) { c.out(list.map((e) => e.name).join('\n') + '\n'); return 0; }
      const dir = fs.isDir(abs) ? fs.real(abs) : fs.dirname(abs);
      c.out(`\n\n    Directory: ${dir}\n\n\nMode                LastWriteTime         Length Name\n----                -------------         ------ ----\n`);
      for (const e of list) { const d = e.mtime; const h = d.getHours(); c.line(`${e.type === 'dir' ? 'd' : '-'}${e.type === 'file' ? 'a' : '-'}${e.attrs?.readonly ? 'r' : '-'}${e.attrs?.hidden ? 'h' : '-'}${e.attrs?.system ? 's' : '-'}-  ${`${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`.padStart(15)}  ${`${h % 12 || 12}:${pad2(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`.padStart(8)} ${(e.type === 'dir' ? '' : String(e.size || 0)).padStart(14)} ${e.name}`); }
      c.line(); return 0;
    },
  });
  reg('get-content gc', { raw: true, group: 'powershell', help: 'Prints a file, PowerShell-style.', usage: 'Get-Content file', run(c) { const rest = c.args.filter((a) => !/^-/.test(a)); if (!rest.length) { c.err(C.red('Get-Content : Cannot bind argument to parameter \'Path\' because it is null.')); return 1; } const g = gather(c, rest); c.out(g.text.replace(/^\n---------- .*\n/gm, '')); return g.code; } });
  reg('set-location sl chdir-ps', { group: 'powershell', help: 'Changes directory, PowerShell-style.', usage: 'Set-Location path', run(c) { const t = c.args.filter((a) => !/^-/.test(a))[0]; if (!t) return 0; return chdir(c, t); } });
  reg('write-host write-output', { raw: true, group: 'powershell', help: 'Prints text.', usage: 'Write-Host text', run(c) { c.line(c.args.join(' ')); return 0; } });
  reg('get-date', { group: 'powershell', help: 'Prints the date and time.', usage: 'Get-Date', run(c) { const d = new Date(); c.out(`\n${d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} ${d.toLocaleTimeString('en-US')}\n\n`); return 0; } });

  sh.chdir = chdir; sh.page = page; sh.gather = gather;
}
