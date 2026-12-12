// Lead deploy check (static): absolute paths, references to files that do not exist, external URLs loaded at runtime.
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve('site');
const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push(p); } })(root);
const own = files.filter((f) => !f.includes(path.sep + 'vendor' + path.sep) && /\.(js|mjs|css|html)$/.test(f));
const exists = new Set(files.map((f) => f.toLowerCase()));
const caseExact = new Set(files);
const missing = [], abs = [], ext = [], caseBad = [];
const EXT = 'png|jpg|jpeg|svg|webp|gif|mp4|webm|ogg|wav|mp3|woff2?|ttf|json|css|js|mjs|html|txt|md|glb|bin';
for (const f of own) {
  const t = fs.readFileSync(f, 'utf8'); const rel = path.relative(root, f).replace(/\\/g, '/');
  const lines = t.split('\n');
  lines.forEach((line, i) => {
    if (line.length > 20000) return;                                   // data blobs
    for (const m of line.matchAll(new RegExp(`(?:["'\`(=]\\s*)(/(?!/)[A-Za-z0-9_\\-./]+\\.(?:${EXT}))`, 'g'))) { if (!/^\s*(\/\/|\*)/.test(line)) abs.push(`${rel}:${i + 1}  ${m[1]}`); }
    for (const m of line.matchAll(/(?:src|href|url|fetch|import|from|new URL|load|sample|attachMedia)\s*[(=:]?\s*\(?\s*["'`](https?:\/\/[^"'`\s)]+)/g)) ext.push(`${rel}:${i + 1}  ${m[1].slice(0, 90)}`);
    for (const m of line.matchAll(new RegExp(`["'\`(]((?:\\.{1,2}/)+[A-Za-z0-9_\\-./ %]+\\.(?:${EXT}))["'\`)?#]`, 'g'))) {
      const ref = decodeURIComponent(m[1]); if (/\$\{/.test(ref)) continue;
      const a = path.resolve(path.dirname(f), ref), b = path.resolve(root, ref), c = path.resolve(root, 'dev', ref);
      const hit = [a, b, c].find((p) => exists.has(p.toLowerCase()));
      if (!hit) missing.push(`${rel}:${i + 1}  ${ref}`);
      else if (![a, b, c].some((p) => caseExact.has(p))) caseBad.push(`${rel}:${i + 1}  ${ref}`);
    }
  });
}
const show = (name, a) => { console.log(`\n${name}: ${a.length}`); for (const x of [...new Set(a)].slice(0, 40)) console.log('  ' + x); };
show('ABSOLUTE PATHS (break under a sub-path)', abs); show('MISSING FILES', missing); show('CASE MISMATCH (breaks on Linux hosts)', caseBad); show('EXTERNAL URLS LOADED', ext);
const big = files.map((f) => [fs.statSync(f).size, path.relative(root, f).replace(/\\/g, '/')]).sort((a, b) => b[0] - a[0]);
console.log('\nLARGEST FILES'); for (const [s, f] of big.slice(0, 12)) console.log('  ' + (s / 1024 | 0).toString().padStart(6) + ' KB  ' + f);
console.log('TOTAL', (big.reduce((a, b) => a + b[0], 0) / 1048576).toFixed(1), 'MB in', files.length, 'files');
const odd = files.filter((f) => /\.(map|log|tmp|bak|orig|DS_Store)$|~$|Thumbs\.db/i.test(f) || /[^\x20-\x7e]/.test(f)); show('ODD FILES', odd.map((f) => path.relative(root, f)));
