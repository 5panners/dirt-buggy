import * as THREE from 'three';
import { World } from './world/World.js';
import { Vehicle } from './physics/Vehicle.js';
import { Vec3 } from './physics/math.js';
import { LapTimer } from './game/LapTimer.js';
import { TrackView } from './render/TrackView.js';
import { CarView } from './render/CarView.js';
import { Effects } from './render/Effects.js';
import { Roost } from './render/Roost.js';
import { Ruts } from './render/Ruts.js';
import { Exhaust } from './render/Exhaust.js';
import { CameraRig } from './render/CameraRig.js';
import { InputManager } from './input/InputManager.js';
import { VehicleAudio } from './audio/VehicleAudio.js';
import { Hud } from './ui/Hud.js';
import { DevPanel } from './ui/DevPanel.js';

const PHYSICS_HZ = 600;          // fixed physics rate, as in the Vehicle Sim: stiff tyres and suspension stay stable
const DT = 1 / PHYSICS_HZ;
const MAX_STEPS_PER_FRAME = 60;

class App {
  constructor() {
    document.getElementById('loadStatus').textContent = 'Grading the clay…';
    setTimeout(() => this.init(), 30);
  }

  init() {
    // ---- renderer / scene
    const renderer = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    document.getElementById('app').append(renderer.domElement);
    const scene = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.25, 6000);
    addEventListener('resize', () => { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

    // ---- world
    this.world = new World();
    const sky = this.world.map.sky;
    scene.fog = new THREE.Fog(sky.fog, sky.fogNear, sky.fogFar);
    scene.add(new THREE.HemisphereLight(0xe3f0ff, 0x5a4a30, 1.0));
    const sun = this.sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 300 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    this.sunDir = new THREE.Vector3(-0.45, 0.75, 0.35).normalize();
    scene.add(sun, sun.target);
    this.trackView = new TrackView(this.world, scene);

    // ---- the buggy
    this.vehicle = new Vehicle(DevPanel.savedConfig(), this.world);   // the Rascal, with any tweaks saved from the developer tab
    this.carView = new CarView(scene);
    this.carView.build(this.vehicle);
    this.effects = new Effects(scene);
    this.exhaust = new Exhaust(scene);
    this.roost = new Roost(scene);
    this.ruts = new Ruts(scene);
    this.rig = new CameraRig(this.camera, renderer.domElement);
    this.rig.groundAt = (x, z) => this.world.heightAt(x, z);
    this.rig.world = this.world;
    this.lap = new LapTimer(this.world);

    // ---- io
    this.input = new InputManager();
    const g = this.input.data.global;
    this.vehicle.directSteer = g.steeringMode === 'wheel';
    this.vehicle.steerSensitivity = g.steerSensitivity;
    this.audio = new VehicleAudio();
    this.hud = new Hud(document.getElementById('hud'));
    this.dev = new DevPanel(document.getElementById('dev'), this);
    this.spawnNames = Object.keys(this.world.spawnPoints());
    this.spawnIndex = 0;
    this.spawn(this.spawnNames[0], true);
    this._keys();

    document.getElementById('loading').classList.add('ready');
    document.getElementById('loadStatus').textContent = 'Click, press a key or a controller button to start';
    this.started = false;
    this._start = () => {
      if (this.started) return;
      this.started = true; this.audio.start();
      document.getElementById('loading').remove();
      this.hud.toast(this.dev.tweaked ? 'Developer tweaks loaded (Tab to see them)' : 'Cross the line to start the clock · H for controls', 3500);
    };
    addEventListener('pointerdown', this._start); addEventListener('keydown', this._start);
    this.acc = 0; this.last = performance.now();
    renderer.setAnimationLoop(() => this.frame());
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

  _keys() {
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab') { e.preventDefault(); this.dev.toggle(); return; }
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      if (e.code === 'KeyF') { this.spawnIndex = (this.spawnIndex + 1) % this.spawnNames.length; this.spawn(this.spawnNames[this.spawnIndex]); }
      else if (e.code === 'KeyU') this.hud.toast(`Speed in ${this.hud.toggleUnits()}`, 900);
      else if (e.code === 'KeyM') this.hud.toast(this.audio.toggleMute() ? 'Sound off' : 'Sound on');
      else if (e.code === 'KeyH') this.hud.toggleHelp();
      else if (e.code === 'KeyG') { const a = this.vehicle.assists; a.autoGearbox = !a.autoGearbox; this.hud.toast(a.autoGearbox ? 'Automatic gearbox' : 'Manual gearbox'); }
    });
  }

  frame() {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    const inp = this.input, v = this.vehicle;
    inp.update(dt);
    // any controller button starts (A is the handbrake, an analog control, so it never shows up in inp.pressed)
    if (!this.started && (Object.values(inp.pressed).some(Boolean) || inp.gamepads().some((g) => g.buttons.some((b) => b.pressed)))) this._start();
    const paused = !this.started;
    this.audio.setPaused(paused);
    if (!paused) {
      if (inp.pressed.camera) { this.rig.next(); this.hud.toast(`Camera: ${this.rig.modeName}`, 1000); }
      if (inp.pressed.menu) this.hud.toggleHelp();
      if (inp.pressed.reset) this.resetToTrack();
      if (inp.pressed.shiftUp || inp.pressed.shiftDown) {
        if (v.assists.autoGearbox) { v.assists.autoGearbox = false; this.hud.toast('Manual gearbox (G toggles)'); }
        inp.pressed.shiftUp ? v.shiftUp() : v.shiftDown();
      }
      const s = inp.state;
      v.setInput({ steer: s.steer, throttle: s.throttle, brake: s.brake, handbrake: s.handbrake, clutch: s.clutch });
      this.acc += dt;
      let n = 0;
      while (this.acc >= DT && n < MAX_STEPS_PER_FRAME) { v.step(DT); this.acc -= DT; n++; }
      if (n === MAX_STEPS_PER_FRAME) this.acc = 0;
      if (v.body.position.y < -30) this.spawn(this.spawnNames[0]);
      const ev = this.lap.update(dt, v.body.position.x, v.body.position.z);
      if (ev === 'start') this.hud.toast('Clock running', 1000);
      else if (ev === 'lap') this.hud.toast(`Lap ${LapTimer.fmt(this.lap.last.time)}${this.lap.last.valid ? (this.lap.last.best ? ' · BEST' : '') : ' · invalid'}`, 3000);
      else if (ev === 'invalid') this.hud.toast('Off the track: lap invalidated', 1500);
      if (v.telemetry.impact > 1.5) this.audio.thump(Math.min(1, v.telemetry.impact / 12));
    }

    // ---- views
    this.carView.update(v, inp.state.brake);
    const wc = v.wallContact;
    if (!paused) {
      this.effects.update(dt, v);
      const cars = [{ view: this.carView, vehicle: v }];
      this.exhaust.update(dt, this.camera, cars);
      this.roost.update(dt, cars);
      this.ruts.update(cars, this.world);
    }
    if (wc) this.audio.scrape = Math.max(this.audio.scrape || 0, wc.scrape);
    this.rig.update(dt, v, inp.buttons.lookBack);
    const p = v.body.position, sd = this.sunDir;
    this.sun.position.set(p.x + sd.x * 120, p.y + sd.y * 120, p.z + sd.z * 120); this.sun.target.position.set(p.x, p.y, p.z);
    this.trackView.sky.position.copy(this.camera.position);
    this.hud.update(dt, v, this.lap);
    this.dev.update(dt);
    if (!paused) {
      this.audio.update(v, false);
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
