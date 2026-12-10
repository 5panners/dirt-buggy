import * as THREE from 'three';
import { rng } from '../../src/world/noise.js';

// The source trees for the game's tree pictures (tools/trees/bake.mjs renders them into assets/trees.png; the game draws
// them on crossed planes, src/render/Trees.js). Too heavy to place by the hundred themselves.
//
// Low-poly trees that read as real ones from the track: English parkland and woodland-edge species, each grown from a
// seed. A tree is a branching trunk (tapered tubes) carrying clumps of foliage (lumpy spheres). Three things make it
// look like a tree rather than a lollipop:
//   - the clumps sit on the ends of real limbs, so the crown has gaps, overhangs and an uneven outline
//   - the foliage is lit as one crown: each face's normal leans towards the crown's own outward direction, so the sun
//     lights one side of the whole tree and the other falls into shade, as on a real tree
//   - vertex colour darkens the inside and the underside of the crown (where little light reaches)
// and sprigs (alpha-cut cards of leaves) stand out of each clump, so the outline is ragged like foliage, not smooth.
// Each tree is one geometry with three groups (bark, leaves, sprigs) for treeMaterials(); about 1,600 to 2,500 triangles.

/**
 * The species. The crown is an ellipsoid (width, from `base` of the height to the top) whose surface is covered in
 * foliage clumps; `gaps` is the share of the surface left open, `flat` squashes each clump, `bottom` how flat the
 * underside is. Limbs run from the top of the trunk out to the clumps.
 */
export const TREE_KINDS = {
  // broad, spreading and irregular: a short thick trunk, heavy limbs reaching out, a wide dark crown
  oak: { name: 'Oak', height: [12, 15], width: [1.45, 1.75], base: [0.2, 0.26], girth: 0.55, lean: 0.06, clumps: 34, gaps: 0.26, clump: [2.4, 3.0], lumpy: 0.34, flat: 0.12, bottom: 0.55, limbs: [5, 6], leaf: 0x4a6a2c, bark: 0x4f463e, barkDark: 0.7 },
  // a tall dense dome on a smooth grey trunk
  beech: { name: 'Beech', height: [19, 23], width: [0.8, 0.95], base: [0.12, 0.17], girth: 0.4, lean: 0.03, clumps: 24, gaps: 0.1, clump: [2.5, 3.1], lumpy: 0.28, flat: 0.1, bottom: 0.65, limbs: [4, 5], leaf: 0x56783a, bark: 0x8a8a83, barkDark: 0.85 },
  // tall and oval, the woodland-edge tree of the photos (lime, sycamore, horse chestnut): a high, slightly ragged crown
  lime: { name: 'Lime', height: [18, 23], width: [0.5, 0.62], base: [0.24, 0.32], girth: 0.38, lean: 0.03, clumps: 24, gaps: 0.14, clump: [2.3, 2.9], lumpy: 0.32, flat: 0.08, bottom: 0.7, limbs: [4, 5], leaf: 0x527234, bark: 0x5e574d, barkDark: 0.75 },
  // slender and light: a white trunk with dark scars, a narrow open crown in yellower green
  birch: { name: 'Birch', height: [12, 15], width: [0.36, 0.46], base: [0.3, 0.4], girth: 0.18, lean: 0.08, clumps: 20, gaps: 0.28, clump: [1.3, 1.7], lumpy: 0.36, flat: 0.1, bottom: 0.8, limbs: [4, 6], leaf: 0x7a9a44, bark: 0xe2ded4, barkDark: 0.95, scars: true },
  // Scots pine: a tall bare trunk, orange near the top, under a flat, broken umbrella of dark clusters
  // hawthorn and hazel: the low, wide scrub along a woodland edge and in hedges, foliage to the ground
  bush: { name: 'Hawthorn', height: [3.5, 6], width: [1.1, 1.5], base: [0.04, 0.1], girth: 0.12, lean: 0.1, clumps: 12, gaps: 0.12, clump: [1.3, 1.8], lumpy: 0.36, flat: 0.18, bottom: 0.9, limbs: [3, 4], sprigs: 10, leaf: 0x4f6c2c, bark: 0x4a4038, barkDark: 0.8 },
  pine: { name: 'Scots pine', height: [15, 19], width: [0.5, 0.62], base: [0.62, 0.7], girth: 0.32, lean: 0.07, clumps: 14, gaps: 0.3, clump: [1.9, 2.4], lumpy: 0.3, flat: 0.45, bottom: 0.4, limbs: [5, 7], leaf: 0x3a5230, bark: 0x5c4535, barkTop: 0xa0603a, barkDark: 0.8 },
};

const V3 = THREE.Vector3;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// smooth 3D value noise (for lumpy clumps): the same input always gives the same output, so shared vertices stay joined
function hash3(x, y, z) { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const c = (i, j, k) => hash3(xi + i, yi + j, zi + k);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
}

/** triangles with per-vertex position, normal, colour and uv, gathered into flat arrays */
class Part {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; }
  vert(p, n, c, u, v) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(c.r, c.g, c.b); this.uv.push(u, v); }
  get count() { return this.pos.length / 3; }
}

/** a tapered tube along a path: rings of `sides` vertices, smooth round normals, bark colour darkening towards the ground */
function tube(part, pts, radii, sides, colourAt, rand) {
  const n = pts.length, rings = [];
  let ref = new V3(1, 0, 0);
  for (let i = 0; i < n; i++) {
    const t = new V3().subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    if (Math.abs(ref.dot(t)) > 0.9) ref = new V3(0, 0, 1);
    const a = new V3().crossVectors(t, ref).normalize(), b = new V3().crossVectors(t, a).normalize();
    ref = a.clone();                                     // carry the frame along so the rings don't twist
    const ring = [];
    for (let k = 0; k <= sides; k++) {
      const ang = (k / sides) * Math.PI * 2, nrm = a.clone().multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang));
      const wob = 1 + (k < sides ? (rand() - 0.5) * 0.12 : 0);
      ring.push({ p: pts[i].clone().addScaledVector(nrm, radii[i] * (k === sides ? 1 : wob)), n: nrm, u: k / sides });
    }
    ring[sides].p = ring[0].p.clone();                  // close the seam on the same (wobbled) point
    rings.push({ ring, c: colourAt(i / (n - 1), pts[i].y) });
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const A = rings[i].ring[k], B = rings[i].ring[k + 1], C = rings[i + 1].ring[k], D = rings[i + 1].ring[k + 1];
    const ca = rings[i].c, cb = rings[i + 1].c, v0 = pts[i].y / 2, v1 = pts[i + 1].y / 2;
    part.vert(A.p, A.n, ca, A.u, v0); part.vert(C.p, C.n, cb, C.u, v1); part.vert(B.p, B.n, ca, B.u, v0);
    part.vert(B.p, B.n, ca, B.u, v0); part.vert(C.p, C.n, cb, C.u, v1); part.vert(D.p, D.n, cb, D.u, v1);
  }
}

/** a direction tilted `ang` radians away from `dir`, round it at azimuth `az` */
function tilt(dir, ang, az) {
  const ref = Math.abs(dir.y) < 0.95 ? new V3(0, 1, 0) : new V3(1, 0, 0);
  const a = new V3().crossVectors(dir, ref).normalize(), b = new V3().crossVectors(dir, a).normalize();
  return dir.clone().multiplyScalar(Math.cos(ang)).addScaledVector(a.multiplyScalar(Math.cos(az)).addScaledVector(b, Math.sin(az)), Math.sin(ang)).normalize();
}

const ICO = new THREE.IcosahedronGeometry(1, 1).attributes.position;   // 80 triangles, unindexed: the clump template

/**
 * The geometry of one tree (metres, base at the origin, +y up), deterministic for a kind and seed.
 * userData: { kind, height, radius, triangles }
 */
export function treeGeometry(kind = 'oak', seed = 1) {
  const S = TREE_KINDS[kind] ?? TREE_KINDS.oak, R = rng(seed * 7919 + kind.length * 31), r = (a, b) => lerp(a, b, R()), ri = ([a, b]) => Math.round(r(a, b + 0.999) - 0.5);
  const bark = new Part(), leaves = new Part(), sprigs = new Part();
  const H = r(...S.height), base = H * r(...S.base), W = H * r(...S.width) / 2;
  const rx = W * r(0.88, 1.12), rz = W * r(0.88, 1.12), ry = (H - base) / 2, cc = new V3(r(-0.04, 0.04) * W, base + ry, r(-0.04, 0.04) * W);
  const trunkTop = base + ry * (S.base[0] > 0.5 ? 0.6 : 0.35);           // the trunk carries on into the crown before it divides
  const barkCol = new THREE.Color(S.bark), barkTop = new THREE.Color(S.barkTop ?? S.bark);
  const barkColour = (t, y) => {
    const c = barkCol.clone().lerp(barkTop, smooth(base * 0.5, trunkTop, y)).multiplyScalar(lerp(S.barkDark, 1, smooth(0, 2.5, y)) * (0.92 + R() * 0.16));
    if (S.scars && R() < 0.3) c.multiplyScalar(0.35);                   // the birch's dark bands
    return c;
  };
  /** a limb from a to b: bent a little at its joints, tapering */
  const limb = (a, b, r0, r1, sides, segs = 3, bend = [0.04, 0.1]) => {
    const pts = [], radii = [], d = new V3().subVectors(b, a), side = tilt(d.clone().normalize(), Math.PI / 2, r(0, 6.283));
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, p = a.clone().addScaledVector(d, t).addScaledVector(side, Math.sin(Math.PI * t) * d.length() * r(...bend));
      if (i > 0 && i < segs) p.y += Math.sin(Math.PI * t) * d.length() * 0.05;   // a slight upward arch
      pts.push(p); radii.push(lerp(r0, r1, t));
    }
    tube(bark, pts, radii, sides, barkColour, R);
  };

  // the clumps: spread over the crown's surface (a Fibonacci spiral, jittered), some left out for gaps and bays
  const clumps = [], golden = Math.PI * (3 - Math.sqrt(5)), N = S.clumps, rot = r(0, 6.283);
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N, rad = Math.sqrt(1 - y * y), a = i * golden + rot;
    const dir = new V3(Math.cos(a) * rad, y, Math.sin(a) * rad).add(new V3(r(-0.18, 0.18), r(-0.12, 0.12), r(-0.18, 0.18))).normalize();
    if (R() < S.gaps && dir.y > -0.6) continue;
    const size = r(...S.clump) * lerp(0.85, 1.1, (dir.y + 1) / 2), reach = r(0.62, 0.8);
    const p = new V3(cc.x + dir.x * (rx - size * 0.35) * reach / 0.7, cc.y + dir.y * (ry - size * 0.3) * reach / 0.7, cc.z + dir.z * (rz - size * 0.35) * reach / 0.7);
    p.y = Math.max(p.y, cc.y - ry * S.bottom);                          // a flatter underside
    clumps.push([p, size, dir]);
  }
  clumps.push([cc.clone().add(new V3(0, ry * 0.15, 0)), Math.min(rx, ry) * 0.75, new V3(0, 1, 0)]);   // the middle: no seeing through the whole tree

  // trunk and limbs: up to where it divides, then out to the lower and outer clumps (the ones you can see into)
  const lean = tilt(new V3(0, 1, 0), S.lean, r(0, 6.283)), top = new V3(0, -0.3, 0).addScaledVector(lean, trunkTop + 0.3);
  limb(new V3(0, -0.3, 0), top, S.girth, S.girth * 0.7, 7, 4, [0.01, 0.035]);   // trunks stay fairly straight
  const reached = clumps.slice(0, -1).filter(([p]) => p.y < cc.y + ry * 0.5).sort(() => R() - 0.5).slice(0, ri(S.limbs));
  for (const [p, size] of reached) {
    const end = p.clone().lerp(top, 0.15), mid = top.clone().lerp(end, r(0.45, 0.6)).add(new V3(0, r(0.3, 1.2), 0));
    limb(top, mid, S.girth * 0.5, S.girth * 0.32, 5, 2); limb(mid, end, S.girth * 0.32, S.girth * 0.12, 4, 2);
    if (R() < 0.6) { const twig = end.clone().lerp(clumps[(R() * (clumps.length - 1)) | 0][0], 0.45); limb(mid, twig, S.girth * 0.2, S.girth * 0.07, 4, 2); }
  }

  // foliage: each clump a lumpy sphere, lit as part of the whole crown
  const half = new V3(rx, ry, rz), leafCol = new THREE.Color(S.leaf), sunlit = leafCol.clone().offsetHSL(-0.03, 0.05, 0.1), q = [new V3(), new V3(), new V3()], e = new V3(), f = new V3(), fn = new V3();
  let maxY = 0;
  for (const [c, rad] of clumps) {
    const tint = leafCol.clone().offsetHSL(r(-0.012, 0.012), r(-0.05, 0.05), r(-0.035, 0.035));
    const o = r(0, 100), sx = rad * r(0.9, 1.12), sy = rad * (1 - S.flat) * r(0.88, 1.05), sz = rad * r(0.9, 1.12);
    for (let t = 0; t < ICO.count; t += 3) {
      for (let k = 0; k < 3; k++) {
        const ux = ICO.getX(t + k), uy = ICO.getY(t + k), uz = ICO.getZ(t + k);
        const bump = 1 + S.lumpy * noise3(ux * 1.6 + o, uy * 1.6, uz * 1.6) + 0.12 * noise3(ux * 4.2 + o, uy * 4.2 + 9, uz * 4.2);
        q[k].set(c.x + ux * sx * bump, c.y + uy * sy * bump, c.z + uz * sz * bump);
        if (uy < -0.45) q[k].y = Math.max(q[k].y, c.y - sy * 0.6);       // flatter underneath, as leaves hang
        maxY = Math.max(maxY, q[k].y);
      }
      fn.crossVectors(e.subVectors(q[1], q[0]), f.subVectors(q[2], q[0])).normalize();
      const ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z);   // leaf texture projected along the face's main axis
      for (let k = 0; k < 3; k++) {
        const p = q[k], kx = (p.x - cc.x) / rx, ky = (p.y - cc.y) / ry, kz = (p.z - cc.z) / rz, d = Math.hypot(kx, ky, kz);
        const crownN = new V3(kx / rx, ky / ry, kz / rz).normalize();    // the crown's outward direction here
        const n = fn.clone().multiplyScalar(0.4).addScaledVector(crownN, 0.6).normalize();
        const shade = lerp(0.66, 1, smooth(0.35, 0.95, d)) * lerp(0.84, 1.16, smooth(-0.9, 0.9, ky));
        const col = tint.clone().lerp(sunlit, 0.22 * smooth(0.2, 1, ky)).multiplyScalar(shade);   // tops catch the light, yellower
        const u = ax > ay && ax > az ? [p.z, p.y] : ay > az ? [p.x, p.z] : [p.x, p.y];
        leaves.vert(p, n, col, u[0] / 2.4, u[1] / 2.4);
      }
    }
    // sprigs: leafy cards half out of the clump, on its outward side, each standing edge-on to the crown's surface
    for (let k = 0; k < (S.sprigs ?? 14); k++) {
      const dir = new V3(r(-1, 1), r(-0.6, 1), r(-1, 1)).normalize(), at = new V3(c.x + dir.x * sx, c.y + dir.y * sy, c.z + dir.z * sz);
      const kx = (at.x - cc.x) / rx, ky = (at.y - cc.y) / ry, kz = (at.z - cc.z) / rz, crownN = new V3(kx / rx, ky / ry, kz / rz).normalize();
      if (crownN.dot(dir) < 0.15 || Math.hypot(kx, ky, kz) < 0.7) continue;   // only where it shows against the sky
      const w = rad * r(0.6, 0.9), along = tilt(dir, Math.PI / 2, r(0, 6.283)).multiplyScalar(w), out = dir.clone().multiplyScalar(w * 0.9);
      const base = at.clone().addScaledVector(dir, -w * 0.45), col = tint.clone().lerp(sunlit, 0.22 * smooth(0.2, 1, ky)).multiplyScalar(lerp(0.86, 1.14, smooth(-0.9, 0.9, ky)));
      const P = [base.clone().sub(along), base.clone().add(along), base.clone().add(along).add(out), base.clone().sub(along).add(out)], u0 = (R() * 4 | 0) / 4;
      const UV = [[u0, 0], [u0 + 0.25, 0], [u0 + 0.25, 1], [u0, 1]];
      for (const i of [0, 1, 2, 0, 2, 3]) sprigs.vert(P[i], crownN, col, UV[i][0], UV[i][1]);
    }
  }

  // one geometry: bark, leaves, sprigs
  const g = new THREE.BufferGeometry(), cat = (k, w) => new THREE.Float32BufferAttribute([...bark[k], ...leaves[k], ...sprigs[k]], w);
  g.setAttribute('position', cat('pos', 3)); g.setAttribute('normal', cat('nor', 3)); g.setAttribute('color', cat('col', 3)); g.setAttribute('uv', cat('uv', 2));
  g.addGroup(0, bark.count, 0); g.addGroup(bark.count, leaves.count, 1); g.addGroup(bark.count + leaves.count, sprigs.count, 2);
  g.computeBoundingSphere(); g.computeBoundingBox();
  g.userData = { kind, height: maxY, radius: Math.max(rx, rz), triangles: (bark.count + leaves.count + sprigs.count) / 3 };
  return g;
}

// ------------------------------------------------------------------ materials
function canvasTex(w, h, draw, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
let mats = null;
/** [bark, leaves, sprigs]: shared by every tree. The textures add the fine detail (bark furrows, single leaves) up close. */
export function treeMaterials() {
  if (mats) return mats;
  const R = rng(4242);
  const barkTex = canvasTex(64, 256, (g, W, H) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) { const x = R() * W, w = 1 + R() * 3, v = 120 + R() * 110 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, R() * H, w, 20 + R() * 120); }
  });
  const leafTex = canvasTex(256, 256, (g, W, H) => {
    g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600; i++) {                                      // overlapping leaves, light and dark
      const x = R() * W, y = R() * H, s = 2 + R() * 4, v = 110 + R() * 145 | 0;
      g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(x, y, s, s * 0.55, R() * 3.14, 0, 6.283); g.fill();
      for (const [dx, dy] of [[-W, 0], [W, 0], [0, -H], [0, H]]) if ((x + dx > -8 && x + dx < W + 8) && (y + dy > -8 && y + dy < H + 8)) { g.beginPath(); g.ellipse(x + dx, y + dy, s, s * 0.55, 0, 0, 6.283); g.fill(); }
    }
  });
  // four sprigs side by side: clusters of leaves round a stalk, cut out by alpha
  const sprigTex = canvasTex(512, 128, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    for (let s = 0; s < 4; s++) {
      const x0 = s * 128 + 64;
      for (let i = 0; i < 260; i++) {
        const t = R(), spread = 50 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (0.4 + R() * 0.6), x = x0 + (R() - 0.5) * 2 * spread, y = H - t * H * 0.95;
        const v = 120 + R() * 135 | 0, sz = 3 + R() * 5;
        g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(x, y, sz, sz * 0.55, R() * 3.14, 0, 6.283); g.fill();
      }
    }
  });
  sprigTex.wrapS = sprigTex.wrapT = THREE.ClampToEdgeWrapping;
  mats = [
    new THREE.MeshStandardMaterial({ vertexColors: true, map: barkTex, roughness: 0.95 }),
    new THREE.MeshStandardMaterial({ vertexColors: true, map: leafTex, roughness: 0.85 }),
    new THREE.MeshStandardMaterial({ vertexColors: true, map: sprigTex, roughness: 0.85, alphaTest: 0.5, side: THREE.DoubleSide }),
  ];
  return mats;
}

/** a ready-to-place tree mesh (casts and receives shadows) */
export function makeTree(kind, seed) {
  const m = new THREE.Mesh(treeGeometry(kind, seed), treeMaterials());
  m.castShadow = m.receiveShadow = true;
  return m;
}
