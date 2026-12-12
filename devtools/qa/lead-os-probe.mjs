import { openOs } from './lead-os-lib.mjs';
const s = await openOs('');
console.log(await s.ev(`JSON.stringify({ os: Object.keys(__os).slice(0, 60), wm: Object.keys(__os.wm), fs: Object.keys(__os.fs).slice(0, 40), root: __os.root.getBoundingClientRect().toJSON(), cls: [...new Set([...__os.root.querySelectorAll('*')].map((e) => typeof e.className === 'string' ? e.className.split(' ')[0] : '').filter(Boolean))].slice(0, 80) })`));
await s.shot('probe-desktop');
await s.close();
