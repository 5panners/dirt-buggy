// The track editor's 3D view: a quick model of the track as it stands, rebuilt on every change. The road with its height,
// banking and humps, the verges out to the barriers, the barriers themselves, the grandstand, floodlights and a scatter
// of trees, on a plinth of earth (so a raised section shows its embankment). Orbit it with the mouse, or fly a lap.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { featureProfile } from '../world/roadcourses.js';

const SURF_RGB = { Asphalt: [0.27, 0.28, 0.30], Concrete: [0.56, 0.55, 0.52], Dirt: [0.52, 0.3, 0.17], Gravel: [0.6, 0.56, 0.5], Sand: [0.8, 0.7, 0.48], Snow: [0.9, 0.93, 0.96], Ice: [0.72, 0.83, 0.9] };
const GRASS = [0.32, 0.46, 0.2], VERGE = [0.36, 0.5, 0.22], EARTH = [0.36, 0.26, 0.17], GRAVEL = [0.6, 0.56, 0.5];

export class TrackPreview {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9cc4e8); scene.fog = new THREE.Fog(0x9cc4e8, 600, 2600);
    scene.add(new THREE.HemisphereLight(0xdcecff, 0x4a3a22, 1.1));
    const sun = this.sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005;
    scene.add(sun, sun.target);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.5, 8000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.08; this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.addEventListener('start', () => { this.fly = null; this.onFly?.(false); });
    this.group = new THREE.Group(); scene.add(this.group);
    this.fly = null; this.visible = false;
  }

  show(on) {
    this.visible = on;
    this.renderer.setAnimationLoop(on ? (t) => this._frame(t) : null);
    if (on) this.resize();
  }
  resize() {
    const c = this.canvas, w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  dispose() { this.show(false); this._clear(); this.renderer.dispose(); this.renderer.forceContextLoss(); }

  _clear() {
    for (const o of [...this.group.children]) { o.traverse((m) => { m.geometry?.dispose(); if (m.material) [].concat(m.material).forEach((x) => { x.map?.dispose(); x.dispose(); }); }); this.group.remove(o); }
  }

  /** rebuild the model: spec = the track, g = the editor's traced line ({ U, M, L }) */
  build(spec, g) {
    this._clear();
    this.spec = spec; this.g = g;
    const { U, M, L } = g, add = (o) => { this.group.add(o); return o; };
    // the height of the road at sample i, lat metres right of the centre: the line, the banking (inside lower), the features
    const feats = spec.features.map((f) => ({ f, pr: featureProfile(f), i0: Math.round((f.at * L) / 2) }));
    const fh = (i, lat) => { let h = 0; for (const { pr, i0 } of feats) { const u = (((i - i0) % M) + M) % M * 2; if (u < pr.len) h += pr.h(u, lat); } return h; };
    const roadY = (i, lat) => { const s = U[i]; return s.y + fh(i, lat) - Math.sin((s.bank * Math.PI) / 180) * Math.sign(s.curv || 1) * Math.max(-s.w, Math.min(s.w, lat)); };
    let minY = Infinity; for (let i = 0; i < M; i++) minY = Math.min(minY, roadY(i, -U[i].w / 2), roadY(i, U[i].w / 2));
    const base = minY - 0.4;
    this.base = base;
    const offL = spec.barriers.left.style === 'none' ? 4 : spec.barriers.left.offset + 1.2, offR = spec.barriers.right.style === 'none' ? 4 : spec.barriers.right.offset + 1.2;

    // ---- road + verges + embankment skirts: one strip, vertex-coloured
    const surf = SURF_RGB[spec.surface] ?? SURF_RGB.Asphalt, painted = spec.kerbs === 'painted' && spec.surface !== 'Dirt';
    const cols = [-1, -0.98, -0.5, 0, 0.5, 0.98, 1];            // across the road (fractions of the half-width)
    const pos = [], col = [], idx = [];
    const ring = (i) => {
      const s = U[i % M], ii = i % M, hw = s.w / 2, out = [];
      const kerb = painted && Math.abs(s.curv) > 1 / 70, stripe = Math.floor(s.d / 3) % 2 ? [0.85, 0.1, 0.1] : [0.95, 0.95, 0.95];
      const grav = spec.gravel && Math.abs(s.curv) > 1 / 45;
      const lats = [[-hw - offL, VERGE, 'L'], ...cols.map((c) => [c * hw, Math.abs(c) > 0.97 ? (kerb ? stripe : painted ? [0.92, 0.92, 0.92] : surf) : surf]), [hw + offR, VERGE, 'R']];
      for (const [lat, c, edge] of lats) {
        const y = edge ? roadY(ii, Math.sign(lat) * hw) - 0.05 : roadY(ii, lat);
        let cc = c;
        if (edge && grav && Math.sign(lat) === -Math.sign(s.curv)) cc = GRAVEL;
        out.push([s.x + s.rx * lat, y, s.z + s.rz * lat, cc]);
      }
      return out;
    };
    const W = cols.length + 2;
    for (let i = 0; i <= M; i++) {
      const r = ring(i);
      // verges: the outer points copy their colour inward; skirts: a drop from each verge edge to the base
      for (const [x, y, z, c] of r) { pos.push(x, y, z); col.push(...c); }
      pos.push(r[0][0], base, r[0][2]); col.push(...EARTH);
      pos.push(r[W - 1][0], base, r[W - 1][2]); col.push(...EARTH);
    }
    const PER = W + 2;
    for (let i = 0; i < M; i++) {
      const a = i * PER, b = (i + 1) * PER;
      for (let j = 0; j < W - 1; j++) idx.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
      idx.push(a + W, b + W, a, a, b + W, b);                      // left skirt
      idx.push(a + W - 1, b + W - 1, a + W + 1, a + W + 1, b + W - 1, b + W + 1);   // right skirt
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const road = add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })));
    road.castShadow = road.receiveShadow = true;

    // ---- the ground round it
    const xs = U.map((s) => s.x), zs = U.map((s) => s.z), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + 260;
    this.centre = new THREE.Vector3(cx, (minY + Math.max(...U.map((s) => s.y))) / 2, cz); this.span = span;
    const ground = add(new THREE.Mesh(new THREE.CircleGeometry(span * 6, 64), new THREE.MeshStandardMaterial({ color: new THREE.Color(...GRASS), roughness: 1 })));
    ground.rotation.x = -Math.PI / 2; ground.position.set(cx, base - 0.02, cz); ground.receiveShadow = true;

    // ---- barriers
    const box = new THREE.BoxGeometry(1, 1, 1), o = new THREE.Object3D();
    for (const [side, b] of [[1, spec.barriers.right], [-1, spec.barriers.left]]) {
      if (b.style === 'none') continue;
      const segs = [];
      for (let i = 0; i < M; i += 2) {
        const s = U[i], n = U[(i + 2) % M], off = s.w / 2 + b.offset, offN = n.w / 2 + b.offset;
        if (Math.sign(s.curv) === side && Math.abs(s.curv) > 1 / (off + 6)) continue;
        const ax = s.x + s.rx * off * side, az = s.z + s.rz * off * side, bx = n.x + n.rx * offN * side, bz = n.z + n.rz * offN * side;
        const y = roadY(i, side * s.w / 2) - 0.05;
        segs.push([ax, az, bx, bz, y]);
      }
      const m = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: b.style === 'concrete' ? 0xd8d4cc : 0x1e1e1e, roughness: 0.85 }), segs.length);
      segs.forEach(([ax, az, bx, bz, y], k) => { const len = Math.hypot(bx - ax, bz - az) + 0.1; o.position.set((ax + bx) / 2, y + b.height / 2, (az + bz) / 2); o.rotation.set(0, Math.atan2(bx - ax, bz - az), 0); o.scale.set(b.style === 'concrete' ? 0.5 : 0.8, b.height, len); o.updateMatrix(); m.setMatrixAt(k, o.matrix); });
      m.castShadow = m.receiveShadow = true; add(m);
    }

    // ---- start line
    { const s = U[0], tex = checker(), mat = new THREE.MeshBasicMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2 });
      const pl = add(new THREE.Mesh(new THREE.PlaneGeometry(s.w, 1.6), mat)); pl.rotation.order = 'YXZ'; pl.rotation.set(-Math.PI / 2, Math.atan2(s.rx, s.rz) - Math.PI / 2, 0); pl.position.set(s.x, roadY(0, 0) + 0.04, s.z);
      tex.repeat.set(Math.round(s.w / 0.8), 2); }

    // ---- grandstand
    const st = spec.scenery.stand;
    if (st.type !== 'none') {
      const s0 = U[Math.round((((st.at % 1) + 1) % 1) * M) % M], gx = U.reduce((a, s) => a + s.x, 0) / M, gz = U.reduce((a, s) => a + s.z, 0) / M;
      const offs = [spec.barriers.left, spec.barriers.right].filter((b) => b.style !== 'none').map((b) => b.offset), outer = offs.length ? Math.max(...offs) : 8;
      const side = st.side === 'right' ? 1 : st.side === 'left' ? -1 : Math.sign((s0.x - gx) * s0.rx + (s0.z - gz) * s0.rz) || 1, dist = s0.w / 2 + outer + 8, len = Math.max(30, Math.min(300, st.length || 120));
      const grp = new THREE.Group(), depth = st.type === 'modern' ? 18 : 12, rise = st.type === 'modern' ? 10 : 6;
      const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.lineTo(0, 2.6); shape.lineTo(-depth, rise); shape.lineTo(-depth, 0); shape.closePath();
      const wedge = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false }); wedge.translate(0, 0, -len / 2);
      const seats = new THREE.Mesh(wedge, new THREE.MeshStandardMaterial({ color: st.type === 'modern' ? 0xb3262b : 0xb4b0a6, roughness: 0.8 })); seats.castShadow = seats.receiveShadow = true; grp.add(seats);
      if (st.type === 'modern') { const roof = new THREE.Mesh(new THREE.BoxGeometry(depth + 2, 0.3, len + 1), new THREE.MeshStandardMaterial({ color: 0xdedede, roughness: 0.5 })); roof.position.set(-depth / 2 + 0.5, rise + 3.6, 0); roof.rotation.z = -0.06; roof.castShadow = true; grp.add(roof); }
      grp.position.set(s0.x + s0.rx * side * dist, Math.max(base, s0.y - 0.3), s0.z + s0.rz * side * dist);
      const dx = -s0.rx * side, dz = -s0.rz * side; grp.rotation.y = Math.atan2(-dz, dx);   // its +x faces the track (as in the game)
      add(grp);
    }

    // ---- floodlights and trees
    const lightsN = Math.round(spec.scenery.lights ?? 8), steel = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.5, roughness: 0.5 });
    for (let k = 0; k < lightsN; k++) {
      const s = U[Math.round(((k + 0.5) * M) / lightsN) % M], off = s.w / 2 + Math.max(offL, offR) + 8, x = s.x + s.rx * off, z = s.z + s.rz * off;
      const pole = add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 26, 8), steel)); pole.position.set(x, base + 13, z); pole.castShadow = true;
      const head = add(new THREE.Mesh(new THREE.BoxGeometry(4, 2, 0.8), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3cc, emissiveIntensity: 0.5 }))); head.position.set(x, base + 26, z); head.lookAt(s.x, base, s.z);
    }
    const nTrees = Math.round(Math.min(900, (span * span) / 900) * (spec.scenery.trees ?? 1));
    if (nTrees > 0) {
      const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x3c6b2a, roughness: 0.9, flatShading: true }), nTrees);
      const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 1, 6), new THREE.MeshStandardMaterial({ color: 0x5a4028, roughness: 1 }), nTrees);
      let n = 0, tries = 0; const clear = Math.max(offL, offR) + 10, c = new THREE.Color();
      while (n < nTrees && tries++ < nTrees * 30) {
        const x = cx + (Math.random() - 0.5) * span * 1.2, z = cz + (Math.random() - 0.5) * span * 1.2;
        if (Math.hypot(x - cx, z - cz) > span * 0.72) continue;
        let ok = true; for (let i = 0; i < M && ok; i += 3) if (Math.hypot(U[i].x - x, U[i].z - z) < U[i].w / 2 + clear) ok = false;
        if (!ok) continue;
        const sc = 3.5 + Math.random() * 3;
        o.position.set(x, base + sc * 1.9, z); o.rotation.set(0, Math.random() * 6, 0); o.scale.set(sc, sc * 1.15, sc); o.updateMatrix(); crowns.setMatrixAt(n, o.matrix);
        crowns.setColorAt(n, c.setHSL(0.24 + Math.random() * 0.08, 0.42, 0.34 + Math.random() * 0.12));
        o.scale.set(1, sc * 1.2, 1); o.position.set(x, base + sc * 0.6, z); o.updateMatrix(); trunks.setMatrixAt(n, o.matrix);
        n++;
      }
      crowns.count = trunks.count = n; crowns.castShadow = true; add(crowns); add(trunks);
    }
    // the sun's shadow box covers the whole track
    this.sun.position.set(cx + span * 0.35, base + span * 0.6, cz + span * 0.25); this.sun.target.position.set(cx, base, cz);
    Object.assign(this.sun.shadow.camera, { left: -span / 2, right: span / 2, top: span / 2, bottom: -span / 2, near: 1, far: span * 2 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.scene.fog.near = span * 0.9; this.scene.fog.far = span * 2.6; this.camera.far = span * 8; this.camera.updateProjectionMatrix();
    this.roadY = roadY;
    if (!this._framed) this.home();
  }

  /** a three-quarter view of the whole track */
  home() {
    if (!this.centre) return;
    this._framed = true; this.fly = null;
    const c = this.centre, d = this.span * 0.75;
    this.camera.position.set(c.x - d * 0.55, c.y + d * 0.55, c.z - d * 0.6);
    this.controls.target.copy(c); this.controls.update();
  }

  /** follow the lap at about a driver's eye height (toggle) */
  toggleFly() {
    if (this.fly) { this.fly = null; this.onFly?.(false); return false; }
    this.fly = { d: 0 }; this.onFly?.(true); return true;
  }

  _frame(t) {
    const dt = Math.min(0.05, (t - (this._t ?? t)) / 1000); this._t = t;
    if (this.fly && this.g) {
      const { U, M } = this.g, f = this.fly; f.d = (f.d + dt * 28 / 2) % M;     // 28 m/s, samples are 2 m apart
      const i = Math.floor(f.d), a = U[i], b = U[(i + 1) % M], k = f.d - i, ah = U[(i + 12) % M];
      const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k, y = this.roadY(i, 0) + (this.roadY((i + 1) % M, 0) - this.roadY(i, 0)) * k;
      this.camera.position.set(x, y + 2.2, z);
      this.camera.lookAt(ah.x, this.roadY((i + 12) % M, 0) + 1.2, ah.z);
    } else this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

function checker() {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#111'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
