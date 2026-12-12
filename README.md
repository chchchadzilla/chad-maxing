# The Office

Chad Keith's portfolio: a first-person, scroll-driven walk into an office. Push the door open, read the
whiteboard, watch FortuiTV from the couch, then sit down at an old PC running **Chadows 95**, a working
desktop whose files, programs and games lead through all 105 works.

- `site/` is the whole deployable site. Plain ES modules, no build step, every library vendored.
- `devtools/` is dev-only (static server, screenshot tool, QA drivers, tests). The site never references it.
- `docs/OS_API.md` is the Chadows 95 contract. `CLAUDE.md` holds the working rules. `HANDOFF.md` holds the
  state of the work and the log of decisions.

## Run it

```
node devtools/serve.mjs 4319
```

Then open `http://127.0.0.1:4319/`. The OS alone, full page: `http://127.0.0.1:4319/dev/os.html`.

Any static server works, as long as it serves ES modules with a JavaScript MIME type. Opening `index.html`
from disk does not work (modules and the import map need http).

## Deploy it

The site is live at **https://chad.mx**, on Cloudflare (free plan), as a Worker with static assets named
`chad-maxing`. To publish a change:

```
npx wrangler deploy
```

That uploads `site/` as it is (nothing is built) using the settings in `wrangler.jsonc`. The first time on a new
machine, run `npx wrangler login` and approve it in the browser. Pushing to GitHub does not deploy; the two are
separate steps.

How it is set up:

- `wrangler.jsonc` attaches `chad.mx` and `www.chad.mx` as custom domains. Cloudflare made the DNS records and the
  certificates.
- `cloudflare/worker.js` is the only server code. Cloudflare's static hosting answers a Range request with the whole
  file, which stops the film seeking and stops iPhones playing it, so this Worker handles Range for
  `/assets/video/*` only. Every other request is served as a plain file and never touches it.
- `site/_headers` sets cache lifetimes: 30 days for `vendor/`, 7 for `assets/`. Nothing is cached forever because
  file names are not hashed.
- A wrong address gets `site/404.html`. Addresses ending in `.html` redirect to the short form
  (`/dev/os.html` becomes `/dev/os`).
- Cloudflare compresses text with Brotli. About 5.3 MB of text loads before the door opens (three.js is 2.1 MB of
  it); it travels as roughly a third of that.

Things to know:

- **The domain is written in one place**: the generator (`ORIGIN` in `devtools/gen-seo.mjs`) writes it into the
  canonical links, share tags, sitemap and `llms.txt`. Everything the site loads is a relative path.
- Cloudflare adds its own Web Analytics script to pages on this domain. It is the only request that leaves the
  site. Turn it off in the dashboard under Analytics & Logs > Web Analytics if you do not want it.
- `site/dev/os.html` is the OS on its own page, used by the QA drivers. It is deployed but nothing links to it and
  search engines are told to skip it.
- After a deploy, `node qa/lead-live.mjs` (from `devtools/`) walks the live site: enter, TV, PC boot, console errors.
- Share previews are cached by each app. To refresh one after changing the image, use the platform's own tool
  (LinkedIn Post Inspector, Facebook Sharing Debugger).

### Decided

- The Tuity film ships (Chad, 11 December 2026).
- The monitor sticky notes keep their names: they are fictional, invented by Chad's daughter, who drew the
  storyboards.

### Still open before it goes public

`PRIVACY-REVIEW.local.md` (git-ignored, on Chad's machine only) lists the works whose descriptions mention client
situations, internal systems or dollar figures, with the exact phrases. Those are Chad's calls.

## Search pages and share cards

Crawlers cannot read the 3D scene, so the same facts exist as plain pages: `/works/` (all 105 works) and one page
per public work, with structured data, a sitemap, `robots.txt`, `llms.txt` and a share card each. They are
generated from `site/data/projects.js` and committed. After changing the data:

```
node devtools/gen-seo.mjs --cards     # needs the dev server on 4319 and npm install in devtools/
node devtools/qa/lead-seo-check.mjs   # run from devtools/: every page, link, card and schema block
```

Personal facts (handles, profiles, the band) are in `ABOUT` at the top of the generator.

Things only Chad can do, which matter more than anything on the page:

1. Add `https://chad.mx` to the GitHub profile, the LinkedIn profile, and the README or footer of each public project
   (conversatrait.com, sharksale.pro, pdfyourmom.com, the GitHub repos). Links from pages that already rank for
   those names are what make chad.mx rank for them.
2. Add the site to Google Search Console and Bing Webmaster Tools and submit `https://chad.mx/sitemap.xml`. Bing's
   index feeds ChatGPT and Copilot.
3. In Cloudflare, check that AI crawlers are not blocked for the domain (Security > Bots, or AI Crawl Control). New
   domains can have blocking on by default, which hides the site from AI answers.

## Check it

```
cd devtools
node tests/calc.test.mjs && node tests/fps-sim.test.mjs && node tests/shell.test.mjs
node qa/lead-clickall.mjs           # every interactive prop in the room, real page, no errors allowed
node qa/lead-stations.mjs day C     # each station, with frame cost
node qa/lead-integ.mjs              # room + OS: Start menu, games, power button, fire, project cards
node qa/lead-os-files.mjs           # Explorer, Notepad, Paint, media player, Find, Recycle Bin
node qa/lead-os-shell.mjs dos       # also: admin, python, tools, extras
node qa/lead-phone.mjs m390         # phone journey; also t820, land
node qa/lead-os-review.mjs          # the OS reviewer's findings, re-checked
node qa/lead-deploy-static.mjs      # run from the repo root: absolute paths, missing files, big assets
```

The QA drivers need `npm install` in `devtools/` (one dev dependency, `playwright-core`, driving an installed
Chrome) and the server on port 4319. Screenshots land in `devtools/shots/` (git-ignored).

## Developer switches

On localhost only (the public site ignores them): `?mods=a,b`, `?noos`, `?cam=…`, `?noink`, `?osapps=…`. Everywhere:
`?go` and `?p=`. Query string: `?go` skips the entry gate, `?p=0.57` jumps to a scroll position, `?mods=a,b` loads only those
room modules, `?noos` skips the OS, `?cam=x,y,z,lx,ly,lz[,fov]` freezes the camera, `?noink` turns the ink
outline off. The page also exposes `__office`, `__interact`, `__scroll`, `__audio`, `__ui` and `__os` on
`window` for the QA drivers. None of them reveals anything that is not already in the shipped files.
