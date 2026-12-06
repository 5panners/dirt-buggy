import { BOT_SKILLS } from '../game/BotDriver.js';

export const MAX_BOTS = 10;
const LAP_CHOICES = [1, 2, 3, 5, 8, 10, 15, 20];

/**
 * Race panel (Esc / controller Start): set up a race — how many bots (0-10), their difficulty and the number of
 * laps — then start it. Works with the mouse, the keyboard (arrows, Enter) and a controller (d-pad or stick, A).
 * The game is paused while it's open.
 */
export class RacePanel {
  constructor(root, app) {
    this.root = root; this.app = app; this.isOpen = false; this.sel = 0;
    this.rows = [
      { id: 'bots', label: 'Bots', get: (s) => (s.bots === 0 ? 'None (time trial)' : String(s.bots)), step: (s, d) => ({ ...s, bots: Math.max(0, Math.min(MAX_BOTS, s.bots + d)) }) },
      { id: 'skill', label: 'Difficulty', get: (s) => BOT_SKILLS[s.skill].name, step: (s, d) => ({ ...s, skill: (s.skill + d + BOT_SKILLS.length) % BOT_SKILLS.length }) },
      { id: 'laps', label: 'Laps', get: (s) => String(s.laps), step: (s, d) => { const i = Math.max(0, LAP_CHOICES.indexOf(s.laps)); return { ...s, laps: LAP_CHOICES[Math.max(0, Math.min(LAP_CHOICES.length - 1, i + d))] }; } },
      { id: 'start', button: true, label: () => (this.app.race ? 'Restart race' : 'Start race'), act: () => { this.close(); this.app.startRace(); } },
      { id: 'end', button: true, label: () => 'End race', act: () => { this.close(); this.app.endRace(); }, hidden: () => !this.app.race },
      { id: 'close', button: true, label: () => 'Back to driving', act: () => this.close() },
    ];
    addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      const k = e.code;
      if (k === 'ArrowUp' || k === 'KeyW') this.move(-1);
      else if (k === 'ArrowDown' || k === 'KeyS') this.move(1);
      else if (k === 'ArrowLeft' || k === 'KeyA') this.change(-1);
      else if (k === 'ArrowRight' || k === 'KeyD') this.change(1);
      else if (k === 'Enter' || k === 'Space') this.activate();
      else return;
      e.preventDefault(); e.stopImmediatePropagation();
    }, true);
  }

  get visibleRows() { return this.rows.filter((r) => !r.hidden?.()); }
  open() { this.isOpen = true; this.sel = 0; this.root.classList.add('open'); this.render(); }
  close() { this.isOpen = false; this.root.classList.remove('open'); }
  toggle() { this.isOpen ? this.close() : this.open(); }

  move(d) { const n = this.visibleRows.length; this.sel = (this.sel + d + n) % n; this.render(); }
  change(d) { const r = this.visibleRows[this.sel]; if (r.button) return; this.app.raceSettings = r.step(this.app.raceSettings, d); this.render(); }
  activate() { const r = this.visibleRows[this.sel]; if (r.button) r.act(); else this.change(1); }

  /** controller: d-pad / left stick to move and change (with repeat), A to choose, B or Start to close */
  update(dt, input) {
    if (!this.isOpen) return;
    const pad = input.activePad(); if (!pad) return;
    const b = (i) => !!pad.buttons[i]?.pressed, ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
    const dir = b(12) || ay < -0.6 ? 'up' : b(13) || ay > 0.6 ? 'down' : b(14) || ax < -0.6 ? 'left' : b(15) || ax > 0.6 ? 'right' : null;
    if (dir !== this._dir) { this._dir = dir; this._rep = 0.4; if (dir) this._go(dir); }
    else if (dir && (this._rep -= dt) <= 0) { this._rep = 0.12; this._go(dir); }
    const a = b(0), back = b(1);
    if (a && !this._a) this.activate();
    if (back && !this._b) this.close();
    this._a = a; this._b = back;
  }
  _go(dir) { if (dir === 'up') this.move(-1); else if (dir === 'down') this.move(1); else this.change(dir === 'left' ? -1 : 1); }

  render() {
    const s = this.app.raceSettings, rows = this.visibleRows;
    this.sel = Math.min(this.sel, rows.length - 1);
    const race = this.app.race;
    this.root.innerHTML = `<div class="rp">
      <h2>Race</h2>
      <p class="hint">${race ? `Racing now: ${race.bots.length} bot${race.bots.length === 1 ? '' : 's'}, ${race.laps} laps. Changes apply when you start or restart.` : 'Set up a race on the Red Clay Oval. Every bot drives a Rascal with your setup; you start at the back.'}</p>
      ${rows.map((r, i) => r.button
        ? `<button class="rp-btn ${i === this.sel ? 'sel' : ''} ${r.id}" data-i="${i}">${r.label()}</button>`
        : `<div class="rp-row ${i === this.sel ? 'sel' : ''}" data-i="${i}"><span class="l">${r.label}</span><button class="arr" data-i="${i}" data-d="-1">◀</button><b>${r.get(s)}</b><button class="arr" data-i="${i}" data-d="1">▶</button></div>`).join('')}
      <p class="keys">↑↓ choose · ←→ change · Enter / A select · Esc / B close</p>
    </div>`;
    this.root.querySelectorAll('[data-i]').forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        this.sel = +el.dataset.i;
        if (el.dataset.d) this.change(+el.dataset.d); else if (el.tagName === 'BUTTON') this.activate(); else this.render();
      };
    });
  }
}
