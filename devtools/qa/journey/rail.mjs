// Forward + backward pass over the whole rail. usage: node qa/journey/rail.mjs <tag> <WxH> [mobile] [step] [extraQuery]
import fs from 'node:fs'; import path from 'node:path';
import { launch, logger, ready, setP, SNAP, NEAR, SHOTS, BASE, contactSheets, imgDiff, here } from './lib.mjs';
const tag = process.argv[2] || 'd1440'; const [W, H] = (process.argv[3] || '1440x900').split('x').map(Number);
const mobile = process.argv[4] === 'mobile'; const step = Number(process.argv[5] || 0.02); const extra = process.argv[6] || 'noos';
const back = process.argv[7] !== 'noback';
const log = logger('rail-' + tag);
const browser = await launch();
const ctxOpts = { viewport: { width: W, height: H }, deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile };
const context = await browser.newContext(ctxOpts);
const page = await context.newPage(); log.attach(page, tag);
await page.goto(`${BASE}?go&${extra}`, { waitUntil: 'load' });
await ready(page, 3000);
const dir = path.join(SHOTS, 'journey-frames'); fs.mkdirSync(dir, { recursive: true });
const EXTRA = () => { const r = window.__office.room; const o = {}; try { o.door = +r.shell.door.pivot.rotation.y.toFixed(3); o.arm = r.shell.arm.root.visible; } catch {} try { o.shades = +r.windows.openness.toFixed(3); } catch {} try { o.tv = r.tv.state.on; o.tvIntent = r.tv.state.intent; o.tvScreen = r.tv.state.screen; } catch {} try { o.led = r.lights.state.power; } catch {} return o; };
const rows = []; const N = Math.round(1 / step);
const run = async (dirn) => {
  const items = [];
  for (let k = 0; k <= N; k++) {
    const i = dirn > 0 ? k : N - k; const p = +(i * step).toFixed(4);
    await setP(page, p, 700);
    const snap = await page.evaluate(SNAP); Object.assign(snap, await page.evaluate(EXTRA)); snap.near = await page.evaluate(NEAR, 11);
    snap.dir = dirn; snap.target = p;
    const file = path.join(dir, `${tag}-${dirn > 0 ? 'f' : 'b'}-${String(Math.round(p * 1000)).padStart(4, '0')}.png`);
    await page.screenshot({ path: file }); snap.file = file; rows.push(snap);
    items.push({ file, label: `${tag} ${dirn > 0 ? 'FWD' : 'BACK'} p=${p.toFixed(3)} ${snap.station} near=${snap.near.min}` });
  }
  return items;
};
const fwd = await run(1);
let bwd = [];
if (back) bwd = await run(-1);
fs.writeFileSync(path.join(here, `rail-${tag}.json`), JSON.stringify(rows, null, 1));
const portrait = H > W;
const sheetOpts = portrait ? { cols: 6, rows: 1, cw: 330, ch: Math.round(330 * H / W) } : { cols: 3, rows: H / W < 0.55 ? 3 : 2, cw: 720, ch: Math.round(720 * H / W) };
const s1 = await contactSheets(browser, fwd, path.join(SHOTS, `journey-${tag}-fwd`), sheetOpts);
console.log('SHEETS', s1.join('\n'));
if (back) {
  const s2 = await contactSheets(browser, bwd, path.join(SHOTS, `journey-${tag}-back`), sheetOpts);
  console.log('SHEETS', s2.join('\n'));
  // diff fwd vs back
  const dp = await context.newPage(); await dp.goto('about:blank');
  const f = rows.filter((r) => r.dir > 0), b = rows.filter((r) => r.dir < 0);
  for (const a of f) { const m = b.find((x) => x.target === a.target); if (!m) continue; const d = await imgDiff(dp, a.file, m.file);
    const st = (r) => `door=${r.door} arm=${r.arm} shades=${r.shades} tv=${r.tv}/${r.tvIntent} led=${r.led} st=${r.station} nav=${r.navOn}`;
    console.log(`DIFF p=${a.target.toFixed(2)} mean=${d.mean} big%=${d.bigPct} | F ${st(a)} | B ${st(m)}${st(a) !== st(m) ? '  <<< STATE MISMATCH' : ''}`); }
}
for (const r of rows.filter((r) => r.dir > 0)) console.log(`ROW p=${r.target.toFixed(2)} got=${r.p} st=${r.station} nav=${r.navOn} near=${r.near.min}(${r.near.name}@${r.near.at}) caps=${r.caps.map((c) => `[${c.text.slice(0, 22)} op${c.op.toFixed(2)} ${c.x},${c.y} ${c.w}x${c.h}]`).join('')} hint=${r.hint?.op > 0.1 ? `"${r.hint.text}" ${r.hint.x},${r.hint.y} ${r.hint.w}x${r.hint.h}` : '-'} cue=${r.cue?.op} docW=${r.docW}/${r.innerW} perf=${r.perf.f}ms q=${r.quality}`);
console.log('CONSOLE', JSON.stringify(log.summary(), null, 1));
await browser.close();
