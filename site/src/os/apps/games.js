// Chadows 95 games (os-games). Registers the icons and the apps; each game lives in site/src/games/.
//   SLOPCOP.EXE   Slop Cop 3D      first-person office shooter themed on CK-019            (desktop + Programs/Games)
//   KILL9.EXE     Kill -9          server-room crawl themed on CK-051, same engine          (desktop + Programs/Games)
//   BUGSWEEP.EXE  Bugsweeper       mine-clearing puzzle with bugs, a duck and a reward      (Programs/Games)
//   OCTOTET.EXE   OctoTetris       Chad's four-edge octagon stacker, CK-104                 (Programs/Games)
// All four are original games: original names, art, levels and sound, generated in code.
import { launchFps } from '../../games/fps-game.js';
import { episode as slopcop } from '../../games/slopcop.js';
import { episode as kill9 } from '../../games/kill9.js';
import { launchBugsweeper } from '../../games/bugsweeper.js';
import { launchOctoTetris } from '../../games/octotetris.js';

/** 16x16 pixel-art icon from rows of palette characters ('.' = transparent). */
const bitmap = (rows, pal) => (c, size) => {
  const k = size / 16;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const ch = rows[y][x]; if (ch === '.' || !pal[ch]) continue; c.fillStyle = pal[ch]; c.fillRect(x * k, y * k, k, k); }
};
const ICONS = {
  slopcop: [[
    '................', '..KK..KKKK..KK..', '.KGGKKGggGKKGGK.', '.KGgGGggggGGgGK.', '.KGggggggggggGK.', '.KGgRRggggRRgGK.', '.KGggRRggRRggGK.', '.KGgggRRRRgggGK.',
    '.KGgggRRRRgggGK.', '.KGggRRggRRggGK.', '..KGgRRggRRgGK..', '..KGdggggggdGK..', '...KGdggggdGK...', '....KGddddGK....', '.....KGGGGK.....', '......KKKK......',
  ], { K: '#1a0f14', G: '#e8b830', g: '#fff2a8', d: '#a8760c', R: '#c23a2e' }],
  kill9: [[
    '................', '.KKKKKKKKKKKKKK.', '.KDDDDDDDDDDDDK.', '.KDgDDDDDDDDDDK.', '.KDDgDDDRRRRDDK.', '.KDDDgDDRDDRDDK.', '.KDDgDDDRDDRDDK.', '.KDgDDDDRRRRDDK.',
    '.KDDDDDDDDDRDDK.', '.KDDggggDDDRDDK.', '.KDDDDDDRRRRDDK.', '.KDDDDDDDDDDDDK.', '.KKKKKKKKKKKKKK.', '......KssK......', '....KssssssK....', '....KKKKKKKK....',
  ], { K: '#101418', D: '#06120c', g: '#40e060', R: '#ff3b30', s: '#8d939c' }],
  bugsweep: [[
    '................', '...K........K...', '....K......K....', '.....KKKKKK.....', '....KddddddK....', '..K.KdWddWdK.K..', '...KKKKKKKKKK...', '..KRRRRKKRRRRK..',
    'K.KRrRRKKRRKRK.K', '.KKRRRKKKKRRRKK.', '..KRRRRKKRRRRK..', '..KRKRRKKRRrRK..', 'K.KRRRRKKRRRRK.K', '.K.KRRRKKRRRK.K.', '....KRRKKRRK....', '.....KKKKKK.....',
  ], { K: '#17131c', R: '#e0483a', r: '#ffb0a0', d: '#4a505c', W: '#ffffff' }],
  octotet: [[
    '................', '...AAA....BBB...', '..AAAAA..BBBBB..', '.AAAAAAABBBBBBB.', '.AAAAAAABBBBBBB.', '.aaaaaaabbbbbbb.', '..aaaaaWWbbbbb..', '...aaaWWWWbbb...',
    '...CCCWWWWDDD...', '..CCCCCWWDDDDD..', '.CCCCCCCDDDDDDD.', '.CCCCCCCDDDDDDD.', '.cccccccddddddd.', '..ccccc..ddddd..', '...ccc....ddd...', '................',
  ], { A: '#ff5aa8', a: '#c2307a', B: '#3fd0e6', b: '#1f8fa8', C: '#ffd23c', c: '#c8960c', D: '#7be03c', d: '#3f9a1c', W: '#ffffff' }],
};

export default function install(os, ctx) {
  for (const [name, [rows, pal]] of Object.entries(ICONS)) os.icons.register(name, bitmap(rows, pal));

  os.registerApp({ id: 'slopcop', name: 'Slop Cop 3D', icon: 'slopcop', exe: 'SLOPCOP.EXE', startMenu: 'Programs/Games', single: true,
    desktop: { label: 'Slop Cop 3D', order: 70 }, launch: () => launchFps(os, ctx, slopcop) });
  os.registerApp({ id: 'bugsweep', name: 'Bugsweeper', icon: 'bugsweep', exe: 'BUGSWEEP.EXE', startMenu: 'Programs/Games', single: true,
    launch: () => launchBugsweeper(os, ctx) });
  os.registerApp({ id: 'kill9', name: 'Kill -9: MSP Exit', icon: 'kill9', exe: 'KILL9.EXE', startMenu: 'Programs/Games', single: true,
    desktop: { label: 'Kill -9', order: 71 }, launch: () => launchFps(os, ctx, kill9) });
  os.registerApp({ id: 'octotet', name: 'OctoTetris', icon: 'octotet', exe: 'OCTOTET.EXE', startMenu: 'Programs/Games', single: true,
    launch: () => launchOctoTetris(os, ctx) });
}
