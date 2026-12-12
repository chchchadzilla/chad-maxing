// Marker doodles for the whiteboard, as stroke specs in local units (roughly 100 x 100, y down).
// Feed them to ink.emit(spec, x, y, scale, t0, t1). Colours here are marker colours; `c: null` = fill only.
import { INK, loopPts } from './ink.js';

const RED = '#d9483b', BLUE = '#2f6fd6', GREEN = '#2f9a5f', GOLD = '#d8b25a', YEL = '#f2c230';
export const MARKER = { ink: '#2b2622', red: RED, blue: BLUE, green: GREEN };

const ring = (cx, cy, r, n = 10) => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * 6.283) * r, cy + Math.sin((i / n) * 6.283) * r]);

/** Shark fin cutting through water. ~150 x 90, origin top-left of the fin box. */
export const sharkFin = [
  { p: [[4, 62], [18, 42], [38, 17], [60, 0], [56, 22], [60, 44], [72, 62]], closed: true, sharp: false, c: null, fill: '#8fa3b5', fa: 0.75, wob: 0 },
  { p: [[4, 62], [18, 42], [38, 17], [60, 0]], c: INK, w: 4.5 },
  { p: [[60, 0], [55, 22], [60, 44], [72, 62]], c: INK, w: 4.5 },
  { p: [[40, 30], [44, 40]], c: INK, w: 3 }, { p: [[47, 26], [51, 36]], c: INK, w: 3 },
  { p: [[-34, 66], [-22, 59], [-10, 66], [4, 62]], c: BLUE, w: 4.5 },
  { p: [[72, 62], [84, 57], [96, 66], [108, 59], [122, 66]], c: BLUE, w: 4.5 },
  { p: [[-14, 82], [0, 75], [14, 82], [28, 75], [42, 82], [56, 75], [70, 82], [84, 75], [98, 82]], c: BLUE, w: 4 },
];

/** Lightning bolt, ~60 x 100. */
export const bolt = [
  { p: [[34, 0], [4, 54], [27, 54], [12, 100], [58, 38], [34, 38], [52, 0]], closed: true, sharp: true, c: INK, w: 4.5, fill: YEL, fa: 0.95, wob: 0.6 },
];

/** Tuity the pawn, ~60 x 104. */
export const pawn = [
  { p: [[10, 86], [16, 62], [20, 44], [40, 44], [44, 62], [50, 86]], closed: true, sharp: false, c: null, fill: GOLD, fa: 0.7, wob: 0 },
  { p: ring(30, 19, 17), closed: true, c: null, fill: GOLD, fa: 0.7, wob: 0 },
  { p: loopPts(30, 19, 17, 17, { rnd: () => 0.5, over: 0.3 }), c: INK, w: 4 },
  { p: [[12, 40], [30, 36], [48, 40], [30, 45]], closed: true, c: INK, w: 4, fill: GOLD, fa: 0.9 },
  { p: [[21, 45], [18, 63], [9, 85]], c: INK, w: 4 },
  { p: [[39, 45], [42, 63], [51, 85]], c: INK, w: 4 },
  { p: [[2, 88], [30, 84], [58, 88], [59, 98], [30, 103], [1, 98]], closed: true, c: INK, w: 4, fill: GOLD, fa: 0.9 },
  { p: ring(24, 17, 2.4, 6), closed: true, c: INK, w: 2, fill: INK, wob: 0 },
  { p: ring(36, 17, 2.4, 6), closed: true, c: INK, w: 2, fill: INK, wob: 0 },
  { p: [[23, 24], [30, 28], [37, 24]], c: INK, w: 3 },
];

/** Padlock, ~72 x 100. */
export const padlock = [
  { p: [[8, 44], [64, 44], [66, 94], [36, 98], [6, 94]], closed: true, sharp: true, c: INK, w: 4.5, fill: '#e9c46a', fa: 0.85, wob: 0.8 },
  { p: [[19, 44], [19, 24], [36, 7], [53, 24], [53, 44]], c: INK, w: 5 },
  { p: ring(36, 64, 6, 7), closed: true, c: INK, w: 3, fill: INK, wob: 0 },
  { p: [[36, 68], [36, 82]], c: INK, w: 5 },
];

/** Bubbling flask, ~70 x 130 (bubbles rise above the origin). */
export const flask = [
  { p: [[12, 68], [22, 63], [34, 69], [46, 63], [56, 67], [65, 88], [59, 98], [9, 98], [3, 88]], closed: true, sharp: false, c: null, fill: '#9bd06a', fa: 0.8, wob: 0 },
  { p: [[24, 0], [24, 34], [3, 88], [9, 98], [59, 98], [65, 88], [44, 34], [44, 0]], sharp: true, c: INK, w: 4.5, wob: 0.7 },
  { p: [[17, 0], [51, 0]], c: INK, w: 5 },
  { p: [[12, 68], [22, 63], [34, 69], [46, 63], [56, 67]], c: GREEN, w: 4 },
  { p: loopPts(30, 82, 5, 5, { rnd: () => 0.5, over: 0.2, n: 8 }), c: INK, w: 3 },
  { p: loopPts(42, 78, 3.5, 3.5, { rnd: () => 0.5, over: 0.2, n: 8 }), c: INK, w: 3 },
  { p: loopPts(36, -16, 6, 6, { rnd: () => 0.3, over: 0.3, n: 8 }), c: GREEN, w: 3.5 },
  { p: loopPts(50, -34, 4, 4, { rnd: () => 0.7, over: 0.3, n: 8 }), c: GREEN, w: 3.5 },
];

/** Tiny browser window, ~112 x 78. */
export const browser = [
  { p: [[0, 0], [112, 0], [112, 78], [0, 78]], closed: true, sharp: true, c: INK, w: 4.5, fill: '#ffffff', fa: 0.7, wob: 0.8 },
  { p: [[0, 19], [112, 19]], c: INK, w: 4 },
  { p: ring(11, 10, 3, 6), closed: true, c: RED, w: 3, fill: RED, wob: 0 },
  { p: ring(23, 10, 3, 6), closed: true, c: YEL, w: 3, fill: YEL, wob: 0 },
  { p: ring(35, 10, 3, 6), closed: true, c: GREEN, w: 3, fill: GREEN, wob: 0 },
  { p: [[12, 34], [70, 34]], c: '#d1478f', w: 6 },
  { p: [[12, 48], [98, 48]], c: INK, w: 3 }, { p: [[12, 58], [86, 58]], c: INK, w: 3 }, { p: [[12, 68], [60, 68]], c: INK, w: 3 },
];

/** Speech bubble with a voice waveform, ~110 x 86. */
export const voice = [
  { p: [[6, 12], [50, 2], [98, 10], [106, 38], [84, 60], [44, 62], [22, 84], [26, 58], [6, 44]], closed: true, c: INK, w: 4.5, fill: '#ffffff', fa: 0.7 },
  { p: [[20, 32], [28, 20], [36, 46], [44, 12], [52, 50], [60, 22], [68, 40], [76, 28], [86, 32]], sharp: true, c: '#6b5be0', w: 4.5, wob: 0.5 },
];

/** Friendly robot head, ~84 x 96. */
export const robot = [
  { p: [[8, 30], [76, 30], [78, 84], [42, 88], [6, 84]], closed: true, sharp: true, c: INK, w: 4.5, fill: '#cfe0fa', fa: 0.9, wob: 0.8 },
  { p: [[42, 30], [42, 12]], c: INK, w: 4 },
  { p: ring(42, 8, 5, 7), closed: true, c: INK, w: 3, fill: RED, wob: 0 },
  { p: loopPts(27, 52, 7, 7, { rnd: () => 0.5, over: 0.3, n: 8 }), c: INK, w: 3.5 },
  { p: loopPts(57, 52, 7, 7, { rnd: () => 0.2, over: 0.3, n: 8 }), c: INK, w: 3.5 },
  { p: [[26, 70], [34, 74], [42, 70], [50, 74], [58, 70]], sharp: true, c: INK, w: 3.5, wob: 0.3 },
  { p: [[2, 50], [-4, 50], [-4, 64], [2, 64]], sharp: true, c: INK, w: 3.5, wob: 0.3 },
  { p: [[82, 50], [88, 50], [88, 64], [82, 64]], sharp: true, c: INK, w: 3.5, wob: 0.3 },
];

/** Gear, ~80 x 80 centred on (40, 40). */
export const gear = (() => {
  const p = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283, w = 0.17;
    p.push([40 + Math.cos(a - w) * 37, 40 + Math.sin(a - w) * 37], [40 + Math.cos(a + w) * 37, 40 + Math.sin(a + w) * 37],
      [40 + Math.cos(a + 0.393 - w * 0.6) * 27, 40 + Math.sin(a + 0.393 - w * 0.6) * 27], [40 + Math.cos(a + 0.393 + w * 0.6) * 27, 40 + Math.sin(a + 0.393 + w * 0.6) * 27]);
  }
  return [
    { p, closed: true, sharp: true, c: INK, w: 4, fill: '#bfe3e8', fa: 0.9, wob: 0.5 },
    { p: loopPts(40, 40, 10, 10, { rnd: () => 0.5, over: 0.3, n: 9 }), c: INK, w: 3.5 },
  ];
})();

/** Four-point sparkle centred on the origin, ~60 across. */
export const sparkle = [
  { p: [[0, -30], [7, -7], [30, 0], [7, 7], [0, 30], [-7, 7], [-30, 0], [-7, -7]], closed: true, sharp: true, c: INK, w: 3.5, fill: YEL, fa: 0.95, wob: 0.4 },
];

/** Waving stick figure, ~70 x 120. A nod to the framed one on the wall. */
export const stickGuy = [
  { p: loopPts(34, 18, 15, 16, { rnd: () => 0.4, over: 0.35 }), c: INK, w: 4.5 },
  { p: [[34, 35], [35, 78]], c: INK, w: 4.5 },
  { p: [[34, 48], [14, 66]], c: INK, w: 4.5 },
  { p: [[35, 48], [56, 34], [62, 12]], sharp: true, c: INK, w: 4.5, wob: 0.5 },
  { p: [[35, 78], [18, 114]], c: INK, w: 4.5 }, { p: [[35, 78], [54, 114]], c: INK, w: 4.5 },
  { p: [[70, 4], [77, 0]], c: INK, w: 3 }, { p: [[72, 14], [80, 14]], c: INK, w: 3 }, { p: [[52, 0], [50, -8]], c: INK, w: 3 },
];

/** Stack of coins, ~96 x 92. */
export const coins = [
  { p: [[6, 74], [6, 88], [34, 97], [62, 88], [62, 74]], sharp: false, c: INK, w: 4, fill: '#e9c46a', fa: 0.9 },
  { p: [[6, 58], [6, 74], [34, 83], [62, 74], [62, 58]], sharp: false, c: INK, w: 4, fill: '#e9c46a', fa: 0.9 },
  { p: [[6, 42], [6, 58], [34, 67], [62, 58], [62, 42]], sharp: false, c: INK, w: 4, fill: '#e9c46a', fa: 0.9 },
  { p: [[6, 42], [34, 33], [62, 42], [34, 51]], closed: true, c: INK, w: 4, fill: '#f4dc8f', fa: 1 },
  { p: [[78, 20], [72, 16], [66, 21], [72, 27], [78, 32], [72, 38], [65, 34]], c: GREEN, w: 4.5 },
  { p: [[72, 10], [72, 44]], c: GREEN, w: 4 },
];

/** Sheet of paper with lines + folded corner, ~76 x 96. */
export const paper = [
  { p: [[2, 0], [56, 0], [74, 18], [74, 96], [2, 96]], closed: true, sharp: true, c: INK, w: 4, fill: '#ffffff', fa: 0.85, wob: 0.7 },
  { p: [[56, 0], [56, 18], [74, 18]], sharp: true, c: INK, w: 3.5, wob: 0.3 },
  { p: [[14, 30], [60, 30]], c: INK, w: 3 }, { p: [[14, 44], [62, 44]], c: INK, w: 3 }, { p: [[14, 58], [54, 58]], c: INK, w: 3 }, { p: [[14, 72], [58, 72]], c: INK, w: 3 },
  { p: [[14, 84], [26, 80], [32, 86], [42, 80]], c: BLUE, w: 3.5 },
];

/** Bar chart going the right way, ~96 x 80. */
export const chart = [
  { p: [[4, 0], [4, 78], [96, 78]], sharp: true, c: INK, w: 4.5, wob: 0.6 },
  { p: [[16, 78], [16, 56], [30, 56], [30, 78]], sharp: true, c: INK, w: 3.5, fill: '#9bbcf0', fa: 0.9, wob: 0.3 },
  { p: [[38, 78], [38, 42], [52, 42], [52, 78]], sharp: true, c: INK, w: 3.5, fill: '#9bbcf0', fa: 0.9, wob: 0.3 },
  { p: [[60, 78], [60, 24], [74, 24], [74, 78]], sharp: true, c: INK, w: 3.5, fill: '#9bbcf0', fa: 0.9, wob: 0.3 },
  { p: [[14, 44], [40, 28], [58, 16], [84, 2]], c: RED, w: 4.5 },
  { p: [[70, 2], [84, 2], [82, 16]], sharp: true, c: RED, w: 4.5, wob: 0.3 },
];

/** Circular "flip" arrow, ~70 x 70 centred on (35, 35). */
export const flipArrow = [
  { p: Array.from({ length: 9 }, (_, i) => { const a = -2.6 + (i / 8) * 4.6; return [35 + Math.cos(a) * 27, 35 + Math.sin(a) * 27]; }), c: RED, w: 5.5 },
  { p: [[31.5, 72.4], [23.8, 59.5], [38.6, 57]], sharp: true, c: RED, w: 5.5, wob: 0.3 },
];
