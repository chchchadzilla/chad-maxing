import { open } from './review-room-lib.mjs';
const s = await open('', { human: true, autoplay: false, waitGate: false });
const pg = s.page;
await pg.waitForFunction(() => !document.getElementById('btn-enter').hidden, null, { timeout: 60000 });
await s.sleep(800);
const info = () => s.ev(`({ stopped: __scroll.lenis.isStopped, html: document.documentElement.className, y: Math.round(scrollY), p: +__scroll.p.toFixed(3), wd: navigator.webdriver })`);
console.log('at gate', JSON.stringify(await info()));
await pg.mouse.move(640, 400);
for (let i = 0; i < 12; i++) { await pg.mouse.wheel(0, 600); await s.sleep(60); }
await s.sleep(1200);
console.log('after wheel', JSON.stringify(await info()));
await pg.keyboard.press('PageDown'); await pg.keyboard.press('Space'); await pg.keyboard.press('End'); await s.sleep(800);
console.log('after keys', JSON.stringify(await info()));
await pg.keyboard.press('Enter'); await s.sleep(1200);
console.log('after Enter', JSON.stringify(await info()), 'loader done', await s.ev(`document.getElementById('loader').classList.contains('done')`));
await pg.mouse.wheel(0, 600); await s.sleep(1200);
console.log('wheel after entering', JSON.stringify(await info()));
await s.close();
