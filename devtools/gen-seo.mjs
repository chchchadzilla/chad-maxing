// Writes the plain, crawlable side of the site from site/data/projects.js. Search engines and AI crawlers cannot
// read a WebGL scene, so every fact they should know also exists as ordinary HTML:
//
//   site/works/index.html          all 105 works on one page
//   site/works/<slug>/index.html   one page per public work (personal and open-source ones)
//   site/sitemap.xml  site/robots.txt  site/llms.txt  site/404.html  site/favicon.svg
//   site/assets/og/<slug>.jpg      share cards (only with --cards; needs the dev server on 4319 and `npm i` here)
//
// Not a build step: the output is committed and the site still deploys as plain files. Re-run after the data changes:
//   node devtools/gen-seo.mjs --cards
//
// The only data source is site/data/projects.js. Personal facts live in ABOUT below and nowhere else.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'site');
const ORIGIN = 'https://chad.mx';
const { PROJECTS, CATEGORIES, DB } = await import(pathToFileURL(path.join(SITE, 'data', 'projects.js')).href);

// ---- what gets its own page ----------------------------------------------------------------------------------------
// Personal and open-source works get a page each. Employer and client works stay on the list by name, type and stack
// only: their descriptions talk about a company's internals, and a search page per item would advertise that.
// Flip SHOW_EMPLOYER_DETAIL to print their descriptions on the list too.
const SHOW_EMPLOYER_DETAIL = false;
const NO_PAGE = new Set(['CK-035', 'CK-041', 'CK-042', 'CK-096']);     // listed, but not given a search page of their own
const isPublic = (p) => /^(Personal|Open-Source)/.test(p.origin);
const hasPage = (p) => isPublic(p) && !NO_PAGE.has(p.id);
const PAGES = PROJECTS.filter(hasPage);

export const ABOUT = {
  name: 'Chad Keith',
  alternateName: ['chadpkeith', 'chchchadzilla', 'Chad P. Keith'],
  jobTitle: 'CITO',
  jobTitleFull: 'Chief Innovation & Technology Officer',
  employer: 'Fortuity',
  sameAs: ['https://github.com/chchchadzilla', 'https://www.linkedin.com/in/chadpkeith'],
  band: { name: 'Jameson', genre: 'Thrash metal', years: 10 },
  knowsAbout: ['Full-stack development', 'Software engineering', 'AI agents', 'Large language models', 'Psychometrics', 'Sales automation', 'Discord bots', 'Browser extensions', 'Security and infrastructure', 'Drumming', 'Thrash metal'],
  bio: 'Chad Keith is a full-stack developer, the Chief Innovation & Technology Officer (CITO) at Fortuity, and the founder of ConversaTrait and SharkSale. 105 shipped works: AI psychometrics (ConversaTrait), sales tooling (SharkSale), agent and developer tooling (Chode), meeting intelligence for Discord, browser utilities and a pile of websites. Before the software he spent ten years as the drummer of the thrash metal band Jameson.',
};

// ---- helpers -------------------------------------------------------------------------------------------------------
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const cut = s.slice(0, n - 1); return cut.slice(0, Math.max(cut.lastIndexOf(' '), n - 30)).replace(/[,;:. ]+$/, '') + '…'; };
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
const write = (rel, text) => { const f = path.join(SITE, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text.replace(/\r\n/g, '\n')); };
const PERSON_ID = `${ORIGIN}/#chad`;
const personRef = { '@id': PERSON_ID };
const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#1b2a4a"/><circle cx="16" cy="10" r="5" fill="#d8b25a"/><path d="M10 27c0-6 3-9 6-9s6 3 6 9z" fill="#d8b25a"/></svg>`;
const url = (p) => `${ORIGIN}/works/${p.slug}/`;
const cardUrl = (p) => `${ORIGIN}/assets/og/${p.slug}.jpg`;
const hasCard = (p) => fs.existsSync(path.join(SITE, 'assets', 'og', `${p.slug}.jpg`));

function head({ title, desc, canonical, image, imageAlt, up, extra = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="author" content="Chad Keith">
<meta name="theme-color" content="#1a1410">
<link rel="canonical" href="${canonical}">
<meta property="og:site_name" content="Chad Keith">
<meta property="og:type" content="website">
<meta property="og:url" content="${canonical}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${image}">
<link rel="icon" href="${up}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${up}assets/img/touch-icon.png">
<link rel="stylesheet" href="${up}styles/works.css">
${extra}
</head>`;
}
const footer = (up) => `<footer class="wk-foot">
  <p><a class="wk-door" href="${up}">Walk into the office</a> The real version of this site is a 3D office with a working old PC in it. This page is the plain one.</p>
  <p class="wk-small">© Chad Keith · <a href="${up}works/">All ${DB.total} works</a> · <a href="https://github.com/chchchadzilla" rel="me noopener">GitHub</a> · <a href="https://www.linkedin.com/in/chadpkeith" rel="me noopener">LinkedIn</a></p>
</footer>`;

// ---- /works/ -------------------------------------------------------------------------------------------------------
function worksIndex() {
  const up = '../';
  const title = `All ${DB.total} works by Chad Keith`;
  const desc = `Everything Chad Keith has shipped, on one plain page: ConversaTrait, SharkSale, Chode, ChatRobber, Chadobe Keithrobat and ${DB.total - 5} more.`;
  const sections = CATEGORIES.map((c) => {
    const rows = PROJECTS.filter((p) => p.category === c.name).map((p) => {
      const full = isPublic(p) || SHOW_EMPLOYER_DETAIL;
      const name = hasPage(p) ? `<a href="./${p.slug}/">${esc(p.name)}</a>` : esc(p.name);
      return `      <li id="${p.id}">
        <h3>${name} <span class="wk-type">${esc(p.type)}</span></h3>
        ${full ? `<p>${esc(p.desc)}</p>` : ''}
        <p class="wk-stack">${p.stack.map(esc).join(' · ')}</p>
      </li>`;
    }).join('\n');
    return `  <section class="wk-cat" style="--accent:${c.color}">
    <h2>${esc(c.name)} <em>${c.count}</em></h2>
    <ul>
${rows}
    </ul>
  </section>`;
  }).join('\n');
  const graph = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'CollectionPage', '@id': `${ORIGIN}/works/`, url: `${ORIGIN}/works/`, name: title, description: desc, isPartOf: { '@id': `${ORIGIN}/#site` }, about: personRef, author: personRef },
    { '@type': 'ItemList', name: title, numberOfItems: PAGES.length, itemListElement: PAGES.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: url(p) })) },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Chad Keith', item: `${ORIGIN}/` }, { '@type': 'ListItem', position: 2, name: 'All works', item: `${ORIGIN}/works/` }] },
  ] };
  return `${head({ title, desc, canonical: `${ORIGIN}/works/`, image: `${ORIGIN}/assets/img/og-card.jpg`, imageAlt: 'A cartoon of Chad Keith at his desk in a sunny office, under a sign that reads CHAD.MX.', up, extra: ld(graph) })}
<body>
<main class="wk">
  <nav class="wk-crumbs"><a href="${up}">Chad Keith</a> <span>/</span> All works</nav>
  <header class="wk-head">
    <h1>Everything Chad Keith has built</h1>
    <p class="wk-lede">${esc(ABOUT.bio)}</p>
    <p class="wk-hand">${DB.total} works. No filler. The ones you can click have a page of their own.</p>
  </header>
${sections}
</main>
${footer(up)}
</body>
</html>
`;
}

// ---- /works/<slug>/ ------------------------------------------------------------------------------------------------
function workPage(p, i) {
  const up = '../../';
  const prev = PAGES[(i - 1 + PAGES.length) % PAGES.length], next = PAGES[(i + 1) % PAGES.length];
  const title = clip(`${p.name}: ${p.type} by Chad Keith`, 70);
  const desc = clip(p.desc, 158);
  const cat = CATEGORIES.find((c) => c.name === p.category);
  const repo = p.links.find((l) => /github\.com/.test(l.url));
  const live = p.links.find((l) => !/github\.com/.test(l.url));
  const work = { '@type': repo && !live ? 'SoftwareSourceCode' : 'CreativeWork', '@id': `${url(p)}#work`, name: p.name, description: p.desc, url: url(p),
    author: personRef, creator: personRef, genre: p.type, keywords: p.stack.join(', '), isPartOf: { '@id': `${ORIGIN}/works/` },
    ...(repo ? { codeRepository: repo.url } : {}), ...(repo && !live ? { programmingLanguage: p.stack[0] } : {}), ...(p.links.length ? { sameAs: p.links.map((l) => l.url) } : {}),
    ...(hasCard(p) ? { image: cardUrl(p) } : {}),
    ...(live ? { alternateName: [...new Set(p.links.filter((l) => !/github\.com|github\.io/.test(l.url)).map((l) => new URL(l.url).hostname.replace(/^www\./, '')))] } : {}) };
  const graph = { '@context': 'https://schema.org', '@graph': [
    work,
    { '@type': 'WebPage', '@id': url(p), url: url(p), name: title, description: desc, isPartOf: { '@id': `${ORIGIN}/#site` }, mainEntity: { '@id': `${url(p)}#work` }, author: personRef },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Chad Keith', item: `${ORIGIN}/` }, { '@type': 'ListItem', position: 2, name: 'All works', item: `${ORIGIN}/works/` }, { '@type': 'ListItem', position: 3, name: p.name, item: url(p) }] },
  ] };
  return `${head({ title, desc, canonical: url(p), image: hasCard(p) ? cardUrl(p) : `${ORIGIN}/assets/img/og-card.jpg`, imageAlt: `${p.name}, a work by Chad Keith.`, up, extra: ld(graph) })}
<body>
<main class="wk wk-one" style="--accent:${cat?.color || '#d8b25a'}">
  <nav class="wk-crumbs"><a href="${up}">Chad Keith</a> <span>/</span> <a href="../">All works</a> <span>/</span> ${esc(p.name)}</nav>
  <article class="wk-card">
    <p class="wk-stamp"><span>${p.id}</span> <i>${esc(p.status)}</i></p>
    <h1>${esc(p.name)}</h1>
    <p class="wk-meta"><b>${esc(p.category)}</b> · ${esc(p.type)} · ${esc(p.origin)}</p>
    <p class="wk-desc">${esc(p.desc)}</p>
    ${p.metrics ? `<p class="wk-receipt"><span>Receipts</span> ${esc(p.metrics)}</p>` : ''}
    <ul class="wk-chips">${p.stack.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    <p class="wk-links">${p.links.map((l) => `<a class="wk-btn" href="${esc(l.url)}" rel="noopener">${esc(l.label)}: ${esc(new URL(l.url).hostname.replace(/^www\./, ''))} ↗</a>`).join(' ')}<a class="wk-btn ghost" href="${up}?work=${p.id}">See it in the office</a></p>
    <p class="wk-by">Built by <a href="${up}">Chad Keith</a>, ${esc(ABOUT.jobTitle)} at ${esc(ABOUT.employer)}. One of <a href="../">${DB.total} works</a>.</p>
  </article>
  <nav class="wk-nav"><a href="../${prev.slug}/">‹ ${esc(prev.name)}</a><a href="../${next.slug}/">${esc(next.name)} ›</a></nav>
</main>
${footer(up)}
</body>
</html>
`;
}

// ---- small files ---------------------------------------------------------------------------------------------------
function sitemap() {
  const today = new Date().toISOString().slice(0, 10);
  const u = (loc, pr) => `  <url><loc>${loc}</loc><lastmod>${today}</lastmod><priority>${pr}</priority></url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[u(`${ORIGIN}/`, '1.0'), u(`${ORIGIN}/works/`, '0.9'), ...PAGES.map((p) => u(url(p), '0.6'))].join('\n')}\n</urlset>\n`;
}
const robots = () => `# Everyone is welcome, search engines and AI crawlers included.\nUser-agent: *\nAllow: /\nDisallow: /dev/\n\nSitemap: ${ORIGIN}/sitemap.xml\n`;
function llms() {
  const by = (c) => PAGES.filter((p) => p.category === c.name);
  return `# Chad Keith

> ${ABOUT.bio}

This site (${ORIGIN}) is Chad Keith's portfolio. The home page is a first-person 3D office with a working retro PC ("Chadows 95"); the pages below are the same facts as plain HTML.

- Also known as: ${ABOUT.alternateName.join(', ')}
- Role: ${ABOUT.jobTitleFull} (${ABOUT.jobTitle}) at ${ABOUT.employer}; founder and CEO of ConversaTrait and SharkSale; full-stack developer
- GitHub: https://github.com/chchchadzilla
- LinkedIn: https://www.linkedin.com/in/chadpkeith
- Music: drummer of the thrash metal band Jameson for ten years
- All ${DB.total} works on one page: ${ORIGIN}/works/

${CATEGORIES.filter((c) => by(c).length).map((c) => `## ${c.name}\n\n${by(c).map((p) => `- [${p.name}](${url(p)}): ${p.type}. ${clip(p.desc, 200)}${p.links.length ? ` (${p.links.map((l) => l.url).join(', ')})` : ''}`).join('\n')}`).join('\n\n')}
`;
}
const notFound = () => `${head({ title: 'Nothing here. Chad Keith', desc: 'That page does not exist.', canonical: `${ORIGIN}/`, image: `${ORIGIN}/assets/img/og-card.jpg`, imageAlt: 'A cartoon of Chad Keith at his desk in a sunny office, under a sign that reads CHAD.MX.', up: '/', extra: '<meta name="robots" content="noindex">' })}
<body>
<main class="wk wk-one">
  <article class="wk-card">
    <p class="wk-stamp"><span>404</span> <i>Not shipped</i></p>
    <h1>Wrong door.</h1>
    <p class="wk-desc">There is nothing at this address. Possibly there never was. The office is still open, though.</p>
    <p class="wk-links"><a class="wk-btn" href="/">Walk into the office</a><a class="wk-btn ghost" href="/works/">All ${DB.total} works</a></p>
  </article>
</main>
</body>
</html>
`;

// ---- share cards (Playwright; optional) ----------------------------------------------------------------------------
async function cards() {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto('http://127.0.0.1:4319/works/', { waitUntil: 'load' });
  await page.evaluate(async () => { await Promise.all(['600 80px "Cormorant"', '500 28px "Cormorant"', '700 20px "Archivo"', '32px "Patrick Hand"'].map((f) => document.fonts.load(f))); });
  fs.mkdirSync(path.join(SITE, 'assets', 'og'), { recursive: true });
  for (const p of PAGES) {
    const cat = CATEGORIES.find((c) => c.name === p.category);
    const data = await page.evaluate(({ p, color, total }) => {
      const W = 1200, H = 630, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
      const INK = '#3a2618', PAPER = '#fdf6e3';
      x.fillStyle = '#1a1410'; x.fillRect(0, 0, W, H);
      // paper card with a hard ink shadow, like the cards in the office
      const rr = (X, Y, w, h, r) => { x.beginPath(); x.roundRect(X, Y, w, h, r); };
      rr(58, 60, 1096, 524, 26); x.fillStyle = INK; x.fill();
      rr(44, 44, 1096, 524, 26); x.fillStyle = PAPER; x.fill(); x.lineWidth = 5; x.strokeStyle = INK; x.stroke();
      x.save(); rr(44, 44, 1096, 524, 26); x.clip(); x.fillStyle = color; x.fillRect(44, 44, 1096, 22);
      let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);           // paper grain
      x.globalAlpha = 0.05; x.fillStyle = INK; for (let i = 0; i < 2600; i++) x.fillRect(44 + rnd() * 1096, 44 + rnd() * 524, 1.5, 1.5); x.globalAlpha = 1; x.restore();
      x.textBaseline = 'alphabetic'; x.fillStyle = INK;
      // stamp row
      x.font = '700 21px "Archivo"'; x.fillText(p.id, 96, 128);
      const idW = x.measureText(p.id).width; x.font = '600 17px "Archivo"'; const st = p.status.toUpperCase(); const sw = x.measureText(st).width + 28;
      rr(96 + idW + 18, 106, sw, 32, 16); x.fillStyle = '#f7e3a6'; x.fill(); x.lineWidth = 2.5; x.stroke(); x.fillStyle = INK; x.fillText(st, 96 + idW + 32, 128);
      // name: as big as fits on two lines
      const wrap = (text, font, max) => { x.font = font; const words = text.split(' '); const lines = []; let cur = ''; for (const w of words) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t; } if (cur) lines.push(cur); return lines; };
      let size = 112, lines; for (; size >= 54; size -= 6) { lines = wrap(p.name, `600 ${size}px "Cormorant"`, 1000); if (lines.length <= 2 && lines.every((l) => x.measureText(l).width <= 1000)) break; }
      lines = lines.slice(0, 2); let y = 150 + size * 0.86; x.font = `600 ${size}px "Cormorant"`; for (const l of lines) { x.fillText(l, 94, y); y += size * 0.95; }
      y -= size * 0.95;
      // type line
      x.font = '700 22px "Archivo"'; x.fillStyle = color; x.fillText(p.type.toUpperCase(), 96, y + 48);
      // description, hand lettered, up to three lines
      x.fillStyle = INK; const dl = wrap(p.desc, '34px "Patrick Hand"', 1000); const room = Math.max(1, Math.min(3, Math.floor((486 - (y + 70)) / 42)));
      let shown = dl.slice(0, room); if (dl.length > room) shown[room - 1] = shown[room - 1].replace(/[,;:. ]*\S*$/, '') + '…';
      x.font = '34px "Patrick Hand"'; let dy = y + 100; for (const l of shown) { x.fillText(l, 96, dy); dy += 42; }
      // footer
      x.setLineDash([10, 8]); x.lineWidth = 2.5; x.globalAlpha = 0.45; x.beginPath(); x.moveTo(96, 500); x.lineTo(1088, 500); x.stroke(); x.setLineDash([]); x.globalAlpha = 1;
      x.font = '600 34px "Cormorant"'; x.fillText('Chad Keith', 96, 544);
      x.font = '600 17px "Archivo"'; x.globalAlpha = 0.75; const tail = `ONE OF ${total} WORKS  ·  CHAD.MX`; x.fillText(tail, 1088 - x.measureText(tail).width, 541); x.globalAlpha = 1;
      return c.toDataURL('image/jpeg', 0.88);
    }, { p: { id: p.id, name: p.name, status: p.status, type: p.type, desc: p.desc }, color: cat?.color || '#d8b25a', total: DB.total });
    fs.writeFileSync(path.join(SITE, 'assets', 'og', `${p.slug}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
  }
  // the home page's card: Chad's own illustration (devtools/ref/og-source.jpg), fitted to 1200x630. It is 16:9, so a
  // sliver comes off the top and the rest off the floor at the bottom; nothing with lettering is cut.
  const src = fs.readFileSync(path.join(ROOT, 'devtools', 'ref', 'og-source.jpg')).toString('base64');
  const main = await page.evaluate(async ({ src }) => {
    const img = new Image(); img.src = 'data:image/jpeg;base64,' + src; await img.decode();
    const W = 1200, H = 630, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const k = W / img.naturalWidth, h = img.naturalHeight * k, spare = Math.max(0, h - H);
    x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, -spare * 0.18, W, h);
    return c.toDataURL('image/jpeg', 0.9);
  }, { src });
  fs.writeFileSync(path.join(SITE, 'assets', 'img', 'og-card.jpg'), Buffer.from(main.split(',')[1], 'base64'));
  // the touch icon, from the same mark as the favicon
  await page.setContent(`<body style="margin:0"><div style="width:180px;height:180px">${FAVICON.replace('rx="6"', 'rx="0"')}</div></body>`);
  await page.locator('div').screenshot({ path: path.join(SITE, 'assets', 'img', 'touch-icon.png') });
  await browser.close();
  return PAGES.length;
}

// ---- the home page's head block and hidden text (between the seo markers in site/index.html) -----------------------
const HOME_TITLE = 'Chad Keith: CITO and builder. 105 works, one office.';
const HOME_DESC = "Chad Keith's portfolio. Walk into the office, boot the old PC and dig through 105 shipped works: ConversaTrait, SharkSale, Chode, ChatRobber and more.";
const person = () => ({ '@type': 'Person', '@id': PERSON_ID, name: ABOUT.name, alternateName: ABOUT.alternateName, url: `${ORIGIN}/`, image: `${ORIGIN}/assets/img/chad.jpg`,
  jobTitle: ABOUT.jobTitleFull, worksFor: { '@type': 'Organization', name: ABOUT.employer }, description: ABOUT.bio, sameAs: ABOUT.sameAs, knowsAbout: ABOUT.knowsAbout,
  memberOf: { '@type': 'MusicGroup', name: ABOUT.band.name, genre: ABOUT.band.genre } });
function homeBlocks() {
  const graph = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebSite', '@id': `${ORIGIN}/#site`, url: `${ORIGIN}/`, name: 'Chad Keith', alternateName: ['The Office', 'chad.mx'], description: HOME_DESC, inLanguage: 'en', publisher: personRef },
    { '@type': 'ProfilePage', '@id': `${ORIGIN}/`, url: `${ORIGIN}/`, name: HOME_TITLE, isPartOf: { '@id': `${ORIGIN}/#site` }, mainEntity: personRef, primaryImageOfPage: `${ORIGIN}/assets/img/og-card.jpg` },
    person(),
  ] };
  const headBlock = `<title>${esc(HOME_TITLE)}</title>
<meta name="description" content="${esc(HOME_DESC)}">
<meta name="author" content="Chad Keith">
<link rel="canonical" href="${ORIGIN}/">
<meta property="og:site_name" content="Chad Keith">
<meta property="og:type" content="profile">
<meta property="profile:first_name" content="Chad">
<meta property="profile:last_name" content="Keith">
<meta property="profile:username" content="chadpkeith">
<meta property="og:url" content="${ORIGIN}/">
<meta property="og:title" content="${esc(HOME_TITLE)}">
<meta property="og:description" content="${esc(HOME_DESC)}">
<meta property="og:image" content="${ORIGIN}/assets/img/og-card.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="A cartoon of Chad Keith at his desk in a sunny office, under a sign that reads CHAD.MX.">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(HOME_TITLE)}">
<meta name="twitter:description" content="${esc(HOME_DESC)}">
<meta name="twitter:image" content="${ORIGIN}/assets/img/og-card.jpg">
<link rel="icon" href="./favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="./assets/img/touch-icon.png">
<link rel="alternate" type="text/markdown" href="./llms.txt" title="Plain-text summary">
<link rel="me" href="https://github.com/chchchadzilla">
<link rel="me" href="https://www.linkedin.com/in/chadpkeith">
${ld(graph)}`;
  const top = PAGES.filter((p) => p.links.length).slice(0, 14);
  const bodyBlock = `<h2>Chad Keith: portfolio</h2>
    <p>${esc(ABOUT.bio)}</p>
    <p>This page is an interactive, first-person walk through Chad Keith's office at Fortuity. Scroll to walk in, visit the whiteboard, sit on the couch and watch FortuiTV, then sit down at an old Chadows 95 PC whose files, programs and games lead through all ${DB.total} works.</p>
    <p>Prefer a plain list? <a href="./works/">All ${DB.total} works on one page</a>, or use the “All ${DB.total} works” button.</p>
    <ul>${top.map((p) => `<li><a href="./works/${p.slug}/">${esc(p.name)}</a>: ${esc(p.type)}</li>`).join('')}</ul>
    <p>Elsewhere: <a href="https://github.com/chchchadzilla" rel="me noopener">GitHub</a>, <a href="https://www.linkedin.com/in/chadpkeith" rel="me noopener">LinkedIn</a>.</p>`;
  return { headBlock, bodyBlock };
}
function patchHome() {
  const f = path.join(SITE, 'index.html'); let s = fs.readFileSync(f, 'utf8');
  const { headBlock, bodyBlock } = homeBlocks();
  const swap = (tag, block) => { const a = `<!-- ${tag}:start (written by devtools/gen-seo.mjs) -->`, b = `<!-- ${tag}:end -->`; const i = s.indexOf(a), j = s.indexOf(b); if (i < 0 || j < 0) throw new Error(`index.html has no ${tag} markers`); s = s.slice(0, i + a.length) + '\n' + block + '\n' + s.slice(j); };
  swap('seo-head', headBlock); swap('seo-body', bodyBlock);
  fs.writeFileSync(f, s);
}

// ---- run -----------------------------------------------------------------------------------------------------------
const old = path.join(SITE, 'works'); if (fs.existsSync(old)) fs.rmSync(old, { recursive: true });
write('favicon.svg', FAVICON + '\n');
write('works/index.html', worksIndex());
if (process.argv.includes('--cards')) console.log('share cards:', await cards());
PAGES.forEach((p, i) => write(`works/${p.slug}/index.html`, workPage(p, i)));
write('works/index.html', worksIndex());
write('sitemap.xml', sitemap());
write('robots.txt', robots());
write('llms.txt', llms());
write('404.html', notFound());
patchHome();
const slugs = new Set(PAGES.map((p) => p.slug)); if (slugs.size !== PAGES.length) throw new Error('duplicate slugs');
console.log(`works page: ${PROJECTS.length} works; own pages: ${PAGES.length}; listed by name only: ${PROJECTS.filter((p) => !isPublic(p)).length}`);
