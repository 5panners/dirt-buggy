import { savedVehicle, deepMerge } from '../vehicles/presets.js';
import { SURFACES, SURF } from '../world/Surfaces.js';

const get = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
const set = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
// each vehicle keeps its own tweaks (the Rascal's under the original key)
const cfgKey = (id) => (id === 'rascal' ? 'dirtBuggy.dev.config' : `dirtBuggy.dev.config.${id}`), SURF_KEY = 'dirtBuggy.dev.surface';
const looks = ({ id, short, name, blurb, figures, style, model, view }) => ({ id, short, name, blurb, figures, style, ...(model && { model }), ...(view && { view }) });   // never taken from old saved tweaks
const SURF_DEFAULTS = structuredClone(SURFACES);

// [label, path(s), min, max, step]. Several paths are set together. Ranges are sized around the Rascal.
const SECTIONS = [
  ['Chassis', [
    ['Mass (kg)', 'body.mass', 300, 1500, 5],
    ['CG height (m)', 'body.cgHeight', 0.25, 1.0, 0.01],
    ['Front weight', 'body.weightDistFront', 0.25, 0.65, 0.01],
    ['Pitch inertia ×', 'body.inertiaScale.x', 0.3, 1.8, 0.05],
    ['Yaw inertia ×', 'body.inertiaScale.y', 0.3, 1.8, 0.05],
    ['Roll inertia ×', 'body.inertiaScale.z', 0.3, 1.8, 0.05],
    ['Wheelbase (m)', 'geometry.wheelbase', 1.8, 3.0, 0.01],
    ['Track F (m)', 'geometry.trackFront', 1.2, 2.0, 0.01],
    ['Track R (m)', 'geometry.trackRear', 1.2, 2.0, 0.01],
  ]],
  ['Suspension', [
    ['Spring F (N/m)', 'suspension.front.springRate', 4000, 60000, 250],
    ['Spring R (N/m)', 'suspension.rear.springRate', 4000, 60000, 250],
    ['Bump damp F', 'suspension.front.bumpDamping', 200, 6000, 50],
    ['Bump damp R', 'suspension.rear.bumpDamping', 200, 6000, 50],
    ['Rebound F', 'suspension.front.reboundDamping', 200, 8000, 50],
    ['Rebound R', 'suspension.rear.reboundDamping', 200, 8000, 50],
    ['Fast bump × F', 'suspension.front.fastBumpFactor', 0.1, 1, 0.05],
    ['Fast bump × R', 'suspension.rear.fastBumpFactor', 0.1, 1, 0.05],
    ['Travel F (m)', 'suspension.front.travel', 0.1, 0.45, 0.005],
    ['Travel R (m)', 'suspension.rear.travel', 0.1, 0.45, 0.005],
    ['Anti-roll F', 'suspension.front.antiRollBar', 0, 30000, 250],
    ['Anti-roll R', 'suspension.rear.antiRollBar', 0, 30000, 250],
    ['Camber F (°)', 'suspension.front.camber', -5, 2, 0.1],
    ['Camber R (°)', 'suspension.rear.camber', -5, 2, 0.1],
    ['Toe F (°)', 'suspension.front.toe', -1, 1, 0.05],
    ['Toe R (°)', 'suspension.rear.toe', -1, 1, 0.05],
    ['Caster (°)', 'suspension.front.caster', 0, 15, 0.5],
    ['Ride height (m)', ['suspension.front.rideHeightOffset', 'suspension.rear.rideHeightOffset'], -0.1, 0.15, 0.005],
    ['Anti-dive', 'suspension.antiDive', 0, 1, 0.05],
    ['Anti-squat', 'suspension.antiSquat', 0, 1, 0.05],
  ]],
  ['Tyres', [
    ['Long. grip F (μ)', 'tires.front.peakFrictionX', 0.5, 2.0, 0.01],
    ['Lat. grip F (μ)', 'tires.front.peakFrictionY', 0.5, 2.0, 0.01],
    ['Long. grip R (μ)', 'tires.rear.peakFrictionX', 0.5, 2.0, 0.01],
    ['Lat. grip R (μ)', 'tires.rear.peakFrictionY', 0.5, 2.0, 0.01],
    ['Peak slip angle F (°)', 'tires.front.peakSlipAngle', 3, 18, 0.25],
    ['Peak slip angle R (°)', 'tires.rear.peakSlipAngle', 3, 18, 0.25],
    ['Peak slip ratio', ['tires.front.peakSlipRatio', 'tires.rear.peakSlipRatio'], 0.04, 0.3, 0.005],
    ['Load sensitivity', ['tires.front.loadSensitivity', 'tires.rear.loadSensitivity'], 0, 0.3, 0.01],
    ['Relaxation F (m)', 'tires.front.relaxationLengthY', 0.1, 1.0, 0.01],
    ['Relaxation R (m)', 'tires.rear.relaxationLengthY', 0.1, 1.0, 0.01],
    ['Dirt grip × F', 'tires.front.surfaceGrip.Dirt', 0.5, 2.5, 0.05],
    ['Dirt grip × R', 'tires.rear.surfaceGrip.Dirt', 0.5, 2.5, 0.05],
    ['Grass grip × F', 'tires.front.surfaceGrip.Grass', 0.5, 2.5, 0.05],
    ['Grass grip × R', 'tires.rear.surfaceGrip.Grass', 0.5, 2.5, 0.05],
    ['Loose drag', ['tires.front.looseDrag', 'tires.rear.looseDrag'], 0, 1.5, 0.05],
    ['Rolling resistance', ['tires.front.rollingResistance', 'tires.rear.rollingResistance'], 0, 0.06, 0.001],
  ]],
  ['Engine & gearing', [
    ['Torque ×', '_torqueScale', 0.3, 3, 0.05],
    ['Final drive', 'transmission.finalDrive', 2.5, 8, 0.05],
    ['Shift time (s)', 'transmission.shiftTime', 0.02, 0.5, 0.01],
    ['Auto up-shift (rpm)', 'transmission.autoShiftUpRPM', 4000, 7100, 50],
    ['Auto down-shift (rpm)', 'transmission.autoShiftDownRPM', 1500, 5500, 50],
    ['Engine inertia', 'engine.inertia', 0.03, 0.4, 0.005],
    ['Throttle response', 'engine.throttleResponse', 3, 40, 1],
    ['Engine braking (Nm)', 'engine.engineBrakingTorque', 0, 120, 1],
  ]],
  ['Differential', [
    ['LSD preload (Nm)', 'drivetrain.rearDiff.preload', 0, 400, 5],
    ['Power lock', 'drivetrain.rearDiff.powerLock', 0, 1, 0.05],
    ['Coast lock', 'drivetrain.rearDiff.coastLock', 0, 1, 0.05],
  ]],
  ['Brakes & steering', [
    ['Brake torque (Nm)', 'brakes.maxTorque', 500, 6000, 50],
    ['Brake bias (front)', 'brakes.bias', 0.3, 0.85, 0.01],
    ['Handbrake (Nm)', 'brakes.handbrakeTorque', 0, 4000, 50],
    ['Max steer (°)', 'steering.maxAngle', 15, 75, 1],
    ['Steer speed', 'steering.steerSpeed', 1, 15, 0.25],
    ['Speed sensitivity', 'steering.speedSensitivity', 0, 1, 0.05],
    ['Countersteer assist', 'steering.countersteerAssist', 0, 1, 0.05],
    ['Ackermann', 'steering.ackermann', 0, 1, 0.05],
    ['Pad steer sensitivity', '_steerSens', 0.2, 4, 0.05],
  ]],
  ['Aero', [
    ['Drag (Cd)', 'aero.dragCoefficient', 0.2, 1.5, 0.01],
    ['Frontal area (m²)', 'aero.frontalArea', 0.8, 3, 0.05],
    ['Lift F (Cl)', 'aero.liftCoefFront', -1.5, 0.5, 0.05],
    ['Lift R (Cl)', 'aero.liftCoefRear', -1.5, 0.5, 0.05],
    ['Angular drag', 'aero.angularDrag', 0, 1.5, 0.05],
  ]],
];
const SURFACE_ITEMS = [
  ['Friction', 'friction', 0.2, 1.2, 0.01],
  ['Peak slip ×', 'peakSlipScale', 0.5, 3, 0.05],
  ['Grip falloff', 'falloff', 0, 1, 0.05],
  ['Rolling drag', 'rollingDrag', 0, 0.12, 0.002],
  ['Bumpiness (m)', 'bump', 0, 0.05, 0.001],
];

/**
 * Developer tab (Tab key): live sliders over the car's config and the track's dirt, a telemetry readout,
 * export/import of the config as JSON. Tweaks are kept in localStorage until you reset them.
 */
export class DevPanel {
  constructor(root, app) {
    this.root = root; this.app = app; this.isOpen = false;
    this.open = new Set(['Chassis', 'Tyres']);
    this.base = savedVehicle(); this.key = cfgKey(this.base.id);
    this.torqueScale = 1;
    try { this.torqueScale = JSON.parse(localStorage.getItem(this.key) || 'null')?.torqueScale ?? 1; } catch { /* ignore */ }
  }

  /** the car's config at startup: the preset with any saved tweaks; also restores saved surface values */
  static savedConfig(base = savedVehicle()) {
    let cfg = structuredClone(base);
    try {
      const s = JSON.parse(localStorage.getItem(cfgKey(base.id)) || 'null');
      if (s) cfg = { ...deepMerge(base, s.config), ...looks(base) };
      const surf = JSON.parse(localStorage.getItem(SURF_KEY) || 'null');
      if (surf) for (const [name, vals] of Object.entries(surf)) Object.assign(SURFACES[SURF[name]], vals);
    } catch { /* ignore bad storage */ }
    return cfg;
  }
  get tweaked() { try { return !!localStorage.getItem(this.key) || !!localStorage.getItem(SURF_KEY); } catch { return false; } }

  toggle() { this.isOpen = !this.isOpen; this.root.classList.toggle('open', this.isOpen); if (this.isOpen) this.render(); else document.activeElement?.blur?.(); }

  _save() {
    try {
      localStorage.setItem(this.key, JSON.stringify({ config: this.app.vehicle.config, torqueScale: this.torqueScale }));
      const surf = {};
      for (const s of SURFACES) { const d = SURF_DEFAULTS[s.id]; const ch = {}; for (const [, k] of SURFACE_ITEMS) if (s[k] !== d[k]) ch[k] = s[k]; if (Object.keys(ch).length) surf[s.name.replace(' ', '')] = ch; }
      if (Object.keys(surf).length) localStorage.setItem(SURF_KEY, JSON.stringify(surf)); else localStorage.removeItem(SURF_KEY);
    } catch { /* ignore */ }
  }

  apply(cfg) {
    const v = this.app.vehicle, assists = v.assists;
    v.setConfig(cfg); v.assists = assists;
    this._save();
    this.app.race?.syncSpec();                           // bots in the same model always drive your exact setup
  }

  resetAll() {
    try { localStorage.removeItem(this.key); localStorage.removeItem(SURF_KEY); } catch { /* ignore */ }
    SURF_DEFAULTS.forEach((d, i) => Object.assign(SURFACES[i], d));
    this.torqueScale = 1;
    const v = this.app.vehicle, assists = v.assists;
    v.setConfig(structuredClone(this.base)); v.assists = assists;
    this.app.race?.syncSpec();
    this.app.carView.build(v);
    this.render();
    this.app.hud.toast(`Physics reset to the ${this.base.short} defaults`);
  }

  _slider(label, cur, baseVal, min, max, step, onInput) {
    const r = document.createElement('input'); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = cur;
    const out = document.createElement('span'); out.className = 'val';
    const fmt = (x) => (Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(step < 0.01 ? 3 : 2));
    const mark = () => { out.textContent = fmt(+r.value); out.classList.toggle('changed', Math.abs(+r.value - baseVal) > step / 2); };
    mark();
    r.oninput = () => { mark(); onInput(+r.value); };
    r.onchange = () => r.blur();                         // let go of the slider: the keyboard drives again
    r.ondblclick = () => { r.value = baseVal; mark(); onInput(baseVal); };
    r.title = `Default ${fmt(baseVal)} · double-click to reset`;
    const row = document.createElement('div'); row.className = 'row';
    const l = document.createElement('label'); l.textContent = label;
    row.append(l, r, out);
    return row;
  }

  _section(name, fill) {
    const sec = document.createElement('div'); sec.className = 'section';
    const hd = document.createElement('h3'); hd.textContent = (this.open.has(name) ? '▾ ' : '▸ ') + name;
    hd.onclick = () => { this.open.has(name) ? this.open.delete(name) : this.open.add(name); this.render(); };
    sec.append(hd);
    if (this.open.has(name)) fill(sec);
    return sec;
  }

  render() {
    const app = this.app, v = app.vehicle, cfg = v.config, base = this.base, gl = app.input.data.global;
    this.root.innerHTML = '';
    const p = document.createElement('div'); p.className = 'dev';
    p.innerHTML = `<div class="head"><h2>Developer</h2><button data-x="close">Close (Tab)</button></div>
      <p class="hint">Changes apply live and are kept in this browser. Yellow = changed from the ${this.base.short} default; double-click a slider to reset it.</p>
      <pre class="telemetry" id="devTelemetry"></pre>`;
    // assists
    const as = document.createElement('div'); as.className = 'toggles';
    for (const [k, lbl] of [['abs', 'ABS'], ['tcs', 'Traction ctrl'], ['stability', 'Stability ctrl'], ['autoGearbox', 'Auto gearbox'], ['autoClutch', 'Auto clutch']]) {
      const l = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!v.assists[k];
      c.onchange = () => { v.assists[k] = c.checked; c.blur(); };
      l.append(c, ' ' + lbl); as.append(l);
    }
    p.append(as);
    // diff type
    const dr = document.createElement('div'); dr.className = 'row';
    const dl = document.createElement('label'); dl.textContent = 'Rear diff';
    const ds = document.createElement('select'); for (const o of ['open', 'lsd', 'locked']) ds.append(new Option(o, o)); ds.value = cfg.drivetrain.rearDiff.type;
    ds.onchange = () => { const c = structuredClone(v.config); c.drivetrain.rearDiff.type = ds.value; this.apply(c); ds.blur(); };
    dr.append(dl, ds); p.append(dr);

    for (const [name, items] of SECTIONS) {
      p.append(this._section(name, (sec) => {
        for (const [label, path, min, max, step] of items) {
          const paths = Array.isArray(path) ? path : [path];
          const cur = path === '_torqueScale' ? this.torqueScale : path === '_steerSens' ? gl.steerSensitivity : get(cfg, paths[0]);
          const baseVal = path === '_torqueScale' ? 1 : path === '_steerSens' ? 0.6 : get(base, paths[0]);
          if (cur === undefined) continue;
          sec.append(this._slider(label, cur, baseVal, min, max, step, (val) => {
            if (path === '_steerSens') { gl.steerSensitivity = val; app.input.save(); app.vehicle.steerSensitivity = val; return; }
            const c = structuredClone(app.vehicle.config);
            if (path === '_torqueScale') { this.torqueScale = val; c.engine.torqueCurve = base.engine.torqueCurve.map(([rpm, t]) => [rpm, t * val]); }
            else for (const pp of paths) set(c, pp, val);
            this.apply(c);
            if (/^geometry\.|^suspension\.\w+\.(travel|rideHeightOffset)/.test(paths[0])) app.carView.build(app.vehicle);   // the model follows the wheel positions
          }));
        }
      }));
    }
    for (const sname of ['Dirt', 'Grass']) {
      p.append(this._section(`${sname} surface (track)`, (sec) => {
        const S = SURFACES[SURF[sname]], D = SURF_DEFAULTS[SURF[sname]];
        for (const [label, key, min, max, step] of SURFACE_ITEMS) sec.append(this._slider(label, S[key], D[key], min, max, step, (val) => { S[key] = val; this._save(); }));
      }));
    }

    // export / import / reset
    const io = document.createElement('div'); io.className = 'buttons';
    const ta = document.createElement('textarea'); ta.placeholder = 'Vehicle JSON: export, edit, import';
    const btn = (text, fn, cls = '') => { const b = document.createElement('button'); b.textContent = text; b.className = cls; b.onclick = () => { fn(); b.blur(); }; io.append(b); };
    btn('Export JSON', () => { ta.value = JSON.stringify(app.vehicle.config, null, 2); ta.select(); navigator.clipboard?.writeText(ta.value).catch(() => {}); app.hud.toast('Config copied to clipboard'); });
    btn('Import JSON', () => { try { this.apply(deepMerge(base, JSON.parse(ta.value))); app.carView.build(app.vehicle); this.render(); app.hud.toast('Config imported'); } catch (err) { app.hud.toast(`Invalid JSON: ${err.message}`, 3000); } });
    btn('Reset all', () => this.resetAll(), 'ghost');
    p.append(io, ta);
    p.querySelector('[data-x=close]').onclick = () => this.toggle();
    this.root.append(p);
    this.tele = p.querySelector('#devTelemetry');
  }

  /** live numbers while the tab is open (a few times a second) */
  update(dt) {
    if (!this.isOpen || !this.tele || (this._t = (this._t || 0) + dt) < 0.12) return;
    this._t = 0;
    const v = this.app.vehicle, t = v.telemetry, f1 = (x) => (x ?? 0).toFixed(1).padStart(6);
    const names = ['FL', 'FR', 'RL', 'RR'];
    const wheels = v.wheels.map((w, i) => {
      const load = (w.Fz ?? 0) / 1000, sa = (w.tire.slipAngle ?? 0) * 180 / Math.PI, sr = w.tire.slipRatio ?? 0, sus = w.compression ?? 0;
      return `${names[i]} ${w.contact ? (w.surface?.name ?? '').padEnd(6).slice(0, 6) : 'air   '} load ${f1(load)} kN  slip ${f1(sa)}°  ${sr.toFixed(2).padStart(5)}  susp ${(sus * 100).toFixed(0).padStart(3)} cm`;
    }).join('\n');
    const mph = this.app.hud.mph;
    this.tele.textContent = `${(v.speed * (mph ? 2.23694 : 3.6)).toFixed(0).padStart(3)} ${mph ? 'mph' : 'km/h'}  ${v.rpm.toFixed(0).padStart(5)} rpm  gear ${v.drivetrain.gearbox.gear}  g lat ${(t.gLat ?? 0).toFixed(2)}  long ${(t.gLong ?? 0).toFixed(2)}\nslip angle ${f1((t.slipAngle ?? 0) * 180 / Math.PI)}°  yaw ${f1((t.yawRate ?? 0) * 180 / Math.PI)}°/s\n${wheels}`;
  }
}
