// GIT for the Chad-DOS prompt.
//
// Two kinds of repository:
//   * a work folder under C:\Projects (read-only): history is reconstructed, deterministically, from that work's own
//     record in the works database (works.js gitHistory). status / log / remote / branch / diff / show / blame work.
//   * a real repository: `git init` in a folder the visitor owns, or `git clone <work>`. Its state lives in a .git
//     folder on os.fs (HEAD, config, refs/heads/<branch>, index.json, objects/<hash>), so it survives a reload.
//     init / add / commit / status / log / diff / branch / checkout / restore / remote all work on it.
// Nothing here touches a network. `git push` is refused the way GitHub would refuse a stranger.
import { C } from './console.js';
import { hashStr, rng, gitHistory, githubUrl, repoName, findRepo, unifiedDiff, diffLines } from './works.js';
import { page } from './cmd-dos.js';

export const GIT_VERSION = 'git version 1.9.95.chadows';
const CHAD = 'Chad Keith <chad@chadows95.example>';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n) => String(n).padStart(2, '0');
const gitDate = (d) => `${DAYS[d.getUTCDay()]} ${MON[d.getUTCMonth()]} ${d.getUTCDate()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())} ${d.getUTCFullYear()} +0000`;
const hex8 = (n) => (n >>> 0).toString(16).padStart(8, '0');
export const blobHash = (text) => hex8(hashStr(text)) + hex8(hashStr('blob ' + text.length + '\0' + text.slice(0, 64)));
const commitHash = (seed) => { let s = ''; for (let i = 0; i < 5; i++) s += hex8(hashStr(i + ':' + seed)); return s; };
const toLines = (s) => { const l = String(s || '').replace(/\r\n/g, '\n').split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };

export function installGit(sh) {
  const { os, fs, reg, ctx } = sh;
  const J = (...parts) => parts.reduce((a, b) => fs.join(a, b));   // fs.join takes two segments
  const P = ctx.PROJECTS || [];
  const byId = (id) => P.find((p) => p.id === id) || null;
  const projectAt = (dir) => { try { if (os.works?.fromPath) return os.works.fromPath(dir); let d = fs.real(dir); for (let i = 0; i < 6 && d; i++) { const id = fs.stat(d)?.meta?.projectId; if (id) return byId(id); const up = fs.dirname(d); if (up === d) break; d = up; } } catch { /* no */ } return null; };
  const user = () => sh.gitUser || 'visitor <visitor@chadows95.example>';

  // ---- repository access -----------------------------------------------------------------------------------------
  const readJson = (path, dflt) => { try { return JSON.parse(fs.read(path)); } catch { return dflt; } };
  function gitDirFor(dir) { let d = fs.real(dir) || dir; for (let i = 0; i < 12; i++) { const g = J(d, '.git'); if (fs.isDir(g)) return { root: d, git: g }; const up = fs.dirname(d); if (up === d) break; d = up; } return null; }

  /** Text files under root (not .git), relative paths with forward slashes. Binary assets are tracked by size only. */
  function worktree(root) {
    const out = new Map(); let n = 0;
    const walk = (dir, rel) => {
      for (const e of fs.list(dir)) {
        if (e.name === '.git') continue;
        const r = rel ? rel + '/' + e.name : e.name;
        if (e.type === 'dir') { if (!fs.isDir(J(e.path, '.git'))) walk(e.path, r); continue; }
        if (++n > 400) return;
        let text = ''; try { text = fs.read(e.path); } catch { text = ''; }
        const bin = !text && e.size > 0;
        out.set(r, { path: e.path, text, hash: bin ? 'bin' + hex8(e.size) + hex8(hashStr(e.name)) : blobHash(text), binary: bin });
      }
    };
    walk(root, '');
    return out;
  }

  function openRepo(dir = sh.cwd) {
    const g = gitDirFor(dir);
    if (g) {
      const head = (fs.exists(J(g.git, 'HEAD')) ? fs.read(J(g.git, 'HEAD')) : 'ref: refs/heads/main').trim();
      const branch = head.startsWith('ref:') ? head.replace(/^ref:\s*refs\/heads\//, '') : null;
      const cfg = readJson(J(g.git, 'config.json'), {});
      const repo = { kind: 'real', root: g.root, git: g.git, branch, cfg, project: cfg.project ? byId(cfg.project) : null };
      repo.ref = (b) => { const f = J(g.git, 'refs', 'heads', ...b.split('/')); return fs.isFile(f) ? fs.read(f).trim() : null; };
      repo.head = branch ? repo.ref(branch) : head;
      repo.branches = () => { const d = J(g.git, 'refs', 'heads'); const out = []; if (fs.isDir(d)) fs.walk(d, (e) => { if (e.type === 'file') out.push(e.path.slice(fs.real(d).length + 1).replace(/\\/g, '/')); }); return out.sort(); };
      repo.packed = () => readJson(J(g.git, 'packed.json'), []);
      repo.commit = (hash) => { if (!hash) return null; const f = J(g.git, 'objects', hash + '.json'); if (fs.isFile(f)) { const o = readJson(f, null); if (o) return { ...o, hash, date: new Date(o.date) }; } const pk = repo.packed().find((x) => x.hash === hash); return pk ? { ...pk, date: new Date(pk.date), author: pk.author || CHAD } : null; };
      repo.log = (from = repo.head) => { const out = []; let h = from; while (h && out.length < 500) { const cm = repo.commit(h); if (!cm) break; out.push(cm); h = cm.parent || null; } return out; };
      repo.blob = (hash) => { const f = J(g.git, 'objects', hash); return fs.isFile(f) ? fs.read(f) : hash.startsWith('bin') ? '' : null; };
      repo.index = () => readJson(J(g.git, 'index.json'), {});
      repo.headTree = () => { const cm = repo.commit(repo.head); return cm && cm.tree ? cm.tree : (cm ? null : {}); };
      repo.origin = cfg.remote || null;
      repo.originHead = cfg.originHead || null;
      return repo;
    }
    const p = projectAt(dir);
    if (p) {
      const root = os.works?.dirOf?.(p.id) && (fs.real(dir) + '\\').toLowerCase().startsWith(os.works.dirOf(p.id).toLowerCase() + '\\') ? os.works.dirOf(p.id) : fs.real(dir);
      const commits = gitHistory(p).map((cm) => ({ ...cm, author: CHAD }));
      return { kind: 'work', root, project: p, branch: 'main', head: commits[0]?.hash || null, log: () => commits, origin: githubUrl(p), originHead: commits[0]?.hash || null, branches: () => ['main'] };
    }
    return null;
  }
  const NOT_REPO = 'fatal: not a git repository (or any of the parent directories): .git';
  const need = (c) => { const r = openRepo(); if (!r) c.err(NOT_REPO); return r; };
  const readonlyWork = (c, r, what) => { c.err(`fatal: cannot ${what}: this working tree is read-only.\n${C.dim(`The works under C:\\Projects are the originals. Make your own copy first:\n  cd "C:\\My Documents"   then   git clone ${repoName(r.project)}`)}`); return 128; };

  // ---- .git writing ------------------------------------------------------------------------------------------------
  const putBlob = (repo, text) => { const h = blobHash(text); const f = J(repo.git, 'objects', h); if (!fs.exists(f)) fs.write(f, text); return h; };
  const setRef = (repo, branch, hash) => { const f = J(repo.git, 'refs', 'heads', ...branch.split('/')); fs.mkdir(fs.dirname(f), { recursive: true }); fs.write(f, hash + '\n'); };
  const saveIndex = (repo, idx) => fs.write(J(repo.git, 'index.json'), JSON.stringify(idx));
  const saveCfg = (repo) => fs.write(J(repo.git, 'config.json'), JSON.stringify(repo.cfg));
  function initAt(root, cfg = {}) {
    const git = J(root, '.git');
    fs.mkdir(J(git, 'objects'), { recursive: true }); fs.mkdir(J(git, 'refs', 'heads'), { recursive: true });
    fs.write(J(git, 'HEAD'), 'ref: refs/heads/main\n'); fs.write(J(git, 'config.json'), JSON.stringify(cfg)); fs.write(J(git, 'index.json'), '{}');
    try { fs.setAttrs(git, { hidden: true }); } catch { /* cosmetic */ }
    return openRepo(root);
  }

  /** Three-way picture: staged (index vs HEAD), unstaged (worktree vs index), untracked. */
  function statusOf(repo) {
    if (repo.kind === 'work') return { staged: [], unstaged: [], untracked: [], wt: null };
    const wt = worktree(repo.root); const idx = repo.index(); const tree = repo.headTree() || idx;
    const staged = [], unstaged = [], untracked = [];
    for (const [f, h] of Object.entries(idx)) { if (!(f in tree)) staged.push(['new file', f]); else if (tree[f] !== h) staged.push(['modified', f]); }
    for (const f of Object.keys(tree)) if (!(f in idx)) staged.push(['deleted', f]);
    for (const [f, h] of Object.entries(idx)) { const w = wt.get(f); if (!w) unstaged.push(['deleted', f]); else if (w.hash !== h) unstaged.push(['modified', f]); }
    for (const f of wt.keys()) if (!(f in idx)) untracked.push(f);
    const byName = (a, b) => String(a[1] ?? a).localeCompare(String(b[1] ?? b));
    return { staged: staged.sort(byName), unstaged: unstaged.sort(byName), untracked: untracked.sort(), wt, idx, tree };
  }
  const relTo = (repo, abs) => fs.real(abs).slice(repo.root.length + 1).replace(/\\/g, '/');

  function paintDiff(lines, tty) {
    return lines.map((l) => (!tty ? l.text : l.kind === 'head' ? C.white(l.text) : l.kind === 'hunk' ? C.teal(l.text) : l.kind === 'add' ? C.green(l.text) : l.kind === 'del' ? C.red(l.text) : l.text)).join('\n');
  }
  function fileDiff(name, a, b, tty) {
    const head = `diff --git a/${name} b/${name}`;
    const body = unifiedDiff(a, b, { from: 'a/' + name, to: 'b/' + name });
    if (!body.length) return '';
    return (tty ? C.white(head) : head) + '\n' + (a == null ? 'new file mode 100644\n' : b == null ? 'deleted file mode 100644\n' : '') + paintDiff(body, tty) + '\n';
  }
  const stat = (a, b) => { let add = 0, del = 0; for (const o of diffLines(toLines(a), toLines(b))) { if (o.op === '+') add++; else if (o.op === '-') del++; } return { add, del }; };

  const decorate = (repo, cm, i, tty) => {
    const tags = []; if (i === 0) tags.push(tty ? C.cyan('HEAD -> ') + C.green(repo.branch || 'detached') : `HEAD -> ${repo.branch || 'detached'}`);
    if (repo.originHead && repo.originHead === cm.hash) tags.push(tty ? C.red('origin/main') : 'origin/main');
    if (repo.kind === 'real' && i > 0) for (const b of repo.branches()) if (b !== repo.branch && repo.ref(b) === cm.hash) tags.push(tty ? C.green(b) : b);
    return tags.length ? ` ${tty ? C.yellow('(') : '('}${tags.join(tty ? C.yellow(', ') : ', ')}${tty ? C.yellow(')') : ')'}` : '';
  };
  const provenance = (repo) => (repo.project ? C.dim(`\n(History reconstructed from the works database, not copied from a server.${repo.origin ? ' The real one: ' + repo.origin : ' This work has no public repository.'})`) + '\n' : '');

  // ---- subcommands -------------------------------------------------------------------------------------------------
  const SUB = {
    async status(c) {
      const r = need(c); if (!r) return 128;
      const s = statusOf(r); const out = [`On branch ${r.branch || '(detached)'}`];
      if (!r.head) out.push('', 'No commits yet');
      else if (r.origin && r.originHead) { const ahead = r.log().findIndex((cm) => cm.hash === r.originHead); out.push(ahead > 0 ? `Your branch is ahead of 'origin/main' by ${ahead} commit${ahead === 1 ? '' : 's'}.\n  (use "git push" to publish your local commits)` : "Your branch is up to date with 'origin/main'."); }
      const tty = c.io.tty;
      if (s.staged.length) { out.push('', 'Changes to be committed:', '  (use "git restore --staged <file>..." to unstage)'); for (const [k, f] of s.staged) out.push(tty ? C.green(`\t${(k + ':').padEnd(12)}${f}`) : `\t${(k + ':').padEnd(12)}${f}`); }
      if (s.unstaged.length) { out.push('', 'Changes not staged for commit:', '  (use "git add <file>..." to update what will be committed)'); for (const [k, f] of s.unstaged) out.push(tty ? C.red(`\t${(k + ':').padEnd(12)}${f}`) : `\t${(k + ':').padEnd(12)}${f}`); }
      if (s.untracked.length) { out.push('', 'Untracked files:', '  (use "git add <file>..." to include in what will be committed)'); for (const f of s.untracked) out.push(tty ? C.red('\t' + f) : '\t' + f); }
      if (!s.staged.length && !s.unstaged.length && !s.untracked.length) out.push('', r.head ? 'nothing to commit, working tree clean' : 'nothing to commit (create/copy files and use "git add" to track)');
      else if (!s.staged.length) out.push('', s.unstaged.length ? 'no changes added to commit (use "git add" and/or "git commit -a")' : 'nothing added to commit but untracked files present (use "git add" to track)');
      c.out(out.join('\n').replace(/\t/g, '        ') + '\n'); return 0;
    },
    async log(c, a) {
      const r = need(c); if (!r) return 128;
      let commits = r.log(); if (!commits.length) { c.err(`fatal: your current branch '${r.branch}' does not have any commits yet`); return 128; }
      const one = a.includes('--oneline'); const nArg = a.find((x) => /^-\d+$/.test(x)) || (a.includes('-n') ? '-' + a[a.indexOf('-n') + 1] : null); const tty = c.io.tty;
      const total = commits.length; if (nArg) commits = commits.slice(0, Math.max(1, Number(nArg.slice(1)) || 1));
      const out = [];
      commits.forEach((cm, i) => {
        if (one) out.push(`${tty ? C.yellow(cm.hash.slice(0, 7)) : cm.hash.slice(0, 7)}${decorate(r, cm, i, tty)} ${cm.msg}`);
        else out.push(`${tty ? C.yellow('commit ' + cm.hash) : 'commit ' + cm.hash}${decorate(r, cm, i, tty)}`, `Author: ${cm.author || CHAD}`, `Date:   ${gitDate(cm.date)}`, '', `    ${cm.msg}`, '');
      });
      let text = out.join('\n') + '\n';
      if (r.project && !nArg) text += provenance(r);
      if (out.length > c.io.rows - 2) await page(c.io, text); else c.out(text);
      return total ? 0 : 1;
    },
    async show(c, a) {
      const r = need(c); if (!r) return 128;
      const commits = r.log(); const want = a.find((x) => !x.startsWith('-')); const tty = c.io.tty;
      const cm = !want || /^head$/i.test(want) ? commits[0] : commits.find((x) => x.hash.startsWith(want.toLowerCase())) || (/^head~(\d+)$/i.test(want) ? commits[Number(/~(\d+)/.exec(want)[1])] : null);
      if (!cm) { c.err(commits.length ? `fatal: bad object ${want}` : `fatal: your current branch '${r.branch}' does not have any commits yet`); return 128; }
      let text = `${tty ? C.yellow('commit ' + cm.hash) : 'commit ' + cm.hash}${decorate(r, cm, commits.indexOf(cm), tty)}\nAuthor: ${cm.author || CHAD}\nDate:   ${gitDate(cm.date)}\n\n    ${cm.msg}\n\n`;
      const parent = r.kind === 'real' ? r.commit(cm.parent) : null;
      if (r.kind === 'real' && cm.tree && (!cm.parent || (parent && parent.tree))) {
        const pt = parent?.tree || {};
        for (const f of [...new Set([...Object.keys(pt), ...Object.keys(cm.tree)])].sort()) if (pt[f] !== cm.tree[f]) text += fileDiff(f, f in pt ? r.blob(pt[f]) : null, f in cm.tree ? r.blob(cm.tree[f]) : null, tty);
      } else text += C.dim('(This commit is part of the reconstructed history: the message is real enough, the snapshot was not kept.)') + '\n';
      await page(c.io, text); return 0;
    },
    async diff(c, a) {
      const r = need(c); if (!r) return 128;
      if (r.kind === 'work') return 0;
      const s = statusOf(r); const staged = a.includes('--staged') || a.includes('--cached'); const tty = c.io.tty; let text = '';
      const only = a.filter((x) => !x.startsWith('-')).map((x) => { try { return relTo(r, sh.resolve(x)); } catch { return x; } });
      if (staged) { for (const [k, f] of s.staged) { if (only.length && !only.includes(f)) continue; text += fileDiff(f, k === 'new file' ? null : r.blob(s.tree[f]), k === 'deleted' ? null : r.blob(s.idx[f]), tty); } }
      else for (const [k, f] of s.unstaged) { if (only.length && !only.includes(f)) continue; text += fileDiff(f, r.blob(s.idx[f]), k === 'deleted' ? null : s.wt.get(f).text, tty); }
      if (text) await page(c.io, text);
      return 0;
    },
    async add(c, a) {
      const r = need(c); if (!r) return 128;
      if (r.kind === 'work') return readonlyWork(c, r, 'add files');
      const specs = a.filter((x) => !x.startsWith('-')); const all = a.includes('-A') || a.includes('--all') || a.includes('-u');
      if (!specs.length && !all) { c.err('Nothing specified, nothing added.\nhint: Maybe you wanted to say \'git add .\'?'); return 0; }
      const wt = worktree(r.root); const idx = r.index(); let code = 0;
      const stage = (f) => { const w = wt.get(f); if (w) { idx[f] = w.binary ? w.hash : putBlob(r, w.text); } else delete idx[f]; };
      if (all) { for (const f of new Set([...wt.keys(), ...Object.keys(idx)])) stage(f); }
      for (const spec of specs) {
        let abs; try { abs = sh.resolve(spec); } catch { abs = null; }
        const inRepo = abs && (fs.normalize(abs) + '\\').toLowerCase().startsWith(r.root.toLowerCase() + '\\');
        if (abs && fs.isDir(abs) && inRepo) { const pre = fs.real(abs) === r.root ? '' : relTo(r, abs) + '/'; for (const f of new Set([...wt.keys(), ...Object.keys(idx)])) if (f.startsWith(pre)) stage(f); continue; }
        const g = /[*?]/.test(spec) ? sh.glob(spec) : null;
        const files = g ? g.entries.filter((e) => e.type === 'file').map((e) => relTo(r, e.path)) : abs && inRepo && fs.isFile(abs) ? [relTo(r, abs)] : abs && inRepo && relTo2(r, abs) in idx ? [relTo2(r, abs)] : [];
        if (!files.length) { c.err(`fatal: pathspec '${spec}' did not match any files`); code = 128; continue; }
        files.forEach(stage);
      }
      saveIndex(r, idx); return code;
    },
    async commit(c, a) {
      const r = need(c); if (!r) return 128;
      if (r.kind === 'work') return readonlyWork(c, r, 'commit');
      let msg = null; let allFlag = false;
      for (let i = 0; i < a.length; i++) { if (a[i] === '-m' || a[i] === '--message') msg = a[++i]; else if (a[i] === '-am' || a[i] === '-ma') { allFlag = true; msg = a[++i]; } else if (a[i] === '-a' || a[i] === '--all') allFlag = true; else if (a[i].startsWith('-m') && a[i].length > 2) msg = a[i].slice(2); }
      const idx = r.index();
      if (allFlag) { const wt = worktree(r.root); for (const f of Object.keys(idx)) { const w = wt.get(f); if (!w) delete idx[f]; else idx[f] = w.binary ? w.hash : putBlob(r, w.text); } saveIndex(r, idx); }
      const s = statusOf(r);
      if (!s.staged.length) {
        c.out(`On branch ${r.branch}\n` + (s.unstaged.length || s.untracked.length ? `${s.unstaged.length ? 'Changes not staged for commit:\n' + s.unstaged.map(([k, f]) => `        ${(k + ':').padEnd(12)}${f}`).join('\n') + '\n' : ''}${s.untracked.length ? 'Untracked files:\n' + s.untracked.map((f) => '        ' + f).join('\n') + '\n' : ''}\nno changes added to commit (use "git add" and/or "git commit -a")\n` : 'nothing to commit, working tree clean\n'));
        return 1;
      }
      if (msg == null || !String(msg).trim()) { c.err(msg == null ? 'error: there is no editor on this machine worth opening for a commit message.\nUse:  git commit -m "what you did"' : 'Aborting commit due to empty commit message.'); return 1; }
      const date = new Date(); const parent = r.head || null; const tree = { ...idx };
      const hash = commitHash([parent, msg, date.toISOString(), JSON.stringify(tree)].join('|'));
      fs.write(J(r.git, 'objects', hash + '.json'), JSON.stringify({ parent, msg: String(msg), date: date.toISOString(), author: user(), tree }));
      setRef(r, r.branch || 'main', hash);
      let add = 0, del = 0; const lines = [];
      for (const [k, f] of s.staged) { const st = stat(k === 'new file' ? '' : r.blob(s.tree[f]) || '', k === 'deleted' ? '' : r.blob(idx[f]) || ''); add += st.add; del += st.del; if (k === 'new file') lines.push(` create mode 100644 ${f}`); else if (k === 'deleted') lines.push(` delete mode 100644 ${f}`); }
      const n = s.staged.length;
      c.out(`[${r.branch || 'main'}${parent ? '' : ' (root-commit)'} ${hash.slice(0, 7)}] ${String(msg).split('\n')[0]}\n ${n} file${n === 1 ? '' : 's'} changed${add ? `, ${add} insertion${add === 1 ? '' : 's'}(+)` : ''}${del ? `, ${del} deletion${del === 1 ? '' : 's'}(-)` : ''}\n${lines.length ? lines.join('\n') + '\n' : ''}`);
      return 0;
    },
    async branch(c, a) {
      const r = need(c); if (!r) return 128;
      const name = a.find((x) => !x.startsWith('-')); const tty = c.io.tty;
      if (!name) { const bs = r.branches(); if (!bs.length && r.branch) { return 0; } for (const b of bs) c.line(b === r.branch ? (tty ? '* ' + C.green(b) : '* ' + b) : '  ' + b); if (r.kind === 'work' && a.some((x) => x === '-a' || x === '-r')) c.line(tty ? C.red('  remotes/origin/main') : '  remotes/origin/main'); return 0; }
      if (r.kind === 'work') return readonlyWork(c, r, 'create a branch');
      if (!r.head) { c.err(`fatal: not a valid object name: '${r.branch}'`); return 128; }
      if (a.includes('-d') || a.includes('-D')) { if (name === r.branch) { c.err(`error: cannot delete branch '${name}' used by worktree at '${r.root}'`); return 1; } const f = J(r.git, 'refs', 'heads', ...name.split('/')); if (!fs.isFile(f)) { c.err(`error: branch '${name}' not found`); return 1; } const was = r.ref(name); fs.rm(f); c.line(`Deleted branch ${name} (was ${was.slice(0, 7)}).`); return 0; }
      if (!/^[\w][\w./-]*$/.test(name)) { c.err(`fatal: '${name}' is not a valid branch name`); return 128; }
      if (r.ref(name)) { c.err(`fatal: a branch named '${name}' already exists`); return 128; }
      setRef(r, name, r.head); return 0;
    },
    async checkout(c, a, sub) {
      const r = need(c); if (!r) return 128;
      if (r.kind === 'work') return readonlyWork(c, r, 'switch branches');
      const create = a.includes('-b') || a.includes('-c') || a.includes('-B') || a.includes('-C');
      const dd = a.indexOf('--');
      if (dd >= 0 || (sub === 'restore')) return SUB.restore(c, dd >= 0 ? a.slice(dd + 1) : a);
      const name = a.find((x) => !x.startsWith('-'));
      if (!name) { c.err('fatal: missing branch name; try -b'); return 128; }
      if (create) {
        if (r.ref(name)) { c.err(`fatal: a branch named '${name}' already exists`); return 128; }
        if (!/^[\w][\w./-]*$/.test(name)) { c.err(`fatal: '${name}' is not a valid branch name`); return 128; }
        if (r.head) setRef(r, name, r.head);
        fs.write(J(r.git, 'HEAD'), `ref: refs/heads/${name}\n`); c.line(`Switched to a new branch '${name}'`); return 0;
      }
      if (name === r.branch) { c.line(`Already on '${name}'`); return 0; }
      const target = r.ref(name);
      if (!target) { const wt = worktree(r.root); let rel = null; try { rel = relTo2(r, sh.resolve(name)); } catch { rel = null; } if (rel && (wt.has(rel) || rel in r.index())) return SUB.restore(c, [name]); c.err(`error: pathspec '${name}' did not match any file(s) known to git`); return 1; }
      const s = statusOf(r);
      const tcm = r.commit(target);
      if (target !== r.head) {
        if (s.staged.length || s.unstaged.length) { c.err('error: Your local changes to the following files would be overwritten by checkout:\n' + [...s.staged, ...s.unstaged].map((x) => '        ' + x[1]).join('\n') + '\nPlease commit your changes before you switch branches.\nAborting'); return 1; }
        if (!tcm || !tcm.tree) { c.err(`error: branch '${name}' points at a reconstructed commit with no snapshot. Nothing to check out.`); return 1; }
        const idx = r.index();
        for (const f of Object.keys(idx)) if (!(f in tcm.tree)) { const pth = J(r.root, ...f.split('/')); if (fs.isFile(pth)) fs.rm(pth); }
        for (const [f, h] of Object.entries(tcm.tree)) { if (h.startsWith('bin')) continue; const pth = J(r.root, ...f.split('/')); const text = r.blob(h); if (text == null) continue; if (!fs.isFile(pth) || fs.read(pth) !== text) { fs.mkdir(fs.dirname(pth), { recursive: true }); fs.write(pth, text); } }
        saveIndex(r, { ...tcm.tree });
      }
      fs.write(J(r.git, 'HEAD'), `ref: refs/heads/${name}\n`); c.line(`Switched to branch '${name}'`); return 0;
    },
    async restore(c, a) {
      const r = need(c); if (!r) return 128;
      if (r.kind === 'work') return readonlyWork(c, r, 'restore files');
      const unstage = a.includes('--staged'); const specs = a.filter((x) => !x.startsWith('-'));
      if (!specs.length) { c.err('fatal: you must specify path(s) to restore'); return 128; }
      const idx = r.index(); const tree = r.headTree() || {}; let code = 0;
      for (const spec of specs) {
        const targets = spec === '.' ? [...new Set([...Object.keys(idx), ...Object.keys(tree)])] : [relTo2(r, sh.resolve(spec))];
        for (const f of targets) {
          if (unstage) { if (f in tree) idx[f] = tree[f]; else delete idx[f]; continue; }
          if (!(f in idx)) { if (spec !== '.') { c.err(`error: pathspec '${spec}' did not match any file(s) known to git`); code = 1; } continue; }
          if (idx[f].startsWith('bin')) continue;
          const text = r.blob(idx[f]); if (text == null) continue;
          const pth = J(r.root, ...f.split('/')); fs.mkdir(fs.dirname(pth), { recursive: true }); if (!fs.isFile(pth) || fs.read(pth) !== text) fs.write(pth, text);
        }
      }
      if (unstage) saveIndex(r, idx);
      return code;
    },
    async remote(c, a) {
      const r = need(c); if (!r) return 128;
      if (a[0] === 'add') { if (r.kind === 'work') return readonlyWork(c, r, 'add a remote'); if (!a[1] || !a[2]) { c.err('usage: git remote add <name> <url>'); return 129; } if (r.cfg.remote) { c.err(`error: remote ${a[1]} already exists.`); return 3; } r.cfg.remote = a[2]; saveCfg(r); return 0; }
      if (a[0] === 'remove' || a[0] === 'rm') { if (r.kind === 'work') return readonlyWork(c, r, 'remove a remote'); delete r.cfg.remote; saveCfg(r); return 0; }
      if (!r.origin) { if (r.project && a.includes('-v')) c.line(C.dim(`(no remote: ${r.project.name} is not public. The write-up is all you get.)`)); return 0; }
      if (a.includes('-v') || a[0] === 'get-url') { if (a[0] === 'get-url') c.line(r.origin); else c.out(`origin  ${r.origin}.git (fetch)\norigin  ${r.origin}.git (push)\n`.replace(/\.git\.git/g, '.git')); } else c.line('origin');
      return 0;
    },
    async push(c) {
      const r = need(c); if (!r) return 128;
      if (!r.origin) { c.err('fatal: No configured push destination.\nEither specify the URL from the command-line or configure a remote repository using\n\n    git remote add <name> <url>'); return 128; }
      if (c.io.tty) { const live = c.io.live(); try { live.set('Dialing ' + r.origin.replace(/^https?:\/\//, '').split('/')[0] + ' ...'); await c.io.sleep(900); } finally { live.done(); } }
      const who = r.origin.replace(/^https?:\/\/[^/]+\//, '').replace(/\.git$/, '');
      c.err(`remote: Permission to ${who}.git denied to visitor.\nfatal: unable to access '${r.origin}.git/': The requested URL returned error: 403\n${C.dim('(You are a guest on a 486 with no network card. Chad will take it from here. Nice commit, though.)')}`.replace(/\.git\.git/g, '.git'));
      return 128;
    },
    async pull(c) { const r = need(c); if (!r) return 128; if (!r.origin) { c.err('There is no tracking information for the current branch.'); return 1; } if (c.io.tty) await c.io.sleep(500); c.line('Already up to date.'); return 0; },
    async fetch(c) { const r = need(c); if (!r) return 128; if (c.io.tty && r.origin) await c.io.sleep(400); return 0; },
    async blame(c, a) {
      const r = need(c); if (!r) return 128;
      const spec = a.find((x) => !x.startsWith('-')); if (!spec) { c.err('usage: git blame <file>'); return 129; }
      let abs; try { abs = sh.resolve(spec); } catch { abs = null; }
      if (!abs || !fs.isFile(abs)) { c.err(`fatal: no such path '${spec}' in HEAD`); return 128; }
      const commits = r.log(); const chads = commits.filter((cm) => (cm.author || CHAD) === CHAD); const pool = chads.length ? chads : commits;
      const lines = toLines(fs.read(abs)); if (!lines.length) return 0;
      const rnd = rng(hashStr(fs.real(abs))); const w = String(lines.length).length; const out = []; let cur = pool.length ? pool[pool.length - 1] : null;
      lines.forEach((l, i) => {
        if (pool.length && (i === 0 || rnd() < 0.18)) cur = pool[Math.floor(rnd() * pool.length)];
        const d = cur ? cur.date : new Date(Date.UTC(1995, 7, 24, 9));
        const head = `${cur ? cur.hash.slice(0, 8) : '00000000'} (Chad Keith ${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${String(i + 1).padStart(w)})`;
        out.push(`${c.io.tty ? C.dim(head) : head} ${l}`);
      });
      out.push('', C.dim(`${lines.length} line${lines.length === 1 ? '' : 's'}, all Chad. git blame on this machine has one answer and it is always Chad.`));
      await page(c.io, out.join('\n') + '\n'); return 0;
    },
    async init(c, a) {
      const name = a.find((x) => !x.startsWith('-')); let root; try { root = sh.resolve(name || '.'); } catch { c.err('fatal: invalid path'); return 128; }
      if (sh.sealed(root) || sh.sealed(fs.dirname(root)) && !fs.isDir(root)) { c.err(`fatal: cannot mkdir ${root}\\.git: Permission denied\n${C.dim('That folder is read-only. Try somewhere you own:  cd "C:\\My Documents"')}`); return 128; }
      if (!fs.isDir(root)) { try { fs.mkdir(root, { recursive: true }); } catch (e) { c.err(`fatal: cannot mkdir ${root}: ${sh.fsMessage(e)}`); return 128; } }
      root = fs.real(root);
      if (fs.isDir(J(root, '.git'))) { c.line(`Reinitialized existing Git repository in ${root}\\.git\\`); return 0; }
      initAt(root, {}); c.line(`Initialized empty Git repository in ${root}\\.git\\`); return 0;
    },
    async clone(c, a) {
      const what = a.find((x) => !x.startsWith('-')); const rest = a.filter((x) => !x.startsWith('-'));
      if (!what) { c.err('fatal: You must specify a repository to clone.\n\nusage: git clone <repo> [<dir>]\n\n' + C.dim(`Repos on offer: ${P.filter((p) => githubUrl(p)).slice(0, 6).map(repoName).join(', ')}, ...  (git clone --list shows all)`)); return 129; }
      const p = findRepo(P, what);
      const dirName = rest[1] || (p ? repoName(p) : what.replace(/\/+$/, '').replace(/\.git$/i, '').split(/[\\/:]/).pop() || 'repo');
      let dest; try { dest = sh.resolve(dirName); } catch { c.err(`fatal: invalid path '${dirName}'`); return 128; }
      if (fs.exists(dest) && (!fs.isDir(dest) || fs.list(dest).length)) { c.err(`fatal: destination path '${dirName}' already exists and is not an empty directory.`); return 128; }
      c.line(`Cloning into '${dirName}'...`);
      const isUrl = /^(https?:|git@|ssh:|www\.)/i.test(what) || what.includes('/');
      if (!p) {
        if (c.io.tty) await c.io.sleep(isUrl ? 1300 : 600);
        if (isUrl) c.err(`remote: Repository not found.\nfatal: repository '${what.replace(/\/+$/, '')}${/\/$/.test(what) ? '' : '/'}' not found`);
        else c.err(`fatal: repository '${what}' does not exist`);
        c.err(C.dim('This PC has no network. It can only clone the works that have a public repository:  git clone --list'));
        return 128;
      }
      if (sh.sealed(fs.dirname(dest))) { c.err(`fatal: could not create work tree dir '${dirName}': Permission denied\n${C.dim('This folder is read-only. Clone into one you own:  cd "C:\\My Documents"')}`); return 128; }
      const rnd = rng(hashStr(p.id + 'clone')); const objs = 60 + Math.floor(rnd() * 420); const comp = Math.floor(objs * (0.55 + rnd() * 0.3)); const deltas = Math.floor(objs * (0.2 + rnd() * 0.25)); const kib = (objs * (0.35 + rnd() * 0.9)).toFixed(2);
      if (c.io.tty) {
        const live = c.io.live(); let stage = 0;
        const phases = [[`remote: Enumerating objects: ${objs}, done.`, null], ['remote: Counting objects', objs], ['remote: Compressing objects', comp], ['Receiving objects', objs], ['Resolving deltas', deltas]];
        try {
          for (const [label, n] of phases) {
            if (n == null) { live.set(label); await c.io.sleep(350); live.done(label + '\n'); stage++; continue; }
            const lv = c.io.live();
            try { for (let k = 0; k <= 10; k++) { const done = Math.round((n * k) / 10); lv.set(`${label}: ${String(k * 10).padStart(3)}% (${done}/${n})${label.startsWith('Receiving') ? `, ${((kib * k) / 10).toFixed(2)} KiB | 28.80 KiB/s` : ''}`); await c.io.sleep(label.startsWith('Receiving') ? 150 : 55); } }
            finally { lv.done(); }
            c.line(`${label}: 100% (${n}/${n})${label.startsWith('Receiving') ? `, ${kib} KiB | 28.80 KiB/s` : ''}, done.`); stage++;
          }
        } finally { if (stage === 0) live.done(); }
      } else c.out(`remote: Enumerating objects: ${objs}, done.\nReceiving objects: 100% (${objs}/${objs}), ${kib} KiB | 28.80 KiB/s, done.\nResolving deltas: 100% (${deltas}/${deltas}), done.\n`);
      // the working tree: that work's own files
      const src = os.works?.dirOf?.(p.id);
      if (src && fs.isDir(src)) { if (fs.exists(dest)) fs.rm(dest); fs.cp(src, dest); try { fs.setAttrs(dest, { readonly: false }); } catch { /* fine */ } }
      else { fs.mkdir(dest, { recursive: true }); fs.write(J(dest, 'README.md'), [`# ${p.name}`, '', `> ${p.type} · ${p.category}`, '', p.desc, '', '## Stack', '', ...(p.stack || []).map((s) => `- ${s}`), '', '## Receipts', '', ...String(p.metrics || '').split(/;\s*/).filter(Boolean).map((s) => `- ${s}`), ''].join('\n')); }
      dest = fs.real(dest);
      const hist = gitHistory(p); const url = githubUrl(p);
      const repo = initAt(dest, { remote: url, project: p.id, originHead: null });
      const wt = worktree(dest); const tree = {}; for (const [f, w] of wt) tree[f] = w.binary ? w.hash : putBlob(repo, w.text);
      // older commits are packed (message + date); the tip keeps a real snapshot so status / diff / commit work from here on
      const tip = hist[0]; fs.write(J(repo.git, 'packed.json'), JSON.stringify(hist.slice(1).map((cm, i) => ({ hash: cm.hash, parent: hist[i + 2]?.hash || null, msg: cm.msg, date: cm.date.toISOString() }))));
      fs.write(J(repo.git, 'objects', tip.hash + '.json'), JSON.stringify({ parent: hist[1]?.hash || null, msg: tip.msg, date: tip.date.toISOString(), author: CHAD, tree }));
      setRef(repo, 'main', tip.hash); saveIndex(repo, tree); repo.cfg.originHead = tip.hash; saveCfg(repo);
      c.out(C.dim(`What you got is the work's write-up with a reconstructed history, not the source. The source is at\n${url}\n`));
      return 0;
    },
    async config(c, a) {
      const key = a.find((x) => !x.startsWith('-')); const val = a.filter((x) => !x.startsWith('-'))[1];
      const cur = /^(.*?)\s*<(.*)>$/.exec(user()) || [null, 'visitor', 'visitor@chadows95.example'];
      if (a.includes('--list') || a.includes('-l')) { c.out(`user.name=${cur[1]}\nuser.email=${cur[2]}\ncore.editor=notepad\ncore.autocrlf=true\ninit.defaultbranch=main\n`); return 0; }
      if (key === 'user.name') { if (val == null) c.line(cur[1]); else sh.gitUser = `${val} <${cur[2]}>`; return 0; }
      if (key === 'user.email') { if (val == null) c.line(cur[2]); else sh.gitUser = `${cur[1]} <${val}>`; return 0; }
      if (!key) { c.err('usage: git config [--list] <name> [<value>]'); return 129; }
      return val == null ? 1 : 0;
    },
    async stash(c) { const r = need(c); if (!r) return 128; c.line('No local changes to save'); return 0; },
    async reset(c, a) { const r = need(c); if (!r) return 128; if (r.kind === 'work') return readonlyWork(c, r, 'reset'); if (a.includes('--hard')) { c.err('fatal: git reset --hard is not allowed on this machine. People cry.'); return 128; } saveIndex(r, { ...(r.headTree() || {}) }); const s = statusOf(r); if (s.unstaged.length) c.out('Unstaged changes after reset:\n' + s.unstaged.map(([k, f]) => `${k === 'deleted' ? 'D' : 'M'}\t${f}`).join('\n') + '\n'); return 0; },
  };
  const relTo2 = (repo, abs) => fs.normalize(abs).slice(repo.root.length + 1).replace(/\\/g, '/').replace(/^\/+/, '');
  SUB.switch = SUB.checkout; SUB.co = SUB.checkout; SUB.st = SUB.status; SUB.ci = SUB.commit; SUB.br = SUB.branch;

  const USAGE = `usage: git [--version] [--help] <command> [<args>]

These are the Git commands that work on this machine:

start a working area
   clone      Clone one of the works into a new directory   (git clone --list)
   init       Create an empty Git repository

work on the current change
   add        Add file contents to the index
   restore    Restore working tree files
   diff       Show changes between the index and the working tree

examine the history and state
   status     Show the working tree status
   log        Show commit logs            (--oneline, -n 5)
   show       Show a commit
   blame      Show who wrote each line. (It was Chad.)

grow, mark and tweak your common history
   branch     List, create, or delete branches
   checkout   Switch branches             (-b to create)
   commit     Record changes              (-m "message")

collaborate
   remote     Show the remote             (-v)
   push       Try to publish. Go on, try.
   pull       Fetch and integrate`;

  reg('git git.exe', {
    raw: true, group: 'tools', where: 'C:\\Program Files\\Git\\bin\\GIT.EXE',
    help: 'Git. Works in every work folder under C:\\Projects, and for real in folders you make.',
    usage: 'GIT status | log [--oneline] | show | diff | blame file | branch | remote -v     in a work folder\nGIT clone <name or URL>      copies a public work into the current folder\nGIT init | add | commit -m "msg" | checkout -b name                          in your own folder\nGIT --version\n\nTry:  cd \\Projects, pick a work, then  git log --oneline',
    complete(i, text, lead) {
      if (/\bclone\s*$/.test(lead) || /\bclone\b/.test(lead)) return P.filter((p) => githubUrl(p)).map(repoName);
      if (/\b(checkout|switch|branch)\b/.test(lead)) { const r = openRepo(); return r ? r.branches() : null; }
      if (i >= 2) return null;
      return ['status', 'log', 'show', 'diff', 'add', 'commit', 'branch', 'checkout', 'restore', 'remote', 'push', 'pull', 'clone', 'init', 'blame', 'config', '--version', '--help'];
    },
    async run(c) {
      const a = c.args; const sub = (a[0] || '').toLowerCase();
      if (!sub || sub === 'help' || sub === '--help' || sub === '-h' || sub === '/?') { c.out(USAGE + '\n'); return sub ? 0 : 1; }
      if (sub === '--version' || sub === 'version' || sub === '-v') { c.line(GIT_VERSION); return 0; }
      if (sub === 'clone' && a.includes('--list')) { c.out(P.filter((p) => githubUrl(p)).map((p) => `${repoName(p).padEnd(34)} ${C.dim(p.id + '  ' + p.name)}`).join('\n') + '\n'); return 0; }
      const fn = SUB[sub];
      if (!fn) { const near = Object.keys(SUB).filter((k) => k[0] === sub[0] && Math.abs(k.length - sub.length) <= 2); c.err(`git: '${a[0]}' is not a git command. See 'git --help'.${near.length ? '\n\nThe most similar command' + (near.length > 1 ? 's are' : ' is') + '\n' + near.map((k) => '        ' + k).join('\n') : ''}`); return 1; }
      return fn(c, a.slice(1), sub);
    },
  });
  sh.git = { openRepo, statusOf };
}
