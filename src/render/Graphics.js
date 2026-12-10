import * as THREE from 'three';
import { lighting } from './lighting.js';
import { carEnv } from './carEnv.js';

const KEY = 'dirtBuggy.gfx';
export const GFX_DEFAULTS = { hour: 14, clock: false, sunMax: 2.4, moonMax: 0.6, shadowDist: 40, resScale: 'auto' };
export const RES_SCALES = ['auto', 0.5, 0.6, 0.7, 0.8, 0.9, 1];

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const C = (h) => new THREE.Color(h);
// sky colours at noon, at sunset (sun on the horizon) and at night: [top, horizon]
const SKY = { day: [C(0x3f7fd0), C(0xd6e4f0)], dusk: [C(0x34508c), C(0xf2a66a)], night: [C(0x060d22), C(0x15244a)] };

const SKY_VERT = 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const SKY_FRAG = `
uniform vec3 top; uniform vec3 bottom; uniform vec3 glow; uniform vec3 sunDir; uniform vec3 moonDir; uniform vec3 sunCol;
uniform float sunVis; uniform float moonVis; uniform float starVis; uniform float glowAmt;
varying vec3 vP;
float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main(){
  vec3 d = normalize(vP);
  float t = clamp(d.y * 2.2, 0.0, 1.0);
  vec3 col = mix(bottom, top, pow(t, 0.7));
  // warm glow round the sun when it's low
  float sa = dot(d, sunDir);
  col += glow * glowAmt * (pow(max(sa, 0.0), 5.0) * 0.6 + pow(max(sa, 0.0), 40.0) * 0.5) * (1.0 - t * 0.6);
  // stars: tiny points from a hashed grid, twinkle-free, fading out near the horizon
  if (starVis > 0.0) {
    vec3 p = d * 260.0, c = floor(p), f = fract(p) - 0.5;
    float h = hash(c);
    float s = step(0.9955, h) * smoothstep(0.36, 0.0, length(f)) * (0.35 + 0.9 * fract(h * 97.0));
    col += vec3(0.9, 0.93, 1.0) * s * starVis * smoothstep(0.0, 0.25, d.y);
  }
  // sun: a hot disc, a tight bloom and a wide halo
  float disc = smoothstep(0.99955, 0.99975, sa);
  col += sunCol * sunVis * (disc * 8.0 + pow(max(sa, 0.0), 900.0) * 2.0 + pow(max(sa, 0.0), 60.0) * 0.25);
  // moon: a pale mottled disc with a soft halo
  float ma = dot(d, moonDir);
  float md = smoothstep(0.99945, 0.99962, ma);
  // dark maria and lighter highlands, a little limb darkening
  float maria = smoothstep(0.4, 0.65, noise(d * 120.0 + 7.0)) * 0.3 + smoothstep(0.5, 0.72, noise(d * 260.0 + 1.0)) * 0.12;
  float limb = smoothstep(0.99945, 0.99995, ma);
  float mott = (0.92 - maria + 0.05 * noise(d * 700.0)) * (0.78 + 0.22 * limb);
  // the soft halo sits round the disc, not on it, so the face keeps its markings
  col += vec3(0.45, 0.52, 0.7) * moonVis * (1.0 - md) * (pow(max(ma, 0.0), 2500.0) * 0.35 + pow(max(ma, 0.0), 120.0) * 0.08);
  col = mix(col, vec3(0.98, 0.98, 0.93) * mott, md * moonVis);
  gl_FragColor = vec4(col, 1.0);
}`;

/**
 * Time of day and the graphics options in the Esc panel's Graphics tab: sun and moon (each with a maximum brightness),
 * the sky with a visible sun and moon and stars at night, the fog and ambient light, the buggies' headlights and the
 * floodlights, the shadow distance and the resolution scale. Settings are kept in the browser.
 */
export class Graphics {
  constructor(app) {
    this.app = app;
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* ignore */ }
    this.s = { ...GFX_DEFAULTS, ...saved };
    this.sunDir = new THREE.Vector3(); this.moonDir = new THREE.Vector3(); this.lightDir = new THREE.Vector3(0, 1, 0);
    const sky = app.trackView.sky;
    sky.material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() }, glow: { value: new THREE.Color(0xffa35c) },
        sunDir: { value: this.sunDir }, moonDir: { value: this.moonDir }, sunCol: { value: new THREE.Color(0xfff0d0) },
        sunVis: { value: 1 }, moonVis: { value: 0 }, starVis: { value: 0 }, glowAmt: { value: 0 },
      },
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
    });
    this.u = sky.material.uniforms;
    this.applyShadows();
    this.applyResolution();
  }

  save() { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* ignore */ } }
  set(key, value) {
    this.s[key] = value; this.save();
    if (key === 'shadowDist') this.applyShadows();
    if (key === 'resScale') this.applyResolution();
  }
  reset() { this.s = { ...GFX_DEFAULTS }; this.save(); this.applyShadows(); this.applyResolution(); }

  get hourText() { const h = ((this.s.hour % 24) + 24) % 24, m = Math.round((h % 1) * 60) % 60; return `${String(Math.floor(h)).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }

  /** shadows are cast in a box round the car: half its width is the shadow distance */
  applyShadows() {
    const cam = this.app.sun.shadow.camera, d = this.s.shadowDist;
    Object.assign(cam, { left: -d, right: d, top: d, bottom: -d, near: 1, far: d * 2 + 260 });
    cam.updateProjectionMatrix();
    this.reach = Math.max(120, d + 100);
  }

  /** 'auto' lets the game lower the resolution when the frame rate drops; a number fixes it (share of the screen's pixels) */
  applyResolution() {
    const app = this.app, r = this.s.resScale;
    app.autoRes = r === 'auto';
    const pr = r === 'auto' ? app.maxPR : Math.max(0.3, app.maxPR * r);
    app.pr = pr; app.renderer.setPixelRatio(pr); app.hud && (app.hud.renderScale = pr / app.maxPR);
  }

  /** per frame: move the sun and moon, light and colour everything for the hour, follow the car with the shadow box */
  update(dt, focus) {
    const s = this.s, app = this.app;
    if (s.clock && dt < 0.25) s.hour = (s.hour + dt / 60) % 24;         // a running clock: an hour a minute
    // sun path: rises in the east (+x) at 06:00, highest at noon, sets in the west at 18:00; tilted to the south (+z)
    const a = (s.hour - 6) / 12 * Math.PI;
    this.sunDir.set(Math.cos(a) * 0.9, Math.sin(a), 0.42).normalize();
    this.moonDir.set(-this.sunDir.x, -this.sunDir.y, this.sunDir.z * 0.6 + 0.15).normalize();  // roughly opposite, a full moon
    const sy = this.sunDir.y, my = this.moonDir.y;
    const day = smooth(-0.12, 0.22, sy);                 // 0 at night, 1 in full day
    const dusk = Math.max(0, 1 - Math.abs(sy) / 0.28) * smooth(-0.2, 0.0, sy);   // sun near the horizon
    // sky
    const [dt0, db0] = SKY.day, [nt, nb] = SKY.night, [kt, kb] = SKY.dusk;
    this.u.top.value.copy(nt).lerp(dt0, day).lerp(kt, dusk * 0.6);
    this.u.bottom.value.copy(nb).lerp(db0, day).lerp(kb, dusk * 0.85);
    this.u.glowAmt.value = dusk * 1.4 + 0.15 * day;
    this.u.sunVis.value = smooth(-0.04, 0.02, sy);
    this.u.moonVis.value = smooth(-0.04, 0.04, my) * (1 - day * 0.85);
    this.u.starVis.value = (1 - smooth(-0.25, 0.02, sy)) * 0.9;
    this.u.sunCol.value.setRGB(1, 0.78 + 0.2 * smooth(0, 0.4, sy), 0.55 + 0.4 * smooth(0, 0.5, sy));
    app.scene.fog.color.copy(this.u.bottom.value);
    // the one shadow-casting light is the sun by day and the moon by night
    const sunI = s.sunMax * smooth(-0.02, 0.25, sy), moonI = s.moonMax * 0.35 * smooth(-0.02, 0.25, my) * (1 - day);
    const useSun = sunI >= moonI;
    this.lightDir.copy(useSun ? this.sunDir : this.moonDir);
    app.sun.intensity = useSun ? sunI : moonI;
    if (useSun) app.sun.color.setRGB(1, 0.8 + 0.18 * smooth(0, 0.35, sy), 0.62 + 0.33 * smooth(0, 0.4, sy));
    else app.sun.color.setHex(0x9fb4e8);
    // ambient: blue sky by day, moonlit blue at night, plus a warm wash from the floodlights after dark
    const dark = 1 - day, flood = smooth(0.4, 0.9, dark);
    app.hemi.intensity = 0.25 + 0.85 * day + s.moonMax * 0.25 * dark + 0.55 * flood;
    app.hemi.color.setRGB(0.89 * day + (0.5 + 0.5 * flood) * dark, 0.94 * day + (0.55 + 0.4 * flood) * dark, 1.0 * day + (0.75 + 0.1 * flood) * dark);
    app.hemi.groundColor.setRGB(0.35 * day + 0.12 * dark, 0.29 * day + 0.1 * dark, 0.19 * day + 0.1 * dark);
    carEnv.level = 0.07 + 0.93 * day + 0.08 * flood;      // reflections follow the daylight
    lighting.dark = smooth(0.35, 0.85, dark);             // headlights and lamps
    if (app.trackView.lampMat) app.trackView.lampMat.emissiveIntensity = 0.4 + 3.5 * flood;
    // shadow box follows the car
    const p = focus.body.position, d = this.lightDir, r = this.reach;
    app.sun.position.set(p.x + d.x * r, p.y + d.y * r, p.z + d.z * r); app.sun.target.position.set(p.x, p.y, p.z);
  }
}
