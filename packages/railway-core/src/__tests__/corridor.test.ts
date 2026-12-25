import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  validateSourceProvenance,
  validateTrackCollection,
  validateStationCollection,
  searchStations,
  type TrackFeatureLike,
  type StationFeatureLike,
} from '../index.ts';

const CORRIDOR_DIR = path.resolve(process.cwd(), '../../data/corridor');

describe('Corridor Data Validation (Phase 1)', () => {
  const tracks = JSON.parse(
    fs.readFileSync(path.join(CORRIDOR_DIR, 'tracks.geojson'), 'utf8')
  ) as { type: string; features: TrackFeatureLike[] };
  const stations = JSON.parse(
    fs.readFileSync(path.join(CORRIDOR_DIR, 'stations.geojson'), 'utf8')
  ) as { type: string; features: StationFeatureLike[] };

  it('validates track geometry independently of source verification', () => {
    const geom = validateTrackCollection(tracks.features);
    expect(geom.valid).toBe(true);
    expect(geom.withinCorridorBounds).toBe(true);
    expect(geom.disconnectedSegmentCount).toBe(0);
    expect(tracks.features.length).toBeGreaterThan(500);
  });

  it('validates station geometry and key corridor junctions', () => {
    const geom = validateStationCollection(stations.features);
    expect(geom.valid).toBe(true);
    expect(geom.withinCorridorBounds).toBe(true);

    const codes = new Set(
      stations.features.map((s) => s.properties.stationCode).filter(Boolean)
    );
    expect(codes.has('SBC')).toBe(true);
    expect(codes.has('YPR')).toBe(true);
    expect(codes.has('ASK')).toBe(true);
    expect(codes.has('UBL')).toBe(true);
  });

  it('validates source provenance on every track and station without promoting status', () => {
    for (const f of tracks.features) {
      const prov = validateSourceProvenance(f.properties);
      expect(prov.valid).toBe(true);
      expect(prov.isLicensed).toBe(true);
      expect(f.properties.verificationStatus).toBe('VERIFIED_OPEN_DATA');
    }
    for (const s of stations.features) {
      const prov = validateSourceProvenance(s.properties);
      expect(prov.valid).toBe(true);
      expect(s.properties.verificationStatus).toBe('VERIFIED_OPEN_DATA');
    }
  });

  it('rejects missing provenance metadata', () => {
    const bad = validateSourceProvenance({
      osmId: 'node/1',
      verificationStatus: 'UNVERIFIED',
    });
    expect(bad.valid).toBe(false);
    expect(bad.isAuthoritative).toBe(false);
    expect(bad.errors.length).toBeGreaterThan(0);
  });

  it('searches stations by code and name, ranking exact code matches first', () => {
    const byCode = searchStations(stations.features, 'UBL');
    expect(byCode.length).toBeGreaterThan(0);
    expect(byCode[0]?.properties.stationCode).toBe('UBL');

    const byName = searchStations(stations.features, 'Davanagere');
    expect(byName.length).toBeGreaterThan(0);
    expect(byName.some((s) => s.properties.stationName.toLowerCase().includes('davanagere'))).toBe(
      true
    );
  });
});
