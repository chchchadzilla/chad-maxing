// tiny REPL-ish driver: node qa/lead-eval.mjs "<query>" "<js>" ["<js>"...]   (each js result printed)
import { open } from './shell-lib.mjs';
const [query, ...steps] = process.argv.slice(2);
const s = await open(query, { size: [1280, 800] });
for (const st of steps) {
  if (st.startsWith('p=')) { await s.p(Number(st.slice(2)), 1400); continue; }
  if (st.startsWith('sleep=')) { await s.sleep(Number(st.slice(6))); continue; }
  if (st.startsWith('shot=')) { await s.shot(st.slice(5)); continue; }
  if (st.startsWith('tod=')) { await s.tod(Number(st.slice(4))); await s.sleep(500); continue; }
  console.log('EVAL', JSON.stringify(await s.ev(st)));
}
console.log('ERRS', s.errs.length);
await s.close();
