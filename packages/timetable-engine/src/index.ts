import type { DataOrigin, VerificationStatus } from '../../shared-types/src/index.ts';

export const TIMETABLE_ENGINE_VERSION = '0.2.0';

export type SignalAspect = 'GREEN' | 'DOUBLE_YELLOW' | 'YELLOW' | 'RED';

export type ServiceCategory =
  | 'BLR_ORIGINATING'
  | 'UBL_ORIGINATING'
  | 'BLR_UBL_END_TO_END'
  | 'CORRIDOR_PASSING';

export interface SimulatedTrainService {
  id: string;
  serviceCode: string;
  serviceName: string;
  category: ServiceCategory;
  originCode: string;
  originName: string;
  destinationCode: string;
  destinationName: string;
  defaultLocoClass: 'WAP-7' | 'WAP-4' | 'WDP-4D';
  direction: 1 | -1; // 1 = SBC -> UBL, -1 = UBL -> SBC
  operatingDaysLabel: string;
  departureMinutes?: number;
  arrivalMinutes?: number;
  summaryStops: string[];
  dataOrigin: DataOrigin;
  verificationStatus: VerificationStatus;
  disclaimer: string;
}

/**
 * Clearly labelled simulated services for gameplay until official SWR PTT-22
 * timetable ingestion is completed. Never presented as real Indian Railways schedules.
 */
export const SIMULATED_CORRIDOR_SERVICES: readonly SimulatedTrainService[] = [
  {
    id: 'SIM_SBC_UBL_IC',
    serviceCode: 'SIM-EXP-01',
    serviceName: 'Bengaluru – Hubballi Intercity (Simulated)',
    category: 'BLR_UBL_END_TO_END',
    originCode: 'SBC',
    originName: 'KSR Bengaluru',
    destinationCode: 'UBL',
    destinationName: 'S.S.S. Hubballi Junction',
    defaultLocoClass: 'WAP-7',
    direction: 1,
    operatingDaysLabel: 'Simulated Daily',
    summaryStops: ['SBC', 'YPR', 'TK', 'ASK', 'RRB', 'JRU', 'DVG', 'HRR', 'RNR', 'HVR', 'UBL'],
    dataOrigin: 'SIMULATION_DEFAULT',
    verificationStatus: 'UNVERIFIED',
    disclaimer: 'Simulated service & schedule; route follows verified OSM/SWR corridor topology.',
  },
  {
    id: 'SIM_UBL_SBC_EXP',
    serviceCode: 'SIM-EXP-02',
    serviceName: 'Hubballi – Bengaluru Express (Simulated)',
    category: 'UBL_ORIGINATING',
    originCode: 'UBL',
    originName: 'S.S.S. Hubballi Junction',
    destinationCode: 'SBC',
    destinationName: 'KSR Bengaluru',
    defaultLocoClass: 'WAP-4',
    direction: -1,
    operatingDaysLabel: 'Simulated Daily',
    summaryStops: ['UBL', 'HVR', 'RNR', 'HRR', 'DVG', 'JRU', 'RRB', 'ASK', 'TK', 'YPR', 'SBC'],
    dataOrigin: 'SIMULATION_DEFAULT',
    verificationStatus: 'UNVERIFIED',
    disclaimer: 'Simulated service & schedule; route follows verified OSM/SWR corridor topology.',
  },
  {
    id: 'SIM_SBC_TK_PASS',
    serviceCode: 'SIM-PASS-03',
    serviceName: 'Bengaluru – Tumakuru – Arsikere Passenger (Simulated)',
    category: 'BLR_ORIGINATING',
    originCode: 'SBC',
    originName: 'KSR Bengaluru',
    destinationCode: 'ASK',
    destinationName: 'Arsikere Junction',
    defaultLocoClass: 'WDP-4D',
    direction: 1,
    operatingDaysLabel: 'Simulated Daily',
    summaryStops: ['SBC', 'YPR', 'BAW', 'DBL', 'TK', 'GBB', 'TTR', 'ASK'],
    dataOrigin: 'SIMULATION_DEFAULT',
    verificationStatus: 'UNVERIFIED',
    disclaimer: 'Simulated service & schedule; route follows verified OSM/SWR corridor topology.',
  },
  {
    id: 'SIM_PASSING_CORRIDOR',
    serviceCode: 'SIM-CORR-04',
    serviceName: 'Corridor Through Express (Simulated Passing Service)',
    category: 'CORRIDOR_PASSING',
    originCode: 'SBC',
    originName: 'KSR Bengaluru (Corridor Entry)',
    destinationCode: 'UBL',
    destinationName: 'S.S.S. Hubballi Junction (Corridor Exit)',
    defaultLocoClass: 'WAP-7',
    direction: 1,
    operatingDaysLabel: 'Simulated Daily',
    summaryStops: ['SBC', 'YPR', 'TK', 'ASK', 'DVG', 'HVR', 'UBL'],
    dataOrigin: 'SIMULATION_DEFAULT',
    verificationStatus: 'UNVERIFIED',
    disclaimer: 'Simulated corridor-passing service; no real train number claimed.',
  },
];

export interface AITrainUnit {
  id: string;
  label: string;
  locoClass: 'WAP-7' | 'WAP-4' | 'WDP-4D';
  distanceMeters: number;
  velocityMs: number;
  direction: 1 | -1;
  trackOffsetMeters: number; // 0 = main track, +4.8 = parallel passing track
  targetCruiseMs: number;
  dwellRemainingSec: number;
  dispatchAfterSec?: number;
  lastStationIndexStopped: number;
  trainLengthMeters: number;
}

export interface SignalPost {
  id: string;
  blockIndex: number;
  distanceMeters: number;
  direction: 1 | -1;
  aspect: SignalAspect;
  dataOrigin: 'SIMULATION_DEFAULT';
}

export interface TrafficStationStop {
  stationName: string;
  distanceMeters: number;
}

export class SimulatedTrafficEngine {
  readonly routeLengthMeters: number;
  readonly blockLengthMeters: number;
  readonly blockCount: number;
  readonly stations: readonly TrafficStationStop[];
  aiTrains: AITrainUnit[];
  signals: SignalPost[];
  private elapsedSec = 0;

  constructor(
    routeLengthMeters: number,
    stations: readonly TrafficStationStop[],
    blockLengthMeters = 2000
  ) {
    this.routeLengthMeters = Math.max(2000, routeLengthMeters);
    this.blockLengthMeters = blockLengthMeters;
    this.blockCount = Math.max(1, Math.ceil(this.routeLengthMeters / blockLengthMeters));
    this.stations = stations;
    this.aiTrains = [];
    this.signals = [];
    this.initSignals();
  }

  private initSignals(): void {
    this.signals = [];
    for (let i = 0; i < this.blockCount; i++) {
      this.signals.push({
        id: `SIM-SIG-UP-${i}`,
        blockIndex: i,
        distanceMeters: i * this.blockLengthMeters,
        direction: 1,
        aspect: 'GREEN',
        dataOrigin: 'SIMULATION_DEFAULT',
      });
    }
  }

  spawnDefaultCorridorTraffic(playerStartMeters: number): void {
    this.elapsedSec = 0;
    const safeDist = (d: number) => Math.max(500, Math.min(this.routeLengthMeters - 500, d));
    this.aiTrains = ([
      // Opposing train on parallel track (+4.8m) approaching player so player experiences a live pass!
      {
        id: 'AI-OPP-1',
        label: 'SIM-EXP-02 (Opposing)',
        locoClass: 'WAP-4',
        distanceMeters: safeDist(playerStartMeters + 315),
        velocityMs: -16,
        direction: -1,
        trackOffsetMeters: 4.8,
        targetCruiseMs: 24,
        dwellRemainingSec: 0,
        lastStationIndexStopped: -1,
        trainLengthMeters: 261,
      },
      // Same-direction lead train ahead on main track (0m) respecting block signals
      {
        id: 'AI-LEAD-2',
        label: 'SIM-PASS-03 (Ahead)',
        locoClass: 'WDP-4D',
        distanceMeters: safeDist(playerStartMeters + 4500),
        velocityMs: 18,
        direction: 1,
        trackOffsetMeters: 0,
        targetCruiseMs: 22,
        dwellRemainingSec: 0,
        lastStationIndexStopped: -1,
        trainLengthMeters: 237,
      },
      // Second opposing express further up the corridor
      {
        id: 'AI-OPP-3',
        label: 'SIM-CORR-04 (Opposing)',
        locoClass: 'WAP-7',
        distanceMeters: safeDist(playerStartMeters + 12000),
        velocityMs: 0,
        dispatchAfterSec: 90,
        direction: -1,
        trackOffsetMeters: 4.8,
        targetCruiseMs: 26,
        dwellRemainingSec: 0,
        lastStationIndexStopped: -1,
        trainLengthMeters: 285,
      },
    ] as AITrainUnit[]).filter((train, index, trains) =>
      train.distanceMeters > playerStartMeters + 300 &&
      !trains.slice(0, index).some(other => other.trackOffsetMeters === train.trackOffsetMeters &&
        Math.abs(other.distanceMeters - train.distanceMeters) < 500)
    );
  }

  blockIndexAt(distanceMeters: number): number {
    return Math.max(
      0,
      Math.min(this.blockCount - 1, Math.floor(distanceMeters / this.blockLengthMeters))
    );
  }

  /**
   * Computes occupied blocks on a given trackOffsetMeters (0 = main, 4.8 = parallel).
   */
  getOccupiedBlocks(
    playerDistanceMeters: number,
    playerTrackOffsetMeters: number,
    targetTrackOffsetMeters: number
  ): Set<number> {
    const occupied = new Set<number>();
    if (Math.abs(playerTrackOffsetMeters - targetTrackOffsetMeters) < 1.5) {
      occupied.add(this.blockIndexAt(playerDistanceMeters));
    }
    for (const ai of this.aiTrains) {
      if (Math.abs(ai.trackOffsetMeters - targetTrackOffsetMeters) < 1.5) {
        const head = this.blockIndexAt(ai.distanceMeters);
        const tail = this.blockIndexAt(ai.distanceMeters - ai.direction * ai.trainLengthMeters);
        for (let block = Math.min(head, tail); block <= Math.max(head, tail); block++) occupied.add(block);
      }
    }
    return occupied;
  }

  getSignalAspectForBlock(
    blockIndex: number,
    occupiedBlocks: Set<number>,
    direction: 1 | -1
  ): SignalAspect {
    const b1 = blockIndex + direction;
    const b2 = blockIndex + 2 * direction;
    if (b1 >= 0 && b1 < this.blockCount && occupiedBlocks.has(b1)) return 'RED';
    if (b2 >= 0 && b2 < this.blockCount && occupiedBlocks.has(b2)) return 'YELLOW';
    return 'GREEN';
  }

  /**
   * Checks whether two trains on the same track are closer than minimum safe separation.
   */
  checkCollisionRisk(
    playerDistanceMeters: number,
    playerTrackOffsetMeters: number,
    minClearanceMeters = 180
  ): AITrainUnit | null {
    for (const ai of this.aiTrains) {
      if (Math.abs(ai.trackOffsetMeters - playerTrackOffsetMeters) < 1.5) {
        if (Math.abs(ai.distanceMeters - playerDistanceMeters) < minClearanceMeters + ai.trainLengthMeters) {
          return ai;
        }
      }
    }
    return null;
  }

  step(
    dtSeconds: number,
    playerDistanceMeters: number,
    playerTrackOffsetMeters = 0
  ): void {
    this.elapsedSec += dtSeconds;
    const occupiedMain = this.getOccupiedBlocks(playerDistanceMeters, playerTrackOffsetMeters, 0);
    const occupiedParallel = this.getOccupiedBlocks(
      playerDistanceMeters,
      playerTrackOffsetMeters,
      4.8
    );

    // Update simulated UP signals
    for (const sig of this.signals) {
      sig.aspect = this.getSignalAspectForBlock(sig.blockIndex, occupiedMain, 1);
    }

    for (const ai of this.aiTrains) {
      if (this.elapsedSec < (ai.dispatchAfterSec ?? 0)) continue;
      if (ai.dwellRemainingSec > 0) {
        ai.dwellRemainingSec = Math.max(0, ai.dwellRemainingSec - dtSeconds);
        ai.velocityMs = 0;
        continue;
      }

      const occ = Math.abs(ai.trackOffsetMeters) < 1.5 ? occupiedMain : occupiedParallel;
      const myBlock = this.blockIndexAt(ai.distanceMeters);
      const nextBlock = myBlock + ai.direction;

      // Check if next block is occupied by another train (collision prevention)
      let blockedAhead = false;
      if (nextBlock >= 0 && nextBlock < this.blockCount && occ.has(nextBlock)) {
        // Verify it's not ourselves
        if (Math.abs(ai.trackOffsetMeters - playerTrackOffsetMeters) < 1.5) {
          if (this.blockIndexAt(playerDistanceMeters) === nextBlock) {
            blockedAhead = true;
          }
        }
        for (const other of this.aiTrains) {
          if (other.id !== ai.id && Math.abs(other.trackOffsetMeters - ai.trackOffsetMeters) < 1.5) {
            if (this.blockIndexAt(other.distanceMeters) === nextBlock) {
              blockedAhead = true;
            }
          }
        }
      }

      // Brake to a stopping curve, including intermediate calls and terminal limits.
      let remaining = ai.direction === 1 ? this.routeLengthMeters - 12 - ai.distanceMeters : ai.distanceMeters - 12;
      let stop = -1;
      for (const [index, station] of this.stations.entries()) {
        if (ai.lastStationIndexStopped === index) continue;
        const gap = (station.distanceMeters - ai.distanceMeters) * ai.direction;
        if (gap >= 0 && gap < remaining) {
          remaining = gap;
          stop = index;
        }
      }
      if (remaining < 1 && Math.abs(ai.velocityMs) < 1) {
        ai.velocityMs = 0;
        if (stop !== -1) {
          ai.lastStationIndexStopped = stop;
          ai.dwellRemainingSec = 12;
        }
        continue;
      }
      for (const other of this.aiTrains) {
        if (other.trackOffsetMeters !== ai.trackOffsetMeters || other === ai) continue;
        const gap = (other.distanceMeters - ai.distanceMeters) * ai.direction;
        if (gap > 0) remaining = Math.min(remaining, gap - other.trainLengthMeters - 80);
      }
      const targetSpeed = blockedAhead ? 0 :
        Math.min(ai.targetCruiseMs, Math.sqrt(1.2 * Math.max(0, remaining - 0.7)));
      const desiredVel = targetSpeed * ai.direction;
      const accelRate = targetSpeed < Math.abs(ai.velocityMs) ? 0.9 : 0.45;
      const dv = desiredVel - ai.velocityMs;
      ai.velocityMs += Math.sign(dv) * Math.min(Math.abs(dv), accelRate * dtSeconds);
      ai.distanceMeters += ai.velocityMs * dtSeconds;

    }
  }
}

// Indian Railways Trains at a Glance 2023–24, Jan Shatabdi table.
// Only endpoints and frequency are published in this summary.
export const ARCHIVED_SERVICES: SimulatedTrainService[] = [1, -1].map(direction => {
  const outbound = direction === 1;
  const serviceCode = outbound ? '12079' : '12080';
  return {
    ...SIMULATED_CORRIDOR_SERVICES[outbound ? 0 : 1]!,
    id: 'TAG_2023_' + serviceCode,
    serviceCode,
    serviceName: 'Jan Shatabdi Express',
    operatingDaysLabel: 'Daily · 2023–24 archive',
    summaryStops: outbound ? ['SBC', 'UBL'] : ['UBL', 'SBC'],
    defaultLocoClass: 'WAP-7',
    dataOrigin: 'VERIFIED_REAL_WORLD',
    verificationStatus: 'VERIFIED_OFFICIAL',
    departureMinutes: outbound ? 360 : 820,
    arrivalMinutes: outbound ? 780 : 1275,
    disclaimer: 'Indian Railways TAG 2023–24 · endpoints only. Intermediate timings and formation missing.',
  };
});

export function timetableLabel(service: SimulatedTrainService): string {
  const { departureMinutes, arrivalMinutes } = service;
  if (departureMinutes === undefined || arrivalMinutes === undefined) return 'Simulated · free departure';
  const clock = (minutes: number) => {
    const day = Math.floor(minutes / 1440);
    return String(Math.floor(minutes / 60) % 24).padStart(2, '0') + ':' +
      String(minutes % 60).padStart(2, '0') + (day ? ' +' + day + 'd' : '');
  };
  return clock(departureMinutes) + ' → ' + clock(arrivalMinutes) + ' IST';
}
