// Tests for the pure parts of the Chad-DOS command line, plus a headless run of the whole shell against the real
// filesystem module with a fake console (no DOM).
//
//   node devtools/tests/shell.test.mjs [--verbose] [--only name]
//
// Sections: parse, python, sql, works (search / diff / chode helpers), shell (commands end to end).
// Exit code 1 on any failure.
import { expandEnv, splitChain, splitPipes, parseRedirects, tokenize, splitHead, unglue, splitSwitches, wildcard, fmtNum, quoteArg, renderPrompt, commonPrefix } from '../../site/src/os/shell/parse.js';
import { Interp, PyErr, formatTraceback, needsMore } from '../../site/src/os/shell/python.js';
import { runSql, formatResult, worksTables, sqlComplete, SqlError } from '../../site/src/os/shell/sql.js';
import { searchWorks, queryTokens, gitHistory, findRepo, githubUrl, repoName, unifiedDiff, diffLines, fortunes, hashStr } from '../../site/src/os/shell/works.js';
import { answerFor, orderReport, proposeEdit, wrapText } from '../../site/src/os/shell/chode.js';
import { splitStatements } from '../../site/src/os/shell/sqlite.js';
import { stripAnsi, Interrupt } from '../../site/src/os/shell/console.js';
import { createShell } from '../../site/src/os/shell/shell.js';
import { installDos } from '../../site/src/os/shell/cmd-dos.js';
import { installAdmin } from '../../site/src/os/shell/cmd-admin.js';
import { installPython, chadModule } from '../../site/src/os/shell/pytools.js';
import { installGit } from '../../site/src/os/shell/git.js';
import { installChode } from '../../site/src/os/shell/chode.js';
import { installSqlite } from '../../site/src/os/shell/sqlite.js';
import { setupTools } from '../../site/src/os/shell/tools.js';
import { createFs } from '../../site/src/os/fs.js';
import { PROJECTS, CATEGORIES, DB, byId } from '../../site/data/projects.js';

const verbose = process.argv.includes('--verbose');
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
let failed = 0, passed = 0, section = '';
const check = (ok, msg, detail) => { if (ok) { passed++; if (verbose) console.log(`ok   [${section}] ${msg}`); } else { failed++; console.log(`FAIL [${section}] ${msg}${detail !== undefined ? '\n       got: ' + JSON.stringify(detail).slice(0, 600) : ''}`); } };
const eq = (a, b, msg) => check(JSON.stringify(a) === JSON.stringify(b), msg, a);
const has = (text, needle, msg) => check(String(text).includes(needle), msg || `contains ${JSON.stringify(needle)}`, text);
const lacks = (text, needle, msg) => check(!String(text).includes(needle), msg || `does not contain ${JSON.stringify(needle)}`, text);
const want = (name) => !only || only === name;

// ================================================================================================================
if (want('parse')) {
  section = 'parse';
  const env = { PATH: 'C:\\X', WORKS: '105' }; const look = (k) => env[k.toUpperCase()];
  eq(expandEnv('echo %WORKS% works in %path%', look), 'echo 105 works in C:\\X', 'env expansion is case-insensitive');
  eq(expandEnv('echo 100%% %NOPE% %', look), 'echo 100% %NOPE% %', 'unknown vars and %% at the prompt');
  eq(expandEnv('echo %1 %2 [%*] %NOPE%.', look, ['x.bat', 'a', 'b']), 'echo a b [a b] .', 'batch args and vanishing vars');
  eq(expandEnv('python -c "print(\'%d\' % 3)"', look), 'python -c "print(\'%d\' % 3)"', 'python % is left alone');
  eq(splitChain('a && b || c & d').map((x) => [x.text.trim(), x.op]), [['a', '&&'], ['b', '||'], ['c', '&'], ['d', null]], 'chain operators');
  eq(splitChain('echo "a && b" & c').map((x) => x.text.trim()), ['echo "a && b"', 'c'], 'operators inside quotes are text');
  eq(splitPipes('dir /s | find "x|y" | more').map((s) => s.trim()), ['dir /s', 'find "x|y"', 'more'], 'pipes');
  eq(parseRedirects('echo hi > out.txt'), { text: 'echo hi', out: { path: 'out.txt', append: false }, input: null }, 'redirect >');
  eq(parseRedirects('echo hi >> "my file.txt"').out, { path: 'my file.txt', append: true }, 'redirect >> quoted');
  eq(parseRedirects('sort < in.txt').input, 'in.txt', 'redirect <');
  eq(parseRedirects('echo "a > b"').out, null, '> inside quotes is not a redirect');
  eq(tokenize('copy "My File.txt" b.txt /y').map((t) => t.text), ['copy', 'My File.txt', 'b.txt', '/y'], 'tokenize with quotes');
  eq(tokenize('git commit -m "first commit"').map((t) => t.text), ['git', 'commit', '-m', 'first commit'], 'quoted argument');
  eq(tokenize('a ""').map((t) => [t.text, t.quoted]), [['a', false], ['', true]], 'empty quoted token');
  eq(splitHead('  dir /w C:\\'), { name: 'dir', rest: '/w C:\\' }, 'splitHead');
  eq(unglue('cd..'), { name: 'cd', glued: '..' }, 'cd..');
  eq(unglue('dir/w'), { name: 'dir', glued: '/w' }, 'dir/w');
  eq(unglue('echo.'), { name: 'echo', glued: '.' }, 'echo.');
  eq(unglue('python'), null, 'plain word is not glued');
  { const { sw, args } = splitSwitches(tokenize('/w /a:d C:\\Projects /o-s /AD')); eq([...sw.entries()], [['w', true], ['a', 'd'], ['o', '-s']], 'switches'); eq(args, ['C:\\Projects'], 'non-switch args'); }
  { const { sw, args } = splitSwitches(tokenize('/s/b "/q"')); eq([...sw.keys()], ['s', 'b'], 'glued switches'); eq(args, ['/q'], 'a quoted switch is an argument'); }
  check(wildcard('*.txt').test('README.TXT') && !wildcard('*.txt').test('a.txt.bak'), 'wildcard *.txt');
  check(wildcard('*.*').test('noext') && wildcard('RE?DME.*').test('readme.md') && wildcard('readme.*').test('README'), 'wildcard *.* ? and name.*');
  eq(fmtNum(1270000000), '1,270,000,000', 'thousands separators');
  eq([quoteArg('a b'), quoteArg('ab')], ['"a b"', 'ab'], 'quoteArg');
  eq(renderPrompt('$P$G', { path: 'C:\\X' }), 'C:\\X>', 'prompt $P$G');
  eq(renderPrompt('[$N] $T$_$$ ', { path: 'D:\\', time: '12:00:00' }), '[D] 12:00:00\n$ ', 'prompt codes');
  eq(commonPrefix(['Projects', 'program files', 'PROtect']), 'Pro', 'common prefix');
}

// ================================================================================================================
async function py(src, { stdin = [], host = {} } = {}) {
  let out = ''; const it = new Interp({ write: (t) => { out += t; }, readLine: async () => (stdin.length ? stdin.shift() : null), ...host });
  try { await it.run(src, { file: 'test.py' }); } catch (e) { out += formatTraceback(e, it.sources); }
  return out;
}
if (want('python')) {
  section = 'python';
  eq(await py('for i in range(1, 16):\n    print("FizzBuzz" if i % 15 == 0 else "Fizz" if i % 3 == 0 else "Buzz" if i % 5 == 0 else i, end=" ")\nprint()'), '1 2 Fizz 4 Buzz Fizz 7 8 Fizz Buzz 11 Fizz 13 14 FizzBuzz \n', 'fizzbuzz');
  eq(await py('def fact(n):\n    return 1 if n < 2 else n * fact(n - 1)\nprint(fact(30))\nprint(2 ** 100)'), '265252859812191058636308480000000\n1267650600228229401496703205376\n', 'recursion and big ints');
  eq(await py('def fib(n, memo={}):\n    if n in memo: return memo[n]\n    if n < 2: return n\n    memo[n] = fib(n - 1) + fib(n - 2)\n    return memo[n]\nprint(fib(90))'), '2880067194370816120\n', 'memoized fib');
  eq(await py('s = "Chadows 95"\nprint(s[:4], s[-2:], s[::-1], s[2:8:2])\nl = list(range(10))\nprint(l[2:5], l[::3], l[-3:], l[::-1][:2])'), 'Chad 95 59 swodahC aos\n[2, 3, 4] [0, 3, 6, 9] [7, 8, 9] [9, 8]\n', 'slicing');
  eq(await py('d = {"a": 1, "b": 2}\nd["c"] = 3\nfor k, v in d.items():\n    print(k, v)\nprint(sorted(d, key=lambda k: -d[k]), len(d), "b" in d, d.get("z", 0))\nprint({k: v * v for k, v in d.items() if v > 1})'), 'a 1\nb 2\nc 3\n[\'c\', \'b\', \'a\'] 3 True 0\n{\'b\': 4, \'c\': 9}\n', 'dict loop and comprehension');
  eq(await py('print(7 // 2, -7 // 2, 7 % -3, 7 / 2, 2 ** -1, 0.1 + 0.2, 1e16, 10 / 5)'), '3 -4 -2 3.5 0.5 0.30000000000000004 1e+16 2.0\n', 'arithmetic follows Python, not JavaScript');
  eq(await py('x = 3.14159\nn = 1234567\nprint(f"{x:.2f}|{n:,}|{n:>10}|{\'ab\':*^6}|{255:#x}|{0.5:.0%}|{x=:.1f}")\nprint("%5.1f %s %d %03d" % (x, "s", 42, 7), "{} {name}".format(1, name="z"))'), '3.14|1,234,567|   1234567|**ab**|0xff|50%|x=3.1\n  3.1 s 42 007 1 z\n', 'f-strings, % and format');
  eq(await py('class Animal:\n    def __init__(self, name):\n        self.name = name\n    def speak(self):\n        return f"{self.name} makes a sound"\n    def __str__(self):\n        return f"<{self.name}>"\nclass Dog(Animal):\n    def speak(self):\n        return super().speak() + ": woof"\nd = Dog("Rex")\nprint(d.speak(), str(d), isinstance(d, Animal))'), 'Rex makes a sound: woof <Rex> True\n', 'classes, inheritance, super');
  eq(await py('try:\n    1 / 0\nexcept ZeroDivisionError as e:\n    print("caught", e)\nfinally:\n    print("done")\ntry:\n    int("x")\nexcept (ValueError, TypeError) as e:\n    print(type(e).__name__)'), 'caught division by zero\ndone\nValueError\n', 'try / except / finally');
  eq(await py('def counter():\n    n = 0\n    def inc():\n        nonlocal n\n        n += 1\n        return n\n    return inc\nc = counter()\nc(); c()\nprint(c())\nprint(list(map(lambda x: x * 2, [1, 2])), [a + b for a, b in zip("ab", "cd")], sum(x for x in range(5)))'), '3\n[2, 4] [\'ac\', \'bd\'] 10\n', 'closures, lambda, zip, generator expression');
  eq(await py('a, *b = [1, 2, 3]\nprint(a, b)\nt = (1, "x", 2.5)\nprint(t, len(t), t[1])\ns = {3, 1, 2, 3}\nprint(sorted(s), 2 in s)\nprint("a,b,c".split(","), "-".join(["x", "y"]), "  hi ".strip().upper(), "chad".title())'), "1 [2, 3]\n(1, 'x', 2.5) 3 x\n[1, 2, 3] True\n['a', 'b', 'c'] x-y HI Chad\n", 'unpacking, tuples, sets, string methods');
  eq(await py('i = 0\nwhile True:\n    i += 1\n    if i % 2: continue\n    if i > 6: break\nprint(i)\nfor n in range(3):\n    pass\nelse:\n    print("else ran")\nprint(1 < 2 < 3, not 0, None is None, 1 if [] else 2)'), '8\nelse ran\nTrue True True 2\n', 'while / break / continue / for-else');
  eq(await py('import math, json\nprint(math.sqrt(16), math.floor(2.7), round(math.pi, 3))\nprint(json.dumps({"a": [1, 2, None], "b": True}))\nprint(json.loads(\'{"x": [1, 2.5, "s"]}\')["x"])'), '4.0 2 3.142\n{"a": [1, 2, null], "b": true}\n[1, 2.5, \'s\']\n', 'math and json');
  eq(await py('name = input("who? ")\nprint("hi", name)', { stdin: ['Chad'] }), 'who? hi Chad\n', 'input()');
  has(await py('def f():\n    return undefined_name\nf()'), 'Traceback (most recent call last):\n  File "test.py", line 3, in <module>\n    f()\n  File "test.py", line 2, in f\n    return undefined_name\nNameError: name \'undefined_name\' is not defined', 'NameError traceback with source lines');
  has(await py('pritn("x")'), "NameError: name 'pritn' is not defined. Did you mean: 'print'?", 'did-you-mean suggestion');
  has(await py('def r(n):\n    return r(n + 1)\nr(0)'), 'RecursionError: maximum recursion depth exceeded', 'RecursionError');
  has(await py('print("a" + 1)'), 'TypeError: can only concatenate str (not "int") to str', 'TypeError');
  has(await py('[1, 2][5]'), 'IndexError: list index out of range', 'IndexError');
  has(await py('{"a": 1}["b"]'), "KeyError: 'b'", 'KeyError');
  has(await py('if True\n    print(1)'), "SyntaxError: expected ':'", 'SyntaxError');
  has(await py('print((1, 2)'), "'(' was never closed", 'unclosed bracket');
  has(await py('def f():\nprint(1)'), 'IndentationError', 'IndentationError');
  has(await py('import this'), 'The Zen of Chad', 'import this');
  has(await py('import nope'), "ModuleNotFoundError: No module named 'nope'", 'unknown module');
  has(await py('raise ValueError("bad thing")'), 'ValueError: bad thing', 'raise');
  has(await py('assert 1 == 2, "math broke"'), 'AssertionError: math broke', 'assert');
  has(await py('def gen():\n    yield 1'), 'SyntaxError', 'yield is refused with a SyntaxError, not a crash');
  eq([needsMore('def f():'), needsMore('x = (1,'), needsMore('x = 1'), needsMore('"""abc'), needsMore('for i in range(3):\n    print(i)')], [true, true, false, true, false], 'needsMore');
  { // the REPL echoes expressions
    let out = ''; const it = new Interp({ write: (t) => { out += t; } });
    await it.runRepl('1 + 1'); await it.runRepl('x = 5'); await it.runRepl('"a" * 3'); await it.runRepl('[x, _]'); await it.runRepl('None');
    eq(out, "2\n'aaa'\n[5, 'aaa']\n", 'REPL echo');
  }
  { // interruption
    let n = 0; const it = new Interp({ write() {}, tick: async () => { if (++n > 3) throw new Interrupt(); } }); let msg = '';
    try { await it.run('while True:\n    pass'); } catch (e) { msg = formatTraceback(e, it.sources); }
    has(msg, 'KeyboardInterrupt', 'Ctrl+C becomes KeyboardInterrupt');
  }
  { // file access through the host
    const files = { 'a.txt': 'one\ntwo\n' };
    const host = { readFile: (p) => { if (!(p in files)) throw new PyErr('FileNotFoundError', `[Errno 2] No such file or directory: '${p}'`); return files[p]; }, writeFile: (p, t, app) => { files[p] = (app ? files[p] || '' : '') + t; }, exists: (p) => (p in files ? 'file' : false), listDir: () => Object.keys(files), cwd: () => 'C:\\' };
    eq(await py('with open("a.txt") as f:\n    lines = f.read().splitlines()\nprint(lines)\nwith open("b.txt", "w") as f:\n    f.write("x\\n")\n    print("y", file=f)\nimport os\nprint(sorted(os.listdir(".")), os.path.exists("b.txt"), os.getcwd())', { host }), "['one', 'two']\n['a.txt', 'b.txt'] True C:\\\n", 'open / write / os');
    eq(files['b.txt'], 'x\ny\n', 'file written through host');
    has(await py('open("nope.txt")', { host }), 'FileNotFoundError', 'missing file');
  }
}

// ================================================================================================================
if (want('sql')) {
  section = 'sql';
  const T = worksTables(PROJECTS); const q = (s) => runSql(s, T);
  eq(q('SELECT count(*) FROM works').rows, [[PROJECTS.length]], 'count(*)');
  eq(q('select id, name from works where id = \'CK-007\'').rows, [['CK-007', byId['CK-007'].name]], 'WHERE =');
  eq(q('SELECT * FROM works LIMIT 2').columns, ['id', 'name', 'category', 'origin', 'type', 'status', 'stack', 'description', 'metrics'], 'SELECT * columns');
  eq(q('SELECT * FROM works LIMIT 2').rows.length, 2, 'LIMIT');
  { const r = q('SELECT category, count(*) FROM works GROUP BY category ORDER BY 2 DESC, 1'); eq(r.rows.length, CATEGORIES.length, 'GROUP BY gives one row per category'); eq(r.rows.reduce((s, x) => s + x[1], 0), PROJECTS.length, 'group counts add up'); check(r.rows.every((x, i) => i === 0 || r.rows[i - 1][1] >= x[1]), 'ORDER BY 2 DESC'); }
  eq(q("SELECT count(*) FROM works WHERE stack LIKE '%python%'").rows[0][0], PROJECTS.filter((p) => /python/i.test((p.stack || []).join(', '))).length, 'LIKE is case-insensitive');
  eq(q("SELECT count(*) FROM works WHERE category != 'Websites' AND (status LIKE '%Open-Source%' OR origin LIKE 'Open%')").rows[0][0], PROJECTS.filter((p) => p.category !== 'Websites' && (/open-source/i.test(p.status) || /^open/i.test(p.origin))).length, 'AND / OR / != with parentheses');
  eq(q('SELECT id FROM works WHERE id > \'CK-100\' ORDER BY id DESC').rows.map((r) => r[0]), PROJECTS.filter((p) => p.id > 'CK-100').map((p) => p.id).sort().reverse(), '> and ORDER BY DESC');
  eq(q('SELECT id FROM works ORDER BY name LIMIT 3 OFFSET 1').rows.length, 3, 'OFFSET');
  eq(q('SELECT DISTINCT origin FROM works').rows.length, new Set(PROJECTS.map((p) => p.origin)).size, 'DISTINCT');
  eq(q("SELECT upper(substr(name, 1, 4)) AS n, length(id) FROM works WHERE id = 'CK-001'").rows, [[byId['CK-001'].name.slice(0, 4).toUpperCase(), 6]], 'scalar functions and alias');
  eq(q("SELECT type, count(*) AS n FROM works GROUP BY type HAVING n > 2 ORDER BY n DESC").rows.every((r) => r[1] > 2), true, 'HAVING');
  eq(q('SELECT 1 + 2 * 3, \'a\' || \'b\'').rows, [[7, 'ab']], 'expressions without FROM');
  eq(q("SELECT count(*) FROM works WHERE id IN ('CK-001', 'CK-002', 'nope') AND id BETWEEN 'CK-001' AND 'CK-050'").rows, [[2]], 'IN and BETWEEN');
  eq(q('SELECT name FROM sqlite_master').rows, [['works']], 'sqlite_master');
  const bad = (s, needle, msg) => { try { q(s); check(false, msg + ' (did not throw)'); } catch (e) { check(e instanceof SqlError && e.message.includes(needle), msg, e.message); } };
  bad('SELECT nope FROM works', 'no such column: nope', 'unknown column');
  bad('SELECT * FROM projects', 'no such table: projects', 'unknown table');
  bad('SELEC * FROM works', 'syntax error', 'syntax error');
  bad("DELETE FROM works WHERE id = 'CK-001'", 'readonly', 'writes are refused');
  bad("UPDATE works SET name = 'x'", 'readonly', 'UPDATE is refused');
  bad('DROP TABLE works', '', 'DROP is refused');
  eq(PROJECTS.length, worksTables(PROJECTS).works.rows.length, 'nothing was deleted');
  { const r = q('SELECT id, name, status FROM works ORDER BY id LIMIT 3'); const t = formatResult(r, { mode: 'column', width: 79 }).split('\n');
    check(t[0].startsWith('id') && /^-+ +-+ +-+$/.test(t[1]) && t[2].startsWith('CK-001'), 'column mode has a header, a rule and aligned rows', t.slice(0, 3)); check(t.every((l) => l.length <= 79), 'column mode fits 79 columns'); }
  has(formatResult(q("SELECT id, name FROM works WHERE id = 'CK-007'"), { mode: 'list' }), `CK-007|${byId['CK-007'].name}`, 'list mode');
  has(formatResult(q("SELECT id FROM works WHERE id = 'CK-007'"), { mode: 'box' }), '| CK-007 |', 'box mode');
  has(formatResult(q("SELECT id, name FROM works WHERE id = 'CK-007'"), { mode: 'csv' }), 'id,name\nCK-007,', 'csv mode');
  eq([sqlComplete('select 1'), sqlComplete('select 1;'), sqlComplete("select ';'"), sqlComplete("select 'a;b'; -- done")], [false, true, false, true], 'statement completeness');
  eq(splitStatements("select 'a;b'; select 2;"), ["select 'a;b'", 'select 2'], 'split statements outside strings');
}

// ================================================================================================================
if (want('works')) {
  section = 'works';
  eq(queryTokens('Which of the works use RAG?'), ['rag'], 'stop words are dropped');
  eq(searchWorks(PROJECTS, 'CK-007')[0].p.id, 'CK-007', 'search by id');
  eq(searchWorks(PROJECTS, 'chode')[0].p.id, 'CK-007', 'search by name');
  check(searchWorks(PROJECTS, 'rag').some((h) => /rag/i.test(h.p.name)), 'search finds RAG works');
  check(searchWorks(PROJECTS, 'python').length >= 5, 'search by stack');
  check(searchWorks(PROJECTS, 'discord bot').length >= 1 && searchWorks(PROJECTS, 'zzzqqq').length === 0, 'multi-word search and a miss');
  check(searchWorks(PROJECTS, 'python').every((h, i, a) => i === 0 || a[i - 1].score >= h.score), 'results are sorted by score');
  eq(JSON.stringify(searchWorks(PROJECTS, 'voice agents').map((h) => h.p.id)), JSON.stringify(searchWorks(PROJECTS, 'voice agents').map((h) => h.p.id)), 'search is deterministic');
  { const p = byId['CK-007']; const h1 = gitHistory(p), h2 = gitHistory(p);
    eq(h1.map((c) => c.hash), h2.map((c) => c.hash), 'git history is deterministic'); check(h1.length >= 6 && h1[h1.length - 1].msg === 'Initial commit', 'history ends at the initial commit'); check(h1.every((c, i) => i === 0 || h1[i - 1].date >= c.date), 'history is newest first');
    check(h1.every((c) => /^[0-9a-f]{40}$/.test(c.hash)), 'hashes look like hashes'); check(h1.some((c) => /Python/.test(c.msg)), 'messages come from the stack'); check(new Set(PROJECTS.map((x) => gitHistory(x)[0].hash)).size === PROJECTS.length, 'every work has its own history'); }
  eq(githubUrl(byId['CK-007']), 'https://github.com/chchchadzilla/chode', 'github url');
  eq([findRepo(PROJECTS, 'chode')?.id, findRepo(PROJECTS, 'https://github.com/chchchadzilla/chode.git')?.id, findRepo(PROJECTS, 'chchchadzilla/chode')?.id, findRepo(PROJECTS, 'git@github.com:chchchadzilla/chode.git')?.id, findRepo(PROJECTS, 'CK-007')?.id], ['CK-007', 'CK-007', 'CK-007', 'CK-007', 'CK-007'], 'findRepo spellings');
  eq([findRepo(PROJECTS, 'https://github.com/nobody/nothing'), findRepo(PROJECTS, 'left-pad')], [null, null], 'unknown remotes');
  eq(repoName(byId['CK-007']), 'chode', 'repo name');
  check(fortunes(PROJECTS).length > 50 && fortunes(PROJECTS).every((f) => String(f.p.metrics).includes(f.text)), 'fortunes are verbatim receipts');
  eq(unifiedDiff('a\nb\nc\n', 'a\nb\nc\n'), [], 'identical texts have no diff');
  eq(unifiedDiff('a\nb\nc\n', 'a\nB\nc\nd\n').map((l) => l.text), ['--- a/file', '+++ b/file', '@@ -1,3 +1,4 @@', ' a', '-b', '+B', ' c', '+d'], 'unified diff');
  eq(unifiedDiff(null, 'x\ny\n', { to: 'b/n.md' }).map((l) => l.text), ['--- /dev/null', '+++ b/n.md', '@@ -0,0 +1,2 @@', '+x', '+y'], 'diff for a new file');
  eq(diffLines(['a', 'b'], ['b', 'c']).map((o) => o.op + o.line), ['-a', ' b', '+c'], 'line diff');
  { const a = answerFor(PROJECTS, 'which works use rag?'); check(a.picks.length >= 1 && a.picks.length <= 5 && a.suggest.some((s) => s.startsWith('/open CK-')), 'chode answer names works and suggests /open', a); check(a.picks.every((k) => k.why.length > 20), 'each pick has a reason'); }
  check(answerFor(PROJECTS, 'zzzqqq').miss === true && answerFor(PROJECTS, 'zzzqqq').picks.length === 0, 'chode admits a miss');
  has(answerFor(PROJECTS, 'what are you?').lead, 'no model', 'chode says it has no model');
  has(answerFor(PROJECTS, 'how many works use python').lead, 'match', 'count questions get a count');
  eq(JSON.stringify(answerFor(PROJECTS, 'voice agents')), JSON.stringify(answerFor(PROJECTS, 'voice agents')), 'chode answers are deterministic');
  { const rep = orderReport([{ rel: 'a.py', name: 'a.py', ext: 'py', size: 30, text: 'x = 1  \n# TODO fix\n' }, { rel: 'empty.txt', name: 'empty.txt', ext: 'txt', size: 0, text: '' }, { rel: 'src', name: 'src', dir: true }], {});
    check(rep.files === 2 && rep.dirs === 1 && rep.score < 100 && rep.findings.some((f) => /README/.test(f.msg)) && rep.findings.some((f) => /TODO/.test(f.msg)) && rep.findings.some((f) => /empty file/.test(f.msg)) && rep.findings.some((f) => /trailing whitespace/.test(f.msg)), 'order report finds the problems', rep.findings);
    const clean = orderReport([{ rel: 'README.md', name: 'README.md', ext: 'md', size: 20, text: '# Title\n\nHello there.\n' }, { rel: '.gitignore', name: '.gitignore', ext: '', size: 5, text: '*.tmp\n' }, { rel: 'LICENSE', name: 'LICENSE', ext: '', size: 5, text: 'MIT.\n' }], { hasGit: true }); eq([clean.score, clean.grade], [100, 'A'], 'a clean folder gets an A'); }
  eq(proposeEdit('a.txt', 'one  \ntwo\n').text, 'one\ntwo\n', 'proposeEdit strips trailing whitespace');
  eq(proposeEdit('run.bat', 'echo hi\r\n').text, '@ECHO OFF\r\necho hi\r\n', 'proposeEdit keeps CRLF and adds @ECHO OFF');
  eq(proposeEdit('notes.md', 'hello\n').text, '# notes\n\nhello\n', 'proposeEdit adds a title');
  has(proposeEdit('x.py', 'def f():\n    return 1\n').text, '"""x.py: 2 lines, 1 function.', 'proposeEdit adds a docstring');
  eq(proposeEdit('a.csv', 'a,b\n'), null, 'proposeEdit leaves tidy files alone');
  check(wrapText('one two three four five six seven', 12).split('\n').every((l) => l.length <= 12), 'wrapText');
  check(hashStr('a') !== hashStr('b') && hashStr('a') === hashStr('a'), 'hashStr');
}

// ================================================================================================================
// the whole shell, headless
// ================================================================================================================
function world() {
  const fs = createFs({ persistKey: 'test.fs' });
  const handlers = new Map(); const settings = new Map(); const log = { launched: [], opened: [], ran: [], projects: [], power: [] };
  const os = {
    fs, apps: new Map(), width: 800, height: 600, version: '4.00.950 C', log,
    on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); }, emit(ev, ...a) { for (const fn of handlers.get(ev) || []) fn(...a); },
    settings: { get: (k) => settings.get(k), set: (k, v) => settings.set(k, v) },
    icons: { has: () => true, register() {}, project: () => 'data:,', url: () => 'data:,' },
    registerApp(def) { os.apps.set(def.id, def); os.emit('app:register', def); },
    launch(id, args) { log.launched.push([id, args]); return null; }, open(path) { log.opened.push(path); }, run(cmd) { log.ran.push(cmd); const head = cmd.trim().split(/\s+/)[0].toLowerCase().replace(/\.exe$/, ''); for (const d of os.apps.values()) if (d.id === head || String(d.exe).toLowerCase().replace(/\.exe$/, '') === head) { log.launched.push([d.id, { viaRun: cmd }]); return true; } return false; },
    findProject(q) { const s = String(q).trim().toLowerCase(); return PROJECTS.find((p) => p.id.toLowerCase() === s || p.slug === s || (p.dos || '').toLowerCase() === s || p.name.toLowerCase() === s) || null; },
    openProject(id) { log.projects.push(id); }, workArea: () => ({ x: 0, y: 0, w: 800, h: 572 }), sound: { play() {} },
    wm: { windows: [{ id: 'w1', appId: 'notepad', title: 'Untitled - Notepad', closed: false, close() { this.closed = true; } }], active: null },
    shutdown() { log.power.push('off'); }, restart(o) { log.power.push(o?.dos ? 'dos' : 'restart'); }, bsod(m) { log.power.push('bsod'); },
  };
  return { os, fs, log, settings };
}
function fakeCon() {
  const con = { cols: 80, rows: 25, busy: false, closed: false, out: '', color: [7, 0], lines: [], keys: [] };
  con.write = (t) => { con.out += stripAnsi(String(t)); };
  con.flush = () => {}; con.clear = () => { con.out += '<CLS>'; };
  con.column = () => con.out.length - con.out.lastIndexOf('\n') - 1;
  con.readLine = async (o) => { if (!con.lines.length) throw new Interrupt('closed'); const v = con.lines.shift(); con.out += (v == null ? '^Z' : o?.mask ? '' : v) + '\n'; return v; };
  con.readKey = async () => (con.keys.length ? con.keys.shift() : ' ');
  con.sleep = async () => {}; con.check = () => {}; con.resetInterrupt = () => {};
  con.live = () => ({ set() {}, done(t) { if (t) con.write(t); } });
  con.setColor = (f, b) => { con.color = [f, b]; };
  return con;
}
async function boot() {
  const w = world(); const ctx = { PROJECTS, CATEGORIES, DB, byId };
  const { populate } = await import('../../site/src/os/projectfs.js');
  populate(w.os, ctx);
  w.os.registerApp({ id: 'notepad', name: 'Notepad', exe: 'NOTEPAD.EXE', fileTypes: ['txt'], launch() {} });
  w.os.registerApp({ id: 'project', name: 'Works Viewer', exe: 'WORKS.EXE', launch() {} });
  const con = fakeCon(); const sh = createShell(w.os, ctx, con, {});
  sh.tools = setupTools(w.os, ctx);
  installDos(sh); installAdmin(sh); installPython(sh); installGit(sh); installChode(sh); installSqlite(sh);
  sh.cwd = 'C:\\';
  const run = async (line, { lines = [], keys = [] } = {}) => { con.out = ''; con.lines = lines.slice(); con.keys = keys.slice(); let code; try { code = await sh.runLine(line); } catch (e) { code = 'threw ' + (e?.why || e?.message); check(false, `"${line}" ran out of input or threw: ${e?.why || e?.stack}`, con.out); } return { out: con.out, code }; };
  return { ...w, ctx, con, sh, run };
}

if (want('shell')) {
  section = 'shell';
  const W = await boot(); const { run, sh, fs, os, log } = W; let r;
  const N = PROJECTS.length;

  // --- DIR and navigation
  r = await run('dir'); has(r.out, ' Volume in drive C is CHADOWS95'); has(r.out, ' Volume Serial Number is 1995-0824'); has(r.out, ' Directory of C:\\'); has(r.out, 'bytes free');
  check(/^PROJECTS {5,}<DIR> +\d\d-\d\d-\d\d +\d+:\d\d[ap] Projects$/m.test(r.out), 'DIR line for a folder', r.out);
  check(/^AUTOEXEC BAT +[\d,]+ {2}\d\d-\d\d-\d\d +\d+:\d\d[ap] AUTOEXEC\.BAT$/m.test(r.out), 'DIR line for a file (8.3 + size + date + long name)', r.out);
  check(/^README~1 TXT +[\d,]+ .* README FIRST\.txt$/m.test(r.out), 'DIR shows the short and the long name', r.out);
  check(/^ +\d+ file\(s\) +[\d,]+ bytes\n +\d+ dir\(s\) +[\d,]{9,} bytes free/m.test(r.out), 'DIR totals with thousands separators', r.out);
  r = await run('dir /w'); has(r.out, '[PROJECTS]', 'DIR /W brackets folders');
  r = await run('dir /b'); check(r.out.split('\n').includes('Projects') && !r.out.includes('Volume'), 'DIR /B is bare', r.out);
  r = await run('dir /ad /b'); check(!r.out.includes('AUTOEXEC'), 'DIR /AD lists only folders', r.out);
  r = await run('dir *.bat'); has(r.out, 'AUTOEXEC'); lacks(r.out, 'CONFIG');
  r = await run('dir nope.txt'); has(r.out, 'File not found'); eq(r.code, 1, 'DIR of nothing sets errorlevel 1');
  r = await run('dir "C:\\My Documents" /s /b'); has(r.out, 'C:\\My Documents\\Storyboard\\panel1.jpg', 'DIR /S /B prints full paths');
  r = await run('dir C:\\Chadows\\Media /s'); has(r.out, 'Total files listed:', 'DIR /S totals');
  r = await run('cd Projects'); eq(sh.cwd, 'C:\\Projects', 'CD');
  r = await run('cd'); eq(r.out, 'C:\\Projects\n', 'CD alone prints the directory');
  r = await run('cd..'); eq(sh.cwd, 'C:\\', 'CD.. glued');
  r = await run('cd My Documents'); eq(sh.cwd, 'C:\\My Documents', 'CD with an unquoted space');
  r = await run('cd \\progra~1'); eq(sh.cwd, 'C:\\Program Files', 'CD by 8.3 name');
  r = await run('cd nowhere'); has(r.out, 'Invalid directory'); eq(r.code, 1, 'CD error code');
  r = await run('d:'); eq(sh.cwd, 'D:\\', 'drive switch'); r = await run('dir'); has(r.out, 'Volume in drive D is CHAD_95');
  r = await run('c:'); eq(sh.cwd, 'C:\\Program Files', 'switching back restores that drive\'s directory');
  r = await run('a:'); has(r.out, 'Not ready reading drive A'); has(r.out, 'Abort, Retry, Fail?');
  r = await run('z:'); has(r.out, 'Invalid drive specification');
  r = await run('cd \\'); eq(sh.cwd, 'C:\\', 'CD \\');

  // --- errors
  r = await run('frobnicate'); eq(r.out, 'Bad command or file name\n', 'unknown command'); eq(r.code, 1, 'unknown command errorlevel');
  r = await run('type nope.txt'); has(r.out, 'File not found');
  r = await run('del C:\\Projects\\README.txt'); has(r.out, 'Access is denied'); check(fs.exists('C:\\Projects\\README.txt'), 'read-only files survive DEL');
  r = await run('echo x > C:\\Projects\\mine.txt'); has(r.out, 'Access is denied'); check(!fs.exists('C:\\Projects\\mine.txt'), 'cannot write into the works');
  r = await run('md D:\\new'); has(r.out, 'Access is denied', 'cannot write to the CD');

  // --- files
  await run('cd "\\My Documents"');
  r = await run('md scratch'); check(fs.isDir('C:\\My Documents\\scratch'), 'MD'); r = await run('md scratch'); has(r.out, 'Directory already exists');
  await run('cd scratch');
  r = await run('echo hello world > a.txt'); eq(fs.read('C:\\My Documents\\scratch\\a.txt'), 'hello world\r\n', 'ECHO > file');
  r = await run('echo second >> a.txt'); eq(fs.read('C:\\My Documents\\scratch\\a.txt'), 'hello world\r\nsecond\r\n', '>> appends');
  r = await run('type a.txt'); eq(r.out, 'hello world\nsecond\n', 'TYPE');
  r = await run('copy a.txt b.txt'); has(r.out, '1 file(s) copied'); check(fs.isFile('C:\\My Documents\\scratch\\b.txt'), 'COPY');
  r = await run('copy a.txt a.txt'); has(r.out, 'File cannot be copied onto itself');
  r = await run('copy *.txt ..'); has(r.out, '2 file(s) copied'); check(fs.isFile('C:\\My Documents\\b.txt'), 'COPY wildcard into a directory');
  r = await run('ren b.txt c.txt'); check(fs.isFile('C:\\My Documents\\scratch\\c.txt') && !fs.exists('C:\\My Documents\\scratch\\b.txt'), 'REN');
  r = await run('ren nope.txt x.txt'); has(r.out, 'Duplicate file name or file not found');
  r = await run('move c.txt d.txt'); has(r.out, '[ok]'); check(fs.isFile('C:\\My Documents\\scratch\\d.txt'), 'MOVE');
  r = await run('copy con typed.txt', { lines: ['line one', 'line two', null] }); eq(fs.read('C:\\My Documents\\scratch\\typed.txt'), 'line one\r\nline two\r\n', 'COPY CON');
  r = await run('del d.txt'); check(!fs.exists('C:\\My Documents\\scratch\\d.txt'), 'DEL'); r = await run('del d.txt'); has(r.out, 'File not found');
  r = await run('attrib +r a.txt'); r = await run('del a.txt'); has(r.out, 'Access is denied', 'DEL respects read-only'); r = await run('attrib a.txt'); check(/R +A\.TXT/.test(r.out), 'ATTRIB shows R', r.out); await run('attrib -r a.txt');
  r = await run('echo.'); eq(r.out, '\n', 'ECHO. prints a blank line'); r = await run('echo'); eq(r.out, 'ECHO is on\n', 'ECHO alone');
  r = await run('echo a & echo b'); eq(r.out, 'a\nb\n', '& runs both');
  r = await run('dir nope && echo yes'); lacks(r.out, 'yes', '&& stops after a failure');
  r = await run('dir nope || echo fallback'); has(r.out, 'fallback', '|| runs after a failure');
  r = await run('ver && echo ok'); has(r.out, 'ok', '&& continues after success');
  r = await run('type a.txt | find "second"'); eq(r.out, 'second\n', 'pipe into FIND');
  r = await run('type a.txt | find /c /v "zzz"'); eq(r.out, '2\n', 'FIND /C /V');
  r = await run('find /i /n "HELLO" a.txt'); has(r.out, '---------- A.TXT'); has(r.out, '[1]hello world');
  r = await run('type a.txt | sort /r'); eq(r.out, 'second\nhello world\n', 'pipe into SORT /R');
  r = await run('dir /b | sort > listing.txt'); check(fs.read('C:\\My Documents\\scratch\\listing.txt').includes('a.txt'), 'pipe then redirect');
  r = await run('dir C:\\Projects /s /b | find /c "README.md"'); eq(r.out.trim(), String(N), `one README.md per work (${N})`);
  r = await run('type a.txt > nul'); eq(r.out, '', '> nul');
  r = await run('dir C:\\Chadows\\System | more', { keys: ['q'] }); has(r.out, 'NODE_M~1 DLL', 'MORE at the end of a pipe');
  r = await run('tree C:\\Chadows /f'); has(r.out, '+---'); has(r.out, 'Directory PATH listing');
  r = await run('rd C:\\Chadows'); has(r.out, 'Access is denied'); r = await run('cd .. & rd scratch'); has(r.out, 'not empty');
  await run('cd scratch');

  // --- environment
  r = await run('set NAME=Chad & echo hi %NAME%'); has(r.out, 'hi %NAME%', 'expansion happens before the line runs (like DOS)');
  r = await run('echo hi %NAME%'); eq(r.out, 'hi Chad\n', 'SET then expand'); r = await run('set NAME'); eq(r.out, 'NAME=Chad\n', 'SET prefix');
  r = await run('echo %WORKS% %CD%'); eq(r.out, `${N} C:\\My Documents\\scratch\n`, 'built-in variables');
  r = await run('prompt $N$G'); eq(sh.prompt(), 'C>', 'PROMPT'); await run('prompt'); eq(sh.prompt(), 'C:\\My Documents\\scratch>', 'PROMPT reset');
  r = await run('path'); has(r.out, 'PATH=C:\\CHADOWS'); r = await run('color 0a'); eq(W.con.color, [10, 0], 'COLOR'); r = await run('color 11'); eq(r.code, 1, 'COLOR with equal colours fails');
  r = await run('ver'); has(r.out, 'Chadows 95. [Version 4.00.950]'); r = await run('vol'); has(r.out, 'Volume in drive C is CHADOWS95');
  r = await run('date /t'); check(/^\w{3} \d\d-\d\d-\d\d\n$/.test(r.out), 'DATE /T', r.out); r = await run('time /t'); check(/^\d+:\d\d:\d\d\.\d\d[ap]\n$/.test(r.out), 'TIME /T', r.out);
  r = await run('mem'); has(r.out, 'Conventional'); r = await run('title Hello'); eq(sh.title, 'Hello', 'TITLE');
  r = await run('doskey ll=dir /b $*'); r = await run('ll *.txt'); has(r.out, 'a.txt', 'DOSKEY macro');
  r = await run('dir /?'); has(r.out, 'Displays a list of files'); r = await run('help copy'); has(r.out, 'COPY source'); r = await run('help'); has(r.out, 'Try: cd \\Projects, dir, type README.md, python, git log, pip install chode'); r = await run('help chad'); has(r.out, 'Displays or modifies Chad.');
  r = await run('cls'); has(r.out, '<CLS>');

  // --- batch
  fs.write('C:\\My Documents\\scratch\\t.bat', ['@echo off', 'rem a comment', 'echo arg=%1 all=%*', 'if exist a.txt echo found a', 'if not exist zzz.txt echo no zzz', 'if "%1"=="go" goto skip', 'echo not skipped', ':skip', 'set N=x', ':loop', 'set N=%N%x', 'if not "%N%"=="xxxx" goto loop', 'echo N=%N%', 'pause', 'for %%f in (one two) do echo item %%f', 'dir nope > nul', 'if errorlevel 1 echo failed as expected', 'echo done'].join('\r\n'));
  r = await run('t go now'); eq(r.out, 'arg=go all=go now\nfound a\nno zzz\nN=xxxx\nPress any key to continue . . . \nitem one\nitem two\nfailed as expected\ndone\n', 'batch file: @, REM, %1, IF EXIST, GOTO loop, PAUSE, FOR, ERRORLEVEL');
  r = await run('t.bat stay'); has(r.out, 'not skipped', 'batch by full name with a different argument');
  fs.write('C:\\My Documents\\scratch\\loud.bat', 'echo hi\r\n'); r = await run('loud'); has(r.out, '>echo hi\nhi', 'batch echo is on by default');
  fs.write('C:\\My Documents\\scratch\\spin.bat', ':a\r\ngoto a\r\n'); r = await run('spin'); has(r.out, 'looked like a loop', 'runaway batch files are stopped');
  r = await run('tour fast'); has(r.out, 'Chad-DOS in four stops'); has(r.out, `${N} works built with`); has(r.out, 'category'); has(r.out, 'pip install chode', 'TOUR.BAT runs from the PATH');
  await run('cd \\'); r = await run('autoexec'); has(r.out, `${N} works loaded. Coffee not found.`, 'AUTOEXEC.BAT runs');
  await run('cd "\\My Documents\\scratch"');

  // --- completion
  const comp = (s) => sh.complete(s)?.list || [];
  check(comp('di').includes('dir'), 'completes commands'); check(comp('DI').includes('DIR'), 'completes commands in the typed case');
  eq(comp('cd \\Pro'), ['"\\Program Files"', '\\Projects'], 'completes paths, quoting when needed'); eq(comp('cd "\\My'), ['"\\My Documents"'], 'completes inside an open quote');
  eq(comp('type C:\\AUTO'), ['C:\\AUTOEXEC.BAT'], 'completes files'); eq(comp('cd \\PROGRA~'), ['\\PROGRA~1'], 'completes 8.3 names');
  check(comp('cd C:\\').every((x) => !/\.(bat|sys|txt)"?$/i.test(x)), 'CD only completes folders', comp('cd C:\\'));
  check(comp('git st').includes('status') && comp('pip install ch').includes('chode') && comp('help di').includes('dir'), 'completes subcommands');
  eq(sh.complete('dir | mo')?.list.includes('more'), true, 'completes a command after a pipe');

  // --- unix and powershell spellings
  r = await run('ls'); has(r.out, 'a.txt'); r = await run('ls -la'); check(/^-rw.* a\.txt$/m.test(r.out), 'ls -l', r.out); r = await run('pwd'); eq(r.out, 'C:\\My Documents\\scratch\n', 'pwd');
  r = await run('cat a.txt'); eq(r.out, 'hello world\nsecond\n', 'cat'); r = await run('touch new.txt'); check(fs.isFile('C:\\My Documents\\scratch\\new.txt'), 'touch');
  r = await run('cp a.txt z.txt && mv z.txt y.txt && rm y.txt'); check(!fs.exists('C:\\My Documents\\scratch\\y.txt') && !fs.exists('C:\\My Documents\\scratch\\z.txt') && r.code === 0, 'cp, mv, rm');
  r = await run('grep -n -i HELLO a.txt'); eq(r.out, '1:hello world\n', 'grep -n -i'); r = await run('cat a.txt | grep -c o'); eq(r.out, '2\n', 'grep -c on a pipe'); r = await run('grep nope a.txt'); eq(r.code, 1, 'grep with no match exits 1');
  r = await run('which python'); has(r.out, 'PYTHON.EXE'); r = await run('which dir'); has(r.out, 'internal command'); r = await run('which nope'); eq(r.code, 1, 'which miss');
  r = await run('man ls'); has(r.out, 'Lists a directory'); r = await run('history'); eq(r.code, 0, 'history'); r = await run('whoami'); eq(r.out, 'chadows95\\visitor\n', 'whoami');
  r = await run('rm -rf /'); has(r.out, 'refusing'); check(fs.isDir('C:\\Projects'), 'rm -rf / does nothing');
  r = await run('sudo rm a.txt', { lines: ['hunter2'] }); has(r.out, 'not in the sudoers file'); lacks(r.out, 'hunter2', 'sudo does not echo the password'); check(fs.isFile('C:\\My Documents\\scratch\\a.txt'), 'sudo did nothing');
  r = await run('Get-ChildItem'); has(r.out, 'Mode                LastWriteTime'); has(r.out, 'a.txt'); r = await run('gci -Name'); has(r.out, 'a.txt');
  r = await run('Get-Content a.txt'); eq(r.out, 'hello world\nsecond\n', 'Get-Content'); r = await run('Set-Location ..'); eq(sh.cwd, 'C:\\My Documents', 'Set-Location'); await run('cd scratch');
  r = await run('head -n 1 a.txt'); eq(r.out, 'hello world\n', 'head'); r = await run('wc -l a.txt'); has(r.out, '2 a.txt');

  // --- admin
  r = await run('ping -n 2 gnome'); has(r.out, 'Reply from 192.0.2.11'); has(r.out, 'Packets: Sent = 2, Received = 2, Lost = 0');
  r = await run('ping coffee'); has(r.out, 'Request timed out.'); eq(r.code, 1, 'ping coffee fails');
  r = await run('ipconfig /all'); has(r.out, '192.0.2.95'); has(r.out, 'reserved for documentation');
  r = await run('tracert fortuitv'); has(r.out, 'Trace complete.'); r = await run('netstat'); has(r.out, 'Active Connections'); r = await run('hostname'); eq(r.out, 'CHADOWS95\n', 'hostname');
  r = await run('systeminfo'); has(r.out, 'Registered Owner:          Chad Keith'); has(r.out, `${N} in ${CATEGORIES.length} categories`);
  for (const cmd of ['ping gnome', 'ipconfig /all', 'tracert example.com', 'netstat -n', 'systeminfo', 'whoami /all']) { const o = (await run(cmd)).out; const ips = o.match(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g) || []; check(ips.every((ip) => /^(192\.0\.2|198\.51\.100|203\.0\.113|127\.0\.0|255\.255\.255)\./.test(ip)), `${cmd}: every address is from a documentation range`, ips); }
  r = await run('tasklist'); has(r.out, 'NOTEPAD.EXE'); has(r.out, 'GNOME.SYS'); const pid = /NOTEPAD\.EXE +(\d+)/.exec(r.out)[1];
  r = await run('taskkill /im gnome.sys'); has(r.out, 'could not be terminated'); r = await run(`taskkill /pid ${pid}`); has(r.out, 'SUCCESS'); check(os.wm.windows[0].closed, 'TASKKILL really closes the window');
  r = await run('taskkill /pid 99999'); has(r.out, 'not found');
  r = await run('chkdsk'); has(r.out, 'bytes total disk space'); has(r.out, `${N} works, and one gnome`);
  r = await run('format c:', { lines: ['y'] }); has(r.out, 'WILL BE LOST'); has(r.out, 'Format terminated.'); check(fs.isDir('C:\\Projects') && fs.list('C:\\Projects').length > 5, 'FORMAT C: formats nothing');
  r = await run('format c:', { lines: ['n'] }); has(r.out, 'Good call.');
  r = await run('deltree /y C:\\Chadows'); has(r.out, 'load-bearing'); check(fs.isDir('C:\\Chadows\\System'), 'DELTREE refuses system folders');
  r = await run('deltree /y C:\\Projects'); has(r.out, 'staying'); r = await run('md junk & echo x > junk\\f.txt & deltree /y junk'); check(!fs.exists('C:\\My Documents\\scratch\\junk'), 'DELTREE deletes a visitor folder');
  r = await run('shutdown'); eq(log.power, [], 'SHUTDOWN alone only prints usage'); r = await run('shutdown /r'); eq(log.power, ['restart'], 'SHUTDOWN /R calls the kernel'); r = await run('shutdown /s'); eq(log.power, ['restart', 'off'], 'SHUTDOWN /S calls the kernel');
  r = await run('crash'); eq(log.power[2], 'bsod', 'CRASH calls os.bsod');
  r = await run('fortune'); check(/"[^"]+"\n +-- .+ \(CK-\d{3}\)/.test(r.out), 'FORTUNE', r.out);
  r = await run('doom'); has(r.out, 'is not installed.'); r = await run('octotet'); has(r.out, 'is not installed.');
  os.registerApp({ id: 'slopcop', name: 'Slop Cop 3D', exe: 'SLOPCOP.EXE', launch() {} }); r = await run('slopcop'); check(log.launched.some((l) => l[0] === 'slopcop'), 'SLOPCOP launches the game when installed'); r = await run('doom'); has(r.out, 'SLOP COP 3D');
  r = await run('tuity'); has(r.out, '-- Tuity'); r = await run('works voice'); has(r.out, 'CK-'); r = await run('works'); has(r.out, `${N} works.`);
  r = await run('open CK-007'); has(r.out, 'Opening CK-007'); check(log.launched.some((l) => l[0] === 'project' && l[1].id === 'CK-007'), 'OPEN launches the works viewer');
  r = await run('notepad'); check(log.launched.some((l) => l[0] === 'notepad'), 'apps run by exe name');
  r = await run('edit a.txt'); check(log.launched.some((l) => l[0] === 'notepad' && l[1].path === 'C:\\My Documents\\scratch\\a.txt'), 'EDIT opens Notepad on the file');
  r = await run('start a.txt'); eq(log.opened[log.opened.length - 1], 'C:\\My Documents\\scratch\\a.txt', 'START opens a file');
  r = await run(byId['CK-001'].dos); check(log.projects.includes('CK-001'), 'a work\'s DOS name opens it');

  // --- python
  r = await run('python --version'); eq(r.out, 'Python 3.11.95\n', 'python --version');
  r = await run('python -c "print(2 ** 64, sum(range(101)))"'); eq(r.out, '18446744073709551616 5050\n', 'python -c');
  r = await run('python -c "import chad; print(chad.count(), len(chad.works), chad.find(\'chode\')[0][\'id\'], len(chad.categories()))"'); eq(r.out, `${N} ${N} CK-007 ${CATEGORIES.length}\n`, 'import chad');
  r = await run('python -c "import chad; print(chad.open(\'CK-007\'))"'); has(r.out, 'Opened CK-007'); eq(log.launched[log.launched.length - 1], ['project', { id: 'CK-007' }], 'chad.open launches the viewer');
  for (const [f, needle] of [['fizzbuzz.py" "15', '13 14 FizzBuzz'], ['shelves.py', 'total'], ['primes.py', '25 primes under 100'], ['toolbox.py', 'different tools across']]) { r = await run(`python "C:\\Program Files\\Python\\Examples\\${f}"`); has(r.out, needle, `example ${f}`); lacks(r.out, 'Traceback', `example ${f} has no traceback`); eq(r.code, 0, `example ${f} exit code`); }
  fs.write('C:\\My Documents\\scratch\\bad.py', 'def f(x):\n    return 1 / x\n\nprint(f(0))\n'); r = await run('python bad.py'); has(r.out, 'File "bad.py", line 2, in f\n    return 1 / x\nZeroDivisionError: division by zero'); eq(r.code, 1, 'a script error exits 1');
  r = await run('python bad.py && echo fine'); lacks(r.out, 'fine', 'python exit code chains');
  fs.write('C:\\My Documents\\scratch\\io.py', 'with open("out.txt", "w") as f:\n    f.write("from python\\n")\nprint(open("a.txt").read().split()[0])\nimport sys\nprint(sys.argv[1:])\nsys.exit(3)\n'); r = await run('python io.py x y'); eq(r.out, "hello\n['x', 'y']\n", 'script reads files and argv'); eq(r.code, 3, 'sys.exit code'); eq(fs.read('C:\\My Documents\\scratch\\out.txt'), 'from python\n', 'script wrote a real file');
  r = await run('python -c "open(\'C:/Projects/x.txt\', \'w\').write(\'no\')"'); has(r.out, 'PermissionError', 'python cannot write into the works');
  r = await run('python nope.py'); has(r.out, "can't open file 'nope.py'"); eq(r.code, 2, 'missing script');
  r = await run('python', { lines: ['x = 21', 'x * 2', 'def sq(n):', '    return n * n', '', 'sq(12)', 'for i in range(2):', '    print(i)', '', 'pritn(1)', 'import chad', 'chad.count()', 'exit()'] });
  has(r.out, 'Python 3.11.95'); has(r.out, '>>> x * 2\n42\n'); has(r.out, '>>> def sq(n):\n...     return n * n\n... \n>>> sq(12)\n144\n'); has(r.out, '...     print(i)\n... \n0\n1\n'); has(r.out, "NameError: name 'pritn' is not defined"); has(r.out, `>>> chad.count()\n${N}\n`); eq(r.code, 0, 'REPL exit()');
  r = await run('python', { lines: ['1 + 1', null] }); has(r.out, '2\n'); eq(r.code, 0, 'Ctrl+Z leaves the REPL');
  r = await run('echo print(6 * 7) | python'); eq(r.out, '42\n', 'python reads a piped program');
  r = await run('pip --version'); has(r.out, 'pip 1.9.95'); r = await run('pip list'); has(r.out, 'chad'); lacks(r.out, 'chode', 'chode is not listed before install');
  r = await run('pip install numpy'); has(r.out, 'No matching distribution found for numpy'); eq(r.code, 1, 'pip miss');

  // --- chode: before and after
  r = await run('chode'); has(r.out, "'chode' is not recognized as an internal or external command"); has(r.out, 'pip install chode'); eq(r.code, 9009, 'chode before install'); check(!fs.exists('C:\\Program Files\\Chode'), 'no Chode folder yet'); check(!os.apps.has('chode'), 'no Chode app yet');
  r = await run('pip install chode'); has(r.out, 'Collecting chode'); has(r.out, 'Successfully installed chode-1.0.0'); eq(r.code, 0, 'pip install chode');
  check(fs.isFile('C:\\Program Files\\Chode\\CHODE.EXE') && fs.isFile('C:\\Program Files\\Chode\\README.TXT') && fs.isFile('C:\\Program Files\\Chode\\LICENSE.TXT'), 'Chode files exist'); check(os.apps.has('chode') && os.apps.get('chode').startMenu === 'Programs', 'Chode is registered for the Start menu'); eq(W.settings.get('terminal.chodeInstalled'), true, 'the install is remembered in settings');
  check(fs.exists('C:\\Chadows\\Start Menu\\Programs\\Chode.lnk'), 'Start menu shortcut exists');
  r = await run('pip install chode'); has(r.out, 'Requirement already satisfied'); r = await run('pip list'); has(r.out, 'chode       1.0.0');
  r = await run('chode --version'); has(r.out, 'chode 1.0.0'); r = await run('chode --help'); has(r.out, 'no language model');
  r = await run('chode "which works use rag"'); has(r.out, 'CK-'); has(r.out, '/open CK-');
  r = await run('chode', { lines: ['what are you?', '/find python', '/works', '/open CK-007', '/order', '/nope', '/exit'] });
  has(r.out, 'demo build with no language model attached'); has(r.out, "Answers come from a keyword search over Chad's project index"); has(r.out, 'ORDER  repo hygiene for C:\\My Documents\\scratch'); has(r.out, 'score'); has(r.out, 'Unknown command /nope'); has(r.out, 'Opening CK-007'); eq(r.code, 0, 'chode session exits cleanly');
  fs.write('C:\\My Documents\\scratch\\messy.txt', 'needs a trim   \nfine\n');
  r = await run('chode', { lines: ['/diff messy.txt', 'n', '/exit'] }); has(r.out, 'Proposed change to messy.txt'); has(r.out, '-needs a trim'); has(r.out, '+needs a trim\n'); has(r.out, 'Nothing was written'); eq(fs.read('C:\\My Documents\\scratch\\messy.txt'), 'needs a trim   \nfine\n', '/diff with "n" writes nothing');
  r = await run('chode', { lines: ['/diff messy.txt', 'y', '/exit'] }); has(r.out, 'Applied.'); eq(fs.read('C:\\My Documents\\scratch\\messy.txt'), 'needs a trim\nfine\n', '/diff with "y" really edits the file');
  await run('cd \\Projects'); r = await run('chode diff'); has(r.out, 'read-only', '/diff refuses in the works'); await run('cd "\\My Documents\\scratch"');
  { const W2 = await boot(); check(!W2.sh.tools.chodeInstalled(), 'a fresh machine has no chode'); W2.settings.set('terminal.chodeInstalled', true); const t2 = setupTools(W2.os, W2.ctx); check(t2.chodeInstalled() && W2.fs.isFile('C:\\Program Files\\Chode\\CHODE.EXE') && W2.os.apps.has('chode'), 'the install comes back on the next boot'); }

  // --- sqlite
  r = await run('sqlite3 projects.db "select count(*) from works"'); has(r.out, String(N));
  r = await run('sqlite3', { lines: ['.tables', '.schema', 'select category, count(*) as n', 'from works group by category', 'order by n desc limit 3;', "select id from works where name like '%chode%';", 'select nope from works;', 'drop table works;', '.mode list', "select id, type from works where id = 'CK-007';", '.bogus', '.quit'] });
  has(r.out, 'SQLite version'); has(r.out, 'sqlite> .tables\nworks\n'); has(r.out, 'CREATE TABLE works('); has(r.out, '   ...> '); check(/category +n\n-+ +-+\n/.test(r.out), 'aligned header and rule', r.out); has(r.out, 'CK-007'); has(r.out, 'Error: no such column: nope'); has(r.out, `CK-007|${byId['CK-007'].type}`); has(r.out, 'unknown command'); eq(r.code, 0, 'sqlite .quit');
  r = await run('sqlite3 nothere.db', { lines: ['.tables', 'select * from works;', '.quit'] }); has(r.out, 'in-memory'); has(r.out, 'no such table: works');

  // --- git
  const workDir = os.works.dirOf('CK-007'); await run(`cd "${workDir}"`); eq(sh.cwd, workDir, 'cd into a work folder');
  r = await run('git --version'); eq(r.out, 'git version 1.9.95.chadows\n', 'git --version');
  r = await run('git status'); has(r.out, 'On branch main'); has(r.out, "up to date with 'origin/main'"); has(r.out, 'nothing to commit, working tree clean');
  r = await run('git log --oneline'); const first = r.out; check(/^[0-9a-f]{7} \(HEAD -> main, origin\/main\) /.test(r.out), 'git log --oneline decorates HEAD', r.out); has(r.out, 'Initial commit'); has(r.out, 'https://github.com/chchchadzilla/chode');
  r = await run('git log --oneline'); eq(r.out, first, 'git log is the same every time');
  r = await run('git log -n 2', { keys: [' ', ' ', ' '] }); check((r.out.match(/^commit [0-9a-f]{40}/gm) || []).length === 2, 'git log -n 2', r.out); has(r.out, 'Author: Chad Keith <chad@chadows95.example>'); check(/Date: {3}\w{3} \w{3} \d+ \d\d:\d\d:\d\d \d{4} \+0000/.test(r.out), 'git log date line', r.out);
  r = await run('git remote -v'); eq(r.out, 'origin  https://github.com/chchchadzilla/chode.git (fetch)\norigin  https://github.com/chchchadzilla/chode.git (push)\n', 'git remote -v shows the real URL');
  r = await run('git branch'); eq(r.out, '* main\n', 'git branch'); r = await run('git diff'); eq(r.out, '', 'git diff on a clean tree');
  r = await run('git blame README.md', { keys: Array(20).fill(' ') }); has(r.out, '(Chad Keith 20'); has(r.out, 'always Chad');
  r = await run('git push'); has(r.out, 'denied to visitor'); eq(r.code, 128, 'git push is refused');
  r = await run('git commit -m x'); has(r.out, 'read-only'); r = await run('git frob'); has(r.out, "is not a git command");
  await run(`cd "${os.works.dirOf('CK-001')}"`); r = await run('git remote -v'); lacks(r.out, 'github.com', 'a private work prints no made-up remote'); r = await run('git log --oneline'); check(r.out !== first && /Initial commit/.test(r.out), 'another work has another history');
  await run('cd C:\\'); r = await run('git status'); has(r.out, 'fatal: not a git repository'); eq(r.code, 128, 'git outside a repository');
  await run('cd "\\My Documents"');
  r = await run('git clone https://github.com/nobody/nothing'); has(r.out, "Cloning into 'nothing'..."); has(r.out, 'remote: Repository not found.'); has(r.out, "fatal: repository 'https://github.com/nobody/nothing/' not found"); eq(r.code, 128, 'unknown remote fails like git');
  r = await run('git clone left-pad'); has(r.out, "fatal: repository 'left-pad' does not exist");
  r = await run('git clone https://github.com/chchchadzilla/chode'); has(r.out, "Cloning into 'chode'..."); has(r.out, 'Receiving objects: 100%'); has(r.out, 'Resolving deltas: 100%'); eq(r.code, 0, 'git clone by URL');
  check(fs.isFile('C:\\My Documents\\chode\\README.md') && fs.read('C:\\My Documents\\chode\\README.md').includes(byId['CK-007'].desc) && fs.isDir('C:\\My Documents\\chode\\.git'), 'the clone has that work\'s files and a .git');
  r = await run('git clone chode'); has(r.out, "already exists and is not an empty directory"); r = await run('cd \\Projects & git clone chode'); has(r.out, 'Permission denied'); await run('cd "\\My Documents\\chode"');
  r = await run('dir /b'); lacks(r.out, '.git', '.git is hidden from DIR'); r = await run('dir /a /b'); has(r.out, '.git', 'DIR /A shows it');
  r = await run('git status'); has(r.out, 'nothing to commit, working tree clean'); r = await run('git log --oneline'); eq(r.out.split('\n')[0], first.split('\n')[0], 'the clone has the same history as the work');
  await run('echo my notes > NOTES.md'); fs.write('C:\\My Documents\\chode\\STACK.txt', fs.read('C:\\My Documents\\chode\\STACK.txt') + 'Chad-DOS\r\n');
  r = await run('git status'); has(r.out, 'Changes not staged for commit:'); has(r.out, 'modified:   STACK.txt'); has(r.out, 'Untracked files:'); has(r.out, 'NOTES.md');
  r = await run('git diff'); has(r.out, 'diff --git a/STACK.txt b/STACK.txt'); has(r.out, '+Chad-DOS');
  r = await run('git commit -m "nothing staged"'); has(r.out, 'no changes added to commit'); eq(r.code, 1, 'commit with nothing staged');
  r = await run('git add .'); r = await run('git status'); has(r.out, 'Changes to be committed:'); has(r.out, 'new file:   NOTES.md'); has(r.out, 'modified:   STACK.txt');
  r = await run('git diff --staged'); has(r.out, '+my notes');
  r = await run('git commit -m "Add notes"'); check(/^\[main [0-9a-f]{7}\] Add notes\n 2 files changed, 2 insertions\(\+\)\n create mode 100644 NOTES\.md\n$/.test(r.out), 'commit summary', r.out);
  r = await run('git status'); has(r.out, "ahead of 'origin/main' by 1 commit"); has(r.out, 'nothing to commit, working tree clean');
  r = await run('git log --oneline'); check(/^[0-9a-f]{7} \(HEAD -> main\) Add notes\n[0-9a-f]{7} \(origin\/main\) /.test(r.out), 'the new commit sits on top of the cloned history', r.out);
  r = await run('git log -n 1'); has(r.out, 'Author: visitor <visitor@chadows95.example>'); r = await run('git show', { keys: Array(9).fill(' ') }); has(r.out, '+my notes');
  r = await run('git checkout -b feature'); has(r.out, "Switched to a new branch 'feature'"); r = await run('git branch'); eq(r.out, '* feature\n  main\n', 'branches');
  await run('echo more >> NOTES.md'); r = await run('git commit -am "More notes"'); has(r.out, '[feature '); r = await run('git checkout main'); has(r.out, "Switched to branch 'main'"); eq(fs.read('C:\\My Documents\\chode\\NOTES.md'), 'my notes\r\n', 'checkout restores the files of that branch');
  await run('echo oops > NOTES.md'); r = await run('git restore NOTES.md'); eq(fs.read('C:\\My Documents\\chode\\NOTES.md'), 'my notes\r\n', 'git restore');
  r = await run('git push'); has(r.out, 'denied to visitor');
  // a repository from scratch
  await run('cd .. & md fresh & cd fresh'); r = await run('git init'); has(r.out, 'Initialized empty Git repository in C:\\My Documents\\fresh\\.git\\');
  r = await run('git status'); has(r.out, 'No commits yet'); r = await run('git log'); has(r.out, 'does not have any commits yet');
  await run('echo one > a.txt'); r = await run('git add a.txt'); r = await run('git commit -m "first"'); check(/^\[main \(root-commit\) [0-9a-f]{7}\] first\n 1 file changed, 1 insertion\(\+\)\n create mode 100644 a\.txt\n$/.test(r.out), 'root commit', r.out);
  await run('echo two >> a.txt'); r = await run('git commit -am "second"'); has(r.out, '1 file changed, 1 insertion(+)'); r = await run('git log --oneline'); check(/^[0-9a-f]{7} \(HEAD -> main\) second\n[0-9a-f]{7} first\n$/.test(r.out), 'two real commits', r.out);
  await run('del a.txt'); r = await run('git status'); has(r.out, 'deleted:    a.txt'); r = await run('git add -A & git commit -m "remove"'); has(r.out, 'delete mode 100644 a.txt'); r = await run('git push'); has(r.out, 'No configured push destination');
  r = await run('git add nope.txt'); has(r.out, "pathspec 'nope.txt' did not match any files");
  // the repository state is plain files, so it survives a reload
  check(fs.isFile('C:\\My Documents\\fresh\\.git\\HEAD') && fs.isFile('C:\\My Documents\\fresh\\.git\\refs\\heads\\main') && fs.list('C:\\My Documents\\fresh\\.git\\objects').length >= 3, 'the repository is persisted as files under .git');

  // --- exit
  r = await run('echo before & exit & echo after'); has(r.out, 'before'); lacks(r.out, 'after', 'EXIT stops the line'); check(sh.exited, 'EXIT ends the session');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
