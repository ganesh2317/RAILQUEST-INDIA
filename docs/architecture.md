# Technical Architecture — RAILQUEST INDIA

## 1. System Overview

RAILQUEST INDIA is structured as a decoupled monorepo separating presentation, geospatial/timetable persistence, and deterministic simulation engines:

- **Frontend (`apps/web`)**: TypeScript, Vite, MapLibre GL JS (2D geographical corridor map), Three.js (3D WebGL driving simulator and driver cabin), Zustand (UI and simulation state).
- **Backend (`apps/api`)**: Python 3.11+, FastAPI, SQLAlchemy 2.0 + GeoAlchemy2, Pydantic v2, backed by PostgreSQL + PostGIS.
- **Simulation & Domain Packages (`packages/*`)**:
  - `@railquest/shared-types`: Canonical TypeScript contracts, `VerificationStatus`, `ProvenanceMetadata`, and `DataOrigin` types.
  - `@railquest/railway-core`: Corridor domain entities, station/route continuity validators, and provenance checks.
  - `@railquest/track-engine`: WGS84 (`EPSG:4326`) to local metric East-North-Up (ENU) projection, spline construction preserving track topology, and procedural rail/sleeper/ballast geometry builders.
  - `@railquest/train-physics`: Fixed-timestep (`dt = 1/60s`) longitudinal train dynamics (tractive effort, Davis-style rolling/aerodynamic resistance, gradient gravity component, service/emergency braking).
  - `@railquest/timetable-engine`: Versioned schedule evaluation, overnight service handling, operating-day filtering, AI traffic spawning, block occupancy tracking, and simulated signal interlocking.

## 2. Data Flow

1. **Ingestion (`data/` -> `apps/api` -> PostgreSQL/PostGIS)**:
   - Official timetables, system maps, and open railway geometry are ingested with mandatory `data_sources` and `source_records` provenance rows.
   - Records failing verification are tagged `UNVERIFIED` or `MISSING` and are never promoted to verified fact.
2. **Map & Selection Screens (`apps/web` <-> `apps/api`)**:
   - `apps/web` queries corridor stations, verified track GeoJSON/vector tiles, and train services intersecting the Bengaluru–Hubballi corridor.
   - Every UI panel surfaces verification status and source attribution.
3. **3D Simulation (`apps/web` + `packages/*`)**:
   - Track geometry for the selected route is projected into local metric coordinates by `@railquest/track-engine`.
   - `@railquest/train-physics` steps train kinematics on a fixed accumulator independent of `requestAnimationFrame` render delta time.
   - `@railquest/timetable-engine` advances AI traffic and simulated block signals along verified schedules.
   - Three.js interpolates visual transforms and renders PBR locomotives, coaches, track, terrain, and driver cockpit.

## 3. Separation of Verified Data vs. Simulation Defaults

- **Verified Real-World Data**: Station codes, coordinates, track alignments, train numbers, names, and scheduled timings from `VERIFIED_OFFICIAL` / `VERIFIED_OPEN_DATA` / `INDEPENDENTLY_VERIFIED` sources.
- **Simulation Defaults**: Default locomotive tractive-effort curves, braking deceleration parameters, representative cabin layouts, and simulated signal aspects when official/hardware-specific data is unavailable. These are always tagged `SIMULATION_DEFAULT` in code and UI.
