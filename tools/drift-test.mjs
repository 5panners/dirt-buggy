// One bot that drifts every corner it can, for tuning the drift controller: per drift, the peak slip angle,
// how far off the line it went and whether it spun.   node tools/drift-test.mjs [circuit] [laps]
import { World } from '../src/world/World.js';
import { circuitById } from '../src/world/circuits.js';
import { Vehicle } from '../src/physics/Vehicle.js';
import { PRESETS } from '../src/vehicles/presets.js';
import { BotDriver, BOT_SKILLS } from '../src/game/BotDriver.js';

const DT = 1 / 600, world = new World(circuitById(process.argv[2] ?? 'gp')), laps = +(process.argv[3] ?? 2);
const car = new Vehicle(structuredClone(PRESETS[0]), world);
const bot = new BotDriver(world, car, { ...BOT_SKILLS[2], drift: 1, mistakes: 0, consistency: 0 }, { calibrated: false });
bot.placeAt(0);
let cur = null, dist = 0, last = bot.idx, spins = 0;
const log = [];
for (let t = 0; t < 400 && dist < laps * bot.M * bot.step; t += DT) {
  const had = bot.drift;
  bot.drive(DT, null); car.step(DT);
  const d = (bot.idx - last + bot.M) % bot.M; if (d < bot.M / 2) dist += d * bot.step; last = bot.idx;
  const b = Math.abs(car.telemetry.slipAngle || 0) * 57.3;
  if (bot.drift && bot.drift.t > 0) { cur ??= { apex: bot.drift.apex, dir: bot.drift.dir, want: (bot.drift.angle * 57.3).toFixed(0), v: car.speed.toFixed(1), peak: 0, off: 0 }; cur.peak = Math.max(cur.peak, b); cur.off = Math.max(cur.off, Math.abs(bot.lateral(car.body.position, bot.idx) - bot.d[bot.idx])); }
  if (cur && !bot.drift) { cur.spun = bot.driftSpins > spins; spins = bot.driftSpins; log.push(cur); cur = null; }
  if (!had && bot.drift && bot.drift.t > 0) { /* started */ }
}
for (const l of log) console.log(`apex ${String(l.apex).padStart(5)} ${l.dir > 0 ? 'R' : 'L'}  in at ${l.v} m/s  want ${l.want}°  peak ${l.peak.toFixed(0)}°  off line ${l.off.toFixed(1)} m${l.spun ? '  SPUN' : ''}`);
console.log(`${log.length} drifts, ${spins} spun, ${bot.driftBails} gave up running wide, ${bot.resets || 0} resets`);
