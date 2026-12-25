import { wgs84ToLocalMetric, type LocalOrigin, type MetricPoint3D } from './projection.ts';
import type { StationFeatureLike, TrackFeatureLike } from '../../railway-core/src/index.ts';

export interface RouteStationStop {
  stationCode: string | null;
  stationName: string;
  osmId: string;
  isJunction: boolean;
  distanceMeters: number;
  position: MetricPoint3D;
  lon: number;
  lat: number;
}

export interface TrackSample {
  distanceMeters: number;
  position: MetricPoint3D;
  tangent: { x: number; y: number; z: number };
  right: { x: number; y: number; z: number };
  grade: number;
}

export interface CorridorRoute {
  id: string;
  name: string;
  origin: LocalOrigin;
  totalLengthMeters: number;
  points: MetricPoint3D[];
  cumulativeDistances: number[];
  stations: RouteStationStop[];
}

function dist3D(a: MetricPoint3D, b: MetricPoint3D): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

/**
 * Builds a continuous connected metric route along verified OSM track ways
 * from an ordered list of waypoint coordinates (e.g. SBC -> YPR -> TK -> ASK -> UBL)
 * using Dijkstra shortest-path on the actual OSM rail graph.
 */
export function buildConnectedRouteFromWaypoints(
  id: string,
  name: string,
  tracks: readonly TrackFeatureLike[],
  stations: readonly StationFeatureLike[],
  waypointsLonLat: readonly [number, number][]
): CorridorRoute {
  if (waypointsLonLat.length < 2) {
    throw new Error('At least 2 waypoints are required to build a route');
  }

  const origin: LocalOrigin = {
    lon: waypointsLonLat[0]![0],
    lat: waypointsLonLat[0]![1],
  };

  // Build undirected metric graph from connected OSM track ways
  const nodeKey = (lon: number, lat: number) => `${lon.toFixed(6)},${lat.toFixed(6)}`;
  const nodeCoords = new Map<string, [number, number]>();
  const nodeMetric = new Map<string, MetricPoint3D>();
  const adj = new Map<string, { to: string; len: number }[]>();

  const ensureNode = (lon: number, lat: number): string => {
    const k = nodeKey(lon, lat);
    if (!nodeCoords.has(k)) {
      nodeCoords.set(k, [lon, lat]);
      nodeMetric.set(k, wgs84ToLocalMetric(lon, lat, origin, 0));
      adj.set(k, []);
    }
    return k;
  };

  for (const w of tracks) {
    if (w.properties.topologyConnected === false) continue;
    const coords = w.geometry.coordinates;
    for (let i = 0; i < coords.length - 1; i++) {
      const [lonA, latA] = coords[i]!;
      const [lonB, latB] = coords[i + 1]!;
      const kA = ensureNode(lonA, latA);
      const kB = ensureNode(lonB, latB);
      if (kA === kB) continue;
      const len = dist3D(nodeMetric.get(kA)!, nodeMetric.get(kB)!);
      adj.get(kA)!.push({ to: kB, len });
      adj.get(kB)!.push({ to: kA, len });
    }
  }

  // Compute connected components so we only route on the primary corridor component
  const compOf = new Map<string, number>();
  const compSize = new Map<number, number>();
  let compId = 0;
  for (const start of nodeMetric.keys()) {
    if (compOf.has(start)) continue;
    const cid = compId++;
    const q = [start];
    compOf.set(start, cid);
    let count = 0;
    while (q.length > 0) {
      const u = q.pop()!;
      count++;
      for (const e of adj.get(u) ?? []) {
        if (!compOf.has(e.to)) {
          compOf.set(e.to, cid);
          q.push(e.to);
        }
      }
    }
    compSize.set(cid, count);
  }

  let mainComp = 0;
  let maxCompSize = -1;
  for (const [cid, sz] of compSize.entries()) {
    if (sz > maxCompSize) {
      maxCompSize = sz;
      mainComp = cid;
    }
  }

  const findNearestNode = (lon: number, lat: number): string => {
    const target = wgs84ToLocalMetric(lon, lat, origin, 0);
    let bestKey = '';
    let bestDist = Infinity;
    for (const [k, pt] of nodeMetric.entries()) {
      if (compOf.get(k) !== mainComp) continue;
      const d = dist3D(target, pt);
      if (d < bestDist) {
        bestDist = d;
        bestKey = k;
      }
    }
    if (!bestKey) {
      throw new Error('Track graph is empty');
    }
    return bestKey;
  };

  const dijkstra = (startKey: string, endKey: string): string[] => {
    const dist = new Map<string, number>([[startKey, 0]]);
    const prev = new Map<string, string>();
    const visited = new Set<string>();
    // Simple binary heap priority queue
    const heap: { k: string; d: number }[] = [{ k: startKey, d: 0 }];
    const push = (item: { k: string; d: number }) => {
      heap.push(item);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p]!.d <= heap[i]!.d) break;
        [heap[p], heap[i]] = [heap[i]!, heap[p]!];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0]!;
      const last = heap.pop()!;
      if (heap.length > 0) {
        heap[0] = last;
        let i = 0;
        while (true) {
          let s = i;
          const l = 2 * i + 1;
          const r = 2 * i + 2;
          if (l < heap.length && heap[l]!.d < heap[s]!.d) s = l;
          if (r < heap.length && heap[r]!.d < heap[s]!.d) s = r;
          if (s === i) break;
          [heap[i], heap[s]] = [heap[s]!, heap[i]!];
          i = s;
        }
      }
      return top;
    };

    while (heap.length > 0) {
      const { k: u, d: du } = pop();
      if (visited.has(u)) continue;
      visited.add(u);
      if (u === endKey) break;
      for (const edge of adj.get(u) ?? []) {
        if (visited.has(edge.to)) continue;
        const alt = du + edge.len;
        if (alt < (dist.get(edge.to) ?? Infinity)) {
          dist.set(edge.to, alt);
          prev.set(edge.to, u);
          push({ k: edge.to, d: alt });
        }
      }
    }

    const path: string[] = [];
    let cur: string | undefined = endKey;
    while (cur !== undefined) {
      path.push(cur);
      if (cur === startKey) break;
      cur = prev.get(cur);
    }
    if (path[path.length - 1] !== startKey) {
      throw new Error(`No connected OSM track path between ${startKey} and ${endKey}`);
    }
    path.reverse();
    return path;
  };

  const fullKeys: string[] = [];
  for (let i = 0; i < waypointsLonLat.length - 1; i++) {
    const a = findNearestNode(waypointsLonLat[i]![0], waypointsLonLat[i]![1]);
    const b = findNearestNode(waypointsLonLat[i + 1]![0], waypointsLonLat[i + 1]![1]);
    const seg = dijkstra(a, b);
    if (i > 0) seg.shift();
    fullKeys.push(...seg);
  }

  const points: MetricPoint3D[] = fullKeys.map((k) => nodeMetric.get(k)!);
  const cumulativeDistances: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += dist3D(points[i - 1]!, points[i]!);
    cumulativeDistances.push(total);
  }

  // Project stations within 450m of the route onto their closest route arc-length
  const routeStations: RouteStationStop[] = [];
  for (const st of stations) {
    const [lon, lat] = st.geometry.coordinates;
    const p = wgs84ToLocalMetric(lon, lat, origin, 0);
    let bestD = Infinity;
    let bestS = 0;
    for (let i = 0; i < points.length; i += 2) {
      const d = dist3D(p, points[i]!);
      if (d < bestD) {
        bestD = d;
        bestS = cumulativeDistances[i]!;
      }
    }
    if (bestD <= 450) {
      routeStations.push({
        stationCode: st.properties.stationCode,
        stationName: st.properties.stationName,
        osmId: st.properties.osmId,
        isJunction: st.properties.isJunction,
        distanceMeters: bestS,
        position: p,
        lon,
        lat,
      });
    }
  }
  routeStations.sort((a, b) => a.distanceMeters - b.distanceMeters);

  return {
    id,
    name,
    origin,
    totalLengthMeters: total,
    points,
    cumulativeDistances,
    stations: routeStations,
  };
}

/**
 * Samples position, unit tangent, unit right vector, and grade at distance `s` (m)
 * along a CorridorRoute, with optional lateral offset (positive = right of track).
 */
export function sampleRouteAtDistance(
  route: CorridorRoute,
  distanceMeters: number,
  lateralOffsetMeters = 0
): TrackSample {
  const s = Math.max(0, Math.min(route.totalLengthMeters, distanceMeters));
  const dists = route.cumulativeDistances;
  const pts = route.points;

  let lo = 0;
  let hi = dists.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (dists[mid]! <= s) lo = mid;
    else hi = mid;
  }

  const d0 = dists[lo]!;
  const d1 = dists[hi]!;
  const span = Math.max(1e-6, d1 - d0);
  const t = Math.max(0, Math.min(1, (s - d0) / span));

  const p0 = pts[lo]!;
  const p1 = pts[hi]!;

  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;
  const len = Math.max(1e-6, Math.hypot(dx, dy, dz));

  const tx = dx / len;
  const ty = dy / len;
  const tz = dz / len;

  // Right vector = tangent x up(0,1,0) = (-tz, 0, tx) normalized
  const rLen = Math.max(1e-6, Math.hypot(-tz, tx));
  const rx = -tz / rLen;
  const rz = tx / rLen;

  const px = p0.x + dx * t + rx * lateralOffsetMeters;
  const py = p0.y + dy * t;
  const pz = p0.z + dz * t + rz * lateralOffsetMeters;

  return {
    distanceMeters: s,
    position: { x: px, y: py, z: pz },
    tangent: { x: tx, y: ty, z: tz },
    right: { x: rx, y: 0, z: rz },
    grade: ty,
  };
}
