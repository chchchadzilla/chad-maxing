// Volume Control — the mixer. Two real channels, both bound both ways:
//   Master         ⇄ ctx.audio volume / mute (the desk speaker knob, the HUD ♪ button and the tray slider move with it)
//   System Sounds  ⇄ os.sound.system / systemMuted (only the Chadows event sounds)
// Second tab: the sound scheme and every system event, each with a Preview button.
//
//   os.launch('sound', { tab: 'volume' | 'sounds' })
const EVENT_LABEL = {
  startup: 'Start Chadows', shutdown: 'Exit Chadows', ding: 'Default sound', chord: 'Asterisk', error: 'Critical Stop', question: 'Question',
  notify: 'New work spotted', click: 'Click', menu: 'Menu command', open: 'Open program', close: 'Close program', minimize: 'Minimize',
  maximize: 'Maximize', restore: 'Restore', recycle: 'Empty Recycle Bin', tada: 'Ta-da', beep: 'PC speaker',
};
const SCHEME_BLURB = {
  'Chadows Default': 'Warm, round, synthesized fresh every time. No samples were harmed.',
  Chiptune: 'Everything through a square wave, like the PC speaker always wanted.',
  'No Sounds': 'Silence. The fan noise is all you.',
};

export default function install(os, ctx) {
  const h = os.h, ui = os.ui, S = os.settings, snd = os.sound;

  function launch(args = {}) {
    let win = null;
    const syncers = [];

    function strip({ title, icon, get, set, getMute, setMute, muteLabel, tip }) {
      const val = h('span', { class: 'snd-val' });
      const meter = h('i');
      const slider = ui.slider({ min: 0, max: 100, value: get(), vertical: true, oninput: (v) => { set(v); val.textContent = String(v); }, onchange: () => snd.play('ding') });
      const mute = ui.check(muteLabel, getMute(), (b) => setMute(b));
      const el = h('div', { class: 'snd-strip', 'data-tip': tip },
        h('div', { class: 'snd-head' }, os.icons.img(icon, 16), h('b', { text: title })),
        h('div', { class: 'snd-fader' }, h('div', { class: 'snd-scale' }), slider, h('div', { class: 'snd-scale r' })),
        h('div', { class: 'w95-inset snd-read' }, val),
        h('div', { class: 'snd-meter' }, meter), mute);
      const sync = () => { if (Number(slider.value) !== get()) slider.value = get(); val.textContent = String(get()); mute.input.checked = getMute(); el.classList.toggle('muted', getMute()); };
      sync(); syncers.push(sync);
      let t = 0;
      el.pulse = (level) => { clearTimeout(t); meter.style.transitionDuration = '0s'; meter.style.width = Math.round(Math.max(0, Math.min(1, level)) * 100) + '%'; t = setTimeout(() => { meter.style.transitionDuration = '.5s'; meter.style.width = '0%'; }, 70); };
      return el;
    }

    const master = strip({ title: 'Master', icon: 'sound', get: () => snd.volume, set: (v) => snd.setVolume(v), getMute: () => snd.muted, setMute: (b) => snd.setMuted(b), muteLabel: 'Mute all',
      tip: 'Everything you can hear: the room, the TV, this PC.' });
    const system = strip({ title: 'System', icon: 'chadows', get: () => snd.system, set: (v) => snd.setSystem(v), getMute: () => snd.systemMuted, setMute: (b) => snd.setSystemMuted(b), muteLabel: 'Mute',
      tip: 'Only the dings, chords and ta-das that Chadows makes.' });
    const info = h('div', { class: 'snd-info' },
      h('p', {}, h('b', { text: 'Now playing' })), h('div', { class: 'w95-inset snd-now', text: 'Nothing. Enjoy it.' }),
      h('p', { text: 'Master is the same knob as the speaker on the desk and the ♪ button in the corner of the room. Turn one and the others follow.' }),
      ui.button('Test', () => snd.play('tada'), { tip: 'Play something so you can hear what you did.' }));
    const now = info.querySelector('.snd-now');
    const pageVol = h('div', { class: 'snd-mixer' }, master, system, info);

    // ---- Sounds tab ------------------------------------------------------------------------------------------
    const names = snd.names.filter((n) => EVENT_LABEL[n]);
    const evDesc = h('div', { class: 'dp-blurb' });
    const play = () => { if (evList.value && !snd.play(evList.value)) os.dialog.alert({ title: 'Volume Control', icon: 'info', text: 'Nothing played: system sounds are muted, turned down to zero, or the scheme is "No Sounds".', parent: win }); };
    const evList = ui.list(names.map((n) => ({ value: n, label: EVENT_LABEL[n], icon: 'sound' })), { value: names[0], style: { height: '104px' }, onOpen: play });
    const schemeBlurb = h('div', { class: 'dp-blurb' });
    const paintScheme = () => { schemeBlurb.textContent = SCHEME_BLURB[S.get('sound.scheme')] || ''; };
    const schemeSel = ui.select(snd.schemes, S.get('sound.scheme'), (v) => { S.set('sound.scheme', v); paintScheme(); snd.play('ding'); }, { style: { width: '160px' } });
    evDesc.textContent = 'Double-click an event, or press Preview, to hear it.';
    const pageSnd = h('div', { class: 'w95-col', style: { gap: '8px', width: '100%' } },
      ui.group('Events', evList, h('div', { class: 'w95-field-row', style: { justifyContent: 'space-between', marginTop: '6px' } }, evDesc, ui.button('Preview', play, { tip: 'Play the selected sound' }))),
      ui.group('Schemes', h('div', { class: 'w95-field-row' }, schemeSel, schemeBlurb)));
    paintScheme();

    const tabs = ui.tabs([{ label: 'Volume', content: pageVol }, { label: 'Sounds', content: pageSnd }], { index: args.tab === 'sounds' || args.tab === 1 ? 1 : 0, pageStyle: { width: '356px', height: '252px' } });
    win = os.wm.create({
      title: 'Volume Control', icon: 'sound', appId: 'sound', className: 'snd-window', resizable: false, maximizable: false, width: 'auto', height: 'auto',
      menubar: [
        { label: '&Options', items: [
          { label: '&Mute all', checked: snd.muted, action: () => snd.toggleMuted() },
          { label: 'Mute &system sounds', checked: snd.systemMuted, action: () => snd.setSystemMuted(!snd.systemMuted) },
          { separator: true }, { label: 'E&xit', action: () => win.close() }] },
        { label: '&Help', items: [{ label: '&About Volume Control', action: () => os.dialog.alert({ title: 'About Volume Control', icon: 'sound', parent: win,
          text: 'Chadsoft Volume Control\n\nEvery system sound on this machine is synthesized in your browser the moment it is needed. The only audio files on the disk are the FortuiTV music, in C:\\Chadows\\Media.' }) }] }],
      content: h('div', { class: 'w95-dialog', style: { gap: '8px', padding: '7px 7px 8px' } }, tabs),
    });
    win.selectTab = (t) => tabs.select(t === 'sounds' || t === 1 ? 1 : 0);
    const refreshMenu = () => { if (win.closed) return; win.setMenubar(win.opts.menubar.map((m, i) => (i ? m : { ...m, items: m.items.map((it, k) => (k === 0 ? { ...it, checked: snd.muted } : k === 1 ? { ...it, checked: snd.systemMuted } : it)) }))); };
    const off = snd.on((ev) => {
      if (ev.type === 'volume') { syncers.forEach((f) => f()); refreshMenu(); return; }
      if (ev.type !== 'play' || ev.name === 'click' || ev.name === 'menu') return;
      now.textContent = EVENT_LABEL[ev.name] || ev.name;
      system.pulse(snd.system / 100); master.pulse(snd.muted ? 0 : (snd.volume / 100) * (snd.system / 100));
    });
    win.on('close', off);
    return win;
  }

  os.registerApp({
    id: 'sound', name: 'Volume Control', icon: 'sound', exe: 'SNDVOL.EXE', startMenu: 'Programs/Accessories/Multimedia', single: true,
    applet: { name: 'Sounds', tip: 'Master volume, system sounds, and the sound scheme.' },
    launch, onRelaunch(args, win) { if (args?.tab != null) win.selectTab?.(args.tab); },
  });
}
