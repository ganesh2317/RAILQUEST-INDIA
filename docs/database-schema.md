# Database Schema (PostgreSQL + PostGIS)

Initial SQL migration draft: [0001_initial_schema.sql](../infrastructure/db/migrations/0001_initial_schema.sql)

## Design Principles

1. **Spatial Native**: Uses PostGIS `geometry(..., 4326)` for WGS84 storage and GIST spatial indexes for corridor queries.
2. **Provenance First**: Every operational, timetable, and geospatial table references `source_records(id)` and carries `verification_status` (`VERIFIED_OFFICIAL`, `VERIFIED_OPEN_DATA`, `INDEPENDENTLY_VERIFIED`, `UNVERIFIED`, `MISSING`).
3. **Strict Separation**: Simulation-only defaults (`locomotives`, `signals`, `simulation_scenarios`) include `data_origin` (`VERIFIED_REAL_WORLD` vs `SIMULATION_DEFAULT`) so simulated parameters are never mislabelled as official Indian Railways records.

## Tables (18 Core Tables)

### Provenance & Assets
- `data_sources`: Authorized/registered external sources (`SWR_SYSTEM_MAP_2026`, `OSM`, etc.).
- `source_records`: Individual retrieved documents/extracts with `publication_date`, `effective_date`, `retrieval_date`, `verification_status`, and `license_or_permission`.
- `asset_registry`: 3D GLB/glTF models, textures, and audio files with license and LOD metadata.

### Geospatial & Infrastructure
- `stations`: Station code (unique), name, junction flag, `Point` geometry, elevation, `source_record_id`.
- `station_platforms`: Platforms linked to `stations`, optional `LineString` geometry, length, verification status.
- `railway_tracks`: Named corridor/line tracks with gauge, electrification, `source_record_id`.
- `track_segments`: Connected `LineString` / `LineStringZ` segments with `from_station_id`, `to_station_id`, gradient, max speed, `source_record_id`.
- `signals`: Simulated or verified signal positions (`Point` on track) with `data_origin`.
- `speed_restrictions`: Permanent/temporary speed restrictions along `track_segments`.

### Timetable & Rolling Stock
- `timetable_versions`: Versioned timetable snapshots (e.g. SWR PTT–22) with effective dates.
- `trains`: Train number (unique), name, origin/destination station codes, operating days bitmask/array, category (`BLR_ORIGIN`, `UBL_ORIGIN`, `BLR_UBL`, `CORRIDOR_PASSING`).
- `train_routes`: Ordered route geometry/segment mapping for a train within the corridor.
- `train_stops`: Ordered stops (`stop_sequence`), arrival/departure times, day offset, halt/pass flag, distance km.
- `locomotives`: Locomotive classes (e.g. WAP-7, WDP-4D) with `data_origin` distinguishing verified specs from simulation defaults.
- `coaches`: Coach types (LHB/ICF) with mass, length, `data_origin`.
- `train_configurations`: Selectable train consist templates linked to trains or simulation scenarios.
- `train_coaches`: Ordered coaches inside a `train_configurations` consist.
- `simulation_scenarios`: Playable scenarios (weather, time of day, traffic density, starting configuration).
