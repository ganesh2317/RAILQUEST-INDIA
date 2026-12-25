# Known Limitations

## Environment & Tooling
1. **Python / PostgreSQL / Blender Not Installed Locally**: `python`, `psql`, `docker`, and `blender` are not installed on this machine. The browser game runs directly on Vite + local validated GeoJSON datasets (`data/corridor/*.geojson`), while the FastAPI skeleton (`apps/api`) and PostgreSQL/PostGIS schema (`infrastructure/db/migrations/0001_initial_schema.sql`) are ready for future backend deployment.

## Railway Data & Simulation
1. **Simulated Train Schedules**: Official SWR Public Time Table–22 / Trains at a Glance 2026 timetable ingestion is not yet executed. The 12079 and 12080 endpoint times use the 2023–24 archive. The remaining services (`SIM-EXP-01`, `SIM-EXP-02`, `SIM-PASS-03`, `SIM-CORR-04`) are clearly labelled `SIMULATION_DEFAULT` / `UNVERIFIED` so no real train numbers or timings are fabricated.
2. **Station Naming Variations**: Minor spelling differences exist between official SWR documents and OSM tags (e.g., `DAVANGERE` vs. `Davanagere`), and some OSM halt nodes lack `ref` station codes (`MISSING`).
3. **Representative 3D Rolling Stock & Elevation**: Locomotives (`WAP-7`, `WAP-4`, `WDP-4D`) and ICF/LHB coaches use CC0 Rail Island GLBs with representative dimensions. Cockpits and passenger interiors are shared simulations. Track gradients default to `0` pending DEM elevation ingestion.
4. **Simulated Signalling**: Colour-light signals and block occupancy are simulated locally for gameplay and do not represent official Indian Railways signalling authority.
