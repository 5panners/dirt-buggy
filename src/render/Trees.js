// Cheap trees for placing by the hundred: each is three upright planes crossed at 60 degrees (12 triangles, both faces), carrying
// pictures of a real 3D oak or beech taken from the same three directions (assets/trees.png, baked from
// tools/trees/grow.js by tools/trees/bake.mjs). Every variant is one InstancedMesh, so a whole forest is a handful of
// draw calls.
//
//   const forest = makeForest([{ kind: 'oak', x, y, z, scale: 1, turn: 0.4, variant: 2 }, ...]); scene.add(forest);
import * as THREE from 'three';
import { TREE_ATLAS as A } from './treeAtlas.js';

export const TREE_KINDS = [...new Set(A.trees.map((t) => t.kind))];
export const treeVariants = (kind) => A.trees.filter((t) => t.kind === kind).length;

// The pictures are re-laid on load with a clear gutter round each one: packed edge to edge, the smaller mipmaps of a far
// tree mixed in the trunk of the picture above or beside it, which showed as dark flecks in the sky over the treeline.
const PAD = 32, CELL = A.tile + PAD * 2, AW = A.cols * CELL, AH = A.rows * CELL;

let mats = null;
/** [leaves, shadow depth]: one texture for all the trees */
export function treeMaterials() {
  if (mats) return mats;
  const canvas = document.createElement('canvas'); canvas.width = AW; canvas.height = AH;
  const map = new THREE.CanvasTexture(canvas);
  new THREE.ImageLoader().load(new URL('../../' + A.url, import.meta.url).href, (img) => {
    const g = canvas.getContext('2d'), T = A.tile;
    for (let r = 0; r < A.rows; r++) for (let c = 0; c < A.cols; c++) g.drawImage(img, c * T, r * T, T, T, c * CELL + PAD, r * CELL + PAD, T, T);
    map.needsUpdate = true;
  });
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  mats = [
    new THREE.MeshLambertMaterial({ map, alphaTest: 0.45 }),   // one-sided: double-sided would flip the normal and darken the back
    new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.45 }),
  ];
  return mats;
}

const geoms = new Map();
/** the three crossed planes of one baked tree, at its real size (metres, base at the origin) */
export function treeGeometry(tree) {
  if (geoms.has(tree)) return geoms.get(tree);
  const s = tree.size, h = s / 2, pos = [], nor = [], uv = [], cw = A.tile / AW, ch = A.tile / AH;
  tree.tiles.forEach(([c, r], k) => {
    const a = (k * Math.PI) / tree.tiles.length, dx = Math.cos(a) * h, dz = -Math.sin(a) * h;   // plane k faces the way picture k was taken
    const y0 = -A.below, y1 = s - A.below, u0 = (c * CELL + PAD) / AW, u1 = u0 + cw, v1 = 1 - (r * CELL + PAD) / AH, v0 = v1 - ch;
    const P = [[-dx, y0, -dz, u0, v0], [dx, y0, dz, u1, v0], [dx, y1, dz, u1, v1], [-dx, y1, -dz, u0, v1]];
    for (const i of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) { pos.push(P[i][0], P[i][1], P[i][2]); uv.push(P[i][3], P[i][4]); nor.push(0, 1, 0); }   // both faces, lit as from above: no plane goes dark
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere(); geoms.set(tree, g);
  return g;
}

/**
 * A group of trees: [{ kind: 'oak' | 'beech', x, y, z, scale = 1, turn = 0 (radians), variant = any }].
 * They cast the cut-out shape of the crown as a shadow.
 */
export function makeForest(list) {
  const [mat, depth] = treeMaterials(), group = new THREE.Group(), by = new Map(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const t of list) {
    const of = A.trees.filter((b) => b.kind === t.kind), b = of[((t.variant ?? 0) % of.length + of.length) % of.length];
    if (!by.has(b)) by.set(b, []); by.get(b).push(t);
  }
  for (const [b, ts] of by) {
    const mesh = new THREE.InstancedMesh(treeGeometry(b), mat, ts.length);
    ts.forEach((t, i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, t.y, t.z), q.setFromAxisAngle(up, t.turn ?? 0), new THREE.Vector3().setScalar(t.scale ?? 1))));
    mesh.customDepthMaterial = depth; mesh.castShadow = true; mesh.computeBoundingSphere();   // not receiving: the planes would shadow each other (the pictures are already shaded)
    group.add(mesh);
  }
  group.userData.triangles = list.length * 12;
  return group;
}
