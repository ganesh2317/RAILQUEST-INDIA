import { fittings } from './details.ts';
import * as THREE from 'three';

export interface DriverCabinRig {
  group: THREE.Group;
  throttleLever: THREE.Mesh;
  brakeLever: THREE.Mesh;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
  updateInstruments: (params: {
    reverser: number;
    emergency: boolean;
    speedKmh: number;
    throttleNotch: number;
    serviceBrake: number;
    brakePipeBar: number;
    wiperPhase: number;
    wipersOn: boolean;
  }) => void;
}

function makeCabConsoleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 192);

  ctx.textAlign = 'center';
  for (const [x, max, label] of [[100, 160, 'km/h'], [240, 6, 'BP  bar']] as const) {
    ctx.fillStyle = '#f4eeda';
    ctx.beginPath();
    ctx.arc(x, 96, 65, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#162022';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(label, x, 125);
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8 - 0.5) * 4.5;
      ctx.fillText(String(max * i / 8), x + 46 * Math.sin(a), 100 - 46 * Math.cos(a));
    }
  }
  ctx.fillStyle = '#042c24';
  ctx.fillRect(320, 30, 178, 133);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a detailed 3D Indian Locomotive Driver Cabin interior attached to the
 * front (-Z) cab of the player's locomotive. Shown when cameraMode === 'CAB'.
 */
export function createDriverCabinRig(): DriverCabinRig {
  const group = new THREE.Group();

  const deskMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.7,
    metalness: 0.35,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.55,
    metalness: 0.5,
  });
  const handleMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    roughness: 0.35,
    metalness: 0.25,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    roughness: 0.3,
    metalness: 0.85,
  });

  // Main cab control desk
  const desk = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.55, 0.78), deskMat);
  desk.position.set(0, 2.14, -9.05);
  group.add(desk);

  // Sloped instrument panel with gauges & DDS screen
  const panelTex = makeCabConsoleTexture();
  const panelMat = new THREE.MeshStandardMaterial({
    map: panelTex,
    emissiveMap: panelTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });
  const instrumentPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.38), panelMat);
  instrumentPanel.position.set(-0.55, 2.61, -9.12);
  instrumentPanel.rotation.x = -0.45;
  const needles = [100, 240].map(x => {
    const pivot = new THREE.Group();
    pivot.position.set((x / 512 - 0.5) * 1.45, 0, 0.006);
    instrumentPanel.add(pivot);
    fittings(pivot)(new THREE.MeshBasicMaterial({ color: 0xb51716 }), 0, 0.053, 0, 0.009, 0.12, 0.005);
    return pivot;
  });
  const box = fittings(group);
  box(trimMat, -0.55, 2.59, -9.18, 1.52, 0.48, 0.08).rotation.x = -0.45;
  box(deskMat, 0, 3.78, -8.55, 3.2, 0.17, 2.8);
  box(trimMat, 0, 2.55, -9.5, 3.1, 0.35, 0.2);
  for (const side of [-1, 1]) {
    box(trimMat, side * 1.43, 2, -8.55, 0.13, 1.35, 2.5);
    box(deskMat, side * 0.65, 2.05, -7.89, 0.62, 0.17, 0.58);
    box(deskMat, side * 0.65, 2.42, -7.55, 0.62, 0.85, 0.12);
    box(steelMat, side * 0.65, 3.46, -9.28, 1.16, 0.13, 0.04);
  }
  const reverser = box(steelMat, -0.35, 2.56, -8.78, 0.04, 0.19, 0.05);
  for (let i = 0; i < 8; i++) {
    box(trimMat, 0.32 + i * 0.125, 2.52, -9.04, 0.09, 0.055, 0.17);
    box(i === 0 ? handleMat : steelMat, 0.32 + i * 0.125, 2.58, -9.04, 0.035, 0.09, 0.042);
  }
  const light = new THREE.PointLight(0xffebd0, 1.3, 3);
  light.position.set(-0.35, 3.5, -8.52);
  group.add(light);
  let previousDisplay = '';
  group.add(instrumentPanel);

  // Throttle master controller lever (animates with notch 0..8)
  const throttleLever = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.24, 10), steelMat);
  throttleLever.position.set(-0.18, 2.54, -8.74);
  const thrKnob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), trimMat);
  thrKnob.position.set(0, 0.12, 0);
  throttleLever.add(thrKnob);
  group.add(throttleLever);

  // A9 Service Brake Valve lever
  const brakeLever = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.24, 10), steelMat);
  brakeLever.position.set(-0.98, 2.54, -8.74);
  const brkKnob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), handleMat);
  brkKnob.position.set(0, 0.12, 0);
  brakeLever.add(brkKnob);
  group.add(brakeLever);

  // Cab windshield frame (left/right/center pillars + top roof header)
  for (const px of [-1.32, 0, 1.32]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.15, 0.12), trimMat);
    pillar.position.set(px, 3.02, -9.52);
    pillar.rotation.x = 0.26;
    group.add(pillar);
  }
  const header = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 0.4), deskMat);
  header.position.set(0, 3.55, -9.35);
  group.add(header);

  // Animated windscreen wipers
  const makeWiper = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 2.66, -9.54);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.56, 0.025), deskMat);
    arm.position.set(0, 0.28, 0);
    pivot.add(arm);
    group.add(pivot);
    return pivot;
  };
  const wiperLeft = makeWiper(-0.62);
  const wiperRight = makeWiper(0.62);

  return {
    group,
    throttleLever,
    brakeLever,
    wiperLeft,
    wiperRight,
    updateInstruments: ({ throttleNotch, serviceBrake, wiperPhase, wipersOn, speedKmh, brakePipeBar, emergency, reverser: direction }) => {
      needles[0]!.rotation.z = (0.5 - speedKmh / 160) * 4.5;
      needles[1]!.rotation.z = (0.5 - brakePipeBar / 6) * 4.5;
      reverser.rotation.x = -direction * 0.55;
      const lines = [Math.round(speedKmh) + ' km/h', 'TE   N' + throttleNotch,
        emergency ? 'EMERGENCY' : 'BRAKE  ' + Math.round(serviceBrake * 100) + '%',
        ['REVERSE', 'NEUTRAL', 'FORWARD'][direction + 1]!];
      if (previousDisplay !== lines.join()) {
        previousDisplay = lines.join();
        const ctx = (panelTex.image as HTMLCanvasElement).getContext('2d')!;
        ctx.fillStyle = '#042c24';
        ctx.fillRect(320, 30, 178, 133);
        ctx.fillStyle = emergency ? '#ff856a' : '#71ffbb';
        ctx.font = 'bold 19px monospace';
        lines.forEach((line, i) => ctx.fillText(line, 409, 59 + i * 28));
        panelTex.needsUpdate = true;
      }
      throttleLever.rotation.x = -0.35 + (throttleNotch / 8) * 0.7;
      brakeLever.rotation.x = -0.3 + serviceBrake * 0.65;
      const wAngle = wipersOn ? Math.sin(wiperPhase) * 0.55 : -0.45;
      wiperLeft.rotation.z = wAngle;
      wiperRight.rotation.z = wAngle;
    },
  };
}
