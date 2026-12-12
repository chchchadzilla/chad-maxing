import fs from 'node:fs'; import path from 'node:path';
import { launch, SHOTS, here } from './lib.mjs';
const site = path.resolve(here, '..', '..', '..', 'site', 'assets');
const files = []; const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(jpe?g|png|webp)$/i.test(f)) files.push(p); } }; walk(site);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1800, height: 1000 } });
const per = 15;
for (let i = 0; i < files.length; i += per) {
  const cells = files.slice(i, i + per).map((f) => `<figure><figcaption>${path.relative(site, f)} ${(fs.statSync(f).size / 1024).toFixed(0)}KB</figcaption><img src="data:image/${/png$/i.test(f) ? 'png' : 'jpeg'};base64,${fs.readFileSync(f).toString('base64')}"></figure>`).join('');
  await page.setContent(`<style>body{margin:0;background:#222;display:grid;grid-template-columns:repeat(5,360px)}figure{margin:0}figcaption{font:13px/20px monospace;color:#fff;background:#000;height:20px;padding-left:4px;overflow:hidden}img{width:360px;height:310px;object-fit:contain;background:#555;display:block}</style>${cells}`);
  await page.waitForTimeout(400);
  const out = path.join(SHOTS, `journey-assets-${i / per}.jpg`); await page.screenshot({ path: out, type: 'jpeg', quality: 85 }); console.log(out);
}
await browser.close();
