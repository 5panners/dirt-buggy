// Vehicle definitions. Every number here is documented in docs/VEHICLE_PROPERTIES.md.
// New vehicles: start from BASE via makeVehicle(overrides) and change what differs.

export function deepMerge(base, over) {
  if (over === undefined) return structuredClone(base);
  if (Array.isArray(over) || typeof over !== 'object' || over === null) return structuredClone(over);
  const out = structuredClone(base ?? {});
  for (const k of Object.keys(over)) out[k] = deepMerge(base?.[k], over[k]);
  return out;
}

const TIRE_STREET = {
  peakFrictionX: 1.10, peakFrictionY: 1.05,
  peakSlipRatio: 0.10, peakSlipAngle: 7.5,
  shapeX: { C: 1.6, E: 0.2 }, shapeY: { C: 1.35, E: 0.1 },
  loadSensitivity: 0.10, nominalLoad: 4000,
  relaxationLengthX: 0.22, relaxationLengthY: 0.38,
  rollingResistance: 0.012, camberStiffness: 0.6,
  optimalTemp: 85, tempWindow: 35, heatRate: 3, coolRate: 0.02,
};

const AXLE_SUSP = {
  springRate: 55000, bumpDamping: 3200, reboundDamping: 5200,
  fastBumpThreshold: 0.3, fastBumpFactor: 0.4,
  restLength: 0.30, travel: 0.16, bumpStopRate: 300000, rideHeightOffset: 0,
  antiRollBar: 25000, camber: -1.5, camberGain: 10, toe: 0, caster: 6, rollCenterHeight: 0.06,
};

export const BASE = {
  name: 'Base', description: '', color: 0xcc2222, style: 'coupe',
  body: {
    mass: 1450, cgHeight: 0.48, weightDistFront: 0.52, groundClearance: 0.12,
    dimensions: { width: 1.9, height: 1.25, length: 4.5 },
    inertiaScale: { x: 0.9, y: 0.85, z: 0.9 }, bodyFriction: 0.45,
  },
  geometry: { wheelbase: 2.65, trackFront: 1.6, trackRear: 1.6 },
  suspension: {
    front: { ...AXLE_SUSP, springRate: 60000, antiRollBar: 30000, camber: -2 },
    rear: { ...AXLE_SUSP, toe: 0.2 },
    antiDive: 0.2, antiSquat: 0.25,
  },
  wheels: { front: { radius: 0.34, width: 0.255, inertia: 1.2 }, rear: { radius: 0.34, width: 0.285, inertia: 1.3 } },
  tires: { front: { ...TIRE_STREET }, rear: { ...TIRE_STREET } },
  engine: {
    torqueCurve: [[800, 300], [2000, 420], [3500, 500], [5000, 530], [6500, 500], [7500, 440], [8000, 380]],
    idleRPM: 850, redlineRPM: 7500, limiterRPM: 7700, limiterCutTime: 0.06,
    inertia: 0.18, engineBrakingTorque: 60, throttleResponse: 15,
    turbo: { maxBoost: 0, spoolRate: 3 }, cylinders: 8,
  },
  transmission: {
    gearRatios: [3.2, 2.2, 1.65, 1.3, 1.05, 0.86], reverseRatio: -3.0, finalDrive: 3.5,
    shiftTime: 0.15, clutchMaxTorque: 900, efficiency: 0.9,
    autoShiftUpRPM: 7200, autoShiftDownRPM: 3600,
  },
  drivetrain: {
    layout: 'RWD', centerSplitFront: 0.4,
    frontDiff: { type: 'open', preload: 0, powerLock: 0, coastLock: 0 },
    rearDiff: { type: 'lsd', preload: 80, powerLock: 0.45, coastLock: 0.25 },
    centerDiff: { type: 'lsd', preload: 100, powerLock: 0.5, coastLock: 0.3 },
  },
  brakes: { maxTorque: 6000, bias: 0.62, handbrakeTorque: 3000 },
  steering: { maxAngle: 32, ackermann: 0.6, steerSpeed: 4.0, speedSensitivity: 0.9, countersteerAssist: 0.25 },
  aero: { dragCoefficient: 0.33, frontalArea: 2.0, liftCoefFront: -0.15, liftCoefRear: -0.25, angularDrag: 0.3, airDensity: 1.225 },
  assists: { abs: true, tcs: true, stability: false, autoGearbox: true, autoClutch: true },
};

export const makeVehicle = (over) => deepMerge(BASE, over);

export const PRESETS = [];

// Off-road tyres: knobbly tread that digs into loose ground (more grip and less drag there than a road tyre), a little less on tarmac.
const LOOSE_GRIP = { Gravel: 1.35, Dirt: 1.4, Grass: 1.7, Sand: 1.45, Snow: 1.2 };
const TIRE_KNOBBLY = {
  peakFrictionX: 1.05, peakFrictionY: 1.0, peakSlipRatio: 0.12, peakSlipAngle: 8.5,
  shapeX: { C: 1.45, E: 0.3 }, shapeY: { C: 1.25, E: 0.25 }, loadSensitivity: 0.09,
  relaxationLengthX: 0.24, relaxationLengthY: 0.42, rollingResistance: 0.018,
  optimalTemp: 60, tempWindow: 45, heatRate: 3, surfaceGrip: LOOSE_GRIP, looseDrag: 0.4,
};

// Added last so the other vehicles keep their places in the list (online play identifies a vehicle by it).
PRESETS.push(makeVehicle({
  id: 'rascal', short: 'Rascal', name: 'Rascal XR Buggy', blurb: 'Rear-engined off-road buggy. Feather-light, long-legged over jumps, and happiest going sideways.',
  description: 'Rear-engined, rear-drive off-road buggy: 500 kg with driver, ~185 hp, 5-speed, long-travel coil-overs and knobbly tyres. Soaks up ruts, whoops and jumps, and slides happily on dirt, gravel and sand. No assists.',
  figures: { drive: 'RWD', hp: 190, kg: 500, sprint: 4.5, top: 169 },     // from tools/sprint-test.mjs, shown on the vehicle panel
  color: 0xd71920, accent: 0xffc20e, style: 'buggy', raceNumber: '4',
  view: { hood: [0.6, 0.2] },
  body: {
    mass: 500, cgHeight: 0.56, weightDistFront: 0.4, groundClearance: 0.26,
    dimensions: { width: 1.86, height: 1.28, length: 3.5 },
    inertiaScale: { x: 0.75, y: 0.75, z: 0.8 }, bodyFriction: 0.45,
  },
  geometry: { wheelbase: 2.35, trackFront: 1.56, trackRear: 1.56 },
  suspension: {
    front: { springRate: 13000, bumpDamping: 1300, reboundDamping: 2100, fastBumpThreshold: 0.35, fastBumpFactor: 0.35, restLength: 0.42, travel: 0.27, bumpStopRate: 70000, antiRollBar: 5000, camber: -1, camberGain: 8, toe: 0, caster: 8, rollCenterHeight: 0.2 },
    rear: { springRate: 17000, bumpDamping: 1700, reboundDamping: 2700, fastBumpThreshold: 0.35, fastBumpFactor: 0.35, restLength: 0.44, travel: 0.29, bumpStopRate: 90000, antiRollBar: 2500, camber: -0.5, camberGain: 6, toe: 0.1, rollCenterHeight: 0.24 },
    antiDive: 0.15, antiSquat: 0.2,
  },
  wheels: { front: { radius: 0.34, width: 0.18, inertia: 0.8 }, rear: { radius: 0.39, width: 0.31, inertia: 1.4 } },
  tires: {
    front: { ...TIRE_KNOBBLY, nominalLoad: 1300, peakFrictionX: 1.2, peakFrictionY: 1.1, relaxationLengthY: 0.3 },
    // a touch less side grip at the back, building gently: the tail comes round on the throttle and is easy to hold there
    rear: { ...TIRE_KNOBBLY, nominalLoad: 1850, peakFrictionX: 1.12, peakFrictionY: 0.97, peakSlipAngle: 9.5, relaxationLengthY: 0.34, surfaceGrip: { ...LOOSE_GRIP, Grass: 1.8 } },
  },
  engine: {
    // Dirt Buggy tune: 1.5x the Vehicle Sim curve (peak ~258 Nm)
    torqueCurve: [[1000, 105], [2500, 150], [4000, 172], [5200, 168], [6000, 150], [6800, 125], [7200, 105]].map(([rpm, t]) => [rpm, t * 1.5]),
    idleRPM: 1000, redlineRPM: 6800, limiterRPM: 7100, limiterCutTime: 0.05,
    inertia: 0.1, engineBrakingTorque: 35, throttleResponse: 16, cylinders: 4,
  },
  transmission: { gearRatios: [3.1, 2.15, 1.65, 1.32, 1.1], reverseRatio: -3.0, finalDrive: 5.4, shiftTime: 0.1, clutchMaxTorque: 380, efficiency: 0.9, autoShiftUpRPM: 6600, autoShiftDownRPM: 3600 },
  drivetrain: { layout: 'RWD', rearDiff: { type: 'lsd', preload: 70, powerLock: 0.6, coastLock: 0.25 } },
  brakes: { maxTorque: 2300, bias: 0.56, handbrakeTorque: 1400 },
  steering: { maxAngle: 75, ackermann: 0.7, steerSpeed: 5.0, speedSensitivity: 0.6, countersteerAssist: 0.45 },
  aero: { dragCoefficient: 0.75, frontalArea: 1.7, liftCoefFront: 0, liftCoefRear: 0, angularDrag: 0.35 },
  assists: { abs: false, tcs: false, stability: false },
}));

// Gravel rally tyres: stiffer and less hungry for slip than the buggy's knobblies, better on tarmac, still bite on dirt
const TIRE_RALLY = { ...TIRE_KNOBBLY, peakFrictionX: 1.16, peakFrictionY: 1.10, peakSlipRatio: 0.11, peakSlipAngle: 8, loadSensitivity: 0.09, nominalLoad: 2900, relaxationLengthY: 0.32, rollingResistance: 0.015, looseDrag: 0.45, surfaceGrip: { Gravel: 1.4, Dirt: 1.4, Grass: 1.6, Sand: 1.35, Snow: 1.25 } };

PRESETS.push(makeVehicle({
  id: 'delta',                        // its working title: kept so saved laps and tweaks still load
  short: 'Corvo', name: 'Corvo Rally 4x4', blurb: 'Turbocharged 4WD rally car. Heavier than the buggy, but it digs in and launches out of every corner.',
  description: 'Four-wheel-drive rally hatchback: 1,180 kg with driver, 2.0 turbo, about 330 hp, 6-speed, limited-slip differentials front, centre and rear, gravel suspension. No assists.',
  figures: { drive: '4WD', hp: 331, kg: 1180, sprint: 4.2, top: 194 },
  color: 0xe9ebee, accent: 0x1b3f8f, style: 'rally', raceNumber: '1',
  model: { url: 'assets/models/delta.glb', prefix: 'Delta_', brakeMaterial: 'Delta_Taillight', env: 0.6, headlight: 0.18, glowIn: 0.03, noShadow: 'Metal|Detail|Headlight|Taillight|Glass' },
  view: { hood: [0.66, 0.80] },
  body: {
    mass: 1180, cgHeight: 0.46, weightDistFront: 0.55, groundClearance: 0.16,
    dimensions: { width: 1.77, height: 1.36, length: 3.9 },
    inertiaScale: { x: 0.85, y: 0.85, z: 0.85 }, bodyFriction: 0.45,
  },
  geometry: { wheelbase: 2.48, trackFront: 1.512, trackRear: 1.512 },
  suspension: {
    front: { springRate: 38000, bumpDamping: 3300, reboundDamping: 5200, fastBumpThreshold: 0.35, fastBumpFactor: 0.4, restLength: 0.34, travel: 0.21, bumpStopRate: 160000, antiRollBar: 11000, camber: -1.5, camberGain: 9, toe: 0, caster: 7, rollCenterHeight: 0.12 },
    rear: { springRate: 34000, bumpDamping: 3000, reboundDamping: 4700, fastBumpThreshold: 0.35, fastBumpFactor: 0.4, restLength: 0.34, travel: 0.22, bumpStopRate: 160000, antiRollBar: 15000, camber: -1, camberGain: 7, toe: 0.1, rollCenterHeight: 0.15 },
    antiDive: 0.2, antiSquat: 0.2,
  },
  wheels: { front: { radius: 0.305, width: 0.205, inertia: 0.9 }, rear: { radius: 0.305, width: 0.205, inertia: 0.9 } },
  // the rear lets go just before the front, so a lift or a dab of handbrake turns it in and the throttle pulls it straight
  tires: { front: { ...TIRE_RALLY }, rear: { ...TIRE_RALLY, peakFrictionY: 1.06, peakSlipAngle: 9 } },
  engine: {
    // off-boost torque; full boost adds 75%: about 440 Nm at 4,000 rpm and 330 hp at 6,000
    torqueCurve: [[1000, 130], [2000, 175], [3000, 225], [4000, 252], [5000, 246], [6000, 226], [6800, 190], [7400, 150]],
    idleRPM: 1100, redlineRPM: 7000, limiterRPM: 7300, limiterCutTime: 0.05,
    inertia: 0.12, engineBrakingTorque: 55, throttleResponse: 16, cylinders: 4, turbo: { maxBoost: 0.75, spoolRate: 5 },
  },
  transmission: { gearRatios: [3.0, 2.15, 1.65, 1.33, 1.1, 0.93], reverseRatio: -3.0, finalDrive: 4.6, shiftTime: 0.09, clutchMaxTorque: 750, efficiency: 0.88, autoShiftUpRPM: 6700, autoShiftDownRPM: 3900 },
  drivetrain: {
    layout: 'AWD', centerSplitFront: 0.42,
    frontDiff: { type: 'lsd', preload: 40, powerLock: 0.25, coastLock: 0.1 },
    rearDiff: { type: 'lsd', preload: 90, powerLock: 0.5, coastLock: 0.3 },
    centerDiff: { type: 'lsd', preload: 80, powerLock: 0.4, coastLock: 0.2 },
  },
  brakes: { maxTorque: 4600, bias: 0.6, handbrakeTorque: 2800 },
  steering: { maxAngle: 45, ackermann: 0.6, steerSpeed: 5.0, speedSensitivity: 0.7, countersteerAssist: 0.4 },
  aero: { dragCoefficient: 0.42, frontalArea: 2.0, liftCoefFront: -0.05, liftCoefRear: -0.15, angularDrag: 0.32 },
  assists: { abs: false, tcs: false, stability: false },
}));

// Road tyres with a gravel-friendly compound: between the rally car's and a street tyre
const TIRE_SPORT = { ...TIRE_RALLY, peakFrictionX: 1.14, peakFrictionY: 1.08, peakSlipAngle: 7.5, surfaceGrip: { Gravel: 1.3, Dirt: 1.3, Grass: 1.5, Sand: 1.25, Snow: 1.2 } };

PRESETS.push(makeVehicle({
  id: 'halden',
  short: 'Halden', name: 'Halden CS', blurb: 'Late-80s rear-drive touring coupe. A high-revving four, a short wheelbase and a lively tail: steer it with the throttle.',
  description: 'Two-door touring coupe: 1,270 kg with driver, 2.3 sixteen-valve four, about 195 hp at 6,750 rpm, close-ratio 5-speed, limited-slip rear differential, box-flared arches. No assists.',
  figures: { drive: 'RWD', hp: 195, kg: 1270, sprint: 6.7, top: 235 },
  color: 0xc0120e, accent: 0xf0f0f0, style: 'rally', raceNumber: '3',
  model: { url: 'assets/models/halden.glb', prefix: 'Halden_', brakeMaterial: 'Halden_Taillight', env: 0.6, headlight: 0.18, glowIn: 0.03, noShadow: 'Metal|Detail|Headlight|Taillight|Glass' },
  view: { hood: [0.62, 0.86] },
  body: {
    mass: 1270, cgHeight: 0.48, weightDistFront: 0.52, groundClearance: 0.13,
    dimensions: { width: 1.68, height: 1.37, length: 4.345 },
    inertiaScale: { x: 0.85, y: 0.85, z: 0.85 }, bodyFriction: 0.45,
  },
  geometry: { wheelbase: 2.565, trackFront: 1.42, trackRear: 1.42 },
  suspension: {
    front: { springRate: 34000, bumpDamping: 3000, reboundDamping: 4700, fastBumpThreshold: 0.35, fastBumpFactor: 0.4, restLength: 0.32, travel: 0.18, bumpStopRate: 160000, antiRollBar: 12000, camber: -1.4, camberGain: 8, toe: 0, caster: 8, rollCenterHeight: 0.09 },
    rear: { springRate: 32000, bumpDamping: 2800, reboundDamping: 4400, fastBumpThreshold: 0.35, fastBumpFactor: 0.4, restLength: 0.32, travel: 0.19, bumpStopRate: 160000, antiRollBar: 10000, camber: -1.6, camberGain: 6, toe: 0.1, rollCenterHeight: 0.13 },
    antiDive: 0.15, antiSquat: 0.2,
  },
  wheels: { front: { radius: 0.303, width: 0.205, inertia: 0.85 }, rear: { radius: 0.303, width: 0.205, inertia: 0.85 } },
  tires: { front: { ...TIRE_SPORT }, rear: { ...TIRE_SPORT, peakFrictionY: 1.03 } },
  engine: {
    // a free-revving naturally aspirated four: 230 Nm at 4,750 rpm, 195 hp at 6,750
    torqueCurve: [[1000, 140], [2000, 172], [3000, 196], [4000, 218], [4750, 230], [5500, 226], [6250, 216], [6750, 205], [7400, 180]],
    idleRPM: 900, redlineRPM: 7250, limiterRPM: 7400, limiterCutTime: 0.05,
    inertia: 0.11, engineBrakingTorque: 45, throttleResponse: 18, cylinders: 4,
  },
  transmission: { gearRatios: [3.72, 2.40, 1.77, 1.26, 1.0], reverseRatio: -4.23, finalDrive: 3.25, shiftTime: 0.1, clutchMaxTorque: 480, efficiency: 0.9, autoShiftUpRPM: 7000, autoShiftDownRPM: 4300 },
  drivetrain: { layout: 'RWD', rearDiff: { type: 'lsd', preload: 50, powerLock: 0.35, coastLock: 0.2 } },
  brakes: { maxTorque: 3800, bias: 0.64, handbrakeTorque: 2500 },
  steering: { maxAngle: 45, ackermann: 0.6, steerSpeed: 5.0, speedSensitivity: 0.7, countersteerAssist: 0.4 },
  aero: { dragCoefficient: 0.33, frontalArea: 1.9, liftCoefFront: 0.02, liftCoefRear: -0.05, angularDrag: 0.32 },
  assists: { abs: false, tcs: false, stability: false },
}));

export const vehicleById =(id) => PRESETS.find((p) => p.id === id) ?? PRESETS[0];
const VEHICLE_KEY = 'dirtBuggy.vehicle';
/** the vehicle picked on the opening screen (the Rascal until you pick another) */
export function savedVehicle() { try { return vehicleById(localStorage.getItem(VEHICLE_KEY)); } catch { return PRESETS[0]; } }
export function saveVehicle(id) { try { localStorage.setItem(VEHICLE_KEY, id); } catch { /* ignore */ } }
