# Gameplay & Application Screens

## Playing on a phone

Select **Start Journey**, choose a service, review the locomotive and coaches, then tap **Start driving**. Rotate the phone during a journey to switch layouts.

- Tap **Power +** to accelerate and **Power −** to reduce power. Use **Brake +** to apply the train brake and **Release** to release both brakes. After an emergency stop, tap **Reset** at zero speed.
- Hold **Horn** to sound it. Tap **More** for the three sliders, lights, reverser, doors and other switches. Electric locomotives also have a pantograph switch.
- Tap the current camera name to switch views. Drag the scenery to look around or pinch to zoom. In the cab, drag a lever vertically to operate it.
- Tap **Pause** to resume, restart or leave the journey. Switching away from the browser pauses driving.
- On the map, tap **Hide** for more space and **Search** to reopen the panel.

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

## Driving guide

From **Start Journey** select WAP-7, WAP-4 or WDP-4D and either the blue ICF sleeper or red LHB AC three-tier rake. The formation is a simulation choice. The starting point leaves room behind the locomotive for every coach. To drive in the reverse direction over the whole corridor choose the return service in **Train Services**.

Start in forward at N0. Increase power with W. Bring power to zero before changing direction. D applies the train brake in quarters. A eases it one step. Allow the pipe to recover to about 5 bar before expecting power. Space latches emergency braking and a second press resets it. Release both normal brakes with F. The independent brake acts on locomotive mass only, so a heavy rake takes longer to stop.

| Default | Operation |
| --- | --- |
| W / S or up / down | Raise / lower power, N0–N8 |
| D / A or right / left | Apply / ease train brake |
| Q / E | Apply / ease locomotive brake |
| F | Release both normal brakes |
| Space | Apply / reset emergency |
| R / N | Cycle forward, neutral, reverse / select neutral at rest |
| H (hold) | Horn |
| L / T / G | Headlights / rear markers / cab light |
| Shift+V | Wipers |
| X | Open / close coach doors at zero speed and power |
| Y | Lower / raise pantograph at zero power on electrics |
| Z | Toggle sanding to raise the simulated adhesion ceiling at high demand |
| C / V | Cycle views / return to Chase |
| B | Move to a new trackside post on the other side |
| M | Hide / restore dashboard |
| Esc | Pause / resume |

Use the three sliders for precise brake and power settings. In **Cab (1)** select **Controls** to show the sliders. Drag up or scroll up on a 3D handle to increase its setting. Drag or scroll down to reduce it. From left to right the handles operate power, train brake (red) and independent locomotive brake. The four buttons below the speakers toggle headlights, wipers, cab light and direction. From back to front, the four buttons on the desk between the levers control sand, doors, tail lights and emergency braking. Hover to identify each control. The left display shows traction and the right display shows braking. The analogue dials show brake pipe pressure and the two brake commands.

The WDP-4D starts with wet glass. **Wet glass** dims the sky and adds simulated droplets. **Shift+V** sweeps the blades and clears their arcs. **M** hides the overlay for a clear view. Drag outside the handles to look around or scroll to zoom.

The power display reads delivered kN. Amber and red signals use simulated advisory limits of 45 and 0 km/h. Green shows the vehicle limit, capped at 110 km/h with ICF. The driver handles timetable stops. Automatic emergency protection covers the route boundary and same-line traffic ahead.

### Cameras

Open the amber view selector in the top bar to choose a camera. The menu closes after selection.

| Key | View | Operation |
| --- | --- | --- |
| 1 | Cab | Look through the windscreen over working gauges |
| 2 | Chase | Follow from behind. Set distance and height under Pause |
| 3 | Front | Look back at the nose from just ahead |
| 4 | Trackside | Stationary viewpoint pans as the train passes. Press B to relocate |
| 5 | Side | Follow the locomotive and leading coaches broadside |
| 6 | Aerial | See the rake and alignment from above |
| 7 | Free | Drag to orbit, right-drag to pan, wheel to dolly, I/K forward/back, J/U left/right, O/P up/down |
| 8 | Passenger | Look from a seat in the first coach. ICF has window bars |

Drag to pan or orbit in the other views and scroll to adjust field of view. Free flight is independent of train movement. V returns to the train if it leaves the rendered track window.

**Settings → Keyboard controls** lets you choose a command and press its new key. Duplicates swap bindings. Arrow keys remain driving shortcuts. **Pause** freezes player and AI updates and audio. It includes camera adjustments, keyboard bindings, graphics, mute, restart, map and main menu. Graphics changes apply resolution, shadow and track detail on resume. Restart for the full preset including anti-aliasing and material maps.
