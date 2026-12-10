import { Vehicle } from '../physics/Vehicle.js';
import { BotDriver, BOT_SKILLS, collideCars } from './BotDriver.js';
import { gridSlots } from './RaceStart.js';
import { LapTimer } from './LapTimer.js';
import { vehicleById } from '../vehicles/presets.js';

// 14 opponents, each in its own colour. Each drives the car picked for its slot (by default yours); any bot in the same
// model as you has exactly your setup
export const BOTS = [
  ['Blaze', 0x1e88e5], ['Moss', 0x43a047], ['Rusty', 0xfb8c00], ['Violet', 0x8e24aa], ['Sunny', 0xfdd835], ['Splash', 0x00acc1], ['Rosa', 0xe91e63],
  ['Coal', 0x37474f], ['Snowy', 0xeceff1], ['Lime', 0xc0ca33], ['Cocoa', 0x795548], ['Navy', 0x283593], ['Coral', 0xff7043], ['Mint', 0x26a69a],
];
const DRIVE_EVERY = 5;                                     // physics steps per bot decision (600 Hz / 5 = 120 Hz)
const hex = (c) => '#' + c.toString(16).padStart(6, '0');

/**
 * A race against the bots (the Vehicle Sim's AI driver): grid, lights, positions by distance covered, laps and the finish.
 * cars: a vehicle id per bot slot ('same' or nothing = your car); configFor(id) gives the setup of a model you aren't driving.
 * Rendering is injected (makeView) so the same class runs in the headless test.
 *
 * Engine failures: each bot's engine may blow once in a race (chance `failures`), somewhere between 10% and 90% of the
 * distance. It goes in a cloud of blue smoke (the renderer draws it from `failed`), sometimes drops oil (chance `oil`)
 * on the road behind it, and coasts onto the verge, where it stays for the rest of the race. Some (chance `fire`) catch
 * fire: flames and black smoke that die down over `fireTime` seconds (failed.fire: { t, dur }).
 */
export class Race {
  constructor(world, player, { bots = 10, skill = 2, laps = 5, slot = null, makeView = null, cars = [], configFor = vehicleById, failures = 0, oil = 0.5, fire = 0.25, fireTime = 120 } = {}) {
    this.world = world; this.player = { name: 'You', color: '#ffc20e', isPlayer: true, vehicle: player, lap: new LapTimer(world) };
    this.settings = { bots, skill, laps, failures, oil, fire, fireTime };
    this.solo = bots === 0;                                  // no bots: a timed run over the laps
    this.laps = laps; this.M = world.track.length;
    const n = Math.min(bots, BOTS.length) + 1;
    this.myGrid = Math.max(0, Math.min(n - 1, (slot ?? n) - 1));       // default: you start at the back
    this.bots = [];
    let k = 0;
    for (let g = 0; g < n; g++) {
      if (g === this.myGrid) continue;
      const pick = cars[k] ?? 'same', [name, color] = BOTS[k++];
      const vehicle = new Vehicle(structuredClone(pick === 'same' || pick === player.config.id ? player.config : configFor(pick)), world);
      vehicle.assists = { ...player.assists, autoGearbox: true, autoClutch: true };
      // a small spread of pace so the field strings out instead of running as one block
      const driver = new BotDriver(world, vehicle, BOT_SKILLS[skill], { calibrated: false, paceBias: 0.97 + 0.05 * Math.random() });
      this.bots.push({ name, color: hex(color), vehicle, driver, lap: new LapTimer(world), grid: g, goAt: Infinity, view: makeView?.(vehicle, color) });
    }
    // progress is measured along the track with a bot's tracker; with no bots, a spare one that never drives
    this.ref = this.bots[0]?.driver ?? new BotDriver(world, new Vehicle(structuredClone(player.config), world), BOT_SKILLS[skill], { calibrated: false, learn: false });
  }

  get skill() { return BOT_SKILLS[this.settings.skill]; }
  /** more than one model on the grid */
  get mixed() { return this.bots.some((b) => b.vehicle.config.id !== this.player.vehicle.config.id); }
  get cars() { return [this.player, ...this.bots]; }

  setSkill(i) { this.settings.skill = i; for (const b of this.bots) b.driver.setSkill(BOT_SKILLS[i]); }

  /** the bots in the same model as you get your current setup (after a change in the developer tab), keeping the grip they have learned */
  syncSpec() {
    const pv = this.player.vehicle;
    for (const b of this.bots) {
      if (b.vehicle.config.id !== pv.config.id) continue;
      const v = b.vehicle, d = b.driver, keep = { ...v.assists }, grip = d.carGrip / d.peak;
      v.setConfig(structuredClone(pv.config)); v.assists = keep; v.directSteer = true;
      d.peak = Math.min(v.config.tires.front.peakFrictionY, v.config.tires.rear.peakFrictionY);
      d.carGrip = grip * d.peak; d._corners();
    }
  }

  /** everyone to the grid; returns your slot ({x, z, yaw}) for the app to place your car */
  start() {
    const slots = gridSlots(this.world, this.bots.length + 1);
    for (const b of this.bots) {
      const s = slots[b.grid]; b.driver.placeAtLateral(s.index, s.lat); b.lap.reset(); b.goAt = Infinity; b.driver._oIdx = null;
      b.failed = null; b.vehicle.engineDead = false;
      b.failAt = this.laps && Math.random() < this.settings.failures ? (0.1 + 0.8 * Math.random()) * this.laps * this.M : Infinity;   // (in progress units)
    }
    this.world.oil.length = 0;
    this.clock = 0; this.startTime = null; this.finished = []; this.over = false;
    for (const c of this.cars) { c.idx = undefined; c.progress = null; c.finishTime = null; c.bestLap = null; }
    this.player.lap.reset();
    return slots[this.myGrid];
  }

  /** lights out: each bot goes after its reaction time */
  go() { this.startTime = this.clock; for (const b of this.bots) b.goAt = this.clock + b.driver.skill.react + Math.random() * 0.15; }

  /** one physics step for the bots (your car is stepped by the app) and car-to-car contact. Returns your hardest contact. */
  step(DT) {
    this.clock += DT;
    const all = this._all || (this._all = [this.player.vehicle, ...this.bots.map((b) => b.vehicle)]);
    // the bots think at 120 Hz (each on its own step of five, so the work is spread evenly); their cars run at the full rate
    const tick = this._tick = ((this._tick ?? -1) + 1) % DRIVE_EVERY;
    this.bots.forEach((b, k) => {
      const waiting = this.clock < b.goAt;
      if (waiting) b.vehicle.setInput({ steer: 0, throttle: 0.45, brake: 0, handbrake: 1, clutch: 0 });   // revving on the grid
      else if (b.failed) { if (k % DRIVE_EVERY === tick) this._pullOver(b, DT * DRIVE_EVERY); }
      else if (k % DRIVE_EVERY === tick || b.vehicle.input.handbrake) b.driver.drive(DT * DRIVE_EVERY, b.others || (b.others = all.filter((v) => v !== b.vehicle)));
      b.vehicle.step(DT);
      b.vehicle.wallContact = null;
      if (waiting) { const bv = b.vehicle.body; bv.velocity.x = 0; bv.velocity.z = 0; bv.angularVelocity.y = 0; }
    });
    let bump = 0;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const h = collideCars(all[i], all[j]);
      if (i === 0) bump = Math.max(bump, h);
    }
    return bump;
  }

  /** per frame: lap timers, distance covered, finishes. Returns events. */
  update(dt) {
    const ev = [], d = this.ref, M = this.M;
    for (const c of this.cars) {
      const p = c.vehicle.body.position;
      if (c.isPlayer) c.bestLap = c.lap.best;                  // your lap timer is run by the app
      else if (c.lap.update(dt, p.x, p.z) === 'lap' && c.lap.last.best) c.bestLap = c.lap.best;
      const i = c.idx === undefined || (p.x - d.T[c.idx].x) ** 2 + (p.z - d.T[c.idx].z) ** 2 > 900 ? d.nearestIndex(p.x, p.z) : d._track(p, c.idx);
      if (c.progress === null) c.progress = i > M / 2 ? i - M : i;
      else { let delta = i - c.idx; if (delta > M / 2) delta -= M; else if (delta < -M / 2) delta += M; c.progress += delta; }
      c.idx = i;
      if (!c.isPlayer && !c.failed && c.finishTime === null && c.progress >= c.failAt) { this._fail(c); ev.push({ type: 'failure', car: c }); }
      if (c.failed) continue;
      if (this.laps && c.finishTime === null && this.startTime !== null && c.progress >= this.laps * M) {
        c.finishTime = this.clock - this.startTime; this.finished.push(c);
        ev.push({ type: 'finish', car: c, place: this.finished.length });
        if (c.isPlayer) { this.over = true; ev.push({ type: 'over' }); }
      }
    }
    return ev;
  }

  standings() {
    const by = (a, b) => (b.progress ?? -1e9) - (a.progress ?? -1e9);
    const running = this.cars.filter((c) => c.finishTime === null && !c.failed).sort(by);
    return [...this.finished, ...running, ...this.cars.filter((c) => c.failed).sort(by)];   // retired cars drop to the back
  }

  /** a bot's engine blows: it loses all drive, smokes (see failed.t), maybe spills oil, and heads for the verge */
  _fail(b) {
    const w = this.world, d = b.driver, p = b.vehicle.body.position, i = d.idx ?? d.nearestIndex(p.x, p.z), s = d.T[i], hw = s.w / 2;
    // the side with room for a parked car: its current side if there is space there, else the roomier one
    const room = (side) => { let r = 0; for (; r < 6; r += 0.5) { const o = hw + r + 1.2; if (w.wallDistance(s.x + s.rx * o * side, s.z + s.rz * o * side) < 1.3) break; } return r; };
    const mine = Math.sign(d.lateral(p, i)) || 1, rm = room(mine), ro = room(-mine);
    const side = rm >= 2 || rm >= ro ? mine : -mine, r = Math.max(rm, ro) === rm && side === mine ? rm : ro;
    b.failed = { t: 0, side, out: hw + Math.max(0.2, Math.min(3.5, r - 0.4)) + 0.9, oil: Math.random() < this.settings.oil, dropT: 0, drops: 0, parked: false,
      fire: Math.random() < this.settings.fire ? { dur: this.settings.fireTime } : null };
    b.vehicle.engineDead = true;
  }

  /** a failed car: no drive, steer onto the verge, slow and stop there; drops oil on the road for the first few seconds */
  _pullOver(b, dt) {
    const f = b.failed, v = b.vehicle, d = b.driver, p = v.body.position, T = d.T, M = this.M;
    f.t += dt;
    d.idx = d._track(p, d.idx ?? d.nearestIndex(p.x, p.z));
    const i = d.idx, s = T[i], lat = d.lateral(p, i), want = f.side * f.out;
    if (f.oil && f.t < 5 && v.speed > 2 && Math.abs(lat) < s.w / 2 + 0.5 && (f.dropT -= dt) <= 0 && f.drops < 12) {
      const back = v.body.localDir({ x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: 0 }), L = v.config.body.dimensions.length / 2;
      this.world.oil.push({ x: p.x + back.x * L + (Math.random() - 0.5), z: p.z + back.z * L + (Math.random() - 0.5), r: (f.drops ? 0.7 : 1.6) + Math.random() * 0.7 });
      f.drops++; f.dropT = 0.25 + Math.random() * 0.35;
    }
    // aim at a point ahead on the verge line
    const ahead = Math.max(8, v.speed * 1.2), j = (i + Math.round(ahead / d.step)) % M, t = T[j];
    const tx = t.x + t.rx * want - p.x, tz = t.z + t.rz * want - p.z;
    const fwd = v.body.localDir({ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 0 });
    const ang = Math.atan2(fwd.x * tz - fwd.z * tx, fwd.x * tx + fwd.z * tz);   // + = target to the right
    const maxA = v.config.steering.maxAngle * Math.PI / 180, there = Math.abs(lat - want) < 1.2;
    f.still = v.speed < 0.6 ? (f.still || 0) + dt : 0;
    if ((there && v.speed < 0.6) || (Math.abs(lat) > s.w / 2 + 1 && f.still > 3)) f.parked = true;   // (or stopped off the road against something)
    // coast to the verge, then stop; a car that runs out of momentum short of it rolls on at a crawl (pushed, as marshals would)
    const brake = f.parked ? 1 : there ? 0.7 : 0, creep = !there && v.speed < 2.5 ? 0.35 : 0;
    v.setInput({ steer: f.parked ? 0 : Math.max(-1, Math.min(1, ang / maxA)), throttle: creep, brake, handbrake: f.parked ? 1 : 0, clutch: creep ? 0 : 1 });
  }
  lapOf(c) { const l = Math.floor((c.progress ?? 0) / this.M) + 1; return Math.max(1, this.laps ? Math.min(this.laps, l) : l); }
  gap(a, b) {
    const metres = Math.abs((a.progress ?? 0) - (b.progress ?? 0)) * (1000 / this.M);
    return metres / Math.max(8, (a.vehicle.speed + b.vehicle.speed) / 2);
  }

  /** position, lap and the gap to the car ahead (or behind, when leading) */
  hudHtml() {
    const st = this.standings(), me = st.indexOf(this.player), n = st.length;
    let rel = '';
    if (me > 0) rel = `+${this.gap(st[me - 1], this.player).toFixed(1)} s to <i style="color:${st[me - 1].color}">${st[me - 1].name}</i>`;
    else if (n > 1) rel = `${this.gap(this.player, st[1]).toFixed(1)} s ahead of <i style="color:${st[1].color}">${st[1].name}</i>`;
    if (this.solo) return `<div class="pos"><b>Lap ${this.lapOf(this.player)}</b>/${this.laps}</div><div class="rlap">Time trial · ${this.startTime !== null ? (this.clock - this.startTime).toFixed(1) : '0.0'} s</div>`;
    return `<div class="pos"><b>P${me + 1}</b>/${n}</div><div class="rlap">Lap ${this.lapOf(this.player)}/${this.laps} · ${this.skill.name}</div><div class="rel">${rel}</div>`;
  }

  /** the running order down the side of the screen */
  towerHtml() {
    const mixed = this.mixed;
    return this.standings().map((c, i) => `<div class="${c.isPlayer ? 'me' : ''}${c.failed ? ' out' : ''}"><span>${c.failed ? '–' : i + 1}</span><i style="background:${c.color}"></i>${c.name}${c.failed ? '<em>OUT</em>' : mixed ? `<em>${c.vehicle.config.short}</em>` : ''}</div>`).join('');
  }

  resultsHtml() {
    const f = LapTimer.fmt, st = this.standings(), win = st[0], mixed = this.mixed;
    const rows = st.map((c, i) => {
      const time = c.failed ? `engine, lap ${this.lapOf(c)}` : c.finishTime !== null ? (i === 0 ? f(c.finishTime) : `+${(c.finishTime - win.finishTime).toFixed(3)}`) : `lap ${this.lapOf(c)}`;
      return `<tr class="${c.isPlayer ? 'me' : ''}"><td>${c.failed ? 'DNF' : `P${i + 1}`}</td><td><i style="background:${c.color}"></i>${c.name}</td>${mixed ? `<td>${c.vehicle.config.short}</td>` : ''}<td>${time}</td><td>${f(c.bestLap)}</td></tr>`;
    }).join('');
    const me = st.indexOf(this.player) + 1;
    if (this.solo) return `<h2>Finished</h2><table><tr><th>Time</th><th>Best lap</th></tr><tr class="me"><td>${f(this.player.finishTime)}</td><td>${f(this.player.bestLap)}</td></tr></table><p class="dim">O: race again · Esc: race panel</p>`;
    return `<h2>${me === 1 ? 'Winner!' : `Finished P${me}`}</h2><table><tr><th></th><th>Driver</th>${mixed ? '<th>Car</th>' : ''}<th>Time</th><th>Best lap</th></tr>${rows}</table><p class="dim">O: race again · Esc: race panel</p>`;
  }

  dispose() { for (const b of this.bots) b.view?.dispose?.(); this.bots = []; this._all = null; }
}
