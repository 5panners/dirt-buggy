// Tarmac road courses, built from control points by makeCircuit: Kestrel Park (an original mini GP), and two short
// test layouts each loosely based on a real circuit, simplified and scaled down (about 0.3-0.4x), with their elevation:
//   Ardenne Ring     after Spa-Francorchamps: fast and flowing, a dip and a steep climb (Eau Rouge / Raidillon),
//                    a long uphill straight, down through the woods and back up a long flat-out arc
//   Corkscrew Hills  after Laguna Seca: a long climb to the crest, then a blind left-right that drops away steeply
// These are first layouts for testing: the scenery is the shared parkland (trees, lights, grandstand) for now.
import { SURF } from './Surfaces.js';
import { fbm, valueNoise } from './noise.js';
import { smoothstep } from '../physics/math.js';

const cr = (a, b, c, d, t) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);

/** where two barriers cross close to their ends (the corners of a crossroads), cut both off at the point they meet, so neither sticks out */
function trimEnds(runs, reach = 8) {                     // reach: how many points from an end still counts as its stub
  const cuts = [];
  runs.forEach((A, a) => runs.forEach((B, b) => {
    if (b < a) return;
    for (let i = 0; i < A.length - 1; i++) for (let j = b === a ? i + 2 : 0; j < B.length - 1; j++) {   // (a barrier can also cross itself, end over end)
      const [ax, az] = A[i], [bx, bz] = B[j], dx = A[i + 1][0] - ax, dz = A[i + 1][1] - az, ex = B[j + 1][0] - bx, ez = B[j + 1][1] - bz, den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((bx - ax) * ez - (bz - az) * ex) / den, u = ((bx - ax) * dz - (bz - az) * dx) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) { const p = [ax + dx * t, az + dz * t]; cuts.push([A, i, p], [B, j, p]); }
    }
  }));
  const ends = new Map();                                // per run: the innermost cut at each end
  for (const [run, i, p] of cuts) {
    const e = ends.get(run) ?? ends.set(run, {}).get(run);
    if (i < reach && (!e.a || i > e.a[0])) e.a = [i, p];
    else if (i > run.length - 2 - reach && (!e.b || i < e.b[0])) e.b = [i, p];
  }
  for (const [run, { a, b }] of ends) run.splice(0, run.length, ...(a ? [a[1]] : []), ...run.slice(a ? a[0] + 1 : 0, b ? b[0] + 1 : run.length), ...(b ? [b[1]] : []));
}

const cosUp = (u, l) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u / l)));
/** a feature's shape along the road: { len, h(u metres in, lat), jump } (the track editor's humps and jumps) */
export function featureProfile({ type, length = 24, height = 1 }) {
  const L = Math.max(4, length), H = height;
  switch (type) {
    case 'dip': return { len: L, h: (u) => -H * Math.sin(Math.PI * u / L) ** 2 };
    case 'tabletop': { const up = L * 0.3, top = L * 0.25, down = L - up - top; return { len: L, jump: true, h: (u) => H * (u < up + top ? cosUp(u, up) : 1 - cosUp(u - up - top, down)) }; }
    case 'kicker': {
      const kick = L * 0.28, gap = L * 0.16, lead = L * 0.12, land = L - kick - gap - lead, landH = H * 0.78;
      return { len: L, jump: true, h: (u) => (u <= kick ? H * (u / kick) ** 1.6 : u < kick + gap ? 0 : u < kick + gap + lead ? landH * cosUp(u - kick - gap, lead) : landH * (1 - (u - kick - gap - lead) / land) ** 1.25) };
    }
    case 'whoops': { const count = Math.max(2, Math.round(L / 10)), wave = L / count; return { len: L, h: (u) => H * (0.5 - 0.5 * Math.cos(2 * Math.PI * u / wave)) }; }
    case 'rough': return { len: L, h: (u, lat) => H * smoothstep(0, 8, u) * smoothstep(L, L - 8, u) * (valueNoise(u / 3 + 7, lat / 3 + 7) + 0.5 * valueNoise(u / 1.6 + 16, lat / 1.6)) };
    default: return { len: L, jump: H > 0.7, h: (u) => H * Math.sin(Math.PI * u / L) ** 2 };   // hump
  }
}

/**
 * @param {object} o
 *   id, name, blurb, accent   for the cards and the HUD
 *   ctrl          [[x, z, y?, bank?], ...] closed loop, the start line at the first point (put it mid-straight: the grid
 *                 lines up behind it)
 *   width         track width (m)
 *   barrier       { offset, style: 'tyrewall' | 'concrete', height, fence } both sides, left out on the insides of
 *                 corners too tight for it and wherever another part of the track runs close
 *   gravel        true: gravel traps on the outside of corners under 45 m radius
 *   spawns        [[name, fraction of the lap], ...] besides the start line
 *   scale, yScale stretch the layout across / up (so it can be drawn small)
 *   jump          [x, z, dx, dz] (layout coordinates): the crossing nearest (x, z) gets a jump for the branch heading along
 *                 (dx, dz): a kicker before the other road and a landing ramp after it. Every other place the track crosses
 *                 itself is a flat crossroads. Kerbs and barriers stop short of the other road at every crossing.
 *   surface       'Asphalt' (default) or 'Dirt': a dirt road has no kerbs, and the bots allow for its grip
 *   jumpShape     { kickLen, kickH, curve, margin, landLen, landH, lead } to change the jump's ramps (m)
 * Also (the track editor's options, src/world/custom.js):
 *   ctrl[i][4]    the track's width at that point (m), else `width`
 *   barriers      { left, right }: a barrier per side ({ style: 'none' | 'tyrewall' | 'concrete', offset, height, fence }), in place of `barrier`
 *   kerbs         'none': no kerbs or painted edge lines anywhere
 *   features      [{ type: 'hump' | 'dip' | 'tabletop' | 'kicker' | 'whoops' | 'rough', at (fraction of the lap), length, height, name }]
 *                 shaped into the ground across the road, eased out a few metres past each edge
 *   hills         how rolling the land is (m, default 2.5)
 *   scenery       { trees (x the usual number), lights (floodlight towers), stand: { type: 'modern' | 'classic' | 'none', at, side, length } }
 */
export function makeCircuit(o) {
  // scaled, then centred on the origin (the world is a square round it, sized to fit with room for scenery)
  const sc = o.scale ?? 1, raw = o.ctrl.map(([x, z, y = 0, b = 0, w]) => [x * sc, z * sc, y * (o.yScale ?? 1), b, w]);
  const xs = raw.map((p) => p[0]), zs = raw.map((p) => p[1]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2, mz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const ctrl = raw.map(([x, z, y, b, w]) => [x - mx, z - mz, y, b, w]);
  const SIZE = Math.ceil((Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + 200) / 20) * 20;
  const { width: WIDTH = 11, barrier = { offset: 8, style: 'tyrewall', height: 0.9 } } = o;
  const SIDES = o.barriers ?? { left: barrier, right: barrier }, sideOf = (side) => (side > 0 ? SIDES.right : SIDES.left) ?? barrier;
  const walled = [SIDES.left, SIDES.right].filter((b) => b && b.style !== 'none'), OFFSET = walled.length ? Math.max(...walled.map((b) => b.offset ?? 8)) : 8;
  const FEATURES = (o.features ?? []).map((f) => ({ ...f, prof: featureProfile(f) }));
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

  // where the loop crosses itself: segment intersections of the dense line (not near each other along the lap)
  const D = dense.length, crossings = [];
  for (let i = 0; i < D; i++) for (let j = i + 20; j < D; j++) {
    if (D - j + i < 20) continue;
    const [ax, az] = dense[i], [bx, bz] = dense[(i + 1) % D], [cx, cz] = dense[j], [dx, dz] = dense[(j + 1) % D];
    const ex = bx - ax, ez = bz - az, fx = dx - cx, fz = dz - cz, den = ex * fz - ez * fx;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((cx - ax) * fz - (cz - az) * fx) / den, u = ((cx - ax) * ez - (cz - az) * ex) / den;
    if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
    const la = Math.hypot(ex, ez), lb = Math.hypot(fx, fz);
    crossings.push({ x: ax + ex * t, z: az + ez * t, a: [ex / la, ez / la], b: [fx / lb, fz / lb], sin: Math.abs(den) / (la * lb), jump: null });
  }
  const HW = WIDTH / 2, clear = (c, m = 4) => (HW + m) / Math.max(0.3, c.sin);   // metres along one road to be m clear of the other
  if (o.jump) {
    const [jx, jz, jdx, jdz] = o.jump, x = jx * sc - mx, z = jz * sc - mz;
    const c = crossings.reduce((b, q) => (!b || Math.hypot(q.x - x, q.z - z) < Math.hypot(b.x - x, b.z - z) ? q : b), null);
    if (c) c.jump = Math.abs(c.a[0] * jdx + c.a[1] * jdz) >= Math.abs(c.b[0] * jdx + c.b[1] * jdz) ? c.a : c.b;
  }
  // the jump's shape: kicker (length, height, curve), gap margin each side of the other road, landing (length, height, lead-in)
  // (tested with the Rascal from 40 to 110 km/h: slow ones drop into the gap and climb the long lead-in, fast ones land
  // on the down slope)
  const J = { kickLen: 14, kickH: 2.0, curve: 1.6, margin: 2.5, landLen: 34, landH: 1.6, lead: 8, ...(o.jumpShape || {}) };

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
    surfaceName: o.surface ?? 'Asphalt',
    roadSurface: o.surface ?? 'Asphalt',
    surfaceAwareBots: (o.surface ?? 'Asphalt') !== 'Asphalt',
    surfaceNote: rise ? `${rise} m elevation` : crossings.length ? `${crossings.length} crossing${crossings.length > 1 ? 's' : ''}` : 'flat',
    crossings,
    // the jump: a kicker ending a few metres before the other road, and a landing ramp starting as far past it
    props() {
      const out = [];
      for (const c of crossings) {
        if (!c.jump) continue;
        const [ux, uz] = c.jump, d = clear(c, J.margin), yaw = Math.atan2(ux, uz), wdt = WIDTH + 3.4;
        out.push({ type: 'kicker', x: c.x - ux * (d + J.kickLen / 2), z: c.z - uz * (d + J.kickLen / 2), yaw, length: J.kickLen, width: wdt, height: J.kickH, curve: J.curve, surface: SURF[o.surface ?? 'Asphalt'] });
        out.push({ type: 'landing', x: c.x + ux * (d + J.landLen / 2), z: c.z + uz * (d + J.landLen / 2), yaw, length: J.landLen, width: wdt, height: J.landH, lead: J.lead, surface: SURF[o.surface ?? 'Asphalt'] });
      }
      return out;
    },
    // no kerbs where the track crosses itself (they'd be painted across the other road), nor over the jump's gap
    prepare(world) {
      if (o.surface === 'Dirt' || o.kerbs === 'none') for (const s of world.track) s.kerb = false;
      const M = world.track.length;
      for (const f of FEATURES) {                                  // bots hold their line up to and over a jump
        if (!f.prof.jump) continue;
        const s0 = Math.round(f.at * M);
        for (let k = -30; k < f.prof.len + 4; k++) world.track[(((s0 + k) % M) + M) % M].jump = true;
      }
      for (const s of world.track) for (const c of crossings) if (Math.hypot(s.x - c.x, s.z - c.z) < clear(c)) s.kerb = false;
      // the run-up, flight and landing of the jump (bots hold their line through it: no passing, no drifting)
      for (const s of world.track) for (const c of crossings) {
        if (!c.jump) continue;
        const along = (s.x - c.x) * c.jump[0] + (s.z - c.z) * c.jump[1], across = (s.x - c.x) * -c.jump[1] + (s.z - c.z) * c.jump[0];
        if (Math.abs(across) < 3 && along > -clear(c, J.margin) - 40 && along < clear(c, J.margin) + J.landLen + 4 && s.tx * c.jump[0] + s.tz * c.jump[1] > 0.9) s.jump = true;
      }
    },
    length: Math.round(length),
    stat: { value: String(o.corners ?? corners), label: 'corners' },
    bankDeg: 0, humps: [],
    cardPoints: dense.map(([x, z]) => [x, z]),
    size: SIZE,
    trackWidth: WIDTH,
    trackPoints: ctrl.map(([x, z, y = 0, bank = 0, w]) => [x, z, y, bank, w ?? WIDTH]),
    kerbStrips: true,
    edgeLines: true,                            // a white line along each edge of the tarmac (where s.kerb allows), no raised kerbs
    runoff: 0,                                  // grass right up to the edge
    blend: o.blend ?? 20,
    outerWall: OFFSET, innerWall: OFFSET,
    scenery: o.scenery, source: o, custom: !!o.custom,
    shaped: FEATURES.length > 0,                // humps and jumps in the ground: the drawn ground sinks under the road so it can't poke through
    botMargin: o.botMargin ?? 1.0,
    dist(world, sample) { return sample.i; },
    sampleAt(world, s) { const n = world.trackLength; return world.track[((Math.round(s) % n) + n) % n]; },

    terrain(x, z) { return landHeight(x, z) + fbm(x * 0.006, z * 0.006, 3) * (o.hills ?? 2.5); },
    adjust: FEATURES.length ? (x, z, A, world, info) => {
      if (info.idx < 0) return;
      const M = world.track.length, s = world.track[info.idx], hw = s.w / 2;
      const side = 1 - smoothstep(hw + 0.5, hw + 5, info.d);
      if (side <= 0) return;
      for (const f of FEATURES) {
        const u = ((info.idx - Math.round(f.at * M)) % M + M) % M;
        if (u < f.prof.len) A.h += f.prof.h(u, info.lat) * side;
      }
    } : undefined,
    paint() { return SURF.Grass; },
    gravel: o.gravel === false ? undefined : (s, lat, d, hw) => Math.abs(s.curv) > 1 / 45 && Math.sign(lat) === -Math.sign(s.curv) && d > hw + 3 && d < hw + (sideOf(Math.sign(lat)).style === 'none' ? OFFSET : sideOf(Math.sign(lat)).offset ?? OFFSET) - 0.5,
    sky: { top: 0x4a86d0, bottom: 0xd8e6f2, fog: 0xd9e3ea, fogNear: 300, fogFar: 1500 },

    walls(world) {
      const T = world.track, n = T.length, runs = [];
      for (const side of [1, -1]) {
        const b = sideOf(side);
        if (!b || b.style === 'none') continue;
        let run = [];
        const flush = () => { if (run.length > 1) runs.push(run); run = []; };
        for (let i = 0; i <= n; i += 2) {
          const s = T[i % n], off = s.w / 2 + (b.offset ?? 8), near = s.w / 2 + Math.min(4, (b.offset ?? 8) - 0.3), inside = Math.sign(s.curv) === side && Math.abs(s.curv) > 1 / (off + 6);
          const x = s.x + s.rx * off * side, z = s.z + s.rz * off * side;
          let clear = !inside;
          for (let j = 0; clear && j < n; j += 3) if (Math.hypot(T[j].x - x, T[j].z - z) < near) clear = false;
          if (clear) run.push([x, z]); else flush();
        }
        flush();
        for (let k = runs.length - 1; k >= 0 && !runs[k].b; k--) runs[k].b = b;     // this side's runs remember their barrier
      }
      trimEnds(runs);
      for (const run of runs) { const b = run.b ?? barrier; world.addWall(run, { height: b.height ?? 0.9, thickness: b.style === 'concrete' ? 0.5 : 0.8, style: b.style, fence: !!b.fence }); }
    },

    spawns(world) {
      const n = world.trackLength;
      const on = (i) => { const t = world.track[((Math.round(i) % n) + n) % n]; return { x: t.x, z: t.z, yaw: Math.atan2(t.tx, t.tz) }; };
      const named = FEATURES.filter((f) => f.name).map((f) => [f.name, f.at - 40 / n]);       // just before each named feature
      return Object.fromEntries([['Start line', on(-20)], ...spawnList.map(([name, f]) => [name, on(n * f)]), ...named.map(([name, f]) => [name, on(n * f)])]);
    },
  };
}

// Kestrel Park: an original 1 km mini GP, flat. Clockwise from the line: the start straight, a fast right-left into a
// tightening right, a chicane, the back straight, a hairpin, esses and the final corner.
export const KESTREL = makeCircuit({
  id: 'gp', name: 'Kestrel Park', accent: '#e03a3e',
  blurb: 'A 1 km mini grand-prix circuit on tarmac: a chicane, a hairpin, esses and gravel traps.',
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
  width: 12,
  ctrl: [[52, -40, 15.5], [55, -5, 10], [58, 30, 5], [62, 52, 2], [72, 68, 2.5], [68, 92, 7], [78, 116, 12], [102, 170, 18], [130, 230, 23],
    [152, 280, 26], [168, 308, 27], [186, 316, 26.5], [196, 338, 25], [195, 370, 21], [180, 394, 17], [155, 396, 14.5], [122, 382, 11.5],
    [96, 352, 8.5], [88, 318, 6.5], [70, 290, 5], [58, 266, 4], [38, 250, 3], [14, 254, 3], [-15, 236, 4.5], [-35, 200, 7], [-46, 150, 10],
    [-46, 100, 13], [-40, 60, 15.5], [-34, 40, 16.5], [-20, 33, 17], [-14, 20, 17.5], [-4, 12, 18], [0, -20, 19.5], [0, -60, 21],
    [6, -98, 22], [24, -118, 22], [44, -108, 21], [50, -75, 18.5]],
  spawns: [['The dip', 0.05], ['Top chicane', 0.2], ['Lowest corner', 0.43], ['Final chicane', 0.72]],
});

// Corkscrew Hills (after Laguna Seca): the front straight into a long left hairpin, a climb through two corners and up a
// long straight to the crest, then the Corkscrew (a blind left-right that drops away) and a long sweeping downhill bend
// to the last hairpin onto the straight.
export const CORKSCREW = makeCircuit({
  id: 'corkscrew', name: 'Corkscrew Hills', accent: '#7b4bb3',
  blurb: 'After Laguna Seca: a long climb to the crest, then a blind left-right that drops away like a corkscrew.',
  width: 11,
  ctrl: [[120, 0, 8], [60, 0, 7.5], [0, 0, 7], [-30, -5, 6.5], [-50, -25, 6], [-45, -50, 6], [-20, -60, 6.5], [20, -65, 8.5],
    [50, -80, 11], [60, -110, 14], [55, -140, 17], [40, -168, 19.5], [35, -200, 23.5], [40, -250, 29.5], [55, -280, 33.5], [85, -292, 36.5],
    [118, -296, 40], [140, -300, 42], [158, -294, 41.5], [165, -278, 39.5], [159, -258, 35.5], [169, -238, 31.5], [186, -214, 27], [202, -188, 22],
    [215, -150, 16], [215, -110, 12.5], [225, -75, 10], [245, -40, 8.5], [245, -10, 8], [225, 5, 8], [190, 2, 8]],
  spawns: [['Turn 2 hairpin', 0.08], ['The climb', 0.3], ['Corkscrew', 0.52], ['Downhill sweep', 0.65]],
});

// Pretzel Park: a 1 km pretzel of three loops on dirt that crosses itself twice, both times at right angles on long
// diagonal straights. Going one way through the left-hand crossroads it is flat (watch for traffic); through the
// right-hand one, the diagonal out of the middle loop kicks up over the cross road and lands on a ramp beyond it.
// The line is on the left loop's long side, heading up it.
export const PRETZEL = makeCircuit({
  id: 'pretzel', name: 'Pretzel Park', accent: '#e0892a', scale: 0.9, surface: 'Dirt',
  blurb: 'A 1 km dirt pretzel that crosses itself twice: a flat crossroads where you meet the traffic, and a jump clean over it.',
  width: 11,
  ctrl: [[-185, 10], [-182, 45], [-160, 62], [-130, 60], [-106, 36], [-88, 18], [-70, 0], [-52, -18], [-34, -36],
    [-10, -50], [10, -50], [34, -36], [52, -18], [70, 0], [88, 18], [106, 36], [130, 60], [160, 62], [182, 45], [185, 10],
    [182, -30], [160, -60], [130, -60], [106, -36], [88, -18], [70, 0], [52, 18], [34, 36], [10, 50], [-10, 50], [-34, 36],
    [-52, 18], [-70, 0], [-88, -18], [-106, -36], [-130, -60], [-160, -62], [-182, -45], [-185, -25]],
  jump: [70, 0, 1, 1],
  spawns: [['Crossroads', 0.17], ['Jump', 0.33]],
});
