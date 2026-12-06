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
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) e.hToast.classList.remove('on');
  }
}
