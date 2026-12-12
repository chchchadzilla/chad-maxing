// Chad-DOS command-line parsing. Pure functions (no DOM, no fs) so devtools/tests/shell.test.mjs can run them in Node.
//
//   expandEnv(line, lookup, batchArgs?)   %VAR% / %1 / %* / %% expansion; lookup(name) -> string | undefined
//   splitChain(line)                      'a && b || c & d' -> [{ text, op }]   op joins this item to the NEXT one
//   splitPipes(text)                      'a | b'           -> ['a', 'b']
//   parseRedirects(text)                  'x > f'           -> { text, out: { path, append } | null, input: path | null }
//   tokenize(text)                        -> [{ text, quoted }]   double quotes group; a token-leading single quote groups too
//   splitHead(text)                       -> { name, rest }       command word + raw remainder (handles cd.. dir/w echo.)
//   splitSwitches(tokens)                 -> { sw: Map, args: [] } DOS /x and /x:value switches vs. plain arguments
//   wildcard(pattern)                     -> RegExp for * and ? (case-insensitive)
//   fmtNum(n)                             -> '1,234,567'
//   quoteArg(s)                           -> '"a b"' when the argument needs quotes

/** Scan helper: calls fn(i, ch) for every character that is outside double quotes; honours ^ as an escape. */
function scan(text, fn) {
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') { q = !q; continue; }
    if (q) continue;
    if (ch === '^' && i + 1 < text.length) { i++; continue; }
    const skip = fn(i, ch);
    if (typeof skip === 'number') i = skip;
  }
}

export function expandEnv(line, lookup, batch = null) {
  let out = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch !== '%') { out += ch; continue; }
    const nx = line[i + 1];
    if (nx === '%') { out += '%'; i++; continue; }
    if (batch && nx != null && /[0-9]/.test(nx)) { out += batch[Number(nx)] ?? ''; i++; continue; }
    if (batch && nx === '*') { out += batch.slice(1).join(' '); i++; continue; }
    const end = line.indexOf('%', i + 1);
    if (end > i + 1) {
      const name = line.slice(i + 1, end);
      if (/^[A-Za-z_][\w]*$/.test(name)) {
        const v = lookup(name);
        if (v !== undefined) { out += v; i = end; continue; }
        if (batch) { i = end; continue; } // undefined variables vanish inside batch files
      }
    }
    out += ch;
  }
  return out;
}

export function splitChain(line) {
  const out = []; let start = 0;
  scan(line, (i, ch) => {
    if (ch === '&') {
      const dbl = line[i + 1] === '&';
      if (i > 0 && line[i - 1] === '>') return undefined;            // 2>&1
      out.push({ text: line.slice(start, i), op: dbl ? '&&' : '&' });
      start = i + (dbl ? 2 : 1); return dbl ? i + 1 : undefined;
    }
    if (ch === '|' && line[i + 1] === '|') { out.push({ text: line.slice(start, i), op: '||' }); start = i + 2; return i + 1; }
    return undefined;
  });
  out.push({ text: line.slice(start), op: null });
  return out.map((c) => ({ text: c.text.trim(), op: c.op })).filter((c, i, a) => c.text || i < a.length - 1);
}

export function splitPipes(text) {
  const out = []; let start = 0;
  scan(text, (i, ch) => { if (ch === '|') { out.push(text.slice(start, i)); start = i + 1; } });
  out.push(text.slice(start));
  return out.map((s) => s.trim());
}

function readTarget(text, i) {
  while (i < text.length && /\s/.test(text[i])) i++;
  let path = '';
  if (text[i] === '"') { const end = text.indexOf('"', i + 1); const e = end < 0 ? text.length : end; path = text.slice(i + 1, e); i = Math.min(text.length, e + 1); }
  else { const s = i; while (i < text.length && !/[\s<>|]/.test(text[i])) i++; path = text.slice(s, i); }
  return { path, end: i };
}

export function parseRedirects(text) {
  let out = null, input = null; const cuts = [];
  scan(text, (i, ch) => {
    if (ch !== '>' && ch !== '<') return undefined;
    let from = i;
    if (ch === '>') {
      let fd = 1;
      if (i > 0 && /[12]/.test(text[i - 1]) && (i === 1 || /\s/.test(text[i - 2]))) { fd = Number(text[i - 1]); from = i - 1; }
      const append = text[i + 1] === '>';
      let j = i + (append ? 2 : 1);
      if (text[j] === '&') { j += 2; cuts.push([from, j]); return j - 1; }       // 2>&1: stderr already shares the screen
      const t = readTarget(text, j);
      if (fd === 1) out = { path: t.path, append };
      cuts.push([from, t.end]);
      return t.end - 1;
    }
    const t = readTarget(text, i + 1);
    input = t.path; cuts.push([from, t.end]);
    return t.end - 1;
  });
  let rest = '', pos = 0;
  for (const [a, b] of cuts) { rest += text.slice(pos, a); pos = b; }
  rest += text.slice(pos);
  return { text: rest.trim(), out, input };
}

export function tokenize(text) {
  const out = []; let i = 0; const n = text.length;
  while (i < n) {
    while (i < n && /\s/.test(text[i])) i++;
    if (i >= n) break;
    let tok = '', quoted = false;
    if (text[i] === "'") { // unix muscle memory: 'single quoted' only when the quote opens the token and closes before a gap
      const end = text.indexOf("'", i + 1);
      if (end > i && (end + 1 >= n || /\s/.test(text[end + 1]))) { out.push({ text: text.slice(i + 1, end), quoted: true }); i = end + 1; continue; }
    }
    while (i < n && !/\s/.test(text[i])) {
      const ch = text[i];
      if (ch === '"') {
        quoted = true; i++;
        while (i < n && text[i] !== '"') { if (text[i] === '\\' && text[i + 1] === '"') { tok += '"'; i += 2; continue; } tok += text[i++]; }
        i++;
      } else if (ch === '^' && i + 1 < n) { tok += text[i + 1]; i += 2; } else { tok += ch; i++; }
    }
    out.push({ text: tok, quoted });
  }
  return out;
}

/** Split the command word from its raw argument text. DOS glues: cd.. cd\ dir/w echo. type/? */
export function splitHead(text) {
  const s = text.replace(/^\s+/, '').replace(/^@+/, '');
  if (s.startsWith('"')) { const end = s.indexOf('"', 1); if (end > 0) return { name: s.slice(1, end), rest: s.slice(end + 1).replace(/^\s/, '') }; }
  const m = /^(\S+)(\s?)([\s\S]*)$/.exec(s);
  if (!m) return { name: '', rest: '' };
  return { name: m[1], rest: m[3] };
}

/** For a head like 'cd..' or 'dir/w' or 'echo.': -> { name: 'cd', glued: '..' } or null. */
export function unglue(head) {
  const m = /^([A-Za-z][A-Za-z-]*)([\\/.,;=+:].*)$/.exec(head);
  return m ? { name: m[1], glued: m[2] } : null;
}

const SWITCH = /^(\/(\?|-?[A-Za-z](:[^/\s]*)?|[AaOo]-?[A-Za-z][-A-Za-z]*))+$/;
export function splitSwitches(tokens) {
  const sw = new Map(); const args = [];
  for (const t of tokens) {
    if (!t.quoted && SWITCH.test(t.text)) {
      for (const part of t.text.split('/').filter(Boolean)) {
        if (/^[ao]-?[a-z][-a-z]*$/i.test(part) && part.length > 1) { sw.set(part[0].toLowerCase(), part.slice(1).toLowerCase()); continue; } // DIR /AD, /O-S
        const c = part.indexOf(':');
        const key = (c < 0 ? part : part.slice(0, c)).toLowerCase();
        sw.set(key, c < 0 ? true : part.slice(c + 1).toLowerCase());
      }
    } else args.push(t.text);
  }
  return { sw, args };
}

export function wildcard(pattern) {
  let p = String(pattern);
  if (p === '*.*' || p === '') p = '*';
  if (/^\*\.[^*?.]+$/.test(p) === false && p.endsWith('.*')) p = p.slice(0, -2) + '*'; // name.* also matches extension-less names
  const re = p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp('^' + re + '$', 'i');
}
export const hasWild = (s) => /[*?]/.test(s);

export function fmtNum(n) {
  const s = String(Math.round(Number(n) || 0));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function quoteArg(s) { return /[\s&()^=;,]/.test(s) ? `"${s}"` : s; }

/** Prompt codes: $P path, $G >, $L <, $N drive, $D date, $T time, $V version, $_ newline, $$ $, $Q =, $B |, $S space, $A &, $H backspace, $E esc. */
export function renderPrompt(tpl, v) {
  let out = '';
  const s = String(tpl ?? '$P$G');
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '$' || i + 1 >= s.length) { out += s[i]; continue; }
    const c = s[++i].toUpperCase();
    switch (c) {
      case 'P': out += v.path; break;
      case 'G': out += '>'; break;
      case 'L': out += '<'; break;
      case 'N': out += v.path.slice(0, 1); break;
      case 'D': out += v.date; break;
      case 'T': out += v.time; break;
      case 'V': out += v.version; break;
      case '_': out += '\n'; break;
      case '$': out += '$'; break;
      case 'Q': out += '='; break;
      case 'B': out += '|'; break;
      case 'S': out += ' '; break;
      case 'A': out += '&'; break;
      case 'H': out = out.slice(0, -1); break;
      case 'E': out += '\x1b'; break;
      default: out += '';
    }
  }
  return out;
}

/** Longest common prefix (case-insensitive) of a list of strings; returns it in the casing of the first. */
/**
 * Word-wraps text to `width` columns. A continuation line is indented to where the text of its line started
 * (after "  /W   " or "NAME      "), so wrapped help still reads as a table.
 */
export function hangWrap(text, width = 79) {
  return String(text).split('\n').map((line) => {
    if (line.length <= width) return line;
    const m = /^(\s*(?:\S+(?: \S+)*?\s{2,})?)/.exec(line); let ind = m ? m[1].length : 0; if (ind > width / 2) ind = /^\s*/.exec(line)[0].length;
    const pad = ' '.repeat(ind); const out = []; let cur = line;
    while (cur.length > width) { let cut = cur.lastIndexOf(' ', width); if (cut <= ind) cut = width; out.push(cur.slice(0, cut).replace(/\s+$/, '')); cur = pad + cur.slice(cut).replace(/^\s+/, ''); }
    out.push(cur); return out.join('\n');
  }).join('\n');
}

export function commonPrefix(list) {
  if (!list.length) return '';
  let p = list[0];
  for (const s of list) { let i = 0; while (i < p.length && i < s.length && p[i].toLowerCase() === s[i].toLowerCase()) i++; p = p.slice(0, i); }
  return p;
}
