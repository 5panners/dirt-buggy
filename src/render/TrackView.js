import * as THREE from 'three';
import { makeForest } from './Trees.js';
import { Crowd } from './Crowd.js';
import { buildGrandstand } from './Grandstand.js';
import { SURFACES, SURF } from '../world/Surfaces.js';
import { valueNoise, fbm, groundLumps } from '../world/noise.js';
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** a tiling greyscale noise texture used as surface detail */
/**
 * Kerb paint, 8 m along (red and white 2 m blocks) by 1.2 m across (v = 0 at the track edge). Grubby: the paint worn and
 * stained, dirt in the joins, and black tyre marks smeared along it, heaviest by the track where the wheels run.
 */
function kerbTexture(grubby) {
  const t = canvasTexture(512, 64, (g, W, H) => {
    for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? (grubby ? '#a8332b' : '#c41a1a') : (grubby ? '#d6d2c8' : '#eeeeee'); g.fillRect((k * W) / 4, 0, W / 4, H); }
    if (!grubby) return;
    const R = Math.random;
    for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${60 + R() * 40},${50 + R() * 30},${35 + R() * 20},${0.06 + R() * 0.16})`; g.fillRect(R() * W, R() * H, 2 + R() * 10, 1 + R() * 5); }   // grime
    for (let k = 0; k <= 4; k++) { g.fillStyle = 'rgba(40,34,28,0.55)'; g.fillRect((k * W) / 4 - 2, 0, 4, H); }                    // dirt in the joins
    g.globalCompositeOperation = 'multiply';
    for (let i = 0; i < 44; i++) {                               // tyre marks: long dark smears, mostly near the track edge (the bottom: v = 0, with the canvas flipped)
      const wd = 4 + R() * 9, y = H - wd - Math.pow(R(), 1.8) * H * 0.85, x = R() * W, len = 80 + R() * 260, a = 0.35 + R() * 0.5;
      const gr = g.createLinearGradient(x, 0, x + len, 0); gr.addColorStop(0, 'rgba(20,20,20,0)'); gr.addColorStop(0.25, `rgba(20,20,20,${a})`); gr.addColorStop(1, 'rgba(20,20,20,0)');
      g.fillStyle = gr; g.save(); g.translate(x, y); g.rotate((R() - 0.5) * 0.12); g.fillRect(0, 0, len, wd); g.restore();
      if (x + len > W) { g.save(); g.translate(x - W, y); g.fillStyle = gr; g.fillRect(0, 0, len, wd); g.restore(); }
    }
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(70,60,45,0.35)'; g.fillRect(0, 0, W, 6);   // grass-side edge: muddy
  });
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
function noiseTexture(size = 256, contrast = 0.3, base = 0.88) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d'), img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, (base + (Math.random() - 0.5) * contrast) * 255));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/**
 * Everything static you see at the oval: sky, the ground (coloured by surface), the walls and
 * catch fence, the start/finish line and gantry, a grandstand, light towers and trees.
 */
export class TrackView {
  constructor(world, scene) {
    this.world = world; this.scene = scene;
    this._sky();
    this._grandstand();                                         // first: the catch fence only runs in front of it
    this._walls();
    this._startLine();
    this._kerbs();
    this._boards();
    this._planTrees();                                          // before the ground, which darkens under them
    this._ground();
    this._lightsAndTrees();
  }

  _sky() {
    const sky = this.world.map.sky;
    const geo = new THREE.SphereGeometry(3000, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(sky.top) }, bottom: { value: new THREE.Color(sky.bottom) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float t = clamp(vP.y * 2.2, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(t, 0.7)), 1.0); }',
    });
    this.sky = new THREE.Mesh(geo, mat); this.sky.renderOrder = -1;
    this.scene.add(this.sky);
  }

  _ground() {
    // The ground is drawn at 2 m (the physics grid is 1 m: the track surface is planar across, so nothing visible is lost)
    // and cut into 70 m tiles, so the tiles behind the camera are culled. Normals come from the heightfield itself, so
    // tile edges match exactly.
    const w = this.world, n = w.n, half = w.half, res = w.res, S = 2, m = Math.floor((n - 1) / S) + 1;
    const H = new Float32Array(m * m), C = new Float32Array(m * m * 3), under = new Float32Array(m * m);
    // how much each ground point is under a tree's crown: darkest at the trunk, fading out a little past the crown's edge
    for (const t of this.trees) {
      const rad = (t.kind === 'oak' ? 14 : 11) * t.scale, gi = (t.x + half) / (S * res), gj = (t.z + half) / (S * res), cells = Math.ceil(rad / (S * res));
      for (let j = Math.max(0, Math.floor(gj - cells)); j <= Math.min(m - 1, Math.ceil(gj + cells)); j++) for (let i = Math.max(0, Math.floor(gi - cells)); i <= Math.min(m - 1, Math.ceil(gi + cells)); i++) {
        const x = i * S * res - half, z = j * S * res - half, d = Math.hypot(x - t.x, z - t.z) / (rad * (1 + 0.25 * valueNoise(x * 0.4, z * 0.4)));
        const q = j * m + i; under[q] = Math.min(0.9, under[q] + 0.85 * (1 - smooth(0.25, 1, d)));   // overlapping crowns darken more
      }
    }

    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const k = j * S * n + i * S, x = i * S * res - half, z = j * S * res - half, q = j * m + i;
      H[q] = w.height[k];
      // bumps and banking fall between these 2 m points: keep the drawn ground under the road strip (its skirts hide the gap)
      if ((w.map.mixedRoad || w.map.shaped) && w.trackIdx[k] >= 0 && w.trackDist[k] < w.track[w.trackIdx[k]].w / 2 - 0.5) H[q] -= 0.4;
      // road courses draw the tarmac and kerbs as their own clean-edged strips (_kerbs), so the ground under them is grass
      const own = w.map.kerbStrips && (w.surface[k] === SURF[w.map.roadSurface ?? 'Asphalt'] || w.surface[k] === SURF.Kerb || (w.map.mixedRoad && w.surface[k] === SURF.Dirt));
      const sid = own ? SURF.Grass : w.surface[k], c = SURFACES[sid].color;
      let r = c[0], g = c[1], b = c[2];
      const nz = valueNoise(x * 0.08, z * 0.08) * 0.5 + valueNoise(x * 0.3, z * 0.3) * 0.25;
      if (sid === SURF.Dirt) {
        // red clay: darker, packed racing groove near the inside, looser lighter cushion up by the wall
        const s = w.track[w.trackIdx[k]], lat = w.trackLat[k];
        const groove = Math.exp(-(((lat + s.w * 0.12) / (s.w * 0.22)) ** 2));
        const cushion = Math.max(0, Math.min(1, (lat - s.w * 0.3) / (s.w * 0.25)));
        const f = 1 - 0.22 * groove + 0.12 * cushion + nz * 0.25;
        r = 0.52 * f; g = 0.30 * f; b = 0.18 * f * 0.98;
      } else if (sid === SURF.Grass) {
        // dry English summer grass (olive straw, as in photos of UK circuits): broad lush and dry swathes, smaller patches, and darker, thinner grass under the trees
        const lush = smooth(-0.35, 0.45, fbm(x * 0.011 + 31, z * 0.011, 3)), dry = smooth(0.05, 0.6, fbm(x * 0.017 - 70, z * 0.017 + 12, 3));
        const patch = valueNoise(x * 0.05 + 9, z * 0.05) * 0.5 + valueNoise(x * 0.13, z * 0.13 - 4) * 0.3, f = 1 + nz * 0.22 + patch * 0.2;
        r = 0.36; g = 0.34; b = 0.08;
        r += (0.22 - r) * lush; g += (0.28 - g) * lush; b += (0.06 - b) * lush;
        r += (0.49 - r) * dry * 0.8; g += (0.42 - g) * dry * 0.8; b += (0.13 - b) * dry * 0.8;
        // blemishes: humps drier and paler, hollows lusher; scattered worn straw spots and dark clumps
        const lump = w.map.lumps === false ? 0 : groundLumps(x, z) / 0.4;
        r += lump * 0.05; g += lump * 0.02; b += lump * 0.012;
        const worn = smooth(0.5, 0.75, valueNoise(x * 0.11 + 40, z * 0.11 - 23)), clump = smooth(0.52, 0.8, valueNoise(x * 0.16 - 61, z * 0.16 + 7));
        r += (0.5 - r) * worn * 0.6; g += (0.42 - g) * worn * 0.6; b += (0.2 - b) * worn * 0.6;
        r += (0.17 - r) * clump * 0.55; g += (0.22 - g) * clump * 0.55; b += (0.05 - b) * clump * 0.55;
        const u = under[q];
        r += (0.16 - r) * u; g += (0.15 - g) * u; b += (0.045 - b) * u;   // worn, shaded: darker and browner
        r *= f; g *= f; b *= f;
      }
      C[q * 3] = r; C[q * 3 + 1] = g; C[q * 3 + 2] = b;
    }
    const h = (i, j) => H[Math.min(m - 1, Math.max(0, j)) * m + Math.min(m - 1, Math.max(0, i))];
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, map: noiseTexture() });
    const T = 35, nv = T + 1;                                   // quads per tile side (70 m)
    const idx = new Uint16Array(T * T * 6);
    let q = 0;
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const a = j * nv + i, b = a + 1, c = a + nv, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    const index = new THREE.BufferAttribute(idx, 1);
    for (let tj = 0; tj < m - 1; tj += T) for (let ti = 0; ti < m - 1; ti += T) {
      const pos = new Float32Array(nv * nv * 3), nor = new Float32Array(nv * nv * 3), col = new Float32Array(nv * nv * 3), uv = new Float32Array(nv * nv * 2);
      for (let j = 0; j < nv; j++) for (let i = 0; i < nv; i++) {
        const gi = Math.min(m - 1, ti + i), gj = Math.min(m - 1, tj + j), v = j * nv + i, x = gi * S * res - half, z = gj * S * res - half;
        pos[v * 3] = x; pos[v * 3 + 1] = h(gi, gj); pos[v * 3 + 2] = z;
        const nx = (h(gi - 1, gj) - h(gi + 1, gj)) / (2 * S * res), nz = (h(gi, gj - 1) - h(gi, gj + 1)) / (2 * S * res), l = Math.hypot(nx, 1, nz);
        nor[v * 3] = nx / l; nor[v * 3 + 1] = 1 / l; nor[v * 3 + 2] = nz / l;
        const c = (gj * m + gi) * 3; col[v * 3] = C[c]; col[v * 3 + 1] = C[c + 1]; col[v * 3 + 2] = C[c + 2];
        uv[v * 2] = x / 6; uv[v * 2 + 1] = z / 6;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(index);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
    }
    // a wide flat plain out to the horizon so the world doesn't end at the edge of the heightfield
    const plain = new THREE.Mesh(new THREE.RingGeometry(half * 0.95, 2800, 64, 1), new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.3, 0.29, 0.075), roughness: 1, map: noiseTexture() }));   // the grass's average (linear, as the vertex colours are)
    plain.rotation.x = -Math.PI / 2; plain.position.y = -0.6;
    this.scene.add(plain);
  }

  _walls() {
    const walls = this.world.walls, dummy = new THREE.Object3D();
    const concrete = walls.filter((w) => w.style === 'concrete'), tyres = walls.filter((w) => w.style === 'tyrewall');
    // concrete outer wall, painted with a sponsor-free red band along the top
    const wallTex = canvasTexture(64, 64, (g, W, H) => { g.fillStyle = '#e8e6e0'; g.fillRect(0, 0, W, H); g.fillStyle = '#c1272d'; g.fillRect(0, 0, W, H * 0.22); g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(W - 2, 0, 2, H); });
    const wallMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85 }), concrete.length);
    concrete.forEach((w, i) => {
      dummy.position.set((w.ax + w.bx) / 2, w.base + w.height / 2 - 0.3, (w.az + w.bz) / 2);
      dummy.rotation.set(0, Math.atan2(w.dx, w.dz), 0);
      dummy.scale.set(w.t, w.height + 0.6, w.len + 0.05);
      dummy.updateMatrix(); wallMesh.setMatrixAt(i, dummy.matrix);
    });
    wallMesh.castShadow = wallMesh.receiveShadow = true;
    this.scene.add(wallMesh);

    // catch fence above the outer wall: posts plus a see-through mesh panel
    const fenceTop = 4.2, posts = [];
    let acc = 0;
    const st = this.stand, byStand = (w) => {                    // only where the crowd is: in front of the grandstand, a little past each end
      if (!st) return false;                                    // no stand, no fence
      const dx = (w.ax + w.bx) / 2 - st.x, dz = (w.az + w.bz) / 2 - st.z, u = dx * st.dirx + dz * st.dirz, v = -dx * st.dirz + dz * st.dirx;
      return u > -2 && u < 40 && Math.abs(v) < st.len / 2 + 12;
    };
    const fenced = concrete.filter((w) => w.fence && byStand(w));
    const joined = (a, b) => a && b && Math.hypot(a.bx - b.ax, a.bz - b.az) < 0.01;
    fenced.forEach((w, i) => {                                  // a post every 6 m or so, and one at each end of a run
      if (!joined(fenced[i - 1], w)) { posts.push({ bx: w.ax, bz: w.az, top: w.top }); acc = 0; }
      acc += w.len;
      if (acc > 6 || !joined(w, fenced[i + 1])) { acc = 0; posts.push(w); }
    });
    const postMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.6, roughness: 0.4 }), posts.length);
    posts.forEach((w, i) => {
      dummy.position.set(w.bx, w.top + fenceTop / 2, w.bz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, fenceTop, 1);
      dummy.updateMatrix(); postMesh.setMatrixAt(i, dummy.matrix);
    });
    this.scene.add(postMesh);
    const meshTex = canvasTexture(32, 32, (g, W, H) => {
      g.clearRect(0, 0, W, H); g.strokeStyle = 'rgba(200,205,210,0.9)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(W, H); g.moveTo(W, 0); g.lineTo(0, H); g.stroke();
    });
    meshTex.wrapS = meshTex.wrapT = THREE.RepeatWrapping;
    const fpos = [], fuv = [];
    let u = 0;
    for (const w of fenced) {
      const y0 = w.top, y1 = w.top + fenceTop, u1 = u + w.len / 0.25;
      fpos.push(w.ax, y0, w.az, w.bx, y0, w.bz, w.bx, y1, w.bz, w.ax, y0, w.az, w.bx, y1, w.bz, w.ax, y1, w.az);
      fuv.push(u, 0, u1, 0, u1, fenceTop / 0.25, u, 0, u1, fenceTop / 0.25, u, fenceTop / 0.25);
      u = u1;
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2));
    this.scene.add(new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ map: meshTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.8 })));

    // infield tyre wall: stacks of three tyres, every fourth stack-pair painted white. One instanced cylinder per stack
    // (the grooves between the tyres are in the texture) and no shadow casting: a few thousand cheap instances.
    const stacks = [];
    for (const w of tyres) for (let d = 0; d < w.len; d += 0.75) stacks.push([w.ax + w.dx * d / w.len, w.base, w.az + w.dz * d / w.len]);
    const tyreTex = canvasTexture(16, 64, (g, W, H) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(0,0,0,0.75)'; for (const y of [0, H / 3, 2 * H / 3, H - 2]) g.fillRect(0, y - 1, W, 3);
      g.fillStyle = 'rgba(0,0,0,0.18)'; for (let y = 4; y < H; y += 6) g.fillRect(0, y, W, 1);
    });
    const tyreGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.82, 10, 1, false);
    const black = new THREE.InstancedMesh(tyreGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, map: tyreTex }), stacks.length);
    stacks.forEach(([x, y, z], i) => {
      dummy.position.set(x, y + 0.41, z); dummy.rotation.set(0, (i * 1.7) % 6.28, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      black.setMatrixAt(i, dummy.matrix);
      black.setColorAt(i, new THREE.Color(Math.floor(i / 4) % 2 ? 0xf2f2f2 : 0x262626));
    });
    black.receiveShadow = true;
    this.scene.add(black);
  }

  _startLine() {
    const w = this.world, s = w.track[0], hw = s.w / 2;
    // checkered strip draped over the (banked, flat on the straight) clay
    const tex = canvasTexture(256, 32, (g, W, H) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4'; g.fillRect(i * W / 32, j * H / 4, W / 32, H / 4); } });
    const geo = new THREE.PlaneGeometry(s.w, 1.6, 32, 1);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const lat = -p.getX(i), along = p.getY(i);
      const x = s.x + s.rx * lat + s.tx * along, z = s.z + s.rz * lat + s.tz * along;
      p.setXYZ(i, x, w.heightAt(x, z) + 0.03, z);
    }
    geo.computeVertexNormals();
    const line = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }));
    line.receiveShadow = true;
    this.scene.add(line);
    // gantry over the line
    const steel = new THREE.MeshStandardMaterial({ color: 0x30343a, metalness: 0.5, roughness: 0.5 });
    const g = new THREE.Group(), span = s.w + 7, hgt = 7;
    for (const side of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.35, hgt, 0.35), steel); leg.position.set(side * span / 2, hgt / 2, 0); leg.castShadow = true; g.add(leg); }
    const banner = canvasTexture(1024, 128, (c, W, H) => {
      c.fillStyle = '#c1272d'; c.fillRect(0, 0, W, H); c.fillStyle = '#ffc20e'; c.fillRect(0, H - 14, W, 14);
      c.fillStyle = '#fff'; c.font = 'italic 800 84px "Barlow Condensed", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(`${this.world.map.name.toUpperCase()} · START / FINISH`, W / 2, H / 2 - 4);
    });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span, 1.3, 0.3), [steel, steel, steel, steel, new THREE.MeshStandardMaterial({ map: banner }), new THREE.MeshStandardMaterial({ map: banner })]);
    beam.position.y = hgt - 0.65; beam.castShadow = true; g.add(beam);
    g.position.set(s.x, w.heightAt(s.x, s.z), s.z);
    g.rotation.y = Math.atan2(s.rx, s.rz) + Math.PI / 2;
    this.scene.add(g);
  }

  _grandstand() {
    // along the outside of the main straight (x < -R), facing the track
    const w = this.world, x0 = -(w.map.R ?? 60) - w.trackWidth / 2 - w.map.outerWall - 8; let len = Math.min(160, (w.map.straight ?? 300) * 0.75);
    // beside the start straight, on the side away from the middle of the circuit, facing the track
    // (the track editor's scenery: which kind of stand, where round the lap, which side, how long)
    const sc = w.map.scenery?.stand, type = sc?.type ?? (w.map.id === 'oval' ? 'modern' : 'classic');
    if (type === 'none') { this.stand = null; return; }
    const T = w.track, s0 = T[Math.round((((sc?.at ?? 0) % 1) + 1) % 1 * T.length) % T.length];
    const cx = T.reduce((a, t) => a + t.x, 0) / T.length, cz = T.reduce((a, t) => a + t.z, 0) / T.length;
    const side = sc?.side === 'right' ? 1 : sc?.side === 'left' ? -1 : Math.sign((s0.x - cx) * s0.rx + (s0.z - cz) * s0.rz) || 1, dist = s0.w / 2 + (w.map.outerWall ?? 3) + 8;
    const sx = s0.x + s0.rx * side * dist, sz = s0.z + s0.rz * side * dist, dirx = -s0.rx * side, dirz = -s0.rz * side;   // dir: towards the track
    this.stand = { x: sx, z: sz, dirx, dirz, len };
    const g = new THREE.Group();
    const concrete = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.9 });
    if (sc?.length) this.stand.len = len = Math.max(30, Math.min(300, sc.length));
    if (type === 'modern') { if (!sc?.length) this.stand.len = len = len * 0.7; return this._realStand(g, len, sx, sz, dirx, dirz); }
    const seats = [];
    for (let r = 0; r < 12; r++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.5 + r * 0.5, len), concrete);
      step.position.set(-r * 1.0, (0.5 + r * 0.5) / 2, 0); step.castShadow = step.receiveShadow = true; g.add(step);
      for (let z = -len / 2 + 1; z < len / 2; z += 0.6) if (Math.random() < 0.55) seats.push([-r * 1.0, 0.5 + r * 0.5, z + (Math.random() - 0.5) * 0.2]);
    }
    this.crowd = new Crowd(g, this.stand, seats);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(15, 0.3, len + 4), new THREE.MeshStandardMaterial({ color: 0xdedede, roughness: 0.6, metalness: 0.2 }));
    roof.position.set(-5.5, 10.5, 0); roof.castShadow = true; g.add(roof);
    for (let z = -len / 2; z <= len / 2; z += 20) { const col = new THREE.Mesh(new THREE.BoxGeometry(0.4, 10.5, 0.4), concrete); col.position.set(-11.5, 5.25, z); col.castShadow = true; g.add(col); }
    const yaw = Math.atan2(-dirz, dirx), zx = Math.sin(yaw), zz = Math.cos(yaw);   // the stand's long axis in the world
    // on a hillside the stand follows the slope along its length (pitched, not level), with a deep footing so no end hangs in the air
    const hA = w.heightAt(sx + zx * len / 2, sz + zz * len / 2, false), hB = w.heightAt(sx - zx * len / 2, sz - zz * len / 2, false);
    g.rotation.order = 'YXZ'; g.rotation.y = yaw; g.rotation.x = -Math.atan2(hA - hB, len);
    g.position.set(sx, w.heightAt(sx, sz, false) - 0.2, sz);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(13, 4, len), concrete); foot.position.set(-5.5, -2.1, 0); foot.receiveShadow = true; g.add(foot);
    this.scene.add(g);
  }

  /** Red Clay Oval's grandstand: the full build (Grandstand.js), sat on the ground like the simple one */
  _realStand(g, len, sx, sz, dirx, dirz) {
    const w = this.world, { seats, depth } = buildGrandstand(g, len, { noiseTexture, canvasTexture, name: w.map.name });
    this.stand.depth = depth;
    this.crowd = new Crowd(g, this.stand, seats.map(([x, y, z]) => [x, y + 0.42, z]), { dressed: true });   // sat on the seat pans
    const yaw = Math.atan2(-dirz, dirx), zx = Math.sin(yaw), zz = Math.cos(yaw);
    const hA = w.heightAt(sx + zx * len / 2, sz + zz * len / 2, false), hB = w.heightAt(sx - zx * len / 2, sz - zz * len / 2, false);
    g.rotation.order = 'YXZ'; g.rotation.y = yaw; g.rotation.x = -Math.atan2(hA - hB, len);
    g.position.set(sx, w.heightAt(sx, sz, false) - 0.2, sz);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(depth, 4, len + 1), new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 0.95 }));
    foot.position.set(-depth / 2 + 0.3, -2.1, 0); foot.receiveShadow = true; g.add(foot);
    this.scene.add(g);
  }

  _inStand(x, z) {
    const st = this.stand; if (!st) return false;
    const dx = x - st.x, dz = z - st.z, u = dx * st.dirx + dz * st.dirz, v = -dx * st.dirz + dz * st.dirx;
    return u > -Math.max(26, (st.depth || 0) + 6) && u < 4 && Math.abs(v) < st.len / 2 + 10;
  }

  /** maps with kerbStrips (road courses): the tarmac, and along both edges either red-and-white kerbs (1.2 m wide, 2 m blocks) or,
   * with edgeLines, a white line painted just inside the edge of the tarmac, as on British club circuits */
  _kerbs() {
    const w = this.world, T = w.track, M = T.length;
    if (!w.map.kerbStrips) return;
    this._tarmac();
    this._ramps();
    const strip = (keep, i0, i1, lift, mat, uvAlong) => {       // a strip along one or both edges, from i0 to i1 metres out from the edge
      const pos = [], uv = [];
      for (const side of [1, -1]) {
        let u = 0;
        for (let i = 0; i < M; i++) {
          const a = T[i], b = T[(i + 1) % M], step = Math.hypot(b.x - a.x, b.z - a.z);
          if (keep(a, b, side)) {
            const q = [];
            for (const [s, d] of [[a, a.w / 2 + i0], [b, b.w / 2 + i0], [b, b.w / 2 + i1], [a, a.w / 2 + i1]]) {
              const x = s.x + s.rx * d * side, z = s.z + s.rz * d * side;
              q.push([x, w.heightAt(x, z) + lift, z]);
            }
            const U = [[u, 0], [u + step, 0], [u + step, 1], [u, 1]];
            for (const k of side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); uv.push(U[k][0] / uvAlong, U[k][1]); }
          }
          u += step;
        }
      }
      if (!pos.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; this.scene.add(mesh);
    };
    const flat = { roughness: 0.75, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 };
    if (!w.map.edgeLines) {                                     // the old full-length red-and-white kerbs (1.2 m wide, 2 m blocks)
      strip((a, b) => a.kerb && b.kerb, 0, 1.2, 0.04, new THREE.MeshStandardMaterial({ ...flat, map: kerbTexture(false) }), 4);
      return;
    }
    // a white line just inside each edge of the tarmac, as on British club circuits (none on dirt, none across a crossroads)
    strip((a, b) => a.kerb && b.kerb, -0.34, -0.12, 0.025, new THREE.MeshStandardMaterial({ ...flat, color: 0xe6e6e2 }), 1);
    // and at the corners, low painted kerbs outside it: weathered, grubby and laid over with black tyre marks
    const on = (s, side) => (side > 0 ? s.kerbR : s.kerbL);
    strip((a, b, side) => on(a, side) && on(b, side), 0, 1.2, 0.04, new THREE.MeshStandardMaterial({ ...flat, map: kerbTexture(true), roughness: 0.85 }), 8);
  }

  /** jump ramps (kicker / landing props): solid concrete blocks, their tops under the tarmac strip */
  _ramps() {
    const w = this.world, pos = [];
    for (const p of w.props) {
      if (p.type !== 'kicker' && p.type !== 'landing') continue;
      const L = p.halfLen, H = p.halfW, at = (u, v) => [p.x + p.sin * u + p.cos * v, p.z + p.cos * u - p.sin * v];
      const top = (u, v) => { const [x, z] = at(u, v); return [x, w.heightAt(x, z), z]; };
      const low = (u, v) => { const [x, z] = at(u, v); return [x, w.heightAtGrid(x, z) - 0.3, z]; };
      const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      const S = 40, cols = [-H + 0.01, -H + 0.7, 0, H - 0.7, H - 0.01];
      for (let k = 0; k < S; k++) {
        const u0 = -L + (2 * L * k) / S, u1 = -L + (2 * L * (k + 1)) / S;
        for (let c = 0; c < cols.length - 1; c++) quad(top(u0, cols[c]), top(u0, cols[c + 1]), top(u1, cols[c + 1]), top(u1, cols[c]));
        for (const v of [-H + 0.01, H - 0.01]) quad(low(u0, v), top(u0, v), top(u1, v), low(u1, v));   // the sides
      }
      if (p.type === 'kicker') for (let c = 0; c < cols.length - 1; c++) quad(low(L - 0.01, cols[c]), top(L - 0.01, cols[c]), top(L - 0.01, cols[c + 1]), low(L - 0.01, cols[c + 1]));   // the lip face
    }
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: w.map.roadSurface === 'Dirt' ? 0x7a4a2c : 0x8d8a82, roughness: 0.9, side: THREE.DoubleSide, flatShading: true }));
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  /** maps with boards ([text, lap sample]): a sign on each side of the road naming what is coming up */
  _boards() {
    const w = this.world, M = w.track.length, post = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.5, roughness: 0.5 });
    for (const [label, i] of w.map.boards ?? []) {
      const s = w.track[(i + M) % M], tex = canvasTexture(512, 128, (g, W, H) => {
        g.fillStyle = '#15171a'; g.fillRect(0, 0, W, H); g.fillStyle = '#ffc20e'; g.fillRect(7, 7, W - 14, H - 14);
        g.fillStyle = '#15171a'; g.font = 'italic 800 88px "Barlow Condensed", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label.toUpperCase(), W / 2, H / 2 + 4, W - 50);
      });
      const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 });   // reflective, so it reads in shade and at night
      for (const side of [-1, 1]) {
        const d = (s.w / 2 + w.map.outerWall + 4.2) * side, x = s.x + s.rx * d, z = s.z + s.rz * d, g = new THREE.Group();
        for (const px of [-2.4, 2.4]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4, 0.14), post); leg.position.set(px, 1.6, 0); g.add(leg); }
        const board = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.7, 0.08), [post, post, post, post, face, post]); board.position.set(0, 2.9, 0.11); board.castShadow = true; g.add(board);
        g.position.set(x, w.heightAt(x, z), z); g.rotation.y = Math.atan2(-s.tx, -s.tz);   // facing the cars as they come
        this.scene.add(g);
      }
    }
  }

  /** the road surface of a road course: a strip following the centreline, draped on the ground, six panels across */
  _tarmac() {
    const w = this.world, T = w.track, M = T.length, N = w.map.roadColor ? 12 : 6, pos = [], uv = [], col = [], index = [];
    for (let i = 0; i <= M; i++) {
      const s = T[i % M];
      for (let j = 0; j <= N; j++) {
        const d = (j / N - 0.5) * (s.w + 0.1), x = s.x + s.rx * d, z = s.z + s.rz * d;   // a little under the kerbs, so no seam
        pos.push(x, w.heightAt(x, z) + 0.015, z); uv.push(x / 6, z / 6);
        if (w.map.roadColor) col.push(...w.map.roadColor(s, d));
      }
    }
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) {
      const a = i * (N + 1) + j, b = a + 1, c = a + N + 1, d = c + 1;
      index.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ map: noiseTexture(), roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
    if (col.length) { geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); mat.vertexColors = true; }   // mixed surfaces: coloured point by point
    else mat.color.setRGB(...(w.map.roadSurface === 'Dirt' ? [0.5, 0.29, 0.17] : SURFACES[SURF.Asphalt].color));   // red clay, as on the oval
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    if (!w.map.mixedRoad) return;
    const sp = [], sc = [];                                     // skirts down from both edges
    for (let i = 0; i < M; i++) for (const j of [0, N]) {
      const a = (i * (N + 1) + j) * 3, b = a + (N + 1) * 3, A = pos.slice(a, a + 3), B = pos.slice(b, b + 3), a1 = [A[0], A[1] - 0.9, A[2]], b1 = [B[0], B[1] - 0.9, B[2]];
      sp.push(...A, ...a1, ...B, ...B, ...a1, ...b1); for (let k = 0; k < 6; k++) sc.push(col[a] * 0.8, col[a + 1] * 0.8, col[a + 2] * 0.8);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3)); sg.computeVertexNormals();
    this.scene.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })));
  }

  /** where the trees go (planted in _lightsAndTrees; the ground darkens under them) */
  _planTrees() {
    // trees round the outside, beyond the fence; a few in the infield: oaks and beeches, mostly in loose groups like parkland
    const w = this.world, trees = this.trees = [];
    const ok = (x, z) => { const info = w.trackInfo(x, z); return Math.abs(x) < w.half - 4 && Math.abs(z) < w.half - 4 && (info.index < 0 || info.dist > w.track[info.index].w / 2 + 14) && !this._inStand(x, z); };
    const R = w.map.R, Hs = (w.map.straight ?? 300) / 2;
    const nTrees = Math.round(600 * Math.min(2.2, (w.size / 560) ** 2) * (w.map.scenery?.trees ?? 1));
    const plant = (x, z, kind) => {
      const inside = R && Math.abs(x) < R - 20 && Math.abs(z) < Hs + R - 20;   // an oval's infield: only a few
      if (!ok(x, z) || (inside && Math.random() < 0.85)) return false;
      trees.push({ kind, x, y: w.heightAt(x, z) - 0.15, z, scale: 0.62 + Math.random() * 0.3, turn: Math.random() * 6.283, variant: Math.random() * 64 | 0 });
      return true;
    };
    for (let tries = 0; trees.length < nTrees && tries < 20 * nTrees; tries++) {
      const x = (Math.random() - 0.5) * w.size * 0.98, z = (Math.random() - 0.5) * w.size * 0.98, kind = Math.random() < 0.6 ? 'oak' : 'beech';
      if (!plant(x, z, kind) || Math.random() < 0.3) continue;                 // some stand alone
      for (let k = 2 + Math.random() * 6 | 0; k > 0; k--) {                    // the rest gather a small wood round them
        const a = Math.random() * 6.283, d = 7 + Math.random() * 16;
        plant(x + Math.cos(a) * d, z + Math.sin(a) * d, Math.random() < 0.7 ? kind : kind === 'oak' ? 'beech' : 'oak');
      }
    }
  }

  _lightsAndTrees() {
    const w = this.world, M = w.track.length;
    const steel = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.6, roughness: 0.45 });
    const lamp = this.lampMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3cc, emissiveIntensity: 0.6 });
    const nl = Math.round(w.map.scenery?.lights ?? 8);
    for (let k = 0; k < nl; k++) {
      const s = w.track[Math.round((k + 0.5) * M / nl) % M], off = s.w / 2 + w.map.outerWall + 10;
      const x = s.x + s.rx * off, z = s.z + s.rz * off, y = w.heightAt(x, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 26, 8), steel); pole.position.set(x, y + 13, z); pole.castShadow = true;
      // a floodlight: a dark housing with the lit lens on its front, canted steeply down at the track (no roll); it pivots
      // on a bracket at the back of the housing, where the pole meets it, so the pole never runs into the lens
      // the lamp sits out in front of the pole (towards the track) on a short arm from the pole top to the back of the housing
      const yaw = Math.atan2(s.x - x, s.z - z), fx = Math.sin(yaw), fz = Math.cos(yaw), ARM = 1.4;
      const head = new THREE.Group(); head.position.set(x + fx * ARM, y + 26, z + fz * ARM);
      head.rotation.order = 'YXZ'; head.rotation.y = yaw; head.rotation.x = 1.05;
      const housing = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 0.9), steel); housing.position.z = 0.6;
      const lens = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.8, 0.2), lamp); lens.position.z = 1.15;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 0.7), steel); visor.position.set(0, 1.15, 1.2);
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.3), steel); bracket.position.z = 0.05;   // the mounting plate on its back
      head.add(housing, lens, visor, bracket);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, ARM + 0.3), steel);
      arm.position.set(x + fx * ARM / 2, y + 26, z + fz * ARM / 2); arm.rotation.y = yaw; arm.castShadow = true;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.5, 8), steel); cap.position.set(x, y + 26, z);
      this.scene.add(arm, cap);
      this.scene.add(pole, head);
    }
    this.scene.add(makeForest(this.trees));
  }
}
