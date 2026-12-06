import { LapTimer } from '../game/LapTimer.js';

/** Speed, gear and revs bottom right, lap times top left, toasts in the middle, a help card on H. */
export class Hud {
  constructor(root) {
    root.innerHTML = `
      <div class="laps">
        <div class="track">RED CLAY OVAL · 1.00 km</div>
        <div class="row"><span>Lap</span><b id="hLap">–</b></div>
        <div class="row big"><span>Time</span><b id="hTime">--:--.---</b></div>
        <div class="row"><span>Last</span><b id="hLast">--:--.---</b></div>
        <div class="row"><span>Best</span><b id="hBest">--:--.---</b></div>
      </div>
      <div class="dash">
        <div class="rev"><div id="hRev"></div></div>
        <div class="dial"><b id="hSpeed">0</b><span id="hUnit">km/h</span></div>
        <div class="gear" id="hGear">N</div>
      </div>
      <div class="drift" id="hDrift">
        <div class="d-angle" id="hDAngle">DRIFT</div>
        <div class="d-len"><b id="hDLen">0.0</b><span>m</span></div>
        <div class="d-bar"><div id="hDBar"></div></div>
        <div class="d-stats" id="hDStats"></div>
      </div>
      <div class="toast" id="hToast"></div>
      <div class="help" id="hHelp">
        <h2>Dirt Buggy</h2>
        <p><b>W / ↑</b> throttle · <b>S / ↓</b> brake / reverse · <b>A D / ← →</b> steer · <b>Space</b> handbrake</p>
        <p><b>C</b> camera · <b>B</b> look back · <b>R</b> reset onto the track · <b>F</b> next spawn point</p>
        <p><b>G</b> auto / manual gearbox · <b>E / Q</b> shift up / down · <b>U</b> km/h / mph · <b>M</b> sound · <b>H</b> this help</p>
        <p><b>Tab</b> developer tab: live physics sliders, telemetry, export / import</p>
        <p class="dim">A gamepad works too. Flick it in, catch the slide on the throttle.</p>
      </div>`;
    this.el = Object.fromEntries([...root.querySelectorAll('[id]')].map((e) => [e.id, e]));
    this.mph = false; this.toastT = 0;
    try { this.mph = localStorage.getItem('dirtBuggy.units') === 'mph'; } catch { /* ignore */ }
    this.drift = { active: false, len: 0, angle: 0, idle: 0, last: null, best: 0 };
    try { this.drift.best = +localStorage.getItem('dirtBuggy.bestDrift') || 0; } catch { /* ignore */ }
  }

  /** a reset or respawn ends the drift in progress without scoring it */
  cancelDrift() { Object.assign(this.drift, { active: false, len: 0, idle: 0 }); }

  /**
   * Drift length meter: metres travelled while the buggy is sideways (body slip angle over 12 degrees, above 20 km/h,
   * rear wheels on the ground). Short gaps (under 0.6 s: a flick from one lock to the other, a hop over a rut) keep
   * the drift going; spinning past 100 degrees or hitting the wall loses it.
   */
  _driftMeter(dt, v) {
    const d = this.drift, e = this.el;
    const ang = Math.abs(v.telemetry.slipAngle) * 180 / Math.PI, kmh = v.speed * 3.6;
    const rearsDown = v.wheels[2].contact || v.wheels[3].contact;
    const sliding = ang > 12 && ang < 100 && kmh > 20 && rearsDown;
    const lose = (why) => { if (d.len > 5) this.toast(`${why}: drift lost`, 1400); d.active = false; d.len = 0; d.idle = 0; };
    if (d.active && ang > 100) lose('Spun out');
    else if (d.active && v.wallContact && v.telemetry.impact > 0.8) lose('Wall');
    if (sliding) { d.active = true; d.idle = 0; d.len += v.speed * dt; d.angle = ang; }
    else if (d.active && (d.idle += dt) > 0.6) {
      d.active = false;
      if (d.len >= 5) {
        d.last = d.len;
        const best = d.len > d.best;
        if (best) { d.best = d.len; try { localStorage.setItem('dirtBuggy.bestDrift', d.best.toFixed(1)); } catch { /* ignore */ } }
        this.toast(`Drift ${d.len.toFixed(1)} m${best ? ' · BEST' : ''}`, 1800);
      }
      d.len = 0;
    }
    const show = d.active || d.last !== null || d.best > 0;
    e.hDrift.classList.toggle('show', show);
    e.hDrift.classList.toggle('live', d.active);
    if (!show) return;
    e.hDAngle.textContent = d.active ? `DRIFT ${Math.round(sliding ? ang : d.angle)}°` : 'DRIFT';
    e.hDLen.textContent = (d.active ? d.len : d.last ?? 0).toFixed(1);
    const ref = Math.max(d.best, 50);
    e.hDBar.style.width = `${Math.min(100, (d.active ? d.len : d.last ?? 0) / ref * 100).toFixed(1)}%`;
    e.hDBar.classList.toggle('over', d.active && d.len > d.best && d.best > 0);
    e.hDStats.textContent = `last ${d.last !== null ? d.last.toFixed(1) : '–'} m · best ${d.best ? d.best.toFixed(1) : '–'} m`;
  }

  toggleUnits() { this.mph = !this.mph; try { localStorage.setItem('dirtBuggy.units', this.mph ? 'mph' : 'kmh'); } catch { /* ignore */ } return this.mph ? 'mph' : 'km/h'; }
  toggleHelp(on) { this.el.hHelp.classList.toggle('on', on); }
  toast(text, ms = 1500) { this.el.hToast.textContent = text; this.el.hToast.classList.add('on'); this.toastT = ms / 1000; }

  update(dt, v, lap) {
    const e = this.el, sp = v.speed * (this.mph ? 2.23694 : 3.6);
    e.hSpeed.textContent = Math.round(sp);
    e.hUnit.textContent = this.mph ? 'mph' : 'km/h';
    const g = v.drivetrain.gearbox.gear;
    e.hGear.textContent = g < 0 ? 'R' : g === 0 ? 'N' : String(g);
    const eng = v.config.engine, r = Math.max(0, Math.min(1, (v.rpm - eng.idleRPM * 0.8) / (eng.limiterRPM - eng.idleRPM * 0.8)));
    e.hRev.style.width = `${(r * 100).toFixed(1)}%`;
    e.hRev.classList.toggle('hot', v.rpm > eng.redlineRPM * 0.95);
    e.hLap.textContent = lap.lap ? String(lap.lap) : '–';
    e.hTime.textContent = lap.running ? LapTimer.fmt(lap.lapTime) : '--:--.---';
    e.hTime.classList.toggle('bad', lap.running && !lap.valid);
    e.hLast.textContent = LapTimer.fmt(lap.last?.time);
    e.hBest.textContent = LapTimer.fmt(lap.best);
    this._driftMeter(dt, v);
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) e.hToast.classList.remove('on');
  }
}
