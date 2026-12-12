// Reviewer driver: lead-os-lib plus leak instrumentation (listeners on window/document, intervals, timeouts, rAF, audio sources).
import { chromium } from 'playwright-core';
import path from 'node:path'; import fs from 'node:fs';
import { SHOTS, BASE } from './shell-lib.mjs';
const INIT = () => {
  const P = window.__probe = { L: new Map(), I: new Map(), raf: 0, rafStacks: new Map(), srcStart: 0, srcEnd: 0, live: new Set(), T: new Map() };
  const key = (t, type, fn, opt) => `${t === window ? 'window' : t === document ? 'document' : 'body'}|${type}|${(typeof opt === 'boolean' ? opt : !!(opt && opt.capture))}`;
  const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener;
  const ids = new WeakMap(); let n = 0; const idOf = (fn) => { if (!fn) return 0; if (!ids.has(fn)) ids.set(fn, ++n); return ids.get(fn); };
  EventTarget.prototype.addEventListener = function (type, fn, opt) {
    if ((this === window || this === document || this === document.body) && fn) { const k = key(this, type, fn, opt) + '|' + idOf(fn); if (!P.L.has(k)) P.L.set(k, (new Error().stack || '').split('\n').slice(2, 5).join(' <- ').replace(/http:\/\/127\.0\.0\.1:4319\//g, '')); }
    return add.call(this, type, fn, opt);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, opt) {
    if ((this === window || this === document || this === document.body) && fn) P.L.delete(key(this, type, fn, opt) + '|' + idOf(fn));
    return rem.call(this, type, fn, opt);
  };
  const si = window.setInterval, ci = window.clearInterval;
  window.setInterval = function (fn, ms, ...a) { const id = si.call(window, fn, ms, ...a); P.I.set(id, ms + 'ms ' + (new Error().stack || '').split('\n').slice(2, 4).join(' <- ').replace(/http:\/\/127\.0\.0\.1:4319\//g, '')); return id; };
  window.clearInterval = function (id) { P.I.delete(id); return ci.call(window, id); };
  const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = function (fn) { P.raf++; const s = (new Error().stack || '').split('\n').slice(2, 3).join('').replace(/http:\/\/127\.0\.0\.1:4319\//g, '').trim(); P.rafStacks.set(s, (P.rafStacks.get(s) || 0) + 1); return raf.call(window, fn); };
  const st = window.setTimeout; let tn = 0;
  window.setTimeout = function (fn, ms, ...a) { P.tn = ++tn; return st.call(window, fn, ms, ...a); };
  const hook = (Ctor) => { if (!Ctor) return; const s = Ctor.prototype.start; Ctor.prototype.start = function (...a) { P.srcStart++; P.live.add(this); this.addEventListener('ended', () => { P.srcEnd++; P.live.delete(this); }); return s.apply(this, a); }; };
  hook(window.OscillatorNode); hook(window.AudioBufferSourceNode); hook(window.ConstantSourceNode);
  P.snap = () => ({ L: [...P.L.entries()], I: [...P.I.entries()], live: P.live.size });
  P.rate = async (ms = 600) => { const a = P.raf; P.rafStacks.clear(); const ta = P.tn; await new Promise((r) => st.call(window, r, ms)); return { raf: Math.round((P.raf - a) * 1000 / ms), stacks: [...P.rafStacks.entries()], timeouts: Math.round((P.tn - ta) * 1000 / ms) }; };
  P.diff = (a, b) => ({ L: b.L.filter(([k]) => !a.L.some(([x]) => x === k)), I: b.I.filter(([k]) => !a.I.some(([x]) => x === k)), live: b.live - a.live });
};
export async function openOs(query = '', { size = [1100, 800], clear = true, context: reuse = null } = {}) {
  const browser = reuse ? null : await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const context = reuse || await browser.newContext({ viewport: { width: size[0], height: size[1] } });
  const page = await context.newPage();
  await page.addInitScript(INIT);
  const errs = [];
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') { errs.push(t + ': ' + m.text()); console.log((t === 'error' ? 'ERR ' : 'WARN ') + m.text().slice(0, 400)); } });
  page.on('pageerror', (e) => { errs.push('pageerror: ' + e.message); console.log('ERR pageerror: ' + (e.stack || e.message).slice(0, 700)); });
  page.on('response', (r) => { if (r.status() >= 400) { errs.push('http ' + r.status() + ' ' + r.url()); console.log('ERR http ' + r.status() + ' ' + r.url()); } });
  await page.goto(BASE + 'dev/os.html' + query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__os && window.__os.state === 'desktop', null, { timeout: 60000 });
  await page.waitForTimeout(900);
  const s = {
    browser, context, page, errs,
    sleep: (ms) => page.waitForTimeout(ms),
    ev: (js) => page.evaluate(`(async () => { return (${js}); })()`),
    async shot(name) { const f = path.join(SHOTS, 'review', name + '.png'); fs.mkdirSync(path.dirname(f), { recursive: true }); await page.screenshot({ path: f }); return f; },
    async find(sel, text, { nth = 0, within = null } = {}) {
      return page.evaluate(([sel, text, nth, within]) => {
        const root = within ? document.querySelector(within) : document; if (!root) return null;
        const re = text == null ? null : new RegExp(text, 'i');
        const els = [...root.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && (!re || re.test((e.textContent || '').trim()) || re.test(e.getAttribute('title') || '') || re.test(e.getAttribute('aria-label') || '')); });
        els.sort((a, b) => (a.getBoundingClientRect().width * a.getBoundingClientRect().height) - (b.getBoundingClientRect().width * b.getBoundingClientRect().height));
        const e = els[nth]; if (!e) return null;
        const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, text: (e.textContent || '').trim().slice(0, 80), cls: e.className };
      }, [sel, text, nth, within]);
    },
    async click(sel, text, opts = {}) { const p = await s.find(sel, text, opts); if (!p) throw new Error(`click: not found ${sel} /${text}/`); await page.mouse.click(p.x, p.y, { button: opts.button || 'left' }); await page.waitForTimeout(opts.wait ?? 250); return p; },
    async dbl(sel, text, opts = {}) { const p = await s.find(sel, text, opts); if (!p) throw new Error(`dbl: not found ${sel} /${text}/`); await page.mouse.dblclick(p.x, p.y); await page.waitForTimeout(opts.wait ?? 500); return p; },
    async type(text, delay = 8) { await page.keyboard.type(text, { delay }); },
    async key(k, wait = 120) { await page.keyboard.press(k); await page.waitForTimeout(wait); },
    wins: () => page.evaluate(() => [...window.__os.wm.windows].map((w) => ({ id: w.id, title: w.title, app: w.appId, state: w.state, modal: w.modal, parent: w.parent?.id || null }))),
    close: () => (browser ? browser.close() : page.close()),
  };
  return s;
}
