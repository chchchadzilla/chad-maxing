// Calculator (CALC.EXE) for Chadows 95. A correct standard calculator in the desktop idiom of the day: immediate
// execution, memory keys, percent, square root, reciprocal, repeat-equals, keyboard input, copy and paste.
// Plus one feature nobody asked for: View > Chad Units converts whatever is on the display into units of Chad's
// actual work (1 ConversaTrait = 152,487 lines of code, and so on) and offers to open the work in question.
//
//   os.launch('calc')            settings: calc.units (bool), calc.unit (id)
import { aboutBox, findProject } from '../../games/shell.js';

const MAXLEN = 15;
const ERR_DIV = 'Cannot divide by zero.', ERR_FN = 'Invalid input for function.', ERR_BIG = 'Result is too large.';

/** The arithmetic, separate from the window so it can be exercised headlessly. */
export function createCalc() {
  const s = { cur: '0', acc: null, op: null, fresh: true, lastOp: null, lastArg: 0, mem: 0, hasMem: false, error: null };
  const value = () => Number(s.cur);
  const fmt = (n) => {
    if (!Number.isFinite(n)) return null;
    if (Object.is(n, -0)) n = 0;
    let t = String(Number(n.toPrecision(15)));
    if (t.includes('e')) { const [m, e] = t.split('e'); t = `${m}e${e[0] === '-' ? '' : '+'}${e.replace('+', '')}`; }
    return t;
  };
  const set = (n) => { const t = fmt(n); if (t == null) { fail(ERR_BIG); return false; } s.cur = t; s.fresh = true; return true; };
  const fail = (msg) => { s.error = msg; s.acc = null; s.op = null; s.lastOp = null; s.fresh = true; };
  const apply = (a, op, b) => (op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : b === 0 ? NaN : a / b);
  const compute = (a, op, b) => { const r = apply(a, op, b); if (Number.isNaN(r)) { fail(op === '/' && a === 0 ? 'Result of function is undefined.' : ERR_DIV); return false; } return set(r); };
  const api = {
    state: s,
    /** Text for the display: integers carry a trailing point, the way a desk calculator shows them. */
    get display() { if (s.error) return s.error; return s.cur.includes('.') || s.cur.includes('e') ? s.cur : s.cur + '.'; },
    get value() { return s.error ? 0 : value(); },
    press(k) {
      if (s.error) { if (k === 'C' || k === 'CE') { s.error = null; s.cur = '0'; s.fresh = true; if (k === 'C') { s.acc = null; s.op = null; s.lastOp = null; } } return api; }
      if (/^[0-9]$/.test(k)) {
        if (s.fresh) { s.cur = k; s.fresh = false; } else if (s.cur === '0') s.cur = k; else if (s.cur === '-0') s.cur = '-' + k; else if (s.cur.replace(/[-.]/g, '').length < MAXLEN) s.cur += k;
      } else if (k === '.') {
        if (s.fresh) { s.cur = '0.'; s.fresh = false; } else if (!s.cur.includes('.')) s.cur += '.';
      } else if (k === '+' || k === '-' || k === '*' || k === '/') {
        if (s.op && !s.fresh) { if (!compute(s.acc, s.op, value())) return api; }
        s.acc = value(); s.op = k; s.fresh = true; s.lastOp = null;
      } else if (k === '=') {
        if (s.op) { const b = value(); const a = s.acc; s.lastOp = s.op; s.lastArg = b; s.op = null; compute(a, s.lastOp, b); s.acc = null; }
        else if (s.lastOp) compute(value(), s.lastOp, s.lastArg);
        else s.fresh = true;
      } else if (k === '%') { set(s.op ? (s.acc * value()) / 100 : 0); }
      else if (k === 'sqrt') { const v = value(); if (v < 0) fail(ERR_FN); else set(Math.sqrt(v)); }
      else if (k === '1/x') { const v = value(); if (v === 0) fail(ERR_DIV); else set(1 / v); }
      else if (k === '+/-') { if (s.cur !== '0' && s.cur !== '0.') s.cur = s.cur[0] === '-' ? s.cur.slice(1) : '-' + s.cur; }
      else if (k === 'Back') { if (!s.fresh) { s.cur = s.cur.slice(0, -1); if (s.cur === '' || s.cur === '-') { s.cur = '0'; s.fresh = true; } } }
      else if (k === 'CE') { s.cur = '0'; s.fresh = true; }
      else if (k === 'C') { s.cur = '0'; s.acc = null; s.op = null; s.lastOp = null; s.fresh = true; }
      else if (k === 'MC') { s.mem = 0; s.hasMem = false; }
      else if (k === 'MR') set(s.mem);
      else if (k === 'MS') { s.mem = value(); s.hasMem = s.mem !== 0; s.fresh = true; }
      else if (k === 'M+') { s.mem += value(); s.hasMem = s.mem !== 0; s.fresh = true; }
      return api;
    },
    /** Type a number in (paste). Returns false if the text is not a number. */
    enter(text) { const n = Number(String(text).trim().replace(/,/g, '')); if (!Number.isFinite(n) || String(text).trim() === '') return false; if (s.error) api.press('CE'); set(n); return true; },
  };
  return api;
}

const group = (n, max = 6) => { const a = Math.abs(n); if (a !== 0 && (a < 1e-6 || a >= 1e15)) return n.toExponential(3); return n.toLocaleString('en-US', { maximumFractionDigits: a >= 100 ? 2 : max }); };

function unitList(ctx) {
  const works = (ctx.PROJECTS || []).length || 105;
  return [
    { id: 'ct', name: 'ConversaTraits', per: 152487, of: 'lines of code', pid: 'CK-001', one: 'One whole psychometrics platform.' },
    { id: 'msp', name: 'MSP-months', per: 9000, of: 'dollars', pid: 'CK-051', one: 'One month of the invoice Chad cancelled.' },
    { id: 'atlas', name: 'Atlas test suites', per: 464, of: 'automated tests', pid: 'CK-059', one: 'One blueprint, fully guarded.' },
    { id: 'siege', name: 'Fleet sieges', per: 5200, of: 'banned attackers', pid: 'CK-050', one: 'One internet-wide bad week, handled.' },
    { id: 'pc', name: 'Whole PCs', per: works, of: 'finished works', pid: null, one: 'Everything on this machine.' },
  ];
}
function quip(v, u) {
  const a = Math.abs(v);
  if (a === 0) return 'Nothing. An empty repository with a good README.';
  if (v < 0) return 'Negative work. Chad calls that a refactor.';
  if (a < 0.001) return 'A rounding error. Not worth opening the laptop.';
  if (a < 0.5) return 'A fraction of one. Keep typing.';
  if (a < 1.5) return u.one;
  if (a < 20) return 'More than one. Please do not ask for a second one.';
  return 'That is a headcount problem, not a number.';
}

export default function install(os, ctx) {
  os.registerApp({ id: 'calc', name: 'Calculator', icon: 'calc', exe: 'CALC.EXE', startMenu: 'Programs/Accessories', single: true, launch: () => launch(os, ctx) });
}

function launch(os, ctx) {
  const h = os.h; const calc = createCalc(); const units = unitList(ctx);
  const get = (k, d) => os.settings.get('calc.' + k, d), put = (k, v) => os.settings.set('calc.' + k, v);
  let showUnits = get('units', true), unit = units.find((u) => u.id === get('unit', 'ct')) || units[0], clip = '', win = null;

  const display = h('div', { class: 'calc-display w95-inset w95-selectable' }, '0.');
  const memBox = h('div', { class: 'calc-mem w95-inset face' });
  const btns = new Map();
  const key = (label, k, cls = '', title = '') => { const b = h('button', { class: `w95-btn calc-key ${cls}`, title, onclick: () => press(k) }, label); btns.set(k, b); return b; };
  const top = h('div', { class: 'calc-top' }, memBox, key('Back', 'Back', 'red wide', 'Backspace'), key('CE', 'CE', 'red wide', 'Delete'), key('C', 'C', 'red wide', 'Esc'));
  const pad = h('div', { class: 'calc-pad' },
    key('MC', 'MC', 'red', 'Ctrl+L'), key('7', '7', 'blue'), key('8', '8', 'blue'), key('9', '9', 'blue'), key('/', '/', 'red'), key('sqrt', 'sqrt', 'blue', '@'),
    key('MR', 'MR', 'red', 'Ctrl+R'), key('4', '4', 'blue'), key('5', '5', 'blue'), key('6', '6', 'blue'), key('*', '*', 'red'), key('%', '%', 'blue'),
    key('MS', 'MS', 'red', 'Ctrl+M'), key('1', '1', 'blue'), key('2', '2', 'blue'), key('3', '3', 'blue'), key('-', '-', 'red'), key('1/x', '1/x', 'blue', 'R'),
    key('M+', 'M+', 'red', 'Ctrl+P'), key('0', '0', 'blue'), key('+/-', '+/-', 'blue', 'F9'), key('.', '.', 'blue'), key('+', '+', 'red'), key('=', '=', 'red', 'Enter'));

  const unitSel = os.ui.select(units.map((u) => ({ value: u.id, label: u.name })), unit.id, (v) => { unit = units.find((u) => u.id === v) || unit; put('unit', unit.id); refresh(); });
  const unitOut = h('div', { class: 'calc-unit-out w95-inset' }), unitNote = h('div', { class: 'calc-unit-note' }), unitDef = h('div', { class: 'calc-unit-def' });
  const unitBtn = h('button', { class: 'w95-btn small', onclick: () => { if (unit.pid) os.openProject(unit.pid); } }, 'Open the Work');
  const unitBox = h('fieldset', { class: 'calc-units' }, h('legend', { text: 'Chad Units' }), h('div', { class: 'calc-unit-row' }, h('span', { text: 'In' }), unitSel, unitBtn), unitOut, unitDef, unitNote);
  const root = h('div', { class: 'calc-root' }, display, top, pad, unitBox);

  function refresh() {
    display.textContent = calc.display; display.classList.toggle('err', !!calc.state.error);
    memBox.textContent = calc.state.hasMem ? 'M' : '';
    unitBox.hidden = !showUnits;
    if (showUnits) {
      const v = calc.value / unit.per; const p = unit.pid ? findProject(ctx, unit.pid) : null;
      unitOut.textContent = calc.state.error ? 'Not a number of anything.' : `= ${group(v)} ${unit.name}`;
      unitDef.textContent = `1 ${unit.name.replace(/s$/, '')} = ${group(unit.per)} ${unit.of}${p ? ` (${p.id}, ${p.name})` : ''}`;
      unitNote.textContent = calc.state.error ? 'Clear it and try a real one.' : quip(v, unit);
      unitBtn.hidden = !p;
    }
    fit();
  }
  function fit() { if (!win || win.state !== 'normal') return; const dw = root.offsetWidth - win.body.clientWidth, dh = root.offsetHeight - win.body.clientHeight; if (dw || dh) win.resize(win.w + dw, win.h + dh); }
  function press(k) {
    const was = calc.state.error; calc.press(k); refresh();
    if (calc.state.error && !was) os.sound.play('error'); else ctx.audio?.tone?.({ freq: k === '=' ? 660 : 440, type: 'square', dur: 0.015, vol: 0.03 });
    const b = btns.get(k); if (b) { b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 90); }
  }
  const copy = () => { clip = calc.state.error ? '' : String(calc.value); try { navigator.clipboard?.writeText(clip)?.catch(() => {}); } catch { /* clipboard blocked: the internal copy still works */ } };
  const pasteText = (t) => { if (calc.enter(t)) refresh(); else os.sound.play('chord'); };
  const paste = () => { try { const p = navigator.clipboard?.readText?.(); if (p?.then) { p.then((t) => pasteText(t || clip), () => pasteText(clip)); return; } } catch { /* fall through */ } pasteText(clip); };

  const KEYS = { Enter: '=', '=': '=', Backspace: 'Back', Escape: 'C', Delete: 'CE', '+': '+', '-': '-', '*': '*', '/': '/', '.': '.', ',': '.', '%': '%', '@': 'sqrt', r: '1/x', R: '1/x', F9: '+/-' };
  const CTRL = { l: 'MC', r: 'MR', m: 'MS', p: 'M+' };
  function onKey(e) {
    if (e.altKey || e.metaKey) return;
    if (e.ctrlKey) { const k = e.key.toLowerCase(); if (k === 'c') { e.preventDefault(); copy(); } else if (k === 'v') { e.preventDefault(); paste(); } else if (CTRL[k]) { e.preventDefault(); press(CTRL[k]); } return; }
    if (e.target === unitSel) return;
    const k = /^[0-9]$/.test(e.key) ? e.key : KEYS[e.key]; if (!k) return;
    e.preventDefault(); press(k);
  }

  const menubar = [
    { label: '&Edit', items: () => [{ label: '&Copy', shortcut: 'Ctrl+C', action: copy }, { label: '&Paste', shortcut: 'Ctrl+V', action: paste }] },
    { label: '&View', items: () => [
      { label: '&Standard', radio: true, checked: !showUnits, action: () => { showUnits = false; put('units', false); refresh(); } },
      { label: '&Chad Units', radio: true, checked: showUnits, action: () => { showUnits = true; put('units', true); refresh(); } },
    ] },
    { label: '&Help', items: () => [
      { label: '&Keyboard...', action: () => os.dialog.alert({ title: 'Calculator Keyboard', icon: 'info', parent: win, text: 'Digits and + - * / work as printed. Enter is =, Backspace is Back, Esc is C, Delete is CE, @ is sqrt, R is 1/x, F9 is +/-. Memory: Ctrl+L clears, Ctrl+R recalls, Ctrl+M stores, Ctrl+P adds.' }) },
      { separator: true },
      { label: '&About Calculator...', action: () => aboutBox(os, ctx, win, { title: 'Calculator', icon: 'calc', projectId: 'CK-001', lines: [
        'Calculator for Chadows 95. It adds, subtracts, multiplies, divides, and refuses to divide by zero, like a professional.',
        'View > Chad Units converts your number into things Chad has actually shipped. The flagship unit is this one:'] }) },
    ] },
  ];
  win = os.wm.create({ title: 'Calculator', icon: 'calc', appId: 'calc', width: 260, height: 300, resizable: false, className: 'calc-window', content: root, menubar });
  win.on('key', onKey);
  refresh(); requestAnimationFrame(fit);
  win.on('close', () => { if (window.__calc?.win === win) delete window.__calc; });
  window.__calc = { win, calc, press: (...ks) => { for (const k of ks) press(k); return calc.display; }, get display() { return calc.display; }, units: (on) => { showUnits = on; refresh(); }, unit: (id) => { unit = units.find((u) => u.id === id) || unit; unitSel.value = unit.id; refresh(); return unitOut.textContent; } };
  return win;
}
