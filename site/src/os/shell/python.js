// Chadows Python — a small, real Python interpreter (tokenizer → parser → async tree-walking evaluator).
// No eval, no Function. Pure: it talks to the world only through the `host` object, so it runs in Node for tests.
//
//   const py = new Interp({
//     write(text),                       stdout
//     readLine(prompt) → Promise<string|null>,   input()
//     tick() → Promise,                  called every few ms of work; throw to interrupt (Ctrl+C)
//     sleep(seconds) → Promise,          time.sleep
//     readFile(path) → string (throws), writeFile(path, text, append), listDir(path), exists(path), cwd() → string
//     modules: { name: (interp) => PyModule }    host modules (chad, …)
//     argv: [...]
//   });
//   await py.run(source, { file: 'fizz.py' })            → throws PyErr (formatTraceback(err) for the text)
//   await py.runRepl(source)                             → like run(), but bare expressions echo their repr
//   needsMore(source) → boolean                          REPL: is this input incomplete (open bracket, block header…)?
//   checkInput(source) → { more, error }                 same, plus the SyntaxError when more typing cannot fix it
//
// Supported: int (arbitrary precision), float, str, bool, None, list, tuple, dict, set, range, slices, f-strings,
// % and .format formatting, comprehensions, lambda, def (defaults, *args, **kwargs, closures, global/nonlocal),
// if/elif/else, while/for (+ else, break, continue), try/except/else/finally, raise, assert, del, with open(…),
// small classes (single inheritance, __init__/__str__/__repr__/__eq__/__len__), import of the bundled modules.
// Not supported (clear SyntaxErrors): yield / async / decorators / match / custom exception classes.

export class PyErr extends Error {
  constructor(type, msg, extra = {}) { super(`${type}: ${msg}`); this.pyType = type; this.pyMsg = msg; this.trace = null; Object.assign(this, extra); }
}
const err = (type, msg, extra) => new PyErr(type, msg, extra);

// ---------------------------------------------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------------------------------------------
export class PyTuple { constructor(items) { this.items = items; } }
export class PyRange {
  constructor(start, stop, step) { this.start = start; this.stop = stop; this.step = step; }
  get length() { const { start, stop, step } = this; const n = step > 0 ? Math.ceil((stop - start) / step) : Math.ceil((start - stop) / -step); return Math.max(0, n); }
  *[Symbol.iterator]() { const { start, stop, step } = this; if (step > 0) for (let i = start; i < stop; i += step) yield BigInt(i); else for (let i = start; i > stop; i += step) yield BigInt(i); }
}
export class PyDict {
  constructor() { this.map = new Map(); }
  get(k) { const e = this.map.get(hashKey(k)); return e ? e[1] : undefined; }
  set(k, v) { const hk = hashKey(k); const e = this.map.get(hk); if (e) e[1] = v; else this.map.set(hk, [k, v]); }
  has(k) { return this.map.has(hashKey(k)); }
  delete(k) { return this.map.delete(hashKey(k)); }
  get size() { return this.map.size; }
  keys() { return [...this.map.values()].map((e) => e[0]); }
  values() { return [...this.map.values()].map((e) => e[1]); }
  items() { return [...this.map.values()].map((e) => new PyTuple([e[0], e[1]])); }
}
export class PySet {
  constructor(items = []) { this.map = new Map(); for (const v of items) this.add(v); }
  add(v) { this.map.set(hashKey(v), v); }
  has(v) { return this.map.has(hashKey(v)); }
  delete(v) { return this.map.delete(hashKey(v)); }
  get size() { return this.map.size; }
  values() { return [...this.map.values()]; }
}
export class PyIter { constructor(it, name) { this.it = it[Symbol.iterator] ? it[Symbol.iterator]() : it; this.name = name; } [Symbol.iterator]() { return this.it; } }
export class PyFunc { constructor(name, params, body, closure, isLambda) { this.name = name; this.params = params; this.body = body; this.closure = closure; this.isLambda = isLambda; this.doc = null; this.owner = null; } }
export class PyBuiltin { constructor(name, fn, doc) { this.name = name; this.fn = fn; this.doc = doc || null; } }
export class PyType { constructor(name, make, check, doc) { this.name = name; this.fn = make; this.check = check; this.doc = doc || null; } }
export class PyModule { constructor(name, attrs, doc) { this.name = name; this.attrs = attrs; this.doc = doc || null; } }
export class PyClass { constructor(name, base, attrs) { this.name = name; this.base = base; this.attrs = attrs; } find(n) { for (let c = this; c; c = c.base) if (c.attrs.has(n)) return c.attrs.get(n); return undefined; } }
export class PyInstance { constructor(cls) { this.cls = cls; this.attrs = new Map(); } }
export class PyMethod { constructor(self, fn) { this.self = self; this.fn = fn; } }
export class PyExcClass { constructor(name, base) { this.name = name; this.base = base; } isSub(other) { for (let c = this; c; c = c.base) if (c === other) return true; return false; } }
export class PyExc { constructor(cls, args) { this.cls = cls; this.args = args; } }
class PyFile { constructor(path, mode, text) { this.path = path; this.mode = mode; this.text = text; this.pos = 0; this.closed = false; this.buf = ''; } }
class PySlice { constructor(a, b, c) { this.a = a; this.b = b; this.c = c; } }

const EXC = {};
function defExc(name, base) { EXC[name] = new PyExcClass(name, base ? EXC[base] : null); }
[['BaseException'], ['Exception', 'BaseException'], ['ArithmeticError', 'Exception'], ['ZeroDivisionError', 'ArithmeticError'], ['OverflowError', 'ArithmeticError'],
  ['LookupError', 'Exception'], ['IndexError', 'LookupError'], ['KeyError', 'LookupError'], ['ValueError', 'Exception'], ['TypeError', 'Exception'],
  ['NameError', 'Exception'], ['UnboundLocalError', 'NameError'], ['AttributeError', 'Exception'], ['RuntimeError', 'Exception'], ['RecursionError', 'RuntimeError'],
  ['NotImplementedError', 'RuntimeError'], ['StopIteration', 'Exception'], ['AssertionError', 'Exception'], ['ImportError', 'Exception'], ['ModuleNotFoundError', 'ImportError'],
  ['OSError', 'Exception'], ['FileNotFoundError', 'OSError'], ['PermissionError', 'OSError'], ['IsADirectoryError', 'OSError'], ['EOFError', 'Exception'],
  ['MemoryError', 'Exception'], ['SyntaxError', 'Exception'], ['IndentationError', 'SyntaxError'], ['SystemError', 'Exception'], ['KeyboardInterrupt', 'BaseException'], ['SystemExit', 'BaseException'],
].forEach(([n, b]) => defExc(n, b));

const isNumLike = (v) => typeof v === 'bigint' || typeof v === 'number' || typeof v === 'boolean';
const num = (v) => (typeof v === 'boolean' ? (v ? 1n : 0n) : v);

export function typeName(v) {
  switch (typeof v) {
    case 'bigint': return 'int'; case 'number': return 'float'; case 'string': return 'str'; case 'boolean': return 'bool';
    default:
      if (v === null || v === undefined) return 'NoneType';
      if (Array.isArray(v)) return 'list';
      if (v instanceof PyTuple) return 'tuple'; if (v instanceof PyDict) return 'dict'; if (v instanceof PySet) return 'set';
      if (v instanceof PyRange) return 'range'; if (v instanceof PyFunc) return 'function'; if (v instanceof PyBuiltin) return 'builtin_function_or_method';
      if (v instanceof PyType || v instanceof PyClass || v instanceof PyExcClass) return 'type'; if (v instanceof PyModule) return 'module';
      if (v instanceof PyInstance) return v.cls.name; if (v instanceof PyMethod) return 'method'; if (v instanceof PyExc) return v.cls.name;
      if (v instanceof PyIter) return v.name; if (v instanceof PyFile) return 'TextIOWrapper'; if (v instanceof PySlice) return 'slice';
      return 'object';
  }
}

let idSeq = 0x2a40; const ids = new WeakMap();
const idOf = (o) => { if (!ids.has(o)) ids.set(o, (idSeq += 0x40)); return ids.get(o); };

export function hashKey(v) {
  switch (typeof v) {
    case 'string': return 's' + v;
    case 'bigint': return 'n' + v;
    case 'number': return Number.isInteger(v) ? 'n' + v : 'f' + v;
    case 'boolean': return 'n' + (v ? 1 : 0);
    default:
      if (v === null || v === undefined) return 'N';
      if (v instanceof PyTuple) return 't(' + v.items.map(hashKey).join(',') + ')';
      if (Array.isArray(v) || v instanceof PyDict || v instanceof PySet) throw err('TypeError', `unhashable type: '${typeName(v)}'`);
      return 'o' + idOf(v);
  }
}

export function floatRepr(x) {
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x > 0 ? 'inf' : '-inf';
  if (Object.is(x, -0)) return '-0.0';
  const a = Math.abs(x);
  if (a !== 0 && (a >= 1e16 || a < 1e-4)) {
    let s = x.toExponential(); // shortest round-trip mantissa
    s = s.replace(/e([+-])(\d)$/, 'e$10$2');
    return s;
  }
  const s = String(x);
  return /[.e]/.test(s) ? s : s + '.0';
}

export function strRepr(s) {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = q;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === q) out += '\\' + ch; else if (ch === '\\') out += '\\\\'; else if (ch === '\n') out += '\\n'; else if (ch === '\r') out += '\\r'; else if (ch === '\t') out += '\\t';
    else if (c < 32 || c === 127) out += '\\x' + c.toString(16).padStart(2, '0'); else out += ch;
  }
  return out + q;
}

export function pyRepr(v, seen = []) {
  switch (typeof v) {
    case 'bigint': return v.toString(); case 'number': return floatRepr(v); case 'string': return strRepr(v); case 'boolean': return v ? 'True' : 'False';
    default: break;
  }
  if (v === null || v === undefined) return 'None';
  if (seen.includes(v)) return Array.isArray(v) ? '[...]' : '{...}';
  const sub = (x) => pyRepr(x, [...seen, v]);
  if (Array.isArray(v)) return '[' + v.map(sub).join(', ') + ']';
  if (v instanceof PyTuple) return '(' + v.items.map(sub).join(', ') + (v.items.length === 1 ? ',' : '') + ')';
  if (v instanceof PyDict) return '{' + [...v.map.values()].map(([k, x]) => sub(k) + ': ' + sub(x)).join(', ') + '}';
  if (v instanceof PySet) return v.size ? '{' + v.values().map(sub).join(', ') + '}' : 'set()';
  if (v instanceof PyRange) return v.step === 1 ? `range(${v.start}, ${v.stop})` : `range(${v.start}, ${v.stop}, ${v.step})`;
  if (v instanceof PyFunc) return v.isLambda ? `<function <lambda> at 0x${idOf(v).toString(16).padStart(8, '0')}>` : `<function ${v.name} at 0x${idOf(v).toString(16).padStart(8, '0')}>`;
  if (v instanceof PyBuiltin) return `<built-in function ${v.name}>`;
  if (v instanceof PyType || v instanceof PyExcClass) return `<class '${v.name}'>`;
  if (v instanceof PyClass) return `<class '__main__.${v.name}'>`;
  if (v instanceof PyModule) return `<module '${v.name}' (built-in)>`;
  if (v instanceof PyInstance) return `<__main__.${v.cls.name} object at 0x${idOf(v).toString(16).padStart(8, '0')}>`;
  if (v instanceof PyMethod) return `<bound method ${v.fn.name}>`;
  if (v instanceof PyExc) return `${v.cls.name}(${v.args.map(sub).join(', ')})`;
  if (v instanceof PyIter) return `<${v.name} object at 0x${idOf(v).toString(16).padStart(8, '0')}>`;
  if (v instanceof PyFile) return `<_io.TextIOWrapper name=${strRepr(v.path)} mode=${strRepr(v.mode)} encoding='cp437'>`;
  if (v instanceof PySlice) return `slice(${sub(v.a)}, ${sub(v.b)}, ${sub(v.c)})`;
  return '<object>';
}
export function pyStr(v) {
  if (typeof v === 'string') return v;
  if (v instanceof PyExc) return v.args.length === 1 ? pyStr(v.args[0]) : v.args.length ? pyRepr(new PyTuple(v.args)) : '';
  return pyRepr(v);
}

export function truthy(v) {
  switch (typeof v) {
    case 'boolean': return v; case 'bigint': return v !== 0n; case 'number': return v !== 0; case 'string': return v.length > 0;
    default:
      if (v === null || v === undefined) return false;
      if (Array.isArray(v)) return v.length > 0;
      if (v instanceof PyTuple) return v.items.length > 0;
      if (v instanceof PyDict || v instanceof PySet) return v.size > 0;
      if (v instanceof PyRange) return v.length > 0;
      return true;
  }
}

export function pyEq(a, b) {
  if (a === b) return true;
  if (isNumLike(a) && isNumLike(b)) { const x = num(a), y = num(b); return x == y; } // eslint-disable-line eqeqeq
  if (typeof a === 'string' || typeof b === 'string') return false;
  if (a === null || b === null || a === undefined || b === undefined) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
  if (a instanceof PyTuple && b instanceof PyTuple) return a.items.length === b.items.length && a.items.every((x, i) => pyEq(x, b.items[i]));
  if (a instanceof PyDict && b instanceof PyDict) { if (a.size !== b.size) return false; for (const [hk, [, v]] of a.map) { const e = b.map.get(hk); if (!e || !pyEq(v, e[1])) return false; } return true; }
  if (a instanceof PySet && b instanceof PySet) { if (a.size !== b.size) return false; for (const hk of a.map.keys()) if (!b.map.has(hk)) return false; return true; }
  if (a instanceof PyRange && b instanceof PyRange) return pyEq([...a], [...b]);
  return false;
}

function cmpErr(op, a, b) { return err('TypeError', `'${op}' not supported between instances of '${typeName(a)}' and '${typeName(b)}'`); }
/** -1 / 0 / 1 ordering for sortable values; throws TypeError (with `op` in the message) otherwise. */
export function pyCmp(a, b, op = '<') {
  if (isNumLike(a) && isNumLike(b)) { const x = num(a), y = num(b); return x < y ? -1 : x > y ? 1 : 0; }
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  const seq = (v) => (Array.isArray(v) ? v : v instanceof PyTuple ? v.items : null);
  const sa = seq(a), sb = seq(b);
  if (sa && sb && Array.isArray(a) === Array.isArray(b)) {
    for (let i = 0; i < Math.min(sa.length, sb.length); i++) { if (!pyEq(sa[i], sb[i])) return pyCmp(sa[i], sb[i], op); }
    return sa.length - sb.length < 0 ? -1 : sa.length > sb.length ? 1 : 0;
  }
  throw cmpErr(op, a, b);
}

/** Any iterable → a JS iterable (arrays are returned as-is: do not mutate). */
export function iter(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return [...v];
  if (v instanceof PyTuple) return v.items;
  if (v instanceof PyRange || v instanceof PyIter) return v;
  if (v instanceof PyDict) return v.keys();
  if (v instanceof PySet) return v.values();
  if (v instanceof PyFile) return fileLines(v);
  throw err('TypeError', `'${typeName(v)}' object is not iterable`);
}
function fileLines(f) { const rest = f.text.slice(f.pos); f.pos = f.text.length; const out = rest.split(/(?<=\n)/); if (out.length && out[out.length - 1] === '') out.pop(); return out; }

export function toPy(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isInteger(v) ? BigInt(v) : v;
  if (typeof v === 'string' || typeof v === 'boolean' || typeof v === 'bigint') return v;
  if (Array.isArray(v)) return v.map(toPy);
  if (typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) { const d = new PyDict(); for (const [k, x] of Object.entries(v)) d.set(k, toPy(x)); return d; }
  return v;
}
export function toJs(v) {
  if (typeof v === 'bigint') return Number(v);
  if (Array.isArray(v)) return v.map(toJs);
  if (v instanceof PyTuple) return v.items.map(toJs);
  if (v instanceof PyDict) { const o = {}; for (const [k, x] of v.map.values()) o[pyStr(k)] = toJs(x); return o; }
  if (v instanceof PySet) return v.values().map(toJs);
  return v ?? null;
}

// ---------------------------------------------------------------------------------------------------------------
// Tokenizer
// ---------------------------------------------------------------------------------------------------------------
const KEYWORDS = new Set(['False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except',
  'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield']);
const OPS = ['**=', '//=', '>>=', '<<=', '...', '!=', '==', '<=', '>=', '->', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '//', '<<', '>>', ':=',
  '+', '-', '*', '/', '%', '<', '>', '=', '(', ')', '[', ']', '{', '}', ':', ',', '.', ';', '@', '&', '|', '^', '~'];
const ESC = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', 0: '\0', a: '\x07', b: '\b', f: '\f', v: '\v' };

function synErr(msg, file, line, col, src, extra = {}) {
  const text = (src.split('\n')[line - 1] ?? '').replace(/\r$/, '');
  return err(extra.indent ? 'IndentationError' : 'SyntaxError', msg, { syntax: { file, line, col, text }, ...extra });
}

function unescape(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '\\' || i + 1 >= s.length) { out += s[i]; continue; }
    const c = s[++i];
    if (c === '\n') continue;
    if (c === 'x' && /^[0-9a-fA-F]{2}/.test(s.slice(i + 1))) { out += String.fromCharCode(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; continue; }
    if (c === 'u' && /^[0-9a-fA-F]{4}/.test(s.slice(i + 1))) { out += String.fromCharCode(parseInt(s.slice(i + 1, i + 5), 16)); i += 4; continue; }
    out += c in ESC ? ESC[c] : '\\' + c;
  }
  return out;
}

export function tokenize(src, file = '<stdin>') {
  const toks = []; const indents = [0]; const n = src.length;
  let i = 0, line = 1, lineStart = 0, depth = 0, atStart = true; const opens = [];
  const push = (type, value, extra) => toks.push({ type, value, line, col: i - lineStart, ...extra });
  const fail = (msg, extra) => { throw synErr(msg, file, line, i - lineStart, src, extra); };
  while (i < n) {
    if (atStart && depth === 0) {
      let col = 0, j = i;
      while (j < n && (src[j] === ' ' || src[j] === '\t')) { col += src[j] === '\t' ? 8 - (col % 8) : 1; j++; }
      if (j >= n) { i = j; break; }
      if (src[j] === '\n' || src[j] === '#' || src[j] === '\r') { while (j < n && src[j] !== '\n') j++; if (j < n) { j++; line++; lineStart = j; } i = j; continue; }
      i = j;
      if (col > indents[indents.length - 1]) { indents.push(col); push('INDENT'); }
      else { while (col < indents[indents.length - 1]) { indents.pop(); push('DEDENT'); } if (col !== indents[indents.length - 1]) fail('unindent does not match any outer indentation level', { indent: true }); }
      atStart = false;
    }
    const ch = src[i];
    if (ch === '\n') { if (depth === 0) { push('NEWLINE'); atStart = true; } i++; line++; lineStart = i; continue; }
    if (ch === '\r' || ch === ' ' || ch === '\t') { i++; continue; }
    if (ch === '#') { while (i < n && src[i] !== '\n') i++; continue; }
    if (ch === '\\' && (src[i + 1] === '\n' || (src[i + 1] === '\r' && src[i + 2] === '\n'))) { i += src[i + 1] === '\r' ? 3 : 2; line++; lineStart = i; continue; }
    // strings
    const sm = /^([rRbBfFuU]{0,2})('''|"""|'|")/.exec(src.slice(i, i + 5));
    if (sm && (sm[1] === '' || /^(r|u|b|f|rf|fr|br|rb)$/i.test(sm[1]))) {
      const prefix = sm[1].toLowerCase(), q = sm[2]; const startLine = line, startCol = i - lineStart;
      let j = i + sm[0].length, body = '';
      for (;;) {
        if (j >= n) { if (q.length === 3) throw synErr('unterminated triple-quoted string literal', file, startLine, startCol, src, { incomplete: true }); throw synErr(`unterminated string literal (detected at line ${startLine})`, file, startLine, startCol, src); }
        if (src.startsWith(q, j)) { j += q.length; break; }
        if (src[j] === '\\' && j + 1 < n) { body += src[j] + src[j + 1]; if (src[j + 1] === '\n') { line++; lineStart = j + 2; } j += 2; continue; }
        if (src[j] === '\n') { if (q.length === 1) throw synErr(`unterminated string literal (detected at line ${startLine})`, file, startLine, startCol, src); line++; lineStart = j + 1; }
        body += src[j++];
      }
      const raw = prefix.includes('r');
      toks.push({ type: 'STRING', value: raw || prefix.includes('f') ? body : unescape(body), line: startLine, col: startCol, f: prefix.includes('f'), raw });
      i = j; continue;
    }
    // numbers
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      const m = /^(0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:[0-9][0-9_]*)?\.?[0-9_]*(?:[eE][+-]?[0-9]+)?)(j)?/.exec(src.slice(i));
      const text = m[1].replace(/_/g, '');
      if (m[2]) fail('complex numbers are not supported in this build');
      if (/^0[xXbBoO]/.test(text)) push('NUMBER', BigInt(text.toLowerCase()));
      else if (/[.eE]/.test(text)) push('NUMBER', Number(text));
      else { if (/^0[0-9]/.test(text) && !/^0+$/.test(text)) fail('leading zeros in decimal integer literals are not permitted; use an 0o prefix for octal integers'); push('NUMBER', BigInt(text)); }
      i += m[1].length;
      if (/[A-Za-z_]/.test(src[i] || '')) fail('invalid decimal literal');
      continue;
    }
    // names
    const nm = /^[A-Za-z_\u00a0-\uffff][\w\u00a0-\uffff]*/.exec(src.slice(i, i + 80));
    if (nm) { push(KEYWORDS.has(nm[0]) ? 'KW' : 'NAME', nm[0]); i += nm[0].length; continue; }
    // operators
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) { if (ch === '?' || ch === '$' || ch === '!') fail('invalid syntax'); fail(`invalid character '${ch}' (U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')})`); }
    if ('([{'.includes(op)) { depth++; opens.push({ op, line, col: i - lineStart }); }
    else if (')]}'.includes(op)) {
      const o = opens.pop();
      if (!o) fail(`unmatched '${op}'`);
      if ('([{'.indexOf(o.op) !== ')]}'.indexOf(op)) fail(`closing parenthesis '${op}' does not match opening parenthesis '${o.op}'`);
      depth--;
    }
    push('OP', op); i += op.length;
  }
  if (depth > 0) { const o = opens[opens.length - 1]; throw synErr(`'${o.op}' was never closed`, file, o.line, o.col, src, { incomplete: true }); }
  if (toks.length && toks[toks.length - 1].type !== 'NEWLINE') push('NEWLINE');
  while (indents.length > 1) { indents.pop(); push('DEDENT'); }
  push('EOF');
  return toks;
}

// ---------------------------------------------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------------------------------------------
const AUG = new Set(['+=', '-=', '*=', '/=', '//=', '%=', '**=', '&=', '|=', '^=', '>>=', '<<=']);
const CMP = new Set(['<', '>', '==', '!=', '<=', '>=']);

class Parser {
  constructor(src, file) { this.src = src; this.file = file; this.toks = tokenize(src, file); this.p = 0; }
  get t() { return this.toks[this.p]; }
  fail(msg, tok = this.t, extra) { throw synErr(msg, this.file, tok.line, tok.col, this.src, extra); }
  is(type, value) { const t = this.t; return t.type === type && (value === undefined || t.value === value); }
  op(v) { return this.t.type === 'OP' && this.t.value === v; }
  kw(v) { return this.t.type === 'KW' && this.t.value === v; }
  eat(type, value) { if (this.is(type, value)) return this.toks[this.p++]; return null; }
  eatOp(v) { return this.eat('OP', v); }
  eatKw(v) { return this.eat('KW', v); }
  need(type, value, what) {
    const t = this.eat(type, value); if (t) return t;
    if (this.t.type === 'EOF' || (this.t.type === 'NEWLINE' && this.toks[this.p + 1]?.type === 'EOF' && type !== 'NEWLINE')) this.fail(what || `expected '${value ?? type}'`, this.t, { incomplete: this.t.type === 'EOF' });
    this.fail(what || (this.t.type === 'NEWLINE' ? 'invalid syntax' : value ? `expected '${value}'` : 'invalid syntax'));
    return null;
  }

  module() { const body = []; while (!this.is('EOF')) { if (this.eat('NEWLINE')) continue; body.push(...this.statement()); } return { t: 'Module', body }; }

  block() {
    this.need('OP', ':', "expected ':'");
    if (this.eat('NEWLINE')) {
      if (!this.eat('INDENT')) this.fail('expected an indented block', this.t, { indent: true, incomplete: this.is('EOF') });
      const body = [];
      while (!this.is('DEDENT') && !this.is('EOF')) { if (this.eat('NEWLINE')) continue; body.push(...this.statement()); }
      this.eat('DEDENT');
      return body;
    }
    return this.simpleLine();
  }

  statement() {
    const t = this.t;
    if (t.type === 'INDENT') this.fail('unexpected indent', t, { indent: true });
    if (t.type === 'KW') {
      switch (t.value) {
        case 'if': return [this.ifStmt()];
        case 'while': { this.p++; const test = this.expr(); const body = this.block(); const orelse = this.eatKw('else') ? this.block() : null; return [{ t: 'While', test, body, orelse, line: t.line }]; }
        case 'for': { this.p++; const target = this.targetList(); this.need('KW', 'in', "expected 'in'"); const it = this.exprList(); const body = this.block(); const orelse = this.eatKw('else') ? this.block() : null; return [{ t: 'For', target, iter: it, body, orelse, line: t.line }]; }
        case 'def': return [this.defStmt()];
        case 'class': return [this.classStmt()];
        case 'try': return [this.tryStmt()];
        case 'with': return [this.withStmt()];
        case 'async': case 'await': this.fail('async is not supported in this build (the 486 does one thing at a time)'); break;
        default: break;
      }
    }
    if (t.type === 'OP' && t.value === '@') this.fail('decorators are not supported in this build');
    if (t.type === 'NAME' && t.value === 'match' && this.toks[this.p + 1]?.type !== 'OP') this.fail('match statements are not supported in this build');
    return this.simpleLine();
  }

  simpleLine() {
    const out = [this.small()];
    while (this.eatOp(';')) { if (this.is('NEWLINE') || this.is('EOF')) break; out.push(this.small()); }
    if (!this.eat('NEWLINE') && !this.is('EOF')) this.fail(this.t.type === 'STRING' || this.t.type === 'NAME' || this.t.type === 'NUMBER' ? 'invalid syntax. Perhaps you forgot a comma?' : 'invalid syntax');
    return out;
  }

  small() {
    const t = this.t; const line = t.line;
    if (t.type === 'KW') {
      switch (t.value) {
        case 'pass': this.p++; return { t: 'Pass', line };
        case 'break': this.p++; return { t: 'Break', line };
        case 'continue': this.p++; return { t: 'Continue', line };
        case 'return': { this.p++; const value = this.is('NEWLINE') || this.op(';') || this.is('EOF') ? null : this.exprList(); return { t: 'Return', value, line }; }
        case 'global': case 'nonlocal': { this.p++; const names = [this.need('NAME').value]; while (this.eatOp(',')) names.push(this.need('NAME').value); return { t: t.value === 'global' ? 'Global' : 'Nonlocal', names, line }; }
        case 'del': { this.p++; const targets = [this.primary()]; while (this.eatOp(',')) targets.push(this.primary()); return { t: 'Del', targets, line }; }
        case 'assert': { this.p++; const test = this.expr(); const msg = this.eatOp(',') ? this.expr() : null; return { t: 'Assert', test, msg, line }; }
        case 'raise': { this.p++; let exc = null; if (!this.is('NEWLINE') && !this.is('EOF') && !this.op(';')) { exc = this.expr(); if (this.eatKw('from')) this.expr(); } return { t: 'Raise', exc, line }; }
        case 'import': {
          this.p++; const names = [];
          do { let name = this.need('NAME').value; while (this.eatOp('.')) name += '.' + this.need('NAME').value; const as = this.eatKw('as') ? this.need('NAME').value : null; names.push({ name, as }); } while (this.eatOp(','));
          return { t: 'Import', names, line };
        }
        case 'from': {
          this.p++; let mod = this.need('NAME').value; while (this.eatOp('.')) mod += '.' + this.need('NAME').value;
          this.need('KW', 'import', "expected 'import'");
          if (this.eatOp('*')) return { t: 'ImportFrom', mod, names: null, line };
          const paren = this.eatOp('('); const names = [];
          do { if (paren && this.op(')')) break; const name = this.need('NAME').value; const as = this.eatKw('as') ? this.need('NAME').value : null; names.push({ name, as }); } while (this.eatOp(','));
          if (paren) this.need('OP', ')');
          return { t: 'ImportFrom', mod, names, line };
        }
        case 'yield': this.fail("'yield' is not supported in this build (no generators on a 486)"); break;
        case 'elif': case 'else': case 'except': case 'finally': this.fail('invalid syntax'); break;
        default: break;
      }
    }
    const first = this.exprList(true);
    if (this.op('=')) {
      const targets = [first]; let value = null;
      while (this.eatOp('=')) { value = this.exprList(true); if (this.op('=')) targets.push(value); }
      for (const tg of targets) this.checkTarget(tg);
      return { t: 'Assign', targets, value, line };
    }
    if (this.t.type === 'OP' && AUG.has(this.t.value)) {
      const op = this.toks[this.p++].value.slice(0, -1);
      if (!['Name', 'Sub', 'Attr'].includes(first.t)) this.fail(`'${first.t === 'Tuple' ? 'tuple' : 'expression'}' is an illegal expression for augmented assignment`, t);
      return { t: 'AugAssign', target: first, op, value: this.exprList(), line };
    }
    if (this.op(':') && first.t === 'Name') { // annotation: x: int = 3
      this.p++; this.expr();
      if (this.eatOp('=')) return { t: 'Assign', targets: [first], value: this.exprList(), line };
      return { t: 'Pass', line };
    }
    return { t: 'Expr', value: first, line };
  }

  checkTarget(n) {
    if (n.t === 'Name' || n.t === 'Sub' || n.t === 'Attr') return;
    if (n.t === 'Tuple' || n.t === 'List') { n.items.forEach((x) => this.checkTarget(x.t === 'Star' ? x.value : x)); return; }
    const what = n.t === 'Const' ? 'literal' : n.t === 'Call' ? 'function call' : n.t === 'BinOp' || n.t === 'Compare' ? 'expression' : 'expression';
    const tok = { line: n.line ?? this.t.line, col: 0 };
    throw synErr(`cannot assign to ${what} here. Maybe you meant '==' instead of '='?`, this.file, tok.line, tok.col, this.src);
  }

  ifStmt() {
    const line = this.t.line; this.p++;
    const test = this.expr(); const body = this.block(); let orelse = null;
    if (this.kw('elif')) orelse = [this.ifStmt()]; else if (this.eatKw('else')) orelse = this.block();
    return { t: 'If', test, body, orelse, line };
  }

  params(end) {
    const out = []; let seenStar = false;
    while (!this.op(end)) {
      if (this.eatOp('**')) { out.push({ name: this.need('NAME').value, kind: 'dstar' }); }
      else if (this.eatOp('*')) { if (this.is('NAME')) out.push({ name: this.need('NAME').value, kind: 'star' }); seenStar = true; }
      else if (this.eatOp('/')) { /* positional-only marker: ignored */ }
      else {
        const name = this.need('NAME', undefined, 'invalid syntax').value;
        if (end === ')' && this.eatOp(':')) this.expr();
        const def = this.eatOp('=') ? this.expr() : null;
        out.push({ name, kind: seenStar ? 'kw' : 'pos', default: def });
      }
      if (!this.eatOp(',')) break;
    }
    return out;
  }

  defStmt() {
    const line = this.t.line; this.p++;
    const name = this.need('NAME', undefined, 'invalid syntax').value;
    this.need('OP', '(', "expected '('");
    const params = this.params(')');
    this.need('OP', ')', "expected ')'");
    if (this.eatOp('->')) this.expr();
    const body = this.block();
    return { t: 'Def', name, params, body, line, doc: body[0]?.t === 'Expr' && body[0].value.t === 'Const' && typeof body[0].value.value === 'string' ? body[0].value.value : null };
  }

  classStmt() {
    const line = this.t.line; this.p++;
    const name = this.need('NAME').value; let base = null;
    if (this.eatOp('(')) { if (!this.op(')')) base = this.expr(); this.need('OP', ')'); }
    return { t: 'Class', name, base, body: this.block(), line };
  }

  tryStmt() {
    const line = this.t.line; this.p++;
    const body = this.block(); const handlers = []; let orelse = null, fin = null;
    while (this.kw('except')) {
      const hl = this.t.line; this.p++;
      let type = null, name = null;
      if (!this.op(':')) { type = this.expr(); if (this.eatKw('as')) name = this.need('NAME').value; }
      handlers.push({ type, name, body: this.block(), line: hl });
    }
    if (handlers.length && this.eatKw('else')) orelse = this.block();
    if (this.eatKw('finally')) fin = this.block();
    if (!handlers.length && !fin) this.fail("expected 'except' or 'finally' block", this.t, { incomplete: this.is('EOF') });
    return { t: 'Try', body, handlers, orelse, fin, line };
  }

  withStmt() {
    const line = this.t.line; this.p++;
    const items = [];
    do { const ctx = this.expr(); const as = this.eatKw('as') ? this.primary() : null; items.push({ ctx, as }); } while (this.eatOp(','));
    return { t: 'With', items, body: this.block(), line };
  }

  // --- expressions -----------------------------------------------------------------------------------------
  /** a, b, c → Tuple (no parens). star=true allows *x items. */
  exprList(star = false) {
    const line = this.t.line;
    const first = star && this.op('*') ? this.starred() : this.expr();
    if (!this.op(',')) return first;
    const items = [first];
    while (this.eatOp(',')) { if (this.endOfList()) break; items.push(star && this.op('*') ? this.starred() : this.expr()); }
    return { t: 'Tuple', items, line };
  }
  endOfList() { const t = this.t; return t.type === 'NEWLINE' || t.type === 'EOF' || (t.type === 'OP' && (t.value === '=' || t.value === ')' || t.value === ']' || t.value === '}' || t.value === ':' || t.value === ';' || AUG.has(t.value))) || (t.type === 'KW' && t.value === 'in'); }
  starred() { const line = this.t.line; this.p++; return { t: 'Star', value: this.bitor(), line }; }

  /** for-loop / comprehension targets: names, subscripts, attributes, (nested) tuples — never consumes `in`. */
  targetList() {
    const line = this.t.line; const one = () => (this.op('*') ? (this.p++, { t: 'Star', value: this.primary(), line }) : this.primary());
    const first = one();
    if (!this.op(',')) { this.checkTarget(first.t === 'Star' ? first.value : first); return first; }
    const items = [first];
    while (this.eatOp(',')) { if (this.kw('in')) break; items.push(one()); }
    const tup = { t: 'Tuple', items, line }; this.checkTarget(tup); return tup;
  }

  expr() {
    if (this.kw('lambda')) {
      const line = this.t.line; this.p++;
      const params = this.params(':'); this.need('OP', ':', "expected ':'");
      return { t: 'Lambda', params, body: this.expr(), line };
    }
    const line = this.t.line;
    const body = this.orTest();
    if (this.eatKw('if')) { const test = this.orTest(); this.need('KW', 'else', "expected 'else' after 'if' expression"); return { t: 'IfExp', test, body, orelse: this.expr(), line }; }
    if (this.op(':=')) this.fail("the walrus operator ':=' is not supported in this build");
    return body;
  }
  orTest() { let left = this.andTest(); while (this.kw('or')) { const line = this.t.line; this.p++; left = { t: 'Bool', op: 'or', left, right: this.andTest(), line }; } return left; }
  andTest() { let left = this.notTest(); while (this.kw('and')) { const line = this.t.line; this.p++; left = { t: 'Bool', op: 'and', left, right: this.notTest(), line }; } return left; }
  notTest() { if (this.kw('not')) { const line = this.t.line; this.p++; return { t: 'Not', value: this.notTest(), line }; } return this.comparison(); }
  comparison() {
    const line = this.t.line; const left = this.bitor(); const ops = [], rights = [];
    for (;;) {
      const t = this.t; let op = null;
      if (t.type === 'OP' && CMP.has(t.value)) { op = t.value; this.p++; }
      else if (t.type === 'KW' && t.value === 'in') { op = 'in'; this.p++; }
      else if (t.type === 'KW' && t.value === 'not' && this.toks[this.p + 1]?.type === 'KW' && this.toks[this.p + 1].value === 'in') { op = 'not in'; this.p += 2; }
      else if (t.type === 'KW' && t.value === 'is') { this.p++; op = this.eatKw('not') ? 'is not' : 'is'; }
      else break;
      ops.push(op); rights.push(this.bitor());
    }
    return ops.length ? { t: 'Compare', left, ops, rights, line } : left;
  }
  binLevel(next, ops) { let left = next.call(this); while (this.t.type === 'OP' && ops.includes(this.t.value)) { const line = this.t.line; const op = this.toks[this.p++].value; left = { t: 'BinOp', op, left, right: next.call(this), line }; } return left; }
  bitor() { return this.binLevel(this.bitxor, ['|']); }
  bitxor() { return this.binLevel(this.bitand, ['^']); }
  bitand() { return this.binLevel(this.shift, ['&']); }
  shift() { return this.binLevel(this.arith, ['<<', '>>']); }
  arith() { return this.binLevel(this.term, ['+', '-']); }
  term() { return this.binLevel(this.factor, ['*', '/', '//', '%']); }
  factor() {
    const t = this.t;
    if (t.type === 'OP' && (t.value === '-' || t.value === '+' || t.value === '~')) { this.p++; return { t: 'Unary', op: t.value, value: this.factor(), line: t.line }; }
    return this.power();
  }
  power() { const left = this.primary(); if (this.op('**')) { const line = this.t.line; this.p++; return { t: 'BinOp', op: '**', left, right: this.factor(), line }; } return left; }

  primary() {
    let node = this.atom();
    for (;;) {
      const t = this.t;
      if (t.type !== 'OP') break;
      if (t.value === '(') { this.p++; node = { t: 'Call', fn: node, args: this.callArgs(), line: t.line }; }
      else if (t.value === '[') { this.p++; const index = this.subscript(); this.need('OP', ']', "expected ']'"); node = { t: 'Sub', value: node, index, line: t.line }; }
      else if (t.value === '.') { this.p++; const name = this.t.type === 'NAME' || this.t.type === 'KW' ? this.toks[this.p++].value : this.need('NAME', undefined, 'invalid syntax').value; node = { t: 'Attr', value: node, name, line: t.line }; }
      else break;
    }
    return node;
  }

  callArgs() {
    const args = [];
    while (!this.op(')')) {
      const t = this.t;
      if (this.eatOp('**')) args.push({ kind: 'dstar', value: this.expr() });
      else if (this.eatOp('*')) args.push({ kind: 'star', value: this.expr() });
      else if (t.type === 'NAME' && this.toks[this.p + 1]?.type === 'OP' && this.toks[this.p + 1].value === '=') { this.p += 2; args.push({ kind: 'kw', name: t.value, value: this.expr() }); }
      else {
        let value = this.expr();
        if (this.kw('for')) value = { t: 'Comp', kind: 'gen', elt: value, gens: this.compFor(), line: t.line };
        args.push({ kind: 'pos', value });
      }
      if (!this.eatOp(',')) break;
    }
    this.need('OP', ')', this.is('NAME') || this.is('STRING') || this.is('NUMBER') ? 'invalid syntax. Perhaps you forgot a comma?' : "'(' was never closed");
    return args;
  }

  subscript() {
    const line = this.t.line;
    const part = () => (this.op(':') || this.op(']') || this.op(',') ? null : this.expr());
    const one = () => {
      const a = part();
      if (!this.eatOp(':')) return a;
      const b = part(); let c = null;
      if (this.eatOp(':')) c = part();
      return { t: 'Slice', a, b, c, line };
    };
    const first = one();
    if (!this.op(',')) return first;
    const items = [first]; while (this.eatOp(',')) { if (this.op(']')) break; items.push(one()); }
    return { t: 'Tuple', items, line };
  }

  compFor() {
    const gens = [];
    while (this.eatKw('for')) {
      const target = this.targetList(); this.need('KW', 'in', "expected 'in'");
      const it = this.orTest(); const ifs = [];
      while (this.eatKw('if')) ifs.push(this.orTest());
      gens.push({ target, iter: it, ifs });
    }
    return gens;
  }

  atom() {
    const t = this.t; const line = t.line;
    switch (t.type) {
      case 'NUMBER': this.p++; return { t: 'Const', value: t.value, line };
      case 'STRING': {
        const parts = [];
        while (this.is('STRING')) { const s = this.toks[this.p++]; if (s.f) parts.push(...this.fstring(s)); else parts.push(s.value); }
        if (parts.every((x) => typeof x === 'string')) return { t: 'Const', value: parts.join(''), line };
        return { t: 'FStr', parts, line };
      }
      case 'NAME': this.p++; return { t: 'Name', id: t.value, line };
      case 'KW':
        if (t.value === 'True') { this.p++; return { t: 'Const', value: true, line }; }
        if (t.value === 'False') { this.p++; return { t: 'Const', value: false, line }; }
        if (t.value === 'None') { this.p++; return { t: 'Const', value: null, line }; }
        if (t.value === 'lambda') return this.expr();
        if (t.value === 'not') return this.notTest();
        if (t.value === 'yield') this.fail("'yield' is not supported in this build (no generators on a 486)");
        this.fail('invalid syntax');
        break;
      case 'OP':
        if (t.value === '(') {
          this.p++;
          if (this.eatOp(')')) return { t: 'Tuple', items: [], line };
          const first = this.op('*') ? this.starred() : this.expr();
          if (this.kw('for')) { const gens = this.compFor(); this.need('OP', ')', "'(' was never closed"); return { t: 'Comp', kind: 'gen', elt: first, gens, line }; }
          if (this.op(',')) { const items = [first]; while (this.eatOp(',')) { if (this.op(')')) break; items.push(this.op('*') ? this.starred() : this.expr()); } this.need('OP', ')', "'(' was never closed"); return { t: 'Tuple', items, line }; }
          this.need('OP', ')', this.is('NAME') || this.is('STRING') || this.is('NUMBER') ? 'invalid syntax. Perhaps you forgot a comma?' : "'(' was never closed");
          return first;
        }
        if (t.value === '[') {
          this.p++;
          if (this.eatOp(']')) return { t: 'List', items: [], line };
          const first = this.op('*') ? this.starred() : this.expr();
          if (this.kw('for')) { const gens = this.compFor(); this.need('OP', ']', "'[' was never closed"); return { t: 'Comp', kind: 'list', elt: first, gens, line }; }
          const items = [first]; while (this.eatOp(',')) { if (this.op(']')) break; items.push(this.op('*') ? this.starred() : this.expr()); }
          this.need('OP', ']', this.is('NAME') || this.is('STRING') || this.is('NUMBER') ? 'invalid syntax. Perhaps you forgot a comma?' : "'[' was never closed");
          return { t: 'List', items, line };
        }
        if (t.value === '{') {
          this.p++;
          if (this.eatOp('}')) return { t: 'Dict', keys: [], values: [], line };
          if (this.eatOp('**')) { const keys = [null], values = [this.bitor()]; while (this.eatOp(',')) { if (this.op('}')) break; if (this.eatOp('**')) { keys.push(null); values.push(this.bitor()); } else { keys.push(this.expr()); this.need('OP', ':'); values.push(this.expr()); } } this.need('OP', '}'); return { t: 'Dict', keys, values, line }; }
          const first = this.expr();
          if (this.eatOp(':')) {
            const v = this.expr();
            if (this.kw('for')) { const gens = this.compFor(); this.need('OP', '}', "'{' was never closed"); return { t: 'Comp', kind: 'dict', elt: first, val: v, gens, line }; }
            const keys = [first], values = [v];
            while (this.eatOp(',')) { if (this.op('}')) break; if (this.eatOp('**')) { keys.push(null); values.push(this.bitor()); continue; } keys.push(this.expr()); this.need('OP', ':', "':' expected after dictionary key"); values.push(this.expr()); }
            this.need('OP', '}', "'{' was never closed");
            return { t: 'Dict', keys, values, line };
          }
          if (this.kw('for')) { const gens = this.compFor(); this.need('OP', '}', "'{' was never closed"); return { t: 'Comp', kind: 'set', elt: first, gens, line }; }
          const items = [first]; while (this.eatOp(',')) { if (this.op('}')) break; items.push(this.expr()); }
          this.need('OP', '}', "'{' was never closed");
          return { t: 'Set', items, line };
        }
        if (t.value === '...') { this.p++; return { t: 'Const', value: null, line }; }
        break;
      default: break;
    }
    if (t.type === 'EOF' || t.type === 'NEWLINE') this.fail('invalid syntax', t, { incomplete: t.type === 'EOF' });
    if (t.type === 'DEDENT' || t.type === 'INDENT') this.fail('unexpected indent', t, { indent: true });
    this.fail('invalid syntax');
    return null;
  }

  /** f-string body → [literal | { expr, conv, spec: parts | null, debug }] */
  fstring(tok) {
    const s = tok.value; const parts = []; let lit = ''; let i = 0;
    const flush = () => { if (lit) { parts.push(tok.raw ? lit : unescape(lit)); lit = ''; } };
    const bad = (msg) => { throw synErr(msg, this.file, tok.line, tok.col, this.src); };
    while (i < s.length) {
      const ch = s[i];
      if (ch === '{') {
        if (s[i + 1] === '{') { lit += '{'; i += 2; continue; }
        let depth = 0, j = i + 1, q = null;
        for (; j < s.length; j++) {
          const c = s[j];
          if (q) { if (c === q) q = null; continue; }
          if (c === '"' || c === "'") q = c;
          else if ('([{'.includes(c)) depth++;
          else if (')]'.includes(c)) depth--;
          else if (c === '}') { if (depth === 0) break; depth--; }
        }
        if (j >= s.length) bad("f-string: expecting '}'");
        let inner = s.slice(i + 1, j); let spec = null, conv = null, debug = null;
        // split off the format spec: first top-level ':' that is not part of a lambda / slice / dict
        { let d = 0, qq = null; for (let k = 0; k < inner.length; k++) { const c = inner[k]; if (qq) { if (c === qq) qq = null; continue; } if (c === '"' || c === "'") qq = c; else if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; else if (c === ':' && d === 0) { spec = inner.slice(k + 1); inner = inner.slice(0, k); break; } else if (c === '!' && d === 0 && inner[k + 1] !== '=') { const m = /^!([rsa])\s*(?::([\s\S]*))?$/.exec(inner.slice(k)); if (m) { conv = m[1]; spec = m[2] ?? null; inner = inner.slice(0, k); break; } } } }
        if (/[^=!<>]=\s*$/.test(inner)) { debug = inner; inner = inner.replace(/=\s*$/, ''); }
        if (!inner.trim()) bad('f-string: valid expression required before \'}\'');
        let expr;
        try { const sub = new Parser(inner.trim(), this.file); expr = sub.exprList(); if (!sub.is('NEWLINE') && !sub.is('EOF')) sub.fail('invalid syntax'); }
        catch (e) { if (e instanceof PyErr && e.syntax) bad('f-string: ' + e.pyMsg); throw e; }
        flush();
        if (debug) parts.push(debug);
        parts.push({ expr, conv: conv || (debug && spec == null ? 'r' : null), spec: spec != null ? this.fstring({ ...tok, value: spec }) : null });
        i = j + 1; continue;
      }
      if (ch === '}') { if (s[i + 1] === '}') { lit += '}'; i += 2; continue; } bad("f-string: single '}' is not allowed"); }
      lit += ch; i++;
    }
    flush();
    return parts;
  }
}

export function parse(src, file = '<stdin>') { return new Parser(src, file).module(); }

/** REPL helper: true when the text so far cannot be a complete statement yet. */
export function needsMore(src) { return checkInput(src).more; }

const CLOSER = { '(': ')', '[': ']', '{': '}' };
/**
 * REPL input check → { more, error }. An open bracket normally means "keep typing", but a mistake that no amount of
 * typing can fix (`def f(:`) is reported at once instead of trapping the visitor at the ... prompt.
 */
export function checkInput(src) {
  let first;
  try { parse(src); return { more: false, error: null }; } catch (e) { first = e; }
  if (!(first instanceof PyErr && first.incomplete)) return { more: false, error: null };
  if (!/was never closed$/.test(first.pyMsg)) return { more: true, error: null };
  const lines = src.split('\n'); let closed = src.replace(/\s+$/, '');
  for (let i = 0; i < 40; i++) {
    try { parse(closed + '\n'); return { more: true, error: null }; }
    catch (e) {
      if (!(e instanceof PyErr) || !e.syntax) return { more: true, error: null };
      const m = /^'([([{])' was never closed$/.exec(e.pyMsg);
      if (m) { closed += CLOSER[m[1]]; continue; }
      const { line, col } = e.syntax; const last = lines.length - (lines[lines.length - 1].trim() === '' ? 1 : 0);
      const inside = line < last || (line === last && col < (lines[last - 1] || '').replace(/\s+$/, '').length);
      if (!inside || e.incomplete) return { more: true, error: null };
      e.syntax.text = lines[line - 1] ?? e.syntax.text;   // show what was typed, not the bracket-closed probe
      return { more: false, error: e };
    }
  }
  return { more: true, error: null };
}

// ---------------------------------------------------------------------------------------------------------------
// Number formatting
// ---------------------------------------------------------------------------------------------------------------
function group(digits, sep) { return digits.replace(/\B(?=(\d{3})+(?!\d))/g, sep); }
function fmtFloat(x, type, prec, alt) {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? 'nan' : x > 0 ? 'inf' : '-inf';
  const expFix = (s) => s.replace(/e([+-])(\d)$/, 'e$10$2');
  switch (type) {
    case 'f': case 'F': return x.toFixed(Math.min(100, prec ?? 6));
    case 'e': case 'E': { const s = expFix(x.toExponential(Math.min(100, prec ?? 6))); return type === 'E' ? s.toUpperCase() : s; }
    case '%': return (x * 100).toFixed(Math.min(100, prec ?? 6)) + '%';
    default: { // g
      const p = prec === 0 ? 1 : prec ?? 6;
      if (x === 0) return alt ? (0).toFixed(p - 1) : '0';
      const exp = Math.floor(Math.log10(Math.abs(x)));
      let s;
      if (exp < -4 || exp >= p) { s = x.toExponential(p - 1); if (!alt) s = s.replace(/\.?0+e/, 'e'); s = expFix(s); }
      else { s = x.toFixed(Math.max(0, p - 1 - exp)); if (!alt && s.includes('.')) s = s.replace(/\.?0+$/, ''); }
      return type === 'G' ? s.toUpperCase() : s;
    }
  }
}

export function pyFormat(v, spec) {
  if (!spec) return pyStr(v);
  const m = /^(?:(.)?([<>=^]))?([+\- ])?(#)?(0)?(\d+)?([,_])?(?:\.(\d+))?([bcdeEfFgGnosxX%])?$/.exec(spec);
  if (!m) throw err('ValueError', `Invalid format specifier '${spec}' for object of type '${typeName(v)}'`);
  let [, fill, align, sign, alt, zero, width, sep, prec, type] = m;
  width = width ? Number(width) : 0; prec = prec != null ? Number(prec) : undefined;
  let body, neg = false, numeric = false, prefix = '';
  if (typeof v === 'boolean' && type && type !== 's') v = v ? 1n : 0n;
  if (typeof v === 'bigint' && (!type || 'bcdoxXn'.includes(type))) {
    if (prec !== undefined) throw err('ValueError', 'Precision not allowed in integer format specifier');
    numeric = true; neg = v < 0n; const a = neg ? -v : v;
    if (type === 'c') { body = String.fromCodePoint(Number(v)); neg = false; numeric = false; }
    else if (type === 'b') { body = a.toString(2); if (alt) prefix = '0b'; }
    else if (type === 'o') { body = a.toString(8); if (alt) prefix = '0o'; }
    else if (type === 'x' || type === 'X') { body = a.toString(16); if (type === 'X') body = body.toUpperCase(); if (alt) prefix = type === 'X' ? '0X' : '0x'; }
    else { body = a.toString(); if (sep) body = group(body, sep); }
  } else if ((typeof v === 'number' || typeof v === 'bigint') && (!type || 'eEfFgGn%'.includes(type))) {
    numeric = true; let x = Number(v); neg = x < 0 || Object.is(x, -0); x = Math.abs(x);
    if (!type && prec === undefined) body = floatRepr(x);
    else if (!type) { body = fmtFloat(x, 'g', prec, false); if (!/[.e]|inf|nan/.test(body)) body += '.0'; }
    else body = fmtFloat(x, type === 'n' ? 'g' : type, prec, !!alt);
    if (sep) { const k = body.search(/[.e%]/); body = group(k < 0 ? body : body.slice(0, k), sep) + (k < 0 ? '' : body.slice(k)); }
  } else {
    if (type && type !== 's') throw err('ValueError', `Unknown format code '${type}' for object of type '${typeName(v)}'`);
    if (sign) throw err('ValueError', 'Sign not allowed in string format specifier');
    body = pyStr(v); if (prec !== undefined) body = body.slice(0, prec);
  }
  let signStr = '';
  if (numeric) signStr = neg ? '-' : sign === '+' ? '+' : sign === ' ' ? ' ' : '';
  if (zero && !align) { fill = '0'; align = numeric ? '=' : '<'; }
  fill = fill ?? ' '; align = align || (numeric ? '>' : '<');
  const len = [...(signStr + prefix + body)].length; const pad = Math.max(0, width - len);
  if (align === '=') return signStr + prefix + fill.repeat(pad) + body;
  const s = signStr + prefix + body;
  if (align === '<') return s + fill.repeat(pad);
  if (align === '^') { const l = Math.floor(pad / 2); return fill.repeat(l) + s + fill.repeat(pad - l); }
  return fill.repeat(pad) + s;
}

function percentFormat(fmt, arg) {
  const args = arg instanceof PyTuple ? arg.items : [arg]; let idx = 0; const dict = arg instanceof PyDict ? arg : null;
  const out = fmt.replace(/%(?:\(([^)]*)\))?([-+ #0]*)(\d+|\*)?(?:\.(\d+))?([sdifreEgGxXoc%])/g, (all, key, flags, width, prec, type) => {
    if (type === '%') return '%';
    let v;
    if (key != null) { if (!dict) throw err('TypeError', 'format requires a mapping'); v = dict.get(key); if (v === undefined) throw err('KeyError', strRepr(key)); }
    else { if (width === '*') width = String(Number(args[idx++])); if (idx >= args.length) throw err('TypeError', 'not enough arguments for format string'); v = args[idx++]; }
    let s;
    const left = flags.includes('-'), zero = flags.includes('0'), plus = flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
    if (type === 's') { s = pyStr(v); if (prec != null) s = s.slice(0, Number(prec)); }
    else if (type === 'r') s = pyRepr(v);
    else if (type === 'c') s = typeof v === 'string' ? v : String.fromCodePoint(Number(v));
    else {
      if (!isNumLike(v)) throw err('TypeError', `%${type} format: a real number is required, not ${typeName(v)}`);
      const x = num(v);
      if ('di'.includes(type)) s = pyFormat(typeof x === 'bigint' ? x : BigInt(Math.trunc(x)), plus + 'd');
      else if ('xXo'.includes(type)) s = pyFormat(typeof x === 'bigint' ? x : BigInt(Math.trunc(x)), plus + (flags.includes('#') ? '#' : '') + type);
      else s = pyFormat(Number(x), plus + '.' + (prec ?? 6) + type);
    }
    const w = Number(width || 0);
    if (s.length < w) s = left ? s.padEnd(w) : zero && type !== 's' ? (/^[+\- ]/.test(s) ? s[0] + s.slice(1).padStart(w - 1, '0') : s.padStart(w, '0')) : s.padStart(w);
    return s;
  });
  if (!dict && idx < args.length) throw err('TypeError', 'not all arguments converted during string formatting');
  return out;
}

function lev(a, b) {
  const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 9;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
function suggest(name, candidates) {
  let best = null, bd = 3;
  for (const c of candidates) { if (c.startsWith('__')) continue; const d = lev(name.toLowerCase(), c.toLowerCase()); if (d < bd && d <= (name.length <= 3 ? 1 : 2)) { bd = d; best = c; } }
  return best;
}

// ---------------------------------------------------------------------------------------------------------------
// Interpreter
// ---------------------------------------------------------------------------------------------------------------
class Scope {
  constructor(parent) { this.vars = new Map(); this.parent = parent; this.globals = parent ? parent.globals : this; this.g = null; this.nl = null; }
}
const BREAK = { sig: 'break' }, CONTINUE = { sig: 'continue' };
class Ret { constructor(v) { this.value = v; } }
const NOKW = Object.freeze({});
const MAX_DEPTH = 300;

function argc(name, args, min, max = min) {
  if (args.length < min || args.length > max) {
    if (min === max) throw err('TypeError', `${name}() takes exactly ${min === 0 ? 'no' : min === 1 ? 'one' : min} argument${min === 1 ? '' : 's'} (${args.length} given)`);
    throw err('TypeError', `${name}() takes ${args.length < min ? 'at least ' + min : 'at most ' + max} argument${(args.length < min ? min : max) === 1 ? '' : 's'} (${args.length} given)`);
  }
}
function asIndex(v, what = 'list indices') {
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  throw err('TypeError', `${what} must be integers or slices, not ${typeName(v)}`);
}
function asInt(v, name) {
  if (typeof v === 'bigint') return Number(v); if (typeof v === 'boolean') return v ? 1 : 0;
  throw err('TypeError', `'${typeName(v)}' object cannot be interpreted as an integer` + (name ? '' : ''));
}
function sliceIdx(sl, len) {
  const step = sl.c == null ? 1 : asInt(sl.c);
  if (step === 0) throw err('ValueError', 'slice step cannot be zero');
  const norm = (v, def) => { if (v == null) return def; let x = asInt(v); if (x < 0) x += len; return step > 0 ? Math.max(0, Math.min(len, x)) : Math.max(-1, Math.min(len - 1, x)); };
  const start = norm(sl.a, step > 0 ? 0 : len - 1), stop = norm(sl.b, step > 0 ? len : -1);
  const out = [];
  if (step > 0) for (let i = start; i < stop; i += step) out.push(i); else for (let i = start; i > stop; i += step) out.push(i);
  return out;
}

export class Interp {
  constructor(host = {}) {
    this.host = host; this.globals = new Scope(null); this.builtins = new Map(); this.modules = new Map();
    this.stack = []; this.depth = 0; this.steps = 0; this.lastYield = 0; this.sources = new Map(); this.file = '<stdin>';
    this.globals.vars.set('__name__', '__main__');
    installBuiltins(this);
  }

  // --- running ---------------------------------------------------------------------------------------------
  async run(src, { file = '<stdin>', repl = false } = {}) {
    this.sources.set(file, src.split('\n'));
    const tree = parse(src, file);
    const prevFile = this.file; this.file = file;
    this.stack = [{ name: '<module>', file, line: 1 }];
    this.lastYield = Date.now();
    try {
      for (const st of tree.body) {
        if (repl && st.t === 'Expr') {
          this.stack[0].line = st.line;
          let v;
          try { v = await this.eval(st.value, this.globals); } catch (e) { throw this.wrap(e); }
          if (v !== null && v !== undefined) { this.host.write?.((v instanceof PyBuiltin && v.replText ? v.replText : await this.repr(v)) + '\n'); this.globals.vars.set('_', v); }
        } else { const sig = await this.exec(st, this.globals); if (sig) break; }
      }
    } finally { this.file = prevFile; this.depth = 0; }
  }
  runRepl(src) { return this.run(src, { file: '<stdin>', repl: true }); }

  wrap(e) {
    if (e instanceof PyErr) { if (!e.trace) e.trace = this.stack.map((f) => ({ ...f })); return e; }
    if (e instanceof RangeError && /call stack/i.test(e.message)) { const r = err('RecursionError', 'maximum recursion depth exceeded'); r.trace = this.stack.map((f) => ({ ...f })); return r; }
    if (e && e.interrupt) { const r = err('KeyboardInterrupt', ''); r.trace = this.stack.map((f) => ({ ...f })); r.cause = e; return r; }
    const r = err('SystemError', `interpreter fault: ${e?.message || e}`); r.trace = this.stack.map((f) => ({ ...f })); r.js = e; return r;
  }

  async pulse() {
    if ((++this.steps & 127) !== 0) return;
    const now = Date.now();
    if (now - this.lastYield < 14) return;
    this.lastYield = now;
    if (this.host.tick) await this.host.tick(); else await new Promise((r) => setTimeout(r, 0));
    this.lastYield = Date.now();
  }

  // --- names -----------------------------------------------------------------------------------------------
  lookup(name, scope) {
    for (let s = scope; s; s = s.parent) { const v = s.vars.get(name); if (v !== undefined || s.vars.has(name)) return v; }
    const b = this.builtins.get(name);
    if (b !== undefined) return b;
    const cands = new Set(this.builtins.keys()); for (let s = scope; s; s = s.parent) for (const k of s.vars.keys()) cands.add(k);
    const sug = suggest(name, cands);
    throw err('NameError', `name '${name}' is not defined` + (sug ? `. Did you mean: '${sug}'?` : this.modules.has(name) || KNOWN_MODULES.has(name) ? `. Did you forget to import '${name}'?` : ''));
  }
  store(name, value, scope) {
    if (scope.g && scope.g.has(name)) { scope.globals.vars.set(name, value); return; }
    if (scope.nl && scope.nl.has(name)) { for (let s = scope.parent; s && s !== s.globals; s = s.parent) if (s.vars.has(name)) { s.vars.set(name, value); return; } }
    scope.vars.set(name, value);
  }

  async assign(target, value, scope) {
    switch (target.t) {
      case 'Name': this.store(target.id, value, scope); return;
      case 'Sub': { const obj = await this.eval(target.value, scope); const idx = await this.evalIndex(target.index, scope); this.setItem(obj, idx, value); return; }
      case 'Attr': { const obj = await this.eval(target.value, scope); this.setAttr(obj, target.name, value); return; }
      case 'Tuple': case 'List': {
        const vals = [...iter(value)]; const items = target.items; const si = items.findIndex((x) => x.t === 'Star');
        if (si < 0) {
          if (vals.length < items.length) throw err('ValueError', `not enough values to unpack (expected ${items.length}, got ${vals.length})`);
          if (vals.length > items.length) throw err('ValueError', `too many values to unpack (expected ${items.length})`);
          for (let i = 0; i < items.length; i++) await this.assign(items[i], vals[i], scope);
        } else {
          const after = items.length - si - 1;
          if (vals.length < items.length - 1) throw err('ValueError', `not enough values to unpack (expected at least ${items.length - 1}, got ${vals.length})`);
          for (let i = 0; i < si; i++) await this.assign(items[i], vals[i], scope);
          await this.assign(items[si].value, vals.slice(si, vals.length - after), scope);
          for (let i = 0; i < after; i++) await this.assign(items[si + 1 + i], vals[vals.length - after + i], scope);
        }
        return;
      }
      default: throw err('SyntaxError', 'cannot assign to expression');
    }
  }

  // --- statements ------------------------------------------------------------------------------------------
  async block(body, scope) { for (let i = 0; i < body.length; i++) { const sig = await this.exec(body[i], scope); if (sig) return sig; } return undefined; }

  async exec(node, scope) {
    const frame = this.stack[this.stack.length - 1]; frame.line = node.line;
    try { return await this.execInner(node, scope); } catch (e) { throw this.wrap(e); }
  }

  async execInner(node, scope) {
    switch (node.t) {
      case 'Expr': await this.eval(node.value, scope); return undefined;
      case 'Assign': { const v = await this.eval(node.value, scope); for (const tg of node.targets) await this.assign(tg, v, scope); return undefined; }
      case 'AugAssign': {
        const tg = node.target;
        if (tg.t === 'Name') { const cur = this.lookup(tg.id, scope); const rhs = await this.eval(node.value, scope); this.store(tg.id, this.aug(node.op, cur, rhs), scope); }
        else if (tg.t === 'Sub') { const obj = await this.eval(tg.value, scope); const idx = await this.evalIndex(tg.index, scope); const cur = this.getItem(obj, idx); const rhs = await this.eval(node.value, scope); this.setItem(obj, idx, this.aug(node.op, cur, rhs)); }
        else { const obj = await this.eval(tg.value, scope); const cur = this.getAttr(obj, tg.name); const rhs = await this.eval(node.value, scope); this.setAttr(obj, tg.name, this.aug(node.op, cur, rhs)); }
        return undefined;
      }
      case 'If': { if (truthy(await this.eval(node.test, scope))) return this.block(node.body, scope); if (node.orelse) return this.block(node.orelse, scope); return undefined; }
      case 'While': {
        for (;;) {
          if (!truthy(await this.eval(node.test, scope))) { if (node.orelse) return this.block(node.orelse, scope); return undefined; }
          const sig = await this.block(node.body, scope);
          if (sig === BREAK) return undefined; if (sig instanceof Ret) return sig;
          await this.pulse();
        }
      }
      case 'For': {
        const it = iter(await this.eval(node.iter, scope)); const simple = node.target.t === 'Name';
        for (const v of it) {
          if (simple) this.store(node.target.id, v, scope); else await this.assign(node.target, v, scope);
          const sig = await this.block(node.body, scope);
          if (sig === BREAK) return undefined; if (sig instanceof Ret) return sig;
          await this.pulse();
        }
        if (node.orelse) return this.block(node.orelse, scope);
        return undefined;
      }
      case 'Def': { const fn = await this.makeFunc(node.name, node.params, node.body, scope, false); fn.doc = node.doc; fn.line = node.line; fn.file = this.file; this.store(node.name, fn, scope); return undefined; }
      case 'Return': return new Ret(node.value ? await this.eval(node.value, scope) : null);
      case 'Pass': return undefined;
      case 'Break': return BREAK;
      case 'Continue': return CONTINUE;
      case 'Global': (scope.g ??= new Set()); node.names.forEach((n) => scope.g.add(n)); return undefined;
      case 'Nonlocal': (scope.nl ??= new Set()); node.names.forEach((n) => scope.nl.add(n)); return undefined;
      case 'Del': {
        for (const tg of node.targets) {
          if (tg.t === 'Name') { if (!scope.vars.delete(tg.id)) throw err('NameError', `name '${tg.id}' is not defined`); }
          else if (tg.t === 'Sub') { const obj = await this.eval(tg.value, scope); const idx = await this.evalIndex(tg.index, scope); this.delItem(obj, idx); }
          else throw err('SyntaxError', 'cannot delete expression');
        }
        return undefined;
      }
      case 'Assert': { if (!truthy(await this.eval(node.test, scope))) throw err('AssertionError', node.msg ? pyStr(await this.eval(node.msg, scope)) : ''); return undefined; }
      case 'Raise': {
        if (!node.exc) { if (this.handling) throw this.handling; throw err('RuntimeError', 'No active exception to reraise'); }
        let v = await this.eval(node.exc, scope);
        if (v instanceof PyExcClass) v = new PyExc(v, []);
        if (!(v instanceof PyExc)) throw err('TypeError', 'exceptions must derive from BaseException');
        throw err(v.cls.name, v.cls.isSub(EXC.KeyError) && v.args.length === 1 ? pyRepr(v.args[0]) : pyStr(v), { exc: v });
      }
      case 'Import': {
        for (const { name, as } of node.names) { const m = await this.importModule(name); this.store(as || name.split('.')[0], as ? m : await this.importModule(name.split('.')[0]), scope); }
        return undefined;
      }
      case 'ImportFrom': {
        if (node.mod === '__future__') { if (node.names?.some((n) => n.name === 'braces')) throw err('SyntaxError', 'not a chance'); return undefined; }
        const mod = await this.importModule(node.mod);
        if (!node.names) { for (const [k, v] of mod.attrs) if (!k.startsWith('_')) this.store(k, v, scope); return undefined; }
        for (const { name, as } of node.names) { if (!mod.attrs.has(name)) throw err('ImportError', `cannot import name '${name}' from '${node.mod}'`); this.store(as || name, mod.attrs.get(name), scope); }
        return undefined;
      }
      case 'Try': return this.execTry(node, scope);
      case 'With': {
        const opened = [];
        try {
          for (const item of node.items) { const v = await this.eval(item.ctx, scope); if (!(v instanceof PyFile)) throw err('TypeError', `'${typeName(v)}' object does not support the context manager protocol`); opened.push(v); if (item.as) await this.assign(item.as, v, scope); }
          return await this.block(node.body, scope);
        } finally { for (const f of opened) this.closeFile(f); }
      }
      case 'Class': {
        let base = null;
        if (node.base) { base = await this.eval(node.base, scope); if (base instanceof PyExcClass) throw err('TypeError', 'custom exception classes are not supported in this build; raise ValueError("...") instead'); if (base instanceof PyType && base.name === 'object') base = null; else if (!(base instanceof PyClass)) throw err('TypeError', 'this build only supports inheriting from your own classes'); }
        const cs = new Scope(scope); cs.isClass = true;
        const sig = await this.block(node.body, cs); if (sig instanceof Ret) throw err('SyntaxError', "'return' outside function");
        const cls = new PyClass(node.name, base, cs.vars);
        for (const v of cs.vars.values()) if (v instanceof PyFunc) v.owner = cls;
        this.store(node.name, cls, scope);
        return undefined;
      }
      default: throw err('SystemError', `unknown statement ${node.t}`);
    }
  }

  async execTry(node, scope) {
    let sig; let pending = null;
    try {
      try { sig = await this.block(node.body, scope); if (!sig && node.orelse) sig = await this.block(node.orelse, scope); }
      catch (e0) {
        const e = this.wrap(e0); let handled = false;
        const cls = EXC[e.pyType] || EXC.Exception;
        for (const hnd of node.handlers) {
          let ok = false;
          if (!hnd.type) ok = e.pyType !== 'SystemExit' && e.pyType !== 'KeyboardInterrupt';
          else { const tv = await this.eval(hnd.type, scope); const list = tv instanceof PyTuple ? tv.items : [tv]; for (const c of list) { if (!(c instanceof PyExcClass)) throw err('TypeError', 'catching classes that do not inherit from BaseException is not allowed'); if (cls.isSub(c)) ok = true; } }
          if (!ok) continue;
          handled = true;
          const inst = e.exc || new PyExc(cls, e.pyMsg !== '' ? [e.pyType === 'KeyError' ? e.keyValue ?? e.pyMsg : e.pyMsg] : []);
          if (hnd.name) this.store(hnd.name, inst, scope);
          const prev = this.handling; this.handling = e;
          try { sig = await this.block(hnd.body, scope); } finally { this.handling = prev; }
          break;
        }
        if (!handled) throw e;
      }
    } catch (e) { pending = e; }
    if (node.fin) { const fs = await this.block(node.fin, scope); if (fs) return fs; }
    if (pending) throw pending;
    return sig;
  }

  async importModule(full) {
    const [name, ...rest] = full.split('.');
    let m = this.modules.get(name);
    if (!m) {
      const make = this.host.modules?.[name] || STD_MODULES[name];
      if (!make) throw err('ModuleNotFoundError', `No module named '${name}'`);
      m = await make(this);
      this.modules.set(name, m);
    }
    for (const part of rest) { const sub = m.attrs.get(part); if (!(sub instanceof PyModule)) throw err('ModuleNotFoundError', `No module named '${full}'`); m = sub; }
    return m;
  }

  async makeFunc(name, params, body, scope, isLambda) {
    const ps = [];
    for (const p of params) ps.push({ name: p.name, kind: p.kind, has: p.default != null, default: p.default != null ? await this.eval(p.default, scope) : undefined });
    return new PyFunc(name, ps, body, scope, isLambda);
  }

  // --- calls -----------------------------------------------------------------------------------------------
  async call(fn, args, kwargs = NOKW) {
    if (fn instanceof PyBuiltin || fn instanceof PyType) { const r = fn.fn(args, kwargs, this); return r && typeof r.then === 'function' ? await r : r; }
    if (fn instanceof PyFunc) return this.callFunc(fn, args, kwargs);
    if (fn instanceof PyMethod) return this.call(fn.fn, [fn.self, ...args], kwargs);
    if (fn instanceof PyClass) {
      const inst = new PyInstance(fn); const init = fn.find('__init__');
      if (init) await this.call(init, [inst, ...args], kwargs); else if (args.length) throw err('TypeError', `${fn.name}() takes no arguments`);
      return inst;
    }
    if (fn instanceof PyExcClass) return new PyExc(fn, args);
    if (fn instanceof PyInstance) { const c = fn.cls.find('__call__'); if (c) return this.call(c, [fn, ...args], kwargs); }
    throw err('TypeError', `'${typeName(fn)}' object is not callable`);
  }

  async callFunc(fn, args, kwargs) {
    if (this.depth >= MAX_DEPTH) throw err('RecursionError', 'maximum recursion depth exceeded');
    const scope = new Scope(fn.closure); const ps = fn.params; let ai = 0; const used = new Set();
    const name = fn.isLambda ? '<lambda>' : fn.name;
    for (const p of ps) {
      if (p.kind === 'pos') {
        if (ai < args.length) { scope.vars.set(p.name, args[ai++]); if (kwargs !== NOKW && p.name in kwargs) throw err('TypeError', `${name}() got multiple values for argument '${p.name}'`); }
        else if (kwargs !== NOKW && p.name in kwargs) { scope.vars.set(p.name, kwargs[p.name]); used.add(p.name); }
        else if (p.has) scope.vars.set(p.name, p.default);
        else { const missing = ps.filter((q) => q.kind === 'pos' && !q.has && !(q.name in kwargs)).slice(ai).map((q) => `'${q.name}'`); throw err('TypeError', `${name}() missing ${missing.length} required positional argument${missing.length === 1 ? '' : 's'}: ${missing.length > 1 ? missing.slice(0, -1).join(', ') + ' and ' + missing[missing.length - 1] : missing[0]}`); }
      } else if (p.kind === 'star') { scope.vars.set(p.name, new PyTuple(args.slice(ai))); ai = args.length; }
      else if (p.kind === 'kw') {
        if (kwargs !== NOKW && p.name in kwargs) { scope.vars.set(p.name, kwargs[p.name]); used.add(p.name); } else if (p.has) scope.vars.set(p.name, p.default); else throw err('TypeError', `${name}() missing 1 required keyword-only argument: '${p.name}'`);
      } else { const d = new PyDict(); if (kwargs !== NOKW) for (const k of Object.keys(kwargs)) if (!used.has(k) && !ps.some((q) => q.name === k && q.kind !== 'dstar')) { d.set(k, kwargs[k]); used.add(k); } scope.vars.set(p.name, d); }
    }
    if (ai < args.length) { const n = ps.filter((p) => p.kind === 'pos').length; throw err('TypeError', `${name}() takes ${n} positional argument${n === 1 ? '' : 's'} but ${args.length} ${args.length === 1 ? 'was' : 'were'} given`); }
    if (kwargs !== NOKW) for (const k of Object.keys(kwargs)) if (!used.has(k)) throw err('TypeError', `${name}() got an unexpected keyword argument '${k}'`);
    this.depth++; this.stack.push({ name, file: fn.file || this.file, line: fn.line || 0, fn, self: fn.owner ? args[0] : undefined });
    try {
      await this.pulse();
      if (fn.isLambda) return await this.eval(fn.body, scope);
      const sig = await this.block(fn.body, scope);
      return sig instanceof Ret ? sig.value : null;
    } catch (e) { throw this.wrap(e); } finally { this.depth--; this.stack.pop(); }
  }

  // --- expressions -----------------------------------------------------------------------------------------
  async eval(node, scope) {
    switch (node.t) {
      case 'Const': return node.value;
      case 'Name': return this.lookup(node.id, scope);
      case 'BinOp': { const a = await this.eval(node.left, scope); const b = await this.eval(node.right, scope); return this.binop(node.op, a, b); }
      case 'Unary': {
        const v = await this.eval(node.value, scope);
        if (node.op === '-') { if (typeof v === 'bigint') return -v; if (typeof v === 'number') return -v; if (typeof v === 'boolean') return v ? -1n : 0n; }
        else if (node.op === '+') { if (isNumLike(v)) return num(v); }
        else if (typeof v === 'bigint' || typeof v === 'boolean') return ~num(v);
        throw err('TypeError', `bad operand type for unary ${node.op}: '${typeName(v)}'`);
      }
      case 'Bool': { const a = await this.eval(node.left, scope); if (node.op === 'and') return truthy(a) ? this.eval(node.right, scope) : a; return truthy(a) ? a : this.eval(node.right, scope); }
      case 'Not': return !truthy(await this.eval(node.value, scope));
      case 'Compare': {
        let left = await this.eval(node.left, scope);
        for (let i = 0; i < node.ops.length; i++) { const right = await this.eval(node.rights[i], scope); if (!(await this.compare(node.ops[i], left, right))) return false; left = right; }
        return true;
      }
      case 'Call': return this.evalCall(node, scope);
      case 'Sub': { const obj = await this.eval(node.value, scope); const idx = await this.evalIndex(node.index, scope); return this.getItem(obj, idx); }
      case 'Attr': return this.getAttr(await this.eval(node.value, scope), node.name);
      case 'IfExp': return truthy(await this.eval(node.test, scope)) ? this.eval(node.body, scope) : this.eval(node.orelse, scope);
      case 'List': return this.evalItems(node.items, scope);
      case 'Tuple': return new PyTuple(await this.evalItems(node.items, scope));
      case 'Set': return new PySet(await this.evalItems(node.items, scope));
      case 'Dict': {
        const d = new PyDict();
        for (let i = 0; i < node.keys.length; i++) {
          if (node.keys[i] === null) { const m = await this.eval(node.values[i], scope); if (!(m instanceof PyDict)) throw err('TypeError', `'${typeName(m)}' object is not a mapping`); for (const [k, v] of m.map.values()) d.set(k, v); }
          else d.set(await this.eval(node.keys[i], scope), await this.eval(node.values[i], scope));
        }
        return d;
      }
      case 'Lambda': return this.makeFunc('<lambda>', node.params, node.body, scope, true);
      case 'FStr': return this.fstr(node.parts, scope);
      case 'Comp': return this.comp(node, scope);
      case 'Star': throw err('SyntaxError', "can't use starred expression here");
      case 'Slice': return new PySlice(node.a ? await this.eval(node.a, scope) : null, node.b ? await this.eval(node.b, scope) : null, node.c ? await this.eval(node.c, scope) : null);
      default: throw err('SystemError', `unknown expression ${node.t}`);
    }
  }

  async evalItems(items, scope) {
    const out = [];
    for (const it of items) { if (it.t === 'Star') out.push(...iter(await this.eval(it.value, scope))); else out.push(await this.eval(it, scope)); }
    return out;
  }
  async evalIndex(node, scope) { return this.eval(node, scope); }

  async fstr(parts, scope) {
    let out = '';
    for (const p of parts) {
      if (typeof p === 'string') { out += p; continue; }
      let v = await this.eval(p.expr, scope);
      if (p.conv === 'r' || p.conv === 'a') v = await this.repr(v); else if (p.conv === 's') v = await this.str(v);
      const spec = p.spec ? await this.fstr(p.spec, scope) : '';
      if (v instanceof PyInstance && !spec) v = await this.str(v);
      out += pyFormat(v, spec);
    }
    return out;
  }

  async comp(node, scope) {
    const inner = new Scope(scope);
    const out = node.kind === 'dict' ? new PyDict() : node.kind === 'set' ? new PySet() : [];
    const rec = async (gi) => {
      if (gi === node.gens.length) {
        if (node.kind === 'dict') out.set(await this.eval(node.elt, inner), await this.eval(node.val, inner));
        else if (node.kind === 'set') out.add(await this.eval(node.elt, inner));
        else out.push(await this.eval(node.elt, inner));
        return;
      }
      const g = node.gens[gi];
      next: for (const v of iter(await this.eval(g.iter, gi === 0 ? scope : inner))) {
        if (g.target.t === 'Name') inner.vars.set(g.target.id, v); else await this.assign(g.target, v, inner);
        for (const c of g.ifs) if (!truthy(await this.eval(c, inner))) continue next;
        await rec(gi + 1);
        await this.pulse();
      }
    };
    await rec(0);
    return node.kind === 'gen' ? new PyIter(out, 'generator') : out;
  }

  async evalCall(node, scope) {
    const fn = await this.eval(node.fn, scope);
    const args = []; let kwargs = NOKW;
    for (const a of node.args) {
      if (a.kind === 'pos') args.push(await this.eval(a.value, scope));
      else if (a.kind === 'star') args.push(...iter(await this.eval(a.value, scope)));
      else if (a.kind === 'kw') { if (kwargs === NOKW) kwargs = {}; if (a.name in kwargs) throw err('SyntaxError', `keyword argument repeated: ${a.name}`); kwargs[a.name] = await this.eval(a.value, scope); }
      else { const d = await this.eval(a.value, scope); if (!(d instanceof PyDict)) throw err('TypeError', `argument after ** must be a mapping, not ${typeName(d)}`); if (kwargs === NOKW) kwargs = {}; for (const [k, v] of d.map.values()) kwargs[pyStr(k)] = v; }
    }
    const frame = this.stack[this.stack.length - 1]; const line = frame.line; frame.line = node.line;
    const r = await this.call(fn, args, kwargs);
    frame.line = line;
    return r;
  }

  async compare(op, a, b) {
    switch (op) {
      case '==': if (a instanceof PyInstance) { const m = a.cls.find('__eq__'); if (m) return truthy(await this.call(m, [a, b])); } return pyEq(a, b);
      case '!=': if (a instanceof PyInstance) { const m = a.cls.find('__eq__'); if (m) return !truthy(await this.call(m, [a, b])); } return !pyEq(a, b);
      case '<': if (a instanceof PySet && b instanceof PySet) return a.size < b.size && a.values().every((x) => b.has(x)); if (a instanceof PyInstance) { const m = a.cls.find('__lt__'); if (m) return truthy(await this.call(m, [a, b])); } return pyCmp(a, b, '<') < 0;
      case '>': if (a instanceof PySet && b instanceof PySet) return a.size > b.size && b.values().every((x) => a.has(x)); if (b instanceof PyInstance) { const m = b.cls.find('__lt__'); if (m) return truthy(await this.call(m, [b, a])); } return pyCmp(a, b, '>') > 0;
      case '<=': if (a instanceof PySet && b instanceof PySet) return a.values().every((x) => b.has(x)); return pyCmp(a, b, '<=') <= 0;
      case '>=': if (a instanceof PySet && b instanceof PySet) return b.values().every((x) => a.has(x)); return pyCmp(a, b, '>=') >= 0;
      case 'is': return a === b || (a == null && b == null) || (typeof a === 'bigint' && typeof b === 'bigint' && a === b);
      case 'is not': return !(a === b || (a == null && b == null));
      case 'in': return this.contains(b, a);
      case 'not in': return !this.contains(b, a);
      default: throw err('SystemError', 'bad comparison');
    }
  }

  contains(box, v) {
    if (typeof box === 'string') { if (typeof v !== 'string') throw err('TypeError', `'in <string>' requires string as left operand, not ${typeName(v)}`); return box.includes(v); }
    if (box instanceof PyDict || box instanceof PySet) return box.has(v);
    if (box instanceof PyRange) { if (!isNumLike(v)) return false; const x = Number(num(v)); if (!Number.isInteger(x)) return false; const { start, stop, step } = box; return step > 0 ? x >= start && x < stop && (x - start) % step === 0 : x <= start && x > stop && (start - x) % -step === 0; }
    for (const x of iter(box)) if (pyEq(x, v)) return true;
    return false;
  }

  aug(op, a, b) {
    if (op === '+' && Array.isArray(a)) { a.push(...iter(b)); return a; }
    return this.binop(op, a, b);
  }

  binop(op, a, b) {
    const ta = typeof a, tb = typeof b;
    if (ta === 'bigint' && tb === 'bigint') {
      switch (op) {
        case '+': return a + b; case '-': return a - b; case '*': return a * b;
        case '/': if (b === 0n) throw err('ZeroDivisionError', 'division by zero'); return Number(a) / Number(b);
        case '//': { if (b === 0n) throw err('ZeroDivisionError', 'integer division or modulo by zero'); let q = a / b; if (a % b !== 0n && (a < 0n) !== (b < 0n)) q -= 1n; return q; }
        case '%': { if (b === 0n) throw err('ZeroDivisionError', 'integer division or modulo by zero'); const r = a % b; return r !== 0n && (r < 0n) !== (b < 0n) ? r + b : r; }
        case '**': if (b < 0n) { if (a === 0n) throw err('ZeroDivisionError', '0.0 cannot be raised to a negative power'); return Number(a) ** Number(b); } if (b > 20000n && a !== 0n && a !== 1n && a !== -1n) throw err('OverflowError', 'that integer would not fit in 16 MB of RAM (exponent too large)'); return a ** b;
        case '&': return a & b; case '|': return a | b; case '^': return a ^ b;
        case '<<': if (b > 100000n) throw err('OverflowError', 'shift count too large'); if (b < 0n) throw err('ValueError', 'negative shift count'); return a << b;
        case '>>': if (b < 0n) throw err('ValueError', 'negative shift count'); return a >> b;
        default: break;
      }
    }
    if (isNumLike(a) && isNumLike(b)) {
      if (ta === 'boolean' && tb === 'boolean' && (op === '&' || op === '|' || op === '^')) return op === '&' ? a && b : op === '|' ? a || b : a !== b;
      const x = num(a), y = num(b);
      if (typeof x === 'bigint' && typeof y === 'bigint') return this.binop(op, x, y);
      const fx = Number(x), fy = Number(y);
      switch (op) {
        case '+': return fx + fy; case '-': return fx - fy; case '*': return fx * fy;
        case '/': if (fy === 0) throw err('ZeroDivisionError', 'float division by zero'); return fx / fy;
        case '//': if (fy === 0) throw err('ZeroDivisionError', 'float floor division by zero'); return Math.floor(fx / fy);
        case '%': if (fy === 0) throw err('ZeroDivisionError', 'float modulo'); { const r = fx - Math.floor(fx / fy) * fy; return r; }
        case '**': if (fx === 0 && fy < 0) throw err('ZeroDivisionError', '0.0 cannot be raised to a negative power'); return fx ** fy;
        default: break;
      }
    } else if (op === '+') {
      if (ta === 'string' && tb === 'string') return a + b;
      if (Array.isArray(a) && Array.isArray(b)) return a.concat(b);
      if (a instanceof PyTuple && b instanceof PyTuple) return new PyTuple(a.items.concat(b.items));
      if (ta === 'string' || tb === 'string') { const o = ta === 'string' ? b : a; throw err('TypeError', ta === 'string' ? `can only concatenate str (not "${typeName(o)}") to str` : `unsupported operand type(s) for +: '${typeName(a)}' and 'str'`); }
    } else if (op === '*') {
      const rep = (s, n) => { const k = Math.max(0, asInt(n)); if (k * (s.length || s.items?.length || 0) > 2e6) throw err('MemoryError', 'this machine has 16 MB of RAM'); return k; };
      if (ta === 'string' && (tb === 'bigint' || tb === 'boolean')) return a.repeat(rep(a, b));
      if (tb === 'string' && (ta === 'bigint' || ta === 'boolean')) return b.repeat(rep(b, a));
      const seqRep = (s, n) => { const k = rep(s, n); const src = Array.isArray(s) ? s : s.items; const out = []; for (let i = 0; i < k; i++) out.push(...src); return Array.isArray(s) ? out : new PyTuple(out); };
      if ((Array.isArray(a) || a instanceof PyTuple) && (tb === 'bigint' || tb === 'boolean')) return seqRep(a, b);
      if ((Array.isArray(b) || b instanceof PyTuple) && (ta === 'bigint' || ta === 'boolean')) return seqRep(b, a);
    } else if (op === '%' && ta === 'string') return percentFormat(a, b);
    else if (a instanceof PySet && b instanceof PySet) {
      if (op === '|') return new PySet([...a.values(), ...b.values()]);
      if (op === '&') return new PySet(a.values().filter((x) => b.has(x)));
      if (op === '-') return new PySet(a.values().filter((x) => !b.has(x)));
      if (op === '^') return new PySet([...a.values().filter((x) => !b.has(x)), ...b.values().filter((x) => !a.has(x))]);
    } else if (op === '|' && a instanceof PyDict && b instanceof PyDict) { const d = new PyDict(); for (const [k, v] of a.map.values()) d.set(k, v); for (const [k, v] of b.map.values()) d.set(k, v); return d; }
    throw err('TypeError', `unsupported operand type(s) for ${op}: '${typeName(a)}' and '${typeName(b)}'`);
  }

  getItem(obj, idx) {
    if (idx instanceof PySlice) {
      if (typeof obj === 'string') { const chars = [...obj]; return sliceIdx(idx, chars.length).map((i) => chars[i]).join(''); }
      if (Array.isArray(obj)) return sliceIdx(idx, obj.length).map((i) => obj[i]);
      if (obj instanceof PyTuple) return new PyTuple(sliceIdx(idx, obj.items.length).map((i) => obj.items[i]));
      if (obj instanceof PyRange) { const all = [...obj]; return sliceIdx(idx, all.length).map((i) => all[i]); }
      throw err('TypeError', `'${typeName(obj)}' object is not subscriptable`);
    }
    if (obj instanceof PyDict) { const v = obj.get(idx); if (v === undefined) throw err('KeyError', pyRepr(idx), { keyValue: idx }); return v; }
    const seq = Array.isArray(obj) ? obj : obj instanceof PyTuple ? obj.items : typeof obj === 'string' ? obj : null;
    if (seq !== null) {
      const name = Array.isArray(obj) ? 'list' : typeof obj === 'string' ? 'string' : 'tuple';
      let i = asIndex(idx, `${name} indices`); const len = seq.length;
      if (i < 0) i += len;
      if (i < 0 || i >= len) throw err('IndexError', `${name} index out of range`);
      return seq[i];
    }
    if (obj instanceof PyRange) { let i = asIndex(idx, 'range indices'); const len = obj.length; if (i < 0) i += len; if (i < 0 || i >= len) throw err('IndexError', 'range object index out of range'); return BigInt(obj.start + i * obj.step); }
    throw err('TypeError', `'${typeName(obj)}' object is not subscriptable`);
  }

  setItem(obj, idx, value) {
    if (obj instanceof PyDict) { obj.set(idx, value); return; }
    if (Array.isArray(obj)) {
      if (idx instanceof PySlice) {
        const vals = [...iter(value)]; const ix = sliceIdx(idx, obj.length);
        if (idx.c == null || asInt(idx.c) === 1) { const start = ix.length ? ix[0] : (idx.a == null ? 0 : Math.max(0, Math.min(obj.length, asInt(idx.a) < 0 ? asInt(idx.a) + obj.length : asInt(idx.a)))); obj.splice(start, ix.length, ...vals); return; }
        if (vals.length !== ix.length) throw err('ValueError', `attempt to assign sequence of size ${vals.length} to extended slice of size ${ix.length}`);
        ix.forEach((i, k) => { obj[i] = vals[k]; }); return;
      }
      let i = asIndex(idx); if (i < 0) i += obj.length;
      if (i < 0 || i >= obj.length) throw err('IndexError', 'list assignment index out of range');
      obj[i] = value; return;
    }
    throw err('TypeError', `'${typeName(obj)}' object does not support item assignment`);
  }

  delItem(obj, idx) {
    if (obj instanceof PyDict) { if (!obj.delete(idx)) throw err('KeyError', pyRepr(idx)); return; }
    if (Array.isArray(obj)) {
      if (idx instanceof PySlice) { const ix = sliceIdx(idx, obj.length).sort((a, b) => b - a); for (const i of ix) obj.splice(i, 1); return; }
      let i = asIndex(idx); if (i < 0) i += obj.length; if (i < 0 || i >= obj.length) throw err('IndexError', 'list assignment index out of range'); obj.splice(i, 1); return;
    }
    throw err('TypeError', `'${typeName(obj)}' object doesn't support item deletion`);
  }

  getAttr(obj, name) {
    const bind = (table, tname) => { const f = table[name]; if (f) return new PyBuiltin(name, (args, kw, it) => f(obj, args, kw, it)); return noAttr(tname); };
    const noAttr = (tname) => { const table = tname === 'str' ? STR : tname === 'list' ? LIST : tname === 'dict' ? DICT : tname === 'set' ? SETM : null; const sug = table ? suggest(name, Object.keys(table)) : null; throw err('AttributeError', `'${tname}' object has no attribute '${name}'` + (sug ? `. Did you mean: '${sug}'?` : '')); };
    if (typeof obj === 'string') return bind(STR, 'str');
    if (Array.isArray(obj)) return bind(LIST, 'list');
    if (obj instanceof PyDict) return bind(DICT, 'dict');
    if (obj instanceof PyTuple) return bind(TUPLE, 'tuple');
    if (obj instanceof PySet) return bind(SETM, 'set');
    if (obj instanceof PyModule) { if (obj.attrs.has(name)) return obj.attrs.get(name); if (name === '__name__') return obj.name; if (name === '__doc__') return obj.doc; const sug = suggest(name, obj.attrs.keys()); throw err('AttributeError', `module '${obj.name}' has no attribute '${name}'` + (sug ? `. Did you mean: '${sug}'?` : '')); }
    if (obj instanceof PyInstance) {
      if (obj.attrs.has(name)) return obj.attrs.get(name);
      const v = obj.cls.find(name);
      if (v !== undefined) return v instanceof PyFunc ? new PyMethod(obj, v) : v;
      if (name === '__class__') return obj.cls; if (name === '__dict__') { const d = new PyDict(); for (const [k, x] of obj.attrs) d.set(k, x); return d; }
      const sug = suggest(name, [...obj.attrs.keys(), ...obj.cls.attrs.keys()]);
      throw err('AttributeError', `'${obj.cls.name}' object has no attribute '${name}'` + (sug ? `. Did you mean: '${sug}'?` : ''));
    }
    if (obj instanceof PyClass) { const v = obj.find(name); if (v !== undefined) return v; if (name === '__name__') return obj.name; throw err('AttributeError', `type object '${obj.name}' has no attribute '${name}'`); }
    if (obj instanceof PyExc) { if (name === 'args') return new PyTuple(obj.args); if (name === '__class__') return obj.cls; }
    if (obj instanceof PyFunc) { if (name === '__name__') return obj.isLambda ? '<lambda>' : obj.name; if (name === '__doc__') return obj.doc; }
    if (obj instanceof PyBuiltin || obj instanceof PyType || obj instanceof PyExcClass) { if (name === '__name__') return obj.name; if (name === '__doc__') return obj.doc ?? null; }
    if (obj instanceof PyFile) return bind(FILE, 'TextIOWrapper');
    if (obj instanceof PyRange) { if (name === 'start' || name === 'stop' || name === 'step') return BigInt(obj[name]); }
    if (typeof obj === 'bigint' || typeof obj === 'number') { if (name === 'real') return obj; if (name === 'imag') return typeof obj === 'bigint' ? 0n : 0; if (name === 'is_integer' && typeof obj === 'number') return new PyBuiltin(name, () => Number.isInteger(obj)); if (name === 'bit_length' && typeof obj === 'bigint') return new PyBuiltin(name, () => BigInt((obj < 0n ? -obj : obj).toString(2).length - (obj === 0n ? 1 : 0))); }
    throw err('AttributeError', `'${typeName(obj)}' object has no attribute '${name}'`);
  }

  setAttr(obj, name, value) {
    if (obj instanceof PyInstance) { obj.attrs.set(name, value); return; }
    if (obj instanceof PyClass) { obj.attrs.set(name, value); return; }
    if (obj instanceof PyModule) { obj.attrs.set(name, value); return; }
    throw err('AttributeError', `'${typeName(obj)}' object has no attribute '${name}'`);
  }

  async str(v) {
    if (v instanceof PyInstance) { const m = v.cls.find('__str__') || v.cls.find('__repr__'); if (m) return pyStr(await this.call(m, [v])); }
    return pyStr(v);
  }
  async repr(v) {
    if (v instanceof PyInstance) { const m = v.cls.find('__repr__'); if (m) return pyStr(await this.call(m, [v])); }
    return pyRepr(v);
  }
  closeFile(f) { f.closed = true; }
  // files are written through: every write() lands on the disk at once, so nothing is lost when a script forgets close()
  fileWrite(f, text) { if (text) this.host.writeFile?.(f.path, text, true); }
}

// ---------------------------------------------------------------------------------------------------------------
// Methods of the built-in types
// ---------------------------------------------------------------------------------------------------------------
const sarg = (v, what) => { if (typeof v !== 'string') throw err('TypeError', `${what} must be str, not ${typeName(v)}`); return v; };
const optInt = (v, def) => (v == null ? def : asInt(v));
function splitWs(s, max) { const out = []; let rest = s.replace(/^\s+/, ''); while (rest) { if (max >= 0 && out.length >= max) { out.push(rest.replace(/\s+$/, '')); return out; } const m = /\s+/.exec(rest); if (!m) { out.push(rest); break; } out.push(rest.slice(0, m.index)); rest = rest.slice(m.index + m[0].length); } return out; }
function strFormat(s, args, kwargs) {
  let auto = 0;
  return s.replace(/\{\{|\}\}|\{([^{}!:]*)(?:!([rs]))?(?::([^{}]*))?\}/g, (all, field, conv, spec) => {
    if (all === '{{') return '{'; if (all === '}}') return '}';
    let v; const m = /^([^.[]*)(.*)$/.exec(field || ''); const head = m[1];
    if (head === '') { if (auto >= args.length) throw err('IndexError', 'Replacement index ' + auto + ' out of range for positional args tuple'); v = args[auto++]; }
    else if (/^\d+$/.test(head)) { if (Number(head) >= args.length) throw err('IndexError', `Replacement index ${head} out of range for positional args tuple`); v = args[Number(head)]; }
    else { if (!(head in kwargs)) throw err('KeyError', strRepr(head)); v = kwargs[head]; }
    for (const acc of m[2].match(/\[[^\]]*\]|\.[\w]+/g) || []) {
      if (acc[0] === '[') { const k = acc.slice(1, -1); v = v instanceof PyDict ? v.get(k) ?? v.get(/^\d+$/.test(k) ? BigInt(k) : k) : (Array.isArray(v) ? v : v.items)[Number(k)]; }
      else if (v instanceof PyDict) v = v.get(acc.slice(1)); else if (v instanceof PyInstance) v = v.attrs.get(acc.slice(1));
    }
    if (conv === 'r') v = pyRepr(v); else if (conv === 's') v = pyStr(v);
    return pyFormat(v, spec || '');
  });
}

const STR = {
  upper: (s) => s.toUpperCase(), lower: (s) => s.toLowerCase(), casefold: (s) => s.toLowerCase(),
  strip: (s, [c]) => (c == null ? s.trim() : stripChars(s, c, 3)), lstrip: (s, [c]) => (c == null ? s.replace(/^\s+/, '') : stripChars(s, c, 1)), rstrip: (s, [c]) => (c == null ? s.replace(/\s+$/, '') : stripChars(s, c, 2)),
  split(s, [sep, max], kw) {
    const m = optInt(max ?? kw.maxsplit, -1); sep = sep ?? kw.sep ?? null;
    if (sep == null) return splitWs(s, m);
    sarg(sep, 'sep'); if (sep === '') throw err('ValueError', 'empty separator');
    const parts = s.split(sep); if (m >= 0 && parts.length > m + 1) return [...parts.slice(0, m), parts.slice(m).join(sep)]; return parts;
  },
  rsplit(s, [sep, max]) { const m = optInt(max, -1); if (sep == null) { const p = splitWs(s, -1); if (m < 0 || p.length <= m + 1) return p; return [p.slice(0, p.length - m).join(' '), ...p.slice(p.length - m)]; } const parts = s.split(sep); if (m >= 0 && parts.length > m + 1) return [parts.slice(0, parts.length - m).join(sep), ...parts.slice(parts.length - m)]; return parts; },
  splitlines: (s) => { const p = s.split(/\r\n|\n|\r/); if (p.length && p[p.length - 1] === '') p.pop(); return p; },
  join(s, [it]) { const parts = [...iter(it)]; parts.forEach((p, i) => { if (typeof p !== 'string') throw err('TypeError', `sequence item ${i}: expected str instance, ${typeName(p)} found`); }); return parts.join(s); },
  replace(s, [a, b, count]) { sarg(a, 'replace() argument 1'); sarg(b, 'replace() argument 2'); if (count == null || asInt(count) < 0) return s.split(a).join(b); let out = s, n = asInt(count), pos = 0; while (n-- > 0) { const i = out.indexOf(a, pos); if (i < 0) break; out = out.slice(0, i) + b + out.slice(i + a.length); pos = i + b.length + (a === '' ? 1 : 0); } return out; },
  startswith: (s, [p, st]) => (p instanceof PyTuple ? p.items.some((x) => s.startsWith(x, optInt(st, 0))) : s.startsWith(sarg(p, 'startswith first arg'), optInt(st, 0))),
  endswith: (s, [p]) => (p instanceof PyTuple ? p.items.some((x) => s.endsWith(x)) : s.endsWith(sarg(p, 'endswith first arg'))),
  find: (s, [sub, st]) => BigInt(s.indexOf(sarg(sub, 'argument'), optInt(st, 0))), rfind: (s, [sub]) => BigInt(s.lastIndexOf(sarg(sub, 'argument'))),
  index(s, [sub, st]) { const i = s.indexOf(sarg(sub, 'argument'), optInt(st, 0)); if (i < 0) throw err('ValueError', 'substring not found'); return BigInt(i); },
  count(s, [sub]) { sarg(sub, 'argument'); if (sub === '') return BigInt(s.length + 1); return BigInt(s.split(sub).length - 1); },
  title: (s) => s.toLowerCase().replace(/(^|[^A-Za-z])([a-z])/g, (m, a, b) => a + b.toUpperCase()),
  capitalize: (s) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s), swapcase: (s) => [...s].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join(''),
  isdigit: (s) => /^\d+$/.test(s), isnumeric: (s) => /^\d+$/.test(s), isdecimal: (s) => /^\d+$/.test(s), isalpha: (s) => /^[A-Za-z\u00c0-\uffff]+$/.test(s), isalnum: (s) => /^[A-Za-z0-9\u00c0-\uffff]+$/.test(s),
  isupper: (s) => /[A-Za-z]/.test(s) && s === s.toUpperCase(), islower: (s) => /[A-Za-z]/.test(s) && s === s.toLowerCase(), isspace: (s) => /^\s+$/.test(s),
  istitle: (s) => s !== '' && s === STR.title(s),
  zfill: (s, [w]) => { const n = asInt(w); const sign = /^[+-]/.test(s) ? s[0] : ''; return sign + s.slice(sign.length).padStart(n - sign.length, '0'); },
  center(s, [w, f]) { const n = asInt(w); const pad = Math.max(0, n - s.length); const l = Math.floor(pad / 2) + (pad % 2 && n % 2 ? 1 : 0); return (f ?? ' ').repeat(l) + s + (f ?? ' ').repeat(pad - l); },
  ljust: (s, [w, f]) => s.padEnd(asInt(w), f ?? ' '), rjust: (s, [w, f]) => s.padStart(asInt(w), f ?? ' '),
  format: (s, args, kw) => strFormat(s, args, kw),
  partition(s, [sep]) { const i = s.indexOf(sep); return new PyTuple(i < 0 ? [s, '', ''] : [s.slice(0, i), sep, s.slice(i + sep.length)]); },
  rpartition(s, [sep]) { const i = s.lastIndexOf(sep); return new PyTuple(i < 0 ? ['', '', s] : [s.slice(0, i), sep, s.slice(i + sep.length)]); },
  removeprefix: (s, [p]) => (s.startsWith(p) ? s.slice(p.length) : s), removesuffix: (s, [p]) => (p && s.endsWith(p) ? s.slice(0, -p.length) : s),
  encode: (s) => s, expandtabs: (s, [n]) => s.replace(/\t/g, ' '.repeat(optInt(n, 8))),
};
function stripChars(s, chars, mode) { let a = 0, b = s.length; if (mode & 1) while (a < b && chars.includes(s[a])) a++; if (mode & 2) while (b > a && chars.includes(s[b - 1])) b--; return s.slice(a, b); }

async function sortList(items, kw, it) {
  const key = kw.key ?? null; const rev = truthy(kw.reverse ?? false);
  const keys = [];
  for (const x of items) keys.push(key == null ? x : await it.call(key, [x]));
  const idx = items.map((_, i) => i);
  let failure = null;
  idx.sort((a, b) => { if (failure) return 0; try { const c = pyCmp(keys[a], keys[b], '<'); return c !== 0 ? (rev ? -c : c) : a - b; } catch (e) { failure = e; return 0; } });
  if (failure) throw failure;
  return idx.map((i) => items[i]);
}

const LIST = {
  append: (l, [v]) => { l.push(v); return null; },
  extend: (l, [it]) => { l.push(...iter(it)); return null; },
  insert: (l, [i, v]) => { let k = asInt(i); if (k < 0) k = Math.max(0, l.length + k); l.splice(Math.min(k, l.length), 0, v); return null; },
  pop(l, [i]) { if (!l.length) throw err('IndexError', 'pop from empty list'); let k = i == null ? l.length - 1 : asInt(i); if (k < 0) k += l.length; if (k < 0 || k >= l.length) throw err('IndexError', 'pop index out of range'); return l.splice(k, 1)[0]; },
  remove(l, [v]) { const i = l.findIndex((x) => pyEq(x, v)); if (i < 0) throw err('ValueError', 'list.remove(x): x not in list'); l.splice(i, 1); return null; },
  index(l, [v]) { const i = l.findIndex((x) => pyEq(x, v)); if (i < 0) throw err('ValueError', `${pyRepr(v)} is not in list`); return BigInt(i); },
  count: (l, [v]) => BigInt(l.filter((x) => pyEq(x, v)).length),
  async sort(l, args, kw, it) { const s = await sortList(l, kw, it); l.length = 0; l.push(...s); return null; },
  reverse: (l) => { l.reverse(); return null; }, copy: (l) => l.slice(), clear: (l) => { l.length = 0; return null; },
};
const TUPLE = { count: (t, [v]) => BigInt(t.items.filter((x) => pyEq(x, v)).length), index(t, [v]) { const i = t.items.findIndex((x) => pyEq(x, v)); if (i < 0) throw err('ValueError', 'tuple.index(x): x not in tuple'); return BigInt(i); } };
const DICT = {
  get: (d, [k, def]) => { const v = d.get(k); return v === undefined ? def ?? null : v; },
  keys: (d) => d.keys(), values: (d) => d.values(), items: (d) => d.items(),
  pop(d, [k, def]) { const v = d.get(k); if (v === undefined) { if (def !== undefined) return def; throw err('KeyError', pyRepr(k)); } d.delete(k); return v; },
  popitem(d) { const last = [...d.map.keys()].pop(); if (last === undefined) throw err('KeyError', "'popitem(): dictionary is empty'"); const [k, v] = d.map.get(last); d.map.delete(last); return new PyTuple([k, v]); },
  update(d, [o], kw) { if (o instanceof PyDict) for (const [k, v] of o.map.values()) d.set(k, v); else if (o != null) for (const pair of iter(o)) { const [k, v] = [...iter(pair)]; d.set(k, v); } for (const k of Object.keys(kw)) d.set(k, kw[k]); return null; },
  setdefault(d, [k, def]) { const v = d.get(k); if (v !== undefined) return v; d.set(k, def ?? null); return def ?? null; },
  copy(d) { const c = new PyDict(); for (const [k, v] of d.map.values()) c.set(k, v); return c; },
  clear: (d) => { d.map.clear(); return null; },
};
const SETM = {
  add: (s, [v]) => { s.add(v); return null; }, discard: (s, [v]) => { s.delete(v); return null; },
  remove(s, [v]) { if (!s.delete(v)) throw err('KeyError', pyRepr(v)); return null; },
  pop(s) { const k = s.map.keys().next(); if (k.done) throw err('KeyError', "'pop from an empty set'"); const v = s.map.get(k.value); s.map.delete(k.value); return v; },
  union: (s, others) => new PySet([...s.values(), ...others.flatMap((o) => [...iter(o)])]),
  intersection: (s, [o]) => { const b = new PySet([...iter(o)]); return new PySet(s.values().filter((x) => b.has(x))); },
  difference: (s, [o]) => { const b = new PySet([...iter(o)]); return new PySet(s.values().filter((x) => !b.has(x))); },
  issubset: (s, [o]) => { const b = new PySet([...iter(o)]); return s.values().every((x) => b.has(x)); },
  issuperset: (s, [o]) => [...iter(o)].every((x) => s.has(x)),
  update: (s, others) => { for (const o of others) for (const v of iter(o)) s.add(v); return null; },
  copy: (s) => new PySet(s.values()), clear: (s) => { s.map.clear(); return null; },
};
const FILE = {
  read(f, [n]) { needOpen(f, 'r'); const out = n == null ? f.text.slice(f.pos) : f.text.slice(f.pos, f.pos + asInt(n)); f.pos += out.length; return out; },
  readline(f) { needOpen(f, 'r'); const i = f.text.indexOf('\n', f.pos); const out = i < 0 ? f.text.slice(f.pos) : f.text.slice(f.pos, i + 1); f.pos += out.length; return out; },
  readlines(f) { needOpen(f, 'r'); return fileLines(f); },
  write(f, [s], k, it) { needOpen(f, 'w'); sarg(s, 'write() argument'); it.fileWrite(f, s); return BigInt(s.length); },
  close(f, a, k, it) { it.closeFile(f); return null; },
  __enter__: (f) => f,
};
function needOpen(f, kind) { if (f.closed) throw err('ValueError', 'I/O operation on closed file.'); if (kind === 'r' && f.mode !== 'r') throw err('OSError', 'not readable'); if (kind === 'w' && f.mode === 'r') throw err('OSError', 'not writable'); }

// ---------------------------------------------------------------------------------------------------------------
// Builtins
// ---------------------------------------------------------------------------------------------------------------
function parseInt10(s, base) {
  const t = s.trim().replace(/_/g, '');
  const m = /^([+-]?)(0[xX]|0[bB]|0[oO])?([0-9a-zA-Z]+)$/.exec(t);
  const bad = () => err('ValueError', `invalid literal for int() with base ${base}: ${strRepr(s)}`);
  if (!m) throw bad();
  let digits = m[3]; let b = base;
  if (m[2]) { const pb = { x: 16, b: 2, o: 8 }[m[2][1].toLowerCase()]; if (base !== 0 && base !== pb) throw bad(); b = pb; } else if (base === 0) b = 10;
  let v = 0n; const B = BigInt(b);
  for (const ch of digits.toLowerCase()) { const d = ch >= '0' && ch <= '9' ? ch.charCodeAt(0) - 48 : ch.charCodeAt(0) - 87; if (d < 0 || d >= b || Number.isNaN(d)) throw bad(); v = v * B + BigInt(d); }
  return m[1] === '-' ? -v : v;
}
function roundHalfEven(x) { const f = Math.floor(x); const d = x - f; if (d < 0.5) return f; if (d > 0.5) return f + 1; return f % 2 === 0 ? f : f + 1; }

const HELP_TEXT = `Welcome to Chadows Python's help utility.

This is a small Python written from scratch for Chadows 95. It has real ints
(as big as you like), floats, strings, lists, dicts, sets, tuples, slices,
f-strings, comprehensions, functions, small classes, try/except and with.

Modules:  chad  math  random  time  sys  os  json  string  this  antigravity

Try:
    >>> import chad
    >>> chad.count()
    >>> [w["name"] for w in chad.find("rag")]
    >>> chad.open("CK-007")
    >>> help(chad)

exit() or Ctrl+Z leaves. Ctrl+C interrupts.`;

function installBuiltins(it) {
  const B = it.builtins;
  const def = (name, fn, doc) => B.set(name, new PyBuiltin(name, fn, doc));
  const type = (name, make, check, doc) => { const t = new PyType(name, make, check, doc); B.set(name, t); return t; };

  def('print', async (args, kw) => {
    const sep = kw.sep == null ? ' ' : sarg(kw.sep, 'sep'), end = kw.end == null ? '\n' : sarg(kw.end, 'end');
    const parts = []; for (const a of args) parts.push(await it.str(a));
    const text = parts.join(sep) + end;
    if (kw.file instanceof PyFile) { needOpen(kw.file, 'w'); it.fileWrite(kw.file, text); } else it.host.write?.(text);
    return null;
  }, 'print(*values, sep=" ", end="\\n")\n\nPrints the values to the screen.');
  def('input', async ([prompt]) => {
    if (prompt != null) it.host.write?.(await it.str(prompt));
    if (!it.host.readLine) throw err('EOFError', 'EOF when reading a line');
    const s = await it.host.readLine('');
    if (s == null) throw err('EOFError', 'EOF when reading a line');
    return s;
  }, 'input(prompt="")\n\nReads a line from the keyboard.');
  def('len', ([v]) => {
    if (typeof v === 'string') return BigInt([...v].length);
    if (Array.isArray(v)) return BigInt(v.length); if (v instanceof PyTuple) return BigInt(v.items.length);
    if (v instanceof PyDict || v instanceof PySet) return BigInt(v.size); if (v instanceof PyRange) return BigInt(v.length);
    if (v instanceof PyInstance) { const m = v.cls.find('__len__'); if (m) return it.call(m, [v]); }
    throw err('TypeError', `object of type '${typeName(v)}' has no len()`);
  }, 'len(obj)\n\nReturn the number of items in a container.');
  type('range', (args) => {
    argc('range', args, 1, 3); const a = args.map((x) => asInt(x));
    if (a.length === 3 && a[2] === 0) throw err('ValueError', 'range() arg 3 must not be zero');
    return a.length === 1 ? new PyRange(0, a[0], 1) : new PyRange(a[0], a[1], a[2] ?? 1);
  }, (v) => v instanceof PyRange, 'range(stop) or range(start, stop[, step])');
  type('str', async (args) => (args.length ? it.str(args[0]) : ''), (v) => typeof v === 'string');
  def('repr', async ([v]) => it.repr(v));
  type('int', (args, kw) => {
    const [v, base] = args;
    if (v === undefined) return 0n;
    if (typeof v === 'bigint') return v; if (typeof v === 'boolean') return v ? 1n : 0n;
    if (typeof v === 'number') { if (!Number.isFinite(v)) throw err(Number.isNaN(v) ? 'ValueError' : 'OverflowError', Number.isNaN(v) ? 'cannot convert float NaN to integer' : 'cannot convert float infinity to integer'); return BigInt(Math.trunc(v)); }
    if (typeof v === 'string') return parseInt10(v, base != null ? asInt(base) : kw.base != null ? asInt(kw.base) : 10);
    throw err('TypeError', `int() argument must be a string, a bytes-like object or a real number, not '${typeName(v)}'`);
  }, (v) => typeof v === 'bigint' || typeof v === 'boolean');
  type('float', ([v]) => {
    if (v === undefined) return 0; if (typeof v === 'number') return v; if (typeof v === 'bigint') return Number(v); if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') { const t = v.trim().toLowerCase().replace(/_/g, ''); if (/^[+-]?(inf|infinity)$/.test(t)) return t[0] === '-' ? -Infinity : Infinity; if (t === 'nan') return NaN; if (!/^[+-]?(\d+\.?\d*([e][+-]?\d+)?|\.\d+([e][+-]?\d+)?)$/.test(t)) throw err('ValueError', `could not convert string to float: ${strRepr(v)}`); return Number(t); }
    throw err('TypeError', `float() argument must be a string or a real number, not '${typeName(v)}'`);
  }, (v) => typeof v === 'number');
  type('bool', ([v]) => truthy(v ?? false), (v) => typeof v === 'boolean');
  type('list', ([v]) => (v === undefined ? [] : [...iter(v)]), (v) => Array.isArray(v));
  type('tuple', ([v]) => new PyTuple(v === undefined ? [] : [...iter(v)]), (v) => v instanceof PyTuple);
  type('set', ([v]) => new PySet(v === undefined ? [] : [...iter(v)]), (v) => v instanceof PySet);
  type('dict', ([v], kw) => {
    const d = new PyDict();
    if (v instanceof PyDict) for (const [k, x] of v.map.values()) d.set(k, x);
    else if (v !== undefined) { let i = 0; for (const pair of iter(v)) { const kv = [...iter(pair)]; if (kv.length !== 2) throw err('ValueError', `dictionary update sequence element #${i} has length ${kv.length}; 2 is required`); d.set(kv[0], kv[1]); i++; } }
    for (const k of Object.keys(kw)) d.set(k, kw[k]);
    return d;
  }, (v) => v instanceof PyDict);
  type('object', () => new PyInstance(new PyClass('object', null, new Map())), () => true);
  type('type', ([v]) => {
    if (v instanceof PyInstance) return v.cls; if (v instanceof PyExc) return v.cls;
    const n = typeName(v); return B.get(n) instanceof PyType ? B.get(n) : new PyType(n, () => { throw err('TypeError', `cannot create '${n}' instances`); }, () => false);
  }, (v) => v instanceof PyType || v instanceof PyClass || v instanceof PyExcClass);
  def('isinstance', ([v, t]) => {
    const one = (c) => {
      if (c instanceof PyType) return c.check(v);
      if (c instanceof PyClass) { if (!(v instanceof PyInstance)) return false; for (let k = v.cls; k; k = k.base) if (k === c) return true; return false; }
      if (c instanceof PyExcClass) return v instanceof PyExc && v.cls.isSub(c);
      throw err('TypeError', 'isinstance() arg 2 must be a type, a tuple of types, or a union');
    };
    return t instanceof PyTuple ? t.items.some(one) : one(t);
  });
  def('abs', ([v]) => { if (typeof v === 'bigint') return v < 0n ? -v : v; if (typeof v === 'number') return Math.abs(v); if (typeof v === 'boolean') return v ? 1n : 0n; throw err('TypeError', `bad operand type for abs(): '${typeName(v)}'`); });
  def('round', ([v, nd]) => {
    if (!isNumLike(v)) throw err('TypeError', `type ${typeName(v)} doesn't define __round__ method`);
    if (typeof v !== 'number') { const x = num(v); if (nd == null || asInt(nd) >= 0) return x; const p = 10n ** BigInt(-asInt(nd)); const half = p / 2n; const r = ((x % p) + p) % p; let base = x - r; if (r > half || (r === half && (base / p) % 2n !== 0n)) base += p; return base; }
    if (nd == null) { if (!Number.isFinite(v)) throw err(Number.isNaN(v) ? 'ValueError' : 'OverflowError', 'cannot convert float to integer'); return BigInt(roundHalfEven(v)); }
    const n = asInt(nd); if (!Number.isFinite(v)) return v;
    if (n >= 0 && n < 16) { const s = Number(v.toFixed(n)); const scaled = v * 10 ** n; if (Math.abs(scaled - Math.trunc(scaled)) === 0.5) return roundHalfEven(scaled) / 10 ** n; return s; }
    const p = 10 ** n; return roundHalfEven(v * p) / p;
  });
  def('sum', ([itv, start]) => { let acc = start ?? 0n; for (const x of iter(itv)) { if (typeof x === 'string') throw err('TypeError', "unsupported operand type(s) for +: 'int' and 'str'"); acc = it.binop('+', acc, x); } return acc; });
  const minmax = (name, dir) => def(name, async (args, kw) => {
    let items = args.length === 1 ? [...iter(args[0])] : args;
    if (!items.length) { if ('default' in kw) return kw.default; throw err('ValueError', `${name}() iterable argument is empty`); }
    if (!args.length) throw err('TypeError', `${name} expected at least 1 argument, got 0`);
    let best = items[0], bk = kw.key ? await it.call(kw.key, [best]) : best;
    for (let i = 1; i < items.length; i++) { const k = kw.key ? await it.call(kw.key, [items[i]]) : items[i]; if (pyCmp(k, bk, dir > 0 ? '>' : '<') * dir > 0) { best = items[i]; bk = k; } }
    return best;
  });
  minmax('min', -1); minmax('max', 1);
  def('sorted', async ([itv], kw) => sortList([...iter(itv)], kw, it));
  def('reversed', ([v]) => { if (v instanceof PyDict) return new PyIter(v.keys().reverse(), 'reversed'); if (v instanceof PySet) throw err('TypeError', "'set' object is not reversible"); return new PyIter([...iter(v)].reverse(), 'reversed'); });
  def('enumerate', ([v, start], kw) => { let i = BigInt(asInt(start ?? kw.start ?? 0n)); const src = iter(v); return new PyIter((function* gen() { for (const x of src) yield new PyTuple([i++, x]); }()), 'enumerate'); });
  def('zip', (args) => { const its = args.map((a) => iter(a)[Symbol.iterator]()); return new PyIter((function* gen() { if (!its.length) return; for (;;) { const row = []; for (const i of its) { const r = i.next(); if (r.done) return; row.push(r.value); } yield new PyTuple(row); } }()), 'zip'); });
  def('map', async ([fn, ...its]) => { const cols = its.map((a) => [...iter(a)]); const n = Math.min(...cols.map((c) => c.length)); const out = []; for (let i = 0; i < n; i++) out.push(await it.call(fn, cols.map((c) => c[i]))); return new PyIter(out, 'map'); });
  def('filter', async ([fn, itv]) => { const out = []; for (const x of iter(itv)) if (truthy(fn == null ? x : await it.call(fn, [x]))) out.push(x); return new PyIter(out, 'filter'); });
  def('any', ([v]) => { for (const x of iter(v)) if (truthy(x)) return true; return false; });
  def('all', ([v]) => { for (const x of iter(v)) if (!truthy(x)) return false; return true; });
  def('iter', ([v]) => (v instanceof PyIter ? v : new PyIter(iter(v), 'iterator')));
  def('next', ([v, d]) => { if (!(v instanceof PyIter)) throw err('TypeError', `'${typeName(v)}' object is not an iterator`); const r = v.it.next(); if (r.done) { if (d !== undefined) return d; throw err('StopIteration', ''); } return r.value; });
  def('chr', ([v]) => { const n = asInt(v); if (n < 0 || n > 0x10ffff) throw err('ValueError', 'chr() arg not in range(0x110000)'); return String.fromCodePoint(n); });
  def('ord', ([v]) => { if (typeof v !== 'string' || [...v].length !== 1) throw err('TypeError', `ord() expected a character, but string of length ${typeof v === 'string' ? v.length : 0} found`); return BigInt(v.codePointAt(0)); });
  def('divmod', ([a, b]) => new PyTuple([it.binop('//', a, b), it.binop('%', a, b)]));
  def('pow', ([a, b, m]) => { if (m == null) return it.binop('**', a, b); let base = num(a) % num(m), e = num(b), mod = num(m), r = 1n; while (e > 0n) { if (e & 1n) r = (r * base) % mod; base = (base * base) % mod; e >>= 1n; } return r; });
  def('hex', ([v]) => { const x = num(v); return (x < 0n ? '-0x' : '0x') + (x < 0n ? -x : x).toString(16); });
  def('bin', ([v]) => { const x = num(v); return (x < 0n ? '-0b' : '0b') + (x < 0n ? -x : x).toString(2); });
  def('oct', ([v]) => { const x = num(v); return (x < 0n ? '-0o' : '0o') + (x < 0n ? -x : x).toString(8); });
  def('callable', ([v]) => v instanceof PyFunc || v instanceof PyBuiltin || v instanceof PyType || v instanceof PyClass || v instanceof PyMethod || v instanceof PyExcClass);
  def('id', ([v]) => BigInt(typeof v === 'object' && v !== null ? idOf(v) : 0x1995));
  def('hash', ([v]) => { const k = hashKey(v); let h = 0; for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0; return BigInt(h); });
  def('getattr', ([o, n, d]) => { try { return it.getAttr(o, n); } catch (e) { if (d !== undefined && e instanceof PyErr && e.pyType === 'AttributeError') return d; throw e; } });
  def('hasattr', ([o, n]) => { try { it.getAttr(o, n); return true; } catch { return false; } });
  def('setattr', ([o, n, v]) => { it.setAttr(o, n, v); return null; });
  def('dir', ([o]) => {
    if (o === undefined) return [...it.globals.vars.keys()].sort();
    if (o instanceof PyModule) return [...o.attrs.keys()].sort();
    if (o instanceof PyInstance) return [...new Set([...o.attrs.keys(), ...o.cls.attrs.keys()])].sort();
    const table = typeof o === 'string' ? STR : Array.isArray(o) ? LIST : o instanceof PyDict ? DICT : o instanceof PySet ? SETM : o instanceof PyTuple ? TUPLE : {};
    return Object.keys(table).sort();
  });
  def('open', ([path, mode], kw) => {
    sarg(path, 'open() path'); const m = (mode ?? kw.mode ?? 'r').replace(/[tb+]/g, '') || 'r';
    if (!['r', 'w', 'a'].includes(m)) throw err('ValueError', `invalid mode: '${mode}'`);
    if (!it.host.readFile) throw err('OSError', 'no filesystem attached');
    if (m === 'r') return new PyFile(path, 'r', it.host.readFile(path));
    if (!it.host.writeFile) throw err('OSError', 'read-only filesystem');
    it.host.writeFile(path, '', m === 'a');          // creates or truncates now, so a PermissionError surfaces at open()
    return new PyFile(path, m, '');
  }, 'open(path, mode="r")\n\nOpens a file on the Chadows drive. Modes: r, w, a.');
  def('help', async ([o]) => {
    const w = (s) => it.host.write?.(s + '\n');
    if (o === undefined) { w(HELP_TEXT); return null; }
    if (o instanceof PyModule) { w(`Help on module ${o.name}:\n\nNAME\n    ${o.name}\n`); if (o.doc) w(`DESCRIPTION\n${o.doc.split('\n').map((l) => '    ' + l).join('\n')}\n`); w('CONTENTS\n' + [...o.attrs.keys()].filter((k) => !k.startsWith('_')).map((k) => { const v = o.attrs.get(k); const d = v?.doc ? v.doc.split('\n')[0] : pyRepr(v).slice(0, 56); return `    ${k.padEnd(14)} ${d}`; }).join('\n')); return null; }
    if (o instanceof PyBuiltin || o instanceof PyType) { w(`Help on built-in ${o instanceof PyType ? 'class' : 'function'} ${o.name}:\n\n${o.doc || o.name + '(...)'}`); return null; }
    if (o instanceof PyFunc) { w(`Help on function ${o.name}:\n\n${o.name}(${o.params.map((p) => (p.kind === 'star' ? '*' : p.kind === 'dstar' ? '**' : '') + p.name + (p.has ? '=' + pyRepr(p.default) : '')).join(', ')})` + (o.doc ? '\n    ' + o.doc.trim() : '')); return null; }
    if (typeof o === 'string' && it.modules.has(o)) return it.call(B.get('help'), [it.modules.get(o)]);
    w(`Help on ${typeName(o)} object:\n\n${await it.repr(o)}`);
    return null;
  });
  const quit = (name) => { const q = new PyBuiltin(name, ([code]) => { throw err('SystemExit', '', { exitCode: code == null ? 0 : typeof code === 'bigint' ? Number(code) : 1 }); }); q.replText = `Use ${name}() or Ctrl-Z plus Return to exit`; B.set(name, q); };
  quit('exit'); quit('quit');
  def('super', () => {
    const frame = it.stack[it.stack.length - 1]; const f = frame?.fn;
    if (!f?.owner) throw err('RuntimeError', 'super(): no arguments');
    const base = f.owner.base; const self = frame.self; const proxy = new PyModule('super', new Map());
    proxy.attrs = { has: (n) => !!base?.find(n) || n === '__init__', get: (n) => { const v = base?.find(n); if (v instanceof PyFunc) return new PyMethod(self, v); if (v === undefined && n === '__init__') return new PyBuiltin('__init__', () => null); return v; }, keys: () => [] };
    return proxy;
  });
  for (const [name, cls] of Object.entries(EXC)) B.set(name, cls);
  B.set('NotImplemented', null);
  B.set('__build__', 'chadows');
}

// ---------------------------------------------------------------------------------------------------------------
// Standard modules
// ---------------------------------------------------------------------------------------------------------------
const mod = (name, obj, doc) => new PyModule(name, new Map(Object.entries(obj)), doc);
const bi = (name, fn, doc) => new PyBuiltin(name, fn, doc);
const fl = (v) => { if (!isNumLike(v)) throw err('TypeError', `must be real number, not ${typeName(v)}`); return Number(num(v)); };
function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const ZEN_OF_CHAD = `The Zen of Chad, by Chad Keith

Shipped beats perfect. Perfect beats a slide deck about it.
A README that lies is worse than no README.
If the demo needs a disclaimer, the disclaimer is the demo.
Automate it the third time. Complain about it the first two.
Logs, or it didn't happen.
The model is not the product. The plumbing is the product.
Local first. Cloud when it has earned it.
Every dashboard is a confession about what nobody checks.
Name things for what they do. Then name them something funnier.
Read the diff before you approve the diff.
One obvious way to do it, and it had better have a rollback.
Secrets live in a vault, not in a screenshot.
If it's hard to explain, the meeting will run long.
If it's easy to explain, somebody will still schedule the meeting.
Ask the agent to do the boring part. Check the boring part.
Backups are one honking great idea -- make two.
It worked on my machine. This is my machine.`;

const KNOWN_MODULES = new Set(['math', 'random', 'time', 'sys', 'os', 'json', 'string', 'this', 'antigravity', 'chad']);
const STD_MODULES = {
  math: () => mod('math', {
    pi: Math.PI, e: Math.E, tau: Math.PI * 2, inf: Infinity, nan: NaN,
    sqrt: bi('sqrt', ([x]) => { const v = fl(x); if (v < 0) throw err('ValueError', 'math domain error'); return Math.sqrt(v); }, 'sqrt(x)\n\nSquare root.'),
    floor: bi('floor', ([x]) => BigInt(Math.floor(fl(x)))), ceil: bi('ceil', ([x]) => BigInt(Math.ceil(fl(x)))), trunc: bi('trunc', ([x]) => BigInt(Math.trunc(fl(x)))),
    sin: bi('sin', ([x]) => Math.sin(fl(x))), cos: bi('cos', ([x]) => Math.cos(fl(x))), tan: bi('tan', ([x]) => Math.tan(fl(x))), atan: bi('atan', ([x]) => Math.atan(fl(x))), atan2: bi('atan2', ([y, x]) => Math.atan2(fl(y), fl(x))),
    exp: bi('exp', ([x]) => Math.exp(fl(x))), log: bi('log', ([x, b]) => { const v = fl(x); if (v <= 0) throw err('ValueError', 'math domain error'); return b == null ? Math.log(v) : Math.log(v) / Math.log(fl(b)); }),
    log2: bi('log2', ([x]) => Math.log2(fl(x))), log10: bi('log10', ([x]) => Math.log10(fl(x))), pow: bi('pow', ([a, b]) => fl(a) ** fl(b)), fabs: bi('fabs', ([x]) => Math.abs(fl(x))),
    hypot: bi('hypot', (a) => Math.hypot(...a.map(fl))), degrees: bi('degrees', ([x]) => (fl(x) * 180) / Math.PI), radians: bi('radians', ([x]) => (fl(x) * Math.PI) / 180),
    isnan: bi('isnan', ([x]) => Number.isNaN(fl(x))), isinf: bi('isinf', ([x]) => !Number.isFinite(fl(x)) && !Number.isNaN(fl(x))),
    factorial: bi('factorial', ([x]) => { const n = asInt(x); if (n < 0) throw err('ValueError', 'factorial() not defined for negative values'); if (n > 3000) throw err('OverflowError', 'factorial() argument is too large for a 486'); let r = 1n; for (let i = 2n; i <= BigInt(n); i++) r *= i; return r; }),
    gcd: bi('gcd', ([a, b]) => { let x = num(a), y = num(b); x = x < 0n ? -x : x; y = y < 0n ? -y : y; while (y) [x, y] = [y, x % y]; return x; }),
  }, 'Mathematical functions. The trig is real; the FPU is imaginary.'),
  random: () => {
    let rnd = Math.random;
    return mod('random', {
      seed: bi('seed', ([s]) => { rnd = s == null ? Math.random : mulberry(Number(BigInt.asUintN(32, typeof s === 'bigint' ? s : BigInt([...pyStr(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7))))); return null; }),
      random: bi('random', () => rnd()), uniform: bi('uniform', ([a, b]) => fl(a) + (fl(b) - fl(a)) * rnd()),
      randint: bi('randint', ([a, b]) => { const lo = asInt(a), hi = asInt(b); if (hi < lo) throw err('ValueError', 'empty range for randrange()'); return BigInt(lo + Math.floor(rnd() * (hi - lo + 1))); }),
      randrange: bi('randrange', (args) => { const r = args.length === 1 ? new PyRange(0, asInt(args[0]), 1) : new PyRange(asInt(args[0]), asInt(args[1]), args[2] == null ? 1 : asInt(args[2])); if (!r.length) throw err('ValueError', 'empty range for randrange()'); return BigInt(r.start + Math.floor(rnd() * r.length) * r.step); }),
      choice: bi('choice', ([s]) => { const a = [...iter(s)]; if (!a.length) throw err('IndexError', 'Cannot choose from an empty sequence'); return a[Math.floor(rnd() * a.length)]; }),
      shuffle: bi('shuffle', ([l]) => { if (!Array.isArray(l)) throw err('TypeError', 'shuffle() needs a list'); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return null; }),
      sample: bi('sample', ([s, k]) => { const a = [...iter(s)]; const n = asInt(k); if (n > a.length || n < 0) throw err('ValueError', 'Sample larger than population or is negative'); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); }),
    }, 'Random numbers. Seedable, like everything else here.');
  },
  time: (it) => mod('time', {
    time: bi('time', () => Date.now() / 1000), perf_counter: bi('perf_counter', () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000),
    sleep: bi('sleep', async ([s]) => { const sec = Math.max(0, Math.min(30, fl(s))); if (it.host.sleep) await it.host.sleep(sec); else await new Promise((r) => setTimeout(r, sec * 1000)); it.lastYield = Date.now(); return null; }, 'sleep(seconds)\n\nWaits. Capped at 30 seconds because nobody has that kind of time.'),
    strftime: bi('strftime', ([f]) => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return String(f).replace(/%([YmdHMSyjaAbB%])/g, (m, c) => ({ Y: d.getFullYear(), m: p(d.getMonth() + 1), d: p(d.getDate()), H: p(d.getHours()), M: p(d.getMinutes()), S: p(d.getSeconds()), y: p(d.getFullYear() % 100), a: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()], A: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()], b: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()], B: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()], j: '001', '%': '%' }[c])); }),
  }, 'Time. There is never enough of it.'),
  sys: (it) => mod('sys', {
    argv: (it.host.argv || ['']).slice(), version: '3.11.95 (chadows, Aug 24 1995, 09:00:00) [CK-486 32 bit]', platform: 'chadows95', maxsize: 2n ** 31n - 1n,
    path: ['', 'C:\\Program Files\\Python\\Lib'], version_info: new PyTuple([3n, 11n, 95n, 'final', 0n]),
    exit: bi('exit', ([code]) => { throw err('SystemExit', '', { exitCode: code == null ? 0 : typeof code === 'bigint' ? Number(code) : 1 }); }),
    getrecursionlimit: bi('getrecursionlimit', () => BigInt(MAX_DEPTH)),
  }, 'System-specific parameters. The system is a 486.'),
  os: (it) => {
    const h = it.host;
    const path = mod('os.path', {
      exists: bi('exists', ([p]) => !!h.exists?.(sarg(p, 'path'))), isdir: bi('isdir', ([p]) => h.exists?.(p) === 'dir'), isfile: bi('isfile', ([p]) => h.exists?.(p) === 'file'),
      join: bi('join', (parts) => parts.map((p) => sarg(p, 'path')).reduce((a, b) => (/^[A-Za-z]:|^[\\/]/.test(b) || !a ? b : a.replace(/[\\/]+$/, '') + '\\' + b), '')),
      basename: bi('basename', ([p]) => sarg(p, 'path').split(/[\\/]/).pop()), dirname: bi('dirname', ([p]) => sarg(p, 'path').split(/[\\/]/).slice(0, -1).join('\\')),
      splitext: bi('splitext', ([p]) => { const i = p.lastIndexOf('.'); return new PyTuple(i > 0 && !/[\\/]/.test(p.slice(i)) ? [p.slice(0, i), p.slice(i)] : [p, '']); }),
    });
    return mod('os', {
      name: 'nt', sep: '\\', linesep: '\r\n', path,
      getcwd: bi('getcwd', () => h.cwd?.() ?? 'C:\\'),
      listdir: bi('listdir', ([p]) => { if (!h.listDir) throw err('OSError', 'no filesystem attached'); return h.listDir(p ?? '.'); }),
      getenv: bi('getenv', ([k, d]) => h.getenv?.(sarg(k, 'key')) ?? d ?? null),
      system: bi('system', () => { throw err('PermissionError', "[Errno 13] the shell is right there; you don't need os.system"); }),
    }, 'Operating system interface. The operating system is Chadows 95.');
  },
  json: () => mod('json', {
    dumps: bi('dumps', ([v], kw) => JSON.stringify(toJs(v), null, kw.indent != null ? asInt(kw.indent) : undefined)?.replace(/,(?=\S)/g, kw.indent != null ? ',' : ', ').replace(/":(?=\S)/g, '": ') ?? 'null'),
    loads: bi('loads', ([s]) => { try { return toPy(JSON.parse(sarg(s, 'the JSON object'))); } catch (e) { throw err('ValueError', 'Expecting value: ' + String(e.message).slice(0, 60)); } }),
  }, 'JSON encoder and decoder.'),
  string: () => mod('string', { ascii_lowercase: 'abcdefghijklmnopqrstuvwxyz', ascii_uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ascii_letters: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', punctuation: '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~', whitespace: ' \t\n\r\x0b\x0c' }),
  this: (it) => { it.host.write?.(ZEN_OF_CHAD + '\n'); return mod('this', { s: ZEN_OF_CHAD }, 'The Zen of Chad.'); },
  antigravity: (it) => {
    it.host.write?.('You are now hovering about two centimetres above the desk chair.\nThe gnome has seen better. Flying is not on the works list -- yet. Try:  import chad\n');
    return mod('antigravity', { fly: bi('fly', () => 'Still hovering. Still two centimetres.') }, 'Mostly a joke about a comic.');
  },
};

// ---------------------------------------------------------------------------------------------------------------
// Tracebacks
// ---------------------------------------------------------------------------------------------------------------
export function formatTraceback(e, sources = new Map()) {
  if (!(e instanceof PyErr)) return `SystemError: ${e?.message || e}\n`;
  if (e.syntax) {
    const s = e.syntax; const text = s.text ?? ''; const lead = text.length - text.trimStart().length;
    let out = `  File "${s.file}", line ${s.line}\n`;
    if (text.trim()) out += `    ${text.trim()}\n    ${' '.repeat(Math.max(0, Math.min(s.col, text.length) - lead))}^\n`;
    return out + `${e.pyType}: ${e.pyMsg}\n`;
  }
  let out = 'Traceback (most recent call last):\n';
  const frames = e.trace || []; let i = 0;
  while (i < frames.length) {
    const f = frames[i]; let rep = 0;
    while (i + rep + 1 < frames.length && frames[i + rep + 1].name === f.name && frames[i + rep + 1].line === f.line && frames[i + rep + 1].file === f.file) rep++;
    const line = (n) => { let s = `  File "${f.file}", line ${f.line}, in ${f.name}\n`; const src = sources.get(f.file)?.[f.line - 1]; if (src && f.file !== '<stdin>' && f.file !== '<string>') s += `    ${src.trim()}\n`; return s.repeat(n); };
    if (rep > 3) { out += line(3) + `  [Previous line repeated ${rep - 2} more times]\n`; } else out += line(rep + 1);
    i += rep + 1;
  }
  return out + (e.pyMsg !== '' && e.pyMsg != null ? `${e.pyType}: ${e.pyMsg}\n` : `${e.pyType}\n`);
}
