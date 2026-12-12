import * as THREE from 'three';
import { World } from './world/World.js';
import { Vehicle } from './physics/Vehicle.js';
import { Vec3 } from './physics/math.js';
import { LapTimer } from './game/LapTimer.js';
import { TrackView } from './render/TrackView.js';
import { CarView, awaitModels } from './render/CarView.js';
import { carEnv } from './render/carEnv.js';
import { Effects } from './render/Effects.js';
import { Roost } from './render/Roost.js';
import { Ruts } from './render/Ruts.js';
import { Exhaust } from './render/Exhaust.js';
import { Failures } from './render/Failures.js';
import { CameraRig } from './render/CameraRig.js';
import { InputManager } from './input/InputManager.js';
import { PhoneLink } from './input/PhoneLink.js';
import { VehicleAudio } from './audio/VehicleAudio.js';
import { Hud } from './ui/Hud.js';
import { DevPanel } from './ui/DevPanel.js';
import { Graphics } from './render/Graphics.js';
import { RacePanel, MAX_BOTS } from './ui/RacePanel.js';
import { Race } from './game/Race.js';
import { StartLights } from './game/RaceStart.js';
import { BOT_SKILLS } from './game/BotDriver.js';
import { PRESETS, savedVehicle, vehicleById } from './vehicles/presets.js';
import { CircuitSelect, bestLapKey } from './ui/CircuitSelect.js';

const PHYSICS_HZ = 600;          // fixed physics rate, as in the Vehicle Sim: stiff tyres and suspension stay stable
const DT = 1 / PHYSICS_HZ;
const MAX_STEPS_PER_FRAME = 60;

class App {
  constructor() {
    // the opening screen: pick a vehicle and a circuit, then the world is built for it (Esc > Change circuit comes back here)
    awaitModels(PRESETS);                                 // start fetching every car's model now, for the turntable, you and the bots
    this.select = new CircuitSelect(document.getElementById('loading'), async (map) => {
      const car = savedVehicle(), wait = awaitModels([car]);
      if (wait) { document.getElementById('loadStatus').textContent = `Loading the ${car.short}…`; await wait; }
      document.getElementById('loadStatus').textContent = `Grading ${map.name}…`;
      setTimeout(() => this.init(map), 30);
    });
  }

  /** back to the vehicle and circuit screen (a fresh page, so the old world's memory is all freed) */
  changeCircuit() { location.reload(); }

  init(map) {
    // ---- renderer / scene
    const renderer = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.maxPR = Math.min(devicePixelRatio, 2); this.minPR = Math.max(0.6, this.maxPR * 0.5); this.pr = this.maxPR;
    renderer.setPixelRatio(this.pr);
    this.adapt = { n: 0, t: 0, good: 0, cool: 0, top: 0 };
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    document.getElementById('app').append(renderer.domElement);
    carEnv.init(renderer);                                // what glossy cars reflect
    const scene = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.25, 6000);
    addEventListener('resize', () => { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

    // ---- world
    this.world = new World(map);
    const sky = this.world.map.sky;
    scene.fog = new THREE.Fog(sky.fog, sky.fogNear, sky.fogFar);
    this.hemi = new THREE.HemisphereLight(0xe3f0ff, 0x5a4a30, 1.0); scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 300 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);
    this.trackView = new TrackView(this.world, scene);

    // ---- the car
    this.vehicle = new Vehicle(DevPanel.savedConfig(), this.world);   // the vehicle picked on the opening screen, with any tweaks saved from the developer tab
    this.carView = new CarView(scene);
    this.carView.build(this.vehicle);
    this.effects = new Effects(scene);
    this.exhaust = new Exhaust(scene);
    this.failures = new Failures(scene);
    this.roost = new Roost(scene);
    this.ruts = new Ruts(scene);
    this.rig = new CameraRig(this.camera, renderer.domElement);
    this.rig.groundAt = (x, z) => this.world.heightAt(x, z);
    this.rig.world = this.world;
    this.lap = new LapTimer(this.world);
    this.lights = new StartLights();
    this.race = null;

    // ---- io
    this.input = new InputManager();
    const g = this.input.data.global;
    this.vehicle.directSteer = g.steeringMode === 'wheel';
    this.vehicle.steerSensitivity = g.steerSensitivity;
    this.audio = new VehicleAudio();
    this.hud = new Hud(document.getElementById('hud'), map);
    this.phone = this.input.phone = new PhoneLink();        // a phone as the controller (Esc > Phone, or P)
    this.phone.onConnect = (on, device) => this.hud.toast(on ? `${device || 'Phone'} connected: turn it to steer` : 'Phone controller disconnected', 2500);
    this.dev = new DevPanel(document.getElementById('dev'), this);
    this.gfx = new Graphics(this);                       // time of day, sun and moon, shadows, resolution (Esc > Graphics)
    this.racePanel = new RacePanel(document.getElementById('racePanel'), this);
    this.spawnNames = Object.keys(this.world.spawnPoints());
    this.spawnIndex = 0;
    this.spawn(this.spawnNames[0], true);
    this._keys();

    this.started = false;
    this._start = () => {
      if (this.started) return;
      this.started = true; this.audio.start();
      document.getElementById('loading').remove();
      if (this.dev.tweaked) this.hud.toast('Developer tweaks loaded (Tab to see them)', 3500);
      this.startRace(true);                             // straight onto a full grid of random bots, lights and go
    };
    this.acc = 0; this.last = performance.now();
    renderer.setAnimationLoop(() => this.frame());
    this._start();                                      // the card pick was the go
  }

  /**
   * Adaptive resolution: once a second, if the frame rate is under 50 the render scale drops a step (down to half the
   * screen's pixel density, or 0.6); after 5 s running at the display's full rate it creeps back up. A step up that
   * costs frames is undone and not tried again for 30 s.
   */
  _adaptResolution(dt) {
    const a = this.adapt;
    if (document.hidden || dt > 0.25) return;
    a.n++; a.t += dt; a.cool = Math.max(0, a.cool - dt);
    if (a.t < 1) return;
    const fps = a.n / a.t; a.n = 0; a.t = 0;
    a.top = Math.max(a.top * 0.995, Math.min(fps, 240));          // the display's refresh rate, as far as we can tell
    let pr = this.pr;
    if (fps < 50 && pr > this.minPR) { if (a.raised) a.cool = 30; pr = Math.max(this.minPR, pr * 0.85); a.good = 0; }
    else if (fps > a.top * 0.93 && pr < this.maxPR && a.cool <= 0) { if ((a.good += 1) >= 5) { pr = Math.min(this.maxPR, pr * 1.1); a.good = 0; a.raised = true; } }
    else { a.good = 0; a.raised = false; }
    if (Math.abs(pr - this.pr) > 1e-3) { this.pr = pr; this.renderer.setPixelRatio(pr); this.hud.renderScale = pr / this.maxPR; }
  }

  /** a new best valid lap on this circuit is kept for its card */
  _saveBest() {
    const l = this.lap.last; if (!l?.valid) return;
    try { const k = bestLapKey(this.world.map.id, this.vehicle.config.id), old = +localStorage.getItem(k) || Infinity; if (l.time < old) localStorage.setItem(k, l.time.toFixed(3)); } catch { /* ignore */ }
  }

  currentYaw() { const f = this.vehicle.body.localDir(new Vec3(0, 0, 1), new Vec3()); return Math.atan2(f.x, f.z); }

  placeCar(x, z, yaw) {
    let h = -Infinity;                                   // highest ground under the footprint
    for (const dx of [-2, 0, 2]) for (const dz of [-2.5, 0, 2.5]) h = Math.max(h, this.world.heightAt(x + dx, z + dz));
    this.vehicle.reset(new Vec3(x, h + this.vehicle.config.body.cgHeight + 0.25, z), yaw);
    this.lap.reset();
    this.hud?.cancelDrift();
    this.effects.last = [null, null, null, null];
    this.rig.snap = true;
  }

  spawn(name, quiet = false) {
    const sp = this.world.spawnPoints()[name];
    this.placeCar(sp.x, sp.z, sp.yaw);
    if (!quiet) this.hud.toast(name);
  }

  /** R: back onto the clay at the nearest point of the racing line, pointing the right way */
  resetToTrack() {
    const p = this.vehicle.body.position, info = this.world.trackInfo(p.x, p.z), s = this.world.track[Math.max(0, info.index)];
    const lat = Math.max(-4, Math.min(4, info.lat));
    this.placeCar(s.x + s.rx * lat, s.z + s.rz * lat, Math.atan2(s.tx, s.tz));
  }

  // ------------------------------------------------------------------ races
  get raceSettings() { let s = {}; try { s = JSON.parse(localStorage.getItem('dirtBuggy.race') || '{}'); } catch { /* ignore */ } s = { bots: 10, skill: 2, laps: 5, failures: 0.05, oil: 0.5, fire: 0.25, fireTime: 120, ...s }; s.bots = Math.max(0, Math.min(MAX_BOTS, s.bots));
    s.cars = Array.from({ length: MAX_BOTS }, (_, i) => (PRESETS.some((p) => p.id === s.cars?.[i]) ? s.cars[i] : 'same'));   // each bot slot's vehicle
    return s; }
  set raceSettings(s) { try { localStorage.setItem('dirtBuggy.race', JSON.stringify(s)); } catch { /* ignore */ } }

  /** a race as set in the race panel (Esc; O starts one straight away): each bot in the car picked for its slot, you at the back of the grid, the lights, then laps to the flag */
  startRace(full = false) {
    this.endRace(true);
    let { bots, skill, laps, cars, failures, oil, fire, fireTime } = this.raceSettings;
    if (full) {                                           // dropping in: a full grid, each bot in a random car (the panel's picks are left as they were)
      bots = MAX_BOTS;
      cars = this._dropCars ||= Array.from({ length: MAX_BOTS }, () => PRESETS[Math.floor(Math.random() * PRESETS.length)].id);
    }
    const wait = awaitModels(cars.slice(0, bots).filter((id) => id !== 'same').map(vehicleById));
    if (wait && !this._waited) {                          // a bot's car is still downloading: start once it is here (or has failed)
      this.hud.toast('Loading the cars…', 3000);
      if (!this._starting) this._starting = wait.then(() => { this._starting = null; this._waited = true; this.startRace(full); this._waited = false; });
      return;
    }
    this.race = new Race(this.world, this.vehicle, {
      bots, skill, laps, cars, failures, oil, fire, fireTime,
      configFor: (id) => DevPanel.savedConfig(vehicleById(id)),         // with any tweaks you have saved for that car
      makeView: (vehicle, color) => { const view = new CarView(this.scene); view.tint = color; view.build(vehicle); return view; },
    });
    this.race.player.lap = this.lap;
    this.restartRace();
  }

  restartRace() {
    this.trackView.crowd?.calm();
    const slot = this.race.start();
    this.placeCar(slot.x, slot.z, slot.yaw);
    this.lights.begin();
    this.hud.hideResults();
    const nb = this.race.bots.length;
    this.hud.toast(nb ? `${this.race.laps}-lap race · ${nb} bot${nb > 1 ? 's' : ''} (${this.race.skill.name}) · you start P${this.race.myGrid + 1}` : `${this.race.laps}-lap time trial`, 2600);
  }

  endRace(silent = false) {
    this.trackView.crowd?.calm();
    if (!this.race) return;
    for (const b of this.race.bots) { b.view.group.removeFromParent(); b.view.blob.removeFromParent(); b.view.pool.removeFromParent(); this.audio.dropVoice(b); }
    this.audio.dropVoice(this.race.player);
    this.race.dispose(); this.race = null;
    this.world.oil.length = 0;
    if (this.watched) { this.watched = null; this.rig.snap = true; this.rig.trackside = null; }
    this.lights.phase = 'idle'; this.lights.lit = 0;
    this.hud.setRace(null); this.hud.setLights(0, false); this.hud.hideResults();
    if (!silent) this.hud.toast('Race ended');
  }

  /** V: move the camera to the next car in the race (you, then each bot). You keep driving yours. */
  watchNext() {
    const bots = this.race?.bots;
    if (!bots?.length) { this.hud.toast('No other cars to watch (O starts a race)', 1600); return; }
    this.watched = bots[bots.indexOf(this.watched) + 1] || null;
    if (this.watched) this.audio.dropVoice(this.watched);               // it gets the close-up engine voice instead
    this.rig.snap = true; this.rig.trackside = null;
    this.hud.toast(this.watched ? `Watching ${this.watched.name} (V next car)` : 'Back to your car', 1600);
  }

  _keys() {
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab') { e.preventDefault(); this.dev.toggle(); return; }
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      if (e.code === 'KeyV') { if (!e.repeat && this.started && !this.racePanel.isOpen) this.watchNext(); }
      else if (e.code === 'KeyO') { if (this.race && !this.race.over) this.endRace(); else this.startRace(); }
      else if (e.code === 'KeyK') {
        const rs = this.raceSettings, i = (rs.skill + 1) % BOT_SKILLS.length;
        this.raceSettings = { ...rs, skill: i }; this.race?.setSkill(i);
        this.hud.toast(`Bot skill: ${BOT_SKILLS[i].name}`);
      }
      else if (e.code === 'KeyL') {
        const rs = this.raceSettings, opts = [1, 2, 3, 5, 8, 10, 15, 20], laps = opts[(opts.indexOf(rs.laps) + 1) % opts.length];
        this.raceSettings = { ...rs, laps }; this.hud.toast(`Race length: ${laps} laps${this.race ? ' (from the next race)' : ''}`);
      }
      else if (e.code === 'KeyF') { this.endRace(true); this.spawnIndex = (this.spawnIndex + 1) % this.spawnNames.length; this.spawn(this.spawnNames[this.spawnIndex]); }
      else if (e.code === 'KeyU') this.hud.toast(`Speed in ${this.hud.toggleUnits()}`, 900);
      else if (e.code === 'KeyM') this.hud.toast(this.audio.toggleMute() ? 'Sound off' : 'Sound on');
      else if (e.code === 'KeyH') this.hud.toggleHelp();
      else if (e.code === 'KeyP') this.racePanel.openTab('phone');
      else if (e.code === 'KeyG') { const a = this.vehicle.assists; a.autoGearbox = !a.autoGearbox; this.hud.toast(a.autoGearbox ? 'Automatic gearbox' : 'Manual gearbox'); }
    });
  }

  frame() {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    const inp = this.input, v = this.vehicle;
    inp.update(dt);
    // any controller button starts (A is the handbrake, an analog control, so it never shows up in inp.pressed)
    if (!this.started && (Object.values(inp.pressed).some(Boolean) || inp.gamepads().some((g) => g.buttons.some((b) => b.pressed)))) this._start();
    if (this.started && inp.pressed.menu) { this.hud.hideResults(); this.racePanel.toggle(); }   // Esc / Start: the race panel
    else this.racePanel.update(dt, inp);
    const paused = !this.started || this.racePanel.isOpen;
    if (!paused && this.autoRes) this._adaptResolution(dt);
    this.audio.setPaused(paused);                                         // (the Engine tab's Listen still plays)
    if (!paused) {
      if (inp.pressed.camera) { this.rig.next(); this.hud.toast(`Camera: ${this.rig.modeName}`, 1000); }
      if (inp.pressed.reset) this.resetToTrack();
      if (inp.pressed.shiftUp || inp.pressed.shiftDown) {
        if (v.assists.autoGearbox) { v.assists.autoGearbox = false; this.hud.toast('Manual gearbox (G toggles)'); }
        inp.pressed.shiftUp ? v.shiftUp() : v.shiftDown();
      }
      const s = inp.state, held = this.lights.held, race = this.race;   // on the grid: handbrake on (you can rev), car pinned
      v.setInput(held ? { steer: s.steer, throttle: s.throttle, brake: 0, handbrake: 1, clutch: 0, reverse: false } : { steer: s.steer, throttle: s.throttle, brake: s.brake, handbrake: s.handbrake, clutch: s.clutch, reverse: s.reverse });
      this.acc += dt;
      let n = 0, bump = 0;
      while (this.acc >= DT && n < MAX_STEPS_PER_FRAME) {
        v.step(DT);
        if (race) bump = Math.max(bump, race.step(DT));
        if (held) { v.body.velocity.x = 0; v.body.velocity.z = 0; v.body.angularVelocity.y = 0; }
        this.acc -= DT; n++;
      }
      if (n === MAX_STEPS_PER_FRAME) this.acc = 0;
      if (bump > 1.5) this.audio.thump(Math.min(1, bump / 12));
      const lev = this.lights.update(dt);
      if (lev === 'out') { race?.go(); this.hud.toast('GO!', 1000); }
      this.hud.setLights(this.lights.lit, this.lights.phase === 'lights' || (this.lights.phase === 'go' && this.lights.t < 1));
      if (race) {
        for (const b of race.bots) if (b.vehicle.body.position.y < -30) b.driver.placeAt(b.driver.idx);
        for (const e of race.update(dt)) {
          if (e.type === 'finish' && !e.car.isPlayer && e.place === 1) this.hud.toast(`${e.car.name} wins!`, 2000);
          if (e.type === 'finish' && e.car.isPlayer && e.place === 1 && race.bots.length) { this.trackView.crowd?.win(); this.hud.toast('YOU WIN!', 3000); }
          if (e.type === 'over') this.hud.showResults(race.resultsHtml());
          if (e.type === 'failure') {
            this.hud.toast(`${e.car.name}: ${e.car.failed.fire ? 'engine fire!' : 'engine failure'}${e.car.failed.oil ? ' · oil on track!' : ''}`, 2600);
            const c = (this.watched?.vehicle || v).body.position, p = e.car.vehicle.body.position, d = Math.hypot(p.x - c.x, p.z - c.z);
            if (d < 120) this.audio.thump(Math.min(1, 40 / (d + 20)));                // the bang, if it's near enough to hear
          }
        }
      }
      if (v.body.position.y < -30) this.spawn(this.spawnNames[0]);
      const ev = this.lap.update(dt, v.body.position.x, v.body.position.z);
      if (ev === 'lap') this._saveBest(), this.hud.toast(`Lap ${LapTimer.fmt(this.lap.last.time)}${this.lap.last.valid ? (this.lap.last.best ? ' · BEST' : '') : ' · invalid'}`, 3000);
      else if (ev === 'invalid') this.hud.toast('Off the track: lap invalidated', 1500);
      if (v.telemetry.impact > 1.5) this.audio.thump(Math.min(1, v.telemetry.impact / 12));
    }

    // ---- views
    this.carView.update(v, inp.state.brake);
    if (this.race) {
      for (const b of this.race.bots) b.view.update(b.vehicle, b.vehicle.input.brake);
      if ((this._raceHud = (this._raceHud || 0) + 1) % 6 === 1) this.hud.setRace(this.race);   // a few times a second is plenty
    }
    const wc = v.wallContact;
    if (!paused) {
      this.effects.update(dt, v);
      const cars = [{ view: this.carView, vehicle: v }];
      if (this.race) for (const b of this.race.bots) cars.push({ view: b.view, vehicle: b.vehicle });
      this.exhaust.update(dt, this.camera, cars);
      this.failures.update(dt, this.race, this.world);
      this.roost.update(dt, cars);
      this.ruts.update(cars, this.world);
      if (this.trackView.crowd) this.audio.crowd(this.trackView.crowd.update(dt, cars.map((c) => c.vehicle)));
    }
    if (wc) this.audio.scrape = Math.max(this.audio.scrape || 0, wc.scrape);
    const cam = this.watched?.vehicle || v;                              // the car the camera (and your ears) are on
    this.rig.update(dt, cam, inp.buttons.lookBack);
    this.gfx.update(paused ? 0 : dt, cam);
    this.trackView.sky.position.copy(this.camera.position);
    this.hud.update(dt, v, this.lap);
    if (this.phone.connected) { const g = v.drivetrain.gearbox.gear; this.phone.tell(v.speed * 3.6, g < 0 ? 'R' : g === 0 ? 'N' : String(g)); }
    this.dev.update(dt);
    if (!paused) {
      this.audio.update(cam, cam !== v);
      if (this.race) {                                     // the five nearest other cars are heard, placed around the camera's car
        const p0 = cam.body.position, d2 = (b) => (b.vehicle.body.position.x - p0.x) ** 2 + (b.vehicle.body.position.z - p0.z) ** 2;
        const others = [this.race.player, ...this.race.bots].filter((c) => c.vehicle !== cam).sort((a, b) => d2(a) - d2(b));
        this.audio.updateOthers(cam, others.slice(0, 5).map((c, i) => ({ key: c, vehicle: c.vehicle, index: i })));
        const keep = new Set(others.slice(0, 8));
        for (const c of [this.race.player, ...this.race.bots]) if (!keep.has(c)) this.audio.dropVoice(c);   // don't keep fourteen engines running
      }
      const t = v.telemetry;
      let rough = 0;
      for (const w of v.wheels) if (w.contact && w.surface) rough = Math.max(rough, w.surface.bump * 30 * Math.min(1, v.speed / 20));
      const moving = Math.min(1, Math.max(0, (v.speed - 1.5) / 4));
      const slip = Math.max(0, Math.min(1, (t.maxSlip || 0) - 0.85)) * moving;
      inp.rumble(Math.min(1, t.impact), Math.min(1, slip * 0.8 + rough + (wc ? Math.min(0.6, wc.scrape * 0.04) : 0)));
    }
    v.wallContact = null;
    this.renderer.render(this.scene, this.camera);
  }
}

window.app = new App();
