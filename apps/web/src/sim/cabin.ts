import * as THREE from 'three';

export interface DriverCabinRig {
  group: THREE.Group;
  throttleLever: THREE.Mesh;
  brakeLever: THREE.Mesh;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
  updateInstruments: (params: {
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

  // Speedometer dial
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(105, 96, 56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('KM/H', 105, 130);

  // Brake Pipe / MR Gauge
  ctx.strokeStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(245, 96, 46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.fillText('BP BAR', 245, 126);

  // Microprocessor Diagnostic Display (DDS)
  ctx.fillStyle = '#022c22';
  ctx.fillRect(320, 34, 165, 120);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 2;
  ctx.strokeRect(320, 34, 165, 120);
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('SWR LOCO DDS', 332, 58);
  ctx.fillText('TRACTION: OK', 332, 82);
  ctx.fillText('OHE: 25kV SIM', 332, 106);
  ctx.fillText('VIGILANCE: OK', 332, 130);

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
  desk.position.set(0, 2.22, -9.05);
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
  const instrumentPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.42), panelMat);
  instrumentPanel.position.set(-0.55, 2.58, -9.12);
  instrumentPanel.rotation.x = -0.82;
  group.add(instrumentPanel);

  // Throttle master controller lever (animates with notch 0..8)
  const throttleLever = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.24, 10), steelMat);
  throttleLever.position.set(-0.18, 2.58, -8.92);
  const thrKnob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), trimMat);
  thrKnob.position.set(0, 0.12, 0);
  throttleLever.add(thrKnob);
  group.add(throttleLever);

  // A9 Service Brake Valve lever
  const brakeLever = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.24, 10), steelMat);
  brakeLever.position.set(-0.98, 2.58, -8.92);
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
    updateInstruments: ({ throttleNotch, serviceBrake, wiperPhase, wipersOn }) => {
      throttleLever.rotation.x = -0.35 + (throttleNotch / 8) * 0.7;
      brakeLever.rotation.x = -0.3 + serviceBrake * 0.65;
      const wAngle = wipersOn ? Math.sin(wiperPhase) * 0.55 : -0.45;
      wiperLeft.rotation.z = wAngle;
      wiperRight.rotation.z = wAngle;
    },
  };
}
