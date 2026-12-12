# Chad Keith — "The Office" portfolio

A first-person, scroll-driven 3D walk into Chad's office at Fortuity. The visitor pushes the door open, sees the
whiteboard, sits on the couch and watches FortuiTV, then sits at an old PC running **Chadows 95** — a working
Win95-style desktop whose files, programs and games lead through all **105 works** in `site/data/projects.js`.
Everything in the room is interactive. It has to be the best scroll site Chad has ever shipped: nothing may look
cheap, placeholder, or half-finished.

- `site/` — the deployable static site. **No build step.** ES modules + import map, every library vendored in `site/vendor/`.
- `devtools/` — dev-only static server and headless screenshot tool. Never referenced by the site.
- `docs/OS_API.md` — the Chadows 95 contract (kernel, window manager, filesystem, apps). OS work must follow it.
- Storyboard panels: `download_15.jpg` … `download_20.jpg` in the repo root (panel 4's TV content is replaced by FortuiTV).

## Hard rules

1. **No build step, no CDN, no new dependencies.** Plain `.js`/`.css`. Import only via the import map
   (`three`, `three/addons/…`, `gsap`, `gsap/ScrollTrigger`, `lenis`, `locomotive-scroll`) or relative paths.
2. **Stay in your lane.** Edit only the files your task assigns. `site/src/core/*`, `site/src/main.js`,
   `site/index.html`, `site/styles/base.css`, `site/styles/hud.css`, `site/src/os/fs.js` and `site/data/*` are
   read-only for everyone except the lead. If a core API is missing something, work around it locally and say so
   in your final report — do not edit core.
3. **Privacy.** This is a public site. Never add client names, staff names, emails, IPs, internal hostnames or
   anything from other folders on this machine. The only data source for works is `site/data/projects.js`. The
   only people named anywhere are Chad Keith and fictional characters.
4. **Original IP only.** No Microsoft logos, icons, sounds or wallpapers; no recreations of existing games
   (Wolfenstein, Doom, Minesweeper art, Solitaire card backs…) — original games *in the genre* with original
   names, art and levels are welcome. The OS is "Chadows 95". No third-party cartoon characters.
5. **Don't touch other servers.** Port 4173 belongs to another project. Ours is **4319** and is already running
   (`node devtools/serve.mjs 4319`). Don't kill node processes you didn't start.
6. **Everything must actually work.** No dead buttons, no "coming soon", no TODO stubs in shipped UI. If you
   can't finish something, remove it cleanly and report it.
7. **No console errors or warnings** from your code. No per-frame allocations in update loops. Dispose what you
   replace. Budget: your module should cost well under 2 ms/frame on a mid laptop.
8. Text the visitor reads is short, specific and in Chad's voice: dry, funny, a little profane-adjacent but safe
   for a recruiter. No lorem ipsum, no generic marketing copy, no emoji walls.

## Art direction (3D)

Storyboard look: warm watercolor cartoon. Cream walls, honey wood floor, dark-brown ink lines, chunky friendly
proportions (slightly exaggerated, rounded), a little wonk — not CAD-straight. Think Pixar-short prop design
rendered as an inked illustration.

- Use `T.toon(color, opts)` for surfaces, `T.glow()` for anything emissive, `T.flat()` for printed art.
  Colours come from `T.PAL` (extend locally if needed, stay in the warm family).
- **Ink outlines are a post effect** that draws lines at depth and normal discontinuities. So: give models real
  geometric creases and bevels (use `T.box(w,h,d,mat,r)` with a small radius for soft props), separate parts
  into separate meshes, and avoid giant flat untextured faces — add panel lines, trim, handles, seams, stitches.
- Anything transparent, emissive-glowy, sprite/particle based, or part of a far backdrop must go through
  `T.noOutline(obj)` (puts it on the FX layer so it gets no ink line).
- Call `T.shadows(group)` on what you build. The sun (`engine.lights.sun`) enters through the north windows.
- Procedural textures: `T.woodTex`, `T.washTex`, `T.fabricTex`, `T.cardTex` (hand-lettered text),
  `T.canvasTex(w,h,draw)`. Canvas fonts available: `"Patrick Hand"` (hand lettering), `"VT323"` (terminal),
  `"Archivo"`, `"Cormorant"`.
- Scale is metres. Human eye height standing 1.58, seated 1.1–1.2. Check your work from the rail camera poses
  in `core/layout.js` (`RAIL`), not just a hero angle.
- Motion: props should feel alive — squash/stretch, overshoot, settle. Use `gsap` for one-shots
  (`ctx.gsap.to(...)`) and `engine.onUpdate((dt,t)=>…)` for continuous idle motion.

## Room module contract

`site/src/room/<id>.js` exports `async function build(ctx)`; it adds its objects to `ctx.scene` and returns its
public API object (stored at `ctx.room.<id>`; later modules may use earlier ones — order is in `main.js`).

```js
export async function build(ctx) {
  const { THREE, T, L, engine, interact, scroll, audio, bus, state, ui, gsap } = ctx;
  const g = T.group('desk');
  // ... build, T.shadows(g), ctx.scene.add(g)
  interact.add(stapler, { id: 'stapler', label: 'Stapler', hint: 'Click to staple', onClick: () => api.staple() });
  scroll.cross(L.P.GNOME_WAVE, (dir) => { if (dir > 0) api.gnomeWave(); });   // story beat when scroll crosses a point
  scroll.tween(door.rotation, { y: -L.DOOR.openAngle, ease: 'power2.inOut' }, L.P.DOOR_START, L.P.DOOR_END); // scrubbed + reversible
  engine.onUpdate((dt, t) => { /* idle animation */ });
  const api = { group: g, staple() {…}, gnomeWave() {…} };
  return api;
}
```

Core APIs (read the header comment of each file before using it):

| Module | What it gives you |
|---|---|
| `core/layout.js` (`ctx.L`) | Room dimensions, the position of every major object, door, stations, the camera `RAIL`, and story progress constants `P`. **Build to these numbers** so modules fit together. |
| `core/toon.js` (`ctx.T`) | Palette, materials, mesh helpers, procedural textures, `noOutline`, `shadows`. |
| `core/engine.js` | `engine.scene`, `.camera`, `.lights {hemi,sun,fill}`, `.onUpdate(fn)`, `.setHover()`, `.size`, `.passes`. |
| `core/interact.js` | `interact.add(obj, {id,label,hint,onClick,onHover,onDown,onDrag,onUp,enabled,always,highlight})`. Events carry `uv` and `point` — use `uv` to map clicks onto canvas-textured screens. |
| `core/scroll.js` | `scroll.tween(target, vars, fromP, toP)` scrubbed timeline; `scroll.cross(p, fn(dir))`; `scroll.goTo(stationId)`; `scroll.p`. |
| `core/audio.js` | `audio.sfx(name)`, `audio.define(name, fn)`, `audio.tone/noise`, `audio.sample(url)`, `audio.loop(id, builder)`, `audio.attachMedia(el)`, volume/mute. |
| `core/ui.js` | `ui.toast`, `ui.showProject(id)`, `ui.showIndex()`, `ui.panel({id,title,content})`, `ui.setHint`, `ui.h(tag, attrs, …kids)`. |
| `core/bus.js` | `bus.on/emit`, shared `state` (`p`, `station`, `entered`, `pcOn`, `tvOn`). Events: `station`, `p`, `entered`, `enter`, `ready`, `volume`, `resize`, `os:state`, `os:active`, `os:visible`, `os:open-project`. |
| `core/domscreen.js` | Pins a DOM element onto a 3D quad (used for the CRT). |

DOM you add (panels, remotes) goes inside `#hud` with the `data-ui` attribute (so 3D picking ignores it) and
uses the `.toon-card`, `.btn`, `.chip` classes from `styles/hud.css`. Module-specific CSS goes in your own file
under `site/styles/` and is loaded from your module:
`document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: './styles/tv.css' }))`.

Interaction design rules:
- Every prop a person could plausibly touch is registered with `interact.add` and does something satisfying:
  motion + sound + (where it makes sense) a state change that persists. Prefer physical, funny responses.
- Give every interactive a short `label` and a `hint` that says what clicking does.
- Scroll story beats call the same API your click handlers call. After a beat fires, the visitor's own choices win.
- Keyboard: only handle keys when your station is active (`state.station === 'tv'`, etc.) and never when
  `document.body.classList.contains('os-active')` or a modal is open (`ui.modalOpen`).

## Dev loop (use it — look at your work)

The server is already up at `http://127.0.0.1:4319/`. Take screenshots with the headless tool and **Read the PNG**:

```
node devtools/shot.mjs --url "http://127.0.0.1:4319/?go&noos&mods=shell,desk&cam=1.5,1.52,-1.05,1.98,0.96,-2.8,50" --out devtools/shots/desk-a.png
node devtools/shot.mjs --url "http://127.0.0.1:4319/?go&p=0.57" --out devtools/shots/tv.png --eval "__interact.click('tv-power')" --after 1500
```

Query params: `?go` skip the entry gate · `?p=0.57` scroll progress · `?mods=a,b` load only these room modules
(`-` = none) · `?noos` skip the OS · `?cam=x,y,z,lookx,looky,lookz[,fov]` freeze the camera · `?noink`.
`shot.mjs` flags: `--eval "<js>"` (repeatable, result printed as `EVAL …`), `--click x,y`, `--dblclick x,y`,
`--move x,y`, `--type "text"`, `--key Enter`, `--sleep ms`, `--scroll 0.5`, `--size 1440x900`, `--wait ms`, `--after ms`.
Lines starting with `ERR` are console errors / failed requests — they must be gone before you finish.
Globals for `--eval`: `__office` (the ctx), `__interact` (`.click(id)`, `.ids()`), `__scroll`, `__audio`, `__ui`, `__os`.
`shot.mjs` waits for the loader gate to drop by itself, so `--wait` is only the settle time after that (run at most three shots in parallel).
Frame cost is measurable: `__office.engine.perf` → `{update, render, frame}` in ms (rolling) plus `calls` and `tris` for the last frame
(all passes). The shadow map refreshes every third frame; call `engine.shadowsDirty()` after a one-off change that must show immediately.
Force the vista's time of day in shots with `--eval "__office.room.windows.setTimeOfDay(13)"`.
Write shots to `devtools/shots/<your-module>-*.png`. Run `node --check <file>` on every JS file you touch.
Several agents work in this tree at once: a module you don't own may be missing or mid-edit — load only what
you need with `?mods=` and never "fix" someone else's file.

## Definition of done (every task)

- Screenshots from at least three camera poses (including the relevant `RAIL` station pose) look like finished
  illustration, and you have looked at them yourself.
- Every interaction you registered was exercised via `--eval "__interact.click('id')"` or real clicks with no errors.
- `node --check` passes; no `ERR` lines; no leftover debug logging.
- Your final report lists: files written, the public API you exposed, every interactive id, anything you could
  not finish, and any core-API gap you worked around.
