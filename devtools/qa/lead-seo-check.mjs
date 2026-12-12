// Checks the plain pages: every page loads clean, has one h1, a canonical, a share image that exists, and JSON-LD that parses;
// every internal link resolves; the home page still boots and ?work= opens the card. Run with cwd = devtools.
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path';
const SITE = path.resolve('..', 'site'), B = 'http://127.0.0.1:4319';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
const slugs = fs.readdirSync(path.join(SITE, 'works')).filter((d) => fs.statSync(path.join(SITE, 'works', d)).isDirectory());
const urls = ['/works/', ...slugs.map((s) => `/works/${s}/`), '/404.html'];
const bad = []; const links = new Set(); const titles = new Map();
for (const u of urls) {
  await page.goto(B + u, { waitUntil: 'load' });
  const r = await page.evaluate(() => ({ h1: document.querySelectorAll('h1').length, title: document.title, desc: document.querySelector('meta[name=description]')?.content || '', canon: document.querySelector('link[rel=canonical]')?.href || '', img: document.querySelector('meta[property="og:image"]')?.content || '',
    ld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => { try { return JSON.parse(s.textContent)['@graph'].map((n) => n['@type']).join('+'); } catch (e) { return 'BAD ' + e.message; } }),
    links: [...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => h.startsWith(location.origin)), over: document.documentElement.scrollWidth > innerWidth + 1 }));
  if (r.h1 !== 1) bad.push(u + ' h1=' + r.h1); if (!r.canon.startsWith('https://chad.mx/')) bad.push(u + ' canonical ' + r.canon); if (r.ld.some((x) => x.startsWith('BAD'))) bad.push(u + ' ' + r.ld); if (u !== '/404.html' && !r.ld.length) bad.push(u + ' no json-ld');
  if (r.title.length > 72) bad.push(u + ' title ' + r.title.length); if (u !== '/404.html' && (r.desc.length > 165 || r.desc.length < 40)) bad.push(u + ' desc ' + r.desc.length);
  const f = path.join(SITE, new URL(r.img).pathname); if (!fs.existsSync(f)) bad.push(u + ' missing share image ' + r.img);
  if (r.over) bad.push(u + ' overflows'); if (titles.has(r.title)) bad.push(u + ' duplicate title with ' + titles.get(r.title)); titles.set(r.title, u);
  r.links.forEach((l) => links.add(l.split('#')[0].split('?')[0]));
}
for (const l of links) { const p = new URL(l).pathname; const f = path.join(SITE, p.endsWith('/') ? p + 'index.html' : p); if (!fs.existsSync(f)) bad.push('dead link ' + p); }
const sm = fs.readFileSync(path.join(SITE, 'sitemap.xml'), 'utf8'); const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
for (const l of locs) { const p = new URL(l).pathname; if (!fs.existsSync(path.join(SITE, p, 'index.html'))) bad.push('sitemap dead ' + p); }
console.log('pages', urls.length, '| internal links', links.size, '| sitemap urls', locs.length, '| BAD', bad.length, JSON.stringify(bad.slice(0, 8)));
// phone width
await page.setViewportSize({ width: 360, height: 740 }); for (const u of ['/works/', '/works/conversatrait/']) { await page.goto(B + u); if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) console.log('OVERFLOW at 360', u); }
// home page
await page.setViewportSize({ width: 1280, height: 800 });
await page.goto(B + '/?go&work=ck-031', { waitUntil: 'load' });
await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, { timeout: 90000 }); await page.waitForTimeout(2500);
console.log('home:', JSON.stringify(await page.evaluate(() => ({ title: document.title, ld: JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent)['@graph'].map((n) => n['@type']).join('+'), h1: document.querySelectorAll('h1').length, card: document.querySelector('.project-card h2')?.textContent || null, srLinks: document.querySelectorAll('#top a').length, plain: !!document.querySelector('link[rel=icon]').href }))));
await page.keyboard.press('Escape'); await page.waitForTimeout(500);
await page.evaluate(() => document.getElementById('btn-index').click()); await page.waitForTimeout(700);
console.log('index has plain-page link:', await page.evaluate(() => document.querySelector('.ix-plain')?.getAttribute('href')));
await page.screenshot({ path: 'shots/seo-index-link.png', clip: { x: 100, y: 0, width: 1080, height: 220 } });
console.log('ERRS', errs.length, JSON.stringify(errs.slice(0, 4)));
await b.close();
