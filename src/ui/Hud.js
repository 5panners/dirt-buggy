import { LapTimer } from '../game/LapTimer.js';
import { BUILD } from '../version.js';

/** Speed, gear and revs bottom right, lap times top left, toasts in the middle, a help card on H. */
export class Hud {
  constructor(root, map) {
    root.innerHTML = `
      <div class="laps">
        <div class="track">${(map?.name ?? 'Red Clay Oval').toUpperCase()} · ${((map?.length ?? 1000) / 1000).toFixed(2)} km</div>
        <div class="row"><span>Lap</span><b id="hLap">–</b></div>
        <div class="row big"><span>Time</span><b id="hTime">--:--.---</b></div>
        <div class="row"><span>Last</span><b id="hLast">--:--.---</b></div>
        <div class="row"><span>Best</span><b id="hBest">--:--.---</b></div>
      </div>
      <div class="dash">
        <div class="rev"><div id="hRev"></div></div>
        <div class="dial"><b id="hSpeed">0</b><span id="hUnit">mph</span></div>
        <div class="gear" id="hGear">N</div>
      </div>
      <div class="topc">
        <div class="drift" id="hDrift">
          <div class="d-angle" id="hDAngle">DRIFT</div>
          <div class="d-len"><b id="hDLen">0.0</b><span>m</span></div>
          <div class="d-bar"><div id="hDBar"></div></div>
          <div class="d-stats" id="hDStats"></div>
        </div>
        <div class="jump" id="hJump"><div class="j-title" id="hJTitle">JUMP</div><div class="j-len"><b id="hJLen">0.0</b><span>m</span></div><div class="j-stats" id="hJStats"></div></div>
      </div>
      <div class="fps" id="hFps">-- fps</div>
      <div class="build">build ${BUILD}</div>
      <div class="race" id="hRace"></div>
      <div class="tower" id="hTower"></div>
      <div class="lights" id="hLights"><i></i><i></i><i></i><i></i><i></i></div>
      <div class="results" id="hResults"></div>
      <div class="toast" id="hToast"></div>
      <div class="help" id="hHelp">
        <h2>Dirt Buggy</h2>
        <p><b>W / ↑</b> throttle · <b>S / ↓</b> brake / reverse · <b>A D / ← →</b> steer · <b>Space</b> handbrake</p>
        <p><b>C</b> camera · <b>B</b> look back · <b>V</b> watch the next car · <b>R</b> reset onto the track · <b>F</b> next spawn point</p>
        <p><b>G</b> auto / manual gearbox · <b>E / Q</b> shift up / down · <b>U</b> mph / km/h · <b>M</b> sound · <b>H</b> this help</p>
        <p><b>Esc</b> race panel: bots (up to 10), difficulty, laps; <b>Graphics</b> tab: time of day, sun / moon brightness, shadows, resolution; <b>Engine</b> tab: tune the engine sound, with Listen · <b>O</b> start / end a race · <b>K</b> bot skill · <b>L</b> laps</p>
        <p><b>Tab</b> developer tab: live physics sliders, telemetry, export / import</p>
        <p class="dim">A gamepad works too, or a phone held like a steering wheel (<b>P</b> to pair it). Flick it in, catch the slide on the throttle.</p>
      </div>`;
    this.el = Object.fromEntries([...root.querySelectorAll('[id]')].map((e) => [e.id, e]));
    this.mph = false; this.toastT = 0;
    this.mph = true;                                     // mph unless you've switched to km/h (U)
    try { this.mph = localStorage.getItem('dirtBuggy.units') !== 'kmh'; } catch { /* ignore */ }
    this.drift = { active: false, len: 0, angle: 0, idle: 0, last: null, best: 0 };
    try { this.drift.best = +localStorage.getItem('dirtBuggy.bestDrift') || 0; } catch { /* ignore */ }
    this.drift.hold = 0;                                  // seconds the finished drift stays on screen
    this.jump = { air: 0, from: null, best: 0, hold: 0 };
    try { this.jump.best = +localStorage.getItem('dirtBuggy.bestJump') || 0; } catch { /* ignore */ }
  }

  /** a reset or respawn ends the drift or jump in progress without scoring it */
  cancelDrift() { Object.assign(this.drift, { active: false, len: 0, idle: 0, hold: 0 }); this.jump.air = 0; this.jump.from = null; }

  /**
   * Jump length: the ground distance from where the last wheel leaves the ground to where the first one lands.
   * Only counts flights of over 0.2 s above 30 km/h (so ruts and the spawn drop don't), shown for a couple of seconds.
   */
  _jumpMeter(dt, v) {
    const j = this.jump, e = this.el, p = v.body.position;
    const airborne = v.wheels.every((w) => !w.contact);
    if (airborne) {
      if (!j.from) { j.from = { x: p.x, z: p.z }; j.air = 0; j.kmh = v.speed * 3.6; }
      j.air += dt;
    } else if (j.from) {
      const len = Math.hypot(p.x - j.from.x, p.z - j.from.z);
      if (j.air > 0.2 && j.kmh > 30 && len > 3) {
        const best = len > j.best;
        if (best) { j.best = len; try { localStorage.setItem('dirtBuggy.bestJump', len.toFixed(1)); } catch { /* ignore */ } }
        e.hJTitle.textContent = best ? 'JUMP · BEST!' : 'JUMP';
        e.hJLen.textContent = len.toFixed(1);
        e.hJStats.textContent = `${j.air.toFixed(2)} s in the air · best ${j.best.toFixed(1)} m`;
        e.hJump.classList.toggle('best', best);
        j.hold = 2.5;
      }
      j.from = null; j.air = 0;
    }
    if (j.hold > 0) j.hold -= dt;
    e.hJump.classList.toggle('show', j.hold > 0);
  }

  /**
   * Drift length meter: metres travelled while the buggy is sideways through a bend (body slip angle over 12 degrees,
   * above 20 km/h, rear wheels on the ground; slides on the straights don't count). Short gaps (under 0.6 s: a flick from one lock to the other, a hop over a rut) keep
   * the drift going; spinning past 100 degrees or hitting the wall loses it.
   */
  _driftMeter(dt, v) {
    const d = this.drift, e = this.el;
    const ang = Math.abs(v.telemetry.slipAngle) * 180 / Math.PI, kmh = v.speed * 3.6;
    const rearsDown = v.wheels[2].contact || v.wheels[3].contact;
    // only in the bends: the track at the buggy must be curving (radius under ~170 m; the oval's bends are 60 m)
    const ti = v.world.trackInfo(v.body.position.x, v.body.position.z), cornering = ti.index >= 0 && Math.abs(v.world.track[ti.index].curv) > 0.006;
    const sliding = ang > 12 && ang < 100 && kmh > 20 && rearsDown && cornering;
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
        d.hold = 2; d.wasBest = best;
      }
      d.len = 0;
    }
    if (d.hold > 0 && !d.active) d.hold -= dt;
    const show = d.active || d.hold > 0;
    e.hDrift.classList.toggle('show', show);
    e.hDrift.classList.toggle('live', d.active);
    e.hDrift.classList.toggle('best', !d.active && d.hold > 0 && d.wasBest);
    if (!show) return;
    e.hDAngle.textContent = d.active ? `DRIFT ${Math.round(sliding ? ang : d.angle)}°` : d.wasBest ? 'DRIFT · BEST!' : 'DRIFT';
    e.hDLen.textContent = (d.active ? d.len : d.last ?? 0).toFixed(1);
    const ref = Math.max(d.best, 50);
    e.hDBar.style.width = `${Math.min(100, (d.active ? d.len : d.last ?? 0) / ref * 100).toFixed(1)}%`;
    e.hDBar.classList.toggle('over', d.active && d.len > d.best && d.best > 0);
    e.hDStats.textContent = `last ${d.last !== null ? d.last.toFixed(1) : '–'} m · best ${d.best ? d.best.toFixed(1) : '–'} m`;
  }

  /** race panel under the lap times and the running order down the right (null hides both) */
  setRace(race) {
    const e = this.el, on = !!race;
    e.hRace.classList.toggle('on', on); e.hTower.classList.toggle('on', on && !race.solo);
    if (!on) return;
    const a = race.hudHtml(), b = race.towerHtml();
    if (e.hRace._h !== a) e.hRace.innerHTML = e.hRace._h = a;
    if (e.hTower._h !== b) e.hTower.innerHTML = e.hTower._h = b;
  }
  /** start lights: n red lights lit, shown while the sequence runs */
  setLights(n, show) {
    const e = this.el.hLights;
    e.classList.toggle('on', show);
    [...e.children].forEach((l, i) => l.classList.toggle('lit', i < n));
  }
  showResults(html) { this.el.hResults.innerHTML = html; this.el.hResults.classList.add('on'); this.resultsOpen = true; }
  hideResults() { this.el.hResults.classList.remove('on'); this.resultsOpen = false; }

  toggleUnits() { this.mph = !this.mph; try { localStorage.setItem('dirtBuggy.units', this.mph ? 'mph' : 'kmh'); } catch { /* ignore */ } return this.mph ? 'mph' : 'km/h'; }
  toggleHelp(on) { this.el.hHelp.classList.toggle('on', on); }
  toast(text, ms = 1500) { this.el.hToast.textContent = text; this.el.hToast.classList.add('on'); this.toastT = ms / 1000; }

  /** frames per second, averaged over half a second */
  _fps(dt) {
    this._fN = (this._fN || 0) + 1; this._fT = (this._fT || 0) + dt;
    if (this._fT < 0.5) return;
    const f = this._fN / this._fT, e = this.el.hFps;
    e.textContent = `${Math.round(f)} fps${this.renderScale && this.renderScale < 0.99 ? ` · ${Math.round(this.renderScale * 100)}%` : ''}`;
    e.classList.toggle('low', f < 45);
    this._fN = 0; this._fT = 0;
  }

  update(dt, v, lap) {
    this._fps(dt);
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
    this._jumpMeter(dt, v);
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) e.hToast.classList.remove('on');
  }
}
