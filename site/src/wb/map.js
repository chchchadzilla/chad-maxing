// Lays out both sides of the whiteboard from the works list (the only data source: site/data/projects.js).
//   Side A: every work that is not in the Fortuity category, as clusters of sticky notes under marker headings.
//   Side B: the Fortuity works as a flow of how the firm runs.
// Output per side: { stickies, ink (reveal-able headings / arrows / doodles), fixed (always-on ink), hotspots }.
// Coordinates are canvas pixels on a W x H board face.
import { INK, FONT, rng, hash, mix, spline, loopPts, S, Tx, arrow, emit } from './ink.js';
import * as D from './doodles.js';

export const W = 2048, H = 1347;
const PAPER = '#fff8e6';
const RED = D.MARKER.red, BLUE = D.MARKER.blue;

// What gets written on the sticky when the full name will not fit. Hover shows the real name.
const SHORT = {
  'CK-002': 'ConversaTrait Site', 'CK-006': 'C-C-C-COOL|ASSAPP', 'CK-007': 'chad code CLI', 'CK-009': 'Agentic RAG Toolkit', 'CK-010': 'Swarm-Boss',
  'CK-011': 'Chomfy Nodes', 'CK-013': 'openclaw codestats', 'CK-014': 'Handy Dictation', 'CK-016': 'Client Review Memo',
  'CK-017': 'Findings Call Script', 'CK-018': 'Cover Letter Converter', 'CK-025': 'Build-Effort Receipts',
  'CK-037': 'Robot Librarian', 'CK-038': 'Suno Down|loaderist', 'CK-039': 'What Tab Is Playing Music?', 'CK-040': 'Bluetooth Fixer',
  'CK-043': 'myname|sucks|.com', 'CK-044': 'Chad Keith Portfolio', 'CK-045': 'Partner Portfolio', 'CK-046': 'Black Light Group',
  'CK-049': 'Racing Team Site', 'CK-050': 'PI Fleet Self-Defense', 'CK-051': 'M365 Tenant Reclamation', 'CK-053': 'Intuit ATO Forensics',
  'CK-054': 'Clean-Room VPS Rebuild', 'CK-055': 'Numba Dark-Pool', 'CK-056': 'Combina|torial LoRA', 'CK-057': '4TB Backup Scripts',
  'CK-094': 'FOCAL Wearable', 'CK-096': 'JobLarp', 'CK-097': 'Chalendar', 'CK-098': 'Project Apex', 'CK-099': 'goBrr / BrrOS',
  'CK-101': 'TenTenTen Twenty', 'CK-102': 'Antiqueasy|.com', 'CK-103': 'AutoUnder|StandLips', 'CK-105': 'autodeploy website|boy 5000',
  'CK-058': 'Private Intelligence Fleet', 'CK-059': 'Atlas Blueprint', 'CK-060': 'Fortuity Plus (Tuity)', 'CK-061': 'Canon Ledger',
  'CK-062': 'The Engine', 'CK-063': 'Progress Report Engine', 'CK-064': 'Client Intake Portal', 'CK-065': 'Reconciliation Inquiries',
  'CK-066': 'AI Approvals Board', 'CK-068': 'Billing Integrity Audit', 'CK-069': 'Weekly & Monday Briefs', 'CK-071': 'Fortuity Forward',
  'CK-072': 'Employee Guide Automation', 'CK-073': 'Service Agreement Autopilot', 'CK-074': 'Collections Cockpit',
  'CK-075': 'SPA Talking Points', 'CK-076': 'SOW Generator', 'CK-077': 'Estate Transition Suite', 'CK-078': 'ExporTeams',
  'CK-079': 'TexPorm', 'CK-080': 'Vision-OCR Ingestion', 'CK-081': 'Executive Email RAG', 'CK-082': 'Fortuity Website',
  'CK-083': 'Android TV Rebrand', 'CK-084': 'MSP Exit Audit', 'CK-085': 'Weekly Chad Tracker', 'CK-086': 'Tax Season Pulse',
  'CK-088': 'Planner Bulk Import', 'CK-089': 'SharePoint Redesign', 'CK-091': 'SEC Filings Pipeline',
  'CK-092': 'Bookkeeping & Metronome', 'CK-093': 'Twilio Wake-Call',
};

const HEAD_A = {
  flagship: 'FLAGSHIP AI', agents: 'AGENTS & DEV TOOLS', skills: 'CLAUDE SKILLS', leadgen: 'LEAD GEN', discord: 'DISCORD & MEETINGS',
  utils: 'BROWSER & UTILITIES', web: 'WEBSITES', security: 'SECURITY & INFRA', labs: 'THE LAB',
};
const SIZES_A = [40, 38, 36, 34, 32, 30, 28, 26, 24];
const COLS_A = [['flagship', 'leadgen', 'agents', 'discord'], ['skills', 'utils', 'web'], ['security', 'labs']];

// Side B: how the firm runs. Grouped from each work's description.
const FLOW = [
  { key: 'intake', title: 'INTAKE', color: '#2f6fd6', ids: ['CK-082', 'CK-064', 'CK-080', 'CK-062', 'CK-075', 'CK-076'] },
  { key: 'desk', title: 'CLIENT DESK', color: '#2a8f60', ids: ['CK-067', 'CK-073', 'CK-090', 'CK-065', 'CK-077', 'CK-088'] },
  { key: 'billing', title: 'ENGAGEMENT & BILLING', color: '#b07a1e', ids: ['CK-061', 'CK-068', 'CK-074', 'CK-092'] },
  { key: 'reporting', title: 'REPORTING', color: '#c63f86', ids: ['CK-063', 'CK-069', 'CK-070', 'CK-071', 'CK-085', 'CK-086'] },
];
const BASE = [
  { key: 'security', title: 'SECURITY & INFRASTRUCTURE', color: '#8c2f39', ids: ['CK-058', 'CK-059', 'CK-081', 'CK-066', 'CK-084'] },
  { key: 'tools', title: 'INTERNAL TOOLS', color: '#2c8e9c', ids: ['CK-060', 'CK-078', 'CK-079', 'CK-083', 'CK-087', 'CK-089', 'CK-072', 'CK-091', 'CK-093'] },
];

export function statusColor(status) {
  if (/Production|Live/.test(status)) return '#2e9c6a';
  if (/Open-Source/.test(status)) return '#3b7de0';
  if (/Prototype|Spec|Sandbox|Staging/.test(status)) return '#e08a1e';
  return '#8d7b68';
}
export const LEGEND = [['#2e9c6a', 'live'], ['#3b7de0', 'open source'], ['#8d7b68', 'internal'], ['#e08a1e', 'prototype']];

const autoShort = (name) => name.replace(/\s*\([^)]*\)/g, '').trim() || name;

/**
 * Split text into pieces the wrapper may break between. Spaces always break. With `soft`, so do '|' hints,
 * hyphens in long words and camelCase humps; `hy` means a hyphen is written where the line breaks.
 */
function tokens(text, soft) {
  const out = [];
  for (const word of text.split(/\s+/)) {
    if (!word) continue;
    let segs = soft ? word.split('|') : [word.replace(/\|/g, '')];
    segs = segs.flatMap((sg) => (sg.length > 9 && sg.includes('-') ? sg.split(/(?<=-)/) : [sg]));
    if (soft) segs = segs.flatMap((sg) => (sg.length >= 9 ? sg.split(/(?<=[a-z])(?=[A-Z])/) : [sg]));
    let first = true, prev = '';
    for (const sg of segs) {
      if (!sg) continue;
      out.push({ t: sg, glue: !first, hy: !first && !/-$/.test(prev) && !/^[./]/.test(sg) });
      first = false; prev = sg;
    }
  }
  return out;
}

/** Wrap + shrink text to fit a box. Returns { size, lines }. A hyphenated break is only taken when it buys real size. */
export function fitText(g, text, maxW, maxH, sizes, lhK = 0.98, keep = 34) {
  const wrap = (size, toks, force) => {
    g.font = `${size}px ${FONT}`;
    const lines = [];
    let line = '';
    for (const { t, glue, hy } of toks) {
      let word = t;
      if (!force && g.measureText(word).width > maxW) return null;
      while (force && g.measureText(word).width > maxW && word.length > 2) { // hard-break a monster word
        let k = word.length - 1;
        while (k > 1 && g.measureText(word.slice(0, k) + '-').width > maxW) k--;
        if (line) { lines.push(line); line = ''; }
        lines.push(word.slice(0, k) + '-'); word = word.slice(k);
      }
      const cand = line ? line + (glue ? '' : ' ') + word : word;
      if (g.measureText(cand).width <= maxW) line = cand;
      else {
        if (line) {
          if (glue && hy) { if (!force && g.measureText(line + '-').width > maxW) return null; line += '-'; }
          lines.push(line);
        }
        line = word;
      }
    }
    if (line) lines.push(line);
    return lines;
  };
  const fit = (toks) => {
    for (const size of sizes) {
      const lines = wrap(size, toks, false);
      if (lines && lines.length * size * lhK <= maxH) return { size, lines };
    }
    return null;
  };
  const plain = fit(tokens(text, false)), soft = fit(tokens(text, true));
  if (soft && (!plain || (plain.size < keep && soft.size >= plain.size + 4))) return soft;
  if (plain) return plain;
  const size = sizes[sizes.length - 1];
  const lines = wrap(size, tokens(text, true), true), max = Math.max(1, Math.floor(maxH / (size * lhK)));
  if (lines.length > max) { lines.length = max; lines[max - 1] = lines[max - 1].replace(/.{0,2}$/, '…'); }
  return { size, lines };
}

function makeSticky(g, p, cx, cy, w, h, sizes, tintFrom) {
  const r = rng(hash(p.id) ^ 0x9e37);
  const base = tintFrom || p.color;
  const fill = mix(base, PAPER, 0.6 + r() * 0.1);
  const fit = fitText(g, SHORT[p.id] || autoShort(p.name), w - 16, h - 22, sizes);
  return {
    id: p.id, p, x: cx + (r() - 0.5) * 10, y: cy + (r() - 0.5) * 9, w, h, rot: (r() - 0.5) * 0.15,
    fill, band: mix(fill, base, 0.2), fold: mix(fill, INK, 0.2), lines: fit.lines, size: fit.size,
    dot: statusColor(p.status), curl: r() > 0.55, tape: r() > 0.86,
  };
}

function textW(g, text, size) { g.font = `${size}px ${FONT}`; return g.measureText(text).width; }

/** Marker heading with squiggle underline and (optionally) a circled count. Returns the x where it ends. */
function heading(g, els, text, count, x, y, color, t0, maxW, rnd, { size = 50, num = null } = {}) {
  let x0 = x;
  if (num != null) {
    els.push(S(spline(loopPts(x + 24, y + 30, 23, 23, { rnd, over: 0.45 }), { rnd, wob: 0.6 }), color, 4.5, t0, t0 + 0.035));
    els.push(Tx(String(num), x + 24, y + 31, 38, color, t0 + 0.02, t0 + 0.04, { align: 'center', bold: 1.4 }));
    x0 = x + 60;
  }
  const extra = (count != null ? 64 : 0) + (x0 - x);
  let sz = size, tw = textW(g, text, sz);
  while (tw + extra > maxW && sz > 30) { sz -= 2; tw = textW(g, text, sz); }
  els.push(Tx(text, x0, y + 30, sz, color, t0 + 0.02, t0 + 0.1, { bold: 1.7 }));
  els.push(S(spline([[x0 - 2, y + 57], [x0 + tw * 0.33, y + 60], [x0 + tw * 0.66, y + 55], [x0 + tw + 4, y + 58]], { rnd, wob: 1.6 }), color, 5, t0 + 0.09, t0 + 0.125));
  let end = x0 + tw + 10;
  if (count != null) {
    const cx = x0 + tw + 38;
    els.push(S(spline(loopPts(cx, y + 29, 22, 21, { rnd, over: 0.5 }), { rnd, wob: 0.6 }), color, 4, t0 + 0.11, t0 + 0.14));
    els.push(Tx(String(count), cx, y + 30, 34, color, t0 + 0.125, t0 + 0.15, { align: 'center', bold: 1.2 }));
    end = cx + 30;
  }
  return end;
}

/** Status key. Each entry is also a hotspot: tapping a dot filters the stickies to that status. */
function legend(els, hotspots, x, y, size = 27) {
  let cx = x;
  for (const [c, label] of LEGEND) {
    const w = 24 + label.length * size * 0.44;
    els.push({ k: 'f', P: spline(Array.from({ length: 8 }, (_, i) => [cx + 9 + Math.cos(i * 0.785) * 10, y + Math.sin(i * 0.785) * 10]), { closed: true, wob: 0 }), c, a: 1, t0: -1, t1: -0.5 });
    els.push(Tx(label, cx + 25, y + 1, size, INK));
    hotspots.push({ kind: 'legend', color: c, label, x: cx - 8, y: y - 24, w: w + 16, h: 48 });
    cx += w + 22;
  }
  return cx;
}

// =================================================================================================
export function buildA(g, PROJECTS, CATEGORIES) {
  const rnd = rng(1977);
  const ink = [], fixed = [], stickies = [], hotspots = [];
  const cats = CATEGORIES.filter((c) => c.slug !== 'fortuity');
  const works = (slug) => PROJECTS.filter((p) => p.catSlug === slug);
  const total = cats.reduce((n, c) => n + works(c.slug).length, 0), other = PROJECTS.length - total;

  const SW = 164, SH = 114, PX = 172, PY = 124, HH = 62, GAP = 18, TOP = 124;
  const colX = [30, 774, 1502], colN = [4, 4, 3];
  const lists = COLS_A.map((l) => l.filter((s) => cats.some((c) => c.slug === s)));
  for (const c of cats) if (!lists.some((l) => l.includes(c.slug))) lists[2].push(c.slug); // a category this layout has not met yet
  const order = lists.flat();
  const cl = {};

  lists.forEach((list, ci) => {
    let y = TOP;
    const x = colX[ci], n = colN[ci];
    for (const slug of list) {
      const cat = cats.find((c) => c.slug === slug), ps = works(slug);
      const color = mix(cat.color, INK, 0.18), t0 = 0.02 + order.indexOf(slug) * 0.07;
      const inline = ps.length <= 2 && n >= 4 && y > TOP;
      const c = { slug, x, n, color, cat, free: [], t0 };
      if (inline) {
        const rowY = y + 32;
        c.headY = rowY + 14; c.rowsY = rowY; c.rows = 1; c.inline = true;
        ps.forEach((p, k) => stickies.push(makeSticky(g, p, x + (n - ps.length + k) * PX + SW / 2, rowY + SH / 2, SW, SH, SIZES_A)));
        c.headEnd = heading(g, ink, HEAD_A[slug] || cat.name.toUpperCase(), ps.length, x + 4, c.headY, color, t0, (n - ps.length) * PX - 12, rnd);
        y = rowY + PY + GAP;
      } else {
        c.headY = y; c.rowsY = y + HH; c.rows = Math.ceil(ps.length / n);
        ps.forEach((p, k) => stickies.push(makeSticky(g, p, x + (k % n) * PX + SW / 2, c.rowsY + Math.floor(k / n) * PY + SH / 2, SW, SH, SIZES_A)));
        for (let k = ps.length; k < c.rows * n; k++) c.free.push([x + (k % n) * PX + SW / 2, c.rowsY + Math.floor(k / n) * PY + SH / 2]);
        c.headEnd = heading(g, ink, HEAD_A[slug] || cat.name.toUpperCase(), ps.length, x + 4, y, color, t0, n * PX - 12, rnd);
        y = c.rowsY + c.rows * PY + GAP;
      }
      c.endY = y;
      cl[slug] = c;
    }
  });
  const find = (re) => stickies.find((s) => re.test(s.p.name));

  // --- title band (always on) ---------------------------------------------------------------------
  const title = 'everything I’ve shipped';
  const tw = textW(g, title, 94);
  fixed.push(Tx(title, 42, 62, 94, INK, -1, -0.5, { bold: 2.6 }));
  fixed.push(S(spline([[40, 111], [40 + tw * 0.4, 106], [40 + tw * 0.75, 112], [46 + tw, 105]], { rnd, wob: 1.4 }), RED, 6));
  fixed.push(...emit(D.stickGuy, 64 + tw, 20, 0.74, -1, -0.5, { rnd }));
  const l1 = `${total} on this side`, l2 = `${other} more on the back`, w1 = textW(g, l1, 46), w2 = textW(g, l2, 38);
  fixed.push(Tx(l1, 2010, 42, 46, INK, -1, -0.5, { align: 'right', bold: 1 }));
  fixed.push(Tx(l2, 2010, 88, 38, RED, -1, -0.5, { align: 'right', bold: 0.8 }));
  const fx = 2010 - w2 - 58;
  fixed.push(...emit(D.flipArrow, fx, 64, 0.62, -1, -0.5, { rnd }));
  if (total === 69) fixed.push(Tx('nice.', 2010 - w1 - 16, 30, 30, RED, -1, -0.5, { rot: -0.2, align: 'right' }));
  // Tuity, the day job's pawn, tips the visitor off about the other side
  const px = fx - 142;
  fixed.push(...emit(D.pawn, px, 10, 0.98, -1, -0.5, { rnd }));
  fixed.push(Tx('psst.', px + 66, 74, 34, INK, -1, -0.5, { rot: -0.06 }));
  hotspots.push({ kind: 'flip', x: px - 8, y: 6, w: 2018 - px + 8, h: 112 });
  const lx = 92 + tw + 62;
  legend(fixed, hotspots, lx, 92, 26);
  fixed.push(Tx('tap a dot to filter', lx + 2, 46, 26, mix(INK, '#ffffff', 0.42), -1, -0.5, { rot: -0.015 }));

  // --- doodles + arrows (drawn on as the visitor walks up) ------------------------------------------
  const tD = 0.62; // doodles start after the headings
  if (cl.flagship) {
    const c = cl.flagship;
    ink.push(...emit(D.sharkFin, Math.max(c.headEnd + 60, c.x + 2 * PX + 62), c.headY - 9, 0.8, tD, tD + 0.08, { rnd }));
    const first = stickies.find((s) => s.p.catSlug === 'flagship');
    if (first) ink.push(S(spline(loopPts(first.x, first.y, SW / 2 + 11, SH / 2 + 9, { rnd, over: 0.55, start: -2.6 }), { rnd, wob: 1.2 }), RED, 5.5, 0.9, 0.98));
  }
  const shark = find(/^SharkSale$/), leads = find(/^SharkLeads/);
  if (shark && leads && cl.leadgen?.inline) {
    const y0 = shark.y + SH / 2 + 4, y1 = leads.y - SH / 2 - 5;
    ink.push(...arrow([[shark.x + 26, y0], [shark.x + 36, (y0 + y1) / 2], [leads.x + 22, y1]], cl.leadgen.color, 5, tD + 0.04, tD + 0.1, { rnd, head: 15, wob: 0.6 }));
    const note = 'same shark, new pond', room = (cl.skills ? cl.skills.x - 52 : W) - (shark.x + 56);
    let sz = 30; while (sz > 22 && textW(g, note, sz) > room) sz -= 1;
    ink.push(Tx(note, shark.x + 56, (y0 + y1) / 2 - 1, sz, cl.leadgen.color, tD + 0.08, tD + 0.14));
  }
  if (cl.agents) {
    const f = cl.agents.free;
    if (f[0]) ink.push(...emit(D.bolt, f[0][0] - 30, f[0][1] - 50, 0.98, tD + 0.1, tD + 0.16, { rnd, rot: 0.08 }));
    if (f[1]) ink.push(...emit(D.robot, f[1][0] - 44, f[1][1] - 52, 1.02, tD + 0.13, tD + 0.21, { rnd, rot: -0.05 }));
  }
  if (cl.agents && cl.skills) { // skills feed the agents: down the gutter, hooking into the agents heading
    const gx = cl.skills.x - 34, a = cl.agents, s = cl.skills;
    ink.push(...arrow([[gx + 22, s.rowsY + 6], [gx + 4, s.rowsY + 110], [gx + 2, a.headY - 60], [gx - 8, a.headY + 10], [Math.max(a.headEnd + 26, gx - 96), a.headY + 31]], s.color, 5.5, tD + 0.16, tD + 0.27, { rnd, head: 22 }));
    ink.push(Tx('skills feed the agents', gx + 23, (s.rowsY + a.headY) / 2 + 30, 28, s.color, tD + 0.24, tD + 0.31, { rot: -Math.PI / 2, align: 'center' }));
  }
  if (cl.labs && cl.web) { // some experiments make it out: down the other gutter, along the websites heading
    const l = cl.labs, w = cl.web, gx = l.x - 20, yh = w.headY + 40;
    if (l.rowsY < w.headY - 80) {
      const ex = Math.max(w.headEnd + 30, gx - 470);
      ink.push(...arrow([[gx + 16, l.rowsY + 20], [gx + 1, l.rowsY + 90], [gx, yh - 70], [gx - 16, yh - 8], [gx - 70, yh], [ex + 150, yh + 3], [ex, yh - 2]], l.color, 5.5, tD + 0.26, tD + 0.36, { rnd, head: 22 }));
      ink.push(Tx('some escape the lab', (ex + gx - 30) / 2, yh - 26, 29, l.color, tD + 0.33, tD + 0.38, { align: 'center' }));
    }
  }
  if (cl.discord?.free[0]) { const f = cl.discord.free[0]; ink.push(...emit(D.voice, f[0] - 58, f[1] - 44, 1.05, tD + 0.2, tD + 0.27, { rnd })); }
  if (cl.skills?.free[0]) {
    const f = cl.skills.free[0];
    ink.push(...emit(D.sparkle, f[0] - 14, f[1] + 2, 1.25, tD + 0.22, tD + 0.26, { rnd, rot: 0.2 }));
    ink.push(...emit(D.sparkle, f[0] + 42, f[1] - 30, 0.6, tD + 0.26, tD + 0.28, { rnd }));
    ink.push(...emit(D.sparkle, f[0] + 46, f[1] + 34, 0.42, tD + 0.28, tD + 0.3, { rnd, rot: 0.4 }));
  }
  if (cl.utils) ink.push(...emit(D.gear, Math.min(cl.utils.headEnd + 18, cl.utils.x + 4 * PX - 70), cl.utils.headY + 2, 0.7, tD + 0.24, tD + 0.3, { rnd }));
  if (cl.web?.free[0]) { const f = cl.web.free[0]; ink.push(...emit(D.browser, f[0] - 60, f[1] - 44, 1.08, tD + 0.26, tD + 0.33, { rnd, rot: -0.04 })); }
  if (cl.security?.free[0]) { const f = cl.security.free[0]; ink.push(...emit(D.padlock, f[0] - 36, f[1] - 52, 1.0, tD + 0.28, tD + 0.34, { rnd, rot: 0.06 })); }
  if (cl.labs) ink.push(...emit(D.flask, cl.labs.headEnd + 26, cl.labs.headY + 14, 0.46, tD + 0.3, tD + 0.36, { rnd }));

  // --- notes along the bottom ------------------------------------------------------------------------
  const yB1 = (cl.discord || cl.agents || { endY: 1282 }).endY;
  if (yB1 < H - 52) {
    const y = Math.min(H - 34, yB1 + 22);
    const P = spline([[32, y - 24], [356, y - 26], [358, y + 23], [34, y + 25]], { closed: true, sharp: true, rnd, wob: 1.2 });
    ink.push(S(P, RED, 5, 0.92, 0.97), Tx('DO NOT ERASE', 48, y, 42, RED, 0.94, 0.99, { bold: 1.6 }));
    ink.push(Tx('← the stickies. your doodles are fair game.', 376, y + 1, 31, INK, 0.95, 1));
  }
  const yB2 = (cl.web || cl.utils || { endY: 1232 }).endY;
  if (yB2 < H - 70) {
    const y = Math.min(H - 46, yB2 + 36), x = colX[1] + 6;
    ink.push(Tx('grab a marker. draw on my wall.', x, y, 44, BLUE, 0.9, 0.97, { bold: 1.2 }));
    ink.push(...arrow([[x + 520, y - 6], [x + 566, y + 2], [x + 588, y + 44]], BLUE, 5.5, 0.95, 1, { rnd, head: 20, wob: 0.8 }));
  }
  const yB3 = (cl.labs || cl.security || { endY: 1152 }).endY, x3 = colX[2];
  if (yB3 < H - 150) { // the slot for whatever ships next
    const cx = x3 + SW / 2 + 4, cy = yB3 + 8 + SH / 2, hw = SW / 2 - 4, hh = SH / 2 - 6, soft = mix(INK, '#ffffff', 0.38);
    const P = spline([[cx - hw, cy - hh], [cx + hw, cy - hh - 3], [cx + hw + 2, cy + hh], [cx - hw + 3, cy + hh + 2]], { closed: true, sharp: true, rnd, wob: 0.8 });
    const box = S(P, soft, 3.5, 0.9, 0.96); box.dash = [13, 11];
    ink.push(box, Tx(`#${PROJECTS.length + 1}`, cx, cy - 16, 40, soft, 0.94, 0.98, { align: 'center', bold: 0.8 }), Tx('in progress', cx, cy + 22, 30, soft, 0.96, 1, { align: 'center' }));
    hotspots.push({ kind: 'next', x: cx - hw, y: cy - hh, w: hw * 2, h: hh * 2 });
  }
  return { key: 'A', stickies, ink, fixed, hotspots };
}

// =================================================================================================
export function buildB(g, PROJECTS) {
  const rnd = rng(2024);
  const ink = [], fixed = [], stickies = [], hotspots = [];
  const mine = PROJECTS.filter((p) => p.catSlug === 'fortuity');
  const byId = new Map(mine.map((p) => [p.id, p]));
  const used = new Set();
  const take = (ids) => ids.map((id) => byId.get(id)).filter((p) => p && !used.has(p.id) && used.add(p.id));
  const flow = FLOW.map((s) => ({ ...s, ps: take(s.ids) })), base = BASE.map((s) => ({ ...s, ps: take(s.ids) }));
  base[base.length - 1].ps.push(...mine.filter((p) => !used.has(p.id))); // anything new lands in the tool drawer

  const SW = 214, SH = 134, PX = 224, PY = 146, HH = 66, TOP = 124, GAPX = 64;
  const sizes = [44, 42, 40, 38, 36, 34, 32, 30, 28];
  const soft = mix(INK, '#ffffff', 0.2);
  const tint = (c) => mix(c, '#b89a4e', 0.22);

  // --- title band ---------------------------------------------------------------------------------------
  const tw = textW(g, 'the day job', 94);
  fixed.push(Tx('the day job', 42, 62, 94, INK, -1, -0.5, { bold: 2.6 }));
  fixed.push(S(spline([[40, 111], [40 + tw * 0.5, 106], [46 + tw, 110]], { rnd, wob: 1.4 }), '#b89a4e', 7));
  fixed.push(Tx('how the firm actually runs, left to right', 78 + tw, 72, 44, soft));
  const l1 = `${mine.length} systems, one CITO`, l2 = `the other ${PROJECTS.length - mine.length} are on the back`;
  const w1 = textW(g, l1, 46), w2 = textW(g, l2, 38);
  fixed.push(Tx(l1, 2010, 42, 46, INK, -1, -0.5, { align: 'right', bold: 1 }));
  fixed.push(Tx(l2, 2010, 88, 38, RED, -1, -0.5, { align: 'right', bold: 0.8 }));
  fixed.push(...emit(D.flipArrow, 2010 - w2 - 58, 64, 0.62, -1, -0.5, { rnd }));
  hotspots.push({ kind: 'flip', x: 2010 - Math.max(w1, w2 + 62) - 10, y: 10, w: Math.max(w1, w2 + 62) + 26, h: 106 });

  // --- the flow: four stages, left to right ----------------------------------------------------------------
  const rowsY = TOP + HH;
  const maxRows = Math.max(...flow.map((s) => Math.ceil(s.ps.length / 2)));
  const flowEnd = rowsY + maxRows * PY;
  const col = {};
  flow.forEach((s, i) => {
    const x = 30 + i * (2 * PX + GAPX), t0 = 0.02 + i * 0.11, color = s.color;
    heading(g, ink, s.title, null, x + 2, TOP, color, t0, 2 * PX - 10, rnd, { size: 48, num: i + 1 });
    s.ps.forEach((p, k) => stickies.push(makeSticky(g, p, x + (k % 2) * PX + SW / 2, rowsY + Math.floor(k / 2) * PY + SH / 2, SW, SH, sizes, tint(color))));
    const rows = Math.ceil(s.ps.length / 2);
    col[s.key] = { x, y: rowsY + rows * PY, color, gap: flowEnd - (rowsY + rows * PY), odd: s.ps.length % 2 === 1 };
    if (i < flow.length - 1) {
      const ax = x + 2 * PX - 12;
      ink.push(...arrow([[ax, TOP + 33], [ax + 30, TOP + 28], [ax + 62, TOP + 32]], INK, 7, t0 + 0.09, t0 + 0.13, { rnd, head: 20, wob: 0.8 }));
    }
  });

  // --- what each stage is for: a line of margin notes under the flow ---------------------------------------------
  const tD = 0.46, yN = flowEnd + 6;
  {
    const c = col.intake;
    if (c) {
      ink.push(...emit(D.paper, c.x + 8, yN + 4, 0.7, tD, tD + 0.05, { rnd, rot: -0.09 }));
      ink.push(...emit(D.paper, c.x + 40, yN + 8, 0.7, tD + 0.03, tD + 0.08, { rnd, rot: 0.07 }));
      ink.push(Tx('starts as a pile of', c.x + 112, yN + 24, 34, c.color, tD + 0.06, tD + 0.1));
      ink.push(Tx('somebody’s PDFs', c.x + 112, yN + 60, 34, c.color, tD + 0.09, tD + 0.13));
    }
    const d = col.desk;
    if (d) {
      ink.push(Tx('every client gets', d.x + 14, yN + 24, 34, d.color, tD + 0.12, tD + 0.16));
      ink.push(Tx('their own desk.', d.x + 14, yN + 60, 34, d.color, tD + 0.15, tD + 0.19));
      ink.push(...emit(D.sparkle, d.x + 252, yN + 30, 0.55, tD + 0.18, tD + 0.2, { rnd }));
      ink.push(...emit(D.sparkle, d.x + 282, yN + 58, 0.3, tD + 0.2, tD + 0.21, { rnd, rot: 0.4 }));
    }
    const b = col.billing;
    if (b) {
      if (b.gap > 120) { // the free row under the short stage
        ink.push(...emit(D.coins, b.x + 22, b.y + 16, 1.16, tD + 0.16, tD + 0.24, { rnd }));
        ink.push(Tx('finds the hours', b.x + 150, b.y + 48, 42, b.color, tD + 0.22, tD + 0.26));
        ink.push(Tx('nobody billed.', b.x + 150, b.y + 96, 42, b.color, tD + 0.25, tD + 0.29));
      }
      ink.push(Tx('to the minute.', b.x + 14, yN + 24, 34, soft, tD + 0.28, tD + 0.31));
      ink.push(Tx('with receipts.', b.x + 14, yN + 60, 34, soft, tD + 0.3, tD + 0.33));
    }
    const r = col.reporting;
    if (r) {
      ink.push(...emit(D.chart, r.x + 10, yN + 4, 0.86, tD + 0.3, tD + 0.37, { rnd }));
      ink.push(Tx('so nobody asks', r.x + 112, yN + 24, 34, r.color, tD + 0.35, tD + 0.39));
      ink.push(Tx('“where are we?”', r.x + 112, yN + 60, 34, r.color, tD + 0.38, tD + 0.42));
    }
  }

  // --- what it all stands on --------------------------------------------------------------------------------
  const yM = yN + 114;
  ink.push(Tx('and all of it stands on this', W / 2, yM, 44, INK, 0.5, 0.58, { align: 'center', bold: 1.2 }));
  for (const [dx, k] of [[-330, 0], [-390, 1], [330, 2], [390, 3]]) {
    ink.push(...arrow([[W / 2 + dx, yM + 22], [W / 2 + dx + (k % 2 ? 3 : -3), yM], [W / 2 + dx, yM - 24]], INK, 5.5, 0.55 + k * 0.01, 0.6 + k * 0.01, { rnd, head: 16, wob: 0.5 }));
  }
  const y2 = yM + 36, rows2 = y2 + HH, GAP2 = 110;
  const cols = [3, 5], wide = (cols[0] + cols[1]) * PX - (PX - SW) + GAP2;
  let bx = Math.round((W - wide) / 2);
  base.forEach((s, i) => {
    const n = cols[i], t0 = 0.6 + i * 0.1, color = s.color;
    heading(g, ink, s.title, s.ps.length, bx + 2, y2, color, t0, n * PX - 10, rnd, { size: 48 });
    s.ps.forEach((p, k) => stickies.push(makeSticky(g, p, bx + (k % n) * PX + SW / 2, rows2 + Math.floor(k / n) * PY + SH / 2, SW, SH, sizes, tint(color))));
    const rows = Math.ceil(s.ps.length / n);
    if (s.ps.length < rows * n) {
      const k = s.ps.length, fx = bx + (k % n) * PX + SW / 2, fy = rows2 + Math.floor(k / n) * PY + SH / 2;
      if (s.key === 'security') ink.push(...emit(D.padlock, fx - 44, fy - 60, 1.2, 0.8, 0.86, { rnd, rot: -0.05 }));
      else {
        ink.push(...emit(D.pawn, fx - 92, fy - 60, 1.14, 0.84, 0.92, { rnd }));
        ink.push(Tx('Tuity says hi', fx - 14, fy - 12, 32, INK, 0.9, 0.94));
        ink.push(Tx('(cites sources)', fx - 14, fy + 22, 27, mix(INK, '#ffffff', 0.25), 0.92, 0.96));
      }
    }
    bx += n * PX + GAP2;
    s.endY = rows2 + rows * PY;
  });

  // --- bottom strip -------------------------------------------------------------------------------------------
  const yB = Math.min(H - 50, Math.max(...base.map((s) => s.endY)) + 60);
  const lx = legend(fixed, hotspots, 40, yB, 28);
  fixed.push(Tx('← tap a dot', lx + 4, yB + 1, 26, mix(INK, '#ffffff', 0.42)));
  ink.push(Tx('this side pays for the other side.', 1010, yB, 40, soft, 0.94, 1, { bold: 0.6 }));
  return { key: 'B', stickies, ink, fixed, hotspots };
}
