// Procedural WebAudio. A shared mixer (volumes saved in the browser) plus a complete sound model per car:
//   engine (slices of a recording, RecordedEngine.js; a synth until it has loaded or if it can't), intake noise,
//   turbo whine, tyre squeal, loose-surface rumble,
//   kerb rumble, wall scrape, wind (own car only), and one-shot impacts (landings, bumps, wall and car hits).
// The player's car plays straight to the speakers; every opponent is its own voice, placed in space:
// volume falls with distance, stereo pan follows its bearing, high frequencies roll off, and the pitch
// shifts with the closing speed (Doppler).

import { RecordedEngine, analyseEngine, RECORDING, gritCurve, pitchAt } from './RecordedEngine.js';

export const AUDIO_DEFAULTS = {
  master: 0.5, engine: 1, tyres: 1, impacts: 1, wind: 1, opponents: 1, commentary: 1,
  spatial: true, doppler: true, muted: false,
};
const KEY = 'dirtBuggy.audio';

/** everything about the engine sound, tuned on the Engine tab (Esc) and kept in the browser */
export const ENGINE_TUNE_DEFAULTS = {
  source: 'recording',                                  // or 'synth'
  pitchIdle: 1, pitchMid: 2.6, pitchTop: 4.5, pitchCurve: 1,   // playback speed × the recording at idle, half revs, redline
  volume: 1, throttleBoost: 1, revsBoost: 1, idleVolume: 1,     // multipliers on the built-in levels
  brightIdle: 4500, brightRevs: 0.6, brightThrottle: 5000, resonance: 0.7,   // low-pass: Hz, + Hz per rpm, + Hz on throttle
  bass: 0, presence: 4, presenceHz: 2500, grit: 0,               // dB, dB, Hz, 0..1 soft clipping
  slice: 90,                                                     // ms; slices overlap by half
  intake: 1, turbo: 1,                                           // the extra noises
};
const TUNE_KEY = 'dirtBuggy.engineTune';
const SPEED_OF_SOUND = 343;

/**
 * One full engine cycle (two crank turns) as a waveform. The strong harmonics are the firing note (every cyl-th); the
 * weak ones between them are the cylinders not being quite alike, which gives the burble. One oscillator plays it, so
 * everything stays locked together and is heard as a single engine. Fixed pseudo-random phases keep it from buzzing.
 */
function engineWave(ctx, cyl) {
  const N = 48, re = new Float32Array(N), im = new Float32Array(N);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let h = 1; h < N; h++) {
    const amp = h % cyl === 0 ? (h / cyl) ** -1.05 : h % (cyl / 2) === 0 ? 0.34 * (h / 2) ** -0.7 : (0.12 + 0.14 * rnd()) * h ** -0.55;
    const ph = rnd() * Math.PI * 2;
    re[h] = amp * Math.cos(ph); im[h] = amp * Math.sin(ph);
  }
  return ctx.createPeriodicWave(re, im);
}

export class VehicleAudio {
  constructor() {
    this.ctx = null; this.paused = false; this.voices = new Map();
    this.settings = { ...AUDIO_DEFAULTS };
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* ignore */ }
    this.tune = { ...ENGINE_TUNE_DEFAULTS };
    try { Object.assign(this.tune, JSON.parse(localStorage.getItem(TUNE_KEY) || '{}')); } catch { /* ignore */ }
    this.player = null; this.previewing = false;
  }
  setTune(key, value) { this.tune[key] = value; try { localStorage.setItem(TUNE_KEY, JSON.stringify(this.tune)); } catch { /* ignore */ } }
  resetTune() { Object.assign(this.tune, ENGINE_TUNE_DEFAULTS); try { localStorage.removeItem(TUNE_KEY); } catch { /* ignore */ } }

  /**
   * Engine tab: play your engine at these revs (0..1) and throttle while the game is paused, or stop (revs null).
   * config = your car's config; body = its body (for the parts that read it).
   */
  revPreview(revs, load, config, body) {
    if (!this.ctx || !this.player) return;
    const was = this.previewing; this.previewing = revs != null;
    if (!this.previewing) { if (was) this.carBus.gain.setTargetAtTime(this.paused ? 0 : 1, this.ctx.currentTime, 0.05); return; }
    if (!was) {
      this.ctx.resume();
      for (const v of this.voices.values()) v.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);   // the bots keep quiet
      this.carBus.gain.setTargetAtTime(1, this.ctx.currentTime, 0.05);
      this.crowd(0);                                                                 // and so does the grandstand
    }
    const e = config.engine, idle = e.idleRPM || 1000;
    const fake = { config, drivetrain: { engine: { rpm: idle + revs * (e.redlineRPM - idle), effectiveThrottle: load } }, wheels: [], speed: 0, telemetry: { impact: 0 }, body };
    this.player.vehicle = fake; this.player.update(fake, null);
  }
  get muted() { return this.settings.muted; }

  save() { try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch { /* ignore */ } }
  /** change a setting (volume 0..1.5 or a boolean) and apply it at once */
  set(key, value) { this.settings[key] = value; this.save(); this._applyMaster(); }
  resetSettings() { Object.assign(this.settings, AUDIO_DEFAULTS); this.save(); this._applyMaster(); }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.connect(ctx.destination);
    this.carBus = ctx.createGain(); this.carBus.connect(this.master);                  // everything the cars make (muted while paused)
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.shaperCurve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; this.shaperCurve[i] = Math.tanh(x * 2.5); }
    this._applyMaster();
    this.player = new CarVoice(this, null, { spatial: false });
    fetch(new URL(`../../assets/${RECORDING.file}`, import.meta.url))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))).then((b) => ctx.decodeAudioData(b))
      .then((buf) => { this.recording = analyseEngine(buf, RECORDING); }).catch((e) => console.warn('engine recording not loaded, using the synth', e));
  }

  _applyMaster() {
    if (!this.ctx) return;
    const s = this.settings, t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.master, t, 0.03);
  }
  /** the race commentator: a voice from the browser's own speech synthesis (no sound files), at the commentary level */
  say(text, { rate = 1.12, pitch = 1.05 } = {}) {
    const vol = this.settings.muted ? 0 : Math.min(1, this.settings.commentary * Math.min(1, this.settings.master * 1.6));
    if (!vol || typeof speechSynthesis === 'undefined') return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = rate; u.pitch = pitch; u.volume = vol;
      const voices = speechSynthesis.getVoices(), pick = voices.find((v) => /^en[-_]GB/i.test(v.lang) && /male|daniel|oliver|arthur/i.test(v.name)) || voices.find((v) => /^en[-_]GB/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang));
      if (pick) { u.voice = pick; u.lang = pick.lang; }
      speechSynthesis.speak(u);
    } catch { /* speech not available */ }
  }
  toggleMute() { this.set('muted', !this.settings.muted); return this.settings.muted; }
  /** the grandstand's roar, 0..1: a wash of voices that swells and wavers, with whistles when it's wild */
  crowd(level) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (!this._crowd) {
      const gain = ctx.createGain(); gain.gain.value = 0; gain.connect(this.carBus);
      const voice = (f, q, g) => { const bp = ctx.createBiquadFilter(), v = ctx.createGain(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; v.gain.value = g; this.noise().connect(bp).connect(v).connect(gain); return { bp, v }; };
      this._crowd = { gain, voices: [voice(550, 1.4, 1), voice(1100, 2, 0.7), voice(2400, 3, 0.25)], whistle: 0 };
    }
    const c = this._crowd;
    c.gain.gain.setTargetAtTime(level * level * 0.5 + level * 0.08, t, 0.15);
    c.voices.forEach((v, i) => v.bp.frequency.setTargetAtTime([550, 1100, 2400][i] * (0.85 + Math.random() * 0.3), t, 0.2));
    if (level > 0.6 && t > c.whistle) {
      c.whistle = t + 0.25 + Math.random() * 0.7;
      const o = ctx.createOscillator(), g = ctx.createGain(), f = 1800 + Math.random() * 1400;
      o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (0.8 + Math.random() * 0.5), t + 0.3);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.035, t + 0.05); g.gain.linearRampToValueAtTime(0.0001, t + 0.32);
      o.connect(g).connect(this.carBus); o.start(t); o.stop(t + 0.35);
    }
  }
  /** the game is paused (menu open): the cars fall silent, previews still play */
  setPaused(p) {
    if (!this.ctx || p === this.paused) return; this.paused = p;
    if (!this.previewing) this.carBus.gain.setTargetAtTime(p ? 0 : 1, this.ctx.currentTime, 0.05);
  }

  noise(voiceOut) {                                                                      // a looping noise source at a random offset
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.start(0, Math.random() * 1.8); return s;
  }

  // ---- the player's car (the API main.js already uses)
  get scrape() { return this.player?.scrape || 0; }
  set scrape(v) { if (this.player) this.player.scrape = v; }
  thump(strength) { this.player?.hit(strength); }
  /** the close-up voice: your car, or (foreign) the car the Follow camera watches, whose hits come from the physics step */
  update(vehicle, foreign = false) {
    if (!this.player) return;
    if (this.player.foreign !== foreign || this.player.vehicle !== vehicle) { this.player.scrape = 0; this.player.prevImpact = vehicle.telemetry?.impact ?? 0; }
    this.player.foreign = foreign; this.player.vehicle = vehicle;
    this.player.update(vehicle, null);
  }

  /** an opponent's voice (created on first use, once the audio context exists) */
  voiceFor(key, vehicle, index = 0) {
    if (!this.ctx) return null;
    let v = this.voices.get(key);
    if (!v) { v = new CarVoice(this, vehicle, { spatial: true, index }); this.voices.set(key, v); }
    return v;
  }
  dropVoice(key) { const v = this.voices.get(key); if (v) { v.dispose(); this.voices.delete(key); } }
  dropAll() { for (const v of this.voices.values()) v.dispose(); this.voices.clear(); }

  /**
   * Update every opponent voice. listener = the player's vehicle; entries = [{ key, vehicle, index }].
   * Hits recorded on vehicle.audioHit by the physics step are played here.
   */
  updateOthers(listener, entries) {
    if (!this.ctx) return;
    const lp = listener.body.position, lv = listener.body.velocity;
    const fwd = listener.body.localDir({ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 0 }), rx = fwd.z, rz = -fwd.x;   // listener's right-hand direction
    const live = new Set();
    for (const { key, vehicle, index } of entries) {
      const v = this.voiceFor(key, vehicle, index); if (!v) continue;
      live.add(key);
      const dx = vehicle.body.position.x - lp.x, dy = vehicle.body.position.y - lp.y, dz = vehicle.body.position.z - lp.z;
      const dist = Math.hypot(dx, dy, dz) || 0.01, nx = dx / dist, ny = dy / dist, nz = dz / dist;
      const vel = vehicle.body.velocity, radial = (vel.x - lv.x) * nx + (vel.y - lv.y) * ny + (vel.z - lv.z) * nz;   // + = moving apart
      const s = this.settings;
      v.update(vehicle, {
        dist,
        gain: s.spatial ? 1 / (1 + Math.pow(dist / 11, 1.45)) : 0.5,
        pan: s.spatial ? Math.max(-1, Math.min(1, (nx * rx + nz * rz) * 1.15)) : 0,
        lowpass: s.spatial ? Math.max(1800, 17000 / (1 + dist / 28)) : 17000,
        doppler: s.doppler && s.spatial ? SPEED_OF_SOUND / (SPEED_OF_SOUND + Math.max(-90, Math.min(90, radial))) : 1,
      });
    }
    // a car left out this frame (the one now heard up close, or your own car once the camera is back on it) falls silent
    for (const [key, v] of this.voices) if (!live.has(key) && v.out.gain.value > 0.0005) v.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
  }

  /** one-shot preview of a sound for the Audio tab */
  preview(kind) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime, s = this.settings, out = this.master;
    if (kind === 'impact') this.player?.hit(0.9, true);
    else if (kind === 'squeal') {
      const n = this.noise(), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.Q.value = 12; f.frequency.value = 1000;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.18 * s.tyres, t + 0.08); g.gain.linearRampToValueAtTime(0.0001, t + 0.9);
      n.connect(f).connect(g).connect(out); n.stop(t + 1);
    } else if (kind === 'engine') {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(), sh = ctx.createWaveShaper();
      sh.curve = this.shaperCurve; o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.Q.value = 2;
      o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(380, t + 1.4); o2.frequency.setValueAtTime(35, t); o2.frequency.exponentialRampToValueAtTime(190, t + 1.4);
      f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(2800, t + 1.4);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.2 * s.engine, t + 0.1); g.gain.linearRampToValueAtTime(0.0001, t + 1.6);
      o.connect(sh); o2.connect(sh); sh.connect(f).connect(g).connect(out); o.start(t); o2.start(t); o.stop(t + 1.7); o2.stop(t + 1.7);
    }
  }
}

/** one car's complete sound model */
class CarVoice {
  constructor(mixer, vehicle, { spatial = false, index = 0 } = {}) {
    this.m = mixer; this.spatial = spatial; this.scrape = 0; this.prevImpact = 0; this.prevHit = 0;
    this.detune = spatial ? 1 + ((index % 7) - 3) * 0.012 : 1;                              // each opponent a touch different in pitch
    const ctx = mixer.ctx; this.noises = [];
    const noise = () => { const n = mixer.noise(); this.noises.push(n); return n; };
    this.out = ctx.createGain(); this.out.gain.value = spatial ? 0 : 1;
    this.lp = null; this.pan = null; let node = this.out;
    if (spatial) {
      this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 17000;
      this.pan = ctx.createStereoPanner(); node.connect(this.lp).connect(this.pan).connect(mixer.carBus);
    } else node.connect(mixer.carBus);
    const make = (gain = 0) => { const g = ctx.createGain(); g.gain.value = gain; g.connect(this.out); return g; };

    // engine: cycle waveform -> drive into soft clipping -> exhaust pipe resonances -> low-pass that opens with throttle
    const cyl = vehicle?.config.engine.cylinders || 4;
    this.engGain = make(); this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.Q.value = 0.9;
    const peak = (f, q, db) => { const p = ctx.createBiquadFilter(); p.type = 'peaking'; p.frequency.value = f; p.Q.value = q; p.gain.value = db; return p; };
    const shaper = ctx.createWaveShaper(); shaper.curve = mixer.shaperCurve; shaper.oversample = '2x';
    this.cycle = ctx.createOscillator(); this.cycle.setPeriodicWave(engineWave(ctx, cyl));
    this.drive = ctx.createGain(); this.drive.gain.value = 0.8;
    this.cycle.connect(this.drive).connect(shaper).connect(peak(115, 1.1, 6)).connect(peak(420, 1.4, 4)).connect(peak(1250, 1.8, 3)).connect(this.engFilter);
    this.synthOut = ctx.createGain(); this.recorded = null;
    // the Engine tab's grit, bass and presence, for the synth (flat at the default settings)
    this.sShaper = ctx.createWaveShaper(); this.sGrit = 0;
    this.sBass = ctx.createBiquadFilter(); this.sBass.type = 'lowshelf'; this.sBass.frequency.value = 160;
    this.sPresence = peak(2500, 0.8, 0);
    this.engFilter.connect(this.sShaper).connect(this.sBass).connect(this.sPresence).connect(this.synthOut).connect(this.engGain);
    // exhaust roar: noise that gusts once per firing
    this.roarFilter = ctx.createBiquadFilter(); this.roarFilter.type = 'bandpass'; this.roarFilter.Q.value = 0.7;
    this.roarGain = ctx.createGain(); this.roarGain.gain.value = 0.3;
    const gust = ctx.createGain(); gust.gain.value = 0.5;
    this.pulse = ctx.createOscillator(); this.pulse.type = 'sawtooth';
    const depth = ctx.createGain(); depth.gain.value = -0.5; this.pulse.connect(depth).connect(gust.gain);
    noise().connect(this.roarFilter).connect(gust).connect(this.roarGain).connect(this.engFilter);
    // a little unevenness in speed, most at idle
    const wander = ctx.createBiquadFilter(); wander.type = 'lowpass'; wander.frequency.value = 22;
    this.jitter = ctx.createGain(); this.jitter.gain.value = 0; noise().connect(wander).connect(this.jitter).connect(this.cycle.detune);
    this.osc = [this.cycle, this.pulse]; this.osc.forEach((o) => o.start());
    this.intakeGain = make(); this.intakeFilter = ctx.createBiquadFilter(); this.intakeFilter.type = 'bandpass'; this.intakeFilter.Q.value = 1.5;
    noise().connect(this.intakeFilter).connect(this.intakeGain);
    // turbo whistle (only for boosted cars)
    this.turbo = (vehicle?.config.engine.turbo?.maxBoost || 0) > 0;
    if (this.turbo) { this.whine = ctx.createOscillator(); this.whine.type = 'sine'; this.whineGain = make(); this.whine.connect(this.whineGain); this.whine.start(); }
    // tyres: squeal, loose surface; kerb rumble (a low rumble pulsed at the rate the kerb blocks go by)
    this.squealGain = make(); this.squealFilter = ctx.createBiquadFilter(); this.squealFilter.type = 'bandpass'; this.squealFilter.Q.value = 12; this.squealFilter.frequency.value = 950;
    noise().connect(this.squealFilter).connect(this.squealGain);
    this.looseGain = make(); const lf = ctx.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 500; noise().connect(lf).connect(this.looseGain);
    this.kerbGain = make(); const kf = ctx.createBiquadFilter(); kf.type = 'lowpass'; kf.frequency.value = 340;
    const kmod = ctx.createGain(); kmod.gain.value = 0.5; this.kerbLfo = ctx.createOscillator(); this.kerbLfo.type = 'square'; this.kerbLfo.frequency.value = 12;
    const kd = ctx.createGain(); kd.gain.value = 0.5; this.kerbLfo.connect(kd).connect(kmod.gain); this.kerbLfo.start();
    noise().connect(kf).connect(kmod).connect(this.kerbGain);
    // metal / concrete scrape and wind
    this.scrapeGain = make(); this.scrapeFilter = ctx.createBiquadFilter(); this.scrapeFilter.type = 'bandpass'; this.scrapeFilter.Q.value = 3; this.scrapeFilter.frequency.value = 2200;
    noise().connect(this.scrapeFilter).connect(this.scrapeGain);
    if (!spatial) { this.windGain = make(); const wf = ctx.createBiquadFilter(); wf.type = 'highpass'; wf.frequency.value = 400; noise().connect(wf).connect(this.windGain); }
    this.fx = make(1);                                                                        // one-shot sounds go through here
  }

  /** a one-shot impact: a low thump, plus a metallic crunch when it is a hard hit */
  hit(strength, force = false) {
    const m = this.m, ctx = m.ctx; if (!ctx || (m.settings.muted && !force)) return;
    const vol = m.settings.impacts * (this.spatial ? m.settings.opponents : 1), t = ctx.currentTime, st = Math.min(1, strength);
    const dest = force && !this.spatial ? m.master : this.fx;
    // a heavy body thump: a low sine and its octave (so it is heard on laptop speakers too) falling in pitch
    const amp = Math.max(0.0001, Math.min(0.8, st) * vol);
    for (const [f0, f1, a, len] of [[78, 38, 1, 0.42], [150, 70, 0.55, 0.3]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.8);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(amp * a, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.connect(g).connect(dest); o.start(t); o.stop(t + len + 0.05);
    }
    // the 'whump' of panels: low-passed noise, darker the softer the hit
    const n = m.noise(), lp = ctx.createBiquadFilter(), ng = ctx.createGain();
    lp.type = 'lowpass'; lp.Q.value = 0.8; lp.frequency.setValueAtTime(500 + 700 * st, t); lp.frequency.exponentialRampToValueAtTime(160, t + 0.25);
    ng.gain.setValueAtTime(Math.min(0.6, st * 0.7) * vol, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    n.connect(lp).connect(ng).connect(dest); n.stop(t + 0.34);
    if (st > 0.35) {                                                                          // a little crunch on big hits, kept low-mid (no tin)
      const c = m.noise(), f = ctx.createBiquadFilter(), cg = ctx.createGain(); f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(1100, t); f.frequency.exponentialRampToValueAtTime(320, t + 0.18);
      cg.gain.setValueAtTime(Math.min(0.25, (st - 0.35) * 0.4) * vol, t); cg.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      c.connect(f).connect(cg).connect(dest); c.stop(t + 0.24);
    }
  }

  /** sp = spatial info for an opponent ({ gain, pan, lowpass, doppler }), null for the player's own car */
  update(vehicle, sp) {
    const m = this.m, ctx = m.ctx; if (!ctx) return;
    const t = ctx.currentTime, k = 0.05, S = m.settings;
    const vol = sp ? S.opponents * sp.gain : 1;
    if (sp) {
      this.out.gain.setTargetAtTime(vol, t, 0.05); this.pan.pan.setTargetAtTime(sp.pan, t, 0.05); this.lp.frequency.setTargetAtTime(sp.lowpass, t, 0.08);
      if (vol < 0.004) { this._silent = true; this._drainHits(vehicle); return; }                  // too far to hear: skip the details
    }
    this._silent = false;
    const dop = (sp ? sp.doppler : 1) * this.detune;
    const T = m.tune;
    if (!this.recorded && m.recording) this.recorded = new RecordedEngine(ctx, m.recording, this.engGain);
    this.synthOut.gain.setTargetAtTime(this.recorded && T.source === 'recording' ? 0 : 1, t, 0.03);
    const e = vehicle.drivetrain.engine, cyl = vehicle.config.engine.cylinders || 4, rpm = e.rpm, load = Math.max(0, e.effectiveThrottle ?? 0);
    const fire = (rpm / 60) * (cyl / 2) * dop, red = vehicle.config.engine.redlineRPM;
    const idle = vehicle.config.engine.idleRPM || 1000, revs = Math.max(0, Math.min(1, (rpm - idle) / (red - idle)));
    // the synth follows the Engine tab too: each setting counts relative to its default, so the defaults leave it as it was
    const D = ENGINE_TUNE_DEFAULTS, sPitch = pitchAt(T, revs) / pitchAt(D, revs);
    const bright = (u) => u.brightIdle + rpm * u.brightRevs + load * u.brightThrottle, sBright = bright(T) / bright(D);
    this.cycle.frequency.setTargetAtTime((fire / cyl) * sPitch, t, k);
    this.pulse.frequency.setTargetAtTime(fire * sPitch, t, k);
    this.engFilter.Q.value = 0.9 * (T.resonance / D.resonance);
    if (T.grit !== this.sGrit) { this.sGrit = T.grit; this.sShaper.curve = gritCurve(T.grit); }
    this.sBass.gain.value = T.bass - D.bass;
    this.sPresence.gain.value = T.presence - D.presence; this.sPresence.frequency.value = T.presenceHz;
    this.jitter.gain.setTargetAtTime(1400 - 1100 * revs, t, 0.1);                       // cents per unit of noise
    this.drive.gain.setTargetAtTime((0.55 + load * 0.75) * (1 + T.grit * 3), t, k);                           // harder, grittier on the throttle
    this.roarFilter.frequency.setTargetAtTime(220 + rpm * 0.13, t, k);
    this.roarGain.gain.setTargetAtTime(0.22 + load * 0.5 + revs * 0.15, t, k);
    this.engFilter.frequency.setTargetAtTime(Math.min(ctx.sampleRate * 0.45, (380 + rpm * 0.28 + load * 1900) * sBright), t, k);
    const top = 1 + 0.85 * T.revsBoost * Math.max(0, revs - 0.5) * 2;               // makes up for the level lost at high revs
    const idleLevel = 1 + (T.idleVolume - 1) * Math.max(0, 1 - revs / 0.15);         // the Idle volume setting, faded out by 15% revs
    this.engGain.gain.setTargetAtTime(Math.max(0, 0.16 + load * 0.09 * T.throttleBoost - Math.min(0.5, revs) * 0.08) * top * idleLevel * T.volume * S.engine * (sp ? 0.85 : 1), t, k);
    this.recorded?.update(revs, load, rpm, dop, T);
    if (vehicle.engineDead) { this.engGain.gain.setTargetAtTime(0, t, 0.25); this.intakeGain.gain.setTargetAtTime(0, t, 0.1); }   // a blown engine: silent
    this.intakeFilter.frequency.setTargetAtTime((400 + rpm * 0.4) * dop, t, k);
    this.intakeGain.gain.setTargetAtTime(load * 0.05 * (rpm / red) * S.engine * T.intake, t, k);
    if (this.turbo) { this.whine.frequency.setTargetAtTime((1400 + rpm * 0.95) * dop, t, k); this.whineGain.gain.setTargetAtTime(load * 0.014 * Math.min(1, rpm / (red * 0.6)) * S.engine * T.turbo, t, 0.08); }

    // tyres and surfaces
    let squeal = 0, loose = 0, kerb = 0;
    for (const w of vehicle.wheels) {
      if (!w.contact || !w.surface) continue;
      if (w.surface.smoke) squeal = Math.max(squeal, Math.min(1, Math.max(0, w.tire.normSlip - 0.85) * 1.2) * Math.min(1, w.Fz / Math.max(300, w.staticLoad * 0.9)));   // loaded relative to the car's own weight, so a kart squeals like a coupe
      if (w.surface.dust) loose = Math.max(loose, Math.min(1, Math.abs(w.vx) / 25));
      if (w.surface.name === 'Kerb') kerb += 0.5;                // two wheels on it: full rumble
    }
    this.squealGain.gain.setTargetAtTime(squeal * 0.6 * S.tyres, t, 0.03);
    this.squealFilter.frequency.setTargetAtTime((800 + squeal * 400) * dop, t, 0.05);
    this.looseGain.gain.setTargetAtTime(loose * 0.25 * S.tyres, t, 0.05);
    const sp2 = vehicle.speed;
    this.kerbGain.gain.setTargetAtTime(Math.min(1, kerb) * Math.min(1, sp2 / 20) * 0.7 * S.tyres, t, 0.02);
    this.kerbLfo.frequency.setTargetAtTime(Math.max(5, Math.min(60, sp2 / 0.6)), t, 0.05);   // the kerb's ridges are about 0.6 m apart

    // walls: continuous scrape and the hit itself
    let sc = this.scrape || 0; this.scrape = 0;
    if (sp || this.foreign) { sc = Math.max(sc, vehicle.audioScrape || 0); vehicle.audioScrape = 0; }
    this.scrapeGain.gain.setTargetAtTime(Math.min(0.35, sc * 0.02) * S.impacts, t, 0.03);
    this.scrapeFilter.frequency.setTargetAtTime((1600 + sc * 60) * dop, t, 0.05);
    if (this.windGain) this.windGain.gain.setTargetAtTime(Math.min(0.12, sp2 * sp2 * 0.000025) * S.wind, t, 0.1);
    this._drainHits(vehicle);
    // landings and big bumps
    const imp = vehicle.telemetry.impact;
    if (imp > 0.4 && this.prevImpact <= 0.4) this.hit(imp * 0.6);
    this.prevImpact = imp;
  }

  /** hits queued by the physics step (wall and car-to-car contacts) */
  _drainHits(vehicle) {
    if (!this.spatial && !this.foreign) return;                 // your own car's hits are played by main.js (thump)
    const h = vehicle.audioHit || 0; vehicle.audioHit = 0;
    if (h > 0.25) this.hit(h);
  }

  dispose() {
    const stop = (n) => { try { n.stop?.(); } catch { /* already stopped */ } };
    this.osc.forEach(stop); this.noises.forEach(stop); stop(this.kerbLfo); if (this.whine) stop(this.whine);
    try { this.out.disconnect(); } catch { /* ignore */ }
  }
}
