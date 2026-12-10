// Test Circuit: a proving ground with one thing to try on every leg, half tarmac, half dirt.
//
// Drawn as a polygon with rounded corners ([along, across, corner radius, banking]), so straights are straight and every
// bend is a true arc. Banked bends are raised so the inside edge stays at ground level. FEATURES are shaped into the
// ground itself (physics and picture alike); positions are layout coordinates, matched to the nearest point of the lap.
import { SURF } from './Surfaces.js';
import { fbm, valueNoise } from './noise.js';
import { smoothstep } from '../physics/math.js';
import { makeCircuit } from './roadcourses.js';

const WIDTH = 13, HW = WIDTH / 2, STEP = 6, WALL = 8, BANK_WALL = 3;
const D2R = Math.PI / 180;

// clockwise, starting on the main straight. Banking in degrees, always leaning into the bend
const CORNERS = [
  [330, 0, 55, 20], [330, 110, 55, 20],          // the bowl: a 180 on tarmac
  [85, 110, 40, 10], [85, 190, 40, 10],          // the berm: a 180 the other way, tarmac turning to dirt
  [345, 190, 50, 14], [345, 290, 50, 14],        // the dirt bowl
  [-150, 290, 45, 10],                           // end of the long dirt leg
  [-150, 205, 55, 0], [-95, 150, 55, 0],         // esses, back on tarmac
  [-95, 0, 48, 8],                               // onto the main straight
];
const START = [60, 0];

// where the surface changes (layout coordinates): dirt from the middle of the berm to just before the esses
const DIRT = { from: [45, 150], to: [-150, 236] };

const cosUp = (u, l) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u / l)));
/** smooth tabletop: a rounded ramp up, a flat top, a longer rounded ramp down */
const tabletop = (h, up, top, down) => ({ len: up + top + down, jump: true, marks: [up], h: (u) => h * (u < up + top ? cosUp(u, up) : 1 - cosUp(u - up - top, down)) });
/** one smooth crest, no lip */
const crest = (h, len) => ({ len, jump: true, marks: [len / 2], h: (u) => h * Math.sin(Math.PI * u / len) ** 2 });
/** a curved kicker with a lip, a gap, then a long landing ramp with an easy lead-in for anyone who falls short */
const kicker = (h, len, gap, landH, lead, land) => ({
  len: len + gap + lead + land, jump: true, marks: [len - 1, len + gap + lead],
  h: (u) => (u <= len ? h * (u / len) ** 1.6 : u < len + gap ? 0 : u < len + gap + lead ? landH * cosUp(u - len - gap, lead) : landH * (1 - (u - len - gap - lead) / land) ** 1.25),
});
/** a row of rounded rollers */
const whoops = (h, wave, count) => ({ len: wave * count, wave, h: (u) => h * (0.5 - 0.5 * Math.cos(2 * Math.PI * u / wave)) });
/** rough ground: bumps that differ left to right, eased in and out */
const rough = (h, len, size, seed) => ({
  len, rough: true,
  h: (u, lat) => h * smoothstep(0, 8, u) * smoothstep(len, len - 8, u) * (valueNoise(u / size + seed, lat / size + seed) + 0.5 * valueNoise(u / size * 1.9 + seed + 9, lat / size * 1.9)),
});

// name (for the trackside board and the reset menu), where it starts, its shape
const FEATURES = [
  { name: 'Tabletop', at: [262, 110], ...tabletop(1.3, 15, 10, 22) },
  { name: 'Crest', at: [185, 110], ...crest(0.8, 26) },
  { name: 'Whoops', at: [138, 190], ...whoops(0.42, 10, 8) },
  { name: 'Big jump', at: [235, 290], ...kicker(1.7, 14, 9, 1.3, 8, 28) },
  { name: 'Ruts', at: [130, 290], ...rough(0.16, 90, 3.2, 3) },
  { name: 'Double', at: [5, 290], ...crest(0.9, 22) },
  { at: [-21, 290], ...crest(0.9, 22) },
  { name: 'Broken tarmac', at: [-95, 121], ...rough(0.13, 70, 2.8, 21) },
];
const BOARDS = [['Banked 20°', [265, 0]], ['Banked 14° dirt', [285, 190]], ['Esses', [-150, 240]], ['Smooth straight', [-20, 0]]];

// ---------------------------------------------------------------- the centreline
/** [along, across, banking] every few metres, banking signed (+ = right side lower) and eased in and out of each bend */
function centreline() {
  const N = CORNERS.length, line = [];
  const arcs = CORNERS.map(([px, py, r, bank], i) => {
    const a = CORNERS[(i - 1 + N) % N], b = CORNERS[(i + 1) % N];
    let ix = px - a[0], iy = py - a[1], ox = b[0] - px, oy = b[1] - py;
    const il = Math.hypot(ix, iy), ol = Math.hypot(ox, oy); ix /= il; iy /= il; ox /= ol; oy /= ol;
    const turn = Math.atan2(ix * oy - iy * ox, ix * ox + iy * oy), side = Math.sign(turn), t = r * Math.tan(Math.abs(turn) / 2);
    return { x: px - ix * t, y: py - iy * t, ex: px + ox * t, ey: py + oy * t, head: Math.atan2(iy, ix), turn, side, r, bank: bank * side };
  });
  const straight = (x0, y0, x1, y1) => { const l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(l / STEP)); if (l > 0.5) for (let k = 0; k < n; k++) line.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, 0]); };
  let [x, y] = START;
  for (const c of arcs) {
    straight(x, y, c.x, c.y);
    const n = Math.max(3, Math.round(c.r * Math.abs(c.turn) / STEP)), cx = c.x - Math.sin(c.head) * c.r * c.side, cy = c.y + Math.cos(c.head) * c.r * c.side;
    for (let k = 0; k < n; k++) { const h = c.head + c.turn * k / n; line.push([cx + Math.sin(h) * c.r * c.side, cy - Math.cos(h) * c.r * c.side, c.bank]); }
    x = c.ex; y = c.ey;
  }
  straight(x, y, ...START);
  // ease the banking over about 35 m
  for (let pass = 0; pass < 3; pass++) { const b = line.map((p) => p[2]), M = line.length; line.forEach((p, i) => { p[2] = (b[(i - 2 + M) % M] + b[(i - 1 + M) % M] + b[i] + b[(i + 1) % M] + b[(i + 2) % M]) / 5; }); }
  return line;
}

// layout (along, across) -> world (z, -x), so the long side runs across the circuit card; centred as makeCircuit does
const LINE = centreline();
const mid = (k) => (Math.min(...LINE.map((p) => p[k])) + Math.max(...LINE.map((p) => p[k]))) / 2, MA = mid(0), MB = mid(1);
const toWorld = ([a, b]) => [-(b - MB), a - MA];
const lineIndex = (at) => LINE.reduce((best, p, i) => (Math.hypot(p[0] - at[0], p[1] - at[1]) < Math.hypot(LINE[best][0] - at[0], LINE[best][1] - at[1]) ? i : best), 0);

const base = makeCircuit({
  id: 'test', name: 'Test Circuit', accent: '#2f9fd0', width: WIDTH, corners: 8, botMargin: 1.2,
  blurb: 'A proving ground, half tarmac, half dirt: banked bowls, smooth and big jumps, whoops, ruts and broken tarmac.',
  barrier: { offset: WALL, style: 'tyrewall', height: 0.9 },
  ctrl: LINE.map((p) => [...toWorld(p), Math.sin(Math.abs(p[2]) * D2R) * HW, p[2]]),
});

export const TEST_CIRCUIT = {
  ...base,
  surfaceName: 'Mixed', surfaceNote: '5 jumps', surfaceAwareBots: true,
  stat: { value: '20°', label: 'banking' },
  mixedRoad: true,
  signedBank: true, bankReach: [1, 2],
  cardDirt: LINE.slice(lineIndex(DIRT.from), lineIndex(DIRT.to) + 1).map(toWorld),

  /** mark each track sample: dirt or tarmac, which feature it is on and how far into it */
  prepare(world) {
    const T = world.track, near = (at) => world.nearestSample(...toWorld(at));
    const d0 = near(DIRT.from), d1 = near(DIRT.to);
    this.features = FEATURES.map((f) => ({ ...f, start: near(f.at) }));
    this.boards = [...this.features.filter((f) => f.name).map((f) => [f.name, f.start - 14]), ...BOARDS.map(([n, at]) => [n, near(at)])];
    for (const s of T) {
      s.dirt = s.i >= d0 && s.i < d1;
      s.sinceDirt = s.dirt ? 0 : Math.min((s.i - d1 + T.length) % T.length, (d0 - s.i + T.length) % T.length);   // metres of tarmac from the nearest dirt
      s.feature = this.features.find((f) => s.i >= f.start - 2 && s.i <= f.start + f.len + 2) ?? null;
      if (s.dirt || s.feature || s.sinceDirt < 3) s.kerb = false;
      if (this.features.some((f) => f.jump && s.i > f.start - 25 && s.i < f.start + f.len + 12)) s.jump = true;
    }
  },

  terrain(x, z) { return fbm(x * 0.008, z * 0.008, 3) * 1.6; },
  adjust(x, z, A, world, info) {
    if (info.idx < 0) return;
    const s = world.track[info.idx];
    if (s.dirt && info.d <= HW + 0.6) A.surf = SURF.Dirt;
    if (!s.feature || info.d > HW + 6) return;
    const f = s.feature, u = s.i + (x - s.x) * s.tx + (z - s.z) * s.tz - f.start;
    if (u > 0 && u < f.len) A.h += f.h(u, info.lat) * smoothstep(HW + 6, HW + 1.5, info.d);
  },

  /** road colour for the drawn strip (see TrackView._tarmac) */
  roadColor(s, lat) {
    const n = valueNoise(s.x * 0.12 + lat, s.z * 0.12) * 0.5 + valueNoise(s.x * 0.5, s.z * 0.5 + lat) * 0.3;
    const f = s.feature, u = f ? s.i - f.start : 0;
    if (f?.marks?.some((m) => Math.abs(u - m) < 1) && Math.abs(lat) < HW) return Math.floor((lat + HW) / (WIDTH / 6)) % 2 ? [0.85, 0.85, 0.83] : [0.85, 0.3, 0.02];   // painted band along every lip and crest
    if (s.dirt) { const k = 1 + 0.2 * n - 0.16 * Math.exp(-((lat / 3) ** 2)) - (f?.rough ? 0.1 - 0.3 * Math.max(-0.6, Math.min(0.6, f.h(u, lat) / 0.16)) : 0) + (f?.wave ? 0.22 * Math.cos(2 * Math.PI * u / f.wave) * -1 : 0); return [0.5 * k, 0.29 * k, 0.17 * k]; }
    // tarmac: patched where it is broken up, and dusty where cars drag dirt onto it
    const patch = f?.rough ? (valueNoise(s.i * 0.22, lat * 0.35) > 0.1 ? 0.62 : 1.35) : 1, dust = Math.max(0, 1 - s.sinceDirt / 30) * (0.45 + 0.4 * n);
    const k = patch * (1 + 0.12 * n), c = [0.23 * k, 0.23 * k, 0.25 * k], d = Math.max(0, Math.min(1, dust));
    return [c[0] + (0.46 - c[0]) * d, c[1] + (0.28 - c[1]) * d, c[2] + (0.17 - c[2]) * d];
  },

  gravel: undefined,
  /** tyre walls 8 m back, drawn in to the top of the banking on the outside of the bowls */
  walls(world) {
    const T = world.track, n = T.length;
    for (const side of [1, -1]) {
      let run = [];
      const flush = () => { if (run.length > 1) world.addWall(run, { height: 0.9, thickness: 0.8, style: 'tyrewall' }); run = []; };
      for (let i = 0; i <= n; i += 2) {
        const s = T[i % n], outside = Math.max(0, -side * s.bank / (8 * D2R));                  // 1 = the high side of a banked bend
        const off = HW + WALL + (BANK_WALL - WALL) * Math.min(1, outside), x = s.x + s.rx * off * side, z = s.z + s.rz * off * side;
        if (Math.sign(s.curv) === side && Math.abs(s.curv) > 1 / (off + 6)) flush(); else run.push([x, z]);
      }
      flush();
    }
  },

  spawns(world) {
    const n = world.trackLength, on = (i) => { const t = world.track[((Math.round(i) % n) + n) % n]; return { x: t.x, z: t.z, yaw: Math.atan2(t.tx, t.tz) }; };
    return Object.fromEntries([['Start line', on(-20)], ['Bowl', on(world.nearestSample(...toWorld([240, 0])))], ...this.features.filter((f) => f.name).map((f) => [f.name, on(f.start - 45)])]);
  },
};
