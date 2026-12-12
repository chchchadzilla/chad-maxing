// FortuiTV drawing kit: palette, cached font strings, tracked text, rounded rects, hint bars, vector tile icons.
// Everything here draws into the 1280x720 launcher canvas. Measuring and wrapping happen at layout time only,
// never inside a per-frame draw, so the hot path creates no garbage.
export const W = 1280, H = 720;

export const C = {
  black: '#05070d', ink: '#070c1a', navy: '#0b1630', navy2: '#14254a', navy3: '#22386a',
  gold: '#d8b25a', goldHi: '#f7dfa0', goldDk: '#8f6d2c', brass: '#b8924a',
  cream: '#f6eedc', creamDim: 'rgba(246,238,220,0.68)', creamFaint: 'rgba(246,238,220,0.34)',
  red: '#e0563b', green: '#7fd49a',
};

export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
export const easeOutBack = (t, s = 1.70158) => { t = clamp(t) - 1; return t * t * ((s + 1) * t + s) + 1; };
export const easeOutElastic = (t) => { t = clamp(t); return t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1; };

// --- fonts ---------------------------------------------------------------------
const fontCache = new Map();
/** Cached canvas font string. fam: 'Archivo' (labels) or 'Cormorant' (wordmark, italics; weights 500/600, italic 500). */
export function font(weight, size, fam = 'Archivo', italic = false) {
  const key = (italic ? 1 : 0) + weight * 2 + size * 2000 + (fam === 'Archivo' ? 0 : 1e7);
  let s = fontCache.get(key);
  if (!s) {
    s = `${italic ? 'italic ' : ''}${weight} ${size}px "${fam}", ${fam === 'Archivo' ? '"Segoe UI", Arial, sans-serif' : 'Georgia, "Times New Roman", serif'}`;
    fontCache.set(key, s);
  }
  return s;
}
export const serif = (size, weight = 600) => font(weight, size, 'Cormorant');
export const italic = (size) => font(500, size, 'Cormorant', true);

const HAS_LS = typeof CanvasRenderingContext2D !== 'undefined' && 'letterSpacing' in CanvasRenderingContext2D.prototype;
const pxCache = new Map();
const px = (n) => { let s = pxCache.get(n); if (!s) { s = `${n}px`; pxCache.set(n, s); } return s; };

/** fillText with letter spacing. Compensates the trailing gap so centred / right-aligned caps sit optically true. */
export function tracked(g, str, x, y, sp = 0, align = 'left', maxW) {
  g.textAlign = align;
  if (!sp) { if (maxW) g.fillText(str, x, y, maxW); else g.fillText(str, x, y); return; }
  if (HAS_LS) {
    g.letterSpacing = px(sp);
    const ox = align === 'center' ? sp / 2 : align === 'right' ? sp : 0;
    if (maxW) g.fillText(str, x + ox, y, maxW); else g.fillText(str, x + ox, y);
    g.letterSpacing = '0px';
    return;
  }
  // fallback: place glyphs one at a time
  let w = 0;
  for (let i = 0; i < str.length; i++) w += g.measureText(str[i]).width + (i < str.length - 1 ? sp : 0);
  let cx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  g.textAlign = 'left';
  for (let i = 0; i < str.length; i++) { g.fillText(str[i], cx, y); cx += g.measureText(str[i]).width + sp; }
}

/** Width of a tracked string (layout time only). */
export function trackedWidth(g, str, sp = 0) {
  return g.measureText(str).width + sp * Math.max(0, str.length - 1);
}

/** Word wrap into `out` (layout time only). g.font must be set. */
export function wrap(g, text, maxW, out = []) {
  out.length = 0;
  let line = '';
  for (const w of String(text).split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (line && g.measureText(t).width > maxW) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

/** Trim with an ellipsis so the string fits (layout time only). */
export function fit(g, text, maxW, sp = 0) {
  if (trackedWidth(g, text, sp) <= maxW) return text;
  let s = text;
  while (s.length > 1 && trackedWidth(g, `${s}…`, sp) > maxW) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

// --- shapes ----------------------------------------------------------------------
const HAS_RR = typeof CanvasRenderingContext2D !== 'undefined' && 'roundRect' in CanvasRenderingContext2D.prototype;
/** Begin a rounded-rect path. */
export function rr(g, x, y, w, h, r) {
  g.beginPath();
  if (HAS_RR) { g.roundRect(x, y, w, h, r); return; }
  r = Math.min(r, w / 2, h / 2);
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/** Art-deco frame: thin double rule with stepped corners. */
export function decoFrame(g, x, y, w, h, col = C.gold, a = 1) {
  const s = 14;
  g.save();
  g.globalAlpha *= a; g.strokeStyle = col; g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + s, y); g.lineTo(x + w - s, y); g.lineTo(x + w - s, y + s); g.lineTo(x + w, y + s);
  g.lineTo(x + w, y + h - s); g.lineTo(x + w - s, y + h - s); g.lineTo(x + w - s, y + h); g.lineTo(x + s, y + h);
  g.lineTo(x + s, y + h - s); g.lineTo(x, y + h - s); g.lineTo(x, y + s); g.lineTo(x + s, y + s); g.closePath();
  g.stroke();
  g.globalAlpha *= 0.45; g.lineWidth = 1;
  g.strokeRect(x + 7, y + 7, w - 14, h - 14);
  g.restore();
}

export function loadImg(url) {
  const im = new Image();
  im.decoding = 'async';
  im.src = url;
  return im;
}
export const ready = (im) => !!im && im.complete && im.naturalWidth > 0;

/** Full-bleed background image with a navy scrim. Falls back to the scrim colour until the image decodes. */
export function backdrop(g, im, scrim = 0, tint = C.ink) {
  if (ready(im)) g.drawImage(im, 0, 0, W, H);
  else { g.fillStyle = C.navy; g.fillRect(0, 0, W, H); }
  if (scrim > 0) { g.globalAlpha = scrim; g.fillStyle = tint; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
}

// --- the FORTUITY | TV mark --------------------------------------------------------
/** Wordmark in a thin frame with a gold TV tab. (x, y) is the top-left; h is the frame height. Returns total width. */
export function wordmark(g, x, y, h = 60, col = C.cream, tab = C.gold) {
  const fs = Math.round(h * 0.47), sp = Math.round(h * 0.2);
  const wText = Math.round(h * 4.25), wTab = Math.round(h * 1.02);
  g.lineWidth = Math.max(1.5, h / 34);
  g.strokeStyle = col;
  g.strokeRect(x, y, wText + wTab, h);
  g.fillStyle = tab; g.fillRect(x + wText, y, wTab, h);
  g.textBaseline = 'middle';
  g.fillStyle = col; g.font = font(500, fs);
  tracked(g, 'FORTUITY', x + wText / 2, y + h / 2 + 1, sp, 'center');
  g.fillStyle = C.navy; g.font = font(700, fs);
  tracked(g, 'TV', x + wText + wTab / 2, y + h / 2 + 1, Math.round(sp * 0.45), 'center');
  g.textBaseline = 'alphabetic';
  return wText + wTab;
}

// --- hint bar ----------------------------------------------------------------------
// items: [{ k: ['U','D'] | ['OK'] ..., t: 'browse' }]. Arrow keys are drawn as triangles so no font needs the glyphs.
// A cap written '=L' is the literal letter (the keyboard key), not the left arrow.
const ARROWS = { L: Math.PI, R: 0, U: -Math.PI / 2, D: Math.PI / 2 };
export function arrow(g, cx, cy, r, dir) {
  const a = ARROWS[dir];
  g.beginPath();
  g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  g.lineTo(cx + Math.cos(a + 2.25) * r, cy + Math.sin(a + 2.25) * r);
  g.lineTo(cx + Math.cos(a - 2.25) * r, cy + Math.sin(a - 2.25) * r);
  g.closePath(); g.fill();
}

/** Precompute a hint bar. Returns { draw(g, alpha), hit(x, y) -> key | null }. align: 'left' (x = left edge) or 'center'. */
export function makeHints(g, items, { x = 48, y = H - 40, align = 'left' } = {}) {
  const CAP_H = 32, PAD = 11, GAP = 26;
  const parts = [];
  let cx = 0;
  for (const it of items) {
    for (const k of it.k) {
      g.font = font(700, 18);
      const lit = k[0] === '=', cap = lit ? k.slice(1) : k, isArrow = !lit && k in ARROWS;
      const w = isArrow ? CAP_H : Math.max(CAP_H, Math.ceil(trackedWidth(g, cap, 2)) + PAD * 2);
      parts.push({ cap, arrow: isArrow, x: cx, w, key: it.key || null });
      cx += w + 6;
    }
    cx += 4;
    g.font = italic(27);
    const tw = Math.ceil(g.measureText(it.t).width);
    parts.push({ text: it.t, x: cx, w: tw, key: it.key || null });
    cx += tw + GAP;
  }
  const total = cx - GAP;
  const x0 = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  for (const p of parts) p.x += x0;
  return {
    width: total,
    draw(gg, alpha = 1) {
      gg.save();
      gg.globalAlpha *= alpha;
      gg.textBaseline = 'middle';
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (p.cap) {
          rr(gg, p.x, y - CAP_H / 2, p.w, CAP_H, 8);
          gg.fillStyle = 'rgba(7,12,26,0.72)'; gg.fill();
          gg.strokeStyle = C.gold; gg.lineWidth = 1.5; gg.stroke();
          gg.fillStyle = C.goldHi;
          if (p.arrow) arrow(gg, p.x + p.w / 2, y, 8, p.cap);
          else { gg.font = font(700, 18); tracked(gg, p.cap, p.x + p.w / 2, y + 1, 2, 'center'); }
        } else {
          gg.font = italic(27); gg.fillStyle = C.creamDim; gg.textAlign = 'left';
          gg.fillText(p.text, p.x, y);
        }
      }
      gg.restore();
    },
    hit(px_, py_) {
      if (py_ < y - 24 || py_ > y + 24) return null;
      for (const p of parts) if (p.key && px_ >= p.x - 6 && px_ <= p.x + p.w + 6) return p.key;
      return null;
    },
  };
}

// --- dock icons (line art, drawn around 0,0 at ~44px) -------------------------------
export const ICON = {
  cast(g) {
    g.beginPath();
    g.moveTo(-22, -4); g.lineTo(-22, -15); g.lineTo(22, -15); g.lineTo(22, 15); g.lineTo(-2, 15);
    g.stroke();
    for (let i = 1; i <= 3; i++) { g.beginPath(); g.arc(-22, 15, i * 6.2 - 1, -Math.PI / 2, 0); g.stroke(); }
    g.beginPath(); g.arc(-21, 14, 2, 0, TAU); g.fill();
  },
  hdmi(g) {
    g.beginPath();
    g.moveTo(-20, -9); g.lineTo(20, -9); g.lineTo(20, 2); g.lineTo(13, 10); g.lineTo(-13, 10); g.lineTo(-20, 2); g.closePath();
    g.stroke();
    g.beginPath(); g.moveTo(-11, -1); g.lineTo(11, -1); g.stroke();
  },
  mirror(g) {
    rr(g, -20, -15, 28, 21, 3); g.stroke();
    g.beginPath(); g.moveTo(-10, 11); g.lineTo(-10, 6); g.moveTo(-15, 11); g.lineTo(-3, 11); g.stroke();
    const keep = g.fillStyle; g.fillStyle = '#0a1226'; rr(g, 2, -7, 21, 27, 5); g.fill(); g.fillStyle = keep;
    rr(g, 5, -4, 15, 21, 3); g.stroke();
    g.beginPath(); g.arc(12.5, 12.5, 1.4, 0, TAU); g.fill();
  },
  film(g) { pawn(g, 0, 2, 1); },
  apps(g) {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { rr(g, -17 + c * 13, -17 + r * 13, 8, 8, 2); g.fill(); }
  },
  settings(g) {
    g.beginPath(); g.arc(0, 0, 7, 0, TAU); g.stroke();
    g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; g.moveTo(Math.cos(a) * 12, Math.sin(a) * 12); g.lineTo(Math.cos(a) * 18, Math.sin(a) * 18); }
    g.stroke();
  },
};

/** Tuity, the golden pawn, as a filled silhouette. (cx, cy) is the centre; s = 1 is about 40px tall. */
export function pawn(g, cx, cy, s = 1) {
  g.save();
  g.translate(cx, cy); g.scale(s, s);
  g.beginPath(); g.arc(0, -12, 7.2, 0, TAU); g.fill();
  g.beginPath(); g.ellipse(0, -4.6, 8.4, 2.3, 0, 0, TAU); g.fill();
  g.beginPath();
  g.moveTo(-4.6, -4); g.quadraticCurveTo(-4, 6, -10.5, 12.5); g.lineTo(10.5, 12.5); g.quadraticCurveTo(4, 6, 4.6, -4); g.closePath(); g.fill();
  rr(g, -13, 12, 26, 6.5, 3); g.fill();
  g.restore();
}

/** Speaker glyph for the volume OSD. */
export function speaker(g, cx, cy, muted) {
  g.beginPath();
  g.moveTo(cx - 14, cy - 5); g.lineTo(cx - 7, cy - 5); g.lineTo(cx + 1, cy - 12); g.lineTo(cx + 1, cy + 12); g.lineTo(cx - 7, cy + 5); g.lineTo(cx - 14, cy + 5); g.closePath(); g.fill();
  g.lineWidth = 2.5; g.lineCap = 'round';
  if (muted) {
    g.beginPath(); g.moveTo(cx + 7, cy - 6); g.lineTo(cx + 18, cy + 6); g.moveTo(cx + 18, cy - 6); g.lineTo(cx + 7, cy + 6); g.stroke();
  } else {
    g.beginPath(); g.arc(cx + 2, cy, 8, -0.9, 0.9); g.stroke();
    g.beginPath(); g.arc(cx + 2, cy, 14, -0.9, 0.9); g.stroke();
  }
  g.lineCap = 'butt';
}

/** Hex colour -> lightened / darkened hex (layout time only). */
export function tone(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
  const t = amt >= 0 ? 255 : 0, a = Math.abs(amt);
  r = Math.round(r + (t - r) * a); gg = Math.round(gg + (t - gg) * a); b = Math.round(b + (t - b) * a);
  return `#${((1 << 24) | (r << 16) | (gg << 8) | b).toString(16).slice(1)}`;
}
export function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
