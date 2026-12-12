import { BOT_SKILLS, BOT_PARAMS, saveBotSkills, resetBotSkill, resetAllBotSkills } from '../game/BotDriver.js';
import { BOTS } from '../game/Race.js';
import { PRESETS } from '../vehicles/presets.js';
import { RES_SCALES } from '../render/Graphics.js';

export const MAX_BOTS = 10;
const LAP_CHOICES = [1, 2, 3, 5, 8, 10, 15, 20];
const TABS = [['race', 'Race'], ['bots', 'Bot AI'], ['graphics', 'Graphics'], ['engine', 'Engine'], ['phone', 'Phone']];
const FAIL_CHOICES = [0, 0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 1];
const OIL_CHOICES = [0, 0.25, 0.5, 0.75, 1];
const FIRE_CHOICES = [0, 0.1, 0.25, 0.5, 0.75, 1];
const FIRE_TIMES = [12, 30, 60, 120, 180, 360, 720];   // seconds
const dur = (s) => (s < 60 ? `${s} s` : `${s / 60} min`);
const LISTEN = ['Off', 'Idle', '25% revs', '50% revs', '75% revs', 'Redline', 'Rev up & down', 'Throttle blips'];

/** what Listen plays: [revs 0..1, throttle 0..1] at time t (s) */
function listenAt(mode, t) {
  if (mode <= 5) return [[0, 0.25, 0.5, 0.75, 1][mode - 1], mode === 1 ? 0 : 1];
  if (mode === 6) { const p = t % 4.5; return p < 3 ? [p / 3, 1] : [1 - (p - 3) / 1.5, 0]; }
  const p = t % 1.6; return p < 0.18 ? [0.75 * p / 0.18, 1] : [0.75 * Math.exp(-(p - 0.18) * 3.5), 0];
}
// what a bot slot can drive
const CARS = PRESETS.map((p) => p.id);
// the whole field at once; picking cars slot by slot shows as Custom
const FIELDS = [
  ...PRESETS.map((p) => [`All ${p.short}`, () => p.id]),
  ['Alternating', (i) => PRESETS[i % PRESETS.length].id],
];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/**
 * The Esc panel (or a controller's Start), in three tabs:
 *  Race      how many bots (0-10), their difficulty, the number of laps and the car in each bot's slot, then start
 *  Bot AI    each difficulty level's driving (pace, braking, mistakes, drifting, starts), engine failures and oil spills
 *  Graphics  time of day (fixed or running), sun and moon brightness, shadow distance, resolution scale
 *  Engine    every setting of the engine sound, with Listen to hear it at set revs while the game is paused
 * Mouse, keyboard (arrows, Enter, Q/E for the tabs) or controller (d-pad or stick, A, LB/RB for the tabs).
 * The game is paused while it's open; graphics changes show straight away behind it.
 */
export class RacePanel {
  constructor(root, app) {
    this.root = root; this.app = app; this.isOpen = false; this.sel = 0; this.tab = 'race';
    const gfx = () => this.app.gfx;
    this.listen = 0; this.listenT = 0;
    const tune = () => app.audio.tune;
    // changing a setting with Listen off starts it, so the change is always heard (set Listen to Off to stop)
    const hear = () => { if (!this.listen) { this.listen = 6; this.listenT = 0; } };
    // an Engine tab slider: tune key, label, min, max, step, how to show it, optional heading above it
    const knob = (key, label, min, max, stepSize, show, head) => ({
      head, label, get: () => show(tune()[key]), bar: () => (tune()[key] - min) / (max - min),
      step: (d) => { app.audio.setTune(key, +clamp(Math.round((tune()[key] + d * stepSize) / stepSize) * stepSize, min, max).toFixed(4)); hear(); },
    });
    const times = (v) => `${v.toFixed(2)}×`, pct = (v) => `${Math.round(v * 100)}%`, hz = (v) => (v >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 2 : 0)} kHz` : `${Math.round(v)} Hz`), db = (v) => `${v > 0 ? '+' : ''}${v} dB`;
    const carIn = (s, i) => (s.cars[i] === 'same' ? app.vehicle.config.id : s.cars[i]);     // a slot never set has the car you are driving
    const fieldIs = (s) => FIELDS.findIndex(([, f]) => s.cars.slice(0, s.bots).every((_, i) => carIn(s, i) === f(i)));
    const slot = (i) => ({
      slot: true, label: `<em>P${i + 1}</em><i style="background:#${BOTS[i][1].toString(16).padStart(6, '0')}"></i>${BOTS[i][0]}`, hidden: () => i >= app.raceSettings.bots,
      get: () => PRESETS.find((p) => p.id === carIn(app.raceSettings, i)).short,
      step: (d) => { const s = app.raceSettings; s.cars[i] = CARS[(CARS.indexOf(carIn(s, i)) + d + CARS.length) % CARS.length]; app.raceSettings = s; },
    });
    // Bot AI tab: the level being edited (starts on the race's difficulty), its settings, and the failure odds for every race
    this.editLevel = null;
    const lvl = () => BOT_SKILLS[this.editLevel ?? app.raceSettings.skill];
    const applied = () => { saveBotSkills(); if (app.race) app.race.setSkill(app.race.settings.skill); };   // running bots pick it up straight away
    const param = (p, i) => ({
      head: i === 0 ? 'Driving' : undefined, label: p.label, help: p.help,
      get: () => p.fmt(lvl()[p.key]), bar: () => (lvl()[p.key] - p.min) / (p.max - p.min),
      step: (d) => { const L = lvl(); L[p.key] = +clamp(Math.round((L[p.key] + d * p.step) / p.step) * p.step, p.min, p.max).toFixed(4); applied(); },
    });
    const pick = (list, v) => { const i = list.findIndex((x) => Math.abs(x - v) < 1e-9); return i < 0 ? list.findIndex((x) => x >= v) : i; };
    this.rows = {
      bots: [
        { label: 'Level', get: () => `${lvl().name}${(this.editLevel ?? app.raceSettings.skill) === app.raceSettings.skill ? ' (racing at)' : ''}`, step: (d) => { this.editLevel = ((this.editLevel ?? app.raceSettings.skill) + d + BOT_SKILLS.length) % BOT_SKILLS.length; } },
        ...BOT_PARAMS.map(param),
        { head: 'Reliability (every level)', label: 'Engine failures', get: () => { const f = app.raceSettings.failures; return f ? `${Math.round(f * 100)}% chance per bot per race` : 'Off'; },
          step: (d) => { const s = app.raceSettings; app.raceSettings = { ...s, failures: FAIL_CHOICES[clamp(pick(FAIL_CHOICES, s.failures) + d, 0, FAIL_CHOICES.length - 1)] }; }, bar: () => app.raceSettings.failures },
        { label: 'Oil spills', hidden: () => !app.raceSettings.failures, get: () => { const o = app.raceSettings.oil; return o ? `${Math.round(o * 100)}% of failures` : 'Never'; },
          step: (d) => { const s = app.raceSettings; app.raceSettings = { ...s, oil: OIL_CHOICES[clamp(pick(OIL_CHOICES, s.oil) + d, 0, OIL_CHOICES.length - 1)] }; }, bar: () => app.raceSettings.oil },
        { label: 'Engine fires', hidden: () => !app.raceSettings.failures, get: () => { const f = app.raceSettings.fire; return f ? `${Math.round(f * 100)}% of failures` : 'Never'; },
          step: (d) => { const s = app.raceSettings; app.raceSettings = { ...s, fire: FIRE_CHOICES[clamp(pick(FIRE_CHOICES, s.fire) + d, 0, FIRE_CHOICES.length - 1)] }; }, bar: () => app.raceSettings.fire },
        { label: 'Fire burns for', hidden: () => !app.raceSettings.failures || !app.raceSettings.fire, get: () => `${dur(app.raceSettings.fireTime)}, dying down`,
          step: (d) => { const s = app.raceSettings; app.raceSettings = { ...s, fireTime: FIRE_TIMES[clamp(pick(FIRE_TIMES, s.fireTime) + d, 0, FIRE_TIMES.length - 1)] }; }, bar: () => FIRE_TIMES.indexOf(app.raceSettings.fireTime) / (FIRE_TIMES.length - 1) },
        { id: 'reset', button: true, label: () => `Reset ${lvl().name}`, act: () => { resetBotSkill(this.editLevel ?? app.raceSettings.skill); applied(); this.render(); } },
        { id: 'resetall', button: true, label: () => 'Reset every level', act: () => { resetAllBotSkills(); applied(); this.render(); } },
      ],
      race: [
        { label: 'Bots', get: () => { const s = app.raceSettings; return s.bots === 0 ? 'None (time trial)' : String(s.bots); }, step: (d) => { const s = app.raceSettings; app.raceSettings = { ...s, bots: clamp(s.bots + d, 0, MAX_BOTS) }; }, bar: () => app.raceSettings.bots / MAX_BOTS },
        { label: 'Difficulty', get: () => BOT_SKILLS[app.raceSettings.skill].name, step: (d) => { const s = app.raceSettings; app.raceSettings = { ...s, skill: (s.skill + d + BOT_SKILLS.length) % BOT_SKILLS.length }; } },
        { label: 'Laps', get: () => String(app.raceSettings.laps), step: (d) => { const s = app.raceSettings, i = Math.max(0, LAP_CHOICES.indexOf(s.laps)); app.raceSettings = { ...s, laps: LAP_CHOICES[clamp(i + d, 0, LAP_CHOICES.length - 1)] }; } },
        { label: 'Bot cars', hidden: () => !app.raceSettings.bots, get: () => FIELDS[fieldIs(app.raceSettings)]?.[0] ?? 'Custom', step: (d) => {
          const s = app.raceSettings, at = fieldIs(s), i = at < 0 ? (d > 0 ? 0 : FIELDS.length - 1) : (at + d + FIELDS.length) % FIELDS.length;
          app.raceSettings = { ...s, cars: s.cars.map((_, k) => FIELDS[i][1](k)) };
        } },
        ...Array.from({ length: MAX_BOTS }, (_, i) => slot(i)),
        { id: 'start', button: true, label: () => (app.race ? 'Restart race' : 'Start race'), act: () => { this.close(); app.startRace(); } },
        { id: 'end', button: true, label: () => 'End race', act: () => { this.close(); app.endRace(); }, hidden: () => !app.race },
        { id: 'circuit', button: true, label: () => `Change vehicle or circuit (${app.vehicle.config.short}, ${app.world.map.name})`, act: () => app.changeCircuit() },
        { id: 'editTrack', button: true, label: () => `Edit this track (${app.world.map.name}) in the track editor`, act: () => { try { sessionStorage.setItem('dirtBuggy.edit', app.world.map.id); } catch { /* ignore */ } app.changeCircuit(); } },
      ],
      graphics: [
        { label: 'Time of day', get: () => gfx().hourText, step: (d) => gfx().set('hour', ((Math.round(gfx().s.hour * 2) / 2 + d * 0.5) % 24 + 24) % 24), bar: () => gfx().s.hour / 24, sky: true },
        { label: 'Clock', get: () => (gfx().s.clock ? 'Running (1 h a minute)' : 'Fixed'), step: () => gfx().set('clock', !gfx().s.clock) },
        { label: 'Sun brightness', get: () => gfx().s.sunMax.toFixed(1), step: (d) => gfx().set('sunMax', +clamp(gfx().s.sunMax + d * 0.1, 0, 5).toFixed(1)), bar: () => gfx().s.sunMax / 5 },
        { label: 'Moon brightness', get: () => gfx().s.moonMax.toFixed(1), step: (d) => gfx().set('moonMax', +clamp(gfx().s.moonMax + d * 0.1, 0, 3).toFixed(1)), bar: () => gfx().s.moonMax / 3 },
        { label: 'Shadow distance', get: () => `${gfx().s.shadowDist} m`, step: (d) => gfx().set('shadowDist', clamp(gfx().s.shadowDist + d * 5, 15, 150)), bar: () => (gfx().s.shadowDist - 15) / 135 },
        { label: 'Resolution', get: () => { const r = gfx().s.resScale; return r === 'auto' ? `Auto (${Math.round((app.pr / app.maxPR) * 100)}%)` : `${Math.round(r * 100)}%`; }, step: (d) => { const i = RES_SCALES.indexOf(gfx().s.resScale); gfx().set('resScale', RES_SCALES[clamp(i + d, 0, RES_SCALES.length - 1)]); } },
        { id: 'reset', button: true, label: () => 'Reset graphics', act: () => { gfx().reset(); this.render(); } },
      ],
      phone: [
        { info: true, label: 'Status', get: () => `${app.phone.status}${app.phone.connected && app.phone.device ? ` (${app.phone.device})` : ''}` },
        { label: 'Steering lock', get: () => `${app.phone.lockDeg}° turn`, step: (d) => { app.phone.setLock(clamp(app.phone.lockDeg + d * 5, 20, 120)); }, bar: () => (app.phone.lockDeg - 20) / 100 },
        { id: 'newcode', button: true, label: () => 'New code', act: () => { app.phone.newCode(); this.render(); } },
      ],
      engine: [
        { id: 'unmute', button: true, label: () => 'Sound is muted: click to unmute', hidden: () => !app.audio.muted, act: () => { app.audio.toggleMute(); hear(); this.render(); } },
        { label: 'Listen', get: () => LISTEN[this.listen], step: (d) => { this.listen = (this.listen + d + LISTEN.length) % LISTEN.length; this.listenT = 0; } },
        { label: 'Sound', get: () => (tune().source === 'recording' ? 'Recording' : 'Synth'), step: () => { app.audio.setTune('source', tune().source === 'recording' ? 'synth' : 'recording'); hear(); } },
        knob('pitchIdle', 'Idle pitch', 0.3, 3, 0.05, times, 'Pitch (recording speed)'),
        knob('pitchMid', 'Half-revs pitch', 0.5, 6, 0.1, times),
        knob('pitchTop', 'Redline pitch', 0.5, 8, 0.1, times),
        knob('pitchCurve', 'Pitch curve', 0.4, 2.5, 0.1, (v) => (v === 1 ? 'Even' : v > 1 ? `Late ${v.toFixed(1)}` : `Early ${v.toFixed(1)}`)),
        knob('volume', 'Volume', 0, 2.5, 0.05, pct, 'Level'),
        knob('idleVolume', 'Idle volume', 0, 2.5, 0.05, pct),
        knob('throttleBoost', 'Louder on throttle', 0, 4, 0.1, pct),
        knob('revsBoost', 'Louder at high revs', 0, 3, 0.1, pct),
        knob('brightIdle', 'Brightness', 300, 16000, 250, hz, 'Tone'),
        knob('brightRevs', 'Brighter with revs', 0, 2, 0.05, (v) => `+${Math.round(v * 6800)} Hz`),
        knob('brightThrottle', 'Brighter on throttle', 0, 12000, 250, (v) => `+${hz(v)}`),
        knob('resonance', 'Resonance', 0.1, 8, 0.1, (v) => v.toFixed(1)),
        knob('bass', 'Bass', -12, 12, 1, db),
        knob('presence', 'Presence', -12, 12, 1, db),
        knob('presenceHz', 'Presence at', 400, 8000, 100, hz),
        knob('grit', 'Grit', 0, 1, 0.05, pct),
        knob('slice', 'Slice length', 20, 300, 5, (v) => `${v} ms`, 'Texture (recording only)'),
        knob('intake', 'Intake hiss', 0, 3, 0.1, pct, 'Extras'),
        knob('turbo', 'Turbo whine', 0, 3, 0.1, pct),
        { id: 'reset', button: true, label: () => 'Reset engine sound', act: () => { app.audio.resetTune(); hear(); this.render(); } },
      ],
    };
    for (const list of Object.values(this.rows)) list.push({ id: 'close', button: true, label: () => 'Back to driving', act: () => this.close() });
    addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      const k = e.code;
      if (k === 'ArrowUp' || k === 'KeyW') this.move(-1);
      else if (k === 'ArrowDown' || k === 'KeyS') this.move(1);
      else if (k === 'ArrowLeft' || k === 'KeyA') this.change(-1);
      else if (k === 'ArrowRight' || k === 'KeyD') this.change(1);
      else if (k === 'KeyQ' || k === 'KeyE') this.switchTab(k === 'KeyE' ? 1 : -1);
      else if (k === 'Enter' || k === 'Space') this.activate();
      else return;
      e.preventDefault(); e.stopImmediatePropagation();
    }, true);
  }

  get visibleRows() { return this.rows[this.tab].filter((r) => !r.hidden?.()); }
  open() { this.isOpen = true; this.sel = 1; this.root.classList.add('open'); this.render(); }
  close() { this.isOpen = false; this.root.classList.remove('open'); }
  toggle() { this.isOpen ? this.close() : this.open(); }
  openTab(tab) { this.tab = tab; if (!this.isOpen) this.open(); else this.render(); }

  // sel 0 is the tab strip; the rows follow
  switchTab(d) { const i = TABS.findIndex(([id]) => id === this.tab); this.tab = TABS[(i + d + TABS.length) % TABS.length][0]; this.sel = Math.min(this.sel, this.visibleRows.length); this.render(); }
  move(d) { const n = this.visibleRows.length + 1; this.sel = (this.sel + d + n) % n; this.render(); }
  change(d) {
    if (this.sel === 0) { this.switchTab(d); return; }
    const r = this.visibleRows[this.sel - 1]; if (r.button || r.info) return;
    r.step(d); this.render();
  }
  activate() { if (this.sel === 0) { this.switchTab(1); return; } const r = this.visibleRows[this.sel - 1]; if (r.button) r.act(); else this.change(1); }

  /** controller: d-pad / left stick to move and change (with repeat), A to choose, B or Start to close, LB / RB for the tabs */
  update(dt, input) {
    const listening = this.isOpen && this.tab === 'engine' && this.listen > 0;
    if (listening) { this.listenT += dt; const [revs, load] = listenAt(this.listen, this.listenT); this.app.audio.revPreview(revs, load, this.app.vehicle.config, this.app.vehicle.body); }
    else this.app.audio.revPreview(null);
    if (!this.isOpen) return;
    if (this.tab === 'graphics' && (this._t = (this._t || 0) + dt) > 0.5) { this._t = 0; this.render(); }   // the running clock and auto resolution move
    const pad = input.activePad(); if (!pad) return;
    const b = (i) => !!pad.buttons[i]?.pressed, ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
    const dir = b(12) || ay < -0.6 ? 'up' : b(13) || ay > 0.6 ? 'down' : b(14) || ax < -0.6 ? 'left' : b(15) || ax > 0.6 ? 'right' : null;
    if (dir !== this._dir) { this._dir = dir; this._rep = 0.4; if (dir) this._go(dir); }
    else if (dir && (this._rep -= dt) <= 0) { this._rep = 0.1; this._go(dir); }
    const a = b(0), back = b(1), lb = b(4), rb = b(5);
    if (a && !this._a) this.activate();
    if (back && !this._b) this.close();
    if (lb && !this._lb) this.switchTab(-1);
    if (rb && !this._rb) this.switchTab(1);
    this._a = a; this._b = back; this._lb = lb; this._rb = rb;
  }
  _go(dir) { if (dir === 'up') this.move(-1); else if (dir === 'down') this.move(1); else this.change(dir === 'left' ? -1 : 1); }

  render() {
    const rows = this.visibleRows, app = this.app;
    this.sel = Math.min(this.sel, rows.length);
    const race = app.race;
    const hint = this.tab === 'race'
      ? (race ? `Racing now: ${race.bots.length} bot${race.bots.length === 1 ? '' : 's'}, ${race.laps} laps. Changes apply when you start or restart.` : `Set up a race on ${app.world.map.name}. You drive the ${app.vehicle.config.short} and start at the back; pick a car for each bot below.`)
      : this.tab === 'phone' ? 'Use a phone as the controller: hold it sideways like a steering wheel and turn it to steer, gas under your right thumb, brake under your left. Scan the code with the phone camera (it needs internet).'
      : this.tab === 'engine' ? 'Your engine plays as you change things (Listen picks the revs, or Off). Changes are kept in this browser.'
      : this.tab === 'bots' ? (this.visibleRows[this.sel - 1]?.help ?? 'How each difficulty level drives (changes apply at once, even mid-race), and how often engines blow. Kept in this browser.')
      : 'Changes show straight away and are kept in this browser. Resolution Auto lowers it when the frame rate drops.';
    this.root.innerHTML = `<div class="rp ${this.tab === 'engine' || this.tab === 'bots' ? 'compact' : this.tab === 'race' ? 'racing' : ''}">
      <div class="rp-tabs ${this.sel === 0 ? 'sel' : ''}" data-i="0">${TABS.map(([id, name]) => `<button class="tab ${id === this.tab ? 'on' : ''}" data-tab="${id}">${name}</button>`).join('')}</div>
      <p class="hint">${hint}</p>
      ${this.tab === 'phone' ? `<div class="rp-phone"><div class="qr" id="rpQr"></div><div><span>Code</span><b>${app.phone.code}</b><a href="${app.phone.url}" target="_blank" rel="noopener">${app.phone.url.replace(/^https:\/\//, '')}</a></div></div>` : ''}
      ${rows.map((r, k) => {
        const i = k + 1, slots = rows.filter((q) => q.slot).length;
        if (r.info) return `<div class="rp-row info" data-i="${i}"><span class="l">${r.label}</span><b class="wide">${r.get()}</b></div>`;
        if (r.button) return `<button class="rp-btn ${i === this.sel ? 'sel' : ''} ${r.id}" data-i="${i}">${r.label()}</button>`;
        const bar = r.bar ? `<div class="rp-bar ${r.sky ? 'sky' : ''}"><div style="width:${(clamp(r.bar(), 0, 1) * 100).toFixed(1)}%"></div></div>` : '';
        // the bot slots sit in two columns, read down the first and then the second
        if (r.slot) return `${rows[k - 1].slot ? '' : `<div class="rp-slots" style="grid-template-rows:repeat(${Math.ceil(slots / 2)}, auto)">`}<div class="rp-slot ${i === this.sel ? 'sel' : ''}" data-i="${i}"><span class="l">${r.label}</span><button class="arr" data-i="${i}" data-d="-1" aria-label="Previous car">◀</button><b>${r.get()}</b><button class="arr" data-i="${i}" data-d="1" aria-label="Next car">▶</button></div>${rows[k + 1].slot ? '' : '</div>'}`;
        return `${r.head ? `<h3 class="rp-head">${r.head}</h3>` : ''}<div class="rp-row ${i === this.sel ? 'sel' : ''}" data-i="${i}"><span class="l">${r.label}</span><button class="arr" data-i="${i}" data-d="-1">◀</button><b>${r.get()}${bar}</b><button class="arr" data-i="${i}" data-d="1">▶</button></div>`;
      }).join('')}
      <p class="keys">↑↓ choose · ←→ change · Q / E or LB / RB: tabs · Enter / A select · Esc / B close</p>
    </div>`;
    if (this.tab === 'phone') {
      app.phone.start();
      app.phone.onChange = () => { if (this.isOpen && this.tab === 'phone') this.render(); };
      const box = this.root.querySelector('#rpQr'), url = app.phone.url;
      if (this._qr?.url === url) box.replaceChildren(this._qr.canvas);
      else app.phone.qr().then((canvas) => { this._qr = { url, canvas }; if (box.isConnected) box.replaceChildren(canvas); }).catch(() => { box.textContent = 'QR code did not load'; });
    }
    this.root.querySelector('.rp-row.sel, .rp-slot.sel, .rp-btn.sel')?.scrollIntoView({ block: 'nearest' });
    this.root.querySelectorAll('[data-tab]').forEach((el) => { el.onclick = (e) => { e.stopPropagation(); this.tab = el.dataset.tab; this.sel = 0; this.render(); }; });
    this.root.querySelectorAll('[data-i]').forEach((el) => {
      if (el.classList.contains('rp-tabs')) return;
      el.onclick = (e) => {
        e.stopPropagation();
        this.sel = +el.dataset.i;
        if (el.dataset.d) this.change(+el.dataset.d); else if (el.tagName === 'BUTTON') this.activate(); else this.render();
      };
    });
  }
}
