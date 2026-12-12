import { open } from './shell-lib.mjs';
const s = await open('?go&noos', { size: [1366, 800] });
const pg = s.page; await s.tod(13); await s.p(0.77, 2500);
for (let i = 0; i < 3; i++) { const at = await s.at('pc-power'); await pg.mouse.move(at[0], at[1]); await pg.waitForTimeout(700); }
const at = await s.at('pc-power'); console.log('at', JSON.stringify(at), 'hover', await s.ev('__interact.hoveredId'));
await s.shot('lead-power-desk', { x: 866, y: 400, width: 500, height: 400 });
// world position + size of the button and the tower
console.log(await s.ev(`(() => { const o = __office, T3 = o.THREE; const out = {}; for (const id of ['pc-power', 'tower', 'chair']) { const b = new T3.Box3().setFromObject(__interact.get(id).object); out[id] = [b.min.toArray().map((v) => +v.toFixed(2)), b.max.toArray().map((v) => +v.toFixed(2))]; } return JSON.stringify(out); })()`));
await s.close();
