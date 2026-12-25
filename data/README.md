# Data Directory

Stores raw and processed railway corridor datasets, source provenance manifests, and ingestion scripts.

## Rules
1. Never fabricate railway operational data.
2. Every dataset must reference an entry in `data/source-register.json`.
3. Clearly separate `VERIFIED_OFFICIAL` / `VERIFIED_OPEN_DATA` / `INDEPENDENTLY_VERIFIED` records from `UNVERIFIED` or `MISSING` placeholders.
4. Keep simulation defaults isolated from verified real-world data.
