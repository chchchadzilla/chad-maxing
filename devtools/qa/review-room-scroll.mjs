// Scroll robustness: flings, reverse, deep links, resize mid-scroll, reload mid-page.
import { open } from './review-room-lib.mjs';
const mode = process.argv[2] || 'fling';
const diff = (a, b) => Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => `${k}: ${JSON.stringify(a[k])} -> ${JSON.stringify(b[k])}`).join(' | ') || '(same)';

if (mode === 'fling') {
  const s = await open('?go', {});
  await s.tod(13);
  await s.sleep(500);
  const fresh0 = await s.snap(); console.log('fresh0', JSON.stringify(fresh0)); await s.shot('scroll-fresh0');
  // slow walk down and up
  for (let p = 0; p <= 1.0001; p += 0.02) await s.p(p, 140);
  await s.sleep(2500);
  const slow1 = await s.snap(); console.log('slow1', JSON.stringify(slow1));
  for (let p = 1; p >= -0.0001; p -= 0.02) await s.p(Math.max(0, p), 140);
  await s.sleep(4000);
  const slow0 = await s.snap(); console.log('slow0 vs fresh0:', diff(fresh0, slow0)); await s.shot('scroll-slow0');
  // instant fling down/up/down/up within a few frames
  await s.page.evaluate(async () => { const f = () => new Promise((r) => requestAnimationFrame(r)); for (const v of [1, 0, 1, 0.3, 0.9, 0]) { window.__setScroll(v); await f(); await f(); } });
  await s.sleep(5000);
  const fl0 = await s.snap(); console.log('fling0 vs fresh0:', diff(fresh0, fl0)); await s.shot('scroll-fling0');
  // real wheel fling to the bottom and back
  await s.page.mouse.move(400, 500);
  for (let i = 0; i < 30; i++) await s.page.mouse.wheel(0, 3000);
  await s.sleep(6000);
  const w1 = await s.snap(); console.log('wheel1 vs slow1:', diff(slow1, w1)); await s.shot('scroll-wheel1');
  for (let i = 0; i < 40; i++) await s.page.mouse.wheel(0, -3000);
  await s.sleep(7000);
  const w0 = await s.snap(); console.log('wheel0 vs fresh0:', diff(fresh0, w0)); await s.shot('scroll-wheel0');
  console.log('ERRS', JSON.stringify(s.errs));
  await s.close();
}

if (mode === 'deep') {
  for (const q of ['?go&p=0.99', '?go&p=0.57', '?go#computer', '?go#tv']) {
    const s = await open(q, {});
    await s.sleep(5000);
    const sn = await s.snap();
    console.log(q, JSON.stringify(sn));
    await s.shot('scroll-deep-' + q.replace(/[^a-z0-9.]/gi, '_'));
    console.log('  ERRS', JSON.stringify(s.errs));
    await s.close();
  }
}

if (mode === 'resize') {
  const s = await open('?go', { size: [1280, 800] });
  await s.p(0.57, 2500);
  console.log('before', JSON.stringify(await s.snap()));
  await s.page.setViewportSize({ width: 1280, height: 500 }); await s.sleep(3000);
  console.log('1280x500', JSON.stringify(await s.snap()));
  await s.page.setViewportSize({ width: 1280, height: 800 }); await s.sleep(3000);
  console.log('back 1280x800', JSON.stringify(await s.snap()));
  await s.close();
  // phone rotate at the PC
  const m = await open('?go', { size: [390, 844], mobile: true, dsf: 2 });
  await m.p(0.99, 6000);
  console.log('portrait @PC', JSON.stringify(await m.snap())); await m.shot('rotate-0-portrait');
  await m.page.setViewportSize({ width: 844, height: 390 }); await m.sleep(5000);
  console.log('-> landscape', JSON.stringify(await m.snap())); await m.shot('rotate-1-landscape');
  await m.page.setViewportSize({ width: 390, height: 844 }); await m.sleep(5000);
  console.log('-> portrait again', JSON.stringify(await m.snap())); await m.shot('rotate-2-portrait');
  console.log('ERRS', JSON.stringify(m.errs));
  await m.close();
}

if (mode === 'reload') {
  const s = await open('?go', {});
  await s.p(0.9, 4000);
  console.log('before reload', JSON.stringify(await s.snap()));
  await s.page.reload({ waitUntil: 'load' });
  await s.page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, { timeout: 60000 });
  await s.sleep(5000);
  console.log('after reload', JSON.stringify(await s.snap())); await s.shot('reload-090');
  console.log('ERRS', JSON.stringify(s.errs));
  await s.close();
}
