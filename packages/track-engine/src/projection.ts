import { BROAD_GAUGE_METERS } from './constants.ts';

export { BROAD_GAUGE_METERS };

const EARTH_RADIUS_M = 6378137;
const DEG_TO_RAD = Math.PI / 180;

export interface LocalOrigin {
  lat: number;
  lon: number;
}

export interface MetricPoint3D {
  x: number; // East (+X) in meters
  y: number; // Elevation (+Y) in meters
  z: number; // South (+Z) / North (-Z) in meters for Three.js right-handed Y-up
}

/**
 * Projects WGS84 (lon, lat, elev) into a local tangent-plane metric coordinate
 * system suitable for Three.js (Y-up, -Z North, +X East).
 */
export function wgs84ToLocalMetric(
  lon: number,
  lat: number,
  origin: LocalOrigin,
  elevationMeters = 0
): MetricPoint3D {
  const lat0Rad = origin.lat * DEG_TO_RAD;
  const dLon = (lon - origin.lon) * DEG_TO_RAD;
  const dLat = (lat - origin.lat) * DEG_TO_RAD;

  const x = EARTH_RADIUS_M * dLon * Math.cos(lat0Rad);
  const north = EARTH_RADIUS_M * dLat;
  return {
    x,
    y: elevationMeters,
    z: -north,
  };
}
