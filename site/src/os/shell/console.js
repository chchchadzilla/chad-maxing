// The Chad-DOS console: an 80-column text screen in VT323 with scrollback, a block cursor, a line editor
// (history, tab completion, type-ahead), ANSI colours, selection / copy / paste, and a "live" region for spinners
// and animations. No shell logic here — see shell.js.
//
//   const con = createConsole(os, { cols: 80, onBell })
//   con.el                                   mount this
//   con.write(text)                          \n \r \b \t \x07, ESC[…m colours, ESC[2J clear
//   con.readLine({ history, complete, tab }) → Promise<string | null>     null = EOF (Ctrl+Z / Ctrl+D on an empty line)
//                                              rejects with Interrupt on Ctrl+C
//   con.readKey() → Promise<string>          one key ('Enter', ' ', 'q', …); rejects with Interrupt on Ctrl+C
//   con.sleep(ms) → Promise                  rejects with Interrupt on Ctrl+C or close
//   con.check()                              throws Interrupt if Ctrl+C was pressed since the last reset
//   con.live() → { set(text), done(finalText?) }   a block at the bottom that can be redrawn in place
//   con.key(e)  con.paste(text)  con.focus()  con.fit()  con.clear()  con.copy()  con.selectAll()
//   con.setColor(fg, bg)  con.setFont(px | 0)  con.rows  con.cols  con.busy  con.dispose()
//
// Colour helpers for command authors: C.red('x'), C.green, C.yellow, C.cyan, C.blue, C.magenta, C.white, C.dim,
// C.inv — they wrap text in SGR codes (stripped automatically when output is piped or redirected).

export class Interrupt extends Error { constructor(why = 'ctrl-c') { super('interrupted'); this.interrupt = true; this.why = why; } }

const ESC = '\x1b[';
const wrap = (code) => (s) => `${ESC}${code}m${s}${ESC}0m`;
export const C = {
  red: wrap('91'), green: wrap('92'), yellow: wrap('93'), blue: wrap('94'), magenta: wrap('95'), cyan: wrap('96'), white: wrap('97'),
  dkred: wrap('31'), dkgreen: wrap('32'), brown: wrap('33'), dkblue: wrap('34'), purple: wrap('35'), teal: wrap('36'), gray: wrap('37'),
  dim: wrap('90'), inv: wrap('7'), bgBlue: wrap('97;44'), bgRed: wrap('97;41'), bgGreen: wrap('30;42'), bgGray: wrap('30;47'), bgCyan: wrap('30;46'),
};
// eslint-disable-next-line no-control-regex
export const stripAnsi = (s) => String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');

// DOS colour index (0–15) for ANSI 30–37 / 90–97
const ANSI2DOS = [0, 4, 2, 6, 1, 5, 3, 7];
export const DOS_COLORS = ['#000000', '#0000aa', '#00aa00', '#00aaaa', '#aa0000', '#aa00aa', '#aa5500', '#aaaaaa', '#555555', '#5555ff', '#55ff55', '#55ffff', '#ff5555', '#ff55ff', '#ffff55', '#ffffff'];

const MAX_LINES = 1500;

export function createConsole(os, { cols = 80, onBell } = {}) {
  const h = os.h;
  const out = h('div', { class: 'term-out' });
  const liveBox = h('div', { class: 'term-live', hidden: true });
  const probe = h('span', { class: 'term-probe', 'aria-hidden': 'true', text: 'MMMMMMMMMMMMMMMMMMMM' });
  const ta = h('textarea', { class: 'term-ta', 'aria-label': 'Terminal input', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', rows: '1', tabindex: '-1' });
  const pad = h('div', { class: 'term-pad' }, out, liveBox);
  const screen = h('div', { class: 'term-screen w95-scroll w95-selectable' }, pad);
  const el = h('div', { class: 'term-root' }, screen, probe, ta);

  // input line pieces (attached to the last output line while a reader is pending)
  const inB = h('span', { class: 'term-in-b' }), inC = h('span', { class: 'term-cursor' }), inA = h('span', { class: 'term-in-a' });
  const inEl = h('span', { class: 'term-in' }, inB, inC, inA);

  const con = { el, screen, cols, rows: 25, busy: false, closed: false, fontPx: 0 };
  let line = null;          // current (last) line element
  let lineLen = 0;          // characters on the current line (for tabs)
  let cr = false;           // a bare \r was seen: next printable output overwrites the line
  let style = { fg: -1, bg: -1, inv: false };
  let pending = '';
  let flushQueued = false;
  let stick = true;
  let interrupted = false;
  let reader = null;        // { type: 'line' | 'key', resolve, reject, ... }
  const typeahead = [];     // abstract key events received while nothing is reading
  const sleepers = new Set();
  let insertMode = true;

  function newLine() { line = h('div', { class: 'term-line' }); out.append(line); lineLen = 0; }
  newLine();

  const cls = () => { const c = []; if (style.fg >= 0) c.push('tf' + style.fg); if (style.bg >= 0) c.push('tb' + style.bg); if (style.inv) c.push('t-inv'); return c.join(' '); };

  function put(text) {
    if (!text) return;
    if (cr) { line.textContent = ''; lineLen = 0; cr = false; }
    const c = cls(); const last = line.lastChild;
    if (last && last !== inEl && last.nodeType === 1 && last.className === c && c) last.firstChild.data += text;
    else if (last && last.nodeType === 3 && !c) last.data += text;
    else line.append(c ? h('span', { class: c }, text) : document.createTextNode(text));
    lineLen += text.length;
  }

  function sgr(params) {
    const codes = params === '' ? [0] : params.split(';').map(Number);
    for (const n of codes) {
      if (n === 0) style = { fg: -1, bg: -1, inv: false };
      else if (n === 1) { if (style.fg >= 0 && style.fg < 8) style = { ...style, fg: style.fg + 8 }; else if (style.fg < 0) style = { ...style, fg: 15 }; }
      else if (n === 7) style = { ...style, inv: true };
      else if (n === 27) style = { ...style, inv: false };
      else if (n >= 30 && n <= 37) style = { ...style, fg: ANSI2DOS[n - 30] };
      else if (n >= 90 && n <= 97) style = { ...style, fg: ANSI2DOS[n - 90] + 8 };
      else if (n === 39) style = { ...style, fg: -1 };
      else if (n >= 40 && n <= 47) style = { ...style, bg: ANSI2DOS[n - 40] };
      else if (n >= 100 && n <= 107) style = { ...style, bg: ANSI2DOS[n - 100] + 8 };
      else if (n === 49) style = { ...style, bg: -1 };
    }
  }

  function flush() {
    flushQueued = false;
    if (!pending) return;
    const text = pending; pending = '';
    const hadInput = inEl.parentNode; if (hadInput) inEl.remove();
    let i = 0; const n = text.length; let run = '';
    const emit = () => { if (run) { put(run); run = ''; } };
    while (i < n) {
      const ch = text[i];
      if (ch === '\n') { emit(); cr = false; newLine(); i++; }
      else if (ch === '\r') { emit(); if (text[i + 1] !== '\n') cr = true; i++; }
      else if (ch === '\t') { emit(); const col = lineLen % cols; put(' '.repeat(8 - (col % 8))); i++; }
      else if (ch === '\b') { emit(); const last = line.lastChild; if (last) { const node = last.nodeType === 3 ? last : last.firstChild; if (node && node.data.length > 1) node.data = node.data.slice(0, -1); else last.remove(); lineLen = Math.max(0, lineLen - 1); } i++; }
      else if (ch === '\x07') { emit(); onBell?.(); i++; }
      else if (ch === '\x1b' && text[i + 1] === '[') {
        emit();
        const m = /^\x1b\[([0-9;?]*)([A-Za-z])/.exec(text.slice(i, i + 24)); // eslint-disable-line no-control-regex
        if (!m) { i += 2; continue; }
        if (m[2] === 'm') sgr(m[1]);
        else if (m[2] === 'J') { out.textContent = ''; newLine(); }
        else if (m[2] === 'K') { line.textContent = ''; lineLen = 0; }
        i += m[0].length;
      } else if (ch < ' ' && ch !== '\x1b') { i++; }
      else { run += ch; i++; }
    }
    emit();
    while (out.childNodes.length > MAX_LINES) out.firstChild.remove();
    if (hadInput) line.append(inEl);
    if (stick) toBottom();
  }
  const toBottom = () => { screen.scrollTop = screen.scrollHeight; };

  con.write = (text) => {
    if (con.closed || text == null || text === '') return;
    pending += String(text);
    if (pending.length > 20000) { flush(); return; }
    if (!flushQueued) { flushQueued = true; queueMicrotask(flush); }
  };
  con.flush = flush;
  con.clear = () => { pending = ''; out.textContent = ''; newLine(); cr = false; style = { fg: -1, bg: -1, inv: false }; if (reader) line.append(inEl); };
  con.column = () => { flush(); return lineLen % cols; };

  screen.addEventListener('scroll', () => { stick = screen.scrollTop >= screen.scrollHeight - screen.clientHeight - 8; }, { passive: true });

  // --- live region --------------------------------------------------------------------------------------------
  con.live = () => {
    flush();
    let open = true;
    liveBox.hidden = false; liveBox.textContent = '';
    const render = (text) => {
      liveBox.textContent = '';
      // tiny SGR renderer for the live block
      let st = { fg: -1, bg: -1, inv: false }; const saved = style; style = st;
      const parts = String(text).split(/(\x1b\[[0-9;]*m)/); // eslint-disable-line no-control-regex
      for (const p of parts) {
        if (!p) continue;
        if (p.startsWith('\x1b[')) { sgr(p.slice(2, -1)); st = style; continue; }
        const c = cls(); liveBox.append(c ? h('span', { class: c }, p) : document.createTextNode(p));
      }
      style = saved;
      if (stick) toBottom();
    };
    return {
      set(text) { if (open && !con.closed) render(text); },
      /** Close the region; finalText (if any) is written to the scrollback as normal output. */
      done(finalText) { if (!open) return; open = false; liveBox.hidden = true; liveBox.textContent = ''; if (finalText) con.write(finalText); },
    };
  };

  // --- interrupt / timing -------------------------------------------------------------------------------------
  con.check = () => { if (con.closed) throw new Interrupt('closed'); if (interrupted) throw new Interrupt(); };
  con.resetInterrupt = () => { interrupted = false; };
  con.sleep = (ms) => new Promise((resolve, reject) => {
    flush();
    if (con.closed) { reject(new Interrupt('closed')); return; }
    if (interrupted) { reject(new Interrupt()); return; }
    const s = { reject, t: setTimeout(() => { sleepers.delete(s); resolve(); }, ms) };
    sleepers.add(s);
  });
  function interrupt(why) {
    interrupted = true;
    for (const s of [...sleepers]) { clearTimeout(s.t); sleepers.delete(s); s.reject(new Interrupt(why)); }
    typeahead.length = 0;
    if (reader) { const r = reader; endReader(); r.reject(new Interrupt(why)); }
  }
  con.interrupt = interrupt;

  // --- line editor ------------------------------------------------------------------------------------------
  const ed = { buf: '', pos: 0, hist: null, hi: -1, saved: '', cyc: null };
  function drawInput() {
    const pos = reader?.mask ? 0 : ed.pos; const buf = reader?.mask ? '' : ed.buf;
    inB.textContent = buf.slice(0, pos);
    inC.textContent = pos < buf.length ? buf[pos] : ' ';
    inA.textContent = buf.slice(pos + 1);
    inC.classList.toggle('ovr', !insertMode);
    // restart the blink so the cursor is solid while typing
    inC.style.animation = 'none'; void inC.offsetWidth; inC.style.animation = '';
    stick = true; toBottom();
  }
  function startReader(r) {
    flush();
    reader = r; interrupted = false; con.busy = false;
    if (r.type === 'line') { ed.buf = r.initial || ''; ed.pos = ed.buf.length; ed.hist = r.history || null; ed.hi = -1; ed.saved = ''; ed.cyc = null; }
    else { ed.buf = ''; ed.pos = 0; }
    line.append(inEl); drawInput();
    el.classList.add('reading');
    while (reader && typeahead.length) feed(typeahead.shift());
  }
  function endReader() { reader = null; inEl.remove(); el.classList.remove('reading'); con.busy = true; }

  con.readLine = (opts = {}) => new Promise((resolve, reject) => {
    if (con.closed) { reject(new Interrupt('closed')); return; }
    startReader({ type: 'line', resolve, reject, ...opts });
  });
  con.readKey = () => new Promise((resolve, reject) => {
    if (con.closed) { reject(new Interrupt('closed')); return; }
    startReader({ type: 'key', resolve, reject });
  });

  function commitLine(eof) {
    const r = reader; const text = ed.buf;
    endReader();
    put(r.mask ? '' : text);
    newLine();
    if (stick) toBottom();
    r.resolve(eof ? null : text);
  }

  const wordLeft = (s, p) => { while (p > 0 && /\s/.test(s[p - 1])) p--; while (p > 0 && !/\s/.test(s[p - 1])) p--; return p; };
  const wordRight = (s, p) => { while (p < s.length && !/\s/.test(s[p])) p++; while (p < s.length && /\s/.test(s[p])) p++; return p; };

  function insert(text) {
    const t = text.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ''); // eslint-disable-line no-control-regex
    if (!t) return;
    if (insertMode) ed.buf = ed.buf.slice(0, ed.pos) + t + ed.buf.slice(ed.pos); else ed.buf = ed.buf.slice(0, ed.pos) + t + ed.buf.slice(ed.pos + t.length);
    ed.pos += t.length; ed.cyc = null;
  }

  /** k = { key, ctrl, alt, shift, text? } */
  function feed(k) {
    if (!reader) { typeahead.push(k); return; }
    if (reader.type === 'key') {
      if (k.text != null) { const r = reader; endReader(); r.resolve(k.text[0] === '\n' ? 'Enter' : k.text[0] || 'Enter'); return; }
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'NumLock'].includes(k.key)) return;
      const r = reader; endReader(); r.resolve(k.key); return;
    }
    if (k.text != null) { // paste / IME text: newlines submit
      const parts = k.text.replace(/\r\n?/g, '\n').split('\n');
      insert(parts[0]);
      if (parts.length > 1) { const rest = parts.slice(1).join('\n'); commitLine(false); if (rest) typeahead.unshift({ text: rest }); return; }
      drawInput(); return;
    }
    const { key, ctrl, alt, shift } = k; const r = reader;
    if (key !== 'Tab') ed.cyc = null;
    if (ctrl && !alt) {
      switch (key.toLowerCase()) {
        case 'z': case 'd': if (ed.buf === '') { if (key.toLowerCase() === 'z') put('^Z'); commitLine(true); } return;
        case 'a': ed.pos = 0; break; case 'e': ed.pos = ed.buf.length; break;
        case 'u': ed.buf = ed.buf.slice(ed.pos); ed.pos = 0; break; case 'k': ed.buf = ed.buf.slice(0, ed.pos); break;
        case 'w': { const p = wordLeft(ed.buf, ed.pos); ed.buf = ed.buf.slice(0, p) + ed.buf.slice(ed.pos); ed.pos = p; break; }
        case 'l': con.clear(); r.onClear?.(); break;
        case 'arrowleft': ed.pos = wordLeft(ed.buf, ed.pos); break; case 'arrowright': ed.pos = wordRight(ed.buf, ed.pos); break;
        case 'home': ed.buf = ed.buf.slice(ed.pos); ed.pos = 0; break; case 'end': ed.buf = ed.buf.slice(0, ed.pos); break;
        case 'backspace': { const p = wordLeft(ed.buf, ed.pos); ed.buf = ed.buf.slice(0, p) + ed.buf.slice(ed.pos); ed.pos = p; break; }
        default: return;
      }
      drawInput(); return;
    }
    switch (key) {
      case 'Enter': commitLine(false); return;
      case 'Backspace': if (ed.pos > 0) { ed.buf = ed.buf.slice(0, ed.pos - 1) + ed.buf.slice(ed.pos); ed.pos--; } break;
      case 'Delete': ed.buf = ed.buf.slice(0, ed.pos) + ed.buf.slice(ed.pos + 1); break;
      case 'ArrowLeft': if (ed.pos > 0) ed.pos--; break;
      case 'ArrowRight': if (ed.pos < ed.buf.length) ed.pos++; else if (ed.hist && ed.hist.length) { const last = ed.hist[ed.hist.length - 1]; if (last.length > ed.pos) { ed.buf += last[ed.pos]; ed.pos++; } } break; // F1-style char recall
      case 'Home': ed.pos = 0; break;
      case 'End': ed.pos = ed.buf.length; break;
      case 'Escape': ed.buf = ''; ed.pos = 0; ed.hi = -1; break;
      case 'Insert': insertMode = !insertMode; break;
      case 'ArrowUp': case 'ArrowDown': case 'PageUp': case 'PageDown': {
        const hist = ed.hist; if (!hist || !hist.length) { if (key.startsWith('Page')) { screen.scrollTop += (key === 'PageUp' ? -1 : 1) * (screen.clientHeight - 20); return; } break; }
        if (shift && key.startsWith('Page')) { screen.scrollTop += (key === 'PageUp' ? -1 : 1) * (screen.clientHeight - 20); return; }
        if (ed.hi < 0) ed.saved = ed.buf;
        const n = hist.length;
        if (key === 'ArrowUp') ed.hi = ed.hi < 0 ? n - 1 : Math.max(0, ed.hi - 1);
        else if (key === 'PageUp') ed.hi = 0;
        else if (key === 'PageDown') ed.hi = n - 1;
        else { if (ed.hi < 0) break; ed.hi++; if (ed.hi >= n) ed.hi = -1; }
        ed.buf = ed.hi < 0 ? ed.saved : hist[ed.hi]; ed.pos = ed.buf.length; break;
      }
      case 'F3': { const hist = ed.hist; if (hist && hist.length) { const last = hist[hist.length - 1]; if (last.length > ed.pos) { ed.buf = ed.buf.slice(0, ed.pos) + last.slice(ed.pos); } ed.pos = ed.buf.length; } break; }
      case 'F7': if (r.onF7) { r.onF7(); } return;
      case 'Tab': {
        if (r.tab != null) { insert(r.tab); break; }
        if (!r.complete) { onBell?.(); return; }
        if (!ed.cyc) {
          const res = r.complete(ed.buf.slice(0, ed.pos));
          if (!res || !res.list.length) { onBell?.(); return; }
          ed.cyc = { start: res.start, list: res.list, i: shift ? res.list.length : -1, tail: ed.buf.slice(ed.pos) };
        }
        const cy = ed.cyc; cy.i = (cy.i + (shift ? -1 : 1) + cy.list.length) % cy.list.length;
        ed.buf = ed.buf.slice(0, cy.start) + cy.list[cy.i] + cy.tail; ed.pos = cy.start + cy.list[cy.i].length;
        drawInput(); ed.cyc = cy; return;
      }
      default:
        if (key.length === 1 && !alt) insert(key); else if (key.length === 1 && alt && ctrl) insert(key); else return;
    }
    drawInput();
  }

  /** Feed a DOM KeyboardEvent. Returns true if the console consumed it. */
  con.key = (e) => {
    if (con.closed) return false;
    const key = e.key; const ctrl = e.ctrlKey || e.metaKey, alt = e.altKey, shift = e.shiftKey;
    if (e.isComposing || key === 'Process' || key === 'Unidentified' || key === 'Dead') return false; // the textarea's input event delivers these
    if (ctrl && !alt && (key === 'c' || key === 'C' || key === 'Insert')) {
      const sel = selectionText();
      if (sel) { os.clipboard.set(sel); getSelection()?.removeAllRanges(); return true; }
      if (key === 'Insert') return true;
      if (shift) return true;
      flush(); if (inEl.parentNode) inEl.remove(); put((ed.buf && reader?.type === 'line' ? ed.buf : '') + '^C'); newLine(); toBottom();
      interrupt('ctrl-c'); return true;
    }
    if ((ctrl && !alt && (key === 'v' || key === 'V')) || (shift && key === 'Insert')) { // let the browser paste into the hidden textarea
      if (document.activeElement !== ta) { try { ta.focus({ preventScroll: true }); } catch { /* ignore */ } }
      if (shift && key === 'Insert') return false;
      return 'native';
    }
    if (ctrl && !alt && (key === 'a' || key === 'A') && shift) { con.selectAll(); return true; }
    if (!reader && (key === 'PageUp' || key === 'PageDown')) { screen.scrollTop += (key === 'PageUp' ? -1 : 1) * (screen.clientHeight - 20); return true; }
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock', 'ContextMenu'].includes(key)) return false;
    if (alt && !ctrl) return false;
    if (/^F(\d+)$/.test(key) && key !== 'F3' && key !== 'F7') return false;
    stick = true;
    feed({ key, ctrl, alt, shift });
    return true;
  };
  con.paste = (text) => { if (text) { stick = true; feed({ text: String(text) }); } };
  con.type = (text) => con.paste(text);

  ta.addEventListener('paste', (e) => { e.preventDefault(); con.paste(e.clipboardData?.getData('text') || ''); ta.value = ''; });
  ta.addEventListener('input', () => { const v = ta.value; ta.value = ''; if (v) con.paste(v); });
  ta.addEventListener('compositionend', () => { const v = ta.value; ta.value = ''; if (v) con.paste(v); });

  // --- selection / clipboard ---------------------------------------------------------------------------------
  function selectionText() {
    const sel = typeof getSelection === 'function' ? getSelection() : null;
    if (!sel || sel.isCollapsed || !sel.rangeCount) return '';
    if (!screen.contains(sel.anchorNode) || !screen.contains(sel.focusNode)) return '';
    // rebuild line breaks from the line elements (innerText is unreliable under transforms)
    const range = sel.getRangeAt(0); const lines = [];
    for (const ln of out.children) {
      if (!range.intersectsNode(ln)) continue;
      const r = document.createRange(); r.selectNodeContents(ln);
      if (range.compareBoundaryPoints(Range.START_TO_START, r) > 0) r.setStart(range.startContainer, range.startOffset);
      if (range.compareBoundaryPoints(Range.END_TO_END, r) < 0) r.setEnd(range.endContainer, range.endOffset);
      lines.push(r.toString().replace(/\s+$/, ''));
    }
    return lines.join('\r\n') || sel.toString();
  }
  con.selectionText = selectionText;
  con.copy = () => { const s = selectionText(); if (s) { os.clipboard.set(s); return true; } return false; };
  con.selectAll = () => { const r = document.createRange(); r.selectNodeContents(out); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
  con.text = () => { flush(); return [...out.children].map((l) => l.textContent).join('\n'); };
  con.pasteClipboard = async () => {
    let t = '';
    try { t = (await navigator.clipboard?.readText?.()) || ''; } catch { t = ''; }
    if (!t) t = os.clipboard.text || '';
    con.paste(t);
  };

  con.focus = () => { if (con.closed) return; try { ta.focus({ preventScroll: true }); } catch { /* ignore */ } };
  screen.addEventListener('pointerup', (e) => { if (e.button === 0 && !selectionText()) con.focus(); });

  // --- geometry -----------------------------------------------------------------------------------------------
  let ratio = 0.4;
  function measure() { const w = probe.getBoundingClientRect().width; const lw = probe.offsetWidth; const r = lw / 20 / 100; if (lw > 0 && r > 0.2 && r < 0.9) ratio = r; return w; }
  /** Fit 80 columns to the element (auto) or use the fixed font size. */
  con.fit = () => {
    if (con.closed) return;
    measure();
    const availW = screen.clientWidth - 10; const availH = el.clientHeight - 4;
    if (availW <= 0 || availH <= 0) return;
    let fs = con.fontPx || Math.floor(availW / (cols * ratio));
    fs = Math.max(8, Math.min(40, fs));
    el.style.setProperty('--term-fs', fs + 'px');
    el.style.setProperty('--term-w', (cols * ratio * fs).toFixed(2) + 'px');
    con.rows = Math.max(1, Math.floor(availH / fs));
    // the scroll box is trimmed to whole rows, so a scrolled screen never shows half a line at the top
    con.slack = Math.max(0, availH - con.rows * fs); el.style.setProperty('--term-slack', con.slack + 'px');
    con.cellW = ratio * fs; con.cellH = fs;
    if (stick) toBottom();
  };
  con.setFont = (px) => { con.fontPx = px || 0; con.fit(); };
  con.metrics = () => ({ ratio, pad: 10, padH: 4 });

  con.setColor = (fg, bg) => { el.style.setProperty('--term-fg', DOS_COLORS[fg] ?? DOS_COLORS[7]); el.style.setProperty('--term-bg', DOS_COLORS[bg] ?? DOS_COLORS[0]); con.color = [fg, bg]; };
  con.setColor(7, 0);
  con.setActive = (on) => el.classList.toggle('inactive', !on);

  con.dispose = () => { if (con.closed) return; con.closed = true; interrupt('closed'); pending = ''; };
  return con;
}
