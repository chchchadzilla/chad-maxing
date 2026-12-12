// Enumerate every menubar item of every app (lazy submenus resolved), report items with neither action nor submenu, then invoke each action and capture errors.
import { openOs } from './review-os-lib.mjs';
const s = await openOs('');
const apps = await s.ev(`[...__os.apps.keys()]`);
const SKIP = /^(e&?xit|&?close|&?quit)/i;
for (const id of apps) {
  if (id === 'taskman') continue;
  const res = await s.ev(`(async () => {
    const os = __os; os.wm.closeAll(); await new Promise(r => setTimeout(r, 150));
    const out = { dead: [], count: 0, errs: [], paths: [] };
    let win = os.launch(${JSON.stringify(id)}); await new Promise(r => setTimeout(r, 500));
    if (!win || !win._menus) return { none: true, title: win && win.title };
    const walk = (items, path) => { let list = []; try { list = (typeof items === 'function' ? items() : items) || []; } catch (e) { out.errs.push(path + ' items() threw ' + e.message); } return list.filter(Boolean).flatMap((it) => { if (it.separator) return []; const p = path + ' > ' + String(it.label).replace(/&/g, ''); if (it.items) return walk(it.items, p); if (typeof it.action !== 'function') { out.dead.push(p + (it.disabled ? ' (disabled)' : '')); return []; } return [{ p, disabled: !!it.disabled }]; }); };
    const all = win._menus.flatMap((m) => walk(m.items, String(m.label).replace(/&/g, '')));
    out.count = all.length; out.paths = all.map(a => a.p + (a.disabled ? ' [disabled]' : ''));
    return out;
  })()`);
  console.log('MENU', id, JSON.stringify(res));
  if (res.none) continue;
  // invoke each enabled action on a fresh window
  for (const p of res.paths) {
    if (/\[disabled\]$/.test(p)) continue;
    const leaf = p.split(' > ').pop();
    if (SKIP.test(leaf)) continue;
    const e0 = s.errs.length;
    const r = await s.ev(`(async () => {
      const os = __os; os.wm.closeAll(); await new Promise(r => setTimeout(r, 60));
      const win = os.launch(${JSON.stringify(id)}); await new Promise(r => setTimeout(r, 250));
      const parts = ${JSON.stringify(p)}.split(' > ');
      let items = win._menus.find((m) => String(m.label).replace(/&/g, '') === parts[0]).items;
      let it = null;
      for (const part of parts.slice(1)) { const list = ((typeof items === 'function' ? items() : items) || []).filter(Boolean); it = list.find((x) => !x.separator && String(x.label).replace(/&/g, '') === part); if (!it) return 'lost:' + part; items = it.items; }
      if (it.disabled) return 'disabled-now';
      const before = os.wm.windows.length; const html0 = win.el.innerHTML.length; const st0 = os.state;
      let threw = null; try { const r = it.action(it); if (r && r.catch) r.catch((e) => console.error('async action rejected', ${JSON.stringify(p)}, e)); } catch (e) { threw = e.message; }
      await new Promise(r => setTimeout(r, 350));
      const wins = os.wm.windows.map(w => w.title);
      return { threw, wins, state: os.state, closed: win.closed, bsod: !!document.querySelector('.os-bsod') };
    })()`);
    await s.sleep(50);
    if (await s.ev(`!!document.querySelector('.os-bsod')`)) { await s.key('Escape'); }
    const st = await s.ev(`__os.state`);
    if (st !== 'desktop') { console.log('STATE CHANGED by', p, st); await s.page.waitForFunction(() => window.__os.state === 'off' || window.__os.state === 'safe' || window.__os.state === 'desktop', null, { timeout: 20000 }); await s.ev(`(__os.power(true,{fast:true}),1)`); await s.sleep(500); }
    const newErrs = s.errs.slice(e0);
    if (typeof r === 'string' || r.threw || newErrs.length) console.log('  ACT', id, '|', p, JSON.stringify(r), JSON.stringify(newErrs));
    else console.log('  ok ', p, '=>', JSON.stringify(r.wins));
  }
}
await s.close();
