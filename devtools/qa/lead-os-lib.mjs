// Lead QA: drive Chadows 95 on dev/os.html with real mouse and keyboard. Run with cwd = devtools.
import { chromium } from 'playwright-core';
import path from 'node:path'; import fs from 'node:fs';
import { SHOTS, BASE } from './shell-lib.mjs';
export async function openOs(query = '', { size = [1100, 800] } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] } });
  const page = await context.newPage();
  const errs = [];
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') { errs.push(t + ': ' + m.text()); console.log((t === 'error' ? 'ERR ' : 'WARN ') + m.text().slice(0, 300)); } });
  page.on('pageerror', (e) => { errs.push('pageerror: ' + e.message); console.log('ERR pageerror: ' + (e.stack || e.message).slice(0, 500)); });
  page.on('response', (r) => { if (r.status() >= 400) { errs.push('http ' + r.status() + ' ' + r.url()); console.log('ERR http ' + r.status() + ' ' + r.url()); } });
  await page.goto(BASE + 'dev/os.html' + query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__os && window.__os.state === 'desktop', null, { timeout: 60000 });
  await page.waitForTimeout(900);
  const s = {
    browser, page, errs,
    sleep: (ms) => page.waitForTimeout(ms),
    ev: (js) => page.evaluate(`(async () => { return (${js}); })()`),
    async shot(name) { const f = path.join(SHOTS, 'os', name + '.png'); fs.mkdirSync(path.dirname(f), { recursive: true }); await page.screenshot({ path: f }); return f; },
    /** centre of the first visible element matching selector whose text matches (exact or RegExp source) */
    async find(sel, text, { nth = 0, within = null } = {}) {
      return page.evaluate(([sel, text, nth, within]) => {
        const root = within ? document.querySelector(within) : document;
        if (!root) return null;
        const re = text == null ? null : new RegExp(text, 'i');
        const els = [...root.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && (!re || re.test((e.textContent || '').trim()) || re.test(e.getAttribute('title') || '') || re.test(e.getAttribute('aria-label') || '')); });
        // prefer the smallest (innermost) matches
        els.sort((a, b) => (a.getBoundingClientRect().width * a.getBoundingClientRect().height) - (b.getBoundingClientRect().width * b.getBoundingClientRect().height));
        const e = els[nth]; if (!e) return null;
        const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, text: (e.textContent || '').trim().slice(0, 80), cls: e.className };
      }, [sel, text, nth, within]);
    },
    async click(sel, text, opts = {}) { const p = await s.find(sel, text, opts); if (!p) throw new Error(`click: not found ${sel} /${text}/`); await page.mouse.click(p.x, p.y, { button: opts.button || 'left' }); await page.waitForTimeout(opts.wait ?? 250); return p; },
    async dbl(sel, text, opts = {}) { const p = await s.find(sel, text, opts); if (!p) throw new Error(`dbl: not found ${sel} /${text}/`); await page.mouse.dblclick(p.x, p.y); await page.waitForTimeout(opts.wait ?? 500); return p; },
    async type(text, delay = 8) { await page.keyboard.type(text, { delay }); },
    async key(k, wait = 120) { await page.keyboard.press(k); await page.waitForTimeout(wait); },
    wins: () => page.evaluate(() => [...window.__os.wm.windows].map((w) => ({ id: w.id, title: w.title, app: w.appId || (w.app && w.app.id) }))),
    close: () => browser.close(),
  };
  return s;
}
