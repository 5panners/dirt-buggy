// Engine sound from one idle recording (assets/engine-idle.wav), sped up to follow the revs across the whole range.
// It is played as short slices taken from anywhere in the recording, so there is no loop to hear. Every slice starts
// on a firing pulse and follows the last one a whole number of pulses later, so they join without flutter.

export const RECORDING = { file: 'engine-idle.wav', hz: 60.5, start: 0 };   // its engine note (Hz), from its spectrum

function lerpTable(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) if (x <= table[i][0]) { const [a, fa] = table[i - 1], [b, fb] = table[i]; return fa + (fb - fa) * (x - a) / (b - a); }
  return table[table.length - 1][1];
}

/** find the firing pulses in the recording: one mark per period, each lined up with the one before */
export function analyseEngine(buffer, { hz, start }) {
  const x = buffer.getChannelData(0), sr = buffer.sampleRate, marks = [], P = Math.round(sr / hz);
  let at = Math.floor(start * sr);
  while (at + P * 9 < x.length) {
    let power = 0; for (let i = 0; i < P * 8; i++) power += x[at + i] ** 2;
    marks.push({ t: at / sr, f: hz, gain: Math.min(3, 0.2 / (Math.sqrt(power / (P * 8)) || 1)) });   // evens out the loudness
    let best = P, score = -Infinity;
    for (let L = Math.round(P * 0.9); L <= Math.round(P * 1.1); L++) {
      let s = 0, e = 0;
      for (let i = 0; i < P; i += 2) { s += x[at + i] * x[at + L + i]; e += x[at + L + i] ** 2; }
      s /= Math.sqrt(e) || 1;
      if (s > score) { score = s; best = L; }
    }
    marks[marks.length - 1].f = sr / best;   // the note just here, so slices are pitched exactly
    at += best;
  }
  const raw = marks.map((m) => m.f);                              // smooth out cycle-to-cycle jitter: about 0.1 s
  marks.forEach((m, i) => { const w = raw.slice(Math.max(0, i - 9), i + 10); m.f = w.reduce((a, v) => a + v) / w.length; });
  return { buffer, marks, hz };
}

/** one recording, played as slices into its own gain */
class Layer {
  constructor(ctx, recording, out) {
    this.ctx = ctx; this.recording = recording; this.next = 0; this.last = -1;
    this.gain = ctx.createGain(); this.gain.connect(out);
  }

  /** schedules the slices for the next tenth of a second at this note (Hz of the recording's own pulse), level, slice (s) */
  update(note, level, slice) {
    const { ctx, recording: { buffer, marks, hz } } = this, now = ctx.currentTime;
    this.gain.gain.setTargetAtTime(level, now, 0.04);
    if (this.next < now) this.next = now + 0.01;
    if (level < 0.001) { this.next = now + 0.01; return; }    // silent: play nothing
    const far = Math.min(60, marks.length / 4);
    while (this.next < now + 0.12) {
      const hop = Math.max(2, Math.round(slice * note)) / note, length = 2 * hop;   // a whole number of firing pulses
      const room = buffer.duration - length * (note / hz) - 0.01;
      let i = 0;
      for (let tries = 0; tries < 8; tries++) {                 // somewhere well away from the slice just played
        i = Math.floor(Math.random() * marks.length);
        if (marks[i].t < room && Math.abs(i - this.last) > far) break;
      }
      while (i > 0 && marks[i].t >= room) i--;
      const m = marks[i], src = ctx.createBufferSource(), g = ctx.createGain();
      this.last = i;
      src.buffer = buffer; src.playbackRate.value = note / m.f;
      g.gain.setValueAtTime(0, this.next);
      g.gain.linearRampToValueAtTime(m.gain, this.next + hop);          // each slice fades in as the one before fades out
      g.gain.linearRampToValueAtTime(0, this.next + length);
      src.connect(g).connect(this.gain);
      src.start(this.next, m.t);
      src.stop(this.next + length);
      this.next += hop;
    }
  }
}

/** the soft-clipping curve for the Grit setting (0 = none) */
export function gritCurve(grit) {
  if (grit <= 0) return null;
  const k = 1 + grit * 12, c = new Float32Array(1024), n = Math.tanh(k);
  for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; c[i] = Math.tanh(x * k) / n; }
  return c;
}

/** the playback speed (× the recording) for revs 0..1, from the Idle, Mid and Redline pitch settings */
export function pitchAt(tune, revs) {
  const c = Math.max(0.05, tune.pitchCurve), r = revs ** c;                      // curve > 1 holds the pitch down longer
  return r < 0.5 ? tune.pitchIdle + (tune.pitchMid - tune.pitchIdle) * r * 2 : tune.pitchMid + (tune.pitchTop - tune.pitchMid) * (r - 0.5) * 2;
}

export class RecordedEngine {
  constructor(ctx, recording, out) {
    this.ctx = ctx;
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.Q.value = 0.7;
    this.shaper = ctx.createWaveShaper(); this.shaper.oversample = '2x'; this.grit = 0;
    this.bass = ctx.createBiquadFilter(); this.bass.type = 'lowshelf'; this.bass.frequency.value = 160;
    this.presence = ctx.createBiquadFilter(); this.presence.type = 'peaking'; this.presence.Q.value = 0.8;
    this.bus = ctx.createGain(); this.bus.gain.value = 2.6;
    this.filter.connect(this.shaper).connect(this.bass).connect(this.presence).connect(this.bus).connect(out);
    this.layer = new Layer(ctx, recording, this.filter);
  }

  /** call every frame. revs 0..1, dop = Doppler and per-car pitch, tune = the Engine tab's settings */
  update(revs, load, rpm, dop, tune) {
    const { ctx } = this, t = ctx.currentTime, on = tune.source === 'recording';
    this.filter.frequency.setTargetAtTime(Math.min(ctx.sampleRate * 0.45, tune.brightIdle + rpm * tune.brightRevs + load * tune.brightThrottle), t, 0.05);
    this.filter.Q.value = tune.resonance;
    if (tune.grit !== this.grit) { this.grit = tune.grit; this.shaper.curve = gritCurve(tune.grit); }
    this.bass.gain.value = tune.bass;
    this.presence.gain.value = tune.presence; this.presence.frequency.value = tune.presenceHz;
    const note = pitchAt(tune, revs) * this.layer.recording.hz * dop;
    this.layer.update(note, on ? 1 : 0, tune.slice / 1000);
  }
}
