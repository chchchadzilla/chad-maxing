// Repaint the monitor screen in storyboard panel 6 (it showed another company's logo) with the Chadows 95 pawn mark.
// The original is kept at devtools/ref/storyboard-original/panel6.jpg. Run with cwd = devtools.
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path';
const src = path.resolve('ref', 'storyboard-original', 'panel6.jpg');
const out = path.resolve('..', 'site', 'assets', 'storyboard', 'panel6.jpg');
if (!fs.existsSync(src)) { fs.mkdirSync(path.dirname(src), { recursive: true }); fs.copyFileSync(out, src); }
const b64 = fs.readFileSync(src).toString('base64');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
await page.goto('http://127.0.0.1:4319/?go&noos&mods=-', { waitUntil: 'load' });
await page.waitForTimeout(1500);
const res = await page.evaluate(async (b64) => {
  await document.fonts.load('40px "Patrick Hand"'); await document.fonts.load('700 40px "Archivo"');
  const img = new Image(); img.src = 'data:image/jpeg;base64,' + b64; await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight, k = W / 864;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  // patch: rebuild the screen under the logo from the screen colour on either side of it, row by row
  const X0 = Math.round(296 * k), X1 = Math.round(470 * k), Y0 = Math.round(522 * k), Y1 = Math.round(690 * k);
  const d = x.getImageData(0, 0, W, H), px = d.data;
  const avg = (cx, y) => { let r = 0, g = 0, b = 0, n = 0; for (let i = -4; i <= 4; i++) for (let j = -2; j <= 2; j++) { const o = ((y + j) * W + cx + i) * 4; r += px[o]; g += px[o + 1]; b += px[o + 2]; n++; } return [r / n, g / n, b / n]; };
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  for (let y = Y0; y <= Y1; y++) {
    const L = avg(X0 - 8, y), R = avg(X1 + 8, y);
    for (let xx = X0; xx <= X1; xx++) { const t = (xx - X0) / (X1 - X0), o = (y * W + xx) * 4, n = rnd() * 5; for (let q = 0; q < 3; q++) px[o + q] = Math.max(0, Math.min(255, L[q] + (R[q] - L[q]) * t + n)); }
  }
  x.putImageData(d, 0, 0);
  // soften the patch edges
  x.save(); x.filter = 'blur(' + (2.2 * k) + 'px)'; x.beginPath(); x.rect(X0 - 6, Y0 - 6, X1 - X0 + 12, Y1 - Y0 + 12); x.clip(); x.drawImage(c, 0, 0); x.restore();
  // pawn mark, inked by hand
  const cx = 383 * k, top = 540 * k, s = k;
  const ink = '#2b2620';
  x.lineJoin = 'round'; x.lineCap = 'round';
  const wob = (v) => v + rnd() * 1.6 * s;
  x.fillStyle = '#e0b04a'; x.strokeStyle = ink; x.lineWidth = 3.2 * s;
  // board diamond
  x.beginPath(); x.moveTo(wob(cx - 62 * s), wob(top + 96 * s)); x.lineTo(wob(cx), wob(top + 78 * s)); x.lineTo(wob(cx + 62 * s), wob(top + 96 * s)); x.lineTo(wob(cx), wob(top + 114 * s)); x.closePath();
  x.fillStyle = '#f3ead6'; x.fill(); x.stroke();
  x.beginPath(); x.moveTo(cx - 31 * s, top + 87 * s); x.lineTo(cx + 31 * s, top + 105 * s); x.moveTo(cx + 31 * s, top + 87 * s); x.lineTo(cx - 31 * s, top + 105 * s); x.lineWidth = 2 * s; x.stroke();
  x.fillStyle = 'rgba(42,110,120,.55)'; x.beginPath(); x.moveTo(cx, top + 78 * s); x.lineTo(cx + 31 * s, top + 87 * s); x.lineTo(cx, top + 96 * s); x.lineTo(cx - 31 * s, top + 87 * s); x.closePath(); x.fill();
  x.beginPath(); x.moveTo(cx, top + 96 * s); x.lineTo(cx + 31 * s, top + 105 * s); x.lineTo(cx, top + 114 * s); x.lineTo(cx - 31 * s, top + 105 * s); x.closePath(); x.fill();
  // pawn body
  x.lineWidth = 3.2 * s; x.fillStyle = '#e0b04a';
  x.beginPath();
  x.moveTo(wob(cx - 26 * s), wob(top + 98 * s));
  x.quadraticCurveTo(cx - 24 * s, top + 84 * s, cx - 12 * s, top + 78 * s);
  x.quadraticCurveTo(cx - 6 * s, top + 58 * s, cx - 9 * s, top + 46 * s);
  x.lineTo(cx - 16 * s, top + 43 * s); x.lineTo(cx - 9 * s, top + 38 * s);
  x.quadraticCurveTo(cx - 22 * s, top + 26 * s, cx - 15 * s, top + 12 * s);
  x.quadraticCurveTo(cx, top - 6 * s, cx + 15 * s, top + 12 * s);
  x.quadraticCurveTo(cx + 22 * s, top + 26 * s, cx + 9 * s, top + 38 * s);
  x.lineTo(cx + 16 * s, top + 43 * s); x.lineTo(cx + 9 * s, top + 46 * s);
  x.quadraticCurveTo(cx + 6 * s, top + 58 * s, cx + 12 * s, top + 78 * s);
  x.quadraticCurveTo(cx + 24 * s, top + 84 * s, wob(cx + 26 * s), wob(top + 98 * s));
  x.quadraticCurveTo(cx, top + 106 * s, cx - 26 * s, top + 98 * s);
  x.closePath(); x.fill(); x.stroke();
  x.fillStyle = 'rgba(255,255,255,.45)'; x.beginPath(); x.ellipse(cx - 5 * s, top + 14 * s, 4 * s, 7 * s, -0.5, 0, 7); x.fill();
  x.fillStyle = 'rgba(120,70,20,.22)'; x.beginPath(); x.moveTo(cx + 4 * s, top + 44 * s); x.quadraticCurveTo(cx + 3 * s, top + 62 * s, cx + 9 * s, top + 80 * s); x.quadraticCurveTo(cx + 20 * s, top + 86 * s, cx + 22 * s, top + 97 * s); x.lineTo(cx + 6 * s, top + 100 * s); x.closePath(); x.fill();
  // wordmark
  x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  x.font = `${Math.round(31 * s)}px "Patrick Hand", cursive`; x.fillText('Chadows 95', cx, top + 146 * s);
  return { url: c.toDataURL('image/jpeg', 0.9), W, H };
}, b64);
fs.writeFileSync(out, Buffer.from(res.url.split(',')[1], 'base64'));
console.log('wrote', out, res.W + 'x' + res.H, fs.statSync(out).size, 'bytes');
await browser.close();
