import { BOT_SKILLS } from '../game/BotDriver.js';
import { RES_SCALES } from '../render/Graphics.js';

export const MAX_BOTS = 10;
const LAP_CHOICES = [1, 2, 3, 5, 8, 10, 15, 20];
const TABS = [['race', 'Race'], ['graphics', 'Graphics']];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/**
 * The Esc panel (or a controller's Start), in two tabs:
 *  Race      how many bots (0-10), their difficulty and the number of laps, then start
 *  Graphics  time of day (fixed or running), sun and moon brightness, shadow distance, resolution scale
 * Mouse, keyboard (arrows, Enter, Q/E for the tabs) or controller (d-pad or stick, A, LB/RB for the tabs).
 * The game is paused while it's open; graphics changes show straight away behind it.
 */
export class RacePanel {
  constructor(root, app) {
    this.root = root; this.app = app; this.isOpen = false; this.sel = 0; this.tab = 'race';
    const gfx = () => this.app.gfx;
    this.rows = {
      race: [
        { label: 'Bots', get: () => { const s = app.raceSettings; return s.bots === 0 ? 'None (time trial)' : String(s.bots); }, step: (d) => { const s = app.raceSettings; app.raceSettings = { ...s, bots: clamp(s.bots + d, 0, MAX_BOTS) }; }, bar: () => app.raceSettings.bots / MAX_BOTS },
        { label: 'Difficulty', get: () => BOT_SKILLS[app.raceSettings.skill].name, step: (d) => { const s = app.raceSettings; app.raceSettings = { ...s, skill: (s.skill + d + BOT_SKILLS.length) % BOT_SKILLS.length }; } },
        { label: 'Laps', get: () => String(app.raceSettings.laps), step: (d) => { const s = app.raceSettings, i = Math.max(0, LAP_CHOICES.indexOf(s.laps)); app.raceSettings = { ...s, laps: LAP_CHOICES[clamp(i + d, 0, LAP_CHOICES.length - 1)] }; } },
        { id: 'start', button: true, label: () => (app.race ? 'Restart race' : 'Start race'), act: () => { this.close(); app.startRace(); } },
        { id: 'end', button: true, label: () => 'End race', act: () => { this.close(); app.endRace(); }, hidden: () => !app.race },
        { id: 'circuit', button: true, label: () => `Change circuit (now: ${app.world.map.name})`, act: () => app.changeCircuit() },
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

  // sel 0 is the tab strip; the rows follow
  switchTab(d) { const i = TABS.findIndex(([id]) => id === this.tab); this.tab = TABS[(i + d + TABS.length) % TABS.length][0]; this.sel = Math.min(this.sel, this.visibleRows.length); this.render(); }
  move(d) { const n = this.visibleRows.length + 1; this.sel = (this.sel + d + n) % n; this.render(); }
  change(d) {
    if (this.sel === 0) { this.switchTab(d); return; }
    const r = this.visibleRows[this.sel - 1]; if (r.button) return;
    r.step(d); this.render();
  }
  activate() { if (this.sel === 0) { this.switchTab(1); return; } const r = this.visibleRows[this.sel - 1]; if (r.button) r.act(); else this.change(1); }

  /** controller: d-pad / left stick to move and change (with repeat), A to choose, B or Start to close, LB / RB for the tabs */
  update(dt, input) {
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
      ? (race ? `Racing now: ${race.bots.length} bot${race.bots.length === 1 ? '' : 's'}, ${race.laps} laps. Changes apply when you start or restart.` : `Set up a race on ${app.world.map.name}. Every bot drives a Rascal with your setup; you start at the back.`)
      : 'Changes show straight away and are kept in this browser. Resolution Auto lowers it when the frame rate drops.';
    this.root.innerHTML = `<div class="rp">
      <div class="rp-tabs ${this.sel === 0 ? 'sel' : ''}" data-i="0">${TABS.map(([id, name]) => `<button class="tab ${id === this.tab ? 'on' : ''}" data-tab="${id}">${name}</button>`).join('')}</div>
      <p class="hint">${hint}</p>
      ${rows.map((r, k) => {
        const i = k + 1;
        if (r.button) return `<button class="rp-btn ${i === this.sel ? 'sel' : ''} ${r.id}" data-i="${i}">${r.label()}</button>`;
        const bar = r.bar ? `<div class="rp-bar ${r.sky ? 'sky' : ''}"><div style="width:${(clamp(r.bar(), 0, 1) * 100).toFixed(1)}%"></div></div>` : '';
        return `<div class="rp-row ${i === this.sel ? 'sel' : ''}" data-i="${i}"><span class="l">${r.label}</span><button class="arr" data-i="${i}" data-d="-1">◀</button><b>${r.get()}${bar}</b><button class="arr" data-i="${i}" data-d="1">▶</button></div>`;
      }).join('')}
      <p class="keys">↑↓ choose · ←→ change · Q / E or LB / RB: tabs · Enter / A select · Esc / B close</p>
    </div>`;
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
