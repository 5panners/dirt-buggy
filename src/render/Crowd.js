// The grandstand crowd. People sit in their seats until a car comes by, then jump up and wave their arms, the cheer
// following the car along the stand. If you win they all go wild: bigger jumps, arms and flags going, confetti.
// Everything is instanced (bodies, heads, arms, confetti); positions are in the stand's own frame (+x faces the track,
// z runs along it).
import * as THREE from 'three';

const SEAT_COLS = [0xc1272d, 0xf2f2f2, 0x1f4e9c], SKIN = [0xf1c9a5, 0xd9a77a, 0xa9714b, 0x6e4630];
const CONFETTI = 900, WIN_SECONDS = 25, LEAD = 1.0;   // LEAD: how many seconds early they react to a car coming
const pick = (a) => a[(Math.random() * a.length) | 0];
const SHIRTS = ['#1d2a44', '#2b2b2d', '#e8e8e4', '#f2efe6', '#3c5a7a', '#5b6b3a', '#8a8a86', '#c9b48a', '#24406e', '#d8c33a', '#e07a2c', '#4a3b5c', '#2f6f6a', '#6d2a3a', '#7d9cc0', '#a7b59a', '#383c44'];
const SKINS = ['#f3d1b5', '#eac0a0', '#d9a77a', '#c08a62', '#a9714b', '#8a5a3b', '#6e4630', '#4e3222'];

/** who turns up: about half the seats, fullest low down and near the middle (the finish line), with friends in groups and gaps */
function fill(seats) {
  const zMax = Math.max(...seats.map((s) => Math.abs(s[2]))) || 1, yMin = Math.min(...seats.map((s) => s[1])), yMax = Math.max(...seats.map((s) => s[1]));
  const out = []; let run = 0, on = true;
  for (const s of seats) {
    const edge = Math.abs(s[2]) / zMax, high = (s[1] - yMin) / (yMax - yMin || 1);
    const want = 0.7 - 0.35 * edge * edge - 0.15 * high;
    if (--run <= 0) { on = Math.random() < want; run = on ? 2 + ((Math.random() * 6) | 0) : 1 + ((Math.random() * 3) | 0); }
    if (on) out.push(s);
  }
  return out;
}

export class Crowd {
  /** group = the stand's group; seats = [[x, y, z]] (the top of the step each person is on) */
  constructor(group, stand, seats, { dressed = false } = {}) {
    this.group = group; this.stand = stand; this.t = 0; this.winT = 0; this.level = 0;
    if (dressed) seats = fill(seats);                       // the full grandstand: a good crowd, but not a sell-out
    this.people = seats.map(([x, y, z]) => ({ x, y, z, phase: Math.random() * 6.283, rate: 7 + Math.random() * 4, keen: 0.6 + Math.random() * 0.4, e: 0, flag: Math.random() < 0.06 }));
    const n = this.people.length;
    const mesh = (geo, count, mat = new THREE.MeshStandardMaterial({ roughness: 0.8 })) => { const m = new THREE.InstancedMesh(geo, mat, count); m.frustumCulled = false; group.add(m); return m; };
    this.bodies = mesh(new THREE.BoxGeometry(0.35, 0.65, 0.45), n);
    this.heads = mesh(new THREE.BoxGeometry(0.26, 0.28, 0.26), n);
    const arm = new THREE.BoxGeometry(0.11, 0.55, 0.11); arm.translate(0, 0.26, 0);      // hinged at the shoulder
    this.arms = mesh(arm, n * 2);
    const flagGeo = new THREE.BoxGeometry(0.04, 0.5, 0.7); flagGeo.translate(0, 0.95, 0.35);
    this.flags = mesh(flagGeo, n);
    const c = new THREE.Color();
    this.people.forEach((p, i) => {
      if (dressed) c.setStyle(Math.random() < 0.2 ? pick(['#b3262b', '#c8322e']) : pick(SHIRTS)).offsetHSL(0, 0, (Math.random() - 0.5) * 0.06);   // what a crowd wears
      else { c.setHSL(Math.random(), 0.5 + Math.random() * 0.4, 0.35 + Math.random() * 0.35); if (Math.random() < 0.3) c.setHex(pick(SEAT_COLS)); }
      this.bodies.setColorAt(i, c); this.arms.setColorAt(i * 2, c); this.arms.setColorAt(i * 2 + 1, c);
      this.heads.setColorAt(i, dressed ? c.setStyle(pick(SKINS)) : c.setHex(pick(SKIN)));
      this.flags.setColorAt(i, c.setHex(pick([0xffc20e, 0xc1272d, 0xffffff, 0x1f4e9c])));
    });
    // confetti: falls in front of the stand and over the road beside it
    this.confetti = mesh(new THREE.PlaneGeometry(0.16, 0.1), CONFETTI, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    this.bits = Array.from({ length: CONFETTI }, (_, i) => { this.confetti.setColorAt(i, c.setHSL(Math.random(), 0.9, 0.6)); return this._bit({}, true); });
    this.confetti.visible = false;
    this._o = new THREE.Object3D(); this._o.rotation.order = 'XYZ';
    this._pose(true);
  }

  _bit(b, first) {
    b.x = -3 + Math.random() * 22; b.z = (Math.random() - 0.5) * Math.min(90, this.stand.len);
    b.y = first ? 6 + Math.random() * 18 : 14 + Math.random() * 8;
    b.vy = 1.4 + Math.random() * 1.6; b.spin = 3 + Math.random() * 8; b.a = Math.random() * 6.283;
    return b;
  }

  /** you won: the whole stand goes wild */
  win() { this.winT = WIN_SECONDS; for (const b of this.bits) this._bit(b, true); this.confetti.visible = true; }
  calm() { this.winT = 0; this.confetti.visible = false; }

  /** cars = vehicles. Returns how loud the crowd should be, 0..1 */
  update(dt, cars) {
    this.t += dt; this.winT = Math.max(0, this.winT - dt);
    const { x, z, dirx, dirz, len } = this.stand, near = [];
    for (const v of cars) {
      const dx = v.body.position.x - x, dz = v.body.position.z - z, u = dx * dirx + dz * dirz, along = -dx * dirz + dz * dirx;
      if (u < -5 || u > 45 || v.speed <= 2) continue;
      const vel = v.body.velocity, run = vel ? -vel.x * dirz + vel.z * dirx : 0, loud = Math.min(1, 0.35 + v.speed / 28) * Math.min(1, (45 - u) / 20);
      // people where the car is, and where it will be shortly, so they're up and cheering as it arrives
      for (const ahead of [0, LEAD / 2, LEAD]) { const at = along + run * ahead; if (Math.abs(at) < len / 2 + 25) near.push([at, loud]); }
    }
    const wild = this.winT > 0 ? Math.min(1, this.winT / 3) : 0;
    let moving = wild > 0, total = 0;
    for (const p of this.people) {
      let target = wild;
      for (const [along, s] of near) target = Math.max(target, s * p.keen * Math.max(0, 1 - Math.abs(p.z - along) / 22));
      p.e += (target - p.e) * Math.min(1, dt * (target > p.e ? 8 : 1.4));
      if (p.e > 0.01) moving = true;
      total += p.e;
    }
    if (moving || this._moving) this._pose(false, wild);
    this._moving = moving;
    if (this.confetti.visible) this._fall(dt);
    if (this.winT === 0 && this.confetti.visible && this.bits.every((b) => b.y <= 0.1)) this.confetti.visible = false;
    this.level = wild > 0 ? wild : Math.min(0.5, (total / this.people.length) * 3);
    return this.level;
  }

  _pose(first, wild = 0) {
    const o = this._o, t = this.t;
    const put = (m, i, px, py, pz, rx = 0, s = 1) => { o.position.set(px, py, pz); o.rotation.set(rx, 0, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); };
    this.people.forEach((p, i) => {
      const e = p.e, up = Math.min(1, e * 2.5);                                     // standing up comes first
      const jump = Math.abs(Math.sin(t * p.rate * (1 + wild * 0.35) + p.phase)) * e * (0.35 + wild * 0.55);
      const y = p.y + up * 0.22 + jump, zz = p.z + (wild ? Math.sin(t * 3 + p.phase) * 0.18 * wild : 0);
      put(this.bodies, i, p.x, y + 0.33, zz);
      put(this.heads, i, p.x, y + 0.81, zz);
      for (const side of [-1, 1]) {
        const wave = Math.sin(t * p.rate * 1.3 + p.phase + side) * (0.25 + wild * 0.5);
        const angle = side * (Math.PI - up * (Math.PI - 0.45 - wave));           // hanging down -> raised in a V and waving
        put(this.arms, i * 2 + (side > 0 ? 1 : 0), p.x, y + 0.6, zz + side * 0.28, angle);
      }
      put(this.flags, i, p.x + 0.1, y + 0.55, zz, Math.sin(t * 6 + p.phase) * 0.5 * e, p.flag && (e > 0.35) ? 1 + wild * 0.5 : 0);
    });
    for (const m of [this.bodies, this.heads, this.arms, this.flags]) m.instanceMatrix.needsUpdate = true;
    if (first) this.confetti.instanceMatrix.needsUpdate = true;
  }

  _fall(dt) {
    const o = this._o;
    this.bits.forEach((b, i) => {
      if (b.y > 0.1) { b.y -= b.vy * dt; b.a += b.spin * dt; b.x += Math.sin(b.a * 0.4) * dt; }
      else if (this.winT > 6) this._bit(b, false);
      o.position.set(b.x, b.y, b.z); o.rotation.set(b.a, b.a * 0.7, 0); o.scale.setScalar(b.y > 0.1 ? 1 : 0); o.updateMatrix();
      this.confetti.setMatrixAt(i, o.matrix);
    });
    this.confetti.instanceMatrix.needsUpdate = true;
  }
}
