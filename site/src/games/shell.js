// Bits every Chadows 95 game window shares: the Game / Help menu bar, the About box that names the real work the
// game is built on (and opens it), the How-to-play box, and a per-game settings namespace.

/** Settings under `<ns>.<key>` in os.settings. */
export function store(os, ns) {
  return { get: (k, d) => os.settings.get(`${ns}.${k}`, d), set: (k, v) => os.settings.set(`${ns}.${k}`, v) };
}

export function findProject(ctx, id) { return ctx.byId?.[id] || (ctx.PROJECTS || []).find((p) => p.id === id) || null; }

/** One-line pitch for a work, trimmed to `max` characters on a word boundary. */
export function oneLiner(p, max = 150) {
  const s = String(p?.desc || '').trim(); if (s.length <= max) return s;
  const cut = s.slice(0, max); return cut.slice(0, Math.max(40, cut.lastIndexOf(' '))).replace(/[,;:\s]+$/, '') + '...';
}

/** About box: what the game is, which work it is themed on, and a button that opens that work. */
export function aboutBox(os, ctx, win, { title, icon, lines, projectId }) {
  const h = os.h; const p = findProject(ctx, projectId);
  const content = h('div', { class: 'gm-about' },
    lines.map((t) => h('p', { text: t })),
    p ? h('div', { class: 'gm-about-work w95-inset' },
      h('img', { class: 'w95-icon', alt: '', width: 32, height: 32, src: os.icons.project(p, 32) }),
      h('div', {}, h('b', { text: `${p.id}  ${p.name}` }), h('span', { text: oneLiner(p, 170) }), p.metrics ? h('i', { text: p.metrics }) : null)) : null);
  return os.dialog.box({ title: `About ${title}`, icon, content, width: 400, parent: win, buttons: p ? ['Open the Work', 'OK'] : ['OK'], defaultButton: p ? 1 : 0, sound: 'ding' })
    .then((r) => { if (r === 'Open the Work' && p) os.openProject(p.id); });
}

/** How to play: a plain Win95 help box with a list of lines ([key, what] pairs render as a two-column table). */
export function helpBox(os, win, title, rows, intro) {
  const h = os.h;
  const content = h('div', { class: 'gm-help' }, intro ? h('p', { text: intro }) : null,
    h('table', {}, rows.map((r) => (Array.isArray(r) ? h('tr', {}, h('th', { text: r[0] }), h('td', { text: r[1] })) : h('tr', {}, h('td', { colspan: '2', class: 'gm-help-note', text: r }))))));
  return os.dialog.box({ title: `${title} - How to Play`, content, width: 420, parent: win, buttons: ['OK'], sound: 'ding' });
}

/**
 * Standard menu bar. opts: { onNew, onPause, paused: () => bool, canPause: () => bool, options: () => items,
 * extraGame: () => items (placed after Pause), onHelp, onAbout, exitLabel }
 */
export function gameMenubar(win, o) {
  return [
    { label: '&Game', items: () => [
      { label: '&New', shortcut: 'F2', action: () => o.onNew() },
      { label: o.paused?.() ? '&Resume' : '&Pause', shortcut: o.pauseKey || 'P', disabled: o.canPause ? !o.canPause() : false, action: () => o.onPause() },
      ...(o.extraGame ? [{ separator: true }, ...o.extraGame()] : []),
      { separator: true },
      { label: '&Options', items: () => o.options() },
      { separator: true },
      { label: 'E&xit', shortcut: 'Alt+F4', action: () => win().close() },
    ] },
    { label: '&Help', items: () => [
      { label: '&How to Play', shortcut: 'F1', action: () => o.onHelp() },
      { separator: true },
      { label: `&About ${o.name}...`, action: () => o.onAbout() },
    ] },
  ];
}

/** mm:ss for a number of seconds. */
export function clock(sec) { sec = Math.max(0, Math.round(sec)); return `${(sec / 60) | 0}:${String(sec % 60).padStart(2, '0')}`; }
