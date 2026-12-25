import type { DataOrigin } from '../../shared-types/src/index.ts';

export const PHYSICS_FIXED_DT_SECONDS = 1 / 60;
const GRAVITY_MS2 = 9.80665;

export type ReverserPosition = -1 | 0 | 1;

export interface LocomotiveSimSpec {
  classCode: 'WAP-7' | 'WAP-4' | 'WDP-4D';
  displayName: string;
  tractionType: 'ELECTRIC_AC' | 'DIESEL_ELECTRIC';
  locoMassTonnes: number;
  coachCount: number;
  coachMassTonnes: number;
  maxPowerKw: number;
  maxTractiveEffortKn: number;
  maxSpeedKmh: number;
  maxServiceBrakeDecelMs2: number;
  emergencyBrakeDecelMs2: number;
  liveryPrimary: string;
  liveryAccent: string;
  dataOrigin: DataOrigin;
  note: string;
}

/**
 * Representative simulation defaults for Indian Railways locomotives.
 * Explicitly tagged SIMULATION_DEFAULT — not claimed as official RDSO/IR telemetry.
 */
export const SIMULATION_LOCOMOTIVES: readonly LocomotiveSimSpec[] = [
  {
    classCode: 'WAP-7',
    displayName: 'WAP-7 Electric (Sim Default)',
    tractionType: 'ELECTRIC_AC',
    locoMassTonnes: 123,
    coachCount: 18,
    coachMassTonnes: 42,
    maxPowerKw: 4565,
    maxTractiveEffortKn: 322,
    maxSpeedKmh: 130,
    maxServiceBrakeDecelMs2: 0.72,
    emergencyBrakeDecelMs2: 1.15,
    liveryPrimary: '#f1f5f9',
    liveryAccent: '#dc2626',
    dataOrigin: 'SIMULATION_DEFAULT',
    note: 'Representative 3-phase AC electric passenger locomotive parameters for simulation.',
  },
  {
    classCode: 'WAP-4',
    displayName: 'WAP-4 Electric (Sim Default)',
    tractionType: 'ELECTRIC_AC',
    locoMassTonnes: 112.8,
    coachCount: 16,
    coachMassTonnes: 42,
    maxPowerKw: 3770,
    maxTractiveEffortKn: 300,
    maxSpeedKmh: 120,
    maxServiceBrakeDecelMs2: 0.68,
    emergencyBrakeDecelMs2: 1.1,
    liveryPrimary: '#b91c1c',
    liveryAccent: '#fef08a',
    dataOrigin: 'SIMULATION_DEFAULT',
    note: 'Representative DC-traction tap-changer electric locomotive parameters for simulation.',
  },
  {
    classCode: 'WDP-4D',
    displayName: 'WDP-4D Diesel-Electric (Sim Default)',
    tractionType: 'DIESEL_ELECTRIC',
    locoMassTonnes: 123,
    coachCount: 16,
    coachMassTonnes: 42,
    maxPowerKw: 3355,
    maxTractiveEffortKn: 270,
    maxSpeedKmh: 120,
    maxServiceBrakeDecelMs2: 0.68,
    emergencyBrakeDecelMs2: 1.1,
    liveryPrimary: '#1d4ed8',
    liveryAccent: '#f97316',
    dataOrigin: 'SIMULATION_DEFAULT',
    note: 'Representative dual-cab diesel-electric passenger locomotive parameters for simulation.',
  },
];

export interface TrainControls {
  throttleNotch: number; // 0..8
  reverser: ReverserPosition; // -1, 0, 1
  serviceBrake: number; // 0..1
  emergencyBrake: boolean;
  independentBrake?: number;
  sanding?: boolean;
  pantographUp?: boolean;
  doorsOpen?: boolean;
}

export interface TrainPhysicsState {
  distanceMeters: number;
  velocityMs: number;
  accelerationMs2: number;
  brakePipePressureBar: number;
  tractiveEffortKn: number;
  brakingForceKn: number;
}

export function createInitialPhysicsState(startDistanceMeters = 0): TrainPhysicsState {
  return {
    distanceMeters: startDistanceMeters,
    velocityMs: 0,
    accelerationMs2: 0,
    brakePipePressureBar: 5.0,
    tractiveEffortKn: 0,
    brakingForceKn: 0,
  };
}

export function canChangeReverser(velocityMs: number): boolean {
  return Math.abs(velocityMs) < 0.05;
}

/**
 * Advances longitudinal train physics by one fixed timestep `dtSeconds`.
 */
export function stepTrainPhysics(
  state: TrainPhysicsState,
  controls: TrainControls,
  spec: LocomotiveSimSpec,
  grade = 0,
  dtSeconds = PHYSICS_FIXED_DT_SECONDS
): TrainPhysicsState {
  const totalMassKg = (spec.locoMassTonnes + spec.coachCount * spec.coachMassTonnes) * 1000;
  const totalMassTonnes = totalMassKg / 1000;
  const speedAbs = Math.abs(state.velocityMs);

  // Target brake pipe pressure (5.0 bar released -> 3.2 bar full service -> 0.0 bar emergency)
  const targetBp = controls.emergencyBrake
    ? 0.0
    : 5.0 - Math.max(0, Math.min(1, controls.serviceBrake)) * 1.8;
  // Longer rakes take longer to propagate a pressure change.
  const bpRate = (controls.emergencyBrake ? 4.5 : 1.8) / (1 + spec.coachCount * 0.055);
  const brakePipePressureBar =
    state.brakePipePressureBar +
    Math.sign(targetBp - state.brakePipePressureBar) *
      Math.min(Math.abs(targetBp - state.brakePipePressureBar), bpRate * dtSeconds);

  // Tractive force (cut off if emergency brake is active or reverser is neutral)
  let tractiveForceN = 0;
  const throttleFraction =
    controls.emergencyBrake || controls.reverser === 0
      ? 0
      : Math.max(0, Math.min(8, controls.throttleNotch)) / 8;

  const independent = Math.max(0, Math.min(1, controls.independentBrake ?? 0));
  const powered = spec.tractionType !== 'ELECTRIC_AC' || controls.pantographUp !== false;
  if (powered && !controls.doorsOpen && !independent && throttleFraction > 0 && controls.serviceBrake === 0 && brakePipePressureBar >= 4.95) {
    const maxTeN = spec.maxTractiveEffortKn * 1000;
    const maxPowerW = spec.maxPowerKw * 1000;
    const powerLimitedN = speedAbs > 1.5 ? maxPowerW / speedAbs : maxTeN;
    const availableTeN = Math.min(maxTeN, powerLimitedN);
    // Representative dry-rail adhesion. Sand increases the starting grip limit.
    const adhesion = (controls.sanding ? 0.31 : 0.245) * spec.locoMassTonnes * 1000 * GRAVITY_MS2;
    const demand = Math.min(adhesion, availableTeN * throttleFraction);
    const previous = state.tractiveEffortKn * 1000;
    const ramp = maxTeN * dtSeconds / 1.5;
    tractiveForceN = (previous + Math.max(-ramp, Math.min(ramp, demand - previous))) * controls.reverser;
  }

  // Davis rolling + aerodynamic resistance (N)
  // Typical passenger consist: ~15 N/t + 0.15 N/(t*(m/s)) * v + 0.028 * A * v^2
  const resistanceMagN =
    totalMassTonnes * (14.5 + 0.18 * speedAbs) + 4.2 * speedAbs * speedAbs;
  const resistanceForceN =
    speedAbs > 0.02 ? -Math.sign(state.velocityMs) * resistanceMagN : 0;

  // Gradient force (N): positive grade (uphill) opposes forward motion
  const gradientForceN = -totalMassKg * GRAVITY_MS2 * grade;

  // Braking force (N)
  const brakeRatio = Math.min(1, Math.max(0, (5 - brakePipePressureBar) / 1.8));
  const brakeDecel = controls.emergencyBrake
    ? spec.emergencyBrakeDecelMs2
    : brakeRatio * spec.maxServiceBrakeDecelMs2;
  // Avoid double counting the locomotive cylinders during train braking.
  const extraLocoDecel = Math.max(0, independent * spec.emergencyBrakeDecelMs2 - brakeDecel);
  const brakeMagN = totalMassKg * brakeDecel + spec.locoMassTonnes * 1000 * extraLocoDecel;
  const brakingForceN =
    speedAbs > 0 ? -Math.sign(state.velocityMs) * brakeMagN :
      -Math.sign(gradientForceN) * Math.min(brakeMagN, Math.abs(gradientForceN));

  const netForceN = tractiveForceN + resistanceForceN + gradientForceN + brakingForceN;
  const accelMs2 = netForceN / totalMassKg;

  let nextVelocityMs = state.velocityMs + accelMs2 * dtSeconds;

  // Prevent brake/resistance overshoot reversing a stopped train
  if (
    state.velocityMs !== 0 &&
    Math.sign(nextVelocityMs) !== Math.sign(state.velocityMs) &&
    tractiveForceN === 0
  ) {
    nextVelocityMs = 0;
  }
  if (speedAbs < 0.03 && Math.abs(tractiveForceN) < resistanceMagN * 0.5 && brakeMagN > Math.abs(gradientForceN)) {
    nextVelocityMs = 0;
  }

  // Clamp to loco max speed
  const maxSpeedMs = spec.maxSpeedKmh / 3.6;
  if (Math.abs(nextVelocityMs) > maxSpeedMs) {
    nextVelocityMs = Math.sign(nextVelocityMs) * maxSpeedMs;
  }

  const nextDistance = Math.max(0, state.distanceMeters + nextVelocityMs * dtSeconds);

  return {
    distanceMeters: nextDistance,
    velocityMs: nextVelocityMs,
    accelerationMs2: accelMs2,
    brakePipePressureBar,
    tractiveEffortKn: Math.abs(tractiveForceN) / 1000,
    brakingForceKn: Math.abs(brakingForceN) / 1000,
  };
}
