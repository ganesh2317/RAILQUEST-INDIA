# Data Verification Policy

## Absolute Data Accuracy Rule

**NEVER FABRICATE RAILWAY DATA.**

The project must never invent:
- Train numbers or names
- Station names or codes
- Timetable timings or platform numbers
- Railway track coordinates or route distances
- Train formations or locomotive assignments
- Signal positions, speed limits, railway gradients, or electrification status

## Verification Statuses

Every real-world record in the database, API responses, and frontend UI must carry one of the following statuses:

| Status | Meaning | Display & Usage Rule |
| :--- | :--- | :--- |
| `VERIFIED_OFFICIAL` | Directly verified from official Indian Railways / South Western Railway publications (e.g., SWR Public Time Table–22, Trains at a Glance 2026, SWR 2026 System Map, NTES). | Authoritative; display with official source citation. |
| `VERIFIED_OPEN_DATA` | Verified from open-license geospatial datasets (e.g., OpenStreetMap / OpenRailwayMap under ODbL). | Authoritative for geometry/attributes present in OSM; cite ODbL and retrieval date. |
| `INDEPENDENTLY_VERIFIED` | Cross-checked across two or more independent authoritative sources. | Authoritative; list all corroborating sources. |
| `UNVERIFIED` | Preliminary or single unconfirmed reference; not yet validated against an authoritative source. | **Never** display as verified fact; badge clearly as `UNVERIFIED` or exclude from playable schedules. |
| `MISSING` | Required attribute or geometry is unavailable from authorized sources. | **Never** invent a value; display `MISSING` / unavailable in UI and keep simulation defaults separate. |

## Required Provenance Fields

Every `source_records` entry must record:
1. `source_name`
2. `source_ref` (URL or official document reference)
3. `publication_date`
4. `effective_date` (where applicable)
5. `retrieval_date`
6. `verification_status`
7. `license_or_permission`
