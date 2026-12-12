# Handoff: Chad Keith "The Office" portfolio

Written 2026-12-11 and updated the same day by the lead session (see "State now" and the second decisions list).
The previous session ran out of weekly usage partway through QA. Everything it built is on disk
in this folder. Nothing is committed (git is initialised, zero commits) and nothing is deployed.

## Paste this to start the new session

> Open `C:\Users\ChadKeith\Chad-Maxing`. Read `HANDOFF.md`, then `CLAUDE.md` and `docs/OS_API.md`. Continue the work
> from "What is left", in that order. You have full creative control and do not need to ask before making decisions,
> but keep a record of every decision and give it to me at the end with the deliverable. Do not delegate to a lesser
> model. Do not commit, deploy or publish unless I ask.

## What this is

Chad's personal portfolio: a first-person, scroll-driven 3D walk into his office at Fortuity. The visitor pushes the
door open, sees the whiteboard, sits on the couch and watches FortuiTV, then sits at an old PC running "Chadows 95",
a working Win95-style desktop that leads through all 105 works in `site/data/projects.js`. Everything in the room is
interactive. It has to be the best scroll site he has shipped.

Chad's standing instructions (from his original brief):

- Complete creative control and autonomy. Do not ask before decisions; **keep a record and present it at the end**.
- three.js + WebGL + GSAP; scroll animations that reverse; parallax backgrounds; Locomotive scrolling.
- Prefers no build step. No Postgres. "Super realistic, but in a cartoon style." Storyboard: `download_15..20.jpg`.
- Sub-agents are fine "but not too much"; never a lesser model (no `model` override on agents).
- If a skill is missing, create it before the work. One exists: `.claude/skills/scroll-walkthrough-3d/SKILL.md`.
- All 100+ projects must be represented somewhere.
- The PC must feel like real Win95: drag and resize windows, Start menu, shut down and power on, Display properties
  (gamma, brightness, contrast), speaker volume, a shell with real basic commands, Python and Git "installed",
  `pip install chode` and a usable Chode, a Wolfenstein-style and a Doom-style game themed on his projects.

## Rules that bind the work

`CLAUDE.md` is the contract and is injected into every sub-agent. The ones that matter most:

1. No build step, no CDN, no new dependencies. Everything is vendored in `site/vendor/`.
2. Privacy: public site. Only Chad Keith and fictional characters are named. The only data source is
   `site/data/projects.js`. Never pull anything from other folders on this machine (`FortuityCo` holds client names).
3. Original IP only: the OS is "Chadows 95" by "Chadsoft"; games are original games in a genre, never recreations.
4. Port **4319** is ours (`node devtools/serve.mjs 4319`). Port 4173 is a different project of Chad's: leave it alone.
5. No console errors. Everything shipped must work; remove what cannot be finished.

## How to run and look at it

```powershell
node devtools/serve.mjs 4319
```

Then open `http://127.0.0.1:4319/`. The previous session's server may still be running on 4319; if the port is busy,
it is already up. Screenshots (always Read the PNG):

```powershell
node devtools/shot.mjs --url "http://127.0.0.1:4319/?go&noos&p=0.235" --out devtools/shots/x.png
```

Query params: `?go` skip the gate, `?p=0.57` scroll progress, `?mods=a,b` load only these room modules, `?noos` skip
the OS, `?osapps=core` load only core OS apps, `?cam=x,y,z,lx,ly,lz[,fov]`, `?noink`. Stations: door 0, room 0.235,
whiteboard 0.365, tv 0.57, desk 0.77, computer 0.99. The OS alone: `http://127.0.0.1:4319/dev/os.html?run=cmd`.
Frame cost: `__office.engine.perf` gives `{update, render, frame, calls, tris}`.

## Where things are

| Path | What |
|---|---|
| `site/` | The deployable static site (20 MB). `index.html`, `src/`, `styles/`, `data/`, `assets/`, `vendor/`. |
| `site/src/core/` | Engine, toon materials, layout and camera rail, scroll, interact, audio, ui, bus, domscreen. Lead-only. |
| `site/src/room/` | `shell, windows, lights, furniture, clock, whiteboard, tv, desk` (one module each). |
| `site/src/tv/`, `site/src/wb/` | FortuiTV launcher screens; whiteboard map, ink and doodles. |
| `site/src/os/` | Chadows 95: `kernel, wm, shell-ui, dialogs, icons, settings, sounds, fs, projectfs, filedialogs`, `apps/` (19), `shell/` (13). |
| `site/src/games/` | `slopcop`, `kill9` (shared `fps-*` raycaster), `bugsweeper`, `octotetris`. |
| `docs/OS_API.md` | The OS contract every OS file follows. |
| `devtools/` | `serve.mjs`, `shot.mjs`, `tests/` (3 test files), `qa/` (Playwright drivers left by the QA pass), `ref/` (storyboard and film references). |
| `docs/handoff/` | `workflow-1-build.js` and `workflow-2-room-qa.js` (the exact agent briefs used), `builder-reports.json` (the 8 finished builders' full reports: files, API, interactive ids, unfinished items, core gaps). |

## State now (11 December 2026, lead session)

Items 1 to 5 of the old "What is left" list are done and verified. Item 6 (deliver) is this document plus the site.
Nothing has been committed, deployed or published.

| Piece | Status | How it was checked |
|---|---|---|
| Stations: door, room, whiteboard, TV, desk, seat, PC | Done | Looked at by day, by night and with the lights off at 1280x800; 0 console errors (`devtools/qa/lead-stations.mjs`). |
| Every interactive prop (116 ids) | Done | Each one clicked on the real page, then the scroll swept backwards: 0 errors (`lead-clickall.mjs`). |
| Draw calls and frame cost | Done | Room overview 592 calls (1,010 on a shadow-refresh frame), down from about 1,850 (2,850). Every other station is lower except the opening door view: 1,065 calls (1,480 on a shadow-refresh frame), 18 to 19 ms a frame in headless Chrome. |
| Phone and tablet | Done | 390x844, 820x1180 and 844x390 with real touch taps: whiteboard card, "Open on the PC", Start menu, Stand up, TV power, remote, works index (`lead-phone.mjs`, `lead-integ2.mjs phone`, `lead-phone-tap.mjs`). |
| OS files | Done | 20-step scenario with real clicks and typing: browse to a work, Project viewer, image viewer, `.url` into Web Wanderer, create/rename/delete/restore, Notepad Save As, Paint save, film in the media player, Find (`lead-os-files.mjs`: 20 of 20). |
| OS shell | Done | Typed sessions for DOS commands, redirection, pipes and batch files; Unix and PowerShell habits; Python programs and REPL; `pip install chode` and a Chode session with `/diff`; git in a work folder, `git clone`, `git init/add/commit`; sqlite3 queries; tab completion, history, Ctrl+C, full screen, the crash screen (`lead-os-shell.mjs dos|admin|python|tools|extras`). 496 unit tests pass. |
| Integration on the real site | Done | 12-step scenario: first boot, fire and extinguisher, Start > Programs > Chad's Works > a work, Slop Cop 3D on the CRT, Stand up, tower power button off and on with a real 3D click, project card "Open on the PC" with the PC on and with it off (`lead-integ.mjs`: 12 of 12). |
| Deployability | Done | No absolute paths, missing files, case mismatches or external requests (`lead-deploy-static.mjs`); the whole journey loads from a sub-folder with 0 escaped requests (`lead-deploy-subpath.mjs`). Share tags and a preview image added. `README.md` has the deploy notes. |

## What is left

Decided by Chad on 11 December 2026:

- **The Tuity film ships.**
- **The monitor sticky notes keep their names.** "Timmy" and "Shannon" are fictional; Chad's daughter, who drew
  the storyboards, made them up.
- **Hosting:** Cloudflare (free plan) at `chad.mx`. The domain is written into the share tags; DNS is not set
  up yet. Steps are in `README.md`.

### Privacy review

A fresh reviewer read every work in `site/data/projects.js` as a hostile reader would and listed the wording that is
Chad's call (client situations, internal detail, dollar figures, claims an interviewer will test, other companies'
marks). The list is kept out of this public repository, in `PRIVACY-REVIEW.local.md` on Chad's machine (git-ignored).
Chad viewed the site and chose to publish with the wording as it stands (12 December 2026).

### Known and left alone

- OS text is slightly soft when leaned in. One fix was tried (letting the browser redraw the screen once the camera
  settles); it made no measurable difference, so it was reverted.
- The opening door view is the most expensive in the site (1,065 draw calls, 18 to 19 ms a frame in headless
  Chrome) because the whole room is visible through the doorway. Hiding rooms behind the door was not attempted.
- The walk up to the TV has 6 to 12 ms a frame outside update and render (the reviewer's measurement). The cause
  was not profiled.
- No handler for a lost WebGL context; reduced-motion only softens parallax and bob; the TV's music and sound
  effects are Ogg files, which older Safari cannot decode (the code fails silently there). None was tested.
- `site/data/projects.json` is a pretty-printed duplicate of the data that nothing loads. It was kept in step.
- Leaving the TV while the film is still downloading logs one aborted network request. It is the browser
  cancelling the download, not an error.

## Decisions so far (the record Chad asked for)

- **Stack:** three.js 0.187, GSAP 3.15.1 + ScrollTrigger, Locomotive Scroll 5.1.2 on Lenis 1.3.30, all vendored. No
  build step: ES modules and an import map. No database: 105 works live in one generated JS/JSON data file.
- **Look:** toon materials with stepped ramps plus a custom post-process ink-line pass with a slight "boil", paper
  grain and bloom, to match the watercolor storyboard.
- **Layout:** door south, floor-to-ceiling windows north, couch west, TV and clock east, whiteboard north-west, desk
  north-east facing the windows.
- **Scroll:** one camera rail carries the whole storyboard; every beat is scrubbed and reverses. The page wheel is
  only captured by the OS once the camera has leaned in, with a "Stand up" button to leave.
- **The PC:** a real DOM desktop pinned to the CRT with a CSS `matrix3d` homography, not a texture, so text is crisp
  and windows are truly draggable. Named "Chadows 95" by "Chadsoft", with a pawn mark; no Microsoft logos, icons,
  sounds or wallpapers.
- **Games:** Chad asked for Wolfenstein 3D and Doom. Those are not recreated. Instead there are two original
  raycaster shooters themed on his work: *Slop Cop 3D* (his Slop Cop skill) and *Kill -9: MSP Exit* (the Microsoft
  365 tenant reclamation), plus *Bugsweeper* and his own *OctoTetris* design.
- **Python, Git, Chode, sqlite:** small real interpreters written for the site (no `eval`). Chode is a demo build
  with no model attached; it answers from the project index and says so in its banner.
- **FortuiTV:** rebuilt on a canvas from his launcher repo's art, sounds and fonts, with his Tuity film looping. The
  YouTube tile became a Film tile. The Highway rhythm launcher serves his works as tiles.
- **Whiteboard:** 69 works on the front, the 36 Fortuity works on the back, every one clickable.
- **Storyboard panel 4** is not used as an asset because its TV shows third-party cartoon characters.
- **Privacy:** two staff names were scrubbed from the works data. Staff-named sprite files from the launcher repo
  were not copied. **The Tuity film contains caricatures of real coworkers: Chad should sign that off before the
  site goes public.**
- **Assets from Chad's own files:** the film (re-encoded to 720p), launcher art and audio, Archivo and Cormorant
  fonts, pawn sprites, his headshot and the cat photo (both used as framed pictures in the room).
- **Not available on this machine:** Blender and any image-generation API key, so every model, texture and sprite
  is procedural code.
- **Performance:** the shadow map refreshes every third frame instead of every frame; the engine reports frame cost
  and draw calls so the budget can be measured.
- **HUD:** captions fade out before the camera settles at the whiteboard and the TV so they never cover the subject;
  the name plate is an ink-on-paper card so it stays readable over bright scenes.

## Decisions made in the lead session (11 December 2026)

Chad gave full creative control and asked for a record of every decision. These are in the order they were made.

**Rendering and performance**

1. The lead edits core files (`site/src/core/*`, `main.js`, `index.html`, `base.css`, `hud.css`, `data/*`);
   that is what "lead" means in `CLAUDE.md`.
2. Draw calls were cut with one shared baker, `site/src/core/bake.js`, instead of hand-merging each module. The
   furniture, whiteboard and TV keep the bakers their builders wrote.
3. Bake rule: a `Group` is a rigid cluster; anything that animates is protected with `userData.keep`; anything
   registered with `interact.add` is kept automatically. A dev probe confirmed nothing that moves was merged.
4. The outdoor planters became one vertex-coloured mesh tinted by the hour.
5. The desk merges across colours with vertex colours; the shell, lights and windows merge per material; the PROD
   box is left unbaked because its parts move.
6. Parts smaller than about 2.4 cm no longer cast shadows.
7. The shadow map refreshes every 3rd frame while the visitor scrolls or interacts (and for 4 s after), every 9th
   frame when idle (5th and 14th on the low quality tier).
8. The door glass follows the room's light level, so it is no longer bright at night with the lights off.
9. `bake.js` ships one inert dev hook (`globalThis.__bakeLog?.push`). It does nothing unless a test defines it.
10. The target "well under 1,000 draw calls" is treated as met. Only the opening door view is above it (1,065 calls,
    1,480 on a shadow-refresh frame, because the whole room is visible through the doorway). Cutting further was not
    worth the risk to a view that holds 18 to 19 ms a frame in headless Chrome.

**HUD and layout**

11. The hint line sits above the scroll cue (80 px from the bottom), toasts at 116 px. At the PC, toasts sit under
    the CRT bezel so they never cover the taskbar.
12. `ui.panel`: panels never stack on top of each other; all panels close when the visitor sits at the PC; a panel
    can name a home station. The TV remote closes when the visitor leaves the TV. The mood-lighting panel stays
    open around the room.
13. The dashes at the whiteboard's top corners are the storyboard's "ta-da" marks. Kept.
14. The door casing reveal went from 6 mm to 22 mm so the inked lines around the frame separate cleanly in the
    opening shot.
15. Monitor sticky notes kept word for word from storyboard panel 5. Chad later confirmed the names are fictional
    (decision 37).
16. The "TV bias light flashes white on unrelated clicks" report could not be reproduced: 21 real clicks in three
    lighting modes, 0 clipped pixels, brightness tracks pointer parallax and hover glow only. No change made.
17. Camera rail keys can name a subject to fit (`fit`). The two PC keys use it, so the whole 4:3 screen shows on
    an upright phone (the lens widens from 40 to 83 degrees at 390 px wide). A one-time toast suggests turning the
    phone sideways.
18. Rail keys that repeat a pose now hold it exactly. Before, the spline drifted a few centimetres between two
    identical keys, which pushed the TV off-centre on phones.
19. On phones the Stand up chip moves to the left edge (it sat on top of "All 105 works"), the hint line wraps, and
    the TV fills 94 % of the width.
20. The aborted film request on leaving the TV is harmless and was left alone.

**OS (found while verifying with real clicks and typing)**

21. Verification is kept as repeatable drivers in `devtools/qa/lead-os-*.mjs`, not as a one-off manual pass.
22. Chode said "4 matchs" and stamped its review note with the UTC date (tomorrow's date in the evening). Fixed
    both: plurals take "es" after ch, sh, s and x; the date is the visitor's local date like every clock in the OS.
23. `start notepad` typed inside a folder that contains a "Notepad" folder opens that folder. Real DOS does the
    same. Left alone.
24. Dialog buttons showed a gap after the underlined letter ("O pen"). The label is now one flex item.
25. Notepad's status bar said "1 chars". Fixed.
26. A helper used by the HUD and by the OS (`h()` in `core/ui.js` and `os/wm.js`) silently dropped CSS custom
    properties. Three visible effects, all fixed by the one change: category headers in the works index were white
    on cream (unreadable); every project card had the same gold accent bar instead of its category colour; a
    selected desktop icon was tinted as a square instead of in the icon's shape.

**Integration (found on the real site)**

27. The tower's power button could not be clicked from the desk view: the chair's armrest covered it, and the
    camera's pointer parallax hid it further as the mouse approached. The power cluster moved to the left half of
    the tower's face (the turbo readout swapped to the right), and the chair rolled 20 cm further aside
    (`CHAIR.x` 2.62 to 2.82). It is now clickable for the whole desk hold.
28. At the PC the "All 105 works" and sound chips stay solid. Half-transparent over the sticky note they read as a
    rendering glitch.
29. A hover tooltip stayed visible on top of a project card when the card opened under a still mouse. Hover now
    clears when a card opens.
30. Project and index cards overflowed the right edge on phones. The modal's grid track is now capped at the
    viewport and the cards size to it.
31. On touch devices the hints say "tap", and the TV hint points at the remote instead of the arrow keys.
32. "Start > Programs > Chad's Works" is a menu of the ten shelves and their works, each opening the Project
    viewer. That matches the handoff's intent; nothing changed.

**Shipping**

33. Share cards: Open Graph and Twitter tags were added. The image is the opening shot (the door with the name
    across it), saved as `site/assets/img/og-card.jpg`. Its URL was relative until Chad gave the domain
    (decision 38).
34. `README.md` was written with run, deploy and check instructions.
35. No "ship without the film" switch was built. Chad then decided the film ships (decision 37).
36. The fix for soft OS text was tried and reverted (see "Known and left alone").

**Decisions by Chad during the session**

37. The Tuity film ships. The sticky-note names stay (fictional, his daughter's). Hosting is Cloudflare at
    `chad.mx`.
38. Following from 37: `og:image`, `og:url` and the canonical link carry `https://chad.mx/`; `site/_headers`
    sets Cloudflare cache lifetimes (30 days for `vendor/`, 7 for `assets/`, nothing cached forever because
    file names are not hashed).

**Adversarial review (three fresh reviewers: OS, room and core, privacy/IP/copy)**

Each finding was reproduced with the reviewer's own script, fixed, and re-run. Their scripts are in
`devtools/qa/review-*.mjs`.

39. Resizing the window or rotating a phone threw the visitor to another part of the story (a rotated phone went
    from the PC to the couch). The scroll now holds the visitor's place, not the pixel offset, and moves the page
    before re-measuring so no wrong frame fires a story beat.
40. The page could be scrolled behind the "Come on in" gate, so entering landed mid-room with the TV already on.
    Scrolling is locked until the visitor enters. (Locomotive restarted scrolling one frame after start-up, which
    undid the first attempt; the lock is re-asserted after that frame.)
41. On touch, a swipe that began on the window glass or on any press-only prop did not scroll. Now only real drag
    targets hold the scroll under a finger; the glass opts out with a new `touchScroll` option.
42. On touch, a hover outline and tooltip stayed behind after a swipe. Hover clears when the finger lifts. A press
    the browser cancels is no longer treated as a click. Alt-tabbing mid-drag releases the prop and the scroll.
43. Cards (project card, works index) now trap keyboard focus, make the page behind them inert, are labelled for
    screen readers, return focus to where it was, and keep focus on Previous/Next when the card is rebuilt.
44. The Close button and station dots had no keyboard focus ring. Added.
45. The TV caption printed on top of the hint line on screens under about 950 px tall, and the left captions did
    the same on phones. Captions moved up.
46. Without WebGL the fallback list dead-ended on a black page with dead buttons and two console errors. WebGL 2 is
    now detected before three.js starts; the plain list is the whole page, "All 105 works" works, dead controls are
    hidden.
47. The developer query switches (`?mods`, `?noos`, `?cam`, `?noink`, `?osapps`) only work on localhost, so a
    shared link cannot show a stripped site under Chad's name. `?go` and `?p=` still work everywhere.
48. A hidden tab is now silent (the audio context is suspended and resumed).
49. Saved files could vanish after a reload: when the saved-changes journal filled, the oldest records were dropped
    from the front, so a dropped "make folder" took every file in that folder with it. The journal is now
    compacted (a save made pointless by a later save or delete goes), its limit is 2 MB instead of 400 KB, and a
    write that still would not fit is refused up front with a "disk is full" message.
50. Deleting from the desktop bypassed the Recycle Bin's naming, so a second deleted file of the same name
    destroyed the first and a second "New Folder" could not be deleted. The desktop now uses the same bin code as
    Explorer.
51. Renaming on the desktop (and in the Open/Save dialogs) could move a file into a folder of that name, move it up
    with "..", or overwrite another file, all silently. There is now one `fs.rename` that treats the name as a name:
    it rejects bad characters, names over 255 characters and names already in use, each with its own message, and
    it allows a change of case, which used to do nothing.
52. The drawn resize grip in a window's corner did not resize; only a 4 px rim did. The whole grip does now.
53. A literal ampersand in a menu label ("Flagship AI & Psychometrics") underlined the character after it. Fixed.
54. Closing a window that was already asking "save changes?" stacked a second prompt. It now points at the first.
55. A window dragged far left kept only a 4 px sliver of title bar to grab. It keeps 120 px.
56. Storyboard panel 6 showed a Microsoft Windows logo on the monitor, in a shipped image that is also a wallpaper
    choice. Only the screen was repainted, with the Chadows 95 pawn; the original drawing is kept at
    `devtools/ref/storyboard-original/panel6.jpg` and the script is `devtools/qa/lead-panel6.mjs`. Shown to Chad.
57. Two internal hostnames were removed from the works data (CK-060 and CK-071): the project rule forbids internal
    hostnames, and one of them advertised a site whose only gate is client-side. Nothing else in the data was
    changed; the rest is listed under "Privacy review" for Chad.
58. Licence files were added for Lenis, Locomotive Scroll and 98.css (fetched from their upstream repositories).
59. Fourteen FortuiTV images that no code loads, two of them named after Google products, were moved out of the
    site to `devtools/ref/tv-unused/`.
60. Copy: the gnome said the LoRA pipeline cut "an electricity bill" and kept "the receipt"; the data says
    "estimated", so the gnome now does too. "is not installed yet" lost its "yet". Volume Control's About box no
    longer contradicts the music files in `C:\Chadows\Media`.
61. Left alone on purpose: the two performance observations, WebGL context loss, reduced-motion beyond parallax,
    Ogg audio on old Safari, the unused GSAP plugins, and the dev page `site/dev/os.html` (see "Known and left
    alone" and `README.md`).

**Publishing (12 December 2026)**

62. Chad asked for the project to be pushed to the public GitHub repository `chchchadzilla/chad-maxing` and put on
    Cloudflare at `chad.mx`. Commits use his GitHub no-reply address, not his work address. The branch is `main`.
63. The privacy review's item-by-item list was moved to a git-ignored local file before the first push, because in a
    public repository it would read as a guide to the most sensitive wording.

**Search, share cards and AI answers (12 December 2026)**

Chad asked for a good social thumbnail and for the site to come up for his name, his handles, his old band and his
project names.

64. A WebGL scene is invisible to most crawlers, and AI crawlers do not run JavaScript at all. So every fact also
    exists as plain HTML, written by `devtools/gen-seo.mjs` from the works data and committed (the site still has
    no build step): `/works/` lists all 105 works, and 51 works have a page of their own at `/works/<slug>/`.
65. Which works get a page: personal and open-source ones. The 50 employer and client works are on the list by name,
    type and stack only, without their descriptions, because a search page per item would advertise a company's
    internals. Four personal works the privacy review flagged (CK-035, CK-041, CK-042, CK-096) are listed but have
    no page. One switch in the generator (`SHOW_EMPLOYER_DETAIL`) reverses the first choice.
66. Structured data: the home page is a `ProfilePage` for a `Person` (name, the handles chadpkeith and
    chchchadzilla, role, employer, GitHub and LinkedIn as `sameAs`, the band as `memberOf`). Work pages are
    `SoftwareSourceCode` or `CreativeWork` with breadcrumbs, linked back to the person.
67. Facts Chad gave in chat and nowhere else in the data: he drummed for ten years in the thrash metal band Jameson;
    pdfyourmom.com is Chadobe Keithrobat (added to CK-036 as its live link); LinkedIn is linkedin.com/in/chadpkeith.
    They live in `ABOUT` in the generator.
68. Also written: `sitemap.xml`, `robots.txt` (everyone allowed, AI crawlers included; `/dev/` excluded),
    `llms.txt` (a plain summary for AI tools), a real `404.html` (without one, Cloudflare Pages answers every
    wrong address with the home page), `favicon.svg` and a touch icon.
69. Share cards: the home card is the opening door shot with one readable line and the domain. Each of the 51 work
    pages has its own card drawn in the style of the office's project cards (`site/assets/og/`, 4.2 MB in total).
70. "See it in the office" on a work page opens the office with that work's card up (`?work=CK-031`). The works
    index in the office links to the plain page.

**Going live (12 December 2026)**

71. Chad supplied his own illustration for the social preview. It replaced the door card on the home page (source
    kept at `devtools/ref/og-source.jpg`, fitted to 1200x630 with no lettering cut). The facts on it went into the
    profile data: Chief Innovation & Technology Officer, full-stack developer, founder of ConversaTrait and SharkSale.
72. Hosting is a Cloudflare Worker with static assets, not a Pages project. The current Wrangler steers new sites
    that way, and it lets `wrangler.jsonc` attach `chad.mx` and `www.chad.mx` and create their DNS records in the
    same deploy. Chad approved the Cloudflare sign-in himself. The existing project in his account was not touched.
73. Deploys are by direct upload (`npx wrangler deploy`), not wired to GitHub. Connecting the repository would need
    Chad to authorise Cloudflare's GitHub app; it can be added later.
74. Found on the live site and fixed: Cloudflare's static hosting ignored Range requests (a request for 100 bytes of
    the film returned all 8 MB). `cloudflare/worker.js` now answers them for the video folder only. Checked live:
    206 for start, middle, tail and suffix ranges, 416 past the end.
75. Checked live: home, `/works/`, a work page, the 404 page, robots, sitemap, `llms.txt`, the share image,
    Brotli, cache headers, `www`, a full browser walk to the booted PC with no console errors, and that requests
    with GPTBot, ClaudeBot, PerplexityBot and Googlebot user agents get the pages (a user-agent test from this
    machine; the dashboard setting is still worth a look).
