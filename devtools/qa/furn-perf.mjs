import { open } from './furn-lib.mjs';
for (const [name, q] of [['empty', '?go&noos&mods=-'], ['mine', '?go&noos&mods=furniture,clock'], ['full', '?go&noos']]) {
  const s = await open(q + '&p=0.235');
  await s.sleep(1500);
  const a = await s.perf(12, 200);
  await s.p(0.57, 1500); const b = await s.perf(12, 200);
  await s.p(0.455, 1500); const c = await s.perf(12, 200);
  const mem = await s.ev(`__office.engine.renderer.info.memory`);
  console.log(name, 'p.235', JSON.stringify(a)); console.log(name, 'p.57 ', JSON.stringify(b)); console.log(name, 'p.455', JSON.stringify(c)); console.log(name, 'mem', JSON.stringify(mem), 'errs', s.errs.length);
  await s.close();
}
