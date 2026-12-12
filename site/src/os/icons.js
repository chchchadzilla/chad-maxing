// Chadows 95 icons — original pixel art, generated in code. No image files, no borrowed artwork.
//
//   os.icons.url(name, size = 32) -> data URL          os.icons.img(name, size = 32) -> <img class="w95-icon">
//   os.icons.register(name, drawFn(ctx2d, size))       apps add their own (plain canvas 2D drawing, size×size px)
//   os.icons.forEntry(fsEntry) -> name                 by meta.icon / type / extension
//   os.icons.project(project, size) -> data URL        category-coloured tile with the work's initials
//   os.icons.has(name)   os.icons.names()
//
// Built-in icons are drawn with a tiny software rasteriser (`Pix`) instead of canvas paths: shapes are described
// once on a 32-unit grid and rasterised without anti-aliasing at 16 or 32 px, then a 1-px dark outline is traced
// around the silhouette. That keeps both sizes crisp and in the 16-colour spirit.
//
// Also exported for the shell: drawPawn() (the big vector pawn used on the splash/wallpaper), splashArt(),
// logoArt(), wallpaperArt(), monitorArt().

const K = '#000000', W = '#ffffff', G1 = '#c0c0c0', G2 = '#808080', G3 = '#dfdfdf', NAVY = '#000080', BLUE = '#0000ff', TEAL = '#008080',
  CYAN = '#00ffff', GRN = '#008000', LIME = '#00ff00', OLV = '#808000', YEL = '#ffff00', MAR = '#800000', RED = '#ff0000',
  PUR = '#800080', MAG = '#ff00ff', GOLD = '#e8b830', GOLDL = '#fff2a8', GOLDD = '#a8760c', CREAM = '#fffbf0', SKY = '#a6caf0',
  FOLD = '#f6d466', FOLDL = '#fff3b4', FOLDD = '#b88c2a', BRN = '#804000', WOOD = '#d8a860';

const rgbCache = new Map();
function rgb(hex) {
  let c = rgbCache.get(hex);
  if (!c) { const n = parseInt(hex.slice(1), 16); c = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; rgbCache.set(hex, c); }
  return c;
}

class Pix {
  constructor(size) { this.s = size; this.k = size / 32; this.big = size >= 32; this.d = new Uint8ClampedArray(size * size * 4); }
  r(v) { return Math.round(v * this.k); }
  set(px, py, col) {
    if (px < 0 || py < 0 || px >= this.s || py >= this.s) return;
    const i = (py * this.s + px) * 4;
    if (col == null) { this.d[i + 3] = 0; return; }
    const c = rgb(col); this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = 255;
  }
  /** one unit-grid pixel (2×2 units = 1 px at 16) */
  px(x, y, col) { this.set(Math.floor(x * this.k), Math.floor(y * this.k), col); return this; }
  rect(x, y, w, h, col) {
    const x0 = this.r(x), y0 = this.r(y), x1 = Math.max(this.r(x + w), x0 + (w > 0 ? 1 : 0)), y1 = Math.max(this.r(y + h), y0 + (h > 0 ? 1 : 0));
    for (let py = y0; py < y1; py++) for (let qx = x0; qx < x1; qx++) this.set(qx, py, col);
    return this;
  }
  line(x1, y1, x2, y2, col) {
    let ax = Math.floor(x1 * this.k), ay = Math.floor(y1 * this.k); const bx = Math.floor(x2 * this.k), by = Math.floor(y2 * this.k);
    const dx = Math.abs(bx - ax), dy = -Math.abs(by - ay), sx = ax < bx ? 1 : -1, sy = ay < by ? 1 : -1; let err = dx + dy;
    for (;;) { this.set(ax, ay, col); if (ax === bx && ay === by) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; ax += sx; } if (e2 <= dx) { err += dx; ay += sy; } }
    return this;
  }
  path(pts, col, closed = false) {
    for (let i = 0; i < pts.length - 1; i++) this.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], col);
    if (closed) this.line(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], col);
    return this;
  }
  poly(pts, col) {
    const k = this.k; let minY = 1e9, maxY = -1e9;
    for (const p of pts) { minY = Math.min(minY, p[1] * k); maxY = Math.max(maxY, p[1] * k); }
    for (let py = Math.max(0, Math.floor(minY)); py <= Math.min(this.s - 1, Math.ceil(maxY)); py++) {
      const cy = py + 0.5; const xs = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length]; const ay = a[1] * k, by = b[1] * k;
        if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) xs.push(a[0] * k + ((cy - ay) / (by - ay)) * (b[0] * k - a[0] * k));
      }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let qx = Math.max(0, Math.round(xs[i])); qx < Math.min(this.s, Math.round(xs[i + 1])); qx++) this.set(qx, py, col);
    }
    return this;
  }
  ellipse(cx, cy, rx, ry, col, ring = false) {
    const k = this.k; const X = cx * k, Y = cy * k, RX = Math.max(0.5, rx * k), RY = Math.max(0.5, ry * k);
    const inside = (qx, qy) => { const u = (qx + 0.5 - X) / RX, v = (qy + 0.5 - Y) / RY; return u * u + v * v <= 1; };
    for (let py = Math.floor(Y - RY) - 1; py <= Math.ceil(Y + RY); py++) for (let qx = Math.floor(X - RX) - 1; qx <= Math.ceil(X + RX); qx++) {
      if (!inside(qx, py)) continue;
      if (ring && inside(qx - 1, py) && inside(qx + 1, py) && inside(qx, py - 1) && inside(qx, py + 1)) continue;
      this.set(qx, py, col);
    }
    return this;
  }
  /** device-pixel bitmap stamp: rows of chars, map = { '#': colour, ... }; '.' / ' ' = skip. Coordinates in units. */
  bits(x, y, rows, map) {
    const x0 = this.r(x), y0 = this.r(y);
    rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) { const c = map[row[i]]; if (c !== undefined) this.set(x0 + i, y0 + j, c); } });
    return this;
  }
  /** checker dither of colour over a unit rect */
  dither(x, y, w, h, col) {
    const x0 = this.r(x), y0 = this.r(y), x1 = this.r(x + w), y1 = this.r(y + h);
    for (let py = y0; py < y1; py++) for (let qx = x0; qx < x1; qx++) if ((qx + py) & 1) this.set(qx, py, col);
    return this;
  }
  /** trace a 1-px outline around everything drawn so far */
  outline(col = K) {
    const s = this.s, d = this.d; const a = new Uint8Array(s * s);
    for (let i = 0; i < s * s; i++) a[i] = d[i * 4 + 3] ? 1 : 0;
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      if (a[y * s + x]) continue;
      if ((x > 0 && a[y * s + x - 1]) || (x < s - 1 && a[y * s + x + 1]) || (y > 0 && a[(y - 1) * s + x]) || (y < s - 1 && a[(y + 1) * s + x])) this.set(x, y, col);
    }
    return this;
  }
  /** the Chadows pawn, sized for a unit box: centre x, base y (bottom), height h */
  pawn(cx, by, h, { fill = GOLD, hi = GOLDL, lo = GOLDD, face = false } = {}) {
    const u = h / 20;
    this.ellipse(cx, by - 16.2 * u, 3.9 * u, 3.9 * u, fill);                                  // head
    this.rect(cx - 3.6 * u, by - 12.6 * u, 7.2 * u, 1.6 * u, fill);                           // collar
    this.poly([[cx - 2.2 * u, by - 11.2 * u], [cx + 2.2 * u, by - 11.2 * u], [cx + 4.2 * u, by - 3.6 * u], [cx - 4.2 * u, by - 3.6 * u]], fill); // body
    this.rect(cx - 5.2 * u, by - 3.8 * u, 10.4 * u, 1.8 * u, fill);                           // skirt
    this.rect(cx - 6.2 * u, by - 2.2 * u, 12.4 * u, 2.2 * u, fill);                           // base
    // shading: light from the upper left
    this.ellipse(cx - 1.4 * u, by - 17.6 * u, 1.3 * u, 1.1 * u, hi);
    this.line(cx - 1.4 * u, by - 10.4 * u, cx - 2.6 * u, by - 4.6 * u, hi);
    this.rect(cx - 5.2 * u, by - 2.2 * u, 3 * u, 1 * u, hi);
    this.line(cx + 1.6 * u, by - 10.6 * u, cx + 3.2 * u, by - 4.4 * u, lo);
    this.rect(cx + 2.6 * u, by - 1.2 * u, 3.4 * u, 1.2 * u, lo);
    this.rect(cx - 3.4 * u, by - 11.4 * u, 6.8 * u, 0.5 * u, lo);
    this.ellipse(cx + 2.3 * u, by - 14.9 * u, 1 * u, 1.3 * u, lo);
    if (face) { this.px(cx - 1.8 * u, by - 16.2 * u, K).px(cx + 1.4 * u, by - 16.2 * u, K); if (this.big) this.line(cx - 0.9 * u, by - 14.6 * u, cx + 0.6 * u, by - 14.6 * u, MAR); }
    return this;
  }
  toCanvas() { const c = document.createElement('canvas'); c.width = c.height = this.s; c.getContext('2d').putImageData(new ImageData(this.d, this.s, this.s), 0, 0); return c; }
}

// --- reusable parts ---------------------------------------------------------------------------------------
const page = (g, x = 6, y = 2, w = 20, h = 27, col = W) => {
  g.poly([[x, y], [x + w - 6, y], [x + w, y + 6], [x + w, y + h], [x, y + h]], col);
  g.poly([[x + w - 6, y], [x + w, y + 6], [x + w - 6, y + 6]], G1);
  g.line(x + w - 6, y, x + w - 6, y + 6, K).line(x + w - 6, y + 6, x + w - 0.5, y + 6, K);
  g.line(x + w - 1, y + 7, x + w - 1, y + h - 1, G1).line(x + 1, y + h - 1, x + w - 1, y + h - 1, G1);
};
const textLines = (g, x, y, w, n, col = G2, gap = 3) => { for (let i = 0; i < n; i++) g.rect(x, y + i * gap, i === n - 1 ? w * 0.6 : w, 1, col); };
const folder = (g, { open = false, dy = 0 } = {}) => {
  g.poly([[3, 7 + dy], [12, 7 + dy], [14, 10 + dy], [28, 10 + dy], [28, 26 + dy], [3, 26 + dy]], open ? FOLDD : FOLD);
  g.line(4, 8 + dy, 11, 8 + dy, FOLDL);
  if (open) {
    g.poly([[7, 14 + dy], [31, 14 + dy], [27, 27 + dy], [3, 27 + dy]], FOLD);
    g.line(8, 15 + dy, 29, 15 + dy, FOLDL).line(27, 26 + dy, 30, 15 + dy, FOLDD);
  } else {
    g.rect(3, 12 + dy, 25, 14, FOLD);
    g.line(4, 12.5 + dy, 27, 12.5 + dy, FOLDL).line(3.5, 13 + dy, 3.5, 25 + dy, FOLDL);
    g.line(27.5, 12 + dy, 27.5, 25.5 + dy, FOLDD).line(4, 25.5 + dy, 27.5, 25.5 + dy, FOLDD);
  }
};
const win = (g, x = 3, y = 5, w = 26, h = 22, body = W) => {
  g.rect(x, y, w, h, G1); g.rect(x + 1, y + 1, w - 2, 5, NAVY); g.rect(x + 1, y + 7, w - 2, h - 8, body);
  g.rect(x + w - 5, y + 2, 3, 3, G1);
  if (g.big) g.rect(x + 2, y + 2, 8, 1, W);
};
const monitor = (g, x = 5, y = 3, w = 22, h = 17, scr = TEAL) => {
  g.rect(x, y, w, h, G1); g.line(x + 0.5, y + 0.5, x + w - 1, y + 0.5, W).line(x + 0.5, y + 0.5, x + 0.5, y + h - 1, W);
  g.line(x + w - 0.5, y + 1, x + w - 0.5, y + h - 0.5, G2).line(x + 1, y + h - 0.5, x + w - 0.5, y + h - 0.5, G2);
  g.rect(x + 2.5, y + 2.5, w - 5, h - 6, K); g.rect(x + 3, y + 3, w - 6, h - 7, scr);
};
const lens = (g, cx, cy, r) => {
  g.line(cx + r * 0.7, cy + r * 0.7, cx + r + 4, cy + r + 4, BRN).line(cx + r * 0.7 + 1, cy + r * 0.7, cx + r + 5, cy + r + 4, BRN).line(cx + r * 0.7, cy + r * 0.7 + 1, cx + r + 4, cy + r + 5, K);
  g.ellipse(cx, cy, r, r, G2); g.ellipse(cx, cy, r - 1, r - 1, CYAN); g.line(cx - r * 0.5, cy - r * 0.2, cx - r * 0.1, cy - r * 0.6, W);
};
const gear = (g, cx, cy, r, col = G1, hole = G2) => {
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.rect(cx + Math.cos(a) * r - 1.5, cy + Math.sin(a) * r - 1.5, 3, 3, col); }
  g.ellipse(cx, cy, r - 0.5, r - 0.5, col); g.ellipse(cx - r * 0.3, cy - r * 0.3, r * 0.35, r * 0.3, W); g.ellipse(cx, cy, r * 0.38, r * 0.38, hole);
};
const speaker = (g) => {
  g.poly([[5, 12], [11, 12], [18, 5], [18, 27], [11, 20], [5, 20]], G1);
  g.line(6, 13, 10, 13, W).line(12, 12, 17, 7, W); g.line(17.5, 8, 17.5, 26, G2).line(6, 19.5, 11, 19.5, G2);
};
const glyph = { '#': K }, wglyph = { '#': W };

// --- icon definitions (32-unit grid) --------------------------------------------------------------------------
const DEFS = {
  file(g) { page(g); },
  'file-text'(g) { page(g); textLines(g, 9, 11, 13, 6, NAVY); },
  'file-md'(g) { page(g); textLines(g, 9, 8, 9, 2, G2); g.rect(8, 15, 16, 9, NAVY); if (g.big) g.bits(9.5, 17, ['#...#.#', '##.##.#', '#.#.#.#', '#...###', '#...#.#'].map((r) => r), wglyph); else g.rect(10, 18, 12, 3, W); },
  'file-image'(g) { page(g); g.rect(9, 11, 14, 13, SKY); g.poly([[9, 24], [9, 20], [14, 15], [18, 20], [20, 18], [23, 21], [23, 24]], GRN); g.rect(18.5, 12.5, 3, 3, YEL); g.path([[9, 11], [23, 11], [23, 24], [9, 24]], G2, true); },
  'file-exe'(g) { win(g, 3, 5, 26, 22, W); if (g.big) { g.rect(6, 15, 8, 2, G2); g.rect(6, 19, 14, 2, G2); g.rect(6, 23, 11, 1, G2); } },
  'file-bat'(g) { win(g, 3, 5, 26, 22, W); gear(g, 16, 19.5, 5.5, G2, W); },
  'file-url'(g) { page(g); g.ellipse(15, 19, 7, 7, BLUE); g.poly([[10, 16], [14, 14], [16, 17], [13, 20], [11, 19]], LIME); g.poly([[16, 21], [20, 19], [21, 22], [18, 25]], LIME); g.ellipse(15, 19, 7, 7, NAVY, true); },
  'file-video'(g) { g.rect(5, 5, 22, 22, K); for (let y = 7; y < 26; y += 4) { g.rect(6.5, y, 2, 2, W); g.rect(23.5, y, 2, 2, W); } g.rect(10, 8, 12, 16, SKY); g.poly([[13.5, 11], [19.5, 16], [13.5, 21]], NAVY); },
  'file-audio'(g) { page(g); g.ellipse(12, 23.5, 2.6, 2, K); g.ellipse(19.5, 21.5, 2.6, 2, K); g.line(14, 13, 14, 23, K).line(21.5, 11, 21.5, 21, K); g.poly([[14, 11.5], [22, 9.5], [22, 12.5], [14, 14.5]], K); },
  'file-ini'(g) { page(g); textLines(g, 9, 9, 8, 2, G2); gear(g, 16, 20, 5, G2, W); },
  folder(g) { folder(g); },
  'folder-open'(g) { folder(g, { open: true }); },
  computer(g) { monitor(g, 5, 3, 22, 17, TEAL); g.rect(12.5, 4, 5, 1, CYAN); g.line(9, 7, 13, 7, CYAN).line(9, 9, 11, 9, CYAN); g.rect(12, 20, 8, 2, G2); g.rect(3, 22, 26, 6, G1); g.line(3.5, 22.5, 28, 22.5, W); g.line(4, 27.5, 28.5, 27.5, G2); g.rect(6, 25, 10, 1, K); g.rect(23, 24.5, 2, 2, LIME); },
  'drive-hd'(g) { g.poly([[6, 10], [26, 10], [29, 15], [3, 15]], G3); g.rect(3, 15, 26, 9, G1); g.line(3.5, 15.5, 28, 15.5, W); g.line(4, 23.5, 28.5, 23.5, G2).line(28.5, 16, 28.5, 23.5, G2); g.rect(6, 19, 14, 1, K); g.rect(6, 20, 14, 1, W); g.rect(23, 18.5, 3, 2, LIME); },
  'drive-floppy'(g) { g.poly([[5, 4], [25, 4], [27, 6], [27, 28], [5, 28]], '#2848b8'); g.rect(10, 4, 12, 9, G1); g.rect(17, 5.5, 3, 6, '#2848b8'); g.rect(8, 16, 16, 12, W); textLines(g, 10, 19, 12, 3, G2); g.line(5.5, 5, 5.5, 27, '#6f8be8'); g.line(26.5, 7, 26.5, 27.5, NAVY); },
  'drive-cd'(g) { g.ellipse(16, 16, 13, 13, G1); g.ellipse(16, 16, 13, 13, G2, true); g.poly([[16, 16], [6, 8], [10, 5]], CYAN); g.poly([[16, 16], [10, 5], [15, 3]], MAG); g.poly([[16, 16], [26, 24], [22, 27]], YEL); g.poly([[16, 16], [22, 27], [17, 29]], LIME); g.ellipse(16, 16, 5, 5, G3); g.ellipse(16, 16, 2.4, 2.4, W); g.ellipse(16, 16, 2.4, 2.4, G2, true); },
  notepad(g) { g.rect(6, 5, 20, 24, W); g.rect(6, 3, 20, 5, NAVY); for (let x = 8; x < 25; x += 4) g.rect(x, 2, 2, 4, G1); textLines(g, 9, 12, 14, 5, BLUE, 3); g.line(25.5, 8, 25.5, 28.5, G1).line(7, 28.5, 25.5, 28.5, G1); g.poly([[20, 29], [26, 23], [26, 29]], G1); },
  terminal(g) { win(g, 3, 5, 26, 22, K); g.path([[6, 15], [9, 17.5], [6, 20]], W); g.rect(11, 20, 5, 1, W); if (g.big) g.rect(6, 23, 3, 1, G2); },
  explorer(g) { folder(g, { dy: -3 }); lens(g, 20, 20, 5.5); },
  'recycle-empty'(g) { g.poly([[8, 10], [24, 10], [22, 29], [10, 29]], G1); for (const x of [12, 16, 20]) g.line(x, 12, x === 12 ? 12.6 : x === 20 ? 19.4 : 16, 27, G2); g.rect(6.5, 6.5, 19, 3.5, G3); g.line(7, 7, 25, 7, W); g.line(9, 11, 10.6, 28, W); g.line(23, 11, 21.4, 28, G2); g.rect(13, 4.5, 6, 2, G2); },
  'recycle-full'(g) { DEFS['recycle-empty'](g); g.poly([[9, 7], [11, 2], [15, 4], [17, 1], [21, 3], [23, 7]], W); g.line(11, 3, 13, 6, G1).line(17, 2, 16, 6, G1).line(20, 4, 19, 7, G1); g.rect(6.5, 7, 19, 3, G3); g.line(7, 7.5, 25, 7.5, W); },
  settings(g) { gear(g, 13, 13, 8.5, G1, G2); gear(g, 22.5, 22.5, 5.5, GOLD, GOLDD); },
  display(g) { monitor(g, 3, 3, 26, 20, K); const cols = [RED, YEL, LIME, CYAN, BLUE, MAG]; cols.forEach((c, i) => g.rect(6 + i * 3.34, 6, 3.4, 13, c)); g.rect(12, 23, 8, 2, G2); g.rect(8, 25, 16, 3, G1); g.line(8.5, 25.5, 23, 25.5, W); },
  sound(g) { speaker(g); g.path([[21, 11], [23, 14], [23, 18], [21, 21]], NAVY); g.path([[24.5, 7.5], [27.5, 13], [27.5, 19], [24.5, 24.5]], NAVY); },
  'sound-mute'(g) { speaker(g); g.line(21, 11, 28, 20, RED).line(22, 11, 29, 20, RED).line(28, 11, 21, 20, RED).line(29, 11, 22, 20, RED); },
  run(g) { win(g, 2, 7, 21, 18, W); g.poly([[13, 15], [21, 15], [21, 11], [30, 18], [21, 25], [21, 21], [13, 21]], LIME); g.line(14, 16, 21, 16, W); g.line(22, 23, 28, 18.5, GRN); },
  find(g) { page(g, 4, 2, 17, 22); textLines(g, 6.5, 8, 10, 3, G2); lens(g, 18.5, 18.5, 6); },
  help(g) { g.poly([[5, 6], [24, 4], [24, 26], [5, 28]], PUR); g.poly([[24, 4], [27, 6], [27, 28], [24, 26]], W); g.line(25.5, 7, 25.5, 26, G1); g.line(6, 7, 6, 27, MAG); if (g.big) g.bits(11, 9, ['.####.', '##..##', '....##', '...##.', '..##..', '..##..', '......', '..##..', '..##..'], { '#': YEL }); else g.bits(11, 9, ['.##.', '#..#', '..#.', '....', '..#.'], { '#': YEL }); },
  shutdown(g) { g.ellipse(16, 16, 13, 13, MAR); g.ellipse(16, 16, 11.5, 11.5, RED); g.ellipse(11.5, 10.5, 4, 3, '#ff8080'); g.ellipse(16, 17, 6.5, 6.5, W, true); if (g.big) g.ellipse(16, 17, 5.5, 5.5, W, true); g.rect(13, 7, 6, 7, RED); g.rect(15, 7.5, 2, 9, W); },
  programs(g) { folder(g, { dy: -2 }); g.rect(13, 14, 14, 12, G1); g.rect(14, 15, 12, 3, NAVY); g.rect(14, 19, 12, 6, W); g.path([[13, 14], [27, 14], [27, 26], [13, 26]], K, true); },
  documents(g) { g.poly([[3, 7], [12, 7], [14, 10], [28, 10], [28, 26], [3, 26]], FOLDD); g.rect(9, 3, 14, 14, W); textLines(g, 11, 6, 10, 3, G2); g.path([[9, 17], [9, 3], [23, 3], [23, 17]], K); g.poly([[7, 14], [31, 14], [27, 27], [3, 27]], FOLD); g.line(8, 15, 29, 15, FOLDL); },
  paint(g) { g.ellipse(14, 19, 12, 9.5, WOOD); g.ellipse(9, 22, 2.4, 2, CREAM); g.ellipse(9, 22, 2.4, 2, BRN, true); g.rect(8, 13, 3, 3, RED); g.rect(13, 11, 3, 3, YEL); g.rect(18, 12, 3, 3, BLUE); g.rect(21, 16, 3, 3, LIME); g.rect(16, 22, 3, 3, W); g.poly([[30, 2], [31.5, 3.5], [22, 14], [20, 12]], OLV); g.poly([[20, 12], [22, 14], [19, 17], [17, 15]], G1); g.poly([[17, 15], [19, 17], [15.5, 19.5]], RED); },
  browser(g) { g.ellipse(16, 16, 13, 13, BLUE); g.poly([[7, 9], [13, 5], [18, 7], [15, 12], [17, 16], [12, 20], [8, 17], [6, 13]], LIME); g.poly([[19, 14], [25, 12], [28, 17], [25, 24], [20, 22], [21, 18]], LIME); g.poly([[12, 24], [16, 23], [17, 27], [14, 28]], LIME); g.ellipse(16, 16, 13, 13, NAVY, true); g.ellipse(9, 8, 2.5, 1.5, SKY); },
  media(g) { g.rect(3, 5, 26, 22, G1); g.rect(5, 7, 22, 14, K); g.poly([[13, 9.5], [21, 14], [13, 18.5]], LIME); g.rect(5, 23, 3, 2, K); g.rect(9, 23, 3, 2, K); g.rect(14, 23.5, 12, 1, G2); g.rect(18, 22.5, 2, 3, NAVY); g.line(3.5, 5.5, 28, 5.5, W); },
  calc(g) { g.rect(7, 3, 18, 26, G1); g.line(7.5, 3.5, 24, 3.5, W).line(7.5, 3.5, 7.5, 28, W); g.line(24.5, 4, 24.5, 28.5, G2).line(8, 28.5, 24.5, 28.5, G2); g.rect(9, 5, 14, 6, '#c8e6a0'); g.rect(17, 7, 5, 2, K); g.path([[9, 11], [9, 5], [23, 5]], G2); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) g.rect(9.5 + c * 3.6, 13 + r * 3.7, 2.4, 2.4, r === 0 && c === 3 ? RED : c === 3 ? NAVY : W); },
  network(g) { monitor(g, 2, 3, 15, 12, TEAL); g.rect(6, 15, 7, 2, G2); monitor(g, 15, 14, 15, 12, TEAL); g.rect(19, 26, 7, 2, G2); g.path([[9, 17], [9, 22], [15, 22]], K); g.path([[9.5, 18], [9.5, 21.5], [15, 21.5]], YEL); },
  briefcase(g) { g.rect(11, 5, 10, 6, BRN); g.rect(13, 7, 6, 4, null); g.rect(4, 10, 24, 17, '#a05a14'); g.rect(4, 10, 24, 2, '#c8843a'); g.rect(4, 17, 24, 1, BRN); g.rect(14, 16, 4, 4, YEL); g.line(27.5, 11, 27.5, 26.5, BRN).line(5, 26.5, 27.5, 26.5, BRN); },
  project(g) { page(g, 5, 2, 22, 27, CREAM); g.pawn(15.5, 26, 19); },
  works(g) { folder(g); g.pawn(16, 25, 15); },
  chode(g) { win(g, 3, 5, 26, 22, '#101830'); g.bits(6, 14, g.big ? ['.##..#..', '#...#.#.', '#...###.', '.##.#.#.'] : ['.#.#', '#.##'], { '#': LIME }); g.rect(6, 22, 9, 1, CYAN); g.rect(17, 22, 5, 1, MAG); if (g.big) { g.rect(6, 24, 5, 1, YEL); g.rect(13, 24, 8, 1, G2); } },
  python(g) { g.poly([[8, 6], [20, 6], [24, 10], [24, 15], [13, 15], [13, 18], [24, 18], [24, 24], [20, 28], [8, 28], [8, 23], [19, 23], [19, 20], [8, 20]], GRN); g.poly([[8, 6], [20, 6], [22, 8], [8, 8]], LIME); g.line(9, 21, 9, 27, LIME); g.rect(10.5, 8.5, 2, 2, W); g.px(11.5, 9.5, K); g.line(24, 12, 28, 11, RED).line(24, 12.5, 28, 14, RED); g.dither(14, 23, 5, 5, YEL); },
  git(g) { g.line(9, 8, 9, 25, G2).line(10, 8, 10, 25, G2); g.path([[10, 20], [16, 20], [22, 14], [22, 11]], G2).path([[10, 21], [16.5, 21], [23, 14.5], [23, 11]], G2); g.ellipse(9.5, 7, 3.6, 3.6, RED); g.ellipse(9.5, 25, 3.6, 3.6, RED); g.ellipse(22.5, 9, 3.6, 3.6, GOLD); g.ellipse(8.6, 6, 1.2, 1, W); g.ellipse(8.6, 24, 1.2, 1, W); g.ellipse(21.6, 8, 1.2, 1, W); },
  info(g) { g.ellipse(16, 15, 12.5, 12.5, BLUE); g.poly([[10, 24], [8, 31], [16, 26]], BLUE); g.ellipse(11, 9, 4, 3, '#6080ff'); g.rect(14.5, 7, 3, 3, W); g.rect(13, 12, 4.5, 2, W); g.rect(14.5, 12, 3, 9, W); g.rect(12.5, 21, 7, 2, W); },
  warning(g) { g.poly([[16, 2], [30, 28], [2, 28]], YEL); g.line(15, 5, 5, 26, CREAM); g.poly([[14, 10], [18, 10], [17, 20], [15, 20]], K); g.rect(14.5, 22, 3, 3, K); },
  error(g) { g.ellipse(16, 16, 13, 13, RED); g.ellipse(10.5, 9.5, 4, 3, '#ff8080'); g.poly([[9, 11], [11, 9], [23, 21], [21, 23]], W); g.poly([[21, 9], [23, 11], [11, 23], [9, 21]], W); },
  question(g) { g.ellipse(16, 15, 12.5, 12.5, W); g.poly([[10, 24], [8, 31], [16, 26]], W); g.ellipse(16, 15, 12.5, 12.5, G2, true); if (g.big) g.bits(12, 7, ['.#####.', '###.###', '##...##', '....###', '...###.', '..###..', '..##...', '..##...', '.......', '..##...', '..##...'], { '#': BLUE }); else g.bits(13, 8, ['.##.', '#..#', '..#.', '.#..', '....', '.#..'], { '#': BLUE }); },
  tuity(g) { g.pawn(16, 29, 26, { face: true }); if (g.big) { g.px(10, 9, '#f0a0a0').px(21, 9, '#f0a0a0'); } },
  'game-fps'(g) { g.rect(3, 5, 26, 22, K); g.poly([[3, 5], [12, 12], [12, 20], [3, 27]], '#205020'); g.poly([[29, 5], [20, 12], [20, 20], [29, 27]], '#205020'); g.rect(12, 12, 8, 8, '#103010'); g.poly([[3, 27], [12, 20], [20, 20], [29, 27]], G2); g.ellipse(16, 16, 6, 6, RED, true); g.line(16, 7, 16, 13, RED).line(16, 19, 16, 25, RED).line(7, 16, 13, 16, RED).line(19, 16, 25, 16, RED); g.px(16, 16, YEL); },
  'game-mines'(g) { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { const x = 4 + c * 8, y = 4 + r * 8; g.rect(x, y, 8, 8, G1); g.line(x + 0.5, y + 0.5, x + 7, y + 0.5, W).line(x + 0.5, y + 0.5, x + 0.5, y + 7, W); g.line(x + 7.5, y + 1, x + 7.5, y + 7.5, G2).line(x + 1, y + 7.5, x + 7.5, y + 7.5, G2); } g.rect(12, 12, 8, 8, G3); g.line(16, 6, 16, 26, K).line(17, 6, 17, 26, K); g.poly([[17, 6], [27, 10], [17, 14]], RED); g.rect(12, 26, 10, 2, K); },
  'game-blocks'(g) { const b = (x, y, c, l) => { g.rect(x, y, 6, 6, c); g.line(x + 0.5, y + 0.5, x + 5, y + 0.5, l).line(x + 0.5, y + 0.5, x + 0.5, y + 5, l); g.line(x + 5.5, y + 1, x + 5.5, y + 5.5, K).line(x + 1, y + 5.5, x + 5.5, y + 5.5, K); };
    b(4, 22, BLUE, CYAN); b(10, 22, BLUE, CYAN); b(16, 22, BLUE, CYAN); b(10, 16, BLUE, CYAN); b(22, 22, RED, '#ff9090'); b(22, 16, RED, '#ff9090'); b(22, 10, RED, '#ff9090'); b(16, 10, RED, '#ff9090'); b(7, 3, GOLD, GOLDL); b(13, 3, GOLD, GOLDL); },
  // --- shell extras -------------------------------------------------------------------------------------------
  chadows(g) { g.poly([[16, 17], [30, 23], [16, 30], [2, 23]], W); g.poly([[16, 17], [23, 20], [16, 23.5], [9, 20]], TEAL); g.poly([[16, 23.5], [23, 26.5], [16, 30], [9, 26.5]], TEAL); g.pawn(16, 25, 23); },
  start(g) { g.pawn(16, 30, 28); },
  about(g) { monitor(g, 4, 3, 24, 19, NAVY); g.pawn(16, 17, 11); g.rect(12, 22, 8, 2, G2); g.rect(7, 24, 18, 4, G1); g.line(7.5, 24.5, 24, 24.5, W); g.rect(21, 25.5, 2, 1, LIME); },
  controlpanel(g) { g.rect(3, 5, 26, 22, G1); g.line(3.5, 5.5, 28, 5.5, W).line(3.5, 5.5, 3.5, 26, W); g.line(28.5, 6, 28.5, 26.5, G2).line(4, 26.5, 28.5, 26.5, G2); for (const [x, t] of [[8, 11], [14, 18], [20, 14]]) { g.rect(x, 8, 2, 16, K); g.rect(x - 1.5, t, 5, 3, x === 14 ? RED : NAVY); } g.rect(25, 9, 2, 2, LIME); g.rect(25, 13, 2, 2, YEL); g.rect(25, 17, 2, 2, RED); },
  taskman(g) { win(g, 3, 4, 26, 24, W); for (let i = 0; i < 4; i++) { g.rect(6, 13 + i * 3.4, 2.4, 2, i === 1 ? RED : GRN); g.rect(10, 13.5 + i * 3.4, i === 1 ? 14 : 10 + (i % 2) * 5, 1, i === 1 ? NAVY : G2); } },
  tip(g) { g.ellipse(16, 12, 9, 9, YEL); g.ellipse(12.5, 8.5, 3, 2.4, W); g.poly([[11, 18], [21, 18], [19, 23], [13, 23]], YEL); g.rect(12.5, 23, 7, 2, G1); g.rect(12.5, 25, 7, 2, G2); g.rect(14, 27, 4, 2, K); g.path([[14, 18], [13, 12], [16, 14], [19, 12], [18, 18]], OLV); },
  clock(g) { g.ellipse(16, 16, 13, 13, G1); g.ellipse(16, 16, 11, 11, W); g.ellipse(16, 16, 11, 11, G2, true); g.line(16, 16, 16, 8, K).line(16, 16, 21.5, 19, K); for (const [x, y] of [[16, 6.5], [16, 25.5], [6.5, 16], [25.5, 16]]) g.px(x, y, NAVY); g.px(16, 16, RED); },
  taskbar(g) { monitor(g, 3, 4, 26, 22, TEAL); g.rect(6, 19, 20, 3, G1); g.rect(6.5, 19.5, 5, 2, G2); g.rect(22, 19.5, 3, 2, W); },
  saver(g) { monitor(g, 3, 3, 26, 20, K); g.pawn(11, 18, 9); g.pawn(20, 15, 7); g.px(8, 8, W).px(22, 9, W).px(16, 7, W); g.rect(12, 23, 8, 2, G2); g.rect(8, 25, 16, 3, G1); },
  desktop(g) { monitor(g, 3, 3, 26, 20, TEAL); g.rect(7, 7, 3, 3, FOLD); g.rect(7, 12, 3, 3, W); g.rect(15, 9, 9, 7, G1); g.rect(15, 9, 9, 2, NAVY); g.rect(12, 23, 8, 2, G2); g.rect(8, 25, 16, 3, G1); },
  shortcut(g) { g.rect(2, 20, 11, 11, W); g.path([[2, 20], [13, 20], [13, 31], [2, 31]], K, true); g.poly([[5, 28], [5, 24], [8, 24], [8, 22.5], [11, 25.5], [8, 28], [8, 26.5], [6.5, 26.5], [6.5, 28]], K); },
  category(g) { folder(g); g.rect(9, 15, 13, 8, NAVY); g.rect(10.5, 16.5, 10, 1, W); g.rect(10.5, 19, 6, 1, W); },
  key(g) { g.ellipse(9, 16, 6, 6, GOLD); g.ellipse(8, 16, 2, 2, null); g.rect(14, 14.5, 15, 3, GOLD); g.rect(22, 17, 2, 4, GOLD); g.rect(26, 17, 2, 5, GOLD); g.line(14, 15, 28, 15, GOLDL); },
};
const NO_OUTLINE = new Set(['shortcut']);

// 5×7 caps for the per-work tiles
const FONT57 = {
  A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110', C: '01110100011000010000100001000101110',
  D: '11110100011000110001100011000111110', E: '11111100001000011110100001000011111', F: '11111100001000011110100001000010000',
  G: '01110100011000010111100011000101111', H: '10001100011000111111100011000110001', I: '01110001000010000100001000010001110',
  J: '00111000100001000010000101001001100', K: '10001100101010011000101001001010001', L: '10000100001000010000100001000011111',
  M: '10001110111010110101100011000110001', N: '10001110011010110011100011000110001', O: '01110100011000110001100011000101110',
  P: '11110100011000111110100001000010000', Q: '01110100011000110001101011001001101', R: '11110100011000111110101001001010001',
  S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100', U: '10001100011000110001100011000101110',
  V: '10001100011000110001100010101000100', W: '10001100011000110101101011101110001', X: '10001100010101000100010101000110001',
  Y: '10001100010101000100001000010000100', Z: '11111000010001000100010001000011111',
  0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110', 2: '01110100010000100010001000100011111',
  3: '11110000010000101110000010000111110', 4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110',
  6: '00110010001000011110100011000101110', 7: '11111000010001000100010000100001000', 8: '01110100011000101110100011000101110',
  9: '01110100011000101111000010001001100',
};

export function initialsOf(name) {
  const words = String(name).replace(/\(.*?\)/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (!words.length) return '??';
  const s = words.length >= 2 ? words[0][0] + words[1][0] : words[0].slice(0, 2);
  return s.toUpperCase();
}
function shade(hex, f) { const c = rgb(hex.length === 7 ? hex : '#888888'); const m = (v) => Math.max(0, Math.min(255, Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)))); return '#' + [m(c[0]), m(c[1]), m(c[2])].map((v) => v.toString(16).padStart(2, '0')).join(''); }

function projectTile(p, size) {
  const g = new Pix(size); const col = /^#[0-9a-f]{6}$/i.test(p?.color || '') ? p.color : '#3b7de0';
  g.rect(2, 2, 28, 28, col);
  g.line(2.5, 2.5, 29, 2.5, shade(col, 0.55)).line(2.5, 2.5, 2.5, 29, shade(col, 0.55));
  g.line(29.5, 3, 29.5, 29.5, shade(col, -0.45)).line(3, 29.5, 29.5, 29.5, shade(col, -0.45));
  if (g.big) { g.line(4, 4, 27, 4, shade(col, 0.25)); g.rect(4, 25, 24, 3, shade(col, -0.2)); }
  const txt = initialsOf(p?.name || '?'); const sc = g.big ? 2 : 1; const gw = 5 * sc, gap = sc, tw = txt.length * gw + (txt.length - 1) * gap;
  const x0 = Math.round((size - tw) / 2), y0 = Math.round((size - 7 * sc) / 2) - (g.big ? 1 : 0);
  [...txt].forEach((ch, n) => {
    const bitsStr = FONT57[ch] || FONT57.O;
    for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) if (bitsStr[j * 5 + i] === '1') for (let a = 0; a < sc; a++) for (let b = 0; b < sc; b++) {
      const X = x0 + n * (gw + gap) + i * sc + a, Y = y0 + j * sc + b;
      if (g.big) g.set(X + 1, Y + 1, shade(col, -0.55));
      g.set(X, Y, W);
    }
  });
  g.outline(K);
  return g.toCanvas();
}

// ---------------------------------------------------------------------------------------------------------------
// Large art (splash, wallpaper, logo). Drawn smooth, then ordered-dithered down to a 6-level cube so it reads
// as a 256-colour bitmap.
// ---------------------------------------------------------------------------------------------------------------
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function ditherCanvas(cv, levels = 6) {
  const c = cv.getContext('2d', { willReadFrequently: true }); const im = c.getImageData(0, 0, cv.width, cv.height); const d = im.data; const w = cv.width; const st = 255 / (levels - 1);
  for (let i = 0, n = d.length / 4; i < n; i++) {
    const t = (BAYER[((i / w | 0) & 3) * 4 + ((i % w) & 3)] + 0.5) / 16 - 0.5;
    const o = i * 4;
    d[o] = Math.round((d[o] + t * st) / st) * st; d[o + 1] = Math.round((d[o + 1] + t * st) / st) * st; d[o + 2] = Math.round((d[o + 2] + t * st) / st) * st;
  }
  c.putImageData(im, 0, 0);
  return cv;
}

/** Vector pawn: centre x, base y, height h (canvas px). */
export function drawPawn(c, cx, by, h, { outline = '#3a2500', shadow = true } = {}) {
  const w = h * 0.56;
  c.save();
  if (shadow) { c.fillStyle = 'rgba(0,0,0,.33)'; c.beginPath(); c.ellipse(cx + h * 0.1, by - h * 0.005, w * 0.72, h * 0.055, 0, 0, Math.PI * 2); c.fill(); }
  const gr = c.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  gr.addColorStop(0, '#8a5a06'); gr.addColorStop(0.16, '#d79a1c'); gr.addColorStop(0.34, '#fff0a0'); gr.addColorStop(0.5, '#f2c038'); gr.addColorStop(0.78, '#c88a12'); gr.addColorStop(1, '#6e4504');
  c.fillStyle = gr; c.strokeStyle = outline; c.lineWidth = Math.max(1.5, h * 0.016); c.lineJoin = 'round';
  const Y = (t) => by - h * t; const X = (t) => cx + w * t;
  const part = (fn) => { c.beginPath(); fn(); c.closePath(); c.fill(); c.stroke(); };
  part(() => { c.moveTo(X(-0.5), Y(0)); c.lineTo(X(0.5), Y(0)); c.quadraticCurveTo(X(0.54), Y(0.05), X(0.46), Y(0.09)); c.lineTo(X(-0.46), Y(0.09)); c.quadraticCurveTo(X(-0.54), Y(0.05), X(-0.5), Y(0)); });
  part(() => { c.moveTo(X(-0.42), Y(0.09)); c.lineTo(X(0.42), Y(0.09)); c.quadraticCurveTo(X(0.44), Y(0.15), X(0.34), Y(0.17)); c.lineTo(X(-0.34), Y(0.17)); c.quadraticCurveTo(X(-0.44), Y(0.15), X(-0.42), Y(0.09)); });
  part(() => { c.moveTo(X(-0.34), Y(0.17)); c.lineTo(X(0.34), Y(0.17)); c.bezierCurveTo(X(0.2), Y(0.3), X(0.15), Y(0.44), X(0.14), Y(0.6)); c.lineTo(X(-0.14), Y(0.6)); c.bezierCurveTo(X(-0.15), Y(0.44), X(-0.2), Y(0.3), X(-0.34), Y(0.17)); });
  part(() => { c.ellipse(cx, Y(0.615), w * 0.3, h * 0.034, 0, 0, Math.PI * 2); });
  part(() => { c.moveTo(X(-0.13), Y(0.64)); c.lineTo(X(0.13), Y(0.64)); c.lineTo(X(0.1), Y(0.7)); c.lineTo(X(-0.1), Y(0.7)); });
  const hr = h * 0.165, hy = Y(0.825);
  const hg = c.createRadialGradient(cx - hr * 0.38, hy - hr * 0.4, hr * 0.08, cx, hy, hr * 1.05);
  hg.addColorStop(0, '#fffbe0'); hg.addColorStop(0.28, '#f8d050'); hg.addColorStop(0.75, '#cf9418'); hg.addColorStop(1, '#7a4d05');
  c.fillStyle = hg; c.beginPath(); c.arc(cx, hy, hr, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.ellipse(cx - hr * 0.42, hy - hr * 0.45, hr * 0.2, hr * 0.13, -0.6, 0, Math.PI * 2); c.fill();
  c.restore();
}

/** Hard-edged text (alpha thresholded) so lettering looks like part of a bitmap. */
function crispText(c, text, x, y, font, fill, { align = 'left', shadow = null, stretch = 1 } = {}) {
  const t = document.createElement('canvas'); const tc = t.getContext('2d', { willReadFrequently: true }); tc.font = font;
  const m = tc.measureText(text); const asc = Math.ceil(m.actualBoundingBoxAscent || 40) + 4, desc = Math.ceil(m.actualBoundingBoxDescent || 10) + 4;
  t.width = Math.ceil(m.width) + 8; t.height = asc + desc;
  tc.font = font; tc.fillStyle = '#fff'; tc.textBaseline = 'alphabetic'; tc.fillText(text, 4, asc);
  const im = tc.getImageData(0, 0, t.width, t.height); const d = im.data; const col = rgb(fill);
  for (let i = 0; i < d.length; i += 4) { const on = d[i + 3] > 110; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = on ? 255 : 0; }
  tc.putImageData(im, 0, 0);
  const w = t.width * stretch; const dx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x - 4;
  if (shadow) {
    const s2 = document.createElement('canvas'); s2.width = t.width; s2.height = t.height; const sc = s2.getContext('2d');
    sc.drawImage(t, 0, 0); sc.globalCompositeOperation = 'source-in'; sc.fillStyle = shadow; sc.fillRect(0, 0, s2.width, s2.height);
    c.drawImage(s2, Math.round(dx) + 2, Math.round(y - asc) + 2, Math.round(w), t.height);
  }
  c.drawImage(t, Math.round(dx), Math.round(y - asc), Math.round(w), t.height);
  return m.width * stretch;
}

const FONT_BRAND = '"Archivo", "Arial Black", Arial, sans-serif';

/** The "Chadows 95" wordmark, baseline-left at (x, y); returns its width. */
export function drawWordmark(c, x, y, size, { main = '#ffffff', num = '#f4c542', shadow = 'rgba(0,0,0,.55)' } = {}) {
  const a = crispText(c, 'Chadows', x, y, `800 ${size}px ${FONT_BRAND}`, main, { shadow });
  const b = crispText(c, '95', x + a + size * 0.16, y, `300 ${size * 1.04}px ${FONT_BRAND}`, num, { shadow });
  return a + size * 0.16 + b;
}

/** Sky + receding chessboard + pawn + wordmark. variant: 'boot' | 'shutdown' */
export function splashArt(w, h, variant = 'boot') {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true });
  const hz = Math.round(h * 0.6); const night = variant === 'shutdown';
  const sky = c.createLinearGradient(0, 0, 0, hz);
  if (night) { sky.addColorStop(0, '#02030f'); sky.addColorStop(0.55, '#141a4a'); sky.addColorStop(1, '#5a3a6a'); }
  else { sky.addColorStop(0, '#061042'); sky.addColorStop(0.45, '#1b4a9c'); sky.addColorStop(0.82, '#6fb0d8'); sky.addColorStop(1, '#f6e2b0'); }
  c.fillStyle = sky; c.fillRect(0, 0, w, hz);
  // stars (deterministic)
  let seed = 9531; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  c.fillStyle = '#fff';
  for (let i = 0; i < (night ? 130 : 46); i++) { const sx = rnd() * w, sy = rnd() * hz * (night ? 0.9 : 0.42), r = rnd() < 0.12 ? 2 : 1; c.globalAlpha = 0.35 + rnd() * 0.65; c.fillRect(sx | 0, sy | 0, r, r); }
  c.globalAlpha = 1;
  // low sun / moon glow on the horizon
  const gx = w * 0.3; const glow = c.createRadialGradient(gx, hz, 4, gx, hz, h * 0.5);
  glow.addColorStop(0, night ? 'rgba(200,190,255,.5)' : 'rgba(255,240,190,.95)'); glow.addColorStop(0.35, night ? 'rgba(120,110,200,.18)' : 'rgba(255,214,140,.4)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = glow; c.fillRect(0, 0, w, hz);
  // chessboard floor
  const im = c.getImageData(0, hz, w, h - hz); const d = im.data; const cxp = w * 0.5; const camH = h * 0.36; const tile = h * 0.21;
  const A = night ? [18, 30, 70] : [0, 96, 100], B = night ? [150, 150, 190] : [240, 233, 208], HZ = night ? [90, 58, 106] : [236, 214, 170];
  for (let y = 0; y < h - hz; y++) {
    const z = camH / (y + 0.75) * tile * 2.2; const fog = Math.min(1, Math.max(0, (z - tile * 3) / (tile * 26)));
    for (let x = 0; x < w; x++) {
      const u = (x - cxp) * z / camH / 2.2 + tile * 0.5;
      const chk = ((Math.floor(u / tile) + Math.floor(z / tile)) & 1) === 0; const col = chk ? A : B; const o = (y * w + x) * 4;
      d[o] = col[0] + (HZ[0] - col[0]) * fog; d[o + 1] = col[1] + (HZ[1] - col[1]) * fog; d[o + 2] = col[2] + (HZ[2] - col[2]) * fog; d[o + 3] = 255;
    }
  }
  c.putImageData(im, 0, hz);
  const pH = h * 0.6, pX = w * 0.3, pY = h * 0.86;
  // reflection, then the pawn itself
  c.save(); c.globalAlpha = 0.17; c.translate(0, pY * 2); c.scale(1, -1); drawPawn(c, pX, pY, pH, { shadow: false }); c.restore();
  drawPawn(c, pX, pY, pH);
  ditherCanvas(cv, 6);
  const tx = Math.round(w * 0.47), ty = Math.round(h * 0.46);
  const size = Math.round(Math.min(h * 0.118, (w - tx - w * 0.04) / 6.4)); // the whole wordmark must clear the right edge
  crispText(c, 'C H A D S O F T', tx + 2, ty - size * 1.12, `600 ${Math.round(size * 0.24)}px ${FONT_BRAND}`, night ? '#b8b0e0' : '#fff4c8', { shadow: 'rgba(0,0,0,.5)' });
  drawWordmark(c, tx, ty, size);
  crispText(c, night ? 'is putting itself to bed.' : 'Every window leads to work.', tx + 2, ty + size * 0.46, `italic 500 ${Math.round(size * 0.3)}px "Cormorant", Georgia, serif`, '#ffffff', { shadow: 'rgba(0,0,0,.6)' });
  return cv;
}

/** Square logo mark: pawn on a tilted two-by-two board. */
export function logoArt(size = 96, { bg = null } = {}) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d', { willReadFrequently: true }); const s = size / 96;
  if (bg) { c.fillStyle = bg; c.fillRect(0, 0, size, size); }
  const cx = 48 * s, cy = 70 * s, rx = 42 * s, ry = 19 * s;
  const quad = (a, b, d2, e, col) => { c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.lineTo(...d2); c.lineTo(...e); c.closePath(); c.fillStyle = col; c.fill(); };
  const T = [cx, cy - ry], R = [cx + rx, cy], Bm = [cx, cy + ry], Lf = [cx - rx, cy], C = [cx, cy];
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  quad(T, mid(T, R), C, mid(T, Lf), '#008080'); quad(mid(T, R), R, mid(R, Bm), C, '#f4efdc'); quad(mid(T, Lf), C, mid(Lf, Bm), Lf, '#f4efdc'); quad(C, mid(R, Bm), Bm, mid(Lf, Bm), '#008080');
  c.strokeStyle = '#002b2b'; c.lineWidth = Math.max(1, 2 * s); c.beginPath(); c.moveTo(...T); c.lineTo(...R); c.lineTo(...Bm); c.lineTo(...Lf); c.closePath(); c.stroke();
  drawPawn(c, cx, cy + 4 * s, 70 * s);
  return ditherCanvas(cv, 6);
}

/** Built-in wallpapers (canvas). id: 'chadows' | 'pawns' | 'blueprint' | 'boardroom' */
export function wallpaperArt(id, { works = 0 } = {}) {
  const cv = document.createElement('canvas'); const c = cv.getContext('2d');
  if (id === 'chadows') {
    cv.width = 500; cv.height = 190; // transparent: the scheme's desktop colour shows through
    c.drawImage(logoArt(150), 6, 14);
    c.imageSmoothingEnabled = false;
    drawWordmark(c, 160, 112, 54, { shadow: 'rgba(0,0,0,.35)' });
    crispText(c, works ? `by Chadsoft  ·  ${works} works inside` : 'by Chadsoft', 163, 140, `500 14px ${FONT_BRAND}`, '#d8f0f0', {});
  } else if (id === 'pawns') {
    cv.width = cv.height = 64; c.fillStyle = '#0b3a5a'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#0f4a70'; c.fillRect(0, 0, 32, 32); c.fillRect(32, 32, 32, 32);
    const p16 = iconCanvas('start', 32); c.imageSmoothingEnabled = false; c.globalAlpha = 0.9; c.drawImage(p16, 0, 0); c.drawImage(p16, 32, 32);
  } else if (id === 'blueprint') {
    cv.width = cv.height = 48; c.fillStyle = '#12408c'; c.fillRect(0, 0, 48, 48); c.fillStyle = '#2a5cb0';
    for (let i = 0; i < 48; i += 12) { c.fillRect(i, 0, 1, 48); c.fillRect(0, i, 48, 1); } c.fillStyle = '#6f9be0'; c.fillRect(0, 0, 48, 1); c.fillRect(0, 0, 1, 48);
  } else if (id === 'boardroom') {
    cv.width = cv.height = 64; const a = '#6b3f1c', b = '#e8d5a8';
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { c.fillStyle = (x + y) & 1 ? a : b; c.fillRect(x * 32, y * 32, 32, 32); c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(x * 32, y * 32, 32, 1); c.fillRect(x * 32, y * 32, 1, 32); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(x * 32, y * 32 + 31, 32, 1); c.fillRect(x * 32 + 31, y * 32, 1, 32); }
  }
  return cv;
}

/** The beige monitor that frames previews in Display Properties (184×170, transparent screen hole at 16,17 152×112). */
export function monitorArt() {
  const cv = document.createElement('canvas'); cv.width = 184; cv.height = 170; const c = cv.getContext('2d');
  const R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  R(4, 4, 176, 138, '#000'); R(5, 5, 174, 136, '#d8d0b8'); R(5, 5, 174, 2, '#f8f4e4'); R(5, 5, 2, 136, '#f8f4e4'); R(177, 6, 2, 135, '#8c8468'); R(6, 139, 173, 2, '#8c8468');
  R(13, 14, 158, 118, '#8c8468'); R(14, 15, 157, 117, '#f8f4e4'); R(14, 15, 156, 116, '#000'); c.clearRect(16, 17, 152, 112);
  R(150, 134, 16, 3, '#8c8468'); R(140, 134, 4, 3, '#30c030'); R(20, 134, 40, 1, '#8c8468'); R(20, 136, 40, 1, '#8c8468');
  R(66, 142, 52, 8, '#000'); R(67, 142, 50, 7, '#b8b098'); R(40, 150, 104, 14, '#000'); R(41, 151, 102, 12, '#d8d0b8'); R(41, 151, 102, 2, '#f8f4e4'); R(41, 161, 102, 2, '#8c8468');
  return cv;
}

function iconCanvas(name, size) {
  const def = DEFS[name] || DEFS.file; const g = new Pix(size); def(g);
  if (!NO_OUTLINE.has(name)) g.outline(K);
  return g.toCanvas();
}

const EXT_ICON = {
  txt: 'file-text', log: 'file-text', nfo: 'file-text', diz: 'file-text', md: 'file-md', ini: 'file-ini', sys: 'file-ini', cfg: 'file-ini', inf: 'file-ini',
  bmp: 'file-image', jpg: 'file-image', jpeg: 'file-image', png: 'file-image', gif: 'file-image', ico: 'file-image', webp: 'file-image',
  exe: 'file-exe', com: 'file-exe', bat: 'file-bat', cmd: 'file-bat', url: 'file-url', htm: 'file-url', html: 'file-url', lnk: 'file-exe',
  mp4: 'file-video', avi: 'file-video', mov: 'file-video', webm: 'file-video', wav: 'file-audio', mp3: 'file-audio', ogg: 'file-audio', mid: 'file-audio',
  py: 'python', js: 'file-text', json: 'file-text', css: 'file-text', c: 'file-text', h: 'file-text',
};

export function createIcons() {
  const custom = new Map(); const cache = new Map();
  const canvasFor = (name, size) => {
    if (custom.has(name)) {
      const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
      try { custom.get(name)(c, size); } catch (e) { console.warn('[os.icons] draw failed for', name, e); return iconCanvas('file', size); }
      return cv;
    }
    return iconCanvas(DEFS[name] ? name : 'file', size);
  };
  const icons = {
    has(name) { return custom.has(name) || !!DEFS[name]; },
    names() { return [...new Set([...Object.keys(DEFS), ...custom.keys()])]; },
    url(name, size = 32) {
      if (typeof name === 'string' && /^(data:|\.{0,2}\/|https?:)/.test(name)) return name;
      size = size <= 16 ? 16 : size <= 32 ? 32 : size;
      const key = `${name}@${size}`; let u = cache.get(key);
      if (!u) { u = canvasFor(name, size <= 32 ? size : 32).toDataURL(); cache.set(key, u); }
      return u;
    },
    img(name, size = 32) {
      const el = document.createElement('img'); el.className = 'w95-icon'; el.alt = ''; el.draggable = false; el.width = size; el.height = size; el.src = icons.url(name, size);
      return el;
    },
    register(name, drawFn) { custom.set(name, drawFn); for (const k of [...cache.keys()]) if (k.startsWith(name + '@')) cache.delete(k); },
    forEntry(entry) {
      if (!entry) return 'file';
      if (entry.meta?.icon) return entry.meta.icon;
      if (entry.type === 'dir') return /^[A-Z]:\\?$/i.test(entry.path || '') ? 'drive-hd' : 'folder';
      return EXT_ICON[entry.ext] || 'file';
    },
    project(p, size = 32) {
      size = size <= 16 ? 16 : 32; const key = `proj:${p?.id || p?.name}@${size}`; let u = cache.get(key);
      if (!u) { u = projectTile(p, size).toDataURL(); cache.set(key, u); }
      return u;
    },
    /** canvas access for shell art (splash etc.) */
    canvas: canvasFor,
  };
  return icons;
}
