// Chadows 95 settings store + colour schemes.
//
//   os.settings.get(key, fallback)   stored value → built-in default → fallback
//   os.settings.set(key, value)      persists to localStorage 'chadows95.settings' and notifies listeners
//   os.settings.on(key, fn) → off    fn(value, key); key '*' hears everything
//   os.settings.all()                plain object copy (defaults merged in)
//
// Apps namespace their own keys under their id ('notepad.wordWrap').

export const DEFAULTS = {
  'display.wallpaper': 'chadows', 'display.wallpaperMode': 'center', 'display.pattern': 'none',
  'display.scheme': 'Chadows Standard', 'display.brightness': 100, 'display.contrast': 100, 'display.gamma': 100,
  'display.resolution': '800x600', 'display.colors': 'high', 'display.screensaver': 'pawns', 'display.screensaverWait': 3,
  'sound.volume': 80, 'sound.muted': false, 'sound.scheme': 'Chadows Default', 'sound.system': 100, 'sound.systemMuted': false,
  'desktop.iconPositions': {}, 'desktop.autoArrange': false, 'desktop.fullDrag': false,
  'taskbar.autoHide': false, 'taskbar.clock': true, 'taskbar.smallIcons': false,
  'welcome.showOnStartup': true, 'welcome.tip': 0, 'run.history': [],
};

export function createSettings(storageKey = 'chadows95.settings') {
  let data = {};
  try { const raw = JSON.parse(localStorage.getItem(storageKey) || '{}'); if (raw && typeof raw === 'object') data = raw; } catch { data = {}; }
  const subs = new Map();
  const save = () => { try { localStorage.setItem(storageKey, JSON.stringify(data)); } catch { /* private mode / full: keep working in memory */ } };
  const fire = (key, value) => {
    for (const k of [key, '*']) for (const fn of [...(subs.get(k) || [])]) { try { fn(value, key); } catch (e) { console.error('[os.settings] listener threw', e); } }
  };
  return {
    get(key, fallback) { return key in data ? data[key] : key in DEFAULTS ? DEFAULTS[key] : fallback; },
    set(key, value) {
      const prev = key in data ? data[key] : DEFAULTS[key];
      if (prev === value && typeof value !== 'object') return;
      data[key] = value; save(); fire(key, value);
    },
    reset(key) { if (key in data) { delete data[key]; save(); fire(key, DEFAULTS[key]); } },
    on(key, fn) { if (!subs.has(key)) subs.set(key, new Set()); subs.get(key).add(fn); return () => subs.get(key)?.delete(fn); },
    all() { return { ...DEFAULTS, ...data }; },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Colour schemes (Display Properties > Appearance). Keys map 1:1 to the --w95-* custom properties in win95.css.
// ---------------------------------------------------------------------------------------------------------------
const BASE = {
  face: '#c0c0c0', hi: '#ffffff', light: '#dfdfdf', shadow: '#808080', dk: '#000000', text: '#000000', gray: '#808080',
  title: '#000080', 'title-text': '#ffffff', ititle: '#808080', 'ititle-text': '#c0c0c0',
  window: '#ffffff', 'window-text': '#000000', sel: '#000080', 'sel-text': '#ffffff', desktop: '#008080',
  tip: '#ffffe1', 'tip-text': '#000000', appws: '#808080', link: '#0000ff',
};
export const SCHEMES = {
  'Chadows Standard': { ...BASE },
  'Fortuity Gold': { ...BASE, face: '#e7dcc3', hi: '#fffaf0', light: '#f3ead6', shadow: '#a39273', dk: '#33210f', text: '#2a1c10', gray: '#a39273',
    title: '#1b2a4a', 'title-text': '#f3d68a', ititle: '#a39273', 'ititle-text': '#efe6d2', window: '#fffdf6', 'window-text': '#2a1c10',
    sel: '#b07d22', 'sel-text': '#ffffff', desktop: '#1b2a4a', tip: '#fff3c4', appws: '#8a7a5c', link: '#1b2a8a' },
  'Pacific Fog': { ...BASE, face: '#b9c5cd', hi: '#f1f6f9', light: '#d5dee4', shadow: '#75848f', dk: '#18232a', text: '#0d1418', gray: '#75848f',
    title: '#35566c', 'title-text': '#ffffff', ititle: '#75848f', 'ititle-text': '#d5dee4', window: '#f6fafc', sel: '#35566c', desktop: '#47697c', appws: '#6a7a85' },
  'Pumpkin Spice': { ...BASE, face: '#e2c29c', hi: '#fff4e2', light: '#f0d9bc', shadow: '#9a7448', dk: '#3a1e08', text: '#2e1604', gray: '#9a7448',
    title: '#b4480c', 'title-text': '#fff4e2', ititle: '#9a7448', 'ititle-text': '#f0d9bc', window: '#fffaf2', 'window-text': '#2e1604',
    sel: '#b4480c', 'sel-text': '#ffffff', desktop: '#4d2a12', tip: '#ffe9b8', appws: '#7d5a34', link: '#8a2c00' },
  'Midnight Shift': { ...BASE, face: '#3b404c', hi: '#727a8e', light: '#505665', shadow: '#1e2129', dk: '#000000', text: '#e8ebf2', gray: '#8088a0',
    title: '#6a3fd0', 'title-text': '#ffffff', ititle: '#272a33', 'ititle-text': '#8a90a4', window: '#1b1e25', 'window-text': '#e8ebf2',
    sel: '#6a3fd0', 'sel-text': '#ffffff', desktop: '#111318', tip: '#2b2f3a', 'tip-text': '#e8ebf2', appws: '#14161b', link: '#9fb8ff' },
  'High Contrast Black': { ...BASE, face: '#000000', hi: '#ffffff', light: '#c0c0c0', shadow: '#808080', dk: '#ffffff', text: '#ffffff', gray: '#00ff00',
    title: '#800080', 'title-text': '#ffffff', ititle: '#008000', 'ititle-text': '#ffffff', window: '#000000', 'window-text': '#ffffff',
    sel: '#ffff00', 'sel-text': '#000000', desktop: '#000000', tip: '#000000', 'tip-text': '#ffff00', appws: '#000000', link: '#ffff00' },
  'Gas Station Nachos': { ...BASE, face: '#f6d21a', hi: '#fff9b0', light: '#ffe968', shadow: '#b47e00', dk: '#5a2d00', text: '#5a1a00', gray: '#b47e00',
    title: '#d21c00', 'title-text': '#fff9b0', ititle: '#b47e00', 'ititle-text': '#ffe968', window: '#fff9d6', 'window-text': '#3a1000',
    sel: '#d21c00', 'sel-text': '#ffffff', desktop: '#237a23', tip: '#ffffff', appws: '#8a5e00', link: '#b00000' },
};

const svg = (w, h, body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' shape-rendering='crispEdges'>${body}</svg>`)}")`;
const p = (d, fill) => `<path d='${d}' fill='${fill}'/>`;

function luminance(hex) { const n = parseInt(hex.slice(1), 16); return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }

/** Scheme-coloured glyph images used by win95.css (check marks, radios, scrollbar buttons, slider thumbs...). */
function glyphs(c) {
  const btn = (arrow) => svg(16, 16,
    p('M0 0h16v16H0z', c.face) + p('M0 0h15v1H1v14H0z', c.light) + p('M1 1h13v1H2v12H1z', c.hi) + p('M15 0h1v16H0v-1h15z', c.dk) + p('M14 1h1v14H1v-1h13z', c.shadow) + p(arrow, c.text));
  const radio = (dot) => svg(12, 12,
    p('M8 0H4v1H2v1H1v2H0v4h1v2h1V8H1V4h1V2h2V1h4v1h2V1H8V0z', c.shadow) + p('M8 1H4v1H2v2H1v4h1v1h1V8H2V4h1V3h1V2h4v1h2V2H8V1z', c.dk)
    + p('M9 3h1v1H9V3zm1 5V4h1v4h-1zm-2 2V9h1V8h1v2H8zm-4 0v1h4v-1H4zm0 0V9H2v1h2z', c.light) + p('M11 2h-1v2h1v4h-1v2H8v1H4v-1H2v1h2v1h4v-1h2v-1h1V8h1V4h-1V2z', c.hi)
    + p('M4 2h4v1h1v1h1v4H9v1H8v1H4V9H3V8H2V4h1V3h1V2z', c.window) + (dot ? p('M5 4h2v1h1v2H7v1H5V7H4V5h1z', c['window-text']) : ''));
  const thumb = (rot) => svg(rot ? 21 : 11, rot ? 11 : 21, `<g${rot ? " transform='translate(21 0) rotate(90)'" : ''}>`
    + p('M0 0v16h2v2h2v2h1v-1H3v-2H1V1h9V0z', c.hi) + p('M1 1v15h1v1h1v1h1v1h2v-1h1v-1h1v-1h1V1z', c.face)
    + p('M9 1h1v15H8v2H6v2H5v-1h2v-2h2z', c.shadow) + p('M10 0h1v16H9v2H7v2H5v1h1v-2h2v-2h2z', c.dk) + '</g>');
  return {
    'g-check': svg(13, 13, p('M10 3H9v1H8v1H7v1H6v1H5V6H4V5H3v3h1v1h1v1h1V9h1V8h1V7h1V6h1V3z', c['window-text'])),
    'g-radio': radio(false), 'g-radio-on': radio(true),
    'g-combo': svg(16, 17, p('M0 0h16v17H0z', c.face) + p('M0 0h15v1H1v15H0z', c.light) + p('M1 1h13v1H2v13H1z', c.hi) + p('M15 0h1v17H0v-1h15z', c.dk) + p('M14 1h1v15H1v-1h13z', c.shadow) + p('M4 7h7v1h-1v1H9v1H8v1H7v-1H6V9H5V8H4z', c.text)),
    'g-sb-up': btn('M7 5h1v1h1v1h1v1h1v1H4V8h1V7h1V6h1z'), 'g-sb-down': btn('M4 6h7v1h-1v1H9v1H8v1H7V9H6V8H5V7H4z'),
    'g-sb-left': btn('M8 4h1v7H8v-1H7V9H6V8H5V7h1V6h1V5h1z'), 'g-sb-right': btn('M6 4h1v1h1v1h1v1h1v1H9v1H8v1H7v1H6z'),
    'g-dither': svg(2, 2, p('M0 0h1v1H0zM1 1h1v1H1z', luminance(c.text) > 0.5 ? c.shadow : c.hi) + p('M1 0h1v1H1zM0 1h1v1H0z', c.face)),
    'g-thumb': thumb(false), 'g-thumb-v': thumb(true),
    'g-grip': svg(13, 13, p('M11 0h1v1h-1zM10 1h1v1h-1zM9 2h1v1H9zM8 3h1v1H8zM7 4h1v1H7zM6 5h1v1H6zM5 6h1v1H5zM4 7h1v1H4zM3 8h1v1H3zM2 9h1v1H2zM1 10h1v1H1zM0 11h1v1H0zM11 4h1v1h-1zM10 5h1v1h-1zM9 6h1v1H9zM8 7h1v1H8zM7 8h1v1H7zM6 9h1v1H6zM5 10h1v1H5zM4 11h1v1H4zM11 8h1v1h-1zM10 9h1v1h-1zM9 10h1v1H9zM8 11h1v1H8z', c.hi)
      + p('M12 0h1v1h-1zM11 1h2v1h-2zM10 2h2v1h-2zM9 3h2v1H9zM8 4h2v1H8zM7 5h2v1H7zM6 6h2v1H6zM5 7h2v1H5zM4 8h2v1H4zM3 9h2v1H3zM2 10h2v1H2zM1 11h2v1H1zM12 4h1v1h-1zM11 5h2v1h-2zM10 6h2v1h-2zM9 7h2v1H9zM8 8h2v1H8zM7 9h2v1H7zM6 10h2v1H6zM5 11h2v1H5zM12 8h1v1h-1zM11 9h2v1h-2zM10 10h2v1h-2zM9 11h2v1H9z', c.shadow)),
  };
}

/** Apply a scheme (by name, or a colour object) to an element — the OS root, or a preview box. */
export function applyScheme(el, nameOrColors) {
  const c = typeof nameOrColors === 'string' ? SCHEMES[nameOrColors] || SCHEMES['Chadows Standard'] : { ...BASE, ...nameOrColors };
  for (const [k, v] of Object.entries(c)) el.style.setProperty(`--w95-${k}`, v);
  el.style.setProperty('--w95-desktop-text', luminance(c.desktop) > 0.62 ? '#000000' : '#ffffff');
  for (const [k, v] of Object.entries(glyphs(c))) el.style.setProperty(`--w95-${k}`, v);
  return c;
}
