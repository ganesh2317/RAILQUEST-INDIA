import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  attachBengaluruPassingLine,
  journeyRoute,
  buildConnectedRouteFromWaypoints,
  sampleRouteAtDistance,
} from '../index.ts';
import type { StationFeatureLike, TrackFeatureLike } from '../../../railway-core/src/index.ts';

const CORRIDOR_DIR = path.resolve(process.cwd(), '../../data/corridor');

describe('@railquest/track-engine', () => {
  const tracks = JSON.parse(
    fs.readFileSync(path.join(CORRIDOR_DIR, 'tracks.geojson'), 'utf8')
  ) as { features: TrackFeatureLike[] };
  const stations = JSON.parse(
    fs.readFileSync(path.join(CORRIDOR_DIR, 'stations.geojson'), 'utf8')
  ) as { features: StationFeatureLike[] };

  const byCode = (code: string): [number, number] => {
    const st = stations.features.find((s) => s.properties.stationCode === code);
    if (!st) throw new Error(`Missing station ${code}`);
    return st.geometry.coordinates;
  };

  it('builds a continuous connected route from SBC to UBL along real OSM track geometry', () => {
    const route = buildConnectedRouteFromWaypoints(
      'SBC_UBL_MAIN',
      'KSR Bengaluru – SSS Hubballi Main Line',
      tracks.features,
      stations.features,
      [byCode('SBC'), byCode('YPR'), byCode('ASK'), byCode('UBL')]
    );

    // SWR official distance is 469.000 km; OSM connected route should be ~460-480 km
    expect(route.totalLengthMeters).toBeGreaterThan(440_000);
    expect(route.totalLengthMeters).toBeLessThan(490_000);
    expect(route.stations.length).toBeGreaterThan(30);

    const mid = sampleRouteAtDistance(route, 50_000, 2.5);
    expect(Number.isFinite(mid.position.x)).toBe(true);
    expect(Number.isFinite(mid.position.z)).toBe(true);
    expect(Math.hypot(mid.tangent.x, mid.tangent.y, mid.tangent.z)).toBeCloseTo(1, 4);
  });

  it('runs the outbound and return services on connected track with a separate passing line', () => {
    const route = buildConnectedRouteFromWaypoints('SBC_UBL_MAIN', 'Bengaluru to Hubballi',
      tracks.features, stations.features, [[77.568046, 12.9783992], byCode('YPR'), byCode('ASK'), byCode('UBL')]);
    attachBengaluruPassingLine(route, tracks.features);
    expect(route.passingLine).toBeDefined();
    for (let d = 550; d < 1500; d += 2) {
      const a = sampleRouteAtDistance(route, d).position;
      const b = sampleRouteAtDistance(route, d, 4.8).position;
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(3.3);
    }
    for (const distance of route.cumulativeDistances) {
      const a = sampleRouteAtDistance(route, distance - 1).tangent;
      const b = sampleRouteAtDistance(route, distance + 1).tangent;
      expect(a.x * b.x + a.z * b.z).toBeGreaterThan(0);
    }
    const back = journeyRoute(route, -1, 'SBC');
    expect(back.stations[0]?.stationCode).toBe('UBL');
    expect(back.points[0]).toEqual(route.points.at(-1));
    const short = journeyRoute(route, 1, 'ASK');
    expect(short.stations.at(-1)?.stationCode).toBe('ASK');
    expect(short.totalLengthMeters).toBeLessThan(route.totalLengthMeters);
  });
});
