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
