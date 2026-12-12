// Keyboard tour of every FortuiTV screen after arriving by real wheel scrolling. node qa/tv-tour.mjs <tag> [WxH] [mobile]
import { open } from './tv-lib.mjs';
const tag = process.argv[2] || 't0';
const size = (process.argv[3] || '1440x900').split('x').map(Number);
const mobile = process.argv[4] === 'mobile';
const t = await open('?go&noos', { size, mobile });
const { page } = t;
await page.mouse.move(size[0] / 2, size[1] / 2);

// --- arrive by wheel (or by __setScroll steps on touch) ---
const leanLog = [];
let guard = 0;
while (guard++ < 400) {
  const s = await t.tv();
  if (guard % 6 === 0) leanLog.push(`${s.p.toFixed(3)}:${s.on ? 'on' : 'off'}:${s.lean}`);
  if (s.p >= 0.565) break;
  if (mobile) await t.ev(`window.scrollBy(0, 90)`); else await page.mouse.wheel(0, 120);
  await t.sleep(45);
}
console.log('ARRIVE', leanLog.join(' '));
for (let i = 0; i < 8; i++) { await t.sleep(400); const s = await t.tv(); leanLog.push(s.lean); }
console.log('SETTLE', JSON.stringify(await t.tv()), leanLog.slice(-8).join(' '));
await t.shot(`tv-${tag}-home`);

const key = async (k, wait = 350) => { await page.keyboard.press(k); await t.sleep(wait); };
const scrollY = () => t.ev('Math.round(scrollY)');
const y0 = await scrollY();

// left/right on home must not scroll the page
for (let i = 0; i < 3; i++) await key('ArrowLeft', 120);
for (let i = 0; i < 3; i++) await key('ArrowRight', 120);
console.log('SCROLL after L/R', (await scrollY()) - y0);

async function tile(index, name, inside) {
  await key('Backspace', 500); await key('h', 600);                 // home, focus APPS (index 6)
  const s0 = await t.tv();
  if (s0.screen !== 'home') { await key('h', 800); }
  const d = index - 6;
  for (let i = 0; i < Math.abs(d); i++) await key(d < 0 ? 'ArrowLeft' : 'ArrowRight', 140);
  await key('Enter', 1500);
  const s = await t.tv();
  console.log('TILE', name, '->', s.screen, 'scrollΔ', (await scrollY()) - y0);
  await t.shot(`tv-${tag}-${name}`);
  if (inside) await inside();
}

await tile(0, 'uplink', async () => {
  await t.sleep(4500); await key('ArrowDown'); await key('ArrowDown'); await t.shot(`tv-${tag}-uplink-found`);
  await key('Enter', 900); console.log('uplink OK ->', JSON.stringify(await t.tv()), await t.ev(`document.querySelector('.project-card h2')?.textContent`));
  await key('ArrowDown', 200); console.log('arrow w/ modal: scrollΔ', (await scrollY()) - y0, JSON.stringify(await t.tv()));
  await key('Escape', 600); console.log('after esc', JSON.stringify(await t.tv()));
});
await tile(1, 'hdmi1', async () => { await key('Enter'); });
await tile(2, 'hdmi2');
await tile(3, 'hdmi3', async () => { await key('Enter', 500); await t.shot(`tv-${tag}-hdmi3-toast`); });
await tile(4, 'mirror', async () => { await key('Enter', 500); await t.shot(`tv-${tag}-mirror-toast`); });
await tile(5, 'film', async () => {
  await key('Enter', 400); await t.shot(`tv-${tag}-film-paused`); await key('Enter', 300);
  await key('ArrowRight', 500); await t.shot(`tv-${tag}-film-skip`);
});
await tile(6, 'highway', async () => {
  await t.sleep(2500); await t.shot(`tv-${tag}-highway-2`);
  await key('l', 900); console.log('menu ->', (await t.tv()).screen); await t.shot(`tv-${tag}-list`);
  for (let i = 0; i < 4; i++) await key('ArrowDown', 120);
  await key('ArrowRight', 500); await t.shot(`tv-${tag}-list-2`);
  await key('Enter', 1300); await t.shot(`tv-${tag}-detail`);
  await key('ArrowRight', 700); await t.shot(`tv-${tag}-detail-2`);
  await key('Enter', 900); console.log('detail OK ->', await t.ev(`document.querySelector('.project-card h2')?.textContent`));
  await t.shot(`tv-${tag}-dossier`);
  await key('Escape', 600);
  console.log('after esc', JSON.stringify(await t.tv()));
});
await tile(7, 'control', async () => {
  await key('ArrowDown', 500); await t.shot(`tv-${tag}-control-2`);
  await key('Enter', 1100); await t.shot(`tv-${tag}-control-panel`);
  await key('ArrowRight', 300); await key('ArrowDown', 300); await key('Enter', 400); await t.shot(`tv-${tag}-control-panel-2`);
  await key('Enter', 400);
  await key('Backspace', 500);
  for (const n of ['sleep', 'cast', 'about', 'fortuity', 'sound']) { await key('ArrowDown', 450); await key('Enter', 1000); await t.shot(`tv-${tag}-control-${n}`); await key('Backspace', 400); }
});
await key('Backspace', 600); await key('h', 600);
await key('=', 300); await t.shot(`tv-${tag}-osd-vol`); await key('-', 300);
await key('m', 400); await t.shot(`tv-${tag}-osd-mute`); await key('m', 300);
console.log('FINAL', JSON.stringify(await t.tv()), 'scrollΔ', (await scrollY()) - y0, 'ERRS', t.errs.length);
await t.close();
