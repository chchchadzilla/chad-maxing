import { openOs } from './review-os-lib.mjs';
const s = await openOs('');
const apps = await s.ev(`[...__os.apps.values()].map(d => ({id:d.id,name:d.name,exe:d.exe,single:!!d.single,startMenu:d.startMenu||null,desktop:!!d.desktop,types:d.fileTypes||[]}))`);
console.log(JSON.stringify(apps));
const base = await s.ev(`__probe.snap()`);
const baseRate = await s.ev(`__probe.rate(600)`);
console.log('BASE', JSON.stringify({ L: base.L.length, I: base.I, rate: baseRate }));
for (const a of apps) {
  const before = await s.ev(`__probe.snap()`);
  const e0 = s.errs.length;
  await s.ev(`(__os.launch(${JSON.stringify(a.id)}), 1)`);
  await s.sleep(900);
  const openWins = await s.wins();
  const running = await s.ev(`__probe.rate(500)`);
  // second launch (double-launch)
  await s.ev(`(__os.launch(${JSON.stringify(a.id)}), 1)`);
  await s.sleep(500);
  const wins2 = await s.wins();
  // close everything via real close; force after
  await s.ev(`(async()=>{ for (const w of [...__os.wm.windows].reverse()) { try { const r = w.close(); if (r && r.then) await Promise.race([r, new Promise(r=>setTimeout(r,300))]); } catch(e) { console.error('close threw', e); } } await new Promise(r=>setTimeout(r,200)); __os.wm.closeAll(); return 1; })()`);
  await s.sleep(700);
  const after = await s.ev(`__probe.snap()`);
  const rate = await s.ev(`__probe.rate(600)`);
  const d = await s.ev(`__probe.diff(${JSON.stringify(before)}, ${JSON.stringify(after)})`);
  const left = await s.wins();
  console.log('APP', a.id, JSON.stringify({ wins1: openWins.map(w => w.title), n2: wins2.length, runRaf: running.raf, afterRaf: rate.raf, afterTimeouts: rate.timeouts, rafStacks: rate.raf > 2 ? rate.stacks : undefined, leakL: d.L, leakI: d.I, live: d.live, left: left.length, errs: s.errs.slice(e0) }));
}
await s.close();
