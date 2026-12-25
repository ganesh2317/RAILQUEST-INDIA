import { describe, it, expect } from 'vitest';
import {
  SIMULATED_CORRIDOR_SERVICES,
  SimulatedTrafficEngine,
} from '../index.ts';

describe('@railquest/timetable-engine', () => {
  it('labels all simulated services as SIMULATION_DEFAULT and UNVERIFIED', () => {
    for (const svc of SIMULATED_CORRIDOR_SERVICES) {
      expect(svc.dataOrigin).toBe('SIMULATION_DEFAULT');
      expect(svc.verificationStatus).toBe('UNVERIFIED');
    }
  });

  it('updates multiple AI trains, respects block signals, and prevents same-track collisions', () => {
    const engine = new SimulatedTrafficEngine(
      30_000,
      [
        { stationName: 'Station A', distanceMeters: 0 },
        { stationName: 'Station B', distanceMeters: 10_000 },
        { stationName: 'Station C', distanceMeters: 25_000 },
      ],
      2000
    );
    engine.spawnDefaultCorridorTraffic(1000);
    expect(engine.aiTrains.length).toBeGreaterThanOrEqual(3);

    for (let i = 0; i < 120; i++) {
      engine.step(0.5, 1000, 0);
    }

    const opp = engine.aiTrains.find((t) => t.id === 'AI-OPP-1')!;
    expect(opp.distanceMeters).toBeLessThan(3600);
    expect(engine.checkCollisionRisk(1000, 0, 150)).toBeNull();
  });
});

it('brakes for a station, dwells, departs and stops at the route end without wrapping', () => {
  const engine = new SimulatedTrafficEngine(12000, [{ stationName: 'Call', distanceMeters: 650 }]);
  engine.spawnDefaultCorridorTraffic(760);
  const train = engine.aiTrains[0]!;
  let stopped = false;
  for (let step = 0; step < 2400; step++) {
    const before = train.distanceMeters;
    engine.step(0.1, 760);
    expect(train.distanceMeters).toBeLessThanOrEqual(before);
    if (train.dwellRemainingSec > 0) {
      stopped = true;
      expect(Math.abs(train.distanceMeters - 650)).toBeLessThan(1);
      expect(train.velocityMs).toBe(0);
    }
  }
  expect(stopped).toBe(true);
  expect(train.distanceMeters).toBeGreaterThan(0);
  expect(train.distanceMeters).toBeLessThan(15);
  expect(train.velocityMs).toBe(0);
});
