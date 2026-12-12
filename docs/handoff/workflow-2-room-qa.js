export const meta = {
  name: 'office-room-qa',
  description: 'QA and fix each room module with real pointer input, night and mobile checks and draw-call reduction; audit the whole scroll journey',
  phases: [
    { title: 'Module QA', detail: 'one owner per module set tests with real input and fixes in place' },
    { title: 'Journey audit', detail: 'read-only walk of the whole scroll story, forward and back, desktop and phone' },
  ],
}

const REPORT = {
  type: 'object',
  properties: {
    fixed: { type: 'array', items: { type: 'string' }, description: 'each defect you found and fixed, with the evidence (shot path or measured number)' },
    notFixed: { type: 'array', items: { type: 'string' }, description: 'defects you found but did not fix, and why' },
    coreIssues: { type: 'array', items: { type: 'string' }, description: 'problems that need a change in core files, index.html, hud/base css or another owner\'s module; be specific: file, symptom, suggested fix' },
    perf: { type: 'string', description: 'draw calls / triangles / shadow casters before and after, how measured' },
    files: { type: 'array', items: { type: 'string' } },
    verified: { type: 'array', items: { type: 'string' } },
  },
  required: ['fixed', 'notFixed', 'coreIssues', 'perf', 'files', 'verified'],
}

const FINDINGS = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['blocker', 'major', 'minor', 'polish'] },
          where: { type: 'string', description: 'scroll progress / viewport / file' },
          what: { type: 'string' },
          evidence: { type: 'string', description: 'screenshot path or measured value' },
          suggestedFix: { type: 'string' },
        },
        required: ['severity', 'where', 'what', 'evidence'],
      },
    },
    summary: { type: 'string' },
  },
  required: ['findings', 'summary'],
}

const COMMON = [
  'You are a senior QA engineer and technical artist on the project described in CLAUDE.md (in your context; its rules bind you). Repo root: C:/Users/ChadKeith/Chad-Maxing. The first build pass is finished: every room module exists and works in the happy path. Each builder tested its own module mostly through __interact.click and at one time of day. Your job is the second pass on the files you are assigned: find what is still wrong when a real person uses it, fix it in place, and prove the fix. You OWN the files assigned below and may edit only those. Other QA engineers are editing the other room modules right now, and two builders are still writing OS files under site/src/os (so always test with ?noos unless told otherwise).',
  'Dev server: http://127.0.0.1:4319/ (already running; never touch port 4173). Tools: node devtools/shot.mjs (flags in CLAUDE.md; it now waits for the loader by itself; run at most three at once). For drags, right clicks, wheel scrolling, touch, or several screenshots in one session, write your own small Playwright driver: put it in the folder C:/Users/ChadKeith/Chad-Maxing/devtools/qa/ (create it), import playwright-core from the devtools package (run the script with the working directory set to devtools so the import resolves), launch with chromium.launch({ channel: "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio", "--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] }) the same way devtools/shot.mjs does (read it first), and collect page console errors.',
  'New measuring hooks: __office.engine.perf gives rolling { update, render, frame } in ms plus calls and tris for the last frame over all passes. The shadow pass now refreshes only every third frame, so sample perf several times and report min and max. __office.engine.renderer.info.memory gives geometry and texture counts. __office.room.windows.setTimeOfDay(hour) forces the vista time of day (13 = day, 18.5 = golden hour, 20 = dusk, 23 = night). __office.bus.emit("lights:main", false) switches the main lights off.',
  'Method. (1) Read your module files fully and the core headers you rely on. (2) Take a baseline: screenshots at every RAIL station where your objects are on screen, with ALL room modules loaded (?go&noos&p=...), at day, golden hour and night, and with the main lights off. Read every PNG and write down what an art director would reject. (3) Drive every interactive you own with REAL pointer events at the rail poses a visitor would be at: hover (tooltip label and hint appear, gold outline appears, cursor changes), click, drag where relevant, repeated rapid clicks, click during an animation. Check state after each. (4) Scroll story: scroll forward across your beats and back again twice (use window.__setScroll(p) in small steps or real wheel events) and check that every scrubbed thing reverses exactly and every beat-fired thing ends in a sensible state. (5) Phone: viewport 390x844 with hasTouch and isMobile, and tablet 820x1180; check your objects at their stations, tap interactions, and that nothing of yours breaks vertical page scrolling. (6) Performance: measure your module set alone (?mods=yours) against an empty scene (?mods=-), and in the full scene. Then reduce draw calls where it is safe: merge static meshes that share a material and never move (three/addons/utils/BufferGeometryUtils.js mergeGeometries; keep anything animated, interactive, hover-highlighted or on a different layer separate), turn castShadow off on tiny or hidden parts, share materials and geometries, lower segment counts that cannot be seen. Never trade away visible quality: compare before and after screenshots at the rail poses and close up. (7) Fix every defect you can inside your files; re-shoot to prove each fix. (8) node --check everything, zero ERR lines, no leftover debug logging, then return the structured report. Be plain about what you did not fix.',
  'Art bar: the storyboard look (devtools/ref/storyboard-*.jpg) rendered as a finished inked illustration. Reject: blown-out white patches, noisy or dashed ink lines, z-fighting, floating or intersecting objects, unreadable text, anything that reads as a programmer placeholder, animations without ease or settle, interactions without sound.',
].join('\n\n')

const MODULES = [
  {
    key: 'shell-windows-lights',
    prompt: [
      'YOUR FILES: site/src/room/shell.js, site/src/room/windows.js, site/src/room/lights.js, site/styles/lights.css.',
      'Known issues to confirm and fix (then keep looking for more):',
      '- Exposure. Near-white surfaces in direct sun bloom to white: a patch low on the east wall wainscot, the tops of the window rails and the sill (a white-hot strip behind the desk at p=0.88), a sun patch on the south wainscot at p=0.57 when furniture is absent. The rig is hemi + sun + fill with bloom threshold 0.9 (core, do not edit). You own every material involved in those patches and the per-time-of-day sun scaling, so solve it there: the highlights should read as warm cream, never clipped white, at day and golden hour, while the floor sun patches and mullion shadows stay rich. If you conclude a core change is the right fix (for example a bloom threshold or a soft shoulder in the output), implement the best local fix anyway and describe the core change precisely in coreIssues.',
      '- The LED bias strip behind the TV reportedly flashes bright white on ANY interaction in the room and blooms into a glare column above the credenza. Reproduce (full scene, p=0.57 and the close TV pose, click several unrelated props), find the cause, fix it. The TV bias light should be a soft halo that never competes with the screen.',
      '- Night and lights-off: force night (setTimeOfDay(23)) and switch the main lights off. The room must look deliberately moody and beautiful (LED colour dominant, vista with stars and lit windows), not muddy or black. Check every LED mode (solid, breathe, rainbow, chase, party, fire) at night for bloom overload. Check the LED panel (ui.panel id "led") with real clicks on every control, including the native colour input and the brightness slider, on desktop and phone widths.',
      '- Shades: real vertical drags on a shade (does the camera or the page move while dragging? it must not), keypad buttons by real click at the rail poses where the keypad is reachable, and the story beat reversing cleanly. The grey-blue additive pane-light patch on the hallway runner should be warm or removed.',
      '- Door: scrub the door open and closed across DOOR_START..DOOR_END in steps of 0.005 and watch the arm, the hand contact point, the door edge against the casing and the camera for clipping at every step. The hand should look planted on the door while it pushes.',
      '- Perf: windows has about 325 meshes (276 shadow casters), shell 180, lights 83. Vista layers must not cast or receive shadows. Merge and trim.',
    ].join('\n'),
  },
  {
    key: 'furniture-clock',
    prompt: [
      'YOUR FILES: site/src/room/furniture.js, site/src/room/clock.js.',
      'Known issues to confirm and fix (then keep looking for more):',
      '- Perf is the big one here: about 403 meshes, 123k triangles and 337 shadow casters, the heaviest module in the room. Get the mesh count and caster count down hard without changing how anything looks from the rail poses or in a reasonable close-up (merge static geometry per material, instance repeated parts such as tufting buttons, rug tassels and book pages, lower invisible segment counts, no shadows from tiny parts).',
      '- Real pointer input was never tested: hover hints (including the clock live-time hint), highlight outlines, and whether items inside closed credenza and cabinet doors are correctly unreachable until the door is open, then reachable. Rapid double clicks on doors and drawers mid-animation must not leave them stuck or doubled.',
      '- Close-ups: the plant leaf masses show faceted silhouettes; the cat cheek pads read as a face within a face. Improve both; the cat is a portrait of a real, loved cat (site/assets/img/cat.jpg) so make it charming.',
      '- Couch seat click calls scroll.goTo("tv"): check it from several scroll positions, and that sitting (p=0.57) never puts the camera inside a cushion, the cat, the pillow or the floor lamp, with pointer parallax at its extremes (move the mouse to each screen corner).',
      '- Shelf books and the coffee-table book open ui.showProject: verify each id exists in ctx.byId and the card opens. Verify every hand-lettered label is legible and spelled right at the pose where it is seen.',
      '- Clock: verify the time is correct against the system clock at day and across a minute boundary, and the spin-and-settle returns to the right time.',
    ].join('\n'),
  },
  {
    key: 'desk',
    prompt: [
      'YOUR FILE: site/src/room/desk.js.',
      'Known issues to confirm and fix (then keep looking for more):',
      '- The PC was only tested against a local stand-in boot. The real OS core now exists (site/src/os/kernel.js; contract in docs/OS_API.md) and main.js mounts it and pins its DOM onto api.crtScreen. Test the real thing with the OS loaded (drop ?noos and add &osapps=core so half-written app modules are not imported): scroll forward across L.P.PC_BOOT and watch off -> post -> splash -> desktop on your canvas and then the DOM taking over at L.P.OS_VISIBLE with no visible pop, jump or size mismatch between your canvas drawing and the DOM (compare screenshots just before and after, at p=0.79, 0.80, 0.81, 0.85, 0.88, 0.93, 0.955, 0.99); press the tower power button by real click (bus pc:power-button) to shut down and power on again; check the "safe to turn off" state, the power LED, the drive LED flicker and the fire igniting on the first splash. If the DOM screen and your bezel opening disagree by even a few pixels at any pose, fix your side (the quad itself must stay exactly as layout.js defines it) and report any core-side mismatch.',
      '- At the final lean-in pose (p=0.955 to 1) the OS is interactive: nothing of yours may poke in front of the screen quad (sticky notes, bezel lip, gnome, lamp), also with pointer parallax at its extremes.',
      '- Perf: about 318 meshes, 84k triangles, 166 shadow casters. The keyboard keycaps are an InstancedMesh already; merge the rest of the static desk, monitor shell, tower and chair parts, and drop shadows from tiny parts.',
      '- Real pointer input: speaker knob vertical drag (camera and page must not move while dragging), stapler flow all the way through a refill, chair spin, CD tray, lamp, mug, sticky notes, extinguisher on a burning box, gnome every third click opening a real work. Check each toast line reads well and that every project id the gnome and the stapled sheets reference exists in ctx.byId.',
      '- The fire: check it looks like a cartoon fire (not geometry noise) at p=0.845 to 0.9 and at the desk station, at day and at night, and that the extinguisher is findable and reachable from the rail (it sits at the east end of the desk). The flames were built as inked opaque geometry because ink lines drew over transparent sprites; make sure they read well and the light flicker does not bloom the cream wall to white.',
      '- Compare p=0.77 with storyboard panel 5 and p=0.86 with panel 6 once more and close any remaining gap in composition or charm.',
    ].join('\n'),
  },
  {
    key: 'tv',
    prompt: [
      'YOUR FILES: site/src/room/tv.js, everything under site/src/tv/, site/styles/tv.css.',
      'Known issues to confirm and fix (then keep looking for more):',
      '- Nobody has actually played it. With a real Playwright session: land on the TV station by scrolling, let the TV turn on, and use the launcher the way a visitor would with the keyboard, with the on-screen remote (real clicks on each button) and with direct pointer hits on the screen. Visit every screen and every list entry type. On The Highway, measure the hit windows against the beat (tiles must be hittable by a human: check the window width in ms and that a perfect, a good and a miss are each reachable), and confirm the presentation list reaches all 105 works (count them through your own code path, then open the first, the last and five in between; OK must open the correct dossier through ui.showProject).',
      '- Sit through real time once: the 25 s chrome fade, the film loop point (the film is 60 s; watch for a stall, black frame or audio pop at the loop, and for the dev-server range-request abort that printed one ERR line in an earlier run), and the sleep timer.',
      '- The lean-in dolly at the TV station: check it engages and releases smoothly when scrolling in from both directions, when using the station nav dots, on a phone viewport (where the TV should fill the width) and when the TV is off. The caption for this station now fades out before the station settles (it used to sit under the screen), so re-check your own on-screen hints still explain the controls.',
      '- Story beats: TV_ON forward, TV_OFF forward, TV_ON backward, and the visitor having switched it off by hand; scroll through all four orders twice. Film sound must never play when the station is not "tv", and the HUD mute button and the desk speaker volume must both apply to it (state checks).',
      '- Keyboard ownership: arrows and Enter must not be swallowed when the visitor is not at the TV, when a project modal is open, or when the OS is active; and at the TV station the arrow keys must not also scroll the page.',
      '- Legibility: every text on every screen readable at 1440x900 in the leaned-in view and at 390x844. Typography should feel like a premium TV UI (Archivo caps with wide tracking, Cormorant italics), not a canvas demo.',
      '- Perf: the canvas must not redraw when nothing changes; confirm with a counter. Texture upload of a 1280x720 canvas at 30 fps is acceptable only while the film is visible.',
    ].join('\n'),
  },
  {
    key: 'whiteboard',
    prompt: [
      'YOUR FILES: site/src/room/whiteboard.js, everything under site/src/wb/.',
      'Known issues to confirm and fix (then keep looking for more):',
      '- Real input was only simulated. With a real Playwright session at the whiteboard station: hover stickies all over the board (the lifted card must be readable and must not jitter as the camera parallaxes), click several (correct dossier opens, close it, board still works), pick each marker by real click, draw long fast strokes and slow curves with real mouse drags (smooth lines, no gaps, no page scroll, no camera look-drag while drawing), erase with real drags, double-click the eraser to wipe, flip by real click on a pivot knob, and repeat on side B. Reload the page and check strokes persisted per side.',
      '- Touch: at 390x844 and 820x1180 with touch emulation, a finger with no marker selected must scroll the page; with a marker selected a finger must draw and the page must not scroll. Test both with real touch events through Playwright (page.touchscreen or CDP Input.dispatchTouchEvent). Tapping a sticky on a phone must open the dossier; decide how hover cards behave on touch and make it deliberate.',
      '- Coverage: prove by code that side A holds exactly the 69 non-Fortuity works and side B exactly the 36 Fortuity works, 105 distinct ids total, each one hit-testable (no sticky hidden under another or under a doodle). Print the counts.',
      '- Legibility at the station at 1440x900 and at 1024x768; and from across the room at p=0.235 it should read as a rich, colourful working wall. The caption that used to cover the bottom-right corner now fades out before the station settles, so that corner is usable again.',
      '- The self-drawing reveal between p=0.29 and 0.335 must scrub smoothly both ways without re-rendering the 2048-wide canvas every frame; measure how many canvas redraws happen during a slow scroll through the range and during idle (idle must be zero).',
      '- Perf: about 132 meshes with 121 shadow casters for one board; merge the stand and frame, and drop shadows from casters, markers and small hardware where it cannot be seen.',
      '- Keep api.test hooks only if they are tiny and harmless; otherwise gate them behind navigator.webdriver.',
    ].join('\n'),
  },
]

const JOURNEY = [
  'You are a senior QA lead doing a READ-ONLY audit (do not edit any file under site/; you may write driver scripts under C:/Users/ChadKeith/Chad-Maxing/devtools/qa/journey/ and screenshots under devtools/shots/journey-*). Project rules are in CLAUDE.md (in your context). Repo root: C:/Users/ChadKeith/Chad-Maxing. Dev server: http://127.0.0.1:4319/ (never touch port 4173). Other engineers are editing room modules and OS files while you work, so a transient error from a file mid-edit is possible: re-run once before reporting, and say which file threw.',
  'Subject: the scroll journey as a whole. A visitor lands on a door in a hallway, scrolls, a striped-sleeve arm pushes the door open, they walk into a cartoon office, visit the whiteboard, sit on the couch and watch FortuiTV, walk to the desk, sit down and lean into an old PC running "Chadows 95". Core files: site/index.html, site/src/main.js, site/src/core/*.js (layout.js holds the camera RAIL and the story constants P), site/styles/base.css and hud.css. Read them first.',
  'Write a Playwright driver (import playwright-core with the working directory set to devtools; launch Chrome the way devtools/shot.mjs does; read that file) and audit all of the following, with screenshots you actually open and look at:',
  '1. The whole rail, forward: progress 0 to 1 in steps of 0.02 at 1440x900 with ?go&noos (window.__setScroll(p), wait about 700 ms each). Look at every frame for: the camera clipping through geometry (door, door frame, couch, whiteboard, chair, desk, monitor), ugly or empty compositions, HUD captions or hints covering the subject, text contrast problems in captions and station labels, the scroll cue or hint overlapping other text, ink-line noise, blown-out areas. Then backward 1 to 0 in the same steps and compare a few frames with the forward pass: the journey must be exactly reversible (door closed again, arm gone, shades state sensible, TV state sensible).',
  '2. Real wheel scrolling (page.mouse.wheel in small and large deltas) from top to bottom and back: smoothness of the smoothed scroll, no stuck states, the station nav highlighting the right station, URL hash behaviour if any. Click every station dot in the nav in a scrambled order and confirm the camera arrives and the right station is active.',
  '3. The same forward pass at 390x844 (isMobile, hasTouch, deviceScaleFactor 3) and 820x1180, and at a short wide laptop 1366x650: framing of each station, HUD layout, caption wrapping, tap targets, whether touch swipes scroll (use real touch events), whether anything overflows horizontally.',
  '4. With the OS loaded (?go&osapps=core, without noos): the transition from p=0.78 to 1.0 in steps of 0.01. The DOM operating system is pinned on the monitor quad with a CSS matrix3d: check it stays glued to the bezel at every step and during pointer parallax (move the mouse to the four corners at p=0.85, 0.9, 0.95), that at p >= P.OS_INTERACTIVE wheel events over the OS do not scroll the page, that the Stand up button works, and that after standing up scrolling works again. Check the OS is not clickable or focusable before it is interactive.',
  '5. HUD and overlays: the "All 105 works" index (opens, lists exactly 105, each row opens a project card, Escape closes, focus returns, the page does not scroll behind it), the project card ("Open on the PC" goes to the computer station and asks the OS to open that work), the sound toggle, toasts stacking, tooltips near screen edges, keyboard-only use of the HUD (Tab order, visible focus).',
  '6. Entry: load without ?go in a non-automated-looking context if you can (navigator.webdriver makes the page auto-enter, so also read the code path): the loader, the Enter button, audio unlock. Reload in the middle of the page (does it restore position sensibly?). prefers-reduced-motion: reduce (emulateMedia): what changes, and is the site still usable. WebGL unavailable (launch with --disable-gpu --disable-webgl or stub getContext): the fallback must show the plain list of works.',
  '7. Console: collect every console error and warning and every failed request across all of the above, attributed to a file.',
  '8. Privacy and IP sweep by grep over site/ (excluding site/vendor): any personal names other than "Chad Keith" and clearly fictional characters, email addresses, IP addresses, internal hostnames, client or company names that look real (the firm name Fortuity and the product names in site/data/projects.js are expected), Microsoft or other third-party trademarks used as branding (the OS must be "Chadows 95" by "Chadsoft"; mentions of real products inside project descriptions, such as "Microsoft 365", are fine), names of existing games used as titles. List exact file and line for anything doubtful.',
  '9. Deployability: the site must work as static files from any path. Look for absolute URLs or root-relative paths ("/assets/...") that would break under a subpath, references to localhost, files referenced but missing (crawl the import graph and asset references, request each), very large assets (list files over 1.5 MB under site/ with sizes), and missing meta tags (title, description, viewport, theme-color, Open Graph, favicon).',
  'Report every finding with severity, exact location, evidence and a suggested fix. Do not pad the list with praise; do include a short summary of what is already solid so the lead knows what not to touch.',
].join('\n\n')

phase('Module QA')
const mods = parallel(MODULES.map((m) => () =>
  agent(COMMON + '\n\n=== YOUR ASSIGNMENT ===\n\n' + m.prompt, { label: 'qa:' + m.key, phase: 'Module QA', schema: REPORT })
    .then((r) => ({ key: m.key, report: r }))))
const journey = agent(JOURNEY, { label: 'audit:journey', phase: 'Journey audit', schema: FINDINGS })
const [m, j] = await Promise.all([mods, journey])
return { modules: m, journey: j }
