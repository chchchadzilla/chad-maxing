import { open } from './review-room-lib.mjs';
const s = await open('', { human: true, autoplay: false, waitGate: false, init: null });
const pg = s.page;
const log = [];
for (let i = 0; i < 60; i++) { const v = await pg.evaluate(() => window.__scroll && window.__scroll.lenis ? [window.__scroll.lenis.isStopped, document.getElementById('loader-text')?.textContent, !document.getElementById('btn-enter').hidden] : null).catch(() => null); const k = JSON.stringify(v); if (log[log.length - 1] !== k) log.push(k); await pg.waitForTimeout(150); }
console.log(log.join('\n'));
console.log('manual lock ->', await pg.evaluate(() => { window.__scroll.lock(); return window.__scroll.lenis.isStopped; }));
await pg.waitForTimeout(500);
console.log('500 ms later ->', await pg.evaluate(() => window.__scroll.lenis.isStopped));
await s.close();
