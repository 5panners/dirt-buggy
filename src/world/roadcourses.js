// Tarmac road courses, built from control points by makeCircuit: Kestrel Park (an original mini GP), and three short
// test layouts each loosely based on a real circuit, simplified and scaled down (about 0.3-0.4x), with their elevation:
//   Ardenne Ring     after Spa-Francorchamps: fast and flowing, a dip and a steep climb (Eau Rouge / Raidillon),
//                    a long uphill straight, down through the woods and back up a long flat-out arc
//   Port Royale      after Monaco: a narrow street circuit between walls, uphill to the casino square, down to a
//                    very tight hairpin, along the sea front and round the harbour
//   Corkscrew Hills  after Laguna Seca: a long climb to the crest, then a blind left-right that drops away steeply
// These are first layouts for testing: the scenery is the shared parkland (trees, lights, grandstand) for now.
import { SURF } from './Surfaces.js';
import { fbm } from './noise.js';

const cr = (a, b, c, d, t) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);

/**
 * @param {object} o
 *   id, name, blurb, accent   for the cards and the HUD
 *   ctrl          [[x, z, y?, bank?], ...] closed loop, the start line at the first point (put it mid-straight: the grid
 *                 lines up behind it)
 *   width         track width (m)
 *   barrier       { offset, style: 'tyrewall' | 'concrete', height, fence } both sides, left out on the insides of
 *                 corners too tight for it and wherever another part of the track runs close
 *   gravel        true: gravel traps on the outside of corners under 45 m radius
 *   kerbRadius    kerbs through corners tighter than this (m)
 *   spawns        [[name, fraction of the lap], ...] besides the start line
 *   scale, yScale stretch the layout across / up (so it can be drawn small)
 */
export function makeCircuit(o) {
  // scaled, then centred on the origin (the world is a square round it, sized to fit with room for scenery)
  const sc = o.scale ?? 1, raw = o.ctrl.map(([x, z, y = 0, b = 0]) => [x * sc, z * sc, y * (o.yScale ?? 1), b]);
  const xs = raw.map((p) => p[0]), zs = raw.map((p) => p[1]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2, mz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const ctrl = raw.map(([x, z, y, b]) => [x - mx, z - mz, y, b]);
  const SIZE = Math.ceil((Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + 200) / 20) * 20;
  const { width: WIDTH = 11, barrier = { offset: 8, style: 'tyrewall', height: 0.9 }, kerbRadius = 70 } = o;
  const N = ctrl.length, P = (i) => ctrl[(i + N) % N];
  // the same closed Catmull-Rom the world uses, sampled densely: card outline, lap length, elevation, corner count
  const dense = [];
  for (let i = 0; i < N; i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
    for (let s = 0; s < 10; s++) { const t = s / 10; dense.push([cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t), cr(a[2] ?? 0, b[2] ?? 0, c[2] ?? 0, d[2] ?? 0, t)]); }
  }
  let length = 0;
  dense.forEach((p, i) => { const q = dense[(i + 1) % dense.length]; length += Math.hypot(q[0] - p[0], q[1] - p[1]); });
  const ys = dense.map((p) => p[2]), rise = Math.round(Math.max(...ys) - Math.min(...ys));
  // corners: runs of the loop tighter than 80 m radius (turning angle over ~20 m)
  const step = length / dense.length, k = Math.max(1, Math.round(10 / step)), M = dense.length;
  let corners = 0, inC = false;
  for (let i = 0; i < M; i++) {
    const a = dense[(i - k + M) % M], b = dense[i], c = dense[(i + k) % M];
    const h1 = Math.atan2(b[1] - a[1], b[0] - a[0]), h2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let dh = h2 - h1; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    const tight = Math.abs(dh) / (2 * k * step) > 1 / 80;
    if (tight && !inC) corners++;
    inC = tight;
  }
  if (inC && corners > 1) { const a = dense[M - k], b = dense[0], c = dense[k]; const dh = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); if (Math.abs(Math.atan2(Math.sin(dh), Math.cos(dh))) / (2 * k * step) > 1 / 80) corners--; }

  // the land follows the track's height (inverse-distance weighted from the centreline) plus gentle rolls
  const hs = dense.filter((_, i) => i % 3 === 0);
  const flat = rise === 0;
  const landHeight = (x, z) => {
    if (flat) return 0;
    let sw = 0, sh = 0;
    for (const p of hs) { const d2 = (p[0] - x) ** 2 + (p[1] - z) ** 2, w = 1 / (d2 + 400) ** 1.5; sw += w; sh += w * p[2]; }
    return sh / sw;
  };

  const spawnList = o.spawns ?? [];
  return {
    id: o.id, name: o.name, blurb: o.blurb, accent: o.accent ?? '#e03a3e',
    surfaceName: 'Asphalt',
    surfaceNote: rise ? `${rise} m elevation` : 'flat',
    length: Math.round(length),
    stat: { value: String(o.corners ?? corners), label: 'corners' },
    bankDeg: 0, humps: [],
    cardPoints: dense.map(([x, z]) => [x, z]),
    size: SIZE,
    trackWidth: WIDTH,
    trackPoints: ctrl.map(([x, z, y = 0, bank = 0]) => [x, z, y, bank, WIDTH]),
    kerbs: 'corners', kerbCurvature: 1 / kerbRadius,
    kerbStrips: true,
    runoff: o.runoff ?? 2,
    blend: o.blend ?? 20,
    outerWall: barrier.offset, innerWall: barrier.offset,
    botMargin: o.botMargin ?? 1.0,
    dist(world, sample) { return sample.i; },
    sampleAt(world, s) { const n = world.trackLength; return world.track[((Math.round(s) % n) + n) % n]; },

    terrain(x, z) { return landHeight(x, z) + fbm(x * 0.006, z * 0.006, 3) * 2.5; },
    paint() { return SURF.Grass; },
    gravel: o.gravel === false ? undefined : (s, lat, d, hw) => Math.abs(s.curv) > 1 / 45 && Math.sign(lat) === -Math.sign(s.curv) && d > hw + 3 && d < hw + barrier.offset - 0.5,
    sky: { top: 0x4a86d0, bottom: 0xd8e6f2, fog: 0xd9e3ea, fogNear: 300, fogFar: 1500 },

    walls(world) {
      const T = world.track, n = T.length, off = WIDTH / 2 + barrier.offset, near = WIDTH / 2 + Math.min(4, barrier.offset - 0.3);
      for (const side of [1, -1]) {
        let run = [];
        const flush = () => { if (run.length > 1) world.addWall(run, { height: barrier.height ?? 0.9, thickness: barrier.style === 'concrete' ? 0.5 : 0.8, style: barrier.style, fence: !!barrier.fence }); run = []; };
        for (let i = 0; i <= n; i += 2) {
          const s = T[i % n], inside = Math.sign(s.curv) === side && Math.abs(s.curv) > 1 / (off + 6);
          const x = s.x + s.rx * off * side, z = s.z + s.rz * off * side;
          let clear = !inside;
          for (let j = 0; clear && j < n; j += 3) if (Math.hypot(T[j].x - x, T[j].z - z) < near) clear = false;
          if (clear) run.push([x, z]); else flush();
        }
        flush();
      }
    },

    spawns(world) {
      const n = world.trackLength;
      const on = (i) => { const t = world.track[((Math.round(i) % n) + n) % n]; return { x: t.x, z: t.z, yaw: Math.atan2(t.tx, t.tz) }; };
      return Object.fromEntries([['Start line', on(-20)], ...spawnList.map(([name, f]) => [name, on(n * f)])]);
    },
  };
}

// Kestrel Park: an original 1 km mini GP, flat. Clockwise from the line: the start straight, a fast right-left into a
// tightening right, a chicane, the back straight, a hairpin, esses and the final corner.
export const KESTREL = makeCircuit({
  id: 'gp', name: 'Kestrel Park', accent: '#e03a3e',
  blurb: 'A 1 km mini grand-prix circuit on tarmac: kerbs, a chicane, a hairpin, esses and gravel traps.',
  width: 11, corners: 9,
  ctrl: [[20, 100], [80, 100], [130, 98], [160, 85], [172, 60], [165, 35], [145, 20], [120, 15], [100, 0],
    [95, -25], [110, -50], [115, -80], [95, -105], [60, -115], [0, -115], [-60, -115], [-110, -112], [-150, -100], [-165, -75], [-150, -55],
    [-115, -50], [-90, -35], [-95, -10], [-125, 5], [-155, 25], [-170, 55], [-160, 85], [-135, 98], [-100, 100], [-40, 100]],
  spawns: [['Chicane', 0.27], ['Back straight', 0.45], ['Hairpin', 0.72]],
});

// Ardenne Ring (after Spa): the line is on the downhill run from the hairpin; down into the dip, up the steep left-right
// climb, the long uphill straight, a chicane at the top, down through a hairpin and a long double-left into the
// lowest corner, then the long flat-out arc back up to the final chicane and the hairpin.
export const ARDENNE = makeCircuit({
  id: 'ardenne', name: 'Ardenne Ring', accent: '#2e8b57', scale: 1.5, yScale: 1.3,
  blurb: 'After Spa: a fast 1.9 km sweep through the hills, with the steep dip-and-climb and a long uphill straight.',
  width: 12, kerbRadius: 60,
  ctrl: [[52, -40, 15.5], [55, -5, 10], [58, 30, 5], [62, 52, 2], [72, 68, 2.5], [68, 92, 7], [78, 116, 12], [102, 170, 18], [130, 230, 23],
    [152, 280, 26], [168, 308, 27], [186, 316, 26.5], [196, 338, 25], [195, 370, 21], [180, 394, 17], [155, 396, 14.5], [122, 382, 11.5],
    [96, 352, 8.5], [88, 318, 6.5], [70, 290, 5], [58, 266, 4], [38, 250, 3], [14, 254, 3], [-15, 236, 4.5], [-35, 200, 7], [-46, 150, 10],
    [-46, 100, 13], [-40, 60, 15.5], [-34, 40, 16.5], [-20, 33, 17], [-14, 20, 17.5], [-4, 12, 18], [0, -20, 19.5], [0, -60, 21],
    [6, -98, 22], [24, -118, 22], [44, -108, 21], [50, -75, 18.5]],
  spawns: [['The dip', 0.05], ['Top chicane', 0.2], ['Lowest corner', 0.43], ['Final chicane', 0.72]],
});

// Port Royale (after Monaco): narrow, between concrete walls with a catch fence. Along the harbour front to the first
// corner, up the hill to the casino square, down to the tight hairpin, along the sea front, through the chicane and
// round the harbour back to the line.
export const PORT_ROYALE = makeCircuit({
  id: 'port', name: 'Port Royale', accent: '#c9a227',
  blurb: 'After Monaco: a narrow street circuit between walls, up to the casino, down to a tight hairpin and round the harbour.',
  width: 9, kerbRadius: 40, gravel: false, runoff: 0.5, botMargin: 1.3,
  barrier: { offset: 1.5, style: 'concrete', height: 1.1, fence: true },
  ctrl: [[30, 0, 2], [60, 0, 2], [82, -8, 3], [90, -30, 6], [96, -80, 13], [110, -128, 19], [126, -150, 21.5], [150, -156, 22],
    [172, -146, 22], [180, -124, 21], [180, -100, 18], [188, -82, 15.5], [206, -76, 13], [226, -72, 11], [237, -57, 10], [226, -42, 9],
    [208, -32, 7.5], [212, -8, 5], [236, 4, 3.5], [290, 10, 2.5], [330, 24, 2], [356, 50, 2], [364, 70, 2], [357, 85, 2], [361, 101, 2],
    [345, 120, 2], [300, 130, 2], [262, 124, 2], [246, 134, 2], [226, 127, 2], [206, 134, 2], [150, 134, 2], [112, 138, 2], [70, 128, 2],
    [36, 110, 2], [18, 78, 2], [2, 46, 2], [-8, 22, 2], [-3, 7, 2], [12, 0, 2]],
  spawns: [['Casino', 0.18], ['Hairpin', 0.28], ['Chicane', 0.48], ['Harbour', 0.68]],
});

// Corkscrew Hills (after Laguna Seca): the front straight into a long left hairpin, a climb through two corners and up a
// long straight to the crest, then the Corkscrew (a blind left-right that drops away) and a long sweeping downhill bend
// to the last hairpin onto the straight.
export const CORKSCREW = makeCircuit({
  id: 'corkscrew', name: 'Corkscrew Hills', accent: '#7b4bb3',
  blurb: 'After Laguna Seca: a long climb to the crest, then a blind left-right that drops away like a corkscrew.',
  width: 11, kerbRadius: 60,
  ctrl: [[120, 0, 8], [60, 0, 7.5], [0, 0, 7], [-30, -5, 6.5], [-50, -25, 6], [-45, -50, 6], [-20, -60, 6.5], [20, -65, 8.5],
    [50, -80, 11], [60, -110, 14], [55, -140, 17], [40, -168, 19.5], [35, -200, 23.5], [40, -250, 29.5], [55, -280, 33.5], [85, -292, 36.5],
    [118, -296, 40], [140, -300, 42], [158, -294, 41.5], [165, -278, 39.5], [159, -258, 35.5], [169, -238, 31.5], [186, -214, 27], [202, -188, 22],
    [215, -150, 16], [215, -110, 12.5], [225, -75, 10], [245, -40, 8.5], [245, -10, 8], [225, 5, 8], [190, 2, 8]],
  spawns: [['Turn 2 hairpin', 0.08], ['The climb', 0.3], ['Corkscrew', 0.52], ['Downhill sweep', 0.65]],
});
