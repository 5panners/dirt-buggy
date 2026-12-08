// Engine sound from one recording of an engine revving up (assets/engine-sweep.wav). For the current revs it plays
// short slices from the part of the sweep nearest that pitch, so the recording is only lightly sped up or down.
// Every slice starts on a firing pulse and follows the last one a whole number of pulses later, so they join without
// flutter; the exact slice is varied at random, so there is no loop to hear.

// the recording's engine note (Hz) at times (s) through it, measured from its spectrum
const PITCH = [[0.12, 122], [0.29, 129], [0.39, 135], [0.55, 144], [0.69, 156], [0.79, 162], [0.89, 172], [0.99, 183], [1.09, 188], [1.19, 194], [1.32, 199], [1.5, 196]];
const NOTE = [[0, 78], [0.12, 105], [0.5, 160], [1, 225]];   // the note to play: [place in the rev range, Hz]

function lerpTable(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) if (x <= table[i][0]) { const [a, fa] = table[i - 1], [b, fb] = table[i]; return fa + (fb - fa) * (x - a) / (b - a); }
  return table[table.length - 1][1];
}

/** find the firing pulses in the recording: one mark per period, each lined up with the one before */
export function analyseSweep(buffer) {
  const x = buffer.getChannelData(0), sr = buffer.sampleRate, marks = [];
  const end = Math.min(x.length, Math.floor(PITCH[PITCH.length - 1][0] * sr));
  let at = Math.floor(PITCH[0][0] * sr);
  while (true) {
    const f = lerpTable(PITCH, at / sr), P = Math.round(sr / f);
    let power = 0; for (let i = 0; i < P * 2; i++) power += x[at + i] ** 2;
    marks.push({ t: at / sr, f, gain: Math.min(2, 0.22 / (Math.sqrt(power / (P * 2)) || 1)) });   // evens out the loudness
    if (at + P * 3 >= end) break;
    let best = P, score = -Infinity;
    for (let L = Math.round(P * 0.85); L <= Math.round(P * 1.15); L++) {
      let s = 0, e = 0;
      for (let i = 0; i < P; i += 2) { s += x[at + i] * x[at + L + i]; e += x[at + L + i] ** 2; }
      s /= Math.sqrt(e) || 1;
      if (s > score) { score = s; best = L; }
    }
    at += best;
  }
  return { buffer, marks };
}

export class SweepEngine {
  constructor(ctx, sweep, out) {
    this.ctx = ctx; this.sweep = sweep; this.next = 0; this.last = -1;
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.Q.value = 0.7;
    this.bus = ctx.createGain(); this.bus.gain.value = 1.8;
    this.filter.connect(this.bus).connect(out);
  }

  /** call every frame; schedules the slices for the next tenth of a second. revs 0..1, dop = Doppler and per-car pitch */
  update(revs, load, rpm, dop) {
    const { ctx, sweep: { buffer, marks } } = this, now = ctx.currentTime;
    const target = lerpTable(NOTE, revs), note = target * dop;
    this.filter.frequency.setTargetAtTime(Math.min(ctx.sampleRate * 0.45, 1500 + rpm * 0.4 + load * 4000), now, 0.05);   // muffled off the throttle
    if (this.next < now) this.next = now + 0.01;
    while (this.next < now + 0.1) {
      const hop = Math.max(2, Math.round(0.045 * note)) / note;   // a whole number of firing pulses, about 45 ms
      let c = 0; while (c < marks.length - 1 && marks[c].f < target) c++;
      let i = c;
      for (let tries = 0; tries < 6 && (i === this.last || tries === 0); tries++) i = c + Math.floor(Math.random() * 21) - 10;
      i = Math.max(0, Math.min(marks.length - 1, i));
      const length = 2 * hop;
      while (i > 0 && marks[i].t + length * (note / marks[i].f) > buffer.duration - 0.01) i--;
      const m = marks[i], src = ctx.createBufferSource(), g = ctx.createGain();
      this.last = i;
      src.buffer = buffer; src.playbackRate.value = note / m.f;
      g.gain.setValueAtTime(0, this.next);
      g.gain.linearRampToValueAtTime(m.gain, this.next + hop);          // each slice fades in as the one before fades out
      g.gain.linearRampToValueAtTime(0, this.next + length);
      src.connect(g).connect(this.filter);
      src.start(this.next, m.t);
      src.stop(this.next + length);
      this.next += hop;
    }
  }
}
