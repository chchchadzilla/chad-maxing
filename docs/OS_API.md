# Chadows 95 — OS contract

Chadows 95 is a real DOM desktop (not a canvas fake) that is perspective-pinned onto the CRT in the 3D room and
becomes fully interactive when the visitor leans in. It must *feel* like Windows 95 — window chrome, 3D bevels,
drag/resize/minimize/maximize, Start menu, taskbar, system sounds, boot and shutdown — while being original work
(no Microsoft logos, icons, sounds, wallpapers, or product names; it is "Chadows 95", by "Chadsoft").

**Purpose:** every path through the OS should eventually drop the visitor onto Chad's works. Programs, folders,
help tips, the shell, the games — all of them corral toward `C:\Projects` and the 105 entries in
`site/data/projects.js`. If a feature can reference a real project, it should.

## Files and owners

| Owner | Files |
|---|---|
| lead (read-only for you) | `site/src/os/fs.js` (virtual filesystem — read its header) |
| **os-core** | `site/src/os/kernel.js`, `wm.js`, `shell-ui.js` (desktop, taskbar, Start menu), `dialogs.js`, `icons.js`, `settings.js`, `sounds.js`, `site/styles/win95.css`, `site/src/os/apps/{display,sound,controlpanel,about,welcome,taskman,run}.js`, `site/dev/os.html` |
| **os-files** | `site/src/os/projectfs.js` (builds the C: drive), `site/src/os/apps/{explorer,notepad,project,paint,browser,media,imageview,find,recycle}.js`, `site/src/os/filedialogs.js`, `site/styles/os-apps.css` |
| **os-shell** | `site/src/os/apps/terminal.js`, `site/src/os/shell/*.js`, `site/styles/os-terminal.css` |
| **os-games** | `site/src/os/apps/{games,calc}.js`, `site/src/games/*.js`, `site/styles/os-games.css` |

The kernel loads app modules from a fixed list (below) with dynamic `import()`; a missing module is skipped with a
`console.info`, never an error. So the OS always boots, whatever subset exists.

```js
// kernel.js — order matters only for Start-menu ordering
const APP_MODULES = ['explorer', 'notepad', 'project', 'paint', 'browser', 'media', 'imageview', 'find', 'recycle',
  'terminal', 'games', 'calc', 'display', 'sound', 'controlpanel', 'about', 'welcome', 'taskman', 'run'];
// each: site/src/os/apps/<name>.js  →  export default function install(os, ctx) { os.registerApp({...}) ... }
// also loaded if present (before apps): ./projectfs.js → export function populate(os, ctx)
//                                       ./filedialogs.js → export function install(os, ctx)
```

App CSS: each owner's stylesheet is loaded by the kernel if it exists (`win95.css` is linked from `index.html`;
the kernel appends `<link>`s for `os-apps.css`, `os-terminal.css`, `os-games.css`). **Every selector must be
scoped under `.os-root`** and every class prefixed `w95-` or `os-` or your app id (`np-`, `term-`, `ex-`…), so
nothing leaks into the HUD.

## Entry point

```js
// site/src/os/kernel.js
export async function mount(ctx) → os      // builds DOM, loads apps, restores fs journal; does NOT power on
```

`ctx` is the site context (`bus`, `state`, `audio`, `ui`, `DB`, `PROJECTS`, `CATEGORIES`, `byId`, `scroll`, `gsap`…).
In the standalone dev page (`site/dev/os.html`) `ctx.engine`, `ctx.room`, `ctx.scroll` may be absent — guard them.

```js
os = {
  root,                       // HTMLElement.os-root — fixed logical size, appended by main.js
  width, height,              // logical px (default 800×600; Display Properties can switch 640×480 / 800×600 / 1024×768)
  state,                      // 'off' | 'post' | 'splash' | 'desktop' | 'shuttingdown' | 'safe'
  power(on, { fast } = {}),   // on: boot (POST → splash → desktop + startup sound). fast: skip animation. off: hard power-off
  shutdown(), restart(),      // graceful: closes windows, "It's now safe to turn off your computer", then off / reboot
  wm, fs, settings, sound, dialog, icons, menu, clipboard,
  registerApp(def), apps,     // Map id → def
  launch(id, args), open(path), run(cmdline),
  on(evt, fn) → off, emit(evt, …),     // 'state', 'boot', 'desktop', 'shutdown', 'app:launch', 'resolution'
  h(tag, attrs, ...kids),     // DOM helper (same as ctx.ui.h): attrs.class/style/text/html/on<event>
}
window.__os = os;
```

Bus coupling with the 3D room (kernel owns these):
- emits `os:state` (state) on every change and keeps `ctx.state.pcOn` in sync (true for post/splash/desktop/shuttingdown).
- listens `pc:power-button` (the tower's button): off/safe → `power(true)`; desktop → `shutdown()`; mid-boot → ignore.
- listens `os:open-project` (id): boot if needed, then `os.launch('project', { id })` once on the desktop.
- listens `os:active` (bool): when false, drop keyboard focus, close open menus.
- `sound.volume` ⇄ `ctx.audio.setVolume()` and the bus `volume` event, both directions.
- emits `os:resolution` (w, h) when the logical resolution changes (main.js re-pins the DOM).

Keyboard: while `document.body.classList.contains('os-active')` the kernel owns the keyboard — it must
`preventDefault()` page-scrolling keys (Space, arrows, PageUp/Down, Home/End) unless the event target is an
editable element, and route keys to the active window (`win.on('key', fn)`). Alt+F4 closes the active window,
Ctrl+Esc / the Meta key opens Start, Alt+Tab cycles windows (best effort), Ctrl+Alt+Del opens Close Program.
Outside `os-active` it must ignore all keys.

DOM structure (stable class names; apps rely on them):

```
.os-root
  .os-screen            ← display filters (brightness / contrast / gamma) apply here
    .os-desktop         wallpaper + icons
    .os-windows         window layer
    .os-taskbar
    .os-menus           popup menus, Start menu
    .os-fullscreen      boot / shutdown screens, screensaver, BSOD (covers everything)
  .os-crt               scanlines, vignette, glass glare (pointer-events: none)
```

## Window manager — `os.wm`

```js
const win = os.wm.create({
  title: 'Untitled - Notepad', icon: 'notepad', appId: 'notepad',
  width: 480, height: 340, x, y,            // x/y optional → cascades
  minWidth: 160, minHeight: 100,
  resizable: true, maximizable: true, minimizable: true, closable: true,
  modal: false, parent: otherWin,           // modal dialogs block their parent and stay above it
  taskbar: true,                            // false for dialogs / tool windows
  content: HTMLElement | string,            // placed in win.body
  menubar: [ { label: '&File', items: [ { label: '&New', shortcut: 'Ctrl+N', action() {} }, { separator: true },
               { label: 'E&xit', action: () => win.close() } ] } ],   // items also support: disabled, checked, items (submenu)
  statusbar: 'Ready' | ['cell 1', 'cell 2'] | false,
  className: 'np-window',
  onClose() { return true },                // return false (or a Promise resolving false) to veto
});
win.el  win.body  win.id  win.appId
win.setTitle(s)  win.setIcon(name)  win.setStatus(textOrArray)  win.setMenubar(def)
win.focus()  win.close({ force })  win.minimize()  win.maximize()  win.restore()  win.center()
win.move(x, y)  win.resize(w, h)  win.state  // 'normal' | 'maximized' | 'minimized'
win.active   // boolean
win.on('focus' | 'blur' | 'resize' | 'close' | 'key', fn) → off     // 'resize' → (w, h) of win.body; 'key' → KeyboardEvent while active
os.wm.windows  // array, z-order bottom → top     os.wm.active     os.wm.closeAll()     os.wm.byApp(appId)
```

Behaviour that must be right: title-bar drag (with the classic outline or live move), 8-direction resize with
min sizes, double-click title bar to maximize/restore, minimize-to-taskbar animation, click-to-focus raising
z-order, inactive title bar colour, taskbar button per window (pressed = active; click toggles minimize), windows
clamped so the title bar can't be lost off-screen, maximized windows fill the work area above the taskbar,
menubar keyboard mnemonics (Alt+letter best effort) and hover-to-switch between open top-level menus.
`win.body` is `position: relative; overflow: hidden; flex: 1` — apps fill it (`height: 100%`).

`os.menu.popup(items, x, y, { onClose })` shows a context menu at logical coordinates (same item shape as
menubar items). Use `os.menu.fromEvent(e, items)` for right-click handlers (it converts the pointer position —
remember the OS is CSS-transformed; never use `e.clientX` as a logical coordinate, use
`os.toLocal(e) → { x, y }`).

## Dialogs — `os.dialog`

```js
await os.dialog.alert({ title, text, icon: 'info' | 'warning' | 'error' | 'question', parent })
await os.dialog.confirm({ title, text, icon, buttons: ['Yes', 'No', 'Cancel'], parent }) → label clicked | null
await os.dialog.prompt({ title, text, value, parent }) → string | null
// added by os-files (filedialogs.js):
await os.dialog.openFile({ title, dir, filters: [{ name: 'Text Documents', ext: ['txt'] }], parent }) → path | null
await os.dialog.saveFile({ title, dir, name, filters, parent }) → path | null
```

## Apps

```js
os.registerApp({
  id: 'notepad', name: 'Notepad', icon: 'notepad',
  exe: 'NOTEPAD.EXE',                    // runnable from Run… and the shell (case-insensitive, extension optional)
  startMenu: 'Programs/Accessories',     // Start-menu folder path; omit to hide. 'Programs' = top of Programs.
  desktop: { label: 'Notepad', order: 50 } | false,
  fileTypes: ['txt', 'ini', 'log', 'bat'],   // default handler for these extensions
  single: false,                         // true → focus the existing window instead of opening another
  launch(args) { … return win; },        // args: { path?, argv?: string[], ...custom }
});
os.launch(id, args) → win | null
os.open(path)        // dir → explorer; file → handler by meta.app, then extension; .url → browser (meta.href); unknown → notepad
os.run(cmdline)      // 'notepad C:\\AUTOEXEC.BAT', 'explorer C:\\Projects', 'cmd', a path, or a URL → true if something ran
```

Well-known app ids other modules may call (guard with `os.apps.has(id)`):
`explorer` `{ path }` · `notepad` `{ path }` · `project` `{ id }` (the project viewer — THE way a single work is
presented) · `browser` `{ url }` · `media` `{ path }` · `imageview` `{ path }` · `terminal` `{ cwd, command }` ·
`display` · `sound` · `run` · `about` · `welcome` · `find` · `paint` `{ path }` · `calc` · games by their own ids.

## Icons — `os.icons` (os-core)

Original pixel art, generated in code (SVG or canvas → data URL), in the 16-colour Win95 spirit with a 1-px dark
outline. Sizes 16 and 32.

```js
os.icons.url(name, size = 32) → data URL        os.icons.img(name, size = 32) → <img class="w95-icon">
os.icons.register(name, drawFn(ctx2d, size))     // apps may add their own
os.icons.forEntry(fsEntry) → name               // by type/extension/meta.icon
os.icons.project(project, size) → data URL      // per-work "logo": category-coloured tile with the work's initials
```

Names that must exist: `computer folder folder-open drive-hd drive-floppy drive-cd file file-text file-md
file-image file-exe file-bat file-url file-video file-audio file-ini notepad terminal explorer recycle-empty
recycle-full settings display sound run find help shutdown programs documents paint browser media calc network
briefcase project chode python git info warning error question tuity game-fps game-mines game-blocks`.
Unknown names fall back to `file`.

## Settings — `os.settings` (persisted to localStorage `chadows95.settings`)

`get(key, fallback)`, `set(key, value)`, `on(key, fn) → off`, `all()`. Keys: `display.wallpaper`,
`display.wallpaperMode` (`tile|center|stretch`), `display.scheme`, `display.brightness` / `display.contrast` /
`display.gamma` (numbers, 100 = neutral), `display.resolution` (`'800x600'`), `display.screensaver`,
`display.screensaverWait` (minutes), `sound.volume` (0–100), `sound.muted`, `sound.scheme`, `desktop.iconPositions`,
`welcome.showOnStartup`, plus anything an app namespaces under its own id (`notepad.wordWrap`).

Display Properties (os-core) must really work: Background (wallpaper list incl. `assets/img/fortuity-office.jpg`,
patterns, none), Screen Saver (original savers with live preview + wait time), Appearance (colour schemes incl.
at least "Chadows Standard", a high-contrast one, and a silly one), Settings (resolution slider that actually
re-flows the desktop; **brightness, contrast and gamma sliders** that visibly change the picture).

## Sounds — `os.sound`

`os.sound.play(name)` — original synthesized sounds through `ctx.audio`:
`startup shutdown ding chord error question notify click menu minimize maximize restore recycle tada`.
The tray speaker icon opens a volume slider + mute; double-click opens the Sound app (mixer). All of it drives
`ctx.audio` (so the 3D desk speaker and the HUD mute stay in sync).

## Standard control classes (`win95.css`, os-core) — use these, don't restyle them

`w95-btn` (also `.default`, `:disabled`) · `w95-input` (text field) · `w95-textarea` · `w95-select` ·
`w95-check` / `w95-radio` (label wrapping an input) · `w95-inset` (sunken panel) · `w95-outset` (raised panel) ·
`w95-group` (fieldset with legend) · `w95-list` (listbox; rows `.w95-row`, selected `.sel`) · `w95-tabs`
(`.w95-tab` buttons + `.w95-tabpage`) · `w95-slider` (input[type=range]) · `w95-progress` (child `<i>` width) ·
`w95-toolbar` (`.w95-tool` buttons, `.w95-sep`) · `w95-statusbar` · `w95-tree` · `w95-scroll` (any scrollable
box gets Win95 scrollbars) · `w95-icon` · `w95-link` · `w95-hsplit`. Fonts: UI = the vendored
`ms_sans_serif.woff2` from `site/vendor/98css/` (MIT; you may adapt rules from `vendor/98css/98.css` with
attribution in a comment), fixed-width = `"VT323"`/`"Courier New"`.

## Filesystem layout (os-files builds it in `projectfs.js`; everyone may rely on it)

```
C:\
  AUTOEXEC.BAT  CONFIG.SYS  README FIRST.txt
  Chadows\            (system: Desktop\, Start Menu\, Media\, Wallpaper\, system.ini, win.ini … flavour files)
  My Documents\       (Résumé.txt, About Chad.txt, Storyboard\panel1.jpg…, visitor's own files)
  Program Files\      (one folder per installed app; Chode\, Python\, Git\ appear here)
  Projects\           README.txt, INDEX.txt (all 105), then one folder per category (long names), then one
                      folder per work: README.md, INFO.txt, logo.bmp, STACK.txt, one "<label>.url" per link
  Recycled\
A:\  (floppy, "not ready" until the visitor inserts the disk on the desk — optional)
D:\  (CD-ROM: "CHAD_95" — the Tuity film, wallpapers, a few easter eggs)
```

Every generated project file carries `meta.projectId`. `fs.stat(path).meta.projectId` is how any app knows it is
looking at a work (and can offer "Properties → open the project viewer").

## Standalone dev page

`http://127.0.0.1:4319/dev/os.html` mounts the OS without the 3D room, scaled to fit, powers on immediately
(`?slow` plays the real boot), and marks the body `os-active`. Query: `?run=<cmdline>` runs a command after boot
(e.g. `?run=notepad`, `?run=explorer C:\Projects`), `?res=1024x768`. Test with:

```
node devtools/shot.mjs --url "http://127.0.0.1:4319/dev/os.html?run=cmd" --out devtools/shots/os-term.png --wait 2500 --type "dir" --key Enter
node devtools/shot.mjs --url "http://127.0.0.1:4319/dev/os.html" --out devtools/shots/os-x.png --eval "__os.launch('display')" --after 800
```

`--click x,y` uses viewport pixels; the OS is scaled on the dev page, so compute targets with
`--eval "(()=>{const r=document.querySelector('.os-root .w95-start').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()"`
or drive things with `--eval` + `element.click()` / `dispatchEvent`.
