import * as THREE from 'three';

/**
 * What a blown engine leaves behind (Race: bots with `failed`): a thick cloud of blue oil smoke pouring from the back of the
 * car for the first seconds, thinning to wisps that last as long as it sits on the verge; and the oil it spilled
 * (world.oil) as dark glossy stains on the road.
 */
const N = 1400;
export class Failures {
  constructor(scene) {
    this.scene = scene;
    this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3); this.col = new Float32Array(N * 4);
    this.life = new Float32Array(N); this.max = new Float32Array(N); this.size = new Float32Array(N); this.peak = new Float32Array(N);
    this.i = 0; this.live = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `attribute float size; attribute vec4 color; varying vec4 vC;
        void main(){ vC = color; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = min(size * 300.0 / -mv.z, 220.0); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying vec4 vC; void main(){ vec2 d = gl_PointCoord-0.5; float r = dot(d,d); if(r>0.25) discard; gl_FragColor = vec4(vC.rgb, vC.a*(1.0-r*4.0)); }`,
    }));
    this.points.frustumCulled = false; scene.add(this.points);
    // oil stains: one instanced soft disc
    const tex = (() => {
      // a splash: a dark pool with splatter and a streak, ragged at the edge
      const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
      const blot = (cx, cy, r, a) => { const gr = x.createRadialGradient(cx, cy, r * 0.2, cx, cy, r); gr.addColorStop(0, `rgba(8,8,11,${a})`); gr.addColorStop(0.7, `rgba(10,9,13,${a * 0.85})`); gr.addColorStop(1, 'rgba(10,9,13,0)'); x.fillStyle = gr; x.beginPath(); x.arc(cx, cy, r, 0, 6.283); x.fill(); };
      blot(64, 64, 34, 0.9);
      for (let k = 0; k < 9; k++) { const a = k * 0.7 + 0.3, d = 18 + (k * 37 % 19); blot(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 10 + (k * 13 % 9), 0.85); }
      for (let k = 0; k < 26; k++) { const a = k * 2.39, d = 34 + (k * 29 % 26); blot(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + (k % 4), 0.8); }   // droplets
      return new THREE.CanvasTexture(c);
    })();
    this.oilMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.15, metalness: 0.4, polygonOffset: true, polygonOffsetFactor: -4 }), 256);
    this.oilMesh.count = 0; this.oilMesh.frustumCulled = false; this.oilMesh.renderOrder = 1; scene.add(this.oilMesh);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._v = new THREE.Vector3();
  }

  /** race: the current race or null; world for the oil and the ground height */
  update(dt, race, world) {
    // oil: redraw when the patches change
    const oil = world.oil, n = Math.min(oil.length, 256);
    if (n !== this.oilMesh.count) {
      for (let k = 0; k < n; k++) {
        const o = oil[k]; this._q.setFromAxisAngle(this._v.set(0, 1, 0), k * 2.3); this._s.set(o.r * (1 + (k % 3) * 0.12), 1, o.r);
        this._m.compose(this._v.set(o.x, world.heightAt(o.x, o.z) + 0.03, o.z), this._q, this._s); this.oilMesh.setMatrixAt(k, this._m);
      }
      this.oilMesh.count = n; this.oilMesh.instanceMatrix.needsUpdate = true;
    }
    if (dt <= 0) return;
    // smoke from each failed car
    for (const b of race?.bots ?? []) {
      const f = b.failed; if (!f) continue;
      const age = f.t, rate = age < 6 ? 70 : age < 20 ? 14 : 4;          // pouring, then smouldering
      b._smk = (b._smk || 0) + rate * dt;
      const v = b.vehicle, p = v.body.position, back = v.body.localDir({ x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: 0 }), L = v.config.body.dimensions.length / 2;
      while (b._smk >= 1) {
        b._smk -= 1;
        const k = this.i * 3, j = this.i; this.i = (this.i + 1) % N;
        this.pos[k] = p.x + back.x * L * 0.9 + (Math.random() - 0.5) * 0.6; this.pos[k + 1] = p.y + 0.3; this.pos[k + 2] = p.z + back.z * L * 0.9 + (Math.random() - 0.5) * 0.6;
        const vel = v.body.velocity;
        this.vel[k] = vel.x * 0.3 + (Math.random() - 0.5) * 1.2; this.vel[k + 1] = 0.6 + Math.random() * 0.9; this.vel[k + 2] = vel.z * 0.3 + (Math.random() - 0.5) * 1.2;
        const heavy = age < 6 ? 1 : 0.45, life = 2.5 + Math.random() * 3 * heavy;
        this.life[j] = this.max[j] = life; this.size[j] = (0.5 + Math.random() * 0.5) * (0.6 + heavy * 0.6); this.peak[j] = 0.3 + 0.35 * heavy;
        const g = 0.55 + Math.random() * 0.12;                              // oil smoke: blue-grey
        this.col[j * 4] = g * 0.78; this.col[j * 4 + 1] = g * 0.86; this.col[j * 4 + 2] = Math.min(1, g * 1.28);
        this.live = N;
      }
    }
    if (!this.live) return;
    let alive = 0;
    const P = this.pos, V = this.vel, C = this.col, Lf = this.life, Z = this.size, damp = Math.exp(-0.9 * dt);
    for (let j = 0; j < N; j++) {
      if (Lf[j] <= 0) { C[j * 4 + 3] = 0; continue; }
      alive++; Lf[j] -= dt;
      const k = j * 3;
      V[k] = V[k] * damp + 0.6 * dt; V[k + 1] = V[k + 1] * damp + 0.25 * dt; V[k + 2] *= damp;   // a light breeze, and it rises
      P[k] += V[k] * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += V[k + 2] * dt;
      Z[j] += dt * 1.1;
      const t = Math.max(0, Lf[j] / this.max[j]);
      C[j * 4 + 3] = Math.min(1, t * 1.6) * Math.min(1, (1 - t) * 6) * this.peak[j];
    }
    this.live = alive ? N : 0;
    const g = this.points.geometry; g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.attributes.size.needsUpdate = true;
  }
}
