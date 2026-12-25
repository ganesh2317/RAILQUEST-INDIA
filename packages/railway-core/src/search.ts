import type { StationFeatureLike } from './provenance.ts';

/**
 * Searches verified corridor stations by station code or station name.
 * Exact station-code matches are ranked first.
 */
export function searchStations(
  stations: readonly StationFeatureLike[],
  query: string
): StationFeatureLike[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...stations];

  const exactCode: StationFeatureLike[] = [];
  const partialMatches: StationFeatureLike[] = [];

  for (const st of stations) {
    const code = (st.properties.stationCode ?? '').toLowerCase();
    const name = st.properties.stationName.toLowerCase();

    if (code && code === q) {
      exactCode.push(st);
    } else if (code.includes(q) || name.includes(q)) {
      partialMatches.push(st);
    }
  }

  return [...exactCode, ...partialMatches];
}
