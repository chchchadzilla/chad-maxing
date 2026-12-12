// CHODE - the demo build of CK-007 (chad code, a terminal coding assistant) for the Chad-DOS prompt.
//
// There is no language model in here and the banner says so. Free-text questions run a deterministic keyword
// search over ctx.PROJECTS (works.js) and the answer is assembled from the matching records. /order inspects the
// current folder with real os.fs data; /diff proposes a small edit, shows the diff, asks, and only then writes.
import { C, stripAnsi } from './console.js';
import { fmtNum } from './parse.js';
import { searchWorks, queryTokens, countBy, githubUrl, unifiedDiff, diffLines } from './works.js';
import { page } from './cmd-dos.js';

export const CHODE_VERSION = '1.0.0';
const TEXT_EXT = /^(txt|md|py|bat|cmd|ini|cfg|json|js|css|html|csv|log|sql|sh|yml|yaml|toml|url|inf|nfo)$/;
const SPIN = ['|', '/', '-', '\\'];
const lcFirst = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const sentence = (s) => { const m = /^(.*?[.!?])(\s|$)/.exec(String(s || '')); return (m ? m[1] : String(s || '')).trim(); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : /(ch|sh|s|x)$/.test(w) ? 'es' : 's'}`;

/** Wrap text to a width, keeping words whole. */
export function wrapText(text, width = 76, indent = '') {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = indent;
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (stripAnsi(line).length + word.length + 1 > width && stripAnsi(line).trim()) { out.push(line.trimEnd()); line = indent; }
      line += (stripAnsi(line).trim() ? ' ' : '') + word;
    }
    out.push(line.trimEnd());
  }
  return out.join('\n');
}

/** The answer to a free-text question, as plain data: { lead, picks: [{ p, why }], more, suggest: [] }. Pure. */
export function answerFor(projects, question) {
  const P = projects || []; const q = String(question || '').trim(); const low = q.toLowerCase();
  if (/^(hi|hello|hey|yo|sup|howdy)\b/.test(low) && q.length < 20) return { lead: `Hello. I am a search box with a prompt. Ask me about the ${P.length} works on this PC: a tool ("python"), a kind ("discord bot"), a topic ("voice").`, picks: [], suggest: ['/works', '/find rag', '/order'] };
  if (/\b(who|what) are you\b|\babout (you|chode)\b|\bare you (an? )?(ai|llm|model|real)\b|\bwhat model\b/.test(low)) {
    const ck = P.find((p) => p.id === 'CK-007');
    return { lead: `I am the demo build of chode${ck ? ` (${ck.id}): ${lcFirst(sentence(ck.desc))}` : '.'} The real one talks to whichever model you point it at. This one has no model at all: every answer is a keyword search over Chad's project index, written out in sentences.`, picks: [], suggest: ['/open CK-007', '/help'] };
  }
  if (/\b(who is|who's|about) chad\b|\bchad keith\b/.test(low) && queryTokens(q).length === 0) {
    const cats = countBy(P, 'category'); const live = P.filter((p) => /production|live/i.test(p.status)).length;
    return { lead: `Chad Keith built everything on this disk: ${P.length} works across ${cats.length} categories, ${live} of them live or in production. The biggest shelf is ${cats[0]?.[0]} (${cats[0]?.[1]}). I only know what is in the index, which is the point of the index.`, picks: [], suggest: ['/works', '/find flagship'] };
  }
  const hits = searchWorks(P, q);
  if (!hits.length) {
    const toks = queryTokens(q);
    return { lead: toks.length ? `Nothing in the index matches ${toks.map((t) => `"${t}"`).join(' + ')}. I am a keyword search in a trench coat, so try a tool (python, react, supabase), a kind of thing (bot, website, skill, extension) or a topic (voice, tax, security, rag).` : 'That question has no keywords I can search on. Try a tool (python), a kind of thing (discord bot) or a topic (voice).', picks: [], suggest: ['/works', '/help'], miss: true };
  }
  const top = hits[0]; const strong = hits.filter((h) => h.score >= Math.max(2.5, top.score * 0.45)).slice(0, 5); const picks = strong.length ? strong : [top];
  const howMany = /\bhow many\b|\bcount\b|\bnumber of\b/.test(low);
  const toks = queryTokens(q); const what = toks.slice(0, 3).join(' ');
  const oss = hits.filter((h) => /open-source/i.test(h.p.status)).length; const live = hits.filter((h) => /production|live/i.test(h.p.status)).length;
  let lead;
  if (howMany) lead = `${plural(hits.length, 'work')} in the index ${hits.length === 1 ? 'matches' : 'match'} "${what}"${hits.length > 1 ? `: ${live} live or in production, ${oss} open source` : ''}. The strongest:`;
  else if (picks.length === 1) lead = `One clear match for "${what}":`;
  else lead = `${plural(hits.length, 'work')} match "${what}". The ${picks.length} I would open first:`;
  const reason = (h) => {
    const p = h.p; const why = (h.why[0] || '').replace(/^stack: /, 'uses ').replace(/^type: /, 'it is a ').replace(/^category: /, 'filed under ').replace(/^name$/, 'it is in the name').replace(/^id$/, 'you asked for it by id').replace(/^status: /, 'status is ').replace(/^origin: /, 'came from ');
    const rc = String(p.metrics || '').split(/;\s*/).map((s) => s.trim()).filter(Boolean)[0];
    return `${sentence(p.desc)}${why ? ` Matched because ${why}.` : ''}${rc ? ` Receipt: ${rc}.` : ''}`;
  };
  return { lead, picks: picks.map((h) => ({ p: h.p, why: reason(h) })), more: hits.length - picks.length, suggest: [...picks.slice(0, 3).map((h) => `/open ${h.p.id}`), ...(hits.length > picks.length ? [`/find ${what}`] : [])] };
}

/** Repo-hygiene report on a folder. Pure over a list of { rel, name, ext, size, text | null, dir }. */
export function orderReport(entries, { hasGit = false, readonly = false } = {}) {
  const files = entries.filter((e) => !e.dir); const dirs = entries.filter((e) => e.dir); const text = files.filter((e) => e.text != null);
  const bytes = files.reduce((s, e) => s + (e.size || 0), 0); const findings = []; let score = 100;
  const flag = (sev, msg, cost) => { findings.push({ sev, msg }); score -= cost; };
  const names = new Set(files.filter((e) => !e.rel.includes('/')).map((e) => e.name.toLowerCase()));
  if (!files.length) flag('note', 'The folder is empty. Technically that is perfect hygiene.', 0);
  if (files.length && ![...names].some((n) => /^readme(\.|$)/.test(n) || n === 'readme first.txt')) flag('warn', 'No README. The next person (you, in three weeks) will have questions.', 12);
  if (!hasGit && files.length) flag('note', 'Not a git repository. "git init" takes one second and forgives a lot.', 6);
  if (hasGit && !names.has('.gitignore')) flag('note', 'No .gitignore. Everything gets committed, including the embarrassing parts.', 4);
  if (files.some((e) => /^license(\.|$)/i.test(e.name)) === false && hasGit) flag('note', 'No LICENSE file. Legally, nobody may use this. Maybe that is the plan.', 3);
  const empty = files.filter((e) => e.size === 0); if (empty.length) flag('warn', `${plural(empty.length, 'empty file')}: ${empty.slice(0, 4).map((e) => e.rel).join(', ')}${empty.length > 4 ? ', ...' : ''}`, Math.min(10, empty.length * 3));
  const junk = files.filter((e) => /^(tmp|temp|bak|old|swp|log)$/.test(e.ext) || /^(~|copy of )|(\(\d+\)|-final|_final|final2|-old|-backup)\./i.test(e.name));
  if (junk.length) flag('warn', `${plural(junk.length, 'file')} that look${junk.length === 1 ? 's' : ''} like leftovers: ${junk.slice(0, 4).map((e) => e.rel).join(', ')}${junk.length > 4 ? ', ...' : ''}`, Math.min(12, junk.length * 4));
  let todo = 0, trailing = 0, noEol = 0, longLines = 0, tabsAndSpaces = 0; const todoIn = [];
  for (const e of text) {
    const lines = e.text.replace(/\r\n/g, '\n').split('\n'); const t = lines.filter((l) => /\b(TODO|FIXME|XXX|HACK)\b/.test(l)).length;
    if (t) { todo += t; todoIn.push(e.rel); }
    if (lines.some((l) => /[ \t]+$/.test(l))) trailing++;
    if (e.text.length && !e.text.endsWith('\n')) noEol++;
    if (lines.some((l) => l.length > 140)) longLines++;
    if (lines.some((l) => /^\t/.test(l)) && lines.some((l) => /^ {2,}\S/.test(l))) tabsAndSpaces++;
  }
  if (todo) flag('warn', `${plural(todo, 'TODO/FIXME marker')} in ${todoIn.slice(0, 3).join(', ')}${todoIn.length > 3 ? ', ...' : ''}`, Math.min(10, todo * 2));
  if (trailing) flag('nit', `${plural(trailing, 'file')} with trailing whitespace. /diff can fix one for you.`, Math.min(6, trailing * 2));
  if (noEol) flag('nit', `${plural(noEol, 'file')} with no newline at the end.`, Math.min(4, noEol));
  if (longLines) flag('nit', `${plural(longLines, 'file')} with lines over 140 characters. The monitor is 80 wide.`, Math.min(4, longLines));
  if (tabsAndSpaces) flag('nit', `${plural(tabsAndSpaces, 'file')} mixing tabs and spaces. Pick a side.`, Math.min(4, tabsAndSpaces * 2));
  const seen = new Map(); const dupes = []; for (const e of text) { if (e.text.length < 24) continue; const k = e.text; if (seen.has(k)) dupes.push([seen.get(k), e.rel]); else seen.set(k, e.rel); }
  if (dupes.length) flag('warn', `${plural(dupes.length, 'duplicate file')}: ${dupes.slice(0, 2).map(([a, b]) => `${b} = ${a}`).join('; ')}`, Math.min(8, dupes.length * 4));
  const spaced = files.filter((e) => /\s/.test(e.name)); if (spaced.length > 2) flag('nit', `${plural(spaced.length, 'file name')} with spaces. Every one is a pair of quotes somebody has to type.`, 2);
  const big = files.slice().sort((a, b) => (b.size || 0) - (a.size || 0))[0];
  if (big && bytes > 0 && big.size > 1e6 && big.size / bytes > 0.6) flag('note', `${big.rel} is ${fmtNum(big.size)} bytes: ${Math.round((big.size / bytes) * 100)}% of the folder.`, 3);
  score = Math.max(0, Math.min(100, score));
  const grade = score >= 93 ? 'A' : score >= 85 ? 'B' : score >= 72 ? 'C' : score >= 60 ? 'D' : 'F';
  const byExt = new Map(); for (const e of files) byExt.set(e.ext || '(none)', (byExt.get(e.ext || '(none)') || 0) + 1);
  return { files: files.length, dirs: dirs.length, bytes, text: text.length, lines: text.reduce((s, e) => s + (e.text ? e.text.split('\n').length : 0), 0), byExt: [...byExt.entries()].sort((a, b) => b[1] - a[1]), biggest: big || null, findings, score, grade, readonly };
}

/** A small, defensible edit to a text file. Returns { text, why } or null when there is nothing worth proposing. Pure. */
export function proposeEdit(name, text, today = '') {
  const ext = (name.split('.').pop() || '').toLowerCase(); const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/); const endsNl = text === '' || /\n$/.test(text); if (endsNl && lines[lines.length - 1] === '') lines.pop();
  const join = (ls) => ls.join(nl) + nl;
  if (lines.some((l) => /[ \t]+$/.test(l))) { const n = lines.filter((l) => /[ \t]+$/.test(l)).length; return { text: join(lines.map((l) => l.replace(/[ \t]+$/, ''))), why: `strip trailing whitespace from ${plural(n, 'line')}` }; }
  if (ext === 'bat' || ext === 'cmd') { if (!/^@?echo off/i.test(lines[0] || '')) return { text: join(['@ECHO OFF', ...lines]), why: 'batch files should start with @ECHO OFF so they do not narrate themselves' }; }
  if (ext === 'md') { if (!lines.some((l) => /^# /.test(l))) return { text: join([`# ${name.replace(/\.[^.]+$/, '')}`, '', ...lines]), why: 'a Markdown file with no title: add one' }; }
  if (ext === 'py') {
    const defs = lines.filter((l) => /^\s*def \w+/.test(l)).length;
    if (!/^("""|'''|#)/.test((lines[0] || '').trim())) return { text: join([`"""${name}: ${plural(lines.length, 'line')}, ${plural(defs, 'function')}. Say what it is for here."""`, ...lines]), why: 'no module docstring: add a one-line stub' };
  }
  const todo = lines.findIndex((l) => /\bTODO\b(?!\()/.test(l)); if (todo >= 0) { const ls = lines.slice(); ls[todo] = ls[todo].replace(/\bTODO\b/, `TODO(${today || 'someday'})`); return { text: join(ls), why: 'a TODO with no date never gets done: stamp it' }; }
  if (!endsNl) return { text: join(lines), why: 'add the missing newline at the end of the file' };
  if (lines.some((l, i) => l === '' && lines[i + 1] === '' && lines[i + 2] === '')) { const ls = []; for (const l of lines) { if (l === '' && ls[ls.length - 1] === '' && ls[ls.length - 2] === '') continue; ls.push(l); } return { text: join(ls), why: 'collapse runs of three or more blank lines' }; }
  if (ext === 'md' || ext === 'txt') { if (!lines.some((l) => /^Reviewed by chode/.test(l))) return { text: join([...lines, '', `Reviewed by chode ${today ? 'on ' + today : ''}: ${plural(lines.length, 'line')}, no objections.`.replace('  ', ' ')]), why: 'nothing to fix, so leave a review note at the bottom' }; }
  return null;
}

export function installChode(sh) {
  const { os, fs, reg, ctx, con } = sh;
  const P = ctx.PROJECTS || [];
  const installed = () => !!sh.tools?.chodeInstalled();

  async function stream(io, text, { chunk = 4, ms = 11 } = {}) {
    if (!io.tty) { io.out(text); return; }
    // keep escape sequences whole
    const parts = text.split(/(\x1b\[[0-9;]*m)/); // eslint-disable-line no-control-regex
    for (const part of parts) {
      if (!part) continue;
      if (part.startsWith('\x1b[')) { io.out(part); continue; }
      for (let i = 0; i < part.length; i += chunk) { io.out(part.slice(i, i + chunk)); await io.sleep(part[i] === '\n' ? ms * 3 : ms); }
    }
  }
  async function think(io, label, ms = 650) {
    if (!io.tty) return;
    const live = io.live(); const t0 = Date.now(); let i = 0;
    try { while (Date.now() - t0 < ms) { live.set(C.cyan(SPIN[i++ % 4]) + ' ' + C.dim(label)); await io.sleep(80); } } finally { live.done(); }
  }

  async function answer(io, q) {
    await think(io, `searching ${P.length} works for ${queryTokens(q).slice(0, 4).map((t) => `"${t}"`).join(' ') || 'that'} ...`, 500 + Math.min(600, q.length * 12));
    const a = answerFor(P, q); let text = '\n' + wrapText(a.lead, 76, '  ') + '\n';
    if (a.picks.length) {
      text += '\n';
      for (const k of a.picks) text += `  ${C.cyan(k.p.id)}  ${C.white(k.p.name)}${k.p.name.length + k.p.type.length <= 62 ? '  ' + C.dim('[' + k.p.type + ']') : ''}\n` + wrapText(k.why, 74, '         ') + '\n\n';
      if (a.more > 0) text += C.dim(`  ...and ${a.more} more.`) + '\n\n';
    } else text += '\n';
    if (a.suggest.length) text += C.dim('  next: ') + a.suggest.map((s) => C.yellow(s)).join(C.dim('   ')) + '\n';
    await stream(io, text + '\n');
    return a.miss ? 1 : 0;
  }

  function scan(dir) {
    const out = []; let n = 0; const root = fs.real(dir);
    const walk = (d, rel) => {
      for (const e of fs.list(d)) {
        if (e.name === '.git') continue;
        const r = rel ? rel + '/' + e.name : e.name;
        if (e.type === 'dir') { out.push({ rel: r, name: e.name, dir: true }); if (rel.split('/').length < 3) walk(e.path, r); continue; }
        if (++n > 300) return;
        let text = null; if (TEXT_EXT.test(e.ext) || (!e.ext && e.size < 20000)) { try { text = fs.read(e.path); if (!text && e.size > 0) text = null; } catch { text = null; } }
        out.push({ rel: r, name: e.name, ext: e.ext || '', size: e.size || 0, text, path: e.path });
      }
    };
    walk(root, '');
    return out;
  }

  async function order(io) {
    const dir = sh.cwd; await think(io, `reading ${sh.display(dir)} ...`, 700);
    const entries = scan(dir); const rep = orderReport(entries, { hasGit: !!sh.git?.openRepo(dir), readonly: sh.sealed(dir) });
    const paint = { warn: C.yellow('warn'), note: C.cyan('note'), nit: C.dim('nit ') }; const gcol = rep.grade === 'A' ? C.green : rep.grade === 'B' ? C.green : rep.grade === 'C' ? C.yellow : C.red;
    let t = `\n  ${C.white('ORDER')}  repo hygiene for ${sh.display(dir)}\n  ${'-'.repeat(60)}\n`;
    t += `  ${plural(rep.files, 'file')}, ${plural(rep.dirs, 'folder')}, ${fmtNum(rep.bytes)} bytes.\n  ${rep.text} readable as text (${fmtNum(rep.lines)} lines).\n`;
    if (rep.byExt.length) t += `  by type: ${rep.byExt.slice(0, 6).map(([k, n]) => `${k} x${n}`).join(', ')}\n`;
    if (rep.biggest) t += `  largest: ${rep.biggest.rel} (${fmtNum(rep.biggest.size)} bytes)\n`;
    t += '\n';
    if (!rep.findings.length) t += `  ${C.green('ok  ')}  Nothing to complain about. Suspicious.\n`;
    for (const f of rep.findings) t += `  ${paint[f.sev]}  ${wrapText(f.msg, 68, '        ').trimStart()}\n`;
    t += `\n  score ${gcol(String(rep.score) + '/100')}  grade ${gcol(rep.grade)}${rep.readonly ? C.dim('   (read-only folder: I can look, not touch)') : C.dim('   /diff proposes a fix for one file')}\n\n`;
    await stream(io, t, { chunk: 8, ms: 6 });
    return 0;
  }

  async function diff(io, arg) {
    const dir = sh.cwd;
    if (sh.sealed(dir)) { await stream(io, '\n' + wrapText(`${sh.display(dir)} is read-only: the works are the originals and the CD is a CD. I only propose edits where I am allowed to make them. Try  cd "C:\\My Documents"  (or git clone a work there) and run /diff again.`, 76, '  ') + '\n\n'); return 1; }
    const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;   // the visitor's date, like every clock in the OS
    let target = null, prop = null, isNew = false;
    const candidates = arg ? [arg] : fs.list(dir).filter((e) => e.type === 'file' && TEXT_EXT.test(e.ext) && !e.attrs?.readonly && e.size < 60000).sort((a, b) => (/^readme/i.test(b.name) ? 1 : 0) - (/^readme/i.test(a.name) ? 1 : 0) || a.name.localeCompare(b.name)).map((e) => e.name);
    await think(io, arg ? `reading ${arg} ...` : `looking for something to improve in ${sh.display(dir)} ...`, 750);
    for (const name of candidates) {
      let abs; try { abs = sh.resolve(name); } catch { continue; }
      if (!fs.isFile(abs)) { if (arg) { io.out(`\n  No file called ${arg} here.\n\n`); return 1; } continue; }
      if (fs.stat(abs).attrs?.readonly) { if (arg) { io.out(`\n  ${arg} is read-only. I asked; it said no.\n\n`); return 1; } continue; }
      const text = fs.read(abs); const pr = proposeEdit(fs.stat(abs).name, text, today);
      if (pr && pr.text !== text) { target = fs.real(abs); prop = pr; break; }
      if (arg) { io.out(`\n  ${fs.stat(abs).name} is already tidy. I have no notes, which is rare.\n\n`); return 0; }
    }
    if (!prop) { // nothing to improve: propose a new notes file from real folder data
      const entries = scan(dir); const rep = orderReport(entries, { hasGit: !!sh.git?.openRepo(dir) });
      let name = 'CHODE.md'; if (fs.exists(fs.join(dir, name))) { io.out('\n  Everything here is tidy and CHODE.md already exists. Nothing to propose.\n\n'); return 0; }
      const body = [`# ${fs.basename(dir) || dir}`, '', `Notes left by chode (demo build) on ${today}.`, '', `- ${plural(rep.files, 'file')}, ${plural(rep.dirs, 'folder')}, ${fmtNum(rep.bytes)} bytes`, `- hygiene score: ${rep.score}/100 (${rep.grade})`, ...rep.findings.slice(0, 4).map((f) => `- ${f.sev}: ${f.msg}`), '', '## Files', '', ...entries.filter((e) => !e.dir).slice(0, 12).map((e) => `- ${e.rel}`), ''].join('\n');
      target = fs.join(fs.real(dir), name); prop = { text: body, why: 'nothing here needs fixing, so write the notes file this folder does not have' }; isNew = true;
    }
    const name = fs.basename(target); const before = isNew ? null : fs.read(target);
    const lines = unifiedDiff(before, prop.text, { from: 'a/' + name, to: 'b/' + name });
    let add = 0, del = 0; for (const o of diffLines(before == null ? [] : before.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n'), prop.text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n'))) { if (o.op === '+') add++; else if (o.op === '-') del++; }
    let t = `\n  ${C.white('Proposed change')} to ${C.cyan(name)}: ${prop.why}.\n\n`;
    const shown = lines.slice(0, 40);
    for (const l of shown) { const s = l.text.replace(/\r$/, '').replace(/\s+$/, (m) => (l.kind === 'del' ? C.bgRed(m) : m)); t += '  ' + (l.kind === 'head' ? C.white(s) : l.kind === 'hunk' ? C.teal(s) : l.kind === 'add' ? C.green(s) : l.kind === 'del' ? C.red(s) : C.dim(s)) + '\n'; }
    if (lines.length > shown.length) t += C.dim(`  ... ${lines.length - shown.length} more diff lines`) + '\n';
    await stream(io, t + '\n', { chunk: 10, ms: 5 });
    if (!io.tty) { io.out('  (not a terminal: nothing was written)\n'); return 0; }
    io.out(`  ${C.yellow('Permission gate.')} Write this to ${name}? ${C.white('[y/N]')} `);
    const a = await io.readLine({});
    if (a != null && /^y(es)?$/i.test(a.trim())) {
      try { sh.guardWrite(target); fs.write(target, prop.text); } catch (e) { io.out(`\n  ${C.red('Not written:')} ${sh.fsMessage(e)}\n\n`); return 1; }
      io.out(`\n  ${C.green('Applied.')} 1 file changed, ${plural(add, 'insertion')}(+), ${plural(del, 'deletion')}(-). ${isNew ? 'Created' : 'Updated'} ${target}\n\n`); return 0;
    }
    io.out(`\n  Left alone. Nothing was written. ${C.dim('(That is the gate working.)')}\n\n`); return 0;
  }

  async function works(io, arg) {
    const cats = ctx.CATEGORIES || []; let t = '\n';
    const cat = arg ? cats.find((k) => k.name.toLowerCase().includes(arg.toLowerCase()) || (k.slug || '').toLowerCase() === arg.toLowerCase()) : null;
    if (cat) { const ws = P.filter((p) => p.category === cat.name); t += `  ${C.white(cat.name)} (${ws.length})\n\n` + ws.map((p) => `  ${C.cyan(p.id)}  ${p.name.slice(0, 40).padEnd(40)} ${C.dim(p.status.slice(0, 26))}`).join('\n') + '\n'; }
    else { t += `  ${P.length} works on ${cats.length} shelves:\n\n` + cats.map((k) => `  ${String(P.filter((p) => p.category === k.name).length).padStart(3)}  ${k.name}`).join('\n') + `\n\n${C.dim('  /works <shelf> lists one.  /find <words> searches all of them.')}\n`; }
    if (io.tty && t.split('\n').length > io.rows - 2) await page(io, t); else io.out(t);
    io.out('\n'); return 0;
  }
  async function find(io, q) {
    if (!q) { io.out('\n  /find what? Example: /find voice agents\n\n'); return 1; }
    const hits = searchWorks(P, q, { limit: 15 });
    if (!hits.length) { io.out(`\n  No works match "${q}".\n\n`); return 1; }
    io.out('\n' + hits.map((h) => `  ${C.cyan(h.p.id)}  ${h.p.name.slice(0, 36).padEnd(36)} ${C.dim((h.why[0] || '').slice(0, 30))}`).join('\n') + `\n\n${C.dim(`  ${plural(hits.length, 'match')}${hits.length === 15 ? ' shown' : ''}. /open ${hits[0].p.id} opens the best one.`)}\n\n`); return 0;
  }
  function open(io, q) {
    if (!q) { io.out('\n  /open what? Example: /open CK-007\n\n'); return 1; }
    const p = P.find((x) => x.id.toLowerCase() === q.toLowerCase()) || os.findProject?.(q) || searchWorks(P, q, { limit: 1 })[0]?.p;
    if (!p) { io.out(`\n  No work matches "${q}".\n\n`); return 1; }
    io.out(`\n  Opening ${C.cyan(p.id)} ${p.name} in the Works Viewer.\n\n`); sh.openWork(p.id); return 0;
  }
  const HELP = () => `
  ${C.white('Just type a question.')} I search Chad's project index and answer from it.

  ${C.yellow('/works')} [shelf]   the shelves, or one shelf's works
  ${C.yellow('/find')} <words>    search the index, list the matches
  ${C.yellow('/open')} <id>       open a work in the Works Viewer
  ${C.yellow('/order')}           repo-hygiene report on this folder (real files, real maths)
  ${C.yellow('/diff')} [file]     propose one small edit, show the diff, ask before writing
  ${C.yellow('/cd')} <folder>     change folder        ${C.yellow('/ls')}   list it
  ${C.yellow('/clear')}           clear the screen     ${C.yellow('/exit')} leave

  ${C.dim('Demo build: no model attached. If an answer sounds smart, credit the index.')}

`;
  function banner(io) {
    const w = 72; const line = (s) => ' ' + C.cyan('|') + s + ' '.repeat(Math.max(0, w - stripAnsi(s).length)) + C.cyan('|');
    io.out('\n ' + C.cyan('+' + '-'.repeat(w) + '+') + '\n'
      + line(`  ${C.white('CHODE')} ${CHODE_VERSION}   chad code, the terminal coding assistant   ${C.yellow('DEMO BUILD')}`) + '\n'
      + ' ' + C.cyan('+' + '-'.repeat(w) + '+') + '\n\n'
      + `  ${C.yellow('This is a demo build with no language model attached.')}\n  Answers come from a keyword search over Chad's project index (${P.length} works).\n  The real thing is ${C.cyan('CK-007')}${(() => { const u = githubUrl(P.find((p) => p.id === 'CK-007') || {}); return u ? ': ' + u : ''; })()}\n\n`
      + `  folder: ${sh.display(sh.cwd)}\n  ${C.dim('/help for commands. Ask about the works, or try /order.')}\n\n`);
  }

  async function slash(io, line) {
    const m = /^\/(\S+)\s*(.*)$/.exec(line.trim()); const cmd = m[1].toLowerCase(); const arg = m[2].trim().replace(/^"(.*)"$/, '$1');
    switch (cmd) {
      case 'help': case '?': case 'h': io.out(HELP()); return 0;
      case 'works': case 'w': return works(io, arg);
      case 'find': case 'search': case 'f': return find(io, arg);
      case 'open': case 'o': return open(io, arg);
      case 'order': return order(io);
      case 'diff': case 'edit': return diff(io, arg);
      case 'clear': case 'cls': if (io.tty) con.clear(); return 0;
      case 'cd': { if (!arg) { io.out(`\n  ${sh.display(sh.cwd)}\n\n`); return 0; } let abs; try { abs = sh.resolve(arg); } catch { abs = null; } if (!abs || !fs.isDir(abs)) { io.out(`\n  No folder called ${arg}.\n\n`); return 1; } sh.cwd = abs; io.out(`\n  folder: ${sh.display(sh.cwd)}\n\n`); return 0; }
      case 'ls': case 'dir': { const list = fs.list(sh.cwd).filter((e) => !sh.isHidden(e)); io.out('\n' + (list.length ? list.map((e) => `  ${e.type === 'dir' ? C.blue(e.name + '\\') : e.name}`).join('\n') : '  (empty)') + '\n\n'); return 0; }
      case 'pwd': io.out(`\n  ${sh.display(sh.cwd)}\n\n`); return 0;
      case 'model': case 'models': io.out('\n  Model: none. Provider: none. Tokens used: 0. Cost: $0.00. It is very efficient.\n\n'); return 0;
      case 'import': case 'migrate': io.out('\n  The real chode imports settings from other coding assistants. The demo build has nothing to import them into.\n\n'); return 0;
      case 'conscience': case 'memory': io.out(`\n  Conscience memory (demo): I remember ${plural(sh.chodeTurns || 0, 'question')} from this session and feel fine about all of them.\n\n`); return 0;
      default: io.out(`\n  Unknown command /${cmd}. /help lists the ones that exist.\n\n`); return 1;
    }
  }

  async function session(io) {
    banner(io);
    const hist = sh.chodeHistory || (sh.chodeHistory = []); let strikes = 0;
    const complete = (before) => { if (!before.startsWith('/')) return null; const sp = before.indexOf(' '); if (sp < 0) { const list = ['/works', '/find', '/open', '/order', '/diff', '/help', '/exit', '/clear', '/cd', '/ls'].filter((x) => x.startsWith(before.toLowerCase())); return list.length ? { start: 0, list } : null; } if (/^\/(diff|cd)\s/i.test(before)) { const r = sh.complete('type ' + before.slice(sp + 1)); return r ? { start: r.start - 5 + sp + 1, list: r.list } : null; } if (/^\/open\s/i.test(before)) { const t = before.slice(sp + 1); const list = P.map((p) => p.id).filter((id) => id.toLowerCase().startsWith(t.toLowerCase())); return list.length ? { start: sp + 1, list } : null; } return null; };
    for (;;) {
      io.out(C.cyan('chode') + C.dim('> '));
      let line;
      try { line = await io.readLine({ history: hist, complete }); }
      catch (e) { if (e?.why === 'closed') throw e; con.resetInterrupt(); if (++strikes >= 2) { io.out('\n'); return 130; } io.out(C.dim('  (Ctrl+C again, or /exit, to leave)') + '\n'); continue; }
      strikes = 0;
      if (line == null) { io.out('\n'); return 0; }
      const t = line.trim(); if (!t) continue;
      if (hist[hist.length - 1] !== t) hist.push(t);
      if (/^\/?(exit|quit|q|bye)$/i.test(t)) { io.out(C.dim(`  ${plural(sh.chodeTurns || 0, 'question')} answered, 0 tokens spent. Bye.`) + '\n'); return 0; }
      try {
        if (t.startsWith('/')) await slash(io, t);
        else { sh.chodeTurns = (sh.chodeTurns || 0) + 1; await answer(io, t); }
      } catch (e) {
        if (e?.why === 'closed') throw e;
        if (!e?.interrupt) { console.error('[chode]', e); io.out(`\n  ${C.red('chode tripped:')} ${e?.message || e}\n\n`); }
        else { con.resetInterrupt(); if (con.column() !== 0) io.out('\n'); io.out(C.dim('  (interrupted)') + '\n\n'); }
      }
    }
  }

  reg('chode chode.exe', {
    raw: true, group: 'tools', where: 'C:\\Program Files\\Chode\\CHODE.EXE', when: installed,
    help: 'chode: chad code, a terminal coding assistant (CK-007). Demo build: no model, answers from the project index.',
    usage: 'CHODE                     interactive session\nCHODE "question"          one answer, then exit\nCHODE order               repo-hygiene report on the current folder\nCHODE diff [file]         propose one edit, show the diff, ask before writing\nCHODE --version',
    complete() { return ['order', 'diff', '--version', '--help']; },
    fallback(c) { c.err(`'${c.name}' is not recognized as an internal or external command,\noperable program or batch file.\n\n${C.dim('It is one of the works (CK-007), though, and it installs:')}  pip install chode`); return 9009; },
    async run(c) {
      const { io } = c; const a = c.args; const first = (a[0] || '').toLowerCase();
      if (first === '--version' || first === '-v') { c.line(`chode ${CHODE_VERSION} (Chadows demo build, no model attached)`); return 0; }
      if (first === '--help' || first === '-h' || first === '/?' || first === 'help') { sh.showHelp(c.cmd, io); c.out(C.dim('\nDemo build. There is no language model in here; answers come from a keyword\nsearch over the project index.\n')); return 0; }
      if (!a.length) { if (!io.tty) { c.err('chode: the interactive session needs a terminal. Try: chode "question"'); return 1; } return session(io); }
      if (first === 'order') return order(io);
      if (first === 'diff') return diff(io, a[1] || '');
      if (first === 'works') return works(io, a.slice(1).join(' '));
      if (first === 'find') return find(io, a.slice(1).join(' '));
      if (first === 'open') return open(io, a.slice(1).join(' '));
      const q = (first === '-p' || first === '--print' ? a.slice(1) : a).join(' ');
      return answer(io, q);
    },
  });
}
