# RAILQUEST INDIA — Bengaluru to Hubballi Realistic Train Simulator

A playable desktop browser railway driving simulator recreating the **Bengaluru–Hubballi** railway corridor in Karnataka, India (South Western Railway), built with strict adherence to real-world railway data provenance and GIS accuracy.

## Core Principles

1. **Absolute Data Accuracy**: Zero fabricated train numbers, timings, station codes, coordinates, gradients, or signal positions. Every real-world record carries provenance metadata and a verification status (`VERIFIED_OFFICIAL`, `VERIFIED_OPEN_DATA`, `INDEPENDENTLY_VERIFIED`, `UNVERIFIED`, or `MISSING`).
2. **Modular Monorepo**: Clean separation between the web client (`apps/web`), backend API (`apps/api`), and domain engines (`packages/*`).
3. **GIS-to-3D Track Fidelity**: Real railway alignments converted to local metric coordinates and continuous 3D splines—never straight lines between cities.
4. **Independent Fixed-Timestep Physics**: Train dynamics run independently of frame rendering.

## Repository Structure

```text
apps/
  web/                  # TypeScript + Vite + MapLibre GL JS + Three.js + Zustand
  api/                  # Python + FastAPI + SQLAlchemy + GeoAlchemy2 + PostgreSQL/PostGIS
packages/
  shared-types/         # Shared TypeScript interfaces, provenance & verification types
  railway-core/         # Corridor domain models and data verification helpers
  train-physics/        # Fixed-timestep longitudinal train dynamics engine
  track-engine/         # GIS-to-3D coordinate projection, splines, rail/sleeper/ballast
  timetable-engine/     # Timetable playback, AI traffic, block occupancy, simulated signals
assets/                 # 3D models (GLB/glTF), PBR textures, audio, Blender sources
data/                   # Source register, verified datasets, ingestion manifests
infrastructure/         # Database migrations (PostgreSQL/PostGIS), local dev infra
docs/                   # Architecture, data sources, licensing, schema, progress
```

## Documentation Index

- [Architecture](docs/architecture.md)
- [Data Sources Register](docs/data-sources.md)
- [Data Verification Policy](docs/data-verification.md)
- [Licensing & Permissions](docs/licensing.md)
- [Database Schema](docs/database-schema.md)
- [Gameplay & Screens](docs/gameplay.md)
- [Progress Tracker](docs/progress.md)
- [Known Limitations](docs/known-limitations.md)
- [Phase 1 Implementation Plan](docs/phase-1-plan.md)

## Current Status

The desktop browser simulator includes corridor map search, three locomotive classes, ICF and LHB formations, eight driving views and simulated traffic. See the [driving guide](docs/gameplay.md#driving-guide).
