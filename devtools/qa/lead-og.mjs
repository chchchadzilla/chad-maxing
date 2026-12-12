import { open, SHOTS } from './shell-lib.mjs'; import path from 'node:path';
const s = await open('?go', { size: [1200, 630], dsf: 1 }); const pg = s.page; await s.tod(13);
await pg.addStyleTag({ content: '.scroll-cue, .hint, .stations, .hud-tools, .toasts, #tooltip { display: none !important; }' });
await pg.mouse.move(600, 300);
await s.p(0.0, 2500); await pg.screenshot({ path: path.join(SHOTS, 'og-title.png') }); await pg.screenshot({ path: path.resolve('ref', 'og-door.jpg')   /* the clean shot; gen-seo.mjs --cards writes site/assets/img/og-card.jpg from it */, type: 'jpeg', quality: 86 });
await s.close();
