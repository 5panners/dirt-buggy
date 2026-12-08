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
  name: 'Rascal XR Buggy',
  description: 'Rear-engined, rear-drive off-road buggy: 500 kg with driver, ~185 hp, 5-speed, long-travel coil-overs and knobbly tyres. Soaks up ruts, whoops and jumps, and slides happily on dirt, gravel and sand. No assists.',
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
  steering: { maxAngle: 75, ackermann: 0.7, steerSpeed: 5.0, speedSensitivity: 0.85, countersteerAssist: 0.45 },
  aero: { dragCoefficient: 0.75, frontalArea: 1.7, liftCoefFront: 0, liftCoefRear: 0, angularDrag: 0.35 },
  assists: { abs: false, tcs: false, stability: false },
}));
