// Lifecycle: no-WebGL fallback, context loss, hidden tab, video/network, mute persistence.
import { open } from './review-room-lib.mjs';
const mode = process.argv[2];

if (mode === 'nowebgl') {
  const s = await open('', { human: true, waitGate: false, quiet: true, init: `const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { if (/webgl/.test(t)) return null; return g.call(this, t, ...a); };` });
  await s.sleep(4000);
  console.log('errs', JSON.stringify(s.errs.map((e) => e.slice(0, 140))));
  console.log('state', await s.ev(`({ body: document.body.className, loaderText: document.getElementById('loader-text').textContent, btn: document.getElementById('btn-enter').textContent, btnHidden: document.getElementById('btn-enter').hidden, focus: document.activeElement?.id || document.activeElement?.tagName, barWidth: document.getElementById('loader-fill').style.width })`));
  await s.shot('nowebgl-0-gate');
  await s.page.click('#btn-enter'); await s.sleep(900);
  console.log('after click: modal', await s.ev('__ui.modalOpen'), 'focus', await s.ev(`document.activeElement?.tagName + '.' + document.activeElement?.className`));
  await s.shot('nowebgl-1-index');
  // open a project, try "Open on the PC"
  await s.page.click('.ix-list li button'); await s.sleep(600);
  await s.shot('nowebgl-2-card');
  const before = s.errs.length;
  await s.page.click('.pc-links button.ghost'); await s.sleep(900);
  console.log('after "Open on the PC": modal', await s.ev('__ui.modalOpen'), 'new errs', JSON.stringify(s.errs.slice(before)));
  await s.shot('nowebgl-3-after-open-on-pc');
  // is there a way back to the list?
  await s.page.click('#btn-index', { timeout: 2000 }).catch((e) => console.log('click #btn-index failed: ' + e.message.split('\n')[0]));
  await s.sleep(600);
  console.log('after clicking "All 105 works": modal', await s.ev('__ui.modalOpen'), 'hud visible', await s.ev(`getComputedStyle(document.querySelector('.hud-tools')).visibility + '/' + getComputedStyle(document.getElementById('captions')).visibility`), 'title cap opacity', await s.ev(`getComputedStyle(document.querySelector('.cap-title')).opacity`), 'scrollHeight', await s.ev('document.documentElement.scrollHeight'));
  await s.shot('nowebgl-4-dead-end');
  await s.close();
}

if (mode === 'ctxloss') {
  const s = await open('?go', {});
  await s.p(0.235, 2500); await s.tod(13); await s.sleep(800);
  await s.shot('ctxloss-0-before');
  await s.ev(`(window.__lc = __office.engine.renderer.getContext().getExtension('WEBGL_lose_context'), window.__lc.loseContext(), 1)`);
  await s.sleep(1500);
  await s.shot('ctxloss-1-lost');
  await s.ev(`(window.__lc.restoreContext(), 1)`);
  await s.sleep(4000);
  await s.shot('ctxloss-2-restored');
  console.log('perf after restore', JSON.stringify(await s.perf()));
  await s.p(0.57, 5000); await s.shot('ctxloss-3-tv');
  await s.p(0.99, 6000); await s.shot('ctxloss-4-os');
  console.log('ERRS', JSON.stringify(s.errs.map((e) => e.slice(0, 200))));
  await s.close();
}

if (mode === 'hidden') {
  const s = await open('?go', {});
  await s.page.mouse.click(640, 400); // gesture
  await s.p(0.9, 9000); // PC boots, fire ignites
  console.log('before hide: vis', await s.ev('document.visibilityState'), 'ctx', await s.ev('__audio.ctx?.state'), 'fireLoop', await s.ev(`__audio.hasLoop('desk-fire')`), 'pcOn', await s.ev('__office.state.pcOn'));
  const other = await s.context.newPage(); await other.goto('about:blank'); await other.bringToFront();
  await s.sleep(500);
  const t0 = await s.ev('({ vis: document.visibilityState, ctx: __audio.ctx?.state, t: __audio.ctx?.currentTime, et: __office.engine.time })');
  await new Promise((r) => setTimeout(r, 6000));
  const t1 = await s.ev('({ vis: document.visibilityState, ctx: __audio.ctx?.state, t: __audio.ctx?.currentTime, et: __office.engine.time, fireLoop: __audio.hasLoop("desk-fire") })');
  console.log('hidden t0', JSON.stringify(t0)); console.log('hidden +6s', JSON.stringify(t1));
  await s.page.bringToFront(); await s.sleep(1500);
  console.log('back: vis', await s.ev('document.visibilityState'), 'engine dt', await s.ev('__office.engine.dt'));
  console.log('ERRS', JSON.stringify(s.errs));
  await s.close();
}

if (mode === 'net') {
  const s = await open('?go&noos', { waitGate: false });
  const sizes = {};
  s.page.on('response', async (r) => { try { const h = r.headers(); sizes[r.url().replace('http://127.0.0.1:4319/', '')] = Number(h['content-length'] || 0); } catch {} });
  await s.page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, { timeout: 60000 });
  await s.sleep(2500);
  const media = s.reqs.filter((u) => /\.(mp4|ogg|jpg|png|webp)$/.test(u)).map((u) => u.replace('http://127.0.0.1:4319/', ''));
  console.log('requests at load:', s.reqs.length, 'media:', JSON.stringify(media));
  const n0 = s.reqs.length;
  // slow link, then walk to the TV
  const cdp = await s.context.newCDPSession(s.page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 50 * 1024, uploadThroughput: 20 * 1024 });
  const t0 = Date.now();
  await s.p(0.57, 400);
  const lines = [];
  for (let i = 0; i < 10; i++) { await s.sleep(1000); lines.push(await s.ev(`({ t: ${i + 1}, tvOn: __office.state.tvOn, frame: +__office.engine.perf.frame.toFixed(1), ready: __office.room.tv.launcher && document.querySelectorAll('video').length, vr: (() => { const v = __office.room.tv.launcher; return 0; })() })`)); }
  console.log(lines.map((l) => JSON.stringify(l)).join('\n'));
  await s.shot('net-slow-tv-10s');
  console.log('new requests after TV on:', JSON.stringify(s.reqs.slice(n0).map((u) => u.replace('http://127.0.0.1:4319/', ''))));
  console.log('ERRS', JSON.stringify(s.errs));
  await s.close();
}

if (mode === 'mute') {
  const s = await open('?go&noos', {});
  await s.page.click('#btn-sound'); await s.sleep(300);
  console.log('after click: muted', await s.ev('__audio.muted'), 'aria', await s.ev(`document.getElementById('btn-sound').getAttribute('aria-pressed')`), 'ls', await s.ev(`localStorage.getItem('office.muted')`), 'title', await s.ev(`document.getElementById('btn-sound').title + ' / label=' + document.getElementById('btn-sound').getAttribute('aria-label')`));
  await s.page.reload({ waitUntil: 'load' });
  await s.page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, { timeout: 60000 });
  await s.sleep(1500);
  console.log('after reload: muted', await s.ev('__audio.muted'), 'aria', await s.ev(`document.getElementById('btn-sound').getAttribute('aria-pressed')`), 'masterGain', await s.ev('__audio.master.gain.value'));
  // TV film sound while muted
  await s.p(0.57, 6000);
  console.log('tv on', await s.ev('__office.state.tvOn'), 'videos', await s.ev(`(() => { const v = __office.room.tv; return 1; })()`));
  await s.close();
}
