// Which of the desk's interactives can a real pointer reach, and from which rail pose?
import { open } from './desk-lib.mjs';
const size = (process.argv[2] || '1440x900').split('x').map(Number);
const mobile = process.argv[3] === 'mobile';
const q = await open('?go&noos', { size, mobile, touch: mobile });
const ids = await q.ev(`(() => { const d = __office.room.desk.group; return __interact.ids().filter((id) => { let o = __interact.get(id).object; for (; o; o = o.parent) if (o === d) return true; return false; }); })()`);
console.log('IDS', ids.join(','));
const table = {};
for (const p of [0.70, 0.77, 0.83, 0.88, 0.93, 0.99]) {
  await q.p(p, 1100);
  for (const id of ids) { const f = await q.find(id); (table[id] ||= []).push(f && f.x != null ? `${p}:${f.hits}/${f.total}@${f.x},${f.y}(${f.w}x${f.h})` : `${p}:-`); }
}
for (const id of ids) console.log(id.padEnd(14), table[id].join('  '));
await q.close();
