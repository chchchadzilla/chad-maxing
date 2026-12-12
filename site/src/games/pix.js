// Shared pixel plumbing for the Chadows 95 games: a 5x7 bitmap font, software blitters that write straight into a
// Uint32Array framebuffer (little-endian ABGR), a seeded PRNG, and helpers that turn canvas-2D drawings into crisp
// retro sprites/textures. Everything here is original and generated in code. No DOM is touched at import time, so
// the simulation tests under devtools/tests can import this file in Node.

export const rgb = (r, g, b) => ((0xff000000 | (b << 16) | (g << 8) | r) >>> 0);
export const hex = (s) => { const n = parseInt(s.slice(1), 16); return rgb((n >> 16) & 255, (n >> 8) & 255, n & 255); };
export const css = (c) => `rgb(${c & 255},${(c >> 8) & 255},${(c >> 16) & 255})`;

/** mulberry32: small deterministic PRNG → () => [0, 1) */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// --- 5x7 font ---------------------------------------------------------------------------------------------------
// Seven rows per glyph, five bits per row (bit 4 = left pixel).
const G = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [30, 1, 1, 14, 1, 1, 30], 4: [2, 6, 10, 18, 31, 2, 2],
  5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
  ' ': [0, 0, 0, 0, 0, 0, 0], '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8], '!': [4, 4, 4, 4, 4, 0, 4], '?': [14, 17, 1, 2, 4, 0, 4],
  ':': [0, 12, 12, 0, 12, 12, 0], ';': [0, 12, 12, 0, 12, 4, 8], '-': [0, 0, 0, 31, 0, 0, 0], '+': [0, 4, 4, 31, 4, 4, 0], '/': [1, 1, 2, 4, 8, 16, 16],
  '\\': [16, 16, 8, 4, 2, 1, 1], "'": [4, 4, 8, 0, 0, 0, 0], '"': [10, 10, 0, 0, 0, 0, 0], '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8],
  '%': [24, 25, 2, 4, 8, 19, 3], '$': [4, 15, 20, 14, 5, 30, 4], '#': [10, 10, 31, 10, 31, 10, 10], '&': [12, 18, 20, 8, 21, 18, 13],
  '*': [0, 4, 21, 14, 21, 4, 0], '=': [0, 0, 31, 0, 31, 0, 0], '<': [2, 4, 8, 16, 8, 4, 2], '>': [8, 4, 2, 1, 2, 4, 8], '_': [0, 0, 0, 0, 0, 0, 31],
  '[': [14, 8, 8, 8, 8, 8, 14], ']': [14, 2, 2, 2, 2, 2, 14], '@': [14, 17, 23, 21, 23, 16, 14], '|': [4, 4, 4, 4, 4, 4, 4], '~': [0, 0, 8, 21, 2, 0, 0],
  '^': [4, 10, 17, 0, 0, 0, 0], '•': [0, 0, 14, 14, 14, 0, 0], '▶': [16, 24, 28, 30, 28, 24, 16], '♥': [0, 10, 31, 31, 14, 4, 0],
};
const GLYPH = new Array(128).fill(null);
const EXTRA = new Map();
for (const [ch, rows] of Object.entries(G)) { const code = ch.charCodeAt(0); if (code < 128) GLYPH[code] = rows; else EXTRA.set(code, rows); }
for (let c = 97; c <= 122; c++) GLYPH[c] = GLYPH[c - 32];
const glyphOf = (code) => (code < 128 ? GLYPH[code] : EXTRA.get(code)) || GLYPH[63];

export const CHAR_W = 6, CHAR_H = 8;
export const textWidth = (s, scale = 1) => s.length * CHAR_W * scale - scale;

/** Draw text into a framebuffer. col/shadow are ABGR uint32 (shadow 0 = none). No allocations. */
export function text(fb, W, H, s, x, y, col, scale = 1, shadow = 0) {
  x |= 0; y |= 0;
  if (shadow) text(fb, W, H, s, x + scale, y + scale, shadow, scale, 0);
  for (let i = 0; i < s.length; i++) {
    const rows = glyphOf(s.charCodeAt(i)); const gx = x + i * CHAR_W * scale;
    if (gx >= W || gx + 5 * scale <= 0) continue;
    for (let r = 0; r < 7; r++) {
      const bits = rows[r]; if (!bits) continue;
      for (let b = 0; b < 5; b++) {
        if (!(bits & (16 >> b))) continue;
        const px = gx + b * scale, py = y + r * scale;
        if (scale === 1) { if (px >= 0 && px < W && py >= 0 && py < H) fb[py * W + px] = col; }
        else for (let yy = py; yy < py + scale; yy++) { if (yy < 0 || yy >= H) continue; for (let xx = px; xx < px + scale; xx++) if (xx >= 0 && xx < W) fb[yy * W + xx] = col; }
      }
    }
  }
}
export function textCenter(fb, W, H, s, cx, y, col, scale = 1, shadow = 0) { text(fb, W, H, s, cx - (textWidth(s, scale) >> 1), y, col, scale, shadow); }

/** Right-aligned non-negative integer, no string allocation. Returns the left x. */
export function num(fb, W, H, n, xRight, y, col, scale = 1, shadow = 0, minDigits = 1) {
  n = Math.max(0, n | 0); let x = xRight; let d = 0;
  do {
    x -= CHAR_W * scale; const digit = n % 10; n = (n / 10) | 0; d++;
    const rows = GLYPH[48 + digit];
    for (let pass = shadow ? 0 : 1; pass < 2; pass++) {
      const c = pass ? col : shadow, o = pass ? 0 : scale;
      for (let r = 0; r < 7; r++) { const bits = rows[r]; for (let b = 0; b < 5; b++) if (bits & (16 >> b)) rect(fb, W, H, x + b * scale + o, y + r * scale + o, scale, scale, c); }
    }
  } while (n > 0 || d < minDigits);
  return x;
}

export function rect(fb, W, H, x, y, w, h, col) {
  let x0 = x | 0, y0 = y | 0, x1 = x0 + (w | 0), y1 = y0 + (h | 0);
  if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 > W) x1 = W; if (y1 > H) y1 = H;
  for (let yy = y0; yy < y1; yy++) { const o = yy * W; for (let xx = x0; xx < x1; xx++) fb[o + xx] = col; }
}
export function frame(fb, W, H, x, y, w, h, col) { rect(fb, W, H, x, y, w, 1, col); rect(fb, W, H, x, y + h - 1, w, 1, col); rect(fb, W, H, x, y, 1, h, col); rect(fb, W, H, x + w - 1, y, 1, h, col); }
/** Darken a rectangle: k = 0..256 (256 = unchanged). */
export function dim(fb, W, H, x, y, w, h, k) {
  let x0 = x | 0, y0 = y | 0, x1 = x0 + (w | 0), y1 = y0 + (h | 0);
  if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 > W) x1 = W; if (y1 > H) y1 = H;
  for (let yy = y0; yy < y1; yy++) { const o = yy * W; for (let xx = x0; xx < x1; xx++) { const c = fb[o + xx]; fb[o + xx] = (0xff000000 | ((((c >> 16) & 255) * k >> 8) << 16) | ((((c >> 8) & 255) * k >> 8) << 8) | ((c & 255) * k >> 8)) >>> 0; } }
}
/** Blend a rectangle toward a colour: a = 0..256. */
export function tint(fb, W, H, x, y, w, h, col, a) {
  let x0 = x | 0, y0 = y | 0, x1 = x0 + (w | 0), y1 = y0 + (h | 0);
  if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 > W) x1 = W; if (y1 > H) y1 = H;
  const tr = col & 255, tg = (col >> 8) & 255, tb = (col >> 16) & 255;
  for (let yy = y0; yy < y1; yy++) {
    const o = yy * W;
    for (let xx = x0; xx < x1; xx++) { const c = fb[o + xx]; const r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255; fb[o + xx] = (0xff000000 | ((b + ((tb - b) * a >> 8)) << 16) | ((g + ((tg - g) * a >> 8)) << 8) | (r + ((tr - r) * a >> 8))) >>> 0; }
  }
}
/** Alpha-tested blit of img {px, w, h}. */
export function blit(fb, W, H, img, x, y) {
  x |= 0; y |= 0; const { px, w, h } = img;
  for (let j = 0; j < h; j++) { const yy = y + j; if (yy < 0 || yy >= H) continue; const o = yy * W, s = j * w; for (let i = 0; i < w; i++) { const c = px[s + i]; if (c >>> 24) { const xx = x + i; if (xx >= 0 && xx < W) fb[o + xx] = c; } } }
}
/** Nearest-neighbour scaled, alpha-tested blit (dw x dh on screen). */
export function blitScaled(fb, W, H, img, x, y, dw, dh) {
  x |= 0; y |= 0; dw |= 0; dh |= 0; if (dw <= 0 || dh <= 0) return; const { px, w, h } = img;
  for (let j = 0; j < dh; j++) { const yy = y + j; if (yy < 0 || yy >= H) continue; const o = yy * W, s = ((j * h / dh) | 0) * w; for (let i = 0; i < dw; i++) { const c = px[s + ((i * w / dw) | 0)]; if (c >>> 24) { const xx = x + i; if (xx >= 0 && xx < W) fb[o + xx] = c; } } }
}

/** Greedy word wrap into at most `max` chars per line. (Allocates: call when text changes, not per frame.) */
export function wrap(s, max) {
  const out = []; let line = '';
  for (const word of String(s).split(/\s+/)) {
    if (!word) continue;
    if (line && line.length + 1 + word.length > max) { out.push(line); line = word; } else line = line ? line + ' ' + word : word;
    while (line.length > max) { out.push(line.slice(0, max)); line = line.slice(max); }
  }
  if (line) out.push(line);
  return out;
}

// --- canvas → sprite helpers (browser only) -------------------------------------------------------------------
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Hard alpha, optional ordered-dither colour reduction (bits per channel), optional 1-px outline. In place. */
export function finish(px, w, h, { bits = 5, outline = null, dither = true } = {}) {
  const lv = (1 << bits) - 1;
  for (let i = 0; i < px.length; i++) {
    const c = px[i]; if ((c >>> 24) < 128) { px[i] = 0; continue; }
    let r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
    if (bits < 8) {
      const t = dither ? (BAYER[((((i / w) | 0) & 3) << 2) | ((i % w) & 3)] + 0.5) / 16 - 0.5 : 0; const q = 255 / lv;
      r = Math.max(0, Math.min(255, Math.round(Math.round(r / q + t) * q))); g = Math.max(0, Math.min(255, Math.round(Math.round(g / q + t) * q))); b = Math.max(0, Math.min(255, Math.round(Math.round(b / q + t) * q)));
    }
    px[i] = rgb(r, g, b);
  }
  if (outline != null) {
    const src = px.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (src[i] >>> 24) continue;
      if ((x > 0 && src[i - 1] >>> 24) || (x < w - 1 && src[i + 1] >>> 24) || (y > 0 && src[i - w] >>> 24) || (y < h - 1 && src[i + w] >>> 24)) px[i] = outline;
    }
  }
  return px;
}

/** Draw with canvas 2D, get back { px: Uint32Array, w, h }. opts → finish(). */
export function art(w, h, draw, opts) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  draw(g, w, h);
  const id = g.getImageData(0, 0, w, h);
  const px = new Uint32Array(id.data.buffer.slice(0));
  finish(px, w, h, opts);
  return { px, w, h };
}

/** Copy of an image with a per-pixel colour transform fn(r, g, b) → [r, g, b]. */
export function recolor(img, fn) {
  const px = new Uint32Array(img.px.length);
  for (let i = 0; i < px.length; i++) { const c = img.px[i]; if (!(c >>> 24)) continue; const o = fn(c & 255, (c >> 8) & 255, (c >> 16) & 255); px[i] = rgb(o[0] & 255, o[1] & 255, o[2] & 255); }
  return { px, w: img.w, h: img.h };
}
/** Horizontally mirrored copy. */
export function mirror(img) {
  const px = new Uint32Array(img.px.length);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) px[y * img.w + x] = img.px[y * img.w + (img.w - 1 - x)];
  return { px, w: img.w, h: img.h };
}

/** Speckle noise over a rect of a 2D context (for wall and floor textures). */
export function speckle(g, rnd, x, y, w, h, colors, n, size = 1) {
  for (let i = 0; i < n; i++) { g.fillStyle = colors[(rnd() * colors.length) | 0]; g.fillRect(x + ((rnd() * w) | 0), y + ((rnd() * h) | 0), size, size); }
}

/** Text rendered with the 5x7 font into a new image (for logos and signs baked into textures). */
export function textImage(s, col, scale = 1, shadow = 0) {
  const w = textWidth(s, scale) + scale + (shadow ? scale : 0), h = 7 * scale + (shadow ? scale : 0);
  const px = new Uint32Array(w * h);
  text(px, w, h, s, 0, 0, col, scale, shadow);
  return { px, w, h };
}
/** Paint 5x7 text onto a canvas 2D context (so textures can carry crisp lettering). */
export function canvasText(g, s, x, y, color, scale = 1) {
  g.fillStyle = color;
  for (let i = 0; i < s.length; i++) {
    const rows = glyphOf(s.charCodeAt(i));
    for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (rows[r] & (16 >> b)) g.fillRect(x + (i * CHAR_W + b) * scale, y + r * scale, scale, scale);
  }
}
