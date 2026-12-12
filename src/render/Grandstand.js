// A proper grandstand (Red Clay Oval for now): a concrete podium with a front walkway and sponsor boards, a stepped
// concrete rake of individual tip-up seats (red, with the circuit's name picked out in white) split into blocks by
// stepped aisles with handrails, end screens, a clad back wall and a cantilevered roof on steel trusses with a fascia,
// speakers hung under it. Built in the stand's own frame: +x faces the track, z runs along it, y up, the front of the
// podium at x = 0. Returns the seats for the crowd: [x, y (the tread the seat stands on), z].
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const STAND = { POD: 2.6, WALK: 2.0, ROWS: 18, D: 0.8, H: 0.4, FIRST: 0.35, AISLE: 1.3, BLOCK: 13 };

export function buildGrandstand(g, len, { noiseTexture, canvasTexture, name = 'Red Clay Oval' }) {
  const NAME = name.toUpperCase();
  const { POD, WALK, ROWS, D, H, FIRST, AISLE, BLOCK } = STAND;
  const tread = (r) => POD + FIRST + r * H;                 // top of row r's tread
  const front = (r) => -WALK - r * D;                       // front edge of row r
  const XB = front(ROWS), TOP = tread(ROWS - 1);            // back of the top row, its tread height
  const RB = XB - 0.25, ROOF_B = TOP + 3.4, XF = -WALK + 0.6, ROOF_F = ROOF_B + 0.9;   // roof: back and front edge
  const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };

  const concreteTex = noiseTexture(256, 0.22, 0.9); concreteTex.repeat.set(0.25, 0.25);
  const concrete = new THREE.MeshStandardMaterial({ color: 0xb4b0a6, roughness: 0.92, map: concreteTex });
  const darkConcrete = new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 0.95, map: concreteTex });
  const steel = new THREE.MeshStandardMaterial({ color: 0x3a3f46, metalness: 0.55, roughness: 0.45 });
  const galv = new THREE.MeshStandardMaterial({ color: 0xa9adb2, metalness: 0.7, roughness: 0.35 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xe2b62a, roughness: 0.7 });

  // ---- the rake: podium + stepped terrace as one extruded profile
  const sh = new THREE.Shape();
  sh.moveTo(0, 0); sh.lineTo(0, POD); sh.lineTo(-WALK, POD);
  for (let r = 0; r < ROWS; r++) { sh.lineTo(front(r), tread(r)); sh.lineTo(front(r + 1), tread(r)); }
  sh.lineTo(XB, 0); sh.closePath();
  const rake = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false }); rake.translate(0, 0, -len / 2);
  add(rake, concrete);

  // ---- sponsor boards along the podium front (made-up sponsors), and a darker walkway
  const boards = canvasTexture(2048, 128, (c, W, Hh) => {
    const ads = [['#c1272d', '#fff', NAME], ['#1d2a44', '#e2b62a', 'DUSTLINE OIL'], ['#f2f2f2', '#1d2a44', 'KESTREL TYRES'], ['#e2b62a', '#1d1d1d', 'RASCAL BUGGIES'], ['#2f6f3a', '#fff', 'GREENFIELD FEEDS'], ['#111', '#e8462b', 'TORQUE ENERGY']];
    const w = W / ads.length;
    ads.forEach(([bg, fg, t], i) => {
      c.fillStyle = bg; c.fillRect(i * w, 0, w, Hh);
      c.fillStyle = fg; c.font = `bold ${Hh * 0.42}px Arial Black, Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(t, i * w + w / 2, Hh / 2, w * 0.9);
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(i * w + w - 3, 0, 3, Hh);
    });
  });
  boards.wrapS = THREE.RepeatWrapping; boards.repeat.set(len / 36, 1);
  const board = add(new THREE.PlaneGeometry(len, 1.1), new THREE.MeshStandardMaterial({ map: boards, roughness: 0.6 }), false);
  board.rotation.y = Math.PI / 2; board.position.set(0.03, 1.15, 0);
  const walk = add(new THREE.BoxGeometry(WALK, 0.04, len), darkConcrete, false); walk.position.set(-WALK / 2, POD + 0.02, 0);
  const lip = add(new THREE.BoxGeometry(0.3, 0.12, len), concrete); lip.position.set(-0.15, POD + 0.06, 0);   // the podium's top edge

  // ---- aisles: where they fall along the stand
  const nBlocks = Math.max(2, Math.round(len / BLOCK)), blockLen = len / nBlocks;
  const aisles = []; for (let k = 0; k <= nBlocks; k++) aisles.push(-len / 2 + k * blockLen);
  const inAisle = (z) => aisles.some((a) => Math.abs(z - a) < AISLE / 2 + 0.25);

  // ---- front rail: galvanised posts, top and mid rails, glass between
  const bars = [], bar = (a, b, r) => bars.push([a, b, r]);
  for (let z = -len / 2; z <= len / 2 + 0.01; z += 2.5) bar([-0.2, POD, z], [-0.2, POD + 1.1, z], 0.035);
  bar([-0.2, POD + 1.1, -len / 2], [-0.2, POD + 1.1, len / 2], 0.04);
  const glass = add(new THREE.PlaneGeometry(len, 0.95), new THREE.MeshStandardMaterial({ color: 0xbfd8e0, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false }), false);
  glass.rotation.y = Math.PI / 2; glass.position.set(-0.2, POD + 0.58, 0);

  // ---- aisle steps (an intermediate step in each row), yellow nosings, handrails
  const stepGeo = [], nosing = [];
  for (const a of aisles) {
    const w = a === aisles[0] || a === aisles[aisles.length - 1] ? AISLE / 2 : AISLE, zc = a === aisles[0] ? a + w / 2 : a === aisles[aisles.length - 1] ? a - w / 2 : a;
    for (let r = 0; r < ROWS; r++) {
      if (r > 0) { const s = new THREE.BoxGeometry(D / 2, H / 2, w); s.translate(front(r) - D / 4, tread(r - 1) + H / 4, zc); stepGeo.push(s); }
      nosing.push([front(r) - 0.04, tread(r) + 0.005, zc, w]);
      if (r > 0) nosing.push([front(r) - 0.04, tread(r - 1) + H / 2 + 0.005, zc, w]);
    }
    if (zc === a) {                                           // a centre handrail down the middle aisles
      const h = 0.95, p0 = [front(0) - 0.2, tread(0) + h, a], p1 = [front(ROWS - 1) - D / 2, tread(ROWS - 1) + h, a];
      bar(p0, p1, 0.03);
      for (let r = 0; r < ROWS; r += 3) bar([front(r) - 0.2, tread(r), a], [front(r) - 0.2, tread(r) + h, a], 0.025);
    }
  }
  if (stepGeo.length) add(mergeGeometries(stepGeo), concrete);
  const nose = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.012, 1), yellow, nosing.length);
  const o = new THREE.Object3D();
  nosing.forEach(([x, y, z, w], i) => { o.position.set(x, y, z); o.scale.set(1, 1, w); o.updateMatrix(); nose.setMatrixAt(i, o.matrix); });
  g.add(nose);

  // ---- end screens: a parapet up the rake at each end
  const es = new THREE.Shape();
  es.moveTo(0.3, 0); es.lineTo(0.3, POD + 1.15); es.lineTo(-WALK, POD + 1.15); es.lineTo(XB + 0.2, TOP + 1.3); es.lineTo(RB, ROOF_B); es.lineTo(RB, 0); es.closePath();
  for (const s of [-1, 1]) {
    const eg = new THREE.ExtrudeGeometry(es, { depth: 0.35, bevelEnabled: false }); eg.translate(0, 0, s > 0 ? len / 2 : -len / 2 - 0.35);
    add(eg, concrete);
  }

  // ---- back wall, clad in ribbed grey panels
  const clad = canvasTexture(64, 64, (c, W, Hh) => { c.fillStyle = '#8f949a'; c.fillRect(0, 0, W, Hh); for (let i = 0; i < W; i += 8) { c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(i, 0, 2, Hh); c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(i + 3, 0, 2, Hh); } });
  clad.wrapS = clad.wrapT = THREE.RepeatWrapping; clad.repeat.set(len / 2, 3);
  const back = add(new THREE.BoxGeometry(0.3, ROOF_B, len + 0.7), new THREE.MeshStandardMaterial({ map: clad, roughness: 0.6, metalness: 0.3 }));
  back.position.set(RB - 0.15, ROOF_B / 2, 0);

  // ---- roof: a ribbed metal deck rising slightly to the front, its underside pale; a fascia with the circuit's name
  const rib = canvasTexture(64, 64, (c, W, Hh) => { c.fillStyle = '#d7d9db'; c.fillRect(0, 0, W, Hh); for (let i = 0; i < Hh; i += 16) { c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(0, i, W, 4); } });
  rib.wrapS = rib.wrapT = THREE.RepeatWrapping; rib.repeat.set(4, len / 1.5);
  const roofLen = Math.hypot(XF - RB, ROOF_F - ROOF_B), roofAng = Math.atan2(ROOF_F - ROOF_B, XF - RB);
  const roof = add(new THREE.BoxGeometry(roofLen + 0.6, 0.22, len + 1.2), new THREE.MeshStandardMaterial({ map: rib, roughness: 0.55, metalness: 0.35 }));
  roof.rotation.z = roofAng; roof.position.set((XF + RB) / 2, (ROOF_F + ROOF_B) / 2, 0);
  const fasciaTex = canvasTexture(1024, 64, (c, W, Hh) => {
    c.fillStyle = '#9e1f24'; c.fillRect(0, 0, W, Hh); c.fillStyle = '#ffffff'; c.fillRect(0, Hh - 5, W, 3);
    c.font = `bold ${Hh * 0.6}px Arial Black, Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(NAME, W / 2, Hh / 2 - 2, W * 0.95);
  });
  fasciaTex.wrapS = THREE.RepeatWrapping; fasciaTex.repeat.set(len / 30, 1);
  const fm = new THREE.MeshStandardMaterial({ map: fasciaTex, roughness: 0.6 }), fc = new THREE.MeshStandardMaterial({ color: 0x9e1f24, roughness: 0.6 });
  const fascia = add(new THREE.BoxGeometry(0.25, 1.3, len + 1.2), [fm, fc, fc, fc, fc, fc]);
  fascia.position.set(XF + 0.3 * Math.cos(roofAng), ROOF_F - 0.35, 0);

  // ---- steel: rear columns rising to masts, a cantilever truss over the roof above each aisle, purlins along it
  const MAST = ROOF_B + 4.2, CX = RB - 0.7;
  for (const a of aisles) {
    const z = Math.max(-len / 2 + 0.4, Math.min(len / 2 - 0.4, a));
    bar([CX, 0, z], [CX, MAST, z], 0.22);                                     // column up to the mast head
    const tip = [XF + 0.2, ROOF_F + 0.25, z], heel = [RB, ROOF_B + 0.25, z], head = [CX, MAST, z];
    bar(head, tip, 0.12); bar(heel, tip, 0.1);                                // top chord (tie) and bottom chord on the roof
    for (let k = 1; k < 6; k++) {                                             // verticals and diagonals between the chords
      const t = k / 6, b = lerp3(heel, tip, t), u = lerp3(head, tip, t), u0 = lerp3(head, tip, (k - 1) / 6);
      bar(b, u, 0.06); bar(b, u0, 0.05);
    }
    bar([CX, 0.6, z], [RB - 0.1, ROOF_B * 0.55, z], 0.08);                   // a brace back to the wall
  }
  for (let k = 0; k <= 3; k++) { const t = k / 3, p = lerp3([CX, MAST, 0], [XF + 0.2, ROOF_F + 0.25, 0], t); bar([p[0], p[1], -len / 2], [p[0], p[1], len / 2], 0.07); }
  const steelGeo = [], galvGeo = [];
  for (const [a, b, r] of bars) (r >= 0.06 ? steelGeo : galvGeo).push(cyl(a, b, r));
  add(mergeGeometries(steelGeo), steel);
  add(mergeGeometries(galvGeo), galv, false);

  // ---- speakers hung under the roof, over the aisles
  const spk = [];
  for (const a of aisles.slice(1, -1)) { const x = XF - 2.5, y = ROOF_F - 0.25 - (ROOF_F - ROOF_B) * (2.5 / (XF - RB)); const b = new THREE.BoxGeometry(0.45, 0.6, 0.45); b.rotateZ(-0.35); b.translate(x, y - 0.5, a); spk.push(b); }
  if (spk.length) add(mergeGeometries(spk), new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.7 }), false);

  // ---- seats: red, with the circuit's name in white across the rake (as it reads from the track)
  const seats = [], zs = [];
  for (let z = -len / 2 + 0.55; z < len / 2 - 0.5; z += 0.52) if (!inAisle(z)) zs.push(z);
  const cols = zs.length, mask = canvasMask(cols, ROWS, NAME);
  const seatGeo = mergeGeometries([
    new THREE.BoxGeometry(0.4, 0.06, 0.44).translate(0.0, 0.42, 0),        // the pan
    new THREE.BoxGeometry(0.05, 0.42, 0.44).translate(-0.2, 0.62, 0),      // the back
    new THREE.BoxGeometry(0.08, 0.4, 0.1).translate(-0.06, 0.2, 0),        // the pedestal
  ]);
  const seatMesh = new THREE.InstancedMesh(seatGeo, new THREE.MeshStandardMaterial({ roughness: 0.55 }), cols * ROWS);
  const c = new THREE.Color(), RED = new THREE.Color(0xb3262b), WHITE = new THREE.Color(0xeeeeea);
  let n = 0;
  for (let r = 0; r < ROWS; r++) {
    const x = front(r) - D * 0.5, y = tread(r);
    zs.forEach((z, j) => {
      o.position.set(x, y, z); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.updateMatrix(); seatMesh.setMatrixAt(n, o.matrix);
      c.copy(mask[(ROWS - 1 - r) * cols + j] ? WHITE : RED).offsetHSL(0, 0, (Math.random() - 0.5) * 0.04);   // top row first in the mask
      seatMesh.setColorAt(n++, c);
      seats.push([x, y, z]);
    });
  }
  seatMesh.receiveShadow = true; g.add(seatMesh);
  return { seats, depth: -RB + 1.5 };
}

const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** a cylinder of radius r from a to b */
function cyl(a, b, r) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const geo = new THREE.CylinderGeometry(r, r, L, 6, 1);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  geo.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return geo;
}

/** text rendered into a cols x rows on/off grid (row 0 = the top), centred, filling most of the height */
function canvasMask(cols, rows, text) {
  const c = document.createElement('canvas'); c.width = cols; c.height = rows;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, cols, rows);
  g.fillStyle = '#fff'; g.font = `bold ${Math.floor(rows * 0.8)}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.translate(cols / 2, rows / 2 + 1);
  // the seats run along z; seen from the track, +z is to the viewer's left, so the text is mirrored to read the right way
  g.scale(-1, 1); g.fillText(text, 0, 0, cols * 0.8); g.restore();
  const d = g.getImageData(0, 0, cols, rows).data, out = new Uint8Array(cols * rows);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4] > 110 ? 1 : 0;
  return out;
}
