# Gameplay & Application Screens

## Screen 1: Main Railway Map
- Interactive MapLibre GL JS geographical map centered on the Bengaluru–Hubballi corridor (Karnataka, India).
- Displays verified railway alignments (never straight lines between cities; incomplete geometry is explicitly styled/labelled as incomplete).
- Displays station markers, names, railway junctions, supported track sections, and live/scheduled simulation train markers.
- Supports zoom, pan, station search, train number search, service selection, and source/verification status inspection.

## Screen 2: Train Selection
- Lists verified Indian Railway services intersecting the Bengaluru–Hubballi corridor:
  - Bengaluru-originating trains
  - Hubballi-originating trains
  - Bengaluru–Hubballi end-to-end trains
  - Corridor-passing trains (originating/terminating beyond Bengaluru or Hubballi)
- Displays train number, name, origin, destination, operating days, intermediate stops, scheduled arrival/departure, verified route length, locomotive class (when verified), coach formation (when verified), and source verification badge.

## Screen 3: Train Information
- Displays full train identity, route map preview, ordered station sequence, timetable, train configuration, locomotive/coach details, and data-source references.
- Allows selecting an available simulation locomotive configuration without falsely claiming it is the real assigned locomotive unless verified.

## Screen 4: 3D Driving Simulator
- Three.js PBR 3D environment: Indian locomotives, passenger coaches, broad-gauge tracks (`1.676 m`), sleepers, ballast, stations, platforms, bridges, tunnels, terrain, trees, buildings, sky, weather, and time-of-day.
- Locomotives, bogies, and coaches follow the 3D track splines with accurate orientation.

## Screen 5: Driver Cabin
- Interactive cockpit controls: Throttle, Reverser (when safely stopped), Service Brake, Emergency Brake, Horn, Headlights, Wipers, Camera switching.
- Dashboard instruments: Speed, Target Speed, Brake Pressure, Throttle Position, Train Direction, Distance, Next Station, Journey Progress.
- Representative simulation cabins are clearly labelled as such unless locomotive-specific cabin references are verified.
