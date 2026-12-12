import { open } from './wb-lib.mjs';
const s = await open({ url: '?go&noos&p=0.365' });
const { page, ev } = s;
for (const [name, hour, lights] of [['day', 13, true], ['gold', 18.5, true], ['dusk', 20, true], ['night', 23, true], ['night-off', 23, false], ['day-off', 13, false], ['gold-off', 18.5, false]]) {
  await ev(([h, l]) => { __office.room.windows?.setTimeOfDay?.(h); __office.bus.emit('lights:main', l); }, [hour, lights]);
  await page.waitForTimeout(2600);
  console.log(name, JSON.stringify(await ev(() => { const L = __office.engine.lights; return { hemi: +L.hemi.intensity.toFixed(3), hemiCol: '#' + L.hemi.color.getHexString(), ground: '#' + L.hemi.groundColor.getHexString(), sun: +L.sun.intensity.toFixed(3), sunCol: '#' + L.sun.color.getHexString(), fill: +L.fill.intensity.toFixed(3) }; })));
}
await s.close();
