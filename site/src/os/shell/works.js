// Pure helpers over the works list (ctx.PROJECTS): keyword retrieval, deterministic pseudo-randomness, plausible
// git history, fortunes. Shared by chode, `import chad`, git and the WORKS / FORTUNE commands. No DOM, no fs.
//
//   searchWorks(projects, 'voice agents', { limit })  → [{ p, score, why: ['stack: Deepgram STT', ...] }]
//   queryTokens('which works use RAG?')                → ['rag']
//   hashStr(s) → uint32      rng(seed) → () => float in [0, 1)
//   gitHistory(p)            → [{ hash, short, date: Date, msg }]  newest first, stable for a given work
//   githubUrl(p)             → 'https://github.com/…' | null
//   repoName(p)              → folder name `git clone` would create
//   findRepo(projects, 'chode' | url | 'user/repo' | 'CK-007')  → project | null
//   fortunes(projects)       → ['CK-003 SharkSale: 300+ sales training sessions', ...]

export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const STOP = new Set(('a an the of and or for to in on with by at from as is are was were be been has have had did does do can could would should will '
  + 'what which who whom whose where when why how many much any some that this these those it its he his him chad chads keith '
  + 'built build builds made make makes wrote written show shows me tell about there here i you we they them my your our us '
  + 'work works project projects thing things stuff something anything everything one ones like kind kinds type types sort '
  + 'please thanks thank hi hello hey ok okay yes no not list find give get got use uses used using related involving involve around most best top '
  + 'ever also just really very into than then so if else all every each more less other another').split(' '));

const SYN = {
  ai: ['llm', 'gpt', 'claude', 'openrouter', 'anthropic', 'agent', 'model'], llm: ['openrouter', 'claude', 'anthropic', 'gpt', 'ollama'],
  voice: ['tts', 'stt', 'speech', 'deepgram', 'elevenlabs', 'audio', 'vad'], audio: ['voice', 'tts', 'music', 'song'], speech: ['voice', 'stt', 'tts'],
  web: ['website', 'site', 'html', 'react', 'next.js', 'landing'], website: ['site', 'html', 'landing', 'web'], frontend: ['react', 'html', 'css', 'next.js'],
  bot: ['discord', 'teams'], chat: ['discord', 'teams', 'conversation'], meeting: ['transcript', 'teams', 'recorder'],
  security: ['privacy', 'audit', 'hardening', 'firewall', 'stealth', 'vulnerability'], privacy: ['stealth', 'local', 'security'],
  game: ['tetris', 'canvas', 'games'], games: ['tetris', 'canvas', 'game'],
  db: ['sql', 'postgres', 'postgresql', 'supabase', 'sqlite', 'database'], database: ['sql', 'postgres', 'postgresql', 'supabase', 'sqlite'],
  automation: ['workflow', 'automated', 'autonomous', 'power automate', 'n8n', 'pipeline'], workflow: ['automation', 'pipeline', 'sop'],
  rag: ['retrieval', 'vector', 'embedding', 'knowledge'], search: ['retrieval', 'rag', 'index'],
  agent: ['agents', 'agentic', 'swarm', 'autonomous'], agents: ['agent', 'agentic', 'swarm', 'fleet'], coding: ['code', 'cli', 'developer'], code: ['coding', 'cli', 'developer'],
  psych: ['psychometrics', 'personality', 'mbti', 'enneagram'], psychology: ['psychometrics', 'personality', 'behavioral'], personality: ['psychometrics', 'mbti', 'big five'],
  sales: ['crm', 'lead', 'buyer', 'outreach'], crm: ['lead', 'dynamics', 'sales'], leads: ['lead', 'crm', 'outreach'],
  money: ['stripe', 'billing', 'payment', 'saas'], saas: ['stripe', 'subscription', 'platform'], oss: ['open-source', 'github', 'mit'], opensource: ['open-source', 'github'],
  skill: ['skills', 'claude skill'], skills: ['skill', 'claude skill'], prompt: ['prompts', 'prompt eng'], prompts: ['prompt'],
  tax: ['return', 'cpa', 'accounting', 'client'], accounting: ['tax', 'cpa', 'quickbooks', 'ledger'], finance: ['tax', 'accounting', 'ledger'],
  browser: ['extension', 'chrome', 'tab'], extension: ['chrome', 'browser'], windows: ['powershell', 'bluetooth', 'win'], infra: ['infrastructure', 'server', 'dns', 'deploy'],
  python: ['flask', 'fastapi'], js: ['javascript', 'node'], javascript: ['node', 'react', 'js'], ts: ['typescript'], video: ['film', 'ffmpeg', 'remotion', 'comfyui'], image: ['comfyui', 'images', 'vision'],
  writing: ['prose', 'writing', 'voice', 'slop'], pdf: ['acrobat', 'document'], docs: ['documentation', 'document', 'report'], flagship: ['conversatrait', 'sharksale'],
  funny: ['sucks', 'cool', 'boy', 'robber'], weird: ['experimental', 'octagonal', 'consumer'],
};

const stem = (t) => (t.length > 3 && t.endsWith('ies') ? t.slice(0, -3) + 'y' : t.length > 3 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t);

export function queryTokens(q) {
  const raw = String(q || '').toLowerCase().replace(/[^a-z0-9+#.\- ]+/g, ' ').split(/\s+/).map((t) => t.replace(/^[.\-]+|[.\-]+$/g, '')).filter(Boolean);
  const out = [];
  for (const t of raw) { if (STOP.has(t) || (t.length < 2 && !/\d/.test(t))) continue; if (!out.includes(t)) out.push(t); }
  return out;
}

const spread = (s) => String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2').toLowerCase() + ' ' + String(s || '').toLowerCase();
const hit = (hay, tok) => { const i = hay.indexOf(tok); if (i < 0) return false; if (tok.length <= 3) { const re = new RegExp('(^|[^a-z0-9])' + tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(s|$|[^a-z0-9])'); return re.test(hay); } return i === 0 || /[^a-z0-9]/.test(hay[i - 1]) || tok.length >= 5; };

const cache = new WeakMap();
function fields(p) {
  if (!cache.has(p)) cache.set(p, { name: spread(p.name) + ' ' + String(p.slug || '') + ' ' + String(p.dos || '').toLowerCase(), stack: (p.stack || []).map((s) => spread(s)), type: spread(p.type), category: spread(p.category), desc: spread(p.desc), metrics: spread(p.metrics), origin: spread(p.origin), status: spread(p.status) });
  return cache.get(p);
}

export function searchWorks(projects, query, { limit = 0 } = {}) {
  const list = projects || []; const q = String(query || '').trim();
  if (!q) return [];
  const idm = /\bck[-\s]?(\d{1,3})\b/i.exec(q);
  if (idm) { const id = 'CK-' + idm[1].padStart(3, '0'); const p = list.find((x) => x.id === id); if (p) return [{ p, score: 100, why: ['id'] }]; }
  const toks = queryTokens(q);
  if (!toks.length) return [];
  const phrase = toks.join(' ');
  const out = [];
  for (const p of list) {
    const f = fields(p); let score = 0; const why = []; let matched = 0;
    for (const tk of toks) {
      const variants = [[tk, 1], ...(stem(tk) !== tk ? [[stem(tk), 1]] : []), ...((SYN[tk] || SYN[stem(tk)] || []).map((s) => [s, 0.45]))];
      let best = 0, bestWhy = null;
      for (const [t, wgt] of variants) {
        let s = 0, wy = null;
        if (hit(f.name, t)) { s = 9; wy = 'name'; }
        const st = (p.stack || []).filter((_, i) => hit(f.stack[i], t));
        if (st.length && 6 > s) { s = 6; wy = 'stack: ' + st.slice(0, 2).join(', '); } else if (st.length) s += 2;
        if (hit(f.type, t)) { if (5 > s) { s = 5; wy = 'type: ' + p.type; } else s += 1.5; }
        if (hit(f.category, t)) { if (4 > s) { s = 4; wy = 'category: ' + p.category; } else s += 1; }
        if (hit(f.desc, t)) { if (3 > s) { s = 3; wy = `description mentions "${t}"`; } else s += 1; }
        if (hit(f.metrics, t)) { if (2 > s) { s = 2; wy = `receipts mention "${t}"`; } else s += 0.5; }
        if (hit(f.origin, t) || hit(f.status, t)) { if (1.5 > s) { s = 1.5; wy = hit(f.origin, t) ? 'origin: ' + p.origin : 'status: ' + p.status; } }
        s *= wgt;
        if (s > best) { best = s; bestWhy = wgt < 1 && wy ? wy.replace(/^description mentions|^receipts mention/, (m) => m) + ` (via "${tk}")` : wy; }
      }
      if (best > 0) { matched++; score += best; if (bestWhy && !why.includes(bestWhy)) why.push(bestWhy); }
    }
    if (!matched) continue;
    if (toks.length > 1) { score *= 0.55 + 0.45 * (matched / toks.length); if (f.name.includes(phrase)) score += 12; else if (f.desc.includes(phrase)) score += 4; }
    if (/production|live/i.test(p.status)) score += 0.2;
    out.push({ p, score: Math.round(score * 100) / 100, why });
  }
  out.sort((a, b) => b.score - a.score || a.p.id.localeCompare(b.p.id));
  return limit ? out.slice(0, limit) : out;
}

export function githubUrl(p) { const l = (p?.links || []).find((x) => /github\.com\//i.test(x.url)); return l ? l.url.replace(/\/+$/, '') : null; }
export function repoName(p) { const u = githubUrl(p); return u ? u.split('/').pop().replace(/\.git$/i, '') : (p?.slug || 'work'); }

export function findRepo(projects, what) {
  const raw = String(what || '').trim(); if (!raw) return null;
  const norm = raw.replace(/^git@github\.com:/i, 'https://github.com/').replace(/\.git\/?$/i, '').replace(/\/+$/, '').toLowerCase();
  const withGh = (projects || []).filter((p) => githubUrl(p));
  let p = withGh.find((x) => githubUrl(x).toLowerCase() === norm || githubUrl(x).toLowerCase().replace(/^https?:\/\//, '') === norm.replace(/^https?:\/\//, ''));
  if (p) return p;
  if (/^https?:|^git@|^www\./i.test(raw)) return null;
  p = withGh.find((x) => githubUrl(x).toLowerCase().split('github.com/')[1] === norm);            // user/repo
  if (p) return p;
  p = withGh.find((x) => repoName(x).toLowerCase() === norm);                                       // repo
  if (p) return p;
  return withGh.find((x) => x.id.toLowerCase() === norm || x.slug === norm || x.name.toLowerCase() === norm || (x.dos || '').toLowerCase() === norm) || null;
}

const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const clause = (s) => String(s || '').split(/[;,.(]/)[0].trim();
const lc = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);

/** A plausible, stable commit history for a work, generated only from its own record. Newest first. */
export function gitHistory(p) {
  const r = rng(hashStr(p.id + '|' + p.name)); const stack = p.stack || []; const receipts = String(p.metrics || '').split(/;\s*/).map((s) => s.trim()).filter(Boolean);
  const msgs = ['Initial commit'];
  if (stack[0]) msgs.push(`Scaffold ${stack[0]} project`);
  if (stack[1]) msgs.push(pick(r, [`Add ${stack[1]}`, `Wire up ${stack[1]}`, `Bring in ${stack[1]}`]));
  msgs.push(`feat: ${lc(clause(p.desc)).slice(0, 62)}`);
  for (const s of stack.slice(2, 5)) msgs.push(pick(r, [`feat: ${s} integration`, `Add ${s} support`, `Hook up ${s}`]));
  msgs.push(pick(r, ['fix: the thing that only broke in the demo', 'fix: handle the empty case', 'fix: off-by-one, naturally', 'fix: stop retrying forever', 'fix: race on startup']));
  if (/test/i.test(p.metrics || '')) msgs.push(`test: ${lc(receipts.find((x) => /test/i.test(x)) || 'cover the happy path')}`);
  msgs.push(pick(r, ['refactor: split the big file before it achieves sentience', 'refactor: name things for what they do', 'chore: delete dead code', 'refactor: one config, not four']));
  msgs.push(pick(r, ['docs: README that admits what this does', 'docs: write the README the next person needs', 'docs: setup steps that work on a clean machine']));
  for (const rc of receipts.slice(0, 2)) if (!/test/i.test(rc)) msgs.push(`chore: ${lc(rc).slice(0, 64)}`);
  if (/v\d+(\.\d+)*/.test(p.metrics || '')) msgs.push(`release: ${/v\d+(\.\d+)*/.exec(p.metrics)[0]}`);
  else if (/production|live|shipped|deployed|completed/i.test(p.status || '')) msgs.push(pick(r, ['chore: ship it', 'release: first public cut', 'chore: flip the switch']));
  else msgs.push(pick(r, ['wip: spec review notes', 'docs: capture open questions', 'wip: prototype checkpoint']));
  // dates: stable, oldest → newest, spread over a few months
  const n = msgs.length; const end = Date.UTC(2026, 9, 1) - (hashStr(p.id) % 620) * 86400000; let t = end - (40 + Math.floor(r() * 150)) * 86400000;
  const step = (end - t) / n; const out = [];
  for (let i = 0; i < n; i++) {
    t += step * (0.45 + r() * 1.1); const d = new Date(Math.min(t, end)); d.setUTCHours(9 + Math.floor(r() * 13), Math.floor(r() * 60), Math.floor(r() * 60));
    let hash = ''; for (let k = 0; k < 5; k++) hash += Math.floor(r() * 0xffffffff).toString(16).padStart(8, '0');
    out.push({ hash, short: hash.slice(0, 7), date: d, msg: msgs[i] });
  }
  return out.reverse();
}

export function fortunes(projects) {
  const out = [];
  for (const p of projects || []) for (const rc of String(p.metrics || '').split(/;\s*/)) { const s = rc.trim(); if (s.length >= 12 && s.length <= 110) out.push({ p, text: s }); }
  return out;
}

export function countBy(projects, key) {
  const m = new Map();
  for (const p of projects || []) { const ks = Array.isArray(p[key]) ? p[key] : [p[key]]; for (const k of ks) m.set(k, (m.get(k) || 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
}

// --- line diff (LCS) → unified hunks ----------------------------------------------------------------------------
export function diffLines(a, b) {
  const n = a.length, m = b.length;
  if (n * m > 4e6) return [...a.map((line) => ({ op: '-', line })), ...b.map((line) => ({ op: '+', line }))];
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops = []; let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { ops.push({ op: ' ', line: a[i] }); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push({ op: '-', line: a[i++] }); else ops.push({ op: '+', line: b[j++] }); }
  while (i < n) ops.push({ op: '-', line: a[i++] });
  while (j < m) ops.push({ op: '+', line: b[j++] });
  return ops;
}

const toLines = (s) => { if (s === '' || s == null) return []; const l = String(s).replace(/\r\n/g, '\n').split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };

/** Unified diff as an array of { kind: 'head' | 'hunk' | 'ctx' | 'add' | 'del', text }. Empty array when identical. */
export function unifiedDiff(oldText, newText, { from = 'a/file', to = 'b/file', context = 3 } = {}) {
  const ops = diffLines(toLines(oldText), toLines(newText));
  if (!ops.some((o) => o.op !== ' ')) return [];
  const out = [{ kind: 'head', text: `--- ${oldText == null ? '/dev/null' : from}` }, { kind: 'head', text: `+++ ${newText == null ? '/dev/null' : to}` }];
  let ai = 1, bi = 1; const pos = ops.map((o) => { const r = { a: ai, b: bi }; if (o.op !== '+') ai++; if (o.op !== '-') bi++; return r; });
  let k = 0;
  while (k < ops.length) {
    if (ops[k].op === ' ') { k++; continue; }
    const start = Math.max(0, k - context); let end = k;
    for (let x = k; x < ops.length; x++) { if (ops[x].op !== ' ') end = x; else if (x - end > context * 2) break; }
    const stop = Math.min(ops.length, end + context + 1); const chunk = ops.slice(start, stop);
    const ac = chunk.filter((o) => o.op !== '+').length, bc = chunk.filter((o) => o.op !== '-').length;
    out.push({ kind: 'hunk', text: `@@ -${ac ? pos[start].a : pos[start].a - 1}${ac === 1 ? '' : ',' + ac} +${bc ? pos[start].b : pos[start].b - 1}${bc === 1 ? '' : ',' + bc} @@` });
    for (const o of chunk) out.push({ kind: o.op === '+' ? 'add' : o.op === '-' ? 'del' : 'ctx', text: o.op + o.line });
    k = stop;
  }
  return out;
}
