import { open } from './tv-lib.mjs';
const t = await open('?go&noos');
const { page } = t;
await t.p(0.235, 1600);
const [x, y] = await t.at('tv-remote');
console.log(x, y);
for (const [dx, dy] of [[0, 0], [10, -6], [-20, 0], [20, 4], [0, -10]]) {
  await page.mouse.move(x + dx, y + dy, { steps: 3 }); await t.sleep(300);
  console.log(dx, dy, await t.ev(`({ el: document.elementFromPoint(${x + dx}, ${y + dy})?.outerHTML.slice(0, 80), hov: __interact.hoveredId, entered: __office.state.entered })`));
}
await t.shot('tv-dbg-remote', { x: 0, y: 700, width: 400, height: 200 });
await t.close();
