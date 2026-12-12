// System Properties / About Chadows 95.
//   General      version, registered-to, the machine
//   Performance  tongue-in-cheek specs + a diagnostics run that counts the real works
//   Chad         a short factual blurb computed from ctx.DB (how many works, which categories, which statuses, the
//                most-used tools) — nothing here is written by hand, so it cannot drift from the data
//
//   os.launch('about', { tab: 'general' | 'performance' | 'chad' })
import { logoArt } from '../icons.js';

const TABS = ['general', 'performance', 'chad'];

export function summarize(ctx) {
  const P = ctx.PROJECTS || ctx.DB?.projects || []; const C = ctx.CATEGORIES || ctx.DB?.categories || [];
  const by = (re) => P.filter((p) => re.test(p.status || '')).length;
  const stack = new Map();
  for (const p of P) for (const s of p.stack || []) stack.set(s, (stack.get(s) || 0) + 1);
  const statuses = new Map();
  for (const p of P) statuses.set(p.status, (statuses.get(p.status) || 0) + 1);
  return {
    total: ctx.DB?.total ?? P.length, cats: C, generated: ctx.DB?.generated || '',
    live: by(/Production|Live/), oss: by(/Open-Source/), internal: by(/Internal|Deployed/), proto: by(/Prototype|Spec|Sandbox|Staging/),
    linked: P.filter((p) => (p.links || []).length).length,
    stack: [...stack.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    statuses: [...statuses.entries()].sort((a, b) => b[1] - a[1]),
  };
}

export default function install(os, ctx) {
  const h = os.h, ui = os.ui;
  let art = null;

  function launch(args = {}) {
    const sum = summarize(ctx); let win = null;
    const serial = `00195-OEM-${String(sum.total).padStart(4, '0')}${String(sum.cats.length).padStart(3, '0')}-CK486`;
    const row = (label, ...lines) => h('div', { class: 'ab-block' }, h('div', { text: label }), lines.map((l) => h('div', { class: 'ab-ind', text: l })));

    // ---- General ---------------------------------------------------------------------------------------------
    const pageGen = h('div', { class: 'w95-col', style: { gap: '0', height: '100%' } }, h('div', { class: 'ab-general' },
      h('img', { class: 'ab-art', alt: '', draggable: 'false', src: (art ??= logoArt(144, { bg: '#ffffff' }).toDataURL()) }),
      h('div', { class: 'w95-col', style: { gap: '9px' } },
        row('System:', 'Chadsoft Chadows 95', os.version || '4.00.950 C'),
        row('Registered to:', 'Chad Keith', 'Fortuity, Office of the CITO', serial),
        row('Computer:', 'GenuineChad 486DX2-66', '16.0MB RAM', `${sum.total} works on drive C:`))),
      h('div', { class: 'w95-grow' }),
      h('div', { class: 'ab-foot' }, h('hr', { class: 'w95-hr' }),
        h('div', { text: 'Manufactured and supported by Chadsoft, a wholly owned subsidiary of one guy at a desk.' }),
        h('div', { text: `Copyright © 1995-${new Date().getFullYear()} Chadsoft. All works reserved. The pawn is a registered good boy.` })));

    // ---- Performance -----------------------------------------------------------------------------------------
    const specs = [
      ['Memory:', '16.0 MB of RAM (15.2 MB reserved for browser tabs)'],
      ['System Resources:', `${sum.total}% works`],
      ['File System:', '32-bit. Mostly.'],
      ['Virtual Memory:', 'Sticky notes on the monitor bezel'],
      ['Disk Compression:', 'Not installed. He just deletes node_modules.'],
      ['Turbo Button:', 'Present. Decorative.'],
      ['Cooling:', 'One desk gnome, fanning'],
    ];
    const bar = h('i'); const prog = h('div', { class: 'w95-progress', style: { flex: '1 1 auto' } }, bar);
    const verdict = h('div', { class: 'ab-verdict', text: 'Your system is configured for optimal procrastination.' });
    let running = false;
    const diagBtn = ui.button('Run Diagnostics', () => {
      if (running) return; running = true; diagBtn.disabled = true; os.sound.play('click');
      const steps = [`Counting works… ${sum.total}`, `Sorting into ${sum.cats.length} categories…`, `Checking what is live… ${sum.live}`, `Looking for open source… ${sum.oss}`, 'Asking the gnome…', 'Done.'];
      let i = 0;
      const tick = () => {
        if (win.closed) return;
        bar.style.width = Math.round(((i + 1) / steps.length) * 100) + '%'; verdict.textContent = steps[i]; ctx.audio?.sfx?.('hdd');
        if (++i < steps.length) { setTimeout(tick, 420); return; }
        running = false; diagBtn.disabled = false; os.sound.play('tada');
        verdict.textContent = `0 problems found. ${sum.total} works found. The gnome says hi.`;
      };
      tick();
    });
    const pagePerf = h('div', { class: 'w95-col', style: { gap: '10px' } },
      ui.group('Performance status', h('div', { class: 'ab-specs' }, specs.flatMap(([k, v]) => [h('span', { text: k }), h('span', { text: v })]))),
      verdict, h('div', { class: 'w95-field-row' }, prog, diagBtn));

    // ---- Chad ------------------------------------------------------------------------------------------------
    const max = Math.max(1, ...sum.cats.map((c) => c.count));
    const bars = h('div', { class: 'ab-bars' }, sum.cats.flatMap((c) => {
      const open = () => os.shell.findWorks(c.name);
      return [h('span', { class: 'w95-link', text: c.name, onclick: open, 'data-tip': `Show the ${c.count} works in this category` }),
        h('i', {}, h('b', { style: { width: `calc(${(c.count / max) * 100}% - 2px)`, background: c.color || 'var(--w95-sel)' } })), h('span', { text: String(c.count) })];
    }));
    const top = sum.stack.slice(0, 6).map(([n, k]) => `${n} (${k})`).join(', ');
    const blurb = h('div', { class: 'ab-blurb w95-selectable' },
      h('p', {}, h('b', { text: 'Chad Keith' }), ` is the CITO at Fortuity, and this PC is where his work lives: ${sum.total} works in ${sum.cats.length} categories.`),
      h('p', { text: `${sum.live} are live or in production, ${sum.oss} shipped as open source, ${sum.internal} run internally, and ${sum.proto} are prototypes or specs. ${sum.linked} have a link you can click through to the real thing.` }),
      top ? h('p', { text: `Most-used tools: ${top}.` }) : null);
    const pageChad = h('div', { class: 'w95-col', style: { gap: '8px' } }, blurb, ui.group('Works by category', bars),
      h('div', { class: 'w95-field-row', style: { justifyContent: 'flex-end' } },
        os.apps.has('explorer') && os.fs.isDir('C:\\Projects') ? ui.button('Open C:\\Projects', () => os.open('C:\\Projects'), { cls: 'small' }) : null,
        ui.button('Find a Work...', () => os.shell.findWorks(), { cls: 'small' })));

    const start = typeof args.tab === 'number' ? args.tab : Math.max(0, TABS.indexOf(String(args.tab || 'general')));
    const tabs = ui.tabs([{ label: 'General', content: pageGen }, { label: 'Performance', content: pagePerf }, { label: 'Chad', content: pageChad }], { index: start, pageStyle: { width: '392px', height: '318px' } });
    win = os.wm.create({
      title: 'System Properties', icon: 'computer', appId: 'about', className: 'ab-window', resizable: false, minimizable: false, maximizable: false, escClose: true, center: true, width: 'auto', height: 'auto',
      content: h('div', { class: 'w95-dialog', style: { gap: '8px', padding: '7px 7px 8px' } }, tabs, h('div', { class: 'w95-dialog-buttons right' }, ui.button('OK', () => win.close(), { def: true }))),
    });
    win.selectTab = (t) => tabs.select(typeof t === 'number' ? t : Math.max(0, TABS.indexOf(String(t))));
    return win;
  }

  os.registerApp({
    id: 'about', name: 'System Properties', menuLabel: 'About Chadows 95', icon: 'computer', exe: 'SYSINFO.EXE', single: true,
    applet: { name: 'System', tip: 'Chadows 95 version, who it is registered to, and how many works are on board.' },
    launch, onRelaunch(args, win) { if (args?.tab != null) win.selectTab?.(args.tab); },
  });
}
