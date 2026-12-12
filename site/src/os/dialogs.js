// Chadows 95 message boxes.
//
//   await os.dialog.alert({ title, text, icon: 'info' | 'warning' | 'error' | 'question', parent })
//   await os.dialog.confirm({ title, text, icon, buttons: ['Yes', 'No', 'Cancel'], parent })  → label clicked | null
//   await os.dialog.prompt({ title, text, value, parent })                                    → string | null
//   os.dialog.box({ title, text | content, icon, buttons, defaultButton, parent, width })     → Promise<label | null>
//
// `parent` makes the box modal to that window. Without one it is modal to whatever window is active (or free-floating
// on an empty desktop). `icon` may also be any icon name. `text` may contain newlines. Buttons accept '&Mnemonics'.
// os-files adds os.dialog.openFile / saveFile from filedialogs.js.
import { labelNodes } from './wm.js';

const SOUND = { info: 'ding', warning: 'chord', error: 'error', question: 'question' };

export function createDialogs(os) {
  const h = os.h;

  function box({ title = 'Chadows 95', text = '', content = null, icon = null, buttons = ['OK'], defaultButton = 0, parent, width, sound, cancel = null } = {}) {
    return new Promise((resolve) => {
      let result = cancel;
      let win = null;
      const btns = buttons.map((label, i) => {
        const { nodes, key, text: plain } = labelNodes(label);
        const b = h('button', { class: 'w95-btn' + (i === defaultButton ? ' default' : ''), onclick: () => { result = plain; win.close({ force: true }); } }, h('span', {}, nodes));   // one flex item, or the button's gap splits the mnemonic from its word
        b._key = key || plain[0]?.toLowerCase(); b._label = plain;
        return b;
      });
      const main = h('div', { class: 'w95-dialog-main' },
        icon ? os.icons.img(icon, 32) : null,
        h('div', { class: 'w95-col w95-grow' }, text ? h('div', { class: 'w95-dialog-text', style: { maxWidth: (width ? width - 90 : 330) + 'px' }, text }) : null, content));
      const owner = parent === undefined ? os.wm.active : parent;
      win = os.wm.create({
        title, icon: null, modal: !!owner, parent: owner || null, center: true, taskbar: false,
        resizable: false, minimizable: false, maximizable: false, escClose: true,
        width: width || 'auto', height: 'auto', minWidth: 150, className: 'w95-msgbox',
        content: h('div', { class: 'w95-dialog' }, main, h('div', { class: 'w95-dialog-buttons' }, btns)),
      });
      win.on('close', () => resolve(result));
      win.on('key', (e) => {
        if (e.ctrlKey || e.altKey && e.key.length !== 1) return;
        const tag = e.target?.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (e.key.length === 1) { const b = btns.find((x) => x._key === e.key.toLowerCase()); if (b && btns.length > 1) { e.preventDefault(); b.click(); } }
        else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const i = btns.indexOf(document.activeElement); const n = btns[((i < 0 ? defaultButton : i) + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length]; n?.focus(); e.preventDefault(); }
      });
      const focusEl = win.body.querySelector('input, textarea') || btns[defaultButton];
      focusEl?.focus({ preventScroll: true }); if (focusEl?.select) focusEl.select();
      os.sound.play(sound ?? SOUND[icon] ?? 'ding');
    });
  }

  return {
    box,
    alert: (o = {}) => box({ icon: 'info', ...o, buttons: ['OK'] }).then(() => undefined),
    confirm: (o = {}) => box({ icon: 'question', buttons: ['Yes', 'No'], ...o }),
    prompt({ title = 'Chadows 95', text = '', value = '', parent, icon = null } = {}) {
      const input = h('input', { class: 'w95-input', type: 'text', value: value ?? '', style: { width: '280px' }, spellcheck: 'false', autocomplete: 'off' });
      return box({ title, text, icon, parent, content: input, buttons: ['OK', 'Cancel'], sound: 'question' }).then((r) => (r === 'OK' ? input.value : null));
    },
  };
}
