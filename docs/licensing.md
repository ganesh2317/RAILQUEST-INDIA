# Licensing & Permissions Checklist

Every external dataset, map tile, 3D asset, and sound file used in RAILQUEST INDIA must pass this checklist before inclusion in the repository or runtime application.

## 1. Geospatial & Map Data

- [ ] **OpenStreetMap (OSM)**:
  - License: Open Database License (ODbL 1.0).
  - Requirement: Mandatory attribution (`© OpenStreetMap contributors`) in the Map UI and documentation; share-alike obligations apply to derivative databases.
  - Action: Use Overpass API / Geofabrik extracts for Karnataka railway geometry; never scrape `openstreetmap.org` web tiles in bulk.
- [ ] **OpenRailwayMap (ORM)**:
  - Underlying data: OpenStreetMap (ODbL 1.0).
  - Tile usage: Respect OpenRailwayMap tile usage policy; prefer rendering our own vector/GeoJSON layers from ODbL-compliant OSM extracts in MapLibre GL JS rather than hotlinking third-party raster tiles.
- [ ] **Base Map Tiles (MapLibre GL JS)**:
  - Requirement: Select an ODbL/open-licensed vector tile provider or self-hosted Protomaps/PMTiles extract with explicit attribution and no proprietary Google/Mapbox scraping.

## 2. Official Indian Railways Publications

- [ ] **SWR System Map 2026 / SWR Public Time Table–22 / Trains at a Glance 2026 / NTES**:
  - Attribution: Credit Indian Railways / South Western Railway and cite the exact document reference, publication date, effective date, and retrieval date.
  - Restriction: Do not redistribute raw copyrighted PDFs in the public repo unless permitted; store structured factual timetable/station extracts with full provenance metadata.
  - Access: Never bypass anti-bot or rate-limit protections on `enquiry.indianrail.gov.in` or `indianrailways.gov.in`.

## 3. Prohibited / Restricted Sources

- [ ] **TrainRadar (`trainradar.co.in`)**:
  - Status: **DO NOT SCRAPE OR REUSE**. Product reference only unless explicit written permission is obtained and recorded here.

## 4. 3D Assets, Textures & Audio (Phases 6, 9, 10)

- [ ] Every GLB/glTF model, PBR texture, and audio clip must be original work or CC0 / CC-BY / MIT / Apache-2.0 licensed.
- [ ] Record author, license, and attribution in `assets/README.md` and the `asset_registry` database table.
