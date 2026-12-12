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

The site is the contents of `site/`. Nothing is built. It is set up for **Cloudflare Pages at `chad.mx`**.

1. In the Cloudflare dashboard, add `chad.mx` as a site and point the domain's nameservers at Cloudflare (the
   dashboard shows the two nameservers to enter at the registrar).
2. Workers & Pages > Create > Pages > Upload assets. Name the project and upload the `site` folder. With the
   command line instead: `npx wrangler pages deploy site --project-name <name>`.
3. In the Pages project, Custom domains > Set up a domain > `chad.mx`. Cloudflare creates the DNS record and the
   certificate.

Cloudflare already does what the site needs: https, compression, Range requests for the film, and the right MIME
type for ES modules. `site/_headers` sets the cache lifetimes. The free plan's limits (25 MB a file, 20,000 files)
are far away: the largest file is the 7.8 MB film and there are about 390 files.

Things to know:

- **The domain is written in one place**: the canonical link and the two share-card tags in `site/index.html`
  (`https://chad.mx/`). Everything else is relative, so the folder also works on any other static host or in a
  sub-folder (checked with `devtools/qa/lead-deploy-subpath.mjs`).
- About 5.3 MB of text loads before the door opens (three.js is 2.1 MB of it). Compressed it is roughly a third.
- The film is never preloaded. It streams when the TV or the media player asks for it.
- `site/dev/os.html` is the OS on its own page, used by the QA drivers. It ships unless you leave the `dev` folder
  out of the upload. Nothing links to it.
- Open `https://chad.mx/` in a private window after the first deploy and paste the link into a chat app to see the
  share card.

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
