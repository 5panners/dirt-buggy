// Headless check: a simple pursuit driver takes a vehicle round a circuit for a few laps.
//   node tools/lap-test.mjs [circuit id: oval | gp | ardenne | corkscrew | pretzel | test] [vehicle id: rascal | delta]
import { World } from '../src/world/World.js';
import { circuitById } from '../src/world/circuits.js';
import { Vehicle } from '../src/physics/Vehicle.js';
import { Vec3 } from '../src/physics/math.js';
import { vehicleById } from '../src/vehicles/presets.js';
import { LapTimer } from '../src/game/LapTimer.js';

const DT = 1 / 600, map = circuitById(process.argv[2] ?? 'oval'), world = new World(map), car = new Vehicle(structuredClone(vehicleById(process.argv[3])), world), lap = new LapTimer(world);
const sp = world.spawnPoints()['Start line'];
car.reset(new Vec3(sp.x, world.heightAt(sp.x, sp.z) + car.config.body.cgHeight + 0.25, sp.z), sp.yaw);
const T = world.track, M = T.length;
console.log(`${map.name} (${map.length} m)`);
let idx = 0, maxOff = 0, t = 0, laps = 0, top = 0, air = 0, airMax = 0, humpKmh = 0, landG = 0;
while (t < 200 && laps < 3) {
  const p = car.body.position;
  const info = world.trackInfo(p.x, p.z); if (info.index >= 0) idx = info.index;
  const v = car.speed, look = T[(idx + Math.round(8 + v * 0.7)) % M];
  const f = car.body.localDir(new Vec3(0, 0, 1), new Vec3());
  const yawErr = Math.atan2(f.x * (look.z - p.z) - f.z * (look.x - p.x), f.x * (look.x - p.x) + f.z * (look.z - p.z));
  const curv = Math.abs(T[(idx + 30) % M].curv), corner = curv > 0.5 / (map.R ?? 40), target = corner ? Math.min(45, Math.sqrt(9.81 * 0.75 / curv)) : 45;
  car.setInput({ steer: Math.max(-1, Math.min(1, yawErr * 2.2)), throttle: v < target ? 1 : 0, brake: v > target + 3 ? 0.6 : 0, handbrake: 0, clutch: 0 });
  car.step(DT); t += DT;
  if (car.wheels.every((w) => !w.contact)) { air += DT; airMax = Math.max(airMax, air); } else air = 0;
  if (map.humps.length && p.x > map.R - 20 && Math.abs(p.z - map.humps[0].z) < 1) humpKmh = v * 3.6;
  if (map.humps.length && p.x > map.R - 20 && p.z < map.humps[0].z && p.z > map.humps[0].z - 40) landG = Math.max(landG, car.telemetry.impact || 0);
  maxOff = Math.max(maxOff, Math.abs(info.lat)); top = Math.max(top, v);
  if (lap.update(DT, p.x, p.z) === 'lap') { laps++; console.log(`lap ${laps}: ${LapTimer.fmt(lap.last.time)} ${lap.last.valid ? '' : '(invalid)'}`); }
}
console.log(`hump: ${humpKmh.toFixed(0)} km/h at the crest, longest airtime ${airMax.toFixed(2)} s, landing impact ${landG.toFixed(1)}`);
console.log(`top ${(top * 3.6).toFixed(0)} km/h · max lateral offset ${maxOff.toFixed(1)} m · y ${car.body.position.y.toFixed(2)}`);
if (laps < 2) { console.error('FAIL: did not complete laps'); process.exit(1); }
