// QA driver helpers for the whiteboard (dev-only; never referenced by the site).
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const SHOTS = path.resolve(here, '..', 'shots');
export const BASE = 'http://127.0.0.1:4319/';

export async function open({ url = '?go&noos&p=0.365', size = [1440, 900], mobile = false, touch = false, dpr = 1, storage = null } = {}) {
  const browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
  });
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: mobile });
  const page = await context.newPage();
  const errs = [];
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') { errs.push(`${t}: ${m.text()}`); console.log((t === 'error' ? 'ERR ' : 'WARN ') + m.text()); } });
  page.on('pageerror', (e) => { errs.push('pageerror: ' + e.message); console.log('ERR pageerror: ' + (e.stack || e.message)); });
  page.on('requestfailed', (r) => { errs.push('requestfailed ' + r.url()); console.log('ERR requestfailed: ' + r.url()); });
  page.on('response', (r) => { if (r.status() >= 400) { errs.push('http ' + r.status() + ' ' + r.url()); console.log('ERR http ' + r.status() + ' ' + r.url()); } });
  const load = async (u = url) => {
    await page.goto(BASE + u, { waitUntil: 'load', timeout: 45000 });
    await page.waitForFunction(() => { const l = document.getElementById('loader'); return !l || l.classList.contains('done'); }, null, { timeout: 60000 });
    await page.waitForTimeout(2500);
  };
  await load();
  const shot = async (name) => { const f = path.join(SHOTS, name); await page.screenshot({ path: f }); console.log('SHOT ' + f); };
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const setP = async (p, wait = 1200) => { await page.evaluate((v) => window.__setScroll(v), p); await page.waitForTimeout(wait); };
  return { browser, context, page, errs, load, shot, ev, setP, close: () => browser.close() };
}
export const sleep = (page, ms) => page.waitForTimeout(ms);
