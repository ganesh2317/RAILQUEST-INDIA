import type { VerificationStatus } from '../../shared-types/src/index.ts';

export const ALLOWED_VERIFICATION_STATUSES: readonly VerificationStatus[] = [
  'VERIFIED_OFFICIAL',
  'VERIFIED_OPEN_DATA',
  'INDEPENDENTLY_VERIFIED',
  'UNVERIFIED',
  'MISSING',
];

export interface CorridorFeatureProvenance {
  osmId: string;
  verificationStatus: VerificationStatus;
  sourceId: string;
  retrievalDate: string;
  license: string;
}

export interface SourceVerificationResult {
  valid: boolean;
  isAuthoritative: boolean;
  isLicensed: boolean;
  hasRetrievalDate: boolean;
  errors: string[];
}

export interface GeometryVerificationResult {
  valid: boolean;
  hasCoordinates: boolean;
  withinCorridorBounds: boolean;
  disconnectedSegmentCount: number;
  errors: string[];
}

/**
 * Validates source provenance metadata independently of geometry.
 * Never promotes a record's verificationStatus.
 */
export function validateSourceProvenance(
  props: Partial<CorridorFeatureProvenance>
): SourceVerificationResult {
  const errors: string[] = [];

  if (!props.sourceId || typeof props.sourceId !== 'string') {
    errors.push('Missing sourceId');
  }
  if (!props.license || typeof props.license !== 'string') {
    errors.push('Missing license');
  }
  if (!props.retrievalDate || Number.isNaN(Date.parse(props.retrievalDate))) {
    errors.push('Invalid or missing retrievalDate');
  }
  if (
    !props.verificationStatus ||
    !ALLOWED_VERIFICATION_STATUSES.includes(props.verificationStatus)
  ) {
    errors.push(`Invalid verificationStatus: ${String(props.verificationStatus)}`);
  }

  return {
    valid: errors.length === 0,
    isAuthoritative:
      props.verificationStatus === 'VERIFIED_OFFICIAL' ||
      props.verificationStatus === 'VERIFIED_OPEN_DATA' ||
      props.verificationStatus === 'INDEPENDENTLY_VERIFIED',
    isLicensed: Boolean(props.license && props.license.trim().length > 0),
    hasRetrievalDate: Boolean(
      props.retrievalDate && !Number.isNaN(Date.parse(props.retrievalDate))
    ),
    errors,
  };
}

const KARNATAKA_CORRIDOR_BOUNDS = {
  minLon: 74.8,
  maxLon: 78.0,
  minLat: 12.6,
  maxLat: 15.6,
};

function isCoordInCorridor(lon: number, lat: number): boolean {
  return (
    Number.isFinite(lon) &&
    Number.isFinite(lat) &&
    lon >= KARNATAKA_CORRIDOR_BOUNDS.minLon &&
    lon <= KARNATAKA_CORRIDOR_BOUNDS.maxLon &&
    lat >= KARNATAKA_CORRIDOR_BOUNDS.minLat &&
    lat <= KARNATAKA_CORRIDOR_BOUNDS.maxLat
  );
}

export interface TrackFeatureLike {
  geometry: { type: 'LineString'; coordinates: [number, number][] };
  properties: CorridorFeatureProvenance & {
    topologyConnected?: boolean;
    sectionId?: string;
  };
}

export interface StationFeatureLike {
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: CorridorFeatureProvenance & {
    stationCode: string | null;
    stationName: string;
    isJunction: boolean;
  };
}

/**
 * Validates railway track geometry independently of source verification.
 */
export function validateTrackCollection(
  features: readonly TrackFeatureLike[]
): GeometryVerificationResult {
  const errors: string[] = [];
  let withinCorridorBounds = true;
  let disconnectedSegmentCount = 0;

  if (features.length === 0) {
    errors.push('Track feature collection is empty');
  }

  for (const f of features) {
    const coords = f.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) {
      errors.push(`Track ${f.properties?.osmId ?? 'unknown'} has fewer than 2 coordinates`);
      continue;
    }
    for (const [lon, lat] of coords) {
      if (!isCoordInCorridor(lon, lat)) {
        withinCorridorBounds = false;
        errors.push(`Track ${f.properties?.osmId ?? 'unknown'} coordinate out of bounds: [${lon}, ${lat}]`);
        break;
      }
    }
    if (f.properties?.topologyConnected === false) {
      disconnectedSegmentCount++;
    }
  }

  return {
    valid: errors.length === 0,
    hasCoordinates: features.length > 0,
    withinCorridorBounds,
    disconnectedSegmentCount,
    errors,
  };
}

/**
 * Validates station point geometry independently of source verification.
 */
export function validateStationCollection(
  features: readonly StationFeatureLike[]
): GeometryVerificationResult {
  const errors: string[] = [];
  let withinCorridorBounds = true;

  if (features.length === 0) {
    errors.push('Station feature collection is empty');
  }

  for (const f of features) {
    const coords = f.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length !== 2) {
      errors.push(`Station ${f.properties?.osmId ?? 'unknown'} missing Point coordinates`);
      continue;
    }
    if (!isCoordInCorridor(coords[0], coords[1])) {
      withinCorridorBounds = false;
      errors.push(`Station ${f.properties?.stationName ?? 'unknown'} out of corridor bounds`);
    }
  }

  return {
    valid: errors.length === 0,
    hasCoordinates: features.length > 0,
    withinCorridorBounds,
    disconnectedSegmentCount: 0,
    errors,
  };
}
