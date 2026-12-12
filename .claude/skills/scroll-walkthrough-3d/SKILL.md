---
name: scroll-walkthrough-3d
description: Build a first-person, scroll-driven 3D "walk into a room" site with three.js + GSAP ScrollTrigger + Locomotive/Lenis, a cartoon ink-outline look, fully interactive props, and real DOM apps pinned onto in-world screens. Use when asked for an immersive scroll site, an interactive 3D room/office/portfolio, a "sit down at the computer" OS-in-a-scene, or to extend Chad's office site.
---

# Scroll-driven first-person 3D room

Reference implementation: `site/` in this repo (read `CLAUDE.md` and `docs/OS_API.md` first). This skill is the
method behind it, so the next one starts from the pattern instead of from zero.

## 1. Architecture that survives parallel builders

- **No build step.** ES modules + an import map, libraries vendored under `vendor/` (copy from `node_modules`
  once; never a CDN). Deployable as plain static files.
- **One layout file is the source of truth** (`core/layout.js`): room dimensions, the footprint of every major
  object, the camera rail keyframes, and named scroll-progress constants. Every module builds to those numbers,
  which is what lets several agents model different corners of the same room at once.
- **Module contract:** `export async function build(ctx)` adds objects to the scene and returns a small API.
  `main.js` imports modules dynamically inside try/catch so one broken module never blanks the site.
- **A single event bus + shared state** for cross-module effects (`station`, `os:state`, `volume`…). Scroll
  story beats call the same API that click handlers call.
- Write the contract (`CLAUDE.md`) *before* fanning out work; it is injected into every subagent.

## 2. Scroll = time

- Locomotive Scroll v5 (which wraps Lenis) smooths the wheel; drive it from `gsap.ticker` and call
  `ScrollTrigger.update` on Lenis' `scroll` event.
- One paused master timeline of duration 1, scrubbed by a single ScrollTrigger over a tall track element
  (`scrub: true` — Lenis already smooths). Module tweens are placed at absolute progress positions, so
  everything reverses for free when the visitor scrolls back up.
- Camera: Catmull-Rom through pose keyframes (`pos`, `look`, `fov`), with ease-in/out only around keys marked
  `hold`; duplicate a key to make a dwell ("station"). Add pointer parallax, drag-to-look that relaxes when the
  scroll moves on, and a footstep bob proportional to camera speed.
- Non-scrubbable state (power a PC on, start a video) uses threshold crossings with direction, not tweens.
- Stations are just named progress values; nav dots and object clicks call `scroll.goTo(station)`.
- Anything that must own the wheel (a DOM app, a modal) gets `data-lenis-prevent` **only while active**, and a
  visible way back out. Never trap the scroll silently.

## 3. The storyboard look

- `MeshToonMaterial` + a small stepped gradient map; warm palette; `NoToneMapping`.
- Ink lines as a post pass: render normals + depth with an override material, edge-detect (depth Laplacian +
  normal difference), mix an ink colour, add a few px of noise wobble re-seeded ~6×/s ("line boil"), paper
  grain and a vignette. Put glass, glows, sprites, particles and far backdrops on a second layer that the
  normal pass skips.
- Because lines come from geometry, model with real creases, bevels and separate parts. Big flat untextured
  faces read as unfinished.
- Hover = three's `OutlinePass` with a gold edge; bloom only for emissives (threshold ~0.9).
- Sunlight through real window openings with one shadow-casting directional light sells the room.

## 4. Everything is touchable

- An interaction registry (`interact.add(object, { id, label, hint, onClick, onDrag… })`) raycasts registered
  roots every frame (the camera moves under a still pointer while scrolling), drives the tooltip and hover
  outline, distinguishes click from drag, and pauses smooth scroll during drags.
- Screens: draw UI into a canvas texture and map pointer hits through `uv`; or pin a real DOM element onto a
  quad with a 4-point homography → CSS `matrix3d` (`core/domscreen.js`) when you need native text input,
  scrolling and focus (the in-world OS).
- All audio goes through one WebAudio master gain so in-world volume knobs, in-OS mixers and the HUD mute
  agree. Synthesize UI sounds; unlock the context on the first gesture.

## 5. Verify by looking

- `devtools/shot.mjs` launches headless Chrome with GPU, loads a URL, optionally evals/clicks/types, prints
  console errors as `ERR …`, and saves a PNG you then **read**. It is safe to run in parallel.
- Query params on the page (`?go&p=0.57&mods=shell,desk&cam=…&noos`) make any pose or module subset
  reproducible. Expose `window.__office / __interact / __scroll / __os` for `--eval`.
- Definition of done is visual: screenshots from the real rail poses, every interactive exercised, zero `ERR`.

## 6. Guardrails learned the hard way

- Check the port before trusting a screenshot — another local project may already be serving on it.
- Scope every DOM-app stylesheet under its root class; shared class names (`.btn`) will collide with the HUD.
- three's API moves: grep the vendored build for anything you remember from an older release
  (e.g. `Clock` → `Timer`, `PCFSoftShadowMap` removed) instead of assuming.
- Original IP only: genre-alike games and parody OS chrome are fine; logos, icons, characters and cloned games
  are not.
- A public portfolio must not carry client or coworker names from the working machine. One data file in, and
  scrub it.
