// Engine sound from two recordings: an idle (assets/engine-idle.wav) and a steady higher-revs one
// (assets/engine-constant.wav). Each is sped up or down to follow the revs, and the idle fades into the other as the
// revs rise. They are played as short slices taken from anywhere in the recording, so there is no loop to hear. Every
// slice starts on a firing pulse and follows the last one a whole number of pulses later, so they join without flutter.

export const RECORDINGS = {                 // the engine note (Hz) of each, measured from its spectrum; where to start (s)
  idle: { file: 'engine-idle.wav', hz: 60.5, start: 0 },
  run: { file: 'engine-constant.wav', hz: 183, start: 0.25 },
};
const SLICE = 0.09;                                            // a slice lasts about twice this (s)
const NOTE = [[0, 88], [0.12, 112], [0.5, 170], [1, 240]];   // the note to play: [place in the rev range, Hz]
const IDLE_FULL = 0.08, IDLE_GONE = 0.3;                     // the idle recording fades out between these revs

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

  /** schedules the slices for the next tenth of a second at this note (Hz of the recording's own pulse) and level */
  update(note, level) {
    const { ctx, recording: { buffer, marks, hz } } = this, now = ctx.currentTime;
    this.gain.gain.setTargetAtTime(level, now, 0.04);
    if (this.next < now) this.next = now + 0.01;
    if (level < 0.001) { this.next = now + 0.01; return; }    // silent: play nothing
    const far = Math.min(60, marks.length / 4);
    while (this.next < now + 0.12) {
      const hop = Math.max(2, Math.round(SLICE * note)) / note, length = 2 * hop;   // a whole number of firing pulses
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

export class RecordedEngine {
  /** recordings: { run, idle? } from analyseEngine */
  constructor(ctx, recordings, out) {
    this.ctx = ctx;
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.Q.value = 0.7;
    this.bus = ctx.createGain(); this.bus.gain.value = 2.6;
    this.presence = ctx.createBiquadFilter(); this.presence.type = 'peaking'; this.presence.frequency.value = 2500; this.presence.Q.value = 0.8; this.presence.gain.value = 4;
    this.filter.connect(this.presence).connect(this.bus).connect(out);
    this.run = new Layer(ctx, recordings.run, this.filter);
    this.idle = recordings.idle ? new Layer(ctx, recordings.idle, this.filter) : null;
  }

  /** call every frame. revs 0..1, dop = Doppler and per-car pitch */
  update(revs, load, rpm, dop) {
    const { ctx } = this, note = lerpTable(NOTE, revs) * dop;
    this.filter.frequency.setTargetAtTime(Math.min(ctx.sampleRate * 0.45, 4500 + rpm * 0.6 + load * 5000), ctx.currentTime, 0.05);   // a little softer off the throttle
    const w = this.idle ? Math.min(1, Math.max(0, (IDLE_GONE - revs) / (IDLE_GONE - IDLE_FULL))) : 0;   // how much idle
    this.run.update(note, Math.sin((1 - w) * Math.PI / 2));     // equal-power cross-fade
    this.idle?.update(note * this.idle.recording.hz / NOTE[0][1], Math.sin(w * Math.PI / 2));   // idle plays as recorded at idle
  }
}
