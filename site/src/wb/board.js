// The whiteboard's writing surface: two canvas faces (A = everything shipped, B = the day job), a marker
// stroke layer per side that persists in localStorage, and hit-testing for the sticky notes.
//
//   const board = createBoard({ projects, categories })
//   board.canvas.A / .B          the composited face canvases (wrap them in CanvasTextures)
//   board.onDirty = (side) => …  called whenever a face canvas changed and needs re-uploading
//   board.activate(side, reveal) make a side the one that takes input (re-renders it at that reveal)
//   board.setReveal(v)           0..1: how much of the headings / arrows / doodles has been drawn on (repaints
//                                only the rectangles of the elements that changed between the old value and v)
//   board.stats                  { full, part, px }: whole-face re-renders, partial repaints, pixels repainted partially
//   board.setFilter(color|null)  dim every sticky whose status dot is not this colour -> how many match
//   board.hit(x, y)              -> { kind: 'sticky', sticky } | { kind: 'flip' | 'legend' | 'next', … } | null   (canvas px, active side)
//   board.begin(tool, x, y) / board.extend(x, y) / board.end()     one marker or eraser stroke
//   board.wipe(frac) / board.wipeDone()                            sweep-clear the active side's strokes
//   board.drawCard(g, w, h, sticky)                                the enlarged hover card
//
// The map lives on a base layer (a cached still of background + stickies + title, plus the ink at the current
// reveal); strokes live on their own layer, so erasing can never touch the map. Only the active side keeps its
// working layers in memory.
import { INK, FONT, rng, mix, drawInk, inkBounds } from './ink.js';
import { W, H, buildA, buildB, fitText } from './map.js';
import { MARKER } from './doodles.js';

export { W, H };
export const TOOLS = { black: MARKER.ink, red: MARKER.red, blue: MARKER.blue, green: MARKER.green };
const TOOL_KEYS = Object.keys(TOOLS);
const PEN_W = 9, ERASE_W = 74;
const STORE = 'office.wb.strokes.';
const MAX_CHARS = 26000; // per side, in localStorage

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

function drawBackground(g, key) {
  const r = rng(key === 'A' ? 11 : 29);
  g.fillStyle = '#efece3'; g.fillRect(0, 0, W, H);
  // glassy diagonal sheen
  const sheen = g.createLinearGradient(0, H, W * 0.8, 0);
  sheen.addColorStop(0, 'rgba(255,255,255,0)'); sheen.addColorStop(0.34, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.4, 'rgba(255,255,255,0.32)'); sheen.addColorStop(0.47, 'rgba(255,255,255,0.05)');
  sheen.addColorStop(0.53, 'rgba(255,255,255,0.22)'); sheen.addColorStop(0.58, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sheen; g.fillRect(0, 0, W, H);
  // ghosts of everything that was ever erased
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < 26; i++) {
    const x = r() * W, y = r() * H, len = 120 + r() * 420, a = r() * 6.28;
    g.strokeStyle = `rgba(${r() > 0.5 ? '60,90,150' : '120,70,50'},${0.022 + r() * 0.022})`;
    g.lineWidth = 14 + r() * 50;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * len * 0.5 + (r() - 0.5) * 160, y + Math.sin(a) * len * 0.5 + (r() - 0.5) * 160, x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  // soft shading into the frame
  for (const [x0, y0, x1, y1] of [[0, 0, 0, 46], [0, H, 0, H - 46], [0, 0, 46, 0], [W, 0, W - 46, 0]]) {
    const e = g.createLinearGradient(x0, y0, x1, y1);
    e.addColorStop(0, 'rgba(96,74,50,0.2)'); e.addColorStop(1, 'rgba(96,74,50,0)');
    g.fillStyle = e; g.fillRect(0, 0, W, H);
  }
}

function drawSticky(g, s, dim) {
  const { w, h } = s, x = -w / 2, y = -h / 2;
  g.save();
  g.translate(s.x, s.y); g.rotate(s.rot);
  if (dim) g.globalAlpha = 0.2;
  g.fillStyle = 'rgba(70,45,20,0.2)'; rr(g, x + 3, y + 7, w + 1, h, 5); g.fill();           // shadow: the bottom edge has lifted
  g.fillStyle = s.fill; rr(g, x, y, w, h, 4); g.fill();
  g.fillStyle = s.band; g.fillRect(x + 1, y + 1, w - 2, 13);                                  // the glue strip
  if (s.curl) {                                                                              // dog-eared corner
    g.fillStyle = s.fold;
    g.beginPath(); g.moveTo(x + w - 20, y + h); g.lineTo(x + w, y + h - 18); g.lineTo(x + w - 17, y + h - 15); g.closePath(); g.fill();
  }
  g.strokeStyle = 'rgba(58,38,24,0.62)'; g.lineWidth = 2.2; rr(g, x, y, w, h, 4); g.stroke();
  if (s.tape) {
    g.fillStyle = 'rgba(255,255,255,0.62)'; g.strokeStyle = 'rgba(58,38,24,0.25)'; g.lineWidth = 1.5;
    g.save(); g.translate(0, y + 1); g.rotate(-0.06); g.fillRect(-26, -9, 52, 17); g.strokeRect(-26, -9, 52, 17); g.restore();
  }
  g.fillStyle = s.dot; g.beginPath(); g.arc(x + w - 12, y + 8, 5.6, 0, 6.283); g.fill();
  g.fillStyle = INK; g.strokeStyle = INK; g.lineWidth = 0.8;
  g.font = `${s.size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const lh = s.size * 0.98, y0 = 7 - ((s.lines.length - 1) * lh) / 2;
  for (let i = 0; i < s.lines.length; i++) { g.fillText(s.lines[i], 0, y0 + i * lh); g.strokeText(s.lines[i], 0, y0 + i * lh); }
  g.restore();
}

// --- stroke storage: "<tool><xxyy><xxyy>…" joined by ';' — half-resolution coords, two base-36 digits each ------
const enc = (v) => { const n = Math.max(0, Math.min(1295, Math.round(v / 2))); return (n < 36 ? '0' : '') + n.toString(36); };
function encode(list) {
  let parts = list.map((s) => s.tool + s.pts.map(enc).join(''));
  let size = parts.reduce((n, p) => n + p.length + 1, 0);
  while (size > MAX_CHARS && parts.length > 1) { size -= parts[0].length + 1; parts = parts.slice(1); list.shift(); }
  return parts.join(';');
}
function decode(str) {
  const out = [];
  for (const part of (str || '').split(';')) {
    if (part.length < 5) continue;
    const tool = part[0], pts = [];
    if (tool !== 'e' && !TOOL_KEYS[Number(tool)]) continue;
    for (let i = 1; i + 1 < part.length; i += 2) { const v = parseInt(part.slice(i, i + 2), 36); if (Number.isNaN(v)) break; pts.push(v * 2); }
    if (pts.length >= 2 && pts.length % 2 === 0) out.push({ tool, pts });
  }
  return out;
}
/** Ramer–Douglas–Peucker on a flat [x,y,…] list. */
function simplify(pts, eps) {
  const n = pts.length / 2;
  if (n < 3) return pts.slice();
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = pts[a * 2], ay = pts[a * 2 + 1], dx = pts[b * 2] - ax, dy = pts[b * 2 + 1] - ay, l2 = dx * dx + dy * dy;
    let worst = 0, wi = -1;
    for (let i = a + 1; i < b; i++) {
      // distance to the chord as a segment, not a line: a loop that closes on itself has a zero-length chord
      const px = pts[i * 2] - ax, py = pts[i * 2 + 1] - ay;
      const u = l2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
      const d = Math.hypot(px - u * dx, py - u * dy);
      if (d > worst) { worst = d; wi = i; }
    }
    if (worst > eps) { keep[wi] = 1; stack.push([a, wi], [wi, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i * 2], pts[i * 2 + 1]);
  return out;
}

export function createBoard({ projects, categories }) {
  const canvas = { A: mk(W, H), B: mk(W, H) };
  const cg = { A: canvas.A.getContext('2d'), B: canvas.B.getContext('2d') };
  const still = mk(W, H), sg = still.getContext('2d');   // background + stickies + always-on ink (re-drawn only on activate / filter)
  const base = mk(W, H), bg = base.getContext('2d');     // still + the ink at the current reveal
  const layer = mk(W, H), lg = layer.getContext('2d');   // the visitor's strokes
  const side = { A: buildA(bg, projects, categories), B: buildB(bg, projects) };
  for (const k of ['A', 'B']) for (const st of side[k].stickies) st.hit = { kind: 'sticky', sticky: st }; // hit-test results, made once
  for (const k of ['A', 'B']) for (const e of side[k].ink) e.bb = inkBounds(bg, e);                       // what each reveal-able element can touch
  const strokes = { A: [], B: [] };
  for (const k of ['A', 'B']) { try { strokes[k] = decode(localStorage.getItem(STORE + k)); } catch { /* private mode */ } }

  let active = null, reveal = 0, drawn = -1, cur = null, filter = null;
  const stats = { full: 0, part: 0, px: 0 };
  const board = {
    W, H, canvas, side, onDirty: null, stats,
    get active() { return active; },
    get reveal() { return reveal; },
    get filter() { return filter; },
    strokeCount: (k = active) => strokes[k].length,
    stickyById: (id) => side.A.stickies.find((s) => s.id === id) || side.B.stickies.find((s) => s.id === id) || null,
    sideOf: (id) => (side.A.stickies.some((s) => s.id === id) ? 'A' : side.B.stickies.some((s) => s.id === id) ? 'B' : null),
  };

  const dirty = (k) => board.onDirty?.(k);

  function renderStill() {
    const s = side[active];
    drawBackground(sg, active);
    for (const st of s.stickies) drawSticky(sg, st, filter && st.dot !== filter);
    drawInk(sg, s.fixed, 1);
  }
  function renderBase() {
    bg.drawImage(still, 0, 0);
    drawInk(bg, side[active].ink, reveal, true);
    drawn = reveal;
    stats.full++;
  }
  // A reveal step from a to b only changes the elements whose [t0, t1] window overlaps it: repaint their rectangles
  // (merged where they touch) from the still, instead of the whole 2048-wide face.
  const rects = [];
  function repaint(a, b) {
    const lo = Math.min(a, b), hi = Math.max(a, b), ink = side[active].ink;
    let n = 0;
    for (const e of ink) {
      if (!(e.t0 < hi && e.t1 > lo)) continue;
      const r = rects[n] || (rects[n] = [0, 0, 0, 0]);
      r[0] = Math.max(0, e.bb[0]); r[1] = Math.max(0, e.bb[1]); r[2] = Math.min(W, e.bb[2]); r[3] = Math.min(H, e.bb[3]);
      if (r[2] > r[0] && r[3] > r[1]) n++;
    }
    for (let again = n > 1; again;) {
      again = false;
      for (let i = 0; i < n && !again; i++) for (let j = i + 1; j < n; j++) {
        const p = rects[i], q = rects[j];
        if (p[0] > q[2] || q[0] > p[2] || p[1] > q[3] || q[1] > p[3]) continue;
        p[0] = Math.min(p[0], q[0]); p[1] = Math.min(p[1], q[1]); p[2] = Math.max(p[2], q[2]); p[3] = Math.max(p[3], q[3]);
        rects[j] = rects[n - 1]; rects[n - 1] = q; n--; again = true;
        break;
      }
    }
    for (let i = 0; i < n; i++) {
      const r = rects[i], w = r[2] - r[0], h = r[3] - r[1];
      bg.save();
      bg.beginPath(); bg.rect(r[0], r[1], w, h); bg.clip();
      bg.drawImage(still, r[0], r[1], w, h, r[0], r[1], w, h);
      drawInk(bg, ink, b, true, r);
      bg.restore();
      composite(r[0], r[1], w, h);
      stats.px += w * h;
    }
    drawn = b;
    if (n) stats.part++;
  }

  function strokeStyle(g, tool) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (tool === 'e') { g.globalCompositeOperation = 'destination-out'; g.strokeStyle = g.fillStyle = '#000'; g.lineWidth = ERASE_W; g.globalAlpha = 1; }
    else { g.globalCompositeOperation = 'source-over'; g.strokeStyle = g.fillStyle = TOOLS[TOOL_KEYS[Number(tool)]]; g.lineWidth = PEN_W; g.globalAlpha = 0.93; }
  }
  /** One smoothed piece of a stroke: from the previous midpoint, through the previous point, to the new midpoint. */
  function piece(g, pts, i) {
    const n = pts.length / 2;
    g.beginPath();
    if (n === 1) { g.arc(pts[0], pts[1], g.lineWidth / 2, 0, 6.283); g.fill(); return; }
    const x1 = pts[i * 2 - 2], y1 = pts[i * 2 - 1], x2 = pts[i * 2], y2 = pts[i * 2 + 1];
    if (i === 1) { g.moveTo(x1, y1); g.lineTo((x1 + x2) / 2, (y1 + y2) / 2); }
    else {
      const x0 = pts[i * 2 - 4], y0 = pts[i * 2 - 3];
      g.moveTo((x0 + x1) / 2, (y0 + y1) / 2); g.quadraticCurveTo(x1, y1, (x1 + x2) / 2, (y1 + y2) / 2);
    }
    if (i === n - 1) g.lineTo(x2, y2);
    g.stroke();
  }
  function whole(g, s) {
    strokeStyle(g, s.tool);
    const n = s.pts.length / 2;
    if (n === 1) { piece(g, s.pts, 0); return; }
    g.beginPath(); g.moveTo(s.pts[0], s.pts[1]);
    for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(s.pts[i * 2], s.pts[i * 2 + 1], (s.pts[i * 2] + s.pts[i * 2 + 2]) / 2, (s.pts[i * 2 + 1] + s.pts[i * 2 + 3]) / 2);
    g.lineTo(s.pts[n * 2 - 2], s.pts[n * 2 - 1]);
    g.stroke();
  }
  function resetStyle(g) { g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }

  function renderLayer() {
    lg.clearRect(0, 0, W, H);
    for (const s of strokes[active]) whole(lg, s);
    resetStyle(lg);
  }
  function composite(x = 0, y = 0, w = W, h = H) {
    x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y));
    w = Math.min(W - x, Math.ceil(w)); h = Math.min(H - y, Math.ceil(h));
    if (w <= 0 || h <= 0) return;
    const g = cg[active];
    g.drawImage(base, x, y, w, h, x, y, w, h);
    g.drawImage(layer, x, y, w, h, x, y, w, h);
    dirty(active);
  }
  function save() {
    try { localStorage.setItem(STORE + active, encode(strokes[active])); } catch { /* full or private: drawing still works */ }
  }

  board.activate = (k, v = reveal) => {
    if (active === k) return;
    if (cur) board.end();
    active = k; filter = null;
    reveal = Math.max(0, Math.min(1, v));
    renderStill(); renderBase(); renderLayer(); composite();
  };

  /** Dim every sticky whose status dot is not `color` (null clears). Returns how many match. */
  board.setFilter = (color) => {
    filter = color || null;
    renderStill(); renderBase(); composite();
    return filter ? side[active].stickies.filter((st) => st.dot === filter).length : side[active].stickies.length;
  };

  /** Reveal 0..1 of the drawn-on ink. Cheap to call every frame; re-renders only on a visible step. */
  board.setReveal = (v) => {
    v = Math.max(0, Math.min(1, v));
    reveal = v;
    if (drawn === v || (Math.abs(drawn - v) < 1 / 120 && v > 0 && v < 1)) return false;
    repaint(drawn, v);
    return true;
  };

  board.hit = (x, y) => {
    const s = side[active];
    for (let i = s.stickies.length - 1; i >= 0; i--) {
      const st = s.stickies[i], dx = x - st.x, dy = y - st.y, c = Math.cos(-st.rot), sn = Math.sin(-st.rot);
      if (Math.abs(dx) > st.w || Math.abs(dy) > st.h) continue;
      if (Math.abs(dx * c - dy * sn) <= st.w / 2 + 2 && Math.abs(dx * sn + dy * c) <= st.h / 2 + 2) return st.hit;
    }
    for (const hsp of s.hotspots) if (x >= hsp.x && x <= hsp.x + hsp.w && y >= hsp.y && y <= hsp.y + hsp.h) return hsp;
    return null;
  };
  /** Is (x, y) within `pad` px of this sticky's (rotated) rectangle? */
  board.near = (st, x, y, pad = 0) => {
    const dx = x - st.x, dy = y - st.y, c = Math.cos(-st.rot), sn = Math.sin(-st.rot);
    return Math.abs(dx * c - dy * sn) <= st.w / 2 + pad && Math.abs(dx * sn + dy * c) <= st.h / 2 + pad;
  };

  // --- drawing ------------------------------------------------------------------------------------------------
  /** tool: a key of TOOLS, or 'eraser'. */
  board.begin = (tool, x, y) => {
    if (cur) board.end();
    const t = tool === 'eraser' ? 'e' : String(Math.max(0, TOOL_KEYS.indexOf(tool)));
    cur = { tool: t, pts: [x, y] };
    strokeStyle(lg, t); piece(lg, cur.pts, 0); resetStyle(lg);
    const r = (t === 'e' ? ERASE_W : PEN_W) / 2 + 3;
    composite(x - r, y - r, r * 2, r * 2);
  };
  board.extend = (x, y) => {
    if (!cur) return 0;
    const p = cur.pts, n = p.length, lx = p[n - 2], ly = p[n - 1], d = Math.hypot(x - lx, y - ly);
    if (d < 3) return 0;
    p.push(x, y);
    strokeStyle(lg, cur.tool); piece(lg, p, n / 2); resetStyle(lg);
    const r = (cur.tool === 'e' ? ERASE_W : PEN_W) / 2 + 4;
    const ox = n >= 4 ? p[n - 4] : lx, oy = n >= 4 ? p[n - 3] : ly;
    const x0 = Math.min(x, lx, ox) - r, y0 = Math.min(y, ly, oy) - r;
    composite(x0, y0, Math.max(x, lx, ox) + r - x0, Math.max(y, ly, oy) + r - y0);
    return d;
  };
  board.end = () => {
    if (!cur) return;
    const s = cur; cur = null;
    const n = s.pts.length / 2;
    if (n > 1) {                                    // finish the tail
      strokeStyle(lg, s.tool); lg.beginPath();
      lg.moveTo((s.pts[n * 2 - 4] + s.pts[n * 2 - 2]) / 2, (s.pts[n * 2 - 3] + s.pts[n * 2 - 1]) / 2); lg.lineTo(s.pts[n * 2 - 2], s.pts[n * 2 - 1]); lg.stroke();
      resetStyle(lg);
    }
    s.pts = simplify(s.pts, 1.6);
    if (s.tool === 'e' && !strokes[active].some((q) => q.tool !== 'e')) { renderLayer(); composite(); return; } // nothing to erase: don't store it
    strokes[active].push(s);
    renderLayer(); composite();                      // settle on exactly what a reload will show
    save();
  };
  board.drawing = () => !!cur;

  /** Sweep-clear: erase everything left of frac (0..1) across the board. */
  board.wipe = (frac) => {
    const x = Math.round(W * Math.max(0, Math.min(1, frac)));
    lg.clearRect(0, 0, x, H);
    composite(0, 0, x + 2, H);
  };
  board.wipeDone = () => { strokes[active] = []; renderLayer(); composite(); save(); };

  // --- the enlarged card a sticky turns into on hover ---------------------------------------------------------------
  board.drawCard = (g, w, h, st) => {
    const p = st.p, BAR = 62;
    g.clearRect(0, 0, w, h);
    g.fillStyle = st.fill; g.fillRect(0, 0, w, h);
    g.fillStyle = st.band; g.fillRect(0, 0, w, BAR);
    g.fillStyle = st.fold; g.beginPath(); g.moveTo(w - 74, h); g.lineTo(w, h - 68); g.lineTo(w - 60, h - 54); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(58,38,24,0.8)'; g.lineWidth = 9; g.strokeRect(4.5, 4.5, w - 9, h - 9);
    g.textBaseline = 'middle'; g.fillStyle = INK; g.strokeStyle = INK;
    g.font = `40px ${FONT}`; g.textAlign = 'left'; g.fillText(p.id, 26, BAR / 2 + 3);
    // status, as written in the works list, with its dot
    let status = p.status;
    g.textAlign = 'right';
    if (g.measureText(status).width > w - 250) status = status.split(' / ')[0];
    g.fillText(status, w - 66, BAR / 2 + 3);
    g.fillStyle = st.dot; g.beginPath(); g.arc(w - 38, BAR / 2 + 2, 14, 0, 6.283); g.fill();
    g.strokeStyle = 'rgba(58,38,24,0.75)'; g.lineWidth = 3; g.stroke();
    // the full name
    const top = BAR + 10, bottom = h - 150;
    const fit = fitText(g, p.name, w - 60, bottom - top, [80, 74, 68, 62, 56, 50, 46, 42, 38], 1.0);
    g.font = `${fit.size}px ${FONT}`; g.textAlign = 'center'; g.fillStyle = INK; g.strokeStyle = INK; g.lineWidth = 1.8;
    const lh = fit.size, cy = (top + bottom) / 2 + 4, y0 = cy - ((fit.lines.length - 1) * lh) / 2;
    fit.lines.forEach((ln, i) => { g.fillText(ln, w / 2, y0 + i * lh); g.strokeText(ln, w / 2, y0 + i * lh); });
    // what it is
    const accent = mix(p.color, INK, 0.35);
    g.fillStyle = accent; g.strokeStyle = accent; g.lineWidth = 0.8;
    let size = 50;
    g.font = `${size}px ${FONT}`;
    while (g.measureText(p.type).width > w - 56 && size > 34) { size -= 2; g.font = `${size}px ${FONT}`; }
    g.fillText(p.type, w / 2, h - 112); g.strokeText(p.type, w / 2, h - 112);
    g.lineWidth = 4.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(w * 0.18, h - 78); g.quadraticCurveTo(w * 0.5, h - 71, w * 0.82, h - 79); g.stroke();
    g.fillStyle = mix(INK, st.fill, 0.22); g.font = `36px ${FONT}`;
    g.fillText('click for the whole story', w / 2 - 16, h - 40);
  };

  board.dispose = () => { for (const c of [canvas.A, canvas.B, still, base, layer]) c.width = c.height = 0; };

  // B is rendered once up front (pencilled in, not inked yet) so the back of the board is never blank,
  // then A becomes the working side.
  board.activate('B', 0);
  board.activate('A', 0);
  return board;
}
