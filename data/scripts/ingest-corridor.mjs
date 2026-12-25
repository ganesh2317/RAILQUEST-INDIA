/**
 * Reproducible Corridor Data Ingestion Script (Phase 1)
 *
 * Queries OpenStreetMap via Overpass API for railway tracks, stations, and junctions
 * along the verified South Western Railway Bengaluru–Hubballi corridor sections
 * (per SWR 2026 System Map, FILE No SWR/W.571/SYSTEM MAP/2026, AS ON 01-04-2026).
 *
 * Usage: node data/scripts/ingest-corridor.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const RETRIEVAL_DATE = new Date().toISOString();
const OVERPASS_ENDPOINTS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

/**
 * Verified SWR Corridor Sections (from SWR 2026 System Map)
 * Each section has a tight bounding box around its verified alignment so we
 * never blindly dump unrelated tracks from a giant Karnataka-wide box.
 */
const CORRIDOR_SECTIONS = [
  {
    sectionId: 'BLR_TERMINAL_HUB',
    sectionName: 'Bengaluru Terminal & Bypass Network (SBC / YPR / BNC / BYPL / KJM / SMVB / YNK)',
    swrRouteKm: null,
    bbox: [12.93, 77.48, 13.13, 77.72],
    corridorRole: 'TERMINAL_HUB',
  },
  {
    sectionId: 'SBC_TK',
    sectionName: 'KSR Bengaluru (SBC) – Chikbanavar (BAW) – Tumakuru (TK)',
    swrRouteKm: 69.41,
    bbox: [12.96, 77.05, 13.38, 77.58],
    corridorRole: 'MAIN_LINE',
  },
  {
    sectionId: 'TK_ASK',
    sectionName: 'Tumakuru (TK) – Sampige Road (SPGR) – Arsikere Jn (ASK)',
    swrRouteKm: 95.97,
    bbox: [13.20, 76.22, 13.42, 77.15],
    corridorRole: 'MAIN_LINE',
  },
  {
    sectionId: 'ASK_RRB',
    sectionName: 'Arsikere Jn (ASK) – Kadur (DRU) – Birur Jn (RRB)',
    swrRouteKm: 45.34,
    bbox: [13.28, 75.92, 13.65, 76.30],
    corridorRole: 'MAIN_LINE',
  },
  {
    sectionId: 'RRB_JRU',
    sectionName: 'Birur Jn (RRB) – Chikjajur Jn (JRU)',
    swrRouteKm: 68.29,
    bbox: [13.58, 75.94, 14.15, 76.24],
    corridorRole: 'MAIN_LINE',
  },
  {
    sectionId: 'JRU_DVG_HRR',
    sectionName: 'Chikjajur Jn (JRU) – Davangere (DVG) – Harihar (HRR)',
    swrRouteKm: 59.09,
    bbox: [14.10, 75.80, 14.55, 76.18],
    corridorRole: 'MAIN_LINE',
  },
  {
    sectionId: 'HRR_RNR_HVR',
    sectionName: 'Harihar (HRR) – Ranibennur (RNR) – Haveri (HVR)',
    swrRouteKm: 55.82,
    bbox: [14.50, 75.35, 14.84, 75.88],
    corridorRole: 'MAIN_LINE',
  },
  {
    sectionId: 'HVR_UBL',
    sectionName: 'Haveri (HVR) – Karajgi (KJG) – SSS Hubballi Jn (UBL)',
    swrRouteKm: 75.08,
    bbox: [14.76, 75.08, 15.38, 75.46],
    corridorRole: 'MAIN_LINE',
  },
  {
    sectionId: 'BAW_HAS_ASK',
    sectionName: 'Chikbanavar (BAW) – Kunigal (KIGL) – Hassan (HAS) – Arsikere (ASK) Alternate',
    swrRouteKm: 212.57,
    bbox: [12.88, 76.05, 13.34, 77.52],
    corridorRole: 'CONNECTED_BRANCH',
  },
];

async function queryOverpass(ql) {
  let lastErr;
  for (let round = 0; round < 2; round++) {
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            'Accept': 'application/json',
            'User-Agent': 'RAILQUEST-INDIA/0.1.0 (Bengaluru-Hubballi Corridor Research)',
          },
          body: `data=${encodeURIComponent(ql)}`,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} from ${endpoint}`);
        }
        const text = await res.text();
        if (text.trim().startsWith('<')) {
          throw new Error(`XML/HTML error response from ${endpoint}`);
        }
        return JSON.parse(text);
      } catch (err) {
        lastErr = err;
        console.warn(`Overpass attempt failed (${endpoint}): ${err.message}`);
        await new Promise((r) => setTimeout(r, 2000 * (round + 1)));
      }
    }
  }
  throw lastErr;
}

function buildSectionQuery(section) {
  const b = section.bbox.join(',');
  return `[out:json][timeout:60];(way["railway"="rail"]["service"!~"yard|spur|siding"](${b});node["railway"~"^(station|halt|junction)$"](${b}););out geom;`;
}

function pointKey(lon, lat) {
  return `${lon.toFixed(6)},${lat.toFixed(6)}`;
}

/**
 * Keep only track ways that belong to the largest connected rail components
 * touching verified Bengaluru or Hubballi anchor coordinates, eliminating
 * disconnected industrial/unrelated fragments.
 */
function filterConnectedTracks(wayFeatures, stationFeatures) {
  // Build adjacency graph of endpoints
  const adj = new Map();
  const addEdge = (a, b, idx) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push({ to: b, idx });
    adj.get(b).push({ to: a, idx });
  };

  wayFeatures.forEach((f, idx) => {
    const coords = f.geometry.coordinates;
    if (coords.length < 2) return;
    // Connect every consecutive vertex key? Connecting endpoints + shared nodes via nodeIds is even cleaner!
    const nodes = f.properties._nodeIds;
    for (let i = 0; i < nodes.length - 1; i++) {
      addEdge(String(nodes[i]), String(nodes[i + 1]), idx);
    }
  });

  // Find anchor nodes near SBC (12.978, 77.571) and UBL (15.345, 75.148)
  const anchors = [
    { name: 'SBC', lat: 12.9781, lon: 77.5714 },
    { name: 'UBL', lat: 15.3455, lon: 75.1484 },
  ];

  const seedNodes = new Set();
  for (const f of wayFeatures) {
    const coords = f.geometry.coordinates;
    const nodes = f.properties._nodeIds;
    for (let i = 0; i < coords.length; i++) {
      const [lon, lat] = coords[i];
      for (const a of anchors) {
        if (Math.hypot(lat - a.lat, lon - a.lon) < 0.03) {
          seedNodes.add(String(nodes[i]));
        }
      }
    }
  }

  const visitedNodes = new Set();
  const visitedWays = new Set();
  const queue = Array.from(seedNodes);
  for (const n of queue) visitedNodes.add(n);

  while (queue.length > 0) {
    const cur = queue.shift();
    const neighbors = adj.get(cur) || [];
    for (const edge of neighbors) {
      visitedWays.add(edge.idx);
      if (!visitedNodes.has(edge.to)) {
        visitedNodes.add(edge.to);
        queue.push(edge.to);
      }
    }
  }

  const connected = [];
  const disconnected = [];
  wayFeatures.forEach((f, idx) => {
    const cleanProps = { ...f.properties };
    delete cleanProps._nodeIds;
    f.properties = cleanProps;
    if (visitedWays.has(idx)) {
      f.properties.topologyConnected = true;
      connected.push(f);
    } else {
      f.properties.topologyConnected = false;
      disconnected.push(f);
    }
  });

  // Keep stations within ~1.5 km of connected track vertices
  const trackPoints = [];
  for (const f of connected) {
    for (const [lon, lat] of f.geometry.coordinates) {
      trackPoints.push([lon, lat]);
    }
  }

  const nearStations = stationFeatures.filter((st) => {
    const [slon, slat] = st.geometry.coordinates;
    for (let i = 0; i < trackPoints.length; i += 3) {
      const [tlon, tlat] = trackPoints[i];
      if (Math.abs(slat - tlat) < 0.015 && Math.abs(slon - tlon) < 0.015) {
        return true;
      }
    }
    return false;
  });

  return { connected, disconnectedCount: disconnected.length, nearStations };
}

function classifySection(coords) {
  const [lon, lat] = coords[Math.floor(coords.length / 2)];
  for (const s of CORRIDOR_SECTIONS) {
    const [minLat, minLon, maxLat, maxLon] = s.bbox;
    if (lat >= minLat && lat <= maxLat && lon >= minLon && lon <= maxLon) {
      return s;
    }
  }
  return CORRIDOR_SECTIONS[0];
}

async function main() {
  console.log('Querying Overpass API section-by-section for verified Bengaluru–Hubballi SWR corridor...');
  const cacheDir = path.resolve('data/.osm-cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const elementMap = new Map();
  for (const sec of CORRIDOR_SECTIONS) {
    const cacheFile = path.join(cacheDir, `${sec.sectionId}.json`);
    let data;
    if (fs.existsSync(cacheFile)) {
      console.log(`  Using cached ${sec.sectionId}...`);
      data = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    } else {
      console.log(`  Fetching ${sec.sectionId} (${sec.sectionName})...`);
      const ql = buildSectionQuery(sec);
      data = await queryOverpass(ql);
      fs.writeFileSync(cacheFile, JSON.stringify(data));
      await new Promise((r) => setTimeout(r, 800));
    }
    for (const el of data.elements || []) {
      elementMap.set(`${el.type}/${el.id}`, el);
    }
  }
  const osmData = { elements: Array.from(elementMap.values()) };
  console.log(`Received ${osmData.elements.length} unique OSM elements across ${CORRIDOR_SECTIONS.length} sections.`);

  const nodeMap = new Map();
  const rawWays = [];
  const rawStations = [];

  for (const el of osmData.elements) {
    if (el.type === 'node') {
      nodeMap.set(el.id, el);
      if (el.tags && el.tags.railway && ['station', 'halt', 'junction'].includes(el.tags.railway)) {
        rawStations.push(el);
      }
    } else if (el.type === 'way' && el.nodes && el.nodes.length >= 2) {
      rawWays.push(el);
    }
  }

  const wayFeatures = [];
  for (const w of rawWays) {
    const coords = [];
    const nodeIds = [];
    if (Array.isArray(w.geometry) && w.geometry.length >= 2) {
      for (let i = 0; i < w.geometry.length; i++) {
        const pt = w.geometry[i];
        coords.push([pt.lon, pt.lat]);
        nodeIds.push(w.nodes[i] ?? `${pt.lon},${pt.lat}`);
      }
    } else {
      for (const nid of w.nodes) {
        const n = nodeMap.get(nid);
        if (n) {
          coords.push([n.lon, n.lat]);
          nodeIds.push(nid);
        }
      }
    }
    if (coords.length < 2) continue;
    const sec = classifySection(coords);
    const tags = w.tags || {};
    wayFeatures.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: coords },
      properties: {
        osmId: `way/${w.id}`,
        osmType: 'way',
        name: tags.name || tags['name:en'] || sec.sectionName,
        sectionId: sec.sectionId,
        corridorRole: sec.corridorRole,
        gauge: tags.gauge || null,
        electrified: tags.electrified || null,
        maxspeed: tags.maxspeed || null,
        usage: tags.usage || null,
        verificationStatus: 'VERIFIED_OPEN_DATA',
        sourceId: 'OSM',
        retrievalDate: RETRIEVAL_DATE,
        license: 'ODbL 1.0 (© OpenStreetMap contributors)',
        _nodeIds: nodeIds,
      },
    });
  }

  const stationFeatures = [];
  const seenStationKeys = new Set();
  for (const st of rawStations) {
    const tags = st.tags || {};
    const name = tags['name:en'] || tags.name || null;
    if (!name) continue;
    const code = tags.ref || tags['railway:ref'] || null;
    const dedupKey = `${code || name}_${st.lat.toFixed(3)}_${st.lon.toFixed(3)}`;
    if (seenStationKeys.has(dedupKey)) continue;
    seenStationKeys.add(dedupKey);

    const isJunction =
      tags.railway === 'junction' ||
      tags.junction === 'yes' ||
      /\bjn\b|\bjunction\b/i.test(name);

    stationFeatures.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [st.lon, st.lat] },
      properties: {
        osmId: `node/${st.id}`,
        stationCode: code ? String(code).toUpperCase() : null,
        stationName: name,
        railwayType: tags.railway,
        isJunction,
        verificationStatus: 'VERIFIED_OPEN_DATA',
        sourceId: 'OSM',
        retrievalDate: RETRIEVAL_DATE,
        license: 'ODbL 1.0 (© OpenStreetMap contributors)',
      },
    });
  }

  const { connected, disconnectedCount, nearStations } = filterConnectedTracks(
    wayFeatures,
    stationFeatures
  );

  const junctionFeatures = nearStations.filter((s) => s.properties.isJunction);
  const onlyStations = nearStations;

  const outDir = path.resolve('data/corridor');
  fs.mkdirSync(outDir, { recursive: true });

  const tracksFC = { type: 'FeatureCollection', features: connected };
  const stationsFC = { type: 'FeatureCollection', features: onlyStations };
  const junctionsFC = { type: 'FeatureCollection', features: junctionFeatures };

  const tracksJson = JSON.stringify(tracksFC);
  const stationsJson = JSON.stringify(stationsFC, null, 2);
  const junctionsJson = JSON.stringify(junctionsFC, null, 2);

  fs.writeFileSync(path.join(outDir, 'tracks.geojson'), tracksJson);
  fs.writeFileSync(path.join(outDir, 'stations.geojson'), stationsJson);
  fs.writeFileSync(path.join(outDir, 'junctions.geojson'), junctionsJson);

  const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

  const provenance = {
    schemaVersion: '1.0.0',
    corridor: 'Bengaluru–Hubballi (South Western Railway)',
    retrievalDate: RETRIEVAL_DATE,
    sourceVerification: {
      officialTopologySource: {
        sourceId: 'SWR_SYSTEM_MAP_2026',
        documentRef: 'FILE No SWR/W.571/SYSTEM MAP/2026, PCEO DRG. NO. SM/2026 (AS ON 01-04-2026)',
        verificationStatus: 'VERIFIED_OFFICIAL',
        isAuthoritative: true,
        isLicensed: true,
        isCurrent: true,
      },
      geometrySource: {
        sourceId: 'OSM',
        license: 'ODbL 1.0 (© OpenStreetMap contributors)',
        verificationStatus: 'VERIFIED_OPEN_DATA',
        isAuthoritative: true,
        isLicensed: true,
        retrievalDate: RETRIEVAL_DATE,
      },
    },
    geometryVerification: {
      totalConnectedTrackWays: connected.length,
      filteredDisconnectedWays: disconnectedCount,
      totalStations: onlyStations.length,
      totalJunctions: junctionFeatures.length,
      note: 'Geometry connectivity validated by graph traversal from SBC & UBL anchors. Valid GeoJSON does not promote OSM records to INDEPENDENTLY_VERIFIED without per-segment field/official cross-check.',
    },
    files: {
      'tracks.geojson': { sha256: sha256(tracksJson), features: connected.length },
      'stations.geojson': { sha256: sha256(stationsJson), features: onlyStations.length },
      'junctions.geojson': { sha256: sha256(junctionsJson), features: junctionFeatures.length },
    },
  };

  fs.writeFileSync(path.join(outDir, 'provenance.json'), JSON.stringify(provenance, null, 2));
  console.log(
    `Saved corridor datasets: ${connected.length} connected track ways (${disconnectedCount} disconnected filtered), ${onlyStations.length} stations, ${junctionFeatures.length} junctions.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
