import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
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
});
