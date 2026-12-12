import { openOs } from './lead-os-lib.mjs';
const s = await openOs('?run=notepad');
await s.sleep(600); await s.click('.w95-window.active textarea', null); await s.type('x'); await s.key('Alt+F4', 600);
console.log(JSON.stringify(await s.ev(`[...document.querySelectorAll('.w95-window.active .w95-btn')].map((b) => [b.textContent, b._key, Math.round(b.getBoundingClientRect().width)])`)));
await s.page.screenshot({ path: 'shots/os/c1-mnemonic.png', clip: { x: 300, y: 250, width: 520, height: 260 } });
await s.key('n', 500); console.log('after pressing N: wins', JSON.stringify(await s.wins()));
console.log('ERRS', s.errs.length); await s.close();
