# Authoritative Data Sources Register

Machine-readable register: [source-register.json](../data/source-register.json)

## 1. Official Indian Railways & South Western Railway Sources

| ID | Source Name | URL / Reference | Purpose | Default Verification Status |
| :--- | :--- | :--- | :--- | :--- |
| `SWR_SYSTEM_MAP_2026` | South Western Railway 2026 System Map | `https://swr.indianrailways.gov.in/swr-view/HQ/Head%20Quarter/1783491564202-FINAL%202026%20A1%20SYSTEM%20MAP.pdf` | Official SWR network topology, junctions, divisions, gauge/electrification overview | `VERIFIED_OFFICIAL` (upon retrieval & inspection) |
| `SWR_WEBSITE` | South Western Railway Official Portal | `https://swr.indianrailways.gov.in/` | Press releases, division notices, corridor updates | `VERIFIED_OFFICIAL` |
| `IR_TAG_2026` | Indian Railways Trains at a Glance 2026 | `https://rb.indianrailways.gov.in/show-directorate/preview/228` | Official national express/mail timetables, train numbers, routes | `VERIFIED_OFFICIAL` |
| `SWR_PTT_22` | SWR Public Time Table–22 | `https://swr.indianrailways.gov.in/documents/press-release/preview/1305` | Official SWR regional timetable, halts, timings, operating days | `VERIFIED_OFFICIAL` |
| `IR_NTES` | National Train Enquiry System (NTES) | `https://enquiry.indianrail.gov.in/` | Cross-checking train schedules, station codes, route stops | `VERIFIED_OFFICIAL` |

## 2. Open Geospatial & Mapping Sources

| ID | Source Name | URL / Reference | Purpose | Default Verification Status |
| :--- | :--- | :--- | :--- | :--- |
| `OSM` | OpenStreetMap | `https://www.openstreetmap.org/` | Railway track alignments, station coordinates, bridges, tunnels, waterbodies, roads | `VERIFIED_OPEN_DATA` |
| `ORM` | OpenRailwayMap | `https://www.openrailwaymap.org/` | Railway-specific OSM tag visualization (electrification, maxspeed, usage, gauge) | `VERIFIED_OPEN_DATA` (OSM underlying data) |

## 3. Non-Authorized / Reference-Only Sources

| ID | Source Name | URL / Reference | Policy |
| :--- | :--- | :--- | :--- |
| `TRAINRADAR` | TrainRadar | `https://trainradar.co.in/` | **Product/UX reference only.** Not an authorized data source by default. Do not scrape or reuse proprietary map tiles, data, or assets without explicit written permission. |
