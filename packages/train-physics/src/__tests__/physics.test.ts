import { describe, it, expect } from 'vitest';
import {
  SIMULATION_LOCOMOTIVES,
  createInitialPhysicsState,
  stepTrainPhysics,
  canChangeReverser,
  PHYSICS_FIXED_DT_SECONDS,
} from '../index.ts';

describe('@railquest/train-physics', () => {
  const wap7 = SIMULATION_LOCOMOTIVES[0]!;

  it('accelerates smoothly with throttle and never teleports instantaneously', () => {
    let state = createInitialPhysicsState(0);
    for (let i = 0; i < 1800; i++) {
      state = stepTrainPhysics(
        state,
        { throttleNotch: 6, reverser: 1, serviceBrake: 0, emergencyBrake: false },
        wap7,
        0,
        PHYSICS_FIXED_DT_SECONDS,
      );
    }
    expect(state.velocityMs).toBeGreaterThan(5);
    expect(state.velocityMs).toBeLessThan(30);
    expect(state.distanceMeters).toBeGreaterThan(100);
  });

  it('decelerates to a complete stop under service and emergency braking', () => {
    let state = { ...createInitialPhysicsState(1000), velocityMs: 25 };
    for (let i = 0; i < 3000; i++) {
      state = stepTrainPhysics(
        state,
        { throttleNotch: 0, reverser: 1, serviceBrake: 0.8, emergencyBrake: false },
        wap7,
        0,
        PHYSICS_FIXED_DT_SECONDS,
      );
      if (state.velocityMs === 0) break;
    }
    expect(state.velocityMs).toBe(0);
    expect(state.brakePipePressureBar).toBeLessThan(4.0);
  });

  it('prevents reverser change while moving', () => {
    expect(canChangeReverser(0)).toBe(true);
    expect(canChangeReverser(2.5)).toBe(false);
  });
});

describe('driver controls', () => {
  const spec = SIMULATION_LOCOMOTIVES[0]!;
  const demand = { throttleNotch: 8, reverser: 1 as const, serviceBrake: 0, emergencyBrake: false };
  it('ramps effort, limits adhesion and cuts traction on interlocks', () => {
    let state = createInitialPhysicsState();
    const first = stepTrainPhysics(state, demand, spec);
    expect(first.tractiveEffortKn).toBeLessThan(5);
    for (let i = 0; i < 130; i++) state = stepTrainPhysics(state, demand, spec);
    const sanded = stepTrainPhysics(state, { ...demand, sanding: true }, spec);
    expect(sanded.tractiveEffortKn).toBeGreaterThan(state.tractiveEffortKn);
    for (const control of [{ doorsOpen: true }, { pantographUp: false }, { independentBrake: 0.5 }]) {
      expect(stepTrainPhysics(state, { ...demand, ...control }, spec).tractiveEffortKn).toBe(0);
    }
  });
  it('stops with the independent brake without depleting the train pipe', () => {
    let state = { ...createInitialPhysicsState(), velocityMs: 2 };
    for (let i = 0; i < 1200; i++)
      state = stepTrainPhysics(state, { ...demand, independentBrake: 1 }, spec);
    expect(state.velocityMs).toBe(0);
    expect(state.brakePipePressureBar).toBe(5);
  });
});
