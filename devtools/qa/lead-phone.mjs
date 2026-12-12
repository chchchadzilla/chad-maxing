// Lead QA: the phone (390x844) and tablet journey with the OS, long settles, real taps at the PC.
import { open } from './shell-lib.mjs';
const vp = process.argv[2] === 't820' ? { size: [820, 1180], mobile: true, dsf: 1.5 } : process.argv[2] === 'land' ? { size: [844, 390], mobile: true, dsf: 2 } : { size: [390, 844], mobile: true, dsf: 2 };
const tag = process.argv[2] || 'm390';
const s = await open('?go', vp);
await s.tod(13);
for (const [name, p, wait] of [['room', 0.235, 2000], ['tv', 0.57, 5000], ['desk', 0.77, 2500], ['sit', 0.88, 6000], ['computer', 0.99, 7000]]) {
  await s.p(p, wait);
  await s.shot(`leadP-${tag}-${name}`);
  console.log(name, 'fov', await s.ev(`+__office.engine.camera.fov.toFixed(1)`), 'zoom', await s.ev(`__office.engine.camera.zoom`), 'os', await s.ev(`document.body.classList.contains('os-active')`));
}
const r = await s.ev(`(() => { const e = __office.os.root.getBoundingClientRect(); return [Math.round(e.left), Math.round(e.top), Math.round(e.width), Math.round(e.height), innerWidth, innerHeight]; })()`);
console.log('os rect', JSON.stringify(r));
console.log('ERRS', s.errs.length);
await s.close();
