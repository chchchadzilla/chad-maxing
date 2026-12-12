// Hand-drawn vector ink for the whiteboard canvas.
// Everything is a list of "elements" (strokes, fills, text) with a [t0, t1] window, so the whole drawing can be
// rendered at any reveal value 0..1 and the marker lines appear to draw themselves on.
export const INK = '#3a2618';
export const FONT = '"Patrick Hand", "Comic Sans MS", cursive';

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909), (s ^= s >>> 16) >>> 0) / 4294967296);
}

export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

const hex2 = (v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
/** Mix two #rrggbb colours. */
export function mix(a, b, t) {
  const A = rgb(a), B = rgb(b);
  return '#' + hex2(A[0] + (B[0] - A[0]) * t) + hex2(A[1] + (B[1] - A[1]) * t) + hex2(A[2] + (B[2] - A[2]) * t);
}

/**
 * Sample a path through points into a dense polyline with a little hand wobble.
 * opts: { closed, sharp (straight segments, keeps corners), step, wob, rnd }
 * -> { xy: Float32Array, cum: Float32Array, len }
 */
export function spline(pts, { closed = false, sharp = false, step = 7, wob = 1.2, rnd = Math.random } = {}) {
  const n = pts.length, raw = [];
  const at = (i) => (closed ? pts[((i % n) + n) % n] : pts[i < 0 ? 0 : i >= n ? n - 1 : i]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const k = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      if (sharp) { raw.push(p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t); continue; }
      const t2 = t * t, t3 = t2 * t;
      raw.push(
        0.5 * (2 * p1[0] + (p2[0] - p0[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (p2[1] - p0[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3));
    }
  }
  const last = closed ? pts[0] : pts[n - 1];
  raw.push(last[0], last[1]);
  const m = raw.length / 2;
  const xy = new Float32Array(raw.length), cum = new Float32Array(m);
  const ph1 = rnd() * 6.283, ph2 = rnd() * 6.283, f1 = 0.05 + rnd() * 0.03, f2 = 0.013 + rnd() * 0.01;
  let d = 0;
  for (let i = 0; i < m; i++) {
    const x = raw[i * 2], y = raw[i * 2 + 1];
    if (i) d += Math.hypot(x - raw[i * 2 - 2], y - raw[i * 2 - 1]);
    const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1);
    let tx = raw[b * 2] - raw[a * 2], ty = raw[b * 2 + 1] - raw[a * 2 + 1];
    const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const w = wob * (Math.sin(d * f1 + ph1) * 0.5 + Math.sin(d * f2 + ph2));
    xy[i * 2] = x - ty * w; xy[i * 2 + 1] = y + tx * w;
  }
  let len = 0;
  for (let i = 1; i < m; i++) { len += Math.hypot(xy[i * 2] - xy[i * 2 - 2], xy[i * 2 + 1] - xy[i * 2 - 1]); cum[i] = len; }
  return { xy, cum, len };
}

/** Points for a hand-drawn loop: goes a little past a full turn and drifts, like a marker circle. */
export function loopPts(cx, cy, rx, ry = rx, { rnd = Math.random, over = 0.5, n = 12, start = -2.2 } = {}) {
  const out = [], total = Math.PI * 2 + over, k = Math.ceil(n * (total / (Math.PI * 2)));
  const drift = 0.9 + rnd() * 0.06;
  for (let i = 0; i <= k; i++) {
    const a = start + (i / k) * total, r = 1 + (drift - 1) * (i / k) + (rnd() - 0.5) * 0.035;
    out.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]);
  }
  return out;
}

export function tracePath(g, P, frac = 1) {
  const { xy, cum, len } = P, lim = len * frac, n = cum.length;
  g.moveTo(xy[0], xy[1]);
  for (let i = 1; i < n; i++) {
    if (cum[i] <= lim) g.lineTo(xy[i * 2], xy[i * 2 + 1]);
    else {
      const seg = cum[i] - cum[i - 1], t = seg > 0 ? (lim - cum[i - 1]) / seg : 0;
      g.lineTo(xy[i * 2 - 2] + (xy[i * 2] - xy[i * 2 - 2]) * t, xy[i * 2 - 1] + (xy[i * 2 + 1] - xy[i * 2 - 1]) * t);
      break;
    }
  }
}

// --- elements ------------------------------------------------------------------
/** Stroke element. */
export const S = (P, c, w, t0 = -1, t1 = -0.5) => ({ k: 's', P, c, w, t0, t1 });
/** Filled shape (fades in). */
export const F = (P, c, t0 = -1, t1 = -0.5, a = 1) => ({ k: 'f', P, c, a, t0, t1 });
/** Text (wipes on left to right). opts: { align, rot, bold (extra stroke width), font } */
export const Tx = (text, x, y, size, c, t0 = -1, t1 = -0.5, o = {}) => ({ k: 't', text, x, y, size, c, t0, t1, align: o.align || 'left', rot: o.rot || 0, bold: o.bold || 0, mw: null });

/** Arrow along points: shaft then two head strokes. Returns elements. */
export function arrow(pts, c, w, t0, t1, { rnd = Math.random, head = 24, wob = 1.4, sharp = false } = {}) {
  const P = spline(pts, { rnd, wob, sharp });
  const n = P.cum.length, i = Math.max(0, n - 4);
  const ex = P.xy[n * 2 - 2], ey = P.xy[n * 2 - 1];
  const a = Math.atan2(ey - P.xy[i * 2 + 1], ex - P.xy[i * 2]);
  const th = t0 + (t1 - t0) * 0.72, tm = t0 + (t1 - t0) * 0.86;
  const h = (da) => spline([[ex - Math.cos(a + da) * head, ey - Math.sin(a + da) * head], [ex, ey]], { rnd, wob: 0.5 });
  return [S(P, c, w, t0, th), S(h(0.5), c, w, th, tm), S(h(-0.5), c, w, tm, t1)];
}

/**
 * Turn a doodle spec (list of strokes in local units) into elements at (x, y) scaled by s.
 * stroke: { p: [[x,y]...], closed, sharp, c (stroke colour), w, fill, fa (fill alpha), wob }
 * Strokes are drawn one after another across [t0, t1], weighted by length.
 */
export function emit(strokes, x, y, s, t0, t1, { rnd = Math.random, c = INK, w = 4, rot = 0 } = {}) {
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const built = strokes.map((st) => {
    const pts = st.p.map(([px, py]) => [x + (px * cr - py * sr) * s, y + (px * sr + py * cr) * s]);
    return { st, P: spline(pts, { closed: !!st.closed, sharp: !!st.sharp, rnd, wob: st.wob ?? 0.9, step: 5 }) };
  });
  const total = built.reduce((a, b) => a + b.P.len, 0) || 1;
  const out = [];
  let acc = 0;
  for (const { st, P } of built) {
    const a = t0 + (t1 - t0) * (acc / total); acc += P.len;
    const b = t0 + (t1 - t0) * (acc / total);
    if (st.fill) out.push(F(P, st.fill, a, b, st.fa ?? 1));
    if (st.c !== null) out.push(S(P, st.c || c, (st.w || w) * (st.ws === false ? 1 : Math.max(0.75, Math.min(1.3, s))), a, b));
  }
  return out;
}

const PENCIL = '#7f8794';

/**
 * The rectangle an element can ever touch, as [x0, y0, x1, y1] in canvas px (g is only used to measure text).
 * Lets a reveal step repaint just the elements that changed instead of the whole face.
 */
export function inkBounds(g, e) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  if (e.k === 't') {
    g.font = `${e.size}px ${FONT}`;
    if (e.mw == null) e.mw = g.measureText(e.text).width;
    const lx = (e.align === 'center' ? -e.mw / 2 : e.align === 'right' ? -e.mw : 0) - 8, c = Math.cos(e.rot), s = Math.sin(e.rot);
    for (const [px, py] of [[lx, -e.size], [lx + e.mw + 16, -e.size], [lx, e.size], [lx + e.mw + 16, e.size]]) {
      const x = e.x + px * c - py * s, y = e.y + px * s + py * c;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  } else {
    const xy = e.P.xy;
    for (let i = 0; i < xy.length; i += 2) {
      if (xy[i] < x0) x0 = xy[i]; if (xy[i] > x1) x1 = xy[i]; if (xy[i + 1] < y0) y0 = xy[i + 1]; if (xy[i + 1] > y1) y1 = xy[i + 1];
    }
  }
  const pad = (e.k === 's' ? e.w / 2 : 0) + 4;
  return [Math.floor(x0 - pad), Math.floor(y0 - pad), Math.ceil(x1 + pad), Math.ceil(y1 + pad)];
}

/**
 * Draw elements at a reveal value. Elements with t1 <= reveal are complete.
 * With `pencil`, anything not inked yet shows as a faint pencil under-drawing (the plan the marker then traces).
 * With `box` ([x0, y0, x1, y1]), elements whose bounds (e.bb) miss it are skipped: the caller has clipped to that box.
 */
export function drawInk(g, els, reveal, pencil = false, box = null) {
  const out = (e) => box !== null && e.bb !== undefined && (e.bb[0] >= box[2] || e.bb[2] <= box[0] || e.bb[1] >= box[3] || e.bb[3] <= box[1]);
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (pencil && reveal < 1) {
    g.globalAlpha = 0.3; g.strokeStyle = PENCIL; g.fillStyle = PENCIL;
    for (const e of els) {
      if (reveal >= e.t1 || e.k === 'f' || out(e)) continue;
      if (e.k === 's') { g.lineWidth = Math.min(2.2, e.w * 0.42); g.beginPath(); tracePath(g, e.P, 1); g.stroke(); }
      else {
        g.font = `${e.size}px ${FONT}`; g.textAlign = e.align; g.textBaseline = 'middle';
        if (e.rot) { g.save(); g.translate(e.x, e.y); g.rotate(e.rot); g.fillText(e.text, 0, 0); g.restore(); }
        else g.fillText(e.text, e.x, e.y);
      }
    }
    g.globalAlpha = 1;
  }
  for (const e of els) {
    const l = reveal >= e.t1 ? 1 : reveal <= e.t0 ? 0 : (reveal - e.t0) / (e.t1 - e.t0);
    if (l <= 0 || out(e)) continue;
    if (e.k === 's') {
      g.strokeStyle = e.c; g.lineWidth = e.w;
      if (e.dash) g.setLineDash(e.dash);
      g.beginPath(); tracePath(g, e.P, l); g.stroke();
      if (e.dash) g.setLineDash([]);
    } else if (e.k === 'f') {
      g.globalAlpha = l * e.a; g.fillStyle = e.c;
      g.beginPath(); tracePath(g, e.P, 1); g.closePath(); g.fill();
      g.globalAlpha = 1;
    } else {
      g.font = `${e.size}px ${FONT}`; g.textAlign = e.align; g.textBaseline = 'middle';
      if (e.mw == null) e.mw = g.measureText(e.text).width;
      g.save();
      g.translate(e.x, e.y);
      if (e.rot) g.rotate(e.rot);
      if (l < 1) {
        const x0 = e.align === 'center' ? -e.mw / 2 : e.align === 'right' ? -e.mw : 0;
        g.beginPath(); g.rect(x0 - 6, -e.size, (e.mw + 12) * l, e.size * 2); g.clip();
      }
      g.fillStyle = e.c; g.fillText(e.text, 0, 0);
      if (e.bold) { g.strokeStyle = e.c; g.lineWidth = e.bold; g.strokeText(e.text, 0, 0); }
      g.restore();
    }
  }
}
