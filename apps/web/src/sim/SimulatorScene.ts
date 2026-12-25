import * as THREE from 'three';
import { landscape } from './landscape.ts';
import { fittings, batchParts } from './details.ts';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BROAD_GAUGE_METERS,
  sampleRouteAtDistance,
  type CorridorRoute,
} from '@railquest/track-engine';
import {
  PHYSICS_FIXED_DT_SECONDS,
  SIMULATION_LOCOMOTIVES,
  createInitialPhysicsState,
  stepTrainPhysics,
  type LocomotiveSimSpec,
  type TrainPhysicsState,
} from '@railquest/train-physics';
import {
  SimulatedTrafficEngine,
  type SignalAspect,
} from '@railquest/timetable-engine';
import { vehicle, lengthMeters, type CoachType, createLocomotiveMesh } from './rollingStock.ts';
import { createCorridorPbrMaterials, type PbrMaterialSet } from './pbrMaterials.ts';
import { createDriverCabinRig, type DriverCabinRig } from './cabin.ts';
import { TrainAudioEngine } from './audio.ts';

import { CameraManager, passengerBay, type CameraMode } from './CameraManager.ts';
import { TrainController } from './TrainController.ts';
export type { CameraMode } from './CameraManager.ts';
export type GraphicsQuality = 'LOW' | 'MEDIUM' | 'HIGH';

export interface SimulatorTelemetry {
  speedLimit: number;
  effort: number;
  independentBrake: number;
  horn: boolean;
  tail: boolean;
  desk: boolean;
  sanding: boolean;
  doorsOpen: boolean;
  pantographUp: boolean;
  speedKmh: number;
  maxSpeedKmh: number;
  throttleNotch: number;
  reverser: -1 | 0 | 1;
  serviceBrake: number;
  emergencyBrake: boolean;
  brakePipeBar: number;
  distanceMeters: number;
  totalRouteMeters: number;
  nextStationName: string;
  nextStationDistanceMeters: number;
  nearestSignalAspect: SignalAspect;
  cameraMode: CameraMode;
  headlightsOn: boolean;
  wipersOn: boolean;
  aiTrafficCount: number;
  nearestAiDistanceMeters: number | null;
  atStationName: string | null;
  collisionWarning: boolean;
}

function makeStationBoardTexture(name: string, code: string | null): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(name.slice(0, 22), 256, 76);
  ctx.font = 'bold 28px monospace';
  ctx.fillText(code ? `[ ${code} ]` : 'SWR CORRIDOR', 256, 126);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function placeObjectOnTrack(
  obj: THREE.Object3D,
  route: CorridorRoute,
  distanceMeters: number,
  lateralOffsetMeters: number,
  reverseFacing = false
): void {
  const s = sampleRouteAtDistance(route, distanceMeters, lateralOffsetMeters);
  const rear = sampleRouteAtDistance(route, distanceMeters - 7, lateralOffsetMeters).position;
  const front = sampleRouteAtDistance(route, distanceMeters + 7, lateralOffsetMeters).position;
  obj.position.set(s.position.x, s.position.y + 0.245, s.position.z);
  obj.rotation.y = Math.atan2(rear.x - front.x, rear.z - front.z) + (reverseFacing ? Math.PI : 0);
}

/**
 * Generates a rolling Karnataka Deccan plateau heightfield that stays flat
 * along the railway embankment corridor and rises into hills/fields further out.
 */
function buildKarnatakaTerrainGeometry(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(5200, 5200, 120, 120);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const distFromCenter = Math.hypot(x, z);
    // Keep inner 80m corridor flat for trackbed & stations, roll gently beyond
    const blend = Math.max(0, Math.min(1, (distFromCenter - 450) / 600));
    const hill =
      (Math.sin(x * 0.0045) * Math.cos(z * 0.0042) * 115 +
        Math.sin(x * 0.012 + z * 0.009) * 5.5 +
        Math.cos(x * 0.025) * 1.8) *
      blend;
    pos.setY(i, -0.32 + Math.max(-1.5, hill));
  }
  geo.computeVertexNormals();
  return geo;
}

export class RailwaySimulator3D {
  private container: HTMLElement;
  private route: CorridorRoute;
  private locoSpec: LocomotiveSimSpec;
  private quality: GraphicsQuality;
  private readonly lowPixelRatio = window.matchMedia('(pointer: coarse)').matches ? 1 : 0.6;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private pbr: PbrMaterialSet;
  private pmremRT: THREE.WebGLRenderTarget | null = null;

  private audio = new TrainAudioEngine();
  private traffic: SimulatedTrafficEngine;

  private physicsState: TrainPhysicsState;
  readonly controller = new TrainController();
  private controls = this.controller.state;
  readonly cameras: CameraManager;
  private get cameraMode() { return this.cameras.mode; }
  private bay: THREE.Group;
  private tail = true;
  private doorPose = 0;
  private collectorPose = 1;
  private coachPitch: number;
  private locoLength: number;
  private horn = false;
  private lastSignal?: SignalAspect;
  private paused = false;
  private deskLight: THREE.Object3D;
  private headlightsOn = true;
  private wipersOn = false;
  private wiperPhase = 0;

  private playerLoco: ReturnType<typeof createLocomotiveMesh>;
  private cabRig: DriverCabinRig;
  private playerCoaches: ReturnType<typeof vehicle>[] = [];
  private aiMeshes = new Map<string, {
    loco: ReturnType<typeof vehicle>;
    coaches: ReturnType<typeof vehicle>[];
  }>();

  private trackWindowGroup = new THREE.Group();
  private lastTrackWindowCenter = -99999;

  private signalMeshes = new Map<string, THREE.MeshBasicMaterial>();
  private groundPlane: THREE.Mesh;

  private animFrameId = 0;
  private lastTimeMs = 0;
  private accumulatorSec = 0;
  private onTelemetry: (t: SimulatorTelemetry) => void;
  private disposed = false;

  constructor(
    container: HTMLElement,
    route: CorridorRoute,
    locoSpec: LocomotiveSimSpec,
    startDistanceMeters: number,
    quality: GraphicsQuality,
    muted: boolean,
    coachType: CoachType,
    onTelemetry: (t: SimulatorTelemetry) => void
  ) {
    this.container = container;
    this.route = route;
    this.locoSpec = locoSpec;
    this.bay = passengerBay(coachType === 'ICF');
    this.coachPitch = lengthMeters[coachType];
    this.locoLength = lengthMeters[locoSpec.classCode];
    this.quality = quality;
    this.audio.initialize(muted);
    this.onTelemetry = onTelemetry;

    // A full rake must fit on connected track even at the origin.
    startDistanceMeters = Math.max(route.passingLine ? 760 : locoSpec.coachCount * this.coachPitch + 12, startDistanceMeters);
    this.physicsState = createInitialPhysicsState(startDistanceMeters);
    this.pbr = createCorridorPbrMaterials(quality === 'LOW');

    this.traffic = new SimulatedTrafficEngine(
      route.totalLengthMeters,
      route.stations.map((st) => ({
        stationName: st.stationName,
        distanceMeters: st.distanceMeters,
      })),
      2000
    );
    this.traffic.spawnDefaultCorridorTraffic(startDistanceMeters);

    // WebGL Renderer with ACES Filmic Tone Mapping & preset pixel ratio
    this.renderer = new THREE.WebGLRenderer({
      antialias: quality === 'HIGH',
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, quality === 'HIGH' ? 2 : quality === 'MEDIUM' ? 1.25 : this.lowPixelRatio)
    );
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = quality === 'HIGH';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = quality === 'LOW' ? THREE.LinearToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    container.appendChild(this.renderer.domElement);

    // Scene, Physical Sky & PMREM Environment Reflections
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(
      '#cbd5e1',
      quality === 'LOW' ? 0.0007 : 0.00038
    );

    const sky = new THREE.TextureLoader().load('/textures/sky.jpg');
    sky.colorSpace = THREE.SRGBColorSpace;
    sky.mapping = THREE.EquirectangularReflectionMapping;
    this.scene.background = sky;
    this.scene.backgroundIntensity = 1.35;
    const sunVec = new THREE.Vector3(120, 180, 90).normalize();

    if (quality === 'HIGH') {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.pmremRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.pmremRT.texture;
      pmrem.dispose();
    }

    this.camera = new THREE.PerspectiveCamera(
      58,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.15,
      3200
    );

    // Physically based sunlight + sky/ground hemisphere
    const hemi = new THREE.HemisphereLight('#eef6ff', '#d2b998', 1.75);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight('#fff7ed', 2.4);
    this.sunLight.position.copy(sunVec).multiplyScalar(220);
    this.sunLight.castShadow = quality !== 'LOW';
    const shadowRes = quality === 'HIGH' ? 2048 : 1024;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 520;
    const d = 55;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Rolling Karnataka terrain with Poly Haven PBR texture
    this.groundPlane = new THREE.Mesh(buildKarnatakaTerrainGeometry(), this.pbr.terrain);
    this.groundPlane.receiveShadow = true;
    this.scene.add(this.groundPlane);

    this.scene.add(this.trackWindowGroup);

    // Player locomotive + 3D Driver Cabin rig + full player consist
    this.playerLoco = createLocomotiveMesh(this.locoSpec);
    this.cabRig = createDriverCabinRig(locoSpec.classCode);
    this.cabRig.group.visible = false;
    this.playerLoco.group.add(this.cabRig.group);
    this.scene.add(this.playerLoco.group);

    for (let i = 0; i < this.locoSpec.coachCount; i++) {
      const coach = vehicle(coachType);
      this.scene.add(coach.group);
      this.playerCoaches.push(coach);
    }
    this.playerCoaches.at(-1)!.lights('lampRed',true);

    // AI traffic trains using identical detailed rolling stock
    for (const ai of this.traffic.aiTrains) {
      const aiSpec =
        SIMULATION_LOCOMOTIVES.find((l) => l.classCode === ai.locoClass) ??
        SIMULATION_LOCOMOTIVES[0]!;
      const aiLoco = createLocomotiveMesh(aiSpec);
      aiLoco.headlightBeam.visible = false;
      this.scene.add(aiLoco.group);
      const coaches: ReturnType<typeof vehicle>[] = [];
      for (let c = 0; c < Math.round((ai.trainLengthMeters - 21) / 24); c++) {
        const cm = vehicle('LHB');
        this.scene.add(cm.group);
        coaches.push(cm);
      }
      coaches.at(-1)?.lights('lampRed',true);
      this.aiMeshes.set(ai.id, { loco: aiLoco, coaches });
    }

    this.cameras = new CameraManager(this.camera, this.renderer.domElement);
    this.deskLight = this.cabRig.group.getObjectByName('deskLight')!;
    this.scene.add(this.bay);
    this.bindCabControls();
    this.setRain(locoSpec.classCode === 'WDP-4D');
    this.rebuildTrackWindow(startDistanceMeters);
    this.resizeObserver.observe(container);
    this.lastTimeMs = performance.now();
    this.loop(this.lastTimeMs);
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth;
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private resizeObserver = new ResizeObserver(() => this.handleResize());

  private rebuildTrackWindow(centerMeters: number): void {
    this.lastTrackWindowCenter = centerMeters;
    this.releaseMeshes(this.trackWindowGroup, true);
    this.trackWindowGroup.clear();
    this.signalMeshes.clear();

    const halfWin = this.quality === 'LOW' ? 640 : this.quality === 'HIGH' ? 1800 : 1050;
    const startM = Math.max(0, Math.floor((centerMeters - halfWin) / 54) * 54);
    const endM = Math.min(this.route.totalLengthMeters, centerMeters + halfWin);

    const oheMastMat = new THREE.MeshStandardMaterial({
      color: '#64748b',
      roughness: 0.45,
      metalness: 0.78,
    });
    const wireMat = new THREE.MeshBasicMaterial({ color: '#1e293b' });
    const foliage = new THREE.TextureLoader().load('/textures/canopy.webp');
    foliage.colorSpace = THREE.SRGBColorSpace;
    const leaf = new THREE.MeshStandardMaterial({
      map: foliage, alphaTest: 0.46, side: THREE.DoubleSide, roughness: 1,
    });
    const rockMat = new THREE.MeshStandardMaterial({ color: '#78716c', roughness: 0.95 });

    this.trackWindowGroup.add(landscape(this.route, startM, endM, this.quality === 'LOW'));
    const stepM = this.quality === 'LOW' ? 6 : 4;
    const segCount = Math.max(1, Math.floor((endM - startM) / stepM));

    // Render Main UP (0m) & Parallel DN (+4.8m) Broad-Gauge Tracks with PBR Ballast, Concrete Sleepers, and Steel Rails
    for (const trackOffset of [0, 4.8]) {
      const ballastGeo = new THREE.BoxGeometry(3.5, 0.28, stepM + 0.45);
      const ballastInst = new THREE.InstancedMesh(ballastGeo, this.pbr.ballast, segCount);
      ballastInst.receiveShadow = true;

      const railGeo = new THREE.BoxGeometry(0.09, 0.17, stepM + 0.25);
      const leftRailInst = new THREE.InstancedMesh(railGeo, this.pbr.metal, segCount);
      const rightRailInst = new THREE.InstancedMesh(railGeo, this.pbr.metal, segCount);

      const wireGeo = new THREE.BoxGeometry(0.025, 0.025, stepM + 0.25);
      const contactWireInst = new THREE.InstancedMesh(wireGeo, wireMat, segCount);
      const catenaryWireInst = new THREE.InstancedMesh(wireGeo, wireMat, segCount);

      const dummy = new THREE.Object3D();
      const halfGauge = BROAD_GAUGE_METERS / 2;

      for (let i = 0; i < segCount; i++) {
        const s = startM + (i + 0.5) * stepM;
        const sample = sampleRouteAtDistance(this.route, s, trackOffset);
        dummy.position.set(sample.position.x, sample.position.y - 0.06, sample.position.z);
        dummy.lookAt(
          sample.position.x + sample.tangent.x * 10,
          sample.position.y + sample.tangent.y * 10 - 0.06,
          sample.position.z + sample.tangent.z * 10
        );
        dummy.updateMatrix();
        ballastInst.setMatrixAt(i, dummy.matrix);

        // Contact & Catenary OHE wires
        dummy.position.set(sample.position.x, sample.position.y + 5.55, sample.position.z);
        dummy.updateMatrix();
        contactWireInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(sample.position.x, sample.position.y + 6.35, sample.position.z);
        dummy.updateMatrix();
        catenaryWireInst.setMatrixAt(i, dummy.matrix);

        // Left & Right broad-gauge steel rails
        for (const [inst, sign] of [
          [leftRailInst, -1],
          [rightRailInst, 1],
        ] as const) {
          dummy.position.set(
            sample.position.x + sample.right.x * halfGauge * sign,
            sample.position.y + 0.16,
            sample.position.z + sample.right.z * halfGauge * sign
          );
          dummy.lookAt(
            dummy.position.x + sample.tangent.x * 10,
            dummy.position.y + sample.tangent.y * 10,
            dummy.position.z + sample.tangent.z * 10
          );
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
      }
      this.trackWindowGroup.add(
        ballastInst,
        leftRailInst,
        rightRailInst,
        contactWireInst,
        catenaryWireInst
      );

      // PSC Concrete Sleepers
      const sleeperStep = this.quality === 'LOW' ? 2.0 : 0.9;
      const sleeperCount = Math.floor((endM - startM) / sleeperStep);
      const sleeperInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(2.65, 0.15, 0.25),
        this.pbr.concrete,
        sleeperCount
      );
      sleeperInst.receiveShadow = true;
      for (let i = 0; i < sleeperCount; i++) {
        const s = startM + i * sleeperStep;
        const sample = sampleRouteAtDistance(this.route, s, trackOffset);
        dummy.position.set(sample.position.x, sample.position.y + 0.05, sample.position.z);
        dummy.lookAt(
          sample.position.x + sample.tangent.x * 10,
          sample.position.y + sample.tangent.y * 10 + 0.05,
          sample.position.z + sample.tangent.z * 10
        );
        dummy.updateMatrix();
        sleeperInst.setMatrixAt(i, dummy.matrix);
      }
      this.trackWindowGroup.add(sleeperInst);
    }

    // OHE Portal Masts + Cantilever Arms + Multi-cluster Karnataka Vegetation + Granite Rocks
    const mastStep = 54;
    const mastCount = Math.max(1, Math.floor((endM - startM) / mastStep));
    const mastInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.24, 7.2, 0.24),
      oheMastMat,
      mastCount
    );
    const armInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(3.2, 0.14, 0.14),
      oheMastMat,
      mastCount
    );
    const trees = new THREE.InstancedMesh(new THREE.PlaneGeometry(10, 10), leaf, mastCount * 12);
    trees.castShadow = true;
    const rockInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.4, 0),
      rockMat,
      mastCount * 2
    );

    const dummy = new THREE.Object3D();
    for (let i = 0; i < mastCount; i++) {
      const s = startM + i * mastStep;
      dummy.scale.setScalar(1);
      const sample = sampleRouteAtDistance(this.route, s, -2.5);
      dummy.position.set(sample.position.x, sample.position.y + 3.4, sample.position.z);
      dummy.lookAt(
        sample.position.x + sample.tangent.x * 10,
        sample.position.y + sample.tangent.y * 10 + 3.4,
        sample.position.z + sample.tangent.z * 10
      );
      dummy.updateMatrix();
      mastInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(
        sample.position.x + sample.right.x * 1.4,
        sample.position.y + 6.1,
        sample.position.z + sample.right.z * 1.4
      );
      dummy.updateMatrix();
      armInst.setMatrixAt(i, dummy.matrix);

      // Multi-layered Karnataka trees (4 per 54m)
      for (let t = 0; t < 4; t++) {
        const idx = i * 4 + t;
        const side = t % 2 === 0 ? -1 : 1;
        const latOff = side * (12 + (((s / 54) * 13 + t * 19) % 19));
        const ts = sampleRouteAtDistance(this.route, s + t * 12, latOff);
        const scale = 0.68 + ((s / 54 + t) % 5) * 0.17;
        dummy.position.set(ts.position.x, ts.position.y + 5 * scale - 0.32, ts.position.z);
        dummy.scale.setScalar(scale);
        for (let face = 0; face < 3; face++) {
          dummy.rotation.set(0, s + t + face * Math.PI / 3, 0);
          dummy.updateMatrix();
          trees.setMatrixAt(idx * 3 + face, dummy.matrix);
        }
      }

      // Lineside granite outcrops
      for (let r = 0; r < 2; r++) {
        const rIdx = i * 2 + r;
        const latOff = (r === 0 ? -1 : 1) * (10 + ((i * 7 + r * 5) % 14));
        const rs = sampleRouteAtDistance(this.route, s + r * 24, latOff);
        dummy.position.set(rs.position.x, rs.position.y + 0.3, rs.position.z);
        dummy.rotation.set(i * 0.5, r * 1.2, 0.3);
        dummy.scale.set(1.3, 0.65, 1.1);
        dummy.updateMatrix();
        rockInst.setMatrixAt(rIdx, dummy.matrix);
      }
    }
    this.trackWindowGroup.add(
      mastInst,
      armInst,
      trees,
      rockInst
    );

    // Stations: Textured PBR Platform, Yellow Tactile Edge, Canopy Pillars, Station Building, Nameboard
    const tactileMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.7 });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: '#1e3a8a',
      roughness: 0.45,
      metalness: 0.35,
    });
    const buildingMat = new THREE.MeshStandardMaterial({ color: '#e7e5e4', roughness: 0.85 });

    for (const st of this.route.stations) {
      if (st.distanceMeters < startM - 250 || st.distanceMeters > endM + 250) continue;
      if (!st.stationCode) continue;
      const sample = sampleRouteAtDistance(this.route, st.distanceMeters, -5.6);

      const platGroup = new THREE.Group();
      platGroup.position.set(sample.position.x, sample.position.y, sample.position.z);
      platGroup.lookAt(
        sample.position.x - sample.tangent.x * 10,
        sample.position.y - sample.tangent.y * 10,
        sample.position.z - sample.tangent.z * 10
      );

      const platform = new THREE.Group();
      const slab = fittings(platform);
      for (let offset = -114; offset < 120; offset += 12) {
        const distance = st.distanceMeters + offset;
        if (distance < 0 || distance > this.route.totalLengthMeters) continue;
        const tile = slab(this.pbr.concrete, 0, 0, 0, 5.6, 1.1, 12.15);
        placeObjectOnTrack(tile, this.route, distance, -5.6);
        tile.position.y = 0.5;
        const stripe = slab(tactileMat, 0, 0, 0, 0.22, 0.025, 12.15);
        placeObjectOnTrack(stripe, this.route, distance, -3.14);
        stripe.position.y = 1.07;
      }
      batchParts(platform);
      this.trackWindowGroup.add(platform);
      const furnish = fittings(platGroup);
      for (let z = -25; z < 30; z += 10) {
        furnish(canopyMat, 0.7, 1.58, z, 0.56, 0.11, 2.3);
        furnish(canopyMat, 0.42, 1.82, z, 0.09, 0.54, 2.3);
        for (const leg of [-0.9, 0.9]) furnish(oheMastMat, 0.7, 1.31, z + leg, 0.3, 0.55, 0.15);
        furnish(buildingMat, 1, 4.42, z, 0.16, 0.12, 2.8);
      }

      // Platform canopy + steel support pillars
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.22, 68), canopyMat);
      canopy.position.set(0, 4.6, 0);
      canopy.castShadow = true;
      platGroup.add(canopy);

      for (let pz = -28; pz <= 28; pz += 14) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.6, 8), oheMastMat);
        col.position.set(0, 2.8, pz);
        platGroup.add(col);
      }

      // Station building
      const bldg = new THREE.Mesh(new THREE.BoxGeometry(5.5, 4.2, 28), buildingMat);
      bldg.position.set(-4.6, 2.6, 0);
      bldg.castShadow = true;
      platGroup.add(bldg);

      // Classic Indian Railways yellow-and-black station nameboard
      const boardMat = new THREE.MeshBasicMaterial({
        map: makeStationBoardTexture(st.stationName, st.stationCode),
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.4, 4.6), boardMat);
      board.position.set(1.6, 2.9, 14);
      platGroup.add(board);

      batchParts(platGroup);
      this.trackWindowGroup.add(platGroup);
    }

    // Simulated 3-Aspect Colour-Light Signals
    const headMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4 });
    for (const sig of this.traffic.signals) {
      if (sig.distanceMeters < startM || sig.distanceMeters > endM) continue;
      const sample = sampleRouteAtDistance(this.route, sig.distanceMeters, -2.35);
      const sigGroup = new THREE.Group();
      sigGroup.position.set(sample.position.x, sample.position.y, sample.position.z);
      sigGroup.lookAt(
        sample.position.x - sample.tangent.x * 10,
        sample.position.y - sample.tangent.y * 10,
        sample.position.z - sample.tangent.z * 10
      );

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 5.0, 10), oheMastMat);
      post.position.set(0, 2.5, 0);
      sigGroup.add(post);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.35, 0.4), headMat);
      head.position.set(0, 4.7, 0);
      sigGroup.add(head);

      const lampMat = new THREE.MeshBasicMaterial({ color: '#22c55e' });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), lampMat);
      lamp.position.set(0, 4.8, 0.22);
      sigGroup.add(lamp);

      this.signalMeshes.set(sig.id, lampMat);
      this.trackWindowGroup.add(sigGroup);
    }
  }

  private cabEvents = new AbortController();
  raining = false;

  setRain(enabled: boolean) {
    this.raining = enabled;
    this.scene.backgroundIntensity = enabled ? 0.47 : 1.35;
    this.sunLight.intensity = enabled ? 0.75 : 2.4;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = enabled ? 0.003 : this.quality === 'LOW' ? 0.0007 : 0.00038;
    }
  }

  private bindCabControls() {
    const canvas = this.renderer.domElement;
    const options = { capture: true, signal: this.cabEvents.signal };
    const ray = new THREE.Raycaster();
    const hit = (event: MouseEvent) => {
      if (this.paused || this.cameraMode !== 'CAB') return;
      const rect = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(
        (event.clientX - rect.left) / rect.width * 2 - 1,
        1 - (event.clientY - rect.top) / rect.height * 2
      ), this.camera);
      for (const [object, name] of this.cabRig.targets) {
        if (ray.intersectObject(object, true).length) return name;
      }
    };
    const levers = ['Power', 'Train brake', 'Loco brake'];
    const adjust = (action: string, delta: number) => {
      if (action === 'Power') {
        this.feedback(this.controller.power(this.controls.throttleNotch + delta));
      } else {
        const key = action === 'Train brake' ? 'serviceBrake' : 'independentBrake';
        this.controller.brakes.set(key, this.controls[key] + delta * 0.1);
        this.feedback();
      }
    };
    canvas.addEventListener('wheel', event => {
      const action = hit(event);
      if (!action || !levers.includes(action)) return;
      adjust(action, -Math.sign(event.deltaY));
      event.preventDefault();
      event.stopImmediatePropagation();
    }, {...options, passive: false});
    let drag: {action: string; y: number; id: number} | undefined;
    canvas.addEventListener('pointerdown', event => {
      const action = hit(event);
      if (!action || event.button !== 0) return;
      event.stopImmediatePropagation();
      if (levers.includes(action)) {
        canvas.setPointerCapture(event.pointerId);
        drag = {action, y: event.clientY, id: event.pointerId};
      } else {
        this.container.parentElement?.querySelector<HTMLButtonElement>('[data-action="' + action + '"]')?.click();
      }
    }, options);
    canvas.addEventListener('pointermove', event => {
      if (drag && event.pointerId === drag.id && !this.paused && this.cameraMode === 'CAB') {
        event.stopImmediatePropagation();
        const steps = Math.trunc((drag.y - event.clientY) / 14);
        if (steps) {
          adjust(drag.action, steps);
          drag.y -= steps * 14;
        }
        return;
      }
      const action = hit(event);
      canvas.style.cursor = action ? levers.includes(action) ? 'ns-resize' : 'pointer' : '';
      canvas.title = action ? action + (levers.includes(action) ? ' · drag or scroll' : '') : '';
    }, options);
    canvas.addEventListener('lostpointercapture', () => { drag = undefined; }, options);
  }

  setPaused(value: boolean) {
    this.paused = value;
    this.stopHorn();
    this.cameras.clearKeys();
    this.audio.pause(value);
    this.lastTimeMs = performance.now();
  }

  setMuted(muted: boolean) { this.audio.setMuted(muted); }

  setQuality(quality: GraphicsQuality) {
    this.quality = quality;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'HIGH' ? 2 : quality === 'MEDIUM' ? 1.25 : this.lowPixelRatio));
    this.renderer.shadowMap.enabled = quality === 'HIGH';
    this.sunLight.castShadow = quality === 'HIGH';
    this.lastTrackWindowCenter = -Infinity;
  }

  feedback(success = true) {
    this.audio.feedback(success ? 480 : 180, success ? 0.045 : 0.32);
  }

  changeDirection(neutral = false) {
    return this.controller.direction.change(this.physicsState.velocityMs, neutral);
  }

  toggleDoors() { return this.controller.doors(this.physicsState.velocityMs); }
  toggleTail() { this.tail = !this.tail;
    this.playerCoaches.at(-1)!.lights('lampRed',this.tail); }
  toggleDesk() { this.deskLight.visible = !this.deskLight.visible; }

  toggleHeadlights(): void {
    this.headlightsOn = !this.headlightsOn;
    this.playerLoco.headlightBeam.visible = this.headlightsOn;
    this.playerLoco.lights('lampHead',this.headlightsOn);
  }

  toggleWipers(): void {
    this.wipersOn = !this.wipersOn;
  }

  startHorn(): void {
    this.horn = true;
    this.audio.startHorn();
  }

  stopHorn(): void {
    this.horn = false;
    this.audio.stopHorn();
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.animFrameId = requestAnimationFrame(this.loop);

    if (this.paused) return;
    const frameDt = THREE.MathUtils.clamp((nowMs - this.lastTimeMs) / 1000, 0, 0.5);
    this.lastTimeMs = nowMs;
    this.accumulatorSec += frameDt;

    while (this.accumulatorSec >= PHYSICS_FIXED_DT_SECONDS) {
      const sample = sampleRouteAtDistance(this.route, this.physicsState.distanceMeters, 0);
      const speed = this.physicsState.velocityMs;
      const minimum = this.locoSpec.coachCount * this.coachPitch + 12;
      let limit = this.route.totalLengthMeters - 11;
      for (const ai of this.traffic.aiTrains) {
        if (ai.trackOffsetMeters === 0 && ai.distanceMeters > this.physicsState.distanceMeters) {
          limit = Math.min(limit, ai.distanceMeters - ai.trainLengthMeters - 45);
        }
      }
      const clearance = speed >= 0 ? limit - this.physicsState.distanceMeters :
        this.physicsState.distanceMeters - minimum;
      if (Math.abs(speed) > 0.05 && clearance <= speed * speed / (2 * this.locoSpec.emergencyBrakeDecelMs2) + 2) {
        this.controller.brakes.emergency(true);
      }
      this.physicsState = stepTrainPhysics(
        this.physicsState,
        this.doorPose > 0 || this.collectorPose < 1 ? {...this.controls, throttleNotch:0} : this.controls,
        this.locoSpec,
        sample.grade,
        PHYSICS_FIXED_DT_SECONDS
      );
      if (this.physicsState.distanceMeters < minimum || this.physicsState.distanceMeters > limit) {
        this.physicsState.distanceMeters = THREE.MathUtils.clamp(this.physicsState.distanceMeters, minimum, limit);
        this.physicsState.velocityMs = 0;
      }
      this.traffic.step(PHYSICS_FIXED_DT_SECONDS, this.physicsState.distanceMeters, 0);
      this.accumulatorSec -= PHYSICS_FIXED_DT_SECONDS;
    }

    if (Math.abs(this.physicsState.distanceMeters - this.lastTrackWindowCenter) > 190) {
      this.rebuildTrackWindow(this.physicsState.distanceMeters);
    }

    // Place player train & coaches along real track spline
    placeObjectOnTrack(this.playerLoco.group, this.route, this.physicsState.distanceMeters, 0);
    this.animateVehicle(this.playerLoco, this.physicsState.distanceMeters);
    const door = Number(this.controls.doorsOpen);
    const pan = Number(this.controls.pantographUp);
    if (door !== this.doorPose) {
      this.doorPose += THREE.MathUtils.clamp(door-this.doorPose,-frameDt,frameDt);
      for(const coach of this.playerCoaches) coach.pose(this.doorPose);
    }
    if (pan !== this.collectorPose) {
      this.collectorPose += THREE.MathUtils.clamp(pan-this.collectorPose,-frameDt,frameDt);
      this.playerLoco.pose(this.collectorPose);
    }
    this.bay.visible = this.cameraMode === 'PASSENGER';
    for (let i = 0; i < this.playerCoaches.length; i++) {
      const coach = this.playerCoaches[i]!.group;
      coach.visible = this.cameraMode !== 'CAB';
      if (!coach.visible) continue;
      const coachDist = Math.max(0, this.physicsState.distanceMeters - (this.locoLength / 2 + (i + 0.5) * this.coachPitch));
      placeObjectOnTrack(coach, this.route, coachDist, 0);
      this.animateVehicle(this.playerCoaches[i]!,coachDist);
      if (i === 0 && this.bay.visible) {
        coach.visible = false;
        this.bay.position.copy(coach.position);
        this.bay.quaternion.copy(coach.quaternion);
      }
    }

    // Place AI trains
    for (const ai of this.traffic.aiTrains) {
      const meshSet = this.aiMeshes.get(ai.id);
      if (!meshSet) continue;
      const visible = Math.abs(ai.distanceMeters - this.physicsState.distanceMeters) < (this.quality === 'LOW' ? 850 : 1400);
      meshSet.loco.group.visible = visible;
      meshSet.coaches.forEach(coach => { coach.group.visible = visible; });
      if (!visible) continue;
      placeObjectOnTrack(
        meshSet.loco.group,
        this.route,
        ai.distanceMeters,
        ai.trackOffsetMeters,
        ai.direction === -1
      );
      this.animateVehicle(meshSet.loco,ai.distanceMeters,ai.direction,ai.trackOffsetMeters);
      for (let c = 0; c < meshSet.coaches.length; c++) {
        const offset = (lengthMeters[ai.locoClass]/2 + (c + 0.5) * lengthMeters.LHB) * -ai.direction;
        placeObjectOnTrack(
          meshSet.coaches[c]!.group,
          this.route,
          ai.distanceMeters + offset,
          ai.trackOffsetMeters,
          ai.direction === -1
        );
        this.animateVehicle(meshSet.coaches[c]!,ai.distanceMeters+offset,ai.direction,ai.trackOffsetMeters);
      }
    }

    // Update signal lamps
    for (const sig of this.traffic.signals) {
      const mat = this.signalMeshes.get(sig.id);
      if (!mat) continue;
      if (sig.aspect === 'RED') mat.color.set('#ef4444');
      else if (sig.aspect === 'YELLOW') mat.color.set('#facc15');
      else mat.color.set('#22c55e');
    }

    const pSample = sampleRouteAtDistance(this.route, this.physicsState.distanceMeters, 0);
    this.groundPlane.position.set(pSample.position.x, 0, pSample.position.z);
    // Keep the ground texture stationary while the terrain patch follows the train.
    const surface = this.pbr.terrain;
    for (const texture of [surface.map, surface.normalMap, surface.roughnessMap]) {
      texture?.offset.set(pSample.position.x / 65, -pSample.position.z / 65);
    }
    this.sunLight.position.set(pSample.position.x + 120, 180, pSample.position.z + 90);
    this.sunLight.target.position.copy(this.playerLoco.group.position);

    if (this.wipersOn) {
      this.wiperPhase += frameDt * 4.5;
    }

    // Toggle 3D Driver Cabin vs Exterior Locomotive Hull
    const isCab = this.cameraMode === 'CAB';
    this.cabRig.group.visible = isCab;
    this.playerLoco.model.visible = !isCab;

    if (isCab) {
      this.cabRig.updateInstruments({
        effort: this.physicsState.tractiveEffortKn,
        reverser: this.controls.reverser,
        emergency: this.controls.emergencyBrake,
        speedKmh: Math.abs(this.physicsState.velocityMs) * 3.6,
        throttleNotch: this.controls.throttleNotch,
        serviceBrake: this.controls.serviceBrake,
        brakePipeBar: this.physicsState.brakePipePressureBar,
        distance: this.physicsState.distanceMeters,
        independentBrake: this.controls.independentBrake,
        doors: this.controls.doorsOpen,
        raining: this.raining,
        wiperPhase: this.wiperPhase,
        wipersOn: this.wipersOn,
      });

    }
    this.cameras.update(this.playerLoco.group, this.playerCoaches[0]!.group, frameDt, this.controls.reverser < 0);
    this.renderer.render(this.scene, this.camera);

    const nextStation =
      this.route.stations.find((st) => st.stationCode && st.distanceMeters >= this.physicsState.distanceMeters + 110);
    const atStation =
      this.route.stations.find(
        (st) => Math.abs(st.distanceMeters - this.physicsState.distanceMeters) < 110
      )?.stationName ?? null;

    this.audio.updateMotion(this.physicsState.velocityMs, 8 * this.physicsState.tractiveEffortKn / this.locoSpec.maxTractiveEffortKn,
      this.physicsState.distanceMeters, this.physicsState.brakePipePressureBar, isCab, !!atStation);

    const myBlock = this.traffic.blockIndexAt(this.physicsState.distanceMeters);
    const nearestSig = this.traffic.signals[myBlock]?.aspect ?? 'GREEN';

    let nearestAiDist: number | null = null;
    for (const ai of this.traffic.aiTrains) {
      const d = Math.abs(ai.distanceMeters - this.physicsState.distanceMeters);
      if (nearestAiDist === null || d < nearestAiDist) nearestAiDist = d;
    }

    if (nearestSig !== this.lastSignal && nearestSig !== 'GREEN') this.audio.feedback(880, 0.5);
    this.lastSignal = nearestSig;
    this.onTelemetry({
      speedLimit: nearestSig === 'RED' ? 0 : nearestSig === 'YELLOW' ? 45 : this.locoSpec.maxSpeedKmh,
      effort: this.physicsState.tractiveEffortKn,
      independentBrake: this.controls.independentBrake,
      sanding: this.controls.sanding,
      doorsOpen: this.controls.doorsOpen,
      pantographUp: this.controls.pantographUp,
      tail: this.tail,
      desk: this.deskLight.visible,
      horn: this.horn,
      speedKmh: Math.abs(this.physicsState.velocityMs) * 3.6,
      maxSpeedKmh: this.locoSpec.maxSpeedKmh,
      throttleNotch: this.controls.throttleNotch,
      reverser: this.controls.reverser,
      serviceBrake: this.controls.serviceBrake,
      emergencyBrake: this.controls.emergencyBrake,
      brakePipeBar: this.physicsState.brakePipePressureBar,
      distanceMeters: this.physicsState.distanceMeters,
      totalRouteMeters: this.route.totalLengthMeters,
      nextStationName: nextStation?.stationName ?? 'Corridor End',
      nextStationDistanceMeters: Math.max(
        0,
        (nextStation?.distanceMeters ?? this.route.totalLengthMeters) -
          this.physicsState.distanceMeters
      ),
      nearestSignalAspect: nearestSig,
      cameraMode: this.cameraMode,
      headlightsOn: this.headlightsOn,
      wipersOn: this.wipersOn,
      aiTrafficCount: this.traffic.aiTrains.length,
      nearestAiDistanceMeters: nearestAiDist,
      atStationName: atStation,
      collisionWarning:
        this.traffic.checkCollisionRisk(this.physicsState.distanceMeters, 0, 180) !== null,
    });
  };

  private animateVehicle(stock: ReturnType<typeof vehicle>, distance: number, direction=1, offset=0) {
    for (const truck of stock.trucks) {
      const track = sampleRouteAtDistance(this.route, distance + direction * truck.position.x, offset);
      truck.rotation.y = Math.atan2(-direction*track.tangent.x, -direction*track.tangent.z) - stock.group.rotation.y;
      for (const axle of truck.children) {
        if (axle.name === 'axle') axle.rotation.z = -direction * distance / truck.position.y;
      }
    }
  }

  private releaseMeshes(root: THREE.Object3D, keepPbr = false) {
    const shared = new Set<THREE.Material>(Object.values(this.pbr));
    const materials = new Set<THREE.Material>();
    root.traverse(node => {
      if (node instanceof THREE.InstancedMesh) node.dispose();
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      materials.add(node.material);
    });
    for (const material of materials) {
      if (keepPbr && shared.has(material)) continue;
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      material.dispose();
    }
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animFrameId);
    this.resizeObserver.disconnect();
    this.cabEvents.abort();
    this.cameras.dispose();
    this.audio.dispose();
    if (this.pmremRT) {
      this.pmremRT.dispose();
      this.pmremRT = null;
    }
    this.releaseMeshes(this.scene);
    if (this.scene.background instanceof THREE.Texture) this.scene.background.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
