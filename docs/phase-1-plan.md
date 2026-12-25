# Phase 1 Implementation Plan — Geographical Map & Corridor Data Ingestion

## Objective
Build **Screen 1 (Main Railway Map)** in `apps/web` backed by verified, ODbL-compliant OpenStreetMap / OpenRailwayMap corridor geometry and official South Western Railway corridor topology for the **Bengaluru–Hubballi** railway corridor—with full provenance display, zero fabricated data, and automated tests.

## Prerequisites & Environment Setup
1. Install frontend dependencies in `apps/web` and `packages/*` (`typescript`, `vite`, `vitest`, `maplibre-gl`, `zustand`, `@playwright/test`).
2. Confirm network/API access for Overpass API (`overpass-api.de`) / Geofabrik Karnataka OSM extract and SWR 2026 System Map PDF inspection.

## Detailed Work Breakdown

### 1.1 Corridor Topology & Authoritative Reference Verification
- Retrieve and inspect the **SWR 2026 System Map** (`SWR_SYSTEM_MAP_2026`) to confirm the exact official corridor branches, junctions, and major stations between Bengaluru (`SBC` / `YPR` / `SMVB` area) and Hubballi (`UBL`), including Tumakuru (`TK`), Arsikere (`ASK`), Birur (`RRB`), Chikjajur (`JRU`), Davangere (`DVG`), Harihar (`HRR`), Ranibennur (`RNR`), and Haveri (`HVR`)—only recording codes/names/electrification/track count directly observed in the official map.
- Record retrieval date, publication date, and `VERIFIED_OFFICIAL` provenance in `data/source-register.json`.

### 1.2 OpenStreetMap / OpenRailwayMap Corridor Geometry Ingestion
- Query Overpass API (or Karnataka OSM PBF extract) for `railway=rail` ways and `railway=station` / `railway=halt` / `railway=junction` nodes within the Bengaluru–Hubballi corridor bounding box.
- Normalize into GeoJSON FeatureCollections under `data/corridor/`:
  - `data/corridor/tracks.geojson` (tagged with `osm_id`, `gauge`, `electrified`, `maxspeed`, `name`, `is_geometry_complete`, `verification_status: "VERIFIED_OPEN_DATA"`, `source_id: "OSM"`).
  - `data/corridor/stations.geojson` (tagged with `station_code` where verified, `name`, `is_junction`, `verification_status`, `source_id`).
  - `data/corridor/provenance.json` (retrieval timestamp, Overpass query/extract checksum, ODbL attribution).
- Implement continuity & topology validation in `@railquest/railway-core`:
  - Detect gaps in track segments and mark `is_geometry_complete: false` rather than bridging gaps with fake straight lines.
  - Validate that every feature has valid `ProvenanceMetadata`.

### 1.3 Main Railway Map UI (`apps/web` — Screen 1)
- Mount MapLibre GL JS full-viewport map centered on the Bengaluru–Hubballi corridor (`EPSG:4326`) with an ODbL-compliant base map style and attribution (`© OpenStreetMap contributors`).
- Render:
  - Verified railway track alignments (differentiating verified complete segments vs. incomplete/gap markers).
  - Station markers, labels, and junction indicators.
  - Interactive zoom, pan, and click-to-inspect station/track panel showing `verification_status`, `sourceName`, `retrievalDate`, and `licenseOrPermission`.
  - Search bar for **stations** (by name or verified station code) and **train numbers** (showing empty/Phase-3-pending state honestly without fake trains).
  - Legend & Data Accuracy / Licensing drawer.

### 1.4 Phase 1 Verification & Testing
- **Typecheck & Build**: `npm run typecheck` and `npm run build` across all TS packages and `apps/web`.
- **Unit Tests (Vitest)**:
  - `@railquest/railway-core` provenance schema validation, continuity/gap detection, and station search filtering.
- **Data Validation**:
  - Script verifying zero `UNVERIFIED`/`MISSING` records are mislabelled as verified, and all GeoJSON coordinates fall within the Karnataka corridor bounds.
- **Browser Tests (Playwright)**:
  - Render Screen 1 in headless Chromium, verify MapLibre canvas mounts without console/page errors, station markers render, search filters stations, and source/verification status is visible.
