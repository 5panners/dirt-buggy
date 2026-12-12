// The track editor: everything about a circuit, laid out on a plan and a height profile, then driven.
//
//   Plan (the big view, drawn as on the circuit cards):  drag a control point to move it (Shift snaps to 5 m), drag
//   empty ground to pan, scroll to zoom, Shift-drag a box to select several, double-click to add a point (it joins the
//   nearest part of the loop), right-click or Delete removes one. Drag a feature's tab or the grandstand along the lap.
//   Click a crossroads marker to make it flat, or a jump one way or the other.
//   Profile (along the bottom): the lap's height; drag a point's dot up and down, or its banking bar in the lane below.
//   Inspector (the right): the track, the selected points, barriers, humps and jumps, scenery, shape tools and files.
//
// Every change can be undone (Cmd/Ctrl-Z, Shift-Cmd-Z to redo). Save keeps it in this browser; Drive saves and goes.
import { SURFACE_CHOICES, FEATURE_TYPES, BARRIER_STYLES, STAND_TYPES, TEMPLATES, normalise, newId, saveSpec, deleteSpec, loadSpecs, templateSpec, randomSpec } from '../world/custom.js';
import { featureProfile } from '../world/roadcourses.js';
import { TrackPreview } from './TrackPreview.js';

const SURF_COL = { Asphalt: '#4b4e54', Concrete: '#8f8c84', Dirt: '#8a4f2c', Gravel: '#9a9083', Sand: '#cdb47c', Snow: '#e9eef3', Ice: '#b9d4e4' };
const FEAT_COL = { hump: '#ffc20e', dip: '#58b4ff', tabletop: '#ff8a2a', kicker: '#ff4d4d', whoops: '#c88bff', rough: '#9ee06a' };
const SPACING = 2;                                        // metres between the resampled points the editor works on
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cr = (a, b, c, d, t) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtLen = (m) => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`);

/**
 * The loop through the control points (the same closed Catmull-Rom the game builds), resampled every 2 m:
 * [{ x, z, y, bank, w, seg, d, tx, tz, rx, rz, curv }] plus the distance along the lap at which each control point sits.
 */
export function traceSpec(spec) {
  const P = spec.points, N = P.length, W0 = spec.width, dense = [];
  const at = (i) => P[((i % N) + N) % N];
  for (let i = 0; i < N; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), wa = a[4] ?? W0, wb = b[4] ?? W0, wc = c[4] ?? W0, wd = d[4] ?? W0;
    for (let k = 0; k < 24; k++) { const t = k / 24; dense.push([cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t), cr(a[2], b[2], c[2], d[2], t), cr(a[3], b[3], c[3], d[3], t), cr(wa, wb, wc, wd, t), i, t]); }
  }
  const U = [], segD = new Array(N).fill(0);
  let acc = 0, total = 0, last = null;
  for (let k = 0; k <= dense.length; k++) {
    const p = dense[k % dense.length];
    if (last) { const l = Math.hypot(p[0] - last[0], p[1] - last[1]); acc += l; total += l; }
    if (k < dense.length && p[6] === 0) segD[p[5]] = total;
    if (!last || acc >= SPACING) { if (k < dense.length || !U.length) U.push({ x: p[0], z: p[1], y: p[2], bank: p[3], w: Math.max(3, p[4]), seg: p[5], t: p[6], d: total }); acc = 0; }
    last = p;
  }
  const M = U.length, L = total || 1;
  for (let i = 0; i < M; i++) {
    const a = U[(i - 1 + M) % M], b = U[(i + 1) % M], s = U[i];
    let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    s.tx = tx; s.tz = tz; s.rx = -tz; s.rz = tx;
  }
  const k = 4;                                            // signed curvature (+ = turning right) from circles through points 8 m apart
  const raw = U.map((B, i) => {
    const A = U[(i - k + M) % M], C = U[(i + k) % M];
    const ab = Math.hypot(B.x - A.x, B.z - A.z), bc = Math.hypot(C.x - B.x, C.z - B.z), ca = Math.hypot(A.x - C.x, A.z - C.z);
    return (2 * ((B.x - A.x) * (C.z - B.z) - (B.z - A.z) * (C.x - B.x))) / Math.max(1e-6, ab * bc * ca);
  });
  U.forEach((s, i) => { let sum = 0; for (let j = -3; j <= 3; j++) sum += raw[(i + j + M) % M]; s.curv = sum / 7; });
  return { U, M, L, segD };
}

/** where the loop crosses itself: [{ x, z, ia, ib, a: [dx, dz], b: [dx, dz] }] */
function crossingsOf(U) {
  const M = U.length, out = [];
  for (let i = 0; i < M; i++) for (let j = i + 15; j < M; j++) {
    if (M - j + i < 15) continue;
    const A = U[i], B = U[(i + 1) % M], C = U[j], D = U[(j + 1) % M];
    const ex = B.x - A.x, ez = B.z - A.z, fx = D.x - C.x, fz = D.z - C.z, den = ex * fz - ez * fx;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((C.x - A.x) * fz - (C.z - A.z) * fx) / den, u = ((C.x - A.x) * ez - (C.z - A.z) * ex) / den;
    if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
    const la = Math.hypot(ex, ez), lb = Math.hypot(fx, fz);
    out.push({ x: A.x + ex * t, z: A.z + ez * t, ia: i, ib: j, a: [ex / la, ez / la], b: [fx / lb, fz / lb] });
  }
  return out;
}

export class TrackEditor {
  /**
   * host: an element to fill; spec: the track to edit (a copy is made); opts:
   *   isNew      a track not yet saved (a built-in's copy, a template)
   *   onClose()  back to the cards;  onDrive(spec)  saved: drive it
   */
  constructor(host, spec, { isNew = false, onClose, onDrive } = {}) {
    this.host = host; this.onClose = onClose; this.onDrive = onDrive;
    globalThis.trackEditor = this;                        // (for poking at from the console)
    this.s = normalise(structuredClone(spec));
    this.saved = isNew ? null : JSON.stringify(this.s);
    this.hist = []; this.fut = []; this.sel = new Set(); this.tab = 'track'; this.hover = null; this.mode = 'surface';
    this.view = { cx: 0, cz: 0, k: 1 };
    this._build();
    this._recompute(true);
    this.frame();
    this._renderPanel();
    this._keys = (e) => this._onKey(e);
    addEventListener('keydown', this._keys, true);
    this._resize = () => { this._size(); this.preview?.resize(); this.draw(); };
    addEventListener('resize', this._resize);
    this.toast(isNew ? 'Editing a new track: Save keeps it, Drive tries it out' : 'Editing: changes are kept when you Save', 2600);
  }

  get dirty() { return JSON.stringify(this.s) !== this.saved; }

  destroy() {
    removeEventListener('keydown', this._keys, true);
    removeEventListener('resize', this._resize);
    this.preview?.dispose(); this.preview = null;
    this.host.innerHTML = ''; this.host.hidden = true;
  }

  // ---------------------------------------------------------------- the page
  _build() {
    this.host.hidden = false;
    this.host.innerHTML = `
      <div class="te">
        <header class="te-top">
          <button class="te-btn ghost" data-act="close" title="Back to the circuits (Esc)">← Circuits</button>
          <input class="te-name" maxlength="40" spellcheck="false" aria-label="Track name">
          <div class="te-stats"></div>
          <div class="te-acts">
            <button class="te-btn icon" data-act="undo" title="Undo (Ctrl/Cmd-Z)">↶</button>
            <button class="te-btn icon" data-act="redo" title="Redo (Shift-Ctrl/Cmd-Z)">↷</button>
            <button class="te-btn icon" data-act="frame" title="Fit the track in view (F)">⤢</button>
            <button class="te-btn" data-act="mode" title="Colour the plan by surface or by height (M)">Surface</button>
            <button class="te-btn" data-act="3d" title="Switch between the plan and a 3D model of the track (V)">3D view</button>
            <button class="te-btn" data-act="help" title="Keys and mouse (?)">?</button>
            <button class="te-btn" data-act="save" title="Save (Ctrl/Cmd-S)">Save</button>
            <button class="te-btn go" data-act="drive" title="Save and drive it (Ctrl/Cmd-Enter)">Drive ▶</button>
          </div>
        </header>
        <div class="te-main">
          <div class="te-view">
            <canvas class="te-plan"></canvas>
            <canvas class="te-3d" hidden></canvas>
            <div class="te-3dbar" hidden><button class="te-btn" data-act="fly">▶ Fly a lap</button><button class="te-btn" data-act="home">⌂ Whole track</button><span>Drag to orbit · right-drag to pan · scroll to zoom</span></div>
            <div class="te-legend"></div>
            <div class="te-tip" hidden></div>
            <div class="te-warn" hidden></div>
          </div>
          <aside class="te-side">
            <nav class="te-tabs"></nav>
            <div class="te-panel"></div>
          </aside>
        </div>
        <footer class="te-prof"><canvas></canvas><span class="te-prof-lbl">Height <b></b> · Banking</span></footer>
        <div class="te-toast" hidden></div>
        <div class="te-modal" hidden></div>
      </div>`;
    const $ = (q) => this.host.querySelector(q);
    this.el = { three: $('.te-3d'), bar3: $('.te-3dbar'), b3: $('[data-act="3d"]'), plan: $('.te-plan'), prof: $('.te-prof canvas'), panel: $('.te-panel'), tabs: $('.te-tabs'), stats: $('.te-stats'), name: $('.te-name'), tip: $('.te-tip'), toastEl: $('.te-toast'), modal: $('.te-modal'), warn: $('.te-warn'), legend: $('.te-legend'), profLbl: $('.te-prof-lbl b'), modeBtn: $('[data-act="mode"]') };
    this.el.name.value = this.s.name;
    this.el.name.oninput = () => this.change(() => { this.s.name = this.el.name.value || 'Untitled'; }, 'name');
    this.host.querySelector('.te-top').onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) this._act(b.dataset.act); };
    this.el.bar3.onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) this._act(b.dataset.act); };
    this._size();
    this._planInput();
    this._profInput();
    this.el.panel.addEventListener('input', (e) => this._panelInput(e, false));
    this.el.panel.addEventListener('change', (e) => this._panelInput(e, true));
    this.el.panel.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b) this._do(b.dataset.do, b.dataset); });
    this.el.tabs.onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { this.tab = b.dataset.tab; this._renderPanel(); } };
    this.el.warn.onclick = () => this._nextWarning();
  }

  _size() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    for (const c of [this.el.plan, this.el.prof]) {
      const r = c.getBoundingClientRect();
      c.width = Math.max(1, Math.round(r.width * dpr)); c.height = Math.max(1, Math.round(r.height * dpr));
      c._dpr = dpr; c._w = r.width; c._h = r.height;
    }
  }

  toast(msg, ms = 1800) {
    const t = this.el.toastEl; t.textContent = msg; t.hidden = false; t.classList.remove('out');
    clearTimeout(this._tt); this._tt = setTimeout(() => { t.classList.add('out'); this._tt = setTimeout(() => (t.hidden = true), 300); }, ms);
  }

  // ---------------------------------------------------------------- changes, undo
  /** apply a change (fn) as one step to undo; `merge` folds a run of the same kind of change (a slider drag) into one */
  change(fn, merge = null, { panel = false } = {}) {
    const now = performance.now();
    if (!(merge && this._merge === merge && now - this._mergeT < 1200)) { this.hist.push(JSON.stringify(this.s)); if (this.hist.length > 150) this.hist.shift(); this.fut.length = 0; }
    this._merge = merge; this._mergeT = now;
    fn();
    this._recompute();
    if (panel) this._renderPanel(); else this._syncPanel();
    this.draw();
  }
  undo() {
    if (!this.hist.length) return this.toast('Nothing to undo');
    this.fut.push(JSON.stringify(this.s)); this.s = JSON.parse(this.hist.pop()); this._merge = null;
    this._afterJump();
  }
  redo() {
    if (!this.fut.length) return this.toast('Nothing to redo');
    this.hist.push(JSON.stringify(this.s)); this.s = JSON.parse(this.fut.pop()); this._merge = null;
    this._afterJump();
  }
  _afterJump() {
    for (const i of [...this.sel]) if (i >= this.s.points.length) this.sel.delete(i);
    this.el.name.value = this.s.name;
    this._recompute(true); this._renderPanel(); this.draw();
  }

  /** the derived geometry: the traced line, crossings, stats; warnings a moment after the last change */
  _recompute(now = false) {
    this.g = traceSpec(this.s);
    this.g.cross = crossingsOf(this.g.U);
    this._stats();
    if (this.v3d) { clearTimeout(this._bt); this._bt = setTimeout(() => this.preview?.build(this.s, this.g), now ? 0 : 140); }
    clearTimeout(this._wt);
    if (now) this._warnings(); else this._wt = setTimeout(() => { this._warnings(); this.draw(); }, 160);
  }

  _stats() {
    const { U, M, L } = this.g;
    let corners = 0, inC = false, tight = 0, climb = 0, steep = 0;
    for (let i = 0; i < M; i++) {
      const c = Math.abs(U[i].curv), t = c > 1 / 80;
      if (t && !inC) corners++; inC = t; tight = Math.max(tight, c);
      const n = U[(i + 1) % M], dy = n.y - U[i].y; if (dy > 0) climb += dy;
      steep = Math.max(steep, Math.abs(dy) / Math.max(0.5, Math.hypot(n.x - U[i].x, n.z - U[i].z)));
    }
    if (inC && Math.abs(U[0].curv) > 1 / 80 && corners > 1) corners--;
    const ys = U.map((s) => s.y), xs = U.map((s) => s.x), zs = U.map((s) => s.z);
    this.st = { L, corners, rmin: tight ? 1 / tight : Infinity, rise: Math.max(...ys) - Math.min(...ys), climb, steep, cross: this.g.cross.length, span: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) };
    const chip = (v, l, cls = '') => `<span class="${cls}"><b>${v}</b>${l}</span>`;
    this.el.stats.innerHTML = chip(fmtLen(L), 'length') + chip(corners, 'corners') + chip(this.st.rmin === Infinity ? '–' : `${Math.round(this.st.rmin)} m`, 'tightest', this.st.rmin < 14 ? 'bad' : '') +
      chip(`${this.st.rise.toFixed(1)} m`, 'height range') + chip(`${Math.round(steep * 100)}%`, 'steepest', steep > 0.25 ? 'bad' : '') + chip(this.st.cross, this.st.cross === 1 ? 'crossing' : 'crossings') + chip(this.s.points.length, 'points');
  }

  /** things that will drive badly or not build: too tight, the road over itself, points on top of each other, too big */
  _warnings() {
    const { U, M, segD } = this.g, W = [], near = (x, z, r) => this.g.cross.some((c) => Math.hypot(c.x - x, c.z - z) < r);
    let lastTight = -99;
    for (let i = 0; i < M; i++) if (Math.abs(U[i].curv) > 1 / 12 && i - lastTight > 10) { lastTight = i; W.push({ x: U[i].x, z: U[i].z, msg: `Very tight bend (${Math.round(1 / Math.abs(U[i].curv))} m radius): the cars can't get round` }); }
    const step = 2, seen = [];
    for (let i = 0; i < M; i += step) for (let j = i + 20; j < M; j += step) {
      if (M - j + i < 20) continue;
      const a = U[i], b = U[j], d = Math.hypot(a.x - b.x, a.z - b.z), lim = (a.w + b.w) / 2 + 3;
      if (d < lim && !near((a.x + b.x) / 2, (a.z + b.z) / 2, (a.w + b.w) * 1.6) && !seen.some((p) => Math.hypot(p.x - a.x, p.z - a.z) < 30)) {
        seen.push(a); W.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, msg: 'Two parts of the track run into each other here' });
      }
    }
    const P = this.s.points;
    P.forEach((p, i) => { const q = P[(i + 1) % P.length]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 2.5) W.push({ x: p[0], z: p[1], msg: `Points ${i + 1} and ${(i + 1) % P.length + 1} are almost on top of each other` }); });
    if (this.st.span > 1600) W.push({ x: U[0].x, z: U[0].z, msg: `The track spans ${Math.round(this.st.span)} m: over 1.6 km it gets slow to load` });
    if (this.st.steep > 0.35) { const i = U.findIndex((s, k) => Math.abs(U[(k + 1) % M].y - s.y) / SPACING > 0.35); if (i >= 0) W.push({ x: U[i].x, z: U[i].z, msg: `A ${Math.round(this.st.steep * 100)}% slope: steeper than the cars can climb` }); }
    void segD;
    this.warns = W;
    const w = this.el.warn;
    w.hidden = !W.length;
    if (W.length) w.innerHTML = `<b>⚠ ${W.length}</b> ${esc(W[(this._wi ?? 0) % W.length].msg)}${W.length > 1 ? ' <i>(click for the next)</i>' : ''}`;
  }
  _nextWarning() {
    if (!this.warns?.length) return;
    this._wi = ((this._wi ?? -1) + 1) % this.warns.length;
    const w = this.warns[this._wi];
    this.view.cx = w.x; this.view.cz = w.z; this.view.k = Math.max(this.view.k, 2.2);
    this._warnings(); this.draw();
  }

  // ---------------------------------------------------------------- view (as on the cards: z across, x up)
  toScreen(x, z) { const v = this.view, c = this.el.plan; return [(z - v.cz) * v.k + c._w / 2, -(x - v.cx) * v.k + c._h / 2]; }
  toWorld(sx, sy) { const v = this.view, c = this.el.plan; return [v.cx - (sy - c._h / 2) / v.k, v.cz + (sx - c._w / 2) / v.k]; }
  frame() {
    const { U } = this.g, xs = U.map((s) => s.x), zs = U.map((s) => s.z), c = this.el.plan, pad = 40;
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), m = Math.max(...U.map((s) => s.w)) / 2 + 30;
    this.view.cx = (x0 + x1) / 2; this.view.cz = (z0 + z1) / 2;
    this.view.k = Math.min((c._w - pad * 2) / (z1 - z0 + 2 * m), (c._h - pad * 2) / (x1 - x0 + 2 * m));
    this.draw();
  }

  // ---------------------------------------------------------------- drawing
  draw() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this._drawPlan(); this._drawProfile(); });
  }

  _drawPlan() {
    const c = this.el.plan, g = c.getContext('2d'), v = this.view, W = c._w, H = c._h, S = this.s, { U, M } = this.g;
    g.setTransform(c._dpr, 0, 0, c._dpr, 0, 0);
    const bg = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.75);
    bg.addColorStop(0, '#3f6a2d'); bg.addColorStop(1, '#22401a'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // grid: 10 m and 50 m lines, fading in as you zoom
    const grid = (step, a) => {
      if (step * v.k < 7) return;
      g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = 1; g.beginPath();
      const [xa, za] = this.toWorld(0, H), [xb, zb] = this.toWorld(W, 0);
      for (let z = Math.floor(za / step) * step; z <= zb; z += step) { const [sx] = this.toScreen(0, z); g.moveTo(sx, 0); g.lineTo(sx, H); }
      for (let x = Math.floor(xa / step) * step; x <= xb; x += step) { const [, sy] = this.toScreen(x, 0); g.moveTo(0, sy); g.lineTo(W, sy); }
      g.stroke();
    };
    grid(10, 0.045); grid(50, 0.09);
    const P = (s, lat) => this.toScreen(s.x + s.rx * lat, s.z + s.rz * lat);

    this._drawStand(g);
    // barriers: dashed (tyres) or solid (concrete), left out on the inside of corners too tight for them, as in the game
    for (const [side, b] of [[1, S.barriers.right], [-1, S.barriers.left]]) {
      if (!b || b.style === 'none') continue;
      g.lineWidth = Math.max(1.5, (b.style === 'concrete' ? 0.5 : 0.8) * v.k); g.strokeStyle = b.style === 'concrete' ? '#d9d6cf' : '#1b1b1b';
      g.setLineDash(b.style === 'tyrewall' ? [Math.max(2, 2 * v.k), Math.max(2, 2 * v.k)] : []);
      g.beginPath(); let pen = false;
      for (let i = 0; i <= M; i++) {
        const s = U[i % M], off = s.w / 2 + b.offset, inside = Math.sign(s.curv) === side && Math.abs(s.curv) > 1 / (off + 6);
        if (inside) { pen = false; continue; }
        const [x, y] = P(s, off * side); if (pen) g.lineTo(x, y); else g.moveTo(x, y); pen = true;
      }
      g.stroke(); g.setLineDash([]);
      if (b.fence) { g.strokeStyle = 'rgba(160,200,255,0.35)'; g.lineWidth = Math.max(1, 0.3 * v.k); g.stroke(); }
    }
    // the road: an outline, then the surface (or height colours), quad by quad
    const hMin = Math.min(...U.map((s) => s.y)), hMax = Math.max(...U.map((s) => s.y)), hs = Math.max(1, hMax - hMin);
    g.lineJoin = 'round';
    const strip = (pad, fill) => {
      for (let i = 0; i < M; i++) {
        const a = U[i], b = U[(i + 1) % M];
        const [x1, y1] = P(a, -a.w / 2 - pad), [x2, y2] = P(a, a.w / 2 + pad), [x3, y3] = P(b, b.w / 2 + pad), [x4, y4] = P(b, -b.w / 2 - pad);
        g.fillStyle = fill(a); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.lineTo(x4, y4); g.closePath(); g.fill();
        if (v.k < 3) { g.strokeStyle = g.fillStyle; g.lineWidth = 0.6; g.stroke(); }    // close hairline gaps between quads
      }
    };
    strip(Math.max(1.2, 3 / v.k), () => 'rgba(10,8,6,0.55)');
    strip(0, this.mode === 'height' ? (s) => heightCol((s.y - hMin) / hs) : () => SURF_COL[S.surface]);
    if (S.kerbs === 'painted' && S.surface !== 'Dirt' && v.k > 0.6) {                   // white edge lines
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = Math.max(1, 0.15 * v.k);
      for (const side of [-1, 1]) { g.beginPath(); for (let i = 0; i <= M; i++) { const s = U[i % M], [x, y] = P(s, side * (s.w / 2 - 0.3)); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
    }
    // features along the road
    for (const [fi, f] of S.features.entries()) {
      const pr = featureProfile(f), i0 = Math.round(f.at * this.g.L / SPACING), n = Math.max(1, Math.round(pr.len / SPACING)), col = FEAT_COL[f.type];
      for (let k = 0; k < n; k++) {
        const a = U[(i0 + k) % M], b = U[(i0 + k + 1) % M], h = pr.h(k * SPACING, 0) / Math.max(0.3, Math.abs(f.height));
        const [x1, y1] = P(a, -a.w / 2), [x2, y2] = P(a, a.w / 2), [x3, y3] = P(b, b.w / 2), [x4, y4] = P(b, -b.w / 2);
        g.fillStyle = col; g.globalAlpha = 0.25 + 0.55 * clamp(Math.abs(h), 0, 1);
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.lineTo(x4, y4); g.closePath(); g.fill();
      }
      g.globalAlpha = 1;
      const s = U[i0 % M], [tx, ty] = P(s, s.w / 2 + 6 / v.k + 4);
      this._chip(g, tx, ty, `${f.name || FEATURE_TYPES[f.type]}`, col, this.selFeat === fi || this.hover?.feat === fi);
      (this._featHits ||= [])[fi] = [tx, ty];
    }
    if (this._featHits) this._featHits.length = S.features.length;
    // start line and arrows showing the way round
    { const s = U[0], [x1, y1] = P(s, -s.w / 2), [x2, y2] = P(s, s.w / 2), n = 8;
      g.lineWidth = Math.max(3, 1.6 * v.k);
      for (let k = 0; k < n; k++) { g.strokeStyle = k % 2 ? '#111' : '#fff'; g.beginPath(); g.moveTo(x1 + (x2 - x1) * k / n, y1 + (y2 - y1) * k / n); g.lineTo(x1 + (x2 - x1) * (k + 1) / n, y1 + (y2 - y1) * (k + 1) / n); g.stroke(); } }
    const every = Math.max(8, Math.round(70 / SPACING / Math.min(2, Math.max(0.5, v.k))));
    g.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 6; i < M; i += every) {
      const s = U[i], [x, y] = this.toScreen(s.x, s.z), [fx, fy] = this.toScreen(s.x + s.tx, s.z + s.tz), ang = Math.atan2(fy - y, fx - x), r = clamp(s.w * v.k * 0.22, 3, 9);
      g.save(); g.translate(x, y); g.rotate(ang); g.beginPath(); g.moveTo(r, 0); g.lineTo(-r * 0.7, r * 0.75); g.lineTo(-r * 0.3, 0); g.lineTo(-r * 0.7, -r * 0.75); g.closePath(); g.fill(); g.restore();
    }
    // crossroads: flat, or a jump (the arrow shows which way flies over)
    this._crossHits = this.g.cross.map((c) => {
      const [x, y] = this.toScreen(c.x, c.z), j = this._jumpBranch(c);
      g.fillStyle = j ? '#ff4d4d' : 'rgba(20,20,20,0.8)'; g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.font = '700 13px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (j) { const [ax, ay] = this.toScreen(c.x + j[0], c.z + j[1]), a = Math.atan2(ay - y, ax - x); g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(7, 0); g.lineTo(-4, 5); g.lineTo(-4, -5); g.closePath(); g.fill(); g.restore(); }
      else g.fillText('✕', x, y + 1);
      return [x, y];
    });
    // warnings
    const t = performance.now() / 1000;
    for (const w of this.warns ?? []) { const [x, y] = this.toScreen(w.x, w.z); g.strokeStyle = `rgba(255,70,60,${0.55 + 0.35 * Math.sin(t * 5)})`; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 16, 0, Math.PI * 2); g.stroke(); }
    if (this.warns?.length) this.draw();                                      // keep them pulsing
    // where the profile's cursor is
    if (this._profD != null) { const s = U[Math.round(this._profD / SPACING) % M], [x, y] = this.toScreen(s.x, s.z); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); }
    // control points
    const showNum = v.k > 0.25, drawn = [];
    S.points.forEach((p, i) => {
      const [x, y] = this.toScreen(p[0], p[1]), sel = this.sel.has(i), hov = this.hover?.pt === i, r = sel ? 7.5 : 6;
      g.beginPath(); g.arc(x, y, r + (hov ? 2 : 0), 0, Math.PI * 2);
      g.fillStyle = sel ? '#ffc20e' : i === 0 ? '#fff' : 'rgba(255,255,255,0.85)'; g.fill();
      g.lineWidth = 2; g.strokeStyle = i === 0 ? '#111' : 'rgba(0,0,0,0.65)'; g.stroke();
      if (i === 0) { g.beginPath(); g.arc(x, y, r + 5, 0, Math.PI * 2); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
      if (showNum && (sel || hov || i === 0 || !drawn.some(([a, b]) => Math.hypot(a - x, b - y) < 30))) {   // labels that would sit on each other are left out
        drawn.push([x, y]);
        g.font = '700 12px "Barlow Condensed", sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
        const full = sel || hov || v.k > 2.2, lbl = full ? `${i + 1}${p[2] ? ` · ${p[2] > 0 ? '+' : ''}${p[2].toFixed(1)} m` : ''}${p[3] ? ` · ${p[3]}°` : ''}` : `${i + 1}`;
        g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.strokeText(lbl, x + r + 4, y - 9); g.fillStyle = sel ? '#ffc20e' : '#fff'; g.fillText(lbl, x + r + 4, y - 9);
      }
    });
    if (this.box) { const [a, b, cx, d] = this.box; g.fillStyle = 'rgba(255,194,14,0.12)'; g.strokeStyle = '#ffc20e'; g.lineWidth = 1; g.fillRect(Math.min(a, cx), Math.min(b, d), Math.abs(cx - a), Math.abs(d - b)); g.strokeRect(Math.min(a, cx), Math.min(b, d), Math.abs(cx - a), Math.abs(d - b)); }
    // scale bar
    const nice = [5, 10, 20, 50, 100, 200, 500, 1000].find((m) => m * v.k > 70) ?? 1000;
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(12, H - 30, nice * v.k + 16, 20); g.fillStyle = '#fff'; g.fillRect(20, H - 18, nice * v.k, 3);
    g.font = '700 12px "Barlow Condensed", sans-serif'; g.textAlign = 'left'; g.fillText(fmtLen(nice), 22, H - 23);
    this.el.legend.innerHTML = this.mode === 'height' ? `<i style="background:linear-gradient(90deg,${[0, 0.25, 0.5, 0.75, 1].map(heightCol).join(',')})"></i><span>${hMin.toFixed(1)} m</span><span>${hMax.toFixed(1)} m</span>` : '';
    this.el.legend.hidden = this.mode !== 'height';
  }

  _chip(g, x, y, text, col, hi) {
    g.font = '700 12px "Barlow Condensed", sans-serif'; const w = g.measureText(text).width + 12;
    g.fillStyle = hi ? col : 'rgba(15,12,10,0.85)'; g.strokeStyle = col; g.lineWidth = 1.5;
    g.beginPath(); g.roundRect(x - w / 2, y - 9, w, 18, 5); g.fill(); g.stroke();
    g.fillStyle = hi ? '#111' : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y + 1);
  }

  /** the grandstand's footprint, worked out as the game places it */
  _standRect() {
    const st = this.s.scenery.stand, { U, M } = this.g;
    if (st.type === 'none') return null;
    const s0 = U[Math.round(((st.at % 1) + 1) % 1 * M) % M], cx = U.reduce((a, s) => a + s.x, 0) / M, cz = U.reduce((a, s) => a + s.z, 0) / M;
    const offs = [this.s.barriers.left, this.s.barriers.right].filter((b) => b.style !== 'none').map((b) => b.offset), outer = offs.length ? Math.max(...offs) : 8;
    const side = st.side === 'right' ? 1 : st.side === 'left' ? -1 : Math.sign((s0.x - cx) * s0.rx + (s0.z - cz) * s0.rz) || 1, dist = s0.w / 2 + outer + 8;
    const len = clamp(st.length || 120, 30, 300), depth = st.type === 'modern' ? 19 : 13;
    const ox = s0.x + s0.rx * side * dist, oz = s0.z + s0.rz * side * dist, ux = s0.rx * side, uz = s0.rz * side;   // u: away from the track
    const corner = (a, b) => [ox + ux * a + s0.tx * b, oz + uz * a + s0.tz * b];
    return { pts: [corner(-1, -len / 2), corner(depth, -len / 2), corner(depth, len / 2), corner(-1, len / 2)], mid: corner(depth / 2, 0), s0 };
  }
  _drawStand(g) {
    const r = this._standRect(); this._standHit = null;
    if (!r) return;
    const pts = r.pts.map(([x, z]) => this.toScreen(x, z)), hi = this.hover?.stand || this._drag?.stand;
    g.fillStyle = hi ? 'rgba(255,194,14,0.35)' : 'rgba(205,200,190,0.55)'; g.strokeStyle = hi ? '#ffc20e' : 'rgba(255,255,255,0.8)'; g.lineWidth = 1.5;
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1;                   // the rows
    for (let k = 1; k < 6; k++) { const t = k / 6, a = lerp2(pts[0], pts[1], t), b = lerp2(pts[3], pts[2], t); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
    const [mx, my] = this.toScreen(...r.mid);
    this._chip(g, mx, my, '▦ Grandstand', '#cfcac0', hi);
    this._standHit = [mx, my];
  }

  _drawProfile() {
    const c = this.el.prof, g = c.getContext('2d'), W = c._w, H = c._h, { U, M, L, segD } = this.g, S = this.s;
    g.setTransform(c._dpr, 0, 0, c._dpr, 0, 0);
    g.fillStyle = '#17110c'; g.fillRect(0, 0, W, H);
    const lane = 30, top = 14, bot = H - lane - 18, ys = U.map((s) => s.y);
    let lo = Math.min(...ys), hi = Math.max(...ys); if (hi - lo < 6) { const m = (hi + lo) / 2; lo = m - 3; hi = m + 3; }
    const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
    const X = (d) => 46 + (d / L) * (W - 60), Y = (y) => bot - ((y - lo) / (hi - lo)) * (bot - top), BY = (b) => H - 8 - (b / 30) * (lane - 4);
    this._profMap = { X, Y, BY, lo, hi, top, bot, W, H, lane };
    g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1; g.fillStyle = 'rgba(255,255,255,0.45)'; g.font = '600 11px "Barlow Condensed", sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
    const ystep = [1, 2, 5, 10, 20, 50].find((s) => (hi - lo) / s < 6) ?? 100;
    for (let y = Math.ceil(lo / ystep) * ystep; y <= hi; y += ystep) { g.beginPath(); g.moveTo(46, Y(y)); g.lineTo(W - 14, Y(y)); g.stroke(); g.fillText(`${y} m`, 40, Y(y)); }
    for (const f of S.features) { const x0 = X(f.at * L), x1 = X(Math.min(L, f.at * L + f.length)); g.fillStyle = FEAT_COL[f.type] + '30'; g.fillRect(x0, top, Math.max(2, x1 - x0), bot - top); }
    // the height, with the features' shape added
    const fh = (d) => { let h = 0; for (const f of S.features) { const u = ((d - f.at * L) % L + L) % L, pr = featureProfile(f); if (u < pr.len) h += pr.h(u, 0); } return h; };
    g.beginPath(); g.moveTo(X(0), bot);
    for (let i = 0; i <= M; i++) { const s = U[i % M], d = i === M ? L : s.d; g.lineTo(X(d), Y(s.y + fh(d))); }
    g.lineTo(X(L), bot); g.closePath();
    const grad = g.createLinearGradient(0, top, 0, bot); grad.addColorStop(0, 'rgba(255,194,14,0.45)'); grad.addColorStop(1, 'rgba(255,194,14,0.04)'); g.fillStyle = grad; g.fill();
    g.beginPath(); for (let i = 0; i <= M; i++) { const s = U[i % M], d = i === M ? L : s.d; g[i ? 'lineTo' : 'moveTo'](X(d), Y(s.y + fh(d))); } g.strokeStyle = '#ffc20e'; g.lineWidth = 2; g.stroke();
    // banking lane
    g.fillStyle = 'rgba(255,255,255,0.04)'; g.fillRect(46, H - lane - 6, W - 60, lane);
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.textAlign = 'right'; g.fillText('bank', 40, H - lane / 2 - 6);
    g.beginPath(); for (let i = 0; i <= M; i++) { const s = U[i % M], d = i === M ? L : s.d; g[i ? 'lineTo' : 'moveTo'](X(d), BY(s.bank)); } g.strokeStyle = 'rgba(120,200,255,0.8)'; g.lineWidth = 1.5; g.stroke();
    // control points: a dot on the height line, a bar in the banking lane
    this._profPts = S.points.map((p, i) => {
      const x = X(segD[i]), y = Y(p[2] + fh(segD[i])), by = BY(p[3]), sel = this.sel.has(i), hov = this.hover?.ppt === i;
      g.fillStyle = sel ? '#ffc20e' : '#fff'; g.beginPath(); g.arc(x, y, sel || hov ? 6 : 4.5, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = sel ? '#ffc20e' : 'rgba(120,200,255,0.9)'; g.fillRect(x - 3, by, 6, H - 8 - by + 1);
      return [x, y, by];
    });
    if (this._profD != null) { g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(this._profD), top); g.lineTo(X(this._profD), H - 6); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.textAlign = 'left'; g.fillText('start', 48, 8); g.textAlign = 'right'; g.fillText(fmtLen(L), W - 14, 8);
    this.el.profLbl.textContent = `${(hi - pad - (lo + pad)).toFixed(1)} m range`;
  }

  // ---------------------------------------------------------------- plan: mouse
  _hit(sx, sy) {
    const S = this.s;
    for (let i = S.points.length - 1; i >= 0; i--) { const [x, y] = this.toScreen(S.points[i][0], S.points[i][1]); if (Math.hypot(x - sx, y - sy) < 12) return { pt: i }; }
    for (const [i, h] of (this._crossHits ?? []).entries()) if (Math.hypot(h[0] - sx, h[1] - sy) < 13) return { cross: i };
    for (const [i, h] of (this._featHits ?? []).entries()) if (h && Math.abs(h[0] - sx) < 40 && Math.abs(h[1] - sy) < 11) return { feat: i };
    if (this._standHit && Math.abs(this._standHit[0] - sx) < 48 && Math.abs(this._standHit[1] - sy) < 12) return { stand: true };
    return null;
  }
  /** the traced sample nearest a world point, and how far it is */
  _nearest(x, z) { let bi = 0, bd = Infinity; this.g.U.forEach((s, i) => { const d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < bd) { bd = d; bi = i; } }); return [bi, Math.sqrt(bd)]; }

  _planInput() {
    const c = this.el.plan;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = c.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, [wx, wz] = this.toWorld(sx, sy);
      const f = Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.01 : 0.0022));
      this.view.k = clamp(this.view.k * f, 0.08, 30);
      const [nx, nz] = this.toWorld(sx, sy); this.view.cx += wx - nx; this.view.cz += wz - nz;
      this.draw();
    }, { passive: false });
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      const r = c.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, h = this._hit(sx, sy), [wx, wz] = this.toWorld(sx, sy);
      if (e.button === 2) { if (h?.pt != null) this._deletePoints([h.pt]); return; }
      if (e.button === 1 || (e.button === 0 && e.altKey && !h)) { this._drag = { pan: true, sx, sy, cx: this.view.cx, cz: this.view.cz }; return; }
      if (h?.pt != null) {
        if (e.metaKey || e.ctrlKey) { this.sel.has(h.pt) ? this.sel.delete(h.pt) : this.sel.add(h.pt); this._renderPanel(); this.draw(); return; }
        if (!this.sel.has(h.pt)) { this.sel = new Set([h.pt]); this.selFeat = null; if (this.tab !== 'track') this.tab = 'track'; this._renderPanel(); }
        this._drag = { pts: [...this.sel].map((i) => [i, this.s.points[i][0], this.s.points[i][1]]), wx, wz, moved: false, key: `move${Date.now()}` };
      } else if (h?.cross != null) this._cycleCrossing(h.cross);
      else if (h?.feat != null) { this.selFeat = h.feat; this.tab = 'features'; this._renderPanel(); this._drag = { feat: h.feat, key: `feat${Date.now()}` }; }
      else if (h?.stand) { this._drag = { stand: true, key: `stand${Date.now()}` }; this.tab = 'scenery'; this._renderPanel(); }
      else if (e.shiftKey) this.box = [sx, sy, sx, sy];
      else { this._drag = { pan: true, sx, sy, cx: this.view.cx, cz: this.view.cz, click: true }; }
      this.draw();
    });
    c.addEventListener('pointermove', (e) => {
      const r = c.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, d = this._drag, [wx, wz] = this.toWorld(sx, sy);
      if (this.box) { this.box[2] = sx; this.box[3] = sy; this.draw(); return; }
      if (d?.pan) {
        if (Math.hypot(sx - d.sx, sy - d.sy) > 3) d.click = false;
        this.view.cx = d.cx + (sy - d.sy) / this.view.k; this.view.cz = d.cz - (sx - d.sx) / this.view.k; this.draw(); return;
      }
      if (d?.pts) {
        let dx = wx - d.wx, dz = wz - d.wz;
        if (!d.moved && Math.hypot(dx, dz) * this.view.k < 3) return;
        d.moved = true;
        const snap = e.shiftKey ? 5 : 0;
        this.change(() => { for (const [i, x0, z0] of d.pts) { let x = x0 + dx, z = z0 + dz; if (snap) { x = Math.round(x / snap) * snap; z = Math.round(z / snap) * snap; } this.s.points[i][0] = Math.round(x * 100) / 100; this.s.points[i][1] = Math.round(z * 100) / 100; } }, d.key);
        this._tip(sx, sy, d.pts.length > 1 ? `${d.pts.length} points` : `x ${this.s.points[d.pts[0][0]][0].toFixed(1)} · z ${this.s.points[d.pts[0][0]][1].toFixed(1)}`);
        return;
      }
      if (d?.feat != null || d?.stand) {
        const [i] = this._nearest(wx, wz), at = Math.round((this.g.U[i].d / this.g.L) * 1000) / 1000;
        this.change(() => { if (d.stand) this.s.scenery.stand.at = at; else this.s.features[d.feat].at = at; }, d.key);
        this._tip(sx, sy, `${Math.round(at * this.g.L)} m round the lap`);
        return;
      }
      const h = this._hit(sx, sy), same = JSON.stringify(h) === JSON.stringify(this.hover);
      this.hover = h;
      c.style.cursor = h?.pt != null ? 'grab' : h ? 'pointer' : 'default';
      if (h?.pt != null) { const p = this.s.points[h.pt]; this._tip(sx, sy, `Point ${h.pt + 1}${h.pt === 0 ? ' (start)' : ''} · height ${p[2].toFixed(1)} m · bank ${p[3]}°${p[4] != null ? ` · ${p[4]} m wide` : ''}`); }
      else if (h?.cross != null) this._tip(sx, sy, 'Crossroads: click for flat, or a jump one way or the other');
      else if (h?.feat != null) this._tip(sx, sy, 'Drag along the track to move it');
      else if (h?.stand) this._tip(sx, sy, 'Grandstand: drag along the track to move it');
      else this._tip();
      if (!same) this.draw();
    });
    const end = (e) => {
      if (this.box) {
        const [a, b, cx, d] = this.box, x0 = Math.min(a, cx), x1 = Math.max(a, cx), y0 = Math.min(b, d), y1 = Math.max(b, d);
        if (!(e.metaKey || e.ctrlKey)) this.sel.clear();
        this.s.points.forEach((p, i) => { const [x, y] = this.toScreen(p[0], p[1]); if (x >= x0 && x <= x1 && y >= y0 && y <= y1) this.sel.add(i); });
        this.box = null; this.tab = 'track'; this._renderPanel(); this.draw(); return;
      }
      if (this._drag?.click && this.sel.size) { this.sel.clear(); this.selFeat = null; this._renderPanel(); this.draw(); }
      this._drag = null; this._merge = null; this._tip();
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => { if (!this._drag) { this.hover = null; this._tip(); this.draw(); } });
    c.addEventListener('dblclick', (e) => {
      const r = c.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
      if (this._hit(sx, sy)?.pt != null) return;
      this._insertAt(...this.toWorld(sx, sy));
    });
  }

  _tip(sx, sy, text) {
    const t = this.el.tip;
    if (!text) { t.hidden = true; return; }
    t.hidden = false; t.textContent = text; t.style.left = `${sx + 16}px`; t.style.top = `${sy + 14}px`;
  }

  /** a new control point at (x, z), joined into the loop between the two points nearest to it along the line */
  _insertAt(x, z) {
    const [i] = this._nearest(x, z), s = this.g.U[i], seg = s.seg, P = this.s.points, a = P[seg], b = P[(seg + 1) % P.length], t = s.t;
    const y = Math.round((a[2] + (b[2] - a[2]) * t) * 10) / 10, bank = Math.round(a[3] + (b[3] - a[3]) * t), p = [Math.round(x * 100) / 100, Math.round(z * 100) / 100, y, bank];
    if (a[4] != null || b[4] != null) p.push(Math.round(((a[4] ?? this.s.width) + ((b[4] ?? this.s.width) - (a[4] ?? this.s.width)) * t) * 10) / 10);
    this.change(() => { P.splice(seg + 1, 0, p); }, null);
    this.sel = new Set([seg + 1]); this.tab = 'track'; this._renderPanel(); this.draw();
    this.toast(`Point ${seg + 2} added`);
  }

  _deletePoints(list) {
    if (this.s.points.length - list.length < 4) return this.toast('A track needs at least 4 points');
    const del = new Set(list);
    this.change(() => { this.s.points = this.s.points.filter((_, i) => !del.has(i)); }, null);
    this.sel.clear(); this._renderPanel(); this.draw();
    this.toast(list.length > 1 ? `${list.length} points removed` : 'Point removed');
  }

  _jumpBranch(c) {
    const j = this.s.jump; if (!j) return null;
    const nearest = this.g.cross.reduce((b, q) => (!b || Math.hypot(q.x - j[0], q.z - j[1]) < Math.hypot(b.x - j[0], b.z - j[1]) ? q : b), null);
    if (nearest !== c) return null;
    return Math.abs(c.a[0] * j[2] + c.a[1] * j[3]) >= Math.abs(c.b[0] * j[2] + c.b[1] * j[3]) ? c.a : c.b;
  }
  _cycleCrossing(i) {
    const c = this.g.cross[i], cur = this._jumpBranch(c), r = (v) => Math.round(v * 1000) / 1000;
    const next = !cur ? c.a : cur === c.a ? c.b : null;
    this.change(() => { this.s.jump = next ? [r(c.x), r(c.z), r(next[0]), r(next[1])] : null; }, null);
    this.toast(next ? `Jump at this crossing (${next === c.a ? 'the first' : 'the second'} time through)` : 'Flat crossroads');
  }

  // ---------------------------------------------------------------- profile: mouse
  _profInput() {
    const c = this.el.prof;
    const pos = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const hit = (sx, sy) => {
      let best = null, bd = 12;
      (this._profPts ?? []).forEach(([x, y, by], i) => { const d1 = Math.hypot(x - sx, y - sy), d2 = Math.abs(x - sx) < 7 && sy > by - 6 && sy < this._profMap.H ? Math.abs(x - sx) : Infinity; if (d1 < bd) { bd = d1; best = { i, what: 'y' }; } if (d2 < bd) { bd = d2; best = { i, what: 'bank' }; } });
      return best;
    };
    c.addEventListener('pointerdown', (e) => {
      const [sx, sy] = pos(e), h = hit(sx, sy);
      if (!h) return;
      c.setPointerCapture(e.pointerId);
      if (!this.sel.has(h.i)) { this.sel = new Set([h.i]); this.tab = 'track'; this._renderPanel(); }
      this._pdrag = { ...h, sy, start: [...this.sel].map((i) => [i, this.s.points[i][2], this.s.points[i][3]]), key: `prof${Date.now()}` };
      this.draw();
    });
    c.addEventListener('pointermove', (e) => {
      const [sx, sy] = pos(e), m = this._profMap; if (!m) return;
      const d = this._pdrag;
      if (d) {
        const dy = sy - d.sy;
        if (d.what === 'y') { const per = (m.hi - m.lo) / (m.bot - m.top), step = e.shiftKey ? 0.5 : 0.1; this.change(() => { for (const [i, y0] of d.start) this.s.points[i][2] = Math.round((y0 - dy * per) / step) * step; }, d.key); }
        else this.change(() => { for (const [i, , b0] of d.start) this.s.points[i][3] = clamp(Math.round(b0 - dy * (30 / (m.lane - 4))), 0, 35); }, d.key);
        return;
      }
      const L = this.g.L; this._profD = clamp(((sx - 46) / (m.W - 60)) * L, 0, L);
      const h = hit(sx, sy); this.hover = h ? { ppt: h.i } : null; c.style.cursor = h ? 'ns-resize' : 'crosshair';
      this.draw();
    });
    c.addEventListener('pointerup', () => { this._pdrag = null; this._merge = null; });
    c.addEventListener('pointerleave', () => { if (!this._pdrag) { this._profD = null; this.hover = null; this.draw(); } });
    c.addEventListener('dblclick', (e) => { const [sx] = pos(e), m = this._profMap, d = clamp(((sx - 46) / (m.W - 60)) * this.g.L, 0, this.g.L), s = this.g.U[Math.round(d / SPACING) % this.g.M]; this._insertAt(s.x, s.z); });
  }

  // ---------------------------------------------------------------- keys
  _onKey(e) {
    if (!this.host.isConnected || this.host.hidden) return;
    if (!this.el.modal.hidden) { if (e.code === 'Escape') { this._closeModal(); e.preventDefault(); e.stopPropagation(); } return; }
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && document.activeElement.type !== 'range' && document.activeElement.type !== 'checkbox';
    const mod = e.metaKey || e.ctrlKey;
    e.stopPropagation();                                       // the page underneath doesn't hear the editor's keys
    if (mod && e.code === 'KeyS') { e.preventDefault(); this.save(); return; }
    if (mod && e.code === 'Enter') { e.preventDefault(); this.drive(); return; }
    if (typing) { if (e.code === 'Escape') document.activeElement.blur(); return; }
    if (mod && e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
    if (mod && e.code === 'KeyY') { e.preventDefault(); this.redo(); return; }
    if (mod && e.code === 'KeyA') { e.preventDefault(); this.sel = new Set(this.s.points.map((_, i) => i)); this._renderPanel(); this.draw(); return; }
    if (mod && e.code === 'KeyD' && this.sel.size === 1) { e.preventDefault(); const i = [...this.sel][0], p = this.s.points[i], q = this.s.points[(i + 1) % this.s.points.length]; this._insertAt((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); return; }
    const sel = [...this.sel], nudge = (dx, dz) => { if (!sel.length) return false; this.change(() => { for (const i of sel) { this.s.points[i][0] += dx; this.s.points[i][1] += dz; } }, 'nudge'); return true; };
    const step = e.shiftKey ? 5 : 1;
    switch (e.code) {
      case 'Escape': if (this.sel.size || this.selFeat != null) { this.sel.clear(); this.selFeat = null; this._renderPanel(); this.draw(); } else this.close(); break;
      case 'Delete': case 'Backspace': if (sel.length) this._deletePoints(sel); else if (this.selFeat != null) this._do('delFeat', { i: this.selFeat }); break;
      case 'KeyF': this.frame(); break;
      case 'KeyM': this._act('mode'); break;
      case 'KeyV': this._toggle3d(); break;
      case 'Slash': this._act('help'); break;
      case 'BracketRight': case 'Tab': { const n = this.s.points.length, i = sel.length ? (sel[sel.length - 1] + (e.shiftKey && e.code === 'Tab' ? -1 : 1) + n) % n : 0; this.sel = new Set([i]); this._focusPoint(i); break; }
      case 'BracketLeft': { const n = this.s.points.length, i = sel.length ? (sel[0] - 1 + n) % n : n - 1; this.sel = new Set([i]); this._focusPoint(i); break; }
      // the arrows move the selection as it looks on screen (z across, x up)
      case 'ArrowUp': if (!nudge(step, 0)) return; break;
      case 'ArrowDown': if (!nudge(-step, 0)) return; break;
      case 'ArrowLeft': if (!nudge(0, -step)) return; break;
      case 'ArrowRight': if (!nudge(0, step)) return; break;
      case 'PageUp': case 'Equal': if (!sel.length) return; this.change(() => { for (const i of sel) this.s.points[i][2] = Math.round((this.s.points[i][2] + (e.shiftKey ? 1 : 0.5)) * 10) / 10; }, 'lift'); break;
      case 'PageDown': case 'Minus': if (!sel.length) return; this.change(() => { for (const i of sel) this.s.points[i][2] = Math.round((this.s.points[i][2] - (e.shiftKey ? 1 : 0.5)) * 10) / 10; }, 'lift'); break;
      default: return;
    }
    e.preventDefault();
  }
  _toggle3d() {
    this.v3d = !this.v3d;
    this.el.three.hidden = this.el.bar3.hidden = !this.v3d; this.el.plan.hidden = this.v3d;
    this.el.b3.textContent = this.v3d ? 'Plan view' : '3D view'; this.el.b3.classList.toggle('on', this.v3d);
    if (this.v3d) {
      if (!this.preview) {
        try { this.preview = new TrackPreview(this.el.three); } catch (e) { console.warn(e); this.toast('3D view unavailable here'); this.v3d = false; this.el.three.hidden = this.el.bar3.hidden = true; this.el.plan.hidden = false; return; }
        this.preview.onFly = (on) => { this.el.bar3.querySelector('[data-act="fly"]').textContent = on ? '■ Stop' : '▶ Fly a lap'; };
      }
      this.preview.show(true); this.preview.build(this.s, this.g);
    } else { this.preview?.show(false); this._size(); this.draw(); }
  }

  _focusPoint(i) {
    const p = this.s.points[i], [x, y] = this.toScreen(p[0], p[1]), c = this.el.plan;
    if (x < 40 || y < 40 || x > c._w - 40 || y > c._h - 40) { this.view.cx = p[0]; this.view.cz = p[1]; }
    this.tab = 'track'; this._renderPanel(); this.draw();
  }

  // ---------------------------------------------------------------- top bar
  _act(a) {
    if (a === 'undo') this.undo();
    else if (a === 'redo') this.redo();
    else if (a === 'frame') this.frame();
    else if (a === 'mode') { this.mode = this.mode === 'surface' ? 'height' : 'surface'; this.el.modeBtn.textContent = this.mode === 'surface' ? 'Surface' : 'Height'; this.draw(); }
    else if (a === '3d') this._toggle3d();
    else if (a === 'fly') this.preview?.toggleFly();
    else if (a === 'home') this.preview?.home();
    else if (a === 'save') this.save();
    else if (a === 'drive') this.drive();
    else if (a === 'close') this.close();
    else if (a === 'help') this._modal(`<h3>Track editor</h3>
      <div class="te-help">
        <b>Drag a point</b><span>move it (Shift snaps to 5 m)</span>
        <b>Double-click</b><span>add a point there, joined into the nearest part of the loop</span>
        <b>Right-click a point</b><span>remove it (or select it and press Delete)</span>
        <b>Shift-drag</b><span>select the points in a box · Ctrl/Cmd-click adds one</span>
        <b>Drag the ground</b><span>pan · scroll to zoom · F fits the track</span>
        <b>Arrows</b><span>nudge the selection 1 m (Shift 5 m) · + / − raise or lower it</span>
        <b>[ and ]</b><span>step from point to point</span>
        <b>Profile</b><span>drag a dot for height, a blue bar for banking · double-click to add a point</span>
        <b>Crossroads</b><span>click the marker: flat, or a jump either way</span>
        <b>Features, grandstand</b><span>drag their labels along the track</span>
        <b>M</b><span>colour the plan by height</span>
        <b>Cmd/Ctrl-Z</b><span>undo · Shift too to redo · Cmd/Ctrl-S save · Cmd/Ctrl-Enter drive</span>
      </div><div class="te-modal-acts"><button class="te-btn go" data-m="ok">Got it</button></div>`, () => {});
  }

  save(quiet = false) {
    normalise(this.s);
    if (!saveSpec(this.s)) { this.toast('Could not save: the browser storage is full or blocked', 3500); return false; }
    this.saved = JSON.stringify(this.s);
    if (!quiet) this.toast(`Saved “${this.s.name}”`);
    return true;
  }
  drive() {
    if (this.warns?.some((w) => /can't get round|slow to load/.test(w.msg)) && !this._warned) { this._warned = true; this.toast('Check the warnings first (Drive again to go anyway)', 3000); this._nextWarning(); return; }
    if (!this.save(true)) return;
    this.destroy(); this.onDrive?.(this.s);
  }
  close() {
    if (!this.dirty) { this.destroy(); this.onClose?.(); return; }
    this._modal(`<h3>Save your changes to “${esc(this.s.name)}”?</h3><p>Leave without saving and they are lost.</p>
      <div class="te-modal-acts"><button class="te-btn ghost" data-m="cancel">Keep editing</button><button class="te-btn warn" data-m="discard">Discard</button><button class="te-btn go" data-m="save">Save</button></div>`, (m) => {
      if (m === 'save') { if (this.save(true)) { this.destroy(); this.onClose?.(); } }
      else if (m === 'discard') { this.destroy(); this.onClose?.(); }
    });
  }
  _modal(html, cb) {
    const m = this.el.modal; m.innerHTML = `<div class="te-dlg">${html}</div>`; m.hidden = false;
    m.onclick = (e) => { const b = e.target.closest('[data-m]'); if (b || e.target === m) { this._closeModal(); cb?.(b?.dataset.m ?? 'cancel'); } };
    m.querySelector('[data-m="save"], [data-m="ok"]')?.focus();
  }
  _closeModal() { this.el.modal.hidden = true; this.el.modal.innerHTML = ''; }

  // ---------------------------------------------------------------- the inspector
  _renderPanel() {
    const tabs = [['track', 'Track'], ['barriers', 'Barriers'], ['features', 'Jumps & humps'], ['scenery', 'Scenery'], ['tools', 'Shape'], ['file', 'File']];
    this.el.tabs.innerHTML = tabs.map(([k, l]) => `<button data-tab="${k}" class="${this.tab === k ? 'on' : ''}">${l}</button>`).join('');
    this.defs = new Map();
    const html = this[`_tab_${this.tab}`]();
    this.el.panel.innerHTML = html;
    this._syncPanel();
  }

  /** a control row: label, then a slider + number, a select, a switch, text, colour; values come from get() */
  _row(d) {
    this.defs.set(d.k, d);
    const lab = `<label for="te-${d.k}">${d.label}${d.hint ? ` <i title="${esc(d.hint)}">ⓘ</i>` : ''}</label>`;
    switch (d.type) {
      case 'range': return `<div class="te-row">${lab}<div class="te-rng"><input type="range" id="te-${d.k}" data-k="${d.k}" min="${d.min}" max="${d.max}" step="${d.step ?? 1}"><input type="number" data-k="${d.k}" min="${d.min}" max="${d.max}" step="${d.step ?? 1}"><em>${d.unit ?? ''}</em></div></div>`;
      case 'select': return `<div class="te-row">${lab}<select id="te-${d.k}" data-k="${d.k}">${Object.entries(d.options).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>`;
      case 'toggle': return `<div class="te-row tog">${lab}<label class="te-sw"><input type="checkbox" id="te-${d.k}" data-k="${d.k}"><span></span></label></div>`;
      case 'text': return `<div class="te-row">${lab}<input type="text" id="te-${d.k}" data-k="${d.k}" maxlength="${d.max ?? 40}"></div>`;
      case 'area': return `<div class="te-row">${lab}<textarea id="te-${d.k}" data-k="${d.k}" rows="2" maxlength="160"></textarea></div>`;
      case 'color': return `<div class="te-row">${lab}<div class="te-cols"><input type="color" id="te-${d.k}" data-k="${d.k}">${['#c1272d', '#e03a3e', '#e0892a', '#ffc20e', '#2e8b57', '#2f9fd0', '#7b4bb3', '#d94f9b'].map((c) => `<button class="sw" data-do="accent" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div></div>`;
    }
    return '';
  }
  _syncPanel() {
    if (!this.defs) return;
    for (const el of this.el.panel.querySelectorAll('[data-k]')) {
      const d = this.defs.get(el.dataset.k); if (!d || el === document.activeElement && el.type !== 'range' && el.type !== 'checkbox') continue;
      const v = d.get();
      if (el.type === 'checkbox') el.checked = !!v;
      else if (v === null || v === undefined) { el.value = ''; if (el.type === 'number') el.placeholder = 'mixed'; }
      else el.value = el.type === 'number' ? (Math.round(v * 100) / 100) : v;
      el.closest('.te-row')?.classList.toggle('mixed', v === null);
    }
    this.el.panel.querySelectorAll('[data-show]').forEach((el) => { el.textContent = this._show(el.dataset.show); });
  }
  _show(k) {
    if (k === 'standAt') return `${Math.round(this.s.scenery.stand.at * this.g.L)} m`;
    if (k.startsWith('featAt')) { const f = this.s.features[+k.slice(6)]; return f ? `${Math.round(f.at * this.g.L)} m` : ''; }
    return '';
  }
  _panelInput(e, commit) {
    const el = e.target, d = this.defs?.get(el.dataset.k); if (!d) return;
    if (!commit && (d.type === 'text' || d.type === 'area') && d.k !== 'name' && d.k !== 'blurb') return;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (d.type === 'range') { v = parseFloat(v); if (!isFinite(v)) return; v = clamp(v, d.min, d.max); }
    this.change(() => d.set(v), d.k, { panel: !!d.rebuild });
    if (d.k === 'name') this.el.name.value = this.s.name;
  }

  _pointsSel() { return [...this.sel].sort((a, b) => a - b).map((i) => this.s.points[i]).filter(Boolean); }
  /** the selection's value for column c, or null when they differ */
  _common(c, dflt) { const ps = this._pointsSel(), vs = ps.map((p) => p[c] ?? dflt); return vs.length && vs.every((v) => v === vs[0]) ? vs[0] : null; }

  _tab_track() {
    const S = this.s, n = this.sel.size;
    let h = `<section><h4>Track</h4>
      ${this._row({ k: 'name', label: 'Name', type: 'text', get: () => S.name, set: (v) => { S.name = v || 'Untitled'; } })}
      ${this._row({ k: 'blurb', label: 'Description', type: 'area', get: () => S.blurb, set: (v) => { S.blurb = v; } })}
      ${this._row({ k: 'accent', label: 'Card colour', type: 'color', get: () => S.accent, set: (v) => { S.accent = v; } })}
      ${this._row({ k: 'surface', label: 'Surface', type: 'select', options: Object.fromEntries(SURFACE_CHOICES.map((x) => [x, x])), get: () => S.surface, set: (v) => { S.surface = v; } })}
      ${this._row({ k: 'width', label: 'Width', type: 'range', min: 5, max: 30, step: 0.5, unit: 'm', get: () => S.width, set: (v) => { S.width = v; } })}
      ${this._row({ k: 'kerbs', label: 'Kerbs & edge lines', type: 'toggle', hint: 'Red-and-white kerbs through the corners and white lines along the edges (not on dirt)', get: () => S.kerbs === 'painted', set: (v) => { S.kerbs = v ? 'painted' : 'none'; } })}
      ${this._row({ k: 'gravel', label: 'Gravel traps', type: 'toggle', hint: 'Gravel on the outside of the tighter corners, out to the barrier', get: () => S.gravel, set: (v) => { S.gravel = v; } })}
      ${this._row({ k: 'hills', label: 'Rolling land', type: 'range', min: 0, max: 20, step: 0.5, unit: 'm', hint: 'How hilly the ground is away from the track', get: () => S.hills, set: (v) => { S.hills = v; } })}
    </section>`;
    if (!n) h += `<section class="te-empty"><h4>Points</h4><p>Click a point on the plan to edit it (Shift-drag to pick several). Double-click anywhere to add one.</p><p class="te-dim">${S.points.length} points · the white ringed one is the start line.</p></section>`;
    else {
      const one = n === 1 ? [...this.sel][0] : null, pc = (c, dflt) => () => this._common(c, dflt), ps = () => this._pointsSel();
      h += `<section><h4>${one != null ? `Point ${one + 1}${one === 0 ? ' · start line' : ''}` : `${n} points`}</h4>
        ${one != null ? `<div class="te-xz">${this._row({ k: 'px', label: 'x', type: 'range', min: -3000, max: 3000, step: 0.5, unit: 'm', get: pc(0), set: (v) => { ps()[0][0] = v; } })}${this._row({ k: 'pz', label: 'z', type: 'range', min: -3000, max: 3000, step: 0.5, unit: 'm', get: pc(1), set: (v) => { ps()[0][1] = v; } })}</div>` : ''}
        ${this._row({ k: 'py', label: 'Height', type: 'range', min: -30, max: 80, step: 0.1, unit: 'm', get: pc(2), set: (v) => { for (const p of ps()) p[2] = v; } })}
        ${this._row({ k: 'pb', label: 'Banking', type: 'range', min: 0, max: 35, step: 1, unit: '°', hint: 'Tilted into the bend: the inside lower', get: pc(3), set: (v) => { for (const p of ps()) p[3] = v; } })}
        ${this._row({ k: 'pwOn', label: 'Own width here', type: 'toggle', rebuild: true, get: () => ps().every((p) => p[4] != null), set: (v) => { for (const p of ps()) { if (v) p[4] = p[4] ?? S.width; else p.length = 4; } } })}
        ${ps().every((p) => p[4] != null) ? this._row({ k: 'pw', label: 'Width', type: 'range', min: 5, max: 30, step: 0.5, unit: 'm', get: pc(4), set: (v) => { for (const p of ps()) p[4] = v; } }) : ''}
        <div class="te-btns">
          ${one != null && one !== 0 ? '<button class="te-btn" data-do="startHere">Start line here</button>' : ''}
          ${one != null ? '<button class="te-btn" data-do="insertAfter">Add point after</button>' : ''}
          <button class="te-btn warn" data-do="delPts">Remove ${n > 1 ? `${n} points` : 'point'}</button>
        </div></section>`;
    }
    return h;
  }

  _tab_barriers() {
    const S = this.s, side = (k, name) => `<section><h4>${name} side</h4>
      ${this._row({ k: `${k}Style`, label: 'Barrier', type: 'select', rebuild: true, options: BARRIER_STYLES, get: () => S.barriers[k].style, set: (v) => { S.barriers[k].style = v; if (v !== 'concrete') S.barriers[k].fence = false; } })}
      ${S.barriers[k].style === 'none' ? '' : `
      ${this._row({ k: `${k}Off`, label: 'Distance from the edge', type: 'range', min: 0.5, max: 30, step: 0.5, unit: 'm', get: () => S.barriers[k].offset, set: (v) => { S.barriers[k].offset = v; } })}
      ${this._row({ k: `${k}H`, label: 'Height', type: 'range', min: 0.4, max: 3, step: 0.1, unit: 'm', get: () => S.barriers[k].height, set: (v) => { S.barriers[k].height = v; } })}
      ${S.barriers[k].style === 'concrete' ? this._row({ k: `${k}Fence`, label: 'Catch fence', type: 'toggle', hint: 'A wire fence on top, in front of the grandstand', get: () => S.barriers[k].fence, set: (v) => { S.barriers[k].fence = v; } }) : ''}`}
    </section>`;
    return `<p class="te-note">Left and right as you drive round. Barriers leave a gap on the inside of corners too tight for them, and wherever another part of the track runs close.</p>
      ${side('left', 'Left')}${side('right', 'Right')}
      <div class="te-btns"><button class="te-btn" data-do="barrierCopy" data-from="left">Left → right</button><button class="te-btn" data-do="barrierCopy" data-from="right">Right → left</button></div>`;
  }

  _tab_features() {
    const S = this.s, L = this.g.L;
    const items = S.features.map((f, i) => `<section class="te-feat ${this.selFeat === i ? 'on' : ''}" style="--fc:${FEAT_COL[f.type]}">
      <h4><span class="dot"></span>${esc(f.name || FEATURE_TYPES[f.type])}<button class="te-x" data-do="delFeat" data-i="${i}" title="Remove">✕</button></h4>
      ${this._row({ k: `f${i}type`, label: 'Kind', type: 'select', rebuild: true, options: FEATURE_TYPES, get: () => f.type, set: (v) => { f.type = v; } })}
      <div class="te-row"><label>Where <em class="te-dim" data-show="featAt${i}"></em></label><div class="te-rng"><input type="range" data-k="f${i}at" min="0" max="0.999" step="0.001"></div></div>
      ${this._row({ k: `f${i}len`, label: 'Length', type: 'range', min: 6, max: Math.max(60, Math.min(400, Math.round(L / 2))), step: 1, unit: 'm', get: () => f.length, set: (v) => { f.length = v; } })}
      ${this._row({ k: `f${i}h`, label: f.type === 'dip' ? 'Depth' : 'Height', type: 'range', min: 0.05, max: f.type === 'rough' ? 0.6 : 4, step: 0.05, unit: 'm', get: () => f.height, set: (v) => { f.height = v; } })}
      ${this._row({ k: `f${i}name`, label: 'Name (for the restart menu)', type: 'text', max: 24, get: () => f.name, set: (v) => { f.name = v; } })}
    </section>`).join('');
    S.features.forEach((f, i) => this.defs.set(`f${i}at`, { k: `f${i}at`, type: 'range', min: 0, max: 0.999, get: () => f.at, set: (v) => { f.at = v; } }));
    const cross = this.g.cross.length ? `<section><h4>Crossroads</h4>${this.g.cross.map((c, i) => { const j = this._jumpBranch(c); return `<div class="te-row"><label>Crossing ${i + 1}</label><button class="te-btn" data-do="cross" data-i="${i}">${!j ? 'Flat ✕' : j === c.a ? 'Jump · 1st way' : 'Jump · 2nd way'}</button></div>`; }).join('')}
      <p class="te-dim">One crossing can be a jump: a kicker before the other road, a landing after it.</p></section>` : '';
    return `<p class="te-note">Shaped into the ground across the road. Pick one to add at the selected point (or the start), then drag its label on the plan.</p>
      <div class="te-addf">${Object.entries(FEATURE_TYPES).map(([k, l]) => `<button class="te-btn" data-do="addFeat" data-t="${k}" style="--fc:${FEAT_COL[k]}"><span class="dot"></span>${l}</button>`).join('')}</div>
      ${items || '<p class="te-dim">No humps or jumps yet.</p>'}${cross}`;
  }

  _tab_scenery() {
    const st = this.s.scenery.stand, sc = this.s.scenery;
    this.defs.set('standAt', { k: 'standAt', type: 'range', min: 0, max: 0.999, get: () => st.at, set: (v) => { st.at = v; } });
    return `<section><h4>Grandstand</h4>
      ${this._row({ k: 'standType', label: 'Stand', type: 'select', rebuild: true, options: STAND_TYPES, get: () => st.type, set: (v) => { st.type = v; } })}
      ${st.type === 'none' ? '<p class="te-dim">No stand, no crowd, and no catch fence.</p>' : `
      <div class="te-row"><label>Where <em class="te-dim" data-show="standAt"></em></label><div class="te-rng"><input type="range" data-k="standAt" min="0" max="0.999" step="0.001"></div></div>
      ${this._row({ k: 'standSide', label: 'Side', type: 'select', options: { auto: 'Outside of the loop', left: 'Left', right: 'Right' }, get: () => st.side, set: (v) => { st.side = v; } })}
      ${this._row({ k: 'standLen', label: 'Length', type: 'range', min: 30, max: 300, step: 5, unit: 'm', get: () => st.length, set: (v) => { st.length = v; } })}
      <p class="te-dim">It faces the track beyond the barrier; drag it along the track on the plan.</p>`}
    </section>
    <section><h4>Trackside</h4>
      ${this._row({ k: 'trees', label: 'Trees', type: 'range', min: 0, max: 2.5, step: 0.05, unit: '×', get: () => sc.trees, set: (v) => { sc.trees = v; } })}
      ${this._row({ k: 'lights', label: 'Floodlight towers', type: 'range', min: 0, max: 24, step: 1, get: () => sc.lights, set: (v) => { sc.lights = v; } })}
    </section>`;
  }

  _tab_tools() {
    const n = this.sel.size;
    return `<p class="te-note">${n ? `Shape tools work on the <b>${n} selected point${n > 1 ? 's' : ''}</b>.` : 'Shape tools work on the whole track (select points to work on just those).'}</p>
      <section><h4>Shape</h4><div class="te-grid">
        <button class="te-btn" data-do="smooth">Smooth curves</button><button class="te-btn" data-do="even">Even spacing</button>
        <button class="te-btn" data-do="densify">More points</button><button class="te-btn" data-do="simplify">Fewer points</button>
        <button class="te-btn" data-do="rotL">Rotate ⟲ 15°</button><button class="te-btn" data-do="rotR">Rotate ⟳ 15°</button>
        <button class="te-btn" data-do="grow">Scale up 10%</button><button class="te-btn" data-do="shrink">Scale down 10%</button>
        <button class="te-btn" data-do="mirror">Mirror</button><button class="te-btn" data-do="reverse">Reverse direction</button>
      </div></section>
      <section><h4>Height & banking</h4><div class="te-grid">
        <button class="te-btn" data-do="smoothY">Smooth heights</button><button class="te-btn" data-do="flatten">Flatten</button>
        <button class="te-btn" data-do="hills">Random hills</button><button class="te-btn" data-do="autobank">Bank the bends</button>
        <button class="te-btn" data-do="nobank">No banking</button><button class="te-btn" data-do="ground">Start at ground level</button>
      </div></section>
      <section><h4>Start again</h4><div class="te-grid">
        ${Object.entries(TEMPLATES).map(([k, t]) => `<button class="te-btn" data-do="template" data-t="${k}">${t.label}</button>`).join('')}
        <button class="te-btn go" data-do="random">🎲 Random track</button>
      </div><p class="te-dim">Replaces the layout (Undo brings it back).</p></section>`;
  }

  _tab_file() {
    const exists = loadSpecs().some((t) => t.id === this.s.id);
    return `<section><h4>This track</h4><div class="te-grid">
        <button class="te-btn go" data-do="save">Save</button><button class="te-btn" data-do="saveAs">Save as a copy</button>
        <button class="te-btn" data-do="export">Export file</button><button class="te-btn" data-do="import">Import file…</button>
        <button class="te-btn" data-do="copyJson">Copy as text</button><button class="te-btn" data-do="pasteJson">Paste text…</button>
      </div>${exists ? '<div class="te-btns"><button class="te-btn warn" data-do="delete">Delete this track</button></div>' : '<p class="te-dim">Not saved yet: Save adds it to the circuits.</p>'}
      </section>
      <p class="te-dim">Tracks are kept in this browser. Export one to share it or keep it safe; import puts it in as a new track.</p>
      <input type="file" accept=".json,application/json" hidden class="te-file">`;
  }

  // ---------------------------------------------------------------- inspector buttons
  _do(what, data) {
    const S = this.s, P = S.points, n = P.length, sel = this.sel.size ? [...this.sel].sort((a, b) => a - b) : P.map((_, i) => i);
    const centre = () => { const ps = sel.map((i) => P[i]); return [ps.reduce((a, p) => a + p[0], 0) / ps.length, ps.reduce((a, p) => a + p[1], 0) / ps.length]; };
    const each = (fn) => this.change(() => sel.forEach((i) => fn(P[i], i)), null, { panel: true });
    const turn = (deg) => { const [cx, cz] = centre(), a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); each((p) => { const x = p[0] - cx, z = p[1] - cz; p[0] = r2(cx + x * c - z * s); p[1] = r2(cz + x * s + z * c); }); };
    const scale = (k) => { const [cx, cz] = centre(); each((p) => { p[0] = r2(cx + (p[0] - cx) * k); p[1] = r2(cz + (p[1] - cz) * k); }); };
    switch (what) {
      case 'accent': this.change(() => { S.accent = data.c; }, null); break;
      case 'startHere': { const i = [...this.sel][0], L0 = this.g.segD[i] / this.g.L; this.change(() => { S.points = [...P.slice(i), ...P.slice(0, i)]; for (const f of S.features) f.at = ((f.at - L0) % 1 + 1) % 1; S.scenery.stand.at = ((S.scenery.stand.at - L0) % 1 + 1) % 1; }, null); this.sel = new Set([0]); this._renderPanel(); this.toast('The start line is here now'); break; }
      case 'insertAfter': { const i = [...this.sel][0], p = P[i], q = P[(i + 1) % n]; this._insertAt((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); break; }
      case 'delPts': this._deletePoints([...this.sel]); break;
      case 'barrierCopy': { const from = data.from, to = from === 'left' ? 'right' : 'left'; this.change(() => { S.barriers[to] = { ...S.barriers[from] }; }, null, { panel: true }); break; }
      case 'addFeat': {
        const i = this.sel.size ? [...this.sel][0] : 0, at = Math.round((this.g.segD[i] / this.g.L) * 1000) / 1000;
        const dflt = { hump: [24, 0.9], dip: [24, 0.6], tabletop: [40, 1.3], kicker: [50, 1.7], whoops: [60, 0.4], rough: [70, 0.15] }[data.t];
        this.change(() => S.features.push({ type: data.t, at, length: dflt[0], height: dflt[1], name: '' }), null);
        this.selFeat = S.features.length - 1; this._renderPanel(); this.toast(`${FEATURE_TYPES[data.t]} added: drag its label to place it`); break;
      }
      case 'delFeat': this.change(() => S.features.splice(+data.i, 1), null); this.selFeat = null; this._renderPanel(); break;
      case 'cross': this._cycleCrossing(+data.i); this._renderPanel(); break;
      case 'smooth': this.change(() => { const old = P.map((p) => [...p]); for (const i of sel) { const a = old[(i - 1 + n) % n], b = old[i], c = old[(i + 1) % n]; P[i][0] = r2(b[0] * 0.5 + (a[0] + c[0]) * 0.25); P[i][1] = r2(b[1] * 0.5 + (a[1] + c[1]) * 0.25); } }, null); break;
      case 'smoothY': this.change(() => { const old = P.map((p) => [...p]); for (const i of sel) P[i][2] = Math.round((old[i][2] * 0.5 + (old[(i - 1 + n) % n][2] + old[(i + 1) % n][2]) * 0.25) * 10) / 10; }, null); break;
      case 'even': case 'densify': case 'simplify': this._resample(what); break;
      case 'rotL': turn(-15); break;
      case 'rotR': turn(15); break;
      case 'grow': scale(1.1); break;
      case 'shrink': scale(1 / 1.1); break;
      case 'mirror': { const [, cz] = centre(); this.change(() => { for (const i of sel) P[i][1] = r2(2 * cz - P[i][1]); if (!this.sel.size) S.jump = S.jump && [S.jump[0], 2 * cz - S.jump[1], S.jump[2], -S.jump[3]]; }, null); break; }
      case 'reverse': this.change(() => { S.points = [P[0], ...P.slice(1).reverse()]; for (const f of S.features) f.at = ((1 - f.at - f.length / this.g.L) % 1 + 1) % 1; S.scenery.stand.at = (1 - S.scenery.stand.at) % 1; if (S.jump) S.jump = [S.jump[0], S.jump[1], -S.jump[2], -S.jump[3]]; const b = S.barriers.left; S.barriers.left = S.barriers.right; S.barriers.right = b; }, null, { panel: true }); this.sel.clear(); this.toast('Now run the other way round'); break;
      case 'flatten': each((p) => { p[2] = 0; }); break;
      case 'ground': { const y0 = P[0][2]; this.change(() => P.forEach((p) => { p[2] = Math.round((p[2] - y0) * 10) / 10; }), null, { panel: true }); break; }
      case 'hills': { const ph = Math.random() * 6, amp = 6 + Math.random() * 14; each((p, i) => { const a = (this.g.segD[i] / this.g.L) * Math.PI * 2; p[2] = Math.round((amp * (0.5 + 0.35 * Math.sin(a + ph) + 0.15 * Math.sin(3 * a + ph * 2))) * 10) / 10; }); break; }
      case 'autobank': { const { U, segD, L } = this.g; each((p, i) => { const s = U[Math.round(segD[i] / SPACING) % U.length], r = 1 / Math.max(1e-4, Math.abs(s.curv)); p[3] = r > 140 ? 0 : Math.round(clamp(520 / r, 2, 14)); void L; }); break; }
      case 'nobank': each((p) => { p[3] = 0; }); break;
      case 'template': this.change(() => { const t = templateSpec(data.t); Object.assign(S, { points: t.points, width: t.width, surface: t.surface, kerbs: t.kerbs, barriers: t.barriers, features: t.features, jump: null, hills: t.hills }); }, null, { panel: true }); this.sel.clear(); this.frame(); break;
      case 'random': this.change(() => { const t = randomSpec(); Object.assign(S, { points: t.points, width: t.width, surface: t.surface, barriers: t.barriers, features: t.features, jump: null, hills: t.hills }); if (/^(New track|My |Untitled)/.test(S.name)) { S.name = t.name; this.el.name.value = t.name; } }, null, { panel: true }); this.sel.clear(); this.frame(); break;
      case 'save': this.save(); this._renderPanel(); break;
      case 'saveAs': { const copy = { ...structuredClone(S), id: newId(), name: `${S.name} copy` }; if (saveSpec(copy)) { this.s = normalise(copy); this.saved = JSON.stringify(this.s); this.el.name.value = this.s.name; this._renderPanel(); this.toast('Saved as a copy: you are editing the copy'); } break; }
      case 'export': { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' })); a.download = `${S.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'track'}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); break; }
      case 'import': { const f = this.el.panel.querySelector('.te-file'); f.onchange = () => { const file = f.files[0]; if (file) file.text().then((t) => this._importText(t)); }; f.click(); break; }
      case 'copyJson': navigator.clipboard?.writeText(JSON.stringify(S)).then(() => this.toast('Copied: paste it anywhere to share the track'), () => this.toast('Could not copy')); break;
      case 'pasteJson': this._modal(`<h3>Paste a track</h3><textarea class="te-paste" rows="8" placeholder='{"name": …, "points": […]}'></textarea><div class="te-modal-acts"><button class="te-btn ghost" data-m="cancel">Cancel</button><button class="te-btn go" data-m="paste">Load it</button></div>`, (m) => { if (m === 'paste') this._importText(this._pasted); }); this.el.modal.querySelector('.te-paste').oninput = (e) => { this._pasted = e.target.value; }; break;
      case 'delete': this._modal(`<h3>Delete “${esc(S.name)}”?</h3><p>It goes from the circuits for good, with its best laps' card.</p><div class="te-modal-acts"><button class="te-btn ghost" data-m="cancel">Keep it</button><button class="te-btn warn" data-m="del">Delete</button></div>`, (m) => { if (m === 'del') { deleteSpec(S.id); this.saved = JSON.stringify(S); this.destroy(); this.onClose?.(); } }); break;
    }
  }

  _importText(text) {
    try {
      const o = JSON.parse(text);
      if (!Array.isArray(o?.points) || o.points.length < 4) throw new Error('no points');
      this.change(() => { this.s = normalise({ ...o, id: newId() }); }, null, { panel: true });
      this.saved = null; this.el.name.value = this.s.name; this.sel.clear(); this.frame();
      this.toast(`Loaded “${this.s.name}”: Save to keep it`);
    } catch { this.toast('That isn’t a track file', 2500); }
  }

  /** even spacing / more points / fewer points, keeping the shape (and the start where it was) */
  _resample(how) {
    const { U, M, L } = this.g, P = this.s.points, n = P.length;
    let count = how === 'densify' ? Math.min(240, Math.round(n * 1.5)) : how === 'simplify' ? Math.max(5, Math.round(n * 0.7)) : n;
    if (how === 'even') count = clamp(Math.round(L / Math.max(15, L / n)), 5, 240);
    const pts = [];
    for (let k = 0; k < count; k++) { const s = U[Math.round((k / count) * M) % M]; pts.push([r2(s.x), r2(s.z), Math.round(s.y * 10) / 10, Math.round(s.bank), ...(P.some((p) => p[4] != null) ? [Math.round(s.w * 10) / 10] : [])]); }
    this.change(() => { this.s.points = pts; }, null, { panel: true });
    this.sel.clear(); this.toast(`${count} points, evenly spaced`);
  }
}

const r2 = (v) => Math.round(v * 100) / 100;
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** blue (low) through green and yellow to red (high) */
function heightCol(t) {
  const stops = [[40, 90, 200], [40, 170, 120], [230, 210, 60], [230, 120, 40], [200, 50, 50]], x = clamp(t, 0, 1) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  const c = stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
