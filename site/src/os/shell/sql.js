// A toy SQL engine for the sqlite3 prompt: SELECT over in-memory tables. Pure (runs in Node for tests). Never eval.
//
//   runSql('SELECT category, count(*) FROM works GROUP BY category ORDER BY 2 DESC LIMIT 5', tables)
//       → { columns: ['category', 'count(*)'], rows: [[...], ...] }      throws SqlError
//   tables = { works: { columns: ['id', 'name', ...], rows: [{ id, name, ... }, ...], sql: 'CREATE TABLE ...' } }
//   formatResult(result, { mode: 'column' | 'list' | 'csv' | 'line' | 'table' | 'box' | 'markdown', headers, width })
//
// Supported: column lists, *, aliases, DISTINCT, count/sum/avg/min/max/group_concat, scalar functions (length, upper,
// lower, substr, replace, trim, abs, round, coalesce, ifnull, instr, typeof), arithmetic, ||, WHERE with = == != <> <
// > <= >= LIKE GLOB IN BETWEEN IS [NOT] NULL AND OR NOT, GROUP BY, HAVING, ORDER BY (expr | alias | position)
// [ASC | DESC], LIMIT n [OFFSET m]. Anything that writes is refused: the works are read-only.

export class SqlError extends Error {}
const fail = (msg) => { throw new SqlError(msg); };

const KW = new Set(['SELECT', 'FROM', 'WHERE', 'GROUP', 'BY', 'ORDER', 'LIMIT', 'OFFSET', 'AND', 'OR', 'NOT', 'LIKE', 'GLOB', 'IN', 'IS', 'NULL', 'AS', 'ASC', 'DESC',
  'DISTINCT', 'HAVING', 'BETWEEN', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'ALL']);
const AGG = new Set(['count', 'sum', 'avg', 'min', 'max', 'group_concat', 'total']);

export function tokenizeSql(src) {
  const toks = []; let i = 0; const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '-' && src[i + 1] === '-') { while (i < n && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (ch === "'") { let j = i + 1, s = ''; for (;;) { if (j >= n) fail('unrecognized token: "' + src.slice(i, i + 12) + '"'); if (src[j] === "'") { if (src[j + 1] === "'") { s += "'"; j += 2; continue; } break; } s += src[j++]; } toks.push({ t: 'str', v: s, raw: src.slice(i, j + 1) }); i = j + 1; continue; }
    if (ch === '"' || ch === '`' || ch === '[') { const close = ch === '[' ? ']' : ch; const j = src.indexOf(close, i + 1); if (j < 0) fail('unrecognized token: "' + src.slice(i, i + 12) + '"'); toks.push({ t: 'id', v: src.slice(i + 1, j), raw: src.slice(i, j + 1), quoted: ch === '"' }); i = j + 1; continue; }
    const num = /^(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)/.exec(src.slice(i));
    if (num) { toks.push({ t: 'num', v: Number(num[1]), raw: num[1] }); i += num[1].length; continue; }
    const id = /^[A-Za-z_][\w$]*/.exec(src.slice(i));
    if (id) { const up = id[0].toUpperCase(); toks.push(KW.has(up) ? { t: 'kw', v: up, raw: id[0] } : { t: 'id', v: id[0], raw: id[0] }); i += id[0].length; continue; }
    const op = ['<>', '!=', '<=', '>=', '==', '||', '<', '>', '=', '(', ')', ',', '*', '+', '-', '/', '%', '.', ';'].find((o) => src.startsWith(o, i));
    if (!op) fail(`unrecognized token: "${ch}"`);
    toks.push({ t: 'op', v: op, raw: op }); i += op.length;
  }
  return toks;
}

class P {
  constructor(src) { this.toks = tokenizeSql(src); this.p = 0; }
  get t() { return this.toks[this.p]; }
  near() { const t = this.t; fail(t ? `near "${t.raw}": syntax error` : 'incomplete input'); }
  kw(v) { const t = this.t; if (t && t.t === 'kw' && t.v === v) { this.p++; return true; } return false; }
  op(v) { const t = this.t; if (t && t.t === 'op' && t.v === v) { this.p++; return true; } return false; }
  peekOp(v) { const t = this.t; return !!t && t.t === 'op' && t.v === v; }
  peekKw(v) { const t = this.t; return !!t && t.t === 'kw' && t.v === v; }
  needKw(v) { if (!this.kw(v)) this.near(); }
  needOp(v) { if (!this.op(v)) this.near(); }

  select() {
    this.needKw('SELECT');
    const q = { distinct: false, cols: [], from: null, where: null, group: [], having: null, order: [], limit: null, offset: 0 };
    if (this.kw('DISTINCT')) q.distinct = true; else this.kw('ALL');
    do {
      if (this.op('*')) { q.cols.push({ star: true }); continue; }
      const start = this.p; const expr = this.expr(); const text = this.toks.slice(start, this.p).map((t) => t.raw).join(' ').replace(/ ?([(),.]) ?/g, '$1').replace(/,/g, ', ');
      let alias = null;
      if (this.kw('AS')) { const t = this.t; if (!t || (t.t !== 'id' && t.t !== 'str')) this.near(); alias = t.v; this.p++; }
      else if (this.t && this.t.t === 'id') { alias = this.t.v; this.p++; }
      q.cols.push({ expr, alias, text });
    } while (this.op(','));
    if (this.kw('FROM')) { const t = this.t; if (!t || t.t !== 'id') this.near(); q.from = t.v; this.p++; if (this.kw('AS')) this.p++; else if (this.t && this.t.t === 'id') this.p++; if (this.peekOp(',') || (this.t && this.t.t === 'id' && /^(join|inner|left|cross|natural)$/i.test(this.t.v))) fail('joins are not supported: there is exactly one table and it has everything'); }
    if (this.kw('WHERE')) q.where = this.expr();
    if (this.kw('GROUP')) { this.needKw('BY'); do { q.group.push(this.expr()); } while (this.op(',')); if (this.kw('HAVING')) q.having = this.expr(); }
    if (this.kw('ORDER')) { this.needKw('BY'); do { const e = this.expr(); let desc = false; if (this.kw('DESC')) desc = true; else this.kw('ASC'); q.order.push({ e, desc }); } while (this.op(',')); }
    if (this.kw('LIMIT')) {
      const a = this.expr();
      if (this.kw('OFFSET')) { q.limit = a; q.offset = this.expr(); } else if (this.op(',')) { q.offset = a; q.limit = this.expr(); } else q.limit = a;
    }
    this.op(';');
    if (this.t) this.near();
    return q;
  }

  expr() { return this.or(); }
  or() { let l = this.and(); while (this.kw('OR')) l = { t: 'or', l, r: this.and() }; return l; }
  and() { let l = this.not(); while (this.kw('AND')) l = { t: 'and', l, r: this.not() }; return l; }
  not() { if (this.kw('NOT')) return { t: 'not', e: this.not() }; return this.cmp(); }
  cmp() {
    let l = this.add();
    for (;;) {
      const t = this.t; if (!t) break;
      if (t.t === 'op' && ['=', '==', '!=', '<>', '<', '>', '<=', '>='].includes(t.v)) { this.p++; l = { t: 'cmp', op: t.v === '==' ? '=' : t.v === '<>' ? '!=' : t.v, l, r: this.add() }; continue; }
      if (t.t === 'kw' && t.v === 'IS') { this.p++; const neg = this.kw('NOT'); if (this.kw('NULL')) l = { t: 'isnull', e: l, neg }; else l = { t: 'cmp', op: neg ? '!=' : '=', l, r: this.add(), is: true }; continue; }
      let neg = false; const save = this.p;
      if (t.t === 'kw' && t.v === 'NOT') { this.p++; neg = true; }
      if (this.kw('LIKE')) { l = { t: 'like', e: l, pat: this.add(), neg }; continue; }
      if (this.kw('GLOB')) { l = { t: 'glob', e: l, pat: this.add(), neg }; continue; }
      if (this.kw('IN')) { this.needOp('('); const list = []; if (!this.peekOp(')')) do { list.push(this.expr()); } while (this.op(',')); this.needOp(')'); l = { t: 'in', e: l, list, neg }; continue; }
      if (this.kw('BETWEEN')) { const lo = this.add(); this.needKw('AND'); const hi = this.add(); l = { t: 'between', e: l, lo, hi, neg }; continue; }
      this.p = save; break;
    }
    return l;
  }
  add() { let l = this.mul(); for (;;) { if (this.op('+')) l = { t: 'bin', op: '+', l, r: this.mul() }; else if (this.op('-')) l = { t: 'bin', op: '-', l, r: this.mul() }; else if (this.op('||')) l = { t: 'bin', op: '||', l, r: this.mul() }; else break; } return l; }
  mul() { let l = this.unary(); for (;;) { if (this.op('*')) l = { t: 'bin', op: '*', l, r: this.unary() }; else if (this.op('/')) l = { t: 'bin', op: '/', l, r: this.unary() }; else if (this.op('%')) l = { t: 'bin', op: '%', l, r: this.unary() }; else break; } return l; }
  unary() { if (this.op('-')) return { t: 'neg', e: this.unary() }; if (this.op('+')) return this.unary(); return this.atom(); }
  atom() {
    const t = this.t; if (!t) fail('incomplete input');
    if (t.t === 'num' || t.t === 'str') { this.p++; return { t: 'lit', v: t.v }; }
    if (t.t === 'kw' && t.v === 'NULL') { this.p++; return { t: 'lit', v: null }; }
    if (t.t === 'kw' && t.v === 'CASE') {
      this.p++; const whens = []; let base = null, els = null;
      if (!this.peekKw('WHEN')) base = this.expr();
      while (this.kw('WHEN')) { const c = this.expr(); this.needKw('THEN'); whens.push([c, this.expr()]); }
      if (this.kw('ELSE')) els = this.expr();
      this.needKw('END');
      return { t: 'case', base, whens, els };
    }
    if (t.t === 'op' && t.v === '(') { this.p++; const e = this.expr(); this.needOp(')'); return e; }
    if (t.t === 'id') {
      this.p++;
      if (this.op('(')) {
        const name = t.v.toLowerCase(); const f = { t: 'fn', name, args: [], star: false, distinct: false };
        if (this.op('*')) f.star = true; else if (!this.peekOp(')')) { if (this.kw('DISTINCT')) f.distinct = true; do { f.args.push(this.expr()); } while (this.op(',')); }
        this.needOp(')');
        return f;
      }
      if (this.op('.')) { const c = this.t; if (!c || c.t !== 'id') this.near(); this.p++; return { t: 'col', name: c.v }; }
      return { t: 'col', name: t.v, quoted: t.quoted };
    }
    this.near(); return null;
  }
}

export function parseSql(src) { return new P(src).select(); }

// --- evaluation --------------------------------------------------------------------------------------------------
const typeRank = (v) => (v === null || v === undefined ? 0 : typeof v === 'number' ? 1 : 2);
export function sqlCompare(a, b) {
  const ra = typeRank(a), rb = typeRank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 0) return 0;
  return a < b ? -1 : a > b ? 1 : 0;
}
const numeric = (v) => { if (typeof v === 'number') return v; if (v == null) return null; const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const truth = (v) => (v == null ? null : typeof v === 'number' ? v !== 0 : numeric(v) !== 0);
function likeRe(pat, glob) {
  let re = '';
  for (const ch of String(pat)) {
    if (!glob && ch === '%') re += '[\\s\\S]*'; else if (!glob && ch === '_') re += '[\\s\\S]';
    else if (glob && ch === '*') re += '[\\s\\S]*'; else if (glob && ch === '?') re += '[\\s\\S]';
    else re += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$', glob ? '' : 'i');
}
const hasAgg = (e) => !!e && typeof e === 'object' && ((e.t === 'fn' && AGG.has(e.name) && (e.name !== 'min' && e.name !== 'max' || e.args.length < 2)) || Object.values(e).some((v) => (Array.isArray(v) ? v.some((x) => (Array.isArray(x) ? x.some(hasAgg) : hasAgg(x))) : typeof v === 'object' && hasAgg(v))));

function makeEval(table) {
  const colIndex = new Map(table.columns.map((c) => [c.toLowerCase(), c]));
  const resolve = (name, quoted) => { const c = colIndex.get(name.toLowerCase()); if (c) return c; if (name.toLowerCase() === 'rowid') return '__rowid'; if (quoted) return null; return fail(`no such column: ${name}`); };
  function ev(e, row, group) {
    switch (e.t) {
      case 'lit': return e.v;
      case 'col': { const c = resolve(e.name, e.quoted); if (c === null) return e.name; return row ? row[c] ?? null : null; }
      case 'neg': { const v = numeric(ev(e.e, row, group)); return v == null ? null : -v; }
      case 'bin': {
        const a = ev(e.l, row, group), b = ev(e.r, row, group);
        if (e.op === '||') return a == null || b == null ? null : String(a) + String(b);
        const x = numeric(a), y = numeric(b); if (x == null || y == null) return null;
        switch (e.op) { case '+': return x + y; case '-': return x - y; case '*': return x * y; case '/': if (y === 0) return null; return Number.isInteger(x) && Number.isInteger(y) ? Math.trunc(x / y) : x / y; default: return y === 0 ? null : x % y; }
      }
      case 'cmp': {
        const a = ev(e.l, row, group), b = ev(e.r, row, group);
        if (a == null || b == null) return e.is ? ((a == null && b == null) === (e.op === '=') ? 1 : 0) : null;
        const c = sqlCompare(a, b);
        switch (e.op) { case '=': return c === 0 ? 1 : 0; case '!=': return c !== 0 ? 1 : 0; case '<': return c < 0 ? 1 : 0; case '>': return c > 0 ? 1 : 0; case '<=': return c <= 0 ? 1 : 0; default: return c >= 0 ? 1 : 0; }
      }
      case 'and': { const a = truth(ev(e.l, row, group)); if (a === false) return 0; const b = truth(ev(e.r, row, group)); if (b === false) return 0; return a == null || b == null ? null : 1; }
      case 'or': { const a = truth(ev(e.l, row, group)); if (a === true) return 1; const b = truth(ev(e.r, row, group)); if (b === true) return 1; return a == null || b == null ? null : 0; }
      case 'not': { const a = truth(ev(e.e, row, group)); return a == null ? null : a ? 0 : 1; }
      case 'isnull': { const v = ev(e.e, row, group); return (v == null) !== e.neg ? 1 : 0; }
      case 'like': case 'glob': { const v = ev(e.e, row, group), p = ev(e.pat, row, group); if (v == null || p == null) return null; return likeRe(p, e.t === 'glob').test(String(v)) !== e.neg ? 1 : 0; }
      case 'in': { const v = ev(e.e, row, group); if (v == null) return null; const hit = e.list.some((x) => sqlCompare(ev(x, row, group), v) === 0); return hit !== e.neg ? 1 : 0; }
      case 'between': { const v = ev(e.e, row, group), lo = ev(e.lo, row, group), hi = ev(e.hi, row, group); if (v == null || lo == null || hi == null) return null; return (sqlCompare(v, lo) >= 0 && sqlCompare(v, hi) <= 0) !== e.neg ? 1 : 0; }
      case 'case': {
        const base = e.base ? ev(e.base, row, group) : undefined;
        for (const [c, r] of e.whens) { const cv = ev(c, row, group); if (base === undefined ? truth(cv) === true : sqlCompare(base, cv) === 0) return ev(r, row, group); }
        return e.els ? ev(e.els, row, group) : null;
      }
      case 'fn': return fn(e, row, group);
      default: return fail('malformed expression');
    }
  }
  function fn(e, row, group) {
    const { name } = e;
    if (AGG.has(name) && !((name === 'min' || name === 'max') && e.args.length > 1)) {
      if (!group) fail(`misuse of aggregate function ${name}()`);
      if (name === 'count' && e.star) return group.length;
      if (e.args.length !== 1 && name !== 'group_concat') fail(`wrong number of arguments to function ${name}()`);
      let vals = group.map((r) => ev(e.args[0], r, null)).filter((v) => v != null);
      if (e.distinct) { const seen = new Set(); vals = vals.filter((v) => { const k = typeof v + ':' + v; if (seen.has(k)) return false; seen.add(k); return true; }); }
      switch (name) {
        case 'count': return vals.length;
        case 'sum': return vals.length ? vals.reduce((a, v) => a + numeric(v), 0) : null;
        case 'total': return vals.reduce((a, v) => a + numeric(v), 0);
        case 'avg': return vals.length ? vals.reduce((a, v) => a + numeric(v), 0) / vals.length : null;
        case 'min': return vals.length ? vals.reduce((a, v) => (sqlCompare(v, a) < 0 ? v : a)) : null;
        case 'max': return vals.length ? vals.reduce((a, v) => (sqlCompare(v, a) > 0 ? v : a)) : null;
        default: return vals.length ? vals.join(e.args[1] ? String(ev(e.args[1], row, group)) : ',') : null;
      }
    }
    const a = e.args.map((x) => ev(x, row, group)); const need = (n, m = n) => { if (a.length < n || a.length > m) fail(`wrong number of arguments to function ${name}()`); };
    switch (name) {
      case 'length': need(1); return a[0] == null ? null : String(a[0]).length;
      case 'upper': need(1); return a[0] == null ? null : String(a[0]).toUpperCase();
      case 'lower': need(1); return a[0] == null ? null : String(a[0]).toLowerCase();
      case 'trim': need(1, 2); return a[0] == null ? null : String(a[0]).trim();
      case 'abs': need(1); return a[0] == null ? null : Math.abs(numeric(a[0]));
      case 'round': need(1, 2); if (a[0] == null) return null; { const p = 10 ** (a[1] ?? 0); return Math.round(numeric(a[0]) * p) / p; }
      case 'substr': case 'substring': need(2, 3); if (a[0] == null) return null; { const s = String(a[0]); let st = numeric(a[1]) || 0; st = st > 0 ? st - 1 : st < 0 ? Math.max(0, s.length + st) : 0; return a[2] == null ? s.slice(st) : s.slice(st, st + Math.max(0, numeric(a[2]))); }
      case 'replace': need(3); return a[0] == null ? null : String(a[0]).split(String(a[1])).join(String(a[2]));
      case 'instr': need(2); return a[0] == null || a[1] == null ? null : String(a[0]).indexOf(String(a[1])) + 1;
      case 'coalesce': case 'ifnull': return a.find((v) => v != null) ?? null;
      case 'nullif': need(2); return sqlCompare(a[0], a[1]) === 0 ? null : a[0];
      case 'typeof': need(1); return a[0] == null ? 'null' : typeof a[0] === 'number' ? (Number.isInteger(a[0]) ? 'integer' : 'real') : 'text';
      case 'min': return a.some((v) => v == null) ? null : a.reduce((x, v) => (sqlCompare(v, x) < 0 ? v : x));
      case 'max': return a.some((v) => v == null) ? null : a.reduce((x, v) => (sqlCompare(v, x) > 0 ? v : x));
      case 'random': return Math.floor((Math.random() - 0.5) * 2 ** 53);
      case 'sqlite_version': return '3.95.0';
      case 'date': case 'datetime': { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); const ds = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; return name === 'date' ? ds : `${ds} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; }
      default: return fail(`no such function: ${name}`);
    }
  }
  return ev;
}

const WRITE = /^\s*(insert|update|delete|drop|alter|create|replace|truncate|attach|vacuum|begin|commit|rollback)\b/i;

export function runSql(sql, tables) {
  const src = String(sql).trim().replace(/;\s*$/, '');
  if (!src) return null;
  const w = WRITE.exec(src);
  if (w) {
    const verb = w[1].toLowerCase();
    if (verb === 'drop') fail('nice try. The works are read-only; Chad already shipped them.');
    if (verb === 'begin' || verb === 'commit' || verb === 'rollback') return null;
    fail('attempt to write a readonly database');
  }
  const pragma = /^\s*pragma\s+table_info\s*\(\s*["'`]?(\w+)["'`]?\s*\)\s*$/i.exec(src);
  if (pragma) { const t = tables[pragma[1].toLowerCase()]; if (!t) return { columns: ['cid', 'name', 'type', 'notnull', 'dflt_value', 'pk'], rows: [] }; return { columns: ['cid', 'name', 'type', 'notnull', 'dflt_value', 'pk'], rows: t.columns.map((c, i) => [i, c, 'TEXT', 0, null, i === 0 ? 1 : 0]) }; }
  if (/^\s*pragma\b/i.test(src)) return null;
  if (/^\s*explain\b/i.test(src)) fail('EXPLAIN: it reads all 105 rows, every time. That is the whole plan.');
  if (!/^\s*select\b/i.test(src)) { const t = tokenizeSql(src)[0]; fail(`near "${t ? t.raw : src.slice(0, 10)}": syntax error`); }
  const q = parseSql(src);
  let table = { columns: [], rows: [{}] };
  if (q.from) { table = tables[q.from.toLowerCase()]; if (!table) fail(`no such table: ${q.from}`); }
  const ev = makeEval(table);
  const cols = [];
  for (const c of q.cols) {
    if (c.star) { if (!q.from) fail('no tables specified'); for (const name of table.columns) cols.push({ expr: { t: 'col', name }, name }); }
    else cols.push({ expr: c.expr, name: c.alias || (c.expr.t === 'col' ? c.expr.name : c.text) });
  }
  let rows = table.rows.map((r, i) => (r.__rowid ? r : Object.assign(Object.create(null), r, { __rowid: i + 1 })));
  if (q.where) { if (hasAgg(q.where)) fail('misuse of aggregate: ' + 'WHERE cannot contain aggregates; use HAVING'); rows = rows.filter((r) => truth(ev(q.where, r, null)) === true); }
  const grouped = q.group.length > 0 || cols.some((c) => hasAgg(c.expr)) || !!q.having || q.order.some((o) => hasAgg(o.e));
  // ORDER BY may name an output alias or a 1-based output position
  const orderExpr = (o) => {
    if (o.e.t === 'lit' && typeof o.e.v === 'number') { const i = o.e.v - 1; if (!Number.isInteger(i) || i < 0 || i >= cols.length) fail(`1st ORDER BY term out of range - should be between 1 and ${cols.length}`); return cols[i].expr; }
    if (o.e.t === 'col') { const a = cols.find((c) => c.name.toLowerCase() === o.e.name.toLowerCase()); if (a) return a.expr; }
    return o.e;
  };
  const order = q.order.map((o) => ({ e: orderExpr(o), desc: o.desc }));
  // HAVING may use an output alias (SELECT count(*) AS n ... HAVING n > 2)
  const isCol = (name) => table.columns.some((c) => c.toLowerCase() === name.toLowerCase());
  const subst = (e) => {
    if (Array.isArray(e)) return e.map(subst);
    if (!e || typeof e !== 'object') return e;
    if (e.t === 'col' && !isCol(e.name)) { const al = cols.find((c) => c.name.toLowerCase() === e.name.toLowerCase()); return al ? al.expr : e; }
    const o = {}; for (const k of Object.keys(e)) o[k] = subst(e[k]); return o;
  };
  const having = q.having ? subst(q.having) : null;
  let out;
  if (grouped) {
    const groups = new Map();
    if (!q.group.length) groups.set('', rows);
    else for (const r of rows) { const key = q.group.map((g) => { const v = ev(g.t === 'lit' && typeof g.v === 'number' && cols[g.v - 1] ? cols[g.v - 1].expr : g.t === 'col' && !table.columns.some((c) => c.toLowerCase() === g.name.toLowerCase()) && cols.find((c) => c.name.toLowerCase() === g.name.toLowerCase()) ? cols.find((c) => c.name.toLowerCase() === g.name.toLowerCase()).expr : g, r, null); return typeof v + ':' + v; }).join('\u0001'); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(r); }
    out = [];
    for (const g of groups.values()) {
      const rep = g[0] || null;
      if (having && truth(ev(having, rep, g)) !== true) continue;
      out.push({ vals: cols.map((c) => ev(c.expr, rep, g)), keys: order.map((o) => ev(o.e, rep, g)) });
    }
  } else out = rows.map((r) => ({ vals: cols.map((c) => ev(c.expr, r, null)), keys: order.map((o) => ev(o.e, r, null)) }));
  if (q.distinct) { const seen = new Set(); out = out.filter((r) => { const k = r.vals.map((v) => typeof v + ':' + v).join('\u0001'); if (seen.has(k)) return false; seen.add(k); return true; }); }
  if (order.length) out = out.map((r, i) => [r, i]).sort(([a, ai], [b, bi]) => { for (let k = 0; k < order.length; k++) { const c = sqlCompare(a.keys[k], b.keys[k]); if (c) return order[k].desc ? -c : c; } return ai - bi; }).map(([r]) => r);
  const lim = q.limit ? numeric(ev(q.limit, null, null)) : null; const off = q.offset && typeof q.offset === 'object' ? numeric(ev(q.offset, null, null)) || 0 : 0;
  if (off) out = out.slice(off);
  if (lim != null && lim >= 0) out = out.slice(0, lim);
  return { columns: cols.map((c) => c.name), rows: out.map((r) => r.vals) };
}

// --- output ------------------------------------------------------------------------------------------------------
const cell = (v, nullText = '') => (v == null ? nullText : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(15)))) : String(v));

/** Fit column widths into `total` characters (gap included) by trimming the widest columns first. */
export function fitWidths(natural, total, gap = 2, min = 6) {
  const w = natural.slice(); const room = () => w.reduce((a, b) => a + b, 0) + gap * (w.length - 1);
  let guard = 2000;
  while (room() > total && guard-- > 0) { let wi = 0; for (let i = 1; i < w.length; i++) if (w[i] > w[wi]) wi = i; if (w[wi] <= min) break; w[wi]--; }
  return w;
}
const clip = (s, w) => (s.length <= w ? s : w <= 2 ? s.slice(0, w) : s.slice(0, w - 2) + '..');

export function formatResult(res, { mode = 'column', headers = true, width = 79, nullText = '' } = {}) {
  if (!res) return '';
  const { columns, rows } = res; const data = rows.map((r) => r.map((v) => cell(v, nullText).replace(/\r?\n/g, ' ')));
  if (!rows.length && mode !== 'table' && mode !== 'box') return '';
  const lines = [];
  if (mode === 'list') { if (headers) lines.push(columns.join('|')); for (const r of data) lines.push(r.join('|')); }
  else if (mode === 'csv') { const q = (s) => (/[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s); if (headers) lines.push(columns.map(q).join(',')); for (const r of data) lines.push(r.map(q).join(',')); }
  else if (mode === 'line') { const w = Math.max(...columns.map((c) => c.length)); data.forEach((r, i) => { if (i) lines.push(''); r.forEach((v, k) => lines.push(columns[k].padStart(w) + ' = ' + v)); }); }
  else {
    const framed = mode === 'table' || mode === 'box' || mode === 'markdown'; const gap = framed ? 3 : 2;
    const nat = columns.map((c, i) => Math.max(headers || framed ? c.length : 1, ...data.map((r) => r[i].length), 1));
    const w = fitWidths(nat, framed ? width - 4 : width, gap);
    const numericCol = columns.map((_, i) => rows.length > 0 && rows.every((r) => r[i] == null || typeof r[i] === 'number'));
    const fmt = (r) => r.map((v, i) => (numericCol[i] && framed ? clip(v, w[i]).padStart(w[i]) : clip(v, w[i]).padEnd(w[i])));
    if (mode === 'column') {
      if (headers) { lines.push(fmt(columns).join('  ').trimEnd()); lines.push(w.map((n) => '-'.repeat(n)).join('  ')); }
      for (const r of data) lines.push(fmt(r).join('  ').trimEnd());
    } else if (mode === 'markdown') {
      lines.push('| ' + fmt(columns).join(' | ') + ' |'); lines.push('|' + w.map((n) => '-'.repeat(n + 2)).join('|') + '|');
      for (const r of data) lines.push('| ' + fmt(r).join(' | ') + ' |');
    } else {
      const bar = '+' + w.map((n) => '-'.repeat(n + 2)).join('+') + '+';
      lines.push(bar, '| ' + fmt(columns).join(' | ') + ' |', bar);
      for (const r of data) lines.push('| ' + fmt(r).join(' | ') + ' |');
      lines.push(bar);
    }
  }
  return lines.join('\n') + '\n';
}

/** Does this buffer hold a complete statement (ends with ';' outside a string)? */
export function sqlComplete(buf) {
  let q = null;
  for (let i = 0; i < buf.length; i++) { const ch = buf[i]; if (q) { if (ch === q) q = null; } else if (ch === "'" || ch === '"') q = ch; else if (ch === '-' && buf[i + 1] === '-') { while (i < buf.length && buf[i] !== '\n') i++; } }
  return !q && /;\s*$/.test(buf.replace(/--[^\n]*$/gm, ''));
}

export const WORKS_SCHEMA = `CREATE TABLE works(
  id TEXT PRIMARY KEY,
  name TEXT,
  category TEXT,
  origin TEXT,
  type TEXT,
  status TEXT,
  stack TEXT,
  description TEXT,
  metrics TEXT
);`;

/** Build the table set for the sqlite3 prompt from the project list. */
export function worksTables(projects) {
  const columns = ['id', 'name', 'category', 'origin', 'type', 'status', 'stack', 'description', 'metrics'];
  const rows = (projects || []).map((p) => ({ id: p.id, name: p.name, category: p.category, origin: p.origin, type: p.type, status: p.status, stack: (p.stack || []).join(', '), description: p.desc, metrics: p.metrics }));
  return {
    works: { columns, rows, sql: WORKS_SCHEMA },
    sqlite_master: { columns: ['type', 'name', 'tbl_name', 'rootpage', 'sql'], rows: [{ type: 'table', name: 'works', tbl_name: 'works', rootpage: 2, sql: WORKS_SCHEMA }] },
    sqlite_schema: { columns: ['type', 'name', 'tbl_name', 'rootpage', 'sql'], rows: [{ type: 'table', name: 'works', tbl_name: 'works', rootpage: 2, sql: WORKS_SCHEMA }] },
  };
}
