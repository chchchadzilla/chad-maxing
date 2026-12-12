// The works on the TV: "list" is the calm presentation mode (every work, grouped by shelf, fully navigable) and
// "detail" is the typeset page for one work, where OK opens the full dossier card.
import { W, H, C, font, italic, serif, tracked, trackedWidth, rr, clamp, damp, smooth, backdrop, decoFrame, makeHints, wrap, fit, tone, rgba } from './draw.js';

const ROW_H = 58, LIST_X = 446, LIST_W = 770, VIEW_Y = 138, VIEW_H = 500;
const RAIL_X = 48, RAIL_Y = 196, RAIL_STEP = 41;

export function createWorks(tv) {
  const g0 = tv.g;
  const { PROJECTS, CATEGORIES } = tv.env;

  // --- list ----------------------------------------------------------------------------
  const rows = [];        // { cat, head } | { p, name, type, cat }
  const cats = CATEGORIES.map((c, i) => {
    g0.font = font(600, 20);
    return { i, name: c.name, label: fit(g0, c.name, 262), count: String(c.count), color: c.color, lite: tone(c.color, 0.35), first: 0, head: `${c.name.toUpperCase()}` };
  });
  for (const c of cats) {
    rows.push({ head: c.head, cat: c.i, count: `${c.count} WORKS` });
    c.first = rows.length;
    for (const p of PROJECTS) {
      if (p.category !== c.name) continue;
      g0.font = font(600, 27);
      const name = fit(g0, p.name, 470);
      g0.font = italic(25);
      rows.push({ p, name, type: fit(g0, p.type, 270), cat: c.i });
    }
  }
  const TOTAL_H = rows.length * ROW_H;
  let sel = cats[0].first, sc = 0, scT = 0, selPop = 0;
  const fadeTop = g0.createLinearGradient(0, VIEW_Y, 0, VIEW_Y + 44);
  fadeTop.addColorStop(0, 'rgba(8,12,24,1)'); fadeTop.addColorStop(1, 'rgba(8,12,24,0)');
  const fadeBot = g0.createLinearGradient(0, VIEW_Y + VIEW_H - 44, 0, VIEW_Y + VIEW_H);
  fadeBot.addColorStop(0, 'rgba(8,12,24,0)'); fadeBot.addColorStop(1, 'rgba(8,12,24,1)');
  const listHints = makeHints(g0, [
    { k: ['U', 'D'], t: 'browse' }, { k: ['L', 'R'], t: 'jump shelf' }, { k: ['OK'], t: 'open', key: 'ok' },
    { k: ['MENU', '=L'], t: 'the highway', key: 'menu' }, { k: ['BACK'], t: 'home', key: 'back' }], { x: W / 2, align: 'center', y: H - 36 });
  const totalText = `${PROJECTS.length} WORKS · ${cats.length} SHELVES`;

  function reveal() {
    const top = sel * ROW_H;
    if (top - scT < ROW_H) scT = top - ROW_H;
    if (top + ROW_H - scT > VIEW_H - ROW_H * 0.6) scT = top + ROW_H * 1.6 - VIEW_H;
    scT = clamp(scT, 0, TOTAL_H - VIEW_H);
  }
  function move(d) {
    let i = sel + d;
    while (i >= 0 && i < rows.length && rows[i].head) i += d;
    if (i < 0 || i >= rows.length) { tv.sfx('miss', 0.3); return; }
    sel = i; selPop = 1; reveal(); tv.sfx('tick', 0.7);
  }
  function jump(d) {
    const c = (rows[sel].cat + d + cats.length) % cats.length;
    sel = cats[c].first; selPop = 1; reveal(); tv.sfx('select', 0.6);
  }
  function openSel() { tv.sfx('launch', 0.6); tv.open('detail', rows[sel].p); }

  const list = {
    music: null,
    enter(arg, back) { if (!back) reveal(); sc = scT; },
    key(k) {
      if (k === 'up') { move(-1); return true; }
      if (k === 'down') { move(1); return true; }
      if (k === 'left') { jump(-1); return true; }
      if (k === 'right') { jump(1); return true; }
      if (k === 'ok') { openSel(); return true; }
      if (k === 'menu') { tv.sfx('select', 0.8); tv.sfx('door', 0.5); tv.replace('highway'); return true; }
      return false;
    },
    pointer(px, py, click) {
      if (click) { const k = listHints.hit(px, py); if (k) { tv.press(k); return; } }
      if (px >= LIST_X - 20 && py >= VIEW_Y && py < VIEW_Y + VIEW_H) {
        const i = Math.floor((py - VIEW_Y + sc) / ROW_H);
        if (i >= 0 && i < rows.length && !rows[i].head) {
          if (i !== sel) { sel = i; selPop = 1; tv.sfx('tick', 0.5); tv.dirty = true; if (click) reveal(); }
          if (click) openSel();
        }
        return;
      }
      if (click && px < 410 && py >= RAIL_Y - 26 && py < RAIL_Y - 26 + cats.length * RAIL_STEP) {
        const c = clamp(Math.floor((py - RAIL_Y + 26) / RAIL_STEP), 0, cats.length - 1);
        sel = cats[c].first; selPop = 1; reveal(); tv.sfx('select', 0.6);
      }
    },
    update(dt) {
      let anim = false;
      if (Math.abs(sc - scT) > 0.4) { sc = damp(sc, scT, 14, dt); anim = true; } else sc = scT;
      if (selPop > 0) { selPop = Math.max(0, selPop - dt * 5); anim = true; }
      return anim;
    },
    draw(g) {
      backdrop(g, tv.img('bg_highway'), 0.9, '#080c18');
      decoFrame(g, 22, 22, W - 44, H - 44, C.gold, 0.5);
      tv.header(g, 'APPS · LIST VIEW', 'The Works', RAIL_X + 6, 70);
      g.fillStyle = C.creamDim; g.font = font(600, 19); tracked(g, totalText, RAIL_X + 8, 158, 4, 'left');

      // shelf rail
      const curCat = rows[sel].cat;
      g.textBaseline = 'middle';
      for (let i = 0; i < cats.length; i++) {
        const c = cats[i], y = RAIL_Y + i * RAIL_STEP, on = i === curCat;
        if (on) { rr(g, RAIL_X, y - 18, 362, 36, 8); g.fillStyle = rgbaCat[i]; g.fill(); }
        g.fillStyle = c.color; g.beginPath(); g.arc(RAIL_X + 20, y, on ? 8 : 6, 0, Math.PI * 2); g.fill();
        g.fillStyle = on ? C.cream : C.creamDim; g.font = font(on ? 700 : 500, 20); g.textAlign = 'left';
        g.fillText(c.label, RAIL_X + 40, y + 1);
        g.fillStyle = on ? c.lite : C.creamFaint; g.font = font(600, 19); g.textAlign = 'right';
        g.fillText(c.count, RAIL_X + 350, y + 1);
      }

      // the list
      g.save();
      g.beginPath(); g.rect(LIST_X - 24, VIEW_Y, LIST_W + 48, VIEW_H); g.clip();
      const first = Math.max(0, Math.floor(sc / ROW_H)), last = Math.min(rows.length - 1, Math.ceil((sc + VIEW_H) / ROW_H));
      for (let i = first; i <= last; i++) {
        const r = rows[i], y = VIEW_Y + i * ROW_H - sc, mid = y + ROW_H / 2;
        if (r.head) {
          const c = cats[r.cat];
          g.fillStyle = c.lite; g.font = font(700, 19); tracked(g, r.head, LIST_X, mid + 8, 3.5, 'left', LIST_W - 150);
          g.fillStyle = C.creamFaint; g.font = font(600, 17); tracked(g, r.count, LIST_X + LIST_W, mid + 8, 3, 'right');
          g.fillStyle = c.color; g.globalAlpha = 0.7; g.fillRect(LIST_X, y + ROW_H - 5, LIST_W, 2); g.globalAlpha = 1;
          continue;
        }
        const on = i === sel;
        if (on) {
          const grow = selPop * 5;
          rr(g, LIST_X - 16 - grow, y + 3, LIST_W + 32 + grow * 2, ROW_H - 6, 12);
          g.fillStyle = 'rgba(216,178,90,0.16)'; g.fill();
          g.strokeStyle = C.gold; g.lineWidth = 2.5; g.stroke();
        }
        g.fillStyle = cats[r.cat].color; rr(g, LIST_X, y + 14, 6, ROW_H - 28, 3); g.fill();
        g.fillStyle = on ? C.goldHi : C.cream; g.font = font(600, 27); g.textAlign = 'left';
        g.fillText(r.name, LIST_X + 22, mid + 1);
        g.fillStyle = on ? C.cream : C.creamDim; g.font = italic(25); g.textAlign = 'right';
        g.fillText(r.type, LIST_X + LIST_W - 6, mid + 1);
      }
      g.restore();
      if (sc > 2) { g.fillStyle = fadeTop; g.fillRect(LIST_X - 24, VIEW_Y, LIST_W + 48, 44); }
      if (sc < TOTAL_H - VIEW_H - 2) { g.fillStyle = fadeBot; g.fillRect(LIST_X - 24, VIEW_Y + VIEW_H - 44, LIST_W + 48, 44); }
      // scrollbar
      g.fillStyle = 'rgba(246,238,220,0.14)'; rr(g, W - 46, VIEW_Y, 4, VIEW_H, 2); g.fill();
      const th = Math.max(40, VIEW_H * VIEW_H / TOTAL_H);
      g.fillStyle = C.gold; rr(g, W - 47, VIEW_Y + (VIEW_H - th) * (sc / (TOTAL_H - VIEW_H)), 6, th, 3); g.fill();
      g.textBaseline = 'alphabetic';
      listHints.draw(g);
    },
  };
  const rgbaCat = cats.map((c) => rgba(c.color, 0.22));

  // --- detail --------------------------------------------------------------------------
  const X = 100, MAXW = 1080;
  const TIERS = [{ name: 84, desc: 38, rec: 27 }, { name: 70, desc: 35, rec: 26 }, { name: 60, desc: 32, rec: 25 }, { name: 52, desc: 30, rec: 24 }];
  const L = {
    p: null, idx: 0, from: '', tier: TIERS[0], nameLines: [], descLines: [], recLines: [], chips: [],
    id: '', count: '', status: '', statusW: 0, cat: '', meta: '', yName: 0, yCat: 0, yDesc: 0, yRec: 0, recH: 0, yChips: 0,
    glow: null, lite: C.gold, live: false,
  };
  let ta = 0;
  const detailHints = makeHints(g0, [
    { k: ['OK'], t: 'open the full dossier', key: 'ok' }, { k: ['L', 'R'], t: 'previous / next' }, { k: ['BACK'], t: 'back', key: 'back' }],
  { x: W / 2, align: 'center', y: H - 44 });

  function layout(p) {
    L.p = p; L.idx = PROJECTS.indexOf(p);
    L.id = p.id; L.count = `${L.idx + 1} / ${PROJECTS.length}`;
    L.status = p.status.toUpperCase(); L.live = /Production|Live/.test(p.status);
    g0.font = font(700, 18); L.statusW = Math.ceil(trackedWidth(g0, L.status, 3)) + 30;
    L.lite = tone(p.color, 0.45);
    g0.font = font(700, 21); L.cat = fit(g0, p.category.toUpperCase(), MAXW, 4);
    g0.font = font(500, 21); L.meta = fit(g0, `${p.type} · ${p.origin}`.toUpperCase(), MAXW, 3);
    for (const tier of TIERS) {
      L.tier = tier;
      g0.font = serif(tier.name, 600); wrap(g0, p.name, MAXW, L.nameLines);
      if (L.nameLines.length > 2 && tier !== TIERS[TIERS.length - 1]) continue;
      let y = 104;
      L.yName = y; y += L.nameLines.length * tier.name * 0.96 + 18;
      L.yCat = y; y += 64 + 14;
      g0.font = serif(tier.desc, 500); wrap(g0, p.desc, MAXW, L.descLines);
      L.yDesc = y; y += L.descLines.length * tier.desc * 1.18 + 16;
      L.recLines.length = 0;
      if (p.metrics) {
        g0.font = font(400, tier.rec); wrap(g0, p.metrics, MAXW - 56, L.recLines);
        L.yRec = y; L.recH = 52 + L.recLines.length * tier.rec * 1.32; y += L.recH + 18;
      }
      // stack chips
      L.chips.length = 0;
      g0.font = font(600, 20);
      let cx = X, cy = y;
      for (const s of p.stack) {
        const w = Math.ceil(g0.measureText(s).width) + 30;
        if (cx + w > X + MAXW) { cx = X; cy += 46; }
        L.chips.push({ t: s, x: cx, y: cy, w });
        cx += w + 10;
      }
      L.yChips = y; y = cy + 40;
      if (y <= 648) break;
    }
    L.glow = g0.createRadialGradient(W - 140, 60, 20, W - 140, 60, 760);
    L.glow.addColorStop(0, rgba(p.color, 0.42)); L.glow.addColorStop(0.5, rgba(p.color, 0.1)); L.glow.addColorStop(1, rgba(p.color, 0));
  }

  function step(d) {
    layout(PROJECTS[(L.idx + d + PROJECTS.length) % PROJECTS.length]);
    ta = 0.18; tv.sfx('tick', 0.7);
  }

  const detail = {
    get music() { return L.from === 'highway' ? 'highway' : null; },
    enter(arg, back) {
      if (arg) { layout(arg); ta = 0; L.from = tv.stack[tv.stack.length - 1] || ''; }
      else if (!L.p) layout(PROJECTS[0]);
      if (back) ta = 1;
    },
    key(k) {
      if (k === 'ok') { tv.sfx('launch', 0.6); tv.env.showProject(L.p.id); return true; }
      if (k === 'left') { step(-1); return true; }
      if (k === 'right') { step(1); return true; }
      return k === 'up' || k === 'down' || k === 'menu';
    },
    pointer(px, py, click) {
      if (!click) return;
      const k = detailHints.hit(px, py);
      if (k) tv.press(k);
      else if (px < 90) step(-1); else if (px > W - 90) step(1);
      else tv.press('ok');
    },
    update(dt) { if (ta < 1) { ta = Math.min(1, ta + dt * 1.9); return true; } return false; },
    draw(g) {
      const p = L.p, tier = L.tier;
      g.fillStyle = '#080c18'; g.fillRect(0, 0, W, H);
      g.fillStyle = L.glow; g.fillRect(0, 0, W, H);
      decoFrame(g, 22, 22, W - 44, H - 44, C.gold, 0.55);
      // spine
      g.fillStyle = p.color; rr(g, 52, 62, 12, 590, 6); g.fill();
      g.fillStyle = C.gold; rr(g, 52, 62, 12, 26, 6); g.fill();

      const a1 = smooth(0, 0.5, ta), a2 = smooth(0.15, 0.7, ta), a3 = smooth(0.3, 0.9, ta);
      g.textBaseline = 'alphabetic';
      // id row
      g.globalAlpha = a1;
      g.fillStyle = C.gold; g.font = font(700, 24); tracked(g, L.id, X, 76, 6, 'left');
      rr(g, X + 132, 54, L.statusW, 30, 15);
      g.fillStyle = L.live ? 'rgba(127,212,154,0.16)' : 'rgba(246,238,220,0.1)'; g.fill();
      g.strokeStyle = L.live ? C.green : C.creamDim; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = L.live ? C.green : C.cream; g.font = font(700, 18); g.textBaseline = 'middle';
      tracked(g, L.status, X + 132 + L.statusW / 2, 70, 3, 'center');
      g.textBaseline = 'alphabetic';
      g.fillStyle = C.creamDim; g.font = font(500, 22); tracked(g, L.count, X + MAXW, 76, 3, 'right');
      // name
      g.fillStyle = C.cream; g.font = serif(tier.name, 600); g.textAlign = 'left';
      let y = L.yName + tier.name * 0.82 + (1 - a1) * 16;
      for (let i = 0; i < L.nameLines.length; i++) { g.fillText(L.nameLines[i], X - 3, y); y += tier.name * 0.96; }
      // shelf + type
      g.globalAlpha = a2;
      const o2 = (1 - a2) * 14;
      g.fillStyle = L.lite; g.font = font(700, 21); tracked(g, L.cat, X, L.yCat + 22 + o2, 4, 'left');
      g.fillStyle = C.creamDim; g.font = font(500, 21); tracked(g, L.meta, X, L.yCat + 54 + o2, 3, 'left');
      // description
      g.fillStyle = C.cream; g.font = serif(tier.desc, 500); g.textAlign = 'left';
      y = L.yDesc + tier.desc * 0.86 + o2;
      for (let i = 0; i < L.descLines.length; i++) { g.fillText(L.descLines[i], X, y); y += tier.desc * 1.18; }
      // receipts
      g.globalAlpha = a3;
      const o3 = (1 - a3) * 14;
      if (L.recLines.length) {
        rr(g, X, L.yRec + o3, MAXW, L.recH, 14);
        g.fillStyle = 'rgba(246,238,220,0.06)'; g.fill();
        g.setLineDash(DASH); g.strokeStyle = 'rgba(216,178,90,0.75)'; g.lineWidth = 2; g.stroke(); g.setLineDash(NODASH);
        g.fillStyle = C.gold; g.font = font(700, 17); tracked(g, 'RECEIPTS', X + 26, L.yRec + 30 + o3, 5, 'left');
        g.fillStyle = C.cream; g.font = font(400, tier.rec); g.textAlign = 'left';
        y = L.yRec + 40 + tier.rec + o3;
        for (let i = 0; i < L.recLines.length; i++) { g.fillText(L.recLines[i], X + 26, y); y += tier.rec * 1.32; }
      }
      // stack
      g.font = font(600, 20); g.textBaseline = 'middle'; g.textAlign = 'center';
      for (let i = 0; i < L.chips.length; i++) {
        const c = L.chips[i];
        rr(g, c.x, c.y + o3, c.w, 38, 9);
        g.fillStyle = 'rgba(7,12,26,0.7)'; g.fill();
        g.strokeStyle = 'rgba(246,238,220,0.55)'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = C.cream; g.fillText(c.t, c.x + c.w / 2, c.y + 20 + o3);
      }
      g.textBaseline = 'alphabetic';
      g.globalAlpha = 1;
      detailHints.draw(g);
    },
  };
  const NODASH = [], DASH = [8, 7];

  return { list, detail };
}
