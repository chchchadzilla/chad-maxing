// Sit through real time: boot, the film-sound pass, the 25 s chrome fade, the 60 s loop point, the 1 min sleep timer.
import { open } from './tv-lib.mjs';
const tag = process.argv[2] || 'rt0';
const t = await open('?go&noos');
const { page } = t;
await page.mouse.move(720, 450);
await t.sweep(0.40, 0.57, 40, 40);
await t.sleep(300);

await page.evaluate(() => {
  const tv = window.__office.room.tv, L = tv.launcher, v = L.env.video;
  const Q = window.__qa = { draws: 0, ev: [], frames: [], t0: performance.now(), lum: [] };
  const d0 = L.draw; L.draw = function () { Q.draws++; return d0.apply(this, arguments); };
  for (const n of ['stalled', 'waiting', 'seeking', 'seeked', 'pause', 'play', 'playing', 'ended', 'error', 'emptied', 'suspend', 'abort'])
    v.addEventListener(n, () => Q.ev.push(`${((performance.now() - Q.t0) / 1000).toFixed(2)}s ${n}@${v.currentTime.toFixed(2)}`));
  const cb = (now, meta) => { Q.frames.push([performance.now(), meta.mediaTime]); if (Q.frames.length > 4000) Q.frames.splice(0, 2000); v.requestVideoFrameCallback(cb); };
  v.requestVideoFrameCallback(cb);
  // luminance of the canvas centre, sampled near the loop point
  const probe = document.createElement('canvas'); probe.width = 32; probe.height = 18; const pc = probe.getContext('2d', { willReadFrequently: true });
  Q.sample = () => { pc.drawImage(tv.canvas, 0, 0, 32, 18); const d = pc.getImageData(0, 0, 32, 18).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return +(s / (d.length / 4 * 3)).toFixed(1); };
});
const snap = () => page.evaluate(() => { const tv = window.__office.room.tv, L = tv.launcher, v = L.env.video, a = window.__audio, Q = window.__qa;
  return { t: +((performance.now() - Q.t0) / 1000).toFixed(1), vt: +v.currentTime.toFixed(2), paused: v.paused, rs: v.readyState, muted: v.muted, idle: +L.idle.toFixed(1), hidden: L.chromeHidden, pass: +L.passLeft.toFixed(1), wants: L.wantsFilmSound(), draws: Q.draws, lum: Q.sample(), on: tv.state.on, ctx: a.ctx?.state }; });

let last = 0;
for (let i = 0; i < 300; i++) {
  const s = await snap();
  if (i % 8 === 0) { console.log(JSON.stringify(s), 'draws/s', ((s.draws - last) / 2).toFixed(1)); last = s.draws; }
  if (Math.abs(s.idle - 12) < 0.13) await t.shot(`tv-${tag}-idle12`);
  if (Math.abs(s.idle - 26.5) < 0.13) await t.shot(`tv-${tag}-fading`);
  if (Math.abs(s.idle - 31) < 0.13) await t.shot(`tv-${tag}-faded`);
  if (s.t > 70) break;
  await t.sleep(250);
}
// loop analysis: frame gaps + luminance around the wrap
const loop = await page.evaluate(() => { const Q = window.__qa, f = Q.frames; let wrap = -1; for (let i = 1; i < f.length; i++) if (f[i][1] < f[i - 1][1] - 5) wrap = i;
  if (wrap < 0) return { wrap: false, n: f.length };
  const gaps = []; for (let i = Math.max(1, wrap - 20); i < Math.min(f.length, wrap + 20); i++) gaps.push(+(f[i][0] - f[i - 1][0]).toFixed(0));
  let maxAll = 0; for (let i = 1; i < f.length; i++) maxAll = Math.max(maxAll, f[i][0] - f[i - 1][0]);
  return { wrap: true, before: f[wrap - 1][1], after: f[wrap][1], gapAtWrap: +(f[wrap][0] - f[wrap - 1][0]).toFixed(0), gaps, maxAll: +maxAll.toFixed(0), ev: Q.ev }; });
console.log('LOOP', JSON.stringify(loop));
console.log('ERRS so far', t.errs.length, JSON.stringify(t.errs));

// --- sleep timer: Settings > Sleep > 1 minute, with the keyboard ---
const key = async (k, wait = 350) => { await page.keyboard.press(k); await t.sleep(wait); };
await key('l', 1200);                               // menu -> control room (first press may only wake the chrome)
if ((await t.tv()).screen !== 'control') await key('l', 1200);
await key('ArrowDown', 400); await key('ArrowDown', 500);   // Sound -> Picture -> Sleep
await key('Enter', 1000);
await key('ArrowRight', 500);                       // Off -> 1 minute
await t.shot(`tv-${tag}-sleep-set`);
await key('Backspace', 400); await key('Backspace', 900);
await t.shot(`tv-${tag}-sleep-home`);
const tSet = Date.now();
let offAt = 0;
for (let i = 0; i < 150; i++) {
  const s = await t.tv();
  if (!s.on) { offAt = Date.now(); break; }
  if (i % 20 === 0) console.log('sleepLeft', await t.ev(`__office.room.tv.launcher.sleepLeft`));
  await t.sleep(500);
}
console.log('SLEEP off after', offAt ? ((offAt - tSet) / 1000).toFixed(1) + 's' : 'NEVER', JSON.stringify(await t.tv()), 'video paused', await t.ev(`__office.room.tv.launcher.env.video.paused`), 'muted', await t.ev(`__office.room.tv.launcher.env.video.muted`));
await t.sleep(1500);
await t.shot(`tv-${tag}-slept`);
const d1 = await t.ev('__qa.draws'); await t.sleep(3000); console.log('draws while off (3s):', (await t.ev('__qa.draws')) - d1);
console.log('EV', JSON.stringify(await t.ev('__qa.ev')));
console.log('ERRS', t.errs.length, JSON.stringify(t.errs));
await t.close();
