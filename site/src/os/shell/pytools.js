// PYTHON and PIP for the Chad-DOS prompt. The interpreter is python.js (a real tokenizer/parser/evaluator, no JS eval);
// this file is the glue: the command, the REPL, the `chad` module and the host bindings to os.fs.
import { C } from './console.js';
import { Interp, PyErr, PyModule, PyBuiltin, PyDict, toPy, checkInput, formatTraceback, pyStr } from './python.js';
import { searchWorks, countBy, githubUrl, findRepo } from './works.js';

export const PY_VERSION = '3.11.95';
const PY_BANNER = `Python ${PY_VERSION} (chadows, Aug 24 1995, 09:00:00) [CK-486 32 bit] on chadows95\nType "help", "copyright", "credits" or "license" for more information.`;

/** The `chad` module: the works database as Python values. */
export function chadModule(sh) {
  const P = sh.ctx.PROJECTS || [];
  const rec = (p) => toPy({ id: p.id, name: p.name, category: p.category, type: p.type, status: p.status, origin: p.origin, stack: (p.stack || []).slice(), description: p.desc, metrics: p.metrics || '', links: (p.links || []).map((l) => l.url) });
  const works = P.map(rec);
  const bi = (name, fn, doc) => new PyBuiltin(name, fn, doc);
  const lookup = (q) => { const s = pyStr(q).trim(); return P.find((p) => p.id.toLowerCase() === s.toLowerCase()) || sh.os.findProject?.(s) || searchWorks(P, s, { limit: 1 })[0]?.p || null; };
  const doc = `chad - the works on this machine, as Python.

    chad.works            list of ${P.length} dicts. Keys: chad.works[0].keys()
    chad.count()          ${P.length}
    chad.categories()     {category: how many}
    chad.stack()          {tool: how many works use it}, most used first
    chad.find("rag")      works that match, best first
    chad.get("CK-007")    one work, or None
    chad.open("CK-007")   opens it in the Works Viewer
    chad.random()         a work you did not ask for

    for w in chad.find("voice"): print(w["id"], w["name"])`;
  return () => new PyModule('chad', new Map(Object.entries({
    __doc__: doc, name: 'Chad Keith', works,
    count: bi('count', ([q]) => BigInt(q == null ? P.length : searchWorks(P, pyStr(q)).length), 'count(query=None)\n\nHow many works there are, or how many match a query.'),
    categories: bi('categories', () => { const d = new PyDict(); for (const [k, n] of countBy(P, 'category')) d.set(k, BigInt(n)); return d; }, 'categories()\n\nDict of category name to number of works.'),
    stack: bi('stack', ([n]) => { const d = new PyDict(); const rows = countBy(P, 'stack'); for (const [k, v] of rows.slice(0, n == null ? rows.length : Number(n))) d.set(k, BigInt(v)); return d; }, 'stack(top=None)\n\nDict of tool to number of works that use it, most used first.'),
    find: bi('find', ([q, n]) => { if (q == null) throw new PyErr('TypeError', "find() missing 1 required positional argument: 'query'"); return searchWorks(P, pyStr(q), { limit: n == null ? 0 : Number(n) }).map((h) => works[P.indexOf(h.p)]); }, 'find(query, limit=None)\n\nKeyword search over names, stacks, types and descriptions. Best match first.'),
    get: bi('get', ([q]) => { const p = q == null ? null : lookup(q); return p ? works[P.indexOf(p)] : null; }, 'get(id_or_name)\n\nOne work as a dict, or None.'),
    open: bi('open', ([q]) => { const p = q == null ? null : lookup(q); if (!p) throw new PyErr('LookupError', `no work matches ${q == null ? 'nothing' : "'" + pyStr(q) + "'"}`); sh.openWork(p.id); return `Opened ${p.id}: ${p.name}`; }, 'open(id_or_name)\n\nOpens a work in the Works Viewer.'),
    random: bi('random', () => (works.length ? works[Math.floor(Math.random() * works.length)] : null), 'random()\n\nA work, chosen without consulting you.'),
    github: bi('github', () => P.filter((p) => githubUrl(p)).map((p) => githubUrl(p)), 'github()\n\nThe public repositories.'),
  })), doc);
}

export function pyHost(sh, io, argv = ['']) {
  const { fs } = sh;
  const fnf = (p) => new PyErr('FileNotFoundError', `[Errno 2] No such file or directory: '${p}'`);
  return {
    write: (t) => io.out(t),
    readLine: async () => { if (io.stdin != null) { const i = io.stdin.indexOf('\n'); const l = i < 0 ? io.stdin : io.stdin.slice(0, i); io.stdin = i < 0 ? '' : io.stdin.slice(i + 1); return l === '' && i < 0 ? null : l; } return io.readLine({}); },
    tick: async () => { io.check(); await new Promise((r) => setTimeout(r, 0)); io.check(); },
    sleep: (sec) => io.sleep(Math.min(30, Math.max(0, sec)) * 1000),
    cwd: () => sh.display(sh.cwd),
    getenv: (k) => sh.getenv(k),
    exists: (p) => { try { const a = sh.resolve(p); return fs.isDir(a) ? 'dir' : fs.isFile(a) ? 'file' : false; } catch { return false; } },
    listDir: (p) => { let a; try { a = sh.resolve(p); } catch { throw fnf(p); } if (!fs.isDir(a)) throw fnf(p); return fs.list(a).filter((e) => !sh.isHidden(e)).map((e) => e.name); },
    readFile: (p) => { let a; try { a = sh.resolve(p); } catch { throw fnf(p); } if (fs.isDir(a)) throw new PyErr('IsADirectoryError', `[Errno 21] Is a directory: '${p}'`); if (!fs.isFile(a)) throw fnf(p); return fs.read(a).replace(/\r\n/g, '\n'); },
    writeFile: (p, text, append) => {
      let a; try { a = sh.resolve(p); } catch { throw fnf(p); }
      try { sh.guardWrite(a); if (append && fs.isFile(a)) fs.append(a, text); else fs.write(a, text); }
      catch (e) { if (e instanceof PyErr) throw e; throw e.code === 'EACCES' ? new PyErr('PermissionError', `[Errno 13] Permission denied: '${p}'`) : e.code === 'ENOENT' ? fnf(p) : new PyErr('OSError', `${e.message}: '${p}'`); }
    },
    modules: { chad: chadModule(sh) },
    argv,
  };
}

async function runSource(sh, io, src, file, argv) {
  const py = new Interp(pyHost(sh, io, argv));
  try { await py.run(src.replace(/\r\n/g, '\n'), { file }); return 0; }
  catch (e) {
    if (e instanceof PyErr && e.pyType === 'SystemExit') return e.exitCode || 0;
    if (!(e instanceof PyErr)) { if (e?.interrupt) throw e; console.error('[python]', e); }
    io.err(formatTraceback(e, py.sources));
    if (e instanceof PyErr && e.pyType === 'KeyboardInterrupt') return 130;
    return 1;
  }
}

async function repl(sh, io) {
  const py = new Interp(pyHost(sh, io, ['']));
  const hist = sh.pyHistory || (sh.pyHistory = []);
  io.out(PY_BANNER + '\n');
  let buf = [];
  for (;;) {
    if (io.tty && sh.con.column() !== 0) io.out('\n');          // print(..., end=' ') left the cursor mid-line
    io.out(buf.length ? '... ' : '>>> ');
    let line;
    try { line = await io.readLine({ history: hist, tab: '    ' }); }
    catch (e) { if (e?.why === 'closed') throw e; buf = []; if (io.tty && sh.con.column() !== 0) io.out('\n'); io.out('KeyboardInterrupt\n'); continue; }
    if (line == null) { if (buf.length) { buf = []; io.out('\n'); continue; } io.out('\n'); return 0; }
    if (!buf.length && !line.trim()) continue;
    if (line.trim() && hist[hist.length - 1] !== line) hist.push(line);
    buf.push(line);
    const src = buf.join('\n');
    const block = buf.some((l) => /:\s*(#.*)?$/.test(l)) || /^\s*@/.test(buf[0]);
    let more = false, early = null; try { ({ more, error: early } = checkInput(src)); } catch { more = false; }
    const blank = line.trim() === '';
    if (early) { buf = []; io.err(formatTraceback(early, py.sources)); continue; }
    if (more && !blank) continue;                                  // open bracket, open string or a block header
    if (!more && block && !blank && buf.length > 1) continue;     // inside a block: a blank line ends it
    buf = [];
    try { await py.runRepl(src.replace(/\s+$/, '') + '\n'); }
    catch (e) {
      if (e instanceof PyErr && e.pyType === 'SystemExit') return e.exitCode || 0;
      if (!(e instanceof PyErr)) { if (e?.why === 'closed') throw e; if (!e?.interrupt) console.error('[python]', e); }
      if (io.tty && sh.con.column() !== 0) io.out('\n');
      io.err(e?.interrupt && !(e instanceof PyErr) ? 'KeyboardInterrupt\n' : formatTraceback(e, py.sources));
      sh.con.resetInterrupt();
    }
  }
}

const PKGS = [['antigravity', '0.2'], ['chad', '105.0.0'], ['pip', '1.9.95'], ['setuptools', '0.6c11'], ['this', '1.0']];
const TOO_BIG = { numpy: 'needs a maths coprocessor. This is a 486 with a decorative turbo button.', pandas: 'is 60 MB. The floppy holds 1.44.', tensorflow: 'would like 16 GB of RAM. We have 16 MB. Close, though.', torch: 'would like a GPU. We have a turbo button.', django: 'is a whole web framework, and the modem is busy.', requests: 'needs the internet, and this PC is not on it.', flask: 'needs a network to serve on. The only one here is fictional.' };

export function installPython(sh) {
  const { fs, reg, ctx } = sh;
  const P = ctx.PROJECTS || [];

  reg('python py python3 python.exe', {
    raw: true, group: 'tools', where: 'C:\\Program Files\\Python\\PYTHON.EXE',
    help: 'Chadows Python: a small, real Python interpreter. Not a trick; it parses and runs what you type.',
    usage: 'PYTHON                    interactive (>>> prompt). exit() or Ctrl+Z, Enter to leave.\nPYTHON file.py [args]     runs a script\nPYTHON -c "code"          runs one line\nPYTHON --version\n\nIt has ints of any size, floats, strings, lists, dicts, sets, tuples, slices, f-strings,\ncomprehensions, functions, closures, classes, exceptions, and a few modules:\n  math random time sys os json string this antigravity chad\n\nTry:  python -c "import chad; print(chad.count())"',
    async run(c) {
      const { io } = c; const a = c.args;
      if (!a.length) { if (io.stdin != null) return runSource(sh, io, io.stdin, '<stdin>', ['']); return repl(sh, io); }
      if (a[0] === '--version' || a[0] === '-V') { c.line(`Python ${PY_VERSION}`); return 0; }
      if (a[0] === '--help' || a[0] === '-h' || a[0] === '/?') { sh.showHelp(c.cmd, io); return 0; }
      if (a[0] === '-c') { if (a[1] == null) { c.err('Argument expected for the -c option'); return 2; } return runSource(sh, io, a[1].replace(/\\n/g, '\n'), '<string>', ['-c', ...a.slice(2)]); }
      if (a[0] === '-m') {
        if (a[1] === 'pip') return sh.runCommand('pip ' + c.rest.replace(/^\s*-m\s+pip\s*/, ''), io);
        if (a[1] === 'this' || a[1] === 'antigravity') return runSource(sh, io, `import ${a[1]}\n`, '<string>', ['-m']);
        c.err(`C:\\Program Files\\Python\\PYTHON.EXE: No module named ${a[1] || ''}`); return 1;
      }
      if (a[0].startsWith('-')) { c.err(`Unknown option: ${a[0]}\nusage: python [-c cmd | file | -] [arg] ...`); return 2; }
      let abs; try { abs = sh.resolve(a[0]); } catch { abs = null; }
      if (!abs || !fs.isFile(abs)) { c.err(`python: can't open file '${a[0]}': [Errno 2] No such file or directory`); return 2; }
      return runSource(sh, io, fs.read(abs), fs.stat(abs).name, [a[0], ...a.slice(1)]);
    },
  });

  // ---- pip -----------------------------------------------------------------------------------------------------
  const bar = (f, w = 32) => `|${'#'.repeat(Math.round(f * w))}${' '.repeat(w - Math.round(f * w))}|`;
  async function download(io, file, kb) {
    io.out(`  Downloading ${file} (${kb} kB)\n`);
    const live = io.live(); const rate = 3.6; const steps = 26; let ok = false;
    try { for (let i = 0; i <= steps; i++) { const f = i / steps; const eta = Math.ceil(((1 - f) * kb) / (rate * 8)); live.set(`     ${bar(f)} ${String(Math.round(f * kb)).padStart(3)} kB ${rate.toFixed(1)} kB/s eta 0:00:${String(eta).padStart(2, '0')}`); await io.sleep(85 + (i % 7 === 3 ? 160 : 0)); } ok = true; }
    finally { live.done(ok ? `     ${bar(1)} ${kb} kB ${rate.toFixed(1)} kB/s\n` : ''); }
  }
  reg('pip pip3 pip.exe', {
    raw: true, group: 'tools', where: 'C:\\Program Files\\Python\\Scripts\\PIP.EXE',
    help: 'Installs Python packages over a 28.8k modem. The package index has exactly one thing in it.',
    usage: 'PIP install <package>\nPIP list\nPIP show <package>\nPIP --version\n\nThe one package worth installing:  pip install chode',
    complete(i, text, lead) { return /\binstall\b|\bshow\b|\buninstall\b/.test(lead) ? ['chode'] : ['install', 'list', 'show', 'freeze', 'uninstall', '--version']; },
    async run(c) {
      const { io } = c; const a = c.args; const sub = (a[0] || '').toLowerCase(); const tools = sh.tools;
      const installed = () => (tools?.chodeInstalled() ? [...PKGS, ['chode', '1.0.0']].sort((x, y) => x[0].localeCompare(y[0])) : PKGS);
      if (!sub || sub === 'help' || sub === '--help' || sub === '-h' || sub === '/?') { c.out('\nUsage:\n  pip <command> [options]\n\nCommands:\n  install      Install packages.\n  uninstall    Uninstall packages.\n  list         List installed packages.\n  show         Show information about installed packages.\n  freeze       Output installed packages in requirements format.\n\nGeneral Options:\n  --version    Show version and exit.\n\n' + C.dim('The index has one package in it: chode. (pip install chode)') + '\n'); return sub ? 0 : 1; }
      if (sub === '--version' || sub === '-v' || sub === 'version') { c.line(`pip 1.9.95 from C:\\Program Files\\Python\\Lib\\site-packages\\pip (python ${PY_VERSION.slice(0, 4)})`); return 0; }
      if (sub === 'list') { c.out('Package     Version\n----------- --------\n' + installed().map(([n, v]) => `${n.padEnd(11)} ${v}`).join('\n') + '\n'); return 0; }
      if (sub === 'freeze') { c.out(installed().map(([n, v]) => `${n}==${v}`).join('\n') + '\n'); return 0; }
      if (sub === 'show') {
        const n = (a[1] || '').toLowerCase(); const hit = installed().find((x) => x[0] === n);
        if (!n) { c.err('ERROR: Please provide a package name or names.'); return 1; }
        if (!hit) { c.err(`WARNING: Package(s) not found: ${a[1]}`); return 1; }
        const ck = P.find((p) => p.id === 'CK-007');
        const info = n === 'chode' ? { s: ck ? ck.desc : 'Terminal coding assistant.', h: (ck && githubUrl(ck)) || '', l: 'MIT', loc: 'C:\\Program Files\\Chode' }
          : n === 'chad' ? { s: `The works database: ${P.length} projects, importable.`, h: '', l: 'Proprietary (one guy)', loc: 'C:\\Program Files\\Python\\Lib' }
            : { s: n === 'this' ? 'The Zen of Chad.' : n === 'antigravity' ? 'Two centimetres of lift.' : 'Came with the machine.', h: '', l: 'Shareware', loc: 'C:\\Program Files\\Python\\Lib' };
        c.out(`Name: ${hit[0]}\nVersion: ${hit[1]}\nSummary: ${info.s}\nHome-page: ${info.h}\nAuthor: Chad Keith\nLicense: ${info.l}\nLocation: ${info.loc}\nRequires: \n`); return 0;
      }
      if (sub === 'uninstall') {
        const n = (a.find((x, i) => i > 0 && !x.startsWith('-')) || '').toLowerCase();
        if (!n) { c.err('ERROR: You must give at least one requirement to uninstall.'); return 1; }
        if (!installed().some((x) => x[0] === n)) { c.err(`WARNING: Skipping ${n} as it is not installed.`); return 0; }
        c.err(`ERROR: Cannot uninstall '${n}'. It is load-bearing now.\n${C.dim('(Nothing on this PC uninstalls cleanly. That part is period-accurate.)')}`); return 1;
      }
      if (sub !== 'install') { c.err(`ERROR: unknown command "${a[0]}"`); return 1; }
      const names = a.slice(1).filter((x) => !x.startsWith('-'));
      if (!names.length) { c.err('ERROR: You must give at least one requirement to install (see "pip help install")'); return 1; }
      let code = 0;
      for (const raw of names) {
        const n = raw.toLowerCase().replace(/[=<>~!].*$/, '');
        if (n === 'chode' || n === 'chad-code') {
          if (tools?.chodeInstalled()) { c.line('Requirement already satisfied: chode in c:\\program files\\chode (1.0.0)'); continue; }
          if (!tools) { c.err('ERROR: this prompt cannot install programs.'); code = 1; continue; }
          c.line('Collecting chode');
          if (io.tty) {
            const live = io.live(); let ok = false;
            try { for (const [t, ms] of [['  Dialing the package index ...', 700], ['  Dialing the package index ... ATDT 555-0105', 650], ['  Dialing the package index ... CONNECT 28800', 500]]) { live.set(t); await io.sleep(ms); } ok = true; }
            finally { live.done(ok ? '  Dialing the package index ... CONNECT 28800\n' : ''); }
            await download(io, 'chode-1.0.0-py3-none-any.whl', 105);
          } else c.line('  Downloading chode-1.0.0-py3-none-any.whl (105 kB)');
          c.line('Installing collected packages: chode');
          if (io.tty) { const live = io.live(); let ok = false; try { const files = ['CHODE.EXE', 'README.TXT', 'LICENSE.TXT', 'CHODE.INI', 'Start Menu\\Programs\\Chode']; for (let i = 0; i < files.length; i++) { live.set(`  Copying ${files[i]}  ${bar((i + 1) / files.length, 20)}`); try { ctx.audio?.sfx?.('hdd'); } catch { /* no sound */ } await io.sleep(260); } ok = true; } finally { live.done(); if (!ok) c.line('Installation cancelled. Nothing was copied.'); } }
          tools.installChode();
          c.out(`Successfully installed chode-1.0.0\n\n${C.green('Chode is installed.')} Type  ${C.white('chode')}  to start it.\nIt is also in Start > Programs now, and in C:\\Program Files\\Chode.\n`);
          continue;
        }
        if (PKGS.some((x) => x[0] === n)) { c.line(`Requirement already satisfied: ${n} in c:\\program files\\python\\lib\\site-packages`); continue; }
        c.line(`Collecting ${n}`); if (io.tty) await io.sleep(700);
        const repo = findRepo(P, n);
        if (TOO_BIG[n]) c.err(`  ERROR: ${n} ${TOO_BIG[n]}`);
        else if (repo) c.err(`  ERROR: ${n} is one of the works (${repo.id}), but it is a repository, not a package.\n  Try:  git clone ${n}`);
        else c.err(`  ERROR: Could not find a version that satisfies the requirement ${n} (from versions: none)`);
        c.err(`ERROR: No matching distribution found for ${n}\n${C.dim('This PC is not on the internet. The index has one package in it: chode.')}`);
        code = 1;
      }
      return code;
    },
  });
}
