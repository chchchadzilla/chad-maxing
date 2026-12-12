// Arithmetic checks for the Chadows 95 calculator (no DOM needed).   node devtools/tests/calc.test.mjs
import { createCalc } from '../../site/src/os/apps/calc.js';
const cases = [
  ['7 + 3 =', '10.'], ['7 + 3 = =', '13.'], ['2 * 3 + 4 =', '10.'], ['1 / 3 =', '0.333333333333333'], ['0.1 + 0.2 =', '0.3'], ['9 sqrt', '3.'], ['4 +/- sqrt', 'Invalid input for function.'],
  ['5 / 0 =', 'Cannot divide by zero.'], ['0 / 0 =', 'Result of function is undefined.'], ['5 / 0 = C 8', '8.'], ['200 + 10 % =', '220.'], ['50 %', '0.'], ['4 1/x', '0.25'], ['0 1/x', 'Cannot divide by zero.'],
  ['1 2 3 Back', '12.'], ['1 2 3 Back Back Back', '0.'], ['5 + 6 CE 2 =', '7.'], ['5 MS C 3 + MR =', '8.'], ['5 MS 2 M+ C MR', '7.'], ['5 MS MC MR', '0.'], ['3 - 5 =', '-2.'], ['1 . 5 * 2 =', '3.'], ['. 5 + . 5 =', '1.'],
  ['2 + =', '4.'], ['6 * = =', '216.'], ['9 9 9 9 9 9 9 9 9 * 9 9 9 9 9 9 9 9 9 =', '999999998000000000.'], ['1 0 - 2 - 3 =', '5.'], ['8 / 2 / 2 =', '2.'], ['2 + 3 * 4 =', '20.'], ['7 +/- +/-', '7.'], ['1 . . 2', '1.2'], ['0 0 7', '7.'], ['1e3', '0.'], ['99999999999999999999', '999999999999999.'], ['2 / 3 * 3 =', '2.'], ['1 / 0 = 5', 'Cannot divide by zero.'], ['1 / 0 = CE 5 + 1 =', '6.'],
];
let bad = 0;
for (const [keys, want] of cases) { const c = createCalc(); for (const tok of keys.split(' ')) { if (/^[0-9.]+$/.test(tok)) for (const ch of tok) c.press(ch); else c.press(tok); } if (c.display !== want) { bad++; console.log('FAIL', keys, '->', c.display, 'want', want); } }
const c = createCalc(); console.log(c.enter('1,234.5'), c.display, c.enter('abc'));
console.log(bad ? bad + ' failed' : 'calc: all ' + cases.length + ' passed'); process.exit(bad ? 1 : 0);
