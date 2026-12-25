# Third-Party Asset & Code Register

Every external library, dataset, and reference used in RAILQUEST INDIA is recorded below with its source URL, licence, and attribution requirements.

| Name | Type | Source URL | Licence | Usage in RAILQUEST INDIA |
| :--- | :--- | :--- | :--- | :--- |
| **OpenStreetMap** | Geospatial Railway Data | `https://www.openstreetmap.org/` | ODbL 1.0 (`© OpenStreetMap contributors`) | Verified Bengaluru–Hubballi railway track ways, stations, and junctions (`data/corridor/*.geojson`). |
| **South Western Railway 2026 System Map** | Official Railway Reference | `https://swr.indianrailways.gov.in/swr-view/HQ/Head%20Quarter/1783491564202-FINAL%202026%20A1%20SYSTEM%20MAP.pdf` | Official Indian Railways / SWR public publication | Verified corridor topology, section lengths, and junctions (`FILE No SWR/W.571/SYSTEM MAP/2026`, `AS ON 01-04-2026`). |
| **OpenStreetMap Standard** | Raster Map Tiles | https://tile.openstreetmap.org/ | © OpenStreetMap contributors, [ODbL and tile terms](https://www.openstreetmap.org/copyright) | Background raster tiles for MapLibre GL JS Screen 1. |
| **MapLibre GL JS** | Map Engine | `https://github.com/maplibre/maplibre-gl-js` | BSD-3-Clause | Interactive 2D geographical railway map. |
| **Three.js** | 3D WebGL Engine | `https://github.com/mrdoob/three.js` | MIT | 3D driving simulator, PBR rolling stock, instanced track & scenery. |
| **Zustand** | State Management | `https://github.com/pmndrs/zustand` | MIT | Application and map state stores. |
| **vibe-train-sim** | Architecture & Audio Reference | `https://github.com/deadronos/vibe-train-sim` | MIT | Inspected for TypeScript Three.js railway loop & Web Audio synthesis architecture; adapted to our modular packages. |
| **Poly Haven (`gravel_stones`, `concrete_floor_02`, `sparse_grass`, `metal_plate`)** | 1K PBR Textures (Diffuse, Normal, Roughness) | `https://polyhaven.com/textures` | CC0 1.0 (Public Domain) | Ballast, concrete platforms/sleepers, Karnataka terrain, and weathered steel rails (`apps/web/public/textures/`). |
| **Procedural Rolling Stock & Audio** | 3D Models & Sound | In-house (`apps/web/src/sim/`) | Original project work | Multi-part PBR WAP-7/WAP-4/WDP-4D & LHB coaches, 3D driver cab, and Web Audio horn/traction synthesizer (representative simulation models). |
| Hool SF Express with HWH WAP-7 | Menu photograph | [ATRIYA MAZUMDAR, Suri, 2017](https://commons.wikimedia.org/wiki/File:Hool_SF_Express_with_HWH_WAP-7.jpg) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Resized, recompressed and cropped in the menu. The adapted photograph remains CC BY-SA 4.0. |
| Kloofendal 48d Partly Cloudy (Pure Sky) | Panorama | [Poly Haven](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | [CC0](https://polyhaven.com/license) | Tonemapped JPEG resized to 3072 × 1536 for the scene background. |
| Canopy | Foliage | Original procedural artwork | Original project work | Seeded branching and leaf clusters baked into a transparent 512 px WebP. |
| Jan Shatabdi Express | Historical service facts | [Indian Railways, Trains at a Glance 2023–24](https://rb.indianrailways.gov.in/uploads/directorate/coaching/TAG_2023-24/Janshatabdi_Exp.pdf) | Factual reference only | Daily 12079 Bengaluru 06:00 to Hubballi 13:00 and 12080 Hubballi 13:40 to Bengaluru 21:15 IST. Intermediate timings, assigned locomotives and formations are missing. |
| Three-phase operating instructions | Cab layout reference | [Cab overview and Panel A](https://st2.indiarailinfo.com/kjfdsuiemjvcya0/0/3/4/7/1572347/16526793/3pha10040366.pdf) | Reference only | Representative desk controls. No manual pages or drawings distributed. |

The supplied visual board guided modelling. All meshes and synthesized sounds are built locally. The four services SIM-EXP-01, SIM-EXP-02, SIM-PASS-03 and SIM-CORR-04 are simulation defaults. The two historical services use the same simulated rolling stock and traffic.

The Bengaluru departure anchor at 77.568046° E, 12.9783992° N is an existing OSM track node chosen to avoid two yard reversals. The parallel demonstration follows connected OSM ways 372083785, 826105516, 55135357 and 645645107 over chainage 525–1655 m. Outside that section and on return journeys the second track is a simulation offset. Neither the path nor the departure point represents an assigned operational platform.
