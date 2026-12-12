import { open } from './furn-lib.mjs';
const tag = process.argv[2] || 'b0';
const only = process.argv[3] ? process.argv[3].split(',') : null;
const s = await open('?go&noos&p=0.57');
const POSES = {
  cat: [-2.25, 0.95, 0.95, -2.93, 0.55, 0.85, 26],
  catface: [-2.45, 0.78, 1.25, -2.93, 0.56, 0.98, 20],
  catrail: [-2.0, 1.07, 0.85, -2.93, 0.56, 0.92, 30],
  cattop: [-2.6, 1.3, 0.8, -2.93, 0.5, 0.8, 30],
  couch: [-1.0, 1.3, 0.3, -3.05, 0.55, 0.3, 50],
  pillow: [-2.2, 0.95, -0.5, -3.0, 0.7, -0.3, 30],
  table: [-1.05, 0.95, 0.75, -1.75, 0.4, 0.3, 42],
  tabletop: [-1.75, 1.25, 0.31, -1.75, 0.4, 0.3, 50],
  rugfringe: [1.0, 0.45, 0.9, 0.38, 0, 0.5, 40],
  plant: [1.9, 1.35, 1.7, 3.05, 1.0, 2.9, 44],
  canopy: [2.2, 1.55, 2.0, 2.97, 1.42, 2.9, 40],
  credtop: [1.6, 1.0, 0.3, 3.3, 0.75, 0.3, 46],
  tuity: [2.5, 0.85, -0.5, 3.26, 0.76, -0.79, 26],
  coffee: [2.5, 0.9, 1.0, 3.27, 0.8, 1.33, 26],
  meh: [2.6, 0.8, 0.6, 3.25, 0.72, 0.78, 22],
  credfront: [1.3, 0.75, 0.3, 3.3, 0.32, 0.3, 46],
  credL: [2.2, 0.6, -0.45, 3.3, 0.3, -0.52, 36],
  credR: [2.2, 0.6, 1.05, 3.3, 0.3, 1.1, 36],
  creddrawer: [2.5, 1.0, 0.3, 3.0, 0.25, 0.3, 44],
  cabinet: [2.3, 1.15, 1.7, 2.3, 0.55, 3.2, 44],
  cabtop: [2.3, 1.1, 2.3, 2.3, 0.92, 3.2, 34],
  cabdrawer: [2.3, 1.35, 2.5, 2.3, 0.6, 3.0, 44],
  shelf: [2.2, 1.35, 2.3, 3.5, 1.3, 2.34, 42],
  shelftop: [2.75, 1.68, 2.2, 3.5, 1.62, 2.25, 34],
  shelflow: [2.75, 1.22, 2.45, 3.5, 1.17, 2.5, 34],
  clock: [2.3, 2.0, -1.6, 3.57, 2.0, -1.6, 36],
  clockside: [3.0, 1.9, -0.6, 3.57, 2.0, -1.6, 36],
  catframe: [-1.9, 1.6, 2.3, -1.9, 1.6, 3.48, 36],
  stickframe: [-2.2, 1.85, 0.3, -3.58, 1.85, 0.3, 44],
};
const pre = {
  credfront: async () => { await s.ev(`(()=>{const f=__office.room.furniture; f.credenza.toggleDoor(0,true); f.credenza.toggleDoor(1,true); f.credenza.toggleDrawer(true);})()`); await s.sleep(1200); },
  cabinet: async () => { await s.ev(`(()=>{const f=__office.room.furniture; f.cabinet.toggleDoor(0,true); f.cabinet.toggleDoor(1,true); f.cabinet.toggleDrawer(true);})()`); await s.sleep(1200); },
};
for (const [n, pose] of Object.entries(POSES)) {
  if (only && !only.includes(n)) continue;
  if (pre[n]) await pre[n]();
  await s.cam(pose); await s.sleep(250);
  await s.shot(`furniture-${tag}-cu-${n}`);
}
console.log('ERRS', s.errs.length);
await s.close();
