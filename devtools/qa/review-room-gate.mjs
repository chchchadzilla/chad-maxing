// Gate, autoplay policy, keyboard-only entry, focus handling.
import { open } from './review-room-lib.mjs';
const s = await open('', { human: true, autoplay: false, waitGate: false });
const pg = s.page;
await pg.waitForFunction(() => !document.getElementById('btn-enter').hidden, null, { timeout: 60000 });
await s.sleep(800);
console.log('GATE errs so far', JSON.stringify(s.errs));
console.log('gate: loaderDone', await s.ev(`document.getElementById('loader').classList.contains('done')`), 'active', await s.ev(`document.activeElement?.id || document.activeElement?.tagName`),
  'audioCtx', await s.ev(`__audio.ctx ? __audio.ctx.state : null`), 'bodyClass', await s.ev(`document.body.className`), 'overflow', await s.ev(`getComputedStyle(document.body).overflow + '/' + getComputedStyle(document.documentElement).overflow`));
// scroll behind the gate
await pg.mouse.move(640, 400);
for (let i = 0; i < 12; i++) { await pg.mouse.wheel(0, 600); await s.sleep(60); }
await s.sleep(1500);
console.log('behind gate after wheel:', JSON.stringify(await s.snap()));
await s.shot('gate-scrolled-behind');
// keyboard-only entry
await pg.keyboard.press('Enter');
await s.sleep(1500);
console.log('after Enter: loaderDone', await s.ev(`document.getElementById('loader').classList.contains('done')`), 'audioCtx', await s.ev(`__audio.ctx ? __audio.ctx.state : null`), 'active', await s.ev(`document.activeElement?.id || document.activeElement?.tagName`));
await s.shot('gate-after-enter');
console.log('snap', JSON.stringify(await s.snap()));
// back to top, then tab through
await s.p(0, 1200);
const seq = [];
for (let i = 0; i < 14; i++) {
  await pg.keyboard.press('Tab');
  seq.push(await pg.evaluate(() => { const a = document.activeElement; if (!a) return 'null'; const cs = getComputedStyle(a); const r = a.getBoundingClientRect();
    return `${a.tagName}${a.id ? '#' + a.id : ''}${a.className ? '.' + String(a.className).split(' ').join('.') : ''}[${(a.textContent || '').trim().slice(0, 18)}] outline=${cs.outlineStyle}/${cs.outlineWidth} vis=${cs.visibility} inOS=${!!a.closest('#os-layer')} rect=${Math.round(r.left)},${Math.round(r.top)}`; }));
}
console.log('TAB ORDER\n' + seq.join('\n'));
await s.close();
