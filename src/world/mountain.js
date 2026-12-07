// Frostpeak: a dirt circuit round and up a small snowy mountain (a first, testable layout; scenery to come).
//
// The mountain is a smooth dome (52 m high) with rocky noise on top. The track makes one loop round it: it starts on
// the flat at the foot of the south face, climbs the east flank, crosses just below the summit on the north side
// (through a gentle S where the loop pinches in) and drops back down the west flank to the line. The loop's
// distance from the peak follows a limaçon (r = 130 + 80 cos φ) with a little extra wiggle for S-bends: a 42 m
// climb, 9% on average and 25% at the steepest. A barrier runs along the downhill (outer) side.
import { smoothstep } from '../physics/math.js';
import { SURF } from './Surfaces.js';
import { fbm } from './noise.js';

const PEAK = 52, SIGMA = 125;                 // the dome: height PEAK * exp(-(d / SIGMA)^2)
const WIDTH = 12, OUTER_WALL = 2.0;
const dome = (x, z) => PEAK * Math.exp(-(x * x + z * z) / (SIGMA * SIGMA));

/** the loop: distance from the peak at angle φ (φ = 0: the start, due south (+z) on the flat) */
const radius = (f) => 130 + 80 * Math.cos(f) + 8 * Math.sin(3 * f) * Math.sin(f / 2) ** 2;
const at = (f) => { const r = radius(f); return [r * Math.sin(f), r * Math.cos(f)]; };

// centreline points about every 6 m, each at the dome's height (the rocky noise is only off the track)
const points = [];
{
  let acc = 6, [px, pz] = at(0);
  for (let k = 0; k <= 20000; k++) {
    const f = (k / 20000) * 2 * Math.PI, [x, z] = at(f);
    acc += Math.hypot(x - px, z - pz); px = x; pz = z;
    if (acc >= 6 && k < 20000) { points.push([x, z, dome(x, z), 0, WIDTH]); acc = 0; }
  }
}
let LENGTH = 0;
for (let i = 0; i < points.length; i++) { const a = points[i], b = points[(i + 1) % points.length]; LENGTH += Math.hypot(b[0] - a[0], b[1] - a[1]); }
LENGTH = Math.round(LENGTH);
const ys = points.map((p) => p[2]);
const CLIMB = Math.round(Math.max(...ys) - Math.min(...ys));

export default {
  id: 'frostpeak',
  name: 'Frostpeak',
  blurb: `Up and over a snowy mountain: a ${CLIMB} m climb up the east flank, round below the summit, and down the other side.`,
  accent: '#3aa7d8',
  cardGround: 'radial-gradient(ellipse at center, #f4f8fb 0%, #9fb4c6 85%)',
  surfaceName: 'Dirt',
  length: LENGTH,
  climb: CLIMB,
  bankDeg: 0, humps: [],
  grandstand: false,                         // no stadium here
  pines: true, plainColor: 0xdfe6ec,         // conifers, and snow out to the horizon
  size: 520,
  trackWidth: WIDTH,
  kerbs: 'corners', kerbCurvature: 10,       // no kerbs
  runoff: 0,
  blend: 12,
  trackPoints: points,
  outerWall: OUTER_WALL, innerWall: 3,
  dist(world, sample) { return sample.i; },
  sampleAt(world, s) { const M = world.trackLength; return world.track[((Math.round(s) % M) + M) % M]; },

  terrain(x, z) {
    const d = dome(x, z), rock = d / PEAK;    // rougher and rockier towards the top
    return d + fbm(x * 0.012, z * 0.012, 3) * (2 + 6 * rock) + fbm(x * 0.05 + 3, z * 0.05, 2) * (0.3 + 1.5 * rock);
  },
  /** snow everywhere off the track; bare rock where the slope is steep */
  paint(x, z) {
    const e = 1.5, gx = (this.terrain(x + e, z) - this.terrain(x - e, z)) / (2 * e), gz = (this.terrain(x, z + e) - this.terrain(x, z - e)) / (2 * e);
    return Math.hypot(gx, gz) > 0.55 ? SURF.Gravel : SURF.Snow;
  },
  adjust(x, z, A, world, info) {
    if (info.idx < 0) return;
    const s = world.track[info.idx], hw = s.w / 2;
    if (info.d <= hw + 1) A.surf = SURF.Dirt;                       // a packed-dirt track with a snowy verge
    else if (info.lat > 0 && info.d <= hw + OUTER_WALL + 0.5) A.surf = SURF.Snow;
    // a shallow ditch along the uphill side keeps the cut bank off the racing line
    if (info.lat < 0 && info.d > hw + 1) A.h -= 0.3 * smoothstep(hw + 1, hw + 3, info.d) * (1 - smoothstep(hw + 4, hw + 7, info.d));
  },
  sky: { top: 0x4a86d0, bottom: 0xd8e6f2, fog: 0xdfe8f0, fogNear: 300, fogFar: 1500 },

  walls(world) {
    // a barrier along the outside (downhill side) only; the inside is the mountain
    const T = world.track, M = T.length, run = [];
    for (let i = 0; i <= M; i += 2) { const s = T[i % M], d = s.w / 2 + OUTER_WALL; run.push([s.x + s.rx * d, s.z + s.rz * d]); }
    world.addWall(run, { height: 1.0, thickness: 0.5, style: 'concrete', fence: false });
  },

  spawns(world) {
    const M = world.trackLength;
    const on = (i, lat = 0) => { const t = world.track[((Math.round(i) % M) + M) % M]; return { x: t.x + t.rx * lat, z: t.z + t.rz * lat, yaw: Math.atan2(t.tx, t.tz) }; };
    return { 'Start line': on(-20), 'The climb': on(M * 0.22), 'Summit': on(M * 0.5), 'The descent': on(M * 0.72) };
  },
};
