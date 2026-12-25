import { loadStock } from './sim/rollingStock.ts';
import { ControlSettings } from './sim/ControlSettings.ts';
import { drivingDesk, bindDesk, LocomotiveDashboard } from './sim/dashboard.ts';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import './styles.css';
import './mobile.css';
import {
  searchStations,
  type StationFeatureLike,
  type TrackFeatureLike,
} from '@railquest/railway-core';
import { journeyRoute, attachBengaluruPassingLine, buildConnectedRouteFromWaypoints } from '@railquest/track-engine';
import { SIMULATION_LOCOMOTIVES } from '@railquest/train-physics';
import {
  ARCHIVED_SERVICES,
  timetableLabel,
  SIMULATED_CORRIDOR_SERVICES,
  type ServiceCategory,
} from '@railquest/timetable-engine';
import { appStore } from './state/appStore.ts';
import { mapStore, type CorridorProvenance } from './state/mapStore.ts';
import {
  RailwaySimulator3D,
  type GraphicsQuality,
  type SimulatorTelemetry,
} from './sim/SimulatorScene.ts';

const services = [...ARCHIVED_SERVICES, ...SIMULATED_CORRIDOR_SERVICES];

function chooseService(id: string) {
  const service = services.find(candidate => candidate.id === id);
  if (!service) return;
  const store = appStore.getState();
  store.setSelectedService(service);
  store.setStartDistanceMeters(0);
  const loco = SIMULATION_LOCOMOTIVES.find(l => l.classCode === service.defaultLocoClass);
  if (loco) store.setSelectedLoco(loco);
}

const CORRIDOR_BOUNDS: [[number, number], [number, number]] = [
  [74.95, 12.88],
  [77.78, 15.42],
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function bootstrapCorridorData() {
  try {
    const [tracksRes, stationsRes, junctionsRes, provRes] = await Promise.all([
      fetch('/data/corridor/tracks.geojson'),
      fetch('/data/corridor/stations.geojson'),
      fetch('/data/corridor/junctions.geojson'),
      fetch('/data/corridor/provenance.json'),
    ]);
    if (!tracksRes.ok || !stationsRes.ok || !junctionsRes.ok || !provRes.ok) {
      throw new Error('Failed to load validated corridor GeoJSON datasets');
    }
    const [tracksFC, stationsFC, junctionsFC, provenance] = await Promise.all([
      tracksRes.json() as Promise<{ features: TrackFeatureLike[] }>,
      stationsRes.json() as Promise<{ features: StationFeatureLike[] }>,
      junctionsRes.json() as Promise<{ features: StationFeatureLike[] }>,
      provRes.json() as Promise<CorridorProvenance>,
    ]);

    const byCode = (code: string): [number, number] => {
      const st = stationsFC.features.find((s) => s.properties.stationCode === code);
      if (!st) throw new Error(`Required corridor anchor ${code} not found`);
      return st.geometry.coordinates;
    };

    const route = buildConnectedRouteFromWaypoints(
      'SBC_UBL_MAIN',
      'KSR Bengaluru – SSS Hubballi Main Corridor',
      tracksFC.features,
      stationsFC.features,
      [[77.568046, 12.9783992], byCode('YPR'), byCode('ASK'), byCode('UBL')]
    );

    // Nearby metro stations remain searchable on the map but are not railway calls.
    route.stations = route.stations.filter(st => st.stationCode && !['SRCS', 'SPGD'].includes(st.stationCode));
    attachBengaluruPassingLine(route, tracksFC.features);
    appStore.getState().setCorridorPayload({
      tracks: tracksFC.features,
      stations: stationsFC.features,
      junctions: junctionsFC.features,
      provenance,
      route,
    });

    mapStore.getState().setCorridorData({
      tracks: tracksFC.features,
      stations: stationsFC.features,
      junctions: junctionsFC.features,
      provenance,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    appStore.getState().setLoadError(msg);
  }
}

let activeMap: maplibregl.Map | null = null;
let activeSim: RailwaySimulator3D | null = null;
let activeKeyCleanup: (() => void) | null = null;

function cleanupActiveView() {
  if (activeMap) {
    activeMap.remove();
    activeMap = null;
  }
  if (activeSim) {
    activeSim.dispose();
    activeSim = null;
  }
  if (activeKeyCleanup) {
    activeKeyCleanup();
    activeKeyCleanup = null;
  }
}

function renderApp() {
  cleanupActiveView();
  const state = appStore.getState();
  const root = document.getElementById('app');
  if (!root) return;

  if (state.screen === 'MENU') renderMenuScreen(root);
  else if (state.screen === 'MAP') renderMapScreen(root);
  else if (state.screen === 'TRAINS') renderTrainsScreen(root);
  else if (state.screen === 'PREVIEW') renderPreviewScreen(root);
  else if (state.screen === 'SIMULATOR') renderSimulatorScreen(root);
  else if (state.screen === 'SETTINGS') renderSettingsScreen(root);
  else if (state.screen === 'ABOUT') renderAboutScreen(root);
}

function renderMenuScreen(root: HTMLElement) {
  const s = appStore.getState();
  const routeKm = s.route ? (s.route.totalLengthMeters / 1000).toFixed(1) : 'Loading...';
  root.innerHTML = `
    <div class="screen-shell home">
      <div class="menu-card">
        <div class="division">SOUTH WESTERN RAILWAY &nbsp; / &nbsp; KARNATAKA</div>
        <h1 class="hero-title">RAILQUEST <span>INDIA</span></h1>
        <div class="hero-sub">Bengaluru &nbsp;—&nbsp; Hubballi</div>
        <div class="route-summary">${routeKm} km connected route &nbsp; · &nbsp; ${s.stations.length} mapped station records</div>
        ${s.loadError ? `<div class="pending-notice" style="margin-top:12px;">Error: ${escapeHtml(s.loadError)}</div>` : ''}

        <div class="menu-grid">
          <button class="primary-btn" id="menu-start" type="button">Start Journey</button>
          <button class="secondary-btn" id="menu-map" type="button">Explore Railway Map</button>
          <button class="secondary-btn" id="menu-trains" type="button">Train Services</button>
          <button class="secondary-btn" id="menu-settings" type="button">Settings</button>
          <button class="secondary-btn" id="menu-about" type="button">About &amp; Provenance</button>
        </div>

        <div style="margin-top:24px;padding-top:14px;border-top:1px solid var(--panel-border);font-size:12px;color:var(--text-muted);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <span>© OpenStreetMap contributors · Simulated operations</span>
          <span>Graphics: ${s.graphicsQuality}</span>
        </div>
      </div>
    </div>
  `;

  document.getElementById('menu-start')!.addEventListener('click', () => {
    appStore.getState().setScreen('PREVIEW');
    renderApp();
  });
  document.getElementById('menu-map')!.addEventListener('click', () => {
    appStore.getState().setScreen('MAP');
    renderApp();
  });
  document.getElementById('menu-trains')!.addEventListener('click', () => {
    appStore.getState().setScreen('TRAINS');
    renderApp();
  });
  document.getElementById('menu-settings')!.addEventListener('click', () => {
    appStore.getState().setScreen('SETTINGS');
    renderApp();
  });
  document.getElementById('menu-about')!.addEventListener('click', () => {
    appStore.getState().setScreen('ABOUT');
    renderApp();
  });
}

function renderTrainsScreen(root: HTMLElement) {
  const s = appStore.getState();
  const categories: { id: ServiceCategory | 'ALL'; label: string }[] = [
    { id: 'ALL', label: 'All Corridor Services' },
    { id: 'BLR_ORIGINATING', label: 'Bengaluru-Originating' },
    { id: 'UBL_ORIGINATING', label: 'Hubballi-Originating' },
    { id: 'BLR_UBL_END_TO_END', label: 'Bengaluru–Hubballi' },
    { id: 'CORRIDOR_PASSING', label: 'Corridor-Passing' },
  ];

  const filtered =
    s.selectedCategory === 'ALL'
      ? services
      : services.filter((svc) => svc.category === s.selectedCategory);

  root.innerHTML = `
    <div class="screen-shell">
      <div class="menu-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <h2 style="font-size:22px;">Train Services</h2>
            <p style="font-size:12px;color:var(--text-muted);margin-top:4px;">
              Archive times cover endpoints only. All driving, rolling stock and traffic are simulated.
            </p>
          </div>
          <button class="secondary-btn" id="btn-back-menu" type="button">← Back to Menu</button>
        </div>

        <div class="actions-row" style="margin-top:16px;">
          ${categories
            .map(
              (c) => `
            <button class="action-btn ${s.selectedCategory === c.id ? 'active' : ''}" data-cat="${c.id}" type="button" style="${s.selectedCategory === c.id ? 'border-color:var(--accent-rail);color:#fff;' : ''}">
              ${escapeHtml(c.label)}
            </button>`
            )
            .join('')}
        </div>

        <div class="card-grid">
          ${filtered
            .map(
              (svc) => `
            <button type="button" class="service-card ${s.selectedService.id === svc.id ? 'selected' : ''}" data-svc-id="${svc.id}">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${escapeHtml(svc.serviceCode)}</strong>
                <span class="badge-sim">${svc.verificationStatus === "VERIFIED_OFFICIAL" ? "TAG 2023–24" : "SIMULATED"}</span>
              </div>
              <div style="font-size:15px;font-weight:700;">${escapeHtml(svc.serviceName)}</div>
              <div style="font-size:12px;color:var(--text-muted);">
                ${escapeHtml(svc.originName)} (${escapeHtml(svc.originCode)}) → ${escapeHtml(svc.destinationName)} (${escapeHtml(svc.destinationCode)})
              </div>
              <div style="font-size:11px;color:#cbd5e1;">${svc.operatingDaysLabel} · ${timetableLabel(svc)}</div>
              <div style="font-size:12px;">${escapeHtml(svc.summaryStops.join(' · '))}</div>
              <div style="font-size:11px;color:var(--accent-rail);">${escapeHtml(svc.defaultLocoClass)} · Simulation default</div>
            </button>`
            )
            .join('')}
        </div>

        <div style="margin-top:20px;display:flex;justify-content:flex-end;gap:12px;">
          <button class="primary-btn" id="btn-to-preview" type="button">Continue to Journey Preview →</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-back-menu')!.addEventListener('click', () => {
    appStore.getState().setScreen('MENU');
    renderApp();
  });
  document.getElementById('btn-to-preview')!.addEventListener('click', () => {
    appStore.getState().setScreen('PREVIEW');
    renderApp();
  });

  root.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const category = btn.dataset.cat as ServiceCategory | 'ALL';
      appStore.getState().setCategory(category);
      if (category !== 'ALL' && s.selectedService.category !== category) {
        const first = services.find(service => service.category === category);
        if (first) chooseService(first.id);
      }
      renderApp();
    });
  });

  root.querySelectorAll<HTMLElement>('[data-svc-id]').forEach((card) => {
    card.addEventListener('click', () => {
      chooseService(card.dataset.svcId!);
      root.querySelectorAll('[data-svc-id]').forEach(item => item.classList.toggle('selected', item === card));
    });
  });
}

function renderPreviewScreen(root: HTMLElement) {
  const s = appStore.getState();
  const svc = s.selectedService;
  const route = s.route && journeyRoute(s.route, svc.direction, svc.destinationCode);
  const routeKm = route ? (route.totalLengthMeters / 1000).toFixed(1) : '—';
  const stops = route?.stations.filter(st => st.stationCode &&
    st.distanceMeters < route.totalLengthMeters - 500) ?? [];

  root.innerHTML = `
    <div class="screen-shell">
      <div class="menu-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <h2 style="font-size:22px;">Journey Preview — ${escapeHtml(svc.serviceName)}</h2>
            <p style="font-size:12px;color:var(--text-muted);margin-top:4px;">
              ${svc.serviceCode} · ${svc.originCode} → ${svc.destinationCode} · ${routeKm} km · ${svc.operatingDaysLabel}
              <br>${timetableLabel(svc)} · ${svc.summaryStops.join(' → ')}
              <br>${svc.disclaimer}
            </p>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="secondary-btn" id="btn-prev-trains" type="button">Change Train</button>
            <button class="secondary-btn" id="btn-prev-menu" type="button">Menu</button>
          </div>
        </div>

        <div style="margin-top:18px;">
          <div style="font-size:13px;font-weight:600;margin-bottom:8px;">Locomotive · Simulation defaults</div>
          <div class="card-grid" style="margin-top:8px;">
            ${SIMULATION_LOCOMOTIVES.map(
              (loco) => `
              <button type="button" class="service-card ${s.selectedLoco.classCode === loco.classCode ? 'selected' : ''}" data-loco="${loco.classCode}">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong>${escapeHtml(loco.classCode)}</strong>
                  <span class="badge-sim">${escapeHtml(loco.dataOrigin)}</span>
                </div>
                <div style="font-size:12px;color:#cbd5e1;">${escapeHtml(loco.displayName)}</div>
                <div style="font-size:11px;color:var(--text-muted);">${loco.maxPowerKw} kW · ${loco.maxTractiveEffortKn} kN · Max ${loco.maxSpeedKmh} km/h</div>
              </button>`
            ).join('')}
          </div>
        </div>

        <div style="margin-top:18px;">
          <label>Passenger rake
            <select class="search-input" id="coach-type">
              <option value="LHB" ${s.coachType === 'LHB' ? 'selected' : ''}>LHB · Red & grey · AC three-tier</option>
              <option value="ICF" ${s.coachType === 'ICF' ? 'selected' : ''}>ICF · Indian Railways blue · Sleeper</option>
            </select>
          </label>
          <label for="start-station-select" style="font-size:13px;font-weight:600;display:block;margin-bottom:6px;">
            Starting station
          </label>
          <select id="start-station-select" class="search-input">
            ${stops
              .map(
                (st) =>
                  `<option value="${Math.round(st.distanceMeters)}" ${Math.abs(s.startDistanceMeters - st.distanceMeters) < 50 ? 'selected' : ''}>${escapeHtml(st.stationName)} ${st.stationCode ? `(${st.stationCode})` : ''} — ${(st.distanceMeters / 1000).toFixed(1)} km</option>`
              )
              .join('')}
          </select>
          <p class="journey-note">The origin start positions the full rake on connected track beyond the station. Scenery, block signals and secondary tracks outside the mapped passing section are simulated.</p>
        </div>

        <div style="margin-top:22px;display:flex;justify-content:flex-end;gap:12px;">
          <button class="primary-btn" id="btn-start-driving" type="button" ${!s.corridorLoaded ? 'disabled' : ''}>
            Start driving →
          </button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-prev-trains')!.addEventListener('click', () => {
    appStore.getState().setScreen('TRAINS');
    renderApp();
  });
  document.getElementById('btn-prev-menu')!.addEventListener('click', () => {
    appStore.getState().setScreen('MENU');
    renderApp();
  });

  root.querySelectorAll<HTMLElement>('[data-loco]').forEach((el) => {
    el.addEventListener('click', () => {
      const loco = SIMULATION_LOCOMOTIVES.find((l) => l.classCode === el.dataset.loco);
      if (loco) {
        appStore.getState().setSelectedLoco(loco);
        root.querySelectorAll('[data-loco]').forEach(item => item.classList.toggle('selected', item === el));
      }
    });
  });

  const rake = root.querySelector<HTMLSelectElement>('#coach-type')!;
  rake.onchange = () => appStore.getState().setCoachType(rake.value === 'ICF' ? 'ICF' : 'LHB');
  const startSel = document.getElementById('start-station-select') as HTMLSelectElement;
  startSel.addEventListener('change', () => {
    appStore.getState().setStartDistanceMeters(Number(startSel.value) || 0);
  });

  const start = root.querySelector<HTMLButtonElement>('#btn-start-driving')!;
  start.addEventListener('click', async () => {
    start.disabled = true;
    start.textContent = 'Loading rolling stock…';
    try { await loadStock(); }
    catch (error) {
      console.error(error);
      start.disabled = false;
      start.textContent = 'Model download failed · Retry';
      return;
    }
    if (!start.isConnected) return;
    appStore.getState().setStartDistanceMeters(Number(startSel.value) || 0);
    appStore.getState().setScreen('SIMULATOR');
    renderApp();
  });
}

function renderSettingsScreen(root: HTMLElement) {
  const s = appStore.getState();
  root.innerHTML = `
    <div class="screen-shell">
      <div class="menu-card" style="max-width:600px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h2>Settings</h2>
          <button class="secondary-btn" id="btn-set-back" type="button">← Back</button>
        </div>
        <div style="margin-top:20px;display:flex;flex-direction:column;gap:16px;">
          <div>
            <div style="font-size:13px;font-weight:600;margin-bottom:8px;">3D Graphics Quality</div>
            <div class="actions-row">
              ${(['LOW', 'MEDIUM', 'HIGH'] as GraphicsQuality[])
                .map(
                  (q) =>
                    `<button class="cab-btn ${s.graphicsQuality === q ? 'active' : ''}" data-qual="${q}" type="button">${q}</button>`
                )
                .join('')}
            </div>
          </div>
          <div>
            <div style="font-size:13px;font-weight:600;margin-bottom:8px;">Audio</div>
            <button class="cab-btn ${s.audioMuted ? '' : 'active'}" id="btn-toggle-mute" type="button">
              ${s.audioMuted ? 'Sound Muted (Click to Enable)' : 'Sound Enabled (Click to Mute)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  ControlSettings(root.querySelector('.menu-card')!);
  document.getElementById('btn-set-back')!.addEventListener('click', () => {
    appStore.getState().setScreen('MENU');
    renderApp();
  });
  root.querySelectorAll<HTMLButtonElement>('[data-qual]').forEach((b) => {
    b.addEventListener('click', () => {
      appStore.getState().setGraphicsQuality(b.dataset.qual as GraphicsQuality);
      renderApp();
    });
  });
  document.getElementById('btn-toggle-mute')!.addEventListener('click', () => {
    appStore.getState().setAudioMuted(!appStore.getState().audioMuted);
    renderApp();
  });
}

function renderAboutScreen(root: HTMLElement) {
  const s = appStore.getState();
  const prov = s.provenance;
  root.innerHTML = `
    <div class="screen-shell">
      <div class="menu-card" style="max-width:760px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h2>About &amp; Data Provenance</h2>
          <button class="secondary-btn" id="btn-about-back" type="button">← Back</button>
        </div>
        <div style="margin-top:16px;font-size:13px;line-height:1.65;color:#cbd5e1;display:flex;flex-direction:column;gap:10px;">
          <p><strong>RAILQUEST INDIA</strong> recreates the Bengaluru–Hubballi railway corridor in Karnataka using real OpenStreetMap railway alignments and official South Western Railway 2026 system topology.</p>
          <p><strong>Official Topology Reference:</strong> ${escapeHtml(prov?.sourceVerification.officialTopologySource.documentRef ?? 'SWR 2026 System Map')} (<span class="badge-verified">VERIFIED_OFFICIAL</span>)</p>
          <p><strong>Track &amp; Station Geometry:</strong> OpenStreetMap Overpass API (${escapeHtml(prov?.sourceVerification.geometrySource.license ?? 'ODbL 1.0')}) (<span class="badge-verified">VERIFIED_OPEN_DATA</span>)</p>
          <p>12079 / 12080 · <a href="https://rb.indianrailways.gov.in/uploads/directorate/coaching/TAG_2023-24/Janshatabdi_Exp.pdf">Indian Railways TAG 2023–24</a>. Other services, stock and operations use simulation defaults.</p>
          <p>WAP-7, WAP-4, WDP-4D, ICF and LHB models by <a href="https://factory.railisland.com/">Rail Island</a> (CC0). Cab and passenger interiors are representative.</p>
          <p>Menu photo · <a href="https://commons.wikimedia.org/wiki/File:Hool_SF_Express_with_HWH_WAP-7.jpg">Hool SF Express at Suri by ATRIYA MAZUMDAR</a>, resized and cropped under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Sky and materials by Poly Haven (CC0).</p>
        </div>
      </div>
    </div>
  `;
  document.getElementById('btn-about-back')!.addEventListener('click', () => {
    appStore.getState().setScreen('MENU');
    renderApp();
  });
}

function renderMapScreen(root: HTMLElement) {
  root.innerHTML = `
    <div class="layout">
      <div id="map" aria-label="Bengaluru to Hubballi Railway Map"></div>

      <aside class="sidebar" id="sidebar">
        <div class="brand">
          <div>
            <div class="brand-title">RAILQUEST INDIA</div>
            <div class="brand-subtitle">Bengaluru – Hubballi Corridor (SWR)</div>
          </div>
          <button class="close-btn" id="map-fold" aria-expanded="true" type="button">Hide</button>
          <button class="close-btn" id="btn-map-menu" type="button">Menu</button>
        </div>

        <div class="tabs">
          <button class="tab-btn active" id="tab-stations" type="button">Stations</button>
          <button class="tab-btn" id="tab-trains" type="button">Train Search</button>
        </div>

        <div id="panel-stations">
          <input
            id="station-search-input"
            class="search-input"
            type="search"
            placeholder="Search station name or code (e.g. SBC, UBL, ASK)..."
            aria-label="Search stations"
          />
          <div class="results-list" id="station-results" style="margin-top:8px;"></div>
        </div>

        <div id="panel-trains" style="display:none;">
          <input
            id="train-search-input"
            class="search-input"
            type="search"
            placeholder="Enter train number or name..."
            aria-label="Search train numbers"
          />
          <div id="train-matches"></div>
        </div>

        <div class="actions-row">
          <button class="action-btn" id="btn-fit-corridor" type="button">Fit Corridor</button>
          <button class="action-btn" id="btn-toggle-branches" type="button">Hide Branches</button>
          <button class="action-btn" id="btn-provenance" type="button">Sources &amp; Verification</button>
          <button class="action-btn" id="btn-map-drive" type="button" style="border-color:var(--accent-rail);color:#38bdf8;">Select Train →</button>
        </div>

        <div class="legend-bar">
          <div class="legend-item">
            <span class="swatch-line" style="background:#38bdf8;"></span>
            <span>Main Corridor &amp; Terminal Hub (OSM / SWR 2026)</span>
          </div>
          <div class="legend-item">
            <span class="swatch-line" style="background:#2dd4bf;"></span>
            <span>Connected Branch (e.g. BAW–HAS–ASK)</span>
          </div>
          <div class="legend-item">
            <span class="swatch-line" style="background:#f97316;"></span>
            <span>Incomplete / Disconnected Geometry (if any)</span>
          </div>
          <div id="corridor-stats" style="margin-top:4px;">Loading verified corridor dataset...</div>
        </div>
      </aside>

      <section class="detail-card" id="station-detail" style="display:none;"></section>
      <section class="provenance-modal" id="provenance-drawer" style="display:none;"></section>
    </div>
  `;

  const map = new maplibregl.Map({
    container: 'map',
    style: {
      version: 8,
      sources: {
        osmRaster: {
          type: 'raster',
          tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          tileSize: 256,
          attribution:
            '© OpenStreetMap contributors (ODbL) | South Western Railway 2026 System Map',
        },
      },
      layers: [
        { id: 'background', type: 'background', paint: { 'background-color': '#0b1220' } },
        {
          id: 'osm-base',
          type: 'raster',
          source: 'osmRaster',
          paint: {
            'raster-opacity': 0.55,
            'raster-brightness-max': 0.55,
            'raster-saturation': -0.5,
          },
        },
      ],
    },
    bounds: CORRIDOR_BOUNDS,
    fitBoundsOptions: { padding: 48 },
  });
  activeMap = map;
  const sidebar = document.getElementById('sidebar')!;
  const fold = document.getElementById('map-fold')!;
  function setCollapsed(collapsed: boolean) {
    sidebar.classList.toggle('folded', collapsed);
    sidebar.scrollTop = 0;
    fold.textContent = collapsed ? 'Search' : 'Hide';
    fold.setAttribute('aria-expanded', String(!collapsed));
  }
  fold.onclick = () => setCollapsed(!sidebar.classList.contains('folded'));

  map.addControl(new maplibregl.NavigationControl(), 'bottom-left');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

  document.getElementById('btn-map-menu')!.addEventListener('click', () => {
    appStore.getState().setScreen('MENU');
    renderApp();
  });
  document.getElementById('btn-map-drive')!.addEventListener('click', () => {
    appStore.getState().setScreen('TRAINS');
    renderApp();
  });

  const trainSearch = document.querySelector<HTMLInputElement>('#train-search-input')!;
  const matches = document.getElementById('train-matches')!;
  const showServices = () => {
    matches.replaceChildren();
    for (const svc of services) {
      const title = svc.serviceCode + ' · ' + svc.serviceName;
      if (!title.toLowerCase().includes(trainSearch.value.trim().toLowerCase())) continue;
      const button = document.createElement('button');
      button.className = 'result-item';
      button.textContent = title + ' · ' + timetableLabel(svc);
      button.onclick = () => {
        chooseService(svc.id);
        appStore.getState().setScreen('PREVIEW');
        renderApp();
      };
      matches.append(button);
    }
    if (!matches.childElementCount) matches.textContent = 'No matching services';
  };
  trainSearch.oninput = showServices;
  showServices();

  const tabStations = document.getElementById('tab-stations')!;
  const tabTrains = document.getElementById('tab-trains')!;
  const panelStations = document.getElementById('panel-stations')!;
  const panelTrains = document.getElementById('panel-trains')!;

  tabStations.addEventListener('click', () => {
    tabStations.classList.add('active');
    tabTrains.classList.remove('active');
    panelStations.style.display = 'block';
    panelTrains.style.display = 'none';
  });
  tabTrains.addEventListener('click', () => {
    tabTrains.classList.add('active');
    tabStations.classList.remove('active');
    panelTrains.style.display = 'block';
    panelStations.style.display = 'none';
  });

  document.getElementById('btn-fit-corridor')!.addEventListener('click', () => {
    if (fold.offsetWidth) setCollapsed(true);
    map.fitBounds(CORRIDOR_BOUNDS, { padding: 48, duration: 600 });
  });

  const btnToggleBranches = document.getElementById('btn-toggle-branches')!;
  btnToggleBranches.addEventListener('click', () => {
    const next = !mapStore.getState().showBranches;
    mapStore.getState().setShowBranches(next);
    btnToggleBranches.textContent = next ? 'Hide Branches' : 'Show Branches';
    if (map.getLayer('corridor-tracks-branch')) {
      map.setLayoutProperty('corridor-tracks-branch', 'visibility', next ? 'visible' : 'none');
    }
  });

  document.getElementById('btn-provenance')!.addEventListener('click', () => {
    const next = !mapStore.getState().showProvenanceDrawer;
    mapStore.getState().setShowProvenanceDrawer(next);
    renderProvenanceDrawer();
  });

  const stationSearchInput = document.getElementById('station-search-input') as HTMLInputElement;
  stationSearchInput.addEventListener('input', () => {
    mapStore.getState().setStationQuery(stationSearchInput.value);
    renderStationResults(map);
  });

  function renderStationResults(mapInstance: maplibregl.Map) {
    const container = document.getElementById('station-results')!;
    const { stations, stationQuery } = mapStore.getState();
    const matches = searchStations(stations, stationQuery).slice(0, 30);

    if (matches.length === 0) {
      container.innerHTML = `<div style="font-size:12px;color:#94a3b8;padding:6px;">No matching verified stations.</div>`;
      return;
    }

    container.innerHTML = matches
      .map((st) => {
        const code = st.properties.stationCode ?? '—';
        const jnClass = st.properties.isJunction ? 'junction' : '';
        return `
          <button class="result-item" data-osm-id="${escapeHtml(st.properties.osmId)}" type="button">
            <span>${escapeHtml(st.properties.stationName)}</span>
            <span class="station-code-pill ${jnClass}">${escapeHtml(code)}</span>
          </button>`;
      })
      .join('');

    container.querySelectorAll<HTMLButtonElement>('.result-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = stations.find((s) => s.properties.osmId === btn.dataset.osmId) ?? null;
        if (found) selectStation(found, mapInstance);
      });
    });
  }

  function selectStation(station: StationFeatureLike, mapInstance: maplibregl.Map) {
    mapStore.getState().setSelectedStation(station);
    if (fold.offsetWidth) {
      root.querySelector<HTMLInputElement>('#station-search-input')?.blur();
      setCollapsed(true);
    }
    mapInstance.flyTo({
      center: station.geometry.coordinates,
      zoom: Math.max(mapInstance.getZoom(), 11.5),
      duration: 600,
    });
    renderStationDetail();
  }

  function renderStationDetail() {
    const el = document.getElementById('station-detail')!;
    const st = mapStore.getState().selectedStation;
    if (!st) {
      el.style.display = 'none';
      return;
    }
    const [lon, lat] = st.geometry.coordinates;
    const p = st.properties;
    el.style.display = 'block';
    el.innerHTML = `
      <div class="detail-header">
        <div>
          <div style="font-size:15px;font-weight:700;">${escapeHtml(p.stationName)}</div>
          <div style="font-size:12px;color:#94a3b8;">
            Code: ${escapeHtml(p.stationCode ?? 'MISSING (not tagged in OSM)')}
            ${p.isJunction ? ' · <strong style="color:#f59e0b;">Junction</strong>' : ''}
          </div>
        </div>
        <button class="close-btn" id="btn-close-detail" type="button">✕</button>
      </div>
      <div class="meta-row"><span class="meta-label">Source Verification</span><span class="badge-verified">${escapeHtml(p.verificationStatus)}</span></div>
      <div class="meta-row"><span class="meta-label">Geometry Status</span><span>Connected to corridor</span></div>
      <div class="meta-row"><span class="meta-label">Coordinates</span><span>${lat.toFixed(5)}, ${lon.toFixed(5)}</span></div>
      <div class="meta-row"><span class="meta-label">OSM Element</span><span>${escapeHtml(p.osmId)}</span></div>
      <div class="meta-row"><span class="meta-label">Retrieved</span><span>${escapeHtml(p.retrievalDate.slice(0, 10))}</span></div>
      <div class="meta-row" style="border-bottom:none;"><span class="meta-label">Licence</span><span>${escapeHtml(p.license)}</span></div>
    `;
    document.getElementById('btn-close-detail')!.addEventListener('click', () => {
      mapStore.getState().setSelectedStation(null);
      renderStationDetail();
    });
  }

  function renderProvenanceDrawer() {
    const el = document.getElementById('provenance-drawer')!;
    const { showProvenanceDrawer, provenance } = mapStore.getState();
    if (!showProvenanceDrawer || !provenance) {
      el.style.display = 'none';
      return;
    }
    const sv = provenance.sourceVerification;
    const gv = provenance.geometryVerification;
    el.style.display = 'block';
    el.innerHTML = `
      <div class="detail-header">
        <strong>Source &amp; Geometry Verification</strong>
        <button class="close-btn" id="btn-close-prov" type="button">✕</button>
      </div>
      <p style="color:#cbd5e1;margin-bottom:6px;">
        <strong>Official Topology:</strong> ${escapeHtml(sv.officialTopologySource.sourceId)}
        (<span class="badge-verified">${escapeHtml(sv.officialTopologySource.verificationStatus)}</span>)<br/>
        <span style="color:#94a3b8;font-size:11px;">${escapeHtml(sv.officialTopologySource.documentRef)}</span>
      </p>
      <p style="color:#cbd5e1;margin-bottom:6px;">
        <strong>Track &amp; Station Geometry:</strong> ${escapeHtml(sv.geometrySource.sourceId)}
        (<span class="badge-verified">${escapeHtml(sv.geometrySource.verificationStatus)}</span>)<br/>
        <span style="color:#94a3b8;font-size:11px;">${escapeHtml(sv.geometrySource.license)} · Retrieved ${escapeHtml(sv.geometrySource.retrievalDate.slice(0, 10))}</span>
      </p>
      <p style="color:#94a3b8;font-size:11px;">
        Connected ways: ${gv.totalConnectedTrackWays} | Filtered disconnected: ${gv.filteredDisconnectedWays} | Stations: ${gv.totalStations} | Junctions: ${gv.totalJunctions}
      </p>
    `;
    document.getElementById('btn-close-prov')!.addEventListener('click', () => {
      mapStore.getState().setShowProvenanceDrawer(false);
      renderProvenanceDrawer();
    });
  }

  map.on('style.load', () => {
    const app = appStore.getState();
    if (!app.corridorLoaded || !app.provenance) return;

    map.addSource('corridor-tracks', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: app.tracks } as unknown as maplibregl.GeoJSONSourceSpecification['data'],
    });
    map.addSource('corridor-stations', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: app.stations } as unknown as maplibregl.GeoJSONSourceSpecification['data'],
    });
    map.addSource('corridor-junctions', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: app.junctions } as unknown as maplibregl.GeoJSONSourceSpecification['data'],
    });

    map.addLayer({
      id: 'corridor-tracks-branch',
      type: 'line',
      source: 'corridor-tracks',
      filter: ['==', ['get', 'corridorRole'], 'CONNECTED_BRANCH'],
      paint: {
        'line-color': '#2dd4bf',
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.8, 12, 3.5],
        'line-dasharray': [3, 2],
      },
    });
    map.addLayer({
      id: 'corridor-tracks-main',
      type: 'line',
      source: 'corridor-tracks',
      filter: ['!=', ['get', 'corridorRole'], 'CONNECTED_BRANCH'],
      paint: {
        'line-color': [
          'case',
          ['==', ['get', 'topologyConnected'], false],
          '#f97316',
          '#38bdf8',
        ],
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2.4, 12, 4.5],
      },
    });
    map.addLayer({
      id: 'corridor-stations-circle',
      type: 'circle',
      source: 'corridor-stations',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 3, 12, 6],
        'circle-color': '#e2e8f0',
        'circle-stroke-color': '#0f172a',
        'circle-stroke-width': 1.5,
      },
    });
    map.addLayer({
      id: 'corridor-junctions-circle',
      type: 'circle',
      source: 'corridor-junctions',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 5.5, 12, 8.5],
        'circle-color': '#f59e0b',
        'circle-stroke-color': '#0f172a',
        'circle-stroke-width': 2,
      },
    });
    map.addLayer({
      id: 'corridor-junctions-label',
      type: 'symbol',
      source: 'corridor-junctions',
      layout: {
        'text-field': ['coalesce', ['get', 'stationCode'], ['get', 'stationName']],
        'text-size': 11,
        'text-offset': [0, -1.2],
        'text-anchor': 'bottom',
      },
      paint: {
        'text-color': '#fde68a',
        'text-halo-color': '#0b1220',
        'text-halo-width': 1.5,
      },
    });

    const onStationClick = (e: maplibregl.MapLayerMouseEvent) => {
      const osmId = e.features?.[0]?.properties?.osmId;
      const found = mapStore.getState().stations.find((s) => s.properties.osmId === osmId);
      if (found) selectStation(found, map);
    };
    map.on('click', 'corridor-stations-circle', onStationClick);
    map.on('click', 'corridor-junctions-circle', onStationClick);

    const gv = app.provenance.geometryVerification;
    document.getElementById('corridor-stats')!.textContent =
      `${gv.totalConnectedTrackWays} track ways · ${gv.totalStations} stations · ${gv.totalJunctions} junctions`;
    renderStationResults(map);
  });
}

function renderSimulatorScreen(root: HTMLElement) {
  const s = appStore.getState();
  if (!s.route) {
    appStore.getState().setScreen('MENU');
    renderApp();
    return;
  }

  root.innerHTML = `
    <div class="sim-root">
      <div class="sim-canvas-host" id="sim-canvas-host"></div>

      <div id="journey-progress"></div>
      <div class="cab-topbar">
        <div class="cab-pill">
          <strong>${escapeHtml(s.selectedService.serviceCode)}</strong>
          <span>${escapeHtml(s.selectedLoco.classCode)} · ${s.coachType}</span>
          <span class="badge-sim">SIMULATED TRAFFIC &amp; SIGNALS</span>
        </div>
        <div class="cab-pill">
          <span><strong id="hud-current-st"></strong>Next: <strong id="hud-next-st">Loading...</strong> (<span id="hud-next-dist">—</span>)</span>
          <span id="hud-signal-wrap" style="display:flex;align-items:center;gap:6px;">
            Signal: <span class="sig-dot" id="hud-sig-dot" style="background:#22c55e;"></span>
            <strong id="hud-sig-text">GREEN</strong>
          </span>
          <span id="hud-limit"></span>
          <span id="traffic-gap"></span>
          <span>AI Trains: <strong id="hud-ai-count">0</strong></span>
          <button class="cab-btn" id="views" aria-expanded="false" aria-controls="camera-list">Camera</button>
          <button class="cab-btn" id="pause">Pause</button>
          <button class="cab-btn" id="btn-sim-exit" type="button">Exit</button>
        </div>
      </div>

      <div class="cab-hud">
        <div class="hud-panel">
          <div>
            <div class="speed-readout" id="hud-speed">0.0</div>
            <div style="font-size:10px;color:var(--text-muted);">KM/H (MAX <span id="hud-max-spd">110</span>)</div>
          </div>
          <div class="hud-metric">
            <span class="meta-label">Throttle</span>
            <span class="hud-metric-val" id="hud-throttle">N0</span>
          </div>
          <div class="hud-metric">
            <span class="meta-label">Brake Pipe</span>
            <span class="hud-metric-val" id="hud-bp">5.0 bar</span>
          </div>
          <div class="hud-metric">
            <span class="meta-label">Reverser</span>
            <span class="hud-metric-val" id="hud-rev">FWD</span>
          </div>
          <div class="hud-metric">
            <span class="meta-label">Distance</span>
            <span class="hud-metric-val" id="hud-dist">0.00 km</span>
          </div>
        </div>

        ${drivingDesk(s.selectedLoco.tractionType === 'ELECTRIC_AC')}
      </div>
    </div>
  `;

  const host = document.getElementById('sim-canvas-host')!;
  const sim = new RailwaySimulator3D(
    host,
    journeyRoute(s.route, s.selectedService.direction, s.selectedService.destinationCode),
    s.coachType === 'ICF' ? {...s.selectedLoco,coachMassTonnes:48,maxSpeedKmh:110} : s.selectedLoco,
    s.startDistanceMeters,
    s.graphicsQuality,
    s.audioMuted,
    s.coachType,
    (t: SimulatorTelemetry) => {
      const spd = document.getElementById('hud-speed');
      if (!spd) return;
      document.getElementById('hud-max-spd')!.textContent = String(t.maxSpeedKmh);
      LocomotiveDashboard(t);
      document.getElementById('journey-progress')!.style.width = (100 * t.distanceMeters / t.totalRouteMeters) + '%';
      spd.textContent = t.speedKmh.toFixed(1);
      document.getElementById('hud-throttle')!.textContent = `N${t.throttleNotch}`;
      document.getElementById('hud-bp')!.textContent = `${t.brakePipeBar.toFixed(1)} bar`;
      document.getElementById('hud-rev')!.textContent =
        t.reverser === 1 ? 'FWD' : t.reverser === -1 ? 'REV' : 'NEU';
      document.getElementById('hud-dist')!.textContent = `${(t.distanceMeters / 1000).toFixed(2)} km`;
      document.getElementById('hud-current-st')!.textContent = t.atStationName
        ? `At ${t.atStationName} · `
        : '';
      document.getElementById('hud-next-st')!.textContent = t.nextStationName;
      document.getElementById('hud-next-dist')!.textContent =
        t.nextStationDistanceMeters >= 1000
          ? `${(t.nextStationDistanceMeters / 1000).toFixed(2)} km`
          : `${Math.round(t.nextStationDistanceMeters)} m`;
      document.getElementById('hud-sig-text')!.textContent = t.nearestSignalAspect;
      document.getElementById('hud-sig-dot')!.style.background =
        t.nearestSignalAspect === 'RED'
          ? '#ef4444'
          : t.nearestSignalAspect === 'YELLOW'
            ? '#facc15'
            : '#22c55e';
      document.getElementById('traffic-gap')!.textContent = t.nearestAiDistanceMeters === null ? '' :
        'Nearest train ' + Math.round(t.nearestAiDistanceMeters) + ' m';
      document.getElementById('hud-ai-count')!.textContent = String(t.aiTrafficCount);
    }
  );
  activeSim = sim;
  activeKeyCleanup = bindDesk(sim,renderApp);
}

// Subscribe to corridor load completion so MENU/MAP updates automatically
appStore.subscribe((state, prev) => {
  if (state.corridorLoaded && !prev.corridorLoaded && state.screen !== 'SIMULATOR') {
    renderApp();
  }
});

renderApp();
void bootstrapCorridorData();
