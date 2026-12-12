// Tracks made in the track editor (src/ui/TrackEditor.js): each is a plain JSON spec, kept in the browser, and built
// into a circuit by makeCircuit like the road courses. The built-in circuits can be opened in the editor too: they are
// turned into a spec (the road courses exactly, the oval and the Test Circuit as control points traced off their line),
// and saving makes a new track, the original left as it is.
//
// spec = {
//   v: 1, id, name, blurb, accent,
//   points: [[x, z, elevation, banking°, width?], ...]  a closed loop, the start line at the first point, run in this order
//   width, surface: 'Asphalt' | 'Dirt' | ..., kerbs: 'painted' | 'none', gravel: bool,
//   barriers: { left: { style: 'none' | 'tyrewall' | 'concrete', offset, height, fence }, right: { ... } },
//   features: [{ type, at, length, height, name }]   humps, dips, tabletops, kickers, whoops, rough ground
//   jump: null | [x, z, dx, dz]                        where the track crosses itself: the branch heading (dx, dz) jumps it
//   hills, scenery: { trees, lights, stand: { type, at, side, length } }
// }
import { makeCircuit } from './roadcourses.js';

const KEY = 'dirtBuggy.tracks';
export const SURFACE_CHOICES = ['Asphalt', 'Concrete', 'Dirt', 'Gravel', 'Sand', 'Snow', 'Ice'];
export const FEATURE_TYPES = { hump: 'Hump', dip: 'Dip', tabletop: 'Tabletop', kicker: 'Kicker jump', whoops: 'Whoops', rough: 'Rough ground' };
export const BARRIER_STYLES = { none: 'None', tyrewall: 'Tyre wall', concrete: 'Concrete wall' };
export const STAND_TYPES = { modern: 'Grandstand (roofed)', classic: 'Open terrace', none: 'None' };

/** the saved custom tracks (specs) */
export function loadSpecs() {
  try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter((s) => s && Array.isArray(s.points) && s.points.length >= 3) : []; } catch { return []; }
}
function storeSpecs(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; } }
export function saveSpec(spec) {
  const list = loadSpecs(), i = list.findIndex((s) => s.id === spec.id), clean = normalise(structuredClone(spec));
  if (i >= 0) list[i] = clean; else list.push(clean);
  return storeSpecs(list);
}
export function deleteSpec(id) { return storeSpecs(loadSpecs().filter((s) => s.id !== id)); }
export const newId = () => `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

const round = (v, k = 100) => Math.round(v * k) / k;
const defaultBarrier = (style = 'tyrewall', offset = 8) => ({ style, offset, height: style === 'concrete' ? 1.1 : 0.9, fence: style === 'concrete' });

/** fill in anything missing (older or hand-written specs), and tidy the numbers */
export function normalise(s) {
  s.v = 1;
  s.id ||= newId();
  s.name = String(s.name || 'New track').slice(0, 40);
  s.blurb = String(s.blurb ?? '').slice(0, 160);
  s.accent ||= '#2f9fd0';
  s.width = Math.min(30, Math.max(5, +s.width || 11));
  s.surface = SURFACE_CHOICES.includes(s.surface) ? s.surface : 'Asphalt';
  s.kerbs = s.kerbs === 'none' ? 'none' : 'painted';
  s.gravel = s.gravel !== false;
  s.points = s.points.map(([x, z, y = 0, b = 0, w]) => { const p = [round(x), round(z), round(y), round(b, 10)]; if (w != null && w !== '' && isFinite(w)) p.push(round(w, 10)); return p; });
  s.barriers ||= {};
  for (const k of ['left', 'right']) s.barriers[k] = { ...defaultBarrier(), ...(s.barriers[k] || {}) };
  s.features = (s.features || []).filter((f) => FEATURE_TYPES[f.type]).map((f) => ({ type: f.type, at: ((+f.at || 0) % 1 + 1) % 1, length: Math.max(4, +f.length || 24), height: +f.height || 1, name: String(f.name || '').slice(0, 24) }));
  s.jump = Array.isArray(s.jump) && s.jump.length === 4 ? s.jump.map(Number) : null;
  s.hills = Math.max(0, Math.min(20, s.hills ?? 2.5));
  s.scenery = { trees: 1, lights: 8, ...(s.scenery || {}) };
  s.scenery.stand = { type: 'classic', at: 0, side: 'auto', length: 120, ...(s.scenery.stand || {}) };
  return s;
}

/** a spec as a circuit the game can drive */
export function buildTrack(spec) {
  const s = normalise(structuredClone(spec));
  const ft = s.features.map((f, i) => ({ ...f, name: f.name || `${FEATURE_TYPES[f.type]} ${s.features.slice(0, i + 1).filter((g) => g.type === f.type).length}` }));
  return makeCircuit({
    id: s.id, name: s.name, accent: s.accent, custom: true,
    blurb: s.blurb || 'A track made in the editor.',
    width: s.width, surface: s.surface, ctrl: s.points, kerbs: s.kerbs, gravel: s.gravel,
    barriers: s.barriers, features: ft, jump: s.jump, hills: s.hills, scenery: s.scenery,
  });
}

/** an editable spec from any circuit (a built-in, or a custom one): the editor works on a copy */
export function specFromMap(map) {
  if (map.custom) { const s = loadSpecs().find((t) => t.id === map.id); if (s) return normalise(structuredClone(s)); }
  const base = { id: newId(), name: `${map.name} (custom)`, blurb: map.blurb, accent: map.accent, scenery: { trees: 1, lights: 8, stand: { type: 'classic', at: 0, side: 'auto', length: 120 } } };
  const o = map.source;
  if (o) {                                                // a road course: its own control points
    const sc = o.scale ?? 1, ys = o.yScale ?? 1, b = o.barrier ?? { offset: 8, style: 'tyrewall', height: 0.9 };
    return normalise({
      ...base, width: o.width ?? 11, surface: o.surface ?? 'Asphalt', kerbs: o.kerbs ?? 'painted', gravel: o.gravel !== false,
      points: o.ctrl.map(([x, z, y = 0, bk = 0, w]) => [x * sc, z * sc, y * ys, bk, w]),
      barriers: o.barriers ?? { left: { ...b }, right: { ...b } },
      jump: o.jump ? [o.jump[0] * sc, o.jump[1] * sc, o.jump[2], o.jump[3]] : null,
      features: o.features ?? [], hills: o.hills ?? 2.5,
    });
  }
  if (map.centre) {                                       // a stadium oval: points every ~20 m round its line, banked in the bends
    const L = map.length, n = Math.round(L / 20), R = map.R, H = map.straight / 2, pts = [];
    for (let k = 0; k < n; k++) {
      const s = (k * L) / n, [x, z] = map.centre(s), inBend = Math.abs(z) > H + 2;
      pts.push([x, z, 0, inBend ? map.bankDeg : 0]);
    }
    return normalise({
      ...base, width: map.trackWidth, surface: map.surfaceName, kerbs: 'none', gravel: false, points: pts, hills: 1.6,
      barriers: { right: { style: 'concrete', offset: map.outerWall, height: 1.2, fence: true }, left: { style: 'tyrewall', offset: map.innerWall, height: 0.9, fence: false } },
      features: map.humps.map((h) => ({ type: 'hump', at: (2 * H + Math.PI * R - h.z - h.length / 2) / L, length: h.length, height: h.height, name: 'Hump' })),   // (the back straight runs from z = H down to -H)
      scenery: { trees: 1, lights: 8, stand: { type: map.id === 'oval' ? 'modern' : 'classic', at: 0, side: 'auto', length: 112 } },
    });
  }
  // anything else: trace its line, a point every ~25 m
  const T = map.trackPoints, step = Math.max(1, Math.round(T.length / Math.max(8, Math.min(60, T.length / 4)))), pts = [];
  for (let i = 0; i < T.length; i += step) { const [x, z, y = 0, bk = 0] = T[i]; pts.push([x, z, y, Math.abs(bk)]); }
  return normalise({ ...base, width: map.trackWidth ?? 12, surface: map.roadSurface ?? 'Asphalt', points: pts });
}

// ---------------------------------------------------------------- new tracks
const ring = (n, f) => Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2, i));
export const TEMPLATES = {
  oval: { label: 'Oval', make: () => ({ width: 15, surface: 'Dirt', kerbs: 'none', points: stadium(110, 55, 10), barriers: { right: defaultBarrier('concrete', 3), left: defaultBarrier('tyrewall', 3) }, scenery: { stand: { type: 'modern', at: 0, length: 100 } } }) },
  bean: { label: 'Bean', make: () => ({ width: 12, points: ring(14, (a) => { const r = 110 + 45 * Math.cos(2 * a) - 25 * Math.sin(a); return [Math.cos(a) * r * 0.7, Math.sin(a) * r * 1.4, 0, 0]; }) }) },
  eight: { label: 'Figure 8', make: () => ({ width: 11, surface: 'Dirt', points: ring(20, (a) => [Math.sin(2 * a) * 90, Math.sin(a) * 200, 0, 0]), jump: null }) },
  hills: { label: 'Hill climb', make: () => ({ width: 11, hills: 4, points: ring(16, (a) => { const r = 150 + 40 * Math.sin(3 * a); return [Math.cos(a) * r, Math.sin(a) * r * 1.3, 14 + 12 * Math.sin(a + 0.6) + 4 * Math.sin(3 * a), 0]; }) }) },
};
function stadium(H, R, bank) {
  const pts = [];
  for (let z = 0; z < H; z += 30) pts.push([-R, z, 0, 0]);
  for (let k = 0; k <= 6; k++) { const a = Math.PI - (k * Math.PI) / 6; pts.push([R * Math.cos(a), H + R * Math.sin(a), 0, bank]); }
  for (let z = H - 30; z > -H; z -= 30) pts.push([R, z, 0, 0]);
  for (let k = 0; k <= 6; k++) { const a = -(k * Math.PI) / 6; pts.push([R * Math.cos(a), -H + R * Math.sin(a), 0, bank]); }
  for (let z = -H + 30; z < 0; z += 30) pts.push([-R, z, 0, 0]);
  return pts;
}

/** a random closed track: points round a wobbly loop, never crossing, with some hills, banking in the tighter bends and a jump or two */
export function randomSpec(seed = Math.random()) {
  let t = seed * 1e9 | 0; const rnd = () => ((t = (t * 1664525 + 1013904223) | 0) >>> 0) / 4294967296;
  const n = 9 + (rnd() * 7 | 0), size = 120 + rnd() * 130, stretch = 1 + rnd() * 0.8, pts = [];
  const angles = Array.from({ length: n }, (_, i) => ((i + 0.15 + rnd() * 0.7) / n) * Math.PI * 2);
  const ph = [rnd() * 6, rnd() * 6], hilly = rnd() < 0.6 ? 6 + rnd() * 16 : 0;
  angles.forEach((a, i) => {
    const r = size * (0.55 + rnd() * 0.5) * (i % 2 && rnd() < 0.35 ? 0.6 : 1);
    pts.push([Math.cos(a) * r, Math.sin(a) * r * stretch, hilly ? round(hilly * (0.5 + 0.5 * Math.sin(a + ph[0])) + hilly * 0.3 * Math.sin(2 * a + ph[1]), 10) : 0, 0]);
  });
  const surface = rnd() < 0.5 ? 'Asphalt' : rnd() < 0.8 ? 'Dirt' : 'Gravel', names = ['Ridge', 'Copse', 'Hollow', 'Quarry', 'Heath', 'Lakeside', 'Mill', 'Beacon', 'Fen', 'Moor'];
  const name = `${names[rnd() * names.length | 0]} ${['Park', 'Ring', 'Raceway', 'Circuit', 'Speedway'][rnd() * 5 | 0]}`;
  const feats = [];
  if (rnd() < 0.7) feats.push({ type: surface === 'Asphalt' ? 'hump' : rnd() < 0.5 ? 'tabletop' : 'kicker', at: 0.3 + rnd() * 0.4, length: 26 + rnd() * 16, height: 0.8 + rnd() * 0.8 });
  if (surface !== 'Asphalt' && rnd() < 0.6) feats.push({ type: 'whoops', at: 0.75 + rnd() * 0.1, length: 50, height: 0.35 });
  const accent = `hsl(${rnd() * 360 | 0} 70% 50%)`;
  return normalise({ name, blurb: 'Generated: tweak it to taste.', accent: hslHex(accent), width: 10 + rnd() * 5 | 0, surface, points: pts, features: feats, hills: 1 + rnd() * 4,
    barriers: { left: defaultBarrier(rnd() < 0.5 ? 'tyrewall' : 'concrete', 6 + rnd() * 4 | 0), right: defaultBarrier(rnd() < 0.5 ? 'tyrewall' : 'concrete', 6 + rnd() * 4 | 0) } });
}
function hslHex(css) {
  const [, h, s, l] = css.match(/hsl\((\d+) (\d+)% (\d+)%\)/).map(Number), a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n) => { const k = (n + h / 30) % 12, c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(c * 255).toString(16).padStart(2, '0'); };
  return `#${f(0)}${f(8)}${f(4)}`;
}
export function templateSpec(key) { return normalise({ name: `My ${TEMPLATES[key].label.toLowerCase()}`, ...TEMPLATES[key].make() }); }
