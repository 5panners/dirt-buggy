import { CIRCUITS } from '../world/circuits.js';
import { LapTimer } from '../game/LapTimer.js';
import { PRESETS, savedVehicle, saveVehicle } from '../vehicles/presets.js';
import { Showroom } from './Showroom.js';

const KEY = 'dirtBuggy.circuit';
/** best laps are kept per circuit and vehicle (the Rascal's under the original key) */
export const bestLapKey = (id, vehicle = 'rascal') => `dirtBuggy.best.${id}${vehicle === 'rascal' ? '' : `.${vehicle}`}`;
export function lastCircuit() { try { return localStorage.getItem(KEY); } catch { return null; } }

// all outlines share one scale, so a short track looks short next to a long one: the box fits the biggest
const VIEW = (() => {
  let w = 0, h = 0;
  for (const m of CIRCUITS) for (const [x, z] of (m.cardPoints ?? m.trackPoints)) { w = Math.max(w, 2 * Math.abs(z)); h = Math.max(h, 2 * Math.abs(x)); }
  w += 60; h += 60;
  return h * 2.8 > w ? { w: h * 2.8, h } : { w, h: w / 2.8 };
})();
function outline(map) {
  // the long axis (z) runs across the card
  const pts = (map.cardPoints ?? map.trackPoints).map(([x, z]) => [z, -x]);
  const d = pts.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join('') + 'Z';
  const [sx, sy] = pts[0], hw = map.trackWidth / 2 + 3;
  const humps = map.humps.map((h) => `<rect x="${(h.z - h.length / 2).toFixed(1)}" y="${(-map.R - hw).toFixed(1)}" width="${h.length}" height="${2 * hw}" rx="4" class="hump"/>`).join('');
  return `<svg viewBox="${-VIEW.w / 2} ${-VIEW.h / 2} ${VIEW.w} ${VIEW.h}" aria-hidden="true">
    <path d="${d}" class="edge" stroke-width="${map.trackWidth + 10}"/>
    <path d="${d}" class="clay ${map.surfaceName.toLowerCase()}" stroke-width="${map.trackWidth}"/>
    ${map.cardDirt ? `<path d="${map.cardDirt.map(([x, z], i) => `${i ? 'L' : 'M'}${z.toFixed(1)} ${(-x).toFixed(1)}`).join('')}" class="clay dirt" stroke-width="${map.trackWidth}"/>` : ''}
    ${humps}
    <line x1="${sx}" y1="${sy - hw}" x2="${sx}" y2="${sy + hw}" class="start"/>
  </svg>`;
}

/**
 * The opening screen: the vehicle panel (a turntable, the cars to pick from and their figures), then a card per circuit with its outline (all to the same scale), length, bends, surface, humps and
 * your best lap there in that car. ↑/↓ changes the car and ←/→ the circuit (or a controller's d-pad / stick), Enter or A
 * drives; or click a car, then a circuit. The last car and circuit you picked are preselected.
 */
export class CircuitSelect {
  constructor(root, onPick) {
    this.root = root; this.onPick = onPick; this.done = false;
    const last = lastCircuit();
    this.sel = Math.max(0, CIRCUITS.findIndex((c) => c.id === last));
    this.car = PRESETS.indexOf(savedVehicle());
    this.render();
    try { this.room = new Showroom(this.root.querySelector('.garage canvas')); this.room.show(PRESETS[this.car]); } catch (e) { console.warn('No showroom:', e); }
    this._key = (e) => {
      if (this.done) return;
      const k = e.code;
      if (k === 'ArrowLeft' || k === 'KeyA') this.move(-1);
      else if (k === 'ArrowRight' || k === 'KeyD') this.move(1);
      else if (k === 'ArrowUp' || k === 'KeyW') this.moveCar(-1);
      else if (k === 'ArrowDown' || k === 'KeyS') this.moveCar(1);
      else if (k === 'Enter' || k === 'Space') this.pick();
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', this._key);
    const poll = () => { if (this.done) return; this._pad(); requestAnimationFrame(poll); };
    this._held = true;                                   // ignore buttons already down when the page opens
    requestAnimationFrame(poll);
  }

  move(d) { this.sel = (this.sel + d + CIRCUITS.length) % CIRCUITS.length; this.render(); }

  moveCar(d) { this.pickCar((this.car + d + PRESETS.length) % PRESETS.length); }
  pickCar(i) {
    if (this.done || i === this.car) return;
    this.car = i; saveVehicle(PRESETS[i].id); this.room?.show(PRESETS[i]); this.render();
  }

  pick(i = this.sel) {
    if (this.done) return;
    this.done = true; this.sel = i;
    const map = CIRCUITS[i];
    try { localStorage.setItem(KEY, map.id); } catch { /* ignore */ }
    removeEventListener('keydown', this._key);
    this.room?.dispose();
    this.root.querySelector('.cards').classList.add('chosen');
    this.render();
    this.onPick(map);
  }

  _pad() {
    const pad = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected);
    if (!pad) return;
    const b = (i) => !!pad.buttons[i]?.pressed, ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
    const dir = b(14) || ax < -0.6 ? -1 : b(15) || ax > 0.6 ? 1 : 0, a = b(0) || b(9), car = b(12) || ay < -0.6 ? -1 : b(13) || ay > 0.6 ? 1 : 0;
    if (this._held) { if (!dir && !car && !a) this._held = false; return; }
    if (dir !== this._dir) { this._dir = dir; if (dir) this.move(dir); }
    if (car !== this._car) { this._car = car; if (car) this.moveCar(car); }
    if (a && !this._a) this.pick();
    this._a = a;
  }

  /** the vehicle panel: a button per car, and the chosen one's figures (a full bar is the best of them, so the lightest and quickest) */
  _garage() {
    const v = PRESETS[this.car], el = this.root.querySelector('.spec');
    const bars = [['Power', 'hp', (f) => f.hp], ['Weight', 'kg', (f) => f.kg, true], ['0–100 on dirt', 's', (f) => f.sprint, true], ['Top speed', 'km/h', (f) => f.top]];
    el.innerHTML = `<div class="picks" role="radiogroup" aria-label="Vehicle">${PRESETS.map((p, i) => `<button role="radio" aria-checked="${i === this.car}" class="${i === this.car ? 'sel' : ''}" data-v="${i}"><b>${p.short}</b><span>${p.figures.drive}</span></button>`).join('')}</div>
      <h2>${v.name}</h2><p class="blurb">${v.blurb}</p>
      ${bars.map(([label, unit, get, low]) => { const all = PRESETS.map((p) => get(p.figures)), x = get(v.figures), k = low ? Math.min(...all) / x : x / Math.max(...all); return `<div class="bar"><span>${label}</span><i><em style="width:${(k * 100).toFixed(0)}%"></em></i><b>${x.toLocaleString('en')} ${unit}</b></div>`; }).join('')}`;
    el.querySelectorAll('[data-v]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); b.blur(); this.pickCar(+b.dataset.v); }; });
  }

  render() {
    let cards = this.root.querySelector('.cards');
    if (!cards) {
      this.root.innerHTML = `
        <h1>DIRT <span>BUGGY</span></h1>
        <div class="garage">
          <div class="stage"><canvas aria-label="The chosen vehicle on a turntable; drag to spin it"></canvas><span class="wait" hidden>Loading…</span></div>
          <div class="spec"></div>
        </div>
        <div class="cards"></div>
        <p id="loadStatus">↑ ↓ vehicle · ← → circuit · Enter, A or click a circuit to drive</p>
        <p class="hint">W/S throttle & brake · A/D steer · Space handbrake · C camera · Esc race & graphics · R reset · Tab developer · H help</p>`;
      cards = this.root.querySelector('.cards');
    }
    this._garage();
    cards.innerHTML = CIRCUITS.map((m, i) => {
      let best = null; try { best = +localStorage.getItem(bestLapKey(m.id, PRESETS[this.car].id)) || null; } catch { /* ignore */ }
      const humps = m.humps.length ? `${m.humps.length} hump${m.humps.length > 1 ? 's' : ''}` : 'no humps';
      return `<button class="card ${i === this.sel ? 'sel' : ''}" data-i="${i}" style="--acc:${m.accent}">
        <div class="map">${outline(m)}</div>
        <h2>${m.name}</h2>
        <p class="blurb">${m.blurb}</p>
        <div class="stats">
          <span><b>${m.length >= 1000 ? (m.length / 1000).toFixed(1) + ' km' : m.length + ' m'}</b>length</span>
          ${m.stat ? `<span><b>${m.stat.value}</b>${m.stat.label}</span>` : `<span><b>${m.bankDeg}°</b>banking</span>`}
          <span><b>${m.surfaceName}</b>${m.surfaceNote ?? humps}</span>
          <span><b>${best ? LapTimer.fmt(best) : '–'}</b>best lap</span>
        </div>
      </button>`;
    }).join('');
    cards.querySelectorAll('.card').forEach((el) => {
      el.onclick = (e) => { e.stopPropagation(); this.pick(+el.dataset.i); };
      el.onmousemove = (e) => { if (!e.movementX && !e.movementY) return; if (!this.done && this.sel !== +el.dataset.i) { this.sel = +el.dataset.i; cards.querySelectorAll('.card').forEach((c) => c.classList.toggle('sel', +c.dataset.i === this.sel)); } };
    });
  }
}
