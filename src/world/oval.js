// Stadium ovals, run anticlockwise (all left turns), built from a handful of numbers.
//
// A stadium shape: two straights joined by two half-circle bends of radius R (centreline length
// 2 x straight + 2 x pi x R), banked in the bends and flat on the straights, with optional smooth humps on
// the back straight. A concrete wall with a catch fence runs round the outside, a tyre wall round the infield.
// The default export is Red Clay Oval (the original circuit); src/world/circuits.js lists them all.
import { smoothstep } from '../physics/math.js';
import { SURF } from './Surfaces.js';
import { fbm } from './noise.js';

/**
 * @param {object} o
 *   id, name, blurb   names for the circuit cards and the HUD
 *   length, R         centreline length and bend radius (m)
 *   width, bank       track width (m) and banking in the bends (degrees)
 *   surface           SURF name of the racing surface
 *   humps             [{ z, length, height }] on the back straight (x = R); a cos^2 profile, so no lip
 *   size              world size (m, square, centred on the origin)
 *   accent            card colour
 */
export function makeOval(o) {
  const { R, length: LENGTH, width: WIDTH = 16, bank: BANK = 10, surface = 'Dirt', humps = [], outerWall: OUTER_WALL = 2.5, innerWall: INNER_WALL = 3.0 } = o;
  const STRAIGHT = (LENGTH - 2 * Math.PI * R) / 2;
  const H = STRAIGHT / 2;                              // the bends' centres sit at z = +-H
  const SURFACE = SURF[surface];

  /** extra ground height from the humps at (x, z), faded out a little beyond the walls */
  function humpAt(x, z) {
    if (x < R - 30 || x > R + 30) return 0;
    let h = 0;
    for (const hp of humps) {
      const u = (z - hp.z) / hp.length;
      if (Math.abs(u) >= 0.5) continue;
      const lat = Math.abs(x - R), edge = WIDTH / 2 + OUTER_WALL + 2;
      const side = lat < edge ? 1 : Math.max(0, 1 - (lat - edge) / 10);
      h += hp.height * Math.cos(Math.PI * u) ** 2 * side * side * (3 - 2 * side);
    }
    return h;
  }

  /** centreline point at lap distance s (0 = start/finish line, mid main straight at x = -R heading +z) */
  function centre(s) {
    s = ((s % LENGTH) + LENGTH) % LENGTH;
    const arc = Math.PI * R;
    if (s < H) return [-R, s];                                                   // main straight, first half
    s -= H;
    if (s < arc) { const a = Math.PI - s / R; return [R * Math.cos(a), H + R * Math.sin(a)]; }   // bends 1-2
    s -= arc;
    if (s < 2 * H) return [R, H - s];                                            // back straight
    s -= 2 * H;
    if (s < arc) { const a = -s / R; return [R * Math.cos(a), -H + R * Math.sin(a)]; }          // bends 3-4
    s -= arc;
    return [-R, -H + s];                                                         // main straight, second half
  }

  const STEP = 5, points = [];
  for (let s = 0; s < LENGTH; s += STEP) { const [x, z] = centre(s); points.push([x, z, 0, BANK, WIDTH]); }

  return {
    id: o.id,
    name: o.name,
    blurb: o.blurb,
    accent: o.accent ?? '#c1272d',
    surfaceName: surface,
    length: LENGTH,
    R, straight: STRAIGHT, bankDeg: BANK, humps,
    size: o.size ?? 560,
    trackWidth: WIDTH,
    kerbs: 'corners', kerbCurvature: 10,                 // no kerbs anywhere
    runoff: 0,
    blend: 14,
    bankFade: [0.24 / R, 0.84 / R],                      // banked in the bends only, eased in and out
    trackPoints: points,
    outerWall: OUTER_WALL, innerWall: INNER_WALL,
    humpAt, centre,
    dist(world, sample) { return sample.i * LENGTH / world.trackLength; },
    sampleAt(world, s) { return world.track[Math.round((((s % LENGTH) + LENGTH) % LENGTH) * world.trackLength / LENGTH) % world.trackLength]; },

    terrain(x, z) { return fbm(x * 0.01, z * 0.01, 3) * 1.6 + fbm(x * 0.06 + 5, z * 0.06, 2) * 0.15; },
    paint() { return SURF.Grass; },
    adjust(x, z, A, world, info) {
      A.h += humpAt(x, z);
      if (info.idx < 0) return;
      const s = world.track[info.idx], hw = s.w / 2;
      // the racing surface runs right up to the outer wall, and a metre or two into the infield
      if (info.lat > 0 ? info.d <= hw + OUTER_WALL + 1 : info.d <= hw + 1.5) A.surf = SURFACE;
      // the infield sits a little lower than the inside edge so water drains off the racing surface
      if (info.lat < 0 && info.d > hw + INNER_WALL + 1) A.h -= 0.4 * smoothstep(hw + INNER_WALL + 1, hw + INNER_WALL + 8, info.d);
    },
    sky: { top: 0x4a86d0, bottom: 0xd8e6f2, fog: 0xd9e3ea, fogNear: 300, fogFar: 1500 },

    walls(world) {
      const T = world.track, M = T.length;
      for (const [side, off, opts] of [
        [1, OUTER_WALL, { height: 1.2, thickness: 0.5, style: 'concrete', fence: true }],
        [-1, INNER_WALL, { height: 0.9, thickness: 0.8, style: 'tyrewall' }],
      ]) {
        const run = [];
        for (let i = 0; i <= M; i += 2) { const s = T[i % M], d = s.w / 2 + off; run.push([s.x + s.rx * d * side, s.z + s.rz * d * side]); }
        world.addWall(run, opts);
      }
    },

    spawns(world) {
      const on = (s, lat = 0) => { const t = this.sampleAt(world, s); return { x: t.x + t.rx * lat, z: t.z + t.rz * lat, yaw: Math.atan2(t.tx, t.tz) }; };
      return { 'Start line': on(-20, 0), 'Turn 1': on(H - 40, 2), 'Back straight': on(H + Math.PI * R + 20, 0), 'Turn 3': on(3 * H + Math.PI * R - 40, 2) };
    },
  };
}

// Red Clay Oval: 1 km, two 311.5 m straights and 60 m-radius bends banked at 10 degrees, 16 m wide, with a 0.9 m
// hump halfway down the back straight: the buggy goes light from ~90 km/h and properly airborne flat out.
export const RED_CLAY = makeOval({
  id: 'oval', name: 'Red Clay Oval', accent: '#c1272d', size: 560,
  blurb: 'The original: a 1 km stadium oval with banked bends and a hump on the back straight.',
  length: 1000, R: 60, width: 16, bank: 10, surface: 'Dirt', humps: [{ z: 0, length: 24, height: 0.9 }],
});
export default RED_CLAY;
