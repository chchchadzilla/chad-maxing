// Lead QA, item 3b: the Chad-DOS prompt with real typing. Prints the tail of the screen after each command.
import { openOs } from './lead-os-lib.mjs';
const s = await openOs('?run=cmd');
await s.sleep(900);
const screen = () => s.ev(`(() => { const w = __os.wm.active; return w ? w.el.querySelector('.w95-window-body').innerText : ''; })()`);
let last = '';
const run = async (cmd, { wait = 450, tail = 8, keys = null } = {}) => {
  const before = await screen();
  await s.type(cmd, 4); await s.key('Enter', wait);
  if (keys) for (const k of keys) { if (k.startsWith('type:')) await s.type(k.slice(5), 4); else if (k.startsWith('sleep:')) await s.sleep(+k.slice(6)); else await s.key(k, 200); }
  const after = await screen();
  // show what is new
  let i = 0; while (i < before.length && i < after.length && before[i] === after[i]) i++;
  const fresh = after.slice(Math.max(0, after.lastIndexOf('\n', Math.max(0, i - 1)))).trim().split('\n');
  const out = fresh.length > tail * 2 ? [...fresh.slice(0, tail), `   ... (${fresh.length - tail * 2} more lines)`, ...fresh.slice(-tail)] : fresh;
  console.log('\n$ ' + cmd + '\n' + out.map((l) => '  | ' + l.slice(0, 150)).join('\n'));
  last = after; return fresh.join('\n');
};
const script = process.argv[2] || 'dos';
const SETS = {
  dos: async () => {
    await run('ver'); await run('help', { tail: 5 }); await run('cd \\Projects'); await run('dir', { tail: 7 }); await run('dir /w', { tail: 4 }); await run('dir /b', { tail: 3 });
    await run('type README.txt', { tail: 5 }); await run('cd "Agent Fleet & Developer Tooling"'); await run('tree', { tail: 4 });
    await run('cd \\'); await run('md qa'); await run('cd qa'); await run('echo hello world > a.txt'); await run('echo second >> a.txt'); await run('type a.txt');
    await run('copy a.txt b.txt'); await run('ren b.txt c.txt'); await run('move c.txt d.txt'); await run('dir'); await run('type a.txt | find "second"'); await run('sort a.txt'); await run('attrib a.txt');
    await run('del d.txt'); await run('type d.txt'); await run('nosuchcmd'); await run('set QA=1'); await run('echo %QA%'); await run('prompt $P$G'); await run('title Lead QA'); await run('vol'); await run('mem', { tail: 4 }); await run('date', { keys: ['Enter'] }); await run('time', { keys: ['Enter'] });
    await run('echo @echo off > t.bat'); await run('echo echo arg is %1 >> t.bat'); await run('echo if exist a.txt echo found a >> t.bat'); await run('echo goto end >> t.bat'); await run('echo echo skipped >> t.bat'); await run('echo :end >> t.bat'); await run('echo echo done >> t.bat'); await run('t.bat banana');
    await run('doskey /history', { tail: 3 }); await run('D:'); await run('dir', { tail: 5 }); await run('C:'); await run('cd \\qa'); await run('cd ..'); await run('rd qa'); await run('deltree /y qa');
  },
  admin: async () => {
    await run('ping fortuityco.com', { wait: 5000, tail: 5 }); await run('ipconfig', { tail: 6 }); await run('tracert chad', { wait: 5000, tail: 4 }); await run('netstat', { tail: 4 }); await run('whoami'); await run('hostname'); await run('systeminfo', { tail: 5 });
    await run('tasklist', { tail: 5 }); await run('chkdsk', { wait: 3500, tail: 4 }); await run('defrag', { wait: 6000, tail: 3 }); await run('format c:', { wait: 1500, tail: 4 }); await run('deltree C:\\Chadows', { tail: 3 });
    await run('ls'); await run('pwd'); await run('cat C:\\Projects\\README.txt', { tail: 2 }); await run('touch z.txt'); await run('grep -i shark C:\\Projects\\INDEX.txt', { tail: 3 }); await run('which python'); await run('man dir', { tail: 3 }); await run('sudo rm -rf /', { tail: 3 }); await run('rm z.txt'); await run('gci', { tail: 3 }); await run('Get-Content C:\\Projects\\README.txt', { tail: 2 }); await run('Set-Location C:\\Projects'); await run('history', { tail: 3 });
    await run('fortune'); await run('help chad', { tail: 4 }); await run('tuity', { tail: 4, wait: 1500 }); await run('color 0a'); await run('color'); await run('cls'); await run('echo after cls');
  },
  python: async () => {
    await run('python --version'); await run('python -c "print(sum(range(10)), 2**10, \'a,b\'.split(\',\'))"');
    await run('python', { wait: 600 });
    for (const l of ['x = [i*i for i in range(6)]', 'x[1:4]', 'x[::-1]', 'd = {"a": 1, "b": 2}', 'for k, v in d.items():', '    print(k, v)', '', 'def fact(n):', '    return 1 if n < 2 else n * fact(n - 1)', '', 'fact(10)', 'for i in range(1, 16):', '    if i % 15 == 0: print("FizzBuzz")', '    elif i % 3 == 0: print("Fizz")', '    elif i % 5 == 0: print("Buzz")', '    else: print(i)', '', 'f"{len(x)} squares, max {max(x)}"', '1/0', 'undefined_name', '"abc".upper() + str(3.5)', 'import chad', 'chad.count()', 'chad.find("rag")[:2]', 'import this']) await run(l, { tail: 6 });
    await run('exit()');
    await run('cd \\'); await run('echo print("from file", 6*7) > p.py'); await run('python p.py');
  },
  tools: async () => {
    await run('chode'); await run('pip --version'); await run('pip list', { tail: 4 }); await run('pip install chode', { wait: 9000, tail: 5 }); await run('chode --version'); await run('chode --help', { tail: 5 });
    await run('cd \\'); await run('md cq'); await run('cd cq'); await run('echo line one > notes.txt');
    await run('chode', { wait: 2500, tail: 8 }); await run('what has chad built with rag?', { wait: 5000, tail: 8 }); await run('/works', { wait: 2500, tail: 4 }); await run('/find shark', { wait: 2500, tail: 4 }); await run('/order', { wait: 3500, tail: 6 }); await run('/diff', { wait: 3500, tail: 10 }); await run('y', { wait: 2500, tail: 4 }); await run('/exit', { wait: 800 }); await run('type notes.txt');
    await run('git --version'); await run('cd "\\Projects\\Agent Fleet & Developer Tooling\\chad code (chode CLI)"'); await run('git status', { tail: 4 }); await run('git log --oneline', { tail: 4 }); await run('git remote -v'); await run('git branch'); await run('git blame README.md', { tail: 3 }); await run('git push', { wait: 2500, tail: 3 });
    await run('cd \\cq'); await run('git clone chode', { wait: 7000, tail: 6 }); await run('dir', { tail: 5 }); await run('git clone https://github.com/nobody/nothing', { wait: 4000, tail: 3 });
    await run('git init'); await run('git add .'); await run('git commit -m "first"', { tail: 3 }); await run('git log', { tail: 5 });
    await run('sqlite3', { wait: 700 }); await run('.tables'); await run('.schema', { tail: 3 }); await run('select count(*) from works;'); await run("select id, name from works where name like '%shark%' order by id;", { tail: 5 }); await run('select category, count(*) from works group by category order by category limit 4;', { tail: 6 }); await run("select name, status from works where status != 'x' and id < 'CK-004';", { tail: 5 }); await run('select nope from works;'); await run('.quit'); await run('echo back in dos');
  },
  extras: async () => {
    await run('git push', { wait: 2500, tail: 4 });
    // tab completion + history
    await s.type('cd \\Pro'); await s.key('Tab', 250); await s.key('Enter', 300); console.log('TAB ->', (await screen()).trim().split('\n').slice(-2).join(' / '));
    await s.type('type REA'); await s.key('Tab', 250); console.log('TAB2 ->', (await screen()).trim().split('\n').slice(-1)[0]); await s.key('Escape', 150);
    await s.key('ArrowUp', 150); await s.key('ArrowUp', 150); console.log('HISTORY ->', (await screen()).trim().split('\n').slice(-1)[0]); await s.key('Escape', 150);
    await s.type('ping chad'); await s.key('Enter', 1200); await s.key('Control+c', 400); console.log('CTRL+C ->', (await screen()).trim().split('\n').slice(-3).join(' / '));
    await run('matrix', { wait: 2500, tail: 2, keys: ['Control+c'] });
    for (const g of ['slopcop', 'kill9', 'octotet', 'bugsweeper', 'doom']) { await run(g, { wait: 1500, tail: 2 }); console.log('WINS', JSON.stringify((await s.wins()).map((w) => w.title + ':' + w.app))); await s.ev(`(() => { for (const w of [...__os.wm.windows]) if ((w.appId || (w.app && w.app.id)) !== 'terminal') w.close(); })()`); await s.sleep(500); await s.click('.w95-window .w95-titlebar', 'DOS|Chad|CMD|Lead').catch(() => {}); }
    await run('start notepad', { wait: 900 }); console.log('WINS', JSON.stringify((await s.wins()).map((w) => w.title + ':' + w.app)));
    await s.ev(`__os.wm.byApp('terminal')[0]?.focus?.()`); await s.sleep(300);
    await run('tasklist', { tail: 3 }); await run('taskkill /im notepad.exe', { tail: 2, wait: 700 }); console.log('WINS', JSON.stringify((await s.wins()).map((w) => w.title + ':' + w.app)));
    await run('edit C:\\Projects\\README.txt', { wait: 900 }); console.log('WINS', JSON.stringify((await s.wins()).map((w) => w.title + ':' + w.app)));
    await s.ev(`(() => { for (const w of [...__os.wm.windows]) if ((w.appId || (w.app && w.app.id)) !== 'terminal') w.close(); __os.wm.byApp('terminal')[0]?.focus?.(); })()`); await s.sleep(400);
    await s.key('Alt+Enter', 600); await s.shot('shell-fullscreen'); console.log('FULLSCREEN', await s.ev(`!!document.querySelector('.os-fullscreen > *')`)); await s.key('Alt+Enter', 500);
    await run('crash', { wait: 2500 }); await s.shot('shell-bsod'); console.log('STATE after crash', await s.ev('__os.state')); await s.key('Enter', 4000); console.log('STATE after key', await s.ev('__os.state'));
  },
};
await SETS[script]();
await s.shot('shell-' + script);
console.log('\nERRS', s.errs.length);
await s.close();
