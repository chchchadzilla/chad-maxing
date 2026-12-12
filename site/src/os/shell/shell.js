// The Chad-DOS command interpreter: environment, current directories, command dispatch, pipes, redirection,
// && / || / & chains, batch files, tab completion and the interactive loop. Commands live in cmd-*.js and the
// tool modules (pytools, git, chode, sqlite); they register through `reg(names, def)`.
//
//   const sh = createShell(os, ctx, con, { win, cwd, dos });
//   await sh.main(initialCommand?)        the prompt loop; resolves when the visitor types EXIT or the window closes
//   await sh.runLine('dir /w | more')     → exit code
//
// A command is { run(c) → code | Promise<code>, help, usage, group, hidden }. `c` carries:
//   sh, os, ctx, fs, io, name, rest (raw argument text), toks, args (strings), sw (Map of /switches), pos (non-switch args),
//   out(text), line(text = ''), err(text)
// io: { tty, out, err, stdin, readLine, readKey, sleep, live, check, rows, cols }
import { expandEnv, splitChain, splitPipes, parseRedirects, tokenize, splitHead, unglue, splitSwitches, renderPrompt, wildcard, hasWild, fmtNum, hangWrap } from './parse.js';
import { C, stripAnsi, Interrupt } from './console.js';

export const pad2 = (n) => String(n).padStart(2, '0');
export const dosDate = (d) => `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}-${pad2(d.getFullYear() % 100)}`;
export const dosTime = (d) => { const h = d.getHours(); return `${String(h % 12 || 12).padStart(2, ' ')}:${pad2(d.getMinutes())}${h < 12 ? 'a' : 'p'}`; };
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const VERSION = 'Chadows 95. [Version 4.00.950]';
export const SERIAL = '1995-0824';
const PROTECTED = [/^C:\\Chadows(\\|$)/i, /^C:\\Program Files(\\|$)/i, /^C:\\Projects$/i, /^C:\\My Documents$/i, /^C:\\Recycled$/i, /^[A-Z]:\\$/i];

const FS_MSG = { ENOENT: 'File not found', ENOTDIR: 'Invalid directory', EISDIR: 'Access is denied', EACCES: 'Access is denied', EEXIST: 'File already exists', ENOTEMPTY: 'Invalid path, not directory,\nor directory not empty', EINVAL: 'Invalid file name' };

export function createShell(os, ctx, con, opts = {}) {
  const fs = os.fs;
  const commands = new Map();
  const sh = {
    os, ctx, fs, con, commands, win: opts.win || null, dos: !!opts.dos,
    env: new Map(), cwds: new Map(), drive: 'C:', history: [], errorlevel: 0, echo: true, batch: null, exited: false, started: Date.now(),
    macros: new Map(), dirStack: [],
  };

  // --- environment ------------------------------------------------------------------------------------------
  const E = (k, v) => sh.env.set(k, v);
  E('COMSPEC', 'C:\\CHADOWS\\COMMAND.COM'); E('PATH', 'C:\\CHADOWS;C:\\CHADOWS\\COMMAND;C:\\PROGRA~1\\PYTHON;C:\\PROGRA~1\\GIT\\BIN');
  E('PROMPT', '$P$G'); E('TEMP', 'C:\\CHADOWS\\TEMP'); E('TMP', 'C:\\CHADOWS\\TEMP'); E('WINDIR', 'C:\\CHADOWS'); E('WINBOOTDIR', 'C:\\CHADOWS');
  E('USERNAME', 'visitor'); E('COMPUTERNAME', 'CHADOWS95'); E('OS', 'Chadows_95'); E('BLASTER', 'A220 I5 D1 T4'); E('WORKS', String((ctx.PROJECTS || []).length));
  sh.getenv = (name) => {
    const k = String(name).toUpperCase();
    if (sh.env.has(k)) return sh.env.get(k);
    const d = new Date();
    switch (k) {
      case 'CD': return sh.cwd; case 'ERRORLEVEL': return String(sh.errorlevel); case 'RANDOM': return String(Math.floor(Math.random() * 32768));
      case 'DATE': return `${DAYS[d.getDay()]} ${dosDate(d)}`; case 'TIME': return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.00`;
      default: return undefined;
    }
  };

  // --- paths ------------------------------------------------------------------------------------------------
  Object.defineProperty(sh, 'cwd', { get: () => sh.cwds.get(sh.drive) || sh.drive + '\\', set: (p) => { const n = fs.real(p) || fs.normalize(p); sh.drive = n.slice(0, 2).toUpperCase(); sh.cwds.set(sh.drive, n); } });
  sh.home = () => (fs.isDir('C:\\My Documents') ? 'C:\\My Documents' : 'C:\\');
  /** User-typed path → absolute path (honours the per-drive current directory, ~ and forward slashes). */
  sh.resolve = (p) => {
    let s = String(p ?? '').trim();
    if (s === '~' || s.startsWith('~/') || s.startsWith('~\\')) s = sh.home() + s.slice(1);
    const m = /^([a-zA-Z]):(?![\\/])(.*)$/.exec(s);
    if (m) { const drv = m[1].toUpperCase() + ':'; return fs.normalize(m[2] || '.', sh.cwds.get(drv) || drv + '\\'); }
    return fs.normalize(s || '.', sh.cwd);
  };
  sh.display = (p) => fs.real(p) || fs.normalize(p);
  sh.driveInfo = (letter) => fs.drives().find((d) => d.letter === letter.toUpperCase()) || null;
  sh.driveReady = (letter) => { const d = sh.driveInfo(letter); if (!d) return false; if (d.type === 'floppy') return os.floppy ? !!os.floppy.inserted : false; return true; };
  /** Generated, read-only parts of the disk: the CD and the works shelves. New files are refused there. */
  sh.sealed = (p) => { let r; try { r = fs.real(p) || fs.normalize(p); } catch { return false; } const d = sh.driveInfo(r.slice(0, 2)); if (d && d.type === 'cd') return true; if (/^C:\\Chadows\\System(\\|$)/i.test(r)) return true; const root = (os.works?.root || 'C:\\Projects').toLowerCase(); const l = r.toLowerCase(); return l === root || l.startsWith(root + '\\'); };
  sh.guardWrite = (p) => { const abs = fs.normalize(p); if (sh.sealed(fs.dirname(abs)) || (fs.exists(abs) && fs.stat(abs).attrs?.readonly)) throw Object.assign(new Error('Access is denied'), { code: 'EACCES' }); return abs; };
  sh.isHidden = (e) => !!(e.attrs?.hidden || e.attrs?.system || e.name === '.git');
  sh.isProtected = (p) => { const r = fs.real(p) || fs.normalize(p); return PROTECTED.some((re) => re.test(r)); };
  sh.fsMessage = (e) => (e && e.code && FS_MSG[e.code]) || (e && e.message) || 'General failure';
  /** Entries matching a (possibly wildcarded) path. Returns { dir, entries, pattern } or null if the directory is missing. */
  sh.glob = (spec, { hidden = false } = {}) => {
    const abs = sh.resolve(spec);
    if (!hasWild(spec)) { const st = fs.stat(abs); return st ? { dir: fs.dirname(abs), entries: [st], pattern: null } : { dir: fs.dirname(abs), entries: [], pattern: fs.basename(abs) }; }
    const dir = fs.dirname(abs); if (!fs.isDir(dir)) return null;
    const re = wildcard(fs.basename(abs));
    return { dir, pattern: fs.basename(abs), entries: fs.list(dir).filter((e) => (re.test(e.name) || re.test(e.short)) && (hidden || !sh.isHidden(e))) };
  };

  // --- registry ---------------------------------------------------------------------------------------------
  sh.reg = (names, def) => { const list = Array.isArray(names) ? names : String(names).split(/[\s,]+/); def.name = list[0]; def.aliases = list.slice(1); for (const n of list) commands.set(n.toLowerCase(), def); return def; };
  sh.find = (name) => { const k = String(name).toLowerCase(); return commands.get(k) || commands.get(k.replace(/\.(exe|com)$/, '')) || null; };

  // --- io ---------------------------------------------------------------------------------------------------
  const tty = {
    tty: true, stdin: null, cols: con.cols,
    out: (s) => con.write(s), err: (s) => con.write(s),
    readLine: (o) => con.readLine(o), readKey: () => con.readKey(), sleep: (ms) => con.sleep(ms), live: () => con.live(), check: () => con.check(),
  };
  Object.defineProperty(tty, 'rows', { get: () => con.rows });
  sh.tty = tty;
  const capture = (base, sink, stdin) => {
    const io = Object.create(base);
    io.tty = false; io.stdin = stdin ?? null;
    io.out = (s) => { sink.push(stripAnsi(String(s)).replace(/\r(?!\n)/g, '')); };
    io.live = () => ({ set() {}, done(t) { if (t) io.out(t); } });
    return io;
  };
  const withStdin = (base, stdin) => { if (stdin == null) return base; const io = Object.create(base); io.stdin = stdin; return io; };

  // --- running ----------------------------------------------------------------------------------------------
  sh.prompt = () => { const d = new Date(); return renderPrompt(sh.env.get('PROMPT') || '$P$G', { path: sh.display(sh.cwd), date: `${DAYS[d.getDay()]} ${dosDate(d)}`, time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`, version: VERSION }); };

  /** A full command line: env expansion, then & / && / || chains of pipelines. */
  sh.runLine = async (line, io = tty, { expanded = false } = {}) => {
    const text = expanded ? line : expandEnv(String(line), sh.getenv, null);
    let code = sh.errorlevel; let go = true;
    const chain = splitChain(text);
    for (const { text: part, op } of chain) {
      if (go && part) { code = await sh.runPipeline(part, io); sh.errorlevel = code; }
      if (sh.exited || sh.batch?.goto || sh.batch?.exit) break;
      go = op === '&&' ? code === 0 : op === '||' ? code !== 0 : true;
    }
    return code;
  };

  function writeTarget(path) {
    const dev = String(path).replace(/:$/, '').toUpperCase();
    if (dev === 'NUL') return { device: 'nul' };
    if (dev === 'CON') return { device: 'con' };
    if (dev === 'PRN' || /^LPT\d$/.test(dev)) return { device: 'prn' };
    return { path: sh.resolve(path) };
  }

  sh.runPipeline = async (text, io) => {
    const segs = splitPipes(text);
    if (segs.some((s) => !s)) { io.err('Syntax error\n'); return 1; }
    let stdin = io.stdin ?? null; let code = 0;
    for (let i = 0; i < segs.length; i++) {
      const last = i === segs.length - 1; const red = parseRedirects(segs[i]);
      let input = stdin;
      if (red.input) { try { input = fs.read(sh.resolve(red.input)); } catch { io.err('File not found\n'); return 1; } }
      let target = null;
      if (red.out) {
        if (!red.out.path) { io.err('Syntax error\n'); return 1; }
        target = writeTarget(red.out.path);
        if (target.path) {
          try { if (fs.isDir(target.path)) throw Object.assign(new Error('dir'), { code: 'EISDIR' }); sh.guardWrite(target.path); if (!red.out.append || !fs.exists(target.path)) fs.write(target.path, ''); }
          catch (e) { io.err((e.code === 'ENOENT' ? 'File creation error' : e.code === 'EINVAL' ? 'File creation error' : 'Access is denied') + '\n'); return 1; }
        }
      }
      const sink = [];
      const cio = !last || target ? capture(io, sink, input) : withStdin(io, input);
      code = await sh.runCommand(red.text, cio);
      const data = sink.join('');
      if (target) {
        if (target.path) { try { if (red.out.append) fs.append(target.path, data.replace(/\n/g, '\r\n')); else fs.write(target.path, data.replace(/\n/g, '\r\n')); } catch (e) { io.err(sh.fsMessage(e) + '\n'); code = 1; } }
        else if (target.device === 'con') io.out(data);
        else if (target.device === 'prn' && data) io.err('Printer out of cyan. It is a dot-matrix printer. Nobody knows.\n');
        stdin = '';
      } else stdin = last ? null : data;
    }
    return code;
  };

  const appFor = (name) => {
    const k = name.toLowerCase();
    for (const def of os.apps.values()) { const x = String(def.exe || '').toLowerCase(); if (def.id === k || x === k || x.replace(/\.[a-z0-9]+$/, '') === k) return def; }
    return null;
  };
  /** Find an executable-ish file for a command word: cwd first, then PATH. */
  function findProgram(name) {
    const hasExt = /\.[A-Za-z0-9]{1,4}$/.test(name); const hasPath = /[\\/:]/.test(name);
    const tries = hasExt ? [name] : [name + '.bat', name + '.cmd', name + '.exe', name + '.com', name];
    const dirs = hasPath ? [null] : [sh.cwd, ...String(sh.env.get('PATH') || '').split(';').filter(Boolean)];
    for (const d of dirs) for (const t of tries) {
      let p; try { p = d == null ? sh.resolve(t) : fs.normalize(t, d); } catch { continue; }
      if (fs.isFile(p)) return fs.real(p);
    }
    return null;
  }

  sh.runCommand = async (text, io = tty) => {
    let s = String(text).trim().replace(/^@+/, '');
    if (!s || s.startsWith(':')) return sh.errorlevel;
    io.check();
    if (/^\(.*\)$/.test(s)) s = s.slice(1, -1).trim();
    const dm = /^([a-zA-Z]):$/.exec(s);
    if (dm) return changeDrive(dm[1].toUpperCase() + ':', io);
    let { name, rest } = splitHead(s);
    let cmd = sh.find(name); let glued = '';
    if (!cmd) {
      const g = unglue(name);
      if (g && sh.find(g.name) && !findProgram(name)) {
        cmd = sh.find(g.name); glued = g.glued;
        if (g.name.toLowerCase() === 'echo') rest = g.glued.slice(1) + (rest ? ' ' + rest : ''); else rest = (g.glued + ' ' + rest).trim();
        name = g.name;
      }
    }
    if (!cmd && sh.macros.has(name.toLowerCase())) return sh.runLine(sh.macros.get(name.toLowerCase()).replace(/\$\*/g, rest), io);
    if (cmd) {
      if (cmd.when && !cmd.when(sh)) cmd = cmd.fallback ? { run: cmd.fallback, name: cmd.name } : null;
    }
    if (!cmd) return runExternal(name, rest, s, io);
    const toks = tokenize(rest); const args = toks.map((t) => t.text);
    const { sw, args: pos } = cmd.raw ? { sw: new Map(), args } : splitSwitches(toks);
    const c = { sh, os, ctx, fs, io, con, name, rest, toks, args, sw, pos, cmd, glued, out: (t) => io.out(t), line: (t = '') => io.out(t + '\n'), err: (t) => io.err(t + '\n') };
    if (!cmd.raw && (sw.has('?') || (cmd.group === 'unix' && args[0] === '--help')) && cmd.name) { sh.showHelp(cmd, io); return 0; }
    try {
      const code = await cmd.run(c);
      return typeof code === 'number' ? code : 0;
    } catch (e) {
      if (e instanceof Interrupt || e?.interrupt) throw e;
      if (e && e.code && typeof e.code === 'string' && e.name !== 'TypeError') { io.err(sh.fsMessage(e) + '\n'); return 1; }
      console.error(`[terminal] ${name} failed`, e);
      io.err(`${name.toUpperCase()} has performed an illegal operation: ${e?.message || e}\n`);
      return 1;
    }
  };

  async function runExternal(name, rest, full, io) {
    const prog = findProgram(name);
    const ext = prog ? fs.extname(prog) : '';
    if (prog && (ext === 'bat' || ext === 'cmd')) return sh.runBatch(prog, [name, ...tokenize(rest).map((t) => t.text)], io);
    if (prog && ext === 'py' && sh.find('python')) return sh.runCommand(`python "${prog}" ${rest}`, io);
    if (prog && ext === 'db' && sh.find('sqlite3')) return sh.runCommand(`sqlite3 "${prog}" ${rest}`, io);
    const app = appFor(name);
    if (app) { let ok = false; try { ok = os.run(full); } catch (e) { console.error('[terminal] os.run failed', e); } if (ok) return 0; }
    if (prog) { try { os.open(prog); return 0; } catch (e) { io.err(sh.fsMessage(e) + '\n'); return 1; } }
    if (!/[\\/:]/.test(name)) { // a work's name, id or slug: the whole point of this machine
      const proj = os.findProject?.(full) || os.findProject?.(name);
      if (proj) { io.out(`Opening ${proj.id}  ${proj.name}...\n`); os.openProject(proj.id); return 0; }
      const alias = !rest && ({ cmd: 'terminal', command: 'terminal', 'command.com': 'terminal' })[name.toLowerCase()];
      if (alias) { io.out(`\n${VERSION}\n`); return 0; }
    }
    io.err('Bad command or file name\n');
    return 1;
  }

  function changeDrive(letter, io) {
    const info = sh.driveInfo(letter);
    if (!info) { io.err('Invalid drive specification\n'); return 1; }
    if (!sh.driveReady(letter)) { io.err(`\nNot ready reading drive ${letter[0]}\nAbort, Retry, Fail? ` + C.dim('F') + '\nCurrent drive is no longer valid\n'); return 1; }
    sh.drive = letter; if (!sh.cwds.has(letter) || !fs.isDir(sh.cwds.get(letter))) sh.cwds.set(letter, letter + '\\');
    return 0;
  }
  sh.changeDrive = changeDrive;

  // --- batch files ------------------------------------------------------------------------------------------
  sh.runBatch = async (path, argv, io = tty) => {
    let text; try { text = fs.read(path); } catch (e) { io.err(sh.fsMessage(e) + '\n'); return 1; }
    const lines = text.split(/\r?\n/); const labels = new Map();
    lines.forEach((l, i) => { const m = /^\s*:([^\s:]+)/.exec(l); if (m && !labels.has(m[1].toLowerCase())) labels.set(m[1].toLowerCase(), i + 1); });
    const frame = { args: argv.slice(), goto: null, exit: false, path, parent: sh.batch, depth: (sh.batch?.depth || 0) + 1 };
    if (frame.depth > 8) { io.err('Batch files nested too deep\n'); return 1; }
    const echoWas = sh.echo; sh.batch = frame;
    let pc = 0, steps = 0;
    try {
      while (pc < lines.length && !sh.exited) {
        io.check();
        if (++steps > 4000) { io.err('\nBatch file stopped after 4,000 steps. That looked like a loop.\n'); sh.errorlevel = 1; break; }
        if (steps % 40 === 0) await io.sleep(0);
        let ln = lines[pc++].trim();
        if (!ln || ln.startsWith(':')) continue;
        const silent = ln.startsWith('@'); if (silent) ln = ln.replace(/^@+/, '');
        const expanded = expandEnv(ln, sh.getenv, frame.args);
        if (sh.echo && !silent && io.tty) io.out('\n' + sh.prompt() + expanded + '\n');
        await sh.runLine(expanded, io, { expanded: true });
        if (frame.goto) {
          if (frame.goto === 'eof') break;
          const at = labels.get(frame.goto);
          if (at == null) { io.err('Label not found\n'); sh.errorlevel = 1; break; }
          pc = at; frame.goto = null;
        }
        if (frame.exit) break;
      }
    } finally { sh.batch = frame.parent; sh.echo = echoWas; }
    return sh.errorlevel;
  };

  // --- help -------------------------------------------------------------------------------------------------
  sh.showHelp = (cmd, io) => {
    io.out(`${hangWrap(cmd.help || 'No help for this one. It does what it says.')}\n`);
    if (cmd.usage) io.out('\n' + hangWrap(cmd.usage.replace(/\n+$/, '')) + '\n');
    if (cmd.aliases?.length) io.out(`\nAlso answers to: ${cmd.aliases.map((a) => a.toUpperCase()).join(', ')}\n`);
  };

  // --- tab completion ---------------------------------------------------------------------------------------
  const DIR_ONLY = new Set(['cd', 'chdir', 'rd', 'rmdir', 'md', 'mkdir', 'pushd', 'tree', 'deltree', 'set-location', 'sl']);
  sh.complete = (before) => {
    // the token being completed: from the last unquoted separator
    let start = 0, q = false, segStart = 0;
    for (let i = 0; i < before.length; i++) {
      const ch = before[i];
      if (ch === '"') { q = !q; if (q && (i === 0 || /[\s|&<>]/.test(before[i - 1]))) start = i; continue; }
      if (q) continue;
      if (/\s/.test(ch)) start = i + 1;
      else if (ch === '|' || ch === '&' || ch === '<' || ch === '>') { start = i + 1; if (ch === '|' || ch === '&') segStart = i + 1; }
    }
    const token = before.slice(start); const text = token.replace(/"/g, '');
    const lead = before.slice(segStart, start).trim(); const first = lead === '';
    const head = first ? '' : splitHead(lead).name.toLowerCase(); const argIndex = first ? 0 : tokenize(lead).length;
    const out = []; const seen = new Set();
    const add = (s) => { const k = s.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(s); } };
    const starts = (s, p) => s.toLowerCase().startsWith(p.toLowerCase());
    const upper = text !== '' && text === text.toUpperCase() && /[A-Z]/.test(text);
    if (first && !/[\\/:]/.test(text)) {
      if (text) for (const n of [...commands.keys()].sort()) { const d = commands.get(n); if (d.hidden || (d.when && !d.when(sh))) continue; if (starts(n, text)) add(upper ? n.toUpperCase() : n); }
    } else if (!first) {
      const cmd = sh.find(head); const special = cmd?.complete?.(argIndex, text, lead);
      if (special) { for (const s of special) if (starts(s, text)) add(s); if (cmd.completeOnly) return out.length ? { start, list: out } : null; }
    }
    // paths
    const cut = Math.max(text.lastIndexOf('\\'), text.lastIndexOf('/'));
    const dirPart = cut >= 0 ? text.slice(0, cut + 1) : /^[a-zA-Z]:$/.test(text) ? text : '';
    const namePart = cut >= 0 ? text.slice(cut + 1) : dirPart ? '' : text;
    let dir = null; try { dir = sh.resolve(dirPart || '.'); } catch { dir = null; }
    if (dir && fs.isDir(dir) && (!first || text || true)) {
      let entries = []; try { entries = fs.list(dir); } catch { entries = []; }
      const dirsOnly = DIR_ONLY.has(head);
      for (const e of entries) {
        if (dirsOnly && e.type !== 'dir') continue;
        if (first && !text) continue;
        if (first && e.type === 'file' && !/^(bat|cmd|exe|com|py)$/.test(e.ext)) continue;
        if (sh.isHidden(e) && !namePart.startsWith('.')) continue;
        let name = null;
        if (starts(e.name, namePart)) name = e.name; else if (namePart && e.short !== e.name.toUpperCase() && starts(e.short, namePart)) name = e.short;
        if (name == null) continue;
        const full = dirPart + name;
        add(/[\s&()^=;,]/.test(full) ? `"${full}"` : full);
      }
    }
    return out.length ? { start, list: out } : null;
  };

  // --- history ----------------------------------------------------------------------------------------------
  try { const saved = os.settings.get('terminal.history'); if (Array.isArray(saved)) sh.history = saved.filter((x) => typeof x === 'string').slice(-60); } catch { /* fresh */ }
  sh.remember = (line) => {
    const t = line.trim(); if (!t) return;
    if (sh.history[sh.history.length - 1] !== t) sh.history.push(t);
    if (sh.history.length > 200) sh.history.splice(0, sh.history.length - 200);
    try { os.settings.set('terminal.history', sh.history.slice(-60)); } catch { /* storage full */ }
  };

  // --- interactive loop -------------------------------------------------------------------------------------
  sh.banner = () => {
    const n = (ctx.PROJECTS || []).length;
    con.write(`\n${VERSION}\n` + C.dim(`   (C) Copyright Chadsoft Corp 1981-1995. ${n} works on drive C.`) + '\n\n'
      + (sh.dos ? C.yellow('You are in Chad-DOS mode. Type EXIT to go back to Chadows.') + '\n\n' : '')
      + C.dim('Type HELP for commands, or just:  cd \\Projects  then  dir') + '\n\n');
  };

  sh.submit = async (line) => {
    con.resetInterrupt(); con.busy = true;
    sh.remember(line); sh.onBusy?.(line);
    let quiet = false;
    try { await sh.runLine(line, tty); quiet = /^\s*(cls|clear|clear-host)\s*$/i.test(line); }
    catch (e) {
      if (!(e instanceof Interrupt) && !e?.interrupt) { console.error('[terminal]', e); con.write(`\nChad-DOS fault: ${e?.message || e}\n`); }
      else if (e.why === 'closed') return;
      sh.batch = null; sh.errorlevel = 130;
    }
    sh.onBusy?.(null);
    if (con.closed || sh.exited) return;
    if (con.column() !== 0) con.write('\n');
    if (!quiet && line.trim()) con.write('\n');
  };

  sh.main = async (initial) => {
    sh.banner();
    if (initial) { con.write(sh.prompt() + initial + '\n'); await sh.submit(initial); }
    while (!sh.exited && !con.closed) {
      con.write(sh.prompt());
      let line;
      try {
        line = await con.readLine({ history: sh.history, complete: sh.complete, onF7: () => { con.interrupt('f7'); } });
      } catch (e) {
        if (e.why === 'closed') return;
        if (e.why === 'f7') { con.write('\n'); sh.history.slice(-con.rows + 3).forEach((hl, i, a) => con.write(`${String(sh.history.length - a.length + i).padStart(4)}: ${hl}\n`)); con.write('\n'); }
        continue;
      }
      if (line == null) { con.write('\n'); continue; }
      await sh.submit(line);
    }
  };

  /** Run text typed by another part of the OS (kernel `terminal { command }`) as if the visitor typed it. */
  sh.type = (text) => con.paste(text + '\n');
  sh.fmtNum = fmtNum;
  return sh;
}
