import * as THREE from 'three';
import { CarView } from '../render/CarView.js';
import { carEnv } from '../render/carEnv.js';
import { Vehicle } from '../physics/Vehicle.js';
import { Vec3 } from '../physics/math.js';
import { flatWorld } from '../world/flat.js';

/**
 * The turntable on the opening screen: the chosen car, built by the same code as in the race, turning slowly under studio
 * lights. Drag to spin it. It has its own small renderer, thrown away when you drive off.
 */
export class Showroom {
  constructor(canvas) {
    this.canvas = canvas; this.cars = new Map(); this.yaw = -0.65; this.spin = 0.35; this.last = performance.now();
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    carEnv.init(r); carEnv.level = 1;
    const s = this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(15.5, 2, 0.1, 60);
    s.add(new THREE.HemisphereLight(0xfff4e6, 0x5a3a24, 1.1));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.6); key.position.set(-4, 7, 5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 1, far: 20 }); s.add(key);
    const rim = new THREE.DirectionalLight(0xffc98a, 1.2); rim.position.set(5, 3, -6); s.add(rim);
    this.table = new THREE.Group(); s.add(this.table);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.65, 0.1, 72), new THREE.MeshStandardMaterial({ color: 0x3b2417, roughness: 0.7 })); disc.position.y = -0.05; disc.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.56, 0.018, 8, 96), new THREE.MeshBasicMaterial({ color: 0xffc20e })); ring.rotation.x = Math.PI / 2;
    this.table.add(disc, ring);
    canvas.addEventListener('pointerdown', (e) => { this.drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (this.drag === undefined) return; this.yaw += (e.clientX - this.drag) * 0.01; this.drag = e.clientX; });
    for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { this.drag = undefined; });
    r.setAnimationLoop(() => this.frame());
  }

  show(preset) {
    if (!this.cars.has(preset.id)) {
      const vehicle = new Vehicle(structuredClone(preset), flatWorld()), view = new CarView(this.table);
      vehicle.reset(new Vec3(0, preset.body.cgHeight + 0.02, 0), 0);
      vehicle.setInput({ steer: 0, throttle: 0, brake: 1, handbrake: 1, clutch: 0 });
      for (let i = 0; i < 900; i++) vehicle.step(1 / 600);             // let it settle on its springs
      vehicle.wheels[0].steer = vehicle.wheels[1].steer = -0.3;        // front wheels turned a little, as in the brochure
      vehicle.body.position.x = vehicle.body.position.z = 0;
      view.build(vehicle); this.cars.set(preset.id, { vehicle, view });
    }
    for (const [id, c] of this.cars) { c.view.group.visible = c.view.blob.visible = id === preset.id; }
    this.current = this.cars.get(preset.id);
  }

  frame() {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return;
    if (w !== this.w || h !== this.h) { this.w = w; this.h = h; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    if (this.drag === undefined) this.yaw += this.spin * dt;
    this.table.rotation.y = this.yaw;
    this.camera.position.set(0, 2.1, 9.8); this.camera.lookAt(0, 0.58, 0);
    const wait = this.canvas.nextElementSibling; if (wait) wait.hidden = !this.current?.view.loading;
    if (this.current) this.current.view.blob.visible = !this.current.view.loading;
    this.current?.view.update(this.current.vehicle, 0);
    this.renderer.render(this.scene, this.camera);
  }

  /** stop turning while something covers it (the track editor) */
  pause(on) { this.renderer.setAnimationLoop(on ? null : () => this.frame()); }

  dispose() { this.canvas.style.visibility = 'hidden'; this.renderer.setAnimationLoop(null); this.renderer.dispose(); this.renderer.forceContextLoss(); this.cars.clear(); }
}
