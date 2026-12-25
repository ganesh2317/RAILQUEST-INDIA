import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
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
  type TrainControls,
  type TrainPhysicsState,
} from '@railquest/train-physics';
import {
  SimulatedTrafficEngine,
  type SignalAspect,
} from '@railquest/timetable-engine';
import { createLhbCoachMesh, createLocomotiveMesh } from './rollingStock.ts';
import { createCorridorPbrMaterials, type PbrMaterialSet } from './pbrMaterials.ts';
import { createDriverCabinRig, type DriverCabinRig } from './cabin.ts';
import { TrainAudioEngine } from './audio.ts';

export type CameraMode = 'CAB' | 'CHASE' | 'TRACKSIDE';
export type GraphicsQuality = 'LOW' | 'MEDIUM' | 'HIGH';

export interface SimulatorTelemetry {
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
  obj.position.set(s.position.x, s.position.y, s.position.z);
  const dir = reverseFacing ? -1 : 1;
  // Three.js Object3D.lookAt points +Z at target for cameras, but for meshes
  // our locomotive front is -Z, so we lookAt *behind* when forward-facing!
  const lookTarget = new THREE.Vector3(
    s.position.x - s.tangent.x * dir * 10,
    s.position.y - s.tangent.y * dir * 10,
    s.position.z - s.tangent.z * dir * 10
  );
  obj.lookAt(lookTarget);
}

/**
 * Generates a rolling Karnataka Deccan plateau heightfield that stays flat
 * along the railway embankment corridor and rises into hills/fields further out.
 */
function buildKarnatakaTerrainGeometry(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(5200, 5200, 48, 48);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const distFromCenter = Math.hypot(x, z);
    // Keep inner 80m corridor flat for trackbed & stations, roll gently beyond
    const blend = Math.max(0, Math.min(1, (distFromCenter - 90) / 260));
    const hill =
      (Math.sin(x * 0.0045) * Math.cos(z * 0.0042) * 16 +
        Math.sin(x * 0.012 + z * 0.009) * 5.5 +
        Math.cos(x * 0.025) * 1.8) *
      blend;
    pos.setY(i, -0.32 + Math.max(-1.5, hill));
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a rolling Karnataka Deccan plateau heightfield that stays flat
 * along the railway embankment corridor and rises into hills/fields further out.
 */
function buildKarnatakaTerrainGeometry(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(5200, 5200, 48, 48);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const distFromCenter = Math.hypot(x, z);
    // Keep inner 80m corridor flat for trackbed & stations, roll gently beyond
    const blend = Math.max(0, Math.min(1, (distFromCenter - 90) / 260));
    const hill =
      (Math.sin(x * 0.0045) * Math.cos(z * 0.0042) * 16 +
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

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private pbr: PbrMaterialSet;
  private pmremRT: THREE.WebGLRenderTarget | null = null;

  private audio = new TrainAudioEngine();
  private traffic: SimulatedTrafficEngine;

  private physicsState: TrainPhysicsState;
  private controls: TrainControls = {
    throttleNotch: 0,
    reverser: 1,
    serviceBrake: 0,
    emergencyBrake: false,
  };

  private cameraMode: CameraMode = 'CHASE';
  private headlightsOn = true;
  private wipersOn = false;
  private wiperPhase = 0;

  private playerLoco: ReturnType<typeof createLocomotiveMesh>;
  private cabRig: DriverCabinRig;
  private playerCoaches: THREE.Group[] = [];
  private aiMeshes = new Map<string, { loco: THREE.Group; coaches: THREE.Group[] }>();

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
    onTelemetry: (t: SimulatorTelemetry) => void
  ) {
    this.container = container;
    this.route = route;
    this.locoSpec = locoSpec;
    this.quality = quality;
    this.onTelemetry = onTelemetry;

    this.physicsState = createInitialPhysicsState(startDistanceMeters);
    this.pbr = createCorridorPbrMaterials();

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
      antialias: quality !== 'LOW',
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, quality === 'HIGH' ? 2 : quality === 'MEDIUM' ? 1.5 : 1)
    );
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = quality === 'HIGH';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    container.appendChild(this.renderer.domElement);

    // Scene, Physical Sky & PMREM Environment Reflections
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(
      '#cbd5e1',
      quality === 'LOW' ? 0.0007 : 0.00038
    );

    const sky = new Sky();
    sky.scale.setScalar(10000);
    this.scene.add(sky);
    const skyUniforms = sky.material.uniforms;
    skyUniforms['turbidity']!.value = 6.5;
    skyUniforms['rayleigh']!.value = 2.1;
    skyUniforms['mieCoefficient']!.value = 0.005;
    skyUniforms['mieDirectionalG']!.value = 0.82;
    const sunVec = new THREE.Vector3();
    sunVec.setFromSphericalCoords(1, THREE.MathUtils.degToRad(62), THREE.MathUtils.degToRad(145));
    skyUniforms['sunPosition']!.value.copy(sunVec);

    if (quality === 'HIGH') {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.pmremRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.pmremRT.texture;
      pmrem.dispose();
    }

    const sky = new Sky();
    sky.scale.setScalar(10000);
    this.scene.add(sky);
    const skyUniforms = sky.material.uniforms;
    skyUniforms['turbidity']!.value = 6.5;
    skyUniforms['rayleigh']!.value = 2.1;
    skyUniforms['mieCoefficient']!.value = 0.005;
    skyUniforms['mieDirectionalG']!.value = 0.82;
    const sunVec = new THREE.Vector3();
    sunVec.setFromSphericalCoords(1, THREE.MathUtils.degToRad(62), THREE.MathUtils.degToRad(145));
    skyUniforms['sunPosition']!.value.copy(sunVec);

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
    const hemi = new THREE.HemisphereLight('#bae6fd', '#65a30d', 0.75);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight('#fff7ed', 2.4);
    this.sunLight.position.copy(sunVec).multiplyScalar(220);
    this.sunLight.castShadow = quality !== 'LOW';
    const shadowRes = quality === 'HIGH' ? 2048 : 1024;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 520;
    const d = 140;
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

    // Player locomotive + 3D Driver Cabin rig + 6 LHB coaches
    this.playerLoco = createLocomotiveMesh(this.locoSpec);
    this.cabRig = createDriverCabinRig();
    this.cabRig.group.visible = false;
    this.playerLoco.group.add(this.cabRig.group);
    this.scene.add(this.playerLoco.group);

    const coachCount = Math.min(6, this.locoSpec.coachCount);
    for (let i = 0; i < coachCount; i++) {
      const coach = createLhbCoachMesh(i % 2 === 0 ? 'AC' : 'SLEEPER');
      this.scene.add(coach);
      this.playerCoaches.push(coach);
    }

    // AI traffic trains using identical detailed rolling stock
    for (const ai of this.traffic.aiTrains) {
      const aiSpec =
        SIMULATION_LOCOMOTIVES.find((l) => l.classCode === ai.locoClass) ??
        SIMULATION_LOCOMOTIVES[0]!;
      const aiLoco = createLocomotiveMesh(aiSpec);
      this.scene.add(aiLoco.group);
      const coaches: THREE.Group[] = [];
      for (let c = 0; c < 4; c++) {
        const cm = createLhbCoachMesh(c % 2 === 0 ? 'AC' : 'SLEEPER');
        this.scene.add(cm);
        coaches.push(cm);
      }
      this.aiMeshes.set(ai.id, { loco: aiLoco.group, coaches });
    }

    this.rebuildTrackWindow(startDistanceMeters);
    window.addEventListener('resize', this.handleResize);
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

  private rebuildTrackWindow(centerMeters: number): void {
    this.lastTrackWindowCenter = centerMeters;
    while (this.trackWindowGroup.children.length > 0) {
      const child = this.trackWindowGroup.children.pop()!;
      this.trackWindowGroup.remove(child);
    }
    this.signalMeshes.clear();

    const halfWin = this.quality === 'LOW' ? 1100 : this.quality === 'HIGH' ? 2200 : 1650;
    const startM = Math.max(0, centerMeters - halfWin);
    const endM = Math.min(this.route.totalLengthMeters, centerMeters + halfWin);

    const oheMastMat = new THREE.MeshStandardMaterial({
      color: '#64748b',
      roughness: 0.45,
      metalness: 0.78,
    });
    const wireMat = new THREE.MeshBasicMaterial({ color: '#1e293b' });
    const leafDarkMat = new THREE.MeshStandardMaterial({ color: '#166534', roughness: 0.9 });
    const leafLightMat = new THREE.MeshStandardMaterial({ color: '#3f6212', roughness: 0.88 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.92 });
    const rockMat = new THREE.MeshStandardMaterial({ color: '#78716c', roughness: 0.95 });

    const stepM = 12;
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
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.28, 0.44, 3.8, 7),
      trunkMat,
      mastCount * 4
    );
    const crown1Inst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(2.8, 1),
      leafDarkMat,
      mastCount * 4
    );
    const crown2Inst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(2.1, 1),
      leafLightMat,
      mastCount * 4
    );
    const rockInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.4, 0),
      rockMat,
      mastCount * 2
    );

    const dummy = new THREE.Object3D();
    for (let i = 0; i < mastCount; i++) {
      const s = startM + i * mastStep;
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
        const latOff = side * (16 + ((i * 13 + t * 19) % 45));
        const ts = sampleRouteAtDistance(this.route, s + t * 12, latOff);
        const scale = 0.8 + ((i + t) % 4) * 0.25;

        dummy.position.set(ts.position.x, ts.position.y + 1.6 * scale, ts.position.z);
        dummy.rotation.set(0, (i + t) * 1.1, 0);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(ts.position.x, ts.position.y + 4.4 * scale, ts.position.z);
        dummy.updateMatrix();
        crown1Inst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(
          ts.position.x + 1.1 * scale,
          ts.position.y + 5.1 * scale,
          ts.position.z - 0.8 * scale
        );
        dummy.updateMatrix();
        crown2Inst.setMatrixAt(idx, dummy.matrix);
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
      trunkInst,
      crown1Inst,
      crown2Inst,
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
      const sample = sampleRouteAtDistance(this.route, st.distanceMeters, -4.9);

      const platGroup = new THREE.Group();
      platGroup.position.set(sample.position.x, sample.position.y, sample.position.z);
      platGroup.lookAt(
        sample.position.x + sample.tangent.x * 10,
        sample.position.y + sample.tangent.y * 10,
        sample.position.z + sample.tangent.z * 10
      );

      const platform = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.1, 240), this.pbr.concrete);
      platform.position.set(0, 0.5, 0);
      platform.receiveShadow = true;
      platGroup.add(platform);

      // Yellow safety edge strip
      const safetyStrip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.12, 240), tactileMat);
      safetyStrip.position.set(2.68, 0.5, 0);
      platGroup.add(safetyStrip);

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
        sample.position.x + sample.tangent.x * 10,
        sample.position.y + sample.tangent.y * 10,
        sample.position.z + sample.tangent.z * 10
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

  // Public control API
  setThrottle(notch: number): void {
    this.controls.throttleNotch = Math.max(0, Math.min(8, Math.round(notch)));
  }

  adjustThrottle(delta: number): void {
    this.setThrottle(this.controls.throttleNotch + delta);
  }

  setServiceBrake(ratio: number): void {
    this.controls.serviceBrake = Math.max(0, Math.min(1, ratio));
    if (this.controls.serviceBrake > 0.05) {
      this.controls.throttleNotch = 0;
    }
  }

  adjustServiceBrake(delta: number): void {
    this.setServiceBrake(this.controls.serviceBrake + delta);
  }

  toggleEmergencyBrake(): void {
    this.controls.emergencyBrake = !this.controls.emergencyBrake;
    if (this.controls.emergencyBrake) {
      this.controls.throttleNotch = 0;
    }
  }

  cycleReverser(): void {
    if (Math.abs(this.physicsState.velocityMs) >= 0.05) return;
    if (this.controls.reverser === 1) this.controls.reverser = 0;
    else if (this.controls.reverser === 0) this.controls.reverser = -1;
    else this.controls.reverser = 1;
  }

  cycleCamera(): void {
    if (this.cameraMode === 'CAB') this.cameraMode = 'CHASE';
    else if (this.cameraMode === 'CHASE') this.cameraMode = 'TRACKSIDE';
    else this.cameraMode = 'CAB';
  }

  toggleHeadlights(): void {
    this.headlightsOn = !this.headlightsOn;
    this.playerLoco.headlightBeam.visible = this.headlightsOn;
    for (const b of this.playerLoco.headlightBulbs) {
      b.visible = this.headlightsOn;
    }
  }

  toggleWipers(): void {
    this.wipersOn = !this.wipersOn;
  }

  startHorn(): void {
    this.audio.startHorn();
  }

  stopHorn(): void {
    this.audio.stopHorn();
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.animFrameId = requestAnimationFrame(this.loop);

    const frameDt = Math.min(0.1, (nowMs - this.lastTimeMs) / 1000);
    this.lastTimeMs = nowMs;
    this.accumulatorSec += frameDt;

    while (this.accumulatorSec >= PHYSICS_FIXED_DT_SECONDS) {
      const sample = sampleRouteAtDistance(this.route, this.physicsState.distanceMeters, 0);
      this.physicsState = stepTrainPhysics(
        this.physicsState,
        this.controls,
        this.locoSpec,
        sample.grade,
        PHYSICS_FIXED_DT_SECONDS
      );
      this.traffic.step(PHYSICS_FIXED_DT_SECONDS, this.physicsState.distanceMeters, 0);
      this.accumulatorSec -= PHYSICS_FIXED_DT_SECONDS;
    }

    if (Math.abs(this.physicsState.distanceMeters - this.lastTrackWindowCenter) > 450) {
      this.rebuildTrackWindow(this.physicsState.distanceMeters);
    }

    // Place player train & coaches along real track spline
    placeObjectOnTrack(this.playerLoco.group, this.route, this.physicsState.distanceMeters, 0);
    for (let i = 0; i < this.playerCoaches.length; i++) {
      const coachDist = Math.max(0, this.physicsState.distanceMeters - (22.5 + i * 24.0));
      placeObjectOnTrack(this.playerCoaches[i]!, this.route, coachDist, 0);
    }

    // Place AI trains
    for (const ai of this.traffic.aiTrains) {
      const meshSet = this.aiMeshes.get(ai.id);
      if (!meshSet) continue;
      placeObjectOnTrack(
        meshSet.loco,
        this.route,
        ai.distanceMeters,
        ai.trackOffsetMeters,
        ai.direction === -1
      );
      for (let c = 0; c < meshSet.coaches.length; c++) {
        const offset = (22.5 + c * 24.0) * -ai.direction;
        placeObjectOnTrack(
          meshSet.coaches[c]!,
          this.route,
          ai.distanceMeters + offset,
          ai.trackOffsetMeters,
          ai.direction === -1
        );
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
    this.sunLight.position.set(pSample.position.x + 120, 180, pSample.position.z + 90);
    this.sunLight.target.position.copy(this.playerLoco.group.position);

    if (this.wipersOn) {
      this.wiperPhase += frameDt * 4.5;
    }

    // Toggle 3D Driver Cabin vs Exterior Locomotive Hull
    const isCab = this.cameraMode === 'CAB';
    this.cabRig.group.visible = isCab;
    this.playerLoco.exteriorGroup.visible = !isCab;

    if (isCab) {
      this.cabRig.updateInstruments({
        speedKmh: Math.abs(this.physicsState.velocityMs) * 3.6,
        throttleNotch: this.controls.throttleNotch,
        serviceBrake: this.controls.serviceBrake,
        brakePipeBar: this.physicsState.brakePipePressureBar,
        wiperPhase: this.wiperPhase,
        wipersOn: this.wipersOn,
      });

      this.playerLoco.group.updateMatrixWorld(true);
      const eyeWorld = new THREE.Vector3(-0.56, 2.96, -8.35);
      this.playerLoco.group.localToWorld(eyeWorld);
      const targetWorld = new THREE.Vector3(-0.35, 2.45, -85);
      this.playerLoco.group.localToWorld(targetWorld);
      this.camera.position.copy(eyeWorld);
      this.camera.lookAt(targetWorld);
    } else if (this.cameraMode === 'CHASE') {
      const camPos = sampleRouteAtDistance(
        this.route,
        Math.max(0, this.physicsState.distanceMeters - 32),
        5.5
      );
      this.camera.position.set(camPos.position.x, camPos.position.y + 7.5, camPos.position.z);
      this.camera.lookAt(
        pSample.position.x + pSample.tangent.x * 16,
        pSample.position.y + 2.4,
        pSample.position.z + pSample.tangent.z * 16
      );
    } else {
      const sidePos = sampleRouteAtDistance(
        this.route,
        this.physicsState.distanceMeters + 42,
        -12
      );
      this.camera.position.set(sidePos.position.x, sidePos.position.y + 3.0, sidePos.position.z);
      this.camera.lookAt(pSample.position.x, pSample.position.y + 2.2, pSample.position.z);
    }

    this.audio.updateMotion(this.physicsState.velocityMs, this.controls.throttleNotch);
    this.renderer.render(this.scene, this.camera);

    const nextStation =
      this.route.stations.find((st) => st.distanceMeters > this.physicsState.distanceMeters + 30) ??
      this.route.stations[this.route.stations.length - 1];
    const atStation =
      this.route.stations.find(
        (st) => Math.abs(st.distanceMeters - this.physicsState.distanceMeters) < 110
      )?.stationName ?? null;

    const myBlock = this.traffic.blockIndexAt(this.physicsState.distanceMeters);
    const nearestSig = this.traffic.signals[myBlock]?.aspect ?? 'GREEN';

    let nearestAiDist: number | null = null;
    for (const ai of this.traffic.aiTrains) {
      const d = Math.abs(ai.distanceMeters - this.physicsState.distanceMeters);
      if (nearestAiDist === null || d < nearestAiDist) nearestAiDist = d;
    }

    this.onTelemetry({
      speedKmh: Math.abs(this.physicsState.velocityMs) * 3.6,
      maxSpeedKmh: 110,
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

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animFrameId);
    window.removeEventListener('resize', this.handleResize);
    this.audio.dispose();
    if (this.pmremRT) {
      this.pmremRT.dispose();
      this.pmremRT = null;
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
