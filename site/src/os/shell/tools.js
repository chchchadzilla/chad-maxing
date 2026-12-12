// What the command line installs on the disk, once per boot: the tool folders under C:\Program Files, the TOUR
// batch file, the works database file, the Start-menu launchers, and the Chode install (pip install chode) which
// is remembered in os.settings so it is still there next visit.
//
//   const tools = setupTools(os, ctx)
//   tools.chodeInstalled() → bool        tools.installChode() → true (idempotent)
import { PY_VERSION } from './pytools.js';
import { GIT_VERSION } from './git.js';
import { CHODE_VERSION } from './chode.js';
import { ZEN_OF_CHAD } from './python.js';
import { githubUrl } from './works.js';

const KEY = 'terminal.chodeInstalled';
const exe = (run, size, icon) => ({ file: true, content: '', size, meta: { run, icon } });
const text = (lines, extra = {}) => ({ file: true, content: Array.isArray(lines) ? lines.join('\r\n') + '\r\n' : lines, ...extra });

const EXAMPLES = {
  'fizzbuzz.py': ['"""FizzBuzz, the interview classic.  Run:  python fizzbuzz.py 30"""', 'import sys', '', '', 'def fizzbuzz(n):', '    if n % 15 == 0:', '        return "FizzBuzz"', '    if n % 3 == 0:', '        return "Fizz"', '    if n % 5 == 0:', '        return "Buzz"', '    return str(n)', '', '',
    'limit = int(sys.argv[1]) if len(sys.argv) > 1 else 20', 'print(" ".join(fizzbuzz(i) for i in range(1, limit + 1)))'],
  'shelves.py': ['"""Counts the works by shelf, straight from the database. Nothing here is typed in by hand."""', 'import chad', '', 'shelves = chad.categories()', 'width = max(len(name) for name in shelves)', '',
    'for name, n in sorted(shelves.items(), key=lambda kv: -kv[1]):', '    print(f"{name:<{width}}  {n:>3}  {\'#\' * n}")', '', 'print(f"{\'total\':<{width}}  {chad.count():>3}")'],
  'primes.py': ['"""A sieve, a recursive factorial, and integers that do not overflow."""', '', '', 'def primes(limit):', '    sieve = [True] * (limit + 1)', '    sieve[0] = sieve[1] = False', '    for n in range(2, int(limit ** 0.5) + 1):', '        if sieve[n]:',
    '            for multiple in range(n * n, limit + 1, n):', '                sieve[multiple] = False', '    return [n for n, is_prime in enumerate(sieve) if is_prime]', '', '', 'def factorial(n):', '    return 1 if n < 2 else n * factorial(n - 1)', '', '',
    'found = primes(100)', 'print(len(found), "primes under 100:", found[:10], "...", found[-3:])', 'print("30! =", factorial(30))', 'print("2 ** 200 =", 2 ** 200)'],
  'toolbox.py': ['"""Which tools show up in the most works?"""', 'import chad', '', 'top = chad.stack(12)', 'longest = max(len(tool) for tool in top)', 'for tool, uses in top.items():', '    print(tool.ljust(longest), str(uses).rjust(3), "*" * uses)', '',
    'print()', 'print(len(chad.stack()), "different tools across", chad.count(), "works")'],
  'README.TXT': ['PYTHON EXAMPLES', '===============', '', 'Real programs for the real (small) Python on this machine. From a Chad-DOS prompt:', '', '  cd "\\Program Files\\Python\\Examples"', '  python fizzbuzz.py 30', '  python shelves.py', '  python primes.py', '  python toolbox.py', '',
    'Or copy one to My Documents, change it in Notepad (EDIT file.py) and run it again.', 'If you break it you get a real traceback. That is the feature.'],
};

const TOUR = ['@ECHO OFF', 'REM  A short tour of the Chad-DOS prompt.   TOUR        with pauses', 'REM                                        TOUR FAST   without', 'ECHO.', 'ECHO  Chad-DOS in four stops. %WORKS% works are on this disk.', 'ECHO.', 'ECHO  1. The shelves in C:\\Projects:', 'ECHO.',
  'DIR C:\\Projects /AD /B', 'IF /I "%1"=="FAST" GOTO two', 'ECHO.', 'PAUSE', ':two', 'ECHO.', 'ECHO  2. One receipt from one work, picked at random:', 'FORTUNE', 'IF /I "%1"=="FAST" GOTO three', 'ECHO.', 'PAUSE', ':three', 'ECHO.',
  'ECHO  3. Python is real. This line is computed, not canned:', 'ECHO.', 'PYTHON -c "import chad; print(\'    \', chad.count(), \'works built with\', len(chad.stack()), \'different tools\')"', 'IF /I "%1"=="FAST" GOTO four', 'ECHO.', 'PAUSE', ':four', 'ECHO.',
  'ECHO  4. So is the database:', 'ECHO.', 'SQLITE3 projects.db "SELECT category, count(*) AS works FROM works GROUP BY category ORDER BY 2 DESC LIMIT 5"', 'ECHO.', 'IF EXIST "C:\\Program Files\\Chode\\CHODE.EXE" GOTO haschode',
  'ECHO  Next:  pip install chode   then   chode', 'GOTO end', ':haschode', 'ECHO  Chode is installed. Type CHODE and ask it about the works.', ':end', 'ECHO  Or:    cd \\Projects, pick a folder, and  git log --oneline', 'ECHO.'];

const MIT = (year) => [`MIT License`, '', `Copyright (c) ${year} Chad Keith`, '', 'Permission is hereby granted, free of charge, to any person obtaining a copy', 'of this software and associated documentation files (the "Software"), to deal', 'in the Software without restriction, including without limitation the rights',
  'to use, copy, modify, merge, publish, distribute, sublicense, and/or sell', 'copies of the Software, and to permit persons to whom the Software is', 'furnished to do so, subject to the following conditions:', '', 'The above copyright notice and this permission notice shall be included in all',
  'copies or substantial portions of the Software.', '', 'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR', 'IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,', 'FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE',
  'AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER', 'LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,', 'OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE', 'SOFTWARE.'];

export function setupTools(os, ctx) {
  const fs = os.fs; const P = ctx.PROJECTS || []; const ck = P.find((p) => p.id === 'CK-007') || null;
  const mount = (path, tree, opts) => { try { fs.mount(path, tree, opts); } catch (e) { console.warn('[terminal] could not mount', path, e); } };
  const term = (command, extra = {}) => { try { return os.launch('terminal', { command, ...extra }); } catch (e) { console.error('[terminal] launch failed', e); return null; } };

  if (!os.icons.has?.('sqlite')) {
    os.icons.register('sqlite', (c, s) => {
      const k = s / 16; const r = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(Math.round(x * k), Math.round(y * k), Math.round(w * k), Math.round(h * k)); };
      r(3, 2, 10, 12, '#1c3f6e'); r(4, 1, 8, 1, '#1c3f6e'); r(4, 14, 8, 1, '#1c3f6e'); r(4, 2, 8, 2, '#8fc4f0'); r(4, 4, 8, 1, '#1c3f6e'); r(4, 5, 8, 3, '#4f8fd0'); r(4, 8, 8, 1, '#1c3f6e'); r(4, 9, 8, 4, '#2f6fb4'); r(5, 2, 3, 1, '#ffffff'); r(10, 10, 1, 2, '#ffd23c');
    });
  }

  // ---- launchers (late registration is fine: the shell refreshes the Start menu) ------------------------------------
  const quote = (p) => (/\s/.test(p) ? `"${p}"` : p);
  if (!os.apps.has('python')) os.registerApp({ id: 'python', name: 'Python', icon: 'python', exe: 'PYTHON.EXE', startMenu: 'Programs/Developer Tools', fileTypes: ['py'], launch: (args = {}) => term(args.path ? `python ${quote(args.path)}` : 'python', args.path ? { cwd: fs.dirname(args.path) } : {}) });
  if (!os.apps.has('sqlite')) os.registerApp({ id: 'sqlite', name: 'SQLite', icon: 'sqlite', exe: 'SQLITE3.EXE', startMenu: 'Programs/Developer Tools', fileTypes: ['db'], launch: () => term('sqlite3 projects.db') });

  // ---- files ---------------------------------------------------------------------------------------------------------
  mount('C:\\Program Files\\Python', {
    'PYTHON.EXE': exe('python', 2801664, 'python'),
    'README.TXT': text(['CHADOWS PYTHON ' + PY_VERSION, '======================', '', 'A small Python interpreter written for this machine. It is not a costume: it tokenizes, parses', 'and runs what you give it. Integers of any size, floats, strings, lists, dicts, sets, tuples,', 'slices, f-strings, comprehensions, functions, closures, classes, exceptions with tracebacks.', '',
      'From a Chad-DOS prompt:', '  python                      the >>> prompt', '  python file.py              run a script', '  python -c "print(2 ** 100)" run one line', '', 'Modules: math random time sys os json string this antigravity chad', '', '  >>> import chad', '  >>> chad.count()',
      `  ${P.length}`, '  >>> [w["name"] for w in chad.find("voice")][:3]', '', 'Not included: generators, decorators, async, and the rest of the standard library. It is 1995.', 'Examples\\ has four programs to run or ruin.']),
    Scripts: { 'PIP.EXE': exe('terminal pip list', 96768, 'python') },
    Lib: {
      'this.py': text(['"""The Zen of Chad."""', '', 's = """' + ZEN_OF_CHAD.replace(/\n/g, '\r\n') + '"""', '', 'print(s)']),
      'chad.py': text(['"""chad - the works on this machine, as Python.', '', 'This module is built into the interpreter; the file is here so that DIR has something to show.', '', '    import chad', `    chad.count()          # ${P.length}`, '    chad.categories()     # {shelf: how many}', '    chad.stack(10)        # the ten most used tools',
        '    chad.find("rag")      # works that match, best first', '    chad.get("CK-007")    # one work', '    chad.open("CK-007")   # opens it in the Works Viewer', '    chad.works            # all of them, as dicts', '"""']),
      'antigravity.py': text(['"""Two centimetres of lift. Results may vary with chair."""']),
    },
    Examples: Object.fromEntries(Object.entries(EXAMPLES).map(([k, v]) => [k, text(v)])),
  });
  mount('C:\\Program Files\\SQLite', {
    'SQLITE3.EXE': exe('sqlite', 588800, 'sqlite'),
    'README.TXT': text(['SQLITE3', '=======', '', 'One database, one table, read-only:', '', '  works(id, name, category, origin, type, status, stack, description, metrics)', '', `${P.length} rows, one per work. From a Chad-DOS prompt:`, '', '  sqlite3 projects.db', '  sqlite> SELECT category, count(*) FROM works GROUP BY category ORDER BY 2 DESC;',
      "  sqlite> SELECT id, name FROM works WHERE stack LIKE '%python%' LIMIT 10;", '  sqlite> .mode box', '  sqlite> .examples', '  sqlite> .quit', '', 'SELECT, WHERE (= != < > LIKE AND OR), GROUP BY, HAVING, ORDER BY, LIMIT, count/sum/min/max/avg.', 'INSERT, UPDATE and DELETE are refused. So is DROP TABLE, with feeling.']),
  });
  mount('C:\\Program Files\\Git', {
    bin: { 'GIT.EXE': exe('terminal git', 1612800, 'git') },
    'README.TXT': text(['GIT', '===', '', GIT_VERSION, '', 'Every work folder under C:\\Projects answers to git:', '', '  cd \\Projects\\<shelf>\\<work>', '  git log --oneline', '  git status', '  git remote -v', '  git blame README.md', '',
      'That history is reconstructed from the works database (commit messages are built from each work\'s own stack', 'and receipts). The real repositories are on GitHub; git remote -v prints the real address when there is one.', '', 'In a folder of your own it is an actual, small git:', '', '  cd "\\My Documents"', '  git clone chode          (git clone --list shows what can be cloned)',
      '  md scratch & cd scratch & git init', '  echo hello > notes.txt', '  git add . & git commit -m "first"', '  git log', '', 'git push fails. That is not a bug, that is the network card this PC does not have.']),
  });
  mount('C:\\Chadows\\Command', {
    'TOUR.BAT': text(TOUR),
    'README.TXT': text(['C:\\CHADOWS\\COMMAND', '', 'This folder is on the PATH, so anything in it runs by name from any directory.', 'TOUR.BAT is a four-stop tour of the prompt:  TOUR   or   TOUR FAST', '', 'Batch files understand ECHO, REM, @, %1, PAUSE, GOTO, IF [NOT] EXIST, IF ERRORLEVEL, IF a==b, FOR, CALL and SHIFT.', 'TYPE TOUR.BAT to see one. Then write your own:  COPY CON HELLO.BAT']),
  });
  mount('C:\\Chadows', { 'COMMAND.COM': exe('terminal', 92870, 'terminal') });
  if (fs.isDir('C:\\Projects')) mount('C:\\Projects', { 'projects.db': { file: true, content: '', size: 4096 + P.reduce((s, p) => s + 120 + p.name.length + p.desc.length + String(p.metrics || '').length + (p.stack || []).join(', ').length, 0), meta: { run: 'sqlite', icon: 'sqlite' }, attrs: { readonly: true } } });

  // ---- chode -----------------------------------------------------------------------------------------------------------
  let installed = false;
  function placeChode() {
    if (!os.apps.has('chode')) os.registerApp({ id: 'chode', name: 'Chode', icon: os.icons.has?.('chode') ? 'chode' : 'terminal', exe: 'CHODE.EXE', startMenu: 'Programs', launch: () => term('chode') });
    const url = (ck && githubUrl(ck)) || '';
    mount('C:\\Program Files\\Chode', {
      'CHODE.EXE': exe('chode', 107520, os.icons.has?.('chode') ? 'chode' : 'terminal'),
      'README.TXT': text(['CHODE ' + CHODE_VERSION + '  (demo build)', '==========================', '', ck ? ck.desc : 'A terminal coding assistant.', '', 'THIS IS A DEMO BUILD. There is no language model attached to this PC and nothing here calls one.', `When you ask it a question, it runs a keyword search over Chad's project index (${P.length} works)`, 'and writes the result out in sentences. If an answer sounds clever, the index was clever.', '',
        'What does work, for real:', '  /order   reads the current folder and grades its hygiene (real files, real numbers)', '  /diff    proposes one small edit, shows you the diff, and writes it ONLY if you say yes', '  /find, /works, /open   search and open the works', '', 'Start it:  chode        One-shot:  chode "which works use python"', '',
        ...(ck ? ['Receipts for the real one: ' + (ck.metrics || ''), ...(url ? ['Source: ' + url] : [])] : [])]),
      'LICENSE.TXT': text(MIT(2025)),
      'CHODE.INI': text(['[model]', 'provider=none', 'name=none', 'temperature=n/a', '', '[demo]', `index=${P.length} works`, 'answers=keyword search', 'honesty=on', '', '[gates]', 'diff=ask', 'write=only after yes']),
    });
  }
  try { installed = !!os.settings.get(KEY); } catch { installed = false; }
  if (installed) placeChode();

  return {
    chodeInstalled: () => installed,
    installChode() { if (!installed) { installed = true; try { os.settings.set(KEY, true); } catch { /* storage unavailable: lasts for this visit */ } } placeChode(); return true; },
  };
}
