# Feature list: Chad Keith "The Office"

What is in the site as of 2026-12-11. Each feature is tagged:

- **[seen]** I looked at it working in a screenshot or measured it.
- **[reported]** its builder exercised it and reported it done; I did not check it myself.
- **[unverified]** the code exists and loads without errors, but the builder was cut off before reporting.

A QA pass was editing the room modules when it was stopped, so re-look at every **[seen]** and **[reported]** room
feature once before trusting it. See `HANDOFF.md`.

## The scroll journey

- One continuous first-person camera rail from the hallway to the PC, driven by scroll and fully reversible. **[seen]**
- Six stations with a nav rail of dots: The Door, The Office, Whiteboard, FortuiTV, The Desk, Chadows 95. **[seen]**
- Smooth scrolling through Locomotive Scroll on Lenis, scrubbed by GSAP ScrollTrigger. **[seen]**
- Pointer parallax, drag-to-look and a footstep bob on the camera. **[reported]**
- Story captions that fade in on approach and out before the camera settles. **[seen]**
- Loader gate ("knock knock", progress bar, "Come on in") that also unlocks audio. **[seen]**
- Deep links: `#whiteboard`, `#tv`, `#desk`, `#computer`. **[reported]**
- Plain-list fallback when WebGL is unavailable. **[unverified]**
- Adaptive quality: drops bloom, shadow resolution and shadow refresh rate on slow machines. **[reported]**

## HUD

- Name plate card, "All 105 works" index, sound toggle. **[seen]**
- Index modal listing every work; each row opens a project card. **[reported]**
- Project card with status, stack, receipts, links and "Open on the PC", which walks to the computer and opens that
  work in the OS. **[reported]**
- Hover tooltip with a label and a hint for every interactive; gold outline on hover. **[seen]**
- Toasts, side panels, a per-station hint line, and a "Stand up" button while using the PC. **[seen]**

## Look and sound

- Toon shading with stepped ramps and a custom ink-outline post effect with a slight line "boil" and paper grain. **[seen]**
- Bloom on emissive things (lamps, LEDs, screens). **[seen]**
- Sun through the north windows casting mullion shadows on the floor. **[seen]**
- Procedural sound effects on one master bus with persisted volume and mute. **[reported]** (never heard: all tests
  were headless and muted)

## Hallway and door

- Hallway with wainscot panelling, a runner and a dimmer mood than the office. **[seen]**
- Wooden four-pane door that scrubs open with scroll, creaks, and latches when it closes. **[seen]**
- Striped-sleeve cartoon arm that reaches in and pushes the door (storyboard panel 1). **[seen]**
- Click the door to knock; click either lever to rattle it or be walked in. **[reported]**
- Brass "CHAD KEITH / CITO" name plate that dings. **[seen]**
- Lantern sconce you can switch on and off. **[seen]**
- Entry mat reading "oh. it's you." that peels back to show a spare key. **[reported]**
- Wall light switch that dims the whole room. **[reported]**

## Windows, shades and lights

- Floor-to-ceiling window wall across five bays. **[seen]**
- Parallax vista on separate depth layers: sky and drifting clouds, hills, rooftops, palms that sway, a "Chadows 95"
  blimp. **[seen]**
- Time of day follows the visitor's clock (day, golden hour, dusk, night with stars and lit windows); clicking the
  glass cycles it. **[reported]**
- Five roller shades: click to toggle, drag to set height, three-button keypad for all up, half, all down. They cast
  real shadows and dim the sun. **[reported]**
- Shades roll up left to right as you enter, and lower again when you scroll back. **[seen]**
- Addressable LED strips in the ceiling cove, along the window head, behind the TV and under the desk. **[seen]**
- LED control panel: power, eight presets, colour picker, brightness, and modes solid, breathe, rainbow, chase,
  party, fire. Settings persist. **[reported]**
- Six recessed downlights and a pull-chain floor lamp. **[reported]**

## Furniture

- Tufted couch: cushions squish; clicking the seat sits you down at the TV. Throw pillow flips. **[reported]**
- A sleeping tabby (a portrait of Chad's cat) that breathes, twitches, and purrs when petted. **[reported]**
- Rug with tassels; coffee table with a steaming mug, a coaster and a book that opens a work. **[seen]**
- Credenza with opening doors and drawer, joke contents, a "meh" frame, a coffee maker that brews, and Tuity. **[seen]**
- Tuity the golden pawn: breathes, glances at you, hops when clicked and when the TV turns on. **[reported]**
- Cabinet with Chad's framed photo (opens the index) and a trophy. **[reported]**
- Stick-figure picture that can be knocked crooked; framed cat photo that meows. **[reported]**
- Potted tree that rustles and drops a leaf. **[reported]**
- Two shelves of 14 hand-lettered books; each slides out and opens its work. **[reported]**
- Wall clock showing real local time; click to spin the hands and get a time-aware one-liner. **[reported]**

## Whiteboard

- Rolling, flippable board with marker tray. **[seen]**
- Front: "everything I've shipped", 69 works as sticky notes in nine hand-lettered clusters with doodles and arrows. **[seen]**
- Back: "the day job", the 36 Fortuity works laid out as a flow of how the firm runs. **[reported]**
- Hover a sticky for a readable card; click to open the work. Tap a legend dot to filter by status. **[reported]**
- Four markers you can pick up and draw with; an eraser; double-click the eraser to wipe. Drawings persist per side. **[reported]**
- The headings and arrows draw themselves on as you walk up. **[reported]**

## FortuiTV

- Wall TV with standby LED, power button, and a remote on the coffee table that opens an on-screen remote. **[seen]**
- Turns on when you sit down and off when you walk away, unless you switched it off yourself. **[reported]**
- Camera leans in toward the screen once you settle. **[seen]**
- Home: the Tuity film looping behind the FORTUITY TV wordmark, live clock, and a dock of tiles. **[seen]**
- Control by keyboard, on-screen remote, or pointing at the screen. **[reported]**
- Apps → The Highway: a rhythm game where works ride a runway to the beat; hitting one opens it. A calm list mode
  reaches all 105 works. **[reported]** (timing never played by hand)
- Settings → Control Room: sound, picture, sleep, cast, about, and Fortuity toggles, with a vault-dial unlock. **[reported]**
- Cast Screen → Uplink: a radar sweep that finds Chad's live sites as devices. **[reported]**
- HDMI 1 (no signal, bouncing mark), HDMI 2 (CHAD-PC, sends you to the desk), HDMI 3 (colour bars), Mirror, and
  Film (the Tuity film full screen with sound). **[reported]**

## Desk

- Wooden desk with a curved front, desk lamp, mug and pen cup. **[seen]**
- Beige CRT with three storyboard sticky notes that flutter when clicked. **[seen]**
- Keyboard with individual keycaps that clatter; two-button mouse on a curly cable. **[seen]**
- Tower with a working power button, CD tray and drive LED. **[reported]**
- Speaker with a volume knob you drag; it controls the whole site's volume. **[reported]**
- Waving gnome that brags about real works; every third click opens the one he just mentioned. **[seen]**
- Red stapler and a stack of doodled sheets you staple into pairs; each pair opens a work. **[reported]**
- Leather chair that spins and coasts. **[reported]**
- A box that catches fire the first time the PC boots ("This is fine."), and an extinguisher that puts it out. **[reported]**

## Chadows 95 (the PC)

- A real DOM desktop pinned onto the 3D monitor, usable once the camera leans in. **[seen]**
- BIOS POST, splash and startup; Shut Down dialog; "It is now safe to turn off your computer." **[reported]**
- Desktop icons you can select, drag and open; right-click menu. **[seen]** (icons present) / **[reported]** (the rest)
- Taskbar with Start button, task buttons, speaker tray and clock. **[seen]**
- Start menu with Programs, Documents, Settings, Find, Help, Run and Shut Down, plus "Chad's Works" listing every
  work by category. **[reported]**
- Windows that drag, resize, minimise, maximise and restore, with modal dialogs and keyboard shortcuts. **[reported]**
- Display Properties: wallpaper, three screen savers, colour schemes, resolution, and brightness, contrast and
  gamma sliders that change the screen. **[reported]**
- Sound mixer, Control Panel, System Properties, Close Program, Run, and a Welcome dialog with 112 real-fact tips. **[seen]** (Welcome) / **[reported]**
- A blue-screen easter egg. **[reported]**

### Files and viewers **[unverified]**

- `C:\Projects` with a folder per category and per work: README.md, INFO.txt, STACK.txt, logo.bmp and link shortcuts.
- My Documents (About Chad, Resume, storyboard, cat photo), flavour system files, and a D: CD-ROM with the film.
- Chadows Explorer: tree, icon/list/details views, rename, delete, cut/copy/paste, properties.
- Project viewer: the main presentation of a single work, with previous and next.
- Notepad, Chad Paint, image viewer, media player, Find, Recycle Bin, open and save dialogs.
- Web Wanderer: a period browser with a 1996-style home page, guestbook and favourites for works with links.

### Chad-DOS prompt **[unverified]** (496 unit tests pass)

- DOS commands against the virtual filesystem (DIR, CD, MD, COPY, MOVE, REN, DEL, TYPE, TREE, ATTRIB, FIND and more),
  history, tab completion, redirection, pipes and batch files.
- Admin favourites with fictional output (PING, IPCONFIG, TASKLIST, SHUTDOWN, FORMAT refuses).
- Unix and PowerShell aliases (ls, cat, grep, Get-ChildItem).
- Python: a small real interpreter with a REPL, plus `import chad` to query the works.
- Git: status, log, remote, clone for works with repos, and a simple local repo model.
- `pip install chode`, then Chode: a demo agent CLI that answers from the project index, with `/works`, `/find`,
  `/open`, `/order` and a `/diff` permission gate that really writes the file.
- sqlite3 over a `works` table with SELECT, WHERE, GROUP BY, ORDER BY and LIMIT.

### Games **[reported]**

- Slop Cop 3D: an original raycaster shooter with three enemy types, doors, a key, a secret room and three
  collectible works. A bot completes the level on normal difficulty.
- Kill -9: MSP Exit: a second episode on the same engine with its own level, art and enemies.
- Bugsweeper: an original mine-clearing puzzle with three sizes and best times.
- OctoTetris: Chad's own design on a truncated-square tiling. Playable; difficulty untuned.
- Calculator, with a joke unit converter. 37 unit tests pass.

## Under the hood

- No build step, no CDN; every library vendored. The whole site is 20 MB of static files.
- All 105 works come from one data file; nothing else on the machine is referenced.
- Scripts cost about 0.2 ms per frame. Draw calls are still high in the overview (about 2,200 at last measure). **[seen]**
- Headless screenshot tool, dev server, and three unit test files under `devtools/`.
