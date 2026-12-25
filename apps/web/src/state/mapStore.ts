import { createStore } from 'zustand/vanilla';
import type { StationFeatureLike, TrackFeatureLike } from '@railquest/railway-core';

export interface CorridorProvenance {
  schemaVersion: string;
  corridor: string;
  retrievalDate: string;
  sourceVerification: {
    officialTopologySource: {
      sourceId: string;
      documentRef: string;
      verificationStatus: string;
    };
    geometrySource: {
      sourceId: string;
      license: string;
      verificationStatus: string;
      retrievalDate: string;
    };
  };
  geometryVerification: {
    totalConnectedTrackWays: number;
    filteredDisconnectedWays: number;
    totalStations: number;
    totalJunctions: number;
    note: string;
  };
}

export interface MapState {
  loading: boolean;
  error: string | null;
  tracks: TrackFeatureLike[];
  stations: StationFeatureLike[];
  junctions: StationFeatureLike[];
  provenance: CorridorProvenance | null;
  stationQuery: string;
  trainQuery: string;
  selectedStation: StationFeatureLike | null;
  showBranches: boolean;
  showProvenanceDrawer: boolean;
  setCorridorData: (data: {
    tracks: TrackFeatureLike[];
    stations: StationFeatureLike[];
    junctions: StationFeatureLike[];
    provenance: CorridorProvenance;
  }) => void;
  setError: (err: string) => void;
  setStationQuery: (q: string) => void;
  setTrainQuery: (q: string) => void;
  setSelectedStation: (st: StationFeatureLike | null) => void;
  setShowBranches: (show: boolean) => void;
  setShowProvenanceDrawer: (show: boolean) => void;
}

export const mapStore = createStore<MapState>((set) => ({
  loading: true,
  error: null,
  tracks: [],
  stations: [],
  junctions: [],
  provenance: null,
  stationQuery: '',
  trainQuery: '',
  selectedStation: null,
  showBranches: true,
  showProvenanceDrawer: false,
  setCorridorData: ({ tracks, stations, junctions, provenance }) =>
    set({ loading: false, error: null, tracks, stations, junctions, provenance }),
  setError: (error) => set({ loading: false, error }),
  setStationQuery: (stationQuery) => set({ stationQuery }),
  setTrainQuery: (trainQuery) => set({ trainQuery }),
  setSelectedStation: (selectedStation) => set({ selectedStation }),
  setShowBranches: (showBranches) => set({ showBranches }),
  setShowProvenanceDrawer: (showProvenanceDrawer) => set({ showProvenanceDrawer }),
}));
