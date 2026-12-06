// Red Clay Oval: a 1 km dirt oval, run anticlockwise (all left turns).
//
// A stadium shape: two 311.5 m straights joined by 60 m-radius bends (centreline length
// 2 x 311.5 + 2 x pi x 60 = 1000 m), 16 m wide, the bends banked at 10 degrees and the straights
// flat, with a smooth hump halfway down the back straight. A concrete wall with a catch fence runs round
// the outside, a tyre wall round the infield.
import { smoothstep } from '../physics/math.js';
import { SURF } from './Surfaces.js';
import { fbm } from './noise.js';

export const R = 60;                                   // bend radius (centreline)
export const LENGTH = 1000;
export const STRAIGHT = (LENGTH - 2 * Math.PI * R) / 2;  // 311.5 m
const H = STRAIGHT / 2;                                // the bends' centres sit at z = +-H
const WIDTH = 16, BANK = 10;
const OUTER_WALL = 2.5, INNER_WALL = 3.0;             // metres beyond the track edge
// a smooth hump halfway down the back straight (centred on x = R, z = 0): a cos^2 profile, so there is no lip,
// just a crest sharp enough that the buggy goes light from ~90 km/h and properly airborne flat out
export const HUMP = { z: 0, length: 24, height: 0.9 };
/** extra ground height from the hump at (x, z), faded out a little beyond the walls */
export function humpAt(x, z) {
  const u = (z - HUMP.z) / HUMP.length;
  if (Math.abs(u) >= 0.5 || x < R - 30 || x > R + 30) return 0;
  const lat = Math.abs(x - R), edge = WIDTH / 2 + OUTER_WALL + 2;
  const side = lat < edge ? 1 : Math.max(0, 1 - (lat - edge) / 10);
  return HUMP.height * Math.cos(Math.PI * u) ** 2 * side * side * (3 - 2 * side);
}

/** centreline point at lap distance s (0 = start/finish line, mid main straight at x = -R heading +z) */
export function centre(s) {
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

const STEP = 5;
const points = [];
for (let s = 0; s < LENGTH; s += STEP) { const [x, z] = centre(s); points.push([x, z, 0, BANK, WIDTH]); }

export default {
  id: 'oval',
  name: 'Red Clay Oval',
  length: LENGTH,
  size: 560,
  trackWidth: WIDTH,
  kerbs: 'corners', kerbCurvature: 10,                 // no kerbs anywhere
  runoff: 0,
  blend: 14,
  bankFade: [0.004, 0.014],                            // banked in the bends only, eased in and out
  trackPoints: points,
  outerWall: OUTER_WALL, innerWall: INNER_WALL,
  dist(world, sample) { return sample.i * LENGTH / world.trackLength; },
  sampleAt(world, s) { return world.track[Math.round((((s % LENGTH) + LENGTH) % LENGTH) * world.trackLength / LENGTH) % world.trackLength]; },

  terrain(x, z) { return fbm(x * 0.01, z * 0.01, 3) * 1.6 + fbm(x * 0.06 + 5, z * 0.06, 2) * 0.15; },
  paint() { return SURF.Grass; },
  adjust(x, z, A, world, info) {
    A.h += humpAt(x, z);
    if (info.idx < 0) return;
    const s = world.track[info.idx], hw = s.w / 2;
    // the clay runs right up to the outer wall, and a metre or two into the infield
    if (info.lat > 0 ? info.d <= hw + OUTER_WALL + 1 : info.d <= hw + 1.5) A.surf = SURF.Dirt;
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
