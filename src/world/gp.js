// Kestrel Park: a mini grand-prix circuit (a first, testable layout). An original 1 km tarmac road course with
// red-and-white kerbs through the corners, gravel traps on the outside of the slower ones, grass, and tyre barriers
// set well back. Clockwise from the line: a long start straight, a fast right-left into a tightening right, a
// chicane, the long back straight, a hairpin, esses and a final corner back onto the straight.
import { SURF } from './Surfaces.js';
import { fbm } from './noise.js';

const WIDTH = 11, BARRIER = 8;               // barrier distance beyond the track edge
const CTRL = [[20, 100], [80, 100], [130, 98], [160, 85], [172, 60], [165, 35], [145, 20], [120, 15], [100, 0],
  [95, -25], [110, -50], [115, -80], [95, -105], [60, -115], [0, -115], [-60, -115], [-110, -112], [-150, -100], [-165, -75], [-150, -55],
  [-115, -50], [-90, -35], [-95, -10], [-125, 5], [-155, 25], [-170, 55], [-160, 85], [-135, 98], [-100, 100], [-40, 100]];   // the line is mid start-straight: room for the grid behind it

// the same closed Catmull-Rom the world uses, sampled densely: for the card outline and the lap length
const dense = [];
{
  const N = CTRL.length, cr = (a, b, c, d, t) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  for (let i = 0; i < N; i++) {
    const a = CTRL[(i - 1 + N) % N], b = CTRL[i], c = CTRL[(i + 1) % N], d = CTRL[(i + 2) % N];
    for (let s = 0; s < 8; s++) dense.push([cr(a[0], b[0], c[0], d[0], s / 8), cr(a[1], b[1], c[1], d[1], s / 8)]);
  }
}
let LENGTH = 0;
dense.forEach((p, i) => { const q = dense[(i + 1) % dense.length]; LENGTH += Math.hypot(q[0] - p[0], q[1] - p[1]); });
LENGTH = Math.round(LENGTH);

export default {
  id: 'gp',
  name: 'Kestrel Park',
  blurb: 'A 1 km mini grand-prix circuit on tarmac: kerbs, a chicane, a hairpin, esses and gravel traps.',
  accent: '#e03a3e',
  surfaceName: 'Asphalt',
  length: LENGTH,
  stat: { value: '9', label: 'corners' },
  bankDeg: 0, humps: [],
  cardPoints: dense.map(([x, z]) => [x, z]),
  size: 440,
  trackWidth: WIDTH,
  trackPoints: CTRL.map(([x, z]) => [x, z, 0, 0, WIDTH]),
  kerbs: 'corners', kerbCurvature: 1 / 70,    // kerbs through every corner tighter than 70 m radius
  kerbStrips: true,                           // drawn as red-and-white strips (TrackView)
  runoff: 2,                                  // a strip of tarmac beyond the kerb
  blend: 20,
  outerWall: BARRIER, innerWall: BARRIER,
  botMargin: 1.0,
  dist(world, sample) { return sample.i; },
  sampleAt(world, s) { const M = world.trackLength; return world.track[((Math.round(s) % M) + M) % M]; },

  terrain(x, z) { return fbm(x * 0.006, z * 0.006, 3) * 2.5; },   // gently rolling parkland; the track is held flat
  paint() { return SURF.Grass; },
  /** gravel on the outside of the slower corners, from the run-off out to near the barrier */
  gravel(s, lat, d, hw) { return Math.abs(s.curv) > 1 / 45 && Math.sign(lat) === -Math.sign(s.curv) && d > hw + 3 && d < hw + BARRIER - 0.5; },
  sky: { top: 0x4a86d0, bottom: 0xd8e6f2, fog: 0xd9e3ea, fogNear: 300, fogFar: 1500 },

  walls(world) {
    // tyre barriers both sides, BARRIER m back; left out on the inside of tight corners (where the offset line would
    // fold back on itself) and wherever another part of the track runs close by
    const T = world.track, M = T.length, off = WIDTH / 2 + BARRIER;
    for (const side of [1, -1]) {
      let run = [];
      const flush = () => { if (run.length > 1) world.addWall(run, { height: 0.9, thickness: 0.8, style: 'tyrewall' }); run = []; };
      for (let i = 0; i <= M; i += 2) {
        const s = T[i % M], inside = Math.sign(s.curv) === side && Math.abs(s.curv) > 1 / (off + 8);
        const x = s.x + s.rx * off * side, z = s.z + s.rz * off * side;
        let clear = !inside;
        for (let j = 0; clear && j < M; j += 3) if (Math.hypot(T[j].x - x, T[j].z - z) < WIDTH / 2 + 4) clear = false;
        if (clear) run.push([x, z]); else flush();
      }
      flush();
    }
  },

  spawns(world) {
    const M = world.trackLength;
    const on = (i) => { const t = world.track[((Math.round(i) % M) + M) % M]; return { x: t.x, z: t.z, yaw: Math.atan2(t.tx, t.tz) }; };
    return { 'Start line': on(-20), 'Chicane': on(M * 0.27), 'Back straight': on(M * 0.45), 'Hairpin': on(M * 0.72) };
  },
};
