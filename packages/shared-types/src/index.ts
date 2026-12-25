/**
 * Verification statuses mandated by the Absolute Data Accuracy Rule.
 * UNVERIFIED or MISSING records must never be presented as verified fact.
 */
export type VerificationStatus =
  | 'VERIFIED_OFFICIAL'
  | 'VERIFIED_OPEN_DATA'
  | 'INDEPENDENTLY_VERIFIED'
  | 'UNVERIFIED'
  | 'MISSING';

/**
 * Provenance metadata required on every real-world railway data record.
 */
export interface ProvenanceMetadata {
  sourceName: string;
  sourceRef: string;
  publicationDate: string | null;
  effectiveDate: string | null;
  retrievalDate: string | null;
  verificationStatus: VerificationStatus;
  licenseOrPermission: string;
  notes?: string;
}

/**
 * Distinguishes verified real-world data from simulation-only defaults.
 */
export type DataOrigin = 'VERIFIED_REAL_WORLD' | 'SIMULATION_DEFAULT';

export interface GeoCoordinate {
  lat: number;
  lon: number;
  elevationMeters?: number;
}
