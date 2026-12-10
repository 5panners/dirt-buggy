// Headless figures for the vehicle panel: peak power, 0-100 km/h on dirt and tarmac and top speed.
//   node tools/sprint-test.mjs
import { Vehicle } from '../src/physics/Vehicle.js';
import { Vec3 } from '../src/physics/math.js';
import { PRESETS } from '../src/vehicles/presets.js';
import { flatWorld } from '../src/world/flat.js';
const DT = 1 / 600;
for (const p of PRESETS) for (const s of ['Dirt', 'Asphalt']) {
  const world = flatWorld(s);
  const car = new Vehicle(structuredClone(p), world); car.reset(new Vec3(0, p.body.cgHeight + 0.1, 0), 0);
  let t = 0, t100 = 0, hp = 0, top = 0;
  for (; t < 45; t += DT) { car.setInput({ steer: 0, throttle: t > 0.5 ? 1 : 0, brake: 0, handbrake: 0, clutch: 0 }); car.step(DT); hp = Math.max(hp, car.drivetrain.engine.torque * car.rpm * Math.PI / 30 / 745.7); if (!t100 && car.speed > 27.78) t100 = t - 0.5; top = Math.max(top, car.speed); }
  console.log(p.short, s, `${hp.toFixed(0)} hp · 0-100 ${t100.toFixed(1)} s · top ${(top * 3.6).toFixed(0)} km/h`);
}
