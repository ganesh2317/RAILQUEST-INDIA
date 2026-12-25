# Third-Party Asset & Code Register

Every external library, dataset, and reference used in RAILQUEST INDIA is recorded below with its source URL, licence, and attribution requirements.

| Name | Type | Source URL | Licence | Usage in RAILQUEST INDIA |
| :--- | :--- | :--- | :--- | :--- |
| **OpenStreetMap** | Geospatial Railway Data | `https://www.openstreetmap.org/` | ODbL 1.0 (`© OpenStreetMap contributors`) | Verified Bengaluru–Hubballi railway track ways, stations, and junctions (`data/corridor/*.geojson`). |
| **South Western Railway 2026 System Map** | Official Railway Reference | `https://swr.indianrailways.gov.in/swr-view/HQ/Head%20Quarter/1783491564202-FINAL%202026%20A1%20SYSTEM%20MAP.pdf` | Official Indian Railways / SWR public publication | Verified corridor topology, section lengths, and junctions (`FILE No SWR/W.571/SYSTEM MAP/2026`, `AS ON 01-04-2026`). |
| **CARTO Dark Matter Basemap** | Raster Map Tiles | `https://basemaps.cartocdn.com/` | CC BY 3.0 / ODbL (`© CARTO`, `© OpenStreetMap contributors`) | Background raster tiles for MapLibre GL JS Screen 1. |
| **MapLibre GL JS** | Map Engine | `https://github.com/maplibre/maplibre-gl-js` | BSD-3-Clause | Interactive 2D geographical railway map. |
| **Three.js** | 3D WebGL Engine | `https://github.com/mrdoob/three.js` | MIT | 3D driving simulator, PBR rolling stock, instanced track & scenery. |
| **Zustand** | State Management | `https://github.com/pmndrs/zustand` | MIT | Application and map state stores. |
| **vibe-train-sim** | Architecture & Audio Reference | `https://github.com/deadronos/vibe-train-sim` | MIT | Inspected for TypeScript Three.js railway loop & Web Audio synthesis architecture; adapted to our modular packages. |
| **Poly Haven (`gravel_stones`, `concrete_floor_02`, `sparse_grass`, `metal_plate`)** | 1K PBR Textures (Diffuse, Normal, Roughness) | `https://polyhaven.com/textures` | CC0 1.0 (Public Domain) | Ballast, concrete platforms/sleepers, Karnataka terrain, and weathered steel rails (`apps/web/public/textures/`). |
| **Procedural Rolling Stock & Audio** | 3D Models & Sound | In-house (`apps/web/src/sim/`) | Project MIT | Multi-part PBR WAP-7/WAP-4/WDP-4D & LHB coaches, 3D driver cab, and Web Audio horn/traction synthesizer (representative simulation models). |
