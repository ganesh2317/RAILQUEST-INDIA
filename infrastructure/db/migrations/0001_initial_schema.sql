-- RAILQUEST INDIA — Initial PostgreSQL + PostGIS Schema Draft (Phase 0)
-- Target: PostgreSQL 15+ with PostGIS 3+

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Verification & Origin Enums
CREATE TYPE verification_status AS ENUM (
  'VERIFIED_OFFICIAL',
  'VERIFIED_OPEN_DATA',
  'INDEPENDENTLY_VERIFIED',
  'UNVERIFIED',
  'MISSING'
);

CREATE TYPE data_origin AS ENUM (
  'VERIFIED_REAL_WORLD',
  'SIMULATION_DEFAULT'
);

CREATE TYPE service_corridor_category AS ENUM (
  'BLR_ORIGINATING',
  'UBL_ORIGINATING',
  'BLR_UBL_END_TO_END',
  'CORRIDOR_PASSING'
);

-- 1. data_sources
CREATE TABLE data_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_code TEXT NOT NULL UNIQUE,
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  authorized_for_ingestion BOOLEAN NOT NULL DEFAULT FALSE,
  default_license TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. source_records
CREATE TABLE source_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  data_source_id UUID NOT NULL REFERENCES data_sources(id) ON DELETE RESTRICT,
  source_ref TEXT NOT NULL,
  publication_date DATE,
  effective_date DATE,
  retrieval_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  verification_status verification_status NOT NULL,
  license_or_permission TEXT NOT NULL,
  checksum_sha256 TEXT,
  notes TEXT
);

-- 3. asset_registry
CREATE TABLE asset_registry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_key TEXT NOT NULL UNIQUE,
  asset_type TEXT NOT NULL CHECK (asset_type IN ('MODEL_GLB', 'TEXTURE', 'AUDIO', 'BLENDER_SRC')),
  file_path TEXT NOT NULL,
  author TEXT NOT NULL,
  license TEXT NOT NULL,
  lod_levels INTEGER NOT NULL DEFAULT 1 CHECK (lod_levels >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. stations
CREATE TABLE stations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  station_code TEXT NOT NULL UNIQUE,
  station_name TEXT NOT NULL,
  is_junction BOOLEAN NOT NULL DEFAULT FALSE,
  in_corridor BOOLEAN NOT NULL DEFAULT TRUE,
  elevation_m DOUBLE PRECISION,
  geom geometry(Point, 4326) NOT NULL,
  verification_status verification_status NOT NULL,
  source_record_id UUID NOT NULL REFERENCES source_records(id) ON DELETE RESTRICT,
  CONSTRAINT chk_station_code_upper CHECK (station_code = upper(station_code))
);

CREATE INDEX idx_stations_code ON stations (station_code);
CREATE INDEX idx_stations_geom ON stations USING GIST (geom);

-- 5. station_platforms
CREATE TABLE station_platforms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  platform_number TEXT NOT NULL,
  length_m DOUBLE PRECISION CHECK (length_m IS NULL OR length_m > 0),
  geom geometry(LineString, 4326),
  verification_status verification_status NOT NULL,
  source_record_id UUID NOT NULL REFERENCES source_records(id) ON DELETE RESTRICT,
  UNIQUE (station_id, platform_number)
);

-- 6. railway_tracks
CREATE TABLE railway_tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  track_code TEXT NOT NULL UNIQUE,
  line_name TEXT NOT NULL,
  gauge_mm INTEGER NOT NULL DEFAULT 1676 CHECK (gauge_mm > 0),
  electrification_type TEXT,
  verification_status verification_status NOT NULL,
  source_record_id UUID NOT NULL REFERENCES source_records(id) ON DELETE RESTRICT
);

-- 7. track_segments
CREATE TABLE track_segments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  railway_track_id UUID NOT NULL REFERENCES railway_tracks(id) ON DELETE CASCADE,
  segment_order INTEGER NOT NULL CHECK (segment_order >= 0),
  from_station_id UUID REFERENCES stations(id),
  to_station_id UUID REFERENCES stations(id),
  length_m DOUBLE PRECISION NOT NULL CHECK (length_m > 0),
  gradient_permille DOUBLE PRECISION,
  max_speed_kmh DOUBLE PRECISION CHECK (max_speed_kmh IS NULL OR max_speed_kmh > 0),
  is_geometry_complete BOOLEAN NOT NULL DEFAULT TRUE,
  geom geometry(LineString, 4326) NOT NULL,
  verification_status verification_status NOT NULL,
  source_record_id UUID NOT NULL REFERENCES source_records(id) ON DELETE RESTRICT
);

CREATE INDEX idx_track_segments_geom ON track_segments USING GIST (geom);
CREATE INDEX idx_track_segments_track_order ON track_segments (railway_track_id, segment_order);

-- 8. timetable_versions
CREATE TABLE timetable_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  effective_from DATE,
  effective_to DATE,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  source_record_id UUID NOT NULL REFERENCES source_records(id) ON DELETE RESTRICT
);

-- 9. trains
CREATE TABLE trains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  timetable_version_id UUID NOT NULL REFERENCES timetable_versions(id) ON DELETE CASCADE,
  train_number TEXT NOT NULL,
  train_name TEXT NOT NULL,
  origin_station_code TEXT NOT NULL,
  destination_station_code TEXT NOT NULL,
  corridor_category service_corridor_category NOT NULL,
  operating_days_mask SMALLINT NOT NULL CHECK (operating_days_mask BETWEEN 1 AND 127),
  verified_route_length_km DOUBLE PRECISION CHECK (verified_route_length_km IS NULL OR verified_route_length_km > 0),
  verification_status verification_status NOT NULL,
  source_record_id UUID NOT NULL REFERENCES source_records(id) ON DELETE RESTRICT,
  UNIQUE (timetable_version_id, train_number)
);

CREATE INDEX idx_trains_number ON trains (train_number);
CREATE INDEX idx_trains_timetable_cat ON trains (timetable_version_id, corridor_category);

-- 10. train_routes
CREATE TABLE train_routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  train_id UUID NOT NULL REFERENCES trains(id) ON DELETE CASCADE,
  sequence_order INTEGER NOT NULL CHECK (sequence_order >= 0),
  track_segment_id UUID NOT NULL REFERENCES track_segments(id) ON DELETE RESTRICT,
  direction TEXT NOT NULL CHECK (direction IN ('FORWARD', 'REVERSE')),
  UNIQUE (train_id, sequence_order)
);

-- 11. train_stops
CREATE TABLE train_stops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  train_id UUID NOT NULL REFERENCES trains(id) ON DELETE CASCADE,
  station_id UUID REFERENCES stations(id),
  station_code TEXT NOT NULL,
  stop_sequence INTEGER NOT NULL CHECK (stop_sequence >= 1),
  day_offset SMALLINT NOT NULL DEFAULT 0 CHECK (day_offset >= 0),
  arrival_time TIME,
  departure_time TIME,
  is_halt BOOLEAN NOT NULL DEFAULT TRUE,
  distance_from_origin_km DOUBLE PRECISION CHECK (distance_from_origin_km IS NULL OR distance_from_origin_km >= 0),
  platform_number TEXT,
  verification_status verification_status NOT NULL,
  source_record_id UUID NOT NULL REFERENCES source_records(id) ON DELETE RESTRICT,
  UNIQUE (train_id, stop_sequence)
);

CREATE INDEX idx_train_stops_lookup ON train_stops (train_id, stop_sequence);
CREATE INDEX idx_train_stops_station ON train_stops (station_code, departure_time);

-- 12. locomotives
CREATE TABLE locomotives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  traction_type TEXT NOT NULL CHECK (traction_type IN ('ELECTRIC_AC', 'DIESEL_ELECTRIC', 'EMU_MEMU', 'VB_TRAINSET')),
  mass_tonnes DOUBLE PRECISION NOT NULL CHECK (mass_tonnes > 0),
  max_power_kw DOUBLE PRECISION NOT NULL CHECK (max_power_kw > 0),
  max_tractive_effort_kn DOUBLE PRECISION NOT NULL CHECK (max_tractive_effort_kn > 0),
  max_speed_kmh DOUBLE PRECISION NOT NULL CHECK (max_speed_kmh > 0),
  data_origin data_origin NOT NULL,
  verification_status verification_status NOT NULL,
  source_record_id UUID REFERENCES source_records(id),
  asset_id UUID REFERENCES asset_registry(id)
);

-- 13. coaches
CREATE TABLE coaches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_code TEXT NOT NULL UNIQUE,
  coach_family TEXT NOT NULL CHECK (coach_family IN ('LHB', 'ICF', 'DEMU', 'MEMU', 'VANDE_BHARAT')),
  length_m DOUBLE PRECISION NOT NULL CHECK (length_m > 0),
  tare_mass_tonnes DOUBLE PRECISION NOT NULL CHECK (tare_mass_tonnes > 0),
  data_origin data_origin NOT NULL,
  verification_status verification_status NOT NULL,
  source_record_id UUID REFERENCES source_records(id),
  asset_id UUID REFERENCES asset_registry(id)
);

-- 14. train_configurations
CREATE TABLE train_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  train_id UUID REFERENCES trains(id) ON DELETE SET NULL,
  config_name TEXT NOT NULL,
  locomotive_id UUID NOT NULL REFERENCES locomotives(id) ON DELETE RESTRICT,
  is_verified_assignment BOOLEAN NOT NULL DEFAULT FALSE,
  data_origin data_origin NOT NULL,
  verification_status verification_status NOT NULL,
  source_record_id UUID REFERENCES source_records(id)
);

-- 15. train_coaches
CREATE TABLE train_coaches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  train_configuration_id UUID NOT NULL REFERENCES train_configurations(id) ON DELETE CASCADE,
  position_order INTEGER NOT NULL CHECK (position_order >= 1),
  coach_id UUID NOT NULL REFERENCES coaches(id) ON DELETE RESTRICT,
  coach_label TEXT,
  UNIQUE (train_configuration_id, position_order)
);

-- 16. signals
CREATE TABLE signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  signal_code TEXT NOT NULL UNIQUE,
  track_segment_id UUID NOT NULL REFERENCES track_segments(id) ON DELETE CASCADE,
  distance_along_segment_m DOUBLE PRECISION NOT NULL CHECK (distance_along_segment_m >= 0),
  signal_role TEXT NOT NULL CHECK (signal_role IN ('HOME', 'STARTER', 'ADVANCE_STARTER', 'DISTANT', 'BLOCK_SIMULATED')),
  geom geometry(Point, 4326) NOT NULL,
  data_origin data_origin NOT NULL,
  verification_status verification_status NOT NULL,
  source_record_id UUID REFERENCES source_records(id)
);

CREATE INDEX idx_signals_geom ON signals USING GIST (geom);

-- 17. speed_restrictions
CREATE TABLE speed_restrictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  track_segment_id UUID NOT NULL REFERENCES track_segments(id) ON DELETE CASCADE,
  start_m DOUBLE PRECISION NOT NULL CHECK (start_m >= 0),
  end_m DOUBLE PRECISION NOT NULL CHECK (end_m > start_m),
  max_speed_kmh DOUBLE PRECISION NOT NULL CHECK (max_speed_kmh > 0),
  reason TEXT,
  data_origin data_origin NOT NULL,
  verification_status verification_status NOT NULL,
  source_record_id UUID REFERENCES source_records(id)
);

-- 18. simulation_scenarios
CREATE TABLE simulation_scenarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scenario_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT,
  train_id UUID REFERENCES trains(id) ON DELETE SET NULL,
  train_configuration_id UUID REFERENCES train_configurations(id) ON DELETE SET NULL,
  start_time_local TIME NOT NULL DEFAULT '06:00:00',
  weather_preset TEXT NOT NULL DEFAULT 'CLEAR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
