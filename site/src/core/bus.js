// Tiny event bus + shared app state. Everything cross-module goes through here.
const listeners = new Map();

export const bus = {
  on(evt, fn) {
    if (!listeners.has(evt)) listeners.set(evt, new Set());
    listeners.get(evt).add(fn);
    return () => listeners.get(evt)?.delete(fn);
  },
  once(evt, fn) {
    const off = bus.on(evt, (...a) => { off(); fn(...a); });
    return off;
  },
  emit(evt, ...args) {
    const set = listeners.get(evt);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(...args); } catch (e) { console.error(`[bus] handler for "${evt}" threw`, e); }
    }
  },
};

/**
 * Shared, mutable state. Read freely; write only your own keys.
 *  p         scroll progress 0..1 (smoothed; set by core/scroll.js)
 *  station   id of the station the camera is at/nearest ('door','room','whiteboard','tv','desk','computer')
 *  entered   true once the visitor passed the door (p > DOOR_OPEN_P)
 *  pcOn      true while the desk PC is powered (set by the OS kernel)
 *  tvOn      true while the TV is on (set by the TV module)
 *  quality   'high' | 'low'
 */
export const state = {
  p: 0,
  station: 'door',
  entered: false,
  pcOn: false,
  tvOn: false,
  quality: 'high',
  reducedMotion: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches,
};
