// Chad-DOS: HELP, the admin favourites (all output is fiction: documentation-range addresses, made-up hosts, and
// numbers taken from this OS, never from the visitor's machine), the works corral, and the easter eggs.
import { C } from './console.js';
import { fmtNum } from './parse.js';
import { SERIAL } from './shell.js';
import { page } from './cmd-dos.js';
import { hashStr, rng, searchWorks, fortunes } from './works.js';

const HOSTS = { localhost: '127.0.0.1', chadows95: '192.0.2.95', gnome: '192.0.2.11', 'gnome.office.lan': '192.0.2.11', whiteboard: '192.0.2.20', couch: '192.0.2.30', fortuitv: '192.0.2.57', 'fortuitv.office.lan': '192.0.2.57', door: '192.0.2.1', gateway: '192.0.2.1', printer: '192.0.2.66' };
const fakeIp = (host) => { const h = hashStr(host.toLowerCase()); const nets = ['198.51.100', '203.0.113']; return `${nets[h % 2]}.${(h >>> 8) % 254 + 1}`; };
const ipFor = (host) => (/^\d+\.\d+\.\d+\.\d+$/.test(host) ? host : HOSTS[host.toLowerCase()] || fakeIp(host));
const SYS_PROCS = [
  { name: 'KERNEL32.DLL', pid: 4, mem: 1024, note: 'the kernel' }, { name: 'EXPLORER.EXE', pid: 95, mem: 2816, note: 'the desktop' },
  { name: 'GNOME.SYS', pid: 11, mem: 48, note: 'waving' }, { name: 'VCOFFEE.386', pid: 0, mem: 0, note: 'empty' }, { name: 'PAWN32.DLL', pid: 32, mem: 280, note: 'Tuity' },
];

const PAWN = ['      __', '     /  \\', '     \\__/', '    /____\\', '     |  |', '     |  |', '    /____\\', '   (______)'];

export function installAdmin(sh) {
  const { os, fs, reg, con, ctx } = sh;
  const P = ctx.PROJECTS || [];
  const pidOf = (w) => 100 + (hashStr(String(w.id)) % 899);
  const exeOf = (w) => String(os.apps.get(w.appId)?.exe || (w.appId ? w.appId.toUpperCase() + '.EXE' : 'WINDOW.EXE'));
  const wins = () => os.wm.windows.filter((w) => !w.closed);

  // ----------------------------------------------------------------------------------------------------------
  // HELP
  // ----------------------------------------------------------------------------------------------------------
  const FOOT = 'Try: cd \\Projects, dir, type README.md, python, git log, pip install chode';
  const helpChad = (c) => {
    const live = P.filter((p) => /production|live/i.test(p.status)).length; const oss = P.filter((p) => /open-source/i.test(p.status)).length;
    c.out(['Displays or modifies Chad.', '', 'CHAD [/BUILD] [/SHIP] [/COFFEE:n] [/MEETING]', '',
      '  /BUILD      Starts a new project before finishing the last one. Default: on.',
      `  /SHIP       Ships it anyway. Used ${P.length} times (${live} still running, ${oss} open).`,
      '  /COFFEE:n   Sets the coffee level. Values below 1 are not supported.',
      '  /MEETING    Not implemented. Could have been a batch file.', '',
      'CHAD cannot be deleted, renamed, or moved to another drive.', 'For evidence, type:  WORKS   or   CD \\Projects', ''].join('\n'));
    return 0;
  };
  reg('help man get-help', {
    raw: true, group: 'system', help: 'Lists the commands, or explains one.', usage: 'HELP [command]\ncommand /?',
    complete() { return [...sh.commands.keys()].filter((k) => !sh.commands.get(k).hidden); }, completeOnly: true,
    async run(c) {
      const topic = (c.args[0] || '').toLowerCase();
      if (topic === 'chad') return helpChad(c);
      if (topic && topic !== '/?') {
        const cmd = sh.find(topic);
        if (!cmd) { c.err(c.name === 'man' ? `No manual entry for ${topic}` : 'This command is not supported by the help utility. Type HELP for the list.'); return 1; }
        sh.showHelp(cmd, c.io); return 0;
      }
      const G = (s) => (c.io.tty ? C.yellow(s.padEnd(9)) : s.padEnd(9));
      const chode = sh.find('chode') && (!sh.find('chode').when || sh.find('chode').when(sh));
      const lines = [
        'Chad-DOS, the short version. For details:  HELP command   or   command /?', '',
        ` ${G('Files')} DIR  CD  MD  RD  COPY  MOVE  REN  DEL  TYPE  MORE  TREE  ATTRIB`,
        ` ${G('Search')} FIND "text" file      SORT      command | MORE      command > file`,
        ` ${G('Screen')} CLS  COLOR  PROMPT  TITLE  ECHO`,
        ` ${G('System')} VER  DATE  TIME  VOL  MEM  SET  PATH  DOSKEY  EDIT  START  EXIT`,
        ` ${G('Batch')} name.BAT with ECHO REM PAUSE GOTO IF FOR CALL SHIFT %1`,
        ` ${G('Network')} PING  IPCONFIG  TRACERT  NETSTAT  WHOAMI  HOSTNAME  SYSTEMINFO`,
        ` ${G('Admin')} TASKLIST  TASKKILL  SHUTDOWN  CHKDSK  DEFRAG  FORMAT  DELTREE`,
        ` ${G('Tools')} PYTHON  PIP  GIT  SQLITE3${chode ? '  CHODE' : ''}`,
        ` ${G('Works')} WORKS [search]      OPEN id-or-name      FORTUNE`,
        ` ${G('Habits')} ls cat pwd rm cp mv touch grep which man history  /  Get-ChildItem`,
        '', ' Any program on this machine runs by name: NOTEPAD, EXPLORER, a work\'s id...',
        ' Tab completes names. Up and Down recall. Ctrl+C stops. Alt+Enter: full screen.', '', FOOT, ''];
      c.out(lines.join('\n'));
      return 0;
    },
  });

  // ----------------------------------------------------------------------------------------------------------
  // the works corral
  // ----------------------------------------------------------------------------------------------------------
  reg('works', {
    raw: true, group: 'works', help: 'Lists the works on this machine, or searches them.', usage: 'WORKS                 all of them, by shelf\nWORKS voice agents    the ones that match\n\nThen:  OPEN CK-007   or   CD to its folder and look around.',
    async run(c) {
      const q = c.rest.trim();
      if (q === '/?') { sh.showHelp(c.cmd, c.io); return 0; }
      const out = [];
      if (q) {
        const hits = searchWorks(P, q, { limit: 12 });
        if (!hits.length) { c.line(`Nothing matches "${q}". Try a tool (python, react), a kind (bot, website) or a topic (voice, tax).`); return 1; }
        for (const hh of hits) out.push(`${C.cyan(hh.p.id)}  ${hh.p.name.slice(0, 38).padEnd(38)}  ${C.dim((hh.why[0] || '').slice(0, 30))}`);
        out.push('', `${hits.length} match${hits.length === 1 ? '' : 'es'}. OPEN ${hits[0].p.id} shows the first.`);
      } else {
        for (const cat of ctx.CATEGORIES || []) {
          const ws = P.filter((p) => p.category === cat.name); out.push('', C.yellow(`${cat.name} (${ws.length})`));
          for (let i = 0; i < ws.length; i += 2) out.push(ws.slice(i, i + 2).map((p) => `${C.cyan(p.id)} ${p.name.slice(0, 31).padEnd(31)}`).join(' ').trimEnd());
        }
        out.push('', `${P.length} works. WORKS <words> searches; OPEN <id> opens one.`);
      }
      await page(c.io, out.join('\n') + '\n'); return 0;
    },
  });
  reg('open', {
    raw: true, group: 'works', help: 'Opens a work (by id, name or slug), or any file or folder.', usage: 'OPEN CK-007\nOPEN chode\nOPEN README.md',
    complete(i, text) { return /^ck/i.test(text) ? P.map((p) => p.id) : null; },
    run(c) {
      const q = c.rest.trim().replace(/^"(.*)"$/, '$1');
      if (!q || q === '/?') { sh.showHelp(c.cmd, c.io); return q ? 0 : 1; }
      let abs = null; try { abs = sh.resolve(q); } catch { abs = null; }
      if (abs && fs.exists(abs)) { try { os.open(fs.real(abs)); return 0; } catch (e) { c.err(sh.fsMessage(e)); return 1; } }
      const p = os.findProject?.(q) || searchWorks(P, q, { limit: 1 })[0]?.p;
      if (!p) { c.err(`No work matches "${q}". WORKS lists all ${P.length}.`); return 1; }
      c.line(`Opening ${p.id}  ${p.name}...`); sh.openWork(p.id); return 0;
    },
  });
  sh.openWork = (id) => { try { if (os.apps.has('project')) os.launch('project', { id }); else if (os.openProject) os.openProject(id); else ctx.ui?.showProject?.(id); } catch (e) { console.error('[terminal] open work failed', e); } };

  reg('fortune', {
    group: 'works', help: 'Prints one receipt from one of the works, at random.', usage: 'FORTUNE',
    run(c) { const all = fortunes(P); if (!all.length) { c.line('No fortunes today.'); return 1; } const f = all[Math.floor(Math.random() * all.length)]; c.out(`\n  "${f.text}"\n${C.dim(`      -- ${f.p.name} (${f.p.id})`)}\n`); return 0; },
  });

  // ----------------------------------------------------------------------------------------------------------
  // network (fiction)
  // ----------------------------------------------------------------------------------------------------------
  reg('ping', {
    raw: true, group: 'network', help: 'Sends echo requests to a host. The network is imaginary; the latency is hand-made.', usage: 'PING [-t] [-n count] host\n\n  -t   Pings until you press Ctrl+C.\n\nHosts worth trying: gnome, whiteboard, couch, fortuitv, coffee',
    async run(c) {
      const a = c.args.slice(); let count = 4; let forever = false; let host = null;
      for (let i = 0; i < a.length; i++) { if (/^[-/]t$/i.test(a[i])) forever = true; else if (/^[-/]n$/i.test(a[i])) count = Math.max(1, Math.min(50, Number(a[++i]) || 4)); else if (a[i] === '/?' || a[i] === '--help') { sh.showHelp(c.cmd, c.io); return 0; } else host = a[i]; }
      if (!host) { sh.showHelp(c.cmd, c.io); return 1; }
      host = host.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      const dead = /^(coffee|coffee-machine|vcoffee)$/i.test(host); const ip = dead ? '192.0.2.0' : ipFor(host); const local = ip === '127.0.0.1' || ip === '192.0.2.95';
      const r = rng(hashStr(host)); const base = local ? 0 : 2 + Math.floor(r() * 40);
      c.out(`\nPinging ${/^\d/.test(host) ? ip : `${host.toLowerCase()} [${ip}]`} with 32 bytes of data:\n\n`);
      let sent = 0, got = 0, min = 1e9, max = 0, sum = 0;
      try {
        for (let i = 0; forever || i < count; i++) {
          await c.io.sleep(dead ? 1100 : 380 + (local ? 0 : 250));
          sent++;
          if (dead) { c.line('Request timed out.'); continue; }
          const t = local ? 0 : base + Math.floor(Math.random() * 7); got++; min = Math.min(min, t); max = Math.max(max, t); sum += t;
          c.line(`Reply from ${ip}: bytes=32 time${t < 1 ? '<1ms' : '=' + t + 'ms'} TTL=${local ? 128 : 95}`);
        }
      } finally {
        if (sent) {
          c.out(`\nPing statistics for ${ip}:\n    Packets: Sent = ${sent}, Received = ${got}, Lost = ${sent - got} (${Math.round(((sent - got) / sent) * 100)}% loss),\n`);
          if (got) c.out(`Approximate round trip times in milli-seconds:\n    Minimum = ${min}ms, Maximum = ${max}ms, Average = ${Math.round(sum / got)}ms\n`);
          else c.line('The coffee machine has never answered a ping. Or a prayer.');
        }
      }
      return got ? 0 : 1;
    },
  });
  reg('ipconfig ifconfig', {
    raw: true, group: 'network', help: 'Displays the (entirely fictional) network configuration.', usage: 'IPCONFIG [/ALL]',
    run(c) {
      const all = c.args.some((x) => /^[/-]all$/i.test(x));
      if (c.args.includes('/?')) { sh.showHelp(c.cmd, c.io); return 0; }
      const out = ['', 'Chadows 95 IP Configuration', ''];
      if (all) out.push('        Host Name . . . . . . . . . : CHADOWS95', '        DNS Servers . . . . . . . . : 192.0.2.53', '        Node Type . . . . . . . . . : Desk', '        NetBIOS Scope ID. . . . . . : OFFICE', '        IP Routing Enabled. . . . . : No', '        Gnome Proxy Enabled . . . . : Yes', '');
      out.push('0 Ethernet adapter Turbo Button (decorative):', '');
      if (all) out.push('        Description . . . . . . . . : NE2000 Compatible, allegedly', '        Physical Address. . . . . . : 00-00-5E-00-53-5F', '        DHCP Enabled. . . . . . . . : Yes');
      out.push('        IP Address. . . . . . . . . : 192.0.2.95', '        Subnet Mask . . . . . . . . : 255.255.255.0', '        Default Gateway . . . . . . : 192.0.2.1  (the door)');
      if (all) out.push('        DHCP Server . . . . . . . . : 192.0.2.11  (the gnome)', '        Lease Obtained. . . . . . . : 08 24 95 9:00:00 AM', '        Lease Expires . . . . . . . : when the coffee runs out');
      out.push('', C.dim('Every address above is from a range reserved for documentation. None is yours.'), '');
      c.out(out.join('\n')); return 0;
    },
  });
  reg('tracert traceroute', {
    raw: true, group: 'network', help: 'Traces the route to a host, through the office.', usage: 'TRACERT host',
    async run(c) {
      const host = (c.args.find((x) => !/^[-/]/.test(x)) || '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      if (!host) { sh.showHelp(c.cmd, c.io); return 1; }
      const ip = ipFor(host);
      const hops = [['desk.office.lan', '192.0.2.95'], ['gnome.office.lan', '192.0.2.11'], ['whiteboard.office.lan', '192.0.2.20'], ['couch.office.lan', '192.0.2.30'], ['fortuitv.office.lan', '192.0.2.57'], ['door.office.lan', '192.0.2.1'], ['hallway.building.example', '198.51.100.1'], ['parking-lot.building.example', '198.51.100.9']];
      const own = hops.findIndex((x) => x[1] === ip); const route = own >= 0 ? hops.slice(0, own + 1) : [...hops, [host.toLowerCase(), ip]];
      c.out(`\nTracing route to ${host.toLowerCase()} [${ip}]\nover a maximum of 30 hops:\n\n`);
      const r = rng(hashStr(host));
      for (let i = 0; i < route.length; i++) {
        await c.io.sleep(260 + r() * 300);
        const ms = () => `${String(1 + Math.floor(r() * (4 + i * 6))).padStart(4)} ms`;
        if (route[i][0].startsWith('couch') && route.length > 4) { c.line(`${String(i + 1).padStart(3)}     *        *     ${ms()}  ${route[i][0]} [${route[i][1]}]  ${C.dim('(sat down)')}`); continue; }
        c.line(`${String(i + 1).padStart(3)}  ${ms()}  ${ms()}  ${ms()}  ${route[i][0]} [${route[i][1]}]`);
      }
      c.out('\nTrace complete.\n'); return 0;
    },
  });
  reg('netstat', {
    raw: true, group: 'network', help: 'Displays active connections. All of them are inside this room.', usage: 'NETSTAT [-a] [-n]',
    run(c) {
      const n = c.args.some((x) => /^[-/]\w*n/i.test(x)); const host = (name) => (n ? HOSTS[name] : name);
      const rows = [['TCP', 'chadows95:1995', `${host('gnome')}:wave`, 'ESTABLISHED'], ['TCP', 'chadows95:1026', `${host('fortuitv')}:57`, 'ESTABLISHED'], ['TCP', 'chadows95:1027', `${host('whiteboard')}:marker`, 'CLOSE_WAIT'],
        ['TCP', 'chadows95:1028', `${n ? '192.0.2.0' : 'coffee'}:80`, 'SYN_SENT'], ['TCP', 'chadows95:1029', `${host('printer')}:9100`, 'TIME_WAIT'], ['UDP', 'chadows95:137', '*:*', '']];
      for (const w of wins().slice(0, 6)) rows.push(['TCP', `chadows95:${2000 + (pidOf(w) % 999)}`, `${n ? '127.0.0.1' : 'localhost'}:${exeOf(w).toLowerCase().replace(/\..*$/, '')}`, 'ESTABLISHED']);
      c.out('\nActive Connections\n\n  Proto  Local Address          Foreign Address              State\n');
      for (const r of rows) c.line(`  ${r[0].padEnd(5)}  ${r[1].padEnd(21)}  ${r[2].padEnd(27)}  ${r[3]}`);
      c.out(C.dim('\nThe connection to coffee has been SYN_SENT since 1995.\n')); return 0;
    },
  });
  reg('whoami', {
    raw: true, group: 'network', help: 'Displays who is sitting at this computer. (You.)', usage: 'WHOAMI [/ALL]',
    run(c) {
      if (!c.args.some((x) => /^[/-]all$/i.test(x))) { c.line('chadows95\\visitor'); return 0; }
      const mins = Math.max(1, Math.round((Date.now() - sh.started) / 60000));
      c.out(['', 'USER INFORMATION', '----------------', '', 'User Name          SID', '================== ============================', 'chadows95\\visitor  S-1-5-21-1995-0824-105-1001', '',
        'GROUP INFORMATION', '-----------------', '', 'Group Name                               Attributes', '======================================== ==========================', 'Everyone                                 Mandatory group',
        'CHADOWS95\\Visitors                       Enabled by default', 'CHADOWS95\\People Who Open The Terminal   Enabled, respected', 'CHADOWS95\\Recruiters                     Unverified, hoped for', '',
        'PRIVILEGES INFORMATION', '----------------------', '', 'SeLookAroundPrivilege                    Enabled', 'SeBreakNothingPrivilege                  Enabled', 'SeFormatDrivePrivilege                   Disabled (nice try)', '',
        C.dim(`Session length: about ${mins} minute${mins === 1 ? '' : 's'}. That is all this machine knows about you.`), ''].join('\n'));
      return 0;
    },
  });
  reg('hostname', { group: 'network', help: 'Prints the name of this computer.', usage: 'HOSTNAME', run(c) { c.line('CHADOWS95'); return 0; } });
  reg('systeminfo', {
    group: 'network', help: 'Displays the configuration of this (fictional) computer.', usage: 'SYSTEMINFO',
    async run(c) {
      const live = c.io.live(); live.set('Loading Operating System Information ...'); try { await c.io.sleep(500); live.set('Loading Works Information ...'); await c.io.sleep(400); } finally { live.done(); }
      const up = Math.floor((Date.now() - sh.started) / 1000); const d = sh.driveInfo('C:') || { total: 0, free: 0 };
      const rows = [['Host Name', 'CHADOWS95'], ['OS Name', 'Chadows 95'], ['OS Version', `${os.version || '4.00.950 C'}`], ['OS Manufacturer', 'Chadsoft Corp (one guy)'], ['Registered Owner', 'Chad Keith'],
        ['Product ID', '00105-OEM-0001995-CHAD0'], ['Original Install Date', '8/24/1995, 9:00:00 AM'], ['Session Up Time', `${Math.floor(up / 3600)} Hours, ${Math.floor((up % 3600) / 60)} Minutes, ${up % 60} Seconds`],
        ['System Model', 'Beige Box, 14-inch CRT, turbo button'], ['Processor(s)', '1 Processor(s) Installed.'], ['', '[01]: 486DX2-66, Turbo: decorative'], ['Total Physical Memory', '16 MB'], ['Available Physical Memory', '11 MB (the rest is the gnome)'],
        ['Display', `${os.width} x ${os.height}, 256 colors on a good day`], ['Disk C:', `${fmtNum(d.total)} bytes, ${fmtNum(d.free)} free`], ['Works Installed', `${P.length} in ${(ctx.CATEGORIES || []).length} categories`],
        ['Open Windows', String(wins().length)], ['Hotfix(s)', '2 Hotfix(s) Installed.'], ['', '[01]: Q000105 "It works on my machine" (it does)'], ['', '[02]: Q001995 Gnome waves too often (will not fix)'], ['Network Card(s)', '1 NIC(s) Installed. See IPCONFIG. Believe none.']];
      c.out('\n' + rows.map(([k, v]) => `${k ? (k + ':').padEnd(27) : ' '.repeat(27)}${v}`).join('\n') + '\n'); return 0;
    },
  });

  // ----------------------------------------------------------------------------------------------------------
  // processes (the real open windows)
  // ----------------------------------------------------------------------------------------------------------
  reg('tasklist ps get-process gps', {
    raw: true, group: 'admin', help: 'Lists what is running: the real open windows, plus a few residents.', usage: 'TASKLIST',
    run(c) {
      c.out('\nImage Name                  PID Session    Mem Usage  Window Title\n========================= ===== ========= ========== ==========================\n');
      for (const s of SYS_PROCS) c.line(`${s.name.padEnd(25)} ${String(s.pid).padStart(5)} System    ${(fmtNum(s.mem) + ' K').padStart(10)}  ${C.dim('(' + s.note + ')')}`);
      for (const w of wins()) c.line(`${exeOf(w).padEnd(25)} ${String(pidOf(w)).padStart(5)} Desktop   ${(fmtNum(600 + (hashStr(exeOf(w)) % 4200)) + ' K').padStart(10)}  ${w === sh.win ? String(sh.title || 'Chad-DOS Prompt').slice(0, 17) + C.dim(' <- you') : String(w.title || '').slice(0, 25)}`);
      return 0;
    },
  });
  reg('taskkill kill stop-process', {
    raw: true, group: 'admin', help: 'Ends a running program. It really closes the window.', usage: 'TASKKILL /PID number [/F]\nTASKKILL /IM name.exe [/F]\n\nTASKLIST shows the numbers.',
    complete() { return ['/PID', '/IM', '/F', ...wins().map((w) => exeOf(w))]; },
    run(c) {
      const a = c.args; let pid = null, im = null; const force = a.some((x) => /^[/-]f$/i.test(x) || x === '-9');
      for (let i = 0; i < a.length; i++) { if (/^[/-]pid$/i.test(a[i])) pid = Number(a[++i]); else if (/^[/-]im$/i.test(a[i])) im = a[++i]; else if (/^\d+$/.test(a[i])) pid = Number(a[i]); else if (/^-?%?\w[\w.-]*$/.test(a[i]) && !/^[/-]/.test(a[i]) && !im) im = a[i]; }
      if (pid == null && !im) { sh.showHelp(c.cmd, c.io); return 1; }
      const sys = SYS_PROCS.find((s) => (pid != null ? s.pid === pid : s.name.toLowerCase() === im.toLowerCase() || s.name.toLowerCase().replace(/\..*$/, '') === im.toLowerCase()));
      if (sys) {
        const why = { 'GNOME.SYS': 'It waved at the signal and carried on.', 'KERNEL32.DLL': 'That is the floor you are standing on.', 'EXPLORER.EXE': 'The desktop would like to stay, thanks.', 'VCOFFEE.386': 'You cannot kill what was never running.', 'PAWN32.DLL': 'Nobody kills Tuity.' }[sys.name];
        c.err(`ERROR: The process "${sys.name}" with PID ${sys.pid} could not be terminated.\nReason: ${why}`); return 1;
      }
      const targets = wins().filter((w) => (pid != null ? pidOf(w) === pid : exeOf(w).toLowerCase() === im.toLowerCase() || exeOf(w).toLowerCase().replace(/\..*$/, '') === im.toLowerCase() || w.appId === im.toLowerCase()));
      if (!targets.length) { c.err(`ERROR: The process "${pid != null ? pid : im}" not found.`); return 128; }
      let code = 0;
      for (const w of targets) {
        if (w === sh.win && !force) { c.err(`ERROR: The process "${exeOf(w)}" with PID ${pidOf(w)} is this window.\nReason: Use /F if you mean it, or just type EXIT.`); code = 1; continue; }
        c.line(`SUCCESS: The process "${exeOf(w)}" with PID ${pidOf(w)} has been terminated.`);
        const kill = () => { try { w.close({ force: true }); } catch (e) { console.error('[terminal] taskkill failed', e); } };
        if (w === sh.win) setTimeout(kill, 350); else kill();
      }
      return code;
    },
  });
  reg('shutdown', {
    raw: true, group: 'admin', help: 'Shuts down or restarts Chadows. For real.', usage: 'SHUTDOWN /S        shut down\nSHUTDOWN /R        restart\nSHUTDOWN /R /DOS   restart in Chad-DOS mode',
    async run(c) {
      const has = (k) => c.args.some((x) => new RegExp(`^[/-]${k}$`, 'i').test(x));
      if (has('a')) { c.line('There is no shutdown in progress. Everyone relax.'); return 0; }
      if (!has('s') && !has('r') && !has('h') && !has('p')) { sh.showHelp(c.cmd, c.io); return 1; }
      const restart = has('r');
      c.line(restart ? 'Chadows is restarting...' : 'Chadows is shutting down. It was nice having you.');
      await c.io.sleep(700);
      try { if (restart) os.restart(has('dos') ? { dos: true } : {}); else os.shutdown(); } catch (e) { c.err('The power button is stuck: ' + e.message); return 1; }
      return 0;
    },
  });

  // ----------------------------------------------------------------------------------------------------------
  // disks
  // ----------------------------------------------------------------------------------------------------------
  const census = (root) => { let files = 0, dirs = 0, bytes = 0, hidden = 0, hbytes = 0; try { fs.walk(root, (e) => { if (e.type === 'dir') dirs++; else if (e.attrs?.hidden || e.attrs?.system) { hidden++; hbytes += e.size || 0; } else { files++; bytes += e.size || 0; } }); } catch { /* partial */ } return { files, dirs, bytes, hidden, hbytes }; };
  reg('chkdsk scandisk fsck', {
    group: 'admin', help: 'Checks a disk and displays a status report. The numbers are this disk\'s real numbers.', usage: 'CHKDSK [drive:] [/F]\n\n  /F   Fixes errors on the disk. There are none, but it likes to be asked.',
    async run(c) {
      const drive = (c.pos[0] || sh.drive).slice(0, 2).toUpperCase(); const d = sh.driveInfo(drive);
      if (!d) { c.err('Invalid drive specification'); return 1; }
      if (!sh.driveReady(drive)) { c.err(`\nNot ready reading drive ${drive[0]}\nAbort, Retry, Fail? ` + C.dim('F')); return 1; }
      const live = c.io.live(); const phases = ['Checking file allocation table', 'Checking directories', 'Checking files', 'Counting works twice, to be sure'];
      try { for (let i = 0; i < phases.length; i++) for (let k = 0; k <= 10; k++) { live.set(`${phases[i]}...  ${'#'.repeat(k * 2)}${'.'.repeat(20 - k * 2)}  ${k * 10}%`); await c.io.sleep(45); } } finally { live.done(); }
      const s = census(drive + '\\'); const unit = 4096; const p = (n) => fmtNum(n).padStart(15);
      c.out([`Volume ${d.label || '(no label)'} created 08-24-1995 9:00a`, `Volume Serial Number is ${drive === 'C:' ? SERIAL : '1996-0229'}`, '',
        `${p(d.total)} bytes total disk space`, `${p(s.hbytes)} bytes in ${s.hidden} hidden files`, `${p(s.dirs * unit)} bytes in ${fmtNum(s.dirs)} directories`, `${p(s.bytes)} bytes in ${fmtNum(s.files)} user files`, `${p(d.free)} bytes available on disk`, '',
        `${p(unit)} bytes in each allocation unit`, `${p(Math.floor(d.total / unit))} total allocation units on disk`, `${p(Math.floor(d.free / unit))} available allocation units on disk`, '',
        `${p(655360)} total bytes memory`, `${p(593312)} bytes free`, '',
        c.sw.has('f') ? `CHKDSK fixed 0 errors, because it found 0 errors. It did find ${P.length} works and one gnome.` : `CHKDSK found 0 errors, ${P.length} works, and one gnome. The gnome is not an error.`, ''].join('\n'));
      return 0;
    },
  });
  reg('defrag', {
    group: 'admin', help: 'Reorganises the files on a disk, slowly and colourfully, so you can watch.', usage: 'DEFRAG [drive:]\n\nCtrl+C stops it. Nothing is harmed either way.',
    async run(c) {
      const drive = (c.pos[0] || 'C:').slice(0, 2).toUpperCase();
      if (!sh.driveInfo(drive)) { c.err('Invalid drive specification'); return 1; }
      if (sh.driveInfo(drive).type === 'cd') { c.err('DEFRAG cannot optimise a CD-ROM. It is already as organised as it will ever be.'); return 1; }
      if (!sh.driveReady(drive)) { c.err(`\nNot ready reading drive ${drive[0]}\nAbort, Retry, Fail? ` + C.dim('F')); return 1; }
      if (!c.io.tty) { c.line('DEFRAG needs a screen to show off on.'); return 1; }
      const W = 64, H = 9, N = W * H; const r = rng(1995);
      // 0 free, 1 fragmented, 2 optimised, 3 reading, 4 writing, 5 unmovable
      const cells = new Uint8Array(N); for (let i = 0; i < N; i++) cells[i] = r() < 0.62 ? 1 : 0; for (let i = 0; i < 9; i++) cells[Math.floor(r() * N)] = 5;
      let used = 0; for (let i = 0; i < N; i++) if (cells[i]) used++;
      const paint = ['\x1b[100m \x1b[0m', '\x1b[47m \x1b[0m', '\x1b[46m \x1b[0m', '\x1b[103m \x1b[0m', '\x1b[101m \x1b[0m', '\x1b[45m \x1b[0m'];
      const frame = (pct, msg) => {
        let s = ` Chad-DOS Defragmenter - Drive ${drive}\n\n`;
        for (let y = 0; y < H; y++) { s += '  '; for (let x = 0; x < W; x++) s += paint[cells[y * W + x]]; s += '\n'; }
        const bar = Math.round(pct / 100 * 40);
        s += `\n  [${'#'.repeat(bar)}${'-'.repeat(40 - bar)}] ${String(Math.floor(pct)).padStart(3)}%   ${msg}\n\n  ${paint[2]} optimised  ${paint[1]} not yet  ${paint[3]} reading  ${paint[4]} writing  ${paint[5]} will not move  ${paint[0]} free`;
        return s;
      };
      const live = c.io.live(); let write = 0, pct = 0, done = false;
      try {
        for (;;) {
          while (write < N && (cells[write] === 2 || cells[write] === 5)) write++;
          let src = -1; for (let i = N - 1; i > write; i--) if (cells[i] === 1) { src = i; break; }
          if (write >= N) break;
          if (cells[write] === 1) { cells[write] = 2; write++; pct = Math.min(99, (write / used) * 100); if (write % 6 === 0) { live.set(frame(pct, 'Optimising...')); await c.io.sleep(22); } continue; }
          if (src < 0) break;
          cells[src] = 3; cells[write] = 4; live.set(frame(pct, P.length ? `Moving ${P[(write * 7) % P.length].dos || P[(write * 7) % P.length].slug}` : 'Moving clusters')); await c.io.sleep(34);
          cells[src] = 0; cells[write] = 2; write++; pct = Math.min(99, (write / used) * 100);
        }
        for (let i = 0; i < N; i++) if (cells[i] === 1) cells[i] = 2;
        done = true; live.set(frame(100, 'Finished.')); await c.io.sleep(900);
      } finally {
        live.done();
        c.line(done ? `Defragmentation complete. ${P.length} works are now contiguous. They ran fine before.` : `Defragmentation stopped at ${Math.floor(pct)}%. The disk is exactly as fragmented as it was, emotionally.`);
      }
      return 0;
    },
  });
  reg('format', {
    raw: true, group: 'admin', help: 'Formats a disk. On this machine, mostly it declines to.', usage: 'FORMAT drive:',
    async run(c) {
      const d = (c.args.find((x) => /^[a-z]:?$/i.test(x)) || '').slice(0, 1).toUpperCase();
      if (c.args.includes('/?')) { sh.showHelp(c.cmd, c.io); return 0; }
      if (!d) { c.err('Required parameter missing -\nFORMAT what, exactly?'); return 1; }
      const info = sh.driveInfo(d + ':');
      if (!info) { c.err('Invalid drive specification'); return 1; }
      if (info.type === 'cd') { c.err('Cannot format a CD-ROM. It is read-only. Like most of Chad\'s opinions.'); return 1; }
      if (info.type === 'floppy') {
        if (!sh.driveReady(d + ':')) { c.out(`Insert new diskette for drive ${d}:\nand press ENTER when ready...`); if (c.io.tty) await c.io.readKey(); c.out(`\n\nNot ready reading drive ${d}\nThere is no diskette. There may never have been.\n`); return 1; }
        c.line('That is the only floppy in the building. Request denied.'); return 1;
      }
      c.out(`\nWARNING, ALL DATA ON NON-REMOVABLE DISK\nDRIVE ${d}: WILL BE LOST!\nProceed with Format (Y/N)?`);
      const a = c.io.tty ? await c.io.readLine({}) : 'n';
      if (!a || !/^y/i.test(a.trim())) { c.line('\nGood call.'); return 0; }
      c.out('\nChecking existing disk format.\n');
      const live = c.io.live();
      try { for (let i = 0; i <= 3; i++) { live.set(`Formatting 1,211.2M\n${String(i).padStart(3)} percent completed.`); await c.io.sleep(650); } } finally { live.done('Formatting 1,211.2M\n  3 percent completed.\n'); }
      await c.io.sleep(500);
      c.out(`\n${C.red('Format terminated.')}\n\nReason: there are ${P.length} works on this disk, the gnome is holding the\nwrite-protect tab, and you answered "yes" a little too fast.\n\nNothing was erased. Type DIR \\Projects if you need reassurance.\n`);
      return 1;
    },
  });
  reg('deltree', {
    group: 'admin', help: 'Deletes a directory and everything in it. System folders get a firm no.', usage: 'DELTREE [/Y] path\n\n  /Y   Does not ask first.',
    async run(c) {
      if (!c.pos.length) { c.err('Required parameter missing'); return 1; }
      let code = 0;
      for (const n of c.pos) {
        const abs = sh.resolve(n);
        if (!fs.exists(abs)) { c.err(`Path not found - ${n}`); code = 1; continue; }
        const real = fs.real(abs); const up = real.toUpperCase();
        if (sh.isProtected(real) || sh.sealed(real) || fs.stat(real).attrs?.readonly) {
          const why = /^[A-Z]:\\$/.test(up) ? 'That is the whole drive. No.' : /\\CHADOWS/.test(up) ? 'That folder is load-bearing. The request has been denied, and noted.' : /\\PROJECTS/.test(up) ? `Those are the works. All ${P.length} of them are staying.` : /\\PROGRAM FILES/.test(up) ? 'The programs would like to keep existing.' : /^D:/.test(up) ? 'It is a CD. You would need scissors.' : 'This one is protected. Pick on a folder you made.';
          c.err(`DELTREE: ${up}\n${why}`); code = 5; continue;
        }
        if ((sh.cwd + '\\').toLowerCase().startsWith((real + '\\').toLowerCase())) { c.err(`DELTREE: you are standing in ${real}. Step out first.`); code = 1; continue; }
        if (!c.sw.has('y') && c.io.tty) { c.out(`Delete ${fs.isDir(real) ? 'directory' : 'file'} "${real}"${fs.isDir(real) ? ' and all its subdirectories' : ''}? [yn] `); const a = await c.io.readLine({}); if (!a || !/^y/i.test(a.trim())) continue; }
        c.line(`Deleting ${real}...`); fs.rm(real, { recursive: true });
      }
      return code;
    },
  });
  reg('mem', {
    group: 'system', help: 'Displays the amount of used and free memory.', usage: 'MEM',
    run(c) {
      const n = wins().length; const used = 61 + n * 3;
      c.out(['', 'Memory Type        Total       Used       Free', '----------------  --------   --------   --------',
        `Conventional          640K  ${String(used).padStart(7)}K  ${String(640 - used).padStart(7)}K`, 'Upper                   0K         0K         0K', 'Reserved              384K       384K         0K', `Extended (XMS)     15,360K  ${fmtNum(2048 + n * 512).padStart(7)}K  ${fmtNum(15360 - 2048 - n * 512).padStart(7)}K`, '----------------  --------   --------   --------',
        `Total memory       16,384K  ${fmtNum(used + 384 + 2048 + n * 512).padStart(7)}K  ${fmtNum(16384 - used - 384 - 2048 - n * 512).padStart(7)}K`, '',
        `Largest executable program size    ${640 - used}K (${fmtNum((640 - used) * 1024)} bytes)`, 'Largest free upper memory block      0K       (0 bytes)', 'Chad-DOS is resident in the high memory area. So is the gnome.', '',
        C.dim(`${n} open window${n === 1 ? '' : 's'} at about 3K each. 640K ought to be enough for ${P.length} works.`), ''].join('\n'));
      return 0;
    },
  });

  // ----------------------------------------------------------------------------------------------------------
  // easter eggs
  // ----------------------------------------------------------------------------------------------------------
  reg('sudo', {
    raw: true, hidden: true, help: 'Asks nicely, with authority.', usage: 'sudo command',
    async run(c) {
      if (!c.rest.trim()) { c.line('usage: sudo command'); return 1; }
      if (c.io.tty) { c.out('[sudo] password for visitor: '); const a = await c.io.readLine({ mask: true }); if (a == null) return 1; await c.io.sleep(600); }
      c.out(`visitor is not in the sudoers file. This incident will be reported to the gnome\n${C.dim('(There is no root on Chad-DOS. Everyone is equally unprivileged.\n Try the command without sudo.)')}\n`); return 1;
    },
  });
  reg('matrix', {
    hidden: true, help: 'Green rain, for about eight seconds.', usage: 'MATRIX',
    async run(c) {
      if (!c.io.tty) return 0;
      const W = Math.min(79, c.io.cols - 1), H = Math.max(8, Math.min(22, c.io.rows - 3)); const chars = '01<>[]{}=+*#$%&@;:.,/\\|-_^~ABCDEFXYZ0123456789';
      const head = new Float32Array(W), speed = new Float32Array(W), len = new Uint8Array(W); const grid = Array.from({ length: H }, () => new Array(W).fill(' '));
      for (let x = 0; x < W; x++) { head[x] = -Math.random() * H * 1.5; speed[x] = 0.35 + Math.random() * 0.9; len[x] = 4 + Math.floor(Math.random() * 12); }
      const words = P.length ? P.map((p) => (p.dos || p.slug || '').toUpperCase()).filter(Boolean) : ['CHAD'];
      const live = c.io.live(); const t0 = Date.now();
      try {
        while (Date.now() - t0 < 8000) {
          let s = '';
          for (let x = 0; x < W; x++) { head[x] += speed[x]; const hy = Math.floor(head[x]); if (hy >= 0 && hy < H) grid[hy][x] = chars[Math.floor(Math.random() * chars.length)]; if (hy - len[x] > H) { head[x] = -Math.random() * 6; len[x] = 4 + Math.floor(Math.random() * 12); const w = words[Math.floor(Math.random() * words.length)]; if (Math.random() < 0.3) for (let k = 0; k < Math.min(w.length, H); k++) grid[k][x] = w[k]; } }
          for (let y = 0; y < H; y++) {
            let run = '', mode = -1;
            for (let x = 0; x < W; x++) { const d = Math.floor(head[x]) - y; const m = d === 0 ? 2 : d > 0 && d <= len[x] ? (d < 3 ? 1 : 0) : 3; if (m !== mode) { if (mode >= 0) run += '\x1b[0m'; run += m === 2 ? '\x1b[97m' : m === 1 ? '\x1b[92m' : m === 0 ? '\x1b[32m' : '\x1b[30m'; mode = m; } run += m === 3 ? ' ' : grid[y][x]; }
            s += run + '\x1b[0m\n';
          }
          live.set(s); await c.io.sleep(70);
        }
      } finally { live.done(); c.line(`You watched that for ${Math.max(1, Math.round((Date.now() - t0) / 1000))} seconds. Some of those columns were project names.`); }
      return 0;
    },
  });
  const QUIPS = ['"I am a pawn. I move forward. That is the whole strategy."', '"Whee."', '"The film is on D:. I do all my own stunts."', '"Promote me and I become a queen. Until then: this."', '"I have been to the end of the board. It is mostly meetings."'];
  reg('tuity', {
    hidden: true, help: 'Summons Tuity, the Fortuity pawn.', usage: 'TUITY',
    async run(c) {
      const q = QUIPS[Math.floor(Math.random() * QUIPS.length)];
      if (c.io.tty) { const live = c.io.live(); try { for (let i = 12; i >= 0; i -= 2) { live.set(PAWN.map((l) => ' '.repeat(i + 4) + l).join('\n')); await c.io.sleep(60); } } finally { live.done(); } }
      c.out('\n' + PAWN.map((l, i) => '    ' + C.yellow(l) + (i === 3 ? '    ' + q : i === 4 ? C.dim('       -- Tuity') : '')).join('\n') + '\n\n');
      if (fs.exists('D:\\Tuity Film.mp4')) c.line(C.dim('START "D:\\Tuity Film.mp4" plays the film.'));
      return 0;
    },
  });
  reg('crash bsod', { hidden: true, help: 'Asks Chadows to fall over, politely.', usage: 'CRASH', async run(c) { c.line('Okay. You asked.'); await c.io.sleep(500); try { os.bsod?.('A fatal exception 0E has occurred at 0028:C0011E36 in VXD CMD(01).\nThe visitor typed CRASH on purpose. This was not an accident.'); } catch (e) { c.err('Could not even crash properly: ' + e.message); return 1; } return 0; } });
  reg('coffee', { hidden: true, help: 'Checks the coffee.', usage: 'COFFEE', run(c) { c.out('COFFEE.EXE: cup not found\nAbort, Retry, Fill? ' + C.dim('A') + '\n'); return 1; } });
  reg('gnome', { hidden: true, help: 'Checks on the gnome.', usage: 'GNOME', run(c) { c.line('The gnome waves. It was already waving. It will be waving after you leave.'); try { ctx.bus?.emit?.('terminal:gnome'); } catch { /* nobody listening */ } return 0; } });

  const GAMES = [['doom', ['doom', 'slopcop'], 'DOOM is somebody else\'s game. This machine has its own: SLOP COP 3D.'], ['slopcop', ['slopcop'], null], ['kill9', ['kill9'], null], ['octotet octotetris', ['octotet', 'octotetris'], null], ['bugsweeper bugsweep', ['bugsweep', 'bugsweeper'], null]];
  for (const [names, ids, note] of GAMES) {
    reg(names, {
      hidden: true, help: 'Launches the game, if it is installed.', usage: names.split(' ')[0].toUpperCase(),
      run(c) {
        const id = ids.find((x) => os.apps.has(x));
        if (!id) { c.line(`${names.split(' ')[0].toUpperCase()}.EXE is not installed. Check Start > Programs > Games for what is.`); return 1; }
        if (note && id !== ids[0]) c.line(note);
        c.line(`Loading ${os.apps.get(id).name}...`); os.launch(id, {}); return 0;
      },
    });
  }
}

