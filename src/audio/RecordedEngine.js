// Engine sound from one steady recording (assets/engine-constant.wav), sped up or down to follow the revs. It is
// played as short slices taken from anywhere in the recording, so there is no loop to hear. Every slice starts on a
// firing pulse and follows the last one a whole number of pulses later, so they join without flutter.

const RECORDED_HZ = 183;                 // the recording's engine note, measured from its spectrum (it drifts 178-188)
const START = 0.25, SLICE = 0.09;         // skip the quiet opening (s); a slice lasts about twice SLICE
const NOTE = [[0, 88], [0.12, 112], [0.5, 170], [1, 240]];   // the note to play: [place in the rev range, Hz]

function lerpTable(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) if (x <= table[i][0]) { const [a, fa] = table[i - 1], [b, fb] = table[i]; return fa + (fb - fa) * (x - a) / (b - a); }
  return table[table.length - 1][1];
}

/** find the firing pulses in the recording: one mark per period, each lined up with the one before */
export function analyseEngine(buffer) {
  const x = buffer.getChannelData(0), sr = buffer.sampleRate, marks = [], P = Math.round(sr / RECORDED_HZ);
  let at = Math.floor(START * sr);
  while (at + P * 9 < x.length) {
    let power = 0; for (let i = 0; i < P * 8; i++) power += x[at + i] ** 2;
    marks.push({ t: at / sr, f: RECORDED_HZ, gain: Math.min(3, 0.2 / (Math.sqrt(power / (P * 8)) || 1)) });   // evens out the loudness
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
  return { buffer, marks };
}

export class RecordedEngine {
  constructor(ctx, recording, out) {
    this.ctx = ctx; this.recording = recording; this.next = 0; this.last = -1;
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.Q.value = 0.7;
    this.bus = ctx.createGain(); this.bus.gain.value = 2.6;
    this.presence = ctx.createBiquadFilter(); this.presence.type = 'peaking'; this.presence.frequency.value = 2500; this.presence.Q.value = 0.8; this.presence.gain.value = 4;
    this.filter.connect(this.presence).connect(this.bus).connect(out);
  }

  /** call every frame; schedules the slices for the next tenth of a second. revs 0..1, dop = Doppler and per-car pitch */
  update(revs, load, rpm, dop) {
    const { ctx, recording: { buffer, marks } } = this, now = ctx.currentTime;
    const note = lerpTable(NOTE, revs) * dop;
    this.filter.frequency.setTargetAtTime(Math.min(ctx.sampleRate * 0.45, 4500 + rpm * 0.6 + load * 5000), now, 0.05);   // a little softer off the throttle
    if (this.next < now) this.next = now + 0.01;
    while (this.next < now + 0.12) {
      const hop = Math.max(2, Math.round(SLICE * note)) / note, length = 2 * hop;   // a whole number of firing pulses
      const room = buffer.duration - length * (note / RECORDED_HZ) - 0.01;
      let i = 0;
      for (let tries = 0; tries < 8; tries++) {                 // somewhere well away from the slice just played
        i = Math.floor(Math.random() * marks.length);
        if (marks[i].t < room && Math.abs(i - this.last) > 60) break;
      }
      while (i > 0 && marks[i].t >= room) i--;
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
