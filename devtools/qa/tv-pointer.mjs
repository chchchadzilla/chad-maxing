// Real pointer: hover / click / rapid click on every TV interactive + every on-screen remote button. node qa/tv-pointer.mjs <tag>
import { open } from './tv-lib.mjs';
const tag = process.argv[2] || 'p0';
const t = await open('?go&noos');
const { page } = t;
const hov = () => page.evaluate(() => { const tip = document.getElementById('tooltip'), h = window.__office.engine.passes.hover; return { id: window.__interact.hoveredId, tipOn: tip.classList.contains('on'), tip: tip.textContent, cursor: document.body.style.cursor, outline: h.enabled ? h.selectedObjects.map((o) => o.name || o.type).join(',') : '' }; });
const log = (...a) => console.log(...a);

// --- A. the remote prop, from the room station ---
await t.p(0.235, 1600);
let [x, y] = await t.moveTo('tv-remote'); await t.sleep(400);
log('A hover remote', JSON.stringify(await hov()), [x, y]);
await t.shot(`tv-${tag}-hover-remote`);
await page.mouse.click(x, y); await t.sleep(250);
await t.shot(`tv-${tag}-remote-hop`);
log('A panel open', await t.ev(`!!document.querySelector('.tv-remote-panel')`), 'remoteY', await t.ev(`+__office.room.tv.remoteProp.position.y.toFixed(3)`));
for (let i = 0; i < 6; i++) { await page.mouse.click(x, y); await t.sleep(70); }
await t.sleep(1600);
log('A after rapid', await t.ev(`(() => { const r = __office.room.tv.remoteProp; return { y: +r.position.y.toFixed(4), rz: +r.rotation.z.toFixed(3), s: r.scale.toArray().map((v) => +v.toFixed(3)), panels: document.querySelectorAll('.tv-remote-panel').length }; })()`));
await t.shot(`tv-${tag}-remote-panel-room`);
// power on from the room with the panel's power button (real click)
const btn = (k) => page.locator(`.tv-remote [data-key="${k}"]`);
await btn('power').click(); await t.sleep(2600);
log('A panel power ->', JSON.stringify(await t.tv()));
await t.shot(`tv-${tag}-room-on`);
await btn('power').click(); await t.sleep(600);
log('A panel power off ->', JSON.stringify(await t.tv()));
await page.locator('.tv-remote-panel .card-x').click(); await t.sleep(400);

// --- B. at the TV station, set off: hover + click the screen ---
await page.mouse.move(700, 120);
await t.p(0.57, 1800);
log('B arrive (intent off)', JSON.stringify(await t.tv()));
[x, y] = await t.moveCv(640, 300); await t.sleep(400);
log('B hover screen off', JSON.stringify(await hov()));
await t.shot(`tv-${tag}-hover-screen-off`);
await page.mouse.click(x, y); await t.sleep(300);
await page.mouse.click(x, y); await t.sleep(200);            // click during the boot splash
await t.sleep(3600);
log('B clicked on', JSON.stringify(await t.tv()), JSON.stringify(await hov()));
// hover the dock, click HDMI 3 directly
[x, y] = await t.moveCv(710, 620); await t.sleep(500);
await t.shot(`tv-${tag}-hover-dock`);
await page.mouse.click(x, y); await t.sleep(1200);
log('B click tile hdmi3 ->', JSON.stringify(await t.tv()));
await t.clickCv(120, 680); await t.sleep(1000);               // BACK hint cap
log('B click BACK hint ->', (await t.tv()).screen);

// power nub: hover, click, rapid
[x, y] = await t.moveTo('tv-power'); await t.sleep(400);
log('B hover power', JSON.stringify(await hov()), [x, y]);
await t.shot(`tv-${tag}-hover-power`);
await page.mouse.click(x, y); await t.sleep(1800);
log('B power click ->', JSON.stringify(await t.tv()));
[x, y] = await t.moveTo('tv-power'); await t.sleep(300);
log('B hover power (off)', JSON.stringify(await hov()));
for (let i = 0; i < 7; i++) { await page.mouse.click(x, y); await t.sleep(60); }
await t.sleep(3200);
log('B 7 rapid clicks ->', JSON.stringify(await t.tv()), 'podScale', await t.ev(`__interact.get('tv-power').object.scale.toArray().map((v) => +v.toFixed(3))`));
// sticky note
[x, y] = await t.moveTo('tv-note'); await t.sleep(400);
log('B hover note', JSON.stringify(await hov()), [x, y]);
await page.mouse.click(x, y); await t.sleep(120); await t.shot(`tv-${tag}-note-flap`);
for (let i = 0; i < 4; i++) { await page.mouse.click(x, y); await t.sleep(90); }
await t.sleep(1500);
log('B note', await t.ev(`+__interact.get('tv-note').object.rotation.x.toFixed(4)`), 'toasts', await t.ev(`[...document.querySelectorAll('.toast')].map((e) => e.textContent)`));

// --- C. the chip + every remote button with real clicks ---
await page.mouse.move(700, 120);
log('C chip visible', await t.ev(`getComputedStyle(document.querySelector('.tv-remote-chip')).visibility`));
await page.locator('.tv-remote-chip').click(); await t.sleep(500);
await t.shot(`tv-${tag}-panel-tv`);
const scr = async () => (await t.tv()).screen;
const vol0 = await t.ev('__audio.volume');
await btn('home').click(); await t.sleep(600);
await btn('left').click(); await t.sleep(250); await btn('left').click(); await t.sleep(250);     // APPS -> MIRROR
await btn('ok').click(); await t.sleep(1200); log('C left,left,ok ->', await scr());
await btn('back').click(); await t.sleep(900); log('C back ->', await scr());
await btn('right').click(); await t.sleep(250); await btn('right').click(); await t.sleep(250);   // -> APPS
await btn('ok').click(); await t.sleep(1300); log('C right,right,ok ->', await scr());
await btn('menu').click(); await t.sleep(1000); log('C menu ->', await scr());
await btn('down').click(); await t.sleep(250); await btn('down').click(); await t.sleep(250); await btn('up').click(); await t.sleep(250);
await btn('ok').click(); await t.sleep(1300); log('C down,down,up,ok ->', await scr());
await btn('home').click(); await t.sleep(900); log('C home ->', await scr());
await btn('volup').click(); await t.sleep(250); log('C vol+', vol0, '->', await t.ev('__audio.volume'));
await t.shot(`tv-${tag}-panel-vol`);
await btn('voldown').click(); await t.sleep(250); log('C vol-', await t.ev('__audio.volume'));
await btn('mute').click(); await t.sleep(250); log('C mute', await t.ev('__audio.muted'), 'hud pressed', await t.ev(`document.getElementById('btn-sound').getAttribute('aria-pressed')`));
await btn('mute').click(); await t.sleep(250); log('C unmute', await t.ev('__audio.muted'));
// after clicking panel buttons, Enter must still reach the TV
await page.keyboard.press('Enter'); await t.sleep(1300); log('C Enter after panel clicks ->', await scr());
await page.keyboard.press('Backspace'); await t.sleep(900);
await btn('power').click(); await t.sleep(900); log('C power ->', JSON.stringify(await t.tv()), 'ir lit', await t.ev(`document.querySelector('.tv-remote-panel').classList.contains('tv-is-on')`));
await btn('ok').click(); await t.sleep(300); log('C ok while off ->', JSON.stringify(await t.tv()));
await btn('power').click(); await t.sleep(2600);
// drag the panel by its header
const hb = await page.locator('.tv-remote-panel > header').boundingBox();
await page.mouse.move(hb.x + 40, hb.y + 12); await page.mouse.down(); await page.mouse.move(hb.x + 400, hb.y - 200, { steps: 8 }); await page.mouse.up(); await t.sleep(300);
await t.shot(`tv-${tag}-panel-dragged`);
log('C scroll hold leak?', await t.ev(`(() => { const y = scrollY; return y; })()`));
await page.locator('.tv-remote-panel .card-x').click(); await t.sleep(400);
log('C chip back', await t.ev(`document.querySelector('.tv-remote-chip').classList.contains('on')`));

// --- D. station nav dot, then Enter ---
await t.p(0.30, 900);
await page.locator('.stations [data-station="tv"]').click();
await t.sleep(5200);
log('D nav dot ->', JSON.stringify(await t.tv()));
await page.keyboard.press('ArrowLeft'); await t.sleep(300);
await page.keyboard.press('Enter'); await t.sleep(1400);
log('D Enter after nav-dot click ->', JSON.stringify(await t.tv()));
await t.shot(`tv-${tag}-after-navdot-enter`);
log('ERRS', t.errs.length, JSON.stringify(t.errs));
await t.close();
