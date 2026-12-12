import { openOs } from './lead-os-lib.mjs';
const s = await openOs('');
await s.dbl('.os-icon', 'My Projects');
await s.sleep(600);
console.log('WINS', JSON.stringify(await s.ev(`[...__os.wm.windows].map((w) => ({ id: w.id, title: w.title, app: w.appId || w.app?.id }))`)));
console.log(await s.ev(`JSON.stringify({ cls: [...new Set([...__os.root.querySelectorAll('.os-windows *')].map((e) => typeof e.className === 'string' ? e.className : '').filter(Boolean))].slice(0, 120) })`));
await s.shot('a1-projects');
await s.close();
