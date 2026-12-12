// Single source of truth for where everything is. Units: metres. Y is up.
// The visitor enters through the SOUTH wall (z = +3.5) walking toward -z.
// The floor-to-ceiling windows are the NORTH wall (z = -3.5), the "far wall".
// West wall is x = -3.6 (couch). East wall is x = +3.6 (TV + clock).
//
//                 N  (z = -3.5)  floor-to-ceiling windows + roller shades
//        +----------------------------------------------+
//        |  [whiteboard]                 [ desk + CRT ] |
//        |      \\                          (chair)     |
//   W    |                                              |   E
// couch  | [couch] [table]     rug        [credenza/TV] |  TV + clock
//        |                                              |
//        | [cat frame]      [mat]   [switch] [cabinet][plant]
//        +------------------[door]----------------------+
//                 S  (z = +3.5)   hallway beyond (z 3.5 .. 7.5)
import * as THREE from 'three';

export const ROOM = { x0: -3.6, x1: 3.6, z0: -3.5, z1: 3.5, h: 3.0, wallT: 0.12 };
export const HALL = { halfW: 1.5, z0: 3.5, z1: 7.6, h: 2.7 };

// Door: hinge on the visitor's left as they approach (x = -0.5). Swings INTO the room.
export const DOOR = { x: 0, w: 1.0, h: 2.1, z: ROOM.z1, hingeX: -0.5, openAngle: 1.75 };

export const WINDOWS = { bays: 5, sill: 0.08, head: 2.82, z: ROOM.z0 }; // glass spans x0..x1

export const COUCH = { x: -3.05, z: 0.3, len: 2.3, depth: 0.95, seatH: 0.45, faces: '+x' };
export const COFFEE_TABLE = { x: -1.75, z: 0.3, w: 0.6, len: 1.1, h: 0.4 };
export const RUG = { x: -1.2, z: 0.3, w: 3.2, d: 2.4 };
export const MAT = { x: 0, z: 2.75, w: 1.3, d: 0.8 };

export const TV = { x: ROOM.x1 - 0.045, y: 1.55, z: 0.3, w: 2.0, h: 1.125, screenW: 1.92, screenH: 1.08 }; // faces -x
export const CREDENZA = { x: 3.3, z: 0.3, w: 2.4, d: 0.5, h: 0.62 };
export const CLOCK = { x: ROOM.x1 - 0.03, y: 2.0, z: -1.6, r: 0.38 }; // faces -x

// Rolling whiteboard in the NW corner, turned to face the room.
export const WHITEBOARD = { x: -2.35, z: -2.45, cy: 1.35, w: 1.9, h: 1.25, rotY: 0.68 };

// Desk runs along the windows on the east side. The CRT faces +z (south) toward the chair.
export const DESK = { x: 2.0, z: -2.75, w: 2.6, d: 0.9, topY: 0.74, topT: 0.05 };
export const DESK_TOP_Y = DESK.topY + DESK.topT / 2; // y of the desk surface = 0.765
export const CRT = { x: 1.9, z: -2.92, screenCx: 1.9, screenCy: 1.085, screenZ: -2.685, screenW: 0.40, screenH: 0.30 };
export const KEYBOARD = { x: 1.9, z: -2.47 };
export const MOUSE = { x: 2.32, z: -2.47 };
export const TOWER = { x: 3.0, z: -2.8 }; // on the floor under the desk
export const SPEAKER = { x: 1.33, z: -2.95 };
export const GNOME = { x: 2.47, z: -2.8 };
export const STAPLER = { x: 1.12, z: -2.5 };
export const FIREBOX = { x: 3.02, z: -2.72 };
export const CHAIR = { x: 2.82, z: -1.75, rotY: -0.5 }; // pushed aside so the camera can "sit", and clear of the sightline from the desk view to the tower's power button

export const CABINET = { x: 2.3, z: 3.2, w: 1.0, d: 0.45, h: 0.8 }; // south wall, east of the door
export const PLANT = { x: 3.15, z: 2.95 };
export const LIGHT_SWITCH = { x: 0.85, y: 1.25, z: ROOM.z1 - 0.02 }; // inside, right of the door
export const SCONCE = { x: 0.98, y: 1.95, z: ROOM.z1 + 0.03 }; // hallway side, right of the door
export const STICK_FRAME = { x: ROOM.x0 + 0.02, y: 1.85, z: 0.3 }; // west wall above the couch
export const CAT_FRAME = { x: -1.9, y: 1.6, z: ROOM.z1 - 0.02 }; // south wall, west of the door

// ---------------------------------------------------------------------------
// Scroll story. p is scroll progress 0..1.
// ---------------------------------------------------------------------------
export const P = {
  HAND_START: 0.045, HAND_END: 0.115,   // first-person arm reaches for the door (storyboard panel 1)
  DOOR_START: 0.075, DOOR_END: 0.165,   // door swings open (panel 2)
  ENTERED: 0.15,                        // interactions inside the room unlock here
  SHADES_START: 0.17, SHADES_END: 0.25, // shades roll up in sequence, revealing the vista
  LED_ON: 0.165,
  TV_ON: 0.47, TV_OFF: 0.66,            // TV wakes when you sit; sleeps as you walk away (unless the visitor turned it on)
  GNOME_WAVE: 0.72,
  PC_BOOT: 0.845,                       // crossing this powers the PC on (once)
  OS_VISIBLE: 0.80,                     // DOM OS layer may be shown on the CRT from here on
  OS_INTERACTIVE: 0.955,                // OS takes pointer + keyboard from here on
};

// Stations: named resting points on the rail. `p` is where goTo() lands; [from,to] is the range considered "at" it.
export const STATIONS = [
  { id: 'door',       label: 'The Door',     p: 0.0,   from: 0.0,   to: 0.14 },
  { id: 'room',       label: 'The Office',   p: 0.235, from: 0.14,  to: 0.285 },
  { id: 'whiteboard', label: 'Whiteboard',   p: 0.365, from: 0.285, to: 0.43 },
  { id: 'tv',         label: 'FortuiTV',     p: 0.57,  from: 0.43,  to: 0.66 },
  { id: 'desk',       label: 'The Desk',     p: 0.77,  from: 0.66,  to: 0.825 },
  { id: 'computer',   label: 'Chadows 95',   p: 0.99,  from: 0.825, to: 1.01 },
];

const wbN = new THREE.Vector3(Math.sin(WHITEBOARD.rotY), 0, Math.cos(WHITEBOARD.rotY)); // whiteboard facing dir
const wbC = new THREE.Vector3(WHITEBOARD.x, WHITEBOARD.cy, WHITEBOARD.z);
const wbCam = wbC.clone().addScaledVector(wbN, 2.45).setY(1.42);

// Camera keyframes. `hold: true` keys are full stops (the camera eases into and out of them).
// Consecutive keys with the same pose make a dwell. `fit: [w, h]` (metres, centred on `look`) is a subject that
// must stay whole in the frame: core/scroll.js widens the lens on viewports too narrow for the key's own fov
// (a phone held upright would otherwise see the middle third of the CRT).
const CRT_FIT = [CRT.screenW * 1.07, CRT.screenH * 1.07];
export const RAIL = [
  { p: 0.000, pos: [0, 1.58, 6.5],        look: [0, 1.32, 3.5],            fov: 48, hold: true },
  { p: 0.035, pos: [0, 1.58, 6.5],        look: [0, 1.32, 3.5],            fov: 48, hold: true },
  { p: 0.090, pos: [0.04, 1.58, 4.6],     look: [0.05, 1.28, 3.5],         fov: 50 },
  { p: 0.165, pos: [0.02, 1.58, 3.25],    look: [-0.5, 1.42, -1.0],        fov: 58 },
  { p: 0.215, pos: [0.15, 1.6, 2.0],      look: [-0.4, 1.32, -2.6],        fov: 62, hold: true },
  { p: 0.255, pos: [0.15, 1.6, 2.0],      look: [-0.4, 1.32, -2.6],        fov: 62, hold: true },
  { p: 0.335, pos: wbCam.toArray(),       look: wbC.toArray(),             fov: 44, hold: true },
  { p: 0.400, pos: wbCam.toArray(),       look: wbC.toArray(),             fov: 44, hold: true },
  { p: 0.455, pos: [-0.95, 1.5, 0.75],    look: [-3.3, 0.85, 0.3],         fov: 56 },
  { p: 0.520, pos: [-2.72, 1.1, 0.3],     look: [TV.x, TV.y - 0.02, TV.z], fov: 33, hold: true },
  { p: 0.620, pos: [-2.72, 1.1, 0.3],     look: [TV.x, TV.y - 0.02, TV.z], fov: 33, hold: true },
  { p: 0.680, pos: [-0.6, 1.55, -0.35],   look: [2.0, 1.0, -2.8],          fov: 54 },
  { p: 0.740, pos: [1.5, 1.52, -1.05],    look: [1.98, 0.96, -2.8],        fov: 50, hold: true },
  { p: 0.800, pos: [1.5, 1.52, -1.05],    look: [1.98, 0.96, -2.8],        fov: 50, hold: true },
  { p: 0.855, pos: [1.9, 1.2, -1.72],     look: [1.9, 1.05, -2.685],       fov: 46, hold: true },
  { p: 0.905, pos: [1.9, 1.2, -1.72],     look: [1.9, 1.05, -2.685],       fov: 46, hold: true },
  { p: 0.965, pos: [CRT.screenCx, CRT.screenCy, CRT.screenZ + 0.52], look: [CRT.screenCx, CRT.screenCy, CRT.screenZ], fov: 40, hold: true, fit: CRT_FIT },
  { p: 1.000, pos: [CRT.screenCx, CRT.screenCy, CRT.screenZ + 0.52], look: [CRT.screenCx, CRT.screenCy, CRT.screenZ], fov: 40, hold: true, fit: CRT_FIT },
];

export const SCROLL_SCREENS = 13; // page height in viewport-heights
