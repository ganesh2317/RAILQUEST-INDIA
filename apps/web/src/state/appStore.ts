import type { CoachType } from '../sim/rollingStock.ts';
import { createStore } from 'zustand/vanilla';
import type { StationFeatureLike, TrackFeatureLike } from '@railquest/railway-core';
import type { CorridorRoute } from '@railquest/track-engine';
import {
  SIMULATION_LOCOMOTIVES,
  type LocomotiveSimSpec,
} from '@railquest/train-physics';
import {
  SIMULATED_CORRIDOR_SERVICES,
  type ServiceCategory,
  type SimulatedTrainService,
} from '@railquest/timetable-engine';
import type { GraphicsQuality } from '../sim/SimulatorScene.ts';
import type { CorridorProvenance } from './mapStore.ts';

export type GameScreen =
  | 'MENU'
  | 'MAP'
  | 'TRAINS'
  | 'PREVIEW'
  | 'SIMULATOR'
  | 'SETTINGS'
  | 'ABOUT';

export interface AppState {
  screen: GameScreen;
  corridorLoaded: boolean;
  loadError: string | null;
  tracks: TrackFeatureLike[];
  stations: StationFeatureLike[];
  junctions: StationFeatureLike[];
  provenance: CorridorProvenance | null;
  route: CorridorRoute | null;

  coachType: CoachType;
  setCoachType: (type: CoachType) => void;
  selectedCategory: ServiceCategory | 'ALL';
  selectedService: SimulatedTrainService;
  selectedLoco: LocomotiveSimSpec;
  startDistanceMeters: number;
  graphicsQuality: GraphicsQuality;
  audioMuted: boolean;

  setScreen: (screen: GameScreen) => void;
  setCorridorPayload: (payload: {
    tracks: TrackFeatureLike[];
    stations: StationFeatureLike[];
    junctions: StationFeatureLike[];
    provenance: CorridorProvenance;
    route: CorridorRoute;
  }) => void;
  setLoadError: (err: string) => void;
  setCategory: (cat: ServiceCategory | 'ALL') => void;
  setSelectedService: (svc: SimulatedTrainService) => void;
  setSelectedLoco: (loco: LocomotiveSimSpec) => void;
  setStartDistanceMeters: (d: number) => void;
  setGraphicsQuality: (q: GraphicsQuality) => void;
  setAudioMuted: (m: boolean) => void;
}

export const appStore = createStore<AppState>((set) => ({
  screen: 'MENU',
  corridorLoaded: false,
  loadError: null,
  tracks: [],
  stations: [],
  junctions: [],
  provenance: null,
  route: null,

  coachType: 'LHB',
  setCoachType: coachType => set({coachType}),
  selectedCategory: 'ALL',
  selectedService: SIMULATED_CORRIDOR_SERVICES[0]!,
  selectedLoco: SIMULATION_LOCOMOTIVES[0]!,
  startDistanceMeters: 0,
  graphicsQuality: window.matchMedia('(pointer: coarse)').matches ? 'LOW' : 'MEDIUM',
  audioMuted: false,

  setScreen: (screen) => set({ screen }),
  setCorridorPayload: (payload) =>
    set({
      corridorLoaded: true,
      loadError: null,
      ...payload,
    }),
  setLoadError: (loadError) => set({ loadError }),
  setCategory: (selectedCategory) => set({ selectedCategory }),
  setSelectedService: (selectedService) => set({ selectedService }),
  setSelectedLoco: (selectedLoco) => set({ selectedLoco }),
  setStartDistanceMeters: (startDistanceMeters) => set({ startDistanceMeters }),
  setGraphicsQuality: (graphicsQuality) => set({ graphicsQuality }),
  setAudioMuted: (audioMuted) => set({ audioMuted }),
}));
