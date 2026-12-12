// SQLITE3 for the Chad-DOS prompt: a read-only prompt over one table, works, built from ctx.PROJECTS.
// The SQL engine is sql.js (a real tokenizer / parser / evaluator; never eval).
import { C } from './console.js';
import { runSql, formatResult, sqlComplete, worksTables, WORKS_SCHEMA, SqlError } from './sql.js';
import { page } from './cmd-dos.js';

const SQL_WORDS = ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'LIMIT', 'LIKE', 'AND', 'OR', 'NOT', 'DESC', 'ASC', 'DISTINCT', 'COUNT(*)', 'HAVING', 'works', 'id', 'name', 'category', 'origin', 'type', 'status', 'stack', 'description', 'metrics'];
const DOT = ['.tables', '.schema', '.help', '.quit', '.exit', '.mode', '.headers', '.databases', '.show', '.examples'];
const MODES = ['column', 'list', 'csv', 'line', 'table', 'box', 'markdown'];
const EXAMPLES = [
  'SELECT category, count(*) FROM works GROUP BY category ORDER BY 2 DESC;',
  "SELECT id, name FROM works WHERE stack LIKE '%python%' LIMIT 10;",
  "SELECT id, name FROM works WHERE status LIKE '%Open-Source%' ORDER BY name;",
  "SELECT count(*) FROM works WHERE description LIKE '%voice%';",
  "SELECT type, count(*) AS n FROM works GROUP BY type HAVING n > 2 ORDER BY 2;",
];

export function installSqlite(sh) {
  const { fs, reg, ctx } = sh;
  const P = ctx.PROJECTS || [];

  reg('sqlite3 sqlite sqlite3.exe', {
    raw: true, group: 'tools', where: 'C:\\Program Files\\SQLite\\SQLITE3.EXE',
    help: 'SQLite prompt over the works database: one table, works, one row per project. Read-only.',
    usage: 'SQLITE3 [projects.db]              interactive (sqlite> prompt). .quit leaves, .help helps.\nSQLITE3 projects.db "SELECT ..."   runs one statement\n\nTable: works(id, name, category, origin, type, status, stack, description, metrics)\n\n  SELECT category, count(*) FROM works GROUP BY category ORDER BY 2 DESC;',
    complete() { return ['projects.db']; },
    async run(c) {
      const { io } = c; const a = c.args;
      if (a[0] === '--version' || a[0] === '-version') { c.line('3.9.5 1995-08-24 09:00:00 chadows'); return 0; }
      if (a[0] === '--help' || a[0] === '-help' || a[0] === '/?') { sh.showHelp(c.cmd, io); return 0; }
      const file = a[0] && !/^\s*(select|pragma|\.)/i.test(a[0]) ? a[0] : null; const one = file ? a[1] : a[0];
      const isWorks = !file || /(^|[\\/])projects\.db$/i.test(file) || /^works(\.db)?$/i.test(file);
      if (file && !isWorks) { let abs = null; try { abs = sh.resolve(file); } catch { abs = null; } if (abs && fs.isFile(abs)) { c.err(`Error: file is not a database: ${file}\n${C.dim('The only database on this machine is projects.db (C:\\Projects\\projects.db).')}`); return 1; } }
      const tables = isWorks ? worksTables(P) : {};
      const st = { mode: 'column', headers: true, nullText: '' };
      const exec = async (sql) => {
        try {
          const res = runSql(sql, tables); if (!res) return 0;
          const text = formatResult(res, { mode: st.mode, headers: st.headers, width: io.cols - 1, nullText: st.nullText });
          if (text) { if (io.tty && text.split('\n').length > io.rows) await page(io, text); else io.out(text); }
          return 0;
        } catch (e) {
          if (!(e instanceof SqlError)) { if (e?.interrupt) throw e; console.error('[sqlite]', e); }
          io.err(`${io.tty ? C.red('Error:') : 'Error:'} ${e.message}\n`); return 1;
        }
      };
      const dot = async (line) => {
        const [cmd, ...args] = line.trim().split(/\s+/); const k = cmd.toLowerCase();
        if (k === '.quit' || k === '.exit' || k === '.q') return 'quit';
        if (k === '.tables' || k === '.table') { io.out(isWorks ? 'works\n' : ''); return 0; }
        if (k === '.schema') { if (isWorks && (!args[0] || /^works$/i.test(args[0]))) io.out(WORKS_SCHEMA + '\n'); return 0; }
        if (k === '.databases' || k === '.database') { io.out(`main: ${isWorks ? 'C:\\Projects\\projects.db' : '""'} r/o\n`); return 0; }
        if (k === '.mode') { const m = (args[0] || '').toLowerCase(); if (!m) { io.out(`current output mode: ${st.mode}\n`); return 0; } if (!MODES.includes(m)) { io.err(`Error: mode should be one of: ${MODES.join(' ')}\n`); return 1; } st.mode = m; return 0; }
        if (k === '.headers' || k === '.header') { const v = (args[0] || '').toLowerCase(); if (!/^(on|off|1|0|yes|no)$/.test(v)) { io.err('Usage: .headers on|off\n'); return 1; } st.headers = /^(on|1|yes)$/.test(v); return 0; }
        if (k === '.nullvalue') { st.nullText = args.join(' '); return 0; }
        if (k === '.show') { io.out(`        echo: off\n     headers: ${st.headers ? 'on' : 'off'}\n        mode: ${st.mode}\n   nullvalue: "${st.nullText}"\n    filename: ${isWorks ? 'projects.db' : ':memory:'}\n`); return 0; }
        if (k === '.examples' || k === '.example') { io.out(EXAMPLES.join('\n') + '\n'); return 0; }
        if (k === '.help') {
          io.out(['.databases             List names and files of attached databases', '.examples              A few queries worth running', '.exit                  Exit this program', '.headers on|off        Turn display of headers on or off', '.help                  Show this message',
            `.mode MODE             Set output mode: ${MODES.join(' ')}`, '.nullvalue STRING      Use STRING in place of NULL values', '.quit                  Exit this program', '.schema ?TABLE?        Show the CREATE statements', '.show                  Show the current settings', '.tables                List names of tables', '',
            'SQL: SELECT ... FROM works [WHERE ...] [GROUP BY ...] [HAVING ...]', '     [ORDER BY ...] [LIMIT n];', 'End every statement with a semicolon. Tab completes keywords and column names.', ''].join('\n'));
          return 0;
        }
        if (k === '.dump' || k === '.import' || k === '.read' || k === '.open' || k === '.save' || k === '.backup') { io.err(`Error: ${k} is disabled. The database is read-only and so, today, are you.\n`); return 1; }
        io.err(`Error: unknown command or invalid arguments:  "${cmd.slice(1)}". Enter ".help" for help\n`); return 1;
      };
      if (one != null) { if (one.trim().startsWith('.')) { const r = await dot(one); return r === 'quit' ? 0 : r; } let code = 0; for (const s of splitStatements(one)) code = (await exec(s)) || code; return code; }
      if (!io.tty || io.stdin != null) { // piped script
        let code = 0; for (const s of String(io.stdin || '').split(/;|\n(?=\.)/).map((x) => x.trim()).filter(Boolean)) { if (s.startsWith('.')) { const r = await dot(s); if (r === 'quit') break; code = r || code; } else code = (await exec(s)) || code; }
        return code;
      }
      io.out(`SQLite version 3.9.5 1995-08-24 09:00:00\nEnter ".help" for usage hints.\n${isWorks ? `Connected to ${C.cyan('projects.db')}: table ${C.white('works')}, ${P.length} rows, read-only. ${C.dim('Try .examples')}` : `Connected to a ${C.yellow('transient in-memory database')}. It is empty. The interesting one is projects.db.`}\n`);
      const hist = sh.sqlHistory || (sh.sqlHistory = []);
      const complete = (before) => {
        const m = /([.\w(*]*)$/.exec(before); const tok = m[1]; if (!tok) return null; const start = before.length - tok.length;
        const pool = tok.startsWith('.') ? DOT : /^\s*\.mode\s+\S*$/i.test(before) ? MODES : SQL_WORDS;
        const lower = tok === tok.toLowerCase();
        const list = pool.filter((w) => w.toLowerCase().startsWith(tok.toLowerCase())).map((w) => (lower && /^[A-Z (*)]+$/.test(w) ? w.toLowerCase() : w));
        return list.length ? { start, list } : null;
      };
      let buf = '';
      for (;;) {
        io.out(buf ? '   ...> ' : 'sqlite> ');
        let line;
        try { line = await io.readLine({ history: hist, complete }); }
        catch (e) { if (e?.why === 'closed') throw e; sh.con.resetInterrupt(); if (buf) { buf = ''; continue; } io.out(C.dim('(.quit to leave)') + '\n'); continue; }
        if (line == null) { io.out('\n'); return 0; }
        if (!buf && !line.trim()) continue;
        if (line.trim() && hist[hist.length - 1] !== line) hist.push(line);
        if (!buf && line.trim().startsWith('.')) { const r = await dot(line); if (r === 'quit') return 0; continue; }
        if (!buf && /^(exit|quit)\s*;?$/i.test(line.trim())) return 0;
        buf += (buf ? '\n' : '') + line;
        if (!sqlComplete(buf)) continue;
        const sql = buf; buf = '';
        try { for (const s of splitStatements(sql)) await exec(s); }
        catch (e) { if (e?.why === 'closed') throw e; if (e?.interrupt) { sh.con.resetInterrupt(); io.out('\n'); } else throw e; }
      }
    },
  });
}

/** Split on semicolons that are outside string literals. */
export function splitStatements(sql) {
  const out = []; let cur = ''; let q = null;
  for (const ch of sql) {
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === "'" || ch === '"') { q = ch; cur += ch; continue; }
    if (ch === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
