// Headless race: 10 bots plus a bot in your car, 3 laps of a circuit. Reports pace, resets, contact and step cost.
//   node tools/race-test.mjs [skill 0-3] [circuit id: oval | gp | ardenne | corkscrew | pretzel | test] [vehicle id: rascal | delta] [mix: bots alternate between the cars]
import { World } from '../src/world/World.js';
import { circuitById } from '../src/world/circuits.js';
import { Vehicle } from '../src/physics/Vehicle.js';
import { PRESETS, vehicleById } from '../src/vehicles/presets.js';
import { Race } from '../src/game/Race.js';
import { BotDriver, BOT_SKILLS } from '../src/game/BotDriver.js';
import { LapTimer } from '../src/game/LapTimer.js';

const DT = 1 / 600, world = new World(circuitById(process.argv[3] ?? 'oval')), skill = +(process.argv[2] ?? 2);
const me = new Vehicle(structuredClone(vehicleById(process.argv[4])), world);
const race = new Race(world, me, { skill, laps: 3, cars: process.argv[5] === 'mix' ? Array.from({ length: 10 }, (_, i) => PRESETS[i % PRESETS.length].id) : [] });
const slot = race.start();
const myBot = new BotDriver(world, me, BOT_SKILLS[skill], { calibrated: false });
myBot.placeAtLateral(slot.index, slot.lat);
const t0 = performance.now();
let steps = 0, hits = 0;
for (let t = 0; t < 1.0; t += DT) { race.step(DT); me.setInput({ steer: 0, throttle: 0, brake: 1, handbrake: 0, clutch: 0 }); me.step(DT); steps++; }
race.go();
const all = [me, ...race.bots.map((b) => b.vehicle)];
while (!race.finished.length || race.finished.length < race.cars.length) {
  if (race.clock > 320) break;
  myBot.drive(DT, all.slice(1)); me.step(DT);
  if (race.step(DT) > 1) hits++;
  if (steps % 10 === 0) { race.player.lap.update(DT * 10, me.body.position.x, me.body.position.z); race.update(DT * 10); }
  steps++;
}
const ms = performance.now() - t0;
const st = race.standings();
for (const [i, c] of st.entries()) console.log(`P${String(i + 1).padStart(2)} ${c.name.padEnd(7)} ${c.vehicle.config.short.padEnd(6)} ${c.finishTime !== null ? LapTimer.fmt(c.finishTime) : 'dnf'}  best ${LapTimer.fmt(c.bestLap)}  resets ${(c.isPlayer ? myBot : c.driver).resets || 0}  drifts ${(c.isPlayer ? myBot : c.driver).drifts || 0} (spun ${(c.isPlayer ? myBot : c.driver).driftSpins || 0})`);
console.log(`${(race.clock).toFixed(0)} s simulated in ${(ms / 1000).toFixed(1)} s: ${(ms / steps * 1000).toFixed(0)} µs per 600 Hz step for ${race.cars.length} cars (${(ms / steps * 600 / 10).toFixed(0)}% of real time at 1x)`);
