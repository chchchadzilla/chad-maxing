// Modal a11y: focus on open, trap, return; goTo while modal open; hold counter.
import { open } from './review-room-lib.mjs';
const s = await open('?go&noos', {});
const pg = s.page;
const act = () => pg.evaluate(() => { const a = document.activeElement; if (!a) return 'null'; const cs = getComputedStyle(a); return `${a.tagName}${a.id ? '#' + a.id : ''}${a.className ? '.' + String(a.className).split(' ').join('.') : ''}[${(a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 20)}] inModal=${!!a.closest('.modal')} outline=${cs.outlineStyle}`; });
await s.p(0.235, 1000);
// keyboard: tab to index button
await pg.keyboard.press('Tab'); await pg.keyboard.press('Tab');
console.log('focus before open:', await act());
await pg.keyboard.press('Enter'); await s.sleep(500);
console.log('modal open', await s.ev('__ui.modalOpen'), 'focus:', await act());
console.log('dialog attrs', await s.ev(`(() => { const m = document.querySelector('.modal'); return { role: m.getAttribute('role'), modal: m.getAttribute('aria-modal'), label: m.getAttribute('aria-label'), labelledby: m.getAttribute('aria-labelledby'), hudInert: document.getElementById('hud').inert, hudAriaHidden: document.getElementById('hud').getAttribute('aria-hidden') }; })()`));
// shift+tab from the search field: where does focus go?
await pg.keyboard.press('Shift+Tab'); console.log('shift+tab 1:', await act());
await pg.keyboard.press('Shift+Tab'); console.log('shift+tab 2:', await act());
await pg.keyboard.press('Shift+Tab'); console.log('shift+tab 3:', await act());
// activate whatever is focused (expected: a station dot behind the modal)
const before = await s.snap();
await pg.keyboard.press('Enter'); await s.sleep(3500);
const after = await s.snap();
console.log('Enter on background control while modal open: p', before.p, '->', after.p, 'station', after.station, 'modal still open', after.modal, 'lenisStopped', after.lenisStopped);
await s.shot('modal-bg-nav');
await pg.keyboard.press('Escape'); await s.sleep(500);
console.log('after Escape: modal', await s.ev('__ui.modalOpen'), 'focus:', await act(), 'lenisStopped', await s.ev('__scroll.lenis.isStopped'));

// project card: focus on open / return
await s.p(0.235, 800);
await pg.keyboard.press('Tab');
await s.ev(`__ui.showProject(__office.PROJECTS[3].id)`); await s.sleep(500);
console.log('project card focus on open:', await act());
console.log('card-x outline when focused:', await s.ev(`(() => { const b = document.querySelector('.modal .card-x'); b.focus(); return getComputedStyle(b).outlineStyle + ' matches fv=' + b.matches(':focus-visible'); })()`));
// next/prev inside card: does the modal get rebuilt and lose focus?
await pg.evaluate(() => document.querySelector('.pc-nav button:last-child').focus());
await pg.keyboard.press('Enter'); await s.sleep(400);
console.log('after Next via keyboard, focus:', await act());
await pg.keyboard.press('Escape'); await s.sleep(400);
console.log('after Escape focus:', await act(), 'lenisStopped', await s.ev('__scroll.lenis.isStopped'));

// hold counter: drag hold + modal
console.log('ERRS', JSON.stringify(s.errs));
await s.close();
